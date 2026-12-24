# Confluxia frontend

React, TypeScript, Vite, Tailwind CSS, wagmi and viem app for the Confluxia pools on Bittensor EVM Testnet (chain `945`). Use Node.js 22.13+, 24 or 26 and Yarn 4.19.0.

From the frontend project directory, run:

```sh
yarn install --immutable
yarn dev
```

Open `http://127.0.0.1:5173`. Vite prints the URL when it starts. This project includes Yarn 4.19.0. You can also run `node .yarn/releases/yarn-4.19.0.cjs install --immutable` and `node .yarn/releases/yarn-4.19.0.cjs dev` directly.

`yarn typecheck` checks the TypeScript. `yarn build` prepares the prover and writes the static application to `dist/`. `yarn preview` serves that build locally.

## Backend and RPC

The backend API supplies all shared data: pool balances and deposits, fees, treasury, admin roles, volume, activity, relayers and the commitments used for withdrawal proofs. See [src/api.ts](src/api.ts). The app stops with an error if the backend indexes different contracts than [src/config/testnet.ts](src/config/testnet.ts).

The RPC is used only for the connected wallet's own transactions: simulating them before signing and reading their receipts. The public Confluxia RPC refuses requests that browsers send from other sites, so the app reaches it through its own site's `/rpc`.

Settings are fixed when the app is built. Copy [.env.example](.env.example) to `.env.local` for development. Docker builds take them from the root `.env` instead (see [infrastructure](https://github.com/confluxia/confluxia-mono/blob/main/infrastructure/README.md)).

| Setting | Default | Purpose |
|---|---|---|
| `VITE_BITTENSOR_CHAIN_ID` | `945` | Chain of the pools |
| `VITE_BITTENSOR_NETUID` | `727` | Subnet of the relayer manager |
| `VITE_BITTENSOR_TESTNET_RPC_URL` | the public Bittensor EVM Testnet RPC; `/rpc` in Docker builds | RPC for the wallet's transactions |
| `VITE_CONFLUXIA_API_URL` | empty: this site's `/api` | Origin of the backend that the browser calls. Another origin must be listed in the backend's `CORS_ORIGINS`. |
| `CONFLUXIA_API_URL` | `http://127.0.0.1` (the local Docker stack) | Development only: where the dev server forwards `/api` and `/rpc`. Set `https://app.confluxia.io` to develop against the live testnet. |

To develop against the live testnet, set `CONFLUXIA_API_URL=https://app.confluxia.io` and `VITE_BITTENSOR_TESTNET_RPC_URL=/rpc`.

Backend data is finalized, so it trails a confirmed transaction by a few blocks. After a transaction the app polls faster until the backend has reached its block.

## Pages

- `/pools` handles deposits and withdrawals. A note can be withdrawn with your own wallet, or through a relayer. In public mode you can choose the relayer.
- `/activity` shows the pool volume report and the network activity table. Tap or focus a chart bar to inspect its interval.
- `/miners` lists **Traffic makers**: public hotkeys ranked by 24-hour volume.
- `/relayer` lists the staked relayers. **Become a relayer** opens the Relayer tab of your account. A banner says when public relaying is unavailable.
- `/account` is the connected wallet's own page, in four tabs:
  - **Wallet:** address, balance, Subtensor address and relayer stake.
  - **Miner:** the miner report for the hotkey linked to this wallet: registration, stake, scores for the current and last epoch, relay earnings, jobs and traffic. The wallet signs a challenge, and the session lasts seven days.
  - **Relayer:** check the hotkey link, turn relaying on or off with a hotkey signature, stake alpha, request an exit, exit and redeem.
  - **Activity:** the wallet's finalized Confluxia transactions.
- `/address/{address}` and `/tx/{hash}` show any account or transaction: balance, indexed Confluxia activity, execution details and decoded events.
- `/sign` signs a message with a browser wallet. The miner CLI links to it when it needs a wallet signature for `confluxia link`.
- `/admin` and `/admin/analytics` are shown only to wallets with the relayer manager's admin role on chain 945. Other visitors see Pools.

## Admin

Connect a wallet that holds `DEFAULT_ADMIN_ROLE` on `ConfluxiaRelayerManager` and select Bittensor EVM Testnet. The sidebar then shows **Admin**, which covers every admin function of the contract: withdrawal fee, treasury, relayer exit delay, admin and freezer roles, delegate hotkey, recorded emissions, frozen relayers and surplus TAO. Following a hotkey swap at once, recording emissions and winding down staking appear only if the deployed contract supports them. The page also sets the backend's validator allowlist, the fee reward rate, and the relay mode and switch, each with a wallet signature.

Contract upgrades are not part of this page. They go through the timelock with the contracts project's `upgrade` scripts. `feeManager` in `src/config/testnet.ts` must be the manager's proxy address, which stays the same after an upgrade. Freezing needs the separate freezer role, which an admin cannot hold. The contract sets the fee limit and notice period. Any funded wallet can apply a scheduled rate after its deadline, or send accrued fees to the current treasury.

**Analytics** (`/admin/analytics`) shows volume, scores, payouts, weights and the alpha each miner received, by epoch. It opens a 12-hour read-only session after the admin wallet signs.

## Withdrawal notes and proofs

Save the note before signing a deposit. Whoever holds the note can withdraw the deposit. The app keeps the note in memory and sends only the commitment on deposit. On withdrawal it rebuilds the selected pool's Merkle path, generates the proof in a local Web Worker, and submits the proof and public inputs. The signing wallet pays the gas, and the pool deducts the protocol fee. The session's transaction list shows hashes and receipt status. Closing or reloading the page clears it.

The browser requests every public commitment up to the pool's finalized deposit count from `/api/v1/pools/{address}/deposits`, in pages of 2,048. It checks that the leaf indices are consecutive and that the rebuilt root matches the pool's latest root before proving. The contract checks the root again on withdrawal. The note and the selected leaf index stay local. If deposits predate the indexed range, recover the missing public deposit events before generating proofs.

Deposits use the pools in [the testnet config](src/config/testnet.ts). Notes include the pool address. Retired pools take no new deposits, but their notes can still be withdrawn.

While a fee update is pending and not expired, the Pools page shows the current and scheduled rates and the earliest time the update can be applied, in the visitor's local time. For an increase, the notice links straight to the withdrawal form. The banner stays until the update is applied, cancelled or expires. The current rate always comes from `withdrawalFeeBps()`.

The dev and build scripts use the public Confluxia proving files in `prover/confluxia-groth16-v1/`. They verify them against the [SHA-256 manifest](prover/SHA256SUMS), compile the verified circuit functions into the worker, and copy the proving files into `public/prover/`. To use another copy of the same files, set `CONFLUXIA_PROVER_DIR` to its directory. The circuit and key total about 34 MB and are fetched when a user withdraws. The prover uses WebAssembly and blob workers. If the static host enforces a Content Security Policy, allow workers for this runtime.

The proof worker uses the [pinned websnark fork](https://github.com/tornadocash/websnark/tree/4c0af6a8b65aabea3c09f377f63c44e7a58afa6d) and its [matching snarkjs fork](https://github.com/peppersec/snarkjs/tree/869181cfaf7526fe8972073d31655493a04326d5). The included Yarn patch accepts precompiled circuit functions and evaluates ready components iteratively to fit browser worker stacks.

## Activity

The `/activity` page refreshes the volume report every 30 seconds from `/api/v1/volume`, and the newest page of `/api/v1/activity` every 15 seconds. Older pages stay fixed while browsing.

**Network activity** lists finalized Confluxia transactions with their caller, method, amount, recipient, transaction hash, time, status and block. Deposits show the pool that received the TAO as their recipient. Addresses and hashes link to their own page and can be copied. **Apply filters** searches by transaction hash, method, pool, block number, caller or withdrawal recipient. Entering a recipient selects Withdraw. Choose Other method to enter an exact contract function name. Older and Newer keep the applied filters. **Reset** clears the search and returns to the newest transactions.

Volume is the sum of successful gross deposits and withdrawals during the selected period, limited to indexed history. The start and latest block times appear below the table. Zero means no matching volume in that range. The pool balance on chain is a separate measure.

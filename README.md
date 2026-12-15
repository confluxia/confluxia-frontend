# Confluxia frontend

React, TypeScript, Vite, Tailwind CSS, wagmi, and viem for the Confluxia V3 pools on Bittensor EVM Testnet (chain `945`). Use Node.js 22.13+, 24, or 26 and Yarn 4.19.0.

From the frontend project directory, run:

```sh
yarn install --immutable
yarn dev
```

Open `http://127.0.0.1:5173`. Vite prints the URL when it starts. This project includes Yarn 4.19.0. You can also run `node .yarn/releases/yarn-4.19.0.cjs install --immutable` and `node .yarn/releases/yarn-4.19.0.cjs dev` directly.

`yarn typecheck` checks the TypeScript. `yarn build` prepares the prover and writes the static application to `dist/`. `yarn preview` serves that build locally.

The app uses the public Bittensor EVM Testnet HTTPS RPC by default. Set `VITE_BITTENSOR_TESTNET_RPC_URL` to use a different testnet RPC.

## Admin

Connect the wallet returned by `owner()` on `ConfluxiaFeeManager` and select Bittensor EVM Testnet. The sidebar then shows **Admin**. The owner can schedule or cancel one withdrawal fee update, change the treasury address, and transfer or renounce ownership. The contract defines the fee limit and the notice period. Any funded wallet can apply a scheduled rate after the deadline or send accrued fees to the current treasury. Renouncing ownership cancels a pending update and permanently freezes the active rate and treasury address.

## Withdrawal notes and proofs

Save the note before signing a deposit. Whoever holds the note can withdraw the deposit. The app keeps the note in memory and sends only the commitment on deposit. On withdrawal, it reconstructs the selected pool's Merkle path, generates the proof in a local Web Worker, and submits the proof and public inputs for a direct withdrawal. The signing wallet pays transaction gas, and the fee contract can deduct a protocol fee. The browser session's Activity list shows transaction hashes and receipt status. Closing or reloading the page clears that list.
For V3, the browser requests every public commitment up to the current on-chain deposit count from `/api/v1/pools/{address}/deposits` in pages of 2,048. It verifies consecutive leaf indices and checks the reconstructed root against the contract before proving. The note and selected leaf index stay local. If deposits predate the indexed range, recover the missing public deposit events before generating proofs.


New deposits use the V3 pools in [the testnet config](src/config/testnet.ts). New notes include the pool address. Existing `confluxia-v1` notes resolve to their original V2 pool by denomination.

When a fee update is pending, the Pools page shows the current and scheduled rates for V3 and the earliest time the update can be applied, in the visitor’s local time. For an increase, the notice links directly to the withdrawal form. The fee is determined when the withdrawal executes on-chain.

The dev and build scripts use the public Confluxia v1 proving files in `prover/confluxia-groth16-v1/`. The scripts verify them against the [frontend SHA-256 manifest](prover/SHA256SUMS), compile the verified circuit functions into the worker, and copy the proving files into `public/prover/`. To use another copy of the same files, set `CONFLUXIA_PROVER_DIR` to its directory. The circuit and key total approximately 34 MB and are fetched when a user withdraws. The prover uses WebAssembly and blob workers. If the static host enforces a Content Security Policy, configure its worker policies for this runtime.

The proof worker uses the [pinned websnark fork](https://github.com/tornadocash/websnark/tree/4c0af6a8b65aabea3c09f377f63c44e7a58afa6d) and its [matching snarkjs fork](https://github.com/peppersec/snarkjs/tree/869181cfaf7526fe8972073d31655493a04326d5). The included Yarn patch accepts precompiled circuit functions and evaluates ready components iteratively to fit browser worker stacks.

## Indexed activity

The dedicated #/activity page shows the protocol volume report, finalized network transactions and current wallet session. The report refreshes every 30 seconds from `/api/v1/volume`. The newest page of `/api/v1/activity` refreshes every 15 seconds. Older pages stay fixed while browsing. Vite proxies these requests through the local nginx service.

Volume is the sum of successful gross deposits and withdrawals during the selected period, limited to indexed history. The start and latest block times appear below the table. Zero means no matching volume in that range. The existing on-chain pool balance is a separate measurement.

## Pages

- `#/pools` handles deposits and withdrawals.
- `#/activity` shows finalized volume, pool transaction counts, network activity and transactions submitted in this session. Tap or focus a chart bar to inspect its interval.
- `#/miners` shows public hotkeys and their 24-hour volume. The private wallet report uses the list_addresses challenge. Sign the exact displayed UTF-8 message with your sr25519 hotkey outside the browser and paste only the hex signature. Leaving this page clears the private report.
- `#/admin` shows management controls only to the verified fee manager owner on chain 945. Other visitors see Pools.

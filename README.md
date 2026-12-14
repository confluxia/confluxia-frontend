# Confluxia frontend

React, TypeScript, Vite, Tailwind CSS, wagmi, and viem for the Confluxia V2 pools on Bittensor EVM Testnet (chain `945`). Use Node.js 22.13+, 24, or 26 and Yarn 4.19.0.

From the frontend project directory, run:

```sh
yarn install --immutable
yarn dev
```

Open `http://127.0.0.1:5173`. Vite prints the URL when it starts. This project includes Yarn 4.19.0. You can also run `node .yarn/releases/yarn-4.19.0.cjs install --immutable` and `node .yarn/releases/yarn-4.19.0.cjs dev` directly.

`yarn typecheck` checks the TypeScript. `yarn build` prepares the prover and writes the static application to `dist/`. `yarn preview` serves that build locally.

## Contracts and network

The [frontend testnet config](src/config/testnet.ts) contains the chain ID, default RPC URL, contract addresses, and pool deployment blocks. Update it when redeploying. The pools accept `0.1`, `1`, `10`, `100`, and `1000` TAO deposits. Each pool has its own Merkle tree. They share the Groth16 verifier, MiMC hasher, and fee contract. Stats are public reads. Deposits, withdrawals, and fee claims require a funded browser EVM wallet.

The default RPC is `https://test.chain.opentensor.ai`. Set `VITE_BITTENSOR_TESTNET_RPC_URL` in `.env.local` to override it. The browser needs CORS access to the endpoint. When `eth_getLogs` is disabled, the app finds deposit blocks with historical `eth_call` and fetches their transaction receipts.

## Withdrawal notes and proofs

Save the note before signing a deposit. Whoever holds the note can withdraw the deposit. The app keeps the note in memory and sends only the commitment on deposit. On withdrawal, it reconstructs the selected pool's Merkle path, generates the proof in a local Web Worker, and submits the proof and public inputs for a direct withdrawal. The signing wallet pays transaction gas, and the fee contract can deduct a protocol fee. The browser session's Activity list shows transaction hashes and receipt status. Closing or reloading the page clears that list.

The dev and build scripts use the public Confluxia v1 proving files in `prover/confluxia-groth16-v1/`. The scripts verify them against the [frontend SHA-256 manifest](prover/SHA256SUMS), then copy them into `public/prover/` with the generated worker. To use another copy of the same files, set `CONFLUXIA_PROVER_DIR` to its directory. The circuit and key total approximately 34 MB and are fetched when a user withdraws. The legacy circuit evaluator uses dynamic evaluation inside the worker and the prover creates blob workers. If the static host enforces a Content Security Policy, configure its worker policies for this runtime.

The proof worker uses the [pinned websnark fork](https://github.com/tornadocash/websnark/tree/4c0af6a8b65aabea3c09f377f63c44e7a58afa6d) and its [matching snarkjs fork](https://github.com/peppersec/snarkjs/tree/869181cfaf7526fe8972073d31655493a04326d5). The included Yarn patch evaluates ready circuit components iteratively to fit browser worker stacks.

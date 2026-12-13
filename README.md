# Confluxia frontend

React, TypeScript, Vite, Tailwind CSS, wagmi, and viem for the Confluxia V2 pools on Bittensor EVM Testnet (chain `945`). Use Node.js 22.13+, 24, or 26 and Yarn 4.19.0.

From the Confluxia workspace root, run:

```sh
cd frontend
yarn install --immutable
yarn dev
```

Open `http://127.0.0.1:5173`. Vite prints the URL when it starts. If your Yarn launcher cannot find Yarn 4, run `node ../contracts/.yarn/releases/yarn-4.19.0.cjs install --immutable` and `node ../contracts/.yarn/releases/yarn-4.19.0.cjs dev` from `frontend/`.

`yarn typecheck` checks the TypeScript. `yarn build` prepares the prover and writes the static application to `dist/`. `yarn preview` serves that build locally.

## Contracts and network

The [frontend testnet config](src/config/testnet.ts) contains the chain ID, default RPC URL, contract addresses, and pool deployment blocks. Update it when redeploying. The pools accept `0.1`, `1`, `10`, `100`, and `1000` TAO deposits. Each pool has its own Merkle tree. They share the Groth16 verifier, MiMC hasher, and fee contract. Stats are public reads. Deposits, withdrawals, and fee claims require a funded browser EVM wallet.

The default RPC is `https://test.chain.opentensor.ai`. Set `VITE_BITTENSOR_TESTNET_RPC_URL` in `.env.local` to override it. The browser needs CORS access to the endpoint. When `eth_getLogs` is disabled, the app finds deposit blocks with historical `eth_call` and fetches their transaction receipts.

## Withdrawal notes and proofs

Save the note before signing a deposit. Whoever holds the note can withdraw the deposit. The app keeps the note in memory and sends only the commitment on deposit. On withdrawal, it reconstructs the selected pool's Merkle path, generates the proof in a local Web Worker, and submits the proof and public inputs for a direct withdrawal. The signing wallet pays transaction gas, and the fee contract can deduct a protocol fee. The browser session's Activity list shows transaction hashes and receipt status. Closing or reloading the page clears that list.

The dev and build scripts read `withdraw.json`, `withdraw_proving_key.bin`, and `UPSTREAM-LICENSE` from the extracted [Confluxia v1 ceremony bundle](../contracts/ceremony/v1/README.md). The default location is `../contracts/ceremony/v1/artifacts/confluxia-groth16-v1/`. If the bundle is stored elsewhere, set `CONFLUXIA_PROVER_DIR` to its extracted directory before running either script. The scripts check the files against the ceremony SHA-256 manifest, then place them under the generated `public/prover/` directory with the worker. The circuit and key total approximately 34 MB and are fetched when a user withdraws. The legacy circuit evaluator uses dynamic evaluation inside the worker and the prover creates blob workers. If the static host enforces a Content Security Policy, configure its worker policies for this runtime.

The proof worker uses the [pinned websnark fork](https://github.com/tornadocash/websnark/tree/4c0af6a8b65aabea3c09f377f63c44e7a58afa6d) and its [matching snarkjs fork](https://github.com/peppersec/snarkjs/tree/869181cfaf7526fe8972073d31655493a04326d5). The included Yarn patch evaluates ready circuit components iteratively to fit browser worker stacks.

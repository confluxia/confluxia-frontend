import { parseEventLogs, isAddressEqual, isHex, size, toHex, zeroAddress, type Address, type Hex, type PublicClient } from 'viem'
import { depositEvent, poolAbi, pools, type Pool } from './contracts'
import { hashCommitment, hashNullifier, noteScalar } from './notes'
import { loadCircom } from './crypto-runtime'

type Leaf = { commitment: Hex; leafIndex: number }
const unavailableMethod = /method not allowed|not available|not supported|method not found/i

async function findDepositLeaves(client: PublicClient, pool: Pool, end: bigint, count: number): Promise<Leaf[]> {
  // The local node prunes historical logs. V3 commitments are append-only and
  // public. Fetch the entire prefix without identifying the user's leaf.
  if (pools.some(entry => isAddressEqual(entry.address, pool.address))) {
    const leaves: Leaf[] = []
    while (leaves.length < count) {
      const start = leaves.length
      const limit = Math.min(2048, count - start)
      const response = await fetch(`/api/v1/pools/${pool.address}/deposits?start=${start}&limit=${limit}`, {
        cache: 'no-store', signal: AbortSignal.timeout(20000),
      }).catch(() => null)
      if (!response?.ok) throw new Error('Cannot load finalized deposits. Please retry shortly.')
      const batch: Leaf[] = await response.json()
      if (batch.length !== limit || batch.some((leaf, i) =>
        leaf.leafIndex !== start + i || !isHex(leaf.commitment) || size(leaf.commitment) !== 32)) {
        throw new Error('Deposit history is incomplete. Wait for finalization and indexing, then retry.')
      }
      leaves.push(...batch)
    }
    return leaves
  }

  try {
    const logs = await client.getLogs({ address: pool.address, event: depositEvent, fromBlock: pool.start, toBlock: end, strict: true })
    if (logs.length === count) return logs.map(({ args }) => args)
  } catch (error) {
    const message = String(error)
    if (!unavailableMethod.test(message) && !/block range|exceed|too many|limit/i.test(message)) throw error
  }

  // The public testnet disables eth_getLogs. A historical nextIndex read lets us skip
  // ranges without deposits and fetch receipts only from blocks that changed the tree.
  const leaves: Leaf[] = []
  const readDeposits = async (start: bigint, finish: bigint, before: number, after: number) => {
    if (before === after) return
    if (start === finish) {
      const receipts = await client.getBlockReceipts({ blockNumber: start }).catch(async (error) => {
        if (!unavailableMethod.test(String(error))) throw error
        const { transactions } = await client.getBlock({ blockNumber: start })
        return Promise.all(transactions.map((hash) => client.getTransactionReceipt({ hash })))
      })
      const logs = receipts.flatMap(({ logs }) => logs.filter(({ address }) => isAddressEqual(address, pool.address)))
      const deposits = parseEventLogs({ abi: [depositEvent], logs, strict: true })
      if (deposits.length !== after - before) throw new Error('The RPC returned incomplete deposit receipts.')
      leaves.push(...deposits.map(({ args }) => args))
      return
    }
    const mid = (start + finish) / 2n
    const middle = await client.readContract({ address: pool.address, abi: poolAbi, functionName: 'nextIndex', blockNumber: mid })
    await readDeposits(start, mid, before, middle)
    await readDeposits(mid + 1n, finish, middle, after)
  }
  await readDeposits(pool.start, end, 0, count)
  return leaves
}

async function buildPath(leaves: bigint[], index: number, zero: bigint, levels: number) {
  const { buildMimcSponge } = await loadCircom()
  const mimc = await buildMimcSponge()
  const hash = (left: bigint, right: bigint) => mimc.F.toObject(mimc.multiHash([left, right]))
  const pathElements: string[] = []
  const pathIndices: number[] = []

  for (let level = 0; level < levels; level++) {
    pathElements.push((leaves[index ^ 1] ?? zero).toString())
    pathIndices.push(index % 2)
    const parents: bigint[] = []
    for (let i = 0; i < leaves.length; i += 2) parents.push(hash(leaves[i], leaves[i + 1] ?? zero))
    leaves = parents
    index = Math.floor(index / 2)
    zero = hash(zero, zero)
  }

  return { root: toHex(leaves[0], { size: 32 }), pathElements, pathIndices }
}

type Witness = {
  root: string
  nullifierHash: string
  recipient: string
  relayer: string
  fee: string
  refund: string
  nullifier: string
  secret: string
  pathElements: string[]
  pathIndices: number[]
}

function prove(witness: Witness) {
  const url = new URL(`${import.meta.env.BASE_URL}prover/proof-worker.js`, document.baseURI)
  return new Promise<Hex>((resolve, reject) => {
    const worker = new Worker(url)
    const timeout = window.setTimeout(() => finish(undefined, 'Proof generation timed out. Please try again.'), 180_000)

    function finish(proof?: unknown, error?: string) {
      window.clearTimeout(timeout)
      worker.terminate()
      if (typeof proof === 'string' && isHex(proof) && size(proof) === 256) resolve(proof)
      else reject(new Error(error || 'The prover returned an invalid result.'))
    }

    worker.onmessage = ({ data }) => finish(data.proof, data.error)
    worker.onerror = () => finish(undefined, 'The browser could not run the withdrawal prover.')
    worker.postMessage(witness)
  })
}

export async function prepareWithdrawal(
  client: PublicClient, pool: Pool, preimage: Uint8Array, recipient: Address, progress: (label: string) => void,
) {
  progress('Reading pool deposits…')
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 })
  const call = { address: pool.address, abi: poolAbi, blockNumber } as const
  const [commitment, nullifierHash, count, zero, levels, expectedRoot] = await Promise.all([
    hashCommitment(preimage),
    hashNullifier(preimage),
    client.readContract({ ...call, functionName: 'nextIndex' }),
    client.readContract({ ...call, functionName: 'ZERO_VALUE' }),
    client.readContract({ ...call, functionName: 'levels' }),
    client.readContract({ ...call, functionName: 'getLastRoot' }),
  ])
  if (count === 0) throw new Error('This pool has no deposits yet.')
  if (levels !== 20) throw new Error('The pool tree does not match the withdrawal circuit.')
  const logs = (await findDepositLeaves(client, pool, blockNumber, count)).sort((a, b) => a.leafIndex - b.leafIndex)
  if (logs.length !== count || logs.some((leaf, index) => leaf.leafIndex !== index)) {
    throw new Error('The RPC returned incomplete deposit history.')
  }
  const index = logs.findIndex((leaf) => leaf.commitment.toLowerCase() === commitment)
  if (index < 0) throw new Error('No confirmed deposit was found for this note.')
  const { root, pathElements, pathIndices } = await buildPath(logs.map((leaf) => BigInt(leaf.commitment)), index, zero, levels)
  if (root !== expectedRoot.toLowerCase()) throw new Error('The reconstructed Merkle root does not match the pool.')

  progress('Generating proof locally…')
  const proof = await prove({
    root: BigInt(root).toString(),
    nullifierHash: BigInt(nullifierHash).toString(),
    recipient: BigInt(recipient).toString(),
    relayer: '0',
    fee: '0',
    refund: '0',
    nullifier: noteScalar(preimage.subarray(0, 31)),
    secret: noteScalar(preimage.subarray(31)),
    pathElements,
    pathIndices,
  })

  const known = await client.readContract({ address: pool.address, abi: poolAbi, functionName: 'isKnownRoot', args: [root] })
  if (!known) throw new Error('The pool root expired during proving. Generate a new proof to retry.')
  return [proof, root, nullifierHash, recipient, zeroAddress, 0n, 0n] as const
}

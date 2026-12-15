import { defineChain, formatEther, parseAbi, parseAbiItem, parseEther, type Address, type PublicClient } from 'viem'
import { testnetDeployment } from './config/testnet'

export const testnet = defineChain({
  id: testnetDeployment.chainId,
  name: 'Bittensor EVM Testnet',
  nativeCurrency: { name: 'Testnet TAO', symbol: 'TAO', decimals: 18 },
  rpcUrls: { default: { http: [testnetDeployment.rpcUrl] } },
  testnet: true,
})

export const rpcUrl = import.meta.env.VITE_BITTENSOR_TESTNET_RPC_URL?.trim()
  || testnet.rpcUrls.default.http[0]

type PoolDeployment = (typeof testnetDeployment.pools)[number] | (typeof testnetDeployment.legacyPools)[number]

function poolWithValue(pool: PoolDeployment) {
  return { ...pool, value: parseEther(pool.amount) }
}

export const pools = testnetDeployment.pools.map(poolWithValue)
export const legacyPools = testnetDeployment.legacyPools.map(poolWithValue)
export type Pool = ReturnType<typeof poolWithValue>

export const protocol = testnetDeployment.protocol

const addressMappingAbi = parseAbi(['function addressMapping(address evmAddress) view returns (bytes32)'])
const nativeBalanceAbi = parseAbi(['function getFreeBalance(bytes32 account) view returns (uint256)'])
const weiPerRao = 1_000_000_000n

export async function readNativeBalanceWei(client: PublicClient, address: Address, blockNumber: bigint) {
  const account = await client.readContract({
    address: testnetDeployment.precompiles.addressMapping, abi: addressMappingAbi,
    functionName: 'addressMapping', args: [address], blockNumber,
  })
  const rao = await client.readContract({
    address: testnetDeployment.precompiles.balance, abi: nativeBalanceAbi,
    functionName: 'getFreeBalance', args: [account], blockNumber,
  })
  return rao * weiPerRao
}

export const poolAbi = parseAbi([
  'function deposit(bytes32 commitment) payable',
  'function withdraw(bytes proof, bytes32 root, bytes32 nullifierHash, address recipient, address relayer, uint256 fee, uint256 refund) payable',
  'function nextIndex() view returns (uint32)',
  'function levels() view returns (uint32)',
  'function ZERO_VALUE() view returns (uint256)',
  'function getLastRoot() view returns (bytes32)',
  'function isKnownRoot(bytes32 root) view returns (bool)',
  'function isSpent(bytes32 nullifierHash) view returns (bool)',
  'event Deposit(bytes32 indexed commitment, uint32 leafIndex, uint256 timestamp)',
  'event Withdrawal(address recipient, bytes32 nullifierHash, address indexed relayer, uint256 fee)',
])

export const depositEvent = parseAbiItem('event Deposit(bytes32 indexed commitment, uint32 leafIndex, uint256 timestamp)')

export const feeManagerAbi = parseAbi([
  'function owner() view returns (address)',
  'function MAX_WITHDRAWAL_FEE_BPS() view returns (uint16)',
  'function WITHDRAWAL_FEE_DELAY() view returns (uint64)',
  'function withdrawalFeeBps() view returns (uint16)',
  'function pendingWithdrawalFeeUpdate() view returns (uint16 feeBps, uint64 executeAfter)',
  'function accruedProtocolFees() view returns (uint256)',
  'function feeTreasury() view returns (address)',
  'function scheduleWithdrawalFeeUpdate(uint16 feeBps)',
  'function cancelWithdrawalFeeUpdate()',
  'function executeWithdrawalFeeUpdate()',
  'function setFeeTreasury(address treasury)',
  'function transferOwnership(address newOwner)',
  'function renounceOwnership()',
  'function claimProtocolFees()',
  'error FeeAboveMaximum(uint16 feeBps)',
  'error FeeUnchanged()',
  'error FeeUpdateAlreadyScheduled()',
  'error NoScheduledFeeUpdate()',
  'error FeeUpdateNotReady(uint64 executeAfter)',
  'error InvalidTreasury()',
  'error NoFeesToClaim()',
  'error TreasuryTransferFailed()',
])

export const feeManager = { address: protocol.feeManager, abi: feeManagerAbi } as const

export async function readWithdrawalFee(client: PublicClient) {
  const { number: blockNumber, timestamp } = await client.getBlock()
  const [rate, [pendingRate, executeAfter]] = await Promise.all([
    client.readContract({ ...feeManager, functionName: 'withdrawalFeeBps', blockNumber }),
    client.readContract({ ...feeManager, functionName: 'pendingWithdrawalFeeUpdate', blockNumber }),
  ])
  return {
    rate,
    pending: executeAfter === 0n ? null : { rate: pendingRate, executeAfter, ready: timestamp >= executeAfter },
  }
}

export type PendingFeeUpdate = NonNullable<Awaited<ReturnType<typeof readWithdrawalFee>>['pending']>

const feePercent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 })

export function formatFeeBps(bps: number) {
  return feePercent.format(bps / 10_000)
}

export function shortHex(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`
}

export function formatTao(value: bigint) {
  const [whole, decimals] = formatEther(value).split('.')
  const integer = new Intl.NumberFormat('en-US').format(BigInt(whole))
  return decimals ? `${integer}.${decimals}` : integer
}

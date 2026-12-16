import { defineChain, formatEther, parseAbi, parseEther } from 'viem'
import { testnetDeployment } from './config/testnet'

function envInteger(value: string | undefined, fallback: number, maximum: number) {
  const text = value?.trim()
  if (!text) return fallback
  const number = Number(text)
  if (!/^\d+$/.test(text) || number < 1 || number > maximum) throw new Error(`Invalid chain or subnet setting: ${text}`)
  return number
}

export const relayNetuid = envInteger(import.meta.env.VITE_BITTENSOR_NETUID, 727, 65_535)

export const testnet = defineChain({
  id: envInteger(import.meta.env.VITE_BITTENSOR_CHAIN_ID, testnetDeployment.chainId, Number.MAX_SAFE_INTEGER),
  name: 'Bittensor EVM Testnet',
  nativeCurrency: { name: 'Testnet TAO', symbol: 'TAO', decimals: 18 },
  rpcUrls: { default: { http: [testnetDeployment.rpcUrl] } },
  testnet: true,
})

export const rpcUrl = import.meta.env.VITE_BITTENSOR_TESTNET_RPC_URL?.trim()
  || testnet.rpcUrls.default.http[0]

function poolWithValue(pool: (typeof testnetDeployment.pools)[number]) {
  return { ...pool, value: parseEther(pool.amount) }
}

export const pools = testnetDeployment.pools.map(poolWithValue)
export type Pool = ReturnType<typeof poolWithValue>

export const protocol = testnetDeployment.protocol

export const poolAbi = parseAbi([
  'function deposit(bytes32 commitment) payable',
  'function withdraw(bytes proof, bytes32 root, bytes32 nullifierHash, address recipient, address relayer, uint256 fee, uint256 refund) payable',
  'event Deposit(bytes32 indexed commitment, uint32 leafIndex, uint256 timestamp)',
  'event Withdrawal(address recipient, bytes32 nullifierHash, address indexed relayer, uint256 fee)',
])

export const feeManagerAbi = parseAbi([
  'function setExitDelay(uint64 newDelay)',
  'function scheduleWithdrawalFeeUpdate(uint16 feeBps)',
  'function cancelWithdrawalFeeUpdate()',
  'function executeWithdrawalFeeUpdate()',
  'function setFeeTreasury(address treasury)',
  'function claimProtocolFees()',
  'error FeeAboveMaximum(uint16 feeBps)',
  'error FeeUnchanged()',
  'error FeeUpdateAlreadyScheduled()',
  'error NoScheduledFeeUpdate()',
  'error FeeUpdateNotReady(uint64 executeAfter)',
  'error FeeUpdateExpired(uint64 expiredAt)',
  'error InvalidTimelock()',
  'error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)',
  'error InvalidTreasury()',
  'error NoFeesToClaim()',
  'error TreasuryTransferFailed()',
])

export const feeManager = { address: protocol.feeManager, abi: feeManagerAbi } as const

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

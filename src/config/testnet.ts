import type { Address } from 'viem'

export const testnetDeployment = {
  chainId: 945,
  rpcUrl: 'https://test.chain.opentensor.ai',
  precompiles: {
    addressMapping: '0x000000000000000000000000000000000000080c',
    balance: '0x000000000000000000000000000000000000080e',
  },
  pools: [
    { amount: '0.1', address: '0xd65CF68D25d5885c74a016AB12EB3c1956437D7D', start: 8658966n },
    { amount: '1', address: '0xA71E2F77e5Cd3229ed07F35e518De93D1Cd81A3f', start: 8658967n },
    { amount: '10', address: '0x5E7cbEd4A0e2f7Da079ae0212B934bfBa803E24D', start: 8658968n },
    { amount: '100', address: '0x50933430A73DbEE7E0614f06E0B634ad43a18347', start: 8658969n },
    { amount: '1000', address: '0x34f6cf7390e4220f7C47D344bcd9E1351f92902A', start: 8658969n },
  ],
  legacyPools: [
    { amount: '0.1', address: '0xA5B36c12A8Fd24CEA3b5398113ff6b4cC21a5365', start: 8646608n },
    { amount: '1', address: '0xC33a52E3Ab25BAd1bb83FFe18c65DF533cD975a4', start: 8646609n },
    { amount: '10', address: '0x14b5C239e94f96306C276928F64A0123B4F77574', start: 8646610n },
    { amount: '100', address: '0xE5b1C6FA46103c249Af87f12E96C203728E36A98', start: 8646611n },
    { amount: '1000', address: '0x5e590004a71a38911942BFbA3771AD354cA2801d', start: 8646612n },
  ],
  protocol: {
    feeManager: '0x8AD8A2F007c9b32bF02B89bBeeEd6D08a9D0D15E',
    hasher: '0xFa8AA2eE3c5B8Ff7bc8f7AD2aB09BB1A3508e048',
    verifier: '0x2d82106456049E8Bb3798E44547C423304998d00',
  },
} as const satisfies {
  chainId: number
  rpcUrl: string
  precompiles: Record<'addressMapping' | 'balance', Address>
  pools: readonly { amount: string; address: Address; start: bigint }[]
  legacyPools: readonly { amount: string; address: Address; start: bigint }[]
  protocol: Record<'feeManager' | 'hasher' | 'verifier', Address>
}

import { bytesToHex, hexToBytes, toHex, type Hex } from 'viem'
import { legacyPools, pools, testnet, type Pool } from './contracts'
import { loadCircom } from './crypto-runtime'

const prefix = `confluxia-v2:${testnet.id}:`
const notePattern = /^confluxia-v2:(\d+):(0x[0-9a-f]{40}):(0x[0-9a-f]{124})$/i
const legacyNotePattern = /^confluxia-v1:(\d+):(0\.1|1|10|100|1000):(0x[0-9a-f]{124})$/i
let pedersen: ReturnType<typeof import('circomlibjs').buildPedersenHash> | undefined

export function createNote(pool: Pool) {
  const preimage = crypto.getRandomValues(new Uint8Array(62))
  return { pool, preimage, text: `${prefix}${pool.address}:${bytesToHex(preimage)}` }
}

export function parseNote(value: string) {
  const text = value.trim()
  const match = notePattern.exec(text)
  const legacy = legacyNotePattern.exec(text)
  const parts = match ?? legacy
  if (!parts || Number(parts[1]) !== testnet.id) {
    throw new Error('Enter a Confluxia withdrawal note for Bittensor Testnet.')
  }
  const pool = match
    ? [...pools, ...legacyPools].find(({ address }) => address.toLowerCase() === parts[2].toLowerCase())
    : legacyPools.find(({ amount }) => amount === parts[2])
  if (!pool) throw new Error('This withdrawal note references an unknown pool.')
  return { pool, preimage: hexToBytes(parts[3] as Hex) }
}

async function hashToField(bytes: Uint8Array) {
  pedersen ??= loadCircom().then(({ buildPedersenHash }) => buildPedersenHash()).catch((error) => {
    pedersen = undefined
    throw error
  })
  const hasher = await pedersen
  const { babyJub } = hasher
  const point = babyJub.unpackPoint(hasher.hash(bytes))
  if (!point) throw new Error('Could not compute the note commitment.')
  return toHex(babyJub.F.toObject(point[0]), { size: 32 })
}

export const hashCommitment = hashToField
export const hashNullifier = (preimage: Uint8Array) => hashToField(preimage.subarray(0, 31))

export function noteScalar(bytes: Uint8Array) {
  return BigInt(bytesToHex(bytes.slice().reverse())).toString()
}

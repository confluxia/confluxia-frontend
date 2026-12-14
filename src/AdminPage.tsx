import { useState, type FormEvent } from 'react'
import { Percent, ShieldCheck, Wallet } from 'lucide-react'
import { getAddress, isAddress, isAddressEqual, zeroAddress, type Address } from 'viem'
import { formatFeeBps, formatTao, protocol } from './contracts'

export const adminActions = {
  setWithdrawalFeeBps: 'Withdrawal fee update',
  setFeeTreasury: 'Treasury update',
  transferOwnership: 'Ownership transfer',
  renounceOwnership: 'Ownership renunciation',
} as const

export type AdminCall =
  | { functionName: 'setWithdrawalFeeBps'; args: [number] }
  | { functionName: 'setFeeTreasury' | 'transferOwnership'; args: [Address] }
  | { functionName: 'renounceOwnership'; args: [] }

type AdminPageProps = {
  owner: Address
  feeBps?: number
  maxFeeBps?: number
  feeRateLabel: string
  feeLimitError: boolean
  treasury?: { treasury: Address; accrued: bigint }
  treasuryError: boolean
  operation: string
  feedback?: { text: string; error: boolean }
  update: (call: AdminCall) => Promise<void>
  claim: () => Promise<void>
}

function readAddress(value: string) {
  const address = value.trim()
  return isAddress(address) && !isAddressEqual(address, zeroAddress) ? getAddress(address) : undefined
}

export function AdminPage({
  owner, feeBps, maxFeeBps, feeRateLabel, feeLimitError, treasury, treasuryError, operation, feedback, update, claim,
}: AdminPageProps) {
  const [newFee, setNewFee] = useState('')
  const [newTreasury, setNewTreasury] = useState('')
  const [newOwner, setNewOwner] = useState('')
  const [validation, setValidation] = useState<{ field: 'fee' | 'treasury' | 'owner'; message: string }>()
  const [confirmRenounce, setConfirmRenounce] = useState(false)
  const busy = Boolean(operation)

  function saveFee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (maxFeeBps === undefined) return
    const next = Number(newFee)
    if (!newFee.trim() || !Number.isInteger(next) || next < 0 || next > maxFeeBps) {
      setValidation({ field: 'fee', message: `Enter a whole number from 0 to ${maxFeeBps} basis points.` })
      return
    }
    if (next === feeBps) return
    setValidation(undefined)
    void update({ functionName: 'setWithdrawalFeeBps', args: [next] })
  }

  function saveTreasury(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = readAddress(newTreasury)
    if (!next || isAddressEqual(next, protocol.minerPool)) {
      setValidation({ field: 'treasury', message: 'Enter a valid treasury address other than the fee contract address.' })
      return
    }
    setValidation(undefined)
    void update({ functionName: 'setFeeTreasury', args: [next] })
  }

  function transferOwner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = readAddress(newOwner)
    if (!next || isAddressEqual(next, owner) || isAddressEqual(next, protocol.minerPool)) {
      setValidation({ field: 'owner', message: 'Enter a different, valid owner wallet address.' })
      return
    }
    setValidation(undefined)
    void update({ functionName: 'transferOwnership', args: [next] })
  }

  const nextTreasury = readAddress(newTreasury)

  return (
    <>
      <section className="panel admin-heading" aria-labelledby="admin-title">
        <div className="panel-heading">
          <span className="section-icon"><ShieldCheck size={21} aria-hidden="true" /></span>
          <div><h1 id="admin-title">Admin</h1><p>Manage Confluxia’s shared fee contract on Bittensor Testnet.</p></div>
        </div>
        <div className="admin-address"><span>Fee contract</span><code>{protocol.minerPool}</code></div>
      </section>

      {(operation || feedback) && <p className={`admin-feedback ${feedback?.error && !operation ? 'error' : ''}`}
        role={feedback?.error && !operation ? 'alert' : 'status'}>{operation || feedback?.text}</p>}

      <div className="admin-grid">
        <section className="panel admin-card" aria-labelledby="admin-fee-title">
          <div className="panel-heading">
            <span className="section-icon"><Percent size={19} aria-hidden="true" /></span>
            <div><h2 id="admin-fee-title">Withdrawal fee</h2><p>Applies across all pools.</p></div>
          </div>
          <div className="admin-value"><span>Current rate</span><strong>{feeRateLabel}</strong></div>
          <form className="admin-form" onSubmit={saveFee}>
            <label htmlFor="admin-fee-bps">New rate in basis points</label>
            <input id="admin-fee-bps" type="number" inputMode="numeric" min={0} max={maxFeeBps} step={1} required
              aria-describedby="admin-fee-limit" value={newFee} placeholder={feeBps?.toString()} disabled={busy || maxFeeBps === undefined}
              onChange={(event) => { setNewFee(event.target.value); setValidation(undefined) }} />
            <small id="admin-fee-limit">{maxFeeBps === undefined ? feeLimitError ? 'Fee limit unavailable.' : 'Loading fee limit…' : `0 to ${maxFeeBps} basis points. ${maxFeeBps} bps = ${formatFeeBps(maxFeeBps)}.`}</small>
            {validation?.field === 'fee' && <p className="feedback error" role="alert">{validation.message}</p>}
            <button type="submit" className="primary-button" disabled={busy || maxFeeBps === undefined || !newFee || Number(newFee) === feeBps}>Update fee rate</button>
          </form>
        </section>

        <section className="panel admin-card" aria-labelledby="admin-treasury-title">
          <div className="panel-heading">
            <span className="section-icon"><Wallet size={19} aria-hidden="true" /></span>
            <div><h2 id="admin-treasury-title">Fee treasury</h2><p>Receives fees from all pools.</p></div>
          </div>
          <div className="admin-address"><span>Current treasury</span><code>{treasury?.treasury ?? (treasuryError ? 'Unavailable' : 'Loading…')}</code></div>
          <form className="admin-form" onSubmit={saveTreasury}>
            <label htmlFor="admin-new-treasury">New treasury address</label>
            <input id="admin-new-treasury" spellCheck={false} autoComplete="off" placeholder="0x…" required value={newTreasury} disabled={busy}
              onChange={(event) => { setNewTreasury(event.target.value); setValidation(undefined) }} />
            {validation?.field === 'treasury' && <p className="feedback error" role="alert">{validation.message}</p>}
            <button type="submit" className="primary-button" disabled={busy || !newTreasury || Boolean(treasury && nextTreasury && isAddressEqual(treasury.treasury, nextTreasury))}>Update treasury</button>
          </form>
          <div className="admin-claim">
            <div><span>Accrued fees</span><strong>{treasury ? `${formatTao(treasury.accrued)} TAO` : treasuryError ? 'Unavailable' : 'Loading…'}</strong></div>
            <button type="button" className="secondary-button" disabled={busy || !treasury?.accrued} onClick={() => void claim()}>Send to treasury</button>
          </div>
        </section>

        <section className="panel admin-card admin-ownership" aria-labelledby="admin-owner-title">
          <div className="panel-heading">
            <span className="section-icon"><ShieldCheck size={19} aria-hidden="true" /></span>
            <div><h2 id="admin-owner-title">Ownership</h2><p>The owner controls the fee rate and treasury.</p></div>
          </div>
          <div className="admin-address"><span>Current owner</span><code>{owner}</code></div>
          <form className="admin-form" onSubmit={transferOwner}>
            <label htmlFor="admin-new-owner">New owner wallet address</label>
            <input id="admin-new-owner" spellCheck={false} autoComplete="off" placeholder="0x…" required value={newOwner} disabled={busy}
              aria-describedby="admin-transfer-note" onChange={(event) => { setNewOwner(event.target.value); setValidation(undefined) }} />
            <small id="admin-transfer-note">The new owner gets admin access when the transfer confirms.</small>
            {validation?.field === 'owner' && <p className="feedback error" role="alert">{validation.message}</p>}
            <button type="submit" className="secondary-button" disabled={busy || !newOwner}>Transfer ownership</button>
          </form>
          <div className="admin-renounce">
            <p>Renouncing ownership permanently freezes the fee rate and treasury address.</p>
            {confirmRenounce ? <div className="admin-buttons">
              <button type="button" className="danger-button" disabled={busy} onClick={() => {
                setConfirmRenounce(false)
                void update({ functionName: 'renounceOwnership', args: [] })
              }}>Confirm renunciation</button>
              <button type="button" className="secondary-button" onClick={() => setConfirmRenounce(false)}>Cancel</button>
            </div> : <button type="button" className="danger-button" disabled={busy} onClick={() => setConfirmRenounce(true)}>Renounce ownership</button>}
          </div>
        </section>
      </div>
    </>
  )
}

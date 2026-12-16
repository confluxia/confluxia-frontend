import { useState, type FormEvent } from 'react'
import { Percent, ShieldCheck, Wallet } from 'lucide-react'
import { getAddress, isAddress, isAddressEqual, zeroAddress, type Address } from 'viem'
import type { Manager } from './api'
import { formatFeeBps, formatTao, protocol } from './contracts'
import { FeeUpdateNotice } from './FeeUpdateNotice'

export const feeManagerActions = {
  setExitDelay: 'Exit delay update',
  scheduleWithdrawalFeeUpdate: 'Fee scheduling',
  cancelWithdrawalFeeUpdate: 'Fee update cancellation',
  executeWithdrawalFeeUpdate: 'Fee update execution',
  setFeeTreasury: 'Treasury update',
} as const

export type FeeManagerCall =
  | { functionName: 'setExitDelay'; args: [bigint] }
  | { functionName: 'scheduleWithdrawalFeeUpdate'; args: [number] }
  | { functionName: 'setFeeTreasury'; args: [Address] }
  | { functionName: 'cancelWithdrawalFeeUpdate' | 'executeWithdrawalFeeUpdate'; args: [] }

type AdminPageProps = {
  manager?: Manager
  unavailable: boolean
  feeRateLabel: string
  operation: string
  feedback?: { text: string; error: boolean }
  update: (call: FeeManagerCall) => Promise<void>
  claim: () => Promise<void>
}

function readAddress(value: string) {
  const address = value.trim()
  return isAddress(address) && !isAddressEqual(address, zeroAddress) ? getAddress(address) : undefined
}

export function AdminPage({ manager, unavailable, feeRateLabel, operation, feedback, update, claim }: AdminPageProps) {
  const [newFee, setNewFee] = useState('')
  const [newTreasury, setNewTreasury] = useState('')
  const [validation, setValidation] = useState<{ field: 'fee' | 'treasury'; message: string }>()
  const busy = Boolean(operation)
  const { maxFeeBps, rate: feeBps, pending, exitDelay, pendingExitDelay } = manager ?? {}
  const delay = manager?.feeDelay
  const notice = delay === undefined ? '' : delay % 3600 === 0 ? `${delay / 3600} hours` : `${delay} seconds`
  const canSchedule = pending === null && !unavailable && !busy && maxFeeBps !== undefined

  function saveFee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSchedule) return
    const next = Number(newFee)
    if (!newFee.trim() || !Number.isInteger(next) || next < 0 || next > maxFeeBps) {
      setValidation({ field: 'fee', message: `Enter a whole number from 0 to ${maxFeeBps} basis points.` })
      return
    }
    if (next === feeBps) return
    setValidation(undefined)
    void update({ functionName: 'scheduleWithdrawalFeeUpdate', args: [next] })
  }

  function saveTreasury(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = readAddress(newTreasury)
    if (!next || isAddressEqual(next, protocol.feeManager)) {
      setValidation({ field: 'treasury', message: 'Enter a valid treasury address other than the fee contract address.' })
      return
    }
    setValidation(undefined)
    void update({ functionName: 'setFeeTreasury', args: [next] })
  }

  const nextTreasury = readAddress(newTreasury)

  return (
    <>
      <section className="panel admin-heading" aria-labelledby="admin-title">
        <div className="panel-heading">
          <span className="section-icon"><ShieldCheck size={21} aria-hidden="true" /></span>
          <div><h1 id="admin-title">Admin</h1><p>Manage Confluxia’s shared fee contract on Bittensor Testnet.</p></div>
        </div>
        <div className="admin-address"><span>Fee manager</span><code>{protocol.feeManager}</code></div>
      </section>

      {(operation || feedback) && <p className={`admin-feedback ${feedback?.error && !operation ? 'error' : ''}`}
        role={feedback?.error && !operation ? 'alert' : 'status'}>{operation || feedback?.text}</p>}

      <div className="admin-grid">
        <section className="panel admin-card" aria-labelledby="admin-fee-title">
          <div className="panel-heading">
            <span className="section-icon"><Percent size={19} aria-hidden="true" /></span>
            <div><h2 id="admin-fee-title">Withdrawal fee</h2><p>Applies across the current pools.</p></div>
          </div>
          <div className="admin-value"><span>Current rate</span><strong>{feeRateLabel}</strong></div>
          {pending && !unavailable ? <FeeUpdateNotice pending={pending} busy={busy}
            execute={() => void update({ functionName: 'executeWithdrawalFeeUpdate', args: [] })}
            cancel={() => void update({ functionName: 'cancelWithdrawalFeeUpdate', args: [] })} />
          : unavailable ? <p className="feedback error">Fee schedule unavailable.</p>
          : <form className="admin-form" onSubmit={saveFee}>
            <label htmlFor="admin-fee-bps">New rate in basis points</label>
            <input id="admin-fee-bps" type="number" inputMode="numeric" min={0} max={maxFeeBps} step={1} required
              aria-describedby="admin-fee-limit" value={newFee} placeholder={feeBps?.toString()} disabled={!canSchedule}
              onChange={(event) => { setNewFee(event.target.value); setValidation(undefined) }} />
            <small id="admin-fee-limit">{maxFeeBps === undefined ? unavailable ? 'Fee rules unavailable.' : 'Loading fee rules…'
              : `0 to ${maxFeeBps} basis points. The update can be applied after ${notice}.`}</small>
            {validation?.field === 'fee' && <p className="feedback error" role="alert">{validation.message}</p>}
            <button type="submit" className="primary-button" disabled={!canSchedule || !newFee || Number(newFee) === feeBps}>Schedule fee update</button>
          </form>}
        </section>

        <section className="panel admin-card" aria-labelledby="admin-treasury-title">
          <div className="panel-heading">
            <span className="section-icon"><Wallet size={19} aria-hidden="true" /></span>
            <div><h2 id="admin-treasury-title">Fee treasury</h2><p>Receives fees from all pools.</p></div>
          </div>
          <div className="admin-address"><span>Current treasury</span><code>{manager?.treasury ?? (unavailable ? 'Unavailable' : 'Loading…')}</code></div>
          <form className="admin-form" onSubmit={saveTreasury}>
            <label htmlFor="admin-new-treasury">New treasury address</label>
            <input id="admin-new-treasury" spellCheck={false} autoComplete="off" placeholder="0x…" required value={newTreasury} disabled={busy}
              onChange={(event) => { setNewTreasury(event.target.value); setValidation(undefined) }} />
            {validation?.field === 'treasury' && <p className="feedback error" role="alert">{validation.message}</p>}
            <button type="submit" className="primary-button" disabled={busy || !newTreasury || Boolean(manager && nextTreasury && isAddressEqual(manager.treasury, nextTreasury))}>Update treasury</button>
          </form>
          <div className="admin-claim">
            <div><span>Accrued fees</span><strong>{manager ? `${formatTao(manager.accrued)} TAO` : unavailable ? 'Unavailable' : 'Loading…'}</strong></div>
            <button type="button" className="secondary-button" disabled={busy || !manager?.accrued} onClick={() => void claim()}>Send to treasury</button>
          </div>
        </section>

        {exitDelay !== undefined && (
          <section className="panel admin-card">
            <div className="panel-heading">
              <span className="section-icon"><ShieldCheck size={19} /></span>
              <div><h2>Relayer exit delay</h2><p>New exits wait {exitDelay} seconds. Pending exits keep their unlock time.
                {pendingExitDelay && <> Rises to {pendingExitDelay.delay} seconds on {new Date(pendingExitDelay.effectiveAt * 1000).toLocaleString()}.</>}</p></div>
            </div>
            <form className="admin-form" key={exitDelay} onSubmit={event => {
              event.preventDefault()
              const seconds = Number(new FormData(event.currentTarget).get('seconds'))
              if (Number.isInteger(seconds) && seconds >= 3600 && seconds <= 31536000)
                void update({ functionName: 'setExitDelay', args: [BigInt(seconds)] })
            }}>
              <label htmlFor="exit-delay">Delay in seconds (1 hour to 365 days)</label>
              <input id="exit-delay" name="seconds" type="number" min="3600" max="31536000" required
                disabled={busy} defaultValue={exitDelay} />
              <button className="secondary-button" disabled={busy}>Update exit delay</button>
            </form>
          </section>
        )}
      </div>
    </>
  )
}

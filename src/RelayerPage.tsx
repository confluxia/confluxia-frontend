import { useState } from 'react'
import { getAddress, isAddress, zeroAddress } from 'viem'
import { ArrowUpFromLine } from 'lucide-react'
import { formatTao, testnet } from './contracts'
import { parseNote } from './notes'
import { prepareWithdrawal } from './proofs'
import { useRelayInfo } from './relayInfo'
import { RelayersPanel } from './RelayersPanel'
import { TxLink } from './Links'

type Quote = { token: string; operator: string; fee: string }

async function relayRequest<T>(path: string, body: object): Promise<T> {
  const response = await fetch('/api/v1/relay/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(path === 'quote' ? 'No relayer is available. Try again later.' : 'The relay service did not accept the request.')
  return response.json()
}

function RelayedWithdrawal() {
  const [noteInput, setNoteInput] = useState('')
  const [recipient, setRecipient] = useState('')
  const [operation, setOperation] = useState('')
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean; tx?: string }>()
  const info = useRelayInfo()
  let note: ReturnType<typeof parseNote> | undefined
  try { note = parseNote(noteInput) } catch { note = undefined }
  // The backend charges this rate. A quote that differs is refused below.
  const fee = note ? note.pool.value * 5n / 10000n : 0n
  const busy = Boolean(operation)
  // Why a request cannot be made right now, shown next to the button.
  const blocked = !info.data ? '' : info.data.mode === 'private'
    ? !info.data.private_online ? 'The relayer is offline. Try again later, or withdraw from the Pools page.' : ''
    : !info.data.open ? 'Relaying is switched off. Withdraw from the Pools page instead.' : ''

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!note) return
    setFeedback(undefined)
    let sent = false
    try {
      if (!isAddress(recipient.trim()) || getAddress(recipient.trim()) === zeroAddress) throw new Error('Enter a valid, nonzero EVM recipient address.')
      const to = getAddress(recipient.trim())
      setOperation('Reserving a relayer…')
      const quote = await relayRequest<Quote>('quote', { pool: note.pool.address, recipient: to })
      const operator = getAddress(quote.operator)
      if (operator === zeroAddress || operator === to || quote.fee !== fee.toString()) throw new Error('Invalid relay quote.')
      const [proof, root, nullifier] = await prepareWithdrawal(note.pool, note.preimage, to, setOperation, operator, fee)
      await relayRequest('proof', { token: quote.token, proof, root, nullifier })
      sent = true
      setOperation('Waiting for the relayer…')
      for (let i = 0; i < 50; i++) {
        await new Promise((resolve) => setTimeout(resolve, 3000))
        const status = await relayRequest<{ state: string; tx: string | null }>('status', { token: quote.token })
        if (status.state === 'finalized' && status.tx) {
          setFeedback({ text: 'Withdrawn. Transaction', tx: status.tx })
          setNoteInput('')
          setRecipient('')
          return
        }
        if (!['ready', 'accepted'].includes(status.state)) break
      }
      throw new Error('The relay is unconfirmed.')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Request failed.'
      setFeedback({ error: true, text: sent ? `${message} Keep your note and check the recipient before retrying. The proof may still execute.` : message })
    } finally { setOperation('') }
  }

  return <section className="panel transaction-panel relayer-withdraw" aria-labelledby="relayed-title">
    <div className="panel-heading">
      <span className="section-icon"><ArrowUpFromLine size={19} aria-hidden="true" /></span>
      <div><h2 id="relayed-title">Withdraw through a relayer</h2><p>No wallet or gas needed. The relayer's fee comes out of the withdrawal.</p></div>
    </div>
    <form className="withdraw-fields" onSubmit={(event) => void submit(event)}>
      <label htmlFor="relay-note">Withdrawal note</label>
      <textarea id="relay-note" rows={2} spellCheck={false} autoComplete="off" placeholder={`confluxia-v2:${testnet.id}:…`}
        value={noteInput} disabled={busy} onChange={(event) => { setNoteInput(event.target.value); setFeedback(undefined) }} />
      <label htmlFor="relay-recipient">Recipient address</label>
      <input id="relay-recipient" spellCheck={false} autoComplete="off" placeholder="0x…" value={recipient}
        disabled={busy} onChange={(event) => setRecipient(event.target.value)} />
      {note && <p className="index-note">Relayer fee 0.05% ({formatTao(fee)} TAO of {note.pool.amount} TAO). The protocol fee is taken too.</p>}
      <p className="index-note">Your browser makes the proof. Only the proof and its public inputs go to the relay service.</p>
      {blocked && <p className="withdrawal-fee-reminder relay-blocked" role="status">{blocked}</p>}
      <button type="submit" className="primary-button action-button" disabled={busy || !note || !recipient.trim() || !info.data?.enabled || Boolean(blocked)}>
        {operation || 'Generate Proof & Relay'}</button>
      {feedback && <p className={`feedback ${feedback.error ? 'error' : ''}`} role={feedback.error ? 'alert' : 'status'}>{feedback.text}{feedback.tx && <> <TxLink hash={feedback.tx} full /></>}</p>}
    </form>
  </section>
}

export function RelayerPage() {
  // The list of miners' relayers only matters when miners relay.
  const mode = useRelayInfo().data?.mode
  return <>
    <h1 className="workspace-title">Relayer</h1>
    <RelayedWithdrawal />
    {mode === 'public' && <RelayersPanel />}
  </>
}

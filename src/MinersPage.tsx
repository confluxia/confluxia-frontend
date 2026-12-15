import { useState } from 'react'
import { Users } from 'lucide-react'
import { formatTao } from './contracts'

type Challenge = { challenge_id: string; message: string }
type Windows = Record<string, { total_wei: string }>
type Report = { windows: Windows; addresses: { evm_address: string; windows: Windows }[] }

async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch('/api/v1/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(response.status === 422 ? 'Check the hotkey or signature format.' :
    'Could not verify the request. Generate a new challenge and try again.')
  return response.json()
}

export function MinersPage() {
  const [hotkey, setHotkey] = useState('')
  const [signature, setSignature] = useState('')
  const [challenge, setChallenge] = useState<Challenge>()
  const [report, setReport] = useState<Report>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  function reset() {
    setChallenge(undefined)
    setReport(undefined)
    setError('')
    setSignature('')
  }
  async function submit() {
    setBusy(true)
    setError('')
    try {
      if (!challenge) {
        setChallenge(await post<Challenge>('auth/challenge', { purpose: 'list_addresses', hotkey: hotkey.trim() }))
      } else {
        setReport(await post<Report>('miner/addresses/query', {
          challenge_id: challenge.challenge_id, hotkey_signature: signature.trim(),
        }))
        setSignature('')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.')
    } finally { setBusy(false) }
  }
  return <>
    <h1 className="workspace-title">Miners</h1>
    <section className="panel">
      <div className="panel-heading activity-heading">
        <span className="section-icon"><Users size={19} /></span>
        <div><h2>Miner volume</h2><p>Verify your Bittensor hotkey to see your linked wallets and their volume.</p></div>
      </div>
      <form className="admin-form admin-card" onSubmit={event => { event.preventDefault(); void submit() }}>
        <label htmlFor="hotkey">Public hotkey address</label>
        <input id="hotkey" required pattern="5[1-9A-HJ-NP-Za-km-z]{47}" placeholder="SS58 address starting with 5"
          disabled={busy || !!challenge} value={hotkey} onChange={event => setHotkey(event.target.value)} />
        {challenge && !report && <>
          <p>Sign this exact message with your sr25519 hotkey within five minutes. Never enter your private key or seed phrase.</p>
          <pre className="challenge">{challenge.message}</pre>
          <label htmlFor="signature">Message signature</label>
          <input id="signature" required pattern="0x[0-9a-fA-F]{128}" placeholder="0x…" value={signature}
            onChange={event => setSignature(event.target.value)} autoComplete="off" />
        </>}
        {error && <p role="alert">{error}</p>}
        {!report && <button className="text-button" disabled={busy}>{busy ? 'Loading…' : challenge ? 'View volume' : 'Generate challenge'}</button>}
        {challenge && <button className="text-button" disabled={busy} type="button" onClick={reset}>{report ? 'Clear report' : 'Start over'}</button>}
      </form>
      {report && <>
        <div className="volume-metrics">{['24h', '7d', 'all'].map(key => <div key={key}>
          <span>{key === 'all' ? 'All indexed history' : key}</span>
          <strong>{formatTao(BigInt(report.windows[key].total_wei))} TAO</strong>
        </div>)}</div>
        {report.addresses.map(row => <p className="index-note" key={row.evm_address} style={{ overflowWrap: 'anywhere' }}>
          {row.evm_address} · {formatTao(BigInt(row.windows['24h'].total_wei))} TAO in 24h
        </p>)}
        {!report.addresses.length && <p className="index-note">No wallets are linked to this hotkey.</p>}
      </>}
    </section>
  </>
}

import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { formatTao, pools, shortHex } from './contracts'
import { alpha, capacity, positionStatus, type Position } from './RelayersPanel'

type Challenge = { challenge_id: string; message: string }
type Windows = Record<string, { total_wei: string }>
type Report = {
  hotkey: string; netuid: number
  neuron: { uid: number; incentive: number; emission_rao: string } | null
  operators: {
    evm_address: string; registered: boolean; position: Position | null
    reserved_wei: string; available_wei: string; paused: boolean; last_poll: string | null
  }[]
  earnings: { jobs: number; fee_wei: string; jobs_24h: number; fee_wei_24h: string }
  reward_24h: Record<'traffic_fees_wei' | 'traffic_gas_wei' | 'traffic_reward_wei' | 'relay_gas_wei' | 'relay_reward_wei' | 'owed_wei', string> | null
  recent_jobs: { id: string; pool: string; fee_wei: string; state: string; created: string; tx: string | null }[]
  traffic: { windows: Windows; addresses: { evm_address: string; windows: Windows }[] }
}

async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch('/api/v1/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  if (!response || response.status >= 500) throw new Error('The service is unavailable. Please retry shortly.')
  if (!response.ok) throw new Error(response.status === 422 ? 'Check the hotkey or signature format.' :
    'Could not verify the signature. Start over to get a new message.')
  return response.json()
}

const jobLabels: Record<string, string> = {
  quoted: 'Reserved', ready: 'Assigned', accepted: 'In progress', finalized: 'Paid', expired: 'Expired',
  uncredited: 'Not credited', quarantined: 'Under review',
}

function Metrics({ rows }: { rows: [string, string][] }) {
  return <div className="volume-metrics">{rows.map(([label, value]) =>
    <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
}

function ReportView({ report }: { report: Report }) {
  const { neuron, operators, earnings, traffic, reward_24h: reward, recent_jobs: jobs } = report
  const volume = new Map(traffic.addresses.map((row) => [row.evm_address, row.windows['24h'].total_wei]))
  const credited = operators.flatMap(({ evm_address, position }) => {
    const amount = BigInt(position?.claimable_tao_wei ?? '0')
    return amount > 0n ? [{ evm_address, amount }] : []
  })
  return <>
    <p className="index-note">{neuron
      ? <>Registered on SN{report.netuid} as UID {neuron.uid} · Emission {alpha(neuron.emission_rao)} alpha per tempo</>
      : <>This hotkey is not registered on SN{report.netuid}. Register it before relaying.</>}</p>
    <h3 className="report-title">Subnet reward for the last 24h</h3>
    <Metrics rows={[
      ['Traffic', formatTao(BigInt(reward?.traffic_reward_wei ?? '0')) + ' TAO'],
      ['Relaying', formatTao(BigInt(reward?.relay_reward_wei ?? '0')) + ' TAO'],
      ['Total', formatTao(BigInt(reward?.owed_wei ?? '0')) + ' TAO'],
    ]} />
    <p className="index-note">Validators use this estimate to set weights. Bittensor pays it in alpha, and the amount can be lower when miner emission is short.</p>
    <h3 className="report-title">Relayer</h3>
    <Metrics rows={[
      ['Fees in 24h', formatTao(BigInt(earnings.fee_wei_24h)) + ' TAO'], ['Relays in 24h', String(earnings.jobs_24h)],
      ['Fees all time', formatTao(BigInt(earnings.fee_wei)) + ' TAO'],
    ]} />
    <h3 className="report-title">Traffic maker</h3>
    <Metrics rows={[
      ['Volume in 24h', formatTao(BigInt(traffic.windows['24h'].total_wei)) + ' TAO'],
      ['Volume in 7d', formatTao(BigInt(traffic.windows['7d'].total_wei)) + ' TAO'],
      ['All indexed volume', formatTao(BigInt(traffic.windows.all.total_wei)) + ' TAO'],
    ]} />
    <h3 className="report-title">Linked wallets</h3>
    {operators.length === 0 ? <p className="index-note">No wallets are linked. Run <code>confluxia link</code> in the miner CLI.</p>
      : <div className="table-scroll"><table className="pool-stats">
        <thead><tr><th>Wallet</th><th>Relayer status</th><th>Alpha staked</th><th>Free capacity (TAO)</th><th>Reserved (TAO)</th><th>Volume 24h (TAO)</th></tr></thead>
        <tbody>{operators.map((row) => {
          const status = row.paused ? { label: 'Paused', tone: 'reverted' }
            : !row.position ? { label: 'Not staked', tone: '' }
            : !row.registered ? { label: 'Not registered', tone: 'reverted' } : positionStatus(row.position)
          return <tr key={row.evm_address}>
            <th scope="row"><code title={row.evm_address}>{shortHex(row.evm_address)}</code></th>
            <td><span className={`tx-status ${status.tone}`}>{status.label}</span></td>
            <td>{row.position ? alpha(row.position.alpha_rao) : '—'}</td>
            <td>{capacity(row.available_wei)}</td><td>{formatTao(BigInt(row.reserved_wei))}</td>
            <td>{formatTao(BigInt(volume.get(row.evm_address) ?? '0'))}</td>
          </tr>
        })}</tbody>
      </table></div>}
    {credited.map(({ evm_address, amount }) => <p className="index-note" key={evm_address}>
      <code title={evm_address}>{shortHex(evm_address)}</code> has a claim on {formatTao(amount)} TAO held by the contract.
      Only <code>redeemTao</code> pays it, once the subnet’s alpha was converted to TAO. Leaving with <code>exit</code> gives it up.</p>)}
    <h3 className="report-title">Recent relay jobs</h3>
    {jobs.length === 0 ? <p className="index-note">No relay jobs yet. Run <code>confluxia relay --loop</code> after staking.</p>
      : <div className="table-scroll"><table className="pool-stats">
        <thead><tr><th>Created</th><th>Status</th><th>Pool</th><th>Fee (TAO)</th><th>Transaction</th></tr></thead>
        <tbody>{jobs.map((job) => <tr key={job.id}>
          <th scope="row">{new Date(job.created).toLocaleString()}</th>
          <td>{jobLabels[job.state] ?? job.state}</td>
          <td>{pools.find(({ address }) => address.toLowerCase() === job.pool)?.amount ?? shortHex(job.pool)} TAO</td>
          <td>{formatTao(BigInt(job.fee_wei))}</td>
          <td>{job.tx ? <code title={job.tx}>{shortHex(job.tx)}</code> : '—'}</td>
        </tr>)}</tbody>
      </table></div>}
  </>
}

export function MinerReport() {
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
        setChallenge(await post<Challenge>('auth/challenge', { purpose: 'miner_status', hotkey: hotkey.trim() }))
      } else {
        setReport(await post<Report>('miner/status', {
          challenge_id: challenge.challenge_id, hotkey_signature: signature.trim(),
        }))
        setSignature('')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.')
    } finally { setBusy(false) }
  }
  return <section className="panel leaderboard" aria-labelledby="my-miner-title">
    <div className="panel-heading activity-heading">
      <span className="section-icon"><UserRound size={19} /></span>
      <div><h2 id="my-miner-title">My miner</h2><p>Sign a message with your Bittensor hotkey to see your relayer stake, earnings, jobs and traffic. Only you can see this report.</p></div>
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
      {!report && <button className="text-button" disabled={busy}>{busy ? 'Loading…' : challenge ? 'View my report' : 'Get message to sign'}</button>}
      {challenge && <button className="text-button" disabled={busy} type="button" onClick={reset}>{report ? 'Clear report' : 'Start over'}</button>}
    </form>
    {report && <ReportView report={report} />}
  </section>
}

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { RadioTower } from 'lucide-react'
import { useSignMessage } from 'wagmi'
import type { Address } from 'viem'
import { useRelayInfo } from './relayInfo'

type Challenge = { challenge_id: string; message: string }

export async function post<T>(path: string, body: object): Promise<T> {
  const response = await fetch('/api/v1/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  if (!response || response.status >= 500) throw new Error('The service is unavailable. Please retry shortly.')
  if (response.status === 403) throw new Error('This hotkey is not an admin hotkey.')
  if (!response.ok) throw new Error(response.status === 422 ? 'Check the hotkey or signature format.' :
    'Could not verify the signature. Start over to get a new message.')
  return response.json()
}

/** Switches relaying on or off for every miner. The connected admin wallet signs a message, and sends no transaction. */
export function AdminRelaying({ owner }: { owner: Address }) {
  const client = useQueryClient()
  const sign = useSignMessage()
  const info = useRelayInfo()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const open = info.data?.open
  const enable = open === false

  async function submit() {
    setBusy(true)
    setError('')
    setDone('')
    try {
      const challenge = await post<Challenge>('admin/relaying/challenge', { evm_address: owner, enabled: enable })
      const signature = await sign.signMessageAsync({ account: owner, message: challenge.message })
      const result = await post<{ relaying_enabled: boolean }>(`admin/relaying/${enable ? 'enable' : 'disable'}`, {
        challenge_id: challenge.challenge_id, evm_signature: signature,
      })
      setDone(result.relaying_enabled ? 'Relaying is on for miners that opted in.' : 'Relaying is switched off for all miners.')
      await client.invalidateQueries({ queryKey: ['relay-info'] })
      await client.invalidateQueries({ queryKey: ['relay-totals'] })
    } catch (e) {
      setError(sign.error ? 'The signature request was declined.' : e instanceof Error ? e.message : 'Request failed.')
    } finally { setBusy(false) }
  }

  return <section className="panel admin-card" aria-labelledby="admin-relaying-title">
    <div className="panel-heading">
      <span className="section-icon"><RadioTower size={19} aria-hidden="true" /></span>
      <div><h2 id="admin-relaying-title">Relaying</h2>
        <p>Stops new relay assignments for all miners at once. Withdrawals made directly on the pools are not affected.</p></div>
    </div>
    <div className="admin-value"><span>Status</span>
      <strong>{!info.data ? (info.isError ? 'Unavailable' : 'Loading…') : !info.data.configured ? 'Not configured'
        : open ? 'On' : 'Switched off'}</strong></div>
    <div className="admin-form">
      <small>You sign a message with your admin wallet. It costs no gas and sends no transaction.</small>
      {error && <p className="feedback error" role="alert">{error}</p>}
      {done && <p className="feedback" role="status">{done}</p>}
      <button type="button" className="primary-button" disabled={busy || open === undefined || !info.data?.configured}
        onClick={() => void submit()}>{busy ? 'Waiting for signature…' : enable ? 'Turn relaying on' : 'Switch relaying off'}</button>
    </div>
  </section>
}

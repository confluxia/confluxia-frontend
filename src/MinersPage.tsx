import { useState } from 'react'
import type { Address } from 'viem'
import { useQuery } from '@tanstack/react-query'
import { Trophy } from 'lucide-react'
import { apiGet } from './api'
import { formatTao } from './contracts'
import { MinerReport } from './MinerReport'
import { WorkspaceHeader } from './ProtocolHeader'
import { useRelayInfo } from './relayInfo'

type Board = { epoch_number?: number | null; items: { hotkey: string; volume_wei: string; uid?: number | null; reward_wei?: string | null; actual_reward_wei?: string | null }[] }

function Leaderboard() {
  const [limit, setLimit] = useState(10)
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['miner-leaderboard'],
    queryFn: ({ signal }) => apiGet<Board>('leaderboard?limit=100', signal),
    refetchInterval: 30_000,
  })
  return <section className="panel leaderboard" aria-labelledby="leaderboard-title">
    <div className="panel-heading activity-heading">
      <span className="section-icon"><Trophy size={19} /></span>
      <div><h2 id="leaderboard-title">Traffic makers</h2>
        <p>Miners ranked by finalized deposits and withdrawals from their linked wallets over the last 24 hours.</p>
      </div>
    </div>
    {isPending && <p className="activity-empty">Loading rankings…</p>}
    {isError && <p className="index-note" role="status">Could not refresh rankings. <button className="text-button" onClick={() => refetch()}>Retry</button></p>}
    {data?.items.length === 0 && <p className="activity-empty">No linked miners with volume in the last 24 hours.</p>}
    {data && data.items.length > 0 && <>
      <table className="pool-stats rankings">
        <thead><tr><th>Rank</th><th>UID</th><th>Hotkey</th><th>Volume (TAO)</th><th>Score (TAO)</th><th>Paid (TAO)</th></tr></thead>
        <tbody>{data.items.slice(0, limit).map((miner, index) => <tr key={miner.hotkey}>
          <th scope="row">#{index + 1}</th>
          <td><span aria-hidden="true">UID</span>{miner.uid ?? '—'}</td>
          <td><code>{miner.hotkey}</code></td>
          <td><span aria-hidden="true">Volume (TAO)</span><strong>{formatTao(BigInt(miner.volume_wei))}</strong></td>
          <td><span aria-hidden="true">Score (TAO)</span>{miner.reward_wei ? formatTao(BigInt(miner.reward_wei)) : '—'}</td>
          <td><span aria-hidden="true">Paid (TAO)</span>{miner.actual_reward_wei ? formatTao(BigInt(miner.actual_reward_wei)) : '—'}</td>
        </tr>)}</tbody>
      </table>
      {data.epoch_number && <p className="index-note">For epoch {data.epoch_number}: miners share all protocol fees collected in it, in proportion to their scores.</p>}
      {data.items.length > 10 && <div className="feed-nav">
        <button className="text-button" onClick={() => setLimit(limit === 10 ? 100 : 10)}>
          {limit === 10 ? 'Show all ' + data.items.length : 'Show top 10'}
        </button>
      </div>}
    </>}
  </section>
}

export function MinersPage({ address, connect }: { address?: Address; connect: () => void }) {
  // The relayer parts of the report only show while relaying is available.
  const info = useRelayInfo().data
  const relaying = info?.mode === 'public' && info.open
  return <>
    <WorkspaceHeader title="Miners" description="Compare 24-hour volume and check your miner rewards." />
    <Leaderboard />
    <MinerReport relaying={relaying} address={address} connect={connect} />
  </>
}

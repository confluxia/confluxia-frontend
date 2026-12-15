import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChartNoAxesColumn, Radio } from 'lucide-react'
import { formatTao, pools, shortHex } from './contracts'

type Volume = { deposit_wei: string; withdrawal_wei: string; total_wei: string }
type Block = { block_number: number; block_time: string }
type Bucket = Pick<Volume, 'deposit_wei' | 'withdrawal_wei'> & {
  start: string; end: string; transactions: number
}
type Report = {
  series: Bucket[]
  indexed_from: Block | null
  indexed_through: Block | null
  windows: Record<string, Volume>
  pools: Record<string, Record<string, Volume>>
}
type Action = {
  tx_hash: string; source: string; block_number: number; block_time: string
  method: string | null; destination: string | null; successful: boolean
  events: { name: string | null; contract: string }[]
}
type Page = { items: Action[]; next_cursor: string | null }

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/v1/' + path, { signal })
  if (!response.ok) throw new Error('Backend unavailable')
  return response.json()
}

const zero = { deposit_wei: '0', withdrawal_wei: '0', total_wei: '0' }
const windows = ['1h', '24h', '7d', '30d', 'all']
const tao = (value: string) => formatTao(BigInt(value))
const time = (value: string) => new Date(value).toLocaleString(undefined, {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
})

function Charts({ series }: { series: Bucket[] }) {
  const [hover, setHover] = useState<number>()
  if (!series?.length) return null
  const peak = Math.max(...series.flatMap(b => [Number(b.deposit_wei), Number(b.withdrawal_wei)])) || 1
  const maxCount = Math.max(1, ...series.map(b => b.transactions))
  const selected = hover === undefined ? undefined : series[hover]
  return <div className="charts">
    {['Volume · TAO', 'Pool transactions'].map((title, chart) => (
      <figure key={title} onMouseLeave={() => setHover(undefined)}>
        <figcaption>{title}<small>{chart ? "Peak " + Math.max(...series.map(b => b.transactions)) : "Peak " + tao(series.flatMap(b => [b.deposit_wei, b.withdrawal_wei]).reduce((a, b) => BigInt(a) > BigInt(b) ? a : b))}</small></figcaption>
        <div className="chart-key">{chart === 0 ? <>
          <span>Deposits {selected && tao(selected.deposit_wei)}</span>
          <span>Withdrawals {selected && tao(selected.withdrawal_wei)}</span>
        </> : <span>Transactions {selected?.transactions}</span>}</div>
        <div className="chart-grid">
          {series.map((b, i) => <button key={i} type="button" className={hover === i ? 'highlight' : ''}
            aria-label={time(b.start) + ', ' + tao(b.deposit_wei) + ' TAO deposited, ' + tao(b.withdrawal_wei) + ' TAO withdrawn, ' + b.transactions + ' transactions'}
            onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(undefined)}>
            {chart === 0 ? <>
              <i style={{ height: Number(b.deposit_wei) / peak * 100 + '%' }} />
              <i style={{ height: Number(b.withdrawal_wei) / peak * 100 + '%' }} />
            </> : <i style={{ height: b.transactions / maxCount * 100 + '%' }} />}
          </button>)}
        </div>
        <div className="chart-range"><span>{time((selected ?? series[0]).start)}</span>
          <span>{time((selected ?? series[series.length - 1]).end)}</span></div>
      </figure>
    ))}
  </div>
}

function VolumePanel() {
  const [period, setPeriod] = useState('24h')
  const query = useQuery({
    queryKey: ['protocol-volume', period], queryFn: ({ signal }) => read<Report>('volume?period=' + period, signal),
    refetchInterval: 30_000,
  })
  const report = query.data
  const total = report?.windows[period]
  const ready = report?.indexed_from && report.indexed_through && total && report.pools
  return <section className="panel">
    <div className="panel-heading activity-heading insights-heading">
      <span className="section-icon"><ChartNoAxesColumn size={19} /></span>
      <div><h2>Pool volume</h2><p>Finalized deposits and withdrawals in TAO</p></div>
      <div className="periods" role="group" aria-label="Volume period">
        {windows.map(key => <button key={key} type="button" aria-pressed={period === key}
          onClick={() => setPeriod(key)}>{key === 'all' ? 'All' : key}</button>)}
      </div>
    </div>
    {query.isError && <p className="index-note" role="status">Volume refresh failed. Retrying automatically.</p>}
    {ready ? <>
      <div className="volume-metrics">
        <div><span>Total volume</span><strong>{tao(total.total_wei)} TAO</strong></div>
        <div><span>Deposited</span><strong>{tao(total.deposit_wei)} TAO</strong></div>
        <div><span>Withdrawn</span><strong>{tao(total.withdrawal_wei)} TAO</strong></div>
      </div>
      <Charts series={report.series} />
      <table className="pool-stats">
        <thead><tr><th>Pool</th><th>Deposits</th><th>Withdrawals</th><th>Total</th></tr></thead>
        <tbody>{pools.map(pool => {
          const row = report.pools[pool.address.toLowerCase()]?.[period] ?? zero
          const amount = BigInt(total.total_wei)
          const share = amount ? Number(BigInt(row.total_wei) * 10000n / amount) / 100 : 0
          return <tr key={pool.address}>
            <th scope="row">{pool.amount} TAO</th>
            <td>{tao(row.deposit_wei)}</td><td>{tao(row.withdrawal_wei)}</td>
            <td><strong>{tao(row.total_wei)}</strong><span className="volume-track"><span style={{ width: share + '%' }} /></span></td>
          </tr>
        })}</tbody>
      </table>
      <p className="index-note">Indexed since {time(report.indexed_from!.block_time)} · Through block #{report.indexed_through!.block_number.toLocaleString()} · {time(report.indexed_through!.block_time)}</p>
    </> : !query.isError && <p className="activity-empty">{query.isPending ? 'Loading volume…' : 'Waiting for indexed blocks'}</p>}
  </section>
}

function actionLabel(item: Action) {
  const event = item.events.find(e => e.name === 'Deposit' || e.name === 'Withdrawal')
  const pool = pools.find(p => p.address.toLowerCase() === (event?.contract ?? item.destination))
  const label = event?.name || item.method || item.events[0]?.name || 'Contract call'
  return label + (pool ? ' · ' + pool.amount + ' TAO' : '')
}

function ActivityPanel() {
  const [pages, setPages] = useState<string[]>([])
  const cursor = pages.at(-1)
  const query = useQuery({
    queryKey: ['protocol-activity', cursor],
    queryFn: ({ signal }) => read<Page>('activity?limit=8' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), signal),
    refetchInterval: cursor ? false : 15_000,
  })
  const next = query.data?.next_cursor
  return <section className="panel activity-panel">
    <div className="panel-heading activity-heading">
      <span className="section-icon"><Radio size={19} /></span>
      <div><h2>Network activity</h2><p>Finalized Confluxia transactions across all pools</p></div>
    </div>
    {query.isError && <p className="index-note" role="status">Activity unavailable. <button className="text-button" onClick={() => query.refetch()}>Retry</button></p>}
    {query.isPending && <div className="activity-empty">Loading activity…</div>}
    {query.data?.items.length === 0 && <div className="activity-empty">No transactions in the indexed blocks yet.</div>}
    <ul className="tx-list network-feed">{query.data?.items.map(item => <li key={item.tx_hash}>
      <div><strong>{actionLabel(item)}</strong><small>{time(item.block_time)} · #{item.block_number}</small></div>
      <div><code title={item.tx_hash}>{shortHex(item.tx_hash)}</code><small>{item.source === 'native' ? 'Bittensor EVM · Native' : 'Bittensor EVM'}</small></div>
      <span className={'tx-status ' + (item.successful ? 'confirmed' : 'reverted')}>{item.successful ? 'Confirmed' : 'Reverted'}</span>
    </li>)}</ul>
    {(cursor || next) && <div className="feed-nav">
      {cursor && <button className="text-button" onClick={() => setPages(pages.slice(0, -1))}>Newer</button>}
      {next && <button className="text-button" onClick={() => setPages([...pages, next])}>Older</button>}
    </div>}
  </section>
}

export function PoolInsights() {
  return <><VolumePanel /><ActivityPanel /></>
}

import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { usePublicClient } from 'wagmi'
import { isAddress, isHash, type Address, type Hash } from 'viem'
import { apiGet } from './api'
import { allPools, formatTao, protocol, testnet } from './contracts'
import { AddressLink, TxLink } from './Links'

type Event = { index: number; contract: string; name: string | null; arguments: Record<string, unknown> | null }
type Indexed = {
  tx_hash: Hash; block_number: number; block_time: string; sender: string; destination: string | null
  created_contract: string | null; value_wei: string; successful: boolean; method: string | null
  gas_cost_wei?: string | null; source: 'ethereum' | 'native'; events: Event[] | null
}
type Page = { items: Indexed[]; next_cursor: string | null }

function label(address: string) {
  const lower = address.toLowerCase()
  const pool = allPools.find((item) => item.address.toLowerCase() === lower)
  if (pool) return `${pool.amount} TAO pool`
  const known: Record<string, string> = {
    [protocol.feeManager.toLowerCase()]: 'Relayer manager', [protocol.timelock.toLowerCase()]: 'Upgrade timelock',
    [protocol.hasher.toLowerCase()]: 'MiMC hasher', [protocol.verifier.toLowerCase()]: 'Verifier',
  }
  return known[lower]
}

function Party({ address }: { address: string }) {
  const name = label(address)
  return <><AddressLink address={address} full />{name && <span className="tx-status">{name}</span>}</>
}

/** Addresses and hashes inside event arguments become links too. */
function value(raw: unknown): ReactNode {
  if (typeof raw === 'string' && isAddress(raw, { strict: false })) return <AddressLink address={raw} />
  return typeof raw === 'object' ? JSON.stringify(raw) : String(raw)
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="explorer-rows">{rows.map(([term, detail]) => <div key={term}><dt>{term}</dt><dd>{detail}</dd></div>)}</dl>
}

function Transaction({ hash }: { hash: Hash }) {
  const client = usePublicClient({ chainId: testnet.id })
  const query = useQuery({
    queryKey: ['explorer-tx', hash], enabled: Boolean(client), retry: false,
    queryFn: async () => {
      // The backend keeps Confluxia transactions for good. The node has any transaction, but only recent ones.
      const indexed = await apiGet<Indexed>('transactions/' + hash).catch(() => null)
      const [tx, receipt] = await Promise.all([
        client!.getTransaction({ hash }).catch(() => null), client!.getTransactionReceipt({ hash }).catch(() => null)])
      return indexed || tx ? { indexed, tx, receipt } : null
    },
  })
  const data = query.data
  if (query.isPending) return <p className="activity-empty">Loading transaction…</p>
  if (!data) return <p className="activity-empty">Not found. It may be pending, or older than the node keeps and not a Confluxia transaction.</p>
  const { indexed, tx, receipt } = data
  const from = indexed?.sender ?? tx!.from
  const to = indexed ? indexed.destination ?? indexed.created_contract : tx!.to ?? receipt?.contractAddress
  const successful = indexed?.successful ?? (receipt ? receipt.status === 'success' : undefined)
  const block = indexed?.block_number ?? tx?.blockNumber
  const fee = receipt ? receipt.gasUsed * receipt.effectiveGasPrice : indexed?.gas_cost_wei ? BigInt(indexed.gas_cost_wei) : undefined
  return <>
    <Rows rows={[
      ['Status', successful === undefined ? 'Pending'
        : <span className={'tx-status ' + (successful ? 'confirmed' : 'reverted')}>{successful ? 'Confirmed' : 'Reverted'}</span>],
      ['Block', block ? `#${block}${indexed ? ' · ' + new Date(indexed.block_time).toLocaleString() : ''}` : '—'],
      ['From', <Party address={from} />],
      ['To', to ? <Party address={to} /> : '—'],
      ['Value', formatTao(indexed ? BigInt(indexed.value_wei) : tx!.value) + ' TAO'],
      ['Gas fee', fee === undefined ? '—' : formatTao(fee) + ' TAO'],
      ...(indexed?.method ? [['Method', indexed.method] as [string, ReactNode]] : []),
    ]} />
    {indexed?.events?.map((event) => <div className="explorer-event" key={event.index}>
      <strong>{event.name ?? 'Event'}</strong>
      <Rows rows={[['Contract', <Party address={event.contract} />],
        ...Object.entries(event.arguments ?? {}).map(([name, raw]) => [name, value(raw)] as [string, ReactNode])]} />
    </div>)}
  </>
}

function AddressDetails({ address }: { address: Address }) {
  const client = usePublicClient({ chainId: testnet.id })
  const [cursors, setCursors] = useState<string[]>([])
  const cursor = cursors.at(-1)
  const account = useQuery({
    queryKey: ['explorer-account', address], enabled: Boolean(client),
    queryFn: async () => {
      const [balance, code] = await Promise.all([client!.getBalance({ address }), client!.getCode({ address })])
      return { balance, contract: Boolean(code && code !== '0x') }
    },
  })
  // A contract's history is what calls it or what it emits. A wallet's is what it sends.
  const by = account.data?.contract ? 'contract' : 'sender'
  const activity = useQuery({
    queryKey: ['explorer-activity', address, by, cursor], enabled: Boolean(account.data) || account.isError,
    queryFn: ({ signal }) => apiGet<Page>(`activity?limit=15&${by}=${address}` + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), signal),
  })
  const next = activity.data?.next_cursor
  return <>
    <Rows rows={[
      ['Address', <code className="chain-link">{address}</code>],
      ['Type', label(address) ?? (account.data ? account.data.contract ? 'Contract' : 'Wallet' : '…')],
      ['Balance', account.data ? formatTao(account.data.balance) + ' TAO' : account.isError ? 'Unavailable' : 'Loading…'],
    ]} />
    <h3 className="report-title">Confluxia transactions</h3>
    {activity.isError && <p className="index-note" role="status">Could not load the history. <button className="text-button" onClick={() => void activity.refetch()}>Retry</button></p>}
    {activity.data?.items.length === 0 && <p className="activity-empty">None in the indexed blocks.</p>}
    <ul className="tx-list network-feed">{activity.data?.items.map((item) => <li key={item.tx_hash}>
      <div><strong>{item.events?.find((event) => event.name)?.name ?? item.method ?? 'Contract call'}</strong>
        <small>{new Date(item.block_time).toLocaleString()} · #{item.block_number}</small></div>
      <div><TxLink hash={item.tx_hash} /></div>
      <span className={'tx-status ' + (item.successful ? 'confirmed' : 'reverted')}>{item.successful ? 'Confirmed' : 'Reverted'}</span>
    </li>)}</ul>
    {(cursor || next) && <div className="feed-nav">
      {cursor && <button className="text-button" onClick={() => setCursors(cursors.slice(0, -1))}>Newer</button>}
      {next && <button className="text-button" onClick={() => setCursors([...cursors, next])}>Older</button>}
    </div>}
  </>
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function ExplorerPage() {
  const route = useSyncExternalStore(subscribe, () => window.location.hash)
  const [, kind, id = ''] = route.split('/')
  const hash = kind === 'tx' && isHash(id) ? id : undefined
  const address = kind === 'address' && isAddress(id, { strict: false }) ? id : undefined
  return <>
    <h1 className="workspace-title">{kind === 'tx' ? 'Transaction' : 'Address'}</h1>
    <section className="panel explorer">
      {hash ? <><p className="explorer-id"><code>{hash}</code></p><Transaction key={hash} hash={hash} /></>
        : address ? <AddressDetails key={address} address={address} />
        : <p className="activity-empty">This is not a valid address or transaction hash.</p>}
    </section>
  </>
}

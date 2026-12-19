import { useQuery } from '@tanstack/react-query'
import { ArrowRight, RadioTower, Wallet } from 'lucide-react'
import { isAddressEqual, type Address } from 'viem'
import { usePublicClient } from 'wagmi'
import { formatTao, testnet } from './contracts'
import type { Manager } from './api'
import { TransactionHistory } from './ExplorerPage'
import { CopyButton } from './Links'
import { MinerReport } from './MinerReport'
import { WorkspaceHeader } from './ProtocolHeader'
import { usePosition } from './RelayerPage'
import { alpha, capacity } from './RelayersPanel'
import { useRelayInfo } from './relayInfo'
import { useSubtensorAddress } from './ss58'

function Value({ value, label }: { value: string; label: string }) {
  return <span className="identifier"><code>{value}</code><CopyButton value={value} label={`Copy ${label}`} /></span>
}

function roles(address: Address, manager?: Manager) {
  if (!manager) return []
  const includes = (list: readonly Address[]) => list.some((item) => isAddressEqual(item, address))
  return [
    includes(manager.admins) && 'Admin', includes(manager.freezers) && 'Freezer',
    isAddressEqual(manager.treasury, address) && 'Fee treasury',
  ].filter((role) => typeof role === 'string')
}

type WalletActions = { switchNetwork: () => void; switching: boolean; switchError?: string; disconnect: () => void }

function WalletDetails({ address, wrongChain, manager, switchNetwork, switching, switchError, disconnect }: {
  address: Address; wrongChain: boolean; manager?: Manager
} & WalletActions) {
  const client = usePublicClient({ chainId: testnet.id })
  const details = useQuery({
    queryKey: ['my-account', address], enabled: Boolean(client), refetchInterval: 30_000,
    queryFn: async () => {
      const [balance, sent] = await Promise.all([client!.getBalance({ address }), client!.getTransactionCount({ address })])
      return { balance, sent }
    },
  })
  const data = details.data
  const subtensor = useSubtensorAddress(address)
  const missing = details.isError ? 'Unavailable' : 'Loading…'
  const held = roles(address, manager)
  return <section className="panel explorer" aria-labelledby="wallet-title">
    <div className="record-heading">
      <span className="section-icon"><Wallet size={20} /></span>
      <div className="record-identity">
        <h2 id="wallet-title">Wallet {held.map((role) => <span className="pool-tag" key={role}>{role}</span>)}</h2>
        <Value value={address} label="wallet address" />
      </div>
      <div className="account-balance"><span>Balance</span>
        {data ? <strong>{formatTao(data.balance)} <small>TAO</small></strong> : <span role="status">{missing}</span>}</div>
    </div>
    <dl className="explorer-rows">
      <div><dt>Subtensor address</dt><dd>{subtensor.data ? <><Value value={subtensor.data} label="Subtensor address" />
        <small>Alpha held by this account counts as your wallet’s. To send TAO here, use <code>btcli evm fund</code>.</small></>
        : subtensor.isError ? 'Unavailable' : 'Loading…'}</dd></div>
      <div><dt>Network</dt><dd>Bittensor EVM Testnet (chain {testnet.id}){wrongChain && ' · your wallet is on another network'}</dd></div>
      <div><dt>Transactions sent</dt><dd>{data ? data.sent.toLocaleString('en-US') : missing}</dd></div>
    </dl>
    <div className="account-actions">
      {wrongChain && <button type="button" className="primary-button" disabled={switching} onClick={switchNetwork}>
        {switching ? 'Switching…' : 'Switch Network'}</button>}
      <button type="button" className="secondary-button" onClick={disconnect}>Disconnect</button>
      {wrongChain && switchError && <p className="feedback error" role="alert">{switchError}</p>}
    </div>
  </section>
}

function Staking({ address }: { address: Address }) {
  const position = usePosition(address)
  const data = position.data
  return <section className="panel leaderboard" aria-labelledby="staking-title">
    <div className="panel-heading activity-heading">
      <span className="section-icon"><RadioTower size={19} /></span>
      <div><h2 id="staking-title">Relayer stake</h2><p>Alpha that this wallet holds as relayer collateral, and alpha it can still stake.</p></div>
    </div>
    {position.isError ? <p className="index-note" role="status">Could not read your position.
      {' '}<button type="button" className="text-button" onClick={() => void position.refetch()}>Retry</button></p>
      : !data ? <p className="index-note" role="status">Loading your position…</p> : <div className="volume-metrics">{[
        ['Alpha staked', alpha(String(data.staked))],
        ['Relay capacity', capacity(String(data.capacityWei)) + ' TAO'],
        ['Available to stake', alpha(String(data.free)) + ' alpha'],
        ['Status', data.frozen ? 'Frozen' : data.unlocked ? 'Ready to exit' : data.unlockAt ? 'Exiting' : data.shares ? 'Staked' : 'Not staked'],
        ...(data.unlockAt ? [['Unlocks', new Date(Number(data.unlockAt) * 1000).toLocaleString()]] : []),
        ...(data.claimable ? [['Claimable', formatTao(data.claimable) + ' TAO']] : []),
      ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>}
    <p className="index-note"><a className="secondary-button" href="/relayer">Manage on the Relayer page <ArrowRight size={16} /></a></p>
  </section>
}

export function AccountPage({ address, manager, connect, ...wallet }: {
  address?: Address; wrongChain: boolean; manager?: Manager; connect: () => void
} & WalletActions) {
  const info = useRelayInfo().data
  const relaying = info?.mode === 'public' && info.open
  return <>
    <WorkspaceHeader title="My account" description="Your wallet, relayer stake, miner report and transactions." />
    {!address ? <section className="panel record-empty">
      <Wallet size={26} />
      <h2>No wallet connected</h2>
      <p>Connect a wallet to see its details.</p>
      <button type="button" className="primary-button" onClick={connect}>Connect wallet</button>
    </section> : <>
      <WalletDetails address={address} manager={manager} {...wallet} />
      <Staking address={address} />
      <MinerReport key={address} relaying={relaying} address={address} connect={connect} />
      <TransactionHistory key={'history-' + address} address={address} by="caller" enabled />
    </>}
  </>
}

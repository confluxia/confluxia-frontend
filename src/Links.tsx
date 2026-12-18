import { shortHex } from './contracts'

// The links open in a new tab, so that a form or a pending action on this page is not lost.
export function TxLink({ hash, full }: { hash: string; full?: boolean }) {
  return <a className="chain-link" href={'#/tx/' + hash} target="_blank" rel="noopener" title={hash}>
    <code>{full ? hash : shortHex(hash)}</code></a>
}

export function AddressLink({ address, full }: { address: string; full?: boolean }) {
  return <a className="chain-link" href={'#/address/' + address} target="_blank" rel="noopener" title={address}>
    <code>{full ? address : shortHex(address)}</code></a>
}

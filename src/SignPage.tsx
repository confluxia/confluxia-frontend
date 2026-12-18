import { useState } from 'react'
import { FileKey2 } from 'lucide-react'
import { isAddress, isAddressEqual, type Address } from 'viem'
import { useSignMessage } from 'wagmi'
import { shortHex } from './contracts'
import { AddressLink } from './Links'

/** Only these Confluxia messages can be signed here, so that a crafted link cannot ask for anything else. */
const allowedActions = ['attach_address']

function decode(hash: string) {
  const value = new URLSearchParams(hash.split('?')[1] ?? '').get('m')
  if (!value) return undefined
  try {
    const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='))
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)))
  } catch { return undefined }
}

function parse(message: string) {
  const lines = message.split('\n')
  if (lines[0] !== 'Confluxia authentication v1') return undefined
  const field = (name: string) => lines.find((line) => line.startsWith(name + ': '))?.slice(name.length + 2)
  const action = field('Action'), address = field('EVM address'), expires = Number(field('Expires at'))
  if (!action || !allowedActions.includes(action) || !address || !isAddress(address)) return undefined
  return { action, address: address as Address, hotkey: field('Hotkey'), expires }
}

/** Signs a Confluxia link message with the connected wallet, for miners whose EVM key is not in their btcli keystore. */
export function SignPage({ address, connect }: { address?: Address; connect: () => void }) {
  const sign = useSignMessage()
  const [signature, setSignature] = useState('')
  const [copied, setCopied] = useState(false)
  const message = decode(window.location.hash)
  const details = message ? parse(message) : undefined
  const expired = details ? details.expires * 1000 <= Date.now() : false
  const wrongWallet = Boolean(details && address && !isAddressEqual(address, details.address))

  async function run() {
    if (!message || !address) return
    setSignature(await sign.signMessageAsync({ account: address, message }).catch(() => ''))
  }

  return <>
    <section className="panel admin-heading" aria-labelledby="sign-title">
      <div className="panel-heading">
        <span className="section-icon"><FileKey2 size={21} aria-hidden="true" /></span>
        <div><h1 id="sign-title">Sign a link message</h1>
          <p>Prove that you own an EVM address so that the miner CLI can link it to your hotkey. The signature costs no gas and sends no transaction.</p></div>
      </div>
    </section>
    <section className="panel admin-card">
      {!details ? <p className="feedback error" role="alert">This link has no valid Confluxia message to sign.
        Run <code>confluxia link --evm 0x…</code> again and open the link it prints.</p> : <>
        <div className="admin-address"><span>Address to prove</span><AddressLink address={details.address} full /></div>
        <div className="admin-address"><span>Hotkey to link</span><code>{details.hotkey}</code></div>
        <p>Sign only if you started this link from your own terminal. This exact message will be signed:</p>
        <pre className="challenge">{message}</pre>
        {expired && <p className="feedback error" role="alert">This message has expired. Run <code>confluxia link</code> again.</p>}
        {!address && <button type="button" className="primary-button" onClick={connect}>Connect wallet</button>}
        {wrongWallet && <p className="feedback error" role="alert">
          The connected wallet is {shortHex(address!)}. Connect the wallet for {shortHex(details.address)} instead.</p>}
        {address && !wrongWallet && !expired && !signature &&
          <button type="button" className="primary-button" disabled={sign.isPending} onClick={() => void run()}>
            {sign.isPending ? 'Waiting for signature…' : 'Sign message'}</button>}
        {signature && <>
          <label htmlFor="evm-signature">Signature. Paste it into the terminal.</label>
          <pre className="challenge" id="evm-signature">{signature}</pre>
          <button type="button" className="secondary-button" onClick={() => {
            void navigator.clipboard?.writeText(signature).then(() => setCopied(true))
          }}>{copied ? 'Copied' : 'Copy signature'}</button>
        </>}
      </>}
    </section>
  </>
}

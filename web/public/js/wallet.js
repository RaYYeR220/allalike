// Keeping a position takes a signature. Visitors with Adena sign for
// themselves; for the others a capped key of ours signs, and the position
// says so.
import { net } from './config.js'
import { reason } from './chain.js'

export const installed = () => Boolean(globalThis.adena)

/** Connects Adena and returns the visitor's address. */
export async function connect() {
  const { adena } = globalThis
  const hello = await adena.AddEstablish('Allalike')
  if (hello.status === 'failure' && hello.type !== 'ALREADY_CONNECTED') throw new Error(hello.message)
  const account = await adena.GetAccount()
  if (account.status === 'failure') throw new Error(account.message)
  return account.data.address
}

async function call(func, args) {
  const caller = await connect()
  const res = await globalThis.adena.DoContract({
    messages: [{ type: '/vm.m_call', value: { caller, send: '', pkg_path: net.realm, func, args: args.map(String) } }],
    networkInfo: { chainId: net.chain, rpcUrl: net.rpc },
  })
  if (res.status !== 'success') throw new Error(reason(res.data?.error?.log) ?? res.message)
  return res.data
}

/** Keeps moves from a position with the visitor's wallet. */
export const keep = (from, moves, name = '') => call('Play', [from, moves.join(';'), name])

export const leave = (at, text) => call('Leave', [at, text])

/** Keeps moves as a guest. Returns {position, hash}. */
export async function keepAsGuest(from, moves, name = '') {
  const res = await fetch('/api/keep', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ from, moves: moves.join(';'), name }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? 'The guest key is not answering')
  return body
}

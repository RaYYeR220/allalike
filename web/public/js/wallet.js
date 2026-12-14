// Keeping a position takes a signature. Visitors with Adena sign for
// themselves; for the others a capped key of ours signs, and the position
// says so.
import { net } from './config.js'
import { reason } from './chain.js'

export const installed = () => Boolean(globalThis.adena)

/** Connects Adena, moves it to this site's network, and returns the visitor's address. */
export async function connect() {
  const { adena } = globalThis
  const hello = await adena.AddEstablish('Allalike')
  if (hello.status === 'failure' && hello.type !== 'ALREADY_CONNECTED') throw new Error(hello.message)
  let account = await adena.GetAccount()
  if (account.status === 'failure') throw new Error(account.message)
  const chainId = account.data?.chainId
  if (chainId && chainId !== net.chain) {
    let moved = await adena.SwitchNetwork(net.chain)
    if (moved?.status === 'failure' && adena.AddNetwork) {
      await adena.AddNetwork({ chainId: net.chain, chainName: net.name, rpcUrl: net.rpc })
      moved = await adena.SwitchNetwork(net.chain)
    }
    if (moved?.status === 'failure') throw new Error(`Switch Adena to ${net.name} (${net.chain}) and try again`)
    account = await adena.GetAccount()
  }
  return account.data.address
}

async function call(func, args) {
  const caller = await connect()
  const res = await globalThis.adena.DoContract({
    messages: [{ type: '/vm.m_call', value: { caller, send: '', pkg_path: net.realm, func, args: args.map(String) } }],
    networkInfo: { chainId: net.chain, rpcUrl: net.rpc },
  })
  if (res.status !== 'success') throw new Error(reason(res.data?.error?.log) ?? res.message ?? 'Adena did not send it')
  return { ...returned(res.data), caller, data: res.data }
}

/** Keeps moves from a position with the visitor's wallet. Returns {position, hash, caller}. */
export async function keep(from, moves, name = '') {
  const { number, hash, height, caller, data } = await call('Play', [from, moves.join(';'), name])
  return { position: number, hash, height, caller, data }
}

/** Leaves a note in the room of a position of the visitor's. Returns {note, hash}. */
export async function leave(at, text) {
  const { number, hash, height, caller, data } = await call('Leave', [at, text])
  return { note: number, hash, height, caller, data }
}

/** Keeps moves as a guest. Returns {position, hash, height}. */
export async function keepAsGuest(from, moves, name = '') {
  let res
  try {
    res = await fetch('/api/keep', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from, moves: moves.join(';'), name }),
    })
  } catch (e) {
    throw new Error('The guest key is not answering', { cause: e })
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? 'The guest key is not answering')
  return body
}

/**
 * Digs what a call returned out of a wallet's answer: the realm's functions
 * return a number, which the node writes as "(12 int)".
 */
function returned(data) {
  let number
  const seen = new Set()
  const walk = (v) => {
    if (number !== undefined || v == null) return
    if (typeof v === 'string') {
      for (const s of [v, decode(v)]) {
        const m = s.match(/\((\d+) int\)/)
        if (m) return void (number = Number(m[1]))
      }
      return
    }
    if (typeof v === 'object' && !seen.has(v)) {
      seen.add(v)
      for (const k of Object.keys(v)) walk(v[k])
    }
  }
  walk(data)
  return { number, hash: data?.hash, height: Number(data?.height) || undefined }
}

function decode(s) {
  if (s.length < 8 || s.length % 4 || !/^[A-Za-z0-9+/]+=*$/.test(s)) return ''
  try {
    return atob(s)
  } catch {
    return ''
  }
}

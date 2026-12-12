// POST /api/keep {from, moves, name} -> {position, hash}
//
// Lets somebody without a wallet keep a position. A key of ours signs, so the
// chain records the position under that key with the guest's name on it. The
// key holds little, a request buys a bounded amount of gas, and when the key
// runs dry this answers 503 and playing stays free.
import { GnoJSONRPCProvider, GnoWallet } from '@gnolang/gno-js-client'

const MOST_MOVES = 30
const PER_HOUR = 12 // requests from one address
const FLOOR = 3_000_000 // ugnot left untouched
const MAX_DEPOSIT = 3_000_000 // ugnot of storage one position may lock

const rpc = process.env.GNO_RPC
const realm = process.env.GNO_REALM
const seen = new Map()
let wallet
let turn = Promise.resolve() // one transaction at a time: they share a sequence

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST a position' })
  if (!process.env.GNO_GUEST_MNEMONIC || !rpc || !realm) return res.status(503).json({ error: 'The guest key is not set up' })

  const { from, moves, name } = check(req.body ?? {})
  if (!from) return res.status(400).json({ error: moves })
  const who = String(req.headers['x-forwarded-for'] ?? 'local').split(',')[0].trim()
  if (busy(who)) return res.status(429).json({ error: 'That is a lot of positions. Try again in an hour, or connect a wallet.' })

  const job = turn.then(() => keep(from, moves, name))
  turn = job.catch(() => {})
  try {
    res.status(200).json(await job)
  } catch (e) {
    const why = reason(e)
    console.error('keep', from, why ?? e)
    res.status(e.code ?? (why ? 400 : 502)).json({ error: e.code ? e.message : why ?? 'The chain did not take the transaction' })
  }
}

/** Returns the request cleaned up, or {moves: complaint} without a from. */
export function check({ from, moves, name = '' }) {
  const list = String(moves ?? '').split(';').map((m) => m.trim()).filter(Boolean)
  if (!Number.isInteger(from) || from < 1) return { moves: 'Which position?' }
  if (!list.length) return { moves: 'No moves to keep' }
  if (list.length > MOST_MOVES) return { moves: `A guest can keep ${MOST_MOVES} moves at a time` }
  if (list.some((m) => m.length > 120 || /[^\x20-\x7e]/.test(m))) return { moves: 'Moves are short and plain ASCII' }
  if (!/^([a-z0-9][a-z0-9-]{0,19})?$/.test(name)) return { moves: 'A name is made of a-z, 0-9 and -' }
  return { from, moves: list, name }
}

function busy(who) {
  const hour = Date.now() - 3_600_000
  const times = (seen.get(who) ?? []).filter((t) => t > hour)
  if (times.length >= PER_HOUR) return true
  seen.set(who, [...times, Date.now()])
  return false
}

async function keep(from, moves, name) {
  if (!wallet) {
    wallet = await GnoWallet.fromMnemonic(process.env.GNO_GUEST_MNEMONIC)
    wallet.connect(await GnoJSONRPCProvider.create(rpc))
  }
  if ((await wallet.getBalance('ugnot')) < FLOOR) {
    throw Object.assign(new Error('The guest key has run dry. Playing is still free, and a wallet can keep positions.'), { code: 503 })
  }
  const gas = 80_000_000 + 55_000_000 * moves.length
  const fee = { gas_wanted: BigInt(gas), gas_fee: Math.ceil(gas / 1000) + 1 + 'ugnot' }
  const result = await wallet.callMethod(realm, 'Play', [String(from), moves.join(';'), name],
    'broadcast_tx_commit', new Map(), new Map([['ugnot', MAX_DEPOSIT]]), fee)
  const data = Buffer.from(result.deliver_tx.ResponseBase.Data ?? '', 'base64').toString()
  return { position: Number(data.match(/\((\d+) int\)/)?.[1]), hash: result.hash, height: Number(result.height) }
}

function reason(e) {
  const log = String(e.log ?? e.message ?? '')
  return (log.match(/VM panic: ([^\n"]+)/) ?? log.match(/panic: ([^\n"]+)/))?.[1].trim()
}

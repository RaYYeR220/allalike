// POST /api/keep {from, moves, name} -> {position, hash}
//
// Lets somebody without a wallet keep a position. A key of ours signs, so the
// chain records the position under that key with the guest's name on it. The
// key holds little, a request buys a bounded amount of gas, and when the key
// runs dry this answers 503 and playing stays free.
import { GnoJSONRPCProvider, GnoWallet, MsgCall, decodeTxMessages } from '@gnolang/gno-js-client'

const MOST_MOVES = 20
const PER_HOUR = 12 // requests from one address
const ALL_PER_HOUR = 120 // requests one instance signs, from everybody
const FLOOR = 600_000 // ugnot a position's storage may lock, on top of the fee
const MAX_DEPOSIT = 3_000_000 // ugnot of storage one position may lock
const MOST_GAS = 2_900_000_000 // a block holds 3 billion

const rpc = process.env.GNO_RPC
const realm = process.env.GNO_REALM
const seen = new Map()
let signed = []
let wallet
let provider
let turn = Promise.resolve() // one transaction at a time: they share a sequence

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST a position' })
  if (!process.env.GNO_GUEST_MNEMONIC || !rpc || !realm) return res.status(503).json({ error: 'The guest key is not set up' })

  const { from, moves, name } = validate(req.body ?? {})
  if (!from) return res.status(400).json({ error: moves })
  // Set by the platform, not by the visitor.
  const who = String(req.headers['x-vercel-forwarded-for'] ?? req.headers['x-real-ip'] ?? 'local').split(',')[0].trim()
  if (busy(who)) return res.status(429).json({ error: 'That is a lot of positions. Try again in an hour, or connect a wallet.' })

  // Ask the contract first. It plays the moves without keeping them, which
  // costs nothing, so a request that would fail never reaches a fee.
  try {
    const verdict = await check(from, moves)
    if (!verdict.ok) return res.status(400).json({ error: verdict.why || 'The contract would refuse these moves' })
  } catch (e) {
    console.error('check', e)
    return res.status(502).json({ error: 'The chain is not answering' })
  }

  const job = turn.then(() => keep(from, moves, name))
  turn = job.catch(() => {})
  try {
    res.status(200).json(await job)
  } catch (e) {
    const why = reason(e)
    console.error('keep', from, why ?? e)
    const status = Number.isInteger(e.status) ? e.status : why ? 400 : 502
    res.status(status).json({ error: e.status ? e.message : why ?? 'The chain did not take the transaction' })
  }
}

/** Returns the request cleaned up, or {moves: complaint} without a from. */
export function validate({ from, moves, name = '' }) {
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
  signed = signed.filter((t) => t > hour)
  for (const [k, times] of seen) if (times.at(-1) <= hour) seen.delete(k)
  const times = seen.get(who) ?? []
  if (times.length >= PER_HOUR || signed.length >= ALL_PER_HOUR) return true
  seen.set(who, [...times, Date.now()])
  signed.push(Date.now())
  return false
}

async function connect() {
  if (!provider) provider = await GnoJSONRPCProvider.create(rpc)
  if (!wallet) {
    wallet = await GnoWallet.fromMnemonic(process.env.GNO_GUEST_MNEMONIC)
    wallet.connect(provider)
  }
}

/** Asks the realm's Check, which plays the moves without keeping them. */
async function check(from, moves) {
  await connect()
  const out = await provider.evaluateExpressionJSON(realm, `Check(${from}, ${JSON.stringify(moves.join(';'))})`)
  const value = out.results?.[0]?.V?.value
  if (typeof value !== 'string') throw new Error('Check answered ' + JSON.stringify(out).slice(0, 200))
  return JSON.parse(value)
}

async function keep(from, moves, name) {
  await connect()
  const balance = await wallet.getBalance('ugnot')
  if (balance < FLOOR) throw dry()
  // The fee is charged in full whatever the call uses, and stories differ
  // threefold in gas per move, so simulate first and pay for what it takes.
  const args = [String(from), moves.join(';'), name]
  // A simulation still deducts its fee, so it offers one ugnot: the minimum
  // gas price is only enforced for real transactions.
  const used = Number(await wallet.estimateGas(await play(MOST_GAS, args, '1ugnot')))
  if (!(used > 0) || used > MOST_GAS) throw new Error('The chain could not price this move')
  const gas = Math.ceil(used * 1.06)
  if (balance < Math.ceil(gas / 1000) + 1 + FLOOR) throw dry()
  const result = await wallet.sendTransaction(await play(gas, args, Math.ceil(gas / 1000) + 1 + 'ugnot'), 'broadcast_tx_commit')
  const data = Buffer.from(result.deliver_tx.ResponseBase.Data ?? '', 'base64').toString()
  return { position: Number(data.match(/\((\d+) int\)/)?.[1]), hash: result.hash, height: Number(result.height) }
}

function dry() {
  return Object.assign(new Error('The guest key has run dry. Playing is still free, and a wallet can keep positions.'), { status: 503 })
}

/** Signs a Play call that may use up to gas and pays fee for it. */
async function play(gas, args, fee) {
  const msg = {
    caller: await wallet.getAddress(), send: '', max_deposit: MAX_DEPOSIT + 'ugnot',
    pkg_path: realm, func: 'Play', args,
  }
  const tx = {
    messages: [{ type_url: '/vm.m_call', value: MsgCall.encode(msg).finish() }],
    fee: { gas_wanted: BigInt(gas), gas_fee: fee },
    memo: '',
    signatures: [],
  }
  return wallet.signTransaction(tx, decodeTxMessages)
}

function reason(e) {
  const log = String(e.log ?? e.message ?? '')
  return (log.match(/VM panic: ([^\n"]+)/) ?? log.match(/panic: ([^\n"]+)/))?.[1].trim()
}

// Reads the realm through its public JSON functions. No indexer, no backend:
// every answer comes from an RPC node evaluating the contract.
import { net } from './config.js'

const utf8 = new TextEncoder()

async function query(path, data) {
  const bytes = utf8.encode(data)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  const { result, error } = await post({ jsonrpc: '2.0', id: 1, method: 'abci_query', params: [path, btoa(binary), '0', false] })
  if (error) throw new Error(error.message)
  const base = result.response.ResponseBase
  if (base.Error) throw new Error(reason(base.Log) ?? 'The contract refused')
  return new TextDecoder().decode(fromBase64(base.Data ?? ''))
}

// Public nodes drop requests now and then, so give up on one early and ask
// again, a little later each time. An error that says offline is worth
// retrying; any other is the contract's answer.
async function post(body, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(net.rpc, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(7000),
      })
      if (!res.ok) throw new Error('The node answered ' + res.status)
      const out = await res.json()
      if (!out.error && !out.result?.response?.ResponseBase) throw new Error('The node sent an empty answer')
      return out
    } catch (e) {
      if (i >= tries) throw Object.assign(new Error('The node is not answering', { cause: e }), { offline: true })
      await new Promise((r) => setTimeout(r, 250 * i * i))
    }
  }
}

/** Evaluates a call that returns one string. */
async function ask(call) {
  // Nodes answer {results: [...]}; older ones answered the bare list.
  const out = JSON.parse(await query('vm/qeval_json', net.realm + '.' + call))
  const [value] = Array.isArray(out) ? out : out.results ?? []
  return value?.V?.value ?? ''
}

const json = async (call) => JSON.parse(await ask(call))

export const shelf = (from = 1, n = 50) => json(`Shelf(${from}, ${n})`)
export const check = (from, moves) => json(`Check(${from}, ${JSON.stringify(moves.join(';'))})`)
export const at = (id) => json(`At(${id})`)
export const line = (id) => json(`Line(${id})`)
export const map = (story) => json(`Map(${story})`)

/** Every position of a story, fetched in pages. */
export async function tree(story) {
  const all = []
  for (let after = 0; ;) {
    const part = await json(`Tree(${story}, ${after}, 200)`)
    all.push(...part)
    if (part.length < 200) return all
    after = part.at(-1).id
  }
}

/**
 * A story file. Copies of the well-known ones ship with the site; whichever
 * copy is used must hash to what the contract says.
 */
export async function file(story) {
  const cached = await fetch(`/stories/${story.sha256}.z`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null)
  if (cached && (await sha256(cached)) === story.sha256) return new Uint8Array(cached)
  const bytes = new Uint8Array(story.size)
  for (let offset = 0; offset < story.size;) {
    const part = fromBase64(await ask(`File(${story.id}, ${offset})`))
    bytes.set(part, offset)
    offset += part.length
  }
  if ((await sha256(bytes)) !== story.sha256) throw new Error('The story file does not match its hash')
  return bytes
}

async function sha256(data) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function fromBase64(s) {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Digs the contract's own words out of a node's error log. */
export function reason(log = '') {
  const m = log.match(/Data: (?:errors\.errorString\{s:")?(?:VM panic: )?([^\n"]+)/) ?? log.match(/panic: ([^\n]+)/)
  return m?.[1].trim()
}

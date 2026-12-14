// Where the realm lives. Append ?net=local to try a gnodev node.
const networks = {
  main: {
    name: 'Gno.land', chain: 'gnoland-1', rpc: 'https://rpc.gno.land', web: 'https://gno.land',
    realm: 'gno.land/r/nym-allalike001/allalike', guests: true,
  },
  onyx: {
    name: 'Onyx testnet', chain: 'onyx-1', rpc: 'https://rpc.onyx.testnets.gno.land', web: 'https://onyx.testnets.gno.land',
    realm: 'gno.land/r/nym-allalike001/allalike', guests: true,
  },
  local: {
    name: 'a local node', chain: 'dev', rpc: 'http://localhost:26657', web: 'http://localhost:8888',
    realm: 'gno.land/r/allalike/allalike', guests: false,
  },
}

const asked = new URLSearchParams(globalThis.location?.search).get('net')
export const net = networks[asked] ?? networks.onyx

/** The page gnoweb shows for a path inside the realm. */
export const page = (path = '') => net.web + net.realm.replace('gno.land', '') + (path && ':' + path)

/** A link to a page of this site that keeps the network the visitor chose. */
export function here(file, params = {}) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') q.set(k, v)
  if (networks[asked]) q.set('net', asked)
  const s = q.toString()
  return file + (s ? '?' + s : '')
}

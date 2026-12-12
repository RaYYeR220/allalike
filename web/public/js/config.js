// Where the realm lives. Append ?net=local to try a gnodev node.
const networks = {
  main: {
    chain: 'gnoland-1', rpc: 'https://rpc.gno.land', web: 'https://gno.land',
    realm: 'gno.land/r/nym-allalike001/allalike', guests: true,
  },
  onyx: {
    chain: 'onyx-1', rpc: 'https://rpc.onyx.testnets.gno.land', web: 'https://onyx.testnets.gno.land',
    realm: 'gno.land/r/nym-allalike001/allalike', guests: true,
  },
  local: {
    chain: 'dev', rpc: 'http://localhost:26657', web: 'http://localhost:8888',
    realm: 'gno.land/r/allalike/allalike', guests: false,
  },
}

const asked = new URLSearchParams(globalThis.location?.search).get('net')
export const net = networks[asked] ?? networks.onyx

/** The page gnoweb shows for a path inside the realm. */
export const page = (path = '') => net.web + net.realm.replace('gno.land', '') + (path && ':' + path)

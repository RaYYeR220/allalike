// The browser's copy of the machine. engine.wasm is compiled from the same
// .gno files the contract runs, so a move can be shown at once and the chain
// comes to the same result when it is kept.
import '/wasm_exec.js'

const go = new Go()
const ready = (async () => {
  let made
  try {
    made = await WebAssembly.instantiateStreaming(fetch('/engine.wasm'), go.importObject)
  } catch {
    // A server that does not say application/wasm: read it whole instead.
    const res = await fetch('/engine.wasm')
    if (!res.ok) throw new Error('The engine did not load')
    made = await WebAssembly.instantiate(await res.arrayBuffer(), go.importObject)
  }
  go.run(made.instance)
})()
ready.catch(() => {}) // callers see the failure when they wait for it

export const WAIT_LINE = 1
export const WAIT_KEY = 2
export const HALTED = 3
export const BUDGET = 4
export const FAILED = 5

/** Starts a machine, from the story's beginning or from a kept position. */
export async function open(story, save) {
  await ready
  const m = globalThis.allalike(story, save)
  if (m.error) throw new Error(m.error)
  return m
}

/** Waits for the engine, then hands back a way to start machines at once. */
export async function maker() {
  await ready
  return (story, save) => {
    const m = globalThis.allalike(story, save)
    if (m.error) throw new Error(m.error)
    return m
  }
}

export const waiting = (state) => state.status === WAIT_LINE || state.status === WAIT_KEY

/** Story output without the prompt it ends in. */
export const prose = (said) => said.replace(/[\s>]+$/, '')

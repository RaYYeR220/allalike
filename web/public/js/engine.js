// The browser's copy of the machine. engine.wasm is compiled from the same
// .gno files the contract runs, so a move can be shown at once and the chain
// comes to the same result when it is kept.
import '/wasm_exec.js'

const go = new Go()
const ready = WebAssembly.instantiateStreaming(fetch('/engine.wasm'), go.importObject).then(({ instance }) => {
  go.run(instance)
})

export const WAIT_LINE = 1
export const WAIT_KEY = 2

/** Starts a machine, from the story's beginning or from a kept position. */
export async function open(story, save) {
  await ready
  const m = globalThis.allalike(story, save)
  if (m.error) throw new Error(m.error)
  return m
}

export const waiting = (state) => state.status === WAIT_LINE || state.status === WAIT_KEY

/** Story output without the prompt it ends in. */
export const prose = (said) => said.replace(/[\s>]+$/, '')

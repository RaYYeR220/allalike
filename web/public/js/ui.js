// Small things both pages need.
export const $ = (id) => document.getElementById(id)

export const nf = new Intl.NumberFormat('en-US')

/** "1 position", "12 positions". */
export const plural = (n, one, many = one + 's') => `${nf.format(n)} ${n === 1 ? one : many}`

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']
/** A small count as a word, for the start of a sentence. */
export const word = (n) => WORDS[n] ?? nf.format(n)

/** An address cut down to its ends. */
export const short = (a = '') => (a.length > 16 ? a.slice(0, 7) + '...' + a.slice(-4) : a)

/**
 * Runs load until it works. While the node is not answering, fail(error,
 * again) is told, and load runs again by itself a little later each time;
 * again() runs it at once. An error the contract gave is final.
 */
export function keepTrying(load, fail) {
  let tries = 0, timer = 0, running = false
  const again = async () => {
    clearTimeout(timer)
    if (running) return
    running = true
    try {
      await load()
    } catch (e) {
      fail(e, again)
      if (e.offline) timer = setTimeout(again, [4, 8, 15, 30, 60][Math.min(tries++, 4)] * 1000)
      else console.warn(e)
    } finally {
      running = false
    }
  }
  again()
  return again
}

/** Fills box with a sentence about what went wrong and, if it can help, a button to try again. */
export function offlineNote(box, text, again) {
  if (!box) return
  box.textContent = ''
  box.append(text)
  if (again) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = 'Try now'
    b.addEventListener('click', () => {
      box.textContent = 'Asking again'
      again()
    })
    box.append(' ', b)
  }
}

// The play page. The story runs in this browser on engine.wasm, the same
// code the contract runs, so a move answers at once. The shelf, the
// positions, the map and the notes are read from the realm; keeping a
// position is a transaction, signed by the visitor's Adena or by the guest key.
import * as A from '/land.js'
import { maker, WAIT_KEY, HALTED, FAILED } from './engine.js'
import * as chain from './chain.js'
import * as wallet from './wallet.js'
import { net, page, here } from './config.js'
import { $, nf, plural, short, keepTrying, offlineNote } from './ui.js'

const params = new URLSearchParams(location.search)
const int = (s) => (/^\d{1,9}$/.test(s ?? '') ? Number(s) : null)
const askedAt = int(params.get('at')), askedStory = int(params.get('story'))
const GUEST_MOST = 20 // moves the guest key keeps in one transaction
const WALLET_MOST = 50 // moves sent in one transaction from a wallet, well inside the gas of a block
const quiet = A.still
const log = $('log'), input = $('cmd')

/* the contract's own reading of a direction, from p/atlas */
const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'u', 'd', 'in', 'out']
const LONG = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'up', 'down', 'enter', 'exit']
const STEP = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [1, -1], [-1, 1], [1, 0], [-1, 0]]
const WORDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'up', 'down', 'in', 'out']
function direction(cmd) {
  let w = cmd.toLowerCase().split(/\s+/).filter(Boolean)
  if (w.length === 2 && ['go', 'walk', 'run', 'climb'].includes(w[0])) w = w.slice(1)
  if (w.length !== 1) return -1
  const i = DIRS.indexOf(w[0])
  return i >= 0 ? i : LONG.indexOf(w[0])
}

/* ---------------------------------------------------------- state */
let story = null, shelf = [], bytes = null, S = null, land = null
let rooms = null // the chain's map of this story, or null until it answers
let kept = [] // positions from the root to where this game carries on from, as the chain describes them
let pending = [] // moves made here and not kept: {cmd, before, prev, turn}
let trail = [] // every move this session: {cmd, roomId}, for the map
let cur = null // where the game is: {room, roomId, score, turns, status, error}
let startRoom = 0, keeping = false, me = null, notesMine = [], recall = [], hi = 0
const names = new Map() // room object -> name

/* ---------------------------------------------------------- loading */
const engine = maker()
engine.catch(() => {})
keepTrying(boot, (e, again) => trouble(e, again))

async function boot() {
  const [list, at] = await Promise.all([chain.shelf(1, 50), askedAt ? chain.at(askedAt) : null])
  shelf = list
  const id = at ? at.story : askedStory ?? (shelf.some((s) => s.id === 1) ? 1 : shelf[0]?.id)
  story = shelf.find((s) => s.id === id)
  picker()
  if (!story) throw Object.assign(new Error(`There is no story ${id ?? ''} on the shelf.`), { final: true })
  document.title = `Play ${story.title}. Allalike`
  const [file, line0] = await Promise.all([chain.file(story), at ? chain.line(at.position.id) : null])
  bytes = file
  let make
  try {
    make = await engine
  } catch (e) {
    throw Object.assign(new Error('The engine did not load. Reload the page to try again.'), { final: true, cause: e })
  }
  const s = A.Session(bytes, make)
  log.textContent = ''
  if (at) {
    kept = line0
    const moves = kept.flatMap((p) => (p.moves ? p.moves.split(';') : []))
    cur = s.resume(chain.fromBase64(at.save), moves)
    if (!cur.room) cur.room = ''
    resumed(at)
    add(null, at.said, false)
    if (at.position.over) cur.status = HALTED
  } else {
    const first = s.start()
    cur = first
    kept = [{ id: story.root, parent: 0, moves: '', turns: 0, score: 0, room: first.roomId, over: false, by: '', name: '' }]
    intro()
    add(null, first.said, false)
    chain.line(story.root).then((l) => { if (l[0]) kept[0] = { ...kept[0], ...l[0] }; notes() }).catch(() => {})
  }
  S = s
  startRoom = cur.roomId
  if (cur.room) names.set(cur.roomId, cur.room)
  for (const p of kept) p.mine = false
  strip()
  input.disabled = false; $('send').disabled = false
  if (matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true })
  status(); line(); notes(); drawMap()
  log.scrollTop = 0
  if (cur.status === HALTED || cur.status === FAILED) ended()
  readMap()
  window.__ready = true
}

/** The chain's map and notes of this story: read now, and again after a keep or a note. */
function readMap() {
  return new Promise((done) => keepTrying(async () => {
    rooms = await chain.map(story.id)
    for (const r of rooms) names.set(r.id, r.name)
    mapLive(); drawMap(); notes(); line(); done()
  }, (e, again) => offlineNote($('mapLive'), e.offline ? 'The node is not answering, so the map is not here yet. Trying again.' : 'The map did not load: ' + e.message, again)))
}

function trouble(e, again) {
  if (S) return // the story is running; only the panels wait for the chain
  log.textContent = ''
  const box = document.createElement('div'); box.className = 'trouble'
  const p = document.createElement('p')
  if (e.offline) {
    p.append(`The ${net.name} node is not answering, so the story has not loaded yet. Trying again.`)
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Try now'
    b.addEventListener('click', () => { log.textContent = ''; log.append(skeleton()); again() })
    p.append(b)
  } else if (askedAt && /no position/.test(e.message)) {
    p.textContent = `There is no position #${askedAt} on ${net.name}. The contract said: ${e.message}.`
  } else p.textContent = e.final ? e.message : 'The story did not load. The contract said: ' + e.message
  box.append(p)
  const q = document.createElement('p')
  const a = document.createElement('a'); a.className = 'u'; a.href = here('/play.html'); a.textContent = 'Start One Glass Short'
  const h = document.createElement('a'); h.className = 'u'; h.href = '/'; h.textContent = 'back to the front page'
  q.append(a, ' or go ', h, '.')
  box.append(q)
  log.append(box)
}
function skeleton() {
  const t = document.createElement('div'); t.className = 'turn'
  t.innerHTML = '<div class="said"><div class="skeleton" style="width:46%"></div><div class="skeleton"></div><div class="skeleton" style="width:82%"></div></div>'
  return t
}

/* ---------------------------------------------------------- the story picker */
function picker() {
  const sel = $('pick')
  sel.textContent = ''
  for (const s of shelf) {
    const o = document.createElement('option'); o.value = s.id; o.textContent = s.title
    if (story && s.id === story.id) o.selected = true
    sel.append(o)
  }
  sel.disabled = !shelf.length
  sel.onchange = () => { location.href = here('/play.html', { story: sel.value }) }
}

/* ---------------------------------------------------------- the land strip */
function strip() {
  land = A.Land($('field'), null, { size: 1.3 })
  if (!land) return
  $('field').setAttribute('aria-label', `${story.title} as a land of lights, one for each of its ${nf.format(bytes.length)} bytes. The bytes your last commands used glow.`)
  land.story(bytes, true)
  const fit = () => { const [W] = land.size(); land.view({ ax: 0, ay: .05, az: 7.5, yaw: 0, pitch: .045, dist: 6.2, sx: 0, sy: -.42, fm: W > 900 ? .9 : 1.25, bright: .85, grow: 1 }, true) }
  fit(); land.start(); requestAnimationFrame(() => $('strip').classList.add('on'))
  land.onSlow = () => { land.stop(); land = null; $('strip').classList.remove('on') }
  addEventListener('resize', () => { if (land) { land.resize(); fit() } })
  document.addEventListener('visibilitychange', () => { if (land) document.hidden ? land.stop() : land.start() })
}

/* ---------------------------------------------------------- the log */
const heading = (l) => l.length > 0 && l.length < 61 && (l === story?.title || l === cur?.room || [...names.values()].includes(l))
function paras(text) {
  const box = document.createElement('div'); box.className = 'said'
  for (const p of text.replace(/^\n+/, '').split(/\n\s*\n/)) {
    const lines = p.split('\n'); let j = 0
    if (lines.length > 1 && heading(lines[0].trim())) {
      const h = document.createElement('h2'); h.textContent = lines[0].trim(); box.append(h); j = 1
    }
    const rest = lines.slice(j).join('\n').replace(/\s+$/, '')
    if (!rest.trim()) continue
    const el = document.createElement('p'); el.textContent = rest.replace(/^\n+/, ''); el.style.whiteSpace = 'pre-wrap'
    if (/Copyright|Release \d|Serial number|trademark|interactive (fiction|story)/i.test(rest)) el.className = 'banner'
    box.append(el)
  }
  if (!box.childNodes.length) { const el = document.createElement('p'); el.className = 'banner'; el.textContent = 'The story says nothing.'; box.append(el) }
  return box
}
function add(cmd, said, isNew) {
  const t = document.createElement('section'); t.className = 'turn' + (isNew ? ' new' : '')
  if (cmd != null) { const y = document.createElement('p'); y.className = 'you'; y.textContent = cmd === '_' ? 'Enter' : cmd; t.append(y) }
  t.append(paras(said)); log.append(t)
  log.scrollTo({ top: log.scrollHeight, behavior: quiet() || !isNew || t.offsetHeight > log.clientHeight * .6 ? 'auto' : 'smooth' })
  return t
}
function intro() {
  const d = document.createElement('div'); d.className = 'intro'
  const b = document.createElement('b'); b.textContent = story.title
  d.append(b, `, by ${story.author}. ${story.blurb} `)
  d.append('Type what to do in the box below and press Enter. Playing is free; keeping a position takes one transaction.')
  log.append(d)
}
function resumed(at) {
  const p = at.position, d = document.createElement('div'); d.className = 'intro'
  const b = document.createElement('b'); b.textContent = `${story.title}, position #${p.id}`
  const facts = [`move ${nf.format(p.turns)}`, story.max ? `${p.score} of ${story.max} points` : '', `kept${p.name ? ' by ' + p.name : ''} at block ${nf.format(p.height)}`].filter(Boolean).join(', ')
  d.append(b, `: ${facts}. Below is what the story said there, as the chain keeps it. `)
  const a = document.createElement('a'); a.className = 'u ext'; a.href = page('p/' + p.id); a.rel = 'noopener'; a.textContent = 'The same position in gnoweb'
  d.append(a)
  log.append(d)
}

/* ---------------------------------------------------------- playing */
const clean = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '').replace(/;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
function send(raw) {
  if (!S || keeping) return
  if (cur.status !== 1 && cur.status !== WAIT_KEY) return
  const typed = clean(raw)
  if (!typed && cur.status !== WAIT_KEY) return
  const cmd = typed || '_'
  const before = S.save(), prev = cur
  const r = S.play(cmd)
  cur = { room: r.room || (r.roomId === prev.roomId ? prev.room : ''), roomId: r.roomId, score: r.score, turns: r.turns, status: r.status, error: r.error }
  if (cur.room) names.set(cur.roomId, cur.room)
  const turn = add(cmd, r.said, true)
  pending.push({ cmd, before, prev, turn })
  trail.push({ cmd, roomId: cur.roomId })
  recall.push(cmd === '_' ? '' : cmd); hi = recall.length
  if (land && r.n) A.turn(land, r, { flyIn: .05 })
  status(r); drawMap(); notes(); line()
  if (r.over) ended()
}
function ended() {
  input.disabled = true; $('send').disabled = true
  input.placeholder = cur.status === HALTED ? 'The story has ended' : 'The story has stopped'
  log.querySelector('.ended')?.remove()
  const e = document.createElement('div'); e.className = 'ended'
  const s = document.createElement('span')
  s.textContent = cur.status === HALTED ? 'The story has ended here.' : cur.status === FAILED ? `The story stopped: ${cur.error || 'it did something the machine does not allow'}.` : 'This move ran past what the contract allows for one turn.'
  e.append(s)
  if (pending.length) { const b = document.createElement('button'); b.className = 'btn ghost'; b.type = 'button'; b.style.flex = 'none'; b.textContent = 'Take back the last move'; b.addEventListener('click', takeBack); e.append(b) }
  const a = document.createElement('a'); a.className = 'btn ghost'; a.style.flex = 'none'; a.href = here('/play.html', { story: story.id }); a.textContent = 'Start again'; e.append(a)
  log.append(e)
  log.scrollTo({ top: log.scrollHeight })
}
function takeBack() {
  if (keeping || !pending.length) return
  const p = pending.pop()
  S.load(p.before); cur = p.prev
  p.turn.remove(); trail.pop(); recall.pop(); hi = recall.length
  log.querySelector('.ended')?.remove()
  input.disabled = false; $('send').disabled = false; input.placeholder = cur.status === WAIT_KEY ? 'Press Enter to go on' : 'What do you do?'
  msg('', 'Took back the last move.')
  status(); drawMap(); notes(); line()
  input.focus()
}
$('back').addEventListener('click', takeBack)
$('prompt').addEventListener('submit', (e) => { e.preventDefault(); const v = input.value; input.value = ''; send(v) })
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' && recall.length) { e.preventDefault(); hi = Math.max(0, hi - 1); input.value = recall[hi]; requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length)) }
  if (e.key === 'ArrowDown' && recall.length) { e.preventDefault(); hi = Math.min(recall.length, hi + 1); input.value = recall[hi] ?? '' }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { pane('story'); if (!input.disabled) input.focus() }
  else if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); pane('story'); input.focus() }
})

function status(r) {
  $('sRoom').textContent = ''
  const b = document.createElement('b'); b.textContent = cur.room || story.title; $('sRoom').append(b)
  const sc = $('sScore'), was = sc.textContent
  sc.textContent = story.max ? `Score ${cur.score} of ${story.max}` : ''
  sc.hidden = !story.max
  if (r && was !== sc.textContent) { sc.classList.remove('up'); void sc.offsetWidth; sc.classList.add('up') }
  $('sMove').textContent = `Move ${nf.format(kept.at(-1).turns + pending.length)}`
  input.placeholder = cur.status === WAIT_KEY ? 'Press Enter to go on' : input.disabled ? input.placeholder : 'What do you do?'
}

/* ---------------------------------------------------------- the map */
function exits(r) {
  const out = []
  for (const e of (r?.exits ?? '').split(' ').filter(Boolean)) { const [d, to] = e.split(':'); out.push([DIRS.indexOf(d), Number(to)]) }
  return out
}
/* the chain's rooms where the contract put them, then the rooms this session found, placed by the way it went */
function layout() {
  const at = new Map(), taken = new Set()
  for (const r of rooms ?? []) { at.set(r.id, { x: r.x, y: r.y, chain: true, notes: r.notes.length }); taken.add(r.x + ',' + r.y) }
  const free = (x, y, dx, dy) => {
    for (let k = 0; k < 40; k++) {
      const ring = Math.floor(k / 8), cand = [[x + dx * ring, y + dy * ring], [x + dx * ring + 1, y + dy * ring], [x + dx * ring, y + dy * ring + 1], [x + dx * ring - 1, y + dy * ring], [x + dx * ring, y + dy * ring - 1], [x + dx * ring + 1, y + dy * ring + 1], [x + dx * ring - 1, y + dy * ring - 1], [x + dx * ring + 1, y + dy * ring - 1]][k % 8]
      if (!taken.has(cand.join(','))) return cand
    }
    return [x + 9, y + 9]
  }
  const mine = new Set(startRoom ? [startRoom] : []), walked = []
  if (startRoom && !at.has(startRoom)) { const p = free(0, 0, 1, 0); at.set(startRoom, { x: p[0], y: p[1], chain: false }); taken.add(p.join(',')) }
  let prev = startRoom
  for (const t of trail) {
    if (!t.roomId) continue
    if (t.roomId !== prev && prev) {
      const d = direction(t.cmd)
      if (!at.has(t.roomId)) {
        const from = at.get(prev) ?? { x: 0, y: 0 }, [dx, dy] = d >= 0 ? STEP[d] : [1, 1]
        const p = free(from.x + dx, from.y + dy, dx || 1, dy)
        at.set(t.roomId, { x: p[0], y: p[1], chain: false }); taken.add(p.join(','))
      }
      walked.push([prev, t.roomId, d])
    }
    mine.add(t.roomId); prev = t.roomId
  }
  return { at, mine, walked }
}
function drawMap() {
  const box = $('mapbox'), svg = $('mapSvg'), W = box.clientWidth || 330, H = box.clientHeight || 244
  for (const n of box.querySelectorAll('.room,.none')) n.remove()
  svg.textContent = ''
  const count = rooms?.length ?? 0
  if (!cur?.roomId) {
    $('mapN').textContent = ''
    const n = document.createElement('div'); n.className = 'none'
    n.textContent = S ? 'This story does not keep its rooms where a map can find them, so it has no map.' : ''
    box.append(n); return
  }
  const { at, mine, walked } = layout(), o = at.get(cur.roomId) ?? { x: 0, y: 0 }
  const step = A.clamp(Math.min(W, H) / 6, 34, 58), c = [W / 2, H / 2]
  const P = (p) => [c[0] + (p.x - o.x) * step, c[1] + (p.y - o.y) * step]
  const ns = 'http://www.w3.org/2000/svg', mk = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e }
  const done = new Set()
  for (const r of rooms ?? []) for (const [, to] of exits(r)) {
    const a = at.get(r.id), b = at.get(to); if (!a || !b || r.id === to) continue
    const k = [r.id, to].sort().join(); if (done.has(k)) continue; done.add(k)
    const [x1, y1] = P(a), [x2, y2] = P(b); mk('line', { x1, y1, x2, y2 })
  }
  for (const [f, t] of walked) { const a = at.get(f), b = at.get(t); if (!a || !b) continue; const [x1, y1] = P(a), [x2, y2] = P(b); mk('line', { x1, y1, x2, y2, class: 'mine' }) }
  const ways = new Map()
  for (const [d, to] of exits(rooms?.find((r) => r.id === cur.roomId))) if (d >= 0) ways.set(d, to)
  for (const [f, t, d] of walked) if (f === cur.roomId && d >= 0 && !ways.has(d)) ways.set(d, t)
  const near = new Set(ways.values())
  for (const [id, p] of at) {
    if (id === cur.roomId || near.has(id)) continue
    const [x, y] = P(p); if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue
    mk('circle', { cx: x, cy: y, r: mine.has(id) ? 3.6 : 2.6, class: !p.chain ? 'new' : mine.has(id) ? 'mine' : p.notes ? 'noted' : '' })
  }
  // where the game is
  const busy = (...ds) => ds.some((d) => ways.has(d))
  const side = !busy(4, 3, 5, 9) ? 'down' : !busy(2, 1, 3, 10) ? '' : !busy(6, 5, 7, 11) ? 'left' : 'up'
  const here0 = document.createElement('div'); here0.className = 'room here ' + side; here0.style.left = c[0] + 'px'; here0.style.top = c[1] + 'px'
  const ls = document.createElement('span'); ls.className = 'lab'; ls.textContent = cur.room || 'Here'
  here0.append(document.createElement('i'), ls); box.append(here0)
  // the ways out of here that anybody has walked, as buttons
  const R = Math.min(W, H) * .36, SLOT = { 0: [0, -1], 1: [.74, -.74], 2: [1, 0], 3: [.74, .74], 4: [0, 1], 5: [-.74, .74], 6: [-1, 0], 7: [-.74, -.74], 8: [.32, -1.05], 9: [-.32, 1.05], 10: [1.05, .34], 11: [-1.05, -.34] }
  for (const [d, to] of ways) {
    const p = at.get(to), dest = names.get(to) ?? ''
    let [x, y] = p ? P(p) : [c[0] + SLOT[d][0] * R, c[1] + SLOT[d][1] * R * .82]
    if (x < 30 || x > W - 30 || y < 16 || y > H - 16 || Math.hypot(x - c[0], y - c[1]) < 26) { x = c[0] + SLOT[d][0] * R; y = c[1] + SLOT[d][1] * R * .82 }
    const [u, v] = SLOT[d]
    const b = document.createElement('button'); b.type = 'button'
    b.className = 'room' + (Math.abs(u) <= .35 ? (v < 0 ? ' up' : ' down') : u < 0 ? ' left' : '')
    b.style.left = x + 'px'; b.style.top = y + 'px'
    const i = document.createElement('i'), s = document.createElement('span'); s.className = 'lab'; s.textContent = WORDS[d]
    b.append(i, s)
    b.setAttribute('aria-label', `Go ${WORDS[d]}${dest ? ', to ' + dest : ''}`); b.title = dest ? `${WORDS[d]}: ${dest}` : `Go ${WORDS[d]}`
    b.disabled = keeping || input.disabled
    b.addEventListener('click', () => { send(WORDS[d]); if (innerWidth <= 900) pane('story') })
    box.append(b)
  }
  const extra = [...at.values()].filter((p) => !p.chain).length
  $('mapN').textContent = rooms ? `${plural(count, 'room')} found${extra ? `, ${extra} new here` : ''}` : ''
}
function mapLive() {
  const m = $('mapLive'); m.textContent = ''
  const k1 = document.createElement('span'); k1.className = 'key'; k1.innerHTML = '<i class="chain"></i>'; k1.append(`on ${net.name}`)
  const k2 = document.createElement('span'); k2.className = 'key'; k2.innerHTML = '<i></i>'; k2.append('your way this time')
  const a = document.createElement('a'); a.className = 'u ext'; a.href = page('s/' + story.id); a.rel = 'noopener'; a.textContent = 'gnoweb'
  m.append(k1, k2, a)
}
addEventListener('resize', () => drawMap())

/* ---------------------------------------------------------- notes */
const plainWord = (w) => /^[a-z0-9'-]+$/.test(w)
function noteRule() {
  const at = kept.at(-1)
  if (!S) return { can: false, why: '' }
  if (!cur.roomId) return { can: false, why: 'This story has no rooms to write in.' }
  if (!wallet.installed()) return { can: false, why: 'adena' }
  if (pending.length) return { can: false, why: `Notes go in the room of a kept position. Keep your position here with Adena, then write.` }
  if (at.guest) return { can: false, why: `Position #${at.id} was kept as a guest, so our key owns it. Keep a position with Adena to write here.` }
  if (me && at.by && at.by !== me) return { can: false, why: `Position #${at.id} is not yours. Play a move or more and keep it with Adena to write here.` }
  return { can: true, why: `Your note goes in ${names.get(at.room) || 'this room'}, signed by the player who kept #${at.id}.` }
}
function notes() {
  const ul = $('notes'); ul.textContent = ''
  if (!S) return
  $('noteRoom').textContent = cur.room || ''
  const room = rooms?.find((r) => r.id === cur.roomId)
  const list = [...(room?.notes ?? []), ...notesMine.filter((n) => n.room === cur.roomId && !room?.notes.some((x) => x.id === n.id))]
  if (!cur.roomId) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'This story has no rooms, so it has no notes.'; ul.append(li) }
  else if (!rooms) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Reading the notes from the chain'; ul.append(li) }
  else if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'No notes in this room yet.'; ul.append(li) }
  for (const n of list) {
    const li = document.createElement('li'); li.textContent = n.text
    if (n.mine) li.className = 'mine'
    const s = document.createElement('small'); s.textContent = `${n.mine ? 'Yours, ' : ''}${n.name ? 'signed ' + n.name : 'by ' + short(n.by)}, note #${n.id}`
    li.append(s); ul.append(li)
  }
  $('tNoteN').textContent = list.length ? String(list.length) : ''
  const rule = noteRule(), ni = $('noteIn'), help = $('noteHelp')
  ni.disabled = !rule.can || leaving
  $('noteForm').classList.toggle('off', !rule.can)
  $('noteBtn').disabled = !rule.can || leaving || !!wordCheck(ni.value).bad || !ni.value.trim()
  help.textContent = ''
  if (rule.why === 'adena') {
    help.append('Leaving a note takes a wallet: a note is signed by whoever kept a position in that room. With ')
    const a = document.createElement('a'); a.className = 'u ext'; a.href = 'https://www.adena.app'; a.rel = 'noopener'; a.textContent = 'Adena'
    help.append(a, ' you can keep a position here and write one.')
  } else help.textContent = rule.why
}
function wordCheck(text) {
  const t = text.toLowerCase().split(/\s+/).filter(Boolean), joined = t.join(' ')
  for (const w of t) {
    if (!plainWord(w)) return { bad: `"${w}" has letters a note cannot use: only a to z, 0 to 9, ' and -.`, words: t }
    if (w.length > 12) return { bad: `"${w}" is longer than twelve letters.`, words: t }
    if (!S.knows(w)) return { bad: `The story does not know the word "${w}".`, words: t }
  }
  if (joined.length > 80) return { bad: `A note is at most 80 letters; this one has ${joined.length}.`, words: t }
  return { bad: '', words: t, text: joined }
}
let leaving = false
$('noteIn').addEventListener('input', () => {
  const ni = $('noteIn'), c = $('noteCheck'), { bad, words } = wordCheck(ni.value)
  $('noteBtn').disabled = !words.length || !!bad || leaving
  c.className = 'check' + (bad ? ' no' : words.length ? ' ok' : '')
  c.textContent = !words.length ? '' : bad || `Every word is in the story's dictionary. ${80 - words.join(' ').length} letters left.`
})
$('noteForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  const ni = $('noteIn'), c = $('noteCheck'), { bad, text } = wordCheck(ni.value), at = kept.at(-1)
  if (bad || !text || leaving || !noteRule().can) return
  leaving = true; notes()
  c.className = 'check'; c.textContent = 'Connecting Adena'
  try {
    me = await wallet.connect()
    if (at.by && at.by !== me) throw new Error(`position #${at.id} is not yours, so the contract would refuse`)
    c.textContent = 'Signing the note in Adena'
    const { note } = await wallet.leave(at.id, text)
    notesMine.push({ id: note ?? '?', text, room: at.room, mine: true, name: at.name, by: me })
    ni.value = ''; c.className = 'check ok'; c.textContent = note ? `Left as note #${note}.` : 'Left. It shows here once the chain has it.'
    setTimeout(readMap, 4000)
  } catch (err) {
    c.className = 'check no'; c.textContent = 'Not left. ' + sentence(err.message)
  }
  leaving = false; notes()
})

/* ---------------------------------------------------------- positions and keeping */
const nameOk = (n) => /^([a-z0-9][a-z0-9-]{0,19})?$/.test(n)
const nameIn = $('name')
try { nameIn.value = localStorage.getItem('allalike.name') ?? '' } catch { /* private mode */ }
nameIn.addEventListener('input', () => {
  const v = nameIn.value.trim(), ok = nameOk(v)
  nameIn.setAttribute('aria-invalid', String(!ok))
  $('nameCheck').className = 'check' + (ok ? '' : ' no')
  $('nameCheck').textContent = ok ? '' : 'A name is made of a to z, 0 to 9 and -, and starts with a letter or digit.'
  if (ok) try { localStorage.setItem('allalike.name', v) } catch { /* private mode */ }
  line()
})
function line() {
  if (!S) return
  const ol = $('line'); ol.textContent = ''
  const show = kept.length > 6 ? [kept[0], null, ...kept.slice(-4)] : kept
  for (const k of show) {
    const li = document.createElement('li')
    if (!k) { li.className = 'more'; li.textContent = `${kept.length - 5} more positions`; ol.append(li); continue }
    if (k.mine) li.className = 'mine'
    const a = document.createElement('a'); a.href = here('/play.html', { at: k.id }); a.title = `Carry on from #${k.id}`
    const b = document.createElement('b'); b.textContent = k.parent ? `#${k.id} ${names.get(k.room) ?? ''}`.trim() : `#${k.id} The beginning`
    a.append(b); li.append(a)
    if (k.parent) {
      const s = document.createElement('span')
      s.textContent = [story.max ? `${k.score} points` : '', `move ${k.turns}`, k.name ? `signed ${k.name}` : '', k.mine ? (k.guest ? 'kept by you as a guest' : 'kept by you') : ''].filter(Boolean).join(', ')
      li.append(s)
    }
    ol.append(li)
  }
  const now = document.createElement('li'); now.className = 'now'
  const nb = document.createElement('b'); nb.textContent = `Now: ${cur.room || story.title}`
  const ns = document.createElement('span'); ns.textContent = pending.length ? `${plural(pending.length, 'move')} not kept` : 'Nothing new to keep. Play a move first.'
  now.append(nb, ns); ol.append(now)
  const at = kept.at(-1), w = $('lineWeb'); w.textContent = ''
  const g = document.createElement('a'); g.className = 'ext'; g.href = page('p/' + at.id); g.rel = 'noopener'; g.textContent = `Open #${at.id} in gnoweb`
  w.append(g)
  $('tKeepN').textContent = pending.length ? String(pending.length) : ''
  buttons()
}
function buttons() {
  const adena = wallet.installed(), n = pending.length, nameGood = nameOk(nameIn.value.trim())
  const ka = $('keepAdena'), kg = $('keepGuest')
  ka.hidden = !adena
  kg.hidden = !net.guests
  kg.className = 'btn ' + (adena ? 'ghost' : 'primary')
  if (!keeping) {
    ka.textContent = 'Keep with Adena'
    kg.textContent = n > GUEST_MOST ? `Keep as a guest, in ${Math.ceil(n / GUEST_MOST)} parts` : 'Keep as a guest'
  }
  ka.disabled = kg.disabled = keeping || !n || !nameGood
  $('back').disabled = keeping || !n
  const help = $('keepHelp')
  help.textContent = net.guests ? 'As a guest, our key signs the transaction and your name goes on the position.' : `Guests cannot keep on ${net.name}; a wallet can.`
  if (net.guests && n > GUEST_MOST) help.textContent += ` A guest keeps up to ${GUEST_MOST} moves at a time, so your ${n} moves go in ${Math.ceil(n / GUEST_MOST)} transactions, one after another.`
  else if (net.guests && n >= GUEST_MOST - 4) help.textContent += ` A guest keeps up to ${GUEST_MOST} moves at a time; keep soon to do it in one.`
}
function msg(kind, text, links = []) {
  const m = $('keepMsg'); m.className = 'msg' + (kind ? ' ' + kind : ''); m.textContent = ''
  if (kind === 'busy') { const s = document.createElement('span'); s.className = 'spin'; s.setAttribute('aria-hidden', 'true'); s.style.marginRight = '8px'; s.style.verticalAlign = '-2px'; m.append(s) }
  m.append(text)
  if (links.length) { const d = document.createElement('span'); d.className = 'links'; for (const [t, href, ext] of links) { const a = document.createElement('a'); a.href = href; a.textContent = t; if (ext) { a.className = 'ext'; a.rel = 'noopener' } d.append(a) } m.append(d) }
}
const sentence = (s = '') => { s = String(s).trim().replace(/\.$/, ''); return s ? s[0].toUpperCase() + s.slice(1) + '.' : '' }

async function keep(kind) {
  if (keeping || !pending.length) return
  const name = nameIn.value.trim()
  if (!nameOk(name)) return
  keeping = true
  const btn = kind === 'adena' ? $('keepAdena') : $('keepGuest'), most = kind === 'adena' ? WALLET_MOST : GUEST_MOST
  input.disabled = true; $('send').disabled = true; buttons(); drawMap()
  const parts = Math.ceil(pending.length / most)
  let done = 0, lastId = null
  try {
    if (kind === 'adena') { msg('busy', 'Connecting Adena'); me = await wallet.connect() }
    while (pending.length) {
      const from = kept.at(-1).id, part = pending.slice(0, most), moves = part.map((p) => p.cmd)
      const label = parts > 1 ? ` (part ${done + 1} of ${parts})` : ''
      btn.textContent = ''; const sp = document.createElement('span'); sp.className = 'spin'; sp.setAttribute('aria-hidden', 'true'); btn.append(sp, ' Checking')
      msg('busy', `Asking the contract to check ${plural(moves.length, 'move')} from #${from}${label}. Nothing is sent yet.`)
      let verdict
      try { verdict = await chain.check(from, moves) } catch (e) { throw Object.assign(new Error(e.offline ? 'The node is not answering, so nothing was sent. Try again in a moment.' : e.message), { before: true }) }
      if (!verdict.ok) throw Object.assign(new Error(`The contract would refuse these moves: ${verdict.why}.`), { before: true })
      btn.lastChild.textContent = ' Signing'
      msg('busy', kind === 'adena' ? `Sign in Adena: ${plural(moves.length, 'move')} from #${from}${label}. The contract plays them again before it keeps the place they lead to.` : `Our key is signing ${plural(moves.length, 'move')} from #${from}${label}. The contract plays them again before it keeps the place they lead to.`)
      const res = kind === 'adena' ? await wallet.keep(from, moves, name) : await wallet.keepAsGuest(from, moves, name)
      let id = Number(res.position)
      if (!Number.isInteger(id) || id < 1) id = await findKept(from, moves.join(';'))
      const now = part.length === pending.length ? cur : stateAfter(part.length)
      kept.push({ id, parent: from, moves: moves.join(';'), turns: kept.at(-1).turns + part.length, score: now.score, room: now.roomId, over: now.status !== 1 && now.status !== WAIT_KEY, by: kind === 'adena' ? me : '', name, mine: true, guest: kind === 'guest' })
      for (const p of part) p.turn.classList.add('kept')
      pending = pending.slice(part.length)
      done++; lastId = id
      history.replaceState(null, '', here('/play.html', { at: id }))
      line()
    }
    msg('ok', `Kept as #${lastId}. Anyone can carry on from it.`, [[`Open #${lastId} in gnoweb`, page('p/' + lastId), true], ['Link to this position', here('/play.html', { at: lastId })]])
    setTimeout(readMap, 3000)
  } catch (e) {
    const text = sentence(e.message) || 'Something went wrong.'
    msg('no', done ? `Kept the first ${done} of ${parts} parts, up to #${lastId}. The rest are not kept. ${text}` : `Not kept. ${text}`)
  }
  keeping = false
  if (cur.status === 1 || cur.status === WAIT_KEY) { input.disabled = false; $('send').disabled = false }
  line(); notes(); drawMap()
}
/** What the game looked like after the first k pending moves: the state before move k+1. */
function stateAfter(k) { return pending[k].prev }
/** When a wallet does not say which position it made, the tree does. */
async function findKept(from, moves) {
  for (let i = 0; i < 4; i++) {
    const all = await chain.tree(story.id).catch(() => [])
    const hit = all.filter((p) => p.parent === from && p.moves === moves).at(-1)
    if (hit) return hit.id
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error('The transaction went through, but the new position is not on the chain yet. Reload the page in a moment.')
}
$('keepAdena').addEventListener('click', () => keep('adena'))
$('keepGuest').addEventListener('click', () => keep('guest'))
// Adena puts itself on the page a moment after it loads.
addEventListener('load', () => setTimeout(() => { if (S) { line(); notes() } }, 600))
addEventListener('focus', () => { if (S && !keeping) { buttons(); notes() } })

/* ---------------------------------------------------------- panes on a phone */
function pane(p) {
  document.body.dataset.pane = p
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.pane === p))
  if (p === 'map') drawMap()
}
for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => pane(b.dataset.pane))
window.__send = send

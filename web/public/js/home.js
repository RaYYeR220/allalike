// The landing page. The hero plays Zork I in this browser, on engine.wasm;
// every number about the chain below it is read from the realm as the page
// loads, and says so.
import * as A from '/land.js'
import { maker } from './engine.js'
import * as chain from './chain.js'
import { net, page, here } from './config.js'
import { $, plural, word, short, keepTrying, offlineNote } from './ui.js'

const { clamp, mix, smooth, nf, Z1, ROUTE } = A
const quiet = A.still
let measure = null // a canvas context for measuring labels
const ZORK_SHA = '37084966477dff679282de42974b2077156b1bd68fad92a65d4ea94d8eb64d79'
const PRAXIX_SHA = 'bef3bdc2543cc7161833062855aa9bb1682db9eca69d9d36e9101347c21b48ac'
const DIR = { n: 'north', s: 'south', e: 'east', w: 'west', ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest', u: 'up', d: 'down', in: 'in', out: 'out' }
document.documentElement.classList.add('js')

/* ---------------------------------------------------------- links that depend on the network */
for (const a of document.querySelectorAll('[data-gnoweb]')) a.href = page('')
for (const c of document.querySelectorAll('[data-realm]')) c.textContent = net.realm
for (const d of document.querySelectorAll('[data-net]')) d.textContent = net.name
for (const a of document.querySelectorAll('[data-play]')) a.href = here('/play.html')
const zorkLinks = (id = 2) => { for (const a of document.querySelectorAll('[data-zork]')) a.href = here('/play.html', { story: id }) }
zorkLinks()

/* ---------------------------------------------------------- start */
const story = new Uint8Array(await (await fetch(`/stories/${ZORK_SHA}.z`)).arrayBuffer())
const S = A.Session(story)
S.start()
let make = null
const engineReady = maker().then((f) => { make = f; S.attach(f) })
engineReady.catch((e) => console.warn('engine', e))
const cv = $('field'), ov = $('over')
let land = A.Land(cv, ov, { size: 1.7 })
const html = document.documentElement
if (land) {
  land.story(story, true)
  html.classList.add('gl-on')
  land.onLost = () => html.classList.remove('gl-on')
  // Too slow to draw even at the lowest quality: keep the still picture.
  land.onSlow = () => { land.stop(); land = null; html.classList.remove('gl-on'); const c = ov.getContext('2d'); c.clearRect(0, 0, ov.width, ov.height) }
}

/* ---------------------------------------------------------- views
   One view per section; the camera flies between them with the scroll. */
const V = {}
function views() {
  if (!land) return
  const [W, H] = land.size(), narrow = W < 1100, port = W < H, side = narrow ? 0 : .3
  const c = (r, dy = 0) => { const p = land.centroid(...r); return { ax: p[0], ay: p[1] + dy, az: p[2] } }
  const base = { sx: 0, sy: 0, fm: 1, bright: 1, grow: 1, focus: [0, 0, 0] }
  const yawTo = (p) => Math.atan2(p.ax, p.az + 2.2) * .8
  const tb = $('cmd').getBoundingClientRect(), hz = Math.min(H * .64, tb.bottom + scrollY + (port ? 30 : 8)), f = Math.max(W * .5, H * .44), pitch = port ? .2 : .17
  V.hero = { ...base, ax: 0, ay: .02, az: 4.6, yaw: 0, pitch, dist: 4.4, sy: (1 - 2 * hz / H) - Math.tan(pitch) * f / (H / 2) }
  const code = c(Z1.code), dyn = c(Z1.dynamic), rms = c(Z1.rooms), dict = c(Z1.dictionary, .04)
  V.turn = { ...base, ...code, az: code.az + .6, yaw: yawTo(code) - .12, pitch: .24, dist: port ? 5.6 : 3.9, sx: side, sy: -.04, bright: 1, focus: [Z1.code[0], Z1.code[1], .45] }
  V.keep = { ...base, ...dyn, yaw: yawTo(dyn), pitch: .27, dist: port ? 4.6 : 3.4, sx: side, sy: -.2, focus: [0, Z1.dynamic[1], .8] }
  V.map = { ...base, ...rms, yaw: yawTo(rms) - .1, pitch: .5, dist: port ? 4.4 : 3.6, sx: side * 1.1, sy: .02, bright: .7, focus: [Z1.rooms[0], Z1.rooms[1], .8] }
  V.notes = { ...base, ...dict, yaw: yawTo(dict) + .16, pitch: .085, dist: port ? 2.1 : 1.45, sx: side, sy: .12, grow: 1.25, focus: [Z1.dictionary[0], Z1.dictionary[1], .82] }
  V.proof = { ...base, ax: .4, ay: 0, az: 5.4, yaw: -.04, pitch: .36, dist: port ? 8 : 6.2, sx: side * .9, sy: -.02, bright: .95 }
  V.shelf = { ...base, ax: 0, ay: .05, az: 5, yaw: .1, pitch: .2, dist: port ? 6 : 4.8, sx: side, sy: -.06, bright: 1 }
  V.how = { ...base, ax: 0, ay: 0, az: 8.5, yaw: -.04, pitch: .07, dist: 6.4, sx: 0, sy: .1, bright: .6 }
}
const sections = [...document.querySelectorAll('[data-view]')]
let veil = 0, curView = 'hero', hushFor = 'hero'
function scrolled() {
  const hv = clamp((scrollY - innerHeight * .35) / (innerHeight * .5))
  if (Math.abs(hv - veil) > .002) { veil = hv; $('veil').style.setProperty('--veil', hv.toFixed(3)) }
  if (!land || !V.hero) return
  const y = scrollY + innerHeight * .5, mids = sections.map((s) => s.offsetTop + Math.min(s.offsetHeight, innerHeight * 1.4) * .5)
  let i = 0; while (i < mids.length - 1 && y > mids[i + 1]) i++
  const a = sections[i].dataset.view, b = sections[Math.min(i + 1, sections.length - 1)].dataset.view
  const t = i >= mids.length - 1 ? 0 : smooth(clamp((y - mids[i]) / (mids[i + 1] - mids[i]) * 1.6 - .3))
  const A0 = V[a], B0 = V[b], v = {}
  for (const k of ['ax', 'ay', 'az', 'yaw', 'pitch', 'dist', 'sx', 'sy', 'fm', 'bright', 'grow']) v[k] = mix(A0[k], B0[k], t)
  land.view(v)
  const F = t < .5 ? A0.focus : B0.focus; land.focus(F[0], F[1], F[2] * Math.abs(1 - 2 * t))
  curView = t < .5 ? a : b
  land.pointerW = curView === 'hero' ? 1 : .3
  if (curView !== hushFor) { hushFor = curView; placeHush() }
}
addEventListener('scroll', scrolled, { passive: true })
function placeHush() {
  if (!land) return
  if (curView !== 'hero') { land.hush([]); return }
  const t = $('turnForm').getBoundingClientRect(), c = document.querySelector('.claim').getBoundingClientRect()
  land.hush([[t.left + t.width / 2, t.top + t.height * .62, Math.max(t.width * .62, 260), t.height * .7], [c.left + c.width / 2, c.top + c.height * .55, Math.min(c.width, 1200) * .45, c.height * .6]])
}

/* ---------------------------------------------------------- the hero turn */
const typedEl = $('typed'), inp = $('in'), cmdEl = $('cmd'), replyEl = $('reply')
let busy = false, human = false, demoOn = !quiet(), idx = 0, last = null
const typed = (s) => { typedEl.textContent = s; $('ph').style.opacity = s || human ? 0 : 1 }
const letterFont = (el) => { const cs = getComputedStyle(el); return `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` }
/* the reply in at most a few lines: as many whole sentences as fit */
function lay(box, r, lines = 3) {
  let chars, els
  for (let max = 230; max > 30; max -= 20) {
    chars = A.shape(r, max); box.textContent = ''
    els = chars.map((c) => { const e = document.createElement('s'); e.textContent = c.c; if (c.t) e.className = 't'; box.append(e); return e })
    if (box.scrollHeight <= parseFloat(getComputedStyle(box).lineHeight) * lines + 4) break
  }
  return chars.map((c, j) => ({ ...c, el: els[j] }))
}
function letters(el) { // the visible letters of an element, with where they are
  const out = [], node = el.firstChild; if (!node) return out
  const rg = document.createRange(), sy = scrollY
  for (let i = 0; i < node.length; i++) {
    rg.setStart(node, i); rg.setEnd(node, i + 1); const q = rg.getBoundingClientRect()
    if (!node.data[i].trim()) continue
    out.push({ c: node.data[i], i, k: out.length, x: q.left + q.width / 2, y0: q.top + q.height / 2, sy, get y() { return this.y0 - (scrollY - this.sy) } })
  }
  return out
}
function stage(box, r, lines) {
  const chars = lay(box, r, lines), sy = scrollY, font = letterFont(box)
  return chars.map((c) => { const q = c.el.getBoundingClientRect(); return { c: c.c, t: c.t, src: c.src, at: c.at, font, x: q.left, y0: q.top + q.height / 2, sy, get y() { return this.y0 - (scrollY - this.sy) }, show(d) { if (d > 0) setTimeout(() => c.el.classList.add('on'), d * 1000); else c.el.classList.add('on') } } })
}
async function play(cmd, where = 'hero') {
  if (busy || !cmd.trim()) return
  busy = true
  await engineReady.catch(() => {}) // every reply comes from engine.wasm
  if (!make) { $('stat').textContent = 'The engine did not load. Reload the page to play.'; $('stat').style.opacity = 1; demoOn = false; busy = false; return }
  const r = S.play(cmd); last = r
  $('say').textContent = r.said
  const hero = where === 'hero', box = hero ? replyEl : $('r-say')
  const typedL = hero ? letters(typedEl) : []
  if (hero) { cmdEl.classList.add('busy'); typedEl.classList.add('gone') }
  replyEl.classList.remove('old'); $('stat').style.opacity = 0
  const reply = hero ? stage(box, r, 3) : stage(box, r, 2).map((L) => ({ ...L, src: null }))
  readout(r, !hero)
  let end = 0
  if (land) { const T = A.turn(land, r, { typed: typedL, reply, font: letterFont(typedEl), labelFont: `500 14px ${getComputedStyle(document.body).fontFamily}`, flyIn: hero ? .8 : .2, unknown: ', not a word Zork knows' }); end = (T.end - land.now()) * 1000 }
  else reply.forEach((L) => L.show(0))
  if (!hero) { lay(replyEl, r, 3).forEach((c) => c.el.classList.add('on')); typed(cmd); typedEl.classList.remove('gone') }
  await new Promise((res) => setTimeout(res, Math.max(0, end)))
  $('stat').textContent = r.traced ? `${nf.format(r.steps)} instructions. Every validator computes the same reply.` : 'Every validator computes the same reply.'
  $('stat').style.opacity = 1
  if (hero) { typedEl.classList.remove('gone'); cmdEl.classList.remove('busy') }
  busy = false; tries(); changed(); tree()
}
function readout(r, slow) {
  $('r-cmd').textContent = r.cmd
  $('r-words').textContent = r.words.map((w) => w[1] ? `${w[0]}, found at byte ${nf.format(w[1])}.` : `${w[0]}, not a word Zork knows.`).join(' ') || 'None'
  $('r-run').textContent = r.traced ? `${nf.format(r.steps)} instructions, ${nf.format(r.calls)} routine calls` : 'Not traced'
  const ms = S.ms / Math.max(1, S.moves.length)
  if (S.engine && S.moves.length) $('msLine').textContent = `here a move takes ${ms < .1 ? 'under 0.1' : 'about ' + ms.toFixed(1)} ms`
  if (!slow) { const box = $('r-say'); lay(box, r, 2).forEach((c) => c.el.classList.add('on')) }
}
function tries() {
  const box = $('tries'); box.textContent = ''
  if (!human && demoOn) return
  const moves = S.moves, onRoute = moves.every((m, i) => m === ROUTE[i])
  let list = onRoute && moves.length < ROUTE.length ? ROUTE.slice(moves.length, moves.length + 2) : []
  // off the opening route: the ways out that players have walked, from the chain's map
  const room = live.map && last ? live.map.find((m) => m.id === last.roomId) : null
  if (list.length < 2 && room) for (const e of room.exits.split(' ').filter(Boolean)) { const d = DIR[e.split(':')[0]]; if (d && list.length < 2 && !list.includes(d)) list.push(d) }
  if (!list.length) list = ['look', 'inventory']
  const lab = document.createElement('span'); lab.textContent = 'Try'; box.append(lab)
  for (const c of list) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = c
    b.addEventListener('click', () => { human = true; demoOn = false; clearTimeout(demoT); typed(c); play(c) })
    box.append(b)
  }
}
/* the demo types the opening route until you type */
let demoT = 0
async function demo() {
  if (!demoOn || human || busy) return
  if (curView !== 'hero' || document.hidden) { demoT = setTimeout(demo, 800); return }
  if (idx >= ROUTE.length) { idx = 0; S.reset() }
  const cmd = ROUTE[idx++]; replyEl.classList.add('old')
  for (let i = 1; i <= cmd.length; i++) { if (human) return; typed(cmd.slice(0, i)); await new Promise((r) => setTimeout(r, 58 + Math.random() * 30)) }
  await new Promise((r) => setTimeout(r, 260))
  if (human) return
  await play(cmd); demoT = setTimeout(demo, 3400)
}
inp.addEventListener('focus', () => { human = true; demoOn = false; clearTimeout(demoT); if (!busy) typed(inp.value); tries() })
inp.addEventListener('input', () => { if (!busy) { typed(inp.value); replyEl.classList.add('old') } })
inp.addEventListener('blur', () => { if (!inp.value) { human = false; typed('') } })
$('turnForm').addEventListener('submit', (e) => { e.preventDefault(); const v = inp.value.trim(); if (!v || busy) return; typed(v); inp.value = ''; play(v) })
$('turnForm2').addEventListener('submit', (e) => { e.preventDefault(); const f = $('in2'), v = f.value.trim(); if (!v || busy) return; human = true; demoOn = false; clearTimeout(demoT); f.value = ''; play(v, 'turn') })
$('replay').addEventListener('click', () => { if (!last || busy || !land) return; replay() })
function replay() {
  if (!last || !land) return
  const r = last; busy = true
  const reply = stage($('r-say'), r, 2).map((L) => ({ ...L, src: null })), T = A.turn(land, r, { reply, flyIn: .1, gap: .015 })
  setTimeout(() => busy = false, (T.end - land.now()) * 1000)
}

/* ---------------------------------------------------------- what the chain says */
const live = { shelf: null, zork: null, tree: null, map: null }
const roomName = (id) => live.map?.find((r) => r.id === id)?.name ?? ''
function readChain() {
  return keepTrying(async () => {
    const shelf = await chain.shelf(1, 50)
    live.shelf = shelf
    live.zork = shelf.find((s) => s.sha256 === ZORK_SHA) ?? null
    if (live.zork) zorkLinks(live.zork.id)
    showShelf(); showBest()
    if (!live.zork) return noZork()
    const [positions, rooms] = await Promise.all([chain.tree(live.zork.id), chain.map(live.zork.id)])
    live.tree = positions; live.map = rooms
    tree(); showMap(); showNotes(); showBest(); tries()
  }, (e, again) => {
    // Show the trouble wherever the chain has not answered yet.
    const what = e.offline ? `The ${net.name} node is not answering. Trying again.` : 'The contract said: ' + e.message
    for (const [id, done] of [['shelfLive', live.shelf], ['treeLive', live.tree], ['mapLive', live.map], ['chainCap', live.zork && live.tree]]) if (!done) offlineNote($(id), what, again)
    if (!live.tree) { tree(); $('treeCap').textContent = 'Dashed: examples of where play can branch, played by the engine in this page. They are not on chain.' }
  })
}
function noZork() {
  const t = `Zork I is not on the shelf of ${net.name}.`
  for (const id of ['treeLive', 'mapLive']) $(id).textContent = t
  $('chainCap').textContent = t; $('chainScore').textContent = ''; $('mapCount').textContent = 'no rooms'
}

/* ---------------------------------------------------------- keep: what changed, and the tree */
function changed() {
  if (!S.tr) return []
  const m = S.tr.m, end = Z1.dynamic[1]; let n = 0; const list = []
  for (let a = 64; a < end; a++) if (m[a] !== story[a]) { n++; list.push([a, 1, land ? land.now() : 0, 1]) }
  const k = S.moves.length
  $('changed').innerHTML = `Your game so far, ${k} ${k === 1 ? 'move' : 'moves'}, changed <b>${nf.format(n)} ${n === 1 ? 'byte' : 'bytes'}</b> of the story's memory. Those are what a kept position stores.`
  return list
}
/* Branches anybody could add from the beginning: played by the engine here, never kept. */
const EXAMPLE = [['a', 0, ['open mailbox', 'read leaflet']], ['b', 0, ['north', 'north', 'up', 'take egg']], ['c', 'a', ['south', 'east', 'open window', 'enter']], ['d', 'c', ['west', 'take lamp', 'move rug', 'open trap door', 'turn on lamp', 'down']], ['e', 'c', ['up']], ['f', 'd', ['south', 'east', 'take painting']], ['g', 'b', ['down', 'south', 'east']]]
let examples = null
function exampleNodes() {
  if (examples || !make) return examples
  const root = A.Session(story, make), r0 = root.start(), at = { 0: root.save() }
  examples = { start: r0.room, nodes: [] }
  for (const [id, p, moves] of EXAMPLE) {
    const s = A.Session(story, make); s.load(at[p]); let r = null
    for (const c of moves) r = s.play(c)
    at[id] = s.save()
    examples.nodes.push({ key: 'x' + id, parent: p ? 'x' + p : 'root', kind: 'ex', label: r.room, sub: `example, ${r.score} points`, tip: moves.join('; ') })
  }
  return examples
}
const LIVE_MAX = 14, EXAMPLES_BELOW = 6
function tree() {
  const svg = $('tree'), tip = $('treeTip'), W = Math.max(300, svg.parentNode.clientWidth)
  const ex = exampleNodes()
  const node = {}, kids = {}
  const add = (n) => { node[n.key] = n; (kids[n.parent] ||= []).push(n.key) }
  let total = 0
  if (live.tree?.length) {
    const all = live.tree, byId = new Map(all.map((p) => [p.id, p])), rootP = all.find((p) => !p.parent) ?? all[0]
    const keep = new Set([rootP.id])
    const up = (id) => { for (let p = byId.get(id); p && !keep.has(p.id); p = byId.get(p.parent)) keep.add(p.id) }
    if (live.zork?.best) up(live.zork.best)
    for (const p of [...all].sort((a, b) => b.id - a.id)) { if (keep.size >= LIVE_MAX) break; up(p.id) }
    total = all.length
    for (const p of all) {
      if (!keep.has(p.id)) continue
      const isRoot = p.id === rootP.id, room = roomName(p.room)
      add({
        key: isRoot ? 'root' : 'p' + p.id, parent: isRoot ? null : p.parent < p.id ? 'p' + p.parent : 'root', kind: 'live', id: p.id, best: p.id === live.zork?.best && !isRoot,
        label: `#${p.id}${room ? ' ' + room : ''}`, sub: isRoot ? 'the beginning' : `${p.score} points, move ${p.turns}${p.name ? ', ' + p.name : ''}`, short: isRoot ? '' : `${p.score} points`,
        head: isRoot ? `#${p.id}, the beginning of Zork I` : `#${p.id}, played on from #${p.parent}${p.name ? ', signed ' + p.name : ''}`,
        tip: isRoot ? 'Before the first move' : briefMoves(p.moves),
      })
    }
    for (const k in node) if (k !== 'root' && !node[node[k].parent]) { node[k].parent = 'root'; (kids.root ||= []).push(k) }
  } else add({ key: 'root', parent: null, kind: 'ex', label: ex?.start || 'West of House', sub: 'the beginning', head: 'The beginning', tip: 'Before the first move' })
  const showExamples = ex && (!live.tree || live.tree.length < EXAMPLES_BELOW)
  if (showExamples) for (const n of ex.nodes) add({ ...n, head: 'An example, not on chain' })
  if (S.moves.length) add({ key: 'you', parent: 'root', kind: 'you', label: 'Your game, not kept', sub: last?.room || '', head: 'Your game above, not kept', tip: briefMoves(S.moves.join(';')) })
  // tidy tree: leaves in order, each parent between its first and last child
  let y = 0; const depth = {}
  ;(function place(k, d) { depth[k] = d; const ks = kids[k] || []; if (!ks.length) { node[k].y = y++; return } ks.forEach((c) => place(c, d + 1)); node[k].y = (node[ks[0]].y + node[ks.at(-1)].y) / 2 })('root', 0)
  const keys = Object.keys(node), maxD = Math.max(1, ...Object.keys(depth).map((k) => depth[k])), narrow = W < 560
  const order = []; (function walk(k) { order.push(k); (kids[k] || []).forEach(walk) })('root')
  const dx = (W - 170) / maxD, rowH = 62
  svg.setAttribute('viewBox', narrow ? `-10 -18 ${W} ${order.length * 50 + 20}` : `-10 -18 ${W} ${y * rowH + 40}`)
  svg.textContent = ''
  const ns = 'http://www.w3.org/2000/svg', el = (t, a, p = svg) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); p.append(e); return e }
  const P = (k) => narrow ? [depth[k] * 22, order.indexOf(k) * 50] : [depth[k] * dx, node[k].y * rowH]
  for (const k of order) {
    const n = node[k]; if (!n.parent) continue
    const [x1, y1] = P(n.parent), [x2, y2] = P(k)
    el('path', { class: 'e' + (n.kind === 'ex' ? ' ex' : n.kind === 'you' ? ' you' : ''), d: narrow ? `M${x1} ${y1} V${y2} H${x2}` : `M${x1} ${y1} C${x1 + dx * .55} ${y1} ${x2 - dx * .55} ${y2} ${x2} ${y2}` })
  }
  for (const k of order) {
    const n = node[k], [x, yy] = P(k), linked = n.kind === 'live'
    const g = el(linked ? 'a' : 'g', { class: `n ${n.kind}${n.best ? ' best' : ''}`, transform: `translate(${x} ${yy})` })
    if (n.kind === 'you') g.setAttribute('tabindex', '0')
    if (linked) { g.setAttribute('href', here('/play.html', { at: n.id })); g.setAttribute('aria-label', `${n.label}, ${n.sub}. Carry on from it`) }
    else g.setAttribute('aria-label', `${n.label}, ${n.sub}`)
    el('circle', { r: k === 'you' ? 6 : 5 }, g)
    // a label stops short of the next node on its row
    const room = narrow ? W - x - 24 : order.some((o) => depth[o] === depth[k] + 1 && (node[o].y - node[k].y) * rowH > -8 && (node[o].y - node[k].y) * rowH < 50) ? dx - 18 : W - x - 14
    const big = innerWidth >= 1900
    el('text', narrow ? { x: 14, y: -1 } : { x: -4, y: 22 }, g).textContent = fit(n.label, room, big ? 15 : 13.5, 500)
    el('text', narrow ? { x: 14, y: 15, class: 'm' } : { x: -4, y: 38, class: 'm' }, g).textContent = fit(n.short && textWidth(n.sub, big ? 14 : 12.5) > room ? n.short : n.sub, room, big ? 14 : 12.5)
    const show = () => {
      const b = g.getBoundingClientRect(), f = svg.parentNode.getBoundingClientRect()
      tip.textContent = ''; const h = document.createElement('b'); h.textContent = n.head; const s = document.createElement('span'); s.textContent = n.tip
      tip.append(h, s)
      if (linked) { const c = document.createElement('span'); c.textContent = 'Open it to carry on from here.'; tip.append(c) }
      tip.style.opacity = 1; tip.style.left = clamp(b.left - f.left + 16, 0, f.width - 320) + 'px'; tip.style.top = (b.top - f.top + 26) + 'px'
    }
    g.addEventListener('pointerenter', show); g.addEventListener('focus', show)
    g.addEventListener('pointerleave', () => tip.style.opacity = 0); g.addEventListener('blur', () => tip.style.opacity = 0)
  }
  if (live.tree) {
    const shown = order.filter((k) => node[k].kind === 'live').length
    const cap = $('treeLive'); cap.textContent = ''
    const dot = document.createElement('span'); dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true')
    const t = document.createElement('span'); t.textContent = `Live from ${net.name}: Zork I's tree, ${plural(total, 'position')}${shown < total ? `, ${shown} shown` : ''}.`
    const a = document.createElement('a'); a.className = 'u ext'; a.href = page('s/' + live.zork.id); a.rel = 'noopener'; a.textContent = 'Open it in gnoweb'
    cap.append(dot, t, a)
    $('treeCap').textContent = showExamples
      ? 'Solid: positions kept on chain; open one to carry on from it. Dashed: examples of where play can branch, played by the engine in this page and not on chain.' + (S.moves.length ? ' Green: your game above, not kept.' : '')
      : 'Open a position to carry on from it.' + (S.moves.length ? ' Green: your game above, not kept.' : '')
  }
}
/** text cut to fit a width, with an ellipsis */
function fit(s, w, size, weight = 400) {
  if (textWidth(s, size, weight) <= w) return s
  let t = s
  while (t.length > 2 && textWidth(t + '\u2026', size, weight) > w) t = t.slice(0, -1)
  return t.trimEnd() + '\u2026'
}
const briefMoves = (s) => { const l = s.split(';').filter(Boolean); return l.length > 8 ? l.slice(0, 7).join('; ') + `; and ${l.length - 7} more` : l.join('; ') || 'No moves' }

/* ---------------------------------------------------------- the map, from the chain */
let mapShown = false, mapAnim = 0
function showMap() {
  const rooms = live.map
  $('mapCount').textContent = plural(rooms.length, 'room')
  const cap = $('mapLive'); cap.textContent = ''
  const dot = document.createElement('span'); dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true')
  const t = document.createElement('span'); t.textContent = `Live from ${net.name}: ${plural(rooms.length, 'room')}, laid out by the contract.`
  const a = document.createElement('a'); a.className = 'u ext'; a.href = page('s/' + live.zork.id); a.rel = 'noopener'; a.textContent = 'The same map in gnoweb'
  cap.append(dot, t, a)
  $('mapSvg').setAttribute('aria-label', `Map of the ${plural(rooms.length, 'room')} of Zork I found so far, read from the chain`)
  drawMap(mapShown || quiet() ? 1 : 0)
}
/* BFS from the first room, so the map grows outwards as it appears */
function reveal(rooms) {
  const by = new Map(rooms.map((r) => [r.id, r])), order = [], seen = new Set()
  const q = rooms.length ? [rooms[0].id] : []
  for (const id of q) seen.add(id)
  while (q.length) { const id = q.shift(); order.push(id); for (const e of by.get(id).exits.split(' ').filter(Boolean)) { const to = +e.split(':')[1]; if (by.has(to) && !seen.has(to)) { seen.add(to); q.push(to) } } }
  for (const r of rooms) if (!seen.has(r.id)) order.push(r.id)
  return order
}
function textWidth(s, size, weight = 400) { measure ||= document.createElement('canvas').getContext('2d'); measure.font = `${weight} ${size}px ${getComputedStyle(document.body).fontFamily}`; return measure.measureText(s).width }
function drawMap(u) {
  const rooms = live.map, svg = $('mapSvg'), ns = 'http://www.w3.org/2000/svg'
  if (!rooms?.length) return
  const by = new Map(rooms.map((r) => [r.id, r])), order = reveal(rooms), nShow = Math.max(1, Math.round(order.length * u)), shown = new Set(order.slice(0, nShow))
  const xs = rooms.map((r) => r.x), ys = rooms.map((r) => r.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const fw = svg.parentNode.clientWidth || 600, fh = Math.min(innerHeight * .72, 820)
  const sc = Math.min(fw / (x1 - x0 + 3.2), fh / (y1 - y0 + 1.6), 96)
  const vx = (x0 - 1.6) * sc, vy = (y0 - .8) * sc, vw = (x1 - x0 + 3.2) * sc, vh = (y1 - y0 + 1.6) * sc
  svg.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`); svg.style.width = vw + 'px'; svg.textContent = ''
  const el = (t, a) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); svg.append(e); return e }
  const X = (r) => r.x * sc, Y = (r) => r.y * sc
  const done = new Set()
  for (const r of rooms) for (const e of r.exits.split(' ').filter(Boolean)) {
    const b = by.get(+e.split(':')[1]); if (!b || b === r || !shown.has(r.id) || !shown.has(b.id)) continue
    const k = [r.id, b.id].sort().join(); if (done.has(k)) continue; done.add(k)
    el('line', { class: 'e', x1: X(r), y1: Y(r), x2: X(b), y2: Y(b) })
  }
  const bestRoom = live.tree?.find((p) => p.id === live.zork?.best)?.room
  const start = rooms[0].id, tip = $('mapTip'), size = fw > 900 && innerWidth >= 1900 ? 14 : 12.5
  /* labels where they fit: first the start, the best position and rooms with notes, then by how connected a room is */
  const boxes = rooms.filter((r) => shown.has(r.id)).map((r) => [X(r) - 6, Y(r) - 6, X(r) + 6, Y(r) + 6])
  const hits = (b) => boxes.filter((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]).length
  const degree = (r) => r.exits.split(' ').filter(Boolean).length + rooms.filter((q) => q.exits.includes(':' + r.id)).length
  const rank = (r) => (r.id === start ? 1000 : 0) + (r.id === bestRoom ? 900 : 0) + r.notes.length * 50 + degree(r)
  const labelled = []
  for (const r of [...rooms].filter((r) => shown.has(r.id)).sort((a, b) => rank(b) - rank(a))) {
    const w = textWidth(r.name, size) + 4, h = size + 4, x = X(r), y = Y(r)
    const spots = [[x + 9, y - h / 2, 'start'], [x - 9 - w, y - h / 2, 'end'], [x - w / 2, y - 10 - h, 'middle'], [x - w / 2, y + 8, 'middle'],
      [x + 6, y - 7 - h, 'start'], [x + 6, y + 5, 'start'], [x - 6 - w, y - 7 - h, 'end'], [x - 6 - w, y + 5, 'end']]
    // the start and the best position always get a name, in the spot that covers least
    const must = r.id === start || r.id === bestRoom
    let pick = null, least = Infinity
    for (const [lx, ly, anchor] of spots) {
      const b = [lx - 2, ly, lx + w + 2, ly + h]
      if (b[0] < vx || b[2] > vx + vw || b[1] < vy || b[3] > vy + vh) continue
      const n = hits(b)
      if (n === 0) { pick = [b, lx, ly, anchor]; break }
      if (must && n < least) { least = n; pick = [b, lx, ly, anchor] }
    }
    if (!pick) continue
    const [bx, lx, ly, anchor] = pick
    boxes.push(bx); labelled.push({ r, x: anchor === 'start' ? lx : anchor === 'end' ? lx + w : lx + w / 2, y: ly + h / 2 + size * .36, anchor })
  }
  for (const id of order) if (shown.has(id)) {
    const r = by.get(id)
    const cls = r.id === bestRoom ? 'best' : r.notes.length ? 'noted' : r.id === start ? 'start' : ''
    const c = el('circle', { r: r.id === bestRoom ? 5.5 : 4.4, cx: X(r), cy: Y(r), class: cls })
    c.addEventListener('pointerenter', () => {
      const b = c.getBoundingClientRect(), f = svg.parentNode.getBoundingClientRect()
      tip.textContent = ''; const h = document.createElement('b'); h.textContent = r.name
      const s = document.createElement('span'); s.textContent = `First found by ${r.signed || short(r.by)}.` + (r.notes.length ? ` ${plural(r.notes.length, 'note')}.` : '') + (r.id === bestRoom ? ` The best position, #${live.zork.best}, is here.` : '')
      tip.append(h, s); tip.style.opacity = 1; tip.style.left = clamp(b.left - f.left + 12, 0, f.width - 320) + 'px'; tip.style.top = (b.top - f.top - 64) + 'px'
    })
    c.addEventListener('pointerleave', () => tip.style.opacity = 0)
  }
  for (const L of labelled) { const t = el('text', { x: L.x, y: L.y, 'text-anchor': L.anchor, class: L.r.id === bestRoom ? 'best' : '', style: `font-size:${size}px` }); t.textContent = L.r.name }
}
function animateMap() {
  if (!live.map || mapShown) return
  mapShown = true
  if (quiet()) return drawMap(1)
  cancelAnimationFrame(mapAnim); const t0 = performance.now()
  const step = (t) => { const u = clamp((t - t0) / 2600); drawMap(smooth(u)); if (u < 1) mapAnim = requestAnimationFrame(step) }
  mapAnim = requestAnimationFrame(step)
}

/* ---------------------------------------------------------- notes */
const EXAMPLES = ['hello sailor', 'say ulysses to the cyclops', 'the grue is in the dark', 'wave the sceptre at the rainbow']
function showNotes() {
  const ul = $('wall'), head = $('wallHead'), all = []
  for (const r of live.map ?? []) for (const n of r.notes) all.push({ ...n, room: r.name })
  all.sort((a, b) => b.id - a.id)
  if (!live.map || !all.length) {
    head.textContent = live.map ? `No notes in Zork I on ${net.name} yet. Examples, checked by the engine just now:` : 'Examples, checked by the engine just now'
    ul.textContent = ''
    for (const n of EXAMPLES) if (n.split(' ').every((w) => S.knows(w))) { const li = document.createElement('li'); li.textContent = n; ul.append(li) }
    return
  }
  head.textContent = ''
  const dot = document.createElement('span'); dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true')
  head.append(dot, `Notes left in Zork I on ${net.name}, read just now`)
  ul.textContent = ''
  for (const n of all.slice(0, 4)) {
    const li = document.createElement('li'); li.textContent = n.text
    const s = document.createElement('small'); s.textContent = `In ${n.room}, ${n.name ? 'signed ' + n.name : 'by ' + short(n.by)}, note #${n.id}`
    li.append(s); ul.append(li)
  }
}
const noteIn = $('note')
function check() {
  const text = noteIn.value.toLowerCase(), words = text.split(/\s+/).filter(Boolean), box = $('words'), v = $('verdict'); box.textContent = ''
  let bad = null, why = ''; const list = []
  for (const w of words) {
    const plain = /^[a-z0-9'-]+$/.test(w), short12 = w.length <= 12, ok = plain && short12 && S.knows(w), s = document.createElement('span')
    s.textContent = w; s.className = ok ? 'ok' : 'no'; box.append(s)
    if (!ok && !bad) { bad = w; why = !plain ? `"${w}" has letters a note cannot use: only a to z, 0 to 9, ' and -.` : !short12 ? `"${w}" is longer than twelve letters.` : `the story does not know the word "${w}".` }
    if (ok && land && S.tr) { const e = S.tr.entry(w); if (e[0]) list.push([e[0], 7, land.now(), 1]) }
  }
  if (list.length && land) land.light(list)
  const long = words.join(' ').length > 80
  if (!words.length) { v.className = 'verdict'; v.textContent = 'Each word lights up where it sits in Zork\'s dictionary.' }
  else if (bad) { v.className = 'verdict no'; v.textContent = `The contract would refuse it: ${why}` }
  else if (long) { v.className = 'verdict no'; v.textContent = 'The contract would refuse it: a note is at most 80 letters.' }
  else { v.className = 'verdict'; v.textContent = 'Every word is in Zork\'s dictionary. You could leave this note in any room where you have kept a position with a wallet.' }
}
noteIn.addEventListener('input', check)
$('noteForm').addEventListener('submit', (e) => { e.preventDefault(); check() })

/* ---------------------------------------------------------- proof */
let walk = null
$('runWalk').addEventListener('click', async () => {
  const btn = $('runWalk'), out = $('runOut'); btn.disabled = true
  try {
    walk ||= (await (await fetch('/stories/zork1.walk')).text()).trim().split('\n')
    await engineReady
  } catch (e) { out.textContent = 'The engine did not load: ' + e.message; btn.disabled = false; return }
  const s = A.Session(story, make); s.start()
  if (land) land.clearLights()
  let i = 0, r = null
  $('bigCap').textContent = 'Playing in your browser now'
  await new Promise((done) => {
    const step = () => {
      const n = quiet() || !land ? walk.length : Math.max(1, Math.ceil(walk.length / 210))
      for (let k = 0; k < n && i < walk.length; k++, i++) {
        r = s.play(walk[i])
        if (land && r.n) { const T = land.now(), list = []; for (let j = 0; j < r.n; j++) list.push([r.a[j], r.len[j], T, .35]); land.light(list) }
      }
      $('bigScore').innerHTML = `${r.score}<small>of 350</small>`
      out.textContent = ''; const b = document.createElement('b'); b.textContent = `Move ${i} of ${walk.length}: ${walk[i - 1]}`; out.append(b, `\n${r.room}`)
      if (i < walk.length) requestAnimationFrame(step); else done()
    }
    step()
  })
  const tail = r.said.split('\n').filter((l) => /Your score is|rank of/.test(l)).join(' ')
  out.textContent = ''; const b = document.createElement('b'); b.textContent = `${r.score} of 350 points in ${walk.length} commands.`
  const q = document.createElement('q'); q.textContent = tail
  out.append(b, ` The engine took ${nf.format(Math.round(s.ms))} ms in your browser, on the code the contract runs.\n`, q)
  $('bigCap').textContent = `${walk.length} commands, played by the engine in your browser just now.`
  btn.disabled = false; btn.textContent = 'Play them again'
})
$('runPraxix').addEventListener('click', async () => {
  const btn = $('runPraxix'), out = $('runOut'); btn.disabled = true; out.textContent = 'Loading Praxix'
  try {
    const entry = live.shelf?.find((s) => s.sha256 === PRAXIX_SHA)
    const bytes = entry ? await chain.file(entry) : new Uint8Array(await (await fetch(`/stories/${PRAXIX_SHA}.z`)).arrayBuffer())
    await engineReady
    if (land) land.story(bytes)
    const a = performance.now(), m = make(bytes); m.run(); const r = m.line('all'), ms = performance.now() - a
    const lines = r.said.replace(/\s*>\s*$/, '').trim().split('\n').filter((l) => l.trim()), lastLine = lines.at(-1)
    out.textContent = ''; const b = document.createElement('b'); b.textContent = lastLine
    out.append(b, `\nPraxix ran every test in ${nf.format(Math.round(ms))} ms in your browser, on the engine the contract runs.`)
    if (entry) { const l = document.createElement('a'); l.className = 'u'; l.href = here('/play.html', { story: entry.id }); l.textContent = 'Type it yourself'; out.append(' ', l) }
    setTimeout(() => land && curView !== 'shelf' && land.story(story), 6000)
  } catch (e) { out.textContent = 'Praxix did not load: ' + e.message }
  btn.disabled = false
})
function showBest() {
  const z = live.zork, cap = $('chainCap'), sc = $('chainScore')
  if (!z) return
  const best = live.tree?.find((p) => p.id === z.best)
  sc.innerHTML = ''; sc.append(String(z.bestScore)); const sm = document.createElement('small'); sm.textContent = `of ${z.max}`; sc.append(sm)
  cap.textContent = ''
  const finished = z.finished > 0 && z.bestScore >= z.max
  cap.append(`${finished ? 'Finished on ' + net.name : 'Best on ' + net.name + ' so far'}: position #${z.best}${best ? `, move ${best.turns}` : ''}${best?.name ? `, signed ${best.name}` : ''}. `)
  const a = document.createElement('a'); a.className = 'u'; a.href = here('/play.html', { at: z.best }); a.textContent = 'Carry on from it'
  const g = document.createElement('a'); g.className = 'u ext'; g.href = page('p/' + z.best); g.rel = 'noopener'; g.textContent = 'gnoweb'
  cap.append(a, ' or open it in ', g)
}

/* ---------------------------------------------------------- shelf */
function showShelf() {
  const ul = $('shelf'), list = live.shelf
  ul.textContent = ''; ul.removeAttribute('aria-busy')
  $('shelfCount').textContent = `${word(list.length)} ${list.length === 1 ? 'story' : 'stories'}`
  const cap = $('shelfLive'); cap.textContent = ''
  const dot = document.createElement('span'); dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true')
  const a = document.createElement('a'); a.className = 'u ext'; a.href = page(''); a.rel = 'noopener'; a.textContent = 'The shelf in gnoweb'
  cap.append(dot, `Live from ${net.name}. `, a)
  for (const st of list) {
    const li = document.createElement('li'), link = document.createElement('a')
    link.href = here('/play.html', { story: st.id })
    const h = document.createElement('h3'); h.textContent = st.title
    const by = document.createElement('span'); by.className = 'by'; by.textContent = `${st.author}. ${nf.format(st.size)} bytes. ${st.licence}.`
    const p = document.createElement('p'); p.className = 'blurb'; p.textContent = st.blurb
    const nums = document.createElement('p'); nums.className = 'nums'
    const fact = (n, rest) => { const s = document.createElement('span'); const b = document.createElement('b'); b.textContent = n; s.append(b, ' ' + rest); nums.append(s) }
    fact(nf.format(st.positions), st.positions === 1 ? 'position' : 'positions')
    if (st.rooms) fact(nf.format(st.rooms), st.rooms === 1 ? 'room on the map' : 'rooms on the map')
    if (st.max) { if (st.bestScore) fact(`${st.bestScore} of ${st.max}`, 'at best'); fact(st.finished ? (st.finished === 1 ? 'Finished once' : `Finished ${st.finished} times`) : 'Not finished yet', '') }
    const sr = document.createElement('span'); sr.className = 'sr'; sr.textContent = 'Play it'
    link.append(h, by, p, nums, sr); li.append(link); ul.append(li)
    let bytes = null
    const go = async () => {
      if (!land) return
      for (const x of ul.querySelectorAll('a')) x.classList.toggle('on', x === link)
      try { bytes ||= await chain.file(st); if (link.classList.contains('on') && land) land.story(bytes) } catch { /* the land stays as it is */ }
    }
    link.addEventListener('pointerenter', go); link.addEventListener('focus', go)
  }
  const back = () => { if (land) { land.story(story); for (const x of ul.querySelectorAll('a')) x.classList.remove('on') } }
  ul.onpointerleave = back
  ul.onfocusout = (e) => { if (!ul.contains(e.relatedTarget)) back() }
}

/* ---------------------------------------------------------- sections come into view */
const seen = {}
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) {
    const v = e.target.dataset.view; if (v === 'hero') continue
    if (v === 'turn' && last && !busy) replay()
    if (v === 'keep') { tree(); if (land) land.light(changed()) }
    if (v === 'map') animateMap()
    if (v === 'notes' && !seen.notes) showNotes()
    if (v === 'proof' && !seen.proof) $('runWalk').click()
    seen[v] = 1
  }
}, { threshold: .35 })
sections.forEach((s) => io.observe(s))

/* ---------------------------------------------------------- run */
readChain()
engineReady.then(() => { tree(); if (!live.map) showNotes() }).catch(() => {})
showNotes(); changed()
if (land) {
  addEventListener('pointermove', (e) => { if (land) land.pointer = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1] }, { passive: true })
  let rz = 0
  addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (land) { land.resize(); views(); scrolled(); placeHush() } tree(); if (live.map) drawMap(mapShown ? 1 : 0) }) })
  document.addEventListener('visibilitychange', () => { if (land) document.hidden ? land.stop() : land.start() })
  A.motion.addEventListener?.('change', () => { if (!land) return; if (!quiet()) land.start(); land.once() })
  await document.fonts.ready
  if (land) { land.resize(); views(); scrolled(); placeHush(); land.start(); land.once() }
} else {
  html.classList.add('no-gl')
  addEventListener('resize', () => { tree(); if (live.map) drawMap(mapShown ? 1 : 0) })
  await document.fonts.ready
}
typed('')
if (quiet()) {
  await engineReady.catch(() => {})
  if (make) {
    const r = S.play('open mailbox'); last = r; idx = 1; typed('open mailbox')
    lay(replyEl, r, 3).forEach((c) => c.el.classList.add('on')); readout(r)
    $('stat').textContent = `${nf.format(r.steps)} instructions. Every validator computes the same reply.`
    if (land) { A.turn(land, r, {}); land.once() }
    tries(); changed()
  } else $('stat').textContent = 'The engine did not load. Reload the page to play.'
} else { replyEl.textContent = ''; $('stat').style.opacity = 0; demoT = setTimeout(demo, 900) }
window.__ready = true

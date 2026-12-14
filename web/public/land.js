/* Allalike: the story file drawn as a land at night, and the machine that lights it.
   Shared by index.html and play.html.

   Every word a page shows comes from engine.wasm, the contract's own code, or
   from the chain. The small tracer below plays alongside the engine only to
   say which bytes each command used, which the engine does not report. */

/* ---------------------------------------------------------------- helpers */
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const smooth = t => (t = clamp(t), t * t * (3 - 2 * t)), easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
const easeInOut = t => (t = clamp(t), t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const nf = new Intl.NumberFormat('en-US');
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => motion.matches;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------------------------------------------------------------- tracer
   A small Z-machine, version 3 only. It plays exactly what engine.wasm plays
   (checked over the whole 235-command game) and writes down which bytes of the
   file each command touches: T.a address, T.k kind (0 runs, 1 prints from,
   2 looks a word up, 3 changes). T.src and T.at give, for every printed
   letter, the address it was decoded from and the event that printed it. */
function Trace(story, from) {
  const m = from ? from.m.slice() : story.slice();
  if (!from) { m[1] = m[1] & 0x8f | 0x20; m[17] &= 0x43; m[50] = m[51] = 1; }
  const W = a => m[a] << 8 | m[a + 1], P = (a, v) => { m[a] = v >> 8; m[a + 1] = v; };
  const S = v => v & 0x8000 ? v - 65536 : v;
  const OBJ = W(10) + 53, GLOB = W(12), DICT = W(8), ABBR = W(24), DEF = W(10);
  const AL = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ \n0123456789.,!?_#\'"/\\-:()';
  let st = from ? from.st.slice() : [], fr = from ? from.fr.map(f => ({ ...f, l: f.l.slice() })) : [{ r: 0, s: -1, l: [], b: 0 }];
  let pc = from ? from.pc : W(6), rnd = from ? from.rng : 1, rd = from ? from.rd.slice() : [0, 0], steps = 0, s3 = [];
  const T = { a: [], k: [], out: '', src: [], at: [], steps: 0, calls: 0, words: [] };
  const ev = (a, k) => { T.a.push(a); T.k.push(k); };
  const put = (s, a) => {
    if (s3.length) { const t = s3[s3.length - 1]; for (const c of s) { const n = W(t); m[t + 2 + n] = c === '\n' ? 13 : c.charCodeAt(0); P(t, n + 1); } return; }
    for (const c of s) { T.out += c; T.src.push(a); T.at.push(T.a.length - 1); }
  };
  const get = v => v === 0 ? st.pop() : v < 16 ? fr[fr.length - 1].l[v - 1] : W(GLOB + (v - 16) * 2);
  const set = (v, x) => { x &= 65535; if (v === 0) st.push(x); else if (v < 16) fr[fr.length - 1].l[v - 1] = x; else P(GLOB + (v - 16) * 2, x); };
  const peek = v => v ? get(v) : st[st.length - 1], poke = (v, x) => { if (!v) st.pop(); set(v, x); };
  function text(a, quiet, sink) {
    let sh = 0, ab = 0, esc = 0, hi = 0, w;
    do {
      w = W(a); if (!quiet) ev(a, 1);
      for (const c of [w >> 10 & 31, w >> 5 & 31, w & 31]) {
        if (esc === 2) { hi = c; esc = 1; continue; }
        if (esc === 1) { (sink || put)(String.fromCharCode(hi << 5 | c), a); esc = 0; continue; }
        if (ab) { text(W(ABBR + ((ab - 1) * 32 + c) * 2) * 2, quiet, sink); ab = 0; continue; }
        if (c === 0) { (sink || put)(' ', a); sh = 0; }
        else if (c < 4) ab = c;
        else if (c < 6) sh = c - 3;
        else { if (sh === 2 && c === 6) esc = 2; else (sink || put)(AL[sh * 26 + c - 6], a); sh = 0; }
      }
      a += 2;
    } while (!(w & 0x8000));
    return a;
  }
  const str = a => { let s = ''; text(a, 1, c => s += c); return s; };
  const rel = (o, i) => o ? m[OBJ + o * 9 + 4 + i] : 0, setRel = (o, i, v) => { m[OBJ + o * 9 + 4 + i] = v; ev(OBJ + o * 9 + 4 + i, 3); };
  const remove = o => {
    const p = rel(o, 0); if (!p) return; const nx = rel(o, 1); let c = rel(p, 2);
    if (c === o) setRel(p, 2, nx); while (c && c !== o) { const s = rel(c, 1); if (s === o) setRel(c, 1, nx); c = s; }
    setRel(o, 0, 0); setRel(o, 1, 0);
  };
  const props = o => { const a = W(OBJ + o * 9 + 7); return a + 1 + m[a] * 2; };
  const prop = (o, n) => { let a = props(o); while (m[a]) { const h = m[a]; if ((h & 31) === n) return a + 1; if ((h & 31) < n) return 0; a += (h >> 5) + 2; } return 0; };
  const ret = v => { const f = fr.pop(); st.length = f.b; pc = f.r; if (f.s >= 0) set(f.s, v); };
  const branch = c => {
    const b = m[pc++]; let o = b & 63; if (!(b & 64)) { o = o << 8 | m[pc++]; if (o & 0x2000) o -= 0x4000; }
    if (!!c === !!(b & 128)) { if (o === 0 || o === 1) ret(o); else pc += o - 2; }
  };
  const keep = v => set(m[pc++], v);
  function lookup(word) {
    const z = []; for (const ch of word) { if (z.length >= 6) break; const p = AL.indexOf(ch); if (p < 0) { z.push(5, 6, ch.charCodeAt(0) >> 5, ch.charCodeAt(0) & 31); continue; } if (p > 25) z.push(3 + (p / 26 | 0)); z.push(p % 26 + 6); }
    while (z.length < 6) z.push(5);
    const hi = z[0] << 10 | z[1] << 5 | z[2], lo = 0x8000 | z[3] << 10 | z[4] << 5 | z[5], key = hi * 65536 + lo;
    let d = DICT + 1 + m[DICT], size = m[d], l = 0, r = W(d + 1), last = 0; d += 3;
    while (l < r) { const mid = l + r >> 1, a = d + mid * size, e = W(a) * 65536 + W(a + 2); ev(a, 2); last = a; if (e === key) return [a, a]; if (e < key) l = mid + 1; else r = mid; }
    return [0, last];
  }
  function run() {
    for (;;) {
      if (++steps > 4e5) return 0;
      const at = pc; ev(at, 0);
      let op = m[pc++], a = 0, b = 0, c = 0, d = 0, n = 0, v;
      const arg = t => t === 0 ? (pc += 2, W(pc - 2)) : t === 1 ? m[pc++] : get(m[pc++]);
      if (op < 0x80) { a = arg(op & 64 ? 2 : 1); b = arg(op & 32 ? 2 : 1); n = 2; op &= 31; }
      else if (op < 0xc0) { if ((op & 0x30) !== 0x30) { a = arg(op >> 4 & 3); n = 1; op = 64 + (op & 15); } else op = 96 + (op & 15); }
      else { const t = m[pc++], q = []; for (let i = 6; i >= 0; i -= 2) { const k = t >> i & 3; if (k === 3) break; q.push(arg(k)); } n = q.length; [a, b = 0, c = 0, d = 0] = q; a = a || 0; op = op < 0xe0 ? op & 31 : 128 + (op & 31); }
      switch (op) {
        case 1: branch(a === b || n > 2 && a === c || n > 3 && a === d); break;
        case 2: branch(S(a) < S(b)); break;
        case 3: branch(S(a) > S(b)); break;
        case 4: v = peek(a) - 1 & 65535; poke(a, v); branch(S(v) < S(b)); break;
        case 5: v = peek(a) + 1 & 65535; poke(a, v); branch(S(v) > S(b)); break;
        case 6: branch(rel(a, 0) === b); break;
        case 7: branch((a & b) === b); break;
        case 8: keep(a | b); break;
        case 9: keep(a & b); break;
        case 10: branch(m[OBJ + a * 9 + (b >> 3)] & 128 >> (b & 7)); break;
        case 11: v = OBJ + a * 9 + (b >> 3); m[v] |= 128 >> (b & 7); ev(v, 3); break;
        case 12: v = OBJ + a * 9 + (b >> 3); m[v] &= ~(128 >> (b & 7)); ev(v, 3); break;
        case 13: poke(a, b); break;
        case 14: remove(a); setRel(a, 1, rel(b, 2)); setRel(b, 2, a); setRel(a, 0, b); break;
        case 15: keep(W(a + 2 * b & 65535)); break;
        case 16: keep(m[a + b & 65535]); break;
        case 17: v = prop(a, b); keep(v ? (m[v - 1] >> 5) === 0 ? m[v] : W(v) : W(DEF + (b - 1) * 2)); break;
        case 18: keep(prop(a, b)); break;
        case 19: v = b ? prop(a, b) : 0; keep(m[b ? v + (m[v - 1] >> 5) + 1 : props(a)] & 31); break;
        case 20: keep(a + b); break;
        case 21: keep(a - b); break;
        case 22: keep(Math.imul(S(a), S(b))); break;
        case 23: keep(S(a) / S(b) | 0); break;
        case 24: keep(S(a) % S(b)); break;
        case 64: branch(a === 0); break;
        case 65: v = rel(a, 1); keep(v); branch(v); break;
        case 66: v = rel(a, 2); keep(v); branch(v); break;
        case 67: keep(rel(a, 0)); break;
        case 68: keep(a ? (m[a - 1] >> 5) + 1 : 0); break;
        case 69: poke(a, peek(a) + 1); break;
        case 70: poke(a, peek(a) - 1); break;
        case 71: text(a); break;
        case 73: remove(a); break;
        case 74: text(W(OBJ + a * 9 + 7) + 1); break;
        case 75: ret(a); break;
        case 76: pc += S(a) - 2; break;
        case 77: text(a * 2); break;
        case 78: keep(peek(a)); break;
        case 79: keep(~a); break;
        case 96: ret(1); break;
        case 97: ret(0); break;
        case 98: pc = text(pc); break;
        case 99: text(pc); put('\n', at); ret(1); break;
        case 100: break;
        case 101: case 102: branch(0); break;
        case 104: ret(st.pop()); break;
        case 105: st.pop(); break;
        case 103: case 106: return 0;
        case 107: put('\n', at); break;
        case 108: break;
        case 109: branch(1); break;
        case 128: {
          if (!a) { keep(0); break; }
          T.calls++;
          const s = m[pc++]; let q = a * 2; const l = [], nl = m[q++]; for (let i = 0; i < nl; i++, q += 2) l.push(W(q));
          if (n > 1 && nl > 0) l[0] = b; if (n > 2 && nl > 1) l[1] = c; if (n > 3 && nl > 2) l[2] = d;
          fr.push({ r: pc, s, l, b: st.length }); pc = q; break;
        }
        case 129: P(a + 2 * b & 65535, c); break;
        case 130: m[a + b & 65535] = c; break;
        case 131: v = prop(a, b); if (v) { if (m[v - 1] >> 5) P(v, c); else m[v] = c; ev(v, 3); } break;
        case 132: rd = [a, b]; T.steps = steps; return 1;
        case 133: put(a === 13 ? '\n' : String.fromCharCode(a), at); break;
        case 134: put(String(S(a)), at); break;
        case 135: if (S(a) <= 0) { rnd = 1; keep(0); } else { rnd = Math.imul(rnd, 0x015a4e35) + 1 >>> 0; keep((rnd >>> 16 & 32767) % S(a) + 1); } break;
        case 136: st.push(a); break;
        case 137: v = st.pop(); poke(a, v); break;
        case 147: if (S(a) === 3) { s3.push(b); P(b, 0); } else if (S(a) === -3) s3.pop(); break;
        default: break;
      }
    }
  }
  function line(s) {
    s = s.toLowerCase().replace(/[^ -~]/g, '');
    const [t, p] = rd, room = m[t] - 1; s = s.slice(0, room);
    for (let i = 0; i < s.length; i++) m[t + 1 + i] = s.charCodeAt(i); m[t + 1 + s.length] = 0;
    const sep = String.fromCharCode(...m.subarray(DICT + 1, DICT + 1 + m[DICT])); let n = 0, i = 0;
    while (i < s.length && n < m[p]) {
      if (s[i] === ' ') { i++; continue; }
      let j = i + 1; if (!sep.includes(s[i])) while (j < s.length && s[j] !== ' ' && !sep.includes(s[j])) j++;
      const w = s.slice(i, j), [e, last] = lookup(w), q = p + 2 + n * 4; P(q, e); m[q + 2] = j - i; m[q + 3] = i + 1; T.words.push([w, e, i, j, last]); n++; i = j;
    }
    m[p + 1] = n;
  }
  const reset = () => { T.a.length = T.k.length = T.src.length = T.at.length = T.words.length = 0; T.out = ''; T.calls = 0; steps = 0; };
  return {
    T, str, m, W,
    run() { T.ok = run(); return T; },
    line(s) { reset(); line(s); T.ok = run(); return T; },
    knows(w) { const s = T.a.length; const [e] = lookup(w.toLowerCase()); T.a.length = T.k.length = s; return e !== 0; },
    entry(w) { const s = T.a.length; const r = lookup(w.toLowerCase()); T.a.length = T.k.length = s; return r; },
    save() { return { m: m.slice(), st: st.slice(), fr: fr.map(f => ({ ...f, l: f.l.slice() })), pc, rng: rnd, rd: rd.slice() }; },
    glob: i => W(GLOB + i * 2),
    roomName() { return str(W(OBJ + W(GLOB) * 9 + 7) + 1); }
  };
}

/* ---------------------------------------------------------------- stories */
/* Zork I, by what the bytes are for. The text begins where the routines end. */
const Z1 = { dynamic: [0, 11282], objects: [998, 3310], rooms: [998, 11282], dictionary: [14489, 19284], code: [19284, 69978], text: [69978, 86838] };
function regionsOf(bytes) {
  const w = a => bytes[a] << 8 | bytes[a + 1], high = w(4), stat = w(14), dict = w(8);
  if (bytes.length === 86838 && w(28) === 48964) return [[0, 14489, 0], [14489, 19284, 1], [19284, 69978, 2], [69978, 86838, 3]];
  const ns = bytes[dict], de = dict + 4 + ns + bytes[dict + 1 + ns] * w(dict + 2 + ns);
  return [[0, stat, 0], [stat, dict, 0], [dict, Math.min(de, high), 1], [Math.min(de, high), bytes.length, 2]];
}
const ROUTE = ['open mailbox', 'read leaflet', 'south', 'east', 'open window', 'enter', 'west', 'take lamp', 'move rug', 'open trap door', 'turn on lamp', 'down'];
const clean = s => s.replace(/\s*>\s*$/, '').replace(/\s+$/, '');
/* A room name the status line could show, or nothing. */
const sane = s => typeof s === 'string' && s.length > 0 && s.length <= 60 && /^[\x20-\x7e]+$/.test(s) ? s : '';

/* One game, played by two machines: engine.wasm, the contract's own code, owns
   every reply; the tracer beside it says which bytes were used. The tracer
   reads version 3 only, and stops the moment it would disagree. A command
   written "_" is an empty line, as the contract writes it. */
function Session(story, make = null) {
  let tr = null, eng = null, log = [], tracing = story[0] === 3;
  const state = st => ({ said: clean(st.said || ''), room: sane(st.name), roomId: st.room || 0, score: st.score || 0, turns: st.turns || 0, status: st.status, error: st.error || '' });
  const S = {
    story, ms: 0,
    get tr() { return tr; }, get engine() { return !!eng; }, get tracing() { return !!tr; }, get moves() { return log.slice(); },
    start() {
      log = []; S.ms = 0; tr = tracing ? Trace(story) : null;
      const T = tr ? tr.run() : null;
      if (make) { eng = make(story); return state(eng.run()); }
      return { said: T ? clean(T.out) : '', room: tr ? sane(tr.roomName()) : '', roomId: tr ? tr.glob(0) : 0, score: 0, turns: 0, status: 1, error: '' };
    },
    attach(f) { make = f; eng = make(story); eng.run(); for (const c of log) eng.line(c === '_' ? '' : c); },
    /* carry on from a kept position: the engine restores its snapshot, the tracer replays the way there */
    resume(save, moves) {
      log = moves.slice(); eng = make(story, save); const st = eng.run();
      tr = null;
      if (tracing) {
        tr = Trace(story); tr.run(); for (const c of log) tr.line(c === '_' ? '' : c);
        if (tr.glob(0) !== st.room || S16(tr.glob(1)) !== st.score || tr.glob(2) !== st.turns) { tr = null; tracing = false; }
      }
      return state(st);
    },
    reset() { return S.start(); },
    save() { return { t: tr ? tr.save() : null, e: eng ? eng.save() : null, log: log.slice(), tracing: !!tr }; },
    load(k) {
      tr = k.tracing && k.t ? Trace(story, k.t) : null; tracing = !!tr; log = k.log.slice();
      if (make) { if (k.e) { eng = make(story, k.e); eng.run(); } else { eng = make(story); eng.run(); for (const c of log) eng.line(c === '_' ? '' : c); } }
    },
    knows(w) { return eng ? eng.knows(w) : tr ? tr.knows(w) : false; },
    play(cmd) {
      const typed = cmd === '_' ? '' : cmd;
      const T = tr ? tr.line(typed) : null;
      let said = T ? clean(T.out) : '', room = tr ? sane(tr.roomName()) : '', score = tr ? S16(tr.glob(1)) : 0, turns = tr ? tr.glob(2) : 0, roomId = tr ? tr.glob(0) : 0, over = T ? !T.ok : false, status = over ? 3 : 1, error = '', agree = null;
      log.push(cmd);
      if (eng) {
        const a = performance.now(), r = eng.line(typed); S.ms += performance.now() - a;
        const e = clean(r.said); agree = T ? e === said : null; said = e; room = sane(r.name); score = r.score; turns = r.turns; roomId = r.room; status = r.status; over = r.status !== 1 && r.status !== 2; error = r.error || '';
        if (agree === false) { tr = null; tracing = false; }
      }
      const ok = T && agree !== false, n = ok ? T.a.length : 0, a = Uint32Array.from(ok ? T.a : []), k = Uint8Array.from(ok ? T.k : []), len = new Uint8Array(n);
      for (let i = 0, p = -1; i < n; i++) {
        if (k[i] === 0) { len[i] = 3; if (p >= 0) { const d = a[i] - a[p]; if (d > 0 && d < 13) len[p] = d; } p = i; }
        else len[i] = k[i] === 2 ? 4 : k[i] === 1 ? 2 : 1;
      }
      const uniq = new Set(); for (let i = 0; i < n; i++) if (!k[i]) uniq.add(a[i]);
      return { cmd, n, a, k, len, said, src: ok ? T.src.slice() : [], at: ok ? T.at.slice() : [], room, roomId, score, turns, over, status, error, steps: ok ? T.steps : 0, calls: ok ? T.calls : 0, uniq: uniq.size, words: ok ? T.words.map(w => w.slice()) : [], agree, traced: !!ok };
    }
  };
  return S;
}
const S16 = v => v & 0x8000 ? v - 65536 : v;

/* Cut a long reply at a sentence end and keep each letter's index in it. */
function shape(r, max) {
  let s = r.said, end = s.length;
  if (end > max) { end = 0; const re = /[.!?]["']?(?=\s|$)/g; let m; while ((m = re.exec(s)) && m.index < max) end = m.index + m[0].length; if (!end) end = max; }
  const nl = s.indexOf('\n'), title = nl > 0 && nl < 32 && !/[.!?)"]$/.test(s.slice(0, nl)) ? nl : 0, out = [];
  for (let i = 0; i < end; i++) { if (s[i] === '\n' && (!out.length || out[out.length - 1].c === '\n')) continue; out.push({ c: s[i], i, t: i < title, src: r.src[i], at: r.at[i] }); }
  return out;
}
/* The first sentence a story says, past its banner. */
function opening(said) {
  const paras = said.split(/\n\s*\n|\n(?=[A-Z])/).map(p => p.replace(/\s+/g, ' ').trim()).filter(p => p.length > 38 && !/Copyright|Release|Serial|trademark|interactive|Infocom|^\[/i.test(p));
  const p = paras[0] || ''; const m = p.match(/^.*?[.!?]["']?(?=\s|$)/); return m ? m[0] : p;
}


/* ---------------------------------------------------------------- the land */
const C = 512, R = 184, N = C * R, ZN = 1, Q = 13, GAM = .88;
/* The file is laid along a space-filling curve, so neighbours in the file are
   neighbours on the ground; rows recede exponentially so the land fills the
   view from the near edge to the horizon. */
function gilbert(w, h) {
  const xs = new Uint16Array(w * h), ys = new Uint16Array(w * h); let i = 0; const sg = Math.sign;
  const put = (x, y) => { xs[i] = x; ys[i] = y; i++; };
  (function go(x, y, ax, ay, bx, by) {
    const W = Math.abs(ax + ay), H = Math.abs(bx + by), dax = sg(ax), day = sg(ay), dbx = sg(bx), dby = sg(by);
    if (H === 1) { for (let k = 0; k < W; k++) { put(x, y); x += dax; y += day; } return; }
    if (W === 1) { for (let k = 0; k < H; k++) { put(x, y); x += dbx; y += dby; } return; }
    let ax2 = ax / 2 | 0, ay2 = ay / 2 | 0, bx2 = bx / 2 | 0, by2 = by / 2 | 0; const W2 = Math.abs(ax2 + ay2), H2 = Math.abs(bx2 + by2);
    if (2 * W > 3 * H) { if (W2 % 2 && W > 2) { ax2 += dax; ay2 += day; } go(x, y, ax2, ay2, bx, by); go(x + ax2, y + ay2, ax - ax2, ay - ay2, bx, by); }
    else { if (H2 % 2 && H > 2) { bx2 += dbx; by2 += dby; } go(x, y, bx2, by2, ax2, ay2); go(x + bx2, y + by2, ax, ay, bx - bx2, by - by2); go(x + (ax - dax) + (bx2 - dbx), y + (ay - day) + (by2 - dby), -bx2, -by2, -(ax - ax2), -(ay - ay2)); }
  })(0, 0, w, 0, 0, h);
  return [xs, ys];
}
const GEO = (() => {
  /* bands of tiles across the width, each tile filled along a space-filling curve,
     the bands snaking towards you: the file starts at the horizon and ends at your feet */
  /* The tiles are dealt in the order of the file, so that from where you stand the
     object table lies on the horizon, the dictionary sits in the middle distance,
     the code fills the land and the text runs at your feet. Band 0 is the farthest. */
  const TW = 32, TH = 23, [gx, gy] = gilbert(TW, TH), xs = new Uint16Array(N), ys = new Uint16Array(N), seq = [];
  const run = (band, a, b) => { for (let x = a; a <= b ? x <= b : x >= b; x += a <= b ? 1 : -1) seq.push([x, band]); };
  run(0, 5, 10); run(1, 15, 3); run(2, 4, 4); run(2, 5, 10); run(2, 11, 15); run(3, 15, 0); run(4, 0, 15); run(5, 15, 0); run(1, 2, 0); run(2, 3, 0); run(6, 0, 15); run(7, 15, 0); run(0, 0, 4); run(0, 11, 15);
  let q = 0;
  seq.forEach(([bx, by], t) => { const nx = seq[t + 1] ? seq[t + 1][0] : bx + 1, back = nx < bx; for (let j = 0; j < TW * TH; j++) { xs[q] = bx * TW + (back ? TW - 1 - gx[j] : gx[j]); ys[q] = by * TH + gy[j]; q++; } });
  const cell = new Int32Array(N), wx = new Float32Array(N), wz = new Float32Array(N), dep = new Float32Array(N), r = rng(11);
  for (let k = 0; k < N; k++) {
    const c = xs[k], row = R - 1 - ys[k]; cell[k] = row * C + c; // row 0 is the near edge, band 0 the far one
    const u = (c + .5 + (r() - .5) * .8) / C, w = clamp((row + .5 + (r() - .5) * .8) / R, 0, 1), z = ZN * Math.pow(Q, Math.pow(w, GAM));
    wx[k] = (.5 - u) * 2 * z * mix(1.5, 1.08, w); wz[k] = z; dep[k] = w; /* the camera looks along +z, so -x is on its right */
  }
  const addr = new Int32Array(N); for (let k = 0; k < N; k++) addr[cell[k]] = k;
  const order = Uint32Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [order[i], order[j]] = [order[j], order[i]]; }
  return { cell, addr, wx, wz, dep, order };
})();
function blur(src, rad) { // three box passes over the C x R grid
  let a = Float32Array.from(src), b = new Float32Array(N);
  for (let p = 0; p < 3; p++) {
    for (let y = 0; y < R; y++) { const o = y * C; let s = 0; for (let x = -rad; x <= rad; x++) s += a[o + clamp(x, 0, C - 1)]; for (let x = 0; x < C; x++) { b[o + x] = s / (2 * rad + 1); s += a[o + Math.min(C - 1, x + rad + 1)] - a[o + Math.max(0, x - rad)]; } }
    for (let x = 0; x < C; x++) { let s = 0; for (let y = -rad; y <= rad; y++) s += b[clamp(y, 0, R - 1) * C + x]; for (let y = 0; y < R; y++) { a[y * C + x] = s / (2 * rad + 1); s += b[Math.min(R - 1, y + rad + 1) * C + x] - b[Math.max(0, y - rad) * C + x]; } }
  }
  return a;
}
const fields = new Map();
/* Height and colour of every light for one story file: per address k, [h, v, region]. */
function field(bytes) {
  if (fields.has(bytes)) return fields.get(bytes);
  const g = new Float32Array(N).fill(.2), has = new Uint8Array(N); // past the end of the file the ground is dark and low
  const off = 0;
  for (let a = 0; a < Math.min(bytes.length, N); a++) { g[GEO.cell[a + off]] = bytes[a] / 255; has[GEO.cell[a + off]] = 1; }
  const b1 = blur(g, 1), b4 = blur(g, 4), b10 = blur(g, 10), b24 = blur(g, 26);
  const out = new Float32Array(N * 3), regs = regionsOf(bytes), TINT = [[.40, .66, .66], [.86, .84, .68], [.44, .58, .76], [.80, .74, .62]];
  const tint = [0, 1, 2, 3].map(q => { const m = new Float32Array(N); for (const [s, e, r] of regs) if (r === q) for (let a = s; a < e && a < N; a++) m[GEO.cell[a + off]] = 1; return blur(m, 9); });
  for (let k = 0; k < N; k++) {
    const o = GEO.cell[k], w = GEO.dep[k];
    const a = k - off, empty = a < 0;
    let h = (b1[o] - .3) * .04 + (b4[o] - .3) * .26 + (b10[o] - .3) * .8 + (b24[o] - .3) * 1.5;
    const water = !empty && b10[o] < .115; if (water) h = -.09;
    h = Math.max(h, -.09); h = Math.sign(h) * Math.pow(Math.abs(h), .8) * mix(.7, 2.9, Math.pow(w, 1.2)) * 1.35;
    let cr = 0, cg = 0, cb = 0, cw = 0; for (let q = 0; q < 4; q++) { const t = tint[q][o]; cr += TINT[q][0] * t; cg += TINT[q][1] * t; cb += TINT[q][2] * t; cw += t; }
    if (cw < 1e-3) { cr = .5; cg = .62; cb = .7; cw = 1; }
    const reg = Math.round(cr / cw * 127) * 16384 + Math.round(cg / cw * 127) * 128 + Math.round(cb / cw * 127);
    const busy = mix(.5, 1.3, smooth((b4[o] - .16) / .26));
    out[k * 3] = h; out[k * 3 + 1] = empty ? -1 : water ? bytes[a] / 255 * .35 : Math.min(1, bytes[a] / 255 * busy); out[k * 3 + 2] = water ? -reg - 1 : reg;
  }
  out.off = off; fields.set(bytes, out); return out;
}

const VS_POINTS = `
layout(location=0) in vec4 a_c; layout(location=1) in vec3 a_s0; layout(location=2) in vec3 a_s1;
uniform mat4 u_vp; uniform vec2 u_res; uniform float u_T, u_mix, u_dpr, u_bright, u_grow, u_size;
uniform highp sampler2D u_lit; uniform vec4 u_hush[4]; uniform vec4 u_focus; uniform float u_off;
out vec4 v_c; out float v_s; out float v_h;
void main(){
  float vis0 = step(0., a_s0.y), vis1 = step(0., a_s1.y), vis = mix(vis0, vis1, u_mix);
  if (vis < .01) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  float h = mix(a_s0.x, a_s1.x, u_mix), val = max(mix(max(a_s0.y, 0.), max(a_s1.y, 0.), u_mix), 0.), reg = u_mix < .5 ? a_s0.z : a_s1.z;
  bool water = reg < 0.; float pk = water ? -reg - 1. : reg; vec3 tint = vec3(floor(pk / 16384.), mod(floor(pk / 128.), 128.), mod(pk, 128.)) / 127.;
  float adr = a_c.z - u_off; int ad = max(int(adr + .5), 0); vec4 L = adr < -.5 ? vec4(-1e4, 0., -1e4, 0.) : texelFetch(u_lit, ivec2(ad & 511, ad >> 9), 0);
  float t = u_T >= L.r ? L.r : L.b, st = u_T >= L.r ? L.g : L.a, age = u_T - t;
  float on = st > 0. ? 1. : 0., hot = on * exp(-age * 2.6) * st, warm = on * exp(-age / 30.) * (.24 + .36 * st);
  vec4 cp = u_vp * vec4(a_c.x, h * u_grow + .006 + .0015 * a_c.y + hot * .012, a_c.y, 1.);
  gl_Position = cp; float d = max(cp.w, .05);
  vec3 base = tint;
  base = mix(base, vec3(.95,.97,.92), pow(val, 2.6) * .55);
  if (water) base = vec3(.42,.60,.70);
  float fog = smoothstep(3.2, 13.5, d);
  float a = (.13 + 1.05 * pow(val, 1.1)) * u_bright * vis;
  if (water) a = (.16 + .12 * sin(u_T * 1.1 + a_c.x * 7. + a_c.y * 4.3 + a_c.w * 6.28)) * u_bright * vis;
  a *= mix(1., .62, fog); base = mix(base, vec3(.30,.42,.50), fog * .55);
  vec2 sp = (cp.xy / cp.w * .5 + .5) * u_res; sp.y = u_res.y - sp.y;
  float hush = 1.;
  for (int i = 0; i < 4; i++) { vec4 q = u_hush[i]; if (q.z > 0.) { vec2 e = (sp - q.xy) / q.zw; hush = min(hush, smoothstep(.45, 1.1, length(e))); } }
  float inF = step(u_focus.x, adr) * step(adr, u_focus.y);
  a *= mix(1., mix(.3, 1.12, inF), u_focus.z);
  float lit = clamp(hot + warm, 0., 1.);
  vec3 acc = mix(vec3(.80,.94,.30), vec3(1.,1.,.88), clamp(hot * 1.3, 0., 1.));
  vec3 col = lit > .012 ? acc : base;
  float alpha = max(a * mix(.06, 1., hush), lit * mix(.3, 1., hush));
  v_c = vec4(col * alpha, alpha);
  float sz = u_size * (.72 + .62 * val) * clamp(2.2 / d, .5, 1.18) + hot * 3.4 + warm * 1.0;
  v_s = sz * u_dpr; v_h = clamp(hot * 1.6, 0., 1.); gl_PointSize = v_s + 1.;
}`;
const FS_POINTS = `
in vec4 v_c; in float v_s; in float v_h; out vec4 o;
void main(){
  float d = length(gl_PointCoord - .5) * (v_s + 1.), r = v_s * .5;
  float core = 1. - smoothstep(r - .75, r + .45, d), glow = exp(-d * d / max(r * r * .22, .2));
  o = v_c * mix(core, glow, v_h);
}`;
const VS_LINES = `
layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_t;
uniform mat4 u_vp; uniform float u_T, u_bright; out float v_a;
void main(){
  gl_Position = u_vp * vec4(a_p, 1.);
  float since = u_T - a_t.y, age = u_T - a_t.x, arc = a_t.z;
  float head = exp(-since * 3.2), rest = exp(-age / 34.) * (arc > .5 ? .01 : .34) + exp(-age / 5.) * (arc > .5 ? .03 : .16);
  v_a = since < 0. ? 0. : (head * (arc > .5 ? .38 : .9) + rest) * u_bright;
}`;
const FS_LINES = `in float v_a; out vec4 o; void main(){ o = vec4(vec3(.80,.94,.30) * v_a, v_a); }`;
const VS_MESH = `
layout(location=0) in vec2 a_g; layout(location=1) in float a_h0; layout(location=2) in float a_h1;
uniform mat4 u_vp; uniform float u_mix, u_grow; out vec3 v_w;
void main(){ v_w = vec3(a_g.x, mix(a_h0, a_h1, u_mix) * u_grow, a_g.y); gl_Position = u_vp * vec4(v_w, 1.); }`;
const FS_MESH = `
in vec3 v_w; out vec4 o; uniform vec3 u_eye; uniform float u_bright;
void main(){
  vec3 n = normalize(cross(dFdx(v_w), dFdy(v_w))); if (n.y < 0.) n = -n;
  float back = max(dot(n, normalize(vec3(0., .42, 1.))), 0.), top = n.y;
  vec3 c = vec3(.022,.032,.042) + vec3(.035,.052,.062) * pow(back, 3.) + vec3(.010,.014,.016) * top;
  float d = length(v_w - u_eye), fog = smoothstep(6., 62., d);
  c = mix(c, vec3(.070,.100,.118), pow(fog, .8));
  o = vec4(c * mix(.75, 1., u_bright), 1.);
}`;
const VS_SKY = `layout(location=0) in vec2 a_p; out vec2 v_p; void main(){ v_p = a_p; gl_Position = vec4(a_p, 0., 1.); }`;
const FS_SKY = `
in vec2 v_p; out vec4 o; uniform vec2 u_res; uniform float u_hy, u_bright;
void main(){
  vec2 px = vec2((v_p.x * .5 + .5) * u_res.x, (.5 - v_p.y * .5) * u_res.y);
  float y = (px.y - u_hy) / u_res.y;
  vec3 top = vec3(.024,.039,.055), hz = vec3(.085,.125,.150), gr = vec3(.043,.063,.086);
  vec3 c = y < 0. ? mix(hz, top, smoothstep(0., .55, -y)) : mix(hz * .8, gr, smoothstep(0., .12, y));
  c += vec3(.05,.08,.08) * exp(-abs(y) * 26.) * u_bright;
  float pool = exp(-pow(length((px - vec2(u_res.x * .62, u_hy - u_res.y * .02)) / u_res * vec2(1., 2.2)), 2.) * 3.);
  c += vec3(.016,.026,.03) * pool;
  o = vec4(c, 1.);
}`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const q = gl.getActiveUniform(p, i).name; u[q.replace('[0]', '')] = gl.getUniformLocation(p, q); }
  return { p, u };
}
/* mat4, column-major */
const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  look(e, t) {
    let fx = t[0] - e[0], fy = t[1] - e[1], fz = t[2] - e[2]; const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    let sx = fy * 0 - fz * 1, sy = fz * 0 - fx * 0, sz = fx * 1 - fy * 0; const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
    const ux = sy * fz - sz * fy, uy = sz * fx - sx * fz, uz = sx * fy - sy * fx;
    return new Float32Array([sx, ux, -fx, 0, sy, uy, -fy, 0, sz, uz, -fz, 0, -(sx * e[0] + sy * e[1] + sz * e[2]), -(ux * e[0] + uy * e[1] + uz * e[2]), fx * e[0] + fy * e[1] + fz * e[2], 1]);
  },
  proj(f, W, H, sx, sy, n = .03, fa = 60) { return new Float32Array([2 * f / W, 0, 0, 0, 0, 2 * f / H, 0, 0, -sx, -sy, -(fa + n) / (fa - n), -1, 0, 0, -2 * fa * n / (fa - n), 0]); }
};

/* A view: where the camera looks, from where, and the lens. */
const VIEW_KEYS = ['ax', 'ay', 'az', 'yaw', 'pitch', 'dist', 'sx', 'sy', 'fm', 'bright', 'grow'];
function Land(cv, ov, opt = {}) {
  let gl = null;
  try { gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.keep }); } catch (e) { gl = null; }
  if (!gl) return null;
  const c2 = ov ? ov.getContext('2d') : null;
  let P, L, K, G;
  try { P = compile(gl, VS_POINTS, FS_POINTS); L = compile(gl, VS_LINES, FS_LINES); K = compile(gl, VS_SKY, FS_SKY); G = compile(gl, VS_MESH, FS_MESH); } catch (e) { console.warn(e); return null; }
  const vaoP = gl.createVertexArray(), vaoL = gl.createVertexArray(), vaoK = gl.createVertexArray(), vaoG = gl.createVertexArray(), vaoB = gl.createVertexArray();
  const cAttr = new Float32Array(N * 4), s0 = new Float32Array(N * 3), s1 = new Float32Array(N * 3), r = rng(3);
  for (let i = 0; i < N; i++) { const k = GEO.order[i]; cAttr.set([GEO.wx[k], GEO.wz[k], k, r()], i * 4); s0[i * 3 + 1] = s1[i * 3 + 1] = -1; }
  const buf = (vao, loc, n, data, usage = gl.STATIC_DRAW) => { gl.bindVertexArray(vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); return b; };
  buf(vaoP, 0, 4, cAttr); const bS0 = buf(vaoP, 1, 3, s0, gl.DYNAMIC_DRAW), bS1 = buf(vaoP, 2, 3, s1, gl.DYNAMIC_DRAW);
  buf(vaoK, 0, 2, new Float32Array([-1, -1, 3, -1, -1, 3]));
  /* the ground under the lights, and the dark hills beyond the end of the file */
  const gPos = new Float32Array(N * 2), g0 = new Float32Array(N), g1 = new Float32Array(N);
  for (let row = 0; row < R; row++) for (let c = 0; c < C; c++) { const u = (c + .5) / C, w = (row + .5) / R, z = ZN * Math.pow(Q, Math.pow(w, GAM)), i = row * C + c; gPos[i * 2] = (.5 - u) * 2 * z * mix(1.5, 1.08, w) * 1.012; gPos[i * 2 + 1] = z; }
  /* the ground is drawn from every second (or fourth) row and column: lighter, and close enough */
  const grid = st => { const cs = [], rs = []; for (let c = 0; c < C; c += st) cs.push(c); if (cs[cs.length - 1] !== C - 1) cs.push(C - 1); for (let r = 0; r < R; r += st) rs.push(r); if (rs[rs.length - 1] !== R - 1) rs.push(R - 1);
    const ix = new Uint32Array((cs.length - 1) * (rs.length - 1) * 6); let n = 0;
    for (let j = 0; j < rs.length - 1; j++) for (let i = 0; i < cs.length - 1; i++) { const a = rs[j] * C + cs[i], b = rs[j] * C + cs[i + 1], c = rs[j + 1] * C + cs[i], d = rs[j + 1] * C + cs[i + 1]; ix.set([a, b, c, b, d, c], n); n += 6; }
    return ix; };
  buf(vaoG, 0, 2, gPos); const bG0 = buf(vaoG, 1, 1, g0, gl.DYNAMIC_DRAW), bG1 = buf(vaoG, 2, 1, g1, gl.DYNAMIC_DRAW);
  const LOD = [2, 4].map(st => { const ix = grid(st), b = gl.createBuffer(); gl.bindVertexArray(vaoG); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); return { b, n: ix.length }; });
  let gi = 0;
  const BX = 240, BZ = 30, bPos = new Float32Array(BX * BZ * 2), bH = new Float32Array(BX * BZ), zf = ZN * Q, ph = [1.3, 4.1, 2.2, 5.7, .4];
  const ridge = u => { let s = 0, a = .55, f = 5.3; for (let i = 0; i < 5; i++) { s += a * (1 - Math.abs(Math.sin(u * f + ph[i]))); a *= .5; f *= 2.13; } return s; };
  for (let j = 0; j < BZ; j++) for (let i = 0; i < BX; i++) {
    const v = j / (BZ - 1), z = zf * .985 + (70 - zf) * Math.pow(v, 1.6), u = i / (BX - 1) * 2.4 - .7, o = j * BX + i;
    bPos[o * 2] = (.5 - u) * 2 * z * 1.08; bPos[o * 2 + 1] = z;
    bH[o] = j === 0 ? -.05 : (.15 + ridge(u + v * .21) * (.7 + 2.6 * v)) * smooth(v * 3.2) * (1 + .6 * Math.sin(u * 3.1 + 1));
  }
  const bIdx = new Uint32Array((BX - 1) * (BZ - 1) * 6); gi = 0;
  for (let j = 0; j < BZ - 1; j++) for (let i = 0; i < BX - 1; i++) { const a = j * BX + i; bIdx.set([a, a + 1, a + BX, a + 1, a + BX + 1, a + BX], gi); gi += 6; }
  buf(vaoB, 0, 2, bPos); buf(vaoB, 1, 1, bH); buf(vaoB, 2, 1, bH);
  const vaoF = gl.createVertexArray(), fH = new Float32Array([-.1, -.1, -.1, -.1]); buf(vaoF, 0, 2, new Float32Array([-120, -3, 120, -3, -120, 90, 120, 90])); buf(vaoF, 1, 1, fH); buf(vaoF, 2, 1, fH);
  gl.bindVertexArray(vaoB); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, bIdx, gl.STATIC_DRAW);
  /* the paths of the last few commands, in a ring */
  const SLOTS = 7, CAP = 9000, pathData = new Float32Array(SLOTS * CAP * 6), slotN = new Int32Array(SLOTS); let slot = 0;
  gl.bindVertexArray(vaoL); const bL = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bL); gl.bufferData(gl.ARRAY_BUFFER, pathData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindVertexArray(null);
  /* when each address last lit up: R time, G strength, B and A the time before */
  const lit = new Float32Array(512 * R * 4), stamp = new Uint32Array(512 * R); let cmdNo = 0, litDirty = true;
  for (let i = 0; i < lit.length; i += 4) { lit[i] = lit[i + 2] = -1e4; }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, R, 0, gl.RGBA, gl.FLOAT, lit);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);

  let W = 1, H = 1, D = 1, scale = 1, frac = 1, now = 0, t0 = performance.now(), running = false, lost = false, raf = 0;
  let morph = 1, morphFrom = 0, morphDur = 1.1, cur = null, heights = null, off = 0;
  const view = {}, want = {}; let snap = true;
  const hush = new Float32Array(16), focus = new Float32Array([0, 0, 0, 0]), focusWant = [0, 0, 0];
  let vp = new Float32Array(16), eye = [0, 1, 0];
  const api = { gl, now: () => now, size: () => [W, H], quality: () => ({ scale, frac }), onDraw: null, onFrame: null, pointer: [0, 0], pointerW: 0 };

  function resize() {
    const b = cv.getBoundingClientRect(); W = Math.max(1, b.width); H = Math.max(1, b.height); D = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(W * D * scale); cv.height = Math.round(H * D * scale);
    if (ov) { ov.width = Math.round(W * D); ov.height = Math.round(H * D); }
  }
  api.resize = resize;
  api.story = (bytes, instant) => {
    const f = field(bytes); heights = f;
    if (!cur || instant || still()) { for (let i = 0; i < N; i++) { const k = GEO.order[i]; s0[i * 3] = s1[i * 3] = f[k * 3]; s0[i * 3 + 1] = s1[i * 3 + 1] = f[k * 3 + 1]; s0[i * 3 + 2] = s1[i * 3 + 2] = f[k * 3 + 2]; } morph = 1; }
    else {
      const m = morph < 1 ? smooth((now - morphFrom) / morphDur) : 1;
      for (let i = 0; i < N * 3; i++) s0[i] = mix(s0[i], s1[i], m);
      for (let i = 0; i < N; i++) { const k = GEO.order[i]; s1[i * 3] = f[k * 3]; s1[i * 3 + 1] = f[k * 3 + 1]; s1[i * 3 + 2] = f[k * 3 + 2]; }
      morph = 0; morphFrom = now;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, bS0); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s0); gl.bindBuffer(gl.ARRAY_BUFFER, bS1); gl.bufferSubData(gl.ARRAY_BUFFER, 0, s1);
    if (morph === 1) { for (let i = 0; i < N; i++) g0[i] = g1[i] = f[GEO.addr[i] * 3] - .014; }
    else { for (let i = 0; i < N; i++) { g0[i] = g1[i]; g1[i] = f[GEO.addr[i] * 3] - .014; } }
    gl.bindBuffer(gl.ARRAY_BUFFER, bG0); gl.bufferSubData(gl.ARRAY_BUFFER, 0, g0); gl.bindBuffer(gl.ARRAY_BUFFER, bG1); gl.bufferSubData(gl.ARRAY_BUFFER, 0, g1);
    cur = bytes; off = f.off;
  };
  /* where address k sits in the world, and on the screen */
  api.world = (a, lift = 0) => { const k = Math.min(N - 1, a + off); return [GEO.wx[k], (heights ? heights[k * 3] : 0) * view.grow + lift, GEO.wz[k]]; };
  api.screen = p => { const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12], y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13], w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15]; return w > .02 ? [(x / w * .5 + .5) * W, (.5 - y / w * .5) * H, w] : null; };
  api.project = (k, lift = 0) => api.screen(api.world(k, lift));
  api.centroid = (a, b) => { let x = 0, y = 0, z = 0, n = 0; for (let k = a + off; k < b + off && k < N; k += 7) { x += GEO.wx[k]; z += GEO.wz[k]; y += heights ? heights[k * 3] : 0; n++; } return [x / n, y / n, z / n]; };
  api.view = (v, instant) => { Object.assign(want, v); if (instant || snap) { Object.assign(view, want); snap = false; } };
  api.hush = list => { hush.fill(0); list.slice(0, 4).forEach((q, i) => hush.set(q, i * 4)); };
  api.focus = (a, b, amt) => { focusWant[0] = a; focusWant[1] = b; focusWant[2] = amt; };

  /* light addresses: list of [address, length, time, strength] */
  api.light = (list, newCmd = true) => {
    if (newCmd) cmdNo++;
    for (const [a, len, t, s] of list) for (let k = a; k < a + len && k < 512 * R; k++) {
      if (stamp[k] === cmdNo) continue; stamp[k] = cmdNo; const o = k * 4;
      if (lit[o] > now - 40) { lit[o + 2] = lit[o]; lit[o + 3] = lit[o + 1]; }
      lit[o] = t; lit[o + 1] = s;
    }
    litDirty = true;
  };
  api.clearLights = () => { for (let i = 0; i < lit.length; i += 4) { lit[i] = lit[i + 2] = -1e4; lit[i + 1] = lit[i + 3] = 0; } slotN.fill(0); litDirty = true; };
  /* a path through executed instructions, revealed from start over dur seconds */
  api.path = (r, start, dur, time = i => i / r.n) => {
    /* runs of nearby instructions become smooth trails; a jump far away is an arc */
    const o = slot * CAP * 6; let n = 0;
    const push = (p, tr, f, arc) => { if (n < CAP) { pathData.set([p[0], p[1], p[2], tr, f, arc], o + n * 6); n++; } };
    const runs = []; let run = [];
    for (let i = 0; i < r.n; i++) {
      if (r.k[i] !== 0 || r.a[i] + off >= N) continue; const p = api.world(r.a[i], .012), f = start + time(i) * dur;
      const q = run[run.length - 1]; if (q && Math.hypot(p[0] - q.p[0], p[2] - q.p[2]) > .3) { runs.push(run); run = []; }
      run.push({ p, f });
    }
    if (run.length) runs.push(run);
    let prevEnd = null;
    for (const run of runs) {
      const sm = run.map((x, j) => { let X = 0, Y = 0, Z = 0, c = 0; for (let k = Math.max(0, j - 4); k <= Math.min(run.length - 1, j + 4); k++) { X += run[k].p[0]; Y += run[k].p[1]; Z += run[k].p[2]; c++; } return { p: [X / c, Y / c, Z / c], f: x.f }; });
      if (prevEnd && opt.arcs) { const A0 = prevEnd, B0 = sm[0], d = Math.hypot(B0.p[0] - A0.p[0], B0.p[2] - A0.p[2]), lift = Math.min(.03 + d * .12, .05 * (A0.p[2] + B0.p[2])); let q = A0.p; for (let s = 1; s <= 12; s++) { const u = s / 12, b = [mix(A0.p[0], B0.p[0], u), mix(A0.p[1], B0.p[1], u) + Math.sin(u * Math.PI) * lift, mix(A0.p[2], B0.p[2], u)]; push(q, start, mix(A0.f, B0.f, (s - 1) / 12), 1); push(b, start, mix(A0.f, B0.f, u), 1); q = b; } }
      for (let j = 1; j < sm.length; j++) { push(sm[j - 1].p, start, sm[j - 1].f, 0); push(sm[j].p, start, sm[j].f, 0); }
      prevEnd = sm[sm.length - 1];
    }
    slotN[slot] = n; gl.bindBuffer(gl.ARRAY_BUFFER, bL); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, pathData, o, n * 6); slot = (slot + 1) % SLOTS;
  };

  /* letters and marks drawn over the land */
  const flights = [];
  api.fly = f => { flights.push(f); };
  api.flights = flights;

  /* Quality steps down while frames are slow. The last step still looks like the
     land; a machine too slow even for that gets the still picture instead. */
  let last = 0, frames = 0, acc = 0, level = 0, settled = false, lowSince = 0, slow = 0;
  const LEVELS = [[1, 1], [.8, .75], [.64, .56], [.52, .42]];
  function adapt(dt) {
    if (settled || dt > 400) return; frames++; acc += dt;
    if (frames === 30) {
      const avg = acc / frames; frames = 0; acc = 0;
      if (avg > 21 && level < LEVELS.length - 1) { level++; [scale, frac] = LEVELS[level]; resize(); }
      else if (avg > 40 && level === LEVELS.length - 1) { if (++slow >= 2) { settled = true; api.slow = true; if (api.onSlow) api.onSlow(); } }
      else if (++lowSince > 2) settled = true;
    }
  }
  function frame(t) {
    raf = 0; if (!running || lost) return;
    const dt = last ? t - last : 16; last = t; adapt(dt);
    now = (t - t0) / 1000;
    if (api.onFrame) api.onFrame(now, dt);
    const k = still() ? 1 : 1 - Math.exp(-dt / 1000 * 2.4);
    for (const key of VIEW_KEYS) if (want[key] != null) view[key] = view[key] == null ? want[key] : mix(view[key], want[key], k);
    for (let i = 0; i < 3; i++) focus[i] = i < 2 ? focusWant[i] : mix(focus[i], focusWant[i], k);
    /* camera */
    const sway = still() ? 0 : Math.sin(now * .07) * .035 + api.pointerW * api.pointer[0] * .05, bob = still() ? 0 : Math.sin(now * .11) * .012 - api.pointerW * api.pointer[1] * .02;
    const yaw = view.yaw + sway, pitch = view.pitch + bob, cp = Math.cos(pitch);
    const at = [view.ax, view.ay, view.az]; eye = [at[0] - Math.sin(yaw) * cp * view.dist, at[1] + Math.sin(pitch) * view.dist, at[2] - Math.cos(yaw) * cp * view.dist];
    const f = Math.max(W * .5, H * .44) * view.fm;
    vp = M4.mul(M4.proj(f, W, H, view.sx, view.sy), M4.look(eye, at));
    const hz = api.screen([eye[0] + Math.sin(yaw) * 1e3, eye[1], eye[2] + Math.cos(yaw) * 1e3]);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.disable(gl.BLEND); gl.useProgram(K.p); gl.bindVertexArray(vaoK);
    gl.uniform2f(K.u.u_res, W, H); gl.uniform1f(K.u.u_hy, hz ? hz[1] : H * .4); gl.uniform1f(K.u.u_bright, view.bright); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const mm = morph < 1 ? smooth((now - morphFrom) / morphDur) : 1;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(G.p); gl.uniformMatrix4fv(G.u.u_vp, false, vp); gl.uniform3f(G.u.u_eye, ...eye); gl.uniform1f(G.u.u_bright, view.bright); gl.uniform1f(G.u.u_grow, view.grow);
    if (cur) { const lod = LOD[level >= 2 ? 1 : 0]; gl.uniform1f(G.u.u_mix, mm); gl.bindVertexArray(vaoG); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lod.b); gl.drawElements(gl.TRIANGLES, lod.n, gl.UNSIGNED_INT, 0); }
    gl.uniform1f(G.u.u_mix, 0); gl.uniform1f(G.u.u_grow, 1); gl.bindVertexArray(vaoB); gl.drawElements(gl.TRIANGLES, bIdx.length, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(vaoF); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(false);
    if (litDirty) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, R, gl.RGBA, gl.FLOAT, lit); litDirty = false; }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const m = morph < 1 ? smooth((now - morphFrom) / morphDur) : 1; if (morph < 1 && m >= 1) morph = 1;
    gl.useProgram(P.p); gl.bindVertexArray(vaoP); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniformMatrix4fv(P.u.u_vp, false, vp); gl.uniform2f(P.u.u_res, W, H); gl.uniform1f(P.u.u_T, now); gl.uniform1f(P.u.u_mix, morph < 1 ? m : 1);
    gl.uniform1f(P.u.u_dpr, D * scale); gl.uniform1f(P.u.u_bright, view.bright * (frac < 1 ? 1 + (1 - frac) * .9 : 1)); gl.uniform1f(P.u.u_grow, view.grow); gl.uniform1f(P.u.u_size, (opt.size || 1.5) * (frac < 1 ? 1.2 : 1) * clamp(Math.sqrt(W / 1300), .7, 1));
    gl.uniform1i(P.u.u_lit, 0); gl.uniform4fv(P.u.u_hush, hush); gl.uniform4fv(P.u.u_focus, focus); gl.uniform1f(P.u.u_off, off);
    if (cur) gl.drawArrays(gl.POINTS, 0, Math.floor(N * frac));
    gl.useProgram(L.p); gl.bindVertexArray(vaoL); gl.uniformMatrix4fv(L.u.u_vp, false, vp); gl.uniform1f(L.u.u_T, now); gl.uniform1f(L.u.u_bright, view.bright);
    for (let s = 0; s < SLOTS; s++) if (slotN[s]) gl.drawArrays(gl.LINES, s * CAP, slotN[s]);
    gl.bindVertexArray(null); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    if (c2) draw2d();
    if (!still()) raf = requestAnimationFrame(frame);
  }
  function draw2d() {
    c2.setTransform(D, 0, 0, D, 0, 0); c2.clearRect(0, 0, W, H);
    for (let i = flights.length - 1; i >= 0; i--) { const f = flights[i]; if (f.draw(c2, now) === false) flights.splice(i, 1); }
    if (api.onDraw) api.onDraw(c2, now);
  }
  api.start = () => { if (running) return; running = true; last = 0; if (!raf) raf = requestAnimationFrame(frame); };
  api.stop = () => { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; };
  api.once = () => { const r0 = running; running = true; frame(performance.now()); running = r0; };
  api.kick = () => { if (running && !raf) raf = requestAnimationFrame(frame); };
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; api.stop(); if (api.onLost) api.onLost(); });
  resize();
  return api;
}

/* ---------------------------------------------------------------- one turn
   The typed letters fly to their dictionary entries, the machine runs out from
   there along the real addresses in order, and the reply's letters rise from
   the bytes they were decoded from and settle into the line. */
function turn(land, r, o = {}) {
  const T = land.now(), quiet = still();
  const flyIn = quiet ? 0 : o.flyIn ?? .8, start = T + flyIn + .05, dur = quiet ? 0 : clamp(r.n / 1100, 1.25, 2.1);
  const time = i => i / Math.max(1, r.n - 1), when = i => start + time(i) * dur;
  const list = [];
  for (let i = 0; i < r.n; i++) list.push([r.a[i], r.len[i], quiet ? T - 1.2 : when(i), r.k[i] === 0 ? .55 : r.k[i] === 2 ? 1 : r.k[i] === 1 ? .9 : .75]);
  land.light(list);
  land.path(r, quiet ? T - 3 : start, dur, time);
  const font = o.font || '500 40px sans-serif', ink = o.ink || '#eef2ec';
  /* the command's letters */
  for (const L of o.typed || []) {
    const word = r.words.find(w => L.i >= w[2] && L.i < w[3]); if (!word || quiet) continue;
    const dest = word[1] || word[4], hit = !!word[1], t0 = T + (L.i - word[2]) * .012 + L.k * .01;
    land.fly({ draw(c, now) {
      const u = (now - t0) / flyIn; if (u < 0) { c.font = font; c.fillStyle = ink; return; } if (u >= 1) return false;
      const p = land.project(dest, .01); if (!p) return false;
      const e = easeInOut(u), x = mix(L.x, p[0], e), y = mix(L.y, p[1], e) - Math.sin(u * Math.PI) * 60, s = mix(1, .3, Math.pow(e, 1.6));
      c.save(); c.translate(x, y); c.scale(s, s); c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = hit ? `rgba(${Math.round(mix(238, 203, e))},${Math.round(mix(242, 239, e))},${Math.round(mix(236, 77, e))},${1 - Math.pow(u, 6) * .4})` : `rgba(238,242,236,${(1 - u) * .8})`;
      c.fillText(L.c, 0, 0); c.restore();
    } });
  }
  /* each word, where it was found */
  if (!quiet && o.typed && o.typed.length) for (const w of r.words) {
    const dest = w[1] || w[4], t0 = T + flyIn * .92, hit = !!w[1], f = o.labelFont || '500 14px sans-serif';
    land.fly({ draw(c, now) {
      const u = (now - t0) / 2.4; if (u < 0) return; if (u >= 1) return false;
      const p = land.project(dest, .01); if (!p) return; const a = Math.min(1, u * 8) * (1 - smooth((u - .6) / .4));
      c.globalAlpha = a; c.fillStyle = hit ? '#cbef4d' : '#ff9a7a'; c.beginPath(); c.arc(p[0], p[1], 3, 0, 7); c.fill();
      c.font = f; c.textBaseline = 'middle'; const label = hit ? w[0] : w[0] + (o.unknown || ', not a word the story knows'), tw = c.measureText(label).width;
      c.fillStyle = 'rgba(11,16,22,.78)'; c.beginPath(); c.roundRect(p[0] + 9, p[1] - 22, tw + 14, 22, 6); c.fill();
      c.fillStyle = hit ? '#cbef4d' : '#ff9a7a'; c.fillText(label, p[0] + 16, p[1] - 10.5); c.globalAlpha = 1;
    } });
  }
  /* the head of the run */
  if (!quiet) land.fly({ draw(c, now) {
    const u = (now - start) / dur; if (u < 0) return; if (u > 1.05) return false;
    let i = Math.min(r.n - 1, Math.floor(clamp(u) * (r.n - 1))); while (i > 0 && r.k[i] !== 0) i--;
    const p = land.project(r.a[i], .01); if (!p) return;
    const tail = []; for (let j = i, n = 0; j > 0 && n < 90; j--) if (r.k[j] === 0) { const q = land.project(r.a[j], .01); if (q) tail.push(q); n++; }
    c.lineCap = 'round'; for (let j = 1; j < tail.length; j++) { if (Math.hypot(tail[j][0] - tail[j - 1][0], tail[j][1] - tail[j - 1][1]) > 40) continue; c.strokeStyle = `rgba(214,246,120,${(.8 * (1 - j / tail.length)).toFixed(3)})`; c.lineWidth = 2 * (1 - j / tail.length) + .4; c.beginPath(); c.moveTo(tail[j - 1][0], tail[j - 1][1]); c.lineTo(tail[j][0], tail[j][1]); c.stroke(); }
    const g = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], 26); g.addColorStop(0, 'rgba(250,255,220,1)'); g.addColorStop(.18, 'rgba(203,239,77,.55)'); g.addColorStop(1, 'rgba(203,239,77,0)');
    c.fillStyle = g; c.beginPath(); c.arc(p[0], p[1], 26, 0, 7); c.fill();
  } });
  /* the reply's letters */
  const out = o.reply || []; let lastGo = 0;
  out.forEach((L, j) => {
    let go = L.at == null ? start + dur * .9 : when(L.at); go = Math.max(go, lastGo + (o.gap ?? .012)); lastGo = go;
    if (quiet || L.src == null || !L.c.trim()) { L.show(quiet ? 0 : go - T + .35); return; }
    const fly = .82;
    land.fly({ draw(c, now) {
      const u = (now - go) / fly; if (u < 0) return; if (u >= 1) { L.show(0); return false; }
      const p = land.project(L.src, .01); if (!p) { L.show(0); return false; }
      /* each letter crosses the land small and faint, then rises straight up into its
         own place, so letters in flight never pile onto the ones already settled */
      const e = 1 - Math.pow(1 - u, 2.2), v = 1 - e, cx = L.x, cy = Math.max(p[1], L.y + 70) + 30;
      const x = v * v * p[0] + 2 * v * e * cx + e * e * L.x, y = v * v * p[1] + 2 * v * e * cy + e * e * L.y;
      const grow = smooth((u - .45) / .55), s = mix(.3, 1, grow), a = Math.min(1, u * 5) * mix(.45, 1, grow);
      c.save(); c.translate(x, y); c.scale(s, s); c.font = L.font || font; c.textBaseline = 'middle';
      c.fillStyle = L.t ? `rgba(203,239,77,${a})` : `rgba(${Math.round(mix(203, 238, e))},${Math.round(mix(239, 242, e))},${Math.round(mix(77, 236, e))},${a})`;
      c.fillText(L.c, 0, 0); c.restore();
    } });
  });
  return { start, dur, end: Math.max(start + dur, lastGo + .8) };
}

export { Trace, Session, Z1, ROUTE, shape, opening, clean, sane, Land, turn, field, regionsOf, GEO, C, R, N, clamp, mix, smooth, easeOut, easeInOut, nf, still, motion };

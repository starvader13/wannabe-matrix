// Under the loom: the walls Lethe keeps around itself, and the deep calls behind them.
//
// A wall is a small hidden program. Knock on it with a value and it answers. Work out the rule, write a rite
// that gives the same answers to things you never asked, and the wall comes down.
// A deep call is a three-digit number that changes what someone is. No list of them exists anywhere in the game.
// Every save has its own rules and its own numbers, so there is nothing to look up.
import { G } from './state.js';
import { Nm } from './names.js';

const KEY = 'bt.deep.v1';
export const MAX_TRACE = 100;

/* ---------- dice that belong to the save ---------- */

export function dice(seed) {
  let s = seed >>> 0;
  const r = () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const d = { r, int: (a, b) => a + Math.floor(r() * (b - a + 1)), pick: l => l[Math.floor(r() * l.length)] };
  d.shuffle = l => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return d;
}

/* ---------- the walls ---------- */

const num = (lo, hi) => d => d.int(lo, hi);
const list = (lo, hi, top) => d => Array.from({ length: d.int(lo, hi) }, () => d.int(0, top));
const sum = l => l.reduce((a, b) => a + b, 0);

// Each builder rolls its own constants. `answer(x, city)` is the hidden rule; `solve` is one way to write it, used only by the tests.
// `gaps` are the rolled constants in the order the phone's tile key asks for them (the Ledger's first is its rule number).
const BUILD = [
  d => {
    const a = d.pick([3, 4, 6, 7]), b = d.int(2, 9), m = d.pick([17, 19, 22, 23, 26, 29, 31]);
    return { answer: x => (a * x + b) % m, solve: `give (x * ${a} + ${b}) % ${m}`, gaps: [a, b, m], ask: num(0, 60), shape: 'a number, 0 to 60', scraps: [d.int(0, 2), d.int(14, 30)] };
  },
  d => {
    const k = d.pick([3, 4, 5]), r = d.int(0, k - 1), c = d.int(90, 140), a = d.pick([2, 3, 5]), b = d.int(1, 9);
    return { answer: x => (x % k === r ? c - x : x * a + b), solve: `if x % ${k} = ${r}: give ${c} - x end give x * ${a} + ${b}`, gaps: [k, r, c, a, b], ask: num(0, 60), shape: 'a number, 0 to 60', scraps: [k + r, k + r + 1] };
  },
  d => {
    const k = d.int(2, 5), kind = d.int(0, 2);
    const answer = [
      l => l.reduce((s, n, i) => s + (i % 2 ? -n : n), 0) + l.length * k,
      l => sum(l.filter(n => n > l[0])) + l.length * k,
      l => (Math.max(...l) - Math.min(...l)) * k + l.length,
    ][kind];
    const solve = [
      `let s = 0 let sign = 1 each n in x: let s = s + n * sign let sign = -sign end give s + #x * ${k}`,
      `let s = 0 let f = x | first each n in x: if n > f: let s = s + n end end give s + #x * ${k}`,
      `let hi = x | first let lo = hi each n in x: if n > hi: let hi = n end if n < lo: let lo = n end end give (hi - lo) * ${k} + #x`,
    ][kind];
    return { answer, solve, ask: list(1, 5, 20), shape: 'a list of 1 to 5 numbers, like [4, 9, 2]', scraps: [[d.int(5, 9)], [d.int(8, 12), d.int(1, 7), d.int(13, 19)]], kind, gaps: [kind, k] };
  },
  d => {
    const a = d.pick([2, 3, 4]), b = d.pick([1, 2, 3]), c = d.int(20, 60);
    return {
      answer: (x, city) => x * a + city.slack * b - (city.door > 0 ? c : 0),
      solve: `let s = x * ${a} + ?hacktime * ${b} if ?door > 0: let s = s - ${c} end give s`, gaps: [a, b, c], ask: num(0, 40), shape: 'a number, 0 to 40', scraps: [], live: true,
    };
  },
  d => {
    const k = d.pick([3, 5, 7]), s = d.int(5, 20), t = d.pick([3, 4, 5]), m = d.pick([37, 41, 53, 61, 71]);
    return {
      answer: l => l.reduce((h, n) => (n % t === 0 ? h + n : h * k + n) % m, s),
      solve: `let h = ${s} each n in x: if n % ${t} = 0: let h = h + n else: let h = h * ${k} + n end let h = h % ${m} end give h`, gaps: [s, t, k, m],
      ask: list(0, 5, 20), shape: 'a list of 0 to 5 numbers', scraps: [[1, 2]],
    };
  },
];
export const WALLS = [
  { name: 'THE PORCH', says: 'The outermost wall. One number in, one number out. It is doing arithmetic, and it is not doing much of it.',
    opens: 'pace and size',
    hints: ['Ask it 0, then 1, then 2. Look at how far apart the answers are.', 'It climbs in even steps until it is full, and then it starts again from the bottom, like a clock.', 'A clock is % . Find the step, find what it says to 0, find how big the clock is.'] },
  { name: 'THE TURNSTILE', says: 'It lets most numbers through one way, and some of them another. Plot it before you trust it.',
    opens: 'fist and weight',
    hints: ['There are two lines in the plot, not one. One climbs. One falls.', 'The odd ones out come round regularly: every third, or fourth, or fifth.', 'if x % something = something: one rule. Otherwise, the other.'] },
  { name: 'THE LEDGER', says: 'It wants a whole list now, and it reads it from the left. It also knows how long the list is.',
    opens: 'skin and mend',
    hints: ['Change one number at a time and leave the rest alone.', 'Try the same numbers in another order. If the answer moves, order matters. Then try lists of nothing but one number.', 'Ask it [0], then [0, 0], then [0, 0, 0]. That part is the length. Take it away, and look at what is left.'] },
  { name: 'THE WATCHMAN', says: 'The same knock does not always get the same answer. It is looking at something while you talk to it.',
    opens: 'clock',
    hints: ['Knock the same number twice, and spend something in between.', `It is reading your ${Nm.hackTime}. You can read it too: ?hacktime`, 'It also checks whether the front door is standing open. Open it and ask again: !door 60'] },
  { name: 'THE ROOT', says: 'The last one, and the only one built to be hard. Every number it reads changes how it reads the next.',
    opens: 'everything, harder and for longer',
    hints: ['Ask it about nothing at all: []. That is what it starts from.', 'It carries one number along the list. Each item is folded into it: what it had, times something, plus the item. Then %.', 'Some items are only added, never multiplied. [1], [2], [3] ... [10] will show you which.'] },
];

export const KEY_START = `~ a key is one rite, called key.
~ x is what the wall is asked. give back what it would say.
~ knock below to learn the rule, then press Break.
rite key x:
  give x
end
`;

/* ---------- the deep calls ---------- */

export const WHO = ['wren', 'crew', 'guards', 'tick', 'keeper', 'drones'];
export const WHAT = ['pace', 'size', 'fist', 'weight', 'skin', 'mend', 'clock'];
const NEEDS = { pace: 1, size: 1, fist: 2, weight: 2, skin: 3, mend: 3, clock: 4 };
export const HOW = [0.2, 0.4, 0.7, 1.4, 2, 3];              // the two ends stay shut until the root
// The ids above are internal (saved calls use them); this is how each is shown.
export const SHOWN = { wren: 'Iris', crew: 'Crew', guards: Nm.watchers, tick: Nm.max, keeper: 'Warden', drones: 'Drones' };
const NAMES = { wren: 'Iris', crew: 'the people you woke', guards: `every ${Nm.watcher}`, tick: Nm.max, keeper: 'the Warden', drones: 'the Drones' };
// Out in the Hall nothing is made of code but the machines, so for Argus a call changes how the console treats him.
const MEANS = {
  tick: { pace: `how fast his ${Nm.hackTime} comes back`, weight: 'how loud his knocking is', skin: 'how well his line resists being cut', clock: 'how long his calls last' },
  drones: { pace: 'how fast they move', size: 'how far they see' },
  any: { pace: 'how fast they move', size: 'how big they are', fist: 'how hard they hit', weight: 'how hard they are to move, and how far they knock others', skin: 'how much of a blow they shrug off', mend: 'whether they heal or fade', clock: 'how fast time runs for them' },
};
const meaning = (who, what) => (MEANS[who] || MEANS.any)[what] || null;

// Which digit stands for what, and which of the three places it sits in, is rolled once per save.
function dial(seed) {
  const d = dice(seed ^ 0x5EED), digits = () => d.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const order = d.shuffle(['who', 'what', 'how']), who = digits().slice(0, WHO.length), what = digits().slice(0, WHAT.length);
  const how = digits().slice(0, HOW.length).sort((a, b) => a - b);      // the one honest field: a bigger digit is a bigger amount
  return { order, map: { who, what, how } };
}
export const write = n => String(n).padStart(3, '0');
export function codeFor(who, what, how, D = deep.dial) {
  const at = { who: D.map.who[WHO.indexOf(who)], what: D.map.what[WHAT.indexOf(what)], how: D.map.how[HOW.indexOf(how)] };
  return Number(D.order.map(f => at[f]).join(''));
}
export function readCode(n, D = deep.dial) {
  const s = write(n), out = { hits: 0 };
  D.order.forEach((f, i) => { const k = D.map[f].indexOf(Number(s[i])); if (k >= 0) { out.hits++; out[f] = { who: WHO, what: WHAT, how: HOW }[f][k]; } });
  return out;
}

/* ---------- what is true right now ---------- */

export const deep = { seed: 1, walls: [], dial: null, down: 0, keySrc: KEY_START, knocks: [], calls: new Map(), kept: [], credits: 0, hints: [0, 0, 0, 0, 0], fails: 0, trace: 0, shut: 0 };
let mods = [];                                              // { who | ref, what, mul, t, code }
export const active = () => mods;

function seedAll(seed) {
  deep.seed = seed >>> 0;
  deep.walls = BUILD.map((b, i) => b(dice(deep.seed + i * 7919)));
  deep.dial = dial(deep.seed);
}

const side = e => (e.kind === 'player' ? 'wren' : e.kind === 'usher' ? 'guards' : e.kind === 'registrar' ? 'keeper'
  : e.kind === 'ally' || e.ally || (e.kind === 'resident' && !e.bot && (e.awake || e.dazed)) ? 'crew' : null);
function product(what, test) {
  let k = 1;
  for (const m of mods) if (m.what === what && test(m)) k *= m.mul;
  return k;
}
// How much of something a person has: 1 unless a call has changed it.
export function mod(e, what) {
  if (!mods.length) return 1;
  const who = side(e), k = product(what, m => m.ref === e || (!m.ref && m.who === who));
  return Math.min(4, Math.max(0.15, e.kind === 'registrar' ? Math.sqrt(k) : k));      // the Warden half resists
}
export const modOf = (who, what) => (mods.length ? Math.min(4, Math.max(0.15, product(what, m => !m.ref && m.who === who))) : 1);

const times = how => 'x' + how;
export function describe(c) { return `${c.name || NAMES[c.who]} · ${c.what} ${times(c.how)} · ${meaning(c.who, c.what)}`; }

/* ---------- noise: Lethe hears every knock ---------- */

let onTraced = () => {};
function noise(n) {
  deep.trace = Math.min(MAX_TRACE, deep.trace + n * modOf('tick', 'weight'));
  if (deep.trace < MAX_TRACE || deep.shut > 0) return false;
  deep.shut = 25 / modOf('tick', 'skin'); deep.trace = 45;
  mods = mods.filter(m => m.kept);                         // it sweeps away whatever was not nailed down
  onTraced();
  return true;
}
// Argus's own hacks on the street (src/hacks.js) are heard the same way. True if this one got the line cut.
export const raiseTrace = n => noise(n);
const CUT = () => `the line is cut. ${Nm.control} is listening for another ${Math.ceil(deep.shut)}s: let the city run`;

/* ---------- knocking, and breaking ---------- */

export const city = g => ({ slack: Math.floor(g.op.slack), door: Math.ceil(g.tempExit || 0) });
const show = v => (Array.isArray(v) ? '[' + v.join(', ') + ']' : String(v));
const whole = n => typeof n === 'number' && Number.isInteger(n) && Math.abs(n) <= 9999;

export function knock(x, g = G) {
  const w = deep.walls[deep.down];
  if (!w) return { no: 'there are no walls left' };
  if (deep.shut > 0) return { no: CUT() };
  const wantsList = deep.down === 2 || deep.down === 4;
  if (wantsList ? !(Array.isArray(x) && x.length <= 12 && x.every(whole)) : !whole(x)) return { no: `${WALLS[deep.down].name} wants ${w.shape}` };
  if (deep.down === 2 && !x.length) return { no: 'an empty page. It wants at least one number' };
  const at = city(g), y = w.answer(x, at);
  deep.knocks = deep.knocks.filter(k => w.live || show(k.x) !== show(x));
  deep.knocks.push(w.live ? { x, y, city: at } : { x, y });
  if (deep.knocks.length > 60) deep.knocks.shift();
  const traced = noise(1.5);
  save();
  return { x, y, text: `${show(x)} -> ${y}`, traced };
}

// What the wall will be asked when a key is tried: never the same set twice.
export function challenge(n = 24, roll = dice((Math.random() * 2 ** 32) >>> 0)) {
  const w = deep.walls[deep.down];
  return Array.from({ length: n }, (_, i) => {
    const x = w.ask(roll), c = { slack: roll.int(0, 100), door: i % 2 ? roll.int(1, 90) : 0 };
    return { x, city: c, want: w.answer(x, c), text: show(x) + (w.live ? ` (${Nm.hackTime} ${c.slack}, door ${c.door})` : '') };
  });
}
// run(test) gives { y } or { no }. One wrong answer and the wall holds.
export function tryKey(run) {
  const w = deep.walls[deep.down];
  if (!w) return { no: 'there are no walls left' };
  if (deep.shut > 0) return { no: CUT() };
  const tests = challenge();
  let right = 0;
  for (const t of tests) {
    const r = run(t);
    if (r.no) return { no: r.no, line: r.line };                // a key that does not run is not a wrong key
    if (r.y === t.want) { right++; continue; }
    deep.fails++;
    if (deep.fails % 4 === 0) deep.credits++;
    const traced = noise(14); save();
    return { ok: false, right, of: tests.length, miss: `asked ${t.text}, your key said ${r.y === null ? 'nothing' : Array.isArray(r.y) ? show(r.y) : r.y}, the wall wanted ${t.want}`, traced };
  }
  const wall = WALLS[deep.down];
  deep.down++; deep.knocks = []; deep.fails = 0; deep.keySrc = KEY_START;
  save();
  return { ok: true, right, of: tests.length, wall, n: deep.down };
}

// Someone who got out remembers what it was like from the inside.
export function hint() {
  const i = deep.down, w = WALLS[i];
  if (!w) return { no: 'there are no walls left' };
  if (deep.hints[i] >= w.hints.length) return { no: 'nobody knows any more than that' };
  if (deep.credits <= 0) return { no: 'nobody to ask. Each person Iris frees remembers one thing' };
  deep.credits--; deep.hints[i]++; save();
  return { text: w.hints[deep.hints[i] - 1] };
}

/* ---------- calling ---------- */

const sealed = c => NEEDS[c.what] > deep.down || ((c.how === 0.2 || c.how === 3) && deep.down < 5);
const lasts = () => (deep.down >= 5 ? 60 : 30) * modOf('tick', 'clock');

function apply(c, code, ref) {
  mods = mods.filter(m => m.kept || m.what !== c.what || (ref ? m.ref !== ref : m.ref || m.who !== c.who));
  mods.push({ who: c.who, ref: ref || null, what: c.what, mul: c.how, t: lasts(), total: lasts(), code });
}
const learned = (code, c, ok) => { deep.calls.set(code, ok ? { ok: true, who: c.who, what: c.what, how: c.how } : { ok: false, hits: c.hits, sealed: c.hits === 3 }); if (deep.calls.size > 200) deep.calls.delete(deep.calls.keys().next().value); save(); };

// What a call would do. Gives { no } when it does nothing, and says how close it was: that is the thread to pull.
export function look(code) {
  if (!deep.down) return { no: 'the deep calls are behind THE PORCH. Break it first' };
  if (deep.shut > 0) return { no: CUT() };
  if (!Number.isInteger(code) || code < 0 || code > 999) return { no: 'a deep call is three digits, 000 to 999' };
  const c = readCode(code);
  if (c.hits < 3) return { c, miss: `${write(code)}: nothing. ${c.hits} of 3 digits mean something` };
  if (sealed(c)) return { c, miss: `${write(code)}: all 3 digits mean something, but it is still behind a wall` };
  if (!meaning(c.who, c.what)) return { c, dud: true, miss: `${write(code)}: ${NAMES[c.who]} · ${c.what}. Nothing about them answers to that` };
  return { c };
}
export function poke(code) {
  const r = look(code);
  if (r.no) return r;
  if (r.miss) { learned(code, r.c, !!r.dud); const traced = noise(r.dud || r.c.hits === 3 ? 1 : 4); return { no: r.miss, traced }; }
  learned(code, r.c, true); apply(r.c, code); noise(3);
  return { c: r.c, text: `${write(code)} took: ${describe(r.c)} · ${Math.round(lasts())}s` };
}
// Let something loose in one person and see what it was. It may not be kind.
export const reaches = (e, who) => side(e) === who;
export const canSpill = e => (!deep.down ? 'the deep calls are behind THE PORCH. Break it first' : deep.shut > 0 ? CUT() : side(e) ? null : 'only someone awake can hold a power');
export function spill(e, roll = Math.random) {
  if (!deep.down) return { no: 'the deep calls are behind THE PORCH. Break it first' };
  if (deep.shut > 0) return { no: CUT() };
  const who = side(e), all = [];
  if (!who) return { no: 'only someone awake can hold a power' };
  for (const what of WHAT) for (const how of HOW) if (meaning(who, what) && !sealed({ what, how })) all.push({ who, what, how });
  const c = all[Math.floor(roll() * all.length)], code = codeFor(c.who, c.what, c.how);
  learned(code, c, true); apply(c, code, e); noise(3);
  return { c, text: `${write(code)} got into ${e.name || NAMES[who]}: ${describe({ ...c, name: e.name })} · ${Math.round(lasts())}s` };
}
// Nail a call down for good. One for every wall that has fallen.
export function keep(code) {
  const k = deep.calls.get(code);
  if (!k || !k.ok) return { no: `${write(code)} has never worked. You can only keep what you have made work` };
  if (!meaning(k.who, k.what)) return { no: 'there is nothing there to keep' };
  if (deep.kept.includes(code)) return { no: `${write(code)} is already kept` };
  if (deep.kept.length >= deep.down) return { no: `you can keep ${deep.down}, one for each wall down. !drop one first` };
  deep.kept.push(code); wear(); save();
  return { text: `${write(code)} is kept for good: ${describe(k)}` };
}
export function drop(code) {
  if (!deep.kept.includes(code)) return { no: `${write(code)} is not kept` };
  deep.kept = deep.kept.filter(c => c !== code); wear(); save();
  return { text: `${write(code)} let go` };
}
function wear() {
  mods = mods.filter(m => !m.kept);
  for (const code of deep.kept) { const c = readCode(code); if (c.hits === 3) mods.push({ who: c.who, ref: null, what: c.what, mul: c.how, t: Infinity, total: Infinity, code, kept: true }); }
}

/* ---------- each frame ---------- */

export function updateDeep(dt) {
  deep.trace = Math.max(0, deep.trace - 2.5 * dt);
  if (deep.shut > 0) deep.shut = Math.max(0, deep.shut - dt);
  if (!mods.length) return;
  for (const m of mods) m.t -= dt;
  mods = mods.filter(m => m.t > 0 && !(m.ref && m.ref.alive === false));
  if (mods.some(m => m.what === 'mend')) {
    for (const e of G.ents) {
      if (!e.alive || e.dying || e.ko > 0) continue;
      const k = mod(e, 'mend');
      if (k > 1) e.hp = Math.min(Math.max(e.hp, e.maxHp), e.hp + (k - 1) * 5 * dt); else if (k < 1) e.hp = Math.max(Math.min(e.hp, 1), e.hp - (1 - k) * 6 * dt);
    }
  }
}

/* ---------- keeping it between visits ---------- */

const disk = () => { try { return globalThis.localStorage || null; } catch { return null; } };
export function save() {
  try {
    const s = disk();
    if (s) s.setItem(KEY, JSON.stringify({ seed: deep.seed, down: deep.down, keySrc: deep.keySrc, knocks: deep.knocks, calls: [...deep.calls], kept: deep.kept, credits: deep.credits, hints: deep.hints, fails: deep.fails }));
  } catch { /* private windows, full disks */ }
}
export function initDeep({ traced, seed } = {}) {
  onTraced = traced || (() => {});
  mods = [];
  Object.assign(deep, { down: 0, keySrc: KEY_START, knocks: [], calls: new Map(), kept: [], credits: 0, hints: [0, 0, 0, 0, 0], fails: 0, trace: 0, shut: 0 });
  let d = null;
  try { const s = disk(); d = JSON.parse((s && s.getItem(KEY)) || 'null'); } catch { d = null; }
  if (seed === undefined && d && Number.isFinite(d.seed)) {
    seedAll(d.seed);
    deep.down = Math.min(5, Math.max(0, d.down | 0));
    if (typeof d.keySrc === 'string') deep.keySrc = d.keySrc;
    if (Array.isArray(d.knocks)) deep.knocks = d.knocks.filter(k => k && typeof k.y === 'number');
    if (Array.isArray(d.calls)) deep.calls = new Map(d.calls.filter(c => Array.isArray(c) && Number.isInteger(c[0]) && c[1]));
    if (Array.isArray(d.kept)) deep.kept = d.kept.filter(c => Number.isInteger(c)).slice(0, deep.down);
    if (Array.isArray(d.hints)) deep.hints = deep.hints.map((_, i) => Math.min(3, d.hints[i] | 0));
    deep.credits = Math.max(0, d.credits | 0); deep.fails = Math.max(0, d.fails | 0);
  } else seedAll(seed === undefined ? (Math.random() * 2 ** 32) >>> 0 : seed);
}
export const wakeDeep = () => wear();                        // the kept ones take hold once Argus is at his desk
export const scraps = () => { const w = deep.walls[deep.down]; return w ? w.scraps.map(x => ({ x, y: w.answer(x, { slack: 0, door: 0 }) })) : []; };
export const shapeNow = () => (deep.walls[deep.down] || {}).shape;
export const shown = show;
seedAll(1);

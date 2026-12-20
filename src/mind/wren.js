// What the Shades know about how Iris fights: an opponent model learned online.
// Each time she does something in a fight (strikes, kicks, dodges one way or another, uses Focus, stands still)
// it is counted against the situation she did it in: how far the nearest Shade was, whether a blow was loading
// at her (and whether its glint was showing), what she did last, and whether she was hurt. Counts decay, so old
// habits fade. Two memories: a long one (kept across sessions by the server) and a short one for this fight,
// which wins whenever it has seen enough: change your style and the Shades are fooled until they catch up.
// Plain arithmetic, no imports: the eval and the tests run it headless.

export const ACTIONS = ['strike', 'kick', 'dodgeL', 'dodgeR', 'dodgeB', 'dodgeIn', 'focus', 'palm', 'shoot', 'wait'];
const N = ACTIONS.length;
export const AI = Object.fromEntries(ACTIONS.map((a, i) => [a, i]));
export const DIST = ['c', 'm', 'f'];          // close (in a Shade's reach), mid (in her kick's), far
export const TELLS = ['n', 'w', 't'];         // no blow coming, a blow loading, its glint showing
export const HP = ['h', 'l'];
export const KEY_RE = new RegExp(`^[cmf]\\|[nwt]\\|(${ACTIONS.join('|')})\\|[hl]$`);
export const MAX_ROWS = DIST.length * TELLS.length * N * HP.length;     // 180: the whole space, so the save is bounded
const LONG = 0.97, SHORT = 0.78, ROW_CAP = 400;

export const ctxKey = (d, t, last, hp) => `${d}|${t}|${last}|${hp}`;
export const distBand = d => (d < 56 ? 'c' : d < 100 ? 'm' : 'f');

const table = () => ({ full: new Map(), dt: new Map(), last: new Map(), all: new Float64Array(N) });
export function makeModel() { return { long: table(), short: table(), n: 0, mix: new Float64Array(N), base: null }; }
// A new fight: a fresh short memory, and a note of what the long one expected, to tell a change of style by.
export function forgetShort(m) { m.short = table(); m.mix = new Float64Array(N); m.base = Float64Array.from(m.long.all); }

// Has she changed how she fights? This fight's moves, against what the long memory expected when it began: once
// enough are seen and the two mixes differ by more than `bar` (total variation, 0..1), it is a new style.
export function shifted(m, least = 10, bar = 0.45) {
  const a = m.mix, b = m.base;
  if (!b) return false;
  const na = sum(a), nb = sum(b);
  if (na < least || nb < 20) return false;
  let tv = 0;
  for (let j = 0; j < N; j++) tv += Math.abs(a[j] / na - b[j] / nb);
  return tv / 2 > bar;
}
// Her old habits fade at once, so this fight's evidence and what follows outweigh them.
export function fadeLong(m, f = 0.3) {
  const tb = m.long;
  for (const map of [tb.full, tb.dt, tb.last]) for (const r of map.values()) for (let j = 0; j < N; j++) r[j] *= f;
  for (let j = 0; j < N; j++) tb.all[j] *= f;
}

function bump(map, key, i, decay) {
  let row = map.get(key);
  if (!row) { row = new Float64Array(N); map.set(key, row); }
  for (let j = 0; j < N; j++) row[j] *= decay;
  row[i] = Math.min(ROW_CAP, row[i] + 1);
}
function add(tb, key, i, decay) {
  const [d, t, last] = key.split('|');
  bump(tb.full, key, i, decay); bump(tb.dt, d + '|' + t, i, decay); bump(tb.last, last, i, decay);
  for (let j = 0; j < N; j++) tb.all[j] *= decay;
  tb.all[i] += 1;
}

// She did `action` in situation `key`.
export function observe(m, key, action) {
  const i = AI[action];
  if (i === undefined || !KEY_RE.test(key)) return;
  add(m.long, key, i, LONG); add(m.short, key, i, SHORT); m.mix[i]++; m.n++;
}

const sum = r => { let s = 0; for (let j = 0; j < N; j++) s += r[j]; return s; };
// Smoothed from coarse to fine: what she does at all, then in this kind of moment, after this move, then exactly here.
function smooth(tb, key, prior, k) {
  const [d, t, last] = key.split('|');
  let p = prior;
  for (const row of [tb.all, tb.last.get(last), tb.dt.get(d + '|' + t), tb.full.get(key)]) {
    if (!row) continue;
    const n = sum(row);
    if (n <= 0) continue;
    const q = new Float64Array(N);
    for (let j = 0; j < N; j++) q[j] = (row[j] + k * p[j]) / (n + k);
    p = q;
  }
  return p;
}
const UNIFORM = new Float64Array(N).fill(1 / N);
export function predict(m, key) {
  if (!m) return UNIFORM;
  return smooth(m.short, key, smooth(m.long, key, UNIFORM, 2), 1.5);
}
export const pOf = (p, ...names) => names.reduce((s, a) => s + p[AI[a]], 0);
export const DODGES = ['dodgeL', 'dodgeR', 'dodgeB', 'dodgeIn'];

/* ---------- what the save holds: the long memory, rounded ---------- */

export function serialize(m) {
  const rows = {};
  for (const [k, r] of m.long.full) if (sum(r) > 0.05) rows[k] = Array.from(r, v => +v.toFixed(2));
  return { rows, n: Math.min(1e6, m.n) };
}
// Rebuilt from rows only. Anything that is not a known situation with ten sane counts is left out.
export function restore(o) {
  const m = makeModel();
  if (!o || typeof o !== 'object' || !o.rows || typeof o.rows !== 'object') return m;
  for (const [k, r] of Object.entries(o.rows).slice(0, MAX_ROWS)) {
    if (!KEY_RE.test(k) || !Array.isArray(r) || r.length !== N || !r.every(v => typeof v === 'number' && v >= 0 && v <= ROW_CAP)) continue;
    const [d, t, last] = k.split('|');
    const into = (map, key) => { let row = map.get(key); if (!row) map.set(key, row = new Float64Array(N)); for (let j = 0; j < N; j++) row[j] += r[j]; };
    m.long.full.set(k, Float64Array.from(r)); into(m.long.dt, d + '|' + t); into(m.long.last, last);
    for (let j = 0; j < N; j++) m.long.all[j] += r[j];
  }
  m.n = Number.isInteger(o.n) && o.n >= 0 ? Math.min(1e6, o.n) : 0;
  m.base = Float64Array.from(m.long.all);
  return m;
}

/* ---------- habits: what the model has learned, in the fixed words the panel and the coach use ---------- */

// Each habit with how sure the model is (0..1) and how much it has seen. Only the long memory counts here.
export function habits(m) {
  const tb = m.long, row = (map, k) => map.get(k) || new Float64Array(N);
  const share = (rows, names) => {
    let a = 0, n = 0;
    for (const r of rows) { n += sum(r); a += names.reduce((s, x) => s + r[AI[x]], 0); }
    return { v: n > 0 ? a / n : 0, n };
  };
  const loading = ['c', 'm'].map(d => row(tb.dt, d + '|w')), glint = ['c', 'm'].map(d => row(tb.dt, d + '|t'));
  const dodgeAll = new Float64Array(N); for (const r of [...loading, ...glint]) for (const a of DODGES) dodgeAll[AI[a]] += r[AI[a]];
  const nd = DODGES.reduce((s, a) => s + dodgeAll[AI[a]], 0);
  const dir = a => ({ v: nd > 0 ? dodgeAll[AI[a]] / nd : 0, n: nd });
  const low = [...tb.full].filter(([k]) => k.endsWith('|l')).map(([, r]) => r);
  const out = {
    'early-dodge': share(loading, DODGES), 'late-dodge': share(glint, DODGES),
    'dodge-left': dir('dodgeL'), 'dodge-right': dir('dodgeR'), 'dodge-back': dir('dodgeB'),
    'counter-strike': share(glint, ['strike']), 'kick-mid': share([row(tb.dt, 'm|n'), row(tb.dt, 'm|w'), row(tb.dt, 'c|n')], ['kick']),
    'focus-low': share(low, ['focus']), 'flurry': share([row(tb.last, 'strike')], ['strike']),
    'stands-still': share([tb.all], ['wait']), 'shoots': share([tb.all], ['shoot']),
  };
  return out;
}
// The strongest few, for the panel: only what has been seen often enough to mean something.
export function topHabits(m, n = 4) {
  const h = habits(m), bar = { 'focus-low': 0.12, 'shoots': 0.15, 'kick-mid': 0.3 };
  return Object.entries(h).filter(([k, x]) => x.n >= 6 && x.v >= (bar[k] ?? 0.45))
    .sort((a, b) => b[1].v - a[1].v).slice(0, n).map(([k, x]) => ({ habit: k, v: +x.v.toFixed(2), n: Math.round(x.n) }));
}

// How people in Elysium take in the street: a view cone with a little all-round awareness close in,
// eyes stopped by buildings, ears that are not. Things that happen are put on the bus as 'noise' and kept
// here for a moment, so each mind can pick them up on its own next thought.
import { G, listen } from '../state.js';
import { lineClear } from '../world.js';
import { Nm } from '../names.js';

export const MIND = { now: 0, seq: 0 };              // the minds' own clock: world seconds, slowed by bullet time like everything else

// What each kind of happening is. r: how far it carries as sound (0: you have to see it).
// sal: how much it sticks (0.3 or more and a witness reacts: someone running past is enough to turn a head). fear: how much it marks the place. odd: Lethe cannot explain it.
export const KINDS = {
  shot:     { r: 560, sal: 0.9, fear: 1, odd: false, say: 'a gunshot' },
  fight:    { r: 230, sal: 0.6, fear: 0.6, odd: false, say: 'a fight in the street' },
  crash:    { r: 320, sal: 0.6, fear: 0.4, odd: false, say: 'someone thrown into a car' },
  alarm:    { r: 380, sal: 0.45, fear: 0.2, odd: false, say: 'a car alarm' },
  theft:    { r: 0, sal: 0.5, fear: 0.3, odd: false, say: 'a pickpocket' },
  flee:     { r: 150, sal: 0.3, fear: 0.2, odd: false, say: 'someone running away' },
  wake:     { r: 220, sal: 0.8, fear: 0.3, odd: true, say: 'someone waking up' },
  vault:    { r: 0, sal: 0.55, fear: 0, odd: true, say: 'someone vaulting a car' },
  guardvault: { r: 0, sal: 0.6, fear: 0.3, odd: true, say: `a ${Nm.watcher} vaulting a car` },
  wallrun:  { r: 0, sal: 0.9, fear: 0.1, odd: true, say: 'someone running up a wall' },
  climb:    { r: 0, sal: 0.8, fear: 0, odd: true, say: 'someone climbing straight up a building' },
  leap:     { r: 0, sal: 0.9, fear: 0, odd: true, say: 'someone leaping across the street' },
  bullet:   { r: 0, sal: 0.85, fear: 0.2, odd: true, say: 'someone moving faster than the eye' },
};

// A short ring of recent happenings. Every mind thinks at least every half second, so two seconds is plenty.
const RING = 64, KEEP = 2;
export const events = [];
export function stir(kind, x, y, o = {}) {
  const K = KINDS[kind];
  if (!K || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const ev = { seq: ++MIND.seq, kind, x, y, t: MIND.now, who: o.who || null, r: o.r ?? K.r, sal: o.sal ?? K.sal, fear: K.fear, odd: K.odd, on: o.on || null,
    // Where it happened, fixed now: was it up on the roofs? A climb is seen from the street it starts in.
    roof: o.roof ?? !!(o.who && o.who.roof),
    practice: !!PRACTICE.open && inPractice(o.who) };      // (what Iris or a practice Watcher does: a real Watcher's blow is real)
  events.push(ev);
  if (events.length > RING) events.shift();
  return ev;
}
listen('noise', (kind, x, y, o) => stir(kind, x, y, o));

/* ---------- practice: seen in the moment, never kept ---------- */

// A replay or a Trial (src/mastery.js begin to its end) never changes the story, and that includes the street: what
// Iris (or a practice Watcher) does meanwhile turns heads, but nobody remembers it, passes it on or reports it. Its
// events are tagged (ev.practice), and the run's span of the minds' clock is kept, so a report that was already on its
// way, or lands after the run is over, is turned away too (src/mind/tally.js report, src/civic.js civicReport).
// hurt: real people Iris struck in a run, and the health they had before it (src/agents.js onHit): given back at its end.
export const PRACTICE = { open: null, spans: [], hurt: new Map() };
const inPractice = e => !!e && (e === G.player || !!e.trial || !!e.lesson || !!e.replay);
export function practiceBegin() { if (!PRACTICE.open) PRACTICE.open = { t0: MIND.now }; }
export function practiceEnd() {
  const o = PRACTICE.open;
  if (!o) return;
  PRACTICE.open = null;
  for (const [a, hp] of PRACTICE.hurt) a.hp = Math.max(a.hp, hp);
  PRACTICE.hurt.clear();
  PRACTICE.spans.push({ t0: o.t0, t1: MIND.now });
  if (PRACTICE.spans.length > 8) PRACTICE.spans.shift();
}
// Was the minds' clock at t inside a run? (A span older than any memory lasts, or from before the clock was reset by a
// new game, says nothing.)
export function practiceAt(t) {
  if (!Number.isFinite(t)) return false;
  const now = MIND.now, o = PRACTICE.open;
  if (o && o.t0 <= now + 1e-6 && t >= o.t0 - 1e-6) return true;
  return PRACTICE.spans.some(s => s.t0 <= now + 1e-6 && t >= s.t0 - 1e-6 && t <= s.t1 + 1e-6);
}
// An episode about Iris from practice: tagged when it was seen, or dated inside a run.
export const practiceEp = ep => !!ep && (!!ep.practice || (ep.who === 'player' && practiceAt(ep.t)));

/* ---------- who is near whom: a coarse grid, rebuilt once a frame ---------- */

const CELL = 128;
const grid = new Map();
const key = (cx, cy) => cx * 4096 + cy;
export function rebuild(list) {
  for (const b of grid.values()) b.length = 0;
  for (const e of list) {
    if (!e.alive || e.dying || e.away) continue;
    const k = key(Math.floor(e.x / CELL), Math.floor(e.y / CELL));
    let b = grid.get(k); if (!b) grid.set(k, b = []);
    b.push(e);
  }
}
// Calls fn for everyone filed within r of (x, y), nearest cells first is not promised.
export function near(x, y, r, fn) {
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL);
  for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
    const b = grid.get(key(cx, cy)); if (!b) continue;
    for (const e of b) if (Math.abs(e.x - x) <= r && Math.abs(e.y - y) <= r && fn(e) === false) return;
  }
}

/* ---------- eyes and ears ---------- */

export const SIGHT = 280, NEAR = 64, CONE = Math.cos(1.25);      // about seventy degrees each side of straight ahead
// Can a see the spot (or person) b? Close by, anyone notices. Further off it has to be in front of them,
// in range and not behind a building. Nobody in Elysium looks up: someone on a roof is only seen fairly close.
export function sees(a, b, range = SIGHT) {
  if (!a || !b || a === b) return false;
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  const reach = b.roof && !a.roof ? Math.min(range, 140) : range;
  if (d > reach) return false;
  if (d > NEAR) {
    const f = a.facing || 0;
    if ((dx * Math.cos(f) + dy * Math.sin(f)) / (d || 1) < CONE) return false;
  }
  return lineClear(a, b);
}
// Hearing goes through walls; it only needs to be loud enough at that distance.
export const hears = (a, ev) => ev.r > 0 && Math.hypot(ev.x - a.x, ev.y - a.y) <= ev.r;

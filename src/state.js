// Shared game state. Everything that more than one module needs lives here.
import { Nm, poss } from './names.js';
import { sayLine } from './pace.js';
export const G = {
  t: 0, ts: 1, wt: 0,          // wt: the world's own clock. It slows in bullet time and stops when a blow lands.
  started: false,
  idle: 0,                     // a still screen's frame rate (src/main.js idleRate), 0 in play: the speed watcher ignores those frames
  ents: [], residents: [], ushers: [], byId: new Map(),
  extras: [],                  // passers-by near Iris (src/extras.js): not people of the story, never saved
  player: null, oda: null, registrar: null, wardenWait: false,
  feed: [], fx: [], floaters: [], heat: new Map(),
  shake: 0, hitstop: 0, slow: false,
  cam: { x: 0, y: 0 }, view: { w: 0, h: 0 }, Z: 1.5, dpr: 1,
  stage: 0, woken: 0, goal: 6, pop: 0, glitchLv: 0, unlocked: false,
  dialog: null, tallyLine: null, objective: '', hint: null,
  seams: [], seamT: 0, stutter: 0, won: false, usherKills: 0,
  realm: 'sim', fade: null, bleed: 0, weak: false,
  freed: [], pending: [], strikes: 0, over: null,
  clues: [], dreamed: false, thought: null, crackIn: 0,
  shots: [], rank: 0, doubt: null, banner: null, help: false, raid: null, allies: [], allyCd: 0,
  // Argus, the operator: stays in the real world and watches Iris's back.
  control: 'wren', hold: 0, scramble: 0, tempExit: 0,
  op: { unlocked: false, auto: true, x: 96, y: 770, carrying: false, down: 0, fetchT: 0, slack: 60, slackMax: 100, slots: 2 },
  // Acts inside stage 4, the resident being defended, things Argus has marked, and whether the loom editor is open.
  act: 1, stand: null, marks: [], code: false,
  on: {},
  // Where a spot on the map lands on screen, and back. The 3D view replaces both.
  is3d: false,
  // The 3D camera: which way it looks across the map (radians, 0 = east, -pi/2 = north). Movement keys follow it.
  camYaw: -1.1,
  toScreen: (x, y) => ({ x: (x - G.cam.x) * G.Z, y: (y - G.cam.y) * G.Z }),
  toWorld: (sx, sy) => ({ x: G.cam.x + sx / G.Z, y: G.cam.y + sy / G.Z }),
};

// The bus: how modules tell each other what happened without importing each other.
const listeners = new Map();
export function listen(name, fn) {
  if (!listeners.has(name)) listeners.set(name, []);
  listeners.get(name).push(fn);
}
export function emit(name, ...args) {
  const fns = listeners.get(name);
  if (!fns) return;
  for (const fn of fns.slice()) {
    try { fn(...args); } catch (err) { console.error(`bus '${name}' listener failed`, err); }
  }
}

export function feed(text, tone = 'info') {
  // The same line again while it is still the newest (a script that fires each tick: "Max: Holding them. Move!" four
  // times, Batch C QA): one row, kept fresh, with a count, not a stack of copies.
  const top = G.feed[0];
  if (top && top.text === text && G.t - top.t < 20) { top.t = top.born = G.t; top.n = (top.n || 1) + 1; top.tone = tone; top.shownAt = null; top.gone = false; top.seenT = 0; return; }
  G.feed.unshift({ text, tone, t: G.t });
  if (G.feed.length > 7) G.feed.pop();
}

// The street's own small news (a row, a theft, a passer-by's remark): only while Iris is there to hear it. In the
// Hall it is dropped, not kept: "Bas swung at Amara" is stale by the time she is back (Batch E2). Max at the console
// still sees the street, so he still gets it; stood up in the Hall he does not (QA d2e2).
export const streetHeard = () => G.realm !== 'real' || (G.control === 'tick' && !!G.watch);
// And it is background (Batch H: 37 such rows in a run buried the lines that mattered, in a feed that keeps 7): none
// while she defends someone, walks someone out, reads a banner or talks; otherwise one row in AMBIENT_GAP seconds. A
// loss ('bad': someone disconnected) is never background.
export const AMBIENT_GAP = 20;
let ambientT = -1e9;
export const ambientHushed = () => !!(G.stand || G.dialog || (G.banner && G.t - G.banner.t0 < (G.banner.life || 6)) || G.residents?.some(r => r.follow && !r.out && r.alive));
export function streetFeed(text, tone = 'info') {
  if (!streetHeard()) return false;
  if (tone !== 'bad') {
    if (G.t < ambientT) ambientT = -1e9;                 // (a new story: the clock started again)
    if (ambientHushed() || G.t - ambientT < AMBIENT_GAP) return false;
    ambientT = G.t;
  }
  feed(text, tone); return true;
}

// opts (src/pace.js): now (about this moment: it waits PACE.now seconds at most), dl (its own wait), while (a test:
// the line is dropped once it no longer holds), urgent (never waits).
export function tally(text, dur = 7, opts = null) {
  return sayLine('tallyLine', { text, until: G.t + dur, ...opts });
}

// Lethe runs on the minds of sleeping residents: every one you wake slows it down.
export const compute = () => 1 - 0.45 * G.glitchLv;

// Everyone who gets out takes a job at the camp, decided by what kind of person they are.
export const ROLE = { kind: 'forager', timid: 'lookout', 'hot-tempered': 'fighter', greedy: 'fixer' };
export const ROLE_DOES = {
  forager: 'the camp crate fills faster',
  lookout: 'Drones in the Hall see less far',
  fighter: 'press {fighter} and they log in to fight beside you',
  fixer: `${poss(Nm.max)} ${Nm.hackTime} refills faster, and the camp gets blankets`,
  medic: 'the sick get treated, and so does your own body',
  cook: 'the tins go further',
};
// The camp's skills (src/camp.js): the four jobs by temperament, plus the medic and the cook. The six named sleepers
// have their own, whatever their temperament (camp design §2).
export const SKILLS = ['forager', 'lookout', 'fighter', 'fixer', 'medic', 'cook'];
export const AUTHORED_SKILL = { cass: 'forager', nico: 'cook', ines: 'medic', bas: 'fixer', elias: 'fighter', mira: 'lookout' };
export const skillOf = (a, trait) => AUTHORED_SKILL[a.authored] || ROLE[trait] || 'forager';
// Only the people who can work count: not the sick, nor anyone who has gone back to their cot (src/camp.js sets idle).
export const roleCount = role => { let n = 0; for (const r of G.freed) if (r.role === role && !r.idle) n++; return n; };

// Iris's own thoughts: the only guide she has before anyone explains anything.
// opts as tally's; a fight tip is { now: true, tip: true }: shown before the voices, or dropped within PACE.tip seconds.
export function think(text, dur = 8, opts = null) { const l = sayLine('thought', { text, until: G.t + dur, ...opts }); feed(text, 'think'); return l; }

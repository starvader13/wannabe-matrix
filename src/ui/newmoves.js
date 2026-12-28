// The "new moves" strip (Batch H stream A, from the onboarding audit): the quiet screen hides the key list from step 4,
// which is just when the most keys are given (Max, his hacks, Focus, Stop, the palm, the wall kick, the car vault, the
// pistol). Each newly given key stays as one small chip at the foot of the screen, "{STOP}  Stop · new", until it has
// been used USES times (or has stood there LIFE seconds), at most SHOWN at once, the newest first. Nothing else is
// added to the screen: the chips take the place the key list had (src/ui/notices.js controls).
//
// Saved in the story's flags as G.story.mv: one letter per move (its place in MOVES) and how many uses it has had.
import { G, listen } from '../state.js';
import { Nm } from '../names.js';
import { HACKS, hackAt, unlocked } from '../hacks.js';

export const USES = 3, SHOWN = 3, LIFE = 180;
const hack = n => { const id = hackAt(n), h = id && HACKS[id]; return h ? h.short.charAt(0) + h.short.slice(1).toLowerCase() : `Hack ${n}`; };
// id, the chip's words (tokens are drawn as the device's keys), when it is given, and the bus event that uses it.
// (Given in the same moment, as a save from before the strip is read, the later in this list counts as newer.)
export const MOVES = [
  { id: 'max', chip: () => `{tick}  ${Nm.max}`, open: () => !!G.op?.unlocked, on: 'switch', ok: side => side === 'max' },
  ...[1, 2, 3, 4, 5, 6].map(n => ({ id: 'ask' + n, chip: () => `{ASK${n}}  ${hack(n)}`, open: () => !!G.op?.unlocked && unlocked(hackAt(n)), on: 'asked', ok: m => Number(m) === n })),
  { id: 'focus', chip: () => '{FOCUS}  Focus', open: () => G.rank >= 1, on: 'focus', ok: v => !!v },
  { id: 'flykick', chip: () => '{DODGE} then {STRIKE}  Flying kick', open: () => G.rank >= 2, on: 'landed', ok: k => k === 'flykick' },
  { id: 'wallkick', chip: () => '{DODGE} into a wall  Wall kick', open: () => G.rank >= 2 && (G.story?.rank2 | 0) >= 1, on: 'wallKick' },
  { id: 'carvault', chip: () => 'Hold {RUN} at a car  Car vault', open: () => G.rank >= 2 && (G.story?.rank2 | 0) >= 2, on: 'vault', ok: a => !!a?.len },
  { id: 'palm', chip: () => 'Hold {STRIKE}  Palm strike', open: () => G.rank >= 3, on: 'landed', ok: k => k === 'palm' },
  { id: 'stop', chip: () => '{STOP}  Stop', open: () => G.rank >= 4, on: 'stop' },
  { id: 'shoot', chip: () => '{SHOOT}  Shoot', open: () => !!G.player?.hadGun && G.player.ammo > 0, on: 'shot' },
];
const CODE = 'abcdefghijklmnopqrstuvwxyz';

// { id: { uses, t (seconds on screen), since (when it was given) } }, for this visit; read from and written to G.story.mv.
const NM = { moves: {}, word: null };
function load() {
  const w = typeof G.story?.mv === 'string' ? G.story.mv : '';
  if (NM.word === w) return;
  NM.moves = {};
  // (After the uses, how long it has stood on screen, in tens of seconds: a reload does not give a chip its time again.)
  for (const [, c, n, t] of w.matchAll(/([a-z])(\d)(?:\.(\d{1,2}))?/g)) { const m = MOVES[CODE.indexOf(c)]; if (m) NM.moves[m.id] = { uses: +n, t: +n >= USES ? LIFE : Math.min(LIFE, (+t || 0) * 10) }; }
  NM.word = w;
}
function save() {
  const w = MOVES.map((m, i) => { const s = NM.moves[m.id]; if (!s) return ''; const t = Math.min(18, Math.floor(s.t / 10)); return CODE[i] + Math.min(USES, s.uses) + (t && s.uses < USES ? '.' + t : ''); }).join('');
  NM.word = w;
  if (G.story) G.story.mv = w;
}
const done = s => s.uses >= USES || s.t >= LIFE;

// Once per frame (src/story.js): a move given now gets its chip. A save from before the strip marks what is already
// given as known only once she has had it a while: a chip shows for it all the same.
export function updateNewMoves() {
  if (!G.story || G.stage < 4 || G.realm !== 'sim') return;
  load();
  let changed = false;
  for (const m of MOVES) if (!NM.moves[m.id] && m.open()) { NM.moves[m.id] = { uses: 0, t: 0, since: G.t }; changed = true; }
  if (changed) save();
}
// The chips standing now, newest first, at most SHOWN: [{ id, text }].
// (None while a replay or a Trial is on, src/mastery.js: practice is not the story, and its cues, "Tab Max · new",
// are the story's. They are there again, as they were, when the run ends.)
export function newMoves() {
  if (!G.story || G.stage < 4 || G.mastery?.run) return [];
  load();
  return MOVES.map((m, i) => ({ m, i, s: NM.moves[m.id] })).filter(x => x.s && !done(x.s) && x.m.open())
    .sort((a, b) => (b.s.since ?? 0) - (a.s.since ?? 0) || b.i - a.i).slice(0, SHOWN).map(x => ({ id: x.m.id, text: x.m.chip() + ' · new' }));
}
// The chips were on screen for dt seconds.
export function shownFor(dt, list = newMoves()) {
  if (G.lessons?.busy) return;                      // (a replay or a Trial leaves the story as it was)
  let gone = false;
  for (const c of list) { const s = NM.moves[c.id], was = Math.floor(s.t / 10); s.t += dt; if (done(s) || Math.floor(s.t / 10) !== was) gone = true; }
  if (gone) save();
}
// A save from before the strip (no mv at all), read back on Continue: what she had then is known, no chip for it
// (Max only once she has played him).
export function seedKnown() {
  if (!G.story || typeof G.story.mv === 'string' || G.stage < 4) return;
  NM.moves = {}; NM.word = null;
  for (const m of MOVES) if (m.open() && (m.id !== 'max' || G.tips?.switched)) NM.moves[m.id] = { uses: USES, t: LIFE };
  if (Object.keys(NM.moves).length) save();
}
function used(id) {
  if (!G.story || G.lessons?.busy) return;          // (a replay or a Trial leaves the story as it was: src/mastery.js)
  load();
  const s = NM.moves[id];
  if (!s || s.uses >= USES) return;
  s.uses++;
  save();
}
for (const m of MOVES) listen(m.on, (...a) => { if (!m.ok || m.ok(...a)) used(m.id); });
export const resetNewMoves = () => { NM.moves = {}; NM.word = null; };

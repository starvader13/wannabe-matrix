// Lethe's hold. Everyone asleep in Elysium has a mind of their own and lives their own day (src/mind), and Lethe
// is behind every one of them. Most of the time it lets them run. When it pays attention, its hand shows:
//   the look   everyone nearby stops in the same instant and turns to where Lethe believes Iris is, then goes back
//              to exactly what they were doing. One of them says what Lethe would say.
//   steering   while its attention is high it stops whoever is nearest and makes them watch her: its eyes are people.
//   slipping   someone with two marks of doubt is half out of its hold. They do not turn, cannot be steered, and
//              tell it nothing (mind/tally.js). Who misses the beat is who is closest to waking.
import { G, feed, think, emit } from './state.js';
import { dist, clamp } from './util.js';
import { live } from './combat.js';
import { lineClear } from './world.js';
import { known, slipping } from './mind/tally.js';
import { Nm, poss } from './names.js';
import { inStepExtras } from './extras.js';

const BUSY = ['fight', 'flee', 'report', 'steal'];
// What Lethe says with someone else's mouth.
const VOICE = [
  'There you are, Iris.',
  'Lovely afternoon. Do stay where I can see you.',
  'You look tired, Iris. Shall I take it from here?',
  'We were just talking about you.',
  'Nobody is cross with you. Come and sit down.',
];

// How hard Lethe is looking for Iris, 0 to 1: its attention meter, which is also how firmly it steers the street.
export const attention = () => clamp((G.heat.get('player') || 0) / 90, 0, 1);
const held = a => live(a) && !a.away && !a.awake && !a.dazed && !a.kin && !BUSY.includes(a.act.type);

export function initGrip() { G.grip = { lookT: -99, n: 0, missed: [], was: 0, steerT: 0, told: false }; }

// Everyone within r of Iris turns at once to face `at` (where Lethe thinks she is, unless told otherwise), holds
// for dur seconds, and then carries on. Someone with one mark of doubt is a beat late; with two, they miss it.
export function look({ at = null, r = 330, dur = 1.3, speak = true } = {}) {
  const p = G.player, g = G.grip || (initGrip(), G.grip);
  const pt = at || known('player', 40) || p;
  let n = 0, mouth = null; const missed = [];
  for (const a of G.residents) {
    if (!held(a) || dist(a, p) > r) continue;
    if (slipping(a)) { missed.push(a); continue; }
    const late = (a.doubt | 0) === 1 ? 0.35 : 0;
    a.inStep = { from: G.t + late, until: G.t + late + dur, at: { x: pt.x, y: pt.y } };
    a.lookAt = a.inStep.at; a.lookUntil = a.inStep.until;
    n++;
    if (!mouth || dist(a, p) < dist(mouth, p)) mouth = a;
  }
  inStepExtras(pt, r, dur, 0);                     // the passers-by turn with them (src/extras.js)
  g.lookT = G.t; g.n = n; g.missed = missed;
  if (n >= 2) {
    // The first time, Iris works out for herself what she just saw.
    if (!g.told && G.stage >= 2) {
      g.told = true;
      think(missed.length ? `They all turned at once, to where ${Nm.control} thinks you are. All but ${missed[0].name}.` : `They all turned at once. Not to you: to where ${Nm.control} thinks you are. Then they went back to their day.`, 9);
    } else if (missed.length && dist(missed[0], p) < 260) feed(`${n} people turned in step. ${missed.map(a => a.name).slice(0, 2).join(' and ')} did not: ${Nm.control} is losing its hold there.`, 'good');
    if (speak && mouth && dist(mouth, p) < 240) {
      G.floaters.push({ x: mouth.x, y: mouth.y, up: 34, owner: mouth, text: 'IN STEP', t: 0, life: 1.2 });
      feed(`${mouth.name}, in ${poss(Nm.control)} voice: "${VOICE[(n + missed.length + (G.t | 0)) % VOICE.length]}"`, 'warn');
    }
  }
  emit('look', n, missed);
  return { n, missed };
}

// Asked once a frame for each resident: true while Lethe has them standing in step (they do nothing else).
export function inStep(a) {
  const s = a.inStep;
  if (!s) return false;
  if (G.t >= s.until || a.awake || a.dazed || a.away) { a.inStep = null; return false; }
  if (G.t < s.from) return false;
  // Someone filming turns only their head: the phone stays pointed where the fight was (src/street.js).
  // (In the flat view there is no head to turn on its own: the whole body turns, as before.)
  if (!(a.act.type === 'watch' && a.act.style === 'film' && G.is3d)) a.facing = Math.atan2(s.at.y - a.y, s.at.x - a.x);
  a.moving = false;
  return true;
}

// Who is being made to watch her right now, for the label over their head.
export const steered = a => (a.steered || 0) > G.t && a.act.type === 'watch';

export function updateGrip(dt) {
  const p = G.player, g = G.grip || (initGrip(), G.grip);
  if (G.realm !== 'sim' || !p || p.away || G.stage < 2) { g.was = 0; return; }
  const heat = G.heat.get('player') || 0;
  // Attention crossing the line that brings Shades: the street turns to look first.
  if (g.was < 30 && heat >= 30 && G.t - g.lookT > 25 && !G.beat) look();
  g.was = heat;
  // High attention: Lethe stops the nearest person it still holds and points their eyes at her.
  if (G.stage < 4 || attention() < 0.66 || p.ko > 0) return;
  g.steerT -= dt;
  if (g.steerT > 0) return;
  g.steerT = 2.5;
  let best = null;
  for (const a of G.residents) {
    if (!held(a) || slipping(a) || a.inStep || a.act.type === 'watch' || (a.act.type === 'chat' && a.act.phase === 'do') || a.mind?.dir) continue;
    const d = dist(a, p);
    if (d < 240 && (!best || d < dist(best, p)) && lineClear(a, p)) best = a;
  }
  if (!best) return;
  best.act = { type: 'watch', other: p, t: 3.5, age: 0, phase: 'do' }; best.path = null;
  best.steered = G.t + 3.5;
}

// What Lethe knows, and how it found out. Lethe is not all-seeing: it sees through the people it plays.
// A sleeper who notices Iris tells it; a Shade who sees her tells the others. Shades are sent to where she was
// reported, which is not always where she is. Shots are the exception: Lethe hears every one.
import { G, tally as tallySay } from '../state.js';
import { MIND, KINDS, practiceEp } from './senses.js';

export const BOARD = new Map();                  // who -> { x, y, t, by, exact }
export const reports = [];                       // the last few, for the map and the tests

export function known(id, maxAge = Infinity) {
  const k = BOARD.get(id);
  return k && MIND.now - k.t <= maxAge ? k : null;
}
// Newer news wins. Something seen a minute ago and only passed on now is still a minute old.
export function tell(id, x, y, t, by = null, exact = false) {
  const k = BOARD.get(id);
  if (k && k.t > t) return k;
  const n = { x, y, t, by, exact };
  BOARD.set(id, n);
  return n;
}
// Doubt is a person slipping out of Lethe's hold. At two marks it no longer has their eyes or their feet:
// they do not report her, do not turn with the others, and cannot be steered. A Shade beaten out of someone does the same.
export const slipping = a => !!a && !a.bot && ((a.doubt | 0) >= 2 || !!a.cracked);
export function forgetAll() { BOARD.clear(); reports.length = 0; }

// A sleeper (or a stand-in) tells Lethe what they saw. Before the hunt begins it is only talk;
// from stage 4 it is how Shades are sent.
let quipT = -99;
const QUIP = [
  n => `${n} says you were doing something odd, Iris. I told them they must have imagined it.`,
  n => `${n} mentioned you. People notice things, you know. I notice what they notice.`,
  n => `I hear you have been showing off. ${n} was quite upset. Shall I take it from here?`,
];
export function report(a, ep, heat) {
  if (G.scramble > 0) return false;              // Argus has Lethe's eyes full of static
  if (practiceEp(ep)) return false;               // practice (a replay, a Trial) is nobody's business: src/mind/senses.js
  const r = { by: a.id, name: a.name, what: ep.what, x: ep.x, y: ep.y, t: ep.t, at: MIND.now };
  reports.push(r); if (reports.length > 12) reports.shift();
  if (ep.who === 'player') {
    tell('player', ep.x, ep.y, ep.t, a.id);
    const hunted = G.ushers.some(u => u.target === G.player && !u.leaving && u.alive);
    // Odd things raise Lethe's interest; plain sightings only steer Shades who are already out.
    if (G.stage >= 4 && !G.stand && !hunted && KINDS[ep.what]?.odd && heat) heat(G.player, 9, ep);     // heat, and the reported spot, not her real one
    if (G.stage >= 1 && G.stage < 4 && KINDS[ep.what]?.odd && MIND.now - quipT > 90 && !(G.tallyLine && G.t < G.tallyLine.until)) {
      quipT = MIND.now; tallySay(QUIP[reports.length % QUIP.length](a.name), 7);
    }
  }
  return true;
}

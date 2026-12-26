// Iris's dodge, as the body shows it (owner, 2026-12-26: the old one was a mushy duck with a forward bow whichever
// way she went, the feet dragged along under the dash, and a pop going in and out of the run).
//
// The dodge itself is the game's (src/player.js, src/traversal.js DODGE: a fifth of a second, the same ground and
// the same i-frames as ever). What is drawn over it is a short, sharp evasion in three beats:
//   push   the foot away from the dodge stays where it was on the pavement and drives; head and shoulders go first,
//   skim   both shoes off the ground through the low hop, the far leg gathering under her, the near leg reaching,
//   catch  the near shoe lands where she will stop and holds there, and the body settles over it (the recovery).
// Directional, in her own frame: to a side she leans and steps that way (the slip of a fighter, eyes on the foe);
// straight back is a lean-back step; forward, on the run, a low burst whose landing shoe is the run's next plant, so
// the stride goes straight on out of it. The recovery is the body's own (REC seconds, slower in bullet time); the game
// is already free to act again under it.
import { angDiff } from '../util.js';
import { smooth } from './motion.js';

export const REC = .26;            // seconds the body takes to settle after the dodge's own clock ends (at full speed)
export const PUSH_OFF = .12;        // the push shoe leaves the pavement at this fraction of the dodge
export const TOUCH = .9;           // ... and the near shoe is down again at this one

// Keep b.dg in step with the game: a fresh dodge, its clock, then the recovery; anything that takes the body over
// (a blow, a hit, a fall, a wall, a leap, a vault, the bullet-time evade) ends it at once.
export function dodgeTrack(b, s, dt) {
  const m = b.motion, p = m.p;
  if (!p.runner) return b.dg = null;
  let d = b.dg;
  const cut = s.blow || s.newHit || s.reaction || s.down || s.reset || s.evade != null || s.wall != null ||
    s.leap != null || s.vault != null || s.drop != null || s.climb != null;
  if (s.dodge && !cut) {
    const u = s.dodgeU ?? 0;
    if (!d || d.r != null || u < d.u - 1e-6) {
      const dir = s.dodgeDir ?? m.yaw, rel = angDiff(dir, m.yaw);
      d = b.dg = { u, r: null, dir, left: Math.sin(rel), fwd: Math.cos(rel), lead: m.lead, fresh: true, landed: false };
    } else d.fresh = false;
    d.u = u; d.dir = s.dodgeDir ?? d.dir; d.rest = s.blocked ? 0 : s.dodgeRest ?? 0; d.blocked = !!s.blocked;
    d.floor = s.dodgeFloor;
  } else if (d) {
    if (cut || s.dodge) return b.dg = null;
    d.fresh = false;
    if (d.r == null) { d.r = 0; d.u = 1; d.rest = 0; }
    d.r += dt*(s.gaitClock || 1)/REC;
    if (d.r >= 1) return b.dg = null;
  }
  if (d) {
    d.moving = m.moving;
    // How the shoes are shared with the stride (src/anim/ik.js dodgeFeet): all hers through the dodge, handed back
    // to the run quickly when she runs on, slowly when she stands and settles.
    d.w = d.r == null ? 1 : 1-smooth(0,.45,d.r)*d.moving-smooth(.55,1,d.r)*(1-d.moving);
  }
  return d;
}

// The shape of the body over the dodge: how far over she is (head first, the hips after), the push's and the catch's
// give in the knees, and the lean that carries on over the planted shoe as she stops.
export function dodgeShape(d, out = {}) {
  const u = d.r == null ? d.u : 1, r = d.r ?? 0;
  out.head = d.r == null ? smooth(0,.3,u) : 1-smooth(.12,1,r);
  out.body = d.r == null ? smooth(.04,.5,u) : 1-smooth(0,.85,r);
  out.push = d.r == null ? Math.sin(Math.PI*smooth(0,PUSH_OFF+.1,u)) : 0;
  out.catch = d.r == null ? .3*smooth(.7,1,u) : r < .25 ? .3+.7*smooth(0,.25,r) : 1-smooth(.25,.8,r);
  out.carry = d.r == null ? 0 : Math.sin(Math.PI*smooth(0,.75,r));
  return out;
}

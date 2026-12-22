// Iris on a building's face: the climb up to a roof, and the short wall run she kicks off. There is no captured
// climbing, so the body is the sprint capture and a few held poses (src/anim/layers.js), and the hands and feet are
// put on the wall and the coping by IK (src/anim/ik.js wallFeet, src/anim/contact.js). This file is the one schedule
// all three read, so a foot lands on the wall in the same frame the body pushes off it.
import { CLIMB, climbHeight, wallRise, WALL } from '../traversal.js';
import { smooth } from './motion.js';

// How much of each part of the climb is showing at u.
// run: the strides up the face. reach: the arms going up for the coping and holding it. tuck: knees up under her
// while she hangs and pulls. crouch: low on the coping before she steps down onto the roof. lean: the body angled
// out from the face while she runs up it (radians). bow: the chest over the coping as she pulls (radians).
export function climbPose(u, out = {}) {
  const C = CLIMB;
  out.run = smooth(0,.1,u)*(1-smooth(C.catch-.1,C.catch,u));
  out.reach = smooth(C.catch-.16,C.catch-.02,u)*(1-smooth(C.over-.07,C.over+.03,u));
  // Coming over the coping the body folds down over the hands into a crouch.
  out.fold = smooth(C.hang+.08,C.over,u)*(1-smooth(C.over,C.over+.08,u));
  out.tuck = smooth(C.catch-.02,C.hang+.05,u)*(1-smooth(C.over-.05,C.over+.03,u));
  out.crouch = .6*smooth(C.over-.07,C.over+.01,u)*(1-smooth(.88,.97,u));
  // Off the coping: one long step down onto the roof.
  out.step = smooth(C.over+.02,C.over+.08,u)*(1-smooth(.95,1,u));
  out.stepU = smooth(C.over+.02,1,u);
  out.lean = .3*smooth(C.plant-.04,C.plant+.08,u)*(1-smooth(C.catch-.12,C.catch,u));
  out.bow = .62*smooth(C.hang,C.over,u)*(1-smooth(C.over+.02,1,u));
  out.load = Math.sin(Math.PI*smooth(0,C.plant+.02,u))*(1-smooth(C.plant-.02,C.plant+.04,u));
  return out;
}

// A foot on the face: which steps are whose, when each is loaded, and the height it was put down at.
// rise(u): the root's height; steps: how many; from, to: the part of the clock the strides fill.
// Returns the weight (0 in the air) and where the shoe is pinned, in tiles over where the climb started.
function onFace(u, sign, rise, steps, from, to, reach) {
  let best = 0, y = 0;
  for (let i = 0; i < steps; i++) {
    if ((i % 2 ? -1 : 1) !== sign) continue;
    // Each stride: down onto the wall a little before its push begins, loaded through the push, then peeled off.
    const a = from+(to-from)*i/steps, b = from+(to-from)*(i+.5)/steps;
    const w = smooth(a-.06,a,u)*(1-smooth(b-.03,b+.04,u));
    if (w > best) { best = w; y = rise(a)+reach; }
  }
  return { w: best, y };
}

// The shoe of one side on the face while she runs up it to the coping (the lead foot first).
export function climbFoot(u, sign, top, steps) {
  const C = CLIMB, rise = v => climbHeight(v, top);
  const f = onFace(u, sign, rise, steps, C.plant, C.catch, .34);
  // The first plant comes off the pavement onto the wall from a standstill: the lead foot goes up as she loads.
  if (sign > 0 && u < C.plant+.06) f.w = Math.max(f.w, smooth(.01,C.plant-.03,u)), f.y = .42;
  return f;
}

// The wall run: three steps up the face, the last one held as she coils, both feet on it, for the push.
export function wallFoot(u, sign) {
  const f = onFace(u, sign, wallRise, WALL.steps, 0, WALL.coil, .26);
  const coil = smooth(WALL.coil-.1,WALL.coil,u);
  if (coil > f.w) { f.w = coil; f.y = wallRise(WALL.coil)+(sign > 0 ? .14 : .3); }
  return f;
}

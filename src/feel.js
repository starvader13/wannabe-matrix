// How a sprint feels from behind Wren: the lens opens, then the camera closes on her shoulder,
// so the street rushes past faster; Shift gives one slow swell; a corner tips the horizon a little; wind rises.
// Pure numbers in, numbers out. render3d.js feeds it once a frame and applies the result.
// It never touches speed, aim or timing. A strike, Q or a calm camera takes it all away.
import { smooth } from './anim/motion.js';
import { clamp, angDiff } from './util.js';

const rad = Math.PI / 180, BASE = 58;
const follow = (x, goal, tau, dt) => goal + (x - goal) * Math.exp(-dt / tau);
// The boom that keeps a figure the same height on screen at this field of view.
export const lensScale = fov => Math.tan(BASE * .5 * rad) / Math.tan(fov * .5 * rad);

export function makeFeel() {
  return { run: 0, chase: 0, free: 0, sound: 0, launchT: 9, launchAmp: 1, launched: false, lastShift: false, wasStill: true,
    leadX: 0, leadZ: 0, heading: null, clearK: 1, roll: 0, fov: BASE, lens: 1, extra: 0, lower: 0, drop: 0, side: 0, wind: 0 };
}

// The boom to use this frame. f.extra was weighed against last frame's clearance; a wall that has just
// closed in behind the camera takes the extra away in the same frame, so the pull-in cannot outrun the boom.
export function sprintBoom(f, clear) {
  const k = f.clearK > 1e-3 ? clamp(smooth(1.4, 3.4, clear) / f.clearK, 0, 1) : 0;
  return clear * f.lens + (f.extra || 0) * k;
}

// i: vx, vy (px/s), shift, go (movement keys held), yaw (camera), roof, leap (0..1 through a roof leap, or null),
//    hold (a dodge or slide: do not read speed), attacking, slow, still (calm or reduced motion), block (not in town
//    play, or a hold frame), want (wheel boom), clear (free boom last frame), tune (tune.js).
export function feel(f, i, dt) {
  const t = i.tune;
  if (dt <= 0) return f;
  // How much of it is allowed. A strike or Q takes it away within a few frames; it returns gently.
  const visual = i.block || i.still || i.attacking || i.slow ? 0 : 1;
  f.free = follow(f.free, visual, visual < f.free ? (i.attacking ? .03 : .045) : .2, dt);
  const audible = i.block || i.slow ? 0 : i.attacking ? .3 : 1;
  // Q takes the air out of the world at once: down to 5% in 35 ms.
  f.sound = follow(f.sound, audible, audible < f.sound ? (i.slow ? .012 : .035) : .2, dt);

  // Actual speed, not the key: Shift against a wall is not a sprint. A dodge or a slide holds what was there.
  const sp = Math.hypot(i.vx || 0, i.vy || 0) / 32;
  if (!i.hold && i.leap == null) {
    const goal = smooth(2.85, 4.35, sp);
    f.run = follow(f.run, goal, goal > f.run ? .09 : .17, dt);
  }

  // Keep tracking the root exactly. Delay the move in so the first
  // push gets away from us, then settle closer to the moving shoulders.
  f.chase = follow(f.chase, f.run, f.run > f.chase ? .12 : .13, dt);
  // One push for each Shift press (or for setting off with it held). Already at full tilt, a smaller one.
  f.launchT += dt; f.launched = false;
  const press = i.shift && !f.lastShift && i.go, setOff = i.shift && f.wasStill && sp > .4 && !i.clipped;
  if ((press || setOff) && f.launchT > .32 && sp > .4 && visual && !i.hold && i.leap == null && !i.landing) {
    f.launchT = 0; f.launchAmp = sp > 3.5 ? .35 : 1; f.launched = true;
  }
  f.lastShift = !!i.shift; f.wasStill = sp < .4 && !i.hold && i.leap == null && !i.landing;
  // A slow swell over the first steps, not a kick: the lens used to jump 4 degrees in 85 ms.
  const pulse = .5 * f.launchAmp * smooth(0, .42, f.launchT) * (1 - smooth(.5, 1.25, f.launchT));

  // Off a roof: wider and further back while she is in the air.
  const flight = i.leap == null ? 0 : smooth(0, .2, i.leap) * (1 - smooth(.72, 1, i.leap));
  // Close zoom has nothing to gain; far zoom only a little. A wall at the camera's back takes it away.
  f.clearK = smooth(1.4, 3.4, i.clear);
  const zoom = smooth(3, 4.6, i.want) * (1 - .65 * smooth(7, 12, i.want)) * f.clearK;
  const S = t.speed * f.free * zoom, P = t.push * f.free * zoom;
  f.fov = BASE + Math.min(12, S * (8 * f.run + (i.roof ? f.run : 0) + 3 * flight) + 4.2 * pulse * P);
  f.lens = lensScale(f.fov);
  const close = f.chase * S * (1 - .84 * flight);
  // Lower the actual boom angle as well as the sight line. A wider
  // shoulder reveals the arm swing without changing steering yaw.
  f.extra = .12 * pulse * P + .24 * flight * S - .74 * close;
  f.lower = .105 * close;
  f.drop = .13 * f.run * S + .20 * close;
  f.side = .20 * close - .12 * flight * S;

  // A little ahead of her along the way she is going, never sideways by much, never behind.
  let lx = 0, lz = 0;
  if (sp > .5) {
    const ux = i.vx / (sp * 32), uz = i.vy / (sp * 32), fx = Math.cos(i.yaw), fz = Math.sin(i.yaw);
    const k = .15 * f.run * S, along = Math.max(0, (ux * fx + uz * fz) * k), across = clamp((ux * -fz + uz * fx) * k, -.12, .12);
    lx = fx * along - fz * across; lz = fz * along + fx * across;
  }
  const lt = lx || lz ? .085 : .08;
  f.leadX = follow(f.leadX, lx, lt, dt); f.leadZ = follow(f.leadZ, lz, lt, dt);

  // Lean into the turn she is actually making. Looking around with the mouse does nothing.
  let turn = 0;
  if (sp > 2.7 && !i.hold) {
    const h = Math.atan2(i.vy, i.vx);
    if (f.heading != null) { const d = angDiff(h, f.heading); if (Math.abs(d) < 100 * rad) turn = clamp(d / dt / 4.5, -1, 1); }
    f.heading = h;
  } else f.heading = null;
  const roll = -turn * t.bank * rad * S * (1-flight);
  f.roll = follow(f.roll, roll, Math.abs(roll) > Math.abs(f.roll) ? .075 : .145, dt);

  f.wind = f.run * f.sound * (1 + .22 * flight);
  return f;
}

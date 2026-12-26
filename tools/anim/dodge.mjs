// Iris's dodge on the final skeleton, headless: run (or stand in guard), dodge, and carry on, fed the way
// src/render3d.js poseBody feeds a body. Returns the frame-to-frame continuity of the pose (tests/dodgeG-anim.test.mjs).
import { people, THREE } from './headless.mjs';
import { DODGE, dodgeDistance, dodgeHeight } from '../../src/traversal.js';

const S = 1/32;                                   // pixels to units (src/render3d.js)
export const RUN = 140/32;                        // her street run, units a second

// opts: fps, moving (run before and after, else stand in guard), dir (radians, world: 0 is straight ahead, +PI/2 her
// left), slow (focus: the dodge covers .62 of the ground, the gait runs at .62), before/after (seconds).
// again: seconds after the first dodge's start at which a second one goes off (straight out of the first's settle).
export function dodgeRun({ fps = 60, moving = true, dir = 0, slow = false, before = 1, after = .8, blocked = false, again = null } = {}) {
  const b = new people.Body('wren', 'Iris', 'player');
  const dt = 1/fps, v = moving ? RUN*(slow ? .62 : 1) : 0, clock = slow ? .62 : 1;
  const joints = b.stack.joints.filter(j => j.pre && !j.finger);
  const prevQ = joints.map(() => new THREE.Quaternion());
  const hips = new THREE.Vector3(), head = new THREE.Vector3(), toe = new THREE.Vector3();
  const prevHips = new THREE.Vector3(), prevToe = [new THREE.Vector3(), new THREE.Vector3()];
  const dx = Math.sin(dir), dz = Math.cos(dir);   // world travel of the dodge (yaw 0 faces +z, +x is her left)
  const out = { frames: [], jointStep: 0, jointStepAt: null, hipsJump: 0, hipsJumpAt: null, slide: 0, slideAt: null, lean: [], sole: b.feet.map(f => f.sole) };
  let t = 0, phase = 'before', landing = null, dodgeT = 0, last = 0, done = false, second = again != null;
  const total = before + DODGE + after + (again ?? 0);
  for (let i = 0; t < total - 1e-9; i++, t += dt) {
    const s = { yaw: 0, look: 0, travel: 0, go: moving, guard: !moving, gaitClock: clock };
    let y = 0;
    if (t < before - 1e-9) { phase = 'before'; s.v = v; s.travelSpeed = moving ? v : 0; b.g.position.z += v*dt; }
    else if (done && second && t >= before + again - 1e-9) { second = false; done = false; dodgeT = 0; last = 0; landing = null; i--; t -= dt; continue; }
    else if (!done) {
      // As src/player.js runs it: the frame whose step finishes the dodge's clock also ends it (and starts the
      // landing), so the body never sees the clock at 1; it is the first frame of the settle.
      phase = 'dodge';
      dodgeT = Math.min(DODGE, dodgeT + dt);
      const u = dodgeT/DODGE, d = (dodgeDistance(u) - dodgeDistance(last))*S*(slow ? .62 : 1)*(blocked ? 0 : 1);
      last = u;
      b.g.position.x += dx*d; b.g.position.z += dz*d;
      if (u >= 1 - 1e-9) {
        done = true; phase = 'after';
        landing = { t: .16, total: .16, slip: true };
        Object.assign(s, { landing, v, travelSpeed: moving ? v : 0 });
      } else {
        y = blocked ? 0 : dodgeHeight(u);
        Object.assign(s, { v, dodge: true, dodgeU: u, blocked, dodgeDir: dir, travel: dir, dodgeFloor: 0, travelSpeed: null,
          dodgeRest: blocked ? 0 : (dodgeDistance(1) - dodgeDistance(u))*S*(slow ? .62 : 1) });
      }
    } else {
      phase = 'after';
      if (landing) { landing.t -= dt*(slow ? .62 : 1); if (landing.t <= 0) landing = null; }
      s.landing = landing; s.v = v; s.travelSpeed = moving ? v : 0; b.g.position.z += v*dt;
    }
    b.g.position.y = y;
    b.update(dt, s);
    b.g.updateMatrixWorld(true);
    // The pose: every joint's local turn this frame, the hips against the root, and each low shoe's travel.
    b.bones.Hips.getWorldPosition(hips); b.bones.Head.getWorldPosition(head);
    const rel = hips.clone().sub(b.g.position); rel.y = hips.y;      // (the hop is the root's: the hips are measured from the pavement)
    if (i > 0) {
      joints.forEach((j, n) => {
        const a = prevQ[n].angleTo(j.b.quaternion);
        if (a > out.jointStep && t > before - .5) { out.jointStep = a; out.jointStepAt = { t: +(t - before).toFixed(3), joint: j.key, phase }; }
      });
      const hj = rel.distanceTo(prevHips);
      if (hj > out.hipsJump && t > before - .5) { out.hipsJump = hj; out.hipsJumpAt = { t: +(t - before).toFixed(3), phase }; }
    }
    joints.forEach((j, n) => prevQ[n].copy(j.b.quaternion));
    prevHips.copy(rel);
    b.feet.forEach((f, n) => {
      f.toe.getWorldPosition(toe);
      const low = Math.max(toe.y, prevToe[n].y) < f.sole + .02;
      const sl = Math.hypot(toe.x - prevToe[n].x, toe.z - prevToe[n].z);
      // Skating: a shoe on the ground that moves along it. (Measured from the dodge to the end of the recovery.)
      if (i > 0 && low && t >= before && t < before + DODGE + .45 + (again ?? 0) && sl > out.slide) { out.slide = sl; out.slideAt = { t: +(t - before).toFixed(3), foot: n ? 'right' : 'left', phase }; }
      prevToe[n].copy(toe);
    });
    // Where the head is against the hips, along the dodge's direction (from where it was just before).
    const h = head.clone().sub(hips), along = h.x*dx + h.z*dz;
    if (phase === 'before') out.base = along;
    if (phase === 'dodge') out.lean.push({ u: s.dodgeU, along: along - out.base, height: hips.y - b.g.position.y });
    let worst = 0, wj = '';
    if (i > 0) joints.forEach((j, n) => { const a = out._q?.[n]?.angleTo(j.b.quaternion) ?? 0; if (a > worst) { worst = a; wj = j.key; } });
    out._q = joints.map(j => j.b.quaternion.clone());
    out.frames.push({ t: +(t - before).toFixed(3), phase, hips: rel.toArray().map(v => +v.toFixed(3)), lower: +b.lower.toFixed(3), worst: +worst.toFixed(3), wj,
      toes: b.feet.map(f => +(f.toe.getWorldPosition(toe).y - f.sole).toFixed(3)), tz: b.feet.map(f => +f.toe.getWorldPosition(toe).z.toFixed(3)), locked: b.feet.map(f => f.locked), knees: b.feet.map(f => { const a = f.foot.parent.parent.getWorldPosition(new THREE.Vector3()), k = f.foot.parent.getWorldPosition(new THREE.Vector3()), c = f.foot.getWorldPosition(new THREE.Vector3()); return +(Math.PI - a.clone().sub(k).angleTo(c.clone().sub(k))).toFixed(2); }), gy: b.feet.map(f => +f.goal.y.toFixed(3)), root: +b.g.position.y.toFixed(3), w: b.dg ? +b.dg.w.toFixed(2) : null });
  }
  return out;
}

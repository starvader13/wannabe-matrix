// Camera distances are in tiles. Yaw is also the movement heading.
import { angDiff, clamp } from './util.js';
import { mix } from './anim/motion.js';

export function clearance(solid, x, y, z, yaw, pitch, distance) {
  const c = Math.cos(pitch), dx = -Math.cos(yaw)*c, dz = -Math.sin(yaw)*c, dy = Math.sin(pitch);
  for (let t = .12; t < distance+.24; t += .12) {
    if (solid(x+dx*t, y+dy*t, z+dz*t)) return Math.max(.12, t-.24);
  }
  return distance;
}

// Take one bearing per encounter. A step or a recovery can pause the
// move, but never sends it back the other way. Two Guards trading turns
// are one encounter: the frame holds while the new partner is already
// off the sight line, and otherwise keeps turning the same way round.
// Manual look takes ownership. The encounter ends after a calm spell.
export function frameFight(cam, foe, player, engage, manual, moving, dt) {
  if (!foe) {
    cam.calmT = (cam.calmT || 0)+dt;
    if (cam.calmT > 1.5) cam.partner = cam.fightYaw = null, cam.fightDir = 0;
    return;
  }
  cam.calmT = 0;
  const line = (yaw) => {
    const d = Math.atan2(foe.y-player.y,foe.x-player.x)-yaw;
    return .5*Math.atan2(Math.sin(2*d),Math.cos(2*d));
  };
  if (cam.partner !== foe) {
    cam.partner = foe;
    // Still a fair side view of the newcomer from where we are headed: keep it.
    if (cam.fightYaw != null && Math.abs(line(cam.fightYaw)) > .5) return frameStep(cam,dt,moving);
    cam.fightYaw = null;
  }
  if (manual) cam.fightYaw = cam.yaw;
  if (moving) return;
  if (cam.fightYaw == null && engage) {
    // Bodies aligned either way along the sight line overlap. Take the
    // shorter route to seeing the contact from the side, or keep the
    // encounter's direction of turn once it has one.
    const l = line(cam.yaw), turn = Math.max(0,.8-Math.abs(l));
    const dir = cam.fightDir || (l > 0 ? -1 : 1);
    const amount = dir === (l > 0 ? -1 : 1) ? turn : .8+Math.abs(l);
    cam.fightDir = dir;
    cam.fightYaw = cam.yaw + dir*amount;
  }
  frameStep(cam,dt,moving);
}
function frameStep(cam, dt, moving) {
  if (moving || cam.fightYaw == null) return;
  const step = mix(cam.yaw,cam.fightYaw,2.6,dt)-cam.yaw;
  cam.yaw += clamp(step,-.62*dt,.62*dt);
}

// W on clear ground already runs along the camera heading. When a
// scrape has carried her along a different line for a while, catch up
// gently. The caller excludes strafes, diagonals, combat and recent look.
export function followRun(cam, forward, vx, vy, dt) {
  const heading = Math.atan2(vy,vx), gap = angDiff(heading,cam.yaw);
  if (!forward || Math.hypot(vx,vy) < 62 || Math.abs(gap) > .82 ||
      Math.abs(angDiff(heading,cam.runYaw ?? heading)) > .08) {
    cam.runT = 0;
    cam.runYaw = heading;
    return;
  }
  cam.runT = (cam.runT || 0)+dt;
  cam.runYaw ??= heading;
  if (cam.runT > 1.25) cam.yaw += clamp(gap*.75,-.25,.25)*dt;
}

// Three clips only the intersection of these four half-spaces, only
// on architecture. Open a corridor from the eye up to Wren, keeping
// the floor under her, the walls ahead and the rest of the building.
// Probe from her body (not the offset shoulder) and include the near
// corners of the lens. A clear shot turns off the cut immediately.
export function cutWalls(planes, solid, eye, root) {
  const dx = root.x-eye.x, dz = root.z-eye.z, d = Math.hypot(dx,dz) || .001;
  const fx = dx/d, fz = dz/d;
  let blocked = false;
  for (let t=0; t<d+.22 && !blocked; t+=.12) {
    const u = Math.min(t/d,1), x = eye.x+dx*u, z = eye.z+dz*u;
    const y = eye.y+(root.y+.68-eye.y)*u, r = .30-.15*u;
    blocked = solid(x,y,z) || solid(x-r*fz,y,z+r*fx) || solid(x+r*fz,y,z-r*fx);
  }
  const [end, floor, left, right] = planes;
  end.normal.set(fx,0,fz);
  end.constant = -end.normal.dot(root)-.08;
  floor.normal.set(0,-1,0);
  floor.constant = blocked ? root.y+.02 : 1e4;
  left.normal.set(-fz,0,fx);
  right.normal.set(fz,0,-fx);
  left.constant = -left.normal.dot(root)-2.4;
  right.constant = -right.normal.dot(root)-2.4;
  return blocked;
}

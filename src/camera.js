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

// Looking down from high up (Batch E QA): the street's walls are cut away for a level view, but from a steep angle the boom
// went down through a roof and the cut showed the café's insides. Past `from` radians of pitch the buildings stop the boom
// as the tower does, fully by `full`; between, the stop blends in so the camera does not jump. Not when the boom starts
// inside a building (she is indoors): then nothing changes.
export const STEEP = { from: .62, full: .85 };
export function roofStop(solid, x, y, z, yaw, pitch, distance, free) {
  const t = clamp((pitch - STEEP.from) / (STEEP.full - STEEP.from), 0, 1), k = t * t * (3 - 2 * t);
  if (k <= 0 || solid(x, y, z)) return free;
  const c = clearance(solid, x, y, z, yaw, pitch, distance);
  return c >= free ? free : free + (c - free) * k;
}

// How far back the camera stands, in tiles. The wheel moves it in steps of `step` between `min` and `max`. A pad
// has no wheel: Settings › Camera › Camera distance picks one of `stops`, three of the wheel's own distances (close,
// the default, far), and the camera glides there over `glide` seconds, easing out and in (never a cut). A turn of
// the wheel takes over at once.
export const ZOOM = { step: .7, min: 2.4, max: 13, def: 5.4, stops: [3.3, 5.4, 8.2], glide: .35 };
// The next stop out from where the camera is now, and from the farthest, back round to the closest.
export function nextZoom(want) {
  return ZOOM.stops.find(z => z > want + .05) ?? ZOOM.stops[0];
}
// One frame of the camera's distance: the wheel's clicks, then any glide toward a stop. Returns the new distance.
// cam.zoomTo is the stop it is gliding to (null when none), from cam.zoomFrom, cam.zoomT of the way there.
export function zoomStep(cam, wheel, stepped, dt) {
  if (wheel) { cam.zoomTo = null; cam.want = clamp(cam.want + wheel * ZOOM.step, ZOOM.min, ZOOM.max); }
  if (stepped) { cam.zoomTo = nextZoom(cam.zoomTo ?? cam.want); cam.zoomFrom = cam.want; cam.zoomT = 0; }
  if (cam.zoomTo != null) {
    cam.zoomT = Math.min(1, cam.zoomT + dt / ZOOM.glide);
    const u = cam.zoomT, e = u * u * (3 - 2 * u);
    cam.want = cam.zoomFrom + (cam.zoomTo - cam.zoomFrom) * e;
    if (u >= 1) cam.zoomTo = null;
  }
  return cam.want;
}

// The pad's R3, as in most third-person games: a click swings the camera round behind Iris and levels it, over
// `glide` seconds, easing out and in. Any turn of the look stick takes over at once.
export const CENTRE = { glide: .25, pitch: .26 };
export function centreStep(cam, pressed, facing, looking, dt) {
  if (pressed && Number.isFinite(facing)) { cam.ctr = { yaw0: cam.yaw, yaw1: cam.yaw + angDiff(facing, cam.yaw), p0: cam.pitch, t: 0 }; }
  const c = cam.ctr;
  if (!c) return;
  if (looking) { cam.ctr = null; return; }
  c.t = Math.min(1, c.t + dt / CENTRE.glide);
  const e = c.t * c.t * (3 - 2 * c.t);
  cam.yaw = c.yaw0 + (c.yaw1 - c.yaw0) * e; cam.pitch = c.p0 + (CENTRE.pitch - c.p0) * e;
  if (c.t >= 1) cam.ctr = null;
}
// The chosen camera distance (a setting): the first frame takes it as it is, a change later glides there.
export function distanceStep(cam, pref) {
  if (!Number.isFinite(pref) || pref === cam.pref) return;
  if (cam.pref == null) cam.want = cam.cur = pref;
  else { cam.zoomTo = pref; cam.zoomFrom = cam.want; cam.zoomT = 0; }
  cam.pref = pref;
}

// Take one bearing per encounter. A step or a recovery can pause the
// move, but never sends it back the other way. Two Shades trading turns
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
// on architecture. Open a corridor from the eye up to Iris, keeping
// the floor under her, the walls ahead and the rest of the building.
// Probe from her body (not the offset shoulder) and include the near
// corners of the lens.
// With `ease` ({k, hold, seen, air, dt}, kept by the caller) the
// corridor opens outward from her over a few frames and closes again
// the same way, and stays open a moment after the shot clears. While
// she is in the air a wall must stay in the way for `wait` before it
// opens at all: a corner the camera only sweeps past in a dodge is
// left standing. Without `ease` the cut is at once.
export const CUT = { wide: 2.4, body: .4, open: .14, close: .22, hold: .3, wait: .2 };
// What stands against the glass: a fan of points just ahead of the lens, out to about the edges of the picture there
// (`ahead` tiles on, `side` tiles out at that distance), at the eye's height and a little below it.
export const LENS_NEAR = { ahead: [.3, .7, 1.1], side: t => .12+.4*t, drop: [0, -.6] };
export function lensCrowded(solid, eye, fx, fz) {
  for (const t of LENS_NEAR.ahead) {
    const r = LENS_NEAR.side(t), cx = eye.x+fx*t, cz = eye.z+fz*t;
    for (const dy of LENS_NEAR.drop) for (const s of [-1, -.5, 0, .5, 1]) {
      const y = eye.y+dy;
      if (y > .15 && solid(cx-fz*r*s, y, cz+fx*r*s)) return true;
    }
  }
  return false;
}
export function cutWalls(planes, solid, eye, root, ease) {
  const dx = root.x-eye.x, dz = root.z-eye.z, d = Math.hypot(dx,dz) || .001;
  const fx = dx/d, fz = dz/d;
  let blocked = false;
  for (let t=0; t<d+.22 && !blocked; t+=.12) {
    const u = Math.min(t/d,1), x = eye.x+dx*u, z = eye.z+dz*u;
    const y = eye.y+(root.y+.68-eye.y)*u, r = .30-.15*u;
    blocked = solid(x,y,z) || solid(x-r*fz,y,z+r*fx) || solid(x+r*fz,y,z-r*fx);
  }
  // The lens itself in a wall (the first instant of a drop off a roof, before the shot has swung out past the face), or a
  // corner standing right against the glass beside the sight line (a fight at a street corner put the eye a hand's
  // breadth from the brick, half the picture one wall): cut as well. Inside a wall nothing waits for the air.
  const inside = solid(eye.x,eye.y,eye.z), near = inside || lensCrowded(solid, eye, fx, fz);
  blocked ||= near;
  let k = blocked ? 1 : 0;
  if (ease) {
    ease.seen = blocked ? (ease.seen || 0)+ease.dt : 0;
    const open = blocked && (!ease.air || inside || ease.k > 0 || ease.seen > CUT.wait);
    if (open) ease.hold = CUT.hold; else ease.hold = Math.max(0,ease.hold-ease.dt);
    const want = open || ease.hold > 0 ? 1 : 0;
    ease.k = clamp(ease.k+(want ? ease.dt/CUT.open : -ease.dt/CUT.close),0,1);
    k = ease.k;
  }
  // Her own width is clear from the first frame; the rest slides open.
  const e = k*k*(3-2*k), half = blocked && k > 0 ? CUT.body+(CUT.wide-CUT.body)*e : CUT.wide*e;
  const [end, floor, left, right] = planes;
  end.normal.set(fx,0,fz);
  end.constant = -end.normal.dot(root)-.08;
  floor.normal.set(0,-1,0);
  floor.constant = k > 0 ? root.y+.02 : 1e4;
  left.normal.set(-fz,0,fx);
  right.normal.set(fz,0,-fx);
  left.constant = -left.normal.dot(root)-half;
  right.constant = -right.normal.dot(root)-half;
  return k > 0;
}

// A seam (src/story.js: the passing glitches, more of them as Control loses minds, nine at once in a stutter) turns a
// building it touches to its cyan blueprint for a moment. One right by the camera filled the picture with cyan lines,
// and read as a broken model rather than the city slipping. Only buildings at least WIRE_NEAR tiles from the lens
// (its ground position to the nearest point of the footprint, x0..x1 by z0..z1 in tiles) show it.
export const WIRE_NEAR = 14;                // (6, then 9, put a whole building across the street into the picture in blueprint: the Chrome QA)
export function wireAway(x0, z0, x1, z1, eye) {
  const dx = Math.max(x0-eye.x, 0, eye.x-x1), dz = Math.max(z0-eye.z, 0, eye.z-z1);
  return Math.hypot(dx, dz) >= WIRE_NEAR;
}

// How the 3D city shows its seams. In 2D a seam is a small patch of drawing paper; in 3D every building a seam touched
// went to blueprint whole, and from the late story (Control losing minds: ten seams at once, nine more in a stutter)
// half the town flickered cyan every half second, over the street and over Max's feed, with the white floor patches
// showing through the hollow buildings. Now: at most SEAM3D.wire buildings at a time (one, two once the district is
// slipping badly), none near the lens or Iris, none on Max's feed; floor patches only on open ground, at most
// SEAM3D.floor, and never on the feed either.
export const SEAM3D = { wire: lv => (lv >= .6 ? 2 : 1), irisNear: 4, floor: 4 };
// boxes: candidate buildings [{ x0, z0, x1, z1 }] in tiles, in the seams' order; eye, iris: { x, z } in tiles.
// Returns the chosen boxes.
export function seamWires(boxes, eye, iris, lv, feed) {
  if (feed) return [];
  const out = [], cap = SEAM3D.wire(lv);
  for (const b of boxes) {
    if (out.length >= cap) break;
    if (!wireAway(b.x0, b.z0, b.x1, b.z1, eye)) continue;
    const dx = Math.max(b.x0-iris.x, 0, iris.x-b.x1), dz = Math.max(b.z0-iris.z, 0, iris.z-b.z1);
    if (Math.hypot(dx, dz) < SEAM3D.irisNear) continue;
    out.push(b);
  }
  return out;
}

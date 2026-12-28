import { G } from './state.js';
import { wallImpact, knockedDown } from './reactions.js';
import { clearCars } from './traffic.js';
import { DODGE, LEAP, dodgeDistance, leapDistance, leapAt, descent, dropTime, CLIMB, climbTime, climbHeight, climbOut, KICK_AIR, WALL, wallRise } from './traversal.js';
import { leapPlan, leapTime, edgesAhead, firstOf, EDGE, AIM, OVER, holds, sound, roofSpot } from './roofs.js';
import { response } from './anim/velocity.js';
import { down, hit, anyPressed, mouse, moveAxes, device, keys, keyPressed, holdTick, runHeld, spaceRun, hold } from './input.js';
import { getSetting } from './settings.js';
import { girth, moveEntity, findPath, followPath, places, parkSpots, roomAt } from './world.js';
import { ATK, startAttack, updateAttack, newFighter, live, targetable, TELL } from './combat.js';
import { dist, pick, angDiff, clamp } from './util.js';
import { sfx } from './audio.js';
import { fire, boltNear, slipBolts } from './guns.js';
import { mod } from './deep.js';
import { vaultFrom, vaultAhead, thingAt, slide, covered, kickable } from './things.js';
import { lineClear, tileAt, T, BUILD, TOWER, PW, PH, onRoofTile, settle, roofAt, streetSpot, PARAPET } from './world.js';
import { think, tally, emit, feed } from './state.js';

// A flurry: four quick hands, then the kick, held at full reach for a beat.
const COMBO = ['jab', 'cross', 'uppercut', 'hook', 'round'];   // left, right, left, right, then the kick
export const DROP = .42; // flat view, where buildings have no measured height

// Stamina, out of 100. Only a sprint she chooses (Space held, or Shift) on the street spends it: about seven seconds
// flat out. It comes back after a short breath, faster when she walks or stands. Run it dry and she is
// winded: a jog only, until `back` has returned, so the sprint cannot flicker on and off at empty.
// And a run held through all that stays a jog: the sprint comes back only on a fresh press of run made once
// the breath is back (p.spent until then), so a held key never gives two-second bursts at empty. This is the
// one rule for every run input (src/input.js runHeld): Space held, Shift, a pad's A or trigger, the Dodge button
// held or the stick pushed past its ring on a phone. The two run locks (L3 on a pad, a double tap on glass) let go when she is
// winded; set again, they hold off pressing run until her breath is back, which makes that the fresh press.
// up/down: seconds for the run to build to a sprint and to ease back to a jog (never a step in speed).
export const DODGE_BUFFER = .2;   // seconds an early dodge press is held for
const ROOF_TAP = 350;              // ms a roof press may wait to be told a tap from a hold (RUN_HOLD, and some slack)
// climb: what going up a wall costs (vaults are free, as in the free-running games; a climb is real work). A climb
// needs that much breath, and is refused while she is winded.
// How long she must keep pushing into a building's face before she goes up it: held from a standstill or a jog,
// and straight out of a sprint (the sprint carries her into the first step).
export const CLIMB_IN = { held: .18, fast: .1 };
export const STAMINA = { drain: 14, jog: 12, rest: 22, wait: .6, back: 30, late: 25, up: .7, down: .5, fight: .22, climb: 20 };
const ease = u => u*u*(3-2*u);
// Once a frame, whatever else she is doing: breath comes back, and a pace she can no longer be holding goes.
// (A dodge, a vault or a wall carries the pace she went in with; the locomotion below moves it otherwise.)
function tire(p, dt) {
  if (G.fade || p.auto || p.channel || p.stun > 0 || p.ko > 0 || knockedDown(p)) p.gear = Math.max(0, p.gear - dt/STAMINA.down);
  p.restT += dt;
  if (p.restT > STAMINA.wait) p.stamina = Math.min(100, p.stamina + (Math.hypot(p.vx || 0, p.vy || 0) > 50 ? STAMINA.jog : STAMINA.rest)*dt);
  const held = runHeld();
  if (p.winded && p.stamina >= STAMINA.back) {
    p.winded = false;
    // Still holding run: say once that the breath is back, and the first time, that the sprint is there again (a fresh
    // hold: on Space that starts with a dodge, so the words do not ask for one).
    if (held && p.spent && !p.auto) {
      say(p, 'BREATH BACK', .9, 'wind');
      if (!taught) { taught = true; feed('Breath back. Run again when you like.', 'info'); }
    }
  }
  if (!held && !p.winded) p.spent = false;     // let go with breath to spare: the next press is a sprint
}
let taught = false;
// Can the run be a sprint right now?
export const canSprint = p => !p.winded && !p.spent && p.stamina > 0;

// Touching down. A big drop is a three-point landing: down low, held a moment, the street kicking up around her.
function land(p, big, slip = false) {
  if (big) p.vx = p.vy = 0;
  const total = big ? .5 : slip ? .16 : .22;
  p.landing = { t:total, total, big, slip };
  if (slip) return;
  for (let i = 0; i < (big ? 16 : 7); i++) {
    const a = Math.random() * 6.283, s = (big ? 90 : 50) + Math.random() * (big ? 120 : 50);
    G.fx.push({ type: 'dust', x: p.x, y: p.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.5 + Math.random() * 0.4, big, owner: p });
  }
  if (big) { G.wave = { x: p.x, y: p.y, at: performance.now(), big: false }; G.shake = Math.max(G.shake, 7); sfx('landBig'); }
  else sfx('land');
}

// Off a roof's edge: a short, fast drop (no hanging about on the way down), then she lands hard.
function dropOff(p, missed = false) {
  p.fell = null;
  p.roof = false; p.overEdge = null; p.edge = p.aim = null; clearOfWall(p);
  p.dropSpeed = missed ? descent : 0;
  p.dropT = p.dropTotal = p.roofHeight ? dropTime(p.roofHeight,p.dropSpeed) : DROP;
  p.vaultQ = null; p.dropFrom = null;
}

// The face of the building ahead of her along the stronger of (dx, dy): where its first tile starts (face, on that
// axis), which way she is pushing (s), and how far her centre is from it (d). Null if there is none within reach.
function faceAhead(p, dx, dy) {
  const ax = Math.abs(dx) >= Math.abs(dy), s = Math.sign(ax ? dx : dy) || 1, c = ax ? p.x : p.y;
  for (let d = 0; d <= 40; d++) {
    const t = Math.floor((c + s*d) / T), wt = ax ? tileAt(t, Math.floor(p.y / T)) : tileAt(Math.floor(p.x / T), t);
    if (wt !== BUILD && wt !== TOWER) continue;
    const face = s > 0 ? t*T : (t+1)*T;
    return { ax, s, face, d: Math.abs(face - c) };
  }
  return null;
}

// Just over the edge her body still overlaps the wall below. Ease her clear of it in the first moments of the fall
// (p.clear, spent in updatePlayer) instead of jumping her out sideways in one frame.
function clearOfWall(p) {
  const r = girth(p)+1, tile = (x, y) => tileAt(Math.floor(x/T), Math.floor(y/T));
  let ox = 0, oy = 0;
  for (const s of [1, -1]) {
    if (tile(p.x+s*r, p.y) === BUILD) { const t = Math.floor((p.x+s*r)/T); ox = (s > 0 ? t*T : (t+1)*T)-s*r-p.x; }
    if (tile(p.x, p.y+s*r) === BUILD) { const t = Math.floor((p.y+s*r)/T); oy = (s > 0 ? t*T : (t+1)*T)-s*r-p.y; }
  }
  if ((!ox && !oy) || !roomAt(p.x+ox, p.y+oy, girth(p))) { p.clear = null; settle(p); return; }
  p.clear = { x: ox, y: oy };
  // Which wall she went over, for the camera to go out past it with her (src/render3d.js).
  const ax = Math.abs(ox) >= Math.abs(oy) ? 'x' : 'y', s = Math.sign(ax === 'x' ? ox : oy);
  p.fell = { ax, s, face: (ax === 'x' ? p.x+ox : p.y+oy)-s*r };
}

// Up a building's face: a foot on the wall, a few long strides up it, both hands on the coping, and over onto the roof.
// Her position follows the body the whole way (src/traversal.js climbHeight and climbOut): she is on the roof only once
// she has stepped over its edge. fast: straight out of a sprint, which carries her up quicker.
function startClimb(p, dx, dy, fast) {
  const f = faceAhead(p, dx, dy);
  if (!f) return false;
  const inset = p.r + 4, ex = f.ax ? f.face + f.s*inset : p.x, ey = f.ax ? p.y : f.face + f.s*inset;
  const roof = roofAt(ex, ey);
  const h = roof?.roofHeight || CLIMB.flat;
  // Where along the face she comes over: where she is, unless that is too near a corner of the roof (or on something
  // standing on it) to stand, then the nearest sound place along the coping. She drifts to it on the way up.
  const a0 = f.ax ? p.y : p.x, a1 = roof ? overAt(roof, f.ax, f.face+f.s*inset, a0) : a0;
  if (a1 == null) return false;
  p.climb = { t: 0, total: climbTime(h, fast), ax: f.ax, s: f.s, face: f.face, d0: Math.min(f.d, p.r), inset, h, a0, a1,
    facing: f.ax ? (f.s > 0 ? 0 : Math.PI) : (f.s > 0 ? Math.PI/2 : -Math.PI/2) };
  p.facing = p.climb.facing; p.vx = p.vy = p.kx = p.ky = 0; p.climbT = 0; p.channel = null; p.landing = null;
  if (p.reaction?.wall) p.reaction = null;
  return true;
}
// Where the climb has her at u: d0 off the face on the way up, then over it; along the face, from where she started
// to where she comes over (a0 to a1), by the time her hands are on the coping.
function placeClimb(p, u) {
  const c = p.climb, at = c.face - c.s*climbOut(u, c.d0, c.inset), along = c.a0 == null ? null : c.a0+(c.a1-c.a0)*ease(Math.min(1, u/CLIMB.catch));
  if (c.ax) { p.x = at; if (along != null) p.y = along; } else { p.y = at; if (along != null) p.x = along; }
}
// The nearest place along a face (at `along`) to come over onto roof b, `depth` in on the given axis, that is sound to
// stand on; null if there is none within a body's width or so.
function overAt(b, ax, depth, along) {
  const r = girth({ r: 10, kind: 'player' }), m = r+PARAPET+.5, lo = (ax ? b.y : b.x)+m, hi = (ax ? b.y+b.ph : b.x+b.pw)-m;
  const a = Math.min(hi, Math.max(lo, along));
  for (let k = 0; k <= 24; k++) for (const sg of k ? [1, -1] : [1]) {
    const t = a+sg*k*2;
    if (t >= lo && t <= hi && sound(b, ax ? depth : t, ax ? t : depth, r)) return t;
  }
  return null;
}
export const climbU = p => p.climb ? Math.min(1, p.climb.t / p.climb.total) : null;
// Off the wall before her hands are on the coping (she let go, turned away, dodged or was hit): a push back off the
// face and down from wherever she had got to, onto her feet, or into the three-point landing from any real height.
function letGo(p) {
  const c = p.climb;
  if (!c) return;
  const h = climbHeight(climbU(p), c.h);
  p.climb = null; p.roof = false;
  moveEntity(p, (c.ax ? -c.s : 0) * 6, (c.ax ? 0 : -c.s) * 6);
  if (h < .3) land(p, false); else dropFrom(p, h);
  secure(p);
}
// Falling from h tiles over the street, from rest.
function dropFrom(p, h) {
  p.dropFrom = h; p.dropSpeed = 0;
  p.dropT = p.dropTotal = dropTime(h, 0);
}

// Down off a roof on purpose, the careful way (pushing into the parapet with the walk held): over the coping onto her
// hands, a few steps down the face, and she lets go from the hang. The climb up, played backwards (src/render3d.js).
function climbDown(p, e) {
  const h = p.roofHeight || CLIMB.flat, total = climbTime(h, false), s = -e.s, ax = e.ax === 'x';
  p.climb = { t: total, total, ax, s, face: e.face, d0: Math.min(p.r, 8), inset: e.d, h, down: true, a0: ax ? p.y : p.x, a1: ax ? p.y : p.x,
    facing: ax ? (s > 0 ? 0 : Math.PI) : (s > 0 ? Math.PI/2 : -Math.PI/2) };
  p.facing = p.climb.facing; p.vx = p.vy = p.kx = p.ky = 0; p.edgePush = 0; p.landing = null;
  p.fell = { ax: e.ax, s: e.s, face: e.face };      // the camera goes out over the street to watch (src/render3d.js)
}
// A leap at a roof too high to land on (src/roofs.js 'catch'): her hands find its coping and she pulls herself up,
// from the hang on: the rest of a climb.
function catchLedge(p, P) {
  const f = P.face, h = P.toH ?? CLIMB.flat, total = climbTime(h, true), ax = f.ax === 'x';
  p.roof = false; p.vx = p.vy = 0; p.landing = null;
  p.climb = { t: CLIMB.catch*total, total, ax, s: f.s, face: f.face, d0: AIM.hands, inset: p.r+4, h, caught: true, a0: f.at, a1: f.at,
    facing: ax ? (f.s > 0 ? 0 : Math.PI) : (f.s > 0 ? Math.PI/2 : -Math.PI/2) };
  p.facing = p.climb.facing; p.iframes = Math.max(p.iframes, .2);
  placeClimb(p, CLIMB.catch);                      // hands where the ring promised them (src/roofs.js checked it)
  sfx('land');
}
// A leap into a face too high to reach: it stops her, and she comes down it from the height she leapt at.
function hitFace(p) {
  const h = p.roofHeight || CLIMB.flat;
  p.vx = p.vy = 0; G.shake = Math.max(G.shake, 4); sfx('bump');
  if (onRoofTile(p)) { secure(p); land(p, false); return; }      // still over a roof (the face was right there): back onto it
  p.roof = false; clearOfWall(p);
  dropFrom(p, h);
}
// Up on a roof, each frame she is moving: the edge she is heading for (p.edge), where a leap would take her (p.aim,
// only while she holds the run, which is what leaps at the edge), and a push held into the parapet. Held for a beat
// (OVER: long enough that running into an edge is never a fall by itself) it takes her over: up onto the coping and
// off (p.overEdge, and from there there is no turning back), or, pushed gently (the walk key held, or the stick only
// part way: a walk on every device), climbing down the face. The push is a real one (amt: a stick barely off centre
// is not), and it belongs to one face: turning onto another starts it again.
function roofEdge(p, dt, moving, dx, dy, amt) {
  if (p.overEdge) return;
  const all = moving ? edgesAhead(p.x, p.y, dx, dy, 64) : [], run = runHeld();
  // Up against a wall and still pushing into it (sliding along it counts, if she is a good way into it). At a corner,
  // the face she is squarer to.
  let at = null;
  for (const w of all) if (w.d <= EDGE+2.5 && w.into > .5 && Math.abs(w.ax === 'x' ? p.vx : p.vy) < 8 && (!at || w.into > at.into)) at = w;
  const e = p.edge = at || firstOf(all);
  p.aim = e && run ? leapPlan(p.x, p.y, dx, dy, p.roofHeight || null, true, girth(p)) : null;
  const firm = amt >= (p.edgePush > 0 ? .2 : .3), into = !!at && firm;
  const key = into ? at.face*4+(at.ax === 'x' ? 0 : 2)+(at.s > 0 ? 1 : 0) : null;
  if (key !== p.pushKey) { p.pushKey = key; p.edgePush = 0; }
  p.edgePush = into && !p.aim ? (p.edgePush || 0)+dt : 0;
  if (into && run && !p.aim && !p.noRoofT) { p.noRoofT = 1; say(p, 'NO ROOF', .7, 'roof'); }
  if (!at) p.noRoofT = 0;
  if (p.edgePush >= OVER) {
    p.edgePush = 0; p.pushKey = null;
    if (down('KeyC') || amt < .6) climbDown(p, at);
    else { p.overEdge = { ax: at.ax, s: at.s, face: at.face }; p.edge = at; }
  }
}
// Over the coping: committed. She steps up onto it and off, straight out, whatever is pressed now.
function overTheEdge(p, dt) {
  const o = p.overEdge, nx = o.ax === 'x' ? o.s : 0, ny = o.ax === 'y' ? o.s : 0;
  p.vx = nx*70; p.vy = ny*70; p.moving = true; p.facing = Math.atan2(ny, nx);
  moveEntity(p, p.vx*dt, p.vy*dt);
  if (!onRoofTile(p)) dropOff(p);
}

// The one check every roof action ends with (src/roofs.js holds): she is on a sound stretch of roof, plainly in the
// air, or on open ground. When something has left her anywhere else, this puts her right: onto the nearest sound
// place on the roof she is over if there is one close by, else down onto the nearest open ground, falling from the
// height she was at. Returns what she is now.
export const roofNet = { fixes: 0 };
export function secure(p) {
  const was = holds(p);
  if (was) return was;
  const r = girth(p);
  if (p.roof) {
    const b = roofAt(p.x, p.y), q = b && roofSpot(b, p.x, p.y, r, 32);
    if (q) { p.x = q.x; p.y = q.y; p.roofHeight = b.roofHeight; p.overEdge = null; return 'roof'; }
  }
  const h = p.roof ? p.roofHeight || 0 : 0;
  if (p.roof) { p.roof = false; p.overEdge = null; p.edge = p.aim = null; }
  p.clear = null;
  const q = streetSpot(p.x, p.y, r);
  if (q) { p.x = q.x; p.y = q.y; }
  if (h > .3 && !(p.dropT > 0)) dropFrom(p, h);
  return holds(p);
}
// Whatever she is half way through, settled at once, for a cut (src/story.js: to Max and back, waking, the reins):
// what she was committed to she has done (a climb with her hands on the coping is over the top, an aimed leap has
// landed), and the rest comes off (a climb lower down, a leap at nothing, the step over a coping, a fall).
function settleAction(p) {
  p.hand = null;                     // a hand held (src/persuade.js takeHand) is let go in any cut
  const c = p.climb, dg = p.dodge?.leap ? p.dodge : null, h = c ? climbHeight(climbU(p), c.h) : p.roof ? p.roofHeight || 0 : 0;
  if (c) {
    const u = climbU(p);
    if (!c.down && (c.caught || u >= CLIMB.catch)) { placeClimb(p, 1); p.roof = true; p.roofHeight = c.h; }
    else { placeClimb(p, Math.min(u, CLIMB.plant)); p.roof = false; const s = c.s, out = c.d0+8; if (c.ax) p.x = c.face-s*out; else p.y = c.face-s*out; }
  } else if (dg) {
    const P = dg.plan;
    if (P.kind === 'land') { p.x = P.land.x; p.y = P.land.y; p.roof = true; p.roofHeight = P.toH ?? p.roofHeight; }
    else if (P.kind === 'catch') {
      const f = P.face, ax = f.ax === 'x', top = f.face+f.s*(p.r+4);
      p.x = ax ? top : f.at; p.y = ax ? f.at : top; p.roof = true; p.roofHeight = P.toH ?? p.roofHeight;
    } else {
      p.x = P.land.x; p.y = P.land.y;
      const b = roofAt(p.x, p.y);
      if (b && roofSpot(b, p.x, p.y, girth(p), 16)) p.roofHeight = b.roofHeight; else p.roof = false;
    }
  } else if (p.overEdge) {
    const o = p.overEdge, out = o.face+o.s*(girth(p)+1);
    if (o.ax === 'x') p.x = out; else p.y = out;
    p.roof = false;
  }
  if (p.clear) { p.x += p.clear.x; p.y += p.clear.y; p.clear = null; }
  if (p.dropT > 0) p.roof = false;
  else if (!p.roof && h > .3) dropFrom(p, h);                 // off it, from up there (a cut clears the fall again)
}

// Words over Iris's head. With a key, a new one replaces the last of its kind instead of printing on top of it.
function say(p, text, life, key) {
  if (key) G.floaters = G.floaters.filter(f => !(f.owner === p && f.key === key));
  G.floaters.push({ x: p.x, y: p.y, up: 26, owner: p, text, t: 0, life, key });
}

// Drop whatever Iris is in the middle of: a blow, a charge, a dodge, a slide, a wall-run, a landing.
// Used when she is knocked out, put back, handed to Lethe or left behind in another world.
// ground: off the roof as well, onto the nearest open pavement.
export function resetAction(p, ground = false) {
  if (p.vault) { const v = p.vault; p.x = v.on.x + v.bx; p.y = v.on.y + v.by; }      // over to the clear side
  settleAction(p);
  p.vaultQ = p.dodge = p.vault = p.wallRun = p.landing = p.kickAt = p.climb = p.wallOff = p.dropFrom = null; p.roofTap = 0; p.runStart = false;
  p.dropT = p.dropTotal = p.dropSpeed = p.roofHeight = 0; p.climbT = 0; p.bumpCd = 0;
  p.overEdge = null; p.edge = p.aim = p.clear = p.fell = null; p.edgePush = 0; p.pushKey = null;
  if (p.reaction?.wall) {
    if (p.reaction.fall) p.stun = 0;
    p.reaction = null;
    p.kx = p.ky = 0;
  }
  if (ground && p.roof) p.roof = false;
  const h = p.roofHeight; secure(p); p.dropT = p.dropTotal = 0; p.dropFrom = null; p.roofHeight = p.roof ? h : 0;      // a cut: no fall to finish
  p.atk.phase = 'idle'; p.atk.t = 0; p.atk.kind = null; p.atk.hold = 0;
  p.charging = false; p.holdT = 0; p.aimT = null; p.shotCd = 0; p.raiseT = 0;
  p.buffer = { kind: null, t: 0 }; p.counterT = 0; p.perfectT = 0; p.focusOn = false;
  p.vx = p.vy = 0; p.gear = 0; p.seated = null;
}

// Sitting down at a table (src/climax.js four eleven, src/story.js the stay): she settles into the chair, facing
// across it, and the 3D view poses her seated. lock: the scene still holds her there (nothing she presses stands
// her up). Unlocked, any move or press stands her up again, as does the scene ending (standUp).
export function sitIn(p, chair, lock = false) {
  p.seated = { x: chair.x, y: chair.y, facing: chair.facing ?? p.facing, lock };
  p.channel = null; p.path = null; p.vx = p.vy = 0;
}
export function standUp(p) {
  if (!p || !p.seated) return;
  p.seated = null; p.moving = false;
}
// Her own café chair is solid like the other street furniture, except while she is sitting in it or being walked
// to it, and until she has stepped clear of it again (so standing up never shoves her out of it).
function chairSolid(p) {
  const seat = G.cafeSeat, c = seat && seat.hersSolid;
  if (!c) return;
  const using = !!p.seated || p.autoTo === seat.hers;
  c.off = using || (c.off && Math.hypot(p.x - c.x, p.y - c.y) < c.r + girth(p) + 2);
}
function seatedFrame(p, dt, moving) {
  const s = p.seated;
  if (!s.lock && !(p.autoLock > 0) && (moving || anyPressed())) { standUp(p); return false; }
  const k = Math.min(1, dt * 6);
  p.x += (s.x - p.x) * k; p.y += (s.y - p.y) * k;
  p.facing += angDiff(s.facing, p.facing) * k;
  p.vx = p.vy = 0; p.moving = false;
  if (p.auto) { p.autoT += dt; if (p.autoLock > 0) p.autoLock -= dt; }
  return true;
}

export function makePlayer(x, y, home) {
  return newFighter('player', x, y, {
    id: 'player', name: 'Iris', hp: 100, maxHp: 100, r: 10, speed: 140, facing: Math.PI / 2,
    combo: 0, comboT: 0, focus: 0, focusOn: false, perfectT: 0,
    dodge: null, dodgeCd: 0, coins: 10, home, roof: false, climbT: 0,
    auto: false, autoT: 0, autoWait: 0, autoStop: 0, path: null,
    buffer: { kind: null, t: 0 }, aimT: null, channel: null, ko: 0,
    holdT: 0, charging: false, counterT: 0, atkSpeed: 1, lastMouse: false, stopCd: 0, ammo: 0, shotCd: 0,
    body: 35, away: false,     // body: how fed Iris's real body is, out in the Hall
    stamina: 100, winded: false, spent: false, restT: 9, gear: 0,   // gear: 0 a jog, 1 a full sprint
  });
}

// Dodged straight into a wall: kick off it, back toward whoever was chasing.
// First she runs up it, three steps, while the world slows to watch; then she comes off it at the nearest Shade.
function wallKick(p, dg) {
  p.dodge = null; p.vx = p.vy = 0;
  const f = faceAhead(p, dg.dx, dg.dy);
  p.wallRun = { t: 0, total: 0.42, wx: dg.dx, wy: dg.dy, ax: f?.ax ?? true, s: f?.s ?? 1, face: f?.face ?? null };
  emit('noise', 'wallrun', p.x, p.y, { who: p });
  emit('wallKick');                                          // lesson events (src/lessons.js L17)
  p.facing = Math.atan2(dg.dy, dg.dx); p.iframes = 0.6;      // the dodge already made its sound
}
// A dodge pressed into a building with nothing after her, the press still held. Let go (a tap): at rank 2 it was the
// wall kick after all. Still held WALL_HOLD after the press (longer than a finger's or a pad's tap, 120-220 ms, and
// longer than the run's own RUN_HOLD), it was a run into the wall: she climbs, as Shift would have her. A blow or a
// bolt about to land (threatened: not merely someone chasing her, when the climb is the way out) kicks off at once.
// Never longer than WALL_WAIT at the wall. Returns true while she is still waiting (nothing else moves her this frame).
export const WALL_HOLD = .27, WALL_WAIT = .4;
function wallHold(p, dt) {
  const dg = p.dodge;
  dg.wallT += dt;
  if (!down('Space') || threatened(p)) {
    dg.wall = false;
    if (G.rank >= 2) { wallKick(p, dg); return true; }
    dg.t = Math.min(dg.t, dt); return false;                // rank 1: the dodge ends against the wall
  }
  if ((spaceRun() && hold.space >= WALL_HOLD) || dg.wallT > WALL_WAIT) {
    p.dodge = null; p.vx = p.vy = 0;
    p.climbIn = dg.sp > 110; p.climbT = Math.max(p.climbT || 0, dg.wallT);
    // Square to the face and against it: the wait was the push (the run's own climb below asks the same of Shift).
    const face = pushingWall(p, dg.dx, dg.dy);
    if (face && !p.landing && !p.wallOff && p.atk.phase === 'idle' && !p.charging) {
      if (p.winded || p.stamina < STAMINA.climb) {
        p.climbT = 0;
        if (!(p.noBreathT > G.t)) { p.noBreathT = G.t + 1.2; say(p, 'NO BREATH', .8, 'wind'); sfx('deny'); }
      } else if (startClimb(p, face === 'x' ? dg.dx : 0, face === 'y' ? dg.dy : 0, p.climbIn)) {
        p.stamina -= STAMINA.climb; p.restT = 0; emit('climb');
        sfx('dodge'); emit('noise', 'climb', p.x, p.y, { who: p, roof: false });
        return true;
      }
    }
    return false;
  }
  // Still the last step or two to the face: she goes on to it at the pace she came in with (moveEntity stops her there).
  const pace = Math.max(dg.sp || 0, p.speed) * (G.slow ? .62 : 1);
  moveEntity(p, dg.dx * pace * dt, dg.dy * pace * dt);
  p.vx = p.vy = 0;
  return true;
}

// The wider dodge window (Settings › PLAY › Timing assist, off by default; nothing else turns it on): ×1.6.
export const ASSIST = 1.6;
const assist = () => (getSetting('assistTiming') ? ASSIST : 1);
// One enemy's blow is mid wind-up, aimed at her, close, not frozen, and about to land: a dodge now is a "late" dodge.
// (One test for the judgment and for the lesson's NOW, src/lessons.js showNow: Batch J review.)
export function lateWindow(e, p) {
  if (!e || e === p || !live(e) || e.target !== p || !e.atk || e.atk.phase !== 'windup') return false;
  if (e.stun > 0 || (G.hold > 0 && (e.kind === 'usher' || e.kind === 'registrar'))) return false;   // frozen: that blow is not coming
  return e.atk.t < TELL * (G.between ? 1.6 : 1) * assist() && dist(e, p) < ATK[e.atk.kind].range + e.r + 34;     // between ticks: a wider window
}
// An enemy is mid wind-up, aimed at the player, close, and about to land: dodging now is a "late" dodge.
export function threatened(p) {
  if (boltNear(p)) return true;
  for (const e of G.ents) if (lateWindow(e, p)) return true;
  return false;
}
// Under threat: a blow or a bolt about to land (threatened), or someone hunting her close by (a Watcher, the Warden,
// a resident fighting her). A press of Space with none of that about is the start of a run as much as a dodge: it makes
// the small sound of a burst, not the dodge's, and held into a building it climbs instead of kicking off (wallHold).
export const HUNT_NEAR = 320;
export function underThreat(p) {
  if (threatened(p)) return true;
  for (const e of G.ents) {
    if (e === p || !live(e) || e.target !== p || e.leaving || e.ghost) continue;
    if (e.kind !== 'usher' && e.kind !== 'registrar' && !(e.kind === 'resident' && e.act?.type === 'fight')) continue;
    if (dist(e, p) < HUNT_NEAR) return true;
  }
  return false;
}

// The sound a dodge starts with: the quiet burst of a run start when it came from a press with nothing after her on
// the street; the dodge's own whoosh otherwise (a late dodge, a roof leap, anyone hunting her).
export const pressSound = (p, late, fromPress) => !p.roof && !late && fromPress && !underThreat(p) ? 'burst' : 'dodge';

// Who a blow is meant for. The nearest one fighting her comes first (those she is facing count as a little nearer);
// with no one like that about, it is whoever stands in front of her. `base` is the way she means to swing.
function pickTarget(p, base) {
  let best = null, bs = 1e9, by = null, ys = 1e9;
  for (const e of G.ents) {
    if (e === p || !targetable(e) || e.ghost || e.leaving || !!e.roof !== !!p.roof) continue;
    const d = dist(e, p); if (d > 115 || (!p.roof && !lineClear(p, e))) continue;      // not round a corner
    const off = Math.abs(angDiff(Math.atan2(e.y - p.y, e.x - p.x), base));
    if (e.kind === 'usher' || e.kind === 'registrar' || (e.kind === 'resident' && e.act.type === 'fight' && e.act.other === p)) {
      const s = d * (1 + off * 0.3); if (s < bs) { bs = s; best = e; }
    } else if (e.kind === 'resident' && !e.dazed && d < 80 && (off < 0.9 || d < 34)) {
      const s = d * (1 + off); if (s < ys) { ys = s; by = e; }
    }
  }
  return best || by;
}
// The way she means to swing: the mouse in the flat view; in third person the way she is running, or where the camera looks.
function swingDir(p, mouseHit) {
  if (!mouseHit) return p.facing;
  if (G.is3d) return p.moving ? p.facing : (G.moveYaw ?? G.camYaw);
  const w = G.toWorld(mouse.x, mouse.y);
  return Math.atan2(w.y - p.y, w.x - p.x);
}
const REACH = 33;                                    // where she wants to be when a blow lands: an arm's length off
// Throw a blow at whoever it is meant for. She steps in as she winds up, so it lands on them and not on the air.
function strike(p, kind, hold = 0) {
  // A kick with a bin at her feet and a Shade beyond it: the bin goes first.
  if (kind === 'sweep') {
    const k = kickable(p), near = k && G.ushers.some(g => targetable(g) && dist(g, p) < 62);
    if (k && !near && startAttack(p, 'round', Math.atan2(k.t.y - p.y, k.t.x - p.x))) { p.kickAt = k; p.aimT = null; return k.aim; }
  }
  const base = swingDir(p, p.lastMouse), t = pickTarget(p, base);
  const aim = t ? Math.atan2(t.y - p.y, t.x - p.x) : base;
  if (!startAttack(p, kind, aim, hold)) return aim;
  p.aimT = t;
  const gap = t ? dist(t, p) - t.r + 10 - REACH : 0;
  // A long step takes a touch longer: never quicker than the step itself can cover (900 a second, in stepIn).
  if (gap > 0) { const a = p.atk; a.t = a.total = Math.max(a.total, gap / 620 * (p.atkSpeed || 1), gap / 850); p.vx = p.vy = 0; }
  else if (!t) { p.kx += Math.cos(aim) * 110; p.ky += Math.sin(aim) * 110; }
  return aim;
}
// Called each frame of the wind-up: close what is left of the gap in the time that is left.
function stepIn(p, dt) {
  const t = p.aimT;
  if (p.atk.phase !== 'windup' || !t) return;
  if (!targetable(t)) { p.aimT = null; return; }
  const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy) || 1, gap = d - t.r + 10 - REACH;
  p.facing = Math.atan2(dy, dx);
  if (gap <= 0) return;
  const go = Math.min(gap, gap * dt / Math.max(dt, p.atk.t), 900 * dt);
  moveEntity(p, dx / d * go, dy / d * go);
}

// When Lethe plays for you, Iris becomes one more resident on a loop of errands.
function autopilot(p, dt) {
  p.autoT += dt;
  if (p.autoLock > 0) p.autoLock -= dt;
  // Lethe is taking her somewhere in particular (her father's table, at the tower choice), and she waits there.
  if (p.autoTo) {
    const to = p.autoTo, d = Math.hypot(to.x - p.x, to.y - p.y);
    if (d > 20) { if (!p.path || !p.path.length) p.path = findPath(p.x, p.y, to.x, to.y); if (p.path) followPath(p, dt, p.speed * 0.62); }
    else if (d > 1) moveEntity(p, (to.x - p.x) * Math.min(1, dt * 3), (to.y - p.y) * Math.min(1, dt * 3));
    else if (to.facing != null) p.facing = to.facing;
    return;
  }
  if (p.autoWait > 0) {
    p.autoWait -= dt;
    return;
  }
  if (!p.path || !p.path.length) {
    const stops = [places.cafe[0].door, places.workshop[0].door, pick(parkSpots), p.home.door];
    const s = stops[p.autoStop % stops.length];
    if (p.autoStop > 0) {
      const prev = (p.autoStop - 1) % stops.length;
      if (prev === 0 && p.coins >= 3) { p.coins -= 3; p.hp = Math.min(p.maxHp, p.hp + 40); G.on.ate(true); }
      if (prev === 1) p.coins += 5;
    }
    p.autoStop++;
    p.path = findPath(p.x, p.y, s.x, s.y);
    p.autoWait = p.autoStop > 1 ? 3 : 0;
    return;
  }
  followPath(p, dt, p.speed * 0.62);
}

// Drop whatever Iris is in the middle of; a wake held beside someone says so out loud.
// (And why, in the feed: a wake that came to nothing with a Watcher about looked like the game ignoring her.)
function breakOff(p, why = '') {
  const c = p.channel;
  p.channel = null;
  if (c && c.anchor) { say(p, 'BROKEN OFF', 0.9); sfx('deny'); if (why) feed(`${c.label} broken off: ${why}.`, 'warn'); emit('wakeOff', c.anchor, why); }
}

// Include the run-up when she is already told to run (Shift held) as Space goes down.
// The prompt and the buffered press must agree on the approach distance.
export function vaultReach(p) {
  const speed = Math.hypot(p.vx || 0,p.vy || 0);
  const starting = runHeld() && !G.slow ? 95 : 0;
  return 30 + .46 * Math.max(speed,starting);
}

// Up and over something low (or a car, at rank 2).
function startVault(p, over) {
  p.holdT = 0; p.charging = false;
  p.vaultQ = null;
  G.slidLate = true;
  p.landing = null; p.dodge = null;
  if (p.reaction?.wall) { p.reaction = null; p.kx = p.ky = 0; }
  p.vault = over; p.facing = Math.atan2(over.dy, over.dx);
  emit('vault', over.on);
  if (over.on && over.on.len) emit('noise', 'vault', p.x, p.y, { who: p });      // over a car: people notice that
  p.atk.phase = 'idle'; p.buffer.t = 0; p.vx = p.vy = 0; p.kickAt = null;
  if (G.rank >= 1 && !(G.wt - (p.slidT ?? -9) < 4)) { p.slidT = G.wt; p.focus = Math.min(100, p.focus + 8); }
  if (!G.slidOnce) { G.slidOnce = true; think('Over the top. Your hands knew before you did.', 5); }
}

// A stick pushed part way is a slower pace: from the walk at a light touch up to the full jog near the rim.
// Keys always count as the rim. (A run or a fight ignores it: she is committed.)
const stroll = amt => amt >= .85 ? 1 : .44 + .56 * (amt/.85)**1.4;

// The rejected component of the requested step points into the solid.
// Measure only voluntary movement, before knockback, crowd separation or
// traffic. Last frame's approach speed keeps a held key at rest harmless.
function streetStep(p, dt, moving, runs, oldX, oldY) {
  const x = p.x, y = p.y, vx = p.vx, vy = p.vy;
  moveEntity(p, vx*dt, vy*dt);
  clearCars(p);
  if (dt <= 0) return;
  p.vx = (p.x-x)/dt; p.vy = (p.y-y)/dt;
  if (!moving || !G.started || G.realm !== 'sim' || G.control !== 'wren' || G.dialog || G.fade ||
      G.help || G.code || G.over || G.hitstop > 0 || G.slow || G.dip > 0 || p.focusOn || p.perfectT > 0 ||
      p.auto || p.away || p.hidden || p.roof || p.dropT > 0 || p.landing || p.bumpCd > 0 || p.reaction ||
      p.hitFlash > 0 || Math.abs(p.kx)+Math.abs(p.ky) > 4 || p.atk.phase !== 'idle' ||
      p.charging || p.shotCd > 0 || p.raiseT > 0) return;
  const rejected = Math.hypot(p.vx-vx,p.vy-vy);
  if (rejected < .01) return;
  const nx = (p.vx-vx)/rejected, ny = (p.vy-vy)/rejected;
  const speed = Math.hypot(vx,vy), closing = -(nx*vx+ny*vy);
  if (speed < 48 || closing < 24 || -(nx*oldX+ny*oldY) < 32) return;
  // A building can stop a run without starting a climb. Let her slide
  // along the face. Only a sustained push after contact counts below.
  if (G.stage >= 3 && runHeld() &&
      tileAt(Math.floor((p.x-nx*(p.r+4))/T),Math.floor((p.y-ny*(p.r+4))/T)) === BUILD) return;
  // Only a wall or a car floors her. A planter, a bin or a post at her shins is a stumble.
  const prop = thingAt(p.x-nx*(p.r+4),p.y-ny*(p.r+4),3);
  const fall = !(prop && !prop.len) && runs && speed > p.speed*.75 && closing >= speed*Math.cos(35*Math.PI/180);
  wallImpact(p,nx,ny,fall);
  if (fall) G.shake = Math.max(G.shake,5);
  sfx(fall ? 'crash' : 'bump');
  if (fall) emit('noise', 'crash', p.x, p.y, { who: p });
}

function bufferStrike(p) {
  const heavy = hit('KeyK','Mouse2');
  if (!heavy && !hit('KeyJ','Mouse0')) return;
  p.buffer = { kind: heavy ? 'heavy' : 'strike', t: .25 };
  p.lastMouse = hit(heavy ? 'Mouse2' : 'Mouse0');
}

// The same window drives release, the sound and the HUD. In particular,
// the last kick can still be recovering when the hold clock fills.
export function palmReady(p) {
  return G.rank >= 3 && p.charging && p.holdT >= .6 && p.atk.phase === 'idle' &&
    !p.channel && !p.auto && !p.dodge && !p.vault && !p.wallRun && !p.climb && !G.fade &&
    !(p.stun > 0 || p.ko > 0 || knockedDown(p));
}

// Building faces follow the grid. Test the intended direction against
// each nearby face normal. Sliding along it can be fast even at 45°.
// Held against the face: no speed left into it (she may still drift along it).
function againstWall(p, axis) {
  return axis === 'x' ? Math.abs(p.vx) < 8 : axis === 'y' ? Math.abs(p.vy) < 8 : false;
}

function pushingWall(p, dx, dy) {
  const reach = girth(p)+8;
  const building = (x,y) => x > T && y > T && x < PW-T && y < PH-T &&
    tileAt(Math.floor(x/T),Math.floor(y/T)) === BUILD;
  // Within about 35 degrees of square, wherever the camera points. Returns the
  // face's axis ('x' or 'y') so the caller can check she is held against it.
  if (!building(p.x+dx*(p.r+14),p.y+dy*(p.r+14))) return null;
  if (Math.abs(dx) >= .82 && building(p.x+Math.sign(dx)*reach,p.y)) return 'x';
  if (Math.abs(dy) >= .82 && building(p.x,p.y+Math.sign(dy)*reach)) return 'y';
  return null;
}

export function updatePlayer(dt) {
  const p = G.player;
  holdTick(dt);                                    // (if src/main.js has not already, this frame: src/input.js)
  p.moving = false;
  // Held up in the Warden's hand (src/climax.js): nothing she presses moves her, until the one thing that does.
  if (G.filing && G.filing.phase === 'held') { G.on.heldFrame(p, dt); return; }
  // Up on the roofs. Step off the edge (or finish a leap over the street) and you are back on the ground.
  const actionDt = dt*(G.slow ? .62 : 1);
  if (p.roof && !p.dodge) {
    if (!onRoofTile(p)) dropOff(p);
    else {
      const roof = roofAt(p.x, p.y);
      p.roofHeight = roof?.roofHeight || 0;
      // The net under all of it: walking about up here she is always somewhere sound (src/roofs.js holds). Every roof
      // action ends with secure itself, so this only catches her being put somewhere by hand; roofNet counts it.
      if (!holds(p)) { roofNet.fixes++; secure(p); }
    }
  }
  if (p.landing) { p.landing.t -= actionDt; if (p.landing.t <= 0) p.landing = null; }
  if (p.clear) {                                     // clear of the wall she has just gone over (clearOfWall)
    const c = p.clear, L = Math.hypot(c.x, c.y), m = Math.min(L, 140*actionDt);
    if (L < .01) p.clear = null;
    else { p.x += c.x/L*m; p.y += c.y/L*m; c.x -= c.x/L*m; c.y -= c.y/L*m; }
  }
  // A fall ends in the three-point landing; let go a little way up a wall, she only drops into a crouch.
  if (p.dropT > 0) { p.dropT -= actionDt; if (p.dropT <= 0) { p.dropT = 0; land(p, p.dropFrom == null || p.dropFrom >= 1.6); p.dropFrom = null; } }
  // Off a wall at a Shade: down out of the kick's arc, onto her feet.
  if (p.wallOff) { p.wallOff.t += dt; if (p.wallOff.t >= p.wallOff.total) { p.wallOff = null; land(p, false); } }
  tire(p, dt);
  if (p.ko > 0) {
    // Down and out: whatever she was doing is settled where she is (a leap, a climb), on the roof or the street.
    if (p.climb || p.dodge || p.overEdge || p.vault) { settleAction(p); p.climb = p.dodge = p.vault = null; p.overEdge = null; }
    p.kickAt = null; secure(p); p.ko -= dt; if (p.ko <= 0) G.on.respawn(); return;
  }
  p.dodgeCd -= dt; p.comboT -= dt; p.buffer.t -= dt;
  // A dodge pressed a moment too early (still landing a vault, still cooling down) is kept for a fifth of a second
  // and fires as soon as it can, so a press is never silently swallowed.
  // Presses mashed while she is knocked down are not kept: getting up must not throw her straight into a dodge.
  // Up on the roofs a press of Space is a leap, and no leap is a last-moment save: there a press waits to see what it
  // is. Let go within RUN_HOLD, it was a tap and she leaps now; still held, it is the run, which takes the leap the
  // gold ring shows at the edge by itself (roofEdge). On the street a press dodges at once (src/input.js runHeld).
  // Under fire it does not wait: a leap then is the last-moment save (a perfect dodge), on the press. A press left
  // waiting longer than a tap could be (a pause, a switch to Max) is forgotten, never a leap out of nowhere later.
  let press = hit('Space') && !knockedDown(p);
  const now = performance.now();
  if (press && p.roof && !p.dodge && down('Space') && !threatened(p)) { p.roofTap = now; press = false; }
  else if (p.roofTap) {
    if (!p.roof || knockedDown(p) || spaceRun() || now - p.roofTap > ROOF_TAP) p.roofTap = 0;
    else if (!down('Space') || threatened(p)) { p.roofTap = 0; press = true; }
  }
  p.dodgeBuf = press ? DODGE_BUFFER : Math.max(0, (p.dodgeBuf || 0) - dt);
  // The dodge a held Space starts with is a run start once the hold is plainly a run, with nobody after her: it was a
  // run, not a dodge, so it leaves no cooldown and no i-frames behind, and a dodge pressed right after (let go, pressed
  // again) comes out on its press instead of being lost. Under threat it stays a dodge, cooldown and all: holds chained
  // into presses must not make a wall of i-frames (Batch I review).
  if (p.runStart && !press) {
    if (!down('Space')) p.runStart = false;
    else if (spaceRun()) {
      p.runStart = false;
      if (!underThreat(p)) { p.dodgeCd = Math.min(p.dodgeCd, p.dodge ? p.dodge.t : 0); p.iframes = 0; }
    }
  }
  if (p.perfectT > 0) p.perfectT -= dt;
  if (p.counterT > 0) p.counterT -= dt;
  if (p.raiseT > 0) p.raiseT -= dt;
  if (p.shotCd > 0) p.shotCd -= dt;
  // Focus drains whatever she is doing: a stun or a task in her hands does not stop the meter.
  if (p.focusOn) { if (!G.between) p.focus -= 24 / mod(p, 'clock') * dt; if (p.focus <= 0) { p.focus = 0; p.focusOn = false; emit('focus', false, 'empty'); } }     // between ticks it does not drain
  else if (G.rank >= 1) p.focus = Math.min(100, p.focus + 2.5 * dt);
  p.atkSpeed = G.slow ? 0.55 : 1;
  // The last of the step in comes before the blow lands, not after it.
  stepIn(p, dt);
  if (p.atk.offWall != null && p.atk.phase !== 'idle') p.atk.offWall += dt;
  updateAttack(p, dt);
  // Between worlds: the keys wait until she is on the other side.
  if (G.fade) { p.vx = p.vy = 0; return; }

  chairSolid(p);
  if (knockedDown(p)) { standUp(p); return; }
  const { mx, my, amt } = moveAxes();
  const moving = mx !== 0 || my !== 0;
  // Where she came to a stop (src/combat.js holds: the street may jostle her a few pixels from it, no more). Anything
  // that moves her on purpose lets it go; put somewhere new (a cut, a jump), it is wherever she is.
  if (moving || p.auto || p.roof || Math.abs(p.kx || 0) + Math.abs(p.ky || 0) > 4) p.restAt = null;
  else if (!p.restAt || Math.hypot(p.x - p.restAt.x, p.y - p.restAt.y) > 60) p.restAt = { x: p.x, y: p.y };
  if (p.seated && seatedFrame(p, dt, moving)) return;

  if (hit('KeyT') && !p.auto) {
    // Lethe takes her as she is: anything half done is dropped, and from a roof she comes down first.
    const up = p.roof, height = p.roofHeight, hang = p.climb ? climbHeight(climbU(p), p.climb.h) : 0;
    breakOff(p); resetAction(p, true);
    if (up) { p.roofHeight = height; dropOff(p); }
    else if (hang > .3) dropFrom(p, hang);
    p.auto = true; p.autoT = 0; p.autoWait = 0; p.path = null; G.on.autopilotOn(); return;
  }
  if (p.auto) {
    if (!(p.autoLock > 0) && (moving || (anyPressed() && !hit('KeyT')))) { p.auto = false; p.path = null; G.on.autopilotOff(p.autoT); }
    else {
      const bx = p.x, by = p.y;
      autopilot(p, dt);
      if (dt > 0) { p.vx = (p.x - bx) / dt; p.vy = (p.y - by) / dt; }     // what she is really doing, for the camera and the wind
      return;
    }
  }

  // Iris asks Max for a hack by its number on the one list (src/hacks.js ORDER): key n is the hack n he fires from his
  // console. src/tick.js askMax does it and says what came of it.
  if (G.stage >= 4) {
    for (let n = 1; n <= 6; n++) if (hit('Digit' + n)) emit('ask', n);
  }

  if (p.channel) {
    const c = p.channel;
    p.focusOn = false;                       // hands busy: time runs at its own pace again
    // A firm channel (a wake) holds through a blow once it is past halfway; moving off it always breaks it.
    const firm = c.firm && c.t >= c.total / 2;
    if (moving || (p.stun > 0 && !firm) || (c.anchor && (!live(c.anchor) || dist(c.anchor, p) > (c.reach || 64)))) {
      breakOff(p, moving ? 'you moved' : p.stun > 0 ? 'you were hit before it took hold' : !live(c.anchor) ? `${c.anchor.name || 'they'} can't be reached now` : `${c.anchor.name || 'they'} moved too far from you`);
    } else {
      c.t += dt;
      if (c.t >= c.total) { p.channel = null; c.done(); }
      return;
    }
  }
  if (p.stun > 0) {
    p.holdT = 0; p.charging = false;
    // Hit on a wall: low on it she comes off; with her hands on the coping she holds on, and goes over after. Hit as
    // she starts down a roof's face, before she is over its coping, she is still on the roof.
    const c = p.climb;
    if (c && c.down && p.roof) { p.climb = p.fell = null; secure(p); }
    else if (c && (c.down || (!c.caught && climbU(p) < CLIMB.catch))) letGo(p);
    p.vaultQ = null; p.wallRun = null; p.kickAt = null; return;
  }

  // Focus belongs to the time controls. It can be switched during a
  // vault or dodge, and affects this very frame of locomotion.
  // Q switches it on and off (the default). Settings › Hold Q for Focus: on the keyboard it lasts while Q is held,
  // and letting go ends it. (The pad's trigger always holds: src/pad.js taps Q on the squeeze and on the release.)
  if (!p.focusOn) p.focusHold = false;
  if (hit('KeyQ') && G.rank >= 1) {
    if (p.focusOn) { p.focusOn = false; emit('focus', false); }
    else if (p.focus > 15) { p.focusOn = true; p.focusHold = (keys.has('KeyQ') || keyPressed.has('KeyQ')) && !!getSetting('holdFocus'); sfx('perfect'); emit('focus', true); }
    else { say(p, 'NEED 16 FOCUS', .8, 'focus'); sfx('deny'); emit('focus', false, 'need'); }
    G.slow = p.focusOn || p.perfectT > 0 || !!p.wallRun;
    p.atkSpeed = G.slow ? .55 : 1;
  } else if (p.focusHold && p.focusOn && !keys.has('KeyQ')) {
    p.focusOn = p.focusHold = false; emit('focus', false);
    G.slow = p.perfectT > 0 || !!p.wallRun;
    p.atkSpeed = G.slow ? .55 : 1;
  }

  if (p.climb?.down) {
    const c = p.climb;
    c.t = Math.max(0, c.t-actionDt);
    const u = climbU(p);
    placeClimb(p, u);
    p.vx = p.vy = 0; p.moving = true; p.facing = c.facing;
    if (p.roof && climbOut(u, c.d0, c.inset) >= 0) p.roof = false;
    if (u <= CLIMB.catch) { letGo(p); emit('down'); }
    return;
  }
  if (p.overEdge) { overTheEdge(p, actionDt); return; }
  if (p.climb) {
    const c = p.climb, u0 = climbU(p);
    // Until her hands are on the coping she can still come off: let go of the push, turn away or dodge.
    // From the catch on she is committed, and goes over.
    const into = moving ? (c.ax ? mx : my) * c.s / Math.hypot(mx, my) : 0;
    if (u0 < CLIMB.catch && !c.caught && (into < .5 || hit('Space'))) { letGo(p); emit('climbOff'); return; }
    c.t = Math.min(c.total, c.t + actionDt);
    const u = climbU(p);
    placeClimb(p, u);
    p.vx = p.vy = 0; p.moving = true; p.facing = c.facing;
    // Above head height nothing on the street can reach her.
    if (climbHeight(u, c.h) > .9) p.iframes = Math.max(p.iframes, .1);
    if (!p.roof && climbOut(u, c.d0, c.inset) < 0) { p.roof = true; p.roofHeight = c.h; }
    if (u >= 1) {
      p.climb = null; p.roof = true; p.gear = 1; secure(p);
      p.landing = { t: .16, total: .16, big: false, slip: true };      // her weight settles onto the roof
      emit('roof', 'climb');
      if (!p.climbed) { p.climbed = true; think('The wall let you. Of course it did. It is not a wall.', 7); tally('Please come down, Iris. That is not what roofs are for.', 7); }
    }
    return;
  }

  if (p.wallRun) {
    const w = p.wallRun;
    w.t += dt; p.moving = true;
    // Off the wall, at whoever is nearest (or straight back out if no one is). Chosen while she coils on the face,
    // so the head and shoulders are already turning to it before the push.
    const out = Math.atan2(-w.wy, -w.wx);
    if (w.t >= w.total * WALL.coil || w.t >= w.total) {
      let ang = out, best = 260;
      for (const g of G.ushers) {
        if (!live(g) || g.roof) continue;
        const d = Math.hypot(g.x - p.x, g.y - p.y), a = Math.atan2(g.y - p.y, g.x - p.x);
        if (d < best && Math.cos(a - out) > -0.2) { best = d; ang = a; }
      }
      w.aim = ang;
    }
    if (w.t >= w.total) {
      p.wallRun = null;
      const ang = w.aim ?? out;
      p.kx = Math.cos(ang) * 700; p.ky = Math.sin(ang) * 700; p.iframes = 0.36; p.facing = ang;
      // The windup shrinks in bullet time. The arc starts at the actual push-off and lands as the follow-through ends.
      if (startAttack(p, 'wallkick', ang)) p.atk.offWall = w.t - w.total;
      p.wallOff = { t: w.t - w.total, total: KICK_AIR, h0: wallRise(1) - WALL.sink };
      p.aimT = null;
      say(p, 'WALL RUN', 0.8);
      sfx('dodge');
    }
    return;
  }

  // Sliding over something. Strike on the way and it turns into a flying kick at whoever is on the far side.
  if (p.vault) {
    const v = p.vault;
    p.iframes = Math.max(p.iframes, 0.1);
    if (G.rank >= 2 && hit('KeyJ', 'Mouse0')) v.kick = true;
    if (slide(p, dt * (G.slow ? 0.62 : 1))) {
      const pace = moving ? Math.max(55,v.pace) : Math.min(55,v.pace);
      p.vx = v.dx * pace; p.vy = v.dy * pace;
      if (!v.kick) land(p, false);
      if (v.kick) {
        let a = Math.atan2(v.dy, v.dx), best = 150;
        for (const g of G.ushers) { const d = dist(g, p), b = Math.atan2(g.y - p.y, g.x - p.x); if (live(g) && d < best && Math.abs(angDiff(b, a)) < 1.2) { best = d; a = b; } }
        p.kx += Math.cos(a) * 430; p.ky += Math.sin(a) * 430; startAttack(p, 'flykick', a); p.aimT = null;
        say(p, 'SLIDE KICK', 0.8);
      }
    }
    return;
  }

  // A buffered press belongs to one obstacle. A cut, release or attack
  // gives control back immediately. Re-plan at takeoff for moving traffic.
  const len = Math.hypot(mx, my) || 1;
  const dx = moving ? mx / len : Math.cos(p.facing), dy = moving ? my / len : Math.sin(p.facing);
  const q = p.vaultQ;
  let takeoff = false;
  if (q) {
    q.t -= dt;
    if (!moving || dx*q.dx + dy*q.dy < .9 || q.t <= 0 || p.roof || p.dodge || p.reaction ||
        p.atk.phase !== 'idle' || hit('Space','KeyJ','KeyK','Mouse0','Mouse2','KeyE')) p.vaultQ = null;
    else {
      const near = vaultAhead(p,dx,dy,30);
      if (near) {
        p.vaultQ = null;
        takeoff = near === q.on && (!near.len || G.rank >= 2);
      }
    }
  }

  const planted = !p.dodge && !p.dropT && (!p.landing || p.landing.t <= (p.landing.big ? .18 : .12));
  // The run is the free run. Held, she takes what is in her way without a second key: over a bench or a
  // planter (a car at rank 2) as she reaches it, and off a roof's edge when there is a roof to land on.
  // A press of Space still does both on demand. With no landing roof she just steps off, as she does walking.
  let auto = false;
  if (p.roof && planted) roofEdge(p, dt, moving, dx, dy, amt);
  else { p.edge = p.aim = null; p.edgePush = 0; }
  if (moving && runHeld() && !q && !(p.dodgeBuf > 0) && planted && p.dodgeCd <= 0 &&
      p.atk.phase === 'idle' && !p.charging && !p.reaction && !p.channel) {
    if (p.roof) {
      // At the parapet, running or pushing into it, with a roof to go to (src/roofs.js: p.aim).
      const e = p.edge;
      auto = !!p.aim && !!e && e.d <= EDGE+8 && ((p.vx*dx+p.vy*dy) > 40 || Math.abs(e.ax === 'x' ? dx : dy) > .5);
    } else {
      const near = vaultAhead(p,dx,dy,30);
      auto = !!near && (!near.len || G.rank >= 2) && !thingAt(p.x,p.y,0) && !!vaultFrom(p,dx,dy);
    }
  }
  if ((takeoff || auto || p.dodgeBuf > 0) && p.dodgeCd <= 0 && planted && (p.roof || !thingAt(p.x,p.y,0))) {
    const fromPress = !takeoff && !auto && p.dodgeBuf > 0;
    p.climbT = 0; p.dodgeBuf = 0;
    const late = !takeoff && !auto && G.stage >= 3 && threatened(p);
    const sp = Math.hypot(p.vx || 0, p.vy || 0);
    const reach = !late && moving && !takeoff && !auto ? vaultReach(p) : 30;
    const ahead = vaultAhead(p, dx, dy, reach);
    if (ahead?.len && G.rank < 2 && !late && !p.sawCarRank) {
      p.sawCarRank = true;
      say(p, 'CAR VAULT  /  RANK 2', 1.2, 'vault');
    }
    const allowed = ahead && (!ahead.len || G.rank >= 2);
    if (allowed && reach > 30 && ahead !== vaultAhead(p,dx,dy,30)) {
      p.vaultQ = { on:ahead, t:.5, dx, dy };
    } else {
      // A fresh press and a queued takeoff share the same fallback.
      // Even a blocked dodge protects her during its normal window.
      const over = allowed && vaultFrom(p,dx,dy);
      if (over) startVault(p,over);
      else {
        if (allowed && !late) say(p, 'NO CLEAR LANDING', .65, 'vault');
        p.holdT = 0; p.charging = false;
        G.slidLate = p.roof;
        p.landing = null;
        if (p.reaction?.wall) { p.reaction = null; p.kx = p.ky = 0; }
        // hold: the press that started it is still down (it may be the start of a run: src/input.js spaceRun).
        p.dodge = { t: p.roof ? LEAP : DODGE, dx, dy, leap: p.roof, sp: moving ? sp : 0, hold: fromPress && down('Space') }; p.wallOff = null;
        p.runStart = !p.roof && p.dodge.hold;
        if (p.roof) {
          // Aimed (src/roofs.js): to a roof in a cone about her heading, landing well inside it. Its clock still runs
          // from LEAP down, at the rate that makes the leap last leapTime. Shift at the edge takes the leap the gold
          // ring is showing (p.aim, planned this frame).
          const plan = (auto && p.aim) || leapPlan(p.x, p.y, dx, dy, p.roofHeight || null, false, girth(p));
          const time = leapTime(plan.range), pace = p.speed*1.18;
          Object.assign(p.dodge, { dx: plan.dx, dy: plan.dy, plan, time, edgeU: leapAt(plan.entry, pace, plan.range, time) });
          p.facing = Math.atan2(plan.dy, plan.dx); p.aim = null; p.edgePush = 0;
        }
        if (p.roof) { say(p, 'LEAP', 0.6); emit('noise', 'leap', p.x, p.y, { who: p }); }
        p.atk.phase = 'idle'; p.buffer.t = 0; p.kickAt = null;
        p.vx = p.vy = 0;
      }
      p.dodgeCd = p.roof ? 0.7 : 0.55; p.iframes = 0.34;
      // With nothing after her, a press is as likely the start of a run: the quiet sound of a burst (src/audio.js).
      sfx(pressSound(p, late, fromPress));
      if (!p.roof) emit('dodge', late);           // lesson events (src/lessons.js): once per dodge, never per frame
      if (late) {
        slipBolts(p);                                            // a bolt slipped late never lands (src/guns.js)
        p.perfectT = p.counterT = p.perfectTotal = 2.3 * mod(p, 'clock'); p.focus = Math.min(100, p.focus + 20);
        p.stamina = Math.min(100, p.stamina + STAMINA.late);      // a clean slip gives her breath back
        G.fx.push({ type: 'ring', x: p.x, y: p.y, r: 10, t: 0, life: 0.5, color: '#2aa7c9', owner: p });
        say(p, 'BETWEEN TICKS', 1.1);
        sfx('perfect'); emit('perfect');
      }
    }
  }
  if (p.vault) { p.facing = Math.atan2(p.vault.dy,p.vault.dx); return; }
  if (p.dodge?.wall && wallHold(p, dt)) return;
  if (p.dodge) {
    const dg = p.dodge, bx = p.x, by = p.y, step = Math.min(dg.t,(dg.leap && G.slow ? dt*.62 : dt)*(dg.leap ? LEAP/dg.time : 1));
    // Keep the gap she can clear constant at every refresh rate. Start
    // and end at roof pace, spending the extra speed over the street.
    const roofPace = p.speed*1.18;
    const want = dg.leap
      ? leapDistance(1-(dg.t-step)/LEAP,roofPace,dg.plan.range,dg.time)-leapDistance(1-dg.t/LEAP,roofPace,dg.plan.range,dg.time)
      : (dodgeDistance(1-(dg.t-step)/DODGE)-dodgeDistance(1-dg.t/DODGE))*(G.slow ? .62 : 1);
    // A slow frame can carry a dodge through a whole post. Stop at
    // the first blocked substep, preserving the full clear-street range.
    const steps = dg.leap ? 1 : Math.max(1,Math.ceil(want / 5));
    for (let j = 0; j < steps; j++) {
      const x = p.x, y = p.y;
      moveEntity(p, dg.dx * want/steps, dg.dy * want/steps);
      if (dg.leap) break;
      clearCars(p);
      if ((p.x-x)*dg.dx + (p.y-y)*dg.dy < .3*want/steps) {
        if (Math.abs((p.x-x)*dg.dy - (p.y-y)*dg.dx) > .4*want/steps) { p.x = x; p.y = y; }
        dg.blocked = true; break;
      }
    }
    dg.t -= step;
    // Only a building (or the tower) is a wall to run up: a post, a trunk or a shelter just stops her.
    const wx = p.x + dg.dx * (p.r + 8), wy = p.y + dg.dy * (p.r + 8), wt = tileAt(Math.floor(wx / T), Math.floor(wy / T));
    if (!dg.leap && Math.hypot(p.x - bx, p.y - by) < want * 0.35 && (wt === BUILD || wt === TOWER)) {
      // Dodged straight into a wall. Under threat, or tapped (let go already), at rank 2 it is the wall kick. With nothing
      // after her and the press still held, it may be the start of a run into the wall: she waits there (wallHold) until
      // it is plainly one or the other.
      if (dg.hold && down('Space') && G.stage >= 3 && !threatened(p)) { dg.wall = true; dg.blocked = true; dg.wallT = 0; p.vx = p.vy = 0; return; }
      if (G.rank >= 2) { wallKick(p, dg); return; }
    }
    if (G.rank >= 2 && !dg.leap && hit('KeyJ', 'Mouse0')) {
      // Strike mid-dodge: carry the momentum into a flying kick.
      p.dodge = null; p.kx += dg.dx * 430; p.ky += dg.dy * 430;
      startAttack(p, 'flykick', Math.atan2(dg.dy, dg.dx)); p.aimT = null;
      say(p, 'FLYING KICK', 0.8);
      return;
    }
    // Before learning the flying kick, a counter tapped as the dodge
    // ends should still come out on the first free frame.
    if (!dg.leap && dg.t <= .12) bufferStrike(p);
    // A leap that ends over the street drops her in the same moment, from the height she leapt at.
    if (dg.t <= 1e-8) {
      p.dodge = null;
      // Out of a dodge she keeps the pace she went in with: a sidestep on the run is not a stop and restart.
      if (!dg.leap && !dg.blocked && dg.sp && moving) { const sp = Math.min(dg.sp, p.speed); p.vx = mx / (Math.hypot(mx, my) || 1) * sp; p.vy = my / (Math.hypot(mx, my) || 1) * sp; }
      if (dg.leap) {
        p.facing = Math.atan2(dg.dy,dg.dx);
        const kind = dg.plan.kind;
        if (kind === 'catch') { catchLedge(p, dg.plan); emit('leap', kind); }
        else if (kind === 'wall') hitFace(p);
        else {
          // Down on a roof: at a sound place on it (an aimed landing is at one; a leap at nothing that comes down on a
          // roof is put onto the nearest, if it is close, and is a miss if not), at a little over half pace, so she
          // gathers herself there. Anywhere else she drops.
          const b = onRoofTile(p) ? roofAt(p.x, p.y) : null, q = b && roofSpot(b, p.x, p.y, girth(p), kind === 'land' ? 32 : 16);
          if (q) {
            p.x = q.x; p.y = q.y; p.roofHeight = b.roofHeight;
            p.vx = dg.dx*roofPace*.6; p.vy = dg.dy*roofPace*.6;
            land(p, false); emit('leap', kind);
          } else { p.vx = dg.dx*roofPace; p.vy = dg.dy*roofPace; dropOff(p,true); }
        }
        secure(p);
      } else if (!dg.blocked && !p.perfectT) land(p,false,true);
    }
    return;
  }

  // Stop: every Shade freezes where it stands.
  if (p.stopCd > 0) p.stopCd -= dt;
  if (hit('KeyF') && G.rank >= 4) {
    if (p.stopCd > 0) say(p, `STOP · ${Math.ceil(p.stopCd)}s`, 0.7, 'stop');
    else {
      G.hold = Math.max(G.hold, 4); p.stopCd = G.between ? 2 : 40; p.raiseT = 1.1;      // she lifts a hand, and it all stops (between ticks, for nothing)
      G.fx.push({ type: 'ring', x: p.x, y: p.y, r: 20, t: 0, life: 0.7, color: '#2aa7c9', owner: p });
      say(p, 'STOP', 1.1, 'stop');
      sfx('perfect'); emit('stop');                                // (src/lessons.js L23)
    }
  }
  if (hit('KeyG')) G.on.callFighter();

  // The pistol: aims itself at the nearest Shade you can see, and tells Lethe exactly where you are.
  if (hit('KeyL') && p.atk.phase === 'idle' && !p.dodge) {
    if (p.ammo <= 0) { if (p.hadGun) say(p, 'EMPTY', 0.6, 'gun'); }
    // From a roof the bolt would only hit the roof she stands on: no shot, and nothing spent.
    else if (p.roof) { say(p, 'NO SHOT', 0.6, 'gun'); sfx('deny'); }
    else if (p.shotCd <= 0) {
      let best = null, bd = 520;
      for (const e of G.ents) { if ((e.kind !== 'usher' && e.kind !== 'registrar') || !targetable(e) || e.leaving) continue; const d = dist(e, p); if (d < bd && lineClear(p, e) && !covered(p, e)) { bd = d; best = e; } }
      if (best) p.facing = Math.atan2(best.y - p.y, best.x - p.x);
      fire(p, p.facing, 520, 22); p.ammo--; p.shotCd = 0.35; p.channel = null;
      G.on.shotFired(); emit('shot');                              // (src/lessons.js: the pistol)
    }
  }

  if (hit('KeyE')) { G.on.interact(); return; }

  // Strikes are buffered briefly so a combo chains even if the key lands a little early.
  bufferStrike(p);
  if (p.buffer.t > 0 && p.atk.phase === 'idle') {
    let kind = 'sweep';
    if (p.buffer.kind === 'strike') {
      if (p.comboT <= 0) p.combo = 0;
      kind = COMBO[p.combo];
      p.combo = (p.combo + 1) % COMBO.length; p.comboT = 0.75;
    } else p.combo = 0;
    const last = p.buffer.kind === 'strike' && p.combo === 0;
    strike(p, kind, last ? 0.32 : 0);
    if (last) for (const u of G.ushers) if (dist(u, p) < 160 && u.alive) u.hold = Math.max(u.hold || 0, 0.7);   // and they hold too
    p.buffer.t = 0;
  }

  // Start charging with the press. The opener can finish underneath
  // the hold, so the same hold works on a hit, miss or slowed strike.
  if (down('KeyJ', 'Mouse0')) {
    if (G.rank >= 3) {
      const ready = palmReady(p);
      p.holdT = Math.min(.6, p.holdT + dt + 1e-10);
      p.charging = p.holdT >= .20 && p.atk.phase === 'idle';
      if (!ready && palmReady(p)) sfx('pip');
    }
  } else {
    if (palmReady(p)) {
      strike(p, 'palm'); p.combo = 0;
    } else if (p.charging && G.rank >= 3) emit('palmEarly');      // let go before the palm was ready (src/lessons.js L21)
    p.holdT = 0; p.charging = false;
  }

  // Jog by default. C is a measured walking pace for lining up a jump
  // or approaching a conversation without overshooting it.
  const fighting = G.stage >= 3 && G.ushers.some(u => u.target === p && !u.leaving);
  // Roofs and fights are run pace for free. On the street the run (Space held, or Shift) is a sprint while she has the breath for it.
  const shift = runHeld(), sprint = shift && !p.roof && !fighting && canSprint(p);
  // On a roof the run is free (no breath spent) but no longer forced: a jog, a walk with C, and the run held.
  const runs = (p.roof && shift) || fighting || sprint;
  const walk = down('KeyC') && !shift;
  // The run builds into a sprint over a few steps and eases back the same way. A fight is quicker.
  p.gear = clamp(p.gear + (runs && moving && !walk ? dt/(p.roof ? dt : fighting ? STAMINA.fight : STAMINA.up) : -dt/STAMINA.down), 0, 1);
  let tvx = 0, tvy = 0;
  if (moving) {
    // Bullet time slows Iris too, only far less than the world: about 0.6 against its 0.22.
    const pace = (G.slow ? 0.62 : 1) * (p.dropT > 0 ? 0.6 : 1) * (p.landing && p.landing.big && p.landing.t > 0.18 ? 0 : 1);
    const len = Math.hypot(mx, my), sp = pace * mod(p, 'pace') * (p.atk.phase === 'idle' ? p.speed : p.speed * 0.35) * (walk ? .275 : (.62 + .38*ease(p.gear)) * (runs ? 1 : stroll(amt))) * (G.weak ? 0.78 : 1) * (p.charging ? 0.5 : 1) * (p.roof ? 1.18 : 1);
    const top = p.hand ? Math.min(sp, p.handPace || 120) : sp;      // holding a hand: no faster than they can keep up
    tvx = mx / len * top; tvy = my / len * top;
    // Coming up to a roof's edge with nowhere to leap to, she brakes into the parapet over her last strides
    // instead of hitting it (or going over it: src/world.js keeps her inside it).
    const e = p.roof && !p.overEdge && !p.aim ? p.edge : null;
    if (e) {
      const nx = e.ax === 'x' ? e.s : 0, ny = e.ax === 'y' ? e.s : 0, out = tvx*nx+tvy*ny;
      if (out > 0) { const cut = out-Math.min(out, Math.max(40, out*clamp((e.d-EDGE)/22, 0, 1))); tvx -= nx*cut; tvy -= ny*cut; }      // down to a walk onto it
    }
  }
  const oldX = p.vx || 0, oldY = p.vy || 0;
  const k = response(p.vx || 0, p.vy || 0, tvx, tvy, p.atk.phase !== 'idle', dt);
  // Carry one short braking step out of a sprint.
  // Walking, running in a fight or mid-attack, she still stops at once.
  const sp0 = Math.hypot(p.vx || 0, p.vy || 0);
  if (moving || fighting || p.atk.phase !== 'idle' || sp0 < 1) p.braking = false;
  else if (sp0 > 100) p.braking = true;
  if (p.braking) {
    // Constant deceleration keeps the stop predictable.
    const left = Math.max(0, sp0 - 870 * dt) / sp0; p.vx *= left; p.vy *= left;
  } else { p.vx = (p.vx || 0) + (tvx - (p.vx || 0)) * k; p.vy = (p.vy || 0) + (tvy - (p.vy || 0)) * k; }
  if (!moving && p.vx * p.vx + p.vy * p.vy < 25) p.vx = p.vy = 0;
  if (p.vx || p.vy) streetStep(p,dt,moving,runs,oldX,oldY);
  // Only a sprint that is really covering ground costs anything. Between ticks she barely tires.
  if (sprint && moving && !walk && Math.hypot(p.vx,p.vy) > 50) {
    p.stamina -= STAMINA.drain*(G.slow ? .5 : 1)*dt; p.restT = 0;
    if (p.stamina <= 0) { p.stamina = 0; p.winded = p.spent = true; say(p, 'WINDED', .9, 'wind'); sfx('deny'); }
  }
  if (knockedDown(p)) return;
  if (!moving && (p.vx || p.vy)) p.moving = true;           // still slowing to a stop: keep the legs going
  if (p.roof && !onRoofTile(p)) dropOff(p);
  if (!moving) p.climbT = 0;
  if (moving) {
    const face = pushingWall(p,dx,dy);
    const wall = G.stage >= 3 && !p.roof && !p.landing && !(p.dropT > 0) && !p.wallOff &&
      p.atk.phase === 'idle' && !p.charging && runHeld() &&
      againstWall(p,face) && face;
    // Run into the face at a sprint and she is already going up it: the push still has to be held, only for less.
    p.fastT = Math.hypot(oldX, oldY) > 110 ? 0 : (p.fastT ?? 1) + dt;
    if (wall && !p.climbT) p.climbIn = p.fastT < .1;
    p.climbT = wall ? p.climbT + dt : 0;
    const gate = p.climbIn ? CLIMB_IN.fast : CLIMB_IN.held;
    if (p.climbT >= gate && (p.winded || p.stamina < STAMINA.climb)) {
      p.climbT = 0;
      if (!(p.noBreathT > G.t)) { p.noBreathT = G.t + 1.2; say(p, 'NO BREATH', .8, 'wind'); sfx('deny'); }
    } else if (p.climbT >= gate && startClimb(p, wall === 'x' ? dx : 0, wall === 'y' ? dy : 0, p.climbIn)) {
      p.stamina -= STAMINA.climb; p.restT = 0; emit('climb');
      sfx('dodge'); emit('noise', 'climb', p.x, p.y, { who: p, roof: false });
      return;
    }
    if (p.atk.phase === 'idle' && !(p.landing?.big && p.landing.t > .18)) p.facing = Math.atan2(my, mx);
    p.moving = true;
  }
}

// Traffic on Elysium's streets. Cars keep to their lane, stop at red lights, and stop for anyone in the road.
// Nobody is ever run over: Lethe would not allow it. Only the 3D view has cars; the flat view has none.
import { G } from './state.js';
import { T, W, H, PW, PH, girth, tileAt, ROAD, crossingAt, roomAt, openAt, moveEntity, findPath } from './world.js';
import { mulberry } from './util.js';
import { sfx } from './audio.js';

export const cars = [];
export const CYCLE = 18;                          // seconds for one full turn of the lights
const LANE = 0.75 * T, OUT = 14 * T;              // lane offset from the road's centre line; how far past the map a car goes before it comes round again
const MAX = 6.2 * T, ACC = 5 * T, BRAKE = 16 * T;
const COLORS = ['#c8423a', '#2f5d8a', '#e9e4da', '#2b2d31', '#7d8a8f', '#d9a33b', '#3f7d5c', '#8c3b5e', '#b9c3c9', '#5b4636'];
const KINDS = ['car_sedan', 'car_sedan', 'car_hatch', 'car_hatch', 'car_van'];
const LEN = { car_sedan: 3.05, car_hatch: 2.7, car_van: 3.3 }, WID = 1.45;

// The centre lines of the streets, in pixels.
export const hRoads = [], vRoads = [];
for (let y = 0; y < H; y += 13) hRoads.push((y + 1.5) * T);
for (let x = 0; x < W; x += 15) vRoads.push((x + 1.5) * T);

// Which way is green: 'h' for east-west traffic, 'v' for north-south. A short all-red gap between.
export function lightFor(axis, t = G.t) {
  const k = (t % CYCLE) / CYCLE;
  const mine = axis === 'h' ? k : (k + 0.5) % 1;
  return mine < 0.39 ? 'green' : mine < 0.47 ? 'amber' : 'red';
}

export function initTraffic(n = 18) {
  cars.length = 0;
  const rng = mulberry(29);
  for (let i = 0; i < n; i++) {
    const horiz = i % 2 === 0, sign = rng() < 0.5 ? 1 : -1;
    const kind = KINDS[Math.floor(rng() * KINDS.length)];
    const c = { id: 'car' + i, kind, color: COLORS[Math.floor(rng() * COLORS.length)], len: LEN[kind] * T, wid: WID * T, v: 0, stopT: 0, roll: 0, hurt: 0, hurtT: -99 };
    if (horiz) {
      const y = hRoads[Math.floor(rng() * hRoads.length)];
      c.dx = sign; c.dy = 0; c.x = rng() * PW; c.y = y + sign * LANE;          // keep right: eastbound drives on the south side
    } else {
      const x = vRoads[Math.floor(rng() * vRoads.length)];
      c.dx = 0; c.dy = sign; c.y = rng() * PH; c.x = x - sign * LANE;
    }
    cars.push(c);
  }
  // Spread out any that landed on top of each other.
  for (const c of cars) for (const o of cars) if (o !== c && Math.abs(o.x - c.x) < c.len && Math.abs(o.y - c.y) < c.len) { if (c.dx) c.x = (c.x + 3 * c.len) % PW; else c.y = (c.y + 3 * c.len) % PH; }
}

// Where a point is from a car: how far ahead of its front bumper (along), and how far off its centre line (side,
// signed: which side of it).
const along = (c, x, y) => (x - c.x) * c.dx + (y - c.y) * c.dy - c.len / 2;
const side = (c, x, y) => (x - c.x) * c.dy - (y - c.y) * c.dx;
// Half of another car's footprint, measured along this car's way and across it.
const halfAlong = (c, o) => (!o.dx === !c.dx ? o.len : o.wid) / 2, halfSide = (c, o) => (!o.dx === !c.dx ? o.wid : o.len) / 2;
// Oncoming traffic: the same road the other way. It keeps to its own lane (every car does), so it is never in the way.
const oncoming = (c, o) => o.dx === -c.dx && o.dy === -c.dy;
// Someone on foot in this car's lane, or on the road and walking into it.
// (Someone on the pavement with only an elbow over the kerb counts only if they would really be touched.)
function inLane(c, e, r, reach) {
  const s = side(c, e.x, e.y), lane = c.wid / 2 + (e.kerbside ? girth(e) : r + 4);
  if (Math.abs(s) < lane) return true;
  if (Math.abs(s) > lane + reach || !e.moving) return false;
  return s * (Math.cos(e.facing) * c.dy - Math.sin(e.facing) * c.dx) < -0.4 * Math.abs(s);       // out on the road, heading across into it
}
// Everyone on foot who is out in the road, or on the pavement with some of them over the kerb. (Further back on the
// pavement they are no car's business.)
const roadAt = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
const onRoad = e => roadAt(e.x, e.y);
// Gathered once a frame: the few out in the road or at its edge are all any car has to look at.
const foot = [];
// At a place of their own (seated, or a resident at a seat, a desk, a spot they went to): not just passing.
const atPlace = e => !!e.seated || (e.kind === 'resident' && !!(e.act && (e.act.eatAt || e.act.spot || e.act.seat) && e.act.phase !== 'travel'));
function gatherFoot() {
  foot.length = 0;
  const near = e => {
    if (onRoad(e)) { e.kerbside = false; foot.push(e); return; }
    // At a place of their own by the kerb (a café seat, a desk: never stepped back off it, offRoad), they stay put on
    // the pavement: the cars brush past, as they would. (A soak had a car wait out three greens on one at a table.)
    if (atPlace(e)) return;
    const g = girth(e);
    if (roadAt(e.x - g, e.y) || roadAt(e.x + g, e.y) || roadAt(e.x, e.y - g) || roadAt(e.x, e.y + g)) { e.kerbside = true; foot.push(e); }
  };
  for (const e of G.ents) if (e.alive && !e.away && !e.roof) near(e);
  for (const e of G.extras) near(e);
}

// What is in the box just ahead of this car: someone on foot ('someone'), the car in its way, or null. Only what is
// really in its lane counts: a car in the other lane, or one beside it, is not ahead.
// A Watcher who has stood in a car's way a while is nudged through (src/traffic.js updateTraffic): not waited for.
// So is a fist fight out in the road (people of the street brawling in a junction): the cars wait on it a while, then
// lean on the horn and creep through, easing the brawlers out of the lane. (A soak had two at it in a junction for
// a minute and a half, the traffic queued back over three junctions.)
const pushy = e => e.kind === 'usher' || e.kind === 'registrar' || (e.kind === 'resident' && e.act && e.act.type === 'fight');
// Out in a junction: its middle, over the other road (a car there clears it, src/traffic.js exitBlocked).
const inBox = c => (c.dx ? vRoads : hRoads).some(m => Math.abs((c.dx ? c.x : c.y) - m) < 1.5 * T + c.len / 2);
function blockedAhead(c, look) {
  const box = inBox(c);
  for (const e of foot) {
    if (c.nudge && pushy(e)) continue;
    // One out in a junction goes on past those on the pavement at its corners, waiting to cross: they wait for it,
    // and it on them, else. (A car stood half a minute across a junction on two at a corner, and the other road's
    // whole green with it.) Anyone out in the road it waits for, as ever; and anyone walking along the kerb's very
    // edge with a shoulder in its lane (they are gone in a moment: it was running them aside).
    if (box && e.kerbside && !e.moving) continue;
    const a = along(c, e.x, e.y), r = e.r || 10;
    if (a > -c.len * 0.4 && a < look + r && inLane(c, e, r, 0)) { c.blockWho = e; return 'someone'; }
  }
  let best = null, bd = Infinity;
  for (const o of cars) {
    if (o === c || oncoming(c, o) || (c.passT > 0 && c.pass === o)) continue;
    const a = along(c, o.x, o.y), ha = halfAlong(c, o);
    if (a - ha < look && a + ha > -c.len * 0.4 && Math.abs(side(c, o.x, o.y)) < c.wid / 2 + halfSide(c, o) + 2 && a - ha < bd) { bd = a - ha; best = o; }
  }
  return best;
}

// The next junction this car will cross, and how far its front bumper is from the stop line.
function toStopLine(c) {
  const front = c.dx ? c.x + c.dx * c.len / 2 : c.y + c.dy * c.len / 2, dir = c.dx || c.dy;
  const lines = c.dx ? vRoads : hRoads;            // a car on an east-west road stops for the north-south roads it crosses
  let best = Infinity;
  for (const m of lines) {
    const stop = m - dir * 2.5 * T - dir * 4;      // short of the zebra crossing, whichever side of the junction it is on
    const d = (stop - front) * dir;
    if (d > -2 && d < best) { best = d; c.jm = m; }
  }
  return best;
}
// A car from the other road still out in the junction ahead (it stopped in it for someone on the zebra, and the lights
// changed meanwhile): it is let clear before this one goes in on its green. (A soak had one drive into the side of it.)
function boxTaken(c) {
  const m = c.jm, road = c.dx ? hRoads.reduce((a, b) => Math.abs(b - c.y) < Math.abs(a - c.y) ? b : a) : vRoads.reduce((a, b) => Math.abs(b - c.x) < Math.abs(a - c.x) ? b : a);
  // Along its own road, out as far as the zebras: one past its stop line, stopped on a zebra for someone, is in the
  // way too, and drives on into the box when they are by. (A soak had one crawl off a zebra into the side of a car
  // that came through on its green, the zebra just outside the box.) One waiting at its line is not.
  const jx = c.dx ? m : road, jy = c.dx ? road : m, B = 1.5 * T, Z = 2.5 * T;
  return cars.some(o => o !== c && !o.dx !== !c.dx && Math.abs(o.x - jx) < (o.dx ? Z : B) + (o.dx ? o.len : o.wid) / 2 && Math.abs(o.y - jy) < (o.dx ? B : Z) + (o.dx ? o.wid : o.len) / 2);
}
// Keep the box clear: from the stop line, a car goes on only if it can get all the way over, past the zebra on the far
// side, without stopping. Not while anyone is on the zebras in its way or walking into its lane on them, a car is
// still crossing the junction in its lane, or the queue on the far side has no room for it. So a car never waits on a
// zebra or inside a junction, and nobody on foot is ever penned in by one.
const BOX = 5 * T + 12;                            // the stop line to the far edge of the far zebra, near enough
function exitBlocked(c, d) {
  const end = d + BOX + c.len, green = lightFor(c.dx ? 'h' : 'v') === 'green';
  for (const e of foot) {
    const a = along(c, e.x, e.y), r = e.r || 10;
    // (On its green, those still on the pavement heading for the zebras over its road wait at the kerb for their own
    // turn, src/traffic.js kerbWait: only someone already over the kerb is in its way. At a busy corner a stream of
    // them walking up to the kerb held a car through three greens.)
    if (!(a > d - r && a < d + BOX + r && inLane(c, e, r, green && !onRoad(e) ? 0 : 2.2 * T))) continue;
    // A Watcher standing over the junction or on the far zebra: waited on as anyone is, and nudged past the same.
    if (pushy(e)) { c.boxW = e; if (c.nudge) continue; }
    c.blockWho = e; return 'someone';
  }
  for (const o of cars) {
    if (o === c || oncoming(c, o)) continue;
    const a = along(c, o.x, o.y), ha = halfAlong(c, o);
    if (a + ha < d || a - ha > end || Math.abs(side(c, o.x, o.y)) >= c.wid / 2 + halfSide(c, o) + 2) continue;
    if (!o.dx !== !c.dx) { if (a - ha < d + BOX) return o; }                    // still crossing the junction
    // A slow queue on the far side; or one that soon will be, the lights past it not green in 3 s: all along a road
    // they change together. (One went in at the end of a green behind a car that then stopped at the next red, and
    // stood across the junction for the other road's whole green: 26 s.)
    // (Not for a car already committed to an amber, too close to stop: it is going over, and braking for the lights
    // ahead only left it crawling through the box as the other road's green came.)
    else if (o.v < 0.4 * MAX || lightFor(c.dx ? 'h' : 'v', G.t + 3) !== 'green' && !(lightFor(c.dx ? 'h' : 'v') === 'amber' && goAmber(c, d))) return o;
  }
  return null;
}

export function updateTraffic(dt) {
  if (!G.is3d || !cars.length) return;
  gatherFoot();
  for (const c of cars) {
    c.hornT = (c.hornT || 0) - dt; c.passT = (c.passT || 0) - dt; c.yieldT = (c.yieldT || 0) - dt; if (c.yieldT <= 0) c.knot = null;
    const axis = c.dx ? 'h' : 'v', light = lightFor(axis);
    c.blockWho = null;
    const block = c.block = blockedAhead(c, 1.6 * T + c.v * 0.55);
    // A Watcher standing in the road (they stand where they like) is not waited for forever: after a few seconds the
    // car leans on the horn and creeps on through, easing them aside (clearCars), until it is past.
    const boxW = c.boxW && c.boxW.alive !== false && !c.boxW.away ? c.boxW : null; c.boxW = null;      // (exitBlocked, last frame)
    const watcher = c.nudge || (block === 'someone' && pushy(c.blockWho)) || boxW || (c.waitW > 0 && c.v < 0.5 * T) ? nudging(c) || boxW : null;
    // (Counted down, not wiped, the moment none is in the way: a Watcher fighting at the lane's edge, in and out of
    // it, started the count over and over, and a car stood 28 s behind one. Kept a little past NUDGE, so a nudge under
    // way lasts a second after the last sight of one.)
    c.waitW = watcher ? Math.min(NUDGE + 1, (c.waitW || 0) + dt) : Math.max(0, (c.waitW || 0) - dt);
    if (c.waitW > NUDGE && !c.nudge) { c.nudge = true; if (G.realm === 'sim' && Math.hypot(c.x - G.player.x, c.y - G.player.y) < 330) sfx('horn', c); }
    if (c.nudge && !watcher && c.waitW < NUDGE) c.nudge = false;
    if (c.nudge) c.block = blockedAhead(c, 1.6 * T + c.v * 0.55);         // anything else in its way still stops it
    let want = c.nudge ? 1.5 * T : MAX;
    if (c.block) want = 0;
    if (c.alarm > 0 || c.hurt > 0.5 && G.wt - c.hurtT < 8) want = 0;          // just been hit: it stays put and complains
    if (c.held > 0) { c.held -= dt; want = 0; if (c.v > 0) c.v = Math.max(0, c.v - 3 * BRAKE * dt); }     // jammed by Argus: stopped dead
    if (block === 'someone' && c.v > 2.4 * T && c.hornT <= 0) { c.hornT = 4; if (G.realm === 'sim' && Math.hypot(c.x - G.player.x, c.y - G.player.y) < 330) sfx('horn', c); }
    const d = toStopLine(c);
    if (d < 2.6 * T + c.v * 0.35) {
      // A red (or an amber it can still stop for), or no way over the junction: it waits at the line.
      const stop = light === 'red' || (light === 'amber' && !goAmber(c, d));
      if (stop || (want > 0 && d > 0 && (exitBlocked(c, d) || boxTaken(c)))) want = Math.min(want, Math.max(0, (d - 4) * 2.2));
    }
    if (c.yieldT > 0) want = 0;
    const was = c.v;
    // Giving way in a knot (unknot below): it backs out of the others' way, if the road behind it is clear. With
    // nowhere to back into, the others are let past it (the last resort: for a moment they drive through it).
    // (A car giving way with no knot on record, seen once in Batch C's Chrome check after Iris was moved by hand: it
    // just waits out its yield, instead of stopping the frame.)
    if (c.yieldT > 0 && c.knot && c.knot.some(m => m !== c && m.block === c) && c.backed < 2 * T) {
      if (clearBehind(c)) { c.v = -1.2 * T; c.backed += 1.2 * T * dt; }
      else { if (!(c.knot.some(m => m.passT > 0))) knots.pass++; for (const m of c.knot) if (m !== c) { m.pass = c; m.passT = 2; } c.v = 0; }
    }
    else c.v = want > Math.max(0, c.v) ? Math.min(want, Math.max(0, c.v) + ACC * dt) : Math.max(want, Math.max(0, c.v) - BRAKE * dt);
    if (dt > 0) c.acc = (c.v - was) / dt / T;                                // tiles/s², for the nose to dip by
    c.x += c.dx * c.v * dt; c.y += c.dy * c.v * dt;
    c.roll += c.v * dt / (0.3 * T);
    if (c.hurt && (c.x > PW + OUT || c.x < -OUT || c.y > PH + OUT || c.y < -OUT)) { c.hurt = 0; c.dents = []; }
    wrap(c);
    c.braking = want < c.v - 1 || c.v < 2;
    c.stopT = Math.abs(c.v) < 2 && !(c.held > 0) ? c.stopT + dt : 0;
    c.slowT = Math.abs(c.v) < 0.5 * T ? (c.slowT || 0) + dt : 0;            // stood or creeping in a queue
  }
  unknot();
  // Nobody stands inside a car: anyone overlapping one is eased out to the side.
  for (const e of G.ents) {
    if (!e.alive || e.away || e.roof || e.vault) continue;
    clearCars(e, dt);
  }
  for (const e of G.extras) clearCars(e, dt);
}

// Out past the edge of the map, a car comes round again at the other edge, in its own lane: only once the way in is
// clear (never on top of a car there); till then it waits out of sight at the far edge.
function wrap(c) {
  const lim = c.dx ? PW + OUT : PH + OUT, pos = c.dx ? c.x : c.y, dir = c.dx || c.dy;
  if (dir > 0 ? pos <= lim : pos >= -OUT) return;
  const entry = dir > 0 ? -OUT : lim;
  const busy = cars.some(o => o !== c && o.dx === c.dx && o.dy === c.dy && (c.dx ? Math.abs(o.y - c.y) < 4 && Math.abs(o.x - entry) < c.len + o.len : Math.abs(o.x - c.x) < 4 && Math.abs(o.y - entry) < c.len + o.len));
  if (busy) { if (c.dx) c.x = dir > 0 ? lim : -OUT; else c.y = dir > 0 ? lim : -OUT; c.v = 0; return; }
  if (c.dx) c.x = entry; else c.y = entry;
}
export const NUDGE = 3;                            // seconds a car waits on a Watcher in its way before creeping through
// A Watcher in a car's way, or (nudging through) not yet left behind beside it: once it is nudging, as far ahead as
// over the junction, so a car that has started past one standing there creeps on to them, not off at speed.
function nudging(c) {
  const reach = (c.nudge ? BOX + 2 * T : 1.6 * T);
  for (const e of foot) if (pushy(e)) { const a = along(c, e.x, e.y); if (a > -c.len - e.r && a < reach + e.r && Math.abs(side(c, e.x, e.y)) < c.wid / 2 + e.r + 6) return e; }
  return null;
}
// Those who give chase (Watchers, the Warden) walk a route that knows nothing of cars. Up against one that stands
// between them and whoever they are after, they slip along it, round it the side their quarry is (or the nearer),
// as the street's own people do (clearCars), instead of pressing against it and being pushed back for ever. Returns
// the car they are up against and in the way of (src/agents.js has a Watcher getting nowhere against one come over it).
// Of a car's two sides, the one to go along (+1 or -1 across it): this one, unless it has no room along the car and
// the other has. (Room: clear of walls and furniture, a body's width out from its flank, at its ends and middle.)
function sideRoom(c, e, own) {
  const g = girth(e), out = c.wid / 2 + g + 2;
  const room = s => [-.5, 0, .5].every(k => openAt(c.x + c.dx * k * c.len + (c.dx ? 0 : s * out), c.y + c.dy * k * c.len + (c.dx ? s * out : 0), g));
  return room(own) || !room(-own) ? own : -own;
}
// Does the straight line from (ax, ay) to (bx, by) pass through the box of half-sizes (hx, hy) round (cx, cy)?
function segBox(ax, ay, bx, by, cx, cy, hx, hy) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[ax, bx - ax, cx - hx, cx + hx], [ay, by - ay, cy - hy, cy + hy]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let u = (lo - p) / d, v = (hi - p) / d; if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false;
  }
  return true;
}
export function slipCar(e, o, step, far = o, next = null) {
  if (!G.is3d || e.roof || e.vault || !(step > 0)) return null;
  const g = girth(e) + 3;
  for (const c of cars) {
    const ox = e.x - c.x, oy = e.y - c.y;
    if (Math.abs(ox) > 60 + g || Math.abs(oy) > 60 + g) continue;
    const hx = (c.dx ? c.len : c.wid) / 2 + g, hy = (c.dx ? c.wid : c.len) / 2 + g;
    if (Math.abs(ox) >= hx || Math.abs(oy) >= hy) continue;
    // Only a car really in the way: the straight line from them to where they are going crosses it (a body's width
    // round it). One beside them, the way on clear along it, is no business of this: a Watcher walking the kerb past a
    // queue, Iris ahead, met a post by a car's flank, was turned back along the car, and at last vaulted it, away
    // over the road. (Their route goes round the post; the planner knows the furniture, src/nav.js.)
    if (!segBox(e.x, e.y, o.x, o.y, c.x, c.y, hx - 5, hy - 5)) { if (e.slip && e.slip.k.endsWith(c.id)) e.slip = null; continue; }
    // Which way round is settled as they meet it, and kept till they are clear of it (no dithering at its corner).
    const end = hx - Math.abs(ox) < hy - Math.abs(oy), k = (end ? 'y' : 'x') + c.id;
    if (!e.slip || e.slip.k !== k) {
      // Round the end nearer where they are going: the next of their way, or if that is about level with them, the
      // one they are after (far). With both straight ahead of the car or behind it, by whichever of its sides has room
      // all along it (a kerb with lamp posts and planters close by its flank may have none).
      // (Which side of the car itself each is on: their route now goes round a car standing still, src/nav.js, and
      // one at its corner slipped the other way round from the route, the two pulling against each other for seconds.)
      // (Then the very next point of their route, if it is plainly off one end: a Watcher at a nudging car's nose, its
      // route's next step just past the near end and the rest along the road beyond the car, was slipped round the far
      // end, towards Iris, and the route and the slip pulled against each other for 3.4 s, soak seed 2.)
      const tn = end ? o.y - c.y : o.x - c.x, tf = end ? far.y - c.y : far.x - c.x, own = end ? oy : ox, half = end ? hy - g : hx - g;
      const tx = next ? (end ? next.y - c.y : next.x - c.x) : 0;
      const t = Math.abs(tn) > half ? tn : Math.abs(tx) > half ? tx : tf;
      e.slip = { k, s: Math.abs(t) > half ? Math.sign(t) : end === !!c.dx ? sideRoom(c, e, Math.sign(own || 1)) : Math.sign(own || 1) };
    } else if (!e.slip.flip) {
      // Kept, unless where they are going is now plainly round the other way (their quarry jumped across town and
      // the route turned with it: a Watcher kept slipping round a bus's nose the old way, the route pulling it back
      // the new, and stood three seconds getting nowhere while the bus waited on it).
      const tn = end ? o.y - c.y : o.x - c.x, half = end ? hy - g : hx - g, tx = next ? (end ? next.y - c.y : next.x - c.x) : 0;
      const t = Math.abs(tn) > half + 10 ? tn : Math.abs(tx) > half + 10 ? tx : 0;
      if (t && Math.sign(t) !== e.slip.s) e.slip.s = Math.sign(t);
    }
    const bx = e.x, by = e.y;
    if (end) moveEntity(e, 0, e.slip.s * step); else moveEntity(e, e.slip.s * step, 0);         // round its end; along its side
    // Blocked that way (a lamp post or a planter at the kerb, too close to its flank to pass): the other way round,
    // once. (A Watcher stood wedged there for good, its way along the car's kerb side shut.)
    if (Math.hypot(e.x - bx, e.y - by) < step * 0.2) { if ((e.slip.t = (e.slip.t || 0) + step) > 20 && !e.slip.flip) Object.assign(e.slip, { s: -e.slip.s, flip: true, t: 0 }); }
    else e.slip.t = 0;
    return c;
  }
  e.slip = null;
  return null;
}

// Room behind a car to back off into: no car and nobody within a car's length of its rear.
function clearBehind(c) {
  const back = { x: c.x - c.dx * c.len, y: c.y - c.dy * c.len, dx: -c.dx, dy: -c.dy, len: c.len, wid: c.wid };
  for (const e of foot) { const a = along(back, e.x, e.y); if (a > -c.len && a < 0.8 * T && Math.abs(side(back, e.x, e.y)) < c.wid / 2 + 14) return false; }
  for (const o of cars) { if (o === c || oncoming(c, o)) continue; const a = along(back, o.x, o.y), ha = halfAlong(back, o); if (a - ha < 0.8 * T && a + ha > -c.len && Math.abs(side(back, o.x, o.y)) < c.wid / 2 + halfSide(back, o) + 2) return false; }
  return true;
}
// The safety net: cars that have all been stopped a while, each waiting on the next, round in a ring (two nosed into
// a junction across each other, say). Nothing would ever move, so one of them gives way, chosen the same way every
// time: the one that has its nose in the way of the car it waits for (it pulled in last), or failing that the first
// of the ring in the list of cars. It backs out of the way and waits while the others go.
export const KNOT = 3;                             // seconds stopped before a ring is looked for
export const knots = { n: 0, pass: 0 };            // how many undone, and how many by letting cars through (for the soak)
// Errands given up at a kerb, kept waiting too long: passers-by (src/extras.js) and residents (src/agents.js). For the soak.
export const kerbLog = { extras: 0, residents: 0 };
function unknot() {
  for (const c of cars) {
    if (c.stopT < KNOT || !c.block || c.block === 'someone' || c.yieldT > 0) continue;
    const ring = [c];
    for (let o = c.block; o && o !== 'someone' && o.stopT >= 1 && ring.length <= cars.length; o = o.block) {
      if (o === c) {
        const nosed = ring.filter(m => noseIn(m, m.block));
        const giver = (nosed.length ? nosed : ring).reduce((a, b) => (cars.indexOf(b) < cars.indexOf(a) ? b : a));
        Object.assign(giver, { yieldT: 4, backed: 0, stopT: 0, knot: ring }); knots.n++;
        for (const m of ring) m.stopT = 0;
        break;
      }
      if (ring.includes(o)) break;                 // a ring that does not come back to this car: its own cars will find it
      ring.push(o);
    }
  }
}
// Is this car's front bumper in the lane of the other, alongside or just ahead of it?
function noseIn(c, o) {
  const fx = c.x + c.dx * c.len / 2, fy = c.y + c.dy * c.len / 2, a = along(o, fx, fy);
  return a > -o.len && a < 1.6 * T && Math.abs(side(o, fx, fy)) < o.wid / 2 + 2;
}

// Will this car stop at a stop line within `upTo` of its front? A red, or an amber it is not yet committed to.
function mustStop(c, upTo) {
  const d = toStopLine(c), light = lightFor(c.dx ? 'h' : 'v');
  return d >= 0 && d < upTo && (light === 'red' || (light === 'amber' && !goAmber(c, d)));
}
// An amber: a car too close to stop goes on over; any other stops. Decided once, as the light changes, and kept to,
// so a car that has begun to brake never changes its mind halfway and ends up on the zebra.
function goAmber(c, d) {
  const turn = Math.floor(G.t / (CYCLE / 2));
  if (c.amberAt !== turn) { c.amberAt = turn; c.amberGo = d < 0.6 * T; }
  return c.amberGo;
}

// May someone on foot at the kerb step out into the road, heading (hx, hy)? Not in front of a car that is close and
// moving, and never into one standing in the way. A car stopped short of their path waits for them (it stops for
// anyone in its lane), so they go in front of it. Lights are for the caller to weigh: this is only the cars.
// weave: they have waited a while, and a car stood still in a queue across their way no longer stops them: they go
// round it, between the cars, as people do in a jam (clearCars slips them round its end).
export function crossSafe(e, hx, hy, weave = false) {
  if (!G.is3d || !cars.length) return true;
  const l = Math.hypot(hx, hy) || 1, qx = e.x + hx / l * 3.4 * T, qy = e.y + hy / l * 3.4 * T, r = girth(e) + 4;
  for (const c of cars) {
    if (Math.abs(hx * c.dx + hy * c.dy) > 0.7 * l) continue;                   // walking alongside its road, not across it
    const sp = side(c, e.x, e.y), sq = side(c, qx, qy), lane = c.wid / 2 + r;
    if (Math.sign(sp) === Math.sign(sq) && Math.min(Math.abs(sp), Math.abs(sq)) > lane) continue;    // their way never meets its lane
    const k = Math.sign(sp) !== Math.sign(sq) ? sp / (sp - sq) : Math.abs(sp) < Math.abs(sq) ? 0 : 1;
    const a = along(c, e.x + (qx - e.x) * k, e.y + (qy - e.y) * k);
    if (a > 1.2 * T + Math.max(0, c.v) * 1.8) continue;                          // far ahead
    if (c.v < 0.5 * T ? a < -c.len - girth(e) : a < -c.len - r) continue;          // behind it (a car standing there only if it is over their way)
    // (Not one stopped in a junction: let it clear first. Walking out in front of one caught in the box at the change
    // of the lights held it there, and the other road's whole green behind it.)
    if (c.v < 0.5 * T && a > girth(e) + 1 && !inBox(c)) continue;                // stopped short of their way: it waits
    if (weave && c.slowT > 2) continue;                                          // stood (or crept) there a while: round it
    if (a > r && mustStop(c, a - r)) continue;                                   // a red it will stop at, short of their way
    return false;
  }
  return true;
}

// Should someone on foot, about to step off the kerb towards n (the next point of their way), wait where they are?
// At a zebra, for the lights (that road's traffic on red); anywhere, for a car too close (crossSafe). Never once they
// are out in the road: then they keep going, and the cars wait for them.
export function kerbWait(e, n) {
  if (!G.is3d || !n || onRoad(e)) return false;
  const d = Math.hypot(n.x - e.x, n.y - e.y) || 1, k = Math.min(d, 18) / d;
  const tx = Math.floor((e.x + (n.x - e.x) * k) / T), ty = Math.floor((e.y + (n.y - e.y) * k) / T);
  if (tileAt(tx, ty) !== ROAD) return false;
  const ax = crossingAt(tx, ty);
  // The road as it will be walked: square across it at that tile (at a zebra, down its middle), whatever slant the
  // first step of their way takes to get onto it.
  const across = ax ? ax === 'h' : tx % 15 >= 3 || (ty % 13 < 3 && Math.abs(n.y - e.y) > Math.abs(n.x - e.x));
  const from = { x: across && ax ? (tx + .5) * T : e.x, y: !across && ax ? (ty + .5) * T : e.y, r: e.r, kind: e.kind };
  const wait = (ax && lightFor(ax) !== 'red') || !crossSafe(from, across ? 0 : Math.sign((tx + .5) * T - e.x), across ? Math.sign((ty + .5) * T - e.y) : 0, (e.kerbT || 0) > WEAVE);
  if (wait) stepBack(e);
  return wait;
}
const WEAVE = 4;                                   // seconds at the kerb before going round a car stood across the way
// Waiting at the kerb, they stand a body's width back from it, on every side: at a junction's corner, never out in
// the lane of the road beside them.
// Which way is off the road for someone at its edge (how far, each way, to have their body clear of it); 0,0 if clear.
export function offKerb2(e, x = e.x, y = e.y) {
  const g = girth(e) + 1;
  let dx = 0, dy = 0;
  if (roadAt(x - g, y)) dx += (Math.floor((x - g) / T) + 1) * T - (x - g);
  if (roadAt(x + g, y)) dx -= x + g - Math.floor((x + g) / T) * T;
  if (roadAt(x, y - g)) dy += (Math.floor((y - g) / T) + 1) * T - (y - g);
  if (roadAt(x, y + g)) dy -= y + g - Math.floor((y + g) / T) * T;
  return [dx, dy];
}
function stepBack(e) {
  const g = girth(e) + 1;
  let dx = 0, dy = 0;
  if (roadAt(e.x - g, e.y)) dx += (Math.floor((e.x - g) / T) + 1) * T - (e.x - g);
  if (roadAt(e.x + g, e.y)) dx -= e.x + g - Math.floor((e.x + g) / T) * T;
  if (roadAt(e.x, e.y - g)) dy += (Math.floor((e.y - g) / T) + 1) * T - (e.y - g);
  if (roadAt(e.x, e.y + g)) dy -= e.y + g - Math.floor((e.y + g) / T) * T;
  if (dx || dy) moveEntity(e, Math.max(-2, Math.min(2, dx)), Math.max(-2, Math.min(2, dy)));
}

// Nobody of the street stands about in the road. Anyone who has been out on it a moment without getting anywhere (a
// chat begun mid-crossing, a look round, a shove off the kerb, a hold-up behind a car) walks off it to the nearest
// kerb. True while they are doing that: the caller leaves the rest of their day until they are off.
const ROAD_IDLE = 0.6, ROAD_ALONG = 1.5;
export function offRoad(e, dt, speed) {
  if (!G.is3d || !onRoad(e)) {
    if (e.kerbTo) offKerb(e);
    e.roadT = 0; e.roadX = undefined; e.roadA = null; e.roadNo = false;
    // Stood still on the pavement with an elbow out over the kerb: a step back from it, or a car waits on them for
    // as long as they stand there (somewhere to stop, picked by the pavement's edge; a ring at a kerb spot).
    // (Not anyone at a place of their own: a café seat or a desk the town put by the kerb is theirs to stand at.)
    if (G.is3d && !atPlace(e) && Math.hypot(e.x - (e.edgeX ?? NaN), e.y - (e.edgeY ?? NaN)) < 0.5 * T * dt) stepBack(e);
    e.edgeX = e.x; e.edgeY = e.y;
    return false;
  }
  const moved = e.roadX === undefined ? speed * dt : Math.hypot(e.x - e.roadX, e.y - e.roadY);
  e.roadX = e.x; e.roadY = e.y;
  if (!e.kerbTo) {
    // Still, or walking down the road lengthwise (pushed off the kerb mid-walk, a route begun out in it) rather than
    // across it: both count, the walk a little more slowly.
    const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T), inH = ty % 13 < 3, inV = tx % 15 < 3;
    // Getting nowhere counts as still too: a second's walking that came to under a third of a second's stride (walking
    // into the side of a car that waits on them, slid back and forth along it, a frame's step at a time).
    const A = e.roadA || (e.roadA = { x: e.x, y: e.y, t: 0 });
    if ((A.t += dt) >= 1) { e.roadNo = Math.hypot(e.x - A.x, e.y - A.y) < 0.3 * speed * A.t; e.roadA = null; }
    const still = moved < speed * dt * 0.3 || e.roadNo, lengthwise = !still && inH !== inV && Math.abs(inH ? Math.cos(e.facing) : Math.sin(e.facing)) > 0.8;
    e.roadT = still ? (e.roadT || 0) + dt : lengthwise ? (e.roadT || 0) + dt * ROAD_IDLE / ROAD_ALONG : Math.max(0, (e.roadT || 0) - dt);
    if (e.roadT < ROAD_IDLE || !(e.kerbTo = kerbNear(e))) return false;
  }
  // (No squeeze on the way to the kerb: it runs down only along a way followed, and one held at 2.9 s slid a passer-by
  // round a resident standing by the kerb and back, ten seconds out in the road.)
  e.squeeze = 0; e.passT = 0;
  const dx = e.kerbTo.x - e.x, dy = e.kerbTo.y - e.y, d = Math.hypot(dx, dy);
  if (d < 2) { offKerb(e); return false; }
  const st = Math.min(d, speed * dt);
  moveEntity(e, dx / d * st, dy / d * st);
  e.facing = Math.atan2(dy, dx); e.moving = true; e.roadX = e.x; e.roadY = e.y;
  // Getting no nearer (a wall, a car that has pulled up in the way): another kerb.
  if (d < (e.kerbTo.best ?? Infinity) - 0.5) { e.kerbTo.best = d; e.kerbTo.t = 0; }
  // (Every spot given up on is remembered till they are off: one someone stood on can never be reached, a body's
  // width short, and two such, one each end of a zebra, had them back and forth in the road.)
  else if ((e.kerbTo.t += dt) > 0.8) { const no = e.kerbNot || (e.kerbNot = []); no.push(e.kerbTo); if (no.length > 6) no.shift(); e.kerbTo = kerbNear(e, no); }
  // A long way to go (the near kerbs had a car across the way): every half second, a nearer one now clear of it?
  if (e.kerbTo && d > 2 * T && ((e.kerbTo.look = (e.kerbTo.look || 0) + dt) > 0.5)) {
    e.kerbTo.look = 0;
    const k = kerbNear(e, e.kerbNot);
    if (k && Math.hypot(k.x - e.x, k.y - e.y) < d - T && !carOnWay(e, k.x, k.y, girth(e))) e.kerbTo = k;
  }
  return true;
}
// Stepped off: a route begun out in the road (after a run, a fight) still starts back out there. The points that only
// lead back into it go when the next one is nearer from here, or they walk straight back into the car that is
// waiting for them, and round again.
// (And a way on from here straight over the road, not by a zebra, is planned afresh: put on the far kerb of a junction,
// one walked straight back over it, corner to corner, to the next point of the old way, ten seconds in the road.)
function offKerb(e) {
  e.kerbTo = null; e.kerbNot = null; e.roadT = 0; e.roadA = null; e.roadNo = false;
  const pa = e.path;
  while (pa && pa.length > 1 && roadAt(pa[0].x, pa[0].y) && Math.hypot(pa[1].x - e.x, pa[1].y - e.y) <= Math.hypot(pa[1].x - pa[0].x, pa[1].y - pa[0].y)) pa.shift();
  if (pa && pa.length && !e.nav && overRoad(e, pa[0])) { const end = pa[pa.length - 1], q = findPath(e.x, e.y, end.x, end.y, true); if (q) e.path = q; }
}
// Does the straight way from someone to a point off the road cross road that is not zebra? (A point out in the road
// is their business: where they were going.)
function overRoad(e, b) {
  if (roadAt(b.x, b.y)) return false;
  const d = Math.hypot(b.x - e.x, b.y - e.y), n = Math.ceil(d / 8);
  for (let k = 1; k <= n; k++) { const tx = Math.floor((e.x + (b.x - e.x) * k / n) / T), ty = Math.floor((e.y + (b.y - e.y) * k / n) / T); if (tileAt(tx, ty) === ROAD && !crossingAt(tx, ty)) return true; }
  return false;
}
// The nearest spot just off the road, looking out in eight directions (a junction's middle is road four ways), and
// not through a car.
const DIR8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// Someone standing still there already (Iris at the head of a zebra, or the passers-by waiting there with her): not a
// spot to step up onto.
const stoodAt = (e, x, y, g) => o => o !== e && !o.moving && o.alive !== false && !o.away && !o.roof && Math.hypot(o.x - x, o.y - y) < (o.r || 10) + g;
const standing = (e, x, y, g) => G.ents.some(stoodAt(e, x, y, g)) || G.extras.some(stoodAt(e, x, y, g));
// Every spot near taken (a crowd two deep along both kerbs): the nearest all the same, among them; they make room
// (src/crowd.js), and anything is better than the rest of the day out in the road (offRoad gave up and let them be).
function kerbNear(e, not = null, among = false) {     // not: spots given up on
  const tx0 = Math.floor(e.x / T), ty0 = Math.floor(e.y / T), g = girth(e), r = g + 3;
  // With someone (a chat begun in the road), to the kerb they have made for, not the far side from them: of the
  // spots not much further than the nearest (never a walk out across a junction to be beside them).
  const o = e.act && e.act.other, mate = o && (o.kerbTo || (Number.isFinite(o.x) && !roadAt(o.x, o.y) && Math.hypot(o.x - e.x, o.y - e.y) < 150 ? o : null));
  const spots = [];
  for (const [dx, dy] of DIR8) for (let k = 1; k <= 6; k++) {
    const tx = tx0 + dx * k, ty = ty0 + dy * k, t = tileAt(tx, ty);
    if (t === ROAD) continue;
    // Just over the kerb, in line with where they stand; or a step or so along it, if a lamp post or someone stands
    // there (the one they are talking to, say): a straight step off the road, not a walk out over a junction for want
    // of that one spot.
    const x0 = dx ? (dx > 0 ? tx * T + r : (tx + 1) * T - r) : e.x, y0 = dy ? (dy > 0 ? ty * T + r : (ty + 1) * T - r) : e.y;
    // (One taken by someone standing is kept by, a couple of tiles dearer: they will move. Passed over, a resident on a
    // zebra with someone at its end 17 px off walked 166 px over the junction to its far corner instead.)
    let alt = null;
    for (const along of dx && dy ? [0] : [0, 12, -12, 24, -24, 36, -36, 48, -48]) {
      const x = x0 + (dx ? 0 : along), y = y0 + (dx ? along : 0);
      if (roadAt(x, y) || !roomAt(x, y, g) || (not && not.some(q => Math.hypot(x - q.x, y - q.y) < 4))) continue;
      if (!among && standing(e, x, y, g)) { alt = alt || { x, y }; continue; }
      spots.push({ x, y, d: Math.hypot(x - e.x, y - e.y) + (carOnWay(e, x, y, g) ? 1e4 : 0) }); alt = null;
      break;
    }
    if (alt) spots.push({ x: alt.x, y: alt.y, d: Math.hypot(alt.x - e.x, alt.y - e.y) + 2 * T + (carOnWay(e, alt.x, alt.y, g) ? 1e4 : 0) });
    break;
  }
  if (!spots.length) return among ? null : kerbNear(e, not, true);
  const near = Math.min(...spots.map(q => q.d)) + 2 * T;
  let best = null, bd = Infinity;
  for (const q of spots) {
    const dd = q.d + (mate ? 3 * Math.hypot(q.x - mate.x, q.y - mate.y) : 0);
    if (q.d <= near && dd < bd) { bd = dd; best = { x: q.x, y: q.y, t: 0 }; }
  }
  return best;
}
// Is a car standing across the straight way from someone to (x, y)? A car they are already up against (it stopped
// beside them) is in the way only of steps that go further into it, not of every step off the road: that ruled out
// every kerb but one across the junction, for someone talking beside a car.
function carOnWay(e, x, y, g) {
  for (const c of cars) {
    const hx = (c.dx ? c.len : c.wid) / 2 + g, hy = (c.dx ? c.wid : c.len) / 2 + g;
    const depth = (px, py) => Math.min(hx - Math.abs(px - c.x), hy - Math.abs(py - c.y));      // > 0: inside
    const d0 = Math.max(0, depth(e.x, e.y));
    for (let i = 1; i <= 4; i++) { const dd = depth(e.x + (x - e.x) * i / 4, e.y + (y - e.y) * i / 4); if (dd > 0 && dd >= d0) return true; }
  }
  return false;
}

// Argus jams a junction: every car within r of it stops dead for secs, and he writes up to three more into the
// crossing (one each way across it, one nosed in from the north) so the box is shut whichever way the traffic was.
// The written ones are taken from cars far from the junction. Returns the cars held.
export function jamJunction(jx, jy, r, secs) {
  const held = [];
  for (const c of cars) if (Math.hypot(c.x - jx, c.y - jy) < r) { c.held = Math.max(c.held || 0, secs); held.push(c); }
  const spots = [
    { x: jx - 0.2 * T, y: jy + LANE, dx: 1, dy: 0 },
    { x: jx + 1.6 * T, y: jy - LANE, dx: -1, dy: 0 },
    { x: jx - LANE, y: jy - 2.2 * T, dx: 0, dy: 1 },
  ];
  const free = (s, len, wid) => {
    const hx = (s.dx ? len : wid) / 2 + 4, hy = (s.dx ? wid : len) / 2 + 4;
    for (const o of cars) { const ox = (o.dx ? o.len : o.wid) / 2, oy = (o.dx ? o.wid : o.len) / 2; if (Math.abs(o.x - s.x) < hx + ox && Math.abs(o.y - s.y) < hy + oy) return false; }
    for (const e of G.ents) if (e.alive && !e.away && !e.roof && Math.abs(e.x - s.x) < hx + 10 && Math.abs(e.y - s.y) < hy + 10) return false;
    return true;
  };
  for (const s of spots) {
    const pool = cars.filter(c => !(c.held > 0) && Math.hypot(c.x - jx, c.y - jy) > 600).sort((a, b) => Math.hypot(b.x - jx, b.y - jy) - Math.hypot(a.x - jx, a.y - jy));
    const c = pool[0];
    if (!c || !free(s, c.len, c.wid)) continue;
    Object.assign(c, { x: s.x, y: s.y, dx: s.dx, dy: s.dy, v: 0, held: secs, stopT: 0 });
    G.fx.push({ type: 'ring', x: c.x, y: c.y, r: 8, t: 0, life: 0.6, color: '#7dffb0' });
    held.push(c);
  }
  return held;
}

// Resolve Iris's own step before the traffic moves too, so a car driving
// into a stationary player never counts as a running impact.
// Is (x, y), with a body of girth g, inside this car?
const inCar = (c, x, y, g) => Math.abs(x - c.x) < (c.dx ? c.len : c.wid) / 2 + g && Math.abs(y - c.y) < (c.dx ? c.wid : c.len) / 2 + g;
// Is a body of girth g at (x, y) inside (or within `pad` of) any car? (src/mastery.js: where to put her back after a run.)
export const carOver = (x, y, g = 0, pad = 0) => !!G.is3d && cars.some(c => inCar(c, x, y, g + pad));
export function clearCars(e, dt = 0) {
  if (!G.is3d || e.roof || e.vault) return;
  const g = girth(e);
  for (const c of cars) {
    const ox = e.x - c.x, oy = e.y - c.y;
    if (Math.abs(ox) > 60 + g || Math.abs(oy) > 60 + g) continue;               // nowhere near it (no car is 120 long)
    const hx = (c.dx ? c.len : c.wid) / 2 + g, hy = (c.dx ? c.wid : c.len) / 2 + g;
    if (Math.abs(ox) >= hx || Math.abs(oy) >= hy) continue;
    const px = hx - Math.abs(ox), py = hy - Math.abs(oy);
    // A car nudging through a Watcher eases them aside, out of its lane, never along in front of it.
    // (Not, while it stands still, one only grazing its nose or tail, under 2 px in along it: that is the shorter way
    // out. A Watcher at the corner of a stopped nudging car's nose, walking up past it, was put back to the side it
    // came from every frame, and stood there 3.7 s, soak seed 2. A car creeping on meets them a fraction at a time.)
    const aside = c.nudge && pushy(e) && (Math.abs(c.v) > 1 || (c.dx ? px : py) > 2);
    if (aside ? !c.dx : px < py) e.x += Math.sign(ox || 1) * px; else e.y += Math.sign(oy || 1) * py;
    // Someone of the street walking into its side slips along it, round the nearer end, instead of pressing against
    // it; round the far end if another car stands at the near one (two cars meeting at a corner slid someone stepping
    // off the road back into the corner between them, over and over, for over a minute).
    if ((e.kind === 'resident' || e.extra) && e.moving && dt > 0 && (c.dx ? px >= py : py >= px)) {
      const k = 40 * dt, n = Math.sign((c.dx ? ox : oy) || 1), lx = c.dx ? n * (g + 6) : 0, ly = c.dx ? 0 : n * (g + 6);
      const s = cars.some(o => o !== c && inCar(o, e.x + lx, e.y + ly, g)) ? -n : n;
      if (c.dx) e.x += s * k; else e.y += s * k;
    }
    // Walking into the front of one standing for them, they step aside out of its lane, to the side they are on: the
    // car waits on whoever stands ahead of it, and they on the car. (A resident, her way back over a zebra under a car
    // that had stopped on it for her, held it there, and the junction behind it, for twenty seconds.)
    else if ((e.kind === 'resident' || e.extra) && e.moving && dt > 0 && Math.abs(c.v) < 5 && (c.dx ? ox * c.dx : oy * c.dy) > 0) {
      const k = 40 * dt, n = Math.sign((c.dx ? oy : ox) || 1), lx = c.dx ? 0 : n * (g + 6), ly = c.dx ? n * (g + 6) : 0;
      const s = cars.some(o => o !== c && inCar(o, e.x + lx, e.y + ly, g)) ? -n : n;
      if (c.dx) e.y += s * k; else e.x += s * k;
    }
  }
}

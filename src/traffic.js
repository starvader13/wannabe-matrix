// Traffic on Elysium's streets. Cars keep to their lane, stop at red lights, and stop for anyone in the road.
// Nobody is ever run over: Lethe would not allow it. Only the 3D view has cars; the flat view has none.
import { G } from './state.js';
import { T, W, H, PW, PH, girth } from './world.js';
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
    const c = { id: 'car' + i, kind, color: COLORS[Math.floor(rng() * COLORS.length)], len: LEN[kind] * T, wid: WID * T, v: 0, stopT: 0, ignore: 0, roll: 0 };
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

// Is something standing in the box just ahead of this car?
function blockedAhead(c, look) {
  const fx = c.x + c.dx * c.len / 2, fy = c.y + c.dy * c.len / 2;
  const inBox = (x, y, r) => {
    const along = (x - fx) * c.dx + (y - fy) * c.dy, side = Math.abs((x - c.x) * c.dy - (y - c.y) * c.dx);
    return along > -c.len * 0.4 && along < look + r && side < c.wid / 2 + r + 4;
  };
  for (const e of G.ents) {
    if (!e.alive || e.away || e.roof) continue;
    if (inBox(e.x, e.y, e.r || 10)) return 'someone';
  }
  for (const e of G.extras) if (inBox(e.x, e.y, e.r)) return 'someone';        // a passer-by on the zebra (src/extras.js)
  if (c.ignore <= 0) for (const o of cars) {
    if (o === c) continue;
    if (inBox(o.x, o.y, Math.max(o.len, o.wid) * 0.45)) return o;
  }
  return null;
}

// The next junction this car will cross, and how far its front bumper is from the stop line.
function toStopLine(c) {
  const front = c.dx ? c.x + c.dx * c.len / 2 : c.y + c.dy * c.len / 2, dir = c.dx || c.dy;
  const lines = c.dx ? vRoads : hRoads;            // a car on an east-west road stops for the north-south roads it crosses
  let best = Infinity;
  for (const m of lines) {
    const stop = m - dir * 2.5 * T - dir * 4;      // short of the zebra crossing, whichever side of the junction it is on
    const d = (stop - front) * dir;
    if (d > -2 && d < best) best = d;
  }
  return best;
}

export function updateTraffic(dt) {
  if (!G.is3d || !cars.length) return;
  for (const c of cars) {
    c.ignore -= dt; c.hornT = (c.hornT || 0) - dt;
    const axis = c.dx ? 'h' : 'v', light = lightFor(axis);
    const block = blockedAhead(c, 1.6 * T + c.v * 0.55);
    let want = MAX;
    if (block) want = 0;
    if (c.alarm > 0 || c.hurt > 0.5 && G.wt - c.hurtT < 8) want = 0;          // just been hit: it stays put and complains
    if (c.held > 0) { c.held -= dt; want = 0; if (c.v > 0) c.v = Math.max(0, c.v - 3 * BRAKE * dt); }     // jammed by Argus: stopped dead
    if (block === 'someone' && c.v > 2.4 * T && c.hornT <= 0) { c.hornT = 4; if (G.realm === 'sim' && Math.hypot(c.x - G.player.x, c.y - G.player.y) < 330) sfx('horn', c); }
    const d = toStopLine(c);
    if (light !== 'green' && d < 2.6 * T + c.v * 0.35 && !(light === 'amber' && d < 0.6 * T)) want = Math.min(want, Math.max(0, (d - 4) * 2.2));
    // Two cars nosed into each other at a crossing: one of them gives way after a moment.
    const crossing = block && block !== 'someone' && !block.dx !== !c.dx;
    if (crossing && c.v < 4) { c.stopT += dt; if (c.stopT > 2.5 && axis === 'v') { c.ignore = 1.4; c.stopT = 0; } }
    else c.stopT = 0;
    const was = c.v;
    c.v = want > c.v ? Math.min(want, c.v + ACC * dt) : Math.max(want, c.v - BRAKE * dt);
    if (dt > 0) c.acc = (c.v - was) / dt / T;                                // tiles/s², for the nose to dip by
    c.x += c.dx * c.v * dt; c.y += c.dy * c.v * dt;
    c.roll += c.v * dt / (0.3 * T);
    if (c.hurt && (c.x > PW + OUT || c.x < -OUT || c.y > PH + OUT || c.y < -OUT)) { c.hurt = 0; c.dents = []; }
    if (c.x > PW + OUT) c.x = -OUT; if (c.x < -OUT) c.x = PW + OUT;
    if (c.y > PH + OUT) c.y = -OUT; if (c.y < -OUT) c.y = PH + OUT;
    c.braking = want < c.v - 1 || c.v < 2;
  }
  // Nobody stands inside a car: anyone overlapping one is eased out to the side.
  for (const e of G.ents) {
    if (!e.alive || e.away || e.roof || e.vault) continue;
    clearCars(e);
  }
  for (const e of G.extras) clearCars(e);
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
    Object.assign(c, { x: s.x, y: s.y, dx: s.dx, dy: s.dy, v: 0, held: secs, stopT: 0, ignore: 0 });
    G.fx.push({ type: 'ring', x: c.x, y: c.y, r: 8, t: 0, life: 0.6, color: '#7dffb0' });
    held.push(c);
  }
  return held;
}

// Resolve Iris's own step before the traffic moves too, so a car driving
// into a stationary player never counts as a running impact.
export function clearCars(e) {
  if (!G.is3d || e.roof || e.vault) return;
  for (const c of cars) {
    const hx = (c.dx ? c.len : c.wid) / 2 + girth(e), hy = (c.dx ? c.wid : c.len) / 2 + girth(e);
    const ox = e.x - c.x, oy = e.y - c.y;
    if (Math.abs(ox) >= hx || Math.abs(oy) >= hy) continue;
    const px = hx - Math.abs(ox), py = hy - Math.abs(oy);
    if (px < py) e.x += Math.sign(ox || 1) * px; else e.y += Math.sign(oy || 1) * py;
  }
}

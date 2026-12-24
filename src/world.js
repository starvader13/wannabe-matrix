import { mulberry } from './util.js';

// The district is a grid of city blocks separated by three-tile-wide streets.
export const T = 32, BW = 5, BH = 4;
export const W = BW * 15 + 3, H = BH * 13 + 3, PW = W * T, PH = H * T;
export const ROAD = 0, PAVE = 1, GRASS = 2, BUILD = 3, TREE = 4, PLAZA = 5, TOWER = 6;

export const tiles = new Uint8Array(W * H);
export const buildings = [], trees = [], parkSpots = [], parks = [];
export const places = { cafe: [], workshop: [], office: [], arcade: [], home: [] };
export const plaza = { x: 0, y: 0, ix: 0, iy: 0, tower: { x: 0, y: 0 } };

const set = (x, y, v) => { tiles[y * W + x] = v; };
export const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? BUILD : tiles[y * W + x]);
export const walkable = (x, y) => { const t = tileAt(x, y); return t !== BUILD && t !== TREE && t !== TOWER; };
// Tiles are for finding a way; this is what is really in the way. A tree is only its trunk (a solid, below), and the
// clock tower is a little smaller than the four tiles it stands on.
export const TOWER_HALF = 1.64 * T;
export function walkPx(px, py) {
  const t = tileAt(Math.floor(px / T), Math.floor(py / T));
  return t !== BUILD && (t !== TOWER || Math.abs(px - plaza.tower.x) > TOWER_HALF || Math.abs(py - plaza.tower.y) > TOWER_HALF);
}
// How much room someone takes up. Iris's is measured from her model, so she can stand right up against things.
export const girth = e => e.r * (e.kind === 'player' ? 0.66 : 0.8);

export function gen() {
  const rng = mulberry(7);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) set(x, y, (x % 15 < 3 || y % 13 < 3) ? ROAD : PAVE);

  const slots = [];
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    const ix = bx * 15 + 3, iy = by * 13 + 3;
    if (bx === 2 && by === 1) {            // central plaza with the clock tower
      for (let y = 0; y < 10; y++) for (let x = 0; x < 12; x++) set(ix + x, iy + y, PLAZA);
      for (let y = 3; y < 7; y++) for (let x = 4; x < 8; x++) set(ix + x, iy + y, TOWER);     // the base is a good four tiles across
      plaza.ix = ix; plaza.iy = iy;
      plaza.tower.x = (ix + 6) * T; plaza.tower.y = (iy + 5) * T;
      plaza.x = (ix + 6) * T; plaza.y = (iy + 7.5) * T;
      continue;
    }
    if ((bx === 2 && by === 2) || (bx === 4 && by === 0) || (bx === 0 && by === 3)) {   // parks
      for (let y = 0; y < 10; y++) for (let x = 0; x < 12; x++) {
        const path = y === 5 || x === 6;
        if (path) { set(ix + x, iy + y, PAVE); parkSpots.push({ x: (ix + x + 0.5) * T, y: (iy + y + 0.5) * T }); }
        else if (rng() < 0.11) { set(ix + x, iy + y, TREE); trees.push({ x: (ix + x + 0.5) * T, y: (iy + y + 0.5) * T, s: 0.8 + rng() * 0.5 }); }
        else set(ix + x, iy + y, GRASS);
      }
      parks.push({ ix, iy });
      continue;
    }
    for (const ax of [ix + 1, ix + 7]) {   // two buildings per block, doors facing the yard
      for (let y = 1; y <= 5; y++) for (let x = 0; x < 4; x++) set(ax + x, iy + y, BUILD);
      slots.push({ tx: ax, ty: iy + 1, w: 4, h: 5, door: { x: (ax + 2) * T, y: (iy + 6.5) * T } });
    }
    for (let y = 7; y <= 9; y++) for (let x = 1; x <= 10; x++) {
      if (rng() < 0.1) { set(ix + x, iy + y, TREE); trees.push({ x: (ix + x + 0.5) * T, y: (iy + y + 0.5) * T, s: 0.7 + rng() * 0.4 }); }
      else set(ix + x, iy + y, GRASS);
    }
  }

  for (const t of trees) addSolid(t.x, t.y, 0.1 * t.s * T).tree = true;

  // Hand out building types in a fixed shuffled order.
  for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  const types = ['cafe', 'cafe', 'cafe', 'workshop', 'workshop', 'workshop', 'office', 'office', 'office', 'arcade', 'arcade'];
  slots.forEach((s, i) => {
    s.type = types[i] || 'home';
    s.tint = Math.floor(rng() * 6);
    s.x = s.tx * T; s.y = s.ty * T; s.pw = s.w * T; s.ph = s.h * T;
    buildings.push(s);
    places[s.type].push(s);
  });
}

// Up on the roofs (or mid-leap) buildings are floor and trees pass underneath. Only the tower and the edge of the map stop you.
const airPx = (px, py) => { const x = Math.floor(px / T), y = Math.floor(py / T); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false; return tiles[y * W + x] !== TOWER; };
export const onRoofTile = e => inMap(e.x, e.y) && tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) === BUILD;
// A roof's parapet stands this many pixels in from its walls (src/city3d.js draws it 0.16 of a unit thick). Walking on a
// roof she stops against it, like any wall (src/roofs.js): only a leap, or stepping over it on purpose, takes her past.
export const PARAPET = 5;
export const inMap = (px, py) => px >= 0 && py >= 0 && px < PW && py < PH;    // (tileAt calls the world past the map a wall)
// The building whose footprint (x, y) is in (pixels), or null. Roofs are these rectangles. (A block of building tiles
// with no building listed for it, as some tests lay out, is read off the tiles, with no height.)
export function roofAt(x, y) {
  for (const b of buildings) if (x >= b.x && x < b.x + b.pw && y >= b.y && y < b.y + b.ph) return b;
  const tx = Math.floor(x / T), ty = Math.floor(y / T), is = (i, j) => i >= 0 && j >= 0 && i < W && j < H && tiles[j * W + i] === BUILD;
  if (!is(tx, ty)) return null;
  let x0 = tx, x1 = tx, y0 = ty, y1 = ty;
  while (is(x0 - 1, ty)) x0--; while (is(x1 + 1, ty)) x1++; while (is(tx, y0 - 1)) y0--; while (is(tx, y1 + 1)) y1++;
  return { x: x0 * T, y: y0 * T, pw: (x1 - x0 + 1) * T, ph: (y1 - y0 + 1) * T, tiles: true };
}
// How far (x, y) is inside building b's walls, at the nearest of them (negative outside it).
export const margin = (b, x, y) => Math.min(x - b.x, b.x + b.pw - x, y - b.y, b.y + b.ph - y);

// After dropping off a roof, make sure the whole body is on walkable ground.
export function settle(e) {
  const q = streetSpot(e.x, e.y, girth(e));
  if (q) { e.x = q.x; e.y = q.y; }
}
// The nearest place to (x, y) with room for someone r wide to stand on the ground: (x, y) itself if it has room.
// From deep inside a building (dropped off the middle of a roof, say) that is out past its nearest wall.
export function streetSpot(x, y, r) {
  if (roomAt(x, y, r)) return { x, y };
  let best = null, bd = Infinity;
  const look = (cx, cy, reach) => {
    for (let d = 0; d <= reach; d += 2) {
      if (d > bd + 1) return;                                // nothing nearer can come of this ring or the next
      for (let a = 0, n = d ? 24 : 1; a < n; a++) {
        const px = cx + Math.cos(a * Math.PI * 2 / n) * d, py = cy + Math.sin(a * Math.PI * 2 / n) * d, dd = Math.hypot(px - x, py - y);
        if (dd < bd && roomAt(px, py, r)) { best = { x: px, y: py }; bd = dd; }
      }
      if (best) return;
    }
  };
  look(x, y, 48);
  // Inside a building: straight out through each of its walls, and look about there.
  const b = roofAt(x, y);
  if (b) for (const [px, py] of [[b.x - r - 1, y], [b.x + b.pw + r + 1, y], [x, b.y - r - 1], [x, b.y + b.ph + r + 1]]) {
    if (Math.hypot(px - x, py - y) < bd) look(px, py, 40);
  }
  if (!best) look(x, y, 320);
  return best;
}
// Nothing standing on a roof (an air unit, a tank, a skylight: src/city3d.js) within r of (x, y).
export function propClear(x, y, r) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  for (let oy = -2; oy <= 2; oy++) for (let ox = -2; ox <= 2; ox++) for (const s of solidGrid.get((ty + oy) * W + tx + ox) || empty) {
    if (!s.roof || s.off) continue;
    const cx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, x)), cy = Math.max(s.y - s.hy, Math.min(s.y + s.hy, y));
    if (Math.hypot(x - cx, y - cy) < s.r + r) return false;
  }
  return true;
}

// Trunks, posts and bins as circles, benches and shelter panels as boxes, filed by tile. The 3D city registers them as it places them.
const solidGrid = new Map(), empty = [];
let solidsVer = 0;
export const solidsStamp = () => solidsVer;      // changes whenever the solids do (src/nav.js keeps its grid by it)
export const solidList = [];                 // the same solids, once each (the gap's outlines in src/render3d.js read them)
export function addSolid(x, y, r) {          // pixels
  return file({ x, y, r, hx: 0, hy: 0 });
}
export const addBox = (x, y, hx, hy) => file({ x, y, r: 0, hx, hy });
function file(s) {
  solidList.push(s); solidsVer++;
  const { x, y } = s, ex = s.hx + s.r, ey = s.hy + s.r;
  for (let ty = Math.floor((y - ey) / T); ty <= Math.floor((y + ey) / T); ty++) for (let tx = Math.floor((x - ex) / T); tx <= Math.floor((x + ex) / T); tx++) {
    const k = ty * W + tx; if (!solidGrid.has(k)) solidGrid.set(k, []); solidGrid.get(k).push(s);
  }
  return s;
}
export const clearSolids = () => { solidGrid.clear(); solidList.length = 0; solidsVer++; };

// The street's furniture, laid out the same way on every load (a fixed seed): where each piece stands, in tiles.
// src/city3d.js draws them and makes them solid with propSolids; the tests lay the same solids down without a picture.
export function streetProps() {
  const rng = mulberry(61), props = { hydrant: [], bin: [], bench: [], planter: [], parking_meter: [], street_sign: [], bus_stop: [] };
  const busy = new Set();
  const free = (x, z) => { const k = Math.round(x * 2) + ',' + Math.round(z * 2); if (busy.has(k)) return false; busy.add(k); return true; };
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    const ix = bx * 15 + 3, iy = by * 13 + 3;
    if (ix === plaza.ix && iy === plaza.iy) continue;
    // along the north kerb, facing the road
    for (let k = 0; k < 3; k++) {
      const x = ix + 1.5 + rng() * 9, z = iy + 0.3, kind = ['hydrant', 'bin', 'parking_meter', 'planter', 'parking_meter'][Math.floor(rng() * 5)];
      if (free(x, z)) props[kind].push({ x, z, rot: Math.PI });
    }
    // west and east kerbs
    for (const [x, rot] of [[ix + 0.3, -Math.PI / 2], [ix + 11.7, Math.PI / 2]]) {
      const z = iy + 2 + rng() * 6, kind = ['hydrant', 'bin', 'street_sign', 'planter'][Math.floor(rng() * 4)];
      if (free(x, z)) props[kind].push({ x, z, rot });
    }
  }
  // benches by the park paths, a bus shelter on the plaza
  for (let i = 0; i < parkSpots.length; i += 5) {
    const s = parkSpots[i], x = s.x / T, z = s.y / T, alongX = tiles[Math.floor(z) * W + Math.floor(x + 1)] !== GRASS;
    props.bench.push(alongX ? { x, z: z + 0.78, rot: Math.PI } : { x: x + 0.78, z, rot: -Math.PI / 2 });
  }
  props.bus_stop.push({ x: plaza.ix + 3.2, z: plaza.iy + 0.75, rot: Math.PI }, { x: plaza.ix + 9, z: plaza.iy + 0.75, rot: Math.PI });
  return props;
}
// Solid in the shape they are drawn. Tiles: [radius], or [half length, half depth].
export const PROP_SIZE = { hydrant: [0.16], bin: [0.18], parking_meter: [0.08], street_sign: [0.06], planter: [0.41, 0.18], bench: [0.55, 0.21], bus_stop: [1, 0.46] };
// A shelter is open at the front: only its back, its two sides, the seat and the front posts are in the way. [x, z, half x, half z]
const SHELTER = [[0, -0.4, 0.96, 0.04], [-0.94, -0.15, 0.04, 0.26], [0.94, -0.15, 0.06, 0.26], [-0.94, 0.4, 0.04, 0.04], [0.94, 0.4, 0.04, 0.04], [0, -0.245, 0.65, 0.12]];
export function propSolids(k, o) {
  const [a, b = a] = PROP_SIZE[k], cs = Math.round(Math.cos(o.rot)), sn = Math.round(Math.sin(o.rot)), side = cs === 0;      // these only ever stand square to the street
  const box = (x, z, hx, hz) => addBox((o.x + x * cs + z * sn) * T, (o.z - x * sn + z * cs) * T, (side ? hz : hx) * T, (side ? hx : hz) * T);
  return { solids: k === 'bus_stop' ? SHELTER.map(q => box(...q)) : PROP_SIZE[k].length > 1 ? [box(0, 0, a, b)] : [addSolid(o.x * T, o.z * T, a * T)], hx: (side ? b : a) * T, hy: (side ? a : b) * T };
}
// The traffic lights' poles, two per junction on opposite corners (so the crossings stay open to look through), and
// the street lamps at the four corners of every block: where they stand, in tiles.
export function lightPoles() {
  const groups = { h: [], v: [] };
  for (let jy = 0; jy < H; jy += 13) for (let jx = 0; jx < W; jx += 15) {
    groups.h.push({ x: jx - 0.95, z: jy - 0.25, rot: -Math.PI / 2 });
    groups.v.push({ x: jx + 3.25, z: jy + 3.95, rot: 0 });
  }
  return groups;
}
export const POLE_R = 0.12, LAMP_R = 0.09;
export function lampPosts() {
  const out = [];
  for (let by = 0; by < BH; by++) for (let bx = 0; bx < BW; bx++) {
    const ix = bx * 15 + 3, iy = by * 13 + 3;
    for (const [x, y, a] of [[ix + 0.22, iy + 0.22, -1], [ix + 11.78, iy + 0.22, 1], [ix + 0.22, iy + 9.78, -1], [ix + 11.78, iy + 9.78, 1]]) out.push({ x, y, a });
  }
  return out;
}
// Every solid the 3D street stands up, without drawing anything (for the tests, which have no 3D view).
export function layStreetSolids() {
  const props = streetProps();
  for (const k in props) for (const o of props[k]) propSolids(k, o);
  const g = lightPoles();
  for (const ax of ['h', 'v']) for (const o of g[ax]) addSolid(o.x * T, o.z * T, POLE_R * T);
  for (const l of lampPosts()) addSolid(l.x * T, l.y * T, LAMP_R * T);
  return props;
}
// Room for someone this wide to stand: no wall, and no trunk.
export function roomAt(x, y, r) {
  if (!(walkPx(x - r, y - r) && walkPx(x + r, y - r) && walkPx(x - r, y + r) && walkPx(x + r, y + r))) return false;
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of solidGrid.get((ty + oy) * W + tx + ox) || empty) if (s.tree && Math.hypot(x - s.x, y - s.y) < s.r + r) return false;
  return true;
}
// Room for someone this wide who bumps into everything (Iris, the Watchers, the Warden): no wall, and no furniture.
// The same test moveEntity makes: a square body against the walls, a circle against each solid.
// all: count things knocked aside for now too (a bin rolling about, a chair she sits in): the fine grid's view.
export function openAt(x, y, r, all = false) {
  if (!(walkPx(x - r, y - r) && walkPx(x + r, y - r) && walkPx(x - r, y + r) && walkPx(x + r, y + r))) return false;
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of solidGrid.get((ty + oy) * W + tx + ox) || empty) {
    if ((s.off && !all) || s.roof) continue;
    const cx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, x)), cy = Math.max(s.y - s.hy, Math.min(s.y + s.hy, y));
    if (Math.hypot(x - cx, y - cy) < s.r + r) return false;
  }
  return true;
}
// The nearest point to (x, y), within a tile, where someone r wide has room: (x, y) itself if it has.
export function clearNode(x, y, r) {
  if (openAt(x, y, r)) return { x, y };
  for (let d = 2; d <= T; d += 2) for (let a = 0; a < 16; a++) {
    const px = x + Math.cos(a * Math.PI / 8) * d, py = y + Math.sin(a * Math.PI / 8) * d;
    if (openAt(px, py, r)) return { x: px, y: py };
  }
  return { x, y };
}
// Room all along the straight line from a to b, for someone r wide. Within the first few pixels a hair less is asked
// (someone pressed against a prop is touching it, exactly), but no more: a pocket they cannot step out of is a stop.
export function legClear(a, b, r) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 3));
  for (let k = 1; k <= n; k++) if (!openAt(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, k * d / n > 3 ? r : r - 0.3)) return false;
  return true;
}

// Squeezing by (followPath: someone of the street who has got no nearer their point for 2 s) past one who stands still
// in the way: Iris idle, or a resident at what they came to do. The one standing is not pushed (pushed, idle Iris was
// shoved 13 to 17 px over the kerb, and a car waited on her). The one squeezing slides round them, sideways to their way,
// the side that is pavement with room first; never back. Only with no room either side do they pass through (a pavement
// a body wide between a wall and the road). src/main.js separate, src/crowd.js.
const standsStill = b => b.kind === 'player' ? !b.moving && Math.hypot(b.vx || 0, b.vy || 0) < 5 : b.kind === 'resident' && (!b.moving || !!(b.act && b.act.phase === 'do'));
export const squeezing = (a, b) => a.squeeze > 0 && a.moving && a.kind !== 'player' && a.kind !== 'usher' && a.kind !== 'registrar' && standsStill(b);
export function slideRound(a, b, dt = 1 / 60) {
  const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy) || .01, over = a.r + b.r - 2 - d, nx = dx / d, ny = dy / d;
  // Never through Iris, though: at a closed, narrow stretch of kerb (Iris idle, a resident at work behind her) the
  // passers-by went straight through her, 2.9 px apart. Wedged against her with no way round, they are held out of her
  // (src/agents.js, src/extras.js: a few seconds of that and they turn back and go another way).
  const iris = b.kind === 'player';
  if (over <= 0 || (a.passT > 0 && !iris)) return;
  const g = girth(a), hx = Math.cos(a.facing || 0), hy = Math.sin(a.facing || 0);
  // Round them along their edge (the way chosen first is kept while the squeeze lasts, or a row of people turns them
  // back and forth): the side that is pavement with room first.
  const ok = s => { const x = a.x - ny * s * 6, y = a.y + nx * s * 6; return roomAt(x, y, g) ? (tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD ? 1 : 2) : 0; };
  let s = a.slide || (-ny * hx + nx * hy >= 0 ? 1 : -1);
  if (!a.slide && ok(s) < ok(-s)) s = -s;
  if (!a.slide && iris && a.passT > 0 && ok(s) + ok(-s) === 0) s = 0;
  if (!ok(s)) {
    if (!ok(-s)) {                                   // (no way round either side: through, as the last resort; never her)
      if (iris) { a.wedgeT = (a.wedgeT || 0) + dt; a.wedgeF = 1; moveEntity(a, nx * over, ny * over); }
      return;
    }
    s = -s;
  }
  // Out of them (the whole of the push is theirs), and on round them.
  const st = 90 * dt;                                // (by world time, slower in bullet time: 3 px a frame at the soak's 30 fps)
  a.slide = s; moveEntity(a, nx * over - ny * s * st, ny * over + nx * s * st);
}
// The squeeze and the pass through run down by world time whatever they are doing: followPath counts them while
// they walk (marking it, e.sqF), and their own update (src/agents.js, src/extras.js) when they do not. (Counted only
// in followPath, they froze on at a kerb, in a chat, dazed: one kept sliding round Iris while waiting for the lights,
// and a leftover pass through, a hair under zero and still truthy, had made them unhittable for good.)
export function tickSqueeze(e, dt) {
  if (e.wedgeF) e.wedgeF = 0; else e.wedgeT = 0;     // (wedged against Iris this frame: slideRound marks it)
  if (e.squeeze > 0) e.squeeze = Math.max(0, e.squeeze - dt); else e.slide = 0;
  if (e.passT > 0) e.passT = Math.max(0, e.passT - dt);
}
export function tickIdle(e, dt) { if (e.sqF) e.sqF = 0; else tickSqueeze(e, dt); }
// People who bump into furniture: Iris and the Shades. Residents keep to paths that are already clear.
export const bumps = e => !e.roof && (e.kind === 'player' || e.kind === 'usher' || e.kind === 'registrar');
// The nearest place within reach where someone this wide who bumps into things fits (no wall, no furniture), or null.
export function clearSpot(x, y, r, reach = 40) {
  if (openAt(x, y, r)) return { x, y };
  for (let d = 4; d <= reach; d += 4) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (openAt(px, py, r)) return { x: px, y: py };
  }
  return null;
}

const checked = new Set();
export function moveEntity(e, dx, dy) {
  const r = girth(e), at = e.roof ? airPx : walkPx, leap = !!(e.dodge && e.dodge.leap);
  // Walking on a roof the parapet is a wall too: she may not end a step any nearer the walls than it lets her (r +
  // PARAPET in), and where something has left her nearer than that, no nearer than she already is. Going over it on
  // purpose (overEdge) and the leap are the only ways past.
  const b = e.roof && !e.overEdge && !leap ? roofAt(e.x, e.y) : null, keep = b ? Math.min(r + PARAPET, margin(b, e.x, e.y)) : 0;
  const free = (x, y) => at(x - r, y - r) && at(x + r, y - r) && at(x - r, y + r) && at(x + r, y + r) && (!b || margin(b, x, y) >= keep);
  let nx = e.x + dx, ny = e.y + dy;
  if (!free(nx, e.y)) nx = e.x;
  if (!free(nx, ny)) ny = e.y;
  if (solidGrid.size && !leap) {                              // everyone goes round a trunk (a leap passes over it all)
    const all = e.roof || bumps(e);                           // up on a roof, only what stands on the roof is in the way
    // Slide around anything in the way: push out along the line from its centre, keep the sideways part of the step.
    const tx = Math.floor(nx / T), ty = Math.floor(ny / T);
    let out = false;                                          // got clear out of the middle of something
    checked.clear();
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of solidGrid.get((ty + oy) * W + tx + ox) || empty) {
      if (s.off || !!s.roof !== !!e.roof || !(all || s.tree) || checked.has(s)) continue; checked.add(s);
      // The nearest point of it: the centre of a circle, or somewhere on a box.
      const cx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, nx)), cy = Math.max(s.y - s.hy, Math.min(s.y + s.hy, ny));
      const ddx = nx - cx, ddy = ny - cy, d = Math.hypot(ddx, ddy), min = s.r + r;
      if (d >= min) continue;
      // Out along the line from it. Right inside a box, out its nearest face, or, if a wall is there (pushed into a
      // kerb planter from the road side, past its middle), the far face or the other two: never left in it for good.
      const sx = nx < s.x ? -1 : 1, sy = ny < s.y ? -1 : 1;
      const outs = d > 0.01 ? [[cx + ddx / d * min, cy + ddy / d * min]]
        : [[s.x + sx * (s.hx + min + .5), ny], [s.x - sx * (s.hx + min + .5), ny], [nx, s.y + sy * (s.hy + min + .5)], [nx, s.y - sy * (s.hy + min + .5)]]
          .sort((a, b) => Math.hypot(a[0] - nx, a[1] - ny) - Math.hypot(b[0] - nx, b[1] - ny));
      // (Right inside, a face clear of everything else first: a bench's near face may be inside the planter beside it.)
      const fits = ([px, py]) => free(px, py) && (all ? openAt(px, py, r) : roomAt(px, py, r));
      let o = d <= 0.01 && !e.roof && outs.find(fits);
      if (!o && d <= 0.01 && all && !e.roof) { const q = clearSpot(nx, ny, r); if (q && free(q.x, q.y)) o = [q.x, q.y]; }
      if (o) out = true; else o = outs.find(([px, py]) => free(px, py));
      if (o) { nx = o[0]; ny = o[1]; } else { nx = e.x; ny = e.y; }
    }
    // Slid off one thing into another (a trunk beside a post): stay where she was instead. (Not when just got out of
    // the middle of something: there, where she was is worse.)
    if (!out && sunk(nx, ny, r) > Math.max(.01, sunk(e.x, e.y, r))) { nx = e.x; ny = e.y; }
  }
  e.x = nx; e.y = ny;
}
// How far someone r wide at (x, y) is into the nearest of the things just checked (moveEntity).
function sunk(x, y, r) {
  let most = 0;
  for (const s of checked) {
    const cx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, x)), cy = Math.max(s.y - s.hy, Math.min(s.y + s.hy, y));
    most = Math.max(most, s.r + r - Math.hypot(x - cx, y - cy));
  }
  return most;
}

function nearWalk(tx, ty) {
  if (walkable(tx, ty)) return [tx, ty];
  for (let r = 1; r < 7; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    if (Math.max(Math.abs(x), Math.abs(y)) === r && walkable(tx + x, ty + y)) return [tx + x, ty + y];
  }
  return null;
}

// A* over the tile grid, eight directions, no cutting corners.
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
const gScore = new Float32Array(W * H), came = new Int32Array(W * H), seen = new Uint32Array(W * H), shut = new Uint32Array(W * H);
let run = 0;

// Zebra crossings: the first row of each street's tiles past a junction. Which road a crossing tile crosses:
// 'h' for the east-west road (walkers cross it going north-south), 'v' for a north-south road.
export function crossingAt(tx, ty) {
  if (tileAt(tx, ty) !== ROAD) return null;
  if (tx % 15 === 3 && ty % 13 < 3) return 'h';
  if (ty % 13 === 3 && tx % 15 < 3) return 'v';
  return null;
}

// ped: walk like a pedestrian, on pavements, crossing the road only at a zebra.
// (Routes round the furniture, for those who bump into it, come from src/nav.js.)
export function findPath(sx, sy, gx, gy, ped = false) {
  const s = nearWalk(Math.floor(sx / T), Math.floor(sy / T)), g = nearWalk(Math.floor(gx / T), Math.floor(gy / T));
  if (!s || !g) return null;
  const si = s[1] * W + s[0], gi = g[1] * W + g[0];
  run++;
  const heap = [];
  const push = (f, i) => {
    heap.push([f, i]);
    let c = heap.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let p = 0;
      for (;;) {
        const l = p * 2 + 1, r = l + 1; let m = p;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === p) break;
        [heap[p], heap[m]] = [heap[m], heap[p]]; p = m;
      }
    }
    return top;
  };
  const hx = g[0], hy = g[1];
  gScore[si] = 0; seen[si] = run; came[si] = -1;
  push(0, si);
  let found = false;
  while (heap.length) {
    const cur = pop()[1];
    if (cur === gi) { found = true; break; }
    if (shut[cur] === run) continue;
    shut[cur] = run;
    const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!walkable(nx, ny)) continue;
      if (dx && dy && (!walkable(cx + dx, cy) || !walkable(cx, cy + dy))) continue;
      const ni = ny * W + nx;
      // On foot, a road is crossed square on, and from a zebra to the next by way of the kerb between: never on the slant.
      if (ped && dx && dy && (tiles[ni] === ROAD || tiles[cur] === ROAD)) continue;
      if (shut[ni] === run) continue;
      const ng = gScore[cur] + (ped && tiles[ni] === ROAD && !crossingAt(nx, ny) ? cost * 14 : cost);
      if (seen[ni] !== run || ng < gScore[ni]) {
        gScore[ni] = ng; seen[ni] = run; came[ni] = cur;
        push(ng + Math.hypot(nx - hx, ny - hy), ni);
      }
    }
  }
  if (!found) return null;
  const idx = [];
  for (let c = gi; c !== -1 && c !== si; c = came[c]) idx.push(c);
  idx.reverse();
  const pts = idx.map(i => ({ x: (i % W + 0.5) * T, y: (((i / W) | 0) + 0.5) * T }));
  // Drop points that sit on a straight line between their neighbours.
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = out[out.length - 1] || { x: sx, y: sy }, b = pts[i], c = pts[i + 1];
    if (c && Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 1 && out.length) continue;
    out.push(b);
  }
  if (walkPx(gx, gy)) { if (out.length) out[out.length - 1] = { x: gx, y: gy }; else out.push({ x: gx, y: gy }); }
  return out;
}

// Walk one step along e.path. Returns true once the path is finished.
// Who is about on foot, as lists (src/agents.js sets it: G.ents and the passers-by), for a route's point someone stands on.
let bodies = () => [];
export function setBodies(fn) { bodies = fn; }
// Someone standing still on a route's point (Iris waiting at the head of a zebra, a resident stopped for a word):
// walked up to, the point counts as reached and the route goes on round them, rather than the walker pressing into
// them for ever, out in the road as like as not.
// Passers-by too: they give way to everyone in shot (src/crowd.js), so a point under Iris is one they can never reach.
function standingOn(e, n, d) {
  if (d > 40) return false;
  for (const L of bodies()) for (const o of L) {
    if (o === e || o.moving || Math.abs(o.x - n.x) > 30 || Math.abs(o.y - n.y) > 30 || o.alive === false || o.away || o.roof) continue;
    const r = (o.r || 10) + (e.r || 10);
    if (Math.hypot(o.x - n.x, o.y - n.y) < r && Math.hypot(o.x - e.x, o.y - e.y) < r + 6) return true;
  }
  return false;
}
// The way round someone standing still just ahead along (ux, uy), or walking the other way into them, or null: round them like going round a post, the
// way that gets on, never out onto the road unless that is where they are going (onto a zebra) and never into a wall.
// That way shut, straight on, to squeeze by (going round the back of them instead, one stood see-sawing at a kerb).
// Does the straight line from a to b cross the road, past its first few pixels (looked at every 8 px)?
const legRoad = (a, b) => { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 8); for (let k = 2; k <= n; k++) if (tileAt(Math.floor((a.x + (b.x - a.x) * k / n) / T), Math.floor((a.y + (b.y - a.y) * k / n) / T)) === ROAD) return true; return false; };
// Room for someone r wide all along the leg a-b (walls and trees: those who keep to paths), looked at every 4 px.
const legRoom = (a, b, r) => { const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 4)); for (let k = 1; k <= n; k++) if (!roomAt(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, r)) return false; return true; };
// Is the leg a-b the way over a zebra (the road it crosses all zebra)?
const zebraLeg = (a, b) => {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 8); let road = false;
  for (let k = 1; k < n; k++) { const tx = Math.floor((a.x + (b.x - a.x) * k / n) / T), ty = Math.floor((a.y + (b.y - a.y) * k / n) / T); if (tileAt(tx, ty) === ROAD) { if (!crossingAt(tx, ty)) return false; road = true; } }
  return road;
};
// Does the straight way a-b keep off the road, but for a zebra? (Every 8 px of it.)
const onZebra = (a, b) => {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 8);
  for (let k = 1; k <= n; k++) { const tx = Math.floor((a.x + (b.x - a.x) * k / n) / T), ty = Math.floor((a.y + (b.y - a.y) * k / n) / T); if (tileAt(tx, ty) === ROAD && !crossingAt(tx, ty)) return false; }
  return true;
};
const roadPx = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
const byRoad = e => [[40, 0], [-40, 0], [0, 40], [0, -40]].some(([dx, dy]) => tileAt(Math.floor((e.x + dx) / T), Math.floor((e.y + dy) / T)) === ROAD);
// (Not round someone standing at the very point they are making for: a place in a queue, the counter. Walked up to,
// that counts as reached, standingOn.)
function roundOne(e, ux, uy, roadOK, n) {
  let o = null, best = Infinity;
  const head = Math.atan2(uy, ux);
  for (const L of bodies()) for (const b of L) {
    const rx = b.x - e.x, ry = b.y - e.y;
    if (rx > 44 || rx < -44 || ry > 44 || ry < -44 || b === e) continue;             // (nowhere near: most of them)
    if (b.moving && !(Math.cos(b.facing - head) < -0.5) || b.alive === false || b.away || b.roof || Math.hypot(b.x - n.x, b.y - n.y) < (b.r || 10) + (e.r || 10) + 8) continue;
    const r = (b.r || 10) + (e.r || 10), a = rx * ux + ry * uy;
    if (a > 0 && a < r + 6 && Math.abs(rx * uy - ry * ux) < r - 2 && a < best) { best = a; o = b; }
  }
  if (!o) return null;
  const ox = e.x - o.x, oy = e.y - o.y, l = Math.hypot(ox, oy) || 1, fwd = s => (-oy * s * ux + ox * s * uy) / l;
  const s = fwd(1) >= fwd(-1) ? 1 : -1, qx = -oy / l * s, qy = ox / l * s, x = e.x + qx * 12, y = e.y + qy * 12;
  // (Never off a zebra onto the road beside it: one stepping round another coming the other way on it walked on along
  // the kerb's edge in the lane of the cars waiting at the junction, and held one a whole green.)
  const tx = Math.floor(x / T), ty = Math.floor(y / T), road = tileAt(tx, ty) === ROAD;
  if (road && !crossingAt(tx, ty) && crossingAt(Math.floor(e.x / T), Math.floor(e.y / T))) return null;
  return (roadOK || !road) && roomAt(x, y, girth(e)) ? { x: qx, y: qy } : null;
}
export function followPath(e, dt, speed) {
  const p = e.path;
  if (!p || !p.length) return true;
  if (e.pathSkip && (e.pathSkip.t -= dt) > 0 && p.length > 1 && Math.hypot(p[0].x - e.pathSkip.x, p[0].y - e.pathSkip.y) < 6) p.shift();     // given up on a moment ago
  const n = p[0], next = p[1];
  // Each person keeps a line of their own a few pixels off the middle of the pavement (e.lane), so a street of them
  // does not walk single file; the last point of a route is exact.
  let nx = n.x, ny = n.y;
  if (e.lane && next && !(e.laneOff > 0)) {
    const sx = next.x - n.x, sy = next.y - n.y, sl = Math.hypot(sx, sy) || 1, lx = n.x - sy / sl * e.lane, ly = n.y + sx / sl * e.lane;
    // Only where there is room, and only on the pavement: up to a zebra and over it, everyone takes the middle of it.
    // (Out on the road themselves, too: a route along the pavement past a junction goes over the zebra beside it, and
    // walkers 7 px off its middle had a shoulder in the lane of the cars waiting to go over, who waited a green on them.)
    if (!roadPx(n.x, n.y) && !roadPx(next.x, next.y) && !roadPx(lx, ly) && !roadPx(e.x, e.y) && roomAt(lx, ly, girth(e))) { nx = lx; ny = ly; }
  }
  if (e.laneOff > 0) e.laneOff -= dt;
  if (bumps(e) && stalled(e, dt)) {
    e.stall = null;
    // A chase's route (src/nav.js) is told, and finds its own way out; anyone else gives up on this point for a while.
    if (e.nav) { e.nav.stuck = true; return false; }
    const n = p.shift(); e.pathSkip = { x: n.x, y: n.y, t: 3 };
    if (!p.length) { e.pathSpeed = 0; e.squeeze = 0; e.passT = 0; return true; }
  }
  let dx = nx - e.x, dy = ny - e.y; const d = Math.hypot(dx, dy);
  // Someone stood on the head of a zebra they are about to cross: the point moves a body past them, onto the zebra's
  // middle line, still to be waited at for the lights (src/traffic.js kerbWait). (One walking up to a zebra's head a
  // passer-by stood on never got there. Not the next point straight from where they are: off the zebra's middle, at
  // its junction end, they were in the lane of the cars turning out, which waited a whole green on them.)
  // (Only where the straight way onto that point keeps to the zebra, with room all along it: from off to one side it
  // was over the road beside the zebra, and one waited there for a gap in the cars for twenty seconds; another cut a
  // building's corner, and stood pressed into it for forty.)
  if (!bumps(e) && next && !n.past && d < 40 && standingOn(e, n, d) && zebraLeg(n, next)) {
    const l = Math.hypot(next.x - n.x, next.y - n.y) || 1, k = Math.min(1, 30 / l), q = { x: n.x + (next.x - n.x) * k, y: n.y + (next.y - n.y) * k, past: n };
    if (onZebra(e, q) && legRoom(e, q, girth(e))) { p[0] = q; n.q = q; return followPath(e, dt, speed); }
  }
  // Pushed off to one side of the zebra before they were on it (a crowd, Iris), the way onto it now over the road
  // beside it or round a corner: back to its head first, the same way.
  if (n.past && !bumps(e) && !roadPx(e.x, e.y) && (!onZebra(e, n) || !legRoom(e, n, girth(e)))) { p[0] = n.past; return followPath(e, dt, speed); }
  // (Gone round them only where the way on from here is clear: a Watcher skipping a corner a passer-by stood on
  // walked into the building's corner.)
  // Nor, for the rest, where it would take them along the road: a resident skipping the corner a neighbour stood on
  // walked a thousand pixels up the road's edge to the far end of the next leg.
  // (Nor the end of the way out in the road: a passer-by making for a kerb spot two stood on was there, they took
  // it, out in the road, and stood there.)
  // (And for the rest, only with room all along the way on: a resident skipping the zebra's head Iris stood on cut the
  // corner of the building beside it, and stood wedged between her and the wall for a minute and more.)
  // (A point there is no room to stand on, for one who keeps to clear paths, is reached a step short of it: a zebra's
  // head with a tree beside it held a passer-by forty seconds 7 px off it.)
  if (d < 5 || d < 12 && !bumps(e) && !roomAt(n.x, n.y, girth(e)) || standingOn(e, n, d) && (!p[1] ? bumps(e) || !roadPx(e.x, e.y) : bumps(e) ? legClear(e, p[1], girth(e)) : !legRoad(e, p[1]) && legRoom(e, p[1], girth(e)))) {
    p.shift();
    if (!p.length) { e.pathSpeed = 0; e.squeeze = 0; e.passT = 0; return true; }
    return followPath(e, dt, speed);
  }
  // Someone standing still right in the way (Iris waiting at the head of a zebra, two at a word): stepped round, on
  // the side away from the road, not walked into for ever. (Pressed against Iris, a resident stood with a shoulder
  // over the kerb, and the car beside them waited forty seconds.) Those who bump into furniture find their own way.
  // Only by the road, where pressing into someone puts a shoulder over the kerb: indoors, a queue or a café's tables
  // are better shuffled through.
  // (Out in the road already, round them by the road too: one coming off a zebra, Iris stood at its head, pressed
  // into her for seconds on end, out on the zebra, its way round her the road side forbidden.)
  if (!bumps(e) && byRoad(e)) { const q = roundOne(e, dx / d, dy / d, roadPx(n.x, n.y) || roadPx(e.x, e.y), n); if (q) { dx = q.x * d; dy = q.y * d; } }
  // Look into the bend, but keep the path itself on the safe side of corners.
  const lead = next ? Math.max(0, 1-d/21) : 0;
  const yaw = Math.atan2(dy,dx);
  const turn = next ? Math.atan2(next.y-n.y, next.x-n.x)-yaw : 0;
  e.facing = yaw + Math.atan2(Math.sin(turn),Math.cos(turn))*lead*.72;
  const pace = next ? speed*(1-.15*lead*(1-Math.cos(turn))) : Math.min(speed, 12+6*(d-5));
  e.pathSpeed = pace + ((e.pathSpeed ?? speed*.44)-pace)*Math.exp(-13*dt);
  const st = Math.min(d, e.pathSpeed*dt), x0 = e.x, y0 = e.y;
  moveEntity(e,dx/d*st,dy/d*st);
  // Walking along the pavement with a shoulder over the kerb (a straight line from where they stood to a point along
  // it): eased back onto the pavement as they go, unless where they are going is the road. (A car waited a whole green
  // on a file of passers-by walking along the kerb's edge, every one of them a body's edge in its lane.)
  if (!bumps(e) && !roadPx(e.x, e.y) && !roadPx(n.x, n.y) && !(next && roadPx(next.x, next.y))) {
    const g = girth(e), ox = (roadPx(e.x - g, e.y) ? 1 : 0) - (roadPx(e.x + g, e.y) ? 1 : 0), oy = (roadPx(e.x, e.y - g) ? 1 : 0) - (roadPx(e.x, e.y + g) ? 1 : 0);
    if (ox || oy) moveEntity(e, ox * st * 0.5, oy * st * 0.5);
  }
  // Held up short of an offset point (a trunk, a wall's corner): back to the middle of the route for a while. Someone
  // of the street caught on a corner like that steps square back towards the middle of the way first, or a long
  // straight leg would leave them pressed against the corner, the step along it all but nothing.
  if (st > .5 && Math.hypot(e.x-x0, e.y-y0) < st*.3) {
    if (nx !== n.x || ny !== n.y) e.laneOff = 1.5;
    // Square on to a post dead ahead (no slide off it either way) for half a second: a step to the side with room, and
    // not straight back to the middle of the way (that put her back behind it). One set off from where she had stood
    // chatting, a tree straight between her and the next point, stood there a minute.
    // The side that clears it, where there is one: room a step to the side and a step on from there. (Square on to a
    // building's corner, one took the side with room along its face, 130 px off her way and into the next corner.)
    if (!bumps(e) && e.prog && (e.prog.side || e.prog.t > .5 && Math.hypot(e.x-x0, e.y-y0) < .05)) {
      const g = girth(e), ux = dx/d, uy = dy/d, sc = k => !roomAt(e.x - uy*6*k, e.y + ux*6*k, g) ? 0 : roomAt(e.x - uy*14*k + ux*10, e.y + ux*14*k + uy*10, g) ? 2 : 1;
      const s = e.prog.side || (e.prog.side = sc(-1) > sc(1) ? -1 : 1);
      moveEntity(e, -dy/d*st*s, dx/d*st*s);
    }
    else if (e.lane !== undefined) { if (Math.abs(dx) < Math.abs(dy)) moveEntity(e, Math.sign(n.x-e.x)*Math.min(st, Math.abs(n.x-e.x)), 0); else moveEntity(e, 0, Math.sign(n.y-e.y)*Math.min(st, Math.abs(n.y-e.y))); }
  }
  // Getting no nearer the point (under 4 px in 2 s, a resident or a passer-by): whoever stands fast in the way lets
  // them squeeze by for a moment, cleared on arrival (src/combat.js holds, src/crowd.js: Iris idle at a zebra's head
  // by a building's corner held one wedged between her and the wall for a minute and more).
  if (!bumps(e)) {
    const g = e.prog || (e.prog = { d, t: 0 });
    tickSqueeze(e, dt); e.sqF = 1;
    // Sliding round them gets them nowhere (6 px in 1.5 s: wedged between two, a wall and the road): through, for a
    // moment, the last resort (src/world.js slideRound).
    if (e.squeeze > 0) { const m = e.sqAt || (e.sqAt = { x: e.x, y: e.y, t: 0 }); if (Math.hypot(e.x - m.x, e.y - m.y) > 6) Object.assign(m, { x: e.x, y: e.y, t: 0 }); else if ((m.t += dt) > 1.5) { e.passT = 1.5; m.t = 0; } } else e.sqAt = null;
    // (A zebra's head and the point moved past it onto the zebra are the same point of their way: flipping between
    // the two, Iris stood at the head, one counted each flip as progress and stood half a minute.)
    const key = n.past || n, to = key.q || n, dk = to === n ? d : Math.hypot(to.x - e.x, to.y - e.y);     // (keyed on the head; measured to the point moved onto the zebra, n.q, once there is one)
    if (dk < g.d - 4 || g.n !== key) { g.d = dk; g.t = 0; g.n = key; g.side = 0; } else if ((g.t += dt) > 2) {
      // Their last point, near, and someone at it (a workmate stood at the same desk): near enough is there. (One
      // stood half a minute and more 35 px short of it, a workmate between, on a pavement with room all round.)
      if (!next && d < 48 && !roadPx(e.x, e.y)) { p.shift(); e.prog = null; e.squeeze = 0; e.passT = 0; e.slide = 0; return true; }
      e.squeeze = 4; g.d = dk; g.t = 0;
    }
  }
  e.moving = true;
  return false;
}

// Getting nowhere along a route for STALL seconds: still within a few pixels of where they were, whatever point of
// the route they are making for. (Told by where they are, not by the point: a chase asks for a fresh route every 0.7 s,
// and a fresh route may begin at another corner that is just as stuck.)
export const STALL = 0.75;
function stalled(e, dt) {
  const s = e.stall;
  if (!s || Math.hypot(e.x - s.x, e.y - s.y) > 4) { e.stall = { x: e.x, y: e.y, t: 0 }; return false; }
  return (s.t += dt) > STALL;
}
export function randomWalkPoint(nx, ny, radius) {
  for (let i = 0; i < 30; i++) {
    const tx = Math.floor((nx + (Math.random() * 2 - 1) * radius) / T), ty = Math.floor((ny + (Math.random() * 2 - 1) * radius) / T);
    const t = tileAt(tx, ty);
    if ((t === PAVE || t === PLAZA) && tx > 0 && ty > 0 && tx < W - 1 && ty < H - 1) return { x: (tx + 0.5) * T, y: (ty + 0.5) * T };
  }
  return { x: plaza.x, y: plaza.y };
}

// Can one see the other? Every tile the line crosses is checked, so the corner of a building blocks it.
// The tiles the two stand on are not counted: they are standing there.
export function lineClear(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, sx = Math.sign(dx), sy = Math.sign(dy);
  let tx = Math.floor(a.x / T), ty = Math.floor(a.y / T);
  const ex = Math.floor(b.x / T), ey = Math.floor(b.y / T);
  const stepX = dx ? T / Math.abs(dx) : Infinity, stepY = dy ? T / Math.abs(dy) : Infinity;
  let nx = dx ? (sx > 0 ? (tx + 1) * T - a.x : a.x - tx * T) / Math.abs(dx) : Infinity;
  let ny = dy ? (sy > 0 ? (ty + 1) * T - a.y : a.y - ty * T) / Math.abs(dy) : Infinity;
  const end = (x, y) => (x === ex && y === ey);
  let tower = false;
  const wall = (x, y) => { if (end(x, y)) return false; const t = tileAt(x, y); if (t === TOWER) tower = true; return t === BUILD; };
  for (let k = 0; k < 600 && !end(tx, ty); k++) {
    if (Math.abs(nx - ny) < 1e-9) {                     // exactly through a corner: both sides of it count
      if (wall(tx + sx, ty) || wall(tx, ty + sy)) return false;
      nx += stepX; ny += stepY; tx += sx; ty += sy;
    } else if (nx < ny) { nx += stepX; tx += sx; } else { ny += stepY; ty += sy; }
    if (nx > 1 + stepX && ny > 1 + stepY) break;
    if (wall(tx, ty)) return false;
  }
  // The clock tower is a little smaller than its tiles: walk it in small steps.
  if (tower) {
    const n = Math.ceil(Math.hypot(dx, dy) / 2);
    for (let i = 1; i < n; i++) if (!walkPx(a.x + dx * i / n, a.y + dy * i / n)) return false;
  }
  return true;
}

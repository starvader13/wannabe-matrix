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
const TOWER_HALF = 1.64 * T;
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

/* ---------- the fine grid: ways for those who bump into things ---------- */

// The tile grid knows walls, not furniture: it sends a Watcher down a pavement a planter has closed, or between a lamp
// and a traffic light a hand too close for its shoulders. For Iris, the Watchers and the Warden, routes are found on a
// grid of CELL-pixel squares instead, each one open if someone that wide can stand in its middle (openAt, with every
// solid counted, knocked aside or not: a route never counts on a bin staying where it rolled). Cells are tested only
// when a search reaches them, and kept per width until the furniture changes.
export const CELL = 8, NEAR = 36;
const GW = Math.ceil(PW / CELL), GH = Math.ceil(PH / CELL);
let solidsVer = 0;
const clearance = new Map();
function cellsFor(r) {
  const k = Math.round(r * 20);
  let c = clearance.get(k);
  if (!c || c.ver !== solidsVer) { c = { ver: solidsVer, a: new Int8Array(GW * GH) }; clearance.set(k, c); }
  return c.a;
}
const ccx = i => (i % GW + 0.5) * CELL, ccy = i => (((i / GW) | 0) + 0.5) * CELL;
const cellAt = (x, y) => Math.min(GH - 1, Math.max(0, Math.floor(y / CELL))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / CELL)));
// A binary heap of (priority, cell), smallest first.
function minHeap() {
  const f = [], v = [];
  return {
    size: () => v.length,
    push(p, i) {
      f.push(p); v.push(i);
      for (let c = v.length - 1; c > 0;) { const q = (c - 1) >> 1; if (f[q] <= f[c]) break; [f[q], f[c]] = [f[c], f[q]]; [v[q], v[c]] = [v[c], v[q]]; c = q; }
    },
    pop() {
      const top = v[0], lf = f.pop(), lv = v.pop();
      if (v.length) {
        f[0] = lf; v[0] = lv;
        for (let q = 0; ;) { const l = q * 2 + 1, r = l + 1; let m = q; if (l < v.length && f[l] < f[m]) m = l; if (r < v.length && f[r] < f[m]) m = r; if (m === q) break; [f[q], f[m]] = [f[m], f[q]]; [v[q], v[m]] = [v[m], v[q]]; q = m; }
      }
      return top;
    },
  };
}
// Does a body r wide really get from (sx, sy) toward `to`, `upto` pixels of it, walking? Tried on a stand-in with
// moveEntity itself: a body pressed into the angle of a wall and a prop can have room ahead on paper and no way to
// slide there, so the first step of every route is tried like this.
export function walks(sx, sy, to, r, upto = 12) {
  const d = Math.hypot(to.x - sx, to.y - sy), go = Math.min(upto, d);
  if (go < 0.5) return true;
  const ux = (to.x - sx) / d, uy = (to.y - sy) / d, c = { x: sx, y: sy, r: r / 0.8, kind: 'usher' };
  for (let k = 0; k < Math.ceil(go / 2); k++) moveEntity(c, ux * Math.min(2, go - 2 * k), uy * Math.min(2, go - 2 * k));
  return (c.x - sx) * ux + (c.y - sy) * uy >= go * 0.8;
}
const fg = new Float64Array(GW * GH), ffrom = new Int32Array(GW * GH), fseen = new Uint32Array(GW * GH), fshut = new Uint32Array(GW * GH);
let frun = 0;
// A* over the fine grid from (sx, sy) to (gx, gy), through cells allow(i) lets it use. Eight ways, no corner cut. The
// start's cell may be shut (someone pressed against a prop is touching it): they step off it to any open cell round
// them they can reach in a straight line. A goal with no room is swapped for the nearest cell that has some.
// Cell centres after the start, ending exactly at the goal where it has room; null if there is no way.
function gridSearch(sx, sy, gx, gy, r, allow, budget) {
  const C = cellsFor(r), open = i => { let v = C[i]; if (!v) { v = openAt(ccx(i), ccy(i), r, true) ? 1 : -1; C[i] = v; } return v > 0; };
  const ok = i => allow(i) && open(i);
  const si = cellAt(sx, sy);
  let gi = cellAt(gx, gy);
  const exact = openAt(gx, gy, r, true);
  if (!ok(gi)) {
    let best = -1, bd = Infinity;
    const x0 = gi % GW, y0 = (gi / GW) | 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = x0 + dx, y = y0 + dy, i = y * GW + x;
      if (x >= 0 && y >= 0 && x < GW && y < GH && ok(i) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = i; }
    }
    if (best < 0) return null;
    gi = best;
  }
  const hx = gi % GW, hy = (gi / GW) | 0;
  const h = i => { const dx = Math.abs(i % GW - hx), dy = Math.abs(((i / GW) | 0) - hy); return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy); };      // octile, in cells
  frun++;
  const heap = minHeap();
  const reach = (i, g, from) => { if (fseen[i] !== frun || g < fg[i]) { fg[i] = g; fseen[i] = frun; ffrom[i] = from; heap.push(g + h(i), i); } };
  fg[si] = 0; fseen[si] = frun; ffrom[si] = -1; fshut[si] = frun;
  // Off the start: the open cells around it, out to four rings (the nearest ring that has any), a straight step reaches.
  const sx0 = si % GW, sy0 = (si / GW) | 0, here = { x: sx, y: sy };
  for (let ring = 1; ring <= 4 && !heap.size(); ring++) for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
    const x = sx0 + dx, y = sy0 + dy, i = y * GW + x;
    if (x < 0 || y < 0 || x >= GW || y >= GH || !ok(i)) continue;
    const to = { x: ccx(i), y: ccy(i) };
    if (i !== gi && !(legClear(here, to, r) && walks(sx, sy, to, r))) continue;
    reach(i, Math.hypot(dx, dy), si);
  }
  // And onto the goal the same way: from any cell within four rings of it that a straight step joins to it (a pocket
  // between a bin and a post can have room for the body, along a channel narrower than the grid's spacing).
  const goal = exact ? { x: gx, y: gy } : { x: ccx(gi), y: ccy(gi) }, gx0 = gi % GW, gy0 = (gi / GW) | 0;
  const joins = i => i === gi || (Math.max(Math.abs(i % GW - gx0), Math.abs(((i / GW) | 0) - gy0)) <= 4 && legClear({ x: ccx(i), y: ccy(i) }, goal, r));
  let found = si === gi || legClear(here, goal, r) && Math.hypot(goal.x - sx, goal.y - sy) < 5 * CELL, last = si, best = -1, bestD = Infinity;
  for (let n = 0; heap.size() && n < budget && !found; n++) {
    const cur = heap.pop();
    if (fshut[cur] === frun) continue;                       // a stale entry: this cell was already settled
    fshut[cur] = frun;
    if (joins(cur)) { found = true; last = cur; break; }
    const hd = Math.hypot(ccx(cur) - goal.x, ccy(cur) - goal.y);
    if (hd < bestD) { bestD = hd; best = cur; }
    const ix = cur % GW, iy = (cur / GW) | 0;
    for (const [dx, dy, c] of DIRS) {
      const nx = ix + dx, ny = iy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const ni = ny * GW + nx;
      if (fshut[ni] === frun || !ok(ni) || (dx && dy && (!ok(iy * GW + nx) || !ok(ny * GW + ix)))) continue;
      reach(ni, fg[cur] + c, cur);
    }
  }
  // No way onto the goal itself (someone in a sliver between two meters and a wall, where the grid has no point):
  // as near as the grid gets, if that is within NEAR of it. Near enough to reach out and take hold.
  if (!found && !(best >= 0 && bestD <= NEAR)) return null;
  const pts = [];
  for (let c = found ? last : best; c !== -1 && c !== si; c = ffrom[c]) pts.push({ x: ccx(c), y: ccy(c) });
  pts.reverse();
  if (found) { if (last === gi && pts.length) pts.pop(); pts.push(goal); }
  return pts.length ? pts : null;
}
// Fewer, longer legs: from each corner, straight on to the furthest point a little way ahead that has room all the
// way at the body's full width (a wall is not slid along: a leg a hair too near one is a stop). Neighbouring cells
// always join, whatever the check says (a post can bulge a pixel into the line between two cells: that is a slide).
function pull(pts, sx, sy, r) {
  const out = [];
  let at = { x: sx, y: sy };
  for (let i = 0; i < pts.length;) {
    let j = Math.min(pts.length - 1, i + 24);
    while (j > i && !(legClear(at, pts[j], r) && (i || walks(sx, sy, pts[j], r)))) j--;
    out.push(pts[j]); at = pts[j]; i = j + 1;
  }
  return out;
}
// A route for someone r wide who bumps into things. The tile route says which way to go; the fine grid finds the way
// along it (that corridor of tiles first, a wider one, then the ground all round), so it never leads into a gap
// too narrow or a pavement a prop has closed. null if there is no way at all.
function navPath(sx, sy, gx, gy, r, tiles0) {
  const near = (pad) => { const set = new Set(); for (const t of tiles0) { const x = t % W, y = (t / W) | 0; for (let dy = -pad; dy <= pad; dy++) for (let dx = -pad; dx <= pad; dx++) set.add((y + dy) * W + x + dx); } return set; };
  const inTiles = set => i => set.has(Math.floor(ccy(i) / T) * W + Math.floor(ccx(i) / T));
  const box = (pad) => { const x0 = Math.min(sx, gx) - pad, x1 = Math.max(sx, gx) + pad, y0 = Math.min(sy, gy) - pad, y1 = Math.max(sy, gy) + pad; return i => { const x = ccx(i), y = ccy(i); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }; };
  const pts = gridSearch(sx, sy, gx, gy, r, inTiles(near(1)), 8000) || gridSearch(sx, sy, gx, gy, r, inTiles(near(3)), 16000) || gridSearch(sx, sy, gx, gy, r, box(12 * T), 40000);
  return pts && pull(pts, sx, sy, r);
}
// A way round whatever is in the way from (sx, sy) to (gx, gy), on the fine grid near the two. Points after the start,
// or null.
export function detour(sx, sy, gx, gy, r, pad = 4 * T) {
  const x0 = Math.min(sx, gx) - pad, x1 = Math.max(sx, gx) + pad, y0 = Math.min(sy, gy) - pad, y1 = Math.max(sy, gy) + pad;
  const pts = gridSearch(sx, sy, gx, gy, r, i => { const x = ccx(i), y = ccy(i); return x >= x0 && x <= x1 && y >= y0 && y <= y1; }, 12000);
  return pts && pull(pts, sx, sy, r);
}

// People who bump into furniture: Iris and the Shades. Residents keep to paths that are already clear.
const bumps = e => !e.roof && (e.kind === 'player' || e.kind === 'usher' || e.kind === 'registrar');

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
    checked.clear();
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of solidGrid.get((ty + oy) * W + tx + ox) || empty) {
      if (s.off || !!s.roof !== !!e.roof || !(all || s.tree) || checked.has(s)) continue; checked.add(s);
      // The nearest point of it: the centre of a circle, or somewhere on a box.
      const cx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, nx)), cy = Math.max(s.y - s.hy, Math.min(s.y + s.hy, ny));
      const ddx = nx - cx, ddy = ny - cy, d = Math.hypot(ddx, ddy), min = s.r + r;
      if (d >= min) continue;
      let px, py;
      if (d > 0.01) { px = cx + ddx / d * min; py = cy + ddy / d * min; }
      else if (s.hx + min - Math.abs(nx - s.x) < s.hy + min - Math.abs(ny - s.y)) { px = s.x + (nx < s.x ? -1 : 1) * (s.hx + min); py = ny; }
      else { px = nx; py = s.y + (ny < s.y ? -1 : 1) * (s.hy + min); }
      if (free(px, py)) { nx = px; ny = py; } else { nx = e.x; ny = e.y; }
    }
    // Slid off one thing into another (a trunk beside a post): stay where she was instead.
    if (sunk(nx, ny, r) > Math.max(.01, sunk(e.x, e.y, r))) { nx = e.x; ny = e.y; }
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
// r: the walker bumps into furniture and is this wide; no corner of the route is left where they have no room.
export function findPath(sx, sy, gx, gy, ped = false, r = 0) {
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
  if (r > 0) { const way = navPath(sx, sy, gx, gy, r, [si, ...idx]); if (way) return way; }       // furniture too: the fine grid, along this way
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
    const road = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
    if (roomAt(lx, ly, girth(e)) && !road(lx, ly) && !road(n.x, n.y) && !road(next.x, next.y)) { nx = lx; ny = ly; }
  }
  if (e.laneOff > 0) e.laneOff -= dt;
  if (e.detourT > 0) e.detourT -= dt;
  if (bumps(e) && stalled(e, dt)) return unstick(e, dt, speed);
  const dx = nx - e.x, dy = ny - e.y, d = Math.hypot(dx, dy);
  if (d < 5) {
    p.shift();
    if (!p.length) { e.pathSpeed = 0; return true; }
    return followPath(e, dt, speed);
  }
  // Look into the bend, but keep the path itself on the safe side of corners.
  const lead = next ? Math.max(0, 1-d/21) : 0;
  const yaw = Math.atan2(dy,dx);
  const turn = next ? Math.atan2(next.y-n.y, next.x-n.x)-yaw : 0;
  e.facing = yaw + Math.atan2(Math.sin(turn),Math.cos(turn))*lead*.72;
  const pace = next ? speed*(1-.15*lead*(1-Math.cos(turn))) : Math.min(speed, 12+6*(d-5));
  e.pathSpeed = pace + ((e.pathSpeed ?? speed*.44)-pace)*Math.exp(-13*dt);
  const st = Math.min(d, e.pathSpeed*dt), x0 = e.x, y0 = e.y;
  moveEntity(e,dx/d*st,dy/d*st);
  // Held up short of an offset point (a trunk, a wall's corner): back to the middle of the route for a while.
  if (nx !== n.x && st > .5 && Math.hypot(e.x-x0, e.y-y0) < st*.3) e.laneOff = 1.5;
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
// Stuck: find a way round the whole of whatever is in the way, on the fine grid, to a point some way on along the
// route (not just the next corner, which may be the stuck one); then, if that fails, to the end of the route over all
// the ground round about. detourT holds off a chase's fresh route meanwhile. No way at all: the next point is skipped.
// Would a few small steps from where e stands toward `to` actually take them anywhere? (Tried on a copy: a body
// pressed into the angle of a wall and a prop can have room ahead of it on paper and no way to slide there.)
function steps(e, to, n = 4) {
  const c = { x: e.x, y: e.y, r: e.r, kind: e.kind, roof: e.roof }, d = Math.hypot(to.x - e.x, to.y - e.y) || 1;
  for (let i = 0; i < n; i++) moveEntity(c, (to.x - e.x) / d * 2, (to.y - e.y) / d * 2);
  return Math.hypot(c.x - e.x, c.y - e.y);
}
// The way out of such a pocket: of sixteen directions, the one that really moves them, nearest the way they want to go.
function escape(e, toward) {
  let best = null, bs = -Infinity;
  const want = Math.atan2(toward.y - e.y, toward.x - e.x);
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, to = { x: e.x + Math.cos(a) * 10, y: e.y + Math.sin(a) * 10 }, moved = steps(e, to);
    if (moved < 4) continue;
    const score = Math.cos(a - want) + moved / 8;
    if (score > bs) { bs = score; best = to; }
  }
  return best && clearNode(best.x, best.y, girth(e));
}
function unstick(e, dt, speed) {
  const p = e.path, r = girth(e);
  let k = 0, gone = Math.hypot(p[0].x - e.x, p[0].y - e.y);
  while (k + 1 < p.length && gone + Math.hypot(p[k + 1].x - p[k].x, p[k + 1].y - p[k].y) < 200) { gone += Math.hypot(p[k + 1].x - p[k].x, p[k + 1].y - p[k].y); k++; }
  let way = detour(e.x, e.y, p[k].x, p[k].y, r), to = k;
  if (!way || !way.length) { to = p.length - 1; way = detour(e.x, e.y, p[to].x, p[to].y, r, 12 * T); }
  e.stall = null;
  // A way that cannot even be begun from here, or stuck on this same spot again: step out of the pocket first.
  const u = e.unstuckAt, again = !!u && Math.hypot(u.x - e.x, u.y - e.y) < 6;
  e.unstuckAt = { x: e.x, y: e.y };
  if (way && way.length && (again || steps(e, way[0], 6) < Math.min(7, Math.hypot(way[0].x - e.x, way[0].y - e.y) * 0.6))) { const out = escape(e, way[0]); if (out) way.unshift(out); }
  if (way && way.length) { p.splice(0, to + 1, ...way); e.detourT = 4; }
  else { const n = p.shift(); e.pathSkip = { x: n.x, y: n.y, t: 3 }; }     // a chase's next route would bring it straight back
  if (!p.length) { e.pathSpeed = 0; return true; }
  return followPath(e, dt, speed);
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

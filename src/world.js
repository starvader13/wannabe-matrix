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
  solidList.push(s);
  const { x, y } = s, ex = s.hx + s.r, ey = s.hy + s.r;
  for (let ty = Math.floor((y - ey) / T); ty <= Math.floor((y + ey) / T); ty++) for (let tx = Math.floor((x - ex) / T); tx <= Math.floor((x + ex) / T); tx++) {
    const k = ty * W + tx; if (!solidGrid.has(k)) solidGrid.set(k, []); solidGrid.get(k).push(s);
  }
  return s;
}
export const clearSolids = () => { solidGrid.clear(); solidList.length = 0; };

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
export function openAt(x, y, r) {
  if (!(walkPx(x - r, y - r) && walkPx(x + r, y - r) && walkPx(x - r, y + r) && walkPx(x + r, y + r))) return false;
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) for (const s of solidGrid.get((ty + oy) * W + tx + ox) || empty) {
    if (s.off || s.roof) continue;
    const cx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, x)), cy = Math.max(s.y - s.hy, Math.min(s.y + s.hy, y));
    if (Math.hypot(x - cx, y - cy) < s.r + r) return false;
  }
  return true;
}
// The nearest point to (x, y), within a tile, where someone r wide has room: (x, y) itself if it has. A route's
// corners are tile centres, and a planter or a bench can stand on one; nobody can reach a point inside it.
export function clearNode(x, y, r) {
  if (openAt(x, y, r)) return { x, y };
  for (let d = 2; d <= T; d += 2) for (let a = 0; a < 16; a++) {
    const px = x + Math.cos(a * Math.PI / 8) * d, py = y + Math.sin(a * Math.PI / 8) * d;
    if (openAt(px, py, r)) return { x: px, y: py };
  }
  return { x, y };
}
const LOOK = 360;
// Room all along the straight line from a to b (the first few pixels are where they already stand)? If not, the
// stretch that is in the way: { a: the last point before it with room (or a itself), b: the first one past it with
// room, a little further on (or b itself) }.
export function blockedSpan(a, b, r) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 4), at = k => ({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
  const room = k => k * d / n <= 3 || openAt(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, r - 0.05);
  let k = 1;
  while (k <= n && room(k)) k++;
  if (k > n) return null;
  const before = k - 3 >= 1 ? at(k - 3) : a;                 // a step back from it, to turn in
  while (k <= n && !room(k)) k++;
  k += 3;                                                    // and a step past it
  return { a: before, b: k < n ? at(k) : b };
}
export const legClear = (a, b, r) => !blockedSpan(a, b, r);
// A way round whatever is in the way between (sx, sy) and (gx, gy) for someone r wide: A* over a fine grid (STEP
// pixels) of the ground near the two, every cell tested with openAt. The tile grid cannot see a planter wedged against
// a wall, or the inside of a bus shelter; this can. Points after the start, or null when there is no way within reach.
const STEP = 6;
// A binary heap of [priority, value], smallest first.
function minHeap() {
  const h = [];
  return {
    size: () => h.length,
    push(f, i) { h.push([f, i]); let c = h.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (h[p][0] <= h[c][0]) break; [h[p], h[c]] = [h[c], h[p]]; c = p; } },
    pop() {
      const top = h[0], last = h.pop();
      if (h.length) {
        h[0] = last;
        for (let p = 0; ;) { const l = p * 2 + 1, r = l + 1; let m = p; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === p) break; [h[p], h[m]] = [h[m], h[p]]; p = m; }
      }
      return top;
    },
  };
}
export function detour(sx, sy, gx, gy, r) {
  const g0 = clearNode(gx, gy, r);
  gx = g0.x; gy = g0.y;
  // The grid is laid so that the start is the middle of a cell: someone wedged against a prop has room to step exactly
  // where they stand, and the cells round them are their real first steps.
  const pad = 96, x0 = sx - (Math.ceil((sx - Math.min(sx, gx) + pad) / STEP) + 0.5) * STEP, y0 = sy - (Math.ceil((sy - Math.min(sy, gy) + pad) / STEP) + 0.5) * STEP;
  const cw = Math.ceil((Math.max(sx, gx) + pad - x0) / STEP), ch = Math.ceil((Math.max(sy, gy) + pad - y0) / STEP);
  if (cw * ch > 16000) return null;                            // far apart: the tile route is the way, not this
  const cx = i => x0 + (i % cw + 0.5) * STEP, cy = i => y0 + (((i / cw) | 0) + 0.5) * STEP;
  const cell = (x, y) => Math.floor((y - y0) / STEP) * cw + Math.floor((x - x0) / STEP);
  const si = cell(sx, sy), gi = cell(gx, gy), open = new Int8Array(cw * ch), g = new Float32Array(cw * ch).fill(Infinity), from = new Int32Array(cw * ch).fill(-1);
  // The first steps may cut a corner, and are measured a hair narrower (rounding): someone pressed flat against a prop
  // and a wall is touching both, exactly, and sliding off them is how they get out.
  const first = i => Math.abs(i % cw - si % cw) <= 1 && Math.abs(((i / cw) | 0) - ((si / cw) | 0)) <= 1;
  const ok = i => { if (i === si || i === gi) return true; if (!open[i]) open[i] = openAt(cx(i), cy(i), first(i) ? r - 0.05 : r) ? 1 : -1; return open[i] > 0; };
  const heap = minHeap(); heap.push(0, si); g[si] = 0;
  let found = false;
  for (let n = 0; heap.size() && n < 8000; n++) {
    const [f, cur] = heap.pop();
    if (cur === gi) { found = true; break; }
    if (f - Math.hypot(cx(cur) - gx, cy(cur) - gy) > g[cur] + 1e-3) continue;
    const ix = cur % cw, iy = (cur / cw) | 0;
    for (const [dx, dy, c] of DIRS) {
      const nx = ix + dx, ny = iy + dy;
      if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
      const ni = ny * cw + nx;
      if (!ok(ni) || (dx && dy && cur !== si && (!ok(iy * cw + nx) || !ok(ny * cw + ix)))) continue;
      const ng = g[cur] + c;
      if (ng < g[ni]) { g[ni] = ng; from[ni] = cur; heap.push(ng + Math.hypot(cx(ni) - gx, cy(ni) - gy) / STEP, ni); }
    }
  }
  if (!found) return null;
  const pts = [];
  for (let c = gi; c !== -1 && c !== si; c = from[c]) pts.push({ x: cx(c), y: cy(c) });
  pts.reverse();
  if (pts.length) pts[pts.length - 1] = { x: gx, y: gy };
  // Only the turns: a point that sits on the line between its neighbours is dropped.
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = out[out.length - 1] || { x: sx, y: sy }, b = pts[i], c = pts[i + 1];
    if (c && Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 1) continue;
    out.push(b);
  }
  return out;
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
  const pts = idx.map(i => ({ x: (i % W + 0.5) * T, y: (((i / W) | 0) + 0.5) * T }));
  // Drop points that sit on a straight line between their neighbours.
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = out[out.length - 1] || { x: sx, y: sy }, b = pts[i], c = pts[i + 1];
    if (c && Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 1 && out.length) continue;
    out.push(b);
  }
  if (r > 0) for (let i = 0; i < out.length; i++) out[i] = clearNode(out[i].x, out[i].y, r);
  if (walkPx(gx, gy)) { if (out.length) out[out.length - 1] = { x: gx, y: gy }; else out.push({ x: gx, y: gy }); }
  // A straight leg between two corners can still clip a prop (a planter wedged against a wall leaves no way past on
  // the pavement, a lamp and a traffic light leave a gap too narrow at a corner): the first legs that do are walked
  // round on the fine grid instead. Only the stretch just ahead (LOOK pixels) is looked at: a chase asks for a fresh
  // route every 0.7 s, so the rest is looked at as it comes nearer.
  if (r > 0) {
    let from = { x: sx, y: sy }, gone = 0;
    for (let i = 0, fixes = 0; i < out.length && fixes < 3 && gone < LOOK; i++) {
      gone += Math.hypot(out[i].x - from.x, out[i].y - from.y);
      const span = blockedSpan(from, out[i], r);
      if (span) {
        // Only round the part that is in the way: straight on to just short of it, round it, and on again.
        const way = detour(span.a.x, span.a.y, span.b.x, span.b.y, r);
        fixes++;
        if (way && way.length) { const add = span.a === from ? way : [span.a, ...way]; if (span.b === out[i]) out.splice(i, 1, ...add); else out.splice(i, 0, ...add); i += add.length - 1; }
      }
      from = out[i];
    }
  }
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
  if (e.unstuckT > 0) e.unstuckT -= dt;
  if (bumps(e) && stalled(e, n, dt)) return unstick(e, dt, speed);
  const dx = nx - e.x, dy = ny - e.y, d = Math.hypot(dx, dy);
  if (d < 5) {
    p.shift(); e.unstuck = 0;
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

// Getting no nearer the next point of a route for STALL seconds. The point is told apart by where it is, not by the
// object, because a chase asks for a fresh route every 0.7 s and the same corner comes back each time.
export const STALL = 0.75;
function stalled(e, n, dt) {
  const d = Math.hypot(n.x - e.x, n.y - e.y), s = e.stall;
  if (!s || Math.abs(s.x - n.x) > 6 || Math.abs(s.y - n.y) > 6) { e.stall = { x: n.x, y: n.y, best: d, t: 0 }; return false; }
  if (d < s.best - 2) { s.best = d; s.t = 0; return false; }
  return (s.t += dt) > STALL;
}
// Stuck short of a point: find the way round on a fine grid and walk that instead (to the point itself, or to the
// nearest spot with room by it). detourT holds off a chase's fresh route meanwhile. Stuck again and again without
// reaching anything, or no way round, and the point is skipped; the last point of a route is given up.
function unstick(e, dt, speed) {
  const p = e.path, n = p[0];
  e.unstuck = (e.unstuckT > 0 ? e.unstuck || 0 : 0) + 1; e.unstuckT = 4;
  const way = e.unstuck <= 2 ? detour(e.x, e.y, n.x, n.y, girth(e)) : null;
  e.stall = null;
  p.shift();
  if (way && way.length) { p.unshift(...way); e.detourT = 3; }
  else e.pathSkip = { x: n.x, y: n.y, t: 3 };                     // a chase's next route would bring it straight back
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

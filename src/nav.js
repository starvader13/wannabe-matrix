// Ways round the street's furniture for those who bump into it (the Watchers, the Warden).
//
// One clearance map of the whole street, made once: for every point of a fine grid (CELL px), how far it is from the
// nearest wall (as moveEntity sees walls: a square body) and the nearest solid (a circle body), whichever is nearer.
// Someone r wide can stand on a cell when its clearance is more than r: that is exactly src/world.js openAt, worked
// out ahead of time. So the thin gap between a parking meter and a planter, and the pocket a prop and a wall make, are
// in the map from the start, for every width. For each width the cells are also sorted into pieces of ground that join
// up (8-way, no corner cut), so where someone can get to is known before any search: the goal is simply the nearest
// cell in the piece they stand in.
//
// Searching costs time, and a fight must stay smooth however many give chase at once. So nobody searches for
// themselves: they ask (navFollow), and one planner works through the asks within a fixed amount of work each frame
// (BUDGET), a search left unfinished carrying on next frame where it stopped. Those with no route at all come first;
// fresh routes are asked for when the target has moved from where the route ends, and now and then besides, each at
// its own moment. Waiting, they keep to the route they have, or walk straight at the target.
import { T, PW, PH, tiles, tileAt, BUILD, TOWER, TOWER_HALF, plaza, solidList, solidsStamp, openAt, legClear, moveEntity, clearNode, girth, followPath } from './world.js';
import { G } from './state.js';
import { cars } from './traffic.js';

export const CELL = 4, CAP = 24;
const GW = Math.ceil(PW / CELL), GH = Math.ceil(PH / CELL), N = GW * GH;
const clear = new Float32Array(N);
const cx = i => (i % GW + 0.5) * CELL, cy = i => (((i / GW) | 0) + 0.5) * CELL;
const cellAt = (x, y) => Math.min(GH - 1, Math.max(0, Math.floor(y / CELL))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / CELL)));

/* ---------- the clearance map ---------- */

let built = false, madeStamp = -1, madeSolids = 0, tileSum = -1;
const sumTiles = () => { let h = 0; for (let i = 0; i < tiles.length; i++) h = (Math.imul(h, 31) + tiles[i]) | 0; return h ^ plaza.tower.x ^ (plaza.tower.y << 12); };
// Walls: how far a square body centred here could grow before touching a building (or the clock tower, or the edge).
function wallClear(x, y) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  let best = CAP;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const t = tileAt(tx + ox, ty + oy);
    let x0, x1, y0, y1;
    if (t === BUILD) { x0 = (tx + ox) * T; x1 = x0 + T; y0 = (ty + oy) * T; y1 = y0 + T; }
    else if (t === TOWER) { x0 = Math.max((tx + ox) * T, plaza.tower.x - TOWER_HALF); x1 = Math.min((tx + ox + 1) * T, plaza.tower.x + TOWER_HALF); y0 = Math.max((ty + oy) * T, plaza.tower.y - TOWER_HALF); y1 = Math.min((ty + oy + 1) * T, plaza.tower.y + TOWER_HALF); if (x0 >= x1 || y0 >= y1) continue; }
    else continue;
    const d = Math.max(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1));
    if (d < best) best = d;
  }
  return best;
}
// One solid into the map: every cell near it gets no more clearance than its distance from it.
function stamp(s) {
  if (s.roof) return;
  const ex = s.hx + s.r + CAP, ey = s.hy + s.r + CAP;
  const i0 = Math.max(0, Math.floor((s.x - ex) / CELL)), i1 = Math.min(GW - 1, Math.floor((s.x + ex) / CELL));
  const j0 = Math.max(0, Math.floor((s.y - ey) / CELL)), j1 = Math.min(GH - 1, Math.floor((s.y + ey) / CELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, k = j * GW + i;
    const nx = Math.max(s.x - s.hx, Math.min(s.x + s.hx, x)), ny = Math.max(s.y - s.hy, Math.min(s.y + s.hy, y));
    const d = Math.hypot(x - nx, y - ny) - s.r;
    if (d < clear[k]) clear[k] = d;
  }
}
// Kept up to date with the street: new solids are added in (they only ever take room away); anything else (a new
// city, solids cleared) and the map is made again.
function fresh() {
  const st = solidsStamp();
  if (built && st === madeStamp) return;
  const sum = sumTiles();
  const whole = !(built && sum === tileSum && solidList.length > madeSolids && st - madeStamp === solidList.length - madeSolids);
  if (!whole) {
    for (let k = madeSolids; k < solidList.length; k++) stamp(solidList[k]);
  } else {
    for (let k = 0; k < N; k++) clear[k] = wallClear(cx(k), cy(k));
    for (const s of solidList) stamp(s);
    tileSum = sum;
  }
  // The pieces of ground need sorting again, for the widths in use. A new city: as each is next needed. Solids added
  // (they only take room away): over the next frames, a slice at a time (resort); till then the old sorting stands
  // in, and the clearance itself is always the new one.
  if (whole) { pieces.clear(); stale.clear(); } else for (const k of pieces.keys()) stale.add(k);
  sorting = null;                                       // a sort under way was of the street as it was
  built = true; madeStamp = st; madeSolids = solidList.length;
  if (job) job.restart = true;
}
// The tiles changed under it (a test laying out its own street): looked at when a search starts.
function tilesMoved() { if (built && sumTiles() !== tileSum) { built = false; fresh(); } }
export function navBuild() { tilesMoved(); fresh(); }
// Every width anyone who uses the planner comes in: a Watcher (r 11), a Bulwark (12.5), the Warden (14).
export const NAV_R = [11, 12.5, 14];
// Everything made ahead, for every one of those widths: no search ever waits on it mid-fight. (Solids set down later,
// like the café's table on the first frame of the day, are stamped in and sorted over the next frames: resort.)
export function navWarm() {
  navBuild();
  for (const r of NAV_R) { piecesFor(r * 0.8); navPlan(T * 3.5, T * 3.5, PW - T * 3.5, PH - T * 3.5, r * 0.8); }      // (and the engine warmed up on it)
}

/* ---------- pieces of ground, per width ---------- */

const pieces = new Map(), stale = new Set();
const free = (k, r) => clear[k] > r;
// A fight just begun (a Watcher on the street under two seconds, the Warden still arriving): no sorting then.
const fightFresh = () => (G.ushers || []).some(u => u.alive !== false && (u.age || 0) < 2) || !!(G.registrar && G.registrar.alive !== false && G.registrar.spawnT > 0);
// The widths whose sorting is out of date, sorted again a slice a frame (SORT cells, under a millisecond), one width
// after another; not at all while a fight is just starting.
const SORT = 8000;
let sorting = null;
function resort() {
  if (!stale.size || fightFresh()) return;
  if (!sorting || !stale.has(sorting.key)) sorting = sorter(stale.values().next().value);
  if (!flood(sorting, SORT)) return;
  pieces.set(sorting.key, { lab: sorting.lab, size: sorting.size }); stale.delete(sorting.key); sorting = null;
}
// Can someone r wide step from cell a to its neighbour b (dx, dy)? A diagonal step needs both cells beside it open.
const step = (a, dx, dy, r) => !dx || !dy || (free(a + dx, r) && free(a + dy * GW, r));
function piecesFor(r) {
  fresh();
  const key = Math.round(r * 100);
  let p = pieces.get(key);
  if (p) return p;
  const st = sorter(key);
  flood(st, Infinity);
  p = { lab: st.lab, size: st.size };
  pieces.set(key, p);
  return p;
}
// Sorting the cells into pieces is a flood fill of the whole street: worked through all at once when a width is
// first needed, or a slice a frame (resort) when solids have been added and the old sorting can stand in meanwhile.
const sorter = key => ({ key, r: key / 100, lab: new Int32Array(N), size: [0], q: new Int32Array(N), s: 0, h: 0, t: 0, n: 0, c: 0, open: false });
function flood(st, units) {
  const { lab, q, r } = st;
  while (units > 0) {
    if (st.h < st.t) {
      const k = q[st.h++], i = k % GW, j = (k / GW) | 0; st.c++; units--;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const ii = i + dx, jj = j + dy; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue;
        const m = k + dy * GW + dx;
        if (!lab[m] && free(m, r) && step(k, dx, dy * GW, r)) { lab[m] = st.n; q[st.t++] = m; }
      }
      continue;
    }
    if (st.open) { st.size.push(st.c); st.open = false; }
    // The next cell no piece has yet: a new piece from it.
    while (st.s < N && (lab[st.s] || !free(st.s, r))) { st.s++; units -= 0.125; }
    if (st.s >= N) return true;
    st.n++; st.h = 0; st.t = 0; st.c = 0; st.open = true; q[st.t++] = st.s; lab[st.s] = st.n;
  }
  return false;
}
// Can someone r wide stand here, on ground that joins up with most of the street (not shut in a pocket)?
export function navOpen(x, y, r) {
  const { lab, size } = piecesFor(r), k = cellAt(x, y);
  return free(k, r) && size[lab[k]] > 400;
}

// The nearest place to (x, y) where someone r wide can stand on the open street (itself, if they can): where a Shade
// arrives, so none ever starts wedged between a planter and a wall with no way to move at all.
export function navSpot(x, y, r, reach = 160) {
  if (navOpen(x, y, r) && openAt(x, y, r)) return { x, y };
  const { lab, size } = piecesFor(r), k0 = cellAt(x, y), i0 = k0 % GW, j0 = (k0 / GW) | 0, R = Math.ceil(reach / CELL);
  let best = null, bd = Infinity;
  for (let j = Math.max(0, j0 - R); j <= Math.min(GH - 1, j0 + R); j++) for (let i = Math.max(0, i0 - R); i <= Math.min(GW - 1, i0 + R); i++) {
    const k = j * GW + i;
    if (!free(k, r) || size[lab[k]] <= 400) continue;
    const d = Math.hypot(cx(k) - x, cy(k) - y); if (d < bd) { bd = d; best = { x: cx(k), y: cy(k) }; }
  }
  return best;
}

/* ---------- start and goal ---------- */

// What a search's setting out costs, in the planner's units (see BUDGET): counted as it goes.
let spent = 0;
const WALK = 12;                            // trying a few real steps (walks)

// Would a few small steps from (sx, sy) toward `to` really take a body r wide there? Tried on a stand-in with
// moveEntity itself: pressed into the angle of a wall and a prop, room ahead on paper is not always a way to slide.
export function walks(sx, sy, to, r, upto = 12) {
  const d = Math.hypot(to.x - sx, to.y - sy), go = Math.min(upto, d);
  if (go < 0.5) return true;
  const ux = (to.x - sx) / d, uy = (to.y - sy) / d, c = { x: sx, y: sy, r: r / 0.8, kind: 'usher' };
  for (let k = 0; k < Math.ceil(go / 2); k++) moveEntity(c, ux * Math.min(2, go - 2 * k), uy * Math.min(2, go - 2 * k));
  return (c.x - sx) * ux + (c.y - sy) * uy >= go * 0.8;
}
// The cell to set out from: their own, if it is open; else the nearest open one they can really step to, on the
// biggest piece of ground about (out of a pocket, not further into it).
function startCell(sx, sy, r, P) {
  const k0 = cellAt(sx, sy);
  if (free(k0, r) && P.size[P.lab[k0]] > 400) return k0;
  const i0 = k0 % GW, j0 = (k0 / GW) | 0, c = [];
  for (let j = j0 - 5; j <= j0 + 5; j++) for (let i = i0 - 5; i <= i0 + 5; i++) {
    if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
    const k = j * GW + i; if (free(k, r)) c.push([k, Math.hypot(cx(k) - sx, cy(k) - sy)]);
  }
  if (!c.length) return free(k0, r) ? k0 : -1;
  c.sort((a, b) => (P.size[P.lab[b[0]]] > 400) - (P.size[P.lab[a[0]]] > 400) || a[1] - b[1]);
  spent += c.length / 4;
  for (const [k] of c) { spent += WALK; if (walks(sx, sy, { x: cx(k), y: cy(k) }, r)) return k; }
  return c[0][0];
}
// The cell to make for: the nearest one to the goal on the same piece of ground as the start.
function goalCell(gx, gy, piece, P) {
  const k0 = cellAt(gx, gy);
  if (P.lab[k0] === piece) return k0;
  const i0 = k0 % GW, j0 = (k0 / GW) | 0;
  let best = -1, bd = Infinity, stop = 200;
  for (let ring = 1; ring <= stop; ring++) {
    for (let j = j0 - ring; j <= j0 + ring; j++) {
      if (j < 0 || j >= GH) continue;
      const edge = j === j0 - ring || j === j0 + ring;
      for (let i = i0 - ring; i <= i0 + ring; i += edge ? 1 : 2 * ring) {
        if (i < 0 || i >= GW) continue;
        const k = j * GW + i; spent += 0.125;
        if (P.lab[k] !== piece) continue;
        const d = Math.hypot(cx(k) - gx, cy(k) - gy); if (d < bd) { bd = d; best = k; }
      }
    }
    if (best >= 0 && stop === 200) stop = Math.ceil(ring * 1.42) + 1;
  }
  return best;
}

/* ---------- the search, a little at a time ---------- */

const g = new Float64Array(N), from = new Int32Array(N), seen = new Uint32Array(N), shut = new Uint32Array(N);
let mark = 0, hf = new Float64Array(1 << 16), hv = new Int32Array(1 << 16), hn = 0;
function push(f, v) {
  if (hn === hv.length) { const nf = new Float64Array(hn * 2), nv = new Int32Array(hn * 2); nf.set(hf); nv.set(hv); hf = nf; hv = nv; }
  let c = hn++;
  while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= f) break; hf[c] = hf[p]; hv[c] = hv[p]; c = p; }
  hf[c] = f; hv[c] = v;
}
function pop() {
  const top = hv[0], lf = hf[--hn], lv = hv[hn];
  let q = 0;
  for (;;) { const l = 2 * q + 1; if (l >= hn) break; const m = l + 1 < hn && hf[l + 1] < hf[l] ? l + 1 : l; if (hf[m] >= lf) break; hf[q] = hf[m]; hv[q] = hv[m]; q = m; }
  hf[q] = lf; hv[q] = lv;
  return top;
}
// A little greedy (a tenth of the searching, for routes a few percent longer before they are straightened); and close
// to anything costs more, so routes keep off what they would graze when there is room.
const WEIGHT = 1.5, NEAR = 3;
const octile = (a, b) => { const dx = Math.abs(a % GW - b % GW), dy = Math.abs(((a / GW) | 0) - ((b / GW) | 0)); return (Math.max(dx, dy) + 0.4142 * Math.min(dx, dy)) * CELL; };

// Cars standing still near the way (stopped at the lights, in a queue): kept off like the furniture, for this search
// only (they move on; the next route is worked out afresh). The map knows nothing of cars: a route round a post at the
// kerb went the road side of it, under a queue of stopped cars, and the Watcher on it, slipping along a car's flank
// into the post, was turned back and at last vaulted the queue, away over the road. Each as a box grown by a body's
// width, less a hair (one pressed to its flank is not inside it); not one they or their goal are in.
function carsFor(j) {
  const out = [];
  if (!G.is3d || !cars.length) return out;
  // (Only those within 400 px of where they set out: the route is worked out again every second or two as they go,
  // and every car in a long way's box made a search across town dearer, and slower to come.)
  const g = j.r - 1;
  for (const c of cars) {
    if (Math.abs(c.v) >= 5 || Math.abs(c.x - j.sx) > 400 || Math.abs(c.y - j.sy) > 400) continue;
    const hx = (c.dx ? c.len : c.wid) / 2 + g, hy = (c.dx ? c.wid : c.len) / 2 + g, b = { x0: c.x - hx, x1: c.x + hx, y0: c.y - hy, y1: c.y + hy };
    if (inBox(b, j.sx, j.sy) || inBox(b, j.gx, j.gy)) continue;
    out.push(b);
  }
  return out;
}
const inBox = (b, x, y) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
const underCar = (j, x, y) => { for (const b of j.cars) if (inBox(b, x, y)) return true; return false; };
// Does the leg a-b cross one of them? (Looked at every 4 px: a box is never thinner than a body.)
function legCar(j, a, b) {
  if (!j.cars.length) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
  for (let k = 1; k <= n; k++) if (underCar(j, a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n)) return true;
  return false;
}
// A job: someone's route from where they stand to where they are going, in steps: set up, search, then straighten.
function begin(j) {
  tilesMoved(); fresh();
  if (j.e) { j.sx = j.e.x; j.sy = j.e.y; }                  // (started over: from where they are now)
  j.cars = j.noCars ? [] : carsFor(j); j.su = 0;
  spent = 20;
  const P = piecesFor(j.r), si = startCell(j.sx, j.sy, j.r, P);
  j.restart = false; j.pts = null;
  if (si < 0) { j.done = true; return spent; }
  const gi = goalCell(j.gx, j.gy, P.lab[si], P);
  if (gi < 0) { j.done = true; return spent; }
  Object.assign(j, { si, gi, phase: 'search' });
  mark++; hn = 0; g[si] = 0; from[si] = -1; seen[si] = mark; push(octile(si, gi) * WEIGHT, si);
  return spent;
}
function search(j, units) {
  const r = j.r, gi = j.gi, rp = r + NEAR;
  let used = 0;
  while (hn) {
    if (used >= units) return used;
    // A long search round the cars (three frames' allowance) is taken for no way round them: looked for without.
    if (j.cars.length && (j.su = (j.su || 0) + 1) > 3 * BUDGET) { j.noCars = true; j.restart = true; return used; }
    const c = pop();
    if (shut[c] === mark) continue;
    shut[c] = mark; used++;
    if (c === gi) break;
    const i = c % GW, jj = (c / GW) | 0, gc = g[c];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const ii = i + dx, j2 = jj + dy; if (ii < 0 || j2 < 0 || ii >= GW || j2 >= GH) continue;
      const m = c + dy * GW + dx;
      if (shut[m] === mark || !free(m, r) || !step(c, dx, dy * GW, r) || (j.cars.length && underCar(j, cx(m), cy(m)))) continue;
      const ng = gc + (dx && dy ? 1.4142 : 1) * CELL * (clear[m] < rp ? 1.6 : 1);
      if (seen[m] === mark && ng >= g[m]) continue;
      seen[m] = mark; g[m] = ng; from[m] = c; push(ng + octile(m, gi) * WEIGHT, m);
    }
  }
  // Found (the goal is on the same ground, so it always is): the cells back to the start.
  // (No way at all round the cars standing there: looked for again as if they were not, as it always was; the car in
  // the way is then for the one following it to deal with, src/traffic.js slipCar.)
  if (shut[gi] !== mark && j.cars.length) { j.noCars = true; j.restart = true; return used; }
  if (shut[gi] !== mark) { j.pts = null; j.done = true; return used; }
  const cells = [];
  for (let c = gi; c !== -1 && c !== j.si; c = from[c]) cells.push({ x: cx(c), y: cy(c) });
  cells.reverse();
  j.cells = cells; j.phase = 'pull'; j.at = 0; j.out = []; j.from = { x: j.sx, y: j.sy };
  return used + 1;
}
// Straighten the cell-by-cell way into a few legs, each with room for the body all along it (the first one also
// really walkable from where they stand). The far end is the goal itself, if they have room there.
function pull(j, units) {
  const c = j.cells, r = j.r;
  let used = 0;
  const ok = (a, b, first) => { const w = lineWork(a, b, r); used += 1 + w.cost; if (!w.ok || legCar(j, a, b)) return false; if (!first) return true; used += WALK; return walks(a.x, a.y, b, r); };
  while (j.at < c.length) {
    if (used >= units) return used;
    const a = j.from, first = !j.out.length;
    // As far along as a straight leg reaches: doubling out, then back in to the last one that fits.
    let lo = j.at, hi = j.at;
    for (let s = 1; j.at + s < c.length; s *= 2) { if (ok(a, c[j.at + s], first)) lo = j.at + s; else { hi = j.at + s; break; } }
    if (hi > lo) { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(a, c[m], first)) lo = m; else hi = m; } }
    j.out.push(c[lo]); j.from = c[lo]; j.at = lo + 1;
  }
  const goal = { x: j.gx, y: j.gy }, end = j.out[j.out.length - 1] || { x: j.sx, y: j.sy };
  if (Math.hypot(goal.x - end.x, goal.y - end.y) < 8 && openAt(goal.x, goal.y, r) && lineWork(end, goal, r).ok && !legCar(j, end, goal)) j.out.push(goal);
  j.pts = j.out; j.done = true;
  return used;
}
// src/world.js legClear, quicker: a point well clear on the map (its cell's clearance, less how far it is from the
// cell's middle, is still more than r: clearance changes no faster than distance) needs no closer look.
const lw = { ok: true, cost: 0 };
function lineWork(a, b, r) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d / 2));
  let cost = n / 16;
  lw.ok = true;
  for (let k = 1; k <= n; k++) {
    const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n, rr = k * d / n > 3 ? r : r - 0.3;
    const c = cellAt(x, y);
    if (clear[c] - Math.hypot(x - cx(c), y - cy(c)) > rr) continue;
    cost += 1;
    if (!openAt(x, y, rr)) { lw.ok = false; break; }
  }
  lw.cost = cost;
  return lw;
}
export const lineOpen = (a, b, r) => { fresh(); return lineWork(a, b, r).ok; };
function work(j, units) {
  let used = 0;
  while (!j.done && used < units) {
    if (j.restart || !j.phase) { used += begin(j); continue; }
    used += j.phase === 'search' ? search(j, units - used) : pull(j, units - used);
  }
  return used;
}

/* ---------- the planner ---------- */

// Work per frame, in units: a cell searched; a point of a leg looked at closely (a sixteenth for one plainly clear);
// a few real steps tried. Counted, not timed, so the game plays the same on a fast machine and a slow one, and the
// tests are the same every run. Sized so the worst frame stays well inside 1.5 ms (tests/nav-budget.test.mjs: four
// giving chase across the whole map at once).
export const BUDGET = 2000;
let job = null, frame = 0, lastT = NaN, left = BUDGET;
const asks = new Set();
export const navStats = { frames: 0, worstMs: 0, frameMs: 0 };      // planning time per frame, measured
// A new frame: a fresh allowance. (Told by the game clock moving on; the tests drive it the same way.)
function tick() {
  if (G.t === lastT) return;
  lastT = G.t; frame++; left = BUDGET; navStats.frameMs = 0; navStats.frames++;
  fresh(); resort();
}
// Who goes next: anyone with no route at all before anyone refreshing theirs; then whoever asked first. Asks from
// someone who has stopped chasing (gone, or not seen for a few frames) are dropped.
function next() {
  let best = null;
  for (const e of asks) {
    const n = e.nav;
    if (!n || !n.ask || frame - n.seen > 3 || e.alive === false) { asks.delete(e); if (n) n.ask = null; continue; }
    if (!best || (n.ask.urgent && !best.nav.ask.urgent) || (n.ask.urgent === best.nav.ask.urgent && n.ask.at < best.nav.ask.at)) best = e;
  }
  return best;
}
function run() {
  tick();
  if (left <= 0) return;
  const t0 = performance.now();
  while (left > 0) {
    if (!job) {
      const e = next(); if (!e) break;
      const a = e.nav.ask; asks.delete(e); e.nav.ask = null;
      job = { e, r: a.r, sx: e.x, sy: e.y, gx: a.x, gy: a.y, done: false, phase: null };
    }
    // Whoever it was for has stopped chasing (gone, or not seen these few frames): dropped.
    if (job.e.alive === false || !job.e.nav || frame - job.e.nav.seen > 3) { job = null; continue; }
    left -= work(job, left);
    if (job.done) { deliver(job); job = null; }
  }
  navStats.frameMs += performance.now() - t0;
  if (navStats.frameMs > navStats.worstMs) navStats.worstMs = navStats.frameMs;
}
// A finished route goes to whoever asked. The one in hand is kept if it still ends where they are going and is not
// clearly longer (two ways round something nearly as long would otherwise take turns, back and forth).
function deliver(j) {
  const e = j.e, n = e.nav;
  if (!n) return;
  n.busy = false;
  const fresh = j.pts;
  if (!fresh) { n.none = { x: j.gx, y: j.gy, at: frame }; return; }
  const old = e.path, end = old && old.length && old[old.length - 1];
  const keep = !n.stuck && !n.force && end && n.goal && Math.hypot(n.goal.x - j.gx, n.goal.y - j.gy) < 24 && routeLen(e, old) <= routeLen(e, fresh) + 24;
  if (!keep) {
    // Worked out from where they stood a few frames ago: corners already behind them are not walked back to.
    const p = fresh.slice();
    while (p.length > 1 && lineWork(e, p[1], j.r).ok && !legCar(j, e, p[1]) && Math.hypot(p[0].x - e.x, p[0].y - e.y) < 40) p.shift();
    e.path = p; n.goal = { x: j.gx, y: j.gy }; e.stall = null;
  }
  n.t = 0; n.force = false; n.none = null;
}
function routeLen(a, p) { let at = a, s = 0; for (const q of p) { s += Math.hypot(q.x - at.x, q.y - at.y); at = q; } return s; }
function ask(e, x, y, r, urgent) {
  const n = e.nav;
  if (job && job.e === e) {
    // Already being worked out: started over if the goal has moved a long way meanwhile.
    if (Math.hypot(job.gx - x, job.gy - y) > 96) { job.gx = x; job.gy = y; job.restart = true; }
    return;
  }
  if (n.ask) { n.ask.x = x; n.ask.y = y; n.ask.urgent ||= urgent; return; }
  n.ask = { x, y, r, urgent, at: frame }; asks.add(e);
}

/* ---------- following ---------- */

const REFRESH = 1.6, DRIFT = 32;
// The way out of a pocket: of sixteen directions, the one a few real steps go furthest along, nearest the way wanted.
function escape(e, toward) {
  let best = null, bs = -Infinity;
  const want = Math.atan2(toward.y - e.y, toward.x - e.x);
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, c = { x: e.x, y: e.y, r: e.r, kind: e.kind, roof: e.roof };
    for (let s = 0; s < 4; s++) moveEntity(c, Math.cos(a) * 2, Math.sin(a) * 2);
    const moved = Math.hypot(c.x - e.x, c.y - e.y);
    if (moved < 4) continue;
    const score = Math.cos(a - want) + moved / 8;
    if (score > bs) { bs = score; best = { x: e.x + Math.cos(a) * 12, y: e.y + Math.sin(a) * 12 }; }
  }
  return best && clearNode(best.x, best.y, girth(e));
}
// One frame of making for o, for someone who bumps into things. Returns true when they have walked a route to its end.
export function navFollow(a, o, dt, speed) {
  const n = a.nav || (a.nav = { t: 0, refresh: REFRESH * (0.75 + Math.random() * 0.5), goal: null, ask: null, seen: 0, stuck: false });
  tick(); n.seen = frame; n.t += dt;
  const r = girth(a), has = a.path && a.path.length;
  const drift = n.goal ? Math.hypot(n.goal.x - o.x, n.goal.y - o.y) : Infinity;
  if (n.stuck) {
    // Held fast on the route: a step out of whatever holds them, and a fresh route from there, first in line.
    n.stuck = false; n.esc = escape(a, has ? a.path[0] : o); n.escT = 0.6; n.force = true;
    // No step anywhere moves them, and they are where no one that wide fits (knocked in between a planter and a wall):
    // out to the nearest place they do fit (within a stride: the open cell may be 20 px off), as moveEntity's own
    // push out of a solid would have put them.
    if (!n.esc && !openAt(a.x, a.y, r)) { const q = navSpot(a.x, a.y, r, 40); if (q) { a.x = q.x; a.y = q.y; } }
    ask(a, o.x, o.y, r, true);
  } else if (!has) {
    const there = n.goal && drift < 16 && n.t < n.refresh;       // at the end of a route to where the target still is
    if (!there && !(n.none && frame - n.none.at < 20 && Math.hypot(n.none.x - o.x, n.none.y - o.y) < 16)) ask(a, o.x, o.y, r, true);
  } else if (drift > DRIFT || n.t > n.refresh) ask(a, o.x, o.y, r, drift > 96);
  run();
  // The route in hand ends somewhere the target no longer is, by a long way: not walked on meanwhile.
  if (a.path && a.path.length && n.goal && Math.hypot(n.goal.x - o.x, n.goal.y - o.y) > 96 && !n.esc) a.path = null;
  if (n.esc && (n.escT -= dt) > 0 && Math.hypot(n.esc.x - a.x, n.esc.y - a.y) > 3) {
    const dx = n.esc.x - a.x, dy = n.esc.y - a.y, d = Math.hypot(dx, dy), s = Math.min(d, speed * dt);
    moveEntity(a, dx / d * s, dy / d * s); a.facing = Math.atan2(dy, dx); a.moving = true;
    return false;
  }
  n.esc = null;
  if (a.path && a.path.length) return followPath(a, dt, speed);
  // No route yet (or none to be had): straight at them, sliding along whatever is in the way.
  const dx = o.x - a.x, dy = o.y - a.y, d = Math.hypot(dx, dy);
  if (d > 1) { const s = Math.min(d, speed * dt) * 0.8; moveEntity(a, dx / d * s, dy / d * s); a.facing = Math.atan2(dy, dx); a.moving = true; }
  return false;
}

// A whole route at once, outside the frame's allowance (tests, and anything that must know now). Any search the planner
// has under way starts over afterwards.
export function navPlan(sx, sy, gx, gy, r) {
  const j = { e: null, r, sx, sy, gx, gy, done: false, phase: null };
  let u = 0; while (!j.done) u += work(j, 1e9);
  navStats.planUnits = u;
  if (job) job.restart = true;
  return j.pts;
}
// For the tests: forget every ask and search (a fresh street, fresh Watchers).
export function navReset() { asks.clear(); job = null; navStats.worstMs = 0; navStats.frames = 0; }

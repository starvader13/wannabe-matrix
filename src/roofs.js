// Roof edges and the leap between roofs (owner, 2026-12-23: "the boundaries of a building are not very well defined,
// so user can walk from a corner of a building and fall down ... make the jump much more cleaner").
// A roof is the building's tiles; its parapet runs round the edge, PARAPET pixels thick (src/city3d.js draws it 0.16
// of a unit). Up there she stops against the parapet like any wall: she goes over an edge only by leaping, by pushing
// into it on purpose, or by climbing down. A leap is aimed: it goes to a roof she can land on, in a cone about where
// she is heading, and lands well inside it. Plain numbers in and out, so all of it can be checked without a screen.
import { tileAt, T, BUILD, TOWER, buildings, PARAPET, girth, roomAt, roofAt, margin, propClear, inMap } from './world.js';
import { LEAP, CLIMB, climbHeight } from './traversal.js';

export { PARAPET };                // px: the parapet's inner face, in from the wall (src/world.js)
export const EDGE = 12;           // px: the nearest her centre comes to the wall (parapet + her girth)
export const OVER = .4;           // s: how long she pushes into the parapet before she goes over it
export const FULL = 540*LEAP;     // px: an unaimed leap, the old fixed range (313)
// The aimed leap. reach: the farthest landing; land: how far past the near edge of a roof she lands, at least;
// side: how far in from its other edges; cone: how far either side of her heading a roof may be (radians);
// rise: up to land she lands on it, up to catch she catches its coping and pulls up, any higher is a wall.
export const AIM = { reach: 330, land: 28, side: 22, cone: 25*Math.PI/180, rise: { land: 2.2, catch: 4.5 }, slack: 50, hands: 6 };
// Roof heights are sums of decimals (src/city3d.js): a rise of "2.2" comes out a hair either side of it. Within this
// of a threshold counts as on it.
const EPS = 1e-6;
const HER = 10*.66;               // px: Iris's girth (src/world.js girth), the default for the plans below
// The directions a leap may take, nearest her heading first: straight on, then 5 degrees either side, and so on.
const CONE = [[1, 0]];
for (let a = 5; a <= 25.01; a += 5) for (const sg of [1, -1]) CONE.push([Math.cos(a*Math.PI/180), sg*Math.sin(a*Math.PI/180)]);

// Roof tiles (the map's own edge is not one, whatever tileAt says past it), and whose roof a point is on.
export const isRoof = (x, y) => inMap(x, y) && tileAt(Math.floor(x/T), Math.floor(y/T)) === BUILD;
export const roofOf = roofAt;
const heightOf = b => b?.roofHeight ?? null;

// At least m pixels inside a roof on every side (roofs are rectangles, and the gaps between them are wider than 2m).
export const deep = (x, y, m) => isRoof(x, y) && isRoof(x-m, y-m) && isRoof(x+m, y-m) && isRoof(x-m, y+m) && isRoof(x+m, y+m);
// Somewhere sound to stand on roof b, for someone r wide: inside its parapet, and clear of everything standing on it.
export const sound = (b, x, y, r = HER) => !!b && margin(b, x, y) >= r+PARAPET-1e-6 && propClear(x, y, r);
// The nearest sound place on roof b to (x, y), no further than reach, or null.
export function roofSpot(b, x, y, r = HER, reach = 64) {
  const m = r+PARAPET+.01, cx = Math.min(b.x+b.pw-m, Math.max(b.x+m, x)), cy = Math.min(b.y+b.ph-m, Math.max(b.y+m, y));
  for (let d = 0; d <= reach; d += 2) for (let a = 0, n = d ? 16 : 1; a < n; a++) {
    const px = cx+Math.cos(a*Math.PI/8)*d, py = cy+Math.sin(a*Math.PI/8)*d;
    if (Math.hypot(px-x, py-y) <= reach && sound(b, px, py, r)) return { x: px, y: py };
  }
  return null;
}

// The rule every roof action keeps (2026-12-23 review): whatever she was doing, once it ends or is cut short she is
// on a sound stretch of roof, plainly in the air (a leap, a climb, a fall with open ground under it, the step over
// the coping), or on open ground. Which of those she is ('roof', 'air' or 'ground'), or null when she is none.
export function holds(p) {
  const r = girth(p)-.05;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if (p.dodge?.leap) return Number.isFinite(p.dodge.plan?.range) ? 'air' : null;
  if (p.climb) return Number.isFinite(p.climb.face) ? 'air' : null;
  if (p.overEdge) return p.roof ? 'air' : null;
  if (p.dropT > 0) return !p.roof && roomAt(p.x+(p.clear?.x || 0), p.y+(p.clear?.y || 0), r) ? 'air' : null;
  if (p.wallRun || p.wallOff || p.vault) return 'air';
  if (p.roof) return sound(roofAt(p.x, p.y), p.x, p.y, r) ? 'roof' : null;
  return roomAt(p.x, p.y, r) ? 'ground' : null;
}
// Up where nobody on the street can lay a hand on her: on a roof, leaping, over its coping, high on a wall, or still
// well up in a fall. (The Warden's grab reads it, src/climax.js.)
export const raised = p => !!(p.roof || p.dodge?.leap || p.overEdge ||
  (p.climb && climbHeight(Math.min(1, p.climb.t/p.climb.total), p.climb.h) > .9) || (p.dropT > 0 && p.dropT > .4*(p.dropTotal || 0)));

// The wall of the roof she stands on, straight ahead along one axis: its coordinate, and her centre's distance to it.
function wallAt(x, y, ax, s, max) {
  const c = ax === 'x' ? x : y, t0 = Math.floor(c/T);
  for (let k = 0; k*T <= max+T; k++) {
    const t = t0+s*k, open = ax === 'x' ? tileAt(t, Math.floor(y/T)) !== BUILD : tileAt(Math.floor(x/T), t) !== BUILD;
    if (open) { const face = s > 0 ? t*T : (t+1)*T, d = (face-c)*s; return d <= max ? { ax, s, face, d } : null; }
  }
  return null;
}
// The walls of the roof she stands on that she is heading toward, one per axis, within max pixels: the axis, which
// way, the wall's coordinate, her distance to it, how square she is heading into it (into, 0 to 1), and the run of that
// wall (from, to) where the building is known (for the glow on its coping).
export function edgesAhead(x, y, dx, dy, max = 48) {
  if (!isRoof(x, y)) return [];
  const out = [], b = roofOf(x, y);
  for (let i = 0; i < 2; i++) {
    const ax = i ? 'y' : 'x', v = i ? dy : dx;
    if (Math.abs(v) < .2) continue;
    const w = wallAt(x, y, ax, Math.sign(v), max);
    if (!w) continue;
    w.into = Math.abs(v);
    if (b) { w.from = ax === 'x' ? b.y : b.x; w.to = ax === 'x' ? b.y+b.ph : b.x+b.pw; w.b = b; }
    out.push(w);
  }
  return out;
}
// Of those walls, the one she will meet first along her heading (a wall she only runs alongside comes out far off).
export const firstOf = list => { let best = null; for (const w of list) if (!best || w.d/w.into < best.d/best.into) best = w; return best; };
export const edgeAhead = (x, y, dx, dy, max = 48) => firstOf(edgesAhead(x, y, dx, dy, max));

// The point where a line from (x, y) along (ux, uy) leaves the roof it starts on, and where it next meets a roof.
function crossing(x, y, ux, uy, max) {
  let d = 0;
  while (d <= max && isRoof(x+ux*d, y+uy*d)) d += 2;
  const exit = d;
  while (d <= max && !isRoof(x+ux*d, y+uy*d)) {
    if (tileAt(Math.floor((x+ux*d)/T), Math.floor((y+uy*d)/T)) === TOWER) return null;   // the clock tower is in the way
    d += 2;
  }
  return d > max ? null : { exit, at: d };
}
// Exactly where a line from (x, y) along (ux, uy) goes into building b: how far along it (d), and through which wall
// (the axis it lies across, which way she goes through it, its coordinate). Null if the line misses b or starts in it.
function entryOf(x, y, ux, uy, b) {
  let d = -Infinity, out = Infinity, ax = null, s = 0, face = 0;
  if (Math.abs(ux) < 1e-9) { if (x < b.x || x > b.x+b.pw) return null; }
  else {
    const f = ux > 0 ? b.x : b.x+b.pw, t = (f-x)/ux, t1 = ((ux > 0 ? b.x+b.pw : b.x)-x)/ux;
    d = t; ax = 'x'; s = Math.sign(ux); face = f; out = t1;
  }
  if (Math.abs(uy) < 1e-9) { if (y < b.y || y > b.y+b.ph) return null; }
  else {
    const f = uy > 0 ? b.y : b.y+b.ph, t = (f-y)/uy, t1 = ((uy > 0 ? b.y+b.ph : b.y)-y)/uy;
    if (t > d) { d = t; ax = 'y'; s = Math.sign(uy); face = f; }
    out = Math.min(out, t1);
  }
  return ax && Number.isFinite(d) && d >= 0 && d <= out ? { d, ax, s, face } : null;
}
// A catch at roof `to`, along (ux, uy) from (x, y): her hands on the coping where the line meets its face, kept clear
// of its corners (a hold round the side of a building is no hold), and the leap turned the little that takes. Only if
// the top of the pull-up is sound to stand on and the foot of the wall is open ground (where she lands if she lets
// go). Null otherwise: the caller looks on round the cone.
function catchPlan(x, y, ux, uy, to, toH, r, turn) {
  const e = entryOf(x, y, ux, uy, to);
  if (!e) return null;
  const X = e.ax === 'x', from = X ? to.y : to.x, len = X ? to.ph : to.pw, m = r+PARAPET+2;
  const hit = X ? y+uy*e.d : x+ux*e.d, at = Math.min(from+len-m, Math.max(from+m, hit));
  if (Math.abs(at-hit) > 16) return null;                                 // it meets the building at a corner, or past one
  const hx = X ? e.face-e.s*AIM.hands : at, hy = X ? at : e.face-e.s*AIM.hands, range = Math.hypot(hx-x, hy-y);
  if (!(range > 0 && range <= AIM.reach+AIM.slack)) return null;
  const dx = (hx-x)/range, dy = (hy-y)/range;
  if (dx*ux+dy*uy < Math.cos(turn) || Math.abs(X ? dx : dy) < .35) return null;   // not about where she was going, or too glancing
  const top = e.face+e.s*(10+4), foot = e.face-e.s*(AIM.hands+6);           // src/player.js: the climb's inset, and letting go
  if (!sound(to, X ? top : at, X ? at : top, r) || !roomAt(X ? foot : at, X ? at : foot, r)) return null;
  return { kind: 'catch', dx, dy, range, to, toH, entry: range, land: { x: hx, y: hy }, face: { ax: e.ax, s: e.s, face: e.face, at }, miss: false };
}

// The leap from (x, y) heading (dx, dy), from a roof fromH tiles up (null where heights are unknown: they count as
// level). auto: a leap Shift takes at the edge, which only ever goes somewhere. r: her girth. Returns
//   { kind, dx, dy, range, to, toH, land: {x, y}, entry, miss, face? }
// kind 'land': onto a roof, at a sound place on it; 'catch': at a roof too high to land on but not to reach, hands on
// its coping; 'wall': into a face too high to reach (it stops her, and she comes down it); 'free': nowhere in
// particular, the full range (Space only), ending wherever that is. null: no leap worth taking (auto only).
// Every range is finite and no longer than the leap can go.
export function leapPlan(x, y, dx, dy, fromH = null, auto = false, r = HER) {
  const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  for (const [c, s] of CONE) {
    const ux = dx*c-dy*s, uy = dx*s+dy*c;
    const k = crossing(x, y, ux, uy, AIM.reach);
    if (!k) continue;
    const to = roofOf(x+ux*k.at, y+uy*k.at), toH = heightOf(to);
    if (!to) continue;
    const rise = fromH != null && toH != null ? toH-fromH : 0;
    if (rise > AIM.rise.catch+EPS) continue;
    if (rise > AIM.rise.land+EPS) {
      const P = catchPlan(x, y, ux, uy, to, toH, r, AIM.cone+.05-Math.acos(Math.min(1, c)));
      if (P) return P;
      continue;
    }
    // Land well inside it: past its near edge, clear of its sides and of anything standing on it.
    const e = entryOf(x, y, ux, uy, to);
    if (!e) continue;
    for (let d = e.d+AIM.land; d <= AIM.reach; d += 2) {
      const lx = x+ux*d, ly = y+uy*d, m = margin(to, lx, ly);
      if (m < 0) break;
      if (m >= AIM.side && propClear(lx, ly, r+2)) return { kind: 'land', dx: ux, dy: uy, range: d, to, toH, entry: e.d, land: { x: lx, y: ly }, miss: false };
    }
  }
  if (auto) return null;
  // Nothing to land on: the full leap straight ahead. A roof in the way decides otherwise: one too high to pass over,
  // or one she would come down short of or on the very lip of, she reaches for and catches if her hands can get
  // there (a little past the full range too: she stretches for it); one too high for that stops her. A lower roof
  // well within the range she passes over (it was no good to land on: she only grazes a corner of it).
  let d = 0;
  while (d <= FULL && isRoof(x+dx*d, y+dy*d)) d += 2;
  if (d > FULL) d = Infinity;                              // she never leaves the roof she is on
  while (d <= FULL+AIM.slack) {
    if (!isRoof(x+dx*d, y+dy*d)) { d += 2; continue; }
    const to = roofOf(x+dx*d, y+dy*d), toH = heightOf(to), rise = fromH != null && toH != null ? toH-fromH : 0, e = to && entryOf(x, y, dx, dy, to);
    if (e) {
      const short = e.d > FULL-AIM.land;
      if ((rise > .3 || short) && rise >= -1.5 && rise <= AIM.rise.catch+EPS) {
        const P = catchPlan(x, y, dx, dy, to, toH, r, .14);
        if (P) return P;
      }
      if (rise > .3 && e.d <= FULL) {
        // Stopped a few pixels off its face (measured square to it, however glancing the line).
        const range = Math.max(0, e.d-8/Math.max(.3, Math.abs(e.ax === 'x' ? dx : dy)));
        return { kind: 'wall', dx, dy, range, to, toH, entry: range, land: { x: x+dx*range, y: y+dy*range }, face: { ax: e.ax, s: e.s, face: e.face }, miss: true };
      }
      if (short) break;
    }
    while (d <= FULL+AIM.slack && isRoof(x+dx*d, y+dy*d)) d += 2;
  }
  const ex = x+dx*FULL, ey = y+dy*FULL;
  return { kind: 'free', dx, dy, range: FULL, to: roofOf(ex, ey), toH: heightOf(roofOf(ex, ey)), entry: FULL, land: { x: ex, y: ey }, miss: !isRoof(ex, ey) };
}

// Seconds in the air for a leap of `range` pixels: the full range keeps the old LEAP; a short hop is quicker.
export const leapTime = range => LEAP*(.69+.31*Math.max(60, range)/FULL);
// Her soles over the street at the top of a climb up to a roof h tiles high, for catching one (src/player.js).
export const hangOf = h => Math.max(.5, h+CLIMB.lip-CLIMB.reach);

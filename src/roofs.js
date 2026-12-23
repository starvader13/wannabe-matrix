// Roof edges and the leap between roofs (owner, 2026-12-23: "the boundaries of a building are not very well defined,
// so user can walk from a corner of a building and fall down ... make the jump much more cleaner").
// A roof is the building's tiles; its parapet runs round the edge, PARAPET pixels thick (src/city3d.js draws it 0.16
// of a unit). Up there she stops against the parapet like any wall: she goes over an edge only by leaping, by pushing
// into it on purpose, or by climbing down. A leap is aimed: it goes to a roof she can land on, in a cone about where
// she is heading, and lands well inside it. Plain numbers in and out, so all of it can be checked without a screen.
import { T, tileAt, BUILD, TOWER, buildings, PARAPET } from './world.js';
import { LEAP, CLIMB } from './traversal.js';

export { PARAPET };                // px: the parapet's inner face, in from the wall (src/world.js)
export const EDGE = 12;           // px: the nearest her centre comes to the wall (parapet + her girth)
export const OVER = .4;           // s: how long she pushes into the parapet before she goes over it
export const FULL = 540*LEAP;     // px: an unaimed leap, the old fixed range (313)
// The aimed leap. reach: the farthest landing; land: how far past the near edge of a roof she lands, at least;
// side: how far in from its other edges; cone: how far either side of her heading a roof may be (radians);
// rise: up to land she lands on it, up to catch she catches its coping and pulls up, any higher is a wall.
export const AIM = { reach: 330, land: 28, side: 22, cone: 25*Math.PI/180, rise: { land: 2.2, catch: 4.5 }, slack: 50, hands: 6 };
export const isRoof = (x, y) => tileAt(Math.floor(x/T), Math.floor(y/T)) === BUILD;
export const roofOf = (x, y) => buildings.find(b => x >= b.x && x < b.x+b.pw && y >= b.y && y < b.y+b.ph) || null;
const heightOf = b => b?.roofHeight ?? null;

// At least m pixels inside a roof on every side (roofs are rectangles, and the gaps between them are wider than 2m).
export const deep = (x, y, m) => isRoof(x, y) && isRoof(x-m, y-m) && isRoof(x+m, y-m) && isRoof(x-m, y+m) && isRoof(x+m, y+m);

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
  for (const [ax, v] of [['x', dx], ['y', dy]]) {
    if (Math.abs(v) < .2) continue;
    const w = wallAt(x, y, ax, Math.sign(v), max);
    if (!w) continue;
    w.into = Math.abs(v);
    if (b) { w.from = ax === 'x' ? b.y : b.x; w.to = ax === 'x' ? b.y+b.ph : b.x+b.pw; w.b = b; }
    out.push(w);
  }
  return out;
}
// The one she will meet first along her heading (a wall she is only running alongside comes out far off), or null.
export function edgeAhead(x, y, dx, dy, max = 48) {
  let best = null;
  for (const w of edgesAhead(x, y, dx, dy, max)) if (!best || w.d/w.into < best.d/best.into) best = w;
  return best;
}

// The point where a line from (x, y) along (ux, uy) leaves the roof it starts on, and where it next meets a roof.
function crossing(x, y, ux, uy, max) {
  let d = 0;
  while (d <= max && isRoof(x+ux*d, y+uy*d)) d += 2;
  const exit = d;
  while (d <= max && !isRoof(x+ux*d, y+uy*d)) {
    if (tileAt(Math.floor((x+ux*d)/T), Math.floor((y+uy*d)/T)) === TOWER) return null;   // the clock tower is in the way
    d += 2;
  }
  if (d > max) return null;
  // Step back to the exact face, a pixel at a time.
  let e = d; while (e > exit && isRoof(x+ux*(e-.5), y+uy*(e-.5))) e -= .5;
  return { exit, entry: e };
}
// The face she meets at distance d: which axis it lies across, which way she is going through it, and where it is.
function faceAt(x, y, ux, uy, d) {
  const ax0 = x+ux*(d-1), ay0 = y+uy*(d-1), ax1 = x+ux*(d+1), ay1 = y+uy*(d+1);
  const ax = Math.floor(ax0/T) !== Math.floor(ax1/T) && tileAt(Math.floor(ax1/T), Math.floor(ay0/T)) === BUILD ? 'x' : 'y';
  const s = Math.sign(ax === 'x' ? ux : uy) || 1, t = Math.floor((ax === 'x' ? ax1 : ay1)/T);
  return { ax, s, face: s > 0 ? t*T : (t+1)*T };
}
// How far along (ux, uy) to go to stand off a face by `off` pixels.
const toFace = (x, y, ux, uy, f, off) => ((f.face-f.s*off)-(f.ax === 'x' ? x : y))/(f.ax === 'x' ? ux : uy);

// The leap from (x, y) heading (dx, dy), from a roof fromH tiles up (null where heights are unknown: they count as
// level). auto: a leap Shift takes at the edge, which only ever goes somewhere. Returns
//   { kind, dx, dy, range, to, toH, land: {x, y}, entry, miss, face? }
// kind 'land': onto a roof; 'catch': at a roof too high to land on but not to reach, hands on its coping;
// 'wall': into a face too high to reach (it stops her, and she comes down it); 'free': nowhere in particular, the
// full range (Space only), ending wherever that is. null: no leap worth taking (auto only).
export function leapPlan(x, y, dx, dy, fromH = null, auto = false) {
  const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  const angles = [0];
  for (let a = 5; a <= 25.01; a += 5) angles.push(a*Math.PI/180, -a*Math.PI/180);
  for (const a of angles) {
    const c = Math.cos(a), s = Math.sin(a), ux = dx*c-dy*s, uy = dx*s+dy*c;
    const k = crossing(x, y, ux, uy, AIM.reach);
    if (!k) continue;
    const to = roofOf(x+ux*(k.entry+1), y+uy*(k.entry+1)), toH = heightOf(to);
    const rise = fromH != null && toH != null ? toH-fromH : 0;
    if (rise > AIM.rise.catch) continue;
    if (rise > AIM.rise.land) {
      const f = faceAt(x, y, ux, uy, k.entry), range = toFace(x, y, ux, uy, f, AIM.hands);
      return { kind: 'catch', dx: ux, dy: uy, range, to, toH, entry: range, land: { x: x+ux*range, y: y+uy*range }, face: f, miss: false };
    }
    // Land well inside it: past its near edge, and clear of its sides.
    for (let d = k.entry+AIM.land; d <= AIM.reach; d += 2) {
      const lx = x+ux*d, ly = y+uy*d;
      if (!isRoof(lx, ly)) break;
      if (deep(lx, ly, AIM.side)) return { kind: 'land', dx: ux, dy: uy, range: d, to, toH, entry: k.entry, land: { x: lx, y: ly }, miss: false };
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
    const to = roofOf(x+dx*(d+1), y+dy*(d+1)), toH = heightOf(to), rise = fromH != null && toH != null ? toH-fromH : 0;
    const short = d > FULL-AIM.land, f = faceAt(x, y, dx, dy, d);
    if ((rise > .3 || short) && rise >= -1.5 && rise <= AIM.rise.catch) {
      const range = toFace(x, y, dx, dy, f, AIM.hands);
      return { kind: 'catch', dx, dy, range, to, toH, entry: range, land: { x: x+dx*range, y: y+dy*range }, face: f, miss: false };
    }
    if (rise > .3 && d <= FULL) {
      const range = toFace(x, y, dx, dy, f, 8);
      return { kind: 'wall', dx, dy, range, to, toH, entry: range, land: { x: x+dx*range, y: y+dy*range }, face: f, miss: true };
    }
    if (short) break;
    while (d <= FULL+AIM.slack && isRoof(x+dx*d, y+dy*d)) d += 2;
  }
  const ex = x+dx*FULL, ey = y+dy*FULL;
  return { kind: 'free', dx, dy, range: FULL, to: roofOf(ex, ey), toH: heightOf(roofOf(ex, ey)), entry: FULL, land: { x: ex, y: ey }, miss: !isRoof(ex, ey) };
}

// Seconds in the air for a leap of `range` pixels: the full range keeps the old LEAP; a short hop is quicker.
export const leapTime = range => LEAP*(.69+.31*Math.max(60, range)/FULL);
// Her soles over the street at the top of a climb up to a roof h tiles high, for catching one (src/player.js).
export const hangOf = h => Math.max(.5, h+CLIMB.lip-CLIMB.reach);

// A fight in the street, as the street sees it: one answer, asked by everyone who reacts to it. The passers-by
// (src/extras.js) and the residents (src/agents.js scatterStep) run from it, duck into doorways, and come back once it
// has been quiet a while; Control reaches for bystanders round it (src/agents.js reinforce).
//
//   a fight   a Watcher (or the Warden) close to Iris and at it: swinging, aiming, gripping, or within a few metres of
//             whoever it is after; Iris knocked down; or a real blow, a shot or a crash near her in the last seconds.
//   not one   a punch or a kick at nothing (nobody hit: the street does not care), bullet time alone, a Watcher out
//             searching streets away.
import { G } from './state.js';
import { MIND, events } from './mind/senses.js';
import { T, W, H, tileAt, roomAt, PAVE, PLAZA, GRASS, ROAD } from './world.js';

// R: how far round a fight the street empties (a shot carries further). BLOW: seconds a landed blow keeps it a fight.
// CALM: seconds of quiet before the street comes back.
export const PANIC = { doorClear: 320, R: 540, shotR: 760, BLOW: 4, CALM: 6, engaged: 300, near: 760 };
const Z = { seq: 0, blow: null, lastT: -99 };
const outsider = e => !!e && !e.extra && e.kind !== 'resident';
// For tests and a new game: forget the last fight.
export function resetPanic() { Z.seq = MIND.seq; Z.blow = null; Z.lastT = -99; }

// Where the fight near Iris is ({ x, y, r, shot }), or null.
export function fightZone() {
  // The blows on the bus since last asked: one that involves Iris, a Watcher or the Warden, a shot, a crash.
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.seq <= Z.seq) break;
    if ((ev.kind === 'fight' && (outsider(ev.who) || outsider(ev.on))) || ev.kind === 'shot' || ev.kind === 'crash') {
      if (!Z.blow || ev.t >= Z.blow.t) Z.blow = { x: ev.x, y: ev.y, t: ev.t, shot: ev.kind === 'shot' };
    }
  }
  Z.seq = MIND.seq;
  const p = G.player;
  if (!p || G.realm !== 'sim' || p.away || G.control !== 'wren') return null;
  let z = null, bd = Infinity;
  for (const u of G.ushers.concat(G.registrar ? [G.registrar] : [])) {
    if (!u || !u.alive || u.leaving || u.away || u.beaten || u.dying) continue;
    const du = Math.hypot(u.x - p.x, u.y - p.y);
    if (du > PANIC.near || du >= bd) continue;
    const o = u.target, close = o && o.alive !== false && Number.isFinite(o.x) && Math.hypot(o.x - u.x, o.y - u.y) < PANIC.engaged;
    if (!(close || (u.atk && u.atk.phase !== 'idle') || u.aimT > 0 || u.grabbing)) continue;
    bd = du;
    z = close ? { x: (u.x + o.x) / 2, y: (u.y + o.y) / 2, r: PANIC.R, shot: false } : { x: u.x, y: u.y, r: PANIC.R, shot: false };
  }
  if (!z && p.ko > 0) z = { x: p.x, y: p.y, r: PANIC.R, shot: false };
  const b = Z.blow;
  if (b && MIND.now - b.t < PANIC.BLOW && Math.hypot(b.x - p.x, b.y - p.y) < 900) {
    if (!z) z = { x: b.x, y: b.y, r: b.shot ? PANIC.shotR : PANIC.R, shot: b.shot };
    else if (b.shot) { z.r = PANIC.shotR; z.shot = true; }
  }
  if (z) Z.lastT = G.wt;
  return z;
}
// World seconds since the street last saw a fight.
export const sinceFight = () => G.wt - Z.lastT;

// Where to hurry off to, away from trouble: somewhere to walk to on this side of the map's edge (straight away from it
// at the edge of town is off the map: no route there, and they would stand in the edge road, in shot, for ever). As
// far off as there is, turning aside if need be (along the edge), and well back from the kerb; failing all, where they
// stand.
export function awayFrom(e, bad) {
  const a = Math.atan2(e.y - bad.y, e.x - bad.x), from = Math.hypot(e.x - bad.x, e.y - bad.y);
  for (const d of [600, 450, 320, 200]) for (const turn of [0, .5, -.5, 1, -1, 1.5, -1.5, 2, -2]) {
    const x = e.x + Math.cos(a + turn) * d, y = e.y + Math.sin(a + turn) * d, tx = Math.floor(x / T), ty = Math.floor(y / T), t = tileAt(tx, ty);
    if (Math.hypot(x - bad.x, y - bad.y) < from + 100) continue;                    // (always well away from it)
    const clear = [[-12, 0], [12, 0], [0, -12], [0, 12]].every(([ox, oy]) => tileAt(Math.floor((x + ox) / T), Math.floor((y + oy) / T)) !== ROAD);
    if (tx >= 2 && ty >= 2 && tx < W - 2 && ty < H - 2 && (t === PAVE || t === PLAZA || t === GRASS) && clear && roomAt(x, y, 9)) return { x, y };
  }
  // Nowhere well away (hemmed in at the edge of town): anywhere round them no nearer to it, closest first.
  for (const d of [120, 200, 320]) for (let k = 0; k < 16; k++) {
    const x = e.x + Math.cos(k * Math.PI / 8) * d, y = e.y + Math.sin(k * Math.PI / 8) * d, tx = Math.floor(x / T), ty = Math.floor(y / T), t = tileAt(tx, ty);
    if (Math.hypot(x - bad.x, y - bad.y) >= from && tx >= 1 && ty >= 1 && tx < W - 1 && ty < H - 1 && (t === PAVE || t === PLAZA || t === GRASS) && roomAt(x, y, 9)) return { x, y };
  }
  return { x: e.x, y: e.y };
}
// A doorway to duck into: the nearest door within reach that is not towards the fight, or null.
export function doorAway(e, bad, doors, reach = 240) {
  const from = Math.hypot(e.x - bad.x, e.y - bad.y);
  let best = null, bd = reach;
  for (const d of doors) {
    if (!d) continue;
    const k = Math.hypot(d.x - e.x, d.y - e.y), z = Math.hypot(d.x - bad.x, d.y - bad.y);
    // (Well clear of it and further than they stand now: three cowered in a workshop doorway right beside a fight.)
    if (k < bd && z > Math.max(PANIC.doorClear, from + 40) && tileAt(Math.floor(d.x / T), Math.floor(d.y / T)) !== ROAD) { bd = k; best = d; }
  }
  return best;
}

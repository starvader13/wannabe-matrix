// How a Shade hunts Iris once the hunt is on (stage 4 on). It chases what it can see; what it cannot see, it goes
// to where it was told she was. Shades share every sighting over Lethe, and so does anyone Lethe plays.
// Out of sight long enough, with nobody reporting her, and the Shade loses her and goes.
// In a fight nothing changes: a Shade that has seen her in the last moment closes in exactly as it always has.
import { G, feed } from '../state.js';
import { MIND, sees } from './senses.js';
import { known, tell } from './tally.js';
import { T, walkable } from '../world.js';
import { Nm } from '../names.js';

export const FRESH = 1.6;        // seconds a sighting keeps a Shade on her heels
export const LOSE = 9;           // seconds of fruitless searching before it gives up
export const STALE = 30;         // news older than this does not move a Shade
const STALL = 1.5;               // seconds of walking without getting closer: the way there is shut, so search from here
const SIGHT = 360;               // Shades look further than residents
let nGuard = 0;

// Story pressure (a wave, Argus's owed Shades, the lesson, anything a script sends) is relentless: it never loses her.
export function hunts(u, o) {
  return o === G.player && G.stage >= 4 && !u.wave && !u.relentless && !u.leaving && u.kind === 'usher';
}

// A point a Shade can actually stand on: a roof or the middle of a building becomes the street at its foot.
export function ground(x, y) {
  const tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (walkable(tx, ty)) return { x, y };
  let best = null, bd = Infinity;
  for (let r = 1; r <= 8 && !best; r++) for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) {
    if (Math.max(Math.abs(ox), Math.abs(oy)) !== r || !walkable(tx + ox, ty + oy)) continue;
    const cx = (tx + ox + 0.5) * T, cy = (ty + oy + 0.5) * T, d = Math.hypot(cx - x, cy - y);
    if (d < bd) { bd = d; best = { x: cx, y: cy }; }
  }
  return best || { x, y };
}

// Where a Shade starts out believing she is: where Lethe sent it.
export function brief(u, at) {
  const g = ground(at.x, at.y);
  u.hunt = { seenT: -99, kx: g.x, ky: g.y, kt: at.t ?? MIND.now, lostT: 0, clock: 0, next: 0, mode: 'go', n: nGuard++, spot: null, spotT: 0, best: Infinity, stallT: 0 };
  return u.hunt;
}

// What a Shade is after this frame: the target itself (seen recently), a point to walk to, or null (lost her).
export function hunt(u, o, dt) {
  const h = u.hunt || brief(u, { x: o.x, y: o.y });
  h.clock += dt;
  if (h.clock >= h.next) {
    h.next = h.clock + 0.2;
    const d = Math.hypot(o.x - u.x, o.y - u.y);
    if ((!o.away || o.present) && (d < 72 || sees(u, o, SIGHT))) {
      h.seenT = MIND.now; h.lostT = 0; h.mode = 'chase';
      h.kx = o.x; h.ky = o.y; h.kt = MIND.now;
      tell('player', o.x, o.y, MIND.now, u.id, true);                 // every other Shade hears it at once
    } else {
      const k = known('player', STALE);
      if (k && k.t > h.kt + 0.01) { const g = ground(k.x, k.y); h.kx = g.x; h.ky = g.y; h.kt = k.t; h.mode = 'go'; h.lostT = 0; h.spot = null; h.best = Infinity; h.stallT = 0; }
    }
  }
  if (MIND.now - h.seenT < FRESH) return o;
  if (h.mode === 'chase') { h.mode = 'go'; h.best = Infinity; h.stallT = 0; }        // just lost sight: go to where she was last
  if (h.mode === 'go') {
    // Arrived, or the way is blocked (no path, a wall, a car it cannot get round): either way, start searching here.
    const d = Math.hypot(h.kx - u.x, h.ky - u.y);
    if (d < h.best - 4) { h.best = d; h.stallT = 0; } else h.stallT += dt;
    if (d > 34 && h.stallT < STALL) return { x: h.kx, y: h.ky };
    h.mode = 'search'; h.spot = null;
    if (!u.saidSearch) { u.saidSearch = true; G.floaters.push({ x: u.x, y: u.y, up: 30, owner: u, text: 'SEARCHING', t: 0, life: 1.1 }); }
  }
  // Searching: sweep a few spots round the last place she was known to be, each Shade from its own side.
  // While Max is being played she is only hidden, not gone: they keep looking until she is back (src/switching.js).
  if (!(o.away && !o.present && G.control === 'tick')) h.lostT += dt;
  if (h.lostT > LOSE) return null;
  h.spotT -= dt;
  if (!h.spot || h.spotT <= 0 || Math.hypot(h.spot.x - u.x, h.spot.y - u.y) < 20) {
    const ang = h.n * 2.4 + h.lostT * 1.3, r = 70 + 50 * ((h.n + Math.floor(h.lostT)) % 3);
    h.spot = { x: h.kx + Math.cos(ang) * r, y: h.ky + Math.sin(ang) * r }; h.spotT = 2.2;
  }
  return h.spot;
}

export function lost(u) {
  u.leaving = true;
  if (!G.lostSaid || G.t - G.lostSaid > 6) { G.lostSaid = G.t; feed(`The ${Nm.watcher} lost you. ${Nm.control} only knows where you were.`, 'good'); }
}

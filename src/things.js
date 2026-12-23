// The street as something to fight with. Cars, bins, benches, posts and shelters: slide over them, put a Shade into them,
// keep one between you and a bolt. Whatever breaks, Lethe quietly puts back. Nobody has ever noticed.
// Positions are in pixels, like everything else in the simulation. Only the 3D view has these things.
import { G, think, emit } from './state.js';
import { T, walkPx, roomAt, openAt, girth, bumps, clearSpot } from './world.js';
import { vaultDistance } from './traversal.js';
import { cars } from './traffic.js';
import { sfx } from './audio.js';
import { knockedDown } from './reactions.js';

export const things = [];
//            slide over it  stops a bolt  how tall   what comes off it
const KIND = {
  bench:         { vault: true,  h: 0.36, bits: 'wood' },
  planter:       { vault: true,  h: 0.42, bits: 'leaf' },
  hydrant:       { vault: true,  h: 0.5,  bits: 'water' },
  bin:           { vault: true,  h: 0.64, bits: 'paper' },
  bus_stop:      { cover: true,  h: 1.6,  bits: 'glass' },
  parking_meter: { h: 1, bits: 'coin' }, street_sign: { h: 1.6, bits: 'metal' }, traffic_light: { h: 2.2, bits: 'metal' }, lamp: { h: 2, bits: 'metal' },
};
const CAR = { vault: true, cover: true, h: 0.62, bits: 'glass' };
export const traits = t => t.len ? CAR : KIND[t.kind];
const MEND = 14;                                    // seconds a broken thing stays broken

// solids: the circles that make it solid underfoot, so a bin that has been sent flying stops being in the way.
export function addThing(kind, x, y, hx, hy, rot, solids = []) {
  const t = { kind, x, y, x0: x, y0: y, hx, hy, rot, solids, hurt: 0, hurtT: -99, lean: 0, leanTo: 0, dir: 0, fly: null, jet: 0 };
  things.push(t); return t;
}
const halfX = t => t.len ? (t.dx ? t.len : t.wid) / 2 : t.hx, halfY = t => t.len ? (t.dx ? t.wid : t.len) / 2 : t.hy;
const gone = t => t.kind === 'bin' && t.hurt > 0;                   // knocked away from where it stood

function* all() { if (!G.is3d) return; yield* cars; for (const t of things) if (!gone(t)) yield t; }

export function thingAt(x, y, r, want) {
  for (const t of all()) if ((!want || traits(t)[want]) && Math.abs(x - t.x) < halfX(t) + r && Math.abs(y - t.y) < halfY(t) + r) return t;
  return null;
}

// Is there something solid enough to stop a bolt between these two?
export function covered(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const t of all()) {
    if (!traits(t).cover || t.kind === 'bus_stop' && t.hurt > 0) continue;
    let lo = 0, hi = 1;                                               // the line against the box, one axis at a time
    for (const [o, d, h] of [[a.x - t.x, dx, halfX(t)], [a.y - t.y, dy, halfY(t)]]) {
      if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) hi = -1; continue; }
      const p = (-h - o) / d, q = (h - o) / d; lo = Math.max(lo, Math.min(p, q)); hi = Math.min(hi, Math.max(p, q));
    }
    if (lo < hi) return t;
  }
  return null;
}

/* ---------- over the top ---------- */

// Intersect the travel line with each expanded footprint once. Sampling
// every three pixels used to scan the whole street again at each sample.
export function vaultAhead(e, dx, dy, reach) {
  if (!G.is3d || e.roof) return null;
  const r = (e.r || 10) * .6;
  let best = null;
  for (const t of all()) {
    const x = t.x - e.x, y = t.y - e.y, w = halfX(t), h = halfY(t);
    if (Math.abs(x) > reach + w + r || Math.abs(y) > reach + h + r || !traits(t).vault) continue;
    if (x*dx + y*dy < (Math.abs(dx)*w + Math.abs(dy)*h)*.8) continue;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax < 1e-6 && Math.abs(x) >= w+r || ay < 1e-6 && Math.abs(y) >= h+r) continue;
    const enter = Math.max(0, ax < 1e-6 ? 0 : x/dx - (w+r)/ax, ay < 1e-6 ? 0 : y/dy - (h+r)/ay);
    const leave = Math.min(ax < 1e-6 ? Infinity : x/dx + (w+r)/ax, ay < 1e-6 ? Infinity : y/dy + (h+r)/ay);
    if (enter >= reach || enter >= leave) continue;
    best = t; reach = enter;
  }
  return best;
}

// Check the whole corridor, not just a patch of pavement on the other
// side of a corner. Only the object being vaulted may occupy this line.
function clearLane(e, t, dx, dy, out, r) {
  for (let d = out; d > 0; d -= 4)
    if (!roomAt(e.x + dx*d, e.y + dy*d, r)) return false;
  // Someone who bumps into the street's furniture lands where they fit among it, not inside a kerb planter.
  if (bumps(e) && !openAt(e.x + dx*out, e.y + dy*out, girth(e))) return false;
  for (const o of all()) {
    if (o === t || (o.x-e.x)*dx + (o.y-e.y)*dy <= 0) continue;
    const x = o.x-e.x, y = o.y-e.y, w = halfX(o)+r, h = halfY(o)+r;
    if (Math.abs(x) > out+w || Math.abs(y) > out+h) continue;
    // Separating axes of a segment and a box.
    if (Math.abs(x*dy-y*dx) > Math.abs(dy)*w+Math.abs(dx)*h) continue;
    if (Math.abs(x-dx*out/2) <= w+Math.abs(dx)*out/2 &&
        Math.abs(y-dy*out/2) <= h+Math.abs(dy)*out/2) return false;
  }
  return true;
}

// Plan from the actual takeoff point. Never bend the jump around a wall.
export function vaultFrom(e, dx, dy, reach = 30) {
  const t = vaultAhead(e, dx, dy, reach);
  if (!t || t.len && t.v > 3.5*T || thingAt(e.x,e.y,0)) return null;
  const r = e.r || 10;
  const edge = (x, d, w, extra) => Math.abs(d) < 1e-6 ? Infinity : x/d + (w+extra)/Math.abs(d);
  const bd = Math.max(0, -edge(e.x-t.x,dx,halfX(t),r*.6), -edge(e.y-t.y,dy,halfY(t),r*.6));
  // Land far enough beyond the far edge for the trailing heel to clear.
  const crossing = Math.min(edge(t.x-e.x,dx,halfX(t),r+4), edge(t.y-e.y,dy,halfY(t),r+4));
  const out = crossing + (e.kind !== 'player' ? 0 : t.len ? 12 : 6);
  if (crossing > 112 || !clearLane(e,t,dx,dy,out,r*.66)) return null;
  const x = e.x + dx*out, y = e.y + dy*out;
  // Over the bonnet or the boot is lower than over the roof.
  const along = t.len ? Math.abs((e.x + dx * (bd + crossing) / 2 - t.x) * t.dx + (e.y + dy * (bd + crossing) / 2 - t.y) * t.dy) / t.len : 0;
  const h = t.len ? (along > 0.27 ? 0.6 : t.kind === 'car_van' ? 1.3 : 0.93) : traits(t).h;
  // Iris clears the top of the mesh. Only a sedan has a low boot.
  // Keep the older seat height for slide duration and the Shades.
  let height = t.kind === 'bench' ? .625 : t.kind === 'planter' ? .57 : h;
  if (t.len) {
    const nose = ((e.x+dx*crossing/2-t.x)*t.dx+(e.y+dy*crossing/2-t.y)*t.dy)/t.len;
    const van = t.kind === 'car_van', hatch = t.kind === 'car_hatch';
    height = van ? (nose > .37 ? .86 : 1.30) :
      nose > .29 ? .65 : (!hatch && nose < -.37) ? .76 : hatch ? .98 : .96;
  }
  // Match the incoming pace when there is a run-up. From a standstill
  // the push starts vertically, and the catch is a shorter step.
  const total = .3 + crossing / 560 + h * .06;
  const pace = Math.min(e.speed || 140, Math.hypot(e.vx || 0, e.vy || 0));
  const entry = Math.min(1, pace * total / out) * Math.min(1, bd / 18);
  const exit = Math.min(1.25, Math.max(55,pace) * total / out);
  // Kept relative to the thing, so a car that is still rolling carries her along with it.
  return { on: t, ax: e.x - t.x, ay: e.y - t.y, bx: x - t.x, by: y - t.y, dx, dy, h, height, approach: bd, t: 0, total, entry, exit, pace, touched: false };
}

// Move someone along their slide. True when they are down on the other side.
export function slide(e, dt) {
  const v = e.vault;
  v.t += dt;
  const u = Math.min(1, v.t / v.total);
  // Gather on the near side, drive through the middle, then match the
  // outgoing stride. A Shade still uses the original slide.
  const travel = e.kind === 'player' ? vaultDistance(v,u) : u;
  e.x = v.on.x + v.ax + (v.bx - v.ax) * travel; e.y = v.on.y + v.ay + (v.by - v.ay) * travel;
  e.facing = Math.atan2(v.dy, v.dx); e.moving = true;
  if (!v.touched && (e.kind === 'player' ? v.on.len && u > .43 : u > .32)) {                                       // the hand comes down, and the car feels it
    v.touched = true; sfx(v.on.len ? 'bonnet' : 'land', e);
    if (v.on.len) v.on.rock = (v.on.rock || 0) + 0.5 * Math.sign((e.x - v.on.x) * v.on.dy - (e.y - v.on.y) * v.on.dx || 1);
    G.fx.push({ type: 'dust', x: e.x, y: e.y, vx: v.dx * 40, vy: v.dy * 40, t: 0, life: 0.4, owner: e });
  }
  if (u < 1) return false;
  e.vault = null;
  // The landing moves with a car still rolling: down on the far side, out of anything it carried them into.
  if (bumps(e) && !openAt(e.x, e.y, girth(e))) { const q = clearSpot(e.x, e.y, girth(e)); if (q) { e.x = q.x; e.y = q.y; } }
  return true;
}

/* ---------- breaking things ---------- */

// Chips for the 3D view to throw about. They live on the world's clock, so they hang in the air in bullet time.
export const bits = [];
function shed(kind, x, y, h, dx, dy, n, power) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = (0.6 + Math.random() * 2.6) * power;
    bits.push({ kind, x: x / T, z: y / T, y: h * (0.6 + Math.random() * 0.5), vx: dx * power * (1 + Math.random() * 2.4) + Math.cos(a) * s, vz: dy * power * (1 + Math.random() * 2.4) + Math.sin(a) * s, vy: 0.8 + Math.random() * 2.8 * power,
      s: 0.5 + Math.random(), r: Math.random() * 6.283, w: (Math.random() - 0.5) * 22, age: 0, life: 1.6 + Math.random() * 2.4 });
  }
  if (bits.length > 650) bits.splice(0, bits.length - 650);
}

// Something hit it at (x, y), going (dx, dy). power: 0.2 a bolt, 1 a body thrown into it.
export function strikeThing(t, x, y, dx, dy, power) {
  const K = traits(t), fresh = !(t.hurt > 0), hx = halfX(t), hy = halfY(t);
  t.hurtT = G.wt; t.mending = false;
  const px = t.x + Math.max(-hx, Math.min(hx, x - t.x)), py = t.y + Math.max(-hy, Math.min(hy, y - t.y));
  if (t.len) {
    // where on the car, in its own frame: side (to its left), along (towards its nose)
    const ox = px - t.x, oy = py - t.y, along = ox * t.dx + oy * t.dy, side = ox * t.dy - oy * t.dx;
    t.hurt = Math.min(1, (t.hurt || 0) + power);
    (t.dents ||= []).push({ side: side / T, along: along / T, h: power > 0.5 ? 0.46 : 0.6, ns: dx * t.dy - dy * t.dx, na: dx * t.dx + dy * t.dy, amt: power > 0.5 ? 0.13 * power : 0.03 });
    if (t.dents.length > 3) t.dents.shift();
    t.rock = (t.rock || 0) + (dx * t.dy - dy * t.dx) * power * 2.2; t.dip = (t.dip || 0) + (dx * t.dx + dy * t.dy) * power;
    const cabin = Math.abs(along) < t.len * 0.3;
    if (power > 0.5) { if (!(t.alarm > 0)) emit('noise', 'alarm', t.x, t.y); t.alarm = 5; sfx('crunch', t); shed('glass', px, py, 0.7, -dx * 0.4, -dy * 0.4, cabin ? 26 : 12, 1); shed('metal', px, py, 0.4, -dx * 0.3, -dy * 0.3, 7, 0.8); }
    else { sfx('clink', t); shed(cabin ? 'glass' : 'metal', px, py, 0.6, -dx * 0.5, -dy * 0.5, 5, 0.6); }
    return;
  }
  if (power <= 0.5 && K.bits !== 'glass') { sfx('clink', t); shed(K.bits === 'water' ? 'metal' : K.bits, px, py, K.h * 0.7, -dx * 0.4, -dy * 0.4, 3, 0.5); return; }
  t.hurt = 1; t.dir = Math.atan2(dy, dx);
  t.leanTo = { bin: 1.5, parking_meter: 0.5, street_sign: 0.42, traffic_light: 0.1, lamp: 0.12, hydrant: 0.35, bench: 0.1, planter: 0.05, bus_stop: 0 }[t.kind] || 0;
  if (t.kind === 'bin' && !t.fly) { t.fly = { vx: dx * 170 * power, vy: dy * 170 * power, hot: false }; for (const s of t.solids) s.off = true; }
  if (!fresh) return;
  shed(K.bits, px, py, K.h * 0.8, dx * 0.5, dy * 0.5, K.bits === 'glass' ? 60 : 14, 1);
  sfx(K.bits === 'glass' ? 'glass' : K.bits === 'wood' || K.bits === 'leaf' ? 'heavy' : 'crunch', t);
  if (t.kind === 'hydrant') {
    // The main bursts. Shades standing over it are thrown clear; Iris, who saw it coming, is not.
    t.jet = 9; sfx('spray', t);
    for (const g of G.ushers) { const ox = g.x - t.x, oy = g.y - t.y, d = Math.hypot(ox, oy) || 1; if (d < 62 && g.alive && !g.dying) { g.kx += ox / d * 260; g.ky += oy / d * 260; g.stun = Math.max(g.stun, 0.7); g.atk.phase = 'idle'; g.aimT = 0; } }
  }
}

// A bin within reach that could be kicked at someone, and which way to kick it.
const binTarget = g => g.alive && !g.dying && !g.leaving && !g.roof && !(g.spawnT > 0) && !knockedDown(g);
export function kickable(p) {
  if (!G.is3d || p.roof) return null;
  for (const t of things) {
    if (t.kind !== 'bin' || t.hurt > 0) continue;
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy); if (d > 42) continue;
    let best = null, bd = 300;
    for (const g of G.ushers) {
      if (!binTarget(g)) continue;
      const gx = g.x - t.x, gy = g.y - t.y, gd = Math.hypot(gx, gy);
      if (gd > 45 && gd < bd && (gx * dx + gy * dy) / (gd * d || 1) > 0.35) { bd = gd; best = Math.atan2(gy, gx); }
    }
    if (best !== null) return { t, aim: best };
  }
  return null;
}
export function kickBin(t, aim) {
  strikeThing(t, t.x, t.y, Math.cos(aim), Math.sin(aim), 1);
  t.fly = { vx: Math.cos(aim) * 560, vy: Math.sin(aim) * 560, hot: true };
}

/* ---------- every frame, on the world's clock ---------- */

export function updateThings(dt, onBin) {
  for (const c of cars) if (c.alarm > 0) c.alarm -= dt;
  for (const b of bits) {
    b.age += dt; if (b.y <= 0.02 && b.vy <= 0) continue;
    b.vy -= 9.8 * 0.65 * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.r += b.w * dt;
    if (b.y < 0.02) { b.y = 0.02; if (b.kind === 'water' || Math.abs(b.vy) < 0.7) { b.vy = b.vx = b.vz = b.w = 0; if (b.kind === 'water') b.life = 0; } else { b.vy *= -0.32; b.vx *= 0.5; b.vz *= 0.5; b.w *= 0.5; } }
  }
  for (let i = bits.length - 1; i >= 0; i--) if (bits[i].age > bits[i].life) bits.splice(i, 1);
  const p = G.player;
  for (const t of things) {
    if (t.hurt <= 0) continue;
    if (t.jet > 0) {
      t.jet -= dt; t.drip = (t.drip || 0) + dt * 230;
      for (; t.drip > 1; t.drip--) { const a = Math.random() * 6.283, s = Math.random() ** 2 * 1.1; bits.push({ kind: 'water', x: t.x / T, z: t.y / T, y: 0.4 + Math.random() * 0.2, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: 4 + Math.random() * 1.8, s: 0.6 + Math.random(), r: 0, w: 0, age: 0, life: 2 }); }
    }
    if (t.fly) {
      const f = t.fly, nx = t.x + f.vx * dt, ny = t.y + f.vy * dt, sp = Math.hypot(f.vx, f.vy);
      if (walkPx(nx, ny)) { t.x = nx; t.y = ny; } else { f.vx *= -0.3; f.vy *= -0.3; f.hot = false; sfx('clink', t); }
      if (f.hot && sp > 150) for (const g of G.ushers) if (binTarget(g) && Math.hypot(g.x - t.x, g.y - t.y) < g.r + 12) { onBin(g, f.vx / sp, f.vy / sp); f.hot = false; f.vx *= -0.2; f.vy *= -0.2; break; }
      const k = Math.exp(-2.6 * dt); f.vx *= k; f.vy *= k; t.roll = (t.roll || 0) + sp * dt / (0.2 * T);
      if (sp < 8) t.fly = null;
    }
    t.lean += (t.leanTo - t.lean) * (1 - Math.exp(-14 * dt));
    // Put back as it was, when no one is leaning on it. It takes less than a second, and it makes one small sound.
    if (G.wt - t.hurtT > MEND && !(Math.hypot(p.x - t.x0, p.y - t.y0) < 34)) {
      if (!t.mending) {
        t.mending = true; t.from = { x: t.x, y: t.y, lean: t.lean, roll: t.roll || 0 }; t.jet = 0; t.fly = null; t.mend = 0;
        // Only if she is here to see it: from the Hall the street mends in silence.
        if (G.realm === 'sim' && Math.hypot(p.x - t.x, p.y - t.y) < 300) { sfx('tick'); G.fx.push({ type: 'ring', x: t.x0, y: t.y0, r: 6, t: 0, life: 0.5, color: '#2aa7c9' }); if (!G.sawMend) { G.sawMend = true; think('It put itself back. Like it was never touched. How many times has this street been mended?', 7); } }
      }
      t.mend = Math.min(1, t.mend + dt * 1.6);
      const k = 1 - t.mend * t.mend * (3 - 2 * t.mend);
      t.x = t.x0 + (t.from.x - t.x0) * k; t.y = t.y0 + (t.from.y - t.y0) * k; t.lean = t.from.lean * k; t.roll = t.from.roll * k;
      if (t.mend >= 1) { t.hurt = t.lean = t.leanTo = t.roll = 0; t.x = t.x0; t.y = t.y0; t.mending = false; for (const s of t.solids) s.off = false; }
    }
  }
  for (const c of cars) if (c.hurt > 0 && G.wt - c.hurtT > MEND * 1.5) { c.hurt = Math.max(0, c.hurt - dt * 1.2); if (!c.hurt) c.dents = []; }
}

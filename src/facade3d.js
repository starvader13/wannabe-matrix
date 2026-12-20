// The walls of Evergreen, built and not painted: openings cut through them, glass set back in the reveal with a room behind
// it, doors a person fits through, mouldings that catch the low sun. Each building is a handful of merged meshes that share
// materials with every other building.
import * as THREE from 'three';
import { surface } from './pbr.js';
import { mulberry } from './util.js';

const rgb = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/* ---------- geometry ---------- */

// One heap of triangles for one material.
class Heap {
  constructor(extra) { this.p = []; this.n = []; this.uv = []; this.c = []; this.r = []; this.extra = extra; this.a = []; this.b = []; }
  quad(P, n, uv, c, rise, a, b) {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(...P[i]); this.n.push(...n); this.uv.push(uv[i][0], uv[i][1]); this.c.push(...c);
      if (rise) this.r.push(rise[i][0], rise[i][1]);
      if (a) { this.a.push(...a); this.b.push(b[i][0], b[i][1], b[i][2], b[i][3]); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (k, v, n) => v.length && g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.uv, 2); f('color', this.c, 3); f('rise', this.r, 2);
    f('room', this.a, 4); f('spot', this.b, 4);
    return g;
  }
}

// A wall seen from outside: u runs to the right, v up, d out of the wall. Everything on a building is placed this way.
class Wall {
  constructor(heaps, width, half, nx, nz, seed, top) { Object.assign(this, { heaps, width, half, nx, nz, seed, top }); this.holes = []; }
  at(u, v, d) { const s = u - this.width / 2, o = this.half + d; return [this.nz * s + this.nx * o, v, -this.nx * s + this.nz * o]; }
  dir(u, v, d) { return [this.nz * u + this.nx * d, v, -this.nx * u + this.nz * d]; }
  // A box standing on (or sunk into) the wall. Its back is never seen, so it is not made.
  box(mat, u0, u1, v0, v1, d0, d1, c, { ends = true } = {}) {
    const H = this.heaps[mat], A = (u, v, d) => this.at(u, v, d), o = this.seed, rise = this.rise(v0, v1);
    H.quad([A(u0, v0, d1), A(u1, v0, d1), A(u1, v1, d1), A(u0, v1, d1)], this.dir(0, 0, 1), [[u0 + o, v0], [u1 + o, v0], [u1 + o, v1], [u0 + o, v1]], c, rise);
    H.quad([A(u0, v1, d1), A(u1, v1, d1), A(u1, v1, d0), A(u0, v1, d0)], [0, 1, 0], [[u0 + o, d1], [u1 + o, d1], [u1 + o, d0], [u0 + o, d0]], c, this.rise(v1, v1));
    H.quad([A(u0, v0, d0), A(u1, v0, d0), A(u1, v0, d1), A(u0, v0, d1)], [0, -1, 0], [[u0 + o, d0], [u1 + o, d0], [u1 + o, d1], [u0 + o, d1]], tone(c, 0.8), this.rise(v0, v0));
    if (!ends) return;
    H.quad([A(u0, v0, d0), A(u0, v0, d1), A(u0, v1, d1), A(u0, v1, d0)], this.dir(-1, 0, 0), [[d0, v0], [d1, v0], [d1, v1], [d0, v1]], c, rise);
    H.quad([A(u1, v0, d1), A(u1, v0, d0), A(u1, v1, d0), A(u1, v1, d1)], this.dir(1, 0, 0), [[d1, v0], [d0, v0], [d0, v1], [d1, v1]], c, rise);
  }
  rise(v0, v1) { return [[v0, this.top - v0], [v0, this.top - v0], [v1, this.top - v1], [v1, this.top - v1]]; }
  face(mat, u0, u1, v0, v1, d, c) {
    const A = (u, v) => this.at(u, v, d), o = this.seed;
    this.heaps[mat].quad([A(u0, v0), A(u1, v0), A(u1, v1), A(u0, v1)], this.dir(0, 0, 1), [[u0 + o, v0], [u1 + o, v0], [u1 + o, v1], [u0 + o, v1]], c, this.rise(v0, v1));
  }
  // Cut an opening. The wall itself is laid at the end, around all of them.
  hole(u0, u1, v0, v1, deep, mat, c) {
    this.holes.push([u0, u1, v0, v1]);
    const H = this.heaps[mat], A = (u, v, d) => this.at(u, v, d), k = tone(c, 0.86), r = this.rise(v0, v1);
    H.quad([A(u0, v0, 0), A(u0, v0, -deep), A(u0, v1, -deep), A(u0, v1, 0)], this.dir(1, 0, 0), [[0, v0], [deep, v0], [deep, v1], [0, v1]], k, r);
    H.quad([A(u1, v0, -deep), A(u1, v0, 0), A(u1, v1, 0), A(u1, v1, -deep)], this.dir(-1, 0, 0), [[deep, v0], [0, v0], [0, v1], [deep, v1]], k, r);
    H.quad([A(u0, v1, -deep), A(u1, v1, -deep), A(u1, v1, 0), A(u0, v1, 0)], [0, -1, 0], [[u0, deep], [u1, deep], [u1, 0], [u0, 0]], tone(c, 0.7), this.rise(v1, v1));
    H.quad([A(u0, v0, 0), A(u1, v0, 0), A(u1, v0, -deep), A(u0, v0, -deep)], [0, 1, 0], [[u0, 0], [u1, 0], [u1, deep], [u0, deep]], k, this.rise(v0, v0));
  }
  // Lay the wall between v0 and v1 in as few pieces as the openings allow.
  lay(mat, v0, v1, c, u0 = 0, u1 = this.width) {
    const hs = this.holes.filter(h => h[3] > v0 && h[2] < v1), cut = (a, b, i) => [...new Set([a, b, ...hs.flatMap(h => [h[i], h[i + 1]])].filter(x => x >= a && x <= b))].sort((x, y) => x - y);
    const vs = cut(v0, v1, 2), us = cut(u0, u1, 0);
    for (let j = 0; j + 1 < vs.length; j++) {
      let from = null;
      for (let i = 0; i + 1 <= us.length; i++) {
        const open = i + 1 < us.length && !hs.some(h => us[i] >= h[0] - 1e-6 && us[i + 1] <= h[1] + 1e-6 && vs[j] >= h[2] - 1e-6 && vs[j + 1] <= h[3] + 1e-6);
        if (open && from === null) from = us[i];
        if (!open && from !== null) { this.face(mat, from, us[i], vs[j], vs[j + 1], 0, c); from = null; }
      }
    }
  }
  // Glass, and the room the shader draws behind it. `kind`: 0 a home, 1 a shop, 2 an office, 3 the arcade, 4 a workshop.
  glass(u0, u1, v0, v1, d, rng, kind, { lit = 0.22, room = null, curtain = 0 } = {}) {
    const [ru0, ru1, rv0, rv1] = room || [u0 - 0.35, u1 + 0.35, v0 - 0.5, v1 + 0.28];
    const w = ru1 - ru0, h = rv1 - rv0, on = rng() < lit ? 1 : 0, seed = Math.floor(rng() * 97);
    const A = (u, v) => this.at(u, v, d), s = (u, v) => [u - ru0, v - rv0, (u - u0) / (u1 - u0), (v - v0) / (v1 - v0)];
    this.heaps.glass.quad([A(u0, v0), A(u1, v0), A(u1, v1), A(u0, v1)], this.dir(0, 0, 1), [[0, 0], [1, 0], [1, 1], [0, 1]], [kind, on, curtain], null, [w, h, seed, u1 - u0],
      [s(u0, v0), s(u1, v0), s(u1, v1), s(u0, v1)]);
  }
  // Rain runs off both ends of a sill, and off ledges, and leaves its mark.
  stain(u0, u1, v0, v1, k) {
    const A = (u, v) => this.at(u, v, 0.006);
    this.heaps.stain.quad([A(u0, v0), A(u1, v0), A(u1, v1), A(u0, v1)], this.dir(0, 0, 1), [[0, 0], [1, 0], [1, 1], [0, 1]], [k, k, k]);
  }
}

/* ---------- parts ---------- */

const FRAME = 0.045;
// A window: the opening, its reveal, frame, bars, glass, sill and head.
function windowAt(W, u, v, w, h, o) {
  const { rng, kind = 0, frame, bars = [1, 1], deep = 0.13, wall = 'plaster', tint, stone, lit, sill = true, head = 'flat', curtain } = o;
  const u0 = u - w / 2, u1 = u + w / 2, v1 = v + h, B = (a, b, c, d, e, f, k) => W.box('paint', a, b, c, d, e, f, k);
  W.hole(u0, u1, v, v1, deep, wall, tint);
  const b = -deep, f = b + 0.05;
  B(u0, u0 + FRAME, v, v1, b, f, frame); B(u1 - FRAME, u1, v, v1, b, f, frame);
  B(u0 + FRAME, u1 - FRAME, v, v + FRAME, b, f, frame); B(u0 + FRAME, u1 - FRAME, v1 - FRAME, v1, b, f, frame);
  for (let i = 1; i < bars[0]; i++) { const x = u0 + w * i / bars[0]; B(x - 0.012, x + 0.012, v + FRAME, v1 - FRAME, b, f - 0.012, frame); }
  for (let i = 1; i < bars[1]; i++) { const y = v + h * i / bars[1]; B(u0 + FRAME, u1 - FRAME, y - 0.016, y + 0.016, b, f, frame); }
  W.glass(u0, u1, v, v1, b + 0.012, rng, kind, { lit, curtain: curtain ?? (rng() < 0.55 ? 0.25 + rng() * 0.75 : 0) });
  if (sill) {
    W.box('stone', u0 - 0.07, u1 + 0.07, v - 0.07, v, -0.02, 0.085, stone);
    const L = 0.35 + rng() * 0.5;
    W.stain(u0 - 0.12, u0 + 0.06, v - 0.07 - L, v - 0.07, 0.75); W.stain(u1 - 0.06, u1 + 0.12, v - 0.07 - L * (0.6 + rng() * 0.6), v - 0.07, 0.75);
  }
  if (head === 'flat') W.box('stone', u0 - 0.08, u1 + 0.08, v1, v1 + 0.12, -0.02, 0.04, stone);
  if (head === 'hood') { W.box('stone', u0 - 0.06, u1 + 0.06, v1, v1 + 0.1, -0.02, 0.035, stone); W.box('stone', u0 - 0.11, u1 + 0.11, v1 + 0.1, v1 + 0.15, -0.02, 0.1, stone); }
  if (head === 'key') { W.box('stone', u0 - 0.1, u1 + 0.1, v1, v1 + 0.13, -0.02, 0.03, stone); W.box('stone', u - 0.055, u + 0.055, v1 - 0.01, v1 + 0.18, -0.02, 0.055, stone); }
}
function shutters(W, u, v, w, h, c) {
  for (const s of [-1, 1]) {
    const a = u + s * (w / 2 + 0.03), b = a + s * w * 0.46, x0 = Math.min(a, b), x1 = Math.max(a, b);
    W.box('paint', x0, x1, v, v + h, 0, 0.035, c);
    for (let i = 0; i < 9; i++) { const y = v + 0.05 + (h - 0.1) * i / 9; W.box('paint', x0 + 0.03, x1 - 0.03, y, y + (h - 0.1) / 9 * 0.6, 0.035, 0.05, tone(c, 0.92), { ends: false }); }
  }
}
function flowerBox(W, u, v, w, rng) {
  W.box('paint', u - w / 2, u + w / 2, v - 0.17, v - 0.03, 0.085, 0.24, rgb('#4d3a2d'));
  W.heaps.boxes.push([...W.at(u, v - 0.1, 0.17), Math.atan2(W.nx, W.nz), w]);
}
// A door the height of a person and a bit, in a recess, with a light over it.
const DOOR_W = 0.66, DOOR_H = 1.42;
function panelDoor(W, u, v, c, rng, o) {
  const u0 = u - DOOR_W / 2, u1 = u + DOOR_W / 2, d = -0.24, top = v + DOOR_H, fan = top + 0.34;
  W.hole(u0 - 0.06, u1 + 0.06, v, fan + 0.05, 0.3, o.wall, o.tint);
  W.box('paint', u0 - 0.06, u0, v, fan + 0.05, -0.3, d + 0.06, o.frame); W.box('paint', u1, u1 + 0.06, v, fan + 0.05, -0.3, d + 0.06, o.frame);
  W.box('paint', u0, u1, top, top + 0.05, -0.3, d + 0.06, o.frame); W.box('paint', u0, u1, fan, fan + 0.05, -0.3, d + 0.06, o.frame);
  W.glass(u0, u1, top + 0.05, fan, d, rng, 0, { lit: 0.8, room: [u0 - 0.2, u1 + 0.2, v, fan + 0.3] });
  for (const k of [1 / 3, 2 / 3]) W.box('paint', u0 + DOOR_W * k - 0.01, u0 + DOOR_W * k + 0.01, top + 0.05, fan, d, d + 0.02, o.frame);
  W.box('paint', u0, u1, v, top, -0.3, d, c);
  for (const [a, b, y0, y1] of [[0.09, 0.45, 0.12, 0.56], [0.55, 0.91, 0.12, 0.56], [0.09, 0.45, 0.68, 1.3], [0.55, 0.91, 0.68, 1.3]]) {
    W.box('paint', u0 + DOOR_W * a, u0 + DOOR_W * b, v + y0, v + y1, d, d + 0.018, tone(c, 1.12));
    W.box('paint', u0 + DOOR_W * a + 0.03, u0 + DOOR_W * b - 0.03, v + y0 + 0.03, v + y1 - 0.03, d + 0.018, d + 0.02, tone(c, 0.9));
  }
  const brass = rgb('#c79a4a');
  W.box('paint', u1 - 0.075, u1 - 0.04, v + 0.62, v + 0.66, d, d + 0.06, brass); W.box('paint', u - 0.07, u + 0.07, v + 0.6, v + 0.63, d, d + 0.03, brass);
  // surround: two pilasters carrying a little entablature
  for (const s of [-1, 1]) {
    const x = u + s * (DOOR_W / 2 + 0.15);
    W.box('stone', x - 0.07, x + 0.07, v, fan + 0.08, 0, 0.07, o.stone); W.box('stone', x - 0.09, x + 0.09, v, v + 0.14, 0, 0.095, o.stone); W.box('stone', x - 0.09, x + 0.09, fan, fan + 0.08, 0, 0.095, o.stone);
  }
  W.box('stone', u - DOOR_W / 2 - 0.26, u + DOOR_W / 2 + 0.26, fan + 0.08, fan + 0.22, 0, 0.11, o.stone);
  W.box('stone', u - DOOR_W / 2 - 0.32, u + DOOR_W / 2 + 0.32, fan + 0.22, fan + 0.28, 0, 0.2, o.stone);
  W.box('stone', u0 - 0.1, u1 + 0.1, v - 0.02, v + 0.035, -0.3, 0.12, tone(o.stone, 0.8));
  // a lantern beside it, lit
  const x = u + DOOR_W / 2 + 0.4;
  W.box('paint', x - 0.015, x + 0.015, v + 1.5, v + 1.54, 0, 0.1, rgb('#191b1c')); W.box('glow', x - 0.035, x + 0.035, v + 1.36, v + 1.49, 0.06, 0.13, [2.6, 1.75, 0.8]);
  W.box('paint', x - 0.05, x + 0.05, v + 1.49, v + 1.52, 0.045, 0.145, rgb('#191b1c')); W.box('paint', x - 0.04, x + 0.04, v + 1.34, v + 1.36, 0.055, 0.135, rgb('#191b1c'));
}
// A shopfront: stallriser, tall panes, a glazed door set back between them.
function shopfront(W, v1, kind, o) {
  const { rng, frame, base = 0.42, lit = 1, pad = 0.22 } = o, w = W.width, mid = w / 2, dw = 0.74, dh = 1.5;
  const u0 = pad, u1 = w - pad, deep = 0.12, room = [u0 - 0.1, u1 + 0.1, 0, v1 + 0.25];
  W.hole(u0, u1, 0, v1, deep + 0.3, 'paint', frame);
  const post = (x, r = 0.03, d = -deep) => W.box('paint', x - r, x + r, 0, v1, -deep - 0.04, d + 0.05, frame);
  for (const [a, b] of [[u0, mid - dw / 2], [mid + dw / 2, u1]]) {
    W.box('paint', a, b, 0, base, -deep - 0.1, -deep + 0.05, frame);
    W.box('paint', a + 0.1, b - 0.1, 0.1, base - 0.09, -deep + 0.05, -deep + 0.07, tone(frame, 1.25));
    W.box('paint', a, b, base, base + 0.05, -deep - 0.04, -deep + 0.09, tone(frame, 1.15));
    const n = Math.max(1, Math.round((b - a) / 0.8));
    for (let i = 1; i < n; i++) post(a + (b - a) * i / n, 0.018);
    W.box('paint', a, b, v1 - 0.5, v1 - 0.465, -deep - 0.04, -deep + 0.04, frame);           // the transom bar
    W.glass(a, b, base + 0.05, v1, -deep, rng, kind, { lit, room });
  }
  post(u0 + 0.03); post(u1 - 0.03); post(mid - dw / 2); post(mid + dw / 2);
  W.box('paint', u0, u1, v1 - 0.07, v1, -deep - 0.04, -deep + 0.06, frame);
  // the door, a step further in
  const d = -deep - 0.26, a = mid - dw / 2 + 0.03, b = mid + dw / 2 - 0.03;
  for (const x of [mid - dw / 2, mid + dw / 2 - 0.03]) W.box('paint', x, x + 0.03, 0, v1, d - 0.02, -deep, frame);   // the sides of the recess
  W.box('paint', a, a + 0.07, 0, dh, d, d + 0.05, frame); W.box('paint', b - 0.07, b, 0, dh, d, d + 0.05, frame);
  W.box('paint', a, b, 0, 0.2, d, d + 0.05, frame); W.box('paint', a, b, dh - 0.08, dh + 0.02, d, d + 0.05, frame);
  W.glass(a, b, 0.2, v1, d + 0.01, rng, kind, { lit, room });
  W.box('paint', b - 0.12, b - 0.095, 0.5, 0.95, d + 0.05, d + 0.09, rgb('#c9a35c'));
  W.box('stone', mid - dw / 2, mid + dw / 2, -0.02, 0.03, d, 0.05, rgb('#8d867c'));
}
function drainpipe(W, u, v0, v1, c) {
  W.box('paint', u - 0.035, u + 0.035, v0, v1, 0.02, 0.09, c);
  for (let v = v0 + 0.7; v < v1; v += 1.1) W.box('paint', u - 0.055, u + 0.055, v, v + 0.05, 0, 0.1, tone(c, 0.85));
  W.box('paint', u - 0.075, u + 0.075, v1 - 0.16, v1, 0, 0.13, c); W.stain(u - 0.14, u + 0.14, v0 + 0.2, v1 - 0.3, 0.45);
}
function cornice(W, v, c, rng, brackets) {
  const a = -0.1, b = W.width + 0.1, e = { ends: true };
  W.box('stone', a + 0.06, b - 0.06, v - 0.46, v - 0.38, 0, 0.05, c, e);
  W.box('stone', a, b, v - 0.16, v - 0.05, 0, 0.17, c, e); W.box('stone', a - 0.05, b + 0.05, v - 0.05, v + 0.03, 0, 0.23, tone(c, 1.05), e);
  W.box('stone', a + 0.04, b - 0.04, v - 0.22, v - 0.16, 0, 0.1, tone(c, 0.95), e);
  if (brackets) { const n = Math.round(W.width / 0.3); for (let i = 0; i <= n; i++) { const u = 0.04 + (W.width - 0.08) * i / n; W.box('stone', u - 0.035, u + 0.035, v - 0.36, v - 0.16, 0, 0.12, c); } }
  for (let i = 0; i < W.width * 1.6; i++) { const u = rng() * W.width; W.stain(u - 0.1 - rng() * 0.16, u + 0.1 + rng() * 0.16, v - 0.9 - rng() * 1.1, v - 0.4, 0.35 + rng() * 0.4); }
}

/* ---------- a whole building ---------- */

const CREAM = rgb('#e6dccb'), STONE = rgb('#cfc5b5'), DARK = rgb('#23282b');
// Six homes: three in render, three in brick, each with its own door and paint.
const HOMES = [
  { wall: 'plaster', tint: '#d69a7c', frame: '#efe7d8', trim: '#e9decb', door: '#2d4a5e', shut: '#4f6a5c' },
  { wall: 'plaster', tint: '#dcb877', frame: '#f1e8d6', trim: '#ece2d0', door: '#7d2f2b', shut: '#5b6e78' },
  { wall: 'brick', tint: '#e9d3c6', frame: '#e9e2d2', trim: '#ddd2be', door: '#22463a', shut: '#2f4a40' },
  { wall: 'brick', tint: '#b79a92', frame: '#23282b', trim: '#c9bfb0', door: '#b5822e', shut: '#23282b' },
  { wall: 'plaster', tint: '#9fb3a4', frame: '#f0ebdf', trim: '#e4dccb', door: '#8a4432', shut: '#3f5a50' },
  { wall: 'brick', tint: '#f3e6d2', frame: '#f1ebdf', trim: '#e6dbc8', door: '#2c3f63', shut: '#3d4c66' },
];

export function facadeMeshes(type, w, d, gf, st, upper, tintIndex, seed) {
  const rng = mulberry(seed * 7919 + 31), heaps = {};
  for (const k of ['plaster', 'brick', 'stone', 'paint', 'glass', 'stain', 'glow']) heaps[k] = new Heap();
  heaps.boxes = [];
  const H = gf + upper * st, look = HOMES[tintIndex % HOMES.length];
  const fs = [[w, d / 2, 0, 1], [d, w / 2, 1, 0], [w, d / 2, 0, -1], [d, w / 2, -1, 0]].map(([wd, half, nx, nz], i) => new Wall(heaps, wd, half, nx, nz, seed * 3.7 + i * 11.3, H));
  const front = fs[0];

  if (type === 'home') {
    const wall = look.wall, tint = rgb(look.tint), frame = rgb(look.frame), stone = rgb(look.trim), door = rgb(look.door), style = Math.floor(rng() * 3);
    const o = { rng, kind: 0, frame, wall, tint, stone, bars: style === 0 ? [2, 2] : style === 1 ? [1, 2] : [3, 4], head: ['key', 'hood', 'flat'][style] };
    const shut = rng() < 0.45, base = wall === 'brick' ? tone(STONE, 0.95) : tone(tint, 0.82);
    for (const W of fs) {
      const isFront = W === front, n = W.width > 4.5 ? 4 : 3, bay = W.width / n;
      for (let s = 0; s < upper; s++) for (let i = 0; i < n; i++) {
        const u = bay * (i + 0.5), v = gf + s * st + 0.5, hh = s === upper - 1 && upper > 2 ? 0.98 : 1.2, ww = shut && isFront ? 0.5 : 0.58;
        if (!isFront && rng() < 0.12) continue;                                  // a blind bay here and there
        windowAt(W, u, v, ww, hh, o);
        if (shut && isFront) shutters(W, u, v, ww, hh, rgb(look.shut));
        if (isFront && rng() < 0.3) flowerBox(W, u, v, ww + 0.1, rng);
      }
      if (isFront) {
        panelDoor(W, W.width / 2, 0.03, door, rng, { wall, tint: base, frame, stone });
        for (const s of [-1, 1]) windowAt(W, W.width / 2 + s * 1.26, 0.72, 0.72, 1.3, { ...o, tint: base, lit: 0.5 });
        W.box('paint', W.width / 2 + 0.66, W.width / 2 + 0.82, 1.06, 1.17, 0, 0.02, rgb('#c79a4a'));
      } else for (let i = 0; i < n; i++) if (rng() < 0.75) windowAt(W, bay * (i + 0.5), 0.85, 0.55, 1.05, { ...o, tint: base, head: 'flat', lit: 0.4 });
      W.lay(wall, gf, H, tint); W.lay(wall === 'brick' ? 'brick' : 'plaster', 0, gf, base);
      W.box('stone', -0.03, W.width + 0.03, gf - 0.07, gf + 0.06, 0, 0.07, stone); W.box('stone', -0.02, W.width + 0.02, gf - 0.12, gf - 0.07, 0, 0.035, stone);
      if (wall === 'plaster' || style === 1) for (const u of [0, W.width]) for (let k = 0, v = 0.4; v < H - 0.7; v += 0.3, k++) { const L = k % 2 ? 0.2 : 0.32; W.box('stone', u ? u - L : -0.03, u ? u + 0.03 : L, v, v + 0.27, 0, 0.03, stone); }
      plinth(W, isFront ? [[W.width / 2 - 0.45, W.width / 2 + 0.45]] : [], tone(STONE, 0.72));
      cornice(W, H, stone, rng, style !== 2);
      if (!isFront) drainpipe(W, W.width / (W.width > 4.5 ? 4 : 3), 0.1, H - 0.4, DARK);
    }
  } else if (type === 'cafe') {
    const tint = rgb('#e2cfa9'), green = rgb('#27473a'), stone = CREAM, o = { rng, kind: 0, frame: rgb('#f0e9db'), wall: 'plaster', tint, stone, bars: [2, 3], head: 'hood' };
    for (const W of fs) {
      const isFront = W === front, n = W.width > 4.5 ? 4 : 3, bay = W.width / n;
      for (let s = 0; s < upper; s++) for (let i = 0; i < n; i++) { windowAt(W, bay * (i + 0.5), gf + s * st + 0.48, 0.64, 1.28, { ...o, lit: 0.35 }); if (isFront && s === 0) flowerBox(W, bay * (i + 0.5), gf + 0.48, 0.72, rng); }
      if (isFront) {
        shopfront(W, gf - 0.78, 1, { rng, frame: green });
        for (const u of [0.11, W.width - 0.11]) { W.box('paint', u - 0.1, u + 0.1, 0, gf - 0.12, 0, 0.09, green); W.box('paint', u - 0.055, u + 0.055, 0.5, gf - 0.95, 0.09, 0.105, tone(green, 1.3)); }
        W.box('paint', 0.02, W.width - 0.02, gf - 0.72, gf - 0.1, 0, 0.06, green); W.box('paint', 0, W.width, gf - 0.1, gf - 0.02, 0, 0.2, green);
      } else for (let i = 0; i < n; i++) if (rng() < 0.6) windowAt(W, bay * (i + 0.5), 1.0, 0.6, 1.0, { ...o, tint: green, wall: 'plaster', head: 'flat', frame: green });
      W.lay('plaster', gf, H, tint); W.lay('plaster', 0, gf, tone(green, isFront ? 1 : 2.4));
      W.box('stone', -0.03, W.width + 0.03, gf - 0.02, gf + 0.08, 0, 0.1, stone); plinth(W, isFront ? [[0.2, W.width - 0.2]] : [], tone(STONE, 0.6)); cornice(W, H, stone, rng, true);
      if (!isFront) drainpipe(W, bay, 0.1, H - 0.4, rgb('#3f4a44'));
    }
  } else if (type === 'workshop') {
    const tint = rgb('#d8b4a2'), steel = rgb('#2c3331'), stone = rgb('#b9ac9b'), o = { rng, kind: 4, frame: steel, wall: 'brick', tint, stone, bars: [4, 4], head: 'flat', deep: 0.17, curtain: 0, lit: 0.45 };
    for (const W of fs) {
      const isFront = W === front, n = W.width > 4.5 ? 3 : 2, bay = W.width / n;
      for (let i = 0; i <= n; i++) { const u = Math.min(W.width - 0.14, Math.max(0.14, bay * i)); const foot = isFront && i > 0 && i < n ? gf + 0.08 : 0; W.box('brick', u - 0.17, u + 0.17, foot, H - 0.4, 0, 0.09, tint); W.box('stone', u - 0.2, u + 0.2, H - 0.5, H - 0.4, 0, 0.13, stone); }
      for (let s = 0; s < upper; s++) for (let i = 0; i < n; i++) windowAt(W, bay * (i + 0.5), gf + s * st + 0.4, bay - 0.62, 1.4, o);
      if (isFront) {
        const u0 = W.width / 2 - 1.02, u1 = W.width / 2 + 1.02, top = 2.06;             // a roller shutter, slat by slat, and a hazard line on the floor
        W.hole(u0, u1, 0, top, 0.2, 'brick', tint);
        for (let v = 0.0; v < top - 0.16; v += 0.09) W.box('paint', u0, u1, v, v + 0.075, -0.2, -0.155, rgb(v < 0.08 ? '#c58e2c' : '#8b918f'), { ends: false });
        W.face('paint', u0, u1, 0, top, -0.185, rgb('#4a4f4e')); W.box('paint', u0 - 0.05, u1 + 0.05, top - 0.2, top + 0.06, -0.1, 0.13, steel);
        for (const s of [u0, u1]) W.box('paint', s - 0.06, s + 0.06, 0, top, -0.17, 0.03, steel);
        W.box('paint', 0.36, 0.72, 0, 1.4, 0, 0.03, steel); W.box('paint', 0.4, 0.68, 0.04, 1.36, 0.03, 0.045, rgb('#4f6a6a')); W.box('paint', 0.63, 0.66, 0.6, 0.72, 0.045, 0.09, rgb('#b9b9b0'));
        for (const u of [0.9, W.width / 2, W.width - 0.9]) { W.box('paint', u - 0.02, u + 0.02, top + 0.42, top + 0.46, 0.06, 0.34, steel); W.box('paint', u - 0.11, u + 0.11, top + 0.34, top + 0.42, 0.22, 0.44, steel); W.box('glow', u - 0.06, u + 0.06, top + 0.325, top + 0.34, 0.27, 0.39, [3, 2.2, 1.2]); }
      } else for (let i = 0; i < n; i++) windowAt(W, bay * (i + 0.5), 1.0, bay - 0.62, 1.3, { ...o, bars: [4, 3] });
      W.lay('brick', 0, H, tint); W.box('stone', -0.02, W.width + 0.02, gf - 0.06, gf + 0.08, 0, 0.06, stone); plinth(W, isFront ? [[W.width / 2 - 1.1, W.width / 2 + 1.1], [0.36, 0.72]] : [], tone(STONE, 0.62)); cornice(W, H, stone, rng, false);
      if (!isFront) drainpipe(W, bay + 0.22, 0.1, H - 0.4, steel);
    }
  } else if (type === 'office') {
    const pale = rgb('#c9c6bd'), metal = rgb('#2b343a'), bronze = rgb('#54483a');
    for (const W of fs) {
      const isFront = W === front, n = Math.round(W.width / 0.8), bay = W.width / n, room = s => [0, W.width, gf + s * st + 0.42, gf + (s + 1) * st - 0.02];
      W.holes.push([0.2, W.width - 0.2, gf, H - 0.5]);
      for (let s = 0; s < upper; s++) {
        const v = gf + s * st, top = s === upper - 1 ? H - 0.5 : v + st;
        W.face('stone', 0.2, W.width - 0.2, v, v + 0.42, -0.06, tone(pale, 0.8)); W.box('paint', 0.2, W.width - 0.2, v + 0.42, v + 0.46, -0.12, -0.02, metal); W.box('paint', 0.2, W.width - 0.2, v - 0.03, v + 0.02, -0.12, -0.02, metal);
        for (let i = 0; i < n; i++) W.glass(Math.max(0.2, i * bay), Math.min(W.width - 0.2, (i + 1) * bay), v + 0.46, top, -0.1, rng, 2, { lit: 0.35, room: [i * bay, (i + 1) * bay, v + 0.42, v + st], curtain: rng() < 0.4 ? 0.2 + rng() * 0.6 : 0 });
        W.box('paint', 0.2, W.width - 0.2, v + 1.5, v + 1.53, -0.1, -0.05, metal);
      }
      for (let i = 1; i < n; i++) W.box('paint', i * bay - 0.035, i * bay + 0.035, gf, H - 0.5, -0.1, 0.1, bronze);             // fins that run the full height
      for (const u of [0.1, W.width - 0.1]) W.box('stone', u - 0.1, u + 0.1, 0, H - 0.5, -0.1, 0.12, pale);
      W.box('stone', 0, W.width, H - 0.5, H, -0.1, 0.12, pale); W.box('stone', -0.02, W.width + 0.02, gf - 0.2, gf, -0.1, 0.14, pale);
      if (isFront) { shopfront(W, gf - 0.4, 2, { rng, frame: metal, base: 0.12 }); W.box('paint', W.width / 2 - 1, W.width / 2 + 1, 1.95, 2.02, 0, 0.2, metal); }
      else for (let i = 0; i < n; i++) if (i % 2 === 0) windowAt(W, (i + 0.5) * bay, 0.7, bay * 0.8, 1.6, { rng, kind: 2, frame: metal, wall: 'stone', tint: tone(pale, 0.8), stone: pale, bars: [1, 1], lit: 0.5, curtain: 0, sill: false });
      W.lay('stone', 0, gf - 0.2, tone(pale, 0.8)); plinth(W, isFront ? [[0.2, W.width - 0.2]] : [], tone(STONE, 0.55));
    }
  } else {                                                                      // the arcade: dark tile, fins and light
    const tint = rgb('#7a5f8c'), ink = rgb('#1b1420'), o = { rng, kind: 3, frame: ink, wall: 'plaster', tint, stone: rgb('#6b5a72'), bars: [1, 2], head: 'flat', lit: 0.8, curtain: 0 };
    const pink = [2.6, 0.5, 1.45], blue = [0.4, 1.9, 2.5], amber = [2.8, 1.9, 0.75];
    const tube = (W, u0, u1, v0, v1, c, dd = 0.05) => { const t = 0.018; W.box('glow', u0, u1, v0 - t, v0 + t, dd, dd + 0.03, c); W.box('glow', u0, u1, v1 - t, v1 + t, dd, dd + 0.03, c); W.box('glow', u0 - t, u0 + t, v0, v1, dd, dd + 0.03, c); W.box('glow', u1 - t, u1 + t, v0, v1, dd, dd + 0.03, c); };
    for (const W of fs) {
      const isFront = W === front, n = W.width > 4.5 ? 4 : 3, bay = W.width / n;
      for (let s = 0; s < upper; s++) for (let i = 0; i < n; i++) { const u = bay * (i + 0.5), v = gf + s * st + 0.5; windowAt(W, u, v, 0.62, 1.2, o); if (isFront || i === 0) tube(W, u - 0.4, u + 0.4, v - 0.1, v + 1.32, (i + s) % 2 ? pink : blue); }
      for (let i = 1; i < n; i++) W.box('plaster', bay * i - 0.06, bay * i + 0.06, gf, H - 0.3, 0, 0.1, tone(tint, 0.75));
      if (isFront) {
        shopfront(W, gf - 0.82, 3, { rng, frame: ink, base: 0.3 });
        W.box('paint', 0.1, W.width - 0.1, gf - 0.8, gf - 0.02, 0, 0.16, ink);
        for (let i = 0, m = 22; i < m; i++) for (const v of [gf - 0.76, gf - 0.08]) { const u = 0.2 + (W.width - 0.4) * i / (m - 1); W.box('glow', u - 0.017, u + 0.017, v - 0.017, v + 0.017, 0.16, 0.185, i % 2 ? amber : tone(amber, 0.45)); }
      } else for (let i = 0; i < n; i++) if (rng() < 0.4) windowAt(W, bay * (i + 0.5), 1.1, 0.5, 0.8, o);
      W.lay('plaster', gf, H, tint); W.lay('plaster', 0, gf, tone(tint, 0.7)); plinth(W, isFront ? [[0.2, W.width - 0.2]] : [], rgb('#3d3742'));
      W.box('stone', -0.1, W.width + 0.1, H - 0.2, H + 0.03, 0, 0.15, rgb('#5c4c66')); W.box('glow', 0, W.width, H - 0.26, H - 0.235, 0.02, 0.06, isFront ? pink : tone(pink, 0.4));
      for (const u of [0.0, W.width]) if (isFront) W.box('glow', u - 0.03, u + 0.03, 0.3, H - 0.4, 0.04, 0.1, u ? pink : blue);
      if (!isFront) drainpipe(W, 0.12, 0.1, H - 0.4, ink);
    }
  }
  return heaps;
}
function plinth(W, gaps, c) {
  let u = -0.02;
  for (const [a, b] of [...gaps].sort((x, y) => x[0] - y[0]).concat([[W.width + 0.02, 0]])) { if (a > u) { W.box('stone', u, a, 0, 0.26, 0, 0.055, c); W.box('stone', u, a, 0.26, 0.3, 0, 0.035, tone(c, 1.15)); } u = b; }
}

/* ---------- materials ---------- */

// Walls weather: a splash of dirt at the foot, soot under the ledges, and slow patches of paler and darker paint.
const WEATHER = `
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
`;
function weathered(m, amount) {
  m.vertexColors = true;
  m.onBeforeCompile = s => {
    s.vertexShader = 'attribute vec2 rise; varying vec2 vRise; varying vec2 vWall;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRise = rise; vWall = uv;');
    s.fragmentShader = 'varying vec2 vRise; varying vec2 vWall;\n' + WEATHER + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float patchy = vn(vWall * .9) * .6 + vn(vWall * 3.1 + 7.) * .4, run = vn(vec2(vWall.x * 9., vWall.y * .7));
      float foot = exp(-vRise.x * 2.6) * (.45 + .75 * patchy), soot = exp(-max(0., vRise.y) * 1.5) * (.3 + .7 * run);
      float dirt = clamp(foot * .62 + soot * .42, 0., .8) * ${amount.toFixed(2)};
      diffuseColor.rgb *= mix(1., .84 + .3 * patchy, ${amount.toFixed(2)});
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.4, .36, .32), dirt);`);
  };
  m.customProgramCacheKey = () => 'weather' + amount;
  return m;
}

// Behind each pane the shader traces a small box: floor, ceiling, walls, something on the far wall. It shifts as you walk
// past, as a real room does, and costs one quad.
function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#05070a', roughness: 0.07, metalness: 0, vertexColors: false, envMapIntensity: 2.1 });
  m.onBeforeCompile = s => {
    s.vertexShader = 'attribute vec3 color; attribute vec4 room, spot; varying vec3 vKind; varying vec4 vRoom, vSpot; varying vec3 vPos, vOut;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vKind = color; vRoom = room; vSpot = spot; vPos = (modelMatrix * vec4(position, 1.)).xyz; vOut = normal;');
    s.fragmentShader = 'varying vec3 vKind; varying vec4 vRoom, vSpot; varying vec3 vPos, vOut;\n' + WEATHER + `
      vec3 hue(float s, float k) { return .5 + .5 * cos(6.283 * (s * .618 + vec3(0., .33, .67) * k)); }
      vec3 inside() {
        vec3 N = normalize(vOut), R = vec3(N.z, 0., -N.x), V = normalize(vPos - cameraPosition);
        vec3 d = vec3(dot(V, R), V.y, max(.02, -dot(V, N))), o = vec3(vSpot.xy, 0.);
        float kind = floor(vKind.x + .5), seed = vRoom.z, lit = vKind.y;
        vec3 size = vec3(vRoom.xy, kind == 1. || kind == 3. ? 2.6 : kind == 4. ? 3.4 : 1.7);
        vec3 far = mix(vec3(0.), size, step(0., d)), t3 = (far - o) / mix(d, vec3(1e-4), lessThan(abs(d), vec3(1e-4)));
        float t = min(t3.x, min(t3.y, t3.z)); vec3 p = o + d * t, q = p / size;
        vec3 paper = kind == 0. ? mix(vec3(.62, .53, .42), hue(seed, .25), .22) : kind == 1. ? vec3(.56, .36, .2) : kind == 2. ? vec3(.6, .62, .62) : kind == 3. ? vec3(.13, .05, .2) : vec3(.42, .4, .36);
        vec3 c = paper;
        if (t == t3.y) c = d.y > 0. ? vec3(.75) * mix(vec3(1.), paper, .4) : vec3(.26, .17, .1) * (.8 + .4 * step(.5, fract(p.x * 4.)));
        else if (t == t3.z) {                                // the far wall: a picture, a shelf of things, machines, or desks
          vec2 w = p.xy;
          if (kind == 0.) { vec2 a = abs(w - vec2(size.x * (.35 + .3 * h21(vec2(seed, 2.))), size.y * .58)) - vec2(.17, .13); if (max(a.x, a.y) < 0.) c = max(a.x, a.y) > -.02 ? vec3(.16, .1, .06) : hue(seed + 3., .4) * .6; if (w.y < size.y * .3) c = mix(hue(seed + 5., .3) * .35, c, step(size.x * .75, abs(w.x - size.x * .4) * 2.)); }
          else if (kind == 1.) { vec2 g = vec2(w.x * 7., w.y * 3.2), i = floor(g), f = fract(g); if (w.y > .7 && w.y < 1.9) c = f.y < .12 ? vec3(.2, .11, .05) : f.y < .3 + .5 * h21(i) && abs(f.x - .5) < .36 ? hue(h21(i) * 9., .3) * .65 : c * .7; if (w.y < .7) c = vec3(.22, .12, .06); }
          else if (kind == 2.) { if (w.y < size.y * .34) c = vec3(.25, .22, .2); vec2 f = fract(vec2(w.x * 1.6, 0.)); if (w.y > size.y * .34 && w.y < size.y * .55 && abs(f.x - .5) < .2) c = vec3(.1, .2, .26) + .25 * lit; }
          else if (kind == 3.) { float i = floor(w.x * 2.2), f = fract(w.x * 2.2); if (w.y < 1.35 && abs(f - .5) < .4) { c = vec3(.05, .03, .08); if (w.y > .75 && w.y < 1.1 && abs(f - .5) < .3) c = hue(i + seed, .33) * 2.4; if (w.y > 1.18) c = hue(i + 4., .33) * 1.7; } }
          else { vec2 g = vec2(w.x * 3., w.y * 2.5), i = floor(g), f = fract(g); if (w.y < 1.3) c = f.y < .1 ? vec3(.12) : abs(f.x - .5) < .38 * h21(i + 2.) && f.y < .8 * h21(i) ? hue(h21(i) * 5., .2) * .4 : c * .5; }
        }
        if (t == t3.x) { if (p.y < .09) c *= .45; else if (p.y < size.y * .3) c *= .72; if (kind == 1. && p.y > .7 && p.y < 1.9 && fract(p.y * 3.2) < .12) c *= .35; if (kind == 3. && abs(fract(p.y * 2. + p.z * 1.2) - .5) < .04) c = vec3(.1, .7, 1.) * 1.3; }
        // light: a lamp on the ceiling when the room is in use, otherwise only what comes in at the window
        vec3 lamp = vec3(size.x * .5, size.y * .92, size.z * .5); float fall = 1. / (1. + 1.1 * dot(p - lamp, p - lamp));
        vec3 warm = kind == 2. ? vec3(1., .93, .8) : kind == 3. ? vec3(1., .45, 1.15) : vec3(1., .66, .34);
        float corner = min(min(q.x, 1. - q.x) * size.x, min(q.y, 1. - q.y) * size.y); corner = .55 + .45 * smoothstep(0., .35, corner);
        vec3 light = lit * warm * (.3 + 1.5 * fall) * (kind == 1. ? 1.25 : 1.) + vec3(.2, .21, .23) * exp(-p.z * 1.1) + .025;
        c *= light * corner;
        if (lit > .5 && t == t3.y && d.y > 0. && length((p - lamp).xz) < .13) c = warm * 3.;
        // curtains or a blind, just inside the glass
        if (vKind.z > .01) {
          float x = vSpot.z, fold = .72 + .28 * sin(x * vRoom.w * 60. + sin(vSpot.w * 5.) * .6), side = min(x, 1. - x); vec3 cloth = mix(vec3(.82, .76, .66), hue(seed + 1., .3), kind == 0. ? .3 : .06);
          bool shut = kind == 2. ? vSpot.w > 1. - vKind.z : side < vKind.z * .34;
          if (kind == 2.) fold = .8 + .2 * step(.25, fract(vSpot.w * 26.));
          if (shut) c = cloth * fold * (vec3(.2, .2, .2) + lit * warm * .5);
        }
        return c;
      }
` + s.fragmentShader
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(normal + .016 * vec3(h21(vec2(vRoom.z, floor(vSpot.z * 2.))) - .5 + .5 * sin(vSpot.w * 4. + vRoom.z), h21(vec2(vRoom.z, 4.)) - .5 + .4 * sin(vSpot.z * 5.), 0.));`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor = vec3(.105);')
      .replace('#include <opaque_fragment>', `float graze = pow(1. - saturate(dot(normal, geometryViewDir)), 3.);
        #ifdef ROOMS
        outgoingLight += inside() * (1. - .75 * graze) * .9;
        #else
        // no room traced: dark glass, and a warm glow where someone is in (with the curtain's share of it)
        outgoingLight += mix(vec3(.012, .014, .017), (floor(vKind.x + .5) == 3. ? vec3(1., .45, 1.15) : vec3(1., .66, .34)) * (.42 - .2 * step(.01, vKind.z)), vKind.y) * (1. - .75 * graze) * .9;
        #endif
        #include <opaque_fragment>`);
  };
  m.defines = { ...m.defines, ROOMS: 1 };
  m.customProgramCacheKey = () => 'rooms';
  glassM = m;
  return m;
}
// The rooms behind the windows are the costliest thing on a wall. The low level swaps them for plain lit glass.
let glassM = null;
export function setRooms(on) {
  if (!glassM || !!glassM.defines.ROOMS === !!on) return;
  if (on) glassM.defines.ROOMS = 1; else delete glassM.defines.ROOMS;
  glassM.needsUpdate = true;
}

function stainMaterial() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'), rng = mulberry(9);
  for (let i = 0; i < 26; i++) {
    const px = 8 + rng() * 48, w = 2 + rng() * 9, L = 40 + rng() * 88, g = x.createLinearGradient(0, 0, 0, L);
    g.addColorStop(0, `rgba(255,255,255,${0.1 + rng() * 0.16})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(px - w / 2, 0, w, L);
  }
  const fade = x.createLinearGradient(0, 0, 64, 0); fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.3, 'rgba(0,0,0,0)'); fade.addColorStop(0.7, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out'; x.fillStyle = fade; x.fillRect(0, 0, 64, 128);
  const m = new THREE.MeshBasicMaterial({ color: '#2a211a', map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  m.onBeforeCompile = s => {                                 // the vertex colour carries how strong the mark is
    s.vertexShader = 'attribute vec3 color; varying float vK;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vK = color.r;');
    s.fragmentShader = 'varying float vK;\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= texture2D(map, vMapUv).a * vK;');
  };
  m.customProgramCacheKey = () => 'stain';
  return m;
}

export function wallMaterials() {
  const lift = (m, k) => { if (m.map) m.color.multiplyScalar(k); return m; };       // the photographs are darker than the walls should be
  return {
    plaster: weathered(lift(surface('painted_plaster_wall', { size: 2.6, normal: 0.9, flat: '#ffffff' }), 1.15), 0.9),
    brick: weathered(lift(surface('red_brick_03', { size: 1.15, normal: 1.1, flat: '#a9583f' }), 2.7), 0.75),
    stone: weathered(lift(surface('painted_plaster_wall', { size: 1.1, normal: 0.35, flat: '#ffffff' }), 1.75), 0.5),
    paint: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, vertexColors: true }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    glass: glassMaterial(), stain: stainMaterial(),
  };
}
export const CASTS = { plaster: true, brick: true, stone: true, paint: true };

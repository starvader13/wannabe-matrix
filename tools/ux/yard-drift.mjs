// How far a Quiet Yard lesson fight wanders (Batch I stream iLows item 6): on each seed's city, Iris and one lesson
// Watcher (src/lessons.js lessonGuard, u.yard set) fight for SECS seconds with a bot that plays like a person: walks
// in, strikes, dodges each wind-up (half the time straight back from the blow, half to a side), and now and then backs
// off for a second. Prints, per seed and overall: the share of frames she stands on a road tile, the share more than
// 120 px from the yard, her mean and largest distance from it, and the Watcher's blows a minute (the lesson's pace).
//   node tools/ux/yard-drift.mjs [seeds...]          (default 1 2 3 5 7 11; SECS=60)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const SECS = Number(process.env.SECS || 60);
if (!process.env.ONE) {
  const seeds = process.argv.slice(2).map(Number).filter(Number.isFinite);
  const list = seeds.length ? seeds : [1, 2, 3, 5, 7, 11];
  const all = { frames: 0, road: 0, far: 0, sum: 0, max: 0, blows: 0 };
  for (const s of list) {
    const r = JSON.parse(execFileSync(process.execPath, [self], { env: { ...process.env, ONE: String(s) } }).toString().trim().split('\n').pop());
    if (r.skip) { console.log(`seed ${s}: ${r.skip}`); continue; }
    console.log(`seed ${s}: road ${(100 * r.road / r.frames).toFixed(1)}%  >120px ${(100 * r.far / r.frames).toFixed(1)}%  mean ${(r.sum / r.frames).toFixed(0)}px  max ${r.max.toFixed(0)}px  blows/min ${(r.blows / (r.frames / 1800)).toFixed(1)}`);
    for (const k of ['frames', 'road', 'far', 'sum', 'blows']) all[k] += r[k];
    all.max = Math.max(all.max, r.max);
  }
  console.log(`ALL: road ${(100 * all.road / all.frames).toFixed(1)}%  >120px ${(100 * all.far / all.frames).toFixed(1)}%  mean ${(all.sum / all.frames).toFixed(0)}px  max ${all.max.toFixed(0)}px  blows/min ${(all.blows / (all.frames / 1800)).toFixed(1)}`);
  process.exit(0);
}

const SEED = Number(process.env.ONE) | 0;
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = SEED;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
console.error = () => {};
const { registerHooks } = await import('node:module');
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const S = new URL('../../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const LN = await import(S + 'lessons.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {} });
const yard = LN.quietYard();
if (yard.fallback) { console.log(JSON.stringify({ skip: 'no yard (fallback)' })); process.exit(0); }
p.x = yard.x; p.y = yard.y;
let u = null;
const spawn = () => {
  u = ag.spawnGuard(p, { quiet: true }); LN.lessonGuard(u, null); u.yard = { x: yard.x, y: yard.y };
  u.hp = u.maxHp = 9999; u.spawnT = 0; u.x = p.x + 60; u.y = p.y; world.settle?.(u);
};
spawn();
const onRoad = e => world.tileAt(Math.floor(e.x / world.T), Math.floor(e.y / world.T)) === world.ROAD;
const DIRS = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
function steer(dx, dy) {
  keys.clear();
  if (dx > 0.38) keys.add('KeyD'); else if (dx < -0.38) keys.add('KeyA');
  if (dy > 0.38) keys.add('KeyS'); else if (dy < -0.38) keys.add('KeyW');
}
const out = { frames: 0, road: 0, far: 0, sum: 0, max: 0, blows: 0 };
let was = 'idle';
let hold = 0, hdx = 0, hdy = 0, back = 0, lastDodge = -9;
const dt = 1 / 30;
for (let i = 0; i < SECS * 30; i++) {
  G.t += dt;
  if (!u || !u.alive || u.leaving || u.dying) spawn();
  const d = Math.hypot(u.x - p.x, u.y - p.y) || 1, ax = (u.x - p.x) / d, ay = (u.y - p.y) / d;
  if (hold > 0) { hold--; steer(hdx, hdy); }
  else if (back > 0) { back--; steer(-ax, -ay); }
  else if (u.atk.phase === 'windup' && u.target === p && d < 110 && u.atk.t > 0.25 && G.t - lastDodge > 0.7) {
    const side = Math.random() < 0.5;
    const s = Math.random() < 0.5 ? 1 : -1;
    [hdx, hdy] = side ? [-ay * s, ax * s] : [-ax, -ay];
    steer(hdx, hdy); pressed.add('Space'); hold = 6; lastDodge = G.t;
  } else if (Math.random() < 0.004) { back = 30; steer(-ax, -ay); }
  else if (d > 46) steer(ax, ay);
  else { keys.clear(); if (i % 6 === 0) pressed.add('KeyJ'); }
  updatePlayer(dt); physics(p, dt);
  for (const g of G.ushers) { ag.updateGuard(g, dt); physics(g, dt); }
  G.ushers = G.ushers.filter(g => g.alive); G.ents = G.ents.filter(e => e.alive);
  G.floaters = []; G.fx = [];
  p.hp = p.maxHp; p.ko = 0;
  endFrame();
  if (u.atk.phase === 'windup' && was !== 'windup') out.blows++;
  was = u.atk.phase;
  const far = Math.hypot(p.x - yard.x, p.y - yard.y);
  out.frames++; out.sum += far; out.max = Math.max(out.max, far);
  if (onRoad(p)) out.road++;
  if (far > 120) out.far++;
  if (process.env.TRACE && i % 30 === 0) console.log(Math.round(far), Math.round(d), u.atk.phase, u.fm?.tac, onRoad(p) ? "ROAD" : "", Math.round(p.x), Math.round(p.y));
}
console.log(JSON.stringify(out));

// Nobody who bumps into the street's furniture is left stuck inside a piece of it (src/world.js moveEntity, src/nav.js
// navFollow, src/things.js vaultFrom/slide). A review's soak froze a Watcher for 13 s inside a kerb planter: it had
// vaulted a car still rolling and come down in the planter, and every way out was the wall side.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 12; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const tr = await import(S + 'traffic.js');
const nav = await import(S + 'nav.js');
const things = await import(S + 'things.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
G.started = true; G.stage = 1; G.is3d = true; G.realm = 'sim';
tr.initTraffic(); world.layStreetSolids(); nav.navWarm();
for (const c of tr.cars) { c.x = -9999; c.y = -9999; }
const p = G.player, u = ag.spawnGuard(p, { quiet: true }); u.spawnT = 0;
const g = world.girth(u);
const boxes = world.solidList.filter(s => !s.r && !s.off && !s.roof && s.hx < 20 && s.hy < 20);

test('right inside any piece of furniture, a step takes them out of it, whichever side the wall is', () => {
  let bad = [];
  for (const s of boxes) for (const [ox, oy] of [[0, 0], [-3, 1], [3, -1], [1, 3], [-1, -3]]) {
    u.x = s.x + ox; u.y = s.y + oy;
    if (!world.walkPx(u.x, u.y)) continue;
    for (let i = 0; i < 4; i++) world.moveEntity(u, 0, 0.5);
    if (!world.openAt(u.x, u.y, g - 1)) bad.push(                // (a hair at its face is standing against it)
      `${Math.round(s.x)},${Math.round(s.y)}`);
  }
  assert.ok(boxes.length > 20, 'there is furniture');
  assert.deepEqual([...new Set(bad)], [], 'stuck inside');
});

test('the soak\'s Watcher, inside the kerb planter by the road, gets out and on to Iris', () => {
  p.x = 464; p.y = 688;
  u.x = 465.8; u.y = 609.4; u.path = null; u.nav = null;
  const at = { x: u.x, y: u.y };
  for (let i = 0; i < 300; i++) { G.t += 1 / 30; G.wt = G.t; nav.navFollow(u, p, 1 / 30, 100); }
  assert.ok(Math.hypot(p.x - u.x, p.y - u.y) < 30, `reached her: ${Math.round(u.x)},${Math.round(u.y)} (from ${at.x},${at.y})`);
});

test('a Watcher\'s vault over a car never comes down inside the furniture', () => {
  // The soak's car5, stopped in the lane beside the kerb planter at 470,608: over it from the road side, the far side
  // is the planter. No vault there (it goes round), and wherever one is taken the landing is clear.
  const c = tr.cars[0];
  let tried = 0; const bad = [];
  for (const y of [596, 602, 609, 615, 621]) for (const x0 of [536, 540, 546]) {
    Object.assign(c, { x: 504, y, dx: 0, dy: 1, v: 0 });
    u.x = x0; u.y = y; u.vault = null;
    const v = things.vaultFrom(u, -1, 0, 40);
    if (!v) continue;
    tried++;
    const lx = c.x + v.bx, ly = c.y + v.by;
    if (!world.openAt(lx, ly, g)) bad.push(`${lx.toFixed(1)},${ly.toFixed(1)}`);
  }
  c.x = -9999;
  assert.deepEqual(bad, [], `landings inside furniture (of ${tried} vaults)`);
});

test('come down from a vault over a car that rolled on meanwhile, they are put out of the planter it carried them into', () => {
  // The soak's u30: the landing is kept relative to the car (so a rolling car carries the vaulter with it); car5 rolled
  // on, and the landing ended up inside the kerb planter at 470,608.
  const c = tr.cars[0];
  Object.assign(c, { x: 504, y: 600, dx: 0, dy: 1, v: 0 });
  u.x = 540; u.y = 609; u.path = null;
  const land = { x: 465.8, y: 609.4 };
  u.vault = { on: c, ax: u.x - c.x, ay: u.y - c.y, bx: land.x - c.x, by: land.y - c.y, dx: -1, dy: 0, h: 0.9, height: 0.9, approach: 0, t: 0, total: 0.5, entry: 1, exit: 1, pace: 0, touched: true };
  for (let i = 0; i < 30 && u.vault; i++) things.slide(u, 1 / 30);
  c.x = -9999;
  assert.ok(!u.vault, 'down');
  assert.ok(world.openAt(u.x, u.y, g), `not inside the furniture: ${u.x.toFixed(1)},${u.y.toFixed(1)}`);
});

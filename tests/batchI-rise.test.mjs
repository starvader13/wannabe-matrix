// Batch I stream iMove A10: knocked down in the Warden fight, Iris comes to down the street from it (src/arc.js
// riseNearWarden, src/story.js takenBack), not on her doorstep across the district. Every other knockout, and the
// Warden itself, are as they were.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const ST = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const ARC = await import(S + 'arc.js');
const await_cars = await import(S + 'traffic.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); ST.initStory(); initConsole();
G.started = true; G.stage = 5; G.realm = 'sim'; G.act = 3; G.op.unlocked = true;
const p = G.player, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const cafe = world.places.cafe[0].door;
// An open stretch of street well away from her home (so the doorstep is a long walk back).
function farOpen() {
  let best = null, bd = -1;
  for (let y = 200; y < world.PH - 200; y += 48) for (let x = 200; x < world.PW - 200; x += 48) {
    if (![[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => world.walkPx(x + dx, y + dy))) continue;
    const d = Math.hypot(x - home.door.x, y - home.door.y);
    if (d > bd) { bd = d; best = { x, y }; }
  }
  return best;
}
function warden(at) {
  for (const e of [...G.ents]) if (e.kind === 'registrar') G.ents.splice(G.ents.indexOf(e), 1);
  const K = ag.spawnKeeper(); K.x = at.x; K.y = at.y; K.spawnT = 0; K.host = null;
  return K;
}

test('A10: a knockout in the Warden fight gets her up down the street from it, on open pavement it can see', () => {
  const at = farOpen(), K = warden(at);
  p.x = at.x + 20; p.y = at.y; p.ko = 1; p.hp = 0; p.lastHitBy = K;
  const strikes = G.strikes | 0, hp = K.hp;
  G.on.takenBack('x', true, true);
  const d = dist(p, K);
  assert.ok(d >= ARC.RISE.lo - 1 && d <= ARC.RISE.hi + 1, 'down the street from it: ' + Math.round(d));
  assert.ok(dist(p, home.door) > 400, 'not on her doorstep');
  assert.ok(world.openAt(p.x, p.y, p.r, true) && world.lineClear(K, p), 'open, in its sight');
  assert.ok([world.PAVE, world.PLAZA].includes(world.tileAt(Math.floor(p.x / world.T), Math.floor(p.y / world.T))), 'pavement, not the road');
  assert.ok(p.iframes >= ARC.RISE.grace - 1e-9 && K.cool >= ARC.RISE.grace - 1e-9 && K.atk.phase === 'idle', 'a moment to get up');
  assert.equal(K.hp, hp, 'the Warden as it was');
  assert.ok(K.alive && !K.leaving && K.target === p, 'and still after her');
  assert.equal(p.hp, p.maxHp); assert.equal(p.ko, 0);
  assert.equal(G.strikes | 0, strikes + 1, 'the knockout still counts');
  assert.match(G.feed.map(f => f.text || f).join('\n'), /came to down the street from the Warden\. It is still waiting\./);
});

test('A10: it picks the side towards the café', () => {
  const K = warden(farOpen()); p.x = K.x + 30; p.y = K.y;
  const s = ARC.riseNearWarden(p);
  assert.ok(s);
  const want = Math.atan2(cafe.y - K.y, cafe.x - K.x), got = Math.atan2(s.y - K.y, s.x - K.x);
  const off = Math.abs(Math.atan2(Math.sin(got - want), Math.cos(got - want)));
  // No open, seen pavement spot in the ring sits on a bearing much nearer the café's than the one it took.
  const { T, PW, PH, PAVE, PLAZA } = world;
  for (let ty = Math.floor((K.y - ARC.RISE.hi) / T); ty <= Math.floor((K.y + ARC.RISE.hi) / T); ty++) for (let tx = Math.floor((K.x - ARC.RISE.hi) / T); tx <= Math.floor((K.x + ARC.RISE.hi) / T); tx++) {
    const x = (tx + .5) * T, y = (ty + .5) * T, d = Math.hypot(x - K.x, y - K.y);
    if (d < ARC.RISE.lo || d > ARC.RISE.hi || x < T || y < T || x > PW - T || y > PH - T || ![PAVE, PLAZA].includes(world.tileAt(tx, ty))) continue;
    if (!world.openAt(x, y, p.r + 2, true) || !world.lineClear(K, { x, y })) continue;
    const a = Math.atan2(y - K.y, x - K.x), da = Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
    assert.ok(da >= off - 0.6, 'a spot on a bearing nearer the café was open: ' + da.toFixed(2) + ' vs ' + off.toFixed(2));
  }
});

test('A10: with no Warden fight (none, beaten, waiting out a practice) it is the doorstep, as before', () => {
  for (const e of [...G.ents]) if (e.kind === 'registrar') G.ents.splice(G.ents.indexOf(e), 1);
  G.registrar = null;
  assert.equal(ARC.riseNearWarden(p), null);
  const at = farOpen(); p.x = at.x; p.y = at.y; p.ko = 1;
  G.on.takenBack('x', true, true);
  assert.ok(dist(p, home.door) < 2, 'on her doorstep');
  const K = warden(at); K.alive = false; assert.equal(ARC.riseNearWarden(p), null);
  K.alive = true; G.wardenWait = true; assert.equal(ARC.riseNearWarden(p), null); G.wardenWait = false;
  // Not a knockout (a Drone, her body giving out): the doorstep even with the Warden out.
  p.x = at.x; p.y = at.y;
  G.on.takenBack('x', true, false);
  assert.ok(dist(p, home.door) < 2);
});

test('A10: knocked down by someone else, far from a Warden that is not after her, it is the doorstep', () => {
  const at = farOpen(), K = warden(at);
  // The Warden after someone else.
  p.x = at.x + 40; p.y = at.y; p.ko = 1; K.target = { x: 0, y: 0 };
  assert.equal(ARC.riseNearWarden(p), null);
  G.on.takenBack('x', true, true);
  assert.ok(dist(p, home.door) < 2, 'doorstep: not its fight');
  // After her, but far off and it did not hit her.
  K.target = p; p.x = at.x + 900; p.y = at.y; p.lastHitBy = null;
  if (dist(p, K) >= ARC.RISE.near) assert.equal(ARC.riseNearWarden(p), null);
  // Far off, but it was the last to hit her: its fight.
  p.lastHitBy = K; assert.ok(ARC.riseNearWarden(p));
  // A car parked on the spot it would pick: somewhere else.
  p.x = K.x + 30; p.y = K.y; const s0 = ARC.riseNearWarden(p);
  const { cars } = await_cars;
  cars.push({ x: s0.x, y: s0.y }); const s1 = ARC.riseNearWarden(p); cars.pop();
  assert.ok(!s1 || Math.hypot(s1.x - s0.x, s1.y - s0.y) >= ARC.RISE.car, 'not under a car');
});

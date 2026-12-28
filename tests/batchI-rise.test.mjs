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
  p.x = at.x + 20; p.y = at.y; p.ko = 1; p.hp = 0;
  const strikes = G.strikes | 0, hp = K.hp;
  G.on.takenBack('x', true, true);
  const d = dist(p, K);
  assert.ok(d > ARC.RISE.r * 0.75 && d < ARC.RISE.r * 1.3, 'down the street from it: ' + Math.round(d));
  assert.ok(dist(p, home.door) > 400, 'not on her doorstep');
  assert.ok(world.roomAt(p.x, p.y, p.r) && world.lineClear(K, p), 'open pavement, in its sight');
  assert.equal(K.hp, hp, 'the Warden as it was');
  assert.ok(K.alive && !K.leaving && K.target === p, 'and still after her');
  assert.equal(p.hp, p.maxHp); assert.equal(p.ko, 0);
  assert.equal(G.strikes | 0, strikes + 1, 'the knockout still counts');
  assert.match(G.feed.map(f => f.text || f).join('\n'), /came to down the street from the Warden\. It is still waiting\./);
});

test('A10: it picks the side towards the café', () => {
  const K = warden(farOpen());
  const s = ARC.riseNearWarden(p);
  assert.ok(s);
  const want = Math.atan2(cafe.y - K.y, cafe.x - K.x), got = Math.atan2(s.y - K.y, s.x - K.x);
  const off = Math.abs(Math.atan2(Math.sin(got - want), Math.cos(got - want)));
  // The first open, seen spot nearest that bearing (it may have to turn off it round a building).
  for (let i = 0; i < ARC.RISE.steps; i++) {
    const a = want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI * 2 / ARC.RISE.steps);
    const x = K.x + Math.cos(a) * ARC.RISE.r, y = K.y + Math.sin(a) * ARC.RISE.r;
    const da = Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
    if (da < off - 1e-6) assert.ok(!(world.roomAt(x, y, p.r + 2) && world.lineClear(K, { x, y }) && x > world.T && y > world.T && x < world.PW - world.T && y < world.PH - world.T), 'a nearer bearing was open');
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

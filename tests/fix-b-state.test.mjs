// Agent B's fixes: action reset, stuns, bolts, corners, floaters, KO. node --test tests/fix-b-state.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
});
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer, resetAction } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { newFighter, interrupt, startAttack, updateAttack } = await import(S + 'combat.js');
const { fire, updateShots } = await import(S + 'guns.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;

test('a line that clips the corner of a building is blocked; an open street is not', () => {
  const b = world.buildings[0];
  // x + y stays 10 px past the corner: the line cuts the corner for a few pixels only
  const a = { x: b.x - 60, y: b.y + 70 }, c = { x: b.x + 130, y: b.y - 120 };
  let crosses = false;
  for (let i = 1; i < 400; i++) { const t = i / 400; if (world.tileAt(Math.floor((a.x + (c.x - a.x) * t) / world.T), Math.floor((a.y + (c.y - a.y) * t) / world.T)) === world.BUILD) crosses = true; }
  assert.ok(crosses, 'the test line does cross the building');
  assert.equal(world.lineClear(a, c), false);
  const y = b.y + b.ph + 0.6 * world.T;                  // along the pavement in front of it
  assert.equal(world.lineClear({ x: b.x, y }, { x: b.x + b.pw, y }), true);
});

test('a stun breaks a blow at any phase and drops a pistol aim', () => {
  const u = newFighter('usher', 100, 100);
  u.atk = { phase: 'recover', t: 0.2, total: 0.3, kind: 'usher' }; u.aimT = 0.4;
  interrupt(u);
  assert.equal(u.atk.phase, 'idle'); assert.equal(u.aimT, 0);
});

test('resetAction leaves nothing half done', () => {
  p.dodge = { t: 0.1, dx: 1, dy: 0 }; p.wallRun = { t: 0, total: 0.4 }; p.kickAt = {}; p.charging = true; p.holdT = 0.7;
  p.atk = { phase: 'windup', t: 0.1, total: 0.1, kind: 'palm' }; p.buffer = { kind: 'strike', t: 0.2 }; p.focusOn = true; p.vx = 120; p.vy = -40;
  p.perfectT = 1; p.counterT = 1; p.shotCd = 0.2; p.dropT = 0.2; p.landing = { t: 0.2, total: 0.5 };
  resetAction(p);
  assert.equal(p.dodge, null); assert.equal(p.wallRun, null); assert.equal(p.kickAt, null); assert.equal(p.landing, null);
  assert.equal(p.charging, false); assert.equal(p.holdT, 0); assert.equal(p.atk.phase, 'idle'); assert.equal(p.buffer.t, 0);
  assert.equal(p.focusOn, false); assert.equal(p.vx, 0); assert.equal(p.vy, 0); assert.equal(p.perfectT, 0); assert.equal(p.dropT, 0);
});

test('a bolt knows where it started, the shooter which way it fired', () => {
  G.shots.length = 0;
  const u = newFighter('usher', 400, 400);
  fire(u, 0.5, 235, 9);
  const s = G.shots[0];
  assert.equal(s.sx, s.x); assert.equal(s.sy, s.y); assert.equal(u.shotYaw, 0.5);
  G.shots.length = 0;
});

test('a bolt held by Stop hangs on real seconds, not slowed ones', () => {
  G.shots.length = 0;
  const u = newFighter('usher', p.x + 200, p.y);
  fire(u, Math.PI, 235, 9);
  G.hold = 1.2;
  updateShots(0.001, 0.001);
  const s = G.shots[0]; assert.ok(s.stopped);
  G.hold = 0;
  for (let i = 0; i < 14; i++) updateShots(0.022, 0.1);       // world at 0.22, 1.4 real seconds
  assert.ok(!(s.hang > 0), 'let go with Stop');
  G.shots.length = 0;
});

test('the stop cooldown message replaces itself', () => {
  G.realm = 'sim'; G.rank = 4; p.stopCd = 10; G.floaters.length = 0;
  for (let i = 0; i < 3; i++) { pressed.add('KeyF'); updatePlayer(1 / 30); endFrame(); }
  assert.equal(G.floaters.filter(f => f.key === 'stop').length, 1);
  const f = G.floaters[0];
  assert.equal(f.x, p.x); assert.equal(f.y, p.y); assert.equal(f.up, 26); assert.equal(f.owner, p);
  G.floaters.length = 0; G.rank = 0; p.stopCd = 0;
});

test('a knockout happens once, and cancels a logout halfway through', () => {
  p.hp = 0; G.fade = { t: 0.2, dur: 1.2, to: 'real', done: false };
  G.on.playerKO(); assert.equal(G.fade, null); assert.equal(p.ko, 2.4);
  p.ko = 1; G.on.playerKO(); assert.equal(p.ko, 1, 'a second blow does not restart the count');
  p.ko = 0; p.hp = p.maxHp;
});

test('with the side rules off, the hold count stops at three', () => {
  const stage = G.stage; G.stage = 4; G.strikes = 0;
  for (let i = 0; i < 5; i++) G.on.takenBack('test');
  assert.equal(G.strikes, 3);
  G.stage = stage; G.strikes = 0;
});

test('a Watcher does not land a blow round the corner of a building', () => {
  const b = world.buildings[0], saved = { x: p.x, y: p.y };
  p.x = b.x - 14; p.y = b.y + 20;                        // against the side wall
  const g = newFighter('usher', b.x + 20, b.y - 14);     // against the top wall, the corner between them
  g.target = p; G.ents.push(g);
  assert.equal(world.lineClear(g, p), false);
  const hp = p.hp;
  startAttack(g, 'usher', Math.atan2(p.y - g.y, p.x - g.x)); g.atk.t = 0;
  updateAttack(g, 0.01);
  assert.equal(p.hp, hp);
  G.ents.splice(G.ents.indexOf(g), 1); p.x = saved.x; p.y = saved.y;
});

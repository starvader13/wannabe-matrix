// Batch E (story half), the lessons: a lesson stands aside for a real fight (L12), the Quiet Yard keeps its fight
// (soft leash), and L4 cues the late moment and widens the clean dodge once Ruth slows the Watcher.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { endFrame } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const LN = await import(S + 'lessons.js');
const TX = await import(S + 'script/lessons.js');
const F = await import(S + 'mind/fight.js');
const { LS } = LN;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(10);
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null, rank: 1 });

function fresh(mode = 'teach') {
  LN.initLessons(); LS.on = true; LS.mode = mode;
  for (const u of G.ushers) u.alive = false;
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.alive); G.floaters.length = 0; G.feed.length = 0; G.stand = null; G.beat = null; G.registrar = null; G.banner = null;
  Object.assign(p, { ko: 0, hp: p.maxHp, channel: null, away: false, auto: false });
}
const tickFor = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; LN.updateLessons(dt); endFrame(); } };

/* ---------- L12: no lesson while a real Watcher is on her ---------- */

test('L12: a lesson does not start while a real Watcher targets Iris, however far it is', () => {
  fresh(); G.stage = 4; G.rank = 1;
  const u = ag.spawnGuard(p, { quiet: true }); u.x = p.x + 600; u.y = p.y; u.spawnT = 0;
  assert.ok(!u.lesson && u.target === p);
  tickFor(12);
  assert.equal(LS.active, null, 'deferred while it hunts her');
  u.leaving = true; u.alive = false;
  tickFor(8);
  assert.ok(LS.active && (LS.active.id === 'walls' || LS.active.id === 'focus'), 'then it comes at a calm moment');
});

test('L12: a running lesson pauses (soft, resumable) while a real Watcher targets Iris; its own Watcher stands off', () => {
  fresh(); G.stage = 4; G.rank = 1; LS.done.walls = 2;
  const L = LN.startLesson('focus');
  assert.equal(L.id, 'focus');
  const own = G.ushers.find(u => u.lesson && u.lessonOf === 'focus');
  assert.ok(own, 'the lesson sent its Watcher');
  tickFor(1);
  const t0 = L.t;
  const real = ag.spawnGuard(p, { quiet: true }); real.spawnT = 0;
  own.atk.phase = 'windup'; own.atk.t = 0.5;
  tickFor(0.1);
  assert.ok(L.paused, 'paused'); assert.ok(LN.realFight());
  assert.equal(own.atk.phase, 'idle', 'its blow is called off'); assert.ok(own.hold > 0, 'and it circles instead of striking');
  assert.equal(LS.active, L, 'not ended: resumable');
  assert.ok(!LN.cardUp(), 'no card over a real fight');
  assert.ok(!LN.lessonSafe(real), 'a real Watcher\'s knockout is a real knockout');
  tickFor(20);
  assert.ok(Math.abs(L.t - t0) < 0.2, 'its clock stands still');
  real.leaving = true; real.alive = false;
  tickFor(0.2);
  assert.ok(!L.paused, 'the real fight over: the lesson goes on'); assert.equal(LS.active, L);
});

/* ---------- the Quiet Yard keeps its fight ---------- */

// (Batch I: the yard side of her, not the road side: measured with tools/ux/yard-drift.mjs, the road side walked the
// fight out, 450 px from the yard on average; the yard side keeps it within 90.)
test('yard leash: a lesson Watcher circles round to the yard side of Iris once she is off the yard', () => {
  fresh(); G.stage = 3;
  const yard = { x: p.x, y: p.y };
  // Iris 140 px east of the yard; the Watcher on the road side of her (east of her).
  const me = { x: yard.x + 140, y: yard.y };
  const ok = world.walkPx(me.x, me.y) && world.walkPx(me.x - 46, me.y) && world.walkPx(me.x + 46, me.y);
  if (!ok) return;                                       // (a city whose doorstep has no room for the test: nothing to check)
  p.x = me.x; p.y = me.y;
  const u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.yard = yard; u.spawnT = 0;
  u.x = me.x + 46; u.y = me.y; u.hold = 99; u.side = 1; u.hunt = null;
  for (let i = 0; i < 90; i++) { ag.updateGuard(u, 1 / 30); p.x = me.x; p.y = me.y; }
  const here = Math.atan2(u.y - p.y, u.x - p.x), want = Math.atan2(yard.y - p.y, yard.x - p.x);
  const off = Math.abs(Math.atan2(Math.sin(here - want), Math.cos(here - want)));
  assert.ok(off < 1.0, `round to the yard side of her (off by ${off.toFixed(2)} rad)`);
  assert.ok(ag.LEASH.r > 0);
});

/* ---------- L4: the late cue, and the slow widening the clean dodge ---------- */

test('L4: the card cues the late moment, in Ruth\'s own words', () => {
  assert.doesNotMatch(TX.LINES['shoulder.goal'], /draws back/);
  assert.match(TX.LINES['shoulder.goal'], /lunge/i);
  for (const k of ['shoulder.goal', 'shoulder.h1', 'shoulder.h2']) assert.ok(TX.LINES[k].split(/\s+/).length <= 12, k);
});

test('L4: once Ruth slows it (rung 2+), the Watcher follows a dodge more slowly', () => {
  fresh();
  const mk = slow => {
    const u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.spawnT = 0; u.lessonSlow = slow;
    u.x = p.x + 100; u.y = p.y;
    u.fm = { committed: true, commitSeq: -1, dodged: true, track: 200, tac: 'press' };
    u.atk.phase = 'windup'; u.atk.t = 0.6; u.atk.total = 1;
    return u;
  };
  const a = mk(0), b = mk(0.35);
  const x0a = a.x, x0b = b.x;
  for (let i = 0; i < 6; i++) { F.duringBlow(a, p, 1 / 30); F.duringBlow(b, p, 1 / 30); }
  const da = x0a - a.x, db = x0b - b.x;
  assert.ok(da > 0, 'it follows her');
  assert.ok(db < da * 0.6, `slowed, it follows more slowly (${db.toFixed(1)} vs ${da.toFixed(1)} px)`);
});

test('L12 review: held every paused frame, nothing in the fight mind lets the lesson Watcher strike; let go on resume', () => {
  fresh(); G.stage = 4; G.rank = 1; LS.done.walls = 2;
  const L = LN.startLesson('focus');
  const own = G.ushers.find(u => u.lesson && u.lessonOf === 'focus'); own.spawnT = 0;
  own.x = p.x + 40; own.y = p.y;
  const real = ag.spawnGuard(p, { quiet: true }); real.spawnT = 0; real.x = p.x + 400;
  tickFor(0.2);
  assert.ok(L.paused && own.lessonHeld);
  // A blow wound up later in the pause (not only on its first frame) is called off too.
  own.atk.phase = 'windup'; own.atk.t = 0.4; tickFor(0.1);
  assert.equal(own.atk.phase, 'idle');
  // Her Focus, a flank, a rethink: each used to clear its hold. Held, it only circles.
  p.focusOn = true; own.hold = 0; own.cool = -1; own.fm = { tac: 'press', t: 0, rethink: true };
  for (let i = 0; i < 60; i++) { F.guardMelee(own, p, 1 / 30, { chase: () => {}, circle: () => {} }); assert.equal(own.atk.phase, 'idle', 'no blow while held'); }
  p.focusOn = false;
  real.alive = false; tickFor(0.2);
  assert.ok(!L.paused && !own.lessonHeld, 'let go');
});

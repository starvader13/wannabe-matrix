// Batch B, camera / visuals / health slice, part two: Ruth's lesson Watcher and the Warden's health.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 3;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, hooks, ATK } = await import(S + 'combat.js');
const st = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const F = await import(S + 'mind/fight.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = makePlayer(home.door.x, home.door.y + 6, home); G.player = p; G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(30); ag.spawnOda(); initHall(); st.initStory();
G.started = true; G.realm = 'sim'; G.control = 'wren';

test("item 4: Ruth's lesson Watcher is survivable, even backed into a wall against a fully learned playbook", () => {
  G.stage = 3; G.ushers.length = 0;
  const keep = { ...F.FIGHT.play };
  Object.assign(F.FIGHT.play, { aggression: 1.6, w_press: 3 });
  try {
    assert.equal(typeof st.lessonWatcher, 'function');
    const u = st.lessonWatcher(ag.spawnGuard(p)); u.spawnT = 0; u.x = p.x + 60; u.y = p.y;
    assert.ok(u.lesson && u.dmgMul < 1);
    p.hp = 100; const x0 = p.x, y0 = p.y, dt = 1 / 60;
    for (let i = 0; i < 7 / dt; i++) { G.t += dt; G.wt += dt; ag.updateGuard(u, dt); physics(u, dt); physics(p, dt); p.kx = p.ky = 0; p.x = x0; p.y = y0; }
    assert.ok(p.hp >= 75, `seven seconds standing still against a wall: ${Math.round(p.hp)} left`);
    assert.ok(p.hp < 100, 'it still hits');
    u.alive = false; G.ushers = G.ushers.filter(x => x !== u); G.ents = G.ents.filter(x => x !== u);
  } finally { Object.assign(F.FIGHT.play, keep); }
});

test('item 6: the Warden never goes below zero, before or after it kneels', () => {
  G.stage = 5; G.rank = 6; G.story = { ...(G.story || {}), filed: true }; G.filing = { phase: 'gap', t: 0 };
  const K = ag.spawnKeeper(); K.spawnT = 0;
  const sol = G.residents.find(r => r.kin); if (sol && !K.host) K.host = sol;
  let low = Infinity;
  for (let i = 0; i < 80; i++) { K.hp -= ATK.palm.dmg * 2; hooks.onHit(p, K, ATK.palm, 'palm'); low = Math.min(low, K.hp); }
  assert.ok(low >= 0, `lowest ${low}`);
  assert.ok(K.kneel || K.leaving, 'it went down');
});

test("Ruth's lesson Watcher: a retry in step 3 (or Continue at step 3) sends the softened one too, not a full-strength one", () => {
  G.stage = 3; G.ushers.forEach(u => { u.alive = false; }); G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher');
  G.dialog = null; G.usherKills = 0; p.ko = 0; G.hitstop = 0;
  const dt = 1 / 30;
  for (let i = 0; i < 5 / dt && !G.ushers.length; i++) { G.t += dt; G.wt += dt; st.updateStory(dt); G.dialog = null; }
  assert.ok(G.ushers.length, 'a Watcher came for her again');
  for (const u of G.ushers) assert.ok(u.lesson && u.dmgMul < 1 && !u.gun, 'the lesson one');
});

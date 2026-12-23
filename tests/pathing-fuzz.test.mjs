// Nobody who bumps into the street's furniture stalls on the way to someone (src/world.js findPath r, stalled,
// unstick, detour; src/agents.js chase). A live play-test found a Watcher sent for Naoko standing still for a minute
// at (868.8, 119.2), "moving", with a route whose first corner (848, 112) was inside a planter: the chase only noticed
// being stuck when it could see her, so it never got round, timed out, and the defend was won for free.
// Here the street's real solids are laid down (src/world.js layStreetSolids, the same the 3D city makes), and
// Watchers and the Warden are sent at targets standing beside props, on several rolls of the dice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

console.error = () => {};
const { G } = await import('../src/state.js');
const world = await import('../src/world.js');
const { makePlayer } = await import('../src/player.js');
const ag = await import('../src/agents.js');
const { physics, newFighter, ATK } = await import('../src/combat.js');

world.gen(); const props = world.layStreetSolids(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
Object.assign(G, { stage: 4, started: true, residents: [], freed: [] });
const real = Math.random;
const seeded = n => { let s = n | 0; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
test.after(() => { Math.random = real; });

const someone = (x, y) => newFighter('resident', x, y, { id: 'tg', name: 'Naoko', hp: 1e6, maxHp: 1e6, r: 9.5, speed: 0, rel: new Map(), needs: {}, traits: { kind: 0, greedy: 0, temper: 0, timid: 0 }, awake: true, dazed: true });
// Somewhere a person r wide can stand, by a random prop (or anywhere at reach from `from`).
function spotNear(x, y, r, lo, hi) {
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2, d = lo + Math.random() * (hi - lo), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (world.inMap(px, py) && world.openAt(px, py, r + 1) && world.findPath(px, py, x, y)) return { x: px, y: py };
  }
  return null;
}
const allProps = Object.entries(props).flatMap(([k, l]) => l.map(o => ({ k, x: o.x * world.T, y: o.z * world.T })));
// One Watcher from `from` to a target at `to`: seconds to reach striking distance, or Infinity. A Watcher that leaves
// (its minute up) counts as never arriving.
function sendWatcher(from, to, secs = 30) {
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher' && e.id !== 'tg');
  const t = someone(to.x, to.y); G.ents.push(t);
  const u = ag.spawnGuard(t, { quiet: true }); u.spawnT = 0; u.gun = false; u.x = from.x; u.y = from.y; u.path = null;
  const reach = ATK.usher.range + t.r - 6 + 3;
  for (let i = 0; i < secs * 30; i++) {
    G.t += 1 / 30; ag.updateGuard(u, 1 / 30); physics(u, 1 / 30);
    if (u.leaving) return Infinity;
    if (Math.hypot(u.x - t.x, u.y - t.y) <= reach) return i / 30;
  }
  return Infinity;
}

test('the play-test\'s Watcher, stuck between a planter and a wall at (868.8, 119.2), gets round and arrives', () => {
  seeded(1);
  for (const to of [{ x: 700, y: 90 }, { x: 760, y: 150 }, { x: 620, y: 112 }]) {
    const s = sendWatcher({ x: 868.8, y: 119.2 }, to);
    assert.ok(s < 12, `to (${to.x}, ${to.y}): ${s}s`);
  }
  // The second one the play-test saw froze at (2377, 1439), against the planter on an east kerb.
  for (let k = 0; k < 8; k++) {
    const to = spotNear(2377, 1439, 7.6, 120, 420), s = sendWatcher({ x: 2377, y: 1439 }, to);
    assert.ok(s < 15, `from (2377, 1439) to (${to.x.toFixed(0)}, ${to.y.toFixed(0)}): ${s}s`);
  }
});

test('no corner of a route for someone who bumps into things is left inside a prop', () => {
  seeded(2);
  let n = 0;
  for (const pr of allProps) for (let k = 0; k < 4; k++) {
    const a = spotNear(pr.x, pr.y, 8.8, 120, 400), b = spotNear(pr.x, pr.y, 8.8, 14, 40);
    if (!a || !b) continue;
    const path = world.findPath(a.x, a.y, b.x, b.y, false, 8.8);
    for (const q of path.slice(0, -1)) { n++; assert.ok(world.openAt(q.x, q.y, 8.8), `corner (${q.x.toFixed(1)}, ${q.y.toFixed(1)}) by a ${pr.k}`); }
  }
  assert.ok(n > 300, n + ' corners checked');
});

for (const seed of [1, 2, 3, 7, 11]) {
  test(`seed ${seed}: Watchers sent at people beside props all arrive`, () => {
    seeded(seed);
    const misses = [], times = [];
    for (let k = 0; k < 24; k++) {
      const pr = allProps[Math.floor(Math.random() * allProps.length)];
      const to = spotNear(pr.x, pr.y, 7.6, 12, 36);
      const from = to && spotNear(to.x, to.y, 8.8, 160, 700);
      if (!to || !from) continue;
      const s = sendWatcher(from, to);
      times.push(s);
      if (!(s < 15)) misses.push(`${pr.k} at (${pr.x.toFixed(0)}, ${pr.y.toFixed(0)}): from (${from.x.toFixed(0)}, ${from.y.toFixed(0)}) to (${to.x.toFixed(0)}, ${to.y.toFixed(0)})`);
    }
    assert.ok(times.length >= 20, 'enough runs: ' + times.length);
    assert.deepEqual(misses, [], 'every Watcher arrives within 15 s (none is more than 700 px away: 7 s at a walk)');
  });
}

test('the Warden, sent at Iris standing beside props, arrives too', () => {
  seeded(5);
  const misses = [];
  for (let k = 0; k < 12; k++) {
    const pr = allProps[Math.floor(Math.random() * allProps.length)];
    const to = spotNear(pr.x, pr.y, 6.3, 12, 36), from = to && spotNear(to.x, to.y, 11.2, 160, 600);
    if (!to || !from) continue;
    const p = G.player; p.x = to.x; p.y = to.y; p.ko = 0; p.hp = p.maxHp = 1e6; p.away = false;
    const r = ag.spawnKeeper(); r.spawnT = 0; r.x = from.x; r.y = from.y; r.path = null;
    let ok = false;
    for (let i = 0; i < 30 * 30 && !ok; i++) { G.t += 1 / 30; ag.updateKeeper(r, 1 / 30); physics(r, 1 / 30); ok = Math.hypot(r.x - p.x, r.y - p.y) <= ATK.reg.range + p.r - 10 + 3; }
    G.registrar = null; G.ents = G.ents.filter(e => e !== r);
    if (!ok) misses.push(`${pr.k} at (${pr.x.toFixed(0)}, ${pr.y.toFixed(0)})`);
  }
  assert.deepEqual(misses, []);
});

// The whole story, fights, defends and the Warden included, with the furniture standing in the way (it stood in the
// way of seed 7's play-through before the fix).
for (const seed of [7, 11]) {
  test(`seed ${seed}: the story plays through start to finish with the street's furniture in the way`, () => {
    const out = execFileSync(process.execPath, [fileURLToPath(new URL('./story.smoke.mjs', import.meta.url))], { env: { ...process.env, SEED: String(seed), SOLIDS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
    assert.equal(out.split('\n').pop(), 'ok');
  });
}

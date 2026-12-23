// Nobody who bumps into the street's furniture stalls on the way to someone (src/world.js findPath r / navPath on the
// fine grid, stalled, unstick, detour; src/agents.js chase, progressCheck). A live play-test found a Watcher sent for
// Naoko standing still for a minute at (868.8, 119.2), "moving", its route's first corner inside a planter; a review
// then found the Warden frozen by a re-plan every 0.7 s that kept resetting the stall timer, a Watcher turning back and
// forth until its minute was up, and arrivals counted 1.5 px short of where a Watcher can actually strike.
// Here the street's real solids are laid down (src/world.js layStreetSolids, the same the 3D city makes). Arrival means
// what the game means: a Watcher's hands on the person (a grab begins), the Warden's blow winding up at Iris. Every run
// is made at 30 and at 60 frames a second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

console.error = () => {};
const { G } = await import('../src/state.js');
const world = await import('../src/world.js');
const { makePlayer } = await import('../src/player.js');
const ag = await import('../src/agents.js');
const { physics, newFighter } = await import('../src/combat.js');

world.gen(); const props = world.layStreetSolids(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
Object.assign(G, { stage: 4, started: true, residents: [], freed: [] });
const real = Math.random;
const seeded = n => { let s = n | 0; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
test.after(() => { Math.random = real; });

const someone = (x, y) => newFighter('resident', x, y, { id: 'tg', name: 'Naoko', hp: 1e6, maxHp: 1e6, r: 9.5, speed: 0, rel: new Map(), needs: {}, traits: { kind: 0, greedy: 0, temper: 0, timid: 0 }, awake: true, dazed: true });
// Somewhere a person r wide can stand, between lo and hi pixels from (x, y), with a way there.
function spotNear(x, y, r, lo, hi) {
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2, d = lo + Math.random() * (hi - lo), px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    if (world.inMap(px, py) && world.openAt(px, py, r + 1) && world.findPath(px, py, x, y)) return { x: px, y: py };
  }
  return null;
}
const allProps = Object.entries(props).flatMap(([k, l]) => l.map(o => ({ k, x: o.x * world.T, y: o.z * world.T })));
const fmt = p => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`;

// One Watcher from `from` at someone awake standing at `to`: seconds until its hands are on them (the grab that
// starts putting them back), or Infinity if it never gets there or leaves (its minute is up).
function sendWatcher(from, to, hz = 30, secs = 30) {
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher' && e.id !== 'tg');
  const t = someone(to.x, to.y); G.ents.push(t);
  const u = ag.spawnGuard(t, { quiet: true }); u.spawnT = 0; u.gun = false; u.x = from.x; u.y = from.y; u.path = null;
  const dt = 1 / hz;
  for (let i = 0; i < secs * hz; i++) {
    G.t += dt; ag.updateGuard(u, dt); physics(u, dt);
    if (t.grab) return i * dt;
    if (u.leaving) return Infinity;
  }
  return Infinity;
}
// The Warden from `from` at Iris standing at `to`: seconds until its blow winds up at her (it only swings in reach).
function sendWarden(from, to, hz = 30, secs = 40) {
  Object.assign(G, { stage: 5, glitchLv: 1 });
  const p = G.player; p.x = to.x; p.y = to.y; p.ko = 0; p.hp = p.maxHp = 1e6; p.away = false;
  const r = ag.spawnKeeper(); r.spawnT = 0; r.x = from.x; r.y = from.y; r.path = null;
  const dt = 1 / hz;
  let at = Infinity;
  for (let i = 0; i < secs * hz && at === Infinity; i++) { G.t += dt; ag.updateKeeper(r, dt); physics(r, dt); if (r.atk.phase === 'windup') at = i * dt; }
  G.registrar = null; G.ents = G.ents.filter(e => e !== r); G.stage = 4;
  return at;
}

test('the play-test\'s two frozen Watchers, wedged by planters, get round and take hold', () => {
  seeded(1);
  for (const hz of [30, 60]) {
    for (const to of [{ x: 700, y: 90 }, { x: 760, y: 150 }, { x: 620, y: 112 }]) {
      const s = sendWatcher({ x: 868.8, y: 119.2 }, to, hz);
      assert.ok(s < 12, `${hz} Hz, from (868.8, 119.2) to ${fmt(to)}: ${s}s`);
    }
    for (let k = 0; k < 6; k++) {
      const to = spotNear(2377, 1439, 7.6, 120, 420), s = sendWatcher({ x: 2377, y: 1439 }, to, hz);
      assert.ok(s < 15, `${hz} Hz, from (2377, 1439) to ${fmt(to)}: ${s}s`);
    }
  }
});

test('review repros: the Warden frozen by re-plans, a Watcher turning back and forth, one stopped 1.5 px out of reach', () => {
  for (const hz of [30, 60]) {
    // The Warden from (1411, 1213) at Iris at (1085, 1574): it stood still at (1272, 1365) for 90 s, its stall timer
    // reset by each fresh route before it could run out.
    assert.ok(sendWarden({ x: 1411, y: 1213 }, { x: 1085, y: 1574 }, hz) < 20, `${hz} Hz: the Warden reaches Iris`);
    // A Watcher from (117.49, 148.55) at someone at (481.41, 259.87): back and forth round (280-302, 100-125) until it left.
    assert.ok(sendWatcher({ x: 117.49, y: 148.55 }, { x: 481.41, y: 259.87 }, hz) < 15, `${hz} Hz: no back and forth`);
    // From (1191, 1217) at someone at (1236, 1386): it stopped at 46.96 px, outside the 45.5 px it strikes from.
    assert.ok(sendWatcher({ x: 1191, y: 1217 }, { x: 1236, y: 1386 }, hz) < 10, `${hz} Hz: it gets close enough to take hold`);
  }
});

test('review repro: the fine grid finds the way from (80, 80) to (285, 395), well inside its budget', () => {
  // The search used to spend its 8000 steps on stale entries (scores compared in two different units, kept as 32-bit
  // floats) and give up having seen 892 cells.
  const way = world.detour(80, 80, 285, 395, 8.8);
  assert.ok(way && way.length, 'a way');
  let at = { x: 80, y: 80 };
  for (const q of way) { assert.ok(world.legClear(at, q, 8.8 - 1), `leg ${fmt(at)} to ${fmt(q)}`); at = q; }
  assert.deepEqual(at, { x: 285, y: 395 });
});

test('every route for someone who bumps into things has room all the way', () => {
  seeded(2);
  let n = 0;
  for (const pr of allProps) for (let k = 0; k < 3; k++) {
    for (const r of [8.8, 11.2]) {
      const a = spotNear(pr.x, pr.y, r, 120, 500), b = spotNear(pr.x, pr.y, r, 14, 40);
      if (!a || !b) continue;
      const path = world.findPath(a.x, a.y, b.x, b.y, false, r);
      let at = a;
      for (const q of path) { n++; assert.ok(world.legClear(at, q, r - 1), `${r} wide, leg ${fmt(at)} to ${fmt(q)} by a ${pr.k}`); at = q; }
    }
  }
  assert.ok(n > 300, n + ' legs checked');
});

// Many targets beside props, from start points all over (narrow kerbs, corners, the far side of blocks), at both
// frame rates. Each Watcher must take hold; none may stall, turn back and forth, or stop short.
for (const seed of [1, 2, 3, 5, 7, 11, 13, 17, 19, 23]) {
  test(`seed ${seed}: Watchers sent at people beside props all take hold, at 30 and 60 Hz`, () => {
    seeded(seed);
    const misses = [];
    let runs = 0;
    for (let k = 0; k < 24; k++) {
      const pr = allProps[Math.floor(Math.random() * allProps.length)];
      const to = spotNear(pr.x, pr.y, 7.6, 12, 36);
      // From far off, from anywhere about, or from right up against another prop (wedged, as the play-test's were).
      const close = to ? allProps.filter(o => o !== pr && Math.hypot(o.x - to.x, o.y - to.y) < 600) : [];
      const q = close[Math.floor(Math.random() * close.length)] || pr;
      const from = to && (k % 3 === 0 ? spotNear(to.x, to.y, 8.8, 160, 900) : k % 3 === 1 ? spotNear(pr.x + (Math.random() - 0.5) * 600, pr.y + (Math.random() - 0.5) * 600, 8.8, 0, 120) : spotNear(q.x, q.y, 8.8, 8, 22));
      if (!to || !from) continue;
      for (const hz of [30, 60]) {
        runs++;
        const s = sendWatcher(from, to, hz);
        if (!(s < 20)) misses.push(`${hz} Hz: ${pr.k} at (${pr.x.toFixed(0)}, ${pr.y.toFixed(0)}), from ${fmt(from)} to ${fmt(to)}: ${s}`);
      }
    }
    assert.ok(runs >= 20, 'enough runs: ' + runs);
    assert.deepEqual(misses, [], 'every Watcher takes hold within 20 s (none starts more than about 900 px of walking away)');
  });
}

for (const seed of [5, 9, 12, 14, 15, 16]) {
  test(`seed ${seed}: the Warden, sent at Iris standing beside props, swings at her, at 30 and 60 Hz`, () => {
    seeded(seed);
    const misses = [];
    for (let k = 0; k < 10; k++) {
      const pr = allProps[Math.floor(Math.random() * allProps.length)];
      const to = spotNear(pr.x, pr.y, 6.3, 12, 36), near = to ? allProps.filter(o => o !== pr && Math.hypot(o.x - to.x, o.y - to.y) < 600) : [], q = near[Math.floor(Math.random() * near.length)] || pr;
      const from = to && (k % 2 ? spotNear(to.x, to.y, 11.2, 160, 700) : spotNear(q.x, q.y, 11.2, 10, 26));
      if (!to || !from) continue;
      for (const hz of [30, 60]) { const s = sendWarden(from, to, hz); if (!(s < 25)) misses.push(`${hz} Hz: ${pr.k}, from ${fmt(from)} to ${fmt(to)}: ${s}`); }
    }
    assert.deepEqual(misses, []);
  });
}

// The whole story, fights, defends and the Warden included, with the furniture standing in the way.
for (const seed of [7, 11]) {
  test(`seed ${seed}: the story plays through start to finish with the street's furniture in the way`, () => {
    const out = execFileSync(process.execPath, [fileURLToPath(new URL('./story.smoke.mjs', import.meta.url))], { env: { ...process.env, SEED: String(seed), SOLIDS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
    assert.equal(out.split('\n').pop(), 'ok');
  });
}

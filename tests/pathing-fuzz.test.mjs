// Nobody who bumps into the street's furniture stalls on the way to someone (src/nav.js: the clearance map, the
// planner, navFollow; src/agents.js chase). A live play-test found a Watcher standing still for a minute at
// (868.8, 119.2), its route's first corner inside a planter; reviews then found the Warden frozen by re-plans, a Watcher
// turning back and forth, arrivals counted short of striking distance, the Warden and a Watcher stuck from where the
// game spawned them (seeds 24285 and 21113), and a held-up Watcher walking on to where its target used to be.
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
const nav = await import('../src/nav.js');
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
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher' && e.id !== 'tg'); nav.navReset();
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
  nav.navReset(); const r = ag.spawnKeeper(); r.spawnT = 0; r.x = from.x; r.y = from.y; r.path = null;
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
  const way = nav.navPlan(80, 80, 285, 395, 8.8);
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
      const path = nav.navPlan(a.x, a.y, b.x, b.y, r);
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

// The Shades as the game sends them: spawned where spawnGuard and spawnKeeper put them (seeded just before), not placed.
function naturalWatcher(seed, to, hz, secs = 60) {
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher' && e.id !== 'tg'); nav.navReset();
  Object.assign(G, { stage: 4, glitchLv: 0 });
  const t = someone(to.x, to.y); G.ents.push(t);
  seeded(seed);
  const u = ag.spawnGuard(t, { quiet: true }); u.gun = false;
  const from = { x: u.x, y: u.y }, dt = 1 / hz;
  for (let i = 0; i < secs * hz; i++) {
    G.t += dt; ag.updateGuard(u, dt); physics(u, dt);
    if (t.grab) return { s: i * dt, from };
    if (u.leaving) return { s: Infinity, from, at: { x: u.x, y: u.y } };
  }
  return { s: Infinity, from, at: { x: u.x, y: u.y } };
}
function naturalWarden(seed, to, hz, secs = 40) {
  Object.assign(G, { stage: 5, glitchLv: 1 });
  const p = G.player; p.x = to.x; p.y = to.y; p.ko = 0; p.hp = p.maxHp = 1e6; p.away = false;
  nav.navReset(); seeded(seed);
  const r = ag.spawnKeeper(), from = { x: r.x, y: r.y }, dt = 1 / hz;
  let at = Infinity;
  for (let i = 0; i < secs * hz && at === Infinity; i++) { G.t += dt; ag.updateKeeper(r, dt); physics(r, dt); if (r.atk.phase === 'windup') at = i * dt; }
  const end = { x: r.x, y: r.y };
  G.registrar = null; G.ents = G.ents.filter(e => e !== r); G.stage = 4; G.glitchLv = 0;
  return { s: at, from, at: end };
}

test('verify repros: the Warden from its own spawn at seed 24285, a Watcher from its own spawn at seed 21113', () => {
  for (const hz of [30, 60]) {
    // Iris at (590, 166); the Warden spawned at (596.49, 564.17) and stood at (596.8, 550.3) for 90 s.
    const w = naturalWarden(24285, { x: 590, y: 166 }, hz);
    assert.ok(w.s < 20, `${hz} Hz: the Warden from ${fmt(w.from)} swings at Iris: ${w.s}, at ${w.at && fmt(w.at)}`);
    assert.ok(sendWarden({ x: 596.49, y: 564.17 }, { x: 590, y: 166 }, hz) < 20, `${hz} Hz: from the spawn the review saw`);
    // Someone awake at (1776, 1330); the Watcher spawned at (1658.24, 951.19), shut in by a meter and a planter.
    const u = naturalWatcher(21113, { x: 1776, y: 1330 }, hz);
    assert.ok(u.s < 20, `${hz} Hz: the Watcher from ${fmt(u.from)} takes hold: ${u.s}, at ${u.at && fmt(u.at)}`);
    assert.ok(sendWatcher({ x: 1658.24, y: 951.19 }, { x: 1776, y: 1330 }, hz) < 20, `${hz} Hz: from the spawn the review saw`);
  }
});

// A broad sweep: fifty seeds, each a Watcher spawned by spawnGuard at someone standing beside a prop, and every fifth
// the Warden spawned by spawnKeeper at Iris. Every one must arrive and strike, at both frame rates.
test('fifty seeds of Shades spawned the game\'s own way all arrive and strike, at 30 and 60 Hz', () => {
  const misses = [];
  for (let seed = 1000; seed < 1050; seed++) {
    seeded(seed * 7919);
    const pr = allProps[Math.floor(Math.random() * allProps.length)], to = spotNear(pr.x, pr.y, 7.6, 12, 36);
    if (!to) continue;
    for (const hz of [30, 60]) {
      const u = naturalWatcher(seed, to, hz);
      if (!(u.s < 25)) misses.push(`seed ${seed} ${hz} Hz: Watcher from ${fmt(u.from)} to ${fmt(to)} by a ${pr.k}: ${u.s}, at ${u.at && fmt(u.at)}`);
      if (seed % 5 === 0) {
        const w = naturalWarden(seed, to, hz);
        if (!(w.s < 25)) misses.push(`seed ${seed} ${hz} Hz: Warden from ${fmt(w.from)} to ${fmt(to)}: ${w.s}, at ${w.at && fmt(w.at)}`);
      }
    }
  }
  assert.deepEqual(misses, []);
});

test('verify repro: a Watcher held up, then its target walking off, follows the target, not where it used to be', () => {
  for (const hz of [60, 30]) {
    G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher' && e.id !== 'tg'); nav.navReset();
    const t = someone(528, 460); G.ents.push(t);
    seeded(4);
    const u = ag.spawnGuard(t, { quiet: true }); u.spawnT = 0; u.gun = false; u.x = 400; u.y = 50; u.path = null;
    const dt = 1 / hz, F = hz / 60;
    let worst = 0, took = null;
    for (let i = 0; i < 900 * F && !took; i++) {
      G.t += dt;
      const hold = i < 50 * F, x0 = u.x, y0 = u.y;
      ag.updateGuard(u, dt); physics(u, dt);
      if (hold) { u.x = x0; u.y = y0; }                    // something holds it where it is (a recovery is set off)
      else if (t.x > 68) t.x = Math.max(68, t.x - 120 * dt);     // then the target walks off west
      // Once it has had a moment to hear of it, whatever it is walking to is never far from where the target is.
      if (!hold && i > 120 * F && u.path && u.path.length) {
        const end = u.path[u.path.length - 1];
        worst = Math.max(worst, Math.hypot(end.x - t.x, end.y - t.y));
      }
      if (t.grab) took = { i, x: t.x };
    }
    assert.ok(worst < 130, `${hz} Hz: the route's end was ${worst.toFixed(0)} px from the target`);
    assert.ok(took && took.i > 50 * F, `${hz} Hz: and it catches the target where it has gone (${fmt(u)} vs ${fmt(t)})`);
  }
});

// The whole story, fights, defends and the Warden included, with the furniture standing in the way.
for (const seed of [7, 11]) {
  test(`seed ${seed}: the story plays through start to finish with the street's furniture in the way`, () => {
    const out = execFileSync(process.execPath, [fileURLToPath(new URL('./story.smoke.mjs', import.meta.url))], { env: { ...process.env, SEED: String(seed), SOLIDS: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
    assert.equal(out.split('\n').pop(), 'ok');
  });
}

// Stopped cars, for the two tests below: kept off by the planner (src/nav.js carsFor) as if furniture, for a search.
async function withCars(list, fn) {
  const tr = await import('../src/traffic.js');
  const was = G.is3d; G.is3d = true; tr.cars.length = 0;
  const LEN = 3.05 * world.T, WID = 1.45 * world.T;
  for (const c of list) tr.cars.push({ id: c.id, kind: 'car_sedan', len: LEN, wid: WID, v: 0, held: 1e9, stopT: 0, roll: 0, hurt: 0, hurtT: -99, dx: 1, dy: 0, ...c });
  try { return fn(tr, LEN); } finally { tr.cars.length = 0; G.is3d = was; nav.navReset(); }
}

test('a Watcher on the kerb past a queue of stopped cars, posts by their flanks: it goes round the posts, not over the queue', async () => {
  // Grok's review, repro'd: its route went round a kerb post the road side, under the queue; slipping along a car's
  // flank into the post it was turned back, and at last vaulted the queue, away over the road from Iris.
  const T = world.T, road = 2 * 13 * T + 1.5 * T, m = 2 * 15 * T + 1.5 * T, kerb = road + 1.5 * T;
  await withCars([0, 1, 2, 3].map(k => ({ id: 'q' + k, x: m + 4 * T + 3.05 * T / 2 + k * (3.05 * T + 8), y: road + 24 })), tr => {
    const p = G.player; Object.assign(G, { stage: 4, glitchLv: 0 }); G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher' && e.id !== 'tg');
    p.x = m + 4 * T + 200; p.y = kerb + 14; p.ko = 0; p.hp = p.maxHp = 1e6; p.away = false;
    seeded(7); const u = ag.spawnGuard(p, { quiet: true }); u.spawnT = 0; u.gun = false; u.x = m + 4 * T + 20; u.y = kerb + world.girth(u); u.path = null;
    let vaults = 0, reach = Infinity; const dt = 1 / 60, sp = u.speed;
    for (let i = 0; i < 12 / dt && reach === Infinity; i++) {
      G.t += dt; if (i * dt < 4) p.x += sp * 0.9 * dt;
      const was = !!u.vault; ag.updateGuard(u, dt); physics(u, dt); tr.updateTraffic(dt);
      if (u.vault && !was) vaults++;
      if (Math.hypot(u.x - p.x, u.y - p.y) < 50) reach = i * dt;
    }
    assert.equal(vaults, 0, 'never over the queue');
    assert.ok(reach < 6.5, `with her in ${reach.toFixed(1)} s`);
  });
});

test('the Warden pressed to a stopped car\'s flank at a narrow kerb, Iris across the road: it gets to her (over the car if need be)', async () => {
  // Grok's review: only the Watchers had the wedged-against-a-car vault. Before, the Warden stood at four of these
  // spots for good (and at 17 of 42 before the planner kept off standing cars).
  const T = world.T, road = 13 * T + 1.5 * T;
  for (const cx of [15 * 0 + 1.5 * T + 4.5 * T, 15 * T + 1.5 * T + 10.5 * T, 30 * T + 1.5 * T + 4.5 * T, 30 * T + 1.5 * T + 10.5 * T]) {
    await withCars([{ id: 'c', x: cx, y: road + 24 }], tr => {
      Object.assign(G, { stage: 5, glitchLv: 1 });
      const p = G.player; p.x = cx; p.y = road - 1.5 * T - 20; p.ko = 0; p.hp = p.maxHp = 1e6; p.away = false;
      seeded(3); const r = ag.spawnKeeper(); r.spawnT = 0; r.host = null;
      const g = world.girth(r), ry = road + 1.5 * T + g + 1;
      for (const dx of [0, 12, -12, 24, -24, 36, -36]) if (world.openAt(cx + dx, ry, g)) { r.x = cx + dx; r.y = ry; break; }
      let at = Infinity; const dt = 1 / 60;
      for (let i = 0; i < 15 / dt && at === Infinity; i++) { G.t += dt; ag.updateKeeper(r, dt); physics(r, dt); tr.updateTraffic(dt); if (r.atk.phase === 'windup') at = i * dt; }
      G.registrar = null; G.ents = G.ents.filter(e => e !== r); G.stage = 4; G.glitchLv = 0;
      assert.ok(at < 8, `from beside the car at ${Math.round(cx)}: its blow at ${at} s`);
    });
  }
});

// Square on to a tree: one of the street (no bumping round furniture, a lane of her own along the pavement) set off
// from where she had stood chatting with a tree straight between her and her next point, touching it. She stood there
// for a minute (the zebra soak, seed 4): no slide off it either way, and her lane's step back to the middle put her
// straight back behind it. Every small tree with open pavement round it, from each side.
test('one of the street set off square on to a tree gets round it', () => {
  const trees = world.solidList.filter(s => s.tree && s.r < 6), g = world.girth({ r: 9.5 });
  let tried = 0;
  for (const s of trees) for (const [ux, uy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const d0 = g + s.r + 0.01, x = s.x + ux * d0, y = s.y + uy * d0, gx = s.x - ux * 32, gy = s.y - uy * 32;
    if (!world.roomAt(x, y, g) || !world.roomAt(gx, gy, g) || !world.walkPx(x - uy * 12, y - ux * 12) || !world.walkPx(x + uy * 12, y + ux * 12)) continue;
    if (!world.roomAt(x - uy * 10, y - ux * 10, g) && !world.roomAt(x + uy * 10, y + ux * 10, g)) continue;
    const e = someone(x, y); e.lane = 2; e.path = [{ x: gx, y: gy }]; tried++;
    let t = 0;
    for (; t < 5 && e.path.length; t += 1 / 30) world.followPath(e, 1 / 30, 40);
    assert.ok(!e.path.length, `stood ${t.toFixed(1)} s at ${x.toFixed(0)},${y.toFixed(0)} behind the tree at ${s.x.toFixed(0)},${s.y.toFixed(0)} (got to ${e.x.toFixed(1)},${e.y.toFixed(1)})`);
  }
  assert.ok(tried >= 10, `only ${tried} places tried`);
});

// Square on to a building's corner: one of the street a few pixels below its top edge, her next point along the
// pavement past its face. She took the side with room (down its side face), 130 px off her way and into the next
// corner, and stood there half a minute (the zebra soak, seed 4). The sidestep goes the side that clears it.
test('one of the street square on to a building\'s corner steps the side that clears it', () => {
  const g = world.girth({ r: 9.5 }), T = world.T, open = (x, y) => world.roomAt(x, y, g);
  let tried = 0;
  for (let ty = 2; ty < world.H - 2 && tried < 40; ty++) for (let tx = 2; tx < world.W - 2 && tried < 40; tx++) for (const m of [1, -1]) {
    // A wall tile with open pavement above it and beside it (m = 1: its top-left corner; -1: its top-right).
    const cx = m > 0 ? tx * T : (tx + 1) * T, cy = ty * T;
    if (world.walkPx(cx + m * 2, cy + 2) || !world.walkPx(cx - m * 2, cy + 2) || !world.walkPx(cx + m * 2, cy - 2)) continue;
    const x = cx - m * (g + 0.5), y = cy + 4, gx = cx + m * 300, gy = cy - g - 3;
    let clear = open(x, y) && open(gx, gy) && open(x, gy);
    for (let k = 0; clear && k <= 300; k += 4) clear = open(cx + m * k, gy) && world.tileAt(Math.floor((cx + m * k) / T), Math.floor(gy / T)) !== world.ROAD;
    if (!clear || !open(x, y + 40)) continue;     // room down the side face too: the wrong way is open
    const e = someone(x, y); e.path = [{ x: gx, y: gy }]; tried++;
    let t = 0;
    for (; t < 12 && e.path.length; t += 1 / 30) world.followPath(e, 1 / 30, 40);
    assert.ok(!e.path.length, `stood ${t.toFixed(1)} s at the corner ${cx},${cy} (got to ${e.x.toFixed(1)},${e.y.toFixed(1)})`);
  }
  assert.ok(tried >= 10, `only ${tried} corners tried`);
});

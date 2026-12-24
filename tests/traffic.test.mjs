// The street's traffic and the people round it (src/traffic.js, with src/agents.js, src/extras.js and src/world.js):
// cars see only what is really in their lane, keep the box clear, undo a knot; nobody of the street stands about in
// the road, waits forever at a kerb, or is penned in by a car. Each case here was a play-breaking jam in a play-test.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 3; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const tr = await import(S + 'traffic.js');
const ex = await import(S + 'extras.js');
const q = await import(S + 'quality.js');

const { T, ROAD } = world;
world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.is3d = true; G.realm = 'sim'; G.control = 'wren';
const p = G.player, everyone = [...G.ents];
const tile = (x, y) => world.tileAt(Math.floor(x / T), Math.floor(y / T));
const onRoad = e => tile(e.x, e.y) === ROAD;
const LEN = 3.05 * T, WID = 1.45 * T, MAX = 6.2 * T;
const LIGHT = { h: 0.5, v: 9.5 };                // a moment of the cycle with that axis on green for seven seconds

// An empty street: these cars, these people on foot, nobody else (Iris is off out of it).
function street(list = [], people = []) {
  tr.cars.length = 0;
  list.forEach((c, i) => tr.cars.push({ id: 'car' + i, kind: 'car_sedan', color: '#fff', len: LEN, wid: WID, v: 0, stopT: 0, roll: 0, ignore: 0, ...c }));     // (ignore: what the old code kept)
  G.ents.length = 0; G.ents.push(p, ...people); p.away = true;
  G.extras.length = 0;
  return tr.cars;
}
function drive(secs, each = null, dt = 1 / 30) {
  for (let i = 0; i < secs / dt; i++) { G.t += dt; G.wt += dt; tr.updateTraffic(dt); if (each) each(); }
}
const standing = (x, y, more = {}) => ({ id: 'w' + x + y, kind: 'resident', alive: true, x, y, r: 9.5, facing: 0, moving: false, ...more });
function restore() { G.ents.length = 0; G.ents.push(...everyone); p.away = false; tr.cars.length = 0; G.extras.length = 0; }
const front = c => ({ x: c.x + c.dx * c.len / 2, y: c.y + c.dy * c.len / 2 });
// How much two cars' footprints overlap, in square pixels.
function overlap(a, b) {
  const ax = (a.dx ? a.len : a.wid) / 2, ay = (a.dx ? a.wid : a.len) / 2, bx = (b.dx ? b.len : b.wid) / 2, by = (b.dx ? b.wid : b.len) / 2;
  return Math.max(0, Math.min(a.x + ax, b.x + bx) - Math.max(a.x - ax, b.x - bx)) * Math.max(0, Math.min(a.y + ay, b.y + by) - Math.max(a.y - ay, b.y - by));
}

test('oncoming cars pass each other: the other lane is never "ahead" (the play-test jam: two nose to nose for good)', () => {
  const x = tr.vRoads[1];
  G.t = LIGHT.v;
  const [a, b] = street([{ dx: 0, dy: 1, x: x - 24, y: 560 }, { dx: 0, dy: -1, x: x + 24, y: 860 }]);
  let saw = false;
  drive(4, () => { if (a.block === b || b.block === a) saw = true; });
  assert.ok(!saw, 'neither ever waited for the other');
  assert.ok(a.y > 1100 && b.y < 320, `both drove on past each other: ${Math.round(a.y)} ${Math.round(b.y)}`);
  restore();
});

test('someone on the pavement right at the kerb is no car\'s business; someone in its lane is', () => {
  const x = tr.vRoads[1];
  G.t = LIGHT.v;
  const kerbside = standing(x - 1.5 * T - 7, 700);                     // the play-test's Yara, at her spot by the kerb
  assert.notEqual(tile(kerbside.x, kerbside.y), ROAD);
  let [c] = street([{ dx: 0, dy: 1, x: x - 24, y: 560 }], [kerbside]);
  drive(2);
  assert.ok(c.y > 760, 'the car drove past her');
  const inLane = standing(x - 24, 700);
  [c] = street([{ dx: 0, dy: 1, x: x - 24, y: 560 }], [inLane]);
  drive(3);
  assert.equal(c.v, 0); assert.equal(c.block, 'someone');
  assert.ok(front(c).y < 700 - 9.5, 'and it stopped short of whoever is in its lane');
  restore();
});

test('keep the box clear: a car waits at the stop line, not in the junction or on a zebra, when it cannot get over', () => {
  const y = tr.hRoads[1] + 24, jx = tr.vRoads[1], stop = jx - 2.5 * T - 4;      // eastbound lane, its stop line
  // A queue that has not moved, just past the far zebra.
  G.t = LIGHT.h;
  let [a] = street([{ dx: 1, dy: 0, x: 250, y }, { dx: 1, dy: 0, x: jx + 2.5 * T + 14 + LEN / 2, y, held: 99 }]);
  drive(6);
  assert.ok(a.v < 1 && front(a).x <= stop + 6 && front(a).x > stop - 40, `waits at the line: front ${Math.round(front(a).x)}, line ${Math.round(stop)}`);
  // Someone crossing on the far zebra, in its lane: the same.
  G.t = LIGHT.h;
  const walker = standing(jx + 2 * T, y, { moving: true, facing: -Math.PI / 2 });
  [a] = street([{ dx: 1, dy: 0, x: 250, y }], [walker]);
  drive(5);
  assert.ok(a.v < 1 && front(a).x <= stop + 6, `waits at the line for her: front ${Math.round(front(a).x)}`);
  // Once she is over, it goes.
  walker.y = tr.hRoads[1] - 3 * T;
  drive(2);
  assert.ok(front(a).x > jx + 3 * T, 'and goes on once she is over');
  restore();
});

test('a knot is undone without one car driving through the other: two nosed into a junction across each other', () => {
  const jx = tr.vRoads[1], jy = tr.hRoads[1];
  // Eastbound A and southbound B, each with its nose just into the other's lane: each is waiting for the other.
  G.t = LIGHT.h;
  const [a, b] = street([{ dx: 1, dy: 0, x: jx - 24 - 23 - 49 + 14, y: jy + 24 }, { dx: 0, dy: 1, x: jx - 24, y: jy + 24 - 23 - 49 + 14 }]);
  const start = overlap(a, b);
  let most = start;
  const knots = tr.knots?.n ?? 0;
  drive(1, null);
  if ('block' in a) assert.ok(a.block === b && b.block === a, 'a knot: each waits on the other');
  let goneA = false, goneB = false;
  drive(24, () => { most = Math.max(most, overlap(a, b)); goneA ||= a.x > jx + 200; goneB ||= b.y > jy + 200; });
  assert.ok(most <= start + 1, `neither drove into the other (overlap ${start} at the start, ${Math.round(most)} at worst)`);
  assert.equal(tr.knots?.n, knots + 1, 'undone once');
  assert.ok(goneA && goneB, 'both went on');
  restore();
});

test('nobody idles in the road: a resident standing on a zebra walks off it to the kerb, and stays near', () => {
  restore();
  const a = G.residents.find(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin);
  const at = { x: 33.5 * T, y: 40.5 * T };                               // the play-test's Teo, chatting on a zebra
  assert.equal(world.crossingAt(33, 40), 'h');
  Object.assign(a, { x: at.x, y: at.y, path: null, kx: 0, ky: 0, stun: 0, lag: 0 }); a.act = { type: 'idle', t: 99, age: 0 };
  for (let i = 0; i < 90; i++) { G.t += 1 / 30; G.wt += 1 / 30; ag.updateResident(a, 1 / 30); physics(a, 1 / 30); }
  assert.ok(!onRoad(a), `off the road: at ${Math.round(a.x)},${Math.round(a.y)}`);
  assert.ok(Math.hypot(a.x - at.x, a.y - at.y) < 2.5 * T, 'to the nearer kerb, not off somewhere');
  assert.equal(a.act.type, 'idle', 'and on with what they were doing');
});

test('at the kerb: across the road only when no car is close and moving; a car stopped short of them waits', () => {
  const y = tr.hRoads[2], x = 24 * T;                                    // mid-block, nowhere near a zebra
  const w = standing(x, y - 1.5 * T - 10);
  street([{ dx: 1, dy: 0, x: x - 320, y: y + 24, v: MAX }]);
  assert.equal(tr.crossSafe(w, 0, 1), false, 'a car coming fast');
  tr.cars[0].x = x - 200; tr.cars[0].v = 0;
  assert.equal(tr.crossSafe(w, 0, 1), true, 'a car standing short of their way waits for them');
  tr.cars[0].x = x; assert.equal(tr.crossSafe(w, 0, 1), false, 'a car standing across their way: not through it');
  tr.cars[0].x = x + 200; tr.cars[0].v = MAX; assert.equal(tr.crossSafe(w, 0, 1), true, 'a car gone past');
  tr.cars[0].x = x - 320; assert.equal(tr.crossSafe(w, 1, 0), true, 'walking along the pavement beside its road is not crossing it');
  // A red light it will stop at, short of their way, is as good as stopped.
  const jx = tr.vRoads[1], zebra = { x: jx + 2 * T, y: tr.hRoads[1] - 1.5 * T - 10 };
  G.t = LIGHT.v;                                                          // east-west traffic on red
  street([{ dx: -1, dy: 0, x: zebra.x + 260, y: tr.hRoads[1] - 24, v: MAX }]);
  assert.equal(tr.crossSafe(standing(zebra.x, zebra.y), 0, 1), true);
  assert.equal(tr.kerbWait(standing(zebra.x, zebra.y), { x: zebra.x, y: zebra.y + 3 * T }), false, 'their lights: over they go');
  G.t = LIGHT.h;
  assert.equal(tr.kerbWait(standing(zebra.x, zebra.y), { x: zebra.x, y: zebra.y + 3 * T }), true, 'the cars\' lights: they wait');
  restore();
});

test('a resident waits at the kerb for a car coming, then crosses (never stepping out in front of it)', () => {
  restore();
  const y = tr.hRoads[2], x = 24 * T;
  const a = G.residents.find(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin);
  Object.assign(a, { x, y: y - 1.5 * T - 10, kx: 0, ky: 0, stun: 0, lag: 0 });
  a.act = { type: 'goto', phase: 'travel', t: 3, age: 1, other: null, dest: { x, y: y + 2.5 * T }, label: 'there' };
  a.path = [{ x, y: y + 2.5 * T }];
  G.t = LIGHT.h;
  const [c] = street([{ dx: 1, dy: 0, x: x - 300, y: y + 24, v: MAX }]);
  G.ents.push(a);
  let early = false, over = false;
  for (let i = 0; i < 8 * 30 && !over; i++) {
    G.t += 1 / 30; G.wt += 1 / 30; ag.updateResident(a, 1 / 30); physics(a, 1 / 30); tr.updateTraffic(1 / 30);
    if (onRoad(a) && front(c).x < x + 20 && c.x - c.len / 2 < x + 20) early = true;
    over = a.y > y + 1.5 * T + 9;
  }
  assert.ok(!early, 'never in the road while the car was still to pass');
  assert.ok(over, 'and over the road once it had');
  assert.ok(c.x > x + 100 && c.v > 0.8 * MAX, 'the car never had to stop for them');
  restore();
});

test('people walking into a car stopped across a zebra slip round it, and the car goes on (the play-test deadlock)', () => {
  restore();
  // A car stopped with its nose on a zebra, and people crossing on it into its side. Their lights.
  const jy = tr.hRoads[3], zx = 33.5 * T, lane = jy - 24;
  assert.equal(world.crossingAt(33, Math.floor(lane / T)), 'h');
  const walkers = G.residents.filter(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin).slice(0, 4);
  walkers.forEach((a, i) => {
    Object.assign(a, { x: zx - 6 + i * 4, y: jy + 1.5 * T + 10 + i * 12, kx: 0, ky: 0, stun: 0, lag: 0 });
    a.act = { type: 'goto', phase: 'travel', t: 3, age: 1, other: null, dest: { x: zx, y: jy - 2.6 * T }, label: 'there' };
    a.path = [{ x: zx, y: jy - 2.6 * T }];
  });
  G.t = LIGHT.v;                                                          // east-west on red: the zebra is theirs
  const [c] = street([{ dx: -1, dy: 0, x: zx - 4 + LEN / 2, y: lane }], walkers);
  const x0 = c.x;
  for (let i = 0; i < 14 * 30; i++) {
    G.t += 1 / 30; G.wt += 1 / 30;
    for (const a of walkers) { ag.updateResident(a, 1 / 30); physics(a, 1 / 30); }
    tr.updateTraffic(1 / 30);
  }
  for (const a of walkers) assert.ok(!onRoad(a) && a.y < jy, `${a.name} got over: ${Math.round(a.x)},${Math.round(a.y)}`);
  assert.ok(c.x < x0 - 100, 'and the car went on');
  restore();
});

test('on foot, a road is crossed square on: a pedestrian route never cuts across a road on the slant', () => {
  const routes = [[2031, 70, 1456, 112], [1005, 109, 784, 272], [600, 846, 577, 1000], [1083, 1234, 1118, 1576], [96, 527, 900, 900], [2400, 1700, 300, 120]];
  for (const [sx, sy, gx, gy] of routes) {
    const path = world.findPath(sx, sy, gx, gy, true);
    assert.ok(path && path.length);
    const pts = [{ x: sx, y: sy }, ...path];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      // Along each leg, every half tile: a diagonal step never starts or ends on a road tile.
      const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4);
      let tx = Math.floor(a.x / T), ty = Math.floor(a.y / T);
      for (let k = 1; k <= n; k++) {
        const nx = Math.floor((a.x + (b.x - a.x) * k / n) / T), ny = Math.floor((a.y + (b.y - a.y) * k / n) / T);
        if (nx !== tx && ny !== ty) assert.ok(world.tileAt(nx, ny) !== ROAD && world.tileAt(tx, ty) !== ROAD, `a slant over the road at ${nx},${ny}`);
        tx = nx; ty = ny;
      }
    }
  }
});

test('someone of the street caught on a wall\'s corner by their lane steps clear and walks on', () => {
  // A long leg east along a pavement row with a building corner just below their line.
  assert.equal(world.tileAt(40, 4), world.BUILD); assert.equal(world.tileAt(39, 4), world.PAVE); assert.equal(world.tileAt(40, 3), world.PAVE);
  const e = { id: 'x1', extra: true, kind: 'extra', r: 9.5, x: 1272, y: 121, lane: 6.8, facing: 0, path: [{ x: 2032, y: 112 }, { x: 2064, y: 144 }] };
  for (let i = 0; i < 60; i++) world.followPath(e, 1 / 30, 40);
  assert.ok(e.x > 1272 + 50, `walked on: ${Math.round(e.x)},${Math.round(e.y)}`);
});

test('every kerb a passer-by waits at leads over the road to pavement on the far side', () => {
  restore();
  q.setQuality('high'); q.setSaver('off'); G.inView = () => false;
  ex.clearExtras(); ex.EX.last = null; ex.EX.calmT = 0;
  ex.updateExtras(1 / 30);
  const kerbs = ex.EX.spots.filter(s => s.kind === 'kerb');
  assert.ok(kerbs.length > 20);
  for (const s of kerbs) {
    const to = { x: s.x + Math.cos(s.f) * 4.2 * T, y: s.y + Math.sin(s.f) * 4.2 * T };
    assert.ok(world.walkPx(to.x, to.y) && tile(to.x, to.y) !== ROAD, `the kerb at ${Math.round(s.x)},${Math.round(s.y)} leads somewhere`);
  }
  ex.clearExtras();
});

/* ---------- review fixes ---------- */

test('at a zebra, someone waiting off its middle still crosses on their red, past a car waiting at its stop line', () => {
  // The review's starvation: the slanted first step, carried across the road, ended inside the waiting car.
  const jx = tr.vRoads[1], zx = jx + 2 * T, kerbY = tr.hRoads[1] + 1.5 * T + 10;       // south kerb of the zebra east of the junction
  assert.equal(world.crossingAt(Math.floor(zx / T), Math.floor(tr.hRoads[1] / T)), 'h');
  G.t = LIGHT.v;                                                          // east-west traffic on red
  const stop = jx + 2.5 * T + 4;
  street([{ dx: -1, dy: 0, x: stop + LEN / 2, y: tr.hRoads[1] - 24 }, { dx: 1, dy: 0, x: jx - 2.5 * T - 4 - LEN / 2, y: tr.hRoads[1] + 24 }]);
  for (const off of [-15, 0, 15]) {
    const w = standing(zx + off, kerbY);
    assert.equal(tr.kerbWait(w, { x: zx, y: kerbY - T }), false, `${off} px off the middle: over they go`);
  }
  restore();
});

test('waiting at a junction\'s corner they stand clear of the road beside them, and its cars go by', () => {
  // The review's Mira: waiting 1 px onto the pavement at a corner, she was in the lane of the cross road.
  const jx = tr.vRoads[1], jy = tr.hRoads[1];
  const corner = { x: jx + 1.5 * T + 6, y: jy + 1.5 * T + 9 };          // the corner south-east of the junction: road to the west and north
  assert.equal(tile(corner.x - 10, corner.y), ROAD); assert.notEqual(tile(corner.x + 10, corner.y + 10), ROAD);
  G.t = LIGHT.h;                                                          // east-west green: she waits to cross it northwards
  const w = standing(corner.x - 1, corner.y);                             // on the corner, her elbow over the kerb of the north-south road
  const [c] = street([{ dx: 0, dy: -1, x: jx + 24, y: jy + 400 }], [w]);
  for (let i = 0; i < 30; i++) tr.kerbWait(w, { x: w.x, y: jy });
  const g = world.girth(w);
  assert.ok(tile(w.x - g, w.y) !== ROAD && tile(w.x, w.y + g) !== ROAD, `a body's width back from the kerb: ${w.x.toFixed(1)},${w.y.toFixed(1)}`);
  G.t = LIGHT.v;
  drive(5);
  assert.ok(c.y < jy - 100, 'the car on the road beside her went by');
  restore();
});

test('kept at the kerb a while by a queue standing across a zebra, people go round the cars', () => {
  const jx = tr.vRoads[1], zx = jx + 2 * T, kerbY = tr.hRoads[1] - 1.5 * T - 10;
  G.t = LIGHT.v;
  const [c] = street([{ dx: 1, dy: 0, x: zx + 10, y: tr.hRoads[1] + 24, held: 99, slowT: 5 }]);      // a car stood across it
  const w = standing(zx, kerbY);
  assert.equal(tr.kerbWait(w, { x: zx, y: kerbY + 4 * T }), true, 'at first they wait');
  w.kerbT = 5;
  assert.equal(tr.kerbWait(w, { x: zx, y: kerbY + 4 * T }), false, 'after a while, round it');
  c.v = MAX; c.slowT = 0; c.held = 0;
  assert.equal(tr.kerbWait(w, { x: zx, y: kerbY + 4 * T }), true, 'never round one that is moving');
  restore();
});

test('walking with Iris, or listening to her, out in the road: they keep by her, not to and fro to the kerb', () => {
  restore();
  const x = tr.vRoads[1], y = tr.hRoads[1] + 5 * T;
  p.x = x; p.y = y; p.away = false;
  assert.ok(onRoad(p));
  const a = G.residents.find(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin && !r.dazed);
  Object.assign(a, { x: x + 30, y, kx: 0, ky: 0, stun: 0, lag: 0, path: null });
  assert.ok(onRoad(a));
  ag.order(a, 'follow', p);
  let flips = 0, lastH = null, lx = a.x, ly = a.y;
  for (let i = 0; i < 20 * 30; i++) {
    G.t += 1 / 30; G.wt += 1 / 30; a.act.t = 5; ag.updateResident(a, 1 / 30); physics(a, 1 / 30);
    const mx = a.x - lx, my = a.y - ly; lx = a.x; ly = a.y;
    if (Math.hypot(mx, my) > 0.3) { const h = Math.atan2(my, mx); if (lastH !== null && Math.abs(Math.atan2(Math.sin(h - lastH), Math.cos(h - lastH))) > 2.5) flips++; lastH = h; }
  }
  assert.ok(flips <= 2, `${flips} turns back and forth`);
  assert.ok(Math.hypot(a.x - p.x, a.y - p.y) < 80, 'still by her');
});

test('two chatting in the middle of the road step off to the same kerb', () => {
  restore();
  const [a, b] = G.residents.filter(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin && !r.dazed).slice(0, 2);
  const y = tr.hRoads[2];                                                // the middle of an east-west road, mid-block
  for (const [o, dx] of [[a, -14], [b, 14]]) Object.assign(o, { x: 24 * T + dx, y: y + (o === a ? -2 : 2), kx: 0, ky: 0, stun: 0, lag: 0, path: null });
  a.act = { type: 'chat', phase: 'do', t: 99, other: b, age: 0 }; b.act = { type: 'listen', other: a, t: 99, age: 0 };
  for (let i = 0; i < 90; i++) { G.t += 1 / 30; G.wt += 1 / 30; for (const o of [a, b]) { ag.updateResident(o, 1 / 30); physics(o, 1 / 30); } a.act.t = b.act.t = 99; }
  assert.ok(!onRoad(a) && !onRoad(b), 'both off the road');
  assert.ok(Math.sign(a.y - y) === Math.sign(b.y - y) && Math.hypot(a.x - b.x, a.y - b.y) < 60, `at the same kerb: ${Math.round(a.y)} ${Math.round(b.y)}`);
});

test('a Watcher standing in a car\'s way is not waited on forever: after a moment the car creeps through, easing them aside', () => {
  const x = tr.vRoads[1], at = 650;
  G.t = LIGHT.v;
  const u = standing(x - 24, at, { kind: 'usher', id: 'u1' });
  const [c] = street([{ dx: 0, dy: 1, x: x - 24, y: 480 }], [u]);
  drive(tr.NUDGE - 0.5);
  assert.ok(c.v < 0.5 * T && front(c).y < at - 9, 'it stops for them first, like for anyone');
  let inside = false;
  drive(tr.NUDGE + 6, () => { if (Math.abs(u.x - c.x) < c.wid / 2 - 2 && Math.abs(u.y - c.y) < c.len / 2 - 2) inside = true; });
  assert.ok(c.y - c.len / 2 > at, `then goes on past them: ${Math.round(c.y)}`);
  assert.ok(!inside && Math.abs(u.y - at) < 30, 'easing them aside, never through them or along in front');
  // Anyone else it waits for as long as it takes.
  const r = standing(x - 24, at);
  const [d] = street([{ dx: 0, dy: 1, x: x - 24, y: 480 }], [r]);
  G.t = LIGHT.v;
  drive(tr.NUDGE + 6);
  assert.ok(d.v < 0.5 * T && front(d).y < at - 9);
  restore();
});

test('off the edge of the map, a car comes round again only when the way in is clear', () => {
  const y = tr.hRoads[1] + 24, lim = world.PW + 14 * T;
  const [a, b] = street([{ dx: 1, dy: 0, x: lim - 2, y, v: MAX }, { dx: 1, dy: 0, x: -14 * T + 20, y, held: 99 }]);
  drive(0.5);
  assert.ok(a.x >= lim - 1 && a.v === 0, 'it waits at the far edge');
  assert.equal(overlap(a, b), 0);
  b.held = 0; b.x = 300;
  drive(0.5);
  assert.ok(a.x < 0, 'and comes round once the way is clear');
  restore();
});

test('a route begun out in the road does not lead back into a car waiting for them once they have stepped off (batchA seed 5)', () => {
  // After a run from the Watchers ended in the road, Odette's new route started at a road point that a car pulled up
  // over. She stepped off to the kerb, walked back into it, was pushed out in front of it, stepped off again: the car
  // waited for her, and the queue behind it, for two minutes.
  restore();
  const x = tr.vRoads[1], cy = 700;
  const a = G.residents.find(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin && !r.dazed);
  G.t = LIGHT.v;
  const [c] = street([{ dx: 0, dy: 1, x: x - 24, y: cy }]);
  Object.assign(a, { x: x - 43, y: cy + c.len / 2 + 11, kx: 0, ky: 0, stun: 0, lag: 0, path: null });
  assert.ok(onRoad(a));
  a.act = { type: 'goto', phase: 'travel', t: 3, age: 1, other: null, dest: { x: x - 2 * T, y: cy + 200 }, label: 'there' };
  a.path = [{ x: x - 32, y: cy + 16 }, { x: x - 2 * T, y: cy + 200 }];       // the first point under the car
  G.ents.push(a);
  // (How far it has driven, not where it is: let go soon, it is round the edge of the map and back by the end.)
  const r0 = c.roll;
  for (let i = 0; i < 10 * 30; i++) { G.t += 1 / 30; G.wt += 1 / 30; ag.updateResident(a, 1 / 30); physics(a, 1 / 30); tr.updateTraffic(1 / 30); }
  assert.ok((c.roll - r0) * 0.3 * T > 300, `the car went on: ${Math.round((c.roll - r0) * 0.3 * T)} px`);
  assert.ok(!onRoad(a) && a.y > cy + 120, `and she went on her way: ${Math.round(a.x)},${Math.round(a.y)}`);
  restore();
});

/* ---------- batchA review and play-test ---------- */

const watcherAt = (x, y, target) => {
  const u = ag.spawnGuard(target, { quiet: true }); Object.assign(u, { x, y, spawnT: 0, gun: false, path: null, kx: 0, ky: 0 }); return u;
};
const sleeper = (x, y) => {
  const t = G.residents.find(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin);
  Object.assign(t, { x, y, kx: 0, ky: 0, stun: 0, speed: 0, dazed: true, awake: true, hp: 1e6, maxHp: 1e6, path: null });
  return t;
};

test('a Watcher behind a car stopped in its lane gets round it to whoever it is after (not pushed back by it for ever)', () => {
  // The review: nav walks a route that knows nothing of cars; the car pushes the Watcher back; the same route again.
  restore();
  const y = tr.hRoads[1] + 0.75 * T;
  for (const [held, oy] of [[99, 0], [99, 10], [99, -10], [0, 0]]) {
    const [c] = street([{ dx: 1, dy: 0, x: 1000, y, held }]);
    const t = sleeper(1400, y + oy);
    G.ents.push(t);
    const u = watcherAt(1000 - c.len / 2 - 14, y + oy, t);
    let got = false;
    for (let i = 0; i < 60 * 15 && !got; i++) { G.t += 1 / 60; G.wt += 1 / 60; ag.updateGuard(u, 1 / 60); physics(u, 1 / 60); tr.updateTraffic(1 / 60); got = !!t.grab; }
    assert.ok(got, `${held ? 'held' : 'waiting for her'}, ${oy}: it reaches her (${Math.round(u.x)},${Math.round(u.y)})`);
    t.grab = null; u.grabbing = null; u.alive = false; G.ushers.length = 0; restore();
  }
});

test('a car waits for a Watcher standing over the junction or on the far zebra only as long as for one in its way', () => {
  restore();
  const m = tr.vRoads[2], y = tr.hRoads[1] + 0.75 * T;
  for (const [kind, at] of [['usher', 0], ['usher', 2], ['registrar', 2]]) {
    const w = standing(m + at * T, y, { kind, id: 'w' + kind + at, r: kind === 'usher' ? 11 : 14 });
    const [c] = street([{ dx: 1, dy: 0, x: m - 2.5 * T - 4 - LEN / 2 - 40, y }], [w]);
    G.t = LIGHT.h;
    const x0 = c.x;
    drive(tr.NUDGE - 0.5);
    assert.ok(c.x - x0 < 60, `${kind} ${at}: it stops for them first`);
    drive(tr.NUDGE + 5);
    assert.ok(c.x - c.len / 2 > w.x, `${kind} ${at}: then creeps past them (${Math.round(c.x)})`);
    restore();
  }
});

test('Iris standing at the head of a zebra: someone whose way goes over it and past her goes round her, not into the road', () => {
  // The play-test's gridlock: people coming off the zebra pressed into her and were held out in the road, the cars
  // waiting on them, for over a minute.
  restore();
  const zx = tr.vRoads[1] + 2 * T, head = { x: zx, y: tr.hRoads[1] - 1.5 * T - 16 };     // the north end of a zebra
  assert.notEqual(tile(head.x, head.y), ROAD);
  Object.assign(p, { x: head.x, y: head.y, away: false, moving: false, kx: 0, ky: 0 });
  G.ents.push(p);
  const a = G.residents.find(r => r.kind === 'resident' && !r.bot && !r.authored && !r.kin && !r.dazed);
  const dest = { x: zx, y: head.y - 6 * T };
  Object.assign(a, { x: zx, y: tr.hRoads[1] + 1.5 * T + 12, kx: 0, ky: 0, stun: 0, lag: 0 });
  a.act = { type: 'goto', phase: 'travel', t: 3, age: 1, other: null, dest, label: 'there' };
  a.path = [{ x: zx, y: head.y }, dest];                     // over the zebra, by the very spot she stands on
  G.ents.push(a);
  G.t = LIGHT.v;                                             // the cars held for the crossing
  let road = 0;
  for (let i = 0; i < 12 * 30; i++) {
    G.t += 1 / 30; G.wt += 1 / 30; ag.updateResident(a, 1 / 30); physics(a, 1 / 30); tr.updateTraffic(1 / 30); sep(a, p);
    p.x = head.x; p.y = head.y;                                // she stands her ground
    if (onRoad(a)) road += 1 / 30;
  }
  assert.ok(road < 6, `out in the road for ${road.toFixed(1)}s`);
  assert.ok(a.y < head.y - 2 * T, `and on their way past her: ${Math.round(a.x)},${Math.round(a.y)}`);
  restore();
});
// Two bodies kept apart, as src/main.js separate does.
function sep(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || 0.01;
  if (d >= min) return;
  const push = (min - d) / 2, ux = dx / d, uy = dy / d;
  world.moveEntity(a, -ux * push, -uy * push); world.moveEntity(b, ux * push, uy * push);
}

test('standing still on the pavement with an elbow out over the kerb, they step back, and the car beside them goes by', () => {
  // The play-test's passer-by stopped 3 px from the kerb line: a car waited on her for three minutes.
  restore();
  const x = tr.vRoads[4] + 1.5 * T + 3;                       // just east of a north-south road, over its kerb
  const e = standing(x, 800, { extra: true, act: { type: 'stay' }, speed: 40 });
  const [c] = street([{ dx: 0, dy: -1, x: tr.vRoads[4] + 24, y: 1000 }], [e]);
  G.t = LIGHT.v;
  drive(4, () => tr.offRoad(e, 1 / 30, 40));
  assert.ok(e.x - world.girth(e) >= tr.vRoads[4] + 1.5 * T, `stepped back off the kerb: ${e.x.toFixed(1)}`);
  assert.ok(c.y < 700, `and the car went by: ${Math.round(c.y)}`);
  restore();
});

test('a passer-by hurrying off from trouble at the edge of town makes for somewhere on the map, back from the kerb', () => {
  // The play-test's passer27: straight away from trouble was off the top of the map; held there in the edge road,
  // in shot, for 25 s.
  for (const [ex0, ey0, bx, by] of [[1600, 110, 1600, 400], [110, 700, 400, 700], [world.PW - 110, 700, world.PW - 400, 700], [1200, world.PH - 110, 1200, world.PH - 400]]) {
    assert.notEqual(tile(ex0, ey0), ROAD);
    const to = ex.awayFrom({ x: ex0, y: ey0 }, { x: bx, y: by });
    const tx = Math.floor(to.x / T), ty = Math.floor(to.y / T);
    assert.ok(tx >= 2 && ty >= 2 && tx < world.W - 2 && ty < world.H - 2, `on the map: ${Math.round(to.x)},${Math.round(to.y)}`);
    assert.ok([[-12, 0], [12, 0], [0, -12], [0, 12], [0, 0]].every(([ox, oy]) => tile(to.x + ox, to.y + oy) !== ROAD), 'and well off the road');
    assert.ok(Math.hypot(to.x - bx, to.y - by) >= Math.hypot(ex0 - bx, ey0 - by) + 100, 'and well away from the trouble');
  }
});

test('wedged where two cars waiting on them meet, someone stepping off the road gets out the open side', () => {
  // The soak's Greta: on the zebra by a junction, a car stopped to the west of her and one to the north, both waiting
  // on her. Each car slid her round its nearer end: into the other one, back into the corner, for over a minute.
  restore();
  const vx = tr.vRoads[4], hy = tr.hRoads[3];
  const a = standing(vx + 53.5, hy + 6.8, { name: 'wedged', speed: 45, act: { type: 'goto' } });
  street([{ dx: 0, dy: -1, x: vx + 24, y: hy + 47, held: 99 }, { dx: -1, dy: 0, x: vx + 85, y: hy - 24, held: 99 }], [a]);
  G.t = LIGHT.h;
  let road = 0;
  a.kerbTo = { x: vx + 122.6, y: hy + 58.6, t: 0 };            // the kerb past the corner to the south-east (the soak's)
  for (let i = 0; i < 300; i++) {                                // she steps, then the cars (src/main.js's order)
    G.t += 1 / 30; G.wt += 1 / 30;
    if (!tr.offRoad(a, 1 / 30, 45)) a.moving = false;
    tr.updateTraffic(1 / 30);
    if (onRoad(a)) road += 1 / 30;
  }
  assert.ok(!onRoad(a), `off the road: ${a.x.toFixed(1)},${a.y.toFixed(1)}`);
  assert.ok(road < 6, `after ${road.toFixed(1)}s`);
  restore();
});

test('walking into the side of a car that waits on them, slid back and forth along it, they count as stood and step off', () => {
  // The soak's Greta again: her route ran north through a car stopped for her; each frame she stepped into its side
  // and was slid along it, never still for a frame, so never stood long enough to make for the kerb. 97 s.
  restore();
  const vx = tr.vRoads[4], hy = tr.hRoads[3];
  const a = standing(vx + 68, hy + 6.8, { name: 'pressing', speed: 45, act: { type: 'goto' } });
  street([{ dx: 0, dy: -1, x: vx + 24, y: hy + 47, held: 99 }, { dx: -1, dy: 0, x: vx + 85, y: hy - 24, held: 99 }], [a]);
  G.t = LIGHT.h;
  let road = 0;
  for (let i = 0; i < 600; i++) {
    G.t += 1 / 30; G.wt += 1 / 30;
    if (!tr.offRoad(a, 1 / 30, 45) && onRoad(a)) {                 // else on along her route: due north, into the car
      a.moving = true; a.facing = -Math.PI / 2 + (i % 2 ? 0.4 : -0.4); world.moveEntity(a, 0, -1.5);
    }
    tr.updateTraffic(1 / 30);
    if (onRoad(a)) road += 1 / 30;
  }
  assert.ok(road < 10, `out in the road ${road.toFixed(1)}s: ${a.x.toFixed(1)},${a.y.toFixed(1)}`);
  restore();
});

test('a fist fight out in the road: the car waits a while, then creeps through, easing the brawlers aside', () => {
  restore();
  const y = tr.hRoads[1] + 0.75 * T, x = tr.vRoads[2] + 4 * T;
  const fight = { type: 'fight', phase: 'do' };
  const a = standing(x, y - 6, { act: fight }), b = standing(x + 14, y + 6, { act: fight });
  const [c] = street([{ dx: 1, dy: 0, x: x - 160, y }], [a, b]);
  G.t = LIGHT.h;
  const x0 = c.x;
  drive(tr.NUDGE - 0.5);
  assert.ok(c.x + c.len / 2 < a.x, 'it stops for them first');
  drive(tr.NUDGE + 6);
  assert.ok(c.x - c.len / 2 > x + 20, `then gets past (${Math.round(c.x - x0)} px)`);
  restore();
});

test('at a place of their own by the kerb (a café seat, a desk), standing still, nobody is stepped back off it', () => {
  // The review: seed 3's café has a seat 5 px from the road; its eater was stepped back off it 73 times in 10 s and
  // lost the place.
  restore();
  const x = tr.vRoads[4] + 1.5 * T + 3, seat = { x, y: 800 };          // an elbow out over the kerb, as that seat is
  for (const act of [{ type: 'eat', phase: 'do', eatAt: seat }, { type: 'work', phase: 'do', spot: seat }]) {
    const e = standing(x, 800, { speed: 40, act });
    street([], [e]);
    drive(2, () => tr.offRoad(e, 1 / 30, 40));
    assert.ok(Math.hypot(e.x - seat.x, e.y - seat.y) < 0.5, `${act.type}: still on the place (${(e.x - seat.x).toFixed(1)} px)`);
  }
  restore();
});

test('a car from the other road still out in the junction is let clear before a car goes in on its green', () => {
  // The soak's car7: stopped past its line for someone on the zebra, the lights changed, and it went on to clear the
  // junction just as car10 came through on its green at full speed: into its side.
  restore();
  const vx = tr.vRoads[4], hy = tr.hRoads[3];
  for (let far = 150; far <= 400; far += 25) {                       // however far off the other one is when it goes
    const [a, b] = street([{ dx: 0, dy: -1, x: vx + 24, y: hy + 95, v: 0 }, { dx: -1, dy: 0, x: vx + far, y: hy - 24, v: MAX }]);
    G.t = LIGHT.h;                                                   // green east-west: the north-south car has its red
    let worst = 0;
    drive(6, () => { worst = Math.max(worst, overlap(a, b)); });
    assert.equal(worst, 0, `${far} px off: never into it`);
    assert.ok(b.x < vx - 100, `${far} px off: and on its way once it had gone: ${Math.round(b.x)}`);
  }
  restore();
});

test('stood in the road with every near kerb spot taken (a crowd two deep along both kerbs), they step up among them', () => {
  // Before, no spot to step up to meant offRoad let the rest of their day go on with them out in the road.
  restore();
  const y0 = tr.hRoads[2], x0 = tr.vRoads[2] + 7 * T;
  const e = standing(x0, y0 - 0.6 * T, { extra: true, act: { type: 'idle' }, speed: 40 });
  const crowd = [];
  for (const side of [-1, 1]) for (let dx = -130; dx <= 130; dx += 15) for (const deep of [0.25, 0.85])
    crowd.push(standing(x0 + dx, y0 + side * (1.5 * T + deep * T), { extra: true, act: { type: 'stay' } }));
  street([], [e]); G.extras.push(...crowd);
  drive(4, () => tr.offRoad(e, 1 / 30, 40));
  assert.ok(!onRoad(e), `off the road: ${Math.round(e.x)},${Math.round(e.y)}`);
  restore();
});

test('a car committed to an amber (too close to stop) goes over at speed, not braked by the lights past the car ahead', () => {
  // The 3 s look at the lights further on (exitBlocked) is for a car deciding whether to go in, not one already going.
  restore();
  const y = tr.hRoads[1] + 24, m = tr.vRoads[2], stop = m - 2.5 * T - 4;
  for (const d0 of [4, 10, 16]) {
    const [c] = street([{ dx: 1, dy: 0, x: stop - d0 - LEN / 2, y, v: MAX }, { dx: 1, dy: 0, x: m + 4 * T + LEN, y, v: MAX }]);
    G.t = 0.39 * 18 + 0.001;                                    // the east-west lights just gone amber
    assert.equal(tr.lightFor('h'), 'amber');
    let slowest = Infinity;
    drive(1, () => { if (c.x - LEN / 2 < m - 1.5 * T) slowest = Math.min(slowest, c.v); });
    assert.ok(slowest > MAX - 1, `${d0} px from the line: down to ${Math.round(slowest)} going over`);
  }
  restore();
});

test('out in a junction a car goes on past those standing at its corners, but not into one walking with a shoulder in its lane', () => {
  restore();
  const road = tr.hRoads[1], m = tr.vRoads[2], g = 9.5 * 0.8;
  for (const moving of [true, false]) {
    // On the pavement just past the junction, 5 px of shoulder over the kerb: walking on east, or stood there.
    const e = standing(m + 4.1 * T, road + 1.5 * T + g - 5, { extra: true, moving, act: { type: 'go' } });
    const [c] = street([{ dx: 1, dy: 0, x: m, y: road + 24, v: 0.6 * MAX }]); G.extras.push(e);
    G.t = LIGHT.h; const y0 = e.y;
    drive(3, () => { if (moving) e.x += 1; });
    if (moving) assert.ok(e.y - y0 < 0.5, `not run aside: shoved ${(e.y - y0).toFixed(1)} px`);
    else assert.ok(c.x > m + 8 * T, `drove on past the one standing: ${Math.round(c.x - m)}`);
  }
  restore();
});

test('a passer-by stood on the head of a zebra: a resident or another passer-by on that route goes over round them, not through or stuck', async () => {
  // followPath saw only G.ents as standing on a route's point, and never let a point be skipped when the next leg
  // went over the road, even over a zebra: a passer-by walking up to it never got there; a resident walked through.
  const { crowd } = await import(S + 'crowd.js');
  restore(); street([]);
  const road = tr.hRoads[2], zx = tr.vRoads[2] + 3.5 * T;
  for (const kind of ['resident', 'extra']) {
    G.ents.length = 0; G.ents.push(p); G.extras.length = 0;
    const path = world.findPath(zx, road - 4 * T, zx, road + 4 * T, true);
    const head = path.filter(q => q.y < road - 1.5 * T).sort((a, b) => b.y - a.y)[0];
    const s = standing(head.x, head.y, { extra: true, act: { type: 'stay' } });
    G.extras.push(s);
    const w = standing(zx, road - 4 * T, { kind, extra: kind === 'extra', moving: true, facing: Math.PI / 2, act: { type: 'go' }, path, lane: 0 });
    (kind === 'extra' ? G.extras : G.ents).push(w);
    let done = false, through = 0;
    for (let i = 0; i < 15 * 30 && !done; i++) {
      G.t += 1 / 30; w.moving = true; done = world.followPath(w, 1 / 30, 40); s.moving = false; crowd(1 / 30);
      if (Math.hypot(w.x - s.x, w.y - s.y) < 15) through++;
    }
    assert.ok(done, `${kind}: over the road, not stuck at ${Math.round(w.x)},${Math.round(w.y)}`);
    assert.equal(through, 0, `${kind}: never walked through them`);
  }
  restore();
});

test('a Watcher fighting at the lane\'s edge, in and out of it, does not hold a car for good: the wait is counted down, not wiped', () => {
  // The second Chrome QA: a car stood 28 s behind a Watcher stepping in and out of its lane while it fought; each step
  // out started the car's 3 s count over.
  restore();
  const x = tr.vRoads[1], at = 650;
  const u = standing(x - 24, at, { kind: 'usher', id: 'u1' });
  const [c] = street([{ dx: 0, dy: 1, x: x - 24, y: 480 }], [u]);
  G.t = LIGHT.v;
  let k = 0;
  drive(12, () => { k++; if (c.y - c.len / 2 < at - 30) u.x = k % 39 < 30 ? x - 24 : x - 24 - 70; });     // 1 s in the lane, 0.3 s out
  assert.ok(c.y - c.len / 2 > at - 30, `crept on past them: front at ${Math.round(front(c).y)}`);
  restore();
});

test('one of the street held up by others standing at their work across the way squeezes by them, and one whose last point a workmate stands by counts it reached', async () => {
  // The browser QA and the zebra soak: a passer-by stood 21.5 s on the pavement by Iris idle at a zebra's head; another
  // forty, four residents at work across a pavement with a wall at its back; a resident half a minute 35 px short of the
  // desk a workmate stood by. Getting no nearer for 2 s, they now squeeze by (src/world.js followPath, src/crowd.js).
  const { crowd } = await import(S + 'crowd.js');
  restore(); street([]); G.inView = () => true;
  const x = tr.vRoads[2] + 7 * T, y = tr.hRoads[2] + 100, realm = G.realm, at = { x: p.x, y: p.y };
  p.away = false; p.x = x - 400; p.y = y; G.realm = 'sim';            // (the crowd moves only round Iris, in the City)
  const row = []; for (let k = -6; k <= 6; k++) row.push(standing(x, y + k * 17, { id: 'wk' + k, moving: k % 2 === 0, act: { type: 'work', phase: 'do' } }));
  G.ents.push(...row);
  const w = standing(x - 60, y, { id: 'px', extra: true, kind: 'extra', moving: true, act: { type: 'go' }, path: [{ x: x + 60, y }], lane: 0 });
  G.extras.push(w);
  let t = 0;
  for (; t < 8 && w.path.length; t += 1 / 30) { G.t += 1 / 30; world.followPath(w, 1 / 30, 40); for (const o of row) o.x = x; crowd(1 / 30); }
  assert.ok(!w.path.length, `still behind them after ${t.toFixed(1)} s, at ${Math.round(w.x - x)},${Math.round(w.y - y)}`);
  // A workmate stood between them and their desk, 18 px from it.
  street([]); p.away = false;
  const mate = standing(x + 18, y, { id: 'mate', moving: true, act: { type: 'work', phase: 'do' } });
  const r = standing(x + 35, y, { id: 'res', moving: true, act: { type: 'work', phase: 'travel' }, path: [{ x, y }], lane: -2 });
  G.ents.push(mate, r);
  let done = false; t = 0;
  const apart = () => { const dx = r.x - mate.x, dy = r.y - mate.y, d = Math.hypot(dx, dy) || .01, m = r.r + mate.r - 2; if (d < m) world.moveEntity(r, dx / d * (m - d) / 2, dy / d * (m - d) / 2); };     // (src/main.js separate: half each; the workmate steps back to the desk)
  for (; t < 8 && !done; t += 1 / 30) { G.t += 1 / 30; done = world.followPath(r, 1 / 30, 40); physics(r, 1 / 30); apart(); mate.x = x + 18; mate.y = y; }
  assert.ok(done, `never got there: ${Math.round(r.x - x)} px off after ${t.toFixed(1)} s`);
  p.x = at.x; p.y = at.y; G.realm = realm; restore(); G.inView = null;
});

test('squeezing by idle Iris at a narrow kerb never shoves her over it, and a passer-by squeezing by people slides round them, not through', async () => {
  // The review of fix round 2: a squeeze turned Iris's "does not give towards the road" off, and she was shoved 13 to
  // 17 px over the kerb with a car waiting on her; and passers-by squeezing walked through bodies (7 px apart, 4.7 s).
  const CB = await import(S + 'combat.js'), { crowd } = await import(S + 'crowd.js');
  // (src/main.js separate for one pair; the code before src/combat.js apart, for the old code.)
  const apart = CB.apart || ((a, b) => { const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || .01; if (d >= min) return; const pa = CB.holds(a, b), pb = CB.holds(b, a); if (pa && pb) return; const k = (min - d) / (pa || pb ? 1 : 2); if (!pa) world.moveEntity(a, -dx / d * k, -dy / d * k); if (!pb) world.moveEntity(b, dx / d * k, dy / d * k); });
  restore(); street([]); p.away = false;
  const realm = G.realm, at0 = { x: p.x, y: p.y }; G.realm = 'sim';
  // Pavement one tile wide for seven tiles: the road south, room only along it.
  const spots = [];
  for (let ty = 3; ty < world.H - 3 && spots.length < 4; ty++) for (let tx = 4; tx < world.W - 4 && spots.length < 4; tx++) {
    let ok = true;
    for (let k = -3; k <= 3 && ok; k++) { const x = (tx + k + .5) * T, y = (ty + .5) * T; ok = world.tileAt(tx + k, ty) !== ROAD && world.tileAt(tx + k, ty + 1) === ROAD && world.roomAt(x, y, 12) && world.roomAt(x, y - 22, 12) && !world.crossingAt(tx + k, ty + 1); }
    if (ok && !spots.some(([a, b]) => Math.abs(a - tx) < 8 && b === ty)) spots.push([tx, ty]);
  }
  assert.ok(spots.length >= 2, `only ${spots.length} narrow kerbs`);
  for (const [tx, ty] of spots) {
    const x = (tx + .5) * T, y = (ty + 1) * T - 11;
    const wk = standing(x, y - 21, { id: 'wk', act: { type: 'work', phase: 'do' } });
    const w = standing(x - 40, y - 10, { id: 'sq', moving: true, act: { type: 'travel' }, path: [{ x: x + 60, y }], lane: 0 });
    G.ents.length = 0; G.ents.push(p, wk, w);
    Object.assign(p, { x, y, vx: 0, vy: 0, kx: 0, ky: 0, moving: false });
    let done = false, over = 0, t = 0;
    for (; t < 12 && !done; t += 1 / 30) {
      G.t += 1 / 30; w.moving = true; done = world.followPath(w, 1 / 30, 40); physics(w, 1 / 30);
      for (const [a, b] of [[p, wk], [p, w], [wk, w]]) apart(a, b);
      wk.x = x; wk.y = y - 21; over = Math.max(over, Math.hypot(...tr.offKerb2(p)));
    }
    assert.ok(done, `at ${x},${y}: never got by (${t.toFixed(1)} s)`);
    assert.equal(+over.toFixed(1), 0, `at ${x},${y}: Iris shoved ${over.toFixed(1)} px over the kerb`);
  }
  // A row of people at work across open ground, Iris idle in the middle of it: round the end of it, bodies touching.
  street([]); p.away = false; G.inView = () => true;
  const x = tr.vRoads[2] + 7 * T, y = tr.hRoads[2] + 100;
  const row = []; for (let k = -6; k <= 6; k++) if (k) row.push(standing(x, y + k * 17, { id: 'rw' + k, act: { type: 'work', phase: 'do' } }));
  G.ents.push(...row); Object.assign(p, { x, y, vx: 0, vy: 0, moving: false });
  const w = standing(x - 60, y, { id: 'px', extra: true, kind: 'extra', moving: true, act: { type: 'go' }, path: [{ x: x + 60, y }], lane: 0 });
  G.extras.push(w);
  let close = 99, t = 0;
  for (; t < 12 && w.path.length; t += 1 / 30) { G.t += 1 / 30; w.moving = true; world.followPath(w, 1 / 30, 40); crowd(1 / 30); for (const o of row) o.x = x; p.x = x; p.y = y; close = Math.min(close, ...[p, ...row].map(o => Math.hypot(w.x - o.x, w.y - o.y))); }
  assert.ok(!w.path.length, `never got by (${t.toFixed(1)} s)`);
  assert.ok(close > 15, `walked through them: ${close.toFixed(1)} px between centres`);
  p.x = at0.x; p.y = at0.y; G.realm = realm; G.inView = null; restore();
});

test('a Watcher or the Warden halfway over a car when Iris goes out to the Hall lands; nothing hangs over the car and jumps', async () => {
  // The Warden waited for her return before anything else, its vault too: it hung over the car, and when she came back
  // it jumped the 194 px the car had rolled on meanwhile.
  const th = await import(S + 'things.js');
  restore();
  for (const kind of ['usher', 'registrar']) for (const rolling of [false, true]) {
    const y = tr.hRoads[2] + 24, x = tr.vRoads[1] + 6 * T;
    const [c] = street([{ dx: 1, dy: 0, x, y, v: rolling ? 2 * T : 0 }]); p.away = false;
    G.ushers.length = 0; G.registrar = null;
    const a = kind === 'usher' ? ag.spawnGuard(p, { quiet: true }) : ag.spawnKeeper();
    Object.assign(a, { x, y: y - c.wid / 2 - 12, spawnT: 0, stun: 0, path: null });
    Object.assign(p, { x, y: y + 120 });
    a.vault = th.vaultFrom(a, 0, 1, 16);
    assert.ok(a.vault, `${kind}: a vault over the car`);
    const step = () => { G.t += 1 / 30; G.wt += 1 / 30; (kind === 'usher' ? ag.updateGuard : ag.updateKeeper)(a, 1 / 30); physics(a, 1 / 30); if (rolling) c.x += c.v / 30; };
    for (let i = 0; i < 6; i++) step();
    const realm = G.realm; p.away = true; G.realm = 'real';
    for (let i = 0; i < 90; i++) step();
    const at = `${kind}${rolling ? ', the car rolling' : ''}`;
    assert.ok(!a.vault, `${at}: still over the car 3 s after she went out`);
    p.away = false; G.realm = realm;
    let jump = 0; for (let i = 0; i < 30; i++) { const ax = a.x, ay = a.y; step(); jump = Math.max(jump, Math.hypot(a.x - ax, a.y - ay)); }
    assert.ok(jump < 20, `${at}: jumped ${jump.toFixed(1)} px in a frame when she came back`);
    G.ushers.length = 0; G.registrar = null;
  }
  restore();
});

// The rerun's soak (corner, seed 9): a car stopped past its stop line on the zebra, for someone crossing, crawled on
// into the junction once they were by, just as a car on the other road came through on its green, into its side.
// The one on its green only looked for a car inside the box. It looks out to the zebras too.
test('a car stopped on a zebra past its stop line is let clear of the junction before one on the other road comes through', () => {
  const jx = tr.vRoads[2], jy = tr.hRoads[2], LANE = 0.75 * T, stop = jx - 2.5 * T - 4;
  const box = c => [(c.dx ? c.len : c.wid) / 2, (c.dx ? c.wid : c.len) / 2];
  for (const past of [6, 14, 24]) for (const far of [5, 6, 7, 8, 9, 10]) {
    const [a, b] = street([{ dx: 1, dy: 0, x: stop + past - LEN / 2, y: jy + LANE, v: 0 }, { dx: 0, dy: 1, x: jx - LANE, y: jy - far * T, v: MAX }]);
    G.t = LIGHT.v; let worst = 0;
    drive(4, () => {
      const [ax, ay] = box(a), [bx, by] = box(b);
      worst = Math.max(worst, Math.max(0, Math.min(a.x + ax, b.x + bx) - Math.max(a.x - ax, b.x - bx)) * Math.max(0, Math.min(a.y + ay, b.y + by) - Math.max(a.y - ay, b.y - by)));
    });
    assert.equal(Math.round(worst), 0, `${past} px past its line, the other ${far} tiles off: they overlapped`);
  }
  street();
});

/* ---------- fix round 4: the squeeze's clocks ---------- */

// The review of round 3: the pass through was called `ghost`, the name combat.js and player.js already read as "not to
// be hit", and its count down left a hair under zero (truthy): a resident who had once passed through someone stayed
// unhittable for good, and a Watcher's blows never took hold of them.
test('passing through someone for a moment leaves nobody unhittable: the count ends at exactly nothing', async () => {
  restore();
  const CB = await import(S + 'combat.js');
  const a = G.residents.find(r => !r.authored && !r.kin && r.alive && !r.bot);
  let spot = null;
  for (let ty = 5; ty < world.H - 5 && !spot; ty++) for (let tx = 5; tx < world.W - 5 && !spot; tx++) { const x = (tx + .5) * T, y = (ty + .5) * T; if (world.roomAt(x, y, 14) && world.roomAt(x + 60, y, 14) && world.tileAt(tx, ty) !== ROAD && world.tileAt(tx + 1, ty) !== ROAD) spot = { x, y }; }
  Object.assign(a, { x: spot.x, y: spot.y, path: [{ x: spot.x + 200, y: spot.y }, { x: spot.x + 210, y: spot.y }], moving: true, act: { type: 'goto', phase: 'travel' }, squeeze: 0, prog: null, dazed: false, awake: false });
  let passed = false;
  for (let i = 0; i < 300; i++) { G.t += 1 / 30; G.wt += 1 / 30; world.followPath(a, 1 / 30, 40); a.x = spot.x; a.y = spot.y; passed = passed || a.passT > 0 || !!a.ghost; }      // wedged
  assert.ok(passed, 'wedged, they were let through for a moment');
  a.path = null; a.moving = false; a.act = { type: 'idle', t: 9 };
  for (let i = 0; i < 90; i++) { G.t += 1 / 30; G.wt += 1 / 30; ag.updateResident(a, 1 / 30); a.x = spot.x; a.y = spot.y; }
  assert.ok(!a.ghost, `still unhittable: ghost ${a.ghost}`);
  assert.ok(!(a.passT > 0) && !(a.passT < 0), `pass through left at ${a.passT}`);
  // A Watcher's blow on them, awake now, takes hold.
  ag.wake(a);
  const u = ag.spawnGuard(a); Object.assign(u, { x: a.x - 20, y: a.y, spawnT: 0, stun: 0, kx: 0, ky: 0, facing: 0 }); u.target = a;
  CB.startAttack(u, 'usher', 0); u.atk.t = 0; for (let i = 0; i < 40; i++) CB.updateAttack(u, 1 / 60);
  assert.ok(a.grab && a.grab.u === u, 'the Watcher took hold of them');
  a.grab = null; u.grabbing = null; u.alive = false; G.ushers.length = 0; G.ents = G.ents.filter(e => e !== u);
  a.awake = false; a.dazed = false;
  restore();
});

// And the squeeze ran down only while a route was walked: waiting at a kerb, in a chat, dazed, it stayed on, and they
// went on sliding round idle Iris beside them, pushed about, maybe onto the road.
test('a squeeze runs down while they stand, and nobody standing slides round Iris', async () => {
  restore();
  const CB = await import(S + 'combat.js');
  const a = G.residents.find(r => !r.authored && !r.kin && r.alive && !r.bot);
  const x = home.door.x + 40, y = home.door.y + 40;
  Object.assign(p, { x, y, vx: 0, vy: 0, moving: false, kx: 0, ky: 0, away: false });
  Object.assign(a, { x: x + 12, y, path: null, moving: false, squeeze: 3, act: { type: 'idle', t: 99 }, dazed: false });
  // Pressed against her again and again (a crowd at the kerb): pushed straight out each time, never slid round her.
  let side = 0;
  for (let i = 0; i < 30; i++) { a.x = x + 12; a.y = y; CB.apart(a, p); side += Math.abs(a.y - y); }
  assert.ok(side < 1, `stood still, slid ${side.toFixed(1)} px round her`);
  for (let i = 0; i < 150; i++) { G.t += 1 / 30; G.wt += 1 / 30; ag.updateResident(a, 1 / 30); a.act.t = 99; a.path = null; }
  assert.ok(!(a.squeeze > 0), `squeeze still ${a.squeeze} after 5 s standing`);
  restore();
});


// A passer-by walking along the pavement on a line a few pixels off the kerb (a straight leg from where they stood
// to a point along it): eased back onto the pavement as they go. (zebra soak, seed 7: a car waited a whole green on a
// file of them along the kerb's edge, each with a shoulder in its lane.)
test('one walking along the kerb with a shoulder over it is eased back onto the pavement as they go', () => {
  restore();
  const a = G.residents.find(r => !r.authored && !r.kin && r.alive && !r.bot);
  let tried = 0;
  for (let ty = 3; ty < world.H - 3 && tried < 6; ty++) for (let tx = 3; tx < world.W - 12 && tried < 6; tx++) {
    let ok = true;
    for (let k = 0; k < 9 && ok; k++) ok = world.tileAt(tx + k, ty) !== ROAD && world.tileAt(tx + k, ty - 1) === ROAD && world.roomAt((tx + k + .5) * T, ty * T + 12, 10);
    if (!ok) continue;
    tried++;
    const y = ty * T + 4;                       // a line 4 px off the kerb: half a body over it
    Object.assign(a, { x: (tx + .5) * T, y, lane: 0, path: [{ x: (tx + 8.5) * T, y: y + 1 }], moving: true, squeeze: 0, prog: null });
    const g = world.girth(a);
    for (let i = 0; i < 60 && a.path.length; i++) world.followPath(a, 1 / 30, 40);
    assert.ok(a.y - g >= ty * T - 0.5, `at ${tx},${ty}: still ${(ty * T - (a.y - g)).toFixed(1)} px over the kerb after 2 s`);
    tx += 12;
  }
  assert.ok(tried >= 3, `only ${tried} kerbs tried`);
  restore();
});

// Two Shades after Iris pressed together in a gap one body wide (watchers soak, seed 6: between a lamp post and a
// building's corner): each pushed the other back half the way, and both stood five seconds. The nearer goes on.
test('two Watchers after the same one, pressed together: the nearer holds its ground, the other gives way', async () => {
  restore();
  const CB = await import(S + 'combat.js');
  const x = home.door.x + 40, y = home.door.y + 60;
  Object.assign(p, { x, y: y + 60, away: false });
  const a = G.residents.find(r => !r.authored && !r.kin && r.alive && !r.bot);
  const u1 = ag.spawnGuard(a, { quiet: true }), u2 = ag.spawnGuard(a, { quiet: true });
  Object.assign(u1, { x, y: y + 4, target: p, spawnT: 0 }); Object.assign(u2, { x: x + 4, y: y - 8, target: p, spawnT: 0 });
  const x1 = u1.x, y1 = u1.y;
  CB.apart(u1, u2);
  assert.ok(Math.hypot(u1.x - x1, u1.y - y1) < 0.01, `the nearer was pushed back ${Math.hypot(u1.x - x1, u1.y - y1).toFixed(1)} px`);
  assert.ok(Math.hypot(u2.x - u1.x, u2.y - u1.y) >= u1.r + u2.r - 2.01, 'the other made room');
  for (const u of [u1, u2]) u.alive = false; G.ushers.length = 0; G.ents = G.ents.filter(e => e !== u1 && e !== u2);
  restore();
});

// A car caught in a junction at the change of the lights, stopped short of the zebra on the far side: those waiting
// there to cross on their green let it clear first. (zebra soak, seed 10: they walked out in front of it, one after
// another, and held it in the box, and the other road's cars behind it, for a whole green: 26 s.)
test('people waiting at a zebra let a car stopped in the junction clear it before they cross in front of it', () => {
  restore();
  const jx = tr.vRoads[2], jy = tr.hRoads[2], LANE = 0.75 * T, ty = Math.floor(jy / T);
  let zx = null;
  for (let tx = Math.floor(jx / T) + 1; tx < Math.floor(jx / T) + 6 && zx === null; tx++) if (world.crossingAt(tx, ty)) zx = (tx + .5) * T;
  assert.ok(zx !== null, 'a zebra over the road past the junction');
  let top = ty; while (world.tileAt(Math.floor(zx / T), top - 1) === ROAD) top--;
  const a = G.residents.find(r => !r.authored && !r.kin && r.alive && !r.bot);
  Object.assign(a, { x: zx, y: top * T - 12, moving: false, kerbT: 0 });
  const n = { x: zx, y: jy + 3 * T };
  G.t = LIGHT.v;                                                       // the cross road's green: theirs to cross
  street([{ dx: 1, dy: 0, x: jx, y: jy + LANE, v: 0 }]);
  assert.equal(tr.kerbWait(a, n), true, 'stepped out in front of the car in the box');
  street([{ dx: 1, dy: 0, x: jx - 8 * T, y: jy + LANE, v: 0 }]);        // one waiting back at its line: across they go
  assert.equal(tr.kerbWait(a, n), false, 'waited on a car at its stop line');
  restore();
});

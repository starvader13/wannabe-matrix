// Batch B, the woken who follow Iris and the people she stands among: no more than two woken at once, a lost one
// waits in a doorway rather than tagging on whenever she passes, they keep close behind her at her pace, a light bump
// does not part held hands, and nobody walks through her or shoves her along a narrow kerb. Trailing someone (Tobiah
// after Ines) goes by the zebras.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const CB = await import(S + 'combat.js'), { physics } = CB;
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');
const R = await import(S + 'reactions.js');
const tr = await import(S + 'traffic.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.realm = 'sim'; G.act = 1; G.is3d = true;
tr.initTraffic();
const p = G.player, dt = 1 / 30, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const plain = () => G.residents.filter(r => !r.authored && !r.kin && !r.bot && r.alive && !r.awake && !r.dazed);
const T = world.T, tileOf = e => world.tileAt(Math.floor(e.x / T), Math.floor(e.y / T));
const open = (() => { for (let y = 200; y < world.PH - 200; y += 32) for (let x = 200; x < world.PW - 200; x += 32) if ([[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => world.walkPx(x + dx, y + dy))) return { x, y }; })();
function frame(each) {
  G.t += dt; G.wt += dt;
  if (each) each();
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
  pe.updateStand(dt);
}
const run = (secs, each) => { for (let i = 0; i < secs / dt; i++) frame(each); };
const quiet = () => { for (const u of G.ushers) { u.alive = false; u.leaving = true; } G.ushers.length = 0; G.stand = null; G.dialog = null; };
function walker(i = 0, at = { x: open.x + 30, y: open.y }) {
  quiet();
  const a = plain()[i];
  put(a, at);
  pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a);
  a.steady = a.follow = true; a.stay = false; a.insideT = 0; a.hp = a.maxHp; a.lostWait = false;
  return a;
}
const asleep = a => { a.dazed = a.awake = a.steady = a.follow = a.stay = false; a.lostWait = false; a.act = { type: 'idle', t: 2 }; };

test('no new wake while two woken are still inside with her; the reason is on the wake option', () => {
  put(p, open);
  const a = walker(0), b = walker(1, { x: open.x - 30, y: open.y });
  const c = plain()[0];
  put(c, { x: open.x, y: open.y + 30 }); pe.addDoubt(c, 3 - (c.doubt | 0), 'test');
  assert.match(pe.wakeBlock(c), /walk out the 2 you woke first/);
  pe.residentMenu(c);
  for (let i = 0; i < 10 && G.dialog && !G.dialog.options; i++) { const d = G.dialog; if (d.idx < d.pages.length - 1) d.idx++; else { G.dialog = null; d.onEnd?.(); } }
  const w = G.dialog?.options?.find(o => /^Wake/.test(o.label));
  assert.ok(w && w.disabled && /walk out the 2/.test(w.note), `the wake option is shut, with the reason: ${w && w.note}`);
  G.dialog = null;
  asleep(b);
  assert.equal(pe.wakeBlock(c), '', 'one inside: free to wake another');
  asleep(a);
});

test('a lost follower makes for a doorway and waits there: passing by does not pick them up, coming right up does', () => {
  put(p, open);
  const a = walker(0);
  // Iris far off, long enough to lose them.
  // (Far enough that they cannot close it in the grace: they run after her at up to 2.6 times their walk.)
  let far = null; for (let y = 100; y < world.PH - 100; y += 32) for (let x = 100; x < world.PW - 100; x += 32) if (world.walkPx(x, y) && (!far || dist({ x, y }, a) > dist(far, a))) far = { x, y };
  assert.ok(dist(far, a) > 1400, 'somewhere far off');
  put(p, far);
  run(ag.FOLLOW.grace + 1);
  assert.ok(a.lostWait && a.stay && !a.follow, 'lost, and waiting');
  run(8);
  if (a.waitAt) assert.ok(dist(a, a.waitAt) < 14, `at the doorway (${dist(a, a.waitAt).toFixed(0)} px off it)`);
  // She walks past 200 px off: they stay.
  const at = { x: a.x, y: a.y };
  for (const s of [{ x: a.x + 200, y: a.y }, { x: a.x, y: a.y + 200 }, { x: a.x - 200, y: a.y }, { x: a.x, y: a.y - 200 }]) if (world.walkPx(s.x, s.y)) { put(p, s); break; }
  run(3);
  assert.ok(a.lostWait && !a.follow && dist(a, at) < 4, 'passing by within 350 px does not pick them up');
  // She comes right up to them.
  put(p, { x: a.x + 30, y: a.y });
  run(0.5);
  assert.ok(!a.lostWait && a.follow && !a.stay, 'right up to them: they come');
  asleep(a);
});

test('the woken keep close behind her at her pace: on average well under 90 px back while she jogs', () => {
  // A long straight stretch of pavement.
  let line = null;
  for (let y = 100; y < world.PH - 100 && !line; y += 8) for (let x = 100; x < world.PW - 700 && !line; x += 32) {
    let ok = true; for (let k = 0; k <= 640 && ok; k += 8) ok = world.walkPx(x + k, y) && world.walkPx(x + k, y - 14) && world.walkPx(x + k, y + 14);
    if (ok) line = { x, y };
  }
  assert.ok(line, 'a straight stretch to jog along');
  put(p, line);
  const a = walker(0, { x: line.x - 40, y: line.y });
  const v = 87;                                             // her jog (src/player.js: .62 of her 140)
  let sum = 0, n = 0, worst = 0;
  run(7, () => { p.x += v * dt; p.vx = v; p.vy = 0; p.moving = true; p.facing = 0; if (G.t > 0) { const d = dist(a, p); if (n++ > 60) { sum += d; worst = Math.max(worst, d); } } });
  p.vx = 0; p.moving = false;
  const avg = sum / (n - 61);
  assert.ok(avg < 90, `trailed ${avg.toFixed(0)} px on average (worst ${worst.toFixed(0)})`);
  assert.ok(worst < 130, `worst ${worst.toFixed(0)} px`);
  asleep(a);
});

test('a light bump into a wall keeps hold of the hand; a fall lets go. Out of a doorway by the hand waits out the hide cooldown', () => {
  put(p, open);
  const a = walker(0, { x: open.x + 20, y: open.y });
  assert.ok(pe.takeHand(a));
  R.wallImpact(p, 1, 0, false);
  frame();
  assert.equal(p.hand, a, 'still holding hands after a light bump');
  p.reaction = null;
  R.wallImpact(p, 1, 0, true);
  frame();
  assert.equal(p.hand, null, 'knocked off her feet: the hands part');
  p.reaction = null; p.stun = 0; p.kx = p.ky = 0;
  // Hidden in a doorway, then taken by the hand: the same cooldown as any other way out.
  put(p, open); put(a, { x: open.x + 20, y: open.y });
  a.hidden = 5; a.stay = true; a.hideCd = 0;
  assert.ok(pe.takeHand(a));
  assert.equal(a.hideCd, pe.ESC.hideCd, 'the hide cooldown starts');
  pe.dropHand(); asleep(a);
});

test('nobody shoves idle Iris along the pavement more than a jostle', () => {
  put(p, open); p.vx = p.vy = 0; p.moving = false; p.kx = p.ky = 0; p.restAt = { x: p.x, y: p.y };
  const r = plain()[3];
  put(r, { x: open.x + 14, y: open.y }); r.moving = true; r.facing = Math.PI;
  const x0 = p.x, y0 = p.y;
  for (let i = 0; i < 60; i++) { r.x -= 1.5; r.moving = true; CB.apart(r, p, dt); }
  assert.ok(Math.hypot(p.x - x0, p.y - y0) < 6, `Iris was shoved ${Math.hypot(p.x - x0, p.y - y0).toFixed(1)} px`);
});

test('trailing someone over a road goes by the zebra, not straight across the lanes', () => {
  // Two pavement spots straight across a road from each other, away from any zebra.
  let pair = null;
  for (let ty = 3; ty < world.H - 6 && !pair; ty++) for (let tx = 3; tx < world.W - 3 && !pair; tx++) {
    if (world.tileAt(tx, ty) !== world.PAVE || world.tileAt(tx, ty + 1) !== world.ROAD) continue;
    let k = 1; while (world.tileAt(tx, ty + k) === world.ROAD) k++;
    if (k > 5 || world.tileAt(tx, ty + k) !== world.PAVE) continue;
    let zebra = false; for (let dx = -3; dx <= 3; dx++) for (let j = 1; j < k; j++) if (world.crossingAt(tx + dx, ty + j)) zebra = true;
    if (zebra) continue;
    const a = { x: (tx + .5) * T, y: (ty + .3) * T }, b = { x: (tx + .5) * T, y: (ty + k + .7) * T };
    if (world.roomAt(a.x, a.y, 10) && world.roomAt(b.x, b.y, 10) && dist(a, b) < 150) pair = { a, b };
  }
  assert.ok(pair, 'a road to trail someone over');
  const [f, o] = [plain()[4], plain()[5]];
  put(f, pair.a); put(o, pair.b); o.act = { type: 'idle', t: 99 }; put(p, { x: 60, y: 60 });
  f.act = { type: 'follow', other: o, t: 20, age: 0, phase: 'travel' };
  let lanes = 0;
  run(12, () => { o.x = pair.b.x; o.y = pair.b.y; o.act = { type: 'idle', t: 99 }; if (f.act.type === 'follow' && tileOf(f) === world.ROAD && !world.crossingAt(Math.floor(f.x / T), Math.floor(f.y / T))) lanes += dt; });
  assert.ok(lanes < 0.5, `${f.name} walked ${lanes.toFixed(1)} s out in the lanes`);
});

test('on the walk out at her full run (as in any fight), even the slowest walker keeps close: no 250-350 px gaps', () => {
  quiet();
  const tower = world.plaza.tower, exit = { x: tower.x - 58, y: tower.y }, avgs = [];
  let peak = 0;
  for (const [k, h] of world.places.home.slice(0, 4).entries()) {
    const a = walker(k, { x: h.door.x - 30, y: h.door.y + 8 });
    a.speed = 35;
    put(p, { x: h.door.x, y: h.door.y + 8 });
    p.path = world.findPath(p.x, p.y, exit.x, exit.y);
    let sum = 0, n = 0, t = 0;
    while (p.path && p.path.length && t < 60) {
      t += dt;
      frame(() => { const x0 = p.x, y0 = p.y; world.followPath(p, dt, 140); p.vx = (p.x - x0) / dt; p.vy = (p.y - y0) / dt; p.moving = true; });
      if (t > 2) { const d = dist(a, p); sum += d; n++; peak = Math.max(peak, d); }
    }
    if (n) avgs.push(sum / n);
    asleep(a);
  }
  p.vx = p.vy = 0; p.moving = false; p.path = null;
  const mean = avgs.reduce((s, x) => s + x, 0) / avgs.length;
  assert.ok(mean < 90, `trailed ${mean.toFixed(0)} px on average (${avgs.map(x => x.toFixed(0)).join(', ')})`);
  assert.ok(peak < 170, `at most ${peak.toFixed(0)} px back`);
});

test('put back to sleep, nobody is left waiting for her at a doorway (lostWait cleared)', () => {
  const a = walker(5);
  a.lostWait = true; a.waitAt = { x: a.x, y: a.y }; a.stay = true;
  ag.resettle(a);
  assert.equal(a.lostWait, false); assert.equal(a.waitAt, null);
});

test('a woken one left standing out in the road (a freeing kick by the kerb) steps back to the pavement', () => {
  quiet();
  let spot = null;
  for (let y = 100; y < world.PH - 100 && !spot; y += 16) for (let x = 100; x < world.PW - 100 && !spot; x += 16)
    if (world.tileAt(Math.floor(x / T), Math.floor(y / T)) === world.ROAD && world.tileAt(Math.floor(x / T), Math.floor((y - 26) / T)) !== world.ROAD && !world.crossingAt(Math.floor(x / T), Math.floor(y / T))) spot = { x, y };
  const a = walker(6, spot);
  a.stay = true;                                            // told to wait (or not yet steady): they stand where they are
  put(p, { x: spot.x + 300, y: spot.y - 60 });
  tr.cars.length = 0;
  run(6);
  assert.notEqual(tileOf(a), world.ROAD, `still out in the road at ${Math.round(a.x)},${Math.round(a.y)}`);
  asleep(a);
});

// Iris's blow that frees someone from a Watcher's grip, at the kerb (src/combat.js land, holds). The review of the
// second fix round: the blow carried the one freed as far as the blow sent the Watcher, 15 to 86 px (a palm), out into
// the road; with a car stood there it counted as a slam (the grip had left the Watcher's name on them: 16 hp, and the
// Watcher took hold again). And a Watcher flying from any blow ploughed any resident it met twice as far, into the road.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
console.error = () => {};
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const CB = await import(S + 'combat.js');
const tr = await import(S + 'traffic.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = makePlayer(home.door.x, home.door.y + 6, home); G.player = p; G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.realm = 'sim'; G.act = 1; G.is3d = true; tr.initTraffic(0);
const { T, ROAD, tileAt, moveEntity } = world;
const onRoad = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
// A kerb: pavement with the road (no zebra) just south of it, and room to stand on it.
let kerb = null;
for (let ty = 4; ty < world.H - 4 && !kerb; ty++) for (let tx = 6; tx < world.W - 6 && !kerb; tx++)
  if (tileAt(tx, ty) !== ROAD && tileAt(tx, ty + 1) === ROAD && !world.crossingAt(tx, ty + 1) && world.roomAt((tx + .5) * T, (ty + 1) * T - 12, 10) && world.roomAt((tx + .5) * T, (ty + 1) * T - 32, 11) && world.roomAt((tx + .5) * T, (ty + 1) * T - 58, 11)) kerb = [tx, ty];
const x = (kerb[0] + .5) * T, ky = (kerb[1] + 1) * T;

test('the blow that frees someone at the kerb carries them a step at most, never into the road or a car, and leaves no slam', () => {
  const used = new Set();
  for (const kind of ['jab', 'cross', 'round', 'flykick', 'palm']) for (const withCar of [false, true]) {
    for (const u of G.ushers) u.alive = false; G.ushers.length = 0; G.floaters.length = 0;
    const a = G.residents.find(r => !r.authored && !r.kin && r.alive && !used.has(r)); used.add(a); a.grab = null; a.away = false;
    pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a); a.hp = a.maxHp;
    Object.assign(a, { x, y: ky - 12, kx: 0, ky: 0, stun: 0, path: null, moving: false });
    const u = ag.spawnGuard(a); Object.assign(u, { x, y: a.y - 18, kx: 0, ky: 0, spawnT: 0, stun: 0 });
    CB.hooks.onHit(u, a); a.lastHitBy = u;                   // its hands on them, as its own blow landing does
    CB.interrupt(p); Object.assign(p, { x, y: u.y - 26, ko: 0, dodge: null, kx: 0, ky: 0, facing: Math.PI / 2, iframes: 0, stun: 0 });
    tr.cars.length = 0;
    if (withCar) tr.cars.push({ id: 'cz', kind: 'sedan', len: 3 * T, wid: 1.1 * T, v: 0, stopT: 5, roll: 0, hurt: 0, hurtT: -99, dx: 1, dy: 0, x, y: ky + 0.75 * T - 2 });
    assert.ok(a.grab && u.grabbing === a, `${kind}: held`);
    const hp0 = a.hp, y0 = a.y;
    CB.startAttack(p, kind, Math.PI / 2); p.atk.t = 0; CB.updateAttack(p, 1 / 60);
    let far = 0; for (let i = 0; i < 60; i++) { G.t += 1 / 60; CB.physics(a, 1 / 60); CB.physics(u, 1 / 60); far = Math.max(far, a.y - y0); }
    const at = `${kind}${withCar ? ', a car stood there' : ''}`;
    assert.ok(!a.grab, `${at}: freed`);
    assert.ok(far <= 14, `${at}: carried ${far.toFixed(1)} px`);
    assert.ok(!onRoad(a.x, a.y + world.girth(a)), `${at}: out in the road`);
    assert.equal(hp0 - a.hp, 0, `${at}: hurt ${hp0 - a.hp}`);
    assert.ok(!G.floaters.some(f => f.owner === a && f.text === 'SLAM'), `${at}: slammed into the car`);     // (the Watcher may: it was struck)
    u.alive = false; G.ents = G.ents.filter(e => e !== u); G.ushers.length = 0; tr.cars.length = 0;
  }
});

test('a Watcher flying from a blow into a bystander at the kerb shoves them no further than body against body', () => {
  // (The one just freed does not stop it dead: that is theirs alone, and only while the daze lasts.)
  const { holds } = CB;
  const separate = () => {
    const es = G.ents.filter(e => e.alive && !e.away);
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
      const a = es[i], b = es[j], dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || .01;
      if (d >= min) continue;
      const pa = holds(a, b), pb = holds(b, a); if (pa && pb) continue;
      const push = (min - d) / (pa || pb ? 1 : 2);
      if (!pa) moveEntity(a, -dx / d * push, -dy / d * push); if (!pb) moveEntity(b, dx / d * push, dy / d * push);
    }
  };
  p.away = true;
  for (const knock of [430, 720]) {
    for (const r of G.residents) r.away = true;
    const a = G.residents[1]; Object.assign(a, { away: false, grab: null, x, y: ky - 11, kx: 0, ky: 0, moving: false, act: { type: 'idle', t: 9 } });
    const u = ag.spawnGuard(a); Object.assign(u, { x, y: a.y - 20, kx: 0, ky: knock, spawnT: 0, stun: 0.5 });
    const y0 = a.y;
    for (let i = 0; i < 30; i++) { G.t += 1 / 60; CB.physics(u, 1 / 60); CB.physics(a, 1 / 60); separate(); }
    // Shared half and half, as any two bodies: about half what the Watcher itself was sent.
    assert.ok(a.y - y0 < knock / 15, `knock ${knock}: the bystander was shoved ${(a.y - y0).toFixed(1)} px`);
    u.alive = false; G.ents = G.ents.filter(e => e !== u); G.ushers.length = 0;
  }
  for (const r of G.residents) r.away = false; p.away = false;
});

// The Chrome QA of the second fix round: the Watcher's own knock from the freeing blow was weaker than a plain hit on
// the same Watcher, 4.8 to 15.2 px against 14.6 to 19.5. Every blow, from straight into the one held round to the side.
const sepAll = () => {
  const es = G.ents.filter(e => e.alive && !e.away);
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j];
    if (CB.apart) { CB.apart(a, b); continue; }
    const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || .01;
    if (d >= min) continue;
    const pa = CB.holds(a, b), pb = CB.holds(b, a); if (pa && pb) continue;
    const push = (min - d) / (pa || pb ? 1 : 2);
    if (!pa) moveEntity(a, -dx / d * push, -dy / d * push); if (!pb) moveEntity(b, dx / d * push, dy / d * push);
  }
};
let nth = 0;
// Iris's blow on a Watcher at (X, Y), from the side `ang` turns her round to (0: straight through it into the one it
// holds, beyond it at (hx, hy)). How far it goes, and whether it let go.
function blow(kind, X, Y, hx, hy, ang, grab) {
  for (const u of G.ushers) u.alive = false; G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher');
  for (const r of G.residents) r.away = true;
  const a = G.residents[nth++ % 25]; a.away = !grab; a.grab = null;
  pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a); a.hp = a.maxHp;
  Object.assign(a, { x: hx, y: hy, kx: 0, ky: 0, stun: 0, path: null, moving: false });
  const u = ag.spawnGuard(a); Object.assign(u, { x: X, y: Y, kx: 0, ky: 0, spawnT: 0, stun: 0, poise: 0 });
  if (grab) { CB.hooks.onHit(u, a); a.lastHitBy = u; }
  const l = Math.hypot(hx - X, hy - Y), fx = (hx - X) / l, fy = (hy - Y) / l;               // towards the one held
  const bx = -(fx * Math.cos(ang) - fy * Math.sin(ang)), by = -(fx * Math.sin(ang) + fy * Math.cos(ang));
  CB.interrupt(p); Object.assign(p, { x: X + bx * 26, y: Y + by * 26, ko: 0, dodge: null, kx: 0, ky: 0, iframes: 0, stun: 0, away: false });
  CB.startAttack(p, kind, Math.atan2(-by, -bx)); p.atk.t = 0;
  let far = 0;
  for (let i = 0; i < 45; i++) { G.t += 1 / 60; CB.updateAttack(p, 1 / 60); CB.physics(a, 1 / 60); CB.physics(u, 1 / 60); CB.physics(p, 1 / 60); sepAll(); far = Math.max(far, Math.hypot(u.x - X, u.y - Y)); }
  const r = { far, held: !!grab && !!a.grab, took: grab ? u.grabbing === null : null };
  for (const r2 of G.residents) r2.away = false;
  return r;
}

test('the blow that frees someone sends the Watcher at least as far as the same blow on it standing free, every blow, every side', () => {
  const pl = world.plaza;
  for (const kind of ['jab', 'cross', 'round', 'flykick', 'palm']) for (const ang of [0, 0.5, 1, 1.6, 2.4]) {
    const f = blow(kind, pl.x, pl.y, pl.x, pl.y + 18, ang, true), n = blow(kind, pl.x, pl.y, pl.x, pl.y + 18, ang, false);
    assert.ok(!f.held, `${kind} from ${ang}: still held`);
    assert.ok(f.far >= n.far - 0.5, `${kind} from ${ang}: ${f.far.toFixed(1)} px off the one it held, ${n.far.toFixed(1)} standing free`);
  }
});

// The same QA: one grab started 36 px apart, against the usual 18.5. The Watcher had struck across a tree or a bench and
// taken hold over it, and its step in was into the furniture: there it stood, and Iris's blow that freed them drove it
// into the furniture too (4.8 px for a blow that sends it 19.5). It comes round to them first.
test('a Watcher sent after someone awake with a tree between them comes round it, takes hold body to body, and the freeing blow sends it as far as any', () => {
  world.layStreetSolids();
  let tried = 0;
  for (const s of world.solidList) {
    if (!s.tree || tried >= 6) continue;
    const g = (s.r || 6) + 12, ax = s.x, ay = s.y - g, gx = s.x, gy = s.y + g;
    if (!world.openAt(ax, ay, 11) || !world.openAt(gx, gy, 11) || world.legClear({ x: ax, y: ay }, { x: gx, y: gy }, 9)) continue;
    if (!world.openAt(ax - 26, ay, 11) || !world.openAt(gx - 26, gy, 11) || !world.openAt(ax - 26, s.y, 11)) continue;       // room to come round one side
    tried++;
    for (const u of G.ushers) u.alive = false; G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher');
    for (const r of G.residents) r.away = true;
    const a = G.residents[nth++ % 25]; a.away = false; a.grab = null; pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a);
    Object.assign(a, { x: ax, y: ay, kx: 0, ky: 0, stun: 0, path: null, moving: false, act: { type: 'idle', t: 99 } });
    const u = ag.spawnGuard(a); Object.assign(u, { x: gx, y: gy, kx: 0, ky: 0, spawnT: 0, stun: 0, target: a });
    p.away = true;
    let t = 0, at = null;
    for (; t < 8 && !(at !== null && t > at + 0.4); t += 1 / 60) {
      G.t += 1 / 60; ag.updateGuard(u, 1 / 60); CB.updateAttack(u, 1 / 60); CB.physics(u, 1 / 60); CB.physics(a, 1 / 60); sepAll();
      if (a.grab && at === null) at = t;
    }
    const apart = Math.hypot(u.x - a.x, u.y - a.y);
    for (const r of G.residents) r.away = false; p.away = false;
    assert.ok(a.grab, `tree at ${s.x.toFixed(0)},${s.y.toFixed(0)}: no hold in 8 s`);
    assert.ok(apart < 20, `tree at ${s.x.toFixed(0)},${s.y.toFixed(0)}: held ${apart.toFixed(1)} px apart`);
    assert.ok(world.legClear(u, a, 2), `tree at ${s.x.toFixed(0)},${s.y.toFixed(0)}: held across it`);
    // Then Iris's blow, straight through it into the one it holds, against the same blow on it standing free.
    const X = u.x, Y = u.y, hx = a.x, hy = a.y;
    for (const kind of ['jab', 'cross']) {
      const f = blow(kind, X, Y, hx, hy, 0, true), n = blow(kind, X, Y, hx, hy, 0, false);
      assert.ok(f.far >= n.far - 0.5, `tree at ${s.x.toFixed(0)},${s.y.toFixed(0)}, ${kind}: ${f.far.toFixed(1)} px off the one it held, ${n.far.toFixed(1)} standing free`);
    }
  }
  assert.ok(tried >= 3, `only ${tried} trees tried`);
});

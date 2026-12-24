// Batch B, the street in a fight (src/panic.js, src/extras.js, src/agents.js scatterStep and reinforce): the whole
// street runs from a real fight, residents too, ducks into doorways and comes back once it is quiet; a punch at nothing
// empties nothing; and Control reaches for bystanders round the fight, with a tell first, a cap and a wait.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 7; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, hooks, startAttack, updateAttack } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const ex = await import(S + 'extras.js');
const tr = await import(S + 'traffic.js');
const q = await import(S + 'quality.js');
const { crowd } = await import(S + 'crowd.js');
const { stir } = await import(S + 'mind/senses.js');
const M = await import(S + 'mind/index.js');
const { resetPanic, doorAway, PANIC } = await import(S + 'panic.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.is3d = true; G.realm = 'sim'; G.control = 'wren'; G.act = 1;
q.setQuality('high'); q.setSaver('off');
G.inView = (x, y) => Math.abs(x - G.player.x) < 520 && Math.abs(y - G.player.y) < 340;
tr.initTraffic();
const p = G.player, dt = 1 / 30;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const onRoad = e => world.tileAt(Math.floor(e.x / world.T), Math.floor(e.y / world.T)) === world.ROAD;
// A wide-open pavement spot: the plaza's edge, well clear of the roads.
const open = (() => { for (let y = 200; y < world.PH - 200; y += 32) for (let x = 200; x < world.PW - 200; x += 32) if ([[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => world.walkPx(x + dx, y + dy))) return { x, y }; })();
const plain = () => G.residents.filter(r => !r.authored && !r.kin && !r.bot && r.alive && !r.awake && !r.dazed);
function frame(each) {
  G.t += dt; G.wt += dt;
  if (each) each();
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
  tr.updateTraffic(dt);
  ex.updateExtras(dt); crowd(dt);
  ag.updateTally(dt);
  p.hp = 100; p.ko = 0; p.stun = 0;
}
const run = (secs, each) => { for (let i = 0; i < secs / dt; i++) frame(each); };
function calm() {
  for (const u of G.ushers) { if (u.host) { u.host.away = false; } u.alive = false; }
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.alive); G.heat.clear(); G.dialog = null; G.registrar = null; G.stand = null;
  for (const r of G.residents) { r.turning = null; }
  ag.resetReinforce();
}
// A fresh street: no fight remembered, the passers-by made again.
function fresh() { calm(); resetPanic(); for (const r of G.residents) { r.act = { type: 'idle', t: 2 }; r.target = null; r.alarm = null; } ex.clearExtras(); ex.EX.calmT = 0; ex.EX.fill = true; }
// Iris on the open spot, with a handful of ordinary residents spread round her, and the passers-by made.
function street(n = 8) {
  calm(); put(p, open); p.atk.phase = 'idle';
  const rs = plain().slice(0, n);
  rs.forEach((r, i) => { const a = i * Math.PI * 2 / n; for (const d of [160, 200, 240, 120]) { const s = { x: open.x + Math.cos(a) * d, y: open.y + Math.sin(a) * d }; if (world.walkPx(s.x, s.y) && !onRoad(s)) { put(r, s); break; } } r.act = { type: 'idle', t: 99 }; r.scatterCd = 0; });
  run(6);                                                      // the passers-by come out
  return rs;
}
const watchers = (n = 2) => { const out = []; for (let k = 0; k < n; k++) { const u = ag.spawnGuard(p); u.spawnT = 0; u.relentless = true; put(u, { x: p.x + 90 * (k ? -1 : 1), y: p.y }); out.push(u); } return out; };

test('a punch or a kick at nothing empties nothing: the passers-by stay at their day', () => {
  street();
  assert.ok(G.extras.length >= 8, `passers-by out: ${G.extras.length}`);
  // Iris swings at the air, over and over, with nobody near her.
  run(4, () => { if (p.atk.phase === 'idle') { p.atk.phase = 'windup'; p.atk.t = 0; p.atk.total = .3; p.atk.kind = 'jab'; } else if ((p.atk.t += dt) > p.atk.total) p.atk.phase = 'idle'; });
  p.atk.phase = 'idle';
  const fled = G.extras.filter(e => e.act.type === 'leave').length;
  assert.equal(fled, 0, `${fled} of ${G.extras.length} passers-by ran from a punch at nothing`);
});

test('a real fight empties the street: the residents round it run or duck into doorways too, and come back once it is quiet', () => {
  const rs = street(8);
  const near = rs.filter(r => dist(r, p) < 400);
  watchers(2);
  let sawRoadIdle = 0;
  const still = new Map();
  run(5, () => {
    for (const r of G.residents) {
      if (r.act.type !== 'scatter' && r.act.type !== 'flee') continue;
      const k = r.x + ',' + r.y;
      if (onRoad(r) && still.get(r) === k) sawRoadIdle += dt;
      still.set(r, k);
    }
  });
  const ran = near.filter(r => r.act.type === 'scatter' || r.act.type === 'flee' || dist(r, p) > 420);
  assert.ok(ran.length >= Math.ceil(near.length * 0.75), `only ${ran.length} of ${near.length} residents round the fight got out of it: ${near.map(r => r.name + ' ' + r.act.type).join(', ')}`);
  assert.ok(G.extras.every(e => e.act.type === 'leave' || e.out), 'every passer-by in reach is getting out of it');
  assert.ok(G.residents.some(r => r.act.type === 'scatter' && r.act.door) || G.extras.some(e => e.act.door), 'someone ducks into a doorway');
  assert.ok(sawRoadIdle < 1, `the running stood still in the road ${sawRoadIdle.toFixed(1)}s`);
  // Hiding where they got to: hunched (the render's cower), never a statue walking on the spot.
  run(6);
  const hiding = G.residents.filter(r => r.act.type === 'scatter' && r.act.phase === 'do');
  assert.ok(hiding.length >= 1 && hiding.every(r => r.cower && !r.moving), 'those hiding cower, standing');
  // The fight over: within the calm and a little more, all of them are back at their day.
  calm();
  run(18);
  const left = G.residents.filter(r => r.act.type === 'scatter');
  assert.equal(left.length, 0, `still hiding 18 s after it went quiet: ${left.map(r => r.name).join(', ')}`);
  assert.ok(!G.residents.some(r => r.cower), 'nobody cowering once it is over');
});

test('after a fight, people step back out of doorways in plain sight', () => {
  fresh(); street(4);
  watchers(1);
  run(4);
  calm();
  const doors = world.buildings.map(b => b.door);
  let fromDoor = 0;
  let last = new Set(G.extras);                               // (a body let go is soon someone else: new = not there last frame)
  run(32, () => { for (const e of G.extras) if (!last.has(e) && G.inView(e.x, e.y) && doors.some(d => Math.hypot(d.x - e.x, d.y - e.y) < 12)) fromDoor++; last = new Set(G.extras); });
  assert.ok(fromDoor >= 1, 'someone came back out of a door, in shot');
});

test('a scare never sends the woken, Adrian, a stand-in or anyone walking with Iris running', () => {
  const rs = street(6);
  const [w, e] = rs;
  w.awake = true; w.dazed = true; w.steady = true; w.follow = false; w.stay = true;
  e.escort = 30; e.act = { type: 'follow', other: p, t: 30, age: 0 };
  watchers(2);
  run(3);
  assert.notEqual(w.act.type, 'scatter');
  assert.notEqual(e.act.type, 'scatter');
  w.awake = w.dazed = w.steady = w.stay = false; e.escort = 0;
});

test('during a fight Control takes a bystander as a reinforcement: a tell first, then the Watcher steps out of them', () => {
  street(6);
  G.heat.set('player', 0);
  const [u] = watchers(1);
  let tellAt = null, turnedAt = null, host = null, ringRed = false;
  run(9, () => {
    for (const c of [...G.residents, ...G.extras]) if (c.turning && !tellAt) { tellAt = G.t; host = c; }
    if (G.fx.some(f => f.type === 'ring' && f.color === '#ff4a3d' && f.close && Math.abs(f.life - ag.REINF.turn) < 1e-9)) ringRed = true;
    if (!turnedAt && G.ushers.some(x => x !== u && x.reinforce)) turnedAt = G.t;
  });
  assert.ok(tellAt, 'a bystander began to turn');
  assert.ok(ringRed, 'with a red ring closing in on them over the whole tell');
  assert.ok(turnedAt, 'and turned');
  assert.ok(turnedAt - tellAt >= 0.6 - 1e-6 && turnedAt - tellAt <= 1.05, `the tell lasted ${(turnedAt - tellAt).toFixed(2)} s`);
  assert.ok(dist(host, p) >= ag.REINF.min - 30, 'never someone right beside her');
  assert.ok(!host.authored && !host.kin && !host.dazed && !host.awake, 'an ordinary bystander');
});

test('reinforcements are capped per fight and spaced out, scaled by Wanted and the act; none in the first fight', () => {
  street(10);
  G.heat.set('player', 0); G.act = 1;
  watchers(1);
  run(40, () => { G.heat.set('player', 0); });
  assert.equal(ag.RF.n, ag.reinforceCap(0, 4, 1), 'one per fight at low Wanted in the first act');
  assert.equal(ag.reinforceCap(0, 4, 1), 1);
  assert.ok(ag.reinforceCap(90, 4, 3) <= 3 && ag.reinforceCap(90, 4, 3) > ag.reinforceCap(0, 4, 1));
  assert.equal(ag.reinforceCap(200, 3, 3), 0, 'never in the first Watcher fight (step 3)');
  assert.equal(ag.reinforceCap(200, 6, 3), 0, 'never once Control has let go (step 6)');
  assert.ok(ag.reinforceWait(0, 1) > ag.reinforceWait(120, 3) && ag.reinforceWait(500, 3) >= 5);
  // Step 3: a whole fight, nobody taken.
  street(10); G.stage = 3; watchers(1);
  run(15);
  assert.equal(ag.RF.n, 0);
  G.stage = 4;
});

test('Control never takes the six, Adrian, the woken or someone walking with Iris, and a blow in the tell breaks it', () => {
  const rs = street(6);
  for (const r of rs) { r.authoredWas = r.authored; }
  // Only protected people within reach.
  const [a, b, c] = rs;
  for (const r of G.residents) if (r !== a && r !== b && r !== c) { put(r, { x: 40, y: 40 }); r.act = { type: 'idle', t: 99 }; }
  a.authored = 'test'; b.awake = true; b.dazed = true; b.steady = true; b.stay = true; c.escort = 30;
  G.extras.length = 0;                                         // no passers-by either
  const none = ag.pickHost(p);
  a.authored = a.authoredWas; b.awake = b.dazed = b.steady = b.stay = false; c.escort = 0;
  assert.equal(none, null, 'nobody it may take');
  // The tell broken by Iris's blow.
  const h = ag.pickHost(p);
  assert.ok(h, 'a bystander to take');
  ag.turnHost(h, p);
  assert.ok(h.turning);
  hooks.onHit(p, h);
  assert.ok(!h.turning, 'the blow broke the reach');
  run(1.2);
  assert.ok(!G.ushers.some(u => u.host === h), 'no Watcher came out of them');
});

test('Control never takes Tobiah or a stand-in (its own bodies; the Ines beat needs Tobiah)', () => {
  const rs = street(4);
  const c = rs.find(r => ag.hostable(r, p)) || rs[0];
  put(c, { x: p.x + 200, y: p.y });
  assert.ok(ag.hostable(c, p), 'an ordinary bystander can be taken');
  for (const k of [{ bot: true }, { bot: true, tobiah: true }, { tobiah: true }, { bot: true, of: rs[1] }, { of: rs[1] }]) {
    Object.assign(c, k);
    assert.equal(ag.hostable(c, p), false, `never ${JSON.stringify(Object.keys(k))}`);
    for (const f of Object.keys(k)) delete c[f];
  }
  c.bot = false;
});

test("Iris's blow breaks Control's reach for a passer-by too (not one of G.ents)", () => {
  fresh();
  G.extras.length = 0; ex.EX.fill = false;
  for (const r of G.residents) { put(r, { x: 40, y: 40 }); r.act = { type: 'idle', t: 99 }; }
  for (let i = 0; i < 40 && !G.extras.length; i++) run(0.1);
  const e = G.extras.find(x => x.alive) ;
  assert.ok(e, 'a passer-by on the street');
  Object.assign(p, { ko: 0, dodge: null, kx: 0, ky: 0, stun: 0, iframes: 0, roof: false, facing: 0 }); p.atk.phase = "idle";
  Object.assign(e, { x: p.x + 26, y: p.y, reaction: null, out: false, roof: false });
  e.turning = { by: 'test', t: 0.8 };
  assert.ok(startAttack(p, 'jab', 0));
  p.atk.t = 0;
  for (let i = 0; i < 20 && e.turning; i++) { e.x = p.x + 26; e.y = p.y; updateAttack(p, 1 / 60); }
  assert.ok(!e.turning, 'the blow broke the reach');
  assert.ok(G.floaters.some(f => f.owner === e && f.text === 'REACH BROKEN'), 'and says so');
  ex.EX.fill = true;
});

test('the passers-by stand, not frozen mid-stride, while Control speaks a line large', () => {
  fresh(); street(2);
  assert.ok(G.extras.length, 'passers-by out');
  for (const e of G.extras) e.moving = true;                 // caught mid-stride as the line starts
  G.voice = { cine: true, until: G.t + 3 };
  run(0.5);
  assert.ok(G.extras.every(e => !e.moving), 'nobody walks on the spot through the line');
  G.voice = null;
});

test('someone being woken holds still for it with a fight going on, and a wake that comes to nothing says why', async () => {
  const pe = await import(S + 'persuade.js');
  const { updatePlayer } = await import(S + 'player.js');
  fresh(); const rs = street(4);
  const r = rs[0]; put(r, { x: p.x + 30, y: p.y }); r.act = { type: 'idle', t: 99 };
  pe.addDoubt(r, 3 - (r.doubt | 0), 'test');
  for (const o of G.residents) if (o.dazed) { o.dazed = o.awake = false; }
  pe.residentMenu(r);
  for (let i = 0; i < 10 && G.dialog && !G.dialog.options; i++) { const d = G.dialog; if (d.idx < d.pages.length - 1) d.idx++; else { G.dialog = null; d.onEnd?.(); } }
  const w = G.dialog.options.find(o => /^Wake/.test(o.label));
  assert.ok(w && !w.disabled, `wake offered (${w && w.note})`);
  w.fn();
  assert.ok(p.channel, 'the wake began');
  r.act = { type: 'idle', t: 0.05 };                          // (their word with her over: free to react to the street)
  const at = { x: r.x, y: r.y };
  // A fight breaks out right beside them (a blow on the bus every half second).
  let k = 0;
  run(2, () => { updatePlayer(dt); if (k++ % 15 === 0) stir('fight', p.x + 120, p.y, { who: G.ushers[0] || { kind: 'usher' }, on: p }); });
  assert.ok(dist(r, at) < 4, `${r.name} drifted ${dist(r, at).toFixed(0)} px off mid-wake`);
  assert.ok(r.awake, 'and the wake took');
  // Now one that cannot take: two woken already with her. It says so.
  const s = rs[1]; put(s, { x: p.x - 30, y: p.y }); pe.addDoubt(s, 3 - (s.doubt | 0), 'test');
  const t = rs[2]; t.awake = t.dazed = t.steady = true; t.stay = true;
  G.stand = null;
  const fed = G.feed.length;
  p.channel = { t: 0, total: 0.1, label: 'Waking ' + s.name, anchor: s, firm: true, done() {} };
  pe.residentMenu(s);
  for (let i = 0; i < 10 && G.dialog && !G.dialog.options; i++) { const d = G.dialog; if (d.idx < d.pages.length - 1) d.idx++; else { G.dialog = null; d.onEnd?.(); } }
  const w2 = G.dialog.options.find(o => /^Wake/.test(o.label));
  assert.ok(w2.disabled && /walk out/.test(w2.note), 'the option says why');
  G.dialog = null; p.channel = null;
  r.dazed = r.awake = r.steady = false; t.dazed = t.awake = t.steady = t.stay = false; G.stand = null;
  void fed;
});

test('the doorways people duck into are well away from the fight, never right beside it', () => {
  const doors = world.buildings.map(b => b.door);
  let picked = 0;
  for (const d0 of doors) {
    const bad = { x: d0.x + 60, y: d0.y + 40 };             // a fight just by one doorway, someone standing by it
    for (const [ox, oy] of [[-40, 0], [0, -50], [90, 30]]) {
      const e = { x: d0.x + ox, y: d0.y + oy }, d = doorAway(e, bad, doors, 400);
      if (!d) continue;
      picked++;
      const z = Math.hypot(d.x - bad.x, d.y - bad.y);
      assert.ok(z >= PANIC.doorClear && z > Math.hypot(e.x - bad.x, e.y - bad.y), `a doorway ${z.toFixed(0)} px from the fight`);
    }
  }
  assert.ok(picked > 0);
});

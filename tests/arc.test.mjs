// Lethe's hold on the street, the set pieces after Iris has her powers, and Argus on the line.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const H = await import(S + 'weft_host.js');
const grip = await import(S + 'grip.js');
const arc = await import(S + 'arc.js');
const tk = await import(S + 'tick.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; H.startLoom(); H.updateOperator(0.01);
const p = G.player;

const clear = (x, y, r = 10) => world.walkPx(x - r, y - r) && world.walkPx(x + r, y - r) && world.walkPx(x - r, y + r) && world.walkPx(x + r, y + r);
// Two open spots either side of one building (no line of sight), and two in plain view on the plaza.
const across = (() => {
  for (const b of world.buildings) {
    const x = b.x + b.pw / 2, n = { x, y: b.y - 18 }, s = { x, y: b.y + b.ph + 18 };
    if (clear(n.x, n.y) && clear(s.x, s.y) && !world.lineClear(n, s)) return { n, s };
  }
  throw new Error('no building to stand either side of');
})();
const inView = (() => {
  const o = { x: world.plaza.x, y: world.plaza.y + 60 };
  for (let d = 120; d < 200; d += 10) { const q = { x: o.x + d, y: o.y }; if (clear(q.x, q.y) && world.lineClear(o, q)) return { a: o, b: q }; }
  throw new Error('no open view on the plaza');
})();
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const sleepers = () => G.residents.filter(r => !r.bot && !r.kin && !r.friend && !r.authored);      // Lethe never wears the six named sleepers
function sleeper(i, doubt = 0) { const r = sleepers()[i]; Object.assign(r, { away: false, awake: false, dazed: false, stun: 0, lag: 0, doubt, cracked: false, inStep: null, steered: 0 }); r.act = { type: 'idle', t: 99 }; M.mindOf(r); return r; }
function reset(keep = []) {
  G.stage = 4; G.stand = null; G.beat = null; G.heat.clear(); G.scramble = 0; G.hold = 0; G.realm = 'sim'; G.dialog = null; G.registrar = null;
  Object.assign(p, { away: false, roof: false, ko: 0, hp: p.maxHp });
  for (const u of G.ushers) { if (u.host) { u.host.away = false; } u.alive = false; }
  G.ushers = []; G.ents = G.ents.filter(e => e.alive);
  for (const r of G.residents) { r.inStep = null; r.away = false; if (!keep.includes(r)) { put(r, { x: 40 + (r.id.length * 7) % 80, y: 40 }); r.act = { type: 'idle', t: 99 }; } }
  M.forgetAll(); grip.initGrip(); tk.initTick(); arc.initArc(); G.op.slack = 100; G.op.down = 0; G.op.auto = true;
  (G.story ??= {}).maxNamed = true;                 // (he has said who he is: before that he is quiet, Batch H)
}
// The world for a while: the minds, Lethe, the three new systems, and every resident's own day.
function run(secs, each, guards = true) {
  for (let i = 0; i < secs * 30; i++) {
    G.t += 1 / 30; if (each) each(i);
    for (const r of G.residents) ag.updateResident(r, 1 / 30);
    if (guards) ag.updateTally(1 / 30); else M.tickWorld(1 / 30);
    grip.updateGrip(1 / 30); arc.updateArc(1 / 30); tk.updateTick(1 / 30); endFrame();
  }
}

test("the look: everyone Control holds turns in the same instant, then goes on with their day", () => {
  const a = sleeper(0), b = sleeper(1, 1), c = sleeper(2, 2); reset([a, b, c]);
  put(p, inView.a); put(a, inView.b); put(b, { x: inView.b.x, y: inView.b.y + 24 }); put(c, { x: inView.b.x, y: inView.b.y - 24 });
  a.facing = b.facing = c.facing = 0;                                  // all looking away from her
  a.act = { type: 'idle', t: 5 }; const act = a.act;
  const r = grip.look();
  assert.equal(r.n, 2); assert.deepEqual(r.missed, [c], 'two marks of doubt: they miss the beat');
  run(0.1);
  assert(grip.inStep(a), 'held'); assert(!grip.inStep(b), 'one mark of doubt is a beat late'); assert(!c.inStep);
  assert(Math.abs(Math.cos(a.facing) - Math.cos(Math.atan2(p.y - a.y, p.x - a.x))) < 0.01, 'turned to face where Control thinks she is');
  assert.equal(ag.describe(a), 'stopped, in step with the others');
  assert.equal(act.t, 5, 'their own day does not advance while Control has them');
  run(0.5); assert(grip.inStep(b), 'and then the late one turns too');
  run(1.6);
  assert(!a.inStep && !b.inStep, 'let go'); assert.equal(a.act, act, 'and back to exactly what they were doing'); assert(act.t < 5);
});

test('the look points at where Control believes she is, not where she is', () => {
  const a = sleeper(0); reset([a]);
  put(p, inView.a); put(a, inView.b);
  M.tell('player', a.x, a.y + 200, M.MIND.now, 'x', true);
  grip.look(); run(0.1);
  assert(Math.abs(a.facing - Math.PI / 2) < 0.01, 'south, at the old sighting');
});

test('slipping: two marks of doubt, or a Watcher beaten out of them, and Control has lost its hold', () => {
  const a = sleeper(0);
  assert(!M.slipping(a)); a.doubt = 1; assert(!M.slipping(a)); a.doubt = 2; assert(M.slipping(a));
  a.doubt = 0; a.cracked = true; assert(M.slipping(a)); a.cracked = false;
  assert(!M.slipping({ bot: true, doubt: 3 }), 'a stand-in is all Control');
});

test('steering: with its attention high, Control stops whoever is nearest and makes them watch her', () => {
  const a = sleeper(0), c = sleeper(1, 2); reset([a, c]);
  put(p, inView.a); put(a, inView.b); put(c, { x: (inView.a.x + inView.b.x) / 2, y: inView.a.y });      // the doubter is nearer
  a.facing = c.facing = 0;
  G.heat.set('player', 40); run(4, null, false);       // (Lethe sending Shades is another test's business)
  assert.notEqual(a.act.type, 'watch', 'below two thirds it lets them be');
  run(4, () => G.heat.set('player', 80), false);
  assert(a.steered > 0, 'the one it holds was stopped'); assert(!c.steered, 'the one slipping its hold was not');
  a.act = { type: 'watch', other: p, t: 3, phase: 'do' }; a.steered = G.t + 3;
  assert.equal(ag.describe(a), 'stopped by Control, watching you');
  assert.equal(grip.attention(), 80 / 90);
});

test('the count: out of sight for every turn and Control loses her; seen, and Watchers step out of the crowd', () => {
  const a = sleeper(0), b = sleeper(1); reset([a, b]);
  put(p, across.n); put(a, across.s); put(b, { x: across.s.x + 20, y: across.s.y });
  G.heat.set('player', 20); p.focus = 0; G.op.slack = 10;
  assert.equal(arc.startBeat('count').kind, 'count'); assert.match(arc.beatText(), /counting heads/);
  let turns = 0; run(25, () => { if (a.inStep && !a.wasIn) turns++; a.wasIn = !!a.inStep; if (G.beat) G.heat.set('player', 20); });
  assert.equal(turns, 4, 'four turns'); assert.equal(G.beat, null);
  assert.equal(G.arc.clean, 1); assert(!G.heat.has('player') && !M.known('player')); assert.equal(p.focus, 100); assert(G.op.slack >= 40);
  assert.match(G.tallyLine.text, /One short/);
  // in plain view this time
  reset([a, b]); put(p, inView.a); put(a, inView.b); put(b, { x: inView.b.x + 20, y: inView.b.y + 100 });
  arc.startBeat('count'); run(25);
  assert.equal(G.arc.clean, 0);
  const worn = G.ushers.filter(u => u.host);
  assert(worn.length >= 1 && worn.every(u => u.target === p), 'someone standing near was put on');
  assert(worn.some(u => u.host === b) || worn.some(u => u.host === a));
  // and Argus's static covers her where she stands
  reset([a, b]); put(p, inView.a); put(a, inView.b);
  arc.startBeat('count'); run(25, () => { G.scramble = 5; });
  assert.equal(G.arc.clean, 1, 'nobody can count what they cannot report');
});

test('the seam: reach it in time and the Warden arrives lighter', () => {
  reset(); put(p, inView.a);
  const b = arc.startBeat('run');
  assert.equal(b.kind, 'run'); assert(Math.hypot(b.at.x - p.x, b.at.y - p.y) > 400, 'a fair run away');
  assert(G.marks.some(m => m.ref === b.at), 'marked on her screen'); assert((G.heat.get('player') || 0) >= 30, 'and Control is looking');
  assert.match(arc.beatText(), /^Reach the seam, (north|east|south|west) · \d+s$/);
  run(1); put(p, b.at); run(0.2);
  assert.equal(G.beat, null); assert.equal(G.arc.splinters, 1); assert(!G.marks.some(m => m.ref === b.at));
  const K = { hp: 320, maxHp: 320 };
  arc.keeperArrives(K); assert.equal(K.maxHp, 272); assert.equal(K.hp, 272);
  // too slow: it closes, and nothing else is lost
  reset(); put(p, inView.a);
  arc.startBeat('run'); run(56);
  assert.equal(G.beat, null); assert.equal(G.arc.splinters, 0); assert.match(G.tallyLine.text, /All mended/);
});

// (The hack list, 2026-12-24: her keys are the hacks; his scripts only add to them, and that is what is read here.)
test('Max: what his scripts add to her keys is named and priced from the threads on his loom', () => {
  reset();
  assert.deepEqual(tk.scriptAdds().map(k => [k.n, k.label, k.cost]), [[1, 'HOLD 3s', 18], [3, 'STATIC 10s', 5]]);
  G.registrar = { alive: true }; G.tick.names = null;
  assert.equal(tk.scriptAdds()[0].cost, 36, 'the hold costs double while the Warden is up');
  G.registrar = null;
});

test('Max: he offers what the moment needs, Y takes it, and it costs slack', async () => {
  reset(); put(p, inView.a);
  p.hp = 30; run(8);
  assert.equal(G.tick.offer?.id, 'patch'); assert.match((await import(S + 'prompts.js')).keyed(G.tickLine.text), /Press Y/);   // hints name actions; keyed() spells the key
  pressed.add('KeyY'); run(0.04);
  assert.equal(p.hp, 60); assert.equal(Math.round(G.op.slack), 85); assert.equal(G.tick.offer, null);
  // not enough slack: he does not offer what he cannot pay for
  reset(); put(p, inView.a); p.hp = 30; G.op.slack = 5; run(8, () => { G.op.slack = 5; });
  assert.equal(G.tick.offer, null);
  // caught by a Drone: silent, and no offers
  reset(); put(p, inView.a); p.hp = 30; G.op.down = 30; run(8);
  assert.equal(G.tick.offer, null); assert.equal(tk.tickSay('anything'), false);
});

test('Max: ringing the next street sends the hunt to where she is not', () => {
  reset(); put(p, across.n);
  const g = ag.spawnGuard(p, { at: { x: across.s.x, y: across.s.y } }); g.spawnT = 0; put(g, across.s);
  M.tell('player', across.s.x + 30, across.s.y, M.MIND.now, 'x', true);
  run(8, () => { put(g, across.s); g.leaving = false; });
  assert.equal(G.tick.offer?.id, 'ring', 'a Watcher hunting her on reports, not yet on top of her');
  const heat = G.heat.get('player') || 0;
  pressed.add('KeyY'); run(0.04);
  const k = M.known('player');
  assert(k && k.by === 'tick' && Math.hypot(k.x - p.x, k.y - p.y) > 200, 'Control now believes she is a street away');
  assert(G.scramble > 7, 'and nobody can correct it for a few seconds'); assert.equal(Math.round(G.op.slack), 80);
  assert((G.heat.get('player') || 0) <= heat);
});

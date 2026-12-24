// Batch E (story half): the act-2 wake and seam staggered, the step-4 objective one clause, convinced sleepers who
// wait, the stage-1 and Hall help ladder, lessons that stand aside for a real fight, and the small story fixes.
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
const story = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const H = await import(S + 'weft_host.js');
const grip = await import(S + 'grip.js');
const arc = await import(S + 'arc.js');
const tk = await import(S + 'tick.js');
const pe = await import(S + 'persuade.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); story.initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; H.startLoom(); H.updateOperator(0.01);
const p = G.player;

const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const plain = () => G.residents.filter(r => !r.bot && !r.kin && !r.friend && !r.authored);
function sleeper(i, doubt = 0) {
  const r = plain()[i];
  Object.assign(r, { away: false, awake: false, dazed: false, steady: false, stun: 0, lag: 0, doubt, cracked: false, inStep: null, steered: 0, out: false, alive: true, grab: null });
  r.act = { type: 'idle', t: 99 }; M.mindOf(r); return r;
}
function reset() {
  G.stage = 4; G.stand = null; G.beat = null; G.heat.clear(); G.scramble = 0; G.hold = 0; G.realm = 'sim'; G.dialog = null; G.registrar = null; G.control = 'wren';
  Object.assign(p, { away: false, roof: false, ko: 0, hp: p.maxHp, channel: null });
  for (const u of G.ushers) { if (u.host) u.host.away = false; u.alive = false; }
  G.ushers = []; G.ents = G.ents.filter(e => e.alive);
  for (const r of G.residents) { r.inStep = null; r.away = false; if (r.dazed) { r.dazed = false; r.awake = false; } }
  M.forgetAll(); grip.initGrip(); tk.initTick(); arc.initArc(); G.op.slack = 100; G.op.down = 0; G.op.auto = true;
}
const plaza = { x: world.plaza.x, y: world.plaza.y + 60 };

/* ---------- E1: the wake defence and the seam run never together ---------- */

test('E1: a wake during a seam run puts the run back in the queue; the objective is the defence', () => {
  reset(); put(p, plaza);
  const a = sleeper(0, 3); put(a, { x: p.x + 30, y: p.y });
  const b = arc.startBeat('run');
  assert.equal(b.kind, 'run');
  pe.beginStand(a);
  assert.ok(G.stand && G.stand.who === a, 'the defence is on');
  arc.updateArc(1 / 30);
  assert.equal(G.beat, null, 'the seam run stands aside');
  assert.equal(G.arc.queue[0], 'run', 'and waits at the front of the queue');
  assert.ok(!G.marks.some(m => m.ref === b.at), 'its mark is gone with it');
  const line = story.stepFourLine();
  assert.match(line, new RegExp(`^Defend ${a.name} · \\d (Watcher|Watchers) coming`), line);
  assert.doesNotMatch(line, /seam/);
});

test('E1: no set piece starts while a defence, a wake, or a walk out is on; it starts after', () => {
  reset(); put(p, plaza);
  const a = sleeper(1, 3); put(a, { x: p.x + 30, y: p.y });
  G.arc.queue.push('run'); G.arc.wait = 0;
  // Iris's wake channel beside them: not yet a defence, but no seam either.
  p.channel = { t: 0, total: 1.4, label: 'Waking', anchor: a };
  for (let i = 0; i < 30; i++) arc.updateArc(1 / 30);
  assert.equal(G.beat, null, 'not during the wake channel');
  p.channel = null;
  pe.beginStand(a);
  for (let i = 0; i < 300; i++) arc.updateArc(1 / 30);
  assert.equal(G.beat, null, 'not during the defence');
  // The defence is over, they are steady and walking with her: still not.
  G.stand = null; a.steady = a.follow = true;
  for (let i = 0; i < 300; i++) arc.updateArc(1 / 30);
  assert.equal(G.beat, null, 'not while she walks them out');
  a.dazed = false; a.out = true; a.alive = false;
  for (let i = 0; i < 30 * 9; i++) arc.updateArc(1 / 30);
  assert.ok(G.beat && G.beat.kind === 'run', 'then the seam');
  a.alive = true; a.out = false;
});

test('E1: the defence line shows the grip on the one being defended', () => {
  reset(); put(p, plaza);
  const a = sleeper(2, 3); put(a, { x: p.x + 30, y: p.y });
  pe.beginStand(a);
  G.stand.phase = 'wave'; G.stand.spawned = G.stand.n;
  a.grab = { u: {}, t: 1.2 };
  assert.match(pe.flow().text, new RegExp(`^Defend ${a.name} · grabbed · 2s$`));
  a.grab = null;
  assert.match(pe.flow().text, new RegExp(`^Defend ${a.name} · \\d (Watcher|Watchers) left$`));
});

/* ---------- the step-4 objective: one clause, the most urgent goal ---------- */

test('objective: one clause; the meeting with Max only when nothing more pressing is on', () => {
  reset(); put(p, plaza);
  for (const r of G.residents) if (r.doubt >= 3 && !r.dazed) r.doubt = 2;
  G.freed.push({ id: 'rZ', name: 'Someone', out: true });
  G.story.metArgus = false;
  const line = story.stepFourLine();
  assert.match(line, /^Someone at the console wants to meet you/, line);
  assert.equal(line.split(' · ').length <= 2, true, line);
  const a = sleeper(3, 3); put(a, { x: p.x + 30, y: p.y });
  const w = story.stepFourLine();
  assert.match(w, new RegExp(`^Wake ${a.name} · \\d (Watcher|Watchers) will come`), w);
  assert.doesNotMatch(w, /console/, 'the wake wins over the meeting');
  G.freed.pop(); a.doubt = 0;
});

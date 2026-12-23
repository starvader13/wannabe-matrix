// A livelier street (run9 lively): passers-by near Iris (src/extras.js) and how they stay out of everything that
// matters, words over people's heads (src/street.js bubble), lanes on the pavement (src/world.js followPath), turns in
// a conversation (src/agents.js), Control's mass look reaching the passers-by (src/grip.js), and who stands about
// like a person of the street (anim/motion.js character).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 5; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture } = await import(S + 'checkpoint.js');
const st = await import(S + 'street.js');
const cv = await import(S + 'civic.js');
const ex = await import(S + 'extras.js');
const grip = await import(S + 'grip.js');
const q = await import(S + 'quality.js');
const { character } = await import(S + 'anim/motion.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.is3d = true;
const p = G.player;
const cafe = world.places.cafe[0].door;
function reset(at = { x: cafe.x, y: cafe.y + 60 }) {
  cv.initCivic();
  Object.assign(G, { dialog: null, fade: null, help: false, code: false, watch: null, registrar: null, stand: null, beat: null, realm: 'sim', control: 'wren', tallyLine: null, tickLine: null, voice: null, banner: null, slow: false, over: null, gapStop: 0, stage: 1 });
  G.ushers.length = 0; G.heat.clear(); p.away = false; p.ko = 0; p.x = at.x; p.y = at.y; p.vx = p.vy = 0;
  G.extras.length = 0; ex.EX.last = null; ex.EX.calmT = 0; ex.EX.fill = true;
  G.inView = () => false;                         // nothing is in shot: people may be made and let go anywhere
  q.setQuality('high'); q.setSaver('off');
}
function run(secs, dt = 1 / 30) {
  for (let i = 0; i < secs / dt; i++) { G.t += dt; G.wt += dt; ex.updateExtras(dt); }
}

test('how many passers-by: High 30, Medium 15, Low none, none in battery saver or the flat view', () => {
  reset();
  assert.equal(ex.extrasCap(), 30);
  q.setQuality('medium'); assert.equal(ex.extrasCap(), 15);
  q.setQuality('low'); assert.equal(ex.extrasCap(), 0);
  q.setQuality('high'); q.setSaver('on'); assert.equal(ex.extrasCap(), 0);
  q.setSaver('off'); G.is3d = false; assert.equal(ex.extrasCap(), 0);
  G.is3d = true;
});

test('they fill the street round Iris, and are never people of the story', () => {
  reset();
  run(4);
  assert.equal(G.extras.length, 30);
  for (const e of G.extras) {
    assert.ok(!G.residents.includes(e) && !G.ents.includes(e) && !G.byId.has(e.id), 'not a resident, not an entity');
    assert.ok(Math.hypot(e.x - p.x, e.y - p.y) < 1000);
    assert.ok(world.walkPx(e.x, e.y));
  }
  run(30);
  assert.ok(G.extras.some(e => e.act.type === 'stay') && G.extras.some(e => e.act.type === 'go' || e.moving), 'some wait somewhere, some walk');
  // Nothing of theirs is kept in a checkpoint.
  assert.ok(!JSON.stringify(capture()).includes('passer'));
});

test('they are gone in the Hall, in a scene, with the Warden, and with Max at the controls', () => {
  for (const set of [() => { G.realm = 'real'; }, () => { G.dialog = { locked: true, pages: [''], idx: 0 }; }, () => { G.registrar = { alive: true }; }, () => { G.control = 'tick'; }]) {
    reset(); run(3); assert.ok(G.extras.length > 0);
    set(); run(0.1);
    assert.equal(G.extras.length, 0);
  }
  reset();
});

test('a fight: they hurry out of it, and nobody new comes until it has been over a while', () => {
  reset(); run(4);
  G.ushers.push({ alive: true, leaving: false, away: false, x: p.x + 50, y: p.y, kind: 'usher' });
  run(0.2);
  assert.ok(G.extras.every(e => e.act.type === 'leave'));
  run(10);
  assert.ok(G.extras.length < 30, 'let go as they leave');
  const n = G.extras.length;
  run(2); assert.ok(G.extras.length <= n, 'none made while it goes on');
  G.ushers.length = 0;
  run(14); assert.ok(G.extras.length > n, 'back once it has been calm for a while');
});

test('a curfew: those in that part of town go indoors, and nobody is made there', () => {
  reset(); G.stage = 4; run(5);
  const k = cv.areaAt(p.x);
  cv.setPhase(k, cv.QUIET);
  run(40);
  assert.ok(!G.extras.some(e => cv.areaAt(e.x) === k && e.act.type !== 'home'), 'nobody out in a curfew but on their way in');
  assert.ok(G.extras.filter(e => cv.areaAt(e.x) === k).length <= 2);
});

test("Control's mass look stops the passers-by too, turned the same way", () => {
  reset(); G.stage = 2; run(4);
  grip.look({ at: { x: p.x + 100, y: p.y }, r: 400, dur: 1.3, speak: false });
  const near = G.extras.filter(e => Math.hypot(e.x - p.x, e.y - p.y) <= 400);
  assert.ok(near.length > 0 && near.every(e => e.inStep));
  run(0.5);
  for (const e of near) assert.ok(Math.abs(Math.atan2(Math.sin(e.facing - Math.atan2(p.y - e.y, p.x + 100 - e.x)), Math.cos(e.facing - Math.atan2(p.y - e.y, p.x + 100 - e.x)))) < .01, 'turned to the spot');
  const before = near.map(e => [e.x, e.y]);
  run(0.5);
  near.forEach((e, i) => assert.ok(Math.hypot(e.x - before[i][0], e.y - before[i][1]) < 1, 'standing still in step'));
});

test('words over a head only when the street is quiet, in shot, and not stacked', () => {
  reset(); G.floaters.length = 0;
  const a = G.residents.find(st.ordinary);
  a.x = p.x + 40; a.y = p.y; G.t += 10;
  G.inView = () => true;
  assert.ok(st.bubble(a, 'Lovely day.'));
  assert.equal(G.floaters.at(-1).tone, 'say');
  assert.equal(st.bubble(a, 'Again.'), false, 'not twice in a row');
  G.t += 10; G.inView = () => false;
  assert.equal(st.bubble(a, 'Out of shot.'), false);
  G.inView = () => true;
  G.ushers.push({ alive: true, leaving: false, x: p.x, y: p.y });
  assert.equal(st.bubble(a, 'In a fight.'), false, 'never over a Watcher');
  G.ushers.length = 0;
  G.dialog = { pages: [''], idx: 0 };
  assert.equal(st.bubble(a, 'In a conversation.'), false);
  G.dialog = null;
});

test('two people on the same route keep a line each, and both arrive exactly', () => {
  reset();
  const [a, b] = G.residents.filter(st.ordinary);
  const from = { x: 4.5 * world.T, y: 14.5 * world.T }, to = { x: 40.5 * world.T, y: 14.5 * world.T };
  let gap = 0;
  for (const [e, lane] of [[a, 7], [b, -7]]) { e.x = from.x; e.y = from.y; e.lane = lane; e.path = world.findPath(from.x, from.y, to.x, to.y, true); }
  for (let i = 0; i < 2400; i++) {
    const da = world.followPath(a, 1 / 30, 45), db = world.followPath(b, 1 / 30, 45);
    if (Math.abs(a.x - b.x) < 30) gap = Math.max(gap, Math.hypot(a.x - b.x, a.y - b.y));
    if (da && db) break;
  }
  assert.ok(gap > 8, 'side by side, not single file: ' + gap.toFixed(1));
  assert.ok(Math.hypot(a.x - to.x, a.y - to.y) < 6 && Math.hypot(b.x - to.x, b.y - to.y) < 6);
});

test('a conversation takes turns: each talks, each listens', () => {
  reset();
  const [a, b] = G.residents.filter(st.ordinary).slice(2, 4);
  b.x = a.x + 20; b.y = a.y;
  ag.begin(a, 'chat', b);
  const said = new Set();
  for (let i = 0; i < 150 && a.act.type === 'chat'; i++) {
    G.t += 1 / 30; ag.updateResident(a, 1 / 30); ag.updateResident(b, 1 / 30); physics(a, 1 / 30); physics(b, 1 / 30);
    if (a.act.type === 'chat' && a.act.phase === 'do') { if (a.talking) said.add('a'); if (b.talking) said.add('b'); assert.notEqual(a.talking, b.talking); }
  }
  assert.ok(said.has('a') && said.has('b'), 'both had a turn: ' + [...said]);
});

test('people of the street stand and fidget like people; Iris and the Watchers do not', () => {
  assert.equal(character('Petra', 'resident').idler, true);
  assert.equal(character('passer3', 'extra').idler, true);
  assert.equal(character('wren', 'player').idler, false);
  assert.equal(character('guard', 'usher').idler, false);
  assert.equal(character('keeper', 'registrar').idler, false);
});

test('someone queuing at a café is not called away to chat (they would lose their place)', () => {
  reset();
  const [a, b] = G.residents.filter(st.ordinary).slice(5, 7);
  b.x = a.x + 20; b.y = a.y; b.act = { type: 'eat', phase: 'queue', cafe: null, qT: 0 };
  ag.begin(a, 'chat', b);
  for (let i = 0; i < 60; i++) { G.t += 1 / 30; ag.updateResident(a, 1 / 30); }
  assert.equal(b.act.type, 'eat');
});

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
const { idleLife } = await import(S + 'anim/layers.js');
const { crowd } = await import(S + 'crowd.js');
const { readFileSync } = await import('node:fs');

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
  ex.clearExtras(); ex.EX.last = null; ex.EX.calmT = 0; ex.EX.fill = true; ex.EX.open = true; G.floaters.length = 0;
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

test('they are gone in the Hall, in a scene, with the Warden, and with Max at the controls (by state alone)', () => {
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

/* ---------- review fixes (wave1) ---------- */

const T = world.T;
const onRoad = (x, y) => world.tileAt(Math.floor(x / T), Math.floor(y / T)) === world.ROAD;
const ghosts = () => ex.EX.spots.reduce((n, s) => n + s.who.filter(e => !G.extras.includes(e)).length, 0);

test('a fade lets them go only at its peak, and empties every spot and ring with them (no ghosts filling the spots)', () => {
  reset(); run(20);
  for (let k = 0; k < 6; k++) {
    G.fade = { t: 0, dur: 1 };
    const n = G.extras.length;
    run(0.2); assert.equal(G.extras.length, n, 'held through the first half');
    G.fade.t = 0.6; run(1 / 30);
    assert.equal(ghosts(), 0, 'no spot keeps someone who has gone');
    G.fade = null; run(20);
  }
  assert.equal(ghosts(), 0);
  assert.ok(G.extras.filter(e => e.act.type === 'stay').length >= 4, 'still finding places to stand after six fades');
  assert.ok(G.extras.some(e => e.talking), 'rings still talk');
});

test('back after a fade or a line of Control\'s, the street refills from out of shot, never popping in', () => {
  reset();
  G.inView = (x, y) => Math.hypot(x - p.x, y - p.y) < 450;
  run(20);
  const inShot = () => G.extras.filter(e => G.inView(e.x, e.y));
  // One of Control's lines set large: they hold still where they are, and none vanish.
  const before = inShot().map(e => [e, e.x, e.y]);
  G.voice = { who: 'x', text: 'tick', until: G.t + 2.3, t0: G.t, cine: true };
  run(2);
  assert.ok(before.every(([e, x, y]) => G.extras.includes(e) && e.x === x && e.y === y), 'held, not hidden');
  G.voice = null;
  // A fade where she stands: let go at the peak, then made again only out of shot.
  G.fade = { t: 0.6, dur: 1 }; run(1 / 30); G.fade = null;
  const made = new Set();
  for (let i = 0; i < 90; i++) { const was = new Set(G.extras); run(1 / 30); for (const e of G.extras) if (!was.has(e)) made.add([e.x, e.y]); }
  assert.ok(made.size > 0);
  for (const [x, y] of made) assert.ok(!G.inView(x, y), 'made out of shot');
});

test('every place a ring puts someone has room and is off the road; kerbs hold two side by side', () => {
  reset(); run(1);
  for (const s of ex.EX.spots) {
    for (let n = 2; n <= s.ring; n++) {
      assert.ok(s.slots[n] && s.slots[n].length === n, s.kind + ' ring of ' + n);
      for (const q2 of s.slots[n]) assert.ok(world.roomAt(q2.x, q2.y, 9.5) && !onRoad(q2.x, q2.y), s.kind + ' slot on the road or in a wall');
    }
    if (s.kind === 'kerb') assert.ok(s.ring <= 2);
  }
  assert.ok(ex.EX.spots.some(s => s.kind === 'window'), 'shop windows are places too');
  // And in play nobody stands about on the road.
  for (const d of [world.places.cafe[0].door, world.parkSpots[0], world.places.office[0].door]) {
    reset({ x: d.x, y: d.y + 40 });
    for (let i = 0; i < 1800; i++) { G.t += 1 / 30; ex.updateExtras(1 / 30); for (const e of G.extras) if (e.act.type === 'stay') assert.ok(!onRoad(e.x, e.y) && world.walkPx(e.x, e.y), 'standing on the road at ' + (e.x | 0) + ',' + (e.y | 0)); }
  }
});

test('a wall run or Focus with nobody to fight leaves the street as it was', () => {
  reset(); run(5);
  G.slow = true; p.wallRun = { t: 0 };
  run(1);
  G.slow = false; p.wallRun = null;
  assert.equal(G.extras.filter(e => e.act.type === 'leave').length, 0);
  assert.equal(G.extras.length, 30);
});

test('knocked back against a wall, a passer-by stops at it', () => {
  reset(); run(2);
  let spot;
  for (let ty = 1; ty < world.H && !spot; ty++) for (let tx = 1; tx < world.W; tx++) if (world.tileAt(tx, ty) === world.PAVE && world.tileAt(tx, ty - 1) === world.BUILD && world.roomAt((tx + .5) * T, ty * T + 10, 9.5)) { spot = { x: (tx + .5) * T, y: ty * T + 10 }; break; }
  const e = G.extras[0];
  Object.assign(e, { x: spot.x, y: spot.y, act: { type: 'stroll', t: 50 }, path: null, stun: 0, kx: 0, ky: -110 });
  run(2);
  assert.ok(world.walkPx(e.x, e.y));
});

test('a scene: gone from the street and from the picture, whatever the loop runs', () => {
  reset(); run(3);
  G.dialog = { locked: true, pages: [''], idx: 0 };
  assert.equal(ex.extrasGone(), true);
  ex.clearExtras();
  assert.equal(G.extras.length, 0); assert.equal(ghosts(), 0);
  G.dialog = { pages: [''], idx: 0 };
  assert.equal(ex.extrasGone(), false, 'an ordinary conversation keeps the street');
  G.dialog = null;
  // The loop in a scene runs updateDialog, not the street's update (src/main.js): that branch lets them go, and the
  // picture does not draw them while extrasGone holds (src/render3d.js drawCity). Neither can be run in node.
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), r3 = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(main, /else if \(G\.dialog\) \{ updateDialog\(\);[^\n]*if \(extrasGone\(\) && G\.extras\.length\) clearExtras\(\);/);
  assert.match(r3, /if \(!extrasGone\(\)\) for \(const e of G\.extras\)/);
});

test('in the mass look nobody fidgets: a fidget running stops, and none starts', () => {
  const b = { stack: { add() {}, bank: { walk: { duration: 1 } } }, fidget: 'look', ft: .5, fdur: 2.6, fside: 1, fnext: 0 };
  const m = { p: { offset: .3, arms: 1, side: 1 }, talk: 0 };
  idleLife(b, 1 / 30, { unison: true }, 0, 0, 0, m);
  assert.equal(b.fidget, null); assert.equal(b.fyaw, 0);
  b.fnext = 0;
  for (let i = 0; i < 60; i++) idleLife(b, 1 / 30, { unison: true }, 0, 0, 0, m);
  assert.equal(b.fidget, null);
  for (let i = 0; i < 400 && !b.fidget; i++) idleLife(b, 1 / 30, {}, 0, 0, 0, m);
  assert.ok(b.fidget, 'and fidgets again after');
});

test('a lane on the pavement never takes anyone onto the road', () => {
  const pts = [...world.places.home, ...world.places.cafe, ...world.places.office].map(b => b.door);
  const off = { 0: 0, 7: 0 };
  for (let i = 0; i < pts.length; i++) for (const lane of [0, 7]) {
    const a = pts[i], b = pts[(i * 7 + 3) % pts.length];
    const e = { x: a.x, y: a.y + 12, r: 9.5, lane, facing: 0, kind: 'resident' };
    e.path = world.findPath(e.x, e.y, b.x, b.y + 12, true); if (!e.path) continue;
    for (let k = 0; k < 4000; k++) { if (world.followPath(e, 1 / 30, 45)) break; const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T); if (world.tileAt(tx, ty) === world.ROAD && !world.crossingAt(tx, ty)) off[lane]++; }
  }
  assert.ok(off[7] <= off[0] * 1.5 + 20, 'a lane adds next to nothing off the kerb: ' + JSON.stringify(off));
});

test('a bump: the crowd\'s own dice, one bump per person per three seconds, and a resident is not held', () => {
  reset(); run(1);
  const a = G.residents.find(o => st.ordinary(o) && !o.kin && !o.authored);
  a.act = { type: 'idle', t: 9 }; a.stun = 0; a.reaction = null;
  const dice = Math.random; let rolled = 0;
  Math.random = () => { rolled++; return dice(); };
  G.inView = () => true;
  let bumps = 0;
  for (let i = 0; i < 180; i++) {
    G.t += 1 / 30;
    a.x = p.x + 12; a.y = p.y; p.vx = 120; p.vy = 0;          // running into them, frame after frame
    const was = a.bumpAt; crowd(1 / 30); if (a.bumpAt !== was) bumps++;
    assert.ok(!(a.stun > 0.05), 'a resident walks on');
  }
  Math.random = dice;
  assert.equal(rolled, 0, 'the game\'s dice are not touched');
  assert.equal(bumps, 2, 'six seconds of it, two bumps');
  p.vx = 0;
});

test('a kerb wait crosses the way the kerb faces; leaving is let go only out of shot; their words go with them', () => {
  reset(); run(2);
  const s = ex.EX.spots.find(o => o.kind === 'kerb');
  const e = G.extras[0];
  p.x = s.x; p.y = s.y + 24;                                   // keep the camera where it is (off the spot: nobody heads for her feet)
  ex.EX.last = { x: p.x, y: p.y };
  e.x = s.x; e.y = s.y; e.act = { type: 'go', spot: s, t: 0, start: 0 }; s.who.push(e); e.path = [{ x: s.x, y: s.y }];
  run(0.2);
  assert.equal(e.act.type, 'stay');
  e.act.face = s.f + Math.PI; e.act.t = 0;                     // turned round while waiting: crosses all the same
  run(1 / 30);
  assert.equal(e.act.type, 'stroll');
  assert.ok(Math.cos(Math.atan2(e.act.to.y - s.y, e.act.to.x - s.x) - s.f) > .9, 'over the road, not back the way');
  // Leaving in plain sight: still there after seven seconds. (The trouble only just over: once the street has been
  // calm a while they go back to their day instead, the test below.)
  G.inView = () => true; ex.EX.calmT = 8;
  const f = G.extras[1];
  f.x = p.x + 60; f.y = p.y; f.path = null; f.act = { type: 'leave', t: 8, to: { x: f.x, y: f.y }, run: false };
  run(1 / 30);
  assert.ok(G.extras.includes(f), 'not dropped in shot');
  st.ST.bubbleT = -99; G.t += 20;
  assert.ok(st.bubble(f, 'Bye now.', true));
  G.inView = () => false;
  run(1 / 30);
  for (let i = 0; i < 30 && G.extras.includes(f); i++) run(1 / 30);
  assert.ok(!G.extras.includes(f));
  assert.ok(!G.floaters.some(o => o.owner === f), 'the line went with them');
});

test('fled in plain sight: they watch from further off while it lasts, and go back to their day once it is calm', () => {
  reset({ x: cafe.x, y: cafe.y + 60 }); run(4);
  G.inView = (x, y) => Math.abs(x - p.x) < 520 && Math.abs(y - p.y) < 340;
  G.ushers.push({ alive: true, leaving: false, away: false, x: p.x + 50, y: p.y, kind: 'usher' });
  run(0.2);
  const fled = G.extras.filter(e => e.act.type === 'leave');
  assert.ok(fled.length > 0);
  // One whose way out is no use (where they stand): they find another, not stand there.
  const f = fled[0]; f.act.to = { x: f.x, y: f.y }; f.path = null;
  run(0.1);
  assert.ok(Math.hypot(f.act.to.x - f.x, f.act.to.y - f.y) > 40, 'somewhere further off');
  run(12);
  G.ushers.length = 0;
  run(10);                                       // calm for two seconds past the eight
  const left = G.extras.filter(e => e.act.type === 'leave' && G.inView(e.x, e.y));
  assert.equal(left.length, 0, left.length + ' still fleeing in shot, the street long calm');
  G.inView = () => false;
});

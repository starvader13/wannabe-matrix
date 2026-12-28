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
const street = await import(S + 'street.js');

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
  assert.ok(pe.optional(a), 'a plain resident: optional');
  assert.match(line, new RegExp(`^Defend ${a.name}${pe.optional(a) ? ' \\(optional\\)' : ''} · \\d (Watcher|Watchers) coming`), line);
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
  assert.match(pe.flow().text, new RegExp(`^Defend ${a.name}${pe.optional(a) ? ' \\(optional\\)' : ''} · grabbed · 2s$`));
  a.grab = null;
  assert.match(pe.flow().text, new RegExp(`^Defend ${a.name}${pe.optional(a) ? ' \\(optional\\)' : ''} · \\d (Watcher|Watchers) left$`));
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
  const a = sleeper(3, 3); put(a, { x: p.x + 30, y: p.y }); a.chosen = true;      // (she talked to them: Batch H)
  const w = story.stepFourLine();
  assert.ok(pe.optional(a), 'a plain resident: optional');
  // (Someone outside the six: marked optional, and the next of the six named instead of the wave: Batch J.)
  assert.match(w, pe.optional(a) ? new RegExp(`^Wake ${a.name} \\(optional\\) · next: `) : new RegExp(`^Wake ${a.name} · \\d (Watcher|Watchers) will come`), w);
  assert.doesNotMatch(w, /console/, 'the wake wins over the meeting');
  G.freed.pop(); a.doubt = 0; a.chosen = false;
});

/* ---------- E6: convinced sleepers wait for Iris; a longer wake reach ---------- */

function day(secs, each) {
  for (let i = 0; i < secs * 30; i++) {
    G.t += 1 / 30; M.MIND.now = G.t; street.updateStreet(1 / 30); if (each) each(i);
    for (const r of G.residents) ag.updateResident(r, 1 / 30);
    M.tickWorld(1 / 30); endFrame();
  }
}

// The rest of the street, out of the way and standing still: the street's own life (a pickpocket, a chat, someone
// staring) is unseeded and would make a test about one sleeper's day depend on the run. (Those reactions are fine in
// the game: a convinced sleeper comes back to their spot afterwards. That is tested on its own below.)
function quietStreet(keep) {
  for (const r of G.residents) if (!keep.includes(r)) { put(r, { x: 40, y: 40 }); r.act = { type: 'idle', t: 1e9 }; r.away = false; }
  G.ushers.length = 0;
}

test('E6: convinced, they stay near where they were convinced and face Iris; the unconvinced go on with their day', () => {
  reset(); put(p, plaza);
  const a = sleeper(4, 3), b = sleeper(5, 1);
  quietStreet([a, b, plain()[6]]);
  put(a, { x: plaza.x + 40, y: plaza.y }); put(b, { x: plaza.x - 40, y: plaza.y });
  a.act = { type: 'idle', t: 0 }; b.act = { type: 'idle', t: 0 };
  const at = { x: a.x, y: a.y };
  let far = 0;
  day(40, () => { far = Math.max(far, Math.hypot(a.x - at.x, a.y - at.y)); });
  assert.ok(far < 60, `stayed within reach of where they were convinced (went ${far | 0} px)`);
  assert.equal(a.act.type, 'wait'); assert.equal(ag.describe(a), 'waiting for you');
  const face = Math.atan2(p.y - a.y, p.x - a.x);
  assert.ok(Math.abs(Math.cos(a.facing) - Math.cos(face)) < 0.05 && Math.abs(Math.sin(a.facing) - Math.sin(face)) < 0.05, 'facing her');
  assert.notEqual(b.act.type, 'wait', 'doubt 1 is not convinced');
  // Pushed off their spot, they come back to it.
  const off = world.randomWalkPoint(at.x + 100, at.y, 30) || { x: at.x + 100, y: at.y };
  put(a, off); a.path = null;
  day(8);
  assert.ok(Math.hypot(a.x - at.x, a.y - at.y) <= ag.WAIT.home + 4, 'back to where they waited');
  // Walking somewhere when convinced: they stop and wait.
  const c = sleeper(6, 2); put(c, { x: plaza.x, y: plaza.y + 40 }); c.act = { type: 'idle', t: 0 };
  day(3);
  c.doubt = 3; const from = { x: c.x, y: c.y };
  day(6);
  assert.equal(c.act.type, 'wait', 'convinced mid-errand: they wait');
  assert.ok(Math.hypot(c.x - from.x, c.y - from.y) < 70);
  // Woken: no longer waiting.
  // Frightened off their spot (a pickpocket, a fight), they run, and then come back and wait again.
  c.act = { type: 'idle', t: 0 }; day(1);
  const home2 = { ...c.convAt };
  assert.notEqual(world.tileAt(Math.floor(home2.x / world.T), Math.floor(home2.y / world.T)), world.ROAD, 'never a spot in the road');
  ag.begin(c, 'flee', { x: c.x + 60, y: c.y }); c.act.from = 'a pickpocket';
  day(20);
  assert.equal(c.act.type, 'wait', 'back to waiting after the fright');
  assert.ok(Math.hypot(c.x - home2.x, c.y - home2.y) <= ag.WAIT.home + 4, 'at their own spot');
  ag.wake(a); assert.equal(a.convAt, null);
  a.dazed = a.awake = false; a.doubt = 0; c.doubt = 0;
});

test('E6: convinced in the road, they wait on the nearest pavement, and the spot stays put', () => {
  reset();
  let road = null;
  for (let j = 4; j < 60 && !road; j++) for (let i = 4; i < 80 && !road; i++) if (world.tileAt(i, j) === world.ROAD && world.walkPx((i + 0.5) * world.T, (j + 0.5) * world.T)) road = { x: (i + 0.5) * world.T, y: (j + 0.5) * world.T };
  assert.ok(road, 'a road in the city');
  const a = sleeper(13, 3); quietStreet([a]); put(p, { x: road.x + 300, y: road.y });
  put(a, road); a.convAt = { ...road }; a.act = { type: 'wait', phase: 'do', t: 0 };
  day(4);
  const spot = { ...a.convAt };
  assert.notEqual(world.tileAt(Math.floor(spot.x / world.T), Math.floor(spot.y / world.T)), world.ROAD, 'moved to the pavement');
  assert.ok(Math.hypot(spot.x - road.x, spot.y - road.y) < 5 * world.T, 'the nearest one');
  put(a, { x: spot.x + 30, y: spot.y }); day(3);
  assert.deepEqual(a.convAt, spot, 'it does not follow them about');
  a.doubt = 0;
});

test('E6: the wake prompt reaches further for someone convinced, and the wake channel holds over it', () => {
  reset(); put(p, plaza);
  const a = sleeper(7, 3); put(a, { x: plaza.x + 80, y: plaza.y }); a.act = { type: 'wait', phase: 'do', t: 0 };
  for (const r of G.residents) if (r !== a && Math.hypot(r.x - p.x, r.y - p.y) < 140) put(r, { x: 40, y: 40 });
  G.oda.hidden = true; p.facing = 0;
  story.streetHint();
  assert.ok(G.hint && G.hint.kind === 'resident' && G.hint.ref === a, 'offered at 80 px: ' + (G.hint && G.hint.text));
  a.doubt = 1; story.streetHint();
  assert.ok(!G.hint || G.hint.ref !== a, 'not convinced: arm\'s length as before');
  assert.ok(pe.WAKE_REACH > 52 && pe.WAKE_REACH <= 100);
  a.doubt = 0; G.oda.hidden = false;
});

/* ---------- E5: the help ladder in stage 1 and the Hall ---------- */

const guide = await import(S + 'guide.js');
const { hall } = await import(S + 'hall.js');

test('E5: stage 1 before the dream: silent at first, then a thought and a line, a shimmer at 40 s, the ring at 60 s', () => {
  reset(); G.stage = 1; G.dreamed = false; G.story.pushed = false; G.objective = ''; guide.resetGuide();
  put(p, plaza);
  const step = secs => { for (let i = 0; i < secs * 10; i++) { G.t += 0.1; story.updateStory(0.1); } };
  step(5);
  assert.equal(G.objective, '', 'nothing said at once: the first waking is hers to find');
  assert.equal(G.guide.mark, null);
  step(17);
  assert.equal(G.guide.rung, 1); assert.match(G.objective, /hum .*clock tower/i);
  assert.equal(G.guide.mark, null, 'no mark yet');
  step(20);
  assert.equal(G.guide.rung, 2);
  assert.ok(G.guide.mark && G.guide.mark.faint, 'a faint shimmer on the stone');
  const ex = { x: world.plaza.tower.x - 80, y: world.plaza.tower.y };
  assert.ok(Math.hypot(G.guide.mark.x - ex.x, G.guide.mark.y - ex.y) < 1, 'on the seam stone itself');
  step(20);
  assert.equal(G.guide.rung, 3); assert.ok(G.guide.mark && !G.guide.mark.faint && G.guide.mark.label, 'the gold ring and its name');
});

test('E5: after the dream the lead is the stranger; in the Hall the lamp, then the cot', () => {
  reset(); G.stage = 1; G.dreamed = true; G.story.pushed = false; guide.resetGuide(); G.oda.hidden = false;
  assert.equal(story.placeLead().id, 'stranger');
  G.oda.hidden = true; assert.equal(story.placeLead(), null, 'nobody to point at while she is away');
  G.oda.hidden = false;
  G.stage = 2; G.realm = 'real'; G.story.toldHall = false; G.campGoal = null;
  const l = story.placeLead();
  assert.equal(l.id, 'lamp'); assert.equal(l.x, hall.camp.x);
  G.story.toldHall = true; assert.equal(story.placeLead().id, 'cot');
  guide.resetGuide();
  for (let i = 0; i < 650; i++) guide.updatePlaceGuide(0.1, story.placeLead());
  assert.equal(G.guide.rung, 3); assert.match(guide.placeLine(story.placeLead()), /cot/);
  // A conversation holds the ladder.
  guide.resetGuide(); for (let i = 0; i < 650; i++) guide.updatePlaceGuide(0.1, story.placeLead(), true);
  assert.equal(G.guide.rung, 0);
  G.realm = 'sim'; G.stage = 4;
});

/* ---------- the small story fixes ---------- */

const LC = await import(S + 'script/climax.js');
const climax = await import(S + 'climax.js');

test('stand-ins are named as stand-ins when Control puts one on', () => {
  reset(); put(p, plaza);
  const fake = { ...plain()[8] };
  const b = plain()[9]; const was = { bot: b.bot, name: b.name };
  b.bot = true; b.name = 'Anouk'; put(b, { x: plaza.x + 120, y: plaza.y });
  G.feed.length = 0;
  const u = ag.possess(b, p);
  assert.ok(G.feed.some(f => /stand-in/.test(f.text)), G.feed.map(f => f.text).join(' / '));
  assert.ok(!G.feed.some(f => /took Anouk's hands/.test(f.text)));
  assert.match(u.name, /Anouk's stand-in/);
  assert.equal(ag.bodyName(fake), fake.name, 'a person is still their own name');
  u.alive = false; b.away = false; Object.assign(b, was);
});

test('the breaker ending counts the people it wakes as the footer does', () => {
  const e = LC.ENDING_1(false, 21);
  assert.match(e.lines[0], /twenty-one people sat up/);
  assert.doesNotMatch(e.lines.join(' '), /thirty/);
  G.pop = 30; G.woken = 9;
  assert.equal(climax.stillUnder(), 21);
  assert.match(LC.footer(9, 30, 0, 12), /^9 of 30 walked out/);
  assert.equal(LC.inWords(30), 'thirty'); assert.equal(LC.inWords(1), 'one');
});

test('E at the tower: just through a door, the other one does not answer a double tap', () => {
  reset();
  G.realm = 'real'; G.fade = null; G.swapAt = G.t;
  G.on.login();
  assert.equal(G.fade, null, 'a second E straight after logging out does not lie her down');
  G.t += story.SWAP_LOCK + 0.01;
  G.on.login();
  assert.ok(G.fade && G.fade.to === 'sim', 'a moment later, it does');
  G.fade = null; G.realm = 'sim';
});

/* ---------- review fixes ---------- */

test('review: a set piece already going badly plays out through a defence; a clean one waits', () => {
  reset(); put(p, plaza);
  const a = sleeper(10, 3); put(a, { x: p.x + 30, y: p.y });
  const b = arc.startBeat('count'); b.seen = 1;
  pe.beginStand(a);
  arc.updateArc(1 / 30);
  assert.equal(G.beat, b, 'a count that has seen her is not wiped');
  assert.match(story.stepFourLine(), /^Defend /, 'the defence is still the line');
  reset(); put(p, plaza); put(a, { x: p.x + 30, y: p.y }); a.dazed = a.awake = false;
  const r = arc.startBeat('run'); r.left = 6;
  pe.beginStand(a); arc.updateArc(1 / 30);
  assert.equal(G.beat, r, 'a seam about to close plays out');
  reset();
});

test('review: the Hall line goes when its lead is done; leads and marks are kept, not made each frame', () => {
  reset(); G.stage = 2; G.realm = 'real'; G.control = 'wren'; G.campGoal = null; G.story.toldHall = false; guide.resetGuide();
  for (let i = 0; i < 250; i++) { G.t += 0.1; story.updateStory(0.1); }
  assert.match(G.objective, /lamp/);
  const l1 = story.placeLead(), m1 = G.guide.mark;
  story.updateStory(0.1);
  assert.equal(story.placeLead(), l1, 'the same lead object'); assert.equal(G.guide.mark, m1, 'the same mark object');
  G.story.toldHall = true; story.updateStory(0.1);
  assert.equal(G.objective, '', 'the lamp line is gone at once');
  G.realm = 'sim'; G.stage = 4;
});

test('review: past arm\'s length a convinced sleeper does not take E from someone walking with her just behind', () => {
  reset(); put(p, plaza); p.facing = 0; G.oda.hidden = true;
  for (const r of G.residents) if (Math.hypot(r.x - p.x, r.y - p.y) < 160) put(r, { x: 40, y: 40 });
  const a = sleeper(11, 3); put(a, { x: p.x + 80, y: p.y }); a.act = { type: 'wait', phase: 'do', t: 0 };
  const w = sleeper(12, 0); Object.assign(w, { awake: true, dazed: true, steady: true, follow: true }); put(w, { x: p.x - 40, y: p.y });
  // (Walking with her, they are moving; the one waiting is not. Set, not left to whatever the last test's frame said.)
  w.moving = true; a.moving = false;
  story.streetHint();
  assert.equal(G.hint && G.hint.ref, w, 'the one beside her wins: ' + (G.hint && G.hint.text));
  w.dazed = w.awake = w.steady = w.follow = false; a.doubt = 0; G.oda.hidden = false;
});

test('review: during the double-tap guard the other door is not offered at all', () => {
  reset(); G.oda.hidden = true;
  const ex = { x: world.plaza.tower.x - 80, y: world.plaza.tower.y };
  put(p, ex); for (const r of G.residents) if (Math.hypot(r.x - p.x, r.y - p.y) < 160) put(r, { x: 40, y: 40 });
  G.swapAt = G.t; story.streetHint();
  assert.ok(!G.hint || G.hint.kind !== 'exit', 'no log-out prompt straight after coming in');
  G.t += story.SWAP_LOCK + 0.01; story.streetHint();
  assert.equal(G.hint && G.hint.kind, 'exit');
  G.oda.hidden = false;
});

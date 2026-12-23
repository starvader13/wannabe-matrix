// Control runs the City (src/civic.js, round 3 half 1): three parts of town and their levels, what counts as trouble,
// the informer's three coins and the receipt, a real curfew (a warning, the task in hand, a café that serves its queue
// and shuts, people walking home together, a quiet street, places opening again), the loudspeakers, never over the
// story or a fight, and the small 'p' section of the checkpoint.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 11; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, resumeStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const st = await import(S + 'street.js');
const cv = await import(S + 'civic.js');
const W = await import(S + 'script/civic.js');
const { MIND } = await import(S + 'mind/senses.js');
const { finishReport } = await import(S + 'mind/brain.js');
const { IDS } = await import(S + 'script/rescues.js');
const { Nm } = await import(S + 'names.js');
const { readFileSync } = await import('node:fs');
const { strings } = await import('./helpers/strings.mjs');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4;
const p = G.player, { ST } = st, C = () => G.civic;
const who = n => G.residents.find(r => r.name === n && !r.bot);
const put = (e, x, y) => { e.x = x; e.y = y; e.kx = e.ky = 0; e.path = null; };
const idle = a => { a.act = { type: 'idle', t: 99 }; a.path = null; a.meal = 0; a.serve = null; a.give = a.recv = null; };
// The whole street for a while, on world time, with Iris standing at her door out of everything.
function run(secs, dt = 1 / 30, each = null) {
  for (let i = 0; i < secs / dt; i++) {
    G.t += dt; G.wt += dt;
    for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
    ag.updateTally(dt);
    p.hp = p.maxHp; G.heat.clear();
    if (each) each();
  }
}
// A calm City, everyone free, nothing on screen.
function reset() {
  cv.initCivic();
  Object.assign(G, { dialog: null, fade: null, help: false, code: false, watch: null, registrar: null, stand: null, beat: null, realm: 'sim', control: 'wren', tallyLine: null, tickLine: null, voice: null, banner: null, scramble: 0, slow: false });
  G.ushers.length = 0; G.heat.clear(); p.away = false; p.ko = 0; p.auto = false;
  put(p, home.door.x, home.door.y + 6);
}
// What one witness saw, as their memory has it (src/mind/brain.js perform): first-hand, a moment ago.
const seen = (what, x, y, t = MIND.now) => ({ what, who: 'player', x, y, t, sal: 0.9, src: 'saw' });
const tell = (a, ep) => { a.act = { type: 'report', t: 0, about: ep, phase: 'do' }; finishReport(a); idle(a); };
const ordinaryIn = k => G.residents.filter(r => st.ordinary(r) && !r.awake && cv.areaAt(r.x) === k);
const spotIn = k => { const b = world.buildings.find(b => b.door && cv.areaAt(b.door.x) === k); return { x: b.door.x, y: b.door.y + 20 }; };

/* ---------- the three parts of town ---------- */

test('three parts of town with plain names: every building in one, the edges down the middle of roads, a notice in each', () => {
  assert.deepEqual([0, 1, 2].map(cv.areaName), ['West Side', 'Clock Square', 'East Side']);
  for (const x of cv.EDGE) assert.equal(world.tileAt(Math.floor(x / world.T), 1), world.ROAD, 'an edge runs down a road');
  for (const b of world.buildings) assert.ok([0, 1, 2].includes(cv.areaAt(b.door.x)));
  assert.equal(cv.areaAt(world.plaza.tower.x), 1, 'the clock tower stands in Clock Square');
  reset();
  for (const k of [0, 1, 2]) assert.ok(C().notices.some(n => n.area === k), 'a notice in ' + cv.areaName(k));
  for (const n of C().notices) assert.ok(world.walkPx(n.rx, n.ry), 'somewhere to stand and read it');
  for (const k of [0, 1, 2]) { const n = cv.noticeOf(k); assert.ok(n.title && n.lines.length && n.foot.includes(cv.areaName(k))); assert.equal(n.level, 0); }
  // The words the player sees: three, and only three.
  assert.deepEqual(W.LEVEL_WORD, [Nm.calm, Nm.watched, Nm.curfew]);
  assert.deepEqual([...new Set(cv.SHOWN)].sort(), [0, 1, 2]);
});

/* ---------- trouble ---------- */

test('one accepted first-hand report makes a part of town Watched; three hands for one moment are one disturbance', () => {
  reset();
  const k = 0, at = spotIn(k), ws = ordinaryIn(k).slice(0, 3);
  for (const a of ws) tell(a, seen('wallrun', at.x, at.y));
  assert.equal(C().areas[k].phase, cv.WATCHED);
  assert.equal(C().areas[k].pending, false, 'one disturbance, not three');
  assert.equal(cv.levelWord(k), Nm.watched);
  assert.equal(C().areas[1].phase, cv.CALM, 'across town nothing changed');
  assert.equal(C().areas[2].phase, cv.CALM);
  for (const a of ws) idle(a);
});

test('gossip, a heard noise, an old memory, a sighting, bullet time, a stand-in and static earn nothing', () => {
  reset();
  const k = 2, at = spotIn(k), a = ordinaryIn(k)[0];
  tell(a, { ...seen('wallrun', at.x, at.y), src: 'told' });
  tell(a, { ...seen('leap', at.x, at.y), src: 'heard' });
  tell(a, seen('climb', at.x, at.y, MIND.now - 30));
  tell(a, seen('seen', at.x, at.y));
  tell(a, seen('bullet', at.x, at.y));
  const bot = { ...a, id: 'b9', bot: true, act: {} };
  assert.equal(cv.civicReport(bot, seen('wallrun', at.x, at.y)), false, 'a stand-in is Control\'s own eyes');
  G.scramble = 5; tell(a, seen('vault', at.x, at.y)); G.scramble = 0;
  // A slipping sleeper tells Control nothing at all.
  a.doubt = 2; assert.equal(cv.civicReport(a, seen('vault', at.x, at.y)), false); a.doubt = 0;
  assert.equal(C().areas[k].phase, cv.CALM);
  assert.equal(C().paid.size, 0, 'and nobody was paid');
});

test('the set pieces are not the City\'s business: a defence, a count, the Warden, any stage but four', () => {
  for (const set of [() => { G.stand = { who: null }; }, () => { G.beat = { kind: 'count' }; }, () => { G.registrar = { alive: true }; }, () => { G.stage = 3; }, () => { G.stage = 5; }]) {
    reset(); set();
    const at = spotIn(0), a = ordinaryIn(0)[0];
    assert.equal(cv.civicReport(a, seen('wallrun', at.x, at.y)), false);
    G.stage = 4;
  }
  reset();
});

/* ---------- the informer ---------- */

test('the first informer is paid exactly three coins, once; a second report, a second witness or a reload pays nothing', () => {
  reset();
  const k = 0, at = spotIn(k), [a, b] = ordinaryIn(k), m = a.money, mb = b.money;
  tell(a, seen('climb', at.x, at.y));
  assert.equal(a.money, m + 3, 'three coins, new money');
  tell(b, seen('climb', at.x, at.y));
  assert.equal(b.money, mb, 'the second hand up for the same moment is not paid');
  const r = C().areas[k].receipt;
  assert.equal(r.id, a.id); assert.equal(cv.noticeOf(k).receipt.line, W.RECEIPT(a.name).line, 'the notice names them');
  assert.match(cv.civicTag(a), /paid 3 coins/, 'so does their prompt');
  // Asked why: a reason, Iris's thought, and only the first time.
  const why = cv.receiptWhy(a, 'greedy');
  assert.deepEqual(why[0], [a.name, W.WHY.greedy]); assert.equal(why[1][1], W.WHY_THINK);
  assert.equal(cv.receiptWhy(a, 'greedy'), null, 'once');
  // Later, the same person reports a second disturbance in the same turn of the day: told, not paid.
  MIND.now += 9;
  tell(a, seen('leap', at.x, at.y));
  assert.equal(a.money, m + 3);
  // A checkpoint and a Continue cannot pay anybody again.
  const s = clean(JSON.parse(JSON.stringify(capture())));
  cv.initCivic(); cv.resumeCivic(s.p);
  tell(a, seen('vault', at.x, at.y, MIND.now));
  assert.equal(a.money, m + 3, 'still three');
  assert.ok(C().paid.has(a.id), 'paid this turn, remembered');
  idle(a); idle(b);
});

/* ---------- the level, over time ---------- */

test('Watched cools back to Calm in a minute; a second disturbance earns a curfew that waits until Iris is free', () => {
  reset();
  const k = 0, at = spotIn(k), [a, b] = ordinaryIn(k);
  tell(a, seen('wallrun', at.x, at.y));
  run(cv.LONG[cv.WATCHED] + 1);
  assert.equal(C().areas[k].phase, cv.CALM, 'nothing more happened: calm again');
  tell(a, seen('wallrun', at.x, at.y));
  MIND.now += 9;
  G.dialog = { pages: ['…'] };                                          // a conversation is open
  tell(b, seen('leap', at.x, at.y));
  assert.equal(C().areas[k].pending, true, 'a curfew is owed');
  run(5);
  assert.equal(C().areas[k].phase, cv.WATCHED, 'and waits for the conversation');
  G.dialog = null; run(0.1);
  assert.equal(C().areas[k].phase, cv.WARN, 'then it starts');
  assert.equal(cv.levelWord(k), Nm.curfew);
  idle(a); idle(b);
});

test('a curfew runs warning, quiet and reopening on the street clock; more trouble cannot stretch it; a shot goes straight to it', () => {
  reset();
  const k = 2, at = spotIn(k), ws = ordinaryIn(k);
  tell(ws[0], seen('shot', at.x, at.y));
  assert.equal(C().areas[k].pending, true, 'a shot is serious enough on its own');
  run(0.1);
  assert.equal(C().areas[k].phase, cv.WARN);
  let t = 0, seenPhases = [];
  run(cv.LONG[cv.WARN] + cv.LONG[cv.QUIET] + cv.LONG[cv.REOPEN] + 2, 1 / 30, () => {
    t += 1 / 30;
    const ph = C().areas[k].phase;
    if (seenPhases[seenPhases.length - 1] !== ph) seenPhases.push(ph);
    // Trouble halfway through changes nothing.
    if (Math.abs(t - 20) < 0.02) { MIND.now += 0; tell(ws[1], seen('wallrun', at.x, at.y)); }
  });
  assert.deepEqual(seenPhases, [cv.WARN, cv.QUIET, cv.REOPEN, cv.CALM]);
  assert.ok(t < cv.LONG[cv.WARN] + cv.LONG[cv.QUIET] + cv.LONG[cv.REOPEN] + 3, 'never longer than the three steps');
  assert.equal(C().areas[k].again, true, 'the next one here is "by popular request"');
});

/* ---------- what a curfew does to the street ---------- */

test('a curfew empties a street: the task in hand is finished and paid, no new shifts, the café serves its queue then shuts, people walk home', () => {
  reset();
  const cafe = ST.cafes.find(s => s.serve && s.wait.length >= 2);
  const k = cv.areaAt(cafe.b.door.x), office = ST.sites.find(s => s.kind !== 'cafe' && cv.areaAt(s.b.door.x) === k && s.spots.length);
  for (const s of ST.cafes) s.queue.length = 0;
  // Staff at the counter, two customers queuing, a clerk mid-task.
  const staff = cafe.staff.map(id => G.byId.get(id)).find(st.ordinary), sp = cafe.spots[0];
  for (const x of cafe.spots) x.who = null;
  idle(staff); put(staff, sp.x, sp.y); staff.act = { type: 'work', phase: 'do', t: 3, dur: 7, age: 0, rp: 0, other: null, site: cafe, spot: sp }; sp.who = staff;
  const shoppers = G.residents.filter(r => st.ordinary(r) && r !== staff && !cafe.staff.includes(r.id)).slice(0, 2);
  shoppers.forEach((c, i) => { idle(c); c.money = 10; c.needs.food = 90; c.eatCd = 0; const at = i ? cafe.wait[0] : cafe.serve; put(c, at.x, at.y); c.act = { type: 'eat', phase: 'travel', cafe }; st.joinQueue(c, cafe); });
  const clerk = office && office.staff.map(id => G.byId.get(id)).find(a => st.ordinary(a) && a !== staff && !shoppers.includes(a));
  if (clerk) { const osp = office.spots[0]; for (const x of office.spots) x.who = null; idle(clerk); put(clerk, osp.x, osp.y); clerk.act = { type: 'work', phase: 'do', t: 2, dur: 7, age: 0, rp: 0, other: null, site: office, spot: osp }; osp.who = clerk; clerk.tasks = 1; }
  const clerkPay = clerk ? clerk.money : 0;
  cv.setPhase(k, cv.WARN);
  // Somebody who arrives now is turned away.
  const late = G.residents.find(r => st.ordinary(r) && ![staff, ...shoppers, clerk].includes(r) && r.money >= 3);
  idle(late); late.act = { type: 'eat', phase: 'travel', cafe };
  assert.equal(st.joinQueue(late, cafe), false, 'shut to new customers'); idle(late); late.act.t = 0.1;     // turned away, and free to go home
  assert.notEqual(st.pickCafe(Object.assign({}, late, { x: cafe.b.door.x, y: cafe.b.door.y })), cafe);
  assert.ok(cv.closedAt(cafe.b));
  const paid = shoppers.map(c => c.money);
  run(cv.LONG[cv.WARN] + 20);
  shoppers.forEach((c, i) => assert.equal(c.money, paid[i] - 3, c.name + ' in the queue was served, and paid once'));
  if (clerk) assert.equal(clerk.money, clerkPay + 6, 'the clerk finished the task in hand and was paid for it, once');
  if (clerk) assert.notEqual(clerk.act.type, 'work', 'and did not start another');
  assert.equal(cafe.queue.length, 0);
  assert.ok(!cafe.spots.some(x => x.who), 'nobody behind the counter: the café has shut');
  // A minute into the quiet, the street has emptied: those sent home are on their way or there. (Three passers-by are
  // put in the street first, so it has someone to empty whichever way the day's walks took everyone else.)
  const out = G.residents.filter(r => st.ordinary(r) && ![staff, ...shoppers, clerk, late].includes(r) && !cafe.staff.includes(r.id) && cv.areaAt(r.x) !== k && cv.sendHome(Object.assign({}, r, { x: cafe.b.door.x }))).slice(0, 3);
  out.forEach((r, i) => { idle(r); r.act.t = 0.1 + i * 0.2; put(r, cafe.b.door.x + (i - 1) * 24, cafe.b.door.y + 30); });
  assert.equal(out.length, 3);
  run(30);
  const sent = G.residents.filter(r => cv.areaAt(r.x) === k && cv.sendHome(r));
  const there = G.residents.filter(r => r.act.type === 'home' && cv.sendHome(r));
  assert.ok(there.length >= sent.length * 0.8, `going home: ${there.length} of ${sent.length}`);
  const gone = out.filter(r => r.act.type === 'home');
  assert.ok(gone.length >= 2, `put out in the shut street, going home: ${gone.length} of 3`);
  assert.ok(!G.residents.some(r => cv.areaAt(r.x) === k && cv.sendHome(r) && r.act.type === 'work' && r.act.phase === 'do'), 'nobody at work');
});

test('people go home staggered, in pairs where they can, to their own spot (not a line at the door); places reopen one by one', () => {
  reset();
  const k = 0, ws = ordinaryIn(k);
  cv.setPhase(k, cv.WARN);
  const early = ws.filter(cv.sendHome).length;
  run(cv.LONG[cv.WARN] * 0.5);
  const mid = ws.filter(r => cv.areaAt(r.x) === k && cv.sendHome(r)).length;
  assert.ok(early < ws.length && mid > early, `staggered: ${early} at once, ${mid} halfway`);
  // Two friends side by side, both free: they go together.
  const P = who('Petra'), O = who('Odette');
  for (const x of [P, O]) { idle(x); x.doubt = 0; }
  cv.setPhase(cv.areaAt(P.home.door.x), cv.QUIET);
  const d = P.home.door; put(P, d.x + 260, d.y + 30); put(O, d.x + 270, d.y + 34);
  for (const t of st.tiesOf(P)) { t.metDay = -1; t.meet = null; }
  ST.paths = 4; P.act = { type: 'idle', t: 0 }; ag.updateResident(P, 1 / 30);
  assert.equal(P.act.type, 'home'); assert.equal(P.act.with, O, 'walking home with her sister'); assert.equal(O.act.with, P);
  // Their spots: different places outside one door, facing one another.
  const a = cv.homeSpot(P), b = cv.homeSpot(O);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 12, 'not on top of each other');
  assert.ok(world.walkPx(a.x, a.y) && world.walkPx(b.x, b.y));
  // Reopening: places come back over it in small groups, not all at once.
  cv.setPhase(k, cv.REOPEN);
  const sites = world.buildings.filter(b => b.site && cv.areaAt(b.door.x) === k);
  const shut0 = sites.filter(cv.closedAt).length;
  MIND.now += cv.LONG[cv.REOPEN] * 0.5;
  const shut1 = sites.filter(cv.closedAt).length;
  MIND.now += cv.LONG[cv.REOPEN] * 0.5;
  assert.ok(shut0 > shut1 && shut1 >= 0 && sites.filter(cv.closedAt).length === 0, `reopening: ${shut0}, ${shut1}, 0 shut`);
});

/* ---------- never over the story ---------- */

test('the story is never sent home: the six, Adrian, Cass, anyone in doubt, woken, following, waiting or being defended', () => {
  reset();
  for (const k of [0, 1, 2]) cv.setPhase(k, cv.QUIET);
  for (const id of IDS) { const a = G.residents.find(r => r.authored === id); if (a) assert.equal(cv.sendHome(a), false, id); }
  assert.equal(cv.sendHome(G.residents.find(r => r.kin)), false, 'Adrian');
  assert.equal(cv.sendHome(G.residents.find(r => r.friend)), false, 'Cass');
  const a = ordinaryIn(0)[0] || G.residents.find(st.ordinary);
  assert.equal(cv.sendHome(a), true, 'an ordinary sleeper goes');
  for (const [k, v] of [['doubt', 1], ['awake', true], ['dazed', true], ['steady', true], ['follow', true], ['chose', true]]) {
    const was = a[k]; a[k] = v; assert.equal(cv.sendHome(a), false, k); a[k] = was;
  }
  G.stand = { who: a }; assert.equal(cv.sendHome(a), false, 'being defended'); G.stand = null;
  // Stage five: the City holds still under the Warden. Nobody is sent home, nothing new is said, and the last
  // sheet stays on the wall. Stage six: the restrictions lift and the paper is blank.
  try {
    G.stage = 5; run(0.1);
    assert.ok(C().areas.every(A => A.phase === cv.QUIET), 'frozen, not cleared');
    assert.equal(cv.sendHome(a), false); assert.equal(cv.closedAt(world.places.cafe[0]), false);
    assert.equal(cv.noticeOf(0).title, W.NOTICE.quiet('x').title, 'the last sheet stays up');
    G.stage = 6; run(0.1);
    assert.ok(C().areas.every(A => A.phase === cv.CALM)); assert.equal(cv.sendHome(a), false);
    assert.equal(cv.noticeOf(0).lines.join(''), '', 'blank after the Warden');
  } finally { G.stage = 4; }
});

test('the loudspeakers and the start of a curfew wait while Iris is in a fight, a scene, playing Max, in the Hall or facing the Warden', () => {
  const blocks = {
    fight: () => { G.ushers.push({ alive: true, leaving: false, target: p, x: p.x + 50, y: p.y }); },
    scene: () => { G.dialog = { pages: ['…'] }; },
    max: () => { G.control = 'tick'; },
    hall: () => { G.realm = 'real'; },
    warden: () => { G.registrar = { alive: true, x: 0, y: 0 }; },
    wanted: () => { G.heat.set('player', 40); },
    defence: () => { G.stand = { who: null }; },
    count: () => { G.beat = { kind: 'count', left: 10 }; },
  };
  for (const [name, block] of Object.entries(blocks)) {
    reset();
    const k = cv.areaAt(p.x), at = { x: p.x, y: p.y }, [a, b] = ordinaryIn(k).length >= 2 ? ordinaryIn(k) : G.residents.filter(st.ordinary);
    tell(a, seen('wallrun', at.x, at.y)); MIND.now += 9; tell(b, seen('leap', at.x, at.y));
    block();
    for (let i = 0; i < 90; i++) { G.t += 1 / 30; cv.updateCivic(1 / 30); if (name === 'wanted') G.heat.set('player', 40); }
    assert.equal(C().areas[k].phase, cv.WATCHED, name + ': the curfew waits');
    assert.ok(!(G.tallyLine && G.tallyLine.pa && G.tallyLine.until > G.t), name + ': nothing over the loudspeakers');
    idle(a); idle(b);
  }
  // Free again: the warning starts, and the loudspeaker says so in Control's own subtitle, labelled as a loudspeaker.
  reset();
  const k = cv.areaAt(p.x), [a, b] = ordinaryIn(k).length >= 2 ? ordinaryIn(k) : G.residents.filter(st.ordinary);
  tell(a, seen('wallrun', p.x, p.y)); MIND.now += 9; tell(b, seen('leap', p.x, p.y));
  for (let i = 0; i < 60; i++) { G.t += 1 / 30; cv.updateCivic(1 / 30); }
  assert.equal(C().areas[k].phase, cv.WARN);
  assert.ok(G.tallyLine && G.tallyLine.pa && G.tallyLine.who === W.SPEAKER, 'a loudspeaker line');
  // Max speaks: the loudspeaker gives way at once, and never holds his line back.
  G.tickLine = { text: 'x', until: G.t + 3 }; cv.updateCivic(1 / 30);
  assert.ok(G.tallyLine.until <= G.t, 'the public line yields');
  idle(a); idle(b);
});

test('a public line waits its turn: eighteen seconds apart, chatter at most every ninety, never someone else\'s line', () => {
  reset();
  G.tallyLine = { text: 'Control, to Iris', until: G.t + 5 };
  const own = G.tallyLine;
  const k = cv.areaAt(p.x), [a] = ordinaryIn(k).length ? ordinaryIn(k) : G.residents.filter(st.ordinary);
  tell(a, seen('wallrun', p.x, p.y));
  for (let i = 0; i < 30; i++) { G.t += 1 / 30; MIND.now += 1 / 30; cv.updateCivic(1 / 30); }
  assert.equal(G.tallyLine, own, 'Control\'s own line to Iris is not cut short or replaced');
  for (let i = 0; i < 30 * 6; i++) { G.t += 1 / 30; MIND.now += 1 / 30; cv.updateCivic(1 / 30); }
  assert.ok(G.tallyLine.pa, 'then the loudspeaker');
  assert.equal(G.tallyLine.text, W.PA.watched(cv.areaName(k)), 'first the request for information');
  const t0 = C().saidT, said = [];
  const tick = secs => { for (let i = 0; i < 30 * secs; i++) { G.t += 1 / 30; MIND.now += 1 / 30; cv.updateCivic(1 / 30); if (C().saidT !== said[said.length - 1]?.t && C().saidT !== t0) said.push({ t: C().saidT, text: G.tallyLine.text }); } };
  tick(25);
  assert.equal(said.length, 1); assert.equal(said[0].text, W.PA.paid(), 'then the thanks, waiting its turn');
  assert.ok(said[0].t - t0 >= 18, 'eighteen seconds after');
  C().line = { text: 'more', area: k, prio: 1, at: MIND.now };
  tick(30);
  assert.equal(said.length, 1, 'more chatter waits ninety seconds');
  idle(a);
});

test('Iris at a café Control has shut is served anyway, once a curfew', () => {
  reset();
  const cafe = ST.cafes[0], k = cv.areaAt(cafe.b.door.x);
  for (const x of cafe.spots) x.who = null;
  cv.setPhase(k, cv.QUIET);
  cv.irisAte(cafe.b);
  // Said when Iris is free (never over a fight or a scene): it waits in line, then plays.
  assert.equal(C().ctl.text, W.KEPT_OPEN);
  G.tallyLine = null; C().saidT = -99; cv.updateCivic(0.05);
  assert.equal(G.tallyLine.text, W.KEPT_OPEN);
  G.tallyLine = null; C().ctl = null; cv.irisAte(cafe.b);
  assert.equal(C().ctl, null, 'once');
});

/* ---------- the save ---------- */

test('the politics section round-trips every state, is tiny, and junk reads as a calm City', () => {
  reset();
  assert.equal(cv.civicSnapshot(), null, 'a calm City saves nothing');
  const A = C().areas;
  cv.setPhase(0, cv.QUIET); A[0].left = 31.2; A[0].again = true; A[0].paid = true; A[0].receipt = { id: 'r17', name: G.byId.get('r17').name, read: true };
  cv.setPhase(1, cv.WATCHED); A[1].pending = true;
  cv.setPhase(2, cv.REOPEN); A[2].left = 3;
  for (let i = 0; i < 36; i++) C().paid.add('r' + i);
  const s = cv.civicSnapshot();
  assert.equal(s.length, 65, 'version c: half 2 adds mood, names, Max and the Hall (65 letters)');
  cv.initCivic(); cv.resumeCivic(s);
  assert.deepEqual(C().areas.map(a => a.phase), [cv.QUIET, cv.WATCHED, cv.REOPEN]);
  assert.equal(Math.round(C().areas[0].left), 32, 'rounded up');
  assert.equal(C().areas[0].receipt.id, 'r17'); assert.equal(C().areas[0].receipt.read, true);
  assert.equal(C().areas[1].pending, true); assert.equal(C().areas[0].again, true);
  // Everyone paid this turn stays paid; Adrian and the six can never have been, and a save that says so is not believed.
  const orig = [...Array(36).keys()].map(i => G.byId.get('r' + i)).filter(r => r && st.ordinary(r));
  assert.equal(C().paid.size, orig.length, 'everyone ordinary paid this turn stays paid');
  assert.ok(!C().paid.has(G.residents.find(r => r.kin).id), 'never Adrian');
  for (const junk of [undefined, null, 7, '', 'b' + s.slice(1), s.slice(0, 64), s.replace(/./g, '!'), 'aZAAAAAAAAAAAAAAAAA', 'cZ' + s.slice(2), { p: s }]) {
    cv.initCivic(); cv.resumeCivic(junk);
    assert.ok(C().areas.every(a => a.phase === cv.CALM), 'calm after ' + JSON.stringify(junk));
  }
  // Through the real checkpoint and a Continue: a curfew comes back with its time, nobody is pursued.
  reset();
  cv.setPhase(1, cv.QUIET); C().areas[1].left = 20;
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  assert.equal(typeof snap.p, 'string');
  cv.initCivic(); resumeStory(snap);
  assert.equal(C().areas[1].phase, cv.QUIET); assert.ok(Math.abs(C().areas[1].left - 20) < 1.01);
  assert.equal(G.heat.get('player') || 0, 0);
  G.stage = 4;
});

test('all the words live in src/script/civic.js and use the names table', () => {
  // No sentence in the logic files: every line the player reads comes from the script.
  for (const f of ['../src/civic.js', '../src/civic3d.js', '../src/ui/civic.js']) {
    const said = strings(readFileSync(new URL(f, import.meta.url), 'utf8')).map(x => x.text).filter(t => / [a-z]+ [a-z]+/.test(t) && !/px|\$\{|Helvetica|rgba/.test(t));
    assert.deepEqual(said, [], f);
  }
  const words = readFileSync(new URL('../src/script/civic.js', import.meta.url), 'utf8');
  assert.ok(!/\b(Lethe|Argus|Elysium|Shades?)\b/.test(words.replace(/^\s*\/\/.*$/gm, '')));
});

/* ---------- regressions from the independent review ---------- */

const ui = await import(S + 'ui/civic.js');
const tickC = (secs, each) => { for (let i = 0; i < secs * 30; i++) { G.t += 1 / 30; MIND.now += 1 / 30; cv.updateCivic(1 / 30); if (each) each(); } };

test('review 1: a loudspeaker line for another part of town never plays where Iris is', () => {
  reset();
  put(p, spotIn(0).x, spotIn(0).y); cv.initCivic();
  G.dialog = { pages: ['…'] };
  const [a, b] = ordinaryIn(0), at = spotIn(0);
  tell(a, seen('wallrun', at.x, at.y)); MIND.now += 9; tell(b, seen('leap', at.x, at.y));
  assert.equal(C().areas[0].pending, true, 'a curfew owed in the West Side');
  put(p, spotIn(2).x, spotIn(2).y); tickC(1);
  G.dialog = null;
  const heard = [];
  tickC(120, () => { if (G.tallyLine && G.tallyLine.pa && !heard.includes(G.tallyLine.text)) heard.push(G.tallyLine.text); });
  assert.notEqual(C().areas[0].phase, cv.WATCHED, 'the curfew ran over there');
  assert.deepEqual(heard, [], 'and nothing of it was heard in the East Side');
  idle(a); idle(b);
});

test('review 2: the receipt and the prompt drop an informer who is silenced, taken over, woken or out', () => {
  for (const [k, v] of [['alive', false], ['away', true], ['awake', true], ['out', true]]) {
    reset();
    const at = spotIn(0), a = ordinaryIn(0)[0];
    tell(a, seen('climb', at.x, at.y));
    assert.ok(cv.noticeOf(0).receipt && cv.receiptFor(a), 'named at first');
    const was = a[k]; a[k] = v;
    assert.equal(cv.noticeOf(0).receipt, null, k + ': off the notice');
    assert.equal(cv.receiptFor(a), null, k + ': off the prompt');
    cv.updateCivic(1 / 30);
    assert.equal(C().areas[0].receipt, null, k + ': taken down for good');
    a[k] = was; idle(a);
  }
  // A Continue does not bring back a receipt for someone who has gone out.
  reset();
  const at = spotIn(0), a = ordinaryIn(0)[0];
  tell(a, seen('climb', at.x, at.y));
  const s = cv.civicSnapshot(); a.out = true;
  cv.initCivic(); cv.resumeCivic(s);
  assert.equal(C().areas[0].receipt, null);
  a.out = false; idle(a);
});

test('review 3: the notice card stays readable on small landscape phones (body text 11 px or more, on screen)', () => {
  for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) {
    const b = ui.cardBox(w, h, { touch: true });
    assert.ok(b.wide);
    assert.ok(ui.WIDE_BODY * b.k >= 11, `${w}x${h}: body ${(ui.WIDE_BODY * b.k).toFixed(1)} px`);
    // As tall as its words need (type measured at about half its size a letter), and never more than half the screen.
    const m = { font: '', measureText(t) { return { width: String(t).length * 0.55 * parseFloat(this.font.split(' ')[1]) }; } };
    const n = { ...W.NOTICE.watched('West Side'), receipt: W.RECEIPT('Greta'), level: 1 }, ch = ui.wideHeight(m, b.cw, n, b.k);
    assert.ok(b.x >= 8 && b.x + b.cw <= w - 8 && b.y >= 0 && ch <= b.maxCh, `${w}x${h}: on screen, ${b.cw}x${ch}`);
    assert.ok(b.x >= 222 || b.x + b.cw <= 222 || w < 600, `${w}x${h}: clear of the vitals`);
  }
  const d = ui.cardBox(1280, 720, {});
  assert.equal(d.wide, false); assert.equal(d.cw, 236);
});

test('review (half 2): the longest new cards (a second account, a correction, paid leave) with their receipts fit in both views', () => {
  const long = G.residents.map(r => r.name).sort((a, b) => b.length - a.length)[0];
  const m = { font: '', measureText(t) { return { width: String(t).length * 0.55 * parseFloat(this.font.split(' ')[1]) }; } };
  const cards = [
    { ...W.LEAVE.signed(long), foot: 'Clock Square · Watched', receipt: W.RECEIPT_BACK(long), level: 1 },
    { ...W.LEAVE.notice(long), foot: 'Clock Square · Curfew', receipt: W.RECEIPT(long), level: 2 },
    { ...W.CORRECTION('Clock Square', 'WATCHED'), receipt: W.RECEIPT(long), level: 1 },
  ];
  for (const n of cards) {
    for (const [w, h] of [[844, 390], [667, 375], [568, 320]]) {
      const b = ui.cardBox(w, h, { touch: true }), ch = ui.wideHeight(m, b.cw, n, b.k);
      assert.ok(ch <= b.maxCh, `${n.title} at ${w}x${h}: ${ch} of ${b.maxCh}`);
    }
    // The desktop sheet: the slip sits above the foot, never pushed down into it.
    const tr = [], x = { ...m, save() {}, restore() {}, rotate() {}, fillRect() {}, strokeRect() {}, beginPath() {}, arc() {}, fill() {}, setLineDash() {}, fillText() {}, translate(a, b) { tr.push([a, b]); } };
    const W0 = 236, H0 = W0 * ui.SHEET.h / ui.SHEET.w, u = W0 / 100;
    ui.paintSheet(x, 0, 0, W0, H0, n);
    const slip = tr[tr.length - 1];
    assert.ok(slip[1] + 13.5 * u <= H0 - 17 * u + 0.5, `${n.title}: the slip clears the foot on the sheet`);
  }
});

test('review 4: a Continue during a second curfew keeps the second curfew\'s notice', () => {
  reset();
  cv.setPhase(0, cv.WARN); C().areas[0].again = true; C().areas[0].repeat = true;
  assert.equal(cv.noticeOf(0).title, W.NOTICE.again('x').title);
  const s = cv.civicSnapshot();
  cv.initCivic(); cv.resumeCivic(s);
  assert.equal(cv.noticeOf(0).title, W.NOTICE.again('x').title);
});

test('review 5: the reasons for telling fit any trouble, not just a wall or a height', () => {
  for (const line of Object.values(W.WHY)) assert.ok(!/wall|up there|roof|height|climb|running up|jump|leap/i.test(line), line);
});

test('review 6: a worker on the way in when the warning starts gets no task and no pay, and goes off', () => {
  reset();
  const a = G.residents.find(r => st.ordinary(r) && r.work && r.work.site && !r.awake);
  const k = cv.areaAt(a.work.door.x);
  idle(a); ag.begin(a, 'work');
  assert.equal(a.act.type, 'work'); assert.equal(a.act.phase, 'travel');
  const sp = a.act.spot, m = a.money;
  cv.setPhase(k, cv.WARN);
  put(a, sp.x, sp.y); a.path = [];
  for (let i = 0; i < 30 * 10; i++) { G.t += 1 / 30; ag.updateResident(a, 1 / 30); }
  assert.equal(a.money, m, 'nothing paid');
  assert.ok(!(a.act.type === 'work' && a.act.phase === 'do'), 'not working');
  assert.notEqual(sp.who, a, 'the place is let go');
  idle(a); ag.begin(a, 'work');
  assert.notEqual(a.act.type, 'work', 'no new shift while shut');
  idle(a);
});

test('review 7: a curfew owed while Iris is never free runs out after two minutes', () => {
  reset();
  G.dialog = { pages: ['…'] };
  const k = cv.areaAt(p.x), [a, b] = ordinaryIn(k).length >= 2 ? ordinaryIn(k) : G.residents.filter(st.ordinary);
  tell(a, seen('wallrun', p.x, p.y)); MIND.now += 9; tell(b, seen('leap', p.x, p.y));
  assert.equal(C().areas[k].pending, true);
  tickC(100); assert.equal(C().areas[k].phase, cv.WATCHED, 'still owed at 100 s');
  tickC(25); assert.equal(C().areas[k].phase, cv.CALM, 'dropped after two minutes');
  G.dialog = null; idle(a); idle(b);
});

test('review 9: the flat view reads only the level; the card is painted once, not every frame', () => {
  const src = readFileSync(new URL('../src/ui/civic.js', import.meta.url), 'utf8');
  const flat = src.slice(src.indexOf('export function flatNotices'));
  assert.ok(!/noticeOf/.test(flat) && /levelOf/.test(flat));
  reset();
  let paints = 0;
  const fake = () => new Proxy({}, { get: (o, k) => k === 'measureText' ? s => ({ width: String(s).length * 6 }) : k === 'getTransform' ? () => ({ a: 1 }) : k in o ? o[k] : (k === 'fillText' ? () => { paints++; } : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fake() }) };
  try {
    const n = C().notices[0]; put(p, n.rx, n.ry);
    ui.noticeCard(fake(), 844, 390, { touch: true, still: true });
    const first = paints; assert.ok(first > 0, 'painted');
    for (let i = 0; i < 5; i++) { G.t += 1 / 30; ui.noticeCard(fake(), 844, 390, { touch: true, still: true }); }
    assert.equal(paints, first, 'not painted again while nothing changed');
    C().rev++; ui.noticeCard(fake(), 844, 390, { touch: true, still: true });
    assert.ok(paints > first, 'painted again when it changes');
  } finally { delete globalThis.document; reset(); }
});

test('review 10: Control\'s café line never cuts off a story line; it waits for the next meal', () => {
  reset();
  const cafe = ST.cafes[0], k = cv.areaAt(cafe.b.door.x);
  for (const x of cafe.spots) x.who = null;
  cv.setPhase(k, cv.QUIET);
  const story = G.tallyLine = { text: 'a line of the story', until: G.t + 5 };
  cv.irisAte(cafe.b);
  assert.equal(G.tallyLine, story, 'left alone');
  G.tallyLine = null; cv.irisAte(cafe.b);
  assert.equal(C().ctl.text, W.KEPT_OPEN, 'said next time, once Iris is free');
});

test('review 11: trouble while places reopen keeps the part of town Watched afterwards, and pays its informer', () => {
  reset();
  const k = 0, at = spotIn(k), [a] = ordinaryIn(k), m = a.money;
  cv.setPhase(k, cv.REOPEN);
  tell(a, seen('vault', at.x, at.y));
  assert.equal(a.money, m + 3, 'paid');
  tickC(cv.LONG[cv.REOPEN] + 1);
  assert.equal(C().areas[k].phase, cv.WATCHED, 'Watched, as the corner said');
  assert.equal(C().areas[k].pending, false, 'not owed a curfew yet');
  // And without trouble it goes back to Calm as before.
  reset(); cv.setPhase(1, cv.REOPEN); tickC(cv.LONG[cv.REOPEN] + 1);
  assert.equal(C().areas[1].phase, cv.CALM);
  idle(a);
});

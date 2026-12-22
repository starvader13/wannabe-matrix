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
  assert.equal(st.joinQueue(late, cafe), false, 'shut to new customers'); idle(late);
  assert.notEqual(st.pickCafe(Object.assign({}, late, { x: cafe.b.door.x, y: cafe.b.door.y })), cafe);
  assert.ok(cv.closedAt(cafe.b));
  const paid = shoppers.map(c => c.money);
  run(cv.LONG[cv.WARN] + 20);
  shoppers.forEach((c, i) => assert.equal(c.money, paid[i] - 3, c.name + ' in the queue was served, and paid once'));
  if (clerk) assert.equal(clerk.money, clerkPay + 6, 'the clerk finished the task in hand and was paid for it, once');
  if (clerk) assert.notEqual(clerk.act.type, 'work', 'and did not start another');
  assert.equal(cafe.queue.length, 0);
  assert.ok(!cafe.spots.some(x => x.who), 'nobody behind the counter: the café has shut');
  // A minute into the quiet, the street has emptied: those sent home are on their way or there.
  run(30);
  const sent = G.residents.filter(r => cv.areaAt(r.x) === k && cv.sendHome(r));
  const there = G.residents.filter(r => r.act.type === 'home' && cv.sendHome(r));
  assert.ok(sent.length > 0 && there.length >= sent.length * 0.8, `going home: ${there.length} of ${sent.length}`);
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
  // And nothing at all from stage five: the Warden owns the street, and the restrictions lift.
  G.stage = 5; run(0.1);
  assert.ok(C().areas.every(A => A.phase === cv.CALM)); assert.equal(cv.sendHome(a), false);
  G.stage = 4;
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
  assert.equal(G.tallyLine.text, W.KEPT_OPEN);
  G.tallyLine = null; cv.irisAte(cafe.b);
  assert.equal(G.tallyLine, null, 'once');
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
  assert.equal(s.length, 19);
  cv.initCivic(); cv.resumeCivic(s);
  assert.deepEqual(C().areas.map(a => a.phase), [cv.QUIET, cv.WATCHED, cv.REOPEN]);
  assert.equal(Math.round(C().areas[0].left), 32, 'rounded up');
  assert.equal(C().areas[0].receipt.id, 'r17'); assert.equal(C().areas[0].receipt.read, true);
  assert.equal(C().areas[1].pending, true); assert.equal(C().areas[0].again, true);
  assert.equal(C().paid.size, 36, 'everyone paid this turn stays paid');
  for (const junk of [undefined, null, 7, '', 'b' + s.slice(1), s.slice(0, 18), s.replace(/./g, '!'), 'aZAAAAAAAAAAAAAAAAA', { p: s }]) {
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

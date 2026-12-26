// The camp (src/camp.js): the day clock, food and rations, the sick and the medic, the cook and the fixer, how people
// lean, every council issue and what follows from it, the three consequences, and saving. The core is driven
// directly; the dice are loaded where an outcome is a roll.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, listen } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, resumeStory } = await import(S + 'story.js');
const { initHall, updateHall, hall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const { updateDialog } = await import(S + 'ui.js');
const C = await import(S + 'camp.js');
const { MIND } = await import(S + 'mind/senses.js');
const T = await import(S + 'script/camp.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const all = G.residents.slice();
const silent = [];
listen('silent', r => silent.push(r && r.name));

// A camp with the named six (or some of them) and any number of unnamed people, Iris standing in the Hall.
function camp({ six = ['cass', 'nico', 'ines', 'bas', 'elias', 'mira'], extra = 0, hunger = true } = {}) {
  // A fresh world for each test: the dead are forgotten first (takeBackOne never brings back someone who died out here).
  G.camp = null; if (G.story) { G.story.silentIds = []; G.story.silent = []; }
  for (const r of G.freed.slice()) ag.takeBackOne(r);
  for (const r of all) { r.idle = false; r.under = false; }
  G.camp = C.freshCamp(7); C.dice.fn = null;
  G.bodyOff = !hunger; G.stage = 4; G.over = null; G.dialog = null; G.help = false; G.raid = null; G.goal = 9;
  G.realm = 'real'; G.control = 'wren'; G.watch = null; G.code = null; G.fade = null;
  hall.daze = 0; hall.seen = 0; hall.lampOff = 0; hall.grace = 1e9; hall.wardens.length = 0;
  for (const id of six) { const r = all.find(x => x.authored === id); ag.restoreFreed(r); C.addMember(r, { weak: 0 }); }
  const plain = all.filter(r => !r.authored && !r.kin && !r.out && r.alive).slice(0, extra);
  for (const r of plain) { ag.restoreFreed(r); C.addMember(r, { weak: 0 }); }
  G.pending.length = 0;
  return G.camp;
}
const member = (c, id) => c.members.find(m => G.byId.get(m.id)?.authored === id);
const plainOne = c => c.members.find(m => !G.byId.get(m.id)?.authored);
const loaded = (...rolls) => { let i = 0; C.dice.fn = () => rolls[Math.min(i++, rolls.length - 1)]; };
const pick = (label) => { const o = G.dialog.options.find(o => o.label === label || o.label.startsWith(label)); assert.ok(o, 'option ' + label); o.fn(); };
beforeEach(() => { C.dice.fn = null; silent.length = 0; });

test('the day clock: four ticks a second at most, a day is eight minutes, and dawn turns the page', () => {
  const c = camp();
  c.t = 0; c.acc = 0;
  C.updateCamp(0.1); assert.equal(c.t, 0, 'nothing until a quarter of a second has gathered');
  C.updateCamp(0.2); assert.ok(Math.abs(c.t - 0.3) < 1e-9, 'then all of it at once');
  assert.equal(C.DAY, 480);
  c.t = C.DAY - 0.1; C.tick(c, 0.25);
  assert.equal(c.day, 2); assert.ok(c.t < 1, 'a new day');
  c.t = C.DAY * 0.2; assert.equal(C.phase(c), 0); assert.equal(C.dark(c), 0);
  c.t = C.DAY * 0.5; assert.equal(C.phase(c), 1);
  c.t = C.DAY * 0.7; assert.equal(C.phase(c), 2); assert.ok(C.dark(c) > 0 && C.dark(c) < 0.6, 'evening dims');
  c.t = C.DAY * 0.9; assert.equal(C.phase(c), 3); assert.equal(C.dark(c), 1);
});

test('rations: everyone eats a tin a day each at full, half at half, and Iris eats the same ration', () => {
  const c = camp({ six: ['cass', 'bas'] });
  c.tins = 20; c.ration = 'full';
  const need = C.needPerDay(c);
  assert.equal(need, 3, 'two out here and Iris');
  C.dawn(c); assert.equal(c.tins, 17); assert.equal(c.fed, 1);
  c.ration = 'half'; C.dawn(c); assert.equal(c.tins, 15.5); assert.equal(c.fed, 0.5);
  c.ration = 'quarter'; c.tins = 4; G.player.body = 50; c.fed = 0.25; c.ate = 0; c.shared = 0;
  assert.equal(C.feedIris(), 45 * 0.25, 'her portion is a quarter tin'); assert.equal(c.tins, 4, 'counted out at dawn, not taken twice');
  assert.equal(C.feedIris(), 0, 'one portion a day');
  c.tins = 3.75; hall.crate = 3; assert.equal(hall.crate, 3); assert.ok(Math.abs(c.tins - 3.75) < 1e-9, 'the crate shows whole tins and keeps the part');
});

test('running out: the camp goes hungry, loses health and spirits, and leans away from patience', () => {
  const c = camp({ six: ['cass', 'bas', 'mira'] });
  c.tins = 1; c.ration = 'full';
  const h0 = c.members.map(m => m.health), m0 = c.members.map(m => m.morale), ret0 = c.members.map(m => m.st.ret);
  loaded(0.99);                                                   // nobody falls sick from it today
  C.dawn(c);
  assert.equal(c.tins, 0); assert.ok(c.fed < 0.3, 'a quarter of what was needed');
  c.members.forEach((m, i) => { assert.ok(m.health < h0[i]); assert.ok(m.morale < m0[i]); assert.ok(m.st.ret > ret0[i] - 0.02); });
  assert.ok(c.news.some(n => n[0] === 'hungry'));
});

test('the weak: three days to find their feet, working at half until then, and only when fed', () => {
  const c = camp({ six: ['cass'] });
  const m = member(c, 'cass'); m.weak = 2; c.tins = 99;
  const weakYield = C.yieldPerDay(c); m.weak = 0; const fullYield = C.yieldPerDay(c); m.weak = 2;
  assert.ok(weakYield < fullYield, 'a weak forager brings less');
  loaded(0.99);
  C.dawn(c); assert.equal(m.weak, 1);
  c.tins = 0; C.dawn(c); assert.equal(m.weak, 1, 'not on an empty stomach');
  c.tins = 99; C.dawn(c); assert.equal(m.weak, 0);
});

test('sickness and the medic: treated at dawn, certain with a dose; nobody named ever dies; others can', () => {
  let c = camp({ six: ['ines', 'cass'] });
  const cass = member(c, 'cass'); cass.sick = true; cass.health = 30; c.medicine = 1; c.tins = 99;
  loaded(0.99);
  C.dawn(c); assert.equal(cass.sick, false, 'the medic used the dose'); assert.equal(c.medicine, 0);
  c = camp({ six: ['cass'] });
  const k = member(c, 'cass'); k.sick = true; k.health = 5; c.tins = 0;
  loaded(0.99);
  C.dawn(c); assert.ok(k.health >= 8 && !k.gone, 'Cass falls ill and stops working, but never dies');
  c = camp({ six: [], extra: 1 });
  const p = plainOne(c); p.sick = true; p.health = 2; c.tins = 0;
  loaded(0.99);
  G.realm = 'sim';
  C.dawn(c); assert.equal(p.gone, null); assert.ok(p.fading, 'gone in all but the telling'); assert.deepEqual(silent, [], 'nothing is said in the city');
  G.realm = 'real'; C.tick(c, 0.25);
  assert.equal(p.gone, 'died'); assert.deepEqual(silent, [G.byId.get(p.id).name], 'back in the Hall: the line goes silent');
});

test('the medic heals Iris too: her body settles higher and faster', () => {
  const c = camp({ six: ['cass'] });
  c.fed = 1; const without = C.bodyTarget(c);
  C.assign(member(c, 'cass').id, 'medic');
  assert.ok(C.bodyTarget(c) > without);
  const p = { body: 40 }; C.settleBody(p, 10); assert.ok(p.body > 42);
});

test('the cook makes the tins go further; the fixer makes blankets, and the cold makes people ill', () => {
  let c = camp({ six: ['cass', 'bas'] });
  const plain = C.needPerDay(c);
  C.assign(member(c, 'cass').id, 'cook');
  assert.ok(C.needPerDay(c) < plain, 'a cook cuts what a day costs');
  c = camp({ six: ['bas', 'cass'] }); c.tins = 99;
  loaded(0.99);
  C.dawn(c); C.dawn(c);
  assert.equal(c.blankets, 2, 'one a day');
  const reassigned = camp({ six: ['bas'] }); C.assign(member(reassigned, 'bas').id, 'forager');
  assert.equal(G.byId.get(member(reassigned, 'bas').id).role, 'forager', 'the panel moves them to other work');
});

test('stances drift: losses make Breakers, good days make Keepers, and everyone pulls back to who they are', () => {
  const c = camp({ six: ['cass', 'nico'] }); c.tins = 99;
  const cass = member(c, 'cass');
  cass.morale = 90; const kee0 = cass.st.kee;
  loaded(0.99); C.dawn(c);
  assert.ok(cass.st.kee > kee0, 'a good day');
  const brk0 = cass.st.brk; c.hurt = 2; C.dawn(c);
  assert.ok(cass.st.brk > brk0, 'two lost yesterday');
  for (const m of c.members) { m.st = { ret: 0.8, brk: 0.1, kee: 0.1 }; }
  assert.equal(C.lead(c), 'ret');
  const s = C.balance(c); assert.ok(Math.abs(s.ret + s.brk + s.kee - 1) < 1e-9);
});

test('meetings are called after the second and fourth rescue, and wait at the lamp for Iris', () => {
  const c = camp({ six: [] });
  c.joined = 0;
  const [a, b, d, e] = all.filter(r => !r.authored && !r.kin && !r.out && r.alive);
  for (const r of [a, b]) { ag.restoreFreed(r); C.joined(r); }
  assert.deepEqual(c.queue, ['two']);
  for (const r of [d, e]) { ag.restoreFreed(r); C.joined(r); }
  assert.deepEqual(c.queue, ['four'], 'the fourth takes the place of the second, still waiting (Batch H: never two stacked)');
  // At the lamp, the hint says so, and E opens it.
  const m = hall.me; m.x = hall.camp.x; m.y = hall.camp.y - 40; hall.grace = 1e9;
  updateHall(0.016);
  assert.equal(G.hint?.kind, 'council');
  assert.equal(C.startCouncil(), true);
  assert.ok(G.dialog.locked && G.dialog.options.length >= 3, 'a locked scene with choices and abstaining');
  assert.equal(G.dialog.options.at(-1).label, T.ABSTAIN);
  G.dialog = null; c.queue.length = 0;
});

test('the tins: each choice sets the ration, and abstaining lets the camp lean decide', () => {
  for (const [label, ration] of [['Full', 'full'], ['Half', 'half'], ['Quarter', 'quarter']]) {
    const c = camp(); c.queue.push('two');
    C.startCouncil(); pick(label);
    assert.equal(c.ration, ration); assert.equal(c.last.issue, 'rations'); assert.equal(c.queue.length, 0);
    assert.equal(G.dialog.speaker, 'The camp', 'one closing line');
    G.dialog = null;
  }
  const c = camp(); for (const m of c.members) m.st = { ret: 0.1, brk: 0.8, kee: 0.1 };
  c.queue.push('two'); C.startCouncil(); pick(T.ABSTAIN);
  assert.equal(c.ration, 'quarter', 'the Breakers carried it');
  assert.ok(G.dialog.pages[0].startsWith(T.ABSTAINED));
  G.dialog = null;
});

test('the old man: woken, he joins weak or his line goes quiet; left asleep, he stays', () => {
  let c = camp({ six: ['ines'] });
  const man = C._test.oldMan(c); assert.ok(man && !man.out);
  assert.equal(C.pickIssue(c, 'crash'), 'ines');
  loaded(0.01);
  let out = C.decide(c, 'oldman', 'wake');
  assert.ok(man.out && G.freed.includes(man)); const m = c.members.find(x => x.id === man.id);
  assert.equal(m.weak, 5); assert.ok(out.length > 10);
  c = camp({ six: ['cass'] });
  const man2 = C._test.oldMan(c); loaded(0.99);
  out = C.decide(c, 'oldman', 'wake');
  assert.equal(man2.alive, false); assert.ok(silent.includes(man2.name)); assert.ok(c.left.includes(man2.name));
  c = camp({ six: ['cass'] });
  const man3 = C._test.oldMan(c); C.decide(c, 'oldman', 'leave');
  assert.ok(man3.alive && !man3.out); assert.equal(c.done.oldman, 'leave');
});

test("Elias's raid: success shuts the bay for three days; failure costs someone or hurts him; staying is safe", () => {
  let c = camp({ six: ['elias', 'cass'], extra: 1 });
  hall.wardens.push({}, {}); loaded(0.01);
  C.decide(c, 'raid', 'go');
  assert.equal(c.bay, 3); assert.equal(hall.wardens.length, 1, 'one Drone fewer');
  assert.ok(C.bayShut(c));
  c = camp({ six: ['elias', 'cass'], extra: 1 });
  const p = plainOne(c), r = G.byId.get(p.id); loaded(0.99);
  C.decide(c, 'raid', 'go');
  assert.ok(!G.freed.includes(r) && !r.out, 'taken back to the city'); assert.equal(p.gone, 'taken');
  c = camp({ six: ['elias', 'cass'] }); loaded(0.99);
  const out = C.decide(c, 'raid', 'go');
  assert.equal(out, T.ISSUES.raid.options[0].out.hurt); assert.ok(member(c, 'elias').sick, 'Elias is hurt, never lost');
  c = camp({ six: ['elias'] }); C.decide(c, 'raid', 'stay'); assert.equal(c.bay, 0); assert.equal(c.done.raid, 'stay');
});

test('Ines: let her go back (she still counts as walked out), or ask her to stay; the lie changes the question', () => {
  let c = camp({ six: ['ines', 'cass'] });
  const ines = member(c, 'ines'), r = G.byId.get(ines.id);
  C.decide(c, 'ines', 'go');
  assert.equal(ines.gone, 'back'); assert.ok(G.freed.includes(r), 'still counted for the story'); assert.ok(r.under && r.idle);
  c = camp({ six: ['ines'] }); C.decide(c, 'ines', 'stay'); assert.equal(member(c, 'ines').gone, null);
  c = camp({ six: ['ines'] }); G.story.inesLie = true; c.queue.push('crash');
  const mt = C.meeting(c);
  assert.equal(mt.key, 'ines'); assert.equal(mt.options[1].label, T.ISSUES.ines.liedStay.label);
  const t0 = member(c, 'ines').trust; C.decide(c, 'ines', 'stay');
  assert.ok(member(c, 'ines').trust < t0, 'she knows now'); G.story.inesLie = false;
});

test("Max's console: watching the street gives slack and brings raids sooner; watching the Hall blinds the Drones", () => {
  let c = camp(); G.op.unlocked = true; G.op.slackMax = 100; G.op.slack = 50; c.raidIn = 2;
  C.decide(c, 'console', 'street');
  assert.equal(G.op.slackMax, 130); assert.equal(c.raidIn, 1); assert.ok(C.droneScale(c) > 1);
  c = camp(); C.decide(c, 'console', 'hall'); assert.ok(C.droneScale(c) < 1);
  G.op.slackMax = 100;
});

test('going back in: reach the cot in time and talk them round, or let them go; too late and they are under', () => {
  const night = c => { c.t = C.DAY * 0.85; for (const m of c.members) { m.morale = 20; m.st = { ret: 0.8, brk: 0.1, kee: 0.1 }; } };
  let c = camp({ six: ['cass', 'mira'] }); night(c);
  C._test.startEvents(c, 0.85);
  assert.equal(c.ev?.kind, 'back');
  const who = c.members.find(m => m.id === c.ev.id);
  assert.ok(C.eventSpot(c), 'a marker at the cot');
  C.talkEvent(); pick(T.BACK.stay);
  assert.equal(c.ev, null); assert.equal(who.gone, null); assert.ok(who.st.kee > 0.1);
  c = camp({ six: ['cass', 'mira'] }); night(c); C._test.startEvents(c, 0.85);
  const who2 = c.members.find(m => m.id === c.ev.id);
  C.tick(c, 50);
  assert.equal(c.ev, null); assert.equal(who2.gone, 'back', 'too late');
  c = camp({ six: ['cass', 'mira'] }); night(c); C._test.startEvents(c, 0.85);
  C.talkEvent(); pick(T.BACK.go); assert.equal(c.members.find(m => m.gone === 'back') != null, true);
  c = camp({ six: ['cass'] }); night(c); c.cool.back = c.day; C._test.startEvents(c, 0.85);
  assert.equal(c.ev, null, 'not two nights running');
});

test('reckless unplugging: stop them in time, or the sleeper on that cot is lost', () => {
  const day = c => { c.t = C.DAY * 0.4; for (const m of c.members) { m.morale = 40; m.st = { ret: 0.1, brk: 0.8, kee: 0.1 }; } };
  let c = camp({ six: ['elias', 'cass'] }); day(c);
  C._test.startEvents(c, 0.4);
  assert.equal(c.ev?.kind, 'reckless'); assert.equal(G.byId.get(c.ev.id).authored, 'elias', 'Elias goes first');
  const sleeper = G.byId.get(c.ev.sleeper);
  C.talkEvent(); pick(T.RECKLESS.stop);
  assert.equal(c.ev, null); assert.ok(sleeper.alive);
  c = camp({ six: ['elias', 'cass'] }); day(c); C._test.startEvents(c, 0.4);
  const s2 = G.byId.get(c.ev.sleeper);
  C.tick(c, 40);
  assert.equal(s2.alive, false); assert.ok(silent.includes(s2.name));
});

test('the informer: someone who distrusts Iris and wants to go back tells Control; the next raid is sooner and stronger', () => {
  const c = camp({ six: ['cass', 'mira'] }); c.raidIn = 3;
  const m = member(c, 'mira'); m.trust = 10; m.st = { ret: 0.7, brk: 0.1, kee: 0.2 };
  loaded(0.1); C._test.inform(c);
  assert.ok(!m.told && c.held.length === 1, 'decided at dawn, kept for Iris');
  C.tick(c, 0.25);
  assert.ok(m.told); assert.ok(c.raidIn < 0.1); assert.equal(c.strong, true);
  // The raid comes at the next calm moment in the Hall: two Drones' worth, unless the lamp is out.
  C.tick(c, 30);
  assert.equal(c.ev?.kind, 'raid'); assert.equal(c.ev.n, 2); assert.ok(G.raid?.camp);
  hall.lampOff = 25; C.tick(c, 60);
  assert.equal(c.ev, null); assert.equal(G.raid, null); assert.ok(c.members.every(x => !x.gone), 'the dark kept them safe');
  assert.equal(c.strong, false);
});

test('a camp raid with the lamp still lit takes someone back', () => {
  const c = camp({ six: ['cass'], extra: 2 }); c.raidIn = 0;
  C._test.startEvents(c, 0.4);
  const taken = c.members.find(m => m.id === c.ev.id); const r = G.byId.get(taken.id);
  hall.lampOff = 0; C.tick(c, 60);
  assert.ok(!G.freed.includes(r), 'back in the city'); assert.ok(!c.members.includes(taken));
});

test('nothing happens in a fight or in the city; leaving mid-event stops its clock until she is back', () => {
  const c = camp({ six: ['cass', 'mira'] }); c.raidIn = 0;
  G.realm = 'sim'; C.tick(c, 1); assert.equal(c.ev, null, 'not in the city');
  G.realm = 'real'; G.dialog = { pages: ['…'], idx: 0 }; C.tick(c, 1); assert.equal(c.ev, null, 'not in a scene');
  G.dialog = null; G.control = 'tick'; C.tick(c, 1); assert.equal(c.ev, null, 'not while she is Max');
  G.control = 'wren'; G.stage = 3; C.tick(c, 1); assert.equal(c.ev, null, 'not before the rescues');
  G.stage = 4; C.tick(c, 1); assert.equal(c.ev?.kind, 'raid');
  const t0 = c.ev.t;
  G.realm = 'sim'; C.tick(c, 60); assert.equal(c.ev?.kind, 'raid', 'gone to the city: it waits'); assert.equal(c.ev.t, t0, 'its clock stopped');
  assert.ok(c.members.every(m => !m.gone), 'nobody taken behind her back'); assert.equal(G.raid.t, t0);
  G.realm = 'real'; C.tick(c, 1); assert.equal(c.ev.t, t0 - 1, 'back in the Hall: it picks up where it was');
  C._test.valid(c, c.ev); hall.lampOff = 30; C.tick(c, 30); assert.equal(c.ev, null); hall.lampOff = 0;
});

test('the camp in a checkpoint: everything comes back, small; an old save starts a fresh camp at day one', () => {
  const c = camp({ six: ['cass', 'nico', 'ines'], extra: 2 });
  c.day = 6; c.t = 200; c.tins = 3.5; c.ration = 'half'; c.blankets = 2; c.medicine = 2; c.raidIn = 1.25; c.strong = true; c.bay = 1; c.watch = 'hall';
  c.queue.push('four'); c.asked = { two: 1, four: 1 }; c.done = { rations: 'half' }; c.last = { issue: 'rations', pick: 'half', ok: true, day: 4 };
  member(c, 'nico').sick = true; member(c, 'cass').skill = 'cook'; member(c, 'ines').told = true;
  const p = plainOne(c); p.gone = 'back';
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  assert.ok(JSON.stringify(snap.camp).length < 900, 'a few hundred bytes');
  const before = JSON.stringify(C.campSnapshot(c));
  G.camp = null;
  resumeStory(snap);
  const k = G.camp;
  assert.equal(k.day, 6); assert.equal(k.tins, 3.5); assert.equal(k.ration, 'half'); assert.deepEqual(k.queue, ['four']);
  assert.equal(member(k, 'nico').sick, true); assert.equal(member(k, 'cass').skill, 'cook'); assert.equal(member(k, 'ines').told, true);
  assert.equal(G.byId.get(member(k, 'cass').id).role, 'cook');
  assert.equal(k.members.find(m => m.id === p.id).gone, 'back');
  assert.equal(JSON.stringify(C.campSnapshot(k)), before, 'round trip');
  // A save from before the camp: everyone out joins a fresh camp, nothing owed from before.
  const old = clean(JSON.parse(JSON.stringify(capture()))); delete old.camp;
  resumeStory(clean(old));
  assert.equal(G.camp.day, 1); assert.deepEqual(G.camp.queue, []);
  assert.equal(C.active(G.camp).length, G.freed.filter(r => !r.kin).length);
  assert.ok(G.camp.asked.two && G.camp.asked.four, 'meetings already past are not called again');
  assert.equal(C.cleanCamp('junk'), null); assert.equal(C.cleanCamp({ m: [['nope']] }).members.length, 0);
});

test('hunger off: no tins are eaten and nobody starves, but the camp still argues, votes and drifts', () => {
  const c = camp({ six: ['cass', 'elias'], hunger: false }); c.tins = 2;
  loaded(0.99); C.dawn(c);
  assert.equal(c.tins, 2, 'nothing eaten'); assert.equal(c.fed, 1);
  assert.ok(c.members.every(m => m.health >= 70));
  assert.equal(C.canShare(c), false, 'no ration to share');
  c.queue.push('two'); C.startCouncil(); pick('Quarter');
  assert.equal(c.ration, 'quarter'); assert.ok(c.members.some(m => m.st.brk > m.base[1]), 'the vote moved people');
  G.dialog = null;
  G.player.body = 60; G.bodyOff = true;
  assert.equal(C.talk(c) === null || Array.isArray(C.talk(c)), true);
});

test('Iris at the lamp: sit with them once an evening, share her ration, look over the camp', () => {
  const c = camp({ six: ['cass', 'nico'] }); c.t = C.DAY * 0.66; G.player.body = 80;
  const m0 = C.avgMorale(c);
  assert.ok(C.sitAtLamp()); assert.ok(C.avgMorale(c) > m0); assert.equal(C.sitAtLamp(), false, 'once a day');
  const t0 = c.tins; assert.ok(C.shareRation()); assert.equal(c.tins, t0 + 1); assert.equal(G.player.body, 60);
  assert.ok(C.bodyTarget(c) < 90, 'she goes hungrier for it');
  assert.match(C.lampPage(c), /tins in the crate/);
});

test('the camp panel: C opens it in the Hall, the arrows change work, and it closes again', async () => {
  const U = await import(S + 'ui/camp.js'); const { pressed, endFrame } = await import(S + 'input.js');
  const { updateMenu } = await import(S + 'ui/menu.js');
  const c = camp({ six: ['cass', 'bas'] }); hall.grace = 1e9; hall.me.x = 600; hall.me.y = 600;
  pressed.add('KeyC'); updateHall(0.016); endFrame();
  assert.equal(G.menu?.screen, 'camp'); assert.ok(G.help);
  pressed.add('ArrowRight'); updateMenu(); endFrame();
  assert.equal(c.members[0].skill, 'lookout', 'forager → lookout');
  pressed.add('Escape'); updateMenu(); endFrame();
  assert.equal(G.menu, null); assert.equal(G.help, false);
  assert.ok(U.drawCampPanel && U.campStamp);
  G.dialog = null;
  void updateDialog;
});

/* ---------- the review's findings (camp round 1 review), one regression each ---------- */

const W = await import(S + 'weft_host.js');
const { STARTERS } = await import(S + 'weft_book.js');
const { emit } = await import(S + 'state.js');
const INPUT = await import(S + 'input.js');
const plainIn = c => c.members.filter(m => !G.byId.get(m.id)?.authored);
const nightBack = c => { c.t = C.DAY * 0.85; for (const m of c.members) { m.morale = 20; m.st = { ret: 0.8, brk: 0.1, kee: 0.1 }; } };
// Save, then Continue in the same city (the checkpoint read back as the title screen would).
const roundTrip = () => { const snap = clean(JSON.parse(JSON.stringify(capture()))); G.camp = null; resumeStory(snap); return G.camp; };

test('#1 dawn kills the one walking back, and the one beside them: the event is called off, nothing crashes, nobody comes back', () => {
  const c = camp({ six: [], extra: 2 }); nightBack(c);
  for (const m of c.members) { m.health = 1; m.sick = false; }
  C._test.startEvents(c, 0.85);
  assert.equal(c.ev?.kind, 'back');
  const who = c.members.find(m => m.id === c.ev.id);
  c.tins = 0; loaded(0.99); c.t = C.DAY - 0.1;
  C.tick(c, 0.25);                                                // dawn: both fade
  assert.ok(c.members.every(m => m.fading || m.gone === 'died'));
  assert.equal(c.ev, null, 'the walk back is called off');
  assert.equal(C.talkEvent(), false, 'no empty scene at the cot');
  assert.equal(G.dialog, null);
  C.tick(c, 0.25);
  assert.equal(who.gone, 'died'); assert.ok(!G.residents.includes(G.byId.get(who.id)), 'not alive again in the city');
  // A raid whose mark dies at dawn turns on someone who can be taken, or is called off; never takes the dead home.
  const k = camp({ six: ['cass'], extra: 2 }); k.raidIn = 0; const s0 = silent.length;
  C._test.startEvents(k, 0.4);
  const mark = k.members.find(m => m.id === k.ev.id), r = G.byId.get(mark.id);
  mark.health = 1; mark.sick = true; k.tins = 0; loaded(0.99); k.t = C.DAY - 0.1;
  for (const m of k.members) if (m !== mark) m.health = 90;
  C.tick(k, 0.25);
  assert.ok(mark.fading || mark.gone === 'died', 'gone at dawn (and told at once: she is in the Hall)'); assert.notEqual(k.ev?.id, mark.id, 'the Drone comes for someone else');
  hall.lampOff = 0; C.tick(k, 0.25); C.tick(k, 60);
  assert.ok(!G.residents.includes(r) && r.out, 'the dead are never taken back to the city');
  assert.equal(silent.slice(s0).filter(n => n === r.name).length, 1, 'one silent line, said once');
  // The last speaker: an unnamed one at the cot still has their say (anyone's line), never a blank page.
  const d = camp({ six: [], extra: 2 }); nightBack(d); C._test.startEvents(d, 0.85);
  assert.ok(C.talkEvent()); assert.ok(G.dialog.pages.length >= 1 && G.dialog.pages.every(p => p.length > 3));
  G.dialog = null;
});

test('#2 a save that names inherited keys reads back clean, and the lamp and the talk still work', () => {
  for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    const k = C.cleanCamp({ ration: bad, last: { issue: 'rations', pick: bad, day: 1 }, done: { rations: bad, oldman: 'constructor' }, m: [['r1', 0, 50, 50, 50, 30, 30, 0, 0, 30, 30], ['r1', 1, 1, 1, 1, 1, 1, 0, 0, 1, 1], ['r2', bad]] });
    assert.equal(k.ration, 'full'); assert.equal(k.last, null); assert.deepEqual(k.done, {});
    assert.equal(k.members.length, 1, 'a duplicate row and an unknown way of going are dropped');
  }
  assert.equal(C.cleanCamp({ last: { issue: 'ines', pick: 'go', day: 2 } }).last.pick, 'go', 'a real answer is kept');
  // Played through: the lamp, its description, and the camp talking, with a save that tried it on.
  const c = camp({ six: ['cass', 'nico'] });
  c.ration = 'constructor'; c.last = { issue: 'rations', pick: 'constructor', day: c.day };
  const back = roundTrip();
  assert.equal(back.ration, 'full'); assert.equal(back.last, null);
  hall.me.x = hall.camp.x; hall.me.y = hall.camp.y - 40; hall.grace = 1e9; G.dialog = null;
  updateHall(0.016); assert.equal(G.hint?.kind, 'lamp');
  const { pressed, endFrame } = INPUT;
  pressed.add('KeyE'); updateHall(0.016); endFrame();
  assert.ok(G.dialog && /tins in the crate/.test(G.dialog.pages[0]));
  G.dialog = null; back.t = C.DAY * 0.3;
  for (let i = 0; i < 200; i++) assert.doesNotThrow(() => C.talk(back));
  // A death record for one of the six is not believed: she is very ill instead.
  const cass = member(back, 'cass'); cass.gone = 'died';
  const again = roundTrip();
  assert.equal(member(again, 'cass').gone, null); assert.ok(member(again, 'cass').sick);
});

test('#3 Control taking someone back while she rests: the camp loses them too; walked out again, they rejoin; Continue agrees', () => {
  const c = camp({ six: ['cass', 'mira'] });
  const adrian = all.find(r => r.kin);
  ag.restoreFreed(adrian); G.pending.length = 0;                   // Adrian last in the list, as at the very end
  const mira = G.byId.get(member(c, 'mira').id);
  const n = ag.takeBackOne();                                       // what the autopilot calls every fifteen seconds
  assert.equal(n, mira.name, 'not Adrian: he is never taken back');
  assert.ok(G.freed.includes(adrian));
  assert.ok(!c.members.some(m => m.id === mira.id), 'out of the camp as well as off the cot');
  assert.equal(C.headcount(c), 1);
  // Walked out again: she rejoins, as a new arrival.
  ag.restoreFreed(mira); emit('out', mira); G.pending.length = 0;
  assert.ok(member(c, 'mira') && !member(c, 'mira').gone);
  ag.takeBackOne(mira);
  const k = roundTrip();
  assert.ok(k.members.every(m => m.gone || G.freed.includes(G.byId.get(m.id))), 'nobody in the camp who is not out');
  assert.ok(!k.members.some(m => m.id === mira.id));
  ag.takeBackOne(adrian === G.freed.at(-1) ? null : null);
  for (const r of G.freed.slice()) if (r.kin) { G.freed.splice(G.freed.indexOf(r), 1); r.out = false; }
});

test('#4 a camp that is all sick mends: Ruth sits with one each dawn, a dose helps without a medic, and the rations can be asked again', () => {
  const c = camp(); c.tins = 0; c.medicine = 0;
  for (const m of c.members) { m.sick = true; m.health = 8; m.weak = 0; }
  // A dose in Charon's hands: health back, and likely well.
  c.medicine = 1; loaded(0.1, 0.99); C.dawn(c);
  assert.equal(c.medicine, 0); assert.equal(c.members.filter(m => !m.sick).length, 1, 'one a dawn');
  // Without one, over days, with the real dice: people get up again, and work.
  C.dice.fn = null; c.ration = 'half';
  assert.ok(C.canReconsider(c)); assert.ok(C.reconsider('full')); assert.equal(c.ration, 'full'); assert.equal(C.canReconsider(c), false, 'once a day');
  let up = 0;
  for (let seed = 1; seed <= 60; seed++) {
    c.seed = seed; c.tins = 0; c.medicine = 0;
    for (const m of c.members) { m.sick = true; m.health = 8; m.fading = false; }
    let best = 0;
    for (let d = 0; d < 15; d++) { C._test.forage(c); C.dawn(c); best = Math.max(best, c.members.filter(m => !m.sick).length); }
    if (best >= 3) up++;
  }
  assert.ok(up >= 48, 'back on its feet (three or more working) in ' + up + ' of 60');
  c.queue.length = 0; assert.ok(C.canReconsider(c), 'a new day, the question can be asked again');
  // At the lamp it is one of Iris's choices.
  hall.me.x = hall.camp.x; hall.me.y = hall.camp.y - 40; hall.grace = 1e9; G.dialog = null; c.t = C.DAY * 0.3;
  updateHall(0.016); INPUT.pressed.add('KeyE'); updateHall(0.016); INPUT.endFrame();
  pick(T.LAMP.recon);
  assert.equal(G.dialog.speaker, 'Ruth'); pick('Half'); assert.equal(c.ration, 'half'); G.dialog = null;
});

test('#5 what happens while she is away waits for her: no death, betrayal or silent line in the city, a fight, the Warden or Max\'s chair', () => {
  const c = camp({ six: ['cass', 'mira'], extra: 1 });
  const p = plainOne(c); p.health = 1; p.sick = true; c.tins = 0; loaded(0.99);
  const fed0 = G.feed.length;
  for (const [what, set] of [['city', () => { G.realm = 'sim'; }], ['Max', () => { G.control = 'tick'; }], ['Warden', () => { G.stage = 5; }], ['scene', () => { G.dialog = { pages: ['…'], idx: 0 }; }], ['going under', () => { G.fade = { t: 0.5 }; }]]) {
    G.realm = 'real'; G.control = 'wren'; G.stage = 4; G.dialog = null; G.fade = null; set();
    c.t = C.DAY - 0.1; C.tick(c, 0.25); C.tick(c, 5);
    assert.equal(p.gone, null, 'not dead yet, as far as anyone hears: ' + what); assert.deepEqual(silent, [], what);
    assert.ok(!G.feed.slice(fed0).some(f => /did not wake up/.test(f.text || f)), 'nothing said: ' + what);
  }
  assert.ok(c.day > 4, 'the days still turned and the tins were still counted');
  G.realm = 'real'; G.control = 'wren'; G.stage = 4; G.dialog = null; G.fade = null;
  C.tick(c, 0.25);
  assert.equal(p.gone, 'died'); assert.deepEqual(silent, [G.byId.get(p.id).name]);
  // Someone walking back to their cot when she goes under: still walking when she wakes, nobody lost meanwhile.
  const w = camp({ six: ['cass', 'mira'] }); nightBack(w); C._test.startEvents(w, 0.85);
  const t0 = w.ev.t; G.realm = 'sim'; C.tick(w, 60);
  assert.equal(w.ev?.kind, 'back'); assert.equal(w.ev.t, t0); assert.ok(w.members.every(m => !m.gone));
  G.realm = 'real';
  // An informer is told on in the Hall, not in the street.
  const k = camp({ six: ['cass', 'mira'] }); const m = member(k, 'mira'); m.trust = 5; m.st = { ret: 0.8, brk: 0.1, kee: 0.1 };
  G.realm = 'sim'; loaded(0.1); C.dawn(k); C.tick(k, 1);
  assert.equal(m.told, false); assert.equal(k.strong, false);
  G.realm = 'real'; C.tick(k, 0.25); assert.equal(m.told, true); assert.equal(k.strong, true);
});

test('#6 Continue in the middle of every consequence, a moment before midday, and with news waiting: all of it comes back', () => {
  // Walking back to a cot.
  let c = camp({ six: ['cass', 'mira'] }); nightBack(c); C._test.startEvents(c, 0.85);
  c.ev.t = 30; let k = roundTrip();
  assert.equal(k.ev?.kind, 'back'); assert.equal(k.ev.t, 30); assert.equal(k.ev.name, c.members.find(m => m.id === k.ev.id) ? G.byId.get(k.ev.id).name : k.ev.name);
  assert.ok(C.eventSpot(k));
  // Pulling a sleeper's line.
  c = camp({ six: ['elias', 'cass'] }); c.t = C.DAY * 0.4; for (const m of c.members) { m.morale = 40; m.st = { ret: 0.1, brk: 0.8, kee: 0.1 }; }
  C._test.startEvents(c, 0.4); const sl = c.ev.sleeper; c.ev.t = 20;
  k = roundTrip(); assert.equal(k.ev?.kind, 'reckless'); assert.equal(k.ev.sleeper, sl); assert.equal(k.ev.t, 20);
  // A raid, with its own countdown (not a fresh one).
  c = camp({ six: ['cass'], extra: 2 }); c.raidIn = 0; C._test.startEvents(c, 0.4); G.raid.t = 9.5;
  k = roundTrip(); assert.equal(k.ev?.kind, 'raid'); assert.equal(G.raid?.t, 9.5); assert.ok(G.raid.camp);
  hall.lampOff = 0; C.tick(k, 10); assert.equal(k.ev, null, 'and it ends on time');
  // A moment before midday: the forage still comes.
  c = camp({ six: ['cass'] }); c.t = C.DAY / 2 - 0.004; const tins = c.tins;
  k = roundTrip(); C.tick(k, 0.25); assert.ok(k.tins > tins, 'the foragers still came back');
  // News she has not heard, the meetings owed, and who people were to begin with.
  c = camp({ six: ['cass', 'nico'] }); G.realm = 'sim';
  C.dawn(c); C.dawn(c); const news = c.news.length;
  c.queue.push('two', 'four', 'warden', 'crash'); const b = member(c, 'cass').base.slice(); member(c, 'cass').st = { ret: 0.9, brk: 0.05, kee: 0.05 };
  k = roundTrip(); G.realm = 'real';
  assert.equal(k.news.length, news); assert.deepEqual(k.queue, ['two', 'four', 'warden', 'crash']);
  member(k, 'cass').base.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.02, 'temperament kept'));
  // A broken camp asks for one meeting, not one a dawn.
  k.queue.length = 0; for (const m of k.members) m.morale = 5;
  loaded(0.99); C.dawn(k); k.cool.crash = -9; C.dawn(k);
  assert.deepEqual(k.queue, ['crash']);
});

test('#7 Max watching the street keeps his longer leash on Continue', () => {
  const c = camp(); G.op.unlocked = true; G.op.slackMax = 100; G.op.streetBonus = false; G.op.slack = 120;
  C.decide(c, 'console', 'street');
  assert.equal(G.op.slackMax, 130); G.op.slack = 130;
  G.stage = 4; const k = roundTrip();
  assert.equal(k.watch, 'street'); assert.equal(G.op.slackMax, 130); assert.equal(Math.round(G.op.slack), 130);
  C.decide(k, 'console', 'street'); assert.equal(G.op.slackMax, 130, 'never given twice');
  G.camp.watch = null; C.applyWatch(); assert.equal(G.op.slackMax, 100);
});

test('#8 the starter loom hears a camp raid and puts the lamp out; !stall pushes the one countdown back', () => {
  const c = camp({ six: ['cass'], extra: 2 }); c.raidIn = 0;
  G.op.unlocked = true; G.op.auto = true; G.op.down = 0; G.op.slots = 2; G.op.slack = 100;
  W.startLoom();
  assert.equal(W.installSlot(0, STARTERS[0]).ok, true);
  const heard = []; listen('raid', r => heard.push(r));
  C._test.startEvents(c, 0.4);
  assert.equal(heard.length, 1, 'said once');
  for (let i = 0; i < 16 * 4; i++) { W.updateOperator(0.25); C.tick(c, 0.25); }
  assert.ok(hall.lampOff > 0, 'wait 14, then the lamp');
  for (let i = 0; i < 40 && c.ev; i++) { W.updateOperator(0.25); C.tick(c, 0.25); }
  assert.equal(c.ev, null); assert.ok(c.members.every(m => !m.gone), 'the dark kept them');
  W.cutSlot(0);
  // !stall: the camp reads the countdown it moved.
  const k = camp({ six: ['cass'], extra: 2 }); k.raidIn = 0; C._test.startEvents(k, 0.4);
  const host = W.makeHost({ G, hall, fx: {}, unlocked: 'all' });
  const t0 = G.raid.t; G.op.slack = 100;
  assert.equal(host.verb('stall', [10]), true);
  C.tick(k, 1);
  assert.ok(Math.abs(k.ev.t - (t0 + 10 - 1)) < 1e-6, 'the stall held: ' + k.ev.t);
});

test('#9 one portion a day, every way she is fed; nothing taken with hunger off', () => {
  const c = camp({ six: ['cass'] }); c.ration = 'quarter'; c.fed = 0.25; c.ate = 0; c.shared = 0; G.player.body = 30;
  const host = W.makeHost({ G, hall, fx: {}, unlocked: 'all' });
  G.op.slack = 100; G.op.fetchT = 0;
  const tins = c.tins, lockers = hall.lockers.map(l => l.tins);
  assert.equal(host.verb('feed', []), true);
  assert.equal(c.tins, tins); assert.deepEqual(hall.lockers.map(l => l.tins), lockers, 'nothing more out of the crate');
  G.op.fetchT = 0.01; W.updateOperator(0.1);
  assert.ok(Math.abs(G.player.body - (30 + 45 * 0.25)) < 1, 'a quarter tin: ' + G.player.body);
  G.op.fetchT = 0; assert.match(String(host.verb('feed', [])), /portion today/, 'not twice');
  // The lamp, and a locker: the same portion.
  hall.me.x = hall.camp.x; hall.me.y = hall.camp.y - 40; G.dialog = null;
  assert.equal(C.canFeedIris(c), false); assert.equal(C.canShare(c), false, 'eaten, so nothing to give back');
  // Hunger off: Argus's thread asks for nothing.
  c.ate = 0; G.bodyOff = true;
  assert.match(String(host.verb('feed', [])), /hunger is off/); assert.equal(c.tins, tins);
  G.bodyOff = false;
  // A locker tin goes to the crate when her portion is eaten.
  c.ate = c.day; const L = hall.lockers.find(l => l.tins > 0) || Object.assign(hall.lockers[0], { tins: 2 });
  const n = L.tins; hall.me.x = L.x; hall.me.y = L.y + 30; updateHall(0.016);
  assert.match(G.hint.text, /camp crate/);
});

test('#10 the meeting before the Warden comes on the Warden\'s own gate, and is dropped once the Warden is loose', () => {
  const c = camp({ six: [] }); c.joined = 0; G.goal = 9; c.asked = {};
  const plain = all.filter(r => !r.authored && !r.kin && !r.out && r.alive).slice(0, 7);
  for (const r of plain) { ag.restoreFreed(r); emit('out', r); }
  G.pending.length = 0;
  assert.ok(!c.asked.warden, 'seven unnamed rescues do not call it');
  for (const id of ['cass', 'nico', 'ines', 'bas']) { const r = all.find(x => x.authored === id); ag.restoreFreed(r); emit('out', r); }
  assert.ok(!c.asked.warden, 'four of the six');
  const e = all.find(x => x.authored === 'elias'); ag.restoreFreed(e); emit('out', e); G.pending.length = 0;
  assert.ok(c.asked.warden && c.queue.includes('warden'), 'five of the six, and all but one of the rest');
  G.stage = 5; C.tick(c, 0.25);
  assert.ok(!c.queue.includes('warden'), 'the Warden came first: not asked after the fact');
  G.stage = 4;
});

test('#11 the one at the cot says their own words, and walks to the cot the event is about', () => {
  const c = camp({ six: ['cass', 'mira'] }); nightBack(c);
  member(c, 'mira').st = { ret: 0.65, brk: 0.1, kee: 0.25 }; member(c, 'mira').morale = 30; member(c, 'cass').morale = 10;
  C._test.startEvents(c, 0.85);
  assert.equal(G.byId.get(c.ev.id).authored, 'cass');
  C.talkEvent();
  assert.ok(!G.dialog.pages.some(p => /baby|my hands/.test(p)), "not Mira's words in Cass's mouth");
  G.dialog = null;
  const k = camp({ six: ['elias', 'cass'] }); k.t = C.DAY * 0.4; for (const m of k.members) { m.morale = 40; m.st = { ret: 0.1, brk: 0.8, kee: 0.1 }; }
  C._test.startEvents(k, 0.4);
  k.ev.t = k.ev.total * 0.4;
  const s = C.campSpots(k).find(x => x.m.id === k.ev.id), cot = hall.cots[k.ev.cot - 1];
  assert.ok(Math.hypot(s.x - cot.x, s.y - cot.y) < 30, 'standing over the sleeper\'s cot');
  C.talkEvent(); const bas = G.dialog.pages.join(' ');
  assert.ok(!/ she is out/.test(bas)); G.dialog = null;
});

test('#12 an ordinary camp of eight with no help is tight but lives three days', () => {
  let died = 0, short = 0, lowest = 99, later = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const c = camp({ extra: 2 }); c.seed = seed;
    for (const m of c.members) { m.weak = C.TUNE.weakDays; m.health = 70; }
    c.t = C.DAY * 0.51; G.realm = 'sim';                           // they came out after the morning forage
    let hungry = false;
    for (let d = 0; d < 8; d++) {
      for (let i = 0; i < C.DAY / 2; i++) C.tick(c, 2);
      if (d < 3) { if (d === 0) hungry = c.fed < 0.99; lowest = Math.min(lowest, c.tins); if (d === 2) died += c.members.filter(m => m.fading || m.gone).length; }
    }
    G.realm = 'real';
    if (hungry) short++;
    later += c.members.filter(m => m.fading || m.gone).length;
  }
  assert.equal(died, 0, 'nobody dies in the first three days');
  assert.equal(short, 0, 'the crate is not empty at the first dawn: ' + short + ' of 100');
  assert.ok(lowest < C.TUNE.start, 'but it goes down: ' + lowest.toFixed(1) + ' at the lowest');
  assert.ok(later <= 10, 'and the camp is still standing after eight days without help: ' + later + ' lost in 100 runs');
});

test('#14 the biggest camp in a checkpoint stays small', () => {
  for (const r of all) if (!r.out && !r.kin && !r.bot) { r.alive = true; r.dying = 0; }    // earlier tests silenced a few
  const c = camp({ extra: 40 });
  const plain = plainIn(c);
  plain.forEach(m => { m.health = 0; m.sick = true; });            // every one of them dies: the longest list of names
  G.realm = 'real'; c.tins = 0; loaded(0.99); C.dawn(c); C.tick(c, 0.25);
  assert.ok(G.freed.length >= 28, 'everyone out: ' + G.freed.length);
  G.story.silent = G.story.silent || [];
  c.news.length = 0; for (let i = 0; i < 9; i++) c.news.push(['forage', 'Sunniva', '12 tins']);        // a full page of news waiting
  c.queue.push('two', 'four', 'warden', 'crash'); c.last = { issue: 'console', pick: 'street', ok: true, day: 2 };
  const size = JSON.stringify(clean(JSON.parse(JSON.stringify(capture())))).length;
  assert.ok(size < 3000, 'checkpoint ' + size + ' characters');
});

test('#14b every size of camp, living or dead, with a full street: the raw checkpoint stays under 3000, and reads back whole', async () => {
  // The living street (src/street.js) at its fullest: every tie a person can have, all changed, all owed. The camp from
  // nobody but the six to everyone out, alive (a full page of news, a full meeting queue), and everyone dead.
  const st = await import(S + 'street.js'), cv = await import(S + 'civic.js');
  const ord = all.filter(st.ordinary);
  const full = () => {
    for (const a of ord) for (const b of ord) if (a !== b) st.tie(a, b, 'friend');
    all.forEach((r, i) => { Object.assign(r.needs, { food: 96, fun: 88, social: 92, tired: 84 }); r.money = 9000 + i; r.meal = 2.5; r.eatCd = MIND.now + 20; });
    for (const t of st.ST.ties) { const A = G.byId.get(t.a), B = G.byId.get(t.b); A.rel.set(B.id, -76); B.rel.set(A.id, 62); t.fav = 35; t.miss = 35; t.gone = 2; t.waited = 1; t.said = 1; t.favBy = t.b; }
    // And Control's politics at their fullest (src/civic.js): all three parts of town under a curfew, every flag
    // set, an informer named on each notice, everyone paid this turn. Its section is a fixed 65 characters (half 2,
    // after its review: the informer behind each case, how long a curfew has been owed, and who has spoken at the lamp).
    G.civic.areas.forEach((A, i) => { cv.setPhase(i, cv.QUIET); Object.assign(A, { left: 44.2, paid: true, again: true, told: true, receipt: { id: 'r' + (10 + i), name: 'x', read: true } }); });
    for (let i = 0; i < 36; i++) G.civic.paid.add('r' + i);
    // Half 2 at its fullest too: every mood at an end, Iris's name down, Max's correction up, a neighbour named in
    // each part of town, and everyone stood up for, paid, carried into the Hall and out of work. Still 51 letters.
    G.civic.areas.forEach((A, i) => Object.assign(A, { mood: i ? 2 : -2, named: true, fixed: true, risked: true, thanked: true, shut: true, pending: true, owedT: MIND.now - 119, leave: { id: 'r' + (20 + i), name: 'y', how: 'signed', left: 59.5, by: 'r' + (12 + i), warned: true, rewarded: true } }));
    for (let i = 0; i < 30; i++) for (const k of ['stood', 'told', 'carried', 'lost', 'heard']) G.civic[k].add('r' + i);
    // The Hall's lockers half looted (kept since the review), and Iris's portion costing less than her share (a cook).
    hall.lockers.forEach((l, i) => { l.tins = i % 2; }); G.camp.cost = 0.48;
  };
  const sizes = [];
  for (const [extra, dead] of [...Array.from({ length: 31 }, (_, i) => [i, false]), [30, true]]) {
    for (const r of all) if (!r.out && !r.kin && !r.bot) { r.alive = true; r.dying = 0; }
    const c = camp({ extra });
    if (dead) { plainIn(c).forEach(m => { m.health = 0; m.sick = true; }); G.realm = 'real'; c.tins = 0; loaded(0.99); C.dawn(c); C.tick(c, 0.25); }
    G.story.silent = G.story.silent || [];
    c.news.length = 0; for (let i = 0; i < 8; i++) c.news.push(['forage', 'Sunniva', '12 tins']);
    c.queue.push('two', 'four', 'warden', 'crash'); c.last = { issue: 'console', pick: 'street', ok: true, day: 2 };
    full();
    const text = JSON.stringify(capture());
    sizes.push(text.length);
    assert.ok(text.length < 3000, `checkpoint ${text.length} characters with ${extra} more in the camp${dead ? ', all dead' : ''}`);
    // Nothing that matters is trimmed: the camp and the street read back exactly as they were written.
    const snap = clean(JSON.parse(text));
    assert.equal(JSON.stringify(snap.camp), JSON.stringify(C.campSnapshot(c)), 'the camp reads back whole');
    assert.equal(JSON.stringify(snap.street), JSON.stringify(st.streetSnapshot()), 'the street reads back whole');
    assert.equal(snap.p, cv.civicSnapshot(), 'and so do the politics');
    assert.deepEqual(snap.freed.map(f => f.id + f.role), G.freed.map(r => r.id + r.role), 'who walked out, and their work');
    if (extra % 10 === 0) {
      const before = { camp: JSON.stringify(C.campSnapshot(c)), street: JSON.stringify(st.streetSnapshot()) };
      for (const r of all) { r.money = 0; Object.assign(r.needs, { food: 0, fun: 0, social: 0, tired: 0 }); }
      G.camp = null; resumeStory(snap);
      assert.equal(JSON.stringify(C.campSnapshot(G.camp)), before.camp, 'the camp comes back as it was');
      assert.equal(JSON.stringify(st.streetSnapshot()).replace(/"c":\d+/, ''), before.street.replace(/"c":\d+/, ''), 'the street comes back as it was');
    }
  }
  for (const r of all) { r.money = 10; r.meal = 0; r.eatCd = 0; Object.assign(r.needs, { food: 40, fun: 40, social: 40, tired: 30 }); }
  assert.ok(Math.max(...sizes) < 2600, 'room to spare: ' + Math.max(...sizes));
  console.log('# worst-case checkpoint with camp, street and politics: ' + Math.max(...sizes) + ' characters');
  cv.initCivic(); hall.lockers.forEach(l => { l.tins = l.full; });
});

/* ---------- politics review (round 3, half 2): the camp side ---------- */

test('review #11: the council waking the old man carries what Control\'s paper made of him, once, like any walk out', async () => {
  const cv = await import(S + 'civic.js');
  // Baseline: the same wake with nothing on the paper.
  let c = camp({ six: ['ines'] }); cv.initCivic();
  const man = C._test.oldMan(c); loaded(0.01); C.decide(c, 'oldman', 'wake');
  const base = c.members.find(m => m.id === man.id);
  const t0 = base.trust, k0 = base.st.kee;
  // Iris stood up for him on the street.
  c = camp({ six: ['ines'] }); cv.initCivic();
  const man2 = C._test.oldMan(c); G.civic.stood.add(man2.id); loaded(0.01); C.decide(c, 'oldman', 'wake');
  const m2 = c.members.find(m => m.id === man2.id);
  assert.equal(man2.id, man.id, 'the same old man');
  assert.ok(m2.trust >= t0 + 10 - 1e-9, `trust ${t0} -> ${m2.trust}`);
  assert.ok(m2.st.kee > k0, 'and he leans to looking after people');
  assert.ok(G.civic.carried.has(man2.id), 'carried, so never twice');
  cv.initCivic();
});

test('review #17: giving Iris\'s portion back returns what it actually cost (a cook\'s saving is not a free tin)', () => {
  const c = camp({ six: ['cass', 'bas', 'nico'] });
  const cook = c.members.find(m => m.skill !== 'cook'); cook.skill = 'cook'; cook.weak = 0; cook.sick = false;
  c.tins = 30; c.ration = 'full'; C.dawn(c);
  assert.ok(c.cost > 0 && c.cost < 1, 'with a cook a full portion costs less than a tin: ' + c.cost);
  G.player.body = 80; c.ate = 0;
  const before = c.tins;
  assert.ok(C.shareRation());
  assert.ok(Math.abs(c.tins - (before + c.cost)) < 1e-9, `gave back ${c.tins - before}, cost ${c.cost}`);
  // And it survives a save: the portion's cost is kept when it differs from her share.
  const back = C.cleanCamp(JSON.parse(JSON.stringify(C.campSnapshot(c))));
  assert.ok(Math.abs(back.cost - c.cost) < 0.01);
  // A short crate at dawn: her share and its cost both shrink.
  c.tins = 1; C.dawn(c);
  assert.ok(c.fed < 1 && c.cost <= c.fed + 1e-9);
});

test('review #17: a looted locker stays looted through a checkpoint and Continue', () => {
  camp({ six: ['cass'] });
  hall.lockers[0].tins = 0; hall.lockers[2].tins = 1;
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  assert.match(snap.lk, /^\d{7}$/);
  hall.lockers.forEach(l => { l.tins = l.full; });              // a fresh page load fills them
  resumeStory(snap);
  assert.equal(hall.lockers[0].tins, 0); assert.equal(hall.lockers[2].tins, 1);
  // Damage never fills a locker past what it started with.
  assert.equal(clean({ ...snap, lk: '9999999' }).lk, '9999999');
  resumeStory(clean({ ...snap, lk: '9999999' }));
  assert.ok(hall.lockers.every(l => l.tins === l.full));
  assert.equal(clean({ ...snap, lk: 'abc' }).lk, undefined, 'junk is dropped');
  hall.lockers.forEach(l => { l.tins = l.full; });
});

test('#14c someone who died at the camp stays dead: Control cannot take them back, by name or while she rests, nor after Continue', async () => {
  const st = await import(S + 'street.js');
  const c = camp({ six: ['cass'] });
  const zane = all.find(r => r.name === 'Zane'), anouk = all.find(r => r.name === 'Anouk');
  ag.restoreFreed(zane); C.addMember(zane, { weak: 0 });
  const m = c.members.find(x => x.id === zane.id);
  // Died at a dawn Iris did not see: fading, not yet told.
  m.health = 0; m.sick = true; m.fading = true; c.held.push({ k: 'died', id: zane.id });
  assert.equal(ag.takeBackOne(zane), null, 'not by name');
  for (let i = 0; i < 3; i++) assert.notEqual(ag.takeBackOne(), 'Zane', 'not while she rests');
  assert.ok(zane.out && G.freed.includes(zane), 'still one of the rescued');
  // She hears it in the Hall: dead, and still nobody can take him back.
  G.realm = 'real'; C._test.settle(c);
  assert.equal(m.gone, 'died');
  assert.equal(ag.takeBackOne(zane), null);
  assert.equal(st.companion(anouk, 1e9, o => o === zane), null, 'Anouk does not find him on the street');
  const k = roundTrip();
  assert.equal(k.members.find(x => x.id === zane.id)?.gone, 'died', 'the camp still has him dead after Continue');
  assert.equal(ag.takeBackOne(zane), null, 'and Control still cannot have him');
});

test('#15 an old save puts the six at their own work; Max counts only fixers who can work', () => {
  const c = camp({ six: ['nico', 'ines', 'bas'] });
  for (const id of ['nico', 'ines', 'bas']) G.byId.get(member(c, id).id).role = { nico: 'fixer', ines: 'forager', bas: 'fighter' }[id];
  const old = clean(JSON.parse(JSON.stringify(capture()))); delete old.camp;
  old.freed = old.freed.map(f => ({ id: f.id, role: G.byId.get(f.id).role }));
  resumeStory(clean(old));
  assert.equal(member(G.camp, 'nico').skill, 'cook'); assert.equal(member(G.camp, 'ines').skill, 'medic'); assert.equal(member(G.camp, 'bas').skill, 'fixer');
  // A sick fixer adds nothing to Argus's slack.
  const k = G.camp, bas = member(k, 'bas'); G.op.slack = 0; G.op.slackMax = 100; G.op.fetchT = 0; G.op.down = 0;
  W.updateOperator(1); const well = G.op.slack;
  bas.sick = true; C.tick(k, 0.25); G.op.slack = 0; W.updateOperator(1);
  assert.ok(G.op.slack < well, 'sick: ' + G.op.slack + ' < ' + well);
});

test('#17 the old man is a man, or not asked about; each vote is remembered as it went; only those at the lamp talk', () => {
  const c = camp({ six: ['cass'] });
  for (const r of all) if (!r.out && !r.kin && !r.bot) { r.alive = true; r.dying = 0; }    // #14 silenced every one of them
  const man = C._test.oldMan(c);
  assert.ok(man && ['Bram', 'Dario', 'Oskar', 'Hamid', 'Felix', 'Ravi', 'Idris', 'Colm', 'Teo', 'Viktor', 'Hugo', 'Zane'].includes(man.name));
  const asleep = hall.cots.map(k => k.res).filter(r => r && r.alive && !r.out && !r.authored && !r.kin);
  const men = asleep.filter(r => ['Bram', 'Dario', 'Oskar', 'Hamid', 'Felix', 'Ravi', 'Idris', 'Colm', 'Teo', 'Viktor', 'Hugo', 'Zane'].includes(r.name));
  for (const r of men) r.awake = true;
  c.oldman = null; assert.equal(C._test.oldMan(c), null, 'no man left asleep');
  assert.notEqual(C.pickIssue(c, 'crash'), 'oldman', 'and the issue is not raised');
  for (const r of men) r.awake = false;
  // Ines going back is not Elias breaking the bay; a failed waking is not a man asking the year.
  const k = camp({ six: ['ines', 'cass', 'nico'] }); k.t = C.DAY * 0.3;
  C.decide(k, 'ines', 'go'); const said = new Set();
  for (let i = 0; i < 300; i++) { const t = C.talk(k); if (t) said.add(t[0][1]); }
  assert.ok(![...said].some(l => /One light fewer/.test(l)));
  const m = camp({ six: ['cass', 'nico'] }); m.t = C.DAY * 0.3; loaded(0.99); C.decide(m, 'oldman', 'wake'); C.dice.fn = null;
  assert.equal(m.last.ok, false); const heard = new Set();
  for (let i = 0; i < 300; i++) { const t = C.talk(m); if (t) heard.add(t[0][1]); }
  assert.ok(![...heard].some(l => /what year/.test(l)));
  // A forager out past the east door, the dead and the sick do not chat at the lamp.
  const f = camp({ six: ['cass', 'nico'], extra: 1 }); f.t = C.DAY * 0.3;
  plainOne(f).gone = 'died';
  const v = C.lampVoices(f);
  assert.ok(!v.by.has('cass'), 'Cass is out foraging'); assert.ok(v.by.has('nico'));
  assert.ok(!v.anyone.includes(G.byId.get(plainOne(f).id).name), 'the dead say nothing');
});

test('#18 where everyone stands: one list, reused, and each person found by id', () => {
  const c = camp({ extra: 12 });
  const a = C.campSpots(c), n = a.length, b = C.campSpots(c);
  assert.equal(a, b, 'the same array every frame'); assert.equal(b.length, n);
  for (const s of b) assert.equal(C.poseOf(s.m.id), s.pose);
});

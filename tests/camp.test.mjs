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
  c.ration = 'quarter'; c.tins = 4; G.player.body = 50;
  assert.equal(C.eatRation(), 45 * 0.25); assert.equal(c.tins, 3.75);
  hall.crate = 3; assert.equal(hall.crate, 3); assert.ok(Math.abs(c.tins - 3.75) < 1e-9, 'the crate shows whole tins and keeps the part');
});

test('running out: the camp goes hungry, loses health and spirits, and leans away from patience', () => {
  const c = camp({ six: ['cass', 'bas', 'mira'] });
  c.tins = 1; c.ration = 'full';
  const h0 = c.members.map(m => m.health), m0 = c.members.map(m => m.morale), ret0 = c.members.map(m => m.st.ret);
  loaded(0.99);                                                   // nobody falls sick from it today
  C.dawn(c);
  assert.equal(c.tins, 0); assert.ok(c.fed < 0.3, 'a quarter of what was needed');
  c.members.forEach((m, i) => { assert.ok(m.health < h0[i]); assert.ok(m.morale < m0[i]); assert.ok(m.st.ret > ret0[i] - 0.02); });
  assert.ok(c.news.some(l => l === T.DAWN.hungry));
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
  C.dawn(c); assert.equal(p.gone, 'died'); assert.deepEqual(silent, [G.byId.get(p.id).name], 'the line goes silent');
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
  assert.deepEqual(c.queue, ['two', 'four']);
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

test("Argus's console: watching the street gives slack and brings raids sooner; watching the Hall blinds the Drones", () => {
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

test('the informer: someone who distrusts Iris and wants to go back tells Lethe; the next raid is sooner and stronger', () => {
  const c = camp({ six: ['cass', 'mira'] }); c.raidIn = 3;
  const m = member(c, 'mira'); m.trust = 10; m.st = { ret: 0.7, brk: 0.1, kee: 0.2 };
  loaded(0.1); C._test.inform(c);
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

test('nothing happens in a fight or in the city; leaving mid-event lets it play out without her', () => {
  const c = camp({ six: ['cass', 'mira'] }); c.raidIn = 0;
  G.realm = 'sim'; C.tick(c, 1); assert.equal(c.ev, null, 'not in the city');
  G.realm = 'real'; G.dialog = { pages: ['…'], idx: 0 }; C.tick(c, 1); assert.equal(c.ev, null, 'not in a scene');
  G.dialog = null; G.control = 'tick'; C.tick(c, 1); assert.equal(c.ev, null, 'not while she is Argus');
  G.control = 'wren'; G.stage = 3; C.tick(c, 1); assert.equal(c.ev, null, 'not before the rescues');
  G.stage = 4; C.tick(c, 1); assert.equal(c.ev?.kind, 'raid');
  G.realm = 'sim'; C.tick(c, 0.25); assert.equal(c.ev, null, 'gone to the city: it resolves');
  assert.equal(G.raid, null);
  assert.ok(c.news.length, 'and she hears about it when she is back');
  G.realm = 'real';
});

test('the camp in a checkpoint: everything comes back, small; an old save starts a fresh camp at day one', () => {
  const c = camp({ six: ['cass', 'nico', 'ines'], extra: 2 });
  c.day = 6; c.t = 200; c.tins = 3.5; c.ration = 'half'; c.blankets = 2; c.medicine = 2; c.raidIn = 1.25; c.strong = true; c.bay = 1; c.watch = 'hall';
  c.queue.push('four'); c.asked = { two: 1, four: 1 }; c.done = { rations: 'half' }; c.last = { issue: 'rations', pick: 'half', day: 4 };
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

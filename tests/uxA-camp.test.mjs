// Batch H stream A (camp and city, the Trials): the camp's news reaches Iris in the City through Max, one line a
// minute at most and never over a fight, a defence or a banner; a meeting is worded when it is held (a meeting called
// at two and held at nine does not say "two"); one meeting a visit, and the second rescue's meeting gives way to the
// fourth's; Ruth tells where the Trials are, once, after the second rescue.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall, hall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { storyFlags } = await import(S + 'checkpoint.js');
const C = await import(S + 'camp.js');
const T = await import(S + 'script/camp.js');
const TK = await import(S + 'tick.js');
const LN = await import(S + 'lessons.js');
const MA = await import(S + 'mastery.js');
const { RUN } = await import(S + 'script/mastery.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const all = G.residents.slice();

function camp(six = ['cass', 'nico', 'ines', 'bas', 'elias', 'mira'], extra = 0) {
  G.camp = null;
  for (const r of G.freed.slice()) ag.takeBackOne(r);
  for (const r of all) { r.idle = false; r.under = false; }
  G.camp = C.freshCamp(7); C.dice.fn = null;
  G.bodyOff = false; G.stage = 4; G.over = null; G.dialog = null; G.help = false; G.raid = null; G.goal = 9;
  G.code = null; G.fade = null; G.stand = null; G.beat = null; G.banner = null; G.registrar = null;
  hall.daze = 0; hall.seen = 0; hall.grace = 1e9;
  for (const id of six) { const r = all.find(x => x.authored === id); ag.restoreFreed(r); C.addMember(r, { weak: 0 }); }
  for (const r of all.filter(r => !r.authored && !r.kin && !r.out && r.alive).slice(0, extra)) { ag.restoreFreed(r); C.addMember(r, { weak: 0 }); }
  G.pending.length = 0;
  return G.camp;
}
// Iris in the City, Max on the line and introduced, nothing going on.
function city() {
  G.realm = 'sim'; G.control = 'wren'; G.watch = null; G.player.away = false; G.player.ko = 0;
  G.op.unlocked = true; G.op.down = 0; G.op.auto = true; G.story.maxNamed = true;
  TK.initTick(); G.feed.length = 0;
  for (const u of G.ushers) u.alive = false;
  G.ushers.length = 0;
}
const inHallNow = () => { G.realm = 'real'; G.control = 'wren'; G.watch = null; };
const step = (s = 0.3) => { G.t += s; C.updateCamp(s); };
const maxSaid = () => G.feed.filter(f => f.text.startsWith('Max: ')).map(f => f.text);
beforeEach(() => { G.t = 1000; });

test('Max tells her in the City that the camp is meeting, once, and only when nothing else is on', () => {
  const c = camp(['cass', 'nico']); city();
  c.queue.push('two');
  G.banner = { t0: G.t, title: 'X', text: '' };
  step(); assert.equal(maxSaid().length, 0, 'not over a banner');
  G.banner = null; G.stand = { who: all[0] };
  step(); assert.equal(maxSaid().length, 0, 'not over a defence');
  G.stand = null;
  step(); assert.deepEqual(maxSaid(), ['Max: ' + T.RELAY.meeting]);
  for (let i = 0; i < 400; i++) step();                     // two minutes: no repeat of the same news
  assert.equal(maxSaid().length, 1);
  // A visit to the Hall, then out again: told once more for the meeting still waiting (she walked past it).
  inHallNow(); step(); city(); c.relayT = -1e9;
  step(); assert.equal(maxSaid().length, 1, 'told again after a visit that did not hold it');
});

test('a death and an informer at dawn are passed on in the City, most pressing first, a minute apart', () => {
  const c = camp(['cass', 'nico'], 2); city();
  const plain = c.members.filter(m => !G.byId.get(m.id)?.authored);
  plain[0].fading = true; c.held.push({ k: 'died', id: plain[0].id });
  plain[1].told = false; c.held.push({ k: 'inform', id: plain[1].id });
  step();
  const name = G.byId.get(plain[0].id).name;
  assert.deepEqual(maxSaid(), ['Max: ' + T.RELAY.died.replace('{name}', name)]);
  G.tickLine = null;
  step(); assert.equal(maxSaid().length, 1, 'the next waits a minute');
  G.t += C.RELAY_GAP; step();
  assert.equal(maxSaid().length, 2); assert.equal(maxSaid()[0], 'Max: ' + T.RELAY.inform);
  // Nothing happens in the City: the death is still settled in the Hall, in front of her.
  assert.ok(!plain[0].gone && plain[0].fading, 'still fading, not yet told as gone');
});

test('Max says nothing about the camp before he has introduced himself, nor while she is fighting', () => {
  const c = camp(['cass', 'nico']); city();
  c.queue.push('two'); G.story.maxNamed = false; G.story.metArgus = false;
  step(); assert.equal(maxSaid().length, 0);
  G.story.maxNamed = true;
  const u = ag.spawnGuard(G.player); u.target = G.player; u.spawnT = 0;
  step(); assert.equal(maxSaid().length, 0, 'not with a Watcher on her');
});

test('a meeting is worded when it is held: called at two, held at nine', () => {
  const c = camp(['cass', 'nico']); c.queue.push('two');
  assert.match(C.meeting(c).lines[0][1], /^Two of you out, and two more mouths/);
  c.queue.length = 0; camp(['cass', 'nico', 'ines', 'bas', 'elias', 'mira'], 3);
  const c9 = G.camp; c9.queue.push('two');
  const first = C.meeting(c9).lines[0][1];
  assert.match(first, /^Nine of you out now/); assert.doesNotMatch(first, /two more mouths/);
  assert.equal(T.called('four', 4), T.CALLED.four);
  assert.match(T.called('four', 6), /^Six now\./);
});

test('one meeting a visit; the fourth rescue\'s meeting takes the place of the second\'s', () => {
  const c = camp(['cass', 'nico']); inHallNow();
  c.joined = 2; c.asked = {}; c.queue = [];
  // joined() asks; drive ask through joined by adding two more members.
  const more = all.filter(r => r.authored === 'ines' || r.authored === 'bas');
  ag.restoreFreed(more[0]); C.joined(more[0]);
  assert.deepEqual(c.queue, [], 'three out: nothing');
  c.joined = 1; ag.takeBackOne(more[0]); ag.restoreFreed(more[0]); C.joined(more[0]);
  assert.deepEqual(c.queue, ['two']);
  ag.restoreFreed(more[1]); c.joined = 3; C.joined(more[1]);
  assert.deepEqual(c.queue, ['four'], 'the head count is not asked twice');
  c.queue.push('crash');
  assert.ok(C.meetingDue(c));
  assert.ok(C.startCouncil()); G.dialog.options[0].fn(); G.dialog = null;
  assert.deepEqual(c.queue, ['crash']);
  assert.equal(C.meetingDue(c), false, 'not a second meeting this visit');
  assert.equal(C.startCouncil(), false);
  step(); assert.notEqual(G.campGoal, T.MEETING_DUE, 'the objective does not ask for it either');
  G.realm = 'sim'; step(); inHallNow(); step();
  assert.ok(C.meetingDue(c), 'the next visit may hold it');
  assert.equal(G.campGoal, T.MEETING_DUE);
});

test('Ruth tells where the Trials are once, after the second rescue, and the flag is kept in the save', () => {
  camp([]); city();
  LN.initLessons(); MA.initMastery(); LS().on = true; LS().mode = 'teach';
  LS().done.answer = 2;
  G.freed = [];
  MA.updateMastery(0.1); assert.ok(!G.feed.length, 'not before any rescue');
  G.freed = all.filter(r => r.authored === 'cass' || r.authored === 'nico');
  G.banner = { t0: G.t, title: 'X' };
  MA.updateMastery(0.1); assert.ok(!G.feed.length, 'not over a banner');
  G.banner = null; G.tickLine = { text: 'x', until: G.t + 3 };
  MA.updateMastery(0.1); assert.ok(!G.feed.length, 'not over Max');
  G.tickLine = null;
  assert.equal(MA.trialWhyNot('answer'), '');
  MA.updateMastery(0.1);
  assert.deepEqual(G.feed.map(f => f.text), [`Ruth: "${RUN.trialsTold[0]}"`]);
  // Keys: H is the notes. A pad's START and the menu button on glass open the pause menu, the notes one row down in it.
  assert.ok(Array.isArray(RUN.trialsTold) && RUN.trialsTold.length === 3, '[keys, pad, touch]');
  assert.match(RUN.trialsTold[0], /field notes, under Lessons: \{help\}\.$/);
  for (const line of RUN.trialsTold.slice(1)) assert.match(line, /under Lessons: \{help\} › Field notes\.$/);
  assert.equal(storyFlags(G.story).trialsTold, true);
  G.feed.length = 0; G.t += 600; MA.updateMastery(0.1);
  assert.ok(!G.feed.length, 'never twice');
  G.freed = [];
});
function LS() { return LN.LS; }

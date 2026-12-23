// The living street (src/street.js, story/street-audit.md §11): needs, jobs and pay, the café counter, ties and
// favours, the second wave and the filmers, reservations that let go, and the street's part of the checkpoint.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 7; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const st = await import(S + 'street.js');
const { MIND, rebuild } = await import(S + 'mind/senses.js');
const { perform, mindOf } = await import(S + 'mind/brain.js');
const { BOARD } = await import(S + 'mind/tally.js');
const { CLOCK, DAY } = await import(S + 'mind/schedule.js');
const { addThing, things } = await import(S + 'things.js');
const { inStep } = await import(S + 'grip.js');
const { readFileSync } = await import('node:fs');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 1;
const p = G.player, { ST } = st;
const who = n => G.residents.find(r => r.name === n && !r.bot);
const put = (e, x, y) => { e.x = x; e.y = y; e.kx = e.ky = 0; e.path = null; };
const away = () => put(p, home.door.x, home.door.y + 6);
// The whole street for a while, Iris standing still somewhere out of the way.
function run(secs, dt = 1 / 60) {
  for (let i = 0; i < secs / dt; i++) {
    G.t += dt; G.wt += dt;
    for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
    ag.updateTally(dt);
    p.hp = p.maxHp;
  }
}
// Somebody standing still, doing nothing, not in anybody's queue.
const idle = a => { a.act = { type: 'idle', t: 99 }; a.path = null; a.meal = 0; a.serve = null; a.give = a.recv = null; };
const cafe = ST.cafes[0];
const staffOf = s => s.staff.map(id => G.byId.get(id));

/* ---------- people and places ---------- */

test('every ordinary resident on the roster has one valid job at a real workplace, and every workplace is staffed', () => {
  for (const [name, [kind, i, job]] of Object.entries(st.ROSTER)) {
    const a = who(name);
    if (!a || a.kin || (a.authored && a.authored !== 'nico')) continue;
    assert.equal(a.work, world.places[kind][i], name + ' works where the roster says');
    assert.equal(a.job, job); assert.ok(st.JOB[job], job + ' has words');
    assert.notEqual(a.role, job, 'a.role stays the camp\'s');
  }
  for (const s of ST.sites) {
    assert.ok(s.staff.length >= 2, `${s.kind} ${s.i} has staff: ${s.staff.length}`);
    assert.ok(s.spots.length >= 2, `${s.kind} ${s.i} has places to stand`);
    for (const sp of s.spots) assert.ok(world.walkPx(sp.x, sp.y), 'a standing place is on open ground');
  }
  for (const s of ST.cafes) { assert.ok(s.serve && s.wait.length >= 2 && s.eat.length >= 2, 'a counter, a queue and somewhere to eat'); }
  assert.equal(who('Nico').job, 'serve', 'Nico works the café');
});

test('everybody can walk from home to their work, and Iris can walk to every café, office and workshop', () => {
  for (const s of ST.sites) {
    for (const a of staffOf(s)) {
      const sp = s.spots[0];
      assert.ok(world.findPath(a.home.door.x, a.home.door.y, sp.x, sp.y, true), `${a.name} can get to work`);
    }
    assert.ok(world.findPath(home.door.x, home.door.y, s.b.door.x, s.b.door.y), `Iris can reach ${s.kind} ${s.i}`);
  }
  assert.ok(world.findPath(home.door.x, home.door.y, G.cafeSeat.x, G.cafeSeat.y), 'and her chair at the café');
});

test('the sisters and the couple share a door; the seeded ties are real, two-way and never with oneself', () => {
  assert.equal(who('Petra').home, who('Odette').home);
  assert.equal(who('Anouk').home, who('Zane').home);
  assert.equal(st.tieKind(who('Petra'), who('Odette')), 'family');
  assert.equal(st.tieKind(who('Zane'), who('Anouk')), 'couple');
  assert.equal(st.tieKind(who('Oskar'), who('Hamid')), 'rival');
  const keys = new Set();
  for (const t of ST.ties) {
    assert.notEqual(t.a, t.b);
    const k = [t.a, t.b].sort().join(':'); assert.ok(!keys.has(k), 'no duplicate ' + k); keys.add(k);
  }
  for (const a of G.residents) assert.ok(st.tiesOf(a).length <= 3, a.name + ' keeps three ties at most');
  assert.equal(st.tie(who('Petra'), who('Petra'), 'friend'), null, 'nobody is their own friend');
  assert.equal(st.tie(who('Petra'), who('Odette'), 'friend'), null, 'and no second tie between the same two');
  // Rivals still work: a rival is just another colleague to the roster.
  assert.ok(who('Oskar').job && who('Hamid').job);
});

test('hunger rises, a meal never clears it, and the next one waits for the cooldown', () => {
  const a = who('Ravi'); idle(a);
  a.needs.food = 50; st.tickPerson(a, 10);
  assert.ok(a.needs.food > 52, 'hungrier: ' + a.needs.food);
  a.needs.food = 90; a.act = { type: 'eat', phase: 'do', t: 0.01, dur: 4, cafe, eatAt: null };
  st.mealStep(a, 0.02);
  assert.equal(a.needs.food, 45, 'a meal takes 45 off');
  a.needs.food = 30; a.act = { type: 'eat', phase: 'do', t: 0.01, dur: 4, cafe, eatAt: null };
  st.mealStep(a, 0.02);
  assert.equal(a.needs.food, 30, 'and never below where a meal leaves you');
  assert.ok(a.eatCd > MIND.now + 30, 'wanting another only in a while');
  idle(a);
});

test('work pays exactly once per finished task; the walk there and a broken-off task pay nothing', () => {
  const s = ST.sites.find(s => s.kind === 'office'), a = staffOf(s).find(st.ordinary);
  for (const sp of s.spots) sp.who = null;
  const sp = s.spots[0]; put(a, sp.x, sp.y);
  a.act = { type: 'work', phase: 'travel', t: 9, dur: 7, age: 0, site: s, spot: sp }; sp.who = a;
  const m0 = a.money;
  st.workStep(a, 1);
  assert.equal(a.money, m0, 'walking pays nothing');
  a.act = { type: 'work', phase: 'do', t: 3, dur: 7, age: 0, rp: 0, other: null, site: s, spot: sp };
  st.workStep(a, 1); idle(a);
  assert.equal(a.money, m0, 'a task broken off pays nothing');
  a.act = { type: 'work', phase: 'do', t: 0.5, dur: 7, age: 0, rp: 0, other: null, site: s, spot: sp }; sp.who = a;
  for (let i = 0; i < 10; i++) st.workStep(a, 0.1);
  assert.equal(a.money, m0 + 6, 'one task, six coins, once');
  idle(a); sp.who = null;
});

test('the café serves its queue in order, charges three once, and never serves someone who left', () => {
  away();
  for (const s of ST.cafes) s.queue.length = 0;
  const [w] = staffOf(cafe).filter(x => !x.authored || x.authored === 'nico');
  const sp = cafe.spots[0]; for (const x of cafe.spots) x.who = null;
  put(w, sp.x, sp.y); w.act = { type: 'work', phase: 'do', t: 999, dur: 999, age: 0, rp: 0, other: null, site: cafe, spot: sp }; sp.who = w;
  const [c1, c2, c3] = ['Ravi', 'Teo', 'Idris'].map(who);
  for (const [i, c] of [c1, c2, c3].entries()) {
    idle(c); c.money = 10; c.needs.food = 80; c.eatCd = 0;
    const at = i ? cafe.wait[i - 1] : cafe.serve; put(c, at.x, at.y);
    c.act = { type: 'eat', phase: 'travel', t: 99, cafe }; assert.ok(st.joinQueue(c, cafe));
  }
  assert.deepEqual(cafe.queue, [c1, c2, c3]);
  // Teo gives up and walks off: he is never served, and pays nothing.
  idle(c2);
  const order = [];
  for (let i = 0; i < 60 * 20 && order.length < 2; i++) {
    st.updateStreet(1 / 60);
    for (const c of [c1, c3]) { if (c.act.type === 'eat' && c.act.phase === 'queue') st.queueStep(c, 1 / 60); if (c.act.phase === 'do' && !order.includes(c)) order.push(c); }
    MIND.now += 1 / 60;
  }
  assert.deepEqual(order.map(c => c.name), ['Ravi', 'Idris'], 'first come, first served');
  assert.equal(c1.money, 7); assert.equal(c3.money, 7); assert.equal(c2.money, 10, 'nobody charged twice, nobody charged for leaving');
  assert.equal(c1.act.by, w, 'served by the one behind the counter');
  assert.equal(c1.meal, 4, 'the meal is in hand');
  for (const c of [c1, c2, c3]) idle(c);
  idle(w); sp.who = null;
});

test('a full queue sends people elsewhere; a customer who cannot pay is turned away with nothing charged', () => {
  for (const s of ST.cafes) s.queue.length = 0;
  const fill = G.residents.filter(st.ordinary).slice(0, cafe.wait.length + 1);
  for (const c of fill) { idle(c); c.act = { type: 'eat', phase: 'travel', cafe }; st.joinQueue(c, cafe); }
  const late = G.residents.filter(st.ordinary).find(r => !fill.includes(r));
  idle(late); late.act = { type: 'eat', phase: 'travel', cafe };
  assert.equal(st.joinQueue(late, cafe), false, 'no room');
  assert.notEqual(st.pickCafe(late), cafe, 'so another café');
  for (const c of fill) idle(c);
  cafe.queue.length = 0;
  const poor = who('Ravi'); idle(poor); poor.money = 2; put(poor, cafe.serve.x, cafe.serve.y);
  poor.act = { type: 'eat', phase: 'travel', cafe }; st.joinQueue(poor, cafe);
  for (const x of cafe.spots) x.who = null;
  for (let i = 0; i < 60 * 14; i++) { st.updateStreet(1 / 60); MIND.now += 1 / 60; }
  assert.equal(poor.money, 2, 'nothing taken'); assert.equal(poor.meal, 0); assert.notEqual(poor.act.type, 'eat');
  poor.money = 10;
});

test('with nobody behind the counter the café asks for staff, and after a while Control serves anyway', () => {
  for (const x of cafe.spots) x.who = null;
  assert.ok(st.unstaffed(cafe.b));
  cafe.queue.length = 0;
  const c = who('Teo'); idle(c); c.money = 9; put(c, cafe.serve.x, cafe.serve.y);
  c.act = { type: 'eat', phase: 'travel', cafe }; st.joinQueue(c, cafe);
  for (let i = 0; i < 60 * 14 && c.act.phase !== 'do'; i++) { st.updateStreet(1 / 60); MIND.now += 1 / 60; }
  assert.equal(c.act.phase, 'do', 'served'); assert.equal(c.act.by, null, 'by nobody'); assert.equal(c.money, 6);
  idle(c);
});

test('a place at work and a place in the queue are held while used, and let go when their holder is woken, walked out or taken', () => {
  const s = ST.sites.find(s => s.kind === 'workshop'), sp = s.spots[0], a = staffOf(s).find(st.ordinary);
  for (const x of s.spots) x.who = null;
  a.act = { type: 'work', phase: 'do', t: 9, dur: 7, age: 0, rp: 0, other: null, site: s, spot: sp }; sp.who = a;
  st.updateStreet(1 / 60);
  assert.equal(sp.who, a, 'held while working');
  for (const end of [b => { b.away = true; }, b => { b.out = true; }, b => { b.act = { type: 'dazed', t: 1 }; }, b => { b.alive = false; }]) {
    Object.assign(a, { away: false, out: false, alive: true });
    a.act = { type: 'work', phase: 'do', t: 9, dur: 7, age: 0, rp: 0, other: null, site: s, spot: sp }; sp.who = a;
    end(a); st.updateStreet(1 / 60);
    assert.equal(sp.who, null, 'let go');
  }
  Object.assign(a, { away: false, out: false, alive: true }); idle(a);
  // A queue lets go the same way.
  const c = who('Teo'); idle(c); c.act = { type: 'eat', phase: 'travel', cafe }; cafe.queue.length = 0; st.joinQueue(c, cafe);
  c.out = true; st.updateStreet(1 / 60); assert.equal(cafe.queue.length, 0); c.out = false; idle(c);
});

/* ---------- relationships ---------- */

test('a favour moves exactly three coins between two friends, once a turn of the day, and never to oneself', () => {
  const a = who('Amara'), o = who('Seren');
  put(a, 400, 400); put(o, 420, 400); idle(a); idle(o);
  a.money = 1; o.money = 20; a.needs.food = 80;
  const total = a.money + o.money, iris = p.money;
  assert.equal(st.coverLunch(a), o);
  assert.equal(a.money, 4); assert.equal(o.money, 17); assert.equal(a.money + o.money, total); assert.equal(p.money, iris);
  a.money = 1;
  assert.equal(st.coverLunch(a), null, 'not twice in one turn of the day');
  const t = st.tiesOf(a).find(t => st.other(t, a) === o.id); assert.equal(t.fav, 1); assert.equal(t.favBy, o.id);
  a.money = 10;
});

test('affection moves the right way; a row does not unmake a family', () => {
  const [x, y] = ['Ravi', 'Teo'].map(who);
  const before = st.tieKind(x, y);
  x.rel.set(y.id, 50); y.rel.set(x.id, 50); st.afterChat(x, y);
  if (!before) assert.equal(st.tieKind(x, y), 'friend', 'repeated friendly meetings make a friend');
  const [P, O] = ['Petra', 'Odette'].map(who);
  P.rel.set(O.id, -90); O.rel.set(P.id, -90); st.afterChat(P, O);
  assert.equal(st.tieKind(P, O), 'family', 'still sisters');
  P.rel.set(O.id, 25); O.rel.set(P.id, 25);
});

/* ---------- the crowd ---------- */

function crowd() {
  for (const r of G.residents) { idle(r); r.alarm = null; r.alarmId = null; r.alarmCd = 0; put(r, 60 + (r.slot || 0), 60); }
  ST.inc.length = 0; ST.alarmUntil = -1;
}
const open = () => { const c = ST.cafes[1].b.door; return { x: c.x + 10, y: c.y + 60 }; };

test('one runner moves a timid person who sees them; a calm one needs two; a wall and a third hop stop it', () => {
  crowd();
  const at = open(), [run1, run2, timid, calm] = ['Ravi', 'Teo', 'Amara', 'Seren'].map(who);
  for (const r of [run1, run2]) { put(r, at.x + 40, at.y); r.act = { type: 'flee', t: 3, from: 'x' }; }
  put(timid, at.x, at.y); put(calm, at.x - 10, at.y + 4);
  timid.facing = calm.facing = 0;
  timid.traits.timid = 0.9; calm.traits.timid = 0.1;
  st.alarmFrom(run1, { kind: 'shot', x: at.x + 200, y: at.y, seq: 9001, who: p }); rebuild(G.residents);
  assert.ok(st.catchAlarm(timid), 'a timid person who saw one runner goes');
  assert.equal(st.catchAlarm(timid), null, 'and only once for the same alarm');
  assert.equal(st.catchAlarm(calm), null, 'a calm one waits for more than one runner');
  st.alarmFrom(run2, { kind: 'shot', x: at.x + 200, y: at.y, seq: 9001, who: p });
  assert.ok(st.catchAlarm(calm), 'two runners do it');
  // Hop two never passes on.
  crowd(); put(run1, at.x + 40, at.y); run1.act = { type: 'flee', t: 3 }; put(timid, at.x, at.y); timid.facing = 0; timid.traits.timid = 0.9;
  run1.alarm = { id: 9002, x: at.x, y: at.y, hop: 2, until: MIND.now + 5 }; ST.alarmUntil = MIND.now + 5; rebuild(G.residents);
  assert.equal(st.catchAlarm(timid), null, 'two hops and it stops');
  // Back to back: heard, not seen, counts half.
  run1.alarm.hop = 0; put(run1, at.x + 110, at.y); timid.facing = Math.PI; rebuild(G.residents);
  assert.equal(st.catchAlarm(timid), null, 'not seen: not enough on its own');
  // It dies down: the alarm lives six seconds and nobody keeps it alive.
  crowd(); put(run1, at.x + 40, at.y); run1.act = { type: 'flee', t: 3 };
  st.alarmFrom(run1, { kind: 'shot', x: at.x + 200, y: at.y, seq: 9003, who: p });
  assert.ok(run1.alarm.until <= MIND.now + 6.01);
  MIND.now += 7; put(timid, at.x, at.y); timid.facing = 0; rebuild(G.residents);
  assert.equal(st.catchAlarm(timid), null, 'gone after six seconds');
  crowd();
});

test('only a visible fight is filmed, two phones at most; the phone goes down out of sight or too close', () => {
  crowd();
  const at = open(), F = who('Hugo'), u = { kind: 'usher', id: 'u1', x: at.x + 20, y: at.y, alive: true };
  const ev = { kind: 'fight', x: at.x, y: at.y, seq: 9100, who: u, on: F };
  const cams = ['Ravi', 'Teo', 'Idris', 'Seren'].map(who);
  cams.forEach((a, i) => { put(a, at.x - 180, at.y - 30 + i * 20); a.facing = 0; a.traits.timid = 0; mindOf(a).h = 1; });
  const styles = cams.map(a => st.watchStyle(a, ev, true).style);
  assert.equal(styles.filter(s => s === 'film').length, 2, 'two filmers: ' + styles);
  assert.equal(st.watchStyle(cams[0], { ...ev, kind: 'shot', seq: 9101 }, false).style !== 'film', true, 'nobody films what they did not see');
  const a = cams[0];
  perform(a, 'watch', { ...ev, seq: 9102 }, true);
  if (a.act.style === 'film') {
    assert.equal(st.propOf(a), 'phone');
    put(a, at.x - 40, at.y); a.act.chk = 0;
    assert.equal(st.filmStep(a, 0.1), false, 'too close: the phone goes down');
  }
  // Nothing in any of this tells Lethe anything.
  assert.ok(![...BOARD.values()].some(b => b.by && cams.some(c => c.id === b.by)), 'no report from filming');
  assert.ok(cams.every(c => !G.heat.get(c.id)), 'no heat');
  crowd();
});

test('a row between two residents is nobody\'s business: no panic, no phones', () => {
  crowd();
  const at = open(), [x, y] = ['Oskar', 'Hamid'].map(who);
  const inc = st.incident({ kind: 'fight', x: at.x, y: at.y, seq: 9200, who: x, on: y });
  assert.ok(inc && !inc.panic, 'a fight, not a panic');
  st.alarmFrom(who('Ravi'), { kind: 'fight', x: at.x, y: at.y, seq: 9200, who: x, on: y });
  assert.equal(who('Ravi').alarm, null);
  // And nobody films it, however curious and well placed.
  const c = who('Idris'); put(c, at.x - 180, at.y); c.facing = 0; c.traits.timid = 0; mindOf(c).h = 1;
  assert.notEqual(st.watchStyle(c, { kind: 'fight', x: at.x, y: at.y, seq: 9201, who: x, on: y }, true).style, 'film');
  crowd();
});

/* ---------- the stand-in ---------- */

test('somebody who knew a person meets their stand-in, and says so, once; the stand-in inherits nothing', () => {
  crowd(); G.realm = 'sim'; G.dialog = null; G.tallyLine = null; ST.lineT = -99; G.feed.length = 0; G.ushers.length = 0;
  const [A, Z] = ['Anouk', 'Zane'].map(who);
  const t = st.tiesOf(Z).find(t => st.other(t, Z) === A.id); t.said = 0;
  emit('out', A); A.out = true;
  const stand = { kind: 'resident', id: 'sx', name: 'Anouk', x: 0, y: 0, alive: true, hp: 100, act: { type: 'idle' }, rel: new Map(), needs: {} };
  A.standIn = stand; G.byId.set('sx', stand);
  put(p, 700, 700); put(Z, 700, 720); put(stand, 720, 720);
  for (let i = 0; i < 60 * 5; i++) { st.updateStreet(1 / 60); MIND.now += 1 / 60; }
  assert.ok(G.feed.some(f => f.text.startsWith('Zane: "She asked me what I take in it."')), G.feed.map(f => f.text).join(' / '));
  assert.ok(G.feed[0].text.includes('We bought the cups together.'), 'the second line joins the first, in order');
  assert.equal(t.said, 1);
  assert.equal(st.tiesOf(stand).length, 0, 'no ties of her own');
  assert.equal(stand.money, undefined, 'no favours owed');
  G.byId.delete('sx'); A.standIn = null; A.out = false; emit('taken', A);
  assert.equal(t.gone, 0, 'back home to the same people');
  away();
});

/* ---------- saves ---------- */

test('save and continue keep the durable street: a favour, a loss, coins and needs; never a queue or a panic', () => {
  crowd();
  const [a, o] = ['Amara', 'Seren'].map(who), t = st.tiesOf(a).find(t => st.other(t, a) === o.id);
  t.fav = 2; t.favBy = o.id; t.miss = 1; t.gone = 2;
  a.money = 123; a.needs.food = 64; a.meal = 2.5; a.eatCd = MIND.now + 20;
  cafe.queue.push(a); ST.alarmUntil = MIND.now + 5;
  const text = JSON.stringify(capture()), back = clean(JSON.parse(text)).street;
  assert.ok(back && typeof back.r === 'string', 'the section reads back');
  // A fresh street on the same city, then the section laid over it.
  t.fav = 0; t.favBy = null; t.miss = 0; t.gone = 0; a.money = 0; a.needs.food = 0; a.meal = 0; a.eatCd = 0;
  cafe.queue.length = 0; ST.alarmUntil = -1;
  st.resumeStreet(back);
  assert.equal(t.fav, 2); assert.equal(t.favBy, o.id); assert.equal(t.miss, 1); assert.equal(t.gone, 2);
  assert.equal(a.money, 123); assert.equal(a.needs.food, 64); assert.equal(a.meal, 2.5); assert.ok(a.eatCd > MIND.now + 15);
  assert.equal(cafe.queue.length, 0, 'no queue comes back'); assert.ok(ST.alarmUntil < MIND.now, 'and no panic');
  assert.deepEqual(Object.keys(back).sort(), ['c', 'r', 't', 'v'], 'nothing else written');
  idle(a);
});

test('an old checkpoint, a missing street, junk and duplicates all read back safely', () => {
  assert.equal(st.cleanStreet(undefined), null);
  assert.equal(st.cleanStreet({ v: 2, c: 1 }), null, 'a later version: a fresh street');
  assert.equal(st.cleanStreet([1, 2]), null);
  const c = st.cleanStreet({ v: 1, c: 1e9, r: '0p0p0p0p0p05 zz!! 0aaaa5 1aaaa5 xyz', t: '01m1e1e000 01m1e1e000 10m1e1e000 00m1e1e000 01q1e1e000 01m1e1e00z' });
  assert.equal(c.c, DAY - 1);
  assert.equal(c.r, '0aaaa5 1aaaa5', 'bad rows and repeated slots dropped');
  assert.equal(c.t, '01m1e1e000', 'duplicate ties (either way round), self-ties and unknown kinds dropped');
  const before = who('Ravi').money;
  st.resumeStreet(st.cleanStreet({ v: 1, c: 0, r: 'z0000zz', t: 'yzm1e1e000' }));
  assert.equal(who('Ravi').money, before, 'unknown people touch nobody');
  // Never the written people.
  const cass = G.residents.find(r => r.authored === 'cass'), i = +cass.id.slice(1), ravi = who('Ravi'), j = +ravi.id.slice(1);
  st.resumeStreet(st.cleanStreet({ v: 1, c: 0, t: i.toString(36) + j.toString(36) + 'r0000000' }));
  assert.equal(st.tieKind(ravi, cass), null, 'no ties made for the six');
});

test('the street section never passes its own limit, however full the street', () => {
  const ord = G.residents.filter(st.ordinary);
  for (const a of ord) for (const b of ord) if (a !== b) st.tie(a, b, 'friend');
  for (const r of G.residents) { Object.assign(r.needs, { food: 99, fun: 99, social: 99, tired: 99 }); r.money = 46655; r.meal = 3.9; r.eatCd = MIND.now + 99; }
  for (const t of ST.ties) { const A = G.byId.get(t.a), B = G.byId.get(t.b); A.rel.set(B.id, -77); B.rel.set(A.id, 63); t.fav = 35; t.miss = 35; t.gone = 2; t.waited = 1; t.said = 1; t.favBy = t.b; }
  const s = JSON.stringify(st.streetSnapshot());
  assert.ok(s.length <= st.STREET_MAX, 'street section ' + s.length);
  const back = st.cleanStreet(JSON.parse(s));
  assert.equal(JSON.stringify(back).length, s.length, 'reads back as small as it was written');
  for (const r of G.residents) { r.money = 10; r.meal = 0; r.eatCd = 0; Object.assign(r.needs, { food: 40, fun: 40, social: 40, tired: 30 }); }
});

/* ---------- the whole street, running ---------- */

test('an afternoon outside the café: meals bought and finished, shifts worked, nobody stuck', () => {
  away(); crowd();
  for (const r of G.residents) { put(r, r.home.door.x, r.home.door.y + 8); r.act = { type: 'idle', t: 0.2 + (r.slot || 0) * 0.05 }; }
  for (const s of ST.cafes) s.queue.length = 0;
  for (const s of ST.sites) for (const sp of s.spots) sp.who = null;
  CLOCK.off = (120 - MIND.now % DAY + DAY) % DAY;            // the lunch hour
  for (const r of G.residents) { r.needs.food = 80 + (r.slot || 0) % 20; r.money = 12; r.eatCd = 0; r.needs.tired = 30; }
  let meals = 0, tasks = 0;
  const seen = new WeakSet(), cds = new Map();
  for (let k = 0; k < 180; k++) {
    run(1);
    for (const r of G.residents) {
      // A meal counts once it is finished: the cooldown it leaves behind is new.
      if ((r.eatCd || 0) > (cds.get(r) || 0) + 1 && r.eatCd > MIND.now + 30) meals++;
      cds.set(r, r.eatCd || 0);
      if (r.act.type === 'work' && r.act.site && r.act.phase === 'do' && !seen.has(r.act)) { seen.add(r.act); tasks++; }
    }
  }
  assert.ok(meals >= 4, 'lunches finished: ' + meals);
  assert.ok(G.residents.every(r => r.money >= 0), 'nobody in debt');
  const stuck = G.residents.filter(r => r.act.type === 'eat' && r.act.phase === 'travel' && r.act.age > 40);
  assert.equal(stuck.length, 0, 'nobody stuck on the way: ' + stuck.map(r => r.name));
  assert.ok(G.residents.every(r => r.needs.food <= 100 && r.needs.tired <= 100));
  assert.ok(tasks >= 1, 'shifts at work: ' + tasks);
});

test('the flat view and hunger off leave the street running and the Hall\'s rules alone', () => {
  const was = G.bodyOff, wasView = G.is3d;
  G.bodyOff = true; G.is3d = false;
  run(5);
  assert.ok(G.residents.some(r => r.act.type === 'work' || r.act.type === 'eat'), 'the street still works and eats');
  G.bodyOff = was; G.is3d = wasView;
});

/* ---------- from the review: each finding, held ---------- */

const office = ST.sites.find(s => s.kind === 'office');
const working = (a, s, sp, phase = 'do') => { a.act = { type: 'work', phase, t: 9, dur: 7, age: 0, rp: 0, other: null, site: s, spot: sp }; sp.who = a; };

test('#4 an evening meeting never breaks off a fight, a run, a report or a script; it waits for both to be free', () => {
  crowd(); G.realm = 'sim';
  const [P, O] = ['Petra', 'Odette'].map(who), t = st.tiesOf(P).find(t => st.other(t, P) === O.id);
  const meet = () => { P.act = { type: 'meet', phase: 'do', t: 10, age: 0, other: O, tie: t, dur: 10 }; put(P, 500, 500); put(O, 508, 500); };
  for (const [what, set] of [
    ['fighting Iris', () => { O.act = { type: 'fight', phase: 'do', t: 0, age: 0, other: p }; O.target = p; }],
    ['running', () => { O.act = { type: 'flee', t: 3, age: 0 }; }],
    ['telling Control', () => { O.act = { type: 'report', t: 1.2, age: 0, phase: 'do' }; }],
    ['steered by a script', () => { idle(O); mindOf(O).dir = { by: 'test' }; }],
    ['in Control\'s step', () => { idle(O); O.inStep = { from: G.t - 1, until: G.t + 5, at: p }; }],
    ['knocked off balance', () => { idle(O); O.stun = 2; }],
  ]) {
    meet(); set(); const before = O.act;
    st.meetStep(P, 0.1);
    assert.equal(O.act, before, `Odette ${what} is left alone`); assert.equal(P.act.type, 'meet', 'and Petra waits on');
    O.target = null; mindOf(O).dir = null; O.inStep = null; O.stun = 0;
  }
  meet(); idle(O); st.meetStep(P, 0.1);
  assert.equal(P.act.type, 'home'); assert.equal(O.act.type, 'home'); assert.equal(P.act.with, O);
  idle(P); idle(O);
});

test('#5 no panic and no phones while Iris is in the Hall, Max has the controls, the gap holds, or a scene plays', () => {
  crowd();
  const at = open(), F = who('Hugo'), u = { kind: 'usher', id: 'u2', x: at.x + 20, y: at.y, alive: true };
  const cam = who('Ravi'); put(cam, at.x - 180, at.y); cam.facing = 0; cam.traits.timid = 0; mindOf(cam).h = 1;
  let seq = 9300;
  const ev = () => ({ kind: 'fight', x: at.x, y: at.y, seq: ++seq, who: u, on: F });
  const runner = who('Teo');
  for (const [where, on, off] of [
    ['in the Hall with Max at the controls', () => { G.realm = 'real'; G.control = 'tick'; p.away = true; }, () => { G.realm = 'sim'; G.control = 'wren'; p.away = false; }],
    ['in the stopped gap', () => { G.gapStop = 2; }, () => { G.gapStop = 0; }],
    ['under one of the story\'s large lines', () => { G.voice = { who: 'Control', text: 'x', until: G.t + 5, t0: G.t, cine: true }; }, () => { G.voice = null; }],
  ]) {
    ST.inc.length = 0; on();
    assert.notEqual(st.watchStyle(cam, ev(), true).style, 'film', 'no phone ' + where);
    st.alarmFrom(runner, { kind: 'shot', x: at.x, y: at.y, seq: ++seq, who: p });
    assert.equal(runner.alarm, null, 'no alarm ' + where);
    off();
  }
  // A phone already up goes down, and a spreading alarm stops, the moment Iris leaves for the Hall.
  ST.inc.length = 0; ST.on = true;
  perform(cam, 'watch', ev(), true);
  assert.equal(cam.act.style, 'film');
  st.alarmFrom(runner, { kind: 'shot', x: at.x, y: at.y, seq: ++seq, who: p }); assert.ok(runner.alarm);
  G.realm = 'real'; G.control = 'tick'; st.updateStreet(1 / 60);
  assert.notEqual(cam.act.style, 'film'); assert.equal(st.propOf(cam), null); assert.equal(runner.alarm, null); assert.ok(ST.alarmUntil < MIND.now);
  G.realm = 'sim'; G.control = 'wren'; st.updateStreet(1 / 60);
  crowd();
});

function counter() {
  away();
  for (const s of ST.cafes) s.queue.length = 0;
  for (const x of cafe.spots) x.who = null;
  for (const e of cafe.eat) e.by = null;
  const w = staffOf(cafe).find(x => !x.authored || x.authored === 'nico'), sp = cafe.spots[0];
  put(w, sp.x, sp.y); working(w, cafe, sp); w.act.t = w.act.dur = 999; w.serve = null;
  return w;
}
const queue = (c, money = 10) => { idle(c); c.money = money; c.needs.food = 80; c.eatCd = 0; put(c, cafe.serve.x, cafe.serve.y); c.act = { type: 'eat', phase: 'travel', t: 99, cafe }; st.joinQueue(c, cafe); };
const tick = (secs, also = () => {}) => { for (let i = 0; i < secs * 60; i++) { st.updateStreet(1 / 60); also(); MIND.now += 1 / 60; G.t += 1 / 60; } };

test('#6 an order is charged only at the counter: a customer who walks off pays nothing; a stuck head gives up; Control waits too', () => {
  const w = counter(), c = who('Ravi'); queue(c);
  tick(0.5);
  assert.equal(c.act.served, w, 'being served');
  put(c, c.x + 400, c.y);                                   // pushed or walked away mid-order
  tick(3);
  assert.equal(c.money, 10, 'nothing charged'); assert.equal(c.meal, 0, 'no meal'); assert.equal(w.serve, null, 'the worker stops');
  assert.ok(!cafe.queue.includes(c));
  // A head who never gets to the counter does not hold it for ever.
  counter(); const h = who('Teo'); queue(h); put(h, cafe.serve.x + 300, cafe.serve.y + 300);
  let gone = false;
  for (let i = 0; i < 60 * 25 && !gone; i++) { if (st.queueStep(h, 1 / 60)) gone = true; put(h, cafe.serve.x + 300, cafe.serve.y + 300); }
  assert.ok(gone && !cafe.queue.includes(h), 'gave up at the front');
  // With nobody behind the counter, Lethe's order waits while the customer stands in its step.
  idle(w); for (const x of cafe.spots) x.who = null;
  const l = who('Idris'); queue(l, 9);
  l.inStep = { from: G.t - 0.1, until: G.t + 15, at: p };
  tick(14);
  assert.equal(l.money, 9, 'held in step: no order'); assert.equal(l.act.phase, 'queue');
  l.inStep = null; tick(14);
  assert.equal(l.money, 6, 'then served');
  for (const x of [c, h, l]) idle(x);
});

test('#9 a full eating area never double-books a place: the next customer eats standing; a place out of reach is let go', () => {
  // Eaters still standing: an earlier test's fight may have floored someone (this file shares one town).
  const w = counter(), eaters = G.residents.filter(r => st.ordinary(r) && !r.dying && r !== w).slice(0, cafe.eat.length);
  cafe.eat.forEach((e, i) => { const x = eaters[i]; idle(x); x.act = { type: 'eat', phase: 'do', t: 60, dur: 60, cafe, eatAt: e }; e.by = x; put(x, e.x, e.y); });
  const c = G.residents.filter(st.ordinary).find(r => !eaters.includes(r) && r !== w && !r.dying); queue(c);
  tick(4);
  assert.equal(c.act.phase, 'do', 'served'); assert.equal(c.act.eatAt, null, 'eating standing');
  cafe.eat.forEach((e, i) => assert.equal(e.by, eaters[i], 'every place still its eater\'s'));
  // A place they cannot get to: let go after a few seconds, and the meal still gets eaten.
  const e = cafe.eat[0]; eaters[0].act = { type: 'idle', t: 9 }; e.by = c; c.act.eatAt = e; c.act.walkT = 0; c.act.t = 4;
  let done = false;
  for (let i = 0; i < 60 * 12 && !done; i++) { put(c, e.x + 300, e.y + 300); done = st.mealStep(c, 1 / 60); }
  assert.ok(done, 'the paid meal is finished'); assert.equal(e.by, null, 'and the place is free');
  // Someone who reached their place keeps it for the whole meal, however long.
  const f = cafe.eat[1], y = eaters[1]; y.act = { type: 'eat', phase: 'do', t: 20, dur: 20, cafe, eatAt: f }; f.by = y; put(y, f.x, f.y);
  for (let i = 0; i < 60 * 15; i++) st.mealStep(y, 1 / 60);
  assert.equal(f.by, y); assert.equal(y.act.eatAt, f);
  for (const x of [...eaters, c, w]) idle(x);
});

test('#10 nobody is paid without a place of their own at work; a rival moved off a desk gets a new route', () => {
  away();
  for (const sp of office.spots) sp.who = null;
  const staff = G.residents.filter(r => st.ordinary(r) && r.work === office.b);
  const fifth = G.residents.find(r => st.ordinary(r) && !staff.includes(r));
  const hands = G.residents.filter(r => st.ordinary(r) && r !== fifth && !r.away && !r.out).slice(10);      // (on the street: one indoors holds no desk)
  office.spots.forEach((sp, i) => { const x = hands[i]; put(x, sp.x, sp.y); working(x, office, sp); });
  const was = fifth.work; fifth.work = office.b; idle(fifth); const m0 = fifth.money;
  ag.begin(fifth, 'work');
  assert.equal(fifth.act.type, 'idle', 'no place: not at work'); assert.equal(fifth.money, m0);
  fifth.act = { type: 'work', phase: 'do', t: 0.01, dur: 7, age: 0, site: office, spot: null };
  assert.equal(st.workStep(fifth, 0.1), true); assert.equal(fifth.money, m0, 'and nothing for standing at the door');
  fifth.work = was; idle(fifth);
  // Oskar is on his way to the first desk; Hamid, his rival, is nearer and takes it.
  const s = ST.sites.find(s => s.kind === 'office' && s.b === who('Oskar').work.b) || who('Oskar').work.site;
  for (const x of s.spots) x.who = null;
  const [O, H] = ['Oskar', 'Hamid'].map(who), fav = s.spots[0];
  put(O, fav.x + 200, fav.y + 60); O.act = { type: 'work', phase: 'travel', t: 0, dur: 7, age: 0, site: s, spot: fav, exact: true }; fav.who = O;
  O.path = world.findPath(O.x, O.y, fav.x, fav.y, true);
  put(H, fav.x + 30, fav.y + 20); idle(H);
  assert.equal(st.claimSpot(s, H), fav, 'Hamid takes the desk');
  assert.notEqual(O.act.spot, fav); assert.ok(O.act.repath && O.path === null, 'Oskar needs a new route');
  ST.paths = 1; ag.updateResident(O, 1 / 60);
  const end = O.path && O.path[O.path.length - 1];
  assert.ok(end && Math.hypot(end.x - O.act.spot.x, end.y - O.act.spot.y) < 40, 'to his new place, not the desk he lost');
  idle(O); idle(H); for (const x of [...ST.sites.flatMap(s => s.spots)]) x.who = null;
  for (const r of G.residents) if (r.act.type === 'work') idle(r);
});

test('#11 Continue keeps today\'s favour, a large purse, and the ties of two people who are both out', () => {
  crowd();
  const [a, o] = ['Amara', 'Seren'].map(who), t = st.tiesOf(a).find(t => st.other(t, a) === o.id);
  put(a, 400, 400); put(o, 420, 400); a.money = 1; o.money = 20; a.needs.food = 80; t.favDay = -1;
  assert.equal(st.coverLunch(a), o);
  o.money = 10000;
  // Viktor and Elodie, friends, both walked out (Lethe can still take them back); Dario died at the camp.
  const [V, E] = ['Viktor', 'Elodie'].map(who), tv = st.tiesOf(V).find(t => st.other(t, V) === E.id); tv.fav = 4; tv.favBy = E.id;
  V.out = E.out = true; V.alive = E.alive = false;
  const back = st.cleanStreet(JSON.parse(JSON.stringify(st.streetSnapshot())));
  t.favDay = -1; o.money = 0; tv.fav = 0; tv.favBy = null;
  st.resumeStreet(back);
  a.money = 1;
  assert.equal(st.coverLunch(a), null, 'not covered twice in one afternoon, Continue or not');
  assert.equal(o.money, 10000, 'every coin');
  assert.equal(tv.fav, 4); assert.equal(tv.favBy, E.id);
  V.out = E.out = false; V.alive = E.alive = true; o.money = 10; a.money = 10;
});

test('#12 Control\'s look turns a filmer\'s head in 3D (the phone stays on the fight), and the whole body in the flat view', () => {
  crowd();
  const a = who('Ravi'); put(a, 600, 600); a.facing = 0;
  a.act = { type: 'watch', style: 'film', t: 5, phase: 'do', other: { x: 700, y: 600 } };
  a.inStep = { from: G.t - 0.1, until: G.t + 3, at: { x: 600, y: 400 } };
  const was = G.is3d;
  G.is3d = true; inStep(a); assert.equal(a.facing, 0, '3D: body and phone stay on the fight');
  G.is3d = false; inStep(a); assert.ok(Math.abs(a.facing + Math.PI / 2) < 1e-9, 'flat: the body turns');
  G.is3d = was; a.inStep = null; idle(a);
  // The 3D head asks Lethe's look before anything it was watching (src/render3d.js attention).
  const R = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8'), at = R.slice(R.indexOf('function attention('));
  assert.ok(at.indexOf('e.inStep') > 0 && at.indexOf('e.inStep') < at.indexOf("e.act?.type === 'watch'"), 'the look comes first');
});

test('#13 a runner or a theft never feeds an incident; only a real fight is filmed; an alarm lives six seconds', () => {
  crowd();
  const at = open(), u = { kind: 'usher', id: 'u3', x: at.x, y: at.y, alive: true }, F = who('Hugo');
  const inc = st.incident({ kind: 'fight', x: at.x, y: at.y, seq: 9400, who: u, on: F });
  const until = inc.until;
  assert.equal(st.incident({ kind: 'flee', x: at.x + 60, y: at.y, seq: 9401, who: who('Teo') }), null);
  assert.equal(st.incident({ kind: 'steal', x: at.x + 60, y: at.y, seq: 9402, who: who('Teo') }), null);
  assert.equal(inc.x, at.x); assert.equal(inc.until, until, 'neither moves nor stretches it');
  const c = who('Idris'); put(c, at.x - 180, at.y); c.facing = 0; c.traits.timid = 0; mindOf(c).h = 1;
  assert.notEqual(st.watchStyle(c, { kind: 'flee', x: at.x, y: at.y, seq: 9403, who: who('Teo') }, true).style, 'film', 'no phone for a runner');
  // However long the fight goes on, each runner's alarm is six seconds.
  const r = who('Teo');
  for (let i = 0; i < 5; i++) { MIND.now += 2; st.incident({ kind: 'fight', x: at.x, y: at.y, seq: 9410 + i, who: u, on: F }); }
  st.alarmFrom(r, { kind: 'shot', x: at.x, y: at.y, seq: 9420, who: p });
  assert.ok(r.alarm.until <= MIND.now + 6.0001);
  crowd();
});

test('#14 a meal that cannot be paid for, or is not wanted yet, is never chosen because the plan says lunch', () => {
  crowd();
  const a = who('Ravi'), m = mindOf(a);
  const day = () => Math.floor((MIND.now + CLOCK.off) / DAY + m.shift);
  for (const r of G.residents) if (r !== a) r.money = 2;          // nobody about with enough to cover a lunch
  for (const [money, cd, why] of [[10, MIND.now + 30, 'just eaten'], [1, 0, 'no money']]) {
    m.plan = ['eat', 'eat', 'eat', 'work']; m.planDay = day(); m.planFail = 0;
    a.money = money; a.eatCd = cd; a.needs.food = 90;
    for (let i = 0; i < 12; i++) { idle(a); ST.paths = 1; st.SB.decide(a); assert.notEqual(a.act.type, 'eat', why); }
    assert.ok(m.plan.length < 4, 'the planned meal counts as missed and the plan moves on');
  }
  for (const r of G.residents) r.money = 10;
  a.eatCd = 0; idle(a);
});

test('#15 lines say he or she by who it is about, and nothing incidental is said over Max or the story', () => {
  assert.match(st.LINES.standIn.couple(who('Zane'))[0], /^He asked/);
  assert.match(st.LINES.standIn.couple(who('Anouk'))[0], /^She asked/);
  assert.match(st.LINES.standIn.friend(who('Hugo'))[0], /^He shook my hand\. He has/);
  assert.match(st.LINES.standIn.family(who('Odette'))[0], /sister/);
  crowd(); G.realm = 'sim'; G.dialog = null; G.tallyLine = null; ST.lineT = -99; G.feed.length = 0; G.ushers.length = 0;
  const a = who('Ravi'); put(p, 700, 700); put(a, 710, 700);
  G.tickLine = { text: 'Max', until: G.t + 5, t0: G.t };
  assert.equal(st.say(a, 'hello', 100), false, 'not over Max');
  // Lethe's order at an empty counter, too.
  const c = who('Teo'); counter(); for (const x of cafe.spots) x.who = null; idle(staffOf(cafe)[0]);
  put(p, cafe.b.door.x, cafe.b.door.y + 40); ST.orderT = -999; queue(c, 9);
  tick(14, () => { G.tickLine = { text: 'Max', until: G.t + 5, t0: G.t }; });
  assert.equal(c.money, 6, 'served');
  assert.ok(!G.feed.some(f => /Nobody is behind the counter/.test(f.text)), 'but not announced over Max');
  G.tickLine = null; put(a, p.x + 10, p.y); assert.equal(st.say(a, 'hello', 100), true, 'and once Max is done, it is');
  idle(c); away();
});

test('#16 a form or a box goes when the task does; a video is shown only in the chat it was for', () => {
  crowd();
  const a = who('Ravi'), b = who('Teo');
  working(a, office, office.spots[0]); a.give = { to: b, t: 0.9 };
  assert.equal(st.propOf(a), 'form');
  a.act = { type: 'flee', t: 3, age: 0 };
  assert.equal(st.propOf(a), null, 'dropped when they run');
  st.tickPerson(a, 1 / 60); assert.equal(a.give, null);
  // A chat to show a video, broken off; the next chat is just a chat.
  a.act = { type: 'chat', phase: 'do', t: 3, other: b, showing: true };
  assert.equal(st.propOf(a), 'phone');
  a.act = { type: 'flee', t: 3, age: 0 };
  a.act = { type: 'chat', phase: 'do', t: 3, other: b };
  assert.equal(st.propOf(a), null); assert.equal(st.streetSays(a), null);
  // Filming has its own pose (both hands up), separate from busy hands.
  a.act = { type: 'watch', style: 'film', t: 3, phase: 'do', other: b };
  assert.equal(st.filmOf(a), true); assert.equal(st.busyOf(a), false); assert.equal(st.propOf(a), 'phone');
  idle(a); office.spots[0].who = null;
});

test('a real bench is kept for whoever sits on it, let go when they are woken, borrowed or walked out, and left when it breaks', () => {
  crowd(); things.length = 0;
  const a = who('Ravi'), b = who('Teo');
  // On open ground in front of a café, by two people with no bad memories of the place.
  const at = open(); for (const x of [a, b]) mindOf(x).mem.spots.length = 0;
  const bench = addThing('bench', at.x, at.y, 20, 6, 0);
  put(a, at.x, at.y + 30); put(b, at.x + 10, at.y + 34);
  ag.begin(a, 'use');
  assert.equal(a.act.thing, bench); assert.ok(a.act.seat, 'a seat on it'); assert.equal(bench.by, a);
  ag.begin(b, 'use');
  assert.ok(!b.act.seat, 'nobody sits in a taken seat');
  for (const end of [x => { x.away = true; }, x => { x.dazed = true; }, x => { x.out = true; }]) {
    ag.begin(a, 'use'); end(a);
    ag.begin(b, 'use'); assert.ok(b.act.seat, 'let go'); assert.equal(bench.by, b);
    Object.assign(a, { away: false, dazed: false, out: false }); idle(b);
  }
  // It breaks under them: up they get.
  ag.begin(a, 'use'); a.act.phase = 'do'; a.act.t = 5; bench.hurt = 1;
  ag.updateResident(a, 1 / 60);
  assert.notEqual(a.act.thing, bench);
  things.length = 0; idle(a); idle(b);
});

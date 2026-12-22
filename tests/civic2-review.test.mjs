// Control runs the City, half 2, after its independent review (run9/street-out/codex-politics2-review.md): one test
// per finding, numbered as there, and the tests the review said were missing. The camp's side (#11, #17) and the
// save-size sweep live in tests/camp.test.mjs; the Max-meeting gate (#16) also in tests/hacks.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 11; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, resumeStory, switchControl } = await import(S + 'story.js');
const { initHall, hall, talkBox, talkArea, _test: HT } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const st = await import(S + 'street.js');
const cv = await import(S + 'civic.js');
const W = await import(S + 'script/civic.js');
const H = await import(S + 'hacks.js');
const camp = await import(S + 'camp.js');
const deep = await import(S + 'deep.js');
const { keys } = await import(S + 'input.js');
const { MIND } = await import(S + 'mind/senses.js');
const { remember, makeMemory } = await import(S + 'mind/memory.js');
const { finishReport, reactions, mindOf, startReport } = await import(S + 'mind/brain.js');
const { residentMenu } = await import(S + 'persuade.js');
const { Nm } = await import(S + 'names.js');
const { readFileSync } = await import('node:fs');
const { strings } = await import('./helpers/strings.mjs');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4;
const p = G.player, C = () => G.civic;
const put = (e, x, y) => { e.x = x; e.y = y; e.kx = e.ky = 0; e.path = null; };
const idle = a => { a.act = { type: 'idle', t: 99 }; a.path = null; a.meal = 0; a.serve = null; a.give = a.recv = null; };
function reset() {
  cv.initCivic();
  Object.assign(G, { dialog: null, fade: null, help: false, code: false, watch: null, registrar: null, stand: null, beat: null, realm: 'sim', control: 'wren', tallyLine: null, tickLine: null, voice: null, banner: null, scramble: 0, slow: false, stage: 4 });
  G.ushers.length = 0; G.heat.clear(); p.away = false; p.ko = 0; p.auto = false; p.channel = null; p.stun = 0;
  put(p, home.door.x, home.door.y + 6);
  for (const r of G.residents) { r.rel.delete('player'); if (!r.bot) { r.awake = false; r.dazed = false; r.doubt = 0; r.out = false; r.alive = true; if (r.mind) r.mind.mem.eps.length = 0; } }
  G.story.metArgus = true;
}
const seen = (what, x, y, t = MIND.now) => ({ what, who: 'player', x, y, t, sal: 0.9, src: 'saw' });
const tell = (a, ep) => { a.act = { type: 'report', t: 0, about: ep, phase: 'do' }; finishReport(a); idle(a); };
const ordinaryIn = k => G.residents.filter(r => st.ordinary(r) && !r.awake && !r.friend && r.work && cv.areaAt(r.x) === k);
const workersOf = k => G.residents.filter(r => st.ordinary(r) && !r.awake && !r.friend && r.work && cv.areaAt(r.work.door.x) === k);
const tickC = (secs, each) => { for (let i = 0; i < secs * 30; i++) { G.t += 1 / 30; MIND.now += 1 / 30; cv.updateCivic(1 / 30); if (each) each(); } };
const witness = (r, ep) => { mindOf(r).mem.eps.push({ ...ep, sal: 0.9 }); };
function pair(k) {
  const [a] = ordinaryIn(k), at = { x: a.x, y: a.y };
  const b = workersOf(k).find(r => r !== a);
  put(b, a.x + 40, a.y); b.rel.set('player', 20); idle(a); idle(b);
  put(p, a.x - 30, a.y); C().here = k;
  return { a, b, at };
}
const both = (a, b, ep) => { witness(b, ep); tell(a, ep); };
const save = () => { const s = cv.civicSnapshot(); cv.initCivic(); cv.resumeCivic(s); return s; };
// Not free: Iris is being hunted (her heat), so nothing the politics says may reach her.
const hunted = on => { if (on) G.heat.set('player', 60); else G.heat.delete('player'); };

/* ---------- #1 the informer belongs to the case, not to whatever receipt is up now ---------- */

test('#1 Continue keeps the informer who named someone: after the receipt runs out, and after a new informer is paid', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  // Watched runs out (world time) while the neighbour's clock is held (Iris busy talking): the case outlives the slip.
  G.dialog = { pages: ['…'] }; tickC(cv.LONG[cv.WATCHED] + 2); G.dialog = null;
  assert.equal(C().areas[0].phase, cv.CALM); assert.equal(C().areas[0].receipt, null);
  assert.equal(cv.leaveOf(b).how, 'open');
  save();
  assert.equal(cv.leaveOf(b).by, a.id, 'still the one who named them, after Continue');
  idle(a); put(p, a.x - 20, a.y); residentMenu(a);
  assert.ok(G.dialog.options.some(o => o.label === W.TAKE_BACK.label), 'and they can still take it back'); G.dialog = null;
  // A new disturbance pays somebody else; Continue again: the new informer has nothing to take back.
  MIND.now += 10;
  const h = ordinaryIn(0).find(r => r !== a && r !== b); idle(h);
  tell(h, seen('vault', h.x, h.y));
  assert.equal(C().areas[0].receipt.id, h.id);
  save();
  assert.equal(cv.leaveOf(b).by, a.id);
  const hm = h.money;
  assert.equal(cv.takeBack(h), false, 'a later informer never pays for an earlier case'); assert.equal(h.money, hm);
  idle(h); put(p, h.x - 20, h.y); residentMenu(h);
  assert.ok(!G.dialog || !G.dialog.options || !G.dialog.options.some(o => o.label === W.TAKE_BACK.label)); G.dialog = null;
  a.money = Math.max(a.money, 3);
  assert.equal(cv.takeBack(a), true);
  idle(a); idle(b); idle(h);
});

/* ---------- #2 nothing from the politics covers a fight or the story ---------- */

test('#2 Max\'s warning, a street\'s reply and Control\'s own lines wait for Iris to be free; never over a fight; dropped if the case is over', () => {
  reset();
  const calls = [], was = cv.CV.max, said = [], wasSay = cv.CV.say;
  cv.CV.max = t => calls.push(t); cv.CV.say = (a, t) => { said.push(t); return true; };
  try {
    const { a, b, at } = pair(0);
    // A report accepted in the middle of a pursuit, a line of the story already on screen.
    hunted(true); const behind = G.tickLine = { text: 'Behind you!', until: G.t + 5 };
    both(a, b, seen('wallrun', at.x, at.y));
    assert.ok(cv.leaveOf(b), 'named');
    tickC(1);
    assert.equal(calls.length, 0, 'nothing said over the fight'); assert.equal(G.tickLine, behind, 'the line in play is left alone');
    hunted(false); G.tickLine = null; tickC(0.1);
    assert.deepEqual(calls, [W.MAX_RISK(b.name)], 'said once she is free');
    tickC(1); assert.equal(calls.length, 1, 'once');
    // Playing Max: Iris cannot answer, so it waits for her too.
    reset(); calls.length = 0;
    const q = pair(0); G.control = 'tick';
    both(q.a, q.b, seen('wallrun', q.at.x, q.at.y)); tickC(1);
    assert.equal(calls.length, 0, 'not while the player is Max');
    // And a case settled before she was free is never announced.
    cv.signFor(q.b); G.control = 'wren'; tickC(1);
    assert.equal(calls.length, 0, 'the case is over: nothing to say');
    // The street's answer to a curfew waits too.
    reset(); said.length = 0;
    const r = pair(2); cv.nudge(2, 1); cv.nudge(2, 1);
    cv.setPhase(2, cv.WATCHED); C().areas[2].pending = true; tickC(0.1);
    assert.equal(C().areas[2].phase, cv.WARN);
    hunted(true); tickC(10);
    assert.ok(!said.some(t => W.REPLY.kind.includes(t)), 'no reply over the fight');
    hunted(false); tickC(2);
    assert.ok(said.some(t => W.REPLY.kind.includes(t)), 'and then it comes');
    // Control's word after Iris acts (here, after an informer takes it back) waits for her as well.
    reset();
    const s = pair(0); both(s.a, s.b, seen('wallrun', s.at.x, s.at.y));
    idle(s.a); put(p, s.a.x - 20, s.a.y); residentMenu(s.a);
    G.dialog.options.find(o => o.label === W.TAKE_BACK.label).fn();
    const end = G.dialog.onEnd; G.dialog = null; end();
    hunted(true); tickC(2);
    assert.ok(!G.tallyLine || G.tallyLine.text !== W.TOOK_BACK_CONTROL, 'not over a fight');
    hunted(false); tickC(4);
    assert.equal(G.tallyLine.text, W.TOOK_BACK_CONTROL);
    for (const x of [a, b, q.a, q.b, r.a, r.b, s.a, s.b]) idle(x);
  } finally { cv.CV.max = was; cv.CV.say = wasSay; hunted(false); }
});

/* ---------- #3 an old, settled record never hides a new case ---------- */

test('#3 overlapping cases: an open case always wins the lookup; someone with any record is not named again; a hold checks its own case', () => {
  reset();
  const { a, b, at } = pair(0);
  // An old, signed record for b in another part of town, and an open one here.
  C().areas[2].leave = { id: b.id, name: b.name, how: 'signed', left: 0, by: null, warned: true, rewarded: true };
  C().areas[0].leave = { id: b.id, name: b.name, how: 'open', left: cv.RISK, by: a.id, warned: true, rewarded: false };
  assert.equal(cv.leaveOf(b).how, 'open'); assert.ok(cv.offWork(b));
  assert.match(cv.civicTag(b), /named on the notice/);
  idle(b); put(p, b.x - 20, b.y); residentMenu(b);
  assert.equal(G.dialog.pages[0], W.RISK_HELLO, 'the protect choice is there'); G.dialog = null;
  // Someone who already has a record somewhere is not picked for a new one.
  reset(); const q = pair(0);
  C().areas[2].leave = { id: q.b.id, name: q.b.name, how: 'signed', left: 0, by: null };
  both(q.a, q.b, seen('climb', q.at.x, q.at.y));
  assert.equal(C().areas[0].leave, null);
  // The hold beside them checks its own case on completion: Max changed the notice meanwhile, so nothing more happens.
  reset(); const s = pair(0); both(s.a, s.b, seen('wallrun', s.at.x, s.at.y));
  idle(s.b); put(p, s.b.x - 20, s.b.y); residentMenu(s.b);
  G.dialog.options.find(o => o.label === W.SIGN.label).fn();
  const ch = p.channel;
  cv.correctNotice(0);
  p.channel = null; ch.done();
  assert.ok(!C().stood.has(s.b.id), 'Iris is not remembered for what Max did');
  assert.equal(cv.moodOf(0), 1, 'and the street took heart once');
  for (const x of [a, b, q.a, q.b, s.a, s.b]) idle(x);
});

/* ---------- #4 mood only leans on ordinary eyewitness reports ---------- */

test('#4 the hunted sighting, fights, gossip and the story\'s people keep their timing and score; the lean is the design\'s +4 to -8', () => {
  reset();
  cv.nudge(0, -1); cv.nudge(0, -1); cv.nudge(2, 1); cv.nudge(2, 1);
  const g = ordinaryIn(0)[0], s = ordinaryIn(2)[0];
  assert.deepEqual(cv.LEAN, [4, 2, 0, -4, -8]);
  startReport(g, { what: 'seen', who: 'player', x: g.x, y: g.y, t: MIND.now, sal: 0.4 });
  assert.equal(g.act.t, 1.2, 'a sighting while hunted: unchanged');
  startReport(g, seen('wallrun', g.x, g.y), true);
  assert.equal(g.act.t, cv.reportTime(g)); assert.ok(g.act.t < 1.2, 'an ordinary eyewitness in a grateful street: quicker');
  const six = G.residents.find(r => r.authored); put(six, g.x, g.y);
  assert.equal(cv.reportTime(six), 1.2, 'never the six');
  // A fight: the score is the same in either street.
  const fight = { kind: 'fight', who: p, odd: false, fear: 0.7, seq: 91, sal: 0.9 };
  const score = (a, ev) => (reactions({ ...a, mind: a.mind || { h: 0.5 } }, { ...ev, x: a.x, y: a.y }, true).find(o => o[0] === 'report') || [0, null])[1];
  const twin = { ...s, x: g.x, y: g.y };
  assert.equal(score(s, fight), score(twin, fight), 'a fight is reported as it always was');
  // An odd thing, stubborn street: the report is still a real option (it still beats a plain look).
  const odd = { kind: 'climb', who: p, odd: true, fear: 0.1, seq: 92, sal: 0.9 };
  assert.ok(score(s, odd) >= 30 + 34 - 8, 'the stubborn street still can tell: ' + score(s, odd));
  idle(g); idle(s); idle(six);
});

/* ---------- #5 one reward per episode; Max's correction keeps the receipt ---------- */

test('#5 signing then Max correcting the same notice moves the street once; a corrected Watched notice keeps its receipt', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  assert.ok(cv.signFor(b)); assert.equal(cv.moodOf(0), 1);
  assert.equal(cv.noticeRefusal(0), null, 'Max can still change it');
  assert.ok(cv.correctNotice(0));
  assert.equal(cv.moodOf(0), 1, 'not twice for one disturbance');
  assert.equal(C().areas[0].phase, cv.REOPEN);
  assert.equal(C().areas[0].receipt?.id, a.id, 'the report and its payment stay');
  assert.ok(cv.noticeOf(0).receipt, 'on the notice');
  // Taking it back then Max: the same.
  reset(); const q = pair(0); both(q.a, q.b, seen('wallrun', q.at.x, q.at.y));
  assert.ok(cv.takeBack(q.a)); cv.correctNotice(0);
  assert.equal(cv.moodOf(0), 1);
  for (const x of [a, b, q.a, q.b]) idle(x);
});

/* ---------- #6 a new disturbance is a new episode, for Max too ---------- */

test('#6 trouble while reopening after a correction is a new notice Max can change; an open case on a calm street can be cleared; an upload follows its episode', () => {
  reset();
  cv.setPhase(0, cv.QUIET); cv.correctNotice(0);
  assert.equal(cv.noticeRefusal(0), W.FIX_NO.fixed);
  const [a] = ordinaryIn(0); idle(a);
  MIND.now += 10; tell(a, seen('vault', a.x, a.y));
  assert.equal(C().areas[0].pending, true, 'a new disturbance while reopening');
  assert.equal(C().areas[0].fixed, false); assert.equal(cv.noticeRefusal(0), null, 'Max can change the new one');
  // A neighbour still named after Watched has run out: the street is Calm, the case is not.
  reset(); const q = pair(0); both(q.a, q.b, seen('wallrun', q.at.x, q.at.y));
  cv.setPhase(0, cv.CALM);
  assert.equal(cv.leaveOf(q.b).how, 'open');
  assert.equal(cv.noticeRefusal(0), null);
  assert.ok(cv.correctNotice(0)); assert.ok(!cv.offWork(q.b), 'cleared');
  // An upload aimed at one episode bounces if another has started under it.
  reset(); H.initHacks(); G.op.unlocked = true; G.op.down = 0; deep.deep.shut = 0; G.op.slack = 100;
  const r = pair(0); both(r.a, r.b, seen('wallrun', r.at.x, r.at.y)); cv.setPhase(0, cv.CALM);
  const n = C().notices.find(x => x.area === 0); put(p, n.rx, n.ry + 30);
  assert.equal(H.fire('notice', n), null);
  MIND.now += 10; const [c] = ordinaryIn(0).filter(x => x !== r.a && x !== r.b); idle(c);
  tell(c, seen('leap', c.x, c.y));
  assert.equal(C().areas[0].phase, cv.WATCHED);
  H.updateHacks(H.HACKS.notice.up + 0.05);
  assert.equal(C().areas[0].fixed, false, 'bounced: a different notice now');
  assert.equal(G.op.slack, 100 - H.HACKS.notice.cost / 2);
  for (const x of [a, q.a, q.b, r.a, r.b, c]) idle(x);
});

/* ---------- #7 off work means off work ---------- */

test('#7 excused from work: no shift on arrival, the task in hand is the last, and a Continue takes them off shift', () => {
  reset();
  const a = workersOf(0).find(r => r.work.site); idle(a);
  C().lost.add(a.id);
  // On the way in when it happened: arrives, is paid nothing.
  ag.begin(a, 'work');
  assert.notEqual(a.act.type, 'work', 'no new shift');
  C().lost.delete(a.id); idle(a); ag.begin(a, 'work');
  assert.equal(a.act.phase, 'travel'); const sp = a.act.spot, m = a.money;
  C().lost.add(a.id);
  put(a, sp.x, sp.y); a.path = [];
  for (let i = 0; i < 30 * 6; i++) { G.t += 1 / 30; ag.updateResident(a, 1 / 30); }
  assert.equal(a.money, m, 'nothing paid on arrival');
  // Already at work: the task in hand is paid, and that is the last.
  C().lost.delete(a.id); idle(a);
  for (const x of a.work.site.spots) x.who = null;
  const s0 = a.work.site.spots[0]; put(a, s0.x, s0.y); s0.who = a;
  a.act = { type: 'work', phase: 'do', t: 0.5, dur: 7, age: 0, rp: 0, other: null, site: a.work.site, spot: s0 }; a.tasks = 0; a.needs.food = 10; a.needs.tired = 10;
  const m2 = a.money; C().lost.add(a.id);
  for (let i = 0; i < 30 * 20; i++) { G.t += 1 / 30; ag.updateResident(a, 1 / 30); }
  assert.equal(a.money, m2 + 6, 'one task, the one in hand');
  assert.ok(!(a.act.type === 'work' && a.act.phase === 'do'));
  // Continue: the opening street put them at their place; the politics take them off it.
  a.act = { type: 'work', phase: 'do', t: 3, dur: 7, age: 0, rp: 0, other: null, site: a.work.site, spot: s0 }; s0.who = a;
  save();
  assert.notEqual(a.act.type, 'work'); assert.notEqual(s0.who, a, 'their place is let go');
  idle(a);
});

/* ---------- #8 only witnesses; what was heard never moves what was seen ---------- */

test('#8 a seen moment keeps its place when something is heard nearby; Control names only a witness who works there', () => {
  const m = makeMemory();
  remember(m, { what: 'shot', who: 'player', x: 100, y: 100, t: 10, sal: 0.9, src: 'saw', seq: 5 }, 10);
  remember(m, { what: 'shot', who: 'player', x: 150, y: 120, t: 12, sal: 0.9, src: 'heard', seq: 6 }, 12);
  assert.equal(m.eps.length, 1);
  assert.deepEqual([m.eps[0].x, m.eps[0].y, m.eps[0].t, m.eps[0].src, m.eps[0].seq], [100, 100, 10, 'saw', 5]);
  // A witness of the same incident who works in another part of town is not named for this one.
  reset();
  const { a, at } = pair(0);
  const other = workersOf(2)[0]; put(other, at.x + 30, at.y); idle(other);
  const ep = seen('wallrun', at.x, at.y); witness(other, ep); tell(a, ep);
  assert.equal(C().areas[0].leave, null);
  idle(a); idle(other);
});

/* ---------- #9 three coins back, or no take-back ---------- */

test('#9 an informer who spent the coins cannot take it back (and keeps nothing they did not have); signing still works; a returned slip is not "paid"', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  a.money = 1;
  idle(a); put(p, a.x - 20, a.y); residentMenu(a);
  assert.ok(!G.dialog.options.some(o => o.label === W.TAKE_BACK.label), 'no take-back offered');
  assert.ok(G.dialog.pages.includes(W.SPENT)); G.dialog = null;
  assert.equal(cv.takeBack(a), false); assert.equal(a.money, 1); assert.equal(cv.leaveOf(b).how, 'open');
  assert.ok(cv.signFor(b), 'Iris can still put her own name down');
  reset(); const q = pair(0); both(q.a, q.b, seen('wallrun', q.at.x, q.at.y));
  assert.match(cv.civicTag(q.a), new RegExp(W.PAID_TAG(false).slice(0, 8)));
  assert.ok(cv.takeBack(q.a));
  assert.ok(!cv.civicTag(q.a).includes(W.PAID_TAG(false)), 'no longer marked paid');
  for (const x of [a, b, q.a, q.b]) idle(x);
});

/* ---------- #10 the lamp: heard, in a quiet moment, once, kept ---------- */

test('#10 a lamp memory waits for a quiet moment at the lamp, counts only once heard through, survives Continue, and says what Iris did', () => {
  reset();
  const [s] = workersOf(0); G.camp = camp.freshCamp(3);
  camp.addMember(s, { quiet: true }); C().stood.add(s.id);
  G.camp.t = camp.DAY * 0.66; G.realm = 'real'; G.control = 'wren';
  hall.me.x = hall.camp.x + 40; hall.me.y = hall.camp.y; hall.seen = 0; hall.daze = 0;
  const t = hall.talk;
  // On Max's street feed: never.
  G.watch = { on: true };
  const fromFeed = camp.talk(G.camp);
  assert.ok(!fromFeed || !fromFeed.about, 'not on the street feed');
  G.watch = null;
  // Across the Hall from the lamp: not yet.
  hall.me.x = hall.camp.x + 900; assert.ok(!(camp.talk(G.camp) || {}).about);
  hall.me.x = hall.camp.x + 40;
  // Through the Hall's own chatter: picked, played, broken off by the feed opening (not counted), then heard through.
  t.lines.length = 0; t.i = 0; t.t = 0; t.about = null;
  for (let i = 0; i < 40 && !t.about; i++) HT.chatter(0.5);
  assert.equal(t.about, s.id, 'picked');
  assert.ok(t.lines[0].includes('got my name off that notice'), 'the same words whichever way Iris did it');
  G.watch = { on: true }; HT.chatter(0.1); G.watch = null;
  assert.equal(t.about, null); assert.ok(!C().heard.has(s.id), 'broken off: not counted');
  for (let i = 0; i < 80 && !C().heard.has(s.id); i++) HT.chatter(0.5);
  assert.ok(C().heard.has(s.id), 'heard through');
  // A fresh session: Continue keeps it said.
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  cv.initCivic(); G.realm = 'sim'; resumeStory(snap); G.stage = 4;
  assert.ok(C().heard.has(s.id)); assert.ok(!cv.lampDue(s.id));
  G.realm = 'sim'; G.camp = null; s.out = false; s.alive = true; G.freed.length = 0;
});

/* ---------- #12 holdouts stay out through the reopening ---------- */

test('#12 people staying out through a curfew are not sent home when the street reopens', () => {
  reset();
  cv.nudge(2, 1); cv.nudge(2, 1);
  cv.setPhase(2, cv.QUIET);
  const out = G.residents.filter(r => st.ordinary(r) && !r.friend && cv.areaAt(r.x) === 2 && cv.lingering(r));
  assert.ok(out.length > 0);
  cv.setPhase(2, cv.REOPEN); MIND.now += 1;
  assert.ok(out.every(r => cv.lingering(r) && !cv.sendHome(r)), 'still out, still not sent');
});

/* ---------- #13 one incident, charged once; only what someone saw ---------- */

test('#13 a blow then a death in one moment costs the death; nobody watching, nothing happens to the mood', () => {
  reset();
  cv.nudge(2, 1); cv.nudge(2, 1);
  const [t] = ordinaryIn(2);
  const o = ordinaryIn(2).find(r => r !== t) || G.residents.find(r => st.ordinary(r) && r !== t); put(o, t.x + 30, t.y); idle(o);
  cv.civicHarm(t, p, 1); cv.civicHarm(t, p, 2);
  assert.equal(cv.moodOf(2), 0, '+2, a blow and a death in the same moment: 0, not -1');
  // Nobody about: nothing (and no walk out either).
  reset();
  for (const r of G.residents) if (r !== t && Math.hypot(r.x - t.x, r.y - t.y) < 400) put(r, r.x, r.y + 3000);
  cv.civicHarm(t, p, 2);
  assert.equal(cv.moodOf(2), 0, 'unseen');
  const freed = G.freed.length; ag.extract(t);
  assert.equal(cv.moodOf(cv.areaAt(t.home.door.x)), 0, 'an unseen walk out changes nothing');
  G.freed.length = freed; t.out = false; t.alive = true;
  reset();
});

/* ---------- #14 an owed curfew's wait survives Continue ---------- */

test('#14 a curfew owed for 119 seconds lapses a moment after Continue, not two minutes later', () => {
  reset();
  cv.setPhase(1, cv.WATCHED); C().areas[1].pending = true; C().areas[1].owedT = MIND.now;
  hunted(true); tickC(119);
  assert.equal(C().areas[1].phase, cv.WATCHED);
  save();
  tickC(3);
  assert.equal(C().areas[1].phase, cv.CALM, 'lapsed');
  hunted(false);
  // Older words (half 1, the first half 2) still read, with the wait counted from Continue.
  cv.initCivic(); cv.resumeCivic('aBAAAAAAAAAAAAAAAAA');
  assert.equal(C().areas[0].phase, cv.WATCHED);
});

/* ---------- #15 a damaged save cannot make anyone an informer ---------- */

test('#15 a save naming Adrian or one of the six as an informer, a named neighbour or in the Hall\'s lists is not believed', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  const s = cv.civicSnapshot(), B = cv._test.B64, sol = G.residents.find(r => r.kin), six = G.residents.find(r => r.authored);
  const slot = r => B[+r.id.slice(1)];
  const at0 = 1, bad = s.slice(0, at0 + 3) + slot(sol) + s.slice(at0 + 4);
  cv.initCivic(); cv.resumeCivic(bad);
  assert.equal(C().areas[0].receipt, null, 'Adrian is never an informer');
  const bad2 = s.slice(0, at0 + 8) + slot(sol) + s.slice(at0 + 9);
  cv.initCivic(); cv.resumeCivic(bad2);
  assert.equal(cv.leaveOf(b).by, null, 'nor behind a case');
  idle(sol); sol.money = 4; put(p, sol.x - 20, sol.y);
  assert.equal(cv.takeBack(sol), false); assert.equal(sol.money, 4);
  const bad3 = s.slice(0, at0 + 6) + slot(six) + s.slice(at0 + 7);
  cv.initCivic(); cv.resumeCivic(bad3);
  assert.equal(C().areas[0].leave, null, 'nor named on a notice');
  // The Hall's lists: every bit set; only ordinary people come back.
  const tail = 1 + 33 + 6, full = s.slice(0, tail) + '_'.repeat(25);
  cv.initCivic(); cv.resumeCivic(full);
  for (const S of [C().stood, C().told, C().carried, C().lost, C().heard]) assert.ok(![...S].some(id => { const r = G.byId.get(id); return r.kin || r.authored; }));
  idle(a); idle(b); idle(sol);
});

/* ---------- #16 Max's notice hack after the meeting ---------- */

test('#16 CHANGE NOTICE is not on the feed before Iris has met Max, including after Continue', () => {
  reset(); G.op.unlocked = true; G.story.metArgus = false; H.initHacks();
  cv.setPhase(0, cv.QUIET);
  const n = C().notices.find(x => x.area === 0); put(p, n.rx, n.ry + 30);
  assert.ok(!H.targetsInReach().includes(n));
  assert.match(H.refusal('notice', n), /not yet/);
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  resumeStory(snap); G.stage = 4; G.realm = 'sim';
  assert.equal(H.unlocked('notice'), false, 'still locked after Continue');
  G.story.metArgus = true;
  assert.equal(H.unlocked('notice'), true);
});

/* ---------- #18 the words and the lamp box ---------- */

test('#18 no hard-coded name for Iris in the new words; her thought is to herself; the lamp line wraps and stays clear of the HUD', () => {
  const src = readFileSync(new URL('../src/script/civic.js', import.meta.url), 'utf8');
  const said = strings(src).map(x => x.text).filter(t => /\bIris\b/.test(t));
  assert.deepEqual(said, [], 'use Nm.iris');
  assert.equal(W.SIGNED_THINK, "It didn't ask who you were. It already knew.");
  for (const f of ['../src/weft_book.js', '../src/weft_host.js']) assert.ok(!/street Iris is in/.test(readFileSync(new URL(f, import.meta.url), 'utf8')), f);
  // A box drawn by the lamp: on any screen, inside the middle band (clear of the corner panels and the touch buttons),
  // wrapped to fit.
  const rects = [], texts = [];
  const ctx = { font: '12px x', textAlign: '', textBaseline: '', fillStyle: '', measureText: t => ({ width: t.length * 7.2 }), beginPath() {}, fill() {},
    roundRect(x, y, w, h) { rects.push({ x, y, w, h }); }, fillText(t, x, y) { texts.push({ t, x, y }); } };
  const line = `Odette: ${W.HALL.stood[0][1]}`;
  for (const [w, h] of [[1280, 720], [844, 390], [667, 375]]) for (const [ax, ay] of [[60, 120], [w - 40, h - 40], [w / 2, h / 2]]) {
    rects.length = 0; texts.length = 0;
    talkBox(ctx, line, ax, ay, w, h, 12);
    const r = rects[0], A = talkArea(w, h);
    // Phones: right of the vitals column (250 px), left of the touch buttons (the last 170 px), under the objective.
    if (w < 900) assert.ok(A.l >= 250 && A.r <= w - 160 && A.t >= 80, 'the phone area itself is clear');
    else assert.ok(A.l >= 270 && A.r <= w - 270, 'the desktop area itself is clear of the corner panels');
    assert.ok(r.x >= A.l - 0.5 && r.x + r.w <= A.r + 0.5, `${w}x${h} at ${ax},${ay}: x ${r.x.toFixed(0)}..${(r.x + r.w).toFixed(0)}`);
    assert.ok(r.y >= A.t - 0.5 && r.y + r.h <= A.b + 0.5, `${w}x${h}: y ${r.y.toFixed(0)}..${(r.y + r.h).toFixed(0)}`);
    assert.equal(texts.map(x => x.t).join(' '), line, 'every word, in order');
    if (w < 900) assert.ok(texts.length >= 2, 'wrapped on a phone');
  }
});

/* ---------- missing: the hold beside a named neighbour, broken off the real ways ---------- */

test('missing: the 2.5-second hold breaks off on a step, a blow, or switching to Max; nothing is lost and Iris can move and try again', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  const start = () => { idle(b); put(p, b.x - 20, b.y); residentMenu(b); G.dialog.options.find(o => o.label === W.SIGN.label).fn(); assert.ok(p.channel); };
  // A step.
  start(); keys.add('KeyW'); updatePlayer(1 / 30); keys.delete('KeyW');
  assert.equal(p.channel, null); assert.equal(cv.leaveOf(b).how, 'open');
  const x0 = p.x; keys.add('KeyD'); for (let i = 0; i < 10; i++) updatePlayer(1 / 30); keys.delete('KeyD');
  assert.ok(Math.hypot(p.x - x0, 0) > 1 || p.y !== b.y, 'and she can move');
  // A blow.
  start(); p.stun = 0.4; updatePlayer(1 / 30); p.stun = 0;
  assert.equal(p.channel, null); assert.equal(cv.leaveOf(b).how, 'open');
  // Switching to Max.
  start(); G.op.unlocked = true; G.op.down = 0; switchControl();
  assert.equal(p.channel, null); assert.equal(cv.leaveOf(b).how, 'open');
  if (G.control === 'tick') switchControl();
  G.control = 'wren'; p.away = false;
  // The case runs out under her hand: the hold ends with nothing (never a late signature).
  start(); const ch = p.channel; C().areas[0].leave.how = 'lost';
  p.channel = null; ch.done();
  assert.ok(!C().stood.has(b.id));
  // And the whole thing, held through: signed.
  reset(); const q = pair(0); both(q.a, q.b, seen('wallrun', q.at.x, q.at.y));
  idle(q.b); put(p, q.b.x - 20, q.b.y); residentMenu(q.b); G.dialog.options.find(o => o.label === W.SIGN.label).fn();
  for (let i = 0; i < 30 * 3 && p.channel; i++) updatePlayer(1 / 30);
  assert.equal(cv.leaveOf(q.b).how, 'signed');
  for (const x of [a, b, q.a, q.b]) idle(x);
});

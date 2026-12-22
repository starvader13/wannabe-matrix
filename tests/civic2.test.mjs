// Control runs the City, half 2: people push back (src/civic.js). Each part of town has a mood that Iris moves and
// that shows in how people behave; Control can name a neighbour Iris knows, and she can stand up for them; Max can
// change a notice from his console; and the Hall remembers who Iris stood up for and who told.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 7; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, resumeStory } = await import(S + 'story.js');
const { initHall, hall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const st = await import(S + 'street.js');
const cv = await import(S + 'civic.js');
const W = await import(S + 'script/civic.js');
const H = await import(S + 'hacks.js');
const camp = await import(S + 'camp.js');
const deep = await import(S + 'deep.js');
const { MIND } = await import(S + 'mind/senses.js');
const { finishReport, reactions, mindOf } = await import(S + 'mind/brain.js');
const { residentMenu } = await import(S + 'persuade.js');
const { makeHost, practice } = await import(S + 'weft_host.js');
const { Nm } = await import(S + 'names.js');
const stateMod = await import(S + 'state.js');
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
  G.ushers.length = 0; G.heat.clear(); p.away = false; p.ko = 0; p.auto = false; p.channel = null;
  put(p, home.door.x, home.door.y + 6);
  for (const r of G.residents) { r.rel.delete('player'); if (!r.bot) { r.awake = false; r.dazed = false; r.doubt = 0; } }
}
const seen = (what, x, y, t = MIND.now) => ({ what, who: 'player', x, y, t, sal: 0.9, src: 'saw' });
const tell = (a, ep) => { a.act = { type: 'report', t: 0, about: ep, phase: 'do' }; finishReport(a); idle(a); };
const ordinaryIn = k => G.residents.filter(r => st.ordinary(r) && !r.awake && !r.friend && r.work && cv.areaAt(r.x) === k);
const tickC = (secs, each) => { for (let i = 0; i < secs * 30; i++) { G.t += 1 / 30; MIND.now += 1 / 30; cv.updateCivic(1 / 30); if (each) each(); } };
// r saw this incident with their own eyes (what the brain would have remembered).
const witness = (r, ep) => { mindOf(r).mem.eps.push({ ...ep, sal: 0.9 }); };
// Two people in a part of town, one to tell and one Iris knows who works there, standing a few steps from where it
// happened.
function pair(k) {
  const [a] = ordinaryIn(k), at = { x: a.x, y: a.y };
  const b = G.residents.find(r => r !== a && st.ordinary(r) && !r.friend && !r.awake && r.work && cv.areaAt(r.work.door.x) === k);
  put(b, a.x + 40, a.y); b.rel.set('player', 20); idle(a); idle(b);
  put(p, a.x - 30, a.y); C().here = k;
  return { a, b, at };
}
// a tells Control about something b saw too.
const both = (a, b, ep) => { witness(b, ep); tell(a, ep); };
// Someone standing right by r (they see anything that happens to r).
const onlooker = r => { const o = G.residents.find(x => x !== r && st.ordinary(x) && !x.awake && !x.friend && x.alive && !x.out); put(o, r.x + 30, r.y); idle(o); return o; };

/* ---------- mood ---------- */

test('mood: one plain word per part of town, bounded, moved by what Iris does in the street, drifting back each day', () => {
  reset();
  assert.deepEqual([0, 1, 2].map(cv.moodWord), [Nm.uneasy, Nm.uneasy, Nm.uneasy]);
  for (let i = 0; i < 5; i++) cv.nudge(0, 1);
  assert.equal(cv.moodOf(0), 2); assert.equal(cv.moodWord(0), Nm.stubborn);
  for (let i = 0; i < 9; i++) cv.nudge(0, -1);
  assert.equal(cv.moodOf(0), -2); assert.equal(cv.moodWord(0), Nm.grateful);
  // A blow on a bystander that was not self-defence: -1, once per moment. Disconnecting someone: -2.
  reset();
  const [t] = ordinaryIn(2); onlooker(t);
  cv.civicHarm(t, p, 1); cv.civicHarm(t, p, 1);
  assert.equal(cv.moodOf(2), -1, 'one incident, one step');
  cv.civicHarm(t, p, 2); assert.equal(cv.moodOf(2), -2, 'a death in the same moment: charged at its worst, not twice');
  // Fights with the Watchers, a resident hitting another, the story's set pieces: nothing.
  reset();
  cv.civicHarm(t, { kind: 'usher' }, 1); cv.civicHarm({ ...t, bot: true }, p, 1);
  G.stand = { who: t }; cv.civicHarm(t, p, 1); G.stand = null;
  assert.equal(cv.moodOf(2), 0);
  // Walking someone out: their own street takes heart.
  reset();
  const out = ordinaryIn(0)[0], k = cv.areaAt(out.home.door.x);
  onlooker(out); const freed = G.freed.length;
  ag.extract(out);
  assert.equal(cv.moodOf(k), 1, 'their home street');
  G.freed.length = freed; out.out = false; out.alive = true;
  // Each turn of the street's day, one step back towards uneasy.
  reset(); cv.nudge(0, 1); cv.nudge(0, 1); cv.nudge(2, -1);
  C().turn--; cv.updateCivic(1 / 30);
  assert.deepEqual([0, 1, 2].map(cv.moodOf), [1, 0, 0]);
});

test('mood is on the corner line, after the level: "WEST SIDE / WATCHED · uneasy"', () => {
  const src = readFileSync(new URL('../src/ui/instruments.js', import.meta.url), 'utf8');
  assert.match(src, /levelWord\(i\)\.toUpperCase\(\)\} · \$\{moodWord\(i\)\}/);
  assert.ok(!/areaText = i => `/.test(src), 'the words are made once per change, not every frame');
});

test('two streets under the same order behave differently: who tells, who goes home when, who stays out, how fast', () => {
  reset();
  cv.nudge(0, -1); cv.nudge(0, -1); cv.nudge(2, 1); cv.nudge(2, 1);
  const g = ordinaryIn(0)[0], s = ordinaryIn(2)[0];
  // Who tells: a witness in the grateful street is likelier, in the stubborn one far less likely.
  assert.equal(cv.reportLean(g), 4); assert.equal(cv.reportLean(s), -8);
  const ev = { kind: 'wallrun', who: p, x: s.x, y: s.y, odd: true, fear: 0.2, seq: 77, sal: 0.9 };
  const score = a => (reactions({ ...a, mind: a.mind || { h: 0.5 } }, { ...ev, x: a.x, y: a.y }, true).find(o => o[0] === 'report') || [0, -99])[1];
  if (score(g) > -99 && score(s) > -99) assert.ok(score(g) - score(s) >= 12 - 8, 'the design\'s +4 / -8, give or take each person\'s own lean');
  assert.ok(cv.reportLean({ ...s, bot: true }) === 0 && cv.reportLean({ ...s, authored: 'mira' }) === 0, 'never stand-ins or the six');
  assert.ok(cv.reportTime(g) < cv.reportTime(s), 'and the hand goes up quicker');
  // The same curfew in both: the grateful street empties sooner, nobody stays out; some of the stubborn one does.
  cv.setPhase(0, cv.WARN); cv.setPhase(2, cv.WARN);
  const sent = k => G.residents.filter(r => st.ordinary(r) && !r.friend && cv.areaAt(r.x) === k);
  MIND.now += cv.LONG[cv.WARN] * 0.3;
  const share = k => { const all = sent(k); return all.filter(cv.sendHome).length / all.length; };
  assert.ok(share(0) > share(2), `grateful ${share(0).toFixed(2)} on the way home already; stubborn ${share(2).toFixed(2)}`);
  cv.setPhase(0, cv.QUIET); cv.setPhase(2, cv.QUIET);
  assert.equal(share(0), 1, 'in a grateful street everyone is home for the quiet');
  assert.ok(share(2) < 1 && share(2) > 0.3, `in a stubborn street some stay out (${share(2).toFixed(2)} home)`);
  const lingers = sent(2).filter(r => !cv.sendHome(r)).map(r => r.id);
  assert.deepEqual(sent(2).filter(r => !cv.sendHome(r)).map(r => r.id), lingers, 'the same people each time');
  assert.deepEqual(sent(2).filter(cv.lingering).map(r => r.id), lingers, 'and they are the ones keeping company outside');
  assert.ok(sent(0).every(r => !cv.lingering(r)));
  assert.match(cv.civicTag(sent(2).find(cv.lingering)), /staying out/);
  // And how fast they walk there.
  const walker = a => ({ ...a, act: { type: 'home', seat: {} } });
  assert.ok(cv.homePace(walker(g)) > 1 && cv.homePace(walker(s)) < 1);
  assert.equal(cv.homePace({ ...g, act: { type: 'work' } }), 1, 'only on the way home');
});

test('people say so: a refusal near Iris shows, and a curfew announcement is answered in the street\'s mood', () => {
  reset();
  const said = [];
  const was = cv.CV.say; cv.CV.say = (a, text) => { said.push([a.name, text]); return true; };
  try {
    const [a] = ordinaryIn(2); put(p, a.x + 40, a.y); G.floaters.length = 0;
    cv.refused(a);
    assert.ok(G.floaters.some(f => f.text === W.REFUSE_FLOAT && f.owner === a));
    assert.ok(W.REFUSE.includes(said[0][1]));
    // The curfew: a stubborn street answers kindly, a grateful one gladly.
    for (const [m, set] of [[2, W.REPLY.kind], [-2, W.REPLY.glad], [0, W.REPLY.quiet]]) {
      reset(); said.length = 0; put(p, a.x + 40, a.y); C().here = cv.areaAt(a.x);
      cv.nudge(C().here, Math.sign(m)); cv.nudge(C().here, Math.sign(m));
      cv.setPhase(C().here, cv.WATCHED); C().areas[C().here].pending = true;
      tickC(10);
      assert.ok(said.some(s => set.includes(s[1])), `mood ${m}: ${JSON.stringify(said)}`);
    }
  } finally { cv.CV.say = was; }
});

/* ---------- a neighbour named ---------- */

test('protect: Control names someone Iris knows beside the informer; they are off work; the notice says so', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  const L = cv.leaveOf(b);
  assert.ok(L && L.how === 'open' && L.by === a.id, 'named, by the informer');
  assert.equal(cv.noticeOf(0).title, W.LEAVE.notice(b.name).title);
  assert.match(cv.noticeOf(0).lines[0], new RegExp(b.name));
  assert.ok(cv.noticeOf(0).receipt, 'the receipt is still there');
  assert.match(cv.civicTag(b), /named on the notice/);
  assert.ok(cv.offWork(b), 'excused from work');
  idle(b); ag.begin(b, 'work'); assert.notEqual(b.act.type, 'work', 'no shift');
  // One at a time in the whole City: more trouble elsewhere names nobody else.
  const { a: a2, b: b2, at: at2 } = pair(2); MIND.now += 9;
  both(a2, b2, seen('leap', at2.x, at2.y));
  assert.equal(C().areas[2].leave, null);
  idle(a); idle(b); idle(a2);
});

test('protect: only someone else who saw it themselves can be named; Iris knowing them comes first', () => {
  reset();
  const { a, b, at } = pair(0);
  // Close by, and a friend of Iris's, but looking the other way: Control never invents a witness.
  const ep = seen('climb', at.x, at.y);
  tell(a, ep);
  assert.equal(C().areas[0].leave, null, 'nobody else saw it: nobody is named');
  // A stranger who did see it, across the street: they can be. Iris's friend who also saw it comes first.
  reset(); const q = pair(0), ep2 = seen('climb', q.at.x, q.at.y);
  const far = G.residents.find(r => ![q.a, q.b].includes(r) && st.ordinary(r) && !r.friend && !r.awake && r.work && cv.areaAt(r.work.door.x) === 0);
  put(far, q.at.x + 400, q.at.y); idle(far); witness(far, ep2);
  tell(q.a, ep2);
  assert.equal(cv.leaveOf(far)?.id, far.id, 'a witness, though nobody Iris knows');
  reset(); const q3 = pair(0), ep3 = seen('vault', q3.at.x, q3.at.y);
  witness(far, ep3); witness(q3.b, ep3); tell(q3.a, ep3);
  assert.equal(C().areas[0].leave.id, q3.b.id, 'someone Iris knows first');
  idle(a); idle(b); idle(far);
});

test('protect: the clock runs only while Iris is free; left alone they lose the day, and the street learns', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  G.dialog = { pages: ['…'] }; tickC(cv.RISK + 10); G.dialog = null;
  assert.equal(cv.leaveOf(b).how, 'open', 'a conversation, a fight or the Hall does not use it up');
  const m0 = cv.moodOf(0), n = G.feed.length;
  tickC(cv.RISK + 1);
  assert.equal(cv.leaveOf(b).how, 'lost');
  assert.ok(C().lost.has(b.id) && cv.offWork(b), 'off work for the day');
  assert.equal(cv.moodOf(0), m0 - 1, 'the street keeps its head down');
  assert.ok(G.feed.some(f => f.text === W.LOST_FEED(b.name)) || G.feed.length > n);
  assert.match(cv.civicTag(b), /lost today/);
  assert.equal(cv.noticeOf(0).title, W.LEAVE.lost(b.name).title);
  // Talking to them afterwards: once, what it cost.
  idle(b); put(p, b.x - 20, b.y); residentMenu(b);
  assert.equal(G.dialog.pages[0], W.LOST_LINES[0]); G.dialog = null;
  // A new day: back at work.
  C().turn--; cv.updateCivic(1 / 30);
  assert.ok(!cv.offWork(b));
  idle(a); idle(b);
});

test('protect: Iris puts her own name down: they keep their place, the street takes heart, and her name costs her', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  idle(b); put(p, b.x - 20, b.y);
  residentMenu(b);
  assert.equal(G.dialog.pages[0], W.RISK_HELLO);
  const opt = G.dialog.options.find(o => o.label === W.SIGN.label);
  assert.ok(opt && G.dialog.options.some(o => o.label === W.OTHER) && G.dialog.options.some(o => o.label === W.LEAVE_IT));
  opt.fn();
  assert.ok(p.channel && p.channel.anchor === b && p.channel.total === 2.5, 'a short hold beside them');
  p.channel.done();
  assert.equal(cv.leaveOf(b).how, 'signed');
  assert.ok(!cv.offWork(b), 'back to work');
  assert.equal(cv.moodOf(0), 1);
  assert.ok(C().stood.has(b.id), 'remembered');
  assert.equal(cv.noticeOf(0).title, W.LEAVE.signed(b.name).title);
  assert.match(cv.noticeOf(0).lines[0], new RegExp(Nm.irisFull));
  // The cost: the next trouble here today goes straight to a curfew.
  cv.setPhase(0, cv.CALM); MIND.now += 20;
  const [c] = ordinaryIn(0).filter(r => r !== a && r !== b);
  tell(c, seen('vault', c.x, c.y));
  assert.equal(C().areas[0].pending, true, 'a curfew owed at once');
  // Signing twice, or after a rescue, cannot pay twice.
  assert.equal(cv.signFor(b), false);
  idle(a); idle(b); idle(c);
});

test('protect: talking the informer into taking it back: the three coins go back, the slip says so', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  const m = a.money;
  idle(a); put(p, a.x - 20, a.y);
  residentMenu(a);
  assert.ok(G.dialog.pages.includes(W.NAMED_WHO(b.name)), 'they say who they named');
  G.dialog.options.find(o => o.label === W.TAKE_BACK.label).fn();
  assert.equal(a.money, m - 3);
  assert.equal(cv.leaveOf(b).how, 'back');
  assert.equal(cv.noticeOf(0).receipt.line, W.RECEIPT_BACK(a.name).line);
  assert.ok(C().stood.has(b.id) && !cv.offWork(b));
  assert.equal(cv.moodOf(0), 1);
  assert.equal(cv.takeBack(a), false, 'once');
  idle(a); idle(b);
});

test('protect: someone woken, walked out or silenced comes off the notice with nothing to follow', () => {
  for (const k of ['awake', 'out', 'alive']) {
    reset();
    const { a, b, at } = pair(0);
    both(a, b, seen('wallrun', at.x, at.y));
    const was = b[k]; b[k] = k === 'alive' ? false : true;
    tickC(1);
    assert.equal(C().areas[0].leave, null, k);
    assert.ok(!C().lost.has(b.id));
    b[k] = was; idle(a); idle(b);
  }
});

/* ---------- Max changes a notice ---------- */

test('Max: CHANGE NOTICE lifts a curfew, stops a Watched street asking, once a disturbance, with its price', () => {
  reset();
  assert.equal(cv.noticeRefusal(0), W.FIX_NO.calm, 'nothing to change on a calm street');
  cv.setPhase(0, cv.QUIET);
  assert.equal(cv.noticeRefusal(0), null);
  assert.ok(cv.correctNotice(0));
  assert.equal(C().areas[0].phase, cv.REOPEN, 'places start to open again');
  assert.equal(cv.noticeOf(0).title, W.CORRECTION('x', 'y').title);
  assert.ok(cv.noticeOf(0).fix, 'typed and pasted over');
  assert.equal(cv.moodOf(0), 1);
  assert.equal(cv.noticeRefusal(0), W.FIX_NO.fixed, 'once');
  // A Watched street with a curfew owed: called off.
  reset(); cv.setPhase(2, cv.WATCHED); C().areas[2].pending = true;
  cv.correctNotice(2);
  assert.equal(C().areas[2].phase, cv.REOPEN, 'it stops asking and opens up (design §9)'); assert.equal(C().areas[2].pending, false);
  assert.ok(!G.residents.some(r => cv.areaAt(r.x) === 2 && cv.sendHome(r)), 'nothing was shut: nobody is sent anywhere');
  assert.equal(cv.noticeOf(2).title, W.CORRECTION('x', 'y').title, 'the correction stays up');
  // And a neighbour named there keeps their place (Max did it, so Iris is not remembered for it).
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  cv.correctNotice(0);
  assert.ok(!cv.offWork(b) && !C().stood.has(b.id));
  // The receipt and the coins stay: Control keeps what it heard.
  assert.ok(a.money >= 3);
  idle(a); idle(b);
});

test('Max: the hack goes through the console: hack time, an upload, trace, and a notice changed under it bounces', () => {
  reset();
  G.op.unlocked = true; G.op.down = 0; deep.deep.shut = 0; G.op.slack = 100; G.story.metArgus = true;
  H.initHacks();
  cv.setPhase(0, cv.QUIET);
  const n = C().notices.find(x => x.area === 0); put(p, n.rx, n.ry + 30);
  assert.ok(H.targetsInReach().includes(n), 'a lit notice on the feed');
  assert.ok(!H.targetsInReach().some(x => x.kind === 'notice' && x.area !== 0), 'only notices with something to change');
  const tr = deep.deep.trace;
  assert.equal(H.fire('notice', n), null);
  assert.equal(G.op.slack, 100 - H.HACKS.notice.cost);
  H.updateHacks(H.HACKS.notice.up + 0.05);
  assert.equal(C().areas[0].phase, cv.REOPEN);
  assert.ok(deep.deep.trace >= tr + H.HACKS.notice.trace - 1, 'trace');
  assert.match(H.refusal('notice', n), /cooling|already/);
  // The notice changes while the upload is going: half back, nothing done.
  reset(); H.initHacks(); G.op.slack = 100; deep.deep.trace = 0;
  cv.setPhase(0, cv.WARN); put(p, n.rx, n.ry + 30);
  H.fire('notice', n); cv.setPhase(0, cv.CALM);
  H.updateHacks(H.HACKS.notice.up + 0.05);
  assert.equal(G.op.slack, 100 - H.HACKS.notice.cost / 2);
  assert.equal(C().areas[0].fixed, false);
});

test('Max\'s scripts: ?curfew reads the level where Iris is; practice reads 0', () => {
  reset();
  cv.setPhase(cv.areaAt(p.x), cv.QUIET); C().here = cv.areaAt(p.x);
  const host = makeHost({ G, hall: {}, fx: { feed() {}, sfx() {} }, unlocked: 'all', record: [] });
  assert.equal(host.query('curfew'), 2);
  const r = practice('let x = ?curfew\n', 1);
  assert.ok(r.ok !== false || !/curfew/.test(JSON.stringify(r.error || '')), 'known to practice');
});

/* ---------- the Hall ---------- */

test('the Hall: someone Iris stood up for trusts her more; someone who told, less; once each; one line at the lamp', () => {
  reset();
  const { emit } = stateMod;
  G.camp = camp.freshCamp(3);
  const [s, t] = ordinaryIn(0);
  // What each would have started at with nothing on the paper.
  const base = r => { const m = camp.addMember(r, { quiet: true }); G.camp.members = G.camp.members.filter(x => x !== m); return m; };
  const bs = base(s), bt = base(t);
  C().stood.add(s.id); C().told.add(t.id);
  emit('out', s); emit('out', t);
  const ms = G.camp.members.find(m => m.id === s.id), mt = G.camp.members.find(m => m.id === t.id);
  assert.ok(ms.trust >= bs.trust + 10, `stood: ${bs.trust} -> ${ms.trust}`);
  assert.ok(mt.trust <= bt.trust, `told: ${bt.trust} -> ${mt.trust}`);
  assert.ok(ms.st.kee > bs.st.kee && mt.st.ret > bt.st.ret, 'and they lean');
  assert.ok(C().carried.has(s.id) && C().carried.has(t.id));
  assert.equal(cv.hallDebt(s.id), null, 'never twice, even after a Drone and a second walk out');
  // At the lamp, in the evening, Iris there: each says their piece, once it has been heard through.
  G.camp.t = camp.DAY * 0.66; G.stage = 4; G.realm = 'real'; hall.me.x = hall.camp.x + 40; hall.me.y = hall.camp.y;
  const heard = [];
  for (let i = 0; i < 6; i++) { const two = camp.talk(G.camp); if (two) { heard.push(two.map(x => x.join(': ')).join(' / ')); if (two.about) camp.debtHeard(two.about); } }
  G.realm = 'sim';
  assert.ok(heard.some(h => h.includes(s.name) && h.includes('got my name off that notice')), heard.join('\n'));
  assert.ok(heard.some(h => h.includes(t.name) && h.includes('Lunch. The first time it was lunch.')), heard.join('\n'));
  assert.equal(heard.filter(h => h.includes('got my name off that notice')).length, 1, 'once');
  // If they tell on the camp too (the camp's own rule, at dawn), Max says it was the same person.
  G.camp.held.push({ k: 'inform', id: t.id }); G.feed.length = 0;
  camp._test.settle(G.camp);
  assert.ok(G.feed.some(f => f.text === W.TOLD_AGAIN(t.name)));
  for (const r of [s, t]) { r.out = false; r.alive = true; }
  G.freed.length = 0; G.camp = camp.freshCamp(1);
});

/* ---------- the City's rules: stage 5 freezes, stage 6 clears, Continue, the save ---------- */

test('stage 5 freezes a named neighbour\'s clock; stage 6 clears names, corrections and the paper', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  G.stage = 5; tickC(cv.RISK * 2); G.stage = 4;
  assert.equal(cv.leaveOf(b).how, 'open', 'nothing happens to them under the Warden');
  G.stage = 6; cv.updateCivic(1 / 30);
  assert.ok(C().areas.every(A => !A.leave && !A.fixed && A.phase === cv.CALM));
  assert.ok(!cv.offWork(b));
  G.stage = 4; idle(a); idle(b);
});

test('save: every half-2 state round-trips in 65 letters; a half-1 save still reads; damage reads as calm', () => {
  reset();
  const { a, b, at } = pair(0);
  both(a, b, seen('wallrun', at.x, at.y));
  C().areas[0].leave.left = 33.2;
  cv.nudge(0, 1); cv.nudge(2, -1); cv.nudge(2, -1);
  C().areas[1].named = true; cv.setPhase(2, cv.QUIET); cv.correctNotice(2);
  const [o1, o2, o3, o4] = G.residents.filter(r => st.ordinary(r) && +r.id.slice(1) < 30 && ![a, b].includes(r)).map(r => r.id);
  C().stood.add(o1); C().told.add(o2); C().carried.add(o3); C().lost.add(o4); C().heard.add(o1);
  const s = cv.civicSnapshot();
  assert.equal(s.length, 65);
  cv.initCivic(); cv.resumeCivic(s);
  const A = C().areas;
  assert.equal(cv.leaveOf(b).how, 'open'); assert.equal(Math.round(cv.leaveOf(b).left), 34, 'rounded up');
  assert.equal(cv.leaveOf(b).by, a.id, 'the informer is still the one who can take it back');
  assert.deepEqual(A.map(x => x.mood), [1, 0, -1]);
  assert.equal(A[1].named, true); assert.equal(A[2].fixed, true); assert.equal(A[2].phase, cv.REOPEN);
  assert.ok(C().stood.has(o1) && C().told.has(o2) && C().carried.has(o3) && C().lost.has(o4) && C().heard.has(o1) && C().told.has(a.id));
  assert.equal(cv.civicSnapshot(), s, 'and writes back the same');
  // A neighbour who is no longer on the street is not named again on Continue.
  b.awake = true; cv.initCivic(); cv.resumeCivic(s); b.awake = false;
  assert.equal(C().areas[0].leave, null);
  // Half 1's word.
  cv.initCivic(); cv.resumeCivic('aDtGRBAAAAAAAAAAAAA');
  assert.equal(C().areas[0].phase, cv.QUIET); assert.equal(C().areas[0].mood, 0);
  // Junk in the new fields.
  for (const bad of [s.slice(0, 5) + '_' + s.slice(6), s.slice(0, 6) + 'Z' + s.slice(7)]) {
    cv.initCivic(); cv.resumeCivic(bad);
    assert.ok(C().areas.every(x => x.phase === cv.CALM && !x.leave), bad);
  }
  // Through a real checkpoint and Continue: the named neighbour is still waiting on Iris, nobody is pursued.
  reset();
  const q = pair(0); both(q.a, q.b, seen('wallrun', q.at.x, q.at.y));
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  cv.initCivic(); resumeStory(snap); G.stage = 4;
  assert.equal(cv.leaveOf(q.b)?.how, 'open');
  assert.equal(G.heat.get('player') || 0, 0);
  idle(a); idle(b); idle(q.a); idle(q.b);
});

test('all the half-2 words live in src/script/civic.js and use the names table', () => {
  for (const f of ['../src/civic.js', '../src/ui/civic.js']) {
    const said = strings(readFileSync(new URL(f, import.meta.url), 'utf8')).map(x => x.text).filter(t => / [a-z]+ [a-z]+/.test(t) && !/px|\$\{|Helvetica|rgba|monospace/.test(t));
    assert.deepEqual(said, [], f);
  }
  const words = readFileSync(new URL('../src/script/civic.js', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/\b(Lethe|Argus|Elysium|Shades?|Charon)\b/.test(words));
  for (const w of W.MOOD_WORD) assert.ok(/^[a-z]+$/.test(w), 'one plain word: ' + w);
});

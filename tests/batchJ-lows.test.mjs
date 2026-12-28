// Batch J, stream jLows (run9/briefs/batchI-plan.md, "Backlog after Batch I"): the lows left after Batch I.
// 1. A replay or a Trial showed the story's HUD: the new-moves chip "Tab Max · new", the green "Ines · 17m" over the
//    story's one, the map's pointer at the story. Practice shows its own target or nothing; the story's comes back.
// 2. The folded lesson card in a replay left the objective row saying the practice goal: the folded card says the
//    current step itself, as the open card does.
// 3. Control's "You were knocked down, so I tidied you away. Rest now." stood over the Warden's next swing.
// 4. Continue's help ladder (guide.js resume) waited for a later step's lead, then nudged at once.
// 5. Ruth's Hall speech in one run of nine pages: now two beats, a moment between them, every word kept.
// 6. The pages read before had no reset: Settings › PROGRESS › Forget pages I've read.
// 7. (Owner, 2026-12-28) No wider dodge window offered mid-lesson: the third rung shows the moment instead.
// Each fails on the code before Batch J (merged a603342).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 7;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const { pressed, endFrame } = await import(S + 'input.js');
const ag = await import(S + 'agents.js');
const ST = await import(S + 'story.js');
const { hall, initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const HK = await import(S + 'hacks.js');
const LN = await import(S + 'lessons.js');
const MA = await import(S + 'mastery.js');
const BN = await import(S + 'banners.js');
const NM = await import(S + 'ui/newmoves.js');
const MAP = await import(S + 'ui/map.js');
const { headMark } = await import(S + 'marks.js');
const { goalText } = await import(S + 'ui/instruments.js');
const { lessonCard, cardSays } = await import(S + 'ui/lesson.js');
const PACE = await import(S + 'pace.js');
const { paceLines, resetPace } = PACE;
const ARC = await import(S + 'arc.js');
const GD = await import(S + 'guide.js');
const UI = await import(S + 'ui.js');
const SP = await import(S + 'script/spine.js');
const RP = await import(S + 'readpages.js');
const menu = await import(S + 'ui/menu.js');
const { FLOAT } = await import(S + 'script/lessons.js');
const { FLOAT_GOLD } = await import(S + 'ui/callouts.js');
const { lateWindow, threatened } = await import(S + 'player.js');
const { addSource } = await import(S + 'input.js');
const { readFileSync } = await import('node:fs');
const glass = addSource('batchJ-glass');
const { LS } = LN, { MS } = MA;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(24); ag.spawnOda(); initHall(); ST.initStory(); initConsole();
G.started = true;
const STORY = 'Convince someone, wake them, defend them, and walk them to the clock tower';
const ALL = ['shoulder', 'gap', 'answer', 'walls', 'focus', 'voice', 'chair', 'air', 'traffic', 'hand'];
function fresh() {
  LN.initLessons(); MA.initMastery(); LS.on = true; LS.mode = 'teach';
  for (const id of ALL) LS.done[id] = 2;
  for (const u of [...G.ushers]) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  for (const e of [...G.ents]) if (e.kind === 'registrar') G.ents.splice(G.ents.indexOf(e), 1);
  G.ushers.length = 0; G.heat.clear(); G.freed = []; G.goal = 6; G.op.slack = 100; G.watch = null; G.feed.length = 0; G.floaters = [];
  Object.assign(G, { stage: 4, realm: 'sim', control: 'wren', dialog: null, fade: null, stand: null, beat: null, registrar: null, banner: null, nope: null, objective: STORY, is3d: false, rank: 4, story: { mv: '' }, help: false, menu: null });
  G.op.unlocked = true;
  Object.assign(p, { x: home.door.x, y: home.door.y + 6, ko: 0, koStand: false, roof: false, vault: null, dodge: null, landing: null, focusOn: false, away: false, hp: p.maxHp });
  BN.resetBanners(); resetPace(); G.tallyLine = null;
}
const throughFade = () => { for (let i = 0; i < 40 && G.fade; i++) { G.t += 0.1; ST.tickFade(0.1); MA.updateMastery(0.1); } };
const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const card = () => lessonCard(ctx, 1280, 720, 60, { touch: false, still: true });
const sleeper = () => G.residents.find(r => r.authored && !r.awake && !r.bot && r.alive !== false) || G.residents.find(r => !r.bot && !r.kin);

/* ---------- 1. practice hides the story's HUD ---------- */

test('1. during a replay: no "Max · new" chip, no green over the story\'s one, the map points at practice or nothing; all back after', () => {
  fresh();
  G.rank = 0; NM.resetNewMoves(); NM.updateNewMoves();
  assert.ok(NM.newMoves().some(c => c.id === 'max'), 'in the story the Max chip stands: ' + NM.newMoves().map(c => c.id));
  const who = sleeper(); G.markWho = who; MAP.setMapWho(who); G.flowWho = who;
  assert.equal(headMark(who, false), 'goal', 'the story\'s one is green');
  const g0 = MAP.goal();
  assert.ok(g0 && g0.kind === 'person', 'the map points at the story\'s one');
  assert.ok(MA.startReplay('gap'), MA.replayWhyNot('gap'));
  throughFade();
  assert.equal(MS.run.phase, 'on');
  assert.deepEqual(NM.newMoves(), [], 'no story cue chips in practice');
  assert.equal(headMark(who, false), null, 'no green over the story\'s one');
  G.goHere = null;
  assert.equal(MAP.goal(), null, 'the map points at nothing of the story\'s');
  G.goHere = { x: 100, y: 120, label: 'A WALL' };
  assert.deepEqual([MAP.goal().x, MAP.goal().label], [100, 'A WALL'], 'the practice\'s own place, if it has one');
  G.goHere = null;
  MA.leaveRun(); throughFade(); for (let i = 0; i < 5; i++) { G.t += 0.1; MA.updateMastery(0.1); }
  assert.ok(!MS.run, 'the run is over');
  assert.ok(NM.newMoves().some(c => c.id === 'max'), 'the chip is back');
  assert.equal(headMark(who, false), 'goal');
  assert.equal(MAP.goal()?.kind, 'person', 'and the map\'s pointer');
});

test('1. a Trial too: no story chips, no green over the story\'s one', () => {
  fresh(); NM.resetNewMoves(); NM.updateNewMoves();
  const who = sleeper(); G.markWho = who; MAP.setMapWho(who); G.flowWho = who;
  assert.ok(MA.startTrial('focus'), MA.trialWhyNot('focus'));
  throughFade();
  assert.deepEqual(NM.newMoves(), []);
  assert.equal(headMark(who, false), null);
  MA.leaveRun(); throughFade();
});

/* ---------- 2. the folded card says the current step ---------- */

// A GUARD TEST, labelled as such: no replay today can fold for real. Only a street lesson's card folds (lessons.js
// quietNow), and the one street lesson with a replay, Max's chair, runs on his feed or with Max in hand, where it never
// folds. So the street flag is set on the gap replay's definition for the length of this test; the fight that folds it
// is a real one, a resident the City has turned on her (lessons.js realFight), not a staged flag.
test('2. (guard) a replay\'s card folded by a real fight says the current step itself; the objective row does not stand in for it', () => {
  fresh();
  assert.ok(MA.startReplay('gap'));
  throughFade();
  const def = LS.active.def, was = def.street;
  def.street = true;
  const r = G.residents.find(x => !x.bot && !x.kin && !x.away && x.alive !== false);
  const act = r.act; r.act = { type: 'fight', other: p }; r.stun = 0;
  try {
    const s = LN.cardState();
    assert.ok(s.quiet, 'the card is folded');
    card();
    const step = s.items ? (s.items.find(i => !i.done) || s.items[s.items.length - 1]).text : s.goal;
    assert.equal(cardSays(), step, 'the folded card says the current step');
    assert.equal(goalText(), step, 'the practice goal is that step');
    assert.equal(cardSays(), goalText(), 'so the objective row keeps quiet (src/ui/instruments.js)');
  } finally { def.street = was; r.act = act; }
  MA.leaveRun(); throughFade();
});

/* ---------- 3. Control's knockout line goes once the Warden fight is back on ---------- */

function farOpen() {
  let best = null, bd = -1;
  for (let y = 200; y < world.PH - 200; y += 48) for (let x = 200; x < world.PW - 200; x += 48) {
    if (![[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => world.walkPx(x + dx, y + dy))) continue;
    const d = Math.hypot(x - home.door.x, y - home.door.y);
    if (d > bd) { bd = d; best = { x, y }; }
  }
  return best;
}
const KO_LINE = 'You were knocked down, so I tidied you away. Rest now.';
const pace = secs => { for (let t = 0; t < secs; t += 0.1) { G.t += 0.1; paceLines(0.1, { tallyLine: true, tickLine: true, thought: true }); } };

test('3. up down the street from the Warden, "Rest now." stays while it waits, and goes once it swings or closes on her', () => {
  fresh(); G.stage = 5; G.act = 3;
  const at = farOpen(), K = ag.spawnKeeper(); K.x = at.x; K.y = at.y; K.spawnT = 0; K.host = null;
  p.x = at.x + 20; p.y = at.y; p.ko = 1; p.hp = 0; p.lastHitBy = K;
  pace(0.2);
  G.on.respawn();                                            // the knockout's way back (src/story.js): takenBack, near the Warden
  assert.ok(Math.hypot(p.x - K.x, p.y - K.y) >= ARC.RISE.lo - 1, 'she is up down the street from it');
  assert.equal(G.tallyLine?.text, KO_LINE);
  pace(0.6);
  assert.ok(!G.tallyLine.dropped && G.t < G.tallyLine.until, 'there while she gets up');
  K.atk.phase = 'idle'; pace(0.6);
  assert.ok(!G.tallyLine.dropped, 'still there while the Warden keeps its distance');
  K.atk.phase = 'windup'; K.atk.t = 0.4; K.target = p;
  pace(0.2);
  assert.ok(G.tallyLine.dropped || G.t >= G.tallyLine.until, 'gone once the Warden swings again');
  K.atk.phase = 'idle';
  // Closing on her drops it too.
  G.tallyLine = null; p.ko = 1; p.hp = 0; p.x = K.x + 20; p.y = K.y; p.lastHitBy = K;
  G.on.respawn(); pace(1.2);
  assert.ok(!G.tallyLine.dropped);
  K.x = p.x + 100; K.y = p.y; pace(0.2);
  assert.ok(G.tallyLine.dropped, 'gone once it is on her');
  K.alive = false; G.registrar = null; G.stage = 4;
});

test('3. queued behind a line still being read, the knockout line waits its turn and is shown before it can go; a wind-up at someone else does not count', () => {
  fresh(); G.stage = 5; G.act = 3;
  const { queued, sayLine } = PACE;
  const at = farOpen(), K = ag.spawnKeeper(); K.x = at.x; K.y = at.y; K.spawnT = 0; K.host = null;
  pace(0.2);
  // Control is in the middle of a long line: the knockout's comes in behind it.
  sayLine('tallyLine', { text: 'A line of Control\'s, still being read when the knockout comes in.', until: G.t + 4 });
  pace(0.3);
  p.x = at.x + 20; p.y = at.y; p.ko = 1; p.hp = 0; p.lastHitBy = K;
  G.on.respawn();
  const ko = queued('tallyLine').find(l => l.text === KO_LINE);
  assert.ok(ko && G.tallyLine.text !== KO_LINE, 'the knockout line waits behind the line being read');
  K.x = p.x + 100; K.y = p.y;                              // the Warden on her while it waits
  pace(1.6);
  assert.ok(!ko.dropped && queued('tallyLine').includes(ko), 'not dropped unseen while queued');
  for (let i = 0; i < 200 && G.tallyLine !== ko && !ko.dropped; i++) pace(0.1);
  assert.equal(G.tallyLine, ko, 'its turn comes');
  pace(0.5);
  assert.ok(!ko.dropped, 'on screen for its moment first');
  pace(0.8);
  assert.ok(ko.dropped, 'then gone, the Warden being on her');
  // A wind-up at someone else, far off: the fight is not back on for her.
  G.tallyLine = null; resetPace(); pace(0.1);
  K.x = at.x; K.y = at.y; p.ko = 1; p.hp = 0; p.x = at.x + 20; p.y = at.y; p.lastHitBy = K;
  G.on.respawn(); pace(1.2);
  K.atk.phase = 'windup'; K.atk.t = 0.4; K.target = G.residents[0];
  pace(0.3);
  assert.ok(!G.tallyLine.dropped, 'a swing at someone else leaves it');
  K.atk.phase = 'idle'; K.target = p;
  K.alive = false; G.registrar = null; G.stage = 4;
});

test('3. a knockout away from the Warden (her doorstep) keeps the line as before', () => {
  fresh(); G.stage = 4;
  p.ko = 1; p.hp = 0; p.lastHitBy = null;
  G.on.respawn();
  assert.equal(G.tallyLine?.text, KO_LINE);
  assert.equal(G.tallyLine.while, undefined, 'no while: it runs its time');
});

/* ---------- 4. Continue's help ladder: only for the step that was loaded ---------- */

test('4. the resume ladder applies to the loaded step only; a later step\'s first lead starts at rung 0', () => {
  fresh();
  const lead = { id: 'lamp', x: 10, y: 10, label: 'THE LAMP', nudge: 'Someone by the far lamp is waving me over.', line: 'Go to the woman by the lamp' };
  // Continue in step 1 (as src/story.js does): no lead yet (the stranger not about), then the story moves to step 2.
  G.stage = 1;
  const g = GD.resetGuide(); g.resume = true; g.resumeAt = 1;
  GD.updatePlaceGuide(0.1, null);
  G.stage = 2; G.thought = null;
  GD.updatePlaceGuide(0.1, lead);
  assert.equal(G.guide.rung, 0, 'no nudge at once in a later step');
  assert.ok(G.guide.idle < 1, 'its clock starts from nothing');
  assert.ok(!G.guide.resume, 'the flag is cleared');
  // In the step that was loaded, its first lead starts at rung 1, as Batch I meant.
  GD.resetGuide(); G.guide.resume = true; G.guide.resumeAt = 2;
  GD.updatePlaceGuide(0.1, lead);
  assert.equal(G.guide.rung, 1, 'the loaded step\'s lead: rung 1 at once');
  G.stage = 4;
});

/* ---------- 5. Ruth's Hall speech in two beats ---------- */

test('5. Ruth\'s Hall speech: every page kept, a beat between the tin and the third row; a key ends the beat without turning a page', () => {
  fresh();
  G.stage = 2; G.realm = 'real'; G.story = { mv: '' }; p.away = true;
  hall.grace = 99; ST.tickFade(0);
  hall.me.x = hall.camp.x + 20; hall.me.y = hall.camp.y - 20;
  updateHall(1 / 30); endFrame();
  assert.equal(G.hint?.kind, 'camp');
  pressed.add('KeyE'); updateHall(1 / 30); endFrame();
  const d = G.dialog;
  assert.ok(d && d.locked && d.speaker === 'Ruth', 'Ruth at the lamp');
  assert.deepEqual(d.pages, SP.HALL_SPEECH.map(l => l[1]), 'every page and word kept');
  const press = () => { pressed.add('KeyE'); UI.updateDialog(); endFrame(); };
  for (let i = 0; i < 6; i++) press();
  assert.equal(d.idx, 6, 'on the first page of the second beat');
  assert.ok(d.pause && /third row/.test(d.pause.text), 'a beat: the box steps away, the small action shown');
  press();
  assert.equal(d.idx, 6, 'the key ends the beat, and turns no page');
  assert.ok(!d.pause);
  for (let i = 0; i < 3 && G.dialog; i++) press();
  assert.ok(!G.dialog && G.story.toldHall, 'read through: the cot will take her');
  // Left alone, the beat ends by itself.
  UI.scene(SP.HALL_SPEECH, null, { beats: SP.HALL_BEATS });
  const e = G.dialog; e.idx = 5;
  press(); assert.ok(e.pause);
  G.t += UI.BEAT + 0.05; UI.updateDialog(); endFrame();
  assert.ok(!e.pause && e.idx === 6, 'the page comes by itself');
  // Esc does nothing in the beat (the speech is locked); Z (skip read pages) ends the beat and turns no page; on a phone
  // a tap (src/touch.js: NavOk) ends it the same way.
  const key = code => { pressed.add(code); UI.updateDialog(); endFrame(); };
  for (const [how, go] of [['Z', () => key('KeyZ')], ['a tap on glass', () => { glass.tap('NavOk'); UI.updateDialog(); endFrame(); }]]) {
    UI.scene(SP.HALL_SPEECH, null, { locked: true, beats: SP.HALL_BEATS });
    const f = G.dialog; f.idx = 5;
    press(); assert.ok(f.pause, how + ': in the beat');
    key('Escape');
    assert.ok(G.dialog === f && f.pause && f.idx === 6, how + ': Esc does nothing during the beat');
    go();
    assert.ok(G.dialog === f && !f.pause && f.idx === 6, how + ': ends the beat, turns no page');
  }
  G.dialog = null; G.realm = 'sim'; G.stage = 4; p.away = false;
});

/* ---------- 6. Settings › PROGRESS › Forget pages I've read ---------- */

test('6. Settings › PROGRESS has "Forget pages I\'ve read", asked twice, and it forgets them', () => {
  fresh(); G.stage = 4;
  const d = { speaker: 'Ruth', pages: ['One.'], idx: 0 };
  RP.markRead(d, 0); assert.ok(RP.readBefore(d, 0));
  menu.openSettings('notes'); G.menu.tab = menu.settingsTabs().indexOf('PROGRESS');
  const said = [];
  const rec = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }), fillText: s => said.push(String(s)) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  menu.drawMenu(rec, 1000, 640, 1);
  assert.ok(said.some(s => s === "Forget pages I've read"), 'the row is there: ' + said.join(' | '));
  assert.ok(said.some(s => /can no longer be skipped/.test(s)), 'with its one-line note');
  G.menu.sel = 1; G.feed.length = 0;                     // (Wipe, then this row, then Delete saved progress last)
  const key = code => { pressed.add(code); menu.updateMenu(); endFrame(); };
  key('Enter'); assert.ok(RP.readBefore(d, 0), 'once: armed, nothing forgotten');
  key('Enter'); assert.ok(!RP.readBefore(d, 0), 'twice: forgotten');
  assert.ok(G.feed.some(f => /new again/.test(f.text) && f.tone === 'good'), 'said in the good tone, as Wipe is');
  G.menu = null; G.help = false;
});

/* ---------- 7. no wider gap mid-lesson: the third rung shows the moment ---------- */

test('7. a dodge lesson\'s third rung offers no wider gap (pause menu, E); NOW, in gold, when a dodge would count as late, once a blow', () => {
  fresh(); G.stage = 3;
  const u = { lesson: true, target: p, alive: true, x: p.x + 40, y: p.y, r: 10, kind: 'usher', stun: 0, atk: { phase: 'windup', t: 0.7, kind: 'jab' } };
  G.ushers.push(u); G.ents.push(u);
  const nows = () => G.floaters.filter(f => f.text === FLOAT.now);
  // No lesson running: nothing called.
  G.floaters = []; u.atk.t = 0.3; LN.updateLessons(0.05);
  assert.equal(nows().length, 0, 'silent with no lesson running');
  u.atk.t = 0.7;
  delete LS.done.gap;
  assert.ok(LN.startLesson('gap'), 'the gap lesson');
  LS.active.sm = 99; LS.active.idle = 999;                  // (as many misses as it takes: the ladder to its top)
  LN.updateLessons(0.1);
  assert.equal(LS.active.rung, 3, 'top rung');
  assert.ok(!LS.active.offer, 'no wider gap on offer');
  assert.ok(!LN.lessonRows().some(r => /wider/i.test(r.name)), 'nor in the pause menu: ' + LN.lessonRows().map(r => r.name));
  assert.ok(LN.lessonRows().some(r => r.name === 'Skip this lesson'), 'the skip stays');
  u.atk.t = 0.7; const before = threatened(p);
  pressed.add('KeyE'); LN.updateLessons(0.05); endFrame();
  assert.equal(threatened(p), before, 'E widens nothing');
  // The demonstration: NOW when the blow enters the late window, once a blow.
  G.floaters = [];
  u.atk.t = 0.7; LN.updateLessons(0.05);
  assert.equal(nows().length, 0, 'not before the late window');
  u.atk.t = 0.3; assert.ok(lateWindow(u, p)); LN.updateLessons(0.05);
  assert.equal(nows().length, 1, 'NOW, in the late window');
  assert.ok(nows()[0].gold && nows()[0].tone == null, 'flagged gold (no tone: it stays a lesson callout)');
  assert.equal(FLOAT_GOLD, '#ffd27a');
  u.atk.t = 0.2; LN.updateLessons(0.05);
  assert.equal(nows().length, 1, 'once a blow');
  u.atk.phase = 'idle'; LN.updateLessons(0.05); u.atk.phase = 'windup'; u.atk.t = 0.3; LN.updateLessons(0.05);
  assert.equal(nows().length, 2, 'and again for the next blow');
  // Stop (G.hold) in the tell: the blow is not coming, a dodge would not count: no NOW.
  u.atk.phase = 'idle'; LN.updateLessons(0.05); G.hold = 2; u.atk.phase = 'windup'; u.atk.t = 0.3;
  LN.updateLessons(0.05);
  assert.ok(!lateWindow(u, p) && !threatened(p), 'held by a Stop: not late');
  assert.equal(nows().length, 2, 'no NOW while it is held');
  G.hold = 0;
  // Backed out of its reach: no NOW either.
  u.atk.phase = 'idle'; LN.updateLessons(0.05); u.x = p.x + 200; u.atk.phase = 'windup'; u.atk.t = 0.3;
  LN.updateLessons(0.05);
  assert.ok(!lateWindow(u, p), 'out of range: not late');
  assert.equal(nows().length, 2, 'no NOW out of range');
  u.x = p.x + 40;
  // A Watcher that is not the lesson's: ignored.
  u.atk.phase = 'idle'; LN.updateLessons(0.05);
  const real = { target: p, alive: true, x: p.x - 40, y: p.y, r: 10, kind: 'usher', stun: 0, atk: { phase: 'windup', t: 0.3, kind: 'jab' } };
  G.ushers.push(real); G.ents.push(real);
  LN.updateLessons(0.05);
  assert.ok(lateWindow(real, p));
  assert.equal(nows().length, 2, 'a Watcher not the lesson\'s gets no NOW');
  // Both renderers draw the flag in that gold (src/render.js 2D, src/render3d.js 3D).
  for (const r of ['render.js', 'render3d.js']) assert.match(readFileSync(new URL('../src/' + r, import.meta.url), 'utf8'), /fillStyle = f\.gold \? FLOAT_GOLD/, r);
  LN.skipLesson();
  for (const e of [u, real]) { const k = G.ents.indexOf(e); if (k >= 0) G.ents.splice(k, 1); }
  G.ushers.length = 0; G.stage = 4;
});

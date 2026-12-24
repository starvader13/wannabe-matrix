// Batch D-3a review fixes (on the D-3a + D-3b merge): a Hall-only lesson stands aside off the street, the lesson a
// grace waits on is the only one it may push aside, Stop is proven only by her own Stop, the Caller waits for a
// Bulwark lesson, the pistol comes back, the Filing's chalk only in Teach me, and the later lessons' replays and
// Trials on the Lessons page. Every test here fails on the merge before these fixes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit, listen } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { useDevice, pressed, keys, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const PS = await import(S + 'persuade.js');
const TK = await import(S + 'tick.js');
const HK = await import(S + 'hacks.js');
const CV = await import(S + 'civic.js');
const TR = await import(S + 'traffic.js');
const { keyed, GLYPH } = await import(S + 'prompts.js');
const LN = await import(S + 'lessons.js');
const TX = await import(S + 'script/lessons.js');
const { lessonCard } = await import(S + 'ui/lesson.js');
const { filingCue } = await import(S + 'ui/notices.js');
const { layers } = await import(S + 'ui/layers.js');
const MA = await import(S + 'mastery.js');
const TRL = await import(S + 'trials.js');
const TXM = await import(S + 'script/mastery.js');
const { tickFade } = await import(S + 'story.js');
const { drawLessonsPage } = await import(S + 'ui/lessons-page.js');
const { LS, ORDER, lessonLine } = LN;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(12);
HK.initHacks(); TK.initTick();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null });
PS.initPersuade();
G.op.unlocked = true; G.op.auto = true;

// Everything before D-3a already met, so the calm moment goes to the lesson under test.
const EARLIER = ['shoulder', 'gap', 'answer', 'walls', 'listen', 'stand', 'home', 'voice', 'focus', 'count', 'chair', 'together'];
function fresh(mode = 'teach', also = []) {
  LN.initLessons(); LS.on = true; LS.mode = mode;
  for (const id of [...EARLIER, ...also]) LS.done[id] = 3;
  for (const u of G.ushers) { u.alive = false; if (u.host) u.host.away = false; }
  G.ushers.length = 0; G.ents = G.ents.filter(e => e.kind !== 'usher');
  G.floaters.length = 0; G.feed.length = 0; G.dialog = null; G.stage = 4; G.realm = 'sim'; G.control = 'wren'; G.watch = null; G.code = false; G.menu = null;
  G.story = {}; G.freed = []; G.beat = null; G.stand = null; G.tickLine = null; G.banner = null; G.rank = 0; G.act = 1; G.hold = 0; G.registrar = null;
  G.op.down = 0; G.op.slack = 100; useDevice('keys');
  p.ko = 0; p.channel = null; p.auto = false; p.away = false; p.hp = p.maxHp;
  for (const r of G.residents) { r.follow = false; r.dazed = false; r.awake = false; }
}
const tickFor = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; LN.updateLessons(dt); } };
const act = () => LS.active?.id || null;
const own = id => G.ushers.filter(u => u.lesson && u.lessonOf === id && u.alive && !u.leaving);
const usher = { kind: 'usher' };
// A real Watcher on Iris (not a lesson's), right beside her.

function drawn(fn) {
  const out = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') out.push(String(a[0])); if (k === 'lineTo') out.push('|'); }), set: (o, k, v) => { o[k] = v; return true; } });
  fn(c);
  return out.join('\n');
}
const tick = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; tickFade(dt); LN.updateLessons(dt); MA.updateMastery(dt); } };
const throughFade = () => { for (let i = 0; i < 20 && G.fade; i++) { G.t += 0.1; tickFade(0.1); MA.updateMastery(0.1); } };
function freshM(mode = 'teach', also = []) { fresh(mode, also); MA.initMastery(); G.heat.clear(); G.freed = []; G.goal = 6; }

test('HIGH: the camp lesson out on the street stands aside (it comes back in the Hall), so the street lessons still come', () => {
  fresh(); G.freed = [{ id: 'r1', role: '' }]; const camp0 = G.camp; G.camp = G.camp || { day: 1 };
  G.realm = 'real'; tickFor(3); assert.equal(act(), 'camp');
  G.realm = 'sim'; tickFor(0.3);
  assert.equal(act(), null, 'off the Hall: not held for ever'); assert.ok(!LS.met.has('camp') && !LS.done.camp);
  G.rank = 2; tickFor(6); assert.equal(act(), 'air', 'the street lessons come');
  LN.skipLesson();
  G.realm = 'real'; tickFor(3); assert.equal(act(), 'camp', 'back in the Hall, so is the camp');
  G.realm = 'sim'; G.camp = camp0;
  // Max's book the same: started at his console, it stands aside once he is back on the street feed.
  fresh(); G.control = 'tick'; G.code = true; emit('console', true); assert.equal(act(), 'scripts');
  G.code = false; G.watch = { x: p.x, y: p.y }; tickFor(0.3); assert.equal(act(), null);
  G.watch = null; G.control = 'wren';
});

test('MEDIUM: a grace pushes aside only the lesson it waits on; a set piece that begins meanwhile keeps the street; a firm set piece replaces a waiting Caller', () => {
  fresh(); delete LS.done.voice; delete LS.done.count; G.freed = [{ id: 'r1' }];
  LN.startLesson('voice'); emit('asked', 1, { n: 1, id: 'cam' });
  G.beat = { kind: 'count', left: 24, t: 0, pulse: 0 }; emit('countStart');
  assert.equal(LS.pending?.id, 'count');
  emit('offerTaken', 'patch'); assert.ok(LS.done.voice);
  // The same moment, the seam: it begins (the count's beat is gone).
  const seam = { x: p.x + 600, y: p.y, r: 16, alive: true };
  G.beat = { kind: 'run', left: 50, at: seam, held: false }; emit('seamStart', seam);
  assert.equal(act(), 'seam');
  tickFor(8); assert.equal(act(), 'seam', 'not dropped mid-run by the grace');
  assert.ok(!LS.met.has('seam'));
  G.beat = null; LN.skipLesson();
  // Waiting: a Caller's lesson. Then the count: the set piece is never dropped.
  fresh(); delete LS.done.voice; delete LS.done.count; G.freed = [{ id: 'r1' }]; G.act = 2;
  LN.startLesson('voice'); emit('asked', 1, { n: 1, id: 'cam' });
  ag.spawnGuard(p, { variant: 'caller' }); assert.equal(LS.pending?.id, 'shout');
  G.beat = { kind: 'count', left: 24, t: 0, pulse: 0 }; emit('countStart');
  assert.equal(LS.pending?.id, 'count', 'the firm one waits instead');
  tickFor(6.5); assert.equal(act(), 'count');
  G.beat = null;
});

test('MEDIUM: Max\'s HOLD is not her Stop: blows while he holds them prove nothing; only within four seconds of her own Stop', () => {
  const pre = ['air', 'wall', 'traffic', 'palm'];
  fresh('prove', pre); G.hold = 4; emit('landed', 'jab', false, false, usher); emit('landed', 'jab', false, false, usher); G.hold = 0;
  G.rank = 4; tickFor(6);
  assert.equal(act(), 'hand', 'not already known'); assert.notEqual(LS.last?.how, 'known');
  LN.skipLesson();
  // Proven ahead (I've played): her Stop, then two blows inside it, is known at once.
  fresh('prove', pre); G.hold = 4; emit('stop'); emit('landed', 'jab', false, false, usher); emit('landed', 'jab', false, false, usher); G.hold = 0;
  G.rank = 4; tickFor(6); assert.equal(LS.last?.how, 'known');
  // In Teach me: past four seconds after her Stop, his HOLD still on, the blows do not count.
  fresh('teach', pre); G.rank = 4; tickFor(6);
  for (const u of own('hand')) { u.spawnT = 0; u.x = p.x + 50; u.y = p.y; }
  G.hold = 4; emit('stop'); assert.equal(LS.active.step, 1);
  G.t += 5; G.hold = 4;
  emit('landed', 'jab', false, false, usher); assert.equal(LS.active.n, 0, 'his hold, not hers');
  G.hold = 0;
});

test('LOW: a Bulwark downed by someone else is not hers; the Caller waits for the Bulwark lesson, then has its turn; the pistol comes back; the Filing\'s chalk only in Teach me; a save with the Filing passed', () => {
  fresh(); G.act = 3;
  const a = ag.spawnGuard(p, { variant: 'bulwark' }); assert.equal(act(), 'heavy');
  emit('guardDown', a, { kind: 'ally' }); assert.equal(LS.active.misses, 0, 'a fighter\'s kill is neither');
  const c = ag.spawnGuard(p, { variant: 'caller' }); c.spawnT = 0;
  assert.equal(act(), 'heavy', 'a running fight lesson is not pushed aside'); assert.equal(LS.pending?.id, 'shout');
  const b = ag.spawnGuard(p, { variant: 'bulwark' }); emit('landed', 'sweep', false, false, b); emit('guardDown', b, p);
  assert.ok(LS.done.heavy); tickFor(0.2); assert.equal(act(), 'shout', 'then the Caller');
  c.alive = false;
  // The pistol: pushed aside, it comes back with the next one taken.
  fresh(); emit('gunTaken', true); assert.equal(act(), 'pistol');
  const seam = { x: p.x + 600, y: p.y, r: 16, alive: true };
  G.beat = { kind: 'run', left: 50, at: seam, held: false }; emit('seamStart', seam); assert.equal(act(), 'seam');
  LN.skipLesson(); G.beat = null; assert.ok(!LS.met.has('pistol'));
  emit('gunTaken', false); assert.equal(act(), 'pistol', 'the next pistol taken');
  // The Filing's chalk: Teach me only.
  fresh('prove'); const d = { touch: false, still: true };
  G.filing = { phase: 'held', cue: 1, t: 30 };
  const out = drawn(c => filingCue(c, 1280, 720, d));
  assert.match(out, /Between ticks/); assert.ok(!out.includes('|'), "I've played: no chalk");
  LS.on = false; assert.ok(!drawn(c => filingCue(c, 1280, 720, d)).includes('|'), 'lessons off: no chalk');
  G.filing = null;
  LN.lessonsBack({ ls: 'T3333', story: { filed: true } }); assert.ok(LS.done.filing, 'filed: Between ticks passed');
});

test('LOW: the practice-Watcher lessons are spaced out (a save with three rank lessons owed does not send them back to back)', () => {
  fresh('teach'); G.rank = 4; G.story.rank2 = 2;
  tickFor(6); assert.equal(act(), 'air'); LN.skipLesson();
  tickFor(6); assert.equal(act(), 'wall', 'a lesson with nobody sent can follow'); LN.skipLesson();
  tickFor(6); assert.equal(act(), 'traffic'); LN.skipLesson();
  tickFor(8); assert.equal(act(), null, 'not straight into another practice fight');
  tickFor(30); assert.equal(act(), 'palm');
});

test('Lessons page: the later lessons replay in the Quiet Yard (Off the ground, Off the wall, Push the coat, Hold up a hand) and the story ones say so; micro-lessons have no number; Between ticks last', () => {
  freshM('teach', ['air', 'wall', 'traffic', 'palm', 'hand', 'seam', 'shout', 'pistol', 'filing']);
  for (const id of ['air', 'wall', 'palm', 'hand']) assert.equal(TRL.REPLAYS[id]?.place, 'yard', id + ' replays in the yard');
  const rows = MA.lessonsPage(), row = id => rows.find(r => r.id === id);
  assert.ok(row('air').replay && row('palm').replay && row('hand').replay);
  assert.equal(row('seam').replay, null, 'a story moment'); assert.equal(row('shout').replay, null);
  assert.equal(rows[rows.length - 1].id, 'filing', 'Between ticks last'); assert.equal(row('filing').title, 'Between ticks');
  MA.MS.sel = rows.length * 2;                             // (the list scrolled to its end: the micro-lessons and the Filing)
  const out = drawn(c => drawLessonsPage(c, 1000, 600));
  MA.MS.sel = -1;
  assert.match(out, /BETWEEN TICKS/); assert.doesNotMatch(out, /undefined|null/, 'no number drawn for a micro-lesson');
  assert.equal(row('pistol').n ?? null, null);
  for (const [id, t] of [['air', 'no-street'], ['palm', 'into-wall'], ['hand', 'one-hand']]) {
    assert.equal(TRL.trialOf(id)?.id, t); assert.ok(TXM.TRIAL_LINES[t]?.title, t + ' has its words');
  }
  // A replay of Off the ground: the yard, a practice Watcher, two flying kicks raise nothing taken away.
  assert.equal(MA.replayWhyNot('air'), '');
  MA.startReplay('air'); throughFade();
  assert.equal(act(), 'air'); assert.ok(own('air').length >= 1, 'someone to kick');
  emit('landed', 'flykick', false, false, usher); emit('landed', 'flykick', false, false, usher);
  assert.equal(LS.done.air, 3); tick(0.2); throughFade(); tick(0.2); assert.equal(MA.MS.run, null);
});

test('Trials: "Into the wall" (a palm drives one into a wall), "One hand, one stand" (one Stop, three down, never hit), "Never touch the street" (two cars and a flying kick)', () => {
  freshM('teach', ['air', 'wall', 'traffic', 'palm', 'hand']);
  MA.startTrial('palm'); throughFade();
  let foes = G.ushers.filter(u => u.trial && !u.leaving); assert.equal(foes.length, 1);
  emit('wallHit', foes[0], p, 'jab'); assert.ok(!MA.MS.run.done, 'a jab into a wall is not it');
  emit('wallHit', foes[0], p, 'palm'); assert.equal(MA.MS.best.palm, 3);
  tick(0.2); throughFade(); tick(0.2);
  MA.startTrial('hand'); throughFade();
  foes = G.ushers.filter(u => u.trial && !u.leaving); assert.equal(foes.length, 3);
  emit('stop'); for (const u of foes) emit('guardDown', u, p);
  assert.equal(MA.MS.best.hand, 3);
  tick(0.2); throughFade(); tick(0.2);
  MA.startTrial('hand'); throughFade(); foes = G.ushers.filter(u => u.trial && !u.leaving);
  emit('stop'); emit('hurt', foes[0]); assert.ok(MA.MS.run.done, 'hit: over'); assert.equal(MA.MS.best.hand, 3, 'nothing taken away');
  tick(0.2); throughFade(); tick(0.2);
  TR.cars.push({ id: 'trialcar', x: p.x + 160, y: p.y, len: 40, wid: 18 });
  assert.equal(MA.trialWhyNot('air'), '');
  MA.startTrial('air'); throughFade();
  emit('vault', { len: 40 }); emit('vault', {}); emit('vault', { len: 40 });
  const t = G.ushers.find(u => u.trial && !u.leaving); emit('landed', 'flykick', false, false, t);
  assert.ok(MA.MS.best.air >= 1);
  tick(0.2); throughFade(); tick(0.2);
  TR.cars.length = TR.cars.filter(c => c.id !== 'trialcar').length;
});

// QA (wave 3): her Stop is ready in a run, and its cooldown is the story's again afterwards. A Stop used within forty
// seconds made "One hand, one stand" (and the Hold up a hand replay) impossible, and a Stop used in practice left her
// without one on the real street.
test('Runs: Stop is ready for practice, and her real Stop cooldown comes back after the run', () => {
  freshM('teach', ['air', 'wall', 'traffic', 'palm', 'hand']);
  G.rank = 4; p.stopCd = 30;
  MA.startTrial('hand'); throughFade();
  assert.ok(MA.MS.run && MA.MS.run.phase === 'on');
  assert.ok(!(p.stopCd > 0), 'her Stop is ready in the Trial');
  p.stopCd = 40;                                           // (a Stop used in the run)
  MA.leaveRun(); tick(0.2); throughFade(); tick(0.2);
  assert.equal(MA.MS.run, null);
  assert.ok(Math.abs(p.stopCd - 30) < 1, 'the cooldown she had before the run: ' + p.stopCd);
  p.stopCd = 0; G.rank = 0;
});

test('Lessons page: a skipped lesson with no replay (A touch) does not promise a replay', () => {
  freshM('teach', ['air']); LS.skipped.add('touch'); LS.skipped.add('palm');
  const rows = MA.lessonsPage(), row = id => rows.find(r => r.id === id);
  assert.equal(row('touch').replay, null);
  assert.doesNotMatch(row('touch').word, /replay/i);
  assert.match(row('palm').word, /replay/i, 'one with a replay still says so');
});

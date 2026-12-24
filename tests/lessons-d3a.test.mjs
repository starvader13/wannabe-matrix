// Batch D-3a, the later lessons (run9/story/lessons-design.md §4 L16-L26 and the micro-lessons): Off the ground, Off
// the wall, Over the traffic, Run for the seam, The ones who shout, Push the coat, Heavy, Hold up a hand, Rewrite the
// notice, A touch, Between ticks (the Filing, graded in chalk), and the pistol, the fighters, the camp and Max's book.
// Each one: passed by doing it, its soft fail, the skip, and "I've played". Plus the wave-2 lows that live in the
// lessons: the card folds to its tally under a real fight, the "Tab  Max" cue waits for Max's own line, and a lesson on
// its last step is let finish before a set piece takes the street. Every test here fails on the code before D-3a.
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
function real(variant) { const u = ag.spawnGuard(p, { quiet: true, variant }); u.spawnT = 0; u.x = p.x + 40; u.y = p.y; return u; }
function drawn(fn) {
  const out = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') out.push(String(a[0])); if (k === 'lineTo') out.push('|'); }), set: (o, k, v) => { o[k] = v; return true; } });
  fn(c);
  return out.join('\n');
}
const card = () => drawn(c => lessonCard(c, 1280, 720, 60, { touch: false, still: true }));

test('words: the later lessons name the real controls on keys, pad and glass; every one has its teacher and a place in the save', () => {
  const on = (kind, key) => { useDevice(kind); return keyed(lessonLine(key)); };
  assert.match(on('keys', 'air.goal'), /Space then J$/); assert.ok(on('pad', 'air.goal').includes(GLYPH.A));
  assert.match(on('keys', 'hand.goal'), /: F$/, 'Stop is F'); assert.ok(on('pad', 'hand.goal').includes(GLYPH.LB));
  assert.match(on('keys', 'palm.goal'), /^Hold J, wait, now let go/); assert.match(on('touch', 'palm.goal'), /lift your thumb/, 'glass has no key to let go of');
  assert.match(on('keys', 'notice.goal'), /hack four: 4$/); assert.match(on('keys', 'seam.door'), /: 2$/, 'OPEN DOOR is hack 2');
  assert.match(on('keys', 'seam.hold'), /: Y$/, "Max's offer is Y"); assert.match(on('keys', 'heavy.traffic'), /crossing: 3\./, 'STOP TRAFFIC is 3');
  assert.match(on('keys', 'pistol.goal'), /^L fires/); assert.match(on('keys', 'fighters.goal'), /fighters: G\./); assert.match(on('keys', 'camp.goal'), /: C$/);
  assert.doesNotMatch(on('touch', 'traffic.goal'), /hold/, 'glass: just run at it');
  useDevice('keys');
  const D = LN.DEFS;
  assert.deepEqual(['air', 'wall', 'traffic', 'shout', 'palm', 'heavy', 'hand', 'touch', 'filing', 'fighters', 'camp'].map(id => D[id].teacher), Array(11).fill('ruth'));
  assert.deepEqual(['seam', 'notice', 'pistol', 'scripts'].map(id => D[id].teacher), Array(4).fill('max'));
  for (const id of ['pistol', 'fighters', 'camp', 'scripts']) { assert.ok(D[id].micro, id + ' is a micro-lesson'); assert.ok(ORDER.indexOf(id) > ORDER.indexOf('filing'), id + ' saved after the numbered lessons'); }
});

test('L16 Off the ground: rank 2 sends a practice Watcher; two flying kicks on it learn it; soft knockout; dodges with no kick climb the help; skip; I\'ve played', () => {
  fresh(); G.rank = 2;
  tickFor(6);
  assert.equal(act(), 'air', 'at the first calm moment after rank 2');
  assert.equal(own('air').length, 1, 'someone to kick');
  const u = own('air')[0];
  assert.ok(LN.lessonSafe(u), 'Ruth holds her line: its knockout is a stumble');
  assert.match(card(), /RUTH {2}· {2}LESSON 16 {2}· {2}OFF THE GROUND/);
  emit('landed', 'jab', false, false, usher); assert.equal(LS.active.n, 0, 'a plain blow is not it');
  u.x = p.x + 30; u.y = p.y;
  for (let i = 0; i < 4; i++) emit('dodge', false);
  assert.equal(LS.active.misses, 1, 'dodging at it and never kicking: help');
  emit('landed', 'flykick', false, false, usher); emit('landed', 'flykick', false, false, usher);
  assert.equal(act(), null); assert.equal(LS.done.air, 2, 'learned, one stroke off for the help');
  assert.ok(own('air').length === 0, 'its Watcher leaves');
  fresh(); G.rank = 2; tickFor(6); LN.skipLesson(); assert.ok(LS.skipped.has('air')); assert.equal(own('air').length, 0);
  // I've played: nobody is sent, the card stays down, her real fights pass it (or it is known already).
  fresh('prove'); G.rank = 2; tickFor(6);
  assert.equal(act(), 'air'); assert.equal(own('air').length, 0, 'nobody sent'); assert.ok(!LN.cardUp());
  emit('landed', 'flykick', false, false, usher); emit('landed', 'flykick', false, false, usher);
  assert.equal(LS.done.air, 3); assert.equal(G.feed.length, 0, 'not a word');
  fresh('prove'); emit('landed', 'flykick', false, false, usher); emit('landed', 'flykick', false, false, usher); G.rank = 2; tickFor(6);
  assert.equal(LS.done.air, 3); assert.equal(LS.last.how, 'known');
});

test('L17 Off the wall and L18 Over the traffic follow their own banners at calm moments; a wall kick, a car (not a bench); a car is marked at rung 2', () => {
  fresh('teach', ['air']); G.rank = 2; G.story.rank2 = 0;
  tickFor(8); assert.equal(act(), null, 'not before the wall kick has had its banner');
  G.story.rank2 = 1; tickFor(6);
  assert.equal(act(), 'wall');
  emit('wallKick');
  assert.equal(LS.done.wall, 3); assert.equal(act(), null);
  tickFor(8); assert.equal(act(), null, 'the car vault waits for its banner too');
  G.story.rank2 = 2; tickFor(6);
  assert.equal(act(), 'traffic');
  TR.cars.push({ id: 'testcar', x: p.x + 160, y: p.y, len: 40, wid: 18 });
  tickFor(95);
  assert.ok(LS.active.rung >= 2); assert.equal(LS.mark?.label, 'A CAR', 'rung 2: a car marked, gold, on the map too'); assert.equal(G.goHere, LS.mark);
  emit('vault', { x: 0 }); assert.equal(act(), 'traffic', 'a bench is not a car');
  emit('vault', { len: 40 });
  assert.equal(LS.done.traffic, 1, 'with that much help, one stroke'); assert.equal(G.goHere, null);
  TR.cars.length = TR.cars.filter(c => c.id !== 'testcar').length;
  // Ignored: its window runs out quietly (met, not learned).
  fresh('teach', ['air']); G.rank = 2; G.story.rank2 = 1; tickFor(6); assert.equal(act(), 'wall'); tickFor(185);
  assert.equal(act(), null); assert.ok(LS.met.has('wall')); assert.ok(!LS.done.wall);
  fresh('teach', ['air', 'wall']); G.rank = 2; G.story.rank2 = 2; tickFor(6); LN.skipLesson(); assert.ok(LS.skipped.has('traffic'));
  fresh('prove'); emit('wallKick'); emit('vault', { len: 40 }); LS.done.air = 3; G.rank = 2; G.story.rank2 = 2; tickFor(14);
  assert.equal(LS.done.wall, 3); assert.equal(LS.done.traffic, 3, "I've played: both already shown");
});

test('L19 Run for the seam: starts with the run; Max\'s door, then his hold as it closes; pulled is learned (door or hold used: three strokes); sewn shut is met; firm through a Caller', () => {
  fresh(); G.act = 2;
  const seam = { x: p.x + 600, y: p.y, r: 16, alive: true };
  G.beat = { kind: 'run', left: 50, at: seam, held: false };
  emit('seamStart', seam);
  assert.equal(act(), 'seam');
  assert.match(keyed(LN.cardState().goal), /I open it: 2/, 'OPEN DOOR is unlocked in act 2: the card says so');
  emit('slip', {});
  assert.match(LS.active.line.text, /far side/); assert.match(LN.cardState().goal, /Touch the seam/);
  // A Caller turns up on the way: the seam keeps the street (a set piece is firm).
  real('caller'); emit('guard', G.ushers[G.ushers.length - 1]);
  assert.equal(act(), 'seam');
  assert.equal(LN.cardState().quiet, false, 'a run under fire keeps its line');
  G.beat.left = 10; tickFor(0.2);
  assert.match(LS.active.line.text, /closing/);
  emit('seam', true);
  assert.equal(LS.done.seam, 3);
  fresh(); G.beat = { kind: 'run', left: 50, at: seam, held: false }; emit('seamStart', seam);
  emit('seam', false); assert.ok(LS.met.has('seam') && !LS.done.seam, 'sewn shut: Max\'s word, met');
  fresh(); G.beat = { kind: 'run', left: 50, at: seam, held: false }; emit('seamStart', seam);
  G.beat = null; tickFor(0.2); assert.equal(act(), null, 'the run gone some other way: it lets go');
  fresh(); G.beat = { kind: 'run', left: 50, at: seam, held: false }; emit('seamStart', seam); LN.skipLesson(); assert.ok(LS.skipped.has('seam'));
  fresh('prove'); G.beat = { kind: 'run', left: 50, at: seam, held: false }; emit('seamStart', seam);
  assert.equal(act(), 'seam'); assert.ok(!LN.cardUp(), "I've played: no card");
  emit('seam', true); assert.equal(LS.done.seam, 2);
  G.beat = null;
});

test('L20 The ones who shout: the first Caller starts it; its call landing is a miss (Max: too slow) and it waits for the next; none left, it stands aside and comes back', () => {
  fresh(); G.act = 2;
  const a = ag.spawnGuard(p, { variant: 'caller' });
  assert.equal(act(), 'shout', 'the first Caller');
  assert.match(card(), /Down the Caller before it finishes calling: J/);
  a.calls = 1; emit('called', a);
  assert.equal(LS.active.misses, 1); assert.ok(G.floaters.some(f => f.text === 'CALLED')); assert.match(G.tickLine.text, /Too slow/);
  emit('guardDown', a, p);
  assert.equal(act(), 'shout', 'down after it called: still open');
  const b = ag.spawnGuard(p, { variant: 'caller' });
  emit('guardDown', b, p);
  assert.equal(LS.done.shout, 1, 'reached first at last, after two misses');
  // Gone before any was reached: it stands aside (not met) and the next Caller brings it back.
  fresh(); G.act = 2;
  const c = ag.spawnGuard(p, { variant: 'caller' });
  c.alive = false; tickFor(9);
  assert.equal(act(), null); assert.ok(!LS.met.has('shout') && !LS.done.shout);
  ag.spawnGuard(p, { variant: 'caller' }); assert.equal(act(), 'shout');
  LN.skipLesson(); assert.ok(LS.skipped.has('shout'));
  fresh('prove'); G.act = 2;
  const d = ag.spawnGuard(p, { variant: 'caller', quiet: true }); emit('guardDown', d, p);
  ag.spawnGuard(p, { variant: 'caller' });
  assert.equal(LS.done.shout, 3); assert.equal(LS.last.how, 'known');
});

test('L21 Push the coat: rank 3, a practice Watcher; two palms land it; let go too soon is TOO SOON; a real Watcher pauses it and holds its own', () => {
  fresh('teach', ['air', 'wall', 'traffic']); G.rank = 3;
  tickFor(6);
  assert.equal(act(), 'palm'); assert.equal(own('palm').length, 1);
  emit('palmEarly'); assert.ok(G.floaters.some(f => f.text === 'TOO SOON')); assert.equal(LS.active.misses, 1);
  emit('landed', 'palm', false, false, usher);
  const r = real();
  tickFor(0.2);
  assert.ok(LS.active.paused, 'a real fight: it stands aside'); assert.ok(own('palm')[0].lessonHeld, 'its Watcher holds off'); assert.ok(!LN.cardUp());
  r.alive = false; G.ushers = G.ushers.filter(u => u.alive); tickFor(0.2);
  assert.ok(!LS.active.paused);
  emit('landed', 'palm', false, false, usher);
  assert.equal(LS.done.palm, 2);
  fresh('teach', ['air', 'wall', 'traffic']); G.rank = 3; tickFor(6); LN.skipLesson(); assert.ok(LS.skipped.has('palm'));
  fresh('prove', ['air', 'wall', 'traffic']); emit('landed', 'palm', false, false, usher); emit('landed', 'palm', false, false, usher); G.rank = 3; tickFor(6);
  assert.equal(LS.done.palm, 3); assert.equal(LS.last.how, 'known');
});

test('L22 Heavy: the first Bulwark; light blows float TOO LIGHT and a Bulwark only tapped down is a miss; one with a heavy blow in it learns it; Max offers the crossing', () => {
  fresh(); G.act = 3;
  const a = ag.spawnGuard(p, { variant: 'bulwark' });
  assert.equal(act(), 'heavy');
  assert.match(G.tickLine?.text || '', /jam the crossing/, 'STOP TRAFFIC is his in act 3');
  emit('landed', 'jab', false, false, a);
  assert.ok(G.floaters.some(f => f.text === 'TOO LIGHT' && f.owner === a));
  emit('guardDown', a, p);
  assert.equal(act(), 'heavy'); assert.equal(LS.active.misses, 1); assert.match(LS.active.line.text, /only tapped/);
  const b = ag.spawnGuard(p, { variant: 'bulwark' });
  emit('landed', 'sweep', false, false, b); emit('guardDown', b, p);
  assert.equal(LS.done.heavy, 2);
  // A counter is heavy too.
  fresh(); G.act = 3; const c = ag.spawnGuard(p, { variant: 'bulwark' }); emit('landed', 'jab', true, false, c); emit('guardDown', c, p);
  assert.equal(LS.done.heavy, 3);
  fresh(); G.act = 3; ag.spawnGuard(p, { variant: 'bulwark' }); LN.skipLesson(); assert.ok(LS.skipped.has('heavy'));
  fresh('prove'); G.act = 3; const d = ag.spawnGuard(p, { variant: 'bulwark', quiet: true }); emit('landed', 'palm', false, false, d); emit('guardDown', d, p);
  ag.spawnGuard(p, { variant: 'bulwark' }); assert.equal(LS.done.heavy, 3); assert.equal(LS.last.how, 'known');
});

test('L23 Hold up a hand: rank 4, two practice Watchers; Stop with too few near is TOO FEW; two blows while they wait; the wait runs out: again', () => {
  const pre = ['air', 'wall', 'traffic', 'palm'];
  fresh('teach', pre); G.rank = 4;
  tickFor(6);
  assert.equal(act(), 'hand'); assert.equal(own('hand').length, 2, 'two to stop');
  const [a, b] = own('hand');
  a.x = b.x = p.x + 900; a.y = b.y = p.y; a.spawnT = b.spawnT = 0;
  emit('stop'); assert.ok(G.floaters.some(f => f.text === 'TOO FEW')); assert.equal(LS.active.step, 0);
  a.x = p.x + 60; b.x = p.x - 60;
  G.hold = 4; emit('stop'); assert.equal(LS.active.step, 1);
  emit('landed', 'jab', false, false, usher); assert.equal(LS.active.n, 1);
  G.hold = 0; tickFor(0.2);
  assert.equal(LS.active.n, 0, 'the four seconds ran out'); assert.match(LN.cardState().goal, /Forty seconds/);
  G.hold = 4; emit('stop'); emit('landed', 'jab', false, false, usher); emit('landed', 'cross', false, false, usher);
  assert.ok(LS.done.hand >= 1); assert.equal(act(), null);
  fresh('teach', pre); G.rank = 4; tickFor(6); LN.skipLesson(); assert.ok(LS.skipped.has('hand')); assert.equal(own('hand').length, 0);
  fresh('prove', pre); G.hold = 3; emit('stop'); emit('landed', 'jab', false, false, usher); emit('landed', 'jab', false, false, usher); G.hold = 0; G.rank = 4; tickFor(6);
  assert.equal(LS.done.hand, 3); assert.equal(LS.last.how, 'known');
});

test('L24 Rewrite the notice: only once Max is met and a notice can be changed; the notice marked; out of reach is his word; hack four learns it', () => {
  CV.initCivic();
  fresh(); G.story.metArgus = true;
  for (const A of G.civic.areas) A.phase = CV.CALM;
  tickFor(8); assert.equal(act(), null, 'no notice to change: nothing to teach');
  G.civic.areas[0].phase = CV.WARN; G.civic.areas[0].fixed = false;
  assert.ok(CV.liveNotices().length > 0);
  tickFor(6);
  assert.equal(act(), 'notice');
  emit('asked', 4, { n: 4, id: 'notice', no: 'out of reach' });
  assert.match(LS.active.line.text, /Out of my reach/); assert.equal(LS.active.misses, 1);
  tickFor(46);
  assert.equal(LS.mark?.label, 'THE NOTICE', 'rung 1: the notice, gold');
  emit('hack', 'notice', {});
  assert.ok(LS.done.notice >= 1);
  fresh(); G.story.metArgus = true; tickFor(6); LN.skipLesson(); assert.ok(LS.skipped.has('notice'));
  fresh('prove'); G.story.metArgus = true; emit('hack', 'notice', {}); tickFor(6); assert.equal(LS.done.notice, 3);
  for (const A of G.civic.areas) A.phase = CV.CALM;
});

test('L25 A touch: rank 5, at a calm moment or with the next wake begun; the instant wake learns it; ignored, it lets go', () => {
  const pre = ['air', 'wall', 'traffic', 'palm', 'hand', 'notice'];
  fresh('teach', pre); G.rank = 5;
  tickFor(6); assert.equal(act(), 'touch');
  emit('wake', {}); assert.equal(LS.done.touch, 3);
  fresh('teach', pre); G.rank = 5; emit('wakeStart', {});
  assert.equal(act(), 'touch', 'a wake begun brings it'); emit('wake', {}); assert.ok(LS.done.touch);
  fresh('teach', pre); G.rank = 5; tickFor(6); tickFor(305); assert.ok(LS.met.has('touch'), 'ignored: met, quietly');
  fresh('prove', pre); G.rank = 5; emit('wake', {}); tickFor(6); assert.equal(LS.done.touch, 3);
});

test('L26 Between ticks: the Filing is graded in chalk by how much of its hint ladder it took; its cue carries the empty tally, filled as the gap opens; never run as a lesson', () => {
  fresh();
  assert.equal(LN.startLesson('filing'), null, 'not run by the lessons: src/climax.js has it');
  emit('gap', 0); assert.equal(LS.done.filing, 3);
  fresh(); emit('gap', 1); assert.equal(LS.done.filing, 2);
  fresh(); emit('gap', 2); assert.equal(LS.done.filing, 1);
  assert.equal(LN.lastWord(), null, 'no LEARNED card over the gap\'s own banner');
  const d = { touch: false, still: true };
  G.filing = { phase: 'held', cue: 1, t: 30 };
  const held = drawn(c => filingCue(c, 1280, 720, d));
  assert.match(held, /Between ticks/); assert.ok(held.includes('|'), 'the chalk stroke under it');
  G.filing = { phase: 'gap', t: 0.5 };
  assert.ok(drawn(c => filingCue(c, 1280, 720, d)).includes('|'), 'filled as the gap opens');
  G.filing = { phase: 'gap', t: 3 };
  assert.equal(drawn(c => filingCue(c, 1280, 720, d)), '', 'then gone');
  G.filing = null;
  assert.equal(LN.lessonTable().find(r => r.id === 'filing').title, 'Between ticks');
});

test('micro-lessons: the pistol, the fighters, the camp (in the Hall) and Max\'s book (as him, at the console): one goal, no number', () => {
  fresh();
  emit('gunTaken');
  assert.equal(act(), 'pistol');
  const out = card();
  assert.match(out, /MAX {2}· {2}THE PISTOL/); assert.doesNotMatch(out, /LESSON/, 'a micro-lesson has no number');
  emit('shot'); assert.ok(G.floaters.some(f => f.text === 'HEARD')); assert.ok(LS.done.pistol);
  fresh(); emit('gunTaken'); tickFor(125); assert.ok(LS.met.has('pistol'), 'never fired: it lets go');
  fresh('prove'); emit('shot'); emit('gunTaken'); assert.equal(LS.done.pistol, 3);
  // Fighters: someone at the camp is a fighter.
  fresh('teach', ['air']); G.freed = [{ id: 'f1', role: 'fighter' }];
  tickFor(6); assert.equal(act(), 'fighters');
  emit('fighters', 1); assert.ok(LS.done.fighters);
  // The camp: in the Hall with someone freed; out on the street it waits (no card).
  fresh(); G.freed = [{ id: 'r1', role: '' }]; const camp0 = G.camp; G.camp = G.camp || { day: 1 };
  G.realm = 'real'; tickFor(3);
  assert.equal(act(), 'camp'); assert.ok(LN.cardUp(), 'the card in the Hall');
  G.realm = 'sim'; tickFor(0.2); assert.ok(!LS.active && !LN.cardUp() && !LS.met.has('camp'), 'out on the street: it stands aside (review fix)');
  G.realm = 'real'; tickFor(3); assert.equal(act(), 'camp', 'back in the Hall'); emit('campOpen'); assert.ok(LS.done.camp);
  G.camp = camp0; G.realm = 'sim';
  // Max's book: his console opened as him. Never pushes another lesson aside.
  fresh(); emit('gunTaken'); G.control = 'tick'; emit('console', true); assert.equal(act(), 'pistol', 'polite: waits its turn');
  fresh(); G.control = 'tick'; emit('console', false); assert.equal(act(), null, 'Iris at his console cannot read it');
  emit('console', true); assert.equal(act(), 'scripts');
  G.code = true; tickFor(0.2); assert.ok(!LS.active.paused, 'at the console');
  emit('lesson', 1); assert.ok(LS.done.scripts);
  fresh('teach'); G.control = 'tick'; emit('console', true); LN.skipLesson(); assert.ok(LS.skipped.has('scripts'));
  G.control = 'wren'; G.code = false;
});

test('wave-2 low: a lesson about the street folds to its chalk tally while a real Watcher is on her (the chair, the conversation); a fight step keeps its line', () => {
  fresh(); LS.done.chair = 0; delete LS.done.chair; G.story.metArgus = true;
  emit('metMax'); assert.equal(act(), 'chair');
  LS.active.step = 1; LS.active.n = 0;
  assert.match(card(), /Press Tab when nobody is on you/);
  const r1 = real(), r2 = real();
  const s = LN.cardState();
  assert.equal(s.quiet, true);
  const out = card();
  assert.match(out, /CHAIR/, 'the head stays'); assert.ok(out.includes('|'), 'and the tally');
  assert.doesNotMatch(out, /Press Tab/, 'nothing to read while two are on her');
  r1.alive = r2.alive = false; G.ushers = G.ushers.filter(u => u.alive);
  assert.match(card(), /Press Tab/, 'back when the fight is over');
  // L8: shut out, a Watcher on her.
  fresh(); delete LS.done.listen;
  const a = G.residents.find(x => !x.bot && !x.kin && !x.authored); Object.assign(a, { awake: false, dazed: false, out: false, alive: true, chose: false });
  emit('talk', a); assert.equal(act(), 'listen');
  real(); assert.equal(LN.cardState().quiet, true);
  // A stand's defence is the fight itself: its line stays.
  fresh(); delete LS.done.stand; emit('wakeStart', a); emit('wake', a);
  assert.equal(LS.active.step, 1); real(); assert.equal(LN.cardState().quiet, false);
});

test('wave-2 low: the first-time "Tab  Max" cue waits until Max has said it himself, then asks for its while', () => {
  fresh();
  G.tips = {}; G.switchPrompt = true;
  G.switchPromptAt = G.t + 8;                                // (src/switching.js: when his line ends)
  const d = { touch: false, still: true, fg: '#fff' };
  const hud = () => drawn(c => layers(c, 1280, 720, d, 1));
  assert.doesNotMatch(hud(), /see your street/, 'one at a time: his line first');
  G.t += 8.5;
  assert.match(hud(), /see your street/, 'then the lit key');
  G.switchPrompt = false; G.tips = { switched: true };
});

test('wave-2 low: a lesson on its last step is let finish before a set piece takes the street (Max\'s tour at its offer, the count)', () => {
  fresh(); delete LS.done.voice; delete LS.done.count; G.freed = [{ id: 'r1' }];
  LN.startLesson('voice'); assert.equal(act(), 'voice');
  emit('asked', 1, { n: 1, id: 'cam' }); assert.equal(LS.active.step, 1, 'at the offer');
  G.beat = { kind: 'count', left: 24, t: 0, pulse: 0 };
  emit('countStart');
  assert.equal(act(), 'voice', 'not pushed aside at its last step'); assert.equal(LS.pending?.id, 'count');
  tickFor(1); assert.ok(!LS.active.paused, 'and not paused by the count waiting on it');
  emit('offerTaken', 'patch');
  assert.ok(LS.done.voice >= 1, 'taken: learned');
  tickFor(0.1); assert.equal(act(), 'count', 'then the count has its lesson');
  // The offer never taken: after the grace it stands aside as before (unmet: it comes again), and the count goes on.
  fresh(); delete LS.done.voice; delete LS.done.count; G.freed = [{ id: 'r1' }];
  LN.startLesson('voice'); emit('asked', 1, { n: 1, id: 'cam' });
  G.beat = { kind: 'count', left: 24, t: 0, pulse: 0 }; emit('countStart');
  tickFor(6.5);
  assert.equal(act(), 'count'); assert.ok(!LS.done.voice && !LS.met.has('voice'), 'stood aside, not lost');
  // The count over before the grace: nothing waits for it.
  fresh(); delete LS.done.voice; delete LS.done.count; G.freed = [{ id: 'r1' }];
  LN.startLesson('voice'); emit('asked', 1, { n: 1, id: 'cam' });
  G.beat = { kind: 'count', left: 24, t: 0, pulse: 0 }; emit('countStart'); G.beat = null;
  tickFor(0.2); assert.equal(LS.pending, null); assert.equal(act(), 'voice');
  // A lesson on its first step still stands aside at once (only the last step is let finish).
  fresh(); delete LS.done.voice; delete LS.done.count; G.freed = [{ id: 'r1' }];
  LN.startLesson('voice'); G.beat = { kind: 'count', left: 24, t: 0, pulse: 0 }; emit('countStart'); assert.equal(act(), 'count');
  G.beat = null;
});

test('saving and the Lessons page: the micro-lessons go in the save after the numbered ones; old saves mark each rank\'s power skipped; one table lists them all', () => {
  fresh(); LS.done.air = 3; LS.done.pistol = 2; LS.skipped.add('camp'); LS.met.add('seam');
  const w = LN.lessonsWord();
  assert.ok(LN.cleanLessons(w), 'a valid save word: ' + w);
  assert.equal(w[1 + ORDER.indexOf('pistol')], '2'); assert.equal(w[1 + ORDER.indexOf('camp')], 's'); assert.equal(w[1 + ORDER.indexOf('seam')], 'm');
  LN.lessonsBack({ ls: w });
  assert.equal(LS.done.pistol, 2); assert.ok(LS.skipped.has('camp')); assert.ok(LS.met.has('seam')); assert.equal(LS.done.air, 3);
  LN.lessonsBack({ stage: 4, rank: 4, freed: [{}, {}, {}, {}], story: { metArgus: true } });
  for (const id of ['air', 'wall', 'traffic', 'palm', 'hand']) assert.ok(LS.skipped.has(id), id + ': the power works, a replay is offered');
  assert.ok(!LS.skipped.has('touch'), 'rank 5 not reached');
  const t = LN.lessonTable();
  const row = id => t.find(r => r.id === id);
  assert.deepEqual({ ...row('air'), grade: undefined, state: undefined }, { id: 'air', n: 16, micro: false, title: 'Off the ground', teacher: 'ruth', teacherName: 'Ruth', gate: false, passive: false, grade: undefined, state: undefined, marks: 3 });
  assert.equal(row('air').state, 'skipped'); assert.equal(row('pistol').n, null); assert.ok(row('pistol').micro);
  assert.deepEqual(t.map(r => r.id), ORDER.filter(id => LN.DEFS[id]), 'in save order');
  fresh();
});

test('the body tells the lessons, once each: Stop, a palm let go too soon, a pistol shot (src/player.js)', () => {
  fresh();
  const seen = [];
  for (const k of ['stop', 'palmEarly', 'shot']) listen(k, () => seen.push(k));
  const step = () => { updatePlayer(1 / 60); endFrame(); };
  Object.assign(p, { stun: 0, dodge: null, vault: null, climb: null, roof: false, seated: null, stopCd: 0, atk: { ...p.atk, phase: 'idle' } });
  G.rank = 4; endFrame(); pressed.add('KeyF'); step();
  assert.deepEqual(seen, ['stop']); assert.ok(G.hold > 0);
  pressed.add('KeyF'); step(); assert.deepEqual(seen, ['stop'], 'cooling: not again');
  G.hold = 0;
  // Hold strike a third of a second and let go: too soon for a palm.
  keys.add('KeyJ'); pressed.add('KeyJ'); for (let i = 0; i < 20; i++) step(); keys.delete('KeyJ'); step();
  for (let i = 0; i < 30; i++) step();
  assert.ok(seen.includes('palmEarly'), 'let go too soon: ' + seen.join(','));
  const shots0 = seen.length;
  const so = G.on.shotFired; G.on.shotFired = () => {};
  Object.assign(p, { ammo: 2, hadGun: true, shotCd: 0, channel: null }); p.atk.phase = 'idle'; p.dodge = null;
  pressed.add('KeyL'); step();
  G.on.shotFired = so;
  assert.equal(seen.slice(shots0).filter(k => k === 'shot').length, 1, 'one shot, one event');
  G.rank = 0; p.ammo = 0;
});

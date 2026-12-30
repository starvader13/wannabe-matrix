// Batch D-2, the lessons about people and Max (docs/story/lessons-design.md §4 L8-L11, L13-L15): Listen, Stand over
// them, Walk them home, The voice in your ear, The count, Max's chair, Walk them out together. Each one: passed by
// doing it, a soft fail, the skip, and "I've played". Plus the D-1 leftovers: the gate lessons stand aside for a real
// Watcher, and the touch button a step is about pulses. Every test here fails on the code before Batch D-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame, useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const PS = await import(S + 'persuade.js');
const TK = await import(S + 'tick.js');
const HK = await import(S + 'hacks.js');
const { keyed, GLYPH } = await import(S + 'prompts.js');
const LN = await import(S + 'lessons.js');
const TX = await import(S + 'script/lessons.js');
const CP = await import(S + 'checkpoint.js');
const { lessonCard } = await import(S + 'ui/lesson.js');
const { dialog } = await import(S + 'ui/screens.js');
const touch = await import(S + 'touch.js');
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

function fresh(mode = 'teach') {
  LN.initLessons(); LS.on = true; LS.mode = mode;
  G.ushers.length = 0; G.floaters.length = 0; G.feed.length = 0; G.dialog = null; G.stage = 4; G.realm = 'sim'; G.control = 'wren'; G.watch = null;
  G.story = { maxNamed: true }; G.freed = []; G.beat = null; G.stand = null; G.tickLine = null; G.banner = null; useDevice('keys');
  for (const r of G.residents) { r.follow = false; r.dazed = false; r.awake = false; }
}
const tickFor = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; LN.updateLessons(dt); } };
const act = () => LS.active?.id || null;
// A sleeper of the street's, made ready to talk to (not one of the six: their stories have their own rules).
function sleeper(i = 0, doubt = 1) {
  const a = G.residents.filter(r => !r.bot && !r.kin && !r.authored)[i];
  Object.assign(a, { awake: false, dazed: false, out: false, alive: true, dying: 0, doubt, argued: false, shown: false, trusted: false, shutT: 0, steady: false, follow: false });
  a.patience = 9; a.tried = new Set(); a.x = p.x + 30; a.y = p.y;
  return a;
}
const opt = re => G.dialog.options.find(o => re.test(o.label));
const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
function drawn(fn) {
  const out = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') out.push(String(a[0])); }), set: (o, k, v) => { o[k] = v; return true; } });
  fn(c);
  return out.join('\n');
}

test('words: the people and Max are taught with the real controls on keys, pad and glass (the one hack list, Y for his offer)', () => {
  const on = (kind, key) => { useDevice(kind); return keyed(lessonLine(key)); };
  assert.match(on('keys', 'voice.ask'), /FREEZE CAMERA: 1$/, 'hack 1 is FREEZE CAMERA, asked with 1');
  assert.ok(on('pad', 'voice.ask').includes(GLYPH.DU), 'D-pad up on a pad');
  assert.match(on('touch', 'voice.ask'), /1$/, "Max's button, then 1, on glass");
  assert.match(on('keys', 'voice.offer'), /: Y$/, 'his offer is Y (not 4: 4 is CHANGE NOTICE now)');
  assert.ok(on('pad', 'voice.offer').includes(GLYPH.DD + ' (hold)'), 'D-pad down held on a pad');
  assert.match(on('keys', 'together.goal'), /Y\. Or ask: 5 mask, 6 door/, 'MASK is 5, DOOR OUT is 6');
  assert.match(on('keys', 'chair.switch'), /^Press Tab /); assert.match(on('touch', 'chair.switch'), /^Tap MAX /);
  assert.match(on('keys', 'chair.back'), /Tab or Esc/); assert.match(on('touch', 'chair.back'), /tap IRIS/);
  assert.match(on('keys', 'chair.cam'), /1, or light one and Space or click/); assert.doesNotMatch(on('touch', 'chair.cam'), /\{|Tap,/);
  assert.match(on('keys', 'chair.stand'), /stand up: F\./);
  assert.match(on('keys', 'count.goal'), /or 1$/);
  useDevice('keys');
  for (const id of ['listen', 'stand', 'home', 'voice', 'count', 'chair', 'together']) assert.equal(TX.TEACHER[LN.DEFS[id].teacher] != null, true, id + ' has a teacher');
  assert.deepEqual(['listen', 'stand', 'home'].map(id => LN.DEFS[id].teacher), ['ruth', 'ruth', 'ruth']);
  assert.deepEqual(['voice', 'count', 'chair', 'together'].map(id => LN.DEFS[id].teacher), ['max', 'max', 'max', 'max']);
  assert.deepEqual(['listen', 'home'].map(id => !!LN.DEFS[id].gate), [true, true], 'Listen and Walk them home are the story\'s gates');
});

test('L8 Listen: the first conversation teaches itself on the card (Ruth\'s line, the way in, the row to try); a miss climbs the help to the answer', () => {
  fresh();
  const a = sleeper(0, 2);
  PS.residentMenu(a);
  assert.equal(act(), 'listen', 'opening a sleeper\'s card starts it'); assert.equal(LS.active.who, a);
  assert.ok(G.dialog.card.lesson, 'Ruth\'s line rides on the conversation card');
  assert.match(G.dialog.card.lesson.text, /^Words: answer what .+ just said/); assert.equal(G.dialog.card.lesson.slot, 0, 'WORDS lit');
  assert.ok(opt(/^Make your case/).lesson, 'the row to try is marked');
  const out = drawn(c => dialog(c, 1280, 720, false));
  assert.match(out, /RUTH {2}· {2}Words: answer/, 'drawn, one line, under the card');
  // Into the case: four lines. A wrong one: MISSED, Ruth's word, and the help climbs (the street is still in here).
  opt(/^Make your case/).fn();
  // A wrong line answers some other hold (src/persuade.js ARGS); the strong one answers theirs.
  const theirs = new Set(PS.ARGS[a.hold].map(x => x[0]));
  let missed = 0;
  for (let i = 0; i < 2 && LS.active && G.dialog?.options; i++) {
    const before = LS.active.misses, w = G.dialog.options.find(o => !o.disabled && o.label !== 'Say nothing yet' && !theirs.has(o.label));
    w.fn();
    if (LS.active?.misses > before) missed++;
  }
  assert.ok(missed >= 1, 'a missed line counts'); assert.ok(G.floaters.some(f => f.text === TX.FLOAT.missed), 'MISSED over her head');
  assert.match(LS.active.line.text, /answered something else|holds them|This line|first words/, 'Ruth says why');
  assert.ok(LS.active.rung >= 1, 'help climbed on the miss, inside the conversation');
  // Pushed to the top rung, the strong line is marked; saying it lands, and 3/3 passes the lesson at once.
  LS.active.sm = 3; PS.residentMenu(a); opt(/^Make your case/).fn();
  assert.equal(LS.active.rung, 3);
  const strong = G.dialog.options.find(o => o.lesson);
  assert.ok(strong, 'rung 3: Ruth marks the line that answers this hold'); assert.match(G.dialog.card.lesson.text, /This line/);
  strong.fn();
  assert.equal(act(), null); assert.ok(LS.done.listen >= 1, 'convinced: learned'); assert.ok(LS.done.listen <= 2, 'misses lower the grade');
  assert.equal(LS.last.how, 'pass'); G.dialog = null;
});

test('L8 Listen: shut out is Ruth\'s word, not a failure; a gate has no window; anyone convinced passes it; skip; I\'ve played', () => {
  fresh();
  const a = sleeper(0, 1), b = sleeper(1, 2);
  emit('talk', a); assert.equal(act(), 'listen');
  emit('shut', a); assert.match(LS.active.line.text, /stopped listening/);
  tickFor(400); assert.equal(act(), 'listen', 'a gate waits for the story, however long');
  assert.ok(LS.mark && LS.mark.label === a.name.toUpperCase(), 'and points at who she was talking to (gold, from the first rung)');
  PS.addDoubt(b, 1, 'saw it');
  assert.equal(act(), null); assert.equal(LS.done.listen, 3, 'someone else convinced: the story\'s own way through');
  fresh(); emit('talk', a); LN.skipLesson(); assert.ok(LS.skipped.has('listen'));
  fresh('prove'); emit('doubt', b, 3); emit('talk', a);
  assert.equal(act(), null); assert.equal(LS.done.listen, 3); assert.equal(LS.last.how, 'known'); assert.equal(G.feed.length, 0, "I've played: not a word");
  fresh('prove'); emit('talk', a); PS.residentMenu(a);
  assert.equal(G.dialog.card.lesson, undefined, "I've played: the card is the game's own"); G.dialog = null;
});

test('L9 Stand over them: hold still until they wake (moving breaks it: STAY STILL), then a grip broken by a blow; put back is Ruth\'s word and it starts again', () => {
  fresh();
  const a = sleeper(0, 3);
  emit('wakeStart', a); assert.equal(act(), 'stand'); assert.equal(LS.active.who, a);
  emit('wakeOff', a, 'you moved');
  assert.equal(LS.active.misses, 1); assert.ok(G.floaters.some(f => f.text === 'STAY STILL')); assert.match(LS.active.line.text, /Moving breaks it/);
  emit('wakeStart', a); emit('wake', a); assert.equal(LS.active.step, 1, 'awake: now defend them');
  assert.match(LN.cardState().goal, new RegExp('off ' + a.name));
  emit('grab', a, {}); assert.match(LS.active.line.text, /hands on them/);
  emit('gripBroken', a, {}); assert.equal(LS.active.grips, 1);
  emit('steady', a); assert.equal(LS.done.stand, 2, 'one miss: two strokes');
  // Put back: not met, not learned. The next wake starts it over.
  fresh(); emit('wakeStart', a); emit('wake', a); emit('resettle', a);
  assert.equal(act(), null); assert.ok(!LS.met.has('stand') && !LN.resolved('stand'), 'put back: not a failure');
  assert.ok(G.feed.some(f => /Ruth: "Not your fault/.test(f.text)), 'Ruth\'s word, in the feed (the card has gone)');
  emit('wakeStart', a); assert.equal(act(), 'stand', 'again with the next wake');
  LN.skipLesson(); assert.ok(LS.skipped.has('stand'));
  fresh('prove'); LS.done.home = 3; emit('steady', a); emit('wakeStart', a); assert.equal(LS.done.stand, 3, "I've played: a steady wake already shown");
});

test('L10 Walk them home: the hand (marked in their menu), the gold way out, out passes it; lost is Ruth\'s word; a gate has no window', () => {
  fresh(); LS.done.stand = 3;
  const a = sleeper(0, 3); Object.assign(a, { awake: true, dazed: true, steady: true, follow: true, hidden: 0, hideCd: 0 });
  emit('steady', a); assert.equal(act(), 'home', 'the first steady starts the walk home');
  assert.match(keyed(LN.cardState().goal), new RegExp('Take ' + a.name + ' by the hand: E beside them'));
  PS.residentMenu(a);
  assert.ok(opt(/^Hold their hand/).lesson, 'their menu marks the hand'); G.dialog = null;
  tickFor(50); assert.equal(LS.mark?.label, 'THE WAY OUT', 'idle: the gold way out (never green)');
  emit('hand', a); assert.match(LN.cardState().goal, /into the ring at the clock tower/); assert.deepEqual([LN.cardState().have, LN.cardState().need], [1, 2]);
  tickFor(600); assert.equal(act(), 'home', 'a gate: no window');
  emit('out', a); assert.ok(LS.done.home >= 2); assert.equal(act(), null);
  fresh(); LS.done.stand = 3; emit('steady', a); emit('resettle', a);
  assert.equal(act(), null); assert.ok(!LN.resolved('home') && !LS.met.has('home'));
  assert.ok(G.feed.some(f => /Hold their hand through the busy streets/.test(f.text)));
  emit('steady', a); assert.equal(act(), 'home'); LN.skipLesson(); assert.ok(LS.skipped.has('home'));
  fresh('prove'); LS.done.stand = 3; emit('out', a); emit('steady', a); assert.equal(LS.done.home, 3, "I've played: someone already out");
});

test('L11 The voice in your ear: a calm moment after the first one out; ask for hack 1, then his free offer on Y; ignored twice, it lets go', () => {
  fresh(); G.freed = [{ id: 'x' }]; G.op.slack = 5; LS.done.walls = 3;
  tickFor(5.5);
  assert.equal(act(), 'voice', 'at a calm moment after the first out'); assert.ok(G.op.slack >= 20, 'the first ask is on him');
  assert.match(LN.cardState().teacher, /MAX/);
  emit('asked', 1, { n: 1, no: 'nothing in reach' }); assert.equal(LS.active.misses, 1); assert.match(LS.active.line.text, /Nothing in my reach/);
  emit('asked', 1, { n: 1, no: null }); assert.equal(LS.active.step, 1, 'answered: now his offer');
  tickFor(2.2);
  assert.equal(G.tick.offer?.id, 'patch'); assert.equal(G.tick.offer.cost, 0, 'first one is on me');
  pressed.add('KeyY'); TK.updateTick(0.1); endFrame();
  assert.equal(LS.done.voice, 2, 'one miss: two strokes'); assert.equal(act(), null);
  // Ignored: once more, then it lets go (met, not learned).
  fresh(); G.freed = [{ id: 'x' }]; LN.startLesson('voice'); emit('asked', 1, { no: null }); tickFor(2.2);
  emit('offerGone', 'patch'); assert.equal(act(), 'voice'); assert.match(LS.active.line.text, /Last chance/);
  emit('offerGone', 'patch'); assert.equal(act(), null); assert.ok(LS.met.has('voice'));
  fresh(); G.freed = [{ id: 'x' }]; LN.startLesson('voice'); LN.skipLesson(); assert.ok(LS.skipped.has('voice'));
  fresh('prove'); G.freed = [{ id: 'x' }]; G.tick.offer = null; LN.startLesson('voice'); assert.ok(LS.active.watchOnly);
  emit('asked', 1, { no: null }); tickFor(3); assert.equal(G.tick.offer, null, "I've played: nothing staged");
  emit('offerTaken', 'ring'); assert.equal(LS.done.voice, 3);
});

test('L13 The count: each turn UNSEEN or SEEN; three unseen learn it; seen too often is Max\'s word; it runs on while she plays Max', () => {
  fresh();
  emit('countStart'); assert.equal(act(), 'count');
  G.realm = 'real'; G.control = 'tick';                     // she ducked out to loop a camera: it still counts
  emit('pulse', false); emit('pulse', true); emit('pulse', false);
  assert.ok(G.floaters.some(f => f.text === 'UNSEEN') && G.floaters.some(f => f.text === 'SEEN'));
  emit('pulse', false); assert.equal(LS.done.count, 2, 'three of four: learned, two strokes');
  fresh(); emit('countStart'); emit('pulse', true); emit('pulse', true); emit('count', false);
  assert.equal(act(), null); assert.ok(LS.met.has('count'), 'seen twice: met, not learned');
  assert.ok(G.feed.some(f => /Max: It counted you\. Next time get up high/.test(f.text)), 'Max says so over the line, logged');
  fresh(); emit('countStart'); LN.skipLesson(); assert.ok(LS.skipped.has('count'));
  fresh('prove'); emit('countStart'); for (let i = 0; i < 3; i++) emit('pulse', false); assert.equal(LS.done.count, 3);
  assert.equal(LN.cardUp(), false, "I've played: no card");
});

test('L14 Max\'s chair: back in, Tab to be him, look along the street, freeze a camera, stand up, back; the card follows him onto the feed', () => {
  fresh(); G.story.metArgus = true; G.realm = 'real';
  emit('metMax'); assert.equal(act(), 'chair', 'the meeting\'s end starts it'); assert.match(keyed(LN.cardState().goal), /your cot, E/);
  assert.equal(LN.cardUp(), true, 'in the Hall too');
  tickFor(0.2); assert.equal(LS.active.step, 0);
  G.realm = 'sim'; tickFor(0.2); assert.equal(LS.active.step, 1); assert.match(keyed(LN.cardState().goal), /Press Tab/);
  emit('switchNo', 'seen'); assert.equal(LS.active.misses, 1); assert.match(LS.active.line.text, /Break their line/);
  G.control = 'tick'; G.realm = 'real'; G.watch = { x: p.x, y: p.y }; tickFor(0.2);
  assert.equal(LS.active.step, 2, 'on his line'); assert.equal(LN.cardUp(), true, 'the card is on the feed');
  assert.ok(drawn(c => lessonCard(c, 1280, 720, 46, { still: true })).includes(`${'MAX'}  ·  LESSON 14`));
  G.watch.x += 250; tickFor(0.2);
  if (LS.active.step === 3) { emit('hack', 'cam', {}); }
  assert.equal(LS.active.step, 4, 'a camera frozen (or none near her: passed over)');
  G.watch = null; tickFor(0.2); assert.equal(LS.active.step, 5, 'on his feet in the Hall');
  G.control = 'wren'; G.realm = 'sim'; tickFor(0.2);
  assert.ok(LS.done.chair >= 1); assert.equal(act(), null);
  // Back to her too soon: Tab again picks it up from the switch.
  fresh(); G.story.metArgus = true; LN.startLesson('chair'); tickFor(0.2); G.control = 'tick'; G.realm = 'real'; G.watch = { x: p.x, y: p.y }; tickFor(0.2);
  G.control = 'wren'; G.realm = 'sim'; G.watch = null; tickFor(0.2); assert.equal(LS.active.step, 1, 'rewound to the switch');
  LN.skipLesson(); assert.ok(LS.skipped.has('chair'));
  fresh('prove'); for (const s of ['max', 'iris']) emit('switch', s); emit('hack', 'cam', {}); emit('maxUp');
  emit('metMax'); assert.equal(LS.done.chair, 3, "I've played: done it all already");
});

test('L15 Walk them out, together: the escort offers come first and sooner, a missed one once more, any escort hack learns it', () => {
  fresh(); G.story.metArgus = true; for (const id of ['listen', 'stand', 'home']) LS.done[id] = 3;
  const a = sleeper(0, 3); Object.assign(a, { awake: true, dazed: true, steady: true });
  G.tick.offerT = 9;
  emit('steady', a); assert.equal(act(), 'together');
  assert.deepEqual(LN.offerPin(), ['mask', 'exit', 'pull'], 'only his escort offers'); assert.ok(G.tick.offerT <= 1, 'and soon');
  G.tick.said.set('offer:mask', G.t); emit('offerGone', 'mask');
  assert.equal(G.tick.said.has('offer:mask'), false, 'missed: it may come again'); assert.match(LS.active.line.text, /Last chance/);
  emit('hack', 'mask', {}); assert.equal(LS.done.together, 3); assert.equal(LN.offerPin(), null);
  fresh(); G.story.metArgus = true; for (const id of ['listen', 'stand', 'home']) LS.done[id] = 3;
  emit('steady', a); emit('out', a); assert.ok(LS.met.has('together'), 'out without his help: met, not learned');
  fresh(); G.story.metArgus = true; for (const id of ['listen', 'stand', 'home']) LS.done[id] = 3; emit('steady', a); LN.skipLesson(); assert.ok(LS.skipped.has('together'));
  fresh('prove'); G.story.metArgus = true; for (const id of ['listen', 'stand', 'home']) LS.done[id] = 3;
  emit('steady', a); assert.equal(LN.offerPin(), null, "I've played: nothing rigged"); emit('pulled', a); assert.equal(LS.done.together, 3);
});

test('one at a time: a story event takes the street from a lesson that only waited for calm; that one comes back later, unmet', () => {
  fresh();
  LN.startLesson('walls'); assert.equal(act(), 'walls');
  const a = sleeper(0, 1);
  emit('talk', a); assert.equal(act(), 'listen', 'the conversation is the lesson now');
  assert.ok(!LS.met.has('walls') && !LN.resolved('walls'), 'walls stood aside, unmet');
  // The story moving past a gate (a wake, here) ends it with what she showed.
  emit('wakeStart', a); assert.equal(act(), 'stand'); assert.equal(LS.done.listen, 1);
  // A firm set piece (the count) keeps the street: a lesson that only waited for calm does not take it back.
  emit('countStart'); assert.equal(act(), 'count', 'the count takes it from the wake lesson (it only stood by)');
  emit('metMax'); assert.equal(act(), 'count', 'and keeps it until it is over');
});

test('Batch E QA: Ruth\'s fight (the gate lessons) stands aside for a real Watcher too: its Watcher holds its blow and circles', () => {
  fresh(); G.stage = 3;
  LN.startLesson('gap');
  const mine = { kind: 'usher', lesson: true, lessonOf: null, target: p, alive: true, x: p.x + 40, y: p.y, hold: 0, atk: { phase: 'windup', t: 0.2 } };
  const real = { kind: 'usher', lesson: false, target: p, alive: true, x: p.x - 60, y: p.y, hold: 0, atk: { phase: 'idle', t: 0 }, hp: 30 };
  G.ushers.push(mine, real); tickFor(0.2);
  assert.equal(LS.active.paused, true, 'a gate lesson pauses'); assert.equal(mine.lessonHeld, true, 'its Watcher (the story\'s retry, no lesson of its own) is held');
  assert.equal(mine.atk.phase, 'idle'); assert.equal(LN.lessonSafe(mine), false, 'and a knockout counts while it is paused');
  real.alive = false; tickFor(0.2);
  assert.equal(LS.active.paused, false); assert.equal(mine.lessonHeld, false, 'let go when the real fight is over');
  G.ushers.length = 0; G.stage = 4; LS.on = false;
});

test('touch: the button a step is about pulses on glass (the same ring a new button gets), and only while the card is up', () => {
  fresh(); useDevice('touch'); G.stage = 3; G.rank = 1;
  LN.startLesson('gap'); tickFor(0.1);
  assert.equal(LS.spot, 'dodge'); assert.equal(touch.spotlit(), 'dodge');
  Object.assign(touch.pad, { w: 844, h: 390 });
  touch.layout('play', true);
  const b = touch.pad.buttons.find(x => x.id === 'dodge');
  assert.ok(b && b.fresh > 0, 'the dodge button pulses'); assert.ok(!(touch.pad.buttons.find(x => x.id === 'strike').fresh > 0), 'and only it');
  G.dialog = { pages: [''] }; tickFor(0.1); assert.equal(LS.spot, null, 'never under a conversation'); G.dialog = null;
  useDevice('keys'); tickFor(0.1); assert.equal(LS.spot, null, 'keys and pads: the card names the key');
  LN.skipLesson(); G.stage = 4; LS.on = false;
});

test('the save: the new lessons read back exactly; an old save is read for what it proves (someone out, the count, the meeting)', () => {
  fresh(); LS.done.listen = 3; LS.done.stand = 2; LS.skipped.add('home'); LS.met.add('voice'); LS.done.count = 1; LS.done.chair = 3; LS.done.together = 2;
  const w = LN.lessonsWord();
  assert.equal(w.slice(1 + ORDER.indexOf('listen'), 1 + ORDER.indexOf('together') + 1), '32sm0132');
  assert.equal(CP.clean({ v: 1, stage: 4, ls: w }).ls, w);
  LN.lessonsBack({ stage: 4, ls: w, story: {} }); assert.equal(LN.lessonsWord(), w);
  LN.lessonsBack({ stage: 4, rank: 1, freed: [{ id: 'r1' }], tips: [], story: {} });
  assert.ok(['listen', 'stand', 'home', 'voice'].every(id => LS.done[id]) && !LS.done.count && !LS.done.chair);
  LN.lessonsBack({ stage: 4, rank: 1, freed: [{ id: 'r1' }, { id: 'r2' }], tips: [], story: { metArgus: true } });
  assert.ok(LS.done.count && LS.done.chair && LS.done.together);
  LS.on = false;
});

test("the count's banner names Max's static as it is now (his offer), not a hack number from the old list", async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/arc.js', import.meta.url), 'utf8');
  const line = src.split('\n').find(l => /TAKES A COUNT/.test(l));
  assert.ok(line, 'the count banner');
  assert.doesNotMatch(line, /static \(\d\)/, 'hack 2 is OPEN DOOR now: no number on his static');
  assert.match(line, /static when he offers it/);
});

// Review fixes (Batch D-2 follow-up).
test("L14 is never lost: pushed aside by a walk out or the count, kept out at the meeting, or lost to a reload, Max's chair comes back at the next calm moment", () => {
  const story = { metArgus: true };
  const calmFor = () => { for (const r of G.residents) r.follow = false; G.ushers.length = 0; G.banner = null; tickFor(5.5); };
  // (a) the next steady sleeper takes the street for the walk out together: the chair stands aside, and comes back.
  fresh(); LS.done.home = 3; LS.done.voice = 3; LS.done.walls = 3; G.story = story; emit('metMax'); assert.equal(act(), 'chair');
  const a = sleeper(1, 3); emit('steady', a); assert.equal(act(), 'together');
  LN.skipLesson(); calmFor(); assert.equal(act(), 'chair', 'back at a calm moment, from the start');
  // (b) the count is on when the meeting ends: the chair waits for it.
  fresh(); LS.done.home = 3; LS.done.voice = 3; LS.done.walls = 3; G.story = story; emit('countStart'); emit('metMax'); assert.equal(act(), 'count');
  emit('count', true); calmFor(); assert.equal(act(), 'chair', 'after the count');
  // (c) a reload after the meeting (the save is written before the meeting's end): the chair still comes.
  fresh(); LS.done.home = 3; LS.done.voice = 3; LS.done.walls = 3; G.story = story; calmFor(); assert.equal(act(), 'chair', 'met Max, chair not taught: it comes');
  // Learned, skipped, or let go: not again.
  fresh(); LS.done.voice = 3; LS.done.walls = 3; LS.met.add('chair'); G.story = story; calmFor(); assert.notEqual(act(), 'chair');
  // Not before the meeting.
  fresh(); LS.done.voice = 3; LS.done.walls = 3; G.story = {}; calmFor(); assert.notEqual(act(), 'chair');
});

test("the Tab tip: with the lessons on it stays quiet only while Max's chair teaches it, or once the chair is learned or skipped", async () => {
  const { initStory } = await import(S + 'story.js');
  const tip = () => { G.tips = {}; G.think = null; G.on.switchTip(); return !!G.tips.switch; };
  fresh(); const keep = { ...G.on }; initStory(); const sw = G.on.switchTip; Object.assign(G.on, keep); G.on.switchTip = sw;
  LN.initLessons(); LS.on = true;
  assert.equal(tip(), true, 'chair not met yet (say, it was pushed aside): the tip is shown');
  G.story = { metArgus: true }; LN.startLesson('chair'); assert.equal(act(), 'chair'); assert.equal(tip(), false, 'the chair teaches it');
  LN.skipLesson(); assert.equal(tip(), false, 'skipped: no tip either');
  LS.on = false; assert.equal(tip(), true, 'lessons off: the tip as before');
});

test("a lesson that stands aside (put back to sleep, the walk lost, a story event) does not flash LEARNED", () => {
  fresh(); const a = sleeper(0, 3);
  emit('wakeStart', a); assert.equal(act(), 'stand');
  emit('resettle', a); assert.equal(act(), null);
  assert.equal(LS.last.how, 'yield'); assert.equal(LN.lastWord(), null, 'nothing flashes for a lesson that only stood aside');
});

test('L15 lets go after its window (its pinned offers do not hold Max back for ever); the review LOWs', () => {
  fresh(); G.story = { metArgus: true }; LS.done.home = 3;
  const a = sleeper(0, 3); a.follow = true;
  emit('steady', a); assert.equal(act(), 'together'); assert.deepEqual(LN.offerPin(), ['mask', 'exit', 'pull']);
  tickFor(121); assert.equal(act(), null, 'two minutes: it lets go'); assert.equal(LN.offerPin(), null); assert.ok(LS.met.has('together'));
  // His offer is the step's button on glass, not his call fan.
  assert.equal(LN.DEFS.voice.steps[1].spot, 'offer');
  // The chair's free freeze is given once, not every time she Tabs back into the step.
  fresh(); G.story = { metArgus: true }; LN.startLesson('chair'); const L = LS.active;
  L.step = 3; G.op.slack = 0; LN.DEFS.chair.enter(L); const once = G.op.slack;
  assert.ok(once > 0, 'the first time, on him');
  L.step = 3; G.op.slack = 0; LN.DEFS.chair.enter(L); assert.equal(G.op.slack, 0, 'once only');
  // Walk them home follows the one now steady, if the first is gone or not following.
  fresh(); const b = sleeper(0, 3), c = sleeper(1, 3); b.follow = true;
  emit('steady', b); assert.equal(act(), 'home'); assert.equal(LS.active.who, b);
  b.follow = false; b.out = true; emit('steady', c); assert.equal(LS.active.who, c, 'the new one');
  // The gold mark is kept, not made new every frame.
  tickFor(0.2); const m = LS.active.mark0; tickFor(0.2); assert.equal(LS.active.mark0, m);
});

test('QA d2e2: shut out mid-lesson keeps Ruth\'s word, and the card stops pointing at someone not listening', () => {
  fresh();
  for (const r of G.residents) r.doubt = Math.min(r.doubt | 0, 1);
  const a = sleeper(0, 1);
  a.patience = 2;
  PS.residentMenu(a); opt(/^Make your case/).fn();
  const theirs = new Set(PS.ARGS[a.hold].map(x => x[0]));
  for (let i = 0; i < 4 && G.dialog?.options && !(a.shutT > 0); i++) G.dialog.options.find(o => !o.disabled && o.label !== 'Say nothing yet' && !theirs.has(o.label)).fn();
  assert.ok(a.shutT > 0, 'shut out by misses');
  G.dialog = null;
  tickFor(0.5);
  assert.equal(act(), 'listen');
  assert.match(LN.cardState().line, /stopped listening/, 'Ruth\'s shut word is what the card says, not a help line over it');
  assert.doesNotMatch(LN.cardState().goal, /^Talk to/, 'no "talk to them again" while they will not listen');
  assert.equal(LS.mark, null, 'no gold GO HERE on someone not listening');
  a.shutT = 0; tickFor(0.5);
  assert.match(LN.cardState().goal, /^Talk to/, 'listening again: back to them');
});

test('QA d2e2: the card waits while a story banner says the same thing (one at a time), and Max\'s line is still there after', () => {
  fresh();
  G.player.away = false;
  LN.startLesson('count');
  assert.equal(act(), 'count'); assert.ok(LN.cardUp());
  G.banner = { t0: G.t, title: 'EVERYONE STOPS', text: 'x' };
  assert.equal(drawn(c => lessonCard(c, 1280, 720, 46, {})).includes('LESSON 13'), false, 'no card under a fresh banner');
  G.t += 6.5;
  const out = drawn(c => lessonCard(c, 1280, 720, 46, {}));
  assert.ok(out.includes('LESSON 13'), 'the card once the banner has gone');
  assert.ok(LN.cardState().line, 'Max\'s opening line kept for the card, not used up behind the banner');
  G.banner = null;
});

test('QA d2e2: L11\'s free offer does not tell her she is hurt when she is not ("You are at 100")', () => {
  fresh(); G.op.slack = 100; G.op.down = 0; G.op.paused = false;
  p.hp = p.maxHp;
  assert.ok(TK.lessonOffer('patch'), 'the free offer is made');
  assert.doesNotMatch(G.tickLine.text, /You are at \d+/, 'not at full health');
  assert.match(G.tickLine.text, /\{offer\}/, 'still says which key takes it');
  p.hp = 40; TK.lessonOffer('patch');
  assert.match(G.tickLine.text, /You are at 40/, 'hurt: the old line');
  p.hp = p.maxHp;
});

test('QA d2e2: the card never quotes its own goal back (Max\'s chair said each step twice)', () => {
  fresh(); G.story.metArgus = true; G.control = 'wren'; G.realm = 'sim';
  LN.startLesson('chair');
  tickFor(0.2);
  assert.equal(LS.active?.id, 'chair'); assert.equal(LS.active.def.steps[LS.active.step].id, 'switch');
  const s = LN.cardState();
  assert.notEqual(s.line, s.goal, 'the goal once, not again as a quote');
  G.story = {};
});

test('QA d2e2: L10 Walk them home counts the hand taken from their menu (the conversation closes and acts at once)', () => {
  fresh();
  const a = sleeper(0, 3);
  Object.assign(a, { awake: true, dazed: true, steady: true, follow: true, alive: true });
  emit('steady', a);
  assert.equal(act(), 'home');
  PS.residentMenu(a);
  assert.ok(G.dialog, 'their menu is open');
  tickFor(0.1);                                             // a frame with the menu up: the walk waits
  const row = opt(/^(Hold their hand|Take his hand)/);
  assert.ok(row && !row.disabled, 'the hand row is there');
  row.fn();
  assert.equal(LS.active?.hand, true, 'the hand counts');
  assert.match(LN.cardState().goal, /clock tower/, 'on to the walk');
  p.hand = null;
});

test('QA d2e2: on the map, Ruth\'s THE WAY OUT is the way out (green, "Head for"), not a gold lead on top of it', async () => {
  const MP = await import(S + 'ui/map.js');
  const PSx = await import(S + 'persuade.js');
  const ex = PSx.exitPoint();
  G.goHere = { x: ex.x, y: ex.y, label: 'THE WAY OUT' };
  const g = MP.goal();
  assert.equal(g.kind, 'exit'); assert.match(MP.mapHeading('West Side', g), /Head for: way out/);
  G.goHere = { x: ex.x + 400, y: ex.y, label: 'THE QUIET YARD' };
  assert.equal(MP.goal().kind, 'place', 'any other lesson place stays a gold lead');
  G.goHere = null;
});

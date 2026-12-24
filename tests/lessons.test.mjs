// Batch D-1, the lessons (run9/story/lessons-design.md): the runner (src/lessons.js), its words (src/script/lessons.js),
// the card (src/ui/lesson.js), the save, the New Game question, the events the fight and the body send, and the wider
// dodge window. The full play-throughs are tests/lessons.smoke.mjs (and tests/story.smoke.mjs with LESSONS=teach).
// Every test here fails on the code before Batch D-1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit, listen } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame, useDevice, device } = await import(S + 'input.js');
const { makePlayer, updatePlayer, threatened, ASSIST } = await import(S + 'player.js');
const { physics, TELL } = await import(S + 'combat.js');
const { setSetting, forgetSettings } = await import(S + 'settings.js');
const { keyed } = await import(S + 'prompts.js');
const LN = await import(S + 'lessons.js');
const TX = await import(S + 'script/lessons.js');
const CP = await import(S + 'checkpoint.js');
const { lessonCard } = await import(S + 'ui/lesson.js');
const { LS, DEFS, ORDER, lessonLine } = LN;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null });

// A lesson started by hand, with lessons on, in a quiet street.
function fresh(mode = 'teach') { LN.initLessons(); LS.on = true; LS.mode = mode; G.ushers.length = 0; G.floaters.length = 0; G.feed.length = 0; }
const tickFor = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; LN.updateLessons(dt); } };
// Every key a lesson can show: titles, goals (each Focus wording), helps, items, its own lines.
function keysOf(id) {
  const d = DEFS[id], out = new Set([id + '.title']);
  for (const s of d.steps) {
    for (const k of s.help || []) out.add(k);
    for (const k of s.items || []) out.add(id + '.' + k);
    if (typeof s.goal === 'string') out.add(s.goal);
    else for (const kind of ['keys', 'pad', 'touch']) for (const hold of [false, true]) { useDevice(kind); setSetting('holdFocus', hold); for (const on of [false, true]) { p.focusOn = on; out.add(s.goal()); } }
  }
  setSetting('holdFocus', false); useDevice('keys'); p.focusOn = false;
  return [...out];
}

test('the registry: every lesson in its order, every line written, short, and resolved on every device', () => {
  for (const id of Object.keys(DEFS)) {
    assert.ok(ORDER.includes(id), id + ' has a place in the save order');
    assert.equal(DEFS[id].n, [, , , , 'shoulder', 'gap', 'answer', 'walls', , , , , 'focus'].indexOf(id), id + ' numbered as in the design');
    for (const k of keysOf(id)) assert.ok(TX.LINES[k], 'line ' + k);
  }
  assert.deepEqual(Object.keys(DEFS), ['shoulder', 'gap', 'answer', 'walls', 'focus'], 'Batch D-1: the fight and Focus (L4-L7, L12)');
  assert.equal(new Set(ORDER).size, ORDER.length, 'unique ids');
  for (const kind of ['keys', 'pad', 'touch']) {
    useDevice(kind);
    for (const [k, v] of Object.entries(TX.LINES)) {
      const str = keyed(lessonLine(k));
      assert.ok(str.split(/\s+/).length <= 12, `${k} is twelve words or fewer: "${str}"`);
      assert.doesNotMatch(str, /\{[a-z0-9]+\}/i, `${k} has no raw token on ${kind}`);
      if (kind === 'pad' && /\{(dodge|strike|kick|focus|run)\}/.test(lessonLine(k))) assert.match(str, /[\uE000-\uE03F]/, `${k} draws the pad's button`);
    }
    for (const v of [TX.SKIP, TX.ASSIST]) assert.doesNotMatch(keyed(v[{ keys: 0, pad: 1, touch: 2 }[kind]]), /\{/);
  }
  useDevice('touch'); assert.match(lessonLine('walls.climb'), /run straight at a wall/, 'glass has no key to hold while pushing');
  assert.match(TX.SKIP[2], /menu/); assert.match(TX.ASSIST[2], /menu/);
  useDevice('keys');
});

test('original fiction: no lesson line borrows from the films', () => {
  const deny = /\b(pill|construct|jump program|dojo|spoon|the one|white rabbit|there is no|sparring program|loading program)\b/i;
  const all = [...Object.values(TX.LINES).flat(), ...TX.SKIP, ...TX.ASSIST, TX.ASK.teach.name, TX.ASK.teach.note, TX.ASK.prove.name, TX.ASK.prove.note];
  for (const s of all) assert.doesNotMatch(s, deny, s);
});

test('L5 The gap: two late dodges pass it, with Ruth\'s word after the first; misses lower the chalk grade', () => {
  fresh();
  LN.startLesson('gap');
  assert.equal(LS.active.id, 'gap');
  emit('perfect'); assert.equal(LS.active.n, 1);
  assert.match(LS.active.line.text, /gap between two ticks/);
  emit('perfect');
  assert.equal(LS.done.gap, 3, 'clean: three strokes');
  assert.equal(LS.active?.id, 'answer', 'and straight on to L6, same fight');
  // Early dodges at a Watcher winding up: misses, the ladder climbs, the grade drops. (Step 3: the fight's own step.)
  fresh(); G.stage = 3;
  G.ushers.push({ lesson: true, target: p, alive: true, x: p.x + 40, y: p.y, atk: { phase: 'windup', t: 0.7 } });
  LN.startLesson('gap');
  for (let i = 0; i < 4; i++) emit('dodge', false);
  assert.equal(LS.active.misses, 4);
  tickFor(0.1);
  assert.equal(LS.active.rung, 2, 'four misses: rung two (Ruth slows it)');
  assert.equal(G.ushers[0].lessonSlow, 0.35, 'its wind-up is longer now');
  for (let i = 0; i < 2; i++) emit('dodge', false);
  tickFor(0.1);
  assert.equal(LS.active.rung, 3); assert.ok(LS.active.offer, 'rung three offers the wider gap');
  assert.ok(LN.lessonRows().some(r => r.name === 'Wider dodge window'), 'in the pause menu too');
  assert.ok(LN.takeAssist()); assert.ok(LS.assist && !LS.active.offer);
  emit('perfect'); emit('perfect');
  assert.equal(LS.done.gap, 1, 'many misses: one stroke');
  assert.ok(!LS.assist, 'the help ends with the lesson');
  assert.equal(G.ushers[0].lessonSlow, 0, 'and so does the slower Watcher');
  G.stage = 4;
});

test('the help ladder climbs on idle time (45 / 90 / 150 s for a lesson about moving), and waits through a scene', () => {
  fresh();
  LN.startLesson('walls');
  assert.equal(LS.active.id, 'walls');
  tickFor(44); assert.equal(LS.active.rung, 0);
  G.dialog = { pages: [''] }; tickFor(30); G.dialog = null;
  assert.equal(LS.active.rung, 0, 'a conversation pauses it');
  tickFor(2); assert.equal(LS.active.rung, 1);
  assert.match(LS.active.line.text, /Face it square/);
  tickFor(45); assert.equal(LS.active.rung, 2);
  tickFor(60); assert.equal(LS.active.rung, 3);
  emit('climb'); assert.equal(LS.active.idle, 0, 'progress resets the idle clock');
  tickFor(40);
  assert.ok(!LS.active, 'its window ran out (180 s)'); assert.equal(LS.last.how, 'later');
  assert.ok(LS.met.has('walls') && !LN.resolved('walls'), 'met and let go: not learned, not skipped');
  assert.match(LN.lessonsWord(), new RegExp('^T' + '.'.repeat(ORDER.indexOf('walls')) + 'm'), 'saved as m');
});

test('prove it: a lesson whose move is already shown passes at once, quietly (I\'ve played never shows the card)', () => {
  fresh('prove');
  for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) emit(k);
  assert.equal(LN.startLesson('walls'), null);
  assert.equal(LS.done.walls, 3); assert.equal(LS.last.how, 'known');
  assert.match(G.feed[0].text, /You already knew that one/);
  fresh('prove');
  LN.startLesson('gap');
  assert.equal(LN.cardUp(), false, "I've played: no card");
  LS.active.rung = 2; assert.equal(LN.cardUp(), true, 'until she stalls');
  fresh('teach'); LN.startLesson('gap'); assert.equal(LN.cardUp(), true);
  G.dialog = { pages: [''] }; assert.equal(LN.cardUp(), false, 'never over a conversation'); G.dialog = null;
});

test('skip: Backspace held a second (keys), or the pause menu row (every device); the fight is skipped as one', () => {
  fresh(); LN.startLesson('walls');
  keys.add('Backspace'); tickFor(0.9); assert.ok(LS.active, 'not yet'); tickFor(0.2); keys.delete('Backspace');
  assert.ok(!LS.active && LS.skipped.has('walls'));
  fresh(); LN.startLesson('shoulder');
  const row = LN.lessonRows()[0]; assert.equal(row.name, 'Skip this lesson'); row.go();
  assert.deepEqual([...LS.skipped].sort(), ['answer', 'gap', 'shoulder']);
  assert.equal(LN.fightDone(), true, 'skipped: the first Watcher beaten ends the step');
});

test('the save: one short string, read back exactly; a bad one is dropped; an old save is read for what it proves', () => {
  fresh('prove'); LS.done.shoulder = 3; LS.done.gap = 2; LS.skipped.add('answer'); LS.met.add('walls'); LS.done.focus = 1;
  const w = LN.lessonsWord();
  assert.equal(w, 'P0000' + '32sm' + '0000' + '1');
  assert.equal(CP.clean({ v: 1, stage: 4, ls: w }).ls, w);
  for (const bad of ['X12', 'T12x', 'T' + '1'.repeat(41), 5, {}]) assert.equal(CP.clean({ v: 1, stage: 4, ls: bad }).ls, undefined, String(bad));
  LN.lessonsBack({ stage: 4, ls: w, story: {} });
  assert.equal(LS.mode, 'prove'); assert.equal(LS.done.shoulder, 3); assert.ok(LS.skipped.has('answer') && LS.met.has('walls')); assert.equal(LN.lessonsWord(), w);
  LN.lessonsBack({ stage: 4, rank: 2, freed: [{ id: 'r1' }], tips: [], story: { lm: 'p' } });
  assert.equal(LS.mode, 'prove', 'the mode from the story flag');
  assert.ok(LN.FIGHT.every(id => LS.done[id]) && LS.done.walls && LS.skipped.has('focus'));
  LN.lessonsBack({ stage: 3, rank: 0, freed: [], tips: [], story: {} });
  assert.ok(!LS.done.shoulder, 'saved in step 3: the fight is still to learn');
  LS.on = false; assert.equal(LN.lessonsWord(), '', 'lessons off: nothing written (the story smokes save as before)');
});

test('New Game asks how to learn: Teach me first (the default), I\'ve played second; Esc goes back', () => {
  mem.clear(); CP.readTitle();
  assert.deepEqual(CP.titleRows().map(r => r.name), ['LOG IN']);
  assert.equal(CP.chooseRow(0), null); assert.ok(CP.title.ask && CP.hasChoice());
  assert.deepEqual(CP.titleRows().map(r => r.name), ['TEACH ME AS I GO', "I'VE PLAYED GAMES LIKE THIS"]);
  assert.equal(CP.title.sel, 0);
  assert.equal(CP.chooseRow(0), 'new'); assert.equal(CP.title.mode, 'teach');
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /startLessons\(title\.mode\)/, 'main.js starts the lessons with the answer');
  assert.match(main, /lessonsBack\(title\.save\)/, 'and Continue brings them back');
  assert.match(main, /title\.ask\) \{ title\.ask = false/, 'Esc goes back from the question');
});

test('the card: drawn on keys, pad and glass without a throw, under the objective, and gone when nothing runs', () => {
  const calls = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') calls.push(a[0]); }), set: (o, k, v) => { o[k] = v; return true; } });
  fresh(); LN.startLesson('answer');
  for (const kind of ['keys', 'pad', 'touch']) {
    useDevice(kind); calls.length = 0;
    const y = lessonCard(c, 1280, 720, 80, { touch: kind === 'touch', still: true });
    assert.ok(y > 80, 'it takes room under the objective');
    assert.ok(calls.some(t => /LESSON 6/.test(t)), 'RUTH · LESSON 6 on ' + kind);
    assert.ok(calls.some(t => kind === 'keys' ? /Backspace/.test(t) : /Skip/.test(t)), 'the skip, worded for ' + kind);
  }
  useDevice('keys');
  LN.skipLesson(); G.t += 5;
  assert.equal(lessonCard(c, 1280, 720, 80, { still: true }), 80, 'nothing running: nothing drawn');
});

test('soft failure: a knockout in a lesson is a stumble; outside one it is the old trip home', () => {
  const story = readFileSync(new URL('../src/story.js', import.meta.url), 'utf8');
  assert.match(story, /if \(!p\.koStand && lessonSafe\(\)\) \{ p\.koStand = true; p\.ko = lessonKO\(\); return; \}/);
  fresh(); LN.startLesson('gap');
  assert.equal(LN.lessonSafe(), true);
  const u = { lesson: true, target: p, alive: true, x: p.x + 30, y: p.y, hold: 0, atk: { phase: 'windup', t: 0.3 } }; G.ushers.push(u);
  LN.lessonKO();
  assert.equal(u.atk.phase, 'idle'); assert.ok(u.hold >= 2.5, 'the Watcher waits while she gets up');
  assert.match(LS.active.line.text, /Up\. Again/);
  LN.skipLesson(); assert.equal(LN.lessonSafe(), false);
  LS.on = false;
});

test('the wider dodge window: ×1.6 on the late dodge, from Settings for good or from a lesson for now', () => {
  forgetSettings(); setSetting('assistTiming', false);
  const e = { kind: 'usher', alive: true, x: p.x + 30, y: p.y, r: 11, target: p, stun: 0, atk: { phase: 'windup', t: TELL * 1.4, kind: 'jab' } };
  G.ents.push(e);
  assert.equal(threatened(p), false, 'outside the usual tell');
  setSetting('assistTiming', true); assert.equal(threatened(p), true, 'Settings › Wider dodge window');
  setSetting('assistTiming', false); G.lessons.assist = true; assert.equal(threatened(p), true, 'taken as help in a lesson');
  G.lessons.assist = false; e.atk.t = TELL * 1.7; setSetting('assistTiming', true); assert.equal(threatened(p), false, 'only ×' + ASSIST);
  setSetting('assistTiming', false); G.ents.splice(G.ents.indexOf(e), 1);
  const menu = readFileSync(new URL('../src/ui/menu.js', import.meta.url), 'utf8');
  assert.match(menu, /toggle\('Wider dodge window', 'assistTiming'/);
});

test('lesson events: Focus on and off, and the reason when it will not come on, sent once each', () => {
  const seen = [];
  listen('focus', (on, why) => seen.push(on + (why ? ':' + why : '')));
  G.rank = 1; p.focus = 50; p.focusOn = false; G.stage = 4; G.ushers.length = 0;
  endFrame(); pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame();
  assert.ok(p.focusOn); assert.deepEqual(seen, ['true']);
  pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame();
  assert.deepEqual(seen, ['true', 'false']);
  p.focus = 5; pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame();
  assert.deepEqual(seen, ['true', 'false', 'false:need']);
  for (let i = 0; i < 30; i++) { updatePlayer(1 / 60); endFrame(); }
  assert.equal(seen.length, 3, 'nothing while nothing changes');
});

test('the Quiet Yard: found behind the tower against a building, the same each time for the same city', () => {
  const y = LN.quietYard();
  assert.ok(!y.fallback, 'found');
  assert.ok(world.walkPx(y.x, y.y)); assert.ok(y.wall && world.tileAt(Math.floor((2 * y.wall.x - y.x) / world.T), Math.floor((2 * y.wall.y - y.y) / world.T)) === world.BUILD, 'against a building');
  const d = Math.hypot(y.x - world.plaza.tower.x, y.y - world.plaza.tower.y);
  assert.ok(d > world.TOWER_HALF + 50 && d < 620, 'near the tower: ' + Math.round(d));
  assert.equal(LN.quietYard(), y);
});

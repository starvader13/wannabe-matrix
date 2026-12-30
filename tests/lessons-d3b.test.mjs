// Batch D-3b, lesson mastery (docs/story/lessons-design.md §3.4-§3.8, §5): the LESSONS page in the field notes,
// replays (only when safe, never changing the story, only raising a grade), Ruth's Trials and Max's Bets (graded,
// saved, resumed; data-driven so later lessons add theirs), Settings › Assist (timing assist and a slower world, off by
// default), the field notes' power rows, and old saves. Every test here fails on the code before Batch D-3b.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame, useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const HK = await import(S + 'hacks.js');
const TK = await import(S + 'tick.js');
const { setSetting, getSetting, forgetSettings } = await import(S + 'settings.js');
const { keyed, GLYPH } = await import(S + 'prompts.js');
const LN = await import(S + 'lessons.js');
const CP = await import(S + 'checkpoint.js');
const MA = await import(S + 'mastery.js');
const TR = await import(S + 'trials.js');
const TXM = await import(S + 'script/mastery.js');
const { tickFade } = await import(S + 'story.js');
const DP = await import(S + 'deep.js');
const { lessonWind, LESSON } = await import(S + 'mind/fight.js');
const { drawLessonsPage, rowHeight } = await import(S + 'ui/lessons-page.js');
const { lessonCard } = await import(S + 'ui/lesson.js');
const { notesFor } = await import(S + 'ui/reference.js');
const { LS, DEFS, ORDER } = LN;
const { MS } = MA;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(10);
HK.initHacks(); TK.initTick();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null });
G.op.unlocked = true; G.op.auto = true;

// A calm street at step 4, lessons on, these lessons met.
function fresh(met = { shoulder: 3, gap: 2, answer: 's', walls: 'm', listen: 2 }) {
  LN.initLessons(); MA.initMastery(); LS.on = true; LS.mode = 'teach';
  for (const [id, v] of Object.entries(met)) { if (v === 's') LS.skipped.add(id); else if (v === 'm') LS.met.add(id); else LS.done[id] = v; }
  for (const u of G.ushers) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  G.ushers.length = 0; G.floaters.length = 0; G.feed.length = 0;
  Object.assign(G, { stage: 4, realm: 'sim', control: 'wren', dialog: null, fade: null, stand: null, beat: null, registrar: null, help: false, menu: null, watch: null, banner: null });
  G.heat.clear(); G.freed = []; G.goal = 6; G.tips = { walls: true }; G.usherKills = 4; G.strikes = 0; G.op.slack = 50; G.story = {};
  for (const r of G.residents) { r.follow = false; r.out = false; }
  Object.assign(p, { x: home.door.x, y: home.door.y + 6, hp: 80, focus: 30, focusOn: false, ko: 0, koStand: false, channel: null, away: false, auto: false, roof: false, coins: 10, ammo: 0 });
  useDevice('keys');
  G.on.capture = snap => MA.masteryCapture(snap);      // (src/story.js does this, with the rest)
}
const tick = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; tickFade(dt); LN.updateLessons(dt); MA.updateMastery(dt); } };
// Through a run's fade (half way it moves her, then it clears).
const throughFade = () => { for (let i = 0; i < 20 && G.fade; i++) { G.t += 0.1; tickFade(0.1); MA.updateMastery(0.1); } };
const story = () => { const s = CP.capture(); for (const k of ['at', 't', 'ls', 'lt', 'street', 'camp', 'p', 'sl', 'lk', 'visits']) delete s[k]; return JSON.stringify(s); };
function drawn(fn, w = 1000, h = 600) {
  const out = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') out.push({ s: String(a[0]), x: a[1], y: a[2] }); }), set: (o, k, v) => { o[k] = v; return true; } });
  fn(c, w, h);
  return out;
}
const words = out => out.map(o => o.s).join('\n');

test('LESSONS page: each lesson met so far, its chalk grade, how it stands, Replay, and its Trial with the best grade', () => {
  fresh(); MS.best.answer = 2;
  assert.equal(MA.pageOn(), true);
  const rows = MA.lessonsPage();
  assert.deepEqual(rows.map(r => r.id), ['shoulder', 'gap', 'answer', 'walls', 'listen'], 'met only, in the story order (Focus not met yet)');
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by.shoulder.state, 'learned'); assert.equal(by.shoulder.grade, 3); assert.equal(by.shoulder.word, 'Learned with Ruth');
  assert.equal(by.answer.state, 'skipped'); assert.equal(by.answer.word, 'Skipped: replay any time');
  assert.equal(by.walls.state, 'notYet'); assert.equal(by.walls.word, 'Not yet');
  assert.ok(by.shoulder.replay && by.shoulder.replay.why === '', 'a calm street: Replay is open');
  assert.equal(by.listen.replay, null, 'a story moment (the first conversation) is not replayed');
  assert.equal(by.answer.trial.title, 'Three without a mark'); assert.equal(by.answer.trial.best, 2); assert.equal(by.answer.trial.kind, 'trial');
  assert.equal(by.walls.trial.title, 'Tower to café');
  assert.equal(by.shoulder.trial, null, 'L4 has no Trial of its own');
  // Stops in reading order: each Replay, then the Trial.
  assert.deepEqual(MA.pageItems(rows).map(i => i.row.id + ':' + i.what), ['shoulder:replay', 'gap:replay', 'answer:replay', 'answer:trial', 'walls:replay', 'walls:trial']);
  // Drawn: on every device, its own hint; no raw {token} left.
  for (const kind of ['keys', 'pad', 'touch']) {
    useDevice(kind);
    const t = words(drawn(drawLessonsPage));
    for (const s of ['LESSONS', 'READ THE SHOULDER', 'REPLAY', 'TRIAL  THREE WITHOUT A MARK', 'Skipped: replay any time', 'Learned with Ruth', 'comes again in the story', 'BEST']) assert.ok(t.includes(s), kind + ': ' + s);
    assert.doesNotMatch(t, /\{\w+\}/, kind + ': no raw tokens');
  }
  useDevice('pad'); assert.ok(keyed(TXM.PAGE.keys[1]).includes(GLYPH.A), 'the pad says A to take a row');
  useDevice('touch'); assert.match(words(drawn(drawLessonsPage)), /TAP REPLAY/);
  useDevice('keys');
  // Not before a lesson has been met, nor with lessons off.
  fresh({}); assert.equal(MA.pageOn(), false); LS.on = false; assert.equal(MA.pageOn(), false);
});

test('LESSONS page fits a phone: every word on the glass, rows a thumb can take, the list scrolls with the choice', () => {
  fresh({ shoulder: 3, gap: 2, answer: 1, walls: 2, listen: 2, stand: 1, home: 2, voice: 3, focus: 2, count: 2, chair: 1, together: 2 });
  useDevice('touch');
  for (const [w, h] of [[667, 375], [844, 390], [1000, 600]]) {
    for (const sel of [0, 5, 99]) {
      MS.sel = sel;
      const out = drawn(drawLessonsPage, w, h);
      for (const o of out) { assert.ok(o.x >= 0 && o.x <= w, `${w}x${h}: x ${o.x} (${o.s})`); assert.ok(o.y >= 0 && o.y <= h, `${w}x${h}: y ${o.y} (${o.s})`); }
    }
  }
  assert.ok(rowHeight(true, true) >= 44, 'touch rows at least 44 px');
  MS.sel = MA.pageItems().length - 1;
  const t = words(drawn(drawLessonsPage, 667, 375));
  assert.ok(t.includes("MAX'S CHAIR") || t.includes('WALK THEM OUT, TOGETHER'), 'the last stop chosen: the end of the list is in view');
  useDevice('keys');
});

test('LESSONS page keys and pad: up and down choose a stop, Enter or A takes it; a stop not open now says why', () => {
  fresh(); G.help = true; G.notesPage = 0;
  const press = code => { pressed.add(code); const took = MA.pageKeys(); endFrame(); return took; };
  // Nothing chosen as it opens: Enter closes the notes as ever (main.js), a mashed A takes nothing.
  MS.seenAt = -1e9; assert.equal(press('Enter'), false); assert.equal(MS.sel, -1); assert.equal(MS.run, null);
  press('ArrowDown'); assert.equal(MS.sel, 0); press('ArrowDown'); assert.equal(MS.sel, 1); press('ArrowUp'); press('ArrowUp'); assert.equal(MS.sel, MA.pageItems().length - 1, 'wraps round');
  press('ArrowDown'); assert.equal(MS.sel, 0);
  // Hunted: not now, and why, under the row; the notes stay up.
  G.heat.set('player', 50);
  assert.equal(press('Enter'), true, 'Enter was the page\'s');
  assert.equal(G.help, true); assert.equal(MS.msg.text, TXM.WHY.hunted); assert.equal(MS.run, null);
  assert.ok(words(drawn(drawLessonsPage)).includes('Not now: ' + TXM.WHY.hunted));
  G.heat.clear();
  // The pad's A is NavOk on this page (src/pad.js help map), and it starts the replay: the notes close.
  const pad = readFileSync(new URL('../src/pad.js', import.meta.url), 'utf8');
  assert.match(pad, /help: \{[^}]*\n?[^}]*A: 'NavOk', DU: 'NavUp', DD: 'NavDown'/);
  assert.equal(press('NavOk'), true);
  assert.equal(G.help, false, 'the notes close'); assert.ok(MS.run && MS.run.kind === 'replay' && MS.run.id === 'shoulder');
  MA.leaveRun(); throughFade(); tick(0.2);
  assert.equal(MS.run, null);
});

test('replay safety: only with no stand, no set piece, no Warden, not hunted, in the City, past Ruth\'s fight, nobody following, no lesson on', () => {
  fresh();
  const W = TXM.WHY, why = () => MA.replayWhyNot('shoulder');
  assert.equal(why(), '');
  const cases = [
    [() => { G.stand = { who: G.residents[0] }; }, W.stand],
    [() => { G.beat = { kind: 'count' }; }, W.beat],
    [() => { G.registrar = { alive: true, hp: 100, leaving: false, kind: 'registrar', x: p.x + 100, y: p.y }; }, W.warden],     // (Batch F: refused while it is near her)
    [() => { G.heat.set('player', 40); }, W.hunted],
    [() => { const u = ag.spawnGuard(p, { quiet: true }); u.spawnT = 0; }, W.hunted],
    [() => { G.realm = 'real'; }, W.realm],
    [() => { G.control = 'tick'; }, W.max],
    [() => { G.stage = 3; }, W.stage],
    [() => { G.stage = 2; }, W.stage],
    [() => { G.residents[0].follow = true; }, W.follow],
    [() => { LN.startLesson('walls'); }, W.lesson],
    [() => { G.dialog = { pages: [''] }; }, W.scene],
  ];
  for (const [set, want] of cases) { fresh(); set(); assert.equal(why(), want, want); assert.equal(MA.startReplay('shoulder'), null, 'refused: ' + want); }
  fresh(); assert.equal(MA.replayWhyNot('listen'), W.story);
  fresh(); assert.equal(MA.replayWhyNot('focus'), W.notMet);
  fresh(); LS.on = false; assert.equal(MA.replayWhyNot('shoulder'), W.off);
  fresh(); G.op.unlocked = false; LS.done.voice = 2; assert.equal(MA.replayWhyNot('voice'), W.maxLine); G.op.unlocked = true;
});

test('replay: a short fade to the Quiet Yard, the lesson again, and back to where she stood; the story untouched, the grade only raised', () => {
  fresh({ shoulder: 3, gap: 1, answer: 3, walls: 2 });
  const before = story(), at = { x: p.x, y: p.y };
  const run = MA.startReplay('gap');
  assert.ok(run && G.fade, 'a fade first'); assert.equal(LS.active, null, 'nothing runs before the fade turns');
  throughFade();
  const y = LN.quietYard();
  assert.ok(Math.hypot(p.x - y.x, p.y - y.y) < 2, 'in the Quiet Yard');
  assert.ok(LS.active && LS.active.id === 'gap' && LS.active.replay, 'the lesson runs as a replay');
  assert.ok(LN.cardUp(), 'its card is up');
  tick(2);
  assert.ok(G.ushers.some(u => u.lesson && u.alive && !u.leaving), 'a practice Watcher to dodge');
  // What a run could change: a Watcher beaten, hack time, a tip, coins. A checkpoint now saves the story as it stood.
  G.usherKills += 2; G.op.slack -= 20; G.tips.extra = true; p.coins -= 4;
  const mid = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
  assert.equal(mid.kills, 4); assert.equal(mid.op.slack, 50); assert.ok(!mid.tips.includes('extra')); assert.equal(mid.wren.coins, 10);
  emit('perfect'); emit('perfect');
  assert.equal(LS.done.gap, 3, 'two late dodges, clean: the grade goes up to 3');
  assert.equal(LS.active, null, 'and it does not run on into the next lesson');
  tick(0.2);
  assert.ok(G.fade, 'a fade back'); throughFade(); tick(0.2);
  assert.ok(Math.hypot(p.x - at.x, p.y - at.y) < 2, 'back where she stood');
  assert.equal(MS.run, null);
  assert.equal(story(), before, 'the story is exactly as it was');
  assert.ok(G.ushers.every(u => !u.lesson || u.leaving || !u.alive), 'the practice Watcher goes');
  // Again, worse: never lowers it.
  MA.startReplay('answer'); throughFade();
  const u = G.ushers.find(u => u.lesson && !u.leaving) || LN.lessonGuard(ag.spawnGuard(p, { quiet: true }));
  emit('guardDown', u, p);
  assert.equal(LS.done.answer, 3, 'a replay with nothing shown keeps the 3');
  tick(0.2); throughFade(); tick(0.2);
  assert.equal(story(), before);
});

test('replay of a skipped lesson: done again, learned; left early, nothing is marked; the story taking the street ends it cleanly', () => {
  fresh({ shoulder: 's', gap: 's', answer: 's', walls: 2 });
  const before = story();
  MA.startReplay('shoulder'); throughFade();
  assert.equal(LS.active.id, 'shoulder'); assert.equal(LS.active.step, 1, 'no walk to the yard: already there');
  // Left from the pause menu (or Backspace held): nothing marked, the skip stands.
  assert.equal(LN.skipLesson(), true);
  assert.ok(LS.skipped.has('shoulder') && LS.skipped.has('gap') && !LS.done.shoulder, 'leaving marks nothing');
  tick(0.2); throughFade(); tick(0.2); assert.equal(MS.run, null);
  // Done again: learned now.
  MA.startReplay('gap'); throughFade();
  emit('perfect'); emit('perfect');
  assert.equal(LS.done.gap, 3); assert.equal(LS.skipped.has('gap'), false, 'learned now, not skipped');
  tick(0.2); throughFade(); tick(0.2);
  // A stand begins mid-replay: it gives way at once, and puts everything back.
  MA.startReplay('shoulder'); throughFade();
  G.usherKills += 1;
  G.stand = { who: G.residents[0] };
  tick(0.2);
  assert.equal(LS.active, null, 'the replay gave way'); assert.ok(G.fade, 'a fade back');
  throughFade(); G.stand = null; tick(0.2);
  assert.equal(MS.run, null); assert.equal(story(), before);
  assert.equal(LS.skipped.has('shoulder'), true, 'still skipped: nothing was done');
});

test('Max\'s replay opens at his console (he is put in the chair), and puts her back as Iris', () => {
  fresh({ chair: 2, voice: 3 });
  let toMax = 0, toIris = 0;
  G.on.toMax = () => { toMax++; G.control = 'tick'; G.watch = { x: p.x, y: p.y }; };
  G.on.toIris = () => { toIris++; G.control = 'wren'; G.watch = null; };
  const run = MA.startReplay('chair');
  assert.ok(run); assert.equal(G.fade, null, 'no fade: straight to his console');
  tick(0.1);
  assert.equal(toMax, 1); assert.equal(LS.active.id, 'chair'); assert.equal(LS.active.def.steps[LS.active.step].id, 'pan', 'opens on his feed');
  MA.leaveRun();
  assert.equal(toIris, 1); assert.equal(G.control, 'wren'); assert.equal(MS.run, null); assert.equal(LS.done.chair, 2);
  delete G.on.toMax; delete G.on.toIris;
});

test('Trial "Three without a mark": three ordinary Watchers in the yard, a mark ends it, graded by time; best kept, saved and resumed', () => {
  fresh({ shoulder: 3, gap: 3, answer: 2 });
  const before = story();
  assert.equal(MA.trialWhyNot('answer'), '');
  MA.startTrial('answer'); throughFade();
  const foes = G.ushers.filter(u => u.trial && !u.leaving);
  assert.equal(foes.length, 3); assert.ok(foes.every(u => !u.lesson && !u.gun), 'ordinary ones (not the slow lesson kind), no pistols');
  const card = MA.trialCard(); assert.equal(card.title, 'Three without a mark'); assert.deepEqual([card.have, card.need], [0, 3]);
  assert.match(words(drawn((c, w, h) => lessonCard(c, w, h, 40, { touch: false }))), /RUTH {2}· {2}TRIAL {2}· {2}THREE WITHOUT A MARK/);
  // All three down, clean, in 50 s: two strokes (under 45 is three).
  tick(50); for (const u of foes) emit('guardDown', u, p);
  assert.equal(MS.best.answer, 2, '50 s: two strokes');
  tick(0.2); throughFade(); tick(0.2);
  assert.equal(MS.run, null); assert.equal(story(), before, 'a Trial never changes the story');
  // A mark ends it, ungraded, with its own words.
  MA.startTrial('answer'); throughFade(); const f2 = G.ushers.filter(u => u.trial && !u.leaving); emit('guardDown', f2[0], p); emit('hurt', f2[1]);
  assert.equal(MS.run.done, true, 'a mark: over'); assert.equal(MS.last.how, 'fail'); assert.equal(MS.best.answer, 2);
  assert.ok(G.feed.some(f => /A mark\./.test(f.text)), JSON.stringify(G.feed.map(f => f.text))); tick(0.2); throughFade(); tick(0.2);
  // Again, quick and clean: 3. Then slower: still 3.
  MA.startTrial('answer'); throughFade(); for (const u of G.ushers.filter(u => u.trial && !u.leaving)) emit('guardDown', u, p);
  assert.equal(MS.best.answer, 3); tick(0.2); throughFade(); tick(0.2);
  MA.startTrial('answer'); throughFade(); tick(80); for (const u of G.ushers.filter(u => u.trial && !u.leaving)) emit('guardDown', u, p);
  assert.equal(MS.best.answer, 3, 'never lowered'); tick(0.2); throughFade(); tick(0.2);
  // Saved (the checkpoint's lt), read back by clean, resumed.
  const save = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
  assert.equal(save.lt, MA.masteryWord()); assert.equal(save.lt[ORDER.indexOf('answer')], '3');
  MA.initMastery(); assert.deepEqual(MS.best, {});
  MA.masteryBack(save); assert.equal(MS.best.answer, 3);
  fresh({ answer: 2 }); MA.masteryBack(save); assert.equal(MA.lessonsPage().find(r => r.id === 'answer').trial.best, 3, 'the page shows the best');
});

test('a knockout in a Trial costs nothing: the Trial ends ungraded, no strike, no trip home', () => {
  fresh({ answer: 2 });
  MA.startTrial('answer'); throughFade();
  const u = G.ushers.find(u => u.trial);
  assert.equal(MA.runSafe(u), true, 'its own Watcher');
  assert.equal(MA.runSafe({ kind: 'usher' }), false, 'not a real one');
  const ko = MA.runKO();
  assert.ok(ko > 0 && ko < 3); assert.equal(G.strikes, 0); assert.equal(MS.best.answer, undefined, 'ungraded');
  tick(0.2); throughFade(); tick(0.2); assert.equal(MS.run, null);
  // The story's playerKO takes this path (src/story.js).
  assert.match(readFileSync(new URL('../src/story.js', import.meta.url), 'utf8'), /runSafe\(by\)\) \{ p\.koStand = true; p\.ko = runKO\(\)/);
});

test('Trial "Between two ticks": two lesson Watchers inside Focus; out of the gap more than a second ends it', () => {
  fresh({ focus: 2 });
  MA.startTrial('focus'); throughFade();
  assert.equal(p.focus, 100, 'one full meter');
  const foes = G.ushers.filter(u => u.trial && !u.leaving);
  assert.equal(foes.length, 2); assert.ok(foes.every(u => u.lesson), 'lesson Watchers');
  p.focusOn = true; tick(1); p.focusOn = false; tick(0.6); assert.ok(MS.run && MS.run.T, 'half a second out: still on');
  p.focusOn = true; tick(0.2); emit('guardDown', foes[0], p); emit('guardDown', foes[1], p);
  assert.equal(MS.best.focus, 3);
  tick(0.2); throughFade(); tick(0.2);
  MA.startTrial('focus'); throughFade(); p.focusOn = true; tick(0.5); p.focusOn = false; tick(1.3);
  assert.equal(MS.run.done, true, 'out of the gap: over'); assert.equal(MS.best.focus, 3, 'nothing taken away');
  tick(0.2); throughFade(); tick(0.2); assert.equal(MS.run, null);
});

test('Trial "Tower to café": from the tower\'s foot, roofs only, under 30 s, graded by time; touching the street ends it', () => {
  fresh({ walls: 2 });
  const cafe = TR.cafeNear(); assert.ok(cafe, 'a café to run to');
  MA.startTrial('walls'); throughFade();
  assert.ok(Math.hypot(p.x - world.plaza.tower.x, p.y - world.plaza.tower.y) < 200, 'at the tower');
  assert.equal(G.goHere?.label, 'THE CAFÉ', 'the café marked in gold');
  p.roof = true; tick(12);
  p.x = cafe.x + cafe.pw / 2; p.y = cafe.y + cafe.ph / 2; tick(0.1);
  assert.equal(MS.best.walls, 3, 'under 20 s: three strokes');
  p.roof = false; tick(0.2); throughFade(); tick(0.2);
  MA.startTrial('walls'); throughFade();
  p.roof = true; tick(2); p.roof = false; tick(0.5);
  assert.equal(MS.run.done, true, 'the street touched: over'); assert.equal(MS.best.walls, 3);
  tick(0.2); throughFade(); tick(0.2); assert.equal(MS.run, null);
});

test('Max\'s Bets are armed from the page and settled by the next walk out: "Shoestring" and "Three blind corners"', () => {
  fresh({ voice: 3, chair: 2 });
  assert.equal(MA.trialWhyNot('voice'), '');
  const b = MA.startTrial('voice');
  assert.ok(b && MS.bet && MS.run === null, 'armed, not a run: the street goes on');
  assert.equal(MA.trialWhyNot('voice'), TXM.WHY.armed);
  assert.equal(MA.trialCard().bet, true); assert.match(words(drawn((c, w, h) => lessonCard(c, w, h, 40, { touch: false }))), /MAX {2}· {2}BET {2}· {2}SHOESTRING/);
  G.op.slack -= 15; tick(0.1);
  emit('out', G.residents[0]);
  assert.equal(MS.best.voice, 3, '15 spent: under 20'); assert.equal(MS.bet, null);
  MA.startTrial('voice'); G.op.slack -= 45; tick(0.1);
  assert.equal(MS.bet, null, 'over budget: off'); assert.equal(MS.best.voice, 3);
  // Three blind corners: three different cameras frozen before the next one is out, under 100. Each freeze is paid
  // for (FREEZE CAMERA, 20): three and nothing else is three strokes, a camera wasted two, more than that one.
  assert.ok(HK.HACKS.cam.cost * TR.BLIND.cams <= TR.BLIND.three, 'three cameras alone earn the top grade');
  const freeze = c => { G.op.slack -= HK.HACKS.cam.cost; tick(0.1); emit('hack', 'cam', c); };
  const cams = [{}, {}, {}];
  G.op.slack = 120; MA.startTrial('chair');
  freeze(cams[0]); freeze(cams[0]); freeze(cams[1]);
  emit('out', G.residents[0]);
  assert.equal(MS.best.chair, undefined, 'two cameras is not three'); assert.ok(G.feed.some(f => /Short of three/.test(f.text)), JSON.stringify(G.feed.map(f => f.text)));
  G.op.slack = 120; MA.startTrial('chair');
  freeze(cams[0]); freeze(cams[1]); freeze(cams[0]); freeze(cams[2]);
  emit('out', G.residents[0]);
  assert.equal(MS.best.chair, 2, 'a camera wasted (80): two strokes');
  G.op.slack = 120; MA.startTrial('chair');
  for (const c of cams) freeze(c);
  emit('out', G.residents[0]);
  assert.equal(MS.best.chair, 3, 'three cameras and nothing else (60): three strokes');
  G.op.slack = 120; MA.startTrial('chair');
  for (const c of cams) freeze(c);
  G.op.slack -= 40; tick(0.1);
  assert.equal(MS.bet, null, 'a hundred spent: off before anyone is out'); assert.ok(G.feed.some(f => /Too dear/.test(f.text)), JSON.stringify(G.feed.map(f => f.text)));
  // A Bet needs someone left to walk out, and Max on the line.
  G.freed = new Array(6).fill(0).map((_, i) => ({ id: 'r' + i })); assert.equal(MA.trialWhyNot('voice'), 'nobody left to walk out'); G.freed = [];
  MA.startTrial('voice'); assert.equal(MA.masteryRows()[0].name, TXM.RUN.dropBet); MA.masteryRows()[0].go(); assert.equal(MS.bet, null);
});

test('Trials are data: a later lesson adds its Trial (and its replay) in src/trials.js, and the page, runner and save take it', () => {
  fresh({ walls: 2 });
  DEFS.zz = { n: 99, teacher: 'ruth', steps: [{ id: 'a', goal: 'x', need: 1 }] };
  ORDER.push('zz');
  try {
    LS.done.zz = 2;
    TR.addTrial({ id: 'zz-trial', lesson: 'zz', kind: 'trial', place: 'here', window: 60,
      setup(T) { T.n = 0; }, tally: T => [T.n, 2],
      on: { landed(T, kind, counter, focus, target, api) { T.n++; if (T.n >= 2) api.pass(T); } }, grade: () => 3 });
    TXM.TRIAL_LINES['zz-trial'] = { title: 'A test trial', goal: 'Land two', intro: 'Two.', pass: 'Two.', fail: 'No.' };
    const row = MA.lessonsPage().find(r => r.id === 'zz');
    assert.equal(row.trial.title, 'A test trial'); assert.equal(row.replay, null, 'no REPLAYS entry: not replayed');
    TR.REPLAYS.zz = { place: 'here' };
    assert.equal(MA.lessonsPage().find(r => r.id === 'zz').replay.why, '');
    MA.startTrial('zz'); tick(0.1);
    emit('landed', 'jab', false, false, null); emit('landed', 'jab', false, false, null);
    assert.equal(MS.best.zz, 3);
    assert.equal(MA.masteryWord()[ORDER.indexOf('zz')], '3');
  } finally { delete DEFS.zz; ORDER.pop(); delete TR.TRIALS['zz-trial']; delete TR.REPLAYS.zz; delete TXM.TRIAL_LINES['zz-trial']; }
  tick(0.2);
});

test('Assist: timing assist and a slower world, both off by default; the timing assist doubles a lesson Watcher\'s wind-up only', () => {
  mem.clear(); forgetSettings();
  assert.equal(getSetting('assistTiming'), false); assert.equal(getSetting('assistSlow'), false);
  fresh();
  assert.equal(MA.worldRate(), 1, 'off: the City at full speed');
  setSetting('assistSlow', true); assert.equal(MA.worldRate(), MA.SLOW_WORLD); assert.ok(MA.SLOW_WORLD < 1 && MA.SLOW_WORLD >= 0.75);
  G.realm = 'real'; assert.equal(MA.worldRate(), 1, 'the Hall is not the City'); G.realm = 'sim';
  setSetting('assistSlow', false);
  // A lesson Watcher's blow: 0.5 s of its own. Plain, the lesson adds a little; with the timing assist, twice the lot.
  const u = { lesson: true, lessonSlow: 0 };
  const plain = 0.5 + lessonWind(u, 0.5);
  setSetting('assistTiming', true);
  assert.ok(Math.abs(0.5 + lessonWind(u, 0.5) - 2 * plain) < 1e-9, 'windup ×2 with the setting');
  setSetting('assistTiming', false);
  // (Changed on purpose, Batch J: no lesson takes it as help any more; a stray flag does nothing.)
  G.lessons.assist = true;
  assert.ok(Math.abs(0.5 + lessonWind(u, 0.5) - plain) < 1e-9, 'no help flag widens it');
  delete G.lessons.assist;
  assert.equal(LESSON.assist, 2);
  // Only lesson Watchers (never the Warden, never a real one): blow() asks lessonWind only for u.lesson.
  const fight = readFileSync(new URL('../src/mind/fight.js', import.meta.url), 'utf8');
  assert.match(fight, /if \(u\.lesson\) extra = lessonWind\(u, u\.atk\.t, extra\);/);
  // Taken at a lesson's third rung, it is for that lesson only: gone when the lesson ends.
  // (Changed on purpose, owner 2026-12-28: a lesson no longer offers it mid-lesson; Settings is the only way in.)
  assert.equal(LN.takeAssist, undefined, 'no mid-lesson offer');
  // Settings › PLAY: one reconciled row (no second "wider dodge window"), plus the slower world.
  const menu = readFileSync(new URL('../src/ui/menu.js', import.meta.url), 'utf8');
  assert.match(menu, /toggle\(ASSIST_ROWS\.timing\[0\], 'assistTiming', ASSIST_ROWS\.timing\[1\]\)/);
  assert.match(menu, /toggle\(ASSIST_ROWS\.slow\[0\], 'assistSlow', ASSIST_ROWS\.slow\[1\]\)/);
  assert.doesNotMatch(menu, /toggle\('Wider dodge window'/);
  assert.equal(TXM.ASSIST_ROWS.timing[0], 'Timing assist');
  // The world's step is scaled in the loop (src/main.js), the clock and the update alike.
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /const wdt = dt \* worldRate\(\);/); assert.match(main, /G\.t \+= wdt;/); assert.match(main, /else update\(wdt\);/);
});

test('field notes: each power row says "Learned with Ruth · |||" or "Not yet learned"', () => {
  fresh({ shoulder: 3, gap: 2, answer: 3, focus: 's' });
  assert.equal(MA.powerNote('Dodge'), 'Learned with Ruth · ||', 'the lower of its two lessons');
  assert.equal(MA.powerNote('Strike'), 'Learned with Ruth · |||');
  assert.equal(MA.powerNote('Roofs'), 'Not yet learned');
  assert.equal(MA.powerNote(1), 'Not yet learned', 'Focus skipped: not learned');
  assert.equal(MA.powerNote(2), DEFS.air ? 'Not yet learned' : '', 'a power with no lesson yet says nothing');
  G.rank = 1;
  const notes = JSON.stringify(notesFor(0));
  assert.ok(notes.includes('Learned with Ruth · ||') && notes.includes('Not yet learned'));
  LS.on = false; assert.equal(MA.powerNote('Dodge'), '', 'lessons off: no word');
});

test('old saves: no lt reads as untried, a bad one is dropped; a save from before lessons still fills the page', () => {
  const base = { v: 1, stage: 4, rank: 1, freed: '', tips: ['walls'], story: {} };
  assert.equal(CP.clean({ ...base }).lt, undefined);
  assert.equal(CP.clean({ ...base, lt: 'x9' }).lt, undefined);
  assert.equal(CP.clean({ ...base, lt: '0000003' }).lt, '0000003');
  fresh({}); MA.masteryBack(CP.clean({ ...base })); assert.deepEqual(MS.best, {});
  // From before lessons: lessonsBack works out what it proves; the page shows those, with their replays.
  LN.lessonsBack(CP.clean({ ...base })); MA.masteryBack(CP.clean({ ...base }));
  const rows = MA.lessonsPage();
  assert.ok(rows.some(r => r.id === 'shoulder' && r.state === 'learned' && r.replay));
  assert.ok(rows.some(r => r.id === 'focus' && r.state === 'skipped'), 'rank 1 without the lesson: skipped, replay any time');
  // An old save keeps loading whole (the field is optional).
  assert.ok(CP.clean(JSON.parse(JSON.stringify({ ...base, ls: 'T00003333' }))));
});

/* ---------- review fixes (Grok review of batchD3b) ---------- */

test('review H1: a replay started on a roof brings her back on that roof; none starts mid-climb or mid-air', () => {
  fresh({ gap: 2 });
  p.roof = true; p.roofHeight = 2; const at = { x: p.x, y: p.y };
  MA.startReplay('gap'); throughFade();
  assert.equal(p.roof, false, 'in the yard, on the ground');
  MA.leaveRun(); throughFade(); tick(0.2);
  assert.equal(MS.run, null);
  assert.ok(Math.hypot(p.x - at.x, p.y - at.y) < 2);
  assert.equal(p.roof, true, 'back on the roof'); assert.equal(p.roofHeight, 2);
  p.roof = false;
  for (const k of ['climb', 'leapPlan', 'vault', 'landing', 'dropFrom', 'dodge']) {
    fresh({ gap: 2 }); p[k] = { t: 0 };
    assert.equal(MA.replayWhyNot('gap'), TXM.WHY.moving, k); assert.equal(MA.trialWhyNot('focus'), TXM.WHY.notMet);
    p[k] = null;
  }
});

test('review H2: a run puts back cameras, TRACE and the line, Wanted, exact health, and drops an upload it started', () => {
  fresh({ gap: 2, voice: 3 });
  const cam = HK.CAMS[0];
  cam.frozen = 0; cam.spot = 0.2; DP.deep.trace = 12; DP.deep.shut = 0; G.heat.set('player', 5); p.hp = 70;
  const up0 = G.hacks.up = null;
  MA.startReplay('gap'); throughFade();
  // What a practice run could leave behind: a looped camera, a hot line, more Wanted, a patch-up, an upload in flight.
  cam.frozen = 18; cam.spot = 0; DP.deep.trace = 80; DP.deep.shut = 10; G.heat.set('player', 25); p.hp = 100;
  G.hacks.up = { id: 'cam', tg: cam, t: 0, dur: 0.6 };
  MA.leaveRun(); throughFade(); tick(0.2);
  assert.equal(cam.frozen, 0); assert.equal(cam.spot, 0.2); assert.equal(DP.deep.trace, 12); assert.equal(DP.deep.shut, 0);
  assert.equal(G.heat.get('player'), 5); assert.equal(p.hp, 70, 'exactly as she was (a free patch-up does not stay)');
  assert.equal(G.hacks.up, up0, 'the upload it started is dropped (land() cannot fire after)');
  // An upload already in flight before the run is the story's own: left alone.
  fresh({ gap: 2 }); const mine = G.hacks.up = { id: 'cam', tg: cam, t: 0, dur: 0.6 };
  MA.startReplay('gap'); throughFade(); MA.leaveRun(); throughFade(); tick(0.2);
  assert.equal(G.hacks.up, mine); G.hacks.up = null;
  // A voice replay (where she stands): the same.
  fresh({ voice: 3 }); p.hp = 60; G.heat.set('player', 3);
  MA.startReplay('voice'); tick(0.2); p.hp = 100; cam.frozen = 18; MA.leaveRun(); tick(0.2);
  assert.equal(p.hp, 60); assert.equal(cam.frozen, 0);
});

test('review H3: a Trial\'s Watchers are practice: no reinforcements, no friends join, anything real that slipped in is sent off and its host let go', () => {
  const agents = readFileSync(new URL('../src/agents.js', import.meta.url), 'utf8');
  assert.match(agents, /if \(f\.lesson \|\| f\.trial \|\| !live\(w\)/, 'woken friends do not join a Trial');
  assert.match(agents, /e\.leaving \|\| e\.lesson \|\| e\.trial\) return;/, 'camp fighters leave Trial Watchers alone');
  assert.match(agents, /!u\.lesson && !u\.trial && u\.target === p && Math\.hypot/, 'reinforce() is not put on by a Trial');
  fresh({ answer: 2 });
  MA.startTrial('answer'); throughFade();
  const host = G.residents.find(r => !r.bot && !r.awake && !r.kin);
  const real = ag.possess(host, p); real.spawnT = 0; real.target = null;      // (slipped in, not on her yet)
  MA.leaveRun(); throughFade(); tick(0.2);
  assert.ok(real.leaving && real.dying > 0, 'sent off');
  for (let i = 0; i < 40 && real.alive; i++) ag.updateGuard(real, 0.1);
  assert.equal(host.away, false, 'its host let go');
});

test('review H4: no Replay or Trial while a Bet is on (practice would count toward it)', () => {
  fresh({ voice: 3, gap: 2, answer: 2 });
  MA.startTrial('voice'); assert.ok(MS.bet);
  assert.equal(MA.replayWhyNot('gap'), TXM.WHY.betOn); assert.equal(MA.trialWhyNot('answer'), TXM.WHY.betOn);
  assert.equal(MA.startReplay('gap'), null);
  MA.leaveRun(); assert.equal(MS.bet, null); assert.equal(MA.replayWhyNot('gap'), '');
});

test('review M1: the slower world holds on Max\'s street feed too (the City is still running); only the Hall is full speed', () => {
  fresh(); setSetting('assistSlow', true);
  G.realm = 'real'; G.control = 'tick'; G.watch = { x: p.x, y: p.y };
  assert.equal(MA.worldRate(), MA.SLOW_WORLD, 'on his feed');
  G.watch = null; assert.equal(MA.worldRate(), 1, 'walking the Hall');
  G.realm = 'sim'; G.control = 'wren'; setSetting('assistSlow', false);
});

test('review: the whole saveable state (sleepers, politics, Wanted, TRACE, cameras) is the same before and after a replay and a Trial', () => {
  fresh({ gap: 2, answer: 2 });
  const full = () => { const s = CP.capture(); for (const k of ['at', 't', 'ls', 'lt', 'street', 'camp']) delete s[k]; return JSON.stringify({ s, heat: G.heat.get('player') || 0, trace: DP.deep.trace, shut: DP.deep.shut, cams: HK.CAMS.map(c => [c.frozen, c.spot]), hosts: G.residents.filter(r => r.away).length, hp: p.hp, roof: p.roof }); };
  const before = full();
  MA.startReplay('gap'); throughFade(); tick(3); emit('perfect'); emit('perfect'); tick(0.2); throughFade(); tick(0.2);
  assert.equal(full(), before, 'after a replay');
  MA.startTrial('answer'); throughFade(); tick(3);
  for (const u of G.ushers.filter(u => u.trial && !u.leaving)) emit('guardDown', u, p);
  tick(0.2); throughFade(); tick(0.2);
  assert.equal(full(), before, 'after a Trial');
});

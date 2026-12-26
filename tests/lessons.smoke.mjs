// The lessons played headlessly, on the real game logic (src/lessons.js, Batch D-1): node tests/lessons.smoke.mjs
// SEED=n picks the city's dice; SOLIDS=1 lays the street's furniture (the Quiet Yard must still be found). Each pass
// runs in a fresh process, so every one starts from New Game:
//   teach    New Game, "Teach me as I go", and a bot that does each lesson: the Quiet Yard, three clean dodges, two late
//            ones, the counter, combo and kick, the walls, Focus. A knockout in a lesson costs nothing. The saved
//            lessons read back exactly.
//   prove    New Game, "I've played games like this", the same bot: the card is never drawn, nobody is staged (no walk
//            to the yard, no Watcher sent for Focus: it watches a real fight), and a lesson whose move she has already
//            shown passes on its own.
//   skip     every lesson skipped the moment it starts (Backspace held, and the pause menu's row): the story goes on.
//   ignore   the lessons never done, only the story's own moves: nothing blocks. The fight's gate sends one more
//            Watcher, once; the walls and Focus run out their windows quietly.
//   resume   a save taken mid-lesson restarts that lesson (the earlier one stays learned); a save from before lessons
//            loads with what it proves.
// Batch D-2 adds the people and Max to teach, prove, skip and ignore: a conversation (L8), a wake and its defence (L9),
// the walk home (L10), the count (L13), Max's tour (L11), his chair after the meeting (L14) and a walk out together
// (L15).
// Batch D-3b adds the pass `mastery`: from a step-4 save, the LESSONS page refuses a replay while she is hunted, then
// replays L5 in the Quiet Yard (the bot dodges late), replays the skipped Focus lesson, tries Ruth's Trial "Three without
// a mark" (whatever the bot manages, it ends cleanly) and arms Max's Bet; the story is the same before and after each
// run, she is back where she stood, and the grades survive the save. The bot does each the right way (teach, prove), skips each as it starts (skip), or only plays the story
// (ignore: the gates pass by the story's own exits, the rest let go without blocking anything).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SEED = Number(process.env.SEED || 7) | 0;
const self = fileURLToPath(import.meta.url);
if (!process.env.PASS) {
  for (const pass of ['teach', 'prove', 'skip', 'ignore', 'resume', 'mastery']) {
    let out;
    try { out = execFileSync(process.execPath, [self], { env: { ...process.env, PASS: pass }, stdio: 'pipe' }).toString().trim(); }
    catch (err) { console.log(`${pass} FAILED\n` + String(err.stdout || '') + String(err.stderr || err).trim()); process.exit(1); }
    console.log(out);
  }
  console.log('ok');
  process.exit(0);
}

/* ---------- one pass, in a fresh city ---------- */

const PASS = process.env.PASS;
// Real Watchers turning up mid-lesson (later(): the pauses are measured, and only a long one is ended for the bot).
var STALL_HELP = 30, NOHELP = !!process.env.NOHELP, stalls = {}, helped = {};
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = SEED;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const errors = [];
console.error = (...a) => { errors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); };

const S = new URL('../src/', import.meta.url).href;
const { G, emit, listen } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, live } = await import(S + 'combat.js');
const { updateShots } = await import(S + 'guns.js');
const { initStory, updateStory, tickFade, switchControl } = await import(S + 'story.js');
const PE = await import(S + 'persuade.js');
const HK = await import(S + 'hacks.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const LN = await import(S + 'lessons.js');
const CV = await import(S + 'civic.js');
const { lessonCard } = await import(S + 'ui/lesson.js');
const { LS, startLessons, lessonsBack, quietYard, skipLesson, cardUp, lessonRows } = LN;
const MA = await import(S + 'mastery.js');
const MS = () => MA.MS;

world.gen(); G.view.w = 1000; G.view.h = 600;
if (process.env.SOLIDS) world.layStreetSolids();
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;

// A canvas that only measures: the card is drawn every frame, as the HUD would, to prove it never throws.
const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });

function update(dt) {
  const inSim = G.realm === 'sim';
  G.slow = inSim && (p.perfectT > 0 || p.focusOn) && !(p.ko > 0);
  G.ts += ((G.slow ? 0.22 : 1) - G.ts) * Math.min(1, dt * 12);
  const wdt = dt * G.ts;
  if (inSim) { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
  for (const r of G.residents) { if (r.dying) { r.dying += wdt * 1.2; if (r.dying >= 1) r.alive = false; continue; } ag.updateResident(r, wdt); physics(r, wdt); }
  for (const u of G.ushers) { ag.updateGuard(u, wdt); physics(u, wdt); }
  updateShots(wdt);
  ag.updateTally(wdt);
  updateStory(dt);
  for (const f of G.floaters) { if (f.t === 0) floated.push(f.text); f.t += dt; }
  G.floaters = G.floaters.filter(f => f.t < f.life);
  G.fx = G.fx.filter(f => (f.t += dt) < f.life);
  G.residents = G.residents.filter(r => r.alive); G.ushers = G.ushers.filter(u => u.alive); G.ents = G.ents.filter(e => e.alive);
}
const floated = [], fed = [];
function frame(dt = 1 / 30) {
  G.t += dt;
  tickFade(dt);
  if (G.hitstop > 0) G.hitstop -= dt;
  else if (G.dialog) updateDialog(); else update(dt);
  for (const f of G.feed) if (!fed.includes(f)) fed.push(f);
  lessonCard(ctx, 1280, 720, 60, { touch: false, still: true });
  for (const e of G.ents) if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) throw new Error('NaN position on ' + e.id);
  if (!(G.hitstop > 0)) endFrame();
}
const say = (...a) => console.log(...a);
const press = code => pressed.add(code);
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { if (each) each(i); frame(); } };
const until = (cond, secs, each) => { for (let i = 0; i < secs * 30 && !cond(); i++) { if (each) each(i); frame(); } return !!cond(); };
const readAll = () => { while (G.dialog && !G.dialog.options) { const d = G.dialog; G.dialog = null; d.onEnd && d.onEnd(); } };
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const clear = (x, y, r = 9) => world.walkPx(x - r, y - r) && world.walkPx(x + r, y - r) && world.walkPx(x - r, y + r) && world.walkPx(x + r, y + r);
function beside(e, d = 30) {
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, x = e.x + Math.cos(a) * d, y = e.y + Math.sin(a) * d; if (clear(x, y) && world.lineClear({ x, y }, e)) return { x, y }; }
  return { x: e.x, y: e.y };
}
// (I've played sends nobody: Focus is watched for in a real fight, so there any Watcher on her will do.)
const foe = () => G.ushers.find(u => (u.lesson || (PASS === 'prove' && u.target === p)) && u.alive && !u.dying && !u.leaving);
const act = () => LS.active?.id || null;
const why = () => JSON.stringify({ act: act(), last: LS.last, dialog: G.dialog?.speaker, beat: !!G.beat, fade: !!G.fade, stand: !!G.stand, ushers: G.ushers.filter(u => !u.leaving && u.alive).map(u => Math.round(Math.hypot(u.x - p.x, u.y - p.y))), follow: G.residents.some(r => r.follow && !r.out), ko: p.ko, ch: !!p.channel, banner: G.banner && G.t - G.banner.t0 < 6, auto: p.auto, away: p.away });
const calmly = () => { readAll(); quietStreet(); };
const quietStreet = () => { G.heat.clear(); for (const u of G.ushers) if (!u.lesson) u.leaving = true; p.hp = p.maxHp; p.body = 90; };
function roundTrip(where) {
  const s = capture(), back = clean(JSON.parse(JSON.stringify(s)));
  assert.equal(back.ls, s.ls, 'the lessons survive the save at ' + where);
  assert(JSON.stringify(s).length < 3000, 'still a small save at ' + where);
  return back;
}

// Straight to step 3 as Continue would bring her there (her front door, Ruth's speech already given), with lessons
// on as New Game would have them: the mode is this pass's answer to the question.
function toStage(stage, extra = {}) {
  const s = clean(capture());
  Object.assign(s, { stage, dreamed: true, ...extra });
  G.on.resume(s);
  return s;
}

/* ---------- the bot's hands ---------- */

// The fight, the right way: watch the shoulder. In L4 dodge early in the wind-up (a clean read); in L5 wait for the
// tell; in L6 answer in the gap, chain three, kick, then finish it.
let lastSpace = -9;
function fightWell(i) {
  const u = foe();
  if (!u) return;
  const d = Math.hypot(u.x - p.x, u.y - p.y);
  if (d > 70 && u.atk.phase === 'idle') put(p, beside(u, 40));
  const id = act(), win = u.atk.phase === 'windup' && u.target === p && d < 120;
  if (id === 'shoulder' && win && u.atk.t > 0.45 && G.t - lastSpace > 0.6) { press('Space'); lastSpace = G.t; return; }
  if ((id === 'gap' || id === 'answer' || id === 'focus') && win && d < 75 && u.atk.t < 0.3 && G.t - lastSpace > 0.6) { press('Space'); lastSpace = G.t; return; }
  if (id === 'focus' && LS.active.step === 2) return;           // waiting for the late dodge, not swinging
  if (id === 'answer' || id === 'focus' || !id) {
    if (p.counterT > 0 && i % 2 === 0) press('KeyJ');
    else if (id === 'answer' && LS.active.items.counter && !LS.active.items.combo && i % 6 === 0) press('KeyJ');
    else if (id === 'answer' && LS.active.items.combo && !LS.active.items.kick && i % 10 === 0) press('KeyK');
    else if ((id !== 'answer' || LS.active.step === 1 || !id) && i % 5 === 0) press('KeyJ');
  }
}
// Only the story's moves: strike whatever is nearest, never dodge.
function fightDumb(i) { const u = foe(); if (!u) return; if (Math.hypot(u.x - p.x, u.y - p.y) > 44) put(p, beside(u, 24)); if (i % 4 === 0) press('KeyJ'); }

/* ---------- the passes ---------- */

const yard = quietYard();
assert(Number.isFinite(yard.x) && world.walkPx(yard.x, yard.y), 'the Quiet Yard is somewhere she can stand');
const yardFound = !yard.fallback;

if (PASS === 'teach' || PASS === 'prove') {
  startLessons(PASS);
  assert.equal(capture().ls[0], PASS === 'teach' ? 'T' : 'P', 'the answer is saved');
  toStage(3); readAll();
  // (Continue brings her to her door; New Game's step 3 starts with Ruth's speech: either way the lesson takes it.)
  if (!act()) LN.beginFight();
  assert.equal(act(), 'shoulder', 'Read the shoulder starts the fight');
  const kills0 = G.usherKills;
  if (yardFound && PASS === 'teach') {
    assert.equal(LS.active.step, 0, 'first, round to the Quiet Yard');
    run(2); assert(!foe(), 'no Watcher until she is there');
    assert(LS.mark && /YARD/.test(LS.mark.label) && G.goHere === LS.mark, 'a gold "go here" at the yard, on the map too');
    put(p, yard); run(0.5);
  }
  assert.equal(LS.active.step, 1, 'at the yard: the dodge step'); assert(foe(), 'a lesson Watcher stepped out');
  // A knockout here is a stumble: up where she fell, nothing counted against her.
  const at = { x: p.x, y: p.y }, strikes = G.strikes;
  G.on.playerKO(foe()); assert(p.koStand, 'Ruth holds her line');
  run(2.5);
  assert.equal(G.stage, 3); assert.equal(G.strikes, strikes, 'no strike'); assert(!(p.ko > 0), 'up again');
  assert(Math.hypot(p.x - at.x, p.y - at.y) < 60, 'where she fell, not on her doorstep');
  assert(until(() => act() === 'gap', 90, fightWell), 'three clean dodges pass L4 (' + JSON.stringify({ n: LS.active?.n, m: LS.active?.misses }) + ')');
  roundTrip('L4');
  assert(until(() => act() === 'answer', 90, fightWell), 'two late dodges pass L5');
  assert(until(() => G.stage === 4, 120, fightWell), 'L6 answered and the Watcher beaten');
  say(`${PASS}: fight · shoulder ${LS.done.shoulder} gap ${LS.done.gap} answer ${LS.done.answer} · kills ${G.usherKills - kills0} · yard ${yardFound ? 'found' : 'fallback'}`);
  for (const id of LN.FIGHT) assert(LS.done[id] >= 1, id + ' passed');
  assert.deepEqual(LS.started.slice(0, 3), ['shoulder', 'gap', 'answer'], 'in order');
  roundTrip('L6');
  readAll(); quietStreet();
  // Step 4. I've played: she already climbed and leapt before the walls lesson could start: it passes on its own.
  // (Batch H: it waits for the first one out, or WALLS_AFTER seconds of step 4: here nobody is out yet, so it is waited
  // out, on a quiet street.)
  if (PASS === 'prove') for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) emit(k);
  assert(until(() => act() === 'walls' || LS.done.walls, 20 + LN.WALLS_AFTER, calmly), 'the walls lesson comes at a calm moment');
  if (PASS === 'teach') {
    assert.equal(act(), 'walls');
    run(1); for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) { emit(k); run(0.3); }
  }
  assert(LS.done.walls >= 1, 'walls passed'); assert(!act());
  // Focus: rank 1 (the first one out). Ruth comes at the next calm moment.
  G.rank = 1; quietStreet();
  assert(until(() => act() === 'focus', 20, calmly), 'Stand in the gap starts at a calm moment after rank 1');
  if (PASS === 'teach') assert(foe(), 'with a Watcher to practise on');
  else { assert(!foe(), "I've played: nobody is sent"); ag.spawnGuard(p); }
  let qd = 0;
  assert(until(() => !act(), 120, i => {
    const L = LS.active; if (!L) return;
    if (process.env.DEBUG && i % 30 === 0) say('focus step', L.step, 'n', L.n, 'spawns', L.spawns, 'focusOn', p.focusOn, Math.round(p.focus), 'foe', !!foe(), act());
    readAll();
    if (L.step === 0 && !p.focusOn && G.t - qd > 0.5) { press('KeyQ'); qd = G.t; return; }
    if (L.step === 1 && !p.focusOn && p.focus > 20 && G.t - qd > 0.5) { press('KeyQ'); qd = G.t; return; }
    if (L.step === 3 && G.t - qd > 0.5) { press('KeyQ'); qd = G.t; return; }
    if (PASS === 'prove' && !foe() && i % 60 === 0) ag.spawnGuard(p);       // the next real fight
    if (L.step === 1 || L.step === 2) fightWell(i);
    if (p.focus < 20 && L.step === 3) p.focus = 40;
  }), 'Focus: on, three blows, a late dodge, off');
  assert(LS.done.focus >= 1, 'Focus learned: ' + JSON.stringify(LS.last));
  assert(!G.ushers.some(u => u.lesson && u.lessonOf === 'focus' && !u.leaving), 'its Watcher leaves');
  quietStreet();
  const back = roundTrip('L12');
  say(`${PASS}: walls ${LS.done.walls} focus ${LS.done.focus} · saved ${back.ls} · card shown ${LS.cardShownT.toFixed(1)}s · floaters ${[...new Set(floated)].filter(t => /CLEAN|EARLY|HIT|COUNTER|FOCUS|BETWEEN/.test(t)).join(', ')}`);
  if (PASS === 'teach') assert(LS.cardShownT > 5, 'Teach me shows the card');
  else {
    // Hidden unless she stalls: the card may come up only for a lesson that climbed to rung 2 (graded 1).
    const stalled = Object.values(LS.done).some(g => g === 1);
    assert(LS.cardShownT === 0 || stalled, `I've played: the card stays down unless she stalls (${LS.cardShownT.toFixed(1)}s, ${JSON.stringify(LS.done)})`);
    assert.equal(LS.done.walls, 3, 'walls already known');
  }
}

if (PASS === 'skip') {
  startLessons('teach');
  toStage(3); readAll(); if (!act()) LN.beginFight();
  assert.equal(act(), 'shoulder');
  // Backspace held for a second skips (keys); the whole fight chain goes, the Watcher stays: the fight is still hers.
  keys.add('Backspace'); press('Backspace'); run(1.2); keys.delete('Backspace');
  assert(!act(), 'skipped');
  for (const id of LN.FIGHT) assert(LS.skipped.has(id), id + ' skipped');
  assert(until(() => G.stage === 4, 60, fightDumb), 'the story goes on: the Watcher beaten');
  readAll(); quietStreet();          // (the walls lesson waits WALLS_AFTER seconds of step 4 with nobody out: Batch H)
  assert(until(() => act() === 'walls', 20 + LN.WALLS_AFTER, calmly), 'walls: ' + why());
  // The pause menu's row (pad and glass).
  const row = lessonRows().find(r => r.name === 'Skip this lesson'); assert(row, 'the pause menu offers the skip'); row.go();
  assert(LS.skipped.has('walls'));
  G.rank = 1; quietStreet();
  assert(until(() => act() === 'focus', 20, calmly)); skipLesson();
  assert(LS.skipped.has('focus') && !G.ushers.some(u => u.lessonOf === 'focus' && !u.leaving), 'Focus skipped, its Watcher gone');
  const back = roundTrip('skips');
  for (const id of [...LN.FIGHT, 'walls', 'focus']) assert.equal(back.ls[1 + LN.ORDER.indexOf(id)], 's', id + ' saved as skipped');
  say(`skip: every lesson skipped, story on at step ${G.stage} · saved ${back.ls}`);
}

if (PASS === 'ignore') {
  startLessons('teach');
  toStage(3); readAll(); if (!act()) LN.beginFight();
  const k0 = G.usherKills;
  // Never goes round to the yard, never dodges: the Watcher comes anyway, and the gate sends one more, once.
  assert(until(() => G.stage === 4, 120, fightDumb), 'the story moves on');
  const kills = G.usherKills - k0;
  readAll(); run(0.2);
  assert(kills === 2, 'one extra Watcher, once: ' + kills);
  assert(!LS.done.shoulder && !LS.done.gap, 'not learned'); assert(LS.done.answer >= 1, 'the Watcher beaten is the answer');
  readAll(); quietStreet();          // (the walls lesson waits WALLS_AFTER seconds of step 4 with nobody out: Batch H)
  assert(until(() => act() === 'walls', 20 + LN.WALLS_AFTER, calmly), 'walls: ' + why());
  // (Its 180 s window stops while a real Watcher is on her (Batch E: src/lessons.js realFight). Standing still, as this
  // bot does, a Watcher that finds her near the end beats her down first, about 25 s more: SOLIDS=1 seed 3.)
  let held = 0;
  assert(until(() => !act(), 320, () => { readAll(); G.heat.clear(); p.body = 90; if (LS.active?.paused && LN.realFight()) held += 1 / 30; }), 'the walls lesson runs out its window');
  assert(held < 120, 'a real fight holds it, not for ever: ' + held.toFixed(1) + 's');
  assert(!LS.done.walls && !LS.skipped.has('walls'), 'unmet, quietly');
  G.rank = 1; quietStreet();
  assert(until(() => act() === 'focus', 20, calmly), 'focus: ' + JSON.stringify({ last: LS.last, dialog: !!G.dialog, beat: !!G.beat, fade: !!G.fade, reg: !!G.registrar, away: p.away, over: !!G.over, stand: !!G.stand, ushers: G.ushers.filter(u => !u.leaving).length, follow: G.residents.some(r => r.follow), ko: p.ko, ch: !!p.channel, banner: G.banner?.title, realm: G.realm, ctl: G.control, auto: p.auto }));
  assert(until(() => !act(), 260, () => { readAll(); p.body = 90; }), 'Focus runs out too, however often she is knocked down');
  assert.equal(G.stage, 4); assert(!LS.done.focus);
  say(`ignore: nothing blocked · ${kills} Watchers in the fight · strikes ${G.strikes} · saved ${roundTrip('ignore').ls}`);
}

if (PASS === 'resume') {
  startLessons('teach');
  toStage(3); readAll(); if (!act()) LN.beginFight();
  if (LS.active?.step === 0) { put(p, yard); run(0.5); }
  assert(until(() => act() === 'gap', 90, fightWell), 'L4 passed');
  run(0.5, fightWell);
  const save = clean(JSON.parse(JSON.stringify(capture())));
  assert.equal(save.ls[1 + LN.ORDER.indexOf('shoulder')] > '0', true, 'L4 is in the save');
  // Continue, in this city: the step is a fight, so it starts over; L4 stays learned, L5 starts again from nothing.
  G.on.resume(save); lessonsBack(save);
  assert.equal(act(), 'gap', 'L5 restarts'); assert.equal(LS.active.n, 0); assert(LS.done.shoulder >= 1);
  // A save from before the lessons (no ls): step 4 with someone out and rank 1. The fight and the walls count as
  // learned; Focus works, and is marked skipped (a replay comes with the Lessons page).
  const old = { ...save, stage: 4, rank: 1, freed: [{ id: 'r3', role: '' }] }; delete old.ls;
  G.on.resume(old); lessonsBack(old);
  assert(LN.FIGHT.every(id => LS.done[id]) && LS.done.walls && LS.skipped.has('focus'), 'an old save is read for what it proves');
  assert(!act()); run(8, readAll); assert(!act(), 'and nothing it proves is taught again');
  say(`resume: L5 restarts after a reload, L4 kept · an old save loads as ${LN.lessonsWord()}`);
}

/* ---------- Batch D-2: the people and Max ---------- */

if (PASS === 'mastery') {
  startLessons('teach');
  const s0 = clean(capture());
  const old = { ...s0, stage: 4, rank: 1, freed: [{ id: 'r3', role: '' }] }; delete old.ls;
  G.on.resume(old); lessonsBack(old); MA.masteryBack(old);
  readAll(); calmly(); run(1, calmly);
  assert(MA.pageOn(), 'the LESSONS page is there');
  // (Hack time refills as the minutes pass, run or not: what a run spends comes back, so it is left out of the story.)
  const story = () => { const c = capture(); for (const k of ['at', 't', 'ls', 'lt', 'street', 'camp', 'p', 'sl', 'lk', 'visits']) delete c[k]; delete c.op.slack; return JSON.stringify(c); };
  const item = (id, what) => MA.pageItems().find(i => i.row.id === id && i.what === what);
  // Hunted: not now.
  const real = ag.spawnGuard(p); real.spawnT = 0;
  G.help = true; assert.equal(MA.pageAct(item('gap', 'replay')), false, 'refused while hunted'); assert(G.help && MS().msg, 'the notes say why');
  real.leaving = true; real.alive = false; G.help = false; quietStreet(); run(12, calmly);      // (the story's own lines for this step come first)
  // L5 again, in the yard: late dodges.
  const before = story(), at = { x: p.x, y: p.y }, kills0 = G.usherKills;
  assert(MA.pageAct(item('gap', 'replay')), 'a replay of L5: ' + item('gap', 'replay').why);
  assert(until(() => act() === 'gap', 4), 'after a short fade, L5 runs');
  if (yardFound) assert(Math.hypot(p.x - yard.x, p.y - yard.y) < 60, 'in the Quiet Yard');
  assert(until(() => !act(), 120, fightWell), 'L5 replayed: ' + why());
  assert(until(() => !MS().run, 5), 'and back');
  assert(Math.hypot(p.x - at.x, p.y - at.y) < 2, 'where she stood');
  assert.equal(story(), before, 'the story is unchanged by the replay');
  assert(LS.done.gap >= 2, 'its grade can only rise: ' + LS.done.gap);
  // Focus, skipped in the old save: replayed, learned.
  quietStreet(); run(1, calmly);
  assert(MA.pageAct(item('focus', 'replay')), 'Focus replay: ' + item('focus', 'replay').why);
  assert(until(() => act() === 'focus', 4));
  let qd = 0;
  until(() => !act(), 120, i => {
    const L = LS.active; if (!L) return;
    if (L.step === 0 && !p.focusOn && G.t - qd > 0.5) { press('KeyQ'); qd = G.t; return; }
    if (L.step === 1 && !p.focusOn && p.focus > 20 && G.t - qd > 0.5) { press('KeyQ'); qd = G.t; return; }
    if (L.step === 3 && G.t - qd > 0.5) { press('KeyQ'); qd = G.t; return; }
    if (L.step === 1 || L.step === 2) fightWell(i);
    if (p.focus < 20 && L.step === 3) p.focus = 40;
  });
  assert(until(() => !MS().run, 5));
  assert.equal(story(), before, 'unchanged by the Focus replay');
  assert(LS.done.focus >= 1 && !LS.skipped.has('focus'), 'Focus learned on replay: ' + JSON.stringify(LS.last));
  // Ruth's Trial: three ordinary Watchers. However it goes, it ends, and nothing in the story moved.
  quietStreet(); run(1, calmly);
  assert(MA.pageAct(item('answer', 'trial')), 'the Trial: ' + item('answer', 'trial').why);
  assert(until(() => MS().run && MS().run.phase === 'on', 4));
  assert.equal(G.ushers.filter(u => u.trial && !u.leaving).length, 3, 'three of them');
  const tfoe = () => G.ushers.find(u => u.trial && u.alive && !u.dying && !u.leaving);
  until(() => !MS().run || MS().run.phase === 'out', 240, i => {
    const u = tfoe(); if (!u) return;
    const d = Math.hypot(u.x - p.x, u.y - p.y);
    if (d > 70 && u.atk.phase === 'idle') put(p, beside(u, 40));
    if (u.atk.phase === 'windup' && d < 75 && u.atk.t < 0.3 && G.t - lastSpace > 0.6) { press('Space'); lastSpace = G.t; return; }
    if (p.counterT > 0 || i % 5 === 0) press('KeyJ');
  });
  assert(until(() => !MS().run, 6), 'the Trial ends: ' + JSON.stringify(MS().last));
  const trial = MS().last?.how;
  assert(Math.hypot(p.x - at.x, p.y - at.y) < 2, 'back where she stood');
  assert.equal(story(), before, 'unchanged by the Trial');
  assert(!G.ushers.some(u => (u.trial || u.lesson) && u.alive && !u.leaving), 'its Watchers go');
  // Max's Bet: armed, called off from the pause menu.
  assert(MA.pageAct(item('voice', 'trial')) || !item('voice', 'trial'), 'Shoestring armed');
  if (MS().bet) { MA.masteryRows()[0].go(); assert(!MS().bet, 'called off'); }
  const best = MS().best.answer || 0;
  const back = clean(JSON.parse(JSON.stringify(capture())));
  MA.masteryBack(back);
  assert.equal(MS().best.answer || 0, best, 'the Trial\'s best survives the save');
  say(`mastery: gap ${LS.done.gap} · focus ${LS.done.focus} · trial ${trial} best ${best} · lt ${back.lt || '-'} · kills kept ${G.usherKills === kills0}`);
}

if (PASS !== 'resume' && PASS !== 'mastery') people(PASS);

function listenOnce(name, fn) { let on = true; listen(name, (...a) => { if (on) { on = false; fn(...a); } }); }
function people(mode) {
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const exit = PE.exitPoint();
  const doIt = mode === 'teach' || mode === 'prove';
  const shown0 = LS.cardShownT;
  const sleepers = () => G.residents.filter(r => live(r) && !r.bot && !r.kin && !r.authored && !r.awake && !r.out && !r.away && r.doubt !== undefined && !(r.shutT > 0));
  const opt = re => G.dialog?.options?.find(o => re.test(o.label) && !o.disabled);
  const skipNow = id => { if (mode === 'skip') { assert(until(() => act() === id, 40, calmly), id + ' starts: ' + why()); skipLesson(); assert(LS.skipped.has(id), id + ' skipped'); } };
  // Talk to someone, as E beside them would (Control's notice about them, if any, is set aside first).
  function talk(a) {
    readAll(); quietStreet();
    put(a, beside(p, 26)); a.act = { type: 'idle', t: 9 }; a.path = null; a.stun = 0;
    PE.residentMenu(a);
    if (opt(/^Talk about something else$/)) opt(/^Talk about something else$/).fn();
    while (G.dialog && !G.dialog.options) { const d = G.dialog; G.dialog = null; d.onEnd && d.onEnd(); }
    return G.dialog;
  }
  function convince(a) {
    // (Ignored or skipped: she still talks to them, as the story needs; then they come round some other way.)
    if (!doIt) { talk(a); if (mode === 'skip' && act() === 'listen') skipLesson(); G.dialog = null; PE.addDoubt(a, 3 - a.doubt, 'was talked round'); return; }
    a.doubt = 2; a.argued = false; a.patience = 3;
    talk(a);
    if (mode === 'teach' && act() === 'listen') assert(G.dialog.card?.lesson && G.dialog.options.some(o => o.lesson), 'Ruth on the card, a row marked');
    if (mode === 'prove') assert(!G.dialog.card?.lesson, "I've played: the card is the game's own");
    opt(/^Make your case/).fn();
    // The line that answers what they just said (what she reads in their greeting): src/persuade.js LINK.
    const strong = PE.LINK[G.dialog.pages[G.dialog.idx]];
    const o = G.dialog.options.find(x => x.label === strong) || G.dialog.options.find(x => x.lesson);
    assert(o, 'the line that answers them: ' + G.dialog.pages.join(' | '));
    o.fn(); G.dialog = null;
    assert.equal(a.doubt, 3, a.name + ' convinced');
  }
  // (The street is not scripted: a grip can still put them back. Then, as a player would, talk them round again.)
  function wakeAndDefend(a) {
    for (let go = 0; go < 3; go++) { if (wakeOnce(a)) return; if (process.env.DEBUG) say('   put back: again', a.name, a.doubt); convince(a); }
    assert(a.steady, a.name + ' steady');
  }
  function wakeOnce(a) {
    talk(a);
    const w = opt(/^Wake them/); assert(w, 'a wake on offer: ' + G.dialog?.options.map(o => o.label + ' (' + o.note + ')').join(' | '));
    w.fn();
    if (mode === 'skip' && act() === 'stand') skipLesson();
    assert(until(() => G.stand || !p.channel, 4), 'the wake takes');
    assert(G.stand && G.stand.who === a, 'a stand: ' + why());
    assert(until(() => !G.stand, 150, i => {
      readAll(); p.hp = Math.max(p.hp, 40);
      const fs = G.ushers.filter(u => live(u) && !u.leaving && (u.target === a || u.target === p));
      const u = fs.reduce((b, e) => (!b || dist(e, a) < dist(b, a) ? e : b), null);
      if (u) { if (dist(p, u) > 44) put(p, beside(u, 24)); if (i % 4 === 0) press('KeyJ'); }
      else if (dist(p, a) > 60) put(p, beside(a, 30));
    }), 'the wave is beaten');
    if (process.env.DEBUG && !a.steady) say('   not steady:', JSON.stringify({ awake: a.awake, dazed: a.dazed, alive: a.alive, out: a.out, doubt: a.doubt, steady: a.steady, dying: a.dying, banner: G.banner?.title, feed: fed.slice(-6) }));
    return a.steady;
  }
  function walkOut(a, hand) {
    readAll(); quietStreet();
    if (hand) {
      talk(a); const h = opt(/^(Hold their hand|Take his hand)/); assert(h, 'their hand: ' + G.dialog?.options.map(o => o.label).join(' | '));
      if (mode === 'teach') assert(h.lesson, 'Ruth marks the hand'); h.fn(); G.dialog = null;
    }
    put(p, beside(exit, 24)); put(a, exit);
    assert(until(() => a.out, 8, () => { readAll(); quietStreet(); }), a.name + ' out');
  }

  // 1. The first conversation, wake and walk out (L8, L9, L10).
  put(p, { x: home.door.x, y: home.door.y + 6 });
  readAll(); quietStreet(); run(1, calmly);
  const a = sleepers().sort((x, y) => dist(x, p) - dist(y, p))[0];
  assert(a, 'someone to talk to');
  convince(a);
  if (mode !== 'skip') assert(LS.done.listen >= 1, 'Listen passed: ' + JSON.stringify(LS.last));
  if (mode === 'teach') assert.equal(LS.done.listen, 3, 'the right line first time: three strokes');
  wakeAndDefend(a);
  if (mode === 'skip') { assert(LS.skipped.has('listen') && LS.skipped.has('stand')); assert.equal(act(), 'home'); skipLesson(); }
  else assert(LS.done.stand >= 1 || (mode === 'ignore' && !LS.skipped.has('stand')), 'Stand over them: ' + JSON.stringify(LS.last));
  if (mode === 'teach' || mode === 'prove') assert(LS.done.stand >= 1, 'stand passed');
  if (mode === 'teach' || mode === 'ignore') assert.equal(act(), 'home', 'the walk home is on');
  walkOut(a, doIt);
  assert.equal(G.freed.length, 1);
  if (mode !== 'skip') assert(LS.done.home >= 1, 'Walk them home passed (a gate: the first one out)');
  if (mode === 'teach') assert.equal(LS.done.home, 3, 'hand in hand, no help needed');
  roundTrip('L10');

  // 2. The count comes after the first one out (L13). Max's tour (L11) waits for it, at the next calm moment.
  quietStreet();
  if (mode === 'skip') skipNow('count');
  else {
    assert(until(() => act() === 'count', 40, () => { readAll(); quietStreet(); }), 'the count, as a lesson: ' + why());
    const hide = () => { readAll(); G.heat.clear(); if (doIt) G.scramble = 2; };      // (as Max's ring does: nobody can count her)
    assert(until(() => !G.beat, 40, hide), 'the count runs out');
    if (doIt) assert(LS.done.count >= 2, 'unseen: learned (' + JSON.stringify(LS.last) + ')');
    else assert(!act() || act() !== 'count', 'ignored, it is over with the count');
  }
  G.scramble = 0;
  if (mode === 'skip') skipNow('voice');
  else {
    assert(until(() => act() === 'voice', 40, calmly), 'Max\'s tour at a calm moment: ' + why());
    if (doIt) {
      run(0.5, calmly);
      let tries = 0;
      assert(until(() => LS.active?.id !== 'voice' || LS.active.step === 1, 12, i => {
        calmly();
        if (i % 20 === 0) { if (tries++ && HK.CAMS.length) { const c = HK.CAMS.reduce((b, e) => (!b || dist(e, p) < dist(b, p) ? e : b), null); put(p, beside(c, 40)); } press('Digit1'); }
      }), 'asked Max for hack 1');
      if (mode === 'prove') { p.hp = p.maxHp * 0.3; G.tick.offerT = 0; }
      assert(until(() => G.tick.offer, 15, () => { readAll(); G.heat.clear(); if (mode === 'prove') p.hp = Math.min(p.hp, p.maxHp * 0.3); }), 'his offer comes');
      if (mode === 'teach') assert.equal(G.tick.offer.cost, 0, 'first one on him');
      press('KeyY'); run(0.2);
      assert(LS.done.voice >= 1, 'The voice in your ear passed: ' + JSON.stringify(LS.last));
    } else {
      assert(until(() => act() !== 'voice', 140, () => { readAll(); quietStreet(); }), 'ignored, the tour lets go');
      assert(!LS.done.voice);
    }
  }
  quietStreet();

  // 3. Meeting Max at his console: his chair (L14).
  readAll(); quietStreet(); run(1, calmly);
  G.fade = { t: 0, dur: 1.2, to: 'real', done: false };
  assert(until(() => G.realm === 'real' && !G.fade, 4), 'logged out');
  G.on.meetArgus(); readAll();
  assert(G.story.metArgus, 'met Max');
  if (mode === 'skip') { assert.equal(act(), 'chair'); skipLesson(); }
  if (doIt || mode === 'skip') {
    run(1.6); G.on.login();
    assert(until(() => G.realm === 'sim' && !G.fade, 4), 'back in');
  }
  if (doIt) {
    if (mode === 'teach') assert.equal(LS.active?.def.steps[LS.active.step].id, 'switch', 'in again: now Tab');
    quietStreet(); G.swapCd = 0; run(0.3, calmly);
    switchControl();
    assert(G.control === 'tick' && G.watch, 'playing Max, on his line: ' + JSON.stringify(G.nope));
    if (mode === 'teach') assert(cardUp(), 'the card is on his feed');
    keys.add('KeyD'); run(0.8); keys.delete('KeyD');
    until(() => !(G.hacks.cool.cam > 0), 10);             // (the camera her tour froze may still be cooling)
    press('Digit1'); run(1.2);
    press('KeyF'); run(0.3);
    assert(G.control === 'tick' && !G.watch, 'on his feet in the Hall');
    press('Escape'); run(0.3);
    assert(G.control === 'wren' && G.realm === 'sim', 'Iris again');
    if (mode === 'teach') assert(LS.done.chair >= 1, "Max's chair passed: " + JSON.stringify({ last: LS.last, act: act(), step: LS.active?.step }));
    if (mode === 'prove') assert(LS.done.chair >= 1 || HK.CAMS.every(c => dist(c, p) > HK.HK.reach), "I've played: passed on what she did");
  } else if (mode === 'ignore') {
    assert.equal(act(), 'chair');
    assert(until(() => act() !== 'chair', 320, readAll), 'ignored, the chair lets go');
    assert(!LS.done.chair); G.on.login(); assert(until(() => G.realm === 'sim' && !G.fade, 4), 'back in');
  }
  quietStreet();

  // 4. A walk out after the meeting: together (L15). (Well away from the tower: by the tower they are out at once.)
  put(p, { x: home.door.x, y: home.door.y + 6 });
  readAll(); run(1, calmly);
  const b = sleepers().sort((x, y) => dist(x, p) - dist(y, p))[0];
  assert(b, 'someone else to free');
  convince(b);
  wakeAndDefend(b);
  if (mode === 'skip') { assert.equal(act(), 'together'); skipLesson(); }
  else {
    assert.equal(act(), 'together', 'walk them out, together: ' + why());
    if (doIt) {
      G.op.slack = G.op.slackMax; readAll(); quietStreet(); run(0.3, calmly); put(p, beside(b, 30));
      if (process.env.DEBUG) listenOnce('asked', (n, ask) => say('   asked', n, JSON.stringify({ no: ask.no, id: ask.id })));
      press('Digit5');
      assert(until(() => LS.done.together, 3, () => { readAll(); quietStreet(); }), 'MASK on 5: learned ' + JSON.stringify({ act: act(), last: LS.last, feed: fed.slice(-3) }));
    }
  }
  walkOut(b, false);
  assert.equal(G.freed.length, 2);
  if (mode === 'ignore') assert(LS.met.has('together'), 'out alone: met, not learned');

  const back = roundTrip('D-2');
  const word = id => back.ls[1 + LN.ORDER.indexOf(id)];
  const d2 = ['listen', 'stand', 'home', 'voice', 'count', 'chair', 'together'];
  say(`${mode}: people · ${d2.map(id => id + ' ' + word(id)).join(' · ')} · card shown ${(LS.cardShownT - shown0).toFixed(1)}s`);
  if (mode === 'teach') { for (const id of d2) assert(LS.done[id] >= 1, id + ' learned'); assert(LS.cardShownT - shown0 > 5); }
  if (mode === 'prove') { for (const id of d2) assert(LS.done[id] >= 1 || id === 'chair', id + ' passed on her own play'); assert(LS.cardShownT - shown0 === 0 || Object.values(LS.done).some(g => g === 1), "I've played: no card unless she stalls"); }
  if (mode === 'skip') for (const id of d2) assert.equal(word(id), 's', id + ' saved as skipped');
  if (mode === 'ignore') { assert(LS.done.listen >= 1 && LS.done.home >= 1, 'the gates passed by the story'); for (const id of ['voice', 'chair', 'together']) assert(!LS.done[id], id + ' never learned'); }

  later(mode, { talk, convince, wakeOnce, walkOut, sleepers, dist });
}

/* ---------- Batch D-3a: the later powers, the set pieces, the micro-lessons ---------- */

// teach / prove: the bot does each (a flying kick off a dodge, the wall kick, a palm held and let go, Stop then blows,
// the seam touched, the Caller downed before it calls, the Bulwark kicked down, hack four at a notice, a touch, a shot,
// the fighters called, the camp opened). skip: each skipped as it starts. ignore: each starts and is left alone; a
// window is run to its last seconds rather than sat through (the D-1 ignore pass already sits through two whole windows).
function later(mode, h) {
  const doIt = mode === 'teach' || mode === 'prove', shown0 = LS.cardShownT, at0 = Object.keys(LS.done).length, dist = h.dist;
  const how = {};
  const D3 = ['seam', 'air', 'wall', 'traffic', 'shout', 'palm', 'heavy', 'hand', 'notice', 'touch', 'pistol', 'fighters', 'camp', 'scripts'];
  const settled = id => LS.done[id] || LS.skipped.has(id) || LS.met.has(id);
  const face = (u) => { p.facing = Math.atan2(u.y - p.y, u.x - p.x); };
  // Ignored: started, then its window run down to its last seconds (or its story moment let go).
  function ignoreIt(id) {
    const L = LS.active; assert.equal(L?.id, id, id + ' started: ' + why());
    if (L.def.window) L.t = L.def.window * (LS.mode === 'prove' ? 3 : 1) - 1;
    assert(until(() => act() !== id, 30, () => { readAll(); quietStreet(); }), id + ' lets go');
    assert(!LS.done[id], id + ' not learned');
  }
  // A lesson at a calm moment: wait for it, then do it (or skip, or leave it).
  function calmOne(id, doFn, secs = 60) {
    quietStreet();
    LS.practiceT = -1e9;          // (the practice fights' spacing is tested in lessons-d3fix; here they come in turn)
    if (!until(() => act() === id || LS.done[id], 40, calmly) && process.env.DEBUG) say('DBG', id, JSON.stringify({ when: LN.DEFS[id]?.when?.(), freed: G.freed.map(r => [r.role, r.idle]), banner: G.banner?.title, bt: G.t - (G.banner?.t0 ?? 0), q: G.realm, c: G.control, practice: LS.practiceT, busy: LS.busy, gap: G.t - (LS.endT ?? 0) }));
    assert(act() === id || LS.done[id], id + ' at a calm moment: ' + why());
    if (LS.done[id]) { how[id] = 'known'; return; }
    if (mode === 'skip') { skipLesson(); assert(LS.skipped.has(id)); how[id] = 's'; return; }
    if (mode === 'ignore') { ignoreIt(id); how[id] = 'm'; return; }
    // A real Watcher turning up mid-lesson pauses it (src/lessons.js realFight) until it is dealt with. The bot does
    // not fight it: the pause is measured (STALLS=1 prints it; tools/ux/stalls.mjs runs the seeds), and only a pause
    // longer than STALL_HELP seconds is ended for it (the Watcher sent off), as a player would have dealt with it.
    // NOHELP=1: never helped, for the measurement.
    let paused = 0;
    const stall = () => {
      if (mode === 'prove' || !(LS.active?.id === id && LS.active.paused && LN.realFight())) { paused = 0; return; }
      paused += 1 / 30; stalls[id] = (stalls[id] || 0) + 1 / 30;
      if (!NOHELP && paused > STALL_HELP) { paused = 0; helped[id] = (helped[id] || 0) + 1; G.heat.clear(); for (const u of G.ushers) if (!u.lesson && !u.trial) u.leaving = true; }
    };
    assert(until(() => act() !== id, secs + (NOHELP ? 600 : STALL_HELP * 2), i => { readAll(); stall(); doFn(i); }), id + ' done: ' + JSON.stringify({ step: LS.active?.step, n: LS.active?.n, rung: LS.active?.rung }));
    assert(LS.done[id] >= 1, id + ' learned: ' + JSON.stringify(LS.last));
    how[id] = LS.done[id];
  }
  // Someone to practise on: the lesson's own (teach), or the next real Watcher (I've played sends nobody).
  const mark = () => G.ushers.find(u => (u.lesson || mode === 'prove') && live(u) && !u.leaving);
  // (Unarmed: a pistol taken in the middle of one lesson is the pistol's lesson, which has its own turn below.)
  const sparrer = () => { const u = ag.spawnGuard(p); u.spawnT = 0; u.gun = false; return u; };
  function sparring(i) { if (mode === 'prove' && !mark() && i % 30 === 0) sparrer(); p.hp = Math.max(p.hp, 60); p.body = 90; }
  function closeTo(u, d = 34) { if (dist(u, p) > d + 12 || dist(u, p) < d - 12) put(p, beside(u, d)); face(u); }

  // 1. The seam run (L19): Control's second set piece, after the second one out.
  readAll(); quietStreet();
  const ran = until(() => act() === 'seam' || settled('seam'), 60, () => { readAll(); quietStreet(); });
  if (ran && act() === 'seam') {
    if (mode === 'skip') { skipLesson(); assert(until(() => !G.beat, 80, () => { readAll(); quietStreet(); }), 'the run plays out on its own'); }
    else if (doIt) { const s = G.beat.at; put(p, beside(s, 20)); assert(until(() => act() !== 'seam', 6, readAll), 'touched the seam'); assert(LS.done.seam >= 2, 'seam learned'); }
    else assert(until(() => act() !== 'seam', 80, () => { readAll(); quietStreet(); }), 'the seam sews shut: ' + why());
    how.seam = LS.done.seam || (LS.skipped.has('seam') ? 's' : LS.met.has('seam') ? 'm' : '?');
  } else how.seam = 'no run';
  if (mode === 'ignore' && how.seam !== 'no run') assert(LS.met.has('seam'), 'sewn shut: met');
  readAll(); quietStreet(); run(1, calmly);

  // 2. Rank 2: Off the ground, Off the wall, Over the traffic (each after its own banner).
  G.rank = Math.max(G.rank, 2); G.story.rank2 = Math.max(G.story.rank2 | 0, 2);
  let kd = -9;
  calmOne('air', i => {
    sparring(i);
    const u = mark(); if (!u) return;
    closeTo(u, 34);
    if (p.dodge && !p.dodge.leap) { press('KeyJ'); return; }
    if (G.t - kd > 0.9 && p.atk.phase === 'idle' && !p.dodge) { press('Space'); kd = G.t; }
  });
  let wallReal = false;
  calmOne('wall', () => {
    const y = quietYard();
    if (y.wall && !wallReal && G.t - kd > 1) {
      // A step out from the face, square to it: dodge straight in.
      kd = G.t; const ux = (y.x - y.wall.x) / 16, uy = (y.y - y.wall.y) / 16;
      put(p, { x: y.wall.x + ux * 3, y: y.wall.y + uy * 3 }); p.facing = Math.atan2(-uy, -ux); press('Space');
      run(0.05); if (p.wallRun || LS.done.wall) wallReal = true;
    } else if (G.t - kd > 4) emit('wallKick');                    // (no wall face found on this layout)
  });
  calmOne('traffic', () => emit('vault', { len: 2.4 * world.T }));      // (the default smoke has no traffic running)
  if (mode === 'teach' && how.wall !== 'known') say(`   wall kick: ${wallReal ? 'dodged into the yard wall' : 'no face to dodge at: the event sent'}`);

  // 3. The first Caller (L20) and the first Bulwark (L22): sent at her as a stand would send them.
  for (const [id, variant, key] of [['shout', 'caller', 'KeyJ'], ['heavy', 'bulwark', 'KeyK']]) {
    readAll(); quietStreet(); run(0.5, readAll);
    const u = ag.spawnGuard(p, { variant }); u.spawnT = 0; put(u, beside(p, 60));
    if (mode !== 'prove') assert.equal(act(), id, id + ' starts with the first ' + variant);
    if (mode === 'skip') { skipLesson(); how[id] = 's'; }
    else if (doIt) {
      assert(until(() => !live(u) || u.leaving, 40, i => { readAll(); p.hp = Math.max(p.hp, 60); closeTo(u, 30); if (i % 5 === 0) press(key); }), variant + ' downed');
      run(0.3, readAll);
      assert(LS.done[id] >= 1, id + ' learned: ' + JSON.stringify({ last: LS.last, calls: u.calls, act: act() }));
      how[id] = LS.done[id];
    } else { u.leaving = true; assert(until(() => act() !== id, 20, () => { readAll(); quietStreet(); }), id + ' stands aside'); assert(!LS.done[id] && !LS.met.has(id), id + ' comes back with the next'); how[id] = '0'; }
  }

  // 4. Rank 3: Push the coat. Rank 4: Hold up a hand.
  G.rank = Math.max(G.rank, 3);
  let jd = -9;
  calmOne('palm', i => {
    sparring(i);
    const u = mark(); if (!u) return;
    closeTo(u, 34);
    if (!keys.has('KeyJ') && G.t - jd > 1.2 && p.atk.phase === 'idle') { keys.add('KeyJ'); press('KeyJ'); jd = G.t; }
    else if (keys.has('KeyJ') && G.t - jd > 0.75) keys.delete('KeyJ');
  });
  keys.delete('KeyJ');
  G.rank = Math.max(G.rank, 4);
  calmOne('hand', i => {
    sparring(i); if (mode === 'prove' && i % 30 === 15 && G.ushers.filter(u => live(u) && !u.leaving).length < 2) sparrer();
    const us = G.ushers.filter(u => (u.lesson || mode === 'prove') && live(u) && !u.leaving);
    if (us.length < 2) return;
    us.forEach((u, k) => put(u, { x: p.x + (k ? -40 : 40), y: p.y }));
    if (!(G.hold > 0) && !(p.stopCd > 0)) press('KeyF');
    else if (G.hold > 0) { face(us[0]); if (i % 4 === 0) press('KeyJ'); }
    else if (p.stopCd > 0) p.stopCd = Math.min(p.stopCd, 1);            // (forty seconds is a long wait for a bot)
  }, 90);

  // 5. Rewrite the notice (L24): one of Control's notices made changeable, then hack four near it.
  G.civic.areas[0].phase = CV.WARN; G.civic.areas[0].fixed = false;
  calmOne('notice', () => {
    const n = CV.liveNotices()[0]; if (!n) return;
    G.op.slack = G.op.slackMax; G.op.down = 0; if (G.hacks) G.hacks.cool.notice = 0;
    if (dist({ x: n.x ?? n.rx, y: n.y ?? n.ry }, p) > 200) put(p, beside({ x: n.x ?? n.rx, y: n.y ?? n.ry }, 40));
    if (!G.hacks.up) press('Digit4');
  });

  // 6. A touch (L25): rank 5, then the next wake.
  G.rank = Math.max(G.rank, 5);
  quietStreet();
  assert(until(() => act() === 'touch' || LS.done.touch, 40, calmly), 'touch at a calm moment: ' + why());
  if (mode === 'skip') { skipLesson(); how.touch = 's'; }
  else if (mode === 'ignore') { ignoreIt('touch'); how.touch = 'm'; }
  else if (act() === 'touch') {
    const c = h.sleepers().sort((x, y) => h.dist(x, p) - h.dist(y, p))[0]; assert(c, 'someone to wake');
    h.convince(c); h.talk(c);
    const w = G.dialog?.options?.find(o => /^Wake them/.test(o.label) && !o.disabled); assert(w, 'a wake on offer'); w.fn();
    assert(until(() => LS.done.touch || !p.channel, 2), 'woken in an instant');
    assert(LS.done.touch >= 1, 'touch learned: ' + JSON.stringify(LS.last)); how.touch = LS.done.touch;
    // The stand that follows, and the walk out (nobody left following, or calm never comes again).
    assert(until(() => !G.stand, 150, i => { readAll(); p.hp = Math.max(p.hp, 40); const u = G.ushers.find(e => live(e) && !e.leaving); if (u) { closeTo(u, 24); if (i % 4 === 0) press('KeyJ'); } }), 'the stand is over');
    if (c.steady) h.walkOut(c, false); else c.follow = false;
  } else how.touch = 'known';
  readAll(); quietStreet(); run(1, calmly);

  // 7. Micro: the pistol (a beaten Watcher's), the fighters, the camp (in the Hall), Max's book.
  { readAll(); quietStreet(); p.hadGun = false; const u = ag.spawnGuard(p, { quiet: true }); u.spawnT = 0; u.gun = true; put(u, beside(p, 30));
    u.hp = 1; face(u); press('KeyJ'); assert(until(() => !live(u) || u.leaving, 3, readAll), 'the armed one down'); }
  if (!G.ushers.some(u => u.gun) && !p.hadGun) { emit('gunTaken'); }      // (a blow from too far: taken all the same)
  if (mode === 'skip') { assert.equal(act(), 'pistol'); skipLesson(); how.pistol = 's'; }
  else if (doIt) {
    if (mode === 'teach') assert.equal(act(), 'pistol', 'the pistol lesson with the first one taken: ' + why());
    const t = ag.spawnGuard(p, { quiet: true }); t.spawnT = 0; put(t, beside(p, 80));
    assert(until(() => LS.done.pistol, 3, i => { readAll(); if (i % 10 === 0) press('KeyL'); }), 'pistol learned: ' + JSON.stringify({ last: LS.last, act: act(), ammo: p.ammo, atk: p.atk.phase }));
    how.pistol = LS.done.pistol; t.leaving = true;
  }
  else { assert.equal(act(), 'pistol'); ignoreIt('pistol'); how.pistol = 'm'; }
  readAll(); quietStreet();
  { const f = G.freed.find(r => !r.idle) || G.freed[0]; if (f) { f.role = 'fighter'; f.idle = false; } }     // (someone well: one sick at the camp does not fight)
  calmOne('fighters', () => { G.allyCd = 0; press('KeyG'); });
  for (const a of G.ents.filter(e => e.kind === 'ally')) a.leaving = true;
  // Logged out: the camp, in the Hall.
  readAll(); quietStreet(); run(1, calmly);
  G.fade = { t: 0, dur: 1.2, to: 'real', done: false };
  assert(until(() => G.realm === 'real' && !G.fade, 4), 'logged out');
  readAll();
  assert(until(() => act() === 'camp' || LS.done.camp, 6, readAll), 'the camp lesson in the Hall: ' + why());
  if (mode === 'skip') { skipLesson(); how.camp = 's'; }
  else if (mode === 'ignore') { ignoreIt('camp'); how.camp = 'm'; }
  else if (act() === 'camp') { if (mode === 'teach') assert(cardUp(), 'its card in the Hall'); press('KeyC'); run(0.2); G.menu = null; G.help = false; assert(LS.done.camp >= 1, 'camp learned'); how.camp = LS.done.camp; }
  // Max's book: him at his console (headless, there is no console page: its opening and the book's pass are sent).
  const ctl = G.control; G.control = 'tick';
  emit('console', true);
  assert.equal(act(), 'scripts', "Max's book at his console");
  if (mode === 'skip') { skipLesson(); how.scripts = 's'; }
  else if (mode === 'ignore') { ignoreIt('scripts'); how.scripts = 'm'; }
  else { emit('lesson', 1); assert(LS.done.scripts >= 1); how.scripts = LS.done.scripts; }
  G.control = ctl;
  G.on.login(); assert(until(() => G.realm === 'sim' && !G.fade, 4), 'back in');

  const back = roundTrip('D-3a');
  const word = id => back.ls[1 + LN.ORDER.indexOf(id)];
  say(`${mode}: later · ${D3.map(id => id + ' ' + (how[id] ?? word(id))).join(' · ')} · card shown ${(LS.cardShownT - shown0).toFixed(1)}s`);
  if (process.env.STALLS || Object.keys(helped).length) say(`STALLS ${mode} seed ${SEED}: ${JSON.stringify(Object.fromEntries(Object.entries(stalls).map(([k, v]) => [k, Math.round(v)])))} helped ${JSON.stringify(helped)}`);
  for (const id of D3) if (how[id] !== 'no run') assert(word(id) !== undefined, id + ' in the save');
  if (mode === 'teach') { for (const id of D3) if (how[id] !== 'no run') assert(LS.done[id] >= 1, id + ' learned'); assert(LS.cardShownT - shown0 > 5, 'Teach me shows the card'); }
  if (mode === 'prove') { for (const id of D3) if (how[id] !== 'no run') assert(LS.done[id] >= 1, id + " passed on her own play"); assert(LS.cardShownT - shown0 === 0 || Object.values(LS.done).some(g => g === 1), "I've played: no card unless she stalls"); }
  if (mode === 'skip') for (const id of D3) if (how[id] !== 'no run') assert.equal(word(id), 's', id + ' saved as skipped');
  if (mode === 'ignore') for (const id of D3) assert(!LS.done[id], id + ' never learned');
  assert.equal(G.stage, 4, 'and the story still on');
  void at0;
}

assert.deepEqual(errors, [], 'no errors: ' + errors.join('\n'));

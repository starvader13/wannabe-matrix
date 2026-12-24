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
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SEED = Number(process.env.SEED || 7) | 0;
const self = fileURLToPath(import.meta.url);
if (!process.env.PASS) {
  for (const pass of ['teach', 'prove', 'skip', 'ignore', 'resume']) {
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
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = SEED;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const errors = [];
console.error = (...a) => { errors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); };

const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, live } = await import(S + 'combat.js');
const { updateShots } = await import(S + 'guns.js');
const { initStory, updateStory, tickFade } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const LN = await import(S + 'lessons.js');
const { lessonCard } = await import(S + 'ui/lesson.js');
const { LS, startLessons, lessonsBack, quietYard, skipLesson, cardUp, lessonRows } = LN;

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
  if (PASS === 'prove') for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) emit(k);
  assert(until(() => act() === 'walls' || LS.done.walls, 20, calmly), 'the walls lesson comes at a calm moment');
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
  readAll(); quietStreet();
  assert(until(() => act() === 'walls', 20, calmly), 'walls: ' + why());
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
  readAll(); quietStreet();
  assert(until(() => act() === 'walls', 20, calmly), 'walls: ' + why());
  assert(until(() => !act(), 200, () => { readAll(); G.heat.clear(); p.body = 90; }), 'the walls lesson runs out its window');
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

assert.deepEqual(errors, [], 'no errors: ' + errors.join('\n'));

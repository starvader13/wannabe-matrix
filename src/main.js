import { G, feed } from './state.js';
import { gen, places } from './world.js';
import { initInput, hit, endFrame, anyPressed, pressed, holdTick, keys, look as mouseLook } from './input.js';
import { initPad, pollPad, padState } from './pad.js';
import { initTouch, pollTouch, touchClear } from './touch.js';
import { updateMenu, openSettings, openPause, toggleCalm, menuKeys, escPause } from './ui/menu.js';
import './quality.js';
import { initAudio, prepareAudio, sfx, updateAudio, restAudio } from './audio.js';
import { makePlayer, updatePlayer } from './player.js';
import { spawnResidents, spawnOda, updateResident, updateGuard, updateKeeper, updateTally, updateAlly } from './agents.js';
import { physics, hooks, interrupt, pinned, apart } from './combat.js';
import { updateShots } from './guns.js';
import { initStory, updateStory, tickFade, switchControl } from './story.js';
import { startLessons, lessonsBack } from './lessons.js';
import { masteryBack, initMastery, worldRate, pageOn, pageKeys } from './mastery.js';
import { updateDialog } from './ui.js';
import { initHall, updateHall } from './hall.js';
import { initConsole, closeConsole } from './console.js';
import { updateThings } from './things.js';
import { inJam } from './hacks.js';
import { initTraffic, updateTraffic, cars } from './traffic.js';
import { initModel, toggleModel, MODEL } from './mind/model.js';
import { openMap } from './ui/map.js';
import { tickFight } from './mind/fight.js';
import { initLearning, wipeKey, watchWipe } from './mind/learn.js';
import { PROD, urlParam } from './env.js';
import { frameDue, frameWait, frameNow, refreshMs, watchBattery, activeQuality, deviceHints } from './quality.js';
import { useLite } from './assets.js';
import { initAnalytics, track, trackError, perfTick, screenBucket } from './analytics.js';
import { makeLoop, screenRate } from './loop.js';
import { loading } from './loading.js';
import { initCheckpoint, updateCheckpoint, readTitle, title, titleRows, chooseRow, takePicked, writeNow, forget } from './checkpoint.js';
import { Nm, Cap, poss } from './names.js';
import { updateExtras, extrasGone, clearExtras } from './extras.js';
import { crowd } from './crowd.js';
import { navWarm } from './nav.js';
import { introDue, startIntro, introStep, introHooks } from './intro.js';      // INTRO HOOK: the opening, before the title

const cv = document.getElementById('c');
initAnalytics();                               // anonymous play data, if the owner set a key and the player allows it (src/analytics.js)
gen();
setTimeout(prepareAudio, 0);                   // the sound card opened while the town loads, not on the first key (src/audio.js)
// The 3D view is the game; add ?2d to the address for the old flat one (also used if 3D cannot start).
let view = null;
if (urlParam('2d') === null) {
  try { view = await import('./render3d.js'); await view.initRender(cv); }
  catch (err) { console.error('3D view failed to start, falling back to 2D', err); view = null; }
}
if (!view) { view = await import('./render.js'); view.initRender(cv); }
const render = view.render;
navWarm();                                      // the street's clearance map, while the loading screen is still up
loading.done();                                 // whichever view started, the wait is over
track('game_open', { device: padState().id ? 'pad' : deviceHints().touch ? 'touch' : 'desktop', screen: screenBucket(innerWidth, innerHeight), lite: useLite(deviceHints(), activeQuality()), ref: (() => { try { return document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) { return ''; } })() });
initInput(cv, initAudio);
initPad(initAudio);
initTouch(cv, initAudio);

const home = places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player);
G.byId.set('player', G.player);
G.cam.x = G.player.x - G.view.w / 2; G.cam.y = G.player.y - G.view.h / 2;
spawnResidents(30);
spawnOda();
initHall();
initStory();
initConsole();
if (G.is3d) initTraffic();
// Ask the local server, without waiting, whether a model can help people think. Nothing depends on the answer.
initModel().then(ok => { if (ok && MODEL.on) console.info(`Minds: ${MODEL.name} is helping with conversations and reactions. N switches it off.`); });
// And whether it keeps what the Shades have learned about Iris from earlier visits (save/hall.json). Nothing waits on it.
initLearning();

// An enemy sent flying into another enemy hurts them both.
function bowl(a, b) {
  if (Math.hypot(a.kx, a.ky) < 300 || a.kind === 'player' || !(b.kind === 'usher' || b.kind === 'registrar' || b.bot)) return;
  b.kx += a.kx * 0.6; b.ky += a.ky * 0.6; a.kx *= 0.35; a.ky *= 0.35;
  b.hp -= 6; b.stun = Math.max(b.stun, 0.35); b.hitFlash = 0.12; b.lastHitBy = a.lastHitBy || G.player; if (b.kind !== 'registrar') interrupt(b);
  if (b.hp <= 0 && hooks.onHit) hooks.onHit(b.lastHitBy, b);
}

// Keep characters from standing inside one another. Only those on the same level: someone up on a roof,
// or in the air over a leap, a drop, a slide or a wall, passes over the people below.
const aloft = e => !!(e.dodge && e.dodge.leap) || e.dropT > 0 || !!e.vault || !!e.wallRun || !!e.climb;
function separate(dt) {
  const es = G.ents;
  for (let i = 0; i < es.length; i++) {
    const a = es[i];
    if (!a.alive || a.dying || a.spawnT > 0 || a.away || aloft(a)) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j];
      if (!b.alive || b.dying || b.spawnT > 0 || b.away || aloft(b) || !!a.roof !== !!b.roof) continue;
      const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= min) continue;
      bowl(a, b); bowl(b, a);
      // One squeezing by another standing still slides round them; one held in a grip (or holding one) does not give,
      // and the other takes the whole of the push (src/combat.js apart).
      apart(a, b, dt);
    }
  }
}

// A kicked bin finds a Shade.
function binHit(g, dx, dy) {
  g.hp -= 14; g.kx += dx * 330; g.ky += dy * 330; g.stun = Math.max(g.stun, 0.8); g.hitFlash = 0.15; g.lastHitBy = G.player; g.lastHitKind = 'round'; interrupt(g);
  G.floaters.push({ x: g.x, y: g.y, up: 24, owner: g, text: 'BIN', t: 0, life: 0.8, tone: 'fight' }, { x: g.x, y: g.y, up: 10, owner: g, text: '14', t: 0, life: 0.7, tone: 'dmg' });
  G.hitstop = Math.max(G.hitstop, 0.08); G.shake = Math.max(G.shake, 5); G.impact = { t: 0.08, total: 0.08, x: g.x, y: g.y }; sfx('heavy', g); sfx('crunch', g);
  if (hooks.onHit) hooks.onHit(G.player, g);
}

// Sparks, rings, words and shake age in real seconds, and keep ageing under a conversation, the help or the loom,
// so nothing is left hanging in the air behind a menu.
function ageEffects(dt) {
  for (const f of G.fx) { f.t += dt; if (f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; const k = Math.exp(-5 * dt); f.vx *= k; f.vy *= k; } }      // the same damping at any frame rate
  for (const f of G.floaters) f.t += dt;
  G.fx = G.fx.filter(f => f.t < f.life);
  G.floaters = G.floaters.filter(f => f.t < f.life);
  G.shake *= Math.exp(-dt * 6);                // trauma fades over about half a second
}

// G.bt: how much of the bullet-time look is on screen, 0 to 1. It follows real bullet time (G.slow) only,
// never a finisher's short dip, and it does not move while the game is paused.
G.bt = 0;
let wasPaused = false;
function look(dt) {
  const paused = !!(G.dialog || G.help || G.code);
  if (paused && !wasPaused) {
    // Opening a menu lets go of time: no slow motion, no bullet-time look, no hit pause waiting behind it.
    G.slow = false; G.ts = 1; G.bt = 0; G.hitstop = 0;
    if (G.dialog && G.player) G.player.focusOn = false;
  }
  wasPaused = paused;
  if (paused || !G.started || G.over) return;
  const want = G.slow ? 1 : 0;
  G.bt += (want - G.bt) * Math.min(1, dt * (want > G.bt ? 14 : 9));
  if (G.bt < 0.001) G.bt = 0;
}

let tickT = 0, realDt = 0;
function update(dt) {
  const p = G.player;
  holdTick(realDt, G.realm === 'sim' ? 'play' : 'off');      // how long Space has been held, in real seconds (src/input.js)
  const inSim = G.realm === 'sim';
  G.slow = inSim && (p.perfectT > 0 || p.focusOn || !!p.wallRun) && !(p.ko > 0);
  // Process input before choosing the world rate. A perfect dodge
  // slows the incoming punch and starts the grade on its first frame.
  if (inSim) {
    updatePlayer(dt); physics(p, dt);
    G.slow = !!(p.perfectT > 0 || p.focusOn || p.wallRun) && !(p.ko > 0);
  } else updateHall(dt);
  // A flurry's last blow dips time for a breath (G.dip), without the full bullet-time look; then it snaps back.
  if (G.dip > 0) G.dip -= dt;
  const tsWant = G.slow ? 0.22 : G.dip > 0 && inSim ? 0.3 : 1;
  G.ts += (tsWant - G.ts) * Math.min(1, dt * (tsWant < G.ts ? 14 : 9));
  if (G.gapStop > 0) G.ts = 0;                   // the gap between ticks (src/climax.js): everything but Iris stands still
  const wdt = dt * G.ts;
  G.wt += wdt;
  if (inSim) tickFight(dt, wdt);                 // the Shades watch what she just did, and keep the fight's books

  // Elysium keeps running whether or not you are in it.
  for (const r of G.residents) {
    if (r.dying) { r.dying += wdt * 1.2; if (r.dying >= 1) r.alive = false; continue; }
    updateResident(r, wdt); physics(r, wdt);
  }
  const held = G.hold > 0;                       // Argus is holding them still from the console
  // Inside a junction Argus has jammed, they climb through the cars (src/hacks.js): their legs are slowed, never
  // their hands. A Shade who reaches her in a jam hits as hard and as fast as anywhere else.
  // (One halfway over a car when the hold comes lands first: held up in the air, it rode nothing while the car drove
  // on, and jumped to it when let go.)
  for (const u of G.ushers) { if (!held || u.leaving || u.vault) inJam(u, updateGuard, wdt); physics(u, wdt); }
  if (G.registrar) { if (!held || G.registrar.leaving || G.registrar.vault) inJam(G.registrar, updateKeeper, wdt); if (!G.wardenWait) physics(G.registrar, wdt); if (!G.registrar.alive) G.registrar = null; }
  for (const a of G.allies) { updateAlly(a, wdt); physics(a, wdt); }
  if (G.allies.some(a => !a.alive)) G.allies = G.allies.filter(a => a.alive);
  updateShots(wdt, dt);
  updateTraffic(wdt);
  updateThings(wdt, binHit);
  separate(wdt);
  updateExtras(wdt);
  crowd(wdt);
  updateTally(wdt);
  updateStory(dt);

  ageEffects(dt);
  if (G.residents.some(r => !r.alive) || G.ushers.some(u => !u.alive) || G.ents.some(e => !e.alive)) {
    G.residents = G.residents.filter(r => r.alive);
    G.ushers = G.ushers.filter(u => u.alive);
    G.ents = G.ents.filter(e => e.alive);
  }
  if (G.slow) { tickT -= dt; if (tickT <= 0) { sfx('tick'); tickT = 0.5; } }
}

try { G.calm = localStorage.getItem('calmCamera') === '1'; } catch (e) {}
// The title offers Continue when a checkpoint is kept. After a reload the game itself asked for (the picture never
// came back), it carries straight on from the checkpoint without asking.
initCheckpoint();
readTitle();
let resumeNow = false;
try { resumeNow = sessionStorage.getItem('bt.resume') === '1'; sessionStorage.removeItem('bt.resume'); } catch (e) {}
// The people are loaded behind the title (src/render3d.js peopleBehind): a story asked for before they are in starts
// the moment they are (the title says how far along they are), once, whatever was pressed meanwhile.
let beginLater = null;
function begin(how) {
  if (view.peopleWaiting?.()) {
    if (!beginLater) { sfx('ui'); view.whenPeople().then(() => { const h = beginLater; beginLater = null; begin(h); }); }
    beginLater = how;
    return;
  }
  if (how === 'continue' && title.save) { G.on.resume(title.save); lessonsBack(title.save); masteryBack(title.save); }      // the lessons as saved (src/lessons.js), and the Trials' best (src/mastery.js)
  else { forget(); startLessons(title.mode); initMastery(); }    // a new story: the old checkpoint goes; Teach me or I've played
  G.started = true; sfx('ui');
  track(how === 'continue' && title.save ? 'continue' : 'new_game', { mode: how === 'continue' ? '' : title.mode, stage: G.stage });
  document.body?.classList?.add('playing');       // the title's small privacy link goes (ui.css)
  writeNow(false);
}
if (!PROD && urlParam('skipintro') !== null) { G.started = true; document.body?.classList?.add('playing'); }   // for automated screenshots (never in a deployment: src/env.js)
else if (resumeNow && title.save) begin('continue');
// INTRO HOOK (src/intro.js): on a first visit the opening plays before the title. Skipped or ended, every key, finger and
// button held through it is let go, so nothing it was given reaches the title or the game. The pause menu plays it again.
introHooks.clear = () => { pressed.clear(); keys.clear(); mouseLook.dx = mouseLook.dy = mouseLook.wheel = 0; touchClear(); padState().source?.clear?.(); };
G.on.replayIntro = () => startIntro('replay');
if (!G.started && G.is3d && introDue({ save: !!title.save, resume: resumeNow })) startIntro('first', (() => { const a = !PROD && +urlParam('introAt'); return a > 0 ? a : 0; })());
// The title: Enter or a click starts a new game when there is nothing to continue. With a checkpoint there are two rows,
// worked by the arrows, the pad or a tap on either one; New game asks again before it throws the save away.
function titleInput() {
  if (beginLater) return;                        // chosen already: starting the moment the people are in (begin)
  const rows = titleRows(), n = rows.length;
  let pick = takePicked();
  // V on the title is what its footer says: the calm camera, on or off, before the story starts (Batch E QA).
  if (hit('KeyV')) { toggleCalm(true); sfx('ui'); }
  if (n > 1) {
    if (hit('ArrowUp', 'KeyW', 'NavUp', 'ArrowDown', 'KeyS', 'NavDown')) { title.sel = (title.sel + 1) % n; sfx('ui'); }
    if (hit('Escape', 'Backspace') && title.ask) { title.ask = false; title.sel = 0; sfx('ui'); }
    else if (hit('Escape', 'Backspace') && title.confirm) { title.confirm = false; title.sel = 1; sfx('ui'); }
    if (hit('Enter', 'Space', 'NavOk')) pick = title.sel;
  } else if (hit('Enter', 'Space', 'NavOk', 'Mouse0')) pick = 0;
  if (pick == null) return;
  const go = chooseRow(pick);
  if (go) begin(go); else sfx('ui');
}
let last = performance.now();

// The loop runs a frame only when the screen needs one, and sleeps while hidden (src/loop.js).
let inputAt = performance.now(), lastErr = '';
const loop = makeLoop(
  { raf: f => requestAnimationFrame(f), timeout: (f, ms) => setTimeout(f, ms), clear: id => clearTimeout(id), now: () => performance.now(), hidden: () => document.hidden },
  { due: frameDue, wait: frameWait, refresh: refreshMs, reset: frameNow },
  () => (G.idle = G.intro ? 0 : screenRate(G, !!padState().id)),      // (the opening runs at the full frame rate)
  (now, idle) => {
    // A pause nobody has touched for a minute lets the sound card rest too (any key or touch brings it back).
    restAudio(idle > 0 && !!(G.help || G.code) && now - inputAt > 60000);
    // One bad frame must not stop the game: log it once and keep the loop alive.
    try { step(now); }
    catch (err) { const m = String(err && err.stack || err); if (m !== lastErr) { lastErr = m; console.error(err); trackError(err); } last = now; endFrame(); next(); }
  });
const next = () => loop.next();
for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel'])
  document.addEventListener(type, () => { inputAt = performance.now(); restAudio(false); loop.wake(); }, { capture: true, passive: true });
// Back from another tab or app: the clock starts fresh, so the first frame does not take the whole absence as its step.
document.addEventListener('visibilitychange', () => { if (loop.visible()) last = performance.now(); });
// V: a calmer camera (no shake, no knock, no impact frames or shockwave, no rumble), remembered between visits.
const calm = toggleCalm;                         // (it lives with the Settings screen now, which has the same switch)
let inMenu = false;
function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  perfTick(now, G.started && !G.over && !G.help && !G.dialog && !G.code, activeQuality);      // one coarse frame-rate bucket after a minute of play
  const wdt = dt * worldRate();               // Settings › Slower world: the City's own step (src/mastery.js)
  realDt = dt;                                 // (Space held is counted in real seconds: update below)
  pollPad(now);                                // the gamepad presses its keys before anything reads them
  pollTouch(now);                              // and so do fingers
  for (const code of menuKeys()) pressed.add(code);   // what a menu row asked for, now that the menu has closed
  // The pad was pulled out mid-game: everything waits until it is back, or a key says to carry on without it.
  if (G.padLost) {
    if (anyPressed() || !G.started || G.over) G.padLost = false;
    holdTick(dt, 'off'); render(); endFrame(); next();
    return;
  }
  // The graphics context was taken away (a phone short of memory): hold the world still until the picture is back.
  if (G.gfxLost) { holdTick(dt, 'off'); render(); endFrame(); next(); return; }
  // INTRO HOOK: the opening owns the frame while it plays. The game's clock, story and checkpoint stand still under it.
  if (G.intro) { holdTick(dt, 'off'); introStep(dt); updateAudio(dt, cars); render(); endFrame(); next(); return; }
  // The game clock runs only while the game is being played: not on the title, the help, the loom editor or the ending.
  if (G.started && !G.code && !G.help && !G.over) G.t += wdt;
  if (!G.over) tickFade(dt);
  if (G.impact) { G.impact.t -= dt; if (G.impact.t <= 0) G.impact = null; }
  // A blow that lands stops the world for a few frames. Keys pressed in that moment wait for it: they are not lost.
  if (G.started && !G.over && !G.help && !G.code && !G.dialog && G.hitstop > 0) {
    G.hitstop = Math.max(0, G.hitstop - dt);   // never below zero: everyone tests hitstop > 0
    holdTick(dt, 'hold');                      // a run held through the pause is still held after it
    look(dt);
    render();
    next();
    return;
  }
  // A menu, a panel or the notes up when this frame began: the key that closes them is spent on closing them, not
  // passed on to the game in the same frame (Esc that resumes would otherwise also send Max back to Iris).
  const wasHelp = !!G.help;
  let pageTook = false;                        // Enter chose a row on the LESSONS page (src/mastery.js pageKeys)
  if (G.started && !G.over && !G.dialog && !G.code) {
    // A pad's START: the pause menu, where H on the keys is the notes (src/pad.js). (Up already, START is KeyH: it closes.)
    if (hit('PadPause') && !G.help) openPause();
    else if (hit('KeyH')) { G.help = !G.help; G.notesPage = 0; G.menu = null; }
    inMenu = !!(G.help && G.menu);
    // The pause menu and the settings sit on the same pause as the notes, and take the keys while they are up.
    if (inMenu) updateMenu();
    else if (G.help) {
      if (hit('KeyS', 'PadSettings')) openSettings('notes');
      if (!G.menu && pageOn() && (G.notesPage || 0) === 0) pageTook = pageKeys();      // the LESSONS page: replay, a Trial
      if (hit('ArrowRight','KeyD','PageDown')) G.notesPage++;
      if (hit('ArrowLeft','KeyA','PageUp')) G.notesPage--;
      // X twice: forget what Lethe has learned about how she fights (the save too). Real time, not the paused game
      // clock; the page shows it armed, and turning the page disarms it (src/mind/learn.js wipeKey).
      watchWipe(true, G.notesPage | 0);
      if (hit('KeyX')) {
        if (wipeKey(G.notesPage | 0) === 'wiped') feed(`${Nm.control} has forgotten how you fight. The ${Nm.watchers} start from nothing.`, 'good');
        else feed(`Press {wipe} again to wipe what ${Nm.control} has learned about you.`);
      }
      if (hit('PadCalm')) calm();                // a pad has no spare button on the street, so the switch lives on this page
    }
  }
  if (!G.help || G.menu) watchWipe(false);        // the notes closed, or a menu over them: the wipe disarms
  // Help is a pause: the keys under it wait.
  // Esc on the street: the mouse is let go and the pause menu comes up (src/ui/menu.js), and nothing else this frame.
  if (G.started && !G.over && !G.dialog && !G.code && !G.help && !wasHelp && escPause()) { /* paused */ }
  else if (G.started && !G.over && !G.dialog && !G.code && !G.help && !wasHelp) {
    if (hit('KeyV')) calm();
    if (hit('Tab')) switchControl();
    // M: the full map (src/ui/map.js). N: let a model help people think, or not (it was M before the map).
    if (hit('KeyM') && openMap()) { /* the map is up: the world waits */ }
    if (hit('KeyN') && !PROD) { const on = toggleModel(); feed(!MODEL.ready ? `No model is connected. Everyone in ${Nm.city} is thinking for themselves.` : on ? 'Minds: a model is helping people talk and react again.' : 'Minds: everyone is thinking for themselves now. N brings the model back.'); }
    if (hit('KeyO') && G.op.unlocked) { G.op.auto = !G.op.auto; feed(G.op.auto ? `${poss(Cap.max)} ${Nm.scripts} are running again.` : `${poss(Cap.max)} ${Nm.scripts} are paused. None will run until you press {loom} again.`); }
  }
  if (G.over) { if (hit('KeyR')) location.reload(); else if (hit('Enter', 'PageDown')) G.over.page = (G.over.page | 0) + 1; }     // a long ending turns its pages
  else if (!G.started) { titleInput(); updateExtras(dt); }      // the street behind the title has its passers-by too
  else if (G.help) { if (!inMenu && !G.menu && (hit('Escape') || (!pageTook && hit('Enter')))) G.help = false; ageEffects(dt); }      // (an Enter the LESSONS page used is not also a close)
  else if (G.code) { G.codeT = G.t; if (hit('PadBack')) closeConsole(); ageEffects(dt); }   // codeT: the Esc that closes it is not also a way back to Iris; the loom editor is open: the world waits, its sparks do not
  else if (G.dialog) { updateDialog(); ageEffects(dt); if (extrasGone() && G.extras.length) clearExtras(); }    // a scene: no passers-by
  else if (wasHelp) ageEffects(dt);                // the frame a menu closed: its key is spent
  else update(wdt);
  holdTick(dt, 'off');                         // (no play this frame: the count is let go)
  updateCheckpoint(dt);
  look(dt);
  updateAudio(dt, cars);
  render();
  endFrame();
  next();
}
loop.start();
// On a laptop running on its battery, the battery saver comes on by itself (Settings: Battery saver, Auto), and says so
// once a visit: unplugging again later changes it quietly.
let toldSaver = false;
watchBattery(() => { if (!toldSaver) { toldSaver = true; feed('On battery: saver on, see Settings', 'info'); } });

if (!PROD) window.G = G;   // handy for poking at the simulation from the browser console (not in a deployment: src/env.js)

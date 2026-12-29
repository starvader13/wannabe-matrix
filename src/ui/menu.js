// The pause menu and the Settings screen. Both sit on top of the field notes' pause (G.help), so the world waits
// and nothing else needs to know. One list of rows serves the keyboard, the pad, the mouse and a finger:
// the first three move a marker and change the row it is on, the last two touch the row itself.
import { G, feed } from '../state.js';
import { hit, device } from '../input.js';
import { sfx, applyVolumes } from '../audio.js';
import { onTouch, pick } from '../prompts.js';
import { getSetting, setSetting, range } from '../settings.js';
import { getQuality, setQuality, QUALITY_LEVELS, reloadReason, getFrameRate, setFrameRate, getSaver, setSaver, saverOn, deviceHints } from '../quality.js';
import { resetLearning } from '../mind/learn.js';
import { forget, quitToTitle } from '../checkpoint.js';
import { forgetPages } from '../readpages.js';
import { layout, fingers, canFullscreen, isFullscreen, goFullscreen, leaveFullscreen } from '../touch.js';
import { drawTouch } from './touchpad.js';
import { zone } from './zones.js';
import { BONE, RED, ICE, MUTED, DARK, FACE, limit, text, rect, line, label, tally, safe, tapUnits } from './paint.js';
import { drawIcon, rr } from './glyphs.js';
import { padState } from '../pad.js';
import { openCamp, updateCampPanel, drawCampPanel } from './camp.js';
import { Nm, poss } from '../names.js';
import { updateMapPanel, openMap, canMap } from './map.js';
import { ASSIST_ROWS, RUN } from '../script/mastery.js';
import { INTRO_ROW } from '../script/intro.js';

const queue = [];                                   // keys to press once the menu has closed (T, Tab, O)
// Settings › PROGRESS: the row that forgets the pages read before, its note, and what the feed says once it is done.
export const FORGET_PAGES = ["Forget pages I've read", 'talk you have read before can no longer be skipped', 'Every page of talk is new again.'];
// Settings › PROGRESS: the analytics switch and its one-line note.
export const SHARE_DATA = ['Share anonymous play data', 'no name, no cookies: which steps and lessons people reach'];
export const menuKeys = () => queue.splice(0);
const click = () => { try { sfx('ui'); } catch (e) { /* no sound yet */ } };

// quiet: from the title, where there is no feed to say it in (the footer shows "on" itself).
export function toggleCalm(quiet = false) {
  G.calm = !G.calm; try { localStorage.setItem('calmCamera', G.calm ? '1' : ''); } catch (e) { /* not kept */ }
  if (!quiet) feed(G.calm ? 'Calm camera: shake and impact flashes are off. {calmhow} turns them back on.' : 'Camera shake and impact flashes are back on.');
}

// auto: the page was hidden or the phone turned. Only a game in play is paused; a menu or a conversation already waits.
export function openPause(auto = false) {
  if (!G.started || G.over || G.code || G.padLost) return false;
  if (G.help || (auto && G.dialog)) return false;
  if (G.dialog) return false;
  G.help = true; G.notesPage = 0; G.menu = { screen: 'pause', sel: 0, tab: 0, from: null };
  // A pause menu wants the mouse: a captured pointer is let go (Esc has usually done that already).
  try { const doc = globalThis.document; if (doc?.pointerLockElement && doc.exitPointerLock) doc.exitPointerLock(); } catch (e) { /* not in a page */ }
  return true;
}
// Esc on the street (owner, 2026-12-24): one press lets the mouse go (the browser does that) and opens the pause menu.
// Playing Max, Esc stays his way back to Iris (src/switching.js); a key that just closed a menu or the editor is spent.
export function escPause() {
  if (G.control === 'tick' || !G.started || G.over || G.help || G.code || G.dialog || G.watch) return false;
  if (G.t - (G.codeT ?? -9) <= 0.25 || G.t - (G.menuT ?? -9) <= 0.1) return false;
  if (!hit('Escape')) return false;
  return openPause();
}
export function openSettings(from = 'notes') {
  G.help = true;
  G.menu = { screen: 'settings', sel: 0, tab: 0, from, armed: 0, preview: 0 };       // the first tab is the device's own; its first row chosen
}
function back() {
  const m = G.menu;
  if (m.screen === 'settings' && m.from === 'pause') G.menu = { screen: 'pause', sel: 2, tab: 0, from: null };
  else if (m.screen === 'settings') G.menu = null;                      // back to the notes it was opened from
  else { G.menu = null; G.help = false; }
}
const resume = () => { G.menu = null; G.help = false; };

/* ---------- the rows ---------- */

function pauseRows() {
  const op = G.op, p = G.player, tick = G.control === 'tick';
  const rows = [
    { name: 'Resume', go: resume },
    { name: 'Field notes', note: `who is who, your powers, the ${Nm.buttons.toLowerCase()}`, go() { G.menu = null; G.notesPage = 0; } },
    { name: 'Settings', note: `camera, ${Nm.buttons.toLowerCase()}, sound, graphics`, go() { openSettings('pause'); } },
  ];
  // A lesson running (src/lessons.js): skip it from here on every device.
  const ls = G.on.lessonRows ? G.on.lessonRows() : [];
  // (A replay's skip is a way out of it, said so: src/mastery.js. A Trial or a Bet on: leave it, or call it off.)
  const ms = G.on.masteryRows ? G.on.masteryRows() : [];
  const replay = !!G.lessons?.active?.replay;
  [...ls, ...ms].forEach((r, i) => rows.splice(1 + i, 0, { name: replay && r.go === ls[0]?.go ? RUN.leaveRow : r.name, note: r.note, go() { resume(); r.go(); } }));

  if (G.realm === 'sim' && !tick && p && !p.auto) rows.push({ name: `Let ${Nm.control} play`, note: 'she carries on by herself until you move', go() { resume(); queue.push('KeyT'); } });
  if (op.unlocked) {
    rows.push({ name: tick ? 'Back to Iris' : `Play as ${Nm.max}`, note: tick ? '' : 'Iris hides in a doorway while you are him', go() { resume(); G.menuT = -9; queue.push('Tab'); } });      // (this key is meant for the game: src/switching.js justClosed)
    rows.push({ name: op.auto ? `Pause ${Nm.scripts}` : `Resume ${Nm.scripts}`, note: op.auto ? `${poss(Nm.max)} ${Nm.scripts} are running` : `no ${Nm.script} runs while they are paused`, go() { queue.push('KeyO'); resume(); } });
  }
  // The full map (also on {map}, and a tap on the mini-map): from the pause it opens in the pause's place.
  if (G.realm !== 'real' && !tick) rows.push({ name: 'Map', note: `the whole of ${Nm.city}, and where to go`, go() { resume(); if (canMap()) openMap(); } });
  // The camp panel, also on C, the pad's Y and a button in the Hall (src/ui/camp.js).
  if (G.camp && G.stage >= 4) rows.push({ name: 'The camp', note: 'day ' + G.camp.day + ' · who is out, the tins, the council', go() { openCamp('pause'); } });
  if (fingers() && canFullscreen()) rows.push({ name: isFullscreen() ? 'Leave full screen' : 'Full screen', go() { if (isFullscreen()) leaveFullscreen(); else goFullscreen(true); } });
  // The opening again (src/intro.js), from the City only: it is drawn from the street. The game waits under it.
  if (G.on.replayIntro && G.is3d && G.realm === 'sim' && !tick && !G.watch) rows.push({ name: INTRO_ROW[0], note: INTRO_ROW[1], go() { resume(); G.on.replayIntro(); } });
  // Last, and asked twice: the story is saved as it stands and the title comes back, where Continue picks it up.
  rows.push({ name: 'Quit to title', kind: 'action', confirm: true, note: 'your story is saved; Continue picks it up',
    go() { if (quitToTitle()) resume(); else if (G.menu) G.menu.saveFail = performance.now() + 5000; } });
  return rows;
}

// The pause menu's rows by name, as they stand (for tests, and anything that needs to find one).
export const pauseNames = () => pauseRows().map(r => r.name);

// PROGRESS holds the two rows that throw something away, so they sit apart from everyday settings and the
// GAME tab keeps phone-sized rows (44px and up even at 375px tall). PLAY holds how the game plays (Focus held, the
// wider dodge window, hunger: Hunger used to sit under PROGRESS, beside the deletes). SOUND: the three volumes.
// The order follows the device in hand (Batch E QA: TOUCH came first on a desktop): on a phone TOUCH leads; with keys
// or a pad it goes last, still there for a touch screen laptop.
const TAB_IDS = { touch: ['touch', 'camera', 'game', 'play', 'sound', 'progress'], other: ['camera', 'game', 'play', 'sound', 'progress', 'touch'] };
const tabIds = () => TAB_IDS[device.kind === 'touch' ? 'touch' : 'other'];
export const settingsTabs = () => tabIds().map(id => id.toUpperCase());
const STEP = { touchSize: .05, touchOpacity: .05, padDead: .01, rumble: .1, volMaster: .05, volMusic: .05, volEffects: .05 };
const slider = (name, key, show, preview = false) => ({ name, key, kind: 'slider', show, preview });
const DIST = { 3.3: 'Close', 5.4: 'Normal', 8.2: 'Far' };            // src/camera.js ZOOM.stops
const toggle = (name, key, note, preview = false) => ({ name, key, kind: 'switch', note, preview });
const TEXT_SIZES = ['100%', '115%', '130%'];
const RATES = ['30', '60', 'Unlimited'], cap1 = w => w[0].toUpperCase() + w.slice(1);
const times = v => v.toFixed(1) + '×', percent = v => Math.round(v * 100) + '%';
function settingsRows(tab) {
  const id = tabIds()[tab] || 'camera';
  if (id === 'sound') return [
    slider('Master volume', 'volMaster', percent),
    slider('Music', 'volMusic', percent),
    slider('Effects', 'volEffects', percent),
  ];
  if (id === 'play') return [
    // Focus is press-to-switch by default (src/player.js); some hands want it held. Keyboard only: the pad's trigger
    // always holds, and a phone's button always switches.
    ...(device.kind === 'touch' ? [] : [toggle('Hold Q for Focus', 'holdFocus', 'keyboard: Focus lasts while Q is held; off, Q switches it on and off')]),
    // Assist (lessons-design §3.7). Timing: the wider late-dodge window and slower lesson Watchers (src/player.js
    // threatened, src/mind/fight.js); only here (a lesson no longer offers it mid-lesson: owner 2026-12-28), kept for
    // good. Slower world: the City at four-fifths speed (src/mastery.js worldRate). Both off by default.
    toggle(ASSIST_ROWS.timing[0], 'assistTiming', ASSIST_ROWS.timing[1]),
    toggle(ASSIST_ROWS.slow[0], 'assistSlow', ASSIST_ROWS.slow[1]),
    // Hunger: Iris's body and the camp's tins (src/camp.js). Off, nobody goes hungry; the camp keeps its morale, its
    // stances and its votes.
    { name: 'Hunger', kind: 'switch', get: () => !G.bodyOff, set: v => { setSetting('hunger', v); G.bodyOff = !v; }, note: 'the camp eats from the crate, and so do you' },
  ];
  if (id === 'touch') return [
    slider('Button size', 'touchSize', percent, true),
    slider('Button opacity', 'touchOpacity', percent, true),
    toggle('Left-handed', 'lefty', 'stick on the right, buttons on the left', true),
    toggle('Keep button names', 'touchLabels', 'otherwise they fade once you know a button'),
    slider('Camera drag', 'touchSens', times),
  ];
  if (id === 'camera') return [
    // Only the devices there are (Batch H stream C): a phone lists no mouse and no controller (one plugged in still
    // shows); a desktop lists touch only where the screen takes fingers.
    ...(device.kind === 'touch' || fingers() ? [{ name: 'Touch', kind: 'look', key: 'touchSens', flip: 'touchInvert', show: times }] : []),
    ...(device.kind !== 'touch' ? [{ name: 'Mouse', kind: 'look', key: 'mouseSens', flip: 'mouseInvert', show: times }] : []),
    ...(device.kind !== 'touch' || padState().id ? [{ name: 'Controller', kind: 'look', key: 'padSens', flip: 'padInvert', show: times }] : []),
    // Only for someone who has a controller: a phone or a keyboard has no stick to drift.
    ...(padState().id || device.kind === 'pad' ? [slider('Stick dead zone', 'padDead', percent)] : []),
    { name: 'Camera distance', kind: 'choice', options: ['Close', 'Normal', 'Far'],
      get note() { return device.kind === 'pad' ? 'how far back it stands; R3 swings it behind her' : device.kind === 'touch' ? 'how far back the camera stands' : 'how far back it stands; the wheel zooms too'; },
      get: () => DIST[getSetting('camDist')] || 'Normal', set: v => setSetting('camDist', +Object.keys(DIST).find(k => DIST[k] === v)) },
    // A camera thing, so with the camera (it was under GAME, which now keeps five phone-sized rows).
    { name: 'Calm camera', kind: 'switch', get: () => !!G.calm, set: toggleCalm, note: 'no shake, no impact flashes' },
    // What else is on screen (src/ui/instruments.js): the street keeps a quiet screen by default; this brings every
    // count, key and label back. (Here, with what you see, so the GAME tab keeps phone-sized rows.)
    toggle('More HUD info', 'hudMore', 'every count, key and label on screen; off shows only what matters now'),
  ];
  if (id === 'progress') {
    const rows = [];
    if (G.stage >= 3) rows.push({ name: `Wipe what ${Nm.control} has learned`, kind: 'action', note: `the ${Nm.watchers} forget how you fight`, confirm: true, go() { resetLearning(); feed(`${Nm.control} has forgotten how you fight. The ${Nm.watchers} start from nothing.`, 'good'); } });
    // The pages of talk read before (src/readpages.js) are kept across new games on purpose, so they can be skipped;
    // this lets them all count as new again (Batch J). Asked twice, like the others; the one for good stays last.
    rows.push({ name: FORGET_PAGES[0], kind: 'action', note: FORGET_PAGES[1], confirm: true, go() { forgetPages(); feed(FORGET_PAGES[2], 'good'); } });
    // Anonymous play data (src/analytics.js): on by default, before the delete that stays last, never with a name or a cookie; the note is privacy.html.
    rows.push(toggle(SHARE_DATA[0], 'shareData', SHARE_DATA[1]));
    rows.push({ name: 'Privacy note', kind: 'action', verb: 'OPEN', note: 'what is shared, and what never is', go() { try { globalThis.open?.('privacy.html', '_blank', 'noopener'); } catch (e) { /* not in a page */ } } });
    rows.push({ name: 'Delete saved progress', kind: 'action', note: 'the story starts over from the title', verb: 'DELETE', confirm: true, go() { forget(true); try { location.reload(); } catch (e) { /* not in a page */ } } });
    return rows;
  }
  return [
    // Raising the level sharpens shadows at once; textures keep their loaded size until the page is reloaded.
    { name: 'Graphics', kind: 'choice', options: QUALITY_LEVELS, get: getQuality, set: setQuality,
      get note() { const why = reloadReason(); return why === 'textures' ? 'reload the page for sharper textures' : why === 'edges' ? 'reload the page for smoother edges' : 'Auto steps down by itself if frames run slow'; } },
    // Text size (Batch H stream C): the small and middling HUD text at 100, 115 or 130% (src/ui/paint.js fit).
    { name: 'Text size', kind: 'choice', options: TEXT_SIZES, note: 'subtitles, names, the objective and the notes',
      get: () => TEXT_SIZES[Math.round((getSetting('textSize') - 1) / .15)] || '100%', set: v => setSetting('textSize', 1 + .15 * TEXT_SIZES.indexOf(v)) },
    // Rumble, a setting of its own: Calm camera no longer silences it. At 0 it is off (the old Vibration switch).
    { name: 'Rumble', kind: 'slider', key: 'rumble', show: v => v > 0 ? percent(v) : 'Off', note: 'the phone buzzes and the controller rumbles on a hit',
      get: () => getSetting('vibrate') ? getSetting('rumble') : 0, set: v => { setSetting('rumble', v); setSetting('vibrate', v > 0); } },
    // 60 is the default whatever the display: a 120 Hz screen would otherwise draw every frame twice for the battery's sake.
    { name: 'Frame rate', kind: 'choice', options: RATES, get: () => RATES[[30, 60, 0].indexOf(getFrameRate())], set: v => setFrameRate([30, 60, 0][RATES.indexOf(v)]),
      get note() { return saverOn() ? 'the battery saver holds 30 for now' : getFrameRate() === 0 ? 'as fast as the display goes: more power' : 'frames a second'; } },
    { name: 'Battery saver', kind: 'choice', options: ['Auto', 'On', 'Off'], get: () => cap1(getSaver()), set: v => setSaver(v.toLowerCase()),
      // (Auto watches a laptop's battery; a phone is always on one, so there it waits to be switched On.)
      get note() { return saverOn() ? 'on: 30 frames a second, a lighter picture' : getSaver() === 'auto' && !deviceHints().touch ? 'turns on by itself on battery' : '30 frames a second and a lighter picture when on'; } },
  ];
}
const value = r => r.get ? r.get() : r.key ? getSetting(r.key) : null;
function change(r, v) {
  if (r.set) r.set(v); else setSetting(r.key, v);
  if (r.key && r.key.startsWith('vol')) { try { applyVolumes(); } catch (e) { /* no sound yet */ } }      // heard at once
  if (r.preview && G.menu) { G.menu.preview = performance.now() + 1300; G.menu.changed = r.key; }
}
function nudge(r, dir) {
  if (r.kind === 'slider' || r.kind === 'look') { const g = range(r.key); change(r, limit(value(r) + dir * (STEP[r.key] || .1), g.min, g.max)); return true; }
  if (r.kind === 'choice') { const i = r.options.indexOf(r.get()), n = r.options.length; r.set(r.options[limit(i + dir, 0, n - 1)]); return true; }
  if (r.kind === 'switch') { change(r, dir > 0); return true; }
  return false;
}
function act(r, m) {
  if (r.kind === 'switch') return change(r, !value(r));
  if (r.kind === 'look') return setSetting(r.flip, !getSetting(r.flip));
  if (r.kind === 'choice') { const i = r.options.indexOf(r.get()); return r.set(r.options[(i + 1) % r.options.length]); }
  if (r.kind === 'action') {
    // Anything that cannot be undone is asked for twice.
    if (r.confirm && !(performance.now() < m.armed && m.armedRow === r.name)) { m.armed = performance.now() + 3000; m.armedRow = r.name; return; }
    m.armed = 0; return r.go();
  }
  if (r.go) r.go();
}

// Keys and the pad. (Fingers and the mouse reach the rows through their zones, drawn below.)
export function updateMenu() {
  const m = G.menu;
  if (!m) return;
  G.menuT = G.t;                                   // the key that closes it is not also a key for the game (src/switching.js justClosed)
  if (m.screen === 'camp') return updateCampPanel(m);
  if (m.screen === 'map') return updateMapPanel(m);
  const settings = m.screen === 'settings', rows = settings ? settingsRows(m.tab) : pauseRows();
  const n = rows.length, first = settings ? -1 : 0;                      // -1 is the row of tabs
  const up = hit('NavUp', 'ArrowUp', 'KeyW'), down = hit('NavDown', 'ArrowDown', 'KeyS');
  const left = hit('NavLeft', 'ArrowLeft', 'KeyA'), right = hit('NavRight', 'ArrowRight', 'KeyD');
  m.sel = limit(m.sel, first, n - 1);
  if (up || down) { m.sel = first + (m.sel - first + (down ? 1 : -1) + (n - first)) % (n - first); m.armed = 0; click(); }
  if (settings && hit('PageUp', 'PageDown', 'KeyQ', 'KeyE')) { const nt = tabIds().length; m.tab = (m.tab + (hit('PageDown', 'KeyE') ? 1 : nt - 1)) % nt; m.sel = limit(m.sel, -1, settingsRows(m.tab).length - 1); m.armed = 0; click(); return; }
  if (left || right) {
    if (m.sel === -1) { const nt = tabIds().length; m.tab = (m.tab + (right ? 1 : nt - 1)) % nt; click(); }
    else if (settings && nudge(rows[m.sel], right ? 1 : -1)) click();
  }
  // Space is the street's dodge, the key most often still going when a pause comes up by itself (a hidden tab, the
  // mouse let go): on the pause list it chooses nothing, or a dodge mashed into it could pick "Let Control play" or
  // the field notes (Batch C QA). Enter, the pad's A, a click or a tap choose; Space still works the Settings rows.
  if ((hit('NavOk', 'Enter') || settings && hit('Space')) && m.sel >= 0 && rows[m.sel]) { click(); act(rows[m.sel], m); return; }
  if (hit('Escape', 'Backspace')) { click(); back(); }
}

/* ---------- drawing ---------- */

const show = () => onTouch() ? -9 : G.menu.sel;      // a finger needs no marker
function head(c, w, title, fg) {
  tally(c, 3, 34, 5, 5, RED, 5, 22);
  text(c, title, 40, 34, 28, fg, 300, 'left', w - 220, FACE);
  // Close: a button for a finger, a hint for a key.
  if (onTouch()) {
    rect(c, w - 44, 12, 44, 44, '#fff5dc1c'); drawIcon(c, 'TX', w - 22, 34, 15, fg);
    zone(c, w - 56, 0, 68, 62, { key: 'back', tap: back });
  } else label(c, G.menu.screen === 'pause' ? '{BACK}   RESUME' : '{BACK}   BACK', w, 34, fg, 'right', 200, 12);
  line(c, 0, 60, w, 60, '#fff5dc55');
}
function marker(c, y, hgt, w, on, touched) {
  if (on || touched) { rect(c, -12, y, w + 24, hgt, touched ? '#fff5dc30' : '#fff5dc1c'); rect(c, -12, y, 4, hgt, RED); }
}

// A phone held on its side has room for about seven 44px rows: a longer list goes into two columns (names only)
// rather than rows too thin for a thumb.
export const PAUSE_ROW_MIN = 44;
export const SAVE_FAILED = 'Could not save here: not quitting';
function drawPause(c, w, h, fg, dim) {
  const m = G.menu, rows = pauseRows();
  head(c, w, G.control === 'tick' ? `Paused  /  ${Nm.max}` : 'Paused', fg);
  // (44 CSS px on the glass, whatever the HUD's unit: Batch H stream C, the rows were 42 px at 568x320.)
  const least = Math.max(PAUSE_ROW_MIN, tapUnits());
  const top = 70, room = h - top - 12, cols = room / rows.length < least ? 2 : 1, per = Math.ceil(rows.length / cols);
  const step = Math.min(Math.max(50, least), room / per), cw = cols > 1 ? (w - 16) / 2 : w;
  rows.forEach((r, i) => {
    const col = Math.floor(i / per), y = top + (i % per) * step, x0 = col * (cw + 16);
    const armed = r.kind === 'action' && (performance.now() < m.armed && m.armedRow === r.name || performance.now() < (m.saveFail || 0));
    const failed = r.kind === 'action' && performance.now() < (m.saveFail || 0);
    const again = failed ? SAVE_FAILED : pick('Press again to quit', 'Press again to quit', 'Tap again to quit');
    // (Placed by x0, not by a translate: a zone is kept where it is drawn, in the menu's own coordinates.)
    if (cols > 1) {
      if (i === show() || m.touch === i) { rect(c, x0 - 4, y, cw + 8, step - 2, m.touch === i ? '#fff5dc30' : '#fff5dc1c'); rect(c, x0 - 4, y, 4, step - 2, RED); }
      text(c, armed ? again : r.name, x0 + 8, y + step / 2, 18, armed ? RED : fg, i === 0 ? 600 : 500, 'left', cw - 16);
    }
    else {
      marker(c, y, step - 2, cw, i === show(), m.touch === i);
      text(c, r.name, 8, y + step / 2, 20, fg, i === 0 ? 600 : 500, 'left', w * .5);
      if (armed) text(c, again, w - 8, y + step / 2 + 1, 14, RED, 600, 'right', w * .48);
      else if (r.note) text(c, r.note, w - 8, y + step / 2 + 1, 14, dim, 400, 'right', w * .48);
    }
    line(c, x0, y + step - 1, x0 + cw, y + step - 1, '#fff5dc22');
    zone(c, cols > 1 ? x0 - 4 : -12, y, cw + (cols > 1 ? 8 : 24), step, { key: 'row' + i, over() { m.touch = i; }, tap() { m.touch = -1; click(); act(r, m); } });
  });
}

function track(c, x, y, w, f, fg, key, r, zone = rowZone) {
  // A scale like every other meter in the game: short strokes, a long one every fifth, and a hand on it.
  c.beginPath();
  for (let i = 0; i <= 20; i++) { const X = x + w * i / 20; c.moveTo(X, y + 7); c.lineTo(X, y + 7 - (i / 20 <= f + .001 ? i % 5 ? 9 : 14 : 3)); }
  c.strokeStyle = fg; c.lineWidth = 2; c.stroke();
  rect(c, x + w * f - 1.5, y - 13, 3, 24, RED);
  const g = range(key), H = Math.max(48, tapUnits());
  zone(c, x, y - H / 2, w, H, { key: 'drag' + key, drag(t) { change(r, g.min + t * (g.max - g.min)); } });
}
function box(c, x, y, on, fg) {
  c.strokeStyle = fg; c.lineWidth = 1.5; c.strokeRect(x, y - 10, 20, 20);
  if (on) rect(c, x + 4, y - 6, 12, 12, RED);
}

const tabH = () => Math.max(42, tapUnits());
// A tab with more rows than fit at 44 CSS px (a phone with a controller plugged in: the Camera tab has six) scrolls
// instead of shrinking its rows: a finger drags the list, keys and the pad bring the chosen row into view. The rows'
// zones are cut to the visible band and carry the drag. (review of stream C)
const band = { y0: 0, y1: 1e9, m: null, max: 0, step: 1 };
function rowZone(c, x, y, w, h, on) {
  const y0 = Math.max(y, band.y0), y1 = Math.min(y + h, band.y1);
  if (y1 - y0 < 1) return null;
  const m = band.m, max = band.max, k = Math.max(1e-6, (c.getTransform?.()?.d || 1) / (G.dpr || 1));      // screen px per unit, now
  return zone(c, x, y0, w, y1 - y0, max > 0 ? Object.assign({ scroll(dy) { if (m) m.off = limit((m.off || 0) - dy / k, 0, max); } }, on) : on);
}
export const KEY_HINT = '{TABS}  TABS     {NAV}  CHOOSE     ← →  CHANGE';
function drawSettings(c, w, h, fg, dim) {
  const m = G.menu, rows = settingsRows(m.tab), now = performance.now(), sel = show();
  const previewing = now < m.preview;
  if (!previewing) {
    head(c, w, 'Settings', fg);
    // Tabs. Only the device in hand is not obvious, so every tab is always there.
    // A tab is 44 CSS px tall on the glass, whatever the HUD's unit (Batch H stream C: 35 px at 568x320).
    const TABS = settingsTabs(), tw = Math.min(150, w / TABS.length), th = tabH();
    TABS.forEach((name, i) => {
      const x = i * tw;
      if (sel === -1 && i === m.tab) rect(c, x, 62, tw - 6, th - 4, '#fff5dc1c');
      label(c, name, x + 10, 60 + th / 2 + 1, i === m.tab ? fg : dim, 'left', tw - 20, 13);
      if (i === m.tab) rect(c, x, 60 + th - 3, tw - 6, 3, RED);
      zone(c, x, 60, tw, th, { key: 'tab' + i, tap() { m.tab = i; m.sel = limit(m.sel, -1, settingsRows(i).length - 1); m.armed = 0; click(); } });
    });
    // The keys, readable: the tab key named (it was missing, and the pad's bumpers were a smudge at 11 px in the dim ink).
    // On a line of their own at the foot of the panel: beside the tabs they were squeezed into the last few pixels.
    if (!onTouch()) text(c, KEY_HINT, w / 2, h - 14, 13, fg, 600, 'center', w - 8);
  }
  // Rows of 44 CSS px or more: where they do not all fit, the list scrolls (rowZone).
  const foot = onTouch() ? 4 : 30, top = Math.max(108, 60 + tabH() + 1), room = h - top - foot;
  let step = Math.min(56, room / Math.max(4, rows.length));
  if (step < tapUnits()) step = tapUnits();
  const over = Math.max(0, rows.length * step - room);
  m.off = limit(m.off || 0, 0, over);
  if (over && sel >= 0) m.off = limit(m.off, (sel + 1) * step - room, sel * step);      // keys and the pad: the chosen row in view
  if (m.tab !== m.offTab) { m.offTab = m.tab; m.off = 0; }
  Object.assign(band, { y0: top, y1: top + room, m, max: over, step });
  const scrolled = over > 0;
  if (scrolled) { c.save(); c.beginPath(); c.rect(-14, top, w + 28, room); c.clip(); }
  rows.forEach((r, i) => {
    const y = top + i * step - m.off, mid = y + step / 2, v = value(r), armed = r.kind === 'action' && now < m.armed && m.armedRow === r.name;
    if (previewing && r.key !== m.changed) return;          // only the control being changed stays, over the real buttons
    if (!previewing) marker(c, y, step - 2, w, i === sel, false);
    else { c.beginPath(); rr(c, -14, y + 3, w + 28, step - 6, 6); c.fillStyle = '#080b0cf2'; c.fill(); }      // its own plate, so it reads over the buttons it is changing
    text(c, r.name, 8, r.note && !previewing ? mid - 9 : mid, 17, fg, 500, 'left', w * .42);
    if (r.note && !previewing) text(c, armed ? pick('Press again to ', 'Press again to ', 'Tap again to ') + (r.verb || 'wipe').toLowerCase() + ' it' : r.note, 8, mid + 11, 13, armed ? RED : dim, 400, 'left', w * .46);
    const x0 = w * .48, x1 = w - 8;
    if (r.kind === 'slider' || r.kind === 'look') {
      const g = range(r.key), look = r.kind === 'look', tw = x1 - x0 - (look ? 196 : 70);
      track(c, x0, mid, tw, (v - g.min) / (g.max - g.min), fg, r.key, r);
      text(c, r.show(v), x0 + tw + 58, mid, 15, fg, 500, 'right', 52);
      if (look) {
        const on = getSetting(r.flip);
        box(c, x1 - 112, mid, on, fg); text(c, 'Invert Y', x1 - 84, mid, 14, on ? fg : dim, 500, 'left', 84);
        rowZone(c, x1 - 122, y, 130, step, { key: 'flip' + r.flip, tap() { setSetting(r.flip, !getSetting(r.flip)); click(); } });
      }
    } else if (r.kind === 'switch') {
      box(c, x1 - 20, mid, v, fg); text(c, v ? 'On' : 'Off', x1 - 30, mid, 15, v ? fg : dim, 500, 'right');
      rowZone(c, -12, y, w + 24, step, { key: 'sw' + i, tap() { change(r, !value(r)); click(); } });
    } else if (r.kind === 'choice') {
      const n = r.options.length, cw = Math.min(92, (x1 - x0) / n), left = x1 - cw * n;
      r.options.forEach((o, j) => {
        const on = o === v, x = left + j * cw;
        if (on) rect(c, x + 2, mid - 15, cw - 4, 30, fg); else { c.strokeStyle = '#fff5dc55'; c.lineWidth = 1; c.strokeRect(x + 2.5, mid - 14.5, cw - 5, 29); }
        label(c, o.toUpperCase(), x + cw / 2, mid + 1, on ? DARK : dim, 'center', cw - 10, 12);
        rowZone(c, x, y, cw, step, { key: i ? 'opt' + i + '_' + j : 'opt' + j, tap() { r.set(o); click(); } });
      });
    } else if (r.kind === 'action') {
      label(c, armed ? 'SURE?' : r.verb || 'WIPE', x1, mid + 1, armed ? RED : fg, 'right', 120, 13);
      rowZone(c, -12, y, w + 24, step, { key: 'act' + i, tap() { act(r, m); click(); } });
    }
    if (!previewing) line(c, 0, y + step - 1, w, y + step - 1, '#fff5dc22');
  });
  if (scrolled) {
    c.restore();
    // How far down the list is, on its right edge.
    rect(c, w + 4, top + room * m.off / (rows.length * step), 3, room * room / (rows.length * step), '#fff5dc66');
  }
}

// The whole screen: a dark sheet over the frozen street, then the list. While a control setting is being changed
// the sheet thins and the real buttons show through, so the size and the side are judged where they will be.
export function drawMenu(c, w, h, unit) {
  if (G.menu.screen === 'camp') return drawCampPanel(c, w, h);
  const m = G.menu, real = G.realm === 'real', fg = real ? ICE : BONE, dim = real ? MUTED : '#d8ceb8';
  const previewing = m.screen === 'settings' && performance.now() < m.preview;
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, previewing ? '#080b0c8c' : '#080b0ce6');
  if (previewing) {
    c.save(); c.setTransform(G.dpr || 1, 0, 0, G.dpr || 1, 0, 0);
    layout(G.realm === 'real' ? 'hall' : 'play', true); drawTouch(c, true);
    c.restore();
  }
  const width = Math.min(640, w - 24), x = (w - width) / 2;
  c.save(); c.translate(x, 0);
  if (m.screen === 'pause') drawPause(c, width, h, fg, dim); else drawSettings(c, width, h, fg, dim);
  c.restore();
}

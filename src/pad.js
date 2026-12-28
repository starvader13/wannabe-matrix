// The gamepad. Read once a frame and fed in as a source (src/input.js): it holds the same key codes a keyboard
// would, pushes a stick for movement and turns the camera. Nothing else in the game knows a pad exists.
// What a button means depends on where the player is (the street, a conversation, the field notes...), so the
// street's dodge is also "continue" in a conversation without the two ever being confused.
import { G, feed } from './state.js';
import { addSource, device, useDevice } from './input.js';
import { padStyle, buttonName } from './prompts.js';
import { lookScale, getSetting } from './settings.js';

// The feel, in one place: every number a hand on the pad can feel, to be retuned here and nowhere else.
// Defaults from the market research of 2026-12-20 (run9/research/defaults.md: XInput, Unity, the Xbox and Game
// Accessibility Guidelines; values the research marks as estimates are noted). Angles in radians a second, times
// in seconds, motors 0 to 1 (strong is the heavy low motor, weak the light high one), rumble lengths in
// milliseconds, everything else a share of the stick's or trigger's full travel.
const DEG = Math.PI / 180;
export const PAD = {
  // Sticks: scaled radial dead zones. The slack inside `dead` is cut out of the stick's length (never per axis, so
  // there is no snapping to the four directions), and what is left is stretched so the output starts at 0 just
  // past the dead zone and reaches 1 at `outer` (short of the rim, so a worn stick still gets there).
  dead: .15, outer: .925,                     // left stick (movement)
  curve: 1.2,                                 // left stick: bend on the length (1 is straight; above 1 finer near the centre)
  lookDead: .17,                              // right stick (camera)
  lookCurve: 1.7,                             // right stick: power on the length [estimate: 1.5 to 2.0]
  // Camera speed at full right stick, before the player's Controller sensitivity (Settings; 1.0 is these).
  yaw: 200 * DEG, pitch: 140 * DEG,           // [estimate] 200 and 140 degrees a second
  ramp: .2,                                   // a push builds to its full turn speed over this long [estimate: .15 to .25]
  // Triggers: past `trigger` a squeeze counts (an analog trigger needs little travel), and it lets go only
  // below `triggerOff`, so it cannot flutter. Any other button is pressed past `button`.
  trigger: .12, triggerOff: .07, button: .5,
  hold: .38,                                  // how long a "hold" button (R3) is held before it is a hold
  viewHold: .6,                               // View held this long lets Control play (a ring fills): a tap is Max
  repeat: .42, repeatEvery: .14,              // menus: a held direction steps again after, and then every
  flick: .6, flickOff: .4,                    // menus: the stick counts as a direction here, and lets go here
  latchOff: .25,                              // a clicked-in (L3) sprint ends once the stick has rested this long
  // Rumble, as [strong, weak, ms], through the pad's dual-rumble actuator. Every magnitude is scaled by the
  // player's Vibration strength (Settings, 0 to 100%); Vibration off silences it. Never the only cue for anything.
  rumble: {
    light: [0, .3, 80],                       // a blow landed or taken
    heavy: [.8, 0, 200],                      // a heavy blow: a counter, a finisher, a big hit taken [estimate]
    heavyStop: .1, heavyHp: 14,               // ...which is a freeze frame this long, or this much damage taken
    bigLanding: [.4, .4, 120],                // a hard landing off a roof [estimate]
    landing: [0, .14, 45],                    // a step down: a tick
    down: [.9, .5, 420],                      // knocked out
    slow: [0, .22, 240],                      // time opening up: a soft hum
  },
};

const NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'START', 'L3', 'R3', 'DU', 'DD', 'DL', 'DR'];
const N = NAMES.length, LT = 6, RT = 7, L3 = 10;
// The left stick as four more buttons, for menus.
const FLICKS = ['SU', 'SD', 'SL', 'SR'];

// Where the player is -> what each button presses. Codes are the keyboard's own wherever the keyboard has one.
const MAP = {
  title: { A: 'Enter', START: 'Enter', B: 'Escape', DU: 'NavUp', DD: 'NavDown', SU: 'NavUp', SD: 'NavDown' },     // up and down: Continue or New game
  over: { START: 'KeyR', RB: 'PageDown' },
  lost: Object.fromEntries(NAMES.map(n => [n, 'PadResume'])),
  code: { B: 'PadBack', START: 'PadBack' },
  menu: { A: 'NavOk', B: 'Escape', START: 'KeyH', DU: 'NavUp', DD: 'NavDown', SU: 'NavUp', SD: 'NavDown', DL: 'NavLeft', DR: 'NavRight', SL: 'NavLeft', SR: 'NavRight', LB: 'PageUp', RB: 'PageDown' },
  // (A, up and down: the LESSONS page's rows, replay and Trials: src/mastery.js pageKeys.)
  help: { VIEW: 'PadSettings', B: 'Escape', START: 'Escape', LB: 'PageUp', RB: 'PageDown', DL: 'PageUp', DR: 'PageDown', SL: 'PageUp', SR: 'PageDown', X: 'KeyX', Y: 'PadCalm',
    A: 'NavOk', DU: 'NavUp', DD: 'NavDown', SU: 'NavUp', SD: 'NavDown' },
  dialog: { A: 'NavOk', B: 'Escape', X: 'KeyZ', DU: 'NavUp', DD: 'NavDown', SU: 'NavUp', SD: 'NavDown' },
  hall: { A: 'KeyE', B: 'KeyE', Y: 'KeyC', START: 'PadPause', VIEW: 'Tab', R3: 'PadCenter' },      // Y: the camp panel (src/ui/camp.js)
  // Max on his feet: B (like View) is the way back to Iris, X sits him down at the console (src/switching.js).
  tick: { A: 'KeyE', B: 'Tab', X: 'KeyF', START: 'PadPause', VIEW: 'Tab', Y: 'KeyO', R3: 'PadCenter' },
  // Max's street feed: the stick moves the cursor, A takes the lit target, the D-pad picks a hack by number (LIST),
  // B (like View) goes back to Iris, X stands him up in the Hall, LT opens his scripts.
  feed: { A: 'HackGo', B: 'Tab', X: 'FeedLeave', LT: 'KeyE', LB: 'HackPrev', RB: 'HackNext', DU: 'Digit1', DL: 'Digit2', DR: 'Digit3', DD: 'Digit4', START: 'PadPause', VIEW: 'Tab', Y: 'KeyO' },
  play: {
    A: 'Space', B: 'KeyE', X: 'KeyJ', Y: 'KeyK', RB: 'KeyL', LB: 'KeyF',
    DU: 'Digit1', DL: 'Digit2', DR: 'Digit3', DD: 'Digit4', START: 'PadPause',
  },
};
// On the street two buttons do one thing tapped and another held. (A held button cannot be pressed by accident.)
// View: a tap is Max (the everyday switch); held, a ring fills and Control plays her (the one that costs).
// R3: a click re-centres the camera behind her, as in most third-person games (src/camera.js centreStep); held, it
// calls the fighters. How far back the camera stands is a setting (Settings › Camera › Camera distance).
// (L3 is the run latch, so the two stick clicks never share a job.)
// START: a tap is the pause menu, as on every console and as the phone's menu button is (Resume, the field notes, Settings,
// Skip lesson, Leave a Trial, Quit to title: src/ui/menu.js); held, the full map comes up (src/ui/map.js). M on the
// keyboard. (Launch audit 2026-12-28: START used to open the field notes, and the pause menu had no way in from a pad,
// so a pad could not skip a lesson, leave a Trial or quit to the title, though the lesson card said "{help} › Skip".)
// The D-pad is the hack list (src/hacks.js ORDER), the same on the street as on Max's feed: up, left, right and down
// tapped are 1 to 4; left and right held are 5 and 6. On the street, down held takes his offer (Y on the keys).
const LIST = { DL: { tap: 'Digit2', hold: 'Digit5' }, DR: { tap: 'Digit3', hold: 'Digit6' } };
const HELD = { VIEW: { tap: 'Tab', hold: 'KeyT', after: PAD.viewHold }, R3: { tap: 'PadCenter', hold: 'KeyG' }, START: { tap: 'PadPause', hold: 'KeyM', after: 0.45 },
  ...LIST, DD: { tap: 'Digit4', hold: 'KeyY' } };
const REPEATS = new Set(['NavUp', 'NavDown', 'NavLeft', 'NavRight', 'PageUp', 'PageDown']);
const TAPS = new Set(['PadResume', 'PadCenter', 'PadPause']);              // pressed and let go at once, never held

export function context() {
  if (G.padLost) return 'lost';
  if (!G.started) return 'title';
  if (G.over) return 'over';
  if (G.code) return 'code';
  if (G.help) return G.menu ? 'menu' : 'help';             // the pause menu and the settings ride on the notes' pause
  if (G.dialog) return 'dialog';
  if (G.realm === 'real') return G.control === 'tick' ? (G.watch ? 'feed' : 'tick') : 'hall';
  return 'play';
}

// A round dead zone: the slack is cut out of the stick's length, not out of each axis, so a diagonal is as
// easy to hold as a straight line. What is left is stretched back to 0..1 and bent by the curve.
export function radial(x, y, dead, outer = PAD.outer, curve = 1) {
  const m = Math.hypot(x, y);
  if (!(m > dead)) return { x: 0, y: 0, len: 0 };
  const len = Math.min(1, (m - dead) / (outer - dead)) ** curve;
  return { x: x / m * len, y: y / m * len, len };
}

const src = addSource('pad');
const fresh = () => ({ was: new Array(N + 4).fill(false), code: new Array(N + 4).fill(null), t: new Array(N + 4).fill(0), fired: new Array(N + 4).fill(false),
  latch: false, winded: false, restT: 0, lookLen: 0, focus: false, ctx: '', oweQ: false });
let S = fresh(), active = null, activeId = '', lastT = 0, onFirst = null, wired = false, odd = '';
export const padState = () => ({ active, id: activeId, latch: S.latch, source: src });

export function initPad(first) {
  onFirst = first;
  if (wired || typeof addEventListener !== 'function') return;
  wired = true;
  // Browsers only show a pad after one of its buttons is pressed; the poll below notices it either way.
  addEventListener('gamepadconnected', () => {});
  addEventListener('gamepaddisconnected', e => { if (e.gamepad && e.gamepad.index === active) lose(); });
}

const value = b => b == null ? 0 : typeof b === 'number' ? b : b.value || (b.pressed ? 1 : 0);
function downNow(gp, i) {
  const b = gp.buttons[i], v = value(b);
  if (i === LT || i === RT) return v > (S.was[i] ? PAD.triggerOff : PAD.trigger);   // a trigger has to travel, and lets go lower down
  return !!(b && b.pressed) || v > PAD.button;
}
const busy = gp => gp.buttons.some((b, i) => i < N && value(b) > .5) || Math.hypot(gp.axes[0] || 0, gp.axes[1] || 0) > .5 || Math.hypot(gp.axes[2] || 0, gp.axes[3] || 0) > .5;

function lose() {
  if (active == null) return;
  active = null; src.clear(); S = fresh();
  // Mid-game, with the pad the device in hand: stop the world and say so. Any key, or the pad coming back, carries on.
  if (device.kind === 'pad' && G.started && !G.over) G.padLost = true;
}
function adopt(gp) {
  src.clear(); S = fresh();
  active = gp.index; activeId = gp.id || '';
  const style = padStyle(activeId);
  if (G.started && !G.over) feed('Controller connected: ' + (style === 'ps' ? 'PlayStation' : style === 'nintendo' ? 'Nintendo' : 'Xbox') + ' layout. ' + buttonName('START', style) + ' opens the menu.', 'good');
}

function press(i, ctx) {
  const name = i < N ? NAMES[i] : FLICKS[i - N];
  S.t[i] = 0; S.fired[i] = false; S.code[i] = null;
  if (ctx === 'play') {
    // Focus is held, not switched: squeeze to open time, let go to close it.
    if (i === LT) { if (G.player && !G.player.focusOn) src.tap('KeyQ'); S.focus = true; S.oweQ = false; return; }
    if (i === L3) { S.latch = !S.latch; S.restT = 0; return; }
    if (HELD[name]) { S.code[i] = HELD[name]; return; }
  }
  if (ctx === 'feed' && LIST[name]) { S.code[i] = LIST[name]; return; }
  const code = MAP[ctx][name];
  if (!code) return;
  S.code[i] = code;
  if (REPEATS.has(code) || TAPS.has(code)) src.tap(code); else src.press(code);
}
function release(i) {
  const code = S.code[i];
  S.code[i] = null;
  if (i === LT && S.focus) { S.focus = false; if (G.player && G.player.focusOn) { if (context() === 'play') src.tap('KeyQ'); else S.oweQ = true; } return; }
  if (!code) return;
  if (typeof code === 'object') { if (!S.fired[i] && code.tap) src.tap(code.tap); return; }
  src.release(code);
}
function held(i, dt) {
  const code = S.code[i];
  if (!code) return;
  S.t[i] += dt;
  if (typeof code === 'object') {
    if (!S.fired[i] && code.hold && S.t[i] >= (code.after ?? PAD.hold)) { S.fired[i] = true; src.tap(code.hold); }
  } else if (REPEATS.has(code) && S.t[i] >= PAD.repeat) { S.t[i] -= PAD.repeatEvery; src.tap(code); }
}

// Once a frame, before the game reads its keys.
export function pollPad(now = performance.now()) {
  const dt = Math.min(.05, Math.max(0, (now - lastT) / 1000));
  lastT = now;
  const list = globalThis.navigator?.getGamepads?.();
  const pads = [];
  if (list) for (const gp of list) if (gp && gp.connected !== false && gp.buttons && gp.axes) pads.push(gp);
  let gp = pads.find(g => g.index === active);
  if (!gp && active != null) lose();                                   // unplugged, or its battery went
  // Whichever pad is being used is the pad. (A second one takes over the moment it is touched.)
  const other = pads.find(g => g !== gp && busy(g));
  if (other && (!gp || !busy(gp))) { gp = other; adopt(gp); }
  if (!gp) { feel(null); return; }
  // A pad the browser cannot lay out (no 'standard' mapping: some generic pads, and Firefox on Linux) reports its
  // buttons in its own order, so A may not be A. Said once a pad, once the story is under way, so the player knows why.
  if (gp.mapping !== 'standard' && G.started && !G.over && odd !== (gp.id || '?')) {
    odd = gp.id || '?';
    feed('This controller has no standard layout in this browser: its buttons may not match the hints. Chrome or Edge usually know it.', 'bad');
  }

  const ctx = context();
  // A press belongs to the screen it was made on (as a finger's does, src/touch.js): when the screen changes, what is
  // held lets go and a View still held never fires (no T into the field notes, no Tab into a menu on its release).
  // The button has to come up before it presses anything on the new screen.
  if (ctx !== S.ctx) {
    if (S.ctx) for (let i = 0; i < N + 4; i++) {
      const code = S.code[i];
      if (code && typeof code === 'object') S.fired[i] = true;
      else if (code) { src.release(code); S.code[i] = null; }
    }
    // (Focus on the trigger is the exception: a squeeze that started on the street still ends Focus when it lets go,
    // even if a conversation or the pause came up in between. Let go off the street, the Q is owed until she is back.)
    if (ctx === 'play' && S.oweQ) { S.oweQ = false; if (G.player && G.player.focusOn && !S.was[LT]) src.tap('KeyQ'); }
    S.ctx = ctx;
  }
  // Settings › Camera › Stick dead zone moves both sticks' dead zones together, keeping the look stick's extra margin.
  const dz = getSetting('padDead'), ld = PAD.lookDead + (dz - PAD.dead);
  const raw = radial(gp.axes[0] || 0, gp.axes[1] || 0, dz), mv = radial(gp.axes[0] || 0, gp.axes[1] || 0, dz, PAD.outer, PAD.curve);
  const lk = radial(gp.axes[2] || 0, gp.axes[3] || 0, ld, PAD.outer, PAD.lookCurve);
  let any = raw.len > .35 || lk.len > .2;

  for (let i = 0; i < N + 4; i++) {
    let on;
    if (i < N) on = downNow(gp, i);
    else {
      const t = S.was[i] ? PAD.flickOff : PAD.flick, a = i - N;
      on = a === 0 ? raw.y < -t : a === 1 ? raw.y > t : a === 2 ? raw.x < -t : raw.x > t;
    }
    if (on && !S.was[i]) { S.was[i] = true; any = true; press(i, ctx); }
    else if (!on && S.was[i]) { S.was[i] = false; release(i); }
    else if (on) held(i, dt);
  }
  if (any) {
    useDevice('pad', padStyle(gp.id || ''));
    if (onFirst) onFirst();
  }

  // Movement only where there is somewhere to walk; a menu reads the stick as up, down, left and right instead.
  const walking = ctx === 'play' || ctx === 'hall' || ctx === 'tick' || ctx === 'feed';
  src.move.x = walking ? mv.x : 0; src.move.y = walking ? mv.y : 0;
  // Sprint: hold the right trigger, or click the stick in once and it stays on until she stops.
  // Winded, the latch lets go (src/player.js STAMINA). Clicked in again while she is still winded, it waits to
  // press run until her breath is back, so the sprint returns by itself then: the click was the fresh press.
  // The trigger has no such wait: held through it, she jogs until it is let go and squeezed again.
  const p = G.player, winded = !!(p && p.winded);
  if (winded && !S.winded) S.latch = false;
  S.winded = winded;
  if (S.latch) {
    S.restT = raw.len ? 0 : S.restT + dt;
    if (S.restT > PAD.latchOff || ctx !== 'play') S.latch = false;
  }
  src.set('ShiftLeft', S.was[RT] || (S.latch && !winded));

  // The camera. A push builds to its turn speed over PAD.ramp (a small correction gets there almost at once, a
  // full turn in a fifth of a second), and easing off or letting go is felt at once: the view never drifts on.
  if (lk.len && (ctx === 'play' || ctx === 'hall' || ctx === 'tick')) {
    S.lookLen = lk.len <= S.lookLen ? lk.len : Math.min(lk.len, S.lookLen + dt / PAD.ramp);
    const k = S.lookLen / lk.len, sens = lookScale('pad');
    src.turn(lk.x * k * PAD.yaw * sens * dt, lk.y * k * PAD.pitch * sens * (flipped() ? -1 : 1) * dt);
  } else S.lookLen = 0;

  feel(gp);
}

// Settings a player may want, kept between visits: padInvertY=1, padRumble=0 and padRumbleLevel (in the browser's local storage).
// The Settings screen writes the same two keys (src/settings.js).
const flipped = () => getSetting('padInvert');

/* ---------- rumble ---------- */

// One short buzz. strong is the heavy motor (a thud), weak the light one (a tick); both 0 to 1.
// A buzz never cuts off a harder one that is still playing. Rumble is its own setting (Settings › Game): the calm
// camera, which is about the picture, leaves it alone (Batch H stream C).
let buzzUntil = 0, buzzAt = 0;
export function rumble(gp, strong, weak, ms) {
  const a = gp && (gp.vibrationActuator || gp.hapticActuators?.[0]);
  const g = getSetting('rumble');                                  // the player's Vibration strength, 0 to 1
  if (!a || device.kind !== 'pad' || !getSetting('vibrate') || !(g > 0)) return false;
  strong = Math.min(1, strong * g); weak = Math.min(1, weak * g);
  const now = lastT, level = Math.max(strong, weak);              // the frame's own clock
  if (now < buzzUntil && level < buzzAt) return false;
  buzzUntil = now + ms; buzzAt = level;
  try {
    const r = a.playEffect ? a.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak })
      : a.pulse ? a.pulse(level, ms) : null;
    if (r && r.catch) r.catch(() => {});
  } catch (e) { /* this pad cannot */ }
  return true;
}

// Watch the game for the moments a hand should feel, instead of asking every blow to remember the pad:
// a hit landing (the freeze frame), a hit taken, a hard landing, time opening up, going down.
let seen = null;
function feel(gp) {
  const p = G.player, on = !!gp && !!p && G.started && !G.over && !G.padLost && !G.help && !G.code && !G.dialog;
  const now = { stop: G.hitstop || 0, hp: p ? p.hp : 0, slow: !!G.slow, landing: p ? p.landing : null, ko: !!(p && p.ko > 0), realm: G.realm };
  const was = seen; seen = now;
  if (!on || !was || was.realm !== now.realm) return;
  const R = PAD.rumble;
  if (now.ko && !was.ko) rumble(gp, ...R.down);
  else if (now.hp < was.hp - .5) rumble(gp, ...(was.hp - now.hp >= R.heavyHp ? R.heavy : R.light));
  else if (now.stop > was.stop + .01) rumble(gp, ...(now.stop >= R.heavyStop ? R.heavy : R.light));
  else if (now.landing && now.landing !== was.landing) rumble(gp, ...(now.landing.big ? R.bigLanding : R.landing));
  else if (now.slow && !was.slow) rumble(gp, ...R.slow);
}

// View held on the street, for the ring that fills on screen (src/ui/layers.js): 0 to 1 of the way to letting
// Control play, or 0 when it is not held (or has already fired).
export function viewHeld() {
  const i = NAMES.indexOf('VIEW'), code = S.code[i];
  if (!code || typeof code !== 'object' || code.hold !== 'KeyT' || S.fired[i]) return 0;
  return Math.min(1, S.t[i] / PAD.viewHold);
}

// For tests: forget every pad and start clean.
export function resetPad() { active = null; activeId = ''; odd = ''; src.clear(); S = fresh(); seen = null; lastT = 0; buzzUntil = 0; G.padLost = false; }

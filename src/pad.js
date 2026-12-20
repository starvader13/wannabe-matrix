// The gamepad. Read once a frame and fed in as a source (src/input.js): it holds the same key codes a keyboard
// would, pushes a stick for movement and turns the camera. Nothing else in the game knows a pad exists.
// What a button means depends on where the player is (the street, a conversation, the field notes...), so the
// street's dodge is also "continue" in a conversation without the two ever being confused.
import { G, feed } from './state.js';
import { addSource, device, useDevice } from './input.js';
import { padStyle, buttonName } from './prompts.js';
import { lookScale, getSetting } from './settings.js';

// The feel, in one place. Angles in radians a second, times in seconds, everything else a share of full travel.
export const PAD = {
  dead: .16, outer: .95, curve: 1.2,          // left stick: ignore the slack round the centre, reach full before the rim
  lookDead: .14, lookCurve: 2.1,              // right stick: fine near the centre, quick at the rim
  yaw: 2.7, pitch: 1.5,                       // the camera's speed at the rim
  boost: .6, boostAfter: .18, boostOver: .5,  // held hard over, it speeds up by this much, after and over these times
  trigger: .4, triggerOff: .25,               // a trigger counts as pressed here, and let go here
  hold: .38,                                  // how long a "hold" button is held
  repeat: .42, repeatEvery: .14,              // menus: a held direction steps again after, and then every
  flick: .6, flickOff: .4,                    // menus: the stick counts as a direction here, and lets go here
  latchOff: .25,                              // a clicked-in sprint ends once the stick has rested this long
};

const NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'START', 'L3', 'R3', 'DU', 'DD', 'DL', 'DR'];
const N = NAMES.length, LT = 6, RT = 7, L3 = 10;
// The left stick as four more buttons, for menus.
const FLICKS = ['SU', 'SD', 'SL', 'SR'];

// Where the player is -> what each button presses. Codes are the keyboard's own wherever the keyboard has one.
const MAP = {
  title: { A: 'Enter', START: 'Enter' },
  over: { START: 'KeyR' },
  lost: Object.fromEntries(NAMES.map(n => [n, 'PadResume'])),
  code: { B: 'PadBack', START: 'PadBack' },
  menu: { A: 'NavOk', B: 'Escape', START: 'KeyH', DU: 'NavUp', DD: 'NavDown', SU: 'NavUp', SD: 'NavDown', DL: 'NavLeft', DR: 'NavRight', SL: 'NavLeft', SR: 'NavRight', LB: 'PageUp', RB: 'PageDown' },
  help: { VIEW: 'PadSettings', B: 'Escape', START: 'Escape', LB: 'PageUp', RB: 'PageDown', DL: 'PageUp', DR: 'PageDown', SL: 'PageUp', SR: 'PageDown', X: 'KeyX', Y: 'PadCalm' },
  dialog: { A: 'NavOk', B: 'Escape', DU: 'NavUp', DD: 'NavDown', SU: 'NavUp', SD: 'NavDown' },
  hall: { A: 'KeyE', B: 'KeyE', START: 'KeyH', VIEW: 'Tab' },
  tick: { A: 'KeyE', B: 'KeyE', X: 'KeyF', START: 'KeyH', VIEW: 'Tab', Y: 'KeyO' },
  // Tick's street feed: the stick moves the cursor, A takes the lit target, the D-pad picks a hack by number.
  feed: { A: 'HackGo', B: 'FeedLeave', LB: 'HackPrev', RB: 'HackNext', DU: 'Digit1', DL: 'Digit2', DR: 'Digit3', START: 'KeyH', VIEW: 'Tab', Y: 'KeyO' },
  play: {
    A: 'Space', B: 'KeyE', X: 'KeyJ', Y: 'KeyK', RB: 'KeyL', LB: 'KeyF',
    DU: 'Digit1', DL: 'Digit2', DR: 'Digit3', DD: 'Digit4', START: 'KeyH',
  },
};
// On the street two buttons do one thing tapped and another held. (A held button cannot be pressed by accident.)
const HELD = { VIEW: { tap: 'KeyT', hold: 'Tab' }, R3: { hold: 'KeyG' } };
const REPEATS = new Set(['NavUp', 'NavDown', 'NavLeft', 'NavRight', 'PageUp', 'PageDown']);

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
  latch: false, restT: 0, boostT: 0, focus: false });
let S = fresh(), active = null, activeId = '', lastT = 0, onFirst = null, wired = false;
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
  return !!(b && b.pressed) || v > .5;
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
  if (G.started && !G.over) feed('Controller connected: ' + (style === 'ps' ? 'PlayStation' : style === 'nintendo' ? 'Nintendo' : 'Xbox') + ' layout. ' + buttonName('START', style) + ' opens the field notes.', 'good');
}

function press(i, ctx) {
  const name = i < N ? NAMES[i] : FLICKS[i - N];
  S.t[i] = 0; S.fired[i] = false; S.code[i] = null;
  if (ctx === 'play') {
    // Focus is held, not switched: squeeze to open time, let go to close it.
    if (i === LT) { if (G.player && !G.player.focusOn) src.tap('KeyQ'); S.focus = true; return; }
    if (i === L3) { S.latch = !S.latch; S.restT = 0; return; }
    if (HELD[name]) { S.code[i] = HELD[name]; return; }
  }
  const code = MAP[ctx][name];
  if (!code) return;
  S.code[i] = code;
  if (REPEATS.has(code) || code === 'PadResume') src.tap(code); else src.press(code);
}
function release(i) {
  const code = S.code[i];
  S.code[i] = null;
  if (i === LT && S.focus) { S.focus = false; if (G.player && G.player.focusOn && context() === 'play') src.tap('KeyQ'); return; }
  if (!code) return;
  if (typeof code === 'object') { if (!S.fired[i] && code.tap) src.tap(code.tap); return; }
  src.release(code);
}
function held(i, dt) {
  const code = S.code[i];
  if (!code) return;
  S.t[i] += dt;
  if (typeof code === 'object') {
    if (!S.fired[i] && code.hold && S.t[i] >= PAD.hold) { S.fired[i] = true; src.tap(code.hold); }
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

  const ctx = context();
  const raw = radial(gp.axes[0] || 0, gp.axes[1] || 0, PAD.dead), mv = radial(gp.axes[0] || 0, gp.axes[1] || 0, PAD.dead, PAD.outer, PAD.curve);
  const lk = radial(gp.axes[2] || 0, gp.axes[3] || 0, PAD.lookDead, PAD.outer, PAD.lookCurve);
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
  if (S.latch) {
    S.restT = raw.len ? 0 : S.restT + dt;
    if (S.restT > PAD.latchOff || ctx !== 'play') S.latch = false;
  }
  src.set('ShiftLeft', S.was[RT] || S.latch);

  // The camera. Held hard over, it gathers speed, so a full turn is quick and a small correction stays small.
  if (lk.len && (ctx === 'play' || ctx === 'hall' || ctx === 'tick')) {
    S.boostT = lk.len > .92 ? S.boostT + dt : 0;
    const k = 1 + PAD.boost * Math.min(1, Math.max(0, S.boostT - PAD.boostAfter) / PAD.boostOver);
    const sens = lookScale('pad');
    src.turn(lk.x * PAD.yaw * k * sens * dt, lk.y * PAD.pitch * sens * (flipped() ? -1 : 1) * dt);
  } else S.boostT = 0;

  feel(gp);
}

// Two settings a player may want, kept between visits: padInvertY=1 and padRumble=0 (in the browser's local storage).
// The Settings screen writes the same two keys (src/settings.js).
const flipped = () => getSetting('padInvert');

/* ---------- rumble ---------- */

// One short buzz. strong is the heavy motor (a thud), weak the light one (a tick); both 0 to 1.
// A buzz never cuts off a harder one that is still playing. Off with the calm camera, like the shake.
let buzzUntil = 0, buzzAt = 0;
export function rumble(gp, strong, weak, ms) {
  const a = gp && (gp.vibrationActuator || gp.hapticActuators?.[0]);
  if (!a || G.calm || device.kind !== 'pad' || !getSetting('vibrate')) return false;
  const now = lastT, level = Math.max(strong, weak);              // the frame's own clock
  if (now < buzzUntil && level < buzzAt) return false;
  buzzUntil = now + ms; buzzAt = level;
  try {
    const r = a.playEffect ? a.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) })
      : a.pulse ? a.pulse(Math.min(1, level), ms) : null;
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
  if (now.ko && !was.ko) rumble(gp, .9, .5, 420);
  else if (now.hp < was.hp - .5) rumble(gp, Math.min(.85, .4 + (was.hp - now.hp) * .03), .3, 150);
  else if (now.stop > was.stop + .01) rumble(gp, Math.min(.6, .12 + now.stop * 3.2), .35, Math.round(50 + now.stop * 500));
  else if (now.landing && now.landing !== was.landing) rumble(gp, now.landing.big ? .55 : 0, now.landing.big ? .25 : .14, now.landing.big ? 170 : 45);
  else if (now.slow && !was.slow) rumble(gp, 0, .22, 240);
}

// For tests: forget every pad and start clean.
export function resetPad() { active = null; activeId = ''; src.clear(); S = fresh(); seen = null; lastT = 0; buzzUntil = 0; G.padLost = false; }

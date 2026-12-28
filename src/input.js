import { G } from './state.js';
import { lookScale, lookFlip } from './settings.js';

export const keys = new Set();
export const pressed = new Set();
// The presses this frame that came from the keyboard itself (not a pad or a finger pressing the same code): a key
// pressed and let go inside one frame is still known to be a key (src/player.js Hold Q for Focus).
export const keyPressed = new Set();
export const mouse = { x: 0, y: 0 };
// Mouse-look while the pointer is captured, and the scroll wheel; the 3D view reads and empties these.
export const look = { dx: 0, dy: 0, wheel: 0, t: -Infinity, skip: 0, hint: 10 };
export const locked = () => !!globalThis.document?.pointerLockElement;
// The browser keeps the Esc that lets a captured pointer go: the page never sees it. Playing Max on his feet in the
// Hall, Esc is the way back to Iris, so a capture lost that way (the window still focused and showing, and nothing
// the game itself let go for: a menu, the editor, the feed, the ending) is taken as that Esc (src/switching.js).
// Playing Iris (owner, 2026-12-24), that same Esc also opens the pause menu: one press lets the mouse go and pauses,
// as players expect (src/ui/menu.js escPause).
export const lockEsc = (doc = globalThis.document) => !!doc && !doc.hidden && (doc.hasFocus ? doc.hasFocus() : true) &&
  G.started && !G.over && !G.help && !G.code && !G.dialog && !G.watch && (G.control === 'tick' ? G.realm === 'real' : G.control === 'wren');
// The full map (src/ui/map.js) keeps a captured mouse captured; Esc there lets it go, and that release is the Esc that
// closes the map.
// (Only the player's Esc: a release the game asked for itself, letGo() below, is not one.)
export const mapEsc = (doc = globalThis.document, now = performance.now()) => !!doc && !doc.hidden && (doc.hasFocus ? doc.hasFocus() : true) && G.menu?.screen === 'map' && now - selfRelease > 500;
// The game letting the captured mouse go of its own accord (a menu, the editor): never taken as the player's Esc.
let selfRelease = -1e9;
export function letGo(doc = globalThis.document, now = performance.now()) {
  if (!doc?.pointerLockElement || !doc.exitPointerLock) return false;
  relock = choicesUp();                          // let go for a talk's choices: taken back when they close (tryRelock)
  selfRelease = now; doc.exitPointerLock(); return true;
}
// The mouse let go over a conversation's choices is captured again by the first move of the mouse once they have
// closed, where the browser allows it (a page may take back a capture it let go itself); where it does not, the next
// click captures it, as always. Anything else that wants the pointer free (the pause, the notes) cancels it.
let relock = false;
export const relockDue = () => relock;
export function tryRelock(canvas) {
  if (!relock) return false;
  if (shouldRelease()) { if (!choicesUp()) relock = false; return false; }
  if (locked() || !G.is3d || !G.started || !canvas?.requestPointerLock) return false;
  relock = false;
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* refused: the next click captures it */ }
  return true;
}
// Should the game let a captured mouse go? Over the notes, a menu, the editor, the feed, the ending, yes; over the full
// map, no (src/ui/map.js keeps it, so M closes the map and play goes straight on).
// A conversation's choices too (Batch J): they are rows to click, so the pointer is shown over them.
export const choicesUp = () => !!(G.dialog && G.dialog.options && G.dialog.idx === G.dialog.pages.length - 1);
export const shouldRelease = () => !!(G.code || (G.help && G.menu?.screen !== 'map') || G.over || !G.started || G.watch || choicesUp());
// One Esc can reach the page twice (the key itself, and the capture it let go): the second within this many ms is the
// same press, and must not close the pause the first one opened.
export const ESC_SAME = 400;
// (Only the capture's release right after a key Esc is the same press. A key press after the release is a new one:
// with the mouse captured the browser keeps the Esc key itself, so a quick second Esc is the player closing the pause.
// Two key presses in a row are two presses.)
let escAt = -1e9, escFrom = '';
export function escOnce(from = 'key', now = performance.now()) {
  const same = from === 'lock' && escFrom === 'key' && now - escAt < ESC_SAME;
  escAt = now; escFrom = from;
  if (same) return false;
  pressed.add('Escape'); return true;
}

// Which device the player touched last: 'keys' (keyboard and mouse), 'pad' or 'touch'. Every on-screen hint follows it.
// style is the pad's lettering ('xbox', 'ps' or 'nintendo'); epoch counts the changes, so cached drawings know to repaint.
export const device = { kind: 'keys', style: 'xbox', epoch: 0 };
export function useDevice(kind, style = device.style) {
  if (device.kind === kind && device.style === style) return;
  device.kind = kind; device.style = style; device.epoch++;
}

// Everything that is not the keyboard or the mouse comes in as a source: the gamepad (src/pad.js) now, a touch layer next.
// A source holds key codes down exactly as a keyboard would, and carries a stick: move is where it points on screen
// (x right, y down, length 0 to 1). The camera is turned with turn(). Game code never asks which source it was.
const sources = [];
export function addSource(name) {
  const s = {
    name, held: new Set(), move: { x: 0, y: 0 },
    press(code) { if (!s.held.has(code)) pressed.add(code); s.held.add(code); },
    release(code) { s.held.delete(code); },
    tap(code) { pressed.add(code); },                       // pressed and let go within the frame
    set(code, on) { if (on) s.press(code); else s.release(code); },
    // Turn the camera by this many radians (right, down), as a hand on the mouse would.
    turn(yaw, pitch) { look.dx += yaw / LOOK_X; look.dy += pitch / LOOK_Y; look.t = performance.now(); },
    clear() { s.held.clear(); s.move.x = s.move.y = 0; },
  };
  sources.push(s);
  return s;
}
// Radians of camera per pixel of mouse (the 3D view uses the same two numbers).
export const LOOK_X = 0.0026, LOOK_Y = 0.0021;

// Whoever else holds something down on the player's behalf (fingers on the glass) is told when the window is lost.
const forgetters = [];
export const onForget = fn => { forgetters.push(fn); };

const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];

export function initInput(canvas, onFirst) {
  addEventListener('keydown', e => {
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (BLOCK.includes(e.code)) e.preventDefault();
    if (e.code === 'Escape') { if (!e.repeat) escOnce('key'); }
    else if (!e.repeat) { pressed.add(e.code); keyPressed.add(e.code); }
    keys.add(e.code); useDevice('keys');
    if (onFirst) onFirst();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  // Losing the window (Cmd-Tab, another tab) never delivers the key-ups: forget every held key, or Iris runs on alone.
  const forget = () => {
    keys.clear(); pressed.clear(); keyPressed.clear(); look.dx = look.dy = look.wheel = 0; hold.space = 0;
    if (G.player) G.player.roofTap = 0;
    for (const s of sources) s.clear();
    for (const fn of forgetters) fn();
    if (G.player) { G.player.vaultQ = null; G.player.holdT = 0; G.player.charging = false; }
  };
  addEventListener('blur', forget);
  document.addEventListener('visibilitychange', () => { if (document.hidden) forget(); });
  // Gaining or losing the captured pointer: drop whatever movement was in flight, so the camera does not jump.
  document.addEventListener('pointerlockchange', () => {
    look.dx = look.dy = 0; look.skip = 2;
    if (!locked()) { forget(); look.lost = performance.now(); look.hint = 8; if (lockEsc() || mapEsc()) escOnce('lock'); }   // Esc or a lost window: nothing stays held
  });
  // Chrome refuses a new capture for about a second after Esc. A click in that second is remembered and retried.
  document.addEventListener('pointerlockerror', () => { look.retry = look.refused = performance.now(); });
  look.tryAgain = () => {
    if (!look.retry || locked() || performance.now() - look.retry > 2500) return;
    if (performance.now() - (look.lost || 0) < 1300) return;
    look.retry = 0;
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* still too soon */ }
  };
  // Mouse-look listens on the whole page, not the canvas, so nothing is lost if the HUD sits over the pointer.
  addEventListener('mousemove', e => {
    if (locked()) {
      const x = e.movementX || 0, y = e.movementY || 0;
      // Chrome now and then reports a jump of hundreds of pixels in one event (worst on macOS, and on capture);
      // a real hand does not move that far in a few milliseconds, so those are thrown away.
      if (look.skip > 0) { look.skip--; return; }
      if (Math.abs(x) > 250 || Math.abs(y) > 250) return;
      const k = lookScale('mouse');                          // the player's own sensitivity, and which way is up
      look.dx += x * k; look.dy += y * k * lookFlip('mouse'); look.t = performance.now();
      if (Math.abs(x) + Math.abs(y) > 6) useDevice('keys');     // a real sweep of the mouse, not a nudged desk
      mouse.x = innerWidth / 2; mouse.y = innerHeight / 2;
    } else { if (e.target === canvas) { mouse.x = e.clientX; mouse.y = e.clientY; } tryRelock(canvas); }
  });
  canvas.addEventListener('wheel', e => {
    useDevice('keys');
    if (G.help) {
      const now = performance.now();
      if (now - (look.pageT ?? -Infinity) > 220) {
        G.notesPage = (G.notesPage || 0) + Math.sign(e.deltaY);
        look.pageT = now;
      }
    } else if (!G.code && !G.dialog) look.wheel += Math.sign(e.deltaY);
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('mousedown', e => {
    // A finger also sends a pretend mouse press a moment later: that is not the mouse, and must not capture the pointer.
    if (performance.now() - (look.touchT ?? -1e9) < 900) return;
    if (!locked()) { mouse.x = e.clientX; mouse.y = e.clientY; }
    useDevice('keys');
    // In 3D, a click in the game captures the mouse so it can turn the camera (Esc lets it go).
    let capture = false;
    // On Argus's street feed the mouse points at things instead: no capture.
    if (G.is3d && G.started && !G.code && !G.help && !G.over && !G.watch && !choicesUp() && !locked() && canvas.requestPointerLock) {
      capture = true;
      // Raw movement where the browser offers it (no OS acceleration: the same hand move always turns the same amount).
      const plain = () => { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* not allowed here */ } };
      try {
        const r = canvas.requestPointerLock({ unadjustedMovement: true });
        if (r && r.catch) r.catch(err => { if (err && err.name === 'NotSupportedError') plain(); else look.retry = look.refused = performance.now(); });
        else if (!r) { /* older browsers return nothing; the lock is still on its way */ }
      } catch (err) { plain(); }
    }
    if (onFirst) onFirst();
    // The click that captures the mouse is only that: it is not a punch. (A dialog still takes it as "next".)
    // Where the browser refuses capture (an embed, or just after Esc), the click stays a punch.
    if (capture && !G.dialog && !(performance.now() - (look.refused || -1e9) < 4000)) return;
    if (G.menu) return;                                      // a click on a menu row is that row, not a punch
    pressed.add('Mouse' + e.button); keys.add('Mouse' + e.button);
  });
  addEventListener('mouseup', e => keys.delete('Mouse' + e.button));
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

export const down = (...codes) => codes.some(c => keys.has(c) || sources.some(s => s.held.has(c)));
export const hit = (...codes) => codes.some(c => pressed.has(c));
export const anyPressed = () => pressed.size > 0;
export const endFrame = () => { pressed.clear(); keyPressed.clear(); hold.ticked = false; };

// Space is both the dodge and the run (owner, 2026-12-26). Pressed, she dodges at once: nothing waits to tell a tap
// from a hold, because a dodge left to the last moment must still be a dodge (src/player.js DODGE_BUFFER). Still held
// RUN_HOLD seconds later, she runs for as long as it stays down, so a held press reads as a burst into a run; let go
// and the run ends; pressed again while running, it is a fresh dodge. Every device's dodge holds Space (a pad's A,
// the Dodge button on glass), so this one rule serves them all. Shift is still a run of its own (a pad's trigger and
// the stick pushed past its ring on glass hold it too).
// holdTick(dt, mode) is called once a frame, in real seconds (src/main.js; src/player.js updatePlayer calls it itself
// when nothing has this frame, as a test does). Only a press seen in play counts up: a fresh press always starts the
// count again, and outside play ('off': a dialog, the notes, the console, playing Max) the count is let go, so a key
// let go and pressed again while the game was away is never taken for a run the moment play comes back. Through a
// hit-pause ('hold') a run held stays held, and nothing counts.
export const RUN_HOLD = .2;
export const hold = { space: 0, ticked: false };
export function holdTick(dt, mode = 'play') {
  if (hold.ticked) return;
  hold.ticked = true;
  if (!down('Space') || mode === 'off') hold.space = 0;
  else if (mode === 'hold') return;
  else if (hit('Space')) hold.space = Math.max(0, dt || 0);
  else if (hold.space > 0) hold.space += Math.max(0, dt || 0);
}
export const spaceRun = () => hold.space >= RUN_HOLD && down('Space');
// Is she being told to run, by any device?
export const runHeld = () => down('ShiftLeft', 'ShiftRight') || spaceRun();

// The sticks of every source, added up: where they point on screen, never longer than 1.
function stick() {
  let x = 0, y = 0;
  for (const s of sources) { x += s.move.x; y += s.move.y; }
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len, len: 1 } : { x, y, len };
}
// Is she being steered at all, and is it straight ahead (for the camera that swings in behind a run)?
export const steering = () => down('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown') || stick().len > 0;
export function steeringAhead() {
  if (down('KeyA', 'KeyD', 'KeyS', 'ArrowDown')) return false;
  if (down('KeyW', 'ArrowUp')) return true;
  const s = stick();
  return s.y < -0.7 * s.len && s.len > 0;
}

// The movement keys as a direction on the map. In 3D they are turned to match the camera:
// W is always "away from the camera", whichever way that is.
// amt is how hard she is being pushed, 0 to 1: always 1 from keys, and the stick's own travel from a stick
// (a light push is a walk). mx and my only give the direction; callers scale them to length themselves.
export function moveAxes() {
  let mx = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0);
  let my = (down('KeyS', 'ArrowDown') ? 1 : 0) - (down('KeyW', 'ArrowUp') ? 1 : 0);
  if (!G.is3d) mx += (down('ArrowRight') ? 1 : 0) - (down('ArrowLeft') ? 1 : 0);
  let amt = 1;
  if (!mx && !my) {
    const s = stick();
    if (!s.len) return { mx: 0, my: 0, amt: 0 };
    mx = s.x; my = s.y; amt = s.len;
  }
  if (!G.is3d) return { mx, my, amt };
  const yaw = G.moveYaw ?? G.camYaw, fx = Math.cos(yaw), fy = Math.sin(yaw);
  return { mx: -fy * mx - fx * my, my: fx * mx - fy * my, amt };
}

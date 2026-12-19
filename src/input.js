import { G } from './state.js';

export const keys = new Set();
export const pressed = new Set();
export const mouse = { x: 0, y: 0 };
// Mouse-look while the pointer is captured, and the scroll wheel; the 3D view reads and empties these.
export const look = { dx: 0, dy: 0, wheel: 0, t: -Infinity, skip: 0, hint: 10 };
export const locked = () => !!globalThis.document?.pointerLockElement;

const BLOCK = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];

export function initInput(canvas, onFirst) {
  addEventListener('keydown', e => {
    const tag = e.target && e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return;
    if (BLOCK.includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    if (onFirst) onFirst();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  // Losing the window (Cmd-Tab, another tab) never delivers the key-ups: forget every held key, or Wren runs on alone.
  const forget = () => {
    keys.clear(); pressed.clear(); look.dx = look.dy = look.wheel = 0;
    if (G.player) { G.player.vaultQ = null; G.player.holdT = 0; G.player.charging = false; }
  };
  addEventListener('blur', forget);
  document.addEventListener('visibilitychange', () => { if (document.hidden) forget(); });
  // Gaining or losing the captured pointer: drop whatever movement was in flight, so the camera does not jump.
  document.addEventListener('pointerlockchange', () => {
    look.dx = look.dy = 0; look.skip = 2;
    if (!locked()) { forget(); look.lost = performance.now(); look.hint = 8; }   // Esc or a lost window: nothing stays held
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
      look.dx += x; look.dy += y; look.t = performance.now();
      mouse.x = innerWidth / 2; mouse.y = innerHeight / 2;
    } else if (e.target === canvas) { mouse.x = e.clientX; mouse.y = e.clientY; }
  });
  canvas.addEventListener('wheel', e => {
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
    if (!locked()) { mouse.x = e.clientX; mouse.y = e.clientY; }
    // In 3D, a click in the game captures the mouse so it can turn the camera (Esc lets it go).
    let capture = false;
    if (G.is3d && G.started && !G.code && !G.help && !G.over && !locked() && canvas.requestPointerLock) {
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
    pressed.add('Mouse' + e.button); keys.add('Mouse' + e.button);
  });
  addEventListener('mouseup', e => keys.delete('Mouse' + e.button));
  canvas.addEventListener('contextmenu', e => e.preventDefault());
}

export const down = (...codes) => codes.some(c => keys.has(c));
export const hit = (...codes) => codes.some(c => pressed.has(c));
export const anyPressed = () => pressed.size > 0;
export const endFrame = () => pressed.clear();

// The movement keys as a direction on the map. In 3D they are turned to match the camera:
// W is always "away from the camera", whichever way that is.
export function moveAxes() {
  const mx = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0);
  const my = (down('KeyS', 'ArrowDown') ? 1 : 0) - (down('KeyW', 'ArrowUp') ? 1 : 0);
  if (!G.is3d) return { mx: mx + (down('ArrowRight') ? 1 : 0) - (down('ArrowLeft') ? 1 : 0), my };
  if (!mx && !my) return { mx: 0, my: 0 };
  const yaw = G.moveYaw ?? G.camYaw, fx = Math.cos(yaw), fy = Math.sin(yaw);
  return { mx: -fy * mx - fx * my, my: fx * mx - fy * my };
}

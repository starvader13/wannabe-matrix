// The part of the page that can actually be seen. On a phone that is not the window: the browser's bars come and
// go over it, the on-screen keyboard covers it, and a zoomed page shows only a piece. The game is sized, laid out
// and touched in this rectangle, so the stick and the bottom buttons are never under the browser's own furniture.
// Where the browser cannot say (older ones, tests), it is the window.
const vv = () => { const v = globalThis.visualViewport; return v && v.width > 0 && v.height > 0 ? v : null; };
// w, h: its size. x, y: where its corner is on the page, which a finger's clientX/clientY must have taken off.
// Plain numbers, read every frame by the picture and the touch layout; measure() is what refreshes them.
export const view = { w: 0, h: 0, x: 0, y: 0 };
export function measure() {
  const v = vv();
  view.w = v ? Math.round(v.width) : globalThis.innerWidth || 0; view.h = v ? Math.round(v.height) : globalThis.innerHeight || 0;
  view.x = v ? Math.round(v.offsetLeft) : 0; view.y = v ? Math.round(v.offsetTop) : 0;
  return view;
}
measure();
const heard = new Set();
let wired = false, lw = -1, lh = -1, lx = -1, ly = -1;
// Measure again; if the rectangle moved or changed size, the page's own boxes follow (ui.css sizes the canvases from
// these) and everyone who asked is told. Asked by the events below, and once a frame by src/touch.js, because phones
// do not always send an event when a bar slides away.
export function watchView() {
  // While something is being typed the keyboard is up, and the rectangle is only what it left. The game behind the
  // typing stays the size it was (resizing the 3D picture for a keyboard is a hitch for nothing); src/console.js
  // fits its own page around the keyboard.
  const el = globalThis.document?.activeElement;
  if (lw >= 0 && el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return false;
  measure();
  if (view.w === lw && view.h === lh && view.x === lx && view.y === ly) return false;
  lw = view.w; lh = view.h; lx = view.x; ly = view.y;
  const st = globalThis.document?.documentElement?.style;
  if (st && st.setProperty) { st.setProperty('--view-w', lw + 'px'); st.setProperty('--view-h', lh + 'px'); st.setProperty('--view-x', lx + 'px'); st.setProperty('--view-y', ly + 'px'); }
  for (const f of heard) f();
  return true;
}
const changed = () => { watchView(); };
// f() is called whenever the visible rectangle changes: the window resized, a bar slid away, the phone turned.
export function onView(f) {
  heard.add(f);
  if (!wired && typeof addEventListener === 'function') {
    wired = true;
    addEventListener('resize', changed); addEventListener('orientationchange', changed); addEventListener('pageshow', changed);
    globalThis.document?.addEventListener?.('focusout', () => setTimeout(changed, 80));       // the keyboard went away
    const v = globalThis.visualViewport;
    if (v && v.addEventListener) { v.addEventListener('resize', changed); v.addEventListener('scroll', changed); }
    watchView();
  }
  return () => heard.delete(f);
}
// For tests: forget what was last applied.
export const _resetView = () => { lw = lh = lx = ly = -1; heard.clear(); measure(); };

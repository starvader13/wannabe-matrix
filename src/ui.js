import { G } from './state.js';
import { hit } from './input.js';
import { sfx } from './audio.js';
import { flow } from './persuade.js';
import { advance, instruments, sectors } from './ui/instruments.js';
import { field, map } from './ui/field.js';
import { title, dialog, ending, padLost } from './ui/screens.js';
import { reference } from './ui/reference.js';
import { messages, controls, announce, subtitleShade } from './ui/notices.js';
import { initPaint, rect } from './ui/paint.js';

/* ---------- dialogue ---------- */

export function say(speaker, pages, onEnd, sub = '') {
  G.dialog = { speaker, sub, pages, idx: 0, options: null, onEnd };
}

export function updateDialog() {
  const d = G.dialog;
  if (!d) return;
  if (d.options && d.idx === d.pages.length - 1) {
    for (let i = 0; i < Math.min(9, d.options.length); i++) {
      if (hit('Digit' + (i + 1), 'Numpad' + (i + 1)) && !d.options[i].disabled) { sfx('ui'); d.options[i].fn(); return; }
    }
    if (hit('Escape')) { G.dialog = null; return; }
    // A pad has no number keys: it moves a marker over the choices that can be taken, and confirms.
    // A choice has to have been on screen for a moment first, so hurrying through the pages never picks one.
    const n = Math.min(9, d.options.length), free = i => !d.options[i].disabled, now = performance.now();
    if (d.shown == null) d.shown = now;
    if (d.sel == null || d.sel >= n || !free(d.sel)) { d.sel = 0; while (d.sel < n - 1 && !free(d.sel)) d.sel++; }
    const dir = hit('NavDown') ? 1 : hit('NavUp') ? -1 : 0;
    for (let k = 1; dir && k < n; k++) {
      const j = (d.sel + dir * k + n * 9) % n;
      if (free(j)) { d.sel = j; sfx('ui'); break; }
    }
    if (!dir && hit('NavOk') && free(d.sel) && now - d.shown > 350) { sfx('ui'); d.options[d.sel].fn(); }
    return;
  }
  if (hit('KeyE', 'Enter', 'Space', 'Mouse0', 'NavOk')) {
    sfx('ui');
    if (d.idx < d.pages.length - 1) d.idx++;
    else { G.dialog = null; if (d.onEnd) d.onEnd(); }
  } else if (hit('Escape') && !d.onEnd) G.dialog = null;
}

const NONE = { step: 0, who: null, left: 0 };
let step = NONE, lastObjective, lastStand, nextCheck = 0;
function currentStep() {
  if (G.realm === 'real' || G.stage !== 4) return NONE;      // the rescue steps belong to stage 4 only
  if (lastObjective !== G.objective || lastStand !== G.stand || G.t >= nextCheck) {
    lastObjective = G.objective; lastStand = G.stand; nextCheck = G.t + .2;
    try { step = flow() || NONE; }
    catch { step = NONE; }
  }
  return step;
}

let motion, makeCanvas;
export function drawHUD(ctx, w, h, mini) {
  if (G.code) return;
  if (!motion) {
    motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || { matches: false };
    if (typeof OffscreenCanvas === 'function') makeCanvas = (w, h) => new OffscreenCanvas(w, h);
    else if (typeof document !== 'undefined') {
      makeCanvas = (w, h) => {
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        return canvas;
      };
    }
    initPaint(makeCanvas);
  }
  const now = performance.now() / 1000, still = G.calm || motion.matches;
  // The street has a compact layout. Dialogues and the ending have
  // their own minimum canvas so all numbered choices stay reachable.
  const unit = Math.min(w / (G.over ? 1024 : G.dialog ? 780 : 640),
    h / (G.over ? 600 : G.dialog ? 456 : 380), Math.max(1, Math.min(w/1280,h/720)));
  const scale = G.dpr * unit;
  w /= unit; h /= unit;
  ctx.save();
  try {
    ctx.scale(unit, unit);
    ctx.textBaseline = 'middle'; ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
    if (!G.started) return title(ctx, w, h, now, still, scale, makeCanvas);
    if (G.over) return ending(ctx, w, h);
    if (G.help) return reference(ctx, w, h, scale, makeCanvas, currentStep().step);

    const d = advance(now, still), fl = currentStep();
    d.compact = w < 1100 || h < 605;
    if (!d.real && G.act >= 2) rect(ctx, 0, 0, w, h, G.act >= 3 ? '#543a8c21' : '#ffc44617');
    if (G.dialog) return dialog(ctx, w, h, d.real);      // someone is talking: nothing else on screen
    sectors(ctx, w, h);
    field(ctx, w, h, unit, d, fl);
    subtitleShade(ctx, w, h);
    const floor = map(ctx, w, h, mini, d, scale, makeCanvas);
    const top = instruments(ctx, w, h, fl, floor);
    const footer = controls(ctx, w, h, d);
    messages(ctx, w, h, d, unit, footer);
    announce(ctx, w, h, top, d);
  } finally {
    if (G.padLost && G.started && !G.over) padLost(ctx, w, h);
    ctx.restore();
  }
}

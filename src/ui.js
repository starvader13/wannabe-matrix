import { lessonCard } from './ui/lesson.js';
import { layers, lineLayers, swapOverlay } from './ui/layers.js';
import { fxShown } from './switching.js';
import { G } from './state.js';
import { PW, PH } from './world.js';
import { hit, device } from './input.js';
import { sfx } from './audio.js';
import { flow } from './persuade.js';
import { advance, instruments, sectors } from './ui/instruments.js';
import { field, map } from './ui/field.js';
import { drawMapPanel } from './ui/map.js';
import { title, dialog, ending, padLost } from './ui/screens.js';
import { reference } from './ui/reference.js';
import { messages, controls, announce, subtitleShade, takeTurns, filingVeil, filingCue, cinema } from './ui/notices.js';
import { markRead, skipRead } from './readpages.js';
import { initPaint, rect, safe, label, BONE, RED, textUnit } from './ui/paint.js';
import { getSetting } from './settings.js';
import { saveStatus } from './checkpoint.js';
import { turnBoxes } from './ui/boxes.js';
import { clearZones } from './ui/zones.js';
import { pad as thumbs, captionAt } from './touch.js';
import { drawTouch } from './ui/touchpad.js';
import { campCorner } from './ui/camp.js';
import { drawMenu } from './ui/menu.js';
import { drawWatch } from './ui/feed.js';
import { noticeCard } from './ui/civic.js';

/* ---------- dialogue ---------- */

export function say(speaker, pages, onEnd, sub = '') {
  G.dialog = { speaker, sub, pages, idx: 0, options: null, onEnd };
}

// A scene: one page each, from several speakers ([speaker, line, note beside the name]). locked: it can only be read
// through, never closed (no Escape, no pad B, no Leave under a finger). options: shown on its last page.
// onPage(d): called as each page comes up, after the speaker has changed.
// beats: { page index: a small action } for a long speech told in beats (Batch J, A14: Ruth's in the Hall). Turning onto
// such a page, the box steps away for BEAT s while the action is shown, then the page comes by itself; a key brings it
// at once (that key turns no page, so nothing goes unread). Every page and word is kept.
export const BEAT = 1.6;
export function scene(lines, onEnd, { locked = false, options = null, onPage = null, beats = null } = {}) {
  const turn = d => { const l = lines[d.idx]; d.speaker = l[0]; d.sub = l[2] || ''; if (onPage) onPage(d); };
  G.dialog = { speaker: '', sub: '', pages: lines.map(l => l[1]), idx: 0, options, onEnd, locked, onPage: turn, beats };
  turn(G.dialog);
}

export function updateDialog() {
  const d = G.dialog;
  if (!d) return;
  if (d.pause) {                                   // between two beats (scene beats): the next page waits a moment
    if (G.t >= d.pause.until) d.pause = null;
    else if (hit('KeyE', 'Enter', 'Space', 'Mouse0', 'NavOk', 'KeyZ')) { sfx('ui'); d.pause = null; }
    return;
  }
  if (d.options && d.idx === d.pages.length - 1) {
    for (let i = 0; i < Math.min(9, d.options.length); i++) {
      if (hit('Digit' + (i + 1), 'Numpad' + (i + 1)) && !d.options[i].disabled) { sfx('ui'); d.options[i].fn(); return; }
    }
    if (hit('Escape') && !d.locked) { G.dialog = null; return; }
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
    const meant = d.fresh != null && d.fresh === d.sel; d.fresh = null;
    if (!dir && hit('NavOk') && free(d.sel) && (now - d.shown > 350 || meant)) { sfx('ui'); d.options[d.sel].fn(); }
    return;
  }
  if (hit('KeyE', 'Enter', 'Space', 'Mouse0', 'NavOk')) {
    sfx('ui');
    markRead(d);
    if (d.idx < d.pages.length - 1) { d.idx++; if (d.onPage) d.onPage(d); if (d.beats?.[d.idx]) d.pause = { until: G.t + BEAT, text: d.beats[d.idx] }; }
    else { G.dialog = null; if (d.onEnd) d.onEnd(); }
  } else if (hit('KeyZ') && skipRead(d)) {
    // A page read before (a reload, a second play): Z, a pad's X or the SKIP chip on glass goes past it and every page
    // after it read before too, to the first new one, the choices, or the end (src/readpages.js; Batch I). Each page
    // skipped still happens: its onPage runs (the tin on the Hall's page is still eaten). Esc keeps its old meaning.
    sfx('ui');
  } else if (hit('Escape') && !d.onEnd && !d.locked) G.dialog = null;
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

// A checkpoint was just written: a small word in the top corner, held a moment, then gone.
function savedMark(c, w, d) {
  const x0 = !d.touch ? w - 30 : d.lefty ? d.corner + 94 : w - d.corner - 2, y0 = d.touch ? 18 + 92 * PH / PW + 24 : 12;
  // The last write failed (src/checkpoint.js): one quiet line in the same corner until a write lands.
  if (saveStatus()) { c.save(); c.globalAlpha = 0.75; label(c, saveStatus(), x0, y0, BONE, 'right', 260, 10); c.restore(); return; }
  const age = G.t - (G.savedAt ?? -99);
  if (!(age >= 0 && age < 2.4)) return;
  c.save(); c.globalAlpha = age < 1.6 ? Math.min(1, age * 5) : (2.4 - age) / 0.8;
  // On glass the little map sits in the top corner (src/ui/field.js): the word goes under it. Otherwise, the corner itself.
  const x = !d.touch ? w - 30 : d.lefty ? d.corner + 94 : w - d.corner - 2, y = d.touch ? 18 + 92 * PH / PW + 24 : 12;
  label(c, 'SAVED', x, y, BONE, 'right', 120, 10);
  rect(c, x - 52, y - 4, 3, 9, RED);
  c.restore();
}

let motion, makeCanvas;
export function drawHUD(ctx, w, h, mini) {
  clearZones();                                  // whatever could be touched last frame is drawn again, or is gone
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
  // On a phone a short conversation is set larger: its choices are for a thumb, and there is room.
  const touch = device.kind === 'touch', few = touch && G.dialog && !(G.dialog.options?.length > 4);
  const unit = Math.min(w / (G.over ? 1024 : G.dialog ? few ? 690 : 780 : 640),
    h / (G.over ? 600 : G.dialog ? few ? 390 : 456 : 380), Math.max(1, Math.min(w/1280,h/720)));
  const scale = G.dpr * unit;
  textUnit(unit, getSetting('textSize'));        // the text floor (12 CSS px) and the player's Text size (src/ui/paint.js fit)
  turnBoxes();                                   // last frame's claimed boxes become this frame's to keep clear of (src/ui/boxes.js)
  w /= unit; h /= unit;
  // A notch or a home bar: everything is drawn inside them. Full-screen sheets reach back out (see safe in paint.js).
  const sl = safe.l = thumbs.safe.l / unit, sr = safe.r = thumbs.safe.r / unit, sb = safe.b = thumbs.safe.b / unit, st = safe.t = thumbs.safe.t / unit;
  ctx.save();
  try {
    ctx.scale(unit, unit);
    ctx.textBaseline = 'middle'; ctx.lineCap = 'butt'; ctx.globalAlpha = 1;
    if (!G.started) return title(ctx, w, h, now, still, scale, makeCanvas);
    ctx.translate(sl, st); w -= sl + sr; h -= sb + st;
    if (G.over) return ending(ctx, w, h);
    if (G.help) return G.menu?.screen === 'map' ? drawMapPanel(ctx, w, h, scale, makeCanvas) : G.menu ? drawMenu(ctx, w, h) : reference(ctx, w, h, scale, makeCanvas, currentStep().step);

    const d = advance(now, still), fl = currentStep();
    d.touch = touch; d.lefty = touch && thumbs.lefty; d.corner = thumbs.corner / unit;
    d.compact = touch || w < 1100 || h < 605;
    // Where MAX sits up in the top band beside the mini-map (src/touch.js maxSpot), in HUD units: the map takes the width
    // it was given there, and the objective keeps clear of the button. And whether a fight is on, for the button names.
    const mx = touch ? thumbs.buttons.find(b => b.id === 'max') : null;
    d.mapW = touch && thumbs.mapW ? thumbs.mapW / unit : 0;
    // (Its reason, when it is dimmed — SEEN, DOWN 12s — is a plate under it: counted too.)
    const mc = mx && mx.label ? captionAt(mx) : null, mx0 = mx ? Math.min(mx.x - mx.r, mc ? mc.x : Infinity) : 0, mx1 = mx ? Math.max(mx.x + mx.r, mc ? mc.x + mc.w : -Infinity) : 0;
    d.maxBox = mx ? [(mx0 - thumbs.safe.l) / unit, (mx1 - thumbs.safe.l) / unit] : null;
    d.stickTop = touch ? (thumbs.stick.restY - thumbs.stick.r - thumbs.safe.t) / unit : 0;
    // Argus's unfolded calls and his offer cover part of the foot of the screen: what is left of it, for the subtitles.
    d.clear = null; d.lift = 0;
    if (touch) {
      const low = thumbs.buttons.filter(b => b.pill && b.y + b.h / 2 > thumbs.h - thumbs.safe.b - 132);
      if (low.length) {
        const edge = thumbs.lefty ? Math.max(...low.map(b => b.x + b.w / 2)) + 14 : Math.min(...low.map(b => b.x - b.w / 2)) - 14;
        d.clear = thumbs.lefty ? [(edge - thumbs.safe.l) / unit, w] : [0, (edge - thumbs.safe.l) / unit];
        // Too narrow to read in (the column sits in the middle of a small phone): the lines go up over it instead.
        if (d.clear[1] - d.clear[0] < 300) { d.clear = null; d.lift = (thumbs.h - thumbs.safe.b - Math.min(...low.map(b => b.y - b.h / 2)) + 6) / unit; }
      }
    }
    takeTurns(d);
    thumbs.fight = touch && !!d.combat;
    if (!d.real && G.act >= 2) rect(ctx, -sl, -st, w + sl + sr, h + sb + st, G.act >= 3 ? '#543a8c21' : '#ffc44617');
    if (G.dialog) return dialog(ctx, w, h, d.real);      // someone is talking: nothing else on screen
    if (G.watch) { drawWatch(ctx, w, h, d); lessonCard(ctx, w, h, d.touch ? 92 : 46, d); lineLayers(ctx, w, h, d); return; }    // Max's street feed has its own screen (src/ui/feed.js); his chair's lesson rides on it
    sectors(ctx, w, h);
    field(ctx, w, h, unit, d, fl);
    subtitleShade(ctx, w, h);
    const floor = map(ctx, w, h, mini, d, scale, makeCanvas);
    if (d.real && !d.touch && !d.compact) campCorner(ctx, w, h, scale, makeCanvas, d.fg);      // the Hall's corner: DAY N and the camp's leaning
    const top = lessonCard(ctx, w, h, instruments(ctx, w, h, fl, floor), d);      // the lesson's chalk card under the objective (src/ui/lesson.js)
    G.hudTop = top;                                       // labels in the world keep below it next frame (src/ui/field.js tag)
    noticeCard(ctx, w, h, d);                             // standing at one of Control's notices: it comes up to read
    const footer = controls(ctx, w, h, d);
    filingVeil(ctx, w, h);                                // held in the Warden's hand: the HUD sinks into the gold
    messages(ctx, w, h, d, unit, footer, top);
    filingCue(ctx, w, h, d);
    announce(ctx, w, h, top, d);
    cinema(ctx, w, h, d);                                 // the story's key lines, large and centred
    layers(ctx, w, h, d, unit);                           // which layer you are in, and the way between (src/ui/layers.js)
    savedMark(ctx, w, d);
  } finally {
    if (G.padLost && G.started && !G.over) padLost(ctx, w, h);
    if (fxShown()) swapOverlay(ctx, w, h);      // the switch's wipe or dip, over the play (never over a pause, src/switching.js)
    ctx.restore();
    // The thumbs' own layer, in screen pixels, over everything but a menu.
    if (G.started && !G.over && !G.help && !G.dialog) drawTouch(ctx);
  }
}

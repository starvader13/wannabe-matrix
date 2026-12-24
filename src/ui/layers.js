// Where the player is, always in sight (src/switching.js has the rules):
//   the chip      MAX · ON THE LINE (green) or MAX · IN THE HALL (blue), in the corner where IRIS HALE is otherwise
//   the strip     IRIS · LINE · HALL, the one you are in lit; it shows for a moment after every switch
//   the Iris card on the LINE and in the HALL: her health, hiding or searched for, how close the nearest Watcher is,
//                 and a red edge just before Max has to pull her back
//   the wipes     a green sweep into the LINE, a dip between the LINE and the HALL, a warm sweep back to Iris
//                 (none of them with the Calm camera or reduced motion)
// plus the first-time "Tab  Max" cue, the pad's View ring (held: Control plays her), and in the Hall a mark over
// the console when Max is away from it. All in the HUD's own units.
import { G } from '../state.js';
import { device } from '../input.js';
import { hall } from '../hall.js';
import { viewHeld } from '../pad.js';
import { SW, layer, hallOpen, irisState, still, canSit } from '../switching.js';
import { BONE, RED, ICE, DARK, BLUE, MONO, TAU, limit, rect, text, label, safe } from './paint.js';
import { Nm, Up } from '../names.js';
import { slots, slotTop } from './notices.js';

export const GREEN = '#7dffb0';
const LAYERS = [['street', 'IRIS'], ['line', 'LINE'], ['hall', 'HALL']];
const colourOf = id => (id === 'line' ? GREEN : id === 'hall' ? BLUE : BONE);

/* ---------- the chip and the strip ---------- */

export function chip(c, x, y, which) {
  const word = which === 'line' ? `${Up.max}  ·  ON THE LINE` : `${Up.max}  ·  IN THE HALL`, col = colourOf(which);
  c.font = '700 11px ' + MONO;
  const w = Math.min(220, c.measureText(word).width + 30);
  rect(c, x, y - 10, w, 20, col);
  label(c, word, x + 9, y + 0.5, DARK, 'left', w - 14, 11);
  return w;
}
// IRIS · LINE · HALL, the current one lit and underlined. The HALL is dim until Max can stand up in it.
export function strip(c, x, y, cur, align = 'left') {
  const gap = 24, words = LAYERS.map(([id, w]) => w);
  c.font = '700 11px ' + MONO;
  const ws = words.map(w => c.measureText(w).width + 3), total = ws.reduce((a, b) => a + b, 0) + gap * 2;
  let tx = align === 'center' ? x - total / 2 : x;
  LAYERS.forEach(([id, w], i) => {
    const on = id === cur, col = colourOf(id);
    c.globalAlpha = on ? 1 : id === 'hall' && !hallOpen() ? 0.25 : 0.5;
    label(c, w, tx, y, on ? col : BONE, 'left', ws[i] + 4, 11);
    if (on) rect(c, tx, y + 8, ws[i] - 3, 2, col);
    c.globalAlpha = 0.4;
    if (i < 2) rect(c, tx + ws[i] + gap / 2 - 5, y, 7, 1, BONE);
    tx += ws[i] + gap;
  });
  c.globalAlpha = 1;
  return total;
}

/* ---------- the Iris card ---------- */

const STATE = { hiding: 'HIDING', searched: 'BEING SEARCHED FOR', seen: 'IN SIGHT' };
export function irisCard(c, x, y, w, d) {
  const s = irisState(), warn = s.warn, pulse = warn && !(d && d.still) ? 0.5 + 0.5 * Math.sin(G.t * 18) : warn ? 1 : 0;
  const h = 62;
  rect(c, x, y, w, h, 'rgba(8,14,20,0.78)');
  if (warn) { c.globalAlpha = 0.35 + 0.65 * pulse; rect(c, x, y, w, 2, RED); rect(c, x, y + h - 2, w, 2, RED); rect(c, x, y, 2, h, RED); rect(c, x + w - 2, y, 2, h, RED); c.globalAlpha = 1; }
  label(c, `IRIS  ·  ${STATE[s.state]}` + (s.hunted > 1 ? ` (${s.hunted})` : ''), x + 10, y + 13, s.state === 'hiding' ? BONE : RED, 'left', w - 60, 10);
  text(c, String(Math.max(0, Math.ceil(s.hp))), x + w - 10, y + 13, 13, BONE, 700, 'right', 40, MONO);
  rect(c, x + 10, y + 25, w - 20, 4, 'rgba(255,245,220,0.15)');
  rect(c, x + 10, y + 25, (w - 20) * limit(s.hp / s.maxHp), 4, RED);
  // How close the nearest one is: the bar fills as they come (full at arm's length).
  const k = Number.isFinite(s.near) ? limit(1 - (s.near - 110) / 600) : 0;
  text(c, !Number.isFinite(s.near) ? `No ${Nm.watcher} after her` : warn ? `A ${Nm.watcher} is closing in` : `Nearest ${Nm.watcher}`, x + 10, y + 43, 11, warn ? RED : BONE, 600, 'left', w - 80);
  if (Number.isFinite(s.near)) { rect(c, x + w - 70, y + 40, 60, 5, 'rgba(255,245,220,0.15)'); rect(c, x + w - 70, y + 40, 60 * k, 5, k > 0.6 ? RED : '#ffc446'); }
  return h;
}

/* ---------- Max in the Hall: his own panel instead of hers ---------- */

// x, y: the top-left corner of the vitals. Returns how far down it went.
export function maxPanel(c, x, y, d, compact = false) {
  const fg = ICE, m = hall.me, cs = hall.console, far = Math.hypot(m.x - cs.x, m.y - cs.y);
  chip(c, x, y, 'hall');
  strip(c, x, y + 24, 'hall');
  y += 48;
  const seen = limit(hall.seen);
  label(c, seen > 0 ? 'DRONE  /  HE HAS BEEN SEEN' : 'DRONE  /  UNSEEN', x, y, seen > 0 ? RED : fg, 'left', compact ? 200 : 220, 11);
  rect(c, x, y + 10, compact ? 180 : 226, 4, 'rgba(255,245,220,0.15)');
  rect(c, x, y + 10, (compact ? 180 : 226) * seen, 4, RED);
  y += 26;
  const doing = G.op.carrying ? 'Carrying a tin for Iris' : canSit() ? (d.touch ? '' : '{watch}  ') + 'Sit down at the ' + Nm.console : far > SW.seatR ? `Walk back towards the ${Nm.console}` : '';
  if (doing) { text(c, doing, x, y, 12, fg, 600, 'left', compact ? 200 : 236); y += 20; }
  irisCard(c, x, y + 2, compact ? 200 : 228, d); y += 66;
  return y;
}

/* ---------- the transitions ---------- */

export function swapOverlay(c, w, h) {
  const f = G.swapFx;
  if (!f || still()) return;
  const k = limit(f.t / f.dur), X = -40, W = w + 80;
  if (f.kind === 'dip') { rect(c, X, -40, W, h + 80, `rgba(0,0,0,${(1 - k).toFixed(3)})`); return; }
  // A sweep: the cover goes, top down into the LINE (green), bottom up back to Iris (warm).
  const into = f.kind === 'wipe', edge = into ? h * k : h * (1 - k);
  const top = into ? edge : -40, bottom = into ? h + 40 : edge;
  rect(c, X, top, W, bottom - top, into ? 'rgba(4,18,10,0.94)' : 'rgba(18,10,6,0.94)');
  c.fillStyle = into ? 'rgba(125,255,176,0.12)' : 'rgba(255,245,220,0.08)';
  for (let y = Math.max(0, top); y < Math.min(h, bottom); y += 4) c.fillRect(X, y, W, 1);
  rect(c, X, edge - 2, W, 4, into ? GREEN : RED);
  rect(c, X, edge - 12, W, 20, into ? 'rgba(125,255,176,0.18)' : 'rgba(255,80,52,0.16)');
}

/* ---------- the rest of the layer's furniture ---------- */

// After a switch: the strip, large, for a moment, in the middle of the lower screen.
function flash(c, w, h) {
  const age = G.t - (G.swapFlash ?? -99);
  if (age < 0 || age > SW.flash) return;
  c.globalAlpha = age > SW.flash - 0.4 ? (SW.flash - age) / 0.4 : 1;
  const y = h * 0.7;
  rect(c, w / 2 - 120, y - 15, 240, 30, 'rgba(8,14,20,0.72)');
  strip(c, w / 2, y, layer() === 'body' ? 'street' : layer(), 'center');
  c.globalAlpha = 1;
}
// Max asking to be played the first time: the key, lit, until it has been pressed once.
// It asks for a while (CUE_LIFE seconds), then stops asking: the key is in the field notes, and Max's button stays lit.
export const CUE_LIFE = 20;
function cue(c, w, h, d) {
  if (!G.switchPrompt || G.tips?.switched || G.control !== 'wren' || G.realm !== 'sim' || d.touch || G.dialog) return;
  if (G.mastery?.run) return;                                   // (not in a replay or a Trial: practice, not the street)
  if (G.t < (G.switchPromptAt ?? G.t) || G.t - (G.switchPromptAt ?? G.t) > CUE_LIFE) return;     // (after Max's own line)
  // Its own slot: above every line at the foot of the screen (src/ui/notices.js slots), never on one.
  const y = Math.min(h - 118, slotTop(h) - 16 - 8), a = d.still ? 1 : 0.65 + 0.35 * Math.sin(G.t * 5);
  slots.push({ who: 'cue', y0: y - 16, y1: y + 16 });
  c.globalAlpha = a;
  rect(c, w / 2 - 130, y - 16, 260, 32, 'rgba(8,14,20,0.8)');
  rect(c, w / 2 - 130, y - 16, 3, 32, GREEN);
  text(c, `{tick}   ${Nm.max}: see your street from up there`, w / 2, y, 14, GREEN, 600, 'center', 240);
  c.globalAlpha = 1;
}
// The pad's View held on the street: a ring filling towards letting Control play.
function ring(c, w, h) {
  if (device.kind !== 'pad' || G.control !== 'wren') return;
  const k = viewHeld();
  if (k < 0.2) return;
  const x = w / 2, y = h - 150;
  c.lineWidth = 4; c.strokeStyle = 'rgba(255,245,220,0.25)'; c.beginPath(); c.arc(x, y, 20, 0, TAU); c.stroke();
  c.strokeStyle = RED; c.beginPath(); c.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
  label(c, `KEEP HOLDING: LET ${Up.control} PLAY`, x, y + 36, BONE, 'center', 300, 11);
}
// Max on his feet, away from the console: a mark over it, or at the edge of the screen pointing to it.
function consoleMark(c, w, h, unit, d) {
  const m = hall.me, cs = hall.console;
  if (!G.toScreen || Math.hypot(m.x - cs.x, m.y - cs.y) < 150) return;
  const q = G.toScreen(cs.x, cs.y, 1.6);
  let x = q.x / unit - safe.l, y = q.y / unit - safe.t;
  // Kept inside a frame clear of the corner panels; off it, the mark sits on the frame's edge pointing the way.
  // (On a phone: right of the vitals, left of the buttons, above the thumbs.)
  const L = d.touch ? 300 : 70, R = d.touch ? w - 210 : w - 70, T = d.touch ? 70 : 110, B = d.touch ? h - 170 : h - 110, cx = (L + R) / 2, cy = (T + B) / 2;
  if (q.behind) { x = 2 * cx - x; y = 2 * cy - y; }
  const off = q.behind || x < L || x > R || y < T || y > B;
  if (off) {
    const dx = x - cx, dy = y - cy, k = Math.min(Math.abs((dx > 0 ? R - cx : cx - L) / (dx || 1e-6)), Math.abs((dy > 0 ? B - cy : cy - T) / (dy || 1e-6)));
    x = cx + dx * k; y = cy + dy * k;
  }
  const arrow = !off ? '' : Math.abs(x - cx) * (h / w) > Math.abs(y - cy) ? (x > cx ? ' ▸' : '◂ ') : (y > cy ? ' ▾' : ' ▴');
  const word = (arrow === '◂ ' ? arrow : '') + Up.console + (arrow !== '◂ ' ? arrow : '');
  rect(c, x - 48, y - 12, 96, 22, 'rgba(8,14,20,0.75)');
  label(c, word, x, y, BLUE, 'center', 92, 10);
  if (!off) rect(c, x - 1, y + 10, 2, 12, BLUE);
}

// Drawn over the street or the Hall (not the feed), after the instruments.
export function layers(c, w, h, d, unit) {
  if (layer() === 'hall') consoleMark(c, w, h, unit, d);
  cue(c, w, h, d);
  ring(c, w, h);
  flash(c, w, h);
}
// Drawn over the street feed's own HUD: the Iris card and the strip.
export function lineLayers(c, w, h, d) {
  const x = d.touch ? 40 : 24, y = d.touch ? 112 : h - 52 - 80;
  irisCard(c, x, y, d.touch ? 190 : 230, d);
  if (!d.touch) strip(c, 40, 48, 'line');
  flash(c, w, h);
}

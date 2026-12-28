// The touch controls, drawn: the stick, the buttons under the acting thumb, Argus's calls. Everything here is in
// screen pixels (not instrument units), because a thumb does not shrink with the window.
// src/touch.js decides what there is and where; this only paints it.
import { G } from '../state.js';
import { getSetting } from '../settings.js';
import { pad, nameAt, captionAt } from '../touch.js';
import { BONE, RED, BLUE, DARK, TAU, limit, text, label, rect, screenText } from './paint.js';
import { drawIcon, rr } from './glyphs.js';

const GLASS = 'rgba(8,14,20,0.46)', EDGE = 'rgba(10,12,12,0.55)';

// Strokes round a button, like the dial: f of them lit. The strike charges on it, the Focus button shows what is left.
function ticks(c, x, y, r, f, color, n = 24) {
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n - TAU / 4, lit = i < f * n - .01, len = lit ? (i % 6 ? 4.5 : 7) : 2, dx = Math.cos(a), dy = Math.sin(a);
    c.moveTo(x + dx * (r + 3), y + dy * (r + 3)); c.lineTo(x + dx * (r + 3 + len), y + dy * (r + 3 + len));
  }
  c.lineWidth = 3.6; c.strokeStyle = EDGE; c.stroke();
  c.lineWidth = 1.8; c.strokeStyle = color; c.stroke();
}

function disc(c, b, k) {
  const r = b.r * (b.down ? .93 : 1), lit = b.lit || b.down;
  c.globalAlpha = k * (b.dim ? .42 : 1);
  c.beginPath(); c.arc(b.x, b.y, r, 0, TAU);
  c.fillStyle = b.down ? BONE : b.lit ? BLUE : GLASS; c.fill();
  c.lineWidth = b.big ? 2.2 : 1.6; c.strokeStyle = b.lit ? BLUE : BONE; c.stroke();
  if (b.icon) drawIcon(c, b.icon, b.x, b.y, r * (b.big ? .82 : .86), lit ? DARK : BONE, 0, lit ? (b.down ? BONE : BLUE) : '#1a2026');
  // Still coming back: a wedge of shade that shrinks, and the seconds.
  if (b.wait > 0) {
    c.beginPath(); c.moveTo(b.x, b.y); c.arc(b.x, b.y, r, -TAU / 4, -TAU / 4 + TAU * limit(b.wait)); c.closePath();
    c.fillStyle = 'rgba(8,14,20,0.78)'; c.fill();
    text(c, Math.ceil(b.secs), b.x, b.y + 1, Math.max(14, r * .62), BONE, 700, 'center');
  }
  if (b.charge > 0) ticks(c, b.x, b.y, r, b.charge, b.charge >= 1 ? RED : BONE);
  else if (b.level != null) ticks(c, b.x, b.y, r, b.level, BLUE);
  if (b.count != null) {
    // What is left in the pistol, on the button's shoulder.
    const s = Math.max(13, r * .56), bx = b.x + r * .72, by = b.y - r * .72;
    c.beginPath(); c.arc(bx, by, s * .78, 0, TAU); c.fillStyle = b.count > 0 ? BONE : RED; c.fill();
    text(c, b.count, bx, by + .5, s, DARK, 700, 'center');
  }
}

// The button's name on a small dark plate under it, legible over any street.
function nameplate(c, b, k) {
  const a = Math.max(b.show || 0, b.fresh > 0 ? 1 : 0);
  if (!b.name || a <= .01) return;
  const n = nameAt(b), hot = b.fresh > 0;
  c.globalAlpha = Math.min(1, k + .2) * a * (b.dim ? .6 : 1);
  c.beginPath(); rr(c, n.x, n.y, n.w, n.h, 3); c.fillStyle = hot ? BONE : 'rgba(8,14,20,0.72)'; c.fill();
  label(c, b.name, b.x + .5, n.y + n.h / 2 + .5, hot ? DARK : BONE, 'center', n.w - 4, n.size);
}
// A button the player has just been given: a ring that opens out from it, twice a second and a half.
function herald(c, b, k) {
  if (!(b.fresh > 0)) return;
  const t = ((1 - b.fresh) * 3) % 1;
  c.globalAlpha = k * (1 - t) * .9;
  c.beginPath(); c.arc(b.x, b.y, b.r + 4 + t * 16, 0, TAU); c.lineWidth = 2.4; c.strokeStyle = BONE; c.stroke();
  c.globalAlpha = k;
  c.beginPath(); c.arc(b.x, b.y, b.r + 3, 0, TAU); c.lineWidth = 2; c.strokeStyle = BONE; c.stroke();
}

// A wide button that says what it does: one of Argus's calls, or his offer.
function pill(c, b, k) {
  const x = b.x - b.w / 2, y = b.y - b.h / 2, s = b.h / 44;
  c.globalAlpha = Math.min(1, k + .15) * (b.dim ? .5 : 1);
  c.beginPath(); rr(c, x, y, b.w, b.h, 6 * s);
  c.fillStyle = b.down ? BONE : 'rgba(8,14,20,0.82)'; c.fill();
  c.lineWidth = 1.5; c.strokeStyle = b.urgent ? BLUE : BONE; c.stroke();
  const fg = b.down ? DARK : BONE, size = Math.max(13, 13 * s);
  let tx = x + 12 * s;
  // A half-width cell (the hack list, two to a row) keeps a smaller number box so the name has the room.
  const nb = b.compact ? 18 : 22, off = b.compact ? 6 : 8;
  if (b.n) { rect(c, x + off * s, b.y - nb / 2 * s, nb * s, nb * s, b.down ? DARK : BONE); text(c, b.n, x + (off + nb / 2) * s, b.y + .5, Math.max(13, (b.compact ? 13 : 14) * s), b.down ? BONE : DARK, 700, 'center'); tx = x + (off + nb + 8) * s; }
  else if (b.compact) tx = x + 7 * s;                       // a narrow hack cell: its number leads its name
  else if (b.icon) { drawIcon(c, b.icon, x + 19 * s, b.y, 11 * s, b.urgent && !b.down ? BLUE : fg); tx = x + 36 * s; }
  // A half cell with a price (Max's feed, where his six go two to a row on a phone: Batch J): the price is written
  // small under the name, so neither is cut.
  if (b.compact && b.cost != null && !(b.secs > 0)) {
    const room = x + b.w - 8 * s - tx;
    label(c, b.label, tx, b.y - 7 * s, fg, 'left', room, size * .85);
    text(c, String(b.cost), tx, b.y + 10 * s, Math.max(10, 10 * s), b.down ? DARK : BLUE, 600, 'left', room);
    if (b.left != null) rect(c, x + 6 * s, y + b.h - 4, (b.w - 12 * s) * b.left, 2, BLUE);
    return;
  }
  const tail = b.secs > 0 ? Math.ceil(b.secs) + 's' : b.cost != null ? String(b.cost) : '';
  const room = x + b.w - 10 * s - tx - (tail ? 30 * s : 0);
  label(c, b.label, tx, b.y + .5, fg, 'left', room, size * .92);
  if (tail) text(c, tail, x + b.w - 10 * s, b.y + .5, size, b.secs > 0 ? (b.down ? DARK : BLUE) : fg, 600, 'right', 30 * s);
  // His offer does not wait: the line under it runs out.
  if (b.left != null) rect(c, x + 6 * s, y + b.h - 4, (b.w - 12 * s) * b.left, 2, BLUE);
}

// What the interact button will do, beside it.
// Its plate is worked out in src/touch.js captionAt, so the labels in the world and the subtitles keep off the very box
// drawn here (Batch H stream C: "Rest at home" sat under the edge label).
function caption(c, b, k) {
  const a = captionAt(b), s = pad.size;
  c.globalAlpha = Math.min(1, k + .2);
  c.beginPath(); rr(c, a.x, a.y, a.w, a.h, 5 * s); c.fillStyle = 'rgba(8,14,20,0.74)'; c.fill();
  text(c, b.label, a.cx, a.cy + .5, a.size, BONE, 600, 'center', a.tw);
}

function stick(c, k) {
  const st = pad.stick, p = G.player, R = st.r;
  const x = st.on ? st.bx : st.restX, y = st.on ? st.by : st.restY;
  // The run scale lights only for a run she can really sprint on: not winded, and not a push held on from before.
  const winded = !!(p && (p.winded || p.spent)), run = st.on && st.run && !winded, lock = st.lock;
  // The ring. At rest it only says where a thumb may land.
  c.globalAlpha = k * (st.on ? 1 : .5);
  c.beginPath(); c.arc(x, y, R, 0, TAU); c.fillStyle = 'rgba(8,14,20,0.30)'; c.fill();
  c.lineWidth = 3.6; c.strokeStyle = EDGE; c.stroke(); c.lineWidth = 1.6; c.strokeStyle = BONE; c.stroke();
  // Past the ring is a run: an outer scale that lights when she is on it.
  if (st.on || lock) {
    const out = R * 1.34;
    c.beginPath();
    for (let i = 0; i < 48; i++) { const a = i * TAU / 48, dx = Math.cos(a), dy = Math.sin(a), len = run ? (i % 4 ? 5 : 9) : 3; c.moveTo(x + dx * out, y + dy * out); c.lineTo(x + dx * (out + len), y + dy * (out + len)); }
    c.globalAlpha = k * (run ? 1 : .55);
    c.lineWidth = 3.4; c.strokeStyle = EDGE; c.stroke(); c.lineWidth = 1.6; c.strokeStyle = run || lock ? RED : BONE; c.stroke();
  }
  // The run locked on: said in so many words over the ring, for as long as it holds.
  if (lock) {
    const size = Math.max(11, 11 * pad.size), w = size * 6.9, h = size + 7, y0 = y - R * 1.34 - 14 - h;
    c.globalAlpha = Math.min(1, k + .2);
    c.beginPath(); rr(c, x - w / 2, y0, w, h, 3); c.fillStyle = RED; c.fill();
    label(c, 'RUN LOCKED', x + .5, y0 + h / 2 + .5, DARK, 'center', w - 6, size);
  }
  // The cap follows the thumb, but never leaves the run scale.
  let dx = st.x, dy = st.y; const d = Math.hypot(dx, dy), max = R * 1.34;
  if (d > max) { dx *= max / d; dy *= max / d; }
  c.globalAlpha = k * (st.on ? .95 : .5);
  c.beginPath(); c.arc(x + dx, y + dy, R * .42, 0, TAU);
  c.fillStyle = st.on ? (run ? RED : BONE) : lock ? 'rgba(255,80,52,0.7)' : 'rgba(255,245,220,0.55)'; c.fill();
  c.lineWidth = 2; c.strokeStyle = EDGE; c.stroke();
}

// force: draw them whatever the screen (the Settings preview).
export function drawTouch(c, force = false) {
  if (!pad.on && !force) return;
  screenText(() => drawPad(c, force));
}
function drawPad(c, force) {
  const k = getSetting('touchOpacity');
  c.save();
  c.textBaseline = 'middle'; c.lineCap = 'butt'; c.lineJoin = 'round';
  if (pad.ctx !== 'title') stick(c, k);
  const open = pad.fan;
  for (const b of pad.buttons) {
    if (b.pill) continue;
    // With Argus's calls unfolded, the buttons they cover stand back.
    disc(c, b, open && b.id !== 'tick' && b.id !== 'menu' ? k * .35 : b.id === 'menu' ? Math.max(k, .6) : k);
  }
  for (const b of pad.buttons) if (!b.pill && !open) { herald(c, b, k); nameplate(c, b, k); }
  for (const b of pad.buttons) if (b.label && !b.pill) caption(c, b, k);
  for (const b of pad.buttons) if (b.pill) pill(c, b, k);
  c.globalAlpha = 1;
  c.restore();
}

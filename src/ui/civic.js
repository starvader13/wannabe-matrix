// Control's notices, drawn (src/civic.js says what they say). One plain style everywhere: warm paper, dark green,
// a small sun, a great deal of empty space. The same drawing makes the sheet on the wall in the 3D street (one shared
// picture per part of town, redrawn only when what it says changes), the small sheet in the flat view, and the card
// that comes up on screen when Iris stands in front of one, so it can be read on a phone as easily as a desktop.
import { G } from '../state.js';
import { noticeOf, noticeNear, levelOf } from '../civic.js';

const PAPER = '#f3ead6', SLIP = '#fbf7ee', GREEN = '#1f4b40', INK = '#2b3a34', SUN = '#e3a25a', FONT = '"Avenir Next", "Helvetica Neue", Helvetica, Arial, sans-serif';
// Max's correction (src/civic.js correctNotice) is typed on a strip of plain paper and pasted over Control's words.
const TYPE = '"SF Mono", Menlo, Consolas, "Courier New", monospace', TAPE = '#fdfcf8';
// The pasted strip, centred at (cx, cy), w by h.
function strip(x, cx, cy, w, h, k) {
  x.save(); x.translate(cx, cy); x.rotate(-0.035);
  x.fillStyle = 'rgba(20,30,25,0.18)'; x.fillRect(-w / 2 + k, -h / 2 + 1.5 * k, w, h);
  x.fillStyle = TAPE; x.fillRect(-w / 2, -h / 2, w, h);
  x.strokeStyle = INK; x.lineWidth = 0.5 * k; x.setLineDash([2 * k, 1.5 * k]); x.strokeRect(-w / 2 + 2 * k, -h / 2 + 2 * k, w - 4 * k, h - 4 * k); x.setLineDash([]);
  x.restore();
}

function wrapText(x, s, max) {
  const out = []; let row = '';
  for (const word of String(s).split(' ')) {
    const next = row ? row + ' ' + word : word;
    if (row && x.measureText(next).width > max) { out.push(row); row = word; } else row = next;
  }
  if (row) out.push(row);
  return out;
}
// The sheet, in a box w wide and h high at (ox, oy). n: a notice from noticeOf.
export function paintSheet(x, ox, oy, w, h, n) {
  const u = w / 100;                                   // everything in hundredths of the width
  x.save(); x.translate(ox, oy);
  // Something else was pasted here before: the old sheet's corner shows behind, a little askew.
  if (n.level > 0) { x.save(); x.translate(w / 2, h / 2); x.rotate(0.045); x.fillStyle = '#e6dcc4'; x.fillRect(-w / 2 + u, -h / 2 + u, w - 2 * u, h - 2 * u); x.restore(); }
  x.fillStyle = PAPER; x.fillRect(0, 0, w, h);
  x.strokeStyle = GREEN; x.lineWidth = 2.2 * u; x.strokeRect(3 * u, 3 * u, w - 6 * u, h - 6 * u);
  // The sun, just risen over a line.
  x.fillStyle = SUN; x.beginPath(); x.arc(w / 2, 17 * u, 6 * u, Math.PI, 0); x.fill();
  x.fillStyle = GREEN; x.fillRect(w / 2 - 11 * u, 17 * u, 22 * u, 0.9 * u);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  let y = 27 * u;
  const F = n.fix ? TYPE : FONT;
  if (n.fix) strip(x, w / 2, 47 * u, 84 * u, 46 * u, u);
  x.font = `700 ${9 * u}px ${F}`; x.fillStyle = n.fix ? INK : GREEN;
  for (const row of wrapText(x, n.title, 84 * u)) { x.fillText(row, w / 2, y); y += 10 * u; }
  y += 2 * u;
  x.font = `500 ${6.6 * u}px ${F}`; x.fillStyle = INK;
  for (const l of n.lines) for (const row of wrapText(x, l, 82 * u)) { x.fillText(row, w / 2, y); y += 8 * u; }
  // A slip pasted on below: who Control thanked, and what it cost.
  const band = h - 17 * u;
  if (n.receipt) {
    const sh = 27 * u, sy = Math.max(y + 2 * u, band - sh - 4 * u);
    x.save(); x.translate(w / 2, sy + sh / 2); x.rotate(-0.03);
    x.fillStyle = SLIP; x.fillRect(-41 * u, -sh / 2, 82 * u, sh);
    x.strokeStyle = GREEN; x.lineWidth = 0.7 * u; x.strokeRect(-41 * u, -sh / 2, 82 * u, sh);
    x.fillStyle = GREEN; x.font = `700 ${5.6 * u}px ${FONT}`; x.fillText(n.receipt.head, 0, -8 * u);
    x.fillStyle = INK; x.font = `500 ${5.6 * u}px ${FONT}`; x.fillText(n.receipt.line, 0, 0.5 * u, 78 * u);
    x.font = `italic 500 ${5 * u}px ${FONT}`; x.fillText(n.receipt.paid, 0, 8.5 * u, 78 * u);
    x.restore();
  }
  // The foot: where this is and its level. Calm is plain paper; Watched is outlined; Curfew is solid green.
  if (n.foot) {
    if (n.level >= 2) { x.fillStyle = GREEN; x.fillRect(3 * u, band, w - 6 * u, 14 * u); }
    else if (n.level === 1) { x.strokeStyle = GREEN; x.lineWidth = 1.2 * u; x.strokeRect(9 * u, band + 2 * u, w - 18 * u, 10 * u); }
    x.fillStyle = n.level >= 2 ? PAPER : GREEN; x.font = `700 ${5.8 * u}px ${FONT}`;
    x.fillText(n.foot.toUpperCase(), w / 2, band + 7 * u, w - 20 * u);
  }
  x.restore();
}
export const SHEET = { w: 100, h: 132 };
// The same notice laid out wide, for a phone held sideways: the words on the left, the pasted slip on the right, the
// foot along the bottom. Sized from its height (140 is the reference).
export const WIDE_BODY = 11.5;             // the body text of the wide card, in px at k = 1
// How tall the wide card must be at scale k to hold this notice with no empty paper: the words, or the slip, then
// the foot.
export function wideHeight(x, w, n, k) {
  const col = n.receipt ? w * 0.56 : w;
  const F = n.fix ? TYPE : FONT;
  x.font = `700 ${14.5 * k}px ${F}`;
  let y = 37 * k + wrapText(x, n.title, col - 26 * k).length * 16 * k + 1 * k;
  x.font = `500 ${WIDE_BODY * k}px ${F}`;
  for (const l of n.lines) y += wrapText(x, l, col - 22 * k).length * 13.5 * k;
  return Math.ceil(Math.max(y - 6.5 * k, n.receipt ? 78 * k : 0) + (n.foot ? 34 : 10) * k);
}
export function paintWide(x, ox, oy, w, h, n, k = h / 140) {
  const col = n.receipt ? w * 0.56 : w;
  x.save(); x.translate(ox, oy);
  x.fillStyle = PAPER; x.fillRect(0, 0, w, h);
  x.strokeStyle = GREEN; x.lineWidth = 3 * k; x.strokeRect(4 * k, 4 * k, w - 8 * k, h - 8 * k);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = SUN; x.beginPath(); x.arc(col / 2, 22 * k, 7 * k, Math.PI, 0); x.fill();
  x.fillStyle = GREEN; x.fillRect(col / 2 - 14 * k, 22 * k, 28 * k, 1.2 * k);
  let y = 37 * k;
  const F = n.fix ? TYPE : FONT;
  if (n.fix) { const end = wideHeight(x, w, n, k) - (n.foot ? 30 : 6) * k, top = 26 * k; strip(x, col / 2, (top + end) / 2, col - 20 * k, end - top, k); }
  x.font = `700 ${14.5 * k}px ${F}`; x.fillStyle = n.fix ? INK : GREEN;
  for (const row of wrapText(x, n.title, col - 26 * k)) { x.fillText(row, col / 2, y); y += 16 * k; }
  x.font = `500 ${WIDE_BODY * k}px ${F}`; x.fillStyle = INK; y += 1 * k;
  for (const l of n.lines) for (const row of wrapText(x, l, col - 22 * k)) { x.fillText(row, col / 2, y); y += 13.5 * k; }
  if (n.receipt) {
    const sw = w - col - 14 * k, sh = 64 * k, sx = col + sw / 2, sy = 46 * k;
    x.save(); x.translate(sx, sy); x.rotate(-0.03);
    x.fillStyle = SLIP; x.fillRect(-sw / 2, -sh / 2, sw, sh);
    x.strokeStyle = GREEN; x.lineWidth = 1 * k; x.strokeRect(-sw / 2, -sh / 2, sw, sh);
    x.fillStyle = GREEN; x.font = `700 ${10 * k}px ${FONT}`; x.fillText(n.receipt.head, 0, -20 * k, sw - 8 * k);
    x.fillStyle = INK; x.font = `500 ${10.5 * k}px ${FONT}`;
    wrapText(x, n.receipt.line, sw - 12 * k).slice(0, 2).forEach((row, i) => x.fillText(row, 0, (-4 + i * 12) * k));
    x.font = `italic 500 ${9.5 * k}px ${FONT}`; x.fillText(n.receipt.paid, 0, 22 * k, sw - 8 * k);
    x.restore();
  }
  const band = h - 26 * k;
  if (n.foot) {
    if (n.level >= 2) { x.fillStyle = GREEN; x.fillRect(4 * k, band, w - 8 * k, 22 * k); }
    else if (n.level === 1) { x.strokeStyle = GREEN; x.lineWidth = 1.5 * k; x.strokeRect(14 * k, band + 3 * k, w - 28 * k, 16 * k); }
    x.fillStyle = n.level >= 2 ? PAPER : GREEN; x.font = `700 ${10 * k}px ${FONT}`;
    x.fillText(n.foot.toUpperCase(), w / 2, band + 11 * k, w - 30 * k);
  }
  x.restore();
}               // the sheet's shape: a little taller than wide

// One picture per part of town, for the 3D street: redrawn only when the notice changes (src/civic3d.js).
const cache = [];
export function noticeCanvas(i, make) {
  let k = cache[i];
  if (!k) k = cache[i] = { c: make(256, Math.round(256 * SHEET.h / SHEET.w)), key: '' };
  const key = (G.civic ? G.civic.rev : 0) + ':' + G.stage;
  if (key !== k.key) { k.key = key; const n = noticeOf(i), x = k.c.getContext('2d'); x.clearRect(0, 0, k.c.width, k.c.height); paintSheet(x, 0, 0, k.c.width, k.c.height, n); k.changed = true; }
  return k;
}

// Where the card goes and how big it is, for a screen w x h (logical px). Desktop: a tall sheet low on the left,
// between the vitals and the keys. Phone or a short window: laid out wide, under the objective, sized from the screen
// but never so small that its words drop under 11 px (k is the wide card's scale, 1 at 140 high).
export const WIDE_K = 1.04;                   // the wide card's scale: body text 12 px, whatever the screen
export function cardBox(w, h, d) {
  const wide = !!d.touch || h < 470;
  if (!wide) { const cw = d.compact ? 200 : 236, ch = cw * SHEET.h / SHEET.w; return { wide, cw, ch, k: cw / SHEET.w, x: d.compact ? 20 : 30, y: d.compact ? Math.max(205, h - ch - 96) : Math.max(250, h - ch - 128) }; }
  // Between the vitals on the left and the menu and minimap on the right, at the top (over the objective, which can
  // wait while she reads): clear of both thumbs and of the subtitles. Narrower on a small phone, never smaller type.
  const left = d.touch ? 222 : 268, right = d.touch ? 96 : 24;
  const cw = Math.round(Math.min(400, Math.max(250, w - left - right - 8)));
  const x = Math.round(Math.max(8, Math.min(w - cw - 8, Math.max(left, w / 2 - cw / 2))));
  return { wide, cw, ch: 0, k: WIDE_K, x, y: 8, maxCh: Math.round(h * 0.56) };
}

// The card: standing in front of a notice, out of a fight, it comes up on screen, large enough to read. Painted once
// into its own picture, again only when what it says or its size changes.
let fade = 0, last = null, lastT = 0;
const card = { c: null, key: '', wide: false }, PAD = 8;
// How far the wide card covers the objective at the top of the screen (0 to 1), for src/ui/instruments.js.
export const cardCover = () => (card.wide && last ? fade : 0);
export function noticeCard(c, w, h, d) {
  const p = G.player, dt = Math.min(0.1, Math.max(0, G.t - lastT)); lastT = G.t;
  const n0 = !d.real && !d.combat && G.control === 'wren' && !p.away && !(p.ko > 0) && !G.dialog && G.civic ? noticeNear(p) : null;
  if (n0) last = n0;
  fade = Math.max(0, Math.min(1, fade + (n0 ? dt * 5 : -dt * 4)));
  if (d.still) fade = n0 ? 1 : 0;
  if (fade <= 0 || !last) return;
  const { wide, cw, k, x, y } = cardBox(w, h, d);
  card.wide = wide;
  const s = Math.max(1, Math.min(3, c.getTransform ? Math.abs(c.getTransform().a) : 1));
  const key = `${G.civic.rev}:${G.stage}:${last.area}:${wide}:${cw}x${h}@${s}`;
  if (key !== card.key) {
    const n = noticeOf(last.area);
    if (!card.c) card.c = document.createElement('canvas');
    card.ch = wide ? wideHeight(card.c.getContext('2d'), cw, n, k) : cardBox(w, h, d).ch;
    const ch = card.ch;
    const pw = Math.ceil((cw + 2 * PAD) * s), ph = Math.ceil((ch + 2 * PAD) * s);     // room for the old sheet's corner
    if (card.c.width !== pw || card.c.height !== ph) { card.c.width = pw; card.c.height = ph; }
    const x2 = card.c.getContext('2d'); x2.setTransform(1, 0, 0, 1, 0, 0); x2.clearRect(0, 0, pw, ph); x2.scale(s, s);
    if (wide) paintWide(x2, PAD, PAD, cw, ch, n, k); else paintSheet(x2, PAD, PAD, cw, ch, n);
    card.key = key;
  }
  const ch = card.ch;
  c.save();
  c.globalAlpha = fade;
  c.fillStyle = 'rgba(8,11,12,0.35)'; c.fillRect(x + 4, y + 5, cw, ch);
  c.drawImage(card.c, x - PAD, y - PAD, cw + 2 * PAD, ch + 2 * PAD);
  c.restore();
}

// The flat view: a small cream sheet on each wall, the level in its foot colour. Drawn in world space.
export function flatNotices(ctx) {
  const C = G.civic;
  if (!C) return;
  for (const n of C.notices) {
    const lv = G.stage >= 6 ? 0 : levelOf(n.area);
    ctx.fillStyle = PAPER; ctx.fillRect(n.x - 6, n.y - 2, 12, 15);
    ctx.strokeStyle = GREEN; ctx.lineWidth = 1; ctx.strokeRect(n.x - 6 + 0.5, n.y - 2 + 0.5, 11, 14);
    ctx.fillStyle = SUN; ctx.beginPath(); ctx.arc(n.x, n.y + 3, 2.2, Math.PI, 0); ctx.fill();
    if (lv) { ctx.fillStyle = GREEN; ctx.fillRect(n.x - 5, n.y + 8, 10, lv > 1 ? 4 : 1.5); }
  }
}

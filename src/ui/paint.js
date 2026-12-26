// All coordinates are in instrument units. The caller supplies the device transform.
import { keyed, hasGlyph, isGlyph } from '../prompts.js';
import { glyphWidth, drawGlyph } from './glyphs.js';
export const BONE = '#fff5dc', INK = '#171917', RED = '#ff5034', RUST = '#ad2d18';
export const ICE = '#dfedf3', DARK = '#080e14', BLUE = '#acdef1', MUTED = '#c1cbd0';
export const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const FACE = '"Helvetica Neue", "Segoe UI Light", Helvetica, Arial, sans-serif';
export const SERIF = 'Georgia, "Times New Roman", serif';
export const MONO = '"SFMono-Regular", Menlo, Consolas, monospace';
const PALE = new Set([BONE, ICE, BLUE, MUTED, '#fff']);
export const TAU = 2 * Math.PI;
// How far in from the left, right and bottom edges a phone's notch and home bar reach, in instrument units.
// The HUD is drawn shifted inside them; anything that must still reach the glass (a scrim, a page) adds them back.
export const safe = { l: 0, r: 0, b: 0, t: 0 };
export const limit = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const pad = n => n < 10 ? '0' + n : String(n);
export const clock = s => Math.floor(s / 60) + ':' + pad(Math.floor(s % 60));

export function line(c, x, y, X, Y, color, width = 1) {
  c.strokeStyle = color; c.lineWidth = width;
  c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); c.stroke();
}
export function dot(c, x, y, r, color, stroke = 0) {
  c.beginPath(); c.arc(x, y, r, 0, TAU);
  if (stroke) { c.strokeStyle = color; c.lineWidth = stroke; c.stroke(); }
  else { c.fillStyle = color; c.fill(); }
}
export function rect(c, x, y, w, h, color) {
  c.fillStyle = color; c.fillRect(x, y, w, h);
}
// Readable on any screen (Batch H stream C): no lettering under TEXT_FLOOR CSS pixels, and the player's Text size
// (Settings › Game: 100, 115 or 130%) scales the small and middling text (under 20 units: subtitles, names, the
// objective, notes); headings are big enough already. drawHUD says how many CSS pixels a unit is (textUnit) each frame.
export const TEXT_FLOOR = 12;
const ts = { floor: 0, k: 1, unit: 1 };
export function textUnit(unit, k = 1) { ts.floor = unit > 0 ? TEXT_FLOOR / unit : 0; ts.k = k > 0 ? k : 1; ts.unit = unit > 0 ? unit : 1; }
// A thumb's least: 44 CSS pixels, in this frame's HUD units (menus, the conversation's choices, sliders).
export const TAP = 44;
export const tapUnits = (px = TAP) => px / ts.unit;
export const textK = () => ts.k;
// Lettering laid out in screen pixels (the thumbs' layer) sizes itself: for the length of it, plain sizes, floor 12.
// Lettering drawn under a further scale z (the title sheet on a phone): the floor stays 12 real CSS px.
export function zoomText(z, fn) {
  const f = ts.floor, u = ts.unit;
  if (z > 0) { ts.floor = f / z; ts.unit = u * z; }
  try { return fn(); } finally { ts.floor = f; ts.unit = u; }
}
export function screenText(fn) {
  const f = ts.floor, k = ts.k;
  ts.floor = TEXT_FLOOR; ts.k = 1;
  try { return fn(); } finally { ts.floor = f; ts.k = k; }
}
// The size a request for size units is really set at. Small and middling text takes the whole Text size; headings
// and big numbers take half of it, but never less than 20 units scaled, so a heading always stays at least as large
// as the body under it (review of stream C). Monotonic in size; the floor applies to all.
export const fit = size => {
  const k = ts.k;
  if (size < 20) return Math.max(size * k, ts.floor);
  if (k === 1) return Math.max(size, ts.floor);
  if (size >= 60) return Math.max(size, 60 * (1 + (k - 1) / 2), ts.floor);      // (very large lettering: no bigger, only not smaller than below it)
  return Math.max(20 * k, size * (1 + (k - 1) / 2), ts.floor);
};
// How much a line pitch (or a box sized for lettering) of this size of text grows: the same factor as its text.
export const lineK = size => fit(size) / size;
const fonts = new Map();
export function font(c, size, weight = 500, face = SANS) {
  size = fit(size);
  let family = fonts.get(face);
  if (!family) fonts.set(face, family = new Map());
  let sizes = family.get(weight);
  if (!sizes) family.set(weight, sizes = new Map());
  let f = sizes.get(size);
  if (!f) {
    // (A size the floor or Text size made: kept, but never without bound: a family's sizes are dropped past 48.)
    if (sizes.size >= 48) sizes.clear();
    sizes.set(size, f = weight + ' ' + size + 'px ' + face);
  }
  c.font = f; lastSize = size;
}
// Key hints: a line may name actions ('{dodge}'), and on a pad those become drawn buttons (src/prompts.js).
// measure is measureText for such a line, in the font last set; text and wrap go through it by themselves.
let lastSize = 13;
const parts = str => str.split(/([\uE000-\uE03F])/);
export function measure(c, str) {
  str = keyed(str);
  if (typeof str !== 'string' || !hasGlyph(str)) return c.measureText(str).width;
  let w = 0;
  for (const part of parts(str)) if (part) w += isGlyph(part) ? glyphWidth(part, lastSize) : c.measureText(part).width;
  return w;
}
function mixed(c, str, x, y, size, color, align, max) {
  const total = measure(c, str), k = total > max ? max / total : 1, edge = size < 60 && PALE.has(color);
  c.save();
  c.translate(align === 'center' ? x - total * k / 2 : align === 'right' || align === 'end' ? x - total * k : x, y);
  c.scale(k, 1); c.textAlign = 'left';
  let at = 0;
  for (const part of parts(str)) {
    if (!part) continue;
    if (isGlyph(part)) { drawGlyph(c, part, at, 0, size, color, edge); at += glyphWidth(part, size); continue; }
    if (edge) { c.strokeStyle = 'rgba(10,12,12,0.62)'; c.lineWidth = size < 16 ? 2.6 : 3.2; c.lineJoin = 'round'; c.strokeText(part, at, 0); }
    c.fillStyle = color; c.fillText(part, at, 0);
    at += c.measureText(part).width;
  }
  c.restore();
}
export function text(c, str, x, y, size, color, weight = 500, align = 'left', max = 4096, face = SANS) {
  font(c, size, weight, face); size = lastSize;
  str = keyed(str);
  if (typeof str === 'string' && hasGlyph(str)) return mixed(c, str, x, y, size, color, align, max);
  c.textAlign = align;
  // Pale lettering sits straight on the street, bright walls included: a thin dark edge keeps it readable anywhere.
  if (size < 60 && PALE.has(color)) {
    c.strokeStyle = 'rgba(10,12,12,0.62)'; c.lineWidth = size < 16 ? 2.6 : 3.2; c.lineJoin = 'round';
    c.strokeText(str, x, y, max);
  }
  c.fillStyle = color;
  c.fillText(str, x, y, max);
}
export function label(c, str, x, y, color, align = 'left', max = 4096, size = 11) {
  c.letterSpacing = '1.6px';
  text(c, str, x, y, size, color, 700, align, max);
  c.letterSpacing = '0px';
}
const linesCache = new Map();
export function wrap(c, str, max, size, weight = 500, family = SANS, balance = false) {
  str = keyed(str);
  const key = fit(size) + '/' + weight + family + max + (balance ? '+' : '/') + str;
  if (linesCache.has(key)) return linesCache.get(key);
  font(c, size, weight, family);
  const lines = [];
  let row = '';
  for (const word of str.split(' ')) {
    const next = row ? row + ' ' + word : word;
    if (row && measure(c, next) > max) { lines.push(row); row = word; }
    else row = next;
  }
  if (row) lines.push(row);
  if (balance && lines.length > 1) {
    const target = measure(c, str) / lines.length;
    for (let width = target; width < max; width += size) {
      const compact = wrap(c, str, width, size, weight, family);
      if (compact.length === lines.length) {
        linesCache.set(key, compact);
        return compact;
      }
    }
  }
  if (linesCache.size >= 128) linesCache.clear();
  linesCache.set(key, lines);
  return lines;
}

// A feathered patch of shade behind lettering. One small texture, scaled at draw time.
let shade;
export function initPaint(makeCanvas) {
  if (shade || !makeCanvas) return;
  shade = makeCanvas(192, 96);
  const c = shade.getContext('2d');
  c.scale(2, 1);
  const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  // Light enough that the town stays sunlit; the lettering carries its own dark edge (see text).
  g.addColorStop(0, '#080b0ca6'); g.addColorStop(0.5, '#080b0c80');
  g.addColorStop(0.8, '#080b0c2c'); g.addColorStop(1, '#080b0c00');
  rect(c, 0, 0, 96, 96, g);
}
export function shadow(c, x, y, rx, ry) {
  if (shade) c.drawImage(shade, x - rx, y - ry, 2 * rx, 2 * ry);
}
// A slab of shade for a column of instruments in a top corner, so pale lettering and thin meters read over a sunlit
// wall: darkest in the corner itself, feathered away inward and downward. Drawn straight from a gradient.
let slabFade;
export function slab(c, x, y, w, h, right = false) {
  c.save();
  c.translate(right ? x + w : x, y); c.scale(right ? -w : w, h);
  if (!slabFade) {
    slabFade = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    slabFade.addColorStop(0, '#080b0cc8'); slabFade.addColorStop(0.5, '#080b0ca8');
    slabFade.addColorStop(0.8, '#080b0c50'); slabFade.addColorStop(1, '#080b0c00');
  }
  rect(c, 0, 0, 1, 1, slabFade);
  c.restore();
}

// Marks come in groups of five. Empty positions are short feet, never hollow bars.
export function tally(c, x, y, n, total, color, step = 6, height = 14) {
  c.beginPath();
  for (let i = 0; i < total; i++) {
    const X = x + i * step;
    if (i % 5 === 4) {
      if (i < n) { c.moveTo(X - 4.55 * step, y + height * .34); c.lineTo(X - .4 * step, y - height * .34); }
      continue;
    }
    c.moveTo(X, y + height / 2);
    c.lineTo(X, y + height / 2 - (i < n ? height : 3));
  }
  if (PALE.has(color)) { c.strokeStyle = 'rgba(10,12,12,0.7)'; c.lineWidth = 4.5; c.stroke(); }
  c.strokeStyle = color; c.lineWidth = 2; c.stroke();
}

// Dialogue, prompts and the event log arrive with solid and hollow circles embedded.
// Keep the source strings intact and typeset the runs as strokes.
const marked = new Map();
export function marks(str) {
  if (!str || (!str.includes('●') && !str.includes('○'))) return str;
  if (marked.has(str)) return marked.get(str);
  const result = str.replaceAll('●', '┃').replaceAll('○', '╷');
  if (marked.size > 96) marked.clear();
  marked.set(str, result);
  return result;
}

// Offscreen paper for static compositions. Repaint only when the content changes.
export function plate() {
  let bitmap, key, W, H, ratio;
  return (ctx, w, h, scale, id, draw, create) => {
    if (!create) { ctx.save(); draw(ctx, w, h); ctx.restore(); return; }
    // (The text's own state is part of the key: a new Text size, or the floor at another unit, redraws it.)
    const k = id + '|' + ts.k + '/' + ts.floor;
    if (!bitmap || W !== w || H !== h || ratio !== scale || key !== k) {
      W = w; H = h; ratio = scale; key = k;
      const pw = Math.ceil(w * scale), ph = Math.ceil(h * scale);
      if (!bitmap || bitmap.width !== pw || bitmap.height !== ph) bitmap = create(pw, ph);
      const c = bitmap.getContext('2d');
      c.setTransform(pw / w, 0, 0, ph / h, 0, 0);
      c.clearRect(0, 0, w, h);
      c.save(); c.textBaseline = 'middle'; draw(c, w, h); c.restore();
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
  };
}

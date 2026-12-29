import { canSkip } from '../readpages.js';
import { G } from '../state.js';
import { device, pressed } from '../input.js';
import { keyed, onPad, onTouch, pick } from '../prompts.js';
import { zone } from './zones.js';
import { title as saved, titleRows, hasChoice, pickRow, doneText } from '../checkpoint.js';
import { drawIcon } from './glyphs.js';
import { footer } from '../script/climax.js';
import { BONE, INK, RED, RUST, ICE, DARK, MUTED, FACE, SERIF, MONO, TAU, pad, text, rect, dot, line, label, tally, marks, wrap, shadow, plate, measure, font, safe, tapUnits, zoomText, fit } from './paint.js';
import { Nm, Up } from '../names.js';

// DEAD over SECOND, two lines cut to the same measure. The O of SECOND is a clock face, its red second hand stopped
// one second past twelve (the app icon's mark), standing a little proud of the rim as the sweep hand does.
export const WORDMARK = { top: 134, gap: 16, low: 92, oX: 294 };       // row heights, and the clock O's middle
export function wordmark(c, x, y) {          // (exported for the opening's title card, src/render3d.js introCard)
  c.save(); c.translate(x, y);
  c.fillStyle = c.strokeStyle = BONE; c.lineJoin = 'miter';
  // A D: a stem and a half round, stroked (w the stroke, h the height).
  function D(x, h, w, inner) {
    const r = h / 2 - w / 2, a = x + w / 2 + inner;
    c.lineWidth = w; c.beginPath();
    c.moveTo(x + w / 2, h - w / 2); c.lineTo(x + w / 2, w / 2); c.lineTo(a, w / 2);
    c.arc(a, h / 2, r, -TAU / 4, TAU / 4); c.closePath(); c.stroke();
  }
  function E(x, h, s, bar, arm, mid) {
    rect(c, x, 0, s, h, BONE);
    rect(c, x, 0, arm, bar, BONE); rect(c, x, (h - bar) / 2, mid, bar, BONE); rect(c, x, h - bar, arm, bar, BONE);
  }
  // DEAD: 134 tall, the heavy line.
  const T = WORDMARK.top;
  D(0, T, 26, 40);
  E(146, T, 26, 23, 88, 76);
  c.beginPath(); c.moveTo(297, 0); c.lineTo(327, 0); c.lineTo(372, T); c.lineTo(345, T);
  c.lineTo(312, 31); c.lineTo(279, T); c.lineTo(252, T); c.closePath(); c.fill();
  rect(c, 288, 86, 48, 22, BONE);
  D(397, T, 26, 40);

  // SECOND: 92 tall, the light line.
  c.translate(0, T + WORDMARK.gap);
  const L = WORDMARK.low;
  c.lineWidth = 16; c.beginPath(); c.moveTo(64, 27);
  c.bezierCurveTo(61, -1, 8, 1, 11, 27);
  c.bezierCurveTo(13, 49, 67, 38, 67, 66);
  c.bezierCurveTo(67, 91, 10, 94, 8, 64); c.stroke();
  E(86, L, 17, 15, 59, 53);
  c.lineWidth = 18; c.beginPath(); c.moveTo(225, 31);
  c.bezierCurveTo(216, -3, 161, -2, 161, 46);
  c.bezierCurveTo(161, 94, 217, 96, 226, 60); c.stroke();
  const ox = WORDMARK.oX, oy = L / 2;
  c.lineWidth = 17; c.beginPath(); c.arc(ox, oy, oy - 8.5, 0, TAU); c.stroke();
  for (let i = 1; i < 4; i++) { c.save(); c.translate(ox, oy); c.rotate(i * TAU / 4); rect(c, -1.5, -oy + 19, 3, 7, BONE); c.restore(); }
  c.save(); c.translate(ox, oy); c.rotate(TAU / 60);
  rect(c, -3.5, -oy - 10, 7, oy + 24, RED);
  c.restore();
  dot(c, ox, oy, 7.5, RED); dot(c, ox, oy, 2.5, INK);
  rect(c, 356, 0, 17, L, BONE); rect(c, 409, 0, 17, L, BONE);
  c.lineWidth = 17; c.beginPath(); c.moveTo(362, -6); c.lineTo(420, 98); c.stroke();
  D(442, L, 17, 22);
  c.restore();
}

function prompt(c, x, y, key, action, fg, bg, accent) {
  key = keyed(key);                                  // a key's name, or the pad's button
  const width = key.length > 1 ? 83 : 38;
  rect(c, x, y - 17, width, 34, fg);
  label(c, key, x + width / 2 + 1, y + 1, bg, 'center', width - 8, 13);
  label(c, action, x + width + 18, y + 1, fg, 'left', 220, 15);
  // The arrow starts clear of the words, however long the key's name is.
  const end = Math.max(x + width + (key.length > 1 ? 140 : 194), x + width + 18 + Math.min(220, c.measureText(action).width + action.length * 1.6) + 52);
  line(c, end - 36, y, end, y, accent, 2);
  line(c, end, y, end - 8, y - 7, accent, 2); line(c, end, y, end - 8, y + 7, accent, 2);
  return end;                                        // where its arrow ends: the next prompt keeps clear of it
}

function hand(c, seconds, length, tail, width, color) {
  c.save(); c.rotate(seconds * TAU / 60);
  rect(c, -width / 2, -length, width, length + tail, color);
  c.restore();
}
function chapter(c) {
  dot(c, 0, 0, 239, '#fff5dc85', 1);
  dot(c, 0, 0, 201, '#fff5dc52', 1);
  for (let i = 0; i < 240; i++) {
    const major = i % 20 === 0, mid = i % 4 === 0;
    const weight = major ? 4 : mid ? 1.8 : 1;
    const len = major ? 30 : mid ? 16 : 7;
    rect(c, -weight / 2, -233, weight, len, major && !i ? RED : mid ? BONE : '#fff5dca6');
    c.rotate(TAU / 240);
  }
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, big = i % 3 === 0, r = big ? 167 : 179;
    const x = Math.sin(a) * r, y = -Math.cos(a) * r;
    if (big) {
      shadow(c, x, y, 62, 49);
      text(c, pad(i || 12), x, y + 1, 42, BONE, 200, 'center', 65, FACE);
    } else dot(c, x, y, 2, BONE);
  }
  shadow(c, 0, 101, 86, 43);
  // Ten past four, until a saved story has sat with Adrian: then the hand has fallen, once (src/climax.js).
  const m = saved.save?.story?.met411 ? 11 : 10;
  hand(c, 20 + m / 12, 105, 19, 8, BONE);
  hand(c, m, 185, 24, 4, BONE);
  line(c, -9, 114, 9, 114, RED, 2);
  label(c, `04:${m}  PM`, 1, 95, BONE, 'center');
}
function titleBase(c, w, h) {
  const touch = onTouch(), x = Math.max(Math.round(w * .067), Math.round(safe.l * w / (titleW || w)) + 18);
  const g = c.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#0e100ef2'); g.addColorStop(.36, '#10100fd9');
  g.addColorStop(.514, '#10100fb0'); g.addColorStop(.66, '#12120f66'); g.addColorStop(1, '#10121038');
  rect(c, 0, 0, w, h, g);
  const foot = c.createLinearGradient(0, h, 0, h - 134);
  foot.addColorStop(0, '#080b0cf5'); foot.addColorStop(.42, '#080b0caa'); foot.addColorStop(1, '#080b0c00');
  rect(c, 0, h - 134, w, 134, foot);
  // On a phone the whole sheet is drawn smaller, so the small lettering is drawn larger to stay readable.
  const up = touch ? 1.4 : 1;
  c.save(); c.translate(x, touch ? 40 : 58); c.scale(up, up);
  tally(c, 3, 0, 5, 5, RED, 5, 23);
  // The divider and DISTRICT follow the measured width of THE CITY: on a phone the letters are drawn larger (fit), and
  // fixed places ran them together at 568 wide (launch QA).
  font(c, 13, 700); c.letterSpacing = '1.6px';
  const cityW = measure(c, Up.city); c.letterSpacing = '0px';
  const bar = 40 + Math.max(117, cityW + 20);
  label(c, Up.city, 40, 1, BONE, 'left', 4096, 13);
  line(c, bar, -6, bar, 7, BONE);
  label(c, Up.district, bar + 21, 1, BONE, 'left', 4096, 13);
  c.restore();
  c.save(); c.translate(x, h / 2 - 208);
  c.scale(Math.min(1.12, w / 1220), 1);
  // (Each line clipped to its own band; the clock O's hand stands up into the gap between them.)
  const lowAt = WORDMARK.top + WORDMARK.gap;
  c.beginPath(); c.rect(-2, 0, 560, WORDMARK.top); c.rect(-2, lowAt, 560, WORDMARK.low);
  c.rect(WORDMARK.oX - 12, WORDMARK.top + 2, 24, WORDMARK.gap - 2);
  c.clip();
  wordmark(c, 0, 0);
  c.restore();
  const tag = TAGLINE[touch ? 'touch' : 'keys'];
  if (!(hasChoice() && stackNow(w, h).tagless)) {
    text(c, 'Everyone here logged in years ago.', x, h / 2 + tag[0], 23, BONE, 400, 'left', 480, SERIF);
    text(c, 'Nobody logged out.', x, h / 2 + tag[1], 23, BONE, 'italic 400', 'left', 400, SERIF);
  }
  const choice = hasChoice();                        // Continue and New game are drawn live, over the sheet
  if (touch) {
    // No strip of keys: there are none. The one instruction, at a size a thumb can read.
    if (!choice) {
      c.save(); c.translate(x, h / 2 + 206); c.scale(1.5, 1.5);
      prompt(c, 0, 0, '{CONFIRM}', 'LOG IN', BONE, INK, RED);
      c.restore();
    }
    c.translate(w * .765, h * .49); chapter(c);
    return;
  }
  if (!choice) prompt(c, x, h / 2 + 212, '{CONFIRM}', 'LOG IN', BONE, INK, RED);

  line(c, x, h - 76, w - x, h - 76, '#fff5dc66');
  const strip = G.is3d || onPad() ? ['{MOVE}  Move', 'Hold {RUN}  Run', '{LOOK}  Look', '{USE}  Interact'] :
    ['WASD / ARROWS  Move', 'HOLD SPACE  Run', 'E  Interact'];
  let tx = x;
  for (const hint of strip) {
    text(c, hint, tx, h - 42, 13, BONE, 500);
    tx += measure(c, hint) + 38;
  }
  // Only keys that work here (Batch E QA: H was offered and did nothing on the title; the notes open once in the story).
  text(c, pick('V   Calm camera' + (G.calm ? ' on' : ''), ''), w - x, h - 42, 13, BONE, 500, 'right');
  c.translate(w * .765, h * .49); chapter(c);
}

// A row that is not the one Enter would take: an empty key, the same words, quieter.
// A row that is not chosen: its key box holds the way to it, so it never reads as an empty checkbox. `dir` is
// 1 (the row is below the chosen one: down reaches it), -1 (above) or 0 (on glass: a tap, so a plain arrow).
function quiet(c, x, y, action, fg, dir = 0) {
  c.strokeStyle = fg; c.lineWidth = 1.5; c.strokeRect(x + .75, y - 16.25, 36.5, 32.5);
  const cx = x + 19, cy = y;
  c.beginPath();
  if (dir) { const d = 4 * dir; c.moveTo(cx - 6, cy - d); c.lineTo(cx, cy + d); c.lineTo(cx + 6, cy - d); }
  else { c.moveTo(cx - 3, cy - 6); c.lineTo(cx + 3, cy); c.lineTo(cx - 3, cy + 6); }
  c.lineWidth = 2; c.lineCap = c.lineJoin = 'round'; c.stroke();
  label(c, action, x + 56, y + 1, fg, 'left', 220, 15);
}
// The title's rows, laid out (Batch I). rows: what titleRows() gives (a row may carry a note); touch, ask: which screen;
// noteH: a note's drawn size; gap: the least room round a note; all in the rows' own units. A button is 34 tall (prompt),
// so its edge is 17 from its middle. Returns where a note goes under its button (noteAt), each row's middle (ys) and how
// far below the first row's middle the last thing drawn ends (bottom). Never closer than the layout always was.
export const TITLE_GAP = 8;
export function titleRowsLayout(rows, touch, ask, noteH, gap) {
  const was = touch ? 26 : ask ? 26 : 30, wasPitch = touch ? 54 : ask ? 58 : 68;
  const noteAt = Math.max(was, 17 + gap + noteH / 2), pitch = Math.max(wasPitch, noteAt + noteH / 2 + gap + 17);
  const ys = []; let y = 0;
  rows.forEach((r, i) => { if (i) y += rows[i - 1].note ? pitch : wasPitch; ys.push(y); });
  const last = rows[rows.length - 1];
  const bottom = !last ? 0 : last.note ? y + noteAt + noteH / 2 : y + 17;
  // A line over the first row (the question, an ending reached): as high over it as the note is under a button.
  const headAt = -Math.max(27, 17 + gap + fit(11) / 2);
  return { noteAt, pitch, ys, bottom, headAt };
}
// The tagline's two lines, from the middle of the sheet. On glass a little higher, to leave the rows their room.
export const TAGLINE = { keys: [98, 128], touch: [80, 110] };
// Where the rows go, in the sheet's units: the scale k they are drawn at, the first row's middle y, and the gap (CSS px)
// they were laid out with. The whole stack, as it is drawn, stands between the tagline and the foot (on glass: 12 CSS px
// plus a home bar's inset, footInset, in sheet units; with keys: the strip of keys' rule, h - 76) with the gap above and
// below, as near its old place as it can. On glass it shrinks from 1.3 before the gap does; the gap goes from 8 px down
// to 4 before anything is let past the foot. head: a line over the first row (an ending reached, the question).
// tagless: a stack that cannot fit under the tagline (the question on a short phone, or at 130% with keys) takes the
// tagline's room instead, and the sheet leaves the tagline off (titleBase).
export const WORDMARK_FOOT = 48;                     // the wordmark's foot, from the middle of the sheet (titleBase)
export function titleStack(rows, { h, touch, ask, head, footInset = 0 }) {
  const home = h / 2 + (touch ? 168 : 182), ks = touch ? [1.3, 1.2, 1.1, 1.05, 1] : [1];
  let out = null;
  // (Gaps of 8 or 6 px under the tagline first, then without it, and only then 4 px.)
  const tries = touch ? [[false, TITLE_GAP], [false, 6], [true, TITLE_GAP], [true, 6], [false, 4], [true, 4]] : [[false, TITLE_GAP], [false, 6], [true, TITLE_GAP], [true, 6], [false, 4]];
  for (const [tagless, px] of tries) {
    const over = tagless ? h / 2 + WORDMARK_FOOT : h / 2 + TAGLINE[touch ? 'touch' : 'keys'][1] + fit(23) / 2;
    for (const k of ks) {
      const g = tapUnits(px), L = titleRowsLayout(rows, touch, ask, fit(13), g / k);
      const above = (head ? -L.headAt + fit(11) / 2 : 17) * k, foot = touch ? h - tapUnits(12) - footInset : h - 76 - g;
      const lo = over + g + above, hi = foot - L.bottom * k;
      out = { k, gap: px, tagless, y: Math.min(hi, Math.max(lo, Math.min(home, hi))) };     // (no room at all: kept on the screen)
      if (lo <= hi) return out;
    }
  }
  return out;
}
// The stack for the title as it stands now (titleBase leaves the tagline off when it says so).
function stackNow(w, h) {
  const rows = titleRows(), done = doneText();
  return titleStack(rows, { h, touch: onTouch(), ask: saved.ask, head: !!(done && !saved.confirm) || saved.ask, footInset: safe.b * w / (titleW || w) });
}
// Continue / New game (and, once New game is chosen, the question). Keys and the pad move the filled key between
// the rows; on glass both rows are buttons, the first filled. Each row can be clicked or tapped (src/touch.js).
function titleChoice(c, w, h) {
  const touch = onTouch(), x = Math.max(Math.round(w * .067), Math.round(safe.l * w / (titleW || w)) + 18);
  const done = doneText();
  if (!hasChoice()) {
    if (saved.bad) text(c, 'A saved story could not be read, so this one starts from the beginning.', x, h / 2 + 166, 14, MUTED, 500, 'left', 520);
    else if (done) label(c, done, x, h / 2 + 166, '#e1d6bf', 'left', 520, 11);         // an ending reached (src/checkpoint.js doneInfo)
    return;
  }
  const rows = titleRows();
  // On glass the rows are drawn larger (1.3) for a thumb, and stand between the tagline and the foot of the screen with a
  // real gap above and below (Batch I): on a short phone they shrink a little rather than crowd either.
  const { k, gap, y: y0 } = stackNow(w, h);
  const { noteAt, ys, headAt } = titleRowsLayout(rows, touch, saved.ask, fit(13), tapUnits(gap) / k);
  c.save(); c.translate(x, y0); c.scale(k, k);
  if (saved.ask) label(c, 'ONE THING FIRST  /  HOW DO YOU LIKE TO LEARN?', 0, headAt, '#e1d6bf', 'left', 420, 11);      // New Game's last question (src/checkpoint.js)
  else if (done && !saved.confirm) label(c, done, 0, headAt, '#e1d6bf', 'left', 420, 11);      // an ending reached, over Continue
  // A row's note sits a real gap under its button, and the next row a real gap under the note, whatever the 12 px floor
  // and the Text size make of the note (Batch I: on a phone the floor grew the saved game's line until it touched the
  // CONTINUE button above it and the NEW GAME row below). gap: TITLE_GAP CSS px, in the units of this scaled layer.
  rows.forEach((r, i) => {
    // On glass the first row is filled, except in the question, where the safe answer is.
    // (The question's rows carry a note each: a little closer, so the second clears the strip of keys below.)
    const y = ys[i];
    const on = touch && !saved.confirm ? i === 0 : i === saved.sel, fg = r.danger ? RED : BONE;
    if (on) prompt(c, 0, y, '{CONFIRM}', r.name, fg, INK, RED); else quiet(c, 0, y, r.name, r.danger ? RED : '#fff5dcb8', touch && !saved.confirm ? 0 : Math.sign(i - saved.sel));
    if (r.note) text(c, r.note, 0, y + noteAt, 13, r.danger ? '#ffb4a6' : '#e1d6bf', 500, 'left', 420);
    zone(c, -10, y - 24, 400, r.note ? Math.max(62, noteAt + fit(13) / 2 + 24) : 48, { key: 'title' + (saved.ask ? 'a' : saved.confirm ? 'q' : '') + i, tap() { pickRow(i); } });
  });
  c.restore();
}

const titlePlate = plate();
let titleW = 0;
export function title(c, w, h, time, still, scale, create) {
  // (Drawn under a further scale: the 12 px floor is kept in real CSS px there, review of stream C.)
  return zoomText(Math.min(w / 1152, h / (onTouch() ? 560 : 720)), () => titleBody(c, w, h, time, still, scale, create));
}
function titleBody(c, w, h, time, still, scale, create) {
  // A phone's short screen gets a larger share of the sheet (there is no strip of keys along its foot to fit).
  const z = Math.min(w / 1152, h / (onTouch() ? 560 : 720));
  titleW = w;
  // Keep both axes proportionate on wide and narrow streets.
  c.save(); c.scale(z, z); w /= z; h /= z;
  // Centre the composition on shorter screens.
  titlePlate(c, w, h, scale * z, 2 * G.is3d + +!!G.calm + 4 * device.epoch + 8 * hasChoice() + 16 * !!(hasChoice() && stackNow(w, h).tagless), titleBase, create);
  titleChoice(c, w, h);
  c.translate(w * .765, h * .49);
  // The people still on their way (src/render3d.js peopleBehind): how far along, in the clock's empty lower half.
  if (G.peopleWait != null) label(c, `LOADING PEOPLE  ${Math.floor(G.peopleWait * 100)}%`, 0, 137, BONE, 'center', 300, 11);
  const t = still ? 0 : time % 6;
  // The hand approaches twelve, hesitates on the last second and slips back.
  const sec = t < 2 ? 57 + Math.floor(t) + Math.min(1, (t % 1) * 8) :
    t < 4.9 ? 59 + .14 * Math.pow(Math.sin((t - 2) * Math.PI * 1.35), 8) :
    59 - 2 * Math.min(1, ((t - 4.9) / .55) ** 2);
  // Leave a break at the numerals, like the window of a skeleton hand.
  hand(c, sec, 134, 54, 2.5, RED);
  c.save(); c.rotate(sec * TAU / 60); rect(c, -1.25, -250, 2.5, 55, RED); c.restore();
  dot(c, 0, 0, 11, RED); dot(c, 0, 0, 4, INK);
  c.restore();
}

// The small heading over a wide conversation. Every talk in the City is a conversation (Batch F: a woken sleeper's
// walk-home card was headed with an old registry form's words, left as the fallback for a talk with no card).
export const dialogHead = (d, real) => (real ? 'THE HALL' : d && d.head ? d.head : `CONVERSATION   /   ${Up.city}`);
// Full-width lower third. Nothing in here gates input or advances the conversation.
export function dialog(c, w, h, real) {
  // Between two beats of a long speech (src/ui.js scene beats): no box, only the small action, low on the screen.
  if (G.dialog.pause) { beatPause(c, w, h, real, G.dialog.pause); return; }
  const d = G.dialog, options = d.idx === d.pages.length - 1 && d.options;
  const n = options ? Math.min(9, options.length) : 0;
  const color = real ? ICE : BONE, dim = real ? MUTED : '#e1d6bf', accent = real ? MUTED : RED;
  // Short choices can sit beside the speaker. The longer arguments in a
  // persuasion menu get the full measure, including room for a reason.
  // Reasons for locked choices need their own room. On a narrow
  // window use the width below the speaker, even for short labels.
  const touch = onTouch(), compact = touch || w < 960 || h < 540;
  const split = !compact && n >= 4 && n <= 6 && options.every(shortChoice);
  const width = Math.min(split ? 1180 : 990, w - 106), x = (w - width) / 2, right = x + width;
  const size = compact ? 18 : split || n > 6 ? 20 : 23;
  const measure = split ? width * .40 : width;
  const lines = wrap(c, d.pages[d.idx], measure, size, 400, SERIF, true);
  // The line under the name belongs to the one it describes (a sleeper's patience and doubt): on a page someone else
  // says (Iris, Ruth, a neighbour) it is left off, not shown under the wrong name.
  const own = !d.speakers || !d.speakers[d.idx] || d.speakers[d.idx] === d.speaker;
  const sub = own ? marks(d.sub) : '';
  const sublines = split && sub ? wrap(c, sub, measure, 14) : null;
  // Under a finger a choice needs more room than under a number key.
  let step = touch ? (n > 6 ? 33 : n > 4 ? 38 : 44) : n > 6 ? 27 : compact ? 30 : n > 4 ? 32 : 36;
  const lh = size + 6;
  // A conversation with a sleeper carries its card: the three ways in and the doubt so far (src/persuade.js card).
  // A lesson on (src/lessons.js talkLesson): one more short line under it, the teacher's, in the lessons' gold.
  const cardH = d.card && n ? (compact ? 48 : 56) + (d.card.lesson ? 20 : 0) : 0;
  // Under a finger, 44 CSS px a choice where the panel has the room (Batch H stream C: 36 px at 568x320).
  if (touch && n && !split) step = Math.max(step, Math.min(tapUnits(), (h - 100 - cardH - lines.length * lh) / n));
  const height = split ? Math.max(58 + n * step, 108 + cardH + lines.length * lh + (sublines?.length || 0) * 18)
    : 96 + cardH + lines.length * lh + (n ? n * step : 32);
  let y = h - height;
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, y + safe.t, '#080b0c46');
  rect(c, -safe.l, y, w + safe.l + safe.r, height + safe.b, real ? '#080e14fa' : '#151714f7');
  line(c, -safe.l, y, w + safe.r, y, '#fff5dc44');
  rect(c, x, y - 2, 64, 4, accent);
  for (let i = 0; i < 21; i++) rect(c, right - i * 6, y, 1, i % 5 ? 5 : 12, dim);
  const start = y;
  if (split) {
    label(c, dialogHead(d, real), x, y + 27, dim, 'left', measure, 10);
    line(c, x + measure + 20, y + 28, x + measure + 20, h - 28, '#fff5dc44');
  }
  y += split ? 63 : 34;
  const name = ((d.speakers && d.speakers[d.idx]) || d.speaker).toUpperCase();      // a scene can change speaker page by page
  text(c, name, x, y, 25, color, 700, 'left', width * .4);
  const offset = Math.min(width * .4, c.measureText(name).width) + 20;
  if (sub && !split) text(c, sub, x + offset, y + 2, 14, dim, 500, 'left', width - offset - 92);
  if (d.pages.length > 1) text(c, pad(d.idx + 1) + ' / ' + pad(d.pages.length), x + measure, y + 2, 13, dim, 500, 'right', 90, MONO);
  if (sublines) {
    for (const row of sublines) { y += 18; text(c, row, x, y + 7, 14, dim); }
  }
  if (cardH) { card(c, d.card, x, y + 30, Math.min(measure, 520), cardH - 18 - (d.card.lesson ? 20 : 0), color, dim, accent, compact); y += cardH; }
  y += 39;
  for (const row of lines) { text(c, row, x, y, size, color, 400, 'left', measure, SERIF); y += lh; }
  if (!n) {
    label(c, pick('{NEXT}   CONTINUE', '{NEXT}   CONTINUE', 'TAP TO CONTINUE'), right, h - 34, color, 'right', 200, 13);
    // A page read before (src/readpages.js): it can be skipped, with every read page after it (Batch I).
    if (canSkip(d)) {
      label(c, pick('{SKIP}   SKIP · ALREADY READ', '{SKIP}   SKIP · ALREADY READ', 'SKIP · ALREADY READ'), x, h - 34, dim, 'left', 260, 12);
      if (touch) zone(c, x - 12, h - 34 - Math.max(44, tapUnits()) / 2, 260, Math.max(44, tapUnits()), { key: 'skip', tap() { pressed.add('KeyZ'); } });
    }
    return;
  }
  // Without number keys, a marker is moved down the list and the choice confirmed.
  // On glass a choice's first moment (CHOICE_SURE) takes a tap only as a mark (d.lit): the rows stand a little back so
  // the player sees it was a mark, and a second tap on that row, or a press held a beat, takes it (Batch J review: a
  // finger tapping through the pages, or a double tap on Interact, must not choose). The mouse lights the row under it.
  const young = touch && !d.locked && (d.shown == null || performance.now() - d.shown < CHOICE_SURE);
  const chosen = onPad() ? d.sel ?? -1 : touch && (d.touching || d.lit != null) ? d.sel ?? -1 : !touch && d.hover != null ? d.hover : -1;      // (the mouse's row: src/touch.js mouseHover)
  if (touch && !d.locked) {
    // A finger takes a choice directly; this is the way out without choosing (a locked scene has none).
    const lx = right - (d.pages.length > 1 ? 150 : 44);
    drawIcon(c, 'TX', lx + 30, start + 35, 9, dim); label(c, 'LEAVE', lx + 14, start + 36, dim, 'right', 80, 12);
    zone(c, lx - 60, start + 8, 104, Math.max(50, tapUnits()), { key: 'leave', tap() { pressed.add('Escape'); } });
  }
  if (onPad()) label(c, '{NAV}  CHOOSE     {CONFIRM}  SELECT', right - (d.pages.length > 1 && !split ? 104 : 0), start + (split ? 27 : 35), dim, 'right', 320, 10);
  const left = split ? x + measure + 42 : x;
  y = split ? start + (height - step * (n - 1)) / 2 : y + step / 2 - 2;
  for (let i = 0; i < n; i++, y += step) {
    const o = options[i], disabled = o.disabled;
    const note = marks(o.note || (disabled ? o.label === 'Give 2 coins' ? 'you are short' : 'unavailable' : ''));
    line(c, left, y - step / 2, right, y - step / 2, '#fff5dc33');
    if (i === chosen) { rect(c, left - 12, y - step / 2 + 1, right - left + 12, step - 1, '#fff5dc1c'); rect(c, left - 12, y - step / 2 + 1, 4, step - 1, accent); }
    else if (o.lesson && !disabled) rect(c, left - 12, y - step / 2 + 3, 3, step - 5, GOLD);       // the row the lesson points at
    if (disabled) line(c, left + 1, y + 10, left + 21, y - 10, dim, 1);
    else rect(c, left, y - 10, 22, 20, color);
    text(c, i + 1, left + 11, y + 1, 14, disabled ? dim : DARK, 700, 'center');
    let space = 0;
    if (note) {
      const noteWidth = (right-left-38)*.48;
      text(c, note, right, y, 14, disabled && !real ? '#ffb29a' : dim, 500, 'right', noteWidth);
      space = Math.min(noteWidth, c.measureText(note).width) + 20;
    }
    if (young && i !== chosen) c.globalAlpha = .62;
    text(c, o.label, left + 38, y, 16, disabled ? '#b0afa6' : color, disabled ? 400 : 600, 'left', right - left - space - 38);
    c.globalAlpha = 1;
    const row = i;
    zone(c, left - 12, y - step / 2, right - left + 24, step, { key: 'choice' + i,
      over() { if (!disabled) { d.sel = row; d.touching = true; } },
      // how (from src/touch.js): fresh, pressed and lifted on this row with the choices already up; held, for how long.
      // In the first moment a tap only marks the row, unless it is the second on a marked row or was held a beat;
      // that one is taken at once (src/ui.js updateDialog lets d.fresh past its own wait). After it, a tap takes it.
      tap(how) {
        if (disabled) return;
        d.sel = row;
        if (how && (d.shown == null || performance.now() - d.shown < CHOICE_SURE)) {
          if (!(how.fresh && (how.held >= CHOICE_HOLD || d.lit === row))) { d.lit = row; return; }
          d.fresh = row;
        }
        d.lit = null; pressed.add('NavOk');
      } });
  }
}
const shortChoice = option => option.label.length < 45;
export const CHOICE_SURE = 600, CHOICE_HOLD = 120;   // ms: a choice's first moment on glass; a press held this long is meant
function beatPause(c, w, h, real, pz) {
  const width = Math.min(760, w - 106);
  shadow(c, w / 2, h - 70, width, 60);
  text(c, pz.text, w / 2, h - 70, 18, real ? ICE : BONE, 'italic 400', 'center', width, SERIF);
}

// The card: DOUBT n/3, then WORDS, PROOF and TRUST, each lit once it has given its mark, with what it still needs.
function card(c, k, x, y, width, h, color, dim, accent, compact) {
  const lead = compact ? 64 : 78, each = (width - lead) / 3;
  label(c, 'DOUBT', x, y + 4, dim, 'left', lead, 10);
  text(c, k.doubt + ' / 3', x, y + h - 9, compact ? 17 : 19, k.doubt >= 3 ? accent : color, 700, 'left', lead - 8);
  k.slots.forEach((s, i) => {
    const X = x + lead + i * each, w = each - 6;
    if (s.done) rect(c, X, y - 4, w, h, color);
    else { c.strokeStyle = dim; c.lineWidth = 1; c.strokeRect(X + .5, y - 3.5, w - 1, h - 1); }
    const fg = s.done ? DARK : color;
    label(c, (s.done ? '✓ ' : '') + s.k, X + 8, y + 6, s.done ? DARK : dim, 'left', w - 14, 10);
    text(c, s.done ? 'done' : marks(s.note), X + 8, y + h - 12, compact ? 12 : 13, fg, 600, 'left', w - 14);
    if (k.lesson && k.lesson.slot === i && !s.done) { c.strokeStyle = GOLD; c.lineWidth = 2; c.strokeRect(X - .5, y - 4.5, w + 1, h + 1); }
  });
  // The lesson's line: who is teaching, and what to try (one line, never more).
  if (k.lesson) text(c, `${k.lesson.who}  \u00B7  ${k.lesson.text}`, x, y + h + 12, compact ? 12 : 13, GOLD, 'italic 500', 'left', Math.max(width, 560), SERIF);
}
// The lessons' guidance colour (gold: never green, which is the story's goal, nor red, which is danger).
const GOLD = '#ffd27a';

// The ending is measured before it is drawn: the words shrink a step at a time until they fit above the footer and
// the restart button, and an ending still too long is turned in pages (Enter, A or a tap on NEXT). The footer and
// RETURN TO TITLE are always on screen.
// The ending's way out: back to the title, where Continue, New Game and its confirm are (Batch J: it said START AGAIN
// and then the title offered Continue).
export const RESTART_WORD = 'RETURN TO TITLE';
const TIERS = [[20, 27, 12], [18, 24, 9], [16, 21, 7], [15, 19, 5]];
const HEAD = 173;                                      // from the top line to the first line of the words
export function endingLayout(c, o, w, h, touch = onTouch()) {
  const width = Math.min(w * .7, 880), foot = touch ? 132 : 112, room = h - 46 - HEAD - foot;      // the tally reaches 20 above the top line
  const rows = s => o.lines.map(p => wrap(c, p, width, s, 400, SERIF));
  const tall = (r, lh, gap) => r.reduce((n, p) => n + p.length * lh + gap, 0);
  let tier = TIERS[TIERS.length - 1], all = null;
  // On a phone the type never steps down: it is already small there, so a long ending turns in pages instead.
  const tiers = touch ? TIERS.slice(0, 1) : TIERS;
  if (touch) tier = TIERS[0];
  for (const t of tiers) { const r = rows(t[0]); if (tall(r, t[1], t[2]) <= room) { tier = t; all = r; break; } }
  const [size, lh, gap] = tier;
  all = all || rows(size);
  // Pages: whole paragraphs while they fit; a paragraph longer than a page is cut by lines.
  const pages = [[]];
  let used = 0;
  for (const p of all) {
    for (let i = 0; i < p.length; i++) {
      if (used + lh > room && pages[pages.length - 1].length) { pages.push([]); used = 0; }
      pages[pages.length - 1].push({ row: p[i], gap: i === p.length - 1 });
      used += lh + (i === p.length - 1 ? gap : 0);
    }
  }
  const height = Math.max(...pages.map(pg => pg.reduce((n, r) => n + lh + (r.gap ? gap : 0), 0)));
  const top = Math.max(32, Math.min(h / 2 - 208, h - 16 - foot - HEAD - height));
  return { size, lh, gap, pages, width, top, foot };
}
export function ending(c, w, h) {
  const o = G.over, fg = o.win ? INK : ICE, bg = o.win ? BONE : DARK, accent = o.win ? RUST : MUTED;
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, bg);
  const x = w * .09, touch = onTouch(), L = endingLayout(c, o, w, h, touch), width = L.width;
  const n = L.pages.length, at = ((o.page | 0) % n + n) % n;
  // The pages go round: on the last one the same button takes you back to the first, and says so.
  const turnWord = at === n - 1 ? 'FIRST PAGE' : 'NEXT PAGE';
  let y = L.top;
  tally(c, x + 2, y, G.woken, Math.max(G.goal, G.woken), accent, 8, 27);
  label(c, `${Up.city}   /   ${Up.district}`, x + 30 + Math.max(G.goal, G.woken) * 8, y, fg, 'left', 4096, onTouch() ? 16 : 11);
  label(c, o.win ? '04:11 PM' : '04:10 PM', w - x, y, fg, 'right', 200, onTouch() ? 16 : 11);      // the clock moved, or it did not
  text(c, o.title, x - 3, y + 78, 56, fg, 300, 'left', width);
  line(c, x, y + 129, w - x, y + 129, fg);
  for (let i = 0; i <= 60; i++) {
    rect(c, w - x - i * 4, y + 129, 1, i % 5 ? 5 : 12, fg);
  }
  y += HEAD;
  for (const r of L.pages[at]) { text(c, r.row, x, y, L.size, fg, 400, 'left', width, SERIF); y += L.lh + (r.gap ? L.gap : 0); }
  if (n > 1) label(c, (at + 1) + ' / ' + n, w - x, y - L.lh / 2, fg, 'right', 120, 11);
  const silent = Array.isArray(G.story?.silent) ? G.story.silent.length : 0;
  const fy = Math.min(y + 10, h - L.foot + 10);
  text(c, footer(G.woken, G.pop, silent, Math.floor(G.t / 60)), x, fy, touch ? 20 : 15, fg);
  o.footY = fy;
  if (!touch) {
    o.restartY = fy + 66;
    const end = prompt(c, x, fy + 66, '{RESTART}', RESTART_WORD, fg, bg, accent);
    o.restartEnd = end; o.nextX = Math.max(x + 360, end + 40);           // (RETURN TO TITLE is longer than START AGAIN was: Batch J review)
    if (n > 1) prompt(c, o.nextX, fy + 66, '{ENDPAGE}', turnWord, fg, bg, accent);
    return;
  }
  // Only the button itself starts again: a stray thumb on the page does not throw the ending away.
  const ry = Math.min(fy + 74, h - 30);
  o.restartY = ry;
  c.save(); c.translate(x, ry); c.scale(1.5, 1.5);
  const end = prompt(c, 0, 0, '{RESTART}', RESTART_WORD, fg, bg, accent), nx = Math.max(360, end + 40);
  zone(c, -8, -24, Math.min(nx - 30, Math.max(330, end + 16)), 48, { key: 'restart', tap() { pressed.add('KeyR'); } });
  if (n > 1) { label(c, turnWord + (at === n - 1 ? '  ‹' : '  ›'), nx, 0, fg, 'left', 200, 15); zone(c, nx - 20, -24, 200, 48, { key: 'endnext', tap() { o.page = (o.page | 0) + 1; } }); }
  c.restore();
}

// The pad went away in the middle of play. The world waits underneath.
export function padLost(c, w, h) {
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, '#080b0cc4');
  const x = w / 2, y = h / 2;
  tally(c, x - 12, y - 62, 0, 5, BONE, 6, 22);
  text(c, 'Controller disconnected', x, y - 14, 34, BONE, 300, 'center', w - 60, FACE);
  text(c, 'Everything is waiting for you.', x, y + 26, 17, BONE, 'italic 400', 'center', w - 60, SERIF);
  label(c, 'RECONNECT IT AND PRESS A BUTTON   /   ' + (globalThis.navigator?.maxTouchPoints > 0 ? 'OR TOUCH THE SCREEN TO CARRY ON WITHOUT IT' : 'OR ANY KEY TO CARRY ON AT THE KEYBOARD'), x, y + 66, BONE, 'center', w - 60, 11);
}

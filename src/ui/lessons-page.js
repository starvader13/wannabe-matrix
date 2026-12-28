// The LESSONS page: the field notes' first page once a lesson has been met (lessons-design §3.5, §5.4.5). Ruth's
// chalk on a slate, in the lesson card's manner (src/ui/lesson.js): each lesson met so far with its chalk grade, how it
// stands (learned / skipped: replay any time / not yet), REPLAY, and its Trial or Bet with the best grade.
//
//    4  READ THE SHOULDER          |||    REPLAY     TRIAL  THREE WITHOUT A MARK   ||
//       Learned with Ruth
//
// Keys: up and down choose a stop (a REPLAY or a TRIAL), Enter takes it; the pad: the D-pad and A; glass: a tap.
// A stop that cannot be taken now says why under its row (dim, not red: red is danger). Drawn every frame, over the
// notes' cached paper (src/ui/reference.js), because it is chosen from.
import { G } from '../state.js';
import { device } from '../input.js';
import { onTouch } from '../prompts.js';
import { lessonsPage, pageItems, pageAct, MS } from '../mastery.js';
import { PAGE } from '../script/mastery.js';
import { zone } from './zones.js';
import { BONE, text, label, tally, rect, line, fit, tapUnits } from './paint.js';

const SLATE = '#1d2427', SLATE_EDGE = '#3a4447', DIM = '#e1d6bfaa', FAINT = '#e1d6bf55', GOLD = '#ffd27a';
// Inside the gold box (Batch I: on a phone the best-grade chalk and its word touched the box's line, the 12 px floor having
// grown the lettering past the room the box was cut for): every side keeps BOX_AIR CSS px clear between the line's inner
// edge and anything in it, the chalk's dark edge (EDGE, either side of a stroke) included.
export const BOX_AIR = 6;
const LINE = 2, EDGE = 2.25;
// The room a Trial stop needs, in this frame's units: its line, the air, the Trial's name, a gap, the chalk row.
const SUB_GAP = 3;
export function stopNeeds() {
  const air = tapUnits(BOX_AIR);
  return LINE + 2 * air + fit(10) + SUB_GAP + Math.max(fit(10), CHALK);
}
const CHALK = 10;             // the best grade's strokes, tall
const byDevice = v => (device.kind === 'pad' ? v[1] : device.kind === 'touch' ? v[2] : v[0]);

// The geometry the notes use (src/ui/reference.js draw): the page's margin, where writing starts and stops.
export function pageBox(w, h) {
  const touch = onTouch(), small = h < 540;
  const margin = Math.round(w * 0.039), top = small ? 82 : 111, floor = h - (touch ? 44 : 56);
  return { x: margin, y: top - 14, w: w - 2 * margin, h: floor - top + 10, touch, small };
}
// A row: the old heights, or taller where the lettering (the floor, the Text size) needs it for a Trial stop and its air.
export const ROW_PAD = 3;     // between a row's rule and a stop's box
export const rowHeight = (touch, small) => Math.max(touch ? 46 : small ? 36 : 42, Math.ceil(stopNeeds() + 2 * ROW_PAD));

export function drawLessonsPage(c, w, h) {
  const b = pageBox(w, h), rows = lessonsPage(), items = pageItems(rows);
  const sel = items.length && MS.sel >= 0 ? Math.min(items.length - 1, MS.sel) : -1;      // (none chosen yet: -1)
  const cur = items[sel];
  // The slate.
  rect(c, b.x, b.y, b.w, b.h, SLATE);
  c.strokeStyle = SLATE_EDGE; c.lineWidth = 1; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  const X = b.x + 14, W = b.w - 28;
  let y = b.y + 22;
  label(c, PAGE.head, X, y, BONE, 'left', W * 0.4, 12);
  label(c, byDevice(PAGE.keys), X + W, y, DIM, 'right', W * 0.58, 10);
  y += 16;
  line(c, X, y, X + W, y, FAINT);
  if (!rows.length) { text(c, PAGE.empty, X, y + 26, 14, DIM, 400, 'left', W); return; }
  const rh = rowHeight(b.touch, b.small), room = Math.max(1, Math.floor((b.y + b.h - y - 6) / rh));
  // Keep the chosen row in view (a long list scrolls with the choice).
  const at = cur ? rows.indexOf(cur.row) : 0;
  const first = Math.max(0, Math.min(rows.length - room, at - Math.floor(room / 2)));
  const narrow = W < 560;
  const col = { n: X + 2, title: X + 30, grade: X + W * (narrow ? 0.4 : 0.42), replay: X + W * (narrow ? 0.5 : 0.52), trial: X + W * (narrow ? 0.68 : 0.68) };
  const rw = W * (narrow ? 0.16 : 0.14), tw = X + W - col.trial;
  for (let i = first; i < Math.min(rows.length, first + room); i++) {
    const r = rows[i], top = y + (i - first) * rh, mid = top + rh / 2;
    const mine = cur && cur.row === r;
    const msg = MS.msg && MS.msg.id === r.id ? MS.msg : null;
    const why = mine && cur.why ? cur.why : msg ? msg.text : '';
    if (r.n) label(c, String(r.n), col.n, mid - 6, DIM, 'left', 24, 11);      // (a micro-lesson has no number)
    text(c, r.title.toUpperCase(), col.title, mid - 7, b.small ? 13 : 14, BONE, 700, 'left', col.grade - col.title - 12);
    text(c, why ? 'Not now: ' + why : r.word, col.title, mid + 9, 11, why ? GOLD : DIM, why ? 'italic 500' : 400, 'left', col.replay - col.title - 12);
    // The lesson's own chalk grade: one to three strokes (none yet: three short feet).
    tally(c, col.grade, mid - 1, r.grade, 3, BONE, 6, 13);
    const pad = Math.min(6, (rh - stopNeeds()) / 2);      // (the box as before, closer to the rules only when it must be)
    if (r.replay) stop(c, items, r, 'replay', col.replay, top + pad, rw, rh - 2 * pad, PAGE.replay, '', 0, mine && cur.what === 'replay', !!r.replay.why);
    else text(c, PAGE.story, col.replay, mid + 4, 10, FAINT, 'italic 400', 'left', rw + 20);
    if (r.trial) {
      const head = (r.trial.kind === 'bet' ? PAGE.bet : PAGE.trial) + '  ' + r.trial.title.toUpperCase();
      stop(c, items, r, 'trial', col.trial, top + pad, tw, rh - 2 * pad, head, r.trial.armed ? PAGE.armed : r.trial.best ? PAGE.best : PAGE.untried, r.trial.best, mine && cur.what === 'trial', !!r.trial.why && !r.trial.armed);
    }
    line(c, X, top + rh, X + W, top + rh, '#e1d6bf1c');
  }
  // More above or below: a small chalk arrow.
  if (first > 0) label(c, '▲', X + W, y + 12, DIM, 'right', 20, 9);
  if (first + room < rows.length) label(c, '▼', X + W, b.y + b.h - 10, DIM, 'right', 20, 9);
}

// One stop: REPLAY, or the Trial (its name, and under it the best grade in chalk). Gold edge when chosen; dim when it
// cannot be taken now. A finger takes it with a tap.
function stop(c, items, r, what, x, y, w, hgt, head, sub, best, chosen, off) {
  const ink = off ? DIM : BONE;
  if (chosen) { c.strokeStyle = GOLD; c.lineWidth = 2; c.strokeRect(x - 6, y, w, hgt); }
  if (!sub) label(c, head, x + w / 2 - 6, y + hgt / 2 + 1, chosen && !off ? GOLD : ink, 'center', w - 12, 11);
  else {
    // The box is x - 6 to x - 6 + w across, y to y + hgt down, its line LINE wide on that edge. Inside it: the air, then the
    // name at the top and the chalk row at the foot, each from its own drawn size; the rest of the room between them.
    const air = tapUnits(BOX_AIR), inL = x - 6 + LINE / 2 + air, inR = x - 6 + w - LINE / 2 - air;
    const inT = y + LINE / 2 + air, inB = y + hgt - LINE / 2 - air, hh = fit(10), sh = Math.max(fit(10), CHALK);
    const hy = inT + hh / 2, sy = Math.max(inB - sh / 2, hy + hh / 2 + SUB_GAP + sh / 2);
    label(c, head, inL, hy, chosen && !off ? GOLD : ink, 'left', inR - inL, 10);
    const cx = inL + EDGE;                              // the first stroke, its dark edge on the air's line
    c.save(); c.lineCap = 'butt';                       // (square ends: a round cap would reach past the strokes' ends)
    if (best) tally(c, cx, sy, best, 3, ink, 6, CHALK);
    c.restore();
    const tx = best ? cx + 2 * 6 + EDGE + 8 : inL;
    text(c, sub, tx, sy, 10, DIM, 400, 'left', Math.max(10, inR - tx));
  }
  const k = items.findIndex(it => it.row === r && it.what === what);
  zone(c, x - 8, y - 4, w + 4, hgt + 8, { key: 'lesson-' + r.id + '-' + what, tap() { MS.sel = k; pageAct(items[k]); } });
}

// The touch screen. Fingers come in as a source (src/input.js), exactly as the gamepad does: a thumb on the stick
// side is the stick, a drag on the other side turns the camera, and the buttons drawn under the other thumb hold
// the keyboard's own codes. Nothing else in the game knows there is no keyboard.
// What is on screen depends on where the player is and what she can do yet: two buttons on the first afternoon,
// the whole cluster once Shades come, Argus's calls behind one button. Menus and conversations are touched directly:
// whatever draws a row says where it is (src/ui/zones.js) and a finger on it is that row.
import { urlParam } from './env.js';
import { G, roleCount } from './state.js';
import { addSource, device, useDevice, look, onForget, choicesUp } from './input.js';
import { context } from './pad.js';
import { getSetting, lookScale, lookFlip, recall, keep } from './settings.js';
import { view, onView, watchView } from './view.js';
import { zoneAt } from './ui/zones.js';
import { openMap } from './ui/map.js';
import { hackRows, kindOf } from './hacks.js';
import { openPause } from './ui/menu.js';
import { hasChoice } from './checkpoint.js';
import { Up, Cap } from './names.js';
import { whyNot, whyNotBack, hallOpen, canSit } from './switching.js';
import { hall } from './hall.js';

// The feel, in one place. Lengths in screen pixels at size 1, times in seconds.
export const TOUCH = {
  stick: 56, dead: .14,                       // the stick's ring, and the slack at its centre
  run: 1.34, runOff: 1.1,                     // pushed this far past the ring she runs; back inside this, she stops running
  follow: 1.8,                                // pulled further than this, the ring is dragged along under the thumb
  yaw: .0058, pitch: .0038,                   // radians of camera for each pixel dragged
  tap: 14, tapFor: .4, swipe: 54,             // a tap moves less than this and is shorter than this; a swipe travels this far
  grow: 10,                                   // a thumb is not a point: a near miss still presses
  fanFor: 5,                                  // Argus's calls fold away again after this long untouched
  settle: .25,                                // a list cell just come (or changed under the thumb) takes no tap for this long
  listWide: 1.32,                             // the unfolded column, in pills, where it fits clear of every fight button;
                                              // where it does not, it is one pill wide (the hacks then drop their box)
  again: .32, near: 70,                       // a second tap on the stick side this soon, this close, locks the run on (or lets it go)
  learn: 4, intro: 3,                       // a button's name fades once it has been used this often; a new button is shown off this long
};

// Offsets from the corner under the acting thumb: [from the side, from the bottom, radius].
// The strike is under the thumb, three more a short reach from it, and the rest in an outer arc. Nothing sits
// low and far in: that strip is where Lethe and Argus are read. Under each there is a band for its name.
// Batch H stream C (owner, 2026-12-26: keep the middle of the screen clear): Stop is at the top of the outer arc, in the
// corner of the acting edge where Max's calls were (they take its old place), and MAX is up in the top band beside the
// mini-map (maxSpot), so no button sits in the middle third of the screen, over Iris.
const SPOT = {
  strike: [50, 58, 36], dodge: [132, 50, 29], kick: [118, 132, 29], focus: [42, 150, 29],
  use: [179, 112, 29], stop: [26, 232, 25], shoot: [86, 226, 25], tick: [152, 208, 25],
  swap: [50, 58, 30],
};
// The middle of the screen no button may enter, as a share of its width either side of the centre (0.175: the middle
// 35%, where Iris and whoever she fights stand).
export const MIDDLE = .175;
const PILL = [150, 44];                       // Argus's calls and his offer: wide enough to read what they do

const src = addSource('touch');
const points = new Map();                     // finger id -> what that finger is doing
// What is on screen now: read by src/ui/touchpad.js to draw it.
export const pad = {
  on: false, w: 0, h: 0, size: 1, place: 1, lefty: false, ctx: 'title', fan: false, fanT: 0, page: 0, away: [], shape: null, corner: 0, winded: false, fight: false, mapW: 0,
  safe: { l: 0, r: 0, t: 0, b: 0 },
  stick: { on: false, bx: 0, by: 0, x: 0, y: 0, len: 0, run: false, lock: false, r: TOUCH.stick, restX: 0, restY: 0 },
  buttons: [],
};
let onFirst = null, lastT = 0, lastCtx = '', seen = null, wired = false;
let clock = 0, lastTap = null;                // seconds of play the pad has seen; the last quick tap on the stick side

/* ---------- names under the buttons ---------- */

// Every button wears its name until the player has used it a few times; a button that has just been unlocked is
// shown off for a few seconds first. Both are remembered between visits. 'Keep button names' in Settings holds them.
const NAMES = { dodge: 'DODGE', strike: 'STRIKE', kick: 'KICK', focus: 'FOCUS', shoot: 'SHOOT', stop: 'STOP', tick: 'HACKS', swap: 'IRIS', max: Up.max };
export const PLATES = NAMES;                  // (what a hint may call a button: tests/uxI-msg.test.mjs)
let met = null, used = null;
const intro = new Map(), fade = new Map();
let introT = 0;
function memory() {
  if (met) return;
  met = new Set((recall('touchMet') || '').split(',').filter(Boolean));
  used = {};
  try { Object.assign(used, JSON.parse(recall('touchUsed') || '{}')); } catch (e) { /* nothing kept */ }
}
function count(id) {
  memory();
  if (!NAMES[id] || (used[id] || 0) >= TOUCH.learn) return;
  used[id] = (used[id] || 0) + 1; keep('touchUsed', JSON.stringify(used));
}
// name: what is written under it. show: how visible that is, 0 to 1. fresh: 1 fading to 0 while it is being shown off.
function wear(b) {
  const name = NAMES[b.id];
  if (!name) return;
  memory();
  // (Given several at once, they are shown off one after another, not in a chorus.)
  if (!met.has(b.id)) { met.add(b.id); keep('touchMet', [...met].join(',')); introT = Math.max(clock, introT); intro.set(b.id, introT); introT += TOUCH.intro; }
  const t0 = intro.get(b.id), age = t0 == null ? Infinity : clock - t0;
  b.name = b.id === 'dodge' && b.icon === 'TLEAP' ? 'LEAP' : name;
  b.fresh = age >= 0 && age < TOUCH.intro ? 1 - age / TOUCH.intro : 0;
  // In a fight the cluster is not a page of names (Batch H stream C): only the button a lesson is pointing at, one
  // just given, and any not yet pressed once keep theirs; the rest come back when it is over, until learned.
  const n = used[b.id] || 0, fightQuiet = pad.fight && n > 0 && spotlit() !== b.id;
  b.want = getSetting('touchLabels') || b.fresh > 0 || (n < TOUCH.learn && !fightQuiet) ? 1 : 0;
  b.show = fade.get(b.id) ?? b.want;
}
// Where a button's name is written: a small plate just under it. Never under 12 CSS pixels (Batch H stream C: they
// were 10), and as large again as the player's Text size asks.
export function nameAt(b) {
  const size = Math.min(15, 12 * Math.max(1, getSetting('textSize'))), w = b.name.length * size * .74 + 10, h = size + 4;
  return { x: b.x - w / 2, y: b.y + b.r + 3, w, h, size };
}
// What the interact button will do, written beside it (src/ui/touchpad.js caption): its plate, in screen pixels. The
// world's labels and the subtitles keep off it (src/ui/field.js thumbBoxes, src/ui/notices.js), so it is worked out
// here, once, for all three. MAX's reason (it is up in the top band) goes under it instead of beside it.
let measurer;
const CAPW = new Map();
function capWidth(str, size) {
  const key = size + '|' + str;
  let v = CAPW.get(key);
  if (v != null) return v;
  if (measurer === undefined) {
    measurer = null;
    try {
      const cv = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(4, 4) : globalThis.document?.createElement?.('canvas');
      measurer = cv?.getContext?.('2d') || null;
    } catch (e) { measurer = null; }
  }
  if (measurer) { measurer.font = '600 ' + size + 'px "Helvetica Neue", Helvetica, Arial, sans-serif'; v = measurer.measureText(str).width; }
  else v = str.length * size * .56;                       // (no canvas here, as in a test: Helvetica's average letter)
  if (CAPW.size > 64) CAPW.clear();
  CAPW.set(key, v);
  return v;
}
export function captionAt(b) {
  const s = pad.size, size = Math.max(14, 14 * s) * Math.max(1, Math.min(1.15, getSetting('textSize'))), dir = pad.lefty ? 1 : -1;
  const str = String(b.label || '');
  if (b.id === 'max') {
    const tw = Math.min(200 * s, capWidth(str, size)), w = tw + 22 * s, h = 30 * s, below = b.y + b.r + 3 + (b.name ? nameAt(b).h + 3 : 0);
    // Under MAX, kept off the mini-map beside it (it reaches inward instead: the objective keeps clear of it, src/ui.js).
    const m = mapBox();
    let x = b.x - w / 2;
    if (pad.lefty) x = Math.max(x, m.x + m.w + 2); else x = Math.min(x, m.x - 2 - w);
    x = Math.min(pad.w - pad.safe.r - 4 - w, Math.max(pad.safe.l + 4, x));
    return { x, y: below, w, h, tw, size, cx: x + w / 2, cy: below + h / 2 };
  }
  const max = Math.min(230 * s, Math.max(90, pad.lefty ? pad.w - b.x - b.r - 30 : b.x - b.r - 30));
  const tw = Math.min(max, capWidth(str, size)), w = tw + 22 * s, h = 30 * s;
  const x = dir < 0 ? b.x - b.r - 8 * s - w : b.x + b.r + 8 * s;
  return { x, y: b.y - h / 2, w, h, tw, size, cx: x + w / 2, cy: b.y };
}
// The HUD's unit (src/ui.js drawHUD, on the street) and the mini-map's place on a phone (src/ui/map.js miniMap), in
// screen pixels: MAX sits beside it.
export const hudUnit = (w = pad.w, h = pad.h) => Math.min(w / 640, h / 380, Math.max(1, Math.min(w / 1280, h / 720)));
export const MINI = 92;                       // src/ui/map.js SIZES.touch
export function mapBox() {
  const u = hudUnit(), sf = pad.safe, ms = Math.max(1, Math.min(pad.size, 1.15)), r = 22 * ms, gap = 4;
  // As wide as it always was, unless MAX beside it would then reach into the middle of the screen (the smallest phones
  // at the larger button sizes): then a little narrower, never under 64 units.
  const room = pad.lefty ? pad.w * (.5 - MIDDLE) - 1 - 2 * r - gap - (sf.l + pad.corner + 2 * u)
    : (pad.w - sf.r - pad.corner - 2 * u) - gap - 2 * r - pad.w * (.5 + MIDDLE) - 1;
  const mw = Math.max(64 * u, Math.min(MINI * u, room)), mh = mw * 1760 / 2496;      // (src/world.js PH / PW)
  const x = pad.lefty ? sf.l + pad.corner + 2 * u : pad.w - sf.r - pad.corner - 2 * u - mw, y = sf.t + 18 * u;
  return { x, y, w: mw, h: mh, u, gap, r };
}
// MAX: in the top band, on the inner side of the mini-map, level with the menu button. One tap from the street and
// out of the middle of the screen (owner, 2026-12-26).
function maxSpot() {
  const m = mapBox();
  pad.mapW = m.w;
  AT.r = m.r; AT.w = AT.h = undefined;
  AT.x = pad.lefty ? m.x + m.w + m.gap + m.r : m.x - m.gap - m.r;
  AT.y = pad.safe.t + 8 + 22 * Math.max(1, Math.min(pad.size, 1.15));
  return AT;
}
export const touchState = () => ({ source: src, points, pad });

/* ---------- what is on screen ---------- */

// The cluster is laid out at the size the player chose, or as large as this screen has room for under the map,
// whichever is smaller: a short phone cannot hold it at 130%. The buttons nearest the thumb may still grow a little
// past that, because there is slack between them.
// (spot and pill answer in the same scratch object each time, and each button is the same object from frame to
// frame, wiped and filled again: the layout runs every frame and should leave nothing behind to be swept up.)
const AT = { x: 0, y: 0, r: 0, w: undefined, h: undefined }, pool = new Map();
const BLANK = { compact: undefined, code: undefined, big: undefined, charge: undefined, label: undefined, lit: undefined, dim: undefined, level: undefined, count: undefined, wait: undefined,
  secs: undefined, pill: undefined, n: undefined, cost: undefined, left: undefined, urgent: undefined, name: undefined, fresh: undefined, want: undefined, show: undefined };
function spot(name) {
  const [ox, oy, r] = SPOT[name], s = pad.place, sf = pad.safe;
  AT.x = pad.lefty ? sf.l + 8 + ox * s : pad.w - sf.r - 8 - ox * s; AT.y = pad.h - sf.b - 8 - oy * s;
  AT.r = Math.max(22, r * (r >= 29 ? Math.min(pad.size, s * 1.05) : s));       // never under 44 across
  AT.w = AT.h = undefined;
  return AT;
}
function button(id, icon, at, more) {
  let b = pool.get(id);
  if (!b) pool.set(id, b = {});
  Object.assign(b, BLANK, more);
  b.id = id; b.icon = icon; b.x = at.x; b.y = at.y; b.r = at.r; b.w = at.w; b.h = at.h; b.mode = more.mode || 'hold'; b.down = false; b.t = 0;
  for (const pt of points.values()) if (pt.role === 'button' && pt.id === id) { b.down = true; b.t = pt.t; }
  if (!b.pill) wear(b);
  // The button a lesson's step is about pulses until the step is done (src/lessons.js LS.spot, design §3.6): the
  // same ring a new button is shown off with, round and round; a pill (his hacks, his offer) is lit instead.
  if (spotlit() === id) { if (b.pill) b.urgent = true; else { b.fresh = 1 - (clock % TOUCH.intro) / TOUCH.intro * 0.999; b.want = b.show = 1; if (!b.name) b.name = NAMES[id] || null; } }
  pad.buttons.push(b);
  return b;
}
// Which button a lesson wants pulsed now, if any. spotlight(id) sets one by hand (tests, or a lesson with no card).
let spotHand = null;
export function spotlight(id) { spotHand = id || null; }
export const spotlit = () => spotHand || G.lessons?.spot || null;
// Where his lists go (Max's offer, his calls, the fighters; his hacks on the feed): a column on the acting edge, never
// in the middle of the screen (owner, 2026-12-26). Batch J: at 667x375 the open hack list lay over x 236-433, where
// Iris fights, because the search walked inward until it found room. The acting edge is full of fight buttons, so the
// list the player opened, with nowhere clear there, covers some of them, and those step aside while it is up (back
// when it folds). Strike, Dodge, the menu and MAX never do; on the feed none of his buttons do. Of the places left, the
// one that covers least (Kick and Stop count most), as near the edge and as low as that allows. A list too long for
// the edge is turned in pages (plan). His offer, which comes by itself, never covers or moves anything (Batch B item
// 17): it finds a clear place, up in the top band under the map if need be, smaller if need be (loneSpot).
// Worked out once per layout (the fixed buttons only move when the screen, the hand or the size does).
const KEEP = new Set(['menu', 'max', 'strike', 'dodge', 'swap', 'leave', 'scripts']);
const COVER = { kick: 3, stop: 3, focus: 2, use: 2, tick: 2, shoot: 1 };
const COL = new Map();                       // layout number -> the column's place (columnAt)
const clearOf = (cx, cy, w, h, x, y, r) => Math.hypot(Math.max(Math.abs(x - cx) - w / 2, 0), Math.max(Math.abs(y - cy) - h / 2, 0)) >= r;
const boxOver = (a, cx, cy, w, h) => !(a.x + a.w <= cx - w / 2 || a.x >= cx + w / 2 || a.y + a.h <= cy - h / 2 || a.y >= cy + h / 2);
// The acting side's share of the width outside the middle, inside the notch: the only place a list may be.
export function actingLane() {
  const sf = pad.safe;
  return pad.lefty ? { l: sf.l + 4, r: pad.w * (.5 - MIDDLE) - 1 } : { l: pad.w * (.5 + MIDDLE) + 1, r: pad.w - sf.r - 4 };
}
// keep: 0, the usual few stay; 1, Max's call button stays too; 2, everything stays. h: the row's height (a pill's, unless
// smaller). top: the highest a row's middle may be (under the map's band, unless the top band itself is wanted).
function columnAt(n, wide, keep = 0, hh = 0, topAt = 0) {
  const s = pad.place, w = PILL[0] * s * wide, h = hh || PILL[1] * s, pitch = h + 6 * s, sf = pad.safe;
  // A number for the layout (no allocation): the screen, the column, and every fixed button's place. Each layout's
  // answer is kept (a few), so the E button coming and going does not search again.
  let key = ((pad.w | 0) * 31 + (pad.h | 0)) * 31 + n * 7 + wide * 13 + (pad.lefty ? 1 : 0) + keep * 7919 + h * 131 + topAt * 37 + s * 977 + sf.l * 3 + sf.r * 5 + sf.b * 11 + sf.t * 17;
  for (const b of pad.buttons) if (!b.pill) { key = (key * 33 + (b.x | 0) * 7 + (b.y | 0) * 13 + b.id.length * 101 + b.id.charCodeAt(0) + b.id.charCodeAt(b.id.length - 1) * 3 + (b.name ? Math.round(nameAt(b).w) * 17 + b.name.length : 0) + (b.label ? b.label.length * 19 : 0)) % 2147483647; }      // (a name's width too: Text size changes it)
  if (COL.has(key)) return COL.get(key);
  const fixed = pad.buttons.filter(b => !b.pill);
  const g = TOUCH.grow, top = topAt || sf.t + 100 + h / 2, bottom = pad.h - sf.b - 8 - h / 2, span = (n - 1) * pitch, lane = actingLane();
  const under = (b, cx, y0) => {
    for (let i = 0; i < n; i++) {
      const cy = y0 + i * pitch;
      if (!clearOf(cx, cy, w, h, b.x, b.y, b.r + g)) return true;
      if (b.name && boxOver(nameAt(b), cx, cy, w, h)) return true;
      if (b.id === 'max' && b.label && boxOver(captionAt(b), cx, cy, w, h)) return true;     // (MAX's reason, under it)
    }
    return false;
  };
  const dir = pad.lefty ? 1 : -1, edge = pad.lefty ? lane.l : lane.r;
  let at = null;
  // Inward from the acting edge, a step at a time, to the middle's edge and no further; at each, from the lowest
  // place the whole column fits, then higher.
  search: for (let off = 0; off + w <= lane.r - lane.l + 1e-6; off += 6 * s) {
    const x = edge + dir * (off + w / 2);
    for (let y0 = bottom - span; y0 >= top - 1e-6; y0 -= 5 * s) {
      let cost = 0, hide = null, kept = true;
      for (const b of fixed) if (under(b, x, y0)) { if (keep === 2 || KEEP.has(b.id) || (keep === 1 && b.id === 'tick')) { kept = false; break; } cost += COVER[b.id] || 2; (hide ||= []).push(b.id); }
      if (!kept || (at && cost >= at.cost)) continue;
      at = { x, y0, cost, hide, h };
      if (!cost) break search;
    }
  }
  if (COL.size >= 24) COL.delete(COL.keys().next().value);
  COL.set(key, at);
  return at;
}
// The list's shape: all n rows at once where they fit on the edge (the wider column first, if it covers no more);
// otherwise as many rows as fit there, and the list is turned in pages.
function plan(n, wides, keep = 0) {
  for (let k = n; k >= 1; k--) {
    let best = null;
    for (const wide of wides) { const at = columnAt(k, wide, keep); if (at && (!best || at.cost < best.at.cost)) best = { at, wide, rows: k, paged: k < n }; }
    if (best) return best;
  }
  // (Nowhere at all, which no phone comes to: one row at the top of the edge.)
  const s = pad.place, w = PILL[0] * s, lane = actingLane();
  return { at: { x: pad.lefty ? lane.l + w / 2 : lane.r - w / 2, y0: pad.safe.t + 100 + PILL[1] * s / 2, cost: 0, hide: null }, wide: 1, rows: 1, paged: n > 1 };
}
// His offer, come by itself: a place on the acting edge clear of every button, the wider pill first; else up in the top
// band (over the mini-map, which is no fight button), as tall as a pill if it fits there and shorter if not. Never
// over a button, never moving one.
function loneSpot() {
  for (const wide of [TOUCH.listWide, 1]) { const at = columnAt(1, wide, 2); if (at) return { at, wide }; }
  const s = pad.place, t = pad.safe.t + 4;
  for (let h = PILL[1] * s; h >= 26; h -= 2) for (const wide of [TOUCH.listWide, 1, .8]) { const at = columnAt(1, wide, 2, h, t + h / 2); if (at) return { at, wide }; }
  return null;
}
// A row of the column, and a half of one (the hacks go two to a row).
function pill(row, at, wide) {
  const s = pad.place, w = PILL[0] * s * wide, h = at.h || PILL[1] * s, pitch = h + 6 * s;
  AT.x = at.x; AT.y = at.y0 + row * pitch; AT.r = h / 2; AT.w = w; AT.h = h;
  return AT;
}
function cell(row, col, at, wide) {
  pill(row, at, wide);
  const gap = 6 * pad.place, cw = (AT.w - gap) / 2;
  AT.x += (col ? 1 : -1) * (cw + gap) / 2; AT.w = cw;
  return AT;
}
// A list in pages (his feed's, on the smallest phones): the cells this page holds, and a MORE cell that turns it.
function paged(items, room) {
  if (items.length <= room) return { show: items, more: null };
  const per = Math.max(1, room - 1), pages = Math.ceil(items.length / per), pg = (pad.page % pages + pages) % pages;
  return { show: items.slice(pg * per, pg * per + per), more: 'MORE ' + (pg + 1) + '/' + pages };
}
// Whatever the open list covers steps aside while it is up: off the screen and out of reach (src/ui/touchpad.js never
// draws it, buttonAt never finds it).
function stepAside(hide) {
  pad.away = hide && hide.length ? hide.slice() : [];
  if (!pad.away.length) return;
  let j = 0;
  for (const b of pad.buttons) if (b.pill || !pad.away.includes(b.id)) pad.buttons[j++] = b;
  pad.buttons.length = j;
}
// The open list's shape, fixed from the moment it opens until it folds (Batch J review: an offer arriving or running
// out under the thumb shifted every cell): where it is, how many rows, whether his offer has a row in it, which cells
// are CLOSE (where Max's call button was, when the list had to cover it: a tap there folds the list, as the button
// would), and which cells the hacks, the fighters and MORE take. Worked out again only if the screen changes.
function listShape(items, offer) {
  const sig = pad.w + 'x' + pad.h + (pad.lefty ? 'L' : 'R') + pad.place + '|' + pad.safe.l + ',' + pad.safe.r + ',' + pad.safe.b + ',' + pad.safe.t;
  if (pad.shape && pad.shape.sig === sig) return pad.shape;
  const grid = Math.ceil(items / 2), want = (offer ? 1 : 0) + grid;
  // Max's call button stays where it is if the whole list fits beside it; otherwise the list covers it, in pages.
  // (Covering it, one cell is CLOSE, so the list wants room for one more.)
  let pl = columnAt(want, TOUCH.listWide, 1), rows = want;
  pl = pl ? { at: pl, wide: TOUCH.listWide, rows } : plan((offer ? 1 : 0) + Math.ceil((items + 1) / 2), [TOUCH.listWide]);
  rows = pl.rows;
  const t = pad.buttons.find(b => b.id === 'tick');
  const close = new Set();
  if (t && pl.at.hide && pl.at.hide.includes('tick')) {
    // The cell nearest where its middle was (a tap there lands on the nearest cell: buttonAt).
    let best = 0, bd = Infinity;
    for (let i = 0; i < rows * 2; i++) { const c = cell(i >> 1, i % 2, pl.at, pl.wide), d = Math.hypot(t.x - c.x, t.y - c.y); if (d < bd) { bd = d; best = i; } }
    close.add(best);
  }
  // His offer, if it is up as the list opens, takes the first row with no CLOSE in it, if that still leaves the list
  // four cells a page (else it waits, and shows again once the list folds).
  let offerRow = -1;
  if (offer && rows * 2 - close.size - 2 >= Math.min(4, items)) for (let r = 0; r < rows; r++) if (!close.has(r * 2) && !close.has(r * 2 + 1)) { offerRow = r; break; }
  const free = [];
  for (let i = 0; i < rows * 2; i++) if (!close.has(i) && (i >> 1) !== offerRow) free.push(i);
  pad.shape = { sig, at: pl.at, wide: pl.wide, rows, close, offerRow, free, paged: items > free.length };
  return pad.shape;
}
// When each list cell came to where it is (b.since, in the pad's seconds): a cell whose place changed hands this
// frame, or that was not there the frame before, starts again (touchDown waits TOUCH.settle before it takes a tap).
const SLOTS = new Map();
let slotGen = 0;
function markSlots() {
  slotGen++;
  for (const b of pad.buttons) if (b.pill) {
    const k = Math.round(b.x) * 8192 + Math.round(b.y);
    let e = SLOTS.get(k);
    if (!e) SLOTS.set(k, e = { id: '', gen: 0, t: 0 });
    if (e.id !== b.id || e.gen !== slotGen - 1) { e.id = b.id; e.t = clock; }
    e.gen = slotGen; b.since = e.t;
  }
  if (SLOTS.size > 48) for (const [k, e] of SLOTS) if (e.gen !== slotGen) SLOTS.delete(k);
}
const FN = { mode: 'fn' };
const playing = ctx => ctx === 'play' || ctx === 'hall' || ctx === 'tick' || ctx === 'feed';

// Decide which buttons there are, and where. Run every frame: cheap, and never out of step with the game.
export function layout(ctx = context(), force = false) {
  const p = G.player, s = pad.size = getSetting('touchSize');
  pad.lefty = getSetting('lefty'); pad.ctx = ctx;
  pad.buttons.length = 0;
  const st = pad.stick, sf = pad.safe, ms = Math.max(1, Math.min(s, 1.15));
  // (And as wide as the acting side has room for outside the middle: launch audit 2026-12-28, at 732x412 and 736x414,
  // the common Android and Plus sizes, a 130% cluster was short enough to fit but put the action button 8 px into the
  // middle. Use is the cluster's innermost button: its reach is its offset plus its radius at most 5% over the place.)
  const [ux, , ur] = SPOT.use, room = (pad.w * (.5 - MIDDLE) - (pad.lefty ? sf.l : sf.r) - 9) / (ux + ur * 1.05);
  pad.place = Math.min(s, Math.max(.7, Math.min(room, (pad.h - sf.b - sf.t - 120) / 257)));
  pad.corner = 44 * ms + 16; pad.mapW = 0;
  pad.away = [];
  st.r = TOUCH.stick * s;
  st.restX = pad.lefty ? pad.w - sf.r - 112 * s : sf.l + 112 * s; st.restY = pad.h - sf.b - 104 * s;
  pad.on = (force || device.kind === 'touch') && playing(ctx) && !G.padLost && !!p;
  if (!pad.on) return;
  // The menu button is always there, in the corner over the acting thumb.
  AT.x = pad.lefty ? sf.l + 8 + 22 * ms : pad.w - sf.r - 8 - 22 * ms; AT.y = sf.t + 8 + 22 * ms; AT.r = 22 * ms; AT.w = AT.h = undefined;
  button('menu', 'TMENU', AT, FN);
  if (G.fade || p.ko > 0) return;
  // Max: one tap from the street, high in the outer arc where no fighting thumb rests. Dimmed, with the reason, when
  // Iris cannot hide; lit while he is asking to be played for the first time (src/switching.js).
  if (ctx === 'play' && G.op.unlocked && G.stage >= 4) {
    const no = whyNot(p);
    button('max', 'TSWAP', maxSpot(), { code: 'Tab', mode: 'tap', dim: !!no, label: no && no.short ? no.short : null, lit: !!G.switchPrompt && !G.tips?.switched });
  }
  const hint = G.hint && typeof G.hint.text === 'string' && G.hint.text.startsWith('E  ') ? G.hint.text.slice(3).split(' · ')[0] : null;
  if (ctx === 'feed') {
    // Argus's street feed: a finger on a lit thing picks it, and his three hacks fan out beside his button,
    // the one that fits the pick lit. Back to Iris and standing up sit where the thumb rests.
    const nb = whyNotBack();                     // a Drone with its eye on him: the way back waits (src/switching.js)
    button('swap', 'TSWAP', spot('swap'), { code: 'Tab', mode: 'tap', dim: !!nb, label: nb && nb.short ? nb.short : null });
    // Standing up is for after he and Iris have met (src/switching.js hallOpen), or when a Drone has seen him.
    button('leave', 'TX', spot('dodge'), { code: 'FeedLeave', mode: 'tap', label: 'Stand up', dim: !hallOpen() && !(hall.seen > 0) });
    // His scripts: under the menu button (there is no map on the feed), clear of the hack pills.
    const mb = pad.buttons.find(b => b.id === 'menu');
    button('scripts', 'TUSE', { x: mb.x, y: mb.y + mb.r * 2 + 16, r: mb.r }, { code: 'KeyE', mode: 'tap', label: Cap.scripts });
    // His six, one to a row where the edge has the room; else two to a row (the number boxed, the name's noun, the
    // price under it: src/ui/touchpad.js), as Iris's list draws them; else that, in pages. Never into the middle, where he picks.
    const sel = G.watch && G.watch.sel, rows = hackRows();
    const full = plan(rows.length, [1.25]);
    if (!full.paged) {
      rows.forEach((r, i) => {
        const lit = sel && kindOf(sel) === r.id;
        button('hack' + r.n, null, pill(i, full.at, 1.25), { code: 'Digit' + r.n, mode: 'tap', pill: true, n: r.n, label: r.label, urgent: lit,
          cost: r.state === 'cooling' || r.state === 'locked' ? null : r.cost, secs: r.state === 'cooling' ? r.cool : 0, dim: r.state !== 'ready' || (sel && !lit) });
      });
    } else {
      const pl = plan(Math.ceil(rows.length / 2), [1.25]), boxed = pl.wide > 1, pg = paged(rows, pl.rows * 2);
      pg.show.forEach((r, j) => {
        const lit = sel && kindOf(sel) === r.id, name = r.state === 'cooling' ? '' : r.short;
        button('hack' + r.n, null, cell(j >> 1, j % 2, pl.at, pl.wide), { code: 'Digit' + r.n, mode: 'tap', pill: true, compact: true, n: boxed ? r.n : undefined,
          label: boxed ? name : (r.n + ' ' + name).trim(), urgent: lit, cost: r.state === 'cooling' || r.state === 'locked' ? null : r.cost,
          secs: r.state === 'cooling' ? r.cool : 0, dim: r.state !== 'ready' || (sel && !lit) });
      });
      if (pg.more) { const j = pg.show.length; button('more', null, cell(j >> 1, j % 2, pl.at, pl.wide), { mode: 'fn', pill: true, compact: true, label: pg.more }); }
      stepAside(pl.at.hide);
    }
    return;
  }
  if (ctx !== 'play') {
    // The Hall: there is nothing to fight. As Argus, one more button takes you back to Iris.
    if (hint) button('use', 'TUSE', spot(ctx === 'tick' ? 'dodge' : 'strike'), { code: 'KeyE', mode: 'tap', label: hint, big: ctx !== 'tick' });
    if (ctx === 'tick') { const nb = whyNotBack(); button('swap', 'TSWAP', spot('swap'), { code: 'Tab', mode: 'tap', dim: !!nb, label: nb && nb.short ? nb.short : hint ? null : 'Back to Iris' }); }
    // Iris in the Hall, once people live out here: the camp panel.
    if (ctx === 'hall' && G.camp && G.stage >= 4) button('camp', 'TCREW', spot('kick'), { code: 'KeyC', mode: 'tap', label: 'Camp' });
    if (ctx === 'tick' && canSit()) button('watch', 'TTICK', spot('kick'), { code: 'KeyF', mode: 'tap', label: 'Sit down' });
    return;
  }
  const fights = G.stage >= 3;
  // Before anyone comes for her there is only the dodge, so it sits where the thumb rests.
  button('dodge', p.roof ? 'TLEAP' : 'TDODGE', spot(fights ? 'dodge' : 'strike'), { code: 'Space', big: !fights });
  if (fights) {
    const charge = G.rank >= 3 && p.charging ? Math.min(1, p.holdT / .6) : 0;
    button('strike', 'TSTRIKE', spot('strike'), { code: 'KeyJ', big: true, charge });
    button('kick', 'TKICK', spot('kick'), { code: 'KeyK' });
  }
  if (G.rank >= 1) button('focus', 'TFOCUS', spot('focus'), { code: 'KeyQ', mode: 'tap', lit: !!p.focusOn, dim: !p.focusOn && p.focus <= 15, level: p.focus / 100 });
  if (hint) button('use', 'TUSE', spot('use'), { code: 'KeyE', mode: 'tap', label: hint });
  if (p.hadGun) button('shoot', 'TSHOOT', spot('shoot'), { code: 'KeyL', mode: 'tap', count: p.ammo, dim: !(p.ammo > 0) });
  if (G.rank >= 4) button('stop', 'TSTOP', spot('stop'), { code: 'KeyF', mode: 'tap', wait: p.stopCd > 0 ? p.stopCd / 40 : 0, secs: p.stopCd });
  // Help from outside: one button, and what can be asked for unfolds beside it (the hack list, the same six numbered
  // pills as on Max's feed, and the fighters at the camp). Two taps, so nothing costly is spent by a stray thumb.
  // Argus's offer is on a clock, so that one shows by itself.
  const op = G.op, late = G.stage >= 4, rows = late && op.unlocked ? hackRows() : [];
  const crew = late && roleCount('fighter') > 0, offer = late && op.unlocked && G.tick && G.tick.offer;
  if (!rows.length && !crew) pad.fan = false;
  if (rows.length || crew) button('tick', 'TTICK', spot('tick'), { mode: 'fn', lit: pad.fan });
  // Drawn as his feed draws them (same number and states, the name's noun): a locked one stands back. In a
  // half-width cell the price gives way to the name; dimmed, he cannot pay for it now. Cooling, the cell is its
  // number and its seconds: a name and a time do not both fit in half a pill. In the narrow column the number is
  // written before the name instead of boxed.
  const offerPill = (row, at, wide) => button('offer', 'TTICK', pill(row, at, wide), { code: 'KeyY', mode: 'tap', pill: true, label: offer.label, cost: offer.cost, dim: offer.cost > op.slack, left: Math.max(0, Math.min(1, (offer.until - G.t) / 9)), urgent: true });
  if (!pad.fan) {
    pad.shape = null;
    // His offer alone: wherever it is clear (loneSpot), never over a button. (On a screen with no clear place at all,
    // which no phone comes to, it is not drawn; Y still takes it on a keyboard.)
    if (offer) { const ls = loneSpot(); if (ls) offerPill(0, ls.at, ls.wide); }
    return;
  }
  // The open list: the six two to a row (1 2 / 3 4 / 5 6), the fighters a cell like them, his offer a row above if it
  // was up as the list opened. Its shape holds until it folds (listShape); an offer that comes while it is open shows
  // once it folds, and one that runs out leaves its row empty rather than moving anything.
  const sh = listShape(rows.length + (crew ? 1 : 0), !!offer), wide = sh.wide, boxed = wide > 1, at0 = sh.at;
  const ask = (r, at) => {
    const name = r.state === 'cooling' ? '' : r.short;
    button('ask' + r.n, null, at, { code: 'Digit' + r.n, mode: 'tap', pill: true, n: boxed ? r.n : undefined, label: boxed ? name : (r.n + ' ' + name).trim(), compact: true,
      cost: null, secs: r.state === 'cooling' ? r.cool : 0, dim: r.state !== 'ready' });
  };
  if (sh.offerRow >= 0 && offer) offerPill(sh.offerRow, at0, wide);
  for (const i of sh.close) button('fold', null, cell(i >> 1, i % 2, at0, wide), { mode: 'fn', pill: true, compact: true, label: 'CLOSE' });
  const items = crew ? [...rows, null] : rows, free = sh.free;
  let show = items, more = null;
  if (items.length > free.length) {
    const per = Math.max(1, free.length - 1), pages = Math.ceil(items.length / per), pg = (pad.page % pages + pages) % pages;
    show = items.slice(pg * per, pg * per + per); more = 'MORE ' + (pg + 1) + '/' + pages;
  }
  show.forEach((r, j) => { const i = free[j], at = cell(i >> 1, i % 2, at0, wide); if (r) ask(r, at); else button('crew', 'TCREW', at, { code: 'KeyG', mode: 'tap', pill: true, compact: true, label: 'FIGHTERS', secs: G.allyCd > 0 ? G.allyCd : 0, dim: G.allyCd > 0 }); });
  // MORE always in the last free cell, so turning the page never moves it.
  if (more) { const i = free[free.length - 1]; button('more', null, cell(i >> 1, i % 2, at0, wide), { mode: 'fn', pill: true, compact: true, label: more }); }
  stepAside(at0.hide);
}

function buttonAt(x, y) {
  let best = null, bd = Infinity;
  const g = TOUCH.grow * pad.size;
  for (const b of pad.buttons) {
    let d;
    if (b.pill) { if (Math.abs(x - b.x) > b.w / 2 + g * .6 || Math.abs(y - b.y) > b.h / 2 + g * .3) continue; d = Math.hypot(x - b.x, y - b.y) * .5; }
    else { d = Math.hypot(x - b.x, y - b.y); if (d > b.r + g) continue; }
    // MAX sits beside the mini-map: its near-miss margin stops at the map, which a tap opens (review of stream C).
    if (b.id === 'max') { const m = mapBox(); if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) continue; }
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

/* ---------- fingers ---------- */

// A short buzz under the thumb, where the phone can and the player has not switched it off. Its own setting (Rumble,
// Settings › Game): Calm camera, which is about the picture, no longer silences it (Batch H stream C).
export function buzz(ms) {
  // A phone cannot buzz softer, only shorter: Vibration strength (the pad's rumble setting) scales the length.
  const k = getSetting('rumble');
  if (device.kind !== 'touch' || !getSetting('vibrate') || !(k > 0)) return false;
  try { return !!globalThis.navigator?.vibrate?.(Math.max(2, Math.round(ms * k))); } catch (e) { return false; }
}

function pressButton(b, pt) {
  pt.role = 'button'; pt.id = b.id; pt.code = b.code; pt.mode = b.mode; pt.t = 0; pt.fired = false;
  b.down = true;
  count(b.id);
  if (b.id === 'menu') return;                               // opens on the way up, so the same finger cannot also pick a row
  if (b.id === 'tick') { pad.fan = !pad.fan; pad.fanT = 0; pad.page = 0; pad.shape = null; buzz(8); return; }
  if (b.id === 'fold') { pad.fan = false; buzz(8); return; }       // CLOSE, where his button was under the open list
  if (b.id === 'more') { pad.page++; pad.fanT = 0; buzz(8); return; }   // the next page of a list too long for the edge
  if (b.mode === 'hold') src.press(b.code);
  else if (b.mode === 'tap') { src.tap(b.code); buzz(8); if (b.pill) pad.fan = false; }
}
function stickTo(pt) {
  const st = pad.stick, s = pad.size, R = st.r;
  let dx = pt.x - st.bx, dy = pt.y - st.by, d = Math.hypot(dx, dy);
  // Pulled a long way: the ring comes along, so the thumb never runs out of stick.
  if (d > R * TOUCH.follow) { const k = (d - R * TOUCH.follow) / d; st.bx += dx * k; st.by += dy * k; dx = pt.x - st.bx; dy = pt.y - st.by; d = R * TOUCH.follow; }
  st.x = dx; st.y = dy;
  const t = d / R, len = t <= TOUCH.dead ? 0 : Math.min(1, (t - TOUCH.dead) / (1 - TOUCH.dead));
  st.len = len;
  src.move.x = len && d ? dx / d * len : 0; src.move.y = len && d ? dy / d * len : 0;
  const was = st.run;
  // Locked on, any push is a run; otherwise it takes a push out past the ring.
  st.run = st.lock ? len > 0 : t > (st.run ? TOUCH.runOff : TOUCH.run);
  if (st.run && !was) buzz(6);
}
function dropStick() {
  const st = pad.stick;
  st.on = false; st.x = st.y = st.len = 0; st.run = false; src.move.x = src.move.y = 0; src.release('ShiftLeft');
}

export function touchDown(id, x, y, now = performance.now()) {
  if (points.has(id)) touchUp(id, x, y, now, true);
  const first = device.kind !== 'touch';
  useDevice('touch'); look.touchT = now;
  if (onFirst) onFirst();
  const ctx = context(), pt = { id0: id, role: 'ui', ctx, x, y, x0: x, y0: y, t0: now, t: 0, far: 0, dlg: G.dialog };
  points.set(id, pt);
  if (ctx === 'lost') { src.tap('PadResume'); pt.role = 'none'; return pt; }
  if (playing(ctx)) {
    if (first) { layout(ctx); markSlots(); }                 // the very first touch: the buttons are not there yet
    const b = buttonAt(x, y);
    if (pad.fan && !(b && (b.pill || b.id === 'tick'))) pad.fan = false;     // a touch anywhere else folds Argus's calls away
    // A list cell that has only just come there (the list opening, a page turned, his offer popping up) takes no tap
    // yet: the thumb was aimed at what was there before (Batch J review).
    if (b && b.pill && clock - (b.since ?? -Infinity) < TOUCH.settle) { pt.role = 'none'; return pt; }
    if (b) { pressButton(b, pt); return pt; }
    // A tap on the mini-map opens the full map (src/ui/map.js). A drag that starts there still turns the camera.
    const mz = zoneAt(x, y, 6);
    if (mz && mz.key === 'minimap') { pt.role = 'minimap'; return pt; }
    const stickSide = pad.lefty ? x > pad.w / 2 : x < pad.w / 2;
    const st = pad.stick, sf = pad.safe;
    if (stickSide && !st.on) {
      // The ring appears under the thumb, kept whole on the screen.
      const m = st.r + 6;
      st.on = true; pt.role = 'stick';
      // A second tap straight after a first, in the same place: the run locks on, or lets go.
      if (lastTap && now - lastTap.t < TOUCH.again * 1000 && Math.hypot(x - lastTap.x, y - lastTap.y) < TOUCH.near * pad.size) { st.lock = !st.lock; lastTap = null; buzz(st.lock ? 16 : 8); }
      st.bx = Math.min(pad.w - sf.r - m, Math.max(sf.l + m, x)); st.by = Math.min(pad.h - sf.b - m, Math.max(sf.t + m, y));
      stickTo(pt);
    } else pt.role = ctx === 'feed' ? 'feed' : 'look';
    return pt;
  }
  // A menu, a conversation, the notes: whatever was drawn there.
  const z = zoneAt(x, y, 6);
  if (z) { pt.zone = z.key; pt.list = !!z.over; pt.rect = z; if (z.over) z.over(); if (z.drag) z.drag(Math.min(1, Math.max(0, (x - z.x) / z.w))); }
  // A finger that came down on a conversation's choices once they were already on screen is a fresh one, not one
  // carried over from the page before (src/ui/screens.js choice rows decide what its tap does, Batch J).
  const d = G.dialog;
  // (pt.dlg is the talk it went down on, for every press; pt.onChoices only for one that came down on the choices.)
  if (d && d.options && d.idx === d.pages.length - 1 && d.shown != null) { pt.onChoices = true; pt.opts = d.options; }
  return pt;
}

export function touchMove(id, x, y, now = performance.now()) {
  const pt = points.get(id);
  if (!pt) return;
  const dx = x - pt.x, dy = y - pt.y;
  pt.x = x; pt.y = y; pt.far = Math.max(pt.far, Math.hypot(x - pt.x0, y - pt.y0));
  look.touchT = now;
  if (pt.role === 'minimap' && pt.far > TOUCH.tap) pt.role = 'look';
  if (pt.role === 'stick') stickTo(pt);
  else if (pt.role === 'feed') {
    // Dragging the street moves the feed's cursor with the finger, as a map is dragged.
    const f = G.watch, pick = G.watchPick;
    if (f && pick && pt.far > TOUCH.tap) { const a = pick(x - dx, y - dy), b = pick(x, y); if (a && b) { f.x -= b.x - a.x; f.y -= b.y - a.y; } }
  }
  else if (pt.role === 'look') {
    if (playing(context())) src.turn(dx * TOUCH.yaw * lookScale('touch'), dy * TOUCH.pitch * lookScale('touch') * lookFlip('touch'));
  } else if (pt.role === 'ui') {
    if (pt.rect && pt.rect.drag) { const z = pt.rect; z.drag(Math.min(1, Math.max(0, (x - z.x) / z.w))); return; }
    // A list that scrolls (the camp's roster): once the finger has clearly moved up or down, it drags the list, and
    // whatever row it began on is not taken when it lifts.
    if (pt.rect && pt.rect.scroll && (pt.scrolled || Math.abs(y - pt.y0) > TOUCH.tap)) { pt.scrolled = true; pt.rect.scroll(dy); return; }
    // A finger sliding down a list marks whatever it is over, as a held mouse does in a menu.
    if (pt.list) { const z = zoneAt(x, y, 2); offRows(); if (z && z.over) z.over(); }
  }
}

export function touchUp(id, x, y, now = performance.now(), cancelled = false) {
  const pt = points.get(id);
  if (!pt) return;
  points.delete(id);
  look.touchT = now;
  if (onFirst && !cancelled) onFirst();                       // a finger lifting is what a phone accepts as leave to play sound
  const ctx = context(), quick = (now - pt.t0) / 1000 < TOUCH.tapFor && pt.far < TOUCH.tap;
  if (pt.role === 'stick') {
    // On Max's feed the whole street is the picture: a short, still tap on the stick side picks there too, as one on
    // the other side does (Batch J: half his feed ignored taps). A drag there still only moves him.
    if (pt.ctx === 'feed') { if (quick && !cancelled && ctx === 'feed' && G.watch) G.watch.tap = { x, y }; lastTap = null; return dropStick(); }
    lastTap = quick && !cancelled && (now - pt.t0) < 260 ? { t: now, x: pt.x0, y: pt.y0 } : null; return dropStick();
  }
  if (pt.role === 'button') {
    if (pt.mode === 'hold') src.release(pt.code);
    if (pt.id === 'menu' && !cancelled && ctx === pt.ctx) { openPause(); buzz(8); }
    return;
  }
  if (pt.role === 'minimap') { if (quick && !cancelled) { openMap(); buzz(6); } return; }
  if (pt.role === 'feed') { if (quick && !cancelled && G.watch) G.watch.tap = { x, y }; return; }
  if (pt.role === 'ui') offRows();
  if (pt.role !== 'ui' || cancelled || ctx !== pt.ctx || pt.scrolled) return;
  if (pt.dlg !== G.dialog) return;                  // the talk it went down on was replaced: this lift belongs to nothing here
  if (ctx === 'title') {
    // With a checkpoint the title has two rows, and only a row takes a tap (a stray one must not start anything).
    if (hasChoice()) { const z = zoneAt(x, y, 6); if (z && z.tap && z.key === pt.zone) { z.tap(); buzz(6); goFullscreen(); } return; }
    if (quick || pt.far < 40) { src.tap('Enter'); goFullscreen(); }
    return;
  }
  const z = zoneAt(x, y, pt.list ? 2 : 6);
  // A row is taken where the finger lifts, if it began on a row of the same list (or on that very thing).
  if (z && z.tap && (pt.list ? !!z.over : z.key === pt.zone) && !(pt.rect && pt.rect.drag)) {
    const fresh = !!pt.onChoices && pt.dlg === G.dialog && pt.opts === G.dialog.options && z.key === pt.zone;
    z.tap({ fresh, held: now - pt.t0 }); buzz(6); return;
  }
  if (pt.zone != null) return;
  if (ctx === 'dialog') { const d = G.dialog; if (quick && d && !(d.options && d.idx === d.pages.length - 1)) src.tap('NavOk'); return; }
  if (ctx === 'help' && !G.menu) {
    // The field notes: swipe to turn the page, or tap either edge.
    const sx = x - pt.x0;
    if (Math.abs(sx) > TOUCH.swipe && Math.abs(sx) > Math.abs(y - pt.y0) * 1.3) src.tap(sx < 0 ? 'PageDown' : 'PageUp');
    else if (quick && x > pad.w * .72) src.tap('PageDown');
    else if (quick && x < pad.w * .28) src.tap('PageUp');
  }
}

// No finger is resting on a row any more.
function offRows() { if (G.dialog) G.dialog.touching = false; if (G.menu) G.menu.touch = -1; }
// Every finger off, everything let go: the screen changed under them, or the page lost them.
export function touchClear() {
  points.clear(); dropStick(); src.clear(); offRows();
}
// Every finger the page still believes in is let go, as if cancelled. For when the browser says no finger is left
// on the glass but never said so finger by finger (lifted over the browser's own bars, taken by a system gesture).
export function touchLost(t = performance.now()) {
  for (const [id, pt] of [...points]) if (!pt.mouse) touchUp(id, pt.x, pt.y, t, true);
}

// Once a frame, before the game reads its keys.
export function pollTouch(now = performance.now()) {
  const dt = Math.min(.05, Math.max(0, (now - lastT) / 1000));
  lastT = now;
  watchView(); pad.w = view.w; pad.h = view.h;
  if (wired && ++safeN >= 30) { safeN = 0; readSafe(); }     // twice a second: the notch's side is reported late after a turn, and by no event
  const ctx = context();
  // A press belongs to the screen it was made on: when the screen changes, held buttons and the stick let go.
  if (ctx !== lastCtx) {
    lastCtx = ctx;
    for (const pt of points.values()) { if (pt.role === 'button' && pt.mode === 'hold') src.release(pt.code); if (pt.role !== 'ui' || pt.ctx !== ctx) pt.role = 'none'; }
    dropStick(); pad.fan = false; pad.page = 0; pad.stick.lock = false; lastTap = null;
  }
  clock += dt;
  layout(ctx);
  markSlots();
  // Names come and go gently.
  for (const b of pad.buttons) if (b.name) { const v = b.show + Math.sign(b.want - b.show) * Math.min(Math.abs(b.want - b.show), dt / .5); fade.set(b.id, v); b.show = v; }
  if (G.player && G.player.ko > 0) pad.stick.lock = false;
  for (const pt of points.values()) {
    pt.t += dt;
    if (pt.role !== 'button') continue;
    const b = pad.buttons.find(b => b.id === pt.id);
    // Its button is no longer on screen (the gun ran dry, the conversation began): let go of it.
    if (!b) { if (pt.mode === 'hold') src.release(pt.code); pt.role = 'none'; continue; }
    b.down = true; b.t = pt.t;
  }
  // Sprint is the stick pushed out past its ring. Winded (src/player.js STAMINA), the run lock lets go: a double
  // tap sets it again, and set while she is still winded it waits to press run until her breath is back. Pushed
  // past the ring, she jogs once winded until the thumb comes back inside the ring and goes out again.
  const st = pad.stick, winded = !!(G.player && G.player.winded);
  if (winded && !pad.winded && st.lock) {
    st.lock = false; buzz(8);
    st.run = Math.hypot(st.x, st.y) / st.r > TOUCH.runOff;   // a thumb still out past the ring stays a (spent) run
  }
  pad.winded = winded;
  src.set('ShiftLeft', pad.on && st.on && st.run && !(st.lock && winded));
  if (!pad.on && pad.stick.on) dropStick();
  if (pad.fan) { pad.fanT += dt; if (pad.fanT > TOUCH.fanFor) pad.fan = false; }
  feel();
}

// The moments a hand should feel, watched for here so no blow has to know about phones.
function feel() {
  const p = G.player, on = pad.on && !G.help && !G.dialog && !G.code && G.started && !G.over;
  const now = { stop: G.hitstop || 0, hp: p ? p.hp : 0, slow: !!G.slow, ko: !!(p && p.ko > 0), realm: G.realm };
  const was = seen; seen = now;
  if (!on || !was || was.realm !== now.realm) return;
  if (now.ko && !was.ko) buzz(90);
  else if (now.hp < was.hp - .5) buzz(32);
  else if (now.stop > was.stop + .01) buzz(Math.round(10 + now.stop * 120));
  else if (now.slow && !was.slow) buzz(18);
}

/* ---------- the page ---------- */

// Notches and the home bar: how far in from each edge is safe to draw. ?safe=left,right,bottom pretends, for testing.
let safeN = 0, fixed;
function readSafe() {
  if (fixed === undefined) { const q = urlParam('safe'); fixed = q && /^[\d.,]+$/.test(q) ? q.split(',').map(Number) : null; }
  if (fixed) { const [l = 0, r = l, b = 0, t = 0] = fixed; return setSafe(l, r, t, b); }
  const probe = document.getElementById('safe');
  if (!probe || typeof getComputedStyle !== 'function') return;
  const cs = getComputedStyle(probe), n = v => parseFloat(v) || 0;
  setSafe(n(cs.paddingLeft), n(cs.paddingRight), n(cs.paddingTop), n(cs.paddingBottom));
}
// The phone turned from one side to the other: the notch changed ends, so the stick and every button moved under
// the fingers that were on them. Those fingers let go, as they do when the screen changes, and the next touch
// starts from where things now are.
export function setSafe(l, r, t, b) {
  const sf = pad.safe, moved = Math.abs(sf.l - l) > 1 || Math.abs(sf.r - r) > 1;
  sf.l = l; sf.r = r; sf.t = t; sf.b = b;
  if (moved && points.size) touchLost();
  return moved;
}
// A phone or a tablet: its main pointer is a finger.
export const fingers = () => !!(globalThis.matchMedia?.('(pointer: coarse)').matches && (globalThis.navigator?.maxTouchPoints || 0) > 0);
export const canFullscreen = () => { const d = globalThis.document?.documentElement; return !!(d && (d.requestFullscreen || d.webkitRequestFullscreen)); };
export const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
// Fill the screen and hold it on its side, where the browser allows either. Must be called from inside a touch.
export function goFullscreen(force = false) {
  if (!force && !fingers()) return;
  try {
    const d = document.documentElement, ask = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!ask || isFullscreen()) return lockLandscape();
    const r = ask.call(d, { navigationUI: 'hide' });
    if (r && r.then) r.then(lockLandscape, () => {}); else lockLandscape();
  } catch (e) { /* not allowed here */ }
}
export function leaveFullscreen() { try { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); } catch (e) { /* was not in it */ } }
function lockLandscape() { try { const r = screen.orientation?.lock?.('landscape'); if (r && r.catch) r.catch(() => {}); } catch (e) { /* this browser will not */ } }

export function initTouch(canvas, first) {
  onFirst = first;
  if (wired || typeof document === 'undefined' || !canvas || !canvas.addEventListener) return;
  wired = true;
  pad.w = view.w; pad.h = view.h;
  readSafe();
  onView(() => { pad.w = view.w; pad.h = view.h; readSafe(); });          // the window, the browser's bars, the phone turned
  if (fingers()) { useDevice('touch'); document.documentElement.classList.add('touch'); }

  const finger = e => e.pointerType !== 'mouse';
  canvas.addEventListener('pointerdown', e => {
    if (!finger(e)) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* already gone */ }
    touchDown(e.pointerId, e.clientX - view.x, e.clientY - view.y);
  });
  canvas.addEventListener('pointermove', e => {
    if (!finger(e) || !points.has(e.pointerId)) return;
    // Phones report several positions between frames; turning the camera by the sum is the same as by each.
    touchMove(e.pointerId, e.clientX - view.x, e.clientY - view.y);
  });
  const up = cancelled => e => { if (finger(e) && points.has(e.pointerId)) { if (e.cancelable) e.preventDefault(); touchUp(e.pointerId, e.clientX - view.x, e.clientY - view.y, performance.now(), cancelled); } };
  canvas.addEventListener('pointerup', up(false));
  canvas.addEventListener('pointercancel', up(true));
  canvas.addEventListener('lostpointercapture', e => { if (points.has(e.pointerId)) touchUp(e.pointerId, e.clientX - view.x, e.clientY - view.y, performance.now(), true); });
  // A finger that could not be captured, or that lifts over the browser's own bars, ends somewhere else than the
  // canvas. The window hears it wherever it ends (the canvas has already dealt with its own by then).
  if (typeof addEventListener === 'function') { addEventListener('pointerup', up(false), true); addEventListener('pointercancel', up(true), true); }
  // And the last word: the touch events count the fingers really on the glass. None left means none left.
  const none = e => { if (e.touches && e.touches.length === 0) touchLost(); };
  canvas.addEventListener('touchend', none); canvas.addEventListener('touchcancel', none);
  // The browser's own gestures have no place over the game: no scroll, no pinch, no double-tap zoom, no callout.
  const stop = e => { if (e.cancelable) e.preventDefault(); };
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) canvas.addEventListener(type, stop, { passive: false });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, { passive: false });
  document.addEventListener('dblclick', e => { if (!e.target.closest || !e.target.closest('#loom')) stop(e); }, { passive: false });
  document.addEventListener('selectstart', e => { if (!e.target.closest || !e.target.closest('#loom')) stop(e); });

  // The mouse can click the same rows a finger can (the settings, the pause menu, Continue and New game).
  // And a conversation's choices (Batch J: on a desktop a click on a choice did nothing; only the number keys chose).
  canvas.addEventListener('mousedown', e => { if (now() - (look.touchT ?? -1e9) > 900) mouseDown(e.clientX - view.x, e.clientY - view.y, e.button); });
  addEventListener('mousemove', e => { if (points.has('mouse')) touchMove('mouse', e.clientX - view.x, e.clientY - view.y); else mouseHover(e.clientX - view.x, e.clientY - view.y); });
  addEventListener('mouseup', e => mouseUp(e.clientX - view.x, e.clientY - view.y));

  // Leaving the game (another app, another tab, the phone turned upright) pauses it, and lets go of everything.
  onForget(touchClear);                                      // (the window lost: src/input.js lets go of the keys, this of the fingers)
  document.addEventListener('visibilitychange', () => { if (document.hidden) { touchClear(); openPause(true); } });
  addEventListener('pagehide', () => { touchClear(); openPause(true); });
  const tall = globalThis.matchMedia?.('(orientation: portrait)');
  const turned = () => { readSafe(); if (tall.matches && fingers()) { touchClear(); openPause(true); } };
  if (tall) { if (tall.addEventListener) tall.addEventListener('change', turned); else tall.addListener?.(turned); }
}
const now = () => performance.now();
// Where a mouse press is a press on a row: a menu, the title's choice, or a conversation's choices once they are up.
// A press that went down before the choices came (the click that turned the last page) is not one: only a fresh
// click on a row takes it (and src/ui.js still asks for the choices to have been up a moment). Elsewhere a click
// stays what it was: the next page of a talk, a punch on the street.
export function mouseDown(x, y, button = 0) {
  if (button !== 0 || !(G.menu || (!G.started && hasChoice()) || choicesUp())) return null;
  points.delete('mouse');
  const pt = uiDown('mouse', x, y);
  if (pt) pt.mouse = true;
  return pt;
}
// The mouse over a conversation's choices: the row under it is lit, as a pad's marker is (src/ui/screens.js dialog).
export function mouseHover(x, y) {
  const d = G.dialog;
  if (!d || !choicesUp()) return null;
  const z = zoneAt(x, y, 0), i = z && /^choice\d+$/.test(z.key) ? +z.key.slice(6) : -1;
  d.hover = i >= 0 && d.options[i] && !d.options[i].disabled ? i : null;
  return d.hover;
}
export function mouseUp(x, y) { if (points.has('mouse')) uiUp('mouse', x, y); }
// A mouse press on a menu row: the same path as a finger, without becoming "touch" (the hints stay the keyboard's).
function uiDown(id, x, y) {
  const z = zoneAt(x, y, 0);
  if (!z) return null;
  const pt = { role: 'ui', ctx: context(), x, y, x0: x, y0: y, t0: now(), t: 0, far: 0, zone: z.key, list: !!z.over, rect: z, dlg: G.dialog };
  points.set(id, pt);
  if (z.over) z.over();
  if (z.drag) z.drag(Math.min(1, Math.max(0, (x - z.x) / z.w)));
  return pt;
}
function uiUp(id, x, y) {
  const pt = points.get(id);
  points.delete(id);
  offRows();
  // (Held across a talk swapped for another, the release does nothing in the new one: Batch J review.)
  if (!pt || context() !== pt.ctx || pt.dlg !== G.dialog || (pt.rect && pt.rect.drag)) return;
  const z = zoneAt(x, y, 0);
  if (z && z.tap && (pt.list ? !!z.over : z.key === pt.zone)) z.tap();
}

// For tests: forget every finger and start clean.
export function resetTouch() { touchClear(); met = used = null; intro.clear(); fade.clear(); clock = 0; introT = 0; lastTap = null; pad.stick.lock = false; pad.fan = false; pad.page = 0; pad.shape = null; SLOTS.clear(); pad.on = false; pad.winded = false; pad.fight = false; seen = null; lastT = 0; lastCtx = ''; Object.assign(pad.safe, { l: 0, r: 0, t: 0, b: 0 }); }

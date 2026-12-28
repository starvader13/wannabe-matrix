import { G } from '../state.js';
import { plaza } from '../world.js';
import { BONE, RED, DARK, TAU, limit, text, rect, dot, line, label, tally, marks, font, shadow, safe } from './paint.js';
import { turn } from './notices.js';
import { Nm } from '../names.js';
import { findPath } from '../world.js';
import { FOLLOW } from '../agents.js';
import { ESC } from '../persuade.js';
import { hudMore } from '../settings.js';
import { setMapWho } from './map.js';
import { pad as touchPad, captionAt } from '../touch.js';
import { claimed } from './boxes.js';

// THE MARKERS' COLOURS (owner, 2026-12-24: one language, said in the field notes' legend, src/ui/reference.js):
//   GOAL   green   your goal, and help on your side: the way out, the one to see next, someone following well, ready
//   RED    red     danger only: a Watcher, a grip, a blow coming, the defence while they are on them
//   SEAM   gold    a seam (and the roofs' landing ring, src/edges3d.js): the city's own stitching, never green
//   BONE   white   everything else, plain information: names, counts, someone falling behind
// And how many: the current target and real threats. More HUD info (Settings) brings back the rest (every sleeper's
// marks, every way out, all of Max's marks).
export const GOAL = '#7dffb0';
const EXIT = GOAL, SEAM = '#ffd27a', XY = new Float64Array(82);
const more = () => hudMore();
for (let i = 0; i <= 40; i++) {
  XY[i * 2] = Math.cos(i * TAU / 40); XY[i * 2 + 1] = Math.sin(i * TAU / 40);
}
// A replay or a Trial is on (src/mastery.js MS.run): practice, not the story.
export const practice = () => !!G.mastery?.run;
const there = e => e && e.alive !== false && !e.away && !e.out && !e.dying && isFinite(e.x) && isFinite(e.y);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// The mini-map and the full map live in src/ui/map.js (Batch C); the HUD still asks this file for map().
export { miniMap as map } from './map.js';

// Projection is always in viewport pixels, even in the flat view.
let unit, width, height, keepL = 0, keepR = 0;
// In 3D the height is above the floor the actor is drawn on (a roof, a kerb), not the street.
function over(e, meters, pixels) {
  const q = G.toScreen(e.x, e.y, G.is3d ? meters + (G.floorOf?.(e) ?? 0) : 0);
  if (!G.is3d) q.y -= pixels * G.Z;
  q.x = q.x / unit - safe.l; q.y = q.y / unit - safe.t;
  return q;
}
function visible(q) {
  return !q.behind && q.x > 24 && q.x < width - 24 && q.y > 76 && q.y < height - 50;
}
// A ring on the ground. Its colour says what it is, and so does its shape (Batch H stream C: red-green colour blindness
// cannot tell the goal's green from plain white or from a seam's gold): the goal is a solid ring with chevrons pointing
// in; a seam (gold) is dashed with diamonds on it; danger (red) is a jagged rim; anything else plain, with ticks.
export const RING = { goal: 'goal', seam: 'seam', danger: 'danger', plain: 'plain' };
export const ringKind = color => color === GOAL ? RING.goal : color === SEAM ? RING.seam : color === RED ? RING.danger : RING.plain;
function ground(c, x, y, r, color, dashed = false) {
  const kind = ringKind(color), P = (rr, a, b, t = 0) => G.toScreen(x + a * rr - b * t, y + b * rr + a * t, .05);
  if (kind === RING.seam) dashed = true;
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = XY[i * 2], b = XY[i * 2 + 1];
    const q = P(kind === RING.danger && i % 2 ? r + 5 : r, a, b);
    if (q.behind) return;
    const X = q.x / unit - safe.l, Y = q.y / unit - safe.t;
    if (!i || dashed && i % 2) c.moveTo(X, Y); else c.lineTo(X, Y);
    if (i % 5 === 0 && i < 40) {
      if (kind === RING.goal) {
        // a chevron pointing in: this is where to go
        const p1 = P(r + 11, a, b, 6), p2 = P(r + 3, a, b), p3 = P(r + 11, a, b, -6);
        if (p1.behind || p2.behind || p3.behind) return;
        c.moveTo(p1.x / unit - safe.l, p1.y / unit - safe.t); c.lineTo(p2.x / unit - safe.l, p2.y / unit - safe.t); c.lineTo(p3.x / unit - safe.l, p3.y / unit - safe.t);
      } else if (kind === RING.seam) {
        // a diamond on the ring: the city's stitching
        const d = [P(r + 5, a, b), P(r, a, b, 4), P(r - 5, a, b), P(r, a, b, -4)];
        if (d.some(q => q.behind)) return;
        c.moveTo(d[0].x / unit - safe.l, d[0].y / unit - safe.t);
        for (const q of [d[1], d[2], d[3], d[0]]) c.lineTo(q.x / unit - safe.l, q.y / unit - safe.t);
      } else if (kind === RING.plain) {
        const t = P(r + 7, a, b);
        if (t.behind) return;
        c.lineTo(t.x / unit - safe.l, t.y / unit - safe.t);
      }
      c.moveTo(X, Y);
    }
  }
  c.lineWidth = 4; c.strokeStyle = '#101310a6'; c.stroke();
  c.lineWidth = kind === RING.danger ? 2.4 : 2; c.strokeStyle = color; c.stroke();
}
export const tagTop = () => Math.max(108, (G.hudTop || 0) + 22);
// What the tags must keep clear of this frame (QA, Batch C): the interact prompt (reserved before anything else is
// drawn, though it is drawn last), every tag already drawn, and on a phone the buttons under the thumbs. A tag that
// would sit on one steps up (or, at the top, down) until it is clear. Boxes in HUD units: [x0, y0, x1, y1].
export const taken = [];
let thumbsOn = false;
// A round button has a radius and no width (Batch E QA: the edge tag sat under the floating ⇄ MAX button, whose box was
// NaN and so never in the way); its name under it is counted too.
export const BUTTON_NAME = 18;
// And what a button says beside it (Batch H stream C, the root of "the edge label sits on Rest at home"): on a phone the
// interact button's caption is a plate up to 230 px wide drawn over everything in a later pass, and it was never
// counted, so labels stepped onto it. Its box comes from the same place the plate is drawn from (src/touch.js captionAt).
// (Worked out once a frame, not once a tag: readOthers drops it.)
let thumbCache = null;
const thumbBoxes = () => {
  if (!thumbsOn) return [];
  if (thumbCache) return thumbCache;
  const out = thumbCache = [];
  for (const b of touchPad.buttons) {
    if (!b || !isFinite(b.x) || !isFinite(b.y)) continue;
    const hw = (b.w ?? 2 * (b.r || 0)) / 2 / unit, hh = (b.h ?? 2 * (b.r || 0)) / 2 / unit, under = b.w == null && b.r ? BUTTON_NAME / unit : 0;
    out.push([b.x / unit - safe.l - hw - 6, b.y / unit - safe.t - hh - 6, b.x / unit - safe.l + hw + 6, b.y / unit - safe.t + hh + under + 6]);
    if (b.label && !b.pill) { const a = captionAt(b); out.push([a.x / unit - safe.l - 4, a.y / unit - safe.t - 4, (a.x + a.w) / unit - safe.l + 4, (a.y + a.h) / unit - safe.t + 4]); }
  }
  return out;
};
// What the rest of the HUD claimed last frame (src/ui/boxes.js: the subtitles, a phone's thought, another stream's
// strip or chevrons), in HUD units. Read once a frame.
let others = [];
function readOthers() {
  others = []; thumbCache = null;
  if (!unit) return;
  for (const b of claimed()) others.push([b.x0 / unit - safe.l, b.y0 / unit - safe.t, b.x1 / unit - safe.l, b.y1 / unit - safe.t]);
}
const avoidAll = () => taken.concat(thumbBoxes(), others);
const clash = (bx, list) => list.some(o => bx[0] < o[2] && bx[2] > o[0] && bx[1] < o[3] && bx[3] > o[1]);
// A name and its shade stay whole on the glass (Batch F: "THE WAY OUT · 12m" was cut at the screen's edge). The words
// keep TAG_EDGE from it, and the shade behind them is narrowed near it, so its dark middle is never cut off square.
export const TAG_EDGE = 28;
export const shadeRx = (x, tw, w = width) => Math.max(tw / 2 + 12, Math.min(tw + 44, Math.min(x, w - x) / 0.82));
// A tag's width and where it may stand across the screen: tag() and everything that reserves a tag's place ahead of
// it use these, so the reserved box is the drawn box (Batch H stream C: the prompt's reservation was clamped 40 from
// the edge while the prompt itself was drawn clamped clear of the thumbs, up to ~100 units apart).
function tagWidth(c, str) {
  font(c, 14, 600);
  return Math.min(c.measureText(str).width, keepL + keepR ? width - keepL - keepR - 70 : width * .5);
}
const tagX = (x, tw, interact = false) => tw ? limit(x, keepL + tw / 2 + (interact ? 48 : TAG_EDGE), width - keepR - tw / 2 - TAG_EDGE) : limit(x, 30, width - 30);     // a bare marker stays over its thing
function tag(c, str, x, y, color = BONE, interact = false, fixed = false) {
  const tw = tagWidth(c, str);
  x = tagX(x, tw, interact);
  // Below whatever the top of the HUD drew last frame (the objective, a refusal under it): a world label never sits on it.
  y = limit(y, tagTop(), height - 68);
  if (tw > 0 && !fixed) {
    const half = tw / 2 + (interact ? 40 : 14), avoid = avoidAll(), box = Y => [x - half, Y - 15, x + half, Y + 15];
    let dir = -1;
    for (let i = 0; i < 12 && clash(box(y), avoid); i++) {
      const ny = y + dir * 32;
      if (ny < tagTop() || ny > height - 68) { if (dir < 0) { dir = 1; continue; } break; }
      y = ny;
    }
    taken.push(box(y));
  }
  if (interact) {
    const key = tw ? x - tw / 2 - 27 : x;
    if (tw > 0) shadow(c, x - 14, y, shadeRx(x - 14, tw + 20), 42);
    rect(c, key - 12, y - 12, 24, 24, color);
    text(c, '{USE}', key, y + 1, 15, DARK, 700, 'center');
    line(c, key, y + 14, key, y + 28, color);
  } else shadow(c, x, y, shadeRx(x, tw), 36);
  if (tw > 0) text(c, str, x, y, 14, color, 600, 'center', tw);
}
export const edgeTags = [];                         // the names on the screen's edge this frame (arrow)
// Where an arrow pointing (dx, dy) from the middle sits on the screen's edge, and where its name goes. On a phone it
// keeps inside the space between the thumbs and off every button, and its name sits beside it (Batch E browser QA:
// pointing right it sat under the offer button, and its name was pushed in toward the middle, far from it).
function edgeSpot(dx, dy, tw) {
  const phone = keepL + keepR > 0;
  const cx = phone ? (keepL + width - keepR) / 2 : width / 2, hw = phone ? (width - keepL - keepR) / 2 + 40 : width / 2 - 40;
  const k = Math.min(hw / Math.abs(dx), (height / 2 - 140) / Math.abs(dy));
  let x = cx + dx * k, y = height / 2 + dy * k;
  if (phone) {
    // Off the buttons: step in toward the middle, along the way it points, until clear.
    const btn = thumbBoxes(), box = (X, Y) => [X - 30, Y - 14, X + 10, Y + 14];
    for (let i = 0; i < 16 && clash(box(x, y), btn); i++) { x -= dx * 16; y -= dy * 16; }
  }
  // Its name: beside it, back toward the middle (a phone measures the name so the two never overlap).
  const back = phone ? tw / 2 + 40 : 82;
  return { x, y, tx: x - dx * back, ty: y - dy * 30 };
}
function arrow(c, target, color, title) {
  if (visible(over(target, .5, 0))) return false;
  const p = G.player, len = distance(target, p);
  if (len < 1) return false;
  const a = over(p, .5, 0), b = G.toScreen(p.x + (target.x - p.x) * 60 / len, p.y + (target.y - p.y) * 60 / len, .5);
  const angle = Math.atan2(b.y / unit - safe.t - a.y, b.x / unit - safe.l - a.x);
  drawArrow(c, Math.cos(angle), Math.sin(angle), color, title ? title + ' · ' + Math.round(len / 32) + 'm' : '');
  return true;
}
function drawArrow(c, dx, dy, color, str) {
  font(c, 14, 600);
  const at = edgeSpot(dx, dy, str ? c.measureText(str).width : 0), x = at.x, y = at.y;
  let tg = null;
  if (str) {
    // Two arrows the same way (a seam and the way out): their names stack, never one over the other.
    let ty = at.ty, tx = at.tx, fixed = false;
    for (let i = 0; i < 4 && edgeTags.some(t => Math.abs(t.x - tx) < 190 && Math.abs(t.y - ty) < 24); i++) ty += ty > height / 2 ? -26 : 26;
    // On a phone: the nearest spot beside the arrow that is clear of the buttons, the prompt and the other names, so
    // the name is never stepped away from its arrow (into the middle of the screen, under the prompt).
    if (keepL + keepR > 0) { const s = besideArrow(c, str, x, y, tx, ty); if (s) { tx = s[0]; ty = s[1]; fixed = true; } }
    edgeTags.push({ x: tx, y: ty });
    tag(c, str, tx, ty, BONE, false, fixed);
    if (fixed) taken.push(tagBox(c, str, tx, ty));
    tg = taken[taken.length - 1];
  }
  c.save(); c.translate(x, y); c.rotate(Math.atan2(dy, dx));
  arrowShape(c, ringKind(color));
  c.strokeStyle = DARK; c.lineWidth = 6; c.stroke(); c.strokeStyle = color; c.lineWidth = 3; c.stroke();
  c.restore();
  return { x, y, tag: tg ? [(tg[0] + tg[2]) / 2, (tg[1] + tg[3]) / 2] : null };
}
// The edge arrow's shape says what it points at, as the rings do: the goal a double chevron, a seam a chevron with a
// diamond for its tail, anything else a plain arrow.
export function arrowShape(c, kind) {
  c.beginPath(); c.moveTo(-6, -10); c.lineTo(6, 0); c.lineTo(-6, 10);
  if (kind === RING.goal) { c.moveTo(-16, -10); c.lineTo(-4, 0); c.lineTo(-16, 10); c.moveTo(-14, 0); c.lineTo(-27, 0); }
  else if (kind === RING.seam) { c.moveTo(-10, 0); c.lineTo(-17, 0); c.moveTo(-17, 0); c.lineTo(-22, -5); c.lineTo(-27, 0); c.lineTo(-22, 5); c.lineTo(-17, 0); }
  else { c.moveTo(-10, 0); c.lineTo(-27, 0); }
}
// A name's box as tag() lays it out at (x, y): the same clamps, the same padding.
function tagBox(c, str, x, y) {
  const tw = tagWidth(c, str), half = tw / 2 + 14;
  x = tagX(x, tw); y = limit(y, tagTop(), height - 68);
  return [x - half, y - 15, x + half, y + 15];
}
function besideArrow(c, str, ax, ay, tx, ty) {
  const avoid = avoidAll(), arrowBox = [ax - 32, ay - 14, ax + 10, ay + 14];
  const away = Math.sign(tx - ax) || -1;               // the side of the arrow the name is on: farther that way, if need be
  let best = null, bd = Infinity;
  for (const oy of [0, 32, -32, 64, -64, 96, -96]) for (const ox of [0, 40, 80]) {
    const b = tagBox(c, str, tx + ox * away, ty + oy);
    if (clash(b, avoid) || clash(b, [arrowBox])) continue;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, d = Math.hypot(cx - ax, cy - ay);
    if (d < bd) { bd = d; best = [cx, cy]; }
  }
  return best;
}
// For tests: one arrow on a screen of this size; and the buttons' boxes as the tags see them.
export function placeArrow(c, dx, dy, str, w, h, u = 1, touch = false) {
  width = w; height = h; unit = u; thumbsOn = touch;
  keepL = touch ? 196 : 0; keepR = touch ? 232 : 0;
  readOthers();
  return drawArrow(c, dx, dy, '#fff', str);
}
export const thumbBoxesNow = () => { thumbCache = null; return thumbBoxes(); };

const exit = { x: 0, y: 0 }, link = [2, 7], stretched = [10, 6], none = [];
// A way out: its ring, a beam and its name. Off screen, an arrow (only for the nearest: arrow false). Someone already
// in the ring (busy): the ring alone, so the beam does not run through their tag.
function destination(c, ex, name = 'EXIT', arrowOk = true, busy = false) {
  if (!arrowOk && !visible(over(ex, 0, 0))) return;
  if (arrowOk && arrow(c, ex, EXIT, name)) return;
  ground(c, ex.x, ex.y, 70, EXIT);
  if (busy) return;
  const a = over(ex, 0, 0), b = over(ex, 3.4, 64);
  if (a.behind || b.behind) return;
  line(c, a.x, a.y, b.x, b.y, DARK, 4);
  line(c, a.x, a.y, b.x, b.y, EXIT, 2);
  tag(c, name + '  /  walk them in', b.x, b.y - 10, EXIT);
}
// Ruth's route: dots on the ground from Iris to the tower while she walks someone out. The path is worked out again
// twice a second, not every frame.
const route = { t: -9, pts: null };
function routeLine(c, d) {
  const p = G.player;
  if (G.t - route.t > 0.5 || !route.pts) { route.t = G.t; route.pts = findPath(p.x, p.y, exit.x, exit.y) || []; }
  let last = { x: p.x, y: p.y }, carry = 30, n = 0;
  const off = d.still ? 0 : (G.t * 40) % 48;
  for (const pt of route.pts) {
    const L = distance(last, pt);
    for (let k = carry - off * (n ? 0 : 1); k < L && n < 22; k += 48, n++) {
      if (k < 0) continue;
      const x = last.x + (pt.x - last.x) * k / L, y = last.y + (pt.y - last.y) * k / L, q = G.toScreen(x, y, .05);
      if (q.behind) continue;
      dot(c, q.x / unit - safe.l, q.y / unit - safe.t, 3.2, '#101310a6'); dot(c, q.x / unit - safe.l, q.y / unit - safe.t, 2, EXIT);
    }
    carry = (carry - L) % 48; if (carry < 0) carry += 48;
    last = pt;
    if (n >= 22) break;
  }
}
function residents(c, fl, d) {
  const p = G.player;
  let steady = false, walking = false;
  exit.x = plaza.tower.x - 80; exit.y = plaza.tower.y;
  // Two or more keeping up with her, close and unhurried: one small "N following" over Iris, not a line and a tag
  // for each of them. Anyone falling behind, lost, held by the hand or calling still gets their own.
  const easy = r => r.steady && r.dazed && !r.stay && !(r.hidden > 0) && r.follow && p.hand !== r && distance(p, r) <= FOLLOW.slow;
  const group = G.residents.filter(r => there(r) && easy(r)).length;
  for (const r of G.residents) {
    if (!there(r)) continue;
    // A Watcher's hands on someone awake: the grip runs down in red. Hit it.
    if (r.dazed && r.grab) {
      const q = over(r, .5, 0);
      if (!q.behind) { progress(c, q.x, q.y, 26, r.grab.t / ESC.grab, RED); const t = over(r, 2.05, r.r + 42); tag(c, `GRABBED · only a blow on the ${Nm.watcher} frees them`, t.x, t.y, RED); }
    }
    // At the way out while Control holds the door: the count in the ring.
    if (r.dazed && r.outT > 0) {
      const q = over(r, .5, 0);
      if (!q.behind) { progress(c, q.x, q.y, 30, r.outT / ESC.tower, EXIT); const t = over(r, 2.4, r.r + 74); if (!r.grab) tag(c, 'WALKING OUT · stay in the ring', t.x, t.y, EXIT); }
    }
    if (r.steady && r.dazed && (r.hidden > 0 || r.masked > 0)) {
      // With the E card over them it says so itself (src/agents.js describe); otherwise a tag where the card would be.
      const q = over(r, 2.05, r.r + 42);
      if (visible(q) && G.hint?.ref !== r) tag(c, r.hidden > 0 ? `hidden ${Math.ceil(r.hidden)}s` : `masked ${Math.ceil(r.masked)}s`, q.x, q.y, r.hidden > 0 ? BONE : EXIT);
    }
    // Lost, and waiting in a doorway for her to come back (src/agents.js dazed): where they are.
    if (r.dazed && r.lostWait && !(r.hidden > 0) && !arrow(c, r, BONE, r.name + ' is waiting · go back')) {
      const q = over(r, 2.05, r.r + 42);
      if (visible(q) && G.hint?.ref !== r) tag(c, `${r.name} is waiting for you`, q.x, q.y);
    }
    if (r.steady && r.dazed && !r.stay && !(r.hidden > 0)) {
      steady = true;
      const dist = distance(p, r), a = over(p, .6, 0), b = over(r, .6, 0), held = p.hand === r;
      if (r.follow) walking = true;
      if (group >= 2 && easy(r)) continue;
      if (!r.follow && arrow(c, r, BONE, r.name + ' lost you · go back')) continue;
      // Off the screen and calling for her: the call at the edge of the screen, pointing the way (src/ui/field.js edge).
      if (r.follow && dist > FOLLOW.lost && !visible(over(r, 2.05, r.r + 42))) { calling(c, r, d); continue; }
      if (a.behind || b.behind) continue;
      const far = dist > FOLLOW.lost, slow = dist > FOLLOW.slow;
      c.setLineDash(held ? none : slow ? stretched : link);
      c.lineDashOffset = d.still ? 0 : -d.phase * 90;
      line(c, a.x, a.y, b.x, b.y, DARK, 4);
      line(c, a.x, a.y, b.x, b.y, far || !r.follow || slow ? BONE : GOAL, held ? 3 : 2);       // falling behind is not danger
      c.setLineDash(none); c.lineDashOffset = 0;
      const q = over(r, 2.05, r.r + 42);
      if (!r.follow) tag(c, r.name + ' lost you · go back', q.x, q.y, BONE);
      else if (far) tag(c, callText(r), q.x, q.y, BONE);
      else if (slow) tag(c, `slow down · ${r.name} is falling behind`, q.x, q.y);
    }
    // Someone walking with Iris to see something wrong: where she is taking them.
    if (r.escort > 0 && r.walkTo && !r.authored) { ground(c, r.walkTo.x, r.walkTo.y, 60, GOAL, true); const q = over(r.walkTo, 2, 40); if (visible(q)) tag(c, `${r.walkTo.note} · show ${r.name}`, q.x, q.y, GOAL); else arrow(c, r.walkTo, GOAL, r.walkTo.note); }
    if (r.bot || r.awake || r === G.hint?.ref || distance(p, r) > 300) continue;
    // A sleeper's marks over their head: on the quiet screen only for the one the objective names, someone Iris has
    // already moved (a mark or more) close by, and anyone ready; More HUD info marks everyone within 300.
    if (!more() && r !== fl.who && !(r.doubt >= 3) && !((r.doubt | 0) >= 1 && r.tried?.size && distance(p, r) < 160)) continue;
    const q = over(r, 1.72, r.r + 24);
    if (!visible(q)) continue;
    tally(c, q.x - 6, q.y, r.doubt | 0, 3, BONE, 6, 13);
    if (r.shutT > 0) {
      line(c, q.x - 11, q.y + 6, q.x + 11, q.y - 6, BONE, 2);
      progress(c, q.x, q.y + 4, 15, 1 - r.shutT / ESC.shut, BONE);
    } else if (r.doubt >= 3) { line(c, q.x - 9, q.y + 10, q.x + 9, q.y + 10, GOAL, 2); tag(c, 'READY', q.x, q.y - 26, GOAL); }
  }
  if (group >= 2) { const q = over(p, 2.05, p.r + 42); if (visible(q) && !G.hint) tag(c, `${group} following`, q.x, q.y, EXIT); }
  // Nobody to walk out and nobody to defend: the one the objective names, if they are off in the distance.
  if (!steady && !G.stand && fl.who && there(fl.who) && distance(p, fl.who) > 300) arrow(c, fl.who, GOAL, fl.who.name);
  if (steady) {
    if (walking) routeLine(c, d);
    // One arrow, to the nearest way out; the others only once they are on screen.
    const ways = [[exit, 'EXIT']];
    if (G.tempExit > 0 && p.home?.door) ways.push([p.home.door, 'FRONT DOOR']);
    if (G.exitDoor) ways.push([G.exitDoor, 'DOOR OUT']);
    ways.sort((x, y) => distance(p, x[0]) - distance(p, y[0]));
    if (!more()) ways.length = 1;                    // the quiet screen: the nearest way out, and only that one
    // (Ruth's gold THE WAY OUT on the same spot, L10: hers is the one drawn, not two words on one place: QA d2e2.)
    const m = G.lessons?.mark, gold = m && isFinite(m.x) && Math.hypot(m.x - exit.x, m.y - exit.y) < 60;
    ways.forEach(([at, name], i) => { if (!(gold && at === exit)) destination(c, at, name, i === 0, G.residents.some(r => r.dazed && r.outT > 0 && distance(r, at) < 80)); });
  }
  const st = G.stand;
  if (st) {
    const who = typeof st.who === 'object' ? st.who : G.byId.get(st.who) || fl.who;
    if (there(who) && !arrow(c, who, BONE, who.name)) {
      const warn = st.phase === 'warn', q = over(who, 2.05, who.r + 42);
      ground(c, who.x, who.y, 44, warn ? BONE : RED, warn);
      // (the count left is the objective's line: here only with More HUD info)
      if (!who.grab && (warn || more())) tag(c, warn ? st.n + (st.n === 1 ? ` ${Nm.watcher}` : ` ${Nm.watchers}`) + ' coming · ' + Math.ceil(st.t) + 's' : `${Nm.watchers} left ` + fl.left, q.x, q.y);     // grabbed: that tag says it
    }
  }
  // Max's marks: a seam always (it is the goal while it stands); his other marks, the nearest one only, unless More.
  let plainShown = 0;
  const marks = more() ? G.marks : [...G.marks].sort((a, b) => (a?.ref ? distance(p, a.ref) : 1e9) - (b?.ref ? distance(p, b.ref) : 1e9));
  const drawnRefs = new Set();
  for (const m of marks) {
    if (!there(m?.ref) || drawnRefs.has(m.ref)) continue;          // one ring and one name per thing, however often marked
    drawnRefs.add(m.ref);
    if (!more() && G.beat?.at !== m.ref && plainShown++ >= 1) continue;
    c.globalAlpha = d.still ? 1 : limit(m.t / 1.5);
    // A seam Argus has found is gold, named, and counts down; anything else he marks is a plain ring.
    const seam = G.beat?.at === m.ref, color = seam ? SEAM : BONE, title = seam ? 'SEAM · ' + Math.ceil(G.beat.left) + 's' : undefined;
    if (!arrow(c, m.ref, color, title)) {
      ground(c, m.ref.x, m.ref.y, (m.ref.r || 10) + 12, color, !seam);
      if (seam) { const q = over(m.ref, 1.4, 30); if (!q.behind) tag(c, title + ' · touch it', q.x, q.y, SEAM); }
    }
    c.globalAlpha = 1;
  }
}

// The first afternoon's help ladder, top rung (src/guide.js): a gold "go here". Gold, never green: nobody gave her
// this goal, the city is showing its stitching. Off screen, a gold arrow on the edge with the place's name; on screen
// a ring on the ground where to stand. Gone the moment she is there and the prompt is up (the prompt says the rest).
export function guideMark(c, d) {
  const g = G.guide, m = g?.mark;
  if (G.stage > 1 || !m || !isFinite(m.x) || !isFinite(m.y) || G.dialog) return false;
  const hint = G.hint;
  if (hint && (hint.kind === 'clock' && m.lead === 'clock' || Math.hypot(hint.x - m.x, hint.y - m.y) < 30)) return false;
  // Stage 1's middle rung (src/guide.js updatePlaceGuide): only a faint shimmer on the spot, no words, no arrow.
  if (m.faint) {
    c.globalAlpha = d.still ? 0.4 : 0.22 + 0.2 * Math.sin(G.t * 2.4); ground(c, m.x, m.y, 18, SEAM, true); c.globalAlpha = 1;
    return true;
  }
  if (arrow(c, m, SEAM, m.label)) return true;
  const pulse = d.still ? 1 : 0.75 + 0.25 * Math.sin(G.t * 4);
  c.globalAlpha = pulse; ground(c, m.x, m.y, 26, SEAM); c.globalAlpha = 1;
  const q = over(m, 1.6, 40);
  if (!q.behind) tag(c, m.label + '  ·  GO HERE', q.x, q.y, SEAM);
  return true;
}

// A lesson's gold "go here" (src/lessons.js: follow Ruth round to the Quiet Yard, a wall that will let her climb): the
// same ring, tag and edge arrow as the first afternoon's, never green.
export function lessonMark(c, d) {
  const m = G.lessons?.mark;
  if (!m || !isFinite(m.x) || !isFinite(m.y) || G.dialog) return false;
  if (arrow(c, m, SEAM, m.label)) return true;
  const pulse = d.still ? 1 : 0.75 + 0.25 * Math.sin(G.t * 4);
  c.globalAlpha = pulse; ground(c, m.x, m.y, 26, SEAM); c.globalAlpha = 1;
  const q = over(m, 1.6, 40);
  if (!q.behind) tag(c, m.label + '  ·  GO HERE', q.x, q.y, SEAM);
  return true;
}

const callText = r => `${r.name} is calling for you · ${Math.max(0, Math.ceil(FOLLOW.grace - (r.lostT || 0)))}s`;
// Someone who has lost Iris and is calling for her, off the screen: the call on the edge of the screen, on the line
// from Iris towards them, with an arrow, so it is heard wherever the camera is looking. Returns where it was drawn.
export function calling(c, r, d) {
  const p = G.player, a = over(p, .6, 0), len = distance(p, r);
  if (len < 1) return null;
  const b = G.toScreen(p.x + (r.x - p.x) * 60 / len, p.y + (r.y - p.y) * 60 / len, .6);
  let dx = b.x / unit - safe.l - a.x, dy = b.y / unit - safe.t - a.y;
  if (b.behind || a.behind) { dx = -dx; dy = -dy; }
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const k = Math.min((width / 2 - 60) / Math.max(1e-6, Math.abs(dx)), (height / 2 - 130) / Math.max(1e-6, Math.abs(dy)));
  const x = width / 2 + dx * k, y = height / 2 + dy * k;
  const pulse = d && d.still ? 1 : .7 + .3 * Math.sin(G.t * 6);
  c.save(); c.globalAlpha *= pulse;
  tag(c, callText(r), x - dx * 120, y - dy * 34, BONE);
  c.translate(x, y); c.rotate(Math.atan2(dy, dx));
  c.beginPath(); c.moveTo(-6, -10); c.lineTo(6, 0); c.lineTo(-6, 10); c.moveTo(-10, 0); c.lineTo(-27, 0);
  c.strokeStyle = DARK; c.lineWidth = 6; c.stroke(); c.strokeStyle = BONE; c.lineWidth = 3; c.stroke();
  c.restore();
  return { x, y };
}

function progress(c, x, y, r, f, color) {
  c.save(); c.translate(x, y); c.rotate(-Math.PI / 2);
  c.beginPath();
  for (let i = 0; i < 40; i++) {
    const dx = XY[2 * i], dy = XY[2 * i + 1];
    const length = i < f * 40 ? i % 5 ? 7 : 12 : 2;
    c.moveTo(dx * r, dy * r); c.lineTo(dx * (r + length), dy * (r + length));
  }
  c.lineWidth = 4; c.strokeStyle = DARK; c.stroke();
  c.lineWidth = 2; c.strokeStyle = color; c.stroke();
  c.rotate(TAU * limit(f)); rect(c, r - 6, -1.5, 22, 3, color); c.restore();      // the hand in the ring's own colour
}
// For the tests: one tag drawn as the street would draw it (a phone's thumbs counted when touch), and its box.
export function placeTag(c, str, x, y, touch = false, w = width || 1440, h = height || 900, u = unit || 1) {
  width = w; height = h; unit = u; thumbsOn = touch; readOthers();
  tag(c, str, x, y); return taken[taken.length - 1];
}
// Where the interact prompt's label goes, and what it says.
function hintTag(c, hint, d, w, h) {
  const text = typeof hint.text === 'string' ? hint.text : '';      // one malformed hint must never stop the frame
  const q = over(hint, 1.25, 0), key = text.startsWith('E  ');
  // There the interact button already says what it will do, so the label only marks the thing and adds what
  // the button has no room for (who they are held by, what they doubt).
  const full = key ? text.slice(3) : text, cut = full.indexOf(' · ');
  let str = marks(d.touch && key ? (cut < 0 ? '' : full.slice(cut + 3)) : full);
  // Too long for the gap between the thumbs: the middle of it goes, the end (how far along they are) stays.
  if (d.touch) { font(c, 14, 600); const room = w - keepL - keepR - 70; let parts = str.split(' · '); while (parts.length > 2 && c.measureText(parts.join(' · ')).width > room) parts.splice(parts.length - 2, 1); str = parts.join(' · '); }
  const thought = G.thought && G.t < G.thought.until;
  const y = q.behind ? h * .55 : limit(q.y - (G.is3d ? 22 : 34), 152, h - (thought ? 232 : 164));
  return { str, x: q.behind ? w / 2 : q.x, y, key };
}
export function field(c, w, h, scale, d, fl) {
  unit = scale; width = w; height = h;
  edgeTags.length = 0;
  const mapWho = fl?.who || null; G.markWho = mapWho; setMapWho(practice() ? null : mapWho);      // the 3D marks over heads and the map read the same target (src/render3d.js, src/ui/map.js)
  const p = G.player, hint = G.hint;
  // On a phone a label in the world keeps out from under the thumbs: clear of the vitals and of the buttons.
  keepL = d.touch ? (d.lefty ? 232 : 196) : 0; keepR = d.touch ? (d.lefty ? 196 : 232) : 0;
  // The interact prompt is drawn last but placed first: everything else keeps off it.
  taken.length = 0; thumbsOn = !!d.touch;
  const ht = hint && (!p.channel || d.real) && !(turn.banner && d.touch) ? hintTag(c, hint, d, w, h) : null;      // (a desktop keeps its prompt under a banner: Batch H review)
  readOthers();
  if (ht) { const tw = tagWidth(c, ht.str), x = tagX(ht.x, tw, ht.key), y = limit(ht.y, tagTop(), h - 68); taken.push([x - tw / 2 - (ht.key ? 48 : 22), y - 18, x + tw / 2 + 22, y + 30]); }
  // (A replay or a Trial on: the story's marks, its green "Ines · 17m", the way out, rest until the run ends. The
  // practice's own "go here" is the lesson's gold mark, below.)
  if (!d.real && G.stage >= 4 && !practice()) residents(c, fl, d);
  if (!d.real) guideMark(c, d);
  if (!d.real) lessonMark(c, d);
  if (ht) tag(c, ht.str, ht.x, ht.y, d.fg, ht.key, true);
  // The fight's callouts keep off these (src/ui/callouts.js, drawn by src/render3d.js in screen pixels, next frame).
  G.tagBoxes = taken.map(b => [(b[0] + safe.l) * unit, (b[1] + safe.t) * unit, (b[2] + safe.l) * unit, (b[3] + safe.t) * unit]);
  if (d.real || !p.channel) return;
  const q = over(p, .5, 0);
  const x = limit(q.x, 55, w - 55), y = limit(q.y, 156, h - 68);
  if (p.channel) {
    progress(c, x, y, 33, p.channel.t / p.channel.total, BONE);
    tag(c, p.channel.label, x, y - 61);
  }
}

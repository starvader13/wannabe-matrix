import { G } from '../state.js';
import { PW, PH, T, buildings, parks, plaza } from '../world.js';
import { BONE, INK, RED, ICE, DARK, TAU, limit, text, rect, dot, line, label, tally, marks, font, shadow, plate, safe } from './paint.js';
import { known } from '../mind/tally.js';
import { turn } from './notices.js';
import { Nm } from '../names.js';
import { findPath } from '../world.js';
import { FOLLOW } from '../agents.js';
import { ESC } from '../persuade.js';
import { hudMore } from '../settings.js';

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
const there = e => e && e.alive !== false && !e.away && !e.out && !e.dying && isFinite(e.x) && isFinite(e.y);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mapPlate = plate();

function survey(c, w, h) {
  const s = w / PW;
  rect(c, 0, 0, w, h, '#10130ff0');
  c.save(); c.scale(s, s);
  for (let x = 3; x < PW / T; x += 15) for (let y = 3; y < PH / T; y += 13) {
    rect(c, x * T, y * T, 12 * T, 10 * T, '#57574d');
  }
  for (const park of parks) {
    const x = park.ix * T, y = park.iy * T;
    for (let i = 1; i < 12; i += 2) for (let j = 1; j < 10; j += 2) {
      rect(c, x + i * T, y + j * T, 14, 14, '#cdc7ae');
    }
  }
  for (const b of buildings) {
    rect(c, b.x, b.y, b.pw, b.ph, b.type === 'home' ? '#96927d' : '#d5caae');
    if (b.type !== 'home') rect(c, b.door.x - 20, b.door.y - 72, 40, 24, INK);
  }
  dot(c, plaza.tower.x, plaza.tower.y, 74, BONE, 14);
  line(c, plaza.tower.x, plaza.tower.y, plaza.tower.x + 44, plaza.tower.y - 25, BONE, 13);
  c.restore();
}

// Who the map pins: the sleeper the objective is about (src/persuade.js flow), or none.
let mapWho = null;
const mapTarget = () => mapWho;
export function map(c, w, h, mini, d, scale, create) {
  if (d.real || G.dialog) return h - 42;
  const p = G.player, mw = d.touch ? 92 : d.compact ? 108 : d.combat ? 128 : mini?.width || 178, mh = mw * PH / PW, s = mw / PW;
  // On a phone the bottom corners belong to the thumbs: the map goes up beside the menu button, smaller.
  const left = d.touch ? (d.lefty ? d.corner + 2 : w - mw - d.corner - 2) : w - mw - 30, top = d.touch ? 18 : h - mh - 30;
  c.save(); c.translate(left, top);
  shadow(c, mw * .58, mh * .55, mw * 1.26, mh * 1.24);
  mapPlate(c, mw, mh, scale, buildings.length, survey, create);
  for (let i = 0; i <= 40; i++) {
    const X = mw * i / 40;
    rect(c, X, mh + 2, 1, i % 5 ? 3 : 7, BONE);
    rect(c, X, -2, 1, i % 5 ? -3 : -7, BONE);
  }
  if (!d.touch && more()) { label(c, 'N ↑', 0, -20, BONE); label(c, G.story?.met411 ? '04:11 PM' : '04:10 PM', mw, -20, BONE, 'right'); }
  let steady = false;
  for (const r of G.residents) {
    if (r.dying || r.away) continue;
    const x = r.x * s, y = r.y * s;
    if (r.steady && r.dazed) {
      steady = true;
      rect(c, x - 3, y - 3, 6, 6, INK); rect(c, x - 2, y - 2, 4, 4, GOAL);       // with you: an ally
    } else if (r.dazed) {
      dot(c, x, y, 3, INK); dot(c, x, y, 2, BONE);                               // awake and lost: not a danger
    } else if (r.bot) {
      c.strokeStyle = ICE; c.lineWidth = 1; c.strokeRect(x - 2, y - 2, 4, 4);
    } else rect(c, x - 1, y - 1, 2.3, 2.3, BONE);
  }
  for (const u of G.ushers) {
    const x = u.x * s, y = u.y * s;
    line(c, x - 3, y - 3, x + 3, y + 3, RED, 2);
    line(c, x + 3, y - 3, x - 3, y + 3, RED, 2);
  }
  // Where Lethe believes Iris is: what someone last reported. The Shades are sent there, not to her.
  const told = G.stage >= 4 && more() && known('player', 20);
  if (told && G.ushers.some(u => u.target === p && !u.leaving && u.alive) && Math.hypot(told.x - p.x, told.y - p.y) > 40) {
    c.setLineDash([2, 2]); dot(c, told.x * s, told.y * s, 5, RED, 1.2); c.setLineDash([]);
  }
  if (G.registrar?.alive) {
    rect(c, G.registrar.x * s - 4, G.registrar.y * s - 4, 8, 8, RED);
    rect(c, G.registrar.x * s - 2, G.registrar.y * s - 2, 4, 4, INK);
  }
  if (G.oda && !G.oda.hidden) dot(c, G.oda.x * s, G.oda.y * s, 3.5, BONE, 1.7);
  for (const mark of G.marks) if (there(mark?.ref)) dot(c, mark.ref.x * s, mark.ref.y * s, 5, G.beat?.at === mark.ref ? SEAM : BONE, 1.5);
  if (G.stage >= 4 && steady) {
    dot(c, (plaza.tower.x - 80) * s, plaza.tower.y * s, 6, EXIT, 2);
    if (G.tempExit > 0 && p.home?.door) dot(c, p.home.door.x * s, p.home.door.y * s, 6, EXIT, 2);
    if (G.exitDoor) dot(c, G.exitDoor.x * s, G.exitDoor.y * s, 6, EXIT, 2);
  }
  // The six still asleep, pinned: a diamond, amber once they are ready to wake.
  // The quiet map pins only the one the objective names, in green; More HUD info pins all six (green once ready).
  const target = mapTarget();
  if (G.stage === 4) for (const r of G.residents) {
    if (!r.authored || r.bot || r.awake || r.dying || r.away) continue;
    if (!more() && r !== target) continue;
    const x = r.x * s, y = r.y * s, col = r === target || r.doubt >= 3 ? GOAL : BONE;
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4); rect(c, -4, -4, 8, 8, INK); rect(c, -2.6, -2.6, 5.2, 5.2, col); c.restore();
  }
  c.translate(p.x * s, p.y * s);
  if (G.is3d) {
    c.save(); c.rotate(G.camYaw);
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 23, -.5, .5); c.closePath();
    c.fillStyle = '#fff5dc40'; c.fill(); c.strokeStyle = BONE; c.lineWidth = 1; c.stroke();     // Iris is not a danger: white
    c.restore();
  }
  dot(c, 0, 0, 5, INK); dot(c, 0, 0, 3.6, BONE);
  c.restore();
  return d.touch ? h : top - 34;
}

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
function ground(c, x, y, r, color, dashed = false) {
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = XY[i * 2], b = XY[i * 2 + 1];
    const q = G.toScreen(x + a * r, y + b * r, .05);
    if (q.behind) return;
    const X = q.x / unit - safe.l, Y = q.y / unit - safe.t;
    if (!i || dashed && i % 2) c.moveTo(X, Y); else c.lineTo(X, Y);
    if (i % 5 === 0) {
      const t = G.toScreen(x + a * (r + 7), y + b * (r + 7), .05);
      if (t.behind) return;
      c.lineTo(t.x / unit - safe.l, t.y / unit - safe.t); c.moveTo(X, Y);
    }
  }
  c.lineWidth = 4; c.strokeStyle = '#101310a6'; c.stroke();
  c.lineWidth = 2; c.strokeStyle = color; c.stroke();
}
export const tagTop = () => Math.max(108, (G.hudTop || 0) + 22);
function tag(c, str, x, y, color = BONE, interact = false) {
  font(c, 14, 600);
  const tw = Math.min(c.measureText(str).width, keepL + keepR ? width - keepL - keepR - 70 : width * .5);
  x = tw ? limit(x, keepL + tw / 2 + (interact ? 48 : 20), width - keepR - tw / 2 - 20) : limit(x, 30, width - 30);     // a bare marker stays over its thing
  // Below whatever the top of the HUD drew last frame (the objective, a refusal under it): a world label never sits on it.
  y = limit(y, tagTop(), height - 68);
  if (interact) {
    const key = tw ? x - tw / 2 - 27 : x;
    if (tw > 0) shadow(c, x - 14, y, (tw + 64) * .98, 42);
    rect(c, key - 12, y - 12, 24, 24, color);
    text(c, '{USE}', key, y + 1, 15, DARK, 700, 'center');
    line(c, key, y + 14, key, y + 28, color);
  } else shadow(c, x, y, tw + 44, 36);
  if (tw > 0) text(c, str, x, y, 14, color, 600, 'center', tw);
}
export const edgeTags = [];                         // the names on the screen's edge this frame (arrow)
function arrow(c, target, color, title) {
  if (visible(over(target, .5, 0))) return false;
  const p = G.player, len = distance(target, p);
  if (len < 1) return false;
  const a = over(p, .5, 0), b = G.toScreen(p.x + (target.x - p.x) * 60 / len, p.y + (target.y - p.y) * 60 / len, .5);
  const angle = Math.atan2(b.y / unit - safe.t - a.y, b.x / unit - safe.l - a.x);
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const k = Math.min((width / 2 - 40) / Math.abs(dx), (height / 2 - 140) / Math.abs(dy));
  const x = width / 2 + dx * k, y = height / 2 + dy * k;
  if (title) {
    // Two arrows the same way (a seam and the way out): their names stack, never one over the other.
    let ty = y - dy * 30;
    const tx = x - dx * 82;
    for (let i = 0; i < 4 && edgeTags.some(t => Math.abs(t.x - tx) < 190 && Math.abs(t.y - ty) < 24); i++) ty += ty > height / 2 ? -26 : 26;
    edgeTags.push({ x: tx, y: ty });
    tag(c, title + ' · ' + Math.round(len / 32) + 'm', tx, ty);
  }
  c.save(); c.translate(x, y); c.rotate(angle);
  c.beginPath(); c.moveTo(-6, -10); c.lineTo(6, 0); c.lineTo(-6, 10);
  c.moveTo(-10, 0); c.lineTo(-27, 0);
  c.strokeStyle = DARK; c.lineWidth = 6; c.stroke(); c.strokeStyle = color; c.lineWidth = 3; c.stroke();
  c.restore(); return true;
}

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
    ways.forEach(([at, name], i) => destination(c, at, name, i === 0, G.residents.some(r => r.dazed && r.outT > 0 && distance(r, at) < 80)));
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
  if (G.stage !== 0 || !m || !isFinite(m.x) || !isFinite(m.y) || G.dialog) return false;
  const hint = G.hint;
  if (hint && (hint.kind === 'clock' && m.lead === 'clock' || Math.hypot(hint.x - m.x, hint.y - m.y) < 30)) return false;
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
export function field(c, w, h, scale, d, fl) {
  unit = scale; width = w; height = h;
  edgeTags.length = 0;
  mapWho = fl?.who || null; G.markWho = mapWho;       // the 3D marks over heads read the same target (src/render3d.js)
  const p = G.player, hint = G.hint;
  // On a phone a label in the world keeps out from under the thumbs: clear of the vitals and of the buttons.
  keepL = d.touch ? (d.lefty ? 232 : 196) : 0; keepR = d.touch ? (d.lefty ? 196 : 232) : 0;
  if (!d.real && G.stage >= 4) residents(c, fl, d);
  if (!d.real) guideMark(c, d);
  if (hint && (!p.channel || d.real) && !turn.banner) {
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
    tag(c, str, q.behind ? w / 2 : q.x, y, d.fg, key);
  }
  if (d.real || !p.channel) return;
  const q = over(p, .5, 0);
  const x = limit(q.x, 55, w - 55), y = limit(q.y, 156, h - 68);
  if (p.channel) {
    progress(c, x, y, 33, p.channel.t / p.channel.total, BONE);
    tag(c, p.channel.label, x, y - 61);
  }
}

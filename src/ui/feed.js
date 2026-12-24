// Argus's hacks, drawn. Two layers:
//   drawHackWorld  marks standing in the street, in screen pixels, for whichever view is up (the 3D city or the flat
//                  map hand it their own projection). With Iris: the cameras' cones, Argus's open doors, the jams.
//                  On the street feed also: everything in Argus's reach, the lit target, the upload, Iris herself.
//   drawWatch      the feed's own HUD, in instrument units: scanlines, slack and trace, the three hacks, the controls.
import { G } from '../state.js';
import { CAMS, DOORS, HACKS, HK, hackRows, refusal, kindOf, targetsInReach } from '../hacks.js';
import { deep } from '../deep.js';
import { hall } from '../hall.js';
import { T, BUILD, tileAt } from '../world.js';
import { BONE, RED, BLUE, MONO, rect, text, label, limit, TAU } from './paint.js';
import { Nm, Up, poss, up, NO_TARGET } from '../names.js';
import { hallOpen } from '../switching.js';
import { PROMPTS } from '../prompts.js';

export const GREEN = '#7dffb0';
const G_RGB = '125,255,176', R_RGB = '255,80,52', B_RGB = '172,222,241';
const near = (e, p, r) => Math.abs(e.x - p.x) < r && Math.abs(e.y - p.y) < r;
// Where a target is drawn: a camera at its head, a door at the doorway she would use, a junction on the road.
export function anchor(tg) {
  if (tg.kind === 'cam') return [tg.x, tg.y, tg.h];
  if (tg.kind === 'notice') return [tg.x, tg.y, 1.5];             // Control's notice, at eye height on its wall
  if (tg.kind === 'door') { const p = G.player, f = Math.hypot(p.x - tg.front.x, p.y - tg.front.y) < Math.hypot(p.x - tg.far.x, p.y - tg.far.y) ? tg.front : tg.far; return [f.x, f.y, 1.3]; }
  return [tg.x, tg.y, 0.1];
}

// P: { proj(x, y, h) -> { x, y, behind }, poly([[x, y, h], ...]) -> path begun on ctx, or false; px: pixels per world pixel, roughly }
// A camera's fan on the ground fades out toward the bottom of the picture (P.fadeY: the screen's height, in the follow
// view). Seen from over her shoulder, a fan she stands in ran under the lens and filled the bottom of the screen with a
// big red wedge (Batch E QA); now it reads where it is far enough away to read, and is gone by the bottom edge.
export const FAN = { from: 0.6, to: 0.97 };
export function fanInk(c, P, [rgb, a]) {
  const h = P.fadeY ? P.fadeY() : 0;           // 0 on Max's feed (and the flat view has none): a flat fill there
  if (!(h > 0) || !c.createLinearGradient) return `rgba(${rgb},${a})`;
  const g = c.createLinearGradient(0, h * FAN.from, 0, h * FAN.to);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  return g;
}
export function drawHackWorld(c, P) {
  const p = G.player, s = G.hacks, watch = G.watch;
  if (!s || !p || G.stage < 4) return;
  const t = G.t, centre = watch ? { x: watch.camX, y: watch.camY } : p, R = watch ? 1100 : 760;
  c.save(); c.lineJoin = 'round';
  // The cameras: a pale fan where each one is looking, red as it settles on her (danger), green and still while looped
  // (Max's help: one colour language, src/ui/field.js).
  for (const cm of CAMS) {
    if (!near(cm, centre, R)) continue;
    // Each edge of the fan stops at the first wall, as the camera's own sight does.
    const frozen = cm.frozen > 0, hot = limit(cm.spot / HK.camSpot), pts = [[cm.x, cm.y, 0.06]];
    for (let i = 0; i <= 10; i++) { const a = cm.look - HK.camCone + 2 * HK.camCone * i / 10, r = sightTo(cm, a); pts.push([cm.x + Math.cos(a) * r, cm.y + Math.sin(a) * r, 0.06]); }
    c.beginPath();
    if (P.poly(pts)) {
      const fill = frozen ? [G_RGB, 0.06] : hot > 0 ? [R_RGB, 0.06 + 0.14 * hot] : ['255,245,220', watch ? 0.09 : 0.05];
      const edge = frozen ? [G_RGB, 0.5] : hot > 0 ? [R_RGB, 0.7] : ['255,245,220', watch ? 0.3 : 0.16];
      c.fillStyle = fanInk(c, P, fill); c.fill();
      c.setLineDash(frozen ? [6, 6] : []); c.lineWidth = 1.2;
      c.strokeStyle = fanInk(c, P, edge); c.stroke(); c.setLineDash([]);
    }
    const q = P.proj(cm.x, cm.y, cm.h + 0.5);
    if (q.behind || (P.seen && !P.seen(cm.x, cm.y, cm.h))) continue;
    if (frozen) tag(c, q.x, q.y - 6, 'LOOPED ' + Math.ceil(cm.frozen) + 's', GREEN);
    else if (hot > 0.05) tag(c, q.x, q.y - 6, 'CAMERA', RED);
  }
  // Doors Argus has opened: both doorways lit, with the time left.
  for (const d of DOORS) {
    if (!(d.open > 0) || !near(d, centre, R)) continue;
    const k = d.open < 3 ? 0.5 + 0.5 * Math.sin(t * 14) : 1;
    let lit = null;
    for (const at of [d.front, d.far]) if (!P.seen || P.seen(at.x, at.y, 1.2)) { frame(c, P, d, at, `rgba(${G_RGB},${0.9 * k})`, 2.2); lit = lit || at; }
    const q = lit && P.proj(lit.x, lit.y, 2.6);
    if (q && !q.behind) tag(c, q.x, q.y, `${up(poss(Nm.max))} DOOR ` + Math.ceil(d.open) + 's', GREEN);
  }
  // Jammed junctions: a ring of hazard marks on the road.
  for (const j of s.jams) {
    if (!near(j, centre, R + j.r)) continue;
    c.beginPath(); let any = false;
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU + t * 0.4, b = a + 0.12;
      const A = P.proj(j.x + Math.cos(a) * j.r, j.y + Math.sin(a) * j.r, 0.08), B = P.proj(j.x + Math.cos(b) * j.r, j.y + Math.sin(b) * j.r, 0.08);
      if (A.behind || B.behind || (P.seen && !watch && !P.seen(j.x + Math.cos(a) * j.r, j.y + Math.sin(a) * j.r, 0.3))) continue;
      c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); any = true;
    }
    if (any) { c.strokeStyle = `rgba(${G_RGB},0.85)`; c.lineWidth = 3; c.stroke(); }      // Max's jam: his help, green
    const q = P.proj(j.x, j.y, 0.5);
    if (!q.behind && (!P.seen || P.seen(j.x, j.y, 0.6))) tag(c, q.x, q.y, 'JAMMED ' + Math.ceil(j.t) + 's', GREEN);
  }
  if (watch) feedMarks(c, P, watch);
  c.restore();
}

function frame(c, P, d, at, color, width) {
  // A doorway on the wall it is cut into: which wall is told by which side of the building the door stands.
  const b = d.b, w = 0.45 * T, ht = 2.3;
  const side = at.y > b.y + b.ph ? 'S' : at.y < b.y ? 'N' : at.x < b.x ? 'W' : 'E';
  const wy = side === 'S' ? b.y + b.ph : side === 'N' ? b.y : at.y, wx = side === 'W' ? b.x : side === 'E' ? b.x + b.pw : at.x;
  const pts = side === 'S' || side === 'N' ? [[wx - w, wy, 0.05], [wx + w, wy, 0.05], [wx + w, wy, ht], [wx - w, wy, ht]] : [[wx, wy - w, 0.05], [wx, wy + w, 0.05], [wx, wy + w, ht], [wx, wy - w, ht]];
  c.beginPath();
  if (!P.poly(pts)) return;
  c.fillStyle = color.replace(/[\d.]+\)$/, '0.16)'); c.fill();
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

function tag(c, x, y, str, color) {
  c.font = `700 11px ${MONO}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const w = c.measureText(str).width + 10;
  c.fillStyle = 'rgba(8,14,20,0.78)'; c.fillRect(x - w / 2, y - 9, w, 18);
  c.fillStyle = color; c.fillText(str, x, y + 0.5);
}

// Corner brackets round a point.
function brackets(c, x, y, r, color, width) {
  const k = r * 0.45;
  c.strokeStyle = color; c.lineWidth = width; c.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    c.moveTo(x + sx * r, y + sy * (r - k)); c.lineTo(x + sx * r, y + sy * r); c.lineTo(x + sx * (r - k), y + sy * r);
  }
  c.stroke();
}

// How far a camera sees along one bearing before a building stops it.
function sightTo(cm, a) {
  const cx = Math.cos(a), cy = Math.sin(a);
  for (let d = 16; d <= HK.camRange; d += 16) if (tileAt(Math.floor((cm.x + cx * d) / T), Math.floor((cm.y + cy * d) / T)) === BUILD) return d - 8;
  return HK.camRange;
}
const NAME = { cam: 'CAMERA', door: 'DOOR', traffic: 'JUNCTION', notice: 'NOTICE' };
function feedMarks(c, P, f) {
  const p = G.player, s = G.hacks, t = G.t;
  // Argus's reach round Iris, and Iris in her doorway.
  c.beginPath(); let first = true;
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * TAU, q = P.proj(p.x + Math.cos(a) * HK.reach, p.y + Math.sin(a) * HK.reach, 0.1);
    if (q.behind) { first = true; continue; }
    if (first) c.moveTo(q.x, q.y); else c.lineTo(q.x, q.y); first = false;
  }
  c.setLineDash([3, 7]); c.strokeStyle = `rgba(${G_RGB},0.45)`; c.lineWidth = 1.5; c.stroke(); c.setLineDash([]);
  const w = P.proj(p.x, p.y, 2.4);
  if (!w.behind) {
    c.fillStyle = BONE; c.beginPath(); c.moveTo(w.x, w.y + 8); c.lineTo(w.x - 7, w.y - 4); c.lineTo(w.x + 7, w.y - 4); c.closePath(); c.fill();
    tag(c, w.x, w.y - 18, 'IRIS · HIDING', BONE);
  }
  // Everything he could take from here, softly; the lit one, hard.
  for (const tg of targetsInReach()) {
    if (tg === f.sel) continue;
    const q = P.proj(...anchor(tg));
    if (q.behind) continue;
    const busy = refusal(kindOf(tg), tg);
    brackets(c, q.x, q.y, 9, busy && !/slack|cooling|uploading/.test(busy) ? 'rgba(255,245,220,0.35)' : `rgba(${G_RGB},0.75)`, 1.5);
  }
  const sel = f.sel, up = s.up;
  if (sel) {
    const id = kindOf(sel), q = P.proj(...anchor(sel)), busy = refusal(id, sel), no = busy === 'uploading' ? null : busy, pulse = 1 + 0.08 * Math.sin(t * 9);
    if (!q.behind) {
      brackets(c, q.x, q.y, 17 * pulse, no ? RED : GREEN, 2.5);
      const h = HACKS[id];
      tag(c, q.x, q.y + 30, `${NAME[id]} · ${h.label} · ${h.cost} ${Up.hackTime} · +${h.trace} TRACE`, no ? BONE : GREEN);
      if (no) tag(c, q.x, q.y + 50, no.toUpperCase(), RED);
    }
  }
  if (up) {
    const q = P.proj(...anchor(up.tg));
    if (!q.behind) {
      const k = limit(up.t / up.dur);
      c.strokeStyle = `rgba(${G_RGB},0.25)`; c.lineWidth = 4; c.beginPath(); c.arc(q.x, q.y, 24, 0, TAU); c.stroke();
      c.strokeStyle = GREEN; c.beginPath(); c.arc(q.x, q.y, 24, -Math.PI / 2, -Math.PI / 2 + k * TAU); c.stroke();
      tag(c, q.x, q.y - 38, up.noticed ? `UPLOADING · A ${Up.watcher} IS WATCHING` : 'UPLOADING', up.noticed ? RED : GREEN);
    }
  }
  // The cursor itself, on the ground.
  const q = P.proj(f.x, f.y, 0.1);
  if (!q.behind) { c.strokeStyle = `rgba(${G_RGB},0.8)`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(q.x - 9, q.y); c.lineTo(q.x + 9, q.y); c.moveTo(q.x, q.y - 9); c.lineTo(q.x, q.y + 9); c.stroke(); }
}

/* ---------- the feed's HUD ---------- */

const STATE = { ready: 'READY', dry: `NO ${Up.hackTime}`, cooling: '', uploading: 'UPLOADING', locked: 'LOCKED', notarget: NO_TARGET };
export function drawWatch(c, w, h, d) {
  const f = G.watch, still = G.calm || d.still, now = G.t;
  // A console screen: scanlines, a green cast, and now and then a band that rolls.
  rect(c, -20, -20, w + 40, h + 40, 'rgba(20,90,50,0.07)');
  c.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
  if (!still) { const by = ((now * 90) % (h + 120)) - 60; rect(c, 0, by, w, 26, 'rgba(125,255,176,0.035)'); }
  const done = f.done && now - f.done.t < 0.35;
  if (done && !still) for (let i = 0; i < 5; i++) rect(c, 0, Math.random() * h, w, 2 + Math.random() * 6, 'rgba(125,255,176,0.18)');
  // Top left: whose screen this is.
  const blink = Math.floor(now * 2) % 2 || still;
  if (blink) { c.fillStyle = RED; c.beginPath(); c.arc(26, 26, 5, 0, TAU); c.fill(); }
  label(c, `${Up.max}  /  STREET FEED  /  IRIS'S BLOCK`, 40, 27, GREEN, 'left', w * 0.5, 12);
  // Top right: what he has, and how loud he has been.
  // On a phone the hacks are the pills under the thumb, so only the two meters are drawn, under the title.
  const op = G.op, mw = d.compact ? 150 : 210, mx = d.touch ? 40 : w - mw - 24, my = d.touch ? 34 : 0;
  meter(c, mx, 18 + my, mw, Up.hackTime, op.slack / op.slackMax, Math.floor(op.slack) + '/' + op.slackMax, BLUE);
  const tr = deep.trace, hot = tr >= HK.hot;
  meter(c, mx, 50 + my, mw, 'TRACE', tr / 100, deep.shut > 0 ? 'LINE CUT ' + Math.ceil(deep.shut) + 's' : Math.round(tr) + (hot ? ' · HOT' : ''), hot || deep.shut > 0 ? RED : '#ffc446', HK.hot / 100);
  // The three hacks, down the right.
  let y = 96;
  if (!d.touch) for (const r of hackRows()) {
    const lit = f.sel && kindOf(f.sel) === r.id, ready = r.state === 'ready';
    rect(c, mx - 4, y - 4, mw + 8, 46, lit ? 'rgba(125,255,176,0.14)' : 'rgba(8,14,20,0.6)');
    if (lit) rect(c, mx - 4, y - 4, 3, 46, GREEN);
    text(c, PROMPTS['hack' + r.n] ? '{hack' + r.n + '}' : String(r.n), mx + 6, y + 9, 13, ready ? GREEN : BONE, 700);      // never a raw {hackN}
    label(c, r.label, mx + 34, y + 9, r.state === 'locked' ? 'rgba(255,245,220,0.45)' : BONE, 'left', mw - 40, 11);
    const sub = r.state === 'locked' ? r.from : r.state === 'cooling' ? `cooling ${Math.ceil(r.cool)}s` : r.state === 'notarget' ? `${STATE.notarget}  ·  ${r.why}` : `${r.cost} ${Nm.hackTime}  ·  +${r.trace} trace  ·  ${STATE[r.state]}`;
    text(c, sub, mx + 34, y + 27, 11, r.state === 'dry' ? RED : r.state === 'notarget' ? 'rgba(255,245,220,0.55)' : r.state === 'locked' ? 'rgba(255,245,220,0.45)' : 'rgba(255,245,220,0.8)', 500, 'left', mw - 40, MONO);
    if (r.state === 'cooling') rect(c, mx + 34, y + 36, (mw - 40) * (1 - r.cool / r.coolOf), 2, GREEN);
    y += 52;
  }
  // A Drone on Argus in the Hall: he cannot see it from here, so the screen says so.
  if (hall.seen > 0) {
    const k = limit(hall.seen);
    rect(c, w / 2 - 190, 54, 380, 34, `rgba(120,20,10,${0.6 + 0.3 * k})`);
    rect(c, w / 2 - 190, 84, 380 * k, 4, RED);
    label(c, `A DRONE HAS SEEN ${Up.max}  ·  {feedleave} TO MOVE`, w / 2, 71, BONE, 'center', 370, 12);
  }
  // Bottom: what just happened (his own line, or a refusal), then the controls.
  const msg = f.no && now - f.no.t < 2 ? { text: f.no.text, color: RED } : f.line && now - f.line.t < 5 ? { text: `${Nm.max}: ` + f.line.text, color: GREEN } : null;
  const my2 = h - (d.touch ? 24 : 78), mw2 = Math.min(560, w - (d.touch ? 460 : 360));
  if (msg) { rect(c, w / 2 - mw2 / 2, my2 - 14, mw2, 28, 'rgba(8,14,20,0.75)'); text(c, msg.text, w / 2, my2, 14, msg.color, 600, 'center', mw2 - 20); }
  if (!d.touch) {
    rect(c, 0, h - 52, w, 52, 'rgba(8,14,20,0.55)');
    text(c, '{pan}  Look along the street     {hackgo}  Hack the lit one     {hacks}  By number     {hackcycle}  Next     {scripts}  Scripts     ' + (hallOpen() ? '{feedleave}  Stand up     ' : '') + '{wren}  Back to Iris',
      w / 2, h - 26, 13, BONE, 500, 'center', w - 40);
  }
}

function meter(c, x, y, w, name, k, value, color, mark = null) {
  label(c, name, x, y + 6, BONE, 'left', 60, 10);
  text(c, value, x + w, y + 6, 11, color, 700, 'right', w - 60, MONO);
  rect(c, x, y + 14, w, 6, 'rgba(255,245,220,0.15)');
  rect(c, x, y + 14, w * limit(k), 6, color);
  if (mark != null) rect(c, x + w * mark - 1, y + 11, 2, 12, BONE);
}

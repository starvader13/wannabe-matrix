// Danger from out of view (Batch H, the fairness audit). With three or four Watchers round her, 40-45% of the blows on a
// player who does not turn came from behind, where the glint over the attacker's head is off the screen. Each blow
// winding up at her, and each pistol aimed at her, from off the screen gets a small red chevron at the edge of the
// picture, on the line towards it (red is danger, the markers' colour language). The glint's ping is panned to the
// same side (src/audio.js tellPan). Drawn by src/render3d.js; the placing is here, plain, for the tests.
import { live, TELL } from '../combat.js';
import { PISTOL } from '../guns.js';

export const EDGE_THREAT = { mx: 54, my: 78, size: 9, nudge: 8, maxNudge: 64 };

// A blow winding up at her, or a pistol raised at her (a Caller's raised arm is a call, not a shot).
export const threatOf = (e, p) => !!e && !!p && e !== p && e.target === p && live(e) && !e.leaving && !e.away && !e.dying &&
  ((e.atk && e.atk.phase === 'windup') || (e.aimT > 0 && e.variant !== 'caller'));
// How near it is to landing, 0..1: a blow's wind-up, or the pistol's aim (src/guns.js PISTOL.aim).
export function threatK(e) {
  if (e.atk && e.atk.phase === 'windup') return Math.min(1, Math.max(0, 1 - e.atk.t / (e.atk.total || 1)));
  return Math.min(1, Math.max(0, 1 - (e.aimT || 0) / PISTOL.aim));
}
const hits = (b, x, y, r) => x + r > b[0] && x - r < b[2] && y + r > b[1] && y - r < b[3];
// A point on an ellipse inset from the edges, in the direction (dx, dy) from the middle of the screen. The ellipse keeps
// clear of the corners, where the vitals, the map and the buttons are; one that would sit on a box already drawn
// (src/ui/field.js taken, as G.tagBoxes) steps in towards the middle until it is clear.
export function edgePoint(dx, dy, sw, sh, boxes = []) {
  const E = EDGE_THREAT, a = Math.atan2(dy, dx), rx = Math.max(20, sw / 2 - E.mx), ry = Math.max(20, sh / 2 - E.my);
  let x = sw / 2 + Math.cos(a) * rx, y = sh / 2 + Math.sin(a) * ry;
  for (let n = 0; n < E.maxNudge && boxes.some(b => hits(b, x, y, E.size + 4)); n += E.nudge) { x -= Math.cos(a) * E.nudge; y -= Math.sin(a) * E.nudge; }
  return { x, y, a };
}
// The chevrons for this frame. where(e): { on } when it is on the screen, else { dx, dy } the way to it from the middle.
export function edgeThreats(p, foes, where, sw, sh, boxes = []) {
  const out = [];
  for (const e of foes) {
    if (!threatOf(e, p)) continue;
    const w = where(e);
    if (!w || w.on) continue;
    const gun = !(e.atk && e.atk.phase === 'windup');
    out.push({ e, gun, k: threatK(e), tell: !gun && e.atk.t < TELL, ...edgePoint(w.dx, w.dy, sw, sh, boxes) });
  }
  return out;
}
// One chevron: solid for a blow (bigger in its tell), an outline for a pistol's aim.
export function drawThreat(ctx, t, rgb) {
  const s = EDGE_THREAT.size * (t.tell ? 1.25 : 1);
  ctx.save();
  ctx.translate(t.x, t.y); ctx.rotate(t.a);
  ctx.globalAlpha = 0.45 + 0.55 * t.k;
  ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.8); ctx.lineTo(-s * 0.2, 0); ctx.lineTo(-s * 0.6, s * 0.8); ctx.closePath();
  if (t.gun) { ctx.strokeStyle = `rgb(${rgb})`; ctx.lineWidth = 1.6; ctx.stroke(); }
  else { ctx.fillStyle = `rgb(${rgb})`; ctx.fill(); }
  ctx.restore();
}

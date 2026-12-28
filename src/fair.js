// What knocked her down, and one thing to try (Batch H, the fairness audit). The knockout screen used to say only that
// Control was tidying up, under a tally of three marks that no longer meant anything. Every blow and bolt that lands on
// her is noted here (src/agents.js onHit); at the knockout the biggest share of the last stretch of the fight becomes a
// short card: what hit her, how much of the damage it did, and a tip that answers it (src/ui/notices.js announce).
import { G } from './state.js';
import { angDiff } from './util.js';
import { Nm, poss } from './names.js';

export const KO_CARD = { window: 25, behind: 1.75 };          // seconds of the fight it looks back over; "behind" past 100°
export const hurtLog = [];

// Which of the answers a blow calls for. `f` the one who struck, `kind` the blow (src/combat.js ATK) or 'shot'.
export function causeOf(f, kind, p = G.player) {
  if (kind === 'shot') return 'shot';
  if (!kind) return 'wall';                                   // thrown into a car or a bench (src/combat.js slam)
  if (f && f.kind === 'registrar') return kind === 'slam' ? 'slam' : 'warden';
  if (kind === 'snap') return 'snap';
  if (f && p && isFinite(f.x) && isFinite(p.facing) && Math.abs(angDiff(Math.atan2(f.y - p.y, f.x - p.x), p.facing)) > KO_CARD.behind) return 'behind';
  return 'blows';
}
export function noteHurt(f, kind, dmg, p = G.player) {
  if (!(dmg > 0)) return;
  const now = G.t || 0;
  hurtLog.push({ t: now, cause: causeOf(f, kind, p), dmg });
  while (hurtLog.length && (hurtLog[0].t < now - KO_CARD.window || hurtLog.length > 60)) hurtLog.shift();
}

export const CAUSE = {
  shot: () => 'Pistol shots',
  wall: () => 'Thrown into cars and benches',
  slam: () => `The ${poss(Nm.warden)} big swing`,
  warden: () => `The ${poss(Nm.warden)} quick blows`,
  snap: () => 'Quick stop-hits',
  behind: () => 'Blows from behind you',
  blows: () => `${poss(Nm.watchers)} fists`,
};
export const TIP = {
  shot: () => 'Break its line of sight, or take the pistol from it.',
  wall: () => 'Keep open street behind you when they press: a blow can drive you into a car or a bench.',
  slam: () => 'The big swing is wide: dodge in toward it, past its shoulder, then hit it while it recovers. Backing off keeps you in its reach.',
  warden: () => 'It swings twice: dodge each blow, then hit it while it recovers.',
  snap: () => 'One hovering just out of reach is waiting for your kick: dodge first, then strike.',
  behind: () => 'A red mark at the edge of the screen is a blow coming from out of view: dodge on it.',
  blows: () => 'Dodge when the white glint flashes, then hit back.',
};

// The card for the knockout now: { cause, tip }, or a plain one when nothing was noted. The log starts again.
export function koCard(now = G.t || 0) {
  const by = {};
  let total = 0;
  for (const h of hurtLog) if (h.t >= now - KO_CARD.window) { by[h.cause] = (by[h.cause] || 0) + h.dmg; total += h.dmg; }
  hurtLog.length = 0;
  let best = null;
  for (const k of Object.keys(by)) if (!best || by[k] > by[best]) best = k;
  if (!best) return { cause: '', tip: TIP.blows(), key: null };
  return { cause: `${CAUSE[best]()}: ${Math.round(100 * by[best] / total)}% of the damage`, tip: TIP[best](), key: best };
}

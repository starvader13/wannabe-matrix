// One callout at a time (Batch E, QA 2026-12-24). The fight's words over heads (RIPOSTE, PARRIED, FEINT, the broken guard,
// COUNTER, FLANK...), the lessons' marks (CLEAN, HIT, EARLY, src/script/lessons.js FLOAT) and the blows' numbers all
// share one channel: the newest word is drawn large, an older one fades in a blink; numbers keep one per person.
// In slow motion there is less: the newest word, or failing that the newest number, and nothing else.
// Speech in the street (tone 'say') has its own plates and is not a callout.
// Pure: it reads the floaters and says how to draw each one (src/render3d.js draws them; tests/callouts.test.mjs).

// A floater with gold: true (a lesson's NOW, src/lessons.js showNow) is drawn in the lessons' gold by both renderers.
export const FLOAT_GOLD = '#ffd27a';
export const CALLOUT = {
  fade: 0.14,          // seconds an older word lasts once a newer one is up
  olderAlpha: 0.55,    // and how strongly it shows while it goes
  olderScale: 0.82,
  leadScale: 1.25,     // the newest word, larger than the old fixed size
};

import { FLOAT } from '../script/lessons.js';

// Only the fight's own words (tone 'fight': src/mind/fight.js say, src/combat.js), the lessons' marks (their FLOAT words,
// src/lessons.js) and the blows' numbers (tone 'dmg') are callouts. Everything else over a head (a hack's name, NO OFFER,
// CAMERA, SEARCHING, BETWEEN TICKS, speech) keeps its own drawing and never takes the lead from a RIPOSTE.
const LESSON = new Set(Object.values(FLOAT));
export const inChannel = f => !!f && (f.tone === 'fight' || f.tone === 'dmg' || (f.tone == null && LESSON.has(f.text)));
const live = f => f && f.t < f.life && inChannel(f);
const newest = list => list.reduce((a, f) => (!a || f.t < a.t ? f : a), null);

// Returns a Map: floater -> { alpha, scale, row, lead }. A floater not in it is not drawn this frame.
export function arrange(floaters, { slow = false } = {}) {
  const out = new Map(), words = [], nums = [];
  for (const f of floaters || []) if (live(f)) (f.tone === 'dmg' ? nums : words).push(f);
  const lead = newest(words);
  for (const f of words) {
    if (f === lead) { out.set(f, { alpha: 1, scale: CALLOUT.leadScale, row: 0, lead: true }); continue; }
    if (slow) continue;
    const a = 1 - lead.t / CALLOUT.fade;                 // the newer word came up lead.t seconds ago
    if (a > 0) out.set(f, { alpha: a * CALLOUT.olderAlpha, scale: CALLOUT.olderScale, row: 1, lead: false });
  }
  if (slow) {
    if (!lead) { const n = newest(nums); if (n) out.set(n, { alpha: 1, scale: 1, row: 0, lead: true }); }
    return out;
  }
  // Numbers: the newest per person; an older one on the same person fades as quickly as an older word.
  const byOwner = new Map();
  for (const f of nums) { const k = f.owner || f; const b = byOwner.get(k); if (!b || f.t < b.t) byOwner.set(k, f); }
  for (const f of nums) {
    const top = byOwner.get(f.owner || f);
    if (f === top) { out.set(f, { alpha: 1, scale: 1, row: 0, lead: true }); continue; }
    const a = 1 - top.t / CALLOUT.fade;
    if (a > 0) out.set(f, { alpha: a * CALLOUT.olderAlpha, scale: CALLOUT.olderScale, row: 1, lead: false });
  }
  return out;
}

// Keep a callout clear of the prompts and labels on screen. box: [x0, y0, x1, y1] in the same pixels as the callout.
// The callout steps up until it no longer overlaps any of them (at most a few steps), and never above the top margin.
export function clearOf(x, y, w, h, boxes, top = 0) {
  const hit = Y => (boxes || []).some(b => x - w / 2 < b[2] && x + w / 2 > b[0] && Y - h / 2 < b[3] && Y + h / 2 > b[1]);
  let Y = y;
  for (let i = 0; i < 8 && hit(Y); i++) {
    const over = (boxes || []).filter(b => x - w / 2 < b[2] && x + w / 2 > b[0] && Y - h / 2 < b[3] && Y + h / 2 > b[1]);
    Y = Math.min(...over.map(b => b[1])) - h / 2 - 4;
  }
  return Math.max(top + h / 2, Y);
}

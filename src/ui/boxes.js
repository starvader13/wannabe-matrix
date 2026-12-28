// Boxes on the glass that a part of the HUD has claimed, so the others keep off them (Batch H stream C).
// Anything drawn in one place that other things must keep clear of claims its box while it draws; everything else
// reads the claims a frame late (the subtitles are drawn after the world's labels, the fight's chevrons in another
// pass), which is soon enough for lettering that moves no faster than the camera.
//
//   claim(who, x0, y0, x1, y1)   this frame, in CSS pixels of the whole canvas (not HUD units, not device pixels)
//   claimed()                    last frame's claims: [{ who, x0, y0, x1, y1 }], read only
//   turnBoxes()                  once a frame, by drawHUD before anything is drawn (src/ui.js)
//
// Today: the subtitles ('control', 'max', 'voice', 'cinema' from src/ui/notices.js) and Iris's thought on a phone
// ('thought'). The edge labels and the world's tags keep off all of them (src/ui/field.js). Another stream's strip or
// chevrons only has to claim its box to be kept clear of.
const now = [], last = [];
export function claim(who, x0, y0, x1, y1) {
  if (!(x1 > x0 && y1 > y0)) return;
  now.push({ who, x0, y0, x1, y1 });
}
export const claimed = () => last;
export function turnBoxes() {
  last.length = 0;
  for (const b of now) last.push(b);
  now.length = 0;
}
// For tests: forget every claim.
export function clearBoxes() { now.length = 0; last.length = 0; }

// Keep a box drawn over the world (a speech plate, a word over a head) whole on the glass (Batch I: a resident's line at
// the left edge of a phone showed as "…uesday." on a dark plate cut by the screen's edge). x, y: where its middle wants
// to be; w, h: its size; sw, sh: the screen; m: the margin it keeps; safe: a notch or home bar's insets { l, r, t, b }.
// Returns its middle, moved in as little as it takes; or null when the box at its own place would not touch the screen at
// all (its middle more than `far` of its size past an edge): someone off screen is not pinned to the edge, nothing is
// drawn, as before. All in the same pixels.
export function onGlass(x, y, w, h, sw, sh, m = 6, safe = null, far = 0.5) {
  if (x + w * far < 0 || x - w * far > sw || y + h * far < 0 || y - h * far > sh) return null;
  const l = m + (safe?.l || 0), r = sw - m - (safe?.r || 0), t = m + (safe?.t || 0), b = sh - m - (safe?.b || 0);
  const cx = w >= r - l ? (l + r) / 2 : Math.min(r - w / 2, Math.max(l + w / 2, x));
  const cy = h >= b - t ? (t + b) / 2 : Math.min(b - h / 2, Math.max(t + h / 2, y));
  return { x: cx, y: cy };
}
// A speech plate's place: over the speaker (x, y), on the glass, and clear of any plate already drawn this frame: a later
// line stands over an earlier one, or under it when there is no room above. plates: [{ x, y, w }] so far; this one is
// added. h: the plate's height; u: the lettering scale. Null: not drawn (its speaker is off screen, or there is no
// clear place for it: the earlier line is left readable).
export function placeSpeech(x, y, w, h, plates, sw, sh, u = 1, safe = null) {
  const start = onGlass(x, y, w, h, sw, sh, 6 * u, safe);
  if (!start) return null;
  const hits = at => plates.find(b => Math.abs(b.x - at.x) < (b.w + w) / 2 + 4 * u && Math.abs(b.y - at.y) < h + 3 * u);
  for (const dir of [-1, 1]) {
    let at = start;
    for (let k = 0; k < 6; k++) {
      const over = hits(at);
      if (!over) { plates.push({ x: at.x, y: at.y, w }); return at; }
      const next = onGlass(at.x, over.y + dir * (h + 4 * u), w, h, sw, sh, 6 * u, safe, Infinity);
      if (Math.abs(next.y - at.y) < 0.5) break;          // against the edge: no room this way
      at = next;
    }
  }
  return null;
}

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

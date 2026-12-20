// Places on the flat picture that can be touched or clicked. Whatever draws a row, a choice or a slider says where it
// is while drawing it, in its own coordinates; the place is kept in screen pixels. The list is rebuilt every frame.
// A zone: { x, y, w, h, tap(), over(), drag(f) }. over: a finger is resting on it. drag: 0 to 1 across its width.
import { G } from '../state.js';
const list = [];
export const clearZones = () => { list.length = 0; };
export function zone(c, x, y, w, h, on) {
  const m = c.getTransform?.(), k = G.dpr || 1;
  const z = m && Number.isFinite(m.a) ? { x: (m.a * x + m.e) / k, y: (m.d * y + m.f) / k, w: m.a * w / k, h: m.d * h / k } : { x, y, w, h };
  list.push(Object.assign(z, on));
  return z;
}
// The last one drawn is on top. grow: a fingertip is not a point, so a near miss still counts.
export function zoneAt(x, y, grow = 0) {
  for (let i = list.length - 1; i >= 0; i--) {
    const z = list[i];
    if (x >= z.x - grow && x <= z.x + z.w + grow && y >= z.y - grow && y <= z.y + z.h + grow) return z;
  }
  return null;
}
export const zones = () => list;

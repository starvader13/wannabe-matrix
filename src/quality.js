// The graphics quality the player asked for. 'auto' lets the 3D view step down by itself when frames run slow.
// This file is the agreed contract between the Settings screen and the renderer: setQuality, getQuality,
// QUALITY_LEVELS. It only stores the choice and tells whoever is listening; the renderer decides what each level means.
export const QUALITY_LEVELS = ['auto', 'low', 'medium', 'high'];
const KEY = 'quality', listeners = [];
let level = 'auto';
const bare = typeof process !== 'undefined' && !!process.versions?.node;        // node's own storage only warns; tests define a plain one
const disk = () => { try { if (bare && !Object.getOwnPropertyDescriptor(globalThis, 'localStorage')?.value) return null; return globalThis.localStorage || null; } catch (e) { return null; } };
try { const v = disk()?.getItem(KEY); if (QUALITY_LEVELS.includes(v)) level = v; } catch (e) { /* no storage */ }
export const getQuality = () => level;
export function setQuality(next) {
  if (!QUALITY_LEVELS.includes(next) || next === level) return level;
  level = next;
  try { disk()?.setItem(KEY, level); } catch (e) { /* not kept, still applied */ }
  for (const fn of listeners) { try { fn(level); } catch (e) { console.error(e); } }
  return level;
}
export const onQuality = fn => { listeners.push(fn); };

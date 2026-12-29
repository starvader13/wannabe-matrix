// Paths stay relative to the game, including when it is served in a subfolder.
// The graphics chip has been identified by the time the renderer asks for its first asset.
import { activeQuality, deviceHints } from './quality.js';

// The release build (tools/release/build.mjs) writes here the name it shipped each asset under, its content's
// fingerprint in it ('assets/people/anims.glb' -> 'assets/people/anims.3f9c1a2b7d.glb'), light copies included, so
// the host can let browsers keep them for a year. In the working tree, the tests and on a plain static server it
// stays null, and every file is asked for by its own name.
const NAMES = null;

export const useLite = (h, tier) => tier === 'low' || (h.touch && Math.min(h.width, h.height) < 520);

export function assetLoader(request = url => fetch(url), names = NAMES) {
  let files;
  async function manifest() {
    // A release knows its light copies already: every one it shipped is in the names.
    if (names) return new Set(Object.keys(names).filter(k => k.startsWith('assets-lite/')).map(k => k.slice('assets-lite/'.length)));
    try {
      const res = await request('assets-lite/manifest.json');
      const paths = res.ok && await res.json();
      if (Array.isArray(paths)) return new Set(paths);
    } catch { /* an older deployment may have only the originals */ }
    return new Set();
  }
  const name = p => (names && names[p]) || p;
  return async (url, read) => {
    if (useLite(deviceHints(), activeQuality())) {
      const path = url.slice('assets/'.length);
      if ((await (files ??= manifest())).has(path)) {
        try { return await read(name('assets-lite/' + path)); }
        catch { /* stale manifest or failed decode: retry the original once */ }
      }
    }
    return read(name(url));
  };
}

export const loadAsset = assetLoader();

// Paths stay relative to the game, including when it is served in a subfolder.
// The graphics chip has been identified by the time the renderer asks for its first asset.
import { activeQuality, deviceHints } from './quality.js';

export const useLite = (h, tier) => tier === 'low' || (h.touch && Math.min(h.width, h.height) < 520);

export function assetLoader(request = url => fetch(url)) {
  let files;
  async function manifest() {
    try {
      const res = await request('assets-lite/manifest.json');
      const paths = res.ok && await res.json();
      if (Array.isArray(paths)) return new Set(paths);
    } catch { /* an older deployment may have only the originals */ }
    return new Set();
  }
  return async (url, read) => {
    if (useLite(deviceHints(), activeQuality())) {
      const path = url.slice('assets/'.length);
      if ((await (files ??= manifest())).has(path)) {
        try { return await read('assets-lite/' + path); }
        catch { /* stale manifest or failed decode: retry the original once */ }
      }
    }
    return read(url);
  };
}

export const loadAsset = assetLoader();

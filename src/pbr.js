// Real-world materials: photographed surfaces and the sky light, from assets/textures and assets/hdri
// (Poly Haven, CC0 — see assets/textures/SOURCES.txt).
import { loadAsset } from './assets.js';
import * as THREE from 'three';

/* ---------- the sky light: a Radiance .hdr file ---------- */

// Radiance RGBE: a text header, a resolution line, then scanlines that are usually run-length encoded.
export function parseHDR(buf) {
  const b = new Uint8Array(buf);
  let p = 0;
  const line = () => { let s = ''; while (p < b.length && b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; };
  if (!line().startsWith('#?')) throw new Error('not a Radiance HDR file');
  for (let s = line(); s !== ''; s = line()) if (p >= b.length) throw new Error('HDR header has no end');
  const m = /-Y (\d+) \+X (\d+)/.exec(line());
  if (!m) throw new Error('HDR orientation not supported');
  const h = +m[1], w = +m[2], rgbe = new Uint8Array(w * h * 4), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (w >= 8 && w < 32768 && b[p] === 2 && b[p + 1] === 2 && !(b[p + 2] & 0x80)) {
      if (((b[p + 2] << 8) | b[p + 3]) !== w) throw new Error('HDR scanline width mismatch');
      p += 4;
      for (let c = 0; c < 4; c++) {                        // each channel is run-length encoded on its own
        let x = 0;
        while (x < w) {
          let n = b[p++];
          if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[(x++) * 4 + c] = v; }
          else while (n--) row[(x++) * 4 + c] = b[p++];
        }
      }
      rgbe.set(row, y * w * 4);
    } else {                                              // flat (old-style) scanline
      rgbe.set(b.subarray(p, p + w * 4), y * w * 4); p += w * 4;
    }
  }
  const f = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const e = rgbe[i * 4 + 3], k = e ? Math.pow(2, e - 136) : 0;   // 2^(e-128) / 256
    f[i * 4] = rgbe[i * 4] * k; f[i * 4 + 1] = rgbe[i * 4 + 1] * k; f[i * 4 + 2] = rgbe[i * 4 + 2] * k; f[i * 4 + 3] = 1;
  }
  return { w, h, data: f };
}

// What the quality level allows (render3d.js sets these before anything is loaded): the sky light's width, the largest
// surface photograph, which of a surface's extra maps are kept ('all', or 'normal' for relief only), and a progress call.
export const limits = { env: 2048, surface: 1024, maps: 'all', onLoad: null };

// Halve the sky picture until it is no wider than `max`. Each step averages 2x2, so the light keeps its strength.
export function fitSky(data, w, h, max) {
  while (w > max && w % 2 === 0 && h % 2 === 0) {
    const W2 = w / 2, H2 = h / 2, out = new Float32Array(W2 * H2 * 4);
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const a = (y * 2 * w + x * 2) * 4, b = a + 4, c = a + w * 4, d = c + 4, o = (y * W2 + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = (data[a + k] + data[b + k] + data[c + k] + data[d + k]) / 4;
      out[o + 3] = 1;
    }
    data = out; w = W2; h = H2;
  }
  return { data, w, h };
}

// A picture no larger than `max` on its longer side: itself if it already fits, else a smaller copy on a canvas.
export function shrink(image, max) {
  const w = image.width, h = image.height, k = max / Math.max(w, h);
  if (!(k < 1) || typeof document === 'undefined') return image;
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

// Hold every texture under `root` (objects, or a list of them) to a largest size: max(texture, mesh) gives the limit
// for each. A picture shared by several textures is shrunk once and stays shared. Returns how many were shrunk.
// Growing them back needs the original files, so that waits for the next load.
export function capTextures(roots, max) {
  const bySource = new Map();
  for (const root of [].concat(roots)) root.traverse(o => {
    if (!o.isMesh && !o.isSprite) return;
    for (const m of [].concat(o.material)) for (const k in m) { const t = m[k]; if (!t || !t.isTexture || t.isRenderTargetTexture || t.isDataTexture || !t.image) continue;
      let e = bySource.get(t.source); if (!e) bySource.set(t.source, e = { users: new Set(), max: Infinity }); e.users.add(t); e.max = Math.min(e.max, max(t, o)); }
  });
  let n = 0;
  for (const [source, e] of bySource) {
    const img = source.data; if (!img || !(Math.max(img.width, img.height) > e.max)) continue;
    const small = shrink(img, e.max); if (small === img) continue;
    for (const t of e.users) t.dispose();                    // the old, larger copy leaves the graphics card
    source.data = small; for (const t of e.users) t.needsUpdate = true;
    if (img.close) img.close();
    n++;
  }
  return n;
}

// Megabytes of texture the graphics card holds for everything under `roots`, counting each picture once, with its
// smaller copies (mipmaps). An estimate from sizes: the browser does not say.
export function textureMB(roots) {
  const seen = new Map();
  for (const root of [].concat(roots)) root.traverse(o => {
    if (!o.isMesh && !o.isSprite) return;
    for (const m of [].concat(o.material)) for (const k in m) { const t = m[k]; if (t && t.isTexture && t.image && !t.isRenderTargetTexture) seen.set(t.source, (t.image.width || 0) * (t.image.height || 0) * 4 * (t.generateMipmaps === false ? 1 : 4 / 3)); }
  });
  let sum = 0; for (const b of seen.values()) sum += b;
  return sum / 1048576;
}

// Load the .hdr and turn it into light every standard material can use (reflections and soft fill).
export async function loadEnvironment(renderer, url) {
  const { w, h, data } = await loadAsset(url, async path => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return parseHDR(await res.arrayBuffer());
  });
  const lit = fitSky(data, w, h, limits.env);
  const t = new THREE.DataTexture(lit.data, lit.w, lit.h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.flipY = true; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(t).texture;
  pm.dispose(); t.dispose();
  return env;
}

/* ---------- photographed surfaces ---------- */

export const SURF = ['asphalt_02', 'pavement_02', 'red_brick_03', 'painted_plaster_wall', 'concrete_wall_003', 'leafy_grass', 'large_square_pattern_01', 'concrete_floor_worn_001'];
export const IMG = {};                                    // name -> { diff, nor, arm } images

const img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });

// Fetch every surface. Missing ones are skipped: the city falls back to flat colours.
export async function loadSurfaces() {
  await Promise.all(SURF.map(async n => {
    try {
      // A level that does not use a map never downloads it; one that wants smaller pictures keeps only the small copy.
      const want = { diff: true, nor: true, arm: limits.maps === 'all' };
      const [diff, nor, arm] = await Promise.all(['diff', 'nor', 'arm'].map(k => want[k] ? loadAsset(`assets/textures/${n}_${k}.jpg`, img).then(i => { limits.onLoad?.(); return shrink(i, limits.surface); }) : null));
      IMG[n] = { diff, nor, arm };
    } catch (e) { console.warn('texture missing:', e.message); }
  }));
}

// One texture for each picture, however many materials use it: copies made for another tiling share its place on the
// graphics card, and a surface's gloss, metal and shade (all in one picture) are one texture, not three.
const made = new Map();
const texOf = (image, srgb, rep) => {
  let t = made.get(image);
  if (!t) {
    t = new THREE.Texture(image);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true; made.set(image, t);
  }
  const c = t.clone();
  if (rep) c.repeat.set(rep, rep);
  return c;
};

// A full material for one surface. `size` is how many world units one copy of the photo covers;
// pair it with worldUV() so the pattern lines up across separate pieces.
export function surface(name, { size = 4, color = '#ffffff', normal = 1, rough = 1, flat = '#888888' } = {}) {
  const s = IMG[name];
  if (!s) return new THREE.MeshStandardMaterial({ color: flat, roughness: 0.9 });
  const rep = 1 / size, arm = s.arm && texOf(s.arm, false, rep);
  const m = new THREE.MeshStandardMaterial({ color, map: texOf(s.diff, true, rep), normalMap: s.nor && texOf(s.nor, false, rep), roughness: arm ? rough : 0.86 * rough, metalness: arm ? 1 : 0 });
  if (arm) { m.roughnessMap = m.metalnessMap = m.aoMap = arm; m.aoMapIntensity = 0.8; }
  m.normalScale.set(normal, normal);
  return m;
}

// Give flat-lying geometry UVs taken from its world position, so tiling is seamless between pieces.
export function worldUV(geo, ox = 0, oz = 0) {
  const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) + ox; uv[i * 2 + 1] = -(pos.getZ(i) + oz); }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// Paint a photographed wall onto a facade canvas, tinted, at `ppu` canvas pixels per world unit.
export function paintWall(x, name, w, h, tint, ppu, size = 3) {
  const s = IMG[name];
  if (!s) return false;
  const tw = size * ppu, th = tw * s.diff.height / s.diff.width;
  for (let yy = h; yy > -th; yy -= th) for (let xx = 0; xx < w; xx += tw) x.drawImage(s.diff, xx, yy - th, tw, th);
  if (tint) { x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(0, 0, w, h); x.restore(); }
  return true;
}

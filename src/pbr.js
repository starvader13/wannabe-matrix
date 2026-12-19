// Real-world materials: photographed surfaces and the sky light, from assets/textures and assets/hdri
// (Poly Haven, CC0 — see assets/textures/SOURCES.txt).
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

// Load the .hdr and turn it into light every standard material can use (reflections and soft fill).
export async function loadEnvironment(renderer, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const { w, h, data } = parseHDR(await res.arrayBuffer());
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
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
      const [diff, nor, arm] = await Promise.all(['diff', 'nor', 'arm'].map(k => img(`assets/textures/${n}_${k}.jpg`)));
      IMG[n] = { diff, nor, arm };
    } catch (e) { console.warn('texture missing:', e.message); }
  }));
}

const texOf = (image, srgb, rep) => {
  const t = new THREE.Texture(image);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (rep) t.repeat.set(rep, rep);
  t.needsUpdate = true;
  return t;
};

// A full material for one surface. `size` is how many world units one copy of the photo covers;
// pair it with worldUV() so the pattern lines up across separate pieces.
export function surface(name, { size = 4, color = '#ffffff', normal = 1, rough = 1, flat = '#888888' } = {}) {
  const s = IMG[name];
  if (!s) return new THREE.MeshStandardMaterial({ color: flat, roughness: 0.9 });
  const rep = 1 / size;
  const m = new THREE.MeshStandardMaterial({
    color, map: texOf(s.diff, true, rep), normalMap: texOf(s.nor, false, rep),
    roughnessMap: texOf(s.arm, false, rep), metalnessMap: texOf(s.arm, false, rep),
    aoMap: texOf(s.arm, false, rep), roughness: rough, metalness: 1, aoMapIntensity: 0.8,
  });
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

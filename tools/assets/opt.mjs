// The release's optimized full set: the same look as assets/, in fewer bytes. Run with node tools/assets/opt.mjs on
// macOS (headless Chrome re-encodes the pictures; tools/perf/cdp.mjs). Only the runtime files are inputs, and
// assets/ is only ever read. Writes assets-opt/ and its manifest; tools/release/build.mjs ships an optimized copy in
// place of the original only while the manifest's fingerprint of that original still matches, so a replaced model or
// picture can never be shadowed by a stale copy.
//   hdri      the sky at 1k: it is only ever the light (PMREM) and reflections, never seen as a background, and the
//             2k gave the same picture (Batch lOpt screenshots: street and title unchanged) for four times the bytes
//   anims     the clips trimmed to what capture() reads, rotations as normalized shorts (as the phones' set)
//   people,   normals as normalized bytes (KHR_mesh_quantization, read natively by three's GLTFLoader); every
//   models    picture kept as it is, at full size
//   textures  the pictures saved at near-maximum quality (q97 and up, 4:2:0) saved again at 95, which halves them;
//             the rest (4:4:4 sources, or already q90 or below) are left alone: there the saving costs detail
// A file is written only if it shrank. Checks before it publishes: every GLB loads in the game's loader with the
// same vertices, and every picture decodes at its size within a PSNR floor of the original.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadAsync } from '../anim/headless.mjs'; // installs the game's Three import map
import { launch } from '../perf/cdp.mjs';
const { unpack, pack, quantize, clips, sky } = await import('./glb.mjs');

process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const out = 'assets-opt', tmp = mkdtempSync('.opt-');
const sha = b => createHash('sha256').update(b).digest('hex').slice(0, 16);
const PSNR_FLOOR = 33;                                   // dB, against the original, over RGB (the q95 copies measure 34-41)

// Normals only: the GLB keeps its pictures, at their size.
function model(b) {
  const { g, data } = unpack(b);
  if (g.animations) return clips(g, data);
  const normals = new Set(g.meshes.flatMap(m => m.primitives.map(p => p.attributes.NORMAL)).filter(i => i != null));
  for (const i of normals) quantize(g, data, i, false);
  for (const list of ['extensionsUsed', 'extensionsRequired']) { g[list] ??= []; if (!g[list].includes('KHR_mesh_quantization')) g[list].push('KHR_mesh_quantization'); }
  return pack(g, data);
}

// A JPEG's chroma sampling and the mean of its luma quantization table (1 is q99, about 9 is q90).
function jpegInfo(b) {
  let i = 2, luma = null;
  while (i + 4 < b.length && b[i] === 0xff) {
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m === 0xdb && luma == null) { const pq = b[i + 4] >> 4; let s = 0; for (let k = 0; k < 64; k++) s += pq ? b.readUInt16BE(i + 5 + 2 * k) : b[i + 5 + k]; luma = s / 64; }
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) return { luma, sub420: (b[i + 11] >> 4) === 2 && (b[i + 11] & 15) === 2 };
    i += 2 + len;
  }
  return null;
}

async function pictures(chrome, files) {
  const page = await chrome.page(), done = {};
  for (const [path, b] of files) {
    const r = await page.evaluate(`(async () => {
      const blob = new Blob([Uint8Array.from(atob(${JSON.stringify(b.toString('base64'))}), c => c.charCodeAt(0))], { type: 'image/jpeg' });
      const px = async bl => { const m = await createImageBitmap(bl, { colorSpaceConversion: 'none' }); const c = new OffscreenCanvas(m.width, m.height); const x = c.getContext('2d'); x.drawImage(m, 0, 0); return { c, d: x.getImageData(0, 0, m.width, m.height).data }; };
      const a = await px(blob), small = await a.c.convertToBlob({ type: 'image/jpeg', quality: 0.95 }), d = (await px(small)).d;
      let se = 0; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) { const e = a.d[i + k] - d[i + k]; se += e * e; }
      const bytes = new Uint8Array(await small.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { w: a.c.width, h: a.c.height, psnr: 10 * Math.log10(65025 / (se / (d.length * 0.75))), b64: btoa(s) };
    })()`);
    assert(r.psnr >= PSNR_FLOOR, `${path}: PSNR ${r.psnr.toFixed(1)} under ${PSNR_FLOOR}`);
    done[path] = { bytes: Buffer.from(r.b64, 'base64'), psnr: +r.psnr.toFixed(1), w: r.w, h: r.h };
  }
  page.close();
  return done;
}

async function build() {
  const manifest = {}, stage = (path, b, src, note) => {
    if (b.length >= src.length) return;
    mkdirSync(tmp + '/' + path.split('/').slice(0, -1).join('/'), { recursive: true });
    writeFileSync(tmp + '/' + path, b);
    manifest[path] = { src: sha(src), bytes: b.length, was: src.length, ...note };
  };
  for (const file of readdirSync('assets/hdri').sort()) if (file.endsWith('.hdr')) { const b = readFileSync('assets/hdri/' + file); stage('hdri/' + file, sky(b), b); }
  for (const dir of ['models', 'people']) for (const file of readdirSync('assets/' + dir).sort()) {
    if (!file.endsWith('.glb')) continue;
    const path = dir + '/' + file, b = readFileSync('assets/' + path), small = model(b);
    stage(path, small, b);
  }
  const jpgs = [];
  for (const file of readdirSync('assets/textures').sort()) {
    if (!file.endsWith('.jpg')) continue;
    const b = readFileSync('assets/textures/' + file), j = jpegInfo(b);
    if (j && j.sub420 && j.luma < 3) jpgs.push(['textures/' + file, b]);
  }
  const chrome = await launch({ port: 9500 + Math.floor(Math.random() * 300) });
  let pics;
  try { pics = await pictures(chrome, jpgs); } finally { chrome.close(); }
  for (const [path, b] of jpgs) if (pics[path].bytes.length < b.length * 0.8) stage(path, pics[path].bytes, b, { psnr: pics[path].psnr });

  // Every GLB loads in the game's loader with the original's indices and attributes (normals within a step of a byte).
  for (const path of Object.keys(manifest).filter(p => p.endsWith('.glb') && !p.endsWith('anims.glb'))) {
    const [a, b] = await Promise.all([loadAsync('assets/' + path), loadAsync(tmp + '/' + path)]);
    const meshes = g => { const m = []; g.scene.traverse(o => { if (o.isMesh) m.push(o.geometry); }); return m; };
    const old = meshes(a), now = meshes(b);
    assert.equal(now.length, old.length, path);
    now.forEach((g, i) => {
      assert.deepEqual(g.index?.array, old[i].index?.array, path);
      for (const [key, attr] of Object.entries(old[i].attributes)) {
        const next = g.attributes[key];
        if (key !== 'normal') { assert.deepEqual(next.array, attr.array, path + ' ' + key); continue; }
        for (let j = 0; j < attr.count; j++) for (const get of ['getX', 'getY', 'getZ']) assert.ok(Math.abs(attr[get](j) - next[get](j)) <= .004, path);
      }
    });
  }
  if (manifest['people/anims.glb']) assert.ok((await loadAsync(tmp + '/people/anims.glb')).animations.length);
  writeFileSync(tmp + '/manifest.json', JSON.stringify(manifest, null, 1) + '\n');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out);
  assert.equal(realpathSync(out), resolve(out));
  for (const path of [...Object.keys(manifest), 'manifest.json']) { mkdirSync(out + '/' + path.split('/').slice(0, -1).join('/'), { recursive: true }); renameSync(tmp + '/' + path, out + '/' + path); }
  const sum = k => Object.values(manifest).reduce((a, m) => a + m[k], 0);
  console.log(`${Object.keys(manifest).length} files: ${(sum('was') / 1048576).toFixed(2)} MB -> ${(sum('bytes') / 1048576).toFixed(2)} MB`);
  for (const [p, m] of Object.entries(manifest)) console.log(`  ${p.padEnd(44)} ${(m.was / 1024).toFixed(0).padStart(6)} KB -> ${(m.bytes / 1024).toFixed(0).padStart(6)} KB${m.psnr ? `  (${m.psnr} dB)` : ''}`);
}
try { await build(); } finally { rmSync(tmp, { recursive: true, force: true }); }
process.exit(0);

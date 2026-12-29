// Run with node tools/assets/lite.mjs on macOS. Only the runtime files are inputs.
// Stage and check the entire set before publishing anything. Never follow the
// nested assets symlink, walk the FBX sources, or give sips an original to edit.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadAsync } from '../anim/headless.mjs'; // installs the game's Three import map
const { unpack, pack, quantize, clips, sky } = await import('./glb.mjs');   // (after the import map is in)

process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const tmp = mkdtempSync('.lite-'), out = 'assets-lite';
const sips = (...args) => execFileSync('sips', args, { encoding: 'utf8' });

function picture(bytes, format, max, quality) {
  const src = tmp + '/in.' + format, dest = tmp + '/out.' + format;
  writeFileSync(src, bytes);
  const info = path => {
    const s = sips('-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'format', '-g', 'hasAlpha', path);
    assert(s.includes('format: ' + format));
    const size = [...s.matchAll(/pixel(?:Width|Height): (\d+)/g)].map(m => +m[1]);
    assert(size.length === 2 && size[0] === size[1] && size[0] > 0);
    return { width: size[0], alpha: s.includes('hasAlpha: yes') };
  };
  const orig = info(src);
  if (orig.width <= max) return bytes;
  const options = format === 'jpeg' ? ['-s', 'formatOptions', String(quality)] : [];
  sips('-Z', String(max), ...options, src, '--out', dest);
  assert.deepEqual(info(dest), { width: max, alpha: orig.alpha });
  const small = readFileSync(dest);
  return small.length < bytes.length ? small : bytes;
}

function model(b, path) {
  const { g, data } = unpack(b);
  if (g.animations) return clips(g, data);
  for (const img of g.images || []) {
    const v = img.bufferView, format = img.mimeType.split('/')[1];
    assert(['jpeg', 'png'].includes(format));
    const dye = img.name === 'Dye', wren = path.endsWith('wren.glb');
    const limit = dye ? (wren ? 1024 : 768) : format === 'png' && !wren ? 384 : 512;
    data[v] = picture(data[v], format, limit, dye ? 85 : 92);
  }
  const normals = new Set(g.meshes.flatMap(m => m.primitives.map(p => p.attributes.NORMAL)));
  for (const i of normals) quantize(g, data, i, false);
  for (const list of ['extensionsUsed', 'extensionsRequired']) (g[list] ??= []).push('KHR_mesh_quantization');
  return pack(g, data);
}

async function build() {
  const paths = [];
  for (const dir of ['hdri', 'models', 'people', 'textures']) {
    mkdirSync(tmp + '/' + dir);
    let before = 0, after = 0;
    for (const file of readdirSync('assets/' + dir).sort()) {
      if (!/\.(hdr|jpg|glb)$/.test(file)) continue;
      const path = dir + '/' + file, dest = tmp + '/' + path, b = readFileSync('assets/' + path);
      const lite = file.endsWith('.glb') ? model(b, path) : file.endsWith('.hdr') ? sky(b)
        : picture(b, 'jpeg', 512, file.endsWith('_diff.jpg') ? 84 : 92);
      assert(lite.length < b.length, path + ' did not shrink');
      writeFileSync(dest, lite);
      if (file.endsWith('.glb')) { unpack(readFileSync(dest)); await loadAsync(dest); }
      paths.push(path); before += b.length; after += lite.length;
    }
    console.log(dir, before, '->', after);
  }
  writeFileSync(tmp + '/manifest.json', JSON.stringify(paths, null, 2) + '\n');
  for (const dir of ['', '/hdri', '/models', '/people', '/textures']) {
    mkdirSync(out + dir, { recursive: true });
    assert.equal(realpathSync(out + dir), resolve(out + dir));
  }
  for (const path of [...paths, 'manifest.json']) renameSync(tmp + '/' + path, out + '/' + path);
  console.log(paths.length, 'verified files');
}
try { await build(); } finally { rmSync(tmp, { recursive: true, force: true }); }

// Run with node tools/assets/lite.mjs on macOS. Only the runtime files are inputs.
// Stage and check the entire set before publishing anything. Never follow the
// nested assets symlink, walk the FBX sources, or give sips an original to edit.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, renameSync, rmSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadAsync } from '../anim/headless.mjs'; // installs the game's Three import map
const { parseHDR, fitSky } = await import('../../src/pbr.js');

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

// These exporters write GLB 2 with a single BIN, one dense accessor or picture
// per view. Stop if that changes instead of guessing at offsets in another layout.
function unpack(b) {
  assert.equal(b.toString('ascii', 0, 4), 'glTF');
  assert.equal(b.readUInt32LE(4), 2);
  assert.equal(b.readUInt32LE(8), b.length);
  assert.equal(b.readUInt32LE(16), 0x4e4f534a);
  const end = 20 + b.readUInt32LE(12), g = JSON.parse(b.subarray(20, end));
  assert.equal(b.readUInt32LE(end + 4), 0x004e4942);
  assert.equal(b.readUInt32LE(end) + end + 8, b.length);
  assert(g.buffers.length === 1 && !g.buffers[0].uri && Math.ceil(g.buffers[0].byteLength / 4) * 4 === b.length - end - 8);
  const refs = [...g.accessors, ...(g.images || [])];
  assert.equal(refs.length, g.bufferViews.length);
  assert.equal(new Set(refs.map(r => r.bufferView)).size, refs.length);
  assert(refs.every(r => g.bufferViews[r.bufferView] && !r.byteOffset && !r.sparse));
  const data = g.bufferViews.map(v => {
    const start = v.byteOffset ?? 0;
    assert(v.buffer === 0 && !v.extensions && start >= 0 && !(start % 4) && v.byteLength > 0 && start + v.byteLength <= g.buffers[0].byteLength);
    return b.subarray(end + 8 + start, end + 8 + start + v.byteLength);
  });
  return { g, data };
}

function pack(g, data) {
  const chunks = [];
  let size = 0;
  g.bufferViews.forEach((v, i) => {
    const b = data[i], pad = Buffer.alloc((-b.length) & 3);
    v.byteOffset = size; v.byteLength = b.length;
    chunks.push(b, pad); size += b.length + pad.length;
  });
  g.buffers[0].byteLength = size;
  const json = Buffer.from(JSON.stringify(g)), len = (json.length + 3) & ~3;
  const head = Buffer.alloc(28 + len, 32);
  [0x46546c67, 2, head.length + size, len, 0x4e4f534a].forEach((x, i) => head.writeUInt32LE(x, i * 4));
  json.copy(head, 20);
  head.writeUInt32LE(size, len + 20); head.writeUInt32LE(0x004e4942, len + 24);
  return Buffer.concat([head, ...chunks]);
}

// Unit vectors: signed bytes with one pad byte per vertex for normals,
// signed shorts for rotations. Both are read back as normalized values.
function quantize(g, data, i, rotation) {
  const a = g.accessors[i], v = g.bufferViews[a.bufferView], src = data[a.bufferView];
  const n = rotation ? 4 : 3, max = rotation ? 32767 : 127;
  assert(a.componentType === 5126 && a.type === 'VEC' + n && !a.min && !a.max && !v.byteStride);
  assert.equal(src.length, a.count * n * 4);
  const dst = Buffer.alloc(a.count * (rotation ? 8 : 4));
  for (let j = 0; j < a.count * n; j++) {
    const x = src.readFloatLE(j * 4);
    assert(Math.abs(x) < 1.0001);
    if (rotation) dst.writeInt16LE(Math.round(x * max), j * 2);
    else dst.writeInt8(Math.round(x * max), j + Math.floor(j / 3));
  }
  if (!rotation) v.byteStride = 4;
  data[a.bufferView] = dst;
  a.componentType = rotation ? 5122 : 5120; a.normalized = true;
}

// capture() reads all rotations and just the hips' translation. Keep its
// uniform sample grid and every clip's duration intact, including short tracks.
function clips(g, data) {
  assert(!g.meshes && !g.images && !g.extensionsUsed);
  const keep = new Map(), rotations = new Set();
  function index(i) {
    if (!keep.has(i)) keep.set(i, keep.size);
    return keep.get(i);
  }
  for (const clip of g.animations) {
    const samplers = clip.samplers;
    clip.samplers = [];
    clip.channels = clip.channels.filter(c => {
      const { path, node } = c.target;
      if (path !== 'rotation' && !(path === 'translation' && /Hips$/.test(g.nodes[node].name))) return false;
      const s = samplers[c.sampler];
      if (path === 'rotation') rotations.add(s.output);
      c.sampler = clip.samplers.push({ ...s, input: index(s.input), output: index(s.output) }) - 1;
      return true;
    });
  }
  for (const skin of g.skins) skin.inverseBindMatrices = index(skin.inverseBindMatrices);
  for (const i of rotations) quantize(g, data, i, true);
  const views = Array.from(keep.keys(), i => g.accessors[i].bufferView);
  g.accessors = Array.from(keep, ([i, bufferView]) => ({ ...g.accessors[i], bufferView }));
  g.bufferViews = views.map(i => g.bufferViews[i]);
  return pack(g, views.map(i => data[i]));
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

// Fit the environment in linear light using the game's own box filter.
// Write Radiance scanlines. The exponent in particular has long runs.
function sky(b) {
  const sky = parseHDR(b), { w, h, data } = fitSky(sky.data, sky.w, sky.h, 1024);
  assert.equal(w, 1024);
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`);
  const dest = Buffer.alloc(head.length + h * (4 + 8 * w));
  head.copy(dest);
  let p = head.length;
  for (let y = 0; y < h; y++) {
    dest.writeUInt16BE(0x0202, p); dest.writeUInt16BE(w, p + 2); p += 4;
    const row = Buffer.alloc(4 * w);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, peak = Math.max(data[i], data[i + 1], data[i + 2]);
      if (!peak) continue;
      const e = Math.floor(Math.log2(peak)) + 1;
      for (let k = 0; k < 3; k++) row[k * w + x] = Math.min(255, Math.round(data[i + k] * 2 ** (8 - e)));
      row[3 * w + x] = e + 128;
    }
    for (let i = 0; i < row.length;) {
      const end = i - i % w + w;
      const run = j => {
        let n = 1;
        while (j + n < end && n < 127 && row[j + n] === row[j]) n++;
        return n;
      };
      const n = run(i);
      if (n >= 4) { dest[p++] = 128 + n; dest[p++] = row[i]; i += n; }
      else {
        const start = i++;
        while (i < end && i - start < 128 && run(i) < 4) i++;
        dest[p++] = i - start;
        p += row.copy(dest, p, start, i);
      }
    }
  }
  const roundTrip = parseHDR(dest);
  assert.equal(roundTrip.data.length, data.length);
  for (let i = 0; i < data.length; i += 4) {
    const tolerance = Math.max(...data.subarray(i, i + 3)) / 128;
    for (let k = 0; k < 3; k++) assert(Math.abs(roundTrip.data[i + k] - data[i + k]) <= tolerance);
  }
  return dest.subarray(0, p);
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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { _reset, setQuality } from '../src/quality.js';
import { assetLoader, useLite } from '../src/assets.js';
import { loadAsync, people } from '../tools/anim/headless.mjs';

const phone = { touch: true, width: 844, height: 390 };
const desk = { touch: false, width: 1440, height: 900 };
const manifest = JSON.parse(readFileSync('assets-lite/manifest.json'));

test('phones in either orientation and Low use lite files, tablets and desktops otherwise keep originals', async () => {
  assert.ok(useLite(phone, 'high'));
  assert.ok(useLite({ ...phone, width: 375, height: 667 }, 'medium'));
  assert.ok(useLite(desk, 'low'));
  assert.ok(!useLite({ ...phone, width: 1024, height: 768, ios: true }, 'medium'));
  assert.ok(!useLite({ ...desk, width: 400 }, 'medium'));
  _reset(desk);
  const requests = [], read = path => path;
  const load = assetLoader(async url => { requests.push(url); return { ok: true, json: async () => manifest }; });
  const wren = 'assets/people/wren.glb', sound = 'assets/audio/cloth1.ogg';
  assert.equal(await load(wren, read), wren);
  assert.deepEqual(requests, []);
  setQuality('low');
  assert.deepEqual(await Promise.all([load(wren, read), load(sound, read)]), ['assets-lite/people/wren.glb', sound]);
  assert.deepEqual(requests, ['assets-lite/manifest.json']);
  setQuality('high');
  assert.equal(await load(wren, read), wren);
});

test('a missing, malformed or stale manifest cannot strand the loader', async () => {
  _reset(phone);
  const path = 'assets/models/car_van.glb';
  for (const get of [() => { throw Error(); }, () => ({ ok: false }), () => ({ ok: true, json: () => ({}) })])
    assert.equal(await assetLoader(get)(path, p => p), path);
  const load = assetLoader(() => ({ ok: true, json: () => manifest })), reads = [];
  assert.equal(await load(path, async p => {
    reads.push(p); if (p.startsWith('assets-lite/')) throw Error('bad decode'); return p;
  }), path);
  assert.deepEqual(reads, ['assets-lite/models/car_van.glb', path]);
  await assert.rejects(load(path, async p => { throw Error(p); }), { message: path });
});

test('all lite models load with the game loader and keep geometry, UVs and skinning', async () => {
  assert.equal(manifest.length, new Set(manifest).size);
  for (const path of manifest) {
    const before = 'assets/' + path, after = 'assets-lite/' + path;
    assert.ok(statSync(after).size < statSync(before).size, path);
    if (!path.endsWith('.glb') || path.endsWith('anims.glb')) continue;
    const [a, b] = await Promise.all([loadAsync(before), loadAsync(after)]);
    const meshes = g => { const m = []; g.scene.traverse(o => { if (o.isMesh) m.push(o.geometry); }); return m; };
    const old = meshes(a), small = meshes(b);
    assert.equal(small.length, old.length);
    small.forEach((g, i) => {
      assert.deepEqual(g.index?.array, old[i].index?.array);
      for (const [key, attr] of Object.entries(old[i].attributes)) {
        const next = g.attributes[key];
        if (key !== 'normal') { assert.deepEqual(next.array, attr.array); continue; }
        assert.equal(attr.count, next.count);
        for (let j = 0; j < attr.count; j++) for (const get of ['getX', 'getY', 'getZ'])
          assert.ok(Math.abs(attr[get](j) - next[get](j)) <= .004, path);
      }
    });
  }
  assert.ok(await people.loadPeople({ loadAsync: p => loadAsync(p.replace('assets/', 'assets-lite/')) }));
  assert.equal(people.peopleRoots().length, people.MODELS.length);
});

test('every rotation and hip sample used by capture survives, with identical timing', async () => {
  const { animations } = await loadAsync('assets/people/anims.glb');
  const lite = await loadAsync('assets-lite/people/anims.glb');
  assert.equal(animations.length, lite.animations.length);
  for (const [i, clip] of animations.entries()) {
    const copy = lite.animations[i];
    assert.equal(copy.name, clip.name); assert.equal(copy.duration, clip.duration);
    for (const t of clip.tracks.filter(t => /Hips\.position$|\.quaternion$/.test(t.name))) {
      const next = copy.tracks.find(other => t.name === other.name);
      assert.deepEqual(t.times, next.times);
      assert.equal(t.values.length, next.values.length);
      assert.ok(t.values.every((x, j) => Math.abs(x - next.values[j]) < .000016), t.name);
    }
  }
});

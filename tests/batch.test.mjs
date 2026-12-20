// Welding still meshes into a few (src/batch.js), and the smaller sky light (src/pbr.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
// The game imports 'three' through the page's import map; here it is pointed at the same file.
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const THREE = await import('three'), { weld, Batch } = await import('../src/batch.js'), { fitSky } = await import('../src/pbr.js');

const box = (x, mat, w = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, 1), mat); m.position.x = x; m.castShadow = true; return m; };

test('weld: pieces keep their place in the world, and attributes one piece lacks are zero', () => {
  const a = new THREE.BoxGeometry(1, 1, 1), b = new THREE.PlaneGeometry(2, 2); b.deleteAttribute('uv');
  const { geometry: g, ranges } = weld([{ geometry: a, matrixWorld: new THREE.Matrix4().makeTranslation(10, 0, 0) }, { geometry: b, matrixWorld: new THREE.Matrix4().makeRotationY(Math.PI / 2) }]);
  assert.deepEqual(ranges, [[0, 36], [36, 6]]);
  assert.equal(g.attributes.position.count, 42); assert.equal(g.index.count, 42);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.max.x - 10.5) < 1e-6 && Math.abs(g.boundingBox.min.x) < 1e-6);
  // the plane faced +z; turned a quarter turn it faces +x, and its normals turned with it
  assert.ok(Math.abs(g.attributes.normal.getX(40) - 1) < 1e-6);
  assert.equal(g.attributes.uv.getX(40), 0);
});

test('a batch makes one mesh for each material, and can hide one owner and bring it back', () => {
  const scene = new THREE.Scene(), red = new THREE.MeshBasicMaterial(), blue = new THREE.MeshBasicMaterial(), batch = new Batch();
  batch.add(box(0, red), 'a'); batch.add(box(5, red), 'b'); batch.add(box(5, blue), 'b'); batch.add(box(9, blue, 3), 'c', 'far');
  const meshes = batch.build(scene);
  assert.equal(meshes.length, 3, 'red, blue, and blue kept apart by its tag');
  assert.equal(scene.children.length, 3);
  const redMesh = meshes.find(m => m.material === red), ix = redMesh.geometry.index.array;
  assert.equal(redMesh.geometry.attributes.position.count, 72); assert.equal(redMesh.castShadow, true);
  batch.hide('b', true);
  assert.ok(ix.slice(36, 72).every(i => i === 0), 'its triangles collapse to nothing');
  assert.ok(ix.slice(0, 36).every((i, k) => i === k), 'the other owner is untouched');
  batch.hide('b', false);
  assert.ok(ix.every((i, k) => i === k));
  assert.equal(batch.positions('b').length, 72 * 3, 'both of its pieces, for a wire frame');
  assert.equal(batch.positions('nobody').length, 0);
});

test('the sky light is halved until it fits, and keeps its brightness', () => {
  const w = 8, h = 4, d = new Float32Array(w * h * 4); for (let i = 0; i < w * h; i++) { d[i * 4] = i % 2 ? 4 : 2; d[i * 4 + 1] = 1; d[i * 4 + 3] = 1; }
  const s = fitSky(d, w, h, 2);
  assert.equal(s.w, 2); assert.equal(s.h, 1);
  assert.ok(Math.abs(s.data[0] - 3) < 1e-6 && s.data[1] === 1 && s.data[3] === 1);
  assert.equal(fitSky(d, w, h, 8).data, d, 'already small enough: untouched');
});

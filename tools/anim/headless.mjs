// Use the browser's Three import map and skip texture decoding in Node.
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
registerHooks({ resolve(id, ctx, next) {
  return id === 'three' ? { shortCircuit: true, url: new URL('../../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx);
} });
const { GLTFLoader } = await import('../../vendor/three/loaders/GLTFLoader.js');
const loader = new GLTFLoader();
export async function loadAsync(path) {
  const data = await readFile(path);
  const json = data.subarray(20, 20 + data.readUInt32LE(12)), g = JSON.parse(json);
  if (g.materials) {
    for (const m of g.materials) for (const key of Object.keys(m)) if (key !== 'name') delete m[key];
    delete g.textures; delete g.images;
    json.fill(32); json.write(JSON.stringify(g));
  }
  return loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
}
export const people = await import('../../src/people3d.js');
export const THREE = await import('three');
export async function init(names) {
  if (!await people.loadPeople({ loadAsync: path => !names || /anims|wren/.test(path) || names.some(n => path.endsWith('/' + n + '.glb')) ? loadAsync(path) : Promise.reject() })) throw Error('Missing people');
}

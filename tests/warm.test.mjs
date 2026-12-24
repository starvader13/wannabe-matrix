// First-use hitches. Three.js compiles a shader the first time a material is drawn, and the browser opens the sound
// card the first time it is asked: in a fresh Chrome that was a 593 ms frame the first time a Watcher took someone
// over, 760 ms when a new game started, 100 ms on the first kick (the white flash of a blow on a Watcher's body), and
// a frame more for the first Watcher's wire. All of it is now done while the title is up (src/render3d.js warmKit,
// warm2D; src/audio.js prepareAudio). tools/perf/hitch.html measures it in a real browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const THREE = await import('three');
const r3 = await import('../src/render3d.js');
const { flashMaterial } = await import('../src/people_material.js');
const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

// A body as src/people3d.js Body has it: skinned meshes with their own clothes (mats) and the file's base material.
function fakeBody() {
  const g = new THREE.Group(), meshes = [], mats = {};
  for (const name of ['Figure', 'Strands']) {
    const base = new THREE.MeshStandardMaterial({ name }), dressed = base.clone();
    const o = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), dressed);
    o.baseMaterial = base; o.userData.k = name; mats[name] = dressed; meshes.push(o); g.add(o);
  }
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()); prop.visible = false; g.add(prop);
  const gun = new THREE.Group(); gun.visible = true; g.add(gun);
  return { g, meshes, mats, prop, gun, disposed: 0, dispose() { this.disposed++; } };
}
// A renderer that draws nothing: for each frame asked of it, what was visible and in which material, and whether the
// shadows were to be drawn too.
function fakeRenderer() {
  const frames = [];
  return { frames, shadowMap: { needsUpdate: false }, render(scene) {
    const seen = [];
    const walk = (o, vis) => { vis = vis && o.visible; if (o.isMesh && vis) seen.push(o); for (const c of o.children) walk(c, vis); };
    walk(scene, true);
    frames.push({ shadows: this.shadowMap.needsUpdate, seen: seen.map(o => ({ o, m: o.material, visible: o.visible })) });
    this.shadowMap.needsUpdate = false;
  } };
}

test('every look a body can take is drawn once behind the title: dressed, flashed by a blow, in a Watcher\'s wire, holding each thing', () => {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera();
  const town = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); scene.add(town);
  const sun = new THREE.DirectionalLight(); scene.add(sun);
  const wire = new THREE.MeshBasicMaterial({ wireframe: true, transparent: true }); wire.clippingPlanes = [new THREE.Plane()];
  const bodies = [fakeBody(), fakeBody()], r = fakeRenderer();
  const passes = r3._warmKit(r, scene, cam, { wire, bodies });
  assert.deepEqual(passes, r3.WARM_PASSES);
  assert.equal(r.frames.length, r3.WARM_PASSES.length, 'one frame a pass');
  for (const f of r.frames) {
    assert.ok(f.shadows, 'each drawn with its shadow (the shadow pass has shaders of its own)');
    assert.ok(!f.seen.some(s => s.o === town), 'the rest of the town is hidden meanwhile');
  }
  const at = k => r.frames[r3.WARM_PASSES.indexOf(k)];
  for (const b of bodies) for (const o of b.meshes) {
    assert.ok(at('dress').seen.some(s => s.o === o && s.m === b.mats[o.userData.k]), 'in its own clothes');
    assert.ok(at('flash').seen.some(s => s.o === o && s.m === flashMaterial(o.baseMaterial)), 'in the white of a blow (Figure and Strands)');
    const w = at('wire').seen.find(s => s.o === o)?.m;
    assert.ok(w && w.isMeshBasicMaterial && w.wireframe && w.clippingPlanes === null, 'in an actor\'s wire, which has no cutaway');
    assert.equal(o.material, b.mats[o.userData.k], 'and back in its clothes after');
  }
  const held = ['phone', 'cup', 'form', 'box'].map(kind => at(kind).seen.find(s => s.o === bodies[0].prop)?.m);
  assert.ok(held.every(Boolean) && new Set(held).size === 4, 'holding each of the four things, each in its own material');
  assert.ok(!at('dress').seen.some(s => s.o === bodies[0].prop), 'and nothing in hand while dressed');
  const all = r.frames.flatMap(f => f.seen.map(s => s.m));
  assert.ok(all.includes(wire), 'a building gone to wire in a seam (with its cutaway)');
  assert.ok(all.filter(m => m.isMeshBasicMaterial && !m.wireframe).length >= 2 && all.some(m => m.wireframe && m.clippingPlanes === null), 'the marks over heads');
  assert.ok(town.visible && sun.visible && !scene.children.some(o => !o.isMesh && !o.isLight), 'the town is put back as it was, the kit gone');
  assert.ok(bodies.every(b => b.disposed === 1), 'the bodies let go');
});

test('the warm wire is kept: three.js throws a shader away when its last material goes, and every Watcher\'s wire goes with it', () => {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), wire = new THREE.MeshBasicMaterial({ wireframe: true });
  const r = fakeRenderer(), b = fakeBody();
  r3._warmKit(r, scene, cam, { wire, bodies: [b] });
  const w1 = r.frames[r3.WARM_PASSES.indexOf('wire')].seen.find(s => s.o === b.meshes[0]).m;
  let gone = false; w1.addEventListener('dispose', () => { gone = true; });
  const r2 = fakeRenderer(), b2 = fakeBody();
  r3._warmKit(r2, scene, cam, { wire, bodies: [b2] });
  assert.equal(r2.frames[r3.WARM_PASSES.indexOf('wire')].seen.find(s => s.o === b2.meshes[0]).m, w1, 'the same material, still alive');
  assert.ok(!gone, 'never disposed');
});

test('the first frame draws the town with its shadows, then the kit, then the 2D slip and glow', () => {
  const r = src('render3d.js'), at = r.indexOf('if (!warmed) {'), block = r.slice(at, r.indexOf('streetCams();', at));
  assert.ok(at > 0);
  assert.match(block, /shadowMap\.needsUpdate = true;\s*renderer\.render\(city, camera\)/, 'the shadow pass in the first draw (the shadow map only updates when told to)');
  assert.match(block, /warmKit\(\)/);
  assert.match(block, /warm2D\(\)/);
  // The stutter's glow and the warm-up's are one and the same (a different blur would be a different shader).
  assert.match(r, /ctx\.shadowColor = STUTTER_GLOW\.color; ctx\.shadowBlur = STUTTER_GLOW\.blur/);
  assert.match(r, /x\.shadowColor = STUTTER_GLOW\.color; x\.shadowBlur = STUTTER_GLOW\.blur/);
  const w2 = r.slice(r.indexOf('function warm2D'), r.indexOf('\n}\n', r.indexOf('function warm2D')));
  for (const f of ['IMPACT', 'IMPACT_INVERT', "'lighter'", 'drawImage(src', 'getImageData']) assert.ok(w2.includes(f), 'warm2D draws ' + f);
});

test('the sound card is opened while the town loads, and the first key only wakes it', async () => {
  const made = [];
  const node = () => new Proxy(function () {}, { get: (o, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : (o[k] ??= node()), set: (o, k, v) => { o[k] = v; return true; }, apply: () => node(), construct: () => node() });
  class FakeAudio { constructor() { this.state = 'suspended'; this.resumes = 0; this.currentTime = 0; this.sampleRate = 44100; this.destination = node(); made.push(this); } resume() { this.resumes++; this.state = 'running'; return Promise.resolve(); } }
  globalThis.window = globalThis;
  globalThis.AudioContext = new Proxy(FakeAudio, { construct: (T, a) => new Proxy(new T(...a), { get: (o, k) => k in o ? o[k] : k === 'then' ? undefined : (o[k] = node()) }) });
  globalThis.fetch = () => Promise.reject(new Error('no network in tests'));
  const audio = await import('../src/audio.js');
  audio._resetAudio?.();
  audio.prepareAudio();
  assert.equal(made.length, 1, 'made at load');
  assert.equal(made[0].resumes, 0, 'asleep: no sound before a key or a touch');
  assert.equal(audio.audioStatus().state, 'off', 'and nothing else sees it yet');
  audio.initAudio();
  assert.equal(made.length, 1, 'the first key makes no second one');
  assert.equal(made[0].resumes, 1, 'it is woken inside that key press');
  audio.prepareAudio();
  assert.equal(made.length, 1, 'never a second');
  const main = src('main.js');
  assert.ok(main.indexOf('prepareAudio') > 0 && main.indexOf('prepareAudio, 0)') < main.indexOf('initInput('), 'main.js opens it before the keys are listened to');
});

test('the Hall is built and drawn behind the title, not on the walk out at the end of the story', () => {
  const r = src('render3d.js');
  assert.match(r, /else if \(!hallX && !G\.started && performance\.now\(\) - warmedAt > \d+\) warmHall\(\)/, 'a moment after the town is warmed, only while the title is up');
  const w = r.slice(r.indexOf('function warmHall'), r.indexOf('\n}\n', r.indexOf('function warmHallDraw')));
  assert.match(w, /drawHall\(view\.w, view\.h, true\)/, 'through its own draw, so its lights and its people are as they will be');
  assert.match(w, /Object\.assign\(cam, keep\)/, 'and the city\'s camera put back after');
  assert.match(w, /warmKit\(renderer, hallS, camera\)/, 'every body\'s looks under the Hall\'s lights too');
  // The lens itself and the 2D view put back too, or the title city is drawn one frame in the Hall's framing.
  assert.match(w, /camera\.position\.copy\(pos\); camera\.quaternion\.copy\(quat\); Object\.assign\(camera, proj\); camera\.updateProjectionMatrix\(\)/, 'the lens\'s pose and projection');
  assert.match(w, /G\.view\.w = gv\.w; G\.view\.h = gv\.h; G\.cam\.x = gc\.x; G\.cam\.y = gc\.y/, 'the 2D view and camera');
  // What it builds must not depend on the story: the cots and who lies on them are laid out at load.
  const h = src('hall.js'), init = h.slice(h.indexOf('export function initHall'), h.indexOf('export function enterHall'));
  assert.match(init, /cot\.res = G\.residents\[ri\+\+\]/);
  assert.doesNotMatch(r, /hallX = null;/, 'nothing ever throws the built Hall away');
});

test('the warm-up dresses in the same looks every time: no fresh set of materials left behind each warm-up', () => {
  assert.equal(typeof r3._warmLook, 'function');
  assert.equal(r3._warmLook('res1'), r3._warmLook('res1'), 'one look per kind, kept');
  assert.notEqual(r3._warmLook('res1'), r3._warmLook('guard'));
});

test('rings are drawn in their own colour: a red tell red, a green ally ring green (not all bone-white)', () => {
  assert.equal(r3.ringRGB('#ff4a3d'), '255,74,61');
  assert.equal(r3.ringRGB('#7dffb0'), '125,255,176');
  assert.equal(r3.ringRGB('#ffffff'), '250,243,228');
  const r = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(r, /ringRGB\(f\.color\)/, 'the ring draw uses it');
  assert.match(r, /f\.close/, 'and a tell ring closes in');
});

// How the street looks and takes damage: car paint, glass and dents, the things along the kerb, and the bits that fly off.
// Also the lens: whatever comes between the camera and Iris thins out, so nothing on the street ever hides a fight.
import * as THREE from 'three';
import { G } from './state.js';
import { T } from './world.js';
import { cars } from './traffic.js';
import { things, bits } from './things.js';
import { mulberry } from './util.js';
import { Up } from './names.js';

const S = 1 / T;

/* ---------- the lens ---------- */

export const lens = { uWren: { value: new THREE.Vector3(0, 0, -5) }, uLens: { value: 0 }, uFoe: { value: new THREE.Vector3(0, 0, -5) }, uFoeOn: { value: 0 } };
// The hole's shape, shared by the shader below and lensKeep() (the same sum on the CPU, for the tests and tools/cam).
// It is cut on the screen, not in the world: an upright oval around Iris's own outline, the same size in the picture
// however near the camera the thing in the way is. A tree that stands beside her in the picture is not touched.
// IN..OUT: the oval's half-width in tiles at her distance, gone inside, whole outside. TALL: its height over its width.
// GAP..GAP+FADE: it stops short of her in depth, and fades out towards her over that depth.
// NEAR: only what is right against the glass thins out by depth alone.
export const HOLE = { IN: 0.3, OUT: 0.62, TALL: 2.2, GAP: 0.4, FADE: 0.45, NEAR: [0.3, 0.9] };
// An ordered 8x8 screen pattern: a part-open hole reads as an even veil, not as static. (No frame blending to hide noise.)
export const DITHER = `
  float lensB2(vec2 a) { a = floor(a); return fract(a.x / 2. + a.y * a.y * .75); }
  float lensB8(vec2 a) { return lensB2(.25 * a) * .0625 + lensB2(.5 * a) * .25 + lensB2(a); }\n`;
const sight = { eye: new THREE.Vector3(), to: new THREE.Vector3(), sx: 0, sz: 0, on: false, air: false, fight: false, dt: 0, last: 0, foe: false, foeTo: new THREE.Vector3(), fx: 0, fz: 0 };
const wp = new THREE.Vector3(), fp = new THREE.Vector3();
// air: she is in a jump, a slide, a climb or a fall. The camera sweeps past things then; they only cross the view.
// fight: the shot is framing a fight (SEE.fight).
export function aimLens(camera, x, y, z, on, air = false, foe = null, fight = false) {
  wp.set(x, y, z); sight.eye.copy(camera.position); sight.on = !!on; sight.air = !!air; sight.fight = !!(on && fight);
  // The hole has half faded in by GAP + FADE / 2 short of her; the sight line stops there too.
  const d = wp.distanceTo(sight.eye); sight.to.copy(wp).lerp(sight.eye, Math.min(1, (HOLE.GAP + HOLE.FADE * 0.5) / Math.max(d, 1e-3)));
  // Across the picture, flat on the ground: where her shoulders are.
  const ax = sight.to.x - sight.eye.x, az = sight.to.z - sight.eye.z, al = Math.hypot(ax, az) || 1; sight.sx = -az / al; sight.sz = ax / al;
  lens.uWren.value.copy(wp.applyMatrix4(camera.matrixWorldInverse)); lens.uLens.value = on ? 1 : 0;
  // The one she is fighting gets a hole of its own (foe: its chest, in the world): a traffic light between the lens and the
  // Warden hid the whole of the boss fight while Iris herself stood clear.
  sight.foe = !!(on && foe);
  if (sight.foe) {
    fp.set(foe.x, foe.y, foe.z); const fd = fp.distanceTo(sight.eye);
    sight.foeTo.copy(fp).lerp(sight.eye, Math.min(1, (HOLE.GAP + HOLE.FADE * 0.5) / Math.max(fd, 1e-3)));
    const bx = sight.foeTo.x - sight.eye.x, bz = sight.foeTo.z - sight.eye.z, bl = Math.hypot(bx, bz) || 1; sight.fx = -bz / bl; sight.fz = bx / bl;
    lens.uFoe.value.copy(fp.applyMatrix4(camera.matrixWorldInverse));
  }
  lens.uFoeOn.value = sight.foe ? 1 : 0;
}

// Give any lit material a hole along the line from the eye to Iris, plus a fade right at the glass.
// The hole only opens in a thing that has stood between the eye and Iris for a moment (aSee for each copy of an
// instanced prop, uSee for a car), so a post that only flashes past during a dodge is left alone.
const NONE = { value: 0 }, f = n => n.toFixed(3);
export function seeThrough(m, see = NONE) {
  if (!m || m.userData.lens || m.isMeshBasicMaterial) return m;
  m.userData.lens = true; m.userData.see = see;
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r);
    Object.assign(s.uniforms, lens); s.uniforms.uSee = see;
    s.vertexShader = 'uniform float uSee; varying float vSee; varying float vNear;\n#if defined(USE_INSTANCING) || defined(LENS_VERTEX)\nattribute float aSee; attribute float aNear;\n#endif\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #if defined(USE_INSTANCING) || defined(LENS_VERTEX)
        vSee = aSee; vNear = aNear;
      #else
        vSee = uSee; vNear = 0.;
      #endif`);
    s.fragmentShader = 'uniform vec3 uWren; uniform vec3 uFoe; uniform float uLens; uniform float uFoeOn; varying float vSee; varying float vNear;\n' + DITHER + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec3 q = vec3(-vViewPosition.xy, vViewPosition.z); float far = -uWren.z, k = q.z / max(far, .1);
        float hole = smoothstep(${f(HOLE.IN)}, ${f(HOLE.OUT)}, length((q.xy / max(k, .02) - uWren.xy) * vec2(1., ${f(1 / HOLE.TALL)})));
        float deep = smoothstep(${f(HOLE.GAP)}, ${f(HOLE.GAP + HOLE.FADE)}, far - q.z);
        float farF = -uFoe.z, kF = q.z / max(farF, .1);
        float holeF = smoothstep(${f(HOLE.IN)}, ${f(HOLE.OUT)}, length((q.xy / max(kF, .02) - uFoe.xy) * vec2(1., ${f(1 / HOLE.TALL)})));
        float deepF = smoothstep(${f(HOLE.GAP)}, ${f(HOLE.GAP + HOLE.FADE)}, farF - q.z) * uFoeOn;
        float keep = min(min(mix(1., hole, deep * clamp(vSee, 0., 1.)), mix(1., holeF, deepF * clamp(vSee, 0., 1.))), smoothstep(${f(HOLE.NEAR[0])}, ${f(HOLE.NEAR[1])}, q.z));
        keep = min(keep, 1. - ${f(POST.veil)} * clamp(vNear, 0., 1.));
        if (uLens > .5 && keep < .999 && keep < .02 + .98 * lensB8(gl_FragCoord.xy)) discard; }`);
  };
  m.customProgramCacheKey = () => key + '|lens6';
  return m;
}
// The shader's sum for one point. q: the point seen from the camera (x right, y up, z depth ahead), wren: lens.uWren.value,
// see: how far this thing's hole has opened. Returns what is left of it, 1 whole to 0 gone.
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// near: the thing's own veil, 0 to 1 (aNear: thin furniture by the lens, POST.veil).
export function lensKeep(q, wren, see, foe = null, near = 0) {
  const one = c => {
    const far = -c.z, k = q.z / Math.max(far, 0.1);
    const hole = sm(HOLE.IN, HOLE.OUT, Math.hypot(q.x / Math.max(k, 0.02) - c.x, (q.y / Math.max(k, 0.02) - c.y) / HOLE.TALL));
    const deep = sm(HOLE.GAP, HOLE.GAP + HOLE.FADE, far - q.z);
    return 1 + (hole - 1) * deep * Math.min(1, Math.max(0, see));
  };
  return Math.min(one(wren), foe ? one(foe) : 1, sm(HOLE.NEAR[0], HOLE.NEAR[1], q.z), 1 - POST.veil * Math.min(1, Math.max(0, near)));
}

// Does this box cover any of her outline, seen from the camera? Five lines from the eye: to her chest, head, shins and
// either shoulder. THIN lets a post narrower than the gaps between them still count. [x0, y0, z0, x1, y1, z1] at `at`.
const THIN = 0.1, edge = new THREE.Vector3();
function crosses(box, at, a, b) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const lo = box[at + i] - THIN, hi = box[at + 3 + i] + THIN, o = a.getComponent(i), d = b.getComponent(i) - o;
    if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return false; continue; }
    const u = (lo - o) / d, w = (hi - o) / d;
    t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
    if (t0 > t1) return false;
  }
  return true;
}
function outline(box, at, a, b, sx, sz) {
  if (crosses(box, at, a, b)) return true;
  for (const [side, up] of OUTLINE) if (crosses(box, at, a, edge.set(b.x + sx * side, b.y + up, b.z + sz * side))) return true;
  return false;
}
// In the way of Iris, or of the one she is fighting (seeProps; a car's own frame passes its own lines and no foe).
function blocks(box, at, a = sight.eye, b = sight.to, sx = sight.sx, sz = sight.sz, foe = sight.foe) {
  return outline(box, at, a, b, sx, sz) || (foe && outline(box, at, a, sight.foeTo, sight.fx, sight.fz));
}
const OUTLINE = [[0, 0.75], [0, -0.6], [0.22, 0.2], [-0.22, 0.2]];
// One thing's hole, a frame on. o: { see: how far open, 0..1; dwell: seconds it has been in the way }.
// It must stand in the way for `wait` before it starts to open, so a post she runs past is left whole, and that
// clock does not run while she is in the air: nothing new opens during a jump. Then it opens and closes by easing.
// In a fight (fight: the shot is framing someone she is fighting) Iris's body is the picture: a pole or a sign that comes
// between the lens and her opens after only `fight.wait`, faster, and in the air too (Batch I: a corner's street sign and
// its pole hid her whole dodge, the hole held shut for the length of the jump and the wait after it). A post a dodge
// sweeps past may open for a moment then; in a fight that is the lesser harm.
export const SEE = { wait: 0.22, open: 0.16, close: 0.24, fight: { wait: 0.05, open: 0.09 } };
export function seeStep(o, hit, air, dt, fight = false) {
  if (!hit) o.dwell = 0; else if (!air || fight) o.dwell += dt;
  const wait = fight ? SEE.fight.wait : SEE.wait, open = fight ? SEE.fight.open : SEE.open;
  const go = hit && (o.see > 0 || o.dwell > wait), k = o.see + ((go ? 1 : 0) - o.see) * (1 - Math.exp(-dt / (go ? open : SEE.close)));
  o.see = k < 0.004 && !go ? 0 : k;
  return o;
}
const own = { see: 0, dwell: 0 };

// Every instanced prop that carries the lens gets a number for each copy: how far its hole is open.
const watched = [], bb = new THREE.Box3(), im = new THREE.Matrix4();
// The shadow pass for watched furniture: a copy whose near veil (aNear, POST) is past half casts no shadow.
let veilDepthM = null;
export function veilDepth() {
  if (veilDepthM) return veilDepthM;
  veilDepthM = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  veilDepthM.onBeforeCompile = s => {
    s.vertexShader = 'varying float vNear;\n#ifdef USE_INSTANCING\nattribute float aNear;\n#endif\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vNear = aNear;
      #else
        vNear = 0.;
      #endif`);
    s.fragmentShader = 'varying float vNear;\n' + s.fragmentShader.replace('void main() {', 'void main() {\n  if (vNear > .5) discard;');
  };
  veilDepthM.customProgramCacheKey = () => 'veilDepth1';
  return veilDepthM;
}
export const _watched = watched;                     // (for tools and checks)
export function watchProps(scene) {
  scene.traverse(o => {
    if (!o.isInstancedMesh || o.userData.see || ![].concat(o.material).some(m => m.userData.lens)) return;
    // Two sets of traffic lights share one model: each needs its own list, so each gets its own thin copy of the geometry.
    const src = o.geometry, g = new THREE.BufferGeometry();
    g.index = src.index; Object.assign(g.attributes, src.attributes); g.groups = src.groups; g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
    const see = new THREE.InstancedBufferAttribute(new Float32Array(o.count), 1); see.setUsage(THREE.DynamicDrawUsage);
    const nearA = new THREE.InstancedBufferAttribute(new Float32Array(o.count), 1); nearA.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSee', see); g.setAttribute('aNear', nearA); o.geometry = g;
    if (!g.boundingBox) g.computeBoundingBox();
    o.userData.see = { see, dwell: new Float32Array(o.count), box: new Float32Array(o.count * 6), stamp: -1, near: nearA, nDwell: new Float32Array(o.count) };
    // Its shadow goes with it: a lamp post faded away in front of the lens left its shadow lying across the pavement, a
    // dark streak from nothing (the Chrome QA, the Warden fight). Not for leaves: their cut-out cards need their own.
    if (o.castShadow && ![].concat(o.material).some(m => m.alphaTest > 0 || m.transparent || m.map?.format === THREE.RGBAFormat && m.alphaTest)) o.customDepthMaterial = veilDepth();
    watched.push(o);
  });
}
function boxes(o, w) {                                 // where each copy stands now (a kicked bin moves)
  w.stamp = o.instanceMatrix.version; o.updateMatrixWorld();
  for (let i = 0; i < o.count; i++) {
    o.getMatrixAt(i, im); bb.copy(o.geometry.boundingBox).applyMatrix4(im.premultiply(o.matrixWorld));
    bb.min.toArray(w.box, i * 6); bb.max.toArray(w.box, i * 6 + 3);
  }
}
const carBox = [0, 0, 0, 0, 2, 0], ce = new THREE.Vector3(), ct = new THREE.Vector3();
function carBlocks(c) {                                // the same test in the car's own frame: along its length, then across
  const turn = (v, out) => { const x = v.x - c.x * S, z = v.z - c.y * S; return out.set(x * c.dx + z * c.dy, v.y, -x * c.dy + z * c.dx); };
  carBox[0] = -(carBox[3] = c.len * S / 2); carBox[2] = -(carBox[5] = c.wid * S / 2);
  return blocks(carBox, 0, turn(sight.eye, ce), turn(sight.to, ct), sight.sx * c.dx + sight.sz * c.dy, -sight.sx * c.dy + sight.sz * c.dx, false);
}
// Thin street furniture (a lamp post, a traffic light's pole, a sign, a meter) standing right in front of the lens fades to a
// light veil as a whole, wherever it is in the picture: a post a pace from the glass covered a fifth of the screen with only
// Iris's own small hole cut in it (play-test: Control's first walk, the camera behind lamp posts and railings). thin: its
// narrower footprint side, in tiles; near: how close to the lens (ground distance to the box), and nearer than Iris; veil:
// how much of it drops out.
// by: and one standing right by Iris, over her in the picture (lateral within `by` tiles of the sight line, its depth
// from `before` short of the sight line's end to just past her): the hole stops short of her (HOLE.GAP), so a traffic
// light's pole and head a step in front of her covered her whole (the Chrome QA, a possession tell).
export const POST = { thin: 0.42, near: 2.6, veil: 0.9, by: 0.5, before: 0.6 };
export function nearPost(box, at, eye, fx, fz, irisD) {
  const w = Math.min(box[at + 3] - box[at], box[at + 5] - box[at + 2]);
  if (w > POST.thin || box[at + 4] - box[at + 1] < 0.9) return false;
  const cx = (box[at] + box[at + 3]) / 2, cz = (box[at + 2] + box[at + 5]) / 2;
  if ((cx - eye.x) * fx + (cz - eye.z) * fz <= 0) return false;                        // behind the lens
  const dx = Math.max(box[at] - eye.x, 0, eye.x - box[at + 3]), dz = Math.max(box[at + 2] - eye.z, 0, eye.z - box[at + 5]), d = Math.hypot(dx, dz);
  if (d < POST.near && d < irisD - 0.5) return true;
  const along = (cx - eye.x) * fx + (cz - eye.z) * fz, side = Math.abs((cx - eye.x) * fz - (cz - eye.z) * fx);
  return along > irisD - POST.before && along < irisD + HOLE.GAP + HOLE.FADE * 0.5 && side < POST.by + w / 2;
}
// A tree's crown with the lens inside it, or within `pad` tiles of it (Batch E QA: after Ruth's lesson by the clock tower the
// camera stood in a canopy and leaves covered most of the picture). The whole crown takes the near veil, as a post does.
// box: the crown's leaves, [x0, y0, z0, x1, y1, z1] at `at`; eye: the camera, both in tiles.
export const CROWN_EYE = { pad: 0.35 };
export function inCrown(box, at, eye, pad = CROWN_EYE.pad) {
  return eye.x > box[at] - pad && eye.x < box[at + 3] + pad && eye.y > box[at + 1] - pad && eye.y < box[at + 4] + pad &&
    eye.z > box[at + 2] - pad && eye.z < box[at + 5] + pad;
}
// Many things merged into one mesh, one draw (the corner signs: every junction's pair of street-name blades): each has its
// own hole and near veil all the same, carried on its vertices (aSee, aNear, read by the shader under LENS_VERTEX). Batch I:
// the blades stood in no lens at all, and a corner's sign hid Iris's dodge in a fight (Mercer Street). parts, in tiles:
// [{ box: [x0, y0, z0, x1, y1, z1] (what is in the way), post: the same for its pole, or null (near the glass, the whole
// part veils with its pole, as a lamp's head does), from, count (its vertices) }].
const merged = [];
export const _merged = merged;                       // (for tools and checks)
export const _lensDebug = { sight, blocks: (box, at) => blocks(box, at) };
export function watchMerged(mesh, parts) {
  const g = mesh.geometry, n = g.attributes.position.count;
  for (const k of ['aSee', 'aNear']) { const a = new THREE.BufferAttribute(new Float32Array(n), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
  for (const m of [].concat(mesh.material)) { m.defines = { ...(m.defines || {}), LENS_VERTEX: '' }; seeThrough(m); }
  mesh.userData.see = { parts: parts.map(p => ({ ...p, see: 0, dwell: 0, near: 0, nDwell: 0 })) };
  merged.push(mesh);
  return mesh;
}
// One hole for many things that share a material and are part of bigger meshes (the café awnings: one striped cloth for
// each part of town, on many buildings). The hole is only ever cut in front of Iris in the picture, so one number for all
// of them is enough: it opens while any of their boxes (tiles, [x0, y0, z0, x1, y1, z1]) is in the way. Batch I: an
// awning between the lens and Iris at a café front hid a fight; only a look from high up had thinned it.
const shared = [];
export const _shared = shared;                       // (for tools and checks)
export function shareLens(m) {
  const see = { value: 0 };
  seeThrough(m, see); shared.push({ m, see, boxes: [], dwell: 0 });
  return m;
}
export function shareBox(m, box) { shared.find(e => e.m === m)?.boxes.push(box); }
// A thing that hangs off a pole (a banner, userData.hangs): near the glass it veils as if it reached the ground, like the
// pole it is on.
const hung = new Float32Array(6);
function postBox(o, box, at) {
  if (!o.userData.hangs) return [box, at];
  for (let k = 0; k < 6; k++) hung[k] = box[at + k];
  hung[1] = Math.min(hung[1], 0.2);
  return [hung, 0];
}
// Once a frame, after the camera is aimed and before the cars are drawn. Real time: a hole still opens in bullet time.
export function seeProps() {
  const now = performance.now(), dt = sight.dt = Math.min(0.05, sight.last ? (now - sight.last) / 1000 : 0.016); sight.last = now;
  const fl = Math.hypot(sight.to.x - sight.eye.x, sight.to.z - sight.eye.z) || 1, fx = (sight.to.x - sight.eye.x) / fl, fz = (sight.to.z - sight.eye.z) / fl;
  for (const o of watched) {
    const w = o.userData.see, a = w.see.array;
    if (w.stamp !== o.instanceMatrix.version) boxes(o, w);
    let changed = false, nChanged = false;
    const na = w.near.array;
    // One thing is several meshes (a lamp post's pole, its head, its bulb): copy i of each is the same post. The veil is
    // decided for the post as a whole, so a lamp's head (too small to count as thin furniture on its own) fades with its
    // pole, not left as a bright stippled blob against the glass (the Chrome QA).
    const kin = w.kin || (w.kin = o.userData.model ? watched.filter(q => q.userData.model === o.userData.model && q.count === o.count) : [o]);
    for (let i = 0; i < o.count; i++) {
      const hit = sight.on && blocks(w.box, i * 6);
      let close = false;
      if (w.crown === undefined) w.crown = [].concat(o.material).some(m => m.userData.crown);
      if (w.crown) close = sight.on && inCrown(w.box, i * 6, sight.eye);
      else if (sight.on) for (const q of kin) { const qw = q.userData.see; if (qw.stamp !== q.instanceMatrix.version) boxes(q, qw); const [pb, at] = postBox(q, qw.box, i * 6); if (nearPost(pb, at, sight.eye, fx, fz, fl)) { close = true; break; } }
      if (close || na[i] !== 0) {
        own.see = na[i]; own.dwell = w.nDwell[i]; seeStep(own, close, sight.air, dt, sight.fight);
        w.nDwell[i] = own.dwell; if (own.see !== na[i]) { na[i] = own.see; nChanged = true; }
      } else w.nDwell[i] = 0;
      if (!hit && a[i] === 0) { w.dwell[i] = 0; continue; }
      own.see = a[i]; own.dwell = w.dwell[i]; seeStep(own, hit, sight.air, dt, sight.fight);
      w.dwell[i] = own.dwell; if (own.see !== a[i]) { a[i] = own.see; changed = true; }
    }
    if (changed) w.see.needsUpdate = true;
    if (nChanged) w.near.needsUpdate = true;
  }
  for (const e of shared) {
    const hit = sight.on && e.boxes.some(b => blocks(b, 0));
    if (!hit && e.see.value === 0) { e.dwell = 0; continue; }
    own.see = e.see.value; own.dwell = e.dwell; seeStep(own, hit, sight.air, dt, sight.fight); e.see.value = own.see; e.dwell = own.dwell;
  }
  for (const o of merged) {
    const g = o.geometry, A = g.attributes.aSee, N = g.attributes.aNear;
    for (const p of o.userData.see.parts) {
      const hit = sight.on && blocks(p.box, 0), close = sight.on && !!p.post && nearPost(p.post, 0, sight.eye, fx, fz, fl);
      if (close || p.near !== 0) {
        own.see = p.near; own.dwell = p.nDwell; seeStep(own, close, sight.air, dt, sight.fight); p.nDwell = own.dwell;
        if (own.see !== p.near) { p.near = own.see; N.array.fill(p.near, p.from, p.from + p.count); N.needsUpdate = true; }
      } else p.nDwell = 0;
      if (!hit && p.see === 0) { p.dwell = 0; continue; }
      own.see = p.see; own.dwell = p.dwell; seeStep(own, hit, sight.air, dt, sight.fight); p.dwell = own.dwell;
      if (own.see !== p.see) { p.see = own.see; A.array.fill(p.see, p.from, p.from + p.count); A.needsUpdate = true; }
    }
  }
}

/* ---------- wear ---------- */

const NOISE = `
  float n31(vec3 p) { p = fract(p * vec3(.1031, .103, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(n31(i), n31(i + vec3(1,0,0)), f.x), mix(n31(i + vec3(0,1,0)), n31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(n31(i + vec3(0,0,1)), n31(i + vec3(1,0,1)), f.x), mix(n31(i + vec3(0,1,1)), n31(i + vec3(1,1,1)), f.x), f.y), f.z); }\n`;

// Painted metal, wood or stone that has stood outside: chips down to rust or primer, grime near the pavement.
function worn(m, { chip = 0.3, under = '#5a3522', grime = 0.5, grain = 0 } = {}) {
  const u = new THREE.Color(under), key = [chip, under, grime, grain].join();
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position;');
    s.fragmentShader = 'varying vec3 vO;\n' + NOISE + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float wn = n3(vO * 24.) * .6 + n3(vO * 61.) * .4, chipK = smoothstep(${(0.86 - chip * 0.3).toFixed(3)}, ${(0.9 - chip * 0.3).toFixed(3)}, wn);
      ${grain ? `float gr = n3(vec3(vO.x * 5., vO.y * 70., vO.z * 70.)); diffuseColor.rgb *= .62 + .62 * gr;` : 'diffuseColor.rgb *= .88 + .24 * n3(vO * 9.);'}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${u.r.toFixed(3)}, ${u.g.toFixed(3)}, ${u.b.toFixed(3)}), chipK);
      diffuseColor.rgb *= 1. - ${grime.toFixed(2)} * exp(-max(0., vO.y) * 5.) * (.5 + .5 * n3(vO * 12.));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .95, chipK); roughnessFactor = clamp(roughnessFactor + (n3(vO * 17.) - .5) * .12, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1. - chipK;');
  };
  m.customProgramCacheKey = () => 'worn' + key;
  return m;
}

const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// The shelter's poster. Lethe pays for all the advertising in Elysium.
function poster() {
  return canvasTex(384, 1024, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f6c98a'); g.addColorStop(0.55, '#e88d5d'); g.addColorStop(0.56, '#2f5a50'); g.addColorStop(1, '#1d3b36'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff0cf'; x.beginPath(); x.arc(w * 0.5, h * 0.44, 92, 0, 7); x.fill();
    x.fillStyle = '#1d3b36'; for (let i = 0; i < 9; i++) { const bw = 30 + (i * 37) % 26, bh = 60 + (i * 71) % 130; x.fillRect(i * 44 - 6, h * 0.562 - bh, bw, bh + 4); }
    x.fillStyle = '#f7ecd8'; x.textAlign = 'center'; x.font = '600 66px Avenir Next, Helvetica, sans-serif';
    ['Stay', 'a little', 'longer.'].forEach((s, i) => x.fillText(s, w / 2, h * 0.69 + i * 72));
    x.font = '500 23px Avenir Next, Helvetica, sans-serif'; x.fillText(Up.city, w / 2, h * 0.93); x.font = '400 18px Avenir Next, Helvetica, sans-serif'; x.fillText('another lovely day', w / 2, h * 0.955);
  });
}
function signFace() {
  return canvasTex(512, 380, (x, w, h) => {
    x.fillStyle = '#1f4b40'; x.fillRect(0, 0, w, h); x.strokeStyle = '#efe7d6'; x.lineWidth = 10; x.strokeRect(20, 20, w - 40, h - 40);
    x.fillStyle = '#efe7d6'; x.textAlign = 'center'; x.font = '700 64px Avenir Next, Helvetica, sans-serif'; x.fillText('NO NEED', w / 2, 148); x.fillText('TO HURRY', w / 2, 222);
    x.font = '500 30px Avenir Next, Helvetica, sans-serif'; x.fillText(Up.city, w / 2, 304);
  });
}

// Better surfaces for the kerbside models, by material name. Runs once, before they are copied about the city.
export function dressStreet(M) {
  const std = (color, roughness, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const enamel = (color, o) => worn(new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.25 }), o);
  const iron = worn(std('#23292b', 0.5, 0.6), { chip: 0.25, under: '#4a3124', grime: 0.45 }), steel = worn(std('#6d757a', 0.38, 0.85), { chip: 0.1, under: '#3b3a38', grime: 0.4 });
  const wood = worn(std('#a06c40', 0.7), { chip: 0.12, under: '#3a281b', grime: 0.3, grain: 1 });
  const pane = std('#b9cdd2', 0.05, 0, { transparent: true, opacity: 0.2, envMapIntensity: 2.2, depthWrite: false, side: THREE.DoubleSide });
  const sets = {
    hydrant: { Hydrant: enamel('#b3261c', { chip: 0.5, under: '#5b2f20', grime: 0.6 }), HydrantCap: enamel('#d8d2c2', { chip: 0.4, grime: 0.4 }) },
    bin: { Bin: enamel('#1f4a3c', { chip: 0.35, grime: 0.6 }), BinTrim: steel, Dark: std('#0c0d0d', 0.95) },
    bench: { Wood: wood, Dark: iron },
    bus_stop: { Frame: worn(std('#2a3134', 0.42, 0.6), { chip: 0.12, grime: 0.4 }), Glass: pane, Roof: worn(std('#33393b', 0.9, 0), { chip: -0.4, grime: 0 }), Seat: wood },
    street_sign: { Metal: steel, SignBack: steel, SignPlate: std('#ffffff', 0.5, 0, { map: signFace() }) },
    parking_meter: { Metal: steel, MeterBody: enamel('#2b3d49', { chip: 0.3 }), MeterTop: steel, Dark: std('#0c0d0d', 0.9), Display: std('#0b1410', 0.2, 0, { emissive: '#6fe0a0', emissiveIntensity: 0.5 }) },
    traffic_light: { Housing: enamel('#15191a', { chip: 0.2, grime: 0 }), Metal: iron, Trim: iron },
    lamp: { Dark: iron }, planter: { Planter: worn(std('#b7ada0', 0.9), { chip: 0.2, under: '#8b8072', grime: 0.7 }) },
  };
  for (const k in M) {
    if (!M[k] || !sets[k] && !/^car_/.test(k)) continue;
    M[k].traverse(o => { if (o.isMesh) { if (sets[k] && sets[k][o.material.name]) { const n = o.material.name; o.material = sets[k][n]; o.material.name = n; } if (!/^car_/.test(k)) seeThrough(o.material); } });
  }
  if (M.bus_stop) {                                           // the poster, both sides of the lit panel
    const k = 1.1298 / 1.75, mat = std('#ffffff', 0.35, 0, { map: poster() }); mat.emissive.set('#ffffff'); mat.emissiveMap = mat.map; mat.emissiveIntensity = 0.45; mat.name = 'Poster'; seeThrough(mat);
    for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.64 * k, 1.72 * k), mat); q.position.set((1.45 + s * 0.092) * k, 1.17 * k, -(0.62 - 0.39) * k); q.rotation.y = s * Math.PI / 2; M.bus_stop.add(q); }
  }
}

/* ---------- things along the kerb, when something has happened to them ---------- */

const m4 = new THREE.Matrix4(), tip = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), none = new THREE.Matrix4().makeScale(0, 0, 0);
// parts: for each kind, its instanced meshes and the matrix each mesh has inside its model.
export function poseThings(parts, kerb) {
  for (const t of things) {
    if (!(t.hurt > 0) && !t.posed) continue;
    const list = parts[t.kind]; if (!list) continue;
    t.posed = t.hurt > 0;
    axis.set(Math.sin(t.dir), 0, -Math.cos(t.dir));
    // rolling: once a bin is on its side it turns about its own length
    qa.setFromAxisAngle(axis, -t.lean); qb.setFromAxisAngle(up, t.rot + (t.roll || 0) * 0.35); qa.multiply(qb);
    const lift = t.kind === 'bin' ? 0.17 * Math.sin(Math.min(1.57, Math.abs(t.lean))) + (t.fly && t.fly.hot ? 0.22 : 0) : 0;
    m4.compose(pos.set(t.x * S, kerb + lift, t.y * S), qa, one);
    for (const { mesh, at } of list) { mesh.setMatrixAt(t.i, mesh.userData.pane && t.hurt > 0 && !t.mending ? none : tip.multiplyMatrices(m4, at)); mesh.instanceMatrix.needsUpdate = true; }
  }
}

// The burst main: a column of water that frays as it climbs, falling back as the drops in `bits`.
let jetM, jetG;
const jets = new Map();
export function drawJets(scene, kerb) {
  for (const t of things) {
    if (t.kind !== 'hydrant' || !(t.jet > 0) && !jets.has(t)) continue;
    let j = jets.get(t);
    if (!j) {
      jetG ||= new THREE.CylinderGeometry(0.2, 0.035, 1, 20, 14, true).translate(0, 0.5, 0);
      jetM ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 } },
        vertexShader: 'uniform float t; varying vec2 vU; varying float vF; void main() { vU = uv; vec3 p = position; float b = uv.y * uv.y; p.x += b * .09 * sin(t * 9. + uv.y * 7.); p.z += b * .09 * cos(t * 7. + uv.y * 6.); vec4 m = modelViewMatrix * vec4(p, 1.); vF = abs(normalize(normalMatrix * normal).z); gl_Position = projectionMatrix * m; }',
        fragmentShader: `uniform float t; varying vec2 vU; varying float vF;
          float h(vec2 p) { p = fract(p * vec2(123.3, 456.2)); p += dot(p, p + 45.3); return fract(p.x * p.y); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
          void main() { float s = n(vec2(vU.x * 26., vU.y * 5. - t * 11.)) * .6 + n(vec2(vU.x * 60., vU.y * 12. - t * 19.)) * .4;
            float a = smoothstep(.28 + vU.y * .34, .8, s + .18) * (1. - smoothstep(.7, 1., vU.y)) * smoothstep(.0, .6, vF) * .85; gl_FragColor = vec4(mix(vec3(.62, .74, .78), vec3(1.), s * .9), a); }` });
      j = new THREE.Mesh(jetG, jetM); j.renderOrder = 3; scene.add(j); jets.set(t, j);
    }
    const k = Math.min(1, Math.max(0, t.jet) * 0.8);
    j.visible = k > 0; jetM.uniforms.t.value = G.wt % 100;
    j.position.set(t.x * S, kerb + 0.36, t.y * S); j.scale.set(0.6 + k * 0.5, 1.7 * k + 0.01, 0.6 + k * 0.5);
  }
}

/* ---------- cars ---------- */

// Paint, glass and trim of one car all give way around the same dents, so nothing floats off the body.
function dentable(m, u, extra = '') {
  const glass = m.name === 'Glass', paint = m.name === 'Paint';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = 'uniform vec4 uDent[3]; uniform vec3 uPush[3]; varying vec3 vO;\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 give = vec3(0.); for (int i = 0; i < 3; i++) { vec3 r = position - uDent[i].xyz; float w = uDent[i].w * exp(-dot(r, r) * 13.);
          float fold = .75 + .5 * sin(r.y * 34. + r.z * 21.) * sin(r.z * 27. - r.y * 9.); give += uPush[i] * w * fold; objectNormal += (r * 9. - uPush[i] * fold) * w * 2.2; }
        objectNormal = normalize(objectNormal);`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position; transformed += give;');
    s.fragmentShader = 'uniform vec4 uDent[3]; varying vec3 vO;\n' + NOISE + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float scar = 0.; for (int i = 0; i < 3; i++) scar += uDent[i].w * 7. * exp(-dot(vO - uDent[i].xyz, vO - uDent[i].xyz) * 30.);
        ${paint ? `float dust = exp(-max(0., vO.y - .13) * 9.) * (.45 + .55 * n3(vO * 11.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .165, .13), dust * .75);
          float scrape = smoothstep(.62, .7, n3(vec3(vO.x * 9., vO.y * 60., vO.z * 9.)) * min(1., scar * 1.3)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .43, .44), scrape);` : ''}
        ${glass ? `float web = 0.; for (int i = 0; i < 3; i++) if (uDent[i].w > .001) { vec3 r = vO - uDent[i].xyz; float d = length(r), a = atan(r.y, r.x + r.z), ray = abs(fract(a * 2.3 + n3(vec3(floor(a * 2.3), d * 6., float(i))) * .5) - .5), ringy = abs(fract(d * 11. + n3(vec3(a * 2., 3., 1.)) * .7) - .5);
          web = max(web, (smoothstep(.07, .0, ray * (d * 3. + .15)) + smoothstep(.06, .0, ringy) * .7) * smoothstep(.85, .1, d) * min(1., uDent[i].w * 18.)); }
          diffuseColor = mix(diffuseColor, vec4(.86, .92, .94, .95), clamp(web, 0., .9));` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n ${paint ? 'roughnessFactor = mix(roughnessFactor, .9, max(dust * .8, min(1., scar * .4)));' : ''}`)
      .replace('#include <clearcoat_pars_fragment>', '#include <clearcoat_pars_fragment>');
  };
  m.customProgramCacheKey = () => 'car' + (glass ? 'G' : paint ? 'P' : 'T');
  return seeThrough(m, u.uSee);
}

// What the quality level allows on the street (render3d.js sets these): the second shine on paint, shadows from wheels
// and trim, how near (tiles) a car shows its seams and seats, and how near its wheels show rims.
export const detail = { clearcoat: true, smallShadows: true, fine: 17, rims: Infinity };

export function carLook(g, color) {
  const u = { uDent: { value: [0, 1, 2].map(() => new THREE.Vector4()) }, uPush: { value: [0, 1, 2].map(() => new THREE.Vector3()) }, uSee: { value: 0 } }, seen = new Map(), by = {}, fine = [], rims = [], small = [];
  g.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    let m = seen.get(o.material);
    if (!m) {
      const n = o.material.name, src = o.material, wheel = n === 'Tyre' || n === 'Rim';
      if (n === 'Paint') m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.4, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.25 });
      else if (n === 'Glass') m = new THREE.MeshStandardMaterial({ color: '#0c1215', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.5, envMapIntensity: 2.6, depthWrite: false });
      else m = src.clone();
      m.name = n; if (wheel) seeThrough(m, u.uSee); else dentable(m, u);
      seen.set(src, m); by[n] = m;
    }
    o.material = m; o.castShadow = /Paint|Tyre|Trim/.test(m.name); if (m.name === 'Glass') o.renderOrder = 2;
    if (/Interior|Seam|Chrome|Plate/.test(m.name)) fine.push(o);
    else if (/^Wheel/.test(o.parent?.name || '') && /Rim|Trim/.test(m.name)) rims.push(o);
    if (/Tyre|Trim/.test(m.name)) small.push(o);
  });
  by.Headlight?.emissive.set('#fff2d0'); by.Taillight?.emissive.set('#ff1206');
  return { u, by, fine, rims, small };
}

let blobT;
export function carShade(c) {                                 // the soft dark under a car, where the sun's shadow is too crisp
  blobT ||= canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(0.55, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(c.wid * S * 1.3, c.len * S * 1.14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, opacity: 0.75 }));
  m.position.y = 0.012; return m;
}

// What the fight has done to it: dents, a rocking body, an alarm.
export function carDamage(v, c, dt) {
  const gap = Math.max(Math.abs(c.x - G.player.x), Math.abs(c.y - G.player.y)) / T, near = gap < detail.fine;      // seams and seats are for close up
  if (near !== v.near) { v.near = near; for (const o of v.fine) o.visible = near; }
  const rims = gap < detail.rims;
  if (rims !== v.rimsOn) { v.rimsOn = rims; for (const o of v.rims) o.visible = rims; }
  if (v.smallOn !== detail.smallShadows) { v.smallOn = detail.smallShadows; for (const o of v.small) o.castShadow = v.smallOn; }
  if (v.coat !== detail.clearcoat) { v.coat = detail.clearcoat; const m = v.by.Paint; if (m?.isMeshPhysicalMaterial) { m.clearcoat = v.coat ? 1 : 0; m.needsUpdate = true; } }
  // Its hole opens only while it stands between the eye and Iris.
  const hit = gap < 17 && sight.on && carBlocks(c);
  if (hit || v.u.uSee.value) { own.see = v.u.uSee.value; own.dwell = v.dwell || 0; seeStep(own, hit, sight.air, sight.dt, sight.fight); v.u.uSee.value = own.see; v.dwell = own.dwell; } else v.dwell = 0;
  for (let i = 0; i < 3; i++) {
    const d = c.dents && c.dents[i], D = v.u.uDent.value[i];
    if (!d || !(c.hurt > 0)) { D.w = 0; continue; }
    if (!d.grown) d.grown = 0; d.grown = Math.min(1, d.grown + dt * 14);
    D.set(d.side, d.h, d.along, d.amt * d.grown * Math.min(1, c.hurt * 2)); v.u.uPush.value[i].set(d.ns, -0.15, d.na);
  }
  // springs: the body leans on its wheels when shoved, and dips its nose under the brakes
  v.roll += v.rollV * dt; v.rollV += (-150 * v.roll - 7 * v.rollV) * dt + (c.rock || 0); c.rock = 0;
  v.pitch += v.pitchV * dt; v.pitchV += (-120 * (v.pitch + Math.max(-16, Math.min(6, c.acc || 0)) * 0.0028) - 11 * v.pitchV) * dt + (c.dip || 0) * 0.6; c.dip = 0;
  if (v.body) { v.body.rotation.z = -Math.max(-0.14, Math.min(0.14, v.roll * 0.35)); v.body.rotation.x = Math.max(-0.06, Math.min(0.06, v.pitch)); }
  const flash = c.alarm > 0 && Math.sin(G.wt * 15) > 0;
  if (v.by.Taillight) v.by.Taillight.emissiveIntensity = flash ? 3 : c.braking ? 1.3 : 0.25;
  if (v.by.Headlight) { v.by.Headlight.emissive.set(flash ? '#ffa030' : '#fff2d0'); v.by.Headlight.emissiveIntensity = flash ? 3 : 0.8; }
}

/* ---------- bits ---------- */

const LOOK = { glass: ['#cfe6ea', 0.05, 0.05, 0.008], metal: ['#8f9496', 0.06, 0.025, 0.02], wood: ['#8a5c38', 0.13, 0.02, 0.025], leaf: ['#5f7f3c', 0.06, 0.045, 0.006], paper: ['#e6dfce', 0.09, 0.07, 0.006], coin: ['#d8b04c', 0.035, 0.035, 0.008], water: ['#cfe3e8', 0.011, 0.028, 0.011] };
let chips;
const col = new THREE.Color(), eu = new THREE.Euler(), sc = new THREE.Vector3();
export function drawBits(scene) {
  if (!chips) {
    chips = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.1, envMapIntensity: 1.8 }), 660);
    chips.setColorAt(0, col); chips.frustumCulled = false; chips.castShadow = true; chips.userData.warm = true; scene.add(chips);
  }
  const n = Math.min(660, bits.length);
  for (let i = 0; i < n; i++) {
    const b = bits[i], L = LOOK[b.kind] || LOOK.metal, k = b.s * Math.min(1, (b.life - b.age) * 3);
    qa.setFromEuler(eu.set(b.r, b.r * 0.7, b.r * 1.3)); if (b.kind === 'water') qa.identity();
    chips.setMatrixAt(i, m4.compose(pos.set(b.x, b.y + 0.12, b.z), qa, sc.set(L[1] * k, L[2] * k, L[3] * k))); chips.setColorAt(i, col.set(L[0]));
  }
  chips.count = Math.max(1, n); chips.visible = n > 0; if (!n) chips.setMatrixAt(0, none); chips.instanceMatrix.needsUpdate = true; chips.instanceColor.needsUpdate = true;
}

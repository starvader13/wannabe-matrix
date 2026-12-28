// Elysium at street level: proper buildings, kerbs, a skyline past the edge of the district, sky, street furniture and cars.
// Everything here is built once; render3d.js owns the camera and the people.
import * as THREE from 'three';
import { T, W, H, BW, BH, PW, PH, tiles, GRASS, buildings, parkSpots, plaza, addSolid, addBox, streetProps, propSolids, lightPoles, POLE_R } from './world.js';
import { mulberry, TAU } from './util.js';
import { cars, lightFor } from './traffic.js';
import { paintWall, surface, worldUV, limits, shrink } from './pbr.js';
import { plantBoxes } from './foliage.js';
import { G } from './state.js';
import { addThing } from './things.js';
import { poseThings, drawJets, carLook, carShade, carDamage, drawBits, shareLens, shareBox } from './street3d.js';
import { facadeMeshes, wallMaterials, CASTS } from './facade3d.js';
import { Batch, weld } from './batch.js';
import { areaAt } from './civic.js';
import { AWNING, ROOF_SIGN } from './wayfind.js';

const S = 1 / T, PPU = 48;                         // texture pixels per unit
export const GF = { home: 2.5, cafe: 2.8, workshop: 3.0, office: 3.0, arcade: 2.9 };
export const ST = 2.2;                            // one upper storey
export const KERB = 0.12;                         // pavements stand this far above the road
const UPPER = { home: [2, 3, 4], cafe: [1, 2], workshop: [1, 2], office: [4, 5, 6, 7], arcade: [1, 2] };
const LABEL = { cafe: 'CAFÉ', workshop: 'WORKSHOP', office: 'OFFICE', arcade: 'ARCADE' };
const SIGN = '"Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return c; };
function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };

/* ---------- facades ---------- */

function noise(x, w, h, rng, a, b, n = 900) {
  for (let i = 0; i < n; i++) { x.fillStyle = rng() < 0.5 ? a : b; x.fillRect(rng() * w, rng() * h, 1 + rng() * 3, 1 + rng() * 2); }
}
function signTexture(text, ink, back) {
  const c = canvas(512, 96), x = c.getContext('2d');
  if (back) { x.fillStyle = back; x.fillRect(0, 0, 512, 96); }
  x.font = `800 60px ${SIGN}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = ink; x.fillText(text.split('').join(' '), 256, 52);
  return tex(c);
}
function roofTexture() {
  const c = canvas(128, 128), x = c.getContext('2d'), rng = mulberry(41);
  x.fillStyle = '#9a948c'; x.fillRect(0, 0, 128, 128);
  noise(x, 128, 128, rng, 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.1)', 700);
  x.fillStyle = 'rgba(40,40,40,0.25)'; for (let i = 0; i < 128; i += 32) { x.fillRect(i, 0, 1, 128); x.fillRect(0, i, 128, 1); }
  return tex(c, true);
}
function stripes(a, b) {
  const c = canvas(256, 64), x = c.getContext('2d');
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? b : a; x.fillRect(i * 32, 0, 32, 64); }
  x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(0, 54, 256, 10);
  return tex(c);
}

/* ---------- the buildings of the district ---------- */

// Seen from above and close by, a café's awning thins to a light stipple (Batch E QA: from a high camera the awning
// hid Adrian at the window table under it). steep: how far the eye is above the cloth over the distance to it (the
// sine of the look down); near: tiles. Level or far off it is whole, as before. Pure: the shader line's CPU twin.
export const AWNING_VEIL = { steep: [0.5, 0.8], near: [5, 9], most: 0.8 };
const sm01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function awningFade(up, dist) {
  const A = AWNING_VEIL;
  return A.most * sm01(A.steep[0], A.steep[1], up / Math.max(dist, 1e-3)) * (1 - sm01(A.near[0], A.near[1], dist));
}
function awningVeil(m) {
  const A = AWNING_VEIL, f = v => v.toFixed(3);
  m.userData.awning = true;                          // (tools/cam/occlusion.mjs reads the veil back)
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vAwW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAwW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = 'varying vec3 vAwW;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec3 d = cameraPosition - vAwW; float dist = length(d);
        float k = ${f(A.most)} * smoothstep(${f(A.steep[0])}, ${f(A.steep[1])}, d.y / max(dist, .001)) * (1. - smoothstep(${f(A.near[0])}, ${f(A.near[1])}, dist));
        if (k > .001 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < k) discard; }`);
  };
  m.customProgramCacheKey = () => 'awningVeil1';
  return m;
}

export function buildBuildings(scene, M) {
  const out = [], greens = [], rng = mulberry(17), roofT = roofTexture(), mats = wallMaterials();
  const roofPBR = surface('concrete_wall_003', { size: 3, color: '#c9c2b8', normal: 0.8 });
  const roofM = roofPBR.map ? roofPBR : new THREE.MeshStandardMaterial({ map: roofT, roughness: 1 });
  // Plain painted stone (parapets, copings, sign boards): one material, the colour carried by each box, so they weld together.
  const stoneM = new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true }), tint = new THREE.Color();
  const stoneOf = c => c;
  const dyed = (geo, c) => { tint.set(c); const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) tint.toArray(a, i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; };
  const signs = {}, batch = new Batch();
  // A café's awning wears its part of town's colour (src/wayfind3d.js AWNING): the same three accents as the corner signs.
  // And it takes the lens (src/street3d.js shareLens): an awning between the camera and Iris opens round her.
  const awnings = AWNING.map(col => shareLens(awningVeil(new THREE.MeshStandardMaterial({ map: stripes(col, '#efe5d2'), side: THREE.DoubleSide, roughness: 0.85 }))));
  buildings.forEach((b, i) => {
    const type = b.type, wU = b.pw * S, dU = b.ph * S;
    const ups = UPPER[type], upper = ups[Math.floor(rng() * ups.length)], hU = GF[type] + upper * ST;
    b.roofHeight = hU; // also drives the time to fall to the pavement
    const g = new THREE.Group(); g.position.set((b.x + b.pw / 2) * S, KERB, (b.y + b.ph / 2) * S);
    const add = (geo, m, shadow = true) => { if (typeof m === 'string') { dyed(geo, m); m = stoneM; } const o = new THREE.Mesh(geo, m); o.castShadow = shadow; o.receiveShadow = true; g.add(o); return o; };
    const heaps = facadeMeshes(type, wU, dU, GF[type], ST, upper, b.tint, i + 1);
    for (const k in mats) if (heaps[k].p.length) { const o = add(heaps[k].geometry(), mats[k], !!CASTS[k]); if (k === 'stain') o.renderOrder = 1; }
    for (const [x, y, z, a, w] of heaps.boxes) greens.push(new THREE.Matrix4().compose(new THREE.Vector3(g.position.x + x, KERB + y - 0.17, g.position.z + z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(w / 0.85, 0.62, 0.6)));
    // the roof, a parapet with its coping
    const rg = new THREE.PlaneGeometry(wU, dU).rotateX(-Math.PI / 2); worldUV(rg, b.x * S, b.y * S);
    add(rg, roofM).position.y = hU;
    const pm = stoneOf(type === 'office' ? '#a9a69d' : type === 'arcade' ? '#4a3d52' : type === 'workshop' ? '#8a5a48' : '#b9ab97'), cap = stoneOf(type === 'arcade' ? '#5c4c66' : '#cfc5b5');
    for (const [w2, d2, x2, z2] of [[wU, 0.16, 0, dU / 2 - 0.08], [wU, 0.16, 0, -dU / 2 + 0.08], [0.16, dU, wU / 2 - 0.08, 0], [0.16, dU, -wU / 2 + 0.08, 0]]) {
      add(new THREE.BoxGeometry(w2, 0.36, d2), pm).position.set(x2, hU + 0.18, z2);
      add(new THREE.BoxGeometry(w2 + 0.08, 0.06, d2 + 0.08), cap).position.set(x2, hU + 0.39, z2);
    }
    const front = dU / 2;
    if (LABEL[type]) {
      const sw = Math.min(type === 'office' ? 1.5 : 2.5, wU - 0.5), y = type === 'office' ? GF[type] - 0.1 : type === 'workshop' ? GF[type] - 0.3 : GF[type] - 0.41, out2 = { cafe: 0.066, arcade: 0.168, office: 0.146, workshop: 0.1 }[type];
      if (type === 'workshop') add(new THREE.BoxGeometry(sw + 0.25, 0.46, 0.08), stoneOf('#22282a')).position.set(0, y, front + 0.056);
      const sm = signs[type] ||= new THREE.MeshBasicMaterial({ map: signTexture(LABEL[type], type === 'arcade' ? '#ffe14d' : type === 'office' ? '#2b343a' : '#f3e6c8'), transparent: true, depthWrite: false });
      add(new THREE.PlaneGeometry(sw, sw * 96 / 512), sm, false).position.set(0, y, front + out2);
    }
    if (type === 'cafe') {                         // a striped awning on its arms, with a valance
      const stripe = awnings[areaAt(b.x + b.pw / 2)];
      const w2 = wU - 0.5, aw = add(new THREE.PlaneGeometry(w2, 0.92), stripe); aw.position.set(0, GF.cafe - 0.98, front + 0.5); aw.rotation.x = -1.15;
      const va = add(new THREE.PlaneGeometry(w2, 0.14), stripe); va.position.set(0, GF.cafe - 1.235, front + 0.92);
      // the cloth and its valance, in the world, for the lens
      shareBox(stripe, [g.position.x - w2 / 2, KERB + GF.cafe - 1.31, g.position.z + front + 0.08, g.position.x + w2 / 2, KERB + GF.cafe - 0.79, g.position.z + front + 0.93]);
    }
    // A sign up on the roof, facing the road behind (the shop fronts face the yards): what the block is, read from the
    // street and over the rooftops. Thin posts, high enough to walk under up there, so nothing new stands in the way.
    if (ROOF_SIGN[type]) {
      const R = ROOF_SIGN[type], sw = Math.min(R.w, wU - 0.6), sh = sw * 96 / 512, z = -dU / 2 + 0.08, y = hU + R.y;      // its posts stand in the parapet
      add(new THREE.BoxGeometry(sw + 0.18, sh + 0.12, 0.06), stoneOf(R.board)).position.set(0, y, z);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, y - hU - sh / 2, 0.05), stoneOf('#2a2d2e')).position.set(sx * sw * 0.36, hU + (y - hU - sh / 2) / 2, z);
      const sm = signs['roof ' + type] ||= new THREE.MeshBasicMaterial({ map: signTexture(LABEL[type], R.ink), transparent: true, depthWrite: false });
      const a = add(new THREE.PlaneGeometry(sw, sh), sm, false); a.position.set(0, y, z - 0.035); a.rotation.y = Math.PI;
      add(new THREE.PlaneGeometry(sw, sh), sm, false).position.set(0, y, z + 0.035);
    }
    // things on the roof
    const put = (name, x2, z2, rot, sc = 1) => {
      const src = M[name]; if (!src) return;
      const o = src.clone(true); o.position.set(x2, hU, z2); o.rotation.y = rot; o.scale.setScalar(sc);
      o.traverse(q => { if (q.isMesh) { q.castShadow = true; q.userData.prop = true; } });
      // Tanks and air units are solid to whoever is up on the roof. Antennas are thin enough to brush past.
      // Measured before it joins the building, so the box is in the building's own frame.
      if (name !== 'antenna') {
        const bb = new THREE.Box3().setFromObject(o);
        if (!bb.isEmpty()) addBox(b.x + b.pw / 2 + (bb.min.x + bb.max.x) / 2 * T, b.y + b.ph / 2 + (bb.min.z + bb.max.z) / 2 * T, (bb.max.x - bb.min.x) / 2 * T, (bb.max.z - bb.min.z) / 2 * T).roof = true;
      }
      g.add(o);
    };
    put('ac_unit', (rng() - 0.5) * (wU - 1.4), (rng() - 0.5) * (dU - 1.4), Math.floor(rng() * 4) * Math.PI / 2);
    if (rng() < 0.5) put('ac_unit', (rng() - 0.5) * (wU - 1.4), (rng() - 0.5) * (dU - 1.4), Math.floor(rng() * 4) * Math.PI / 2);
    if (type === 'office' || (type === 'home' && rng() < 0.35)) put('water_tank', (rng() - 0.5) * (wU - 2), (rng() - 0.5) * (dU - 2), rng() * TAU);
    if (rng() < 0.3) put('antenna', (rng() - 0.5) * (wU - 1), (rng() - 0.5) * (dU - 1), 0);
    // Nothing here moves again: hand every piece to the batch, kept apart by quarter of town so whole quarters
    // out of sight are skipped, and with the small things on the roofs apart so their shadows can be dropped.
    scene.add(g); g.updateMatrixWorld(true);
    const quarter = Math.floor(b.tx / 30) + ',' + Math.floor(b.ty / 26);
    g.traverse(o => { if (o.isMesh) batch.add(o, i, (o.userData.prop ? 'roof ' : 'walls ') + quarter); });
    scene.remove(g);
    out.push({ b, h: hU + KERB, wire: false, frame: null, id: i });
  });
  const meshes = batch.build(scene);
  plantBoxes(scene, greens);
  // A building standing in a seam is drawn as a wire frame: its own triangles leave the welded meshes, and one
  // plain copy of them (made the first time it is needed) takes their place.
  out.meshes = meshes;
  out.setWire = (c, on, wireMat) => {
    if (c.wire === on) return;
    c.wire = on; batch.hide(c.id, on);
    // Its outline, not its triangles: every triangle's edge drawn (a wireframe) read as a broken model across the street
    // (the Chrome QA), the face diagonals and all. The creases only (EdgesGeometry): a blueprint of the building.
    if (on && !c.frame) {
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(batch.positions(c.id), 3));
      const eg = new THREE.EdgesGeometry(fg, 25); fg.dispose();
      c.frame = wireMat.isLineBasicMaterial ? new THREE.LineSegments(eg, wireMat) : new THREE.Mesh(eg, wireMat); scene.add(c.frame);
    }
    if (c.frame) c.frame.visible = on;
  };
  return out;
}

/* ---------- kerbs: every block is a raised slab of pavement ---------- */

export function buildKerbs(scene) {
  // Kerb stones on the sides, paving slabs on top; UVs in world units so the slabs line up across blocks.
  const kerb = new THREE.MeshStandardMaterial({ color: '#bdb4a8', roughness: 0.85 });
  const top = surface('pavement_02', { size: 2.5, color: '#f2ebe0', flat: '#d9ccb7' });
  // Every slab in two meshes: the paving on top, the kerb stones round the sides.
  const tops = [], sides = [], I = new THREE.Matrix4();
  const slab = (x0, z0, w, d) => {
    const b = new THREE.BoxGeometry(w, KERB, d), uv = b.attributes.uv, pos = b.attributes.position;
    for (let i = 8; i < 12; i++) uv.setXY(i, x0 + w / 2 + pos.getX(i), -(z0 + d / 2 + pos.getZ(i)));
    const g = b.toNonIndexed().translate(x0 + w / 2, KERB / 2, z0 + d / 2), cut = (from, n) => { const q = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; q.setAttribute(k, new THREE.BufferAttribute(a.array.slice(from * a.itemSize, (from + n) * a.itemSize), a.itemSize)); } return { geometry: q, matrixWorld: I }; };
    tops.push(cut(12, 6)); sides.push(cut(0, 12), cut(24, 12));               // faces come in the order +x -x +y -y +z -z; the underside is never seen
  };
  for (let by = -3; by < BH + 3; by++) for (let bx = -3; bx < BW + 3; bx++) slab(bx * 15 + 3, by * 13 + 3, 12, 10);
  for (const [list, mat] of [[tops, top], [sides, kerb]]) { const m = new THREE.Mesh(weld(list).geometry, mat); m.receiveShadow = true; scene.add(m); }
}

/* ---------- past the edge: the rest of the city, which nobody can reach ---------- */

// Four bays by two storeys of a wall, as colour, light, gloss and relief, so no two windows in a row match.
const BAYS = 4, ROWS = 2;
function bayMaterial(kind) {
  const P = 128, w = BAYS * P, h = Math.round(ROWS * ST * P), rng = mulberry(kind.length * 13 + 5), mk = fill => { const c = canvas(w, h), x = c.getContext('2d'); x.fillStyle = fill; x.fillRect(0, 0, w, h); return [c, x]; };
  const glassy = kind === 'glass', wall = { plaster: '#cfae88', brick: '#e6c9ba', glass: '#8b8f8e', pale: '#c3c1b8' }[kind];
  const [C, x] = mk(wall), [E, e] = mk('#000'), [R, r] = mk('#e0e0e0'), [Z, z] = mk('#808080');
  paintWall(x, kind === 'brick' ? 'red_brick_03' : kind === 'plaster' ? 'painted_plaster_wall' : 'concrete_wall_003', w, h, wall, P, kind === 'brick' ? 2 : 4);
  const rect = (g, c, a, b, cc, d) => { g.fillStyle = c; g.fillRect(a, b, cc, d); };
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < BAYS; i++) {
    const x0 = i * P, y0 = j * h / ROWS, sh = h / ROWS, ww = glassy ? P - 10 : P * 0.5, wh = glassy ? sh * 0.74 : sh * 0.54, wx = x0 + (P - ww) / 2, wy = y0 + sh * (glassy ? 0.05 : 0.2), lit = rng() < (glassy ? 0.07 : 0.15);
    if (!glassy) {                                           // surround, sill, the shade they throw
      const trim = kind === 'brick' ? '#d8cbb6' : '#e4dac8';
      rect(x, 'rgba(40,28,20,0.3)', wx - 7, wy + wh + 14, ww + 14, 10); rect(x, trim, wx - 10, wy - 12, ww + 20, 12); rect(x, trim, wx - 12, wy + wh, ww + 24, 11);
      rect(z, '#b8b8b8', wx - 10, wy - 12, ww + 20, 12); rect(z, '#d0d0d0', wx - 12, wy + wh, ww + 24, 11);
      const st = x.createLinearGradient(0, wy + wh, 0, y0 + sh); st.addColorStop(0, 'rgba(50,38,30,0.35)'); st.addColorStop(1, 'rgba(50,38,30,0)'); rect(x, st, wx - 10, wy + wh + 11, 12, sh * 0.3); rect(x, st, wx + ww - 2, wy + wh + 11, 12, sh * 0.3);
    } else { rect(x, '#6f7472', x0, wy + wh, P, sh - wh); rect(z, '#a0a0a0', x0, wy + wh, P, sh - wh); }
    const g = x.createLinearGradient(wx, wy, wx, wy + wh); g.addColorStop(0, '#11171c'); g.addColorStop(1, '#2a333a'); rect(x, g, wx, wy, ww, wh); rect(z, '#202020', wx, wy, ww, wh); rect(r, '#1c1c1c', wx, wy, ww, wh);
    const cur = rng();
    if (lit) { const q = e.createLinearGradient(wx, wy, wx, wy + wh); q.addColorStop(0, '#ffca7c'); q.addColorStop(1, '#8a4f22'); rect(e, q, wx, wy, ww, wh); }
    if (cur < 0.55) { const k = ww * (0.12 + rng() * 0.2), cc = ['#b7a58c', '#a08f86', '#8f9a98'][Math.floor(rng() * 3)]; for (const a of [wx, wx + ww - k]) { rect(x, cc, a, wy, k, wh); rect(e, lit ? '#5a3a1c' : '#000', a, wy, k, wh); } }
    const fr = kind === 'brick' ? '#2b2f30' : glassy ? '#343c40' : '#e9e2d4'; rect(x, fr, wx + ww / 2 - 2, wy, 4, wh); rect(x, fr, wx, wy + wh * 0.46, ww, 5); rect(e, '#000', wx + ww / 2 - 2, wy, 4, wh); rect(e, '#000', wx, wy + wh * 0.46, ww, 5); rect(z, '#484848', wx + ww / 2 - 2, wy, 4, wh);
    x.strokeStyle = fr; x.lineWidth = 5; x.strokeRect(wx + 2, wy + 2, ww - 4, wh - 4); rect(x, 'rgba(0,0,0,0.5)', wx, wy, ww, 7); rect(x, 'rgba(0,0,0,0.3)', wx, wy, 6, wh);
    if (glassy) { rect(x, '#50473b', x0 - 4, y0, 8, sh); rect(z, '#f0f0f0', x0 - 4, y0, 8, sh); } else if (i === 0) { rect(x, 'rgba(60,45,35,0.4)', 0, y0 + sh - 6, w, 6); rect(x, 'rgba(255,245,225,0.25)', 0, y0 + sh - 12, w, 6); rect(z, '#b0b0b0', 0, y0 + sh - 12, w, 8); }
  }
  // relief -> normals
  const src = z.getImageData(0, 0, w, h), dst = z.createImageData(w, h), at = (i, j) => src.data[(((j + h) % h) * w + (i + w) % w) * 4];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const dx = (at(i - 1, j) - at(i + 1, j)) / 70, dy = (at(i, j + 1) - at(i, j - 1)) / 70, l = Math.hypot(dx, dy, 1), k = (j * w + i) * 4; dst.data[k] = (dx / l + 1) * 127.5; dst.data[k + 1] = (dy / l + 1) * 127.5; dst.data[k + 2] = (1 / l + 1) * 127.5; dst.data[k + 3] = 255; }
  z.putImageData(dst, 0, 0);
  // Lower levels keep a smaller copy: these walls are only ever seen from across town.
  const K = (limits.skyline || 128) / 128;
  const t = (c, srgb) => { const q = tex(shrink(c, Math.max(w, h) * K), true); if (!srgb) q.colorSpace = THREE.NoColorSpace; q.repeat.set(1 / BAYS, 1 / ROWS); return q; };
  return new THREE.MeshStandardMaterial({ map: t(C, true), emissiveMap: t(E, true), emissive: 0xffffff, emissiveIntensity: 0.5, roughnessMap: t(R), normalMap: t(Z), roughness: 1, metalness: 0, envMapIntensity: 1.3 });
}

export function buildSkyline(scene) {
  const kinds = ['plaster', 'brick', 'glass', 'pale'];
  const bufs = kinds.map(() => ({ p: [], n: [], uv: [] })), roof = { p: [], n: [], uv: [] };
  const quad = (B, a, b, c, d, n, u0, v0, u1, v1) => {
    B.p.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < 6; i++) B.n.push(...n);
    B.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
  };
  const box = (k, x0, z0, x1, z1, h, uOff) => {
    const B = bufs[k], v = h / ST, y0 = KERB;
    const wx = x1 - x0, wz = z1 - z0;
    quad(B, [x0, y0, z1], [x1, y0, z1], [x1, h, z1], [x0, h, z1], [0, 0, 1], uOff, 0, uOff + wx, v);     // south
    quad(B, [x1, y0, z0], [x0, y0, z0], [x0, h, z0], [x1, h, z0], [0, 0, -1], uOff, 0, uOff + wx, v);    // north
    quad(B, [x1, y0, z1], [x1, y0, z0], [x1, h, z0], [x1, h, z1], [1, 0, 0], uOff, 0, uOff + wz, v);     // east
    quad(B, [x0, y0, z0], [x0, y0, z1], [x0, h, z1], [x0, h, z0], [-1, 0, 0], uOff, 0, uOff + wz, v);    // west
    quad(roof, [x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0], 0, 0, wx / 2, wz / 2);
  };
  const rng = mulberry(23);
  for (let by = -3; by < BH + 3; by++) for (let bx = -3; bx < BW + 3; bx++) {
    if (bx >= 0 && by >= 0 && bx < BW && by < BH) continue;
    const ring = Math.max(bx < 0 ? -bx : bx - BW + 1, by < 0 ? -by : by - BH + 1);
    const ix = bx * 15 + 3, iy = by * 13 + 3, sx = 4 + Math.floor(rng() * 5), sz = 4 + Math.floor(rng() * 3);
    const parts = [[ix, iy, ix + sx, iy + sz], [ix + sx, iy, ix + 12, iy + sz], [ix, iy + sz, ix + sx, iy + 10], [ix + sx, iy + sz, ix + 12, iy + 10]];
    for (const [a, b, c, d] of parts) {
      const tall = (4 + ring * 6) + rng() * (8 + ring * 9), h = KERB + GF.home + Math.round(tall / ST) * ST;
      box(Math.floor(rng() * kinds.length), a + 0.15, b + 0.15, c - 0.15, d - 0.15, h, Math.floor(rng() * 6));
    }
  }
  const mk = B => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2)); return g; };
  const out = kinds.map((k, i) => {
    const m = new THREE.Mesh(mk(bufs[i]), bayMaterial(k));
    m.receiveShadow = true; m.castShadow = true; scene.add(m); return m;
  });
  const rt = roofTexture();
  const r = new THREE.Mesh(mk(roof), new THREE.MeshStandardMaterial({ map: rt, roughness: 1 })); r.receiveShadow = true; scene.add(r);
  out.push(r);
  return out;                                        // (cut away with the district's walls: src/render3d.js)
}

/* ---------- sky ---------- */

export function buildSky(scene, sunDir) {
  const c = canvas(8, 512), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#5f8fc9'); g.addColorStop(0.32, '#9dbde0'); g.addColorStop(0.47, '#f3d6b4'); g.addColorStop(0.5, '#efcfae'); g.addColorStop(1, '#d9b896');
  x.fillStyle = g; x.fillRect(0, 0, 8, 512);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.MeshBasicMaterial({ map: tex(c), side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10;
  const group = new THREE.Group(); group.add(dome);
  const blob = (inner, outer, a) => {
    const cc = canvas(128, 128), cx = cc.getContext('2d'), gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, inner); gr.addColorStop(a, inner); gr.addColorStop(1, outer); cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128); return tex(cc);
  };
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: blob('rgba(255,246,220,1)', 'rgba(255,210,150,0)', 0.12), fog: false, depthWrite: false, transparent: true }));
  sun.scale.setScalar(150); sun.position.copy(sunDir).multiplyScalar(600); group.add(sun);
  const rng = mulberry(77), puff = blob('rgba(255,250,244,0.9)', 'rgba(255,240,230,0)', 0.25);
  for (let i = 0; i < 26; i++) {
    const a = rng() * TAU, el = 0.12 + rng() * 0.32, d = 560;
    const cl = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, fog: false, depthWrite: false, transparent: true, opacity: 0.55 + rng() * 0.35 }));
    cl.position.set(Math.cos(a) * Math.cos(el) * d, Math.sin(el) * d, Math.sin(a) * Math.cos(el) * d);
    cl.scale.set(120 + rng() * 160, 40 + rng() * 40, 1); group.add(cl);
  }
  group.renderOrder = -10;
  scene.add(group);
  return group;
}

/* ---------- street furniture ---------- */

let setNo = 0;
function instanceAll(model, list, scene, shadow = true) {
  if (!model || !list.length) return [];
  const set = model.uuid + ':' + (setNo++);          // its parts, copy i of each, are one thing (street3d seeProps)
  model.updateMatrixWorld(true);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), out = [];
  model.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    const im = new THREE.InstancedMesh(o.geometry, o.material, list.length);
    list.forEach((it, i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(it.x, it.y ?? KERB, it.z), q.setFromAxisAngle(up, it.rot || 0), it.s ? new THREE.Vector3(it.s, it.s, it.s) : one).multiply(o.matrixWorld)));
    im.castShadow = shadow; im.receiveShadow = true;
    im.userData.model = set; im.userData.at = o.matrixWorld.clone(); im.userData.pane = o.material.name === 'Glass'; scene.add(im); out.push(im);
  });
  return out;
}

// One copy of a model whose named materials are its own, so they can change colour on their own.
function ownMats(src) {
  const g = src.clone(true), seen = new Map();
  g.traverse(o => { if (o.isMesh) { let m = seen.get(o.material); if (!m) { m = o.material.clone(); seen.set(o.material, m); } o.material = m; } });
  return { g, mat: name => [...seen.values()].find(m => m.name === name) };
}

export function buildStreet(scene, M) {
  const props = streetProps();                   // where each piece stands (src/world.js)
  if (M.planter) {                               // the stone box is the model's; what grows in it is ours
    M.planter.traverse(o => { if (o.isMesh && /Leaf|Flower/.test(o.material.name)) o.visible = false; });
    plantBoxes(scene, props.planter.map(o => new THREE.Matrix4().compose(new THREE.Vector3(o.x, KERB, o.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.rot), new THREE.Vector3(1, 1, 1))));
  }
  const parts = {}, note = (k, meshes) => { (parts[k] ||= []).push(...meshes.map(mesh => ({ mesh, at: mesh.userData.at }))); };
  for (const k in props) note(k, instanceAll(M[k], props[k], scene));
  for (const k in props) props[k].forEach((o, at) => {
    const { solids, hx, hy } = propSolids(k, o);                       // solid in the shape they are drawn (src/world.js)
    const th = addThing(k, o.x * T, o.z * T, hx, hy, o.rot, solids);
    th.i = at;
  });

  // traffic lights at every junction, one for each way in
  const groups = lightPoles();                   // two per junction, on opposite corners (src/world.js)
  for (const ax of ['h', 'v']) for (const o of groups[ax]) addSolid(o.x * T, o.z * T, POLE_R * T);
  const lights = {};
  if (M.traffic_light) for (const ax of ['h', 'v']) {
    const o = ownMats(M.traffic_light);
    const list = groups[ax].filter(p => p.x > 0.2 && p.z > 0.2 && p.x < W - 0.2 && p.z < H - 0.2);
    instanceAll(o.g, list, scene);
    lights[ax] = { red: o.mat('LampRed'), amber: o.mat('LampAmber'), green: o.mat('LampGreen') };
  }
  const ON = { red: '#ff4636', amber: '#ffb330', green: '#46e07a' };
  return {
    update() {
      poseThings(parts, KERB); drawJets(scene, KERB);
      for (const ax in lights) {
        const st = lightFor(ax), L = lights[ax];
        for (const k of ['red', 'amber', 'green']) {
          const m = L[k]; if (!m) continue;
          const on = st === k;
          m.emissive.set(on ? ON[k] : '#000000'); m.emissiveIntensity = on ? 2.2 : 0;
          m.color.set(on ? ON[k] : '#2a2a2a');
        }
      }
    },
  };
}

/* ---------- cars ---------- */

export function buildCars(scene, M) {
  const views = new Map(); let last = 0;
  const fallback = () => {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: '#c8423a', roughness: 0.4, metalness: 0.3, name: 'Paint' });
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 3.2), paint); b.position.y = 0.5; g.add(b);
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.45, 1.7), new THREE.MeshStandardMaterial({ color: '#2b3a46', roughness: 0.2, name: 'Glass' })); t.position.set(0, 0.98, -0.15); g.add(t);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return g;
  };
  return {
    update() {
      const now = G.wt, dt = Math.min(0.05, Math.max(0, now - last)); last = now;
      for (const c of cars) {
        let v = views.get(c);
        if (!v) {
          const src = M[c.kind] || M.car_sedan, g = new THREE.Group(), o = src ? src.clone(true) : fallback();
          g.add(o); if (src) g.add(carShade(c));
          v = { g, ...carLook(o, c.color), body: o.getObjectByName('Body'), roll: 0, rollV: 0, pitch: 0, pitchV: 0, wheels: ['WheelFL', 'WheelFR', 'WheelRL', 'WheelRR'].map(n => o.getObjectByName(n)).filter(Boolean) };
          scene.add(g); views.set(c, v);
        }
        v.g.position.set(c.x * S, 0, c.y * S);
        v.g.rotation.y = Math.atan2(c.dx, c.dy);
        for (const w of v.wheels) w.rotation.x = c.roll;
        carDamage(v, c, dt);
      }
      drawBits(scene);
    },
  };
}

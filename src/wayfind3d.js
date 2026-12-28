// Finding your way at street level (Batch C, owner 2026-12-24: "improve the city's readability"). Three cheap things:
//   corner signs   two blades crossed on a corner lamp at every junction, with the two streets' names (src/names.js
//                  STREETS) and a band of the part of town's colour. One merged mesh, one texture: one draw call.
//   banners        a cloth banner on the other corner lamps, in the part of town's colour (West Side blue, Clock
//                  Square stone, East Side plum). One instanced mesh: one draw call.
//   shop accents   café awnings in the same three colours, and a sign on the roof of every shop, office, workshop and
//                  arcade facing the road (src/city3d.js reads AWNING and ROOF_SIGN).
// Where each goes, and the colours: src/wayfind.js.
import * as THREE from 'three';
import { BW, BH } from './world.js';
import { STREETS } from './names.js';
import { ACCENT, corners, bannerPose } from './wayfind.js';
import { seeThrough, watchMerged } from './street3d.js';
export { ACCENT, AWNING, ROOF_SIGN, corners } from './wayfind.js';

const SIGN = '"Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif';

const BLADE_W = 1.0, BLADE_H = 0.17, ROW_W = 512, ROW_H = 88;
export function buildWayfinding(scene, kerb) {
  const { signs, banners } = corners();
  // The atlas: one row per (street, part of town) the blades use.
  const rows = new Map();
  for (const s of signs) for (const k of ['ns' + s.ns + ':' + s.area, 'we' + s.we + ':' + s.area]) if (!rows.has(k)) rows.set(k, rows.size);
  const cols = 2, nrows = Math.ceil(rows.size / cols), cw = ROW_W * cols, ch = Math.max(ROW_H, nrows * ROW_H);
  const c = document.createElement('canvas'); c.width = cw; c.height = THREE.MathUtils.ceilPowerOfTwo(ch);
  const x = c.getContext('2d');
  for (const [k, i] of rows) {
    const [, axis, n, area] = k.match(/^(ns|we)(\d+):(\d+)$/), name = STREETS[axis][+n];
    const ox = (i % cols) * ROW_W, oy = Math.floor(i / cols) * ROW_H;
    x.fillStyle = '#1d2a33'; x.fillRect(ox, oy, ROW_W, ROW_H);
    x.fillStyle = ACCENT[+area]; x.fillRect(ox, oy, 58, ROW_H);
    x.strokeStyle = '#e9e4d6'; x.lineWidth = 4; x.strokeRect(ox + 6, oy + 6, ROW_W - 12, ROW_H - 12);
    x.fillStyle = '#f4efe2'; x.font = `700 46px ${SIGN}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(name, ox + 58 + (ROW_W - 58) / 2, oy + ROW_H / 2 + 2, ROW_W - 90);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const pos = [], uv = [], idx = [];
  const quad = (cx, cy, cz, alongX, row, flip) => {
    const u0 = (row % cols) * ROW_W / cw, u1 = u0 + ROW_W / cw, v1 = 1 - Math.floor(row / cols) * ROW_H / c.height, v0 = v1 - ROW_H / c.height;
    const hw = BLADE_W / 2, hh = BLADE_H / 2, n = pos.length / 3;
    // Facing +z (alongX) or +x, and the back face turned the other way, its lettering the right way round.
    const pts = alongX ? [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] : [[hw, -hh], [-hw, -hh], [-hw, hh], [hw, hh]];
    const off = flip ? -0.012 : 0.012;
    for (const [a, b] of pts) pos.push(alongX ? cx + (flip ? -a : a) : cx + off, cy + b, alongX ? cz + off : cz + (flip ? -a : a));
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  // Each corner's blades are one part of the lens (src/street3d.js watchMerged): whatever of them stands between the camera
  // and Iris opens, and the pair veils with its pole near the glass. 16 vertices a corner (four quads).
  const parts = [];
  for (const s of signs) {
    const y = kerb + 1.5;
    parts.push({ from: pos.length / 3, count: 16, box: [s.x - BLADE_W / 2, y - BLADE_H / 2, s.y - BLADE_W / 2, s.x + BLADE_W / 2, y + BLADE_H * 1.5 + 0.02, s.y + BLADE_W / 2],
      post: [s.x - 0.08, kerb, s.y - 0.08, s.x + 0.08, y + BLADE_H * 1.5, s.y + 0.08] });
    // The name of the road that runs north to south, on a blade along it (facing east and west); the other across.
    quad(s.x, y, s.y, false, rows.get('ns' + s.ns + ':' + s.area), false);
    quad(s.x, y, s.y, false, rows.get('ns' + s.ns + ':' + s.area), true);
    quad(s.x, y + BLADE_H + 0.02, s.y, true, rows.get('we' + s.we + ':' + s.area), false);
    quad(s.x, y + BLADE_H + 0.02, s.y, true, rows.get('we' + s.we + ':' + s.area), true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // Unlit: a name must read in any light. (All glow and no diffuse, so it takes the lens: a basic material has no view position.)
  const blades = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#000000', emissive: '#dedad2', emissiveMap: tex }));
  blades.name = 'corner signs'; blades.receiveShadow = true;
  watchMerged(blades, parts);
  scene.add(blades);

  // Banners: white cloth with a stitched edge and a ring, tinted per instance.
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 128;
  const b = bc.getContext('2d');
  b.fillStyle = '#ffffff'; b.fillRect(0, 0, 64, 128);
  b.fillStyle = 'rgba(0,0,0,0.18)'; b.fillRect(0, 0, 64, 10); b.fillRect(0, 112, 64, 16);
  b.strokeStyle = 'rgba(255,255,255,0.9)'; b.lineWidth = 3; b.beginPath(); b.arc(32, 60, 17, 0, Math.PI * 2); b.stroke();
  b.strokeStyle = 'rgba(0,0,0,0.25)'; b.lineWidth = 2; b.strokeRect(4, 12, 56, 98);
  const bt = new THREE.CanvasTexture(bc); bt.colorSpace = THREE.SRGBColorSpace;
  const bg = new THREE.PlaneGeometry(0.24, 0.48);
  // In the lens like the lamp it hangs on (src/street3d.js: hangs, it veils near the glass as if it reached the ground).
  const flags = new THREE.InstancedMesh(bg, seeThrough(new THREE.MeshLambertMaterial({ map: bt, side: THREE.DoubleSide })), banners.length);
  flags.userData.hangs = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  banners.forEach((f, i) => {
    const pose = bannerPose(f);
    q.setFromAxisAngle(up, pose.yaw);
    m.compose(new THREE.Vector3(f.x + pose.dx, kerb + 1.38, f.y + pose.dz), q, new THREE.Vector3(1, 1, 1));
    flags.setMatrixAt(i, m);
    flags.setColorAt(i, col.set(ACCENT[f.area]));
  });
  flags.name = 'district banners';
  scene.add(flags);
  return { blades, flags, signs: signs.length, banners: banners.length };
}
export const BLOCKS = BW * BH;

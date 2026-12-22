// Control's notices on the walls of the 3D street (src/civic.js places them, src/ui/civic.js draws them). Every
// notice in one part of town is one mesh sharing one picture: three draw calls in all, no shadows, no lights, and a
// picture is sent to the card again only when what it says has changed.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/utils/BufferGeometryUtils.js';
import { G } from './state.js';
import { T } from './world.js';
import { noticeCanvas, SHEET } from './ui/civic.js';

const S = 1 / T, WIDE = 0.62, HIGH = 1.72;              // a sheet a little over half a metre wide, centred at eye height
const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let faces = null;
// Once, the first frame the City's notices are known. kerb: how far the pavement stands above the road.
export function buildNotices(scene, kerb) {
  const C = G.civic;
  if (faces || !C || !C.notices.length) return;
  faces = [];
  for (let k = 0; k < 3; k++) {
    const list = C.notices.filter(n => n.area === k);
    if (!list.length) continue;
    const geo = mergeGeometries(list.map(n => new THREE.PlaneGeometry(WIDE, WIDE * SHEET.h / SHEET.w).translate(n.x * S, kerb + HIGH, n.y * S + 0.08)));
    const pic = noticeCanvas(k, make), tex = new THREE.CanvasTexture(pic.c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; pic.changed = false;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: 0xe9e3d8 }));
    mesh.castShadow = mesh.receiveShadow = false;
    scene.add(mesh);
    faces.push({ k, tex, mesh });
  }
}
// Each frame: a picture that has changed goes to the card once.
export function poseNotices() {
  if (!faces) return;
  for (const f of faces) { const pic = noticeCanvas(f.k, make); if (pic.changed) { pic.changed = false; f.tex.needsUpdate = true; } }
}

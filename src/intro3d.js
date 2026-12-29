// The opening's own 3D (src/intro.js): its lens, and three birds over the clock tower. Called only by src/render3d.js
// while the opening plays. The birds are a few triangles made here (nothing is loaded), added to the City's scene
// for the opening and taken out again, with their geometry, the moment it ends.
import * as THREE from 'three';
import { birdAt } from './intro.js';
import { plaza } from './world.js';

const eye = new THREE.Vector3(), at = new THREE.Vector3(), gEye = new THREE.Vector3(), gAt = new THREE.Vector3(), fwd = new THREE.Vector3();

// Put the opening's shot on the camera. game (0 to 1): how far it has handed over to the game's own view, which the
// camera holds on entry (the 3D view has just aimed it at Iris as usual).
export function introLens(camera, v) {
  gEye.copy(camera.position);
  camera.getWorldDirection(fwd);
  gAt.copy(camera.position).addScaledVector(fwd, 6);
  const gFov = camera.fov;
  eye.set(v.eye[0], v.eye[1], v.eye[2]); at.set(v.at[0], v.at[1], v.at[2]);
  const k = v.scene === 'city' ? v.game : 0, e = k * k * (3 - 2 * k);
  if (e > 0) { eye.lerp(gEye, e); at.lerp(gAt, e); }
  camera.position.copy(eye);
  camera.up.set(0, 1, 0);
  camera.lookAt(at);
  const fov = v.fov + (gFov - v.fov) * e;
  if (Math.abs(camera.fov - fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
  return at;
}

let flock = null;
function makeBird(mat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.36, 6), mat);
  body.rotation.z = -Math.PI / 2; g.add(body);
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0.07, 0, 0, -0.07, 0, 0, -0.13, 0, 0.4], 3));
  wingGeo.computeVertexNormals();
  const L = new THREE.Mesh(wingGeo, mat), R = new THREE.Mesh(wingGeo, mat);
  R.scale.z = -1;
  g.add(L, R);
  g.userData = { L, R, geos: [body.geometry, wingGeo] };
  return g;
}
// Each frame of a city shot: where the three are, and how their wings stand. on: 0 none yet, 1 or 2 (in the air).
export function introBirds(scene, v) {
  if (!v.birds) { if (flock) flock.visible = false; return; }
  if (!flock) {
    const mat = new THREE.MeshBasicMaterial({ color: 0x1f1c1a, side: THREE.DoubleSide, fog: true });
    flock = new THREE.Group(); flock.userData.mat = mat;
    for (let i = 0; i < 3; i++) { const b = makeBird(mat); b.scale.setScalar(1.7); flock.add(b); }
    scene.add(flock);
  }
  flock.visible = true;
  flock.children.forEach((b, i) => {
    const p = birdAt(i, v.t, plaza.tower);
    b.position.set(p.x, p.y, p.z);
    b.rotation.y = -p.yaw;
    const a = 0.75 * p.flap;
    b.userData.L.rotation.x = -a; b.userData.R.rotation.x = a;
    // Out past the far side of the square, the two that fly on are gone.
    b.visible = !(i !== 1 && v.t > 29);
  });
}
// The opening is over: the birds leave the scene, and their geometry and material are freed.
export function introGone(scene) {
  if (!flock) return;
  scene.remove(flock);
  flock.children.forEach(b => b.userData.geos.forEach(g => g.dispose()));
  flock.userData.mat.dispose();
  flock = null;
}
// The Hall's close shot: a sleeper's hand lying still on the blanket, a forearm out from under it. Built from a few
// rounded shapes in the sleepers' own soft style, in their skin; shown for the shot only.
let hand = null;
export function introHand(scene, skin, x, y, z, on) {
  if (!hand) {
    hand = new THREE.Group();
    const geos = [], add = (geo, px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, skin); m.position.set(px, py, pz); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); hand.add(m); geos.push(geo); return m;
    };
    add(new THREE.CapsuleGeometry(0.027, 0.3, 4, 10), 0, 0.022, -0.17, Math.PI / 2 + 0.12, 0, 0, 1, 1, 0.82);          // the forearm
    add(new THREE.SphereGeometry(0.04, 12, 8), 0, 0, 0, 0, 0, 0, 1.05, 0.42, 1.2);                               // the back of the hand
    for (let i = 0; i < 4; i++) {                                                                                 // fingers, a little curled
      const fx = (i - 1.5) * 0.017;
      add(new THREE.CapsuleGeometry(0.0085, 0.042 - Math.abs(i - 1.3) * 0.006, 3, 6), fx, -0.008, 0.062, Math.PI / 2 + 0.35, 0, -fx * 1.5);
    }
    add(new THREE.CapsuleGeometry(0.009, 0.03, 3, 6), -0.042, -0.004, 0.02, Math.PI / 2, 0, 0.9);               // the thumb
    hand.userData.geos = geos;
    hand.rotation.y = 0.42; hand.scale.setScalar(0.86);
    scene.add(hand);
  }
  hand.visible = !!on;
  hand.position.set(x, y, z);
}
export function introHandGone(scene) {
  if (!hand) return;
  scene.remove(hand);
  hand.userData.geos.forEach(g => g.dispose());
  hand = null;
}
export const introBirdCount = () => (flock ? flock.children.length : 0);

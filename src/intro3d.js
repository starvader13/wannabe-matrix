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
// The Hall's glimpse. The sleepers are the game's own people (src/people3d.js Body, already loaded for the street),
// dressed as the Hall dresses them and laid on their backs on the cots: the idle clip held still (arms at the sides,
// hands loose) and the whole body tipped flat, face up. No new pose or asset.
const _h = new THREE.Vector3(), _d = new THREE.Vector3();
export function layAsleep(body, x, z, top, seed = 0) {
  const g = body.g;
  body.stack.add('idle', 0.4 + seed * 0.37, false, 1); body.stack.apply(false);
  g.rotation.set(-Math.PI / 2, 0, 0); g.position.set(0, 0, 0); g.updateMatrixWorld(true);
  body.bones.Hips.getWorldPosition(_h); body.head.getWorldPosition(_d);
  g.rotation.y = Math.PI - Math.atan2(_d.x - _h.x, _d.z - _h.z);         // the head to the cot's head end (-z)
  g.rotation.z = (seed % 3 - 1) * 0.04;                                   // nobody lies quite square
  g.updateMatrixWorld(true);
  body.bones.Hips.getWorldPosition(_h); body.head.getWorldPosition(_d);
  g.position.set(x - (_h.x + _d.x) / 2, top - _h.y + 0.07, z - (_h.z + _d.z) / 2 - 0.05);
  g.updateMatrixWorld(true);
  // Standing, the arms hang a little forward; lying, that lifts the hands off the mattress. Swing each upper arm back
  // down to the body's side until its hand rests on the cot.
  for (let i = 0; i < 2; i++) {
    const arm = body.arm[i], hand = body.hand[i];
    if (!arm || !hand) continue;
    arm.getWorldPosition(_s); hand.getWorldPosition(_d);
    _a.subVectors(_d, _s); _b.copy(_a); _b.y = top + 0.035 - _s.y;
    _q.setFromUnitVectors(_a.normalize(), _b.normalize());
    arm.parent.getWorldQuaternion(_p); arm.getWorldQuaternion(_w);
    arm.quaternion.copy(_p.invert().multiply(_q.multiply(_w)));
    arm.updateMatrixWorld(true);
  }
}
const _s = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _q = new THREE.Quaternion(), _p = new THREE.Quaternion(), _w = new THREE.Quaternion();
// The hand nearer the lens's side of the cot (+x): where it lies, for the close shot to find.
export function sleeperHand(body, out) {
  const [l, r] = body.hand;
  l.getWorldPosition(_h); r.getWorldPosition(_d);
  return out.copy(_h.x > _d.x ? _h : _d);
}
// The fingers let go a little: half open, as a sleeping hand lies.
export function easeFingers(body, k = 0.35) {
  for (const j of body.stack.joints) if (j.finger && j.rest) j.b.quaternion.slerp(j.rest, k);
}
let lamp = null;
export function introLamp(scene, x, z, at, on) {
  if (!lamp) {
    lamp = new THREE.SpotLight(0xc4dbe8, 0, 9, 0.36, 0.85, 1.6);
    lamp.castShadow = false;
    scene.add(lamp, lamp.target);
  }
  lamp.visible = !!on;
  lamp.position.set(x, 4.3, z);
  lamp.target.position.copy(at);
  lamp.target.updateMatrixWorld();
  return lamp;
}
export function introLampGone(scene) {
  if (!lamp) return;
  scene.remove(lamp, lamp.target);
  lamp.dispose?.();
  lamp = null;
}
export const introBirdCount = () => (flock ? flock.children.length : 0);

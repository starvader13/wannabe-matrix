// Real people: Mixamo characters (assets/people/*.glb) driven by one shared set of motion-captured clips.
// If the files are not there the renderer keeps its own jointed figures, so nothing here is required.
import * as THREE from '../vendor/three/three.module.js';
import { capture, skeleton, PoseStack } from './anim/clips.js';
import { buildSprint, buildJog } from './anim/sprint.js';
import { character, Motion } from './anim/motion.js';
import { animate } from './anim/layers.js';
import { Foot, feet } from './anim/ik.js';
import { reach, arms } from './anim/contact.js';
import { prepareMaterial } from './people_material.js';
export { applyProportions, dressBody } from './people_material.js';

export const MODELS = ['wren', 'oda', 'sol', 'guard', 'res1', 'res2', 'res3', 'res4'];
const HEIGHT = 1.12;                                 // a grown-up, in tiles: the size the old figures were
const P = { src: {}, clips: [], ready: false, res: [] };
export const peopleReady = () => P.ready;
// Every character as loaded, for anything that has to visit their textures.
export const peopleRoots = () => Object.values(P.src).map(s => s.root);
export const hasModel = name => P.ready && !!P.src[name];
// Townspeople share whatever resident models arrived; this picks one for a name.
export const residentModel = h => P.res.length ? P.res[h % P.res.length] : null;

export async function loadPeople(loader) {
  P.ready = false; P.src = {}; P.res = [];
  // The clips and every figure asked for together: one wait on the connection, not two in a row.
  const clipsP = loader.loadAsync('assets/people/anims.glb').catch(() => null);
  const gotP = Promise.all(MODELS.map(n => loader.loadAsync(`assets/people/${n}.glb`)
    .then(g => prepare(g, n)).catch(() => null)));
  const anims = await clipsP;
  if (!anims || !anims.animations.length) { await gotP; return false; }
  const got = await gotP;
  if (!got[MODELS.indexOf('wren')]) return false;
  MODELS.forEach((n, i) => { if (got[i]) P.src[n] = got[i]; });
  P.res = MODELS.filter(n => n.startsWith('res') && P.src[n]);
  // The exporter writes the first pose one frame in. Left there, every loop would hang for a frame on each stride
  // and every blow would land a frame late, so each clip is pulled back to start at nought.
  for (const c of anims.animations) {
    const t0 = Math.min(...c.tracks.map(t => t.times[0]));
    if (t0 > 0) { for (const t of c.tracks) t.times = t.times.map(x => x - t0); c.resetDuration(); }
  }
  P.clips = capture(anims.animations);
  P.reference = skeleton(P.src.wren.root);
  P.clips.jog = buildJog(P.clips.run);
  P.clips.drive = buildSprint(P.clips,P.reference);
  P.ready = true;
  return true;
}

// Stand the character on the ground at a common height, and note where its hips rest.
// Sole height correction in tiles measured with the idle clip.
const SOLE = { oda: .008, sol: .016, guard: .008, res1: .007, res2: .007, res3: .011, res4: -.006 };
async function prepare(gltf, name) {
  const scene = gltf.scene;
  const parts = [];
  scene.traverse(o => { if (o.isSkinnedMesh) parts.push(o); });
  if (!parts.length) return null;
  const mesh = parts[0];
  const first = scene.userData.farMesh;
  const extra = first ? await Promise.all(gltf.parser.json.meshes.slice(first).map((_, i) =>
    gltf.parser.getDependency('mesh', first + i))) : [];
  const far = [];
  if (extra.length) extra[0].traverse(o => { if (o.isMesh) far.push(o.geometry); });
  parts.forEach((o, i) => prepareMaterial(o, far[i]));
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene), h = box.max.y - box.min.y || 1;
  // Optional pieces never affect the height or the floor.
  for (let i = 1; i < extra.length; i++) {
    const o = new THREE.SkinnedMesh(extra[i].geometry, mesh.material);
    o.userData.extra = extra[i].name; o.visible = false;
    o.bind(mesh.skeleton, mesh.bindMatrix);
    mesh.parent.add(o); parts.push(o);
  }
  for (const o of parts) {
    // Bound the entire motion, including the dive, in the mesh's local coordinates.
    const centre = o.worldToLocal(new THREE.Vector3(0, h * .5, 0));
    o.boundingSphere = new THREE.Sphere(centre, h * 1.15 / o.matrixWorld.getMaxScaleOnAxis());
  }
  const k = HEIGHT / h;
  const inner = new THREE.Group(); inner.add(scene);
  scene.scale.multiplyScalar(k); scene.position.y += (SOLE[name] || 0) - box.min.y * k;
  let hips = null;
  scene.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
    }
    if (!hips && o.isBone && /hips$/i.test(o.name)) hips = o;
  });
  // The hips' height above the floor, along whichever local axis is up in this file.
  const hp = hips ? hips.position : null;
  return { root: inner, hipsName: hips && hips.name, prefix: hips ? hips.name.replace(/hips$/i, '') : 'mixamorig', hipsY: hp ? Math.max(Math.abs(hp.x), Math.abs(hp.y), Math.abs(hp.z)) : 1 };
}

// Copy a skinned character so every copy has its own skeleton.
function cloneSkinned(src) {
  const map = new Map(), clone = src.clone(true);
  const walk = (a, b) => { map.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); };
  walk(src, clone);
  clone.traverse(n => {
    if (!n.isSkinnedMesh) return;
    let orig = null; for (const [a, b] of map) if (b === n) { orig = a; break; }
    n.skeleton = orig.skeleton.clone(); n.bindMatrix.copy(orig.bindMatrix);
    n.skeleton.bones = orig.skeleton.bones.map(b => map.get(b));
    n.bind(n.skeleton, n.bindMatrix);
  });
  return clone;
}

// A private copy of the clips with Iris's sprint built from other settings (the motion lab's draft).
export function tunedClips(tune) {
  const drive = buildSprint(P.clips,P.reference,tune);
  return drive ? { ...P.clips, drive } : P.clips;
}

// A plain pistol in the right hand, shown only while someone carries or fires one.
// The bones carry the file's scale, so the pistol undoes it and is sized in tiles.
const GUN_MAT = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: .45, metalness: .6 });
const GUN_GEO = [
  new THREE.BoxGeometry(.034, .17, .05).translate(0, .085, .012),     // slide and barrel, out along the fingers
  new THREE.BoxGeometry(.03, .06, .085).translate(0, .025, -.03),     // grip, in the palm
];
function pistol(hand, root) {
  const gun = new THREE.Group();
  gun.name = 'Gun'; gun.visible = false;
  if (!hand) return gun;
  for (const geo of GUN_GEO) {
    const m = new THREE.Mesh(geo, GUN_MAT);
    m.castShadow = true; m.userData.gun = true; gun.add(m);
  }
  root.updateMatrixWorld(true);
  const k = new THREE.Vector3(); hand.getWorldScale(k);
  gun.scale.setScalar(1 / (k.x || 1));
  hand.add(gun);
  return gun;
}

// What a townsperson has in hand (src/street.js propOf): a phone, a cup, a form or a box. One small mesh in the right
// palm, its shape and colour swapped from a shared few, hidden unless something is held: nobody empty-handed costs a draw.
const PROP_MAT = {
  phone: new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: .25, metalness: .4, emissive: 0x6f9cc8, emissiveIntensity: .55 }),
  cup: new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: .55 }),
  form: new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: .9 }),
  box: new THREE.MeshStandardMaterial({ color: 0xa87a4a, roughness: .85 }),
};
const PROP_GEO = {
  phone: new THREE.BoxGeometry(.14, .014, .075).translate(0, .016, .075),
  cup: new THREE.CylinderGeometry(.032, .026, .075, 10).translate(0, .02, .07),
  form: new THREE.BoxGeometry(.13, .004, .17).translate(0, .012, .08),
  box: new THREE.BoxGeometry(.15, .11, .13).translate(0, .06, .07),
};
function holdable(hand, root) {
  const m = new THREE.Mesh(PROP_GEO.cup, PROP_MAT.cup);
  m.name = 'Prop'; m.visible = false; m.userData.gun = true; m.castShadow = false;
  if (!hand) return m;
  root.updateMatrixWorld(true);
  const k = new THREE.Vector3(); hand.getWorldScale(k);
  m.scale.setScalar(1 / (k.x || 1));
  hand.add(m);
  return m;
}
export function holdProp(m, kind) {
  if (!m) return;
  m.visible = !!kind;
  if (kind && m.userData.kind !== kind) { m.userData.kind = kind; m.geometry = PROP_GEO[kind]; m.material = PROP_MAT[kind]; }
}

export class Body {
  lower = 0; riseTime = 2; fallTime = 0; hitTime = 1;
  aim = 0; raise = 0; busy = 0; film = 0; charge = 0;
  goal = new THREE.Vector3(); point = new THREE.Vector3();
  attack = {}; fixed = false; far = false; owed = 0; turn = Body.made++;
  static skip = 1; static tick = 0; static made = 0;
  constructor(name, identity = name, kind = name, tune = null) {
    const s = P.src[name];
    this.name = name;
    this.g = new THREE.Group();
    this.model = cloneSkinned(s.root);
    this.g.add(this.model);
    this.clips = tune ? tunedClips(tune) : P.clips;
    this.motion = new Motion(character(identity, kind));
    if (tune) this.motion.sprintStride = tune.stride;
    const bones = this.bones = skeleton(this.model);
    this.stack = new PoseStack(this.clips, P.reference, bones);
    this.spine = [bones.Spine, bones.Spine1, bones.Spine2];
    this.head = bones.Head; this.neck = bones.Neck;
    this.arm = [bones.LeftArm, bones.RightArm];
    this.forearm = [bones.LeftForeArm, bones.RightForeArm];
    this.hand = [bones.LeftHand, bones.RightHand];
    this.fingers = this.stack.joints.filter(j => j.finger && j.key.startsWith('Right'));
    this.feet = [new Foot(bones,'Left',1), new Foot(bones,'Right',-1)];
    this.meshes = []; this.mats = {};
    this.headRest = this.head?.scale.clone();
    this.soles = [bones.LeftFoot, bones.LeftToeBase, bones.RightFoot, bones.RightToeBase];
    this.gun = pistol(this.hand[1], this.g);
    this.prop = holdable(this.hand[1], this.g);
    this.model.traverse(o => {
      if (!o.isMesh || o.userData.gun) return;
      // All the batches in these files use the same skin and joint order.
      if (o.isSkinnedMesh && o.geometry.attributes._zone) {
        this.skin ||= o.skeleton; o.skeleton = this.skin;
      }
      const k = o.material.name || o.uuid;
      this.mats[k] = o.baseMaterial = o.material;
      o.near = o.geometry; o.userData.k = k; this.meshes.push(o);
    });
  }
  has(k) { return !!this.clips[k]; }
  get phase() { return this.motion.phase; }

  // Place g before updating. Travel and facing are yaw angles, speed is in tiles/s.
  // The game supplies the attack clock and a world-space contact point.
  update(dt, s) {
    if (dt <= 0 && this.motion.yaw != null) return;
    this.far = !!s.far && !s.blow && !s.down && !s.newHit;
    // Far-off bodies may move on every second or third frame only (Body.skip, set by the quality level). Each waits
    // its own turn so the work is spread out, and the time it sat out is paid back in one step: nobody runs slow.
    // skipMin: a body that may always skip when far, whatever the level (the passers-by, render3d.js).
    const skip = Math.max(Body.skip, this.skipMin || 1);
    if (this.far && skip > 1 && !s.reset) { this.owed += dt; if ((Body.tick + this.turn) % skip) return; }
    if (this.owed) { dt = Math.max(dt, this.owed); this.owed = 0; }
    this.motion.advance(dt, s, this.g.scale.y);
    this.g.rotation.y = this.motion.yaw;
    const strength = animate(this,dt,s);
    reach(this,s);
    if (!this.far && s.ik !== false) {
      feet(this,s,dt,strength);
      arms(this,s);
    } else {
      this.feet[0].release(); this.feet[1].release(); this.lower = 0;
    }
  }
  // Materials belong to the look and are shared; only the skeleton is this body's own.
  dispose() { for (const m of this.meshes) m.skeleton?.dispose(); }
}

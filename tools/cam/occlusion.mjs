// How often something on the street hides Iris in a fight (Batch I, stream iCam item 1). Runs the real main loop
// (tools/anim/scene.mjs), so use it in its own Node process from the game directory.
//   node tools/cam/occlusion.mjs [runs] [seed ...]      e.g.  node tools/cam/occlusion.mjs 24 1 2 3
//   JSON=1 ...                                          one JSON line at the end, for comparing trees
// Each run stands Iris near a piece of street furniture (a corner lamp with its street-name blades, a lamp post, a
// tree, a sign, a meter or a bench, a café front with its awning), puts a Watcher on her, and fights for six seconds:
// she dodges every blow she can see coming (late, so bullet time starts) and punches back between. Half the runs
// point the camera so the thing stands between the lens and her; half point it anywhere.
// Every frame of the fight shot (the camera framing a foe), two rays from the lens: to her chest and to her head.
// A ray is blocked by the first thing it meets that is still mostly there where it meets it: the shader's own sum
// (street3d lensKeep: the hole along the sight line, the near veil, the glass fade), the wall cut (clipping planes),
// a café awning's veil. Kept above KEEP counts. Leaves count only as leaves (a card's quad is not the leaf drawn).
// Prints: share of fight frames where her chest or head is hidden, of bullet-time frames, of dodge frames, and
// what hid her.
import * as THREE from '../../vendor/three/three.module.js';
const { G, step, keys, pressed, _debug } = await import('../anim/scene.mjs');
const { lens, lensKeep, _lensDebug } = await import('../../src/street3d.js');
const { things } = await import('../../src/things.js');
const { trees, buildings, walkPx, T, tileAt, BUILD } = await import('../../src/world.js');
const { corners } = await import('../../src/wayfind.js');
const { lampPosts } = await import('../../src/world.js');
const ag = await import('../../src/agents.js');
const { threatened } = await import('../../src/player.js');
const { awningFade } = await import('../../src/city3d.js');

export const KEEP = 0.6;
export { G, step, _debug };
const S = 1 / T;
const ray = new THREE.Raycaster(), from = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Vector3();

let begun = false;
export function begin() {
  if (begun) return; begun = true;
  step(); pressed.add('Enter'); step(); pressed.add('ArrowDown'); step(); pressed.add('Enter'); for (let i = 0; i < 60; i++) step();
  G.rank = 3; G.stage = 4;
}
const open = (x, y) => walkPx(x, y) && tileAt(Math.floor(x / T), Math.floor(y / T)) < BUILD;

// What a mesh is, for the table.
function nameOf(o, m) {
  if (o.name) return o.name;
  if (m.alphaTest) return 'leaves';
  if (m.userData.awning) return 'awning';
  if (m.userData.crown) return 'leaves';
  if (m.clippingPlanes?.length === 4) return 'building';
  const model = o.userData.model ? ' (model ' + o.userData.model.slice(0, 4) + ' ' + (o.geometry.name || o.geometry.type) + ')' : '';
  if (m.name) return m.name + model;
  return (o.isInstancedMesh ? 'prop' : 'mesh ' + (o.parent?.name || o.geometry.type) + ' ' + m.type) + model;
}
// What is left of this mesh at P (world), 1 whole to 0 gone, as the shaders draw it.
export function keptAt(o, m, P, id, camera) {
  if (m.clippingPlanes?.length === 4 && m.clipIntersection && m.clippingPlanes.every(pl => pl.distanceToPoint(P) < 0)) return 0;
  q.copy(P).applyMatrix4(camera.matrixWorldInverse); const z = -q.z;
  let k = 1;
  if (m.userData.lens && lens.uLens.value > 0.5) {
    const ud = o.userData.see, g = o.geometry.attributes;
    const see = o.isInstancedMesh ? g.aSee?.array[id] ?? 0 : g.aSee && id != null ? g.aSee.array[id] : m.userData.see?.value ?? 0;
    const near = o.isInstancedMesh ? g.aNear?.array[id] ?? 0 : g.aNear && id != null ? g.aNear.array[id] : 0;
    k = Math.min(k, lensKeep({ x: q.x, y: q.y, z }, lens.uWren.value, see, lens.uFoeOn.value > 0.5 ? lens.uFoe.value : null, near));
    void ud;
  }
  if (m.userData.awning) { const d = camera.position.clone().sub(P); k = Math.min(k, 1 - awningFade(d.y, d.length())); }
  return k;
}
// The first thing hiding the point `target` from the lens, or null.
export function hider(target, skip) {
  const camera = _debug.camera; from.copy(camera.position);
  dir.copy(target).sub(from); const d = dir.length(); dir.normalize();
  ray.set(from, dir); ray.near = 0.05; ray.far = Math.max(0.1, d - 0.3); ray.camera = camera;
  const hits = ray.intersectObjects(skip.list, false);
  for (const h of hits) {
    const o = h.object;
    const m = Array.isArray(o.material) ? o.material[h.face?.materialIndex ?? 0] || o.material[0] : o.material;
    if (!m || m.visible === false || m.colorWrite === false || (m.transparent && m.opacity < 0.5) || m.isShadowMaterial || m.blending === THREE.AdditiveBlending || (m.isShaderMaterial && m.transparent)) continue;
    // a vertex-lensed mesh (aSee per vertex): the face's first vertex says which copy
    const id = o.isInstancedMesh ? h.instanceId : o.geometry.attributes.aSee ? h.face?.a : null;
    const k = keptAt(o, m, h.point, id, camera);
    if (k > KEEP) {
      if (process.env.WHY) { const g = o.geometry.attributes; const see = o.isInstancedMesh ? g.aSee?.array[id] : g.aSee && id != null ? g.aSee.array[id] : m.userData.see?.value; const p = G.player; const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox); console.log('WHY', nameOf(o, m), 'size', bb.max.clone().sub(bb.min).toArray().map(v => v.toFixed(2)).join('x'), 'geo', o.geometry.attributes.position.count, 'mat', m.type, m.color?.getHexString(), 'lensed', !!m.userData.lens, 'see', see?.toFixed?.(2), 'air', !!(p.dodge || p.vault || p.landing?.big), 'slow', !!G.slow, 'dist', h.distance.toFixed(2), 'of', d.toFixed(2), 'k', k.toFixed(2), o.isInstancedMesh && o.userData.see ? 'blocks ' + _lensDebug.blocks(o.userData.see.box, id * 6) + ' dwell ' + o.userData.see.dwell[id].toFixed(2) + ' on ' + _lensDebug.sight.on + ' air ' + _lensDebug.sight.air : ''); }
      return { name: nameOf(o, m), k, leaf: !!(m.alphaTest || m.userData.crown) };
    }
  }
  return null;
}
let city = null;
function scene() {
  if (city) return city;
  let r = _debug.actors.get(G.player).g; while (r.parent) r = r.parent; return city = r;
}
// What can be in the way: every visible mesh but everyone's body and marks (refreshed now and then: people come and go).
function skipper() {
  const s = new Set();
  for (const A of _debug.actors.values()) { s.add(A.g); if (A.mark) s.add(A.mark); }
  const list = [];
  scene().traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    for (let p = o; p; p = p.parent) if (s.has(p) || !p.visible) return;
    list.push(o);
  });
  return { list };
}

const SETUP = ['sign', 'lamp', 'tree', 'thing', 'cafe'];
function target(kind, rnd) {
  if (kind === 'sign') { const s = corners().signs; const c = s[Math.floor(rnd() * s.length)]; return { x: c.x * T, y: c.y * T }; }
  if (kind === 'lamp') { const l = lampPosts(); const c = l[Math.floor(rnd() * l.length)]; return { x: c.x * T, y: c.y * T }; }
  if (kind === 'tree') { const c = trees[Math.floor(rnd() * trees.length)]; return { x: c.x, y: c.y }; }
  if (kind === 'thing') { const all = things.filter(t => /sign|meter|bench|bus|hydrant|bin/.test(t.kind)); const c = all[Math.floor(rnd() * all.length)]; return { x: c.x, y: c.y }; }
  const cafes = buildings.filter(b => b.type === 'cafe'); const b = cafes[Math.floor(rnd() * cafes.length)];
  return { x: b.x + b.pw * (0.3 + rnd() * 0.4), y: b.y + b.ph + 0.6 * T };
}
// One fight. Returns counts of frames.
export function fight(kind, rnd, aimed) {
  begin(); keys.clear(); pressed.clear();
  const t = target(kind, rnd);
  let x, y, n = 0; do { const a = rnd() * 6.283, d = (1.2 + rnd() * 1.6) * T; x = t.x + Math.cos(a) * d; y = t.y + Math.sin(a) * d; } while (!open(x, y) && ++n < 40);
  if (n >= 40) return null;
  const p = G.player;
  for (const e of G.ents) if (e !== p && (e.kind === 'usher' || e.kind === 'registrar')) { e.away = true; e.alive = false; }
  Object.assign(p, { x, y, vx: 0, vy: 0, kx: 0, ky: 0, dodge: null, vault: null, vaultQ: null, wallRun: null, landing: null, reaction: null, roof: false, dropT: 0, dodgeCd: 0, climbT: 0, ko: 0, perfectT: 0, focusOn: false });
  // camera behind her, looking past the thing at her (aimed), or anywhere
  const yaw = aimed ? Math.atan2(y - t.y, x - t.x) + (rnd() - 0.5) * 0.9 : rnd() * 6.283;
  _debug.cam.yaw = yaw; _debug.cam.pitch = 0.12 + rnd() * 0.35;
  for (let i = 0; i < 20; i++) step();
  // a Watcher a few steps off, to one side of the line from the camera
  const fa = yaw + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 1.4);
  let gx = x + Math.cos(fa) * 60, gy = y + Math.sin(fa) * 60; if (!open(gx, gy)) { gx = x + Math.cos(fa + Math.PI) * 60; gy = y + Math.sin(fa + Math.PI) * 60; }
  const u = ag.spawnGuard(p, { quiet: true, relentless: true }); u.x = gx; u.y = gy; u.spawnT = 0; u.gun = false; u.hp = u.maxHp = 9999;
  const r = { fight: 0, hid: 0, bt: 0, btHid: 0, dodge: 0, dodgeHid: 0, by: {}, leaves: 0 };
  let skip = skipper(); const chest = new THREE.Vector3(), head = new THREE.Vector3();
  const moveKey = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  for (let f = 0; f < 360; f++) {
    p.hp = p.maxHp; p.stamina = 100;
    keys.clear();
    if (threatened(p)) { keys.add(moveKey[Math.floor(rnd() * 4)]); pressed.add('Space'); }
    else if (f % 37 === 0 && Math.hypot(u.x - p.x, u.y - p.y) < 60) pressed.add('KeyJ');
    step();
    if (f % 60 === 0) skip = skipper();
    const cam = _debug.cam;
    if (!cam.foe || cam.cf < 0.5 || !p.alive) continue;
    const by = cam.bodyY ?? _debug.focus.y;
    chest.set(p.x * S, by + 0.72, p.y * S); head.set(p.x * S, by + 1.02, p.y * S);
    const a = hider(chest, skip), b = hider(head, skip);
    const solid = (a && !a.leaf) || (b && !b.leaf) ? (a && !a.leaf ? a : b) : null;
    const leafy = !solid && (a || b);
    const bt = G.slow && p.perfectT > 0, dg = !!p.dodge;
    r.fight++; if (bt) r.bt++; if (dg) r.dodge++;
    if (leafy) r.leaves++;
    if (solid) {
      r.hid++; if (bt) r.btHid++; if (dg) r.dodgeHid++;
      r.by[solid.name] = (r.by[solid.name] || 0) + 1;
    }
  }
  u.alive = false; u.away = true; keys.clear();
  for (let i = 0; i < 30; i++) step();
  return r;
}
export const dice = seed => () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);

if (process.argv[1]?.endsWith('occlusion.mjs')) {
  const runs = +process.argv[2] || 20, seeds = process.argv.slice(3).map(Number); if (!seeds.length) seeds.push(1, 2, 3);
  const tot = { fight: 0, hid: 0, bt: 0, btHid: 0, dodge: 0, dodgeHid: 0, leaves: 0, by: {} }, perKind = {};
  for (const seed of seeds) {
    const rnd = dice(seed);
    for (let i = 0; i < runs; i++) {
      const kind = SETUP[i % SETUP.length], r = fight(kind, rnd, i % 2 === 0); if (!r) continue;
      const k = perKind[kind] ||= { fight: 0, hid: 0 }; k.fight += r.fight; k.hid += r.hid;
      for (const key of ['fight', 'hid', 'bt', 'btHid', 'dodge', 'dodgeHid', 'leaves']) tot[key] += r[key];
      for (const nm in r.by) tot.by[nm] = (tot.by[nm] || 0) + r.by[nm];
    }
  }
  const pc = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '-';
  console.log(`seeds ${seeds.join(',')}, ${runs} fights each`);
  console.log(`fight frames ${tot.fight}: Iris hidden ${pc(tot.hid, tot.fight)}  (bullet time ${tot.bt}: ${pc(tot.btHid, tot.bt)}; dodges ${tot.dodge}: ${pc(tot.dodgeHid, tot.dodge)}; behind leaves only ${pc(tot.leaves, tot.fight)})`);
  for (const k in perKind) console.log(`  near ${k}: ${pc(perKind[k].hid, perKind[k].fight)} of ${perKind[k].fight}`);
  for (const [nm, c] of Object.entries(tot.by).sort((a, b) => b[1] - a[1])) console.log(`  hidden by ${nm}: ${c} frames`);
  if (process.env.JSON) console.log(JSON.stringify(tot));
  process.exit(0);
}

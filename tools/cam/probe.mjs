// What the camera thins out or cuts away, worked out on the CPU from the same numbers the shaders get.
// Runs the real main loop (tools/anim/scene.mjs), so use it in its own Node process from the game directory.
//   node tools/cam/probe.mjs [runs]     every jump type: what blinked and why, how often the wall cut flipped,
//                                       and how fast the camera's follow point moved
import * as THREE3 from '../../vendor/three/three.module.js';
export const { G, step, keys, pressed, _debug } = await import('../anim/scene.mjs');
export const { lens, lensKeep, seeStep, HOLE, SEE } = await import('../../src/street3d.js');
const THREE = THREE3, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

let root, list;
// Every prop the lens or the wall cut can touch, with a few points spread through its box.
function collect() {
  root = _debug.actors.get(G.player).g; while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
  list = [];
  const m4 = new THREE.Matrix4();
  root.traverse(o => {
    if (!o.isMesh) return;
    const m = [].concat(o.material)[0], lensed = !!m.userData.lens, cut = m.clippingPlanes?.length === 4;
    if (!lensed && !cut) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox, pts = [];
    for (const u of [.1, .5, .9]) for (const v of [.1, .5, .9]) for (const w of [.1, .5, .9]) pts.push(new THREE.Vector3(bb.min.x + (bb.max.x - bb.min.x) * u, bb.min.y + (bb.max.y - bb.min.y) * v, bb.min.z + (bb.max.z - bb.min.z) * w));
    const leaf = !!m.alphaTest, name = m.name || (leaf ? 'leaves' : cut ? 'building' : o.isInstancedMesh ? 'trunk or post' : 'mesh');
    for (let i = 0, n = o.isInstancedMesh ? o.count : 1; i < n; i++)
      list.push({ o, i, m, pts, lensed, cut, leaf, name, id: `${name}#${o.id}.${i}`, w: pts.map(() => new THREE.Vector3()), stamp: -1 });
  });
}
const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Vector3();
// How far this copy's hole is open: the number the shader reads (aSee for each instance, uSee for a car).
const seeOf = e => e.o.isInstancedMesh ? e.o.geometry.attributes.aSee?.array[e.i] ?? 0 : e.m.userData.see?.value ?? 0;
// One point: how much of it is left (1 whole, 0 gone) and what took it.
export function kept(e, P, camera) {
  q.copy(P).applyMatrix4(camera.matrixWorldInverse); const z = -q.z;
  if (z < camera.near) return null;
  v.copy(P).project(camera); if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return null;      // off screen: nobody sees it change
  let k = 1, why = '';
  if (e.cut && e.m.clippingPlanes.every(pl => pl.distanceToPoint(P) < 0)) return { k: 0, why: 'wall cut' };
  if (e.lensed && lens.uLens.value > .5) {
    const see = seeOf(e);
    const all = lensKeep(q.set(q.x, q.y, z), lens.uWren.value, see), near = lensKeep(q, lens.uWren.value, 0);
    if (all < k) k = all, why = near <= all ? 'near the glass' : 'lens hole';
    q.z = -z;
  }
  if (e.leaf) { const d = sm(.35, 1, q.length()); if (d < k) k = d, why = 'leaves near the glass'; }
  return { k, why };
}
// Everything within reach of the camera: id -> { k (mean of what is left on screen), why, name, see (its hole, 0..1) }.
export function look(reach = 16) {
  if (!list) collect();
  const camera = _debug.camera, out = new Map();
  for (const e of list) {
    if (e.o.isInstancedMesh) { e.o.getMatrixAt(e.i, m4); m4.premultiply(e.o.matrixWorld); } else m4.copy(e.o.matrixWorld);
    v.setFromMatrixPosition(m4); if (v.distanceToSquared(camera.position) > reach * reach) continue;
    let vis = true; for (let o = e.o; o; o = o.parent) vis &&= o.visible;
    let sum = 0, n = 0, why = '';
    for (const p of e.pts) { const r = kept(e, v.copy(p).applyMatrix4(m4).clone(), camera); if (!r) continue; n++; sum += r.k; if (r.k < .999 && r.why) why = r.why; }
    if (!n) continue;
    out.set(e.id, { k: vis ? sum / n : 0, why: vis ? why : 'hidden', name: e.name, see: e.lensed ? seeOf(e) : 0 });
  }
  return out;
}

/* ---------- the jumps ---------- */

const { things } = await import('../../src/things.js'), { trees, buildings, walkPx, T, tileAt } = await import('../../src/world.js'), { cars } = await import('../../src/traffic.js');
let begun = false;
export function begin() {
  if (begun) return; begun = true;
  // Log in, and answer New Game's question with "I've played" (src/lessons.js: nothing staged around the probe).
  step(); pressed.add('Enter'); step(); pressed.add('ArrowDown'); step(); pressed.add('Enter'); for (let i = 0; i < 60; i++) step();
  G.rank = 3; G.stage = 4;                             // car vaults and wall climbs are earned later in the story
}
// Stand Wren somewhere with the camera set, nobody hunting her, and let the view settle.
export function stand(x, y, yaw, pitch = 0.3, roof = false, settle = 30) {
  begin(); keys.clear(); pressed.clear();
  const p = G.player;
  for (const e of G.ents) if (e !== p && (e.kind === 'usher' || e.kind === 'registrar')) e.away = true;
  Object.assign(p, { x, y, vx: 0, vy: 0, kx: 0, ky: 0, dodge: null, vault: null, vaultQ: null, wallRun: null, landing: null, reaction: null, roof, dropT: 0, dodgeCd: 0, climbT: 0, ko: 0 });
  _debug.cam.yaw = yaw; _debug.cam.pitch = pitch;
  for (let i = 0; i < settle; i++) step();
  return p;
}
const open = (x, y) => walkPx(x, y) && tileAt(Math.floor(x / T), Math.floor(y / T)) < BUILD;
const BUILD = 3;
// One jump of each kind, set up from a seeded dice roll. Returns null when the roll finds no room for it.
const SETUP = {
  hop(rnd) {                                           // Space on the street, close to something
    const all = [...things, ...trees, ...cars], t = all[Math.floor(rnd() * all.length)];
    let x, y, n = 0; do { const a = rnd() * 6.283, d = (1 + rnd() * 2.5) * T; x = t.x + Math.cos(a) * d; y = t.y + Math.sin(a) * d; } while (!open(x, y) && ++n < 30);
    if (n >= 30) return null;
    const p = stand(x, y, rnd() * 6.283, 0.1 + rnd() * 0.5);
    keys.add(['KeyW', 'KeyA', 'KeyS', 'KeyD'][Math.floor(rnd() * 4)]); if (rnd() < 0.5) keys.add('ShiftLeft');
    for (let i = 0; i < 20; i++) step();
    pressed.add('Space');
    return () => !!(p.dodge || p.vault);
  },
  vault(rnd) {                                         // Space running at a bench, a bin, a hydrant or a parked car
    const all = [...things.filter(t => /bench|bin|hydrant/.test(t.kind)), ...cars.filter(c => !c.v)], t = all[Math.floor(rnd() * all.length)];
    const a = Math.floor(rnd() * 4) * 1.5708 + (t.rot || Math.atan2(t.dy || 0, t.dx || 1)), d = (t.wid ? t.wid / 2 : 10) + 26;
    const p = stand(t.x - Math.cos(a) * d, t.y - Math.sin(a) * d, a, 0.1 + rnd() * 0.5);
    keys.add('KeyW'); for (let i = 0; i < 3; i++) step();
    pressed.add('Space');
    return () => !!(p.vault || p.dodge);
  },
  roof(rnd, leap) {                                    // from near the edge the camera faces: leap it, or step off it
    // (src/roofs.js: the parapet stops her now, and she goes over it by pushing into it for a beat, so the drop
    // starts nearer the edge, to be over it inside the time W is held)
    const b = buildings[Math.floor(rnd() * buildings.length)], yaw = rnd() * 6.283, cx = b.x + b.pw / 2, cy = b.y + b.ph / 2, dx = Math.cos(yaw), dy = Math.sin(yaw);
    let t = 0; while (cx + dx * (t + 40) > b.x && cx + dx * (t + 40) < b.x + b.pw && cy + dy * (t + 40) > b.y && cy + dy * (t + 40) < b.y + b.ph) t += 4;
    const at = Math.max(0, leap ? t - 40 : t + 18);     // the drop: about 24 px in from the edge
    const p = stand(cx + dx * at, cy + dy * at, yaw, 0.1 + rnd() * 0.5, true);
    if (!p.roof) return null;
    keys.add('KeyW'); for (let i = 0; i < 6; i++) step();
    if (leap) pressed.add('Space');
    return () => !!(p.dodge || p.dropT > 0 || p.landing?.big);
  },
  leap: rnd => SETUP.roof(rnd, true),
  drop: rnd => SETUP.roof(rnd, false),
  climb(rnd) {                                         // Shift and W into a wall
    const b = buildings[Math.floor(rnd() * buildings.length)], side = Math.floor(rnd() * 4), u = 0.2 + rnd() * 0.6;
    const [x, y, a] = side === 0 ? [b.x - 14, b.y + b.ph * u, 0] : side === 1 ? [b.x + b.pw + 14, b.y + b.ph * u, Math.PI] : side === 2 ? [b.x + b.pw * u, b.y - 14, Math.PI / 2] : [b.x + b.pw * u, b.y + b.ph + 14, -Math.PI / 2];
    const p = stand(x, y, a, 0.1 + rnd() * 0.5);
    keys.add('KeyW'); keys.add('ShiftLeft');
    let f = 0; return () => p.roof && f++ < 40;
  },
};
export const KINDS = ['hop', 'vault', 'leap', 'drop', 'climb'];
// Run one jump and say what the picture did. A blink: a prop that was whole before and after, and lost over 30% in between.
// A hole that had already begun to open before she left the ground is not one: she really was behind that thing.
// The wall cut is counted by its flips instead: once open it is meant to stay open while a wall is in the way.
export function jump(kind, rnd) {
  const air = SETUP[kind](rnd); if (!air) return null;
  const cam = _debug.cam, focus = _debug.focus, base = look(), low = new Map(); let off = null;
  // flips: the wall cut going on or off at any time. opened: it came on while she was in the air.
  // shortest: the briefest it was on for, in frames (a flicker is a short one).
  let flew = false, began = false, flips = 0, opened = 0, on = 0, shortest = Infinity, cut = cam.cut, y = focus.y, speed = 0;
  for (let i = 0; i < 110; i++) {
    step(); if (i > 50) keys.clear();
    const up = air();
    if (cam.cut !== cut) { cut = cam.cut; flips++; if (cut) { on = 0; began = true; if (up) opened++; } else if (began) shortest = Math.min(shortest, on); }
    on++;
    speed = Math.max(speed, Math.abs(focus.y - y) * 60); y = focus.y;
    if (!up) continue;
    flew = true;
    const now = look(); off ??= now;
    for (const [id, a] of now) if (!low.has(id) || a.k < low.get(id).k) low.set(id, a);
  }
  keys.clear(); for (let i = 0; i < 40; i++) step();
  const after = look(), blinks = [];
  for (const [id, b] of base) { const m = low.get(id), a = after.get(id); if (m && a && m.why !== 'wall cut' && !(m.why === 'lens hole' && off.get(id)?.see > 0) && b.k - m.k > 0.3 && a.k - m.k > 0.3) blinks.push({ id, name: m.name, why: m.why, from: b.k, low: m.k, to: a.k }); }
  return { flew, blinks, flips, opened, shortest, speed };
}
export const dice = seed => () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);

export const state = () => ({ cam: _debug.camera.position.clone(), focus: _debug.focus.clone(), cut: _debug.cam.cut, yaw: _debug.cam.yaw, pitch: _debug.cam.armPitch });

if (process.argv[1]?.endsWith('probe.mjs')) {
  const runs = +process.argv[2] || 40;
  for (const kind of KINDS) {
    const rnd = dice(7), why = {}; let n = 0, flips = 0, opened = 0, shortest = Infinity, speed = 0;
    for (let i = 0; i < runs; i++) {
      const r = jump(kind, rnd); if (!r?.flew) continue;
      n++; flips += r.flips; opened += r.opened; shortest = Math.min(shortest, r.shortest); speed = Math.max(speed, r.speed);
      for (const b of r.blinks) { const k = `${b.why}: ${b.name}`; why[k] = (why[k] || 0) + 1; }
    }
    console.log(`${kind}: ${n} jumps, wall cut flipped ${flips} times (${opened} opened in the air, shortest ${shortest === Infinity ? '-' : (shortest / 60).toFixed(2) + ' s'}), follow point up to ${speed.toFixed(0)} tiles/s`);
    for (const k in why) console.log(`   blinked ${why[k]}x  ${k}`);
    if (!Object.keys(why).length) console.log('   nothing blinked');
  }
  process.exit(0);
}

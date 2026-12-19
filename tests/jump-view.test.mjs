// What the camera hides when Wren jumps. Runs the real loop and reads the same numbers the shaders get (tools/cam/probe.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Plane, Vector3 } from '../vendor/three/three.module.js';
import { G, step, keys, _debug, look, stand, jump, dice, KINDS, seeStep, lensKeep } from '../tools/cam/probe.mjs';
import { cutWalls, CUT } from '../src/camera.js';
import { trees, buildings, walkPx, tileAt, T } from '../src/world.js';

const open = (x, y) => walkPx(x, y) && tileAt(Math.floor(x / T), Math.floor(y / T)) < 2;

test('no prop blinks out and back through a hop, a vault, a roof leap, a drop or a climb', () => {
  // Before: the lens punched its hole through anything the eye-to-Wren line touched, at once. A dodge sweeps that line
  // ten tiles a second, so traffic lights, posts, benches and trees along the way vanished and came back on landing.
  for (const kind of KINDS) {
    const rnd = dice(7); let flew = 0;
    for (let i = 0; i < 12; i++) {
      const r = jump(kind, rnd); if (!r?.flew) continue;
      flew++;
      const hole = r.blinks.filter(b => b.why === 'lens hole');
      assert.deepEqual(hole.map(b => `${b.name} ${b.from.toFixed(2)} > ${b.low.toFixed(2)} > ${b.to.toFixed(2)}`), [], `${kind} ${i}`);
      // The wall cut may open in a long fall, but once open it stays a while: it never flickers.
      assert.ok(r.shortest > 24, `${kind} ${i}: the wall cut was on for only ${r.shortest} frames`);
    }
    assert.ok(flew > 6, `${kind}: only ${flew} of the jumps happened`);
  }
});

test('standing behind a tree still opens it, over a few frames', () => {
  let spot;
  for (const t of trees) for (const a of [0, 1.57, 3.14, 4.71]) {
    const x = t.x + Math.cos(a) * 1.3 * T, y = t.y + Math.sin(a) * 1.3 * T;
    if (!spot && open(x, y) && open(x + Math.cos(a) * 3 * T, y + Math.sin(a) * 3 * T)) spot = { x, y, a, t };
  }
  stand(spot.x, spot.y, spot.a, 0.3, false, 0);
  // The hole itself is a tight oval round her on the screen, so watch how far the crown's hole has opened, not how much crown is left.
  const see = () => Math.max(0, ...[...look()].filter(([, v]) => v.name === 'leaves').map(([, v]) => v.see));
  let last = 0, worst = 0, first;
  for (let i = 0; i < 60; i++) {
    step();
    const k = see(); first ??= k;
    worst = Math.max(worst, Math.abs(k - last)); last = k;
  }
  assert.equal(first, 0, 'the crown is whole on the first frame');
  assert.ok(last > 0.9, `a second later the hole is open (${last})`);
  assert.ok(worst < 0.12, `it never opens by more than a tenth in a frame (${worst})`);
});

test('a hole waits before it opens, does not start in the air, and opens and closes by easing', () => {
  const run = (air, t, o = { see: 0, dwell: 0 }) => { for (let i = 0; i < t * 60; i++) seeStep(o, true, air, 1 / 60); return o.see; };
  assert.equal(run(false, 0.2), 0, 'a post she runs past in a fifth of a second is never touched');
  assert.ok(run(false, 0.8) > 0.9, 'something she stands behind is open within a second');
  assert.equal(run(true, 2), 0, 'nothing new opens while she is in the air');
  assert.ok(run(true, 0.3, { see: 0.5, dwell: 1 }) > 0.8, 'what was already opening carries on');
  const o = { see: 1, dwell: 1 }; for (let i = 0; i < 6; i++) seeStep(o, false, false, 1 / 60);
  assert.ok(o.see > 0.5 && o.see < 1 && o.dwell === 0);
  // The shader's sum: a closed hole keeps everything, an open one clears her outline and no more, nothing beyond her is touched.
  const wren = new Vector3(0, 0, -5);
  assert.equal(lensKeep(new Vector3(0, 0, 3), wren, 0), 1);
  assert.equal(lensKeep(new Vector3(0, 0, 3), wren, 1), 0);
  assert.equal(lensKeep(new Vector3(0, 0, 6), wren, 1), 1);
  // It is cut on the screen: 0.7 tiles to her side in the picture is whole at any depth, even right by the camera.
  for (const z of [1.2, 2.5, 4]) assert.equal(lensKeep(new Vector3(0.7 * z / 5, 0, z), wren, 1), 1, `beside her at depth ${z}`);
  for (const z of [1.2, 2.5, 4]) assert.equal(lensKeep(new Vector3(0.1 * z / 5, 0.4 * z / 5, z), wren, 1), 0, `over her at depth ${z}`);
});

test('the wall cut slides open and shut, and waits out a wall that only crosses the view in the air', () => {
  const planes = [0, 1, 2, 3].map(() => new Plane()), root = new Vector3(0, 0, 0), eye = new Vector3(-4, 1.6, 0);
  const wall = (x, y) => x < -1 && x > -1.5 && y < 6, half = () => -(planes[2].constant + planes[3].constant) / 2;
  const ease = { k: 0, hold: 0, seen: 0, air: false, dt: 1 / 60 };
  // On the ground: her own width at once, the rest over several frames.
  assert.equal(cutWalls(planes, wall, eye, root, ease), true);
  assert.ok(half() >= CUT.body && half() < 0.6, `first frame ${half()}`);
  let last = half(), n = 1;
  while (half() < CUT.wide - 1e-6 && n < 60) { cutWalls(planes, wall, eye, root, ease); assert.ok(half() >= last && half() - last < 0.5); last = half(); n++; }
  assert.ok(n >= 6 && n <= 12, `open in ${n} frames`);
  // The shot clears for a few frames: it stays open. Then it closes smoothly, and only then is off.
  for (let i = 0; i < 10; i++) assert.equal(cutWalls(planes, () => false, eye, root, ease), true);
  assert.ok(Math.abs(half() - CUT.wide) < 1e-6);
  let frames = 0; while (cutWalls(planes, () => false, eye, root, ease) && frames < 90) { assert.ok(half() <= last + 1e-9); last = half(); frames++; }
  assert.ok(frames > 12 && frames < 40 && planes[1].constant > 1e3, `closed after ${frames} more frames`);
  // In the air a wall in the way for a moment is left alone; one that stays is opened.
  ease.air = true;
  for (let i = 0; i < 9; i++) assert.equal(cutWalls(planes, wall, eye, root, ease), false);
  for (let i = 0; i < 5; i++) assert.equal(cutWalls(planes, () => false, eye, root, ease), false);
  for (let i = 0; i < 20; i++) cutWalls(planes, wall, eye, root, ease);
  assert.ok(half() > 1);
});

test('a climb up a tall building is followed, not cut to; a fall is trailed and settles after the landing', () => {
  const b = buildings.filter(b => b.roofHeight > 9 && open(b.x + b.pw / 2, b.y + b.ph + 20))[0];
  assert.ok(b, 'a tall building with open pavement in front');
  const p = stand(b.x + b.pw / 2, b.y + b.ph + 20, -Math.PI / 2), focus = _debug.focus, cam = _debug.cam;
  // What the climb does: she is on the roof, just inside its edge, from one frame to the next.
  p.y = b.y + b.ph - 24; p.roof = true;
  let y = focus.y, fastest = 0, first;
  for (let i = 0; i < 45; i++) { step(); const d = Math.abs(focus.y - y); first ??= d; fastest = Math.max(fastest, d); y = focus.y; }
  const h = b.roofHeight;
  assert.ok(first < h * 0.1, `it sets off gently (${first.toFixed(2)} tiles in the first frame; it used to take the whole ${h.toFixed(1)} at once)`);
  assert.ok(fastest < h * 0.2, `and never covers a fifth of the height in one frame (${fastest.toFixed(2)})`);
  assert.ok(Math.abs(focus.y - cam.floorY) < 0.3, 'and it has arrived within three quarters of a second');
  // Now back off the edge.
  _debug.cam.yaw = Math.PI / 2; keys.add('KeyW');
  let trail = 0, landed = null, fell = false;
  for (let i = 0; i < 200 && landed == null; i++) {
    const was = p.dropT > 0; step(); fell ||= p.dropT > 0;
    if (p.dropT > 0) { assert.ok(focus.y >= cam.floorY - 0.05, 'never below her feet'); trail = Math.max(trail, focus.y - cam.floorY); }
    if (was && !(p.dropT > 0)) landed = focus.y - cam.floorY;
  }
  keys.clear();
  assert.ok(fell && landed != null, 'she fell and landed');
  assert.ok(trail > 0.3 && trail < 2.5, `it trails her by ${trail.toFixed(2)} tiles at most: she stays in the picture`);
  assert.ok(landed > 0.2, `it is still coming down as she lands (${landed.toFixed(2)}), not stopped dead`);
  for (let i = 0; i < 20; i++) step();
  assert.ok(Math.abs(focus.y - cam.floorY) < 0.1, 'and settles within a third of a second');
  assert.ok(G.player === p);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { place } from '../src/audio.js';
import { keys, moveAxes } from '../src/input.js';

const T = 32;

test('a sound on the camera\'s right pans to the right ear, at any camera yaw', () => {
  G.player = G.player || {};
  Object.assign(G.player, { x: 1000, y: 1000 });
  G.realm = 'sim'; G.is3d = true;
  for (const yaw of [0, 0.7, Math.PI / 2, 2.5, Math.PI, -1.2]) {
    G.camYaw = yaw;
    // D moves toward the camera's right; a sound placed that way must pan right (+).
    keys.clear(); keys.add('KeyD');
    const { mx, my } = moveAxes();
    keys.clear();
    const right = { x: 1000 + mx * 200, y: 1000 + my * 200 }, left = { x: 1000 - mx * 200, y: 1000 - my * 200 };
    assert.ok(place(right).pan > 0.3, `yaw ${yaw}: right pans ${place(right).pan}`);
    assert.ok(place(left).pan < -0.3, `yaw ${yaw}: left pans ${place(left).pan}`);
    // Ahead of the camera (W) is centred.
    keys.add('KeyW'); const f = moveAxes(); keys.clear();
    assert.ok(Math.abs(place({ x: 1000 + f.mx * 200, y: 1000 + f.my * 200 }).pan) < 1e-9);
  }
});

test('the sprint wind side points land on the ear of the wall they probe', () => {
  // render3d sprintAir: the first side (near[0], atL) probes (-uz, ux) from the way she runs.
  G.realm = 'sim'; G.camYaw = 0.4;
  const p = G.player, ux = Math.cos(G.camYaw), uz = Math.sin(G.camYaw);      // running straight away from the camera
  const atL = { x: p.x - uz * 3 * T, y: p.y + ux * 3 * T }, atR = { x: p.x + uz * 3 * T, y: p.y - ux * 3 * T };
  keys.add('KeyD'); const d = moveAxes(); keys.clear();
  // (-uz, ux) is the same way as D: the camera's right.
  assert.ok(Math.abs(d.mx - -uz) < 1e-9 && Math.abs(d.my - ux) < 1e-9);
  assert.ok(place(atL).pan > 0 && place(atR).pan < 0);
});

test('placed sounds are silent outside the city', () => {
  G.realm = 'real';
  assert.equal(place({ x: G.player.x + 10, y: G.player.y }).vol, 0);
  assert.equal(place(null).vol, 1);              // the Hall's own sounds have no map point
  G.realm = 'sim';
  assert.ok(place({ x: G.player.x + 10, y: G.player.y }).vol > 0.9);
});

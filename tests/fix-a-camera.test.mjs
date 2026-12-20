import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeFeel, feel, sprintBoom } from '../src/feel.js';
import { TUNE } from '../src/anim/tune.js';

const sprint = (f, clear, frames = 120) => {
  for (let i = 0; i < frames; i++) feel(f, { vx: 150, vy: 0, shift: true, go: true, yaw: 0, roof: false, leap: null, hold: false,
    landing: false, attacking: false, slow: false, still: false, block: false, want: 5.4, clear, tune: TUNE }, 1 / 60);
  return f;
};

test('the sprint boom never goes through Iris when a wall closes in behind the camera', () => {
  const f = sprint(makeFeel(), 5.4);
  assert.ok(f.extra < 0, 'a full sprint pulls the camera in');
  // The wall arrives: last frame's pull-in must not outrun this frame's clearance.
  for (const clear of [5.4, 2.5, 1.2, 0.6, 0.5]) {
    const boom = sprintBoom(f, clear);
    assert.ok(boom > 0, `boom ${boom} at clearance ${clear}`);
    assert.ok(boom <= clear + 1e-9, `boom ${boom} past clearance ${clear}`);
  }
});

test('with room behind, the sprint boom is the one feel() worked out', () => {
  const f = sprint(makeFeel(), 5.4);
  assert.ok(Math.abs(sprintBoom(f, 5.4) - (5.4 * f.lens + f.extra)) < 1e-9);
});

test('render3d draws no overlay stroke straight from a projected point', () => {
  // A point behind the camera projects to (-9999, -9999). Strokes go through seg()/poly(), which cut at the near plane.
  const src = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('function overlayCity('), src.indexOf('/* ---------- camera ---------- */'));
  assert.ok(!/= project\([^\n]*\n?[^\n]*lineTo\((?:t|w|b|r)\.x/.test(body), 'a stroke joins two projected points');
  assert.ok(!/G\.ts\)/.test(body.replace('G.bt ?? clamp((1 - G.ts)', '')), 'the bullet-time look reads G.bt');
});

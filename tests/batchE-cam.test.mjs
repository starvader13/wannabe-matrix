// Batch E, camera: a canopy round the lens, the roof from a steep angle, the camera fan near the lens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roofStop, clearance, STEEP } from '../src/camera.js';

const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

test('E3: a crown with the lens inside it (or just by it) takes the near veil as a whole', async () => {
  await import('../tools/cam/probe.mjs');
  const { inCrown, CROWN_EYE } = await import('../src/street3d.js');
  const box = [10, 2, 10, 12, 4, 12];
  assert.equal(inCrown(box, 0, { x: 11, y: 3, z: 11 }), true);
  assert.equal(inCrown(box, 0, { x: 12 + CROWN_EYE.pad * 0.5, y: 3, z: 11 }), true);
  assert.equal(inCrown(box, 0, { x: 14, y: 3, z: 11 }), false);
  assert.equal(inCrown(box, 0, { x: 11, y: 5, z: 11 }), false);
  assert.match(src('street3d.js'), /if \(w\.crown\) close = sight\.on && inCrown\(w\.box, i \* 6, sight\.eye\)/);
  assert.match(src('foliage.js'), /leafM\.userData\.crown = true/);
});

// A building from x 0..10, 6 tall; she stands just outside it at x 11 and the boom goes back over it.
const solid = (x, y) => y < 0.15 || (x >= 0 && x < 10 && y < 6);
test('E3: from a steep angle a roof stops the boom; level, the walls are still cut instead', () => {
  const free = 8, yaw = 0;                  // boom heads toward -x
  assert.equal(roofStop(solid, 11, 1.5, 0, yaw, 0.3, 8, free), free, 'a level view is unchanged');
  const steep = roofStop(solid, 11, 1.5, 0, yaw, 1.1, 8, free);
  assert.ok(steep < free && Math.abs(steep - clearance(solid, 11, 1.5, 0, yaw, 1.1, 8)) < 1e-9);
  const mid = roofStop(solid, 11, 1.5, 0, yaw, (STEEP.from + STEEP.full) / 2, 8, free);
  assert.ok(mid > steep && mid < free, 'blends in, no jump');
  assert.equal(roofStop(solid, 5, 1.5, 0, yaw, 1.1, 8, free), free, 'indoors: unchanged');
  assert.match(src('render3d.js'), /const roofed = town \? roofStop\(solid,/);
});

test('E3: the camera fan fades out toward the bottom of the follow view', async () => {
  const { fanInk, FAN } = await import('../src/ui/feed.js');
  const stops = [];
  const c = { createLinearGradient: (x0, y0, x1, y1) => ({ y0, y1, addColorStop: (k, v) => stops.push([k, v]) }) };
  const g = fanInk(c, { fadeY: () => 1000 }, ['255,80,52', 0.2]);
  assert.equal(g.y0, 1000 * FAN.from); assert.equal(g.y1, 1000 * FAN.to);
  assert.deepEqual(stops.map(s => s[1]), ['rgba(255,80,52,0.2)', 'rgba(255,80,52,0)']);
  assert.equal(fanInk(c, {}, ['1,2,3', 0.5]), 'rgba(1,2,3,0.5)', 'the flat map and the feed keep a flat fill');
  assert.equal(fanInk(c, { fadeY: () => 0 }, ['1,2,3', 0.5]), 'rgba(1,2,3,0.5)', "Max's feed (height 0): a flat fill, not a gradient with nothing in it");
  assert.match(src('render3d.js'), /fadeY: \(\) => G\.watch \? 0 : view\.h/);
});

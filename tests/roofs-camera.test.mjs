// The camera at roof edges (src/render3d.js, src/roofs.js): it tips down at an edge, leads a leap toward the gold ring,
// and goes out over the street with her when she steps off, instead of sinking into the roof behind her. The calm
// camera does none of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G, step, keys, _debug, stand } from '../tools/cam/probe.mjs';
import { buildings, T } from '../src/world.js';
const S = 1 / T;

function edge(calm) {
  const b = buildings.find(b => b.roofHeight > 6), cam = _debug.cam;
  const p = stand(b.x + b.pw - 40, b.y + b.ph / 2, 0, 0.3, true);
  G.calm = calm;
  keys.add('KeyW');
  let tip = 0, out = 0, wallX = b.x + b.pw, past = -Infinity;
  for (let i = 0; i < 160; i++) {
    step();
    tip = Math.max(tip, cam.edgeK || 0);
    out = Math.max(out, cam.fallK || 0);
    if (p.dropT > 0) past = Math.max(past, _debug.camera.position.x - wallX * S);
  }
  keys.clear(); G.calm = false;
  for (let i = 0; i < 30; i++) step();
  return { tip, out, past, fell: past > -Infinity };
}

test('at the edge the view tips down, and off it the camera goes out past the wall with her', () => {
  const r = edge(false);
  assert.ok(r.tip > .8, 'tipped down at the edge: ' + r.tip);
  assert.ok(r.fell && r.out > .5, 'she stepped off, and the camera went with her: ' + r.out);
  assert.ok(r.past > 0, 'out past the wall, over the street (' + r.past.toFixed(2) + ')');
});

test('the calm camera keeps still: no tip, no swing out', () => {
  const r = edge(true);
  assert.ok(r.fell, 'she still steps off');
  assert.equal(r.tip, 0); assert.equal(r.out, 0);
});

// Batch B: a Watcher at the nose of a car that is nudging through (soak seed 2, watchers: stood 3.7 s, then 3.4 s).
import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { cars, clearCars, slipCar } from '../src/traffic.js';
import { tiles, clearSolids, girth } from '../src/world.js';

function scene() {
  tiles.fill(0); clearSolids(); cars.length = 0;
  Object.assign(G, { is3d: true, t: 0 });
  const c = { id: 'cz', kind: 'sedan', len: 97.6, wid: 46.4, v: 0, dx: 1, dy: 0, x: 1200, y: 600, nudge: true, stopT: 9 };
  cars.push(c);
  const u = { id: 'uz', kind: 'usher', r: 11, x: 0, y: 0, kx: 0, ky: 0, alive: true };
  return { c, u };
}

test('a nudging car that only grazes a Watcher at its nose corner does not put it back across its whole lane', () => {
  const { c, u } = scene();
  const hx = c.len / 2 + girth(u), hy = c.wid / 2 + girth(u);
  u.x = c.x + hx - 1e-9; u.y = c.y + hy - 6;             // a hair inside its nose, well into its flank
  clearCars(u, 1 / 30);
  assert.ok(Math.abs(u.y - (c.y + hy - 6)) < 1e-6, `moved ${(u.y - (c.y + hy - 6)).toFixed(1)} px across the lane`);
  // Squarely in front of it: still eased aside, out of its lane.
  u.x = c.x + hx - 8; u.y = c.y + 4; clearCars(u, 1 / 30);
  assert.ok(Math.abs(u.y - c.y) >= hy - 1e-6, 'one in front of it is eased out of its lane');
});

test("slipping round a car's end, the side follows the route's very next point when it is plainly off one end", () => {
  const { c, u } = scene();
  const hx = c.len / 2 + girth(u);
  u.x = c.x + hx - 1; u.y = c.y + 15; u.slip = null;      // at its nose, a little to the south
  const next = { x: u.x, y: c.y - 34 }, on = { x: 300, y: c.y + 10 }, iris = { x: 250, y: c.y + 72 };
  assert.equal(slipCar(u, on, 3.5, iris, next), c);
  assert.equal(u.slip.s, -1, 'round the north end, as its route goes');
  u.slip = null;
  slipCar(u, on, 3.5, iris);
  assert.equal(u.slip.s, 1, '(without it: towards Iris, as before)');
});

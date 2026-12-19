import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { hall, updateHall, CONE } from '../src/hall.js';

function setup() {
  G.player = G.player || {};
  Object.assign(G.player, { body: 95 });
  G.control = 'wren'; G.realm = 'real'; G.stage = 4; G.is3d = false; G.raid = null; G.doubt = null;
  hall.grace = 0; hall.seen = 0; hall.daze = 0; hall.outT = 100; hall.nudged = true;
  hall.myCot = hall.myCot || { x: 1800, y: 1800 };
  hall.wardens.length = 0;
}
const drone = (x, y, facing) => ({ x, y, facing, path: [[x, y]], i: 0, speed: 0, slowT: 0 });

test('only the Drone that sees you turns red', () => {
  setup();
  const m = hall.me; m.x = 700; m.y = 300;
  const a = drone(600, 300, 0), b = drone(1200, 800, Math.PI);   // a looks at her, b looks away
  hall.wardens.push(a, b);
  updateHall(0.1);
  assert.ok(hall.seen > 0);
  assert.ok(a.alert > 0);
  assert.equal(b.alert, 0);
  assert.ok(CONE > 0);
});

test('the cabinet, console and tap are solid', () => {
  for (const o of [hall.cabinet, hall.console, hall.tap]) {
    setup();
    const m = hall.me; m.x = o.x; m.y = o.y + 2;
    updateHall(0.016);
    assert.ok(Math.hypot(m.x - o.x, m.y - o.y) > 10, `still inside the prop at ${o.x},${o.y}`);
  }
});

test('with hunger off the camp crate does not offer food', () => {
  setup();
  G.bodyOff = true; hall.crate = 3;
  const m = hall.me; m.x = hall.camp.x; m.y = hall.camp.y - 40;
  updateHall(0.016);
  assert.equal(G.hint?.kind, 'camp');
  assert.ok(!/Eat/.test(G.hint.text), G.hint.text);
});

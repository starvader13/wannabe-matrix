import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { gen, T, walkPx } from '../src/world.js';
import { cars } from '../src/traffic.js';
import { things, bits, addThing, thingAt, covered, vaultFrom, slide, strikeThing, kickable, kickBin, updateThings } from '../src/things.js';
import { newFighter, physics } from '../src/combat.js';

gen();
const at = { x: 41 * T, y: 14.5 * T };                          // a straight stretch of east-west road
function scene() {
  Object.assign(G, { is3d: true, wt: 0, ushers: [], ents: [], fx: [], floaters: [], hitstop: 0, dip: 0 });
  G.player = newFighter('player', at.x, at.y + 42, { focus: 0 });
  cars.length = things.length = bits.length = 0;
  const c = { kind: 'car_sedan', x: at.x, y: at.y, dx: 1, dy: 0, len: 3.05 * T, wid: 1.45 * T, v: 0 }; cars.push(c);
  return c;
}

test('a slide clears the car and lands on open ground', () => {
  const c = scene(), p = G.player, v = vaultFrom(p, 0, -1);
  assert.ok(v); p.vault = v;
  for (let i = 0; i < 200 && !slide(p, 1 / 60); i++);
  assert.equal(p.vault, null); assert.ok(p.y < c.y - c.wid / 2 - 8); assert.ok(walkPx(p.x, p.y)); assert.equal(thingAt(p.x, p.y, 7), null);
});
test('something at her elbow does not steal the slide from the car ahead', () => {
  const c = scene(), p = G.player;
  addThing('bin', p.x + 12, p.y + 4, 8, 8, 0);
  assert.equal(vaultFrom(p, 0, -1).on, c);
});
test('no slide lengthways, over a fast car, or in the flat view', () => {
  const c = scene(), p = G.player;
  p.x = c.x - c.len / 2 - 14; p.y = c.y; assert.equal(vaultFrom(p, 1, 0), null);
  p.x = at.x; p.y = at.y + 42; c.v = 6 * T; assert.equal(vaultFrom(p, 0, -1), null);
  c.v = 0; G.is3d = false; assert.equal(vaultFrom(p, 0, -1), null);
});
test('a car is cover, until you step round it', () => {
  const c = scene();
  assert.equal(covered({ x: at.x, y: at.y - 60 }, { x: at.x, y: at.y + 60 }), c);
  assert.equal(covered({ x: at.x + 90, y: at.y - 60 }, { x: at.x + 90, y: at.y + 60 }), null);
});
test('a Watcher knocked into a car is hurt, stunned and leaves a dent', () => {
  const c = scene(), g = newFighter('usher', at.x, at.y + 44, { ky: -430, lastHitBy: G.player, hp: 60 });
  for (let i = 0; i < 20; i++) physics(g, 1 / 60);
  assert.equal(g.hp, 44); assert.ok(g.stun > 0.4); assert.equal(c.dents.length, 1); assert.ok(g.y > c.y + c.wid / 2);
});
test('a kicked bin flies at the Watcher behind it, then puts itself back', () => {
  scene(); cars.length = 0;
  const solid = { off: false }, b = addThing('bin', at.x, at.y, 8, 8, 0, [solid]), g = newFighter('usher', at.x + 90, at.y, {});
  G.player.x = at.x - 24; G.player.y = at.y; G.ushers = [g];
  const k = kickable(G.player); assert.ok(k); kickBin(k.t, k.aim); assert.equal(solid.off, true);
  let hit = 0; const step = () => { G.wt += 1 / 60; updateThings(1 / 60, () => hit++); };
  for (let i = 0; i < 60; i++) step();
  assert.equal(hit, 1); G.player.x += 400;
  for (let i = 0; i < 60 * 17; i++) step();
  assert.equal(b.hurt, 0); assert.equal(b.x, at.x); assert.equal(solid.off, false); assert.equal(bits.length, 0);
});

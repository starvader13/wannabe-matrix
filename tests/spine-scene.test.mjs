// The choice at the clock tower through the real main loop and renderer (tools/anim/scene.mjs): it cannot be closed
// by Escape, by the pad's B, or by a finger (there is no Leave on it), on any page; it is read with A and chosen with
// the pad's marker. (Charon's speech in the Hall and Argus's meeting use the same lock: tests/spine.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';

let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', getGamepads: () => pads } });
const errors = [];
console.error = (...a) => errors.push(a.map(x => (x && x.stack) || String(x)).join(' '));
const { G, step, pressed } = await import('../tools/anim/scene.mjs');
const { device, useDevice } = await import('../src/input.js');
const { zones } = await import('../src/ui/zones.js');

const B = { A: 0, B: 1, DU: 12, DD: 13 };
const gp = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: 0, connected: true, mapping: 'standard',
  axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
const set = (name, on) => { gp.buttons[B[name]] = { pressed: on, value: +on }; };
const tap = name => { set(name, true); step(); set(name, false); step(); };
const keyTap = code => { pressed.add(code); step(); step(); };
const last = () => G.dialog.idx === G.dialog.pages.length - 1;

test('the choice at the tower is unskippable on keys, pad and touch, and is taken with the pad', () => {
  step(); pads = [gp];
  tap('A'); tap('A'); assert.ok(G.started, 'A logs in (and A again: Teach me as I go, Batch D-1)');
  for (let i = 0; i < 10; i++) step();
  // The second afternoon, after the dream: Charon at the tower.
  G.stage = 1; G.dreamed = true; G.oda.hidden = false;
  G.hint = { kind: 'oda', ref: G.oda, x: G.oda.x, y: G.oda.y, text: 'E  Talk to the stranger' }; G.on.interact(); step();
  const d = G.dialog;
  assert.ok(d && d.locked);
  tap('B'); keyTap('Escape'); assert.equal(G.dialog, d, 'B and Escape do not close a page');
  // Under a finger: no Leave, on any page.
  useDevice('touch'); step(); assert.ok(!zones().some(z => z.key === 'leave'), 'no Leave on a page');
  useDevice('pad'); step();
  for (let i = 0; i < 20 && !last(); i++) tap('A');
  assert.ok(last() && d.options.length === 2);
  tap('B'); keyTap('Escape'); assert.equal(G.dialog, d, 'nor on the choice');
  useDevice('touch'); step();
  assert.ok(!zones().some(z => z.key === 'leave'), 'no Leave beside the choice');
  assert.ok(zones().some(z => z.key === 'choice0') && zones().some(z => z.key === 'choice1'), 'the two choices can be touched');
  useDevice('pad'); step();
  assert.equal(device.kind, 'pad');
  // The pad's marker starts on the first; down, up, then A on "Push the hand".
  tap('DD'); assert.equal(d.sel, 1); tap('DU'); assert.equal(d.sel, 0);
  for (let i = 0; i < 30; i++) step();
  tap('A');
  assert.equal(G.story.pushed, true); assert.equal(G.clockMin, 11);
  assert.ok(G.dialog && G.dialog.locked); tap('B'); assert.ok(G.dialog, 'what follows is locked too');
  tap('A'); tap('A');
  for (let i = 0; i < 90; i++) step();
  assert.equal(G.realm, 'real'); assert.equal(G.stage, 2);
  assert.deepEqual(errors, [], 'no frame threw');
});

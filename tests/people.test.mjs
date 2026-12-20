// How people look and move: the pure parts, no browser and no model files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ATK } from '../src/combat.js';
import { strikes, strikePhase, Spring, character } from '../src/anim/motion.js';
import { response } from '../src/anim/velocity.js';
import { appearance } from '../src/people_look.js';

test('every blow in the game has a clip and is at full reach on the frame it lands', () => {
  for (const kind in ATK) {
    assert.ok(strikes[kind], kind);
    for (const [phase, u] of [['windup', 1], ['recover', 0]]) {
      const f = strikePhase({}, kind, phase, u);
      assert.equal(f.time, strikes[kind][2], kind + ' ' + phase);
      assert.equal(f.drive, 1); assert.equal(f.aim, 1); assert.ok(f.contact);
    }
  }
});
test('no two townspeople share both a body and an outfit, and each always looks the same', () => {
  const src = readFileSync(new URL('../src/agents.js', import.meta.url), 'utf8');
  const names = [...src.match(/const NAMES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(n => n !== 'Adrian');
  const seen = new Map();
  for (const name of names) {
    const a = appearance({ kind: 'resident', name }), key = a.model + a.top;
    assert.ok(!seen.has(key), `${name} and ${seen.get(key)} are twins`); seen.set(key, name);
    assert.equal(appearance({ kind: 'resident', name }), a);
  }
  assert.ok(names.length > 20);
});
test('springs and steering give the same answer at 20 and 240 frames a second', () => {
  const run = n => { const s = new Spring(); let v = 0; for (let i = 0; i < n; i++) { s.follow(1, 12, .3 / n); v += (100 - v) * response(v, 0, 100, 0, false, .3 / n); } return [s.x, v]; };
  const a = run(6), b = run(72);
  assert.ok(Math.abs(a[0] - b[0]) < 1e-9); assert.ok(Math.abs(a[1] - b[1]) < 1e-9);
});
test('people keep their own gait', () => {
  assert.deepEqual(character('Ilse', 'resident'), character('Ilse', 'resident'));
  assert.notEqual(character('Ilse', 'resident').stride, character('Tomas', 'resident').stride);
});

test('far-off bodies that sit frames out take turns, and are paid back the time they missed', async () => {
  const { init, people } = await import('../tools/anim/headless.mjs');
  await init([]);
  const { Body } = people, a = new Body('wren', 'A', 'resident'), b = new Body('wren', 'B', 'resident');
  const moved = body => { let n = 0; const adv = body.motion.advance.bind(body.motion); body.motion.advance = (dt, ...r) => { n++; body.spent = (body.spent || 0) + dt; return adv(dt, ...r); }; return () => n; };
  const na = moved(a), nb = moved(b), far = { v: 1.2, yaw: 0, travel: 0, far: true }, near = { v: 1.2, yaw: 0, travel: 0, far: false };
  a.update(1 / 60, far); b.update(1 / 60, far);                // the first pose is always made
  const a0 = na(), b0 = nb(); a.spent = b.spent = 0;
  Body.skip = 3;
  try {
    const turns = [];
    for (let f = 1; f <= 30; f++) { Body.tick = f; const x = na(), y = nb(); a.update(1 / 60, far); b.update(1 / 60, far); turns.push([na() - x, nb() - y]); }
    assert.equal(na() - a0, 10); assert.equal(nb() - b0, 10);
    assert.ok(turns.every(([x, y]) => x + y <= 1), 'never both on the same frame: the work is spread out');
    assert.ok(Math.abs(a.spent - 0.5) < 0.02, `thirty frames of time went by for it: ${a.spent.toFixed(3)} s`);
    // Someone near, or anyone hit, is never skipped.
    const n0 = na(); for (let f = 31; f <= 36; f++) { Body.tick = f; a.update(1 / 60, near); } assert.equal(na() - n0, 6);
    const n1 = na(); for (let f = 37; f <= 42; f++) { Body.tick = f; a.update(1 / 60, { ...far, newHit: true }); } assert.equal(na() - n1, 6);
  } finally { Body.skip = 1; }
});

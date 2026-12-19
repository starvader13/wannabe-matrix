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
  const names = [...src.match(/const NAMES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]).filter(n => n !== 'Sol');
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

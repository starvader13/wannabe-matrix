import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrange, clearOf, CALLOUT } from '../src/ui/callouts.js';

const w = (text, t, extra = {}) => ({ text, t, life: 0.9, owner: extra.owner || null, ...extra });

test('one fight word at a time: the newest is large, an older one fades within a blink', () => {
  const a = w('PARRIED', 0.3), b = w('RIPOSTE', 0.05), c = w('FEINT', 0.5);
  const m = arrange([a, b, c]);
  assert.equal(m.get(b).lead, true);
  assert.ok(m.get(b).scale > 1);
  assert.ok(m.get(a).alpha < 1 && m.get(a).scale < 1);
  const later = arrange([w('PARRIED', 0.5), w('RIPOSTE', CALLOUT.fade + 0.01)]);
  assert.equal(later.size, 1, 'older word gone once the newer has been up a moment');
});

test('lesson labels share the channel (CLEAN replaces COUNTER at once)', () => {
  const m = arrange([w('COUNTER', 0.4), w('CLEAN', 0.2)]);
  assert.equal([...m].filter(([, v]) => v.lead).map(([f]) => f.text).join(), 'CLEAN');
});

test('numbers: one per person; slow motion shows only one overlay', () => {
  const u1 = {}, u2 = {};
  const n1 = w('12', 0.3, { tone: 'dmg', owner: u1 }), n2 = w('8', 0.02, { tone: 'dmg', owner: u1 }), n3 = w('5', 0.1, { tone: 'dmg', owner: u2 });
  const m = arrange([n1, n2, n3]);
  assert.ok(m.get(n2).lead && m.get(n3).lead && !m.get(n1).lead);
  const word = w('GUARD BROKEN', 0.1);
  const slow = arrange([n1, n2, n3, word, w('FLANK', 0.3)], { slow: true });
  assert.equal(slow.size, 1); assert.ok(slow.has(word));
  const slowNums = arrange([n1, n2, n3], { slow: true });
  assert.equal(slowNums.size, 1); assert.ok(slowNums.has(n2));
});

test('speech plates are not callouts', () => {
  assert.equal(arrange([w('Morning.', 0.1, { tone: 'say' })]).size, 0);
});

test('a callout steps up clear of a prompt box', () => {
  const y = clearOf(500, 400, 80, 20, [[440, 380, 560, 430]]);
  assert.ok(y + 10 <= 380);
  assert.equal(clearOf(500, 400, 80, 20, [[0, 0, 10, 10]]), 400);
});

test('the renderer draws floaters through the callout channel', () => {
  const src = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(src, /arrange\(G\.floaters/);
  assert.match(src, /clearOf\(/);
});

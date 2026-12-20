import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const { G } = await import('../src/state.js');
const D = await import('../src/deep.js');
const H = await import('../src/weft_host.js');
const { newFighter } = await import('../src/combat.js');
const key = body => `rite key x:\n  ${body}\nend\n`;
function start(seed) {
  mem.clear();
  Object.assign(G, { player: newFighter('player', 0, 0, { id: 'player', name: 'Iris' }), ushers: [], residents: [], ents: [], fx: [], floaters: [], freed: [], raid: null, registrar: null, tempExit: 0, t: 0 });
  G.ents.push(G.player); G.op.slack = 100; G.op.unlocked = true;
  H.initOperator({ hall: {}, sfx() {} });
  D.initDeep({ seed });
}

test('every wall in many saves can be broken with a key written in Weft, and only with the right one', () => {
  const rules = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    start(seed);
    for (let i = 0; i < 5; i++) {
      const w = D.deep.walls[i]; rules.add(i + w.solve);
      const no = H.breakWall(key('give 7')); assert.equal(no.ok, false, `seed ${seed} wall ${i}`);
      D.deep.trace = 0;
      const r = H.breakWall(key(w.solve));
      assert.equal(r.ok, true, `seed ${seed} wall ${i}: ${JSON.stringify(r)}`);
    }
    assert.equal(D.deep.down, 5); assert.ok(H.breakWall(key('give 1')).no);
  }
  assert.ok(rules.size > 200, 'saves differ: ' + rules.size);
});
test('a key that does not run is not a wrong key', () => {
  start(3);
  for (const src of ['', 'rite lock x: give 1 end', 'rite key: give 1 end', 'rite key x:\n give y\nend', 'rite key x: give 1', 'rite key x: wait 1 give 1 end', 'rite key x: while yes: let a = 1 end end']) {
    const r = H.breakWall(src); assert.ok(r.no, JSON.stringify([src, r]));
  }
  assert.equal(D.deep.fails, 0); assert.equal(D.deep.trace, 0);
});
test('every code reads back, and the digits follow one pattern', () => {
  for (let seed = 1; seed < 40; seed++) {
    start(seed); const seen = new Set();
    for (const who of D.WHO) for (const what of D.WHAT) for (const how of D.HOW) {
      const n = D.codeFor(who, what, how), c = D.readCode(n);
      assert.deepEqual([c.who, c.what, c.how, c.hits], [who, what, how, 3]); seen.add(n);
    }
    assert.equal(seen.size, D.WHO.length * D.WHAT.length * D.HOW.length);
    const at = D.deep.dial.order.indexOf('how'), digits = D.HOW.map(h => Number(D.write(D.codeFor('wren', 'pace', h))[at]));
    assert.deepEqual(digits, digits.slice().sort((a, b) => a - b));
  }
});
test('a call changes a person, wears off, and can be kept; walls gate what is open', () => {
  start(9); const p = G.player, host = H.makeHost({ G, hall: {}, fx: {}, unlocked: 'all' });
  const pace = D.codeFor('wren', 'pace', 2), fist = D.codeFor('wren', 'fist', 2), far = D.codeFor('wren', 'pace', 3);
  assert.match(host.verb('poke', [pace]), /PORCH/);
  D.deep.down = 1;
  assert.equal(host.verb('poke', [pace]), true); assert.equal(G.op.slack, 88); assert.equal(D.mod(p, 'pace'), 2);
  assert.match(host.verb('poke', [fist]), /still behind a wall/); assert.match(host.verb('poke', [far]), /still behind/);
  const none = [...Array(1000).keys()].find(n => D.readCode(n).hits === 1);
  assert.match(host.verb('poke', [none]), /1 of 3/); assert.equal(G.op.slack, 88, 'a miss costs no slack');
  for (let i = 0; i < 31; i++) D.updateDeep(1);
  assert.equal(D.mod(p, 'pace'), 1);
  assert.equal(typeof host.verb('keep', [fist]), 'string'); assert.equal(host.verb('keep', [pace]), true); assert.equal(D.mod(p, 'pace'), 2);
  for (let i = 0; i < 90; i++) D.updateDeep(1);
  assert.equal(D.mod(p, 'pace'), 2);
  D.initDeep(); D.wakeDeep(); assert.equal(D.mod(p, 'pace'), 2, 'kept between visits');
  assert.equal(host.verb('drop', [pace]), true); assert.equal(D.mod(p, 'pace'), 1);
  assert.equal(host.verb('spill', [p]), true); assert.equal(D.active().length, 1);
});
test('too much noise: the line is cut, loose calls are swept away, and Lethe acts once', () => {
  start(4); let n = 0; D.initDeep({ seed: 4, traced: () => n++ });
  for (let i = 0; i < 70; i++) D.knock(i);
  assert.equal(n, 1); assert.ok(D.deep.shut > 0); assert.match(D.knock(1).no, /cut/);
  for (let i = 0; i < 26; i++) D.updateDeep(1);
  assert.equal(D.knock(1).no, undefined);
});
test('the shell: expressions, bare verbs, loops, and the key above it', () => {
  start(5); const run = (l, above) => { const o = []; H.shellRun(l, above, t => o.push(t)); return o.join('\n'); };
  assert.equal(run('2 + 3'), '5'); assert.match(run('@wren'), /Iris {2}\.hp/); assert.match(run('knock 5'), /^5 -> \d+$/);
  assert.equal(run('let n = 0 while n < 20: !knock n let n = n + 1 end').split('\n').length, 20);
  assert.equal(run('(&key 4)', key('give x * 2')), '8'); assert.equal(run('1 + 1', 'rite key x: give'), '2');
  assert.equal(run('?reply'), String(D.deep.knocks.at(-1).y)); assert.match(run('zap 5'), /./); assert.match(run('knock "a"'), /wants a number/);
});

// A public deployment (src/env.js PROD): no model server, no learning server, learning kept in localStorage only,
// and no request to localhost or any path the static site does not have. No test here touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { PROD, isLocalHost } = await import(S + 'env.js');
const PB = await import(S + 'mind/playbook.js');
const W = await import(S + 'mind/wren.js');
const F = await import(S + 'mind/fight.js');
const L = await import(S + 'mind/learn.js');
const { MODEL, initModel, ask } = await import(S + 'mind/model.js');

test('development hosts are told apart from a deployment', () => {
  for (const h of ['', 'localhost', '127.0.0.1', '127.0.1.1', '[::1]', '::1', 'game.localhost', 'between.test', 'mac.local', '192.168.1.20', '10.0.0.5', '172.20.1.1', '0.0.0.0'])
    assert.ok(isLocalHost(h), h);
  for (const h of ['between-ticks.vercel.app', 'example.com', '172.32.0.1', '8.8.8.8', 'localhost.example.com'])
    assert.ok(!isLocalHost(h), h);
  assert.equal(PROD, false, 'node and the tests are development');
});

test('the release build bakes PROD on with one line the build script can find', () => {
  const src = readFileSync(new URL('env.js', S), 'utf8');
  assert.equal(src.match(/^const BAKED = null;$/gm)?.length, 1);
});

test('PROD: the model server is never asked, and nothing is sent', async () => {
  const calls = [], was = globalThis.fetch;
  globalThis.fetch = async (...a) => { calls.push(a); return { ok: true, json: async () => ({ available: true }), headers: { get: () => 't' } }; };
  try {
    MODEL.transport = null; MODEL.ready = true;
    assert.equal(await initModel(true), false);
    assert.equal(MODEL.ready, false);
    assert.equal(await ask('talk', {}), null);
    assert.deepEqual(calls, []);
  } finally { globalThis.fetch = was; }
});

const fight = () => ({ fight: 1, secs: 20, guards: 3, beaten: 3, wrenDown: false, shift: false, dmgTaken: 10, dmgDealt: 160, thrown: 30, landed: 25, firstHit: 3, parryHeld: 0, parryFollow: 0,
  tactics: Object.fromEntries(PB.TACTICS.map(t => [t, t === 'parry' ? { uses: 6, hits: 6, punished: 0 } : { uses: 0, hits: 0, punished: 0 }])), wren: Object.fromEntries(W.ACTIONS.map(a => [a, 0])),
  habits: { early: 0, late: 0, left: 0, right: 0, back: 0, counter: 0, kickMid: 0, focusLow: 0 } });

test('PROD: learning is kept in localStorage, taken back on the next visit, and wiped by the reset', async () => {
  const calls = [], was = globalThis.fetch;
  globalThis.fetch = async (...a) => { calls.push(a); return { ok: false }; };
  try {
    L.HALL.transport = null; mem.clear();
    assert.equal(await L.initLearning(true), false, 'nothing kept yet');
    assert.ok(L.HALL.local); assert.equal(L.HALL.ready, false);
    F.FIGHT.learn = true; F.FIGHT.want = PB.defaults(); L.HALL.fights = 0;
    await L.learnFrom(fight());
    const kept = JSON.parse(mem.get(L.KEY));
    assert.equal(kept.fights, 1); assert.ok(kept.playbook.w_parry > PB.defaults().w_parry);
    // The next visit.
    const learned = { ...F.FIGHT.want };
    F.FIGHT.want = PB.defaults(); L.HALL.fights = 0;
    assert.equal(await L.initLearning(true), true);
    assert.deepEqual(F.FIGHT.want, learned); assert.equal(L.HALL.fights, 1);
    // A junk save cannot break anything.
    mem.set(L.KEY, '{"playbook":{"w_parry":"x"},"fights":-3,"wren":{"rows":{"bad":[1]}}}');
    assert.equal(L.loadLocal(), true); assert.equal(F.FIGHT.want.w_parry, PB.defaults().w_parry);
    mem.set(L.KEY, 'not json'); assert.equal(L.loadLocal(), false);
    await L.resetLearning();
    assert.equal(mem.has(L.KEY), false);
    assert.deepEqual(calls, [], 'no request at all');
  } finally { globalThis.fetch = was; L.HALL.local = false; }
});

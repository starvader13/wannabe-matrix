// Batch H merge: a resident the City turns on Iris is a real fight for the lessons (src/lessons.js realFight): no
// lesson begins while one is punching her, and a lesson under way stands aside for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const LN = await import(S + 'lessons.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(10);
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null, rank: 5 });
G.ushers.length = 0;

test('a resident fighting Iris is a real fight; one fighting someone else is not', () => {
  const r = G.residents[0], q = G.residents[1];
  const was = r.act;
  try {
    assert.equal(LN.realFight(), false, 'quiet street');
    r.act = { type: 'fight', other: q };
    assert.equal(LN.realFight(), false, 'a brawl between residents is not hers');
    r.act = { type: 'fight', other: p };
    assert.equal(LN.realFight(), true, 'a resident on her is');
    r.lesson = true;
    assert.equal(LN.realFight(), false, "a lesson's own fighter is not a real fight");
  } finally { r.act = was; delete r.lesson; }
});

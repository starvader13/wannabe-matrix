import { test } from 'node:test';
import assert from 'node:assert/strict';

const S = new URL('../src/', import.meta.url).href;
const state = await import(S + 'state.js');
const { G, emit } = state;
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, switchControl } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;

test('doubt stays a stage 4 idea: a Watcher beaten at stage 3 moves nobody', () => {
  const u = { kind: 'usher', id: 'u-test', x: p.x, y: p.y, alive: true, host: null };
  const near = G.residents.filter(r => !r.bot && !r.kin).slice(0, 3);
  near.forEach((r, k) => { r.x = p.x + 20 + k * 10; r.y = p.y; r.away = false; r.doubt = 0; });
  const lineClear = world.lineClear;
  G.stage = 3; G.floaters.length = 0;
  emit('guardDown', u, p);
  assert.deepEqual(near.map(r => r.doubt), [0, 0, 0]);
  assert.equal(G.floaters.length, 0);
  G.stage = 4;
  emit('guardDown', u, p);
  if (near.some(r => lineClear(r, u))) assert.ok(near.some(r => r.doubt === 1));
});

test('Adrian can be woken again after his stand is lost', () => {
  G.stage = 5; G.stand = null;
  const sol = G.residents.find(r => r.kin);
  assert.ok(sol);
  sol.x = p.x + 20; sol.y = p.y; sol.away = false; sol.awake = false; sol.dazed = false;
  emit('cracked', sol);
  assert.equal(sol.doubt, 3);
  pe.residentMenu(sol);
  const wake = G.dialog.options.find(o => /^Wake them/.test(o.label));
  assert.equal(!!wake.disabled, false, wake.note);
  wake.fn();
  p.channel.done();
  p.channel = null;
  assert.ok(G.stand && G.stand.who === sol);
  ag.resettle(sol);
  assert.equal(sol.doubt, 2, 'put back keeps two marks (the escort rework: a loss costs one mark, not two)');
  assert.equal(G.stand, null);
  sol.doubt = 3; sol.shutT = 0;
  pe.residentMenu(sol);
  const again = G.dialog.options.find(o => /^Wake them/.test(o.label));
  assert.equal(!!again.disabled, false, again.note);
  assert.notEqual(again.note, 'too deep, for now');
  G.dialog = null;
});

test('Tab in the middle of a wake says BROKEN OFF', () => {
  G.stage = 4; G.op.unlocked = true; G.realm = 'sim'; G.control = 'wren'; G.fade = null; G.over = false;
  G.ushers.length = 0; G.registrar = null; G.op.down = 0; p.ko = 0;
  G.ents = G.ents.filter(e => e.kind !== 'usher' && e.kind !== 'registrar');
  const who = G.residents.find(r => !r.bot && !r.kin);
  p.channel = { t: 0, total: 1.4, label: 'Waking', anchor: who, done() {} };
  G.floaters.length = 0;
  switchControl();
  assert.equal(G.control, 'tick');
  assert.equal(p.channel, null);
  assert.ok(G.floaters.some(f => f.text === 'BROKEN OFF'));
  switchControl();
});

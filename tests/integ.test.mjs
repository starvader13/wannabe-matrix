// The three story builds (spine, rescues, climax) put together: the seams between them. Charon's word before the
// Warden waits for the last of the six and cannot strand the story; "freed n/6" counts the six; one clock and one
// café seat for every build; the story flags come back exactly as saved, salvage included.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, updateStory, tickFade, resumeStory } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const pe = await import(S + 'persuade.js');
const { seatOf } = await import(S + 'climax.js');
const SP = await import(S + 'script/spine.js');
const { SLEEPERS, IDS } = await import(S + 'script/rescues.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;

function frame(dt = 1 / 30) {
  G.t += dt;
  if (!G.over) tickFade(dt);
  if (G.over) { /* the end screen */ }
  else if (G.dialog) updateDialog();
  else {
    if (G.realm === 'sim') { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
    updateStory(dt);
  }
  endFrame();
}
const press = code => { pressed.add(code); frame(); };
const six = () => IDS.map(id => G.residents.find(r => r.authored === id));

test('one café seat: four eleven happens at the chair Adrian keeps every afternoon', () => {
  const adrian = G.residents.find(r => r.kin);
  assert.ok(adrian.seat && G.cafeSeat);
  assert.equal(seatOf(adrian), adrian.seat); assert.equal(seatOf(null), G.cafeSeat);
});

test('one clock: ten past, eleven past when pushed, half a minute in the gap, four eleven for good', () => {
  const at = m => m / 60 * 2 * Math.PI, was = G.stage;
  G.stage = 2; G.story.met411 = false; G.gapStop = 0;
  assert.equal(SP.minuteHand(G, 0), at(10));
  G.clockMin = 11; assert.equal(SP.minuteHand(G, 0), at(11)); G.clockMin = 10;
  G.gapStop = 2; assert.equal(SP.minuteHand(G, 0), at(10.5)); G.gapStop = 0;
  G.story.met411 = true; assert.equal(SP.minuteHand(G, 0), at(11));
  delete G.story.met411; G.stage = was;
});

test('"freed n/6" counts the six; anyone else out is welcome but does not count', () => {
  G.realm = 'sim'; G.stage = 4; G.goal = 6; G.dialog = null; G.story.metArgus = true;
  G.freed.push({ name: 'Someone', out: true, id: 'x1' }, { name: 'Another', out: true, id: 'x2' });
  const cass = six()[0]; cass.out = true; G.freed.push(cass);
  assert.equal(pe.freedCount(), 1);
  // One meaning, one label everywhere (Batch B 2026-12-24): the six named, and anyone else beside it as "others".
  assert.match(pe.flow().text, /\(1 of 6 freed · 2 others\)$/);
  frame(); assert.match(G.objective, /1 of 6 freed · 2 others/);
  assert.equal(G.stage, 4, 'one of six is not the district');
});

test("all six out: the last one's words first, then Ruth, then the Warden (even if her dialog is pushed aside)", () => {
  for (const r of six()) if (!r.out) { r.out = true; G.freed.push(r); }
  emit('out', six()[5]);                                      // Mira walks out last: her words are waiting
  frame();
  assert.equal(G.dialog && G.dialog.pages[0], SLEEPERS.mira.out[0][1], 'Mira has her say before Ruth');
  assert.equal(G.stage, 4);
  for (let i = 0; i < 6 && G.dialog && G.dialog.pages[0] !== SP.BEFORE_WARDEN[0]; i++) press('KeyE');
  for (let i = 0; i < 4 && !(G.dialog && G.dialog.speaker === 'Ruth'); i++) frame();
  assert.ok(G.dialog && G.dialog.speaker === 'Ruth'); assert.deepEqual(G.dialog.pages, SP.BEFORE_WARDEN);
  assert.equal(G.stage, 4, 'not yet');
  G.dialog = null;                                            // something else took the screen: her onEnd never ran
  frame();
  assert.equal(G.stage, 5, 'the Warden still comes');
});

test('the story flags come back exactly as saved, and a salvaged save keeps them', () => {
  G.story.inesLie = true; G.story.rescued = ['cass', 'nico']; G.story.filed = true;
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  G.story.stale = 'from a later afternoon';
  const obj = G.story;
  resumeStory(snap);
  assert.equal(G.story, obj, 'the same object');
  assert.equal(G.story.stale, undefined, 'nothing left over from before the resume');
  assert.deepEqual(G.story.rescued, ['cass', 'nico']); assert.equal(G.story.inesLie, true); assert.equal(G.story.filed, true);
  const bad = clean({ v: 999, stage: 5, story: { stayed: 1, eliasPromise: true } });         // a version it cannot read: salvaged
  assert.ok(bad && bad.stage === 5 && bad.rank === 5); assert.deepEqual(bad.story, { stayed: 1, eliasPromise: true });
});

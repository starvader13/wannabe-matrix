// The polish round: Iris sits at her father's table (and the table is solid), the clock-tower choice holds the camera
// on the clock and drops the street to the tower's hum, Lethe's last words run down, Bas stops waiting at the arcade,
// the stutter shows gold seams instead of green code, Charon will not open the choice before the first waking, and a
// hint with no text never stops the frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer, sitIn, standUp } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, updateStory, tickFade } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const climax = await import(S + 'climax.js');
const audio = await import(S + 'audio.js');
const { lateStyle } = await import(S + 'ui/notices.js');
const rescues = await import(S + 'rescues.js');
const { flow } = await import(S + 'persuade.js');
const SP = await import(S + 'script/spine.js');
const L = await import(S + 'script/climax.js');
const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player, T = world.T;
const adrian = () => G.residents.find(r => r.kin);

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
const reset = () => { G.dialog = null; G.fade = null; G.over = null; G.realm = 'sim'; p.away = false; p.channel = null; p.seated = null; p.auto = false; p.ko = 0; p.stun = 0; pressed.clear(); };

test('the café table and both chairs are solid: she walks round the table, not through it', () => {
  reset(); G.stage = 4;
  const seat = G.cafeSeat, solids = ag.cafeSolids(seat);
  assert.equal(solids.length, 3); assert.equal(ag.cafeSolids(seat), solids, 'registered once');
  // Walk straight at the middle of the table from the street side.
  p.x = seat.table.x; p.y = seat.table.y + 40;
  for (let i = 0; i < 40; i++) world.moveEntity(p, 0, -2);
  const reach = 0.3 * T + world.girth(p);
  assert.ok(Math.hypot(p.x - seat.table.x, p.y - seat.table.y) >= reach - 0.5, 'stopped at the table edge');
  // Her own chair is in the way too, while she is not sitting in it.
  p.x = seat.hers.x; p.y = seat.hers.y + 30;
  for (let i = 0; i < 30; i++) world.moveEntity(p, 0, -2);
  assert.ok(Math.hypot(p.x - seat.hers.x, p.y - seat.hers.y) >= 0.17 * T + world.girth(p) - 0.5, 'her chair is solid');
});

test('she sits in her chair facing him, held there for the scene, and any move stands her up once it lets go', () => {
  reset(); G.stage = 4;
  const seat = G.cafeSeat, chair = seat.hersSolid;
  p.x = seat.hers.x - 10; p.y = seat.hers.y + 8;
  sitIn(p, seat.hers, true);
  for (let i = 0; i < 30; i++) { pressed.add('KeyW'); frame(); }
  assert.ok(p.seated, 'locked: a key does not stand her up');
  assert.ok(Math.hypot(p.x - seat.hers.x, p.y - seat.hers.y) < 1, 'settled into the chair');
  assert.ok(Math.abs(p.facing - seat.hers.facing) < 0.05, 'facing across the table');
  assert.ok(chair.off, 'her chair does not push her out while she sits in it');
  p.seated.lock = false; pressed.clear(); frame();
  assert.ok(p.seated, 'nothing pressed: still sitting');
  pressed.add('KeyS'); frame();
  assert.equal(p.seated, null, 'a move stands her up');
  // Her chair turns solid again once she has stepped clear of it, never while she is still inside it.
  assert.ok(chair.off, 'not under her feet');
  p.x = seat.hers.x; p.y = seat.hers.y + 40; pressed.clear(); frame();
  assert.equal(chair.off, false, 'solid again');
  standUp(p);
});

test('four eleven: she sits down across from Adrian, both seated, and both stand when he walks out', () => {
  reset(); G.stage = 6; G.story = {}; G.won = false;
  const a = ag.seatAdrian(), seat = G.cafeSeat;
  for (let i = 0; i < 10; i++) frame();
  assert.ok(a.act.seat && a.act.phase === 'do', 'Adrian sits in his chair (not standing beside it)');
  p.x = seat.hers.x + 2; p.y = seat.hers.y + 8;
  const h = climax.climaxHint(p); assert.equal(h && h.kind, 'sit');
  climax.climaxInteract(h);
  for (let i = 0; i < 70 && !p.seated; i++) frame();
  assert.ok(p.seated && p.seated.lock, 'seated, and held for the scene');
  assert.ok(a.act.seat, 'he stays seated');
  assert.equal(G.hint, null, 'nothing is offered while she sits through it');
  for (let i = 0; i < 200 && !G.dialog; i++) frame();
  assert.ok(G.dialog, 'he speaks');
  for (let i = 0; i < 200 && (G.dialog || !a.awake); i++) { if (G.dialog) { pressed.add('Enter'); } frame(); }
  assert.ok(a.awake, 'he got up and walks out');
  assert.equal(p.seated, null, 'and she stood up with him');
});

test("the stay: Control's autopilot sits her down at the table, and her hands come back with her still sitting", () => {
  reset(); G.stage = 1; G.dreamed = true; G.story = {}; G.oda.hidden = false;
  const seat = G.cafeSeat;
  p.x = seat.hers.x - 6; p.y = seat.hers.y;
  G.hint = { kind: 'oda', ref: G.oda, x: G.oda.x, y: G.oda.y, text: 'E  Talk' }; G.on.interact();
  assert.ok(G.dialog && G.dialog.options, 'the choice');
  G.dialog.options[1].fn();
  for (let i = 0; i < 30 && !p.seated; i++) frame();
  assert.ok(p.seated, 'she is put in the chair');
  for (let i = 0; i < 30 * 22; i++) frame();
  assert.equal(p.auto, false, 'her hands are back');
  assert.ok(p.seated, 'still sitting until she moves');
  pressed.add('KeyD'); frame(); assert.equal(p.seated, null);
  G.oda.hidden = false;
});

test('the clock-tower choice: the camera holds on the clock face, and the street drops to the tower hum (silent-safe)', () => {
  reset(); G.stage = 1; G.dreamed = true; G.story = {}; G.oda.hidden = false;
  const before = audio.busLevels(G);
  G.hint = { kind: 'oda', ref: G.oda, x: G.oda.x, y: G.oda.y, text: 'E  Talk' }; G.on.interact();
  assert.equal(G.dialog.shot, 'clock', 'the choice pages are marked for the clock shot');
  const during = audio.busLevels(G);
  assert.ok(during.amb < before.amb * 0.3 && during.mus < before.mus * 0.3, 'the street bed and the music duck');
  assert.ok(during.hum > 0 && before.hum === 0, 'the tower hum comes up');
  // No sound running (the muted test server, or before the first touch): nothing throws.
  assert.doesNotThrow(() => { audio.updateAudio(1 / 30, []); audio.lateWord(0, 3); });
  G.dialog.options[0].fn();
  assert.equal(G.dialog.shot, 'clock', 'it watches the minute hand move');
  G.dialog = null;
  assert.deepEqual(audio.busLevels(G), before, 'restored after');
  // The camera code respects Calm camera / reduced motion by cutting instead of gliding.
  const r3 = src('render3d.js');
  assert.match(r3, /cam\.shotK = still \? goal :/);
  G.fade = null;
});

test("Control's late words run down: each lower, slower, more spaced and fainter than the last (subtle)", () => {
  const v = [0, 1, 2].map(i => audio.lateVoice(i, 3)), st = [0, 1, 2].map(lateStyle);
  for (let i = 1; i < 3; i++) {
    assert.ok(v[i].rate < v[i - 1].rate && v[i].freq < v[i - 1].freq && v[i].dur > v[i - 1].dur, 'voice word ' + i);
    assert.ok(st[i].spacing > st[i - 1].spacing && st[i].alpha < st[i - 1].alpha, 'subtitle word ' + i);
  }
  assert.equal(v[0].rate, 1); assert.ok(v[2].rate > 0.5, 'slowed, not slurred');
  assert.ok(st[2].alpha >= 0.55 && st[2].spacing <= 4, 'subtle');
  assert.match(src('climax.js'), /words: L\.GAP\.lethe\.slice\(0, n\)/, 'the subtitle carries the words one by one');
  assert.match(src('climax.js'), /lateWord\(n - 1, L\.GAP\.lethe\.length\)/, 'and each word is voiced as it arrives');
});

test('Bas gives up waiting at the arcade after a while away, the rescue stays open, and the objective says where he is', () => {
  reset(); G.stage = 4; G.realm = 'sim'; G.goal = 6; G.stand = null;
  for (const r of G.residents) r.dazed = r.steady = false;               // nobody waiting to be walked out
  const b = rescues.authored('bas'), arc = world.places.arcade[0];
  Object.assign(b, { challenged: true, shown: false, arcade: arc, x: arc.door.x, y: arc.door.y, doubt: 1, stun: 0, basT: 0, basIdle: 0 });
  rescues.updateRescues(0.1);
  assert.match(flow().text, /Bas is waiting at the arcade/);
  // She stays near: he keeps waiting, however long.
  p.x = arc.door.x + 40; p.y = arc.door.y;
  for (let i = 0; i < 100; i++) rescues.updateRescues(1);
  assert.ok(b.challenged, 'still waiting while she is close');
  // She goes off elsewhere: after BAS_WAIT he drifts back to his afternoon.
  p.x = arc.door.x + 2000; p.y = arc.door.y;
  b.basT = 0;
  for (let i = 0; i < rescues.BAS_WAIT + 2; i++) rescues.updateRescues(1);
  assert.equal(b.challenged, false, 'no longer waiting'); assert.ok(b.drifted);
  assert.ok(b.alive && !b.awake && b.doubt === 1, 'the rescue is still there: nothing lost');
  assert.ok(G.feed.some(f => /Bas: "Forget it/.test(f.text)), 'he says so');
  assert.doesNotMatch(flow().text, /waiting at the arcade/);
  // And however it goes, the whole challenge never waits forever.
  Object.assign(b, { challenged: true, arcade: arc, x: arc.door.x + 900, y: arc.door.y, basT: 0, basIdle: 0 });
  p.x = arc.door.x + 10;
  for (let i = 0; i < rescues.BAS_GIVE_UP + 2; i++) rescues.updateRescues(1);
  assert.equal(b.challenged, false, 'stuck on the way there: he gives up too');
});

test('the stutter shows gold seams, never rows of green code', () => {
  const r3 = src('render3d.js'), at = r3.indexOf('// The stutter: bands of the picture slip sideways.');
  const block = r3.slice(at, r3.indexOf('/* ---------- Argus', at));
  assert.ok(at > 0 && block.length > 100);
  assert.doesNotMatch(block, /fillText|GLYPH|Menlo/, 'no text');
  assert.doesNotMatch(block, /40,\s*200,\s*100|110,\s*255,\s*150/, 'no green');
  assert.match(block, /drawImage\(glc/, 'the band slip stays');
  assert.match(block, /rgba\(255,\s*\d+,\s*\d+/, 'gold');
});

test('trees between the camera and Iris thin to a veil (as well as opening the lens hole)', () => {
  const f = src('foliage.js');
  assert.match(f, /CROWN_VEIL \* vSee \* \(1\. - smoothstep/);
  assert.match(f, /export const CROWN_VEIL = 0\.\d+/);
});

test('step 1 before the first waking: Ruth points her to the seam, and no stale objective lingers', () => {
  reset(); G.stage = 1; G.dreamed = false; G.story = {}; G.oda.hidden = false;
  G.objective = 'Something is off  4/4  ·  try: the clock tower';
  G.hint = { kind: 'oda', ref: G.oda, x: G.oda.x, y: G.oda.y, text: 'E  Talk' }; G.on.interact();
  assert.ok(G.dialog && !G.dialog.options, 'no choice yet');
  assert.equal(G.dialog.speaker, 'Ruth'); assert.deepEqual(G.dialog.pages, [SP.SEAM_FIRST]);
  assert.match(SP.SEAM_FIRST, /seam/);
  pressed.add('Enter'); frame(); assert.equal(G.dialog, null);
  frame();
  assert.equal(G.objective, '', 'the step-0 line is gone in the street');
  // In the Hall during the dream, too.
  G.realm = 'real'; G.control = 'wren'; p.away = true; G.objective = 'try: the clock tower';
  frame();
  assert.equal(G.objective, '', 'and in the Hall');
  assert.equal(G.stage, 1);
  // After the dream the choice opens as before.
  reset(); G.stage = 1; G.dreamed = true;
  G.hint = { kind: 'oda', ref: G.oda, x: G.oda.x, y: G.oda.y, text: 'E  Talk' }; G.on.interact();
  assert.ok(G.dialog && G.dialog.options, 'now the choice');
  G.dialog = null;
});

test('a hint with no text never stops the frame', async () => {
  const { field } = await import(S + 'ui/field.js');
  const any = new Proxy(function () {}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : any, apply: () => any, set: () => true });
  G.hint = { kind: 'x', x: p.x, y: p.y };
  reset(); G.hint = { kind: 'x', x: p.x, y: p.y };
  assert.doesNotThrow(() => field(any, 1000, 600, 1, { touch: false, real: false, fg: '#fff' }, 1));
  G.hint = null;
});

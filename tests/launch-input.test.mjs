// Launch audit (2026-12-28): phone and controller handling before the public launch. Each test here failed on the code
// before its fix. The game runs through the real main loop (tools/anim/scene.mjs); the pad is a stand-in for
// navigator.getGamepads, as in tests/pad-scene.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';

let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', getGamepads: () => pads } });
// A browser's storage, so Quit to title can write the story the way a page does (src/checkpoint.js).
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const errors = [];
console.error = (...a) => errors.push(a.map(x => (x && x.stack) || String(x)).join(' '));
const { G, step } = await import('../tools/anim/scene.mjs');
const { device, useDevice } = await import('../src/input.js');
const { pauseNames } = await import('../src/ui/menu.js');
const T = await import('../src/touch.js');
const { setSetting } = await import('../src/settings.js');
const LN = await import('../src/lessons.js');
const { SAVE_KEY } = await import('../src/checkpoint.js');
let reloads = 0;
globalThis.location.reload = () => { reloads++; };                     // Quit to title reloads the page to the title

const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, START: 9, L3: 10, R3: 11, DU: 12, DD: 13, DL: 14, DR: 15 };
const gp = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: 0, connected: true, mapping: 'standard',
  axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
const set = (name, on) => { gp.buttons[B[name]] = { pressed: on, value: +on }; };
const tap = name => { set(name, true); step(); set(name, false); step(); };
const goTo = name => { const i = pauseNames().indexOf(name); assert.ok(i >= 0, name + ' is a row: ' + pauseNames().join(', ')); for (let k = G.menu.sel; k < i; k++) tap('DD'); assert.equal(G.menu.sel, i); };

test("a pad's START opens the pause menu, and from it a pad reaches Skip lesson, Settings, the notes and Quit to title", () => {
  step(); pads = [gp];
  tap('A'); tap('A');                                                      // log in, Teach me as I go
  assert.ok(G.started); assert.equal(device.kind, 'pad');
  for (let i = 0; i < 30; i++) step();
  // The lesson card says "Skip: [START] › Skip lesson" on a pad, and the lessons skip "from the pause menu" for a pad and
  // glass (src/lessons.js). Before: START opened the field notes, and nothing on a pad opened the pause menu at all.
  // A lesson on screen for real, so its Skip row has something to skip. (Its moment is step 4 of the story: any other
  // step ends it at once without a word, src/lessons.js updateLessons.)
  G.stage = 4; LN.LS.mode = 'teach';
  const lesson = LN.startLesson('stand');
  assert.ok(lesson && LN.LS.active === lesson, 'a lesson is running');
  tap('START');
  assert.ok(G.help, 'the game waits');
  assert.equal(G.menu?.screen, 'pause', 'START is the pause menu, as on any console and as the menu button on glass');
  const t0 = G.t; for (let i = 0; i < 5; i++) step(); assert.equal(G.t, t0, 'nothing moves under it');
  for (const row of ['Resume', 'Field notes', 'Settings', 'Quit to title']) assert.ok(pauseNames().includes(row), row);
  assert.ok(pauseNames().includes('Skip this lesson'), 'with a lesson running, its Skip row: ' + pauseNames().join(', '));
  // START again closes it; B too.
  tap('START'); assert.ok(!G.help && !G.menu, 'START closes what it opened');
  tap('START'); tap('B'); assert.ok(!G.help && !G.menu, 'B backs out of it');
  // Skip this lesson, chosen with the pad: the lesson ends, marked skipped, and the game goes on.
  tap('START'); goTo('Skip this lesson'); tap('A');
  assert.equal(LN.LS.active, null, 'the lesson was skipped');
  assert.ok(LN.LS.skipped.has('stand'), 'and marked skipped');
  if (G.menu) tap('B');
  assert.ok(!G.menu && !G.help);
  // Held, START is still the full map (src/ui/map.js), and its release is not also the pause.
  set('START', true); for (let i = 0; i < 40; i++) step();
  assert.equal(G.menu?.screen, 'map', 'held, START opens the map');
  set('START', false); step(); step();
  assert.equal(G.menu?.screen, 'map', 'its release leaves the map up and is not also the pause');
  tap('B'); assert.ok(!G.menu && !G.help, 'B closes the map');
  // Settings, and back.
  tap('START'); goTo('Settings'); tap('A'); assert.equal(G.menu?.screen, 'settings');
  tap('B'); assert.equal(G.menu?.screen, 'pause', 'B goes back to the pause menu');
  // Quit to title asks first (the row arms), then goes: the story is written and the page reloads to the title.
  mem.delete(SAVE_KEY); reloads = 0;
  goTo('Quit to title'); tap('A'); assert.equal(G.menu?.screen, 'pause', 'the first press only arms it');
  assert.equal(reloads, 0, 'nothing happens on the first press');
  tap('A');
  assert.equal(reloads, 1, 'the second reloads the page, which opens on the title');
  assert.ok(!G.menu?.saveFail, 'no save failure');
  assert.ok(!G.menu && !G.help, 'the menu is gone');
  const saved = JSON.parse(mem.get(SAVE_KEY) || 'null');
  assert.ok(saved && typeof saved === 'object', 'the story was written first, so Continue on the title picks it up');
  assert.deepEqual(errors, [], 'no frame threw');
});

// A pad the browser cannot lay out reports its buttons in its own order: the hints would name the wrong ones. Before, it
// was taken as a standard pad without a word.
test('a controller with no standard layout is named once, so a player knows why the buttons do not match', () => {
  const odd = { ...gp, id: 'Generic USB Joystick (Vendor: 0079 Product: 0006)', index: 1, mapping: '', buttons: Array.from({ length: 12 }, () => ({ pressed: false, value: 0 })) };
  pads = [odd];
  assert.ok(G.started);
  const said = () => G.feed.filter(f => /no standard layout/.test(f.text)).length;
  odd.buttons[0] = { pressed: true, value: 1 }; step(); odd.buttons[0] = { pressed: false, value: 0 }; step();
  assert.equal(said(), 1, 'said when it is first used');
  for (let i = 0; i < 30; i++) step();
  assert.equal(said(), 1, 'and only once');
  pads = [gp]; set('A', true); step(); set('A', false); step();
  assert.equal(said(), 1, 'a standard pad says nothing of the kind');
  pads = []; step(); G.padLost = false; step();
});

// The acting side at the common Android width (412 tall: Pixel, Galaxy) and the Plus iPhones (736x414): a 130% cluster
// was short enough to fit under the map, so it was laid out at full size, and its action button reached 8 px into the
// middle of the screen, which stays clear (owner, 2026-12-26).
test('at 732x412 and 736x414, at every button size and for either hand, no button enters the middle of the screen', () => {
  pads = []; useDevice('touch');
  Object.assign(G, { started: true, padLost: false, over: null, help: false, menu: null, dialog: null, code: false, fade: null, realm: 'sim', control: 'wren', watch: null, stage: 4, rank: 4 });
  G.player.hadGun = true; G.player.ammo = 2; G.player.ko = 0; G.hint = { text: 'E  Talk to Ruth', x: 0, y: 0 };
  const bad = [];
  for (const [w, h] of [[732, 412], [736, 414], [568, 320], [667, 375], [844, 390], [932, 430], [1180, 820]]) for (const size of [.9, 1, 1.15, 1.3]) for (const lefty of [false, true]) {
    setSetting('touchSize', size); setSetting('lefty', lefty);
    T.pad.w = w; T.pad.h = h; Object.assign(T.pad.safe, { l: 0, r: 0, t: 0, b: 0 });
    T.layout('play', true);
    assert.ok(T.pad.buttons.some(b => b.id === 'use'), 'the action button is up');
    for (const b of T.pad.buttons) if (!b.pill && Math.abs(b.x - w / 2) - b.r < w * T.MIDDLE - 1e-6) bad.push(`${w}x${h} ${size}${lefty ? ' left-handed' : ''}: ${b.id} by ${(w * T.MIDDLE - Math.abs(b.x - w / 2) + b.r).toFixed(1)} px`);
    for (const b of T.pad.buttons) if (!b.pill && b.r * 2 < 44 - 1e-9) bad.push(`${w}x${h} ${size}: ${b.id} under 44 px`);
  }
  setSetting('touchSize', 1); setSetting('lefty', false);
  assert.deepEqual(bad, []);
});

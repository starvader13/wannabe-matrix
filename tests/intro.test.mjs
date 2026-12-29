// The opening (src/intro.js): when it plays, that it plays once, that skipping or ending it leaves nothing behind, and
// the pause menu's row that plays it again. The game runs through the real main loop and 3D view (tools/anim/scene.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
const store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', getGamepads: () => pads } });

const { G, step, _debug, pressed, keys } = await import('../tools/anim/scene.mjs');
const I = await import('../src/intro.js');
const { pauseNames, openPause } = await import('../src/ui/menu.js');
const { INTRO_ROW, INTRO_LINES } = await import('../src/script/intro.js');

const run = (secs, dt = 1 / 30) => { for (let k = 0; k < secs / dt; k++) step(dt * 1000); };

test('it is off in node, under ?skipintro, for a saved story, in a headless browser and once seen; on for a first visit', () => {
  // The main loop in node never started it (no page: the tests and the smokes).
  assert.ok(!G.intro);
  assert.equal(I.introDue({}), false, 'node: no document.body');
  const page = { page: true, store: { getItem: () => null }, nav: { userAgent: 'Mozilla/5.0 Safari' }, prod: false };
  assert.equal(I.introDue({ ...page, search: '' }), true, 'a first visit');
  assert.equal(I.introDue({ ...page, search: '?skipintro' }), false);
  assert.equal(I.introDue({ ...page, search: '?intro' }), true, 'asked for (screenshots)');
  assert.equal(I.introDue({ ...page, search: '?intro', prod: true, store: { getItem: () => '1' } }), false, 'a deployment ignores ?intro');
  assert.equal(I.introDue({ ...page, search: '', save: true }), false, 'a story under way');
  assert.equal(I.introDue({ ...page, search: '', resume: true }), false);
  assert.equal(I.introDue({ ...page, search: '', nav: { webdriver: true, userAgent: '' } }), false);
  assert.equal(I.introDue({ ...page, search: '', nav: { userAgent: 'Mozilla/5.0 HeadlessChrome/131' } }), false);
  assert.equal(I.introDue({ ...page, search: '', store: { getItem: k => (k === I.INTRO_KEY ? '1' : null) } }), false, 'seen');
  assert.equal(I.introDue({ ...page, search: '', store: { getItem: () => { throw new Error('blocked'); } } }), false);
  assert.equal(I.INTRO_KEY, 'bt.introSeen');
});

test('a first visit plays through, owns the frame without moving the game clock, saves the flag and hands over to the title', () => {
  assert.ok(G.is3d, 'the 3D view is up in the scene harness');
  mem.clear();
  const t0 = G.t, cam = _debug.camera;
  assert.ok(I.startIntro('first'));
  assert.equal(I.startIntro('first'), false, 'never twice at once');
  run(5);
  assert.ok(G.intro && G.intro.t > 4.5, 'it runs on the main loop');
  assert.equal(G.t, t0, "the game's clock stands still under it");
  assert.equal(G.started, false);
  assert.equal(mem.get(I.INTRO_KEY), undefined, 'not counted as seen in the first seconds');
  run(5);
  assert.equal(mem.get(I.INTRO_KEY), '1', 'seen enough: the flag is saved');
  // The Hall: a glimpse, a second and a half, and nothing more.
  const hall = [];
  for (let t = 0; t < I.LENGTH; t += 0.05) { G.intro.t = t; if (I.introView().scene === 'hall') hall.push(t); }
  assert.ok(hall.length * 0.05 <= 2.01 && hall.length * 0.05 >= 1, 'the Hall for 1-2 s: ' + hall.length * 0.05);
  G.intro.t = 45.8; G.intro.last = 45.8; run(0.5);
  assert.ok(G.intro.rate < 0.2, 'the dead second: the street slows to a stop');
  G.intro.t = I.LENGTH - 0.1; G.intro.last = G.intro.t; run(0.3);
  assert.equal(G.intro, null, 'it ends by itself');
  assert.equal(G.started, false, 'onto the title, not into the game');
  assert.ok(cam.fov > 40 && cam.fov < 80, 'the camera has its own lens back: ' + cam.fov);
});

test('the captions are few and short, and the dead second stops the clock one second past', () => {
  assert.ok(INTRO_LINES.length >= 2 && INTRO_LINES.length <= 3);
  for (const [a, b, , line] of INTRO_LINES) { assert.ok(b - a >= 3, line); assert.ok(line.split(' ').length <= 9, line); }
  assert.equal(I.rateAt(10), 1);
  assert.equal(I.rateAt(I.BEATS.freeze[1] + 0.1), 0);
  assert.equal(Math.round(I.dialSeconds(I.BEATS.dead + 2)), 1, 'held one second past twelve');
  assert.ok(Math.round(I.dialSeconds(30)) !== 1);
});

test('holding any key skips it; a tap only lights the hint; Esc skips at once; nothing held reaches the game', () => {
  mem.clear();
  I.startIntro('first');
  run(1);
  const key = (type, code) => I._input[type]({ code, repeat: false, pointerId: 1 });
  key('down', 'KeyW'); run(0.2); key('up', 'KeyW'); run(0.3);
  assert.ok(G.intro, 'a short press does not skip');
  assert.ok(G.intro.lit > 0, 'but it shows the hint');
  key('down', 'KeyW'); keys.add('KeyW'); pressed.add('KeyW');
  run(I.HOLD_SKIP + 0.1);
  assert.equal(G.intro, null, 'held: skipped');
  assert.equal(keys.size, 0, 'the held key is let go');
  assert.equal(pressed.size, 0);
  assert.equal(mem.get(I.INTRO_KEY), '1', 'a skip counts as seen');
  key('up', 'KeyW');
  assert.equal(G.started, false);
  assert.equal(G.realm, 'sim');
  // Esc, from the Hall: back to the City, no filter, no realm change.
  I.startIntro('first', 30.5); run(0.1);
  assert.equal(I.introView().scene, 'hall');
  key('down', 'Escape'); run(0.1);
  assert.equal(G.intro, null);
  assert.equal(G.realm, 'sim');
  step(); step();
  // A pad button held does the same.
  I.startIntro('first'); run(0.3);
  const gp = { connected: true, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  gp.buttons[0] = { pressed: true, value: 1 }; pads = [gp];
  run(I.HOLD_SKIP + 0.2);
  assert.equal(G.intro, null, 'a held pad button skips');
  pads = [];
});

test('Watch the opening: a pause-menu row in the City that plays it and returns to the game where it was', () => {
  pressed.add('Enter'); step(); pressed.add('Enter'); step();        // New game, Teach me as I go
  assert.ok(G.started); run(1);
  const t1 = G.t; step(); assert.ok(G.t > t1, 'the game runs: ' + JSON.stringify({ help: !!G.help, menu: !!G.menu }));
  openPause();
  assert.ok(pauseNames().includes(INTRO_ROW[0]), pauseNames().join(', '));
  const t0 = G.t;
  const p = { x: G.player.x, y: G.player.y };
  G.menu.sel = pauseNames().indexOf(INTRO_ROW[0]);
  pressed.add('Enter'); step();                                       // the row itself, as a player picks it
  assert.ok(G.intro, 'it plays');
  assert.equal(G.intro.mode, 'replay');
  assert.ok(!G.menu && !G.help, 'the menu closed under it');
  run(2);
  assert.equal(G.t, t0, 'the game waits under it');
  G.intro.t = I.REPLAY_END - 0.1; G.intro.last = G.intro.t; run(0.3);
  assert.equal(G.intro, null);
  assert.deepEqual({ x: G.player.x, y: G.player.y }, p, 'Iris where she was');
  step(); step();
  assert.ok(G.t > t0, 'and the game runs on: ' + JSON.stringify({ t: G.t, t0, help: !!G.help, menu: !!G.menu, code: !!G.code, over: !!G.over, paused: G.paused }));
  // Not offered in the Hall.
  G.realm = 'real';
  openPause();
  assert.ok(!pauseNames().includes(INTRO_ROW[0]));
  G.menu = null; G.help = false; G.realm = 'sim';
});

test('people still loading behind the title: the opening waits on the roof shot, then goes on the moment they arrive', () => {
  mem.clear();
  if (G.intro) I.endIntro?.('skip');
  const was = G.peopleWait;
  G.peopleWait = 0.4;                                   // still on their way (src/render3d.js peopleBehind)
  assert.ok(I.startIntro('first'));
  run(20);
  assert.ok(G.intro.t >= I.WAIT_FROM && G.intro.t <= I.WAIT_AT + 1e-6, 'held over the roofs, never into the street: ' + G.intro.t);
  assert.notEqual(I.introView().scene, 'hall');
  G.peopleWait = null;                                  // they are in
  run(2);
  assert.ok(G.intro.t > I.WAIT_AT + 1.5, 'on at full speed: ' + G.intro.t);
  G.intro.t = I.LENGTH - 0.1; G.intro.last = G.intro.t; run(0.3);
  // And it never waits for ever: past WAIT_MAX it goes on regardless.
  G.peopleWait = 0.4; assert.ok(I.startIntro('first')); run(I.WAIT_FROM + I.WAIT_MAX + 2);
  assert.ok(G.intro.t > I.WAIT_AT, 'gave up waiting after WAIT_MAX: ' + G.intro.t);
  G.intro.t = I.LENGTH - 0.1; G.intro.last = G.intro.t; run(0.3);
  G.peopleWait = was;
});

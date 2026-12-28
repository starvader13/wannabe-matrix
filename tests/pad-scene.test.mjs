// The gamepad through the real main loop and the real renderer (tools/anim/scene.mjs): log in, walk, the field notes,
// a conversation, a pad pulled out mid-game. Any frame that throws is caught by the loop and logged, so the log is checked.
import test from 'node:test';
import assert from 'node:assert/strict';

let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', getGamepads: () => pads } });
const errors = [];
console.error = (...a) => errors.push(a.map(x => (x && x.stack) || String(x)).join(' '));
const { G, step, pressed } = await import('../tools/anim/scene.mjs');
const { device, down } = await import('../src/input.js');
const { say } = await import('../src/ui.js');
const { pauseNames } = await import('../src/ui/menu.js');

const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, START: 9, L3: 10, R3: 11, DU: 12, DD: 13, DL: 14, DR: 15 };
const gp = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard',
  axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
const set = (name, on) => { gp.buttons[B[name]] = { pressed: on, value: +on }; };
const tap = name => { set(name, true); step(); set(name, false); step(); };

test('a whole session on the pad: log in, walk, notes, a conversation, and the pad pulled out', () => {
  assert.ok(!G.started);
  step(); pads = [gp];
  tap('A'); assert.ok(!G.started, 'A logs in, and asks how to learn first (Batch D-1)');
  tap('A');
  assert.ok(G.started, 'A again: Teach me as I go');
  assert.equal(device.kind, 'pad'); assert.equal(device.style, 'ps');
  for (let i = 0; i < 30; i++) step();                                      // the street and its strip of hints, drawn with buttons

  // Walk: the stick moves her, the world's clock runs.
  const p = G.player, x0 = p.x, y0 = p.y, t0 = G.t;
  for (const r of G.residents) if (Math.hypot(r.x - p.x, r.y - p.y) < 90) { r.x = r.home.door.x; r.y = r.home.door.y; r.path = null; }   // nobody in her way
  gp.axes[1] = -1; for (let i = 0; i < 40; i++) step(); gp.axes[1] = 0; for (let i = 0; i < 20; i++) step();
  assert.ok(Math.hypot(p.x - x0, p.y - y0) > 20, 'she walked ' + errors.join('\n').slice(0, 1500));
  assert.ok(G.t > t0);
  // The right stick turns the camera (and with it, which way "up" walks).
  const yaw = G.camYaw; gp.axes[2] = 1; for (let i = 0; i < 20; i++) step(); gp.axes[2] = 0; step();
  assert.ok(Math.abs(G.camYaw - yaw) > .3, 'the camera turned');

  // Start opens the pause menu (the game waits), as on any console (launch audit 2026-12-28); its Field notes row opens the
  // notes, where the bumper turns the page, Y is the calm camera and B closes.
  G.stage = 4; G.op.unlocked = true; G.rank = 2;
  tap('START'); assert.ok(G.help); assert.equal(G.menu?.screen, 'pause');
  for (let i = pauseNames().indexOf('Field notes'); i > 0; i--) tap('DD');
  tap('A'); assert.ok(G.help && !G.menu, 'the Field notes row');
  const held = G.t; for (let i = 0; i < 5; i++) step(); assert.equal(G.t, held);
  tap('RB'); assert.equal(G.notesPage, 1);
  tap('LB'); assert.equal(G.notesPage, 0);
  const calm = !!G.calm; tap('Y'); assert.equal(!!G.calm, !calm); tap('Y'); assert.equal(!!G.calm, calm);
  tap('B'); assert.ok(!G.help);
  tap('START'); assert.ok(G.help); tap('START'); assert.ok(!G.help, 'Start closes what it opened');

  // A conversation with a choice at the end.
  let chose = null, ended = false;
  say('Ruth', ['First.', 'Second.'], () => { ended = true; });
  step(); tap('A'); assert.equal(G.dialog.idx, 1);
  tap('A'); assert.ok(ended && !G.dialog);
  G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages: ['Well?'], options: [{ label: 'Yes', fn: () => { chose = 'yes'; G.dialog = null; } }, { label: 'No', fn: () => { chose = 'no'; G.dialog = null; } }] };
  step(); tap('DD'); assert.equal(G.dialog.sel, 1);
  for (let i = 0; i < 30; i++) step();                                      // half a second on the clock
  tap('A'); assert.equal(chose, 'no');

  // Pulled out mid-sprint.
  gp.axes[1] = -1; set('RT', true); for (let i = 0; i < 10; i++) step();
  assert.ok(down('ShiftLeft'));
  pads = [];
  step();
  assert.ok(G.padLost && !down('ShiftLeft'));
  const t1 = G.t, at = [p.x, p.y];
  for (let i = 0; i < 30; i++) assert.equal(step(), 1, 'the picture is still drawn');
  assert.equal(G.t, t1); assert.deepEqual([p.x, p.y], at, 'and nothing moves under the notice');
  // Back in: one press carries on, and that press is not a dodge.
  gp.axes[1] = 0; set('RT', false); pads = [gp]; step(); assert.ok(G.padLost);
  set('A', true); step(); assert.ok(!G.padLost); step(); set('A', false); step();
  assert.ok(!p.dodge, 'the button that said "carry on" did not also dodge');
  for (let i = 0; i < 10; i++) step();
  assert.ok(G.t > t1);
  // Or carry on at the keyboard.
  pads = []; step(); assert.ok(G.padLost);
  pressed.add('KeyW'); step(); assert.ok(!G.padLost);
  for (let i = 0; i < 5; i++) step();

  assert.deepEqual(errors, [], 'no frame threw');
});

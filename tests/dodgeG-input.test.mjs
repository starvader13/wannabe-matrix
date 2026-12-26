// Space is the dodge and the run (owner, 2026-12-26): pressed, she dodges at once; held, she runs on out of it; let go,
// the run ends; pressed again, a fresh dodge. Shift still runs. The pad's A and the Dodge button on glass hold Space, so
// they do the same; the trigger and the stick past its ring still run. An early press is still kept (DODGE_BUFFER).
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => pads } });

const { G } = await import('../src/state.js');
const { keys, pressed, endFrame, addSource, hold, RUN_HOLD, runHeld, spaceRun } = await import('../src/input.js');
const { makePlayer, updatePlayer, DODGE_BUFFER, canSprint } = await import('../src/player.js');
const { pollPad, resetPad } = await import('../src/pad.js');
const { DODGE } = await import('../src/traversal.js');
const { things } = await import('../src/things.js');
const { cars } = await import('../src/traffic.js');
const { tiles, clearSolids, BUILD } = await import('../src/world.js');

function street(over = {}) {
  keys.clear(); pressed.clear(); hold.space = 0; things.length = cars.length = 0; tiles.fill(0); clearSolids();
  pads = []; resetPad();
  const p = makePlayer(971, 600);
  Object.assign(G, { started: true, realm: 'sim', control: 'wren', is3d: true, moveYaw: Math.PI/2, camYaw: Math.PI/2, stage: 3, rank: 3,
    player: p, ents: [p], ushers: [], slow: false, hitstop: 0, hold: 0, floaters: [], fx: [], feed: [], dialog: null, help: false, code: false,
    fade: null, over: null, padLost: false, t: 10 }, over);
  return p;
}
// (Each frame she is put back where she started: a long run must not reach the edge of the map and stop.)
const frame = (fps = 60) => { if (!G.player.roof) { G.player.x = 971; G.player.y = 600; } updatePlayer(1/fps); endFrame(); };
// A key going down this frame, as the page reports it (pressed once, held after).
const keyDown = code => { keys.add(code); pressed.add(code); };
const speed = p => Math.hypot(p.vx, p.vy);
// Settle a run on the street (W held) at a given pace.
function jog(p, fps) { keys.add('KeyW'); for (let i = 0; i < fps; i++) frame(fps); assert.ok(Math.abs(speed(p) - 86.8) < .01, 'a jog'); }

test('a press of Space dodges on that very frame: nothing waits to tell a tap from a hold', () => {
  for (const fps of [30, 60, 144]) {
    const p = street();
    keyDown('Space'); frame(fps);
    assert.ok(p.dodge && !p.dodge.leap, fps + ' Hz: dodging on the press');
    assert.ok(!runHeld(), 'and not yet a run');
  }
});

test('a tap is a dodge and only a dodge; held, she runs on out of it; let go, the run ends', () => {
  for (const fps of [30, 60, 120]) {
    // Tapped: one dodge, then the jog she had.
    let p = street(); jog(p, fps);
    keyDown('Space'); frame(fps); keys.delete('Space');
    assert.ok(p.dodge);
    for (let i = 0; i < fps; i++) frame(fps);
    assert.ok(!p.dodge && !runHeld() && Math.abs(speed(p) - 86.8) < .01, fps + ' Hz: a tap leaves her jogging');
    // Held: the dodge, then the run, which builds to the sprint as Shift's does.
    p = street(); jog(p, fps);
    keyDown('Space'); frame(fps);
    assert.ok(p.dodge);
    let ranAt = null;
    for (let i = 1; i <= 2*fps; i++) { frame(fps); if (ranAt == null && runHeld()) ranAt = i/fps; }
    assert.ok(ranAt != null && Math.abs(ranAt + 1/fps - RUN_HOLD) <= 1/fps + 1e-9, fps + ' Hz: the run takes over a fifth of a second in (at ' + ranAt + ')');
    assert.ok(RUN_HOLD >= DODGE - 1e-9, 'never before the dodge has had its own clock');
    assert.ok(Math.abs(speed(p) - 140) < .01, fps + ' Hz: held, the run is the full sprint');
    // Let go: the run eases back to the jog (no step in speed), and there is no dodge on the release.
    keys.delete('Space');
    let drop = 0;
    for (let i = 0; i < fps; i++) { const was = speed(p); frame(fps); drop = Math.max(drop, (was - speed(p))*fps); assert.ok(!p.dodge, 'letting go is not a dodge'); }
    assert.ok(Math.abs(speed(p) - 86.8) < .01 && drop < 200, fps + ' Hz: let go, back to the jog');
  }
});

test('pressed again while running, it is a fresh dodge (and held, the run comes straight back)', () => {
  const fps = 60, p = street(); jog(p, fps);
  keyDown('Space'); for (let i = 0; i < 1.5*fps; i++) frame(fps);
  assert.ok(runHeld() && Math.abs(speed(p) - 140) < .01);
  keys.delete('Space'); frame(fps); frame(fps);
  assert.ok(!runHeld(), 'released');
  while (p.dodgeCd > 0) frame(fps);
  keyDown('Space'); frame(fps);
  assert.ok(p.dodge && !runHeld(), 'a new press while running dodges at once');
  // Out of it at a run's pace: the dodge carries the pace she went in with.
  for (let i = 0; i < Math.ceil(DODGE*fps) + 1; i++) frame(fps);
  assert.ok(!p.dodge && speed(p) > 120, 'out of the dodge still running: ' + speed(p).toFixed(1));
  for (let i = 0; i < 1.5*fps; i++) frame(fps);
  assert.ok(runHeld() && Math.abs(speed(p) - 140) < .01, 'and held, the run again');
});

test('held standing still: a dodge, then she stands (no run without a way to go)', () => {
  const fps = 60, p = street();
  keyDown('Space'); frame(fps);
  assert.ok(p.dodge);
  for (let i = 0; i < fps; i++) frame(fps);
  assert.ok(runHeld(), 'the key still says run');
  assert.ok(!p.dodge && speed(p) < 1e-6 && !p.moving, 'but she stands');
  // Only the one dodge, however long it is held.
  let dodges = 0;
  for (let i = 0; i < 2*fps; i++) { const was = p.dodge; frame(fps); if (p.dodge && !was) dodges++; }
  assert.equal(dodges, 0);
});

test('Shift still runs, on its own and alongside Space', () => {
  for (const fps of [30, 60]) {
    const p = street(); jog(p, fps);
    keys.add('ShiftLeft');
    for (let i = 0; i < 1.5*fps; i++) frame(fps);
    assert.ok(runHeld() && !spaceRun() && Math.abs(speed(p) - 140) < .01, fps + ' Hz: Shift is the sprint');
    assert.ok(!p.dodge, 'Shift never dodges');
    // A tap of Space on a Shift run: a dodge, and the run goes on.
    keyDown('Space'); frame(fps); keys.delete('Space');
    assert.ok(p.dodge && runHeld());
    for (let i = 0; i < fps; i++) frame(fps);
    assert.ok(Math.abs(speed(p) - 140) < .01);
  }
});

test('an early press is still kept for DODGE_BUFFER and fires the moment it can', () => {
  const fps = 60, p = street();
  keyDown('Space'); frame(fps); keys.delete('Space');
  const first = p.dodge;
  assert.ok(first);
  // Through the dodge and into its cooldown, a second press: not lost, and not fired early either.
  while (p.dodge || p.dodgeCd > DODGE_BUFFER*.6) frame(fps);
  assert.ok(p.dodgeCd > 0 && p.dodgeCd < DODGE_BUFFER, 'pressing just before the cooldown runs out');
  keyDown('Space'); frame(fps); keys.delete('Space');
  assert.ok(!p.dodge && p.dodgeBuf > 0, 'kept');
  let n = 0;
  while (!p.dodge && n < fps) { frame(fps); n++; }
  assert.ok(p.dodge && p.dodge !== first && n/fps <= DODGE_BUFFER, 'fired as soon as it could, ' + n + ' frames later');
  // Held through that wait, it is the run as well.
  p.dodge = null;
});

test('the stamina rule holds for the Space run: winded, held Space jogs until let go and held again', () => {
  const fps = 60, p = street(); jog(p, fps);
  keyDown('Space');
  let n = 0;
  while (!p.winded && n < 20*fps) { frame(fps); n++; }
  assert.ok(p.winded && n/fps > 6 && n/fps < 8.5, 'ran dry after ' + (n/fps).toFixed(2) + ' s');
  for (let i = 0; i < 3*fps; i++) frame(fps);
  assert.ok(!canSprint(p) && speed(p) < 90, 'still held: a jog');
  keys.delete('Space'); for (let i = 0; i < 6*fps; i++) frame(fps);
  assert.ok(!p.winded);
  keyDown('Space'); for (let i = 0; i < 1.5*fps; i++) frame(fps);
  assert.ok(Math.abs(speed(p) - 140) < .01, 'a fresh hold is the sprint again');
});

test('on the roofs a tap of Space leaps now and a hold is the run (which takes the gold ring itself)', () => {
  const fps = 60, roof = () => { const p = street(); tiles.fill(BUILD); p.roof = true; p.roofHeight = 3; return p; };
  // A press with nothing held after it (a pad or a finger tapping inside one frame): the leap at once.
  let p = roof();
  pressed.add('Space'); frame(fps);
  assert.ok(p.dodge?.leap, 'a tap inside one frame leaps');
  // A real key, down then up within RUN_HOLD: held back while it might be a hold, then the leap on the release.
  p = roof();
  keyDown('Space'); frame(fps);
  assert.ok(!p.dodge && p.roofTap, 'held back while it might be a hold');
  keys.delete('Space'); frame(fps);
  assert.ok(!p.roofTap && p.dodge?.leap, 'let go quickly: the leap');
  // Held past RUN_HOLD: no leap; it is the run.
  p = roof();
  keyDown('Space');
  for (let i = 0; i < fps/2; i++) { frame(fps); assert.ok(!p.dodge, 'no leap while held'); }
  assert.ok(!p.roofTap && runHeld() && p.roof, 'held: the run');
  keys.delete('Space');
  for (let i = 0; i < 5; i++) { frame(fps); assert.ok(!p.dodge, 'and letting go of a run is not a leap'); }
});

// A pad: A is held Space, so tap A dodges and hold A runs; the trigger still runs by itself.
const BUTTON = { A: 0, RT: 7 };
function gamepad() {
  return { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: () => Promise.resolve('complete') } };
}
let clock = 1000;
const padFrame = (fps = 60) => { clock += 1000/fps; pollPad(clock); G.player.x = 971; G.player.y = 600; updatePlayer(1/fps); endFrame(); };
const set = (gp, name, on) => { gp.buttons[BUTTON[name]] = { pressed: on, value: on ? 1 : 0 }; };

test('pad: tap A dodges, hold A runs on out of the dodge, let go stops; RT still runs', () => {
  const fps = 60, p = street(), gp = gamepad(); pads = [gp];
  gp.axes[1] = -1;                                       // the stick pushed fully ahead
  for (let i = 0; i < fps; i++) padFrame(fps);
  assert.ok(Math.abs(speed(p) - 86.8) < 1, 'a jog on the stick: ' + speed(p));
  set(gp, 'A', true); padFrame(fps);
  assert.ok(p.dodge, 'A pressed: the dodge, at once');
  for (let i = 0; i < 1.5*fps; i++) padFrame(fps);
  assert.ok(runHeld() && Math.abs(speed(p) - 140) < 1, 'A held: the run');
  set(gp, 'A', false);
  for (let i = 0; i < fps; i++) { padFrame(fps); assert.ok(!p.dodge); }
  assert.ok(!runHeld() && Math.abs(speed(p) - 86.8) < 1, 'let go: the jog');
  // A quick tap: a dodge, no run.
  set(gp, 'A', true); padFrame(fps); set(gp, 'A', false);
  assert.ok(p.dodge);
  for (let i = 0; i < fps; i++) padFrame(fps);
  assert.ok(!runHeld() && Math.abs(speed(p) - 86.8) < 1);
  // The trigger.
  set(gp, 'RT', true);
  for (let i = 0; i < 1.5*fps; i++) padFrame(fps);
  assert.ok(runHeld() && !spaceRun() && Math.abs(speed(p) - 140) < 1 && !p.dodge, 'RT: the run, never a dodge');
  set(gp, 'RT', false); pads = [];
});

test('touch (and any other device): the Dodge button holds Space, so tap dodges and hold runs; Shift from the stick still runs', () => {
  const fps = 60, p = street(), finger = addSource('dodgeG-finger');
  keys.add('KeyW');
  for (let i = 0; i < fps; i++) frame(fps);
  finger.press('Space'); frame(fps);
  assert.ok(p.dodge, 'the button down: a dodge at once');
  for (let i = 0; i < 1.5*fps; i++) frame(fps);
  assert.ok(runHeld() && Math.abs(speed(p) - 140) < .01, 'held: the run');
  finger.release('Space');
  for (let i = 0; i < fps; i++) frame(fps);
  assert.ok(!runHeld() && Math.abs(speed(p) - 86.8) < .01, 'lifted: the jog');
  // The stick past its ring holds Shift (src/touch.js): the run without a dodge.
  finger.press('ShiftLeft'); for (let i = 0; i < 1.5*fps; i++) frame(fps);
  assert.ok(runHeld() && !p.dodge && Math.abs(speed(p) - 140) < .01);
  finger.clear();
});

test('losing the window forgets a held Space: no run carries on alone', () => {
  const p = street();
  keyDown('Space');
  for (let i = 0; i < 30; i++) frame(60);
  assert.ok(runHeld());
  keys.clear(); frame(60);
  assert.ok(!runHeld() && hold.space === 0);
  assert.ok(p);
});

// Review fixes (2026-12-26).
const { holdTick } = await import('../src/input.js');
const { resetAction } = await import('../src/player.js');

test('under fire a roof press leaps on the press itself (the save is never a tap late)', () => {
  const fps = 60, p = street(); tiles.fill(BUILD); p.roof = true; p.roofHeight = 3;
  const u = { kind: 'usher', alive: true, x: p.x + 30, y: p.y, r: 11, target: p, stun: 0, hp: 50, atk: { phase: 'windup', kind: 'npc', t: 0 }, kx: 0, ky: 0 };
  u.roof = true; G.ents.push(u);
  keyDown('Space'); frame(fps);
  assert.ok(p.dodge?.leap && !p.roofTap, 'leapt on the press, Space still held');
});

test('a hold counts only from a press seen in play: release and re-press while the game was away is not a run', () => {
  const p = street(); jog(p, 60);
  keyDown('Space'); for (let i = 0; i < 30; i++) frame(60);
  assert.ok(runHeld());
  // A dialog comes up (no play): Space is let go and pressed again to close it, still held as play comes back.
  for (let i = 0; i < 5; i++) { holdTick(1/60, 'off'); endFrame(); }
  keys.delete('Space'); holdTick(1/60, 'off'); endFrame();
  keyDown('Space'); holdTick(1/60, 'off'); endFrame();       // the press that closed it was the dialog's
  frame(60);
  assert.ok(!runHeld() && hold.space === 0, 'first frame back: not a run');
  for (let i = 0; i < 30; i++) frame(60);
  assert.ok(!runHeld(), 'and the held key never becomes one without a fresh press');
  // A hit-pause keeps a held run held, and counts nothing.
  keys.delete('Space'); frame(60); keyDown('Space'); for (let i = 0; i < 20; i++) frame(60);
  const held = hold.space;
  assert.ok(runHeld());
  for (let i = 0; i < 6; i++) holdTick(1/60, 'hold');           // (main.js: no endFrame in a hit-pause)
  assert.equal(hold.space, held);
  endFrame(); frame(60);
  assert.ok(runHeld(), 'held through the pause: still the run');
});

test('a fresh press always restarts the count, and the count is in the seconds it is given (real time)', () => {
  street();
  keyDown('Space'); holdTick(.1); endFrame();
  holdTick(.08); endFrame();
  assert.ok(!spaceRun() && Math.abs(hold.space - .18) < 1e-9);
  holdTick(.03); endFrame();
  assert.ok(spaceRun());
  pressed.add('Space'); holdTick(.01); endFrame();               // pressed again (the key never seen up: a pad, a finger)
  assert.ok(!spaceRun() && Math.abs(hold.space - .01) < 1e-9);
});

test('a roof press left waiting is forgotten: a reset, a lost window, or waiting too long never leaps later', async () => {
  const fps = 60, roof = () => { const p = street(); tiles.fill(BUILD); p.roof = true; p.roofHeight = 3; return p; };
  let p = roof();
  keyDown('Space'); frame(fps); assert.ok(p.roofTap);
  resetAction(p); p.roof = true; keys.delete('Space'); frame(fps);
  assert.ok(!p.dodge && !p.roofTap, 'reset: forgotten');
  p = roof();
  keyDown('Space'); frame(fps); assert.ok(p.roofTap);
  p.roofTap -= 1000;                                            // (as if play was away for a second: playing Max, a pause)
  keys.delete('Space'); frame(fps);
  assert.ok(!p.dodge && !p.roofTap, 'stale: forgotten');
});

test('the winded tip never asks for a fresh hold of Space (that would start with a dodge)', () => {
  const fps = 60, p = street(); jog(p, fps);
  keys.add('ShiftLeft'); p.stamina = 2;
  let n = 0; while (!p.winded && n < 120) { frame(fps); n++; }
  n = 0; while (p.winded && n < 900) { frame(fps); n++; }
  const tip = G.feed.map(f => f.text).find(t => /Breath back/.test(t));
  if (tip) assert.ok(!/\{run\}|press|hold/i.test(tip), tip);
});

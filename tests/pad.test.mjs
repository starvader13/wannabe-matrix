// The gamepad: its dead zone and curves, what each button presses in each place, hints that follow the device in hand,
// pads that come and go mid-game, menus, and rumble. No pad is needed: navigator.getGamepads is a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
// The page's listeners, so a key or a blur can be sent by hand.
const listeners = {};
globalThis.addEventListener = (name, f) => { (listeners[name] ||= []).push(f); };
globalThis.document = { addEventListener: (name, f) => { (listeners[name] ||= []).push(f); }, pointerLockElement: null };
const send = (name, e = {}) => (listeners[name] || []).forEach(f => f(e));
// The pads the browser would report.
let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => pads } });

const { G } = await import('../src/state.js');
const { initInput, keys, pressed, look, hit, down, endFrame, moveAxes, device, useDevice, addSource, steering, steeringAhead, LOOK_X } = await import('../src/input.js');
const { forgetSettings } = await import('../src/settings.js');
const { PAD, radial, pollPad, initPad, resetPad, padState, context, rumble } = await import('../src/pad.js');
const { keyed, spoken, GLYPH, PROMPTS, padStyle, hasGlyph, onPad } = await import('../src/prompts.js');
const { makePlayer, updatePlayer } = await import('../src/player.js');
const { tiles, clearSolids } = await import('../src/world.js');
const { things } = await import('../src/things.js');
const { cars } = await import('../src/traffic.js');
const { updateDialog } = await import('../src/ui.js');
const { controls } = await import('../src/ui/notices.js');
const { measure, text, wrap } = await import('../src/ui/paint.js');
const { actionCue } = await import('../src/ui/action.js');

initInput({ addEventListener: globalThis.addEventListener }, null);
initPad(null);

const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, START: 9, L3: 10, R3: 11, DU: 12, DD: 13, DL: 14, DR: 15 };
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', PS = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
function pad(id = XBOX, index = 0) {
  const buzz = [];
  return { id, index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buzz,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: { playEffect: (kind, o) => { buzz.push({ kind, ...o }); return Promise.resolve('complete'); } } };
}
const push = (gp, name, v = 1) => { gp.buttons[B[name]] = { pressed: v > .5, value: v }; };
const lift = (gp, name) => push(gp, name, 0);
let clock = 1000;
// One frame of the pad, 1/60 s on. Returns what was pressed in it; the frame is then closed like the game closes it.
function poll(n = 1) { let got; for (let i = 0; i < n; i++) { if (i) endFrame(); clock += 1000 / 60; pollPad(clock); got = new Set(pressed); } return got; }
const tap = (gp, name) => { push(gp, name); const got = poll(); endFrame(); lift(gp, name); poll(); const after = new Set(pressed); endFrame(); return new Set([...got, ...after]); };

function street(over = {}) {
  keys.clear(); pressed.clear(); pads = []; resetPad(); useDevice('keys', 'xbox');
  things.length = cars.length = 0; tiles.fill(0); clearSolids(); mem.clear(); forgetSettings();
  const p = makePlayer(971, 600);
  Object.assign(G, { started: true, is3d: true, moveYaw: -Math.PI / 2, camYaw: -Math.PI / 2, stage: 3, rank: 3, realm: 'sim', control: 'wren',
    player: p, ents: [p], ushers: [], slow: false, hitstop: 0, hold: 0, floaters: [], fx: [], feed: [], dialog: null, help: false, code: false, over: null,
    fade: null, calm: false, padLost: false, t: 10 }, over);
  look.dx = look.dy = 0;
  const gp = pad(over.id); pads = [gp];
  return { p, gp };
}

/* ---------- the stick ---------- */

test('the dead zone is round: slack is ignored, the rest is stretched to the full range, direction is kept', () => {
  assert.deepEqual(radial(.1, .1, .16), { x: 0, y: 0, len: 0 });           // inside, on a diagonal too
  assert.equal(radial(.16, 0, .16).len, 0);                                 // the edge itself is still rest
  assert.equal(radial(0, 0, .16).len, 0);
  assert.equal(radial(NaN, 0, .16).len, 0);                                 // a broken reading is rest, not a runaway
  const just = radial(.17, 0, .16);
  assert.ok(just.len > 0 && just.len < .02, 'no jump at the edge of the dead zone');
  assert.ok(Math.abs(radial(.555, 0, .16, .95).len - .5) < 1e-9);          // halfway between dead and outer is half
  assert.equal(radial(.95, 0, .16, .95).len, 1);                            // full before the rim
  assert.equal(radial(1, 1, .16, .95).len, 1);                              // never more than full, even in a corner
  // A square-gate diagonal is as long as a straight push, and keeps its angle.
  const d = radial(.5, -.5, .16);
  assert.ok(Math.abs(d.x + d.y) < 1e-12 && Math.abs(Math.hypot(d.x, d.y) - d.len) < 1e-12);
  // A per-axis dead zone would swallow this: a strong push with a small sideways lean keeps the lean.
  const lean = radial(.8, .1, .16);
  assert.ok(lean.y > 0 && Math.abs(Math.atan2(lean.y, lean.x) - Math.atan2(.1, .8)) < 1e-12);
  // The curve bends the length only: gentler near the centre, the same at the rim.
  assert.ok(radial(.5, 0, .16, .95, 2).len < radial(.5, 0, .16, .95, 1).len);
  assert.equal(radial(.95, 0, .16, .95, 2).len, 1);
});

test('the left stick moves her relative to the camera, and how far it is pushed sets her pace', () => {
  const { p, gp } = street();
  poll();
  assert.deepEqual(moveAxes(), { mx: 0, my: 0, amt: 0 });
  assert.ok(!steering());
  gp.axes[0] = .08; gp.axes[1] = -.1; poll();                               // drift: nothing
  assert.equal(moveAxes().amt, 0);
  assert.equal(device.kind, 'keys', 'drift alone does not claim the hints');
  // Up on the stick is away from the camera, exactly as W is.
  keys.add('KeyW'); const w = moveAxes(); keys.clear();
  gp.axes[0] = 0; gp.axes[1] = -1; poll();
  const up = moveAxes();
  assert.ok(Math.abs(up.mx - w.mx) < 1e-9 && Math.abs(up.my - w.my) < 1e-9 && up.amt === 1);
  assert.ok(steering() && steeringAhead());
  gp.axes[0] = 1; gp.axes[1] = 0; poll();
  keys.add('KeyD'); const dKey = moveAxes(); keys.clear();
  const right = moveAxes();
  assert.ok(Math.abs(right.mx - dKey.mx) < 1e-9 && Math.abs(right.my - dKey.my) < 1e-9);
  assert.ok(!steeringAhead());
  // Pace: a light push walks, a full push jogs, with every speed in between and never faster than the keys.
  const pace = push => {
    const s = street(); tap(s.gp, 'B'); s.gp.axes[1] = -push;            // a pad is taken up by its first firm touch
    for (let i = 0; i < 90; i++) { poll(); updatePlayer(1 / 60); endFrame(); }
    return Math.hypot(s.p.vx, s.p.vy);
  };
  const light = pace(.3), half = pace(.55), full = pace(1);
  const s = street(); keys.add('KeyW'); for (let i = 0; i < 90; i++) { updatePlayer(1 / 60); endFrame(); }
  const jog = Math.hypot(s.p.vx, s.p.vy);
  keys.add('KeyC'); for (let i = 0; i < 90; i++) { updatePlayer(1 / 60); endFrame(); }
  const walk = Math.hypot(s.p.vx, s.p.vy); keys.clear();
  assert.ok(Math.abs(full - jog) < 1e-6, `full stick ${full} is the keyboard jog ${jog}`);
  assert.ok(light < half && half < full, `${light} < ${half} < ${full}`);
  assert.ok(light > walk * .95 && light < walk * 1.35, `a light push ${light} is about the C walk ${walk}`);
  // The keyboard wins while a key is down (no double speed, no fight between the two).
  const k = street(); k.gp.axes[0] = 1; poll(); keys.add('KeyW');
  const both = moveAxes(); keys.clear();
  assert.ok(Math.abs(Math.hypot(both.mx, both.my) - 1) < 1e-9 && both.amt === 1);
});

test('sprint: the right trigger while held (with travel to spare), or the stick clicked in until she stops', () => {
  const { p, gp } = street();
  gp.axes[1] = -1;
  // Changed on purpose (market research, run9): an analog trigger counts at .12 of its travel, not .4.
  push(gp, 'RT', .08); poll(); assert.ok(!down('ShiftLeft'), 'a resting finger is not a sprint');
  push(gp, 'RT', PAD.trigger + .03); poll(); assert.ok(down('ShiftLeft'));
  push(gp, 'RT', .09); poll(); assert.ok(down('ShiftLeft'), 'it lets go lower than it catches, so it cannot flutter');
  push(gp, 'RT', .05); poll(); assert.ok(!down('ShiftLeft'));
  // Held, it is the same sprint the keyboard has: faster than the jog, and it spends breath.
  push(gp, 'RT', 1);
  for (let i = 0; i < 150; i++) { poll(); updatePlayer(1 / 60); endFrame(); }
  assert.ok(Math.hypot(p.vx, p.vy) > p.speed * .9 && p.stamina < 100);
  lift(gp, 'RT'); poll(); endFrame();
  // L3: one click latches it; it stays through the run and ends when the stick comes to rest.
  push(gp, 'L3'); poll(); endFrame(); lift(gp, 'L3'); poll(); endFrame();
  assert.ok(down('ShiftLeft') && padState().latch);
  poll(30); assert.ok(down('ShiftLeft'));
  gp.axes[1] = 0; poll(5); assert.ok(down('ShiftLeft'), 'a flick through the centre does not drop it');
  poll(20); assert.ok(!down('ShiftLeft') && !padState().latch);
  // A second click switches it off again.
  gp.axes[1] = -1; tap(gp, 'L3'); assert.ok(down('ShiftLeft')); tap(gp, 'L3'); assert.ok(!down('ShiftLeft'));
});

test('winded on the pad: the trigger must be let go and squeezed again; the stick-click latch lets go', () => {
  const { p, gp } = street();
  const run = n => { for (let i = 0; i < n; i++) { poll(); updatePlayer(1 / 60); endFrame(); } };
  const fast = () => Math.hypot(p.vx, p.vy) > p.speed * .95;
  gp.axes[1] = -1; push(gp, 'RT', 1);
  p.stamina = 3; run(60);
  assert.ok(p.winded && p.spent && !fast(), 'winded: a jog');
  // Held on through it: still a jog once the breath is back.
  run(240); p.y = 600; run(30); assert.ok(!p.winded && p.spent && !fast() && Math.hypot(p.vx, p.vy) > 80, 'trigger held on: still a jog');
  // Let go and squeezed again: a sprint.
  lift(gp, 'RT'); run(1); push(gp, 'RT', 1); p.y = 600; run(60);
  assert.ok(fast() && !p.spent);
  lift(gp, 'RT'); run(1);
  // The latch: clicked in, it runs; winded, it lets go by itself.
  tap(gp, 'L3'); assert.ok(padState().latch);
  p.stamina = 3; p.y = 600; run(30);
  assert.ok(p.winded && !padState().latch && !down('ShiftLeft'), 'winded: the latch let go');
  // Clicked in again while still winded: it waits, then the sprint comes back by itself with the breath.
  tap(gp, 'L3'); assert.ok(padState().latch && !down('ShiftLeft'), 'set again, it holds off pressing run');
  let n = 0; while (p.winded && n < 600) { run(1); n++; }
  p.y = 600; run(70);
  assert.ok(padState().latch && down('ShiftLeft') && fast(), 'breath back: the latch runs again '+[padState().latch, down('ShiftLeft'), Math.hypot(p.vx,p.vy), p.spent, p.stamina, n]);
  gp.axes[1] = 0;
});

test('Stick dead zone: a worn stick that drifts can be quietened from Settings, both sticks together', async () => {
  const { setSetting, forgetSettings } = await import('../src/settings.js');
  const { gp } = street();
  gp.axes[0] = 1; poll(); endFrame();                                         // a real push claims the pad first
  gp.axes[0] = .28; poll();
  const moving = moveAxes().amt; endFrame();
  setSetting('padDead', .3); poll();
  const still = moveAxes().amt; endFrame();
  setSetting('padDead', PAD.dead); forgetSettings(); gp.axes[0] = 0; poll(); endFrame();
  assert.ok(moving > 0 && still === 0, 'a 0.28 drift moves her at the default and not at 30%: ' + [moving, still]);
});

test('R3 re-centres the camera behind her, as in most games; the distance is a setting; held, it still calls the fighters', async () => {
  const { ZOOM, nextZoom, zoomStep, centreStep, distanceStep, CENTRE } = await import('../src/camera.js');
  // A click swings the camera round behind her and levels it, gliding, never a cut; any look takes over at once.
  const c = { yaw: 0, pitch: 1 }, face = 2.5;
  centreStep(c, true, face, false, 1 / 60);
  assert.ok(c.ctr && c.yaw > 0 && c.yaw < .2, 'one frame in: ' + c.yaw);
  let n = 1; while (c.ctr && n < 100) { centreStep(c, false, face, false, 1 / 60); n++; }
  assert.ok(Math.abs(c.yaw - face) < 1e-9 && Math.abs(c.pitch - CENTRE.pitch) < 1e-9 && Math.abs(n - CENTRE.glide * 60) <= 1, 'behind her in ' + n + ' frames');
  const d = { yaw: 3, pitch: .5 }; centreStep(d, true, -3, false, 1 / 60);
  assert.ok(d.ctr.yaw1 > 3 && d.ctr.yaw1 - 3 < .3, 'the short way round across the seam: ' + d.ctr.yaw1);
  centreStep(d, false, -3, true, 1 / 60); assert.equal(d.ctr, null, 'the look stick takes over');
  // The distance setting: the first frame takes it as it is, a change later glides there.
  const z = { want: ZOOM.def, cur: ZOOM.def, zoomTo: null };
  distanceStep(z, 8.2); assert.ok(z.want === 8.2 && z.zoomTo === null);
  distanceStep(z, 3.3); assert.ok(z.zoomTo === 3.3 && z.want === 8.2);
  // The stops are on the wheel's own grid, from the default.
  for (const z of ZOOM.stops) assert.ok(Math.abs(Math.round((z - ZOOM.def) / ZOOM.step) * ZOOM.step - (z - ZOOM.def)) < 1e-9 && z >= ZOOM.min && z <= ZOOM.max);
  assert.deepEqual([nextZoom(5.4), nextZoom(8.2), nextZoom(3.3), nextZoom(6.5), nextZoom(12)], [8.2, 3.3, 5.4, 8.2, 3.3]);
  // A click glides there over a few frames, never a cut.
  const cam = { want: ZOOM.def, zoomTo: null };
  zoomStep(cam, 0, true, 1 / 60);
  assert.ok(cam.zoomTo === 8.2 && cam.want > ZOOM.def && cam.want < ZOOM.def + .05, 'one frame in: ' + cam.want);
  let frames = 1, jump = 0, last = cam.want;
  while (cam.zoomTo != null && frames < 200) { zoomStep(cam, 0, false, 1 / 60); frames++; jump = Math.max(jump, cam.want - last); last = cam.want; }
  assert.ok(cam.want === 8.2 && Math.abs(frames - ZOOM.glide * 60) <= 1 && jump < .2, 'there in ' + frames + ' frames, steps under ' + jump);
  // A second click mid-glide goes on to the next stop from where it was going; the wheel takes over at once.
  zoomStep(cam, 0, true, 1 / 60); zoomStep(cam, 0, true, 1 / 60); assert.equal(cam.zoomTo, 5.4);
  const was = cam.want; zoomStep(cam, -1, false, 1 / 60); assert.ok(cam.zoomTo === null && Math.abs(cam.want - (was - ZOOM.step)) < 1e-9);
  // From the pad: a click of R3 on the street, in the Hall and as Argus is one PadCenter, never held.
  const { gp } = street();
  assert.deepEqual([...tap(gp, 'R3')], ['PadCenter']);
  assert.ok(!down('PadCenter'));
  G.realm = 'real'; G.control = 'wren'; assert.deepEqual([...tap(gp, 'R3')], ['PadCenter']);
  G.control = 'tick'; assert.deepEqual([...tap(gp, 'R3')], ['PadCenter']);
  G.realm = 'sim'; G.control = 'wren';
  // L3 is still the run latch, and View still Lethe and Argus.
  gp.axes[1] = -1; tap(gp, 'L3'); assert.ok(padState().latch); tap(gp, 'L3'); gp.axes[1] = 0; poll(30);
  // The hint names it on a pad, and in the field notes.
  useDevice('pad', 'xbox');
  assert.equal(spoken('{zoom}'), 'R3');
  assert.equal(keyed('{zoom}'), GLYPH.R3);
  useDevice('keys'); assert.equal(keyed('{zoom}'), 'Wheel');
});

test('rumble strength scales every buzz, and 0% is silent', () => {
  const { gp } = street();
  tap(gp, 'A'); useDevice('pad');
  const next = () => { clock += 500; poll(); endFrame(); return gp.buzz.at(-1); };
  mem.set('padRumbleLevel', '0.5'); forgetSettings();
  G.hitstop = .16; let b = next(); G.hitstop = 0; next();
  assert.deepEqual([b.strongMagnitude, b.weakMagnitude, b.duration], [PAD.rumble.heavy[0] * .5, PAD.rumble.heavy[1] * .5, PAD.rumble.heavy[2]]);
  mem.set('padRumbleLevel', '0'); forgetSettings();
  const n = gp.buzz.length; G.hitstop = .16; next(); G.hitstop = 0; next();
  assert.equal(gp.buzz.length, n);
  mem.delete('padRumbleLevel'); forgetSettings();
});

// Changed on purpose (market research, run9): the hold-hard-over boost is replaced by a short ramp up to a set speed.
test('the right stick turns the camera: fine near the centre, quick at the rim, building up over a fifth of a second', () => {
  const { gp } = street(); tap(gp, 'B');
  const turn = (x, y, frames) => { look.dx = look.dy = 0; gp.axes[2] = x; gp.axes[3] = y; for (let i = 0; i < frames; i++) poll(); gp.axes[2] = gp.axes[3] = 0; return { yaw: look.dx * LOOK_X, pitch: look.dy * .0021 }; };
  assert.equal(turn(.15, .05, 10).yaw, 0);                                  // dead zone
  poll(2);
  // Radians a second, measured over half a second once each has built up.
  const rate = x => { turn(x, 0, 18); const t = turn(x, 0, 30); poll(2); return t.yaw / .5; };
  const small = rate(.4), half = rate(.6), rim = rate(1);
  assert.ok(Math.abs(rim - PAD.yaw) < .01, `the rim is ${PAD.yaw} rad/s, got ${rim}`);
  assert.ok(small > 0 && small < rim * .2 && half < rim * .5, `a small push ${small} is far gentler than the rim ${rim}`);
  // From rest the rim builds to full speed over PAD.ramp: slow in the first frames, full by the end.
  const first = turn(1, 0, 3).yaw / .05; poll(2);
  assert.ok(first < rim * .35, 'it builds up: ' + first);
  const built = turn(1, 0, Math.ceil(PAD.ramp * 60) + 6), alone = turn(1, 0, 6); poll(2);
  assert.ok(built.yaw > alone.yaw, 'and keeps going');
  // Letting go stops it at once: no drift after the thumb comes off.
  look.dx = 0; poll(3); assert.equal(look.dx, 0);
  assert.ok(turn(-1, 0, 20).yaw < 0);
  poll(2);
  const v = turn(0, 1, 30);
  assert.ok(v.pitch > 0 && v.yaw === 0, 'down on the stick is down on the mouse');
  assert.ok(Math.abs(v.pitch / .5 - PAD.pitch) < PAD.pitch * .25, 'pitch at its own speed');
  // The Controller sensitivity in Settings scales both; 1.0 is the numbers above.
  mem.set('lookPad', '2'); forgetSettings(); poll(2);
  assert.ok(Math.abs(rate(1) - 2 * PAD.yaw) < .02);
  mem.delete('lookPad'); mem.set('padInvertY', '1'); forgetSettings(); poll(2);
  assert.ok(turn(0, 1, 6).pitch < 0, 'unless the player asked for it the other way up');
  // In a conversation or on the notes the camera does not wander.
  G.help = true; assert.equal(turn(1, 0, 6).yaw, 0); G.help = false;
});

/* ---------- the buttons ---------- */

test('on the street every button presses the key it stands for', () => {
  const { gp } = street();
  // (The hack list, 2026-12-24: DL, DR and DD are tapped for 2, 3 and 4 and held for 5, 6 and the offer, so they press
  // on the way up: tested below with START's kind.)
  const expect = { A: 'Space', B: 'KeyE', X: 'KeyJ', Y: 'KeyK', RB: 'KeyL', LB: 'KeyF', DU: 'Digit1' };
  for (const [name, code] of Object.entries(expect)) {
    G.help = false;
    push(gp, name); let got = poll();
    assert.deepEqual([...got], [code], name + ' presses ' + code);
    assert.ok(down(code));
    endFrame(); got = poll();
    assert.equal(got.size, 0, name + ' is one press, however long it is held');
    assert.ok(down(code), 'and stays down while held');
    endFrame(); lift(gp, name); poll(); endFrame();
    assert.ok(!down(code));
  }
  assert.equal(context(), 'play');
  // START (Batch C): a tap opens the pause menu as it lets go (launch audit: it was the notes); held, the full map (M) comes up instead.
  G.help = false; assert.deepEqual([...tap(gp, 'START')], ['PadPause'], 'a tap of START is the pause menu');
  G.help = false; push(gp, 'START'); assert.equal(poll().size, 0, 'nothing yet while START is down'); endFrame();
  const held = []; for (let i = 0; i < 40; i++) { held.push(...poll()); endFrame(); }
  assert.deepEqual(held, ['KeyM'], 'held, START opens the map'); lift(gp, 'START'); assert.equal(poll().size, 0, 'and its release is not also the notes'); endFrame();
  assert.equal(context(), 'play');
  // The D-pad is the hack list: tapped 2, 3, 4; held left and right 5 and 6; held down, his offer (Y).
  for (const [name, tapped, heldFor] of [['DL', 'Digit2', 'Digit5'], ['DR', 'Digit3', 'Digit6'], ['DD', 'Digit4', 'KeyY']]) {
    G.help = false; assert.deepEqual([...tap(gp, name)], [tapped], name + ' tapped');
    push(gp, name); const got = []; for (let i = 0; i < 40; i++) { got.push(...poll()); endFrame(); }
    assert.deepEqual(got, [heldFor], name + ' held'); lift(gp, name); assert.equal(poll().size, 0, name + ': its release is nothing more'); endFrame();
  }
  // Strike is held for the palm, exactly as J is.
  const s = street(); push(s.gp, 'X');
  for (let i = 0; i < 50; i++) { poll(); updatePlayer(1 / 60); endFrame(); }
  assert.ok(s.p.charging && s.p.holdT >= .6, 'holding strike gathers the palm');
  // Two buttons at once are two keys.
  const t = street(); push(t.gp, 'A'); push(t.gp, 'X');
  assert.deepEqual([...poll()].sort(), ['KeyJ', 'Space']);
  endFrame();
});

test('Focus is held on the left trigger: squeeze opens time, letting go closes it', () => {
  const { p, gp } = street(); p.focus = 80;
  const run = () => { poll(); updatePlayer(1 / 60); endFrame(); };
  push(gp, 'LT', 1); run();
  assert.ok(p.focusOn);
  for (let i = 0; i < 20; i++) run();
  assert.ok(p.focusOn, 'it stays open while held (no second toggle)');
  lift(gp, 'LT'); run();
  assert.ok(!p.focusOn);
  // Too little focus: the squeeze is refused, and letting go does not switch it on afterwards.
  p.focus = 5; push(gp, 'LT', 1); run(); assert.ok(!p.focusOn);
  p.focus = 80; lift(gp, 'LT'); run(); assert.ok(!p.focusOn);
  // It ran dry while held: letting go is not a fresh press.
  push(gp, 'LT', 1); run(); assert.ok(p.focusOn); p.focusOn = false; lift(gp, 'LT'); run(); assert.ok(!p.focusOn);
});

// Changed with the switching work (2026-12-23, src/switching.js): the everyday switch is the easy one. A tap of
// View is Max; Control playing her (which costs freed people) needs View held for PAD.viewHold, with a ring.
test('View is Max tapped and Control held (longer, with a ring); the fighter call is a held click of the right stick, a click is zoom', async () => {
  const { viewHeld } = await import('../src/pad.js');
  const { gp } = street();
  assert.deepEqual([...tap(gp, 'VIEW')], ['Tab'], 'a tap is Max');
  push(gp, 'VIEW'); let all = new Set(), ringSeen = 0;
  for (let i = 0; i < 40; i++) { for (const c of poll()) all.add(c); ringSeen = Math.max(ringSeen, viewHeld()); endFrame(); }
  assert.deepEqual([...all], ['KeyT'], 'held, Control plays her, once');
  assert(ringSeen > 0.5, 'and the ring filled on the way');
  lift(gp, 'VIEW'); assert.equal(poll().size, 0, 'and letting go after a hold is not also a tap'); endFrame();
  assert(PAD.viewHold > PAD.hold, 'Control needs a longer hold than the other held buttons');
  // Owner, 2026-12-20: keep the controller's usual meaning. A click of the right stick re-centres; it calls nobody.
  assert.deepEqual([...tap(gp, 'R3')], ['PadCenter'], 'a click re-centres, and calls nobody');
  push(gp, 'R3'); all = new Set();
  for (let i = 0; i < 40; i++) { for (const c of poll()) all.add(c); endFrame(); }
  assert.deepEqual([...all], ['KeyG']);
  lift(gp, 'R3'); poll(); endFrame();
  // As Max, View and B both go straight back to Iris, X sits him down, Y pauses the scripts, A uses.
  G.realm = 'real'; G.control = 'tick';
  assert.equal(context(), 'tick');
  push(gp, 'VIEW'); assert.deepEqual([...poll()], ['Tab']); endFrame(); lift(gp, 'VIEW'); poll(); endFrame();
  assert.deepEqual([...tap(gp, 'Y')], ['KeyO']);
  assert.deepEqual([...tap(gp, 'A')], ['KeyE']);
  assert.deepEqual([...tap(gp, 'B')], ['Tab']);
  assert.deepEqual([...tap(gp, 'X')], ['KeyF']);
  // On his street feed: B and View back to Iris, X stands him up, LT his scripts.
  G.watch = { x: 0, y: 0, camX: 0, camY: 0, t0: 0 };
  assert.equal(context(), 'feed');
  assert.deepEqual([...tap(gp, 'B')], ['Tab']);
  assert.deepEqual([...tap(gp, 'VIEW')], ['Tab']);
  assert.deepEqual([...tap(gp, 'X')], ['FeedLeave']);
  assert.deepEqual([...tap(gp, 'LT')], ['KeyE']);
  G.watch = null; G.realm = 'sim'; G.control = 'wren';
});

/* ---------- menus ---------- */

test('the title, a conversation, its choices and the field notes are all worked from the pad', () => {
  const { gp } = street({ started: false });
  assert.equal(context(), 'title');
  assert.deepEqual([...tap(gp, 'A')], ['Enter']);
  assert.deepEqual([...tap(gp, 'START')], ['Enter']);
  assert.equal(tap(gp, 'X').size, 0);
  // With a checkpoint: up and down choose between Continue and New game, B backs out of the question.
  assert.deepEqual([...tap(gp, 'DD')], ['NavDown']); assert.deepEqual([...tap(gp, 'DU')], ['NavUp']); assert.deepEqual([...tap(gp, 'B')], ['Escape']);
  G.started = true;

  // Pages turn with A; the last page offers choices.
  const took = [];
  G.dialog = { speaker: 'Ruth', sub: '', idx: 0, onEnd: null, pages: ['One.', 'Two.'],
    options: [{ label: 'a', disabled: true, fn: () => took.push('a') }, { label: 'b', fn: () => took.push('b') }, { label: 'c', disabled: true, fn: () => took.push('c') }, { label: 'd', fn: () => took.push('d') }] };
  const d = G.dialog;
  assert.equal(context(), 'dialog');
  const act = name => { push(gp, name); poll(); updateDialog(); endFrame(); lift(gp, name); poll(); updateDialog(); endFrame(); };
  act('A'); assert.equal(d.idx, 1);
  act('A'); assert.deepEqual(took, [], 'a choice that has only just appeared is not taken by the press that turned the page');
  assert.equal(d.sel, 1, 'the marker starts on the first choice that can be taken');
  act('DD'); assert.equal(d.sel, 3, 'and steps over the ones that cannot');
  act('DD'); assert.equal(d.sel, 1, 'round the end');
  act('DU'); assert.equal(d.sel, 3);
  gp.axes[1] = .9; poll(); updateDialog(); endFrame(); assert.equal(d.sel, 1, 'the stick moves it too');
  for (let i = 0; i < 20; i++) { poll(); updateDialog(); endFrame(); }
  assert.equal(d.sel, 1, 'a held direction waits before it repeats');
  for (let i = 0; i < 12; i++) { poll(); updateDialog(); endFrame(); }
  assert.equal(d.sel, 3, 'then steps again');
  gp.axes[1] = 0; poll(); endFrame();
  assert.deepEqual(moveAxes(), { mx: 0, my: 0, amt: 0 });
  d.shown = -1e9;                                                           // the moment has passed
  act('A'); assert.deepEqual(took, ['d']);
  act('B'); assert.equal(G.dialog, null, 'B leaves a menu');
  // The number keys still work beside it.
  G.dialog = { ...d, shown: null, sel: null }; pressed.add('Digit2'); updateDialog(); endFrame();
  assert.deepEqual(took, ['d', 'b']);
  G.dialog = null;

  // Field notes: bumpers, D-pad or a flick of the stick turn the page; B or Start close them.
  G.help = true;
  assert.deepEqual([...tap(gp, 'RB')], ['PageDown']);
  assert.deepEqual([...tap(gp, 'LB')], ['PageUp']);
  assert.deepEqual([...tap(gp, 'DR')], ['PageDown']);
  gp.axes[0] = -1; assert.deepEqual([...poll()], ['PageUp']); endFrame(); gp.axes[0] = 0; poll(); endFrame();
  assert.deepEqual([...tap(gp, 'Y')], ['PadCalm']);
  assert.deepEqual([...tap(gp, 'X')], ['KeyX']);
  assert.deepEqual([...tap(gp, 'B')], ['Escape']);
  assert.deepEqual([...tap(gp, 'START')], ['Escape']);
  // (Batch D-3b: A is NavOk here, which takes a row on the LESSONS page only once up or down has chosen one: src/mastery.js pageKeys.)
  assert.deepEqual([...tap(gp, 'A')], ['NavOk'], 'A takes a chosen LESSONS row, and nothing else under the notes');
  // The button that opened the notes, still held, does not close them again.
  G.help = false; push(gp, 'START'); poll(); endFrame(); lift(gp, 'START'); assert.deepEqual([...poll()], ['PadPause']); endFrame();
  G.help = true; push(gp, 'START'); assert.deepEqual([...poll()], ['Escape'], 'START closes the notes'); endFrame(); lift(gp, 'START'); poll(); endFrame();
  G.help = false;

  // The loom and the ending.
  G.code = true; assert.deepEqual([...tap(gp, 'B')], ['PadBack']); assert.equal(tap(gp, 'A').size, 0); G.code = false;
  G.over = { win: true }; assert.deepEqual([...tap(gp, 'START')], ['KeyR']);
  assert.equal(tap(gp, 'A').size, 0, 'a mashed A does not throw the ending away');
  G.over = null;
  // In the Hall there is nothing to dodge: both face buttons are "use".
  G.realm = 'real'; assert.equal(context(), 'hall');
  assert.deepEqual([...tap(gp, 'A')], ['KeyE']);
  G.realm = 'sim';
});

/* ---------- hints ---------- */

// A canvas that writes down what is drawn on it.
function paper() {
  const log = { text: [], arcs: 0 };
  const noop = () => {};
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), fillText: s => log.text.push(String(s)), arc: () => log.arcs++,
    createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) }, { get: (o, k) => o[k] ?? noop, set: () => true });
  return { c, log };
}

test('every hint follows the device in hand, at once, from one table', () => {
  const { p, gp } = street({ stage: 3 });
  assert.equal(keyed('Dodge with {dodge}, strike with {strike}. {DODGE}'), 'Dodge with Space, strike with J. SPACE');
  assert.equal(keyed('{nothing} and {} stay'), '{nothing} and {} stay');
  assert.equal(keyed(7), 7);
  // Every action has a keyboard name and a pad button.
  for (const [name, row] of Object.entries(PROMPTS)) { assert.ok(row[0] && !hasGlyph(row[0]), name); assert.ok(hasGlyph(row[1]), name); }

  // A line written before the pad was touched changes when it is.
  const stored = 'Beat the Watcher. Dodge with {dodge} just before it strikes, then hit back with {strike}';
  assert.match(keyed(stored), /Dodge with Space .* with J$/);
  tap(gp, 'A');
  assert.ok(onPad());
  assert.equal(keyed(stored), `Beat the Watcher. Dodge with ${GLYPH.A} just before it strikes, then hit back with ${GLYPH.X}`);
  assert.equal(spoken(stored), 'Beat the Watcher. Dodge with A just before it strikes, then hit back with X');
  // And changes back on the next key.
  send('keydown', { code: 'KeyW', target: {}, preventDefault() {} }); send('keyup', { code: 'KeyW' });
  assert.equal(device.kind, 'keys');
  assert.match(keyed(stored), /Dodge with Space/);
  endFrame();
  // The stick alone is enough to claim them; so is the mouse to take them back.
  gp.axes[0] = .9; poll(); endFrame(); assert.ok(onPad()); gp.axes[0] = 0; poll(); endFrame();
  send('mousedown', { button: 0 }); assert.equal(device.kind, 'keys'); keys.clear(); pressed.clear();

  // The lettering is the pad's own.
  assert.equal(padStyle(XBOX), 'xbox'); assert.equal(padStyle(PS), 'ps');
  assert.equal(padStyle('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps');
  assert.equal(padStyle('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), 'nintendo');
  assert.equal(padStyle('Some Unknown Pad'), 'xbox'); assert.equal(padStyle(undefined), 'xbox');
  const ps = street({ id: PS }); tap(ps.gp, 'X');
  assert.equal(device.style, 'ps');
  assert.equal(spoken('{dodge} {strike} {kick} {use} {run} {focus} {help}'), 'Cross Square Triangle Circle Cross L2 Options');   // run is A held (tap dodge, hold run: owner 2026-12-26)
  useDevice('pad', 'nintendo');
  assert.equal(spoken('{dodge} {use}'), 'B A', 'a Nintendo pad is lettered by where the button is');

  // The strip at the foot of the street: words on keys, drawn buttons on a pad, the same layout either way.
  const d = { real: false, compact: false, combat: false, fg: '#fff5dc', dt: 1 / 60 };
  look.hint = 0;
  useDevice('keys');
  let k = paper(); controls(k.c, 1280, 720, d);
  assert.ok(k.log.text.some(s => /SPACE  Dodge/.test(s)) && k.log.arcs === 0, k.log.text.join('|'));
  useDevice('pad', 'xbox');
  let g = paper(); controls(g.c, 1280, 720, d);
  assert.ok(!g.log.text.some(s => /SPACE|SHIFT|WASD|\{/.test(s)), g.log.text.join('|'));
  assert.ok(g.log.arcs >= 3 && g.log.text.includes('A') && g.log.text.some(s => /Dodge/.test(s)), g.log.text.join('|'));
  assert.ok(!g.log.text.some(hasGlyph), 'the private characters are drawn as buttons, never printed');
  // The mouse-look reminder is for a mouse.
  look.hint = 5; useDevice('keys'); k = paper(); controls(k.c, 1280, 720, d); assert.ok(k.log.text.some(s => /Click for mouse look/.test(s)));
  look.hint = 5; useDevice('pad'); g = paper(); controls(g.c, 1280, 720, d); assert.ok(!g.log.text.some(s => /mouse/.test(s)));
  look.hint = 0;

  // Measuring knows a button's width, so wrapped and centred lines stay true.
  const m = paper(); text(m.c, 'x', 0, 0, 13, '#fff5dc');
  const plain = measure(m.c, 'Press  to dodge'), withButton = measure(m.c, 'Press {dodge} to dodge');
  assert.ok(Math.abs(withButton - plain - 1.42 * 13) < 1e-9);
  const rows = wrap(m.c, 'Hold {run} and keep pushing straight into the wall to climb. Up there, {run} carries you across.', 200, 13);
  assert.ok(rows.length > 1 && rows.every(r => measure(m.c, r) <= 200) && rows.join(' ').includes(GLYPH.A));   // run: A held;

  // The cue over the action bar names the action; it is the same cue on either device.
  p.focusOn = true; G.player = p; G.rank = 1;
  assert.equal(actionCue(p)[0], '{FOCUS}');
  assert.equal(keyed(actionCue(p)[0]), GLYPH.LT);
  useDevice('keys'); assert.equal(keyed(actionCue(p)[0]), 'Q');
});

/* ---------- coming and going ---------- */

test('a pad can be plugged in, pulled out and swapped mid-game without a stuck key', () => {
  const { p, gp } = street();
  pads = []; poll(3); endFrame();
  assert.equal(padState().active, null);
  assert.equal(device.kind, 'keys');
  // Plugged in mid-game: browsers only show it once a button is pressed, and that press already counts.
  pads = [null, gp]; gp.index = 1; push(gp, 'A');
  assert.deepEqual([...poll()], ['Space']); endFrame();
  assert.equal(padState().active, 1);
  assert.ok(onPad());
  assert.match(G.feed[0].text, /Controller connected: Xbox layout/);
  lift(gp, 'A'); poll(); endFrame();

  // Pulled out while sprinting: nothing stays held, the game waits and says so.
  gp.axes[1] = -1; push(gp, 'RT'); push(gp, 'X'); poll(); endFrame();
  assert.ok(down('ShiftLeft') && down('KeyJ') && moveAxes().amt === 1);
  pads = [null, null]; poll(); endFrame();
  assert.ok(!down('ShiftLeft') && !down('KeyJ') && moveAxes().amt === 0);
  assert.equal(G.padLost, true);
  assert.equal(context(), 'lost');
  poll(5); endFrame();
  // It comes back (browsers may hand it a new slot): its first press carries on, and is not a dodge.
  const again = pad(XBOX, 0); pads = [again]; poll(); endFrame();
  assert.equal(G.padLost, true, 'being there is not enough: a button says the player is ready');
  push(again, 'A');
  assert.deepEqual([...poll()], ['PadResume']); endFrame();
  G.padLost = false;                                                        // the main loop does this on any press
  assert.equal(poll().size, 0, 'the held button does not leak into the game as a dodge'); endFrame();
  lift(again, 'A'); poll(); endFrame();
  assert.deepEqual([...tap(again, 'A')], ['Space']);

  // The event some browsers send is honoured too.
  send('gamepaddisconnected', { gamepad: { index: 0 } });
  assert.equal(G.padLost, true); G.padLost = false;
  poll(); endFrame();

  // At the keyboard when it goes: no pause, nobody was using it.
  tap(again, 'A'); useDevice('keys'); pads = []; poll(); endFrame();
  assert.equal(G.padLost, false);
  // On the title or after the ending there is nothing to pause.
  pads = [again]; tap(again, 'A'); G.started = false; pads = []; poll(); endFrame(); assert.equal(G.padLost, false); G.started = true;

  // Two pads: whichever is touched is the pad, and the lettering follows it.
  const one = pad(XBOX, 0), two = pad(PS, 1); pads = [one, two];
  tap(one, 'A'); assert.equal(padState().active, 0); assert.equal(device.style, 'xbox');
  push(two, 'RT');  poll(); endFrame();
  assert.equal(padState().active, 1); assert.equal(device.style, 'ps');
  assert.ok(down('ShiftLeft'));
  lift(two, 'RT'); poll(); endFrame();
  // An idle second pad never takes over, and a busy first one is not interrupted.
  one.axes[0] = 0; tap(one, 'B'); assert.equal(padState().active, 0);
  push(one, 'X'); poll(); endFrame(); push(two, 'A'); poll(); endFrame();
  assert.equal(padState().active, 0, 'the pad in use keeps the game');
  lift(one, 'X'); lift(two, 'A'); poll(); endFrame();

  // Losing the window drops what the pad was holding, like the keyboard's keys.
  one.axes[1] = -1; push(one, 'RT'); poll(); endFrame(); assert.ok(down('ShiftLeft'));
  send('blur'); assert.ok(!down('ShiftLeft') && moveAxes().amt === 0 && pressed.size === 0);
  // No browser support at all is simply no pad.
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  resetPad(); assert.doesNotThrow(() => poll(3)); endFrame();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { getGamepads: () => pads } });
  // Oddities a real browser produces: empty slots, a pad with no buttons yet, bare numbers for buttons.
  pads = [null, undefined, { id: 'x', index: 2, connected: true, axes: [], buttons: [] }];
  assert.doesNotThrow(() => poll(3)); endFrame();
  const bare = { id: 'old', index: 0, connected: true, axes: [0, 0], buttons: [1, 0, 0, 0] }; pads = [bare];
  assert.deepEqual([...poll()], ['Space']); endFrame();
  assert.ok(p);
});

/* ---------- rumble ---------- */

test('rumble marks a blow landing, a blow taken, a hard landing and time opening, and stays quiet otherwise', () => {
  const { p, gp } = street();
  tap(gp, 'A');
  assert.equal(gp.buzz.length, 0, 'pressing buttons is silent');
  const next = () => { clock += 500; poll(); endFrame(); return gp.buzz.at(-1); };
  G.hitstop = .08; let b = next();
  assert.equal(gp.buzz.length, 1);
  // Changed on purpose (market research, run9): two set buzzes, light and heavy, instead of a sliding scale.
  assert.deepEqual([b.kind, b.strongMagnitude, b.weakMagnitude, b.duration], ['dual-rumble', ...PAD.rumble.light], JSON.stringify(b));
  next(); assert.equal(gp.buzz.length, 1, 'once for the blow, not every frame of the freeze');
  G.hitstop = 0; next();
  G.hitstop = .02; const light = next(); G.hitstop = 0; next(); G.hitstop = .16; const heavy = next(); G.hitstop = 0; next();
  assert.ok(heavy.strongMagnitude > light.strongMagnitude && heavy.duration > light.duration, 'a harder blow is a harder buzz');
  let n = gp.buzz.length;
  assert.deepEqual([heavy.strongMagnitude, heavy.weakMagnitude, heavy.duration], PAD.rumble.heavy);
  p.hp -= 12; b = next(); assert.equal(gp.buzz.length, n + 1); assert.deepEqual([b.strongMagnitude, b.weakMagnitude, b.duration], PAD.rumble.light);
  next(); p.hp -= 20; b = next(); assert.deepEqual([b.strongMagnitude, b.weakMagnitude, b.duration], PAD.rumble.heavy, 'a big blow taken is heavy');
  n = gp.buzz.length;
  p.hp += 5; next(); assert.equal(gp.buzz.length, n, 'healing is not a hit');
  p.landing = { t: 0, big: true }; b = next(); assert.deepEqual([b.strongMagnitude, b.weakMagnitude, b.duration], PAD.rumble.bigLanding);
  p.landing = { t: 0, big: false }; b = next(); assert.ok(b.strongMagnitude === 0 && b.weakMagnitude < .2 && b.duration < 80, 'a step down is a tick');
  p.landing = null; next();
  n = gp.buzz.length;
  G.slow = true; b = next(); assert.equal(gp.buzz.length, n + 1); assert.ok(b.strongMagnitude === 0 && b.weakMagnitude <= .25, 'bullet time is a soft hum');
  next(); assert.equal(gp.buzz.length, n + 1);
  G.slow = false; next();
  // Everything stays within what a hand takes for subtle.
  assert.ok(gp.buzz.every(e => e.strongMagnitude <= .9 && e.weakMagnitude <= .5 && e.duration <= 420));
  // A weaker buzz never cuts a stronger one short.
  assert.ok(rumble(gp, .8, .2, 300)); assert.ok(!rumble(gp, .1, .1, 50)); next();
  // Changed on purpose (Batch H stream C): Rumble is its own setting, so the calm camera no longer silences it.
  n = gp.buzz.length;
  G.calm = true; G.hitstop = .1; next(); G.hitstop = 0; next(); G.calm = false;
  assert.equal(gp.buzz.length, n + 1, 'the calm camera leaves the rumble alone'); n = gp.buzz.length;
  // Quiet: when switched off, at the keyboard, under a menu, and on a pad that cannot.
  mem.set('padRumble', '0'); forgetSettings(); G.hitstop = .1; next(); G.hitstop = 0; next(); mem.delete('padRumble'); forgetSettings();
  useDevice('keys'); G.hitstop = .1; next(); G.hitstop = 0; next(); useDevice('pad');
  G.dialog = { pages: [''], idx: 0 }; p.hp -= 10; next(); G.dialog = null; next();
  assert.equal(gp.buzz.length, n);
  delete gp.vibrationActuator; G.hitstop = .1; assert.doesNotThrow(next); G.hitstop = 0;
  gp.vibrationActuator = { playEffect: () => { throw new Error('unsupported'); } }; next(); G.hitstop = .1; assert.doesNotThrow(next); G.hitstop = 0;
});

/* ---------- room for the next device ---------- */

test('another source plugs in the same way: keys held, a stick, a turn of the camera', () => {
  street(); pads = [];
  const touch = addSource('touch');
  touch.press('Space'); assert.ok(hit('Space') && down('Space'));
  endFrame(); touch.press('Space'); assert.ok(!hit('Space'), 'held is one press');
  touch.release('Space'); assert.ok(!down('Space'));
  touch.tap('KeyE'); assert.ok(hit('KeyE') && !down('KeyE')); endFrame();
  touch.move.x = 0; touch.move.y = -.5;
  const a = moveAxes(); assert.equal(a.amt, .5);
  // Two sticks at once add up, but never past a full push.
  const other = addSource('other'); other.move.y = -1;
  assert.equal(moveAxes().amt, 1);
  other.clear();
  look.dx = look.dy = 0; touch.turn(.26, 0); assert.ok(Math.abs(look.dx * LOOK_X - .26) < 1e-12);
  useDevice('touch'); assert.equal(keyed('{dodge}'), GLYPH.TDODGE, 'touch has its own labels now: the picture on its own button');
  touch.clear(); useDevice('keys'); look.dx = 0;
  assert.deepEqual(moveAxes(), { mx: 0, my: 0, amt: 0 });
});

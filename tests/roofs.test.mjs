// Roof edges and aimed leaps (owner, 2026-12-23: "the boundaries of a building are not very well defined, so user can
// like walk from a corner of a building and fall down ... we need to define a corner of the building and we need to
// make the jump much more cleaner"). The parapet stops her; she goes over an edge only by leaping, by pushing into it
// for a beat, or by climbing down; and a leap goes to a roof she can land on, inside it, every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { keys, pressed, endFrame } from '../src/input.js';
import { makePlayer, updatePlayer } from '../src/player.js';
import { physics } from '../src/combat.js';
import { cars } from '../src/traffic.js';
import { things } from '../src/things.js';
import { T, W, tiles, BUILD, buildings, clearSolids } from '../src/world.js';
import { leapPlan, leapTime, edgeAhead, EDGE, AIM, FULL, OVER } from '../src/roofs.js';

// A street of roofs: rectangles of building tiles (in tiles), each with a height.
function city(...rects) {
  cars.length = things.length = buildings.length = 0;
  tiles.fill(0); clearSolids();
  for (const [tx, ty, w, h, height] of rects) {
    for (let y = ty; y < ty+h; y++) tiles.fill(BUILD, y*W+tx, y*W+tx+w);
    buildings.push({ x: tx*T, y: ty*T, pw: w*T, ph: h*T, roofHeight: height, tx, ty, w, h });
  }
}
// Iris on roof `b`, at (x, y) in pixels, heading `yaw`.
function on(x, y, yaw, b = buildings[0]) {
  endFrame(); keys.clear(); pressed.clear();
  const p = makePlayer(x, y);
  Object.assign(p, { roof: true, roofHeight: b.roofHeight, facing: yaw, stamina: 100 });
  Object.assign(G, { started: true, realm: 'sim', control: 'wren', is3d: true, stage: 5, rank: 5, player: p, ents: [p], ushers: [],
    moveYaw: yaw, shake: 0, hitstop: 0, slow: false, dialog: null, over: null, fade: null, help: false, code: false, dip: 0, t: 0, floaters: [], fx: [] });
  return p;
}
const frame = (dt = 1/60) => { updatePlayer(dt); physics(G.player, dt); G.t += dt; endFrame(); };
const hold = (...k) => { for (const c of k) keys.add(c); };
const inside = (p, b, m = 0) => p.x >= b.x+m && p.x <= b.x+b.pw-m && p.y >= b.y+m && p.y <= b.y+b.ph-m;
const wallGap = (p, b) => Math.min(p.x-b.x, b.x+b.pw-p.x, p.y-b.y, b.y+b.ph-p.y);

test('walking at an edge she stops against the parapet, and only a push held for a beat takes her over', () => {
  for (const fps of [30, 60, 120]) {
    city([10, 10, 4, 5, 7]);
    const b = buildings[0], p = on(b.x+b.pw-60, b.y+b.ph/2, 0);
    hold('KeyW');
    let stopped = null;
    for (let i = 0; i < 3*fps && p.roof; i++) {
      frame(1/fps);
      if (stopped == null && Math.abs(p.vx) < 1 && p.roof) stopped = i/fps;
      // Never past the parapet while she is only walking into it.
      if (!p.overEdge && p.roof) assert.ok(wallGap(p, b) >= EDGE-.6, `${fps} Hz: ${wallGap(p, b).toFixed(2)} px from the wall`);
    }
    assert.ok(stopped != null && stopped < 1.2, `${fps} Hz: she stops at the edge (${stopped})`);
    assert.ok(!p.roof && p.dropT > 0, `${fps} Hz: pushing on, she steps over`);
  }
});

test('the push has to be held: letting go before the beat is up keeps her on the roof', () => {
  city([10, 10, 4, 5, 7]);
  const b = buildings[0], p = on(b.x+b.pw-30, b.y+b.ph/2, 0);
  hold('KeyW');
  let at = 0;
  for (let i = 0; i < 120 && !at; i++) { frame(); if (p.edgePush > 0) at = i; }
  for (let i = 0; i < Math.floor(OVER*60)-3; i++) frame();
  keys.clear();
  for (let i = 0; i < 60; i++) frame();
  assert.ok(at && p.roof && !(p.dropT > 0), 'still up there');
});

test('a corner stops her on both sides, from any angle in between', () => {
  for (let a = 5; a <= 85; a += 10) {
    city([10, 10, 4, 5, 7]);
    const b = buildings[0], yaw = a*Math.PI/180, p = on(b.x+b.pw-50, b.y+b.ph-50, yaw);
    p.moveYaw = yaw; hold('KeyW');
    let pushed = false;
    for (let i = 0; i < 90 && !p.overEdge; i++) {
      frame(); pushed ||= p.edgePush > 0;
      if (!p.overEdge) assert.ok(p.roof && wallGap(p, b) >= EDGE-.6, `${a} deg: ${wallGap(p, b).toFixed(2)} px`);
    }
    assert.ok(pushed, `${a} deg: she reached the corner and leant on it`);
  }
});

test('running along an edge with the stick drifting out a little never takes her over it', () => {
  city([10, 10, 30, 5, 7]);
  const b = buildings[0], yaw = 6*Math.PI/180, p = on(b.x+20, b.y+b.ph-16, yaw);
  hold('KeyW', 'ShiftLeft');
  for (let i = 0; i < 4*60; i++) frame();
  assert.ok(p.roof && p.x > b.x+20+300, 'still up, and well along it');
});

test('with the walk held, the push climbs her down the face and she lets go from the hang', () => {
  city([10, 10, 4, 5, 9]);
  const b = buildings[0], p = on(b.x+b.pw-30, b.y+b.ph/2, 0);
  hold('KeyW', 'KeyC');
  let down = false, from = null;
  for (let i = 0; i < 4*60 && !p.landing; i++) { frame(); down ||= !!p.climb?.down; if (p.dropT > 0 && from == null) from = p.dropFrom; }
  assert.ok(down, 'climbed down');
  assert.ok(from != null && from < b.roofHeight && from > b.roofHeight-1, `let go from the hang (${from})`);
  assert.ok(p.x > b.x+b.pw, 'on the street outside the face');
});

// The three gaps the district is built with (src/world.js): two tiles inside a block, five across a street
// east to west, eight north to south. Before, only the eight-tile gap leapt with Shift.
const GAPS = [[2, 'x'], [5, 'x'], [8, 'y']];

test('held Shift leaps every gap in the district from the edge, and lands well inside the next roof', () => {
  for (const fps of [30, 60, 120]) for (const [gap, ax] of GAPS) for (const rise of [-4, 0, 2]) {
    if (ax === 'x') city([10, 10, 4, 5, 7], [14+gap, 10, 4, 5, 7+rise]); else city([10, 10, 4, 5, 7], [10, 15+gap, 4, 5, 7+rise]);
    const [a, b] = buildings, yaw = ax === 'x' ? 0 : Math.PI/2;
    const p = ax === 'x' ? on(a.x+a.pw-60, a.y+a.ph/2, yaw) : on(a.x+a.pw/2, a.y+a.ph-60, yaw);
    hold('KeyW', 'ShiftLeft');
    let leaps = 0, fell = false;
    for (let i = 0; i < 2*fps && !(leaps && !p.dodge); i++) { const was = p.dodge; frame(1/fps); if (!was && p.dodge?.leap) leaps++; fell ||= p.dropT > 0; }
    const tag = `${fps} Hz, ${gap} tiles, ${rise > 0 ? '+' : ''}${rise}`;
    assert.equal(leaps, 1, tag);
    assert.ok(!fell && p.roof && inside(p, b, AIM.side-.5), `${tag}: on the far roof, inside it (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
    assert.ok(wallGap(p, b) >= AIM.side-.5, tag);
    // And she does not run on off its far side: she gathers, and the parapet holds her.
    for (let i = 0; i < .9*fps; i++) frame(1/fps);
    keys.clear();
    assert.ok(p.roof && inside(p, b, EDGE-1), `${tag}: still on it`);
  }
});

test('an aimed leap covers the same ground at any frame rate and in bullet time', () => {
  const ends = [];
  for (const slow of [false, true]) for (const fps of [30, 60, 120]) {
    city([10, 10, 4, 5, 7], [16, 10, 4, 5, 7]);
    const a = buildings[0], p = on(a.x+a.pw-40, a.y+a.ph/2, 0);
    if (slow) { G.slow = p.focusOn = true; p.focus = 100; }
    pressed.add('Space'); frame(1/fps);
    const plan = p.dodge.plan; let n = 1;
    while (p.dodge && n < 3*fps) { frame(1/fps); n++; }
    assert.equal(plan.kind, 'land');
    const want = leapTime(plan.range)/(slow ? .62 : 1);
    assert.ok(Math.abs(n/fps-want) < 1.5/fps, `${slow ? 'slow' : 'live'} ${fps} Hz: ${n/fps} s against ${want}`);
    ends.push(p.x);
  }
  for (const x of ends) assert.ok(Math.abs(x-ends[0]) < 1e-6, 'the same landing every time');
});

test('a short hop is quicker than the full leap; the full leap keeps its old time and range', () => {
  assert.ok(leapTime(100) < leapTime(FULL)-.1);
  assert.equal(leapTime(FULL), .58);
  assert.ok(Math.abs(FULL-313.2) < .01);
});

test('Shift aims within a cone about her heading, nudging her onto the roof, and not beyond it', () => {
  city([10, 10, 4, 5, 7], [16, 10, 4, 5, 7]);
  const a = buildings[0], x = a.x+a.pw-14, y = a.y+a.ph/2;
  for (const deg of [0, 12, -12, 22]) {
    const r = deg*Math.PI/180, P = leapPlan(x, y, Math.cos(r), Math.sin(r), 7, true);
    assert.ok(P && P.kind === 'land', deg+' deg');
    assert.ok(Math.abs(Math.atan2(P.dy, P.dx)-r) <= AIM.cone+1e-9);
  }
  assert.equal(leapPlan(x, y, Math.cos(1.3), Math.sin(1.3), 7, true), null, 'well off to the side: nothing to aim at');
});

test('a roof a storey or two higher is caught by its coping and climbed onto; higher still is no leap at all', () => {
  for (const rise of [3, 4.4]) {
    city([10, 10, 4, 5, 7], [16, 10, 4, 5, 7+rise]);
    const [a, b] = buildings, p = on(a.x+a.pw-60, a.y+a.ph/2, 0);
    hold('KeyW', 'ShiftLeft');
    let caught = false, fell = false;
    for (let i = 0; i < 4*60 && !(caught && p.roof && !p.climb); i++) { frame(); caught ||= !!p.climb?.caught; fell ||= p.dropT > 0; }
    assert.ok(caught && !fell, `+${rise}: caught`);
    assert.ok(p.roof && inside(p, b) && p.roofHeight === b.roofHeight, `+${rise}: up on it`);
  }
  city([10, 10, 4, 5, 7], [16, 10, 4, 5, 13]);
  const p = on(buildings[0].x+buildings[0].pw-60, buildings[0].y+buildings[0].ph/2, 0);
  hold('KeyW', 'ShiftLeft');
  let leapt = false;
  for (let i = 0; i < 50; i++) { frame(); leapt ||= !!p.dodge; }
  assert.ok(!leapt && p.roof, 'a wall six tiles up: Shift does not leap, she stops at the edge');
});

test('Space at a building too tall to reach stops her at its face: she never flies through it', () => {
  city([10, 10, 4, 5, 7], [16, 10, 4, 5, 16]);
  const [a, b] = buildings, p = on(a.x+a.pw-30, a.y+a.ph/2, 0);
  pressed.add('Space');
  let landed = false;
  for (let i = 0; i < 3*60 && !landed; i++) {
    frame();
    assert.ok(p.x < b.x, `never inside it (${p.x.toFixed(1)} against its face at ${b.x})`);
    landed = !!p.landing?.big;
  }
  assert.ok(landed && !p.roof, 'down its face to the street');
});

test('Space that would come down just short of a roof reaches for it and catches its edge', () => {
  city([10, 10, 4, 5, 7], [10, 23, 4, 5, 7]);
  const [a, b] = buildings, p = on(a.x+a.pw/2, a.y+a.ph-100, Math.PI/2);
  pressed.add('Space'); frame();
  assert.equal(p.dodge.plan.kind, 'catch');
  let fell = false;
  for (let i = 0; i < 4*60 && !(p.roof && !p.climb && !p.dodge); i++) { frame(); fell ||= p.dropT > 0; }
  assert.ok(!fell && p.roof && inside(p, b), 'up on the far roof');
});

test('the edge she heads for is reported for the glow, with the run of its wall', () => {
  city([10, 10, 4, 5, 7]);
  const b = buildings[0], e = edgeAhead(b.x+b.pw-30, b.y+40, 1, .1, 64);
  assert.equal(e.ax, 'x'); assert.equal(e.s, 1); assert.equal(e.face, b.x+b.pw);
  assert.ok(Math.abs(e.d-30) < 1e-9 && e.from === b.y && e.to === b.y+b.ph);
  assert.equal(edgeAhead(b.x+b.pw/2, b.y+b.ph/2, 1, 0, 30), null, 'nothing within reach from the middle');
});

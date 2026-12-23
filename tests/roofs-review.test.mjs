// The review of the roofs branch (2026-12-23): fourteen ways the roofs went wrong in the real district, each played
// out as it was found (the same spots, headings and keys), plus the checks the synthetic roofs in roofs.test.mjs
// could not make: every landing in the generated city, with its own props and its map edge, and the camera keeping
// her in frame all the way down a wall.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G, step, keys, pressed, stand, _debug } from '../tools/cam/probe.mjs';
import { buildings, roomAt, girth, margin, propClear, roofAt, moveEntity, PW, PH, T } from '../src/world.js';
import { leapPlan, holds, sound, isRoof, AIM, FULL, EDGE } from '../src/roofs.js';
import { spawnKeeper } from '../src/agents.js';
import { whyNot } from '../src/switching.js';

// Iris at (x, y), the camera (and W) heading `deg`, with nothing left over from the last test.
const fresh = { auto: false, climb: null, overEdge: null, wallOff: null, dodge: null, clear: null, stun: 0, stamina: 100 };
const at = (x, y, deg, pitch = .3, roof = true) => { const yaw = deg*Math.PI/180; Object.assign(G.player, fresh); const p = stand(x, y, yaw, pitch, roof); p.facing = yaw; return p; };
const frames = n => { for (let i = 0; i < n; i++) step(); };
const run = () => { keys.add('KeyW'); keys.add('ShiftLeft'); step(); keys.clear(); };
const ok = (p, tag) => assert.ok(holds(p), `${tag}: nowhere sound at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) roof ${p.roof}`);
// Frames until she is done with whatever she is doing (a leap, a climb, a fall, a landing), checking the rule each one.
function settle(p, tag, most = 240) {
  for (let i = 0; i < most; i++) { step(); ok(p, tag); if (!p.dodge && !p.climb && !(p.dropT > 0) && !p.landing && !p.overEdge) return; }
}

test('1. Space into a taller building ends outside it, on the street, never inside the building she left', () => {
  const p = at(400.5, 1040, 180);
  pressed.add('Space'); step();
  const P = p.dodge.plan;
  assert.ok(Number.isFinite(P.range) && P.range >= 0 && P.range <= AIM.reach+AIM.slack, 'a range she can leap: '+P.range);
  settle(p, '1');
  assert.ok(!p.roof && roomAt(p.x, p.y, girth(p)), `on open ground (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  keys.add('KeyD'); frames(30); keys.clear();
  assert.ok(Math.abs(p.x-400.5) > 2 || Math.abs(p.y-1040) > 2, 'and she can walk away');
});

test('every plan in the district has a finite range, and a wall stops her outside the building', () => {
  let n = 0;
  for (const b of buildings) for (let k = 0; k < 24; k++) {
    const a = k*Math.PI/12, x = b.x+b.pw/2+Math.cos(a)*(b.pw/2-14), y = b.y+b.ph/2+Math.sin(a)*(b.ph/2-14);
    for (const auto of [true, false]) {
      const P = leapPlan(x, y, Math.cos(a), Math.sin(a), b.roofHeight, auto);
      if (!P) continue; n++;
      assert.ok(Number.isFinite(P.range) && P.range >= 0 && P.range <= AIM.reach+AIM.slack, `${P.kind} range ${P.range}`);
      if (P.kind === 'wall') assert.ok(margin(P.to, P.land.x, P.land.y) < 0, 'the wall stops her short of it');
    }
  }
  assert.ok(n > 500, n+' plans');
});

test('2. Control takes the reins on the middle of a roof: she comes down to open ground first', () => {
  const p = at(864, 624, 0);
  pressed.add('KeyT'); frames(120);
  assert.ok(p.auto && !p.roof && roomAt(p.x, p.y, girth(p)), `on the street with Control (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  keys.add('KeyW'); frames(20); keys.clear();
  assert.ok(!p.auto && roomAt(p.x, p.y, girth(p)), 'and free to walk once she takes it back');
});

test('3. a catch at a corner puts her hands on the face, clear of the corner, and she ends up on the roof', () => {
  const p = at(160, 272, 45);
  run();
  const P = p.dodge.plan;
  if (P.kind === 'catch') {
    const f = P.face, b = P.to, lo = f.ax === 'x' ? b.y : b.x, hi = f.ax === 'x' ? b.y+b.ph : b.x+b.pw;
    assert.ok(f.at >= lo+EDGE && f.at <= hi-EDGE, 'hands clear of the corners');
  }
  settle(p, '3');
  frames(30); ok(p, '3 after');
  assert.ok(p.roof && !(p.dropT > 0), `up on a roof (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
});

test('every catch in the district: hands on the face, a sound top to the pull-up, open ground at its foot', () => {
  let n = 0;
  for (const b of buildings) for (let k = 0; k < 36; k++) {
    const a = k*Math.PI/18, x = b.x+b.pw/2+Math.cos(a)*(b.pw/2-14), y = b.y+b.ph/2+Math.sin(a)*(b.ph/2-14);
    for (const auto of [true, false]) {
      const P = leapPlan(x, y, Math.cos(a), Math.sin(a), b.roofHeight, auto);
      if (P?.kind !== 'catch') continue; n++;
      const f = P.face, X = f.ax === 'x', top = f.face+f.s*14, foot = f.face-f.s*12;
      assert.ok(sound(P.to, X ? top : f.at, X ? f.at : top), 'the top is somewhere to stand');
      assert.ok(roomAt(X ? foot : f.at, X ? f.at : foot, 6.6), 'the foot is open ground');
      assert.ok(Math.abs((X ? P.land.x : P.land.y)-(f.face-f.s*AIM.hands)) < 1e-6, 'hands at the face');
    }
  }
  assert.ok(n > 10, n+' catches');
});

test('4. the edge of the map is not a roof: nothing aims past it', () => {
  assert.equal(isRoof(-10, 176), false); assert.equal(isRoof(PW+5, 176), false); assert.equal(isRoof(100, PH+3), false);
  const p = at(140, 176, 180);
  run();
  assert.ok(!p.dodge, 'no leap toward the map edge');
  frames(35);
  assert.ok(p.roof && !(p.dropT > 0), 'still on the roof');
});

test('generated district: every aimed landing is on a real roof, inside it, clear of its props, and she stays there', () => {
  let n = 0, played = 0;
  for (const b of buildings) for (let k = 0; k < 16; k++) {
    const a = k*Math.PI/8, x = b.x+b.pw/2+Math.cos(a)*(b.pw/2-14), y = b.y+b.ph/2+Math.sin(a)*(b.ph/2-14);
    for (const turn of [-.2, 0, .2]) {
      const P = leapPlan(x, y, Math.cos(a+turn), Math.sin(a+turn), b.roofHeight, true);
      if (P?.kind !== 'land') continue; n++;
      assert.ok(P.to && buildings.includes(P.to) && P.to !== b, 'a real roof, another one');
      assert.ok(roofAt(P.land.x, P.land.y) === P.to && margin(P.to, P.land.x, P.land.y) >= AIM.side, 'well inside it');
      assert.ok(propClear(P.land.x, P.land.y, 6.6), 'clear of what stands on it');
      if (turn || k % 4) continue;
      // Play some of them for real: she lands there, and keeps running without leaving it.
      played++;
      Object.assign(G.player, fresh);
      const p = stand(x, y, a, .3, true, 2);
      keys.add('KeyW'); keys.add('ShiftLeft');
      let leapt = false;
      for (let i = 0; i < 90 && !(leapt && !p.dodge); i++) { step(); leapt ||= !!p.dodge?.leap; ok(p, 'land'); }
      if (!leapt) { keys.clear(); continue; }
      assert.equal(holds(p), 'roof', 'down on the roof');
      keys.delete('ShiftLeft');                         // on at a jog: the parapet has her, and no push has gone on long enough
      for (let i = 0; i < 20; i++) { step(); ok(p, 'land after'); }
      keys.clear();
      assert.ok(p.roof && !(p.dropT > 0), 'still on a roof');
    }
  }
  assert.ok(n > 40 && played > 5, `${n} landings, ${played} played`);
});

test('5. a prop in the way does not cut a landing short, and backing off it does not drop her', () => {
  const p = at(1200, 196, 5);
  run();
  const P = p.dodge.plan;
  settle(p, '5');
  if (P.kind === 'land') assert.ok(Math.hypot(p.x-P.land.x, p.y-P.land.y) < 4, `landed on the ring (${p.x.toFixed(1)} against ${P.land.x.toFixed(1)})`);
  keys.add('KeyS'); frames(30); keys.clear();
  assert.ok(p.roof && !(p.dropT > 0), 'backing off: still up');
});

test('6. a climb at a corner comes over clear of the corner, and a step sideways does not drop her', () => {
  const p = at(936, 546, 180, .3, false);
  keys.add('KeyW'); keys.add('ShiftLeft'); frames(70); keys.clear();
  assert.ok(p.roof && sound(roofAt(p.x, p.y), p.x, p.y, 6.5), `up and somewhere sound (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  keys.add('KeyD'); frames(30); keys.clear();
  assert.ok(p.roof && !(p.dropT > 0), 'still up');
});

test('the parapet holds even where she has been put too near the wall: no nearer, though she can move along it or in', () => {
  const b = buildings[5], p = at(b.x+b.pw/2, b.y+b.ph/2, 0);
  Object.assign(p, { x: b.x+b.pw-4, y: b.y+b.ph/2 });
  const m0 = margin(b, p.x, p.y);
  moveEntity(p, 3, 0); assert.ok(margin(b, p.x, p.y) >= m0, 'not out');
  moveEntity(p, 0, 4); assert.ok(Math.abs(p.y-(b.y+b.ph/2+4)) < 1e-9, 'along it');
  moveEntity(p, -3, 0); assert.ok(margin(b, p.x, p.y) > m0, 'in');
});

test('7. a step-off is committed once she is up on the coping: let go, and she still goes over, cleanly', () => {
  const p = at(916, 660, 0);
  keys.add('KeyW');
  for (let i = 0; i < 200 && !p.overEdge; i++) step();
  assert.ok(p.overEdge, 'over the coping');
  keys.clear();
  settle(p, '7');
  assert.ok(!p.roof && roomAt(p.x, p.y, girth(p)), 'down on the street');
});

test('8. the camera keeps her in frame down a wall: every heading, low and high pitch, tall roofs', () => {
  const tall = [...buildings].sort((a, b) => b.roofHeight-a.roofHeight).slice(0, 2), low = buildings.find(b => b.roofHeight < 7);
  let checked = 0, happened = 0;
  for (const b of [...tall, low]) for (const deg of [0, 90, 180, 270]) for (const pitch of [-.1, 0, .5]) for (const c of [true, false]) {
    const a = deg*Math.PI/180, x = b.x+b.pw/2+Math.cos(a)*(b.pw/2-14-20), y = b.y+b.ph/2+Math.sin(a)*(b.ph/2-14-20);
    const p = at(x, y, deg, pitch);
    keys.add('KeyW'); if (c) keys.add('KeyC');
    let outside = 0, n = 0, worst = 0;
    for (let i = 0; i < 200; i++) {
      step();
      if (!p.climb && !(p.dropT > 0) && !p.landing && !p.overEdge) { if (n) break; continue; }
      n++;
      const v = _debug.actors.get(p).g.position.clone(); v.y += .75; v.project(_debug.camera);
      const m = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
      worst = Math.max(worst, m); if (m > 1) outside++;
    }
    keys.clear();
    if (n > 10) happened++;
    assert.equal(outside, 0, `${deg} deg, pitch ${pitch}, ${c ? 'climbing' : 'stepping'} down: out of frame ${outside} of ${n} (worst ${worst.toFixed(2)})`);
    checked++;
  }
  assert.ok(checked >= 60 && happened >= 50, `${happened} of ${checked} went down a wall`);
});

test('9. the Warden cannot grab her off a wall she has caught high up', () => {
  const p = at(864, 560, -90);
  G.stage = 5;
  const k = spawnKeeper();
  Object.assign(k, { x: 864, y: 340, spawnT: 0, hp: 65 });
  G.filing = { phase: 'reach', t: 7 };
  pressed.add('Space');
  let grabbed = false;
  for (let i = 0; i < 34; i++) { step(); grabbed ||= G.filing?.phase === 'held'; }
  assert.ok(!grabbed && !k.grip, 'not while she is up the wall');
  k.alive = false; k.away = true; G.ents.splice(G.ents.indexOf(k), 1); G.registrar = null; G.filing = null; G.stage = 4;
});

// Since the switching review (2026-12-23) Tab mid-move is refused (src/switching.js whyNot 'move'): handing over
// would land her for free. She finishes the pull-up herself, over the top, and Max can be played from there.
test('10. switching to Max mid-catch: refused until she is over the top, never in the wall', () => {
  const p = at(864, 560, -90);
  G.op.unlocked = true; G.op.down = 0; G.swapCd = 0;
  pressed.add('Space'); step();
  assert.equal(p.dodge.plan.kind, 'catch');
  pressed.add('Tab'); step();
  assert.equal(G.control, 'wren', 'not mid-leap');
  while (p.dodge) step();
  assert.ok(p.climb?.caught, 'hanging from the coping');
  pressed.add('Tab'); step();
  assert.equal(G.control, 'wren', 'not hanging from the coping either');
  for (let i = 0; i < 240 && p.climb; i++) step();
  assert.equal(holds(p), 'roof', `up on the roof by herself (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  pressed.add('Tab'); step();
  assert.equal(G.control, 'tick', 'from the roof, Max: ' + JSON.stringify(whyNot()));
  for (let i = 0; i < 60; i++) step();
  pressed.add('Tab'); frames(50);
  assert.equal(G.control, 'wren');
  assert.equal(holds(p), 'roof', `still on the roof (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
});

test('11. a leap at nothing that comes down on a corner of a roof is put onto it, and gathers there', () => {
  const p = at(664, 240, 100);
  pressed.add('Space'); step();
  settle(p, '11');
  frames(20); ok(p, '11 after');
  if (p.roof) assert.ok(sound(roofAt(p.x, p.y), p.x, p.y, 6.5) && !(p.dropT > 0), 'on it, and staying');
  else assert.ok(roomAt(p.x, p.y, girth(p)), 'or a clean miss, on the street');
});

test('12. a push into one face does not carry over to the next at a corner', () => {
  const p = at(916.35, 692.35, 0);
  keys.add('KeyW'); frames(23); keys.clear();
  keys.add('KeyD'); frames(12); keys.clear();
  assert.ok(p.roof && !(p.dropT > 0) && !p.overEdge, 'still up: the new face needs its own push');
});

test('13. a stick barely off centre is not a push; a firm one steps off; a light one climbs down', async () => {
  const { touchDown, touchMove, touchUp, pad, layout } = await import('../src/touch.js');
  const { useDevice, moveAxes } = await import('../src/input.js');
  const cases = [[.15, 'none'], [.5, 'down'], [1.05, 'off']];
  for (const [k, want] of cases) {
    const p = at(720, 625, 0);
    useDevice('touch'); layout();
    touchDown(1, 180, 520); touchMove(1, 180, 520-k*pad.stick.r);
    const amt = moveAxes().amt;
    let down = false, off = false;
    for (let i = 0; i < 150; i++) { step(); down ||= !!p.climb?.down; off ||= !!p.overEdge; }
    touchUp(1, 180, 520); step();
    const got = down ? 'down' : off ? 'off' : 'none';
    assert.equal(got, want, `stick at ${k} of the ring (amt ${amt.toFixed(3)})`);
  }
  useDevice('keys');
});

test('14. a rise of 2.2 is the same at every roof, however the sum rounds', () => {
  const a = buildings[11], b = buildings[15];
  assert.ok(Math.abs(b.roofHeight-a.roofHeight-2.2) < 1e-9);
  assert.equal(leapPlan(384, 272, 0, 1, a.roofHeight, true)?.kind, 'land');
  assert.equal(leapPlan(384, 272, 0, 1, b.roofHeight-2.2-1e-12, true)?.kind, 'land');
});

test('a full leap is still the full leap', () => assert.ok(Math.abs(FULL-313.2) < .01 && T === 32));

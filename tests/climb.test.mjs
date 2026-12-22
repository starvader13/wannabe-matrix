// The climb up a building's face and the wall run off one (owner, 2026-12-22: "the climbing wall and jumping from the
// wall does not look that good"). The climb is a real climb now: she goes up the face, catches the coping and goes over
// it, and her position follows the body the whole way. The wall run puts her feet on the wall and the kick comes off
// it in an arc that lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { keys, pressed, endFrame } from '../src/input.js';
import { makePlayer, updatePlayer, STAMINA, CLIMB_IN, climbU } from '../src/player.js';
import { physics } from '../src/combat.js';
import { cars } from '../src/traffic.js';
import { things } from '../src/things.js';
import { T, W, tiles, BUILD, clearSolids } from '../src/world.js';
import { CLIMB, climbTime, climbHeight, climbOut, wallRise, WALL, KICK_AIR, kickHeight } from '../src/traversal.js';
import { init, people, THREE } from '../tools/anim/headless.mjs';

const wall = 20*T, x = 18*T;
// Iris on the street, pushing up the map into a row of building tiles, with Shift held.
function scene() {
  cars.length = things.length = 0;
  tiles.fill(0); clearSolids();
  tiles.fill(BUILD,20*W);
  endFrame(); keys.clear(); keys.add('KeyW'); keys.add('ShiftLeft');
  const p = makePlayer(x,wall-7);
  Object.assign(p,{vx:0,vy:140,facing:Math.PI/2,gear:1,stamina:100});
  Object.assign(G,{started:true,realm:'sim',control:'wren',is3d:true,stage:3,rank:2,player:p,ents:[p],ushers:[],
    moveYaw:Math.PI/2,shake:0,hitstop:0,slow:false,dialog:null,over:null,fade:null,help:false,code:false,dip:0,t:0});
  return p;
}
function frame(dt=1/60) { updatePlayer(dt); physics(G.player,dt); G.t += dt; endFrame(); }
const out = p => wall-p.y;                 // how far her centre is from the face (pixels; below zero over the roof)

test('the climb takes about a second, longer for a taller building and quicker out of a sprint', () => {
  for (const h of [5.2,7.2,11.8,18.4]) {
    assert.ok(climbTime(h,false) >= .79 && climbTime(h,false) <= 1.11, 'held '+h);
    assert.ok(climbTime(h,true) < climbTime(h,false) && climbTime(h,true) >= .69, 'sprint '+h);
  }
  assert.ok(climbTime(18.4,false) > climbTime(5.2,false));
});

test('her height goes up the face, onto the coping and down onto the roof without a jump', () => {
  for (const h of [5.2,7.2,18.4]) {
    assert.equal(climbHeight(0,h),0);
    assert.ok(Math.abs(climbHeight(1,h)-h) < 1e-9);
    assert.ok(Math.abs(climbHeight(CLIMB.over,h)-(h+CLIMB.lip)) < 1e-9, 'up on the coping');
    let last = 0, step = 0;
    for (let i = 1; i <= 1000; i++) {
      const u = i/1000, y = climbHeight(u,h);
      step = Math.max(step,Math.abs(y-last));
      if (u <= CLIMB.catch) assert.ok(y >= last-1e-9, 'never slips back on the way up');
      last = y;
    }
    assert.ok(step < h*.012, 'no jump in height: '+step);
    // Her hands reach the coping at the catch: the hang is her reach below it.
    assert.ok(Math.abs(climbHeight(CLIMB.catch,h)-(h+CLIMB.lip-CLIMB.reach)) < 1e-9);
  }
  // Off the face only once she is over it.
  assert.equal(climbOut(CLIMB.hang-.01,7,15),7);
  assert.ok(climbOut(CLIMB.over,7,15) < 0 && climbOut(1,7,15) === -15);
});

test('a climb follows her body: no teleport, on the roof only once over the edge, breath spent once', () => {
  for (const fps of [30,60,120]) {
    const p = scene(), dt = 1/fps;
    let n = 0;
    while (!p.climb && n < fps) { frame(dt); n++; }
    assert.ok(p.climb && !p.roof, 'the push starts a climb at '+fps+' Hz');
    assert.ok(n*dt <= CLIMB_IN.fast+.05, 'straight out of a sprint it starts quickly');
    assert.equal(G.floaters.filter(f => f.text === 'UP').length,0,'no floating label');
    const breath = p.stamina, d0 = out(p);
    let prevX = p.x, prevY = p.y, prevH = 0, roofAt = null, maxStep = 0, maxRise = 0;
    while (p.climb) {
      frame(dt); n++;
      const u = climbU(p) ?? 1, h = p.climb ? climbHeight(u,p.climb.h) : CLIMB.flat;
      maxStep = Math.max(maxStep,Math.hypot(p.x-prevX,p.y-prevY));
      maxRise = Math.max(maxRise,Math.abs(h-prevH));
      if (p.climb && u < CLIMB.hang) assert.ok(Math.abs(out(p)-d0) < 1e-6 && !p.roof, 'at the face on the way up');
      if (p.roof && roofAt == null) { roofAt = u; assert.ok(out(p) < 0, 'on the roof only once over the edge'); }
      if (!p.roof) assert.ok(out(p) >= 0, 'over the roof means on it');
      prevX = p.x; prevY = p.y; prevH = h;
      assert.ok(n < 3*fps);
    }
    assert.ok(roofAt > CLIMB.hang && roofAt < 1, 'she goes onto the roof in the mantle: '+roofAt);
    assert.ok(p.roof && out(p) < -p.r, 'standing on the roof, clear of its edge');
    assert.ok(maxStep < 160/fps+.5, 'her position moves a little each frame, never a jump: '+maxStep+' px at '+fps+' Hz');
    assert.ok(maxRise < CLIMB.flat*.25*60/fps, 'and so does her height: '+maxRise);
    assert.ok(p.stamina >= breath-1e-9, 'the breath was spent when she started, not again');
    assert.ok(100-breath === STAMINA.climb, 'a climb costs '+STAMINA.climb);
    assert.ok(G.thought, 'the first climb still has its line');
  }
});

test('let go before the catch and she comes off the wall from where she had got to', () => {
  for (const [stop,big] of [[.18,false],[.36,true]]) {
    const p = scene();
    let n = 0;
    while (!(climbU(p) >= stop) && n < 120) { frame(); n++; }
    const h = climbHeight(climbU(p),p.climb.h), before = out(p);
    keys.delete('KeyW');
    frame();
    assert.ok(!p.climb && !p.roof, 'off the wall');
    if (h < .3) assert.ok(p.landing && !(p.dropT > 0), 'from barely off the ground, onto her feet');
    else {
      assert.ok(p.dropT > 0 && Math.abs(p.dropFrom-h) < .4, 'falling from the height she had reached: '+p.dropFrom+' vs '+h);
      assert.ok(out(p) > before+3, 'pushed back off the face');
      while (p.dropT > 0) frame();
      assert.ok(p.landing && p.landing.big === big, 'and lands '+(big ? 'in the three-point landing' : 'in a crouch'));
    }
  }
  // Dodging off the wall does the same, and so does being hit.
  for (const how of ['dodge','hit']) {
    const p = scene();
    while (!(climbU(p) >= .3)) frame();
    if (how === 'dodge') pressed.add('Space'); else p.stun = .3;
    frame();
    assert.ok(!p.climb && p.dropT > 0, how);
  }
});

test('once her hands are on the coping she is committed and goes over', () => {
  const p = scene();
  while (!(climbU(p) >= CLIMB.catch+.02)) frame();
  keys.clear();
  let n = 0;
  while (p.climb && n < 120) { frame(); n++; }
  assert.ok(p.roof && !p.dropT, 'up and over with nothing held');
});

test('the wall kick comes off the wall in an arc and lands as its follow-through ends', () => {
  const h0 = wallRise(1)-WALL.sink;
  assert.ok(Math.abs(kickHeight(0,h0)-h0) < 1e-9);
  assert.ok(kickHeight(KICK_AIR,h0) < 1e-9, 'down at the end');
  let peak = 0;
  for (let t = 0; t <= KICK_AIR; t += .005) peak = Math.max(peak,kickHeight(t,h0));
  assert.ok(peak > h0 && peak < h0+.2, 'a flat, floating arc: '+peak);
  for (let u = 0; u < 1; u += .01) assert.ok(wallRise(u+.01) >= wallRise(u)-1e-9, 'up the wall in steps, never back down');
  const p = scene();
  pressed.add('Space'); frame();
  assert.ok(p.wallRun && p.wallRun.face === wall, 'she knows where the wall is');
  let n = 0;
  while (p.wallRun) { frame(); n++; }
  assert.ok(p.wallOff && p.atk.kind === 'wallkick', 'off the wall into the kick');
  while (p.wallOff) { frame(); n++; }
  assert.ok(p.landing && !p.landing.big, 'and down onto her feet, with a recovery');
  assert.ok(Math.abs(n/60-(.42+KICK_AIR)) < .05);
});

await init([]);
const V = () => new THREE.Vector3();
// The anim body alone, posed as the 3D view poses Iris, frame by frame.
function body() {
  const b = new people.Body('wren','Iris','player');
  const local = name => b.bones[name].getWorldPosition(V()).sub(b.g.position).applyQuaternion(b.g.quaternion.clone().invert());
  return { b, local };
}

test('on a wall run her loaded shoe is on the wall and stays where it was put down', () => {
  const { b, local } = body(), d = .26, dt = 1/60;
  let held = 0, worst = 0, slide = 0, last = null;
  for (let i = 0; i <= 25; i++) {
    const u = Math.min(1,i*dt/.42), rise = wallRise(u)-WALL.sink*Math.min(1,Math.max(0,(u-WALL.coil)/(1-WALL.coil)));
    b.g.position.y = rise;
    b.update(dt,{ v:4.8, yaw:0, look:0, travel:0, wall:u, wallD:d, rise });
    b.g.updateMatrixWorld(true);
    // The shoe nearest the wall: within a shoe's thickness of it, while a step is loaded and through the coil.
    const feet = ['LeftFoot','RightFoot'].map(local).sort((a,c) => c.z-a.z), on = feet[0];
    const loaded = u < .1 || u > WALL.coil;
    if (loaded) { held++; worst = Math.max(worst,Math.abs(on.z-(d-.055))); }
    if (u > WALL.coil+.05 && last != null) slide = Math.max(slide,Math.abs(on.y+rise-last));
    last = on.y+rise;
    assert.ok(feet.every(f => f.z < d+.02), 'no shoe goes into the wall at u '+u.toFixed(2));
  }
  assert.ok(held > 8 && worst < .03, 'on the wall: '+worst);
  assert.ok(slide < .02, 'pinned through the coil while she sinks into it: '+slide);
});

test('climbing, her hands are on the coping from the catch until she is over it', () => {
  const { b, local } = body(), dt = 1/60, top = 7.2, total = .9, d = .23;
  let held = 0, worst = 0;
  for (let i = 0; i <= total/dt; i++) {
    const u = i*dt/total, rise = climbHeight(u,top), lipY = top+CLIMB.lip-rise;
    b.g.position.y = rise;
    b.update(dt,{ v:0, yaw:0, look:0, travel:0, climb:u, climbTop:top, climbSteps:3, rise, lipY, wallD:d });
    b.g.updateMatrixWorld(true);
    // Through the hang and the pull. Coming over the top the hands let go into the crouch.
    if (u > CLIMB.catch+.01 && u < (CLIMB.hang+CLIMB.over)/2) {
      held++;
      for (const k of ['LeftHand','RightHand']) {
        const h = local(k);
        worst = Math.max(worst,Math.hypot(h.y-(lipY+.01),h.z-(d-.05)));
      }
    }
  }
  assert.ok(held > 10 && worst < .1, 'hands on the coping: off by '+worst);
});

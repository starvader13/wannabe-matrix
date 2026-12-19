import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ATK } from '../src/combat.js';
import { character, cycle, Motion, SPRINT_STRIDE, strikes } from '../src/anim/motion.js';
import { response } from '../src/anim/velocity.js';

const speed = 140/32;
const runner = () => new Motion(character('Wren','player'));

test('focus preserves the gait and takes the same number of steps over the same distance', () => {
  for (const fps of [20,60,144]) {
    const normal = runner(), slow = runner();
    for (let i=0; i<fps; i++) {
      normal.advance(1/fps,{ v:speed, yaw:0 },1);
      slow.advance(1/(.62*fps),{ v:speed*.62, gaitClock:.62, yaw:0 },1);
    }
    assert.equal(slow.sprint,1);
    assert.ok(Math.abs(slow.phase-normal.phase) < 1e-8);
    assert.ok(Math.abs(normal.phase-cycle(normal.p.phase+speed/SPRINT_STRIDE)) < 1e-8);
  }
  const jog = runner();
  jog.advance(.01,{ v:speed*.62 },1);
  assert.equal(jog.sprint,0);
  assert.equal(jog.run,1);
});

test('a short launch opens into full stride and a release finishes on the other foot', () => {
  for (const fps of [20,60,120]) {
    const m = runner(), dt = 1/fps;
    let v = 0, filtered = 0;
    function tick(target) {
      v += (target-v)*response(v,0,target,0,false,dt);
      if (!target && v < 5/32) v = 0;
      filtered += (v-filtered)*(1-Math.exp(-(v > filtered ? 35 : 21)*dt));
      m.advance(dt,{ v:filtered, travelSpeed:v, yaw:0 },1);
    }
    tick(0);
    for (let i=0; i<fps/10; i++) tick(speed);
    assert.ok(m.launch > .85 && m.moving > .5);
    for (let i=0; i<fps; i++) tick(speed);
    assert.equal(m.launch,0);
    assert.ok(Math.abs(m.length-SPRINT_STRIDE) < .001);
    for (let i=0; i<fps/5; i++) tick(0);
    const phase = m.phase;
    assert.ok(m.brake > .5 && m.moving > .5);
    for (let i=0; i<fps; i++) tick(0);
    assert.ok(cycle(m.phase-phase) > .12);
    assert.equal(m.brake,0);
    assert.ok(m.moving < .001);
  }
});

test('reversing or entering an action cannot leave a braking foot behind', () => {
  for (const action of [{yaw:Math.PI},{blow:'jab'},{dodge:true},{vault:0},{wall:0},{leap:0}]) {
    const m = runner();
    m.advance(1/60,{ v:speed,yaw:0 },1);
    m.advance(1/60,{ v:3,travelSpeed:0,yaw:0,...action },1);
    assert.equal(m.stopping,0);
  }
});

test('a person sharing the mesh keeps their own timing', () => {
  const m = new Motion(character('Lee','resident'));
  m.advance(.01,{ v:speed, yaw:0, gaitClock:.62 },1);
  assert.equal(m.clock,1);
  assert.ok(Math.abs(m.length-1.98*m.p.stride) < .0001);
});

// Also exercise the final skeleton where the optional files are installed.
const missing = !['wren','anims'].every(n=>existsSync('assets/people/'+n+'.glb'));
test('the shared sprint plants twice, has flight and loops without a knee snap', {skip:missing}, async () => {
  const {init,people,THREE} = await import('../tools/anim/headless.mjs');
  await init([]);
  const b = new people.Body('wren','Wren','player');
  const dt = SPRINT_STRIDE/speed/80;
  const vec = () => new THREE.Vector3();
  const previous = b.stack.joints.map(()=>new THREE.Quaternion());
  let plants = 0, air = 0, peak = 0, heel = 0;
  for (let i=0; i<320; i++) {
    b.g.position.z += speed*dt;
    b.update(dt,{ v:speed, yaw:0, travel:0, look:0 });
    if (i>=240) {
      plants += b.feet.filter(f=>f.landed).length;
      if (b.feet.every(f=>f.ball.y>.04 && f.foot.getWorldPosition(vec()).y>.11)) air++;
      heel = Math.max(heel,b.bones.LeftFoot.getWorldPosition(vec()).y);
    }
    b.stack.joints.forEach((j,k)=>{
      if (i>=240 && !j.finger) peak = Math.max(peak,previous[k].angleTo(j.b.quaternion)/dt);
      previous[k].copy(j.b.quaternion);
    });
  }
  assert.equal(plants,2);
  assert.ok(air>24 && air<55 && heel>.38);   // shorter, quicker steps kick the heel a little lower
  assert.ok(peak < 30);
  assert.equal(b.clips.drive,new people.Body('wren').clips.drive);
});

test('sprint into a strike still reaches the target on the first recovery sample', {skip:missing}, async () => {
  const {init,people,THREE} = await import('../tools/anim/headless.mjs');
  if (!people.peopleReady()) await init([]);
  for (const kind of ['jab','cross','uppercut','hook','round','sweep','flykick','wallkick','palm']) {
    const b = new people.Body('wren','Wren','player'), clip = strikes[kind];
    for (let i=0; i<40; i++) {
      b.g.position.z += speed/60;
      b.update(1/60,{v:speed,yaw:0,travel:0,guard:true});
    }
    const target = new THREE.Vector3(0,clip[5]==='head' ? 1 : clip[5]==='low' ? .24 : .75,b.g.position.z+.94);
    for (let i=0; i<=6; i++) {
      b.update(ATK[kind].wind/6,{v:1.53,yaw:0,guard:true,blow:kind,target,
        blowPhase:i<6 ? 'windup' : 'recover',blowU:i<6 ? i/6 : 0});
    }
    assert.equal(b.strike.time,clip[2]);
    assert.equal(b.aimWeight,1);
    const contact = b.bones[clip[4]].getWorldPosition(new THREE.Vector3());
    assert.ok(contact.distanceTo(b.goal)<.001,kind);
    if (kind==='palm') contact.z+=.027;
    else {
      const marker = clip[4]==='RightFoot' ? 'RightToeBase' : clip[4]+'Middle1';
      b.bones[marker].getWorldPosition(contact);
    }
    assert.ok(contact.distanceTo(target)<.001,kind);
  }
});

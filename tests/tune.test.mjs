// The owner's sprint settings (src/anim/sprint.json) and the sprint camera (src/feel.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { LIMITS, DEFAULTS, SAVED, problems, real } from '../src/anim/tune.js';
import { makeFeel, feel, lensScale } from '../src/feel.js';

test('the saved settings file is valid and bad ones are refused', () => {
  const file = JSON.parse(readFileSync('src/anim/sprint.json','utf8'));
  assert.deepEqual(problems(file),[]);
  assert.deepEqual(SAVED,file);
  assert.deepEqual(problems(DEFAULTS),[]);
  for (const bad of [{...DEFAULTS,lean:7},{...DEFAULTS,arms:83},{...DEFAULTS,stride:2.36},{...DEFAULTS,extra:1},{...DEFAULTS,knees:true},{...DEFAULTS,version:2},null,[]])
    assert.ok(problems(bad).length,JSON.stringify(bad));
});

test('the save server reads the same limits as the game', () => {
  const py = `import importlib.util,json;s=importlib.util.spec_from_file_location('s','serve.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(json.dumps(m.limits()))`;
  const lim = JSON.parse(execFileSync('python3',['-c',py],{env:{...process.env,MIND_ENV_FILE:'/nonexistent/.env'}}).toString());
  assert.deepEqual(lim,LIMITS);
});

const TUNE = real(DEFAULTS);
const run = (f, n, i = {}) => { for (let k=0; k<n; k++) feel(f,{ vx:140, vy:0, shift:true, go:true, yaw:0, want:5.4, clear:5.4, tune:TUNE, ...i },1/60); return f; };

test('the chase opens the lens and closes on the shoulder after the initial push', () => {
  const f = run(makeFeel(),90);
  // Behaviour, not today's numbers: a wider lens, a settled push, and a boom
  // shortened by exactly the lens ratio so the wider view alone keeps her size.
  assert.ok(f.fov > 60 && f.fov < 75, f.fov);
  assert.ok(Math.abs(f.lens-lensScale(f.fov)) < 1e-12);
  assert.ok(f.wind > .9);
  // The delayed move-in then brings her noticeably closer, but never a lunge.
  const kept = 5.4*f.lens, close = kept+f.extra, grow = kept/close;
  assert.ok(grow > 1.08 && grow < 1.35, 'projected size change '+grow.toFixed(3));
  // Over the shoulder and a little lower: small offsets that never hide her.
  assert.ok(f.side > .05 && f.side < .4 && f.drop > .1 && f.drop < .6 && f.lower > 0 && f.lower < f.side);
  assert.ok(Math.abs(lensScale(58)-1) < 1e-12);
});

test('calm camera, a strike and slowed time take the sprint camera away', () => {
  for (const i of [{ still:true },{ block:true }]) {
    const f = run(makeFeel(),90,i);
    assert.equal(f.fov,58); assert.equal(f.roll,0); assert.equal(f.leadX,0);
  }
  // A jab winds up in 90 ms; Q gets 140 ms to clear the sprint before the green look takes over.
  for (const [i,n] of [[{ attacking:true },6],[{ slow:true },9]]) {
    const f = run(makeFeel(),90);
    run(f,n,i);
    assert.ok(f.fov < 58.5, JSON.stringify(i)+' '+f.fov);
  }
  const f = run(makeFeel(),90);
  run(f,6,{ slow:true });
  assert.ok(f.wind < .05);
});

test('one push per Shift press, never from holding it', () => {
  const f = makeFeel();
  run(f,1,{ vx:0, shift:false });
  let pushes = 0;
  for (let k=0; k<120; k++) { feel(f,{ vx:140, vy:0, shift:true, go:true, yaw:0, want:5.4, clear:5.4, tune:TUNE },1/60); pushes += f.launched; }
  assert.equal(pushes,1);
  feel(f,{ vx:140, vy:0, shift:false, go:true, yaw:0, want:5.4, clear:5.4, tune:TUNE },1/60);
  feel(f,{ vx:140, vy:0, shift:true, go:true, yaw:0, want:5.4, clear:5.4, tune:TUNE },1/60);
  assert.ok(f.launched && f.launchAmp < .5);
});

test('the camera leans into a real turn only', () => {
  const f = run(makeFeel(),90);
  for (let k=0; k<20; k++) { const a = k*.05; feel(f,{ vx:140*Math.cos(a), vy:140*Math.sin(a), shift:true, go:true, yaw:k*.3, want:5.4, clear:5.4, tune:TUNE },1/60); }
  assert.ok(f.roll < -.01 && f.roll > -1.3*Math.PI/180);
  const g = run(makeFeel(),90);
  for (let k=0; k<20; k++) feel(g,{ vx:140, vy:0, shift:true, go:true, yaw:k*.3, want:5.4, clear:5.4, tune:TUNE },1/60);
  assert.ok(Math.abs(g.roll) < 1e-6);
});

// Every preset and the extremes still plant twice, fly, and stay inside the joint limits.
const missing = !['wren','anims'].every(n=>existsSync('assets/people/'+n+'.glb'));
test('tuned sprints keep their feet', {skip:missing}, async () => {
  const {init,people,THREE} = await import('../tools/anim/headless.mjs');
  if (!people.peopleReady()) await init([]);
  const ends = Object.fromEntries(['lean','knees','arms','stride','spring'].map(k=>[k,[LIMITS[k][0],LIMITS[k][1]]]));
  const tunes = [
    { lean:3, knees:5, arms:110, stride:228, spring:90 }, { lean:-4, knees:-5, arms:90, stride:246, spring:105 },
    Object.fromEntries(Object.entries(ends).map(([k,v])=>[k,v[1]])), Object.fromEntries(Object.entries(ends).map(([k,v])=>[k,v[0]])),
    { ...Object.fromEntries(Object.entries(ends).map(([k,v])=>[k,v[0]])), stride:250 },
  ];
  const vec = () => new THREE.Vector3();
  for (const t of tunes) {
    const tune = real({ ...DEFAULTS, ...t });
    for (const speed of [140/32, 165.2/32]) {
      const b = new people.Body('wren','Iris','player',tune), dt = tune.stride/speed/80;
      const previous = b.stack.joints.map(()=>new THREE.Quaternion());
      let plants = 0, air = 0, peak = 0;
      for (let i=0; i<320; i++) {
        b.g.position.z += speed*dt;
        b.update(dt,{ v:speed, yaw:0, travel:0, look:0 });
        if (i>=240) {
          plants += b.feet.filter(f=>f.landed).length;
          if (b.feet.every(f=>f.ball.y>.04 && f.foot.getWorldPosition(vec()).y>.11)) air++;
        }
        b.stack.joints.forEach((j,k)=>{
          if (i>=240 && !j.finger) peak = Math.max(peak,previous[k].angleTo(j.b.quaternion)/dt);
          previous[k].copy(j.b.quaternion);
        });
      }
      const what = JSON.stringify(t)+' at '+speed.toFixed(2);
      assert.equal(plants,2,what);
      assert.ok(air>15 && air<60,what+' air '+air);
      assert.ok(peak < 34,what+' peak '+peak.toFixed(1));
      assert.notEqual(b.clips.drive,new people.Body('wren').clips.drive);
    }
  }
});

// Sample the rendered rig including the pose layers and IK, in world units.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { AUTHORED, DEFAULTS, LIMITS, real } from '../src/anim/tune.js';
import { cycle, JOG_STRIDE, mix } from '../src/anim/motion.js';
import { response } from '../src/anim/velocity.js';
import { feel, makeFeel, sprintBoom } from '../src/feel.js';

const skip = !['wren','anims'].every(n=>existsSync('assets/people/'+n+'.glb'));
const speed = 140/32, roof = speed*1.18;
async function rig() {
  const api = await import('../tools/anim/headless.mjs');
  if (!api.people.peopleReady()) await api.init([]);
  return api;
}

test('both halves of the sprint read across the default 693 by 417 chase view', {skip}, async () => {
  const {people,THREE} = await rig();
  const b = new people.Body('wren','Wren','player',AUTHORED);
  const f = makeFeel(), dt = AUTHORED.stride/speed/64;
  const input = {shift:true,go:true,vx:0,vy:140,yaw:Math.PI/2,want:5.4,clear:5.4,tune:AUTHORED};
  for (let i=0;i<240;i++) feel(f,input,1/60);
  const cam = new THREE.PerspectiveCamera(f.fov,693/417,.1,900);
  const x = -.42-f.side+f.leadX, y = 1.45-f.drop, z = f.leadZ, angle = .26-f.lower;
  const boom = sprintBoom(f,5.4);
  cam.position.set(x,y+Math.sin(angle)*boom,z-Math.cos(angle)*boom);
  cam.lookAt(x,y+.15,z);
  cam.updateMatrixWorld();
  const pos = key => b.bones[key].getWorldPosition(new THREE.Vector3()).sub(b.g.position);
  const gaps = [];
  for(let i=0;i<192;i++) {
    b.g.position.z+=speed*dt;
    b.update(dt,{v:speed,travelSpeed:speed,go:true,yaw:0,travel:0,look:0});
    if(i<128) continue;
    gaps.push(346.5*Math.abs(pos('LeftHand').project(cam).x-pos('RightHand').project(cam).x));
    const axis = pos('Head').sub(pos('Hips'));
    // The previous minimum forced her into the rejected crouch.
    const pitch=Math.atan2(axis.z,axis.y)*180/Math.PI;
    assert.ok(pitch>11 && pitch<23);
    assert.ok(pos('Hips').y>.57,'stay tall through support');
    for (const foot of b.feet) if (foot.locked) {
      const joint=foot.foot.parent, knee=joint.getWorldPosition(new THREE.Vector3());
      const thigh=joint.parent.getWorldPosition(new THREE.Vector3()).sub(knee);
      const shin=foot.foot.getWorldPosition(new THREE.Vector3()).sub(knee);
      assert.ok(thigh.angleTo(shin)>130*Math.PI/180,'extend the loaded leg');
    }
  }
  // Keep the hands distinct even as the forward fist comes inside the shoulder.
  assert.ok(Math.min(...gaps)>15 && Math.max(...gaps)>35);
});

test('the first six frames commit to sprint, and only releasing the keys starts the catch', {skip}, async () => {
  const {people} = await rig();
  const b = new people.Body('wren','Wren','player',AUTHORED);
  const dt=1/42;
  let v=0, actual=0;
  function frame(target,go) {
    actual+=(target-actual)*response(0,actual,0,target,false,dt);
    v=mix(v,actual,actual>v?35:21,dt);
    b.g.position.z+=actual*dt;
    b.update(dt,{go,v,travelSpeed:actual,yaw:0,travel:0,look:0});
  }
  for(let i=0;i<12;i++) frame(0,false);
  for(let i=0;i<6;i++) frame(speed,true);
  assert.ok(b.motion.sprint>.8);
  for(let i=0;i<30;i++) frame(speed,true);
  actual=58/32; // side of the car in the capture
  for(let i=0;i<16;i++) {
    frame(58/32,true);
    assert.equal(b.motion.stopping,0);
  }
  for(let i=0;i<30;i++) frame(speed,true);
  frame(0,false);
  assert.ok(b.motion.stopping>0 && b.motion.brake>0);
});

test('the shoe stays on the street through load at game and focus speeds', {skip}, async () => {
  const {people,THREE} = await rig();
  for (const [v,clock,stride] of [[speed,1,AUTHORED.stride],[roof,1,AUTHORED.stride],
    [speed*.62,.62,AUTHORED.stride],[speed*.62,1,JOG_STRIDE]]) {
    const b = new people.Body('wren','Wren','player',AUTHORED);
    const mesh = b.meshes[0], a = mesh.geometry.attributes, shoes = [[],[]];
    for (let j=0;j<a.position.count;j++) if (a._zone.getX(j)===5)
      shoes[+(a.position.getX(j)<0)].push(j);
    const dt=stride/v/96, starts=[null,null], p=new THREE.Vector3();
    let steps=0, frames=0;
    for(let i=0;i<288;i++) {
      b.g.position.z+=v*dt;
      b.update(dt,{v,travelSpeed:v,yaw:0,travel:0,look:0,gaitClock:clock});
      if(i<192) continue;
      b.g.updateMatrixWorld(true);
      for(let k=0;k<2;k++) {
        const f=b.feet[k], u=cycle(b.phase+.5*k);
        if(f.landed) steps++;
        // Select the interval independently of the solver's lock flag.
        if(u<.32 || u>.465) { starts[k]=null; continue; }
        frames++;
        const ball=f.toe.getWorldPosition(p);
        starts[k] ??= ball.clone();
        assert.ok(f.locked && starts[k].distanceTo(ball)<.00005, 'stationary forefoot');
        let low=Infinity;
        for (const j of shoes[k]) low=Math.min(low,mesh.getVertexPosition(j,p).applyMatrix4(mesh.matrixWorld).y);
        assert.ok(Math.abs(low)<.004,'rubber at floor level '+low);
      }
    }
    assert.equal(steps,2);
    assert.ok(frames>=26 && frames<=30);
    assert.ok(Math.abs(b.motion.rate*clock*stride-v)<1e-6);
  }
});

test('all 32 limits of the five body controls keep two alternating roof plants', {skip}, async () => {
  const {people} = await rig();
  for(let bits=0;bits<32;bits++) {
    const o={...DEFAULTS};
    ['lean','knees','arms','stride','spring'].forEach((key,j)=>o[key]=LIMITS[key][(bits>>j)&1]);
    const tune=real(o), b=new people.Body('wren','Wren','player',tune);
    const dt=tune.stride/roof/96, plants=[];
    const joints=b.stack.joints.filter(j=>!j.finger), prev=joints.map(j=>j.b.quaternion.clone());
    let peak=0;
    for(let i=0;i<288;i++) {
      b.g.position.z+=roof*dt;
      b.update(dt,{v:roof,yaw:0,travel:0,look:0});
      if (i>=192) for(const f of b.feet) {
        if(f.landed) plants.push(f.sign);
        assert.ok(f.slide<.001);
      }
      joints.forEach(({b:bone},k)=>{
        if(i>=192) peak=Math.max(peak,prev[k].angleTo(bone.quaternion)/dt);
        prev[k].copy(bone.quaternion);
      });
    }
    assert.equal(plants.length,2);
    assert.equal(plants[0],-plants[1]);
    assert.ok(peak<34, JSON.stringify(o)+' peak '+peak);
  }
});

test('launch, Shift, corners, sharp cuts and catches keep a stable plant across frame rates', {skip}, async () => {
  const {people} = await rig();
  for(const fps of [30,60,120]) for (const action of ['start','shift','corner','cut','stop']) for(let i=0;i<8;i++) {
    const b=new people.Body('wren','Wren','player',AUTHORED), dt=1/fps;
    const start=action==='start'?0:action==='shift'?speed*.62:speed;
    let vx=0,vz=start,v=start, pins=0, max=0, surge=0;
    b.motion.phase=i/8;
    const joints=b.stack.joints.filter(j=>!j.finger), prev=joints.map(j=>j.b.quaternion.clone());
    for(let frame=-fps;frame<fps;frame++) {
      const yaw=action==='corner'?Math.PI/2*Math.max(0,Math.min(1,(frame+1)*dt/.38)):
        action==='cut' && frame>=0 ? (i%2 ? -1 : 1)*Math.PI/2 : 0;
      const target=frame<0 ? start : action==='stop' ? 0 : speed;
      const x=target*Math.sin(yaw),z=target*Math.cos(yaw),k=response(vx,vz,x,z,false,dt);
      vx+=(x-vx)*k; vz+=(z-vz)*k;
      if(!target && Math.hypot(vx,vz)<5/32) vx=vz=0;
      const actual=Math.hypot(vx,vz);
      v=mix(v,actual,actual>v?35:21,dt);
      b.g.position.x+=vx*dt; b.g.position.z+=vz*dt;
      b.update(dt,{v,travelSpeed:actual,yaw,travel:Math.atan2(vx,vz),look:yaw});
      if(frame>=0) {
        surge=Math.max(surge,b.motion.launch,b.motion.surge || 0);
        for(const f of b.feet) if(f.locked && !f.landed) {
          pins++;
          assert.ok(f.slide<.001,action+' '+fps+' '+i+' '+f.slide);
        }
      }
      joints.forEach(({b:bone},n)=>{
        if(frame>=0) max=Math.max(max,prev[n].angleTo(bone.quaternion));
        prev[n].copy(bone.quaternion);
      });
    }
    assert.ok(pins>=fps*.14);
    // Shift from a jog is no longer an event for the body: no loading dip, no launch.
    if (action==='shift') assert.equal(surge,0);
    if (action==='shift' || action==='cut' || action==='corner')
      assert.ok(max/dt < 34, action+' angular rate '+max/dt);
    if (action==='stop') assert.ok(b.feet.every(f=>f.locked));
  }
});

test('leap carries one leading knee over the gap and lands on it from either side', {skip}, async () => {
  const {people,THREE}=await rig();
  const sides=new Set();
  for(let i=0;i<16;i++) {
    const b=new people.Body('wren','Wren','player',AUTHORED);
    b.update(.016,{v:roof,yaw:0});
    b.motion.phase=i/16;
    for(let frame=1;frame<=35;frame++) {
      const u=frame/35;
      b.g.position.z+=540/32*.58/35;
      b.update(.58/35,{v:4,leap:u,yaw:0});
      assert.ok(b.feet.every(f=>!f.landed && !f.locked));
      if(u>.4 && u<.75) {
        const dz=b.bones.LeftLeg.getWorldPosition(new THREE.Vector3()).z-b.bones.RightLeg.getWorldPosition(new THREE.Vector3()).z;
        assert.ok(dz*b.motion.lead>.3);
      }
    }
    sides.add(b.motion.lead);
    b.update(1/60,{v:roof,yaw:0,landing:{big:false,t:.22,total:.22}});
    assert.ok(b.feet.find(f=>f.sign===b.motion.lead).landed);
  }
  assert.equal(sides.size,2);
});

test('a missed roof settles on both soles with the knees bending forward', {skip}, async () => {
  const {people,THREE}=await rig();
  for (let i=0;i<16;i++) {
    const b=new people.Body('wren','Wren','player',AUTHORED), yaw=i*Math.PI/8;
    b.g.position.set(86,0,113);
    const forward=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const depth=bone=>bone.getWorldPosition(new THREE.Vector3()).sub(b.g.position).dot(forward);
    let v=roof, loaded=0;
    for (let k=-20;k<52;k++) {
      if (k===0) b.motion.phase=i/16;
      v=mix(v,k<0?roof:k<26?2.625:0,21,1/60);
      b.g.position.addScaledVector(forward,v/60);
      b.update(1/60,{v,yaw,travel:yaw,look:yaw,drop:k>=0 && k<26?k/25.2:null,
        landing:k>=26?{big:true,total:.5,t:.5-(k-26)/60}:null});
      if(b.land<.999) continue;
      loaded++;
      for(const f of b.feet) {
        const knee=f.foot.parent;
        assert.ok(depth(knee)>(depth(f.foot)+depth(knee.parent))*.5+.025);
        assert.ok(Math.abs(f.ball.y-f.sole)<.001);
      }
    }
    assert.ok(loaded>10);
  }
});

test('a wall cannot trigger launch and the actual zero-velocity leap retains wind and lens', () => {
  const f=makeFeel(), input={shift:true,go:true,vx:0,vy:0,roof:true,yaw:0,want:5.4,clear:5.4,tune:AUTHORED};
  const run=()=>feel(f,input,1/60);
  assert.equal(run().launched,false);
  input.vx=roof*32;
  assert.equal(run().launched,true);
  for(let j=0;j<90;j++) run();
  const boom=f.lens*5.4+f.extra;
  input.vx=0;
  for(let j=0;j<=34;j++) {
    input.leap=j/35;
    run();
    if (j===18) assert.ok(f.fov>69 && f.wind>1 && f.lens*5.4+f.extra>boom);
    assert.ok(!f.launched && f.run>.99);
  }
  input.leap=null; input.landing=true; input.vx=65;
  assert.equal(run().launched,false);
});

test('lab runs independent saved and draft chase cameras through a roof crossing', {skip}, async () => {
  await rig();
  const {Study}=await import('../tools/anim/studies.js');
  const a=new Study('rooftop',{tune:AUTHORED});
  const b=new Study('rooftop',{tune:real({...DEFAULTS,speed:0,push:0})});
  a.advance(1.56); b.advance(1.56);
  assert.ok(a.camera.fov>69);
  assert.equal(b.camera.fov,58);
  assert.ok(a.people[0].g.position.y>.93);
  assert.equal(a.people[0].phase,b.people[0].phase);
  a.advance(1);
  assert.ok(a.people[0].motion.sprint>.99 && a.people[0].g.position.y===0);
});

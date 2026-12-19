// Sample Wren, including the game's input ramp and speed filter.
import { readFileSync } from 'node:fs';
import { init, people, THREE } from './headless.mjs';
import { mix, cycle } from '../../src/anim/motion.js';
const SPRINT_PULL = 0;           // the sprint camera now lives in src/feel.js
import { response } from '../../src/anim/velocity.js';

await init([]);
const tag = process.argv[2] || 'after';
// The old path still drives the town. Keep Wren's identity and turn off
// just the new locomotion for a repeatable comparison.
const baseline = tag==='before' || process.argv.includes('--baseline');
function body(before=baseline) {
  const b = new people.Body('wren','Wren','player');
  if (before) b.motion.p.runner = false;
  return b;
}
const speed = 140/32;
const dt = 1/60;
function tick(b,yaw,v,slow=1) {
  const pull = b.motion.p.runner ? SPRINT_PULL*(b.motion.sprint||0)*b.motion.moving : 0;
  const goal = 5.4 - (slow===1 ? pull : .6);
  const boom = b.boom ?? 5.4;
  b.boom = mix(boom,goal,goal<boom ? 18 : 4.5,dt);
  const x=v*Math.sin(yaw),z=v*Math.cos(yaw);
  const k=response(b.vx||0,b.vz||0,x,z,false,dt);
  b.vx=(b.vx||0)*(1-k)+x*k;
  b.vz=(b.vz||0)*(1-k)+z*k;
  if (!v && Math.hypot(b.vx,b.vz)<5/32) b.vx=b.vz=0;
  b.g.position.x+=b.vx*dt; b.g.position.z+=b.vz*dt;
  const actual=Math.hypot(b.vx,b.vz);
  b.v=mix(b.v||0,actual,actual>(b.v||0)?35:21,dt);
  if(actual>.12)b.travel=Math.atan2(b.vx,b.vz);
  b.update(dt,{yaw,look:yaw,travel:b.travel||0,v:b.v,travelSpeed:actual,gaitClock:slow,ground:()=>0});
}
function warm(v,slow=1,before=baseline) {
  const b=body(before);
  for(let i=0;i<120;i++)tick(b,0,v,slow);
  return b;
}
async function sheets() {
  const {Sheet}=await import('./sprint_sheet.mjs');
  const raw=JSON.parse(readFileSync('_ref/sprint/work/raw.json'));
  const ref=body(), q=new THREE.Quaternion();
  const parent=ref.bones.Hips.parent.getWorldQuaternion(q).invert();
  const side=new Sheet(4), back=new Sheet(4), changes=new Sheet(6);
  const b=warm(speed);
  ref.boom=b.boom;
  const rate=b.motion.rate;
  b.motion.phase=0;
  for(let i=-64;i<16;i++){
    const t=1/(rate*16);
    for(let j=0;j<4;j++){
      b.g.position.z+=t*speed/4;
      b.update(t/4,{v:speed,yaw:0,travel:0,look:0,ground:()=>0});
    }
    if(i<0)continue;
    const frame=(i+1)%16, source=raw[frame], root=source.root;
    for(const [key,bone] of Object.entries(ref.bones))if(source[key])bone.quaternion.fromArray(source[key]);
    ref.bones.Hips.quaternion.premultiply(parent);
    ref.bones.Hips.position.set(root[0]-raw[0].root[0],root[1],root[2]-raw[0].root[2]-(raw[16].root[2]-raw[0].root[2])*frame/16).multiplyScalar(100).applyQuaternion(parent);
    const label=String(frame).padStart(2,'0');
    for(const sheet of [side,back]){
      sheet.draw(ref,2*(frame>>3),frame%8,sheet===back,'FBX  '+label);
      sheet.draw(b,2*(frame>>3)+1,frame%8,sheet===back,tag+'  '+label);
    }
  }
  side.save(tag+'-side');back.save(tag+'-rear');
  for(let k=0;k<3;k++){
    const player=warm(k===0?0:speed);
    for(let i=0;i<=35;i++){
      if(i>0)tick(player,k===2?Math.min(1,i/23)*Math.PI*.5:0,k===1?0:speed);
      if(i%5)continue;
      const label=['start','brake','turn'][k]+'  '+Math.round(i*1000/60)+' ms';
      changes.draw(player,k*2,i/5,false,label);
      changes.draw(player,k*2+1,i/5,true,label);
    }
  }
  changes.save(tag+'-changes');
  if (!baseline) {
    const focus = new Sheet(4);
    for (let k=0;k<2;k++) {
      const v=speed*.62, actor=warm(v,.62,k===0);
      const span=1/(actor.motion.rate*actor.motion.clock*8);
      actor.motion.phase=0;
      for (let i=-17;i<7;i++) {
        const dt=span/10;
        for (let j=0;j<10;j++) {
          actor.g.position.z+=v*dt;
          actor.update(dt,{v,yaw:0,travel:0,look:0,gaitClock:.62,ground:()=>0});
        }
        if (i< -1) continue;
        const label=(k ? 'after' : 'before')+' focus '+(i+1);
        focus.draw(actor,k,i+1,false,label);
        focus.draw(actor,k+2,i+1,true,label);
      }
    }
    focus.save('focus');
  }
}


const deg=180/Math.PI;
const pt=(b,n)=>b.bones[n].getWorldPosition(new THREE.Vector3());
function stats(v,slow) {
  const b=warm(v,slow), step=1/120, mesh=b.meshes[0], attr=mesh.geometry.attributes;
  // Measure the same piece of rubber in both frames, even during toe roll.
  // Zone 5 contains the shoes. The lowest vertex can change at any sample.
  const feet=[1,-1].map(sign=>{
    const list=[];
    for(let j=0;j<attr.position.count;j++){
      if(attr._zone.getX(j)===5 && attr.position.getX(j)*sign>0) list.push({j,p:new THREE.Vector3(),prev:new THREE.Vector3()});
    }
    return {list,side:sign>0?'Left':'Right',low:1};
  });
  const joints=Object.keys(b.bones).filter(n=>/^(Hips|Spine\d?|Neck|Head|(Left|Right)(UpLeg|Leg|Foot|ToeBase|Arm|ForeArm|Hand|Shoulder))$/.test(n));
  const prev={},metrics={},peaks={};
  const sample=(key,x)=>(metrics[key]??=[]).push(x);
  let flight=0,cycles=0;
  const count=Math.round(8/step/b.motion.rate/b.motion.clock);
  for(let i=0;i<=count;i++){
    const before=b.phase;
    b.g.position.z+=v*step;
    b.update(step,{v,yaw:0,look:0,travel:0,gaitClock:slow,ground:()=>0});
    b.g.updateMatrixWorld(true);
    if(i)cycles+=cycle(b.phase-before);
    for(const n of joints) {
      const q=b.bones[n].quaternion;
      if(prev[n])peaks[n]=Math.max(peaks[n]||0,q.angleTo(prev[n])*deg/step);
      (prev[n]??=q.clone()).copy(q);
    }
    const hips=pt(b,'Hips'),head=pt(b,'Head');
    sample('lean',deg*Math.atan2(head.z-hips.z,head.y-hips.y));
    sample('headX',head.x);
    sample('hipY',hips.y);
    for(let f of feet) {
      const n=f.side,p=s=>pt(b,n+s);
      const angle=(a,h,t)=>p(a).sub(p(h)).angleTo(p(t).sub(p(h)))*deg;
      sample('knee',angle('UpLeg','Leg','Foot'));sample('elbow',angle('Arm','ForeArm','Hand'));
      const knee=p('Leg').sub(p('UpLeg'));
      sample('drive',Math.atan2(knee.z,-knee.y)*deg);
      sample('heel',p('Foot').y);sample('handZ',p('Hand').z-hips.z);
      let min=null;
      for(const a of f.list) {
        a.prev.copy(a.p);
        mesh.getVertexPosition(a.j,a.p).applyMatrix4(mesh.matrixWorld);
        if(!min||a.p.y<min.p.y)min=a;
      }
      if(i && min.p.y<=.008 && f.low<=.008)
        sample('slide',Math.hypot(min.p.x-min.prev.x,min.p.z-min.prev.z)/step);
      f.low=min.p.y;
      sample('ground',f.low);
    }
    if(i && feet.every(f=>f.low>.008))flight++;
  }
  console.log('velocity',v,'clock',slow,'length',v*count*step/cycles,'flight %',flight/count*100,'air ms per step',flight*step*500/cycles);
  console.log('metric  min  max  mean  RMS');
  for(const [key,x] of Object.entries(metrics)){
    const mean=x.reduce((a,b)=>a+b,0)/x.length;
    console.log(key,...[Math.min(...x),Math.max(...x),mean,Math.sqrt(x.reduce((a,b)=>a+b*b,0)/x.length)].map(n=>n.toFixed(4)));
  }
  console.log('peak',Object.entries(peaks).sort((a,b)=>b[1]-a[1]).slice(0,6));
}
function bench() {
  const b=warm(speed),s={v:speed,travel:0,yaw:0,look:0,ground:()=>0};
  const times=[];
  for(let j=0;j<160;j++){
    const t=performance.now();
    for(let i=0;i<100;i++){
      b.g.position.z+=speed*dt;
      b.update(dt,s);b.g.updateMatrixWorld();b.skin.update();
    }
    if(j>=40)times.push((performance.now()-t)/100);
  }
  times.sort((a,b)=>a-b);
  console.log('CPU ms, median and p95',times[60],times[114]);
}
// Switch actions at 30 different points in the stride. Include the return.
function sweep() {
  const durations = {vault:30,wall:25,leap:35,dodge:12};
  const actions = ['stop','reverse','bend','sprint',...Object.keys(durations),'guard','strafe','focus'];
  for (const action of actions) {
    let max = 0, worst;
    for (let i=0; i<30; i++) {
      const start = action==='sprint' ? speed*.62 : speed;
      const b = warm(start);
      for (let j=0; j<i; j++) tick(b,0,start);
      const phase = b.phase;
      const joints = b.stack.joints.filter(j=>!j.finger);
      const last = joints.map(j=>j.b.quaternion.clone());
      for (let frame=1; frame<42; frame++) {
        if (action==='stop') tick(b,0,0);
        else if (action==='reverse') tick(b,Math.PI,speed);
        else if (action==='bend') tick(b,Math.PI/2,speed);
        else if (action==='sprint') tick(b,0,speed);
        else if (action==='focus') tick(b,0,speed*.62,.62);
        else {
          const u = frame/durations[action];
          const s = {v:speed,yaw:0,look:0,travel:0};
          if (action==='guard' || action==='strafe') s.guard=true;
          if (action==='strafe') s.yaw=s.look=Math.PI/2;
          if (u<1) {
            if (action==='dodge') { s.dodge=true; s.dodgeU=u; }
            else s[action]=u;
          }
          b.g.position.z+=speed*dt;
          b.update(dt,s);
        }
        for (let n=0; n<joints.length; n++) {
          const j=joints[n], angle=last[n].angleTo(j.b.quaternion)*deg;
          if (angle>max) { max=angle; worst=[j.key,phase.toFixed(3),frame]; }
          last[n].copy(j.b.quaternion);
        }
      }
    }
    console.log(action,max.toFixed(1),'deg/frame, joint, entry phase, frame',...worst);
  }
}
if(tag==='stats'){
  stats(speed,1);stats(speed*.62,.62);stats(speed*.62,1);stats(speed*1.18,1);
  bench();
} else if(tag==='sweep') sweep();
else await sheets();

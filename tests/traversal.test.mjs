import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { G } from '../src/state.js';
import { keys, pressed, endFrame } from '../src/input.js';
import { makePlayer, resetAction, updatePlayer, CLIMB_IN } from '../src/player.js';
import { updateGuard } from '../src/agents.js';
import { newFighter, physics, targetable } from '../src/combat.js';
import { knockedDown, CRASH_DOWN, CRASH_RISE } from '../src/reactions.js';
import { addThing, things, vaultFrom } from '../src/things.js';
import { cars, updateTraffic } from '../src/traffic.js';
import { T, W, tiles, BUILD, addBox, addSolid, clearSolids } from '../src/world.js';
import { DODGE, LEAP, PUSH, leapDistance, airHeight, dodgeHeight, descent, dropHeight, dropTime, vaultDistance } from '../src/traversal.js';
import { AIM, leapTime } from '../src/roofs.js';

const hz = [30,60,120], wall = 20*T, x = 18*T;
function scene(angle=0, run=true) {
  cars.length = things.length = 0;
  tiles.fill(0); clearSolids();
  endFrame(); keys.clear(); keys.add('KeyW');
  if (run) keys.add('ShiftLeft');
  const p = makePlayer(x,wall-7);
  const yaw = Math.PI/2-angle, speed = run ? 140 : 86.8;
  Object.assign(p,{vx:speed*Math.cos(yaw),vy:speed*Math.sin(yaw),facing:yaw,gear:run ? 1 : 0});   // gear 1: already at a full sprint
  Object.assign(G,{started:true,realm:'sim',control:'wren',is3d:true,stage:3,rank:2,player:p,ents:[p],
    moveYaw:yaw,shake:0,hitstop:0,slow:false,dialog:null,over:null,fade:null,help:false,code:false,dip:0});
  return p;
}
function frame(dt=1/60) {
  updatePlayer(dt);
  physics(G.player,dt);
  endFrame();
}
function car(y=wall+23.2) {
  const c = {kind:'car_sedan',x,y,len:3.05*T,wid:1.45*T,dx:1,dy:0,v:0,roll:0,ignore:0,alarm:1};
  cars.push(c);
  return c;
}

test('Space gates cars at rank two, including the full blocked dodge at lower ranks', () => {
  for (const rank of [0,1,2,3]) {
    const p = scene(), c = car();
    G.rank = rank;
    pressed.add('Space'); frame();
    if (rank >= 2) {
      assert.equal(p.vault.on,c);
      for (let i=0;i<40 && p.vault;i++) frame();
      assert.ok(p.y>c.y+c.wid/2 && p.landing && p.vy>135);
    } else {
      assert.ok(p.dodge && !p.vault);
      for (let i=0;i<15;i++) { updateTraffic(1/60); frame(); }
      assert.ok(p.y<c.y-c.wid/2);
    }
    assert.ok(!p.reaction);
  }
});

test('all low props still vault at rank zero and Watchers still vault a sedan', () => {
  for (const kind of ['bench','bin','planter','hydrant']) {
    const p = scene(); G.rank = 0;
    const prop = addThing(kind,x,wall+8,9,8,0);
    pressed.add('Space'); frame();
    assert.equal(p.vault.on,prop);
    assert.ok(p.vault.total<.43);
  }
  const p = scene(), c = car();
  G.rank = 0;
  const u = newFighter('usher',x,c.y+36,{age:0,target:p});
  for (let i=0;i<24;i++) updateGuard(u,1/60);
  assert.equal(u.vault.on,c);
});

test('head-on sprint bounces from buildings, boxes, round props and cars without damage or repeat falls', () => {
  for (const fps of hz) for (const solid of ['building','box','post','car']) {
    const p = scene(), dt = 1/fps;
    // Before stage 3 a building is still a wall to her.
    if (solid==='building') { tiles.fill(BUILD,20*W); G.stage = 2; }
    if (solid==='box') addBox(x,wall+8,100,8);
    if (solid==='post') addSolid(x,wall+4,4);
    // From rank 2 a held Shift takes her over a car instead (tested below).
    if (solid==='car') { car(); G.rank = 1; }
    frame(dt);
    assert.ok(knockedDown(p) && !targetable(p) && p.ky<0 && G.shake>0,solid);
    assert.equal(p.reaction.total,CRASH_DOWN+CRASH_RISE);
    let n=1;
    while (knockedDown(p) && n<2*fps) {
      for (const key of ['Space','KeyT','KeyJ','KeyQ','KeyE']) pressed.add(key);
      frame(dt); n++;
      assert.ok(!p.auto && !p.dodge && !p.vault && !p.focusOn && p.atk.phase==='idle');
    }
    assert.ok(targetable(p) && n*dt>=1.35 && n*dt<1.4);
    assert.ok(p.y<wall-19 && p.hp===100 && !p.roof && !p.balanceT);
    G.stage = 2;
    for (let i=0;i<2*fps;i++) { frame(dt); assert.ok(!p.reaction); }
  }
});

test('only sustained pressure within 35 degrees of square climbs a building after stage 3', () => {
  // The push starts the climb (owner, 2026-12-22: a real climb, not a snap onto the roof). Held from rest against the
  // face it takes CLIMB_IN.held; straight out of a sprint into the face, CLIMB_IN.fast. She is on the roof only once
  // she has gone up the face and over its edge, about a second later.
  for (const fps of hz) for (const deg of [0,8,20,30,40,45,60,85]) for (const sprint of [true,false]) {
    const p = scene(deg*Math.PI/180), dt = 1/fps;
    if (!sprint) { p.vx = p.vy = 0; p.y = wall-p.r*.66-.5; }
    tiles.fill(BUILD,20*W);
    if (!sprint) {
      // A tap of Shift is not a climb.
      for (let i=0;i<fps*.16;i++) { frame(dt); assert.ok(!p.roof && !p.climb && !p.reaction); }
      keys.delete('ShiftLeft');
      frame(dt);
      assert.equal(p.climbT,0);
      keys.add('ShiftLeft');
    }
    let n=0;
    while (!p.climb && !p.roof && n<fps) { frame(dt); n++; assert.ok(!p.reaction); }
    const gate = sprint ? CLIMB_IN.fast : CLIMB_IN.held;
    if (deg<=30) {
      assert.ok(p.climb && !p.roof && n*dt>=gate-1e-9 && n*dt<gate+.1,deg+' deg at '+fps+' Hz should climb: '+n*dt);
      while (p.climb && n<3*fps) { frame(dt); n++; }
      assert.ok(p.roof && !p.climb && n*dt>gate+.55 && n*dt<gate+1.2,deg+' deg at '+fps+' Hz should be up in about a second: '+n*dt);
    }
    else assert.ok(!p.roof && !p.climb && p.x>x+32,deg+' deg at '+fps+' Hz');
    assert.equal(p.hp,100);
  }
});

test('a roof edge, fall, deep landing and car interior cannot start a second jump', () => {
  const p=scene();
  p.roof=true;
  tiles.fill(BUILD,0,20*W);
  // Over the coping, on purpose (src/roofs.js: the parapet holds her otherwise, even this near the wall).
  p.y=wall-1; p.overEdge={ax:'y',s:1,face:wall};
  frame();
  assert.ok(!p.roof && p.dropT>0);
  for(let i=0;i<40;i++) {
    pressed.add('Space'); frame();
    assert.ok(!p.dodge && !p.vault && !p.vaultQ);
  }
  assert.ok(p.landing.big);
  for (const rank of [1,2]) {
    const q=scene(); G.rank=rank;
    const c=car(q.y);
    q.y-=c.wid*.48;
    assert.equal(vaultFrom(q,0,1),null);
    pressed.add('Space'); frame();
    assert.ok(!q.dodge && !q.vault && !q.vaultQ && !q.wallRun);
  }
});

test('Focus stretches a leap without changing its range or permitting a second launch', () => {
  for (const fps of hz) {
    const p=scene(), start=p.y;
    tiles.fill(BUILD);
    p.roof=p.focusOn=G.slow=true; p.focus=90;
    pressed.add('Space'); frame(1/fps);
    const leap=p.dodge;
    let n=1;
    while(p.dodge && n<2*fps) {
      assert.equal(p.dodge,leap);
      pressed.add('Space'); frame(1/fps); n++;
    }
    assert.ok(Math.abs(n/fps-LEAP/.62)<1/fps);
    assert.ok(Math.abs(p.y-start-540*LEAP)<1e-6 && p.landing);
  }
});

test('the dodge and leap gather, rise and accelerate down into a single catch', () => {
  for(const [height,start] of [[dodgeHeight,.15],[airHeight,PUSH]]) {
    assert.equal(height(start),0);
    assert.equal(height(1),0);
    const top=(1+start)/2;
    assert.ok(height(top)>.1 && height(top)>height(top+.1));
    assert.ok(height(top+.1)-height(top+.2)>height(top)-height(top+.1));
  }
  for(const h of [5,6.9,18.4]) {
    const t=dropTime(h,descent);
    assert.ok(t<dropTime(h,0) && t>.25 && t<.7);
    assert.equal(dropHeight(h,1,descent,t),0);
    const delta=.00001;
    const speed=(h-dropHeight(h,delta/t,descent,t))/delta;
    assert.ok(Math.abs(speed-descent)<.001);
  }
  const p=scene();
  pressed.add('Space');
  for(let i=0;i<Math.round(DODGE*60);i++) frame();
  assert.ok(p.landing.slip && !p.dodge);
  assert.ok(!G.fx.some(f=>f.type==='ghost' && f.owner===p));
});

test('the vault always moves forwards, even from rest against the near face', () => {
  for(const distance of [7,13,24,35]) for(const speed of [0,86,140]) {
    const p=scene();
    car(p.y+23.2+distance); p.vy=speed;
    const vault=vaultFrom(p,0,1);
    assert.ok(vault);
    let prev=0;
    for (let i=1;i<=100;i++) {
      const d=vaultDistance(vault,i/100);
      assert.ok(d>=prev && d<=1);
      prev=d;
    }
    assert.equal(prev,1);
    pressed.add('Space'); frame();
    p.dodgeCd=0;
    while(p.vault) { pressed.add('Space'); frame(); }
    pressed.add('Space'); frame();
    assert.ok(!p.vault && !p.dodge && p.landing);
  }
});

test('35 degree cone, jog, glancing shoulder and a standing push against a wall', () => {
  for (const fps of hz) {
    for (const [deg,run,fall] of [[32,true,true],[38,true,false],[60,true,false],[0,false,false]]) {
      const p=scene(deg*Math.PI/180,run);
      addBox(x,wall+8,200,8);
      frame(1/fps);
      assert.equal(p.reaction.fall,fall);
      if (!fall) {
        assert.ok(!p.stun && p.hp===100);
        if (deg) assert.ok(p.vx>75);
        pressed.add('Space'); frame(1/fps);
        assert.ok(p.dodge && !p.reaction);
      }
    }
    const p = scene(); p.vx=p.vy=0;
    tiles.fill(BUILD,20*W);
    for(let i=0;i<fps*.3;i++) { frame(1/fps); assert.ok(!p.reaction); }
    assert.ok(p.climb,'Shift from the foot of a building can still climb');
  }
});

test('dodge off a wall, impact reset, focus, pauses, knockback and other actions take priority', () => {
  let p = scene(); tiles.fill(BUILD,20*W); pressed.add('Space'); frame();
  assert.ok(p.wallRun && !p.reaction);
  for (let i=0;i<27;i++) frame();
  assert.equal(p.atk.kind,'wallkick');
  assert.ok(!p.reaction);
  // Before stage 3 a Shift sprint into a building is a crash, so these checks
  // show each gate holding it off, not the stage-3 climb absorbing the impact.
  const crash = () => { const q=scene(); tiles.fill(BUILD,20*W); G.stage=2; return q; };
  p=crash(); frame();
  assert.ok(p.reaction,'the unpaused baseline does crash');
  resetAction(p,true);
  assert.ok(!p.reaction && !p.stun && !p.bumpCd && !p.ky);
  for (const state of [{slow:true},{dialog:{}},{fade:{}},{code:true},{help:true},{started:false},{over:{}},{dip:.2},{control:'tick'}]) {
    p=crash(); Object.assign(G,state); frame();
    assert.ok(!p.reaction,JSON.stringify(state));
  }
  for (const state of [{stun:.3},{ky:160},{hitFlash:.1},{focusOn:true,focus:50},{perfectT:1},
    {dropT:.2},{landing:{big:false,t:.1,total:.22}},{charging:true,holdT:.4}]) {
    p=crash(); Object.assign(p,state); if (p.charging) keys.add("KeyJ"); frame();
    assert.ok(!p.reaction,JSON.stringify(state));
  }
});

// Updated 2026-12-23 (roofs): a leap with a roof ahead is aimed now (src/roofs.js). It lands a set way past the far
// roof's edge instead of the fixed full range, and comes in at a little over half pace instead of full roof pace.
// With nothing ahead it is still the full range, and the miss is unchanged.
test('roof range, momentum and the missed-roof drop are frame-rate independent', () => {
  for (const fps of hz) for (const miss of [true,false]) {
    // From just inside the parapet (src/roofs.js: nearer the wall than that is no place to stand on a roof).
    const p=scene(); p.y=wall-12; const start=p.y;
    p.roof=true; tiles.fill(BUILD,0,W*20);
    if (!miss) tiles.fill(BUILD,W*28);
    pressed.add('Space'); frame(1/fps);
    const plan=p.dodge.plan, range=miss ? 540*LEAP : 8*T+12+AIM.land;
    assert.equal(plan.kind,miss ? 'free' : 'land');
    assert.ok(Math.abs(plan.range-range)<2.5,plan.range+' against '+range);
    for (let i=1;i<Math.ceil(leapTime(plan.range)*fps);i++) frame(1/fps);
    assert.ok(Math.abs(p.y-start-plan.range)<1e-6 && !p.dodge && !p.reaction);
    if (!miss) assert.ok(p.roof && p.landing && !p.landing.big && p.vy>.55*p.speed*1.18 && p.vy<.65*p.speed*1.18);
    else {
      assert.ok(!p.roof && p.dropT>0);
      pressed.add('Space');
      for(let i=0;i<Math.ceil(.42*fps);i++) frame(1/fps);
      assert.ok(p.landing.big && !p.reaction && !p.vault && !p.dodge);
    }
  }
});

const skip = !['wren','anims'].every(k=>existsSync('assets/people/'+k+'.glb'));
test('both shoes clear the near and far lips, and a hand takes weight on the car', {skip}, async () => {
  const {init,people,THREE}=await import('../tools/anim/headless.mjs');
  await init([]);
  const b=new people.Body('wren','Iris','player'), point=new THREE.Vector3(), dt=1/120;
  for (const kind of ['bench','car_sedan','car_van']) for (const gap of [7,24]) {
    const p=scene(), vehicle=kind!=='bench', width=vehicle ? 46.4 : 13.44;
    if (vehicle) car(p.y+gap+width/2).kind=kind;
    else addThing(kind,x,p.y+gap+width/2,16,width/2,0);
    for (const pace of [0,140]) for (const phase of [0,.16,.32,.48,.64,.8]) {
      p.vy=pace;
      const v=vaultFrom(p,0,1), z=u=>(v.by-v.ay)*vaultDistance(v,u);
      let hand=Infinity;
      for (let i=-20;i*dt<v.total;i++) {
        const u=i*dt/v.total, travel=i<0 ? pace*i*dt : z(u);
        const s={v:pace/T,yaw:0,go:true,reset:i===-20};
        if (i>=0) {
          s.vault=u; s.car=vehicle; s.gather=u<.19;
          s.v=Math.max(s.v,55/T*Math.min(1,u/.34));
          s.plantX=0; s.plantY=v.height; s.plantZ=(z(.47)-travel)/T;
          if (s.gather) {
            s.lip=(v.approach+.6*p.r-travel)/T;
            s.travelSpeed=(travel-z(Math.max(0,u-dt/v.total)))/dt/T;
          }
        }
        b.g.position.set(0,airHeight(u,v),travel/T);
        b.update(dt,s);
        if (s.reset) b.motion.phase=phase;
        if (i<0) continue;
        for (const f of b.feet) for (const bone of [f.toe,f.foot]) {
          bone.getWorldPosition(point);
          if (point.z*T>=gap && point.z*T<=gap+width)
            assert.ok(point.y-v.height>(bone===f.toe ? .015 : .035),kind+' '+bone.name+' at '+u);
        }
        if (vehicle && u>.43 && u<.54)
          hand=Math.min(hand,b.hand[b.motion.lead>0?1:0].getWorldPosition(point).y-v.height);
      }
      if (vehicle) assert.ok(hand>.03 && hand<.08,kind+' wrist height '+hand);
    }
  }
});

test('flight blends from either support, catches on one shoe and absorbs without a knee snap', {skip}, async () => {
  const {init,people,THREE}=await import('../tools/anim/headless.mjs');
  await init([]);
  const body = new people.Body('wren','Iris','player');
  const v = new THREE.Vector3(), q = body.feet.map(()=>new THREE.Quaternion());
  for (const fps of hz) for (const move of ['leap','car','bench','bin']) {
    const dt=1/fps, p=scene(), roof=move==='leap', pace=roof ? 165.2 : 140;
    if (move==='car') car(p.y+47);
    else if (!roof) addThing(move,p.x,p.y+27,12,6.72,0);
    const vault = vaultFrom(p,0,1);
    const total = roof ? LEAP : vault.total;
    const distance = u => roof ? leapDistance(u,pace) : (vault.by-vault.ay)*vaultDistance(vault,u);
    const sides = new Set();
    for (let j=0;j<12;j++) {
      let peak=0, slip=0;
      const last=Math.ceil(total*fps);
      for (let i=-12;i<=last+Math.ceil(.16*fps);i++) {
        const u=i*dt/total, s={v:pace/T,yaw:0,go:true,reset:i===-12};
        if (i<0) body.g.position.set(0,0,i*dt*s.v);
        else if (i<last) {
          s[roof?'leap':'vault']=u; s.car=move==='car'; s.gather=u<.19;
          s.travelSpeed=(distance(u)-distance(Math.max(0,u-dt/total)))/T/dt;
          body.g.position.set(0,airHeight(u,vault),distance(u)/T);
        } else {
          s.landing={big:false,t:.22-(i-last)*dt,total:.22};
          body.g.position.set(0,0,distance(1)/T+(i-last)*dt*s.v);
        }
        body.update(dt,s);
        if (i===-12) body.motion.phase=j/12;
        const lead=body.feet.find(f=>f.sign===body.motion.lead);
        if (i===last) { assert.ok(lead.landed); sides.add(lead.sign); }
        for(const [k,f] of body.feet.entries()) {
          if (i>=0) {
            peak=Math.max(peak,q[k].angleTo(f.foot.parent.quaternion)/dt);
            slip=Math.max(slip,f.slide);
          }
          if (i<last && u>.39 && u<.67) {
            assert.ok(!f.locked);
            if (!roof) assert.ok(f.toe.getWorldPosition(v).y>vault.height-.012,move+' toe');
          }
          q[k].copy(f.foot.parent.quaternion);
        }
      }
      assert.ok(slip<.001,move+' slip '+slip);
      assert.ok(peak<40,move+' at '+fps+' Hz, knee '+peak);
    }
    assert.equal(sides.size,2);
  }
});

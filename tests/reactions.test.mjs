import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { G, listen } from '../src/state.js';
import { gen, T } from '../src/world.js';
import { live, targetable, newFighter, startAttack, updateAttack, physics } from '../src/combat.js';
import { DOWN, RISE, knockedDown } from '../src/reactions.js';
import { updateGuard } from '../src/agents.js';
import { makePlayer, updatePlayer } from '../src/player.js';
import { pressed, endFrame } from '../src/input.js';
import { fire, updateShots } from '../src/guns.js';
import { things, kickable, updateThings } from '../src/things.js';

gen();
let kills;
listen('guardDown', () => kills++);
function pair(kind='usher', options={}) {
  kills = 0;
  const p = makePlayer(41*T,14.5*T);
  const t = newFighter(kind,p.x+32,p.y,{facing:Math.PI, target:p, age:0, ...options});
  Object.assign(G,{player:p, stage:4, ents:[p,t], ushers:kind==='usher'?[t]:[], residents:[],
    is3d:true, moveYaw:0, floaters:[], fx:[], hitstop:0, usherKills:0, shake:0, heat:new Map()});
  return {p,t};
}
function hit(p,t,kind,hold=0) {
  updateAttack(p,1);
  p.aimT = t;
  assert.ok(startAttack(p,kind,Math.atan2(t.y-p.y,t.x-p.x),hold));
  updateAttack(p,p.atk.t);
}

test('a heavy, either counter and a flurry ending drop an unbraced Watcher', () => {
  for (const move of ['round','sweep','wallkick','flykick','palm','late','tell','last']) {
    const {p,t} = pair();
    if (move==='late') p.counterT=.3;
    if (move==='tell') { startAttack(t,'usher'); t.atk.t=.2; }
    hit(p,t,['late','tell','last'].includes(move)?'jab':move,move==='last'?.32:0);
    assert.ok(knockedDown(t),move);
    assert.equal(t.atk.phase,'idle');
    assert.ok(live(t) && !t.ko && !t.dying && !t.beaten && !t.leaving);
    assert.equal(kills,0);
    assert.equal(G.usherKills,0);
  }
});

test('fall, rest and getup block attacks and targeting, then grant a chance to fight back', () => {
  const {p,t} = pair('usher',{variant:'caller',aimT:.5,callT:.6,gun:true});
  hit(p,t,'round');
  const hp = t.hp;
  for(let i=0;i<Math.floor((DOWN+RISE)*60);i++) {
    assert.ok(!targetable(t) && live(t));
    assert.ok(!startAttack(t,'usher'));
    updateGuard(t,1/60);
    assert.equal(t.atk.phase,'idle');
    assert.equal(t.callT,0);
    assert.equal(t.aimT,0);
    if (i===18 || i===90 || i===120) {
      p.x=t.x-32;
      hit(p,t,'palm');
      assert.equal(t.hp,hp);
      assert.equal(t.poise,i===18?1:0);
    }
    physics(t,1/60);
  }
  physics(t,.02);
  assert.ok(targetable(t) && t.balanceT>0);
  assert.ok(startAttack(t,'usher'));
  p.x=t.x-32;
  hit(p,t,'sweep');
  assert.ok(t.hp<hp && !knockedDown(t));
  assert.equal(t.atk.phase,'windup');
  for(let i=0;i<75;i++) physics(t,1/60);
  hit(p,t,'sweep');
  assert.ok(knockedDown(t));
});

test('step-in selects a standing opponent over a fallen one', () => {
  const {p,t} = pair();
  hit(p,t,'round');
  updateAttack(p,1);
  const other = newFighter('usher',p.x+65,p.y);
  G.ents.push(other);
  pressed.add('KeyJ');
  updatePlayer(1/60);
  endFrame();
  assert.equal(p.aimT,other);
});

test('pistol shots and kicked bins pass a grounded Watcher, and can target them again after recovery', () => {
  const {p,t}=pair();
  hit(p,t,'round');
  const hp=t.hp;
  G.shots=[];
  fire(p,0,360,6);
  updateShots(.05);
  assert.equal(t.hp,hp);
  assert.equal(G.shots.length,1);
  const bin={kind:'bin',x:p.x+16,y:p.y,hurt:0};
  things.push(bin);
  try {
    t.x=p.x+80;
    assert.equal(kickable(p),null);
    bin.hurt=1; bin.fly={vx:400,vy:0,hot:true}; bin.lean=bin.leanTo=0; bin.hurtT=G.wt;
    updateThings(.16,()=>assert.fail('bin hit a downed Watcher'));
    for(let j=0;j<135;j++) physics(t,1/60);
    t.x=p.x+80; bin.hurt=0; bin.x=p.x+16; bin.fly=null;
    assert.equal(kickable(p)?.t,bin);
    t.x=p.x+32;
    updateShots(.001);
    assert.equal(t.hp,hp-6);
  } finally { things.pop(); }
});

test('BRACED takes priority over heavy and counter reactions, lethal hits still count once', () => {
  // (Batch H: a Watcher braces on the third blow in a row, src/combat.js HURT.brace; it was the fourth.)
  const {p,t} = pair('usher',{poise:2,poiseT:1});
  startAttack(t,'usher'); t.atk.t=.3;
  hit(p,t,'round',.32);
  assert.equal(t.poise,3);
  assert.ok(G.floaters.some(f=>f.text==='BRACED'));
  assert.ok(!t.reaction && !t.stun);
  assert.equal(t.atk.phase,'windup');
  t.hp=1;
  hit(p,t,'jab');
  assert.ok(!t.reaction && t.dying && t.beaten && t.leaving);
  hit(p,t,'jab');
  assert.equal(kills,1);
  assert.equal(G.usherKills,1);
});

test('Bulwarks give ground only on heavy strikes and the Warden keeps swinging', () => {
  for(const kind of ['usher','registrar']) {
    const {p,t} = pair(kind,{variant:'bulwark'});
    startAttack(t,kind==='usher'?'usher':'reg');
    hit(p,t,'jab');
    assert.ok(!t.reaction && !t.stun);
    hit(p,t,'palm');
    assert.equal(knockedDown(t),false);
    assert.equal(!!t.reaction,kind==='usher');
    assert.equal(t.atk.phase,kind==='usher'?'idle':'windup');
  }
});

test('deliberately pulled strikes move sleeping residents without damage or kill credit', () => {
  for(const kind of ['jab','palm']) {
    const {p,t}=pair('resident');
    const x=t.x;
    hit(p,t,kind);
    assert.equal(t.lastHitBy,null);
    assert.ok(t.reaction.pulled && !knockedDown(t));
    for(let i=0;i<36;i++) physics(t,1/60);
    assert.ok(t.x>x+9 && t.x<x+22);
    assert.equal(t.hp,t.maxHp);
    assert.equal(t.reaction,null);
    assert.ok(!t.dying && !t.ko && !t.steady);
    assert.equal(G.heat.size,0);
  }
});

const skip = !['guard','wren','anims'].every(n=>existsSync('assets/people/'+n+'.glb'));
test('the rendered Watcher falls along the hit, lies still and rises on the simulation clock', {skip}, async () => {
  const { init,people,THREE }=await import('../tools/anim/headless.mjs');
  await init(['guard']);
  for(const yaw of [0,.8,Math.PI/2,Math.PI,-1.1]) {
    const {p,t}=pair();
    t.x=p.x+32*Math.sin(yaw); t.y=p.y+32*Math.cos(yaw);
    hit(p,t,'sweep');
    const b=new people.Body('guard','Watcher','usher');
    const vec=k=>b.bones[k].getWorldPosition(new THREE.Vector3());
    b.update(1/60,{yaw:0,guard:true});
    const state={yaw:Math.PI/2-t.facing,guard:true,down:true,reaction:t.reaction};
    for(let j=0;j<36;j++) {
      physics(t,1/60);
      b.update(1/60,state);
    }
    const head=vec('Head');
    assert.ok(head.y<.16);
    assert.ok(head.clone().sub(vec('Hips')).dot(new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw)))>.24);
    physics(t,.14);
    b.update(1/60,state);
    assert.ok(head.distanceTo(vec('Head'))<.01);
    if(yaw===0) {
      // Simulate culling the actor throughout the getup.
      physics(t,1.5);
      b.update(1/60,{yaw:state.yaw,guard:true,reaction:t.reaction});
      assert.ok(vec('Head').y>.82 && targetable(t));
      continue;
    }
    physics(t,.57);
    b.update(1/60,state);
    assert.ok(vec('Head').y>.25 && vec('Head').y<.55);
    physics(t,.79);
    b.update(1/60,state);
    assert.ok(vec('Head').y>.82 && !targetable(t));
  }
});

test('jab stagger transfers weight onto the back foot before gathering the other foot', {skip}, async () => {
  const { init,people,THREE }=await import('../tools/anim/headless.mjs');
  await init(['guard']);
  const {p,t}=pair();
  const b=new people.Body('guard','Watcher','usher');
  const yaw=-Math.PI/2;
  b.update(1/60,{yaw,guard:true});
  hit(p,t,'jab');
  assert.ok(t.reaction && !t.reaction.fall);
  const feet=()=>b.feet.map(f=>f.foot.getWorldPosition(new THREE.Vector3()));
  const before=feet(), catches=[];
  for(let i=0;i<17;i++){
    physics(t,1/60);
    b.g.position.x=(t.x-p.x-32)/32;
    b.update(1/60,{yaw,guard:true,reaction:t.reaction,newHit:i===0?{back:1,side:0,amt:.43,kind:'jab'}:null});
    if(i===4 || i===12) catches.push(feet());
  }
  assert.ok(catches[0][1].y>catches[0][0].y+.035);
  assert.ok(catches[1][0].y>catches[1][1].y+.035);
  assert.ok(catches[1][1].x>before[1].x+.22);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { makePlayer, updatePlayer } from '../src/player.js';
import { newFighter, startAttack } from '../src/combat.js';
import { keys, pressed, endFrame } from '../src/input.js';
import { addThing, things } from '../src/things.js';
import { cars } from '../src/traffic.js';
import { BUILD, W, tiles, clearSolids, addBox } from '../src/world.js';
import { frameFight, cutWalls, followRun } from '../src/camera.js';
import { Plane, Vector3 } from '../vendor/three/three.module.js';
import { actionCue as rawCue } from '../src/ui/action.js';
import { keyed } from '../src/prompts.js';
// The cue names an action ({RUN}); keyed() spells it for the device in hand, here the keyboard.
const actionCue = p => { const cue = rawCue(p); return cue && [keyed(cue[0]), ...cue.slice(1)]; };

function street(rank=3) {
  keys.clear(); pressed.clear(); things.length=cars.length=0;
  tiles.fill(0); clearSolids();
  const p=makePlayer(971,600);
  Object.assign(G,{started:true,is3d:true,moveYaw:Math.PI/2,stage:3,rank,
    player:p,ents:[p],ushers:[],slow:false,hitstop:0,hold:0,floaters:[],fx:[]});
  return p;
}
function frame(fps=60, key) {
  if (key) pressed.add(key);
  updatePlayer(1/fps);
  endFrame();
}
function planter(y) {
  return addThing('planter',971,y,9,7,0,[addBox(971,y,9,7)]);
}
function run(p) {
  keys.add('KeyW'); keys.add('ShiftLeft'); p.vy=p.speed; p.gear=1;   // already at a full sprint
}

test('a buffered hop completes at 30, 60 and 120 Hz with one straight, paced catch', () => {
  for (const fps of [30,60,120]) {
    const p=street(0), pot=planter(658);
    run(p);
    frame(fps);
    assert.deepEqual(actionCue(p).slice(0,2),['SPACE','Hop']);   // the prompt teaches the free-run key (Space held, owner 2026-12-26)
    frame(fps,'Space');
    assert.equal(p.vaultQ.on,pot);
    let crossings=0;
    for (let i=0;i<fps;i++) {
      const was=p.vault, y=p.y;
      frame(fps);
      if (!was && p.vault) crossings++;
      assert.ok(p.y>=y && Math.abs(p.x-971)<.01 && !p.dodge);
      if (was && !p.vault) {
        assert.ok(p.landing && p.y>675);
        assert.ok(Math.abs(p.vy-p.speed)<.01);
      }
    }
    assert.equal(crossings,1);
    assert.ok(!p.vault && !p.vaultQ && p.y>700);
  }
});

test('pressing sprint and Space together can plan ahead, releasing or cutting cancels', () => {
  for (const input of ['KeyD','KeyJ',null]) {
    const p=street();
    planter(658);
    keys.add('KeyW'); keys.add('ShiftLeft');
    frame(60,'Space');
    assert.ok(p.vaultQ);
    if (input!=='KeyJ') keys.clear();
    if (input) keys.add(input);
    frame(60,input);
    assert.ok(!p.vaultQ && !p.vault && !p.dodge);
  }
});

test('a different object cannot inherit a jump', () => {
  const p=street();
  run(p); planter(658);
  frame(60,'Space');
  assert.ok(p.vaultQ);
  planter(627);
  frame();
  assert.ok(!p.vaultQ && !p.vault && !p.dodge);
});

test('blocked landings produce feedback and a protected dodge, never a vault or a sidestep', () => {
  for (const direct of [true,false]) {
    const p=street();
    run(p); planter(direct?623:658);
    if (direct) tiles[20*W+30]=BUILD;
    else planter(681);
    frame(60,'Space');
    // Space is never a dead key: at once, or when a queued hop reaches the edge, the dodge
    // still runs with its invulnerability window.
    let guarded=!!p.dodge && p.iframes>.3;
    for (let i=0;i<24;i++) { frame(); guarded ||= !!p.dodge && p.iframes>.3; assert.ok(!p.vault); }
    assert.ok(guarded);
    assert.ok(!p.vaultQ && !p.vault && !p.dodge && Math.abs(p.x-971)<.01);
    assert.ok(G.floaters.some(f=>f.text==='NO CLEAR LANDING'));
  }
});

test('a buffered car vault checks rank again and remembers J through the catch', () => {
  for (const rank of [1,2]) {
    const p=street(2);
    run(p);
    cars.push({kind:'car_sedan',x:971,y:674,dx:1,dy:0,len:96,wid:46,v:0});
    frame(60,'Space');
    assert.ok(p.vaultQ);
    G.rank=rank;
    for (let i=0;i<9;i++) frame();
    if (rank===1) { assert.ok(!p.vault && !p.vaultQ); continue; }
    assert.equal(actionCue(p)[0],'J');
    frame(60,'KeyJ');
    assert.equal(p.vault.kick,true);
    for (let i=0;i<60 && p.vault;i++) frame();
    assert.equal(p.atk.kind,'flykick');
  }
});

test('a 50 ms dodge step respects a narrow post and retains its full range on clear ground', () => {
  for (const post of [true,false]) {
    const p=street();
    if (post) addBox(p.x,p.y+40,2,2);
    frame(20,'Space');
    for (let i=0;i<3;i++) frame(20);
    if (post) assert.ok(p.y>620 && p.y<640);
    else assert.ok(Math.abs(p.y-708)<.01);
  }
});

test('walk, jog and sprint settle to distinct speeds and sprint releases within a short step', () => {
  for (const [key,speed] of [['KeyC',38.5],[null,86.8],['ShiftLeft',140]]) {
    const p=street();
    keys.add('KeyW');
    if (key) keys.add(key);
    for (let i=0;i<60;i++) frame();
    assert.ok(Math.abs(p.vy-speed)<.01);
    keys.clear();
    const y=p.y;
    for (let i=0;i<15;i++) frame();
    assert.ok(p.y-y<11 && p.vy===0);
  }
});

test('Focus toggles during an evade, including the world clock flag', () => {
  const p=street(1);
  p.focus=60;
  frame(60,'Space');
  frame(60,'KeyQ');
  assert.ok(p.dodge && p.focusOn && G.slow);
  frame(60,'KeyQ');
  assert.ok(p.dodge && !p.focusOn && !G.slow);
});

test('a late dodge takes priority over the approach and its counter cue expires with the bonus', () => {
  const p=street(1);
  run(p); planter(686);
  const guard=newFighter('usher',971,638,{target:p});
  G.ents.push(guard); G.ushers.push(guard);
  startAttack(guard,'usher',-Math.PI/2); guard.atk.t=.16;
  assert.equal(actionCue(p)[1],'Dodge now');
  frame(60,'Space');
  assert.ok(p.dodge && p.counterT>0 && !p.vaultQ);
  guard.atk.phase='idle';
  for (let i=0;i<15;i++) frame();
  assert.match(actionCue(p)[1],/Counter/);
  p.counterT=0;
  assert.doesNotMatch(actionCue(p)[1],/Counter/);
});

test('a hold includes the opening jab, a shorter tap never casts a palm', () => {
  for (const fps of [30,60,120]) for (const duration of [.4,.6]) {
    const p=street();
    keys.add('KeyJ');
    for (let i=0;i<duration*fps;i++) frame(fps,i===0?'KeyJ':null);
    assert.equal(actionCue(p)[0],duration===.6?'RELEASE':'HOLD');
    keys.clear(); frame(fps);
    assert.equal(p.atk.kind==='palm',duration===.6);
    assert.ok(!p.charging && !p.holdT);
  }
});

test('a close fight picks one side and never swings back with a step-jab rhythm', () => {
  for (const [fx,fy] of [[40,0],[0,40],[-30,25],[28,-28]]) {
    const cam={yaw:.3}, me={x:0,y:0}, foe={x:fx,y:fy};
    let last=cam.yaw, dir=0, reversals=0;
    // Step for 0.3 s, jab for 0.3 s, over and over for six seconds.
    for (let i=0;i<360;i++) {
      const moving = Math.floor(i/18)%2===0;
      frameFight(cam,foe,me,!moving,false,moving,1/60);
      const step=cam.yaw-last;
      if (Math.abs(step)>1e-6) { const d=Math.sign(step); if (dir && d!==dir) reversals++; dir=d; }
      last=cam.yaw;
    }
    assert.equal(reversals,0);
    // Settled side-on enough to see contact: the foe is off the sight line.
    const off=Math.abs(Math.sin(Math.atan2(fy,fx)-cam.yaw));
    assert.ok(off>.5,`foe at ${fx},${fy} still in line with the lens (${off.toFixed(2)})`);
  }
});

test('two Watchers trading turns are one encounter: the view never rocks between them', () => {
  for (const [a,b] of [[{x:40,y:10},{x:-30,y:35}],[{x:0,y:45},{x:45,y:0}],[{x:40,y:2},{x:-40,y:-3}]]) {
    const cam={yaw:0}, me={x:0,y:0};
    let last=0, dir=0, reversals=0;
    for (let i=0;i<600;i++) {
      const foe = Math.floor(i/36)%2 ? b : a, moving = Math.floor(i/18)%3===0;
      frameFight(cam,foe,me,!moving,false,moving,1/60);
      const step=cam.yaw-last;
      if (Math.abs(step)>1e-6) { const d=Math.sign(step); if (dir && d!==dir) reversals++; dir=d; }
      last=cam.yaw;
    }
    assert.equal(reversals,0,JSON.stringify([a,b]));
  }
  // A calm spell ends the encounter; the next fight picks its own way round.
  const cam={yaw:0}, me={x:0,y:0};
  frameFight(cam,{x:40,y:2},me,true,false,false,1/60);
  for (let i=0;i<120;i++) frameFight(cam,null,me,false,false,false,1/60);
  assert.equal(cam.fightYaw,null);
  assert.equal(cam.fightDir,0);
});

test('manual look takes the fight camera over, and a new foe starts fresh', () => {
  const cam={yaw:0}, me={x:0,y:0}, a={x:40,y:0}, b={x:-40,y:6};
  frameFight(cam,a,me,true,true,false,1/60);
  const owned=cam.fightYaw;
  for (let i=0;i<60;i++) frameFight(cam,a,me,true,false,false,1/60);
  assert.ok(Math.abs(cam.yaw-owned)<1e-9);
  frameFight(cam,b,me,true,false,false,1/60);
  assert.notEqual(cam.fightYaw,owned);
});

test('a wall between the lens and Iris is cut away; it never needs an overhead view', () => {
  const planes=[0,1,2,3].map(()=>new Plane());
  const root=new Vector3(0,0,0);
  for (const back of [.6,1,2,3]) {
    // A building face between her and the lens, `back` tiles behind her.
    const solid=(x,y)=>x<-back && x>-back-.5 && y<6;
    const eye=new Vector3(-back-2.4,1.6,0);
    assert.equal(cutWalls(planes,solid,eye,root),true);
    // The wall in between is clipped; her floor and the street ahead are kept.
    assert.ok(planes[0].distanceToPoint(new Vector3(-back-.2,1,0))<0);
    assert.ok(planes[0].distanceToPoint(new Vector3(2,1,0))>0 && planes[1].distanceToPoint(new Vector3(2,-.01,0))>0);
  }
  assert.equal(cutWalls(planes,()=>false,new Vector3(-4,1.6,0),root),false);
  assert.ok(planes[1].constant>1e3);
});

test('a long straight run drifts the camera behind her, never a strafe or a diagonal', () => {
  const cam={yaw:0};
  const h=.6, vx=140*Math.cos(h), vy=140*Math.sin(h);
  for (let i=0;i<300;i++) followRun(cam,true,vx,vy,1/60);
  assert.ok(cam.yaw>.15 && cam.yaw<=h+1e-6);
  const held={yaw:0};
  for (let i=0;i<300;i++) followRun(held,false,140*Math.cos(.6),140*Math.sin(.6),1/60);
  assert.equal(held.yaw,0);
});

test('a late rank-one counter comes out as the evade finishes, rank two can kick immediately', () => {
  for (const rank of [1,2]) {
    const p=street(rank);
    frame(60,'Space');
    p.counterT=p.perfectT=p.perfectTotal=2.3;
    for (let i=0;i<6;i++) frame();
    assert.equal(actionCue(p)[0],'J');
    frame(60,'KeyJ');
    if (rank===2) { assert.equal(p.atk.kind,'flykick'); continue; }
    assert.ok(p.dodge);
    for (let i=0;i<6;i++) frame();
    assert.equal(p.atk.kind,'jab');
    assert.ok(p.counterT>0);
  }
});

test('wall kick descent outlasts the shortened windup without delaying contact', () => {
  for (const fps of [30,60,120]) {
    const p=street();
    p.wallRun={t:.415,total:.42,wx:0,wy:1};
    G.slow=true;
    frame(fps);
    assert.equal(p.atk.kind,'wallkick');
    for (let i=0;i<fps/10 && p.atk.phase==='windup';i++) frame(fps);
    assert.equal(p.atk.phase,'recover');
    assert.ok(p.atk.offWall>=.0275 && p.atk.offWall<.1);
    for (let i=0;i<fps/10;i++) frame(fps);
    assert.ok(p.atk.offWall>=.1);
  }
});

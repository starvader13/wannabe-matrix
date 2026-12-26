// The Shift key: a sprint that builds, the breath it costs, and the free run over what is in the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { makePlayer, updatePlayer, canSprint, STAMINA } from '../src/player.js';
import { newFighter, startAttack } from '../src/combat.js';
import { keys, pressed, endFrame } from '../src/input.js';
import { addThing, things } from '../src/things.js';
import { cars } from '../src/traffic.js';
import { BUILD, T, W, tiles, clearSolids, addBox } from '../src/world.js';
import { LEAP, leapDistance } from '../src/traversal.js';

function street(rank=2) {
  keys.clear(); pressed.clear(); things.length=cars.length=0;
  tiles.fill(0); clearSolids();
  const p=makePlayer(971,300);
  Object.assign(G,{started:true,realm:'sim',control:'wren',is3d:true,moveYaw:Math.PI/2,stage:3,rank,
    player:p,ents:[p],ushers:[],slow:false,hitstop:0,hold:0,floaters:[],fx:[],dialog:null,fade:null,over:null});
  return p;
}
const frame = (fps=60, key) => { if (key) pressed.add(key); updatePlayer(1/fps); endFrame(); };
const speed = p => Math.hypot(p.vx,p.vy);

test('Shift builds from a jog to a sprint over a few steps and eases back, with no step in speed', () => {
  for (const fps of [30,60,120]) {
    const p=street(); keys.add('KeyW');
    for (let i=0;i<fps;i++) frame(fps);
    assert.ok(Math.abs(speed(p)-86.8)<.01);
    keys.add('ShiftLeft');
    let peak=0, t90=0, y=p.y;
    for (let i=1;i<=1.2*fps;i++) {
      const was=speed(p); frame(fps);
      peak=Math.max(peak,(speed(p)-was)*fps);
      if (!t90 && speed(p)>=86.8+.9*53.2) t90=i/fps;
      // Position is continuous too: never more than a sprint frame of travel.
      assert.ok(p.y-y<=140/fps+1e-6); y=p.y;
    }
    assert.ok(Math.abs(speed(p)-140)<.01);
    // The old response reached 1,100 px/s2 here. A build over a few steps stays under 150.
    assert.ok(peak<150 && t90>.35 && t90<.8, fps+' Hz peak '+peak+' t90 '+t90);
    keys.delete('ShiftLeft');
    let drop=0, back=0;
    for (let i=1;i<=fps;i++) {
      const was=speed(p); frame(fps);
      drop=Math.max(drop,(was-speed(p))*fps);
      if (!back && speed(p)<=86.8+.1*53.2) back=i/fps;
    }
    assert.ok(Math.abs(speed(p)-86.8)<.01 && drop<200 && back>.25 && back<.7, fps+' Hz drop '+drop+' back '+back);
  }
});

test('a sprint lasts about seven seconds, then she is winded until some breath is back', () => {
  for (const fps of [30,120]) {
    const p=street(); keys.add('KeyW'); keys.add('ShiftLeft');
    let n=0;
    while (!p.winded && n<20*fps) { frame(fps); n++; }
    assert.ok(n/fps>6 && n/fps<8, 'ran dry after '+n/fps);
    assert.ok(!canSprint(p) && G.floaters.some(f=>f.text==='WINDED'));
    // Shift still held: she eases to a jog and stays there, however the key is worked.
    for (let i=0;i<fps;i++) { frame(fps); if (i%7===0) keys.delete('ShiftLeft'); else keys.add('ShiftLeft'); }
    keys.add('ShiftLeft');
    assert.ok(Math.abs(speed(p)-86.8)<.5 && p.winded);
    // Jogging, the breath comes back slowly. At `back` she is no longer winded, and says so once.
    let wait=0;
    while (p.winded && wait<10*fps) { frame(fps); wait++; }
    assert.ok(p.stamina>=STAMINA.back-1 && wait/fps>1 && wait/fps<3, 'jogged '+wait/fps+' y '+p.y);
    assert.ok(G.floaters.some(f=>f.text==='BREATH BACK'));
    // Changed on purpose (owner, run9): a run held through it all stays a jog. No two-second bursts at empty.
    p.y=300;                                    // back down the street, room to run
    for (let i=0;i<3*fps;i++) frame(fps);
    assert.ok(Math.abs(speed(p)-86.8)<.5 && p.spent && !canSprint(p), 'held on: still a jog '+speed(p)+' '+p.spent+' '+p.stamina);
    // Let go and press again: the sprint builds as usual.
    keys.delete('ShiftLeft'); frame(fps); keys.add('ShiftLeft');
    for (let i=0;i<fps;i++) frame(fps);
    assert.ok(speed(p)>139 && !p.spent);
  }
});

test('winded: a re-press made too early does not count; one made after the breath is back does', () => {
  const p=street(); keys.add('KeyW'); keys.add('ShiftLeft');
  p.stamina=2; let k=0; while (!p.winded && k<120) { frame(); k++; }
  assert.ok(p.winded && p.spent);
  // Let go and press again while still winded: she jogs on, and keeps jogging once the breath is back.
  keys.delete('ShiftLeft'); frame(); keys.add('ShiftLeft');
  let n=0; while (p.winded && n<600) { frame(); n++; }
  for (let i=0;i<60;i++) frame();
  assert.ok(Math.abs(speed(p)-86.8)<.5 && p.spent, 'the early press was spent');
  // The breath is back: this press is a sprint.
  keys.delete('ShiftLeft'); frame(); keys.add('ShiftLeft');
  for (let i=0;i<60;i++) frame();
  assert.ok(speed(p)>139);
  // Let go during the winded spell and keep off it: the next press after is a sprint without fuss.
  const q=street(); keys.add('KeyW'); keys.add('ShiftLeft'); q.stamina=2; k=0; while (!q.winded && k<120) { frame(); k++; }
  keys.delete('ShiftLeft');
  n=0; while (q.winded && n<600) { frame(); n++; }
  assert.ok(!q.spent && canSprint(q) && !G.floaters.some(f=>f.text==='BREATH BACK'), 'nothing to say when nothing was held');
  keys.add('ShiftLeft'); for (let i=0;i<60;i++) frame();
  assert.ok(speed(q)>139);
  // The first time she is held on through it, the feed says how to sprint again; only that once a visit.
  assert.equal(G.feed.filter(f=>/Run again when you like/.test(f.text)).length, 1);      // (2026-12-26: a fresh hold of Space would start with a dodge)
});

test('held Shift still vaults while winded and spent: a vault never needs breath', () => {
  const p=street(); p.stamina=0; p.winded=p.spent=true; p.restT=-99;
  keys.add('KeyW'); keys.add('ShiftLeft');
  addThing('planter',971,420,9,7,0,[addBox(971,420,9,7)]);
  let vaulted=false;
  for (let i=0;i<96;i++) { frame(); vaulted ||= !!p.vault; }
  assert.ok(vaulted && p.y>430 && !p.reaction, 'over the planter, winded, y '+p.y);

});

test('a climb costs breath: 20 a wall, and none at all while she is winded or short of it (owner, 2026-12-20)', () => {
  const wall = () => {
    const p=street(); G.t=0;
    // A row of building tiles just ahead of her: W (down the map, with this camera) and Shift push her into its face.
    const ty=Math.floor(p.y/T)+2; for (let x=0;x<W;x++) tiles[ty*W+x]=BUILD;
    p.y=ty*T-p.r-2;
    keys.add('KeyW'); keys.add('ShiftLeft');
    return p;
  };
  let p=wall(); p.stamina=100;
  for (let i=0;i<60 && !p.roof;i++) { frame(); G.t+=1/60; }
  assert.ok(p.roof, 'up the wall with breath to spare');
  assert.ok(Math.abs(p.stamina-(100-STAMINA.climb))<2, 'and it cost a climb: '+p.stamina);
  // Breath comes back while she stands pushing, so it is held where the case puts it.
  for (const [st,winded] of [[STAMINA.climb-1,false],[10,true]]) {
    p=wall(); p.winded=p.spent=winded;
    for (let i=0;i<90;i++) { p.stamina=st; frame(); G.t+=1/60; }
    assert.ok(!p.roof, 'stays on the street at '+st+(winded?' winded':''));
    assert.ok(G.floaters.some(f=>f.text==='NO BREATH'), 'and says why');
    assert.equal(G.floaters.filter(f=>f.text==='NO BREATH').length, 1, 'once, not every frame');
  }
});

test('breath returns faster standing than jogging, and only a real street sprint spends it', () => {
  const rest = moving => {
    const p=street(); p.stamina=10; p.restT=0;
    if (moving) keys.add('KeyW');
    for (let i=0;i<120;i++) frame();
    return p.stamina-10;
  };
  assert.ok(Math.abs(rest(false)-(2-STAMINA.wait)*STAMINA.rest)<.5);
  assert.ok(Math.abs(rest(true)-(2-STAMINA.wait)*STAMINA.jog)<.5);
  // Shift alone, Shift with C, Shift into a solid box: nothing is spent.
  for (const extra of [null,'KeyC','box']) {
    const p=street();
    keys.add('ShiftLeft');
    if (extra==='KeyC') { keys.add('KeyC'); }
    if (extra==='box') { keys.add('KeyW'); addBox(971,330,60,8); G.stage=2; }
    for (let i=0;i<120;i++) { frame(); p.reaction=null; p.stun=0; }
    assert.equal(p.stamina,100,String(extra));
  }
  // A roof and a fight are run pace for free, even when she is winded.
  const p=street(); p.stamina=0; p.winded=true; p.restT=-99;
  const guard=newFighter('usher',971,900,{target:p});
  G.ents.push(guard); G.ushers.push(guard);
  keys.add('KeyW');
  for (let i=0;i<60;i++) frame();
  assert.ok(speed(p)>139 && p.stamina===0);
  const r=street(); r.stamina=0; r.winded=true; r.restT=-99; r.roof=true; tiles.fill(BUILD);
  keys.add('KeyW'); keys.add('ShiftLeft');
  for (let i=0;i<60;i++) frame();
  assert.ok(Math.abs(speed(r)-140*1.18)<.01 && r.stamina===0);
});

test('focus halves the cost, a late dodge gives breath back, and Control still drives', () => {
  const run = slow => { const p=street(); G.slow=slow; keys.add('KeyW'); keys.add('ShiftLeft'); for (let i=0;i<120;i++) frame(); return 100-p.stamina; };
  const normal=run(false), slow=run(true);
  assert.ok(Math.abs(normal-2*STAMINA.drain)<1 && Math.abs(slow-STAMINA.drain)<1);
  const p=street(); p.stamina=5;
  const guard=newFighter('usher',971,338,{target:p});
  G.ents.push(guard); G.ushers.push(guard);
  startAttack(guard,'usher',-Math.PI/2); guard.atk.t=.16;
  frame(60,'Space');
  assert.ok(p.perfectT>0 && Math.abs(p.stamina-5-STAMINA.late)<1);
});

test('held Shift takes her over a planter, and over a car from rank two, without Space', () => {
  for (const fps of [30,60,120]) for (const kind of ['planter','car1','car2']) {
    const p=street(kind==='car1' ? 1 : 2);
    if (kind==='planter') addThing('planter',971,420,9,7,0,[addBox(971,420,9,7)]);
    else cars.push({kind:'car_sedan',x:971,y:440,dx:1,dy:0,len:96,wid:46,v:0,roll:0,ignore:0,alarm:1});
    keys.add('KeyW'); keys.add('ShiftLeft');
    let vaults=0, dodged=false;
    for (let i=0;i<1.6*fps;i++) {
      const was=p.vault; frame(fps);
      if (!was && p.vault) vaults++;
      dodged ||= !!p.dodge;
      if (p.reaction) break;
    }
    assert.ok(!dodged);
    if (kind==='car1') assert.ok(vaults===0 && p.y<440, 'no car vault before rank 2');
    else assert.ok(vaults===1 && !p.reaction && p.y>(kind==='planter' ? 430 : 465), kind+' at '+fps+' Hz: '+vaults+' '+p.y);
  }
  // Without Shift she does not jump on her own.
  const p=street(); addThing('planter',971,420,9,7,0,[addBox(971,420,9,7)]);
  keys.add('KeyW');
  for (let i=0;i<120;i++) frame();
  assert.ok(!p.vault && p.y<420);
});

test('on a roof, held Shift leaps at the edge only when there is a roof to land on', () => {
  for (const fps of [30,60,120]) for (const gap of [6,14]) {
    const p=street(); p.x=18*T; p.y=18*T; p.roof=true;
    tiles.fill(BUILD,0,20*W); tiles.fill(BUILD,(20+gap)*W,(32+gap)*W);
    keys.add('KeyW'); keys.add('ShiftLeft');
    let leaps=0, dropped=false;
    for (let i=0;i<2*fps && !dropped;i++) {
      const was=p.dodge; frame(fps);
      if (!was && p.dodge?.leap) leaps++;
      dropped=p.dropT>0;
    }
    if (gap===6) assert.ok(leaps===1 && !dropped && p.roof && p.y>26*T, fps+' Hz');
    else assert.ok(leaps===0 && dropped, 'no roof in range: she steps off, '+fps+' Hz');
  }
  assert.ok(leapDistance(1,140*1.18)>9*T && LEAP>.5);
});

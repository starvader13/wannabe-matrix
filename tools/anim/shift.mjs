// From the game folder: node tools/anim/shift.mjs [tag] [outDir] [sheet]
// Jog, press Shift, hold, release, jog on. Records every frame of the real
// player update, skeleton and camera at 30, 60 and 120 Hz, and prints how
// abrupt each change is. No WebGL, no sound.
import { registerHooks } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const tag = process.argv[2] || 'after', out = (process.argv[3] || '../out') + '/';
registerHooks({ load(url,ctx,next) {
  const r = next(url,ctx);
  if (url.endsWith('/src/render3d.js')) r.source += '\nexport { pose, aim, cityB, F as feelState };';
  // The sheet's texture cache lives with the round 6 references (read only).
  if (url.endsWith('/sprint_sheet.mjs')) r.source = r.source.toString()
    .replace("'_ref/sprint/'",JSON.stringify(process.env.SPRINT_REF || '/Users/starvader/Developer/matrix-game-sprint/round6/game/_ref/sprint/'));
  return r;
} });
const {G,step,keys,pressed,_debug} = await import('./scene.mjs');
const {THREE} = await import('./headless.mjs');
const {pose,aim,cityB,feelState} = await import('../../src/render3d.js');
const {resetAction,updatePlayer} = await import('../../src/player.js');
const {endFrame} = await import('../../src/input.js');
const {physics} = await import('../../src/combat.js');
const {T,W,tiles,clearSolids,buildings} = await import('../../src/world.js');
const {things} = await import('../../src/things.js');
const {cars} = await import('../../src/traffic.js');
step(); pressed.add('Enter'); step(); pressed.add('ArrowDown'); step(); pressed.add('Enter'); step();      // log in; I've played (no lessons staged)
const p = G.player, A = _debug.actors.get(p), b = A.body;
const v = () => new THREE.Vector3();
const pos = name => b.bones[name].getWorldPosition(v()).sub(b.g.position);
let clock = 5000;
globalThis.performance.now = () => clock;

// keys: a list of [seconds, fn] edits to the held keys.
export function run(hz, script, total) {
  const dt = 1/hz;
  keys.clear(); endFrame(); resetAction(p,true);
  G.ents=[p]; G.ushers=[]; G.rank=2; G.stage=3; G.slow=false; G.dialog=null;
  _debug.cam.yaw=G.moveYaw=Math.PI/2; _debug.cam.lastT=0;
  tiles.fill(0); clearSolids(); things.length=cars.length=cityB.length=buildings.length=0;
  Object.assign(p,{x:16.5*T,y:3*T,roof:false,facing:Math.PI/2,vx:0,vy:0,dodgeCd:0,stamina:100,winded:false,restT:9,gear:0});
  A.px=undefined;
  const rows=[], quats=b.stack.joints.map(()=>new THREE.Quaternion());
  const todo=script.slice();
  for (let i=0;i<Math.round(total*hz);i++) {
    const t=i*dt;
    while (todo.length && todo[0][0] <= t+1e-9) todo.shift()[1]();
    G.t+=dt; G.wt+=dt; G.moveYaw=Math.PI/2; clock+=1000*dt;
    updatePlayer(dt); physics(p,dt); endFrame();
    const y=pose(A,p);
    aim(p.x,p.y,A.h);
    b.g.updateMatrixWorld(true);
    let turn=0;
    b.stack.joints.forEach((j,k)=>{ if(!j.finger) turn=Math.max(turn,quats[k].angleTo(j.b.quaternion)*hz); quats[k].copy(j.b.quaternion); });
    const hips=pos('Hips'), head=pos('Head').sub(hips), m=b.motion, cam=_debug.camera;
    rows.push({t, y:p.y/T, sp:Math.hypot(p.vx,p.vy)/T, hipY:hips.y+y, hipZ:hips.z, lean:Math.atan2(head.z,head.y)*180/Math.PI,
      turn, sprint:m.sprint, run:m.run, surge:m.surge||0, launch:m.launch, rate:m.rate, length:m.length, phase:m.phase, pitch:m.pitch.x,
      fov:cam.fov, boom:Math.hypot(cam.position.x-p.x/T,cam.position.z-p.y/T), camY:cam.position.y, stamina:p.stamina, shift:keys.has('ShiftLeft')?1:0});
  }
  return rows;
}
// Largest change per second of one field inside a window, and the same after removing the steady stride.
const rate = (rows,k,a,z,hz) => { let m=0; for(let i=1;i<rows.length;i++) if(rows[i].t>=a&&rows[i].t<z) m=Math.max(m,Math.abs(rows[i][k]-rows[i-1][k])*hz); return m; };
const range = (rows,k,a,z) => { let lo=1e9,hi=-1e9; for(const r of rows) if(r.t>=a&&r.t<z){lo=Math.min(lo,r[k]);hi=Math.max(hi,r[k]);} return [lo,hi]; };
// Time for the speed to go from 10% to 90% of the change after t0.
function ramp(rows,t0,from,to) {
  const at = f => rows.find(r => r.t>=t0 && (to>from ? r.sp>=from+f*(to-from) : r.sp<=from+f*(to-from)))?.t ?? NaN;
  return at(.9)-at(.1);
}
const ON=2, OFF=5, END=7.5;
const script = [[.0,()=>keys.add('KeyW')],[ON,()=>keys.add('ShiftLeft')],[OFF,()=>keys.delete('ShiftLeft')]];
const result={tag,runs:{}};
const f3 = x => (+x).toFixed(3);
for (const hz of [30,60,120]) {
  const rows=run(hz,script,END);
  const jog=rows.find(r=>r.t>=ON-.1).sp, top=Math.max(...rows.map(r=>r.sp));
  const S = (name,a,z) => ({
    accel: rate(rows,'sp',a,z,hz), hipDrop: range(rows,'hipY',a,z), hipRate: rate(rows,'hipY',a,z,hz), hipZ: rate(rows,'hipZ',a,z,hz),
    leanRate: rate(rows,'lean',a,z,hz), lean: range(rows,'lean',a,z), joint: rate(rows,'turn',a,z,1)/1 && Math.max(...rows.filter(r=>r.t>=a&&r.t<z).map(r=>r.turn)),
    fovRate: rate(rows,'fov',a,z,hz), boomRate: rate(rows,'boom',a,z,hz), stepRate: rate(rows,'rate',a,z,hz), surge: range(rows,'surge',a,z)[1], launch: range(rows,'launch',a,z)[1] });
  const r = result.runs[hz] = { jog, top, rampUp: ramp(rows,ON,jog,top), rampDown: ramp(rows,OFF,top,jog),
    steadyJog: S('jog',1,ON), start: S('start',ON,ON+1.2), steadySprint: S('sprint',3.6,OFF), stop: S('stop',OFF,OFF+1.2) };
  console.log(`\n${tag} ${hz} Hz  jog ${f3(jog)} t/s  top ${f3(top)} t/s  10-90% up ${f3(r.rampUp)} s  down ${f3(r.rampDown)} s`);
  console.log('window        accel t/s2  hipY min..max   hipY/s  hipZ/s  lean min..max  lean°/s  joint rad/s  fov°/s  boom t/s  steps/s²  surge launch');
  for (const k of ['steadyJog','start','steadySprint','stop']) { const s=r[k];
    console.log(k.padEnd(13),f3(s.accel).padStart(9),(' '+f3(s.hipDrop[0])+'..'+f3(s.hipDrop[1])).padStart(15),f3(s.hipRate).padStart(8),f3(s.hipZ).padStart(7),
      (s.lean[0].toFixed(1)+'..'+s.lean[1].toFixed(1)).padStart(14),s.leanRate.toFixed(1).padStart(8),s.joint.toFixed(1).padStart(11),s.fovRate.toFixed(1).padStart(8),f3(s.boomRate).padStart(9),f3(s.stepRate).padStart(9),f3(s.surge).padStart(7),f3(s.launch).padStart(6)); }
  if (hz===60) result.trace=rows;
}
// From standing with W and Shift together, then everything released: how long to top speed and to rest.
{
  const rows=run(60,[[.5,()=>{keys.add('KeyW');keys.add('ShiftLeft');}],[3,()=>keys.clear()]],4.5);
  const at = (t0,test) => (rows.find(r=>r.t>=t0 && test(r))?.t ?? NaN)-t0;
  result.rest = { toJog: at(.5,r=>r.sp>=2.6), toTop: at(.5,r=>r.sp>=4.3), toStop: at(3,r=>r.sp===0),
    stopDistance: rows.at(-1).y-rows.find(r=>r.t>=3).y, fovRate: rate(rows,'fov',.5,2,60), boomRate: rate(rows,'boom',.5,2,60), launch: range(rows,'launch',.5,2)[1] };
  console.log('\nfrom rest, W+Shift:',JSON.stringify(result.rest,(k,v)=>typeof v==='number'?+v.toFixed(3):v));
  // Stamina: hold the sprint until she is winded, keep Shift down, then stand.
  const long=run(60,[[0,()=>{keys.add('KeyW');keys.add('ShiftLeft');}],[16,()=>keys.clear()]],22);
  const dry=long.find(r=>r.stamina<=0)?.t, back=long.find(r=>r.t>dry+1 && r.sp>3.2)?.t, full=long.find(r=>r.t>16 && r.stamina>=100)?.t;
  result.stamina = { sprintSeconds: dry, joggingUntilSprintAgain: back-dry, standingToFull: full-16, staminaAt16: long.find(r=>r.t>=16).stamina };
  console.log('stamina:',JSON.stringify(result.stamina,(k,v)=>typeof v==='number'?+v.toFixed(2):v));
}
mkdirSync(out,{recursive:true});
writeFileSync(out+tag+'-shift.json',JSON.stringify(result,(k,v)=>typeof v==='number'?+v.toFixed(5):v));

// A strip of the start and of the stop, every 50 ms, from the side.
if (process.argv.includes('sheet')) {
  const {Sheet} = await import('./sprint_sheet.mjs');
  for (const [name,t0] of [['start',ON-.1],['stop',OFF-.1]]) {
    const sheet=new Sheet(2,{W:157,H:176}); let col=0;
    const hz=120, dt=1/hz;
    // replay to the moment, drawing as we go
    keys.clear(); const rows=[];
    const todo=script.slice();
    resetAction(p,true); Object.assign(p,{x:16.5*T,y:3*T,vx:0,vy:0,facing:Math.PI/2,stamina:100,winded:false,restT:9,gear:0}); A.px=undefined;
    for (let i=0;i<END*hz && col<16;i++) {
      const t=i*dt;
      while (todo.length && todo[0][0] <= t+1e-9) todo.shift()[1]();
      G.t+=dt; G.wt+=dt; clock+=1000*dt; updatePlayer(dt); physics(p,dt); endFrame(); pose(A,p); aim(p.x,p.y,A.h);
      if (t>=t0-1e-9 && Math.round((t-t0)*hz)%6===0) { sheet.draw(b,col>>3,col%8,false,Math.round((t-(t0+.1))*1000)+' MS'); col++; }
    }
    sheet.save(tag+'-shift-'+name,out);
  }
}
process.exit(0);

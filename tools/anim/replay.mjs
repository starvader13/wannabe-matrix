// From game/, run node tools/anim/replay.mjs [before|after] [bench|reel|jumps].
// Use the same GLBs and CPU rasterizer on both trees. No WebGL or audio.
import { registerHooks } from 'node:module';
import { performance as timer } from 'node:perf_hooks';
import { writeFileSync } from 'node:fs';
const tag = process.argv[2] || 'after', out = '../out/';
const before = tag === 'before';
registerHooks({
  resolve(id,ctx,next) {
    const r = next(id,ctx);
    if (before) r.url = r.url.replace('/run8/game/src/','/run8/before/src/')
      .replace('/run8/before/vendor/','/run8/game/vendor/');
    return r;
  },
  load(url,ctx,next) {
    const r = next(url,ctx);
    if (url.endsWith('/src/render3d.js')) r.source += '\nexport { pose, aim, cityB };';
    if (url.endsWith('/sprint_sheet.mjs')) r.source = r.source.toString()
      .replace("'_ref/sprint/'","'../../round6/game/_ref/sprint/'");
    return r;
  }
});
const {G,step,keys,pressed,_debug} = await import('./scene.mjs');
const {THREE,people} = await import('./headless.mjs');
const {pose,aim,cityB} = await import('../../src/render3d.js');
const {resetAction,updatePlayer} = await import('../../src/player.js');
const {endFrame} = await import('../../src/input.js');
const {physics} = await import('../../src/combat.js');
const {T,W,tiles,BUILD,clearSolids,buildings} = await import('../../src/world.js');
const {things,addThing} = await import('../../src/things.js');
const {cars} = await import('../../src/traffic.js');
const {sampleGait} = await import('./plant.mjs');
const {Sheet} = await import('./sprint_sheet.mjs');
step(); pressed.add('Enter'); step(); pressed.add('ArrowDown'); step(); pressed.add('Enter'); step();      // log in; I've played (no lessons staged)
const p = G.player, A = _debug.actors.get(p), b = A.body;
const v = () => new THREE.Vector3();
const pos = name => b.bones[name].getWorldPosition(v()).sub(b.g.position);
const stats = a => {
  a.sort((x,y)=>x-y);
  return {min:a[0],median:a[a.length>>1],p95:a[Math.floor(.95*a.length)],max:a.at(-1)};
};
if (process.argv.includes('bench')) {
  // Include the game loop, town, camera and scene graph. Repeat the same
  // long stretch of road so the cost includes movement and changing LOD.
  const times=[], rig=[], actor = new people.Body('wren','Wren','player');
  const input = {v:140/T,travel:0,yaw:0,go:true,look:0};
  keys.add('KeyW'); keys.add('ShiftLeft');
  let sprint=0;
  for (let i=0;i<780;i++) {
    if (i%180===0) {
      Object.assign(p,{x:16.5*T,y:6*T,facing:Math.PI/2});
      _debug.cam.yaw=G.moveYaw=Math.PI/2;
    }
    const t=timer.now(), frames=step();
    if (frames!==1) throw Error('draw count '+frames);
    if (i>=180) { times.push(timer.now()-t); sprint+=+(b.motion.sprint>.95); }
  }
  for (let j=0;j<300;j++) {
    const t=timer.now();
    for(let i=0;i<20;i++) {
      actor.g.position.z+=input.v/60; actor.update(1/60,input);
      actor.g.updateMatrixWorld(); actor.meshes[0].skeleton.update();
    }
    if(j>=50) rig.push((timer.now()-t)/20);
  }
  console.log(JSON.stringify({tag,frames:times.length,sprint,ms:stats(times),rig:stats(rig)}));
  process.exit(0);
}

const data={tag,summary:{},slide:[30,60,120].map(hz=>sampleGait(hz,140/T)),actions:{}};
const dt=1/120, x=16.5*T, edge=20*T;
function stage(kind,runup=0) {
  keys.clear(); endFrame(); resetAction(p,true);
  G.ents=[p]; G.ushers=[]; G.rank=2; G.stage=3; G.slow=false; G.dialog=null;
  _debug.cam.yaw=G.moveYaw=Math.PI/2; _debug.cam.lastT=0;
  tiles.fill(0); clearSolids(); things.length=cars.length=cityB.length=buildings.length=0;
  const roof=['leap','miss','drop'].includes(kind);
  function block(y,h) {
    const box={x:0,y,pw:W*T,ph:h,roofHeight:6.9};
    buildings.push(box); cityB.push({b:box,h:7.02});
    tiles.fill(BUILD,W*y/T,W*(y+h)/T);
  }
  if (roof) { block(0,edge); if(kind==='leap') block(edge+7*T,10*T); }
  const speed=140*(roof?1.18:1);
  Object.assign(p,{x,y:edge-(kind==='drop'?1:8)-speed,roof,facing:Math.PI/2,vy:speed,dodgeCd:0});
  keys.add('KeyW'); keys.add('ShiftLeft');
  for(let i=0;i<120-runup;i++) frame(kind==='sprint');
  const start=p.y+speed*dt*runup;
  if(kind==='car') cars.push({kind:'car_sedan',x,y:start+47,len:3.05*T,wid:1.45*T,dx:1,dy:0,v:0});
  if(kind==='bench') addThing('bench',x,start+27,23,6.72,0);
}
function frame(chase=false) {
  G.t+=dt; G.wt+=dt; G.moveYaw=Math.PI/2;
  updatePlayer(dt); physics(p,dt); endFrame();
  const y=pose(A,p);
  if(chase) {
    _debug.cam.lastT=performance.now()-1000*dt;
    aim(p.x,p.y,A.h);
  }
  return y;
}
function crop(w,h) {
  const camera=_debug.camera.clone();
  camera.position.sub(b.g.position);
  camera.updateMatrixWorld();
  const center=v().set(0,.52,0).project(camera);
  camera.setViewOffset(1280,720,640*(1+center.x)-w/2,360*(1-center.y)-h/2,w,h);
  return camera;
}
// Optional silent reviews using a local FFmpeg binary. Keep time and ground
// marks fixed to simulation frames regardless of the speed of the rasterizer.
async function movie(name,reel,draw) {
  const {spawn}=await import('node:child_process'), {once}=await import('node:events');
  const encoder=spawn('ffmpeg',['-loglevel','error','-f','rawvideo','-pix_fmt','rgb24',
    '-s',reel.width+'x'+reel.height,'-r','60','-i','pipe:0','-an','-vcodec','libx264',
    '-pix_fmt','yuv420p','-crf','14','-y',out+tag+'-'+name+'.mp4'],{stdio:['pipe','inherit','inherit']});
  const done=once(encoder,'exit');
  await draw(async marks=>{
    const row=reel.width*3, rgb=Buffer.alloc(row*reel.height);
    for(let y=0;y<reel.height;y++) {
      const a=y*reel.stride+1;
      reel.data.copy(rgb,y*row,a,a+row);
    }
    if (marks) for(let x=0;x<256;x++) {
      const mark=p.y/T+(x-128)*1.15/256;
      if (Math.abs(mark-Math.round(mark))<.01)
        for(let y=289;y<298;y++) rgb.fill(104,y*row+3*x,y*row+3*x+3);
    }
    if(!encoder.stdin.write(rgb)) await once(encoder.stdin,'drain');
  },reel);
  encoder.stdin.end();
  const [status]=await done;
  process.exit(status ?? 1);
}
stage('sprint');
if (process.argv.includes('reel')) await movie('sprint',new Sheet(1,{W:256,H:286,columns:2}),async (send,reel)=>{
  keys.clear();
  for(let i=0;i<120;i++) frame(true);
  for(let i=0;i<192;i++) {
    if (i===15) { keys.add('KeyW'); keys.add('ShiftLeft'); }
    if (i===144) keys.clear();
    frame(true); frame(true);
    const label=tag.toUpperCase();
    reel.draw(b,0,0,false,label+'   SIDE');
    reel.draw(b,0,1,crop(202,226),label+'   CHASE',{offset:v()});
    await send(true);
  }
});
if (process.argv.includes('jumps')) await movie('jumps',new Sheet(1,{W:576,H:320,columns:1}),async (send,reel)=>{
  const camera=new THREE.OrthographicCamera(-1.8,2.7,1.25,-1.25,.1,12);
  for (const [kind,frames] of Object.entries({dodge:108,bench:126,car:126,leap:148,drop:148,miss:208})) {
    stage(kind,30);
    const prop=cars[0] || things[0], roof=p.roof;
    reel.data.fill(32,0,24*reel.stride);
    for (let i=-30;i<frames;i++) {
      if (!i && kind!=='drop') pressed.add('Space');
      const y=frame();
      if (!(i%2)) continue;
      const center=1.06+(roof ? Math.min(7.05,y) : 0);
      camera.position.set(-5,center-y,0);
      camera.lookAt(0,center-y,0);
      const backdrop=(buf,w,h)=>{
        const sky=[234,236,231], tile=[195,207,205], tick=[96,127,124];
        const top=[39,83,85], face=[147,178,175], guide=[213,221,216];
        for (let x=0;x<w;x++) {
          const z=p.y/T-1.8+4.5*x/w;
          const high=roof && (z<20 || kind==='leap' && z>=27);
          const floor=high ? 7.05 : 0;
          const obstacle=prop && Math.abs(z*T-prop.y)<(prop.hy || prop.wid/2);
          const mark=Math.abs(z-Math.round(z))<.012;
          for (let j=0;j<h;j++) {
            const Y=center+1.25-2.5*j/h, d=floor-Y;
            let color=sky;
            if (d>=0) color=d<.015 || mark && d<.105 ? tick : tile;
            else if (obstacle && Y<(prop.len ? .96 : .625)) color=Y>(prop.len ? .93 : .595) ? top : face;
            if (roof && Y>.1 && Math.abs(Y-Math.round(Y))<.008) color=d>=0 ? tick : guide;
            const k=3*(j*w+x);
            buf[k]=color[0];buf[k+1]=color[1];buf[k+2]=color[2];
          }
        }
      };
      reel.draw(b,0,0,camera,(tag+'    '+kind).toUpperCase(),{offset:v(),backdrop});
      await send(false);
    }
  }
});
const side=new Sheet(2), rear=new Sheet(2,{W:158,H:220});
const lean=[],hips=[],knees=[];
for(let i=0;i<120;i++) {
  frame(true);
  const axis=pos('Head').sub(pos('Hips'));
  lean.push(Math.atan2(axis.z,axis.y)*180/Math.PI);
  hips.push(pos('Hips').y);
  for (const f of b.feet) if(f.locked) {
    const k=f.foot.parent, center=k.getWorldPosition(v());
    knees.push(f.foot.getWorldPosition(v()).sub(center).angleTo(k.parent.getWorldPosition(v()).sub(center))*180/Math.PI);
  }
}
Object.assign(data,{lean:stats(lean),hips:stats(hips),knee:stats(knees)});
const duration = b.motion.length/(140/T);
data.stride=b.motion.length;
// Start each strip where the same foot starts to recover.
while (b.phase < 1-dt/duration) frame(true);
let col=0;
for(let i=0;col<16;i++) {
  frame(true);
  if (i!==Math.round(col*duration/dt/16)) continue;
  const label=tag+' '+Math.round(i*dt*1000)+' MS';
  side.draw(b,col>>3,col%8,false,label);
  rear.draw(b,col>>3,col%8,crop(158,220),label,{offset:v()});
  col++;
}
side.save(tag+'-side',out); rear.save(tag+'-chase',out);

// A height ruler and the obstacle's actual collision envelope. The drop
// crop follows Wren vertically. All labels are measured game time.
for(const kind of ['dodge','leap','bench','car','drop','miss']) {
  stage(kind);
  const start=p.y, dropping=kind==='miss'||kind==='drop';
  if (kind!=='drop') pressed.add('Space');
  const sheet=new Sheet(2,{W:182,H:320});
  const samples=[], trace=data.actions[kind]=[];
  let plan,landing,apex=0,apexAt=0;
  for(let i=1;i<=200;i++) {
    const y=frame(), time=i*dt;
    const air=y-A.h;
    if(i===1) {
      plan=p.vault;
      const span=plan?.total ?? (kind==='dodge'?.2:kind==='drop'?(p.dropTotal||.42):.58);
      const count=kind==='miss'?8:12;
      for(let j=0;j<count;j++) samples.push(1+Math.round((span/dt-1)*j/(count-1)));
      if(kind==='miss') for(let j=1;j<5;j++) samples.push(Math.round((span+.08*j)/dt));
      if(kind==='dodge' && before) samples.push(29,35,38,43);
    }
    if (air>apex) {apex=air;apexAt=time;}
    if(p.landing && !landing) {
      landing=time;
      samples.push(i+5,i+11,i+Math.round(p.landing.total/dt*.74),i+Math.round(p.landing.total/dt));
    }
    const c=samples.indexOf(i);
    if(c>=0) {
      const camera=new THREE.OrthographicCamera(-.69,.69,1.214,-1.214,.1,12);
      const ground=dropping?y:air, mid=dropping?.54:1.045;
      camera.position.set(-5,mid-(dropping?0:ground),0);
      camera.lookAt(0,camera.position.y,0);
      const backdrop=(buf,w,h)=>{
        const px=w/1.38, line=h/2+(mid+(dropping?ground:0))*px;
        const obj=plan?.on, z=obj?(obj.y-p.y)/T:0, half=obj?(obj.hy||obj.wid/2)/T:0;
        for(let j=0,k=0;j<h;j++)for(let l=0;l<w;l++) {
          const top=line-(plan?.height||0)*px;
          const prop=obj && j>top && Math.abs((l-w/2)/px-z)<half;
          const color=j>line?[194,205,203]:prop?(j<top+4?[39,83,85]:[147,178,175]):
            dropping && l<10 && j>h-h*Math.min(1,y/7.05)?[48,133,131]:[234,236,231];
          buf[k++]=color[0];buf[k++]=color[1];buf[k++]=color[2];
        }
      };
      sheet.draw(b,c>>3,c%8,camera,Math.round(time*1000)+' MS  '+(dropping?y:air).toFixed(2)+' T',{offset:v(),backdrop});
    }
    const hand=pos(b.motion.lead>0?'RightHand':'LeftHand');
    trace.push({ms:time*1000,y,air,z:(p.y-start)/T,hip:pos('Hips').y+y,hand:hand.y+y,
      toes: ['LeftToeBase','RightToeBase'].map(n=>{const q=pos(n);return [q.y+y,q.z+(p.y-start)/T]} )});
    if(landing && time>=landing+.52) break;
    if(before && kind==='dodge' && i===90) break;
  }
  if(samples.length!==16 || new Set(samples).size!==16) throw Error(kind+' samples');
  const contact=trace.find(o=>o.ms===(landing ?? .2)*1000);
  const depth=contact.hip-Math.min(...trace.filter(r=>r.ms>=contact.ms && r.ms<contact.ms+160).map(r=>r.hip));
  const travel=contact.z;
  data.summary[kind]={landing,apex,apexAt,travel,depth};
  console.log(kind,data.summary[kind]);
  sheet.save(tag+'-'+kind,out);
}
writeFileSync(out+tag+'.json',JSON.stringify(data,(k,v)=>typeof v==='number'?+v.toFixed(7):v,2));

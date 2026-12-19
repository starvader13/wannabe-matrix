import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
globalThis.location={search:''};
registerHooks({load(url,ctx,next){
 if(url.endsWith('/sprint_sheet.mjs'))return {format:'module',shortCircuit:true,source:readFileSync(new URL(url),'utf8').replace("'_ref/sprint/'","'../../round6/game/_ref/sprint/'")};
 return next(url,ctx);
}});
const {init,people,THREE}=await import('./headless.mjs');
const {Sheet}=await import('./sprint_sheet.mjs');
await init([]);
const b=new people.Body('wren','Wren','player'), V=()=>new THREE.Vector3(), pos=k=>b.bones[k].getWorldPosition(V()).sub(b.g.position);
const clips=process.argv.slice(2);
const sheet=new Sheet(2*clips.length,{W:157,H:176});
for(const [n,name] of clips.entries()){
 const raw=b.clips[name],dt=(name==='jog'?2.07:name==='before'?1.98:1.9)/4.375/32;
 console.log(name,raw?.duration,raw?.end,'hipY lean knee thigh shin shoeY shoeZ toeY toeZ wristZ');
 for(let i=0;i<32;i++){
 const u=i/32;
 if(raw){ b.stack.add(name,u*raw.duration,true,1); b.stack.apply(false); }
 else {b.motion.phase=u-dt*4.375/(name==='before'?1.98:1.9); b.g.position.z+=dt*4.375;b.update(dt,{v:4.375,yaw:0,look:0,travel:0});}
 if(i%2===0) sheet.draw(b,2*n+(i>>4),i/2%8,false,name+' '+i);
 const h=pos('Hips'),head=pos('Head').sub(h),hip=pos('LeftUpLeg'),k=pos('LeftLeg'),f=pos('LeftFoot'),t=pos('LeftToeBase'),w=pos('LeftHand'),a=k.clone().sub(hip),l=f.clone().sub(k);
 console.log((i+'').padStart(2),[h.y,Math.atan2(head.z,head.y)*57.3,180-a.angleTo(l)*57.3,Math.atan2(a.z,-a.y)*57.3,Math.atan2(l.z,-l.y)*57.3,f.y,f.z,t.y,t.z,w.z].map((e,i)=>e.toFixed(i>0&&i<5?0:3).padStart(6)).join(' '));
 }
}
sheet.save('probe','../out/');

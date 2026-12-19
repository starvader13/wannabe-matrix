// Horizontal travel of the ball of the foot during the flat part of each support.
// Sample by clip phase, independent of whether the solver calls a foot planted.
import { init, people, THREE } from './headless.mjs';
await init(['wren']);
for (const [v,from,to] of [[1.25,.36,.68],[2.75,.32,.46],[4.375,.33,.47]]) {
  const b = new people.Body('wren'), dt = 1/120, pos = new THREE.Vector3();
  const feet = ['Left','Right'].map(side => ({ bone:b.g.getObjectByName('mixamorig'+side+'ToeBase'), prev:null }));
  let dist=0, n=0, sum2=0;
  for (let i=0;i<1080;i++){
    b.g.position.z = i*v*dt;
    b.update(dt,{v, yaw:0, travel:0});
    for(let j=0;j<2;j++){
      const phase=(b.phase+j*.5)%1, f=feet[j];
      if(i<120 || phase<from || phase>to){f.prev=null;continue;}
      f.bone.getWorldPosition(pos); pos.y=0;
      if(f.prev){const d=pos.distanceTo(f.prev);dist+=d;sum2+=d*d;n++;}
      (f.prev??=new THREE.Vector3()).copy(pos);
    }
  }
  console.log(v,n,'samples, mean',dist/(n*dt),'rms',Math.sqrt(sum2/n)/dt,'tiles/s');
}

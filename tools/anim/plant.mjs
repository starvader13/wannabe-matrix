// Sample three seconds of settled gait on the final skeleton.
// Include toe-off and catch in the low-shoe measure even when IK is free.
import {people,THREE} from './headless.mjs';

export function sampleGait(fps,v) {
  const b=new people.Body('wren','Wren','player');
  const prev=[], toe=new THREE.Vector3();
  const low=[], poses=b.stack.joints.map(()=>new THREE.Quaternion());
  let maxTurn=0, high=0;
  let peak=0, contacts=0, steps=0;
  for (let i=0;i<fps*4;i++) {
    b.g.position.z+=v/fps;
    b.update(1/fps,{v,yaw:0,go:true,travel:0,look:0});
    b.stack.joints.forEach((joint,k)=>{
      if (i>=fps && !joint.finger) maxTurn=Math.max(maxTurn,poses[k].angleTo(joint.b.quaternion)*fps);
      poses[k].copy(joint.b.quaternion);
    });
    b.feet.forEach((f,j)=>{
      f.toe.getWorldPosition(toe);
      if (i>=fps) {
        const slide=Math.hypot(toe.x-prev[j].x,toe.z-prev[j].z)*fps;
        high=Math.max(high,slide);
        if (f.locked && !f.landed) {
          peak=Math.max(peak,slide);
          contacts++;
        }
        if (f.landed) steps++;
        if (Math.max(toe.y,prev[j].y)<f.sole+.025) low.push(slide);
      }
      prev[j]=toe.clone();
    });
  }
  low.sort((a,b)=>a-b);
  const p95=low[Math.floor(.95*(low.length-1))];
  return {fps,v,peak,steps,contacts,high,maxTurn,p95,lowSamples:low.length};
}

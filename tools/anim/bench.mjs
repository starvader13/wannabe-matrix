// Pose, update the graph and calculate the bone palettes. No renderer or GPU.
import { init, people } from './headless.mjs';
await init();
const models = people.MODELS.filter(people.hasModel);
const cast = Array.from({length:30}, (_,i) => {
  const guard = i%6 === 2, type = guard && people.hasModel('guard') ? 'guard' : models[i%models.length];
  const body = new people.Body(type,'Person '+i,guard ? 'usher' : 'resident');
  return { body, state:{ v:i%3===0 ? 0 : guard ? 1.45 : 1.25, yaw:0, travel:guard ? Math.PI/2 : 0, guard } };
});
for (const near of [30,10]) {
  const times = [];
  for (let j=0;j<500;j++) {
    const start = performance.now();
    for (let i=0;i<cast.length;i++) {
      const {body:b,state:s} = cast[i];
      s.far = i >= near;
      b.g.position.z += Math.cos(s.travel)*s.v/60;
      b.g.position.x += Math.sin(s.travel)*s.v/60;
      b.update(1/60,s);
      b.g.updateMatrixWorld();
      for (const m of b.meshes) m.skeleton?.update();
    }
    if (j>=100) times.push(performance.now()-start);
  }
  times.sort((a,b) => a-b);
  console.log(near,'near,',30-near,'far. Median',times[200].toFixed(3),'p95',times[380].toFixed(3),'ms');
}

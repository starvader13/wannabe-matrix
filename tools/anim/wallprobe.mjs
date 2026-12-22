// Where Iris's shoes and hands are relative to the wall on a wall run or a climb, frame by frame, with no browser.
//   node tools/anim/wallprobe.mjs wall|climb [top]
globalThis.location = { search: '' };
const { init, people, THREE } = await import('./headless.mjs');
const { wallRise, WALL, climbHeight, climbSteps, CLIMB } = await import('../../src/traversal.js');
await init([]);
const kind = process.argv[2] || 'wall', top = +(process.argv[3] || 5.2);
const b = new people.Body('wren', 'Wren', 'player'), V = () => new THREE.Vector3();
const local = name => { const q = b.g.quaternion.clone().invert(); return b.bones[name].getWorldPosition(V()).sub(b.g.position).applyQuaternion(q); };
const dt = 1 / 60, total = kind === 'wall' ? .42 : .8, d = .26;
const f = v => v.toFixed(2).padStart(6);
console.log('   u   rise |  L.foot y z  |  R.foot y z  |  L.hand y z  |  R.hand y z  | hips y z');
for (let i = 0; i <= Math.round(total / dt) + 4; i++) {
  const u = Math.min(1, i * dt / total);
  const s = { v: kind === 'wall' ? 4.8 : 0, yaw: 0, look: 0, travel: 0, wallD: d };
  let rise;
  if (kind === 'wall') { s.wall = u; rise = wallRise(u) - WALL.sink * Math.min(1, Math.max(0, (u - WALL.coil) / (1 - WALL.coil))); }
  else { s.climb = u; s.climbTop = top; s.climbSteps = climbSteps(top); rise = climbHeight(u, top); s.lipY = top + CLIMB.lip - rise; }
  s.rise = rise; b.g.position.y = rise;
  b.update(dt, s);
  b.g.updateMatrixWorld(true);
  if (i % 2) continue;
  const lf = local('LeftFoot'), rf = local('RightFoot'), lh = local('LeftHand'), rh = local('RightHand'), h = local('Hips');
  console.log(f(u), f(rise), '|', f(lf.y), f(lf.z), '|', f(rf.y), f(rf.z), '|', f(lh.y), f(lh.z), '|', f(rh.y), f(rh.z), '|', f(h.y), f(h.z));
}

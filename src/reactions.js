// One world clock for the combat lockout and the pose, including frames
// spent off camera. yaw is the direction of the push, from +Z toward +X.
export const DOWN = .98, RISE = 1.14;
export const knockedDown = e => !!e?.reaction?.fall;

export function react(t, dx, dy, fall, pulled = false) {
  const total = fall ? DOWN + RISE : pulled ? .5 : .30;
  t.reaction = { fall, pulled, yaw: Math.atan2(dx,dy), age: 0, total };
  t.stun = Math.max(t.stun,total);
  t.moving = false;
  if (fall) t.facing = Math.atan2(-dy,-dx);
}

// Iris has a shorter floor hold and springs up sooner than a Shade.
// Map both beats onto the same captured poses, including when culled.
export const CRASH_DOWN = .58, CRASH_RISE = .78;
export function wallImpact(p, nx, ny, fall) {
  const total = fall ? CRASH_DOWN + CRASH_RISE : .30;
  p.reaction = { wall:true, fall, yaw:Math.atan2(nx,ny), age:0, total };
  p.bumpCd = total + .85;
  // A bump only turns her shoulder and takes her speed; pushing her back off the wall while she still runs into it shakes.
  const speed = fall ? 184 : 0;
  p.kx = nx*speed; p.ky = ny*speed;
  if (fall) {
    p.stun = total;
    p.facing = Math.atan2(-ny,-nx);
    p.vx = p.vy = p.climbT = p.holdT = p.buffer.t = 0;
    p.moving = false;
  }
}

export function advanceReaction(t, dt) {
  if (t.bumpCd > 0) t.bumpCd = Math.max(0,t.bumpCd-dt);
  if (t.balanceT > 0) t.balanceT = Math.max(0,t.balanceT-dt);
  const r = t.reaction;
  if (!r) return;
  r.age += dt;
  if (r.age < r.total) return;
  t.reaction = null;
  // Give the defender a chance to act. Hits can still do damage.
  if (r.fall && !r.wall) t.balanceT = 1.1;
}

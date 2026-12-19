// A reversal sheds momentum faster than a release. Preserve the attack approach.
export function response(vx, vy, x, y, attacking, dt) {
  const accelerating = x*x+y*y > vx*vx+vy*vy;
  const rate = attacking ? (accelerating ? 9 : 12) :
    x === 0 && y === 0 ? 23 : vx*x+vy*y < 0 ? 39 : accelerating ? 26 : 22;
  return -Math.expm1(-rate*dt);
}

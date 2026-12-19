// Wren's action clocks. Distances on the map are pixels, heights are tiles.
export const LEAP = .58, DODGE = .20;
export const PUSH = .09; // fraction spent gathering on the supporting shoe

// Match roof pace through the push and catch. Integrating the curve
// between frames gives the same range even on a partial final frame.
export function leapDistance(u, pace) {
  const t = Math.min(1,Math.max(0,(u-PUSH)/.85));
  return LEAP*(pace*u+(540-pace)*t*t*(3-2*t));
}

export function vaultDistance(v,u) {
  // Two monotone cubics meet at full speed. From close in, spend more
  // of the first half rising before the leading foot crosses the lip.
  const mid = .24+.18*Math.min(1,v.approach/18);
  const speed = Math.min(.86,3*mid-v.entry/2);
  const first = u < .5, t = first ? u*2 : u*2-1;
  const a = first ? 0 : mid, b = first ? mid : 1;
  const start = first ? v.entry/2 : speed, end = first ? speed : v.exit/2;
  return a+(b-a)*t*t*(3-2*t)+t*(1-t)*((1-t)*start-t*end);
}

// A short push, then gravity. The car also takes weight through the
// hand, so its arc flattens a little as the body passes over the palm.
export function airHeight(u, vault) {
  const t = Math.min(1,Math.max(0,(u-PUSH)/(1-PUSH)));
  const arc = 4*t*(1-t);
  if (!vault) return .95*arc;
  return vault.on.len ? vault.height*arc*(1+.65*(1-arc)) : (vault.height+.055)*arc;
}

// Preserve the combat window and reach. Spend the extra speed after
// the push, then decelerate into the catch instead of stopping instantly.
export function dodgeDistance(u) {
  return DODGE*(180*u+360*u*u*(3-2*u));
}

export function dodgeHeight(u) {
  const t = Math.min(1,Math.max(0,(u-.15)/.85));
  return .52*t*(1-t);
}

// A missed roof already has downward speed at roof level. Solve for
// the remaining flight time, then use the same velocity in the picture.
export const descent = 4*.95/(LEAP*(1-PUSH));
export function dropTime(height, speed) {
  return (Math.sqrt(speed*speed+2*76*height)-speed)/76;
}
export function dropHeight(height, u, speed, total) {
  return height*(1-u*u)-speed*total*u*(1-u);
}

// Three steps up the wall, then spring away before the feet come down.
export function wallHeight(u) {
  const t = Math.min(1,Math.max(0,u/.78));
  return .69*t*(2-t)-.35*Math.max(0,(u-.78)/.22)**2;
}

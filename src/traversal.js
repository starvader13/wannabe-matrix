// Iris's action clocks. Distances on the map are pixels, heights are tiles.
export const LEAP = .58, DODGE = .20;
export const PUSH = .09; // fraction spent gathering on the supporting shoe

// Match roof pace through the push and catch. Integrating the curve
// between frames gives the same range even on a partial final frame.
// range: how far the whole leap goes (an aimed leap: src/roofs.js), and time: how long it takes. The defaults are the
// full, unaimed leap. She sets off at roof pace and the rest of the distance is spent over the gap.
export function leapDistance(u, pace, range = 540*LEAP, time = LEAP) {
  const t = Math.min(1,Math.max(0,(u-PUSH)/.85)), run = Math.min(pace*time, range*.7);
  return run*u+(range-run)*t*t*(3-2*t);
}
// The share of the leap at which she has gone d pixels (the inverse of leapDistance, which only ever goes forward).
export function leapAt(d, pace, range, time) {
  let a = 0, b = 1;
  for (let i = 0; i < 30; i++) { const m = (a+b)/2; if (leapDistance(m,pace,range,time) < d) a = m; else b = m; }
  return (a+b)/2;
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


// Three steps up the wall, then a crouch on the face: the push-off comes from that coil, not from mid-stride.
// The feet are on the wall throughout, so the rise is in bursts: slow while a foot is loading, quick between steps.
export const WALL = { top: .86, coil: .7, steps: 3, sink: .07 };
export function wallRise(u) {
  const t = Math.min(1,Math.max(0,u/WALL.coil)), n = WALL.steps;
  const g = t-.45*Math.sin(2*Math.PI*n*t)/(2*Math.PI*n);
  return WALL.top*(1-(1-g)**2);
}

// Off the wall at a Shade: a flat, floating arc that lands as the kick's follow-through ends (seconds from the push).
// Lower gravity than a fall, so the flying kick reads in the air instead of skimming the pavement.
export const KICK_AIR = .34, KICK_G = 24;
export function kickHeight(t, h0) {
  const v0 = (KICK_G*KICK_AIR*KICK_AIR/2-h0)/KICK_AIR;
  return Math.max(0,h0+v0*t-KICK_G*t*t/2);
}

// The climb up a building's face, for a roof h tiles over the street. She plants a foot on the face, takes it in a
// few long strides, catches the coping with both hands, hangs a beat on them, pulls up onto the parapet and steps
// down onto the roof. Fractions of the climb's clock; lip: the coping's height over the roof, reach: from her soles
// to her hands overhead; flat: the height used where there is none (the flat view, and tests).
export const CLIMB = { plant: .12, catch: .48, hang: .56, over: .82, lip: .42, reach: 1, flat: 5 };
export const climbSteps = h => h < 8 ? 2 : 3;
// Seconds: longer for a taller building, quicker straight out of a sprint.
export function climbTime(h, fast) {
  return (.8+.3*Math.min(1,Math.max(0,(h-5)/13)))*(fast ? .88 : 1);
}
const ease3 = t => t*t*(3-2*t);
// Her soles over the street, in tiles, at u of the climb.
export function climbHeight(u, h) {
  const C = CLIMB, hang = Math.max(.5,h+C.lip-C.reach);
  if (u <= C.plant) return 0;
  if (u < C.catch) {
    // A stride at a time: a slow push off each planted foot, quick between. Off the ground from a standstill,
    // and no speed left as the hands reach the coping.
    const n = climbSteps(h), t = (u-C.plant)/(C.catch-C.plant);
    const g = t-.5*Math.sin(2*Math.PI*n*t)/(2*Math.PI*n), x = g**.8;
    return hang*x*x*(3-2*x);
  }
  if (u < C.hang) return hang-.06*Math.sin(Math.PI*(u-C.catch)/(C.hang-C.catch));    // the arms take her weight
  if (u < C.over) return hang+(h+C.lip-hang)*ease3((u-C.hang)/(C.over-C.hang));        // up onto the coping
  return h+C.lip*(1-ease3((u-C.over)/(1-C.over)));                                    // and down onto the roof
}
// How far out from the face her feet are (pixels; below zero is over the roof). She keeps d0 off it on the way up.
export function climbOut(u, d0, inset) {
  const C = CLIMB;
  if (u < C.hang) return d0;
  if (u < C.over) return d0+(-3-d0)*ease3(Math.min(1,(u-C.hang)/(C.over-C.hang)/.85));
  return -3+(-inset+3)*ease3((u-C.over)/(1-C.over));
}

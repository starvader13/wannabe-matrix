// Iris and the people round her on the pavement (residents and passers-by): bumps, stepping aside, a word in passing.
// Called once a frame from the street's update (src/main.js), after everyone has moved.
import { G } from './state.js';
import { moveEntity } from './world.js';
import { react } from './reactions.js';
import { bubble, LINES } from './street.js';
import { directed } from './mind/brain.js';
import { exRoll } from './extras.js';
import { offKerb2 } from './traffic.js';
import { tileAt, T, ROAD } from './world.js';
const roadAt = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD, onRoad = e => roadAt(e.x, e.y);

// In the air: a leap, a drop, a vault, a wall run or a climb (as src/main.js separate).
const aloft = e => !!(e.dodge && e.dodge.leap) || e.dropT > 0 || !!e.vault || !!e.wallRun || !!e.climb;

// Iris among the people of the street (residents and passers-by, src/extras.js). A passer-by gives way to anyone,
// never the other way round. Someone she runs into starts, stumbles a step, turns to look and says so; someone in her
// way steps aside; someone she walks past, unhurried and close, may say good afternoon.
const startled = a => a.kind === 'resident' && (a.kin || a.authored || a.away || a.dazed || a.dying || a.awake || a.out || a.inStep ||
  ['fight', 'flee', 'report', 'steal', 'dazed'].includes(a.act.type) || directed(a));
// Never out over the kerb, though, when standing: a passer-by standing on the pavement makes room along it or back
// from it, not into the road. (Iris idle at a zebra's end: those waiting by her were edged off the kerb and stood
// there, and the cars waited on them.) One walking may be pushed to the kerb's very edge, never off it: three meeting
// on a narrow pavement get past each other, and nobody is shoved round a corner through the junction.
// share: how much of the overlap is theirs to undo (two passers-by share it). True if they moved.
function giveWay(a, b, share = 1) {
  const dx = a.x - b.x, dy = a.y - b.y, min = a.r + b.r - 2;
  if (Math.abs(dx) > min || Math.abs(dy) > min) return false;
  const d = Math.hypot(dx, dy) || 0.01;
  if (d >= min) return false;
  const k = (min - d) * share / d;
  let px = dx * k, py = dy * k;
  // Walking into someone standing in their way: a step round them, to the side they are already on.
  if (a.moving && !b.moving) {
    const hx = Math.cos(a.facing), hy = Math.sin(a.facing);
    if (dx * hx + dy * hy < 0) { const sd = Math.sign(dy * hx - dx * hy) || 1; px += -hy * sd * (min - d) * share; py += hx * sd * (min - d) * share; }
  }
  // How far over the kerb a body would be there (0: clear of the road). For one on the pavement, a push that puts
  // them further over is cut to the part of it that does not; and none at all if no part of it will do. (Walking
  // too: one pushed out to walk along the kerb's very edge, a shoulder over it, held each car at the lights.)
  const now = Math.hypot(...offKerb2(a)), bad = (x, y) => Math.hypot(...offKerb2(a, x, y)) > now + .01;
  if (!onRoad(a) && bad(a.x + px, a.y + py)) {
    if (!bad(a.x + px, a.y)) py = 0;
    else if (!bad(a.x, a.y + py)) px = 0;
    else return false;
  }
  moveEntity(a, px, py);
  return true;
}
// Two passers-by pressed together: each gives half; one that cannot (the kerb behind them) leaves it all to the
// other. (One giving all of it, the other none, left two stuck nose to nose for twenty seconds when the one whose
// turn it was had the road at its back.) One stepping up off the road is let up onto the pavement: the one on it
// gives way. (Three waiting shoulder to shoulder at a kerb kept one out in the road for half a minute.)
function share(a, b) {
  if (onRoad(a) !== onRoad(b)) { const [on, off] = onRoad(a) ? [a, b] : [b, a]; if (!giveWay(off, on)) giveWay(on, off); return; }
  const ma = giveWay(a, b, .5), mb = giveWay(b, a, .5);
  if (ma !== mb) giveWay(ma ? a : b, ma ? b : a, .5);
}
export function crowd(dt) {
  const p = G.player, xs = G.extras;
  if (!p || G.realm !== 'sim' || p.away) return;
  // Only those in shot need to make room (out of shot nobody sees them overlap, and it is most of the cost).
  const shot = G.inView || (() => true);
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i];
    if (!shot(a.x, a.y)) continue;
    for (let j = i + 1; j < xs.length; j++) share(a, xs[j]);
    // (One that has got nowhere a while squeezes by whoever stands still in the one way through, Iris or a resident at
    // what they came to do, as residents squeeze by Iris (src/combat.js holds): neither pushes the other. Idle on a
    // pavement a body wide by a building's corner, she held a passer-by there twenty seconds; four residents at work
    // across a pavement by a wall held another forty. src/world.js followPath, src/extras.js go.)
    for (const b of G.ents) if (b.alive && !b.dying && !b.away && !b.roof && !aloft(b) && !(a.squeeze > 0 && (b === p ? !b.moving : b.kind === 'resident' && (!b.moving || b.act && b.act.phase === 'do')))) giveWay(a, b);
  }
  if (p.roof || aloft(p) || p.ko > 0) return;
  const v = Math.hypot(p.vx || 0, p.vy || 0), fx = v > 1 ? p.vx / v : 0, fy = v > 1 ? p.vy / v : 0;
  const pick = list => list[(exRoll() * list.length) | 0];        // the crowd's own dice, never the game's
  const near = (a) => {
    const dx = a.x - p.x, dy = a.y - p.y;
    if (Math.abs(dx) > 70 || Math.abs(dy) > 70) { a.byIris = false; return; }
    if (!a.alive || a.roof || startled(a) || (a.stun > 0 && !a.reaction)) return;
    const d = Math.hypot(dx, dy) || 0.01;
    if (d > 70) { a.byIris = false; return; }
    // Run into: a start and a stumble step back, a look, a word. Three seconds before the same person can be again
    // (a time, not a count: nothing else winds it down). A resident stumbles without being held: they walk on.
    if (d < a.r + p.r + 2 && v > 75 && !(G.t - (a.bumpAt ?? -99) < 3)) {
      a.bumpAt = G.t;
      if (a.extra) { a.reaction = { fall: false, pulled: true, yaw: Math.atan2(dx, dy), age: 0, total: .5 }; a.stun = .5; }
      else { const stun = a.stun; react(a, dx, dy, false, true); a.stun = stun; }
      a.kx = dx / d * 110; a.ky = dy / d * 110;
      a.lookAt = p; a.lookUntil = G.t + 2.2;
      bubble(a, pick(LINES.bumped), true);
      return;
    }
    // In her way, walking: a step to the side.
    const ahead = (dx * fx + dy * fy) / d;
    if (a.moving && v > 30 && d < 48 && ahead > .6) {
      const side = (dx * -fy + dy * fx) >= 0 ? 1 : -1;
      moveEntity(a, -fy * side * 38 * dt, fx * side * 38 * dt);
    }
    // Passing close at a walk: now and then, a good afternoon.
    if (!a.byIris && d < 52 && v > 12 && v < 90 && !a.talking && !(a.act && a.act.type === 'chat')) {
      a.byIris = true;
      if ((a.greetT ?? -99) < G.t - 40 && exRoll() < .3) { a.greetT = G.t; a.lookAt = p; a.lookUntil = G.t + 1.6; bubble(a, pick(LINES.greet)); }
    }
  };
  for (const a of G.residents) near(a);
  for (const a of xs) near(a);
}

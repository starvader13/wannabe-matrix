// Iris and the people round her on the pavement (residents and passers-by): bumps, stepping aside, a word in passing.
// Called once a frame from the street's update (src/main.js), after everyone has moved.
import { G } from './state.js';
import { moveEntity } from './world.js';
import { react } from './reactions.js';
import { bubble, LINES } from './street.js';
import { directed } from './mind/brain.js';
import { exRoll } from './extras.js';

// In the air: a leap, a drop, a vault, a wall run or a climb (as src/main.js separate).
const aloft = e => !!(e.dodge && e.dodge.leap) || e.dropT > 0 || !!e.vault || !!e.wallRun || !!e.climb;

// Iris among the people of the street (residents and passers-by, src/extras.js). A passer-by gives way to anyone,
// never the other way round. Someone she runs into starts, stumbles a step, turns to look and says so; someone in her
// way steps aside; someone she walks past, unhurried and close, may say good afternoon.
const startled = a => a.kind === 'resident' && (a.kin || a.authored || a.away || a.dazed || a.dying || a.awake || a.out || a.inStep ||
  ['fight', 'flee', 'report', 'steal', 'dazed'].includes(a.act.type) || directed(a));
function giveWay(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, min = a.r + b.r - 2;
  if (Math.abs(dx) > min || Math.abs(dy) > min) return;
  const d = Math.hypot(dx, dy) || 0.01;
  if (d < min) moveEntity(a, dx / d * (min - d), dy / d * (min - d));
}
export function crowd(dt) {
  const p = G.player, xs = G.extras;
  if (!p || G.realm !== 'sim' || p.away) return;
  // Only those in shot need to make room (out of shot nobody sees them overlap, and it is most of the cost).
  const shot = G.inView || (() => true);
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i];
    if (!shot(a.x, a.y)) continue;
    for (let j = i + 1; j < xs.length; j++) giveWay(a, xs[j]);
    for (const b of G.ents) if (b.alive && !b.dying && !b.away && !b.roof && !aloft(b)) giveWay(a, b);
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

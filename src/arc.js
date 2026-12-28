// The story after Iris has her powers: what Lethe does about her, in set pieces between the rescues.
//   the count   Lethe stops the street to count heads. Everyone it still holds turns, four times, to where it thinks
//               she is. Be out of their sight each time (a roof, a corner, Argus's static) and it loses her entirely.
//               Be seen, and Shades step out of the people standing nearest.
//   the seam    Argus finds a loose stitch somewhere across the district. Reach it before Lethe sews it shut, with
//               Shades stepping out of the crowd along the way. Each one pulled makes the Warden arrive weaker.
//   the Warden  the whole street turns when it arrives, and when it is half beaten Lethe spends people on her.
//               (Its voice at three quarters, the Filing at a quarter and the finish are src/climax.js.)
//   letting go  when the Warden falls, everyone Lethe still holds stops and faces the tower. Nobody is driving.
// Nothing here blocks the rescues: a set piece that is ignored simply ends, on Lethe's terms.
import { G, feed, tally, think, listen, emit } from './state.js';
import { T, PW, PH, plaza, randomWalkPoint, findPath, openAt, lineClear, places, tileAt, PAVE, PLAZA } from './world.js';
import { cars } from './traffic.js';
import { dist } from './util.js';
import { live } from './combat.js';
import { sfx } from './audio.js';
import { possess, hostFor, addHeat } from './agents.js';
import { sees, MIND } from './mind/senses.js';
import { tell, BOARD, slipping } from './mind/tally.js';
import { look } from './grip.js';
import { tickSay, dirTo } from './tick.js';
import { camEye } from './hacks.js';
import { ARRIVAL, AT50, FINISH } from './script/climax.js';
import { Nm, Up, poss } from './names.js';

// Which set piece follows which rescue: the count of people out, and what Lethe does next.
const PLAN = { 1: 'count', 2: 'run', 4: 'count', 5: 'run' };
const PULSES = [3, 9, 15, 21], COUNT_FOR = 24;
let banner = () => {};

export function initArc(opts = {}) {
  banner = opts.banner || banner;
  G.beat = null;
  G.arc = { queue: [], wait: 0, counts: 0, runs: 0, clean: 0, splinters: 0, keeper: 0, done: new Set() };
  if (!initArc.wired) {
    initArc.wired = true;
    listen('out', () => {
      const a = G.arc, kind = PLAN[G.freed.length];
      if (!kind || a.done.has(G.freed.length) || G.freed.length >= G.goal) return;
      a.done.add(G.freed.length); a.queue.push(kind); a.wait = Math.max(a.wait, 8);
    });
  }
}

// The line the mission read-out shows while a set piece is on.
export function beatText() {
  const b = G.beat;
  if (!b) return '';
  if (b.kind === 'count') return `${Nm.control} is counting heads: stay out of sight · ${Math.ceil(b.left)}s`;
  return `Reach the seam, ${dirTo(b.at)} · ${Math.ceil(b.left)}s`;
}

/* ---------- the count ---------- */

function startCount(a) {
  a.counts++;
  G.beat = { kind: 'count', left: COUNT_FOR, t: 0, pulse: 0, seen: 0, hard: a.counts > 1, check: 0 };
  banner({ kicker: `${Up.control} TAKES A COUNT`, title: 'EVERYONE STOPS', text: `Four times, everyone it holds will turn to find you, and so will its cameras. Be out of their sight each time: a roof, a corner, ${poss(Nm.max)} static when he offers it, or a camera he has looped.` });
  tally('One moment, everyone. I am only counting heads.', 7);
  tickSay(`Head count. Anything it sees that is not asleep gets a ${Nm.watcher}. Get above them. Nobody in there looks up.`, { dur: 7, log: true });
  G.stutter = Math.max(G.stutter, 0.5); sfx('glitch');
  emit('countStart');                     // the lessons (src/lessons.js L13)
}

function updateCount(b, dt) {
  const p = G.player, a = G.arc;
  b.t += dt; b.left = Math.max(0, COUNT_FOR - b.t);
  const next = PULSES[b.pulse];
  // A tick of the clock just before they turn, so the turn can be read and beaten.
  if (next !== undefined && !b.warned && b.t >= next - 1.1) { b.warned = true; sfx('tick'); G.floaters.push({ x: p.x, y: p.y, up: 30, owner: p, text: 'THEY ARE ABOUT TO TURN', t: 0, life: 1 }); }
  if (next !== undefined && b.t >= next) {
    b.pulse++; b.warned = false; b.check = 0.55;
    look({ r: 420, dur: b.hard ? 2 : 1.5, speak: b.pulse === 1 });
  }
  // Half a second into the turn, whoever Lethe holds and can see her has counted her.
  if (b.check > 0) {
    b.check -= dt;
    if (b.check <= 0 && !(G.scramble > 0) && !(p.ko > 0)) {
      // Lethe's cameras count too, unless Argus has looped them (src/hacks.js).
      const eye = G.residents.find(r => r.inStep && !slipping(r) && sees(r, p)) || camEye(p);
      if (eye) {
        b.seen++;
        tell('player', p.x, p.y, MIND.now, eye.id, true);
        G.floaters.push({ x: eye.x, y: eye.y, up: 34, owner: eye, text: 'COUNTED YOU', t: 0, life: 1.3 });
        tickSay(b.seen === 1 ? `${eye.name} has you. Move before the next turn.` : 'Seen again. It is going to send someone.', { dur: 3.5, urgent: true });
        sfx('deny');
      }
      emit('pulse', !!eye);               // each turn, seen or not (src/lessons.js L13)
    } else if (b.check <= 0) emit('pulse', false);       // (scrambled, or down: nobody counted her)
  }
  if (b.t < COUNT_FOR) return;
  G.beat = null;
  if (!b.seen) {
    // Counted everyone but her: Lethe has no idea where she is, and Argus has room to work.
    a.clean++;
    G.heat.delete('player'); BOARD.delete('player'); G.heatAt = null;
    for (const u of G.ushers) if (u.target === p && !u.wave) u.leaving = true;
    p.focus = 100; G.op.slack = Math.min(G.op.slackMax, G.op.slack + 30);
    banner({ kicker: 'THE COUNT CAME UP SHORT', title: `${Up.control} LOST YOU`, text: `It does not know where you are. Focus is full, and ${Nm.max} has 30 more ${Nm.hackTime}.` });
    tally('One short. I counted twice. Iris, where are you?', 8);
    tickSay('Clean. As far as it knows, you are a rounding error.', { dur: 5, log: true });
    emit('count', true);
    return;
  }
  // Seen: Shades step out of the people standing nearest.
  tally('There you are. Please stay where you are, Iris.', 7);
  let n = 0;
  for (let i = 0; i < Math.min(b.seen, b.hard ? 3 : 2); i++) { const h = hostFor(p); if (h) { possess(h, p); n++; } }
  if (!n) addHeat(p, 45);
  tickSay('It counted you. They are coming out of the crowd. Fight, or get on a roof and lose them.', { dur: 5, log: true });
  emit('count', false);
}

/* ---------- the seam ---------- */

// A spot on the street a fair run away, that she can actually reach.
function farPoint(p, lo, hi) {
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * 6.283, d = lo + Math.random() * (hi - lo);
    const x = Math.min(PW - 4 * T, Math.max(4 * T, p.x + Math.cos(a) * d)), y = Math.min(PH - 4 * T, Math.max(4 * T, p.y + Math.sin(a) * d));
    const pt = randomWalkPoint(x, y, 60);
    if (!pt || dist(pt, p) < lo * 0.8 || dist(pt, plaza.tower) < 150) continue;
    if (findPath(p.x, p.y, pt.x, pt.y)) return pt;
  }
  return null;
}

function startRun(a) {
  const p = G.player, hard = a.runs > 0, at = farPoint(p, hard ? 760 : 560, hard ? 1050 : 800);
  if (!at) return;
  a.runs++;
  const dur = hard ? 55 : 50;
  const seam = { x: at.x, y: at.y, r: 16, alive: true, name: 'the seam' };
  G.beat = { kind: 'run', left: dur, at: seam, hard, best: dist(p, seam), sendT: 6, sayT: 11, held: false };
  G.marks.push({ ref: seam, t: dur + 20 });
  banner({ kicker: `${Up.max} FOUND A SEAM`, title: 'RUN', text: `A loose stitch in the district, ${dirTo(seam)} of you. Touch it before ${Nm.control} sews it shut. Over the roofs is the short way.` });
  tickSay(`Loose stitch, ${dirTo(seam)}. It closes in ${dur}. Go over the buildings, not round them.`, { dur: 7, log: true });
  tally('That is not for you, Iris. Leave it be.', 7);
  addHeat(p, 35);
  sfx('glitch');
  emit('seamStart', seam);                                        // (src/lessons.js L19)
}

function endRun(b) {
  G.beat = null;
  G.marks = G.marks.filter(m => m.ref !== b.at);
}

function updateRun(b, dt) {
  const p = G.player, a = G.arc, d = dist(p, b.at);
  b.left -= dt;
  if (d < 44 && !p.roof && !(p.ko > 0)) {
    endRun(b);
    a.splinters++;
    p.focus = 100;
    for (const u of G.ushers) if (u.target === p && !u.wave) u.leaving = true;
    G.heat.delete('player');
    G.stutter = Math.max(G.stutter, 1.2); G.shake = Math.max(G.shake, 6); sfx('perfect');
    banner({ kicker: 'SEAM PULLED  /  ' + a.splinters, title: 'THE SEAM CAME APART', text: `Something ${Nm.control} was keeping for later just got weaker. The ${Nm.watchers} on you have lost track of you. Focus is full.` });
    tally('Put that back. Please. It is holding something up.', 8);
    tickSay('Got it. That was load-bearing. Something big just got lighter.', { dur: 5, log: true });
    emit('seam', true);
    return;
  }
  if (b.left <= 0) {
    endRun(b);
    tally('There. All mended.', 6);
    tickSay('Stitched shut. There will be another. There is always another.', { dur: 5, log: true });
    emit('seam', false);
    return;
  }
  // Lethe answers her progress: each stretch of ground she makes, someone ahead of her is put on.
  b.sendT -= dt;
  if (d < b.best - 150 && b.sendT <= 0) {
    b.best = d; b.sendT = 7;
    const mine = G.ushers.filter(u => u.target === p && live(u) && !u.leaving).length;
    if (mine < (b.hard ? 3 : 2)) { const h = hostFor(p); if (h) possess(h, p); else addHeat(p, 30); }
  }
  b.sayT -= dt;
  if (b.sayT <= 0) {
    b.sayT = 11;
    tickSay(d < 200 ? `Close. ${dirTo(b.at)[0].toUpperCase() + dirTo(b.at).slice(1)}, on the ground. Touch it.` : `${dirTo(b.at)[0].toUpperCase() + dirTo(b.at).slice(1)}. ${Math.ceil(b.left)} seconds. Keep moving.`, { dur: 3.5, urgent: true });
  }
}

/* ---------- the Warden, and the end of the afternoon ---------- */

// Called as the Warden arrives: the street turns, and every thread she pulled has made it lighter.
export function keeperArrives(K) {
  const a = G.arc, cut = Math.min(2, a.splinters) * 0.15;
  G.beat = null; a.queue.length = 0; a.keeper = 1; a.owed = 0;
  if (K && cut) { K.maxHp = Math.round(K.maxHp * (1 - cut)); K.hp = K.maxHp; feed(`The Warden arrives ${Math.round(cut * 100)}% lighter: the seams you pulled were part of it.`, 'good'); }
  look({ r: 520, dur: 2.2 });
  if (K && K.host && K.host.kin) think(ARRIVAL.think, 9, { story: true, first: true, while: () => G.stage === 5 });           // it is wearing her father
  tickSay(ARRIVAL.argus, { dur: 9, log: true, story: true, while: () => G.stage === 5 && !!G.registrar });      // (story: the script's own lines wait longer, src/pace.js)
}

// At half health Lethe sends AT50_SEND Watcher (two had made the second half a wall: Batch H), and holds it back while
// Iris is below AT50_HOLD health, so it never walks in on a knockout already coming.
export const AT50_SEND = 1, AT50_HOLD = 40;
function updateKeeper() {
  const a = G.arc, K = G.registrar, p = G.player;
  if (a.keeper === 2 && a.owed > 0) { sendOwed(a, K, p); return; }
  if (a.keeper !== 1 || !K || !live(K) || K.spawnT > 0 || K.hp > K.maxHp * 0.5 || G.wardenWait) return;
  a.keeper = 2; a.owed = AT50_SEND;
  look({ r: 520, dur: 1.6, speak: false });
  tally(AT50.lethe, 8, { story: true });
  sendOwed(a, K, p, true);
}
function sendOwed(a, K, p, first = false) {
  if (!K || !live(K) || G.wardenWait || !(p.hp >= AT50_HOLD) || p.ko > 0) {
    if (first) tickSay(AT50.hold, { dur: 6, log: true });
    return;
  }
  let n = 0;
  for (; a.owed > 0; a.owed--) { const h = hostFor(p); if (h) { possess(h, p); n++; } }
  tickSay(n ? AT50.argus : 'Half way. It is slowing. Finish it.', { dur: 6, log: true });
}

// The Warden is down: Lethe lets go of the street.
export function keeperFell() {
  const a = G.arc;
  a.keeper = 3; G.beat = null;
  for (const u of G.ushers) if (u.target === G.player) u.leaving = true;
  look({ at: plaza.tower, r: 700, dur: 4, speak: false });
  tickSay(FINISH.argus, { dur: 10, log: true });
}

// Knocked down by the Warden (or anyone, while it is after her): she does not wake on her doorstep across the district
// and walk all the way back to it (Batch I, the audit). She comes to down the street from it, RISE.r away, on open
// pavement it can see, on the side nearest the café (where the fight is meant to be: Adrian's window table), or her
// own door if the café is not about. It is no help: the Warden is whole as it was, and the knockout still counts.
// Only when it was the Warden's fight: it is after her, and close (RISE.near) or the last to hit her. The spot is
// pavement or plaza (never the road), clear of every solid and every car. Returns it, or null (then the doorstep).
// Getting up, she has RISE.grace seconds before anything can land on her (src/story.js takenBack).
export const RISE = { r: 300, lo: 220, hi: 420, near: 600, grace: 1, car: 48 };
const pavement = (x, y) => { const t = tileAt(Math.floor(x / T), Math.floor(y / T)); return t === PAVE || t === PLAZA; };
// Up again after it, the fight is back on once the Warden swings, grips, closes on her (RISE.close) or reels from her
// blow, or it is gone: Control's line about the knockout goes then (src/story.js takenBack, Batch J).
RISE.close = 160;
export function wardenBackOn(p = G.player, K = G.registrar) {
  if (!K || !K.alive || K.leaving || K.dying || !p) return true;
  return (K.atk?.phase === 'windup' && K.target === p) || !!K.grip || G.filing || K.stun > 0 || Math.hypot(K.x - p.x, K.y - p.y) < RISE.close;
}
export function riseNearWarden(p = G.player) {
  const K = G.registrar;
  if (!p || !K || !K.alive || K.leaving || K.dying || G.wardenWait || !isFinite(K.x)) return null;
  if (K.target !== p || !(Math.hypot(K.x - p.x, K.y - p.y) < RISE.near || p.lastHitBy === K)) return null;
  const cafe = places.cafe?.[0]?.door, home = p.home?.door, to = cafe || home;
  const want = to ? Math.atan2(to.y - K.y, to.x - K.x) : 0;
  // Every pavement tile centre RISE.lo..RISE.hi px from it: the nearest to RISE.r on the bearing nearest the café wins.
  let best = null, bs = Infinity;
  const tx0 = Math.floor((K.x - RISE.hi) / T), tx1 = Math.floor((K.x + RISE.hi) / T), ty0 = Math.floor((K.y - RISE.hi) / T), ty1 = Math.floor((K.y + RISE.hi) / T);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const x = (tx + .5) * T, y = (ty + .5) * T, d = Math.hypot(x - K.x, y - K.y);
    if (d < RISE.lo || d > RISE.hi || x < T || y < T || x > PW - T || y > PH - T || !pavement(x, y)) continue;
    const a = Math.atan2(y - K.y, x - K.x), off = Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want)));
    const score = off + Math.abs(d - RISE.r) / RISE.r;
    if (score >= bs || !openAt(x, y, (p.r || 9) + 2, true) || !lineClear(K, { x, y }) || cars.some(c => Math.hypot(c.x - x, c.y - y) < RISE.car)) continue;
    bs = score; best = { x, y };
  }
  return best;
}

// Someone being woken (Iris's channel beside them), defended, or awake and still inside: no set piece starts.
export function busyRescue(p = G.player) {
  return !!(G.stand || (p && p.ko > 0) || (p && p.channel && p.channel.anchor && p.channel.anchor.kind === 'resident')
    || G.residents.some(r => r.dazed && live(r) && !r.out));
}

// A hostile with Iris as its target (one still stepping out counts): a fight is on, so no set piece starts.
export function hunted(p = G.player) {
  if (!p) return false;
  if (G.registrar && G.registrar.alive && !G.registrar.dying && !G.registrar.leaving && !G.wardenWait && G.registrar.target === p) return true;
  return G.ushers.some(u => u.alive && !u.dying && !u.leaving && !(u.away && !u.present) && u.target === p);
}
// The calm gap after the last hostile lets her go (Batch E2: a seam run started 6 s after a failed defence, with two
// Watchers still on her).
export const CALM_GAP = 5;

export const cleanBeat = b => (b.kind === 'count' ? !b.seen && !b.warned && b.check <= 0 : b.left > 10);

// Put a set piece back at the front of the queue, untouched, to start again once the defence is over.
function deferBeat(a, b) {
  if (b.kind === 'run') endRun(b); else G.beat = null;
  a.queue.unshift(b.kind === 'run' ? 'run' : 'count'); a.wait = Math.max(a.wait, 8);
  if (b.kind === 'run') a.runs = Math.max(0, a.runs - 1); else a.counts = Math.max(0, a.counts - 1);
  tickSay(b.kind === 'run' ? `The seam can wait. Keep ${G.stand.who.name} safe.` : `The count can wait. Keep ${G.stand.who.name} safe.`, { dur: 4, log: true });
}

// Start a set piece now (the story queues them; tests and the browser console call this).
export function startBeat(kind) { if (kind === 'count') startCount(G.arc); else startRun(G.arc); return G.beat; }

export function updateArc(dt) {
  const a = G.arc, p = G.player;
  // Playing Argus at the console, the count and the seam go on without her (src/story.js switchControl).
  const tickHelps = G.control === 'tick' && G.realm === 'real' && G.stage === 4 && G.beat && p && p.present;
  if (!tickHelps && (!a || G.realm !== 'sim' || !p || p.away)) { if (G.beat && (G.realm !== 'sim' || G.stage !== 4)) { if (G.beat.kind === 'run') endRun(G.beat); G.beat = null; } return; }
  if (G.stage === 5) { updateKeeper(); return; }
  if (G.stage !== 4) return;
  const b = G.beat;
  // A wake turned into a defence while a set piece was on: the defence comes first, and the set piece waits its turn
  // (Batch E QA: the seam's clock ran over a defence, and the one being woken was put back with no "defend" step).
  // (Only one still going her way: a count that has already seen her, or a seam about to close, plays out to its end;
  // putting it back would wipe what she earned or lost in it.)
  if (b && G.stand && cleanBeat(b)) { deferBeat(a, b); return; }
  if (b) { if (b.kind === 'count') updateCount(b, dt); else updateRun(b, dt); return; }
  if (!a.queue.length) return;
  // Between rescues only: not while someone is being woken, defended or walked out, and not on a knocked-down Iris.
  if (busyRescue(p)) return;
  // Not in a fight either, and not until she has had a few seconds' calm after it.
  if (hunted(p)) { a.wait = Math.max(a.wait, CALM_GAP); return; }
  a.wait -= dt;
  if (a.wait > 0) return;
  a.wait = 6;
  const kind = a.queue.shift();
  if (kind === 'count') startCount(a); else startRun(a);
}

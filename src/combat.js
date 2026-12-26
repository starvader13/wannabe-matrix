import { react, advanceReaction, knockedDown } from './reactions.js';
import { G, feed, emit } from './state.js';
import { angDiff, rand } from './util.js';
import { moveEntity, lineClear, tileAt, T, ROAD, squeezing, slideRound } from './world.js';
import { sfx } from './audio.js';
import { thingAt, strikeThing, kickBin } from './things.js';
import { mod } from './deep.js';
import { raised } from './roofs.js';

// wind = wind-up before the blow lands, rec = recovery after it. Enemy wind-ups are long
// on purpose: that is the window the player dodges in.
export const ATK = {
  jab:   { wind: 0.09, rec: 0.15, range: 40, arc: 0.95, dmg: 8,  knock: 130 },
  cross: { wind: 0.11, rec: 0.18, range: 42, arc: 0.95, dmg: 10, knock: 170 },
  uppercut: { wind: 0.1, rec: 0.17, range: 40, arc: 0.95, dmg: 8, knock: 150 },
  hook:  { wind: 0.12, rec: 0.19, range: 42, arc: 1.1,  dmg: 10, knock: 190 },
  round: { wind: 0.17, rec: 0.32, range: 50, arc: 1.5,  dmg: 18, knock: 430 },
  sweep: { wind: 0.26, rec: 0.38, range: 56, arc: Math.PI, dmg: 14, knock: 320 },
  flykick:  { wind: 0.06, rec: 0.3,  range: 50, arc: 1.1, dmg: 16, knock: 540 },   // strike during a dodge
  palm:     { wind: 0.1,  rec: 0.34, range: 48, arc: 0.8, dmg: 22, knock: 720 },   // hold strike, then release
  wallkick: { wind: 0.05, rec: 0.3,  range: 60, arc: 1.3, dmg: 20, knock: 580 },   // dodge straight into a wall
  npc:   { wind: 0.5,  rec: 0.55, range: 38, arc: 0.9,  dmg: 8,  knock: 150 },
  usher: { wind: 0.55, rec: 0.32, range: 42, arc: 0.9,  dmg: 8,  knock: 210 },
  usher2: { wind: 0.4, rec: 0.3,  range: 42, arc: 0.9,  dmg: 7,  knock: 170 },   // the second and third blow of a burst
  snap:  { wind: 0.3, rec: 0.3, range: 46, arc: 0.9,  dmg: 6,  knock: 160, look: 'usher2' },    // a Shade's stop-hit: quick, light, all glint (0.30: the 0.22 it was ran under a reaction time)
  reg:   { wind: 0.42, rec: 0.3,  range: 56, arc: 1.2,  dmg: 13, knock: 300 },
  slam:  { wind: 0.95, rec: 0.6,  range: 96, arc: Math.PI, dmg: 26, knock: 520 },
};

// How a blow is drawn: a new kind can borrow the pose of an old one.
export const blowLook = k => (k && ATK[k] && ATK[k].look) || k;

// onHit: agents.js (what a landed blow means). landed, parry: the fight mind (mind/fight.js), which keeps the books
// and may turn a light blow aside with a parry.
export const hooks = { onHit: null, landed: null, parry: null };

// The moment a blow can be read and beaten: the last ~0.38 s of an enemy's wind-up at you.
// Dodge in it and time slows; strike first in it and it is a counter.
export const TELL = 0.38;
// Fairness (Batch H): after a blow lands on her she cannot be hit again for HURT.guard seconds, so two Watchers (or a
// fist and a bolt) never land on the same breath. A Watcher braces from its HURT.brace-th blow in a row: no stagger, and
// it gives only a little ground, so pressing one button cannot pin it. And one wind-up in HURT.firmEvery is firm: a blow
// does not break it off, only the counter off a late dodge does (its arc on the ground is drawn heavier, src/render3d.js),
// so the answer is a dodge, not a jab. Brace and firm are for light blows from her: a kick, a palm or a flying kick
// still staggers. (guard 0.25, not 0.35: as few piled hits in the fairness sims, and learning Watchers keep their edge,
// tools/fight_eval.mjs.)
export const HURT = { guard: 0.25, brace: 3, firmEvery: 3 };
export const telling = (e, p) => !!e && e.atk.phase === 'windup' && e.target === p && e.atk.t < TELL && e.kind !== 'player';

// A fallen Shade remains live for the story, waves and pursuit.
// `present`: Iris left standing on the street while Argus helps with a set piece (src/story.js switchControl). She is
// away from the player's hands, not from the street: still there to be hunted and hit.
export const live = e => !!e && e.alive && !e.dying && !(e.spawnT > 0) && (!e.away || !!e.present);
export const targetable = e => live(e) && !(e.ko > 0) && !knockedDown(e);

export function newFighter(kind, x, y, o = {}) {
  return {
    kind, x, y, r: 10, hp: 60, maxHp: 60, facing: rand(6.28), speed: 60,
    kx: 0, ky: 0, stun: 0, iframes: 0, hitFlash: 0, cool: 0,
    atk: { phase: 'idle', t: 0, total: 1, kind: null },
    alive: true, dying: 0, animT: rand(6), moving: false, target: null, act: { type: 'idle', t: 1 },
    ...o,
  };
}

// hold: seconds the follow-through is held at full reach after the blow (the pause that lets a flurry's last hit echo).
export function startAttack(f, kind, angle, hold = 0) {
  if (f.atk.phase !== 'idle' || f.stun > 0 || knockedDown(f)) return false;
  const A = ATK[kind];
  const sp = f.atkSpeed || 1;        // below 1 = faster: Iris strikes in a flurry while time is slowed
  f.atk = { phase: 'windup', t: A.wind * sp, total: A.wind * sp, kind, hold };
  if (angle !== undefined) f.facing = angle;
  return true;
}

// Staggered: whatever they were swinging or aiming is broken off, wind-up and follow-through alike,
// so nobody is left frozen with an arm out while they reel.
export function interrupt(e) {
  if (e.atk && e.atk.phase !== 'idle') { e.atk.phase = 'idle'; e.atk.t = 0; }
  if (e.kind === 'player') e.kickAt = null;
  else if (e.aimT > 0) e.aimT = 0;
}

export function updateAttack(f, dt) {
  const a = f.atk;
  if (knockedDown(f)) { interrupt(f); return; }
  if (a.phase === 'idle') return;
  a.t -= dt;
  if (a.t > 0) return;
  if (a.phase === 'windup') {
    resolve(f, a.kind);
    a.phase = 'recover'; a.t = ATK[a.kind].rec * (f.atkSpeed || 1) + (a.hold || 0); a.total = a.t;
  } else a.phase = 'idle';
}

function resolve(f, kind) {
  const A = ATK[kind];
  let any = false;
  if (f.kickAt) {
    // The bin is still there and still at her feet: it goes. Otherwise this is an ordinary blow.
    const k = f.kickAt; f.kickAt = null;
    if (kind === 'round' && !(k.t.hurt > 0) && Math.hypot(k.t.x - f.x, k.t.y - f.y) < 56) { kickBin(k.t, k.aim); G.hitstop = Math.max(G.hitstop || 0, 0.06); G.shake = Math.max(G.shake, 4); return; }
  }
  for (const t of G.ents) {
    if (t === f || !targetable(t) || t.ghost) continue;              // nobody hits someone already down
    if (f.kind !== 'player' && t !== f.target) continue;     // only the player's blows can catch bystanders
    // Once Iris knows who she is fighting, people in the way of a swing at someone else are passed by.
    // A blow meant for one of them still lands, but she pulls it: it rocks them and does no harm.
    const sleeper = f.kind === 'player' && G.stage >= 4 && t.kind === 'resident' && !t.bot && !(t.act.type === 'fight' && t.act.other === f);
    if (sleeper && f.aimT !== t && !t.turning) continue;     // (one Control is reaching for: the blow is meant for them)
    if (!!f.roof !== !!t.roof) continue;                     // roofs and street are out of each other's reach
    // Nor is Iris high on a wall, over a coping or well up in a fall: her roof flag is still down then, and the Watchers
    // waiting at the foot of the building used to land their blows on her mid-climb (the play-test's 100 to 70 on a climb).
    if (t.kind === 'player' && !f.roof && raised(t)) continue;
    const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) - t.r;
    if (d > A.range * Math.sqrt(mod(f, 'size'))) continue;
    if (A.arc < 3 && Math.abs(angDiff(Math.atan2(dy, dx), f.facing)) > A.arc) continue;
    if (!f.roof && !lineClear(f, t)) continue;               // nor is anyone round the corner of a building
    if (t.iframes > 0) continue;
    any = true;
    if (t.turning && f.kind === 'player' && hooks.unturn) hooks.unturn(t);       // the blow breaks Control's reach (src/agents.js reinforce)
    if (sleeper) pulled(f, t, A, kind, dx, dy); else land(f, t, A, kind, dx, dy);
  }
  // A passer-by Control is reaching for (not one of G.ents): Iris's blow breaks the reach, and rocks them.
  if (f.kind === 'player' && hooks.unturn) for (const t of G.extras) {
    if (!t.turning || !t.alive || !!f.roof !== !!t.roof) continue;
    const dx = t.x - f.x, dy = t.y - f.y, d = Math.hypot(dx, dy) - (t.r || 9);
    if (d > A.range * Math.sqrt(mod(f, 'size')) || (A.arc < 3 && Math.abs(angDiff(Math.atan2(dy, dx), f.facing)) > A.arc) || !lineClear(f, t)) continue;
    any = true; hooks.unturn(t);
    const k = Math.hypot(dx, dy) || 1; t.kx = dx / k * 110; t.ky = dy / k * 110;
    t.reaction = { fall: false, pulled: true, yaw: Math.atan2(dx, dy), age: 0, total: .5 }; t.stun = .5;
  }
  // A heavy blow with no one there still lands on whatever is.
  if (!any && f.kind === 'player' && !f.roof && A.dmg >= 14) {
    const ux = Math.cos(f.facing), uy = Math.sin(f.facing), t = thingAt(f.x + ux * 24, f.y + uy * 24, 8);
    if (t) { strikeThing(t, f.x + ux * 24, f.y + uy * 24, ux, uy, 0.7); G.shake = Math.max(G.shake, 4); G.hitstop = Math.max(G.hitstop || 0, 0.05); return; }
  }
  if (f.kind === 'player' || any) sfx(any ? (A.dmg >= 14 ? 'heavy' : 'hit') : 'whoosh');
}

function pulled(f, t, A, kind, dx, dy) {
  const d = Math.hypot(dx, dy) || 1, a0 = Math.atan2(dy, dx);
  // A non-damaging stumble. Cap repeated shoves and remove credit so
  // even a car or wall cannot convert a pulled blow into slam damage.
  const force = Math.min(165, 100 + .14*A.knock);
  t.lastHitKind = kind; t.kx = dx / d * force; t.ky = dy / d * force;
  t.hitFlash = 0.12; t.lastHitBy = null; interrupt(t);
  react(t,dx,dy,false,true);
  for (let i = 0; i < 5; i++) { const a = a0 + rand(-0.9, 0.9), s = rand(80, 220); G.fx.push({ type: 'spark', x: t.x, y: t.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: rand(0.15, 0.3), color: '#ffd36b', owner: t }); }
  G.hitstop = Math.max(G.hitstop || 0, 0.04); G.shake = Math.max(G.shake, 3);
  if (!G.pulledOnce) { G.pulledOnce = true; feed('They are asleep, not your enemy. You pull the blow: it rocks them, nothing more.', 'think'); }
}

function land(f, t, A, kind, dx, dy) {
  // The first blow after a late dodge is a counter and lands twice as hard.
  // So is a blow that beats an enemy's own: struck inside its tell, before it lands.
  let counter = f.kind === 'player' && (f.counterT > 0 || telling(t, f));
  const slipped = f.kind === 'player' && f.counterT > 0;           // the counter off a late dodge (not a jab that happened to land in a tell)
  // The Batch H rules (brace at HURT.brace, firm wind-ups, a guard a jab in the glint does not break) are for the street's
  // Watchers and light blows only. A lesson's or a Trial's Watcher keeps the old rules (Ruth's "answer" lesson teaches the
  // strike in the glint), and so does one with its hands on someone: any blow that lands on it frees them, as ever.
  const old = !!(t.lesson || t.trial || t.grabbing), light = A.dmg < 14;
  if (hooks.parry && hooks.parry(f, t, A)) return;
  // A Shade with its guard up takes a light blow on the arms: a little harm, no stagger. A kick, or the counter off a late
  // dodge, goes through; a jab that merely lands inside its glint does not, and is no counter (Batch H, mashing).
  const shelled = t.shell > 0 && light && !(old ? counter : slipped);
  if (shelled) counter = false;
  if (counter) { f.counterT = 0; G.floaters.push({ x: t.x, y: t.y, up: 30, owner: t, text: 'COUNTER', t: 0, life: 0.9, tone: 'fight' }); }
  const dmg = (shelled ? 0.35 : 1) * A.dmg * (f.dmgMul || 1) * (counter ? 2 : 1) * mod(f, 'fist') / mod(t, 'skin'), d = Math.hypot(dx, dy) || 1, armored = t.kind === 'registrar';
  // A Bulwark only gives ground to a heavy blow.
  const bulwark = t.kind === 'usher' && t.variant === 'bulwark';
  const solid = (bulwark && A.dmg < 14) || shelled;
  const protectedRise = t.balanceT > 0;
  // A Watcher already braced (HURT.brace blows in a row) or deep in a firm wind-up stands its ground against a light blow.
  const street = t.kind === 'usher' && !old && light;
  // (A heavy blow, or a lesson's Watcher, or one holding someone: it braces on the fourth blow in a row, as before Batch H.)
  const braceAt = old || !light ? 4 : HURT.brace;
  const braced = street && (t.poise || 0) + 1 >= HURT.brace;
  const firm = street && t.atk && t.atk.phase === 'windup' && !!t.atk.firm && !slipped;
  const push = (armored || protectedRise ? 0.2 : solid || braced || firm ? 0.35 : 1) * mod(f, 'weight') / mod(t, 'weight');
  t.hp -= dmg; t.lastHitBy = f; t.lastHitKind = kind;
  // Hit, she has a breath before the next blow can land (HURT.guard): no pile of blows on the same instant.
  if (t.kind === 'player' && f.kind !== 'player' && t.hp > 0) t.iframes = Math.max(t.iframes || 0, HURT.guard);
  if (f.kind === 'player') emit('landed', kind, counter, !!f.focusOn, t);      // lesson events (src/lessons.js)
  t.kx += dx / d * A.knock * push;
  t.ky += dy / d * A.knock * push;
  // The blow that frees someone a Watcher holds body to body: the grip breaks there and then, and driven into them
  // the Watcher bundles them along a step, so it goes back as far as from any blow. (Pressed against the one it held,
  // who does not give while the grip lasts, it moved 6.5 px for a blow that sends one 13 to 19.)
  // The step is at most one (13 px: a palm had thrown them 86 px, into the road), never off the pavement onto it, and
  // nobody's blow (the Watcher's grip had left its name on them: a car beside them counted as a slam, 16 hp, and the
  // Watcher took hold again). While it flies from the blow, they and it go past each other (holds, below).
  const h = t.grabbing;
  if (h && h.grab && h.grab.u === t && push > 0.5) {
    h.grab = null; t.grabbing = null; h.lastHitBy = null; h.freedBy = t; h.freedT = (G.wt || 0) + 1;
    const hx = h.x - t.x, hy = h.y - t.y, hl = Math.hypot(hx, hy) || 1, into = (dx * hx + dy * hy) / d / hl, ux = dx / d, uy = dy / d;
    if (into > 0) {
      let c = Math.min(CARRY, A.knock * push * into / 9);                 // (a knock k carries about k/9 px, physics)
      if (!roadAt(h.x, h.y)) { const g = (h.r || 10) * 0.8; while (c > 0 && roadAt(h.x + ux * (c + g), h.y + uy * (c + g))) c -= 1; }
      if (c > 0) { h.kx = (h.kx || 0) + ux * c * 9; h.ky = (h.ky || 0) + uy * c * 9; }
      h.stun = Math.max(h.stun || 0, 0.3);
    }
  }
  G.floaters.push({ x: t.x, y: t.y, up: 16, owner: t, text: String(Math.max(1, Math.round(dmg))), t: 0, life: 0.7, tone: 'dmg' });
  // Enemies shrug off the third blow in a row (HURT.brace), so mashing one button cannot pin them; a firm wind-up
  // shrugs off any blow but a counter.
  if (t.kind === 'usher') {
    t.poise = (t.poise || 0) + 1; t.poiseT = 1.4;
    const firstFirm = firm && !t.atk.braced && t.poise < HURT.brace;
    if (firm) t.atk.braced = true;
    if (t.poise === braceAt || firstFirm) G.floaters.push({ x: t.x, y: t.y, up: 42, owner: t, text: 'BRACED', t: 0, life: 0.9, tone: 'fight' });
  }
  const braceOn = t.kind === 'usher' && t.poise >= braceAt;
  if (!armored && !solid && !protectedRise && !braceOn && !firm) {
    t.stun = Math.max(t.stun, 0.24);
    interrupt(t);
    if (f.kind === 'player' && t.hp > 0) {
      const heavy = A.dmg >= 14 || counter || f.atk.hold > 0;
      react(t,dx,dy,heavy && !bulwark);
    }
  }
  // Lethal hits keep their existing death/KO path, even on a braced target.
  if (t.hp <= 0) t.reaction = null;
  t.hitFlash = 0.12;
  const col = t.kind === 'usher' ? '#ffffff' : '#ffd36b';
  for (let i = 0; i < (A.dmg >= 14 ? 9 : 5); i++) {
    const a = Math.atan2(dy, dx) + rand(-0.9, 0.9), s = rand(80, 260);
    G.fx.push({ type: 'spark', x: t.x, y: t.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: rand(0.15, 0.35), color: col, owner: t });
  }
  if (A.dmg >= 14) G.fx.push({ type: 'ring', x: t.x, y: t.y, r: 8, t: 0, life: 0.25, color: col, owner: t });
  if (f.kind === 'player' || t.kind === 'player') {
    // The blow that drops a Shade holds the frame long enough to see it land; a heavy one, a beat; a jab, a flicker.
    const finish = f.kind === 'player' && t.hp <= 0 && (t.kind === 'usher' || t.kind === 'registrar');
    const stop = finish ? 0.26 : counter ? 0.16 : A.dmg >= 14 ? 0.1 : 0.04;
    G.hitstop = Math.max(G.hitstop || 0, stop);
    // The last blow of a flurry (or a finishing one) lands in a breath of slow motion, then time snaps back.
    if (f.kind === 'player' && (finish || f.atk.hold > 0)) G.dip = Math.max(G.dip || 0, finish ? 0.5 : 0.32);
    if (stop >= 0.1) { G.impact = { t: stop, total: stop, x: t.x, y: t.y, big: finish }; sfx(finish ? 'impactBig' : 'impact'); }
    G.shake = Math.max(G.shake, finish ? 11 : A.dmg >= 14 ? 7 : 3);
    // The view is knocked along the line of the blow: hard for a finisher, a nudge for a jab, a jolt when Iris is the one hit.
    const kAmp = t.kind === 'player' ? 0.14 : finish ? 0.32 : A.dmg >= 14 ? 0.17 : 0.06;
    G.kick = { x: dx / d, y: dy / d, amp: kAmp, at: performance.now() };
  }
  if (hooks.landed) hooks.landed(f, t, dmg);
  if (hooks.onHit) hooks.onHit(f, t, A, kind, dmg);
}

// Put into a car, a bench, a shelter: worse than a wall, and the thing shows it.
function slam(e, sp, dt) {
  const ux = e.kx / sp, uy = e.ky / sp, step = sp * dt;
  let t = null;
  for (let d = Math.min(8, step); !t; d += 8) { t = thingAt(e.x + ux * Math.min(d, step), e.y + uy * Math.min(d, step), e.r * 0.8 + 3); if (d >= step) break; }
  if (!t || (t.x - e.x) * ux + (t.y - e.y) * uy <= 0) return false;
  const car = !!t.len, dmg = car ? 16 : 11, mine = e.lastHitBy.kind === 'player';
  strikeThing(t, e.x + ux * e.r, e.y + uy * e.r, ux, uy, Math.min(1, 0.6 + sp / 1400));
  e.kx = -ux * 60; e.ky = -uy * 60; e.hp -= dmg; e.stun = Math.max(e.stun, car ? 0.9 : 0.7); e.hitFlash = 0.15;
  interrupt(e);
  G.fx.push({ type: 'ring', x: e.x, y: e.y, r: 6, t: 0, life: 0.3, color: '#ffffff', owner: e });
  G.floaters.push({ x: e.x, y: e.y, up: 24, owner: e, text: 'SLAM', t: 0, life: 0.8, tone: 'fight' }, { x: e.x, y: e.y, up: 10, owner: e, text: String(dmg), t: 0, life: 0.7, tone: 'dmg' });
  G.shake = Math.max(G.shake, car ? 9 : 6); sfx('heavy', e);
  if (mine) {                                                // a breath of slow time, to watch the glass come out
    G.hitstop = Math.max(G.hitstop || 0, car ? 0.12 : 0.07); G.dip = Math.max(G.dip || 0, car ? 0.55 : 0.3);
    G.impact = { t: 0.1, total: 0.1, x: e.x, y: e.y }; e.lastHitBy.focus = Math.min(100, (e.lastHitBy.focus || 0) + 8);
  }
  if (hooks.onHit) hooks.onHit(e.lastHitBy, e, null, null, dmg);
  return true;
}

// Held in a Watcher's grip (src/persuade.js grip): pinned where they stand. A second Watcher's blow, a shove, nothing
// moves them out of its hands while the grip holds. The one holding them is not: Iris's blow that frees them still
// knocks it back (the grip breaks when they part, src/persuade.js).
export const pinned = e => !!(e.grab && e.grab.u && e.grab.u.grabbing === e);
// Who does not give, bodies pressed together (src/main.js separate): one held in a grip; and Iris standing still, to
// the people of the street walking past, when their push is towards the road (they go round her: jostled a pixel a
// time, she was edged off a zebra's end into a car's lane, and it waited on her for minutes). Along a pavement one
// tile wide, there is no way round her, and they squeeze by as ever. A Watcher's shove still moves her.
const roadAt = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
const toRoad = (e, o) => { const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 1, r = (e.r || 10) + 12; return !roadAt(e.x, e.y) && roadAt(e.x + dx / d * r, e.y + dy / d * r); };
// And a Watcher flying from the blow that freed someone, and the one it freed: neither stops the other. It goes past
// them as far as from any blow, and they keep to their one step, not ploughed along after it. (The one freed stepped
// after Iris straight into it and stopped it dead, 6.5 px from where it was struck; carried only their step, they
// stopped it short, 35 px for a round kick that sends it 51.)
// (Only those two, and only from that blow: to any other bystander a flying Watcher ploughed them twice as far, into
// the road.)
const flying = e => Math.abs(e.kx || 0) + Math.abs(e.ky || 0) > 30;
const CARRY = 13;
const parted = (e, o) => e.freedBy === o && e.freedT > (G.wt || 0) && Math.abs(o.kx || 0) + Math.abs(o.ky || 0) > 4;     // (to the last of its slide)
// And two Shades after the same one, pressed together: the one nearer them goes on, the other gives way. (Two in a gap
// one body wide, between a lamp post and a building's corner, each pushed the other back half the way, and both stood
// five seconds getting nowhere.)
const ahead = (e, o) => e.kind === 'usher' && o.kind === 'usher' && !!e.target && e.target === o.target && Math.hypot(e.x - e.target.x, e.y - e.target.y) + 2 < Math.hypot(o.x - o.target.x, o.y - o.target.y);
// (Iris standing still holds against them along the pavement too once they have edged her 5 px from where she stopped:
// walking past her at a closed narrow kerb they shoved her 48 px along it, and a hair over its edge.)
export const holds = (e, o) => pinned(e) || parted(e, o) || parted(o, e) || ahead(e, o) || (e.kind === 'player' && o.kind === 'resident' && Math.hypot(e.vx || 0, e.vy || 0) < 5 && !(e.kx || e.ky) && (toRoad(e, o) || shoved(e)));
// How far the people walking past have edged her from where she came to a stop (src/player.js restAt): a jostle of a
// few pixels is a crowded pavement; past that she holds.
const shoved = e => !!e.restAt && Math.hypot(e.x - e.restAt.x, e.y - e.restAt.y) > 5;
// Two bodies pressed together, kept apart (src/main.js separate; a and b overlap): one squeezing by the other standing
// still slides round them, and the one standing is not pushed (src/world.js slideRound); one that holds (above) does
// not give, and the other takes the whole of the push; else each gives half.
export function apart(a, b, dt = 1 / 60) {
  if (squeezing(a, b)) return slideRound(a, b, dt);
  if (squeezing(b, a)) return slideRound(b, a, dt);
  const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || 0.01;
  if (d >= min) return;
  const pa = holds(a, b), pb = holds(b, a);
  if (pa && pb) return;
  const push = (min - d) / (pa || pb ? 1 : 2), ux = dx / d, uy = dy / d;
  if (!pa) moveEntity(a, -ux * push, -uy * push);
  if (!pb) moveEntity(b, ux * push, uy * push);
}
export function physics(e, dt) {
  advanceReaction(e,dt);
  if (pinned(e)) e.kx = e.ky = 0;
  if (e.stun > 0) e.stun -= dt;
  if (e.iframes > 0) e.iframes -= dt;
  if (e.hitFlash > 0) e.hitFlash -= dt;
  if (e.poiseT > 0) { e.poiseT -= dt; if (e.poiseT <= 0) e.poise = 0; }
  if (Math.abs(e.kx) + Math.abs(e.ky) > 4) {
    const bx = e.x, by = e.y, sp = Math.hypot(e.kx, e.ky);
    if (sp > 165 && e.kind !== 'player' && e.lastHitBy && e.alive && !e.dying && !e.roof && !e.vault && slam(e, sp, dt)) return;
    moveEntity(e, e.kx * dt, e.ky * dt);
    // Knocked hard into a wall: it hurts, and leaves them reeling.
    if (sp > 300 && dt > 0 && e.kind !== 'player' && e.lastHitBy && e.alive && !e.dying && Math.hypot(e.x - bx, e.y - by) < sp * dt * 0.4) {
      e.kx = e.ky = 0; e.hp -= 10; e.stun = Math.max(e.stun, 0.55); e.hitFlash = 0.15; interrupt(e);
      G.fx.push({ type: 'ring', x: e.x, y: e.y, r: 6, t: 0, life: 0.3, color: '#ffffff', owner: e });
      G.floaters.push({ x: e.x, y: e.y, up: 24, owner: e, text: 'WALL', t: 0, life: 0.7, tone: 'fight' });
      G.floaters.push({ x: e.x, y: e.y, up: 10, owner: e, text: '10', t: 0, life: 0.7, tone: 'dmg' });
      G.shake = Math.max(G.shake, 6); sfx('heavy');
      emit('wallHit', e, e.lastHitBy, e.lastHitKind);            // (src/trials.js: "Into the wall")
      if (hooks.onHit) hooks.onHit(e.lastHitBy, e, null, null, 10);
    }
    const k = Math.exp(-9 * dt);
    e.kx *= k; e.ky *= k;
  }
  if (e.moving) e.animT += dt * 10;
}

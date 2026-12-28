// The fight mind: how Shades (and the Warden) fight Iris, decided every frame in game code.
// A model is far too slow to throw a punch (about two seconds an answer); this is the fast brain. It reads her
// through the opponent model (wren.js), scores a repertoire of tactics by how well each answers what she is
// likely to do next, weighted by the playbook the slow loop keeps refining (playbook.js, learn.js), and the Shades
// around her share the work: one swings while another circles to her blind side, two time a pincer, the rest wait.
// Every tactic shows itself before it bites (a slow load-up, a drift to one side, a Shade hovering at the edge of
// her kick, arms crossing), and the word for it floats up the moment it is revealed, so she can learn to read it.
// What it never punishes is real skill: a dodge on the glint itself always earns the slow time it always did.
import { G } from '../state.js';
import { getSetting } from '../settings.js';
import { ATK, startAttack, TELL, telling, targetable, hooks, live, HURT } from '../combat.js';
import { moveEntity, openAt, girth } from '../world.js';
import { carOver } from '../traffic.js';
import { compute } from '../state.js';
import { mod } from '../deep.js';
import { dist, clamp, rand, angDiff } from '../util.js';
import { defaults, ease, TACTICS } from './playbook.js';
import { ACTIONS, AI, makeModel, observe, predict, pOf, DODGES, ctxKey, distBand, forgetShort, shifted, fadeLong } from './wren.js';

export const FIGHT = {
  legacy: false,            // the eval's baseline: Shades fight her the way they did before the fight mind
  learn: true,              // the fast loop (and, through learn.js, the slow one). Off: a fixed playbook, no reading
  cues: true,               // words over a Shade's head when a tactic shows itself
  play: defaults(),         // the live playbook, easing toward `want`
  want: defaults(),         // the playbook the coach last settled on
  model: makeModel(),       // what the Shades know about her
  log: null,                // the fight going on now, for the coach afterwards
  fights: 0,
  shiftLeft: 0,             // lessons still to come that may move further, after she changed her style
  parryHold: 0.7,           // seconds a parry stance is held (the follow-up of an answer: a little less, see answerHold)
  recent: [],               // the squad's last few choices of tactic, [time, tactic]: what was just done is not done again at once
  onEnd: null,              // learn.js: a fight ended, here is its summary
  wren: null,
};
const REACH = () => ATK.usher.range + 4;       // centre distance a Shade swings from (as the old exchange did)
const say = (u, text, life = 0.9) => { if (FIGHT.cues) G.floaters.push({ x: u.x, y: u.y, up: 34, owner: u, text, t: 0, life, tone: 'fight' }); };      // one callout at a time (src/ui/callouts.js)
const pace = u => compute() * mod(u, 'pace');

/* ---------- watching Iris: every action she takes, counted in its situation ---------- */

function freshWren() { return { last: 'wait', seq: 0, actT: -9, busyT: -9, quietT: 0, dodge: null, atk: null, focus: false, shot: 0, combo: 0, hp: 100, stamp: -1, cache: new Map() }; }
FIGHT.wren = freshWren();

// The Shade her next move is about: one loading a blow at her first, else the nearest one after her.
function threatOf(p) {
  let best = null, bd = 1e9, wind = null;
  for (const u of engaged(p)) {
    const d = dist(u, p);
    if (u.atk.phase === 'windup' && (!wind || d < dist(wind, p))) wind = u;
    if (d < bd) { bd = d; best = u; }
  }
  if (G.registrar && targetable(G.registrar) && !G.registrar.leaving) {
    const r = G.registrar, d = dist(r, p);
    if (r.atk.phase === 'windup' && (!wind || d < dist(wind, p))) wind = r;
    if (d < bd) { bd = d; best = r; }
  }
  return wind || best;
}
// Everyone fighting her now. Kept for the rest of a frame once tickFight has started one; worked out afresh otherwise.
let SQ = { frame: -1, list: [] }, frame = 0;
export function engaged(p = G.player) {
  if (frame > 0 && SQ.frame === frame && SQ.p === p) return SQ.list;
  SQ = { frame, p, list: G.ushers.filter(u => u.target === p && targetable(u) && !u.leaving && !u.away && dist(u, p) < 340) };
  return SQ.list;
}
function situation(p, u) {
  const d = u ? dist(u, p) : 999;
  const t = !u || u.atk.phase !== 'windup' ? 'n' : telling(u, p) ? 't' : 'w';
  return ctxKey(distBand(d), t, FIGHT.wren.last, p.hp < 35 ? 'l' : 'h');
}
// Which way a dodge went, seen from her: towards her left or right as she faces the Shade, back, or in.
export function dodgeSide(p, u, dx, dy) {
  if (!u) return 'dodgeB';
  const d = Math.hypot(u.x - p.x, u.y - p.y) || 1, hx = (u.x - p.x) / d, hy = (u.y - p.y) / d;
  const along = dx * hx + dy * hy, side = hx * dy - hy * dx;          // y runs down the map: positive is to her right
  if (Math.abs(side) > Math.abs(along) * 0.8) return side > 0 ? 'dodgeR' : 'dodgeL';
  return along > 0 ? 'dodgeIn' : 'dodgeB';
}
const KIND = { jab: 'strike', cross: 'strike', uppercut: 'strike', hook: 'strike', round: 'strike', flykick: 'strike', wallkick: 'strike', sweep: 'kick', palm: 'palm' };

function noted(p, u, action) {
  const w = FIGHT.wren, key = situation(p, u);
  if (FIGHT.learn) observe(FIGHT.model, key, action);
  w.last = action; w.seq++; w.actT = G.wt; w.quietT = 0; w.cache.clear();
  if (action !== 'wait') w.busyT = G.wt;
  const L = FIGHT.log;
  // A new style: her old habits fade at once, and the next few lessons may move further.
  if (L && FIGHT.learn && !L.shift && shifted(FIGHT.model)) { fadeLong(FIGHT.model); L.shift = true; FIGHT.shiftLeft = 3; }
  if (L) {
    if (p.hp < 35) L.h.lowMoves++;
    L.wren[action] = (L.wren[action] || 0) + 1;
    const [d, t] = key.split('|'), dodge = DODGES.includes(action);
    if (dodge && t === 'w') L.h.early++;
    if (dodge && t === 't') L.h.late++;
    if (dodge) L.h[action]++;
    if (action === 'strike' && t === 't') L.h.counter++;
    if (action === 'kick' && d !== 'f') L.h.kickMid++;
    if (action === 'focus' && p.hp < 35) L.h.focusLow++;
    if (action === 'strike' || action === 'kick' || action === 'palm') L.thrown++;
  }
}

// Once a frame, after Iris has moved: what did she just do?
export function watchWren(p, dt) {
  const w = FIGHT.wren;
  if (!p || p.ko > 0) { w.dodge = p ? p.dodge : null; return; }
  const near = engaged(p).length > 0 || (G.registrar && targetable(G.registrar));
  const u = near ? threatOf(p) : null;
  if (p.dodge && p.dodge !== w.dodge && !p.dodge.leap && u) noted(p, u, dodgeSide(p, u, p.dodge.dx, p.dodge.dy));
  if (p.atk.phase === 'windup' && p.atk !== w.atk && KIND[p.atk.kind] && u) noted(p, u, KIND[p.atk.kind]);
  if (p.focusOn && !w.focus && u) noted(p, u, 'focus');
  if (p.shotCd > 0.3 && w.shot <= 0 && u) noted(p, u, 'shoot');
  w.dodge = p.dodge; w.atk = p.atk; w.focus = p.focusOn; w.shot = p.shotCd || 0;
  // Standing her ground with a Shade in reach, doing nothing, is a move too.
  if (u && dist(u, p) < 110 && p.atk.phase === 'idle' && !p.dodge) {
    w.quietT += dt;
    if (w.quietT > 0.9) noted(p, u, 'wait');
  } else w.quietT = 0;
}

// What she is likely to do next, if a Shade at distance d starts a blow now: before it (n), as it loads (w), on the glint (t).
export function readHer(d) {
  const w = FIGHT.wren, p = G.player, band = distBand(d), hp = p && p.hp < 35 ? 'l' : 'h';
  const key = band + hp + w.last;
  let r = w.cache.get(key);
  if (r) return r;
  const m = FIGHT.learn ? FIGHT.model : null;
  const pn = predict(m, ctxKey(band, 'n', w.last, hp)), pw = predict(m, ctxKey(band, 'w', w.last, hp)), pt = predict(m, ctxKey(band, 't', w.last, hp));
  const lowHp = predict(m, ctxKey(band, 'n', w.last, 'l'));
  const dodgeW = pOf(pw, ...DODGES), dodgeT = pOf(pt, ...DODGES);
  const sides = { dodgeL: pw[AI.dodgeL] + pt[AI.dodgeL], dodgeR: pw[AI.dodgeR] + pt[AI.dodgeR], dodgeB: pw[AI.dodgeB] + pt[AI.dodgeB] };
  const tot = sides.dodgeL + sides.dodgeR + sides.dodgeB || 1;
  let side = 'dodgeB', sure = 0;
  for (const k in sides) if (sides[k] / tot > sure) { sure = sides[k] / tot; side = k; }
  r = { dodgeW, dodgeT, dodge: Math.max(dodgeW, dodgeT), side, sure, strikeW: pOf(pw, 'strike'), strikeT: pOf(pt, 'strike'),
    next: { strike: pOf(pn, 'strike', 'palm'), kick: pOf(pn, 'kick'), dodge: pOf(pn, ...DODGES), wait: pOf(pn, 'wait') },
    kick: Math.max(pOf(pn, 'kick'), pOf(pw, 'kick')), wait: pOf(pn, 'wait'), focusLow: pOf(lowHp, 'focus') };
  w.cache.set(key, r);
  return r;
}

/* ---------- the fight as a whole: when it starts and ends, and what happened in it ---------- */

function newLog() {
  return { t0: G.wt, secs: 0, guards: new Set(), beaten: 0, wrenDown: false, dmgTaken: 0, dmgDealt: 0, thrown: 0, landed: 0,
    firstHit: -1, quietT: 0, wren: {}, parryHeld: 0, follow: 0, tac: Object.fromEntries(TACTICS.map(t => [t, { uses: 0, hits: 0, punished: 0 }])),
    h: { early: 0, late: 0, dodgeL: 0, dodgeR: 0, dodgeB: 0, dodgeIn: 0, counter: 0, kickMid: 0, focusLow: 0, lowMoves: 0 }, shift: false };
}
// Fast-loop memory of this fight only: how each tactic has gone so far. A tactic she keeps beating is put away.
export function going(tac) {
  const L = FIGHT.log;
  if (!FIGHT.learn || !L) return 1;
  const s = L.tac[tac];
  return clamp(Math.sqrt((s.hits + 1) / (s.punished + 1)), 0.45, 1.7);
}

export function summary(L = FIGHT.log) {
  const r = x => Math.round(x);
  const per = n => (L.thrown + DODGES.reduce((s, a) => s + (L.wren[a] || 0), 0) + 1);
  const dodges = DODGES.reduce((s, a) => s + (L.wren[a] || 0), 0);
  return {
    fight: FIGHT.fights, secs: Math.min(600, +L.secs.toFixed(1)), guards: Math.min(20, L.guards.size), beaten: Math.min(20, L.beaten),
    parryHeld: Math.min(600, +(L.parryHeld || 0).toFixed(1)), parryFollow: Math.min(200, L.follow || 0),
    wrenDown: L.wrenDown, shift: !!L.shift || FIGHT.shiftLeft > 0, dmgTaken: Math.min(1000, r(L.dmgTaken)), dmgDealt: Math.min(5000, r(L.dmgDealt)),
    thrown: Math.min(500, L.thrown), landed: Math.min(500, L.landed),
    firstHit: L.firstHit < 0 ? -1 : Math.min(600, +L.firstHit.toFixed(1)),
    tactics: Object.fromEntries(TACTICS.map(t => [t, { uses: Math.min(200, L.tac[t].uses), hits: Math.min(200, L.tac[t].hits), punished: Math.min(200, L.tac[t].punished) }])),
    wren: Object.fromEntries(ACTIONS.map(a => [a, Math.min(500, L.wren[a] || 0)])),
    habits: {
      early: +(L.h.early / (dodges || 1)).toFixed(2), late: +(L.h.late / (dodges || 1)).toFixed(2),
      left: +(L.h.dodgeL / (dodges || 1)).toFixed(2), right: +(L.h.dodgeR / (dodges || 1)).toFixed(2), back: +(L.h.dodgeB / (dodges || 1)).toFixed(2),
      counter: +Math.min(1, L.h.counter / per()).toFixed(2), kickMid: +Math.min(1, L.h.kickMid / (L.thrown || 1)).toFixed(2),
      focusLow: +Math.min(1, L.h.focusLow / (L.h.lowMoves || 1)).toFixed(2),     // of her moves while hurt, the share that were Focus
    },
  };
}

function endFight() {
  const L = FIGHT.log;
  FIGHT.log = null;
  // A short fight that was all a new style counts too, at a higher bar.
  if (FIGHT.learn && !L.shift && shifted(FIGHT.model, 6, 0.6)) { fadeLong(FIGHT.model); L.shift = true; FIGHT.shiftLeft = 3; }
  forgetShort(FIGHT.model);
  if (L.secs < 2 || (!L.thrown && !L.dmgTaken)) return null;        // a brush past a Shade is not a fight
  FIGHT.fights++;
  const s = summary(L);
  if (!L.shift && FIGHT.shiftLeft > 0) FIGHT.shiftLeft--;
  if (FIGHT.onEnd) FIGHT.onEnd(s);
  return s;
}

// End the fight now (the eval, between rounds), and hand back its summary.
export function finishFight() { return FIGHT.log ? endFight() : null; }

// Once a frame: watch her, keep the fight's books, let the playbook settle, tick the Shades' guard.
export function tickFight(dt, wdt = dt) {
  const p = G.player;
  if (!p) return;
  frame++;
  watchWren(p, dt);
  ease(FIGHT.play, FIGHT.want, dt);
  for (const u of G.ushers) { if (u.shell > 0) u.shell -= wdt; if (u.parry > 0) u.parry -= wdt; }
  const on = engaged(p).some(u => dist(u, p) < 260) || (G.registrar && targetable(G.registrar) && !G.registrar.leaving && dist(G.registrar, p) < 260);
  if (on && !FIGHT.log && !(p.ko > 0) && G.realm !== 'real') FIGHT.log = newLog();
  const L = FIGHT.log;
  if (!L) return;
  L.secs += dt;
  for (const u of engaged(p)) L.guards.add(u.id);
  if (p.ko > 0 || p.hp <= 0) { L.wrenDown = true; return endFight(); }
  L.quietT = on ? 0 : L.quietT + dt;
  if (L.quietT > 4 || G.realm === 'real') return endFight();
}

const BRACE_KEEPS = new Set(['shell', 'parry']);
// combat.js calls this for every blow that lands.
export function landed(f, t, dmg) {
  const L = FIGHT.log, p = G.player;
  if (t === p && f && f.fm && f.fm.tac) { f.fm.hit = true; if (L) { L.tac[f.fm.tac].hits++; if (f.fm.follow) L.follow++; } }
  const blocked = t.shell > 0 && t.fm && t.fm.tac === 'shell' && dmg < 5;     // taken on the arms: that is the plan working
  if (f === p && t.fm && t.fm.tac && !blocked && (t.fm.committed || t.fm.t > 0.3)) { if (L) L.tac[t.fm.tac].punished++; t.fm.hurt = true; }
  if (f === p && t.fm) { t.fm.struck = G.wt - (t.fm.hitT ?? -9) < 1.2 ? (t.fm.struck || 0) + 1 : 1; t.fm.hitT = G.wt; t.fm.rethink = t.fm.tac !== 'shell'; }
  // Braced (src/combat.js HURT.brace blows in a row): its guard comes up through the rest of her flurry, and the armoured
  // stop-hit follows (the shell). Pressing one button no longer pins a Watcher; a dodge on the stop-hit's glint, or a
  // kick, breaks it. Not a lesson's Watcher, nor one already mid-blow, nor one about to cross its arms: a parry is
  // already its answer to her flurry (and what the learning buys against a habit, tools/fight_eval.mjs).
  if (f === p && t.fm && t.kind === 'usher' && !t.lesson && !t.trial && !t.grabbing && t.hp > 0 && ATK[t.lastHitKind]?.dmg < 14 && (t.poise || 0) >= HURT.brace && !t.fm.committed && !BRACE_KEEPS.has(t.fm.tac) && !(t.parry > 0)) {
    t.fm.next = null; start(t, 'shell'); t.fm.rethink = false; t.fm.hurt = false; t.hold = 0; t.shell = 0.3;
  }
  if (!L) return;
  if (t === p) { L.dmgTaken += dmg; if (L.firstHit < 0) L.firstHit = L.secs; }
  if (f === p) { L.dmgDealt += dmg; if (f.atk !== L.lastAtk) { L.landed++; L.lastAtk = f.atk; } if (t.hp <= 0 && (t.kind === 'usher' || t.kind === 'registrar')) L.beaten++; }
}

export const PARRY_STUN = 0.2, RIPOSTE_HOLD = 0.3;       // she is free 0.5 s before the riposte lands, and before its glint
// A parry: a Shade that crossed its arms on the glint turns a light blow back on her. A heavy blow breaks it.
export function parried(f, t, A) {
  if (!(t.parry > 0) || f !== G.player) return false;
  t.parry = 0;
  if (A.dmg >= 14) { say(t, 'GUARD BROKEN'); return false; }
  f.stun = Math.max(f.stun, PARRY_STUN); f.kx += Math.cos(f.facing + Math.PI) * 160; f.ky += Math.sin(f.facing + Math.PI) * 160;
  f.atk.phase = 'idle'; f.counterT = 0;
  say(t, 'PARRIED', 1);
  G.fx.push({ type: 'ring', x: t.x, y: t.y, r: 8, t: 0, life: 0.3, color: '#ffffff', owner: t });
  G.hitstop = Math.max(G.hitstop || 0, 0.06);
  // The riposte loads slower than she recovers, with its own word and the usual glint: a dodge still beats it.
  if (t.fm) { t.fm.next = { kind: 'usher2', extra: RIPOSTE_HOLD, track: 220, say: 'RIPOSTE' }; t.fm.hit = false; }
  if (FIGHT.log && t.fm && t.fm.tac) FIGHT.log.tac[t.fm.tac].hits++;
  return true;
}

hooks.landed = landed; hooks.parry = parried;

/* ---------- choosing a tactic ---------- */

// How well each tactic answers what she is likely to do, before the playbook's weight and this fight's record.
function fits(u, o, d, R, mates, fm) {
  const w = FIGHT.wren, flurry = o.combo >= 2 && o.comboT > 0, hurt = o.hp < 40;
  return {
    press: 0.45 + 0.9 * R.wait + 0.25 * (1 - R.dodge),
    feint: 0.12 + 0.9 * R.dodgeW + 0.9 * R.strikeW,
    delay: 0.12 + 1.3 * R.dodgeW + 0.5 * R.dodgeT,
    read: 0.05 + 1.6 * R.dodge * Math.max(0, R.sure - 0.4) * 2,
    space: 0.05 + 1.8 * R.kick,
    parry: 0.05 + 1.2 * Math.max(R.next.strike, R.strikeT) + 0.4 * R.strikeW,
    flank: mates > 1 ? 0.35 + 0.25 * Math.abs(angDiff(o.facing, Math.atan2(u.y - o.y, u.x - o.x))) / Math.PI : 0.05,
    pincer: mates > 1 ? 0.15 + 0.9 * R.dodge : 0,
    shell: flurry && o.aimT === u ? 0.5 + 0.35 * Math.min(3, fm.struck || 0) : 0,
    wait: hurt ? 1.4 * R.focusLow : 0,
  };
}
// Smart has to look varied: the squad's choices over the last few seconds weigh against choosing the same again.
const WINDOW = 6;
function used(t) {
  let n = 0;
  for (const [at, x] of FIGHT.recent) if (x === t && G.wt - at < WINDOW) n++;
  return n;
}
export function variety(t, prev) { return (prev === t ? 0.7 : 1) / (1 + 0.6 * used(t)); }
// The hard rule: a tactic that already makes up two in five of the squad's last few choices is not chosen again until others have had a turn.
export function overused(t) {
  let all = 0;
  for (const [at] of FIGHT.recent) if (G.wt - at < WINDOW) all++;
  const n = used(t);
  return n >= 2 && n >= all * 0.4;
}
function choose(u, o, d) {
  const P = FIGHT.play, R = readHer(d), mates = engaged(o).length, fm = u.fm;
  // Her slow-time Focus: nobody walks into it. Out of reach and wait it out; the one she is on guards up.
  if (o.focusOn) { start(u, o.aimT === u && dist(u, o) < 80 ? 'shell' : 'wait'); return; }
  // Ruth's lesson (src/story.js lessonWatcher): one plain, readable blow at a time, whatever the Shades have learned.
  if (u.lesson) { start(u, 'press'); return; }
  // She has not lifted a hand for two seconds: no tricks needed, just hit her.
  if (G.wt - FIGHT.wren.busyT > 2 && FIGHT.wren.last === 'wait') { start(u, 'press'); return; }
  const f = fits(u, o, d, R, mates, fm);
  let best = 'press', bs = -1;
  for (const t in f) {
    if (t === 'pincer' && !partner(u, o)) continue;
    if (t === 'parry' && parrying(o, u)) continue;                       // one pair of crossed arms at a time
    if (overused(t)) continue;
    const s = f[t] * P['w_' + t] * going(t) * variety(t, fm.prev) * rand(0.85, 1.15);
    if (s > bs) { bs = s; best = t; }
  }
  start(u, best);
  if (best === 'pincer') { const m = partner(u, o); start(m, 'pincer'); m.fm.lead = u; u.fm.mate = m; }
}
// Another Shade already in the parry stance (or about to be).
// The Shade holding a parry stance now (or about to), other than u.
function armsUp(o, u) {
  for (const m of engaged(o)) if (m !== u && (m.parry > 0 || (m.fm && m.fm.next && m.fm.next.parry !== undefined))) return m;
  return null;
}
export const answerHold = () => +(0.15 + 0.6 * FIGHT.parryHold).toFixed(3);
function parrying(o, u) {
  for (const m of engaged(o)) if (m !== u && (m.parry > 0 || (m.fm && (m.fm.tac === 'parry' || (m.fm.next && m.fm.next.parry !== undefined))))) return true;
  return false;
}
function start(u, tac) {
  const fm = u.fm || (u.fm = { tac: null, t: 0 });
  FIGHT.recent.push([G.wt, tac]);
  if (FIGHT.recent.length > 24) FIGHT.recent.splice(0, FIGHT.recent.length - 24);
  fm.prev = fm.tac || fm.prev; fm.tac = tac; fm.t = 0; fm.committed = false; fm.hit = false; fm.hurt = false;
  fm.track = 0; fm.spot = null; fm.burst = 0; fm.mate = null; fm.lead = null; fm.counted = false; fm.primed = false; fm.follow = false;
}
function count(u) {
  const fm = u.fm;
  if (fm.counted) return;
  fm.counted = true;
  if (FIGHT.log) FIGHT.log.tac[fm.tac].uses++;
}
function partner(u, o) {
  let best = null, bd = 1e9;
  for (const m of engaged(o)) {
    if (m === u || m.gun || m.variant === 'caller' || m.atk.phase !== 'idle' || (m.fm && m.fm.committed) || m.stun > 0) continue;
    const d = dist(m, o);
    if (d < 160 && d < bd) { bd = d; best = m; }
  }
  return best;
}
function done(u, hold) {
  const P = FIGHT.play, fm = u.fm;
  if (fm.mate && fm.mate.fm && fm.mate.fm.tac === 'pincer' && !fm.mate.fm.committed) done(fm.mate, 0.3);
  fm.prev = fm.tac; fm.tac = null; fm.committed = false; fm.track = 0; fm.next = null;
  u.hold = hold / P.aggression; u.cool = rand(0.15, 0.35) / P.aggression; u.side = Math.random() < 0.5 ? -1 : 1;
  if (u.lesson) { u.hold = Math.max(u.hold, rand(LESSON.hold[0], LESSON.hold[1])); u.cool = Math.max(u.cool, rand(LESSON.cool[0], LESSON.cool[1])); }
}
// The first Watcher, in Ruth's lesson: a breather after each blow, no follow-up burst, and a longer wind-up to read and
// dodge (the play-test: 100 to 13 health in seven seconds, dodging, backed against a wall by bursts and a learned playbook).
// Its blows hurt about half as much (src/story.js lessonWatcher sets dmgMul).
export const LESSON = { hold: [0.7, 1.1], cool: [0.9, 1.3], wind: 0.15, dmg: 0.55, follow: 120, assist: 2 };
// A lesson Watcher's blow: its wind-up made longer (`base` is the blow's own, `extra` what is added already). A lesson's
// help ladder slows it more (src/lessons.js); the timing assist (Settings › Play, or taken at a lesson's third rung)
// doubles the whole wind-up (lessons-design §3.7). Only lesson Watchers: never the Warden, never a real Watcher.
export function lessonWind(u, base, extra = 0) {
  let e = extra + LESSON.wind + (u.lessonSlow || 0);
  if (getSetting('assistTiming') || G.lessons?.assist) e += (base + e) * (LESSON.assist - 1);
  return e;
}

/* ---------- carrying it out ---------- */

// Blows in flight at her: only so many at once (the playbook's aggression), so they take turns instead of queueing.
// Crossed arms, held or decided this frame, stop every new blow: a parry is never a cover for someone else's swing.
// Every threat near her counts (Batch H, the fairness audit): a pincer's blows, and a pistol being aimed at her from
// out of the melee, take turns like any other blow. (A quarter of her hits came within half a second of the one
// before.) Only blows within TURN.near of her, pistols within their range; a pincer's own pair never block each other.
export const TURN = { near: 260, gun: 440 };
const pair = (u, m) => !!(u.fm && m.fm && m.fm.tac === 'pincer' && u.fm.tac === 'pincer' && (u.fm.mate === m || u.fm.lead === m || m.fm.mate === u || m.fm.lead === u));
function token(u, o) {
  let n = 0;
  for (const m of engaged(o)) {
    if (m === u) continue;
    if (m.parry > 0 || (m.fm && m.fm.next && m.fm.next.parry !== undefined)) return false;   // arms crossed: everyone else waits
  }
  for (const m of G.ushers) {
    if (m === u || m.target !== o || !live(m) || m.leaving || !threatening(m) || pair(u, m)) continue;
    if (dist(m, o) < (m.atk.phase === 'windup' ? TURN.near : TURN.gun)) n++;
  }
  if (u.yard && yardWaits(u, o)) return false;
  return n < (FIGHT.play.aggression > 1.25 ? 2 : 1);
}
// A Trial's Watchers in the Quiet Yard take turns by who has waited longest (its cool has run furthest below zero),
// not by who is looked at first each frame: the first two traded the turn and the third, waiting a step outside her
// reach, never got one (review of Batch I).
function yardWaits(u, o) {
  const near = REACH() + o.r + 20;
  for (const m of G.ushers) if (m !== u && m.yard && m.target === o && live(m) && !m.leaving && !m.dying && m.atk.phase === 'idle' &&
    (m.cool ?? 0) < Math.min(0, u.cool ?? 0) - 0.3 && dist(m, o) < near) return true;
  return false;
}
// A Watcher with a blow winding up at her, or a pistol raised at her (a Caller's raised arm is a call, not a shot).
export const threatening = m => m.atk.phase === 'windup' || (m.aimT > 0 && m.variant !== 'caller');
// Whether a Shade may start on her now (agents.js asks before a pistol is raised).
export const myTurn = (u, o) => FIGHT.legacy || o !== G.player || token(u, o);
function blow(u, o, kind, extra = 0, track = 0) {
  u.facing = Math.atan2(o.y - u.y, o.x - u.x);
  if (!startAttack(u, kind, u.facing)) return false;
  // One wind-up in HURT.firmEvery is firm: her jab does not break it off (src/combat.js land). Never a lesson's.
  // Counted over every Watcher on her, so a pack she mashes through still throws its firm blow.
  if (!u.lesson && !u.trial && o === G.player) { FIGHT.blows = (FIGHT.blows || 0) + 1; if (FIGHT.blows % HURT.firmEvery === 0) u.atk.firm = true; }
  if (u.lesson) extra = lessonWind(u, u.atk.t, extra);
  u.atk.t += extra; u.atk.total += extra;
  u.fm.committed = true; u.fm.commitSeq = FIGHT.wren.seq; u.fm.track = track; u.fm.dodged = false;
  count(u);
  return true;
}
function toward(u, x, y, speed, dt, keep = 0) {
  const dx = x - u.x, dy = y - u.y, d = Math.hypot(dx, dy);
  if (d <= keep + 0.5) return d;
  const s = Math.min(d - keep, speed * pace(u) * dt);
  const bx = u.x, by = u.y;
  moveEntity(u, dx / d * s, dy / d * s);
  u.moving = Math.hypot(u.x - bx, u.y - by) > 0.01; u.path = null;
  return d;
}
const faceHer = (u, o) => { u.facing = Math.atan2(o.y - u.y, o.x - u.x); };
// Go to a point on a ring round her, at a given angle, without walking through her.
function ring(u, o, ang, r, dt, speed = u.speed) {
  const cur = Math.atan2(u.y - o.y, u.x - o.x), da = angDiff(ang, cur), step = Math.sign(da) * Math.min(Math.abs(da), 0.9);
  const a = cur + step, x = o.x + Math.cos(a) * r, y = o.y + Math.sin(a) * r;
  toward(u, x, y, speed, dt); faceHer(u, o);
  return Math.abs(da);
}

// Every frame a Shade fighting Iris is not mid-blow. act: the movement helpers agents.js lends (chase, circle).
// How long it tries to get round before it fights from where it is, and how long it then leaves the leash off.
export const LEASH_GO = { give: 1.5, rest: 1.5 };
// Room for its body at the spot, clear of cars.
const leashRoom = (u, at) => openAt(at.x, at.y, girth(u)) && !carOver(at.x, at.y, girth(u), 2);
function leashSpot(u, o, ang, r) {
  for (const k of [0, 0.4, -0.4, 0.8, -0.8]) {
    const a = ang + k;
    if (leashRoom(u, { x: o.x + Math.cos(a) * r, y: o.y + Math.sin(a) * r })) return a;
  }
  return null;
}
const LEASH_TURN = 0.6;                     // radians off the yard side of her before a yard Watcher steps round first
export function guardMelee(u, o, dt, act) {
  const P = FIGHT.play, fm = u.fm || (u.fm = { tac: null, t: 0 });
  const d = dist(u, o), reach = REACH() + o.r - 10;
  fm.t += dt;
  // A lesson's Watcher held back while a real fight is on (src/lessons.js): no tactic, no turn, no blow; it circles.
  if (u.lessonHeld) {
    if (fm.tac || fm.committed || fm.next) done(u, 0);
    u.parry = u.shell = 0;
    act.circle(u, o, dt);
    return;
  }
  if (fm.next) {                                     // a follow-up queued by a feint, a parry, a guard or a wait
    const n = fm.next;
    if (n.parry !== undefined) {                     // arms crossed, square to her: swing into them and be turned
      if (!n.on) { n.on = true; count(u); say(u, 'PARRY', 0.7); }
      u.parry = u.shell = 0.1; faceHer(u, o);
      if (d > reach - 2) toward(u, o.x, o.y, u.speed * 0.6, dt, reach - 6);
      n.parry -= dt;
      if (n.parry <= 0) { fm.next = null; u.parry = u.shell = 0; done(u, 0.05); }
      return;
    }
    if (d > reach + 70) { fm.next = null; done(u, 0.2); return; }
    if (d > reach) { toward(u, o.x, o.y, u.speed * 1.6, dt, reach - 4); faceHer(u, o); return; }
    if (!token(u, o)) { faceHer(u, o); n.wait = (n.wait || 0) + dt; if (n.wait > 0.6) { fm.next = null; done(u, 0.1); } return; }   // another's turn
    fm.next = null;
    if (blow(u, o, n.kind, n.extra || 0, n.track)) { if (n.say) say(u, n.say, 0.7); if (n.armour) u.shell = ATK.snap.wind + 0.05; }
    return;
  }
  if (fm.committed) {                                // the blow has landed, missed, or been knocked out of it: what next
    if (fm.tac === 'press' && fm.burst > 0 && !fm.hurt) {
      if (u.cool <= 0 && token(u, o)) { fm.burst--; blow(u, o, 'usher2'); u.cool = 0.05; }
      else if (u.cool < -0.6) fm.burst = 0;                    // no turn for a while: the burst is over
      return;
    }
    if (fm.hurt) { done(u, 0); u.cool = 0.1; fm.rethink = false; choose(u, o, d); return; }   // hit out of it: think again, at once
    done(u, rand(0.35, 0.7)); return;
  }
  if (fm.rethink) { fm.rethink = false; if (fm.tac) done(u, 0); u.hold = 0; }
  // A lesson's Watcher in the Quiet Yard (src/agents.js leashTo): she has drifted off the yard, so before its next blow
  // it steps round to the yard side of her, in reach. Her answer then carries her back in (Batch I: lesson fights
  // walked out across the roads, a step and a blow at a time, 450 px from the yard on average).
  // It lets go (for LEASH.rest seconds) when that spot is no place to stand (a wall, a tree, a car), when it has not got
  // round in LEASH.give seconds (something in the way), and whenever she is far enough off to be chased by the street.
  const lw = act?.leash && d <= 190 && !o.focusOn ? act.leash(u, o) : null;
  // (The yard side blocked there, a wall's corner: the nearest open place either side of it, within a quarter turn.)
  const at = lw != null ? leashSpot(u, o, lw, reach - 6) : null;
  if (lw != null && !at) u.leashRest = G.t + LEASH_GO.rest;
  else if (at && Math.abs(angDiff(at, Math.atan2(u.y - o.y, u.x - o.x))) > LEASH_TURN) {
    fm.leashT = (fm.leashT || 0) + dt;
    if (fm.leashT > LEASH_GO.give) { u.leashRest = G.t + LEASH_GO.rest; fm.leashT = 0; }
    else {
      if (FIGHT.log) FIGHT.log.leashed = (FIGHT.log.leashed || 0) + dt;
      ring(u, o, at, reach - 6, dt, u.speed * 1.25);
      return;
    }
  } else fm.leashT = 0;
  if (o.focusOn && fm.tac !== 'wait' && fm.tac !== 'shell') { if (fm.tac) done(u, 0); u.hold = 0; }   // her Focus: everyone stands off
  // Another Shade has its arms crossed: no new blow until they drop (that is the fairness rule), but nobody idles.
  // Each of the rest moves round to her blind side, opposite the parry, and readies the blow for the moment it ends.
  const p0 = d < 190 && !fm.committed && !fm.next && fm.tac !== 'wait' && fm.tac !== 'shell' && fm.tac !== 'parry' && armsUp(o, u);
  if (p0) {
    if (fm.tac !== 'flank' || !fm.primed) { start(u, 'flank'); fm.primed = true; }
    u.hold = 0; u.cool = Math.min(u.cool, 0);                  // readied: nothing left to wait out once the arms drop
    // Her open side, square to the parry: a quarter turn round her is a distance a Shade covers inside one parry.
    const pa = Math.atan2(p0.y - o.y, p0.x - o.x), here = Math.atan2(u.y - o.y, u.x - o.x);
    const side = Math.sign(angDiff(here, pa)) || u.side || 1;
    ring(u, o, pa + side * 1.9, reach + 16, dt, u.speed * 1.3);   // a step outside her reach: one stride in when the arms drop
    if (FIGHT.log) FIGHT.log.parryHeld += dt;
    return;
  }
  if (u.hold > 0 && !(fm.tac === 'flank' && fm.primed)) { u.hold -= dt; act.circle(u, o, dt); return; }
  if (!fm.tac) choose(u, o, d);
  if (d > 190) { act.chase(u, o, dt, u.speed * compute()); return; }
  const can = u.cool <= 0 && token(u, o);
  // Not its turn: wait just outside her reach, not in it, ready to step in when the one in front is done.
  if (!can && d < reach + 22 && (fm.tac === 'press' || fm.tac === 'feint' || fm.tac === 'delay' || fm.tac === 'read')) {
    ring(u, o, Math.atan2(u.y - o.y, u.x - o.x) + (u.side || 1) * 0.35, reach + 30, dt, u.speed);
    return;
  }
  switch (fm.tac) {
    case 'press':
      if (d > reach) { act.chase(u, o, dt, u.speed * compute()); return; }
      faceHer(u, o);
      if (can && blow(u, o, 'usher')) fm.burst = u.lesson ? 0 : Math.random() < 0.4 ? 2 : 1;
      return;
    case 'feint': case 'delay':
      if (d > reach) { act.chase(u, o, dt, u.speed * compute()); return; }
      faceHer(u, o);
      if (can && blow(u, o, 'usher', fm.tac === 'feint' ? P.delayHold + 0.2 : 0, fm.tac === 'delay' ? 70 : 0)) { fm.held = 0; fm.released = false; }
      return;
    case 'parry':
      // Step into her reach and cross the arms before she swings: the stance is the tell. It takes a turn like a blow.
      if (d > reach + 24) { act.chase(u, o, dt, u.speed * compute()); return; }
      faceHer(u, o);
      if ((token(u, o) || o.aimT === u) && !parrying(o, u)) fm.next = { parry: FIGHT.parryHold };   // the one she is hitting may always guard
      else if (fm.t > 1.2) done(u, 0.1);
      return;
    case 'read': {
      if (d > reach + 6) { act.chase(u, o, dt, u.speed * compute()); return; }
      faceHer(u, o);
      if (!can) return;
      const R = readHer(d), hx = (u.x - o.x) / (d || 1), hy = (u.y - o.y) / (d || 1);
      const v = R.side === 'dodgeL' ? [hy, -hx] : R.side === 'dodgeR' ? [-hy, hx] : [-hx, -hy];
      if (blow(u, o, 'usher', 0, 0)) {                           // held like a delay; lands as her dodge's guard ends, a step from where it ends
        fm.held = 0; fm.released = false;
        const lx = o.x + v[0] * 92, ly = o.y + v[1] * 92, k = (REACH() - 12) / (Math.hypot(u.x - lx, u.y - ly) || 1);
        fm.spot = { x: lx + (u.x - lx) * k, y: ly + (u.y - ly) * k }; fm.track = 170;
        say(u, R.side === 'dodgeL' ? 'READS YOUR LEFT' : R.side === 'dodgeR' ? 'READS YOUR RIGHT' : 'READS YOUR STEP BACK');
      }
      return;
    }
    case 'space': {
      // Hover at the edge of her kick. When she comes in, a quick stop-hit beats the kick's slower wind-up.
      const want = P.spaceDist;
      ring(u, o, Math.atan2(u.y - o.y, u.x - o.x) + (u.side || 1) * 0.25, want, dt, u.speed * 0.8);
      if (fm.t > 4) { done(u, 0.2); return; }
      const R = readHer(d);
      if (can && d < want + 8 && (o.atk.phase === 'idle' || o.atk.kind === 'sweep') && R.kick > 0.25 && blow(u, o, 'snap', 0, 260)) say(u, 'STOP-HIT', 0.7);
      else if (can && o.atk.phase === 'recover' && d < want + 30) blow(u, o, 'usher2', 0, 280);
      return;
    }
    case 'flank': {
      // Readied behind her during a parry: the arms are down, so in at once, quick.
      if (fm.primed) {
        faceHer(u, o);
        if (d > reach + 20) toward(u, o.x, o.y, u.speed * 1.3, dt, reach - 6);
        else if (can && blow(u, o, 'usher2', 0, 160)) { say(u, 'FLANK', 0.7); fm.follow = true; }
        if (fm.t > 1.6) done(u, 0.2);
        return;
      }
      // Round to her blind side first, then in.
      const behind = o.facing + Math.PI + (u.side || 1) * 0.5;
      const off = ring(u, o, behind, Math.max(reach - 4, Math.min(d, 70)), dt, u.speed * 1.15);
      if (fm.t > 2.6 || off < 0.6) { if (d > reach) toward(u, o.x, o.y, u.speed * 1.2, dt, reach - 6); else if (can && blow(u, o, 'usher', 0, 40)) say(u, 'FLANK', 0.7); }
      return;
    }
    case 'pincer': {
      // Two Shades either side of her. The second blow lands one dodge's length after the first.
      const lead = fm.lead || u, mate = fm.lead ? u : fm.mate;
      if (!mate || !mate.fm || mate.fm.tac !== 'pincer' || !targetable(lead)) { done(u, 0.2); return; }
      const base = Math.atan2(lead.y - o.y, lead.x - o.x), mine = u === lead ? base : base + Math.PI;
      const off = ring(u, o, mine, reach - 6, dt, u.speed * 1.1);
      if (u === lead && can && (fm.t > 2.5 || (off < 0.5 && Math.abs(angDiff(Math.atan2(mate.y - o.y, mate.x - o.x), base + Math.PI)) < 0.8 && dist(mate, o) < reach + 8))) {
        if (blow(u, o, 'usher', 0)) { say(u, 'PINCER', 0.8); blow(mate, o, 'usher', P.pincerGap, 60); }
      }
      return;
    }
    case 'shell': {
      // Arms up through her flurry: light blows land on the guard and do not stagger it. Then a short, armoured
      // counter straight through the next one. A kick breaks the guard; so does a dodge on the counter's glint.
      u.shell = 0.3; faceHer(u, o);
      if (!fm.said) { fm.said = true; say(u, 'GUARD UP', 0.8); }
      if (fm.t > 0.35 && d < reach + 8 && can && blow(u, o, 'snap', 0, 120)) { u.shell = ATK.snap.wind + 0.05; fm.said = false; return; }
      if (d > reach + 8) toward(u, o.x, o.y, u.speed, dt, reach - 4);
      if (fm.t > 2.5) { fm.said = false; done(u, 0.2); }
      return;
    }
    case 'wait': {
      // Out of reach while her Focus runs, guard up; in, all at once, the moment it ends.
      u.shell = 0.25;
      if (!fm.said) { fm.said = true; count(u); say(u, 'WAITING', 0.8); }
      ring(u, o, Math.atan2(u.y - o.y, u.x - o.x) + (u.side || 1) * 0.3, 120, dt, u.speed * 0.9);
      if ((!o.focusOn && fm.t > 0.6 && !(o.hp < 40 && o.focus > 16)) || fm.t > 6) { fm.said = false; fm.next = answer(u, o); u.shell = 0; }
      return;
    }
  }
}

// Every frame a Shade is mid-blow at her: feints cut, parries cross, tracking blows follow her.
export function duringBlow(u, o, dt) {
  const fm = u.fm, a = u.atk;
  if (!fm || !fm.committed || a.phase !== 'windup' || o !== G.player) return;
  const w = FIGHT.wren, moved = w.seq > fm.commitSeq;
  if (moved && w.last.startsWith('dodge')) fm.dodged = true;
  if (fm.tac === 'feint' && !telling(u, o)) {
    const P = FIGHT.play, prog = 1 - a.t / a.total;
    if (moved && w.last !== 'wait') {                  // she bit: cut it, and meet whatever she does next
      a.phase = 'idle'; a.t = 0; fm.next = answer(u, o); say(u, 'FEINT', 0.8); return;
    }
    if (prog >= P.feintCut + 0.25) { a.phase = 'idle'; a.t = 0; done(u, 0.25); return; }   // she did not: a fake that cost a beat
  }
  // A delayed blow stops just short of its glint and waits for her to commit; then the glint, and it follows her.
  // The glint always comes last, so a dodge on it still earns her the slow time. It will not wait for ever.
  if ((fm.tac === 'delay' || fm.tac === 'read') && !fm.dodged && !fm.released) {
    fm.held = (fm.held || 0) + dt;
    if (a.t < TELL + 0.04 && fm.held < a.total + FIGHT.play.delayHold + 0.3) a.t = TELL + 0.04;
    else if (a.t < TELL + 0.04) fm.released = true;
  }
  // A tracking blow follows her: towards the side it read until she moves, then wherever she went.
  let sp = fm.dodged ? Math.max(fm.track, fm.track ? (fm.tac === "read" || fm.tac === "delay" ? 330 : 260) : 0) : fm.track;
  // A lesson's Watcher that Ruth has slowed (help rung 2 and up, src/lessons.js) follows a dodge more slowly too, so the
  // slow widens the clean dodge rather than giving an early dodge longer to be caught (Batch E: L4's early dodgers).
  if (fm.dodged && u.lesson && u.lessonSlow > 0) sp = Math.min(sp, LESSON.follow);
  if (sp > 0) {
    const at = fm.spot && !fm.dodged ? fm.spot : o;
    toward(u, at.x, at.y, sp, dt, at === o ? REACH() - 14 : 0);
    faceHer(u, o);
  }
}

// The follow-up to a move of hers: whatever her habits say comes next, met with its answer. A light strike runs
// into crossed arms, a kick into a stop-hit, a reflex dodge into a held, tracking blow. Unsure, a quick tracking blow.
export function answer(u, o) {
  const P = FIGHT.play, R = readHer(dist(u, o)).next, plain = { kind: 'usher2', track: 260 };
  if (!FIGHT.learn) return plain;
  const guard = parrying(o, u) || !(token(u, o) || o.aimT === u);              // someone else has the crossed arms: an armoured stop-hit instead
  const opts = [['strike', R.strike * (guard ? P.w_shell : P.w_parry), guard ? { kind: 'snap', track: 200, armour: true, say: 'GUARD UP' } : { parry: answerHold() }], ['kick', R.kick * P.w_space, { kind: 'snap', track: 220 }],
    ['dodge', R.dodge * P.w_delay, { kind: 'usher', extra: P.delayHold, track: 90 }], ['wait', R.wait * P.w_press, plain]];
  let best = null, bs = 0.3;
  for (const o of opts) if (o[1] > bs) { bs = o[1]; best = o[2]; }
  return best ? { ...best } : plain;
}

/* ---------- the Warden, the Caller, the pistol ---------- */

// The Warden's next blow: its wide slam when she is likely to slip sideways, otherwise its chain. Returns the kind.
export const WARDEN_READ = { fresh: 0.4 };
export function keeperBlow(r, o) {
  const R = readHer(dist(r, o)), P = FIGHT.play;
  // Its first half reads her more gently (Batch H): it may not answer every dodge with the slam yet.
  const slam = clamp(0.3 + (R.dodge - 0.4) * P.w_read * 0.8, 0.15, r.hp > r.maxHp * 0.5 ? WARDEN_READ.fresh : 0.85);
  if (Math.random() < slam) { if (R.dodge > 0.45 && FIGHT.learn && FIGHT.model.n > 20) say(r, 'IT READS YOU', 0.9); return 'slam'; }
  return 'reg';
}
// A Caller waits for her to be busy (or far) before raising its arm. Not forever.
export function callNow(u, o) {
  const d = dist(u, o) || 1, closing = ((o.vx || 0) * (u.x - o.x) + (o.vy || 0) * (u.y - o.y)) / d;
  const busy = o.atk.phase !== 'idle' || o.focusOn || engaged(o).some(m => m !== u && dist(m, o) < 70);
  const coming = d < 150 && closing > 40;          // she is on her way to break it: not now
  return busy || (!coming && d > 100) || u.callCd < -6 / FIGHT.play.w_call;
}
// Where an armed Shade aims: ahead of her, by a fraction of the bolt's flight.
export function leadAngle(u, o, speed) {
  const d = dist(u, o), tt = d / speed * FIGHT.play.lead * clamp(FIGHT.play.w_lead, 0, 1.5);
  return Math.atan2(o.y + (o.vy || 0) * tt - u.y, o.x + (o.vx || 0) * tt - u.x);
}

// A fresh start for tests and the eval.
export function resetFight({ learn = true } = {}) {
  FIGHT.learn = learn; FIGHT.play = defaults(); FIGHT.want = defaults(); FIGHT.model = makeModel(); FIGHT.log = null; FIGHT.fights = 0;
  FIGHT.recent = []; FIGHT.shiftLeft = 0; FIGHT.blows = 0; FIGHT.wren = freshWren(); SQ = { frame: -1, list: [] }; frame = 0;
}

// Every person in Elysium has a mind: they notice, remember, talk, and tell Lethe.
// The fast brain here runs everyone, every frame, offline. Thinking (perceiving, remembering, reacting) happens a few
// times a second per person, staggered so no frame carries the whole town; moving still happens every frame in agents.js.
// The model in model.js is only ever asked for an opinion on top of this, and only ever chooses among what is offered.
import { G, feed } from '../state.js';
import { findPath, randomWalkPoint } from '../world.js';
import { live } from '../combat.js';
import { MIND, KINDS, events, stir, rebuild, near, sees, hears, SIGHT, practiceEp, PRACTICE } from './senses.js';
import { makeMemory, remember, forget, recall, believe, belief, fearAt, weight } from './memory.js';
import { report, slipping } from './tally.js';
import { DAY, CLOCK, dayPart, offlinePlan, GOALS } from './schedule.js';
import { catchAlarm, alarmFrom, watchStyle, late, glance } from '../street.js';
import { civicReport, leans, reportLean, reportTime, refused, eager } from '../civic.js';
import { ask, modelLive } from './model.js';
import { Nm, Up } from '../names.js';

// agents.js hands over the few things a mind needs to act with, so the two do not import each other.
export const BIND = { begin: null, addHeat: null, traitName: null };

// A cheap, stable number per person, so staggering and small preferences never touch the game's dice.
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }

export function mindOf(a) {
  if (a.mind) return a.mind;
  const h = hash(String(a.id));
  a.mind = {
    mem: makeMemory(), clock: 0, next: h * 0.45, n: 0, seq: MIND.seq, h,
    shift: (h - 0.5) * 0.12,                   // a little early or late for everything
    plan: null, planDay: -1, planBy: 'self',
    dir: null,                                 // a story script holding this body, see takeOver()
    repCd: 0, askCd: 0, reactSeq: 0, gossiped: new Set(), quiet: 0,
  };
  return a.mind;
}

/* ---------- the director: story scripts borrow a body and give it back ---------- */

// A script with a higher priority wins; the mind keeps perceiving and remembering underneath, but chooses nothing.
export function takeOver(a, by, prio = 1, act = null) {
  const m = mindOf(a);
  if (m.dir && m.dir.prio > prio && m.dir.by !== by) return false;
  m.dir = { by, prio };
  if (act) { a.act = { age: 0, ...act }; a.path = null; }
  return true;
}
export function handBack(a, by) {
  const m = a.mind;
  if (!m || !m.dir || (by && m.dir.by !== by)) return false;
  m.dir = null;
  a.act = { type: 'idle', t: 0.2 }; a.path = null; a.lookAt = null;
  return true;
}
export const directed = a => !!(a.mind && a.mind.dir);

/* ---------- once a frame, for the whole town ---------- */

let slowT = 0;
export function tickWorld(dt) {
  MIND.now += dt;
  while (events.length && MIND.now - events[0].t > 2) events.shift();
  rebuild(G.ents);
  // Bullet time is the strangest thing of all to watch: Iris, suddenly far too fast.
  const p = G.player;
  if (G.slow && p && G.realm === 'sim' && !p.away) { slowT -= dt; if (slowT <= 0) { slowT = 0.8; stir('bullet', p.x, p.y, { who: p }); } }
  else slowT = 0;
}

/* ---------- thinking ---------- */

// Adrian is too deep to wake: Lethe holds him so tightly he only ever looks, or looks away. He never reports.
// Nor does anyone far enough into doubt: Lethe no longer has their eyes.
const reporter = a => !a.kin && !slipping(a) && (!!a.bot || (!a.awake && !a.dazed && !a.out));
// Busy with something that should not be broken off for a glance.
const BUSY = ['fight', 'flee', 'listen', 'report', 'steal', 'scatter'];
const free = a => !a.dazed && !directed(a) && !BUSY.includes(a.act.type) && !(a.act.type === 'chat' && a.act.phase === 'do');
const whoId = e => (e ? (e === G.player ? 'player' : e.id) : null);
export const hunted = () => !!G.player && G.ushers.some(u => u.target === G.player && !u.leaving && u.alive);

// Advance this person's own think timer; think when it comes round. Returns true on a thinking frame.
export function mindTick(a, dt) {
  const m = mindOf(a);
  m.clock += dt; m.repCd -= dt; m.askCd -= dt;
  if (m.clock < m.next) return false;
  m.n++;
  m.next = m.clock + 0.25 + 0.2 * ((m.h + m.n * 0.618) % 1);          // 0.25 to 0.45 s, never in step with the others
  think(a, m);
  return true;
}

export function think(a, m = mindOf(a)) {
  const now = MIND.now, p = G.player;
  if (m.n % 6 === 0) forget(m.mem, now);
  // What happened since last time that this person could see or hear.
  let best = null, bestSal = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.seq <= m.seq) break;
    if (ev.who === a || ev.who === a.host) continue;
    const saw = sees(a, { x: ev.x, y: ev.y, roof: ev.roof });
    if (!saw && !hears(a, ev)) continue;
    const sal = ev.sal * (saw ? 1 : 0.6);
    // Practice (a replay or a Trial) turns heads, and is forgotten: nothing remembered, nothing thought of her for it.
    if (!ev.practice) remember(m.mem, { what: ev.kind, who: whoId(ev.who), x: ev.x, y: ev.y, t: ev.t, sal, src: saw ? 'saw' : 'heard', fear: ev.fear, seq: ev.seq }, now);
    if (ev.who === p && saw && !ev.practice) believe(m.mem, 'player', ev.x, ev.y, ev.t, ev.odd ? -0.25 : ev.kind === 'fight' || ev.kind === 'shot' ? -0.15 : 0);
    if (sal > bestSal) { bestSal = sal; best = { ev, saw }; }
  }
  m.seq = MIND.seq;
  // Iris herself. Seeing her is remembered; while the Shades are out for her, it is reported.
  if (p && G.realm === 'sim' && !p.away && !(p.ko > 0) && sees(a, p)) {
    const b0 = believe(m.mem, 'player', p.x, p.y, now, 0);
    // They remember her doing something odd: eyes follow her as she passes.
    if (b0.imp < -0.2 && !(a.lookUntil > G.t) && Math.hypot(p.x - a.x, p.y - a.y) < 160) { a.lookAt = p; a.lookUntil = G.t + 1.6; }
    if (G.stage >= 4 && reporter(a) && m.repCd <= 0 && free(a) && hunted() && !PRACTICE.open) {      // (not a practice Watcher's fight)
      startReport(a, { what: 'seen', who: 'player', x: p.x, y: p.y, t: now, sal: 0.4 });
      return;
    }
  }
  // Something passed on in gossip that Lethe should hear about.
  if (m.told && reporter(a) && m.repCd <= 0 && free(a)) { const ep = m.told; m.told = null; startReport(a, ep); return; }
  if (best && bestSal >= 0.3 && !a.dazed && !directed(a)) react(a, best.ev, best.saw);
  // The second wave: nothing happened in front of them, but the people around them are running (src/street.js).
  else if (free(a) && !a.awake && a.act.type !== 'avoid') {
    const al = catchAlarm(a);
    if (al) { BIND.begin(a, 'flee', { x: al.x, y: al.y }); a.act.from = 'whatever everyone is running from'; }
  }
  // Keep clear of Iris if what you remember of her is bad enough.
  const b = belief(m.mem, 'player');
  if (b && b.imp < -0.5 && !a.awake && !a.kin && (a.doubt | 0) < 3 && free(a) && p && !p.away && Math.hypot(p.x - a.x, p.y - a.y) < 90 && a.traits.timid > 0.4 && a.act.type !== 'avoid') {
    BIND.begin(a, 'avoid', p);
  }
}

/* ---------- reacting to something strange ---------- */

// The reactions on offer for this person and this event, scored by the in-game brain. The model, if it is asked,
// gets exactly this list and has to pick from it.
export function reactions(a, ev, saw) {
  const t = a.traits, scary = ev.fear >= 0.6 || (ev.fear >= 0.3 && t.timid > 0.6);
  const j = (k) => 8 * ((a.mind.h * 7.31 + ev.seq * 0.137 + k) % 1);   // a small fixed lean, different per person and event
  const opts = [['watch', 28 + t.kind * 14 + (ev.odd ? 14 : 0) + j(0.1)], ['ignore', (a.awake ? 8 : 26) + (1 - t.kind) * 8 + j(0.2)]];
  if (a.kin) return opts.sort((x, y) => y[1] - x[1]);
  if (scary) opts.push(['flee', t.timid * 70 + ev.fear * 30 - t.temper * 25 + j(0.3)]);
  const d = Math.hypot(ev.x - a.x, ev.y - a.y);
  if ((!scary || t.temper > 0.7) && d > 70) opts.push(['investigate', t.temper * 42 + (ev.odd ? 8 : 0) + (saw ? 0 : 12) - t.timid * 30 + j(0.4)]);
  // The mood of the street they are standing in (src/civic.js): a grateful one tells more readily, a stubborn one less.
  // Only an ordinary eyewitness to something odd is moved by it: a fight, a shot, a stand-in, the story's people never.
  if (reporter(a) && ev.who === G.player && !ev.practice && (ev.odd || ev.fear >= 0.6)) opts.push(['report', 30 + (G.stage >= 4 ? 34 : 0) + (a.bot ? 100 : 0) + j(0.5) + (leans(a, ev, saw) ? reportLean(a) : 0)]);
  return opts.sort((x, y) => y[1] - x[1]);
}

function react(a, ev, saw) {
  const m = a.mind;
  // A glance, whatever else happens: heads turn towards it.
  a.lookAt = saw && ev.who && live(ev.who) ? ev.who : { x: ev.x, y: ev.y };
  a.lookUntil = G.t + (ev.odd ? 2.4 : 1.4);           // on the game clock, which the renderer also reads
  if (!free(a) || m.reactSeq === ev.seq) return;
  const opts = reactions(a, ev, saw);
  m.reactSeq = ev.seq;
  perform(a, opts[0][0], ev, saw);
  // Would have told, but this street looks after its own: they look away, and Iris may see it (src/civic.js).
  const lean = leans(a, ev, saw) ? reportLean(a) : 0, rep = lean < 0 && opts[0][0] !== 'report' && opts.find(o => o[0] === 'report');
  if (rep && rep[1] - lean > opts[0][1]) refused(a);
  // A moment that matters: someone saw Iris do the impossible. The model may choose differently, if it answers in time.
  const f = facts(a);
  if (f && saw && ev.odd && ev.who === G.player && !ev.practice && modelLive() && m.askCd <= 0) {
    m.askCd = 25;
    const seq = ev.seq, allowed = opts.map(o => o[0]);
    ask('react', { ...f, event: KINDS[ev.kind].say + ', and it was Iris', allowed }, { key: `${a.id}:react:${ev.kind}:${G.stage}`, wait: 2500 }).then(r => {
      // Only while that same reaction to that same moment is still going on. An 'ignore' left them at their day:
      // nothing to swap, and work, a meal or home is never broken off for a late answer.
      if (!r || m.reactSeq !== seq || !live(a) || a.dazed || directed(a) || a.act.seq !== seq || STEADY.includes(a.act.type)) return;
      if (r.action !== m.reaction) perform(a, r.action, ev);
      if (r.line && G.player && Math.hypot(G.player.x - a.x, G.player.y - a.y) < 260) feed(`${a.name}: "${r.line}"`);
    });
  }
}

const STEADY = ['work', 'eat', 'home'];
export function perform(a, what, ev, saw = true) {
  const m = mindOf(a), p = { x: ev.x, y: ev.y };
  m.reaction = what;
  // Late for work: a glance back over the shoulder, twice, and keep walking.
  if ((what === 'watch' || what === 'investigate') && late(a)) { glance(a, p); return; }
  if (what === 'watch') {
    // Already watching something still going on: keep watching it (a phone stays up for the fight, not for a runner).
    if (a.act.type === 'watch' && a.act.inc && a.act.inc.until > MIND.now && a.act.style !== 'glance') { a.act.t = Math.max(a.act.t, 1.5); return; }
    // A glance, a sustained look, or (a particularly curious witness with a clear view of a fight) a phone held out.
    const w = watchStyle(a, ev, saw), film = w.style === 'film';
    a.act = { type: 'watch', other: ev.who && live(ev.who) && !film ? ev.who : p, t: film ? 5 : w.style === 'glance' ? 0.9 : 2.6, age: 0, phase: 'do', style: w.style, inc: w.inc }; a.path = null;
  }
  else if (what === 'flee') { BIND.begin(a, 'flee', p); a.act.from = KINDS[ev.kind]?.say; alarmFrom(a, ev); }
  else if (what === 'investigate') {
    a.act = { type: 'investigate', phase: 'travel', at: p, t: 2.4, age: 0, other: null };
    a.path = findPath(a.x, a.y, ev.x, ev.y, true);
    if (!a.path) a.act = { type: 'idle', t: 1 };
  } else if (what === 'report') {
    const ep = recall(m.mem, MIND.now, e => e.what === ev.kind && e.who === whoId(ev.who));
    startReport(a, ep || { what: ev.kind, who: whoId(ev.who), x: ev.x, y: ev.y, t: ev.t, sal: ev.sal, src: saw ? 'saw' : 'heard', seq: ev.seq }, leans(a, ev, saw));
  }
  if (what !== 'ignore' && ev.seq) a.act.seq = ev.seq;        // which moment this act answers, for a late reply to check
}

// A hand to the ear, a moment of stillness, and Lethe knows.
const LABEL_NEAR = 360, LABEL_GAP = 4;
let labelT = -99;
export const resetLabels = () => { labelT = -99; };
// lean: an ordinary eyewitness report the street's mood can hurry (src/civic.js reportTime); every other report (a
// sighting while hunted, a fight, gossip, a stand-in) keeps its usual 1.2 seconds.
export function startReport(a, ep, lean = false) {
  const m = mindOf(a);
  m.repCd = a.bot ? 5 : 8;
  a.act = { type: 'report', t: lean ? reportTime(a) : 1.2, age: 0, about: ep, phase: 'do', other: null }; a.path = null;
  // The word over their head once per resident per report (a fresh report, not the same sighting told again and
  // again), and never stacked: in a crowd one is enough to read.
  const what = ep && ep.what + '|' + ep.who;
  if (m.sayWhat === what && G.t - (m.sayT ?? -99) < 30) return;
  if (G.floaters.some(f => f.text === `TELLING ${Up.control}` && f.t < f.life && Math.hypot(f.x - a.x, f.y - a.y) < 240)) return;
  // The hand still goes up for everyone; the word is for what Iris can act on: someone near her, one every few seconds.
  const p = G.player;
  if (!p || Math.hypot(p.x - a.x, p.y - a.y) > LABEL_NEAR || G.t - labelT < LABEL_GAP) return;
  labelT = G.t;
  m.sayWhat = what; m.sayT = G.t;
  G.floaters.push({ x: a.x, y: a.y, up: 34, owner: a, text: `TELLING ${Up.control}`, t: 0, life: 1.2 });
}
// The feed only hears about it now and then, and only from someone near enough for Iris to have seen the hand go up.
let saidT = -99;
export function finishReport(a) {
  const ep = a.act.about, p = G.player;
  if (!ep || !report(a, ep, BIND.addHeat)) return;
  if (civicReport(a, ep)) eager(a);                 // the City's side of it: a part of town grows Watched, and pays (src/civic.js)
  if (p && G.t - saidT > 10 && Math.hypot(p.x - a.x, p.y - a.y) < 320 && G.stage >= 1) {
    saidT = G.t;
    feed(ep.what === 'seen' ? `${a.name} told ${Nm.control} where you are.` : `${a.name} told ${Nm.control} what they saw you do.`, 'warn');
  }
}

/* ---------- gossip ---------- */

// After a friendly chat, each tells the other the most vivid thing they know that the other does not.
// Copies fade a little with every telling.
export function gossip(a, o) {
  const told = [];
  for (const [s, l] of [[a, o], [o, a]]) {
    const ms = mindOf(s), ml = mindOf(l), now = MIND.now;
    const ep = recall(ms.mem, now, e => !ml.mem.eps.some(x => x.id === e.id) && weight(e, now) > 0.12 && !practiceEp(e));
    if (!ep) continue;
    const copy = remember(ml.mem, { ...ep, sal: ep.sal * 0.7, src: 'told', by: s.id, fear: (ep.fear || 0) * 0.5 }, now);
    if (ep.who === 'player') {
      believe(ml.mem, 'player', ep.x, ep.y, ep.t, KINDS[ep.what]?.odd ? -0.15 : 0);
      if (KINDS[ep.what]?.odd && G.stage >= 4) ml.told = copy;        // and it may well reach Lethe
    }
    told.push([s, l, ep]);
  }
  if (told.some(([, , ep]) => ep.who === 'player')) G.floaters.push({ x: a.x, y: a.y, up: 34, owner: a, text: 'WHISPERING', t: 0, life: 1.3 });
  return told;
}
// Something worth passing on: makes a person want company.
export const newsToShare = a => { const m = a.mind; return m ? recall(m.mem, MIND.now, e => e.src !== 'told' || weight(e, MIND.now) > 0.3) : null; };

/* ---------- the day ---------- */

export function planFor(a) {
  const m = mindOf(a), day = Math.floor((MIND.now + CLOCK.off) / DAY + m.shift);
  if (m.planDay !== day || !m.plan || !m.plan.length) {
    m.planDay = day; m.plan = offlinePlan(a); m.planBy = 'self';
    // Now and then a person thinks their day through properly.
    if (modelLive() && !a.bot && planAsks.day !== day) { planAsks.day = day; planAsks.n = 0; }
    const f = facts(a);
    if (f && modelLive() && !a.bot && planAsks.n < 6) {
      planAsks.n++;
      const mine = m.plan;
      // Kept only if nothing has happened to this person since: not taken, not woken, not borrowed by a script,
      // and still on the very plan it would replace.
      ask('plan', { ...f, allowed: GOALS }, { key: `${a.id}:plan:${day}`, wait: 8000 }).then(g => {
        if (g && m.planDay === day && m.plan === mine && live(a) && !a.away && !a.dazed && !directed(a)) { m.plan = g; m.planBy = 'model'; }
      });
    }
  }
  return m.plan;
}
const planAsks = { day: -1, n: 0 };
export function planDone(a, type) {
  const m = a.mind;
  if (m && m.plan && m.plan[0] === type) { m.plan.shift(); m.planFail = 0; }
}
// A plan step is only a preference: one that has failed twice (no way there, no money, no room) is skipped.
export function planMiss(a, type) {
  const m = a.mind;
  if (m && m.plan && m.plan[0] === type && (m.planFail = (m.planFail || 0) + 1) >= 2) { m.plan.shift(); m.planFail = 0; }
}

/* ---------- what is true of this person, for the model ---------- */

// What the model may know about a person: fixed tokens only, which the server puts into words. No free text, so nothing
// a person "remembers" can carry instructions. Someone whose name is not a plain single word is not asked about at all.
export const NAME = /^[A-Z][a-z]{1,15}$/;
const nameOf = id => { const e = G.byId.get(id); return e && e.kind === 'usher' ? `a ${Nm.watcher}` : e && NAME.test(e.name) ? e.name : 'someone'; };
export function epToken(ep, now = MIND.now) {
  return {
    what: KINDS[ep.what] || ep.what === 'seen' ? ep.what : 'seen',
    who: ep.who === 'player' ? 'Iris' : ep.who ? nameOf(ep.who) : 'someone',
    how: ep.src === 'saw' ? 'saw' : ep.src === 'told' ? 'was told about' : 'heard',
    ago: now - ep.t < 20 ? 'just now' : 'a while ago',
  };
}
export function facts(a) {
  if (a.kin || a.authored || a.tobiah || !NAME.test(String(a.name))) return null;     // Adrian and the six are written, never improvised
  const m = mindOf(a), now = MIND.now;
  const eps = m.mem.eps.slice().sort((x, y) => weight(y, now) - weight(x, now)).slice(0, 3);
  return {
    name: a.name,
    persona: BIND.traitName ? BIND.traitName(a) : 'kind',
    hold: a.hold || '',
    state: a.bot ? 'stand-in' : a.dazed ? 'dazed' : a.awake ? 'awake' : 'asleep',
    rel: Math.round(a.rel?.get('player') || 0),
    stage: G.stage | 0,
    phase: dayPart(a),
    memories: eps.map(e => epToken(e, now)),
  };
}

/* ---------- a spot to go, kept clear of where bad things happened ---------- */

export function saferPoint(a, x, y, radius) {
  const m = a.mind;
  let pt = randomWalkPoint(x, y, radius);
  if (!m || !m.mem.spots.length) return pt;
  for (let i = 0; i < 3 && fearAt(m.mem, pt.x, pt.y, MIND.now) > 0.3; i++) pt = randomWalkPoint(x, y, radius);
  return pt;
}
export const wary = (a, pt) => (a.mind ? fearAt(a.mind.mem, pt.x, pt.y, MIND.now) : 0);

// For the field notes and tests: who is watching right now.
export function watchers(x, y, r = SIGHT) {
  const out = [];
  near(x, y, r, e => { if (e.kind === 'resident' && e.mind && (e.act.type === 'watch' || e.act.type === 'report')) out.push(e); });
  return out;
}

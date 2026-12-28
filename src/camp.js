// The camp: the people Iris brings out, living in the Hall (camp design, round 1). Out here time is real, food runs
// out, people get sick, and they disagree. This module owns G.camp: the day clock, the members, the supplies, the
// rations, the three stances, the council and what follows from it. It never touches a fight: the day clock and the
// tins keep counting while Iris is away, but every consequence (a death, an informer, a raid, someone walking back to
// a cot) waits until she is standing in the Hall with nothing else going on, and pauses if she leaves.
//
// The core is plain rules on G.camp (tick, dawn, decide, the consequences), with no drawing, so tests can drive it.
// It runs about four times a second, on an accumulator; the per-frame parts (where everyone stands, the lights) are
// pure functions of the clock that the renderers ask for.
import { G, feed, think, emit, listen, roleCount, SKILLS, AUTHORED_SKILL } from './state.js';
import { hall } from './hall.js';
import { scene } from './ui.js';
import { sfx } from './audio.js';
import { checkpoint } from './checkpoint.js';
import { takeBackOne, restoreFreed, relOf } from './agents.js';
import { belief } from './mind/memory.js';
import { tickSay } from './tick.js';
import * as C from './script/camp.js';
import { Nm, poss } from './names.js';
import { hallDebt, memoryOf, lampDue, lampHeard } from './civic.js';
import { HALL as CIVIC_HALL, TOLD_AGAIN } from './script/civic.js';

export const DAY = 480;                      // seconds of play to a Hall day (§1: about eight minutes)
export const DUSK = 0.62, NIGHT = 0.78, DAWN = 0.04;
export const STEP = 0.25;                    // the camp thinks four times a second at most
// No inherited keys: a save that names 'constructor' or '__proto__' as a ration finds nothing here.
export const RATION = Object.freeze(Object.assign(Object.create(null), { full: 1, half: 0.5, quarter: 0.25 }));
export const RATIONS = ['full', 'half', 'quarter'];
// Every number a player could feel, in one place.
export const TUNE = {
  start: 11,                 // tins in the crate on day one (Charon's store): time to learn staffing before it bites
  base: 1.5,                 // what Charon and Argus bring in a day between them
  forage: 3, odd: 0.4,       // tins a day: each working forager; anyone else who can work
  cook: 0.2, cookMin: 0.6,   // each cook cuts what a ration costs by this much, down to this
  medicine: 0.12,            // a forager's chance a day of finding a dose
  weakDays: 3,               // days out of a cot before anyone can work properly
  sickHit: 6, medicHeals: 2, cure: 0.7, cureAlone: 0.2,
  charon: 0.5,               // with no medic who can work, Charon sits with the sickest one each dawn
  doseAlone: 0.6, doseHeal: 12, wellAt: 40,      // a dose without a medic: slower, not certain; the well get up at 40
  raidFirst: 2.5, raidEvery: 3, raidT: 22, raidStrongT: 15,
  backT: 45, recklessT: 35,
};
const LEAN_OF = { ret: 0, brk: 1, kee: 2 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

/* ---------- the record ---------- */

export function freshCamp(seed = 1) {
  return {
    day: 1, t: DAY * 0.12, acc: 0,                     // the first day starts in the morning
    tins: TUNE.start, blankets: 0, medicine: 1, ration: 'full', fed: 1, shared: 0, sat: 0, ate: 0, recon: 0,
    members: [], joined: 0,
    queue: [], asked: {}, done: {}, last: null, oldman: null,
    raidIn: null, strong: false, bay: 0, watch: null,
    ev: null, held: [], cool: {}, news: [], left: [], foraged: 0, hurt: 0, seed: seed >>> 0 || 1,
  };
}
// The dice: the camp's own, so the street's and the tests' are never disturbed.
export const dice = { fn: null };              // tests can load the dice
export function roll(c = G.camp) {
  if (dice.fn) return dice.fn();
  let t = (c.seed = (c.seed + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const res = m => G.byId.get(m.id) || null;
// Everyone still in the camp's book (they eat). A member who is fading has died at a dawn Iris did not see: they lie
// in the sick bay and do nothing until she is back in the Hall to hear it (see settle).
export const active = (c = G.camp) => c.members.filter(m => !m.gone);
const here = m => !m.gone && !m.fading;
// How many are still here, without making a list (for what runs every frame or every tick).
export const headcount = (c = G.camp) => { let n = 0; if (c) for (const m of c.members) if (!m.gone) n++; return n; };
const able = m => !m.gone && !m.sick && !m.fading;
const nameOf = m => res(m)?.name || m.name || 'Someone';
const protectedRes = r => !!(r && (r.authored || r.kin));
export const leanOf = m => { const s = m.st; return s.brk > s.ret && s.brk >= s.kee ? 'brk' : s.ret > s.kee ? 'ret' : 'kee'; };
const norm = s => { const n = s.ret + s.brk + s.kee || 1; s.ret /= n; s.brk /= n; s.kee /= n; return s; };
function push(m, lean, d) { m.st[lean] = Math.max(0.02, m.st[lean] + d); norm(m.st); }
const mood = (m, d) => { m.morale = clamp(m.morale + d, 0, 100); };

// Where someone leans when they first come out: the six as the design has them, anyone else by temperament.
const BASE = {
  ines: [0.6, 0.1, 0.3], elias: [0.1, 0.65, 0.25], mira: [0.55, 0.1, 0.35],
  cass: [0.2, 0.25, 0.55], nico: [0.3, 0.1, 0.6], bas: [0.2, 0.5, 0.3],
};
const TEMPER = { timid: [0.55, 0.1, 0.35], 'hot-tempered': [0.15, 0.55, 0.3], kind: [0.2, 0.15, 0.65], greedy: [0.45, 0.25, 0.3] };
function temperOf(r) {
  if (BASE[r.authored]) return BASE[r.authored];
  const t = r.traits || {}, k = t.temper > 0.6 ? 'hot-tempered' : t.timid > 0.6 ? 'timid' : t.greedy > 0.6 ? 'greedy' : 'kind';
  return TEMPER[k];
}
// How much they think of Iris: what happened between them in the street, and what they made of her since.
function trustOf(r) {
  let v = 50 + (r.rel ? relOf(r, { id: 'player' }) * 0.5 : 0);
  const b = r.mind?.mem && belief(r.mind.mem, 'player');
  if (b) v += b.imp * 20;
  return clamp(Math.round(v), 10, 95);
}

// skill: the work they start at. By default the work they walked out with, or the authored one for the six.
export function addMember(r, { quiet = false, weak = TUNE.weakDays, health = 70, skill = null } = {}) {
  const c = G.camp;
  if (!c || !r || r.kin || c.members.some(m => m.id === r.id)) return null;
  const b = temperOf(r);
  const m = { id: r.id, name: r.name, skill: SKILLS.includes(skill) ? skill : SKILLS.includes(r.role) ? r.role : AUTHORED_SKILL[r.authored] || 'forager',
    health, morale: 55, trust: trustOf(r), st: { ret: b[0], brk: b[1], kee: b[2] }, base: b.slice(), sick: false, weak, gone: null, told: false, fading: false };
  if (r.authored === 'elias' && G.story?.eliasPromise === true) m.trust = clamp(m.trust + 10, 0, 100);   // she gave him her word
  r.role = m.skill;
  c.members.push(m);
  if (!quiet) c.joined++;
  return m;
}

/* ---------- reading the camp ---------- */

// The camp's leaning: everyone's stance added up, with Charon as one steady voice for keeping the camp.
const SHARE = { ret: 0, brk: 0, kee: 0 };
export function balance(c = G.camp) {
  SHARE.ret = SHARE.brk = 0; SHARE.kee = 1;
  if (c) for (const m of c.members) if (here(m)) { SHARE.ret += m.st.ret; SHARE.brk += m.st.brk; SHARE.kee += m.st.kee; }
  const n = SHARE.ret + SHARE.brk + SHARE.kee; SHARE.ret /= n; SHARE.brk /= n; SHARE.kee /= n;
  return SHARE;
}
export function lead(c = G.camp) { const s = balance(c); return s.brk > s.ret && s.brk > s.kee ? 'brk' : s.ret > s.kee ? 'ret' : 'kee'; }
export const avgMorale = (c = G.camp) => { let n = 0, t = 0; for (const m of c.members) if (here(m)) { n++; t += m.morale; } return n ? t / n : 60; };
const count = (c, skill) => { let n = 0; for (const m of c.members) if (able(m) && m.skill === skill) n++; return n; };
// What one day costs and brings, at the current ration (for the panel's "days left", and for dawn).
export function needPerDay(c = G.camp) {
  const eaters = headcount(c) + 1;                       // Iris eats too
  return eaters * RATION[c.ration] * Math.max(TUNE.cookMin, 1 - TUNE.cook * count(c, 'cook'));
}
export function yieldPerDay(c = G.camp) {
  let n = TUNE.base;
  for (const m of c.members) if (able(m)) n += (m.weak > 0 ? 0.5 : 1) * (m.skill === 'forager' ? TUNE.forage : TUNE.odd);
  return n;
}
// Days the crate lasts at this ration, counting what comes in. Infinity: it keeps up.
export function daysLeft(c = G.camp) {
  const short = needPerDay(c) - yieldPerDay(c);
  return short <= 0.01 ? Infinity : c.tins / short;
}
export const phase = (c = G.camp) => { const f = c ? c.t / DAY : 0.3; return f >= NIGHT || f < DAWN ? 3 : f >= DUSK ? 2 : f >= 0.35 ? 1 : 0; };
// How dark it is, 0 by day to 1 at night, eased over the evening and the dawn.
export function dark(c = G.camp) {
  if (!c || G.stage < 2) return 0;
  const f = c.t / DAY;
  if (f < DAWN) return 1 - f / DAWN;
  if (f < DUSK) return 0;
  if (f < NIGHT) return 0.55 * (f - DUSK) / (NIGHT - DUSK);
  return Math.min(1, 0.55 + (f - NIGHT) / 0.04 * 0.45);
}
export const nextCouncil = (c = G.camp) => !c ? '' : c.queue.length ? 'waiting for you at the lamp'
  : !c.asked.two ? 'after the second rescue' : !c.asked.four ? 'after the fourth' : !c.asked.warden && G.stage < 5 ? 'before the Warden' : 'if spirits break';

// Iris in the Hall, on her own feet, with nothing else going on: the only time a camp consequence may start, be
// heard or run its clock. Never in a fight, never while the Warden is loose (stage 5), never behind a scene.
export const inHall = () => G.realm === 'real' && G.control === 'wren' && !G.watch;
const calm = () => inHall() && G.stage !== 5 && !G.dialog && !G.help && !G.code && !G.fade && !G.over && !(hall.daze > 1.5) && !(hall.seen > 0);
// The same, less strict: an event already under way keeps running through a passing daze or a Drone's look.
const present = () => inHall() && G.stage !== 5 && !G.dialog && !G.help && !G.code && !G.over && !G.fade;

/* ---------- the clock ---------- */

// What the camp needs of Iris right now, shown in place of the story's objective while she is in the Hall.
const goal = text => { G.campGoal = text; };

export function updateCamp(dt) {
  const c = G.camp;
  if (!c || G.stage < 2 || G.over || !(dt > 0)) return;
  c.acc += dt;
  if (c.acc < STEP) return;
  const step = Math.min(c.acc, 2); c.acc = 0;
  tick(c, step);
}

export function tick(c, dt) {
  const f0 = c.t / DAY;
  c.t += dt;
  const f = c.t / DAY;
  if (f0 < 0.5 && f >= 0.5) forage(c);
  if (c.t >= DAY) { c.t -= DAY; dawn(c); }
  if (c.raidIn != null && !(c.bay > 0)) c.raidIn -= dt / DAY;
  for (const m of c.members) { const r = res(m); if (r) r.idle = !!(m.gone || m.sick || m.fading); }
  // The Warden is loose or gone: a meeting meant for before it is no longer owed (it is not asked after the fact).
  if (G.stage >= 5 && c.queue.includes('warden')) c.queue = c.queue.filter(w => w !== 'warden');
  if (c.held.length && calm()) settle(c);
  if (c.ev) runEvent(c, dt);
  else if (calm()) startEvents(c, f);
  if (inHall() && G.stage !== 5 && c.news.length && !G.dialog) { for (const n of c.news.splice(0, 3)) feed(newsLine(n), n[0] === 'hungry' || n[0] === 'sick' ? 'warn' : 'info'); }
  if (!inHall()) { c.metVisit = false; c.inHall = false; }        // out of the Hall: the next visit may hold a meeting
  else if (!c.inHall) { c.inHall = true; c.visits = (c.visits || 0) + 1; }
  relay(c);
  goal(c.ev && G.realm === 'real' ? fill(c.ev.goal, c.ev) + '  ' + Math.ceil(c.ev.t) + 's' : meetingDue(c) && inHall() && G.stage !== 5 ? C.MEETING_DUE : '');
}

// A meeting may be held now: one is waiting, the story is at step 4 or later, and none has been held yet this visit
// to the Hall (Batch H: two meetings back to back at the lamp were one too many).
export const meetingDue = (c = G.camp) => !!c && c.queue.length > 0 && G.stage >= 4 && !c.metVisit;
// Max has told her in the City that the camp wants her at a meeting, and it is still waiting (the objective keeps it:
// src/story.js MEETING_TAIL; Batch I).
export const meetingCalled = (c = G.camp) => meetingDue(c) && !!c.relayed?.has('meet:' + (c.visits || 0));

// Batch H (camp and city were two worlds): Max passes on the camp's news while Iris is in the City, one short line at
// a time and at most one a minute, never over a fight, a defence, a set piece, a scene or a banner. Each piece of news
// is told once (c.relayed: by key, saved with the camp). What happens
// still waits for her in the Hall (settle): he only says it is coming.
export const RELAY_GAP = 60;
const relayCalm = () => G.realm === 'sim' && G.control === 'wren' && G.stage === 4 && !G.dialog && !G.fade && !G.over && !G.stand && !G.beat &&
  !G.registrar && !(G.banner && G.t - G.banner.t0 < 6) && !(G.player?.ko > 0) && !(G.tickLine && G.tickLine.until > G.t) &&
  !G.ushers.some(u => u.target === G.player && u.alive && !u.leaving && !u.dying);
// What there is to tell, most pressing first: [[key, line]].
export function campNews(c = G.camp) {
  const out = [];
  if (!c) return out;
  for (const h of c.held) {
    const m = c.members.find(x => x.id === h.id);
    if (!m || m.gone) continue;
    if (h.k === 'died') out.push(['died:' + m.id, fill(C.RELAY.died, { name: nameOf(m) })]);
    else if (h.k === 'inform') out.push(['inform:' + m.id, C.RELAY.inform]);
  }
  if (c.queue.length && !c.metVisit) out.push(['meet:' + (c.visits || 0), C.RELAY.meeting]);     // (once between visits)
  if (c.news.some(n => n[0] === 'hungry')) out.push(['hungry:' + c.day, C.RELAY.hungry]);
  const sick = c.members.find(m => here(m) && m.sick);
  if (sick) out.push(['sick:' + sick.id + ':' + c.day, fill(C.RELAY.sick, { name: nameOf(sick) })]);
  return out;
}
function relay(c) {
  if (!G.op?.unlocked || G.op.down > 0 || !(G.story?.metArgus || G.story?.maxNamed) || !relayCalm()) return;
  if (G.t - (c.relayT ?? -1e9) < RELAY_GAP) return;
  const said = c.relayed || (c.relayed = new Set()), n = campNews(c).find(x => !said.has(x[0]));
  if (n && tickSay(n[1], { key: 'camp', gap: RELAY_GAP, dur: 6, log: true })) { said.add(n[0]); c.relayT = G.t; }
}

// The foragers come back through the east door, halfway through the day.
function forage(c) {
  const y = yieldPerDay(c);
  c.tins += y; c.foraged = y;
  for (const m of c.members) if (able(m) && m.skill === 'forager' && roll(c) < TUNE.medicine * (m.weak > 0 ? 0.5 : 1)) { c.medicine++; news(c, 'medicine'); }
  const who = c.members.find(m => able(m) && m.skill === 'forager');
  if (who) news(c, 'forage', nameOf(who), tinWord(Math.floor(y)));
}
const tinWord = n => n === 1 ? 'one tin' : n + ' tins';

// A new day: everyone eats (or does not), the sick get better or worse, and people move.
export function dawn(c) {
  c.day++;
  const hunger = !G.bodyOff, a = active(c);
  news(c, 'day', c.day);
  // Food. With hunger switched off there is nothing to ration: everyone is fed (camp design §3).
  let e = 1;
  if (hunger) {
    const need = needPerDay(c);
    if (c.tins >= need) c.tins -= need;
    else { const fedPart = need > 0 ? c.tins / need : 1; c.tins = 0; e = fedPart; news(c, 'hungry'); }
    e *= RATION[c.ration];
  }
  c.fed = e; c.shared = 0;
  // What Iris's own portion actually took out of the crate today (a cook makes it cost less; a short crate, less again):
  // what goes back if she gives it away.
  c.cost = hunger ? e * Math.max(TUNE.cookMin, 1 - TUNE.cook * count(c, 'cook')) : 0;
  // Blankets: a fixer makes one a day from a cot cover. The sick get them first.
  for (const m of a) if (able(m) && m.skill === 'fixer' && c.blankets < a.length + 1) {
    const was = Math.floor(c.blankets); c.blankets += m.weak > 0 ? 0.5 : 1;
    if (Math.floor(c.blankets) > was) news(c, 'blanket', nameOf(m));
  }
  const warm = new Set(a.slice().sort((x, y) => (y.sick - x.sick) || (x.health - y.health)).slice(0, Math.floor(c.blankets)));
  // Medics treat the sick before anything else happens to them. With no medic who can work, Charon sits with the
  // sickest one, and a dose still helps in her hands (slower, and not certain), so a camp that is all sick can mend.
  let care = count(c, 'medic') * TUNE.medicHeals, charon = care ? 0 : 1;
  const sickNow = a.filter(m => m.sick && !m.fading).sort((x, y) => x.health - y.health);
  for (const m of sickNow) {
    let cured = false;
    if (care > 0) { care--; if (c.medicine > 0 && m.health < 40) { c.medicine--; cured = true; } else cured = roll(c) < TUNE.cure; }
    else if (charon > 0) {
      charon--;
      if (c.medicine > 0 && m.health < 40) { c.medicine--; m.health = Math.min(100, m.health + TUNE.doseHeal); cured = roll(c) < TUNE.doseAlone; }
      else cured = roll(c) < TUNE.charon;
    } else cured = (e >= 0.9 || !hunger) && roll(c) < TUNE.cureAlone;
    if (cured) { m.sick = false; m.health = Math.max(m.health, TUNE.wellAt); m.mend = true; news(c, 'well', nameOf(m)); }
  }
  const lost = c.hurt || 0; c.hurt = 0;
  for (const m of a) {
    if (m.fading) continue;                                     // already gone, in all but the telling
    const r = res(m);
    mood(m, hunger ? -10 + 13 * e : 1);
    m.health += hunger ? -14 + 22 * e : 6;
    if (!warm.has(m)) mood(m, -2);
    if (m.weak > 0 && (e >= 0.5 || !hunger)) { m.weak--; if (!m.weak) news(c, 'weak', nameOf(m)); }
    if (m.mend) m.mend = false;                                 // up this morning: not ill again the same day
    else if (!m.sick) {
      const risk = (hunger ? Math.max(0, 0.6 - e) * 0.6 : 0) + (warm.has(m) ? 0 : 0.06) + (m.health < 40 ? 0.15 : 0);
      if (roll(c) < risk) { m.sick = true; news(c, 'sick', nameOf(m)); }
    }
    if (m.sick) m.health -= TUNE.sickHit;
    m.health = clamp(m.health, 0, 100);
    if (m.health > 60) mood(m, 1); else if (m.health < 30) mood(m, -3);
    if (m.health <= 0) {
      if (protectedRes(r)) { m.health = 8; m.sick = true; }       // the six and Adrian never die (they fall ill, and stop working)
      else { m.health = 0; m.sick = true; m.fading = true; hold(c, 'died', m.id); continue; }   // told when Iris is here
    }
    drift(m, e, hunger, lost);
  }
  if (c.bay > 0) c.bay--;
  if (c.raidIn == null && headcount(c) >= 2) c.raidIn = TUNE.raidFirst;
  inform(c);
  // Spirits have broken: the camp calls a meeting (no more than one every two days, and never two waiting).
  if (headcount(c) && avgMorale(c) < 30 && (c.cool.crash ?? -9) <= c.day - 2 && !c.queue.length) { c.cool.crash = c.day; c.queue.push('crash'); }
  if (c.ev && !valid(c, c.ev)) cancel(c);                       // whoever it was about may not have lived the night
  checkpoint();
}

// A day moves people: hunger and losses make them angry or homesick, good days make them patient. Everyone also
// drifts back a little towards who they are.
function drift(m, e, hunger, lost) {
  if (m.morale < 40) push(m, 'ret', 0.06);
  if (hunger && e < 0.6) { push(m, 'ret', 0.04); push(m, 'brk', 0.03); }
  if (lost) push(m, 'brk', 0.06 * lost);
  if (m.morale > 65) push(m, 'kee', 0.05);
  const b = m.base;
  m.st.ret += (b[0] - m.st.ret) * 0.03; m.st.brk += (b[1] - m.st.brk) * 0.03; m.st.kee += (b[2] - m.st.kee) * 0.03; norm(m.st);
}
const distrust = (c, d) => { for (const m of c.members) if (here(m)) m.trust = clamp(m.trust - d, 0, 100); };
const everyone = (c, d, lean = null, k = 0) => { for (const m of c.members) if (here(m)) { mood(m, d); if (lean) push(m, lean, k); } };

// Someone who thinks little of Iris, and wants to go back in, may tell Lethe where the camp sleeps. It is decided at
// dawn and comes out when Iris is next in the Hall (settle).
function inform(c) {
  if ((c.cool.inform ?? -9) > c.day - 3 || c.bay > 0 || c.held.some(h => h.k === 'inform')) return;
  const m = c.members.filter(m => here(m) && m.trust < 30 && m.st.ret >= 0.45 && !m.told).sort((x, y) => x.trust - y.trust)[0];
  if (!m || roll(c) >= 0.5) return;
  c.cool.inform = c.day;
  hold(c, 'inform', m.id);
}

// What happened while she was away, kept until she can hear it.
function hold(c, k, id) { if (!c.held.some(h => h.k === k && h.id === id)) c.held.push({ k, id }); }
// Iris is in the Hall and nothing else is going on: what was decided while she was away happens now, in front of her.
function settle(c) {
  let any = false;
  while (c.held.length) {
    const h = c.held.shift(), m = c.members.find(x => x.id === h.id);
    if (!m || m.gone) continue;
    const r = res(m);
    if (h.k === 'died') {
      m.fading = false;
      if (protectedRes(r)) { m.health = Math.max(m.health, 8); continue; }
      m.gone = 'died'; c.hurt = (c.hurt || 0) + 1; left(c, nameOf(m)); any = true;
      feed(fill(C.DAWN.died, { name: nameOf(m) }), 'bad');
      if (r) { r.idle = true; silence(r); }
    } else if (h.k === 'inform') {
      if (m.fading) continue;
      m.told = true; any = true;
      c.raidIn = Math.min(c.raidIn ?? TUNE.raidFirst, 0.05); c.strong = true;
      feed(heardInform(c, m) ? C.INFORMER.heard : C.INFORMER.told, 'bad');      // (Max told her in the City: he says so, not it all again)
      if (memoryOf(m.id) === 'told') feed(TOLD_AGAIN(nameOf(m)), 'bad');     // they told on the street too (src/civic.js)
    }
  }
  if (c.ev && !valid(c, c.ev)) cancel(c);
  if (any) checkpoint();
}

// Max has already passed this informer's news on in the City (relay). (A save from before Batch I keyed it by the day
// he said it: a day on or after the one this informer was decided counts.)
function heardInform(c, m) {
  const said = c.relayed;
  if (!said) return false;
  if (said.has('inform:' + m.id)) return true;
  for (const k of said) { const d = /^inform:(\d+)$/.exec(k); if (d && Number(d[1]) >= (c.cool.inform ?? Infinity)) return true; }
  return false;
}
// A person who died out here: their line is silent, and Lethe and the end screen will remember the name.
function silence(r) { emit('silent', r); }
const left = (c, name) => { c.left.push(name); if (c.left.length > 8) c.left.shift(); };
// The camp's news, kept as [key, name or number, count] until Iris is in the Hall to hear it.
const NEWS = ['day', 'hungry', 'sick', 'well', 'weak', 'blanket', 'forage', 'medicine'];
function news(c, k, a = null, b = null) { c.news.push(b != null ? [k, a, b] : a != null ? [k, a] : [k]); if (c.news.length > 8) c.news.shift(); }
const newsLine = n => fill(C.DAWN[n[0]] || '', n[0] === 'day' ? { day: n[1] } : { name: n[1], n: n[2] });
export function fill(s, o = {}) {
  const c = G.camp;
  return String(s).replace(/\{(\w+)\}/g, (all, k) => o[k] != null ? o[k] : k === 'day' && c ? c.day : all);
}

/* ---------- joining, and the triggers ---------- */

// The meeting before the Warden is called on the Warden's own gate, one step short: everyone needed but one is out
// (with the full six, five of them out). Unnamed rescues alone never call it.
export function wardenNear() {
  if (G.stage !== 4) return false;
  let named = 0; for (const r of G.freed) if (r.authored) named++;
  return G.freed.length >= G.goal - 1 && named >= (G.goal < 6 ? 0 : 5);
}

// Everyone who walks out joins the camp. Rescues lift everyone; the second, the fourth and the one before the Warden
// call a meeting.
export function joined(r) {
  const c = G.camp;
  if (!c || !r || r.kin) return;
  // Walked out again after Lethe took them back: the old record goes, a new one starts.
  c.members = c.members.filter(m => m.id !== r.id || m.gone === 'died');
  c.held = c.held.filter(h => h.id !== r.id);
  const m = addMember(r);
  if (!m) return;
  carry(m);
  everyone(c, 6, 'kee', 0.04);
  for (const o of c.members) if (here(o)) o.trust = clamp(o.trust + 3, 0, 100);
  const n = c.joined;
  if (n === 2) ask(c, 'two');
  if (n === 4) ask(c, 'four');
  if (wardenNear()) ask(c, 'warden');
  if (c.raidIn == null && headcount(c) >= 2) c.raidIn = TUNE.raidFirst;
}
// A newer head count takes the place of an older one not yet held (the fourth rescue's meeting still includes the
// tins), so Iris never comes back to the second's and the fourth's stacked at the lamp; and only one is held a visit
// (meetingDue). The Warden's stays apart: it lapses when the Warden comes, and what was owed before it is not lost.
function ask(c, why) {
  if (c.asked[why]) return;
  c.asked[why] = 1;
  if (why === 'four') c.queue = c.queue.filter(w => w !== 'two');
  c.queue.push(why);
}
// What Control's paper made of someone on the street (src/civic.js), carried into the camp once, by every real way of
// joining it (walking out, the council waking the old man): Iris stood up for them, and they trust her more and lean to
// looking after people; or they were paid for telling, and they trust her a little less and lean to going back. Never
// twice for one person, and never on a Continue (which rebuilds members without joining them).
function carry(m) {
  const debt = hallDebt(m.id);
  if (debt === 'stood') { m.trust = clamp(m.trust + 10, 0, 100); push(m, 'kee', 0.08); }
  else if (debt === 'told') { m.trust = clamp(m.trust - 6, 0, 100); push(m, 'ret', 0.06); }
}

// Lethe took someone back into the city (a Drone, or Lethe playing Iris while she rested): the one place that keeps
// the street and the camp in step (src/agents.js takeBackOne says so on the bus).
function reclaimed(r) {
  const c = G.camp;
  if (!c || !r) return;
  const m = c.members.find(x => x.id === r.id && x.gone !== 'died');
  r.idle = false; r.under = false;
  if (!m) return;
  if (c.ev && c.ev.id === m.id) cancel(c);
  c.held = c.held.filter(h => h.id !== m.id);
  if (!m.gone || m.gone === 'back') left(c, nameOf(m));
  m.gone = 'taken';
  c.members = c.members.filter(x => x !== m);
}

/* ---------- the council (§5) ---------- */

// Who can speak: Charon always, Argus at his desk, and everyone out here by their authored id ('*' for anyone else).
// lamp: only those sitting at the lamp right now (the camp's own talk); a meeting gathers everyone who can stand.
const VOICES = { by: new Map(), anyone: [] };
function voices(lamp = false) {
  const by = VOICES.by, anyone = VOICES.anyone;
  by.clear(); anyone.length = 0; by.set('charon', Nm.ruth);
  if (G.op.unlocked && !(G.op.down > 0)) by.set('argus', Nm.max);
  const c = G.camp;
  if (lamp) campSpots(c);
  for (const m of c.members) {
    if (!here(m) || (lamp && !atLamp(m))) continue;
    const r = res(m);
    if (r?.authored) by.set(r.authored, r.name); else anyone.push(nameOf(m));
  }
  // Anyone out here who is not in the camp's book (Adrian) sits at the lamp too.
  for (const r of G.freed) if (!(lamp ? members.has(r.id) : c.members.some(m => m.id === r.id))) { if (r.authored) by.set(r.authored, r.name); else if (r.name) anyone.push(r.name); }
  return VOICES;
}
const SITTING = new Set(['sit', 'stand', 'kneel']);
const atLamp = m => { const s = pool.get(m.id); return !!s && SITTING.has(s.pose) && !m.sick; };
// One line: the first take whose speaker is here. '*' is anyone out here who has not spoken in it yet.
function take(line, v, said, o) {
  for (const [id, text] of line) {
    if (id === '*') {
      const pool = v.anyone.length ? v.anyone : [...v.by.values()].filter(n => n !== Nm.ruth && n !== Nm.max);
      const who = pool.find(n => !said.has(n)) || pool[0];
      if (who) { said.add(who); return [who, fill(text, o)]; }
      continue;
    }
    if (v.by.has(id)) { said.add(v.by.get(id)); return [v.by.get(id), fill(text, o)]; }
  }
  return null;
}
export const linesOf = (list, o = {}) => { const v = voices(), said = new Set(); return list.map(l => take(l, v, said, o)).filter(Boolean); };
// Who is sitting at the lamp now, by name and by authored id (the Hall's own chatter asks, only when it is due).
export function lampVoices(c = G.camp) { return c ? voices(true) : null; }

// The issue a meeting settles. Each trigger has its own preference; one already settled is not asked again
// (the tins can always be asked again).
const eligible = {
  rations: () => true,
  oldman: c => !c.done.oldman && !!oldMan(c),
  raid: c => !c.done.raid && !!byAuthored('elias'),
  ines: c => !c.done.ines && !!byAuthored('ines'),
  console: c => !c.done.console && G.op.unlocked,
};
const ORDER = { two: ['rations'], four: ['raid', 'ines', 'oldman', 'rations'], warden: ['console', 'oldman', 'ines', 'rations'], crash: ['ines', 'oldman', 'raid', 'rations'] };
export const pickIssue = (c, why) => (ORDER[why] || ORDER.crash).find(k => eligible[k](c)) || 'rations';
const byAuthored = id => { const c = G.camp; return c.members.find(m => here(m) && res(m)?.authored === id) || null; };

// The old man: an unnamed sleeper still on his cot, the same one every time he is asked about. Only someone the
// street knows by a man's name is taken for him; with none left asleep, the issue is not raised.
const MEN = new Set(['Bram', 'Dario', 'Oskar', 'Hamid', 'Felix', 'Ravi', 'Idris', 'Colm', 'Teo', 'Viktor', 'Hugo', 'Zane']);      // the old man: plain residents only (src/street.js MEN adds the named men)
const sleeping = r => !!r && r.alive && !r.dying && !r.out && !r.awake && !r.dazed && !r.bot && !r.kin && !r.authored;
function oldMan(c) {
  const man = r => sleeping(r) && MEN.has(r.name);
  if (c.oldman) { const r = G.byId.get(c.oldman); if (man(r)) return r; }
  for (const cot of hall.cots) if (man(cot.res)) { c.oldman = cot.res.id; return cot.res; }
  return null;
}
const cotOf = r => { const k = cotFor(r); return k ? hall.cots.indexOf(k) + 1 : 0; };

// The words of a meeting: who called it, the argument, the options (and abstaining).
export function meeting(c = G.camp) {
  const why = c.queue[0], key = pickIssue(c, why), I = C.ISSUES[key], man = key === 'oldman' ? oldMan(c) : null;
  const lied = key === 'ines' && G.story?.inesLie === true;
  const o = { tins: tinWord(Math.floor(c.tins)), mouths: headcount(c) + 1 + ' of us', days: daysWord(c.tins / Math.max(0.01, (headcount(c) + 1))), name: man?.name, cot: man ? cotOf(man) : '' };
  const lines = [[Nm.ruth, C.called(why, headcount(c))], ...linesOf(lied ? I.liedLines : I.lines, o)];
  const options = (lied ? [I.options[0], I.liedStay] : I.options).map(x => ({ key: x.key, label: fill(x.label, o) }));
  return { why, key, title: fill(I.title, o), lines, options };
}
const daysWord = d => d >= 10 ? 'more than a week' : d < 1 ? 'not even a day' : Math.floor(d) === 1 ? 'one day' : Math.floor(d) + ' days';
// Every answer an issue can have (a save's last vote is checked against these).
const answers = key => { const I = C.ISSUES[key]; return I ? [...I.options, ...(I.liedStay ? [I.liedStay] : [])].map(x => x.key) : []; };

// The camp decides (Iris's choice, or with her abstaining, whatever its leaning wants). Returns the closing line.
export function decide(c, key, pick) {
  const I = C.ISSUES[key], lied = key === 'ines' && G.story?.inesLie === true;
  const opts = lied ? [I.options[0], I.liedStay] : I.options;
  const want = lean => (opts.find(x => x.lean === lean) || opts.find(x => x.lean === 'kee') || opts[0]).key;
  const abstained = pick == null;
  if (abstained) pick = want(lead(c));
  const opt = opts.find(x => x.key === pick) || opts[0];
  // Votes: those who wanted this are heard; the rest lost one.
  for (const m of c.members) if (here(m)) { const won = want(leanOf(m)) === opt.key; mood(m, won ? 2 : -3); m.trust = clamp(m.trust + (won ? 1 : -3), 0, 100); push(m, opt.lean, 0.04); }
  c.done[key] = opt.key;
  let out = typeof opt.out === 'string' ? opt.out : opt.out.ok, o = {}, ok = true;
  if (c.queue.length) c.queue.shift();
  if (key === 'rations') {
    c.ration = opt.key;
    everyone(c, opt.key === 'full' ? 4 : opt.key === 'quarter' ? -4 : 0);
  } else if (key === 'oldman') {
    const man = oldMan(c);
    if (opt.key === 'wake' && man) {
      const medic = count(c, 'medic') > 0, dose = c.medicine > 0;
      if (dose) c.medicine--;
      if (roll(c) < 0.35 + (medic ? 0.45 : 0) + (dose ? 0.15 : 0)) {
        restoreFreed(man, 'forager');
        const om = addMember(man, { quiet: true, weak: 5, health: 30 });
        if (om) carry(om);
        everyone(c, 5, 'brk', 0.04);
      } else {
        out = opt.out.bad; ok = false; man.alive = false; man.dying = 0; man.hp = 0; silence(man);
        left(c, man.name); everyone(c, -6, 'ret', 0.04);
      }
    } else everyone(c, 1, 'kee', 0.02);
  } else if (key === 'raid') {
    if (opt.key === 'go') {
      if (roll(c) < Math.min(0.9, 0.5 + 0.15 * count(c, 'fighter'))) {
        c.bay = 3; c.raidIn = Math.max(c.raidIn ?? 0, 3);
        if (hall.wardens.length > 1) hall.wardens.length = 1;
        everyone(c, 6, 'brk', 0.05);
      } else {
        ok = false;
        const v = victim(c, []);
        if (v && !protectedRes(res(v))) { o.who = nameOf(v); out = fill(opt.out.bad, o); takeBack(c, v); }
        else { const e = byAuthored('elias'); if (e) { e.health = clamp(e.health - 35, 8, 100); e.sick = true; } out = opt.out.hurt; }
        everyone(c, -8, 'ret', 0.06);
      }
    } else everyone(c, 0, 'kee', 0.02);
  } else if (key === 'ines') {
    const ines = byAuthored('ines');
    if (opt.key === 'go' && ines) { goBack(c, ines); for (const m of c.members) if (here(m)) mood(m, m.st.ret > 0.4 ? 3 : -3); }
    else if (ines) {
      if (lied) { mood(ines, -5); ines.trust = clamp(ines.trust - 25, 0, 100); }
      else { mood(ines, 8); ines.trust = clamp(ines.trust + 5, 0, 100); }
      push(ines, 'kee', 0.15);
    }
  } else if (key === 'console') {
    c.watch = opt.key;
    applyWatch(c);
    if (opt.key === 'street') { G.op.slack = Math.min(G.op.slackMax, G.op.slack + 30); if (c.raidIn != null) c.raidIn = Math.max(0, c.raidIn - 1); }
  }
  c.last = { issue: key, pick: opt.key, ok, day: c.day };          // what was chosen, and how it went
  checkpoint();
  return abstained ? C.ABSTAINED + ' ' + fill(out, o) : fill(out, o);
}
// Argus watching the street gives him thirty more slack for good. Kept in step with the camp's record, so it comes
// back on Continue and is never given twice (src/weft_host.js adds the loom's own upgrade on top).
export function applyWatch(c = G.camp) {
  const op = G.op;
  if (!op) return;
  const want = !!c && c.watch === 'street';
  if (want && !op.streetBonus) { op.slackMax = (op.slackMax || 100) + 30; op.streetBonus = true; }
  else if (!want && op.streetBonus) { op.slackMax = Math.max(100, op.slackMax - 30); op.streetBonus = false; op.slack = Math.min(op.slack, op.slackMax); }
}

// The meeting itself: a locked scene at the lamp, never on a timer. One closing line, then back to the Hall.
export function startCouncil() {
  const c = G.camp;
  if (!meetingDue(c) || G.dialog) return false;
  c.metVisit = true;                                // one meeting a visit: the next waits until she has been out
  const mt = meeting(c), sub = fill(C.MEETING_SUB) + ' · ' + mt.title.toLowerCase();
  const close = text => { G.dialog = null; scene([['The camp', text, sub]], null, { locked: true }); sfx('ui'); };
  scene(mt.lines.map(l => [l[0], l[1], sub]), null, { locked: true,
    options: [...mt.options.map(x => ({ label: x.label, fn() { close(decide(c, mt.key, x.key)); } })), { label: C.ABSTAIN, fn() { close(decide(c, mt.key, null)); } }] });
  G.dialog.council = mt.key;
  return true;
}

/* ---------- the consequences (§6) ---------- */

function victim(c, not) {
  const a = c.members.filter(m => here(m) && !not.includes(m));
  return a.find(m => !protectedRes(res(m)) && m.skill !== 'fighter') || a.find(m => !protectedRes(res(m))) || a[0] || null;
}
// Taken back by a Drone: back on the cot and back in the city, a stand-in gone. They can be woken again.
function takeBack(c, m) {
  const r = res(m);
  if (r && G.freed.includes(r)) takeBackOne(r);                 // the bus brings it back here (reclaimed)
  if (c.members.includes(m)) { if (r) reclaimed(r); else { m.gone = 'taken'; c.members = c.members.filter(x => x !== m); } }
}
// Gone back in of their own accord: lying on their cot again, lost to the camp. They walked out once, and that still
// counts for the story (nobody has to undo a choice to finish it).
function goBack(c, m) { m.gone = 'back'; left(c, nameOf(m)); const r = res(m); if (r) { r.idle = true; r.under = true; } }

// Is the event still about someone who can be in it? Checked after every dawn, before it resolves and before Iris
// talks to them. A raid whose mark is gone turns on someone else, or on nobody.
function valid(c, ev) {
  if (!ev) return false;
  const m = c.members.find(x => x.id === ev.id), ok = m && here(m) && res(m);
  if (ev.kind === 'raid') {
    if (ok) return true;
    const v = victim(c, []);
    if (!v || !res(v)) return false;
    ev.id = v.id; if (G.raid?.camp) G.raid.who = res(v);
    return true;
  }
  if (!ok || m.sick || !hall.cots[ev.cot - 1]) return false;
  if (ev.kind === 'back') return cotOf(res(m)) === ev.cot;
  return sleeping(G.byId.get(ev.sleeper));
}
// Called off: nobody is hurt by it, and nothing is said.
function cancel(c) {
  const ev = c.ev;
  c.ev = null;
  if (ev && ev.kind === 'raid') { if (G.raid?.camp) G.raid = null; c.raidIn = TUNE.raidEvery; }
  goal('');
}

function startEvents(c, f) {
  if (G.stage < 4 || !headcount(c)) return;
  // A Drone raid, when one is due (sooner and stronger if someone has told Lethe).
  if (c.raidIn != null && c.raidIn <= 0 && !(c.bay > 0)) {
    const v = victim(c, []), w = c.strong ? 2 : 1;
    if (!v || !res(v)) { c.raidIn = TUNE.raidEvery; return; }
    const r = res(v), t = (c.strong ? TUNE.raidStrongT : TUNE.raidT) + (c.watch === 'hall' ? 8 : 0);
    c.ev = { kind: 'raid', id: v.id, t, n: w, goal: C.RAID.goal };
    // One countdown for everyone: the camp, the Hall's prompt and Argus's loom (!stall) all read and move G.raid.t.
    G.raid = { t, who: r, warned: true, camp: true };
    feed(c.strong ? C.RAID.strong : C.RAID.start, 'bad'); sfx('glitch');
    emit('raid', r);                                             // the loom's `on raid` threads hear it once
    return;
  }
  const ld = lead(c), mo = avgMorale(c);
  // At night, when the camp is low and the Returners lead, someone gets up and goes back to their cot.
  if (f >= NIGHT && ld === 'ret' && mo < 40 && (c.cool.back ?? -9) <= c.day - 2) {
    c.cool.back = c.day;
    const m = c.members.filter(m => here(m) && !m.sick && leanOf(m) === 'ret').sort((x, y) => x.morale - y.morale)[0];
    const r = m && res(m), cot = r ? cotOf(r) : 0;
    if (cot) { c.ev = { kind: 'back', id: m.id, t: TUNE.backT, total: TUNE.backT, cot, goal: C.BACK.goal, name: nameOf(m) }; feed(fill(C.BACK.start, c.ev), 'warn'); sfx('glitch'); }
    return;
  }
  // By day, when the Breakers lead and patience is thin, someone goes to pull a sleeper's line by hand.
  if (f >= 0.25 && f < NIGHT && ld === 'brk' && mo < 55 && (c.cool.reckless ?? -9) <= c.day - 2) {
    c.cool.reckless = c.day;
    const m = c.members.filter(m => here(m) && !m.sick && leanOf(m) === 'brk').sort((x, y) => (res(y)?.authored === 'elias') - (res(x)?.authored === 'elias') || x.morale - y.morale)[0];
    const sl = hall.cots.map((k, i) => [k, i]).filter(([k]) => sleeping(k.res)).sort((a, b) => Math.hypot(a[0].x - hall.camp.x, a[0].y - hall.camp.y) - Math.hypot(b[0].x - hall.camp.x, b[0].y - hall.camp.y))[0];
    if (m && sl && res(m)) { c.ev = { kind: 'reckless', id: m.id, t: TUNE.recklessT, total: TUNE.recklessT, cot: sl[1] + 1, sleeper: sl[0].res.id, goal: C.RECKLESS.goal, name: nameOf(m) }; feed(fill(C.RECKLESS.start, c.ev), 'warn'); sfx('glitch'); }
  }
}

// An event runs only while Iris is in the Hall to see it. She leaves (the street, Argus's chair, a scene, the menu, the
// Warden): it waits, its clock stopped, and picks up where it was when she is back. It never ends behind her back.
function runEvent(c, dt) {
  const ev = c.ev;
  if (!valid(c, ev)) { cancel(c); return; }
  if (!present()) return;
  if (ev.kind === 'raid' && G.raid?.camp) { G.raid.t = Math.max(0, G.raid.t - dt); ev.t = G.raid.t; }
  else ev.t -= dt;
  if (ev.t <= 0) endEvent(c, ev.kind === 'raid' && hall.lampOff > 0);
}

// How an event ends. ok: Iris got there in time (or the lamp was out when the Drone came).
export function endEvent(c, ok) {
  const ev = c.ev;
  if (!ev) return;
  if (!valid(c, ev)) { cancel(c); return; }
  c.ev = null;
  const m = c.members.find(x => x.id === ev.id), o = { name: ev.name || (m && nameOf(m)), skill: m ? m.skill : 'friend', cot: ev.cot };
  const say = (line, tone) => feed(line, tone);
  if (ev.kind === 'raid') {
    if (G.raid?.camp) G.raid = null;
    c.strong = false; c.raidIn = TUNE.raidEvery + 0.5 * count(c, 'lookout');
    if (ok || hall.lampOff > 0) { say(C.RAID.safe, 'good'); everyone(c, 3, 'kee', 0.03); return checkpoint(); }
    const taken = [];
    for (let i = 0; i < (ev.n || 1); i++) {
      const v = i === 0 && m ? m : victim(c, taken);
      if (!v) break;
      taken.push(v);
      if (protectedRes(res(v))) { v.health = clamp(v.health - 35, 8, 100); v.sick = true; say(fill(C.RAID.hurt, { name: nameOf(v) }), 'bad'); }
      else { say(fill(C.RAID.taken, { name: nameOf(v), skill: v.skill }), 'bad'); takeBack(c, v); }
    }
    G.stutter = Math.max(G.stutter || 0, 0.6); sfx('ko');
    everyone(c, -8, 'brk', 0.08); distrust(c, 5);
  } else if (ev.kind === 'back') {
    if (!ok && m) { goBack(c, m); say(fill(C.BACK.lost, o), 'bad'); everyone(c, -4, 'ret', 0.03); }
  } else if (ev.kind === 'reckless') {
    if (!ok) {
      const r = G.byId.get(ev.sleeper);
      if (sleeping(r)) { r.alive = false; r.dying = 0; r.hp = 0; silence(r); left(c, r.name); }
      say(fill(C.RECKLESS.lost, o), 'bad'); everyone(c, -8, 'brk', 0.05); distrust(c, 5);
      if (m) mood(m, -10);
    }
  }
  checkpoint();
}

// Iris reached them in time: a short scene at the cot. The one at the cot speaks: their own line if they have one,
// anyone's if not. There is always at least one page.
export function talkEvent() {
  const c = G.camp, ev = c && c.ev;
  if (!ev || ev.kind === 'raid') return false;
  if (!valid(c, ev)) { cancel(c); return false; }
  const m = c.members.find(x => x.id === ev.id), r = res(m), sl = ev.sleeper ? G.byId.get(ev.sleeper) : null;
  const o = { name: ev.name, cot: ev.cot, skill: m.skill, sleeper: sl ? sl.name : 'they' };
  const sub = ev.kind === 'back' ? 'cot ' + ev.cot + ' · in the dark' : 'cot ' + ev.cot + ' · a bar in hand';
  const lines = [];
  for (const l of ev.kind === 'back' ? C.BACK.lines : C.RECKLESS.lines) {
    const t = l.find(x => x[0] === r?.authored) || l.find(x => x[0] === '*');
    if (t) lines.push([ev.name, fill(t[1], o), sub]);
  }
  if (!lines.length) lines.push([ev.name, '…', sub]);
  const done = (text, tone) => { G.dialog = null; feed(text, tone); };
  ev.t = Math.max(ev.t, 1); ev.met = true;                         // the clock stops while they talk, and they are there
  if (ev.kind === 'back') {
    scene(lines, null, { locked: true, options: [
      { label: C.BACK.stay, fn() { c.ev = null; mood(m, 10); m.trust = clamp(m.trust + 10, 0, 100); push(m, 'kee', 0.15); done(fill(C.BACK.stayed, o), 'good'); checkpoint(); } },
      { label: C.BACK.go, fn() { c.ev = null; goBack(c, m); everyone(c, 1, 'ret', 0.02); done(fill(C.BACK.let, o), 'warn'); checkpoint(); } },
    ] });
  } else {
    scene(lines, null, { locked: true, options: [
      { label: C.RECKLESS.stop, fn() { c.ev = null; mood(m, -4); push(m, 'kee', 0.1); m.trust = clamp(m.trust + 4, 0, 100); done(fill(C.RECKLESS.stopped, o), 'good'); checkpoint(); } },
    ] });
  }
  return true;
}
// Where the event wants Iris (for the marker and the prompt).
export function eventSpot(c = G.camp) {
  const ev = c && c.ev;
  if (!ev) return null;
  if (ev.kind === 'raid') return hall.camp;
  return hall.cots[ev.cot - 1] || null;
}

/* ---------- the lamp: Iris's own part in it ---------- */

export const canSit = (c = G.camp) => !!c && G.stage >= 4 && headcount(c) > 0 && phase(c) === 2 && c.sat !== c.day;
export function sitAtLamp() {
  const c = G.camp;
  if (!canSit(c)) return false;
  c.sat = c.day; everyone(c, 3, 'kee', 0.03);
  for (const m of c.members) if (here(m)) m.trust = clamp(m.trust + 3, 0, 100);
  feed(C.LAMP.sat, 'good'); checkpoint();
  return true;
}
// Iris has one portion a day, like everyone, counted out at dawn. She can eat it, or give it back to the crate. Once.
const portionUsed = c => c.ate === c.day || c.shared === c.day;
export const canShare = (c = G.camp) => !!c && !G.bodyOff && G.stage >= 4 && headcount(c) > 0 && !portionUsed(c) && c.fed > 0.01 && G.player.body > 40;
export function shareRation() {
  const c = G.camp;
  if (!canShare(c)) return false;
  c.shared = c.day; c.tins += c.cost ?? c.fed;          // her portion, as much as it took out of the crate at dawn
  G.player.body = Math.max(0, G.player.body - 20);
  everyone(c, 2, 'kee', 0.02);
  for (const m of c.members) if (here(m)) m.trust = clamp(m.trust + 5, 0, 100);
  feed(C.LAMP.shared, 'good'); checkpoint();
  return true;
}
// Every way Iris is fed (the crate at the lamp, a locker tin, Argus carrying one to her cot, !feed on the loom) is her
// one portion for the day: a whole tin, a half or a quarter, less if the crate was short at dawn. It was counted out
// at dawn, so eating it takes nothing more from the crate. With hunger off there is nothing to eat. (Charon's first
// tin, in the scene where Iris first stands up, is not this: src/hall.js gives it on its own.)
export const canFeedIris = (c = G.camp) => !G.bodyOff && (!c || (!portionUsed(c) && c.fed > 0.01));
export function feedIris(c = G.camp) {
  if (!canFeedIris(c)) return 0;
  if (!c) return 45;
  c.ate = c.day;
  return 45 * c.fed;
}
// Why she cannot eat now, in a few words (for the prompt and for Argus's loom).
export const whyNotFed = (c = G.camp) => G.bodyOff ? 'hunger is off' : !c ? '' : c.shared === c.day ? 'she gave her portion away today' : c.ate === c.day ? 'she has had her portion today' : c.fed <= 0.01 ? 'the crate was empty at dawn' : '';
// Where Iris's own body settles with hunger on: the camp's ration, less any share she gave away, more with a medic.
export function bodyTarget(c = G.camp) {
  if (!c) return 90;
  return Math.min(95, 50 + 40 * c.fed - (c.shared === c.day ? 15 : 0) + (count(c, 'medic') ? 6 : 0));
}
export function settleBody(p, dt, c = G.camp) {
  const t = bodyTarget(c), medic = c && count(c, 'medic') > 0;
  if (p.body < t) p.body = Math.min(t, p.body + dt * (medic ? 0.3 : 0.18));
  else if (p.body > t) p.body = Math.max(t, p.body - dt * 0.03);
}
// Iris can ask the camp to think again about the tins, at the lamp, once a day: her call, and smaller feelings than a
// meeting's (she did not make them sit through it).
export const canReconsider = (c = G.camp) => !!c && !G.bodyOff && G.stage >= 4 && headcount(c) > 0 && c.recon !== c.day && !c.queue.length;
export function reconsider(pick) {
  const c = G.camp;
  if (!canReconsider(c) || !RATIONS.includes(pick)) return null;
  c.recon = c.day;
  const opt = C.ISSUES.rations.options.find(x => x.key === pick);
  if (pick !== c.ration) {
    for (const m of c.members) if (here(m)) { const won = leanOf(m) === opt.lean; mood(m, won ? 1 : -2); push(m, opt.lean, 0.02); }
    c.ration = pick;
  }
  checkpoint();
  return opt.out;
}
// How far the Drones see, from Argus's choice about his console.
export const droneScale = (c = G.camp) => !c ? 1 : c.watch === 'street' ? 1.15 : c.watch === 'hall' ? 0.9 : 1;
export const bayShut = (c = G.camp) => !!c && c.bay > 0;

// Reassigning someone's work (the camp panel): Bas could forage instead of fix.
export function assign(id, skill) {
  const c = G.camp, m = c && c.members.find(x => x.id === id);
  if (!m || m.gone || !SKILLS.includes(skill)) return false;
  m.skill = skill; const r = res(m); if (r) r.role = skill;
  checkpoint();
  return true;
}

// What Iris sees at the lamp: who is here, the crate, the sick, who is out.
const NUM = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const and = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
export function lampPage(c = G.camp) {
  const ph = phase(c), sick = active(c).filter(m => m.sick).map(nameOf), sp = campSpots(c), out = sp.filter(s => s.pose === 'away').map(s => nameOf(s.m));
  const here = sp.filter(s => ph === 3 ? s.pose === 'lie' && !s.m.sick : s.pose === 'sit').length, d = daysLeft(c), t = Math.floor(c.tins + 1e-6);
  const n = NUM[here] || String(here);
  const parts = [ph === 3 ? `${n} asleep in a row along the wall. ${Nm.ruth} keeps the lamp.` : here ? `${n} round the lamp, and ${Nm.ruth}.` : `${Nm.ruth} alone at the lamp. Everyone else is at work.`];
  parts.push(`${t === 1 ? 'One tin' : (NUM[t] || t) + ' tins'} in the crate` + (G.bodyOff ? '.' : `, ${C.RATION_NAME[c.ration].toLowerCase()} rations: ` + (d === Infinity ? 'the foragers are keeping up.' : d < 1 ? 'gone by morning.' : `enough for ${daysWord(d)}.`)));
  if (sick.length) parts.push(`${and(sick)} ${sick.length > 1 ? 'are' : 'is'} sick.`);
  if (out.length) parts.push(`${and(out)} ${out.length > 1 ? 'are' : 'is'} out past the east door.`);
  return parts.join(' ');
}
export function charonLine(c = G.camp) {
  if (!c || !headcount(c)) return C.CHARON.none;
  if (!G.bodyOff && (c.fed < 0.6 || c.tins < 1)) return C.CHARON.hungry;
  return C.CHARON[lead(c)];
}

/* ---------- the field notes' page ---------- */

// How the camp works, and how it stands: everyone by name, the crate, the leaning, the last vote.
export function campNotes(how) {
  const c = G.camp, a = active(c), d = daysLeft(c), sh = balance(c), pct = k => Math.round(sh[k] * 100) + '%';
  const rows = [['THE CAMP'],
    ['Day ' + c.day, `Out here time is real. A day is about eight minutes in the Hall. ${how}: who is out, what they do, how they are.`],
    ['Food', G.bodyOff ? 'Hunger is off (Settings › Play). Nobody goes hungry; the camp still argues and votes.' :
      `${Math.floor(c.tins + 1e-6)} tins, ${C.RATION_NAME[c.ration].toLowerCase()} rations: ` + (d === Infinity ? 'the foragers are keeping up.' : `about ${Math.max(0, Math.floor(d))} days left.`) + ' Foragers go out by the east door in the morning and come back at midday. You have one portion a day like everyone: eat it at the lamp, or give it back. You can ask the camp to think again about the rations there, once a day.'],
    ['Work', `Foragers bring tins. A lookout keeps Drones short-sighted. A fighter answers Iris\'s call. A fixer keeps ${poss(Nm.max)} console running and makes blankets. A medic treats the sick, and you; with no medic, ${Nm.ruth} sits with one of them each dawn. A cook makes the tins go further. Anyone can be moved to other work.`],
    ['The three', `"${C.STANCE_NAME.ret}" means everyone goes back in (${pct('ret')}). "${C.STANCE_NAME.brk}" means every line pulled now (${pct('brk')}). "${C.STANCE_NAME.kee}" means going slowly and looking after who is here (${pct('kee')}). How it leans decides any vote you abstain from, and what the camp does when you are not looking.`],
    ['Councils', 'After the second rescue, after the fourth, before the Warden, and when spirits break, the camp meets at the lamp. Join it there. Nothing waits on a clock.'],
    ['At night', 'Everyone sleeps by the west wall. Low spirits keep some awake: watch the cots. Whatever happens while you are away waits for you to come back.'],
  ];
  for (const m of a) rows.push([nameOf(m), C.SKILL_NAME[m.skill] + (m.fading ? ' · very ill' : m.sick ? ' · sick' : '') + (m.weak > 0 ? ' · still weak' : '') + ' · wants to ' + C.STANCE_NAME[leanOf(m)].toLowerCase()]);
  for (const m of c.members) if (m.gone) rows.push([nameOf(m), m.gone === 'back' ? 'went back under' : m.gone === 'died' ? 'the line went quiet' : 'taken back by a Drone']);
  return rows;
}
// Changes when anything on that page would.
export const campKey = () => { const c = G.camp; return c ? c.day + ',' + c.members.length + ',' + Math.floor(c.tins) + ',' + c.ration + ',' + lead(c) + ',' + G.bodyOff + c.members.map(m => m.skill[0] + (m.sick ? 1 : 0) + (m.fading ? 'f' : '') + (m.gone ? 'g' : '')).join('') : ''; };

/* ---------- talk at the lamp, from the camp's real state ---------- */

// The last vote, as the camp remembers it: the issue, the answer, and whether it went well.
function voteTalk(last) {
  const by = last && own(C.TALK.vote, last.issue) ? C.TALK.vote[last.issue] : null;
  if (!by) return null;
  const k = last.ok === false && own(by, last.pick + 'Bad') ? last.pick + 'Bad' : last.pick;
  return own(by, k) ? by[k] : null;
}
// Someone with a piece to say about Control's paper at the lamp (src/civic.js), once each: only in a quiet moment Iris
// is there for (in the Hall on her own feet, not on Max's feed, nothing else going on, close to the lamp). The pair
// carries who it is about (.about), and it counts as said only when it has been heard through (src/hall.js chatter
// calls debtHeard); the record of it is kept in the save (src/civic.js lampHeard).
export const lampQuiet = () => calm() && !!hall.camp && Math.hypot(hall.me.x - hall.camp.x, hall.me.y - hall.camp.y) < 300;
function debtTalk(c) {
  if (!lampQuiet()) return null;
  campSpots(c);
  for (const m of c.members) {
    if (!here(m) || !lampDue(m.id) || !atLamp(m)) continue;
    const k = memoryOf(m.id), name = nameOf(m);
    const out = CIVIC_HALL[k].map(([who, text]) => [who === '{name}' ? name : who, fill(text, { name })]);
    out.about = m.id;
    return out;
  }
  return null;
}
export const debtHeard = id => lampHeard(id);
export function talk(c = G.camp) {
  if (!c || phase(c) === 3) return null;
  const a = active(c), pool = [];
  if (!a.length) return null;
  const debt = debtTalk(c);
  if (debt) return debt;
  const add = (list, o) => { for (const t of list) pool.push([t, o]); };
  const sick = a.find(m => m.sick && !m.fading), away = a.find(m => able(m) && m.skill === 'forager');
  if (!G.bodyOff && (c.ration !== 'full' || c.tins < 2)) add(C.TALK.hungry, {});
  if (sick) add(C.TALK.sick, { sick: nameOf(sick) });
  if (c.left.length) add(C.TALK.left, { gone: c.left[c.left.length - 1] });
  const vt = c.last && c.day - c.last.day < 3 ? voteTalk(c.last) : null;
  if (vt) pool.push([vt, {}]);
  add(C.TALK[lead(c)], {});
  if (away && phase(c) < 2 && c.t / DAY > 0.12 && c.t / DAY < 0.46) add(C.TALK.away, { forager: nameOf(away) });
  if (!pool.length || roll(c) < 0.15) add(C.TALK.calm, {});
  const [pair, o] = pool[Math.floor(roll(c) * pool.length)];
  const v = voices(true), said = new Set(), one = take(pair[0], v, said, o), two = one && take(pair[1], v, said, o);
  return one && two && one[0] !== two[0] ? [one, two] : null;
}

/* ---------- where everyone is (both renderers ask, every frame) ---------- */

// The routine (§2): foragers out through the east door and back with tins, the lookout at the rail, the medic by the
// sick, everyone at the lamp in the evening and asleep in a row at night. A pure function of the clock, so nothing
// needs saving; the same objects are filled in every frame.
export const DOOR = { x: 1486, y: 645 },        // the east door, in the east wall (the Hall is 1500 wide)
  RAIL = { x: 330, y: 800 }, POST = { x: 258, y: 846 };
const OUT = [[130, 812], [300, 812], [1400, 812], [1420, 645], [DOOR.x, DOOR.y]];
const pool = new Map(), spots = [], sickList = [], walk = [[0, 0], [0, 800], [0, 0], [0, 0]];
const members = new Set();
// Each resident's cot, by id: built once for the Hall's cots (they never change hands) and rebuilt if the Hall is.
let cotMap = new Map(), cotSrc = null, cotLen = -1;
function cotFor(r) {
  if (!r) return null;
  if (cotSrc !== hall.cots || cotLen !== hall.cots.length) { cotMap = new Map(); for (const k of hall.cots) if (k.res) cotMap.set(k.res.id, k); cotSrc = hall.cots; cotLen = hall.cots.length; }
  const k = cotMap.get(r.id);
  return k && k.res === r ? k : null;
}
const spot = m => { let s = pool.get(m.id); if (!s) pool.set(m.id, s = { m, r: null, x: 0, y: 0, facing: 0, moving: false, pose: 'sit', carry: false, i: 0 }); s.m = m; return s; };
function along(path, k, s) {
  let len = 0; for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  let d = clamp(k, 0, 1) * len;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], l = Math.hypot(bx - ax, by - ay);
    if (d <= l || i === path.length - 1) { const u = l ? Math.min(1, d / l) : 0; s.x = ax + (bx - ax) * u; s.y = ay + (by - ay) * u; s.facing = Math.atan2(by - ay, bx - ax); return s; }
    d -= l;
  }
  return s;
}
export function campSpots(c = G.camp) {
  spots.length = 0; sickList.length = 0; members.clear();
  if (!c) return spots;
  const f = c.t / DAY, ph = phase(c), meet = meetingDue(c), cp = hall.camp, ev = c.ev;
  let row = 0, bay = 0;
  for (const m of c.members) {
    members.add(m.id);
    if (m.gone === 'died' || m.gone === 'taken') continue;
    const r = res(m); if (!r) continue;
    const s = spot(m); s.r = r; s.moving = false; s.carry = false; s.pose = 'sit';
    spots.push(s);
    if (m.gone === 'back') { const cot = cotFor(r); s.pose = 'cot'; if (cot) { s.x = cot.x; s.y = cot.y; } continue; }
    const to = ev && ev.id === m.id && ev.kind !== 'raid' ? hall.cots[ev.cot - 1] : null;
    if (to && !m.sick) {
      // Walking to the cot the event is about (their own, or the sleeper's): down the gap beside it, then over it.
      const k = ev.met ? 0.4 : 1 - ev.t / ev.total, side = to.x + 52;      // met: Iris is talking to them there
      walk[0][0] = cp.x + 40; walk[0][1] = cp.y - 20; walk[1][0] = side; walk[2][0] = side; walk[2][1] = to.y; walk[3][0] = to.x + 20; walk[3][1] = to.y;
      along(walk, k / 0.35, s);
      s.moving = k < 0.35; s.pose = s.moving ? 'walk' : ev.kind === 'back' && k > 0.5 ? 'cot' : 'stand';
      if (!s.moving) s.facing = Math.PI;
      continue;
    }
    if (m.sick) { s.pose = 'lie'; s.x = 214 + bay * 36; s.y = 872; s.facing = -Math.PI / 2; s.i = bay++; sickList.push(s); continue; }
    if (ph === 3 && !meet) { s.pose = 'lie'; s.x = 92; s.y = 652 - row * 30; s.facing = Math.PI; s.i = row++; continue; }
    if (ph === 0 || ph === 1) {
      if (!meet && m.skill === 'forager' && f >= 0.06 && f < 0.5) {
        if (f < 0.1) { along(OUT, (f - 0.06) / 0.04, s); s.pose = 'walk'; s.moving = true; continue; }
        if (f >= 0.46) { along(OUT, 1 - (f - 0.46) / 0.04, s); s.facing += Math.PI; s.pose = 'walk'; s.moving = true; s.carry = true; continue; }
        s.pose = 'away'; continue;
      }
      if (!meet && m.skill === 'lookout') { s.pose = 'stand'; s.x = RAIL.x; s.y = RAIL.y - 12; s.facing = -Math.PI / 2; continue; }
      if (!meet && m.skill === 'fighter') { s.pose = 'stand'; s.x = POST.x; s.y = POST.y; s.facing = -0.5; continue; }
      if (!meet && m.skill === 'cook') { s.pose = 'sit'; s.x = cp.x + 52; s.y = cp.y + 26; s.facing = -2.4; continue; }
    }
    s.pose = 'ring';
  }
  // Anyone out here who is not a camp member (Adrian) sits at the lamp.
  for (const r of G.freed) if (!members.has(r.id)) {
    let s = pool.get(r.id);
    if (!s) pool.set(r.id, s = { m: { id: r.id, skill: '', gone: null, sick: false }, r, x: 0, y: 0, facing: 0, moving: false, pose: 'ring', carry: false, i: 0 });
    s.r = r; s.pose = 'ring'; s.moving = false; spots.push(s);
  }
  // The medic kneels by whoever is sickest; the rest of the ring closes up round the lamp.
  const medic = sickList.length && spots.find(s => s.pose === 'ring' && s.m.skill === 'medic' && !s.m.sick);
  if (medic) { const t = sickList[0]; medic.pose = 'kneel'; medic.x = t.x + 4; medic.y = t.y - 26; medic.facing = Math.PI / 2; }
  let i = 0;
  for (const s of spots) if (s.pose === 'ring') {
    const a = i < 9 ? -1.5 + i * 0.62 : -1.3 + (i - 9) * 0.5, rad = i < 9 ? 34 : 56;
    s.x = cp.x + Math.cos(a) * rad; s.y = cp.y + Math.sin(a) * rad; s.facing = a + Math.PI; s.pose = 'sit'; i++;
  }
  return spots;
}
// What someone was doing the last time campSpots ran (the panel asks once per row, after one campSpots per frame).
export const poseOf = id => pool.get(id)?.pose || '';

/* ---------- saving ---------- */

const r2 = v => Math.round(v * 100) / 100;
const pct = v => Math.round(v * 100);
const EV = { raid: 'r', back: 'b', reckless: 'k' }, EV_OF = { r: 'raid', b: 'back', k: 'reckless' };
// The camp as plain data, compact (a checkpoint stays small). Members still here are short rows of numbers; anyone
// gone is just their id and how they went (their name comes back from the street's own record). The clock is cut
// down, never rounded up, so a save a moment before midday still has its forage to come.
//
// Compact on purpose (the whole checkpoint stays under 3000 characters with a full camp and a full street):
//   m     one word per member: id slot (2), skill (1), health, morale, trust, lean to return, lean to break (2 each),
//         flags (1), weak (1), first leans (2 + 2), all base 36; a member who has gone is the slot and 'd' or 'b'
//   news  'kind index' + what + '~' + how many, '|' between
//   anything still at its fresh-camp value is left out (cleanCamp reads a missing field as that value)
const b2 = v => Math.max(0, Math.min(1295, Math.round(v))).toString(36).padStart(2, '0');
const slotOf = id => (/^r\d{1,3}$/.test(id) ? +id.slice(1) : -1);
const plainNews = v => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length < 30 && !/[|~]/.test(v));
export function campSnapshot(c = G.camp) {
  if (!c) return null;
  const ev = c.ev;
  const words = c.members.map(m => {
    const i = slotOf(m.id);
    if (i < 0) return null;
    if (m.gone) return m.gone === 'died' || m.gone === 'back' ? b2(i) + m.gone[0] : null;
    return b2(i) + SKILLS.indexOf(m.skill).toString(36) + b2(m.health) + b2(m.morale) + b2(m.trust) + b2(pct(m.st.ret)) + b2(pct(m.st.brk))
      + ((m.sick ? 1 : 0) + (m.told ? 2 : 0)) + Math.min(35, m.weak | 0).toString(36) + b2(pct(m.base[0])) + b2(pct(m.base[1]));
  }).filter(Boolean);
  const news = c.news.filter(n => n.slice(1).every(plainNews)).map(n => NEWS.indexOf(n[0]) + (n[1] != null ? String(n[1]) : '') + (n[2] != null ? '~' + n[2] : ''));
  const out = {
    day: c.day, t: Math.floor(c.t * 100) / 100, tins: r2(c.tins), bl: r2(c.blankets), med: c.medicine, ration: c.ration, fed: r2(c.fed), sh: c.shared, sat: c.sat, ate: c.ate, rc: c.recon,
    j: c.joined, q: c.queue.slice(), asked: Object.keys(c.asked), done: { ...c.done }, last: c.last, om: c.oldman,
    raid: c.raidIn == null ? null : r2(c.raidIn), strong: c.strong ? 1 : 0, bay: c.bay, watch: c.watch, cool: { ...c.cool }, left: c.left.slice(-4), seed: c.seed,
    ev: ev ? [EV[ev.kind], ev.id, r2(ev.kind === 'raid' && G.raid?.camp ? G.raid.t : ev.t), ev.cot || 0, ev.sleeper || '', ev.n || 0, ev.total || 0, ev.met ? 1 : 0] : null,
    news: news.join('|'), held: c.held.map(h => [h.k === 'died' ? 'd' : 'i', h.id]), hurt: c.hurt || 0,
    m: words.join(' '),
    rl: c.relayed ? [...c.relayed].filter(k => typeof k === 'string' && k.length < 30).slice(-12) : [],      // the news Max has passed on (relay)
  };
  // Left out when it is what a missing field reads back as.
  const DEF = { day: 1, bl: 0, med: 0, ration: 'full', fed: 1, sh: 0, sat: 0, ate: 0, rc: 0, om: null, raid: null, strong: 0, bay: 0, watch: null, last: null, ev: null, news: '', hurt: 0, m: '' };
  for (const k in DEF) if (out[k] === DEF[k]) delete out[k];
  for (const k of ['q', 'asked', 'left', 'held', 'rl']) if (!out[k].length) delete out[k];
  for (const k of ['done', 'cool']) if (!Object.keys(out[k]).length) delete out[k];
  if (out.j === words.length) delete out.j;                // a missing count reads back as the number of rows
  if (c.cost != null && Math.abs(c.cost - c.fed) > 0.005) out.pc = r2(c.cost);     // Iris's portion's cost, when not her share
  return out;
}
// Read back field by field, against explicit lists (never by looking a key up on an object, so 'constructor' or
// '__proto__' in a save finds nothing). Anything unreadable is dropped; a save from before the camp has none.
export function cleanCamp(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const n = (v, lo, hi, def) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  const ids = /^r\d{1,3}$/, issues = Object.keys(C.ISSUES), whys = ['two', 'four', 'warden', 'crash'];
  const seen = new Set();
  // The compact words (see campSnapshot) read back as the rows an older save kept; either kind reads the same way.
  const p36 = v => parseInt(v, 36);
  const row = w => {
    const g = /^([0-9a-z]{2})([db])$/.exec(w);
    if (g) return ['r' + p36(g[1]), g[2]];
    const x = /^([0-9a-z]{2})([0-9a-z])([0-9a-z]{2})([0-9a-z]{2})([0-9a-z]{2})([0-9a-z]{2})([0-9a-z]{2})([0-3])([0-9a-z])([0-9a-z]{2})([0-9a-z]{2})$/.exec(w);
    return x ? ['r' + p36(x[1]), ...x.slice(2).map(p36)] : null;
  };
  const rows = typeof d.m === 'string' ? d.m.slice(0, 1200).split(' ').map(row).filter(Boolean) : d.m;
  const m = Array.isArray(rows) ? rows.filter(x => Array.isArray(x) && typeof x[0] === 'string' && ids.test(x[0]) && !seen.has(x[0]) && seen.add(x[0])).slice(0, 40).map(x => {
    if (x.length <= 2) {
      const gone = x[1] === 'd' ? 'died' : x[1] === 'b' ? 'back' : null;
      return gone ? { id: x[0], skill: 'forager', health: 0, morale: 50, trust: 50, st: { ret: 1 / 3, brk: 1 / 3, kee: 1 / 3 }, base: [1 / 3, 1 / 3, 1 / 3], sick: false, weak: 0, gone, told: false, fading: false } : null;
    }
    const ret = n(x[5], 1, 98, 33) / 100, brk = n(x[6], 1, 98, 33) / 100, st = norm({ ret, brk, kee: Math.max(0.01, 1 - ret - brk) });
    const b0 = n(x[9], 1, 98, Math.round(st.ret * 100)) / 100, b1 = n(x[10], 1, 98, Math.round(st.brk * 100)) / 100, b2 = Math.max(0.01, 1 - b0 - b1), bn = b0 + b1 + b2;
    const flags = n(x[7], 0, 3, 0) | 0;
    return { id: x[0], skill: SKILLS[n(x[1], 0, SKILLS.length - 1, 0) | 0], health: n(x[2], 0, 100, 70), morale: n(x[3], 0, 100, 55), trust: n(x[4], 0, 100, 50),
      st, base: [b0 / bn, b1 / bn, b2 / bn], sick: !!(flags & 1), weak: n(x[8], 0, 9, 0) | 0, gone: null, told: !!(flags & 2), fading: false };
  }).filter(Boolean) : [];
  const has = id => m.some(x => x.id === id && !x.gone);
  const done = {};
  if (d.done && typeof d.done === 'object') for (const k of issues) if (own(d.done, k) && answers(k).includes(d.done[k])) done[k] = d.done[k];
  const cool = {};
  if (d.cool && typeof d.cool === 'object') for (const k of ['crash', 'back', 'reckless', 'inform']) if (own(d.cool, k) && typeof d.cool[k] === 'number' && Number.isFinite(d.cool[k])) cool[k] = d.cool[k];
  const L = d.last;
  const last = L && typeof L === 'object' && issues.includes(L.issue) && answers(L.issue).includes(L.pick) ? { issue: L.issue, pick: L.pick, ok: L.ok !== false, day: n(L.day, 1, 1e4, 1) | 0 } : null;
  const newsOf = w => {
    const k = NEWS[+w[0]], rest = w.slice(1), cut = rest.indexOf('~'), a = cut < 0 ? rest : rest.slice(0, cut), b = cut < 0 ? null : rest.slice(cut + 1);
    if (!k || !/^\d$/.test(w[0])) return null;
    const one = v => (k === 'day' && /^\d+$/.test(v) ? +v : v);
    return b != null ? [k, one(a), b] : a ? [k, one(a)] : [k];
  };
  const NEWSOK = x => Array.isArray(x) && NEWS.includes(x[0]) && x.length <= 3 && x.slice(1).every(v => (typeof v === 'string' && v.length < 30) || (typeof v === 'number' && Number.isFinite(v)));
  const E = Array.isArray(d.ev) ? d.ev : null, kind = E && typeof E[0] === 'string' && own(EV_OF, E[0]) ? EV_OF[E[0]] : null;
  const ev = kind && typeof E[1] === 'string' && has(E[1]) ? { kind, id: E[1], t: n(E[2], 0, 60, 0), cot: n(E[3], 0, 99, 0) | 0, sleeper: typeof E[4] === 'string' && ids.test(E[4]) ? E[4] : '',
    n: n(E[5], 0, 2, 1) | 0, total: n(E[6], 0, 60, 0), met: !!E[7] } : null;
  if (ev && ev.kind !== 'raid' && !(ev.cot > 0 && ev.total > 0)) ev.kind = null;
  if (ev && ev.kind === 'reckless' && !ev.sleeper) ev.kind = null;
  const held = Array.isArray(d.held) ? d.held.filter(h => Array.isArray(h) && (h[0] === 'd' || h[0] === 'i') && typeof h[1] === 'string' && has(h[1])).slice(0, 40).map(h => ({ k: h[0] === 'd' ? 'died' : 'inform', id: h[1] })) : [];
  for (const h of held) if (h.k === 'died') { const x = m.find(y => y.id === h.id); x.fading = true; x.sick = true; x.health = 0; }
  return {
    day: n(d.day, 1, 1e4, 1) | 0, t: n(d.t, 0, DAY - 0.01, 0), acc: 0, tins: n(d.tins, 0, 999, TUNE.start), blankets: n(d.bl, 0, 99, 0), medicine: n(d.med, 0, 99, 0) | 0,
    ration: RATIONS.includes(d.ration) ? d.ration : 'full', fed: n(d.fed, 0, 1, 1), cost: n(d.pc, 0, 1, n(d.fed, 0, 1, 1)), shared: n(d.sh, 0, 1e4, 0) | 0, sat: n(d.sat, 0, 1e4, 0) | 0, ate: n(d.ate, 0, 1e4, 0) | 0, recon: n(d.rc, 0, 1e4, 0) | 0,
    members: m, joined: n(d.j, 0, 99, m.length) | 0,
    queue: Array.isArray(d.q) ? d.q.filter((w, i, a) => whys.includes(w) && a.indexOf(w) === i) : [], asked: Object.fromEntries((Array.isArray(d.asked) ? d.asked : []).filter(w => whys.includes(w)).map(w => [w, 1])),
    done, last, oldman: typeof d.om === 'string' && ids.test(d.om) ? d.om : null,
    raidIn: d.raid == null ? null : n(d.raid, -1, 30, TUNE.raidEvery), strong: !!d.strong, bay: n(d.bay, 0, 9, 0) | 0, watch: d.watch === 'street' || d.watch === 'hall' ? d.watch : null,
    ev: ev && ev.kind ? ev : null, held, cool, news: (typeof d.news === 'string' ? d.news.slice(0, 400).split('|').map(newsOf) : Array.isArray(d.news) ? d.news : []).filter(NEWSOK).slice(-8), hurt: n(d.hurt, 0, 40, 0) | 0,
    left: Array.isArray(d.left) ? d.left.filter(s => typeof s === 'string' && s.length < 30).slice(-4) : [], foraged: 0,
    seed: n(d.seed, 1, 4294967295, 1) >>> 0,
    ...(Array.isArray(d.rl) && d.rl.length ? { relayed: new Set(d.rl.filter(k => typeof k === 'string' && /^[a-z]+:[\w:]{1,24}$/.test(k)).slice(-12)) } : {}),
  };
}

/* ---------- starting, and carrying on ---------- */

let wired = false;
export function initCamp() {
  G.camp = freshCamp((Math.random() * 4294967295) >>> 0);
  G.campGoal = '';
  applyWatch(G.camp);
  G.on.portion = { why: () => whyNotFed(G.camp) || (canFeedIris(G.camp) ? '' : 'nothing to give her'), claim: () => feedIris(G.camp) };
  if (wired) return;
  wired = true;
  listen('out', a => joined(a));
  listen('taken', r => reclaimed(r));
}
// From a checkpoint, after the freed are back at the camp. An older save, with no camp in it, starts a fresh one at
// day one with everyone already out as members, at the work their story gives them (and no meetings owed from before).
export function resumeCamp(saved) {
  const c = saved ? cleanCamp(saved) : null;
  G.camp = c || freshCamp((Math.random() * 4294967295) >>> 0);
  G.campGoal = '';
  const k = G.camp;
  k.members = k.members.filter(m => { const r = G.byId.get(m.id); return r && (G.freed.includes(r) || m.gone === 'died' || m.gone === 'back'); });
  for (const m of k.members) {
    const r = res(m); m.name = r.name;
    // The six and Adrian never die: a save that says otherwise is wrong, and they are only very ill.
    if (m.gone === 'died' && protectedRes(r)) { m.gone = null; m.health = 8; m.sick = true; m.skill = AUTHORED_SKILL[r.authored] || 'forager'; m.base = (BASE[r.authored] || temperOf(r)).slice(); m.st = { ret: m.base[0], brk: m.base[1], kee: m.base[2] }; }
    if (G.freed.includes(r)) r.role = m.skill;
    r.idle = !!(m.gone || m.sick || m.fading); r.under = m.gone === 'back';
  }
  k.held = k.held.filter(h => k.members.some(m => m.id === h.id && !m.gone));
  for (const r of G.freed) if (!r.kin && !k.members.some(m => m.id === r.id)) addMember(r, { quiet: !!c, weak: 0, skill: c ? null : AUTHORED_SKILL[r.authored] || null });
  if (!c) { k.joined = headcount(k); for (const [why, at] of [['two', 2], ['four', 4]]) if (k.joined >= at) k.asked[why] = 1; if (wardenNear() || G.stage >= 5) k.asked.warden = 1; if (k.joined >= 2) k.raidIn = TUNE.raidFirst; }
  // An event that was under way goes on from where it was (a raid with its own countdown), if it still can.
  const ev = k.ev;
  if (ev) {
    const m = k.members.find(x => x.id === ev.id);
    if (m) { ev.name = nameOf(m); ev.goal = ev.kind === 'raid' ? C.RAID.goal : ev.kind === 'back' ? C.BACK.goal : C.RECKLESS.goal; }
    if (ev.kind === 'raid' && m) G.raid = { t: ev.t, who: res(m), warned: true, camp: true };
    if (!m || !valid(k, ev)) { k.ev = null; if (ev.kind === 'raid') { if (G.raid?.camp) G.raid = null; k.raidIn = TUNE.raidEvery; } }
  } else if (G.raid?.camp) G.raid = null;
  applyWatch(k);
}
export const _test = { forage, inform, settle, startEvents, runEvent, victim, oldMan, voices, valid, reclaimed, SHARE, LEAN_OF };

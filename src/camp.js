// The camp: the people Iris brings out, living in the Hall (camp design, round 1). Out here time is real, food runs
// out, people get sick, and they disagree. This module owns G.camp: the day clock, the members, the supplies, the
// rations, the three stances, the council and what follows from it. It never touches a fight: every event waits
// until Iris is standing in the Hall, and nothing fires while she is in the city.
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

export const DAY = 480;                      // seconds of play to a Hall day (§1: about eight minutes)
export const DUSK = 0.62, NIGHT = 0.78, DAWN = 0.04;
export const STEP = 0.25;                    // the camp thinks four times a second at most
export const RATION = { full: 1, half: 0.5, quarter: 0.25 };
// Every number a player could feel, in one place.
export const TUNE = {
  start: 4,                  // tins in the crate on day one (Charon's store)
  base: 1,                   // what Charon and Argus bring in a day between them
  forage: 2.5, odd: 0.4,     // tins a day: each working forager; anyone else who can work
  cook: 0.2, cookMin: 0.6,   // each cook cuts what a ration costs by this much, down to this
  medicine: 0.12,            // a forager's chance a day of finding a dose
  weakDays: 3,               // days out of a cot before anyone can work properly
  sickHit: 6, medicHeals: 2, cure: 0.7, cureAlone: 0.2,
  raidFirst: 2.5, raidEvery: 3, raidT: 22, raidStrongT: 15,
  backT: 45, recklessT: 35,
};
const LEAN_OF = { ret: 0, brk: 1, kee: 2 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- the record ---------- */

export function freshCamp(seed = 1) {
  return {
    day: 1, t: DAY * 0.12, acc: 0,                     // the first day starts in the morning
    tins: TUNE.start, blankets: 0, medicine: 1, ration: 'full', fed: 1, shared: 0, sat: 0,
    members: [], joined: 0,
    queue: [], asked: {}, done: {}, last: null, oldman: null,
    raidIn: null, strong: false, bay: 0, watch: null,
    ev: null, cool: {}, news: [], left: [], foraged: 0, seed: seed >>> 0 || 1,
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
export const active = (c = G.camp) => c.members.filter(m => !m.gone);
// How many are still here, without making a list (for what runs every frame or every tick).
export const headcount = (c = G.camp) => { let n = 0; if (c) for (const m of c.members) if (!m.gone) n++; return n; };
const able = m => !m.gone && !m.sick;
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

export function addMember(r, { quiet = false, weak = TUNE.weakDays, health = 70 } = {}) {
  const c = G.camp;
  if (!c || !r || r.kin || c.members.some(m => m.id === r.id)) return null;
  const b = temperOf(r);
  const m = { id: r.id, name: r.name, skill: SKILLS.includes(r.role) ? r.role : AUTHORED_SKILL[r.authored] || 'forager',
    health, morale: 55, trust: trustOf(r), st: { ret: b[0], brk: b[1], kee: b[2] }, base: b.slice(), sick: false, weak, gone: null, told: false };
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
  if (c) for (const m of c.members) if (!m.gone) { SHARE.ret += m.st.ret; SHARE.brk += m.st.brk; SHARE.kee += m.st.kee; }
  const n = SHARE.ret + SHARE.brk + SHARE.kee; SHARE.ret /= n; SHARE.brk /= n; SHARE.kee /= n;
  return SHARE;
}
export function lead(c = G.camp) { const s = balance(c); return s.brk > s.ret && s.brk > s.kee ? 'brk' : s.ret > s.kee ? 'ret' : 'kee'; }
export const avgMorale = (c = G.camp) => { let n = 0, t = 0; for (const m of c.members) if (!m.gone) { n++; t += m.morale; } return n ? t / n : 60; };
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
  : !c.asked.two ? 'after the second rescue' : !c.asked.four ? 'after the fourth' : !c.asked.warden && G.goal > 5 ? 'before the Warden' : 'if spirits break';

// Iris in the Hall, on her own feet, with nothing else going on: the only time a camp event may start.
export const inHall = () => G.realm === 'real' && G.control === 'wren' && !G.watch;
const calm = () => inHall() && !G.dialog && !G.help && !G.code && !G.fade && !G.over && !(hall.daze > 1.5) && !(hall.seen > 0);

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
  for (const m of c.members) { const r = res(m); if (r) r.idle = !!(m.gone || m.sick); }
  if (c.ev) runEvent(c, dt);
  else if (calm()) startEvents(c, f);
  if (inHall() && c.news.length && !G.dialog) { for (const l of c.news.splice(0, 3)) feed(l, /quiet|sick|did not|ran out/.test(l) ? 'warn' : 'info'); }
  goal(c.ev && G.realm === 'real' ? fill(c.ev.goal, c.ev) + '  ' + Math.ceil(c.ev.t) + 's' : c.queue.length && inHall() && G.stage >= 4 ? C.MEETING_DUE : '');
}

// The foragers come back through the east door, halfway through the day.
function forage(c) {
  const y = yieldPerDay(c);
  c.tins += y; c.foraged = y;
  for (const m of c.members) if (able(m) && m.skill === 'forager' && roll(c) < TUNE.medicine * (m.weak > 0 ? 0.5 : 1)) { c.medicine++; news(c, C.DAWN.medicine); }
  const who = c.members.find(m => able(m) && m.skill === 'forager');
  if (who) news(c, fill(C.DAWN.forage, { name: nameOf(who), n: tinWord(Math.floor(y)) }));
}
const tinWord = n => n === 1 ? 'one tin' : n + ' tins';

// A new day: everyone eats (or does not), the sick get better or worse, and people move.
export function dawn(c) {
  c.day++;
  const hunger = !G.bodyOff, a = active(c);
  news(c, fill(C.DAWN.day, { day: c.day }));
  // Food. With hunger switched off there is nothing to ration: everyone is fed (camp design §3).
  let e = 1;
  if (hunger) {
    const need = needPerDay(c);
    if (c.tins >= need) c.tins -= need;
    else { const fedPart = need > 0 ? c.tins / need : 1; c.tins = 0; e = fedPart; news(c, C.DAWN.hungry); }
    e *= RATION[c.ration];
  }
  c.fed = e; c.shared = 0;
  // Blankets: a fixer makes one a day from a cot cover. The sick get them first.
  for (const m of a) if (able(m) && m.skill === 'fixer' && c.blankets < a.length + 1) {
    const was = Math.floor(c.blankets); c.blankets += m.weak > 0 ? 0.5 : 1;
    if (Math.floor(c.blankets) > was) news(c, fill(C.DAWN.blanket, { name: nameOf(m) }));
  }
  const warm = new Set(a.slice().sort((x, y) => (y.sick - x.sick) || (x.health - y.health)).slice(0, Math.floor(c.blankets)));
  // Medics treat the sick before anything else happens to them.
  let care = count(c, 'medic') * TUNE.medicHeals;
  const sickNow = a.filter(m => m.sick).sort((x, y) => x.health - y.health);
  for (const m of sickNow) {
    let cured = false;
    if (care > 0) { care--; if (c.medicine > 0 && m.health < 40) { c.medicine--; cured = true; } else cured = roll(c) < TUNE.cure; }
    else cured = (e >= 0.9 || !hunger) && roll(c) < TUNE.cureAlone;
    if (cured) { m.sick = false; news(c, fill(C.DAWN.well, { name: nameOf(m) })); }
  }
  let lost = 0;
  for (const m of a) {
    const r = res(m);
    mood(m, hunger ? -10 + 13 * e : 1);
    m.health += hunger ? -14 + 22 * e : 6;
    if (!warm.has(m)) mood(m, -2);
    if (m.weak > 0 && (e >= 0.5 || !hunger)) { m.weak--; if (!m.weak) news(c, fill(C.DAWN.weak, { name: nameOf(m) })); }
    if (!m.sick) {
      const risk = (hunger ? Math.max(0, 0.6 - e) * 0.6 : 0) + (warm.has(m) ? 0 : 0.06) + (m.health < 40 ? 0.15 : 0);
      if (roll(c) < risk) { m.sick = true; news(c, fill(C.DAWN.sick, { name: nameOf(m) })); }
    }
    if (m.sick) m.health -= TUNE.sickHit;
    m.health = clamp(m.health, 0, 100);
    if (m.health > 60) mood(m, 1); else if (m.health < 30) mood(m, -3);
    if (m.health <= 0) {
      if (protectedRes(r)) { m.health = 8; m.sick = true; }       // the six and Adrian never die (they fall ill, and stop working)
      else { m.gone = 'died'; lost++; c.left.push(nameOf(m)); news(c, fill(C.DAWN.died, { name: nameOf(m) })); if (r) { r.idle = true; silence(r); } continue; }
    }
    drift(m, e, hunger, c.hurt || 0);
  }
  c.hurt = lost;
  if (c.bay > 0) c.bay--;
  if (c.raidIn == null && headcount(c) >= 2) c.raidIn = TUNE.raidFirst;
  inform(c);
  // Spirits have broken: the camp calls a meeting (no more than one every two days).
  if (headcount(c) && avgMorale(c) < 30 && (c.cool.crash ?? -9) <= c.day - 2) { c.cool.crash = c.day; c.queue.push('crash'); }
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
const distrust = (c, d) => { for (const m of active(c)) m.trust = clamp(m.trust - d, 0, 100); };
const everyone = (c, d, lean = null, k = 0) => { for (const m of active(c)) { mood(m, d); if (lean) push(m, lean, k); } };

// Someone who thinks little of Iris, and wants to go back in, may tell Lethe where the camp sleeps.
function inform(c) {
  if ((c.cool.inform ?? -9) > c.day - 3 || c.bay > 0) return;
  const m = active(c).filter(m => m.trust < 30 && m.st.ret >= 0.45 && !m.told).sort((x, y) => x.trust - y.trust)[0];
  if (!m || roll(c) >= 0.5) return;
  m.told = true; c.cool.inform = c.day;
  c.raidIn = Math.min(c.raidIn ?? TUNE.raidFirst, 0.05); c.strong = true;
  news(c, C.INFORMER.told);
}

// A person who died out here: their line is silent, and Lethe and the end screen will remember the name.
function silence(r) { emit('silent', r); }
function news(c, line) { c.news.push(line); if (c.news.length > 8) c.news.shift(); }
export function fill(s, o = {}) {
  const c = G.camp;
  return String(s).replace(/\{(\w+)\}/g, (all, k) => o[k] != null ? o[k] : k === 'day' && c ? c.day : all);
}

/* ---------- joining, and the triggers ---------- */

// Everyone who walks out joins the camp. Rescues lift everyone; the second, the fourth and the one before the Warden
// call a meeting.
export function joined(r) {
  const c = G.camp;
  if (!c || !r || r.kin) return;
  const m = addMember(r);
  if (!m) return;
  everyone(c, 6, 'kee', 0.04);
  for (const o of active(c)) o.trust = clamp(o.trust + 3, 0, 100);
  const n = c.joined, before = Math.max(5, G.goal - 1);
  if (n === 2) ask(c, 'two');
  if (n === 4) ask(c, 'four');
  if (n === before && before !== 4) ask(c, 'warden');
  if (c.raidIn == null && headcount(c) >= 2) c.raidIn = TUNE.raidFirst;
}
function ask(c, why) { if (c.asked[why]) return; c.asked[why] = 1; c.queue.push(why); }

/* ---------- the council (§5) ---------- */

// Who can speak: Charon always, Argus at his desk, and everyone out here by their authored id ('*' for anyone else).
function voices() {
  const by = new Map([['charon', 'Charon']]);
  if (G.op.unlocked && !(G.op.down > 0)) by.set('argus', 'Argus');
  const c = G.camp;
  for (const m of c.members) if (!m.gone) { const r = res(m); if (r?.authored) by.set(r.authored, r.name); }
  const anyone = c.members.filter(m => !m.gone && !res(m)?.authored).map(nameOf);
  return { by, anyone };
}
// One line: the first take whose speaker is here. '*' is anyone out here who has not spoken in it yet.
function take(line, v, said, o) {
  for (const [id, text] of line) {
    if (id === '*') {
      const pool = v.anyone.length ? v.anyone : [...v.by.values()].filter(n => n !== 'Charon' && n !== 'Argus');
      const who = pool.find(n => !said.has(n)) || pool[0];
      if (who) { said.add(who); return [who, fill(text, o)]; }
      continue;
    }
    if (v.by.has(id)) { said.add(v.by.get(id)); return [v.by.get(id), fill(text, o)]; }
  }
  return null;
}
export const linesOf = (list, o = {}) => { const v = voices(), said = new Set(); return list.map(l => take(l, v, said, o)).filter(Boolean); };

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
const byAuthored = id => { const c = G.camp; return c.members.find(m => !m.gone && res(m)?.authored === id) || null; };

// The old man: an unnamed sleeper still on his cot, the same one every time he is asked about.
const MEN = new Set(['Bram', 'Dario', 'Oskar', 'Hamid', 'Felix', 'Ravi', 'Idris', 'Colm', 'Teo', 'Viktor', 'Hugo', 'Zane']);
const sleeping = r => !!r && r.alive && !r.dying && !r.out && !r.awake && !r.dazed && !r.bot && !r.kin && !r.authored;
function oldMan(c) {
  if (c.oldman) { const r = G.byId.get(c.oldman); if (sleeping(r)) return r; }
  let best = null;
  for (const cot of hall.cots) if (sleeping(cot.res) && (!best || MEN.has(cot.res.name) >= MEN.has(best.name))) best = cot.res;
  if (best) c.oldman = best.id;
  return best;
}
const cotOf = r => hall.cots.findIndex(k => k.res === r) + 1;

// The words of a meeting: who called it, the argument, the options (and abstaining).
export function meeting(c = G.camp) {
  const why = c.queue[0], key = pickIssue(c, why), I = C.ISSUES[key], man = key === 'oldman' ? oldMan(c) : null;
  const lied = key === 'ines' && G.story?.inesLie === true;
  const o = { tins: tinWord(Math.floor(c.tins)), mouths: headcount(c) + 1 + ' of us', days: daysWord(c.tins / Math.max(0.01, (headcount(c) + 1))), name: man?.name, cot: man ? cotOf(man) : '' };
  const lines = [['Charon', C.CALLED[why] || C.CALLED.crash], ...linesOf(lied ? I.liedLines : I.lines, o)];
  const options = (lied ? [I.options[0], I.liedStay] : I.options).map(x => ({ key: x.key, label: fill(x.label, o) }));
  return { why, key, title: fill(I.title, o), lines, options };
}
const daysWord = d => d >= 10 ? 'more than a week' : d < 1 ? 'not even a day' : Math.floor(d) === 1 ? 'one day' : Math.floor(d) + ' days';

// The camp decides (Iris's choice, or with her abstaining, whatever its leaning wants). Returns the closing line.
export function decide(c, key, pick) {
  const I = C.ISSUES[key], lied = key === 'ines' && G.story?.inesLie === true;
  const opts = lied ? [I.options[0], I.liedStay] : I.options;
  const want = lean => (opts.find(x => x.lean === lean) || opts.find(x => x.lean === 'kee') || opts[0]).key;
  const abstained = pick == null;
  if (abstained) pick = want(lead(c));
  const opt = opts.find(x => x.key === pick) || opts[0];
  // Votes: those who wanted this are heard; the rest lost one.
  for (const m of active(c)) { const won = want(leanOf(m)) === opt.key; mood(m, won ? 2 : -3); m.trust = clamp(m.trust + (won ? 1 : -3), 0, 100); push(m, opt.lean, 0.04); }
  c.done[key] = opt.key; c.last = { issue: key, pick: opt.key, day: c.day };
  if (c.queue.length) c.queue.shift();
  let out = typeof opt.out === 'string' ? opt.out : opt.out.ok, o = {};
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
        addMember(man, { quiet: true, weak: 5, health: 30 });
        everyone(c, 5, 'brk', 0.04);
      } else {
        out = opt.out.bad; man.alive = false; man.dying = 0; man.hp = 0; silence(man);
        c.left.push(man.name); everyone(c, -6, 'ret', 0.04);
      }
    } else everyone(c, 1, 'kee', 0.02);
  } else if (key === 'raid') {
    if (opt.key === 'go') {
      if (roll(c) < Math.min(0.9, 0.5 + 0.15 * count(c, 'fighter'))) {
        c.bay = 3; c.raidIn = Math.max(c.raidIn ?? 0, 3);
        if (hall.wardens.length > 1) hall.wardens.length = 1;
        everyone(c, 6, 'brk', 0.05);
      } else {
        const v = victim(c, []);
        if (v && !protectedRes(res(v))) { o.who = nameOf(v); out = fill(opt.out.bad, o); takeBack(c, v); }
        else { const e = byAuthored('elias'); if (e) { e.health = clamp(e.health - 35, 8, 100); e.sick = true; } out = opt.out.hurt; }
        everyone(c, -8, 'ret', 0.06);
      }
    } else everyone(c, 0, 'kee', 0.02);
  } else if (key === 'ines') {
    const ines = byAuthored('ines');
    if (opt.key === 'go' && ines) { goBack(c, ines); for (const m of active(c)) mood(m, m.st.ret > 0.4 ? 3 : -3); }
    else if (ines) {
      if (lied) { mood(ines, -5); ines.trust = clamp(ines.trust - 25, 0, 100); }
      else { mood(ines, 8); ines.trust = clamp(ines.trust + 5, 0, 100); }
      push(ines, 'kee', 0.15);
    }
  } else if (key === 'console') {
    c.watch = opt.key;
    if (opt.key === 'street') { G.op.slackMax = (G.op.slackMax || 100) + 30; G.op.slack = Math.min(G.op.slackMax, G.op.slack + 30); if (c.raidIn != null) c.raidIn = Math.max(0, c.raidIn - 1); }
  }
  checkpoint();
  return abstained ? C.ABSTAINED + ' ' + fill(out, o) : fill(out, o);
}

// The meeting itself: a locked scene at the lamp, never on a timer. One closing line, then back to the Hall.
export function startCouncil() {
  const c = G.camp;
  if (!c || !c.queue.length || G.dialog) return false;
  const mt = meeting(c), sub = fill(C.MEETING_SUB) + ' · ' + mt.title.toLowerCase();
  const close = text => { G.dialog = null; scene([['The camp', text, sub]], null, { locked: true }); sfx('ui'); };
  scene(mt.lines.map(l => [l[0], l[1], sub]), null, { locked: true,
    options: [...mt.options.map(x => ({ label: x.label, fn() { close(decide(c, mt.key, x.key)); } })), { label: C.ABSTAIN, fn() { close(decide(c, mt.key, null)); } }] });
  G.dialog.council = mt.key;
  return true;
}

/* ---------- the consequences (§6) ---------- */

function victim(c, not) {
  const a = active(c).filter(m => !not.includes(m));
  return a.find(m => !protectedRes(res(m)) && m.skill !== 'fighter') || a.find(m => !protectedRes(res(m))) || a[0] || null;
}
// Taken back by a Drone: back on the cot and back in the city, a stand-in gone. They can be woken again.
function takeBack(c, m) {
  const r = res(m);
  m.gone = 'taken'; c.left.push(nameOf(m));
  if (r && G.freed.includes(r)) { takeBackOne(r); r.idle = false; }
  c.members = c.members.filter(x => x !== m);
}
// Gone back in of their own accord: lying on their cot again, lost to the camp. They walked out once, and that still
// counts for the story (nobody has to undo a choice to finish it).
function goBack(c, m) { m.gone = 'back'; c.left.push(nameOf(m)); const r = res(m); if (r) { r.idle = true; r.under = true; } }

function startEvents(c, f) {
  if (G.stage < 4 || !headcount(c)) return;
  // A Drone raid, when one is due (sooner and stronger if someone has told Lethe).
  if (c.raidIn != null && c.raidIn <= 0 && !(c.bay > 0)) {
    const v = victim(c, []), w = c.strong ? 2 : 1;
    if (!v) { c.raidIn = TUNE.raidEvery; return; }
    const r = res(v), t = (c.strong ? TUNE.raidStrongT : TUNE.raidT) + (c.watch === 'hall' ? 8 : 0);
    c.ev = { kind: 'raid', id: v.id, t, n: w, goal: C.RAID.goal };
    G.raid = { t, who: r || { name: nameOf(v) }, warned: true, camp: true };
    feed(c.strong ? C.RAID.strong : C.RAID.start, 'bad'); sfx('glitch');
    return;
  }
  const ld = lead(c), mo = avgMorale(c);
  // At night, when the camp is low and the Returners lead, someone gets up and goes back to their cot.
  if (f >= NIGHT && ld === 'ret' && mo < 40 && (c.cool.back ?? -9) <= c.day - 2) {
    c.cool.back = c.day;
    const m = active(c).filter(m => !m.sick && leanOf(m) === 'ret').sort((x, y) => x.morale - y.morale)[0];
    const r = m && res(m), cot = r ? cotOf(r) : 0;
    if (cot) { c.ev = { kind: 'back', id: m.id, t: TUNE.backT, total: TUNE.backT, cot, goal: C.BACK.goal, name: nameOf(m) }; feed(fill(C.BACK.start, c.ev), 'warn'); sfx('glitch'); }
    return;
  }
  // By day, when the Breakers lead and patience is thin, someone goes to pull a sleeper's line by hand.
  if (f >= 0.25 && f < NIGHT && ld === 'brk' && mo < 55 && (c.cool.reckless ?? -9) <= c.day - 2) {
    c.cool.reckless = c.day;
    const m = active(c).filter(m => !m.sick && leanOf(m) === 'brk').sort((x, y) => (res(y)?.authored === 'elias') - (res(x)?.authored === 'elias') || x.morale - y.morale)[0];
    const sl = hall.cots.map((k, i) => [k, i]).filter(([k]) => sleeping(k.res)).sort((a, b) => Math.hypot(a[0].x - hall.camp.x, a[0].y - hall.camp.y) - Math.hypot(b[0].x - hall.camp.x, b[0].y - hall.camp.y))[0];
    if (m && sl) { c.ev = { kind: 'reckless', id: m.id, t: TUNE.recklessT, total: TUNE.recklessT, cot: sl[1] + 1, sleeper: sl[0].res.id, goal: C.RECKLESS.goal, name: nameOf(m) }; feed(fill(C.RECKLESS.start, c.ev), 'warn'); sfx('glitch'); }
  }
}

function runEvent(c, dt) {
  const ev = c.ev;
  // She left the Hall: the night goes on without her. (Playing Argus out here, the clock keeps running: he can
  // douse a lamp, but only Iris can talk someone down.)
  if (G.realm !== 'real') { endEvent(c, false); return; }
  if (G.dialog) return;
  ev.t -= dt;
  if (ev.kind === 'raid' && G.raid) G.raid.t = Math.max(0, ev.t);
  if (ev.t <= 0) endEvent(c, ev.kind === 'raid' && hall.lampOff > 0);
}

// How an event ends. ok: Iris got there in time (or the lamp was out when the Drone came).
export function endEvent(c, ok) {
  const ev = c.ev;
  if (!ev) return;
  c.ev = null;
  const m = c.members.find(x => x.id === ev.id), o = { name: ev.name || (m && nameOf(m)), skill: m ? m.skill : 'friend', cot: ev.cot };
  const say = (line, tone) => (G.realm === 'real' ? feed(line, tone) : news(c, line));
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
      if (sleeping(r)) { r.alive = false; r.dying = 0; r.hp = 0; silence(r); c.left.push(r.name); }
      say(fill(C.RECKLESS.lost, o), 'bad'); everyone(c, -8, 'brk', 0.05); distrust(c, 5);
      if (m) mood(m, -10);
    }
  }
  checkpoint();
}

// Iris reached them in time: a short scene at the cot.
export function talkEvent() {
  const c = G.camp, ev = c && c.ev;
  if (!ev || ev.kind === 'raid') return false;
  const m = c.members.find(x => x.id === ev.id), o = { name: ev.name, cot: ev.cot, skill: m ? m.skill : '' };
  const sub = ev.kind === 'back' ? 'cot ' + ev.cot + ' · in the dark' : 'cot ' + ev.cot + ' · a bar in hand';
  const lines = linesOf(ev.kind === 'back' ? C.BACK.lines : C.RECKLESS.lines).map(l => [ev.name, l[1], sub]);
  const done = (text, tone) => { G.dialog = null; feed(text, tone); };
  ev.t = Math.max(ev.t, 1); ev.met = true;                         // the clock stops while they talk, and they are there
  if (ev.kind === 'back') {
    scene(lines, null, { locked: true, options: [
      { label: C.BACK.stay, fn() { c.ev = null; if (m) { mood(m, 10); m.trust = clamp(m.trust + 10, 0, 100); push(m, 'kee', 0.15); } done(fill(C.BACK.stayed, o), 'good'); checkpoint(); } },
      { label: C.BACK.go, fn() { c.ev = null; if (m) goBack(c, m); everyone(c, 1, 'ret', 0.02); done(fill(C.BACK.let, o), 'warn'); checkpoint(); } },
    ] });
  } else {
    scene(lines, null, { locked: true, options: [
      { label: C.RECKLESS.stop, fn() { c.ev = null; if (m) { mood(m, -4); push(m, 'kee', 0.1); m.trust = clamp(m.trust + 4, 0, 100); } done(fill(C.RECKLESS.stopped, o), 'good'); checkpoint(); } },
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
  for (const m of active(c)) m.trust = clamp(m.trust + 3, 0, 100);
  feed(C.LAMP.sat, 'good'); checkpoint();
  return true;
}
export const canShare = (c = G.camp) => !!c && !G.bodyOff && G.stage >= 4 && headcount(c) > 0 && c.shared !== c.day && G.player.body > 40;
export function shareRation() {
  const c = G.camp;
  if (!canShare(c)) return false;
  c.shared = c.day; c.tins += RATION[c.ration];
  G.player.body = Math.max(0, G.player.body - 20);
  everyone(c, 2, 'kee', 0.02);
  for (const m of active(c)) m.trust = clamp(m.trust + 5, 0, 100);
  feed(C.LAMP.shared, 'good'); checkpoint();
  return true;
}
// Eating from the crate is eating your ration: a full tin, half or a quarter, and the body gets that much.
export function eatRation() {
  const c = G.camp, r = c ? RATION[c.ration] : 1;
  if (c) { if (c.tins < r - 1e-6) return 0; c.tins -= r; }
  return 45 * r;
}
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
  const parts = [ph === 3 ? `${n} asleep in a row along the wall. Charon keeps the lamp.` : here ? `${n} round the lamp, and Charon.` : 'Charon alone at the lamp. Everyone else is at work.'];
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
    ['Food', G.bodyOff ? 'Hunger is off (Settings › Progress). Nobody goes hungry; the camp still argues and votes.' :
      `${Math.floor(c.tins + 1e-6)} tins, ${C.RATION_NAME[c.ration].toLowerCase()} rations: ` + (d === Infinity ? 'the foragers are keeping up.' : `about ${Math.max(0, Math.floor(d))} days left.`) + ' Foragers go out by the east door in the morning and come back at midday. Your own body eats the same ration.'],
    ['Work', 'Foragers bring tins. A lookout keeps Drones short-sighted. A fighter answers Iris\'s call. A fixer keeps Argus\'s loom and makes blankets. A medic treats the sick, and you. A cook makes the tins go further. Anyone can be moved to other work.'],
    ['The three', `Returners want to go back in (${pct('ret')}). Breakers want every line pulled now (${pct('brk')}). Keepers want to go slowly and look after who is here (${pct('kee')}). How it leans decides any vote you abstain from, and what the camp does when you are not looking.`],
    ['Councils', 'After the second rescue, after the fourth, before the Warden, and when spirits break, the camp meets at the lamp. Join it there. Nothing waits on a clock.'],
    ['At night', 'Everyone sleeps by the west wall. Low spirits keep some awake: watch the cots.'],
  ];
  for (const m of a) rows.push([nameOf(m), C.SKILL_NAME[m.skill] + (m.sick ? ' · sick' : '') + (m.weak > 0 ? ' · still weak' : '') + ' · leans ' + C.STANCE_NAME[leanOf(m)].toLowerCase().replace(/s$/, '')]);
  for (const m of c.members) if (m.gone) rows.push([nameOf(m), m.gone === 'back' ? 'went back under' : m.gone === 'died' ? 'the line went quiet' : 'taken back by a Drone']);
  return rows;
}
// Changes when anything on that page would.
export const campKey = () => { const c = G.camp; return c ? c.day + ',' + c.members.length + ',' + Math.floor(c.tins) + ',' + c.ration + ',' + lead(c) + ',' + G.bodyOff + c.members.map(m => m.skill[0] + (m.sick ? 1 : 0) + (m.gone ? 'g' : '')).join('') : ''; };

/* ---------- talk at the lamp, from the camp's real state ---------- */

export function talk(c = G.camp) {
  if (!c || phase(c) === 3) return null;
  const a = active(c), pool = [];
  if (!a.length) return null;
  const add = (list, o) => { for (const t of list) pool.push([t, o]); };
  const sick = a.find(m => m.sick), away = a.find(m => able(m) && m.skill === 'forager');
  if (!G.bodyOff && (c.ration !== 'full' || c.tins < 2)) add(C.TALK.hungry, {});
  if (sick) add(C.TALK.sick, { sick: nameOf(sick) });
  if (c.left.length) add(C.TALK.left, { gone: c.left[c.left.length - 1] });
  if (c.last && C.TALK.vote[c.last.pick] && c.day - c.last.day < 3) pool.push([C.TALK.vote[c.last.pick], {}]);
  add(C.TALK[lead(c)], {});
  if (away && phase(c) < 2 && c.t / DAY > 0.12 && c.t / DAY < 0.46) add(C.TALK.away, { forager: nameOf(away) });
  if (!pool.length || roll(c) < 0.15) add(C.TALK.calm, {});
  const [pair, o] = pool[Math.floor(roll(c) * pool.length)];
  const v = voices(), said = new Set(), one = take(pair[0], v, said, o), two = one && take(pair[1], v, said, o);
  return one && two && one[0] !== two[0] ? [one, two] : null;
}

/* ---------- where everyone is (both renderers ask, every frame) ---------- */

// The routine (§2): foragers out through the east door and back with tins, the lookout at the rail, the medic by the
// sick, everyone at the lamp in the evening and asleep in a row at night. A pure function of the clock, so nothing
// needs saving; the same objects are filled in every frame.
export const DOOR = { x: 1486, y: 645 },        // the east door, in the east wall (the Hall is 1500 wide)
  RAIL = { x: 330, y: 800 }, POST = { x: 258, y: 846 };
const OUT = [[130, 812], [300, 812], [1400, 812], [1420, 645], [DOOR.x, DOOR.y]];
const pool = new Map(), spots = [];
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
  spots.length = 0;
  if (!c) return spots;
  const f = c.t / DAY, ph = phase(c), meet = c.queue.length > 0 && G.stage >= 4, cp = hall.camp, ev = c.ev;
  let row = 0, bay = 0;
  const sickList = [];
  for (const m of c.members) {
    if (m.gone === 'died' || m.gone === 'taken') continue;
    const r = res(m); if (!r) continue;
    const s = spot(m); s.r = r; s.moving = false; s.carry = false; s.pose = 'sit';
    spots.push(s);
    const cot = hall.cots.find(k => k.res === r);
    if (m.gone === 'back') { s.pose = 'cot'; if (cot) { s.x = cot.x; s.y = cot.y; } continue; }
    if (ev && ev.id === m.id && ev.kind !== 'raid' && cot) {
      // Walking to a cot: down the gap beside it, then standing over it (or lying down on their own).
      const k = ev.met ? 0.4 : 1 - ev.t / ev.total, side = cot.x + 52;      // met: Iris is talking to them there
      along([[cp.x + 40, cp.y - 20], [side, 800], [side, cot.y], [cot.x + 20, cot.y]], k / 0.35, s);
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
  for (const r of G.freed) if (!c.members.some(m => m.id === r.id)) {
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

/* ---------- saving ---------- */

const r2 = v => Math.round(v * 100) / 100;
// The camp as plain data, compact (a checkpoint stays small): members as short rows.
export function campSnapshot(c = G.camp) {
  if (!c) return null;
  return {
    day: c.day, t: Math.round(c.t), tins: r2(c.tins), bl: r2(c.blankets), med: c.medicine, ration: c.ration, fed: r2(c.fed), sh: c.shared, sat: c.sat,
    j: c.joined, q: c.queue.slice(0, 4), asked: Object.keys(c.asked), done: { ...c.done }, last: c.last, om: c.oldman,
    raid: c.raidIn == null ? null : r2(c.raidIn), strong: c.strong ? 1 : 0, bay: c.bay, watch: c.watch, cool: { ...c.cool }, left: c.left.slice(-4), seed: c.seed,
    m: c.members.map(m => [m.id, SKILLS.indexOf(m.skill), Math.round(m.health), Math.round(m.morale), Math.round(m.trust),
      Math.round(m.st.ret * 100), Math.round(m.st.brk * 100), Math.round(m.st.kee * 100), m.sick ? 1 : 0, m.weak, m.gone ? m.gone[0] : 0, m.told ? 1 : 0]),
  };
}
// Read back field by field. Anything unreadable is dropped; a save from before the camp has none (a fresh camp).
export function cleanCamp(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const n = (v, lo, hi, def) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : def;
  const ids = /^r\d{1,3}$/, issues = Object.keys(C.ISSUES), whys = ['two', 'four', 'warden', 'crash'];
  const GONE = { d: 'died', b: 'back' };
  const m = Array.isArray(d.m) ? d.m.filter(x => Array.isArray(x) && typeof x[0] === 'string' && ids.test(x[0])).slice(0, 40).map(x => {
    const st = norm({ ret: n(x[5], 1, 100, 33) / 100, brk: n(x[6], 1, 100, 33) / 100, kee: n(x[7], 1, 100, 34) / 100 });
    return { id: x[0], skill: SKILLS[n(x[1], 0, SKILLS.length - 1, 0) | 0], health: n(x[2], 0, 100, 70), morale: n(x[3], 0, 100, 55), trust: n(x[4], 0, 100, 50),
      st, base: [st.ret, st.brk, st.kee], sick: !!x[8], weak: n(x[9], 0, 9, 0) | 0, gone: GONE[x[10]] || null, told: !!x[11] };
  }) : [];
  const done = {};
  if (d.done && typeof d.done === 'object') for (const k of issues) if (typeof d.done[k] === 'string' && d.done[k].length < 12) done[k] = d.done[k];
  const cool = {};
  if (d.cool && typeof d.cool === 'object') for (const k of ['crash', 'back', 'reckless', 'inform']) if (Number.isFinite(+d.cool[k])) cool[k] = +d.cool[k];
  const last = d.last && issues.includes(d.last.issue) && typeof d.last.pick === 'string' ? { issue: d.last.issue, pick: d.last.pick.slice(0, 12), day: n(d.last.day, 1, 1e4, 1) | 0 } : null;
  return {
    day: n(d.day, 1, 1e4, 1) | 0, t: n(d.t, 0, DAY - 1, 0), acc: 0, tins: n(d.tins, 0, 999, TUNE.start), blankets: n(d.bl, 0, 99, 0), medicine: n(d.med, 0, 99, 0) | 0,
    ration: RATION[d.ration] ? d.ration : 'full', fed: n(d.fed, 0, 1, 1), shared: n(d.sh, 0, 1e4, 0) | 0, sat: n(d.sat, 0, 1e4, 0) | 0,
    members: m, joined: n(d.j, 0, 99, m.length) | 0,
    queue: Array.isArray(d.q) ? d.q.filter(w => whys.includes(w)).slice(0, 4) : [], asked: Object.fromEntries((Array.isArray(d.asked) ? d.asked : []).filter(w => whys.includes(w)).map(w => [w, 1])),
    done, last, oldman: typeof d.om === 'string' && ids.test(d.om) ? d.om : null,
    raidIn: d.raid == null ? null : n(d.raid, -1, 30, TUNE.raidEvery), strong: !!d.strong, bay: n(d.bay, 0, 9, 0) | 0, watch: d.watch === 'street' || d.watch === 'hall' ? d.watch : null,
    ev: null, cool, news: [], left: Array.isArray(d.left) ? d.left.filter(s => typeof s === 'string' && s.length < 30).slice(-4) : [], foraged: 0,
    seed: n(d.seed, 1, 4294967295, 1) >>> 0,
  };
}

/* ---------- starting, and carrying on ---------- */

let wired = false;
export function initCamp() {
  G.camp = freshCamp((Math.random() * 4294967295) >>> 0);
  G.campGoal = '';
  if (wired) return;
  wired = true;
  listen('out', a => joined(a));
}
// From a checkpoint, after the freed are back at the camp. An older save, with no camp in it, starts a fresh one at
// day one with everyone already out as members (and no meetings owed from before).
export function resumeCamp(saved) {
  const c = saved ? cleanCamp(saved) : null;
  G.camp = c || freshCamp((Math.random() * 4294967295) >>> 0);
  G.campGoal = '';
  const k = G.camp;
  k.members = k.members.filter(m => { const r = G.byId.get(m.id); return r && (G.freed.includes(r) || m.gone === 'died' || m.gone === 'back'); });
  for (const m of k.members) { const r = res(m); m.name = r.name; if (G.freed.includes(r)) r.role = m.skill; r.idle = !!(m.gone || m.sick); r.under = m.gone === 'back'; }
  for (const r of G.freed) if (!r.kin && !k.members.some(m => m.id === r.id)) addMember(r, { quiet: !!c, weak: 0 });
  if (!c) { k.joined = headcount(k); for (const [why, at] of [['two', 2], ['four', 4], ['warden', Math.max(5, G.goal - 1)]]) if (k.joined >= at) k.asked[why] = 1; if (k.joined >= 2) k.raidIn = TUNE.raidFirst; }
}
export const _test = { forage, inform, startEvents, runEvent, victim, oldMan, voices, SHARE, LEAN_OF };

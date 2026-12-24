// A living street (round 2). Everyone in Elysium already has a mind (src/mind) and a day (schedule.js). This gives
// them the rest of an ordinary life: a job somebody actually does, a café that serves a queue, people who belong to
// one another, a crowd that behaves like a crowd, and what of all that is still there after Continue.
//
//   jobs      23 ordinary residents and Nico have a workplace and a job there (a.work, a.job; a.role stays the camp's).
//             Each workplace has two to four standing places beside its door; a shift is a seven-second task, paid
//             once, up to three in a row. Colleagues pass a form or a box between them.
//   the café  one counter, one service place and three waiting places. Staff on duty serve the queue in arrival
//             order; three coins change hands at the handover, never before. No staff: Lethe leaves the order anyway.
//   ties      a few permanent pairs by original id: sisters, a couple, friends, rivals. They meet after work, cover a
//             lunch, wait once for someone who has gone, and notice that a stand-in has the wrong habits.
//   the crowd an incident has an id, an origin and six seconds of life. Runners pass the alarm on, two hops at most;
//             a few watch, two at most film. None of it tells Lethe anything (only reports do, as before).
//   the save  one compact, optional section of the story checkpoint (streetSnapshot / cleanStreet / resumeStreet).
//
// Everything here runs on world time (wdt), inside the residents' own updates and one small pass a frame
// (updateStreet). Nothing ticks while the game is paused or hidden.
import { G, feed, streetFeed, listen } from './state.js';
import { T, places, roomAt, moveEntity, tileAt, ROAD } from './world.js';
import { things } from './things.js';
import { live } from './combat.js';
import { MIND, near, sees } from './mind/senses.js';
import { DAY, CLOCK, dayPart } from './mind/schedule.js';
import { dist, clamp } from './util.js';
import { closedAt, offWork } from './civic.js';
import { Nm } from './names.js';

// agents.js hands over what the street needs to act with, so the two do not import each other.
export const SB = { decide: null, begin: null, planDone: null };
export const ST = { sites: [], cafes: [], ties: [], byId: new Map(), inc: [], alarmUntil: -1, on: true, paths: 2, lineT: -99, orderT: -99, seen: 0, bubbleT: -99 };

/* ---------- who does what ---------- */

// The roster: place type, index among those places, job. Nico runs the first café, as he did out there.
export const ROSTER = {
  Nico: ['cafe', 0, 'serve'], Anouk: ['cafe', 0, 'serve'], Greta: ['cafe', 1, 'serve'], Felix: ['cafe', 1, 'serve'],
  Yara: ['cafe', 2, 'serve'], Colm: ['cafe', 2, 'serve'],
  Petra: ['office', 0, 'stamp'], Odette: ['office', 0, 'stamp'], Ravi: ['office', 0, 'stamp'],
  Amara: ['office', 1, 'sort'], Seren: ['office', 1, 'sort'], Sunniva: ['office', 1, 'sort'], Naoko: ['office', 1, 'sort'],
  Teo: ['office', 2, 'check'], Oskar: ['office', 2, 'check'], Hamid: ['office', 2, 'check'], Idris: ['office', 2, 'check'],
  Leona: ['workshop', 0, 'fit'], Hugo: ['workshop', 0, 'fit'],
  Viktor: ['workshop', 1, 'pack'], Elodie: ['workshop', 1, 'pack'], Zane: ['workshop', 1, 'pack'],
  Dario: ['workshop', 2, 'unpack'], Maren: ['workshop', 2, 'unpack'],
};
export const JOB = { serve: 'serving lunch', stamp: 'stamping forms', sort: 'sorting forms', check: 'checking forms',
  fit: 'fitting parts', pack: 'packing a small box', unpack: 'unpacking a box' };
const PROP = { serve: 'cup', stamp: 'form', sort: 'form', check: 'form', fit: 'box', pack: 'box', unpack: 'box' };
// The pairs everyone can see on the first afternoon, and a few friends among neighbours and colleagues.
const PAIRS = [['Petra', 'Odette', 'family'], ['Anouk', 'Zane', 'couple'], ['Amara', 'Seren', 'friend'], ['Oskar', 'Hamid', 'rival'],
  ['Greta', 'Felix', 'friend'], ['Leona', 'Hugo', 'friend'], ['Viktor', 'Elodie', 'friend'], ['Teo', 'Idris', 'friend'],
  ['Dario', 'Maren', 'friend'], ['Yara', 'Colm', 'friend'], ['Sunniva', 'Naoko', 'friend'], ['Ravi', 'Petra', 'friend']];
export const KINDS = ['family', 'couple', 'friend', 'rival'];
const CLOSE = ['family', 'couple', 'friend'];
const MAX_TIES = 3;

export const ordinary = a => !!a && a.kind === 'resident' && !a.kin && !a.authored && !a.bot;
const today = () => Math.floor((MIND.now + CLOCK.off) / DAY);
// A small stable number per id, so nothing here rolls the game's dice.
const hashOf = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

/* ---------- places to stand ---------- */

// Standing places beside a door, made once from the door: on open ground, clear of trunks and furniture, never on the
// road, never on the line straight into the door (that approach is Iris's), and at the first café never at Adrian's
// table. Offsets are in tiles from the door; the wall is half a tile above it.
const roomy = (x, y, used) => roomAt(x, y, 8) && tileAt(Math.floor(x / T), Math.floor(y / T)) !== ROAD && !used.some(u => Math.hypot(u.x - x, u.y - y) < 20)
  && !things.some(t => Math.abs(t.x - x) < (t.hx || 6) + 9 && Math.abs(t.y - y) < (t.hy || 6) + 9);
function spotsFor(d, offsets, side, used, avoid, flip = true) {
  const out = [];
  for (const [ox, oy, f] of offsets) {
    for (const s of flip ? [side, -side] : [side]) {
      const x = d.x + s * ox * T, y = d.y + oy * T;
      if (avoid && Math.abs(x - avoid.x) < 1.4 * T && Math.abs(y - avoid.y) < 0.9 * T) continue;
      if (!roomy(x, y, used)) continue;
      const sp = { x, y, f: s > 0 || f === null ? f : Math.PI - f, who: null };
      out.push(sp); used.push(sp); break;
    }
  }
  return out;
}
const UP = -Math.PI / 2, DOWN = Math.PI / 2;
function makeSite(b, kind, i) {
  const d = b.door, used = [], avoid = kind === 'cafe' && i === 0 && G.cafeSeat ? G.cafeSeat.table : null;
  const s = { b, kind, i, spots: [], staff: [], queue: [], serve: null, wait: [], eat: [], quietT: 0 };
  if (kind === 'cafe') {
    // The counter: two staff places against the window, the customer's place in front, three more behind it.
    const side = -1;                             // to the left of the door (at the first café, away from Adrian's table)
    s.spots = spotsFor(d, [[0.95, -0.25, DOWN], [1.75, -0.25, DOWN]], side, used, avoid);
    [s.serve] = spotsFor(d, [[0.95, 0.55, UP]], side, used, avoid);
    // The queue: single file straight back from the counter, a pace apart, everyone facing the counter. (If the
    // pavement is short, the line bends away from the door.) The places to eat are off to the side of it.
    if (s.serve) {
      const line = [[0.95, 1.4], [0.95, 2.25], [0.95, 3.1]], bend = [[1.55, 1.3], [2.15, 1.95], [2.75, 2.6], [1.8, 0.9], [2.65, 0.9]];
      s.wait = spotsFor(d, line, side, used, avoid, false);
      if (s.wait.length < 3) s.wait.push(...spotsFor(d, bend, side, used, avoid, false).slice(0, 3 - s.wait.length));
      // Only an unbroken line from the counter: a gap ends it.
      for (let k = 0, at = s.serve; k < s.wait.length; at = s.wait[k++]) if (Math.hypot(s.wait[k].x - at.x, s.wait[k].y - at.y) > 38) { s.wait.length = k; break; }
      for (const w of s.wait) w.f = Math.atan2(s.serve.y - w.y, s.serve.x - w.x);
    }
    s.eat = spotsFor(d, [[2.2, 1.4, null], [2.95, 1.55, null], [2.3, 2.3, null], [3.1, 2.4, null], [2.0, 3.0, null], [2.9, 3.2, null]], side, used, avoid, false).slice(0, 4);
  } else {
    // Two pairs facing one another along the front, a little apart from the door.
    s.spots = spotsFor(d, [[1.85, -0.1, 0], [1.05, -0.1, Math.PI], [1.85, 0.75, 0], [1.05, 0.75, Math.PI]], -1, used, null);
  }
  b.site = s;
  return s;
}

/* ---------- setting the street up ---------- */

// Once, after the residents are made and before the story starts. Hands out jobs and households, seeds the ties,
// and starts one worker at each café and each office, so the first afternoon is already going.
export function setupStreet(residents) {
  CLOCK.off = 0;
  Object.assign(ST, { sites: [], cafes: [], ties: [], byId: new Map(), inc: [], alarmUntil: -1, on: true, paths: 2, lineT: -99, orderT: -99, seen: 0 });
  later.length = 0; pend = 0;
  for (const kind of ['cafe', 'office', 'workshop']) places[kind].forEach((b, i) => { const s = makeSite(b, kind, i); ST.sites.push(s); if (kind === 'cafe') ST.cafes.push(s); });
  const byName = new Map();
  for (const a of residents) {
    const h = hashOf(a.id);
    a.needs.tired = Math.round(8 + h * 40);
    a.meal = 0; a.eatCd = 0; a.meals = 0; a.mealDay = -1; a.tasks = 0;
    if (a.kin) continue;
    const R = ROSTER[a.name];
    if (!R || (a.authored && a.authored !== 'nico')) continue;
    const b = places[R[0]][R[1]];
    if (!b) continue;                                         // a smaller test town: fill what there is
    a.work = b; a.job = R[2]; b.site.staff.push(a.id);
    byName.set(a.name, a);
  }
  // The households that matter are kept on purpose: the sisters at one door, the couple at another.
  for (const [x, y] of [['Petra', 'Odette'], ['Anouk', 'Zane']]) { const A = byName.get(x), B = byName.get(y); if (A && B) B.home = A.home; }
  for (const [x, y, k] of PAIRS) { const A = byName.get(x), B = byName.get(y); if (A && B) tie(A, B, k, true); }
  // The opening street: one ordinary worker already at each café and each office.
  for (const s of ST.sites) {
    if (s.kind === 'workshop') continue;
    const a = residents.find(r => s.staff.includes(r.id) && ordinary(r));
    const sp = a && s.spots[0];
    if (!sp) continue;
    a.x = sp.x; a.y = sp.y; a.facing = sp.f; a.path = null; sp.who = a;
    a.act = { type: 'work', phase: 'do', t: 2 + hashOf(a.id) * 5, dur: 7, age: 0, rp: 0, other: null, site: s, spot: sp };
  }
}

/* ---------- ties ---------- */

export const tiesOf = a => (a && ST.byId.get(a.id)) || [];
export const other = (t, a) => (t.a === a.id ? t.b : t.a);
export const tieKind = (a, o) => { const t = tiesOf(a).find(t => other(t, a) === o.id); return t ? t.k : null; };
const person = id => { const e = G.byId.get(id); return e && e.kind === 'resident' && !e.bot ? e : null; };
// A new tie between two people who have room for one. seed: the first afternoon's pairs, with their starting feelings.
export function tie(a, b, k, seed = false) {
  if (!a || !b || a === b || !KINDS.includes(k) || tieKind(a, b)) return null;
  if (tiesOf(a).length >= MAX_TIES || tiesOf(b).length >= MAX_TIES) return null;
  const t = { a: a.id, b: b.id, k, fav: 0, favBy: null, favDay: -1, miss: 0, metDay: -1, rowDay: -1, gone: 0, waited: 0, said: 0, seed, meet: null };
  ST.ties.push(t);
  for (const x of [a, b]) { if (!ST.byId.has(x.id)) ST.byId.set(x.id, []); ST.byId.get(x.id).push(t); }
  if (seed) { const v = k === 'rival' ? -20 : 25; a.rel.set(b.id, v); b.rel.set(a.id, v); }
  return t;
}
// The nearest close companion of a who is on the street and free enough to be with: for lunch, a chat, a favour.
export function companion(a, range = 420, ok = () => true) {
  let best = null, bd = range;
  for (const t of tiesOf(a)) {
    if (!CLOSE.includes(t.k)) continue;
    const o = person(other(t, a));
    if (!o || !live(o) || o.out || o.away || o.dazed) continue;
    const d = dist(a, o);
    if (d < bd && ok(o, t)) { bd = d; best = o; }
  }
  return best;
}
// After a chat: repeated friendly meetings make a friend; a bad enough row makes a rival. Family and couples stay.
export function afterChat(a, o) {
  if (!ordinary(a) || !ordinary(o)) return;
  const k = tieKind(a, o), ab = a.rel.get(o.id) || 0, ba = o.rel.get(a.id) || 0;
  if (k === 'family' || k === 'couple') { if (ab < 0 || ba < 0) for (const t of tiesOf(a)) if (other(t, a) === o.id) t.rowDay = today(); return; }
  if (!k && ab > 40 && ba > 40) tie(a, o, 'friend');
  else if (!k && ab < -45) tie(a, o, 'rival');
  else if (k === 'friend' && ab < -45) { const t = tiesOf(a).find(t => other(t, a) === o.id); t.k = 'rival'; }
}
// A theft that was noticed can make a rival of a stranger.
export function afterTheft(thief, victim) { if (ordinary(thief) && ordinary(victim) && (victim.rel.get(thief.id) || 0) < -40) tie(victim, thief, 'rival'); }

// Hungry and short of coins: a close companion with nine or more covers the lunch, once a turn of the day. Exactly
// three coins move, between the two of them; nobody is paid twice and nothing touches Iris's purse.
export function coverLunch(a) {
  if (a.money >= 3 || a.meal > 0 || !ordinary(a)) return null;
  const day = today();
  const o = companion(a, 320, (o, t) => o.money >= 9 && t.favDay !== day && !o.bot);
  if (!o) return null;
  const t = tiesOf(a).find(t => other(t, a) === o.id);
  o.money -= 3; a.money += 3;
  t.fav++; t.favBy = o.id; t.favDay = day;
  a.coveredBy = o.name; a.coveredT = MIND.now + 30;
  a.rel.set(o.id, clamp((a.rel.get(o.id) || 0) + 4, -100, 100));
  return o;
}

/* ---------- meeting after work ---------- */

// Sisters and couples go home together. The first one out waits where the other works (or at home), for twelve
// seconds at most; then waves, and goes on alone. Someone whose partner has gone waits once at the usual place.
// Under a curfew (token: which curfew, src/civic.js) the same, at any hour, once a curfew, and only for someone still
// finishing a task at work: anyone else simply walks home with them (agents.js goHome).
export function meetPlan(a, token = null) {
  if (!ordinary(a) || a.awake || (!token && dayPart(a) !== 'evening')) return null;
  const day = token || today();
  for (const t of tiesOf(a)) {
    if (t.k !== 'family' && t.k !== 'couple') continue;
    const o = G.byId.get(other(t, a)), gone = !o || o.out || !o.alive;
    if (gone) {
      if (t.waited || !o) continue;
      t.waited = 1;                                            // once, and not again
      return { at: usual(o, a), other: null, t: 12, tie: t, missing: o };
    }
    if (t.metDay === day || t.rowDay === day || o.away || o.dazed) continue;
    if (token && !(o.act.type === 'work' && o.act.site && o.act.phase === 'do')) continue;
    if (t.meet && t.meet.day === day) {
      // The other one is already waiting: go to them.
      if (t.meet.by !== a.id) { const w = G.byId.get(t.meet.by); if (w && live(w) && w.act.type === 'meet' && w.act.tie === t) return { at: { x: w.x, y: w.y }, other: w, t: 12, tie: t, joining: true }; }
      continue;
    }
    t.meet = { day, by: a.id };
    return { at: usual(o, a), other: o, t: 12, tie: t };
  }
  return null;
}
// Where somebody is usually to be found at the end of the day: outside their work, or else at home.
function usual(o, a) {
  const s = o.work && o.work.site, sp = s ? (s.kind === 'cafe' ? s.eat[0] : s.spots[s.spots.length - 1]) : null;
  if (sp) return { x: sp.x + (a.id < o.id ? -10 : 10), y: sp.y + 14 };
  return { x: o.home.door.x + 14, y: o.home.door.y + 10 };
}
// Each frame of a 'meet': waiting at the place, or walking the last steps to the one who waits.
export function meetStep(a, dt) {
  const act = a.act, o = act.other, t = act.tie;
  if (act.phase === 'travel') return false;               // agents.js walks the path
  act.t -= dt;
  if (o && live(o)) {
    a.facing = Math.atan2(o.y - a.y, o.x - a.x);
    a.lookAt = o; a.lookUntil = G.t + 0.5;
    // Met: only when both of them are free for it. Anyone fighting, running, telling Lethe, being steered, held in
    // step, stunned or dazed, mid-task or mid-meal is left exactly as they are, and the other waits on.
    if (dist(a, o) < 46 && freeToMeet(a) && freeToMeet(o)) { together(a, o, t); return true; }
  }
  if (act.t > 0) return true;
  // Nobody came. A wave, and home alone.
  if (t && !act.missing) { t.miss++; t.metDay = today(); }
  else if (act.missing) say(a, LINES.waitedGone(act.missing), 160);
  a.lookAt = o && live(o) ? o : null;
  SB.begin(a, 'home');
  return true;
}
const CALM = ['idle', 'wander', 'play', 'use', 'home', 'meet', 'listen', 'work'];
export const freeToMeet = x => live(x) && !x.away && !x.out && !x.dazed && !(x.stun > 0) && !held(x) && !(x.mind && x.mind.dir)
  && !x.target && (!x.atk || x.atk.phase === 'idle') && CALM.includes(x.act.type) && !(x.act.type === 'work' && x.act.phase === 'do');
function together(a, o, t) {
  t.metDay = today(); t.meet = null;
  for (const x of [a, o]) { SB.begin(x, 'home'); x.act.with = x === a ? o : a; }
}
// Two walking home together keep together: whoever is ahead eases off, whoever is behind catches up.
export function paceWith(a, w) {
  if (!w || !live(w) || w.act.type !== 'home' || w.act.with !== a) return a.speed;
  const d = dist(a, w), home = a.home.door;
  if (d < 24) return Math.min(a.speed, w.speed);
  return dist(a, home) < dist(w, home) ? Math.min(a.speed, w.speed) * 0.55 : Math.max(a.speed, w.speed) * 1.2;
}

/* ---------- the workplace ---------- */

const onDuty = (w, s) => !!w && live(w) && !w.away && !w.out && w.act.type === 'work' && w.act.site === s && w.act.phase === 'do';
const holds = (sp, s) => { const w = sp.who; return !!w && live(w) && !w.away && !w.out && w.act.type === 'work' && w.act.site === s && w.act.spot === sp; };
// The best free place at this workplace for a. A rival already on the way to the favourite place loses it to someone
// who is nearer: they race for the same desk.
export function claimSpot(s, a) {
  for (const sp of s.spots) if (sp.who && !holds(sp, s)) sp.who = null;
  const fav = s.spots[0];
  if (fav && fav.who && fav.who.act.phase === 'travel' && tieKind(a, fav.who) === 'rival' && dist(a, fav) < dist(fav.who, fav)) {
    const loser = fav.who, alt = s.spots.find(sp => !sp.who && sp !== fav);
    // The loser goes to another free place (a new route, when the town has one to spare), or has no place and goes.
    loser.act.spot = alt || null; loser.path = null; loser.act.repath = true; if (alt) alt.who = loser;
    fav.who = a; return fav;
  }
  const sp = s.spots.find(sp => !sp.who);
  if (sp) sp.who = a;
  return sp || null;
}
// Each frame of a shift at a workplace with places. Returns true once agents.js should choose something else.
export function workStep(a, dt) {
  const act = a.act, s = act.site, sp = act.spot;
  // No place of their own here (taken while they walked, or there never was one): nothing to do, nothing earned.
  if (!sp || sp.who !== a) { act.spot = null; a.breakT = MIND.now + 12; return true; }
  if (act.spot) { a.x += (sp.x - a.x) * Math.min(1, dt * 5); a.y += (sp.y - a.y) * Math.min(1, dt * 5); }
  const serving = a.serve && a.serve.who;
  if (serving) a.facing = Math.atan2(serving.y - a.y, serving.x - a.x);
  else if (a.give && a.give.t > 0 && a.give.to) a.facing = Math.atan2(a.give.to.y - a.y, a.give.to.x - a.x);
  else if (act.spot) a.facing = act.rest ? sp.f + 2.2 : sp.f;
  if (act.spot && dist(a, sp) > 3) a.moving = true;
  act.t -= dt;
  // Halfway through a task, a form (or a box) goes to the colleague across: they turn to each other.
  if (!act.passed && act.t < act.dur * 0.45 && s.kind !== 'cafe') {
    act.passed = true;
    const i = s.spots.indexOf(sp), mate = i >= 0 ? (s.spots[i ^ 1] && holds(s.spots[i ^ 1], s) ? s.spots[i ^ 1].who : s.spots.map(x => x.who).find(w => w && w !== a && holds(w.act.spot || {}, s))) : null;
    if (mate) {
      a.give = { to: mate, t: 0.9 }; mate.recv = { from: a, t: 1.5 }; mate.lookAt = a; mate.lookUntil = G.t + 1.5;
      if (tieKind(a, mate) === 'rival') { a.lookAt = mate; a.lookUntil = G.t + 2.5; }
      // Once a day at each office, the crack: the form goes back the way it came.
      if (s.kind === 'office' && s.cracked !== today() && hashOf(a.id + today()) < 0.3 && say(mate, LINES.office, 140)) s.cracked = today();
    }
  }
  if (act.t > 0 || serving) return false;
  const part = dayPart(a), n = a.needs;
  // The last one behind a counter with people waiting does not walk off: they hold on until someone else is on.
  const alone = s.kind === 'cafe' && (s.queue.length > 0 || part === 'lunch') && !s.spots.some(x => x.who && x.who !== a && onDuty(x.who, s));
  // A curfew (src/civic.js): the task in hand is finished, and that is the last one. A café keeps serving whoever is
  // already in its queue, then shuts.
  const shut = closedAt(s.b);
  // Excused from work by Control's notice (src/civic.js offWork): the task in hand is paid, and that is the last one;
  // after a breather, no more.
  const stay = offWork(a) ? false : shut ? s.kind === 'cafe' && s.queue.length > 0 : alone ? n.food < 95 && n.tired < 95 : (a.tasks || 0) < 6 && n.food < 80 && n.tired < 80 && part !== 'evening' && (part !== 'lunch' || a.job === 'serve');
  if (act.rest) {                               // the end of a breather at the desk: back to it, or off
    act.rest = false;
    if (stay) { act.t = act.dur; act.passed = false; return false; }
  } else {
    // A task done, at their own place: paid once, exactly. After three in a row, a breather where they stand.
    if (dist(a, sp) > 8) { act.t = act.dur; return false; }
    a.money += 6; a.tasks = (a.tasks || 0) + 1;
    SB.planDone(a, 'work');
    if (stay && a.tasks % 3) { act.t = act.dur; act.passed = false; return false; }
    if (stay) { act.rest = true; act.passed = true; act.t = 4 + hashOf(a.id) * 3; return false; }
  }
  a.tasks = 0; a.breakT = MIND.now + 25;
  if (sp && sp.who === a) sp.who = null;
  return true;
}

/* ---------- the café ---------- */

// Standing in step for Lethe, or knocked off balance: the order waits.
const held = x => x.stun > 0 || (!!x.inStep && G.t >= x.inStep.from && G.t < x.inStep.until);
const inQueue = (o, s) => !!o && live(o) && !o.away && !o.out && o.act.type === 'eat' && o.act.cafe === s && o.act.phase === 'queue';
// Which café a hungry person makes for: the nearest with room in its queue.
export function pickCafe(a) {
  let best = null, bd = Infinity;
  for (const s of ST.cafes) { if (s.queue.length >= 1 + s.wait.length || !s.serve || closedAt(s.b)) continue; const d = dist(a, s.b.door); if (d < bd) { bd = d; best = s; } }
  return best;
}
// The end of the queue, where a customer walks to.
export const tailSpot = s => (s.queue.length ? s.wait[Math.min(s.wait.length - 1, s.queue.length - 1)] : s.serve) || s.serve;
// Arrived at the café: a place in the queue, or (full) somewhere else.
export function joinQueue(a, s) {
  if (s.queue.includes(a)) return true;
  if (s.queue.length >= 1 + s.wait.length || closedAt(s.b)) return false;      // shut for a curfew: no new customers
  s.queue.push(a); a.act.phase = 'queue'; a.act.qT = 0;
  return true;
}
// Each frame in the queue: shuffle up to your place, face the counter, and wait to be served.
export function queueStep(a, dt) {
  const act = a.act, s = act.cafe, i = s.queue.indexOf(a);
  if (i < 0) return true;
  act.qT += dt;
  // Given up on it: anyone stuck behind for forty seconds, or at the front for twenty without being served.
  act.headT = i === 0 && !act.served ? (act.headT || 0) + dt : 0;
  if ((act.qT > 40 && i > 0) || act.headT > 20) { leaveQueue(a, s); a.eatCd = MIND.now + 10; return true; }
  const sp = i === 0 ? s.serve : s.wait[i - 1] || s.wait[s.wait.length - 1];
  const dx = sp.x - a.x, dy = sp.y - a.y, d = Math.hypot(dx, dy);
  if (d > 2) { const k = Math.min(d, a.speed * 0.7 * dt) / d; moveEntity(a, dx * k, dy * k); a.moving = true; a.facing = Math.atan2(dy, dx); }
  else { a.facing = act.served ? Math.atan2(act.served.y - a.y, act.served.x - a.x) : sp.f; }
  // Waiting for a companion's order too: they look at each other.
  const c = act.with; if (c && inQueue(c, s) && d <= 2 && !act.served) { a.lookAt = c; a.lookUntil = G.t + 0.4; }
  return false;
}
// Out of the queue, and whoever was serving them stops.
function leaveQueue(a, s) {
  const i = s.queue.indexOf(a); if (i >= 0) s.queue.splice(i, 1);
  const w = a.act.served; if (w && w.serve && w.serve.who === a) w.serve = null;
  a.act.served = null;
}
// The order changes hands: three coins, once, here. A customer who cannot pay is turned away with nothing charged.
function handOver(c, s, w) {
  s.queue.splice(s.queue.indexOf(c), 1);
  if (c.money < 3) { c.act = { type: 'idle', t: 1 }; c.eatCd = MIND.now + 15; return; }
  c.money -= 3; c.meal = 4;
  c.meals = c.mealDay === today() ? c.meals + 1 : 1; c.mealDay = today();
  // A free place to eat, never one somebody is using; none free, and they eat standing where they are.
  const free = s.eat.find(e => !eating(e)) || null;
  if (free) free.by = c;
  Object.assign(c.act, { phase: 'do', t: 4, dur: 4, eatAt: free || null, served: null, by: w });
  c.lookAt = w || null; c.lookUntil = G.t + 1;
  if (w) { w.give = { to: c, t: 0.7 }; w.serve = null; }
  else if (MIND.now - ST.orderT > 90 && quiet() && dist(G.player, s.b.door) < 240 && sees(G.player, s.serve)) {
    ST.orderT = MIND.now;                                   // Lethe serving its own customers, and Iris saw it
    feed('Nobody is behind the counter. The order is waiting on it anyway, steaming, exactly right.', 'info');
  }
}
// Each frame of eating: carry the meal to a place to eat it, face whoever you came with, and finish it.
const eating = e => !!e.by && live(e.by) && e.by.act.type === 'eat' && e.by.act.eatAt === e;
export function mealStep(a, dt) {
  const act = a.act;
  // Their place is theirs, and they get to it in a few seconds; otherwise they eat where they stand.
  // (Only the walk there is timed: once at it, they keep it until they have finished.)
  if (act.eatAt && act.eatAt.by !== a) act.eatAt = null;
  const e = act.eatAt;
  if (e) {
    const dx = e.x - a.x, dy = e.y - a.y, d = Math.hypot(dx, dy);
    if (d > 3 && (act.walkT = (act.walkT || 0) + dt) > 5) { e.by = null; act.eatAt = null; }
    else if (d > 3) { const k = Math.min(d, a.speed * 0.6 * dt) / d; moveEntity(a, dx * k, dy * k); a.moving = true; a.facing = Math.atan2(dy, dx); return false; }
  }
  const c = act.with || companion(a, 90);
  if (c && dist(a, c) < 90) a.facing = Math.atan2(c.y - a.y, c.x - a.x);
  act.t -= dt; a.meal = Math.max(0, act.t);
  if (act.t > 0) return false;
  // A meal takes the edge off. It never clears hunger: back to 35 at best, and wanting another in a while.
  const n = a.needs; n.food = Math.max(Math.min(n.food, 35), n.food - 45);
  a.hp = Math.min(a.maxHp, a.hp + 15); a.meal = 0; a.eatCd = MIND.now + 35;
  if (act.eatAt && act.eatAt.by === a) act.eatAt.by = null;
  SB.planDone(a, 'eat');
  if (a.money >= 3 && a.money <= 5 && ordinary(a)) say(a, LINES.coins(a.money), 120);
  return true;
}
// The counters, once a frame: whoever is first in the queue and standing at the counter is served by a free member
// of staff on duty, or, after a while with nobody there, by Lethe.
function serveCafes(dt) {
  for (const s of ST.cafes) {
    for (let i = s.queue.length - 1; i >= 0; i--) if (!inQueue(s.queue[i], s)) s.queue.splice(i, 1);
    const head = s.queue[0];
    for (const sp of s.spots) { const w = sp.who; if (w && w.serve && (!onDuty(w, s) || w.serve.who !== head || !inQueue(head, s))) w.serve = null; }
    if (!head) continue;
    const there = dist(head, s.serve) < 12;
    // Walked off (or was pushed off) the counter mid-order: the order is off, nothing is charged.
    if (head.act.served && !there) { leaveQueue(head, s); head.act = { type: 'idle', t: 0.5 }; continue; }
    if (!head.act.served && dist(head, s.serve) < 6) {
      let w = null;
      for (const sp of s.spots) if (onDuty(sp.who, s) && !sp.who.serve && sp.who.act.spot) { w = sp.who; break; }
      if (w) { w.serve = { who: head, t: 2 }; head.act.served = w; head.act.alone = 0; }
      else if (!held(head) && (head.act.alone = (head.act.alone || 0) + dt) > 12) handOver(head, s, null);
    }
    const w = head.act.served;
    // Charged only now: still at the counter, still theirs to serve, neither of them held.
    if (w && w.serve && w.serve.who === head && onDuty(w, s) && there && !held(w) && !held(head) && (w.serve.t -= dt) <= 0) handOver(head, s, w);
    else if (w && !(w.serve && w.serve.who === head)) head.act.served = null;
  }
}
// Nobody behind this café's counter: its staff are wanted there (agents.js decide).
export const unstaffed = b => { const s = b && b.site; return !!s && s.kind === 'cafe' && !s.spots.some(x => x.who && live(x.who) && x.who.act.site === s); };
// Iris bought lunch at a counter: a free member of staff looks up. She never queues, and pays and eats exactly as before.
export function servedIris(b) {
  const s = b && b.site, p = G.player;
  if (!s || s.kind !== 'cafe' || !p) return;
  for (const sp of s.spots) if (onDuty(sp.who, s) && !sp.who.serve) { sp.who.lookAt = p; sp.who.lookUntil = G.t + 2; sp.who.give = { to: p, t: 0.7 }; return; }
}

/* ---------- the crowd ---------- */

// The crowd's panic and its phones belong to the street Iris is standing in. While she is in the Hall, Argus has the
// controls, the world is stopped in the gap, or a scene is playing, the street keeps its day but nobody panics or films.
export const crowdOn = () => G.realm === 'sim' && G.control === 'wren' && !!G.player && !G.player.away && !(G.gapStop > 0)
  && !G.dialog && !(G.voice && G.voice.cine && G.voice.until > G.t);
// What counts as an incident: a shot, a crash, something odd and frightening, or a blow that involves Iris, a Shade or
// the Warden. A row between two residents, or a pickpocket, is not the district's business.
const PANIC = new Set(['shot', 'crash', 'guardvault']);
const outsider = e => !!e && e.kind !== 'resident';
// The incident an event belongs to: blows a few metres apart in the same few seconds are one fight.
export function incident(ev) {
  if (!ev) return null;
  const now = MIND.now;
  if (ST.inc.length && ST.inc[0].until < now - 10) ST.inc = ST.inc.filter(i => i.until > now - 10);
  // Only a blow or something frightening starts or feeds an incident: someone running past, or a theft, never does.
  const panic = PANIC.has(ev.kind) || (ev.kind === 'fight' && (outsider(ev.who) || outsider(ev.on)));
  if (ev.kind !== 'fight' && !panic) return null;
  let inc = ST.inc.find(i => i.until > now && Math.hypot(i.x - ev.x, i.y - ev.y) < 200);
  if (!inc) {
    inc = { id: ev.seq, x: ev.x, y: ev.y, until: now + 6, film: new Set(), look: new Set(), panic, fight: ev.kind === 'fight' };
    ST.inc.push(inc); if (ST.inc.length > 8) ST.inc.shift();
  } else { inc.x = ev.x; inc.y = ev.y; inc.until = Math.max(inc.until, now + 3); inc.panic ||= panic; inc.fight ||= ev.kind === 'fight'; }
  return inc;
}
// Someone running straight from an incident carries its alarm (hop 0). Only an alarm-worthy incident.
export function alarmFrom(a, ev) {
  if (!crowdOn()) return;
  const inc = incident(ev);
  if (!inc || !inc.panic || !a || a.bot) return;
  a.alarm = { id: inc.id, x: inc.x, y: inc.y, hop: 0, until: MIND.now + 6 };       // six seconds, however long it goes on
  a.alarmId = inc.id; a.alarmCd = MIND.now + 12;
  ST.alarmUntil = Math.max(ST.alarmUntil, a.alarm.until);
}
// The second wave. Asked on a thought, and only while an alarm is out: up to six people running within 140 px.
// One runner seen moves a timid person, two a calmer one; someone heard but not seen counts half, a familiar face
// one and a half. Each alarm is caught once per person, passed on at most two hops, and lives six seconds.
export function catchAlarm(a) {
  if (!(ST.alarmUntil > MIND.now) || a.bot || a.kin || (a.alarmCd || 0) > MIND.now || !crowdOn()) return null;
  const now = MIND.now;
  let w = 0, from = null, k = 0;
  near(a.x, a.y, 140, o => {
    if (o === a || o.kind !== 'resident' || !o.alarm || o.act.type !== 'flee') return;
    const al = o.alarm;
    if (al.hop >= 2 || al.until < now || a.alarmId === al.id) return;
    if (++k > 6) return false;
    const d = Math.hypot(o.x - a.x, o.y - a.y);
    if (d > 140) return;
    const known = tieKind(a, o) || (a.rel.get(o.id) || 0) > 20;
    w += (sees(a, o) ? 1 : 0.5) * (known ? 1.5 : 1);
    if (!from || al.hop < from.hop) from = al;
  });
  if (!from || w < (a.traits.timid > 0.55 ? 1 : 2)) return null;
  a.alarmId = from.id; a.alarmCd = now + 12;
  a.alarm = { id: from.id, x: from.x, y: from.y, hop: from.hop + 1, until: from.until };
  return from;
}
// How a witness watches: a filmer (particularly curious, a clear view of a fight, 120 to 260 px off, at most two to an
// incident), a sustained look (a handful), or a glance.
export function watchStyle(a, ev, saw) {
  const inc = incident(ev);
  if (!inc) return { style: 'look', inc: null };
  const d = Math.hypot(ev.x - a.x, ev.y - a.y), t = a.traits, curious = (1 - t.timid) * 0.65 + (a.mind ? a.mind.h : 0.5) * 0.35;
  // Filming: this witness saw this blow, and it was a real fight (a Shade, the Warden or Iris in it), on the street.
  const fight = saw && ev.kind === 'fight' && (outsider(ev.who) || outsider(ev.on));
  if (fight && crowdOn() && ordinary(a) && !a.awake && d > 120 && d < 260 && curious > 0.55 && inc.film.size < 2) { inc.film.add(a.id); return { style: 'film', inc }; }
  if (inc.look.size < 5) { inc.look.add(a.id); return { style: 'look', inc }; }
  return { style: 'glance', inc };
}
// Late for work, in the morning: a glance back over the shoulder, twice, and keep walking.
export const late = a => a.act.type === 'work' && a.act.phase === 'travel' && dayPart(a) === 'morning';
export function glance(a, at) { a.glance = { at: { x: at.x, y: at.y }, n: 2, next: G.t }; }
// A filmer keeps filming while the fight is in sight and not too close; the phone goes down otherwise.
export function filmStep(a, dt) {
  const act = a.act, inc = act.inc;
  if ((act.chk = (act.chk || 0) - dt) > 0) return true;
  act.chk = 0.4;
  if (!inc) return false;
  const d = Math.hypot(inc.x - a.x, inc.y - a.y);
  if (d < 90 || d > 320 || !sees(a, { x: inc.x, y: inc.y })) return false;
  if (inc.until > MIND.now) act.t = Math.max(act.t, 0.6);           // still going on: keep the phone up
  act.other = { x: inc.x, y: inc.y };
  return true;
}
// The phone went down. Later, near Iris, the filmer looks at what they got.
export function filmed(a) { if (ordinary(a)) { a.filmed = MIND.now; } }

/* ---------- small things said near Iris ---------- */

const NUM = ['Nothing', 'One', 'Two', 'Three', 'Four', 'Five'];
// The men on the street, for the lines that say 'he' or 'she' about someone (the camp asks the same, src/camp.js).
export const MEN = new Set(['Bram', 'Dario', 'Oskar', 'Hamid', 'Felix', 'Ravi', 'Idris', 'Colm', 'Teo', 'Viktor', 'Hugo', 'Zane', 'Nico', 'Elias', 'Bas', 'Tobiah']);
const he = o => (MEN.has(o.name) ? 'He' : 'She');
export const LINES = {
  coins: n => `${NUM[n] || n}. Oh, good. That's enough for lunch.`,
  office: "That's the last one. Could you just bring me the first one again?",
  waitedGone: o => `${o.name} usually comes out about now.`,
  video: "I got all of it. Look. No, wait. It's just the pavement.",
  // Small talk on the pavement, overheard in passing (passers-by in a ring, src/extras.js; residents chatting).
  overheard: ['Same as yesterday, really.', 'I had the soup again. It was lovely again.', 'Is it Tuesday? It feels like a Tuesday.',
    'She said she would be here at four.', 'Mine came on time. It always does.', 'No, I like it. I like it a lot.',
    "I can't remember what I came out for.", 'Look at that sky. Not a single cloud.', 'We should do this more often.',
    'Did you hear about the bus? No, nor did I.', 'It all just works, doesn\'t it?', 'I was going to say something. It was nice.'],
  // Iris runs into someone, or past them close enough to make them start.
  bumped: ['Oh! Sorry.', 'Careful!', 'Watch it.', 'Excuse me!', 'Steady on.', 'Hey!', 'Mind yourself.'],
  // Iris walks by, close and unhurried: the City's manners.
  greet: ['Afternoon.', 'Lovely day.', 'Hello there.', `Afternoon, ${Nm.iris}.`, 'Mind how you go.'],
  // The second voice in a row, and someone robbed in plain sight.
  row: ['Unbelievable.', "Don't talk to me like that.", 'Fine. Have it your way.'],
  robbed: ['Hey! My coins!', 'Stop! Thief!', 'Did you just...?'],
  // Something no ordinary person does, right in front of them.
  odd: ['Did you see that?', 'How did she...?', 'What on earth?'],
  // Said about the stand-in of someone they knew: o is the one who walked out.
  standIn: {
    couple: o => [`${he(o)} asked me what I take in it.`, 'We bought the cups together.'],
    family: o => [`${he(o)} called me "${MEN.has(o.name) ? 'sir' : 'madam'}". My own ${MEN.has(o.name) ? 'brother' : 'sister'}.`],
    friend: o => [`${he(o)} shook my hand. ${he(o)} has never once shaken my hand.`],
  },
};
// Whether the street may say anything near Iris now: never over a fight, a conversation, a rescue, a warning, Argus, a
// change of world, or one of the story's large lines. Everything incidental (lines, Lethe's order at the counter, the
// second half of a stand-in exchange) asks here first.
export function quiet() {
  const p = G.player;
  if (!p || G.realm !== 'sim' || p.away || G.dialog || G.registrar || p.ko > 0 || G.fade) return false;
  if ((G.tickLine && G.tickLine.until > G.t) || (G.tallyLine && G.tallyLine.until > G.t) || (G.voice && G.voice.until > G.t)) return false;
  return !G.ushers.some(u => u.alive && !u.leaving) && !G.residents.some(r => r.dazed);
}
// One incidental line near Iris, at most every fifteen seconds. Returns whether it was said. It goes to the feed, and
// over the speaker's head too when they are in shot, so the line belongs to a face.
export function say(a, text, range = 150) {
  const p = G.player;
  if (!a || !live(a) || !quiet() || G.t - ST.lineT < 15 || dist(a, p) > range) return false;
  ST.lineT = G.t;
  streetFeed(`${a.name}: "${text}"`);
  bubble(a, text, true);
  return true;
}
// A short spoken line over someone's head, in shot: a passer-by's small talk, a start when Iris runs into them, a row
// seen across the street. Only when the street is quiet (no fight, scene, warning or Max), never stacked: one at a
// time within a few metres, at most one every three seconds anywhere and one every eight from the same mouth.
// Returns whether it showed.
export function bubble(a, text, force = false) {
  if (!a || !text || !quiet()) return false;
  const p = G.player, now = G.t;
  if (Math.hypot(a.x - p.x, a.y - p.y) > 420 || (G.inView && !G.inView(a.x, a.y))) return false;
  if (!force && (now - ST.bubbleT < 3 || now - (a.bubbleT ?? -99) < 8)) return false;
  if (G.floaters.some(f => f.tone === 'say' && f.t < f.life && Math.hypot(f.x - a.x, f.y - a.y) < 90)) return false;
  ST.bubbleT = now; a.bubbleT = now;
  G.floaters.push({ x: a.x, y: a.y, up: 0, owner: a, text, t: 0, life: 2.2 + text.length * 0.045, tone: 'say' });
  return true;
}

/* ---------- what someone is doing, in words ---------- */

const nameOf = o => (o === G.player ? 'you' : o && o.name);
// The street's own phrases for the interaction prompt, or null for describe() to say what it always said.
export function streetSays(a) {
  const act = a.act, doing = act.phase === 'do';
  switch (act.type) {
    case 'eat':
      if (act.phase === 'queue') return act.served ? `being served by ${act.served.name}` : act.with && act.with.act.cafe === act.cafe ? `in the queue with ${act.with.name}` : 'in the queue at the café';
      if (doing && act.cafe !== undefined) return a.coveredBy && a.coveredT > MIND.now ? `eating the lunch ${a.coveredBy} paid for` : a.meals >= 2 ? 'on a second lunch' : 'eating lunch';
      return null;
    case 'work': {
      if (!act.site) return null;
      if (!doing) return null;
      if (a.serve && a.serve.who) return `serving ${nameOf(a.serve.who)}`;
      const s = act.site, gone = s.kind === 'cafe' && s.staff.map(id => G.byId.get(id)).find(o => o && o !== a && !o.bot && o.out);
      if (gone) return `covering for ${gone.name}`;
      if (a.give && a.give.t > 0 && a.give.to) return `passing ${nameOf(a.give.to)} ${PROP[a.job] === 'box' ? 'a box' : 'a form'}`;
      return JOB[a.job] || 'working';
    }
    case 'meet': return act.missing ? `waiting for ${act.missing.name}` : act.other ? (doing ? 'waiting for ' : 'on the way to meet ') + act.other.name : 'waiting for someone';
    case 'home': return act.with && live(act.with) && dist(a, act.with) < 120 ? `walking home with ${act.with.name}` : null;
    case 'watch': return act.style === 'film' ? 'filming the fight' : act.style === 'glance' ? 'glancing over' : null;
    case 'chat': return act.showing && doing && act.other ? `showing ${act.other.name} a video` : null;
    case 'use': return act.seat && act.thing && a.needs.tired > 55 ? (doing ? 'tired, sitting on a bench' : 'looking for somewhere to sit down') : null;
    default: return null;
  }
}

// What a person has in their hands, for both views: a phone, a cup, a form or a box (or nothing).
export function propOf(e) {
  if (e.kind !== 'resident' || !e.act) return null;
  const act = e.act;
  if (act.type === 'watch' && act.style === 'film') return 'phone';
  if (act.type === 'chat' && act.phase === 'do' && act.showing) return 'phone';
  if (act.type === 'eat' && act.phase === 'do') return 'cup';
  // A form or a box changing hands belongs to the task in hand: a fight or a run drops it.
  if (act.type !== 'work' || !act.site) return null;
  if (e.give && e.give.t > 0) return PROP[e.job] || 'cup';
  if (e.recv && e.recv.t > 0) return PROP[e.job] || 'form';
  if (act.type === 'work' && act.site && act.phase === 'do' && !act.rest && act.site.kind !== 'cafe') return PROP[e.job];
  return null;
}
// Hands held out in front: working, serving, eating.
export const busyOf = e => e.kind === 'resident' && !!e.act && ((e.act.type === 'work' && e.act.site && e.act.phase === 'do' && !e.act.rest) || (e.act.type === 'eat' && e.act.phase === 'do'));
// Filming: the phone up at eye height in both hands, the body square to the fight.
export const filmOf = e => e.kind === 'resident' && !!e.act && e.act.type === 'watch' && e.act.style === 'film' && !e.dying && !(e.stun > 0);

/* ---------- once a frame, and on the bus ---------- */

// Everyone's own timers (glances, a form changing hands) and the needs that tire and hunger them, in world seconds.
export function tickPerson(a, dt) {
  const n = a.needs, work = a.act.type === 'work' && a.act.phase === 'do';
  if ((a.give || a.recv) && !work && a.act.type !== 'eat') a.give = a.recv = null;      // interrupted: nothing changes hands
  n.food = Math.min(100, n.food + dt * (work ? 0.4 : 0.3));
  n.tired = Math.min(100, (n.tired || 0) + dt * (work ? 0.63 : 0.28));
  if (a.give) { a.give.t -= dt; if (a.give.t <= 0) a.give = null; }
  if (a.recv) { a.recv.t -= dt; if (a.recv.t <= 0) a.recv = null; }
  const g = a.glance;
  if (g && G.t >= g.next) { a.lookAt = g.at; a.lookUntil = G.t + 0.45; g.n--; g.next = G.t + 1.1; if (g.n <= 0) a.glance = null; }
}

let pend = 0, sayT = 0;
export function updateStreet(dt) {
  ST.paths = 1;                                  // routine routes the town may start next frame (see agents.js decide)
  if (dt <= 0) return;
  for (let i = later.length - 1; i >= 0; i--) if (MIND.now >= later[i].at) { const f = later[i].fn; later.splice(i, 1); f(); }
  serveCafes(dt);
  // Into a protected moment: phones go down and the alarm stops spreading (once, as it starts).
  const on = crowdOn();
  if (!on && ST.on) {
    ST.alarmUntil = -1;
    for (const r of G.residents) { r.alarm = null; if (r.act.type === 'watch' && r.act.style === 'film') { r.act.style = 'look'; r.act.t = Math.min(r.act.t, 1); } }
  }
  ST.on = on;
  for (const s of ST.sites) for (const sp of s.spots) if (sp.who && !holds(sp, s)) sp.who = null;
  if ((sayT -= dt) > 0) return;
  sayT = 1;
  // Once a second: somebody who knew a person meets their stand-in. A beat, once per pair.
  if (pend) return;
  for (const t of ST.ties) {
    if (t.said || !CLOSE.includes(t.k)) continue;
    for (const [x, y] of [[t.a, t.b], [t.b, t.a]]) {
      const me = person(x), them = G.byId.get(y);
      if (!me || !live(me) || me.out || !them || !them.out || !them.standIn || !live(them.standIn)) continue;
      if (dist(me, them.standIn) > 80) continue;
      const lines = LINES.standIn[t.k](them);
      if (!say(me, lines[0], 170)) continue;
      t.said = 1;
      me.lookAt = them.standIn; me.lookUntil = G.t + 2.5;
      // A beat, and the second half joins the first on the same line, so it reads in order.
      if (lines[1]) { pend = 1; afterBeat(() => { pend = 0; const f = G.feed.find(f => f.text === `${me.name}: "${lines[0]}"`); if (f && quiet()) { f.text += ` A beat. "${lines[1]}"`; f.t = G.t; } }, 2.6); }
      return;
    }
  }
}
// A beat later, on world time (a pause holds it).
const later = [];
function afterBeat(fn, secs) { later.push({ fn, at: MIND.now + secs }); }

// A partner can see someone being walked out; someone taken back comes home to the same people.
let wired = false;
export function wireStreet() {
  if (wired) return;
  wired = true;
  listen('out', a => {
    for (const t of tiesOf(a)) {
      const o = person(other(t, a));
      t.gone = o && live(o) && sees(o, a) ? 2 : 1;           // 2: saw it happen
      if (o && t.gone === 2) { o.lookAt = { x: a.x, y: a.y }; o.lookUntil = G.t + 3; }
    }
  });
  listen('taken', a => { for (const t of tiesOf(a)) { t.gone = 0; t.waited = 0; t.said = 0; } });
}

/* ---------- the save ---------- */

// A compact, optional section of the story checkpoint (src/checkpoint.js). Durable things only, by original slot:
//   c  where the street was in its 480-second rhythm
//   r  one short word per person on the street: slot, food, fun, company, tiredness (each 0-25, a quarter of the
//      0-100 scale), coins, then '.' paid meal still in hand (tenths) and '.' meal cooldown left (seconds), if any
//   t  one word per tie that is not exactly as the first afternoon made it: the two slots, kind, affection both
//      ways, favours, missed meetings, flags (knew they went, saw it, waited, said), who paid last
// Queues, places, panics, phones, paths and sightings are never kept. People out of the game keep no row.
// The street's own limit, and the whole checkpoint's (tests hold it under 3000 characters): the street takes only
// the room the rest of the checkpoint leaves.
export const STREET_MAX = 900, SAVE_ROOM = 2980, MONEY = 46655;      // coins: what three base-36 characters hold, both ways
// Gone for good: silenced, or died at the camp. Anyone merely out can be taken back, and keeps their ties.
const dead = r => (r.out ? !!G.camp && G.camp.members.some(m => m.id === r.id && m.gone === 'died') : !r.alive) || (Array.isArray(G.story?.silentIds) && G.story.silentIds.includes(r.id));
const b36 = n => Math.max(0, Math.round(n)).toString(36);
const q4 = v => b36(clamp(v, 0, 100) / 4);
const slotOf = id => (/^r\d{1,2}$/.test(id) ? +id.slice(1) : -1);
export function streetSnapshot(room = STREET_MAX) {
  room = Math.min(room, STREET_MAX);
  if (!ST.sites.length || room < 40) return null;
  const rows = [], ties = [];
  for (const a of G.residents) {
    const i = slotOf(a.id);
    if (i < 0 || i > 35 || a.bot || a.out || !a.needs) continue;
    const n = a.needs, cd = clamp(Math.ceil((a.eatCd || 0) - MIND.now), 0, 35), meal = clamp(Math.round(a.meal * 10), 0, 40);
    let w = b36(i) + q4(n.food) + q4(n.fun) + q4(n.social) + q4(n.tired || 0) + b36(Math.min(a.money, MONEY));
    if (meal || cd) w += '.' + b36(meal) + (cd ? '.' + b36(cd) : '');
    rows.push(w);
  }
  for (const t of ST.ties) {
    const A = G.byId.get(t.a), B = G.byId.get(t.b), i = slotOf(t.a), j = slotOf(t.b);
    // Both out of the street is not the end of it (Lethe can take them back); only someone gone for good is.
    if (!A || !B || i < 0 || j < 0 || dead(A) || dead(B)) continue;
    const ab = Math.round(A.rel.get(t.b) || 0), ba = Math.round(B.rel.get(t.a) || 0), base = t.k === 'rival' ? -20 : 25;
    const flags = (t.gone ? 1 : 0) | (t.gone === 2 ? 2 : 0) | (t.waited ? 4 : 0) | (t.said ? 8 : 0) | (t.favDay === today() ? 16 : 0);
    if (t.seed && ab === base && ba === base && !t.fav && !t.miss && !flags) continue;      // as the roster made it
    ties.push(b36(i) + b36(j) + 'fcmr'[KINDS.indexOf(t.k)] + b36((ab + 100) / 2).padStart(2, '0') + b36((ba + 100) / 2).padStart(2, '0')
      + b36(Math.min(t.fav, 35)) + b36(Math.min(t.miss, 35)) + b36(flags) + (t.favBy === t.b ? 'b' : t.favBy === t.a ? 'a' : ''));
  }
  // Never more than the room it is given: ties that changed least go first (a favour or a loss outlasts a mood).
  const score = w => (parseInt(w[9], 36) ? 4 : 0) + (parseInt(w[7], 36) ? 2 : 0) + (parseInt(w[8], 36) ? 1 : 0);
  ties.sort((x, y) => score(y) - score(x));
  // Then, if still short of room, the people whose day changed least: a meal in hand, then coins, keep a row longest.
  const size = () => rows.join(' ').length + ties.join(' ').length + 34;
  while (ties.length && size() > room) ties.pop();
  rows.sort((x, y) => y.length - x.length);
  while (rows.length && size() > room) rows.pop();
  const out = { v: 1, c: Math.round((((MIND.now + CLOCK.off) % DAY) + DAY) % DAY) };
  if (rows.length) out.r = rows.join(' ');
  if (ties.length) out.t = ties.join(' ');
  return out;
}
// Read back word by word against fixed patterns. Anything that does not fit is dropped; a section that cannot be read
// at all is null (a fresh street), and the rest of the checkpoint is untouched.
const ROW = /^([0-9a-z])([0-9a-p])([0-9a-p])([0-9a-p])([0-9a-p])([0-9a-z]{1,4})(?:\.([0-9a-z]{1,2}))?(?:\.([0-9a-z]{1,2}))?$/;
const TIE = /^([0-9a-z])([0-9a-z])([fcmr])([0-9a-z]{2})([0-9a-z]{2})([0-9a-z])([0-9a-z])([0-9a-v])([ab]?)$/;
// Words that read back are kept as they were written, so the cleaned section is exactly as small as the saved one.
export function cleanStreet(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== 1) return null;
  const c = typeof d.c === 'number' && Number.isFinite(d.c) ? clamp(Math.round(d.c), 0, DAY - 1) : 0;
  const seenR = new Set(), seenT = new Set(), out = { v: 1, c };
  const r = (typeof d.r === 'string' ? d.r.slice(0, 1200).split(' ') : []).filter(w => { const x = readRow(w); if (!x || seenR.has(x.slot)) return false; seenR.add(x.slot); return true; }).slice(0, 36);
  const t = (typeof d.t === 'string' ? d.t.slice(0, 900).split(' ') : []).filter(w => { const x = readTie(w); if (!x) return false; const key = Math.min(x.a, x.b) + ':' + Math.max(x.a, x.b); if (seenT.has(key)) return false; seenT.add(key); return true; }).slice(0, 60);
  if (r.length) out.r = r.join(' ');
  if (t.length) out.t = t.join(' ');
  return out;
}
const p36 = s => parseInt(s, 36);
function readRow(w) {
  const m = ROW.exec(w);                                     // fixed width: slot, four needs, then coins
  if (!m || p36(m[1]) > 35) return null;
  return { slot: p36(m[1]), food: p36(m[2]) * 4, fun: p36(m[3]) * 4, social: p36(m[4]) * 4, tired: p36(m[5]) * 4, money: Math.min(MONEY, p36(m[6])),
    meal: m[7] ? clamp(p36(m[7]) / 10, 0, 4) : 0, cd: m[8] ? clamp(p36(m[8]), 0, 35) : 0 };
}
function readTie(w) {
  const m = TIE.exec(w);
  if (!m) return null;
  const a = p36(m[1]), b = p36(m[2]);
  if (a === b || a > 35 || b > 35) return null;
  return { a, b, k: KINDS['fcmr'.indexOf(m[3])], ab: clamp(p36(m[4]) * 2 - 100, -100, 100), ba: clamp(p36(m[5]) * 2 - 100, -100, 100),
    fav: p36(m[6]), miss: p36(m[7]), flags: p36(m[8]), favBy: m[9] || '' };
}
// On a fresh city, after the story has put the freed and the silenced back where they were.
export function resumeStreet(s) {
  if (!s) return;
  CLOCK.off = (((s.c - MIND.now) % DAY) + DAY) % DAY;      // the same point in the rhythm, on this visit's clock
  const words = (x, read) => (typeof x === 'string' ? x.split(' ').map(read).filter(Boolean) : []);
  for (const r of words(s.r, readRow)) {
    const a = G.byId.get('r' + r.slot);
    if (!a || a.kind !== 'resident' || a.bot || a.out || !a.needs) continue;
    Object.assign(a.needs, { food: r.food, fun: r.fun, social: r.social, tired: r.tired });
    a.money = r.money; a.meal = r.meal; a.eatCd = r.cd ? MIND.now + r.cd : 0;
  }
  for (const r of words(s.t, readTie)) {
    const A = person('r' + r.a), B = person('r' + r.b);
    if (!A || !B || A.kin || B.kin || A.authored || B.authored) continue;           // generated ties never touch the written people
    let t = tiesOf(A).find(t => other(t, A) === B.id);
    if (!t) t = tie(A, B, r.k);
    if (!t) continue;
    t.k = t.seed && (t.k === 'family' || t.k === 'couple') ? t.k : r.k;              // family stays family
    A.rel.set(B.id, r.ab); B.rel.set(A.id, r.ba);
    t.fav = r.fav; t.miss = r.miss; t.gone = r.flags & 2 ? 2 : r.flags & 1 ? 1 : 0; t.waited = r.flags & 4 ? 1 : 0; t.said = r.flags & 8 ? 1 : 0;
    t.favBy = r.favBy === 'a' ? A.id : r.favBy === 'b' ? B.id : null;
    t.favDay = r.flags & 16 ? today() : -1;                                         // already covered a lunch today
  }
}

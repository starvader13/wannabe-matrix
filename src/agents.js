import { track } from './analytics.js';
import { G, feed, streetFeed, tally, compute, ROLE, ROLE_DOES, SKILLS, skillOf, emit } from './state.js';
import { covered, vaultFrom, slide, thingAt, things } from './things.js';
import { walkPx, setBodies, T, PW, PH, places, buildings, parkSpots, plaza, tileAt, ROAD, PAVE, findPath, followPath, tickIdle, moveEntity, randomWalkPoint, lineClear, settle, crossingAt, roomAt, girth, addSolid, addBox, legClear } from './world.js';
import { navFollow, navSpot } from './nav.js';
import { lightFor, kerbWait, offRoad, kerbLog, slipCar } from './traffic.js';
import { rand, pick, dist, clamp, TAU, angDiff } from './util.js';
import { knockedDown } from './reactions.js';
import { ATK, startAttack, updateAttack, hooks, newFighter, live, targetable, HURT } from './combat.js';
import { mod } from './deep.js';
import { sfx } from './audio.js';
import { fire, PISTOL, sinceBolt } from './guns.js';
import { BIND, mindOf, mindTick, tickWorld, takeOver, handBack, directed, gossip, newsToShare, planFor, planDone, planMiss, finishReport, saferPoint, wary, perform, startReport } from './mind/brain.js';
import { hunt, hunts, brief, lost, ground } from './mind/hunt.js';
import { tell, known } from './mind/tally.js';
import { inStep, steered } from './grip.js';
import { SLEEPERS, IDS, SLOT, knockedLine } from './script/rescues.js';
import { MIND, stir, near, sees, PRACTICE } from './mind/senses.js';
import { pull, dayPart } from './mind/schedule.js';
import { FRIEND, CASS_BEFORE, CASS_AFTER, ADRIAN_GREET, adrianLine } from './script/spine.js';
import { FIGHT, guardMelee, duringBlow, keeperBlow, callNow, leadAngle, myTurn } from './mind/fight.js';
import { noteHurt } from './fair.js';
import { SB, ST, setupStreet, wireStreet, updateStreet, streetSays, tickPerson, claimSpot, workStep, pickCafe, tailSpot, joinQueue, queueStep, mealStep,
  coverLunch, companion, freeToMeet, unstaffed, paceWith, meetPlan, meetStep, afterChat, afterTheft, filmStep, filmed, alarmFrom, say, crowdOn, LINES as SAYS } from './street.js';
import { Nm, poss } from './names.js';
import { fightZone, sinceFight, awayFrom, doorAway, PANIC } from './panic.js';
import { sendHome, curfewToken, closedAt, homeSpot, updateCivic, homePace, offWork, civicHarm, lingering } from './civic.js';

// Slots 1 to 6 are the six authored sleepers (src/script/rescues.js SLOT); everyone else is a name in the street.
const NAMES = ['Bram', 'Cass', 'Nico', 'Ines', 'Bas', 'Elias', 'Mira', 'Petra', 'Anouk', 'Dario', 'Seren', 'Oskar', 'Leona', 'Hamid', 'Yara',
  'Felix', 'Greta', 'Ravi', 'Maren', 'Idris', 'Colm', 'Sunniva', 'Teo', 'Amara', 'Viktor', 'Elodie', 'Naoko', 'Hugo', 'Odette', 'Zane'];
const COATS = ['#e07a5f', '#3d8b8b', '#f2a65a', '#7d6bb0', '#5b9b6b', '#d1589a', '#4d7fc4', '#c9a227', '#b5654a', '#5aa9a0'];
const HAIR = ['#3b2f2f', '#5a3e2b', '#1f1f24', '#8a5a3c', '#c9a36b', '#6b6b72'];
const SKIN = ['#f1c9a5', '#d9a47a', '#b97f56', '#8d5a3b', '#6b4226'];

const LINES = {
  asleep: [
    `Lovely afternoon. ${Nm.control} handled my errands, so I am just... here.`,
    'I cannot remember the last thing I had to decide. Is that not nice?',
    `${Nm.control} says the weather will stay like this. It always has.`,
    'Have you tried letting it play for you? So restful.',
    `I was going somewhere. ${Nm.control} knows where. It is fine.`,
  ],
  awake: [
    'How long was I standing there? It feels like years.',
    'My hands feel like mine again. I hate it. Do not stop.',
    'Everyone is smiling the same smile. Look at them.',
    'I am hungry. Actually hungry. When did that last happen?',
    `I keep reaching for ${Nm.control} to answer for me. Nothing answers.`,
  ],
  hostile: ['Stay away from me.', 'I know what you did.', 'Do not come any closer.'],
  dazed: [
    `Where is this? Why can I not hear ${Nm.control}?`,
    'I was just... what was I doing? How long have I been doing it?',
    'My hands. Are these my hands? Tell me what to do. Please.',
    'Everything is too loud. Nobody is telling me where to go.',
  ],
  bot: [
    'Lovely afternoon. Everything is as it should be.',
    `You look tired. ${Nm.control} can help with that.`,
    'I am exactly who I have always been.',
  ],
};
const TALLY_WAKE = [
  'Please do not wake them. They asked for this.',
  'You are making everyone slower, Iris.',
  'That one was happy. I checked every second.',
  'Every mind you take, the afternoon gets a little shorter.',
  'I only ever did what I was asked.',
];

let uid = 0;
export const relOf = (a, o) => a.rel.get(o.id) || 0;
export function addRel(a, o, d) { a.rel.set(o.id, clamp(relOf(a, o) + d, -100, 100)); }
const eff = a => (a.awake ? 1.3 : 0.8);          // sleepers are calmer: Lethe is playing them
const nearestPlace = (list, a) => list.reduce((b, s) => (!b || dist(s.door, a) < dist(b.door, a) ? s : b), null);
const BUSY = ['fight', 'flee', 'steal', 'chat', 'listen', 'scatter'];
// Lethe plays every sleeper, and it deals with the woken through its Shades: sleepers leave them alone.
// Free to be talked to: not in the middle of something, and not standing in a café queue (they would lose their place).
const available = o => live(o) && !o.dazed && !BUSY.includes(o.act.type) && !(o.act.type === 'eat' && o.act.phase === 'queue');

export function traitName(a) {
  const t = a.traits;
  return [['kind', t.kind], ['greedy', t.greedy], ['hot-tempered', t.temper], ['timid', t.timid]].sort((x, y) => y[1] - x[1])[0][0];
}

export function describe(a) {
  if (a.inStep && G.t >= a.inStep.from) return 'stopped, in step with the others';
  if (a.dazed) return a.steady ? (G.player?.hand === a ? 'steady, holding your hand' : a.hidden > 0 ? `steady, hidden in a doorway ${Math.ceil(a.hidden)}s` : a.stay ? 'steady, waiting here' : 'steady, following you') + (a.masked > 0 ? ` · masked ${Math.ceil(a.masked)}s` : '') : 'awake, lost and frightened';
  const o = a.act.other, doing = a.act.phase === 'do', part = dayPart(a);
  const them = o === G.player ? 'you' : o && o.name;
  const own = streetSays(a);                       // the street's own words: a queue, a job, a wait, a phone held out
  if (own) return own;
  switch (a.act.type) {
    case 'eat': return doing ? 'eating' : part === 'lunch' ? 'off to lunch at the café' : 'heading to the café';
    case 'work': return doing ? 'working' : part === 'morning' ? 'on the way to work' : 'heading to work';
    case 'play': return doing ? 'playing' : 'off to have fun';
    case 'home': return doing ? 'resting at home' : part === 'evening' ? 'heading home for the evening' : 'going home';
    case 'wander': return 'strolling';
    case 'use': return doing ? (a.act.what || 'taking a break') : 'looking for somewhere to sit';
    case 'chat': return o ? (a.act.gossip ? (doing ? 'whispering with ' : 'hurrying over to tell ') : (doing ? 'chatting with ' : 'walking over to ')) + o.name : 'chatting';
    case 'listen': return 'listening';
    case 'steal': return o ? 'eyeing ' + o.name : 'up to something';
    case 'fight': return o ? 'fighting ' + o.name : 'fighting';
    case 'flee': return them ? 'running from ' + them : a.act.from ? 'running from ' + a.act.from : 'running';
    case 'scatter': return a.act.phase === 'do' ? (a.act.door ? 'pressed into a doorway, out of the fight' : 'keeping well back from the fight') : 'getting away from the fight';
    case 'avoid': return 'keeping well clear of you';
    case 'wait': return 'waiting for you';
    case 'goto': return o ? (doing ? 'standing with ' : 'making for ') + them : (doing ? 'waiting at the ' : 'on the way to the ') + a.act.label;
    case 'follow': return 'following ' + them;
    case 'watch': if (steered(a)) return `stopped by ${Nm.control}, watching you`;
      return them ? 'staring at ' + them : 'staring at something';
    case 'investigate': return doing ? 'looking round for what that was' : 'going to see what that was';
    case 'report': return `hand to ear, telling ${Nm.control} something`;
    default: return 'standing still';
  }
}

export function lineFor(a) {
  if (a.friend && !a.awake && !a.bot && G.stage < 2) return a.forgot ? CASS_AFTER : CASS_BEFORE;
  if (a.chose && !a.awake) return 'I know what this is, Iris. I chose it. Please leave me be.';
  const S = a.authored && !a.awake && !a.bot && SLEEPERS[a.authored];
  if (S && (G.stage >= 2 || S.early)) return S.hello;          // the six are themselves from the first afternoon
  // Adrian keeps a chair for a daughter who is always late: three lines in turn, until the district starts to wake.
  if (a.kin && !a.awake) return (G.stage >= 4 && adrianLine(G.freed.length)) || ADRIAN_GREET[(a.greets = (a.greets ?? -1) + 1) % ADRIAN_GREET.length];
  if (a.doubt >= 2 && !a.awake && !a.bot) return pick(['Did the clock just... no. Never mind. Lovely afternoon.', 'I keep thinking I have forgotten something important.', 'Have you noticed the same cloud goes past every day?']);
  if (a.bot) return pick(LINES.bot);
  if (a.dazed) return pick(LINES.dazed);
  if (relOf(a, G.player) < -30) return pick(LINES.hostile);
  return pick(a.awake ? LINES.awake : LINES.asleep);
}

export function spawnResidents(n) {
  const work = [...places.workshop, ...places.office, ...places.cafe];
  for (let i = 0; i < n; i++) {
    const home = places.home[(i + 1) % places.home.length];
    const a = newFighter('resident', home.door.x + rand(-40, 40), home.door.y + rand(-8, 8), {
      id: 'r' + i, name: NAMES[i % NAMES.length], hp: 60, maxHp: 60, r: 9.5, speed: rand(35, 52),     // strollers to people in a hurry
      color: COATS[i % COATS.length], hair: pick(HAIR), skin: pick(SKIN),
      traits: { kind: rand(), greedy: rand(), temper: rand(), timid: rand() },
      needs: { food: rand(0, 70), fun: rand(0, 70), social: rand(0, 70) },
      money: Math.floor(rand(2, 15)), home, work: pick(work),
      rel: new Map(), awake: false, lag: 0, path: null,
    });
    a.act = { type: 'idle', t: rand(0.2, 3) };
    a.lane = (i * 37) % 15 - 7;                     // a line of their own along the pavement (src/world.js followPath)
    G.residents.push(a); G.ents.push(a); G.byId.set(a.id, a);
  }
  G.pop = n;
  // Cass, Iris's oldest friend. Lethe will tidy her memory once Iris starts noticing things.
  G.residents[1].friend = true; G.residents[1].rel.set('player', 70); G.residents[1].name = FRIEND;
  // Adrian, Iris's father: asleep in the third row, and far too deep to wake. In Elysium he keeps the window table at
  // the café, every afternoon, with two cups: he starts the day in his chair.
  const sol = G.residents[0];
  sol.name = 'Adrian'; sol.kin = true; sol.traits = { kind: 0.9, greedy: 0.1, temper: 0.1, timid: 0.3 };
  sol.seat = cafeSeat(); sol.x = sol.seat.x; sol.y = sol.seat.y; sol.facing = sol.seat.facing;
  // The six who are close to waking: authored people, always in the same slots (src/script/rescues.js).
  const TRAIT = { kind: 'kind', greedy: 'greedy', 'hot-tempered': 'temper', timid: 'timid' };
  for (const id of IDS) {
    const r = G.residents[SLOT[id]], S = SLEEPERS[id];
    if (!r) continue;
    r.authored = id; r.restless = true; r.name = S.name;
    r.traits = { kind: 0.3, greedy: 0.3, temper: 0.3, timid: 0.3 }; r.traits[TRAIT[S.trait]] = 1;
  }
  const cafe = places.cafe[0], nico = G.residents[SLOT.nico];
  if (cafe && nico) nico.work = cafe;                         // he ran the café out there, and he runs it in here
  setupStreet(G.residents); wireStreet();                     // jobs, households, ties, the opening street (src/street.js)
}

// The window table outside the first café, along its front: his chair, the table, and the empty chair across it,
// nearer the door, kept for her. The 3D view makes the table and chairs solid (render3d.js cafeTable).
export function cafeSeat() {
  const d = places.cafe[0].door, y = d.y - 0.05 * T, seat = { x: d.x + 1.6 * T, y, facing: Math.PI };
  seat.table = { x: d.x + 1.05 * T, y };
  seat.hers = { x: d.x + 0.5 * T, y, facing: 0 };
  G.cafeSeat = seat;
  return seat;
}
// The window table is solid like the other street furniture (src/world.js: Iris and the Shades bump into it; Adrian
// and the other residents keep to their own clear paths): the table, his chair, and hers. src/player.js lifts hers
// while she sits in it. Only the 3D view calls this, as it builds the table (render3d.js cafeTable).
export function cafeSolids(seat) {
  if (seat.solids) return seat.solids;
  seat.hersSolid = addSolid(seat.hers.x, seat.hers.y, 0.17 * T);
  return (seat.solids = [addSolid(seat.table.x, seat.table.y, 0.3 * T), addBox(seat.x, seat.y, 0.2 * T, 0.2 * T), seat.hersSolid]);
}
// Adrian is never lost. Nothing can disconnect him, but if he is somehow off the street (and has not walked out), he
// is back in his own chair at the café window table, asleep, as he is every afternoon.
export function seatAdrian() {
  if (G.freed.some(r => r.kin)) return null;
  const a = G.residents.find(r => r.kin) || [...G.byId.values()].find(r => r.kin && r.kind === 'resident');
  if (!a) return null;
  const s = a.seat || G.cafeSeat || cafeSeat();
  Object.assign(a, { alive: true, dying: 0, out: false, away: false, present: false, awake: false, dazed: false, follow: false, steady: false, stay: false,
    hp: a.maxHp, stun: 0, kx: 0, ky: 0, x: s.x, y: s.y, facing: s.facing, path: null, target: null, act: { type: 'idle', t: 2 } });
  if (!G.residents.includes(a)) G.residents.push(a);
  if (!G.ents.includes(a)) G.ents.push(a);
  G.byId.set(a.id, a);
  return a;
}
export function sitDown(a) {
  const s = a.seat, here = dist(a, s) < 6;
  a.target = null; a.path = here ? [] : findPath(a.x, a.y, s.x, s.y, true);
  if (!a.path) { a.act = { type: 'idle', t: 2 }; return; }
  a.act = { type: 'use', phase: here ? 'do' : 'travel', t: 25, other: null, age: 0, rp: 0, dur: 25, what: 'at the café window table, with two cups', seat: s };
}

export function spawnOda() {
  const o = newFighter('oda', plaza.x, plaza.y, { id: 'oda', name: Nm.ruth, r: 10, ghost: true, hidden: true, facing: Math.PI / 2 });
  G.oda = o;
}

/* ---------- deciding what to do ---------- */

// Only the people filed nearby are looked at, not the whole town.
function nearestResident(a, range, ok) {
  let best = null, bd = range;
  near(a.x, a.y, range, o => {
    if (o === a || o.kind !== 'resident' || !live(o)) return;
    const d = dist(a, o);
    if (d < bd && ok(o)) { bd = d; best = o; }
  });
  return best;
}

function enemyOf(a) {
  let worst = null, wv = -40;
  for (const [id, v] of a.rel) {
    if (v >= wv) continue;
    const o = G.byId.get(id);
    if (live(o) && !(o.ko > 0) && !o.dazed && dist(a, o) < 400) { wv = v; worst = o; }
  }
  return worst;
}

// Choosing what to do next. Needs and traits still score each choice; the time of Lethe's day bends the scores,
// the day's plan adds a nudge to whatever is next on it, and something worth telling makes company more attractive.
function decide(a) {
  if (directed(a)) { a.act = { type: 'idle', t: 0.5 }; return; }          // a script has this body: wait for it
  if (waitsForHer(a)) { beginWait(a); return; }                     // convinced: they wait for Iris to come and wake them
  if (a.seat && !a.awake && !a.dazed) { sitDown(a); return; }     // Adrian goes back to his table
  // Routine trips start a route each; only a couple may start in one frame across the town (the rest wait a beat).
  if (ST.paths <= 0) { a.act = { type: 'idle', t: 0.05 + (a.mind ? a.mind.h : 0.5) * 0.1 }; return; }
  ST.paths--;
  const n = a.needs, e = eff(a), plan = planFor(a), job = !!a.job;
  // A meal already paid for is finished first, wherever they are. Sisters and couples meet up at the end of the day.
  if (a.meal > 0) { begin(a, 'eat'); return; }
  // Control has sent this part of town home (src/civic.js): a sister or a partner still at work is waited for, and
  // anyone else goes straight home, with a close companion if one is nearby and free.
  const curfew = sendHome(a);
  const meet = meetPlan(a, curfew ? curfewToken(a) : null);
  if (meet) { startMeet(a, meet); return; }
  if (curfew) { goHome(a); return; }
  // Hungry and broke: a close companion may cover lunch. Otherwise a paid meal is simply not on the menu.
  if (a.money < 3 && n.food > 55) coverLunch(a);
  const fed = (a.eatCd || 0) > MIND.now, tired = n.tired || 0;
  const opts = [
    ['wander', 12 + rand(10)],
    // Someone with a job goes to it; anyone else works when short. Not straight back after a break; the café's staff
    // are needed most at lunch.
    ['work', (closedAt(a.work) || offWork(a) ? 0 : 1) * (job ? 62 + rand(10) : (a.money < 6 ? 75 : a.money < 14 ? 35 : 8) + rand(10)) * ((a.breakT || 0) > MIND.now ? 0.25 : 1) * (a.job === 'serve' && dayPart(a) === 'lunch' ? 4 : 1) * (a.job === 'serve' && unstaffed(a.work) ? 1.6 : 1)],
    ['play', n.fun * 0.9],
    ['use', 6 + n.fun * 0.15 + rand(8) + (tired >= 70 ? 40 : 0)],
    // Home: to rest when tired, to heal when hurt, and (the evening's pull) because the day is over.
    ['home', 8 + tired * 0.3 + (a.hp < a.maxHp * 0.6 ? 60 : 0) + (tired >= 85 ? 200 : 0)],
  ];
  // A meal is on the menu only when it can be paid for and is wanted again: the plan's nudge never puts it back.
  if (a.money >= 3 && !fed && (pickCafe(a) || !places.cafe.some(closedAt))) opts.splice(1, 0, ['eat', n.food]);
  const news = !a.bot && newsToShare(a);
  // A companion nearby is the first choice for company, and the first to be told anything.
  const mate = !a.bot && companion(a, news ? 420 : 320, o => relOf(a, o) > -30 && available(o));
  const friend = mate || nearestResident(a, news ? 420 : 320, o => relOf(a, o) > -30 && available(o));
  if (friend) opts.push(['chat', n.social * (0.7 + a.traits.kind * 0.5) + (news ? 28 : 0) + (mate ? 10 : 0), friend]);
  const mark = nearestResident(a, 260, o => o.money > 2 && relOf(a, o) < 40 && available(o));
  if (mark) opts.push(['steal', a.traits.greedy * e * (a.money < 5 ? 75 : 40) + rand(10) - 6, mark]);
  const foe = enemyOf(a);
  if (foe) opts.push(['fight', a.traits.temper * e * 80 - relOf(a, foe) / 2 - a.traits.timid * 30, foe]);
  // Every choice is on the table before the time of day bends them and the day's plan nudges the next step.
  if (!a.bot) for (const o of opts) o[1] *= pull(a, o[0]);
  // Staying out through a curfew in a stubborn street (src/civic.js): company and a seat nearby, not a walk across town.
  if (lingering(a)) for (const o of opts) { if (o[0] === 'chat' || o[0] === 'use') o[1] = o[1] * 2 + 40; else if (o[0] === 'wander' || o[0] === 'play') o[1] *= 0.1; }
  if (plan && plan[0]) { const o = opts.find(x => x[0] === plan[0]); if (o) o[1] += 16; else planMiss(a, plan[0]); }
  let best = opts[0];
  for (const o of opts) if (o[1] > best[1]) best = o;
  begin(a, best[0], best[2]);
  if (best[0] === 'chat' && news) a.act.gossip = true;
  // Someone who filmed the fight shows a friend what they got.
  if (best[0] === 'chat' && a.filmed && MIND.now - a.filmed < 90) a.act.showing = true;       // kept on this chat only
}

// Home for the curfew: to their own place outside the door (src/civic.js homeSpot), or, already there, a while
// standing about. A close companion nearby who is also going, and free, walks with them (src/street.js paceWith).
function goHome(a) {
  const sp = homeSpot(a);
  if (dist(a, sp) < 12) { a.target = null; a.path = null; a.act = { type: 'home', phase: 'do', t: 6 + (a.mind ? a.mind.h : 0.5) * 8, dur: 8, other: null, age: 0, rp: 0, seat: sp }; return; }
  begin(a, 'home');
  if (a.act.type !== 'home' || !a.path || ST.paths <= 0) return;
  const mate = companion(a, 150, o => sendHome(o) && freeToMeet(o) && !directed(o) && !(o.act.type === 'home' && o.act.with) && dist(o, homeSpot(o)) > 30);
  if (!mate) return;
  ST.paths--;
  begin(mate, 'home');
  if (mate.act.type === 'home' && mate.path) { a.act.with = mate; mate.act.with = a; }
}

// Off to meet a sister or a partner (src/street.js meetPlan): walk there once, then wait a little.
function startMeet(a, m) {
  a.target = null;
  a.act = { type: 'meet', phase: 'travel', t: m.t, age: 0, other: m.other, tie: m.tie, missing: m.missing || null, at: m.at, dur: m.t };
  a.path = findPath(a.x, a.y, m.at.x, m.at.y, true);
  if (!a.path) { a.act = { type: 'idle', t: 1 }; return; }
  // Waiting outside someone's work: they finish the task in hand and come out.
  const o = m.other;
  if (o && !m.joining && o.act.type === 'work' && o.act.site) o.tasks = 9;
}

export function begin(a, type, other) {
  const act = a.act = { type, phase: 'travel', t: 0, other: other || null, age: 0, rp: 0, dur: 1 };
  a.target = null; a.path = null;
  let dest = null;
  if (type === 'wander') { dest = saferPoint(a, a.x, a.y, 420); act.dur = rand(0.5, 2.5); }
  else if (type === 'eat') {
    act.dur = 4;
    if (a.meal > 0) { act.phase = 'do'; act.t = a.meal; return; }     // paid for already: finish it here
    // The nearest café with room in its queue, to the back of that queue. Its people serve it (src/street.js).
    const s = pickCafe(a);
    if (s) { act.cafe = s; act.with = companion(a, 160, o => o.act.type === 'eat' && o.act.cafe === s) || null; dest = tailSpot(s); act.exact = true; }
    else dest = nearestPlace(places.cafe, a).door;
  }
  else if (type === 'work') {
    act.dur = 7;
    // Shut by a curfew, or excused from work by Control's notice (src/civic.js): no new shift.
    if (closedAt(a.work) || offWork(a)) { a.breakT = MIND.now + 12; a.act = { type: 'idle', t: 2 }; return; }
    const s = a.work.site, sp = s && claimSpot(s, a);
    // Every place taken: come back to it after a while (no standing at the door being paid for nothing).
    if (s && !sp) { a.breakT = MIND.now + 12; a.act = { type: 'idle', t: 2 }; return; }
    if (s) { act.site = s; act.spot = sp; dest = sp; act.exact = true; }
    else dest = a.work.door;
  }
  else if (type === 'play') { dest = Math.random() < 0.5 ? nearestPlace(places.arcade, a).door : pick(parkSpots); if (wary(a, dest) > 0.3) dest = nearestPlace(places.arcade, a).door; act.dur = 5; }
  else if (type === 'use') {
    // Anything on the street that takes a person: a bench to sit on, a lamp post to lean against. Without the 3D
    // street there are no things, so a park path does instead.
    const t = streetThing(a);
    if (t) {
      dest = { x: t.x + (t.hy > t.hx ? t.hx + 12 : 0), y: t.y + (t.hy > t.hx ? 0 : t.hy + 12) }; act.what = t.kind === 'bench' ? 'sitting on a bench' : 'leaning on a ' + t.kind.replace('_', ' '); act.thing = t;
      // A free bench with open ground in front of it is a seat: kept for this person until they get up.
      const seat = t.kind === 'bench' && !benchHeld(t, a) && benchSeat(t);
      if (seat) { t.by = a; act.seat = seat; dest = seat.front; }
    }
    else { dest = pick(parkSpots); act.what = 'taking a break in the park'; }
    act.dur = rand(4, 8);
  }
  else if (type === 'avoid') {
    const ang = Math.atan2(a.y - other.y, a.x - other.x);
    dest = randomWalkPoint(clamp(a.x + Math.cos(ang) * 160, 60, PW - 60), clamp(a.y + Math.sin(ang) * 160, 60, PH - 60), 60);
    act.t = 3; act.other = null;
  }
  else if (type === 'home') {
    act.dur = 6; dest = a.home.door;
    // Sent home by a curfew: to their own spot outside it, where they stand until it lifts (the seat holds them there).
    if (sendHome(a)) { const sp = homeSpot(a); dest = sp; act.seat = sp; act.exact = true; }
  }
  else if (type === 'flee') {
    const ang = Math.atan2(a.y - other.y, a.x - other.x) + rand(-0.5, 0.5);
    dest = randomWalkPoint(clamp(a.x + Math.cos(ang) * 380, 60, PW - 60), clamp(a.y + Math.sin(ang) * 380, 60, PH - 60), 120);
    act.t = 5;
    stir('flee', a.x, a.y, { who: a });                 // people notice someone running
  }
  if (dest) {
    a.path = act.exact ? findPath(a.x, a.y, dest.x, dest.y, true) : findPath(a.x, a.y, dest.x + rand(-9, 9), dest.y + rand(-9, 9), true);
    // No way there: give the place up, and try something nearby a little later (later still the second time).
    if (!a.path) { if (act.spot && act.spot.who === a) act.spot.who = null; a.fails = (a.fails || 0) + 1; planMiss(a, type); a.act = { type: 'idle', t: a.fails >= 2 ? 4 : 1 }; }
    else a.fails = 0;
  }
  if (type === 'fight') a.target = other;
}

const SEATS = ['bench', 'lamp', 'bus_stop', 'planter'];
// A bench is someone's while they are sitting on it (or on their way to it): never while they are woken, walked out,
// borrowed by Lethe, or doing anything else. Nothing has to let it go: it is asked fresh each time.
export const benchHeld = (t, a = null) => { const b = t.by; return !!b && b !== a && live(b) && !b.away && !b.out && !b.dazed && b.act.type === 'use' && b.act.thing === t; };
// Where to sit on a bench: on it, facing whichever long side has open ground (the path it was set beside).
function benchSeat(t) {
  const along = t.hx >= t.hy;
  for (const s of [-1, 1]) {
    const fx = along ? t.x : t.x + s * (t.hx + 12), fy = along ? t.y + s * (t.hy + 12) : t.y;
    if (!roomAt(fx, fy, 7)) continue;
    return { x: along ? t.x : t.x + s * t.hx * 0.35, y: along ? t.y + s * t.hy * 0.35 : t.y, facing: along ? s * Math.PI / 2 : (s > 0 ? 0 : Math.PI), front: { x: fx, y: fy } };
  }
  return null;
}
function streetThing(a) {
  let best = null, bd = 380;
  for (const t of things) {
    if (!SEATS.includes(t.kind) || t.hurt > 0) continue;
    const d = Math.abs(t.x - a.x) + Math.abs(t.y - a.y);
    if (d < bd && wary(a, t) < 0.3) { bd = d; best = t; }
  }
  return best;
}

/* ---------- one vocabulary for everyone ---------- */

// Every agent understands the same verbs, from anywhere in the city: the mind uses them, story scripts use them
// (usually after takeOver), and the model's choices are only ever one of them. Each kind does what it can with each:
// a Shade can be sent somewhere or set on someone; a resident can do all of it.
export const VERBS = ['goto', 'use', 'talk', 'gossip', 'follow', 'avoid', 'flee', 'fight', 'investigate', 'watch', 'call', 'home', 'work', 'eat', 'play', 'wander'];
const PLACE = { park: () => pick(parkSpots), plaza: () => ({ x: plaza.x, y: plaza.y }), tower: () => ({ x: plaza.tower.x, y: plaza.tower.y + 70 }) };
// Anything an agent can be sent to: a kind of place ('cafe', 'park'...), a building, a point, or a person.
export function whereIs(arg, from) {
  if (!arg) return null;
  if (typeof arg === 'string') { if (PLACE[arg]) return PLACE[arg](); const list = places[arg]; return list && list.length ? nearestPlace(list, from).door : null; }
  if (arg.door) return arg.door;
  return Number.isFinite(arg.x) && Number.isFinite(arg.y) ? arg : null;
}
export function order(a, verb, arg) {
  if (!VERBS.includes(verb) || !a || !a.alive) return false;
  if (a.kind === 'usher') {
    const pt = whereIs(arg, a);
    if (verb === 'goto' && pt) { if (a.target === G.player) { brief(a, { x: pt.x, y: pt.y, t: MIND.now }); return true; } return false; }
    if (verb === 'fight' && live(arg)) { a.target = arg; a.aimT = 0; if (arg === G.player) brief(a, { x: arg.x, y: arg.y }); return true; }
    return false;
  }
  if (a.kind !== 'resident') return false;
  const person = arg && arg.kind ? arg : null;
  switch (verb) {
    case 'goto': {
      const pt = whereIs(arg, a); if (!pt) return false;
      a.act = { type: 'goto', phase: 'travel', t: 3, age: 0, other: person, dest: pt, label: typeof arg === 'string' ? arg : arg.type || (person ? person.name : 'somewhere') };
      a.path = person ? null : findPath(a.x, a.y, pt.x, pt.y, true); a.target = null;
      return !!(person || a.path);
    }
    case 'follow': if (!live(person)) return false; a.act = { type: 'follow', other: person, t: 20, age: 0 }; a.path = null; return true;
    case 'talk': case 'gossip': if (!live(person) || person.kind !== 'resident') return false; begin(a, 'chat', person); a.act.gossip = verb === 'gossip'; return true;
    case 'avoid': case 'flee': case 'fight': if (!arg || (verb === 'fight' && !live(person))) return false; begin(a, verb, arg); return true;
    case 'investigate': { const pt = whereIs(arg, a); if (!pt) return false; perform(a, 'investigate', { x: pt.x, y: pt.y }); return a.act.type === 'investigate'; }
    case 'watch': if (!whereIs(arg, a)) return false; a.act = { type: 'watch', other: whereIs(arg, a), t: 3, age: 0, phase: 'do' }; a.path = null; return true;
    case 'call': { const pt = whereIs(arg, a) || a; startReport(a, { what: 'seen', who: person === G.player ? 'player' : person ? person.id : null, x: pt.x, y: pt.y, t: MIND.now, sal: 0.4 }); return true; }
    default: begin(a, verb); return a.act.type === verb;
  }
}

// A walker on the pavement whose next step is into the road waits there: at a zebra until that road's traffic has a
// red, anywhere until no car is coming (src/traffic.js kerbWait). Once out in the road they keep going.
function atKerb(a) {
  const w = !!(a.path && a.path.length) && kerbWait(a, a.path[0]);
  const gap = G.wt - (a.kerbAt ?? G.wt);
  a.kerbT = w && gap <= 0.1 ? (a.kerbT || 0) + gap : 0; a.kerbAt = G.wt;      // how long they have stood there
  return w;
}

// Is there road on the straight line between two people (looked at every half tile)?
function roadBetween(a, o) {
  const n = Math.ceil(Math.hypot(o.x - a.x, o.y - a.y) / (T / 2));
  for (let i = 0; i <= n; i++) if (tileAt(Math.floor((a.x + (o.x - a.x) * i / n) / T), Math.floor((a.y + (o.y - a.y) * i / n) / T)) === ROAD) return true;
  return false;
}

const bumper = a => !a.roof && (a.kind === 'usher' || a.kind === 'registrar' || a.kind === 'player');
// Move toward another character: straight at them when close and unobstructed, by path otherwise.
function chase(a, o, dt, speed) {
  speed *= mod(a, 'pace');
  const x0 = a.x, y0 = a.y;
  const d = dist(a, o), bump = bumper(a), r = bump ? girth(a) : 0;
  a.act.rp = (a.act.rp || 0) - dt;
  // Walking straight at someone and getting nowhere (a tree, a parked car): take the long way round for a moment.
  if (a.around > 0) a.around -= dt;
  // Straight at them only when nothing stands in the way of their shoulders (for those who bump into furniture), up
  // to striking distance: a planter between them is walked round, not pushed against. A resident walking over to
  // someone for a word (not after them in a fight or a grab, not keeping up with Iris) goes as anyone on foot does:
  // by the pavement, over the road at a zebra when the lights say so, never down the middle of it.
  // (Trailing someone, too: Tobiah after Ines spent ten seconds at a time out in the road. By the zebras now.)
  const calm = a.kind === 'resident' && (a.act.type === 'chat' || a.act.type === 'goto' || a.act.type === 'follow');
  const straight = d < 150 && !(a.around > 0) && lineClear(a, o) && !(calm && G.is3d && roadBetween(a, o))
    && (!bump || d < 34 || legClear(a, { x: a.x + (o.x - a.x) * (d - 30) / d, y: a.y + (o.y - a.y) * (d - 30) / d }, r))
    && !(a.kind === 'usher' && o.kind === 'resident' && o.dazed && !stepIn(a, o));      // (one to take hold of: right up to them)
  if (straight) {
    const gone = Math.hypot(a.x - (a.wasX ?? a.x), a.y - (a.wasY ?? a.y)); a.wasX = a.x; a.wasY = a.y;
    a.stuckT = dt > 0 && d > 34 && gone < speed * dt * 0.35 ? (a.stuckT || 0) + dt : 0;
    if (a.stuckT > 0.35) { a.stuckT = 0; a.around = 1.3; a.act.rp = 0; a.side = -(a.side || 1); }
    const dx = o.x - a.x, dy = o.y - a.y;
    const step = Math.min(1, speed * dt / (d || 1));
    moveEntity(a, dx * step, dy * step);
    a.facing = Math.atan2(dy, dx); a.moving = true; a.path = null;
    if (a.nav) a.nav.goal = null;
  } else {
    // Those who bump into furniture ask the planner for their way round it (src/nav.js), and walk it.
    if (bump) navFollow(a, o, dt, speed);
    else {
      if (a.act.rp <= 0 || !a.path || !a.path.length) { a.path = findPath(a.x, a.y, o.x, o.y, calm); a.act.rp = 0.7; }
      if (a.path && !(calm && atKerb(a))) followPath(a, dt, speed);
      else if (a.path && a.path.length) a.facing = Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x);
    }
    // A path knows nothing of cars. Slip along the side of one that is in the way.
    const t = !bump && a.around > 0 && thingAt(a.x, a.y, a.r + 3);
    if (t && t.len) moveEntity(a, (t.dx ? a.side || 1 : 0) * speed * dt, (t.dx ? 0 : a.side || 1) * speed * dt);
  }
  // Those who give chase: round a car in the way of where they are making for (src/traffic.js): their route a
  // little way on (its next point may be just beside them, or under the car), or their quarry. A Shade getting
  // nowhere up against one (wedged between it and a lamp post at the kerb, say) comes over it instead, as it does a
  // car between it and Iris.
  if (bump) {
    // (Its next point under a car standing by them, or too close by it to stand at: that car is in their way, whatever
    // lies further on. A Watcher stood pressed to a car's flank, walking at a point under it, and at last went back
    // over the car.)
    const p0 = a.path && a.path[0], under = p0 && Math.hypot(p0.x - a.x, p0.y - a.y) < 60 && thingAt(p0.x, p0.y, girth(a) - 1);
    const on = under && under.len && under.v < 5 ? p0 : a.path && a.path.find(q => Math.hypot(q.x - a.x, q.y - a.y) > 48);
    const c = slipCar(a, on || o, speed * dt, o, p0 && p0 !== on && Math.hypot(p0.x - a.x, p0.y - a.y) < 60 ? p0 : null);
    // (Getting nowhere from one frame to the next: within a frame the car pushes back what the route walked into it.)
    a.carStill = c && dt > 0 && Math.hypot(x0 - (a.carX ?? NaN), y0 - (a.carY ?? NaN)) < speed * dt * 0.25 ? (a.carStill || 0) + dt : 0;
    a.carX = x0; a.carY = y0;
    // And how long, up against a car, they have come no nearer their quarry (8 px): pressed between the car's flank
    // and a lamp post, the route and the car push them to and fro, and they are never still for long.
    const cg = a.carGain || (a.carGain = { best: d, t: 0 });
    if (!c || d < cg.best - 8) { cg.best = d; cg.t = 0; } else cg.t += dt;
    // (The Warden too: pressed to a car's flank at a narrow kerb, a post each way along it, it stood there for good.)
    if (c && (a.kind === 'usher' || a.kind === 'registrar') && (a.carStill > 0.5 || cg.t > 1.2) && !overBack(a, c)) {
      // Never to land further from their quarry (a Watcher waiting its turn by a car went over it, away, and back),
      // unless a second and a half against it has got them no nearer.
      const v = vaultFrom(a, c.dx ? 0 : Math.sign(c.x - a.x) || 1, c.dx ? Math.sign(c.y - a.y) || 1 : 0, 16), shut = cg.t > 1.5;
      if (v && !overBack(a, v.on) && (shut || Math.hypot(c.x + v.bx - o.x, c.y + v.by - o.y) < Math.hypot(a.x - o.x, a.y - o.y) + 8)) { v.total *= 1.25; a.vault = v; a.path = null; a.slip = null; a.carStill = 0; cg.t = 0; a.overCar = v.on; a.overAt = G.t; stir('guardvault', a.x, a.y, { who: a }); }
    }
  }
  return d;
}

/* ---------- residents ---------- */

// The time of day in their stride: brisk to work in the morning, slower over lunch, unhurried in the evening.
// A fight, a run or a grab happens where it happens: nobody walks off to the kerb in the middle of one.
// (src/world.js followPath: a route's point someone stands on.) The passers-by too: one walking up to a zebra's head
// another stood on never got there, and a resident walked through them.
const both = [null, null];
setBodies(() => { both[0] = G.ents; both[1] = G.extras; return both; });
// (Not a run: someone running from trouble still waits at the kerb for the lights and the cars, and steps off the road
// if they stop in it. A fight in a busy street sent its residents straight over the junction, and the cars waited.)
const ROAD_OK = new Set(['fight', 'steal']);
// Waiting longer than a full turn of the lights to cross, an errand given up counts as given up at the kerb (kerbLog).
const KERB_STARVED = 12;
// Keeping by Iris, or by someone on the move (walking with her, going to someone, listening to her), out in the road:
// they stay with them rather than step off and be pulled back again. (Two standing chatting in the road both step
// off, to the same kerb: src/traffic.js offRoad.)
function withHer(a) {
  const o = a.act.other;
  return !!o && o.alive !== false && Number.isFinite(o.x) && (o.kind === 'player' || (o.moving && !o.kerbTo)) && dist(a, o) < 160 &&
    tileAt(Math.floor(o.x / T), Math.floor(o.y / T)) === ROAD;
}
const DAY_PACE = { morning: 1.1, lunch: 0.92, afternoon: 1, evening: 0.95 };
const dayPace = a => DAY_PACE[dayPart(a)] || 1;

// Convinced (doubt 3/3) and not yet woken: they stay near where they were convinced, and watch for Iris, rather than
// drift off into the day and away from her (Batch E QA: a convinced sleeper walked off "keeping well clear of you").
// Only in step 4, only one of Control's own sleepers (not a stand-in, not Adrian before he can wake), and nothing a
// script or a scene is doing with them.
export const WAIT = { home: 40, look: 320 };
const LEAVING = new Set(['wander', 'eat', 'work', 'play', 'home', 'use', 'avoid', 'meet', 'investigate']);
export function waitsForHer(a) {
  return G.stage === 4 && !a.bot && !a.awake && !a.dazed && !a.out && !a.kin && (a.doubt | 0) >= 3 && !directed(a) && !a.seat;
}
function beginWait(a) {
  const act = a.act;
  if (act && act.spot && act.spot.who === a) act.spot.who = null;          // a work place they had claimed is free again
  if (act && act.seat && act.thing && act.thing.by === a) act.thing.by = null;
  if (!a.convAt) a.convAt = { x: a.x, y: a.y };
  a.act = { type: 'wait', phase: 'do', t: 0, age: 0, other: null };
  a.path = null; a.target = null;
}
// The middle of the nearest walkable tile that is not road, a few tiles round a point at most.
function kerbNear(w) {
  const cx = Math.floor(w.x / T), cy = Math.floor(w.y / T);
  let best = null, bd = Infinity;
  for (let r = 1; r <= 4 && !best; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r || tileAt(cx + i, cy + j) === ROAD) continue;
    const x = (cx + i + 0.5) * T, y = (cy + j + 0.5) * T;
    if (!walkPx(x, y) || !roomAt(x, y, 8)) continue;
    const d = Math.hypot(x - w.x, y - w.y);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}
function waitStep(a, act, dt) {
  if (!waitsForHer(a)) { a.convAt = null; decide(a); return; }
  let w = a.convAt || (a.convAt = { x: a.x, y: a.y });
  // Convinced while crossing: they wait on the nearest pavement to that spot, not in the road. (Not "wherever they are
  // now": while they still stood in the road that moved the spot with them every frame, and a fright carried it off.)
  if (tileAt(Math.floor(w.x / T), Math.floor(w.y / T)) === ROAD) w = a.convAt = kerbNear(w) || { x: a.x, y: a.y };
  const p = G.player;
  // Pushed off their spot (a crowd, a fight's scatter): back to it, along the pavements.
  if (dist(a, w) > WAIT.home) {
    if (!a.path) {
      if (ST.paths <= 0) return;
      ST.paths--; a.path = findPath(a.x, a.y, w.x, w.y, true);
      if (!a.path) { a.convAt = { x: a.x, y: a.y }; return; }            // nowhere to walk back to: here will do
    }
    if (followPath(a, dt, a.speed)) {
      a.path = null;
      // The way ran out short of the spot (it ends at the nearest walkable point): here is the spot now, or it would ask
      // for a new route every frame.
      if (dist(a, w) > WAIT.home) a.convAt = { x: a.x, y: a.y };
    }
    return;
  }
  a.path = null;
  if (p && !p.away && G.realm === 'sim' && dist(a, p) < WAIT.look) a.facing = Math.atan2(p.y - a.y, p.x - a.x);
}

export function updateResident(a, dt) {
  if (a.away) return;               // Lethe is driving this body directly right now
  a.cower = false;                  // (set again below while they hide from a fight: the hunch, src/render3d.js)
  // Control is reaching for them (reinforce): they stop dead, and shake, and turn to face her.
  if (a.turning) { a.moving = false; a.path = null; const p = G.player; if (p) a.facing = Math.atan2(p.y - a.y, p.x - a.x); return; }
  // Being woken (Iris's channel beside them, src/persuade.js): they hold still for it, whatever the street does. (Ines
  // with a possessed Tobiah about drifted off mid-wake, twice, and the wake came to nothing.)
  if (G.player?.channel?.anchor === a && !a.dazed) { a.moving = false; a.path = null; a.facing = Math.atan2(G.player.y - a.y, G.player.x - a.x); tickIdle(a, dt); return; }
  tickIdle(a, dt);                  // the squeeze runs down when no route is walked too (src/world.js)
  mindTick(a, dt);                  // a few times a second: look, listen, remember, maybe react
  if (a.raiseT > 0 && a.act.type !== 'report') a.raiseT = 0;
  const n = a.needs;
  tickPerson(a, dt);                // hunger and tiredness (src/street.js), a glance over the shoulder, a form changing hands
  n.fun = Math.min(100, n.fun + dt * 0.5); n.social = Math.min(100, n.social + dt);
  a.cool -= dt; a.moving = false;
  if (a.act.type !== 'chat' && a.act.type !== 'listen') a.talking = a.listening = false;
  if (a.lag > 0) { a.lag -= dt; return; }
  // As Lethe loses minds, the ones it still plays begin to stutter.
  if (!a.awake && G.glitchLv > 0.2 && Math.random() < dt * 0.12 * G.glitchLv) a.lag = rand(0.2, 0.7);
  if (a.stun > 0) return;
  if (a.dazed) { dazed(a, dt); return; }
  if (inStep(a)) return;            // Lethe has everyone standing in step for a moment: the day waits, then goes on
  // Stood still out in the road: off it to the kerb first, then on with the day (src/traffic.js offRoad).
  if (ROAD_OK.has(a.act.type) || withHer(a)) a.kerbTo = null;
  else if (offRoad(a, dt, a.speed)) return;
  if (a.bot) watch(a, dt);
  updateAttack(a, dt);
  if (a.act.type !== 'wait' && waitsForHer(a) && LEAVING.has(a.act.type) && a.act.phase !== 'queue' && a.act.phase !== 'do') beginWait(a);
  const act = a.act;
  act.age = (act.age || 0) + dt;
  const o = act.other;

  switch (act.type) {
    case 'idle':
      act.t -= dt; if (act.t <= 0) decide(a); break;

    case 'listen':
      act.t -= dt;
      if (o && o.alive) a.facing = Math.atan2(o.y - a.y, o.x - a.x);
      if (act.t <= 0) decide(a);
      break;

    case 'wander': case 'eat': case 'work': case 'play': case 'home': case 'use': case 'meet':
      if (act.phase === 'travel') {
        if (act.age > 45) { if (a.kerbT > KERB_STARVED) kerbLog.residents++; if (act.spot && act.spot.who === a) act.spot.who = null; planMiss(a, act.type); decide(a); break; }
        // Moved to another place at work (a rival got there first): a new route, when the town has one to spare.
        if (act.repath) {
          if (!act.spot) { decide(a); break; }
          if (ST.paths <= 0) break;
          ST.paths--; act.repath = false; a.path = findPath(a.x, a.y, act.spot.x, act.spot.y, true);
          if (!a.path) { act.spot.who = null; decide(a); break; }
        }
        if (atKerb(a)) { a.facing = Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x); }       // waiting for the lights
        // A look the way they are going before the first step.
        else if (act.age < .12 + .25 * (a.mind ? a.mind.h : .5) && a.path && a.path.length) { a.lookAt = a.path[0]; a.lookUntil = G.t + .35; }
        // Two walking home together keep together (src/street.js paceWith).
        // Sent home by a curfew, at the pace of the street's mood (src/civic.js homePace).
        else if (followPath(a, dt, (act.with ? paceWith(a, act.with) : a.speed) * (act.seat ? homePace(a) : 1) * dayPace(a)) || (act.cafe && dist(a, act.cafe.serve) < 56)) {
          act.phase = 'do'; act.t = act.dur;
          // Arrived for a shift at a place shut on the way, or excused from work while walking there (src/civic.js): no
          // task to finish, so none is paid.
          if (act.type === 'work' && (closedAt(act.site ? act.site.b : a.work) || offWork(a))) { if (act.spot && act.spot.who === a) act.spot.who = null; a.breakT = MIND.now + 12; decide(a); break; }
          // At the café: into the queue (or, full, somewhere else in a little while).
          if (act.cafe && !joinQueue(a, act.cafe)) { a.eatCd = MIND.now + 8; planMiss(a, 'eat'); decide(a); }
        }
      } else if (act.type === 'meet') { if (meetStep(a, dt) && a.act === act && act.t <= 0) decide(a); }
      else if (act.type === 'eat' && act.phase === 'queue') { if (queueStep(a, dt)) decide(a); }
      else if (act.type === 'eat' && (act.cafe || a.meal > 0)) { if (mealStep(a, dt)) decide(a); }
      else if (act.type === 'work' && act.site) { if (workStep(a, dt)) decide(a); }
      else {
        if (act.seat) { a.facing = act.seat.facing; a.x += (act.seat.x - a.x) * Math.min(1, dt * 4); a.y += (act.seat.y - a.y) * Math.min(1, dt * 4); }
        if (act.thing && act.thing.hurt > 0) { decide(a); break; }          // the bench broke under them: up they get
        act.t -= dt;
        if (act.t > 0) break;
        // A café with nobody to serve (no counter at all): the old way, three coins at the door.
        if (act.type === 'eat' && a.money >= 3) { a.money -= 3; n.food = Math.max(Math.min(n.food, 35), n.food - 45); a.hp = Math.min(a.maxHp, a.hp + 15); a.eatCd = MIND.now + 35; }
        else if (act.type === 'work') { if (!offWork(a)) a.money += 6; }
        else if (act.type === 'play') n.fun = 0;
        else if (act.type === 'home') { a.hp = a.maxHp; n.tired = Math.max(0, (n.tired || 0) - 70); }
        else if (act.type === 'use') { n.fun = Math.max(0, n.fun - 30); n.tired = Math.max(0, (n.tired || 0) - (act.seat ? 24 : 8)); }
        planDone(a, act.type);
        decide(a);
      }
      break;

    case 'chat':
      if (!live(o)) { decide(a); break; }
      if (act.phase === 'travel') {
        if (act.age > 10 || !available(o)) { decide(a); break; }
        if (chase(a, o, dt, a.speed) < 34) {
          act.phase = 'do'; act.t = rand(3, 5);
          o.act = { type: 'listen', other: a, t: act.t, age: 0 }; o.path = null;
          act.who = a; a.talking = o.listening = true; a.listening = o.talking = false;
        }
      } else {
        a.facing = Math.atan2(o.y - a.y, o.x - a.x);
        // They take turns: one talks (the hands go) for a couple of seconds while the other listens and nods.
        if ((act.turnT = (act.turnT ?? 0) - dt) <= 0) { act.turnT = 1.6 + 1.3 * ((act.t * 7.31 + a.r) % 1); act.who = act.who === a ? o : a; }
        a.talking = act.who === a; a.listening = !a.talking; o.talking = !a.talking; o.listening = a.talking;
        act.t -= dt;
        if (act.t <= 0) { finishChat(a, o); if (act.showing) { a.filmed = 0; say(a, SAYS.video, 150); } if (a.pending) { const foe = a.pending; a.pending = null; begin(a, 'fight', foe); } else decide(a); }
      }
      break;

    case 'steal':
      if (!live(o) || o.dazed || act.age > 9) { decide(a); break; }
      if (chase(a, o, dt, a.speed * 1.1) < 30) doSteal(a, o);
      break;

    case 'fight': {
      if (knockedDown(o)) break;
      if (!live(o) || o.ko > 0 || o.dazed) { a.target = null; decide(a); break; }
      const d = dist(a, o);
      if (d > 560 || act.age > 25) { a.target = null; decide(a); break; }
      if (a.hp < a.maxHp * 0.3 && a.traits.timid > 0.35) { streetFeed(`${a.name} ran from ${o.name}.`); begin(a, 'flee', o); break; }
      if (o.kind === 'resident' && o.hp < o.maxHp * 0.25 && a.traits.temper * eff(a) < 0.8) {
        streetFeed(`${a.name} beat ${o.name} and walked off.`, 'warn');
        a.rel.set(o.id, -15); a.target = null; decide(a); break;
      }
      if (a.atk.phase !== 'idle') break;
      if (d > ATK.npc.range + o.r - 6) chase(a, o, dt, a.speed * 1.3);
      else {
        a.facing = Math.atan2(o.y - a.y, o.x - a.x);
        if (a.cool <= 0) { startAttack(a, 'npc', a.facing); a.cool = rand(0.6, 1.2); }
      }
      break;
    }

    case 'flee':
      act.t -= dt;
      const kerb = atKerb(a);
      if (kerb) { a.facing = Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x); if (a.kerbT > SCATTER.kerbMax) act.t = 0; }
      if ((!kerb && followPath(a, dt, a.speed * 1.4)) || act.t <= 0) {
        // Clear of it: a look back, then home if hurt, or off to find whoever they belong with, or on with the day.
        const al = a.alarm; a.alarm = null;
        if (al) { a.lookAt = { x: al.x, y: al.y }; a.lookUntil = G.t + 1.6; }
        const mate = al && companion(a, 420, o => o.act.type !== 'flee' && !directed(o));
        if (a.hp < a.maxHp * 0.6) begin(a, 'home');
        else if (mate) { a.act = { type: 'goto', phase: 'travel', t: 3, age: 0, other: mate, dest: mate, label: mate.name }; a.path = null; }
        else decide(a);
      }
      break;

    case 'wait': waitStep(a, act, dt); break;

    case 'avoid':
      act.t -= dt;
      if (followPath(a, dt, a.speed * 1.15) || act.t <= 0) decide(a);
      break;

    case 'scatter': scatterAct(a, act, dt); break;

    // Sent somewhere by name: a place, a point, or after a person.
    case 'goto':
      if (act.phase === 'travel') {
        if (act.age > 45 || (act.other && !live(act.other))) { if (a.kerbT > KERB_STARVED) kerbLog.residents++; decide(a); break; }
        if (act.other) { if (chase(a, act.other, dt, a.speed) < 40) { act.phase = 'do'; } }
        else if (atKerb(a)) a.facing = Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x);
        else if (followPath(a, dt, a.speed)) act.phase = 'do';
      } else { act.t -= dt; if (act.other) a.facing = Math.atan2(act.other.y - a.y, act.other.x - a.x); if (act.t <= 0) decide(a); }
      break;

    case 'follow':
      act.t -= dt;
      if (!live(o) || act.t <= 0) { decide(a); break; }
      if (dist(a, o) > 46) chase(a, o, dt, a.speed * 1.15); else a.facing = Math.atan2(o.y - a.y, o.x - a.x);
      break;

    // Stopped dead, turned towards whatever it was. A filmer holds the phone up while the fight is in sight.
    case 'watch':
      act.t -= dt;
      if (act.style === 'film' && !filmStep(a, dt)) act.t = 0;
      if (o) a.facing = Math.atan2(o.y - a.y, o.x - a.x);
      if (act.t <= 0) { if (act.style === 'film') filmed(a); decide(a); }
      break;

    // A hand to the ear: Lethe is being told.
    case 'report':
      act.t -= dt; a.raiseT = Math.max(0, act.t);          // the same lifted hand a Caller uses: someone is being told
      if (act.t <= 0) { a.raiseT = 0; finishReport(a); decide(a); }
      break;

    case 'investigate':
      if (act.phase === 'travel') {
        if (act.age > 20) { decide(a); break; }
        if (atKerb(a)) a.facing = Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x);
        else if (followPath(a, dt, a.speed * 1.1)) { act.phase = 'do'; }
      } else {
        act.t -= dt; a.facing += dt * 1.6 * (a.mind && a.mind.h > 0.5 ? 1 : -1);      // looking round
        if (act.t <= 0) decide(a);
      }
      break;

    default: decide(a);
  }
}

function finishChat(a, o) {
  a.needs.social = 0; o.needs.social *= 0.4;
  const row = (a.traits.temper * eff(a) + o.traits.temper * eff(o)) / 2 * 0.3;
  if (Math.random() < row) {
    addRel(a, o, -30); addRel(o, a, -30);
    // A hot enough temper turns a row into a swing.
    if (a.traits.temper * eff(a) > 0.62 && Math.random() < 0.6) {
      streetFeed(`${a.name} swung at ${o.name} mid-argument.`, 'warn');
      addRel(a, o, -30);
      a.pending = o;
    } else streetFeed(`${a.name} and ${o.name} had a row.`, 'warn');
  } else {
    const g = 6 + a.traits.kind * 6;
    addRel(a, o, g); addRel(o, a, g);
    gossip(a, o);                       // and they pass on what they have seen
  }
  afterChat(a, o);                      // enough good afternoons make a friend; a bad enough row, a rival
}

function doSteal(a, o) {
  const amt = Math.min(o.money, 2 + Math.floor(rand(4)));
  a.money += amt; o.money -= amt;
  const noticed = Math.random() < 0.55 + (o.awake ? 0.2 : 0);
  if (!noticed) { streetFeed(`${a.name} lifted ${amt} coins from ${o.name}. Nobody saw.`); begin(a, 'wander'); return; }
  streetFeed(`${a.name} stole ${amt} coins from ${o.name}.`, 'warn');
  stir('theft', a.x, a.y, { who: a });
  addRel(o, a, -45); addHeat(a, 20); afterTheft(a, o);
  for (const w of G.residents) if (w !== a && w !== o && live(w) && dist(w, a) < 170) addRel(w, a, -15);
  if (o.traits.temper * eff(o) > 0.42 && !BUSY.includes(o.act.type)) begin(o, 'fight', a);
  begin(a, 'flee', o);
}

// Waking someone does not make them a fighter. It makes them what Iris was a few minutes ago:
// lost, frightened, and with nobody telling them what to do. They need walking out.
export function wake(a) {
  if (!live(a) || a.awake || a.bot) return;
  a.awake = true; a.dazed = true; a.follow = a.steady = a.touched = false; a.stay = false; a.insideT = 0; a.lag = 0; a.convAt = null;
  a.act = { type: 'dazed', t: 1.5 }; a.path = null; a.target = null; a.squeeze = 0; a.passT = 0;
  feed(`${a.name} woke up, and has no idea where they are.`, 'warn');
  for (let i = 0; i < 14; i++) {
    const ang = rand(TAU), sp = rand(60, 200);
    G.fx.push({ type: 'spark', x: a.x, y: a.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, t: 0, life: rand(0.3, 0.6), color: '#2aa7c9', owner: a });
  }
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 6, t: 0, life: 0.5, color: '#2aa7c9', owner: a });
  G.stutter = Math.max(G.stutter, 0.35);
  sfx('wake');
  tally(pick(TALLY_WAKE));
  stir('wake', a.x, a.y, { who: a });
  emit('wake', a);
}

// How a woken person keeps up with Iris (their own walk is 40 to 48): near, a brisk walk; further back, a run (still
// slower than hers). Past `slow` the line between them warns her (src/ui/field.js); past `lost` for `grace` seconds they
// stop, and come again inside `regain`. Holding her hand they keep her pace, which she keeps to `hand`.
export const HAND_STAGGER = 0.8;          // seconds a follower reels when a Watcher knocks their hand out of Iris's
// A follower lost for `grace` seconds does not wait to be passed by: they make for the nearest doorway (within `door`)
// and wait there, out of the street, until Iris comes right up to them (`fetch`) or asks them along.
export const FOLLOW = { near: 1.8, far: 2.6, farAt: 160, slow: 350, lost: 600, grace: 5, regain: 350, hand: 120, fetch: 80, door: 320, gap: 56, gain: 2.2, match: 0.97 };
function dazed(a, dt) {
  const p = G.player;
  if (a.act.type !== 'dazed') a.act = { type: 'dazed', t: 0.5 };
  a.path = null;
  // In a Watcher's hands, or knocked off their feet a moment: they go nowhere, whatever Iris does.
  if (a.grab || a.stagger > 0) { if (a.stagger > 0) a.stagger = Math.max(0, a.stagger - dt); a.moving = false; return; }
  // Hand in hand: at her side, at her pace.
  if (p && p.hand === a && live(p)) {
    const f = p.facing || 0, sx = p.x - Math.sin(f) * 15 - Math.cos(f) * 5, sy = p.y + Math.cos(f) * 15 - Math.sin(f) * 5;
    const dx = sx - a.x, dy = sy - a.y, d = Math.hypot(dx, dy), step = Math.min(d, 260 * dt);
    if (d > 0.5) { const bx = a.x, by = a.y; moveEntity(a, dx / d * step, dy / d * step); a.moving = Math.hypot(a.x - bx, a.y - by) > 0.01; }
    a.facing = f; a.lostT = 0;
    return;
  }
  // Lost and waiting in a doorway: there first, then they stay, until she is right beside them (or asks them along:
  // anything that lets them go again clears the wait). Before, one lost re-attached the moment she passed within
  // 350 px, and they piled up behind her.
  if (a.lostWait && !a.stay) { a.lostWait = false; a.waitAt = null; }
  if (a.lostWait && live(p) && dist(a, p) < FOLLOW.fetch) { a.lostWait = false; a.waitAt = null; a.stay = false; a.follow = true; a.lostT = 0; feed(`${a.name} sees you and comes.`, 'good'); }
  if (a.lostWait && a.waitAt && dist(a, a.waitAt) > 8) { chase(a, a.waitAt, dt, a.speed * FOLLOW.near); return; }
  // Hidden in a doorway, or before the Watchers are dealt with, they stay put. Once steady, they keep up unasked.
  // Standing waiting (not yet steady, told to stay, waiting for her) out in the road: off it to the kerb first. (A
  // freeing kick left Dario standing on a road tile beside the kerb for five seconds, the cars waiting on him.)
  if ((!a.steady || a.stay || !live(p)) && !(a.hidden > 0) && !a.grab && !(a.stun > 0) && offRoad(a, dt, a.speed)) return;
  else if (!(!a.steady || a.stay || !live(p))) a.kerbTo = null;
  if (!a.steady || a.stay || a.hidden > 0 || !live(p)) { if (live(p) && dist(a, p) < 120 && !(a.hidden > 0)) a.facing = Math.atan2(p.y - a.y, p.x - a.x); else if (a.lostWait) a.facing = Math.PI / 2; return; }
  const d = dist(a, p);
  if (a.follow && d > FOLLOW.lost) {
    a.lostT = (a.lostT || 0) + dt;
    if (a.lostT >= FOLLOW.grace) {
      a.follow = false; a.lostT = 0; a.stay = true; a.lostWait = true;
      let door = null, bd = FOLLOW.door;
      for (const b of buildings) { const k = dist(b.door, a); if (k < bd && tileAt(Math.floor(b.door.x / T), Math.floor(b.door.y / T)) !== ROAD) { bd = k; door = b.door; } }
      a.waitAt = door ? { x: door.x, y: door.y } : null;
      feed(`${a.name} lost sight of you and is waiting ${door ? 'in a doorway' : 'where they are'}. Go back for them.`, 'warn');
    }
  } else a.lostT = 0;
  if (!a.follow && d < FOLLOW.regain) { a.follow = true; feed(`${a.name} sees you again and is coming.`, 'good'); }
  if (!a.follow) return;
  // Close behind her at her pace: her own speed, plus a catch-up for every pixel over `gap`; never under their brisk
  // walk nor over their run (still slower than her sprint: leave them behind on purpose and they fall back). The old
  // fixed brisk walk was slower than her jog, so they trailed 124 px on average and up to 226.
  // And their run is never slower than nearly hers (match): she runs at full pace in any fight, and a slow walker's own
  // run (2.6 times 35) left them 250 to 350 px back on the walk out (the Chrome QA). Sprinting she still draws away, slowly.
  if (d > 46) {
    const her = Math.hypot(p.vx || 0, p.vy || 0), want = her + FOLLOW.gain * (d - FOLLOW.gap);
    const top = Math.max(a.speed * FOLLOW.far, Math.min(her, p.speed || her) * FOLLOW.match);
    chase(a, p, dt, d > FOLLOW.farAt ? top : clamp(want, a.speed * FOLLOW.near, top));
  } else a.facing = Math.atan2(p.y - a.y, p.x - a.x);
}

// Someone walked out of the game for good. Their cot in the Hall is empty now.
export function extract(a) {
  a.dazed = false; a.follow = false; a.steady = false; a.stay = false; a.lostWait = false; a.waitAt = null; a.out = true; a.alive = false;
  a.role = skillOf(a, traitName(a));
  G.freed.push(a); G.heat.delete(a.id);
  track('rescue', { freed: G.freed.length, stage: G.stage });
  // Lethe does not give up when someone gets out. The Shades who were after them turn on Iris,
  // and out in the Hall a Drone will come to drag them back.
  let turned = 0;
  for (const u of G.ushers) if (u.target === a && !u.leaving) { u.target = G.player; turned++; }
  if (turned) feed(`The ${Nm.watchers} turn on you.`, 'bad');
  if (!G.raid && G.raids) G.raid = { t: 55, who: a, warned: false };      // raids are off unless G.raids is set
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 10, t: 0, life: 0.7, color: '#ffd36b', owner: a });
  feed(`${a.name} is out, and will be the camp's ${a.role}: ${ROLE_DOES[a.role]}.`, 'good');
  sfx('perfect'); G.chimeAt = G.t;                 // a banner that follows straight after keeps quiet
  G.pending.push({ t: 8, res: a });
  emit('out', a);
}

// From a checkpoint: someone who walked out in an earlier visit is out again, quietly. Nothing is announced, nobody
// is chased, and their stand-in is already on the street a moment later.
export function restoreFreed(a, role) {
  a.dazed = false; a.follow = false; a.steady = false; a.stay = false; a.lostWait = false; a.waitAt = null; a.out = true; a.alive = false; a.awake = true;
  a.role = SKILLS.includes(role) ? role : skillOf(a, traitName(a));
  G.freed.push(a); G.heat.delete(a.id);
  G.residents = G.residents.filter(r => r !== a); G.ents = G.ents.filter(e => e !== a);
  G.pending.push({ t: 0.5, res: a, quiet: true });
}

// Lethe protects the game: every person who leaves is replaced with a stand-in that looks like them,
// cannot be woken, and reports Iris whenever it sees her.
function spawnStandIn(a, quiet = false) {
  if (!a.out) return;
  const b = newFighter('resident', a.home.door.x, a.home.door.y, {
    id: a.id + 'b' + (uid++), name: a.name, hp: 70, maxHp: 70, r: a.r, speed: a.speed,
    color: a.color, hair: a.hair, skin: a.skin,
    traits: { kind: 0.5, greedy: 0, temper: 0.05, timid: 0 },
    needs: { food: rand(0, 50), fun: rand(0, 50), social: rand(0, 50) },
    money: 8, home: a.home, work: a.work, job: a.job, rel: new Map(), awake: false, bot: true, of: a, lag: 0, path: null, sawT: 0,
  });
  Object.assign(b.needs, { tired: 20 }); Object.assign(b, { meal: 0, eatCd: 0, meals: 0, mealDay: -1, tasks: 0 });
  b.act = { type: 'idle', t: 1 };
  a.standIn = b;
  G.residents.push(b); G.ents.push(b); G.byId.set(b.id, b);
  if (!quiet) feed(`${Nm.control} has put a stand-in where ${a.name} used to be.`, 'bad');
}

export function updateStandIns(dt) {
  for (const s of G.pending) s.t -= dt;
  const ready = G.pending.filter(s => s.t <= 0);
  if (!ready.length) return;
  G.pending = G.pending.filter(s => s.t > 0);
  ready.forEach(s => spawnStandIn(s.res, s.quiet));
}

function watch(a, dt) {
  const p = G.player;
  if (!live(p) || p.ko > 0 || G.stage < 4 || G.scramble > 0) return;
  a.sawT -= dt;
  if (dist(a, p) < 130 && lineClear(a, p)) {
    addHeat(p, 5 * dt);
    // A real witness: it tells Lethe where she is, but only once a second, not every frame.
    if (!(MIND.now - (a.toldT ?? -9) < 1)) { a.toldT = MIND.now; tell('player', p.x, p.y, MIND.now, a.id, true); }
    if (a.sawT <= 0) { a.sawT = 20; feed(`${a.name}'s stand-in is watching you.`, 'bad'); }
  }
}

// A Shade does not kill. It puts the resident back to sleep and wipes the grievance.
export function resettle(t) {
  const woken = t.awake;          // Shades also resettle sleepers who brawl; only someone who was awake is a loss
  feed(`${t.name} was resettled. They will not remember.`, 'bad');
  t.reaction = null; t.balanceT = 0;
  if (t.grab?.u?.grabbing === t) t.grab.u.grabbing = null;
  t.grab = null; t.hidden = t.masked = 0; t.lostT = 0; t.stagger = 0;
  t.awake = false; t.dazed = false; t.follow = false; t.steady = false; t.stay = false; t.hp = t.maxHp; t.stun = 0; t.kx = t.ky = 0;
  t.lostWait = false; t.waitAt = null;                          // asleep again: nobody waiting for Iris at a doorway
  t.x = t.home.door.x; t.y = t.home.door.y;
  for (const [id, v] of t.rel) if (v < 0) t.rel.set(id, 0);
  t.act = { type: 'idle', t: 3 }; t.target = null; t.path = null;
  G.heat.delete(t.id);
  for (const u of G.ushers) if (u.target === t) u.leaving = true;
  sfx('glitch');
  if (woken) emit('resettle', t);
}

// Everyone who is awake but still inside loses their guide and is put back to sleep.
export function resettleDazed() {
  const names = [];
  for (const r of G.residents) if (live(r) && r.dazed) { resettle(r); names.push(r.name); }
  return names;
}

// Someone who died at the camp (or is dying there, not yet told) is gone for good: their rescue stays in the story,
// but there is nobody left for Lethe to take back.
export const goneForGood = r => !!(G.camp && G.camp.members.some(m => m.id === r.id && (m.gone === 'died' || m.fading))) ||
  (Array.isArray(G.story?.silentIds) && G.story.silentIds.includes(r.id));
// Lethe reclaims someone who had got out: back on the cot, back in the game, stand-in removed. Every involuntary
// return comes through here (a Drone at the camp, Lethe playing Iris while she rests), and says so on the bus, so the
// camp's book (src/camp.js) changes with the street's. Adrian is never taken back.
export function takeBackOne(who) {
  let a = who && G.freed.includes(who) && !goneForGood(who) ? who : null;
  if (!who) for (let i = G.freed.length - 1; i >= 0 && !a; i--) if (!G.freed[i].kin && !goneForGood(G.freed[i])) a = G.freed[i];
  if (!a || a.kin) return null;
  G.freed.splice(G.freed.indexOf(a), 1);
  if (a.standIn) { a.standIn.alive = false; a.standIn = null; }
  G.pending = G.pending.filter(s => s.res !== a);
  a.out = false; a.alive = true; a.dying = 0; a.awake = false; a.hp = a.maxHp;
  a.dazed = a.follow = a.steady = a.stay = a.touched = a.lostWait = false; a.waitAt = null;
  if (a.doubt !== undefined) { a.doubt = 1; a.argued = a.shown = false; a.shutT = 0; }
  a.x = a.home.door.x; a.y = a.home.door.y; a.act = { type: 'idle', t: 2 }; a.path = null;
  a.idle = false; a.under = false;
  G.residents.push(a); G.ents.push(a); G.byId.set(a.id, a);
  emit('taken', a);
  return a.name;
}

function kill(t, f) {
  // One of the six, or Adrian, cannot be lost to a brawl: they go down dazed, and get up again.
  if (t.authored || t.kin) { t.hp = Math.round(t.maxHp * 0.3); t.stun = 3; t.act = { type: 'idle', t: 3 }; t.target = null; feed(knockedLine(t.name), 'warn'); sfx('glitch'); return; }
  t.dying = 0.01; t.hp = 0;
  if (t.bot) {                                 // not a person: Lethe simply makes another
    streetFeed(`${t.name}'s stand-in came apart.`);
    addHeat(f, 20);
    if (t.of) G.pending.push({ t: 40, res: t.of });
    sfx('glitch');
    return;
  }
  streetFeed(`${t.name} was disconnected by ${f.name}.`, 'bad');
  addHeat(f, 80); witness(t, f);
  civicHarm(t, f, 2);                          // the street it happened in is frightened (src/civic.js)
  for (const w of G.residents) {
    if (w === t || w === f || !live(w)) continue;
    if (relOf(w, t) > 30) addRel(w, f, -70);
    else if (dist(w, t) < 240) addRel(w, f, -35);
  }
  if (f === G.player) tally('You disconnected someone. I would never have done that.');
  sfx('glitch');
  emit('silent', t);
}

/* ---------- reactions to a blow landing ---------- */

hooks.onHit = (f, t, A, kind, dmg = 0) => {
  const p = G.player;
  if (t.kind === 'ally') {
    if (t.hp <= 0 && !t.dying) { t.dying = 0.01; feed(`${t.name} was thrown out of the game. Fine, and furious.`, 'warn'); }
    return;
  }
  if (f === p) p.focus = Math.min(100, p.focus + 8);
  const ev = f && (f === p || f.kind === 'resident' || t === p) ? stir('fight', t.x, t.y, { who: f, on: t }) : null;     // a blow in the street is heard

  if (t.turning) unturn(t, f === p);              // a blow breaks Control's reach for them
  // In practice (a replay or a Trial) her blow on someone real is a shove, and nothing of it is kept: they never go down,
  // think no worse of her, tell nobody, and nobody steps in. They back off; their health comes back when the run ends.
  if (t.kind === 'resident' && f === p && PRACTICE.open) {
    if (!PRACTICE.hurt.has(t)) PRACTICE.hurt.set(t, Math.min(t.maxHp, t.hp + (dmg || A?.dmg || 0)));   // (a shot brings its damage in A)
    t.hp = Math.max(1, t.hp);
    if (!t.authored && !t.kin && !t.dazed && !t.away && t.act.type !== 'flee') begin(t, 'flee', f);
    return;
  }
  if (t.kind === 'resident') {
    addRel(t, f, -50);
    if (f.kind === 'usher') {
      t.touched = true;
      // Someone awake is not knocked back to sleep by a blow: the Watcher takes hold of them, and the grip takes time
      // (src/persuade.js grip). Hit it, and it lets go.
      if (t.dazed) {
        t.hp = Math.max(1, t.hp);
        // Hand in hand with Iris, the first touch only knocks the hands apart (they stagger); the next one takes hold.
        if (G.player?.hand === t) { G.player.hand = null; t.stagger = HAND_STAGGER; G.floaters = G.floaters.filter(x => x.owner !== t); G.floaters.push({ x: t.x, y: t.y, up: 34, owner: t, text: 'HANDS KNOCKED APART', t: 0, life: 1.1 }); emit('handsApart', t, f); return; }
        if (!t.grab && !f.grabbing && stepIn(f, t)) { t.grab = { u: f, t: 0, d: dist(t, f) }; f.grabbing = t; emit('grab', t, f); }      // d: at arm's length
        return;
      }
      if (t.hp < t.maxHp * 0.3) { resettle(t); return; }
      if (!t.dazed && t.act.type !== 'fight' && t.act.type !== 'flee') begin(t, t.traits.temper > 0.55 ? 'fight' : 'flee', f);
      return;
    }
    if (t.hp <= 0) { kill(t, f); return; }
    const selfDefence = t.act.type === 'fight' && t.act.other === f;
    addHeat(f, selfDefence ? 2 : 9); witness(t, f);
    if (!selfDefence) civicHarm(t, f, 1);
    if (!selfDefence && t.act.type !== 'flee') {
      const will = t.bot ? 1 : t.traits.temper * eff(t) + (1 - t.traits.timid) * 0.35;
      begin(t, will > 0.62 ? 'fight' : 'flee', f);
    }
    for (const w of G.residents) {             // bystanders take sides
      if (w === t || w === f || !live(w) || dist(w, t) > 210) continue;
      const liking = relOf(w, t);
      addRel(w, f, -6 - Math.max(0, liking) / 8);
      if (w.act.type === 'fight' || w.act.type === 'flee') continue;
      if (liking > 35 && w.traits.temper * eff(w) + (1 - w.traits.timid) * 0.3 > 0.6) {
        begin(w, 'fight', f);
        streetFeed(`${w.name} stepped in to defend ${t.name}.`, 'warn');
      } else if (w.traits.timid > 0.6 && Math.random() < 0.5) { begin(w, 'flee', f); alarmFrom(w, ev); }
    }
  } else if (t === p) {
    emit('hurt', f);
    noteHurt(f, kind, dmg || A?.dmg || 0, p);                // (a bolt brings its damage in A: src/guns.js)                                // what knocked her down, for the knockout card (src/fair.js)
    if (kind === 'shot' && p.hp > 0) p.iframes = Math.max(p.iframes || 0, HURT.guard);   // a bolt too: a breath before the next (src/combat.js land)
    if (p.hp <= 0) { G.on.playerKO(f); return; }
    for (const w of G.residents) {             // people you woke may come to your side
      // (Not against a lesson's Watcher: Ruth's practice is hers alone.)
      if (f.lesson || f.trial || !live(w) || !w.awake || w.dazed || w === f || relOf(w, p) < 30 || dist(w, p) > 280 || w.act.type === 'fight') continue;
      begin(w, 'fight', f);
      feed(`${w.name} has your back.`, 'good');
    }
  } else if (t.kind === 'usher') {
    if (t.hp <= 0) {
      t.leaving = true; t.dying = 0.01; t.beaten = true;
      t.atk.phase = 'idle'; t.aimT = 0; t.callT = 0;          // a beaten Shade threatens nobody
      feed(t.host ? `${Nm.control} lost its grip on ${bodyName(t.host)}.` : `A ${Nm.watcher} came apart.`, 'good');
      if (f === p) G.usherKills++;
      if (t.gun && (f === p || f.kind === 'ally')) {
        const first = !p.hadGun; p.hadGun = true; p.ammo = Math.min(8, p.ammo + 4);
        emit('gunTaken', first);                                   // (src/lessons.js: the pistol, again until it is learned)
        // (Max's lesson on now says how it fires and what it costs, so the feed only says what she has.)
        const taught = first && G.lessons?.active?.id === 'pistol' && G.lessons.mode === 'teach';
        feed(taught ? `You took the ${poss(Nm.watcher)} recall pistol. Four shots.` : first ? `You took the ${poss(Nm.watcher)} recall pistol. Four shots. Press {shoot} to fire. It is loud: ${Nm.control} hears every shot.` : `You took its pistol. ${p.ammo} shots.`, 'good');
      }
      emit('guardDown', t, f);
    } else {
      if (t.target !== f) t.aimT = 0;                        // a new target: the old aim goes with the old one
      t.target = t.lesson ? G.player : f;                 // a lesson's Watcher keeps to Iris (src/lessons.js)
      if (f.kind === 'resident') addHeat(f, 15);
    }
  } else if (t.kind === 'registrar') {
    // Never below nothing: kneeling, or held at one before the Filing, it went on taking every blow (to -2622 in the QA).
    if (t.hp < 0) t.hp = 0;
    // At nothing it does not simply go: src/climax.js decides (the Filing first, then it kneels in Adrian's hands).
    if (t.hp < 0) t.hp = 0;                                 // never below nothing: its bar reads true (src/ui/instruments.js)
    if (t.hp <= 0 && G.wardenWait) t.hp = 1;                 // (in practice it never falls: src/mastery.js puts it back)
    else if (t.hp <= 0 && !t.leaving && !t.kneel) { if (G.on.wardenDown) G.on.wardenDown(t); else wardenApart(t); }
  }
};

// The Warden comes apart, and gives back whoever it was wearing.
export function wardenApart(t) {
  t.kneel = false; t.grip = false; t.leaving = true; t.dying = 0.01; t.atk.phase = 'idle';
  const c = t.host;
  if (c) { handBack(c, 'keeper'); t.host = null; c.away = false; c.x = t.x; c.y = t.y; c.kx = c.ky = 0; c.stun = 2; c.cracked = true; c.act = { type: 'idle', t: 4 }; emit('cracked', c); }
  G.on.registrarDown();
}

/* ---------- Lethe's enforcers ---------- */

// Heat is Lethe's attention, not its eyes. It remembers only where the trouble came from (where a shot rang out,
// where a report placed her), to send someone if nobody ever saw her. Only witnesses write to Lethe's board.
export function addHeat(o, v, src = null) {
  G.heat.set(o.id, (G.heat.get(o.id) || 0) + v);
  if (o === G.player) { const at = src || o; G.heatAt = { x: at.x, y: at.y, t: at.t ?? MIND.now }; }
}
// Someone Iris hit, or knocked out, saw who did it: if they could see her, Lethe now knows where she is.
function witness(t, f) {
  if (f === G.player && t && t.kind === 'resident' && sees(t, f)) tell('player', f.x, f.y, MIND.now, t.id, true);
}
// A shot: Lethe learns where she fired from only if someone could actually see her fire.
export function sawShoot(o = G.player) {
  let by = null;
  near(o.x, o.y, 360, e => { if (e !== o && e.alive && !e.away && (e.kind === 'resident' || e.kind === 'usher') && !e.awake && sees(e, o, e.kind === 'usher' ? 360 : undefined)) { by = e; return false; } });
  if (by) tell('player', o.x, o.y, MIND.now, by.id, true);
  return by;
}
// Where to send a Shade for Iris: where she was last seen, if that is recent; a fuzzy guess round an old sighting;
// failing that, round wherever the trouble came from, or the plaza. Never simply where she is.
const fuzz = (pt, r = 250) => { const a = rand(TAU), d = rand(r); return ground(pt.x + Math.cos(a) * d, pt.y + Math.sin(a) * d); };
export function guessWren() {
  const k = known('player', 40);
  if (k) return k;
  const old = known('player') || G.heatAt || { x: plaza.x, y: plaza.y };
  return { ...fuzz(old), t: old.t ?? MIND.now };
}
BIND.begin = begin; BIND.addHeat = addHeat; BIND.traitName = traitName;
SB.decide = decide; SB.begin = begin; SB.planDone = planDone;

function spawnPoint(t) {
  for (let i = 0; i < 40; i++) {
    const a = rand(TAU), d = rand(330, 480);
    const x = t.x + Math.cos(a) * d, y = t.y + Math.sin(a) * d;
    const tt = tileAt(Math.floor(x / T), Math.floor(y / T));
    if ((tt === ROAD || tt === PAVE) && x > 40 && y > 40 && x < PW - 40 && y < PH - 40) return { x, y };
  }
  return randomWalkPoint(t.x, t.y, 400);
}
// A body that arrives half inside a wall can never move again; a Shade, half inside a planter, neither.
const arrive = e => { settle(e); if (bumper(e)) { const q = navSpot(e.x, e.y, girth(e)); if (q) { e.x = q.x; e.y = q.y; } } return e; };

// The two Shade variants. A Caller hangs back and brings more; a Bulwark is slow and hard to stagger.
const VARIANT = {
  caller: { name: 'a Caller', hp: 40, maxHp: 40 },
  bulwark: { name: 'a Bulwark', hp: 90, maxHp: 90, speed: 84, r: 12.5 },
};

// The share of plain Watchers sent with a pistol, by act (Batch H: gunfire was 40-50% of an active player's damage from
// the first rescue on).
const otherAim = (u, o) => G.ushers.some(m => m !== u && m.aimT > 0 && m.gun && m.target === o && m.variant !== 'caller');
export const GUN_CHANCE = [0, 0.25, 0.45, 0.45];
export function spawnGuard(target, opts = {}) {
  const pt = spawnPoint(opts.at || target);           // sent to where Lethe believes the target is
  const u = newFighter('usher', pt.x, pt.y, {
    id: 'u' + (uid++), name: `a ${Nm.watcher}`, hp: 55, maxHp: 55, r: 11, speed: 104,
    target, spawnT: 1.2, leaving: false, cool: 0.6, age: 0, path: null, act: {},
    ...(VARIANT[opts.variant] || {}),
  });
  arrive(u);
  u.variant = VARIANT[opts.variant] ? opts.variant : null;
  u.wave = opts.wave || null;
  u.callCd = 8; u.callT = 0; u.calls = 0;
  // Once people start getting out, Lethe arms some of its Shades.
  u.gun = !u.variant && G.freed.length >= 1 && Math.random() < GUN_CHANCE[Math.min(3, G.act || 1)]; u.shotCd = rand(0.8, 1.6); u.aimT = 0;
  if (target === G.player) brief(u, opts.at || { x: target.x, y: target.y });
  // Sent by Lethe straight at her (a story beat, Argus's owed Shades, a wave): relentless. Sent on a report: may lose her.
  u.relentless = opts.relentless ?? !opts.at;
  G.ushers.push(u); G.ents.push(u); G.byId.set(u.id, u);
  if (!opts.quiet) emit('guard', u);
  return u;
}

// Lethe does not always send someone. It already plays every sleeper, so it can simply take the
// hands of one standing nearby and turn them on you. Beat the Shade and the person is left
// shaken loose: convinced, whatever they believed a minute ago.
// What to call a body Control has put on: a person by their name, a stand-in as what it is (Batch E QA: the feed said
// "Control took Anouk's hands" of the stand-in walking Anouk's street, after Anouk herself had walked out).
export const bodyName = c => (c && c.bot ? `${poss(c.name)} stand-in` : c ? c.name : '');
export function possess(c, target, opts = {}) {
  const u = spawnGuard(target, { ...opts, quiet: true });
  u.x = c.x; u.y = c.y; u.spawnT = 0.9; u.host = c; u.name = `${bodyName(c)}, taken over`;
  takeOver(c, 'tally', 3);
  c.away = true; c.path = null; c.target = null; c.act = { type: 'idle', t: 2 };
  G.fx.push({ type: 'ring', x: c.x, y: c.y, r: 6, t: 0, life: 0.5, color: '#ffffff', owner: c });
  G.stutter = Math.max(G.stutter, 0.25); sfx('glitch');
  feed(c.bot ? `${Nm.control} stepped into ${bodyName(c)}.` : `${Nm.control} took ${c.name}'s hands.`, 'bad');
  emit('guard', u);
  return u;
}

function release(u) {
  const c = u.host;
  u.host = null;
  if (!c || !c.alive) return;
  handBack(c, 'tally');
  c.away = false; c.x = u.x; c.y = u.y; c.kx = c.ky = 0; c.stun = 1.2; c.act = { type: 'idle', t: 3 };
  if (u.beaten && !c.bot) { c.cracked = true; feed(`${c.name} staggers, almost themselves. They would wake easily now.`, 'good'); emit('cracked', c); }
}

// The one Iris is working on (the objective's convince / wake / walk-out target: src/story.js sets G.flowWho, the
// marks and the map read G.markWho): Control never wears them (Batch C QA: Amara, "convinced, wake them", was taken).
export const spared = r => !!r && (r === G.flowWho || r === G.markWho);
export function hostFor(target) {
  let best = null, bd = 300;
  for (const r of G.residents) {
    if (!live(r) || r === target || r.dazed || r.awake || r.kin || r.authored || spared(r)) continue;      // Lethe does not wear the six
    const d = dist(r, target);
    if (d > 70 && d < bd) { bd = d; best = r; }
  }
  return best;
}

// A Caller never closes in. It keeps its distance, raises an arm, and another Shade walks in.
function updateCaller(u, o, dt) {
  const d = dist(u, o) || 1;
  if (u.callT > 0) {
    u.callT -= dt; u.aimT = Math.min(u.callT, 0.6); u.facing = Math.atan2(o.y - u.y, o.x - u.x);
    if (u.callT <= 0) {
      u.aimT = 0; u.calls++;
      // The one it calls is told what the Caller knows, and is as relentless as the Caller itself.
      const h = u.hunt && u.target === G.player ? u.hunt : null;
      spawnGuard(o, { wave: u.wave, at: h && !u.relentless ? { x: h.kx, y: h.ky, t: h.kt } : undefined, relentless: !h || u.relentless });
      G.fx.push({ type: 'ring', x: u.x, y: u.y, r: 10, t: 0, life: 0.5, color: '#f2c46b', owner: u });
      feed(`The Caller brought another ${Nm.watcher} in.`, 'bad'); sfx('glitch');
      emit('called', u);                                          // (src/lessons.js L20)
    }
    return;
  }
  u.callCd -= dt;
  if (u.calls < 2 && u.callCd <= 0 && (o !== G.player || callNow(u, o))) {      // at Iris: when she is busy
    u.callCd = 8; u.callT = 1.2; u.aimT = 0.6;
    G.floaters.push({ x: u.x, y: u.y, up: 30, owner: u, text: 'CALLING', t: 0, life: 1.2 });
    return;
  }
  if (d < 180) {
    const bx = u.x, by = u.y;
    moveEntity(u, (u.x - o.x) / d * u.speed * compute() * dt, (u.y - o.y) / d * u.speed * compute() * dt);
    u.moving = Math.hypot(u.x - bx, u.y - by) > 0.01; u.path = null;
    u.facing = Math.atan2(o.y - u.y, o.x - u.x);
  } else if (d > 260) chase(u, o, dt, u.speed * compute());
  else u.facing = Math.atan2(o.y - u.y, o.x - u.x);
}

// A car between them does not keep a Shade off for long: it comes over the bonnet. A beat first, so it can be met.
// Only over a car that stands between them across its width, with her on its far side: one end-on to them, her
// ahead of it or behind it, is gone round instead (chase, src/traffic.js slipCar: round the end nearer her). Over it
// sideways got them nowhere, and back over the next second, for good (the browser QA: seven times in nine). Nor ever
// straight back over the car just come over.
const across = (t, e) => t.dx ? e.y - t.y : e.x - t.x;
const overBack = (u, t) => u.overCar === t && G.t - u.overAt < 3;
function comeOver(u, o, dt) {
  const t = covered(u, o);
  if (!t || !t.len || o.vault || o.roof || across(t, u) * across(t, o) >= 0 || Math.abs(across(t, o)) < t.wid / 2 || overBack(u, t)) { u.overT = 0; return false; }
  const a = Math.atan2(o.y - u.y, o.x - u.x);
  const v = vaultFrom(u, Math.cos(a), Math.sin(a), 16) || vaultFrom(u, t.dx ? 0 : Math.sign(o.x - u.x), t.dx ? Math.sign(o.y - u.y) : 0, 16);
  if (!v || overBack(u, v.on)) return false;            // (the way over may be another car, the one just crossed)
  u.overT = (u.overT || 0) + dt; u.facing = a;
  if (u.overT > 0.35) { u.overT = 0; v.total *= 1.25; u.vault = v; u.path = null; u.overCar = v.on; u.overAt = G.t; stir('guardvault', u.x, u.y, { who: u }); }
  return true;
}

export function updateGuard(u, dt) {
  dt *= mod(u, 'clock');
  if (u.leaving) {
    u.atk.phase = 'idle'; u.aimT = 0; u.callT = 0;          // on its way out: no blow, no aim, no call
    u.dying = (u.dying || 0.01) + dt * 1.4; if (u.dying >= 1) { u.alive = false; if (u.host) release(u); } return;
  }
  if (u.spawnT > 0) { u.spawnT -= dt; return; }
  u.moving = false; u.cool -= dt; u.age += dt;
  if (u.vault) {
    // Hit on the way over: down it comes, on whichever side it was nearer, not inside the car.
    if (u.stun > 0) { const v = u.vault, back = v.t < v.total / 2; u.x = v.on.x + (back ? v.ax : v.bx); u.y = v.on.y + (back ? v.ay : v.by); u.vault = null; }
    else { slide(u, dt); return; }
  }
  if (u.stun > 0) {
    if (u.callT > 0) { u.callT = 0; u.aimT = 0; u.callCd = 8; G.floaters.push({ x: u.x, y: u.y, up: 30, owner: u, text: 'CALL BROKEN', t: 0, life: 0.9 }); }
    return;
  }
  // Holding someone awake: it stands still with its hands on them (src/persuade.js counts the grip down).
  if (u.grabbing) {
    const t = u.grabbing;
    if (!live(t) || t.grab?.u !== u) u.grabbing = null;
    else {
      // The blow that took hold landed at arm's length (44 to 48 px between them: on screen its hand stopped short of
      // them). It steps right in, quickly, till they are body to body, and holds them there. (The grip, src/persuade.js,
      // breaks if they are parted: from however close it has come.)
      const d = dist(u, t), gap = d - (u.r + t.r - 2);
      u.facing = Math.atan2(t.y - u.y, t.x - u.x); u.moving = gap > 0.5; u.atk.phase = 'idle';
      if (gap > 0.5) { const k = Math.min(gap, 240 * dt) / d; moveEntity(u, (t.x - u.x) * k, (t.y - u.y) * k); }
      t.grab.d = Math.min(t.grab.d ?? d, dist(u, t));
      return;
    }
  }
  // Sent for someone awake who is hidden in a doorway, or masked by Max and out of its sight: it has lost them.
  { const o = u.target;
    // Hidden in a doorway: a Watcher already on its way walks to the door and searches it (it finds them at the door).
    if (o && o.kind === 'resident' && o.hidden > 0 && dist(u, o) > 90) { u.atk.phase = 'idle'; chase(u, o, dt, u.speed * 0.6); return; }
    if (o && o.kind === 'resident' && o.masked > 0 && (dist(u, o) > 150 || !lineClear(u, o))) { u.leaving = true; return; } }
  updateAttack(u, dt);
  const o = u.target;
  // Iris hidden in a doorway while Max is played is still wanted: they do not give up on her for it (src/switching.js).
  if ((!live(o) && !(o === G.player && o.away && G.control === 'tick')) || o.ko > 0 || u.age > 60) { u.leaving = true; u.callT = 0; u.aimT = 0; return; }
  if (u.atk.phase === 'windup' && o === G.player && targetable(o)) duringBlow(u, o, dt);     // feints, parries, tracking
  // Mid-blow at arm's length it is in no doubt where she is, however long the exchange runs (the hunt only looks between blows).
  if (u.hunt && u.atk.phase !== 'idle' && o === G.player && dist(u, o) < 72) { u.hunt.seenT = MIND.now; if (u.hunt.mode !== 'search') u.hunt.mode = 'chase'; }
  if (!targetable(o) || u.atk.phase !== 'idle') return;
  // Hunting Iris: what it cannot see, it goes looking for where it was told she was.
  if (hunts(u, o)) {
    const go = hunt(u, o, dt);
    if (go === null) { lost(u); return; }
    if (go !== o) {
      // A Caller out of sight still finishes a call it started, and its next call keeps coming due.
      if (u.variant === 'caller') { if (u.callT > 0) { updateCaller(u, o, dt); return; } u.callCd -= dt; }
      u.hold = 0; chase(u, go, dt, u.speed * compute() * (u.hunt.mode === 'search' ? 0.6 : 0.9)); return;
    }
  }
  if (u.variant === 'caller') { updateCaller(u, o, dt); return; }
  const d = dist(u, o);
  if (u.gun && o === G.player) {                 // armed Shades stand off and shoot; the raised arm is the warning
    u.shotCd -= dt;
    if (u.aimT > 0) {
      u.aimT -= dt; u.facing = leadAngle(u, o, 235);           // aimed where she is going, not where she is
      if (u.aimT <= 0) fire(u, u.facing, 235, 9);
      return;
    }
    const clear = d > 90 && d < 440 && lineClear(u, o) && !covered(u, o);
    // A raised pistol takes its turn like a blow (src/mind/fight.js token), waits while another is raised at her, and
    // waits out the gap after the last bolt fired at her, whoever fired it (src/guns.js PISTOL).
    if (clear && u.shotCd <= 0 && myTurn(u, o) && sinceBolt() >= PISTOL.gap && !otherAim(u, o)) { u.aimT = PISTOL.aim; u.shotCd = rand(1.9, 2.7); return; }
    if (clear && d < 210) { u.facing = Math.atan2(o.y - u.y, o.x - u.x); return; }
  }
  // Iris gets the fight mind (mind/fight.js): it reads her, picks tactics, and works with the other Shades.
  if (o === G.player && !FIGHT.legacy) { if (!comeOver(u, o, dt)) guardMelee(u, o, dt, ACT); return; }
  // Anyone else: exchanges, a burst of two or three blows, then a face-off, guard up, circling, before the next.
  if (u.hold > 0) { u.hold -= dt; circle(u, o, dt); return; }
  if (comeOver(u, o, dt)) return;
  // Someone awake it is to take hold of: not across a tree or a bench. It could not step in to them, and held them at
  // arm's length over it (36 px apart), and Iris's blow that freed them drove it into the furniture, 5 px for a blow
  // that sends it 19. It comes round first (the way, src/nav.js, goes round).
  if (d > ATK.usher.range + o.r - 6 || o.kind === 'resident' && o.dazed && !stepIn(u, o)) chase(u, o, dt, u.speed * compute());
  else {
    u.facing = Math.atan2(o.y - u.y, o.x - u.x);
    if (u.cool <= 0) {
      const first = !(u.burst > 0);
      if (first) u.burst = Math.random() < 0.4 ? 3 : 2;
      startAttack(u, first ? 'usher' : 'usher2', u.facing);
      u.burst--;
      if (u.burst > 0) u.cool = 0.05;
      else { u.cool = rand(0.15, 0.4); u.hold = rand(0.6, 1.0); u.side = Math.random() < 0.5 ? -1 : 1; }
    }
  }
}

// Room for a Watcher to step right in to someone, body to body, from where it stands: nothing in the way.
function stepIn(u, t) {
  const d = dist(u, t) || 1, k = Math.max(0, d - (u.r + t.r - 2)) / d;
  return legClear(u, { x: u.x + (t.x - u.x) * k, y: u.y + (t.y - u.y) * k }, girth(u));
}
const ACT = { chase: (a, o, dt, speed) => chase(a, o, dt, speed), circle: (a, o, dt) => circle(a, o, dt), leash: (a, o) => leashTo(a, o) };
// The face-off: step out to just past reach and circle, square to the target.
// A lesson's Watcher in the Quiet Yard (src/lessons.js lessonGuard: u.yard) keeps the fight there: once she is off the
// yard it circles round to the yard side of her (leashTo), so what she does to it, stepping in and striking, takes her
// back towards the yard, not out into the road. A soft leash: it only chooses which way to circle, and circles a
// little quicker. (Batch E had it on the road side; measured, that walked the fight out: Batch I.)
export const LEASH = { r: 70, k: 1.5 };
function leashSide(u, o) {
  const y = u.yard;
  if (!y || o !== G.player || Math.hypot(o.x - y.x, o.y - y.y) < LEASH.r) return 0;
  const want = leashTo(u, o);
  if (want == null) return 0;
  const here = Math.atan2(u.y - o.y, u.x - o.x), da = angDiff(want, here);
  return Math.abs(da) < 0.25 ? 2 : da > 0 ? 1 : -1;             // 2: there, on the yard side of her: hold it
}
// Where round her a yard Watcher wants to stand while she is off the yard (the angle from her: between her and the
// yard), or null: she is on it, or it is no yard Watcher. Measured (tools/ux/yard-drift.mjs): a fight follows her
// swings, not its blows. She steps in and strikes towards whoever she fights, and chases what she knocks back, so with
// it on the yard side of her every exchange carries her back in; on the road side, the fight went further out.
// With more than one yard Watcher on her (a Trial of three), only the first of them (the one that came first) keeps
// the leash; the rest fight as anywhere. All of them making for the yard side of her crowded it, and the third never
// got a turn (review of Batch I). (Off, too, while it rests from the leash: src/mind/fight.js, no room there, or it
// could not get round.)
const idNo = w => parseInt(String(w.id).replace(/\D/g, ''), 10) || 0;
function leashLead(u, o) {
  for (const w of G.ushers) if (w !== u && w.yard && w.target === o && live(w) && !w.leaving && !w.dying && idNo(w) < idNo(u)) return false;
  return true;
}
export function leashTo(u, o) {
  const y = u.yard;
  if (!y || o !== G.player || o.roof || (u.leashRest || 0) > G.t || Math.hypot(o.x - y.x, o.y - y.y) < LEASH.r || !leashLead(u, o)) return null;
  return Math.atan2(y.y - o.y, y.x - o.x);
}
function circle(u, o, dt) {
  const d = dist(u, o) || 1, ux = (u.x - o.x) / d, uy = (u.y - o.y) / d, want = ATK.usher.range + o.r + 16;
  const lean = leashSide(u, o);
  if (lean === 1 || lean === -1) u.side = lean;
  const out = clamp((want - d) / 20, -1, 1), side = (u.side || 1) * (lean === 2 ? 0.2 : 1), sp = u.speed * 0.45 * compute() * mod(u, 'pace') * (lean === 1 || lean === -1 ? LEASH.k : 1);
  moveEntity(u, (ux * out - uy * side * 0.8) * sp * dt, (uy * out + ux * side * 0.8) * sp * dt);
  u.facing = Math.atan2(o.y - u.y, o.x - u.x); u.moving = true;
}

export function spawnKeeper() {
  const p = G.player, pt = spawnPoint(p);
  const r = newFighter('registrar', pt.x, pt.y, {
    id: 'registrar', name: 'the Warden', hp: 320, maxHp: 320, r: 14, speed: 128,
    target: p, spawnT: 2, leaving: false, cool: 1, chain: 0, path: null, act: {},
  });
  // If Adrian is still asleep in the game, the Warden does not walk in. It wears him.
  const sol = G.residents.find(x => x.kin && live(x) && !x.awake);
  arrive(r);
  if (sol) { takeOver(sol, 'keeper', 3); r.host = sol; r.x = sol.x; r.y = sol.y; r.name = 'the Warden, wearing Adrian'; sol.away = true; sol.path = null; feed('The Warden has taken your father.', 'bad'); }
  G.registrar = r; G.ents.push(r); G.byId.set(r.id, r);
  return r;
}

// gapFresh: seconds from the end of one blow of a chain to the start of the next, its first half. gap: its cool past
// half, counted from the start of a blow (0.12 s runs out inside the blow: back to back, as it always was).
export const WARDEN = { gapFresh: 0.35, gap: 0.12 };
export function updateKeeper(r, dt) {
  dt *= mod(r, 'clock');
  if (r.leaving) { r.atk.phase = 'idle'; r.dying = (r.dying || 0.01) + dt * 0.6; if (r.dying >= 1) r.alive = false; return; }
  if (r.spawnT > 0) { r.spawnT -= dt; return; }
  // Holding her up in the Filing, or on its knees at the end (src/climax.js): it does nothing else.
  if (r.grip || r.kneel) { r.atk.phase = 'idle'; r.moving = false; return; }
  // Waiting out her practice (src/mastery.js G.wardenWait): it stands, even halfway over a car (put back after).
  // (A swing winding up is dropped; a recovery is kept, frozen, so what the run put back plays on: Grok review F2.)
  if (G.wardenWait) { if (r.atk.phase === 'windup') r.atk.phase = 'idle'; r.moving = false; return; }
  // Over a car it was wedged against (chase): the vault plays out, as a Shade's does, wherever Iris is. (Before the
  // Hall's wait below: with her gone out mid-vault it hung over the car, and when she came back it jumped the 194 px
  // the car had rolled on meanwhile.)
  if (r.vault) {
    if (r.stun > 0) { const v = r.vault, back = v.t < v.total / 2; r.x = v.on.x + (back ? v.ax : v.bx); r.y = v.on.y + (back ? v.ay : v.by); r.vault = null; }
    else { slide(r, dt); return; }
  }
  // Iris is out in the Hall: it cannot find her, so it waits where it is, its swing let go.
  if (G.player.away) { r.atk.phase = 'idle'; r.moving = false; return; }
  r.moving = false; r.cool -= dt;
  updateAttack(r, dt);
  const o = G.player;
  if (o.ko > 0 || r.atk.phase !== 'idle') return;
  const d = dist(r, o);
  // Lethe heard Argus's line run hot (src/hacks.js): the Warden comes on faster for a few seconds.
  const surge = r.surge > 0 ? (r.surge -= dt, r.surgeK || 1) : 1;
  if (d > ATK.reg.range + o.r - 10) chase(r, o, dt, r.speed * compute() * surge);
  else {
    r.facing = Math.atan2(o.y - r.y, o.x - r.x);
    if (r.cool <= 0) {
      // Its first half is the lesson: two blows to a chain at most, a clear beat between them. Past half it chains as it
      // always has, back to back, up to three (Batch H: the curve; the Warden is still the test).
      // (Its cool runs down through the blow itself, so the first half's beat is counted from where the blow ends.)
      const fresh = r.hp > r.maxHp * 0.5, gap = fresh ? ATK.reg.wind + ATK.reg.rec + WARDEN.gapFresh : WARDEN.gap;
      if (r.chain > 0) { startAttack(r, 'reg', r.facing); r.chain--; r.cool = r.chain ? gap : rand(0.8, 1.3); }
      else if (keeperBlow(r, o) === 'slam') { startAttack(r, 'slam', r.facing); r.cool = rand(0.9, 1.4); }   // wide when she slips sideways
      else { startAttack(r, 'reg', r.facing); r.chain = fresh ? 1 : 1 + (Math.random() < 0.4 ? 1 : 0); r.cool = gap; }
    }
  }
}

const heldHeat = () => !!G.player && ((G.control === 'tick' && G.player.away) || G.heatHold > 0);
// Lethe watches everything. Trouble builds "heat" on whoever caused it, and heat brings Shades.
let tallyT = 0;
export function updateTally(dt) {
  tickWorld(dt);                                  // the minds' clock, the town's grid, and bullet time seen from the street
  scatterStep(dt);                                // a fight in the street: everyone else gets out of it
  reinforce(dt);                                  // and Control reaches for whoever is standing round it
  updateStreet(dt);                               // the café counters, the workplaces' places, a beat of the street's talk
  updateCivic(dt);                                // the three parts of town: Calm, Watched, Curfew (src/civic.js)
  // Iris hidden while Max is played, and for a moment after she is back (src/switching.js): her Wanted neither cools
  // nor drops, so leaving her is not a way to shake it. What the story clears in that time (a clean count, a seam
  // shut, being put back under) and what Max's hacks add to it (a hot trace) both stand.
  const held = heldHeat();
  for (const [id, h] of G.heat) {
    if (id === 'player' && held) continue;
    const nh = h - dt * 1.5;
    if (nh <= 0) G.heat.delete(id); else G.heat.set(id, nh);
  }
  tallyT -= dt;
  if (tallyT > 0) return;
  tallyT = 1;
  for (const [id, h] of G.heat) {
    if (h < 30) continue;
    const o = G.byId.get(id);
    if (o === G.player && held && !live(o)) continue;                        // hidden: kept, but nobody new is sent
    if (!live(o) || o.ko > 0 || o.dazed) { G.heat.delete(id); continue; }   // the woken are handled by the wave, not by attention
    const active = G.ushers.filter(u => u.target === o && !u.leaving).length;
    if (active < Math.min(3, Math.ceil(h / 45))) {
      // For Iris, Lethe can only send them to where she was last noticed.
      const at = o === G.player ? guessWren() : undefined;
      const host = Math.random() < 0.65 ? hostFor(at || o) : null;
      if (host) possess(host, o, { at }); else { spawnGuard(o, { at }); if (o.kind === 'resident') feed(`${Nm.control} sent a ${Nm.watcher} for ${o.name}.`, 'bad'); }
      G.heat.set(id, h - 25);
    }
  }
}

/* ---------- fighters from the camp ---------- */

// A freed fighter logs back in beside Iris for a short while. They are awake, so Lethe cannot play them.
export function spawnAlly(res) {
  const p = G.player;
  // Somewhere they can stand: beside Iris if there is room, else the nearest open pavement (she may be up on a roof).
  let x = p.x + rand(-30, 30), y = p.y + rand(20, 40);
  const room = (x, y) => x > T && y > T && x < PW - T && y < PH - T && roomAt(x, y, girth({ r: 10, kind: 'ally' }));
  if (p.roof || !room(x, y)) {
    search: for (let d = 24; d <= 200; d += 8) for (let k = 0; k < 16; k++) {
      const qx = p.x + Math.cos(k * Math.PI / 8) * d, qy = p.y + Math.sin(k * Math.PI / 8) * d;
      if (room(qx, qy)) { x = qx; y = qy; break search; }
    }
  }
  const a = newFighter('ally', x, y, {
    id: 'ally' + (uid++), name: res.name, hp: 90, maxHp: 90, r: 10, speed: 135, dmgMul: 1.8,
    color: res.color, hair: res.hair, skin: res.skin, life: 28, spawnT: 0.6, path: null, act: {},
  });
  G.allies.push(a); G.ents.push(a); G.byId.set(a.id, a);
  feed(`${res.name} logged in beside you.`, 'good');
  sfx('perfect');
}

export function updateAlly(a, dt) {
  a.life += dt * (mod(a, 'clock') - 1);                     // quicker, not gone sooner
  dt *= mod(a, 'clock');
  if (a.dying) { a.dying += dt * 1.2; if (a.dying >= 1) a.alive = false; return; }
  if (a.spawnT > 0) { a.spawnT -= dt; return; }
  a.life -= dt; a.moving = false; a.cool -= dt;
  if (a.life <= 0) { a.dying = 0.01; feed(`${a.name} logged back out.`); return; }
  if (a.stun > 0) return;
  updateAttack(a, dt);
  let foe = null, bd = 480;
  // The same grid every mind uses: only the Shades filed nearby are considered.
  near(a.x, a.y, 480, e => { if ((e.kind !== 'usher' && e.kind !== 'registrar') || !targetable(e) || e.leaving || e.lesson || e.trial) return; const d = dist(a, e); if (d < bd) { bd = d; foe = e; } });
  a.target = foe;
  if (a.atk.phase !== 'idle') return;
  if (!foe) { if (live(G.player) && dist(a, G.player) > 60) chase(a, G.player, dt, a.speed); return; }
  a.shotCd = (a.shotCd || 1) - dt;              // fighters from the camp bring a pistol in with them
  if (bd > 110 && a.shotCd <= 0 && lineClear(a, foe) && !covered(a, foe)) { a.shotCd = 1.7; a.facing = Math.atan2(foe.y - a.y, foe.x - a.x); fire(a, a.facing, 480, 12); }
  if (bd > ATK.npc.range + foe.r - 6) chase(a, foe, dt, a.speed);
  else { a.facing = Math.atan2(foe.y - a.y, foe.x - a.x); if (a.cool <= 0) { startAttack(a, 'npc', a.facing); a.cool = rand(0.35, 0.7); } }
}

/* ---------- a fight in the street: everyone else gets out of it ---------- */

// The whole street round a fight (src/panic.js fightZone) runs from it, not just the passers-by: residents too. Some
// duck into the nearest doorway that is not towards it and press into it; the rest get well away along the
// pavements (waiting at the kerb for the lights and the cars like anyone: a panic is no reason to stand in a road),
// and stand hunched, watching, until the street has been quiet PANIC.CALM seconds or so. Then back to the day.
// Who runs: anyone ordinary. Never the woken (they keep by Iris), Adrian, a stand-in (Control's own eyes: it stands
// and watches), anyone a story beat is moving, walking with Iris, talking to her, gripped, or already in it.
export const SCATTER = { every: 0.25, doorReach: 240, cd: 3, kerbMax: 8 };
const SC = { t: 0, paths: 0, gaspT: -99, z: null, zT: NaN, zSeq: -1, doors: null, doorsOf: null, doorsN: -1 };
// The fight's zone, worked out once a tick for the whole street (not once for every resident scattering from it).
function zoneNow() {
  if (SC.zT !== G.wt || SC.zSeq !== MIND.seq) { SC.z = fightZone(); SC.zT = G.wt; SC.zSeq = MIND.seq; }
  return SC.z;
}
const SCATTER_BUSY = ['fight', 'flee', 'scatter', 'steal', 'report'];
export function scatters(a) {
  const p = G.player;
  return live(a) && !a.away && !a.dazed && !a.awake && !a.kin && !a.bot && !a.out && !directed(a) && !(a.escort > 0) && !a.turning && !(a.stun > 0) && !a.grab &&
    !(G.dialog && G.dialog.speaker === a.name) && !SCATTER_BUSY.includes(a.act.type) && a.act.other !== p && !inStep(a) && p?.channel?.anchor !== a;
}
export function scatterStep(dt) {
  SC.paths = 2;                                         // routes a frame for the running (a whole street at once)
  if ((SC.t -= dt) > 0) return;
  SC.t = SCATTER.every;
  const z = zoneNow();
  if (!z || !crowdOn()) return;
  for (const a of G.residents) if (!(a.scatterCd > MIND.now) && Math.hypot(a.x - z.x, a.y - z.y) < z.r && scatters(a)) startScatter(a, z);
}
// Every doorway in town, kept until the town is laid out again.
const DOORS = () => (SC.doorsOf === buildings[0] && SC.doorsN === buildings.length) ? SC.doors
  : (SC.doorsOf = buildings[0], SC.doorsN = buildings.length, SC.doors = buildings.map(b => b.door));
export function startScatter(a, z) {
  const d = Math.hypot(a.x - z.x, a.y - z.y), h = a.mind ? a.mind.h : 0.5;
  const door = h < 0.45 || d < 180 ? doorAway(a, z, DOORS(), SCATTER.doorReach) : null;
  const to = door ? { x: door.x, y: door.y } : awayFrom(a, z);
  a.target = null; a.path = null; a.kerbT = 0;
  // A startled look at it first: the nearer, the sooner they move.
  a.act = { type: 'scatter', phase: 'start', t: Math.min(0.6, d / 1100) + 0.12 + 0.2 * ((h * 7.3) % 1), age: 0, other: null, from: { x: z.x, y: z.y }, to, door: !!door, run: d < 380, n: 0 };
  a.lookAt = { x: z.x, y: z.y }; a.lookUntil = G.t + 0.8;
  a.scatterCd = MIND.now + SCATTER.cd;
  if (G.t - SC.gaspT > 1.4 && G.player && Math.hypot(a.x - G.player.x, a.y - G.player.y) < 420) { SC.gaspT = G.t; sfx('gasp', { x: a.x, y: a.y }); }
}
function scatterAct(a, act, dt) {
  const z = zoneNow(), from = z || act.from;
  if (z) act.from = { x: z.x, y: z.y };
  // The fight has come to them: further off again (a few times at most).
  if (z && act.phase !== 'start' && act.n < 3 && Math.hypot(a.x - z.x, a.y - z.y) < (act.door && act.phase === 'do' ? 260 : 150)) {
    act.n++; act.to = awayFrom(a, z); act.door = false; act.phase = 'start'; act.t = 0.05; act.run = true; a.path = null;
  }
  if (act.phase === 'start') {
    a.lookAt = from; a.lookUntil = G.t + 0.3; a.facing += angTo(a, from) * Math.min(1, 8 * dt);
    if ((act.t -= dt) > 0 || SC.paths <= 0) return;
    SC.paths--;
    a.path = findPath(a.x, a.y, act.to.x, act.to.y, true);
    act.phase = a.path ? 'travel' : 'do';
    return;
  }
  if (act.phase === 'travel') {
    if (!z && sinceFight() > PANIC.CALM) { decide(a); return; }      // over before they got there: on with the day
    if (atKerb(a)) {
      a.facing = Math.atan2(a.path[0].y - a.y, a.path[0].x - a.x);
      // Kept at the kerb (a long red, a car stood over the way): they hide where they are, on the pavement.
      if (a.kerbT > SCATTER.kerbMax) { act.phase = 'do'; act.door = false; a.path = null; }
      return;
    }
    if (followPath(a, dt, a.speed * (act.run ? 1.9 : 1.35)) || act.age > 30) { act.phase = 'do'; a.path = null; }
    return;
  }
  // Hiding: pressed into the doorway (facing in), or hunched and watching it from well back.
  a.cower = !!z || sinceFight() < 2;
  if (act.door) a.facing += angDiff(-Math.PI / 2, a.facing) * Math.min(1, 6 * dt);
  else if (from) a.facing += angTo(a, from) * Math.min(1, 4 * dt);
  // Quiet a while (each their own while: the brave first): back to the day.
  const h = a.mind ? a.mind.h : 0.5;
  if ((!z && sinceFight() > PANIC.CALM + 4 * h) || act.age > 90) { a.cower = false; decide(a); }
}
const angTo = (a, o) => angDiff(Math.atan2(o.y - a.y, o.x - a.x), a.facing);

/* ---------- Control reaches for the bystanders ---------- */

// During a fight Control takes over people standing round it as reinforcements (possess). A tell first, REINF.turn
// seconds of world time (bullet time stretches it): the body stops dead and shakes, flickers to wire, and a red ring
// closes on it. A blow in that time breaks the reach. Then the Watcher steps out of them. Fair: one at a time, a cap
// per fight and a wait between, both from Iris's Wanted and how far the story has gone (none in the first fight, in
// the Warden's, or once Control has let go); never more than REINF.most on her at once; never the woken, anyone
// walking with her, Ruth, Max, Adrian or one of the six (only a story beat takes those), never someone right beside
// her, and someone in shot rather than not, so the tell is seen.
export const REINF = { turn: 0.8, min: 120, max: 460, firstAt: 4, most: 4, reset: 10 };
export const RF = { fightT: 0, cd: 0, n: 0, pending: [] };
export function reinforceCap(heat = G.heat.get('player') || 0, stage = G.stage, act = G.act || 1) {
  if (stage !== 4) return 0;
  return Math.min(3, 1 + (act >= 2 ? 1 : 0) + (heat >= 60 ? 1 : 0));
}
export const reinforceWait = (heat = G.heat.get('player') || 0, act = G.act || 1) => Math.max(5, 12 - 2 * (act - 1) - heat / 30);
export function hostable(c, p = G.player) {
  if (!c || c.turning || c.out || c.away) return false;
  const d = Math.hypot(c.x - p.x, c.y - p.y);
  if (d < REINF.min || d > REINF.max) return false;
  if (c.extra) return c.alive && !c.reaction && !(c.act && c.act.door && c.act.type === 'leave' && Math.hypot(c.act.to.x - c.x, c.act.to.y - c.y) < 30);
  // (Nor a stand-in or Tobiah: Control's own bodies, and the Ines beat needs him, src/rescues.js.)
  return live(c) && c.kind === 'resident' && !c.bot && !c.tobiah && !c.of && !c.dazed && !c.awake && !c.kin && !c.authored && !spared(c) && !directed(c) && !(c.escort > 0) && !c.grab &&
    c.act.other !== p && !(G.dialog && G.dialog.speaker === c.name) && !c.roof && p.channel?.anchor !== c;
}
function onIris(p) { return G.ushers.filter(u => u.alive && !u.leaving && u.target === p).length; }
export function reinforce(dt) {
  const p = G.player;
  // The tells running: each turns when its time is up, if it still can.
  for (let i = RF.pending.length - 1; i >= 0; i--) {
    const k = RF.pending[i], c = k.c;
    k.t -= dt;
    if (!c.turning || (c.extra ? !c.alive || c.out || !G.extras.includes(c) : !live(c) || c.dazed || c.away)) { RF.pending.splice(i, 1); c.turning = null; continue; }
    if (k.t > 0) continue;
    RF.pending.splice(i, 1); c.turning = null;
    if (!p || G.realm !== 'sim' || p.away) continue;
    RF.turnedTotal = (RF.turnedTotal || 0) + 1;
    if (c.extra) {
      // A passer-by has no one inside to give back: the Watcher simply stands where they stood.
      const u = spawnGuard(p, { quiet: true }); u.x = c.x; u.y = c.y; u.spawnT = 0.6; u.kx = u.ky = 0; u.reinforce = true;
      c.out = true;
      G.fx.push({ type: 'ring', x: c.x, y: c.y, r: 6, t: 0, life: 0.5, color: '#ffffff', owner: u });
      G.stutter = Math.max(G.stutter, 0.25); sfx('glitch');
      feed(`${Nm.control} took a passer-by's hands.`, 'bad');
      emit('guard', u);
    } else { const u = possess(c, p); u.reinforce = true; }
  }
  if (!p || G.realm !== 'sim' || p.away || G.control !== 'wren' || G.registrar || G.dialog || G.over || G.gapStop > 0) return;
  const z = zoneNow();
  // (A lesson's Watcher is Ruth's practice, not a fight Control is in: nobody is put on to join it. Batch E: they did,
  // and the real Watchers that came held the lesson paused for good, src/lessons.js realFight.)
  const on = !!z && G.ushers.some(u => u.alive && !u.leaving && !u.away && !u.lesson && !u.trial && u.target === p && Math.hypot(u.x - p.x, u.y - p.y) < 320);
  if (!on) { if (sinceFight() > REINF.reset) { RF.fightT = 0; RF.n = 0; } return; }
  RF.fightT += dt; RF.cd -= dt;
  const heat = G.heat.get('player') || 0;
  if (RF.fightT < REINF.firstAt || RF.cd > 0 || RF.n >= reinforceCap(heat) || RF.pending.length || onIris(p) >= REINF.most) return;
  const c = pickHost(p);
  if (!c) { RF.cd = 1; return; }
  RF.n++; RF.cd = reinforceWait(heat);
  turnHost(c, p);
}
// The bystander to take: in shot if any is, about a street's width from her.
export function pickHost(p = G.player) {
  let best = null, bs = -Infinity;
  const score = c => { const d = Math.hypot(c.x - p.x, c.y - p.y); return (G.inView && G.inView(c.x, c.y) ? 400 : 0) - Math.abs(d - 260) + (c.extra ? -60 : 0); };
  for (const c of G.residents) if (hostable(c, p)) { const s = score(c); if (s > bs) { bs = s; best = c; } }
  for (const c of G.extras) if (hostable(c, p)) { const s = score(c); if (s > bs) { bs = s; best = c; } }
  return best;
}
export function turnHost(c, p = G.player) {
  c.turning = { t0: G.t };
  c.moving = false; c.path = null;
  if (!c.extra) { c.act = { type: 'idle', t: 2 }; c.target = null; }
  RF.pending.push({ c, t: REINF.turn, second: false });
  // The tell: a red ring closing in on them over the whole of it (src/render3d.js draws a `close` ring shrinking).
  G.fx.push({ type: 'ring', x: c.x, y: c.y, r: 46, t: 0, life: REINF.turn, color: '#ff4a3d', owner: c, close: true, tell: true });
  sfx('tell', { x: c.x, y: c.y });
}
// A blow, or anything else, broke the reach: they are themselves again (shaken).
export function unturn(c, byIris = false) {
  if (!c.turning) return;
  c.turning = null;
  G.fx = G.fx.filter(f => !(f.tell && f.owner === c));             // its closing ring goes with it
  const i = RF.pending.findIndex(k => k.c === c); if (i >= 0) RF.pending.splice(i, 1);
  if (byIris) { RF.cd = Math.max(RF.cd, 3); G.floaters.push({ x: c.x, y: c.y, up: 30, owner: c, text: 'REACH BROKEN', t: 0, life: 1 }); }
}
hooks.unturn = c => unturn(c, true);
export function resetReinforce() { RF.fightT = 0; RF.cd = 0; RF.n = 0; for (const k of RF.pending) k.c.turning = null; RF.pending.length = 0; }

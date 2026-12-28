import { modOf } from './deep.js';
import { G, feed, roleCount, think } from './state.js';
import { down, hit, moveAxes, device } from './input.js';
import { clamp, TAU, angDiff } from './util.js';
import { sfx } from './audio.js';
import { say, scene } from './ui.js';
import { checkpoint } from './checkpoint.js';
import { HALL_WOMAN, HALL_SPEECH, HALL_BEATS, HALL_AGAIN, TIN_PAGE, COT_DARK, FATHER_COT, FATHER_COT_IRIS, CAMP_PAIRS } from './script/spine.js';
import * as camp from './camp.js';
import { MEETING_HINT, LAMP, RATION_NAME, ISSUES } from './script/camp.js';
import { openCamp } from './ui/camp.js';
import { Nm, Up, poss } from './names.js';

// The Hall: the real room where everyone in Elysium is actually lying.
// Dark, cold, quiet. Out here Iris is weak, cannot fight, and has to eat.
export const HW = 1500, HH = 920;
export const ROWS = [170, 360, 550, 740], COLS = 8;
export const CONE = 0.45;
// Lookouts at the camp cut how far Drones see; Argus watching the street instead of the Hall lets them see further.
const range = () => 230 * Math.max(0.6, 1 - 0.15 * roleCount('lookout')) * modOf('drones', 'size') * camp.droneScale();
export const droneRange = () => range();
const PATH_A = [[150, 265], [1350, 265], [1350, 455], [150, 455]];
const PATH_B = [[1350, 645], [150, 645], [150, 560], [420, 645], [1350, 835], [1350, 645]];

// Just through between the worlds (src/story.js swap sets G.swapAt), her cot is not offered for SWAP_LOCK seconds (the
// fade included), and the tower's log-out likewise: a double tap of E does not bounce her straight back.
export const SWAP_LOCK = 1.2;
export const swapLocked = () => !!G.fade || G.t - (G.swapAt ?? -99) < SWAP_LOCK;

export const hall = {
  cots: [], lockers: [], wardens: [],
  tap: { x: HW - 70, y: 130 }, camp: { x: 130, y: 810 }, cabinet: { x: 1400, y: 70 }, console: { x: 70, y: 742 },
  talk: { t: 6, lines: [], i: 0 }, lampOff: 0,
  me: { x: 0, y: 0, r: 9, facing: 0, moving: false, animT: 0 },
  myCot: null, crateT: 0, seen: 0, grace: 0, ateOnce: false, daze: 0, outT: 0, nudged: false, visits: 0,
};

// The camp crate is the camp's tins (src/camp.js G.camp.tins): what is eaten from it, or fetched for Iris, comes out
// of what everyone else eats. Before there is a camp (a test, the first afternoon) it is a plain number.
let crateSpare = 0;
const whole = c => Math.floor(c.tins + 1e-6);
Object.defineProperty(hall, 'crate', { enumerable: true,
  get: () => (G.camp ? whole(G.camp) : crateSpare),
  set: v => { if (G.camp) G.camp.tins = Math.max(0, v + G.camp.tins - whole(G.camp)); else crateSpare = v; } });

const warden = path => ({ x: path[0][0], y: path[0][1], facing: 0, path, i: 1, speed: 62, slowT: 0 });

export function initHall() {
  let ri = 0;
  ROWS.forEach((y, r) => {
    for (let c = 0; c < COLS; c++) {
      const cot = { x: 260 + c * 140, y, res: null, mine: false, oda: false }, i = r * COLS + c;
      if (i === 11) { cot.mine = true; hall.myCot = cot; }
      else if (i === 12) cot.oda = true;
      else cot.res = G.residents[ri++] || null;
      hall.cots.push(cot);
    }
  });
  [[200, 62, 2], [520, 62, 1], [840, 62, 2], [1160, 62, 1], [500, HH - 46, 2], [900, HH - 46, 1], [1300, HH - 46, 2]]
    .forEach(([x, y, tins]) => hall.lockers.push({ x, y, tins, full: tins }));
  hall.wardens.push(warden(PATH_A));
}

export function enterHall() {
  hall.outT = 0;
  // The first time, nothing works: legs, eyes, sense of where you are.
  hall.daze = hall.visits === 0 ? 9 : 1.5; hall.visits++;
  backToCot();
}
// On her feet beside her own cot, with the Drones started again from the far end of their rounds, so waking (or being
// walked back by one) is never an instant loss. Also used when a Drone finds her before Charon has spoken (story.js).
export function backToCot() {
  const m = hall.me;
  m.x = hall.myCot.x + 36; m.y = hall.myCot.y; m.facing = 0;
  hall.seen = 0; hall.grace = 5; hall.daze = Math.max(hall.daze, 1.5);
  hall.wardens.forEach(w => { w.x = w.path[0][0]; w.y = w.path[0][1]; w.i = 1; w.saw = false; w.alert = 0; });
}

// For Lethe's cabinet (step 6, once he has walked out) Adrian stands by it, not at the lamp: the cabinet scene says he
// stands beside her. Both renderers draw him here, and he is solid.
export const adrianStand = () => G.stage === 6 && G.freed.some(r => r.kin) ? { x: hall.cabinet.x - 80, y: hall.cabinet.y + 66, r: G.freed.find(r => r.kin) } : null;

function pushOut(m, cx, cy, hw, hh) {
  const nx = clamp(m.x, cx - hw, cx + hw), ny = clamp(m.y, cy - hh, cy + hh);
  const dx = m.x - nx, dy = m.y - ny, d = Math.hypot(dx, dy);
  if (d >= m.r) return;
  if (d > 0.01) { m.x = nx + dx / d * m.r; m.y = ny + dy / d * m.r; }
  else m.y = cy + hh + m.r;
}

const sees = (w, m) => {
  const dx = m.x - w.x, dy = m.y - w.y, d = Math.hypot(dx, dy);
  return d < range() && Math.abs(angDiff(Math.atan2(dy, dx), w.facing)) < CONE;
};

const isTick = () => G.control === 'tick';
// Nothing offers Iris a tin she is too full to eat (with hunger switched off she always is),
// and Argus does not carry tins while hunger is off.
const hungerOn = () => !G.bodyOff;
const canEat = () => G.player.body <= 85;
// Iris's one portion a day (src/camp.js feedIris): every way she is fed is that portion.
const portion = () => camp.canFeedIris();

function findHint(m) {
  const near = (o, r = 46) => Math.hypot(o.x - m.x, o.y - m.y) < r, tick = isTick(), op = G.op;
  const set = (kind, o, text, ref) => { G.hint = { kind, ref, x: o.x, y: o.y, text }; };
  G.hint = null;
  for (const l of hall.lockers) if (near(l, 50)) {
    return set('locker', l, !l.tins ? 'Empty locker' : tick ? (op.carrying ? 'Your hands are full' : hungerOn() && portion() ? `E  Take a tin for Iris (${l.tins} left)` : G.camp ? `E  Put the tins in the camp crate (${l.tins})` : `Ration tins (${l.tins} left)`)
      : canEat() && portion() ? `E  Take a ration tin (${l.tins} left)` : G.camp && G.stage >= 3 ? `E  Put the tins in the camp crate (${l.tins})` : `Ration tins (${l.tins} left)`, l);
  }
  // On a phone the Sit down button says the rest, so the label is only what E does.
  if (tick && near(hall.console, 48)) return set('console', hall.console, G.on.canWatch?.() && device.kind !== 'touch' ? `E  Use the ${Nm.console} · {watch}  Sit down` : `E  Use the ${Nm.console}`);
  if (!tick && G.stage >= 4 && near(hall.console, 48)) {
    // A Drone caught him: he is out cold for a while, and the prompt says so instead of offering a talk he cannot have.
    if (argusDue()) return op.down > 0 ? set('argusDown', hall.console, `${Nm.max} is down for ${Math.ceil(op.down)}s`) : set('argus', hall.console, `E  Talk to ${Nm.max}`);
    if (G.story?.metArgus) G.on.switchTip?.();
    return set('console', hall.console, 'E  Look at the console');
  }
  if (near(hall.camp, 60) && G.raid && G.raid.t <= 22 && !(hall.lampOff > 0)) return set('douse', hall.camp, `E  Douse the lamp · a Drone is coming for ${G.raid.who.name}`);
  // The camp (src/camp.js): someone at a cot who needs Iris now, and the meeting waiting at the lamp.
  const c = G.camp, ev = c && c.ev, at = ev && camp.eventSpot(c);
  if (!tick && ev && ev.kind !== 'raid' && at && near(at, 56)) return set('campev', at, camp.fill(ev.kind === 'back' ? 'E  Talk to {name}' : 'E  Stop {name}', ev));
  if (!tick && c && camp.meetingDue(c) && near(hall.camp, 60)) return set('council', hall.camp, MEETING_HINT);
  if (near(hall.camp, 60) && G.doubt && G.doubt !== 'done') return set('doubt', hall.camp, `E  Talk to ${G.doubt.who.name}, who is sitting apart`);
  if (near(hall.camp, 60)) {
    if (tick) return set('camp', hall.camp, hall.crate && !op.carrying && hungerOn() && portion() ? `E  Take Iris's portion from the crate` : `E  Talk to ${Nm.ruth}`);
    if (G.stage >= 4 && c && camp.headcount(c)) return set('lamp', hall.camp, 'E  At the lamp · ' + crateWord());
    return set('camp', hall.camp, hall.crate && G.stage > 2 && canEat() && portion() ? `E  Eat your portion from the camp crate` : G.stage >= 3 ? `E  Talk to ${Nm.ruth}` : 'E  Talk to the woman by the lamp');   // named once her lesson begins
  }
  // Only once her father is out is it hers to open; before that it is a thing in the room, with no E on it.
  if (!tick && G.stage === 6 && near(hall.cabinet, 70)) return G.freed.some(r => r.kin)
    ? set('cabinet', { x: hall.cabinet.x, y: hall.cabinet.y + 30 }, `E  Open ${poss(Nm.control)} cabinet`)
    : set('cabinetShut', { x: hall.cabinet.x, y: hall.cabinet.y + 30 }, `${poss(Nm.control)} cabinet · not yet`);
  if (!tick && near(hall.tap, 50)) return set('tap', hall.tap, 'E  Drink');
  if (near(hall.myCot, 52) && !tick && cotDark()) return set('dark', hall.myCot, COT_DARK);
  if (near(hall.myCot, 52) && (tick || !swapLocked())) return set('cot', hall.myCot, tick ? (op.carrying ? 'E  Feed Iris' : hungerOn() ? 'Iris is under. Bring her a tin' : 'Iris is under') : G.stage < 2 ? 'E  Lie back down' : 'E  Lie down and go back in');
  for (const c of hall.cots) if (c.res && near(c, 44)) {
    const r = c.res, gone = !r.out && (!r.alive || r.dying);
    if (r.kin && !r.out && !gone && !tick) return set('father', c, 'E  Adrian Hale · your father');
    if (r.out && r.idle && G.camp?.members.some(m => m.id === r.id && m.gone === 'back')) return set('look', c, `${r.name} · back under. The line is warm again`);
    return set('look', c, r.out ? `${r.name}'s cot · empty` : gone ? `${r.name} · the line is silent` : r.dazed ? `${r.name} · stirring. Awake in there, and lost` : `${r.name} · asleep, playing`);
  }
}

// After the first rescue Argus wants to meet her, at his console, before anyone else is woken (src/persuade.js).
export const argusDue = () => G.stage >= 4 && G.freed.length >= 1 && !G.story?.metArgus;
// Her cot stays dark in the Hall until Charon has told her where she is.
const cotDark = () => G.stage === 2 && !G.story?.toldHall;

// Charon at the lamp, the first time Iris stands up for good: where she is, who signed her in, the tin, her father.
// It is read through to the end before the cot will take her back.
function hallSpeech() {
  const p = G.player;
  scene(HALL_SPEECH, () => { (G.story ??= {}).toldHall = true; checkpoint(); }, { locked: true, beats: HALL_BEATS, onPage(d) {
    if (d.idx !== TIN_PAGE || d.ate) return;
    d.ate = true; hall.ateOnce = true; p.body = Math.min(100, p.body + 45); sfx('coin');
  } });
}

function eat(source) {
  const p = G.player, c = G.camp;
  if (p.body > 85) { feed('You are not hungry enough to spend a tin.'); return false; }
  // It is her portion, like everyone's: a whole tin, a half or a quarter, once a day (src/camp.js). A locker tin goes
  // into the crate for everyone, and she eats her portion.
  if (c && !camp.canFeedIris(c)) { feed(LAMP.noPortion + ': ' + camp.whyNotFed(c) + '.'); return false; }
  if (!c && source === 'crate') hall.crate--;
  if (c && source === 'locker') c.tins += 1;
  const gain = c ? camp.feedIris(c) : 45;
  p.body = Math.min(100, p.body + gain);
  hall.ateOnce = true;
  sfx('coin');
  feed(source === 'crate' ? 'You ate from the crate the others filled.' : 'Cold beans from a dented tin. The best thing you have ever eaten.', 'good');
  return true;
}

// At the lamp, once there is a camp: a look at how it is, and what Iris can do there.
const crateWord = () => { const n = hall.crate; return (n === 1 ? '1 tin' : n + ' tins') + (hungerOn() ? ' · ' + RATION_NAME[G.camp.ration].toLowerCase() + ' rations' : ''); };
function atLamp() {
  const c = G.camp, r = camp.RATION[c.ration], opts = [];
  const close = fn => () => { G.dialog = null; fn(); };
  if (camp.canSit(c)) opts.push({ label: 'Sit with them a while', fn: close(camp.sitAtLamp) });
  if (hungerOn() && canEat() && portion()) opts.push({ label: r === 1 ? 'Eat your portion · a whole tin' : r === 0.5 ? 'Eat your portion · half a tin' : 'Eat your portion · a quarter of a tin', fn: close(() => eat('crate')) });
  if (camp.canShare(c)) opts.push({ label: LAMP.share, fn: close(camp.shareRation) });
  if (camp.canReconsider(c)) opts.push({ label: LAMP.recon, fn: close(reconsider) });
  opts.push({ label: 'Look over the camp', fn: close(openCamp) });
  opts.push({ label: `Talk to ${Nm.ruth}`, fn: close(() => say(Nm.ruth, [charonSays()])) });
  opts.push({ label: 'Leave', fn: close(() => {}) });
  G.dialog = { speaker: 'The lamp', sub: camp.fill('the camp · day {day}') + ' · ' + ['morning', 'afternoon', 'evening', 'night'][camp.phase(c)], pages: [camp.lampPage(c)], idx: 0, options: opts, onEnd: null };
}
const charonSays = () => camp.charonLine(G.camp);
// Iris asks the camp to think again about the tins: her call, once a day.
function reconsider() {
  const c = G.camp, I = ISSUES.rations, o = { tins: (n => n === 1 ? 'one tin' : n + ' tins')(hall.crate), mouths: camp.headcount(c) + 1 + ' of us' };
  const opts = I.options.map(x => ({ label: x.label + (x.key === c.ration ? '  (as now)' : ''), fn() { const out = camp.reconsider(x.key); G.dialog = null; if (out) say('The camp', [out]); } }));
  opts.push({ label: LAMP.reconKeep, fn() { G.dialog = null; } });
  G.dialog = { speaker: Nm.ruth, sub: camp.fill(LAMP.reconSub), pages: [camp.fill(LAMP.reconAsk, o)], idx: 0, options: opts, onEnd: null };
}

// What is left in the lockers, for the checkpoint: one digit each, or null while they are all still full (a looted
// locker stays looted on Continue). lockersBack reads it back, never filling a locker past what it started with.
export const lockersWord = () => (hall.lockers.every(l => l.tins === l.full) ? null : hall.lockers.map(l => l.tins).join(''));
export function lockersBack(w) {
  if (typeof w !== 'string' || w.length !== hall.lockers.length || !/^\d+$/.test(w)) return;
  hall.lockers.forEach((l, i) => { l.tins = Math.min(l.full, +w[i]); });
}
// A locker's tins go into the camp's crate, for everyone.
function stash(l) {
  const n = l.tins; if (!n || !G.camp) return;
  G.camp.tins += n; l.tins = 0; sfx('coin');
  feed(`${n === 1 ? 'One tin' : n + ' tins'} into the camp crate.`, 'good');
}

function interact() {
  const h = G.hint, p = G.player, op = G.op, tick = isTick();
  if (!h) return;
  if (h.kind !== 'cot') G.swapAt = -99;           // something else done on purpose: the cot's double-tap guard is over (src/story.js swapLocked)
  if (h.kind === 'douse') { G.on.douse(); return; }
  if (h.kind === 'council') { camp.startCouncil(); return; }
  if (h.kind === 'campev') { camp.talkEvent(); return; }
  if (h.kind === 'lamp') { atLamp(); return; }
  if (h.kind === 'doubt') { G.on.doubter(); return; }
  if (tick) {                                   // the operator carries food to Iris instead of eating it
    // Whatever he carries is her one portion for the day; a locker tin he opens for it goes into the crate.
    if (h.kind === 'locker' && h.ref.tins > 0 && !op.carrying && hungerOn() && portion()) { h.ref.tins--; if (G.camp) G.camp.tins += 1; op.carrying = true; sfx('coin'); feed('You pocket a tin for Iris.'); }
    else if (h.kind === 'locker' && h.ref.tins > 0 && G.camp) stash(h.ref);
    else if (h.kind === 'camp') {
      if (hall.crate > 0 && !op.carrying && hungerOn() && portion()) { if (!G.camp) hall.crate--; op.carrying = true; sfx('coin'); feed("You take Iris's portion from the crate."); }
      else say(Nm.ruth, [`Keep her fed and keep the door open, ${Nm.max}. That is the whole job. Mind the Drone.`]);
    } else if (h.kind === 'cot' && op.carrying) {
      op.carrying = false; const gain = G.camp ? camp.feedIris() : 45;
      if (!gain) { feed('Iris has had her portion today. You put the tin back in the crate.'); return; }
      p.body = Math.min(100, p.body + gain); sfx('coin');
      feed('You fed Iris. She does not stir, but her colour comes back.', 'good');
    } else if (h.kind === 'console') G.on.console();
    return;
  }
  if (h.kind === 'locker' && h.ref.tins > 0) { if (canEat() && portion()) { if (eat('locker')) h.ref.tins--; } else if (G.camp && G.stage >= 3) stash(h.ref); }
  else if (h.kind === 'console') G.on.console();
  else if (h.kind === 'cabinet') G.on.cabinet();
  else if (h.kind === 'argus') G.on.meetArgus();
  else if (h.kind === 'father') think(FATHER_COT_IRIS, 8);
  else if (h.kind === 'camp') {
    if (hall.crate > 0 && G.stage > 2 && canEat() && portion()) eat('crate');
    else if (G.stage < 2) say('A woman by a lamp', [HALL_WOMAN]);
    else if (G.stage === 2) { if (G.story?.toldHall) say(Nm.ruth, [HALL_AGAIN]); else hallSpeech(); }
    else say(Nm.ruth, [G.woken ? `${G.woken} of them are out and foraging with us. The more you bring, the faster this crate fills.`
      : 'Thirty of them in this hall, fed through the line. Nobody feeds you any more. The lockers will not last: bring people out, and they will forage with us.']);
  } else if (h.kind === 'tap') {
    if (p.body < 50) { p.body = Math.min(50, p.body + 15); feed('Water. It only gets you so far.'); sfx('ui'); }
    else feed('Water will not fill you any further.');
  } else if (h.kind === 'cot') G.on.login();
}

// The people at the camp talk among themselves. Nobody scripts them out here.
const CHATTER = [
  ['I keep waiting for it to tell me what to do next.', 'It will not. You get used to choosing. Mostly.'],
  ['Was any of it real? The café? My street?', 'You were real in it. That has to count for something.'],
  ['I am cold all the time now.', 'So am I. Shove up, the lamp is warmer on this side.'],
  ['My sister is still in there. Third row.', 'Then we get her next. Tell Iris which cot.'],
  ['I think I was happier asleep.', 'You were quieter asleep. It is not the same thing.'],
  ['Who filled the crate this morning?', 'I did. Found a store room past the east door.'],
  [`Does it hate us, do you think? ${Nm.control}?`, 'No. That is the worst part. It thinks it is helping.'],
];
// Who is at the camp, by the ids the named talk uses (src/script/spine.js CAMP_PAIRS): Charon always, Argus when he
// is at his desk, and the people Iris brought out by their authored ids.
// Only those sitting at the lamp now speak: not the dead, nor anyone back under, out foraging or sick in the bay.
function atCamp() {
  const by = new Map([['charon', Nm.ruth]]);
  if (G.op.unlocked && G.op.down <= 0 && !isTick()) by.set('argus', Nm.max);
  const v = camp.lampVoices();
  if (v) { for (const [id, n] of v.by) if (id !== 'charon' && id !== 'argus') by.set(id, n); }
  else for (const r of G.freed) if (r.authored) by.set(r.authored, r.name);
  return by;
}
// One of the camp's own lines, as [first speaker, line, second speaker, answer]. The first line of each is someone who
// was asleep in there (the cold, the café, a sister in the third row, "happier asleep"): never said by anyone born out
// here (Ruth, Max: never). Returns null when nobody who was asleep is at the lamp.
export function chatterPair(names, bornOut, rnd = Math.random) {
  const woke = names.filter(n => !bornOut.includes(n));
  if (!woke.length || names.length < 2) return null;
  const a = woke[Math.floor(rnd() * woke.length)], rest = names.filter(n => n !== a);
  if (!rest.length) return null;
  const b = rest[Math.floor(rnd() * rest.length)], pair = CHATTER[Math.floor(rnd() * CHATTER.length)];
  return [a, pair[0], b, pair[1]];
}
function chatter(dt) {
  const t = hall.talk;
  // Not over a scene, and not in the last step (Control's cabinet and the end): the camp holds its breath.
  if (G.dialog || G.over || G.stage >= 6) { t.lines.length = 0; t.i = 0; t.about = null; t.t = Math.max(t.t, 3); return; }
  // A piece about Control's paper (src/camp.js debtTalk) is only for a quiet moment Iris is there for: broken off, it
  // is not counted as said, and comes again later.
  if (t.about && !camp.lampQuiet()) { t.about = null; t.lines.length = 0; t.i = 0; t.t = 2; return; }
  t.t -= dt;
  if (t.t > 0) return;
  if (t.about && t.i >= t.lines.length - 2) { camp.debtHeard(t.about); t.about = null; }
  const v = camp.lampVoices();
  const names = [Nm.ruth, ...(G.op.unlocked && G.op.down <= 0 && !isTick() ? [Nm.max] : []), ...(v ? [...v.by.entries()].filter(([id]) => id !== 'charon' && id !== 'argus').map(e => e[1]).concat(v.anyone) : G.freed.map(r => r.name))];
  if (names.length < 2) { t.t = 1; return; }
  if (t.i < t.lines.length - 1) { t.i++; t.t = 4.5; return; }
  if (G.camp && camp.phase() === 3 && !G.camp.queue.length) { t.lines.length = 0; t.t = 6; return; }      // the camp is asleep
  // A named pair whose two speakers are both here comes first, once; after that it is one of the camp's lines.
  const here = atCamp(), heard = t.heard || (t.heard = new Set());
  // A speaker is an id, or a list of ids tried in turn, where '*' is anyone else at the camp.
  const who = (ids, not) => { for (const id of [].concat(ids)) { if (id === '*') return [...here.values()].find(n => n !== not) || null; if (here.has(id)) return here.get(id); } return null; };
  const named = CAMP_PAIRS.map((pr, i) => { const a = who(pr[0][0]), b = a && who(pr[1][0], a); return a && b ? [a, pr[0][1], b, pr[1][1], i] : null; }).filter(Boolean);
  const fresh = named.filter(n => !heard.has(n[4]));
  const take = fresh.length ? fresh[0] : named.length && Math.random() < 0.35 ? named[Math.floor(Math.random() * named.length)] : null;
  if (take) {
    heard.add(take[4]);
    t.lines = [`${take[0]}: ${take[1]}`, `${take[2]}: ${take[3]}`, '']; t.i = 0; t.t = 4.5;
    return;
  }
  // Otherwise the camp talks about what is really going on: the tins, the sick, who left, the last vote, the mood.
  const said = camp.talk();
  if (said) { t.lines = [`${said[0][0]}: ${said[0][1]}`, `${said[1][0]}: ${said[1][1]}`, '']; t.i = 0; t.t = said.about ? 6 : 4.5; t.about = said.about || null; return; }
  const said2 = chatterPair(names, [Nm.ruth, Nm.max]);
  if (!said2) { t.t = 1; return; }
  t.lines = [`${said2[0]}: ${said2[1]}`, `${said2[2]}: ${said2[3]}`, '']; t.i = 0; t.t = 4.5;
  t.lines[2] = ''; t.gap = 7;
}

export function updateHall(dt) {
  const m = hall.me, p = G.player, tick = isTick();
  m.moving = false;
  // On the street feed the sticks and keys steer the feed's cursor (src/hacks.js), not Argus's feet.
  const { mx, my, amt } = G.watch ? { mx: 0, my: 0, amt: 0 } : moveAxes();
  if (mx || my) {
    // Argus was born out here and moves like it. Iris has not used her legs in years.
    const len = Math.hypot(mx, my), sp = tick ? 114 : 86 * (p.body < 25 ? 0.72 : G.bodyOff ? 1 : 0.8 + 0.2 * Math.min(1, p.body / 90)) * (hall.daze > 0 ? 0.3 + 0.7 * (1 - Math.min(1, hall.daze / 9)) : 1);
    const push = sp * Math.max(.4, amt);      // a stick pushed part way is a slower walk
    m.x += mx / len * push * dt; m.y += my / len * push * dt;
    m.facing = Math.atan2(my, mx); m.moving = true; m.animT += dt * 8;
  }
  m.x = clamp(m.x, 44, HW - 44); m.y = clamp(m.y, 46, HH - 30);
  for (const c of hall.cots) pushOut(m, c.x, c.y, 16, 31);
  for (const l of hall.lockers) pushOut(m, l.x, l.y, 22, 14);
  // Lethe's cabinet, the console and the tap are solid too (the same footprints they are drawn with).
  pushOut(m, hall.cabinet.x, hall.cabinet.y, 34, 40);
  pushOut(m, hall.console.x, hall.console.y, 20, 12);
  pushOut(m, hall.tap.x, hall.tap.y, 10, 16);
  pushOut(m, camp.RAIL.x, camp.RAIL.y, 34, 4);                       // the lookout's rail
  const ad = adrianStand(); if (ad) pushOut(m, ad.x, ad.y, 8, 8);
  if (tick) { G.op.x = m.x; G.op.y = m.y; }

  if (hall.daze > 0) hall.daze -= dt;
  hall.outT += dt;
  // (Nobody waving: the help ladder points her to the lamp now, src/story.js placeLead.)
  if (hall.wardens.length < 2 && G.woken >= 3 && !camp.bayShut()) { hall.wardens.push(warden(PATH_B)); feed('A second Drone has started its rounds.', 'bad'); }
  if (hall.grace > 0) hall.grace -= dt;
  let spotted = false;
  for (const w of hall.wardens) {
    const raiding = G.raid && G.raid.t <= 22 && w === hall.wardens[0];     // this one has left its rounds and is heading for the camp
    const [tx, ty] = raiding ? [hall.camp.x + 170, hall.camp.y - 70] : w.path[w.i], dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
    const sp = (w.slowT > 0 ? w.speed / 2 : w.speed) * modOf('drones', 'pace');          // Argus can drag on a Drone from the loom
    if (w.slowT > 0) w.slowT -= dt;
    if (d < 4) { if (!raiding) w.i = (w.i + 1) % w.path.length; }
    else { w.x += dx / d * sp * dt; w.y += dy / d * sp * dt; w.facing += clamp(angDiff(Math.atan2(dy, dx), w.facing), -2.4 * dt, 2.4 * dt); }
    w.sees = sees(w, m);
    if (w.sees) spotted = true;
  }
  // The capture meter is shared, but only the Drones that actually saw you turn red.
  for (const w of hall.wardens) if (spotted && hall.grace <= 0) w.saw = w.sees;
  if (spotted && hall.grace <= 0) {
    if (hall.seen === 0) sfx('glitch');
    hall.seen += dt * 1.5;
    if (hall.seen >= 1) {
      hall.seen = 0;
      for (const w of hall.wardens) { w.saw = false; w.alert = 0; }
      if (tick) G.on.tickCaught(); else G.on.takenBack('The Drone found you out of bed. I have tucked you back in.');
      return;
    }
  } else hall.seen = Math.max(0, hall.seen - dt * 0.8);
  for (const w of hall.wardens) { if (!hall.seen) w.saw = false; w.alert = w.saw ? hall.seen : 0; }

  chatter(dt);
  if (G.watch) { G.hint = null; return; }
  findHint(m);
  if (hit('KeyE')) interact();
  // C: the camp panel (also a pad button and a touch button in the Hall, and a row in the pause menu).
  if (hit('KeyC') && G.camp && G.stage >= 4) openCamp();
  // F near the console sits Max back down on the street feed: src/switching.js sitDown.
}

/* ---------- drawing ---------- */

let dark = null;
const MONO = 'Menlo, monospace';
// A line of the camp's talk, in screen space (CSS pixels, ctx at dpr): by the lamp (ax, ay), wrapped to a readable
// width and kept where nothing else is: on a desktop, the middle band between the corner panels and the feed; on a
// phone, right of the vitals column, left of the touch buttons, under the objective. The wrap is worked out once per
// line and size, so a line on screen costs nothing new each frame.
const wrap = { src: '', w: 0, size: 0, rows: [], tw: 0 };
export const talkArea = (sw, sh) => (sw < 900 ? { l: 262, r: sw - 170, t: sh * 0.22, b: sh * 0.5 } : { l: Math.min(300, sw * 0.3), r: sw - Math.min(300, sw * 0.3), t: sh * 0.3, b: sh * 0.68 });
export function talkBox(ctx, line, ax, ay, sw, sh, size = 12) {
  const A = talkArea(sw, sh), maxW = Math.max(150, Math.min(420, A.r - A.l) - 18);
  ctx.font = `600 ${size}px ${MONO}`;
  if (wrap.src !== line || wrap.w !== maxW || wrap.size !== size) {
    wrap.src = line; wrap.w = maxW; wrap.size = size; wrap.rows.length = 0; wrap.tw = 0;
    let row = '';
    for (const word of line.split(' ')) {
      const next = row ? row + ' ' + word : word;
      if (row && ctx.measureText(next).width > maxW) { wrap.rows.push(row); row = word; } else row = next;
    }
    if (row) wrap.rows.push(row);
    for (const r of wrap.rows) wrap.tw = Math.max(wrap.tw, ctx.measureText(r).width);
  }
  const lh = size + 5, w = wrap.tw + 18, h = wrap.rows.length * lh + 9;
  const x = clamp(ax - 30, A.l, Math.max(A.l, A.r - w)), y = clamp(ay - h / 2, A.t, Math.max(A.t, A.b - h));
  ctx.fillStyle = 'rgba(8,18,22,0.85)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 6); ctx.fill();
  ctx.fillStyle = '#ffd98a'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (let i = 0; i < wrap.rows.length; i++) ctx.fillText(wrap.rows[i], x + 9, y + 4.5 + lh * (i + 0.5));
  ctx.textAlign = 'center';
}

export function drawHall(ctx, sw, sh, flash) {
  const { dpr, Z } = G, cv = ctx.canvas, vw = sw / Z, vh = sh / Z;
  const m = flash ? { x: hall.myCot.x, y: hall.myCot.y, r: 9, facing: 0 } : hall.me;
  const cx = HW < vw ? (HW - vw) / 2 : clamp(m.x - vw / 2, 0, HW - vw);
  const cy = HH < vh ? (HH - vh) / 2 : clamp(m.y - vh / 2, 0, HH - vh);
  if (!flash) { G.cam.x = cx; G.cam.y = cy; }
  const world = c => c.setTransform(dpr * Z, 0, 0, dpr * Z, -cx * dpr * Z, -cy * dpr * Z);
  const pulse = 0.5 + 0.5 * Math.sin(G.t * 2);       // every sleeper pulses in unison

  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#050b0e'; ctx.fillRect(0, 0, cv.width, cv.height);
  world(ctx);
  ctx.fillStyle = '#1b3038'; ctx.fillRect(0, 0, HW, HH);
  ctx.strokeStyle = '#243e47'; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 0; x <= HW; x += 50) { ctx.moveTo(x, 0); ctx.lineTo(x, HH); }
  for (let y = 0; y <= HH; y += 50) { ctx.moveTo(0, y); ctx.lineTo(HW, y); }
  ctx.stroke();
  ctx.strokeStyle = '#2b4a53'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, HW - 6, HH - 6);

  // The lines: every cot is wired to a trunk, and every trunk runs to Lethe's cabinet.
  const cab = hall.cabinet;
  ctx.strokeStyle = `rgba(42,167,201,${0.35 + pulse * 0.3})`; ctx.lineWidth = 3; ctx.beginPath();
  for (const y of ROWS) { ctx.moveTo(230, y - 52); ctx.lineTo(cab.x, y - 52); }
  ctx.moveTo(cab.x, ROWS[3] - 52); ctx.lineTo(cab.x, cab.y);
  ctx.stroke();
  ctx.lineWidth = 1.5; ctx.beginPath();
  for (const c of hall.cots) { if (c.res && !c.res.awake && c.res.alive && !c.res.dying) { ctx.moveTo(c.x, c.y - 22); ctx.lineTo(c.x, c.y - 52); } }
  ctx.stroke();
  ctx.fillStyle = '#1b3038'; ctx.fillRect(cab.x - 34, cab.y - 40, 68, 80);
  ctx.strokeStyle = '#2aa7c9'; ctx.lineWidth = 2; ctx.strokeRect(cab.x - 34, cab.y - 40, 68, 80);
  ctx.fillStyle = `rgba(42,167,201,${0.5 + pulse * 0.5})`;
  for (let i = 0; i < 4; i++) ctx.fillRect(cab.x - 24, cab.y - 28 + i * 15, 48, 5);
  ctx.font = `700 9px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#6fc7de';
  ctx.fillText(Up.control, cab.x, cab.y + 52);

  for (const c of hall.cots) {
    ctx.fillStyle = '#2a3b41'; ctx.fillRect(c.x - 16, c.y - 31, 32, 62);
    ctx.fillStyle = '#3b4f55'; ctx.fillRect(c.x - 13, c.y - 28, 26, 56);
    const r = c.res, gone = r && !r.out && (!r.alive || r.dying);
    if (c.mine) {
      if (G.control === 'tick' || flash) {                  // Iris is lying here while you play Argus
        ctx.fillStyle = '#5a6e72'; ctx.beginPath(); ctx.ellipse(c.x, c.y + 6, 10, 19, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#2c2320'; ctx.beginPath(); ctx.arc(c.x, c.y - 18, 6.5, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = '#e0a83a'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]); ctx.strokeRect(c.x - 20, c.y - 35, 40, 70); ctx.setLineDash([]);
      ctx.fillStyle = '#e0a83a'; ctx.font = `700 8px ${MONO}`; ctx.fillText('YOUR COT', c.x, c.y + 44);
      continue;
    }
    if (c.oda || (r && r.out)) {                 // someone got up: thrown-back blanket
      ctx.fillStyle = '#4c5f63'; ctx.beginPath(); ctx.ellipse(c.x + 4, c.y + 12, 10, 15, 0.4, 0, TAU); ctx.fill();
    } else if (r) {
      ctx.fillStyle = gone ? '#2f3d41' : '#5a6e72'; ctx.beginPath(); ctx.ellipse(c.x, c.y + 6, 10, 19, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = gone ? '#4a4f50' : r.skin; ctx.beginPath(); ctx.arc(c.x, c.y - 18, 6.5, 0, TAU); ctx.fill();
      if (gone) { ctx.fillStyle = '#b4463a'; ctx.fillRect(c.x - 2, c.y - 34, 4, 4); }
      else if (r.dazed) { ctx.strokeStyle = `rgba(224,168,58,${0.4 + 0.6 * Math.abs(Math.sin(G.t * 11))})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y - 18, 8.5, Math.PI, 0); ctx.stroke(); }
      else { ctx.strokeStyle = `rgba(90,200,235,${0.45 + pulse * 0.55})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y - 18, 8.5, Math.PI, 0); ctx.stroke(); }
    }
    if (r) { ctx.fillStyle = gone ? '#7d4b45' : '#5d8590'; ctx.font = `8px ${MONO}`; ctx.fillText(r.kin ? FATHER_COT : r.name.toUpperCase(), c.x, c.y + 42); }
  }

  for (const l of hall.lockers) {
    ctx.fillStyle = '#27383d'; ctx.fillRect(l.x - 22, l.y - 14, 44, 28);
    ctx.strokeStyle = '#3d555c'; ctx.lineWidth = 1.5; ctx.strokeRect(l.x - 22, l.y - 14, 44, 28);
    ctx.beginPath(); ctx.moveTo(l.x, l.y - 14); ctx.lineTo(l.x, l.y + 14); ctx.stroke();
    if (l.tins) { ctx.fillStyle = '#e0a83a'; ctx.beginPath(); ctx.arc(l.x + 12, l.y, 3, 0, TAU); ctx.fill(); }
  }
  ctx.fillStyle = '#3d555c'; ctx.fillRect(hall.tap.x - 10, hall.tap.y - 16, 20, 32);
  ctx.fillStyle = '#7fb7c4'; ctx.fillRect(hall.tap.x - 3, hall.tap.y + 6, 6, 8);

  // The camp: one lamp, one crate, and everyone who is awake.
  const cp = hall.camp;
  ctx.fillStyle = '#5a4630'; ctx.fillRect(cp.x + 22, cp.y - 12, 28, 22);
  ctx.fillStyle = '#e0a83a'; ctx.font = `700 9px ${MONO}`; ctx.fillText(String(hall.crate), cp.x + 36, cp.y);
  ctx.fillStyle = hall.lampOff > 0 ? '#3a3a34' : '#ffd98a'; ctx.beginPath(); ctx.arc(cp.x, cp.y, 5, 0, TAU); ctx.fill();
  const sit = (ang, coat, head, ring = 34) => {
    const x = cp.x + Math.cos(ang) * ring, y = cp.y + Math.sin(ang) * ring;
    ctx.fillStyle = coat; ctx.beginPath(); ctx.ellipse(x, y, 8, 10, ang, 0, TAU); ctx.fill();
    ctx.fillStyle = head; ctx.beginPath(); ctx.arc(x - Math.cos(ang) * 2, y - Math.sin(ang) * 2, 5, 0, TAU); ctx.fill();
  };
  sit(-2.4, '#9c8a4a', '#e9e4dc');                           // Charon
  const cs = hall.console;                                   // the operator's console
  ctx.fillStyle = '#27383d'; ctx.fillRect(cs.x - 20, cs.y - 12, 40, 24);
  ctx.fillStyle = `rgba(42,167,201,${0.6 + pulse * 0.4})`; ctx.fillRect(cs.x - 15, cs.y - 8, 30, 12);
  if (G.op.unlocked && G.op.down <= 0 && G.control !== 'tick') {      // Argus at his desk
    ctx.fillStyle = '#3fa39a'; ctx.beginPath(); ctx.ellipse(cs.x + 2, cs.y + 24, 9, 7.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2b2b30'; ctx.beginPath(); ctx.arc(cs.x + 2, cs.y + 22, 5, 0, TAU); ctx.fill();
  }
  const ad = adrianStand();
  // Everyone out here, wherever the camp's day has them (src/camp.js campSpots): at the lamp, at work, asleep.
  if (G.camp) for (const p of camp.campSpots()) {
    if (p.pose === 'away' || p.pose === 'cot' || (ad && p.r === ad.r)) continue;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.facing);
    ctx.fillStyle = p.r.color; ctx.beginPath(); ctx.ellipse(0, 0, p.pose === 'lie' ? 12 : 8, p.pose === 'lie' ? 6 : 10, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = p.r.hair; ctx.beginPath(); ctx.arc(p.pose === 'lie' ? 9 : 2, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  else G.freed.filter(r => !ad || r !== ad.r).forEach((r, i) => i < 9 ? sit(-1.5 + i * 0.62, r.color, r.hair) : sit(-1.3 + (i - 9) * 0.5, r.color, r.hair, 56));     // a second ring once the first is full
  if (ad) {                                                  // Adrian on his feet by Lethe's cabinet, turned to Iris
    const f = Math.atan2(m.y - ad.y, m.x - ad.x);
    ctx.save(); ctx.translate(ad.x, ad.y); ctx.rotate(f);
    ctx.fillStyle = ad.r.color; ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 10, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = ad.r.hair; ctx.beginPath(); ctx.arc(1.2, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  if (!flash) {                                              // Iris, in a thin grey gown, no coat
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.facing);
    const sw2 = m.moving ? Math.sin(m.animT) * 3 : 0;
    ctx.fillStyle = '#b08a68';
    ctx.beginPath(); ctx.arc(4 + sw2, -8.5, 3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(4 - sw2, 8.5, 3, 0, TAU); ctx.fill();
    const tk = G.control === 'tick';
    ctx.fillStyle = tk ? '#3fa39a' : '#9aa3a1'; ctx.beginPath(); ctx.ellipse(0, 0, 6.5, 10, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = tk ? '#2b2b30' : '#2c2320'; ctx.beginPath(); ctx.arc(1.2, 0, 5, 0, TAU); ctx.fill();
    if (tk && G.op.carrying) { ctx.fillStyle = '#e0a83a'; ctx.fillRect(7, -3, 6, 6); }
    ctx.restore();
  }
  for (const w of hall.wardens) {
    ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(w.facing);
    ctx.fillStyle = '#cfd8da'; ctx.beginPath(); ctx.roundRect(-11, -9, 22, 18, 5); ctx.fill();
    ctx.fillStyle = w.alert > 0 ? '#e0503e' : '#2aa7c9'; ctx.beginPath(); ctx.arc(7, 0, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Darkness, with holes cut in it for each light.
  if (!dark || dark.width !== cv.width || dark.height !== cv.height) { dark = document.createElement('canvas'); dark.width = cv.width; dark.height = cv.height; }
  const d = dark.getContext('2d');
  d.setTransform(1, 0, 0, 1, 0, 0); d.globalCompositeOperation = 'source-over';
  d.clearRect(0, 0, dark.width, dark.height);
  d.fillStyle = 'rgba(3,8,11,0.9)'; d.fillRect(0, 0, dark.width, dark.height);
  d.globalCompositeOperation = 'destination-out';
  world(d);
  const light = (x, y, r, a) => {
    const g = d.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g; d.beginPath(); d.arc(x, y, r, 0, TAU); d.fill();
  };
  const dz = flash ? 0 : Math.max(0, Math.min(1, hall.daze / 9));
  light(m.x, m.y, flash ? 280 : 215 - dz * 150, 1);
  if (!(hall.lampOff > 0)) light(cp.x, cp.y, 170, 0.9);
  light(cab.x, cab.y, 110, 0.5 + pulse * 0.25);
  light(hall.console.x, hall.console.y, 70, 0.6);
  for (const c of hall.cots) if (c.res && !c.res.awake && c.res.alive && !c.res.dying) light(c.x, c.y - 18, 30, 0.32 + pulse * 0.22);
  for (const l of hall.lockers) if (l.tins) light(l.x + 12, l.y, 22, 0.5);
  for (const w of hall.wardens) {
    d.fillStyle = 'rgba(0,0,0,0.8)';
    d.beginPath(); d.moveTo(w.x, w.y); d.arc(w.x, w.y, range(), w.facing - CONE, w.facing + CONE); d.closePath(); d.fill();
    light(w.x, w.y, 40, 0.7);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(dark, 0, 0);

  world(ctx);
  for (const w of hall.wardens) {                            // the beam itself, cold white, red once it has you
    ctx.fillStyle = w.alert > 0 ? `rgba(230,90,70,${0.14 + w.alert * 0.2})` : 'rgba(215,238,244,0.10)';
    ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.arc(w.x, w.y, range(), w.facing - CONE, w.facing + CONE); ctx.closePath(); ctx.fill();
  }
  const line = hall.talk.lines[hall.talk.i];                 // camp talk, drawn over the dark so it can be read
  if (line && !flash) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); talkBox(ctx, line, (cp.x - cx) * Z, (cp.y - 68 - cy) * Z, sw, sh, 11); world(ctx); }
  if (dz > 0.05) {                                          // waking: everything is white and swimming
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(226,240,244,${dz * dz * 0.85})`; ctx.fillRect(0, 0, cv.width, cv.height); world(ctx);
  }
  if (!flash && hall.seen > 0) {
    ctx.strokeStyle = '#e0503e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(m.x, m.y, 22, -Math.PI / 2, -Math.PI / 2 + hall.seen * TAU); ctx.stroke();
    ctx.fillStyle = '#e0503e'; ctx.font = `800 12px ${MONO}`; ctx.fillText('SEEN', m.x, m.y - 34);
  }
}

export const _test = { chatter };
export { findHint as hallHint };              // for the tests

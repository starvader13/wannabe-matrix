// Control runs the City (round 3, half 1). District 1 is three parts of town a person would name: West Side, Clock
// Square and East Side. Each has a level the player can see: Calm, Watched or Curfew.
//
//   trouble    only a finished, first-hand report of Iris doing something impossible (a climb, a wall run, a leap, a
//              vault), fighting, or firing a shot counts. Gossip, a sighting, a camera, a stand-in, a runner, the
//              sight of bullet time: none of it. Reports about one moment (within eight seconds, in one part of
//              town) are one disturbance, however many hands go up.
//   the level  one disturbance makes a part of town Watched for a minute; a second, or a shot, earns a curfew. A
//              curfew starts only when Iris is free (no fight, no scene, not Max, not the Hall, not the Warden),
//              then runs on the street's clock: a short warning, a quiet street, and places opening again in small
//              groups. Inside: calm, watched, warn, quiet, reopen. On screen: Calm, Watched, Curfew, Curfew, Watched.
//   the people workers finish the task in hand; a café serves who is already queuing, then shuts; everyone else goes
//              home, sisters and couples together, and waits outside their door until it opens again. The six,
//              Adrian, Cass, anyone with a mark of doubt, anyone woken or following Iris and anyone being defended
//              are never sent home: nothing the story needs can be walked off the street.
//   informers  the first person whose report opens or raises a disturbance is paid three coins (new money, from
//              Control), once per disturbance and once per person per turn of the street's day. Their name goes on
//              the notice, their prompt says so, and if Iris asks they tell her why.
//   the voice  Control speaks over the loudspeakers (the subtitle line, labelled as such): one line waits at a time,
//              only for the part of town Iris is in, only when she is free, never over anyone else.
//
//
// Half 2, people push back:
//   mood       each part of town has one, from -2 to +2, shown as one word after its level (grateful, obliging,
//              uneasy, wary, stubborn). Iris hurting people in the street (a blow that was not self-defence, a shot,
//              a death) pushes it down; standing up for someone, walking someone out, and Max changing a notice push it
//              up. It drifts one step back towards uneasy at each turn of the street's day. A grateful street tells
//              Control more and sooner and hurries home; a wary or stubborn one looks away when it could tell, walks
//              home slowly, and some of it stays out through the curfew. People say so, in a line, when Iris is near.
//   a name     when an informer is paid, Control also names one neighbour, someone Iris has talked to (or failing
//              that, someone standing right by her when it happened), and excuses them from work "for their own good".
//              Iris has a minute of her own free time to stand up for them: put her own name down at theirs (the
//              part of town then goes straight to a curfew on its next trouble, for the rest of the day), or talk the
//              informer into taking it back (they return the three coins). Otherwise they lose their day's work and
//              the street learns to keep its head down. Max changing the notice clears the name too.
//   Max        from his street feed he can change a notice (CHANGE NOTICE, a fourth hack: hack time, trace, an upload).
//              A curfew lifts and places start to reopen; a Watched street stops asking; the correction stays up.
//   the Hall   who Iris stood up for and who told are kept; when they walk out, they carry it into the camp (a little
//              more or less trust, a lean) and say so at the lamp, once.
//
// Words: src/script/civic.js. Names: src/names.js. Everything runs on world seconds, from updateTally (src/agents.js).
// Policy in Max's scripts: civicQuery (?curfew).
import { G, feed, emit, listen } from './state.js';
import { T, places, buildings, roomAt, tileAt, ROAD } from './world.js';
import { MIND } from './mind/senses.js';
import { DAY, CLOCK } from './mind/schedule.js';
import { slipping } from './mind/tally.js';
import { sfx } from './audio.js';
import { Nm } from './names.js';
import * as W from './script/civic.js';
import { THINK } from './script/rescues.js';

export const AREAS = ['west', 'square', 'east'];
// The edges run down the middle of the two roads either side of the clock tower's column of blocks (block pitch 15
// tiles, roads 3 wide): columns 0-1 are the West Side, column 2 Clock Square, columns 3-4 the East Side.
export const EDGE = [(2 * 15 + 1.5) * T, (3 * 15 + 1.5) * T];
export const areaAt = x => (x < EDGE[0] ? 0 : x < EDGE[1] ? 1 : 2);
export const areaName = i => Nm[AREAS[i]];

// Five steps inside, three words outside.
export const CALM = 0, WATCHED = 1, WARN = 2, QUIET = 3, REOPEN = 4;
export const PHASES = ['calm', 'watched', 'warn', 'quiet', 'reopen'];
export const LONG = [0, 60, 12, 45, 25];                 // world seconds in each step (calm lasts until something happens)
export const SHOWN = [0, 1, 2, 2, 1];                    // which of the three words each step shows
export const levelOf = i => SHOWN[G.civic ? G.civic.areas[i].phase : 0];
export const levelWord = i => W.LEVEL_WORD[levelOf(i)];
// What counts as trouble, and how much: one step, or two for a shot.
export const LOUD = { wallrun: 1, climb: 1, vault: 1, leap: 1, fight: 1, shot: 2 };
const SAME = 8, FRESH = 6, GAP = 18, CHATTER = 90, STALE = 40, OWED = 120;
// Half 2. RISK: free seconds Iris has to stand up for a named neighbour. KNOWN: how much she has to have talked to
// someone for Control to think them her friend. By mood (-2 to +2): how much more or less likely a witness is to tell,
// how much sooner they go home in a curfew, how fast they walk there, and how many stay out.
export const RISK = 60, KNOWN = 8;
export const LEAN = [8, 4, 0, -16, -32], HURRY = [0.3, 0.6, 1, 1, 1], PACE = [1.25, 1.1, 1, 0.75, 0.6], LINGER = [0, 0, 0, 0.25, 0.6];

// Set by story.js, so this module needs nothing from the story's side: scenes playing, Max's voice, a checkpoint,
// and a line from someone in the street (src/street.js say: only when nothing else is being said).
export const CV = { scenes: () => 0, max: () => {}, save: () => {}, say: () => false };

// A small stable number per string, 0 to 1. FNV-1a, then mixed (a short id like 'r12' alone barely moves FNV's top
// bits, which bunched everyone's place in the walk home together).
const hashOf = s => {
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const turnNow = () => Math.floor((MIND.now + CLOCK.off) / DAY);
// named: Iris put her own name down here today; fixed: Max changed this notice this time; risked: a neighbour has
// been named this time; leave: that neighbour, { id, name, how, left, by } (how: open, signed, back, fixed, lost).
const area = () => ({ phase: CALM, left: 0, start: 0, pending: false, lastT: -99, esc: false, paid: false, receipt: null, again: false, repeat: false, mood: 0, told: false, kept: -1, owedT: 0,
  named: false, fixed: false, risked: false, leave: null, harmT: -99 });

/* ---------- setting up ---------- */

// Once per city, after the street (src/street.js setupStreet) has its workplaces. A notice beside every café, office
// and workshop door, on the side away from the counter and Adrian's table; a part of town with no workplace gets one
// on its first front door. Nothing here is solid and nothing is in anybody's way.
export function initCivic() {
  // stood: who Iris stood up for; told: who was paid for telling; carried: who has taken either into the Hall; lost:
  // who lost today's work (all by resident id).
  const C = G.civic = { areas: [area(), area(), area()], paid: new Set(), turn: turnNow(), rev: 1, line: null, after: null, saidT: -99, chatT: -99, here: 0, notices: [], kept: false,
    stood: new Set(), told: new Set(), carried: new Set(), lost: new Set(), reply: null, floatT: -99 };
  for (const kind of ['cafe', 'office', 'workshop']) places[kind].forEach((b, i) => C.notices.push(noticeAt(b, kind === 'cafe' && i === 0 ? -1 : 1)));
  C.notices.forEach((n, k) => { n.id = 'notice' + k; });
  if (!wired) { wired = true; listen('out', walkedOut); }
  for (let k = 0; k < 3; k++) if (!C.notices.some(n => n.area === k)) {
    const b = buildings.filter(b => b.door && areaAt(b.door.x) === k).sort((x, y) => x.door.x - y.door.x)[0];
    if (b) C.notices.push(noticeAt(b, 1));
  }
  // The order places reopen in, per part of town: a stable shuffle, so the first worker back is not always the same.
  for (let k = 0; k < 3; k++) {
    const sites = buildings.filter(b => b.site && areaAt(b.door.x) === k).sort((x, y) => hashOf('o' + x.tx + ',' + x.ty) - hashOf('o' + y.tx + ',' + y.ty));
    sites.forEach((b, i) => { b.reopen = (i + 1) / (sites.length + 1); });
  }
  if (G.player) C.here = areaAt(G.player.x);
  return C;
}
function noticeAt(b, side) {
  const d = b.door;
  // On the wall, at eye height, a little over a tile from the door; where Iris stands to read it, on the pavement.
  return { kind: 'notice', name: 'the notice', b, area: areaAt(d.x), x: d.x + side * 1.3 * T, y: d.y - 0.5 * T, rx: d.x + side * 1.3 * T, ry: d.y + 0.35 * T };
}
let wired = false;

/* ---------- is Iris free for the city to do this? ---------- */

// Free: in the City, herself, and nothing the story or a fight wants her for. A loudspeaker line, the start of a
// curfew and Max's one remark all wait for this.
export function free() {
  const p = G.player;
  if (!p || G.stage !== 4 || G.realm !== 'sim' || G.control !== 'wren' || p.away || p.ko > 0 || p.auto) return false;
  if (G.dialog || G.fade || G.help || G.code || G.watch || G.registrar || G.stand || G.beat || G.gapStop > 0 || G.filing || G.slow) return false;
  if (G.banner && G.t - G.banner.t0 < 6) return false;
  if ((G.voice && G.voice.until > G.t) || (G.tickLine && G.tickLine.until > G.t)) return false;
  if ((G.heat.get('player') || 0) >= 30 || CV.scenes() > 0) return false;
  if (p.atk && p.atk.phase !== 'idle') return false;
  for (const u of G.ushers) if (u.alive && !u.leaving && (u.target === p || Math.hypot(u.x - p.x, u.y - p.y) < 420)) return false;
  for (const r of G.residents) if (r.act && r.act.type === 'fight' && r.act.other === p) return false;
  return true;
}

/* ---------- trouble ---------- */

// A report has just been accepted (src/mind/brain.js finishReport). Returns whether it moved a part of town.
export function civicReport(a, ep) {
  const C = G.civic;
  if (!C || G.stage !== 4 || !ep || ep.who !== 'player' || !LOUD[ep.what]) return false;
  // First-hand and fresh: they saw it themselves, a moment ago. Retold news and old memories earn nothing.
  if (ep.src !== 'saw' || !(MIND.now - ep.t <= FRESH)) return false;
  if (!a || a.kind !== 'resident' || a.bot || a.kin || a.authored || a.awake || a.dazed || a.out || slipping(a)) return false;
  // The story's own set pieces are not the city's business: a defence, a count, a seam, the Warden.
  if (G.stand || G.beat || G.registrar) return false;
  const i = areaAt(ep.x), A = C.areas[i], w = LOUD[ep.what];
  let moved = false;
  if (Math.abs(ep.t - A.lastT) >= SAME) { A.lastT = ep.t; A.esc = false; moved = step(A, i, w); }
  else if (w >= 2 && !A.esc) { A.esc = true; moved = step(A, i, 1); }     // a shot can raise one disturbance once
  if (ep.what === 'shot') harm(i, 1);                                      // a shot in the street frightens it
  if (moved) { pay(a, A, i); if (A.paid && A.receipt && A.receipt.id === a.id) nameOne(a, A, i, ep); }
  return moved;
}
function step(A, i, w) {
  const C = G.civic;
  if (A.phase === CALM) {
    setPhase(i, WATCHED);
    A.paid = false; A.receipt = null; A.fixed = false; A.risked = false;
    if (w >= 2 || A.named) owe(A);                  // Iris put her name down here today: straight to a curfew
    else say(W.PA.watched(areaName(i)), i, 2);
    return true;
  }
  if (A.phase === WATCHED && !A.pending) { owe(A); C.rev++; return true; }
  // Trouble while places are opening again (shown as Watched): noted, and when the reopening ends the part of town
  // stays Watched instead of going back to Calm. A new disturbance, so a new informer can be paid.
  if (A.phase === REOPEN && !A.pending) { A.pending = true; A.paid = false; C.rev++; return true; }
  return false;                                  // already owed a curfew, or one is running: it cannot be stretched
}
const owe = A => { A.pending = true; A.owedT = MIND.now; };
// Into a step, from anything (Max correcting a notice can come in here later).
export function setPhase(i, ph) {
  const C = G.civic, A = C.areas[i];
  A.phase = ph; A.left = LONG[ph]; A.start = MIND.now; C.rev++;
  // Back to Calm: what came of a named neighbour comes down, unless they are still waiting on Iris or lost the day.
  if (ph === CALM) { A.pending = false; A.receipt = null; A.paid = false; A.told = false; if (A.leave && A.leave.how !== 'open' && A.leave.how !== 'lost') A.leave = null; }
}
// The informer: three coins, once per disturbance, once per person per turn of the day. The payment and the receipt
// are one thing: marked paid before anything is shown.
function pay(a, A, i) {
  const C = G.civic;
  if (A.paid || C.paid.has(a.id) || !/^r\d{1,2}$/.test(a.id)) return;
  A.paid = true; C.paid.add(a.id); C.told.add(a.id);
  a.money += 3;
  A.receipt = { id: a.id, name: a.name, read: false, what: 'told' };
  C.rev++;
  say(W.PA.paid(), i, 1);
  const p = G.player;
  if (p && G.realm === 'sim' && Math.hypot(p.x - a.x, p.y - a.y) < 360) {
    feed(W.PAID_FEED(a.name), 'warn');
    G.floaters.push({ x: a.x, y: a.y, up: 40, owner: a, text: W.PAID_FLOAT, t: 0, life: 2.4 });
    sfx('coin');
  }
  CV.save();
}

/* ---------- once a frame ---------- */

export function updateCivic(dt) {
  const C = G.civic;
  if (!C || dt <= 0) return;
  // Under the Warden (stage 5) the City holds still: no new line, no new notice, nobody sent home, the last sheet
  // left on the wall. After it falls (stage 6), nothing is restricted and the paper is left blank.
  if (G.stage >= 6) { clearAll(); return; }
  if (G.stage === 5) { if (G.tallyLine && G.tallyLine.pa) G.tallyLine.until = Math.min(G.tallyLine.until, G.t); C.line = C.after = null; return; }
  if (G.stage < 4) return;
  checkReceipts();
  const turn = turnNow();
  // A new turn of the street's day: anyone can be paid again, Iris's name comes off, lost work is a new day's work,
  // and every street's mood drifts one step back towards uneasy.
  if (turn !== C.turn) { C.turn = turn; C.paid.clear(); C.lost.clear(); for (const A of C.areas) { A.named = false; if (A.mood) A.mood -= Math.sign(A.mood); if (A.leave && A.leave.how === 'lost') A.leave = null; } C.rev++; }
  const ok = free();
  checkLeave(dt, ok);
  if (C.reply) replyNow();
  C.areas.forEach((A, i) => {
    if (A.phase === CALM) return;
    if (A.phase === WATCHED && A.pending) {                // owed: waits for her, on hold, but not for ever
      if (ok) startCurfew(i);
      else if (MIND.now - A.owedT > OWED) { setPhase(i, CALM); CV.save(); }
      return;
    }
    A.left -= dt;
    if (A.left > 0) return;
    if (A.phase === WATCHED) setPhase(i, CALM);
    else if (A.phase === WARN) { setPhase(i, QUIET); say(W.PA.quiet(), i, 1); }
    else if (A.phase === QUIET) { setPhase(i, REOPEN); say(W.PA.reopen(areaName(i)), i, 2); CV.save(); }
    else if (A.pending) { A.pending = false; setPhase(i, WATCHED); say(W.PA.watched(areaName(i)), i, 2); CV.save(); }
    else { setPhase(i, CALM); CV.save(); }
  });
  // Where Iris is, for the corner of the screen: a few steps past an edge before it changes.
  const p = G.player;
  if (p && G.realm === 'sim' && !p.away) {
    const a = areaAt(p.x - 24), b = areaAt(p.x + 24);
    if (a === b && a !== C.here) { C.here = a; if (C.line && C.line.area !== a) C.line = null; if (C.after && C.after.area !== a) C.after = null; arrived(a); }
  }
  // The loudspeaker: a line that waits gives way to anything else, and never holds anyone else's back.
  const tl = G.tallyLine;
  if (tl && tl.pa && tl.until > G.t && !ok) tl.until = G.t;
  if (!C.line && C.after) { C.line = C.after; C.after = null; C.line.at = MIND.now; }
  const L = C.line;
  if (L && MIND.now - L.at > STALE) C.line = null;
  else if (L && L.area === C.here && ok && !(tl && tl.until > G.t) && MIND.now - C.saidT >= GAP && (L.prio >= 2 || MIND.now - C.chatT >= CHATTER)) {
    C.line = null; C.saidT = MIND.now; if (L.prio < 2) C.chatT = MIND.now;
    G.tallyLine = { text: L.text, until: G.t + 5 + L.text.length / 20, who: W.SPEAKER, pa: true };
    sfx('chime');
  }
}
function startCurfew(i) {
  const A = G.civic.areas[i];
  A.pending = false;
  setPhase(i, WARN);
  A.repeat = A.again; A.again = true;            // the second curfew here is 'by popular request'
  say(A.repeat ? W.PA.again(areaName(i)) : W.PA.warn(areaName(i)), i, 2);
  if (i === G.civic.here) G.civic.reply = { area: i, at: MIND.now + 7 };     // and someone nearby answers it
  CV.save();
}
// One line waiting at a time: a change of policy (2) replaces chatter (1), never the other way round; chatter that
// arrives behind policy waits one place back.
function say(text, i, prio) {
  const C = G.civic;
  if (i !== C.here) return;                      // the loudspeakers Iris can hear are the ones where she is
  const L = { text, area: i, prio, at: MIND.now };
  // Behind a change of policy, chatter waits one place back (the thanks after the request for information).
  if (C.line && C.line.prio > prio && MIND.now - C.line.at < STALE) { C.after = L; return; }
  C.line = L;
}
// Iris walks into a street that has been sent home: Max says so, once a curfew.
function arrived(i) {
  const A = G.civic.areas[i];
  if (A.phase === QUIET && !A.told && free()) { A.told = true; CV.max(W.MAX_QUIET); }
}
function clearAll() {
  const C = G.civic;
  if (C.areas.every(A => A.phase === CALM && !A.pending && !A.leave && !A.fixed)) return;
  C.areas.forEach((A, i) => { A.leave = null; A.fixed = false; setPhase(i, CALM); });
  C.line = C.after = null;
  if (G.tallyLine && G.tallyLine.pa) G.tallyLine.until = G.t;
}

/* ---------- what it asks of people ---------- */

const elapsed = A => MIND.now - A.start;
// Is this person being sent home now? Staggered by a stable number of their own across the warning, and let go
// again over the reopening. Never anyone the story needs, anyone slipping Control's hold, or anyone mid-rescue.
export function sendHome(a) {
  const C = G.civic;
  if (!C || G.stage !== 4 || !a || a.kind !== 'resident' || !a.home) return false;
  if (a.kin || a.authored || a.friend || a.awake || a.dazed || a.out || a.away || a.steady || a.follow || a.chose) return false;
  if ((a.doubt | 0) >= 1 || slipping(a) || (G.stand && G.stand.who === a)) return false;
  const A = C.areas[areaAt(a.x)], h = a.bot ? 0 : hashOf(a.id);
  // A wary or stubborn street: some of it stays out (the same people each time).
  if (lingering(a)) return false;
  if (A.phase === WARN) return elapsed(A) >= h * 0.85 * LONG[WARN] * HURRY[A.mood + 2];
  if (A.phase === QUIET) return true;
  if (A.phase === REOPEN) return elapsed(A) < h * 0.9 * LONG[REOPEN];
  return false;
}
// A token for this curfew in this part of town, so sisters meet once per curfew (src/street.js meetPlan).
// Someone in a wary or stubborn street who stays out through the curfew (the same people each time): they keep each
// other company on the street, on a bench, at a corner (src/agents.js decide), rather than wandering off.
export function lingering(a) {
  const C = G.civic;
  if (!C || G.stage !== 4 || !a || a.bot || a.kind !== 'resident') return false;
  const A = C.areas[areaAt(a.x)];
  return (A.phase === WARN || A.phase === QUIET) && A.mood > 0 && hashOf('l' + a.id) < LINGER[A.mood + 2];
}
// How fast someone sent home walks there: briskly in a grateful street, slowly in a stubborn one.
export const homePace = a => (G.civic && G.stage === 4 && a.act && a.act.seat && a.act.type === 'home' && !a.bot ? PACE[G.civic.areas[areaAt(a.x)].mood + 2] : 1);
export const curfewToken = a => { const i = areaAt(a.x), A = G.civic.areas[i]; return `c${i}:${Math.round(A.start)}`; };
// Is this workplace shut (no new shift, no new customer)? Shut through the warning and the quiet; reopened in small
// groups over the reopening.
export function closedAt(b) {
  const C = G.civic;
  if (!C || G.stage !== 4 || !b || !b.door) return false;
  const A = C.areas[areaAt(b.door.x)];
  if (A.phase === WARN || A.phase === QUIET) return true;
  return A.phase === REOPEN && elapsed(A) < (b.reopen ?? 0.5) * LONG[REOPEN];
}
// Where somebody waits out a curfew: outside their own door, in a small group rather than a line, pairs facing each
// other. Made once per person, on open ground off the road; the door itself if there is no room.
const SPOT = [[-1.1, 0.8, 0], [-0.45, 0.8, Math.PI], [0.55, 0.85, 0], [1.2, 0.85, Math.PI], [-0.8, 1.5, 0], [-0.15, 1.5, Math.PI], [0.85, 1.55, 0], [1.5, 1.55, Math.PI]];
export function homeSpot(a) {
  if (a.homeAt && a.homeAt.of === a.home) return a.homeAt;
  const d = a.home.door, mates = G.residents.filter(r => r.home === a.home && r.kind === 'resident').map(r => r.id).sort();
  const k = Math.max(0, mates.indexOf(a.id));
  let at = { x: d.x, y: d.y + 8, f: Math.PI / 2, of: a.home };
  for (let j = 0; j < SPOT.length; j++) {
    const [ox, oy, f] = SPOT[(k + j) % SPOT.length], x = d.x + ox * T, y = d.y + oy * T;
    if (roomAt(x, y, 8) && tileAt(Math.floor(x / T), Math.floor(y / T)) !== ROAD) { at = { x, y, f, facing: f, of: a.home }; break; }
  }
  at.facing = at.f;
  return (a.homeAt = at);
}

/* ---------- Iris and the closed café ---------- */

// She bought lunch at a café Control has shut, with nobody behind the counter: it served her itself. Once a curfew.
export function irisAte(b) {
  const C = G.civic;
  if (!C || !closedAt(b) || !b.site || b.site.spots.some(sp => sp.who && sp.who.act && sp.who.act.site === b.site)) return;
  const A = C.areas[areaAt(b.door.x)];
  if (A.kept === A.start) return;
  // Never over a line of the story's own (Control talking to her, not over the loudspeakers): it waits for another day.
  if (G.tallyLine && !G.tallyLine.pa && G.tallyLine.until > G.t) return;
  A.kept = A.start;
  G.tallyLine = { text: W.KEPT_OPEN, until: G.t + 7 };
  feed(W.KEPT_OPEN_THINK, 'think');
}

/* ---------- the receipt ---------- */

// The person a receipt names, if they can still stand behind it: alive, on the street, still Control's, not woken.
// Silenced, taken over by a Watcher, woken or gone out, and the slip comes down (checkReceipts) for good.
const named = r => { const who = r && G.byId && G.byId.get(r.id); return who && who.alive && !who.away && !who.out && !who.awake ? who : null; };
function checkReceipts() {
  const C = G.civic;
  for (const A of C.areas) if (A.receipt && !named(A.receipt)) { A.receipt = null; C.rev++; }
}
// The receipt that names this person, while the disturbance it paid for lasts.
export function receiptFor(a) {
  const C = G.civic;
  if (!C || !a || G.stage !== 4) return null;
  for (const A of C.areas) if (A.receipt && A.receipt.id === a.id && A.phase !== CALM && named(A.receipt) === a) return A.receipt;
  return null;
}
// What their prompt says, after what they are doing.
export function civicTag(a) {
  const r = receiptFor(a), L = leaveOf(a);
  return (r ? ' · ' + W.PAID_TAG(a.act && a.act.type === 'eat' && a.act.phase === 'do') : '')
    + (L && L.how === 'open' ? ' · ' + W.AT_RISK_TAG : G.civic && G.stage === 4 && G.civic.lost.has(a.id) ? ' · ' + W.LOST_TAG : lingering(a) ? ' · ' + W.LINGER_TAG : '');
}
// Iris asks: their reason, then her own thought. Read once; the receipt stays on the notice.
export function receiptWhy(a, trait) {
  const r = receiptFor(a);
  if (!r || r.read) return null;
  r.read = true;
  return [[a.name, W.WHY[trait] || W.WHY.kind], [THINK, W.WHY_THINK]];
}

/* ---------- the notices ---------- */

const levelUp = lv => W.LEVEL_WORD[lv].toUpperCase();
// What the notice in part of town i says now.
export function noticeOf(i) {
  const C = G.civic, A = C ? C.areas[i] : null, name = areaName(i);
  if (G.stage >= 6) return { ...W.NOTICE.blank(), receipt: null, level: 0 };
  const ph = A ? A.phase : CALM;
  const n = ph === WARN && A.repeat ? W.NOTICE.again(name) : W.NOTICE[PHASES[ph]](name);
  const r = A && A.receipt && ph !== CALM && named(A.receipt) ? (A.receipt.what === 'back' ? W.RECEIPT_BACK : W.RECEIPT)(A.receipt.name) : null;
  // Half 2: a neighbour named (or what came of it), or Max's correction, in place of the usual words.
  const L = A && A.leave, foot = n.foot;
  let m = n;
  if (L && (L.how === 'open' || L.how === 'lost' || ph !== CALM) && L.how !== 'back' && L.how !== 'fixed') m = { ...(L.how === 'signed' ? W.LEAVE.signed(L.name) : L.how === 'lost' ? W.LEAVE.lost(L.name) : W.LEAVE.notice(L.name)), foot };
  else if (A && A.fixed && (ph === CALM || ph === REOPEN)) m = W.CORRECTION(name, levelUp(SHOWN[ph]));
  return { ...m, receipt: r, level: SHOWN[ph] };
}
// The notice Iris is standing in front of, if any (for the card on screen).
export function noticeNear(p) {
  const C = G.civic;
  if (!C || !p) return null;
  let best = null, bd = 50;
  for (const n of C.notices) { const d = Math.hypot(n.rx - p.x, n.ry - p.y); if (d < bd) { bd = d; best = n; } }
  return best;
}

/* ---------- half 2: the mood of a part of town ---------- */

export const moodOf = i => (G.civic ? G.civic.areas[i].mood : 0);
export const moodWord = i => W.MOOD_WORD[moodOf(i) + 2];
// Push a part of town one way (+1: looking after each other) or the other (-1: glad of Control's help). Saved.
export function nudge(i, d) {
  const C = G.civic;
  if (!C || G.stage !== 4 || !d) return false;
  const A = C.areas[i], m = Math.max(-2, Math.min(2, A.mood + d));
  if (m === A.mood) return false;
  A.mood = m; C.rev++; CV.save();
  return true;
}
// Iris frightened the street: one change per incident (twenty seconds), the worst of it counting.
function harm(i, k) {
  const A = G.civic.areas[i];
  if (MIND.now - A.harmT < 20 && k < 2) return;
  A.harmT = MIND.now; nudge(i, -k);
}
// A blow Iris landed on someone in the street (src/agents.js): not one in self-defence (-1); one that disconnected
// them (-2). Fights with the Watchers count for nothing, and neither does the story's own business.
export function civicHarm(t, f, k) {
  if (!G.civic || G.stage !== 4 || f !== G.player || !t || t.kind !== 'resident' || t.bot || G.stand || G.beat || G.registrar) return;
  harm(areaAt(t.x), k);
}
// Someone walked out with Iris: their own street hears of it, and takes heart (src/agents.js extract; a Continue
// rebuilds them quietly, with no event).
function walkedOut(a) {
  if (!G.civic || G.stage !== 4 || !a || !a.home || a.kin) return;
  nudge(areaAt(a.home.door.x), 1);
  for (const A of G.civic.areas) if (A.leave && A.leave.how === 'open' && A.leave.id === a.id) { A.leave = null; G.civic.rev++; }
}
// How much more (or less) likely an ordinary witness is to tell Control, by the mood of where they stand. Stand-ins,
// the story's people and the hunted sighting (src/mind/brain.js) are not asked.
export function reportLean(a) {
  const C = G.civic;
  if (!C || G.stage !== 4 || !a || a.kind !== 'resident' || a.bot || a.kin || a.authored) return 0;
  return LEAN[C.areas[areaAt(a.x)].mood + 2];
}
// How long the hand stays at the ear: quick in a grateful street.
export const reportTime = a => (G.civic && G.stage === 4 && a && !a.bot ? [0.6, 0.9, 1.2, 1.2, 1.2][G.civic.areas[areaAt(a.x)].mood + 2] : 1.2);
// A witness who would have told, and in this street chose not to (src/mind/brain.js react). Near Iris it shows: a
// small word over them, and now and then a line.
export function refused(a) {
  const C = G.civic, p = G.player;
  if (!C || !p || Math.hypot(p.x - a.x, p.y - a.y) > 300) return;
  if (G.t - C.floatT > 3) { C.floatT = G.t; G.floaters.push({ x: a.x, y: a.y, up: 34, owner: a, text: W.REFUSE_FLOAT, t: 0, life: 1.4 }); }
  CV.say(a, W.REFUSE[Math.floor(hashOf(a.id + MIND.now.toFixed(0)) * W.REFUSE.length)]);
}
// One who told quickly and gladly (a grateful street), heard by Iris now and then.
export function eager(a) {
  const C = G.civic;
  if (C && C.areas[areaAt(a.x)].mood <= -2) CV.say(a, W.EAGER[Math.floor(hashOf(a.id) * W.EAGER.length)]);
}
// Someone near Iris answers the curfew announcement, a few seconds after it, in the mood of the street.
function replyNow() {
  const C = G.civic, R = C.reply, p = G.player;
  if (MIND.now < R.at) return;
  if (MIND.now - R.at > 25 || R.area !== C.here) { C.reply = null; return; }
  let best = null, bd = 300;
  for (const r of G.residents) {
    if (r.kind !== 'resident' || r.bot || r.kin || r.authored || !r.alive || r.away || r.out || r.awake || r.dazed || areaAt(r.x) !== R.area) continue;
    const d = Math.hypot(r.x - p.x, r.y - p.y);
    if (d < bd) { bd = d; best = r; }
  }
  if (!best) return;
  const m = C.areas[R.area].mood, set = m < 0 ? W.REPLY.glad : m > 0 ? W.REPLY.kind : W.REPLY.quiet;
  if (CV.say(best, set[Math.floor(hashOf(best.id) * set.length)], 300)) C.reply = null;
}

/* ---------- half 2: a neighbour named on the notice ---------- */

// Who Control can name: an ordinary person, on the street, still its own, with work to be excused from.
const riskable = r => !!r && r.kind === 'resident' && slotOf(r.id) < 30 && !r.bot && !r.kin && !r.authored && !r.friend && r.alive && !r.dying
  && !r.away && !r.out && !r.awake && !r.dazed && !!r.work;
// When the first informer of a disturbance is paid: one neighbour on the notice beside them, once a disturbance, one at
// a time in the whole City. Someone Iris has talked to, near where it happened; failing that, someone standing right
// there. Nobody fits: nobody is named (Control never invents one).
function nameOne(a, A, i, ep) {
  const C = G.civic;
  if (A.risked || C.areas.some(x => x.leave && x.leave.how === 'open')) return;
  let best = null, bd = Infinity;
  for (const r of G.residents) {
    if (r === a || !riskable(r) || areaAt(r.x) !== i || C.lost.has(r.id)) continue;
    const d = Math.hypot(r.x - ep.x, r.y - ep.y), known = (r.rel && r.rel.get('player') || 0) >= KNOWN;
    const score = known && d < 520 ? d : d < 160 ? 1000 + d : Infinity;
    if (score < bd) { bd = score; best = r; }
  }
  if (!best) return;
  A.risked = true;
  A.leave = { id: best.id, name: best.name, how: 'open', left: RISK, by: a.id };
  C.rev++;
  if (C.here === i) CV.max(W.MAX_RISK(best.name));
}
// The record for this person, in whichever part of town named them.
export function leaveOf(a) {
  const C = G.civic;
  if (!C || !a || G.stage !== 4) return null;
  for (const A of C.areas) if (A.leave && A.leave.id === a.id) return A.leave;
  return null;
}
const areaOfLeave = L => G.civic.areas.findIndex(A => A.leave === L);
// Excused from work while named, and for the rest of the day once it has gone through (src/agents.js decide, begin).
export const offWork = a => { const C = G.civic; if (!C || G.stage !== 4 || !a) return false; if (C.lost.has(a.id)) return true; const L = leaveOf(a); return !!L && L.how === 'open'; };
// Each frame: the clock on a named neighbour runs only while Iris is free to do something about it. Gone from the
// street (woken, walked out, silenced, taken), the name comes off and nothing follows. Out of time: they lose the day.
function checkLeave(dt, ok) {
  const C = G.civic;
  C.areas.forEach((A, i) => {
    const L = A.leave;
    if (!L || L.how !== 'open') return;
    const r = G.byId.get(L.id);
    if (!riskable(r)) { A.leave = null; C.rev++; return; }
    if (!ok) return;
    L.left -= dt;
    if (L.left > 0) return;
    L.how = 'lost'; L.left = 0; C.lost.add(L.id); C.rev++;
    nudge(i, -1);
    if (C.here === i || Math.hypot(G.player.x - r.x, G.player.y - r.y) < 600) feed(W.LOST_FEED(L.name), 'bad');
    CV.save();
  });
}
// Iris put her own name down instead. The neighbour keeps their place; the street takes heart; and Control now knows
// her name here: the next trouble in this part of town today brings a curfew at once.
export function signFor(a) {
  const L = leaveOf(a);
  if (!L || L.how !== 'open') return false;
  const i = areaOfLeave(L), C = G.civic;
  L.how = 'signed'; C.areas[i].named = true; C.stood.add(a.id); C.rev++;
  nudge(i, 1);
  feed(W.KEPT_FEED(a.name), 'good');
  CV.save();
  return true;
}
// The informer takes it back: they give the three coins back, the slip says so, and the neighbour keeps their place.
export function takeBack(inf) {
  const C = G.civic;
  if (!C || !inf) return false;
  const i = C.areas.findIndex(A => A.leave && A.leave.how === 'open' && A.leave.by === inf.id);
  if (i < 0) return false;
  const A = C.areas[i], L = A.leave;
  L.how = 'back'; C.stood.add(L.id);
  inf.money = Math.max(0, (inf.money || 0) - 3);
  if (A.receipt && A.receipt.id === inf.id) A.receipt.what = 'back';
  C.rev++;
  nudge(i, 1);
  feed(W.KEPT_FEED(L.name), 'good');
  CV.save();
  return true;
}
// What talking to someone starts with, when Control's paper is about them (src/persuade.js residentMenu): the named
// neighbour, the informer who named them, or someone who lost their day. `rest` opens the ordinary conversation.
// Returns whether it opened anything.
export function civicMenu(a, rest, trait) {
  const C = G.civic, p = G.player;
  if (!C || G.stage !== 4 || !a || a.bot) return false;
  const L = leaveOf(a), close = () => { G.dialog = null; };
  const show = (pages, options, onEnd = null) => { G.dialog = { speaker: a.name, speakers: pages.map(x => x[0]), sub: '', pages: pages.map(x => x[1]), idx: 0, options, onEnd }; };
  if (L && L.how === 'open') {
    show([[a.name, W.RISK_HELLO]], [
      { label: W.SIGN.label, note: W.SIGN.note, fn() {
        G.dialog = null;
        p.channel = { t: 0, total: 2.5, label: W.SIGN.hold, anchor: a, done() {
          if (!signFor(a)) return;
          show([[a.name, W.SIGNED_THANKS], [THINK, W.SIGNED_THINK]], null, () => { G.tallyLine = { text: W.SIGNED_CONTROL, until: G.t + 7 }; });
        } };
      } },
      { label: W.OTHER, fn: rest },
      { label: W.LEAVE_IT, fn: close },
    ]);
    return true;
  }
  const by = C.areas.find(A => A.leave && A.leave.how === 'open' && A.leave.by === a.id);
  if (by) {
    const why = receiptWhy(a, trait) || [];
    show([...why, [a.name, W.NAMED_WHO(by.leave.name)]], [
      { label: W.TAKE_BACK.label, note: W.TAKE_BACK.note, fn() {
        if (!takeBack(a)) { close(); return; }
        show([[a.name, W.TOOK_BACK]], null, () => { G.tallyLine = { text: W.TOOK_BACK_CONTROL, until: G.t + 7 }; });
      } },
      { label: W.OTHER, fn: rest },
      { label: W.LEAVE_IT, fn: close },
    ]);
    return true;
  }
  if (C.lost.has(a.id) && !a.lostSaid) {
    a.lostSaid = true;
    show([[a.name, W.LOST_LINES[0]], [THINK, W.LOST_LINES[1]]], null, rest);
    return true;
  }
  return false;
}

/* ---------- half 2: Max changes a notice (src/hacks.js, CHANGE NOTICE) ---------- */

// Why this part of town's notice cannot be changed now, or null if it can.
export function noticeRefusal(i) {
  const C = G.civic;
  if (!C || G.stage !== 4) return W.FIX_NO.none;
  const A = C.areas[i];
  if (A.fixed) return W.FIX_NO.fixed;
  if (A.phase === CALM) return W.FIX_NO.calm;
  if (A.phase === REOPEN && !A.pending) return W.FIX_NO.opening;
  return null;
}
// The notices Max could change, in a list kept from frame to frame (no new array each time the feed asks).
const live = [];
export function liveNotices() {
  live.length = 0;
  const C = G.civic;
  if (C) for (const n of C.notices) if (!noticeRefusal(n.area)) live.push(n);
  return live;
}
// The upload has landed: a curfew lifts and places start to open again; a Watched street stops asking; a curfew owed
// is called off. The correction stays up until the next trouble. A neighbour named here keeps their place. The
// informer keeps their coins, and Control keeps what it heard.
export function correctNotice(i) {
  if (noticeRefusal(i)) return false;
  const C = G.civic, A = C.areas[i];
  A.fixed = true;
  if (A.phase === WARN || A.phase === QUIET) { A.pending = false; setPhase(i, REOPEN); }
  else if (A.phase === WATCHED) { A.pending = false; setPhase(i, CALM); }
  else A.pending = false;
  if (A.leave && A.leave.how === 'open') { A.leave.how = 'fixed'; if (A.phase === CALM) A.leave = null; }
  C.rev++;
  nudge(i, 1);
  say(W.CORRECTED_PA, i, 2);
  CV.save();
  return true;
}

/* ---------- half 2: the Hall remembers (src/camp.js) ---------- */

// Who this person was to Control's paper, once, when they first walk into the camp: 'stood' (Iris stood up for them),
// 'told' (they were paid for telling), or null. Marked carried, so a Drone taking them back and Iris bringing them out
// again does not count it twice.
export function hallDebt(id) {
  const C = G.civic;
  if (!C || C.carried.has(id)) return null;
  const k = C.stood.has(id) ? 'stood' : C.told.has(id) ? 'told' : null;
  if (k) { C.carried.add(id); CV.save(); }
  return k;
}
// What they remember, for the lamp and the camp's own news (never marks anything).
export const memoryOf = id => { const C = G.civic; return !C ? null : C.stood.has(id) ? 'stood' : C.told.has(id) ? 'told' : null; };

/* ---------- the save ---------- */

// The 'p' section of the story checkpoint, one short word in a 64-letter alphabet: a version letter ('b'); eight
// letters per part of town (step, whole seconds left, flags, the paid informer's slot, more flags, mood, the named
// neighbour's slot and their free seconds left); six letters for who has been paid this turn of the day (36 bits);
// and five each (30 bits) for who Iris stood up for, who told, who has carried either into the Hall, and who lost
// today's work. 51 letters. Lines waiting, incidents and who is walking where are never kept: they are rebuilt as
// ordinary street decisions. A version 'a' word (half 1, 19 letters) still reads.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const NONE = 63, HOW = ['', 'open', 'signed', 'back', 'fixed', 'lost'], LEN = { a: 19, b: 51 };
const slotOf = id => (typeof id === 'string' && /^r\d{1,2}$/.test(id) ? Math.min(+id.slice(1), 62) : NONE);
const bitsOut = (set, n, k) => { let b = 0n; for (const id of set) { const i = slotOf(id); if (i < n) b |= 1n << BigInt(i); } let s = ''; for (let j = 0; j < k; j++) s += B64[Number((b >> BigInt(j * 6)) & 63n)]; return s; };
const bitsIn = (p, at, n, k, set) => { let b = 0n; for (let j = 0; j < k; j++) b |= BigInt(B64.indexOf(p[at + j])) << BigInt(j * 6); set.clear(); for (let i = 0; i < n; i++) if ((b >> BigInt(i)) & 1n) set.add('r' + i); };
export function civicSnapshot() {
  const C = G.civic;
  if (!C || (C.areas.every(A => A.phase === CALM && !A.pending && !A.again && !A.mood && !A.named && !A.fixed && !A.leave) && !C.paid.size && !C.stood.size && !C.told.size && !C.lost.size)) return null;
  let s = 'b';
  for (const A of C.areas) {
    const flags = (A.pending ? 1 : 0) | (A.paid ? 2 : 0) | (A.again ? 4 : 0) | (A.told ? 8 : 0) | (A.receipt && A.receipt.read ? 16 : 0) | (A.repeat ? 32 : 0);
    const L = A.leave, how = L ? Math.max(0, HOW.indexOf(L.how)) : 0;
    const more = (A.named ? 1 : 0) | (A.fixed ? 2 : 0) | (A.risked ? 4 : 0) | (how << 3);
    s += B64[A.phase] + B64[Math.min(63, Math.max(0, Math.ceil(A.left)))] + B64[flags] + B64[A.receipt ? slotOf(A.receipt.id) : NONE]
      + B64[more] + B64[Math.max(-2, Math.min(2, A.mood)) + 2] + B64[L ? slotOf(L.id) : NONE] + B64[L ? Math.min(63, Math.max(0, Math.ceil(L.left))) : 0];
  }
  return s + bitsOut(C.paid, 36, 6) + bitsOut(C.stood, 30, 5) + bitsOut(C.told, 30, 5) + bitsOut(C.carried, 30, 5) + bitsOut(C.lost, 30, 5);
}
// Checked character by character: anything that does not fit is a fresh, calm City (null).
export function cleanCivic(p) {
  if (typeof p !== 'string' || !LEN[p[0]] || p.length !== LEN[p[0]]) return null;
  for (let k = 1; k < p.length; k++) if (B64.indexOf(p[k]) < 0) return null;
  const w = p[0] === 'a' ? 4 : 8;
  for (let i = 0; i < 3; i++) {
    if (B64.indexOf(p[1 + i * w]) > 4) return null;
    if (w === 8 && (B64.indexOf(p[6 + i * 8]) > 4 || (B64.indexOf(p[5 + i * 8]) >> 3) >= HOW.length)) return null;
  }
  return p;
}
// On a fresh city, after the street. A curfew comes back with its time left; nobody is paid twice; a neighbour still
// named is named again only if they can still be (on the street, not woken, still at their work).
export function resumeCivic(p) {
  const C = G.civic;
  if (!C || !(p = cleanCivic(p))) return;
  const v = k => B64.indexOf(p[k]), w = p[0] === 'a' ? 4 : 8;
  C.areas.forEach((A, i) => {
    const o = 1 + i * w, ph = v(o), left = v(o + 1), f = v(o + 2), slot = v(o + 3);
    A.phase = ph; A.left = Math.min(LONG[ph], left); A.start = MIND.now - (LONG[ph] - A.left);
    A.pending = (ph === WATCHED || ph === REOPEN) && !!(f & 1); A.paid = !!(f & 2); A.again = !!(f & 4); A.told = !!(f & 8);
    A.repeat = ph !== CALM && !!(f & 32); A.owedT = MIND.now;
    const who = slot !== NONE ? G.byId.get('r' + slot) : null;
    A.receipt = who && who.alive && !who.out && ph !== CALM ? { id: who.id, name: who.name, read: !!(f & 16), what: 'told' } : null;
    if (ph === CALM) A.pending = false;
    A.named = A.fixed = A.risked = false; A.mood = 0; A.leave = null;
    if (w === 8) {
      const more = v(o + 4), how = HOW[more >> 3], ls = v(o + 6), them = ls !== NONE ? G.byId.get('r' + ls) : null;
      A.named = !!(more & 1); A.fixed = !!(more & 2); A.risked = !!(more & 4); A.mood = v(o + 5) - 2;
      if (how && them && (how !== 'open' || riskable(them)) && (how === 'open' || how === 'lost' || ph !== CALM)) A.leave = { id: them.id, name: them.name, how, left: Math.min(RISK, v(o + 7)), by: A.receipt ? A.receipt.id : null };
      if (A.receipt && how === 'back') A.receipt.what = 'back';
    }
  });
  let bits = 0n;
  for (let k = 0; k < 6; k++) bits |= BigInt(v(1 + 3 * w + k)) << BigInt(k * 6);
  C.paid.clear();
  for (let i = 0; i < 36; i++) if ((bits >> BigInt(i)) & 1n) C.paid.add('r' + i);
  if (w === 8) { const at = 1 + 3 * w + 6; bitsIn(p, at, 30, 5, C.stood); bitsIn(p, at + 5, 30, 5, C.told); bitsIn(p, at + 10, 30, 5, C.carried); bitsIn(p, at + 15, 30, 5, C.lost); }
  else { C.stood.clear(); C.told.clear(); C.carried.clear(); C.lost.clear(); }
  // Only one neighbour can be waiting on Iris at a time.
  let open = false;
  for (const A of C.areas) if (A.leave && A.leave.how === 'open') { if (open) A.leave = null; open = true; }
  C.rev++;
}

// For Max's scripts (?curfew, read-only): the level where Iris is, 0 calm, 1 watched, 2 curfew; 0 outside stage 4.
export const civicQuery = () => (G.civic && G.stage === 4 ? levelOf(G.civic.here) : 0);
export const _test = { hashOf, B64 };

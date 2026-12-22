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
// Words: src/script/civic.js. Names: src/names.js. Everything runs on world seconds, from updateTally (src/agents.js).
// Left for later, with a hook each: public mood (A.mood), protecting a named person (A.receipt is the record to
// build on), Max correcting a notice (setPhase), policy in Max's scripts (civicQuery), the Hall remembering (G.civic
// survives Continue as the 'p' section of the checkpoint).
import { G, feed, emit } from './state.js';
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

// Set by story.js, so this module needs nothing from the story's side: scenes playing, Max's voice, a checkpoint.
export const CV = { scenes: () => 0, max: () => {}, save: () => {} };

const hashOf = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const turnNow = () => Math.floor((MIND.now + CLOCK.off) / DAY);
const area = () => ({ phase: CALM, left: 0, start: 0, pending: false, lastT: -99, esc: false, paid: false, receipt: null, again: false, repeat: false, mood: 0, told: false, kept: -1, owedT: 0 });

/* ---------- setting up ---------- */

// Once per city, after the street (src/street.js setupStreet) has its workplaces. A notice beside every café, office
// and workshop door, on the side away from the counter and Adrian's table; a part of town with no workplace gets one
// on its first front door. Nothing here is solid and nothing is in anybody's way.
export function initCivic() {
  const C = G.civic = { areas: [area(), area(), area()], paid: new Set(), turn: turnNow(), rev: 1, line: null, after: null, saidT: -99, chatT: -99, here: 0, notices: [], kept: false };
  for (const kind of ['cafe', 'office', 'workshop']) places[kind].forEach((b, i) => C.notices.push(noticeAt(b, kind === 'cafe' && i === 0 ? -1 : 1)));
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
  return { b, area: areaAt(d.x), x: d.x + side * 1.3 * T, y: d.y - 0.5 * T, rx: d.x + side * 1.3 * T, ry: d.y + 0.35 * T };
}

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
  if (moved) pay(a, A, i);
  return moved;
}
function step(A, i, w) {
  const C = G.civic;
  if (A.phase === CALM) {
    setPhase(i, WATCHED);
    A.paid = false; A.receipt = null;
    if (w >= 2) owe(A);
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
  if (ph === CALM) { A.pending = false; A.receipt = null; A.paid = false; A.told = false; }
}
// The informer: three coins, once per disturbance, once per person per turn of the day. The payment and the receipt
// are one thing: marked paid before anything is shown.
function pay(a, A, i) {
  const C = G.civic;
  if (A.paid || C.paid.has(a.id) || !/^r\d{1,2}$/.test(a.id)) return;
  A.paid = true; C.paid.add(a.id);
  a.money += 3;
  A.receipt = { id: a.id, name: a.name, read: false };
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
  if (turn !== C.turn) { C.turn = turn; C.paid.clear(); }
  const ok = free();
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
  if (C.areas.every(A => A.phase === CALM && !A.pending)) return;
  C.areas.forEach((A, i) => setPhase(i, CALM));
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
  if (A.phase === WARN) return elapsed(A) >= h * 0.85 * LONG[WARN];
  if (A.phase === QUIET) return true;
  if (A.phase === REOPEN) return elapsed(A) < h * 0.9 * LONG[REOPEN];
  return false;
}
// A token for this curfew in this part of town, so sisters meet once per curfew (src/street.js meetPlan).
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
  const r = receiptFor(a);
  return r ? ' · ' + W.PAID_TAG(a.act && a.act.type === 'eat' && a.act.phase === 'do') : '';
}
// Iris asks: their reason, then her own thought. Read once; the receipt stays on the notice.
export function receiptWhy(a, trait) {
  const r = receiptFor(a);
  if (!r || r.read) return null;
  r.read = true;
  return [[a.name, W.WHY[trait] || W.WHY.kind], [THINK, W.WHY_THINK]];
}

/* ---------- the notices ---------- */

// What the notice in part of town i says now.
export function noticeOf(i) {
  const C = G.civic, A = C ? C.areas[i] : null, name = areaName(i);
  if (G.stage >= 6) return { ...W.NOTICE.blank(), receipt: null, level: 0 };
  const ph = A ? A.phase : CALM;
  const n = ph === WARN && A.repeat ? W.NOTICE.again(name) : W.NOTICE[PHASES[ph]](name);
  const r = A && A.receipt && ph !== CALM && named(A.receipt) ? W.RECEIPT(A.receipt.name) : null;
  return { ...n, receipt: r, level: SHOWN[ph] };
}
// The notice Iris is standing in front of, if any (for the card on screen).
export function noticeNear(p) {
  const C = G.civic;
  if (!C || !p) return null;
  let best = null, bd = 50;
  for (const n of C.notices) { const d = Math.hypot(n.rx - p.x, n.ry - p.y); if (d < bd) { bd = d; best = n; } }
  return best;
}

/* ---------- the save ---------- */

// The 'p' section of the story checkpoint, one short word: a version letter, four characters per part of town (step,
// whole seconds left, flags, the paid informer's slot) and six for who has been paid this turn of the day (36 bits).
// Lines waiting, incidents and who is walking where are never kept: they are rebuilt as ordinary street decisions.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const NONE = 63;
export function civicSnapshot() {
  const C = G.civic;
  if (!C || C.areas.every(A => A.phase === CALM && !A.pending && !A.again) && !C.paid.size) return null;
  let s = 'a';
  for (const A of C.areas) {
    const slot = A.receipt && /^r\d{1,2}$/.test(A.receipt.id) ? Math.min(+A.receipt.id.slice(1), 62) : NONE;
    const flags = (A.pending ? 1 : 0) | (A.paid ? 2 : 0) | (A.again ? 4 : 0) | (A.told ? 8 : 0) | (A.receipt && A.receipt.read ? 16 : 0) | (A.repeat ? 32 : 0);
    s += B64[A.phase] + B64[Math.min(63, Math.max(0, Math.ceil(A.left)))] + B64[flags] + B64[slot];
  }
  let bits = 0n;
  for (const id of C.paid) if (/^r\d{1,2}$/.test(id) && +id.slice(1) < 36) bits |= 1n << BigInt(+id.slice(1));
  for (let k = 0; k < 6; k++) s += B64[Number((bits >> BigInt(k * 6)) & 63n)];
  return s;
}
// Checked character by character: anything that does not fit is a fresh, calm City (null).
export function cleanCivic(p) {
  if (typeof p !== 'string' || p.length !== 19 || p[0] !== 'a') return null;
  for (let k = 1; k < 19; k++) if (B64.indexOf(p[k]) < 0) return null;
  for (let i = 0; i < 3; i++) if (B64.indexOf(p[1 + i * 4]) > 4) return null;
  return p;
}
// On a fresh city, after the street. A curfew comes back with its time left; nobody is paid twice.
export function resumeCivic(p) {
  const C = G.civic;
  if (!C || !(p = cleanCivic(p))) return;
  const v = k => B64.indexOf(p[k]);
  C.areas.forEach((A, i) => {
    const ph = v(1 + i * 4), left = v(2 + i * 4), f = v(3 + i * 4), slot = v(4 + i * 4);
    A.phase = ph; A.left = Math.min(LONG[ph], left); A.start = MIND.now - (LONG[ph] - A.left);
    A.pending = (ph === WATCHED || ph === REOPEN) && !!(f & 1); A.paid = !!(f & 2); A.again = !!(f & 4); A.told = !!(f & 8);
    A.repeat = ph !== CALM && !!(f & 32); A.owedT = MIND.now;
    const who = slot !== NONE ? G.byId.get('r' + slot) : null;
    A.receipt = who && who.alive && !who.out && ph !== CALM ? { id: who.id, name: who.name, read: !!(f & 16) } : null;
    if (ph === CALM) A.pending = false;
  });
  let bits = 0n;
  for (let k = 0; k < 6; k++) bits |= BigInt(v(13 + k)) << BigInt(k * 6);
  C.paid.clear();
  for (let i = 0; i < 36; i++) if ((bits >> BigInt(i)) & 1n) C.paid.add('r' + i);
  C.rev++;
}

// A hook for Max's scripts later (a read-only ?alert): the level where Iris is, 0 outside stage 4.
export const civicQuery = () => (G.civic && G.stage === 4 ? levelOf(G.civic.here) : 0);
export const _test = { hashOf, B64 };

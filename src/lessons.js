// The lessons (docs/story/lessons-design.md, Batch D-1): Ruth counts Iris's moves in chalk, in the real City, just
// before each skill is first needed. This module is the runner and nothing else: no drawing (src/ui/lesson.js draws
// the card), no words (src/script/lessons.js holds them).
//
//   G.lessons = { on, mode, done: {id: grade}, skipped: Set, active, ev, cardShownT, mark }
//
// - Off unless a game was started from the title (src/main.js begin: New Game's "Teach me / I've played", or
//   Continue). The headless story smokes call initStory and never start lessons, so the story they play is unchanged.
// - One lesson at a time. Each has steps; a step is passed by doing the thing `need` times (a chalk mark each), or by
//   a checklist of things. Help climbs a four-rung ladder on idle time or misses (§3.4): a plainer line, a gold
//   "go here", Ruth slowing the Watcher, then (a dodge step) her NOW called as each blow comes, and the skip pointed at.
// - Only the fight in step 3 holds the story, and only once: in "Teach me", a Watcher beaten before it has been read
//   sends one more. Everything else ends quietly after its window. Skipping is always there (Backspace held, or the
//   pause menu's "Skip this lesson").
// - "I've played" (prove): the card stays hidden unless she stalls (rung 2), and a lesson passes the moment she does
//   the thing. Any lesson whose check is already met when it would start passes silently ("You already knew that one").
// - Ruth holds her line: a knockout in a lesson is a stumble (src/story.js playerKO / respawn), never a trip home.
// - Lesson events come over the bus (src/state.js emit), one emit per state change (a dodge, a blow landed, Focus on),
//   never per frame. With lessons off they are counted by nobody.
// - Saved as one short string in the checkpoint (`ls`): the mode, then one character per lesson in ORDER.
import { track } from './analytics.js';
import { G, feed, listen, think } from './state.js';
import { exitPoint, hideSpot } from './persuade.js';
import { tickSay, lessonOffer } from './tick.js';
import { CAMS, inReach, unlocked } from './hacks.js';
import { liveNotices } from './civic.js';
import { cars } from './traffic.js';
import { plaza, buildings, T, walkPx, roomAt, findPath, followPath, tileAt, ROAD, BUILD, TOWER_HALF, cityStamp } from './world.js';
import { spawnGuard } from './agents.js';
import { live } from './combat.js';
import { lateWindow } from './player.js';
import { LESSON } from './mind/fight.js';
import { down, hit, device } from './input.js';
import { sfx } from './audio.js';
import { focusWay } from './settings.js';
import { checkpoint } from './checkpoint.js';
import { LINES, FLOAT, TEACHER } from './script/lessons.js';
import { Nm, poss } from './names.js';

// Every lesson of the design, in its order. The save keeps one character per entry, so new waves fill in their
// lessons without moving anyone else's. Only those in DEFS run yet (Batch D-1: the fight and Focus).
export const ORDER = ['afternoon', 'clues', 'hum', 'legs', 'shoulder', 'gap', 'answer', 'walls', 'listen', 'stand', 'home', 'voice', 'focus',
  'count', 'chair', 'together', 'air', 'wall', 'traffic', 'seam', 'shout', 'palm', 'heavy', 'hand', 'notice', 'touch', 'filing',
  // Batch D-3a: the micro-lessons (one goal, one line, no Trial), after the numbered ones so no save moves.
  'pistol', 'fighters', 'camp', 'scripts'];
export const FIGHT = ['shoulder', 'gap', 'answer'];             // Ruth's fight in step 3: one chain, one Watcher
// Help: [idle seconds, misses] for rungs 1, 2, 3. A fight climbs on misses; a place or a move on time.
// A conversation climbs on its missed lines too (one, two, three): there the help is about what to say.
const LADDER = { fight: { idle: [25, 50, 80], miss: [2, 4, 6] }, place: { idle: [45, 90, 150], miss: [99, 99, 99] }, talk: { idle: [45, 90, 150], miss: [1, 2, 3] } };
const KO_STAND = 1.6;                                          // seconds down in a lesson before she gets up

const line = key => { const v = LINES[key]; return Array.isArray(v) ? (device.kind === 'pad' ? v[1] : device.kind === 'touch' ? v[2] : v[0]) : v || ''; };
// A line about the person a lesson is about: $who is their name (or "them").
const fill = (L, text) => (text && text.includes('$who') ? text.replace(/\$who/g, L?.who?.name || 'them') : text);
const teacherOf = L => TEACHER[L?.def?.teacher] || Nm.ruth;
export { line as lessonLine };

export const LS = {
  on: false, mode: 'teach', done: {}, skipped: new Set(), met: new Set(), active: null, ev: {}, cardShownT: 0, mark: null,
  last: null, holdT: 0, holdArm: false, started: [], spot: null, pending: null,
};
G.lessons = LS;

/* ---------- the lessons ---------- */

const p = () => G.player;
// (Still stepping out counts: it is on its way.)
const foe = (id) => G.ushers.find(u => u.lesson && u.target === p() && u.alive && !u.dying && !u.leaving && (!id || u.lessonOf === id || u.lessonOf == null));
// A Watcher for a lesson: slow, readable, half as hard (src/mind/fight.js LESSON), no pistol, never calls for more.
export function lessonGuard(u, id = null) {
  if (!u) return u;
  u.lesson = true; u.dmgMul = LESSON.dmg; u.gun = false; u.callCd = 1e9; u.lessonOf = id;
  // Fought in the Quiet Yard: it keeps the fight there (src/agents.js circle steers round to the road side of her).
  const y = LS.active?.yard;
  if (y && !y.fallback) u.yard = { x: y.x, y: y.y };
  return u;
}
// A real fight on her: a Watcher that is not a lesson's own (or the Warden) after Iris. A lesson does not start then,
// and one running stands aside, resumable, until it is over (Batch E QA: the Focus lesson ran on while a story Watcher
// took Iris from 96 to 5).
export function realFight() {
  const q = p();
  if (!q) return false;
  if (G.registrar && live(G.registrar) && !G.registrar.leaving && !G.wardenWait) return true;     // (waiting out a replay: src/mastery.js)
  if (G.ushers.some(u => !u.lesson && live(u) && !u.leaving && !u.away && !u.dying && u.target === q)) return true;
  // A resident the City has turned on her counts too (Batch H merge: Amara, played by Control, was punching her while
  // the touch lesson asked for a wake, and every wake broke off at the first blow).
  return G.residents.some(r => !r.lesson && !r.trial && !r.away && r.act?.type === 'fight' && r.act.other === q && !(r.stun > 0 && r.dazed));
}
// (Quiet: Max does not call out a practice Watcher.)
const spawnFoe = id => lessonGuard(spawnGuard(p(), { quiet: true }), id);
// A lesson's own Watcher still about, whoever it is busy with (a friend's blow does not make it someone else's).
const own = id => G.ushers.some(u => u.lesson && u.lessonOf === id && u.alive && !u.dying && !u.leaving);
const sturdy = u => { if (u) { u.hp = u.maxHp = 110; } return u; };
// A lesson's own practice Watchers (n of them): beaten early, another steps out (a few times at most, then another time).
// I've played sends nobody: it watches her real fights for the move.
const mine = id => { let n = 0; for (const u of G.ushers) if (u.lesson && u.lessonOf === id && u.alive && !u.dying && !u.leaving) n++; return n; };
function practise(L, n = 1) {
  if (LS.mode === 'prove') { L.watchOnly = true; return; }
  for (let i = mine(L.id); i < n; i++) sturdy(spawnFoe(L.id));
  L.spawns = n;
}
function keepPractice(L, dt, n = 1) {
  if (L.watchOnly) return;
  if (mine(L.id) >= n) { L.gone = 0; return; }
  if ((L.gone = (L.gone || 0) + dt) > 2) { if (L.spawns >= 7 + n) { end(L, 'later'); return; } sturdy(spawnFoe(L.id)); L.spawns++; L.gone = 0; }
}
// Blows that move a Bulwark (src/combat.js: 14 damage and up), and any counter.
const HEAVY = new Set(['sweep', 'round', 'flykick', 'palm', 'wallkick']);
// Someone in the Hall: Iris logged out, Max on his feet, or his console open.
const inHall = () => !!G.code || G.realm === 'real' || (G.control === 'tick' && !G.watch);
// One of a kind still about (a Caller, a Bulwark), whoever it is after.
const anyOf = v => G.ushers.some(u => u.variant === v && live(u) && !u.leaving && !u.dying);
// (The highest rung any step climbed to: next() starts each step's help at the bottom again.)
// Her own Stop holding them (not Max's HOLD, which also sets G.hold): within its four seconds of her pressing it.
const stopping = () => G.hold > 0 && G.t - (LS.stopT ?? -99) < 4.2;
const rankGrade = L => { const r = Math.max(L.top || 0, L.rung); return L.misses === 0 && r === 0 ? 3 : r <= 1 ? 2 : 1; };
// A step's goal can name the device's way of working Focus: press (keys), hold (a pad, or Hold Q), tap (glass).
const way = () => focusWay(device.kind);

// The Watcher's current blow, followed from the dodge to where it lands: clean if it never touched her.
function readBlows(L, dt, u) {
  const r = L.rec;
  if (!r) return;
  if (r.atk !== u?.atk || r.atk.phase !== 'windup') {           // the blow has come (or was broken off)
    L.rec = null;
    if (!r.hurt) mark(L, FLOAT.clean);
  }
}

// The walls lesson (and the story's walls tip with lessons off: src/story.js updateTips) waits for a quiet stretch:
// the first one out and Max met (or two out), or else WALLS_AFTER seconds into step 4 (the roofs are a way to lose the
// Watchers for someone still looking for their first).
export const WALLS_AFTER = 150;
let step4T = 0, step4At = -1;
export const wallsDue = () => (G.freed?.length || 0) >= 2 || ((G.freed?.length || 0) >= 1 && !!G.story?.metArgus) || step4T >= WALLS_AFTER;
// How long step 4 has been played on the street (read, or set: the lessons smoke stands in for the wait).
export const step4Seconds = v => (v == null ? step4T : (step4T = v));
function step4Clock() {
  if (G.stage !== 4 || G.realm !== 'sim') return;
  if (step4At < 0 || G.t < step4At || G.t - step4At > 1) step4At = G.t;      // (a new story, or a pause: no jump)
  step4T += G.t - step4At; step4At = G.t;
}

export const DEFS = {
  shoulder: {
    n: 4, teacher: 'ruth', gate: true, safe: true, ladder: 'fight', next: 'gap', keepFoe: true,
    steps: [
      { id: 'walk', goal: 'shoulder.walk', need: 1, place: true, ladder: 'place' },
      { id: 'dodge', goal: 'shoulder.goal', need: 3, help: ['shoulder.h1', 'shoulder.h2', 'shoulder.h3'], assist: true, spot: 'dodge' },
    ],
    start(L) {
      const y = quietYard();
      L.yard = y;
      // Already there, nowhere better, or I've played (no walk round: the fight is wherever she is).
      if (y.fallback || LS.mode === 'prove' || Math.hypot(p().x - y.x, p().y - y.y) < 90) { next(L); return; }
      ruthTo(y.ruth); say(L, 'shoulder.lead');
    },
    update(L, dt) {
      if (L.step === 0) {
        L.mark0 = { x: L.yard.x, y: L.yard.y, label: 'THE QUIET YARD' };
        if (Math.hypot(p().x - L.yard.x, p().y - L.yard.y) < 70 || L.st > 30) mark(L);
        return;
      }
      readBlows(L, dt, foe());
    },
    enter(L) { if (L.step === 1) { say(L, 'shoulder.here'); if (!foe()) spawnFoe(null); } },
    on: {
      dodge(L, late) { const u = foe(); if (L.step === 1 && u && u.atk.phase === 'windup' && near(u, 150)) L.rec = { atk: u.atk, hurt: false }; },
      hurt(L, by) { if (L.step !== 1 || !by?.lesson) return; const early = L.rec && L.rec.atk === by.atk; if (L.rec) L.rec.hurt = true; miss(L, early ? FLOAT.early : FLOAT.hit); },
    },
    grade: L => (L.misses === 0 ? 3 : L.misses <= 2 ? 2 : 1),
    passLine: 'shoulder.pass',
  },
  gap: {
    n: 5, teacher: 'ruth', gate: true, safe: true, ladder: 'fight', next: 'answer', keepFoe: true,
    steps: [{ id: 'late', goal: 'gap.goal', need: 2, help: ['gap.h1', 'gap.h2', 'gap.h3'], assist: true, spot: 'dodge' }],
    start(L) { say(L, 'gap.intro'); },
    prove: ev => (ev.late || 0) >= 2,
    on: {
      perfect(L) { if (L.n === 0) say(L, 'gap.first'); mark(L); },
      dodge(L, late) { const u = foe(); if (!late && u && u.atk.phase === 'windup' && near(u, 150)) miss(L, FLOAT.early); },
    },
    grade: L => (L.misses === 0 ? 3 : L.misses <= 3 ? 2 : 1),
  },
  answer: {
    n: 6, teacher: 'ruth', gate: true, safe: true, ladder: 'fight', keepFoe: true,
    steps: [
      { id: 'answer', goal: 'answer.goal', items: ['counter', 'combo', 'kick'], help: ['answer.h1', 'answer.h2', 'answer.h3'], spot: L => (L.items.combo ? 'kick' : 'strike') },
      { id: 'beat', goal: 'answer.beat', need: 1, spot: 'strike' },
    ],
    start(L) { say(L, 'answer.intro'); },
    on: {
      landed(L, kind, counter) {
        if (L.step !== 0) return;
        if (counter) tick(L, 'counter');                  // (the fight floats COUNTER itself)
        if (kind === 'uppercut' || kind === 'hook' || kind === 'round') tick(L, 'combo');
        if (kind === 'sweep' || kind === 'round' || kind === 'flykick') tick(L, 'kick');
      },
      beaten(L, u, by) {
        if (!u.lesson || by !== p()) return;
        // Beaten: the lesson is done, however much of it she showed (a kill alone passes it once the gap is learned).
        const k = Object.keys(L.items).length;
        pass(L, k >= 3 ? 3 : k >= 2 ? 2 : 1);
      },
    },
  },
  walls: {
    n: 7, teacher: 'ruth', ladder: 'place', window: 180,
    steps: [{ id: 'walls', goal: 'walls.goal', items: ['vault', 'climb', 'roof', 'leap', 'down'], help: ['walls.h1', 'walls.h2', 'walls.h3'], place: true }],
    // Not in the first minutes of step 4, while Ruth's briefing is fresh and the objective is about the sleepers: after
    // the first one is out, and after Max has been met (or a second is out without him) (Batch H).
    when: () => G.stage === 4 && !G.dialog && wallsDue(),
    start(L) {
      if (!G.is3d) L.items.vault = true;                  // nothing to vault in the flat view
      for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) if (LS.ev[k]) L.items[k] = true;      // already shown since step 3
      const tips = G.tips || (G.tips = {}); tips.walls = true;                                         // this replaces the 45 s tip
      say(L, 'walls.intro');
    },
    update(L) { const y = quietYard(); L.mark0 = y.wall ? { x: y.wall.x, y: y.wall.y, label: 'A WALL THAT WILL LET YOU' } : null; },
    prove: ev => ['climb', 'roof', 'leap', 'down'].every(k => ev[k]) && (ev.vault || !G.is3d),
    on: {
      vault(L) { tick(L, 'vault'); },
      climb(L) { tick(L, 'climb'); },
      roof(L) { if (tick(L, 'roof')) say(L, 'walls.did.climb'); },
      leap(L) { if (tick(L, 'leap')) say(L, 'walls.did.leap'); },
      down(L) { if (tick(L, 'down')) say(L, 'walls.did.down'); },
      climbOff(L) { float(FLOAT.push); },
    },
    grade: L => (L.rung === 0 ? 3 : L.rung === 1 ? 2 : 1),
    passLine: 'walls.pass',
  },
  focus: {
    n: 12, teacher: 'ruth', safe: true, ladder: 'fight', window: 240,
    steps: [
      { id: 'on', goal: () => 'focus.on.' + way(), need: 1, help: ['focus.h1', 'focus.h2', 'focus.h3'], spot: 'focus' },
      { id: 'hits', goal: () => (p().focusOn ? 'focus.hits' : 'focus.again.' + way()), need: 3, help: ['focus.h1', 'focus.h2', 'focus.h3'], spot: () => (p().focusOn ? 'strike' : 'focus') },
      { id: 'refill', goal: 'focus.refill', need: 1, help: ['focus.empty', 'focus.h2', 'focus.h3'], assist: true, spot: 'dodge' },
      { id: 'off', goal: () => (p().focusOn ? 'focus.off.' : 'focus.offon.') + way(), need: 1, help: ['focus.h1', 'focus.h2', 'focus.h3'], spot: 'focus' },
    ],
    when: () => G.stage === 4 && G.rank >= 1 && (over('voice') || !DEFS.voice.when()),        // after Max's tour (L11)
    // Its Watcher is sturdier (it has to last three blows in the slow and a late dodge).
    // I've played: nobody is sent; it watches her next real fights for the same moves (and a longer while).
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } p().focus = Math.max(p().focus, 60); say(L, 'focus.intro'); sturdy(spawnFoe('focus')); L.spawns = 1; },
    update(L, dt) {
      if (L.watchOnly) return;
      // Always someone to practise on: beaten early, another steps out (a few times at most, then another time).
      if (own('focus')) { L.gone = 0; return; }
      if ((L.gone = (L.gone || 0) + dt) > 2) { if (L.spawns >= 8) { end(L, 'later'); return; } sturdy(spawnFoe('focus')); L.spawns++; L.gone = 0; }
    },
    prove: ev => (ev.focusHits || 0) >= 3 && (ev.focusOff || 0) >= 1,
    on: {
      focus(L, on, why) {
        if (why === 'need' || why === 'empty') { say(L, 'focus.empty'); if (why === 'empty' && L.step === 3) miss(L); return; }
        if (on && L.step === 0) mark(L);
        else if (!on && L.step === 3 && p().focus > 0) mark(L);
      },
      landed(L, kind, counter, focus) { if (L.step === 1 && focus) mark(L); },
      perfect(L) { if (L.step === 2) mark(L, FLOAT.refill); },
    },
    grade: L => (L.misses === 0 && L.rung === 0 ? 3 : L.rung <= 1 ? 2 : 1),
    passLine: 'focus.pass',
  },

  /* ---- Batch D-2: the people and Max (L8-L11, L13-L15) ---- */

  // L8 · Listen (a gate: the story already waits for someone convinced). Starts the first time she opens a sleeper's
  // card. Taught inside the conversation itself (talkLesson: Ruth's line on the card and a gold mark on the row to
  // try); out of it, the card says who to go back to. Passes when anyone is convinced (3/3), however it was done.
  listen: {
    n: 8, teacher: 'ruth', gate: true, firm: true, talk: true, street: true, ladder: 'talk',
    // (Shut out: they will not listen for a while, so the card does not send her back to them: QA d2e2.)
    steps: [{ id: 'listen', goal: L => (L.who?.shutT > 0 ? 'listen.wait' : L.heard?.has(L.who) ? 'listen.talk' : 'listen.first'), need: 3, place: true, spot: 'use',
      help: ['listen.h1', L => 'listen.hold.' + (L.who?.hold || 'comfort'), 'listen.h3'] }],
    start(L, ctx) { L.who = ctx?.who || null; L.heard = new Set(L.who ? [L.who] : []); say(L, 'listen.intro'); },
    tally: L => [Math.min(3, L.who?.doubt | 0), 3],
    update(L) {
      // The card names whoever the objective names (src/persuade.js flow: the marker's target), never someone else
      // (Batch H: "Talk to Mira again" while the objective said Bas was waiting at the arcade).
      const t = G.flowWho;
      if (!G.dialog && t && t !== L.who && t.alive && !t.awake && !t.out && !t.bot) { L.who = t; L.mark0 = null; }
      const a = L.who;
      if (a && a.shutT > 0) L.mark0 = null;                // (no gold on someone not listening)
      else if (a && a.alive && !a.out) {                    // (one mark, moved with them: not a new one every frame)
        if (!L.mark0 || L.mark0.who !== a) L.mark0 = { x: a.x, y: a.y, label: a.name.toUpperCase(), who: a };
        else { L.mark0.x = a.x; L.mark0.y = a.y; }
      }
      // Convinced: hers, or anyone's (a fright in the street, a second sleeper): the story's own way through.
      if (G.residents.some(r => !r.bot && !r.awake && r.doubt >= 3 && r.alive)) pass(L, L.def.grade(L));
    },
    prove: ev => (ev.convinced || 0) >= 1,
    on: {
      talk(L, a) { L.who = a; L.heard?.add(a); L.idle = 0; },
      argued(L, a, ok) { if (ok) { L.idle = 0; return; } miss(L, FLOAT.missed); say(L, 'listen.missed'); },
      // (The street stands still while a conversation is open: so the pass is taken here, the moment it lands.)
      doubt(L, a, n) { L.idle = 0; if (n >= 3) pass(L, L.def.grade(L)); },
      // (The miss that shut them out climbs the help first, so Ruth's word on it is the one left on the card.)
      shut(L) { ladder(L); say(L, 'listen.shut'); },
    },
    grade: L => (L.misses === 0 ? 3 : L.misses <= 2 ? 2 : 1),
    passLine: 'listen.pass',
  },
  // L9 · Stand over them. Starts with the first wake channel: hold still until they wake, then keep the stand's
  // Watchers off them (a grip is broken by hitting its Watcher). Put back to sleep: Ruth's word, and it starts again
  // with the next wake.
  stand: {
    n: 9, teacher: 'ruth', street: true, ladder: 'fight', window: 150,
    steps: [
      { id: 'wake', goal: 'stand.wake', need: 1 },
      { id: 'defend', goal: 'stand.defend', need: 1, fights: true, help: ['stand.h1', 'stand.h2', 'stand.h3'], spot: 'strike' },
    ],
    start(L, ctx) { L.who = ctx?.who || null; L.grips = 0; say(L, 'stand.intro'); },
    prove: ev => (ev.steadies || 0) >= 1,
    on: {
      wakeStart(L, a) { if (L.step === 0) L.who = a; },
      wakeOff(L, a) { if (a === L.who && L.step === 0) { miss(L, FLOAT.still); say(L, 'stand.again'); } },
      wake(L, a) { if (a === L.who && L.step === 0) mark(L); },
      grab(L, t) { if (t === L.who) { say(L, 'stand.grab'); L.idle = 0; } },
      gripBroken(L, t) { if (t === L.who) { L.grips++; say(L, 'stand.broke'); } },
      // Steady: the stand is over (or nobody came at all: Control let them go).
      steady(L, a) { if (!L.who || a === L.who) pass(L, L.def.grade(L)); },
      resettle(L, a) { if (a === L.who) { say(L, 'stand.lost'); end(L, 'yield'); } },
    },
    grade: L => (L.misses === 0 && (!L.who?.touched || L.grips > 0) ? 3 : L.misses <= 2 ? 2 : 1),
    passLine: 'stand.pass',
  },
  // L10 · Walk them home (a gate: the first one out). Take their hand, tuck them in a doorway when a Watcher turns
  // their way, hold them in the tower's ring. The gold "way out" comes at the first rung; walking them nearer resets
  // the idle clock. Lost on the way: Ruth's word, and it starts again with the next steady.
  home: {
    n: 10, teacher: 'ruth', gate: true, firm: true, street: true, ladder: 'place',
    steps: [{ id: 'way', goal: L => (L.hand ? 'home.tower' : 'home.hand'), need: 1, place: true,
      help: ['home.h1', 'home.h2', 'home.h3'], spot: L => (L.hand ? null : 'use') }],
    start(L, ctx) { L.who = ctx?.who || null; L.best = L.who ? dist2(L.who, exitPoint()) : Infinity; say(L, 'home.intro'); },
    tally: L => [L.hand ? 1 : 0, 2],
    update(L) {
      // The way out is looked up once a second, and its mark kept (not made new every frame).
      if (!L.mark0 || L.t - (L.exT || 0) > 1) {
        const ex = exitPoint(); L.exT = L.t;
        if (!L.mark0) L.mark0 = { x: ex.x, y: ex.y, label: 'THE WAY OUT' }; else { L.mark0.x = ex.x; L.mark0.y = ex.y; }
      }
      const a = L.who, ex = L.mark0;
      if (!a || !a.alive) return;
      const d = dist2(a, ex);
      if (d < L.best - 120) { L.best = d; L.idle = 0; }            // nearer the tower: progress
      // A Watcher turning their way, a doorway near: tuck them in (once a walk).
      if (!L.saidHide && !(a.hidden > 0) && G.ushers.some(u => u.target === a && u.alive && !u.leaving) && hideSpot(a)) { L.saidHide = true; say(L, 'home.hide'); }
      if (!L.saidRing && a.outT > 0) { L.saidRing = true; say(L, 'home.ring'); }
    },
    prove: ev => (ev.outs || 0) >= 1,
    on: {
      hand(L, a) { if (!L.hand) { L.hand = true; L.idle = 0; sfx('tick'); } },
      hide(L) { L.hid = true; L.idle = 0; },
      // Someone else steady while the first is gone or not following: the walk is with them now.
      steady(L, a) {
        const w = L.who;
        if (a !== w && (!w || !w.alive || w.dying > 0 || w.out || !w.follow)) { L.who = a; L.best = dist2(a, exitPoint()); L.saidHide = L.saidRing = false; }
      },
      out(L) { pass(L, L.def.grade(L)); },
      resettle(L, a) { if (a === L.who) { say(L, 'home.lost'); end(L, 'yield'); } },
    },
    grade: L => (L.hand && L.rung <= 1 ? 3 : L.hand || L.rung <= 1 ? 2 : 1),
    passLine: 'home.pass',
  },
  // L11 · The voice in your ear. After the first one out, at a calm moment: ask Max for hack 1 by its number, then
  // take one offer (Y). His first offer is a free patch-up, offered at once; ignored, it comes once more, then the
  // lesson lets go.
  voice: {
    n: 11, teacher: 'max', ladder: 'place', window: 120,
    steps: [
      { id: 'ask', goal: 'voice.ask', need: 1, help: ['voice.h1', 'voice.h2', 'voice.h3'], spot: 'tick' },
      { id: 'offer', goal: 'voice.offer', need: 1, help: ['voice.oh1', 'voice.oh2', 'voice.oh3'], spot: 'offer' },
    ],
    when: () => G.stage === 4 && (G.freed?.length || 0) >= 1 && G.op.unlocked && !(G.op.down > 0),
    start(L) {
      if (LS.mode === 'prove') { L.watchOnly = true; return; }
      G.op.slack = Math.max(G.op.slack, Math.min(G.op.slackMax, 40));          // the first ask is on him
      say(L, 'voice.intro');
    },
    enter(L) { if (L.step === 1 && !L.watchOnly) { say(L, 'voice.offer.say'); L.offers = 0; L.offerAt = G.t + 2; } },
    update(L) {
      if (L.step === 1 && L.offerAt != null && G.t >= L.offerAt) { L.offerAt = null; if (lessonOffer('patch')) { L.offers++; say(L, 'voice.free'); } }
    },
    prove: ev => (ev.asked || 0) >= 1 && (ev.offerTaken || 0) >= 1,
    on: {
      asked(L, n, ask) {
        if (L.step !== 0) return;
        if (!ask.no || ask.answered) mark(L);
        else if (!ask.locked && !L.watchOnly) { miss(L); say(L, 'voice.noask'); }
      },
      offerTaken(L) { if (L.step === 1) mark(L); },
      offerGone(L, id) {
        if (L.step !== 1 || L.watchOnly || id !== 'patch') return;
        if (L.offers < 2 && lessonOffer('patch')) { L.offers++; say(L, 'voice.again'); } else end(L, 'later');
      },
    },
    grade: L => (L.misses === 0 && L.rung === 0 ? 3 : L.rung <= 1 ? 2 : 1),
    passLine: 'voice.pass',
  },
  // L13 · The count (Control's first head count, src/arc.js). A set piece: nothing extra is staged. Each turn is
  // marked UNSEEN or SEEN; three unseen of the four learns it. It runs on through Max's chair (she may loop a camera).
  count: {
    n: 13, teacher: 'max', street: true, firm: true, always: true, ladder: 'place',
    steps: [{ id: 'hide', goal: 'count.goal', need: 3, spot: null }],
    start(L) { say(L, 'count.intro'); },
    on: {
      pulse(L, seen) { if (seen) miss(L, FLOAT.seen); else mark(L, FLOAT.unseen); },
      count(L) { say(L, 'count.later'); end(L, 'later'); },
    },
    grade: L => (L.misses === 0 ? 3 : 2),
    passLine: 'count.pass',
  },
  // L14 · Max's chair. After meeting him at the console: back in, Tab to be him, look along the street, freeze a
  // camera, stand up in the Hall, back to her. One layer at a time; the card follows into his feed and the Hall.
  chair: {
    n: 14, teacher: 'max', street: true, layers: true, ladder: 'place', window: 300,
    steps: [
      { id: 'in', goal: 'chair.in', need: 1, help: ['chair.h1', 'chair.h2', 'chair.h3'], spot: 'use' },
      { id: 'switch', goal: 'chair.switch', need: 1, help: ['chair.h1', 'chair.h2', 'chair.h3'], spot: 'max' },
      { id: 'pan', goal: 'chair.pan', need: 1, help: ['chair.h1', 'chair.h2', 'chair.h3'] },
      { id: 'cam', goal: 'chair.cam', need: 1, help: ['chair.h1', 'chair.h2', 'chair.h3'], spot: 'hack1' },
      { id: 'stand', goal: 'chair.stand', need: 1, help: ['chair.h1', 'chair.h2', 'chair.h3'], spot: 'leave' },
      { id: 'back', goal: 'chair.back', need: 1, help: ['chair.h1', 'chair.h2', 'chair.h3'], spot: 'swap' },
    ],
    // Started by the meeting's end (metMax); pushed aside or missed (the count on, a walk out, a reload), it comes again
    // at the next calm moment until it is learned, skipped or let go.
    when: () => G.stage === 4 && !!G.story?.metArgus,
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'chair.intro'); },
    enter(L) {
      const s = L.def.steps[L.step].id;
      if (L.watchOnly) { if (s === 'cam' && !CAMS.some(inReach)) next(L); return; }      // (no camera near: nothing to show)
      if (s === 'switch' || s === 'pan' || s === 'stand' || s === 'back') say(L, 'chair.' + s);
      if (s === 'cam') {
        // His first freeze in the chair is free, and there is always one to take (else the step is passed over).
        // (Once a lesson: Tab back and in again does not refill it.)
        if (!L.camGiven) { L.camGiven = true; if (G.hacks) G.hacks.cool.cam = 0; G.op.slack = Math.max(G.op.slack, Math.min(G.op.slackMax, 25)); }
        if (!CAMS.some(inReach)) { say(L, 'chair.nocam'); next(L); return; }
        say(L, 'chair.cam');
      }
    },
    update(L) {
      const s = L.def.steps[L.step].id, me = G.control === 'tick', f = G.watch;
      if (s === 'in') { if (G.realm === 'sim' && !me) mark(L); return; }
      if (s === 'switch') { if (me) mark(L); return; }
      // Back to her before the chair was done: Tab again to pick it up.
      if (!me && s !== 'back') {
        if (s === 'stand') { mark(L); if (LS.active === L) mark(L); return; }       // (straight back is fine too)
        L.step = 1; L.n = 0; L.pan0 = null; L.def.enter(L); return;
      }
      if (s === 'pan') {
        if (!f) { mark(L); return; }                         // (on his feet already: nothing to look along)
        if (!L.pan0) L.pan0 = { x: f.x, y: f.y };
        if (Math.hypot(f.x - L.pan0.x, f.y - L.pan0.y) > 200) mark(L);
        return;
      }
      if (s === 'stand') { if (me && !f) mark(L); return; }
      if (s === 'back' && !me) mark(L);
    },
    prove: ev => ['switchMax', 'hackCam', 'maxUp', 'switchIris'].every(k => ev[k]),
    on: {
      switchNo(L, code) { if (L.def.steps[L.step].id === 'switch') { miss(L); if (code === 'seen') say(L, 'chair.seen'); } },
      hack(L, id) { if (id === 'cam' && L.def.steps[L.step].id === 'cam') mark(L); },
    },
    grade: L => (L.misses === 0 && L.rung === 0 ? 3 : L.rung <= 1 ? 2 : 1),
    passLine: 'chair.pass',
  },
  // L15 · Walk them out, together. The first walk out after meeting Max: his offers come sooner and only the escort
  // ones (MASK, DOOR OUT, SEAM PULL), and a missed one comes once more. Any escort hack on this walk learns it.
  together: {
    n: 15, teacher: 'max', street: true, ladder: 'place', window: 120,     // (its pinned offers hold his others back)
    pin: ['mask', 'exit', 'pull'],
    steps: [{ id: 'help', goal: 'together.goal', need: 1, help: ['together.h1', 'together.h2', 'together.h3'], spot: 'tick' }],
    start(L, ctx) {
      L.who = ctx?.who || null;
      if (LS.mode === 'prove') { L.watchOnly = true; return; }
      if (G.tick) G.tick.offerT = Math.min(G.tick.offerT, 1);
      say(L, 'together.intro');
    },
    prove: ev => (ev.escort || 0) >= 1,
    on: {
      hack(L, id) { if (id === 'mask' || id === 'exit') { say(L, 'together.' + id); mark(L); } },
      pulled(L) { say(L, 'together.pull'); mark(L); },
      offerTaken(L, id) { if (id === 'mask' || id === 'exit') { say(L, 'together.' + id); mark(L); } },
      offerGone(L, id) {
        if (L.watchOnly || L.again || !L.def.pin.includes(id)) return;
        L.again = true; G.tick?.said.delete('offer:' + id); if (G.tick) G.tick.offerT = Math.min(G.tick.offerT, 2);
        say(L, 'together.again');
      },
      // Out without one of his hacks: still a rescue. Nothing is said over the walk out's own news (Batch H).
      out(L) { end(L, 'later', true); },
      resettle(L, a) { if (a === L.who) end(L, 'yield'); },
    },
    grade: L => (L.rung === 0 ? 3 : L.rung <= 1 ? 2 : 1),
    passLine: 'together.pass',
  },

  /* ---- Batch D-3a: the later powers, the set pieces and the micro-lessons (L16-L26, design §4) ---- */

  // L16 · Off the ground (rank 2: the banner names the flying kick only). Two flying kicks landed on a Watcher.
  air: {
    n: 16, teacher: 'ruth', safe: true, ladder: 'fight', window: 240,
    steps: [{ id: 'kick', goal: 'air.goal', need: 2, help: ['air.h1', 'air.h2', 'air.h3'], spot: 'dodge' }],
    when: () => G.stage === 4 && G.rank >= 2,
    start(L) { practise(L); if (!L.watchOnly) say(L, 'air.intro'); },
    update(L, dt) { keepPractice(L, dt); },
    prove: ev => (ev.flykick || 0) >= 2,
    on: {
      landed(L, kind, counter, focus, t) { if (kind === 'flykick' && t?.kind === 'usher') mark(L); },
      // A dodge at its Watcher with no kick out of it: the help climbs (the kick is the strike before she lands).
      dodge(L) { if (!L.watchOnly && foe(L.id) && near(foe(L.id), 120)) L.dodges = (L.dodges || 0) + 1; if (L.dodges > 3 && L.n === 0) { L.dodges = 0; miss(L); } },
    },
    grade: rankGrade,
    passLine: 'air.pass',
  },
  // L17 · Off the wall (rank 2, the next calm moment after the wall kick's own banner). One wall kick.
  wall: {
    n: 17, teacher: 'ruth', ladder: 'place', window: 180,
    steps: [{ id: 'wall', goal: 'wall.goal', need: 1, place: true, help: ['wall.h1', 'wall.h2', 'wall.h3'], spot: 'dodge' }],
    when: () => G.stage === 4 && G.rank >= 2 && over('air') && (G.story?.rank2 | 0) >= 1,
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'wall.intro'); },
    update(L) { if (!L.mark0) { const y = quietYard(); if (y.wall) L.mark0 = { x: y.wall.x, y: y.wall.y, label: 'A WALL TO KICK OFF' }; } },
    prove: ev => (ev.wallKick || 0) >= 1,
    on: { wallKick(L) { mark(L); } },
    grade: rankGrade,
    passLine: 'wall.pass',
  },
  // L18 · Over the traffic (rank 2, after the car vault's banner). One vault over a car; at rung 2 a car is marked.
  traffic: {
    n: 18, teacher: 'ruth', ladder: 'place', window: 180,
    steps: [{ id: 'car', goal: 'traffic.goal', need: 1, place: true, help: ['traffic.h1', 'traffic.h2', 'traffic.h3'] }],
    when: () => G.stage === 4 && G.rank >= 2 && over('wall') && (G.story?.rank2 | 0) >= 2,
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'traffic.intro'); },
    update(L) {
      if (L.rung < 2 || !cars.length) { L.mark0 = null; return; }
      const c = cars.reduce((b, e) => (!b || dist2(e, p()) < dist2(b, p()) ? e : b), null);
      if (!L.mark0 || L.mark0.car !== c) L.mark0 = { x: c.x, y: c.y, label: 'A CAR', car: c }; else { L.mark0.x = c.x; L.mark0.y = c.y; }
    },
    prove: ev => (ev.carVault || 0) >= 1,
    on: { vault(L, on) { if (on && on.len) mark(L); } },
    grade: rankGrade,
    passLine: 'traffic.pass',
  },
  // L19 · Run for the seam (src/arc.js, the first seam run). Max: straight lines, his door, his thumb on the seam when
  // it is nearly shut. A set piece: nothing extra is staged. The grade says whether she used his door or his hold.
  seam: {
    n: 19, teacher: 'max', street: true, firm: true, always: true, ladder: 'place',
    steps: [{ id: 'run', goal: L => (unlocked('door') && !L.slipped ? 'seam.door' : 'seam.goal'), need: 1, fights: true, spot: null }],
    start(L) { say(L, 'seam.intro'); },
    update(L) {
      const b = G.beat;
      if (!b || b.kind !== 'run') { end(L, 'later'); return; }            // (gone some other way: the Warden, a reload)
      if (!L.saidHold && b.left < 14 && !b.held) { L.saidHold = true; say(L, 'seam.hold'); }
    },
    prove: ev => (ev.seams || 0) >= 1,
    on: {
      slip(L) { if (!L.slipped) { L.slipped = true; say(L, 'seam.slip'); } },
      offerTaken(L, id) { if (id === 'seam') L.held = true; },
      seam(L, ok) { if (ok) pass(L, L.slipped || L.held ? 3 : 2); else { say(L, 'seam.later'); end(L, 'later'); } },
    },
    passLine: 'seam.pass',
  },
  // L20 · The ones who shout (act 2, the first Caller). Down it before its call finishes. A call that lands is a miss
  // (Max: too slow) and the lesson waits for the next Caller; none left about, it stands aside until one comes.
  shout: {
    n: 20, teacher: 'ruth', street: true, holds: true, ladder: 'fight',
    steps: [{ id: 'first', goal: 'shout.goal', need: 1, fights: true, help: ['shout.h1', 'shout.h2', 'shout.h3'], spot: 'strike' }],
    start(L, ctx) { L.who = ctx?.who || null; say(L, 'shout.intro'); },
    update(L, dt) { L.none = anyOf('caller') ? 0 : (L.none || 0) + dt; if (L.none > 8) end(L, 'yield'); },
    prove: ev => (ev.callerFirst || 0) >= 1,
    on: {
      beaten(L, u, by) { if (u.variant === 'caller' && by === p()) { if (!(u.calls > 0)) mark(L); else miss(L); } },
      called(L) { miss(L, FLOAT.called); if (!tickSay(line('shout.slow'), { dur: 5, log: true })) say(L, 'shout.slow'); },
    },
    grade: L => (L.misses === 0 ? 3 : L.misses <= 1 ? 2 : 1),
    passLine: 'shout.pass',
  },
  // L21 · Push the coat (rank 3). Two palm strikes landed. Let go too soon: TOO SOON.
  palm: {
    n: 21, teacher: 'ruth', safe: true, ladder: 'fight', window: 240,
    steps: [{ id: 'palm', goal: 'palm.goal', need: 2, help: ['palm.h1', 'palm.h2', 'palm.h3'], spot: 'strike' }],
    when: () => G.stage === 4 && G.rank >= 3,
    start(L) { practise(L); if (!L.watchOnly) say(L, 'palm.intro'); },
    update(L, dt) { keepPractice(L, dt); },
    prove: ev => (ev.palm || 0) >= 2,
    on: {
      landed(L, kind, counter, focus, t) { if (kind === 'palm' && t?.kind === 'usher') mark(L); },
      palmEarly(L) { if (!L.watchOnly) miss(L, FLOAT.soon); },
    },
    grade: rankGrade,
    passLine: 'palm.pass',
  },
  // L22 · Heavy (from act 2, the first Bulwark). Down it with at least one heavy blow on it (a kick, a palm, a counter).
  // Light blows only: TOO LIGHT over it, and the lesson waits for the next one. Max offers STOP TRAFFIC if he has it.
  heavy: {
    n: 22, teacher: 'ruth', street: true, holds: true, ladder: 'fight',
    steps: [{ id: 'heavy', goal: 'heavy.goal', need: 1, fights: true, help: ['heavy.h1', 'heavy.h2', 'heavy.h3'], spot: 'kick' }],
    start(L, ctx) {
      L.who = ctx?.who || null; say(L, 'heavy.intro');
      if (unlocked('traffic') && LS.mode === 'teach') tickSay(line('heavy.traffic'), { dur: 6, log: true, key: 'lesson:traffic', gap: 120 });
    },
    update(L, dt) { L.none = anyOf('bulwark') ? 0 : (L.none || 0) + dt; if (L.none > 8) end(L, 'yield'); },
    prove: ev => (ev.bulwarkHeavy || 0) >= 1,
    on: {
      landed(L, kind, counter, focus, t) {
        if (t?.variant !== 'bulwark' || counter || HEAVY.has(kind)) return;
        if (G.t - (L.lightT ?? -9) > 2 && shown(L)) { L.lightT = G.t; G.floaters.push({ x: t.x, y: t.y, up: 34, owner: t, text: FLOAT.light, t: 0, life: 0.9 }); }
      },
      beaten(L, u, by) { if (u.variant !== 'bulwark' || by !== p()) return; if (u.heavied) mark(L); else { miss(L); say(L, 'heavy.again'); } },
    },
    grade: L => (L.misses === 0 ? 3 : L.misses <= 1 ? 2 : 1),
    passLine: 'heavy.pass',
  },
  // L23 · Hold up a hand (rank 4). Stop with two Watchers near, then two blows on them while they wait. Not enough
  // near: TOO FEW. The four seconds run out first: it waits for the next Stop (forty seconds).
  hand: {
    n: 23, teacher: 'ruth', safe: true, ladder: 'fight', window: 240,
    steps: [
      { id: 'stop', goal: 'hand.goal', need: 1, help: ['hand.h1', 'hand.h2', 'hand.h3'], spot: 'stop' },
      { id: 'hits', goal: () => (stopping() ? 'hand.hits' : 'hand.again'), need: 2, help: ['hand.h1', 'hand.h2', 'hand.h3'], spot: () => (stopping() ? 'strike' : 'stop') },
    ],
    when: () => G.stage === 4 && G.rank >= 4,
    start(L) { practise(L, 2); if (!L.watchOnly) say(L, 'hand.intro'); },
    update(L, dt) { keepPractice(L, dt, 2); if (L.step === 1 && !stopping() && L.n > 0 && L.n < 2) { L.n = 0; miss(L); } },
    prove: ev => (ev.stopHits || 0) >= 2,
    on: {
      stop(L) {
        const by = G.ushers.filter(u => live(u) && !u.leaving && near(u, 220)).length;
        if (L.step === 0) { if (by >= 2) mark(L); else if (!L.watchOnly) { miss(L, FLOAT.few); say(L, 'hand.few'); } }
        else L.n = 0;
      },
      landed(L, kind, counter, focus, t) { if (L.step === 1 && stopping() && t?.kind === 'usher') mark(L); },
      gripBroken(L) { if (L.step === 1 && stopping()) mark(L); },
    },
    grade: rankGrade,
    passLine: 'hand.pass',
  },
  // L24 · Rewrite the notice (the first notice Max can change, after meeting him). Hack four from her keys, near it.
  notice: {
    n: 24, teacher: 'max', ladder: 'place', window: 240,
    steps: [{ id: 'notice', goal: 'notice.goal', need: 1, place: true, help: ['notice.h1', 'notice.h2', 'notice.h3'], spot: 'tick' }],
    when: () => G.stage === 4 && !!G.story?.metArgus && unlocked('notice') && liveNotices().length > 0,
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'notice.intro'); },
    update(L) {
      if (L.t - (L.nT ?? -9) < 1) return;                  // (looked up once a second)
      L.nT = L.t;
      const ns = liveNotices(), at = n => ({ x: n.x ?? n.rx, y: n.y ?? n.ry });
      const n = ns.reduce((b, e) => (!b || dist2(at(e), p()) < dist2(at(b), p()) ? e : b), null);
      L.mark0 = n ? { ...at(n), label: 'THE NOTICE' } : null;
    },
    prove: ev => (ev.notice || 0) >= 1,
    on: {
      hack(L, id) { if (id === 'notice') mark(L); },
      asked(L, n, ask) { if (n === 4 && ask?.no && !ask.locked && !L.watchOnly) { miss(L); say(L, 'notice.far'); } },
    },
    grade: rankGrade,
    passLine: 'notice.pass',
  },
  // L25 · A touch (rank 5). The next wake is instant: that is the lesson. A wake begun while it waits starts it too.
  touch: {
    n: 25, teacher: 'ruth', street: true, ladder: 'place', window: 300,
    steps: [{ id: 'wake', goal: 'touch.goal', need: 1, fights: true, help: ['touch.h1', 'touch.h2', 'touch.h3'], spot: 'use' }],
    when: () => G.stage === 4 && G.rank >= 5,
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'touch.intro'); },
    prove: ev => (ev.touchWakes || 0) >= 1,
    on: { wake(L) { if (G.rank >= 5) mark(L); } },
    grade: L => (L.rung <= 1 ? 3 : 2),
    passLine: 'touch.pass',
  },
  // L26 · Between ticks (the final exam): the Filing, already built in src/climax.js. Not run here: it is graded when
  // the gap opens (by how much of the Filing's own hint ladder it took), and listed with the rest.
  filing: {
    n: 26, teacher: 'ruth', passive: true,
    steps: [{ id: 'gap', goal: 'filing.goal', need: 1, spot: 'focus' }],
  },

  /* ---- micro-lessons: one goal, one line, no Trial ---- */

  // The pistol (the first one taken off a Watcher): one shot. HEARD over her.
  pistol: {
    micro: true, teacher: 'max', street: true, ladder: 'place', window: 120,
    steps: [{ id: 'shoot', goal: 'pistol.goal', need: 1, fights: true, spot: 'shoot' }],
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'pistol.intro'); },
    prove: ev => (ev.shots || 0) >= 1,
    on: { shot(L) { mark(L, FLOAT.heard); } },
    grade: rankGrade,
    passLine: 'pistol.pass',
  },
  // Fighters (the first fighter at the camp): one call.
  fighters: {
    micro: true, teacher: 'ruth', street: true, ladder: 'place', window: 180,
    steps: [{ id: 'call', goal: 'fighters.goal', need: 1, fights: true, spot: 'tick' }],
    when: () => G.stage === 4 && (G.freed || []).some(r => r.role === 'fighter' && !r.idle),
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'fighters.intro'); },
    prove: ev => (ev.fighterCalls || 0) >= 1,
    on: { fighters(L) { mark(L); } },
    grade: rankGrade,
    passLine: 'fighters.pass',
  },
  // The camp (the first time in the Hall with someone freed): the camp screen opened once. Its own screen teaches the
  // rest. Waits while she is out on the street.
  camp: {
    micro: true, teacher: 'ruth', layers: true, hallOnly: true, ladder: 'place', window: 240,
    steps: [{ id: 'open', goal: 'camp.goal', need: 1, spot: 'camp' }],
    when: () => G.stage === 4 && (G.freed?.length || 0) >= 1 && !!G.camp && G.realm === 'real' && G.control === 'wren',
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'camp.intro'); },
    prove: ev => (ev.campOpen || 0) >= 1,
    on: { campOpen(L) { mark(L); } },
    grade: rankGrade,
    passLine: 'camp.pass',
  },
  // Max's book (the first time at his console as him): the book's first lesson passed. Waits while he is not in the
  // Hall, and never pushes another lesson aside.
  scripts: {
    micro: true, teacher: 'max', layers: true, hallOnly: true, ladder: 'place', window: 600,
    steps: [{ id: 'book', goal: 'scripts.goal', need: 1 }],
    start(L) { if (LS.mode === 'prove') { L.watchOnly = true; return; } say(L, 'scripts.intro'); },
    prove: ev => (ev.book || 0) >= 1,
    on: { lesson(L) { mark(L); } },
    grade: rankGrade,
    passLine: 'scripts.pass',
  },
};
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Lessons that start on a story event, not at a calm moment: which event, and when it counts.
// Several may hang on one event: the first not yet over whose test passes is the one. still: whether a lesson that had
// to wait (src/lessons.js trigger, a lesson finishing its last step) can still begin. polite: never pushes another aside.
const STARTS = {
  talk: [{ id: 'listen', ok: a => G.stage === 4 && !!a && !a.bot && !a.kin && !a.chose && !a.awake }],
  wakeStart: [{ id: 'stand', ok: () => G.stage === 4 }, { id: 'touch', ok: () => G.stage === 4 && G.rank >= 5 }],
  countStart: [{ id: 'count', ok: () => G.stage === 4, still: () => G.beat?.kind === 'count' }],
  metMax: [{ id: 'chair', ok: () => G.stage === 4 }],
  // Batch D-3a: the seam run, the first Caller and Bulwark, the first pistol, Max's console.
  seamStart: [{ id: 'seam', ok: () => G.stage === 4, still: () => G.beat?.kind === 'run' }],
  guard: [{ id: 'shout', ok: u => G.stage === 4 && u?.variant === 'caller' && !u.lesson, still: () => anyOf('caller') },
    { id: 'heavy', ok: u => G.stage === 4 && u?.variant === 'bulwark' && !u.lesson, still: () => anyOf('bulwark') }],
  gunTaken: [{ id: 'pistol', ok: () => G.stage === 4 }],
  console: [{ id: 'scripts', ok: readable => G.stage === 4 && readable !== false, polite: true }],
};
const startsOf = id => Object.values(STARTS).flat().find(s => s.id === id);

/* ---------- the runner ---------- */

export const lessonsOn = () => LS.on;
// Max's chair teaches Tab by doing it: the story's Tab tip stays quiet while it runs, or once it is learned or skipped.
export const chairTeaches = () => LS.on && (LS.active?.id === 'chair' || resolved('chair'));
export const resolved = id => !!LS.done[id] || LS.skipped.has(id);
// Met and let go (its window ran out): not taught again unasked. The Lessons page (Batch D-3) offers the replay.
const over = id => resolved(id) || LS.met.has(id);
const shown = L => LS.mode === 'teach' || L.rung >= 2 || !!L.replay;      // (a replay is asked for: always shown)

// The card is up: a lesson running, in the City, while she is herself, and (I've played) only once she has stalled.
// The lesson stands aside for a real fight (Teach me, not a lesson about the street): the card says so, slim, rather
// than vanishing (Batch H review: one such pause, seed 7, lasted 82 s with nothing on screen to say why).
export function cardWaits() {
  const L = LS.active;
  return !!(L && LS.on && LS.mode === 'teach' && shown(L) && L.paused && !L.def.street && !L.replay && G.realm === 'sim' && G.control === 'wren' && !G.dialog && !G.over && !G.stand && realFight())
    ? { teacher: teacherOf(L).toUpperCase(), title: line(L.id + '.title'), n: L.def.n || 0, text: line('any.waits') } : null;
}
export function cardUp() {
  const L = LS.active;
  return !!(L && LS.on && shown(L) && !L.paused && (L.def.layers || (G.realm === 'sim' && G.control === 'wren')) && !G.dialog && !G.over);
}

function say(L, key) {
  const text = fill(L, line(key));
  if (!text) return;
  L.line = { text, t: G.t };
  // To the feed when the card is not there to say it (the card quotes them itself: one place on screen, not two).
  // Max says his over the line, logged (design §3.7: a missed line can be read again).
  if (!shown(L) || cardUp() || (G.dialog && L.def.talk)) return;       // (in a conversation the card carries it)
  if (L.def.teacher === 'max' && G.realm === 'sim' && tickSay(text, { dur: 5, log: true })) return;
  feed(`${teacherOf(L)}: "${text}"`);
}
// gold: lesson guidance (the owner's colours: gold = seams and lesson guidance), drawn GOLD by both renderers. (A flag,
// not a tone: src/ui/callouts.js inChannel wants tone == null.)
function float(text, gold = false) {
  const q = p();
  if (q) G.floaters.push({ x: q.x, y: q.y, up: 40, owner: q, text, t: 0, life: 0.9, ...(gold ? { gold: true } : null) });
}
const near = (u, r) => Math.hypot(u.x - p().x, u.y - p().y) < r;

function mark(L, text) {
  L.n++; L.idle = 0; L.streak++;
  if (text && shown(L)) float(text);
  sfx('tick');
  const s = L.def.steps[L.step];
  if (s.need && L.n >= s.need) next(L);
}
function miss(L, text) {
  L.misses++; L.sm++; L.streak = 0;
  if (text && shown(L)) float(text);
}
// A checklist step: one thing ticked off (true the first time).
function tick(L, item, text) {
  if (L.items[item]) return false;
  L.items[item] = true; L.idle = 0;
  if (text && shown(L)) float(text);
  sfx('tick');
  const s = L.def.steps[L.step];
  if (s.items && s.items.every(k => L.items[k])) next(L);
  return true;
}
function next(L) {
  if (LS.active !== L) return;
  L.top = Math.max(L.top || 0, L.rung);
  L.step++; L.n = 0; L.idle = 0; L.rung = 0; L.sm = 0; L.st = 0; L.rec = null; L.mark0 = null;
  if (L.step >= L.def.steps.length) { pass(L, L.def.grade ? L.def.grade(L) : 2); return; }
  L.def.enter?.(L);
}

function begin(id, ctx = null) {
  const def = DEFS[id];
  if (!def || def.passive || resolved(id) || LS.active) return null;
  const L = { id, def, step: 0, n: 0, misses: 0, sm: 0, streak: 0, idle: 0, rung: 0, t: 0, st: 0, items: {}, line: null, rec: null, who: ctx?.who || null };
  LS.started.push(id);
  // Prove it: already done what it teaches. It passes at once, with a word.
  if (def.prove && def.prove(LS.ev)) {
    LS.done[id] = 3; LS.last = { id, how: 'known', t: G.t, seen: LS.mode === 'teach' };
    if (LS.mode === 'teach') feed(`${TEACHER[def.teacher] || Nm.ruth}: "${line('any.known')}"`);
    checkpoint();
    if (def.next) return begin(def.next);
    return null;
  }
  LS.active = L;
  def.start?.(L, ctx);
  if (LS.active === L && L.step === 0) def.enter?.(L);
  return LS.active;
}
export function startLesson(id, ctx = null) { return LS.on ? begin(id, ctx) : null; }
// A story event wants its lesson now (the first conversation, a wake, the count, the meeting with Max). A lesson that
// only waited for a calm moment stands aside for it (unmet: it comes again at the next calm moment). A gate the story
// has already moved past ends with what she showed; any other firm one (the count) keeps the street, and the newcomer
// waits for its next event.
// A lesson that stands aside must have a way back: a calm moment, or its story event again (a wake, a steady).
const comesBack = id => CALM.includes(id) || HALL.includes(id) || !!startsOf(id) || id === 'together';
// A lesson on its last step is let finish (QA wave 2: Max's tour was pushed aside by the count right at its offer, twice):
// the newcomer waits up to GRACE seconds, then the lesson stands aside as before. Meanwhile it is not paused for the
// set piece that is waiting on it.
const GRACE = 6;
const lastStep = A => A.def.steps.length > 1 && A.step === A.def.steps.length - 1;
export function trigger(id, ctx = null, st = startsOf(id)) {
  if (!LS.on || !DEFS[id] || over(id)) return null;
  const A = LS.active;
  if (A && A.id === id) return A;
  if (A && st?.polite) return null;
  if (A) {
    const q = LS.pending, firm = !!DEFS[id].firm;
    if (A.replay) end(A, 'off');                                  // (a replay gives way to the story at once)
    else if (q && !(firm && q.hold)) {
      // One waiting already. A set piece is never dropped: it takes the place of a lesson that was waiting (a Caller's).
      if (firm && !DEFS[q.id].firm) Object.assign(q, { id, ctx, still: st?.still || null });
      return null;
    }
    else if (A.def.holds && !firm) { LS.pending = { id, ctx, waits: A, hold: true, still: st?.still || null }; return null; }     // (a fight lesson finishes its fight)
    else if (!A.def.firm && comesBack(A.id)) {
      if (lastStep(A) && !A.paused) { LS.pending = { id, ctx, waits: A, until: G.t + GRACE, still: st?.still || null }; A.grace = true; return null; }
      LS.pending = null; end(A, 'yield');
    }
    else if (A.def.gate && ORDER.indexOf(id) > ORDER.indexOf(A.id)) pass(A, 1);
    else return null;
    if (LS.active) return null;                           // (a chain carried on into its next lesson)
  }
  return begin(id, ctx);
}
// The lesson that waited for one on its last step: in once that one is over, or once the grace has run out.
// Only the lesson it waits on is ever pushed aside: one that began some other way meanwhile (a set piece) keeps the
// street, and the waiting one waits on (while its moment lasts). A fight lesson's wait (hold) pushes nobody aside.
function pendingIn() {
  const q = LS.pending;
  if (!q) return;
  if (over(q.id) || (q.still && !q.still())) { LS.pending = null; if (q.waits) q.waits.grace = false; return; }
  const A = LS.active;
  if (A && (A !== q.waits || q.hold || G.t < q.until)) return;
  LS.pending = null;
  if (A) end(A, 'yield');
  begin(q.id, q.ctx);
}

function pass(L, grade) {
  if (L.replay) { replayPass(L, grade); return; }                // (Batch D-3b: a replay only raises the grade)
  LS.done[L.id] = Math.max(1, Math.min(3, grade | 0));
  if (L.def.passLine) say(L, L.def.passLine);
  LS.last = { id: L.id, how: 'pass', grade: LS.done[L.id], t: G.t, seen: shown(L) };
  end(L, 'pass');
  checkpoint();
  if (L.def.next) begin(L.def.next);
}
// how: pass, skip, later (its window ran out, or the story moved on), off
// quiet: the story moved on, or the goal was met another way: it ends without a word (Batch H: "Another time, then."
// straight after Ruth's "Good. It will remember that." read as a scolding for something the player did well).
function end(L, how, quiet = false) {
  if (LS.active !== L) return;
  if (how === 'pass' || how === 'skip' || how === 'later') track('lesson', { id: L.id, result: how === 'later' ? 'fail' : how, replay: !!L.replay });
  LS.active = null; LS.mark = null; G.goHere = null; LS.spot = null; L.grace = false;
  if (PRACTICE.includes(L.id) && !L.replay) LS.practiceT = G.t;
  // Ruth stops where she is, standing (not frozen mid-stride on a walk that no longer runs).
  if (G.oda) { G.oda.path = null; G.oda.moving = false; }
  if (how !== 'pass') LS.last = { id: L.id, how, t: G.t, seen: shown(L) };
  if (how === 'later' && !LS.done[L.id] && !L.replay) { LS.met.add(L.id); checkpoint(); }
  // A word said as it ends (Ruth's "Not your fault", Max's "That is the job") has no card left to be quoted on.
  const closing = !!(L.line && G.t - L.line.t < 0.05 && shown(L) && how !== 'skip' && !quiet);
  if (closing && !(L.def.teacher === 'max' && G.realm === 'sim' && tickSay(L.line.text, { dur: 5, log: true }))) feed(`${teacherOf(L)}: "${L.line.text}"`);
  // Its Watcher goes, unless the next lesson in the chain carries on with it.
  if (!(how === 'pass' && L.def.keepFoe && L.def.next)) for (const u of G.ushers) if (u.lesson && u.lessonOf === L.id) u.leaving = true;
  for (const u of G.ushers) if (u.lesson) { u.lessonSlow = 0; u.lessonHeld = false; }
  // (Its own closing word already said why: "It counted you. Next time get up high." needs no "Another time" after it.)
  if (how === 'later' && shown(L) && !quiet && !closing) feed(`${teacherOf(L)}: "${line('any.later')}"`);
}

// Skip the lesson running now (the fight's chain is skipped whole: the Watcher stays, the story's fight is still hers).
export function skipLesson() {
  const L = LS.active;
  if (!L) return false;
  if (L.replay) { end(L, 'off'); return true; }                   // (leaving a replay marks nothing)
  const chain = FIGHT.includes(L.id) ? FIGHT.slice(FIGHT.indexOf(L.id)) : [L.id];
  for (const id of chain) if (!LS.done[id]) LS.skipped.add(id);
  feed(`${teacherOf(L)}: "${line('any.skip')}"`);
  end(L, 'skip');
  checkpoint();
  return true;
}
// The pause menu's rows while a lesson runs (src/ui/menu.js): the skip, on every device. (No wider dodge window is
// offered mid-lesson any more, owner 2026-12-28: no easy mode. Settings › PLAY keeps Timing assist, off by default.)
export function lessonRows() {
  const L = LS.active;
  // (I've played: no row while nothing is on screen to skip.)
  if (!LS.on || !L || !shown(L)) return [];
  return [{ name: 'Skip this lesson', note: `${teacherOf(L)}: ${line(L.id + '.title')}`, go: skipLesson }];
}

// The third rung of a dodge step (where the wider gap used to be offered): a demonstration of when to press it. Each
// time a lesson Watcher's blow at her enters the late-dodge window (src/player.js lateWindow: the very test that
// judges a dodge late, so in range and not frozen by a Stop), a gold NOW over her and a pip, once a blow, at the
// blow's own speed: nothing is slowed or widened by it.
function showNow(L) {
  const s = L.def.steps[L.step], q = p();
  if (!L.demo || !s?.assist || !q || !shown(L)) return;
  for (const u of G.ushers) {
    if (!u.lesson || !u.atk) continue;
    if (u.atk.phase !== 'windup') { u.nowCalled = false; continue; }
    if (u.nowCalled || !lateWindow(u, q)) continue;
    u.nowCalled = true; L.nows = (L.nows | 0) + 1;
    float(FLOAT.now, true); try { sfx('pip'); } catch (e) { /* no sound yet */ }
  }
}
// Climb the ladder: a rung on idle time or misses, whichever comes first.
function ladder(L) {
  const s = L.def.steps[L.step], lad = LADDER[s.ladder || L.def.ladder] || LADDER.place;
  let want = 0;
  for (let r = 0; r < 3; r++) if (L.idle >= lad.idle[r] || L.sm >= lad.miss[r]) want = r + 1;
  while (L.rung < want) {
    L.rung++;
    const h = s.help?.[L.rung - 1];
    if (h) say(L, typeof h === 'function' ? h(L) : h);
    if (L.rung === 1 && shown(L)) sfx('pip');
    if (L.rung >= 2) for (const u of G.ushers) if (u.lesson) u.lessonSlow = 0.35;      // Ruth slows it
    if (L.rung === 3 && s.assist) L.demo = true;            // she calls the moment: NOW, at the blow's own speed (showNow)
  }
}

// Calm enough for a lesson to begin: nothing hunting her, no scene, no set piece, nobody on her hands.
function calm() {
  const q = p();
  if (LS.busy) return false;                                     // (a Trial or a replay is on: src/mastery.js)
  if (!q || G.realm !== 'sim' || G.control !== 'wren' || q.away || q.auto || q.ko > 0 || q.channel) return false;
  if (G.dialog || G.fade || G.stand || G.beat || G.registrar || G.over || realFight()) return false;
  if (G.banner && G.t - G.banner.t0 < 6) return false;
  if (G.residents.some(r => r.follow && !r.out)) return false;
  return !G.ushers.some(u => live(u) && !u.leaving && Math.hypot(u.x - q.x, u.y - q.y) < 420);
}

// The lessons that wait for a calm moment, in the order they are offered.
// (Batch D-3a: the rank powers in their order, then Max's notice and the fighters.)
const CALM = ['walls', 'voice', 'chair', 'focus', 'air', 'wall', 'traffic', 'palm', 'hand', 'touch', 'notice', 'fighters'];
// The lessons that wait for a quiet moment in the Hall (Iris logged out, nothing open).
const HALL = ['camp'];
// The lessons that send practice Watchers are spaced out: never one straight after another (a save owing several
// rank lessons would otherwise send fight after fight).
const PRACTICE = ['air', 'palm', 'hand'], PRACTICE_GAP = 30;
let calmT = 0, hallT = 0, scanT = 0;
export function updateLessons(dt) {
  step4Clock();
  if (!LS.on || !G.player) return;
  pendingIn();
  const L = LS.active;
  if (!L) {
    LS.holdT = 0; LS.spot = null;
    calmT = calm() ? calmT + dt : 0;
    hallT = G.realm === 'real' && G.control === 'wren' && !G.dialog && !G.fade && !G.menu && !G.over && !G.code ? hallT + dt : 0;
    if (hallT >= 2) for (const id of HALL) { const d = DEFS[id]; if (!over(id) && d.when && d.when()) { hallT = 0; begin(id); return; } }
    if (calmT < 5) return;
    if ((scanT -= dt) > 0) return;                       // (looked over twice a second, not every frame)
    scanT = 0.5;
    for (const id of CALM) {
      const d = DEFS[id];
      if (PRACTICE.includes(id) && G.t - LS.practiceT < PRACTICE_GAP) continue;
      if (!over(id) && d.when && d.when()) { calmT = 0; begin(id); break; }
    }
    return;
  }
  // The fight's chain belongs to step 3: once the story has moved on, what was not learned stays unlearned (and the
  // Watcher beaten counts as the answer).
  // Any other lesson ends when its moment has gone (Focus is for step 4: the story moved on without it).
  // Either way it ends without a word: the story has its own (Batch H).
  if (!L.replay && !FIGHT.includes(L.id) && G.stage !== 4) { end(L, 'later', true); return; }      // (a replay is not tied to a step)
  if (!L.replay && FIGHT.includes(L.id) && G.stage !== 3) { if (!LS.skipped.has('answer')) LS.done.answer = Math.max(LS.done.answer || 0, 1); end(L, 'later', true); checkpoint(); return; }
  // A set piece, a conversation or a defence takes the street: the lesson waits (its card too).
  // (I've played shows no card, so its watching goes on through them: a real fight is where it sees her moves.)
  // A real Watcher on her pauses it too: its own Watcher stands off (circling, no blows) until the real one is dealt with.
  // That holds for Ruth's fight in step 3 as well (Batch E QA: the gate lessons fought on under a real Watcher).
  // The lessons about the street itself (a conversation, a wake and its defence, a walk out, the count, Max's chair)
  // are made of those moments: they run on through them. The count runs on through everything (Max may loop a camera).
  const real = !L.def.street && LS.mode === 'teach' && realFight();
  L.paused = pausedNow(L, real);
  // Held every paused frame (not only the first): src/mind/fight.js guardMelee checks lessonHeld before any tactic, so
  // nothing in the fight mind (Focus, a flank, a rethink) can clear the hold and let it strike.
  holdOwn(L, real);
  // A Hall lesson (the camp, Max's book) out of the Hall stands aside: it comes back there, and the street's own
  // lessons are not held up behind it (review: the camp kept the slot for good once she logged back in).
  if (L.paused && L.def.hallOnly && !inHall() && !L.replay) { end(L, 'yield'); return; }
  if (L.paused) { LS.mark = null; G.goHere = null; LS.holdT = 0; LS.holdArm = false; LS.spot = null; return; }
  // Skip: Backspace held a second (keys; only with the card up). The pad and glass skip from the pause menu.
  // The hold counts only from a press made here, with the card up: a Backspace that closed the pause menu (or a
  // field) and is still held is not a skip.
  if (!down('Backspace')) LS.holdArm = false; else if (hit('Backspace') && cardUp()) LS.holdArm = true;
  LS.holdT = cardUp() && LS.holdArm && down('Backspace') ? LS.holdT + dt : 0;
  if (LS.holdT >= 1) { LS.holdT = 0; skipLesson(); return; }
  L.t += dt; L.st += dt; L.idle += dt;
  if (cardUp()) LS.cardShownT += dt;
  ladder(L);
  showNow(L);
  // Ruth's slow holds for a Watcher stepping out after the help came (rung 2 and up).
  if (L.rung >= 2) for (const u of G.ushers) if (u.lesson && !u.lessonSlow) u.lessonSlow = 0.35;
  L.def.update?.(L, dt);
  if (LS.active !== L) return;
  if (L.def.window && L.t > L.def.window * (LS.mode === 'prove' ? 3 : 1)) { end(L, 'later'); return; }
  // The gold "go here": at once for a step about a place to walk to, else from the first rung.
  const s = L.def.steps[L.step];
  const at = L.mark0 && (s.id === 'walk' || (s.place && L.rung >= 1)) ? L.mark0 : null;
  LS.mark = at; G.goHere = at;
  // On glass, the button this step is about pulses (src/touch.js reads LS.spot; design §3.6).
  const sp = typeof s.spot === 'function' ? s.spot(L) : s.spot;
  LS.spot = cardUp() && device.kind === 'touch' && sp ? sp : null;
  // Ruth walks where she is going.
  const o = G.oda;
  if (o && o.path) { if (followPath(o, dt, 78)) o.path = null; o.moving = !!o.path; }
}

function pausedNow(L, real = !L.def.street && LS.mode === 'teach' && realFight()) {
  const st = L.def.street, away = G.realm !== 'sim' || G.control !== 'wren';
  // (On its last step with a set piece waiting on it, the set piece does not pause it: trigger's grace.)
  return !L.def.always && !!((G.dialog && !L.def.talk) || G.fade || (away && !L.def.layers) || (L.def.hallOnly && !inHall()) || real ||
    (!st && LS.mode === 'teach' && (G.stand || (G.beat && !L.grace) || (G.registrar && !G.wardenWait))));
}

// A lesson's own Watcher stands off while a real fight is on; let go the moment it is over.
function holdOwn(L, on) {
  const fight = FIGHT.includes(L.id);
  for (const u of G.ushers) {
    // (Ruth's fight carries its Watcher from one lesson to the next, and the story's retry has no lesson of its own.)
    if (!u.lesson || !(u.lessonOf === L.id || (fight && (u.lessonOf == null || FIGHT.includes(u.lessonOf)))) || !u.alive || u.dying) continue;
    if (!on) { u.lessonHeld = false; continue; }
    u.lessonHeld = true;
    if (u.atk.phase === 'windup') { u.atk.phase = 'idle'; u.atk.t = 0; }
    u.hold = Math.max(u.hold || 0, 0.4);
  }
}

/* ---------- the events ---------- */

function on(name, ...a) {
  if (!LS.on) return;
  // (Asked now, not as of the last frame: a menu row closes the conversation and acts in the same moment, so the
  // hand taken, the doorway or the wake would otherwise land on a lesson still marked paused for it: QA d2e2.)
  const L = LS.active, h = L && !(L.paused && pausedNow(L)) && L.def.on?.[name];
  if (h) h(L, ...a);
}
const count = (k, n = 1) => { LS.ev[k] = (LS.ev[k] || 0) + n; };
let wired = false;
export function initLessons() {
  Object.assign(LS, { on: false, mode: 'teach', done: {}, active: null, ev: {}, cardShownT: 0, mark: null, last: null, holdT: 0, holdArm: false, started: [], spot: null, pending: null, stopT: -99, practiceT: -1e9 });
  LS.skipped = new Set(); LS.met = new Set();
  G.lessons = LS; calmT = 0; hallT = 0; scanT = 0; step4T = 0; step4At = -1;
  G.on.lessonRows = lessonRows; G.on.lessonCard = cardUp; G.on.talkLesson = talkLesson; G.on.offerPin = offerPin;
  if (wired) return;
  wired = true;
  listen('dodge', late => { if (LS.on) { count('dodges'); on('dodge', late); } });
  listen('perfect', () => { if (LS.on) { count('late'); on('perfect'); } });
  listen('landed', (kind, counter, focus, t) => {
    if (!LS.on) return;
    if (counter) count('counter'); if (focus) count('focusHits');
    // Batch D-3a: the later powers, shown in any fight (I've played passes on these).
    if (t?.kind === 'usher') {
      if (kind === 'flykick') count('flykick');
      if (kind === 'palm') count('palm');
      if (stopping()) count('stopHits');
      if (t.variant === 'bulwark' && (counter || HEAVY.has(kind))) t.heavied = true;
    }
    on('landed', kind, counter, focus, t);
  });
  listen('focus', (v, why) => { if (!LS.on) return; if (v) count('focusOn'); else if (!why) count('focusOff'); on('focus', v, why); });
  for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) listen(k, (...a) => { if (LS.on) { count(k); if (k === 'vault' && a[0]?.len) count('carVault'); on(k, ...a); } });
  listen('climbOff', () => on('climbOff'));
  listen('hurt', by => on('hurt', by));
  listen('guardDown', (u, by) => {
    if (!LS.on) return;
    const L = LS.active;
    // Beaten before it was read (Teach me, the first time): Ruth sends one more (src/story.js stage 3 retries).
    if (L && (L.id === 'shoulder' || L.id === 'gap') && u.lesson && by === p() && !fightDone()) say(L, 'answer.again');
    if (u.variant === 'caller' && by === p() && !(u.calls > 0)) count('callerFirst');
    if (u.variant === 'bulwark' && u.heavied) count('bulwarkHeavy');
    on('beaten', u, by);
  });
  // Batch D-2: the people and Max. Each counts for "prove it", is heard by the lesson running, and may start one.
  const ev = (name, k, also) => listen(name, (...a) => {
    if (!LS.on) return;
    if (k) count(k);
    if (also) also(...a);
    on(name, ...a);
    const st = (STARTS[name] || []).find(s => !over(s.id) && s.ok(a[0]));
    if (st) trigger(st.id, { who: a[0] }, st);
  });
  ev('talk'); ev('shut'); ev('wakeOff'); ev('grab'); ev('gripBroken'); ev('hide'); ev('switchNo');
  // Batch D-3a: the later powers, the set pieces, the micro-lessons.
  ev('wallKick', 'wallKick'); ev('palmEarly'); ev('stop', 'stops', () => { LS.stopT = G.t; }); ev('shot', 'shots'); ev('called'); ev('slip', 'slips');
  ev('guard'); ev('seamStart'); ev('gunTaken'); ev('console');
  ev('seam', null, ok => { if (ok) count('seams'); });
  ev('fighters', 'fighterCalls'); ev('campOpen', 'campOpen'); ev('lesson', 'book');
  // The Filing (src/climax.js) is the final exam: graded by how much of its own hint ladder it took, never run here.
  listen('gap', cue => {
    if (!LS.on || LS.done.filing) return;
    LS.done.filing = cue >= 2 ? 1 : cue >= 1 ? 2 : 3;
    LS.last = { id: 'filing', how: 'pass', grade: LS.done.filing, t: G.t, seen: false };      // (the gap has its own banner)
    checkpoint();
  });
  ev('argued', null, (a, ok) => { if (!ok) count('missed'); });
  ev('doubt', null, (a, n) => { if (n >= 3) count('convinced'); });
  ev('wakeStart'); ev('wake', 'wakes', () => { if (G.rank >= 5) count('touchWakes'); }); ev('hand', 'hands');
  ev('resettle', 'lost');
  ev('asked', null, (n, ask) => { if (ask && (!ask.no || ask.answered)) count('asked'); });
  ev('offerTaken', 'offerTaken', id => { if (id === 'mask' || id === 'exit') count('escort'); });
  ev('offerGone'); ev('countStart'); ev('pulse', null, seen => { if (!seen) count('unseen'); });
  ev('count'); ev('metMax');
  ev('switch', null, side => count(side === 'max' ? 'switchMax' : 'switchIris'));
  ev('maxUp', 'maxUp');
  ev('hack', null, id => { if (id === 'cam') count('hackCam'); if (id === 'mask' || id === 'exit') count('escort'); if (id === 'notice') count('notice'); });
  ev('pulled', 'escort');
  // Steady and out end one lesson and may start the next: the walk home first, then (after meeting Max) the walk
  // out together.
  listen('steady', a => {
    if (!LS.on) return;
    count('steadies'); on('steady', a);
    if (G.stage !== 4) return;
    if (!over('home')) trigger('home', { who: a });
    else if (G.story?.metArgus) trigger('together', { who: a });
  });
  listen('out', a => { if (LS.on) { count('outs'); on('out', a); } });
}
// The escort offers come first while the walk out together is on (src/tick.js scanOffers).
export const offerPin = () => (LS.on && LS.active && !LS.active.paused && !LS.active.watchOnly && LS.active.def.pin) || null;

// Inside a conversation (src/persuade.js): Ruth's line on the card, the way in to work on next lit, and the row to
// try marked in gold. The right argument is only marked at the top rung (design L8: by hold first, then the answer).
// kind: 'menu' (the sleeper's card), 'case' (the four lines; rows are the case's rows, in the options' order), 'dazed'
// (someone woken, on the way out).
export function talkLesson(a, kind, rows = null) {
  const L = LS.active, d = G.dialog;
  if (!LS.on || !L || !d || L.paused || !shown(L) || !d.options) return;
  const mark = test => { const o = d.options.find(o => !o.disabled && test(o)); if (o) o.lesson = true; return !!o; };
  if (L.id === 'listen' && (kind === 'menu' || kind === 'case') && d.card) {
    if (!L.who || L.who.out || L.who.awake) L.who = a;
    ladder(L);                                              // (a missed line climbs it at once: the street is still)
    const want = !a.argued ? 0 : !a.shown ? 1 : 2;
    let key = ['listen.words', 'listen.proof', 'listen.trust'][want];
    if (kind === 'case') {
      key = L.rung >= 3 ? 'listen.h3' : L.rung >= 2 ? 'listen.hold.' + (a.hold || 'comfort') : L.rung >= 1 ? 'listen.h1' : 'listen.words';
      if (L.rung >= 3 && rows) { const i = rows.findIndex(r => r.kind === 'strong' && !r.missed); if (i >= 0 && d.options[i]) d.options[i].lesson = true; }
    } else if (want === 0) mark(o => /^Make your case/.test(o.label)) || (key = 'listen.trust');
    else if (want === 1) mark(o => /^(Point at it|Walk with me|Challenge|Stand her|Walk her)/.test(o.label)) || mark(o => /^Chat|coins|coffee/i.test(o.label));
    else mark(o => /^Chat|coins|coffee/i.test(o.label));
    if (kind === 'menu' && want === 0 && !d.options.some(o => o.lesson)) mark(o => /^Chat|coins|coffee/i.test(o.label));
    d.card.lesson = { who: teacherOf(L).toUpperCase(), text: fill({ who: a }, line(key)), slot: kind === 'case' ? 0 : key === 'listen.trust' ? 2 : want };
    return;
  }
  if (L.id === 'home' && kind === 'dazed') {
    const hunted = G.ushers.some(u => u.target === a && u.alive && !u.leaving);
    if (hunted && mark(o => /^Hide here/.test(o.label))) return;
    mark(o => /^(Hold their hand|Take his hand)/.test(o.label));
  }
}

/* ---------- the story's hooks ---------- */

// New Game: "Teach me as I go" (teach) or "I've played games like this" (prove).
export function startLessons(mode = 'teach') {
  initLessons();
  LS.on = true; LS.mode = mode === 'prove' ? 'prove' : 'teach';
  if (G.story) G.story.lm = LS.mode === 'prove' ? 'p' : 't';
  if (G.stage === 3 && !G.dialog) beginFight();
}
// Step 3, after Ruth's speech: the lessons take the fight (true), or the story spawns its Watcher as before (false).
export function beginFight() {
  if (!LS.on) return false;
  const id = FIGHT.find(k => !resolved(k));
  if (!id) return false;
  const ok = !!begin(id) || !!foe();
  if (LS.mode === 'teach') G.objective = fightGoal() || `${poss(Nm.ruth)} lesson: beat the ${Nm.watcher}`;
  return ok;
}
// Step 3 in Teach me: the objective is the lesson's own step, word for word, so the two never disagree (Batch H: the
// objective changed three times in a second and a half while the card said "Follow Ruth round behind the clock tower").
export function fightGoal() {
  const L = LS.active;
  if (!LS.on || LS.mode !== 'teach' || !L || !FIGHT.includes(L.id) || L.replay) return null;
  const s = L.def.steps[L.step], g = typeof s.goal === 'function' ? s.goal(L) : s.goal;
  return fill(L, line(g)) || null;
}
// Teach me, with Ruth's fight still to come: the story leaves step 3's objective to the lesson.
export const teachesFight = () => LS.on && LS.mode === 'teach' && !FIGHT.every(resolved);
// Ruth's fight is behind her, learned or skipped (the street's tips for it stay quiet: src/story.js updateTips).
export const fightResolved = () => LS.on && FIGHT.every(resolved);
// The story's step-3 exit waits for this: a Watcher beaten (G.usherKills) and, in "Teach me", read first. Never more
// than one extra Watcher: the second one beaten always opens it.
export function fightDone() {
  if (!LS.on || LS.mode === 'prove' || G.usherKills >= 2) return true;
  if (LS.active && LS.active.id === 'answer') return true;
  return FIGHT.slice(0, 2).every(resolved);
}
// Hold the step-3 Watcher back while Iris follows Ruth round to the yard.
export const holdSpawn = () => !!(LS.on && LS.active?.id === 'shoulder' && LS.active.step === 0);
// A knockout costs nothing while a lesson that holds her line is running.
// Only her own lesson's Watcher, while the lesson runs for real: not paused, not just watching (I've played), and
// never a real Watcher, a set piece or the Warden (f is whoever put her down: src/agents.js).
// A lesson's fight on: the card up and its Watcher on her (src/story.js findHint keeps E for the lesson then).
export const lessonFight = () => cardUp() && G.ushers.some(u => u.lesson && u.target === p() && live(u) && !u.leaving);
export function lessonSafe(f) {
  const L = LS.active;
  return !!(LS.on && L && L.def.safe && !L.paused && !L.watchOnly && G.realm === 'sim' && (!f || f.lesson));
}
export function lessonKO() {
  const L = LS.active;
  if (!L) return KO_STAND;
  say(L, 'any.ko');
  for (const u of G.ushers) if (u.lesson && u.target === p()) { u.atk.phase = 'idle'; u.atk.t = 0; u.hold = Math.max(u.hold || 0, 2.5); }
  return KO_STAND;
}

/* ---------- saving ---------- */

// The mode, then one character per lesson in ORDER: 0 not met, 1-3 passed with that grade, s skipped, m met and let go.
export function lessonsWord() {
  if (!LS.on) return '';
  let s = LS.mode === 'prove' ? 'P' : 'T';
  for (const id of ORDER) s += LS.skipped.has(id) ? 's' : LS.done[id] ? String(LS.done[id]) : LS.met.has(id) ? 'm' : '0';
  return s.replace(/0+$/, '');
}
export const cleanLessons = v => (typeof v === 'string' && /^[TP][0-3sm]{0,40}$/.test(v) ? v : null);
// Continue: lessons back as saved. A save from before lessons is read for what it proves (lessons-design §5.3).
export function lessonsBack(save) {
  initLessons();
  const word = cleanLessons(save?.ls), st = save?.story || {};
  LS.on = true;
  LS.mode = word ? (word[0] === 'P' ? 'prove' : 'teach') : st.lm === 'p' ? 'prove' : 'teach';
  if (word) [...word.slice(1)].forEach((c, i) => { const id = ORDER[i]; if (!id) return; if (c === 's') LS.skipped.add(id); else if (c === 'm') LS.met.add(id); else if (+c > 0) LS.done[id] = +c; });
  else if (save) {
    const stage = save.stage | 0, tips = save.tips || [];
    if (stage >= 3) for (const id of ['afternoon', 'clues', 'hum', 'legs']) LS.done[id] = 2;
    if (stage >= 4) for (const id of FIGHT) LS.done[id] = 2;
    if (stage >= 4 && (tips.includes('walls') || (save.freed || []).length >= 1)) LS.done.walls = 2;
    if ((save.rank | 0) >= 1) LS.skipped.add('focus');                           // the power works; a replay is offered later
    // The people and Max (Batch D-2): someone out proves the conversation, the wake and the walk, and Max's tour; a
    // second out means the count has been; the meeting proves his chair, and a walk out after it his escort hacks.
    const freed = (save.freed || []).length, metMax = !!st.metArgus || stage >= 5;
    if (stage >= 5 || (stage >= 4 && freed >= 1)) for (const id of ['listen', 'stand', 'home', 'voice']) LS.done[id] = 2;
    if (stage >= 5 || freed >= 2) LS.done.count = 2;
    if (metMax) LS.done.chair = 2;
    if (stage >= 5 || (metMax && freed >= 2)) LS.done.together = 2;
    // The later powers (Batch D-3a): each rank's power works, so its lesson is marked skipped (a replay is offered).
    const rank = save.rank | 0;
    for (const [id, r] of [['air', 2], ['wall', 2], ['traffic', 2], ['palm', 3], ['hand', 4], ['touch', 5]]) if (rank >= r) LS.skipped.add(id);
  }
  if (st.filed && !LS.done.filing) LS.done.filing = 2;                         // the Filing already passed (any save)
  if (G.story) G.story.lm = LS.mode === 'prove' ? 'p' : 't';
  if (G.stage === 3) beginFight();                                                // a step that is a fight starts over
}

/* ---------- the Quiet Yard ---------- */

// Behind the clock tower, where the old attendant's line came in: a stretch of pavement against a low building, a
// tick out of Control's sight. Chosen by search on each city (layouts vary), with the plaza as the fallback.
let yardAt = null, yardKey = '';
export function quietYard() {
  const t = plaza.tower, key = cityStamp() + ':' + buildings.length + ':' + t.x + ':' + t.y;
  if (yardAt && yardKey === key) return yardAt;
  yardKey = key;
  let best = null, bs = Infinity;
  for (const b of buildings) {
    const cx = b.x + b.pw / 2, cy = b.y + b.ph / 2;
    if (Math.hypot(cx - t.x, cy - t.y) > 620) continue;
    // Points along each face, a little out from it.
    const faces = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const [fx, fy] of faces) {
      for (let k = 0.2; k <= 0.8; k += 0.2) {
        const wx = fx ? (fx < 0 ? b.x : b.x + b.pw) : b.x + b.pw * k, wy = fy ? (fy < 0 ? b.y : b.y + b.ph) : b.y + b.ph * k;
        const x = wx + fx * 26, y = wy + fy * 26;
        if (!walkPx(x, y) || !roomAt(x, y, 10)) continue;
        const tile = tileAt(Math.floor(x / T), Math.floor(y / T));
        const behind = tileAt(Math.floor((wx - fx * 6) / T), Math.floor((wy - fy * 6) / T)) === BUILD;
        if (!behind) continue;
        const d = Math.hypot(x - t.x, y - t.y);
        if (d < TOWER_HALF + 60) continue;
        // Out of the traffic: every road tile within two of it counts against it (a yard, not a kerb by a junction).
        let roads = 0;
        for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (tileAt(Math.floor(x / T) + i, Math.floor(y / T) + j) === ROAD) roads++;
        const s = Math.abs(d - 240) * 0.5 + roads * 45 + (tile === ROAD ? 300 : 0) + (b.roofHeight > 3 ? 60 : 0) + (y < t.y ? 0 : 40);      // behind: north of the tower
        if (s < bs) { bs = s; best = { x, y, wall: { x: wx + fx * 10, y: wy + fy * 10 }, b }; }
      }
    }
  }
  if (!best) best = { x: t.x + TOWER_HALF + 50, y: t.y, wall: null, fallback: true };
  best.ruth = { x: best.x + (best.wall ? (best.x - best.wall.x) * 1.4 : 30), y: best.y + (best.wall ? (best.y - best.wall.y) * 1.4 : 0) };
  if (!walkPx(best.ruth.x, best.ruth.y)) best.ruth = { x: best.x, y: best.y };
  yardAt = best;
  return best;
}
// Ruth walks to a place (along the streets), or appears there if there is no way.
function ruthTo(at) {
  const o = G.oda;
  if (!o || !at) return;
  o.hidden = false;
  const path = findPath(o.x, o.y, at.x, at.y, true);
  if (path && path.length) o.path = path; else { o.x = at.x; o.y = at.y; o.path = null; }
}

/* ---------- for the card (src/ui/lesson.js) ---------- */

// A line said as a banner came up (or under one) is timed from the banner's end: the card was waiting, not showing it.
const lineFrom = ln => (G.banner && ln.t >= G.banner.t0 - 0.5 && ln.t < G.banner.t0 + lifeB() ? Math.max(ln.t, G.banner.t0 + lifeB()) : ln.t);

// A story banner is up (src/ui/notices.js announce shows one for BANNER_LIFE seconds): the card waits under it.
// (Two teaching banners folded into one card stay up longer: src/banners.js FOLD_LIFE.)
const lifeB = () => (G.banner && G.banner.life) || 6;
export const bannerUp = () => !!(G.banner && G.t - G.banner.t0 < lifeB());
export function cardState() {
  const L = LS.active;
  if (!L) return null;
  const s = L.def.steps[L.step];
  const g = typeof s.goal === 'function' ? s.goal(L) : s.goal;
  const goal = fill(L, line(g));
  const [have, need] = L.def.tally ? L.def.tally(L) : s.items ? [s.items.filter(k => L.items[k]).length, s.items.length] : [L.n, s.need || 1];
  return {
    id: L.id, n: L.def.n || 0, micro: !!L.def.micro, teacher: teacherOf(L).toUpperCase(), title: line(L.id + '.title'),
    goal, have, need, quiet: quietNow(L, s),
    items: s.items ? s.items.map(k => ({ text: line(L.id + '.' + k), done: !!L.items[k] })) : null,
    // (A step whose first word is its goal, as in Max's chair, is not quoted back under itself.)
    line: L.line && G.t - lineFrom(L.line) < 7 && L.line.text !== goal ? L.line.text : '', age: L.t, rung: L.rung, steps: L.def.steps.length, step: L.step,
  };
}
// A lesson about the street (a conversation, Max's chair, the count) while a real Watcher is on her: the card folds to
// its head and the chalk tally (design §3.8), so the fight is what she reads (QA wave 2: "Press Tab when nobody is on
// you" with two Watchers on Iris). A step that is about the fight itself (a stand, a Caller, a Bulwark) keeps its line.
function quietNow(L, s = L.def.steps[L.step]) {
  return !!(L.def.street && !s.fights && G.control === 'wren' && !G.watch && G.realm === 'sim' && realFight());
}
// What just happened, for a moment after a lesson ends (the card says LEARNED, or SKIPPED, with the chalk grade).
export function lastWord() {
  const l = LS.last;
  // (I've played: nothing flashes up for a lesson whose card never came up: design §3.5.)
  if (!l || !l.seen || G.t - l.t > 3.2 || l.how === 'later' || l.how === 'off' || l.how === 'yield') return null;
  return { title: line(l.id + '.title'), how: l.how, grade: l.grade || (l.how === 'known' ? 3 : 0), age: G.t - l.t };
}

/* ---------- for the Lessons page (Batch D-3b) ---------- */

// Every lesson there is a definition for, in save order, with what the page needs to list it: its number (none for a
// micro-lesson), title, teacher, whether it is a gate, where she is with it and its chalk grade (one to three marks).
export function lessonTable() {
  return ORDER.filter(id => DEFS[id]).map(id => {
    const d = DEFS[id];
    return {
      id, n: d.n || null, micro: !!d.micro, title: line(id + '.title'), teacher: d.teacher, teacherName: TEACHER[d.teacher] || Nm.ruth,
      gate: !!d.gate, passive: !!d.passive, state: LS.skipped.has(id) ? 'skipped' : LS.done[id] ? 'done' : LS.met.has(id) ? 'met' : 'unmet',
      grade: LS.done[id] || 0, marks: 3,
    };
  });
}

/* ---------- Batch D-3b: replays (src/mastery.js runs them; src/trials.js says how each lesson is replayed) ---------- */

// Begin a lesson again from the Lessons page, learned, skipped or let go. It runs as itself, from `step`, but marks
// nothing but its grade: pass raises LS.done (never lowers it); leaving or a lapse marks nothing. Its start runs as in
// Teach me and blind to what she has shown before (a replay is done again, not proved).
export function replayBegin(id, step = 0) {
  const def = DEFS[id];
  if (!LS.on || !def || LS.active) return null;
  const L = { id, def, step: 0, n: 0, misses: 0, sm: 0, streak: 0, idle: 0, rung: 0, t: 0, st: 0, items: {}, line: null, rec: null, who: null, replay: true };
  LS.active = L;
  const mode = LS.mode, ev = LS.ev;
  LS.mode = 'teach'; LS.ev = {};
  try {
    if (step > 0) { L.yard = quietYard(); L.step = Math.min(step, def.steps.length - 1); def.enter?.(L); }
    else { def.start?.(L, null); if (LS.active === L && L.step === 0) def.enter?.(L); }
  } finally { LS.mode = mode; LS.ev = ev; }
  return LS.active === L ? L : null;
}
function replayPass(L, grade) {
  const g = Math.max(1, Math.min(3, grade | 0));
  LS.done[L.id] = Math.max(LS.done[L.id] || 0, g);
  LS.skipped.delete(L.id); LS.met.delete(L.id);                  // done again: learned now (the power was hers already)
  if (L.def.passLine) say(L, L.def.passLine);
  LS.last = { id: L.id, how: 'pass', grade: g, t: G.t, seen: true };
  end(L, 'pass');
  checkpoint();
}
// The replay running now is called off (the story wants the street, or she left): nothing is marked.
export function endReplay(how = 'off') { const L = LS.active; if (!L || !L.replay) return false; end(L, how); return true; }
export const replaying = () => !!LS.active?.replay;

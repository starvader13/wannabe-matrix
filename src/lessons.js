// The lessons (run9/story/lessons-design.md, Batch D-1): Ruth counts Iris's moves in chalk, in the real City, just
// before each skill is first needed. This module is the runner and nothing else: no drawing (src/ui/lesson.js draws
// the card), no words (src/script/lessons.js holds them).
//
//   G.lessons = { on, mode, done: {id: grade}, skipped: Set, active, ev, cardShownT, mark, assist }
//
// - Off unless a game was started from the title (src/main.js begin: New Game's "Teach me / I've played", or
//   Continue). The headless story smokes call initStory and never start lessons, so the story they play is unchanged.
// - One lesson at a time. Each has steps; a step is passed by doing the thing `need` times (a chalk mark each), or by
//   a checklist of things. Help climbs a four-rung ladder on idle time or misses (§3.4): a plainer line, a gold
//   "go here", Ruth slowing the Watcher, then the wider dodge window offered and the skip pointed at.
// - Only the fight in step 3 holds the story, and only once: in "Teach me", a Watcher beaten before it has been read
//   sends one more. Everything else ends quietly after its window. Skipping is always there (Backspace held, or the
//   pause menu's "Skip this lesson").
// - "I've played" (prove): the card stays hidden unless she stalls (rung 2), and a lesson passes the moment she does
//   the thing. Any lesson whose check is already met when it would start passes silently ("You already knew that one").
// - Ruth holds her line: a knockout in a lesson is a stumble (src/story.js playerKO / respawn), never a trip home.
// - Lesson events come over the bus (src/state.js emit), one emit per state change (a dodge, a blow landed, Focus on),
//   never per frame. With lessons off they are counted by nobody.
// - Saved as one short string in the checkpoint (`ls`): the mode, then one character per lesson in ORDER.
import { G, feed, listen, think } from './state.js';
import { plaza, buildings, T, walkPx, roomAt, findPath, followPath, tileAt, ROAD, BUILD, TOWER_HALF, cityStamp } from './world.js';
import { spawnGuard } from './agents.js';
import { live } from './combat.js';
import { LESSON } from './mind/fight.js';
import { down, hit, device } from './input.js';
import { sfx } from './audio.js';
import { focusWay } from './settings.js';
import { checkpoint } from './checkpoint.js';
import { LINES, FLOAT } from './script/lessons.js';
import { Nm, poss } from './names.js';

// Every lesson of the design, in its order. The save keeps one character per entry, so new waves fill in their
// lessons without moving anyone else's. Only those in DEFS run yet (Batch D-1: the fight and Focus).
export const ORDER = ['afternoon', 'clues', 'hum', 'legs', 'shoulder', 'gap', 'answer', 'walls', 'listen', 'stand', 'home', 'voice', 'focus',
  'count', 'chair', 'together', 'air', 'wall', 'traffic', 'seam', 'shout', 'palm', 'heavy', 'hand', 'notice', 'touch', 'filing'];
export const FIGHT = ['shoulder', 'gap', 'answer'];             // Ruth's fight in step 3: one chain, one Watcher
// Help: [idle seconds, misses] for rungs 1, 2, 3. A fight climbs on misses; a place or a move on time.
const LADDER = { fight: { idle: [25, 50, 80], miss: [2, 4, 6] }, place: { idle: [45, 90, 150], miss: [99, 99, 99] } };
const KO_STAND = 1.6;                                          // seconds down in a lesson before she gets up

const line = key => { const v = LINES[key]; return Array.isArray(v) ? (device.kind === 'pad' ? v[1] : device.kind === 'touch' ? v[2] : v[0]) : v || ''; };
export { line as lessonLine };

export const LS = {
  on: false, mode: 'teach', done: {}, skipped: new Set(), met: new Set(), active: null, ev: {}, cardShownT: 0, mark: null, assist: false,
  last: null, holdT: 0, holdArm: false, started: [],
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
  if (G.registrar && live(G.registrar) && !G.registrar.leaving) return true;
  return G.ushers.some(u => !u.lesson && live(u) && !u.leaving && !u.away && !u.dying && u.target === q);
}
// (Quiet: Max does not call out a practice Watcher.)
const spawnFoe = id => lessonGuard(spawnGuard(p(), { quiet: true }), id);
// A lesson's own Watcher still about, whoever it is busy with (a friend's blow does not make it someone else's).
const own = id => G.ushers.some(u => u.lesson && u.lessonOf === id && u.alive && !u.dying && !u.leaving);
const sturdy = u => { if (u) { u.hp = u.maxHp = 110; } return u; };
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

export const DEFS = {
  shoulder: {
    n: 4, teacher: 'ruth', gate: true, safe: true, ladder: 'fight', next: 'gap', keepFoe: true,
    steps: [
      { id: 'walk', goal: 'shoulder.walk', need: 1, place: true, ladder: 'place' },
      { id: 'dodge', goal: 'shoulder.goal', need: 3, help: ['shoulder.h1', 'shoulder.h2', 'shoulder.h3'], assist: true },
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
    steps: [{ id: 'late', goal: 'gap.goal', need: 2, help: ['gap.h1', 'gap.h2', 'gap.h3'], assist: true }],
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
      { id: 'answer', goal: 'answer.goal', items: ['counter', 'combo', 'kick'], help: ['answer.h1', 'answer.h2', 'answer.h3'] },
      { id: 'beat', goal: 'answer.beat', need: 1 },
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
    when: () => G.stage === 4 && !G.dialog,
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
      { id: 'on', goal: () => 'focus.on.' + way(), need: 1, help: ['focus.h1', 'focus.h2', 'focus.h3'] },
      { id: 'hits', goal: () => (p().focusOn ? 'focus.hits' : 'focus.again.' + way()), need: 3, help: ['focus.h1', 'focus.h2', 'focus.h3'] },
      { id: 'refill', goal: 'focus.refill', need: 1, help: ['focus.empty', 'focus.h2', 'focus.h3'], assist: true },
      { id: 'off', goal: () => (p().focusOn ? 'focus.off.' : 'focus.offon.') + way(), need: 1, help: ['focus.h1', 'focus.h2', 'focus.h3'] },
    ],
    when: () => G.stage === 4 && G.rank >= 1,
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
};

/* ---------- the runner ---------- */

export const lessonsOn = () => LS.on;
export const resolved = id => !!LS.done[id] || LS.skipped.has(id);
// Met and let go (its window ran out): not taught again unasked. The Lessons page (Batch D-3) offers the replay.
const over = id => resolved(id) || LS.met.has(id);
const shown = L => LS.mode === 'teach' || L.rung >= 2;

// The card is up: a lesson running, in the City, while she is herself, and (I've played) only once she has stalled.
export function cardUp() {
  const L = LS.active;
  return !!(L && LS.on && shown(L) && !L.paused && G.realm === 'sim' && G.control === 'wren' && !G.dialog && !G.over);
}

function say(L, key) {
  const text = line(key);
  if (!text) return;
  L.line = { text, t: G.t };
  // To the feed when the card is not there to say it (the card quotes her itself: one place on screen, not two).
  if (shown(L) && !cardUp()) feed(`${Nm.ruth}: "${text}"`);
}
function float(text) {
  const q = p();
  if (q) G.floaters.push({ x: q.x, y: q.y, up: 40, owner: q, text, t: 0, life: 0.9 });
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
  L.step++; L.n = 0; L.idle = 0; L.rung = 0; L.sm = 0; L.st = 0; L.rec = null; L.mark0 = null;
  if (L.step >= L.def.steps.length) { pass(L, L.def.grade ? L.def.grade(L) : 2); return; }
  L.def.enter?.(L);
}

function begin(id) {
  const def = DEFS[id];
  if (!def || resolved(id) || LS.active) return null;
  const L = { id, def, step: 0, n: 0, misses: 0, sm: 0, streak: 0, idle: 0, rung: 0, t: 0, st: 0, items: {}, line: null, rec: null };
  LS.started.push(id);
  // Prove it: already done what it teaches. It passes at once, with a word.
  if (def.prove && def.prove(LS.ev)) {
    LS.done[id] = 3; LS.last = { id, how: 'known', t: G.t, seen: LS.mode === 'teach' };
    if (LS.mode === 'teach') feed(`${Nm.ruth}: "${line('any.known')}"`);
    checkpoint();
    if (def.next) return begin(def.next);
    return null;
  }
  LS.active = L; LS.assist = false;
  def.start?.(L);
  if (LS.active === L && L.step === 0) def.enter?.(L);
  return LS.active;
}
export function startLesson(id) { return LS.on ? begin(id) : null; }

function pass(L, grade) {
  LS.done[L.id] = Math.max(1, Math.min(3, grade | 0));
  if (L.def.passLine) say(L, L.def.passLine);
  LS.last = { id: L.id, how: 'pass', grade: LS.done[L.id], t: G.t, seen: shown(L) };
  end(L, 'pass');
  checkpoint();
  if (L.def.next) begin(L.def.next);
}
// how: pass, skip, later (its window ran out, or the story moved on), off
function end(L, how) {
  if (LS.active !== L) return;
  LS.active = null; LS.assist = false; LS.mark = null; G.goHere = null;
  // Ruth stops where she is, standing (not frozen mid-stride on a walk that no longer runs).
  if (G.oda) { G.oda.path = null; G.oda.moving = false; }
  if (how !== 'pass') LS.last = { id: L.id, how, t: G.t, seen: shown(L) };
  if (how === 'later' && !LS.done[L.id]) { LS.met.add(L.id); checkpoint(); }
  // Its Watcher goes, unless the next lesson in the chain carries on with it.
  if (!(how === 'pass' && L.def.keepFoe && L.def.next)) for (const u of G.ushers) if (u.lesson && u.lessonOf === L.id) u.leaving = true;
  for (const u of G.ushers) if (u.lesson) { u.lessonSlow = 0; u.lessonHeld = false; }
  if (how === 'later') feed(`${Nm.ruth}: "${line('any.later')}"`);
}

// Skip the lesson running now (the fight's chain is skipped whole: the Watcher stays, the story's fight is still hers).
export function skipLesson() {
  const L = LS.active;
  if (!L) return false;
  const chain = FIGHT.includes(L.id) ? FIGHT.slice(FIGHT.indexOf(L.id)) : [L.id];
  for (const id of chain) if (!LS.done[id]) LS.skipped.add(id);
  feed(`${Nm.ruth}: "${line('any.skip')}"`);
  end(L, 'skip');
  checkpoint();
  return true;
}
// The wider dodge window, taken as help: for this lesson only (Settings keeps it for good).
export function takeAssist() {
  const L = LS.active;
  if (!L || !L.offer) return false;
  LS.assist = true; L.offer = false;
  say(L, 'any.assist'); float(FLOAT.wider);
  return true;
}
export const assistOffered = () => !!LS.active?.offer;
// The pause menu's rows while a lesson runs (src/ui/menu.js): the skip on every device, and the wider gap on offer.
export function lessonRows() {
  const L = LS.active;
  // (I've played: no row while nothing is on screen to skip.)
  if (!LS.on || !L || !shown(L)) return [];
  const rows = [{ name: 'Skip this lesson', note: `${Nm.ruth}: ${line(L.id + '.title')}`, go: skipLesson }];
  if (L.offer) rows.push({ name: 'Wider dodge window', note: 'for this lesson; Settings can keep it on', go: takeAssist });
  return rows;
}

// Climb the ladder: a rung on idle time or misses, whichever comes first.
function ladder(L) {
  const s = L.def.steps[L.step], lad = LADDER[s.ladder || L.def.ladder] || LADDER.place;
  let want = 0;
  for (let r = 0; r < 3; r++) if (L.idle >= lad.idle[r] || L.sm >= lad.miss[r]) want = r + 1;
  while (L.rung < want) {
    L.rung++;
    if (s.help?.[L.rung - 1]) say(L, s.help[L.rung - 1]);
    if (L.rung === 1 && shown(L)) sfx('pip');
    if (L.rung >= 2) for (const u of G.ushers) if (u.lesson) u.lessonSlow = 0.35;      // Ruth slows it
    if (L.rung === 3 && s.assist && !LS.assist) L.offer = true;
  }
}

// Calm enough for a lesson to begin: nothing hunting her, no scene, no set piece, nobody on her hands.
function calm() {
  const q = p();
  if (!q || G.realm !== 'sim' || G.control !== 'wren' || q.away || q.auto || q.ko > 0 || q.channel) return false;
  if (G.dialog || G.fade || G.stand || G.beat || G.registrar || G.over || realFight()) return false;
  if (G.banner && G.t - G.banner.t0 < 6) return false;
  if (G.residents.some(r => r.follow && !r.out)) return false;
  return !G.ushers.some(u => live(u) && !u.leaving && Math.hypot(u.x - q.x, u.y - q.y) < 420);
}

let calmT = 0;
export function updateLessons(dt) {
  if (!LS.on || !G.player) return;
  const L = LS.active;
  if (!L) {
    LS.holdT = 0;
    calmT = calm() ? calmT + dt : 0;
    if (calmT < 5) return;
    for (const id of ['walls', 'focus']) { const d = DEFS[id]; if (!over(id) && d.when && d.when()) { calmT = 0; begin(id); break; } }
    return;
  }
  // The fight's chain belongs to step 3: once the story has moved on, what was not learned stays unlearned (and the
  // Watcher beaten counts as the answer).
  // Any other lesson ends when its moment has gone (Focus is for step 4: the story moved on without it).
  if (!FIGHT.includes(L.id) && L.def.when && G.stage !== 4) { end(L, 'later'); return; }
  if (FIGHT.includes(L.id) && G.stage !== 3) { if (!LS.skipped.has('answer')) LS.done.answer = Math.max(LS.done.answer || 0, 1); end(L, 'later'); checkpoint(); return; }
  // A set piece, a conversation or a defence takes the street: the lesson waits (its card too).
  // (I've played shows no card, so its watching goes on through them: a real fight is where it sees her moves.)
  // A real Watcher on her pauses it too: its own Watcher stands off (circling, no blows) until the real one is dealt with.
  const real = !L.def.gate && LS.mode === 'teach' && realFight();
  L.paused = !!(G.dialog || G.fade || G.realm !== 'sim' || G.control !== 'wren' || real || (!L.def.gate && LS.mode === 'teach' && (G.stand || G.beat || G.registrar)));
  // Held every paused frame (not only the first): src/mind/fight.js guardMelee checks lessonHeld before any tactic, so
  // nothing in the fight mind (Focus, a flank, a rethink) can clear the hold and let it strike.
  holdOwn(L, real);
  if (L.paused) { LS.mark = null; G.goHere = null; LS.holdT = 0; LS.holdArm = false; return; }
  // Skip: Backspace held a second (keys; only with the card up). The pad and glass skip from the pause menu.
  // The hold counts only from a press made here, with the card up: a Backspace that closed the pause menu (or a
  // field) and is still held is not a skip.
  if (!down('Backspace')) LS.holdArm = false; else if (hit('Backspace') && cardUp()) LS.holdArm = true;
  LS.holdT = cardUp() && LS.holdArm && down('Backspace') ? LS.holdT + dt : 0;
  if (LS.holdT >= 1) { LS.holdT = 0; skipLesson(); return; }
  L.t += dt; L.st += dt; L.idle += dt;
  if (cardUp()) LS.cardShownT += dt;
  if (L.offer && hit('KeyE') && !G.hint) takeAssist();
  ladder(L);
  // Ruth's slow holds for a Watcher stepping out after the help came (rung 2 and up).
  if (L.rung >= 2) for (const u of G.ushers) if (u.lesson && !u.lessonSlow) u.lessonSlow = 0.35;
  L.def.update?.(L, dt);
  if (LS.active !== L) return;
  if (L.def.window && L.t > L.def.window * (LS.mode === 'prove' ? 3 : 1)) { end(L, 'later'); return; }
  // The gold "go here": at once for a step about a place to walk to, else from the first rung.
  const s = L.def.steps[L.step];
  const at = L.mark0 && (s.id === 'walk' || (s.place && L.rung >= 1)) ? L.mark0 : null;
  LS.mark = at; G.goHere = at;
  // Ruth walks where she is going.
  const o = G.oda;
  if (o && o.path) { if (followPath(o, dt, 78)) o.path = null; o.moving = !!o.path; }
}

// A lesson's own Watcher stands off while a real fight is on; let go the moment it is over.
function holdOwn(L, on) {
  for (const u of G.ushers) {
    if (!u.lesson || u.lessonOf !== L.id || !u.alive || u.dying) continue;
    if (!on) { u.lessonHeld = false; continue; }
    u.lessonHeld = true;
    if (u.atk.phase === 'windup') { u.atk.phase = 'idle'; u.atk.t = 0; }
    u.hold = Math.max(u.hold || 0, 0.4);
  }
}

/* ---------- the events ---------- */

function on(name, ...a) {
  if (!LS.on) return;
  const L = LS.active, h = L && !L.paused && L.def.on?.[name];
  if (h) h(L, ...a);
}
const count = (k, n = 1) => { LS.ev[k] = (LS.ev[k] || 0) + n; };
let wired = false;
export function initLessons() {
  Object.assign(LS, { on: false, mode: 'teach', done: {}, active: null, ev: {}, cardShownT: 0, mark: null, assist: false, last: null, holdT: 0, holdArm: false, started: [] });
  LS.skipped = new Set(); LS.met = new Set();
  G.lessons = LS; calmT = 0;
  G.on.lessonRows = lessonRows; G.on.lessonCard = cardUp;
  if (wired) return;
  wired = true;
  listen('dodge', late => { if (LS.on) { count('dodges'); on('dodge', late); } });
  listen('perfect', () => { if (LS.on) { count('late'); on('perfect'); } });
  listen('landed', (kind, counter, focus, t) => {
    if (!LS.on) return;
    if (counter) count('counter'); if (focus) count('focusHits');
    on('landed', kind, counter, focus, t);
  });
  listen('focus', (v, why) => { if (!LS.on) return; if (v) count('focusOn'); else if (!why) count('focusOff'); on('focus', v, why); });
  for (const k of ['vault', 'climb', 'roof', 'leap', 'down']) listen(k, (...a) => { if (LS.on) { count(k); on(k, ...a); } });
  listen('climbOff', () => on('climbOff'));
  listen('hurt', by => on('hurt', by));
  listen('guardDown', (u, by) => {
    if (!LS.on) return;
    const L = LS.active;
    // Beaten before it was read (Teach me, the first time): Ruth sends one more (src/story.js stage 3 retries).
    if (L && (L.id === 'shoulder' || L.id === 'gap') && u.lesson && by === p() && !fightDone()) say(L, 'answer.again');
    on('beaten', u, by);
  });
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
  if (LS.mode === 'teach') G.objective = `${poss(Nm.ruth)} lesson: beat the ${Nm.watcher}`;
  return !!begin(id) || !!foe();
}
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
  }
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

export function cardState() {
  const L = LS.active;
  if (!L) return null;
  const s = L.def.steps[L.step];
  const g = typeof s.goal === 'function' ? s.goal() : s.goal;
  return {
    id: L.id, n: L.def.n, teacher: Nm.ruth.toUpperCase(), title: line(L.id + '.title'),
    goal: line(g), have: s.items ? s.items.filter(k => L.items[k]).length : L.n, need: s.items ? s.items.length : s.need || 1,
    items: s.items ? s.items.map(k => ({ text: line(L.id + '.' + k), done: !!L.items[k] })) : null,
    line: L.line && G.t - L.line.t < 7 ? L.line.text : '', age: L.t, rung: L.rung, offer: !!L.offer, steps: L.def.steps.length, step: L.step,
  };
}
// What just happened, for a moment after a lesson ends (the card says LEARNED, or SKIPPED, with the chalk grade).
export function lastWord() {
  const l = LS.last;
  // (I've played: nothing flashes up for a lesson whose card never came up: design §3.5.)
  if (!l || !l.seen || G.t - l.t > 3.2 || l.how === 'later' || l.how === 'off') return null;
  return { title: line(l.id + '.title'), how: l.how, grade: l.grade || (l.how === 'known' ? 3 : 0), age: G.t - l.t };
}

// Lesson mastery (Batch D-3b; docs/story/lessons-design.md §3.5, §3.7, §3.8): the LESSONS page's model, replays,
// Ruth's Trials and Max's Bets, the Assist's slower world, and the field notes' power rows. Data lives in
// src/trials.js (how each lesson is replayed, each Trial and Bet) and src/script/mastery.js (the words); the page is
// drawn by src/ui/lessons-page.js; the lessons themselves run in src/lessons.js.
//
//   MS = { best: {lessonId: 1-3}, run, bet, sel, msg, last }
//
// - A replay or a Trial runs only when it is safe: no stand, no set piece, no Warden on her, not hunted, in the City as
//   Iris, past Ruth's fight (stage >= 3, and not mid-fight), nobody following, no lesson on. Ruth's: a short fade to
//   the Quiet Yard (or the clock tower's foot) and a fade back to where she stood. Max's: he is put at his console.
// - Neither ever changes the story. What a run could touch (Watchers beaten, hack time, tips, coins, her pistol,
//   what she has shown for "I've played") is put back when it ends, and a checkpoint written meanwhile saves the
//   story as it stood. A replay can only raise the lesson's chalk grade; a Trial only its best grade.
// - A Bet is armed from the page and settled by the next walk out, for real (hack time spent there is spent).
// - Saved: `lt` in the checkpoint, one character per lesson in ORDER, the best Trial/Bet grade (0 none). Old saves
//   have none and read as untried. A run in progress is never saved (a reload is back where she stood).
import { track } from './analytics.js';
import { G, feed, listen } from './state.js';
import { LS, DEFS, ORDER, replayBegin, endReplay, lessonGuard, quietYard, lessonLine, cardState } from './lessons.js';
import { REPLAYS, TRIALS, trialOf, towerFoot } from './trials.js';
import { spawnGuard } from './agents.js';
import { CAMS } from './hacks.js';
import { practiceBegin, practiceEnd } from './mind/senses.js';
import { BOARD } from './mind/tally.js';
import { deep } from './deep.js';
import { live } from './combat.js';
import { walkPx, openAt, girth, tileAt, ROAD, T } from './world.js';
import { carOver } from './traffic.js';
import { resetAction } from './player.js';
import { checkpoint } from './checkpoint.js';
import { down, hit, device } from './input.js';
import { sfx } from './audio.js';
import { getSetting } from './settings.js';
import { tickSay } from './tick.js';
import { TEACHER } from './script/lessons.js';
import { PAGE, WHY, TRIAL_LINES, RUN, POWER } from './script/mastery.js';
import { Nm } from './names.js';

export const MS = { best: {}, run: null, bet: null, sel: 0, msg: null, last: null, holdT: 0, holdArm: false };
G.mastery = MS;

const KO_STAND = 1.6;
const REPLAY_WINDOW = 300;                 // a replay that is left to run lapses after this long (its own window first)
const HUNT_HEAT = 30;                      // heat at which the street is looking for her (src/civic.js uses the same)
export const SLOW_WORLD = 0.8;             // Settings › Slower world: the City at four-fifths speed

const p = () => G.player;
const byDevice = v => (Array.isArray(v) ? (device.kind === 'pad' ? v[1] : device.kind === 'touch' ? v[2] : v[0]) : v || '');
const teacher = id => TEACHER[DEFS[id]?.teacher] || Nm.ruth;

/* ---------- what she has met, and when a run is safe ---------- */

export const metLesson = id => !!(LS.done[id] || LS.skipped.has(id) || LS.met.has(id) || LS.started.includes(id));
export function hunted() {
  const q = p();
  if (!q) return false;
  if (G.ushers.some(u => live(u) && !u.leaving && !u.away && !u.dying && u.target === q && !u.trial)) return true;
  return (G.heat?.get('player') || 0) >= HUNT_HEAT;
}
// Stage 5 (owner call, Batch F): practice is allowed while the Warden is out but not on her. It is engaged while it
// is still arriving, holding her (the Filing), kneeling, winding up a blow, reeling from hers or vaulting a car, while
// she reels from its blow, or within WARDEN_CLEAR of her (out of its reach with a step to spare: she can sprint clear
// of it) or WARDEN_GROUND of where the run would take her (its frozen shape would stand in her practice). During a
// run it waits where it stands, as it does while she is in the Hall (G.wardenWait: src/agents.js updateKeeper), and
// nothing of the climax moves (src/climax.js, src/arc.js); it, its swing and she are put back as they stood when the
// run ends (snap/restoreStory, leave): a run is a pause in the fight, never a way out of it.
export const WARDEN_CLEAR = 240;
export const WARDEN_GROUND = 640;
const wardenOut = () => { const K = G.registrar; return !!(K && K.alive && !K.leaving && !K.dying); };
// Everyone walked out at step 4: Ruth's word and the Warden are on their way (src/story.js). No run starts then.
export const wardenDue = () => G.stage === 4 && (G.freed?.length || 0) >= (G.goal || Infinity);
export function wardenEngaged(at) {
  const K = G.registrar, q = p();
  if (!wardenOut()) return false;
  if (K.spawnT > 0 || K.vault || K.kneel || K.grip || G.filing || G.gapStop > 0 || K.stun > 0 || K.atk?.phase === 'windup') return true;
  if (q && (q.stun > 0 || Math.hypot(q.kx || 0, q.ky || 0) > 40)) return true;   // (reeling or still sliding from its blow: putAt would clear it)
  const far = (o, d) => !o || !Number.isFinite(K.x) || Math.hypot(K.x - o.x, K.y - o.y) >= d;
  return !far(q, WARDEN_CLEAR) || !far(at, WARDEN_GROUND);
}
// Where a run would take her (the yard, the tower's foot), or null where she stands.
const placeOf = place => (place === 'yard' ? quietYard() : place === 'tower' ? towerFoot() : null);
// '' when a replay or a Trial may start now, else why not (shown under the row on the page).
export function safeWhyNot(place) {
  const q = p();
  if (!LS.on) return WHY.off;
  if (!q || !G.started || G.over) return WHY.scene;
  if (G.stage < 4) return WHY.stage;                       // (step 3 is Ruth's fight itself: after it)
  if (MS.run) return WHY.busy;
  if (MS.bet) return WHY.betOn;                            // (practice would count toward it)
  if (LS.active) return WHY.lesson;
  if (G.realm !== 'sim') return WHY.realm;
  if (G.control !== 'wren') return WHY.max;
  if (wardenEngaged(placeOf(place))) return WHY.warden;
  if (wardenDue()) return WHY.wardenDue;
  if (G.stand) return WHY.stand;
  if (G.beat) return WHY.beat;
  if (G.dialog || G.fade || q.ko > 0 || q.channel || q.away || q.auto) return WHY.scene;
  if (q.climb || q.leapPlan || q.vault || q.landing || q.dropFrom || q.dodge || q.overEdge || q.wallRun) return WHY.moving;
  if (G.residents.some(r => r.follow && !r.out && r.alive !== false)) return WHY.follow;
  if (hunted()) return WHY.hunted;
  return '';
}
export function replayWhyNot(id) {
  if (!LS.on) return WHY.off;
  const cfg = REPLAYS[id];
  if (!DEFS[id] || !cfg) return WHY.story;
  if (!metLesson(id)) return WHY.notMet;
  const why = safeWhyNot(cfg.place);
  if (why) return why;
  if (DEFS[id].teacher === 'max' && !G.op?.unlocked) return WHY.maxLine;
  return '';
}
export function trialWhyNot(id) {
  const def = trialOf(id);
  if (!LS.on) return WHY.off;
  if (!def) return WHY.story;
  if (!metLesson(id)) return WHY.notMet;
  if (def.place === 'live') {
    if (MS.bet && MS.bet.def === def) return WHY.armed;
    if (MS.bet || MS.run) return WHY.busy;
    if (def.kind === 'bet' && !G.op?.unlocked) return WHY.maxLine;
    if (def.kind === 'bet' && G.stage >= 5) return WHY.betLate;      // (settled by a walk out at step 4 only: betTick)
    return def.needs?.() || '';
  }
  return safeWhyNot(def.place) || def.needs?.() || '';
}

/* ---------- the page's model (src/ui/lessons-page.js draws it) ---------- */

// Each lesson met so far, in the story's order: its chalk grade, state, Replay, and its Trial or Bet with best grade.
export function lessonsPage() {
  const rows = [];
  // (Between ticks, the final exam, is listed last: after the micro-lessons that follow it in the save.)
  for (const id of [...ORDER.filter(k => k !== 'filing'), 'filing']) {
    const def = DEFS[id];
    if (!def || !metLesson(id)) continue;
    const state = LS.done[id] ? 'learned' : LS.skipped.has(id) ? 'skipped' : 'notYet';
    const tr = trialOf(id), tl = tr && TRIAL_LINES[tr.id];
    rows.push({
      id, n: def.n, title: lessonLine(id + '.title'), teacher: teacher(id), state, grade: LS.done[id] | 0,
      word: state === 'learned' ? PAGE.learned(teacher(id)) : state === 'skipped' ? (REPLAYS[id] ? PAGE.skipped : PAGE.skippedStory) : PAGE.notYet,
      replay: REPLAYS[id] ? { why: replayWhyNot(id) } : null,
      trial: tr ? { id: tr.id, kind: tr.kind, title: tl?.title || tr.id, best: MS.best[id] | 0, why: trialWhyNot(id), armed: MS.bet?.def === tr } : null,
    });
  }
  return rows;
}
// The page's stops, in reading order: each row's Replay, then its Trial.
export function pageItems(rows = lessonsPage()) {
  const out = [];
  for (const r of rows) {
    if (r.replay) out.push({ row: r, what: 'replay', why: r.replay.why });
    if (r.trial) out.push({ row: r, what: 'trial', why: r.trial.why });
  }
  return out;
}
export const pageOn = () => !!(LS.on && G.stage >= 3 && ORDER.some(id => DEFS[id] && metLesson(id)));
// Choose a stop (keys, pad, a tap): it starts, or says why not under the row.
export function pageAct(item) {
  if (!item) return false;
  const why = item.what === 'replay' ? replayWhyNot(item.row.id) : trialWhyNot(item.row.id);
  if (why) { MS.msg = { id: item.row.id, what: item.what, text: why, at: now() }; try { sfx('deny'); } catch (e) { /* no sound */ } return false; }
  MS.msg = null;
  // The notes close (the world comes back), then the run begins.
  G.help = false; G.menu = null; G.menuT = G.t;
  return item.what === 'replay' ? !!startReplay(item.row.id) : !!startTrial(item.row.id);
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// Keys and the pad on the page (src/main.js, while the notes are up and on this page). True: Enter was used here.
// Nothing is chosen when the page opens: Enter still closes the notes and a dodge mashed into the pause takes nothing,
// until up or down has chosen a row (a finger taps the row itself).
export function pageKeys() {
  const items = pageItems(), t = now();
  if (t - (MS.seenAt ?? -1e9) > 250) MS.sel = -1;                // (the page has just come up)
  MS.seenAt = t;
  if (!items.length) return false;
  const was = MS.sel < 0 ? -1 : Math.min(items.length - 1, MS.sel);
  MS.sel = was;
  if (hit('ArrowUp', 'NavUp')) { MS.sel = was < 0 ? items.length - 1 : (was + items.length - 1) % items.length; MS.msg = null; try { sfx('ui'); } catch (e) { /* */ } }
  if (hit('ArrowDown', 'NavDown')) { MS.sel = was < 0 ? 0 : (was + 1) % items.length; MS.msg = null; try { sfx('ui'); } catch (e) { /* */ } }
  if (was >= 0 && hit('Enter', 'NavOk')) { pageAct(items[was]); return true; }
  return false;
}

/* ---------- the field notes' power rows (design §3.8) ---------- */

// Which lessons teach each power row (D-3a's lessons count the moment they exist in src/lessons.js DEFS).
export const POWER_LESSONS = { Dodge: ['shoulder', 'gap'], Strike: ['answer'], Roofs: ['walls'], 1: ['focus'], 2: ['air', 'wall', 'traffic'], 3: ['palm'], 4: ['hand'], 5: ['touch'] };
// "Learned with Ruth · |||" (the lowest grade of its lessons) or "Not yet learned"; '' with no lesson for it.
export function powerNote(key) {
  if (!LS.on) return '';
  const ids = (POWER_LESSONS[key] || []).filter(id => DEFS[id]);
  if (!ids.length) return '';
  if (!ids.every(id => LS.done[id])) return POWER.notYet;
  return POWER.learned(teacher(ids[0])) + '|'.repeat(Math.min(...ids.map(id => LS.done[id])));
}
// For the notes' cache: anything the page or the power rows show.
export const masteryKey = () => (LS.on ? lessonsWordish() + '/' + masteryWord() + '/' + (MS.bet ? MS.bet.def.id : '') + '/' + MS.sel + '/' + (MS.msg ? MS.msg.text : '') : '');
const lessonsWordish = () => ORDER.map(id => (LS.skipped.has(id) ? 's' : LS.done[id] || (LS.met.has(id) ? 'm' : LS.started.includes(id) ? 'b' : '0'))).join('');

/* ---------- runs: replays and Trials ---------- */

// What a run could touch, kept to be put back (and saved as it stood, if a checkpoint is written meanwhile).
function snap() {
  const q = p(), o = G.oda;
  return {
    kills: G.usherKills, strikes: G.strikes, slack: G.op?.slack, tips: { ...(G.tips || {}) }, ev: { ...LS.ev },
    coins: q.coins, ammo: q.ammo, hadGun: q.hadGun, hp: q.hp, focus: q.focus, x: q.x, y: q.y, facing: q.facing, stopCd: q.stopCd || 0,
    roof: !!q.roof, roofHeight: q.roofHeight,
    cool: G.hacks?.cool ? { ...G.hacks.cool } : null, fired: G.hacks?.fired ? { ...G.hacks.fired } : null, oda: o ? { x: o.x, y: o.y, hidden: o.hidden } : null,
    // Max's side of it: the cameras he could loop, TRACE and a cut line, Wanted, an upload already on its way.
    cams: CAMS.map(c => [c.frozen, c.spot]), board: BOARD.has('player') ? { ...BOARD.get('player') } : null, trace: deep.trace, shut: deep.shut, heat: G.heat?.get('player'), up: G.hacks?.up || null,
    ushers: new Set(G.ushers.map(u => u.id)),
    // Stage 5: the Warden as it stood, and every part of the climax a run could brush (it waits meanwhile).
    warden: wardenOut() ? wardenSnap(G.registrar) : null,
    // Her Stop (or Max's hold) freezes them all: what a run starts there ends with it. Max's jams likewise.
    hold: G.hold || 0, t0: G.t, jams: new Set(G.hacks?.jams || []), stage: G.stage,
    climax: { filing: G.filing ?? null, keeper: G.arc?.keeper, k75: G.arc?.k75, rank: G.rank, filed: G.story?.filed, gapStop: G.gapStop || 0, wash: G.wash || 0 },
  };
}
const WARDEN_KEYS = ['x', 'y', 'hp', 'maxHp', 'facing', 'stun', 'cool', 'chain', 'surge', 'spawnT', 'kneel', 'grip', 'roof', 'vault', 'kx', 'ky', 'iframes'];
function wardenSnap(K) { const o = { K, atk: K.atk && { ...K.atk } }; for (const k of WARDEN_KEYS) o[k] = K[k]; if (o.vault) o.vault = { ...o.vault }; return o; }
function wardenBack(w) {
  const K = w.K;
  for (const k of WARDEN_KEYS) K[k] = w[k];
  K.alive = true; K.leaving = false; K.dying = 0; K.path = null; K.moving = false; K.hitFlash = 0;
  if (w.atk) K.atk = { ...w.atk };                         // (a recovery it was in plays on)
  if (G.registrar !== K) { G.registrar = K; if (!G.ents.includes(K)) G.ents.push(K); G.byId?.set(K.id, K); }
}
function restoreStory(s) {
  const q = p();
  G.usherKills = s.kills; G.strikes = s.strikes;
  G.tips = { ...s.tips };
  LS.ev = { ...s.ev };
  q.coins = s.coins; q.ammo = s.ammo; q.hadGun = s.hadGun;
  if (s.cool && G.hacks?.cool) Object.assign(G.hacks.cool, s.cool);
  if (s.fired && G.hacks?.fired) Object.assign(G.hacks.fired, s.fired);
  CAMS.forEach((c, i) => { if (s.cams[i]) [c.frozen, c.spot] = s.cams[i]; });
  deep.trace = s.trace; deep.shut = s.shut;
  if (s.board) BOARD.set('player', { ...s.board }); else BOARD.delete('player');      // (where Lethe last placed her)
  if (G.heat) { if (s.heat == null) G.heat.delete('player'); else G.heat.set('player', s.heat); }
  if (G.hacks && G.hacks.up && G.hacks.up !== s.up) G.hacks.up = null;      // (an upload the run started never lands)
  G.hold = Math.max(0, s.hold - (G.t - s.t0));
  if (G.hacks?.jams) {
    const gone = G.hacks.jams.filter(j => !s.jams.has(j));
    for (const j of gone) for (const car of j.cars || []) car.held = 0;
    if (gone.length) G.hacks.jams = G.hacks.jams.filter(j => s.jams.has(j));
  }
  if (s.warden) wardenBack(s.warden);
  const c = s.climax;
  if (c) {
    G.filing = c.filing; G.rank = c.rank; G.gapStop = c.gapStop; G.wash = c.wash;
    if (G.arc) { G.arc.keeper = c.keeper; G.arc.k75 = c.k75; }
    if (G.story) { if (c.filed === undefined) delete G.story.filed; else G.story.filed = c.filed; }
  }
}
// Hack time keeps refilling as ever while a run is on; what the run spent comes back, and what a lesson gave
// (Max's free first ask, his free freeze) goes again. (A jump of more than a refill's worth in a frame is a gift.)
function slackSeen(r) {
  const s = G.op?.slack ?? 0;
  if (s < r.lastSlack) r.spent += r.lastSlack - s; else if (s - r.lastSlack > 1.5) r.gift = (r.gift || 0) + s - r.lastSlack;
  r.lastSlack = s;
}
function settleSlack(r) {
  if (!G.op) return;
  slackSeen(r);
  G.op.slack = Math.max(0, Math.min(G.op.slackMax ?? 100, G.op.slack + r.spent - (r.gift || 0)));
  r.spent = r.gift = 0; r.lastSlack = G.op.slack;
}
function restoreBody(s) {
  const q = p();
  q.hp = s.hp; q.focus = s.focus; q.stopCd = s.stopCd;      // (her Stop: ready in practice, its real cooldown back after)
  const o = G.oda;
  if (o && s.oda) { o.x = s.oda.x; o.y = s.oda.y; o.hidden = s.oda.hidden; o.path = null; o.moving = false; }
}
// A checkpoint written while a run is on saves the story as it stood before it (src/story.js G.on.capture).
export function masteryCapture(save) {
  const lt = masteryWord();
  if (lt) save.lt = lt;
  const r = MS.run;
  if (!r || !r.snap) return save;
  const s = r.snap;
  save.kills = s.kills; save.strikes = s.strikes;
  if (save.op && s.slack != null) save.op.slack = Math.round(s.slack);
  save.tips = Object.keys(s.tips).filter(k => s.tips[k]);
  if (save.wren) { save.wren.coins = s.coins; save.wren.hadGun = !!s.hadGun; save.wren.ammo = s.hadGun ? Math.max(0, Math.min(8, s.ammo | 0)) : 0; }      // (a Trial's pistol is the Trial's)
  return save;
}

// Put her somewhere (the yard, the tower, back where she stood): standing, still, the camera with her.
function putAt(x, y, facing) {
  const q = p();
  resetAction(q, true);
  q.x = x; q.y = y; q.kx = q.ky = 0; q.vx = q.vy = 0; q.path = null; q.roof = false; q.stun = 0;
  if (q.ko > 0 && q.koStand) { q.ko = 0; q.koStand = false; }      // (down in a run: up again where she is put)
  if (facing != null) q.facing = facing;
  if (G.cam && G.view) { G.cam.x = q.x - G.view.w / 2; G.cam.y = q.y - G.view.h / 2; }
}
// A walkable spot at or near (x, y).
function near(at) {
  if (walkPx(at.x, at.y)) return at;
  for (let r = 16; r <= 160; r += 16) for (let a = 0; a < 16; a++) {
    const x = at.x + Math.cos(a / 16 * Math.PI * 2) * r, y = at.y + Math.sin(a / 16 * Math.PI * 2) * r;
    if (walkPx(x, y)) return { x, y };
  }
  return at;
}
// Where to put her back when a run ends: where she stood, unless a car has since stopped or parked on that spot (a long
// replay, and the lights have changed: Batch I found her put back inside a car). Then the nearest spot clear of every
// car and person, off the road if one is near enough, else the nearest clear one on it. On a roof, where she stood.
export const CAR_PAD = 6;
export function clearSpot(at, roof = false) {
  const g = girth(p() || { r: 11, kind: 'player' });
  // Room for her whole body (no wall, trunk or furniture), no car, and nobody standing there.
  const free = (x, y) => openAt(x, y, g) && !carOver(x, y, g, CAR_PAD) &&
    !G.ents.some(e => e !== p() && e.alive !== false && !e.away && !e.hidden && e.r && Math.hypot(e.x - x, e.y - y) < g + girth(e) + 2);
  // Where she stood, if no wall or car took it: someone who wandered onto it steps aside (stepAside), never her (the
  // lessons smoke: Yara strolled onto her spot during a Trial and she was put back a step off).
  if (roof || (openAt(at.x, at.y, g) && !carOver(at.x, at.y, g, CAR_PAD))) return at;
  const road = (x, y) => tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD;
  let onRoad = null;
  for (let r = 12; r <= 192; r += 12) for (let a = 0; a < 24; a++) {
    const x = at.x + Math.cos(a / 24 * Math.PI * 2) * r, y = at.y + Math.sin(a / 24 * Math.PI * 2) * r;
    if (!free(x, y)) continue;
    if (!road(x, y)) return { x, y };
    if (!onRoad) onRoad = { x, y };
    if (r > 96) return onRoad;                               // (no pavement close by: the nearest clear bit of road)
  }
  return onRoad || at;
}
// Anyone standing where she has just been put back walks a step clear of her (a resident, or Ruth: never a Watcher).
export function stepAside(at) {
  const me = p(), g = girth(me || { r: 11, kind: 'player' });
  for (const e of [...G.residents, G.oda]) {
    if (!e || e === me || e.alive === false || e.away || e.hidden || !e.r) continue;
    const need = g + girth(e) + 2, d = Math.hypot(e.x - at.x, e.y - at.y);
    if (d >= need) continue;
    const a = d > 0.5 ? Math.atan2(e.y - at.y, e.x - at.x) : Math.random() * Math.PI * 2;
    let q = null;
    for (let k = 0; k < 12 && !q; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 6;
      const x = at.x + Math.cos(b) * need, y = at.y + Math.sin(b) * need;
      if (openAt(x, y, girth(e)) && !carOver(x, y, girth(e), CAR_PAD)) q = { x, y };
    }
    if (q) { e.x = q.x; e.y = q.y; e.path = null; }
  }
}
// The same short fade as the story's (src/story.js go): its middle moves her (src/story.js tickFade calls `then`).
function fadeThen(then) { G.fade = { t: 0, dur: 1.2, to: 'here', done: false, then }; try { sfx('glitch'); } catch (e) { /* */ } }

function begin(kind, id, def, place) {
  const r = { kind, id, def, place, cfg: REPLAYS[id] || {}, snap: snap(), phase: 'in', t: 0, L: null, T: null, spent: 0, lastSlack: G.op?.slack ?? 0 };
  MS.run = r; LS.busy = true; MS.holdT = 0; MS.holdArm = false; G.wardenWait = true;
  practiceBegin();                                         // the street forgets what it sees until the run is over
  p().stopCd = 0;                                          // practice needs her Stop (Hold up a hand, One hand); restoreBody puts it back
  const go = () => { if (MS.run === r) on(r); };
  if (place === 'yard') { const y = quietYard(); fadeThen(() => { if (MS.run !== r) return; putAt(y.x, y.y); const o = G.oda; if (o && y.ruth) { o.x = y.ruth.x; o.y = y.ruth.y; o.hidden = false; o.path = null; } r.yard = y; go(); }); }
  else if (place === 'tower') { const at = near(towerFoot()); fadeThen(() => { if (MS.run !== r) return; putAt(at.x, at.y); go(); }); }
  else go();
  return r;
}
// Replay a lesson met before. Returns the run, or null (with why not: replayWhyNot).
export function startReplay(id) {
  if (replayWhyNot(id)) return null;
  return begin('replay', id, DEFS[id], REPLAYS[id].place);
}
// Try a lesson's Trial (a run, like a replay) or arm its Bet (settled by the next walk out).
export function startTrial(id) {
  if (trialWhyNot(id)) return null;
  const def = trialOf(id);
  if (def.place === 'live') { MS.bet = { kind: 'bet', id, def, T: fresh(def), spent: 0, lastSlack: G.op?.slack ?? 0 }; armed(MS.bet); return MS.bet; }
  return begin('trial', id, def, def.place);
}
const fresh = def => ({ id: def.id, t: 0, spent: 0, hits: 0 });
function armed(b) {
  wireAll(b.def);
  b.def.setup?.(b.T, api(b));
  sayTrial(b, 'intro');
}

// The run is under way (after its fade).
function on(r) {
  r.phase = 'on'; r.t = 0;
  if (r.leave) { leave(r, 'left'); return; }
  if (r.kind === 'replay') {
    const cfg = r.cfg;
    let step = cfg.step || 0;
    // Max's: at his console. If he cannot sit down now, the lesson opens on the step that asks her to.
    if (cfg.place === 'console') { G.on.toMax?.(); if (G.control === 'tick' && cfg.from != null) step = cfg.from; }
    r.L = replayBegin(r.id, step);
    if (!r.L) { leave(r, 'off'); return; }
    if (r.yard) r.L.yard = r.yard;
    return;
  }
  r.T = fresh(r.def);
  wireAll(r.def);
  r.def.setup?.(r.T, api(r));
  sayTrial(r, 'intro');
}

// A fail says why, when the Trial has a line for that reason (fails: { 'TOO SLOW': ..., 'ONLY': ... }; a count on the
// end of the reason is dropped to look it up), else its plain fail line.
function sayTrial(r, key, why) {
  const L = TRIAL_LINES[r.def.id], f = key === 'fail' && why && L?.fails;
  const text = byDevice((f && (f[why] || f[String(why).replace(/\s*\d+$/, '')])) || L?.[key]);
  if (!text) return;
  r.line = { text, t: G.t };
  if (r.def.kind === 'bet') { if (!tickSay(text, { dur: 5, log: true })) feed(`${Nm.max}: "${text}"`); }
  else if (key !== 'intro') feed(`${teacher(r.id)}: "${text}"`);      // (her opening words are on the Trial's card)
}
function float(text) {
  const q = p();
  if (q && text) G.floaters.push({ x: q.x, y: q.y, up: 40, owner: q, text, t: 0, life: 0.9 });
}
// What a Trial's checks may do (src/trials.js).
function api(r) {
  return r.api || (r.api = {
    pass: T => settle(r, 'pass'),
    fail: (T, why) => settle(r, 'fail', why),
    float,
    mark: at => { r.mark = at; },
    spawn: (opts = {}) => {
      const q = p(), u = spawnGuard(q, { quiet: true });
      u.trial = true; u.gun = false; u.callCd = 1e9; u.replay = true;
      if (!opts.ordinary) lessonGuard(u, null);
      if (r.yard && !r.yard.fallback) u.yard = { x: r.yard.x, y: r.yard.y };
      return u;
    },
  });
}

// One listener per bus event any Trial listens for, wired the first time a Trial that wants it begins. The run's
// own state and the api come after the event's own arguments.
const wired = new Set();
function wireAll(def) {
  for (const name of Object.keys(def.on || {})) {
    if (wired.has(name)) continue;
    wired.add(name);
    listen(name, (...a) => {
      for (const r of [MS.run, MS.bet]) {
        if (!r || !r.T || r.phase === 'in' || r.phase === 'out' || r.kind === 'replay') continue;
        const h = r.def.on?.[name];
        if (h) h(r.T, ...a, api(r));
      }
    });
  }
}

// A Trial (or a Bet) is settled: passed (graded, its best kept), failed (ungraded), lapsed, or left.
function settle(r, how, why) {
  if (r.done) return;
  r.done = true;
  if (how === 'pass') {
    const g = Math.max(1, Math.min(3, r.def.grade ? r.def.grade(r.T) | 0 : 2));
    MS.best[r.id] = Math.max(MS.best[r.id] || 0, g);
    MS.last = { id: r.id, trial: r.def.id, how, grade: g, t: G.t };
    sayTrial(r, 'pass'); try { sfx('tick'); } catch (e) { /* */ }
    checkpoint();
  } else {
    MS.last = { id: r.id, trial: r.def.id, how, t: G.t };
    if (how === 'fail') { float(why); sayTrial(r, 'fail', why); }
    else if (how === 'lapsed') feed(`${teacher(r.id)}: "${RUN.lapsed}"`);
  }
  track('trial', { id: r.def.id, lesson: r.id, result: how, grade: MS.last.grade | 0, bet: r === MS.bet });
  if (r === MS.bet) { MS.bet = null; return; }
  leave(r, how);
}
// The run ends: everything it touched is put back, and (Ruth's) a fade takes her back to where she stood.
function leave(r, how) {
  if (MS.run !== r || r.phase === 'out') return;
  if (LS.active && LS.active === r.L) endReplay('off');
  for (const u of G.ushers) if (u.trial || u.lesson) u.leaving = true;
  // Anything real that came in during the run (a story Watcher in someone's hands) is sent off, its host let go.
  for (const u of G.ushers) if (!r.snap.ushers.has(u.id) && !u.trial && !u.lesson && u.alive) { u.leaving = true; if (u.host) u.dying = u.dying || 0.01; }
  if (r.mark && G.goHere === r.mark) G.goHere = null;
  restoreStory(r.snap); settleSlack(r);
  if (G.control === 'tick') G.on.toIris?.();
  // (Stage 5, where she stood too: else a run in the street walks her off from a Warden kept waiting.)
  if (r.place === 'yard' || r.place === 'tower' || (r.place === 'here' && r.snap.warden)) {
    r.phase = 'out';
    fadeThen(() => { const at = clearSpot(r.snap, r.snap.roof); putAt(at.x, at.y, r.snap.facing); if (!r.snap.roof) stepAside(at); p().roof = r.snap.roof; p().roofHeight = r.snap.roofHeight; restoreBody(r.snap); restoreStory(r.snap); });
    return;
  }
  restoreBody(r.snap);
  MS.run = null; LS.busy = false; G.wardenWait = false; practiceEnd();
}
// Leave the run now (the page's row, Backspace held, the pause menu): nothing is graded.
export function leaveRun() {
  const r = MS.run;
  if (r && r.phase === 'in') { r.leave = true; return true; }      // (mid-fade: it turns straight back)
  if (r && r.phase === 'on') { if (r.kind === 'replay') leave(r, 'left'); else settle(r, 'left'); feed(`${teacher(r.id)}: "${RUN.left}"`); return true; }
  if (MS.bet) { settle(MS.bet, 'left'); return true; }
  return false;
}
// A knockout in a run costs nothing (src/story.js playerKO): a Trial ends ungraded, a replay goes on.
export function runSafe(by) {
  const r = MS.run;
  return !!(r && r.phase === 'on' && (!by || by.lesson || by.trial));
}
export function runKO() {
  const r = MS.run;
  feed(`${teacher(r?.id)}: "${RUN.ko}"`);
  if (r && r.kind === 'trial') settle(r, 'fail', 'DOWN');
  for (const u of G.ushers) if ((u.lesson || u.trial) && u.target === p()) { u.atk.phase = 'idle'; u.atk.t = 0; u.hold = Math.max(u.hold || 0, 2.5); }
  return KO_STAND;
}
// The story moved on under a run (the Warden walked in, the step changed: everyone was out and Ruth spoke while the
// notes were up). The run ends, and what the story did since is kept: never the step, the Warden or the climax as
// they stood before it (r.story).
function storyMoved(r) {
  r.story = true; r.snap.warden = null; r.snap.climax = null; G.wardenWait = false;
  if (r.phase === 'out') return;
  if (r.kind === 'replay') leave(r, 'off'); else settle(r, 'off');
}
// The story wants the street (a stand, a set piece, a real Watcher on her): the run gives way. (The Warden waits
// while a run is on: G.wardenWait. One that is somehow on her all the same still ends it.)
function intruded(r) {
  if (G.stand || G.beat || (!G.wardenWait && wardenOut())) return true;
  if (r.place !== 'console' && (G.realm !== 'sim' || G.control !== 'wren')) return true;
  const q = p();
  return G.ushers.some(u => live(u) && !u.leaving && !u.away && !u.dying && u.target === q && !u.lesson && !u.trial);
}

// Batch H (the Trials were never announced): once, after the second rescue, at a moment a Trial could start right
// there, Ruth says where they are. Kept in the story's flags (G.story.trialsTold), so it is never said twice.
export const TRIALS_AFTER = 2;
export function trialsDue() {
  if (!LS.on || G.story?.trialsTold || G.stage !== 4 || (G.freed?.length || 0) < TRIALS_AFTER || MS.run || MS.bet) return false;
  if ((G.banner && G.t - G.banner.t0 < 6) || (G.tickLine && G.tickLine.until > G.t)) return false;      // (one voice at a time)
  return ORDER.some(id => { const t = trialOf(id); return t && t.kind !== 'bet' && trialWhyNot(id) === ''; });
}
function tellTrials() {
  if (!trialsDue()) return;
  G.story.trialsTold = true; checkpoint();
  feed(`${Nm.ruth}: "${byDevice(RUN.trialsTold)}"`);
}
export function updateMastery(dt) {
  tellTrials();
  const r = MS.run;
  if (MS.bet) betTick(MS.bet, dt);
  if (r && !r.story && (G.stage !== r.snap.stage || (!r.snap.warden && wardenOut()))) storyMoved(r);
  G.wardenWait = !!r && !r.story;
  if (!r) { LS.busy = false; return; }
  if (r.phase === 'in') { if (!G.fade) leave(r, 'off'); return; }          // (the fade was taken over: nothing began)
  if (r.phase === 'out') { if (!G.fade) { MS.run = null; LS.busy = false; G.wardenWait = false; practiceEnd(); } return; }
  if (G.dialog) return;                                                     // (a conversation: the run waits)
  r.t += dt;
  slackSeen(r);
  if (r.kind === 'replay') {
    if (LS.active !== r.L) { leave(r, LS.last?.how === 'pass' ? 'pass' : 'off'); return; }
    if (intruded(r)) { leave(r, 'off'); return; }
    if (r.cfg.foe) keepFoe(r, dt);
    if (r.t > REPLAY_WINDOW) { feed(`${teacher(r.id)}: "${RUN.lapsed}"`); leave(r, 'lapsed'); }
    return;
  }
  const T = r.T;
  T.t += dt; T.spent = r.spent;
  if (intruded(r)) { settle(r, 'off'); return; }
  if (r.def.window && T.t > r.def.window) { settle(r, 'lapsed'); return; }
  r.def.update?.(T, dt, api(r));
  if (MS.run !== r) return;
  G.goHere = r.mark || null;
  // Leave: Backspace held a second (keys). The pad and glass leave from the pause menu.
  if (!down('Backspace')) MS.holdArm = false; else if (hit('Backspace')) MS.holdArm = true;
  MS.holdT = MS.holdArm && down('Backspace') ? MS.holdT + dt : 0;
  if (MS.holdT >= 1) { MS.holdT = 0; leaveRun(); }
}
function betTick(b, dt) {
  const s = G.op?.slack ?? 0; if (s < b.lastSlack) b.spent += b.lastSlack - s; b.lastSlack = s;
  b.T.t += dt; b.T.spent = b.spent;
  if (G.stage !== 4) { settle(b, 'off'); return; }
  b.def.update?.(b.T, dt, api(b));
}
// A fight lesson replayed keeps one practice Watcher about (beaten early, another steps out a moment later).
function keepFoe(r, dt) {
  const q = p();
  if (G.ushers.some(u => u.lesson && live(u) && !u.leaving && !u.dying && u.target === q)) { r.gone = 0; return; }
  if ((r.gone = (r.gone || 0) + dt) < 1.5) return;
  r.gone = 0;
  const u = lessonGuard(spawnGuard(q, { quiet: true }), null);
  u.replay = true;
  if (r.yard && !r.yard.fallback) u.yard = { x: r.yard.x, y: r.yard.y };
}

// The pause menu's rows while a Trial runs or a Bet is on (src/ui/menu.js).
export function masteryRows() {
  const rows = [];
  if (MS.run && MS.run.kind === 'trial' && MS.run.phase === 'on') rows.push({ name: RUN.leaveTrial, note: TRIAL_LINES[MS.run.def.id]?.title || '', go: leaveRun });
  if (MS.bet) rows.push({ name: RUN.dropBet, note: TRIAL_LINES[MS.bet.def.id]?.title || '', go: () => settle(MS.bet, 'left') });
  return rows;
}
export const replayRun = () => !!(MS.run && MS.run.kind === 'replay');
// What the objective says while a replay or a Trial is on (src/ui/instruments.js goalText): the practice's own goal,
// as its card says it, never the story's (Batch I: "Convince someone, wake them..." stood over a Quiet Yard replay).
// Nothing while it fades in or out; null with no run on (a Bet is played in the real street: the story's objective
// stays). The story's objective is never changed, so it is simply there again when the run ends.
export function practiceGoal() {
  const r = MS.run;
  if (!r) return null;
  if (r.phase !== 'on') return '';
  if (r.kind === 'replay') {
    const s = LS.active && LS.active === r.L ? cardState() : null;
    if (!s) return '';
    return s.items ? (s.items.find(i => !i.done) || s.items[s.items.length - 1]).text : s.goal || '';
  }
  return byDevice(TRIAL_LINES[r.def.id]?.goal) || '';
}

// The card while a Trial runs, or the slim strip while a Bet is on (src/ui/lesson.js).
export function trialCard() {
  const r = MS.run && MS.run.kind === 'trial' && MS.run.phase === 'on' && MS.run.T ? MS.run : MS.bet;
  if (!r || !r.T) return null;
  const tl = TRIAL_LINES[r.def.id] || {};
  const [have, need] = r.def.tally ? r.def.tally(r.T) : [0, 0];
  return {
    bet: r === MS.bet, teacher: (r.def.kind === 'bet' ? Nm.max : teacher(r.id)).toUpperCase(), kind: r.def.kind === 'bet' ? PAGE.bet : PAGE.trial,
    title: tl.title || r.def.id, goal: byDevice(tl.goal), have, need, clock: r.def.clock ? r.T.t : null,
    line: r.line && G.t - r.line.t < 6 && r.line.text !== byDevice(tl.goal) ? r.line.text : '', age: r.T.t, spent: Math.round(r.spent),
  };
}
// What just happened to a Trial, for a moment (the card says the grade, or FAILED).
export function trialWord() {
  const l = MS.last;
  if (!l || G.t - l.t > 3.2 || (l.how !== 'pass' && l.how !== 'fail')) return null;
  return { title: TRIAL_LINES[l.trial]?.title || l.trial, how: l.how, grade: l.grade || 0, age: G.t - l.t };
}

/* ---------- Settings › Assist: the slower world ---------- */

// The City's speed: four-fifths with Settings › Slower world on (src/main.js scales the game's step by it).
// (The City runs while she is in it or Max watches it on his feed: only walking the Hall is at full speed.)
export const worldRate = () => (getSetting('assistSlow') && G.started && !G.over && (G.realm === 'sim' || !!G.watch) ? SLOW_WORLD : 1);

/* ---------- saving ---------- */

// The best Trial/Bet grade of each lesson, one character per lesson in ORDER ('' when none).
export function masteryWord() { return ORDER.map(id => MS.best[id] | 0).join('').replace(/0+$/, ''); }
export const cleanMastery = v => (typeof v === 'string' && /^[0-3]{1,40}$/.test(v) ? v : null);
export function initMastery() {
  Object.assign(MS, { best: {}, run: null, bet: null, sel: 0, msg: null, last: null, holdT: 0, holdArm: false });
  LS.busy = false; G.wardenWait = false; practiceEnd();
  G.mastery = MS;
  G.on.masteryRows = masteryRows; G.on.runSafe = runSafe; G.on.runKO = runKO; G.on.masteryCapture = masteryCapture;
}
// Continue: the best grades as saved (an older save has none: every Trial untried).
export function masteryBack(save) {
  initMastery();
  const w = cleanMastery(save?.lt);
  if (w) [...w].forEach((c, i) => { const id = ORDER[i]; if (id && +c > 0) MS.best[id] = +c; });
}

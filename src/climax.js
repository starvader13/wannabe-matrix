// The climax (story treatment §6, §3 Step 6, §7): the Warden's last quarter, the Filing, the gap between ticks,
// the finish, four eleven with Adrian, and Lethe's cabinet. The lines are in src/script/climax.js.
//
//   the Filing  at a quarter of its health the Warden's next grab cannot be dodged. It lifts Iris, the picture washes
//               gold, the HUD goes, her stick does nothing. Lethe and Adrian's voice talk her down, then Charon says
//               "It only ticks", and the game waits for {focus}. Nothing is lost by waiting: the hint comes after four
//               quiet seconds, then Argus, and in the end Lethe files her (put back under, the Warden still waiting).
//   the gap     focus pressed in the grip: the whole world stops (Shades, cars, the stutter, the tower's hand), the
//               street shows its gold seams and every Shade's next blow as a ghost, the grip opens, and rank 6 is hers.
//               While the Warden stands, focus does not drain, the late-dodge window is wider and Stop costs nothing.
//   the finish  at no health the Warden kneels. "Hold his hand", and it comes apart.
//   four eleven sit down across from Adrian at the café window table. The clock ticks. He walks out on his own.
// G.story flags owned here: filed (the turning point happened), met411 (she sat with him, the clock moved), told411
// (he said his piece and got up to walk out). Read defensively: stayed,
// inesLie, silent and eliasPromise are other builds' flags, and a missing one simply skips its page.
import { G, feed, tally, think, emit } from './state.js';
import { dist } from './util.js';
import { live } from './combat.js';
import { sfx, lateWord } from './audio.js';
import { hit } from './input.js';
import { say } from './ui.js';
import { tickSay } from './tick.js';
import { plaza, roomAt, girth } from './world.js';
import { raised } from './roofs.js';
import { order, wake, wardenApart, restoreFreed, cafeSeat, seatAdrian, sitDown } from './agents.js';
import { resetAction, sitIn, standUp } from './player.js';
import { checkpoint } from './checkpoint.js';
import { hall, adrianStand } from './hall.js';
import * as L from './script/climax.js';
import { lead } from './camp.js';
import { CABINET_CAMP, END_CAMP } from './script/camp.js';
import { Nm } from './names.js';
import { inStepExtras } from './extras.js';

export const story = () => (G.story ??= {});
const FOCUS_AT = L.FILING[L.FILING.length - 1][0];      // the press is taken from Charon's line on
const SOFT = 4, NUDGE = 14, FILE = 34;                     // seconds after that: the cue, Argus, Lethe gives up
const STOP = 4.6;                                          // how long the world stands still, in real seconds

// A voice from somewhere else, drawn with the subtitles (src/ui/notices.js): Adrian through the Warden, Charon from the Hall.
// cine: one of the story's key lines, set large in the middle of the picture (notices.js cinema) rather than in the
// corner. One line at a time: the next one takes the place of the last, as subtitles do. The feed keeps a copy.
export function voice(who, text, dur = 6, cine = false) {
  G.voice = { who, text, until: G.t + dur, t0: G.t, cine };
  feed(`${who}: "${text}"`);
}

export function initClimax() {
  G.filing = null; G.gapStop = 0; G.seeing = 0; G.wash = 0; G.between = false; G.voice = null; scene = null;
  G.on.wardenDown = wardenDown;
  G.on.heldFrame = heldFrame;
}

/* ---------- the Warden's last quarter ---------- */

const say1 = (who, text) => voice(who === 'lethe' ? Nm.control : who === 'adrian' ? 'Adrian' : Nm.ruth, text, who === 'charon' ? 7 : who === 'lethe' ? 6 : 5.5, true);

function wardenStep(dt, K, p) {
  const f = G.filing;
  if (!K || !K.alive || K.leaving) { if (f && f.phase !== 'gap') drop(K); return; }
  if (f) filing(dt, f, K, p);
  if (K.kneel) { K.atk.phase = 'idle'; K.aimT = 0; K.moving = false; return; }
  if (K.spawnT > 0) return;
  const a = G.arc, worn = !!(K.host && K.host.kin), frac = K.hp / K.maxHp;
  if (!a.k75 && frac <= 0.75) {
    a.k75 = true;
    if (worn) { voice('Adrian', L.AT75.adrian, 6, true); tickSay(L.AT75.argus, { dur: 7, log: true }); }
  }
  if (!G.filing && frac <= 0.25 && armable()) G.filing = { phase: 'reach', t: 0 };
}
const armable = () => G.rank < 6 && !story().filed && G.stage === 5;

function filing(dt, f, K, p) {
  f.t += dt;
  if (f.phase === 'reach') {
    // Up out of reach (a roof, a leap, high on a wall or a catch, early in a fall: src/roofs.js raised), it waits.
    if (p.away || p.ko > 0 || G.realm !== 'sim' || raised(p) || K.stun > 0) return;
    const d = dist(K, p), swing = K.atk.phase === 'windup' && K.atk.t < 0.16;
    // The next grab: it does not miss. (It also reaches for her if she keeps just out of a swing for long enough.)
    if (d < 150 && (swing || f.now || (f.t > 6 && d < 110))) grab(f, K, p);
    return;
  }
  if (f.phase === 'held') {
    // Knocked off her (a camp fighter, Argus's trip), or she was put down some other way: let go cleanly, and it
    // tries again on its next swing.
    if (K.stun > 0 || p.ko > 0 || p.away || G.realm !== 'sim') { drop(K); G.filing = { phase: 'reach', t: 0 }; return; }
    K.grip = true; K.atk.phase = 'idle'; K.moving = false; K.facing = Math.atan2(p.y - K.y, p.x - K.x);
    // In its hand: drawn towards it, lifted, and her hands drifting on their own (the "hands" clue, called back).
    const reach = K.r + p.r + 6, d = dist(K, p) || 1, k = Math.min(1, dt * 3);
    const tx = K.x + (p.x - K.x) / d * reach, ty = K.y + (p.y - K.y) / d * reach;
    const nx = p.x + (tx - p.x) * k, ny = p.y + (ty - p.y) * k;
    if (roomAt(nx, ny, girth(p))) { p.x = nx; p.y = ny; }          // never into a wall or a trunk
    p.raised = Math.min(1, (p.raised || 0) + dt * 1.6);
    p.facing = Math.atan2(K.y - p.y, K.x - p.x) + Math.sin(G.t * 0.9) * 0.25;
    p.iframes = Math.max(p.iframes || 0, 0.3); p.hp = Math.max(p.hp, 1);
    G.wash = Math.min(1, G.wash + dt / 1.2);
    while (f.said < L.FILING.length && f.t >= L.FILING[f.said][0]) { const [, who, text] = L.FILING[f.said++]; if (who !== 'adrian' || (K.host && K.host.kin)) say1(who, text); }
    const w = f.t - FOCUS_AT;
    f.open = w >= 0;
    f.cue = w >= NUDGE ? 2 : w >= SOFT ? 1 : 0;
    if (w >= NUDGE && !f.nudged) { f.nudged = true; tickSay(L.NUDGE.argus, { dur: 8, log: true }); }
    if (w >= FILE) {
      // Nothing came. Lethe files her: back under, on her doorstep. The Warden is still out there, and still a quarter.
      drop(K); G.filing = null;
      G.on.takenBack(L.NUDGE.filed);
    }
    return;
  }
  // The gap: the late voice, word by word, then Argus, then it is over.
  const n = Math.min(L.GAP.lethe.length, 1 + Math.floor(f.t / 1.1));
  if (n !== f.words) {
    // Lethe arrives late, one word at a time, in the same large subtitle (it fades in once, then grows).
    const t0 = f.words && G.voice && G.voice.who === Nm.control ? G.voice.t0 : G.t;
    f.words = n; G.voice = { who: Nm.control, text: L.GAP.lethe.slice(0, n).join(' '), words: L.GAP.lethe.slice(0, n), until: G.t + 5, t0, cine: true, late: true };
    lateWord(n - 1, L.GAP.lethe.length);                   // and each word lower and slower than the last
    if (n === L.GAP.lethe.length) feed(`${Nm.control}: "${G.voice.text}"`);
  }
  p.raised = Math.max(0, (p.raised || 0) - dt * 4);
  if (f.t >= STOP + 2 && !f.laughed) { f.laughed = true; tickSay(L.GAP.argus, { dur: 6, log: true }); G.filing = null; }
}

function grab(f, K, p) {
  resetAction(p, true);
  p.channel = null; p.auto = false; p.focusOn = false; p.perfectT = p.counterT = 0; p.charging = false; p.holdT = 0;
  p.vx = p.vy = p.kx = p.ky = 0;
  K.atk.phase = 'idle'; K.grip = true; K.chain = 0;
  Object.assign(f, { phase: 'held', t: 0, said: 0, open: false, cue: 0, nudged: false });
  G.slow = false; sfx('glitch');
  G.floaters.push({ x: p.x, y: p.y, up: 34, owner: p, text: 'CAUGHT', t: 0, life: 1.2 });
  emit('filing', K);
}

// Let go: the grip, the lift, the wash (it fades on its own).
function drop(K) {
  if (K) K.grip = false;
  if (G.player) G.player.raised = 0;
  if (G.filing && G.filing.phase === 'gap') G.gapStop = 0;
}

// Asked by src/player.js every frame she is held: nothing she does moves her. Only {focus}, once it is time.
function heldFrame(p) {
  p.vx = p.vy = 0; p.moving = false; p.focusOn = false;
  const f = G.filing;
  if (f && f.phase === 'held' && f.open && hit('KeyQ')) openGap(f);
}

function openGap(f) {
  const p = G.player, K = G.registrar, S = story(), cue = f.cue || 0;      // (how much help it took: the chalk grade)
  Object.assign(f, { phase: 'gap', t: 0, words: 0, laughed: false, cue: 0 });
  S.filed = true; G.rank = 6; checkpoint();
  if (K) { K.grip = false; K.atk.phase = 'idle'; K.stun = Math.max(K.stun, 0.8); }      // her hand moved between ticks: the grip opens
  p.focusOn = true; p.focus = 100; p.iframes = Math.max(p.iframes || 0, 1.2);
  G.gapStop = STOP; G.stutter = 0; G.wash = 0; G.slow = true;
  // The two Lethe spent at half are hollow now: one sweep takes them.
  for (const u of G.ushers) if (u.host && u.target === p && live(u) && !u.leaving) u.hp = Math.min(u.hp, 6);
  think(L.GAP.think, 7, { story: true });
  G.banner = { ...L.GAP.banner, t0: G.t };
  sfx('perfect');
  emit('gap', cue);                                               // (src/lessons.js L26: Between ticks, in chalk)
}

// Its health reached nothing (src/agents.js). Before the Filing has happened it does not go down: it grabs instead.
function wardenDown(K) {
  const p = G.player, f = G.filing;
  if (K.kneel || K.leaving) return;
  if (G.wardenWait) { K.hp = Math.max(1, K.hp); return; }      // (practice: nothing of the climax moves)
  if (armable() || (f && f.phase === 'held')) {
    K.hp = 1;
    if (!G.filing) G.filing = { phase: 'reach', t: 0 };
    if (G.filing.phase === 'reach' && dist(K, p) < 150) G.filing.now = true;
    return;
  }
  if (!(K.host && K.host.kin)) { wardenApart(K); return; }
  // Wearing Adrian: it kneels, and its hands are his.
  K.kneel = true; K.hp = 0; K.atk.phase = 'idle'; K.aimT = 0; K.chain = 0; K.grip = false;
  G.floaters.push({ x: K.x, y: K.y, up: 40, owner: K, text: 'IT KNEELS', t: 0, life: 1.6 });
  sfx('clear');
}

/* ---------- four eleven ---------- */

const adrian = () => G.residents.find(r => r.kin && live(r) && !r.out);
// Out means walked out: a missing Adrian is never taken for one who got out (step6 puts him back at his table).
const isOut = () => G.freed.some(r => r.kin);
const missing = () => { const k = G.residents.find(r => r.kin); return !k || !k.alive || k.dying > 0; };
// The window table: his own chair at the café (agents.js cafeSeat, where he starts every afternoon). One seat for
// the whole story: the stay at the tower walks Iris to the chair across from it, and four eleven happens there.
export const seatOf = a => (a && a.seat) || G.cafeSeat || cafeSeat();

let scene = null, steerT = 0;
function step6(dt) {
  const S = story();
  G.heat.clear(); G.op.owed = 0;                                       // Lethe has let go: it sends nobody now
  for (const u of G.ushers) if (u.target === G.player && !u.leaving) u.leaving = true;
  if (scene) { G.objective = L.STEP6.listen; playScene(dt); return; }      // not "sit with him" while she is sitting with him
  const a = adrian();
  if (!a) {
    if (isOut()) { if (!G.won) won(); G.objective = L.STEP6.logout; return; }
    if (missing()) seatAdrian();                                       // never lost: back in his chair
    G.objective = L.STEP6.sit; return;
  }
  if (a.dazed) { G.objective = L.STEP6.walk; return; }
  if (S.met411) { G.objective = L.STEP6.walk; return; }
  G.objective = L.STEP6.sit;
  if (a.stun > 0 || G.player.channel) return;
  // He goes back to his table, and waits there.
  const seat = seatOf(a);
  if (dist(a, seat) > 14) {
    steerT -= dt;
    if (steerT <= 0 && (a.act.type !== 'goto' || !a.path)) { steerT = 1; if (!order(a, 'goto', seat) && dist(a, seat) > 40) { a.x = seat.x; a.y = seat.y; a.path = null; } }
  } else if (!(a.act.seat && a.act.phase === 'do')) { a.seat ??= seat; sitDown(a); a.moving = false; }     // in his chair, sitting
}
const seated = a => dist(a, seatOf(a)) < 40;

function sit(a) {
  const p = G.player;
  p.channel = { t: 0, total: 2, label: L.STEP6.channel, anchor: a, done() {
    if (!live(a) || a.awake) return;
    story().met411 = true; checkpoint();
    // She sits down across from him: in her chair, facing him over the table, held there until he gets up.
    const seat = seatOf(a);
    if (!(a.act.seat && a.act.phase === 'do')) { a.seat ??= seat; sitDown(a); }
    if (seat.hers) sitIn(p, seat.hers, true);
    // The tower clock ticks, and the whole street looks up together. This time Lethe is not turning them.
    sfx('tick');
    const at = { x: plaza.tower.x, y: plaza.tower.y };
    for (const r of G.residents) if (live(r) && !r.dazed && r !== a && dist(r, p) < 1400) r.inStep = { from: G.t + Math.random() * 0.25, until: G.t + 4.5, at };
    inStepExtras(at, 1400, 4.5, 0);                           // and the passers-by with them (src/extras.js)
    G.voice = { who: L.STEP6.at, text: L.STEP6.tick, until: G.t + 2.3, t0: G.t, cine: true }; feed(L.STEP6.tick, 'good');
    scene = { t: 0, step: 0, a }; G.objective = L.STEP6.listen;
    G.clockLook = G.t + 2.4;                                   // the camera turns to the tower as it ticks (src/render3d.js sceneShot)
  } };
}

function playScene(dt) {
  const s = scene, a = s.a;
  if (!a.alive || a.out) { scene = null; standUp(G.player); return; }
  s.t += dt;
  if (s.step === 0 && s.t >= 2.4) {
    s.step = 1;
    say('Adrian', L.ADRIAN_411((story().stayed | 0) >= 1), () => { voice('Iris', L.IRIS_411, 3.1, true); s.step = 2; s.t = 0; }, 'your father · four eleven');
  } else if (s.step === 2 && s.t >= 3.2) {
    s.step = 3;
    say('Adrian', [L.ADRIAN_WALK], () => { scene = null; walkOut(a); }, 'your father · four eleven');
  }
}

// Awake, with no wave: he follows her to the tower on his own feet (src/persuade.js steadies anyone with no stand).
function walkOut(a) {
  standUp(G.player);                                                   // he gets up, and so does she
  if (!live(a) || a.awake) return;
  story().told411 = true; checkpoint();                                // the conversation is had: a Continue keeps it
  const at = G.feed[0];
  wake(a);
  if (G.feed[0] !== at && /woke up/.test(G.feed[0].text)) G.feed.shift();      // the usual "has no idea where they are" is not him
  tally(L.STEP6.lethe, 8);
}

// He walked out (story.js hears 'out' for him): the clock has moved, and the district knows it.
export function adrianOut(a) {
  G.pending = G.pending.filter(x => x.res !== a);                    // nobody stands in for him
  feed(L.STEP6.out, 'good');
  won();
  checkpoint();
}
function won() { G.won = true; G.wonT = G.t; G.objective = L.STEP6.logout; sfx('perfect'); }

/* ---------- prompts ---------- */

// What E does here and now, ahead of everything else story.js would offer.
export function climaxHint(p) {
  const K = G.registrar;
  if (G.stage === 5 && K && K.kneel && K.alive && !K.leaving && dist(p, K) < 60) return { kind: 'hold', ref: K, x: K.x, y: K.y, text: L.FINISH.prompt };
  if (G.stage !== 6 || scene || story().met411) return null;
  const a = adrian();
  if (!a || a.dazed || dist(p, a) > 52) return null;
  return seated(a) && !(a.stun > 0) ? { kind: 'sit', ref: a, x: a.x, y: a.y, text: L.STEP6.prompt } : { kind: 'going', ref: a, x: a.x, y: a.y, text: L.STEP6.going };
}
export function climaxInteract(h) {
  const p = G.player;
  if (h.kind === 'hold') {
    const K = h.ref;
    p.channel = { t: 0, total: 1.5, label: L.FINISH.channel, anchor: K, done() { if (K.alive && K.kneel && !K.leaving) wardenApart(K); } };
    return true;
  }
  if (h.kind === 'sit') { sit(h.ref); return true; }
  if (h.kind === 'going') { think(L.STEP6.notYet, 4); return true; }
  return false;
}

/* ---------- each frame ---------- */

export function updateClimax(dt) {
  const p = G.player, K = G.registrar;
  G.between = G.rank >= 6 && G.stage === 5 && !!K && K.alive && !K.leaving;
  if (G.gapStop > 0) { G.gapStop = Math.max(0, G.gapStop - dt); G.stutter = 0; }
  if (G.realm !== 'sim' || !p) { G.seeing = 0; G.wash = 0; return; }
  if (G.stage === 5) { if (!G.wardenWait) wardenStep(dt, K, p); }     // (it waits while she practises: src/mastery.js)
  else if (G.filing) { drop(K); G.filing = null; }
  if (G.stage === 6) step6(dt);
  if (!(G.filing && G.filing.phase === 'held')) G.wash = Math.max(0, (G.wash || 0) - dt * 2);
  // How much of the seam view is on: all of it while the world stands still, a little while she holds time open after.
  const want = G.gapStop > 0 ? 1 : G.between && p.focusOn ? 0.45 : 0;
  G.seeing += (want - G.seeing) * Math.min(1, dt * (want > G.seeing ? 10 : 3));
  if (G.seeing < 0.01) G.seeing = 0;
}

// From a checkpoint: no half-played Filing, and a four eleven already sat through stays sat through.
export function resumeClimax() {
  initClimax();
  if (G.stage !== 6) return;
  if (G.freed.some(r => r.kin)) { G.pending = G.pending.filter(x => !x.res.kin); G.won = true; G.wonT = -99; return; }
  const a = G.residents.find(r => r.kin && r.alive), S = story();
  if (!a) return;
  // Saved before he had said his piece (she had only sat down): the clock goes back a minute and she sits again.
  if (S.met411 && !S.told411) { S.met411 = false; return; }
  // Saved on the way to the tower: he is awake beside her, and walks out on his own feet when she takes him there.
  if (S.told411) {
    const p = G.player;
    Object.assign(a, { awake: true, dazed: true, steady: true, follow: true, stay: false, x: p.x + 18, y: p.y + 10, path: null, kx: 0, ky: 0 });
    a.act = { type: 'dazed', t: 0.5 };
    G.pending = G.pending.filter(x => x.res !== a);
  }
}

/* ---------- Lethe's cabinet, and the endings ---------- */

function end(win, title, lines) { G.over = { win, title, lines }; G.dialog = null; sfx(win ? 'perfect' : 'ko'); }

// How the camp leans colours what Lethe says and how the story ends: one page, one line, never a different ending.
const campLean = () => (G.camp && G.camp.members.length ? lead(G.camp) : null);
const withCamp = (ending, choice) => {
  const k = campLean();
  if (!k) return ending;
  const lines = ending.lines.slice(); lines.splice(lines.length - 1, 0, END_CAMP[choice][k]);
  return { ...ending, lines };
};
const campPage = (pages, k) => { if (k) pages.splice(pages.length - 1, 0, CABINET_CAMP[k]); return pages; };
// "Adrian stands beside you" only when he does: at his place by the cabinet (src/hall.js adrianStand), near her.
export function cabinetSub() {
  const ad = adrianStand(), m = hall.me;
  return ad && m && Math.hypot(ad.x - m.x, ad.y - m.y) < 200 ? L.CABINET_SUB : L.CABINET_SUB_ALONE;
}
// Everyone the breaker wakes: the Hall's sleepers less those who walked out with her (the end screen's footer counts
// the same two numbers: "9 of 30 walked out with you", src/ui/screens.js).
export const stillUnder = () => Math.max(0, (G.pop | 0) - (G.woken | 0));
export function cabinet() {
  if (G.stage === 6 && !isOut()) { think(story().met411 ? L.STEP6.notOut : L.STEP6.notYet, 6); return; }
  const S = story(), promised = S.eliasPromise === true;
  const last = (word, ending) => () => {
    G.dialog = { speaker: Nm.control, sub: cabinetSub(), pages: [word], idx: 0, options: null, onEnd: () => end(true, ending.title, ending.lines) };
  };
  const lean = campLean();
  G.dialog = {
    speaker: Nm.control, sub: cabinetSub(), idx: 0, onEnd: null,
    pages: campPage(L.cabinetPages({
      n: G.freed.length, clean: !!(G.arc && G.arc.clean), seams: !!(G.arc && G.arc.splinters), stayed: (S.stayed | 0) >= 1, inesLie: S.inesLie === true,
      silent: Array.isArray(S.silent) ? S.silent.filter(x => typeof x === 'string' && x).slice(0, 3) : [],
    }), lean),
    options: [
      { label: L.CHOICES.breaker, fn: last(L.LAST_WORD.breaker, withCamp(L.ENDING_1(promised, stillUnder()), 'breaker')) },
      { label: L.CHOICES.door, fn: last(L.LAST_WORD.door, withCamp(L.ENDING_2(promised), 'door')) },
      { label: L.CHOICES.back, fn() { G.dialog = null; } },
    ],
  };
}

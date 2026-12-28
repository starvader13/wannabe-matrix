import { track, minutes } from './analytics.js';
import { G, feed, tally, roleCount, think, emit, listen } from './state.js';
import { T, PW, PH, buildings, plaza, lineClear } from './world.js';
import { dist, rand } from './util.js';
import { live } from './combat.js';
import { spawnGuard, spawnKeeper, describe, resettleDazed, takeBackOne, updateStandIns, spawnAlly, addHeat, sawShoot } from './agents.js';
import { say, scene } from './ui.js';
import * as SP from './script/spine.js';
import { initPersuade, sleepersWord, sleepersBack, residentMenu, updateStand, tryExtract, flow, pips, freedCount, ESC, holdName, WAKE_REACH, hideOnKO } from './persuade.js';
import { koCard } from './fair.js';
import { initOperator, startLoom, updateOperator } from './weft_host.js';
import { openConsole, closeConsole } from './console.js';
import { WALLS, deep, save } from './deep.js';
import { hall, enterHall, argusDue, backToCot, lockersWord, lockersBack, SWAP_LOCK, swapLocked } from './hall.js';
import { sfx } from './audio.js';
import { resetAction, sitIn } from './player.js';
import { initGrip, updateGrip, look } from './grip.js';
import { initTick, updateTick, tickSay } from './tick.js';
import { initArc, updateArc, beatText, keeperArrives, keeperFell, riseNearWarden, wardenBackOn, RISE } from './arc.js';
import { slipping } from './mind/tally.js';
import { LESSON } from './mind/fight.js';
import { checkpoint, STEPS, writeNow } from './checkpoint.js';
import { restoreFreed, goneForGood } from './agents.js';
import { streetSnapshot, resumeStreet, servedIris, SAVE_ROOM, say as streetSay } from './street.js';
import { initHacks, updateHacks, doorAt, slip, openFeed, closeFeed, anyUnlocked, knowUnlocked } from './hacks.js';
import { initClimax, updateClimax, resumeClimax, climaxHint, climaxInteract, cabinet, adrianOut } from './climax.js';
import { initRescues, updateRescues, arcadeRun, sixOut, streetScenes, campDue } from './rescues.js';
import { freedWords } from './script/rescues.js';
import { initCamp, updateCamp, resumeCamp, campSnapshot, settleBody, meetingCalled } from './camp.js';
import { getSetting } from './settings.js';
import { initCivic, CV, civicSnapshot, resumeCivic, irisAte, civicTag } from './civic.js';
import { Nm, Up, poss } from './names.js';
import { updateGuide, stepZeroLine, resetGuide, resumeGuide, towerFoot, updatePlaceGuide, placeLine } from './guide.js';
import { initMastery, updateMastery, runSafe, runKO, masteryCapture } from './mastery.js';
import { initLessons, updateLessons, beginFight, fightDone, holdSpawn, lessonSafe, lessonFight, lessonKO, lessonsWord, lessonsOn, chairTeaches, wallsDue, fightGoal, teachesFight, fightResolved } from './lessons.js';
import { updateNewMoves, seedKnown } from './ui/newmoves.js';
import { banner, updateBanners, bannersWaiting, resetBanners, bannersWord, bannersBack } from './banners.js';
import { SW, whyNot, whyNotBack, justClosed, onHer, wardenOn, swapFx, seatMax, sitDown, updateSwitching, nobodyYet } from './switching.js';

/* Story stages
   0  A perfect day: Lethe offers to play for you.
   1  The stutter: find the stranger by the clock tower, and choose: push the minute hand, or let Lethe keep her.
   2  Waking up: the Hall, the real world. Charon tells her where she is (the cot waits for it), then back in.
   3  Charon's lesson: beat the Shade Lethe sends.
   4  Convince people, wake them, defend them and walk them out, in three acts. Between rescues Lethe hits back
      with set pieces (arc.js): it counts the street, and Argus finds seams to run for.
   5  The Warden: the whole street turns, and Lethe spends people on her.
   6  Lethe's cabinet, in the real world: the ending.
   Losing: choosing Lethe twice at the clock tower (the blue ending). Knockouts only send her back to her doorstep. */

// Nobody explains anything at first. These are the things Iris can notice for herself.
export const CLUES = {
  hungry: 'You ate. You are exactly as hungry as you were before.',
  echo: 'They said exactly that last time. Word for word. Even the little laugh.',
  edge: 'You were walking out of town. Now you are walking back in. You do not remember turning round.',
  clock: 'Ten past four. It was ten past four when you got up.',
  cloud: 'That cloud again. Same shape, same path. You have started counting: forty-five seconds.',
  friend: SP.FRIEND_CLUE,
  father: SP.FATHER_CLUE,
  work: 'Three shifts today. You could not say what the workshop makes.',
  score: 'A new high score. It is always a new high score.',
  hands: `You took your hands back from ${Nm.control}. They kept moving for a moment on their own.`,
};
const NEED = 4;
// Where to look, in the order the screen suggests them. Any four will do.
export const LEADS = [
  ['clock', 'the clock tower'],
  ['father', 'your father, at the café'],
  ['hungry', 'eat at the café'],
  ['echo', 'talk to someone twice'],
  ['edge', 'the edge of town'],
  ['hands', `let ${Nm.control} play ({tally}), then stop her`],
  ['work', 'work some shifts'],
  ['cloud', 'watch the sky'],
];
function notice(id) {
  if (G.stage !== 0 || G.clues.includes(id)) return;
  G.clues.push(id);
  think(CLUES[id], 8, { story: true }); sfx('tick'); checkpoint();
  if (id === 'father') tally(SP.FATHER_LETHE, 10);                          // Lethe answers that one, once
  if (G.clues.length === 2) { const f = G.residents.find(r => r.friend); if (f) f.forgot = true; }    // Lethe tidies up your friend
  if (G.clues.length === NEED) G.crackIn = 7;
}
// One line from each person as they walk out, so they are people and not a count.
const OUT_LINES = {
  comfort: ['I am hungry. Properly hungry. I had forgotten that it is a feeling and not a crime.', 'Tins. You said there would be tins. Lead on.'],
  fear: ['It is cold. It is dark. And I am not frightened, which is the strangest thing.', 'Stay in front, like you said. I am right behind you.'],
  someone: ['They are on a cot out there. I am going to sit beside them until they wake.', 'Find me again when you go back in. I want to bring someone out myself.'],
  pride: ['I will admit it once: you saw it first. Do not expect me to say it twice.', 'My hands are shaking. Good. They are mine.'],
};
// Tips that appear the moment they are needed, instead of a list up front.
const TIPS = {
  windup: SP.TIP_WINDUP,
  late: SP.TIP_LATE,
  hit: 'Keep going. {strike} three times is a combo. {kick} is a heavy sweeping kick.',
  walls: 'The walls in here are only told to be walls. Face a building squarely. Hold {run} and keep pushing straight into the wall to climb. Up there, holding {run} carries you across to the next roof.',
};

// What Iris gains as people walk out, and how many it takes.
const RANKS = [...SP.RANK_TEXT,
  ['BETWEEN TICKS', `${Nm.control} looks once a tick. You live in between. Focus no longer drains while the Warden stands.`],     // not counted: earned in the Warden's hand (src/climax.js)
];
const RANK_AT = [0, 1, 2, 3, 4, 5];
const ACTS = SP.ACT_TEXT;
const exitPoint = () => ({ x: plaza.tower.x - 80, y: plaza.tower.y });

export function setStage(s) {        // (exported for the tests: tests/uxI-msg2.test.mjs plays the step-5 opening)
  if (G.started && s !== G.stage) track('story_step', { step: s, min: minutes() });      // (step 0 is new_game: src/main.js)
  G.stage = s;
  const p = G.player;
  checkpoint();                                   // every step of the story is a checkpoint
  if (s === 0) {
    resetGuide();
    tally(SP.HELLO_LETHE, 14);
    think(SP.HELLO_IRIS, 9, { story: true });
  } else if (s === 1) {
    G.stutter = 2.2; sfx('glitch');
    G.objective = ''; resetGuide();
    think(SP.STUTTER_IRIS, 12, { story: true });
    tally(SP.STUTTER_LETHE, 8);
  } else if (s === 2) {
    G.objective = '';                 // out here, nobody tells you what to do (and no literal "..." row in the feed: Batch H)
  } else if (s === 3) {
    G.unlocked = true; p.focus = 100;
    // (With Ruth's lesson to come, the objective waits for it and is then its step: src/lessons.js fightGoal.)
    G.objective = teachesFight() ? '' : fightLine();
    // With lessons on (src/lessons.js) Ruth takes her round to the Quiet Yard first and the lesson sends the Watcher.
    say(Nm.ruth, SP.LESSON, () => { tally(SP.LESSON_LETHE, 8); look({ speak: false }); if (!beginFight()) lessonWatcher(spawnGuard(p)); });
  } else if (s === 4) {
    // Ruth's fight is won: a practice Watcher still about (a retry sent a moment before) goes with it (Batch H).
    for (const u of G.ushers) if (u.lesson && !u.trial && u.target === p) u.leaving = true;
    G.op.unlocked = true;
    G.objective = stepFourLine();             // (the step's own line at once: not a general one, then this a moment later)
    startLoom();
    say(Nm.ruth, [SP.LESSON_DONE, ...SP.ESCORT], () => tally(SP.ESCORT_LETHE, 8));
  } else if (s === 5) {
    // After Ruth's word, not under it (Batch I: put up with her dialog it ran out unseen beneath it and on over Max's
    // how-to for the Warden). The step's first lines wait for it, as the script's lines they are (src/pace.js story).
    banner({ kicker: Up.district, title: `${Up.control} IS LOSING THE DISTRICT`, text: 'It has sent for the Warden.' }, 'urgent');
    G.objective = 'The Warden has come to reconcile you';
    tally('I have asked the Warden to reconcile you. It will use someone you know. I am sorry, Iris.', 10, { story: true, while: () => G.stage === 5 });
    feed('Something tall is walking in from the edge of the district.', 'bad');
    keeperArrives(spawnKeeper());
    G.stutter = 1.2; sfx('glitch');
  } else if (s === 6) {
    G.objective = 'Sit with your father. The café, the window table';       // src/climax.js keeps it current from here
    tally('I only did what you all asked. Come and say it to my face, then.', 14);
    feed('The Warden came apart. Adrian is on his knees, blinking.', 'good');
  }
}

/* ---------- moving between the game and the real world ---------- */

function go(to) { if (!G.fade) { G.fade = { t: 0, dur: 1.2, to, done: false }; sfx('glitch'); } }

// E is both doors: "Log out" at the tower and "Lie down" at her cot. Just through one, the other is not offered for a
// moment (src/hall.js SWAP_LOCK), so a double tap does not bounce her straight back (Batch E QA).
export { SWAP_LOCK, swapLocked };
function swap(to) {
  const p = G.player;
  G.swapAt = G.t;
  closeConsole();
  if (to === 'real') {
    resetAction(p);                                     // nothing she was halfway through waits for her return
    G.realm = 'real'; p.away = true; p.present = false; p.auto = false; p.focusOn = false; p.perfectT = 0; p.channel = null; G.bleed = 0;
    G.heat.delete('player');
    enterHall();
    if (G.stage === 1 && G.dreamed) setStage(2);
    else if (G.stage === 1) think('Cold. Dark. Rows of beds. Your legs will not hold you.', 9);
    else feed('The Hall. Cold floor. Your own hands.');
  } else {
    resetAction(p);
    G.realm = 'sim'; G.control = 'wren'; p.away = false; p.hidden = false; p.present = false;
    G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;
    G.hint = null;
    if (G.stage === 1 && !G.dreamed) dreamEnd();
    else if (G.stage === 2) setStage(3);
    else tally('Welcome back. I kept your place warm.', 6);
  }
}

// The first waking is an accident, and it does not last. Lethe tucks you back in and calls it a dream.
function dreamEnd() {
  const p = G.player;
  G.dreamed = true; checkpoint();
  p.x = p.home.door.x; p.y = p.home.door.y; p.kx = p.ky = 0; p.hp = p.maxHp; p.stun = 0; p.ko = 0;
  G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;
  G.oda.hidden = false;
  G.stutter = 1.2;
  tally(SP.DREAM_LETHE, 12);
  // Her own thought first, then Control's version of it (Batch I: behind Control's line and then the stranger's talk,
  // her thought waited 18 s and was up for 0.8 s).
  think(SP.DREAM_IRIS, 11, { first: true, story: true });
}

function end(win, title, lines) { G.over = { win, title, lines }; G.dialog = null; sfx(win ? 'perfect' : 'ko'); }

// Knocked out, starved, or caught by a Drone: Lethe puts you back under and holds on tighter.
// Anyone you had woken but not yet walked out loses their guide and goes back to sleep.
// quiet: the knockout already made its sound.
function takenBack(line, quiet = false, ko = false) {
  const p = G.player;
  closeConsole();
  resetAction(p, true);                  // off the roof too: she wakes on her doorstep, not on top of a building
  // Before Charon has told her where she is, nothing sends her back in: Charon's speech can never be skipped. A Drone
  // that finds her out of bed walks her back to her cot instead, and the cot stays dark until she has heard it.
  if (G.stage === 2 && G.realm === 'real' && !G.story.toldHall) {
    backToCot(); if (!quiet) sfx('ko');
    feed('A Drone found you out of bed and walked you back to your cot. Someone by the far lamp is still waving.', 'warn');
    return;
  }
  if (G.stage === 1 && !G.dreamed) { if (G.realm === 'real') swap('sim'); if (!quiet) sfx('ko'); return; }      // the 'dream' ends
  // The very first waking is forgiven. With the side rules off the count stops at three: nothing happens at three.
  if (G.stage > 2 && (SIDE || G.strikes < 3)) G.strikes++;
  if (G.control === 'tick') { G.op.x = hall.me.x; G.op.y = hall.me.y; G.control = 'wren'; p.hidden = false; p.present = false; closeFeed(); }
  // Knocked out, those she had woken hide in a doorway and wait for her (src/persuade.js hideOnKO); any other trip back
  // (a Drone, her body giving out) still puts them back to sleep.
  const names = ko ? hideOnKO() : resettleDazed();
  const rise = ko ? riseNearWarden(p) : null;           // knocked down in the Warden fight: up down the street from it (src/arc.js)
  p.body = 45; p.focus = 0; p.focusOn = false; p.hp = p.maxHp; p.channel = null; p.auto = false; p.ko = 0; p.stun = 0;
  p.x = rise ? rise.x : p.home.door.x; p.y = rise ? rise.y : p.home.door.y; p.kx = p.ky = 0;
  if (rise) {
    // Getting up: a moment before anything lands on her, and the Warden lets its swing go (src/arc.js RISE.grace).
    const K = G.registrar;
    p.facing = Math.atan2(K.y - p.y, K.x - p.x); p.iframes = Math.max(p.iframes || 0, RISE.grace);
    if (K.atk) K.atk.phase = 'idle'; K.cool = Math.max(K.cool || 0, RISE.grace);
  }
  for (const u of G.ushers) if (u.target === p) u.leaving = true;
  G.heat.delete('player');
  if (SIDE && G.strikes >= 3) {
    end(false, 'YOU NEVER LOGGED OUT AGAIN', [
      `${Nm.control} tucked you in for the third time, and this time it made sure.`,
      `It is a lovely afternoon in ${Nm.city}. It always is. You have lunch at the Café. ${Nm.control} handles it.`,
    ]);
    return;
  }
  if (G.realm === 'real') swap('sim');
  G.stutter = 1.5; if (!quiet) sfx('ko');
  // Up down the street from the Warden: the line goes once the fight is back on (src/arc.js wardenBackOn), not ten
  // seconds into it (Batch J: "Rest now." stood over the Warden's next swing). RISE.grace to read it, while she gets up.
  // (The grace counts time on screen, src/pace.js line.seen: a line still queued behind another is never dropped unseen.)
  const said = tally(line, 10, rise ? { while: () => (said?.seen || 0) < RISE.grace || !wardenBackOn(p) } : null);
  feed((rise ? `You were put back under, and came to down the street from the ${Nm.warden}. It is still waiting.` : 'You were put back under, and woke on your own doorstep.') + (!names.length ? '' : ko ? ` ${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} hiding in a doorway, waiting for you.` : ` ${names.join(' and ')} went back to sleep.`), 'bad');
}

/* ---------- Max, the operator (the layers and their rules: src/switching.js) ---------- */

// Ruth's lesson is a tutorial: the Watcher it sends fights plainly (src/mind/fight.js LESSON) and hits about half as hard.
export function lessonWatcher(u) {
  if (!u) return u;
  u.lesson = true; u.dmgMul = LESSON.dmg; u.gun = false;
  return u;
}

// The refusals that say nothing in the feed still get a reason under the objective.
const NOPE = { move: 'Let her land first.', ko: 'Get her on her feet first.' };
// Tab (the pad's View, the MAX button): Iris hides in a doorway and the player becomes Max, put straight on the
// street feed at his console. Tab again (or Esc, B, IRIS) to go back.
export function switchControl() {
  const p = G.player, op = G.op;
  if (G.control === 'tick') {
    if (justClosed()) return;                           // the key that closed a menu or the editor is not also a way back
    const no = whyNotBack();
    if (!no) backToWren(); else if (no.text) { feed(no.text, 'warn'); sfx('deny'); }
    return;
  }
  if (!op.unlocked) { nobodyYet(); return; }
  const no = whyNot(p);
  if (no) {
    if (no.text) feed(no.text, no.code === 'hall' ? undefined : 'warn');
    // And said where the eye already is, under the objective, for a moment: why Max cannot take over (src/ui/instruments.js).
    const why = no.text || NOPE[no.code];
    if (why) G.nope = { text: `${Up.max}: not now. ${why}`, t: G.t, feed: no.text || '' };
    if (no.code === 'seen' || no.code === 'warden' || no.code === 'move' || no.code === 'ko') sfx('deny');
    emit('switchNo', no.code);                        // the lessons (src/lessons.js L14)
    return;
  }
  if (p.channel && p.channel.anchor) { G.floaters.push({ x: p.x, y: p.y, up: 26, owner: p, text: 'BROKEN OFF', t: 0, life: 0.9 }); sfx('deny'); }
  resetAction(p);
  // In a set piece (a count, a seam) it goes on without her: a doorway does not hide her from a head count, and the
  // seam's clock keeps running. Max is there to help: loop the camera that has her, jam the street the Watchers use.
  const piece = helpable();
  p.away = true; p.hidden = !piece; p.present = piece; p.leftHp = p.hp; p.auto = false; p.channel = null; p.focusOn = false; p.perfectT = 0;
  G.control = 'tick'; G.realm = 'real'; G.hint = null;
  // A Drone that had him when he left still has him: its meter waits where it was, and so does he (no grace, no
  // walk back to the chair). Otherwise a moment's grace, for a seat a Drone happens to be looking at.
  const seen = hall.seen > 0;
  hall.me.x = op.x; hall.me.y = op.y; hall.daze = 0; hall.grace = seen ? 0 : 1.5;
  // Wanted stays where it is while she is away (src/agents.js updateTally does not cool or drop it).
  G.heatHold = 0;
  const tips = G.tips || (G.tips = {});
  tips.switched = true; G.switchPrompt = false;
  // He sits down at the console by himself and is straight on her street; only a tin in his hands keeps him up.
  if (!op.carrying && !seen && anyUnlocked()) seatMax();
  if (!op.carrying && !seen && openFeed()) { swapFx('wipe'); feed(`Iris ducks into a doorway and holds still. You are ${Nm.max}, on the line, watching her street.`); }
  else { swapFx('dip'); feed(`Iris ducks into a doorway and holds still. You are ${Nm.max}, in the Hall.` + (seen ? ' A Drone still has him in sight.' : op.carrying ? ' The tin is for her cot.' : ''), seen ? 'warn' : undefined); }
  if (piece) feed(G.beat.kind === 'count' ? 'The count is still on, and she can still be seen. Loop the camera that has her.' : 'The seam is still closing. Every second here is a second she is not running.', 'warn');
  sfx('ui');
  emit('switch', 'max');
}

// A set piece Max can help with from the console (the count and the seam; not the Warden, who is a fight).
export const helpable = () => !!(G.beat && G.stage === 4 && (G.beat.kind === 'count' || G.beat.kind === 'run'));

// Playing Max while one of them reaches her body: he pulls you straight back, as an operator would.
export function watchOverHer() {
  const p = G.player;
  if (G.control !== 'tick' || !p || !p.away || G.fade || G.over) return;
  // Close, a gun on her, already hurt (a shot from further off, a blow), or the Warden come for her: her own hands
  // are needed at once.
  const aimed = G.ushers.some(u => u.target === p && !u.leaving && u.aimT > 0);
  if (!onHer(p) && !aimed && !wardenOn() && !(p.ko > 0) && !(p.hp < (p.leftHp ?? p.hp))) return;
  backToWren();
  p.iframes = Math.max(p.iframes || 0, SW.iframes);
  feed(wardenOn() ? `${Nm.max} pulls you back: the ${Nm.warden} is here.` : `${Nm.max} pulls you back: one of them is on her.`, 'bad');
  tickSay('They are on you. Go. Go!', { dur: 3, urgent: true });
}

function backToWren() {
  const p = G.player;
  closeFeed();
  resetAction(p);
  G.op.x = hall.me.x; G.op.y = hall.me.y;
  G.control = 'wren'; G.realm = 'sim'; p.away = false; p.hidden = false; p.present = false; G.hint = null;
  G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;
  // No flicking straight back to Max, and Wanted holds a moment before it cools.
  G.swapCd = SW.cool; G.heatHold = SW.holdHeat;
  G.tickLine = null;                         // what he was saying out there belongs out there
  swapFx('back');
  feed('You are Iris again.');
  sfx('ui');
  emit('switch', 'iris');
}

function tickCaught() {
  closeConsole();
  backToWren();
  const op = G.op;
  op.down = 45; op.carrying = false; op.x = 96; op.y = 770; op.fetchT = 0;
  feed(`The Drone caught ${Nm.max} and put him under. His ${Nm.scripts} stop until he is back.`, 'bad');
}

/* ---------- growing stronger, and Lethe hitting back ---------- */

// One banner at a time, by how much it matters: src/banners.js (a lesson's banner is never lost under a story one).
const urgentArc = b => banner(b, /^(EVERYONE STOPS|RUN)$/.test(b.title || '') ? 'urgent' : 'news');

const rankAt = r => Math.min(RANK_AT[r], G.goal);     // a shorter goal pulls the later ranks in with it
function updateRank() {
  while (G.rank < RANK_AT.length - 1 && G.freed.length >= rankAt(G.rank + 1)) {     // never lost, even if someone is dragged back
    G.rank++; checkpoint();
    const r = RANKS[G.rank];
    if (G.rank === 2) { G.story.rank2 = 0; rank2At = G.t; }          // the other two skills follow, one at a time
    // (FOCUS: how to work it is worded when it is drawn, for the device in hand then: src/ui/notices.js announce)
    banner({ title: r[0], text: r[1], kicker: 'RANK   /   ' + G.rank + ' OF 6', focusHow: G.rank === 1 }, 'teach');
  }
  // Rank 2's wall kick and car vault, each at a calm moment: no fight, no scene, no other banner, a while apart.
  const n = G.story.rank2;
  // (In step 4 only: not in the Warden's fight, nor the walk to the café at the end. Batch I.)
  if (G.rank >= 2 && G.stage === 4 && typeof n === 'number' && n < SP.RANK2_MORE.length && G.t - rank2At > 25 && !bannersWaiting() &&
      !(G.banner && G.t - G.banner.t0 < 8) && !G.dialog && !G.fade && G.realm === 'sim' && !fighting()) {
    const [title, text] = SP.RANK2_MORE[n];
    G.story.rank2 = n + 1; rank2At = G.t;
    banner({ title, text, kicker: 'RANK   /   2 OF 6' }, 'teach');
  }
}
let rank2At = -1e9;

// Three acts inside stage 4. Each one brings a new kind of Shade, new lessons and a loom slot.
function updateActs() {
  if (G.stage < 4) return;
  const n = G.freed.length, act = Math.max(G.act, 1 + (n >= 2 ? 1 : 0) + (n >= 4 ? 1 : 0));
  G.op.slots = 1 + G.act;
  if (act === G.act) return;
  while (G.act < act) {
    G.act++;
    const a = ACTS[G.act];
    G.op.slots = 1 + G.act;
    banner({ title: a.title, text: a.text, kicker: a.kicker }, 'teach');
    feed(a.oda, 'good');
    emit('act', G.act);
  }
}

// A while after someone gets out, a Drone comes to the camp for them. Dousing the lamp hides the camp.
function updateRaid(dt) {
  const rd = G.raid;
  if (!rd) return;
  if (!rd.who.out) { G.raid = null; return; }
  rd.t -= dt;
  if (rd.t <= 22 && !rd.warned) {
    rd.warned = true; sfx('glitch');
    feed(`${Nm.max}: A Drone is coming for ${rd.who.name}. Someone has to douse the camp lamp!`, 'bad');
    emit('raid', rd.who);
  }
  if (rd.t > 0) return;
  G.raid = null;
  if (hall.lampOff > 0) { feed('The Drone could not find the camp in the dark.', 'good'); return; }
  const role = rd.who.role, n = takeBackOne(rd.who);
  if (n) { G.stutter = 0.6; sfx('ko'); feed(`A Drone dragged ${n} back to the cot. The camp has lost its ${role}.`, 'bad'); }
}

// The doubter: one of the people you freed starts to think they were happier asleep.
// Someone has to go and talk to them at the camp, as Iris or as Argus, or they lie back down.
function updateDoubter(dt) {
  if (G.doubt === 'done' || G.freed.length < 3) return;
  if (!G.doubt) {
    G.doubt = { who: G.freed[0], t: 80 };
    feed(`${G.doubt.who.name} is sitting apart from the others at the camp, staring at the cots. Someone should talk to them.`, 'warn');
    return;
  }
  const d = G.doubt;
  if (!d.who.out) { G.doubt = 'done'; return; }
  d.t -= dt;
  if (d.t <= 0) goBack(d.who, false);
}

// The doubter in the checkpoint, as a story flag: 'done' once it is settled (talked round, or lay back down), or
// 'r12:47' while r12 is still sitting apart with 47 seconds left. An older save has none, and it may come up again.
function doubterFlag(st) {
  if (G.doubt === 'done') st.doubter = 'done';
  else if (G.doubt && /^r\d{1,3}$/.test(G.doubt.who?.id || '')) st.doubter = `${G.doubt.who.id}:${Math.max(1, Math.ceil(G.doubt.t))}`;
  else delete st.doubter;
}
function doubterBack(f) {
  G.doubt = null;
  if (f === 'done') { G.doubt = 'done'; return; }
  const m = typeof f === 'string' && /^(r\d{1,3}):(\d{1,3})$/.exec(f), who = m && G.freed.find(r => r.id === m[1] && r.out);
  // Still out, still alive, and still at the camp: a dead member stays in G.freed (their rescue counts), but nobody
  // can talk them round.
  const here = who && !goneForGood(who) && (!G.camp || G.camp.members.some(x => x.id === who.id && !x.gone && !x.fading));
  if (here) G.doubt = { who, t: Math.min(80, Math.max(1, +m[2])) };
}

function goBack(who, blessed) {
  const role = who.role;
  G.doubt = 'done';
  takeBackOne(who); who.cracked = false; who.chose = true;
  who.doubt = 0; who.argued = who.shown = who.trusted = false; who.steady = false; who.follow = false;
  if (blessed) feed(`${who.name} lay back down, and thanked you for asking. The camp has lost its ${role}.`, 'warn');
  else { addHeat(G.player, 60); feed(`${who.name} lay back down without a word, and told ${Nm.control} about you on the way in. The camp has lost its ${role}.`, 'bad'); }
}

function doubter() {
  const who = G.doubt.who;
  G.dialog = {
    speaker: who.name, sub: 'freed · not sure they want to be', idx: 0, onEnd: null,
    pages: ['I had a house in there. A street. I was never cold. Out here I carry tins and hide from a light.', 'Tell me why I should not just lie back down.'],
    options: [
      { label: 'The truth: it is harder out here. But it is yours.', fn() { G.doubt = 'done'; G.dialog = null; sfx('wake'); feed(`${who.name} nods, slowly, and goes back to the lamp. They are staying.`, 'good'); } },
      { label: 'It is your choice. Nobody out here will make it for you.', fn() { G.dialog = null; goBack(who, true); } },
      { label: 'Say nothing yet', fn() { G.dialog = null; } },
    ],
  };
}

function callFighter() {
  const fighters = G.freed.filter(r => r.role === 'fighter' && !r.idle);
  if (G.stage < 4) return;
  if (!fighters.length) { feed('Nobody at the camp is a fighter yet.'); return; }
  if (G.allyCd > 0) { feed(`The fighters need another ${Math.ceil(G.allyCd)} seconds.`); return; }
  G.allyCd = 60;
  fighters.forEach(f => spawnAlly(f));
  emit('fighters', fighters.length);                              // (src/lessons.js: the fighters)
}

/* ---------- the choice at the clock tower (treatment §4) ---------- */

// While Lethe speaks, it speaks through everyone near enough: they all turn to Iris, and let go when it is done.
function choir(on) {
  const p = G.player;
  for (const r of G.residents) {
    if (on && live(r) && !r.awake && !r.dazed && dist(r, p) < 330) { r.lookAt = { x: p.x, y: p.y }; r.lookUntil = G.t + 600; r.facing = Math.atan2(p.y - r.y, p.x - r.x); r.choir = true; }
    else if (!on && r.choir) { r.lookUntil = G.t; r.choir = false; }
  }
}
// Charon at the foot of the tower. Read to the end, it cannot be closed: the only ways out are the two choices.
function choice() {
  const p = G.player, again = (G.story.stayed || 0) >= 1;
  resetAction(p); p.auto = false;
  scene(again ? SP.CHOICE_AGAIN : SP.CHOICE, null, { locked: true,
    onPage(d) { const lethe = d.speaker === Nm.control; if (lethe !== !!d.choir) { d.choir = lethe; choir(lethe); } },
    options: [{ label: SP.PUSH, fn: pushHand }, { label: SP.STAY, fn: letLethe }] });
  G.dialog.shot = 'clock';           // the camera holds on the clock face, the street drops to the tower's hum (render3d, audio)
}
// The minute moves, for her: the first real tick of the clock, and Charon brings her out.
function pushHand() {
  choir(false);
  G.story.pushed = true; checkpoint();
  G.clockMin = 11; G.stutter = 1.6; sfx('toll');
  scene(SP.PUSHED, () => { G.clockMin = 10; go('real'); }, { locked: true });
  G.dialog.shot = 'clock';           // and watches the minute hand move
}
// Lethe takes her hands: twenty seconds of the afternoon, played for her, at her father's table. The second time, it keeps her.
let stay = null;
export const MEETING_TAIL = '  ·  the camp is meeting at the lamp';
// The objective while Control has her hands, and once they are hers again.
export const STAY_WORDS = { held: `${Nm.control} has your hands. It is walking you to the café`, back: 'Your hands are your own again' };
function letLethe() {
  const p = G.player;
  choir(false); G.dialog = null;
  if ((G.story.stayed || 0) >= 1) { G.story.stayed = 2; end(false, SP.ENDING_C.title, SP.ENDING_C.lines); return; }
  G.story.stayed = 1; checkpoint();
  G.oda.hidden = true; G.objective = STAY_WORDS.held;      // (Batch I: it was blank for 32 s)
  resetAction(p, true);
  Object.assign(p, { auto: true, autoT: 0, autoWait: 0, path: null, autoLock: SP.STAY_SECS, autoTo: G.cafeSeat ? G.cafeSeat.hers : null });
  autoMark = 0;
  stay = { t: 0, sat: false, done: false, thinkT: 0, back: SP.STAY_RETURN };
}
function updateStay(dt) {
  const p = G.player, s = stay;
  if (!s) return;
  s.t += dt;
  // She sits down in the chair across from him; it holds her there until her hands come back, then any move stands her up.
  if (!s.sat && p.autoTo && dist(p, p.autoTo) < 24) { s.sat = true; sitIn(p, p.autoTo); feed(`Adrian: "${SP.STAY_ADRIAN}"`); }
  if (!s.done && s.t >= SP.STAY_SECS) {             // her hands come back
    s.done = true; s.thinkT = 4;
    Object.assign(p, { auto: false, autoLock: 0, autoTo: null, path: null });
    tally(SP.STAY_LETHE, 8);
    G.objective = STAY_WORDS.back;
  }
  if (!s.done) return;
  if (s.thinkT > 0 && (s.thinkT -= dt) <= 0) think(SP.STAY_IRIS, 10, { story: true });
  if ((s.back -= dt) <= 0) { stay = null; G.oda.hidden = false; G.objective = 'The stranger is back at the clock tower'; }
}

/* ---------- Argus, face to face (after the first rescue) ---------- */

// Met is met once the meeting starts, and written at once: a reload in the middle of it (or a crash a moment after)
// must not take MASK and DOOR OUT away again (the delayed checkpoint waited out fades, and the flag waited for the
// last page).
function meetArgus() {
  G.story.metArgus = true; writeNow(true);
  // Its end starts Max's own lesson, his chair (src/lessons.js L14), which does the old switching tip by doing it.
  scene(SP.ARGUS_MEET, () => { writeNow(true); emit('metMax'); }, { locked: true });
}

function talkOda() {
  // Once she has pushed the hand, the choice is made for good: it is never offered again.
  // The choice waits for the first waking: until she has touched the seam, Charon only points her to it.
  if (G.stage === 1) { if (G.story.pushed) go('real'); else if (!G.dreamed) say(Nm.ruth, [SP.SEAM_FIRST]); else choice(); return; }
  const line = G.stage === 3 ? 'Watch its shoulder. Wait for the lunge, then dodge as it comes.'
    : G.stage === 4 ? `Convince, wake, defend, walk out. Bring them here, to the tower. ${Math.max(0, G.goal - freedCount())} more and ${Nm.control} cannot hold this district.`
    : G.stage === 5 ? 'It does not flinch. When the big swing comes, dodge in past its shoulder, then hit it while it recovers.'
    : 'It is waiting for you out there. Go and finish it.';
  say(Nm.ruth, [line]);
}

// Teach the fight one move at a time, the moment each move is wanted.
let wallsT = 45;
function updateTips(dt) {
  const p = G.player, tips = G.tips || (G.tips = {});
  if (G.stage < 3 || G.dialog) return;
  if (lessonsOn() && G.stage === 3) return;          // Ruth's fight is taught by the lessons (src/lessons.js)
  // A fight tip is for the moment it names: it goes before the voices, and one not seen within PACE.tip seconds is
  // dropped and given again the next time (Batch I: the windup tip once came 30 s after the windup). Walls can wait.
  const tip = (id, secs = 7) => {
    if (tips[id]) return; tips[id] = true;
    think(TIPS[id], secs, id === 'walls' ? null : { now: true, tip: true, onDrop: () => { tips[id] = false; } });
  };
  const mine = G.ushers.filter(u => u.target === p && !u.leaving && u.alive);
  // Ruth's lesson taught the shoulder, the gap and the answer: the street's own tips for them would say it twice.
  if (fightResolved()) tips.windup = tips.late = tips.hit = true;
  if (mine.some(u => u.atk.phase === 'windup' && dist(u, p) < 120)) tip('windup', 5);
  if (tips.windup && p.perfectT > 0) tip('late', 6);
  if (tips.late && mine.some(u => u.hp < u.maxHp)) tip('hit', 7);
  if (G.stage >= 4 && !lessonsOn() && wallsDue()) { wallsT -= dt; if (wallsT <= 0) tip('walls', 9); }      // (with lessons: L7 teaches the walls)
}

function interact() {
  const p = G.player, h = G.hint;
  if (!h) return;
  if (h.kind !== 'exit') G.swapAt = -99;          // something else done on purpose: the double-tap guard is over
  if (climaxInteract(h)) return;
  if (h.kind === 'oda') return talkOda();
  // The camera looks up at the dial with her for a moment (the same shot as the choice at the tower, src/render3d.js).
  if (h.kind === 'clock') { if (G.clues.includes('clock') || G.stage !== 0) feed('Still ten past four.'); else { G.clockLook = G.t + CLOCK_LOOK; notice('clock'); } return; }
  if (h.kind === 'seam') { p.channel = { t: 0, total: 1.4, label: 'Reaching into the seam', done() { go('real'); } }; return; }
  if (h.kind === 'stone') { think('Smooth stone. No seam. Perhaps it was a dream.', 6); return; }
  if (h.kind === 'resident') return residentMenu(h.ref);
  if (h.kind === 'slip') { slip(p); return; }
  if (h.kind === 'exit') {
    if (swapLocked()) return;
    const hunted = G.ushers.some(u => u.target === p && !u.leaving) || (!!G.registrar && G.stage === 5);       // Lethe holds the door when it is after you
    p.channel = { t: 0, total: hunted ? 3.2 : 1.5, label: hunted ? `Logging out · ${Nm.control} is holding the door` : 'Logging out', done() { go('real'); } };
    return;
  }
  const b = h.ref;
  if (b.type === 'cafe') {
    if (p.coins < 3) { feed('A meal costs 3 coins. You are short.'); return; }
    p.channel = { t: 0, total: 1.2, label: 'Eating', done() {
      p.coins -= 3; p.hp = Math.min(p.maxHp, p.hp + 40); sfx('coin'); servedIris(b); irisAte(b);
      feed(G.stage >= 2 ? 'It tasted wonderful. Your real stomach is still empty.' : 'Lunch at the Café. It was perfect, as always.');
      G.on.ate(false);
    } };
  } else if (b.type === 'workshop' || b.type === 'office') {
    p.channel = { t: 0, total: 2.5, label: 'Working a shift', done() { p.coins += 5; sfx('coin'); feed('You worked a shift. +5 coins.'); p.shifts = (p.shifts || 0) + 1; if (p.shifts >= 3) notice('work'); } };
  } else if (b.type === 'arcade') {
    if (p.coins < 2) { feed('A game costs 2 coins. You are short.'); return; }
    p.channel = { t: 0, total: 2.2, label: 'Playing Lantern Run', done() { p.coins -= 2; sfx('perfect'); if (!arcadeRun(b)) feed('Lantern Run. A new high score!', 'good'); p.plays = (p.plays || 0) + 1; if (p.plays >= 2) notice('score'); } };
  } else if (b === p.home) {
    p.channel = { t: 0, total: 2, label: 'Resting', done() { p.hp = p.maxHp; feed('You rested at home.'); } };
  }
}

// A fight on: a Watcher (or the Warden, or a Shade) close and not leaving, a defence on, or Iris mid-blow.
export function fighting(p = G.player) {
  if (G.stand || (G.registrar?.alive && !G.registrar.leaving && !G.wardenWait) || p.stun > 0 || (p.atk && p.atk.phase !== 'idle')) return true;
  for (const e of G.ents) {
    if (e === p || !e.alive || e.leaving || e.away || e.dying || (e.kind === 'registrar' && G.wardenWait)) continue;
    if ((e.kind === 'usher' || e.kind === 'registrar' || e.act?.type === 'fight' && e.act.other === p) && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 320 ** 2) return true;
  }
  return false;
}

// Where stage 1 and the Hall want her next, for the help ladder (src/guide.js updatePlaceGuide). null: nothing to point at.
const LEAD_LINES = {
  seam: { label: 'THE HUM', nudge: 'That hum. It comes from the stone at the foot of the clock tower.', line: 'Find the hum at the foot of the clock tower' },
  stranger: { label: 'THE STRANGER', nudge: 'The woman by the tower knew my name. I should ask her about that dream.', line: 'Talk to the stranger by the clock tower' },
  lamp: { label: 'THE LAMP', nudge: 'Someone by the far lamp is waving me over.', line: 'Go to the woman by the lamp' },
  cot: { label: 'YOUR COT', nudge: 'My cot. Lie down, and go back in.', line: 'Lie down on your cot to go back in' },
};
// (One object per lead, kept and moved: this runs every frame.)
const LEADS_AT = {};
export function placeLead() {
  const lead = (id, at) => {
    if (!at) return null;
    const l = LEADS_AT[id] || (LEADS_AT[id] = { id, x: 0, y: 0, ...LEAD_LINES[id] });
    l.x = at.x; l.y = at.y; return l;
  };
  if (G.realm === 'sim') {
    if (G.stage !== 1 || G.control !== 'wren') return null;
    if (!G.dreamed) return lead('seam', exitPoint());
    return G.oda && !G.oda.hidden ? lead('stranger', G.oda) : null;
  }
  if (G.stage !== 2 || G.control !== 'wren' || G.campGoal) return null;
  return G.story?.toldHall ? lead('cot', hall.myCot) : lead('lamp', hall.camp);
}

// How near Iris must be to speak to someone: arm's length, or further for one convinced and waiting to be woken (Batch E
// QA: at 52 px the wake prompt flickered off as they shuffled). Not so far that it takes E from the people beside her:
// the nearest, and the one in front, still win (findHint scores by distance).
export const TALK_REACH = 52;
const talkReach = r => (G.stage === 4 && !r.bot && !r.awake && !r.dazed && (r.doubt | 0) >= 3 ? WAKE_REACH : TALK_REACH);

// Work out what the E key would do right now, so the screen can show a prompt.
let lastHint = null;
function findHint() {
  const p = G.player;
  lastHint = G.hint || lastHint;
  G.hint = null;
  if (p.auto || p.ko > 0 || p.roof || p.seated?.lock) return;      // held in a chair for a scene: nothing to offer
  const ch = climaxHint(p);                      // the Warden on its knees, Adrian at his table
  if (ch) { G.hint = ch; return; }
  if (lessonFight()) return;                     // a lesson's fight: no chat or errand prompt over it
  // In a fight, and in the last two steps (the Warden, Control's cabinet), the street's errands are not offered: no
  // talk with Ruth, no meal, no game, no shift. A way out (the seam, a door Max holds) and the people still are.
  const busy = fighting(p), errands = !busy && G.stage <= 4;
  const o = G.oda, canExit = G.stage >= 3;
  if (errands && !o.hidden && dist(p, o) < 58) { G.hint = { kind: 'oda', ref: o, x: o.x, y: o.y, text: G.stage >= 2 ? `E  Talk to ${Nm.ruth}` : 'E  Talk to the stranger' }; return; }
  const ex = exitPoint();
  if (G.stage === 1 && dist(p, ex) < 42) { G.hint = G.dreamed ? { kind: 'stone', x: ex.x, y: ex.y, text: 'E  Touch the stone' } : { kind: 'seam', x: ex.x, y: ex.y, text: 'E  Touch the seam in the stone' }; return; }
  if (canExit && dist(p, ex) < 42 && !swapLocked()) { G.hint = { kind: 'exit', x: ex.x, y: ex.y, text: 'E  Log out to the real world' }; return; }
  if (canExit && G.tempExit > 0 && dist(p, p.home.door) < 36 && !swapLocked()) { G.hint = { kind: 'exit', x: p.home.door.x, y: p.home.door.y, text: `E  Log out here · ${Nm.max} is holding it open (${Math.ceil(G.tempExit)}s)` }; return; }
  // A building Argus has opened for her: in this door, out of the far one.
  const dr = doorAt(p);
  if (dr) { G.hint = { kind: 'slip', ref: dr.door, x: dr.from.x, y: dr.from.y, text: `E  Slip through · ${poss(Nm.max)} door, ${Math.ceil(dr.door.open)}s` }; return; }
  // Everything else in reach competes: what is in front of Iris wins, the current prompt is sticky,
  // and someone just walking past does not snatch it from the thing you came to look at.
  const look = G.is3d && !p.moving ? (G.moveYaw ?? G.camYaw) : p.facing, fx = Math.cos(look), fy = Math.sin(look);
  const prev = lastHint && lastHint.ref;
  const cands = [];
  const add = (h, d, range, extra = 1) => {
    if (d > range) return;
    const dx = h.x - p.x, dy = h.y - p.y, n = Math.hypot(dx, dy) || 1, front = (dx * fx + dy * fy) / n;
    let score = d * (1.6 - 0.6 * front) * extra;
    if (prev && (h.ref || h.kind) === prev) score *= 0.55;
    cands.push([score, h]);
  };
  // (People stay: a word with a sleeper, or a hand for someone being walked out, is part of the fight's street.)
  const fw = G.stage === 4 ? flow().who : null;
  for (const r of G.residents) {
    if (!live(r)) continue;
    const d = dist(p, r), reach = talkReach(r);
    if (d > reach) continue;
    // Once Iris knows what this place is, every sleeper's label says whose hand is on them, then what they are doing.
    // One wording with the conversation (src/persuade.js subFor): "held by" names what holds them, once Iris has read
    // it; before that they are only asleep.
    const hold = G.stage < 2 || r.bot || r.awake || r.dazed ? '' : slipping(r) ? 'slipping loose · ' : r.read && !r.kin ? `held by ${holdName(r.hold || 'comfort')} · ` : 'asleep · ';
    let text = `E  ${r.name} · ${G.stage < 2 && r.friend ? 'your oldest friend · ' : G.stage < 2 && r.kin ? 'your father · ' : ''}${hold}${doingWord(r)}${civicTag(r)}`;
    if (G.stage >= 4 && !r.bot && !r.awake) text = r.shutT > 0 ? `E  ${r.name} · not listening ${Math.ceil(r.shutT)}s` : `${text} · doubt ${pips(r)}`;
    // The sleeper Iris is working on wins over a shop door or a passer-by beside them.
    // (Out past arm's length, on the wider wake reach, they count for a little less, not more: a convinced sleeper ahead
    // does not take E from someone walking with her, or a door, just behind.)
    const focus = d > TALK_REACH ? 1.2 : G.stage === 4 && !r.bot && !r.awake && (r === fw || r.doubt >= 1) ? 0.6 : 1;
    // (Someone walking with her is always moving: that is no reason for a passer-by to take E from them.)
    add({ kind: 'resident', ref: r, x: r.x, y: r.y, text }, d, reach, (r.moving && !(r.dazed && r.steady) ? 1.5 : 1) * focus);
  }
  // The clock: offered from anywhere round the tower's foot (the prompt sits on the side she is on), from further out
  // once the help ladder has put a marker on it, and it wins over someone walking past (lessons-design L1).
  // Once the clue is found there is nothing more to look at: no prompt (it would only take E from the people by it).
  if (G.stage === 0 && !G.clues.includes('clock')) {
    const f = towerFoot(p);
    add({ kind: 'clock', ref: 'clock', x: f.x, y: f.y, text: 'E  Look at the clock' }, Math.max(0, dist(p, plaza.tower) - 66),
      G.guide?.rung >= 3 && G.guide.lead === 'clock' ? CLOCK_REACH * 1.6 : CLOCK_REACH, 0.5);
  }
  for (const b of errands ? buildings : []) {
    const d = dist(p, b.door);
    if (d > 36) continue;
    let text = null;
    if (b.type === 'cafe') text = 'E  Eat (3 coins)';
    else if (b.type === 'workshop' || b.type === 'office') text = 'E  Work a shift';
    else if (b.type === 'arcade') text = 'E  Play Lantern Run (2 coins)';
    else if (b === p.home) text = 'E  Rest at home';
    if (text) add({ kind: 'place', ref: b, x: b.door.x, y: b.door.y, text }, d, 36);
  }
  if (cands.length) { cands.sort((a, b) => a[0] - b[0]); G.hint = cands[0][1]; }
}

const SIDE = false;
export const CLOCK_LOOK = 2.8;                // s the camera holds on the dial when she looks at the clock
export const CLOCK_REACH = 90;                // px past the tower's middle less 66: the clock's prompt (was 50)
let wardenCalled = null;                      // Charon's word before the Warden: the dialog, while it is up
let edgeCd = 0, autoMark = 0, retryGuard = 0, bleedT = 5, erodeT = 15, warned = false;

export function initStory() {
  const p = G.player;
  G.story ??= {};
  resetBanners();
  initHacks();
  G.on.interact = interact;
  G.on.login = () => { if (!swapLocked()) go('sim'); };
  G.on.takenBack = takenBack;
  G.on.autopilotOn = () => { autoMark = 0; erodeT = 15; tally(G.stage >= 2 ? 'There. I have it. I will see that you are fed.' : 'There. I have it. You can rest your hands.', 6); };
  G.on.autopilotOff = () => { if (G.stage === 0) notice('hands'); tally('Of course. Whenever you like, I am here.', 5); };
  G.on.ate = () => { if (!p.auto) notice('hungry'); };
  G.on.clue = notice;
  G.on.playerKO = (by) => {
    if (p.ko > 0) return;                                  // already down: the count does not start again
    track('knockout', { stage: G.stage, warden: !!by && by === G.registrar, realm: G.realm });
    // Knocked out halfway through logging out: the door shuts, and she wakes in the game.
    if (G.fade && !G.fade.done && G.fade.to === 'real') G.fade = null;
    resetAction(p);
    p.ko = 2.4; p.hp = 0; p.focusOn = false; p.perfectT = 0; p.channel = null; p.auto = false; sfx('ko'); G.shake = 10;
    G.koCard = koCard();                                    // what hit her, and what to try (src/fair.js; drawn by src/ui/notices.js)
    // Down in the middle of a defence: no trip home. She gets up where she fell after the grace (src/persuade.js); a
    // grab that runs its course meanwhile is the only thing that puts them back.
    p.koStand = !!(G.stand && G.stage === 4 && G.realm === 'sim');
    // In a lesson Ruth holds her line: a stumble, not a trip home (nothing counts against her).
    if (!p.koStand && lessonSafe(by)) { p.koStand = true; p.ko = lessonKO(); return; }
    if (!p.koStand && runSafe(by)) { p.koStand = true; p.ko = runKO(); return; }      // (a replay or a Trial: src/mastery.js)
    if (p.koStand) { p.ko = ESC.koGrace; feed(`You are down. Get up in ${ESC.koGrace}s, and keep the ${Nm.watchers} off ${G.stand.who.name}.`, 'bad'); }
  };
  G.on.cabinet = cabinet;
  G.on.meetArgus = meetArgus;
  // (While Max's chair teaches this by doing it, or once it has: src/lessons.js L14.)
  G.on.switchTip = () => { const tips = G.tips || (G.tips = {}); if (!tips.switch && !chairTeaches()) { tips.switch = true; think(SP.TIP_SWITCH, 10); } };
  G.on.console = () => openConsole({ readable: G.control === 'tick' });
  G.on.callFighter = callFighter;
  G.on.shotFired = () => { addHeat(G.player, 14); sawShoot(); };
  G.on.doubter = doubter;
  G.on.douse = () => { hall.lampOff = 25; sfx('ui'); feed('You douse the lamp. The camp goes dark and quiet.', 'good'); };
  G.on.tickCaught = tickCaught;
  G.on.watch = sitDown;
  G.on.canWatch = anyUnlocked;
  G.on.respawn = () => {
    if (p.koStand) {                                   // up again where she fell, hurt
      p.koStand = false; p.ko = 0; p.stun = 0; p.kx = p.ky = 0; p.hp = Math.max(1, Math.round(p.maxHp * 0.4));
      feed('You get back up.', 'good');
      return;
    }
    if (G.stage >= 3) { takenBack('You were knocked down, so I tidied you away. Rest now.', true, true); return; }
    resetAction(p, true);
    p.x = p.home.door.x; p.y = p.home.door.y; p.hp = p.maxHp; p.kx = p.ky = 0; p.stun = 0; p.ko = 0;
    p.focus = Math.max(p.focus, 50);
    if (G.stage >= 2) p.body = Math.max(0, p.body - 12);      // a beating in there costs the body out here
    G.heat.delete('player');
    for (const u of G.ushers) if (u.target === p) u.leaving = true;
    for (const r of G.residents) if (r.rel.get('player') < -20) r.rel.set('player', -20);
    tally('There. I have tidied that up for you. Shall I take it from here? Press {tally}.', 9);
    feed('You came to on your own doorstep.');
  };
  // Hunger is a setting now (Settings › Play › Hunger, on by default): the camp's tins and Iris's body. The old
  // starving rules (the drain, the flashes, three strikes) stay switched off with the other side systems.
  G.bodyOff = !getSetting('hunger');
  initCamp();
  G.on.registrarDown = () => { setStage(6); keeperFell(); };
  // Everyone who walks out says something. After the first, Argus wants to meet her (hall.js argusDue).
  listen('out', a => {
    deep.credits++; save();                                    // everyone who gets out remembers something about the walls
    checkpoint();
    if (a.kin) { adrianOut(a); return; }
    const lines = OUT_LINES[a.hold] || OUT_LINES.comfort;
    if (!a.authored) feed(`${a.name}: "${lines[G.freed.length % lines.length]}"`, 'good');      // the six have their own (src/rescues.js)
  });
  initPersuade(); initRescues(); initLessons(); initMastery(); wardenCalled = null;
  G.on.toMax = switchControl; G.on.toIris = backToWren;      // (Max's replays open at his console: src/mastery.js)
  initGrip(); initTick(); initArc({ banner: urgentArc }); initClimax();
  initOperator({ hall, sfx, exit: exitPoint, traced: () => {
    G.op.owed = 2; G.stutter = Math.max(G.stutter, 0.8); sfx('glitch');
    feed(`${Nm.control} heard the knocking. It has cut ${poss(Nm.max)} line, and it is sending ${Nm.watchers} to ask Iris about it.`, 'bad');
    tally('Someone is at my door, Iris. Is it a friend of yours?', 8);
  } });
  listen('wallDown', n => {
    const w = WALLS[n - 1];
    banner({ title: w.name + ' IS DOWN', text: `Deep calls for ${w.opens} are open. ${Nm.max} can keep ${n} for good.`, kicker: `CLEARANCE ${n} OF 5`, how: true });
    G.stutter = Math.max(G.stutter, 1.6); sfx('glitch');
    tally(n < 5 ? 'Something of mine just stopped working. I am sure it is nothing.' : `You are in my hands now, ${Nm.max}. Please be careful with them. I have had to be.`, 10);
  });
  listen('seam', pulled => { if (pulled) checkpoint(); });
  // Control's politics (src/civic.js): the three parts of town, their notices and the loudspeakers. It asks the story
  // three things: whether a scene is playing, how Max says something, and when to keep a checkpoint.
  initCivic();
  Object.assign(CV, { scenes: streetScenes, max: text => tickSay(text, { dur: 7, log: true }), save: () => checkpoint(), say: streetSay });
  G.on.capture = snap => { const ls = lessonsWord(); if (ls) snap.ls = ls; masteryCapture(snap); snap.visits = hall.visits; snap.sl = sleepersWord(); doubterFlag(snap.story); const lk = lockersWord(); if (lk) snap.lk = lk; const bq = bannersWord(); if (bq.length) snap.bq = bq; snap.camp = campSnapshot(); const pol = civicSnapshot(); if (pol) snap.p = pol; const st = streetSnapshot(SAVE_ROOM - JSON.stringify(snap).length); if (st) snap.street = st; };
  G.on.resume = resumeStory;
  setStage(0);
}

/* ---------- carrying on from a checkpoint ---------- */

// Called once, on a fresh city, straight after initStory. The step's speeches are not given again; Iris starts
// somewhere safe for the step, at full health, and whatever she was fighting is gone (a step that is a fight
// starts it over, fresh). See src/checkpoint.js for what is kept.
// A save made mid-fight keeps the Warden's health share (src/checkpoint.js wh). Past half, Lethe's reinforcement is
// still owed (src/arc.js), and comes once she has her breath.
export function wardenHealth(wh) {
  const K = G.registrar;
  if (!K || !(wh > 0 && wh < 1)) return;
  K.hp = Math.max(1, Math.round(K.maxHp * wh));
  if (wh <= 0.75 && G.arc) G.arc.k75 = true;                // its three-quarter lines were heard before the save (src/climax.js)
  if (wh <= 0.5 && G.arc) { G.arc.keeper = 2; G.arc.owed = 1; }
}
export function resumeStory(s) {
  const p = G.player, op = G.op;
  wardenCalled = null;
  const st = G.story ??= {};                                  // what she chose and who she met: exactly as saved,
  for (const k of Object.keys(st)) delete st[k];              // in the same object (never a new one)
  Object.assign(st, s.story || {});
  // Saved in the moment between pushing the hand and waking: the push stands. She wakes in the Hall (step 2), and
  // the choice is never offered again.
  const promoted = s.stage === 1 && st.pushed === true;
  if (promoted) s = { ...s, stage: 2, dreamed: true };
  G.t = s.t; G.goal = s.goal; G.dreamed = s.dreamed; G.strikes = s.strikes; G.usherKills = s.kills;
  G.clues = s.clues.filter(id => CLUES[id]);
  G.tips = Object.fromEntries(s.tips.map(k => [k, true]));
  Object.assign(p, s.wren);
  const friend = G.residents.find(r => r.friend); if (friend && s.forgot) friend.forgot = true;
  // Everyone who walked out is out again: off the street, at the camp in their old job, a stand-in in their place.
  for (const f of s.freed) { const a = G.byId.get(f.id); if (a && a.kind === 'resident' && !a.bot && !a.out) restoreFreed(a, f.role); }
  silenceAgain(st);
  resumeStreet(s.street);                                       // the street's people as they were (src/street.js)
  resumeCivic(s.p);                                             // the three parts of town, a curfew's time left, who was paid
  lockersBack(s.lk);                                            // what is left in the Hall's lockers
  bannersBack(s.bq);                                            // teaching banners she had not read yet
  sleepersBack(s.sl);
  for (const id of Array.isArray(st.ch) ? st.ch : []) { const r = G.byId.get(id); if (r && r.kind === 'resident') r.chosen = true; }   // whom she chose to talk to                                           // every conversation where it was (an older save: what its flags prove)
  const sol = G.residents.find(r => r.kin);
  if (sol && s.sol) { sol.cracked = s.sol.cracked; sol.loosened = s.sol.loosened; if (sol.cracked) sol.doubt = 3; }
  G.woken = G.freed.length; G.glitchLv = Math.min(1, G.woken / G.goal);
  resumeCamp(s.camp);                                           // the camp, as it was (an older save starts a fresh one)
  doubterBack(st.doubter);                                      // the camp's doubter (after the camp: only someone still in it)
  campDue();                                                    // the camp scenes still owed: a list of scene ids, whatever the save held
  G.rank = Math.max(s.rank, 0); G.act = s.act;
  if (G.rank >= 2 && typeof G.story.rank2 !== 'number') G.story.rank2 = SP.RANK2_MORE.length;     // a save from before the split saw all three
  rank2At = G.t;
  const a = G.arc;
  Object.assign(a, { counts: s.arc.counts, runs: s.arc.runs, clean: s.arc.clean, splinters: s.arc.splinters, keeper: 0, done: new Set(s.arc.done), queue: s.arc.queue.slice(), wait: 12 });
  hall.visits = Math.max(hall.visits, s.visits);
  // Safe ground: her own front door, full health, nothing on her.
  p.x = p.home.door.x; p.y = p.home.door.y + 6; p.kx = p.ky = 0; p.hp = p.maxHp; p.body = 90;
  G.heat.delete('player');
  G.stage = s.stage;
  if (s.stage >= 2 || G.dreamed) G.oda.hidden = false;
  if (s.stage >= 3) { G.unlocked = true; p.focus = 100; }
  if (s.stage >= 4) {
    op.unlocked = true; op.auto = s.op.auto; op.slack = Math.min(op.slackMax, s.op.slack); op.slots = 1 + G.act;
    startLoom();
  }
  if (s.stage === 0 && G.clues.length >= NEED) G.crackIn = 3;
  resumeGuide();                                                       // the help ladder starts again, at rung 1 for this step (Batch I: a
                                                                       // Continue in steps 1 and 2 had no objective for 20 s)
  if (s.stage === 1) G.objective = '';                                  // the step-0 "try: …" line must not carry over
  else if (s.stage === 2) { G.objective = ''; swap('real'); }          // she wakes on her cot in the Hall
  else if (s.stage === 3) { G.objective = `Beat the ${Nm.watcher}. Dodge with {dodge} just before it strikes, then hit back with {strike}`; retryGuard = 1; }
  else if (s.stage === 4) G.objective = 'Convince someone, wake them, defend them, and walk them to the clock tower';
  else if (s.stage === 5) { setStage(5); wardenHealth(s.wh); }       // the Warden walks in again, lighter for every seam pulled, as hurt as it was
  else if (s.stage === 6) a.keeper = 3;                                // src/climax.js sets the objective
  G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;
  G.tallyLine = null; G.thought = null; G.dialog = null; G.feed.length = 0;     // the first afternoon's greeting is not for now
  feed(`Back where you left off: ${STEPS[s.stage]}.`, 'good');
  resumeClimax(s);
  knowUnlocked();                                                      // what Max could do before the save is not news (src/hacks.js)
  seedKnown();                                                         // nor are the moves she had (no "new" chips for them)
  if (promoted) checkpoint();                                          // and the save says so from now on
}

// A line that went silent stays silent: the cost of a death is kept across a Continue. Each name in G.story.silent
// (with its id in silentIds, where the save has one) is taken off the rebuilt street, and its cot shows silent.
// Adrian and the six are never disconnected, so a name of theirs (from an older save) is left alone.
function silenceAgain(st) {
  const names = Array.isArray(st.silent) ? st.silent : [], ids = Array.isArray(st.silentIds) ? st.silentIds : [], gone = new Set();
  const can = a => a && a.kind === 'resident' && !a.kin && !a.authored && !a.bot && !a.out && !gone.has(a);
  names.forEach((name, i) => {
    let a = ids[i] ? G.byId.get(ids[i]) : null;
    if (!can(a) || a.name !== name) a = G.residents.find(r => r.name === name && can(r));
    if (can(a)) { a.alive = false; a.dying = 0; a.hp = 0; gone.add(a); }
  });
  if (!gone.size) return;
  G.residents = G.residents.filter(r => !gone.has(r)); G.ents = G.ents.filter(e => !gone.has(e));
}

function updateBody(dt) {
  const p = G.player, real = G.realm === 'real' && G.control === 'wren';     // while you play Argus, Iris is still inside
  if (G.stage < 2) return;
  if (p.auto) {
    // The bargain: Lethe feeds you while it plays you, and quietly takes back the people you woke.
    p.body = Math.min(100, p.body + 4 * dt);
    if (p.autoT > 25) {
      erodeT -= dt;
      if (erodeT <= 0) { erodeT = 15; const n = takeBackOne(); if (n) { tally(`While you rested, I helped ${n} settle back in.`, 7); feed(`${n} is back on the cot. ${Nm.control} took them while you rested.`, 'bad'); } }
    }
  } else {
    let rate = real ? 100 / 480 : 100 / 240;
    if (p.focusOn) rate *= 1.6;
    // The body settles where the camp's rations put it (src/camp.js); with hunger off it is simply fed.
    if (SIDE) p.body -= rate * dt; else if (G.bodyOff) p.body = Math.max(p.body, 90); else settleBody(p, dt);
  }
  G.weak = p.body < 25;
  if (!G.weak) warned = false;
  if (G.weak && !real) {
    if (!warned) { warned = true; tally('You are hungry, out there. I keep everyone fed. Press {tally} and I will see to it.', 10); feed('Your real body is starving. Log out and eat.', 'bad'); }
    bleedT -= dt;                                            // the Hall flickers through
    // Rare and brief, and never while your hands are busy: it is a warning, not an obstacle.
    const busy = p.channel || p.atk.phase !== 'idle' || p.stun > 0 || G.ushers.some(u => u.target === p && !u.leaving);
    if (bleedT <= 0 && !busy) { G.bleed = 0.14; bleedT = rand(9, 15); sfx('glitch'); feed(`Your real body is starving. For a blink you saw the Hall. Eat, or get ${Nm.max} to feed you.`, 'bad'); }
  }
  if (p.body <= 0) takenBack('Your body gave out. I have you. I will keep you fed.');

  // People you woke forage out there, and share. More of them awake, faster crate. (With a camp, src/camp.js keeps
  // the crate: foragers come back with tins once a day.)
  if (!G.camp && G.woken > 0 && hall.crate < 6) {
    hall.crateT += dt;
    if (hall.crateT > 300 / (G.woken + 1.5 * roleCount('forager'))) { hall.crateT = 0; hall.crate++; if (real && SIDE) feed('Someone set a tin down in the camp crate.', 'good'); }     // with hunger off, nobody needs telling
  }
}

// The fade between worlds runs on its own clock, even while a conversation has everything else paused.
export function tickFade(dt) {
  if (G.bleed > 0) G.bleed -= dt;          // every frame, so a flash can never get stuck behind a menu
  const f = G.fade;
  if (!f) return;
  f.t += dt;
  if (!f.done && f.t >= f.dur / 2) { f.done = true; if (f.then) f.then(); else swap(f.to); }      // (then: a replay's move: src/mastery.js)
  if (f.t >= f.dur) G.fade = null;
}

export function updateStory(dt) {
  const p = G.player, real = G.realm === 'real';
  G.woken = G.freed.length;
  watchOverHer();
  updateSwitching(dt, backToWren);
  updateHacks(dt);
  updateStandIns(dt);
  updateOperator(dt);
  updateStand(dt);
  updateRescues(dt);
  // Catch your breath: health comes back when nothing is hunting you nearby.
  const pl = G.player;
  if (G.realm === 'sim' && !(pl.ko > 0) && pl.hp < pl.maxHp && !G.ents.some(e => (e.kind === 'usher' || e.kind === 'registrar') && e.alive && !e.leaving && dist(e, pl) < 320)) pl.hp = Math.min(pl.maxHp, pl.hp + 7 * dt);
  updateRank();
  updateActs();
  updateBanners();
  // The doubter and the Drone raids are switched off: the story is told without them.
  if (SIDE) { updateRaid(dt); updateDoubter(dt); }
  if (hall.lampOff > 0) hall.lampOff = Math.max(0, hall.lampOff - dt);     // a doused lamp relights, raids or not
  if (G.allyCd > 0) G.allyCd -= dt;
  const target = Math.min(1, G.woken / G.goal);
  G.glitchLv += (target - G.glitchLv) * Math.min(1, dt * 2);
  if (G.stutter > 0) G.stutter -= dt;
  updateBody(dt);
  updateCamp(dt);
  updateClimax(dt);
  // Before the first waking nothing tells her what to do at once (a step-0 "try: the clock tower" must not linger), in
  // the street or in the Hall: the hum under the tower is her own thought. If she does not find it, the help ladder
  // climbs as it did all afternoon (src/guide.js updatePlaceGuide): a thought and a line, a shimmer, then the gold ring.
  if (G.stage === 1 || G.stage === 2) {
    const lead = placeLead(), was = G.guide?.lead;
    updatePlaceGuide(dt, lead, !!G.dialog || !!G.fade || !!p.auto);
    const line = placeLine(lead);
    // A lead done (the lamp's speech heard): its line goes with it, not twenty seconds later when the next one's comes.
    // (Not while she chose to stay and the stranger is away: the café walk owns the line until she is back, updateStay.
    // Batch J: the stranger hidden ended her lead, and the café line was cleared the moment it went up.)
    if (!(stay && G.oda?.hidden)) {
      if (G.guide.lead !== was && was) G.objective = '';
      if (line || (G.stage === 1 && !G.dreamed)) G.objective = line;
    }
  }
  if (real) {
    if (G.stage === 1 && !G.dreamed && hall.outT > 32) takenBack('');       // half a minute, and Lethe has you again
    if (p.present) updateArc(dt);                // Argus is helping with a set piece: it goes on in the street
    updateLessons(dt);                           // (Max's chair is taught in the Hall and on his feed: src/lessons.js L14)
    updateMastery(dt);
    return;
  }
  // Lethe traced Argus's knocking back to her: the Shades come once she is out in the open again.
  if (G.op.owed > 0 && !p.away && !(p.ko > 0) && G.stage >= 4) {
    G.op.owedT = (G.op.owedT ?? 3) - dt;
    if (G.op.owedT <= 0) { G.op.owedT = 2.5; G.op.owed--; spawnGuard(p); if (!G.op.owed) G.op.owedT = undefined; }
  }
  // The good life, and the things in it that do not add up.
  if (G.stage === 0) {
    if (G.t > 135 && !p.auto) notice('cloud');
    // Nobody tells Iris what is wrong, but the screen keeps count and says what to do at one more place to look,
    // and help climbs a rung at a time while nothing is found (src/guide.js: a nudge, Control, a gold marker).
    updateGuide(dt, LEADS, !!p.auto || !!G.fade || !!G.dialog || G.clues.length >= NEED);     // (not while talking, nor once four are found)
    G.objective = stepZeroLine(LEADS, NEED);
    if (G.crackIn > 0 && !G.dialog) { G.crackIn -= dt; if (G.crackIn <= 0) setStage(1); }
  }
  // The edge of town. You cannot leave: you are simply walking back in.
  edgeCd -= dt;
  const m = 1.6 * T, out = p.x < m ? [1, 0] : p.x > PW - m ? [-1, 0] : p.y < m ? [0, 1] : p.y > PH - m ? [0, -1] : null;
  // The curtain is solid: she never gets past it, whether or not it has just pushed her back.
  if (out && !(p.ko > 0)) { p.x = Math.min(PW - m, Math.max(m, p.x)); p.y = Math.min(PH - m, Math.max(m, p.y)); }
  if (out && edgeCd <= 0 && !(p.ko > 0)) {
    edgeCd = 3; p.kx = out[0] * 280; p.ky = out[1] * 280; p.facing = Math.atan2(out[1], out[0]); p.channel = null;
    G.stutter = Math.max(G.stutter, 0.5); sfx('glitch');
    G.edgeHit = { x: p.x - out[0] * 0.6 * T, y: p.y - out[1] * 0.6 * T, at: performance.now() };   // where she touched the curtain
    tally('There is nothing out that way, Iris.', 6);
    notice('edge');
  }
  updateStay(dt);
  findHint();
  updateGrip(dt); updateArc(dt); updateTick(dt);

  // (Her own choice to let it play only: not while it holds her hands after she chose to stay, when no key would do
  // anything. Batch I.)
  if (p.auto && !stay && !(p.autoLock > 0)) {
    const marks = SP.AUTOPILOT;
    if (autoMark < marks.length && p.autoT > marks[autoMark][0]) { tally(marks[autoMark][1], 9); autoMark++; }
  }

  if (G.stage >= 4) tryExtract(dt);     // anyone steady who reaches an exit walks out
  updateTips(dt);
  updateNewMoves();
  updateLessons(dt);
  updateMastery(dt);                             // replays, Trials and Bets (src/mastery.js)
  if (G.stage === 3) {
    fightObjective(dt);
    // Let the finishing blow land and settle before Charon starts talking.
    // (fightDone: with lessons in Teach me, a Watcher beaten before it was read sends one more, once: src/lessons.js.)
    if (G.usherKills > 0 && !(p.ko > 0) && fightDone()) { if (!(G.hitstop > 0)) setStage(4); }
    else if (!G.dialog && !(p.ko > 0) && !holdSpawn() && !G.ushers.some(u => u.target === p && !u.leaving)) {
      retryGuard += dt;
      if (retryGuard > 3) { retryGuard = 0; lessonWatcher(spawnGuard(p)); }      // (a retry, or Continue in step 3: the lesson's Watcher too)
    }
  } else if (G.stage === 5) {
    G.objective = wardenLine();
  } else if (G.stage === 4) {
    const fl = flow(); G.flowWho = fl.who || null;                 // (Control never possesses this one: src/agents.js spared)
    G.objective = G.rescueLine = stepFourLine(fl);      // (rescueLine: the phone may say the step short when it will not fit, src/ui/instruments.js)
    // Max said the camp wants her at the lamp: the objective keeps it until she has been (Batch I: his line was up 0.4 s
    // and then nothing said it). Not over a defence or a walk out.
    if (!G.stand && fl.step < 3 && meetingCalled()) G.objective += MEETING_TAIL;
    // All six out: Lethe is losing the district. Charon has one thing to say before the Warden walks in.
    // She waits for the last one's words on the way out (src/rescues.js), and the Warden comes once her own dialog is
    // gone, however it went (read through, or pushed aside by another), so nothing can strand the story here.
    if (G.freed.length >= G.goal && sixOut()) {
      if (!wardenCalled) {
        if (!G.dialog && !G.fade && !streetScenes()) {
          say(Nm.ruth, SP.BEFORE_WARDEN, () => { if (G.stage === 4) setStage(5); }); wardenCalled = G.dialog;
        }
      } else if (G.dialog !== wardenCalled) setStage(5);
    }
  }

  // Seams: patches where the city shows its blueprint. More of them as Lethe loses minds.
  G.seamT -= dt;
  if (G.seamT <= 0) {
    G.seamT = rand(0.25, 0.9);
    const n = Math.floor(G.glitchLv * 10) + (G.stutter > 0 ? 9 : 0) + (G.stage >= 1 && Math.random() < 0.12 ? 1 : 0);
    G.seams = [];
    for (let i = 0; i < n; i++) {
      G.seams.push({
        x: Math.floor((G.cam.x + rand(G.view.w)) / T) * T, y: Math.floor((G.cam.y + rand(G.view.h)) / T) * T,
        w: T * (1 + Math.floor(rand(5))), h: T * (1 + Math.floor(rand(3))),
      });
    }
  }
}
export { findHint as streetHint };
// What someone is doing, for the prompt, held for HINT_HOLD seconds (Batch H: "standing still" and "listening"
// flickered as a sleeper turned to face her). Someone she woke keeps their live line (a doorway's countdown).
const HINT_HOLD = 2;
function doingWord(r) {
  if (r.dazed) return describe(r);
  const hw = r.hintWord, now = describe(r);
  if (hw && G.t >= hw.t && G.t - hw.t < HINT_HOLD) return hw.text;
  // Turning to listen to her is not news: what they were doing stays.
  if (hw && now === 'listening' && G.t >= hw.t && G.t - hw.t < 30) return hw.text;
  r.hintWord = { text: now, t: G.t };
  return r.hintWord.text;
}

// Step 5's objective follows the fight (Batch H: it said only "The Warden has come to reconcile you", and the real
// trick showed on the boss bar alone, under a quarter). Ruth, Max and the bar say the same thing (src/ui/instruments.js
// wardenNote, src/script/climax.js ARRIVAL).
// Step 3's plain objective (no lesson running).
export const fightLine = () => `Beat the ${Nm.watcher}. Dodge with {dodge} just before it strikes, then hit back with {strike}`;
// Step 3's objective each frame: the lesson's step while it runs; once it is skipped, ignored or between steps (an
// extra Watcher), the plain line again, never the last step's words left standing (Batch H review). Between two of the
// lesson's parts, or while Ruth is talking, it waits a moment for the next step's words.
let lessonGoal = null, goalGap = 0;
export function fightObjective(dt) {
  const fg = fightGoal();
  if (fg) { G.objective = fg; lessonGoal = fg; goalGap = 0; return; }
  if (!(!G.objective || G.objective === lessonGoal || /lesson: beat the/.test(G.objective))) return;
  goalGap = G.dialog ? 0 : goalGap + dt;
  if (!teachesFight() || goalGap > 1.5) { G.objective = fightLine(); lessonGoal = null; }
}
export function wardenLine(K = G.registrar) {
  if (!K || !K.alive || K.leaving) return `The ${Nm.warden} has come to reconcile you`;
  if (K.kneel) return 'It kneels. Hold his hand: {use}';
  const pinned = G.rank < 6 && !G.story?.filed;
  if (pinned && K.hp / K.maxHp <= 0.25) return 'It will not fall. Let it grab you, then {focus}';
  return `The ${Nm.warden}: dodge in past its big swing, then hit it while it recovers`;
}

// Step 4's objective: one short clause, the most urgent goal winning (Batch E QA: lines that strung the step, a set
// piece and the meeting together ran off the screen). A defence first, then a set piece, then the rescue's own step.
// After the first rescue Max would like to meet her at the console: that is the line only while nothing more pressing
// is on (nobody convinced, woken or walking with her). Nothing waits for the meeting; it gives him his escort hacks.
export function stepFourLine(fl = flow()) {
  const tail = `  (${freedWords(G.freed, G.goal)})`;
  const counted = t => (/\d\s*\/\s*\d|\d of \d+ freed/.test(t) ? t : t + tail);
  if (fl.step === 3) return counted(fl.text);
  const beat = beatText();
  if (beat) return counted(beat);
  if (fl.step === 1 && argusDue()) return SP.ARGUS_DUE + (G.op.down > 0 ? ` · he is down ${Math.ceil(G.op.down)}s` : '') + tail;
  return counted(fl.text || 'Convince someone, wake them, defend them, and walk them to the clock tower');
}            // for the tests: what E would offer here, now

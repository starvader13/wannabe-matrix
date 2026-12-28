// The three layers of play, and every way between them.
//   STREET  Iris in the City.
//   LINE    Max at his console, on the street feed: her block from above, his hacks (src/hacks.js).
//   HALL    Max on his feet in the Hall: tins for her cot, the Drone, the console's scripts.
// One key goes from Iris to Max, and he is always put straight on the LINE (he sits down at the console by himself,
// unless he is carrying a tin for her). One way back works from anywhere: Tab or Esc, the pad's B or View, the
// IRIS button. The LINE and the HALL are one step apart (F, the pad's X, Stand up / Sit down).
// Iris is left hidden in a doorway, but not safe: the Watchers who were after her keep looking, Wanted does not
// cool while she is away, the Warden cannot be paused by leaving, and they pull her back the moment one is on her.
// src/story.js switchControl and backToWren do the swap itself; this file holds the rules, the timers and the words.
import { G, feed, emit } from './state.js';
import { hit } from './input.js';
import { hall } from './hall.js';
import { openFeed, closeFeed, anyUnlocked } from './hacks.js';
import { tickSay, unsay } from './tick.js';
import { sfx } from './audio.js';
import { lineClear } from './world.js';
import { dist } from './util.js';
import { Nm, Up } from './names.js';

/* ---------- the numbers, in one place ----------
   cool      seconds after coming back to Iris before Max can be played again (no flicking between them)
   seatR     Max this close to the console sits down at it with one press (F, the pad's X, Sit down)
   warnR     a Watcher closing on her inside this: the Iris card warns and Max says so, before the pull-back
   iframes   seconds she cannot be hurt after Max pulls her back
   holdHeat  seconds Wanted holds where it was after she is back, before it starts to cool
   wipe/dip/back   the transitions: into the LINE, between the LINE and the HALL, back to Iris (cut by Calm camera
             and by the system's reduced motion)
   flash     seconds the IRIS · LINE · HALL strip shows after a switch
   promptAfter  seconds into stage 4, on a quiet street, before Max first asks to be played                  */
export const SW = { cool: 1.5, seatR: 400, warnR: 300, iframes: 0.6, holdHeat: 3, wipe: 0.25, dip: 0.2, back: 0.2, flash: 2, promptAfter: 4 };

// Where Max sits at the console (the spot he has always started from).
export const seat = () => ({ x: hall.console.x + 26, y: hall.console.y + 28 });
// Which layer the player is in: 'street', 'line', 'hall', or 'body' (Iris herself out in the Hall).
export function layer() {
  if (G.control === 'tick') return G.watch ? 'line' : 'hall';
  return G.realm === 'real' ? 'body' : 'street';
}
export const maxHall = () => G.control === 'tick' && G.realm === 'real' && !G.watch;
// Max on his feet is for after they have met (or once someone is out, whether or not she went to meet him).
// Before that, playing Max is the LINE only: one new place to learn, not two.
export const hallOpen = () => !!(G.story?.metArgus || (G.freed?.length || 0) >= 1 || G.stage >= 5);

// A Watcher or the Warden at arm's length, or close and with a clear line to her.
export function onHer(p) {
  return G.ents.some(e => (e.kind === 'usher' || e.kind === 'registrar') && e.alive && !e.leaving &&
    (dist(e, p) < 110 || (dist(e, p) < 230 && lineClear(e, p))));
}
// The Warden is out after her: no switching until it is down (stopping the boss by leaving is not a move).
export const wardenOn = () => { const r = G.registrar; return !!(r && r.alive && !r.leaving && !G.wardenWait); };     // (it waits while she practises)

// Why Iris cannot hand over to Max right now, or null if she can. short: a few capitals for a dimmed button or the
// HUD; text: the line the feed says when it is tried anyway ('' says nothing).
export function whyNot(p = G.player) {
  const op = G.op;
  if (!op.unlocked) return { code: 'locked', short: '', text: '' };
  if (G.fade || G.over) return { code: 'busy', short: '', text: '' };
  if (G.realm !== 'sim') return { code: 'hall', short: '', text: `${Nm.max} is right here beside you. Go back in first.` };
  if (op.down > 0) return { code: 'down', short: `DOWN ${Math.ceil(op.down)}s`, text: `${Nm.max} is down for another ${Math.ceil(op.down)} seconds.` };
  if (!p || p.ko > 0 || p.reaction?.fall) return { code: 'ko', short: 'WAIT', text: '' };
  // Mid-move (a climb, a leap, a vault, a run up a wall, a fall): she finishes it first. Handing over would land her.
  if (moving(p)) return { code: 'move', short: 'WAIT', text: '' };
  // Control is walking her (T): take her back first, so the reins are handed back properly.
  if (p.auto) return { code: 'auto', short: Up.control, text: `${Nm.control} is walking her. Move to take her back first.` };
  if (wardenOn()) return { code: 'warden', short: Up.warden, text: `The ${Nm.warden} is after her. ${Nm.max} cannot take over until it is down.` };
  if (onHer(p)) return { code: 'seen', short: 'SEEN', text: 'You cannot hide with them this close. Break their line of sight first.' };
  if (G.swapCd > 0) return { code: 'cool', short: `WAIT ${Math.ceil(G.swapCd)}s`, text: `${Nm.max} needs a moment. Try again in ${Math.ceil(G.swapCd)}s.` };
  return null;
}

// A move that has to finish where it lands.
export const moving = p => !!(p.climb || p.dodge?.leap || p.vault || p.wallRun || p.overEdge || p.dropFrom != null || p.dropT > 0);

// Why Max cannot hand back to Iris right now, or null. A Drone with its eye on him has to be lost first: leaving
// does not leave the Drone behind (its meter waits for him, src/story.js switchControl). The pull-back when one of
// them reaches her (src/story.js watchOverHer) is not a choice and is never refused.
export function whyNotBack() {
  if (G.fade || G.over) return { code: 'busy', short: '', text: '' };
  if (hall.seen > 0) return { code: 'seen', short: 'SEEN', text: `A Drone has ${Nm.max} in sight. Get out of its view first.` };
  return null;
}
// For src/story.js: whether a menu or panel was closed this moment (the key that closed it is not also a way back).
// (A menu's own frame is skipped by src/main.js as well; this only covers the next few frames, so a deliberate
// second Esc right after resuming still works.)
export const justClosed = () => G.t - (G.codeT ?? -9) <= 0.25 || G.t - (G.menuT ?? -9) <= 0.1;

/* ---------- the transitions ---------- */

let reduced = null;
const motionOff = () => { if (reduced === null) reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || false; return !!(reduced && reduced.matches); };
// For tests: stand in for the system's reduced-motion setting (null: ask the system again).
export const _motion = q => { reduced = q; };
// Calm camera or reduced motion: no wipe, no dip, just the cut.
export const still = () => !!G.calm || motionOff();
// kind: 'wipe' (into the LINE), 'dip' (between the LINE and the HALL), 'back' (to Iris). The strip flashes either way.
export function swapFx(kind) {
  G.swapFlash = G.t;
  G.swapFx = still() ? null : { kind, t: 0, dur: kind === 'wipe' ? SW.wipe : kind === 'dip' ? SW.dip : SW.back };
  return G.swapFx;
}

// The wipe or dip to draw this frame, if any. A pause, the notes, a pad pulled out, a scene or the editor coming up
// over it ends it there: it is never left frozen over them, nor finished when they close.
export function fxShown() {
  if (G.swapFx && (G.help || G.padLost || G.gfxLost || G.dialog || G.code || G.over || !G.started)) G.swapFx = null;
  return G.swapFx;
}

/* ---------- Max at the console ---------- */

export function seatMax() {
  const s = seat(), m = hall.me;
  m.x = G.op.x = s.x; m.y = G.op.y = s.y; m.moving = false;
  m.facing = Math.atan2(hall.console.y - s.y, hall.console.x - s.x);
}
// Max says something where the player can see it: on the feed's own line, or as his voice in the Hall.
function maxSays(text, dur = 5, how = {}) {
  if (G.watch) { G.watch.line = { text, t: G.t }; return true; }
  return tickSay(text, { dur, ...how });
}
// Max on his feet near enough the console to sit down with one press.
export const canSit = () => G.control === 'tick' && !G.watch && !G.op.carrying && anyUnlocked() &&
  Math.hypot(hall.me.x - hall.console.x, hall.me.y - hall.console.y) <= SW.seatR;
// From the HALL to the LINE: anywhere near the console, not with a tin in his hands.
export function sitDown() {
  const m = hall.me, cs = hall.console;
  if (G.control !== 'tick' || G.watch || !anyUnlocked()) return false;
  if (G.op.carrying) { feed('Your hands are full. Take the tin to her cot first.'); sfx('deny'); return false; }
  if (Math.hypot(m.x - cs.x, m.y - cs.y) > SW.seatR) { feed(`Too far from the ${Nm.console}. Walk back towards it.`); sfx('deny'); return false; }
  seatMax();
  if (!openFeed()) return false;
  swapFx('dip');
  feed(`${Nm.max} sits back down at the ${Nm.console}.`);
  return true;
}
// From the LINE to the HALL. Before the two have met he stays on the line (unless a Drone has seen him: then he
// has to be able to move).
export function standUp() {
  if (G.control !== 'tick' || !G.watch) return false;
  if (!hallOpen() && !(hall.seen > 0)) { maxSays('Stay on the line with me for now. The Hall can wait until you have someone out.', 5, { again: true }); sfx('deny'); return false; }
  closeFeed(); swapFx('dip'); sfx('ui');
  feed(`${Nm.max} pushes back from the ${Nm.console} and stands up in the Hall.`);
  emit('maxUp');                                  // the lessons (src/lessons.js L14)
  const tips = G.tips || (G.tips = {});
  if (!tips.hall) { tips.hall = true; tickSay(`This is the Hall. {watch} near the ${Nm.console} puts me back on the line. {wren} takes you to her.`, { dur: 8 }); }
  return true;
}

/* ---------- what is happening to Iris ---------- */

// For the Iris card on the LINE and in the HALL.
export function irisState(p = G.player) {
  let near = Infinity, hunted = 0;
  for (const u of G.ushers) if (u.alive && !u.leaving && u.target === p) { hunted++; near = Math.min(near, dist(u, p)); }
  return {
    hp: p.hp, maxHp: p.maxHp, hunted, near,
    state: p.present ? 'seen' : hunted ? 'searched' : 'hiding',
    warn: hunted > 0 && G.t - (G.irisWarn ?? -99) < 1.5,
  };
}

/* ---------- each frame ---------- */

// back: src/story.js backToWren. Called from the story's frame (after the Watchers and Wanted have moved).
export function updateSwitching(dt, back) {
  const p = G.player, tips = G.tips || (G.tips = {});
  if (G.swapFx) { G.swapFx.t += dt; if (G.swapFx.t >= G.swapFx.dur) G.swapFx = null; }
  if (G.swapCd > 0) G.swapCd = Math.max(0, G.swapCd - dt);
  if (!p) return;
  const away = G.control === 'tick' && p.away;
  // Wanted does not cool while she is away, nor for heatHold seconds after she is back (src/agents.js updateTally
  // skips her then). Whatever the story clears or a hot trace adds in that time stands.
  if (!away && G.heatHold > 0) G.heatHold = Math.max(0, G.heatHold - dt);

  if (G.control === 'tick') {
    // A Watcher closing on her: warn before the pull-back (src/story.js watchOverHer), once in a while.
    const s = irisState(p);
    if (!p.present && s.near < SW.warnR && s.near < (G.irisNear ?? Infinity) - 0.25 && !(G.t - (G.irisWarn ?? -99) < 1.5)) {
      G.irisWarn = G.t;
      if (!(G.t - (G.irisWarnSaid ?? -99) < 8)) { G.irisWarnSaid = G.t; maxSays(`One of them is heading her way. Be ready to go back.`, 3, { urgent: true }); sfx('glitch'); }
    }
    G.irisNear = s.near;
    // The one way back: Esc (and Tab, the pad's B and View, the IRIS button, through src/main.js). A key that just
    // closed the scripts' editor is not also a way back.
    if (!justClosed() && hit('Escape')) {
      const no = whyNotBack();
      if (!no) { back(); return; }
      if (no.text) { feed(no.text, 'warn'); sfx('deny'); }
    }
    if (G.watch) {
      if (G.t > G.watch.t0 && hit('KeyF', 'FeedLeave')) standUp();
      else if (hit('KeyE') && G.on.console) G.on.console();
      // After his first hack lands: how to get back to her.
      const f = G.watch;
      if (f && !tips.lineBack && G.hacks && Object.values(G.hacks.fired || {}).some(n => n > 0) && !(f.line && G.t - f.line.t < 2.5)) {
        tips.lineBack = true; f.line = { text: '{wren} takes you back to her, whenever you like.', t: G.t };
      }
    } else if (hit('KeyF')) sitDown();
    return;
  }
  G.irisNear = Infinity;
  // A replay or a Trial (src/mastery.js) is practice, not the street (Batch I: his "Press Tab, I will show you your street"
  // and the lit cue stayed up through a Quiet Yard replay). His ask is withdrawn, its line cut short, and asked again from
  // the start of a quiet spell once the practice is over.
  if (G.mastery?.run) {
    if (G.switchPrompt && !tips.switched) {
      G.switchPrompt = false; G.switchPromptAt = null;
      if (G.switchLine) unsay(G.switchLine);      // (his introduction with it, if it was in it; on screen, or still waiting its turn)
    }
    G.switchAge = 0; G.switchLine = null;
    return;
  }
  // Stage 4, the first quiet moment on the street: Max asks to be played, and the Max key stays lit until he is.
  if (G.stage === 4 && G.op.unlocked && !tips.switched && G.realm === 'sim' && !G.dialog) {
    G.switchAge = (G.switchAge || 0) + dt;
    if (!G.switchPrompt && G.switchAge > SW.promptAfter && !whyNot(p) && !G.ushers.some(u => u.alive && !u.leaving && u.target === p)) {
      G.switchPrompt = true; G.switchPromptAt = G.t;
      // The first time he speaks to her, he says who he is; never again (src/script/spine.js ARGUS_RADIO).
      // (tickSay says who he is if he has not yet, and counts him named only if the line played.)
      const said = tickSay('Press {tick}. I will show you your street from up here.', { dur: 8 });
      // One at a time (QA wave 2: the lit "Tab  Max" cue and his line said the same thing at once): the cue waits until
      // he has said it (src/ui/layers.js cue), and asks for its while from then.
      if (said) { G.switchPromptAt = said.until; G.switchLine = said; }      // (said is his line itself: it may be waiting its turn, src/pace.js)
    }
  }
}

// Tab before anyone is on the line: from the waking on, a word, not silence; before it, nothing at all.
export function nobodyYet() {
  if (G.stage < 2 || G.stage >= 4) return;
  if (G.t - (G.nobodyAt ?? -99) < 20) return;
  G.nobodyAt = G.t;
  feed('Nobody is on the line yet.');
}

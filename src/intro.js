// The opening: about fifty seconds of the City at ten past four, before the title, on a first visit. No video: it is the
// game's own street, people, camera and post effects, drawn live by src/render3d.js (its drawIntro), with the 3D bits
// that belong to the opening alone (the birds, the lens) in src/intro3d.js and its words in src/script/intro.js.
//
// The shots, in order (SHOTS below; seconds):
//   0    over the roofs to the clock tower, out of black            "Good afternoon. It is ten past four."
//   8    the street outside the café, people about their afternoon
//   15.5 Adrian at the window table, two cups; he looks to the door, the same way, three times
//                                                                    "Stay as long as you like. Everyone does."
//   23   the tower from the square; three birds cross, one stops in the air
//   28.4 the picture stutters (the game's own slipping bands)
//   30   a second and a half in the Hall: a dim row of cots, a still hand. No words.
//   31.5 back on the café terrace from above, as if nothing happened  "Nothing needs to change."
//   37.5 the clock face: the second hand ticks round, one tick heard at twelve, and stops one second past: the dead second.
//        The sound goes with it.
//   44.5 the street past the café, slowing to a stop, held
//   48.6 Iris at her door, still; the lens settles behind her and the title lands on it.
//   52   the title screen itself (from the pause menu: a title card, then back to the game).
//
// While it runs it owns the frame (src/main.js calls introStep instead of the game), so the game's clock, story and
// checkpoint stand still, and nothing of it is left behind when it ends or is skipped: G.intro goes, the keys held to
// skip it are let go, and the 3D view takes back its own camera the next frame. It never plays under the tests, the
// smokes, ?skipintro, a headless browser, or for a player who already has a story saved.
import { G } from './state.js';
import { PROD, urlParam } from './env.js';
import { plaza, T } from './world.js';
import { sfx } from './audio.js';
import { updateExtras } from './extras.js';
import { device } from './input.js';
import { INTRO_LINES, INTRO_SKIP } from './script/intro.js';

export const INTRO_KEY = 'bt.introSeen';             // localStorage, in the game's bt. style: '1' once it has been seen
export const LENGTH = 52;                            // seconds, first visit (a replay adds its title card: REPLAY_END)
export const REPLAY_END = 54.5;
export const HOLD_SKIP = 0.6;                        // seconds a key, a finger or a button is held to skip
export const BEATS = { stutter: [28.4, 30], hall: [30, 31.5], toll: 42.5, dead: 43.5, freeze: [43.5, 46.2], title: [48.5, 51.5], words: [49.3, 51.6] };
const KERB = 0.12, DIAL_Y = KERB + 4.45 * 1.6, DIAL_OUT = 0.957 * 1.6;     // src/tower3d.js DIAL, at render3d's TOWER_K

// Hooks the page fills in (src/main.js): clear() lets go of every key, finger and button the game still thinks held.
export const introHooks = { clear: null };

/* ---------- whether it plays ---------- */

// Pure enough to test: the page, the address, what is saved, the browser.
export function introDue({ search = globalThis.location?.search, store = globalThis.localStorage, page = typeof document !== 'undefined' && !!document.body,
  nav = globalThis.navigator, prod = PROD, save = false, resume = false } = {}) {
  if (!page) return false;                                           // node: the tests and the smokes
  if (!prod && urlParam('intro', search) !== null) return true;     // a developer asking for it (screenshots)
  if (!prod && urlParam('skipintro', search) !== null) return false;
  if (save || resume) return false;                                  // a story already under way: not a first visit
  if (nav && (nav.webdriver || /HeadlessChrome/.test(nav.userAgent || ''))) return false;      // automated runs
  try { if (store && store.getItem(INTRO_KEY)) return false; } catch (e) { return false; }
  return true;
}
function remember() { try { globalThis.localStorage?.setItem(INTRO_KEY, '1'); } catch (e) { /* not kept: it plays again next time */ } }

/* ---------- the shots ---------- */

const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const env = (t, a, b, i = 0.4, o = 0.6) => Math.min(smooth(a, a + i, t), 1 - smooth(b - o, b, t));

// Every position is in the 3D view's units (one tile is one unit; y is height), worked out from the city as built.
export function plan(world = { tower: plaza.tower, seat: G.cafeSeat, home: G.player }) {
  const tx = world.tower.x / T, tz = world.tower.y / T;
  const s = world.seat, ax = s ? s.x / T : tx - 10.4, az = s ? s.y / T : tz + 1.45, bx = s?.table ? s.table.x / T : ax - 0.55;
  const hx = (world.home?.x ?? 384) / T, hz = (world.home?.y ?? 310) / T;
  const fz = tz + DIAL_OUT;                           // the south dial's face
  const S = (id, t0, t1, from, to, fov = 50, o = {}) => ({ id, t0, t1, scene: 'city', from, to, fov, ...o });
  return [
    S('roofs', 0, 8, [[tx - 3.5, 11.5, tz + 22], [tx, 7.6, tz]], [[tx - 2, 9.6, tz + 17], [tx, 7.4, tz]], 46),
    S('street', 8, 15.5, [[ax - 9.5, 1.75, az + 1.35], [ax + 2, 1.35, az - 0.5]], [[ax - 6, 1.7, az + 1.25], [ax + 2, 1.3, az - 0.5]], 52),
    S('table', 15.5, 23, [[bx - 1.75, 1.5, az + 0.75], [ax, 1.12, az - 0.05]], [[bx - 1.35, 1.44, az + 0.6], [ax, 1.12, az - 0.05]], 40, { repeat: true }),
    S('tower', 23, 30, [[tx - 3, 1.75, tz + 8.2], [tx, 6.2, tz]], [[tx - 2.6, 1.85, tz + 7.6], [tx, 9.6, tz]], 56, { birds: true }),
    { id: 'row', t0: 30, t1: 30.85, scene: 'hall', from: [[6.4, 1.0, 12.75], [24, 0.45, 10.9]], to: [[6.75, 0.98, 12.45], [24, 0.45, 10.9]], fov: 44 },
    { id: 'hand', t0: 30.85, t1: 31.5, scene: 'hall', from: [[17.78, 0.92, 12.02], [17.12, 0.52, 11.2]], to: [[17.75, 0.9, 11.99], [17.12, 0.52, 11.2]], fov: 36 },
    S('again', 31.5, 37.5, [[ax + 3.3, 3.5, az + 3.3], [ax - 1.6, 0.9, az + 0.3]], [[ax + 2.4, 3.35, az + 3.6], [ax - 1.6, 0.9, az + 0.3]], 50),
    S('dial', 37.5, 44.5, [[tx + 0.35, DIAL_Y - 0.75, fz + 3.9], [tx, DIAL_Y, fz]], [[tx + 0.2, DIAL_Y - 0.5, fz + 3.1], [tx, DIAL_Y, fz]], 38, { slowAfter: 43.5 }),
    S('still', 44.5, 48.6, [[ax + 2.7, 1.56, az + 1.45], [ax - 6, 1.2, az + 0.6]], [[ax + 2.1, 1.53, az + 1.38], [ax - 6, 1.2, az + 0.6]], 48, { slowAfter: 43.5 }),
    S('iris', 48.6, LENGTH + 3, [[hx + 1.9, 1.85, hz + 2.9], [hx - 0.1, 1.3, hz]], [[hx + 1.5, 1.9, hz + 3.1], [hx - 0.1, 1.3, hz]], 46),
  ];
}

// The world's speed: running, then slowing to a standstill from the dead second, then (under the title) running again.
export function rateAt(t) {
  if (t < BEATS.freeze[0]) return 1;
  if (t < LENGTH - 1.2) return 1 - smooth(BEATS.freeze[0], BEATS.freeze[1], t);
  return smooth(LENGTH - 1.2, LENGTH, t);
}
// The tower's second hand, in seconds past the minute: a tick a second, twelve at the toll, one past at the dead
// second, and there it stays (trembling a little, as if it were still trying).
export function dialSeconds(t) {
  if (t < BEATS.dead) return (Math.floor(t + 0.5) + 17) % 60;
  const k = t - BEATS.dead;
  return 1 + 0.12 * Math.sin(k * 31) * Math.exp(-k * 1.6) * (k < 2.5 ? 1 : 0);
}

const V = { scene: 'city', eye: [0, 0, 0], at: [0, 0, 0], fov: 50, shot: '', game: 0, stutter: 0, sec: 0, clock: 0, bars: 1, black: 0,
  titleIn: 0, card: 0, grade: 0, repeat: 0, birds: false, t: 0, still: false, replay: false };
export function introView(I = G.intro) {
  if (!I) return null;
  const t = I.t, still = I.still, shots = I.shots;
  let s = shots[shots.length - 1];
  for (const x of shots) if (t >= x.t0 && t < x.t1) { s = x; break; }
  // A slow drift: nearly constant speed, eased only at its very ends. With reduced motion or the calm camera the same
  // shot travels a third as far.
  let u = clamp01((t - s.t0) / (s.t1 - s.t0));
  if (s.slowAfter && t > s.slowAfter) {             // after the dead second the lens slows down with everything else
    const k0 = (s.slowAfter - s.t0) / (s.t1 - s.t0), rest = Math.max(0, t - s.slowAfter), sl = Math.min(rest, 1.4) - 0.36 * Math.min(rest, 1.4) ** 2 / 1.4;
    u = clamp01(k0 + sl / (s.t1 - s.t0) + (rest > 1.4 ? 0.02 * (rest - 1.4) / (s.t1 - s.t0) : 0));
  }
  let e = u * 0.82 + 0.18 * u * u * (3 - 2 * u);
  if (still) e = 0.5 + (e - 0.5) * 0.33;
  for (let i = 0; i < 3; i++) { V.eye[i] = lerp(s.from[0][i], s.to[0][i], e); V.at[i] = lerp(s.from[1][i], s.to[1][i], e); }
  V.scene = s.scene; V.fov = s.fov; V.shot = s.id; V.t = t; V.still = still; V.replay = I.mode === 'replay';
  // The lens hands over to the game's own camera (the title's view of Iris, or wherever she is in a replay).
  V.game = smooth(BEATS.title[0], BEATS.title[1], t);
  // The stutter: three slips, then the cut. Gentler with reduced motion.
  const [s0, s1] = BEATS.stutter;
  let st = t >= s0 && t < s1 ? (t < s0 + 0.3 ? 0.55 : t < s0 + 0.5 ? 0 : t < s0 + 0.9 ? 1 : t < s0 + 1.1 ? 0.15 : 1) : 0;
  if (t >= BEATS.hall[1] && t < BEATS.hall[1] + 0.22) st = 0.5;                    // and once more, coming back
  V.stutter = st * (still ? 0.3 : 1);
  V.sec = dialSeconds(t);
  V.clock = I.clock;
  V.bars = 1 - smooth(BEATS.title[0], BEATS.title[1] - 0.4, t);
  V.black = 1 - smooth(0.15, 2.2, t);
  V.titleIn = V.replay ? 0 : smooth(BEATS.words[0], BEATS.words[1], t);
  V.card = V.replay ? env(t, BEATS.words[0], REPLAY_END, 0.9, 1.2) : 0;
  V.grade = smooth(BEATS.freeze[0], BEATS.freeze[1], t) * (1 - smooth(BEATS.title[0] + 1, LENGTH - 0.3, t));
  V.repeat = s.repeat ? 1 : 0;
  V.birds = t >= 23 && t < BEATS.hall[0] ? 1 : t >= BEATS.hall[0] ? 2 : 0;          // 2: the stopped one is still up there
  return V;
}
// Adrian at the table looks to the café door: the same turn of the head, the same timing, three times over.
export function lookAt(t) {
  const k = (t - 16.2) / 1.9, n = Math.floor(k);
  if (k < 0 || n > 2) return 0;
  const u = k - n;
  return u < 0.7 ? Math.sin(Math.PI * u / 0.7) ** 2 : 0;
}
// The birds over the square, worked out from the time alone (so a seek, or a slow frame, puts them in the same place):
// three cross from west to east; the middle one stops dead at BIRD_STOP, wings up, and stays.
export const BIRD_STOP = 25.6;
const FLOCK = [{ dx: -5.4, y: 10.1, dz: 3.1, sp: 4.4 }, { dx: 3.2, y: 9.2, dz: 2.6, sp: 4.1 }, { dx: -7.8, y: 9.5, dz: 1.9, sp: 3.9 }];
export function birdAt(i, t, tower) {
  // Already in flight when the shot cuts in; the middle one stops in the open sky to the right of the tower.
  const tx = tower.x / T, tz = tower.y / T, f = FLOCK[i], at = i === 1 ? Math.min(t, BIRD_STOP) : t, k = at - BIRD_STOP;
  const x = tx + f.dx + k * f.sp, y = f.y + Math.sin(at * 1.3 + i) * 0.22, z = tz + f.dz + k * 0.35;
  const flap = i === 1 && t >= BIRD_STOP ? 0.55 : Math.sin(t * (10 + i * 1.3));
  return { x, y, z, flap, yaw: Math.atan2(0.35, f.sp) };
}

/* ---------- running it ---------- */

const keysDown = new Set(), ptrs = new Set();
let padDown = false, wasPad = false, listening = false;
const light = () => { const I = G.intro; if (I) I.lit = I.t; };
const onKey = e => {
  const I = G.intro; if (!I || e.repeat) return;
  if (e.code === 'Escape') { I.skipNow = true; return; }
  keysDown.add(e.code); light();
};
const onKeyUp = e => keysDown.delete(e.code);
const onDown = e => { ptrs.add(e.pointerId); light(); };
const onUp = e => ptrs.delete(e.pointerId);
const onBlur = () => { keysDown.clear(); ptrs.clear(); };
function listen(on) {
  const f = on ? globalThis.addEventListener : globalThis.removeEventListener;
  if (typeof f !== 'function' || on === listening) { if (!on) onBlur(); return; }
  listening = on;
  f('keydown', onKey, true); f('keyup', onKeyUp, true);
  f('pointerdown', onDown, true); f('pointerup', onUp, true); f('pointercancel', onUp, true);
  f('blur', onBlur);
  if (!on) onBlur();
}
function readPad() {
  let any = false;
  try { for (const gp of globalThis.navigator?.getGamepads?.() || []) if (gp && gp.buttons) for (const b of gp.buttons) if (b && (b.pressed || b.value > 0.5)) any = true; } catch (e) { /* no pads */ }
  if (any && !wasPad) light();
  wasPad = padDown = any;
}
export const _input = { down: onKey, up: onKeyUp };     // (for the tests)
export const introHeld = () => keysDown.size > 0 || ptrs.size > 0 || padDown;

const calmNow = () => !!G.calm || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
// mode: 'first' (before the title) or 'replay' (from the pause menu). at: where to start (a developer's seek).
export function startIntro(mode = 'first', at = 0) {
  if (G.intro) return false;
  const now = globalThis.performance?.now?.() ?? 0;
  G.intro = { mode, t: at, last: at, clock: now / 1000, rate: 1, held: 0, lit: -9, skipNow: false, hold: false, seen: false, waited: 0,
    shots: plan(), still: calmNow(), sound: { city: 1, hall: false } };
  // A key that was down before it started (the Enter that chose the menu row) is not a hold.
  keysDown.clear(); ptrs.clear(); wasPad = true; padDown = false;
  listen(true);
  try { document.body?.classList?.add('intro'); } catch (e) { /* no page */ }
  return true;
}

// One frame of it, in real seconds.
// (the roof shot runs 0 to 8 s; the street, with its passers-by, begins at 8)
export const WAIT_FROM = 5.5, WAIT_AT = 7.6, WAIT_MAX = 30;
export function introStep(dt) {
  const I = G.intro;
  if (!I) return;
  readPad();
  I.still = calmNow();
  if (I.skipNow) { endIntro('skip'); return; }
  if (introHeld()) { I.held += dt; I.lit = I.t; if (I.held >= HOLD_SKIP) { endIntro('skip'); return; } }
  else I.held = 0;
  // People still on their way (src/render3d.js peopleBehind, the load behind the title): the opening's first shot is
  // over the roofs and has nobody in it, so it slows to a drift and waits there, up to WAIT_MAX, rather than cut to an
  // empty café and an empty Hall. A replay never waits (they are in by then).
  const waiting = G.peopleWait != null && I.mode !== 'replay' && I.waited < WAIT_MAX;
  if (!I.hold) {
    if (waiting && I.t >= WAIT_FROM) { I.waited += dt; I.t = Math.min(WAIT_AT, I.t + dt * 0.12); }
    else I.t += dt;
  }
  const t = I.t;
  I.rate = rateAt(t);
  I.clock += dt * I.rate;
  updateExtras(dt * I.rate);                             // the passers-by walk on, and slow, and stop
  cues(I, I.last, t);
  I.last = t;
  // What the ear gets (src/audio.js introSound): the street's hum, the Hall's cold machinery for a moment, a quieter
  // street on the clock, and nothing at all from the dead second until the title.
  const hall = t >= BEATS.hall[0] && t < BEATS.hall[1];
  I.sound.hall = hall;
  I.sound.city = t < 37.5 ? 1 : t < BEATS.dead ? 0.55 : t < LENGTH - 1.5 ? 0 : 0.35 * smooth(LENGTH - 1.5, LENGTH, t);
  if (!I.seen && t > 8) { I.seen = true; remember(); }   // seen enough to count, even if the tab is closed now
  if (t >= (I.mode === 'replay' ? REPLAY_END : LENGTH)) endIntro('end');
}
// One-shot sounds, as the time passes them (a seek past one does not set it off).
function cues(I, a, b) {
  if (b - a > 0.5 || b <= a) return;
  const past = x => a < x && b >= x;
  if (past(BEATS.stutter[0] + 0.5)) sfx('glitch');
  if (past(BEATS.toll)) sfx('toll');                     // the one tick that is heard: twelve
}

// how: 'end' or 'skip'. Leaves the game exactly as it was: nothing of the opening stays.
export function endIntro(how = 'skip') {
  const I = G.intro;
  if (!I) return null;
  listen(false);
  remember();
  try { document.body?.classList?.remove('intro'); } catch (e) { /* no page */ }
  G.intro = null;
  try { introHooks.clear?.(); } catch (e) { /* nothing held */ }
  return how;
}

/* ---------- the words over it ---------- */

const CREAM = '#fff5dc', GOLD = '#e7c98a', BAR = '#0b0c0b';
// The title's shade over the street, ahead of the title itself (src/render3d.js drawIntro): 0 to 1.
export const introShade = t => smooth(BEATS.title[0] - 1.4, BEATS.title[0] + 0.1, t);
export const introBars = (w, h) => Math.max(0, Math.round((h - w / 2.25) / 2));     // a wide frame; none on a phone already that wide
// c: the HUD's 2D context, scaled to CSS pixels; w, h: the view in CSS pixels. Drawn over the picture, under nothing.
export function drawIntroOverlay(c, w, h, v = introView()) {
  if (!v) return;
  const I = G.intro, t = v.t, small = h < 460 || w < 760, bar = introBars(w, h) * v.bars;
  c.save();
  c.globalAlpha = 1; c.textBaseline = 'middle';
  if (bar > 0.5) { c.fillStyle = BAR; c.fillRect(0, 0, w, bar); c.fillRect(0, h - bar, w, bar); }
  if (v.black > 0.002) { c.fillStyle = `rgba(8,9,8,${v.black})`; c.fillRect(0, 0, w, h); }
  // A caption: the speaker small above, the line in the game's serif, centred low in the frame.
  for (const [a, b, who, line] of INTRO_LINES) {
    if (t < a || t > b) continue;
    const k = v.still ? (t < b - 0.05 ? 1 : 0) : Math.min(smooth(a, a + 0.6, t), 1 - smooth(b - 0.8, b, t));
    const size = small ? (w < 640 ? 17 : 19) : Math.round(Math.max(22, Math.min(29, h * 0.033)));
    const y = h - Math.max(bar, 0) - (small ? 34 : 58) + (v.still ? 0 : (1 - smooth(a, a + 0.6, t)) * 5);
    c.globalAlpha = k;
    const g = c.createRadialGradient(w / 2, y - 6, 4, w / 2, y - 6, Math.min(w * 0.42, 520));
    g.addColorStop(0, 'rgba(8,10,10,0.42)'); g.addColorStop(1, 'rgba(8,10,10,0)');
    c.fillStyle = g; c.fillRect(0, y - 90, w, 150);
    c.textAlign = 'center';
    c.fillStyle = GOLD; c.font = `600 ${small ? 9 : 11}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    if ('letterSpacing' in c) c.letterSpacing = '2.4px';
    c.fillText(who.toUpperCase(), w / 2 + 1.2, y - size * 1.05 - 4);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    c.fillStyle = CREAM; c.font = `400 ${size}px Georgia, "Times New Roman", serif`;
    c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 8;
    c.fillText(line, w / 2, y);
    c.shadowBlur = 0;
  }
  // The skip hint: small, bottom right, in the bar where there is one. Faint until a press lights it; a ring fills
  // while it is held. Gone once the title is coming in.
  const showHint = t > 1.2 && t < BEATS.words[0];
  if (I && showHint) {
    const lit = t - I.lit < 2.6 || I.held > 0, word = INTRO_SKIP[device.kind] || INTRO_SKIP.keys;
    const x = w - (small ? 18 : 34), y = h - Math.max(bar / 2, small ? 18 : 26);
    c.globalAlpha = (lit ? 0.92 : 0.5) * smooth(1.2, 1.8, t) * (1 - smooth(BEATS.words[0] - 0.4, BEATS.words[0], t));
    c.textAlign = 'right'; c.fillStyle = CREAM; c.font = `600 ${small ? 9 : 10}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    if ('letterSpacing' in c) c.letterSpacing = '1.8px';
    c.fillText(word, x - 22, y + 0.5);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    c.strokeStyle = 'rgba(255,245,220,0.35)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(x - 7, y, 6.5, 0, Math.PI * 2); c.stroke();
    if (I.held > 0) {
      c.strokeStyle = '#ffd27a'; c.lineWidth = 2;
      c.beginPath(); c.arc(x - 7, y, 6.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, I.held / HOLD_SKIP)); c.stroke();
    }
  }
  c.restore();
}

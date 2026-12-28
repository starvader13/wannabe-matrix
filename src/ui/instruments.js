import { actionCue, drawAction, ACTION_HEIGHT } from './action.js';
import { G, compute, SKILLS } from '../state.js';
import { operator } from '../weft_host.js';
import { active, SHOWN } from '../deep.js';
import { hackRows } from '../hacks.js';
import { latest, spoken } from './notices.js';
import { BONE, RED, ICE, DARK, BLUE, MUTED, FACE, MONO, limit, pad, clock, text, rect, line, label, tally, marks, wrap, shadow, slab, measure, lineK } from './paint.js';
import { campStamp } from './camp.js';
import { Nm, Up } from '../names.js';
import { AREAS, levelOf, levelWord, moodOf, moodWord } from '../civic.js';
import { cardCover } from './civic.js';
import { maxPanel } from './layers.js';
import { cardSays } from './lesson.js';
import { practiceGoal } from '../mastery.js';
import { maxHall, whyNot } from '../switching.js';
import { hudMore } from '../settings.js';
import { argusDue } from '../hall.js';
import { freedSplit } from '../script/rescues.js';

// THE QUIET SCREEN (owner, 2026-12-24: "too much data on screen"). By default the street shows only what matters now:
//   health and Focus   only in a fight, while low or hurt a moment ago, or while Focus is on; they fade in and out
//   the objective      one line (a second only if it has to wrap), always
//   prompts            only when there is something to do: the action cue, Max's offer while it stands, a raid
//   counts             freed and coins for a few seconds when they change, never standing
//   the feed           two lines at most, and only for a few seconds
//   the keys           while the story is still teaching them (before the first fight), and the mouse-look reminder
// Settings › Camera › More HUD info (hudMore) brings every count, key and label back. REPORT-B-UI.md has the inventory.
export { hudMore };
export const QUIET = { vitalsHold: 4, fade: .45, countsHold: 4, feedLife: 7, feedRows: 2, lowHp: .5, listHold: 4 };

// The part of town Iris is in, its level and its mood (src/civic.js), one small line under Wanted:
// "WEST SIDE  /  CURFEW · stubborn". The words are made again only when one of the three changes.
// Only in the City, in stage 4, while she is herself. The level's mark: a hollow tick for Calm, a half for Watched,
// a full one for Curfew.
const area = () => (G.stage === 4 && G.civic && !dial.real && G.control === 'wren' ? G.civic.here : -1);
const said = { key: -1, text: '' };
const areaText = i => { const k = i * 100 + levelOf(i) * 10 + moodOf(i) + 2; if (k !== said.key) { said.key = k; said.text = `${Up[AREAS[i]]}  /  ${levelWord(i).toUpperCase()} · ${moodWord(i)}`; } return said.text; };
function areaMark(c, x, y, i, fg) {
  const lv = levelOf(i);
  c.globalAlpha = lv ? 1 : .55; rect(c, x, y - 5, 3, 10, fg);
  if (lv) rect(c, x + 5, y - 5, 3, 10, fg);
  if (lv > 1) rect(c, x + 10, y - 5, 3, 10, fg);
  c.globalAlpha = 1;
}

// UI motion uses wall time, including during hit-stop. Integrate the world rate
// explicitly: G.t also advances in menus and does not track every change of G.ts.
const dial = {
  now: 0, phase: .34, spread: 0, combat: false, until: 0,
  heat: 0, real: false, fg: BONE, accent: RED, error: 0, still: false,
  health: 40, loss: new Float64Array(40), previous: null,
  more: false, vitalsA: 0, vitalsUntil: 0, lastHp: -1, countsUntil: 0, lastNamed: -1, lastCoins: -1,
};
const slots = ['empty', 'empty', 'empty', 'empty'];
let refresh = 0, opStatus, camp = '', lastCoin, lastFreed, lastSlack, disclose = 0;
const jobs = SKILLS;
function readLoom(t) {
  if (t < refresh) return;
  refresh = t + .2;
  let live;
  try { live = operator?.machine?.status(); } catch { /* loom not ready */ }
  for (let i = 0; i < slots.length; i++) {
    const s = operator?.slots?.[i]?.state, e = live?.[i]?.state;
    const state = s === 'running' || e === 'running' ? 'running' : e === 'cut' ? 'cut' : s || 'empty';
    if (slots[i] !== state) disclose = t + 2;
    slots[i] = state;
  }
  let people = '';
  for (const job of jobs) {
    let n = 0;
    for (const r of G.freed) if (r.role === job && !r.idle) n++;
    if (n) people += (people ? ' · ' : '') + n + ' ' + job + (n > 1 ? 's' : '');
  }
  camp = people || 'nobody out yet';
}
export function advance(now, still) {
  const d = dial, p = G.player, op = G.op;
  const dt = limit(now - d.now, 0, .08);
  d.now = now; d.dt = dt; d.still = still;
  d.real = G.realm === 'real';
  d.fg = d.real ? ICE : BONE; d.accent = d.real ? MUTED : RED;
  d.heat = G.heat.get(p.id) || 0;
  // ts approaches one asymptotically. Close quickly once time starts recovering.
  const rate = d.real ? 1 : p.perfectT > 0 || p.focusOn || G.slow ? .22 : G.ts;
  // How far the dial spreads follows the bullet-time look, not the short dip of a finishing blow.
  const open = d.real ? 0 : limit(G.bt ?? (1 - G.ts) / .78);
  const slow = open > .06;
  if (!still) d.phase = (d.phase + dt * rate / 5) % 1;
  const target = open < .01 ? 0 : open * Math.min(1, (open / .85) ** 2);
  d.spread = still ? target : d.spread + (target - d.spread) * (1 - Math.exp(-dt * (target > d.spread ? 15 : 39)));
  if (d.spread < .005) d.spread = 0;
  d.error = d.real ? -1 : limit((G.act - 1) * .22 + G.glitchLv * .35 + d.heat / 180);
  const level = limit(Math.ceil(40 * p.hp / p.maxHp), 0, 40);
  if (d.previous !== p || still || d.real) d.loss.fill(0);
  else if (level < d.health) {
    for (let i = level; i < d.health; i++) d.loss[i] = now + (d.health - i - 1) * .009;
  }
  d.health = level; d.previous = p;

  let danger = slow || G.stand || p.stun > 0 || p.dodge || p.charging ||
    (p.atk && p.atk.phase !== 'idle') || (G.registrar?.alive && !G.registrar.leaving && !G.wardenWait);
  if (!danger) {
    for (const e of G.ents) {
      if (e === p || !e.alive || e.leaving || e.away || e.dying) continue;
      if ((e.kind === 'usher' || e.kind === 'registrar' || e.act?.type === 'fight' && e.act.other === p)
        && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 320 ** 2) { danger = true; break; }
    }
  }
  if (danger) d.until = now + 1.35;
  // While a lesson's card is up it says what to press itself: no second prompt over it (src/ui/lesson.js).
  d.card = !!G.on.lessonCard?.();
  d.cue = d.card ? null : actionCue(p);
  d.combat = !d.real && d.until > now;
  const status = (op.auto ? 1 : 0) + (op.down > 0 ? 2 : 0) + (op.fetchT > 0 ? 4 : 0) + G.op.slots * 8;
  if (lastCoin !== p.coins || lastFreed !== G.woken || opStatus !== status || op.slack < lastSlack - .5) {
    if (lastCoin !== undefined) disclose = now + 2.6;
    lastCoin = p.coins; lastFreed = G.woken; opStatus = status;
  }
  lastSlack = op.slack;
  if (op.unlocked) readLoom(now);
  d.detail = !d.combat || now < disclose;
  // The quiet screen: is there a reason to show her state right now?
  d.more = hudMore();
  // (The holds run on the game's clock: a count shown as a menu opened is still there when it closes.)
  const gt = G.t;
  if (d.lastHp >= 0 && Math.abs(p.hp - d.lastHp) > .5) d.vitalsUntil = gt + QUIET.vitalsHold;
  d.lastHp = p.hp;
  const named = freedSplit(G.freed, G.goal).named;
  if ((d.lastNamed >= 0 && named !== d.lastNamed) || (d.lastCoins >= 0 && p.coins !== d.lastCoins)) d.countsUntil = gt + QUIET.countsHold;
  d.lastNamed = named; d.lastCoins = p.coins;
  d.counts = d.more || gt < d.countsUntil;
  const want = d.more || vitalsWanted(d, gt) ? 1 : 0;
  const fdt = limit(gt - (d.lastGt ?? gt), 0, .08); d.lastGt = gt;
  d.vitalsA = still ? want : d.vitalsA + (want - d.vitalsA) * Math.min(1, fdt / QUIET.fade * 3);
  if (d.vitalsA < .01) d.vitalsA = 0;
  return d;
}

// Her health and Focus are wanted on screen in a fight, while Focus is on, when health is low, or for a few seconds
// after it changed; in the Hall, while her body needs looking after. Otherwise the corner is empty.
export function vitalsWanted(d, now) {
  const p = G.player;
  if (d.real) return !G.bodyOff && G.stage >= 2 && p.body < 40;
  return d.combat || !!p.focusOn || p.perfectT > 0 || p.hp <= p.maxHp * QUIET.lowHp || now < d.vitalsUntil
    || (G.stage >= 2 && !G.bodyOff && p.body < 25) || d.heat >= 30;
}

function meter(c, x, y, width, height, count, fraction, color, hp = false) {
  const d = dial, n = limit(Math.ceil(fraction * count), 0, count);
  const pitch = width / (count - 1) * (1 + d.spread * .24);
  const error = d.error * (d.still ? 1 : 1 + .5 * Math.sin(d.now * 2));
  c.beginPath();
  for (let i = 0; i < count; i++) {
    const length = (i + 1) % 5 ? height * .61 : height;
    const offset = i === 12 || i === 31 ? error * 2.4 : 0;
    const xx = x + i * pitch;
    c.moveTo(xx, y + offset); c.lineTo(xx, y + offset - (i < n ? length : 2));
  }
  // A dark edge under every tooth, as the lettering has: thin strokes vanish against a bright wall without it.
  c.lineWidth = (hp ? 2.5 : 1.8) + 2.4; c.strokeStyle = 'rgba(10,12,12,0.55)'; c.stroke();
  c.lineWidth = hp ? 2.5 : 1.8; c.strokeStyle = color; c.stroke();
  if (!hp || n === count) return;
  // The discarded teeth peel off right to left, leaving a witness at the baseline.
  for (let i = n; i < count; i++) {
    const t = (d.now - d.loss[i]) / .34;
    if (!d.loss[i] || t >= 1) continue;
    const xx = x + i * pitch, k = Math.max(0, t);
    c.globalAlpha = 1 - k * k;
    line(c, xx, y + 36 * k * k, xx + 6 * k, y + 36 * k * k - height * (1 - .6 * k), RED, 2);
  }
  c.globalAlpha = 1;
}

// Two exposed sectors of the same escapement. Each stroke has its own fixed
// index. As the pitch increases, the outer indices pass out of the aperture.
export function sectors(c, w, h) {
  const d = dial, k = d.spread;
  if (!k) return;
  const r = h * .69, range = .32, pitch = .006 + k * .009;
  c.save();
  c.translate(w / 2, h * .535);
  for (let side = -1; side <= 1; side += 2) {
    c.save(); c.scale(side, 1); c.translate(w / 2 - r - 14, 0);
    const end = Math.floor(range / pitch);
    c.beginPath();
    for (let i = -end; i <= end; i++) {
      const a = i * pitch, dx = Math.cos(a), dy = Math.sin(a);
      const len = (i % 5 ? 8 : 22) * k * limit((range - Math.abs(a)) * 22);
      c.moveTo(r * dx, r * dy); c.lineTo((r - len) * dx, (r - len) * dy);
    }
    c.globalAlpha = k * .8; c.lineWidth = 3.5; c.strokeStyle = DARK; c.stroke();
    c.strokeStyle = BONE; c.lineWidth = 1.5; c.stroke();
    const a = (d.phase - .5) * .62 * side;
    c.rotate(a); c.globalAlpha = k;
    line(c, r + 10, 0, r - 48, 0, DARK, 5);
    line(c, r + 10, 0, r - 48, 0, RED, 3);
    c.restore();
  }
  c.restore();
}

// Iris's breath for sprinting: a thin line under her health, there only while it is short of full.
// It runs down as she sprints. Winded, it turns to the alarm colour and blinks until she can sprint again.
function breath(c, x, y, width) {
  const p = G.player, d = dial, s = p.stamina ?? 100;
  if (d.real || s >= 100) return;
  const blink = p.winded && !d.still ? .55 + .45 * Math.sin(d.now * 9) : 1;
  c.globalAlpha = limit((100 - s) / 6) * .35;
  rect(c, x, y, width, 3, d.fg);
  c.globalAlpha = limit((100 - s) / 6) * blink;
  rect(c, x, y, width * s / 100, 3, p.winded ? d.accent : d.fg);
  c.globalAlpha = 1;
}

function vitals(c, shade) {
  const p = G.player, d = dial, x = 30, fg = d.fg;
  // The real body shows in the Hall, or anywhere once it runs low (hunger on: src/camp.js sets where it settles).
  const early = G.stage < 2, body = !early && !G.bodyOff && (d.real ? d.detail : p.body < 40);
  const watched = (G.stage >= 4 && d.detail && d.more) || d.heat >= 30;
  // The three strikes are one of the side rules the story switches off (G.strikesOn is never set today).
  const hold = G.stage >= 3 && !!G.strikesOn;
  const ai = d.more ? area() : -1;
  if (!maxHall() && !d.vitalsA) return;                    // the quiet screen: nothing in this corner just now
  c.save(); c.globalAlpha *= maxHall() ? 1 : d.vitalsA;
  try { vitalsBody(c, shade, { p, d, x, fg, early, body, watched, hold, ai }); } finally { c.restore(); }
}
function vitalsBody(c, shade, { p, d, x, fg, early, body, watched, hold, ai }) {
  const bottom = (early ? 95 : 138) + (body ? 40 : 0) + (watched ? 40 : 0) + (hold ? 28 : 0) + (ai >= 0 ? 24 : 0);
  if (maxHall()) return shade ? slab(c, 0, 0, 400, 300) : maxPanel(c, x, 32, d);      // Max on his feet: his panel, not hers
  if (shade) return slab(c, 0, 0, 400, bottom + 110);
  tally(c, x + 2, 31, 5, 5, d.accent, 4, 16);
  label(c, 'IRIS HALE', x + 29, 32, fg);
  text(c, Math.ceil(Math.max(0, p.hp)), x - 2, 72, 47, fg, 200, 'left', 78, FACE);
  label(c, p.hp <= p.maxHp * .25 ? 'HEALTH   /   LOW' : 'HEALTH', x + 88, 57, fg);
  meter(c, x + 89, 87, 139, 20, 40, p.hp / p.maxHp, d.accent, true);
  breath(c, x + 88, 92, 141);
  let y = 110;
  if (!early && (G.rank >= 1 || d.more)) {                 // a locked Focus is nothing to look at on the quiet screen
    const focus = G.rank >= 1;
    label(c, focus ? p.focusOn ? 'FOCUS  /  HOLDING TIME OPEN' : 'FOCUS  /  {FOCUS}' : 'FOCUS  /  LOCKED', x, y, fg, 'left', 199);
    if (focus) text(c, Math.ceil(p.focus), x + 230, y, 15, fg, 500, 'right');
    meter(c, x + 1, y + 20, 227, 11, 40, focus ? p.focus / 100 : 0, d.real ? MUTED : BLUE);
    y += 40;
  }
  if (body) {
    const title = p.auto ? `BODY  /  ${Nm.control} is feeding you` : p.body < 25 ? 'BODY  /  STARVING' : d.real ? 'BODY  /  REAL' : 'BODY  /  Only real food counts';
    text(c, title, x, y, 12, fg, 600);
    meter(c, x + 1, y + 19, 227, 10, 40, p.body / 100, p.body < 25 ? d.accent : fg);
    y += 40;
  }
  if (watched) {
    text(c, d.heat >= 30 ? `${Up.wanted}  /  ${Nm.watchers} coming` : Up.wanted, x, y, 12, fg, 600);
    meter(c, x + 1, y + 19, 227, 10, 40, d.heat / 90, d.heat >= 30 ? d.accent : fg);
    y += 40;
  }
  if (ai >= 0) {
    areaMark(c, x + 1, y, ai, fg);
    text(c, areaText(ai), x + 20, y, 12, fg, 600, 'left', 210);
    y += 24;
  }
  if (hold) {
    label(c, 'TIMES CAUGHT', x, y + 2, fg);
    tally(c, x + 126, y + 1, G.strikes, 3, fg, 8, 16);
    text(c, G.strikes + ' / 3', x + 230, y + 2, 13, fg, 500, 'right', 56, MONO);
  }
}

const STEPS = ['CONVINCE', 'WAKE', 'DEFEND', 'WALK OUT'];
// Why a key did nothing just now (src/story.js switchControl sets G.nope): one line under the objective, for a moment.
export const NOPE_LIFE = 2.6;
export const nopeUp = () => !!G.nope && G.t - G.nope.t >= 0 && G.t - G.nope.t < NOPE_LIFE;
function nopeLine(c, X, y, max, fg) {
  if (!nopeUp()) return y;
  const age = G.t - G.nope.t;
  c.save(); c.globalAlpha *= dial.still ? 1 : limit(Math.min(age / .12, (NOPE_LIFE - age) / .5));
  shadow(c, X, y + 8, Math.min(max, measure(c, G.nope.text) + 40), 30);
  text(c, G.nope.text, X, y + 9, 14, fg, 600, 'center', max);
  rect(c, X - 30, y + 21, 60, 2, dial.accent);
  c.restore();
  return y + 28;
}
// The objective as rows: all of it with More HUD info, otherwise one line, or two when it must wrap, cut with an ellipsis.
// cap: the most rows it may take (a phone keeps it under Max's button: src/touch.js).
// alt (Batch H stream C): a shorter way of saying what to do now (a phone passes the rescue's current step, src/persuade.js
// flow().text). When the objective will not fit in cap rows, the count at its end is said short ("· 2/6") and, if it
// still will not fit, the current step is shown instead (with "or the door Max opened" left off where that is what it
// takes): the cut in the middle took the instruction itself ("Convince someone, wake them, defend them, and… (2 of 6)").
const shortCount = s => s.replace(/\s+\((\d+) of (\d+) freed(?: · (\d+) others?)?\)$/, (m, a, b, o) => ` · ${a}/${b}` + (o ? ` +${o}` : ''));
// The shorter way to say it, on a phone: only while the objective is the rescue's own line (src/story.js rescueLine),
// never in place of a lesson's, the Warden's, the climax's or anything else (review of stream C). '' : say the count short.
export const rescueAlt = fl => G.realm !== 'real' && G.stage === 4 && G.objective && G.objective === G.rescueLine && goalText() === G.objective ? (fl && fl.text) || '' : null;
export function objectiveRows(c, str, max, size, more = false, cap = more ? Infinity : 2, alt = null) {
  const rows = wrap(c, str, max, size, 500, undefined, true);
  if (rows.length <= cap) return rows;
  if (alt != null) {
    for (const s of [shortCount(str), alt && alt !== str ? shortCount(alt) : null, alt ? shortCount(alt).replace(/, or [^·]+?(?=( · |$))/, '') : null]) {
      if (!s) continue;
      const r = wrap(c, s, max, size, 500, undefined, true);
      if (r.length <= cap) return r;
    }
    str = alt ? shortCount(alt).replace(/, or [^·]+?(?=( · |$))/, '') : shortCount(str);
  }
  // What is cut is the middle, never the end: a countdown ("· 23s") or the count ("(1 of 6 freed)") stays.
  // (A count in brackets first, else the last " · " part.)
  const m = str.match(/\s+\([^()]*\)$/) || str.match(/\s+·\s+[^·]+$/);
  const tail = m && measure(c, m[0]) < max * .6 ? m[0] : '', head = tail ? str.slice(0, -tail.length) : str;
  const kept = wrap(c, head, max, size, 500, undefined, false).slice(0, cap);
  let last = kept[kept.length - 1];
  while (last.length > 1 && measure(c, last + '…' + tail) > max) last = last.replace(/\s*\S+$/, '');
  kept[kept.length - 1] = last.replace(/[\s.,;:·]+$/, '') + '…' + tail;
  return kept;
}
// In the Hall, what the camp needs of Iris right now (src/camp.js: a meeting, someone at a cot) stands in front of the
// story's objective, which comes back as soon as it is dealt with.
// The street's own objective (convince, wake, defend, walk out; the Warden) is not something to do in the Hall: there it
// gives way to what the Hall is for just then (meeting Max, the way back in). Other steps' objectives are the Hall's own.
export function goalText() {
  const practice = practiceGoal();                  // a replay or a Trial on: its own goal (src/mastery.js)
  if (practice != null) return practice;
  if (G.realm !== 'real') return G.objective || '';
  if (G.campGoal) return G.campGoal;
  if (G.stage === 4 || G.stage === 5) {
    if (G.control === 'tick') return '';
    return argusDue() ? `${Nm.max} is at his ${Nm.console}: go and meet him` : 'Your cot takes you back in';
  }
  return G.objective || '';
}
// The Warden's bar says where the fight is, not only a number: before the turning point it will not fall (at nothing
// it grabs instead, and the grab is where {focus} opens the gap); once it kneels, the finish is a hand to hold.
export function wardenNote(K) {
  if (!K) return '';
  if (K.kneel) return 'IT KNEELS  ·  {USE}  HOLD HIS HAND';
  const pinned = G.rank < 6 && !G.story?.filed && G.stage === 5;
  if (pinned && K.hp / K.maxHp <= .25) return 'IT WILL NOT FALL  ·  LET IT GRAB YOU, THEN {FOCUS}';
  return '';
}
function mission(c, w, fl, boss) {
  const d = dial, p = G.player, X = w / 2, max = Math.min(720, w - 588);
  const defend = fl.step === 3, warn = defend && G.stand?.phase === 'warn';
  const objective = cardSays() && cardSays() === goalText() ? '' : goalText();      // (the lesson or Trial card already says it)
  const rows = objectiveRows(c, objective, max, 16, d.more, d.card && !d.more ? 1 : undefined);      // one line over a lesson card
  // The four steps of a rescue are More HUD info; the quiet screen keeps the defence's count, which is the objective.
  const step = d.more || defend ? fl.step : 0;
  let y = 49;
  const active = d.cue;
  const note = wardenNote(boss);
  const height = y + rows.length * 20 * lineK(16) + (step ? 30 : 0) + (p.auto ? 52 : 0) + (boss ? 46 + (note ? 20 : 0) : 0) + (active ? ACTION_HEIGHT : 0);
  if (!objective && !step && !p.auto && !boss && !active) return nopeUp() ? nopeLine(c, X, 40, max, d.fg) : 0;     // nothing drawn: 0, as before
  shadow(c, X, height * .24, max, height * 1.36);
  const pitch = 4 + d.spread * Math.min(5.5, (max - 174) / 40);
  c.beginPath();
  for (let i = -20; i <= 20; i++) {
    const offset = i === 9 ? d.error * 3 : 0, xx = X + i * pitch + offset;
    c.moveTo(xx, 29); c.lineTo(xx, i % 5 ? 25 : 19);
  }
  c.strokeStyle = d.fg; c.lineWidth = 1.2; c.stroke();
  if (!d.real) rect(c, X + (d.phase - .5) * pitch * 40 - 1.5, 13, 3, 21, RED);
  for (const row of rows) { text(c, row, X, y, 16, d.fg, 500, 'center', max); y += 20 * lineK(16); }
  if (step) {
    if (defend) {
      const line = warn ? G.stand.n + ' coming   /   ' + Math.ceil(G.stand.t) + 's' : fl.left + ' left';
      label(c, `03   DEFEND    /    ${Up.watchers}    ` + line, X, y + 7, d.fg, 'center', max, 12);
    } else {
      const span = Math.min(424, max);
      for (let i = 0; i < 4; i++) {
        const x = X + (i - 1.5) * span / 4, current = i + 1 === step;
        text(c, (i + 1 < step ? '✓' : pad(i + 1)) + '  ' + STEPS[i], x, y + 6, 11, d.fg, current ? 700 : 400, 'center', span / 4 - 5);
        if (current) rect(c, x - 37, y + 17 + d.error, 74, 2, d.accent);
      }
    }
    y += 30;
  }
  if (p.auto) {
    label(c, `${Up.control} IS PLAYING FOR YOU`, X, y + 8, d.fg, 'center', max, 13);
    text(c, clock(p.autoT) + ' since you last pressed a key · move to take yourself back', X, y + 29, 14, d.fg, 500, 'center', max);
    y += 52;
  }
  if (boss) {
    label(c, 'THE WARDEN', X, y + 6, d.fg, 'center', max, 13);
    const width = 310 * (1 + d.spread * .24);
    meter(c, X - width / 2, y + 32, 310, 15, 60, Math.max(0, boss.hp) / boss.maxHp, d.accent);
    y += 46;
    if (note) { label(c, note, X, y + 8, d.fg, 'center', max, 11); y += 20; }
  }
  if (active) { drawAction(c,w,y,active); y += ACTION_HEIGHT; }
  return nopeUp() ? nopeLine(c, X, y + 4, max, d.fg) : y;
}

// The quiet right-hand column: a raid's clock, Max's offer while it stands, what his help is doing right now, and the
// freed count and coins for a few seconds after they change. Nothing standing.
function quietRight(c, w, shade) {
  const d = dial, x = w - 30, fg = d.fg, raid = G.raid && (d.real || !G.raid.camp) ? G.raid : null;
  const offer = !d.real && G.tick?.offer;
  const fx = (G.hold > 0 ? `${Nm.watchers} held ` + Math.ceil(G.hold) + 's   ' : '') + (G.scramble > 0 ? 'blinded ' + Math.ceil(G.scramble) + 's   ' : '') +
    (G.tempExit > 0 ? 'front door open ' + Math.ceil(G.tempExit) + 's' : '');
  const counts = d.counts && G.stage >= 2;
  // The hack list comes up for a moment when she asks for one (src/tick.js askMax): which key was which, and what it
  // cost, then it folds away again. Standing, it is with More HUD info (Batch B's quiet screen).
  // (Batch H: and whenever Max is on the line, so what he talks about is in front of her.)
  const onLine = G.tickLine && G.t < G.tickLine.until && !G.player.away;
  const list = !d.real && G.op.unlocked && G.stage >= 4 && ((G.tick?.askedT != null && G.t - G.tick.askedT < QUIET.listHold) || onLine);
  if (!raid && !offer && !fx && !counts && !list) return 0;
  const height = (raid ? 56 : 0) + (counts ? 44 : 0) + (fx ? 22 : 0) + (offer ? 34 : 0) + (list ? 60 : 0);
  if (shade) return slab(c, w - 300, 0, 300, height + 90, true);
  let y = 33;
  if (raid) {
    label(c, 'DRONE RAID ON THE CAMP', x, y, fg, 'right');
    text(c, Math.ceil(raid.t) + 's' + (raid.t <= 22 ? '  /  Douse the lamp' : ''), x, y + 24, 18, fg, 600, 'right');
    y += 56;
  }
  if (counts) {
    const f = freedSplit(G.freed, G.goal);
    label(c, 'FREED' + (f.others ? `  /  ${f.others} OTHER${f.others > 1 ? 'S' : ''}` : ''), x, y, fg, 'right');
    text(c, `${f.named} of ${f.goal}   ·   ${G.player.coins} coins`, x, y + 20, 14, fg, 500, 'right');
    y += 44;
  }
  if (fx) { text(c, fx.trim(), x, y, 13, fg, 600, 'right', 260); y += 22; }
  if (list) y = hackList(c, x, y + 4, fg, d.accent);
  if (offer) y = offerRow(c, x, y + 4, offer, fg);
  return y;
}

function right(c, w, shade) {
  if (!dial.more) return quietRight(c, w, shade);
  const d = dial, op = G.op, x = w - 30, fg = d.fg;
  const early = G.stage < 2, raid = G.raid;
  const calls = active().filter(m => !m.kept).slice(-4);
  const effects = calls.length || G.hold > 0 || G.scramble > 0 || G.tempExit > 0;
  // Argus's offer is on a clock: it shows even in a fight, when the rest of this column folds away.
  const offer = !d.real && G.tick?.offer, loose = offer && !d.detail;
  if (!d.detail && !raid && !effects && !offer) return 0;
  const height = (d.detail ? early ? 64 : op.unlocked ? 294 : 88 : 0) + (raid ? 56 : 0) + (effects ? 48 : 0) + calls.length * 17 + (loose ? 40 : 0);
  if (shade) return slab(c, w - (early ? 260 : 390), 0, early ? 260 : 390, height + 110, true);
  let y = 33;
  if (raid) {
    label(c, 'DRONE RAID ON THE CAMP', x, y, fg, 'right');
    text(c, Math.ceil(raid.t) + 's' + (raid.t <= 22 ? '  /  Douse the lamp' : ''), x, y + 24, 18, fg, 600, 'right');
    y += 56;
  }
  if (d.detail) {
    if (!early) {
      // The six named (src/script/rescues.js freedSplit): the same count the objective and the title give.
      const f = freedSplit(G.freed, G.goal);
      text(c, pad(f.named), x, y + 9, 40, fg, 200, 'right', 58, FACE);
      label(c, 'FREED  /  ' + pad(G.goal) + (f.others ? `  · +${f.others}` : ''), x - 62, y - 4, fg, 'right');
      tally(c, x - 64 - (G.goal - 1) * 7, y + 14, f.named, G.goal, fg, 7, 15);
      y += 44;
    }
    text(c, (early ? '' : `${Nm.power} ` + Math.round(compute() * 100) + '%     /     ') + G.player.coins + ' coins', x, y, 14, fg, 500, 'right');
    y += 26;
    if (op.unlocked) {
      line(c, x - 225, y - 10, x, y - 10 + d.error, '#ffffff80');
      const st = G.control === 'tick' ? (op.carrying ? 'carrying a tin for Iris' : '{wren} to return to Iris')
        : op.down > 0 ? 'down · ' + Math.ceil(op.down) + 's' : !op.auto ? `${Nm.scripts} paused · {resume} to resume`
        : op.fetchT > 0 ? 'fetching you a tin' : G.hold > 0 ? `holding the ${Nm.watchers}`
        : slots.slice(0, op.slots || 2).includes('cut') ? `a ${Nm.script} has stopped · fix it at his ${Nm.console}` : d.real ? 'at his console' : whyNot()?.short ? 'on the line · not now: ' + whyNot().short : 'on the line · {tick} to play him';
      label(c, `${Up.max}   /   YOUR OPERATOR`, x - 226, y + 6, fg);
      text(c, st, x - 226, y + 25, 13, fg, 500, 'left', 236);
      y += 50;
      if (Number.isFinite(op.slack)) {
        label(c, Up.hackTime, x - 226, y, fg, 'left', 80);
        meter(c, x - 140, y + 5, 58, 12, 13, op.slack / (op.slackMax || 100), fg);
        text(c, Math.floor(op.slack) + ' / ' + (op.slackMax || 100), x, y, 13, fg, 500, 'right', 72);
        y += 26;
      }
      // What he will do if asked, and what it costs him. Greyed while he cannot pay or cannot answer.
      if (G.stage >= 4 && !d.real) {
        y = hackList(c, x, y, fg, d.accent);
        y = offer ? offerRow(c, x, y, offer, fg) : (text(c, '{offer}   take his offer, when he makes one', x, y, 12, fg, 400, 'right', 236), y + 22);
      }
      const rows = wrap(c, 'CAMP   /   ' + camp, 236, 13);
      for (const row of rows) { text(c, row, x, y, 13, fg, 500, 'right'); y += 17; }
    }
  }
  if (effects) {
    for (const m of calls) { text(c, `${m.ref ? m.ref.name : SHOWN[m.who] || m.who}  ${m.what} x${m.mul}   ${Math.ceil(m.t)}s`, x, y, 13, fg, 600, 'right'); y += 17; }
    for (const row of wrap(c, (G.hold > 0 ? `${Nm.watchers} held ` + Math.ceil(G.hold) + 's   ' : '') +
      (G.scramble > 0 ? 'stand-ins blind ' + Math.ceil(G.scramble) + 's   ' : '') +
      (G.tempExit > 0 ? 'front-door exit ' + Math.ceil(G.tempExit) + 's' : ''), 245, 13)) {
      text(c, row, x, y, 13, fg, 600, 'right'); y += 17;
    }
  }
  if (loose) y = offerRow(c, x, y + 4, offer, fg);
  return y;
}

// The hack list, as Iris sees it: the same six, numbered as on Max's feed (src/hacks.js hackRows) and named by their
// noun (FREEZE CAMERA is CAMERA), two to a row. The price when he can do it now; its seconds, underlined, while it cools; dim while he cannot pay; a locked one
// faint and unpriced, as the feed shows it. The keys are hers ({ask1}...), which are his ({hack1}...).
const LIST_ROWS = 3;
function hackList(c, x, y, fg, accent) {
  const rows = hackRows(), cw = 118;
  rows.forEach((r, i) => {
    const tx = x - 236 + (i % 2) * cw, ty = y + Math.floor(i / 2) * 18, cooling = r.state === 'cooling' || r.state === 'uploading';
    const tail = r.state === 'locked' ? '' : r.state === 'cooling' ? Math.ceil(r.cool) + 's' : String(r.cost);
    const str = '{ask' + r.n + '} ' + r.short + (tail ? ' ' + tail : '');
    c.globalAlpha = r.state === 'locked' ? .3 : r.state === 'ready' || cooling ? 1 : .45;
    text(c, str, tx, ty, 12, fg, 600, 'left', cw - 6);
    if (cooling) rect(c, tx, ty + 9, Math.min(cw - 6, measure(c, str)) * (r.state === 'cooling' ? 1 - r.cool / r.coolOf : 1), 2, accent);
  });
  c.globalAlpha = 1;
  return y + LIST_ROWS * 18 + 2;
}

// Argus's offer: the key, what it does, what it costs, and how long he will wait.
function offerRow(c, x, y, offer, fg) {
  const left = limit((offer.until - G.t) / 9), short = offer.cost > G.op.slack;
  rect(c, x - 236, y - 11, 22, 22, short ? MUTED : BLUE);
  text(c, '{offer}', x - 225, y + 1, 14, DARK, 700, 'center');
  text(c, offer.label + ' · ' + offer.cost, x, y + 1, 13, short ? MUTED : fg, 700, 'right', 204);
  rect(c, x - 236, y + 14, 236 * left, 2, BLUE);
  return y + 30;
}

const signals = { bad: '!', warn: '!', good: '+', info: '·', think: '“' };
function feed(c, w, top, floor) {
  const d = dial, x = w - 44, life = d.more ? 14 : QUIET.feedLife;
  let y = top + 22, shown = 0;
  for (const f of G.feed) {
    const age = G.t - f.t;
    if (age > life || (d.combat && age > 4 && f.tone !== 'bad' && f.tone !== 'warn')) continue;
    if (f.tone === 'think' && G.thought?.text === f.text && G.t < G.thought.until) continue;
    if (nopeUp() && G.nope.feed === f.text) continue;          // said under the objective already
    if (spoken(f)) continue;                                   // Max saying it in the subtitles right now
    if (!d.more && (shown >= QUIET.feedRows || (d.combat && f.tone !== 'bad' && f.tone !== 'warn'))) continue;
    shown++;
    const rows = wrap(c, marks(f.text) + (f.n > 1 ? '  ×' + f.n : ''), 218, 13, 500, undefined, true);
    if (y + 17 * rows.length > floor) break;
    c.globalAlpha = d.still ? 1 : limit((life - age) / 3);
    shadow(c, w - 115, y + 8.5 * (rows.length - 1), 262, 36 + 16 * rows.length);
    text(c, signals[f.tone] || '·', x + 15, y, 18, d.fg, 700, 'center');
    for (const row of rows) { text(c, row, x, y, 13, d.fg, 500, 'right'); y += 17; }
    y += 12;
  }
  c.globalAlpha = 1;
}

// A phone. Her state sits in the corner over the stick, the map in the other (src/ui/field.js), and nothing runs
// along the bottom, which belongs to the thumbs. What a button already shows (the pistol's count, Stop's wait,
// Argus's offer) is not said twice. Nothing here is lettered smaller than 13.
function pocket(c, w) {
  const d = dial, p = G.player, fg = d.fg, col = 150, wide = col + 36, x = d.lefty ? w - 14 - wide : 16;
  slab(c, d.lefty ? w - 270 : 0, 0, 270, 210, d.lefty);
  if (maxHall()) { maxPanel(c, x, 24, d, true); return; }
  let y = 24;
  if (d.vitalsA) {                                     // the quiet screen: her state only when it matters (vitalsWanted)
    c.save(); c.globalAlpha *= d.vitalsA;
    label(c, 'IRIS', x, y, fg, 'left', 80, 13);
    text(c, Math.max(0, Math.ceil(p.hp)), x + col, y, 20, fg, 600, 'right');
    meter(c, x + 1, y + 24, col - 2, 14, 30, p.hp / p.maxHp, d.accent, true);
    breath(c, x, y + 28, col);
    y += 47;
    if (G.rank >= 1 && !d.real) {
      label(c, p.focusOn ? 'FOCUS  /  ON' : 'FOCUS', x, y, BLUE, 'left', 104, 13);
      text(c, Math.floor(p.focus), x + col, y, 15, BLUE, 600, 'right');
      meter(c, x + 1, y + 19, col - 2, 10, 30, p.focus / 100, BLUE);
      y += 39;
    }
    c.restore();
  }
  const row = (str, weight = 600) => { text(c, str, x, y, 14, fg, weight, 'left', wide); y += 21; };
  if (G.stage >= 2 && !G.bodyOff) {
    if (d.real || p.body < 40) { row('Body   ' + Math.ceil(p.body) + '%'); if (p.body < 25) rect(c, x, y - 11, 94, 3, d.accent); }
    if (G.stage >= 3 && G.strikesOn) { label(c, 'TIMES CAUGHT', x, y, fg, 'left', 108, 13); tally(c, x + 124, y, G.strikes, 3, fg, 8, 13); y += 22; }
  }
  if (d.real && G.camp && G.stage >= 2) y += campStamp(c, x, y + 4, 'left', fg, MUTED, true) + 2;
  if (d.heat >= 30) { label(c, `${Up.watchers} COMING`, x, y, fg, 'left', wide, 13); y += 22; }
  const ai = d.more ? area() : -1;
  if (ai >= 0) { areaMark(c, x + 1, y, ai, fg); text(c, areaText(ai), x + 18, y, 13, fg, 600, 'left', wide - 18); y += 22; }
  if (G.raid && (d.real || !G.raid.camp)) row('Raid   ' + Math.ceil(G.raid.t) + 's' + (G.raid.t <= 22 ? '  ·  douse the lamp' : ''));     // a camp raid waits in the Hall, unseen from the street
  if (G.hold > 0) row(`${Nm.watchers} held   ` + Math.ceil(G.hold) + 's');
  if (G.scramble > 0) row('Blinded   ' + Math.ceil(G.scramble) + 's');
  if (G.tempExit > 0) row('Door open   ' + Math.ceil(G.tempExit) + 's');
  // The latest thing the game said, for a few seconds. It takes the place of the quiet counts, never more room:
  // it ends above where the stick rests, and keeps to this column (the middle of the screen is the objective's).
  const f = latest();
  if (f) {
    const room = Math.max(1, Math.floor(((d.stickTop || 1e9) - 6 - y) / 19)), lines = wrap(c, marks(f.text), wide - 10, 14, 500, undefined, true);
    if (lines.length > room) { lines.length = room; lines[room - 1] = lines[room - 1].replace(/[\s.,;:]*\S*$/, '') + '…'; }
    y += 2;
    for (const str of lines) { text(c, str, x, y, 14, fg, 500, 'left', wide - 10); y += 19 * lineK(14); }
  } else if (d.more ? !d.combat || d.detail : d.counts) {
    const f = freedSplit(G.freed, G.goal);
    if (G.stage >= 2) row(f.named + ' of ' + f.goal + ' freed' + (f.others ? ' · +' + f.others : ''), 500);
    if (p.coins || G.stage >= 2) row(p.coins + ' coins', 500);
    if (G.op.unlocked && d.more) row(`${Nm.max}   ` + (G.op.down > 0 ? 'down ' + Math.ceil(G.op.down) + 's' : !G.op.auto ? 'paused' : Math.floor(G.op.slack) + ` ${Nm.hackTime}`), 500);
  }
}

// The objective's measure and its middle on the compact screen. On a phone MAX's button is up in the top band beside
// the mini-map (src/touch.js maxSpot): the objective keeps 8 units clear of it, giving up to 24 of the room on the
// other side instead of width (Batch H stream C).
export function objectiveSpan(w, d) {
  const span = d.touch ? Math.min(w-408,520) : Math.min(w-348,540);
  let a = w/2 - span/2, b = w/2 + span/2;
  const m = d.touch && d.maxBox;
  if (m && !d.lefty && b > m[0] - 8) { const cut = b - (m[0] - 8); b -= cut; a -= Math.min(24, cut); }
  else if (m && d.lefty && a < m[1] + 8) { const cut = m[1] + 8 - a; a += cut; b += Math.min(24, cut); }
  return [b - a, (a + b) / 2];
}
// In a fight leave the middle of the picture to the two bodies.
// Small windows use the same short scales even on a quiet street.
function condensed(c, w, h, flow, floor, boss) {
  const d = dial, p = G.player, fg = d.fg, x = 20, edgeX = w-x;
  const [span, mid] = objectiveSpan(w, d);
  const active = d.cue;
  let y = 66;
  if (d.touch) pocket(c,w);
  else if (d.compact) {
    if (d.vitalsA || maxHall()) slab(c,0,0,260,190);
    if (maxHall()) maxPanel(c,x,24,d,true); else if (d.vitalsA) {
    c.save(); c.globalAlpha *= d.vitalsA;
    label(c,'IRIS',x,24,fg);
    text(c,Math.max(0,Math.ceil(p.hp)),x+124,24,20,fg,600,'right');
    meter(c,x+1,47,112,14,24,p.hp/p.maxHp,d.accent,true);
    breath(c,x,51,114);
    if (G.rank >= 1 && !d.real) {
      label(c,p.focusOn ? 'FOCUS  /  ON' : '{FOCUS}   FOCUS',x,y,BLUE);
      text(c,Math.floor(p.focus),x+124,y,14,BLUE,600,'right');
      meter(c,x+1,y+18,112,10,24,p.focus/100,BLUE);
      y += 38;
    }
    if (G.stage >= 2 && !G.bodyOff) {
      if (d.real || p.body < 40) {
        text(c,'Body   '+Math.ceil(p.body)+'%',x,y,13,fg,600);
        if (p.body < 25) rect(c,x,y+10,94,3,d.accent);
        y += 22;
      }
      if (G.stage >= 3 && G.strikesOn) {
        label(c,'TIMES CAUGHT',x,y,fg,'left',98); tally(c,x+111,y,G.strikes,3,fg,8,13);
        y += 23;
      }
    }
    if (d.heat >= 30) { label(c,`${Up.watchers} COMING`,x,y,fg); y += 22; }
    const ai = d.more ? area() : -1;
    if (ai >= 0) { areaMark(c,x+1,y,ai,fg); text(c,areaText(ai),x+18,y,12,fg,600,'left',214); }
    c.restore();
    }
    let row = 24;
    function status(str) { text(c,str,edgeX,row,13,fg,600,'right',149); row += 20; }
    if (d.more || d.combat || d.counts || G.tick?.offer || G.raid) slab(c,w-270,0,270,190,true);
    if (d.real && G.camp && G.stage >= 2) row += campStamp(c,edgeX,row,'right',fg,MUTED) + 6;
    if (G.raid && (d.real || !G.raid.camp)) status('Raid   '+Math.ceil(G.raid.t)+'s');
    if (G.hold > 0) status(`${Nm.watchers} held   `+Math.ceil(G.hold)+'s');
    if (G.scramble > 0) status('Blinded   '+Math.ceil(G.scramble)+'s');
    if (G.tempExit > 0) status('Door open   '+Math.ceil(G.tempExit)+'s');
    if (p.hadGun && !d.real) status('{SHOOT}   Pistol   '+p.ammo);
    if (G.rank >= 4 && !d.real) status(p.stopCd > 0 ? 'Stop   '+Math.ceil(p.stopCd)+'s' : '{STOP}   Stop');
    if (d.more ? !d.combat || d.detail : d.counts) {
      const f = freedSplit(G.freed, G.goal);
      if (G.stage >= 2) status(f.named+' of '+f.goal+' freed'+(f.others ? ' · +'+f.others : ''));
      status(p.coins+' coins');
      if (G.op.unlocked && d.more) status(`${Nm.max}   `+(!G.op.auto ? 'paused' : Math.floor(G.op.slack)+` ${Nm.hackTime}`));
    }
    if (G.tick?.offer && !d.real) status('{offer}   '+G.tick.offer.label+' · '+G.tick.offer.cost);
    // Keep urgent notices, even while the player is using time powers.
    if (w >= 920) feed(c,w,row,floor);
    else {
      // (On a phone the feed waits its turn behind a voice, as takeTurns says: only news that cannot wait comes through.)
      const f = d.touch ? latest() : G.feed.find(f => f.tone !== 'think' && G.t-f.t < 5 && !spoken(f));
      if (f) for (const line of wrap(c,marks(f.text),144,13,500,undefined,true)) if (row < floor-16) status(line);
    }
  } else {
    // Leave the desktop vitals fixed as combat opens and closes.
    vitals(c,true); right(c,w,true); vitals(c,false);
    feed(c,w,right(c,w),floor);
  }
  y = 19;
  if (active) { drawAction(c,w,y,active); y += ACTION_HEIGHT+10; }
  if (p.auto && !d.real) {
    label(c,`${Up.control} IS PLAYING   /   `+clock(p.autoT),mid,y+6,fg,'center',span);
    text(c,'Move to take control',mid,y+28,15,fg,500,'center',span);
    y += 46;
  } else if (flow.step === 3) {
    const warning = G.stand?.phase === 'warn';
    label(c,warning ? 'DEFEND   /   '+G.stand.n+' IN '+Math.ceil(G.stand.t)+'s' : 'DEFEND   /   '+flow.left+' LEFT',mid,y+6,fg,'center',span);
    y += 25;
  } else if (goalText() && !(cardSays() && cardSays() === goalText())) {      // (the lesson card already says it: src/ui/lesson.js)
    c.save(); c.globalAlpha *= 1 - cardCover();          // under a notice card (src/ui/civic.js) it steps back
    shadow(c,mid,y+7,span,82);
    // On a phone it stays clear of Max's button, high in the right-hand arc: one line under the action cue, two without.
    for (const line of objectiveRows(c,goalText(),span,15,d.more,d.card && !d.more ? 1 : d.touch ? (active ? 1 : 2) : d.more ? Infinity : 2,d.touch ? rescueAlt(flow) : null)) {      // one line over a lesson card
      text(c,line,mid,y+9,15,fg,500,'center',span); y += 19 * lineK(15);
    }
    if (flow.step && d.more) { label(c,STEPS[flow.step-1],mid,y+10,fg,'center',span); y += 22; }
    c.restore();
  }
  if (boss) {
    label(c,'THE WARDEN',mid,y+9,fg,'center',span);
    meter(c,mid-104*(1+d.spread*.24),y+33,208,14,40,Math.max(0,boss.hp)/boss.maxHp,d.accent); y += 38;
    const note = wardenNote(boss);
    if (note) { label(c, note, mid, y + 8, fg, 'center', span, 11); y += 20; }
  }
  return nopeUp() ? nopeLine(c, mid, y + 4, span, fg) : y;
}

export function instruments(c, w, h, flow, floor) {
  const boss = !dial.real && G.registrar?.alive && !G.registrar.leaving && !(G.registrar.spawnT > 0) && !G.wardenWait ? G.registrar : null;     // (not in practice: it waits)
  if (dial.combat || dial.compact) return condensed(c,w,h,flow,floor,boss);
  // Lay all the scrims down before lettering so the neighbouring scales
  // cannot darken each other when the viewport narrows.
  vitals(c, true);
  right(c, w, true);
  // The Warden's bar is a city thing: not in the Hall.
  // A notice card laid over the top of the screen (src/ui/civic.js): the objective steps back under it.
  const cover = cardCover();
  c.save(); c.globalAlpha *= 1 - cover;
  const y = mission(c, w, flow, boss);
  c.restore();
  vitals(c, false);
  feed(c, w, right(c, w), floor);
  return y;
}

// The lesson card (src/lessons.js runs the lessons): a slim chalk strip under the objective, in the quiet HUD's own
// manner (REPORT-B-UI.md). Bone on a soft shade, no box, no colour but the text's: green stays the story's goal, gold
// the "go here" on the street (src/ui/field.js lessonMark), red danger.
//
//   RUTH  ·  LESSON 4  ·  READ THE SHOULDER                 ||   (Ruth's chalk tally: done of needed)
//            When its shoulder draws back, dodge: Space
//            "Not when it moves. When the shoulder goes back."    (her last line, for a few seconds)
//            Hold Backspace to skip                              (small)
//
// Every line goes through keyed() when drawn (src/ui/paint.js text), so the key, the pad's button or the on-glass
// button is right for the device in hand at that moment. After a lesson ends the card says LEARNED (with the chalk
// grade, one to three strokes) or SKIPPED for a moment, then goes.
import { G } from '../state.js';
import { device } from '../input.js';
import { cardUp, cardState, lastWord, bannerUp, cardWaits } from '../lessons.js';
import { SKIP } from '../script/lessons.js';
import { trialCard, trialWord, replayRun } from '../mastery.js';
import { RUN } from '../script/mastery.js';
import { BONE, SERIF, limit, text, label, tally, shadow, measure, font } from './paint.js';

const byDevice = v => (device.kind === 'pad' ? v[1] : device.kind === 'touch' ? v[2] : v[0]);
const DIM = '#e1d6bfcc';

// Draws the card under `top` (where the objective ended). Returns where it ended, for what is drawn below it.
// What the card's goal line said last frame: the objective does not repeat it word for word under itself (src/ui/
// instruments.js: Batch H QA, "Follow Ruth round behind the clock tower" twice, one over the other).
let said = null;
export const cardSays = () => said;
export function lessonCard(c, w, h, top, d) {
  said = null;
  const word = !cardUp() ? lastWord() : null;
  // One at a time: a story banner (EVERYONE STOPS, CONTROL HEARD) says what is happening; the card waits under it
  // (QA d2e2). Max's chair rides on his feed, which has no banner.
  const s = cardUp() && !(bannerUp() && !G.watch) ? cardState() : null;
  const wait = !s && !word && !bannerUp() ? cardWaits() : null;
  if (wait) return waiting(c, w, top, d, wait);
  if (!s && !word) return trialStrip(c, w, h, top, d);
  const X = w / 2, max = Math.min(d.touch ? 400 : 480, w - 120);
  let y = Math.max(top, d.touch ? 30 : 40) + 14;
  c.save();
  if (word) {
    // A moment's word as it ends: LEARNED and the grade in chalk, or SKIPPED, or (I've played) ALREADY KNOWN.
    c.globalAlpha *= d.still ? 1 : limit(Math.min(word.age / .2, (3.2 - word.age) / .6));
    const head = (word.how === 'skip' ? 'SKIPPED' : word.how === 'known' ? 'ALREADY KNOWN' : 'LEARNED') + '  ·  ' + word.title.toUpperCase();
    shadow(c, X, y + 4, Math.min(max, 360), 34);
    font(c, 11, 700); const tw = measure(c, head) + 1.6 * head.length;
    label(c, head, X - (word.grade ? 14 : 0), y + 4, BONE, 'center', max, 11);
    if (word.grade) tally(c, X + tw / 2 - 4, y + 4, word.grade, 3, BONE, 6, 12);
    c.restore();
    return y + 22;
  }
  // The small print only when it is wanted: the first few seconds (to say a skip is there), help, or an offer.
  // A real fight on her (a lesson about the street): the head and the tally only, nothing to read mid-fight.
  const fine = !s.quiet && (s.age < 8 || s.rung >= 1);
  const replay = replayRun();                       // (from the LESSONS page: src/mastery.js)
  // The goal: the next thing on a checklist, or the step's line.
  const goal = s.items ? (s.items.find(i => !i.done) || s.items[s.items.length - 1]).text : s.goal;
  // Folded in a replay: the objective row would stand in for it with the practice's goal (src/mastery.js practiceGoal),
  // so the folded card says the current step itself, one small line, as the open card does, and the row keeps quiet.
  const folded = s.quiet && replay && goal ? goal : '';
  const lines = s.quiet ? (folded ? 1 : 0) : 1 + (s.line ? 1 : 0) + (fine ? 1 : 0);
  shadow(c, X, y + lines * 10, max, 34 + lines * 22);
  // The head: who teaches, which lesson (a micro-lesson has no number; a replay says so), and the chalk tally of this step.
  const head = `${s.teacher}  ·  ${replay ? RUN.replay + '  ·  ' : s.n ? `LESSON ${s.n}  ·  ` : ''}${s.title.toUpperCase()}`;
  font(c, 11, 700); const hw = Math.min(max - 60, measure(c, head) + 1.6 * head.length);
  if (s.quiet) c.globalAlpha *= 0.7;
  label(c, head, X - 20, y, BONE, 'center', max - 60, 11);
  const step = 6, n = Math.max(1, s.need);
  tally(c, X - 20 + hw / 2 + 14, y, Math.min(s.have, n), n, BONE, step, 12);
  if (folded) { said = folded; y += 19; text(c, folded, X, y, 13, BONE, 500, 'center', max); c.restore(); return y + 10; }
  if (s.quiet) { c.restore(); return y + 12; }
  y += 21;
  said = goal;
  text(c, goal, X, y, d.touch ? 14 : 15, BONE, 600, 'center', max);
  y += 20;
  if (s.line) { text(c, `\u201C${s.line}\u201D`, X, y, 13, DIM, 'italic 400', 'center', max, SERIF); y += 19; }
  // The small print: the skip (always there, quieter until help is wanted).
  if (!fine) { c.restore(); return y - 7; }
  const small = byDevice(replay ? RUN.leave : SKIP);
  c.globalAlpha *= s.rung >= 1 ? 0.9 : 0.55;
  text(c, small, X, y, 11, BONE, 500, 'center', max);
  c.restore();
  return y + 12;
}

// Paused for a real fight: the head, dimmed, and one line saying the lesson waits.
function waiting(c, w, top, d, s) {
  const X = w / 2, max = Math.min(d.touch ? 400 : 480, w - 120);
  let y = Math.max(top, d.touch ? 30 : 40) + 14;
  c.save();
  shadow(c, X, y + 10, max, 56);
  c.globalAlpha *= 0.7;
  label(c, `${s.teacher}  ·  ${s.n ? `LESSON ${s.n}  ·  ` : ''}${s.title.toUpperCase()}`, X, y, BONE, 'center', max, 11);
  y += 21;
  text(c, s.text, X, y, d.touch ? 14 : 15, BONE, 600, 'center', max);
  c.restore();
  return y + 13;
}

// A Trial (Ruth's) or a Bet (Max's) from the LESSONS page (src/mastery.js): the same chalk card, its tally or its clock.
// A Bet is settled by the next walk out, so it keeps to one slim line (what is spent of the budget) under the objective.
function trialStrip(c, w, h, top, d) {
  const word = trialWord(), s = !word && !(bannerUp() && !G.watch) ? trialCard() : null;
  if (!s && !word) return top;
  const X = w / 2, max = Math.min(d.touch ? 400 : 480, w - 120);
  let y = Math.max(top, d.touch ? 30 : 40) + 14;
  c.save();
  if (word) {
    c.globalAlpha *= d.still ? 1 : limit(Math.min(word.age / .2, (3.2 - word.age) / .6));
    const head = (word.how === 'pass' ? 'DONE' : 'NOT THIS TIME') + '  ·  ' + word.title.toUpperCase();
    shadow(c, X, y + 4, Math.min(max, 360), 34);
    font(c, 11, 700); const tw = measure(c, head) + 1.6 * head.length;
    label(c, head, X - (word.grade ? 14 : 0), y + 4, BONE, 'center', max, 11);
    if (word.grade) tally(c, X + tw / 2 - 4, y + 4, word.grade, 3, BONE, 6, 12);
    c.restore();
    return y + 22;
  }
  const head = `${s.teacher}  ·  ${s.kind}  ·  ${s.title.toUpperCase()}`;
  const count = s.clock != null ? s.clock.toFixed(1) + ' s' : s.bet ? `${s.have} / ${s.need}` : '';
  if (s.bet) {
    shadow(c, X, y, Math.min(max, 380), 26);
    label(c, head + (count ? '   ' + count : ''), X, y, BONE, 'center', max, 11);
    c.restore();
    return y + 14;
  }
  const lines = 2 + (s.line ? 1 : 0) + (s.age < 8 ? 1 : 0);
  shadow(c, X, y + lines * 10, max, 34 + lines * 22);
  font(c, 11, 700); const hw = Math.min(max - 60, measure(c, head) + 1.6 * head.length);
  label(c, head, X - 20, y, BONE, 'center', max - 60, 11);
  if (s.need) tally(c, X - 20 + hw / 2 + 14, y, Math.min(s.have, s.need), s.need, BONE, 6, 12);
  else if (count) label(c, count, X - 20 + hw / 2 + 14, y, BONE, 'left', 80, 11);
  y += 21;
  said = s.goal;                                    // (the objective says the Trial's goal too: not twice, one over the other)
  text(c, s.goal, X, y, d.touch ? 14 : 15, BONE, 600, 'center', max);
  y += 20;
  if (s.line) { text(c, `\u201C${s.line}\u201D`, X, y, 13, DIM, 'italic 400', 'center', max, SERIF); y += 19; }
  if (s.age < 8) { c.globalAlpha *= 0.55; text(c, byDevice(RUN.leave), X, y, 11, BONE, 500, 'center', max); y += 12; }
  c.restore();
  return y - 7;
}

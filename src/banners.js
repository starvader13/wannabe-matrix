// The banner across the middle of the screen: one at a time, by how much it matters (Batch H stream A, from the
// onboarding audit: CONTROL HEARD and ANOUK IS STEADY used to overwrite FLYING KICK and STOP within a second).
//
//   urgent   something is happening to her now (Control heard, a count, a seam): takes the screen at once, even
//            from an older emergency
//   news     how a rescue went (steady, awake, put back): takes the screen from a lesson, else waits its turn
//   teach    a new power or move (a rank, the wall kick, an act): waits, and waits out a defence or a set piece too
//
// A teaching banner pushed off the screen before it had been read (BANNER_READ seconds) goes back to the front of the
// queue and gets all of its time again when its turn comes (news pushed off by something urgent is old news: the feed
// and Max keep it). A banner something else drew straight over (src/climax.js's
// gap, the curfew) is caught the same way. Story code never writes G.banner itself: it calls banner().
import { G } from './state.js';
import { sfx } from './audio.js';

export const BANNER_LIFE = 6;          // seconds on screen (src/ui/notices.js announce)
export const BANNER_READ = 4.5;        // up this long, it has been read: pushed off now, it is not shown again
export const PRIO = { teach: 1, news: 2, urgent: 3 };
const queue = [];
let shown = null;                      // the banner this module last put up, and how it ranks

const up = () => !!(G.banner && G.t - G.banner.t0 < BANNER_LIFE);
const rank = b => PRIO[b?.prio] || PRIO.news;
// A defence, or a set piece (Control's count, the run for a seam: src/arc.js G.beat), on: a teaching banner would be
// talking over it. (Batch I: a RANK banner came up six seconds into EVERYONE STOPS, as soon as that one's time was up,
// with the count still running.)
const busy = () => !!(G.stand || G.beat);

function put(b) {
  const { prio, quiet, again, ...rest } = b;
  G.banner = { ...rest, t0: G.t };
  shown = { b, banner: G.banner };
  if (!quiet && !again && !(G.t - (G.chimeAt ?? -9) < 1.2)) sfx('perfect');      // someone walking out just chimed: one chime is enough
}
// The banner on screen is pushed off: unread, it goes back to the front, to be shown in full later (news too: how a
// rescue went is still news a few seconds on; Batch H review).
function bump() {
  if (!shown || shown.banner !== G.banner || !up()) return;
  // (Brought back once: news shown a second time gives way to newer news, and is not brought back again.)
  const b = shown.b;
  if (rank(b) < PRIO.urgent && G.t - G.banner.t0 < BANNER_READ && !b.again) queue.unshift(rank(b) === PRIO.news ? { ...b, again: true } : b);
  shown = null;
}

// Something else drew straight over ours (the gap, the curfew): ours, unread, goes back to the front of the queue.
function caught() {
  if (!shown || shown.banner === G.banner) return;
  if (G.banner && rank(shown.b) === PRIO.teach && G.t - shown.banner.t0 < BANNER_READ) queue.unshift(shown.b);
  shown = null;
}

// Ask for a banner: { title, text, kicker, focusHow?, quiet? (it brings its own sound) }, and how much it matters.
export function banner(b, prio = 'news') {
  const item = { ...b, prio };
  caught();
  // (A banner drawn by something else, the gap's, is never pushed off. A new emergency takes the screen from an older
  // one: what is happening now is what she needs to read.)
  const cur = up() && shown && shown.banner === G.banner ? (shown.b.again ? PRIO.teach : rank(shown.b)) : up() ? PRIO.urgent + 1 : 0;
  const over = rank(item) > cur || (rank(item) === PRIO.urgent && cur === PRIO.urgent);
  if (up() && over && rank(item) >= PRIO.news) { bump(); put(item); return true; }
  // Waits: after anything that matters as much, ahead of anything that matters less (and, the screen free, the best
  // of them goes up now).
  let i = queue.length;
  while (i > 0 && rank(queue[i - 1]) < rank(item)) i--;
  queue.splice(i, 0, item);
  updateBanners();
  return !!shown && shown.b === item;
}

// Each frame: the next banner, once the screen is free. A teaching banner waits out a defence (the next one that
// may go is taken instead).
// Banners one after another never starve the voices: with a line of Max's or Control's held back behind the last
// one, the next non-urgent banner waits for it to be said (up to CHAIN_WAIT seconds; Batch H review: two banners
// after a defence once left 18 s with no subtitles and no prompt).
export const CHAIN_WAIT = 6;
let freeAt = null;
// (Only a line the banner held back, src/ui/notices.js marks it: a line said just now does not hold one up.)
const voiceOwed = () => [G.tickLine, G.tallyLine].some(l => l && l.held && G.t < l.until);
export function updateBanners() {
  caught();
  if (up()) { freeAt = null; return; }
  if (freeAt == null) freeAt = G.t;
  if (!queue.length) return;
  const chained = shown && voiceOwed() && G.t - freeAt < CHAIN_WAIT;
  const i = queue.findIndex(b => !(rank(b) === PRIO.teach && busy()) && !(chained && rank(b) < PRIO.urgent));
  if (i < 0) return;
  put(queue.splice(i, 1)[0]);
}

// For the story's own pacing (rank 2's extra skills wait for an empty queue) and the tests.
export const bannersWaiting = () => queue.length;
export const bannerQueued = re => queue.some(b => re.test(b.title || ''));
export function resetBanners() { queue.length = 0; shown = null; freeAt = null; }

// For a checkpoint: the teaching banners still to be read (one up now and not yet read, then the queue), as plain
// data; read back on Continue so a reload does not lose them (Batch H review).
const plain = b => ({ title: String(b.title || '').slice(0, 60), text: String(b.text || '').slice(0, 240), ...(b.kicker ? { kicker: String(b.kicker).slice(0, 60) } : {}) });
export function bannersWord() {
  const out = [];
  if (shown && shown.banner === G.banner && up() && rank(shown.b) === PRIO.teach && G.t - G.banner.t0 < BANNER_READ) out.push(plain(shown.b));
  for (const b of queue) if (rank(b) === PRIO.teach) out.push(plain(b));
  return out.slice(0, 4);
}
export function cleanBanners(l) {
  if (!Array.isArray(l)) return [];
  return l.slice(0, 4).filter(b => b && typeof b === 'object' && typeof b.title === 'string' && typeof b.text === 'string')
    .map(b => plain(b));
}
export function bannersBack(l) { for (const b of cleanBanners(l)) queue.push({ ...b, prio: 'teach' }); }

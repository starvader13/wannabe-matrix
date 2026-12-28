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
// Batch I (the full-flow audit: teaching banners never expired and landed in the Warden fight and the ending; news
// pushed off came back 15 s later; a held line made IS STEADY wait 4.2 s):
//   news waits at most NEWS_FRESH seconds from when it was asked for; later than that it is old news, dropped (the
//        feed and Max keep it), and news pushed off before it was read comes back only inside that time
//   teach waits out a defence, the Warden, a talk or a scene, and the street's set pieces; one whose step of the story
//        has passed is dropped (the field notes keep every power); two waiting when the screen frees are folded into
//        one card, up for longer (FOLD_LIFE)
//   a held line of Max's or Control's holds the next teaching banner up to CHAIN_WAIT seconds, news only NEWS_CHAIN
import { G } from './state.js';
import { sfx } from './audio.js';
import { paceEvent, VOICES, unread, pacing } from './pace.js';

export const BANNER_LIFE = 6;          // seconds on screen (src/ui/notices.js announce)
export const BANNER_READ = 4.5;        // up this long, it has been read: pushed off now, it is not shown again
export const NEWS_FRESH = 8;           // news not up within this many seconds of being asked for is dropped
export const FOLD_LIFE = 10;           // two teaching banners folded into one card
export const PRIO = { teach: 1, news: 2, urgent: 3 };
const queue = [];
let shown = null;                      // the banner this module last put up, and how it ranks

export const lifeOf = b => (b && b.life) || BANNER_LIFE;
const up = () => !!(G.banner && G.t - G.banner.t0 < lifeOf(G.banner));
export const bannerOn = up;
const rank = b => PRIO[b?.prio] || PRIO.news;
// Not a moment for a teaching banner: a defence (or a lesson's own fight), the Warden, a talk, a scene's large line,
// the Filing, a set piece (Control's count, the run for a seam: src/arc.js G.beat; Batch I: a RANK banner came up six
// seconds into EVERYONE STOPS, with the count still running), the Hall.
const busy = () => !!(G.stand || G.dialog || G.filing || G.beat || G.fade || (G.voice && G.voice.cine && G.t < G.voice.until) ||
  (G.stage === 5 && G.registrar && G.registrar.alive && !G.registrar.leaving) || G.realm !== 'sim');
// Stale: what it says no longer holds (its own test, holds); news that tells her nothing to do, NEWS_FRESH seconds of a
// free screen after it was asked for (time under another banner does not count; Batch I review); a lesson whose step
// has passed. News that tells her what to do (how: "Walk Bas to the clock tower") is never old by age alone.
const stale = b => (b.holds && !safe(b.holds)) || (rank(b) === PRIO.news && !b.how && (b.freeWait || 0) > NEWS_FRESH) ||
  (rank(b) !== PRIO.urgent && b.stage != null && G.stage > b.stage && (rank(b) === PRIO.teach || b.how));
const safe = fn => { try { return !!fn(); } catch (e) { return false; } };

function put(b) {
  const { prio, quiet, again, asked, stage, fold, how, holds, freeWait, ...rest } = b;
  G.banner = { ...rest, t0: G.t, st: G.stage };
  shown = { b, banner: G.banner };
  if (!quiet && !again && !(G.t - (G.chimeAt ?? -9) < 1.2)) sfx('perfect');      // someone walking out just chimed: one chime is enough
}
// The banner on screen is pushed off: unread, it goes back to the front, to be shown in full later (news too: how a
// rescue went is still news a few seconds on; Batch H review), while it is still fresh (Batch I).
function bump() {
  if (!shown || shown.banner !== G.banner || !up()) return;
  // (Brought back once: news shown a second time gives way to newer news, and is not brought back again.)
  const b = shown.b;
  if (rank(b) < PRIO.urgent && G.t - G.banner.t0 < BANNER_READ && !b.again && !stale(b)) queue.unshift(rank(b) === PRIO.news ? { ...b, again: true } : b);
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
  const item = { ...b, prio, asked: G.t, stage: b.stage ?? G.stage };
  paceEvent('say', 'banner', { text: item.title || '' });
  caught();
  // (A banner drawn by something else, the gap's, is never pushed off. A new emergency takes the screen from an older
  // one: what is happening now is what she needs to read.)
  const cur = up() && shown && shown.banner === G.banner ? (shown.b.again ? PRIO.teach : rank(shown.b)) : up() ? PRIO.urgent + 1 : 0;
  const over = rank(item) > cur || (rank(item) === PRIO.urgent && cur === PRIO.urgent);
  if (up() && over && rank(item) >= PRIO.news) { bump(); put(item); return true; }
  // Waits: after anything that matters as much, ahead of anything that matters less (and, the screen free, the best
  // of them goes up now).
  // (News brought back after being pushed off waits behind news that is newer: IS STEADY is what is true now.)
  const place = b => rank(b) - (b.again ? 0.5 : 0);
  let i = queue.length;
  while (i > 0 && place(queue[i - 1]) < place(item)) i--;
  queue.splice(i, 0, item);
  updateBanners();
  return !!shown && shown.b === item;
}

// Each frame: the next banner, once the screen is free. A teaching banner waits out a defence (the next one that
// may go is taken instead).
// Banners one after another never starve the voices: with a line of Max's or Control's held back behind the last
// one, the next non-urgent banner waits for it to be said (up to CHAIN_WAIT seconds; Batch H review: two banners
// after a defence once left 18 s with no subtitles and no prompt). News waits NEWS_CHAIN at most (Batch I).
export const CHAIN_WAIT = 6, NEWS_CHAIN = 3;
let freeAt = null, readAt = null, lastT = null;
// (Only a line the banner held back, src/ui/notices.js marks it, and that is still to be said: a line said just now,
// or one dropped as stale, does not hold one up.)
const voiceOwed = () => [G.tickLine, G.tallyLine].some(l => l && l.held && !l.dropped && G.t < l.until);
// A voice's line on screen and not yet read: the next non-urgent banner lets it finish first (the same NEWS_CHAIN /
// CHAIN_WAIT at most), so a line is not cut off a second after it started (Batch I).
const reading = () => pacing() && VOICES.some(v => { const l = G[v]; return l && !l.cut && !l.dropped && unread(l); });
export function updateBanners() {
  caught();
  const dt = lastT == null ? 0 : Math.max(0, Math.min(0.5, G.t - lastT)); lastT = G.t;
  if (!up()) for (const b of queue) b.freeWait = (b.freeWait || 0) + dt;
  for (let i = queue.length - 1; i >= 0; i--) if (stale(queue[i])) paceEvent('drop', 'banner', { text: queue.splice(i, 1)[0].title || '' }, 'late');
  if (up()) { freeAt = readAt = null; return; }
  if (freeAt == null) freeAt = G.t;
  if (!queue.length) { readAt = null; return; }
  const owed = shown && voiceOwed(), waited = G.t - freeAt, busyVoice = reading();
  if (!busyVoice) readAt = null; else if (readAt == null) readAt = G.t;
  const limit = b => (rank(b) === PRIO.news ? NEWS_CHAIN : CHAIN_WAIT);
  // (A held line: counted from when the screen came free; a line being read, from when it began to hold banners up.
  // The first banner in line waits, and nothing behind it goes first.)
  const held = b => rank(b) < PRIO.urgent && ((owed && waited < limit(b)) || (busyVoice && G.t - readAt < limit(b)));
  const i = queue.findIndex(b => !(rank(b) === PRIO.teach && busy()));
  if (i < 0 || held(queue[i])) return;
  const b = queue.splice(i, 1)[0];
  // Two teaching banners waiting: one card for both (Batch I: four of them in a row once kept the screen for 24 s).
  const j = rank(b) === PRIO.teach && !b.fold ? queue.findIndex(x => rank(x) === PRIO.teach && !x.fold) : -1;
  if (j >= 0) {
    const c = queue.splice(j, 1)[0];
    // (One kicker over both only if it is true of both: a rank's "RANK / 2 OF 6" is not the act's.)
    put({ ...b, title: `${b.title}  ·  ${c.title}`, text: `${b.text} ${c.text}`, kicker: b.kicker === c.kicker ? b.kicker : undefined, focusHow: b.focusHow || c.focusHow, life: FOLD_LIFE, fold: [b, c] });
  } else put(b);
}

// For the story's own pacing (rank 2's extra skills wait for an empty queue) and the tests.
export const bannersWaiting = () => queue.length;
export const bannerQueued = re => queue.some(b => re.test(b.title || ''));
export function resetBanners() { queue.length = 0; shown = null; freeAt = null; readAt = null; lastT = null; }

// For a checkpoint: the teaching banners still to be read (one up now and not yet read, then the queue), as plain
// data; read back on Continue so a reload does not lose them (Batch H review).
const plain = b => ({ title: String(b.title || '').slice(0, 60), text: String(b.text || '').slice(0, 240), ...(b.kicker ? { kicker: String(b.kicker).slice(0, 60) } : {}) });
export function bannersWord() {
  const out = [];
  if (shown && shown.banner === G.banner && up() && rank(shown.b) === PRIO.teach && G.t - G.banner.t0 < BANNER_READ) out.push(...(shown.b.fold || [shown.b]).map(plain));
  for (const b of queue) if (rank(b) === PRIO.teach) out.push(plain(b));
  return out.slice(0, 4);
}
export function cleanBanners(l) {
  if (!Array.isArray(l)) return [];
  return l.slice(0, 4).filter(b => b && typeof b === 'object' && typeof b.title === 'string' && typeof b.text === 'string')
    .map(b => plain(b));
}
export function bannersBack(l) { for (const b of cleanBanners(l)) queue.push({ ...b, prio: 'teach', stage: G.stage }); }

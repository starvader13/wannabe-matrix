// How long a line may wait, and how long it stays (Batch I, from the full-flow audit: held lines never expired, so
// "1 coming for Bas" arrived after the fight and Control's "I only ever did what I was asked" a minute and a half
// late, while other lines flashed for a tenth of a second when the next one landed on top of them).
//
// The rule: waiting is fine for chatter, never for what matters now, and a line nobody saw in time is dropped rather
// than shown out of context.
//   deadline   a line not yet seen may wait PACE.soon seconds in all (PACE.now for one about this moment, PACE.tip
//              for a fight tip); then it is dropped. A line of the script itself (story) is never dropped for waiting:
//              only once its step of the story or its world has passed, or its while test fails. A line with a `while` test is dropped the moment it stops holding
//              (a defence call once the defence is over).
//   read       once on screen a line stays at least readFor(text): PACE.read seconds, or longer at PACE.cps letters a
//              second. Anything newer for the same voice waits behind it (a warning, or an answer to a key she just
//              pressed, does not).
//   cut        a line pushed off the screen after it was read is over; one pushed off before that comes back from its
//              start (on a phone, from its first page), never as its tail.
// One voice at a time is still src/ui/notices.js takeTurns: this module only says which line each voice has, and
// keeps time for it. Without the HUD running (the headless smokes, the unit tests) nothing waits and nothing queues:
// lines replace one another as they always did.
import { G } from './state.js';

// story: a line of the script itself (the Warden's arrival, Control's answer to it) may wait longer than chatter.
export const PACE = { now: 3, soon: 8, thought: 10, story: 20, tip: 1.5, read: 2.5, cps: 17, queue: 3 };
const plain = s => String(s || '').replace(/\{[A-Za-z0-9]+\}/g, 'Space');
export const readFor = text => Math.max(PACE.read, plain(text).length / PACE.cps);

// The voices with one line each (G.tallyLine Control's, G.tickLine Max's, G.thought Iris's own).
export const VOICES = ['tallyLine', 'tickLine', 'thought'];
const queues = { tallyLine: [], tickLine: [], thought: [] };
// What was dropped, and why (late, over, replaced), for the tools and the tests: the last few dozen.
export const dropped = [];
let beat = -1e9;
// takeTurns ran a moment ago: the HUD is drawing, so lines wait their turn and keep time.
export const pacing = () => G.t >= beat && G.t - beat < 0.5;
export const paceBeat = () => { beat = G.t; };
export function resetPace() { for (const v of VOICES) queues[v].length = 0; dropped.length = 0; beat = -1e9; }
export const queued = v => queues[v];
// Take a line out of a voice's queue without a word (src/tick.js unsay): true if it was waiting there.
export function unqueue(v, line) { const q = queues[v], i = q.indexOf(line); if (i >= 0) q.splice(i, 1); return i >= 0; }

export function stamp(line, voice = null) {
  if (!line || line.born != null) return line;
  line.born = G.t; line.seen = 0; line.wait = 0;
  line.dl ??= line.urgent || line.now ? (line.tip ? PACE.tip : PACE.now) : line.story ? PACE.story : voice === 'thought' ? PACE.thought : PACE.soon;
  line.st ??= G.stage; line.realm ??= G.realm;
  // (Her own thoughts are the story's guide, not chatter: they wait as long as the script's lines.)
  return line;
}
export const live = line => !!line && G.t < line.until && !line.dropped;
// Still owed its reading time (or not yet seen at all).
export const unread = line => live(line) && (line.seen || 0) < readFor(line.text) - 0.05;

// A listener for every line said and dropped (tools/ux/sim.mjs logs them; nothing in the game uses it).
let hook = null;
export const hookPace = fn => { hook = fn; };
export const paceEvent = (ev, voice, line, why) => hook?.(ev, voice, line, why);
const note = (line, why, voice) => { dropped.push({ text: line.text, voice, why, t: G.t, seen: line.seen || 0 }); if (dropped.length > 60) dropped.shift(); hook?.('drop', voice, line, why); };
export function drop(line, why, voice) {
  if (!line || line.dropped) return;
  line.dropped = why; line.until = Math.min(line.until, G.t);
  note(line, why, voice);
  try { line.undo?.(why); line.onDrop?.(why); } catch (e) { /* a caller's own clean-up: never stops the frame */ }
}

// A line for one voice. Replaces what that voice is saying, unless that has not yet been read: then it waits behind it
// (a warning, `urgent`, and an answer to a key press, `again`, never wait). Returns the line.
export function sayLine(voice, line) {
  stamp(line, voice);
  hook?.('say', voice, line);
  const cur = G[voice];
  if (!pacing() || line.urgent || line.again || !unread(cur) || cur.text === line.text) {
    // A warning, or an answer to a key, put in front of a line not yet read: that line goes back to the front of the
    // queue, to come back from its start after (unless it looks after itself: his offer, src/tick.js reshow).
    if (pacing() && cur && cur !== line && unread(cur) && cur.text !== line.text) {
      note(cur, 'replaced', voice);
      if (!cur.own && !cur.urgent) { if (cur.shown) cur.cut = true; cur.qAt = G.t; queues[voice].unshift(cur); }
    }
    G[voice] = line;
    return line;
  }
  const q = queues[voice];
  line.qAt = G.t;
  const same = q.findIndex(l => l.text === line.text);
  if (same >= 0) q.splice(same, 1);
  q.push(line);
  // (Over three waiting, the oldest bit of chatter goes; a line of the script is never dropped for waiting.)
  while (q.length > PACE.queue) { const i = q.findIndex(l => !l.story); if (i < 0) break; drop(q.splice(i, 1)[0], 'late', voice); }
  return line;
}
// The voice is still in the middle of a line (src/tick.js waits to make an offer until he has finished his sentence).
export const midLine = voice => pacing() && unread(G[voice]);

// Each frame, from takeTurns: shown says which voices are on screen this frame; a voice not shown waits (src/ui/notices
// wait() has already moved its clock on).
export function paceLines(dt, shown) {
  paceBeat();
  for (const v of VOICES) {
    let line = G[v];
    // (A line on screen with a grace, `grace` seconds, is let go only once its test has failed that long: a passing
    // moment, a vault or a stumble, does not cut it off mid-read. Batch J review.)
    if (line && !line.dropped && line.while && G.t < line.until) {
      if (safe(line.while)) line.offT = 0;
      else if (!(line.grace > 0 && line.shown && (line.offT = (line.offT || 0) + dt) < line.grace)) drop(line, 'over', v);
    }
    // A line from another step of the story, or the other world, not on screen now: its moment is gone (Batch I: a
    // thought from the street before the Hall came back after it).
    if (line && !line.dropped && G.t < line.until && line.born != null && (!line.shown || line.cut) && (line.st !== G.stage || line.realm !== G.realm)) drop(line, 'over', v);
    // The next in line, once this one is done (dropped on the way if it waited too long, or no longer holds). One
    // waiting whose moment has gone meanwhile goes now, not when its turn comes (it would block nothing, but it
    // would still count as said: src/tick.js saidLately).
    const q = queues[v];
    for (let i = q.length - 1; i >= 0; i--) { const n = q[i]; if ((n.while && !safe(n.while)) || n.st !== G.stage || n.realm !== G.realm) { q.splice(i, 1); drop(n, 'over', v); } }
    while ((!line || G.t >= line.until || line.dropped) && q.length) {
      const n = q.shift();
      n.wait = (n.wait || 0) + (G.t - (n.qAt ?? n.born));
      if ((n.while && !safe(n.while)) || n.st !== G.stage || n.realm !== G.realm) { drop(n, 'over', v); continue; }
      if (n.wait > n.dl && !n.story) { drop(n, 'late', v); continue; }
      n.until = G.t + Math.max(n.until - (n.qAt ?? n.born), 0.1);
      if (n.t0 != null) n.t0 = G.t;
      G[v] = line = n;
    }
    if (!line || line.dropped || G.t >= line.until) continue;
    stamp(line, v);
    if (shown[v]) {
      if (!line.shown || line.cut) {
        // On screen for the first time, or back after being cut before it was read: from its start, for long enough.
        line.until = Math.max(line.until, G.t + readFor(line.text));
        if (line.cut && line.t0 != null) line.t0 = G.t;
        line.shown = true; line.cut = false;
      }
      line.seen += dt;
    } else {
      line.wait += dt;
      if (line.shown && !line.cut) {
        // Pushed off: read already, it is over; not yet, it comes back from its start when it may.
        if (line.seen >= readFor(line.text) - 0.05) { line.until = G.t; continue; }
        line.cut = true;
      }
      if (line.wait > line.dl && !line.story) drop(line, 'late', v);
    }
  }
}
const safe = fn => { try { return !!fn(); } catch (e) { return false; } };

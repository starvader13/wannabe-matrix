// Anonymous play data for the launch: a few small events posted to PostHog's capture API, so we can see where people
// stop, which lessons they skip, what knocks them down, and whether the frame rate holds. No library, no cookies.
//
// - Off unless all hold: a key in src/config.js, a deployment (src/env.js: PROD on, and not a local or private-network
//   host, nor node tests), no Do Not Track or Global Privacy Control, and Settings › PROGRESS › "Share anonymous
//   play data" on (the default).
// - The only thing kept in the browser is a random id in localStorage (bt.anon), written the first time an event is
//   queued. No name, no account, no cookie. Every event is sent with $process_person_profile: false (no person profile).
// - track(name, props) never throws, never waits and does no network work itself: it pushes onto a queue (50 at most;
//   more are dropped) that is posted in one batch 10 s later, and at once when the page is hidden. A failed post is
//   dropped, never retried.
// - The post is a "simple" cross-origin request (text/plain body, no custom headers, no credentials), so the browser
//   sends no CORS preflight, and navigator.sendBeacon can carry the last batch as the page goes away. posthog-js posts
//   the same way. If PostHog ever refused text/plain, set TYPE to 'application/json' (fetch then preflights; the beacon
//   path falls back to fetch keepalive).
import { POSTHOG_KEY, POSTHOG_HOST } from './config.js';
import { getSetting, recall, keep } from './settings.js';
import { G } from './state.js';
import { PROD, isLocalHost } from './env.js';

const TYPE = 'text/plain';
export const LIMITS = { queue: 50, flushMs: 10000, errors: 5, perfAfter: 60, keys: 12, text: 120 };
const A = {
  key: POSTHOG_KEY, host: POSTHOG_HOST,
  env: null,            // what the page looks like (a test passes its own)
  q: [], timer: null, errors: 0, perfDone: false, perfT: 0, perfN: 0, perfLast: 0,
  session: '', id: '', wired: false, sent: 0,
};

const g = () => globalThis;
function envNow() {
  const w = g(), nav = w.navigator || {}, loc = w.location || {};
  return {
    node: typeof process !== 'undefined' && !!process.versions?.node && typeof w.document === 'undefined',
    host: String(loc.hostname || ''),
    prod: PROD,
    dnt: nav.doNotTrack === '1' || nav.doNotTrack === 'yes' || w.doNotTrack === '1' || nav.msDoNotTrack === '1',
    gpc: nav.globalPrivacyControl === true || nav.globalPrivacyControl === '1',
  };
}
// Why analytics is off now ('' when it is on): nokey, node, local, dev, dnt, gpc, setting.
// 'local' and 'dev' come from src/env.js, the one place that knows a development machine: its host check (this
// machine, *.localhost, *.test, *.local, private network addresses such as a phone on the same Wi-Fi) and PROD.
export function offWhy() {
  try {
    if (!A.key) return 'nokey';
    const e = A.env || (A.env = envNow());
    if (e.node) return 'node';
    if (!e.host || isLocalHost(e.host)) return 'local';
    if (!e.prod) return 'dev';
    if (e.dnt) return 'dnt';
    if (e.gpc) return 'gpc';
    if (!getSetting('shareData')) return 'setting';
    return '';
  } catch (err) { return 'error'; }
}
export const analyticsOn = () => offWhy() === '';

const rid = () => { try { if (g().crypto?.randomUUID) return g().crypto.randomUUID(); } catch (e) { /* */ } return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36); };
function anonId() {
  if (A.id) return A.id;
  let id = null;
  try { id = recall('bt.anon'); } catch (e) { /* */ }
  if (!id || id.length < 8 || id.length > 64) { id = rid(); try { keep('bt.anon', id); } catch (e) { /* */ } }
  return (A.id = id);
}
// Small, flat, plain values only: no objects, no long strings, a dozen keys at most.
function tidy(props) {
  const out = {};
  if (!props || typeof props !== 'object') return out;
  let n = 0;
  for (const k of Object.keys(props)) {
    if (n >= LIMITS.keys) break;
    const v = props[k];
    if (typeof v === 'number') { if (Number.isFinite(v)) { out[k] = Math.round(v * 100) / 100; n++; } }
    else if (typeof v === 'boolean') { out[k] = v; n++; }
    else if (typeof v === 'string') { out[k] = v.slice(0, LIMITS.text); n++; }
  }
  return out;
}
export const minutes = () => Math.round(((G && G.t) || 0) / 60);

// Queue one event. Safe to call from anywhere, at any time, with anything.
export function track(name, props) {
  try {
    if (!analyticsOn()) { if (A.q.length) A.q.length = 0; return; }
    if (A.q.length >= LIMITS.queue) return;
    wire();
    if (!A.session) A.session = rid();
    const properties = tidy(props);
    properties.distinct_id = anonId();
    properties.$process_person_profile = false;
    properties.$lib = 'bt-mini';
    properties.session = A.session;
    A.q.push({ event: String(name).slice(0, 40), properties, timestamp: new Date().toISOString() });
    if (!A.timer && typeof setTimeout === 'function') {
      A.timer = setTimeout(() => { A.timer = null; flush(false); }, LIMITS.flushMs);
      try { A.timer.unref?.(); } catch (e) { /* */ }
    }
  } catch (e) { /* never in the game's way */ }
}

// Post what is queued. beacon: the page is going away (sendBeacon, else fetch keepalive).
export function flush(beacon = false) {
  try {
    if (A.timer) { try { clearTimeout(A.timer); } catch (e) { /* */ } A.timer = null; }
    if (!A.q.length) return false;
    if (!analyticsOn()) { A.q.length = 0; return false; }
    const batch = A.q.splice(0, LIMITS.queue);
    const url = A.host.replace(/\/+$/, '') + '/batch/', body = JSON.stringify({ api_key: A.key, batch });
    const w = g();
    if (beacon && TYPE === 'text/plain' && w.navigator?.sendBeacon) {
      try { if (w.navigator.sendBeacon(url, typeof Blob === 'function' ? new Blob([body], { type: TYPE }) : body)) { A.sent += batch.length; return true; } } catch (e) { /* fall through to fetch */ }
    }
    if (typeof w.fetch !== 'function') return false;
    const p = w.fetch(url, { method: 'POST', body, headers: { 'Content-Type': TYPE }, credentials: 'omit', keepalive: body.length < 60000, mode: 'cors' });
    if (p && typeof p.catch === 'function') p.catch(() => { /* dropped */ });
    A.sent += batch.length;
    return true;
  } catch (e) { return false; }
}

// Uncaught errors: the message and file:line only (no stack, no address), five a visit at most.
export function trackError(err, file, line) {
  try {
    if (A.errors >= LIMITS.errors || !analyticsOn()) return;
    A.errors++;
    const msg = String((err && err.message) || err || 'error').split('\n')[0].slice(0, 150);
    let where = file ? String(file) : '';
    if (!where && err && err.stack) { const m = /([\w.-]+\.m?js)(?:[?#][^:\s)]*)?:(\d+)/.exec(String(err.stack)); if (m) { where = m[1]; line = +m[2]; } }
    where = where.split(/[?#]/)[0].split('/').pop();
    track('error', { msg, at: where ? where + ':' + (line | 0) : '' });
  } catch (e) { /* */ }
}

// Called each frame by the loop: once 60 s of play have been timed, one coarse frame-rate bucket is sent.
// (Only frames in play count, and a gap over a quarter second, a hidden tab or a menu's sleep, is not timed.)
// (Centred on the two caps the game offers, 30 and 60, so a steady 29.9 is not read as below 30.)
export const fpsBucket = fps => fps < 20 ? '<20' : fps < 28 ? '20-27' : fps < 40 ? '28-39' : fps < 53 ? '40-52' : '53+';
export function perfTick(now, playing, quality) {
  try {
    if (A.perfDone) return;
    const gap = (now - A.perfLast) / 1000;
    A.perfLast = now;
    if (!playing || !(gap > 0) || gap > 0.25) return;
    A.perfT += gap; A.perfN++;
    if (A.perfT < LIMITS.perfAfter) return;
    A.perfDone = true;
    let q = '';
    try { q = typeof quality === 'function' ? String(quality()) : ''; } catch (e) { /* */ }
    track('perf', { fps: fpsBucket(A.perfN / A.perfT), quality: q });
  } catch (e) { /* */ }
}

// What the device is, for game_open.
export function screenBucket(w, h) {
  const s = Math.min(w | 0, h | 0);
  return s < 400 ? 'phone' : s < 700 ? 'small' : s < 1000 ? 'medium' : 'large';
}

// Page hidden: post what is queued. Page going away for good: one `quit`, then post.
function wire() {
  if (A.wired) return;
  A.wired = true;
  const w = g();
  try {
    if (w.document?.addEventListener) w.document.addEventListener('visibilitychange', () => { if (w.document.hidden) flush(true); });
    if (typeof w.addEventListener === 'function') {
      w.addEventListener('pagehide', () => { track('quit', { stage: G?.started ? G.stage | 0 : -1, min: minutes(), over: !!G?.over }); flush(true); });
    }
  } catch (e) { /* */ }
}
// Uncaught errors and rejected promises, from the moment the game loads.
export function initAnalytics() {
  try {
    if (!analyticsOn()) return false;
    wire();
    const w = g();
    if (typeof w.addEventListener === 'function') {
      w.addEventListener('error', e => { if (e && (e.error || e.message)) trackError(e.error || e.message, e.filename, e.lineno); });
      w.addEventListener('unhandledrejection', e => trackError(e && e.reason));
    }
    return true;
  } catch (e) { return false; }
}

// For tests: swap the key, host and page, and see the queue.
export function __analytics(set) {
  if (set) {
    if ('key' in set) A.key = set.key;
    if ('host' in set) A.host = set.host;
    if ('env' in set) A.env = set.env;
    if (set.reset) { A.q.length = 0; A.errors = 0; A.perfDone = false; A.perfT = 0; A.perfN = 0; A.perfLast = 0; A.id = ''; A.sent = 0; if (A.timer) clearTimeout(A.timer); A.timer = null; }
  }
  return A;
}

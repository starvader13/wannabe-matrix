// The optional model: a few moments a minute where a language model may choose for someone.
// It is never needed. With it off, unreachable or slow, every person runs on the in-game brain and the
// game plays the same. It goes through the local server only (serve.py, POST /mind), which holds the key;
// the page never sees one. Everything it sends back is checked here: it can pick among the actions offered
// and say a line, and nothing else. A late, refused or malformed answer is simply dropped.
import { cleanPlan } from './schedule.js';
import { PROD } from '../env.js';

export const MODEL = {
  on: true,              // the player's switch (N, or ?mind=off)
  ready: false,          // the server said a model is there
  name: '',
  token: '',
  inflight: 0,
  sent: [],              // when recent calls went out, for the page's own rate limit
  cache: new Map(),      // person and situation -> what came back, so a repeat costs nothing
  stats: { asked: 0, used: 0, dropped: 0 },
  transport: null,       // tests put a fake here; the browser uses fetch
};
const PER_MIN = 10, INFLIGHT = 2, CACHE = 80;
const now = () => (globalThis.performance ? performance.now() : Date.now());

export const modelLive = () => MODEL.on && MODEL.ready;

/* ---------- checking what comes back ---------- */

// Story words a generated line must never use: it cannot reveal the game or name what is behind it.
const SECRET = /\b(simulat\w*|matrix|game|program\w*|code|hall|tick|oda|keeper|argus|charon|warden|cots?|real world|wake|woke|awake|asleep|sleepers?|player|ai|model|claude|anthropic|server|prompt)\b/i;
export function validLine(s) {
  if (typeof s !== 'string') return null;
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length < 2 || t.length > 220 || /[<>{}\[\]`\\]|https?:/i.test(t) || SECRET.test(t)) return null;
  return t;
}
export const validTalk = r => (r && typeof r === 'object' ? validLine(r.line) : null);
export function validReact(r, allowed) {
  if (!r || typeof r !== 'object' || typeof r.action !== 'string' || !Array.isArray(allowed) || !allowed.includes(r.action)) return null;
  return { action: r.action, line: r.line ? validLine(r.line) : null };
}
export const validPlan = r => (r && typeof r === 'object' ? cleanPlan(r.goals) : null);
const CHECK = { talk: (r) => validTalk(r), react: (r, p) => validReact(r, p.allowed), plan: (r) => validPlan(r) };

/* ---------- asking ---------- */

export function cached(key) {
  const c = key && MODEL.cache.get(key);
  return c === undefined ? null : c;
}
function keep(key, v) {
  if (!key) return;
  MODEL.cache.delete(key); MODEL.cache.set(key, v);
  if (MODEL.cache.size > CACHE) MODEL.cache.delete(MODEL.cache.keys().next().value);
}

// Resolves to a checked result, or null. Never throws and never blocks: the caller has already acted on its
// own answer and only swaps in this one if it is still wanted when it arrives.
export function ask(kind, payload, { key = null, wait = 3000 } = {}) {
  if (!modelLive() || !CHECK[kind]) return Promise.resolve(null);
  const hit = cached(key);
  if (hit) return Promise.resolve(hit);
  const t = now();
  MODEL.sent = MODEL.sent.filter(s => t - s < 60000);
  if (MODEL.sent.length >= PER_MIN || MODEL.inflight >= INFLIGHT) return Promise.resolve(null);
  MODEL.sent.push(t); MODEL.inflight++; MODEL.stats.asked++;
  const send = MODEL.transport || fetchMind;
  let late = false;
  const timer = new Promise(res => { const id = setTimeout(() => { late = true; res(null); }, wait); id?.unref?.(); });   // never keeps a test process alive
  const call = Promise.resolve().then(() => send({ kind, ...payload }, wait)).then(res => {
    if (late || !res || res.ok !== true) {
      if (res && res.reason === 'unavailable') MODEL.ready = false;          // no key on the server: stop asking
      return null;
    }
    const v = CHECK[kind](res.result, payload);
    if (v === null || v === undefined) return null;
    keep(key, v);
    return v;
  }, () => null);
  return Promise.race([call, timer]).then(v => { MODEL.inflight = Math.max(0, MODEL.inflight - 1); if (v === null) MODEL.stats.dropped++; else MODEL.stats.used++; return v; });
}

async function fetchMind(body, wait) {
  if (PROD || typeof fetch !== 'function') return null;          // a deployment has no model server: never ask
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const stop = ctl && setTimeout(() => ctl.abort(), wait + 200);
  try {
    const r = await fetch('/mind', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mind-Token': MODEL.token }, body: JSON.stringify(body), signal: ctl?.signal });
    return r.ok || r.status === 429 || r.status === 503 ? await r.json() : null;
  } catch { return null; } finally { if (stop) clearTimeout(stop); }
}

// In the browser only: ask the local server whether it has a model. Without serve.py, a key, or with
// ?mind=off, this quietly leaves everything on the in-game brain.
// A deployment (src/env.js) never asks: there is no server, and the in-game brain is the whole game.
export async function initModel(prod = PROD) {
  if (prod) { MODEL.ready = false; return false; }
  if (typeof location === 'undefined' || typeof fetch !== 'function') return false;
  try { if (/(^|[?&])mind=off\b/.test(location.search) || globalThis.localStorage?.getItem('mind') === 'off') MODEL.on = false; } catch {}
  try {
    const r = await fetch('/mind', { method: 'GET' });
    if (!r.ok) return false;
    const o = await r.json();
    MODEL.token = r.headers.get('X-Mind-Token') || '';
    MODEL.ready = !!(o && o.available && MODEL.token);
    MODEL.name = (o && o.model) || '';
  } catch { MODEL.ready = false; }
  return MODEL.ready;
}

export function toggleModel() {
  MODEL.on = !MODEL.on;
  try { globalThis.localStorage?.setItem('mind', MODEL.on ? 'on' : 'off'); } catch {}
  return MODEL.on;
}

// For tests: put a fake server in place of fetch.
export function configureModel({ transport = null, ready = true, on = true } = {}) {
  MODEL.transport = transport; MODEL.ready = ready; MODEL.on = on; MODEL.inflight = 0; MODEL.sent.length = 0; MODEL.cache.clear();
}

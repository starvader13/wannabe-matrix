// The slow learning loop. When a fight ends (fight.js), its summary (numbers and fixed words only) goes to a coach:
// a deterministic set of rules here in the game, and, when the local server has a key and the model is on,
// Claude Sonnet, asked by the server in words the server writes itself. Either way the answer is a playbook
// target; the server checks every number against BOUNDS, moves the saved playbook only part of the way to it,
// and saves it with the opponent model in save/hall.json, so the Shades remember Iris across sessions.
// Without the server, the same rules run here and the lessons last until the page is closed. A deployment (src/env.js)
// never asks a server: the same rules run here and the lessons are kept in this browser's localStorage (KEY below).
import { FIGHT } from './fight.js';
import { BOUNDS, TACTICS, HABITS, defaults, cleanPlaybook, blend, balance } from './playbook.js';
import { serialize, restore, makeModel, topHabits } from './wren.js';
import { MODEL } from './model.js';
import { pick } from '../prompts.js';
import { Nm, Up } from '../names.js';
import { PROD } from '../env.js';

export const HALL = {
  ready: false,           // the server keeps a save for us
  local: false,           // a deployment: the lessons are kept in this browser instead (localStorage)
  token: '',
  fights: 0,              // fights studied, all sessions
  coach: 'none',          // who settled the last lesson: 'model', 'local' or 'none'
  focus: '',              // the tactic the coach most wants tried next
  habits: [],             // what the coach (or the rules) named
  inflight: false,
  epoch: 0,               // the server's count of resets: a lesson sent before a reset is refused there
  gen: 0,                 // ours: bumped by every reset, so a reply to anything sent before it is ignored here
  queue: [],              // fights that ended while a lesson was out, sent in order after it
  version: 0,             // bumped when anything the panel shows changes
  transport: null,        // tests put a fake server here; the browser uses fetch
};

/* ---------- the local coach: fixed rules, no dice ---------- */

const clampK = (k, v) => Math.min(BOUNDS[k][1], Math.max(BOUNDS[k][0], v));
// A target playbook from one fight's summary and the opponent model. Deterministic: the same fight, the same lesson.
export function localCoach(sum, play, model) {
  const t = cleanPlaybook(play), base = defaults();
  for (const tac of TACTICS) {
    const s = sum.tactics[tac], k = 'w_' + tac;
    if (s && s.uses > 0) {
      let earned = s.hits - 1.3 * s.punished;
      // A parry holds the whole squad back: worth it only if it, and the blows readied behind her meanwhile, pay for that.
      if (tac === 'parry') earned += 0.6 * (sum.parryFollow || 0) - 0.35 * (sum.parryHeld || 0);
      const rate = earned / s.uses;                                     // what it earned, less what it cost
      t[k] = t[k] * (1 + 0.7 * Math.max(-1, Math.min(1, rate)));
    } else t[k] += (base[k] - t[k]) * (sum.shift ? 0.4 : 0.1);         // unused: drift home (fast after a change of style)
  }
  // What the model has seen of her tilts the weights toward the answers to it.
  const h = Object.fromEntries(topHabits(model, 6).map(x => [x.habit, x.v]));
  const tilt = (k, by) => { t[k] *= 1 + by; };
  if (h['early-dodge']) { tilt('w_delay', 0.25 * h['early-dodge']); tilt('w_feint', 0.15 * h['early-dodge']); }
  if (h['late-dodge']) { tilt('w_pincer', 0.2 * h['late-dodge']); tilt('w_delay', -0.15 * h['late-dodge']); }
  for (const side of ['dodge-left', 'dodge-right', 'dodge-back']) if (h[side] > 0.6) tilt('w_read', 0.3 * h[side]);
  if (h['counter-strike']) tilt('w_parry', 0.3 * h['counter-strike']);
  if (h['kick-mid']) { tilt('w_space', 0.3 * h['kick-mid']); tilt('w_press', -0.15 * h['kick-mid']); }
  if (h['focus-low']) tilt('w_wait', 0.4);
  if (h['flurry']) tilt('w_shell', 0.15 * h['flurry']);
  // The numbers.
  const tac = sum.tactics;
  if (tac.delay.uses > 2 && tac.delay.hits === 0) t.delayHold += 0.08;           // her reaction is slower than the hold
  if (tac.delay.punished > tac.delay.hits + 1) t.delayHold -= 0.05;
  if (tac.feint.uses > 2 && tac.feint.hits === 0) t.feintCut -= 0.05;            // cut sooner, before she has read it
  if (tac.space.punished > tac.space.hits) t.spaceDist += 4; else if (tac.space.hits > 0) t.spaceDist -= 2;
  if (tac.pincer.uses > 1 && tac.pincer.hits === 0) t.pincerGap += (0.42 - t.pincerGap) * 0.5;
  const ratio = sum.dmgTaken / (sum.dmgDealt + 1);
  if (ratio < 0.25) t.aggression += 0.12; else if (ratio > 1.2) t.aggression -= 0.05;
  for (const k of Object.keys(BOUNDS)) t[k] = +clampK(k, t[k]).toFixed(3);
  return balance(t);
}
// The few habits worth naming, in the fixed words, strongest first.
export const namedHabits = model => topHabits(model, 4).map(x => x.habit).filter(h => HABITS.includes(h));

/* ---------- one fight's lesson ---------- */

// Called by fight.js when a fight ends. The lesson is taken here at once, so the Shades change straight away; with a
// save, it then goes to the server, one at a time and in order, and the server's word (checked, blended, saved)
// replaces ours. A reset in between (X twice) makes every reply to what was sent before it worthless: it is ignored.
export function learnFrom(sum) {
  if (!FIGHT.learn) return null;
  const target = localCoach(sum, FIGHT.want, FIGHT.model);
  FIGHT.want = blend(FIGHT.want, target, sum.shift); HALL.fights++; HALL.coach = 'local'; HALL.habits = namedHabits(FIGHT.model); HALL.version++;
  saveLocal();
  if (!HALL.ready) return Promise.resolve(false);
  if (HALL.inflight) { if (HALL.queue.length < 4) HALL.queue.push(sum); return Promise.resolve(false); }
  return post(sum, target);
}
function post(sum, target) {
  const gen = HALL.gen;
  HALL.inflight = true;
  const body = { kind: 'learn', epoch: HALL.epoch, coach: MODEL.on && MODEL.ready ? 'model' : 'local', summary: sum, proposal: target, wren: serialize(FIGHT.model) };
  const after = r => {
    if (gen !== HALL.gen) return false;                         // a reset came in between: this reply is about a past she has wiped
    HALL.inflight = false;
    let ok = false;
    if (r && r.reason === 'stale' && r.state) { adopt(r.state, true); HALL.queue = []; return false; }   // the save was reset elsewhere
    if (r && r.ok && r.state) {
      take(r.state); ok = true;
      // Fights that ended meanwhile were learned here already: put them back on top of the server's word, so nothing is rewound.
      for (const s of HALL.queue) { FIGHT.want = blend(FIGHT.want, localCoach(s, FIGHT.want, FIGHT.model), s.shift); HALL.fights++; }
    }
    const next = HALL.queue.shift();
    if (next) return post(next, localCoach(next, FIGHT.want, FIGHT.model)).then(() => ok);
    return ok;
  };
  return send(body).then(after, () => after(null));
}
// A lesson the server settled: its playbook, count and words; our opponent model stays (it is newer than the save's).
const take = state => adopt(state, false);
FIGHT.onEnd = learnFrom;

// The counters a save may carry are capped: a hand-edited bt.hall with fights: 1e300 must not reach the notes.
export const COUNT_MAX = 1e6;
// The server's saved state, taken in: the playbook through cleanPlaybook, the words only if they are known words.
export function adopt(state, withModel = false) {
  if (!state || typeof state !== 'object') return;
  FIGHT.want = cleanPlaybook(state.playbook);
  HALL.fights = Number.isInteger(state.fights) && state.fights >= 0 ? Math.min(state.fights, COUNT_MAX) : HALL.fights;
  HALL.coach = ['model', 'local', 'none'].includes(state.coach) ? state.coach : 'none';
  HALL.focus = TACTICS.includes(state.focus) ? state.focus : '';
  HALL.habits = Array.isArray(state.habits) ? state.habits.filter(h => HABITS.includes(h)).slice(0, 4) : [];
  if (Number.isInteger(state.epoch) && state.epoch >= 0) HALL.epoch = Math.min(state.epoch, COUNT_MAX);
  if (withModel) FIGHT.model = restore(state.wren);
  HALL.version++;
}

// Forget everything Lethe has learned about her: here, and in the save.
export function resetLearning() {
  FIGHT.want = defaults(); FIGHT.play = defaults(); FIGHT.model = makeModel(); FIGHT.log = null; FIGHT.shiftLeft = 0;
  HALL.fights = 0; HALL.coach = 'none'; HALL.focus = ''; HALL.habits = []; HALL.version++;
  HALL.gen++; HALL.inflight = false; HALL.queue = [];
  if (HALL.local) { try { disk()?.removeItem(KEY); } catch { /* nothing kept */ } }
  if (!HALL.ready) return Promise.resolve(true);
  const gen = HALL.gen;
  return send({ kind: 'reset' }).then(r => {
    if (gen !== HALL.gen) return false;
    if (r && r.ok && r.state) adopt(r.state, true);
    return !!(r && r.ok);
  }, () => false);
}

// {wipe} twice on the notes: the first press arms it, the second within WIPE_MS wipes. Timed in real milliseconds
// (Batch J: it was timed on the game clock, which stands still while the notes are up, so once armed it never
// disarmed), shown on the page while armed, and disarmed when the player turns the page, closes the notes or waits.
export const WIPE_MS = 3000;
export const wipe = { at: -1e9, page: null };
export const wipeArmed = (now = performance.now()) => wipe.page !== null && now - wipe.at < WIPE_MS;
export function disarmWipe() {
  if (wipe.page === null) return;
  wipe.at = -1e9; wipe.page = null; HALL.version++;          // (the page is drawn again, without the armed line)
}
// The key, pressed on notes page `page`: 'armed' or 'wiped'.
export function wipeKey(page, now = performance.now()) {
  if (wipeArmed(now) && wipe.page === page) { disarmWipe(); resetLearning(); return 'wiped'; }
  wipe.at = now; wipe.page = page; HALL.version++;
  return 'armed';
}
// Each frame the notes could be up: open, and which page. Off the page, or out of time, it disarms.
export function watchWipe(open, page, now = performance.now()) {
  if (wipe.page !== null && (!open || page !== wipe.page || !wipeArmed(now))) disarmWipe();
}

/* ---------- the server ---------- */

async function send(body) {
  if (HALL.transport) return HALL.transport(body);
  if (PROD || typeof fetch !== 'function') return null;              // a deployment has no server: never ask
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const stop = ctl && setTimeout(() => ctl.abort(), 40000);           // the coach may think for a while; the game never waits
  try {
    const r = await fetch('/hall', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hall-Token': HALL.token }, body: JSON.stringify(body), signal: ctl?.signal });
    return r.ok || r.status === 409 ? await r.json() : null;        // 409: sent before a reset; the reply carries the state now
  } catch { return null; } finally { if (stop) clearTimeout(stop); }
}

// In the browser: is there a save? Take what it remembers. Without serve.py this quietly learns in memory only.
export async function initLearning(prod = PROD) {
  if (prod) { HALL.ready = false; return loadLocal(); }
  if (typeof location === 'undefined' || typeof fetch !== 'function') return false;
  try {
    const r = await fetch('/hall', { method: 'GET' });
    if (!r.ok) return false;
    const o = await r.json();
    HALL.token = r.headers.get('X-Hall-Token') || '';
    HALL.ready = !!(o && o.ok && HALL.token);
    if (HALL.ready) { adopt(o.state, true); FIGHT.play = { ...FIGHT.want }; }
  } catch { HALL.ready = false; }
  return HALL.ready;
}

/* ---------- a deployment: kept in this browser ---------- */

// The same state the server keeps in save/hall.json, checked the same way on the way back in (adopt, restore).
export const KEY = 'bt.hall';
const disk = () => { try { return globalThis.localStorage || null; } catch { return null; } };
function saveLocal() {
  if (!HALL.local) return;
  try {
    disk()?.setItem(KEY, JSON.stringify({ version: 2, epoch: HALL.epoch, fights: HALL.fights, playbook: FIGHT.want, wren: serialize(FIGHT.model),
      coach: HALL.coach, focus: HALL.focus, habits: HALL.habits }));
  } catch { /* private windows, full disks: the lessons last until the page closes */ }
}
// Turns local keeping on and takes in what an earlier visit left. Returns whether there was anything to take.
export function loadLocal() {
  HALL.local = true;
  let o = null;
  try { o = JSON.parse(disk()?.getItem(KEY) || 'null'); } catch { o = null; }
  if (!o || typeof o !== 'object') return false;
  adopt(o, true); FIGHT.play = { ...FIGHT.want };
  return true;
}

/* ---------- the field notes page ---------- */

const SAY = {
  'early-dodge': ['You dodge as a blow starts to load, before its glint.', 'They hold the load-up longer, or feint it, and hit you as you land. Wait for the glint.'],
  'late-dodge': ['You dodge on the glint.', `Two ${Nm.watchers} time a pincer, the second blow a dodge behind the first.`],
  'dodge-left': ['You slip to your left.', `A ${Nm.watcher} drifts to your left as it loads. Go the other way.`],
  'dodge-right': ['You slip to your right.', `A ${Nm.watcher} drifts to your right as it loads. Go the other way.`],
  'dodge-back': ['You step back out of reach.', 'They load up and follow you in.'],
  'counter-strike': ['You strike into the glint.', `Some ${Nm.watchers} cross their arms on the glint and turn a light blow back. Kick through it.`],
  'kick-mid': ['You kick from the edge of reach.', 'They hover at the edge of your kick and stop-hit it as you come in.'],
  'focus-low': ['You reach for Focus when hurt.', 'They spread out, guard up, and wait it out.'],
  'flurry': ['You chain strikes into a flurry.', 'The one in front guards up while the others come round.'],
  'stands-still': ['You stand and wait for them.', 'They simply press.'],
  'shoots': ['You shoot.', `Armed ${Nm.watchers} aim where you are going.`],
};
const NICE = { press: 'pressing', feint: 'feints', delay: 'delayed blows', read: 'reading your dodge', space: 'stop-hits', parry: 'parries',
  flank: 'flanking', pincer: 'pincers', shell: 'guarding up', wait: 'waiting out Focus', call: 'well-timed calls', lead: 'leading their shots' };
export function learnedNotes() {
  const rows = [[`WHAT ${Up.control} HAS LEARNED`]];
  const n = HALL.fights;
  rows.push(['Fights', n ? `${n} studied${HALL.ready || HALL.local ? ', remembered between visits' : ', until this page closes'}. ` +
    (HALL.coach === 'model' ? `Its last lesson came from a language model coaching the ${Nm.watchers}.` : HALL.coach === 'local' ? `It coaches its ${Nm.watchers} by its own rules.` : '')
    : `None yet. Every fight teaches the ${Nm.watchers} something about how you move.`]);
  const seen = topHabits(FIGHT.model, 4);
  for (const h of seen) rows.push([Math.round(h.v * 100) + '%', SAY[h.habit][0] + ' ' + SAY[h.habit][1]]);
  const fav = TACTICS.filter(t => FIGHT.want['w_' + t] > BOUNDS['w_' + t][2] * 1.25).sort((a, b) => FIGHT.want['w_' + b] - FIGHT.want['w_' + a]).slice(0, 4);
  if (fav.length) rows.push(['Favours', fav.map(t => NICE[t]).join(', ') + '.']);
  const off = TACTICS.filter(t => FIGHT.want['w_' + t] < BOUNDS['w_' + t][2] * 0.7).map(t => NICE[t]);
  if (off.length) rows.push(['Gave up on', off.slice(0, 4).join(', ') + '. You beat them.']);
  if (HALL.focus) rows.push(['Next', 'The coach wants ' + NICE[HALL.focus] + ' tried on you.']);
  rows.push(['Change', 'They learn habits, not skill. Change how you fight and they are a step behind until they catch up.']);
  rows.push(['Forget', wipe.page !== null ? `Press {wipe} again now to wipe everything ${Nm.control} has learned about you. Wait, or turn the page, and nothing is wiped.`
    : pick('{wipe} twice on this page wipes', '{wipe} twice on this page wipes', 'Settings, under Game, can wipe') + ` everything ${Nm.control} has learned about you.`]);
  return rows;
}

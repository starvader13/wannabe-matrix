// Story checkpoints: how far the story had got, kept between visits so that a reload (a closed tab, a phone that lost
// the picture) carries on from there instead of from the first afternoon.
//
// Only what the story needs is kept: the step, what Iris has noticed and earned, who has walked out, how far Lethe's
// set pieces have gone, and Argus's console. The city, its people and every fight are made fresh on each load, and
// Iris starts at a safe place for the step (her front door, or her cot in the Hall), so a checkpoint can never
// resume into a fight she was losing. Argus's threads and the walls under the loom keep their own saves
// (weft_host.js, deep.js) and are not touched here.
//
// This module only reads and writes. story.js applies a checkpoint (G.on.resume) and says when one is due.
import { track, minutes } from './analytics.js';
import { G, SKILLS } from './state.js';
import { cleanCamp, campSnapshot } from './camp.js';
import { cleanStreet } from './street.js';
import { cleanCivic } from './civic.js';
import { cleanBanners } from './banners.js';
import { Nm, poss } from './names.js';
import { freedWords } from './script/rescues.js';
import { ASK } from './script/lessons.js';

export const SAVE_KEY = 'bt.story';
export const VERSION = 1;
export const BUILD = 'run9';                       // which build wrote a save: for reading bug reports, never for refusing one
export const STEPS = ['Four ten', 'The stutter', 'The Hall', `${poss(Nm.ruth)} lesson`, 'Waking the district', 'The Warden', `${poss(Nm.control)} cabinet`];

// localStorage, guarded: a private window may refuse it, a full disk may throw. Node has a storage of its own that
// only warns when touched, so outside a browser one is used only when a test has put a plain one in place.
const bare = typeof process !== 'undefined' && !!process.versions?.node;
const disk = () => { try { if (bare && !Object.getOwnPropertyDescriptor(globalThis, 'localStorage')?.value) return null; return globalThis.localStorage || null; } catch (e) { return null; } };
function readRaw() { try { return disk()?.getItem(SAVE_KEY) ?? null; } catch (e) { return null; } }

/* ---------- what is kept ---------- */

// A number, or a plain numeric string; never anything coerced (an object in a save can throw, or recurse, if asked).
const asNum = v => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? +v : NaN);
// The most shots she can carry (src/agents.js: a dropped pistol tops her up to this).
export const AMMO_MAX = 8;
const int = (v, lo, hi, def = lo) => Number.isFinite(asNum(v)) ? Math.min(hi, Math.max(lo, Math.round(asNum(v)))) : def;
const num = (v, lo, hi, def = lo) => Number.isFinite(asNum(v)) ? Math.min(hi, Math.max(lo, asNum(v))) : def;
// The story's flags (G.story: what Iris chose, who she met, who she brought out). Plain values only, read back
// field by field: a flag that cannot be read is dropped, and a save from before there were flags has none.
const flag = v => typeof v === 'boolean' || v === null || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 80);
export function storyFlags(f) {
  const out = {};
  if (!f || typeof f !== 'object' || Array.isArray(f)) return out;
  for (const k of Object.keys(f).slice(0, 40)) {
    if (!/^[a-zA-Z]\w{0,30}$/.test(k)) continue;
    const v = f[k];
    if (flag(v)) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.filter(x => flag(x) && x !== null).slice(0, 40);
  }
  return out;
}
const words = (l, max = 20) => Array.isArray(l) ? l.filter(s => typeof s === 'string' && s.length < 40).slice(0, max) : [];

// Who has walked out, in order, as one short string: for each, the id's number (two characters, base 36) and the camp
// work they do (an index into SKILLS, or '-' for none yet). Read back by freedList; an older save's list reads too.
const freedWord = list => list.filter(r => /^r\d{1,3}$/.test(r.id)).map(r => (+r.id.slice(1)).toString(36).padStart(2, '0') + (SKILLS.includes(r.role) ? SKILLS.indexOf(r.role) : '-')).join('');
export function freedList(f) {
  if (typeof f === 'string') {
    const out = [];
    for (const [, i, k] of f.slice(0, 120).matchAll(/([0-9a-z]{2})([0-9-])/g)) out.push({ id: 'r' + parseInt(i, 36), role: k === '-' ? '' : SKILLS[+k] || '' });
    return out.filter((x, i, a) => a.findIndex(y => y.id === x.id) === i).slice(0, 40);
  }
  return Array.isArray(f) ? f.filter(f => f && typeof f.id === 'string' && /^r\d{1,3}$/.test(f.id) && typeof f.role === 'string').slice(0, 40).map(f => ({ id: f.id, role: f.role })) : [];
}

// The story as it stands, as plain data.
export function capture() {
  const p = G.player, a = G.arc || {}, op = G.op, sol = G.residents.find(r => r.kin) || G.freed.find(r => r.kin);
  const s = {
    v: VERSION, build: BUILD, at: Date.now(), t: Math.round(G.t * 10) / 10,
    stage: G.stage, goal: G.goal, dreamed: !!G.dreamed, rank: G.rank, act: G.act, strikes: G.strikes, kills: G.usherKills,
    clues: G.clues.slice(), forgot: !!G.residents.find(r => r.friend)?.forgot,
    // Her pistol and what is left in it (Batch J: Continue took them away, and the phone's SHOOT button with them).
    wren: { coins: p.coins, shifts: p.shifts || 0, plays: p.plays || 0, hadGun: !!p.hadGun, ammo: p.hadGun ? int(p.ammo, 0, AMMO_MAX, 0) : 0 },
    freed: freedWord(G.freed),
    sol: sol ? { cracked: !!sol.cracked, loosened: !!sol.loosened } : null,
    op: { auto: op.auto !== false, slack: Math.round(op.slack) },
    arc: { counts: a.counts || 0, runs: a.runs || 0, clean: a.clean || 0, splinters: a.splinters || 0, keeper: a.keeper || 0, done: [...(a.done || [])], queue: (a.queue || []).slice() },
    tips: Object.keys(G.tips || {}).filter(k => G.tips[k]),
    visits: 0, brief: false,
    story: storyFlags(G.story),
  };
  // The Warden's health, as a share of its whole, mid-fight: a reload no longer hands it back full (Batch H, L1).
  const K = G.registrar;
  if (G.stage === 5 && K && K.alive && !K.leaving && K.maxHp > 0 && K.hp < K.maxHp) s.wh = Math.round(Math.max(0.05, K.hp / K.maxHp) * 100) / 100;
  if (G.on.capture) G.on.capture(s);                // story.js adds what only it knows
  return s;
}

// Old saves are brought up to date one version at a time. A step can throw: the save is then salvaged (see below).
export const MIGRATE = {};                         // e.g. 1: d => ({ ...d, v: 2, newThing: 0 })

// Anything read back from storage is checked field by field. A save that cannot be read whole is not thrown away:
// if its step can be read, the player goes back to the start of that step with nothing else carried over.
export function clean(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  let v = Number.isInteger(d.v) ? d.v : 0;
  try {
    while (v < VERSION) { const up = MIGRATE[v]; if (!up) break; d = up(d); v = d.v; }
  } catch (e) { return salvage(d); }
  if (v !== VERSION) return salvage(d);
  try {
    const stage = int(d.stage, 0, 6, NaN);
    if (!Number.isInteger(stage)) return null;
    const w = d.wren || {}, op = d.op || {}, a = d.arc || {};
    const freed = freedList(d.freed);
    return {
      v: VERSION, build: typeof d.build === 'string' ? d.build.slice(0, 40) : '', at: num(d.at, 0, 1e15, 0), t: num(d.t, 0, 1e7, 0),
      stage, goal: int(d.goal, 1, 6, 6), dreamed: !!d.dreamed || stage >= 2, rank: int(d.rank, 0, 6, 0), act: int(d.act, 1, 3, 1),
      strikes: int(d.strikes, 0, 3, 0), kills: int(d.kills, 0, 1e6, 0), clues: words(d.clues), forgot: !!d.forgot,
      wren: { coins: int(w.coins, 0, 1e6, 10), shifts: int(w.shifts, 0, 1e6, 0), plays: int(w.plays, 0, 1e6, 0),
        hadGun: w.hadGun === true, ammo: w.hadGun === true ? int(w.ammo, 0, AMMO_MAX, 0) : 0 },          // (an older save: no pistol)
      freed, sol: d.sol && typeof d.sol === 'object' ? { cracked: !!d.sol.cracked, loosened: !!d.sol.loosened } : null,
      op: { auto: op.auto !== false, slack: num(op.slack, 0, 200, 60) },
      arc: { counts: int(a.counts, 0, 99), runs: int(a.runs, 0, 99), clean: int(a.clean, 0, 99), splinters: int(a.splinters, 0, 99), keeper: int(a.keeper, 0, 3),
        done: Array.isArray(a.done) ? a.done.map(n => int(n, 0, 99)).slice(0, 20) : [], queue: Array.isArray(a.queue) ? a.queue.filter(k => k === 'count' || k === 'run').slice(0, 6) : [] },
      tips: words(d.tips), visits: int(d.visits, 0, 1e6, stage >= 2 ? 1 : 0), brief: !!d.brief,
      story: storyFlags(d.story),
      camp: (c => c ? campSnapshot(c) : null)(cleanCamp(d.camp)),      // the camp (src/camp.js); none in an older save
      street: cleanStreet(d.street),                                   // the street's people (src/street.js); none: a fresh street
      ...(cleanCivic(d.p) ? { p: cleanCivic(d.p) } : {}),              // Control's politics (src/civic.js); none: a calm City
      ...(typeof d.sl === 'string' ? { sl: cleanSleepers(d.sl) } : {}),       // where each sleeper stands (src/persuade.js); none: an older save
      ...(typeof d.lk === 'string' && /^[0-9]{7}$/.test(d.lk) ? { lk: d.lk } : {}),      // the Hall's lockers (src/hall.js); none: full
      ...(typeof d.ls === 'string' && /^[TP][0-3sm]{0,40}$/.test(d.ls) ? { ls: d.ls } : {}),   // the lessons (src/lessons.js lessonsWord); none: from before lessons
      ...(typeof d.lt === 'string' && /^[0-3]{1,40}$/.test(d.lt) ? { lt: d.lt } : {}),          // best Trial/Bet grades (src/mastery.js masteryWord); none: untried
      ...(Array.isArray(d.bq) && d.bq.length ? { bq: cleanBanners(d.bq) } : {}),                 // teaching banners not yet read (src/banners.js)
      ...(stage === 5 && typeof d.wh === 'number' && d.wh > 0 && d.wh < 1 ? { wh: num(d.wh, 0.05, 1, 1) } : {}),     // the Warden's health share (L1); none: fresh
    };
  } catch (e) { return d && d.salvaged ? null : salvage(d); }
}
// Where each sleeper stands (src/persuade.js sleepersWord): words that fit the pattern, one per slot, kept as written.
// Written here rather than imported, so that reading a save never needs the game's people loaded.
const SLEEPER = /^[0-9a-z][0-3][0-9a-z]{3}[0-9a-f][0-7][0-9][0-9a-k][0-9a-z]{2}[0-3]$/;
export function cleanSleepers(s) {
  const seen = new Set();
  return s.slice(0, 600).split(' ').filter(w => SLEEPER.test(w) && !seen.has(w[0]) && seen.add(w[0])).slice(0, 36).join(' ');
}
// The start of the step it was on, and nothing else: better than starting the whole story again. Built only from
// values already checked, and read once: a salvage that cannot be read is no save at all.
function salvage(d) {
  const stage = d && typeof d === 'object' ? int(d.stage, -1, 7, NaN) : NaN;
  if (!(stage >= 0 && stage <= 6)) return null;
  let story = {};
  try { story = storyFlags(d.story); } catch (e) { story = {}; }
  return clean({ v: VERSION, stage, t: num(d.t, 0, 1e7, 0), goal: int(d.goal, 1, 6, 6), rank: stage >= 6 ? 6 : stage === 5 ? 5 : 0, act: stage >= 5 ? 3 : 1, story, salvaged: true });     // rank 6 is earned in the Warden fight
}

/* ---------- reading and writing ---------- */

// What is on disk: { save } when it can be continued, { bad: true } when something was there and could not be read.
export function peek() {
  const raw = readRaw();
  if (raw == null || raw === '') return { save: null, bad: false };
  let d;
  try { d = JSON.parse(raw); } catch (e) { return { save: null, bad: true }; }
  let save = null;
  try { save = clean(d); } catch (e) { save = null; }
  return { save, bad: !save };
}

let lastWrite = 0;
// A write that failed (a full disk, a private window): G.saveFail puts one quiet status on the HUD (saveStatus), and
// it is tried again after RETRY seconds of play, each wait longer than the last, until one lands and the status goes
// (Batch J: a failed autosave said nothing at all).
export const RETRY = [5, 10, 20, 40, 60];
export const SAVE_FAIL = 'Progress not saved';
let fails = 0, retryAt = Infinity;
export const saveStatus = () => (G.saveFail ? SAVE_FAIL : '');
// Write the story now. Returns whether it was kept (a private window or a full disk say no, and the game goes on).
export function writeNow(show = true) {
  if (held || !G.started || !G.player || (G.over && !G.over.win)) return false;
  let ok = false, tried = false;
  try {
    const d = disk();
    tried = !!d || !bare;                          // (outside a browser with no storage put in place: nothing to fail)
    if (d) { d.setItem(SAVE_KEY, JSON.stringify(capture())); ok = true; }
  } catch (e) { ok = false; }
  due = -1; lastWrite = G.t;
  if (ok) { if (show) G.savedAt = G.t; G.saveFail = false; fails = 0; retryAt = Infinity; }      // the HUD shows SAVED for a moment
  else if (tried) { G.saveFail = true; retryAt = G.t + RETRY[Math.min(fails, RETRY.length - 1)]; fails++; }
  return ok;
}
// hold: nothing more is written in this visit (the page is about to go back to the title).
let held = false;
export function forget(hold = false) { held = held || hold; try { disk()?.removeItem(SAVE_KEY); } catch (e) { /* nothing to forget */ } title.save = null; title.bad = false; }

// A checkpoint is asked for when something in the story happens, and written a moment later, so that several things
// happening together (someone out, a rank, an act) make one write. Never while she is down or between worlds.
let due = -1;
export function checkpoint() { if (G.started && !G.over) due = 1.2; }
export function updateCheckpoint(dt) {
  if (G.over && !G.over.told) { G.over.told = true; track('ending_reached', { win: !!G.over.win, ending: String(G.over.title || '').slice(0, 40), min: minutes() }); }
  if (G.over && G.over.win && !G.over.marked) { G.over.marked = true; markDone(G.over.title); }
  if (!G.started || G.over) return;
  if (due >= 0) {
    if (G.fade || G.player?.ko > 0) return;
    due -= dt;
    if (due < 0) writeNow(true);
  } else if (G.saveFail) { if (G.t >= retryAt && !G.fade && !(G.player?.ko > 0)) writeNow(true); }     // the last write failed: try again, backing off
  else if (G.t - lastWrite > 60) writeNow(false);  // once a minute anyway, quietly, so the play time stays honest
}

// Leaving the page (another tab, the phone locked, the tab closed): write at once, whatever is going on.
let wired = false;
export function initCheckpoint() {
  if (wired || typeof addEventListener !== 'function') return;
  wired = true;
  const flush = () => { if (G.started && !G.over) writeNow(false); };
  addEventListener('pagehide', flush);
  try { document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }); } catch (e) { /* no document */ }
  // Ask once, quietly, for the save not to be cleared when the browser tidies up (Safari forgets sites after a week).
  try { const r = navigator.storage?.persist?.(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not offered */ }
}

// Quit to title from the pause (Batch E): the story is written now, nothing more is written in this visit, and the
// page goes back to the title, where Continue picks it up. Returns whether the save was kept.
// A save that could not be written (a private window, a full disk) does not reload: the caller stays in the pause and
// says so, and nothing is held, so leaving the page still tries to write.
export function quitToTitle(reload = () => location.reload()) {
  const ok = writeNow(false);
  if (!ok) return false;
  held = true;
  try { reload(); } catch (e) { /* not in a page */ }
  return true;
}

// An ending reached (a win) is remembered apart from the save, so the title can say so even after a new story:
// { n: how many times, last: the ending's title, at }. Kept under its own key; Delete saved progress keeps it too.
export const DONE_KEY = 'bt.done';
export function markDone(name) {
  const was = doneInfo();
  try { disk()?.setItem(DONE_KEY, JSON.stringify({ n: (was?.n || 0) + 1, last: String(name || '').slice(0, 60), at: Date.now() })); } catch (e) { /* not kept */ }
}
export function doneInfo() {
  try {
    const d = JSON.parse(disk()?.getItem(DONE_KEY) || 'null');
    if (!d || typeof d !== 'object') return null;
    const n = int(d.n, 0, 1e6, 0);
    return n > 0 ? { n, last: typeof d.last === 'string' ? d.last.slice(0, 60) : '' } : null;
  } catch (e) { return null; }
}

/* ---------- the title screen's choice ---------- */

// sel: 0 the first row, 1 the second. confirm: New game was chosen and is being asked about. ask: a new story is about
// to start, and the last question is how to learn it (lessons-design §3.5): mode is the answer, 'teach' or 'prove'.
export const title = { save: null, bad: false, sel: 0, confirm: false, read: false, ask: false, mode: 'teach', done: null };
export function readTitle() {
  const { save, bad } = peek();
  Object.assign(title, { save, bad, sel: 0, confirm: false, read: true, ask: false, mode: 'teach', done: doneInfo() });
  return title;
}
export const hasChoice = () => !!title.save || title.ask;
// Where the save is, in words: the step, and how long has been played.
export function whereText(s = title.save) {
  if (!s) return '';
  const m = Math.floor(s.t / 60), time = m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.max(1, m)} min`;
  const step = STEPS[s.stage] + (s.stage === 4 ? ` · ${freedWords(s.freed, s.goal)}` : '');
  return `${step}  ·  ${time} played`;
}
// The title's mark for a story finished: "COMPLETED · <ending>", and how many times past the first.
export function doneText(d = title.done) {
  if (!d) return '';
  return '✓  COMPLETED' + (d.last ? '  ·  ' + d.last.toUpperCase() : '') + (d.n > 1 ? `  ·  ${d.n} TIMES` : '');
}
// The rows as they stand: what each says, and what it does ('continue', 'new', 'ask', 'back').
export function titleRows() {
  if (title.ask) return [{ ...ASK.teach, go: 'teach' }, { ...ASK.prove, go: 'prove' }];
  if (!title.save) return [{ name: 'LOG IN', go: 'new' }];
  if (title.confirm) return [
    { name: 'START OVER', note: 'Start a new story? Your saved progress will be lost', go: 'new', danger: true },
    { name: 'KEEP MY SAVE', go: 'back' },
  ];
  return [{ name: 'CONTINUE', note: whereText(), go: 'continue' }, { name: 'NEW GAME', go: 'ask' }];
}
// A row was chosen (by key, pad, mouse or finger). Returns 'continue' or 'new' when the game should start.
export function chooseRow(i) {
  const r = titleRows()[i];
  if (!r) return null;
  if (r.go === 'ask') { title.confirm = true; title.sel = 1; return null; }        // the marker starts on the safe answer
  if (r.go === 'back') { title.confirm = false; title.sel = 1; return null; }
  // A new story: one more question first, how to learn it (Teach me is the default and the first row).
  if (r.go === 'new') { title.ask = true; title.confirm = false; title.sel = 0; return null; }
  if (r.go === 'teach' || r.go === 'prove') { title.mode = r.go; title.ask = false; return 'new'; }
  return r.go;
}
// A tap or click on a row is kept here until the game loop next looks.
let picked = null;
export const pickRow = i => { picked = i; };
export function takePicked() { const i = picked; picked = null; return i; }

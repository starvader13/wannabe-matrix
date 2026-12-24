// Story checkpoints (src/checkpoint.js): reading back what was written, old and broken saves, storage that refuses,
// the debounce, the write on leaving the page, and the title's Continue / New game choice.
// The round trip at every step of the real story is in tests/story.smoke.mjs, and resuming from each in resume.smoke.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// A storage that can be told to fail.
const mem = new Map();
const fail = { get: false, set: false };
const store = {
  getItem: k => { if (fail.get) throw new Error('SecurityError'); return mem.has(k) ? mem.get(k) : null; },
  setItem: (k, v) => { if (fail.set) throw new Error('QuotaExceededError'); mem.set(k, String(v)); },
  removeItem: k => { if (fail.set) throw new Error('SecurityError'); mem.delete(k); },
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
const heard = {};
globalThis.addEventListener = (name, f) => { (heard[name] ||= []).push(f); };
let hidden = false;
globalThis.document = { addEventListener: (name, f) => { (heard['doc:' + name] ||= []).push(f); }, get hidden() { return hidden; } };

const { G } = await import('../src/state.js');
const CP = await import('../src/checkpoint.js');
const { SAVE_KEY, VERSION, clean, peek, capture, writeNow, forget, checkpoint, updateCheckpoint, initCheckpoint, MIGRATE, title, readTitle, titleRows, chooseRow, whereText, hasChoice } = CP;

// Just enough of a game for capture() to read.
function game(over = {}) {
  mem.clear(); fail.get = fail.set = false;
  Object.assign(G, { started: true, over: null, fade: null, t: 754, stage: 4, goal: 6, dreamed: true, rank: 2, act: 2, strikes: 1, usherKills: 5,
    clues: ['clock', 'hungry'], residents: [], freed: [{ id: 'r4', role: 'fighter' }, { id: 'r9', role: 'lookout' }], tips: { windup: true, late: false },
    arc: { counts: 1, runs: 1, clean: 1, splinters: 1, keeper: 0, done: new Set([1, 2]), queue: ['run'] }, savedAt: undefined }, over);
  G.player = { coins: 17, shifts: 2, plays: 1, ko: 0 };
  G.op.slack = 44; G.op.auto = true;
}
const good = () => clean(JSON.parse(JSON.stringify(capture())));

test('what is written reads back as the same story, and stays small', () => {
  game();
  const s = capture(), back = good();
  assert.equal(s.v, VERSION); assert.equal(typeof s.build, 'string');
  for (const k of ['stage', 'goal', 'dreamed', 'rank', 'act', 'strikes', 'kills', 't', 'clues', 'wren', 'arc', 'tips']) assert.deepEqual(back[k], s[k], k);
  // Who walked out is one short string on disk (three characters each), the same list once read back.
  assert.equal(typeof s.freed, 'string'); assert.equal(s.freed, '042091');
  assert.deepEqual(back.freed, [{ id: 'r4', role: 'fighter' }, { id: 'r9', role: 'lookout' }]);
  assert.deepEqual(back.tips, ['windup'], 'only the tips already given');
  assert.deepEqual(back.arc.done, [1, 2]);
  assert.ok(JSON.stringify(s).length < 1500);
});

test('every field is checked on the way back in: out-of-range numbers are held in range, junk is dropped', () => {
  game();
  const d = JSON.parse(JSON.stringify(capture()));
  Object.assign(d, { rank: 99, act: -4, goal: 'six', t: -5, clues: ['clock', 7, { x: 1 }, 'x'.repeat(200)] });
  // An older save's list of who walked out, with junk in it; and the compact string, with junk in it.
  d.freed = [{ id: 'r4', role: 'fighter' }, { id: 'r9', role: 'lookout' }, { id: '../../etc', role: 'fighter' }, null, { id: 'r2' }];
  assert.deepEqual(clean({ ...d, freed: '042!!092zz' }).freed.map(f => f.id), ['r4', 'r9']);
  d.wren.coins = Infinity; d.arc.queue = ['run', 'explode']; d.op.slack = 1e9;
  const c = clean(d);
  assert.equal(c.rank, 6); assert.equal(c.act, 1); assert.equal(c.goal, 6); assert.equal(c.t, 0);
  assert.deepEqual(c.clues, ['clock']);
  assert.deepEqual(c.freed.map(f => f.id), ['r4', 'r9']);
  assert.equal(c.wren.coins, 10); assert.deepEqual(c.arc.queue, ['run']); assert.equal(c.op.slack, 200);
  assert.equal(clean(null), null); assert.equal(clean([1, 2]), null); assert.equal(clean('stage 4'), null);
  assert.equal(clean({ v: VERSION }), null, 'no step at all: nothing to continue');
  assert.equal(clean({ v: VERSION, stage: 'four' }), null);
});

test('an old save is brought forward a version at a time; one that cannot be goes back to the start of its step', () => {
  game();
  // A made-up version 0 that called the step "chapter": a migration renames it.
  MIGRATE[0] = d => ({ ...d, v: 1, stage: d.chapter });
  try {
    const c = clean({ chapter: 3, t: 100, rank: 0, freed: [] });
    assert.equal(c.stage, 3); assert.equal(c.v, VERSION);
    // A migration that throws: the step is salvaged, nothing else.
    MIGRATE[0] = () => { throw new Error('bad'); };
    const s = clean({ stage: 5, t: 900, freed: [{ id: 'r1', role: 'fighter' }], clues: ['clock'] });
    assert.equal(s.stage, 5); assert.deepEqual(s.freed, []); assert.equal(s.rank, 5, 'the Warden is not fought without the powers (rank 6 is earned in the fight)');
    assert.equal(s.t, 900);
  } finally { delete MIGRATE[0]; }
  // A save from a newer game than this one: its step is still honoured.
  const n = clean({ v: VERSION + 3, stage: 2, t: 50, whatever: {} });
  assert.equal(n.stage, 2); assert.equal(n.dreamed, true);
  // No version and no migration: salvaged the same way, never a crash.
  assert.equal(clean({ stage: 1 }).stage, 1);
  assert.equal(clean({ v: VERSION + 1, stage: 42 }), null);
});

test('broken text on disk is reported, not continued, and never throws', () => {
  game();
  assert.deepEqual(peek(), { save: null, bad: false }, 'nothing kept');
  mem.set(SAVE_KEY, '{"v":1,"stage":'); assert.deepEqual(peek(), { save: null, bad: true });
  mem.set(SAVE_KEY, '"hello"'); assert.deepEqual(peek(), { save: null, bad: true });
  mem.set(SAVE_KEY, 'null'); assert.deepEqual(peek(), { save: null, bad: true });
  readTitle(); assert.equal(hasChoice(), false); assert.equal(title.bad, true);
  assert.deepEqual(titleRows().map(r => r.name), ['LOG IN'], 'a broken save: the plain title, with a note');
  writeNow(); assert.ok(peek().save, 'the next checkpoint replaces it');
});

test('a private window or a full disk: nothing is kept, and the game goes on', () => {
  game();
  fail.set = true;
  assert.equal(writeNow(), false); assert.equal(G.savedAt, undefined, 'no SAVED shown for a save that did not happen');
  assert.doesNotThrow(() => forget());
  fail.set = false; fail.get = true;
  assert.deepEqual(peek(), { save: null, bad: false }); assert.doesNotThrow(() => readTitle());
  fail.get = false;
  // No storage at all.
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
  try { assert.equal(writeNow(), false); assert.deepEqual(peek(), { save: null, bad: false }); }
  finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store }); }
});

test('checkpoints wait a moment, make one write, show SAVED, and never write while she is down or between worlds', () => {
  game();
  checkpoint(); checkpoint();
  updateCheckpoint(0.5); assert.equal(mem.size, 0, 'not yet');
  G.player.ko = 2; updateCheckpoint(2); assert.equal(mem.size, 0, 'not while knocked down');
  G.player.ko = 0; G.fade = { t: 0 }; updateCheckpoint(2); assert.equal(mem.size, 0, 'not between worlds');
  G.fade = null; updateCheckpoint(0.5); assert.equal(mem.size, 0);
  updateCheckpoint(0.3); assert.equal(mem.size, 1, 'written'); assert.equal(G.savedAt, G.t, 'SAVED shows');
  // A quiet minute's save keeps the play time fresh, without the word.
  G.savedAt = undefined; G.t += 61; updateCheckpoint(0.1); assert.equal(peek().save.t, G.t); assert.equal(G.savedAt, undefined);
  // Not before the game starts, not after a loss.
  mem.clear(); G.started = false; assert.equal(writeNow(), false); G.started = true;
  G.over = { win: false }; assert.equal(writeNow(), false); checkpoint(); updateCheckpoint(5); assert.equal(mem.size, 0); G.over = null;
});

test('leaving the page writes at once, and asks once for the save to be kept', () => {
  game();
  let asked = 0;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: { persist: () => { asked++; return Promise.resolve(true); } } } });
  initCheckpoint(); initCheckpoint();
  assert.equal(asked, 1);
  hidden = true; heard['doc:visibilitychange'].forEach(f => f()); hidden = false;
  assert.equal(peek().save.stage, 4, 'hidden: written');
  mem.clear(); G.stage = 5; heard.pagehide.forEach(f => f());
  assert.equal(peek().save.stage, 5, 'pagehide: written');
  assert.equal(G.savedAt, undefined, 'quietly');
});

test('the title: Continue first, saying where; New game asks first, and the safe answer is the default', () => {
  game(); G.stage = 4; writeNow();
  readTitle();
  assert.ok(hasChoice());
  assert.deepEqual(titleRows().map(r => r.name), ['CONTINUE', 'NEW GAME']);
  assert.equal(title.sel, 0, 'Continue is the one Enter takes');
  assert.match(titleRows()[0].note, /^Waking the district · 1 of 6 freed · 1 other {2}· {2}12 min played$/);   // Batch B: the six named, others beside them
  assert.equal(chooseRow(1), null, 'New game does not start anything yet');
  assert.ok(title.confirm); assert.equal(title.sel, 1, 'the marker is on Keep my save');
  assert.deepEqual(titleRows().map(r => r.name), ['START OVER', 'KEEP MY SAVE']);
  assert.equal(chooseRow(1), null); assert.ok(!title.confirm, 'kept');
  assert.equal(chooseRow(0), 'continue');
  // Start over asks one more thing first (Batch D-1): Teach me as I go (first, the default) or I've played.
  chooseRow(1); assert.equal(chooseRow(0), null); assert.ok(title.ask && hasChoice());
  assert.deepEqual(titleRows().map(r => r.go), ['teach', 'prove']); assert.equal(title.sel, 0);
  assert.equal(chooseRow(1), 'new'); assert.equal(title.mode, 'prove'); assert.ok(!title.ask);
  assert.equal(chooseRow(5), null);
  assert.equal(whereText({ stage: 6, t: 3725, freed: [], goal: 6 }), "Control's cabinet  ·  1 h 2 min played");
  assert.equal(whereText({ stage: 0, t: 5, freed: [], goal: 6 }), 'Four ten  ·  1 min played');
  forget(); assert.equal(hasChoice(), false); assert.equal(mem.size, 0);
  // Held: nothing more is written in this visit.
  forget(true); assert.equal(writeNow(), false);
});

test('the real title screen, worked from the keys: keep the save, then continue into the step it was on', () => {
  // main.js in its own process (tools/anim/scene.mjs), with a checkpoint at step 4 already on disk.
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('./helpers/title_run.mjs', import.meta.url))], { stdio: 'pipe' }).toString();
  assert.match(out, /ok$/m, out);
});

test('the story smoke can be carried on from every checkpoint it passes, each in a fresh city', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('./resume.smoke.mjs', import.meta.url))], { stdio: 'pipe', env: { ...process.env, SEED: '3' } }).toString();
  assert.match(out, /^resume 5: .*the ending reached$/m);
  assert.match(out, /ok\n?$/, out);
});

test('a save with objects where numbers belong never crashes the title screen, and is read back or refused cleanly', () => {
  game();
  // From the review: an object that cannot be turned into a number, as the step or as the goal.
  for (const raw of ['{"v":1,"stage":{"toString":null}}', '{"v":1,"stage":4,"goal":{"toString":null}}', '{"v":1,"stage":{"valueOf":null},"t":{"toString":null}}',
    '{"v":0,"stage":{"toString":null}}', '{"v":1,"stage":4,"t":{"toString":null},"wren":{"coins":{"toString":null}},"arc":{"done":[{"toString":null}]}}']) {
    mem.set(SAVE_KEY, raw);
    let r;
    assert.doesNotThrow(() => { r = peek(); }, raw);
    assert.doesNotThrow(() => readTitle(), raw);
    if (r.save) { assert.equal(r.save.stage, 4); assert.equal(r.save.goal, 6); assert.equal(r.save.t, 0); }
    else assert.equal(r.bad, true);
  }
  assert.equal(clean({ v: 1, stage: '4' }).stage, 4, 'a plain numeric string still reads');
  mem.clear();
});

test('the goal is the six: a save asking for more (or for nonsense) is held to six; a shorter test goal is kept', () => {
  game();
  const d = JSON.parse(JSON.stringify(capture()));
  assert.equal(clean({ ...d, goal: 30 }).goal, 6);
  assert.equal(clean({ ...d, goal: 7 }).goal, 6);
  assert.equal(clean({ ...d, goal: 3 }).goal, 3);
});

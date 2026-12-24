// Carry on from every checkpoint of the story smoke, each in a fresh city: node tests/resume.smoke.mjs
// It plays tests/story.smoke.mjs once (SEED=n, default 7) keeping its checkpoints, then for each one starts a new
// process on another roll of the dice, resumes from it, checks the story is where it was, and plays the step on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SEED = Number(process.env.SEED || 7) | 0;
const self = fileURLToPath(import.meta.url);

if (!process.env.CHILD) {
  const dir = mkdtempSync(join(tmpdir(), 'bt-resume-')), file = join(dir, 'snaps.json');
  try {
    execFileSync(process.execPath, [join(self, '../story.smoke.mjs')], { env: { ...process.env, SEED: String(SEED), SNAPS: file }, stdio: 'pipe' });
    const snaps = JSON.parse(readFileSync(file, 'utf8'));
    for (const name of Object.keys(snaps)) {
      let out;
      try { out = execFileSync(process.execPath, [self], { env: { ...process.env, CHILD: name, SNAPS: file, SEED: String(SEED * 31 + name.length + 5) }, stdio: 'pipe' }).toString().trim(); }
      catch (err) { console.log(`resume ${name} FAILED\n` + String(err.stderr || err).trim()); process.exit(1); }
      console.log(out.split('\n').pop());
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log('ok');
  process.exit(0);
}

/* ---------- one checkpoint, in a fresh city ---------- */

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = SEED;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const errors = [];
console.error = (...a) => { errors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); };

const name = process.env.CHILD, snap = JSON.parse(readFileSync(process.env.SNAPS, 'utf8'))[name];
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, live } = await import(S + 'combat.js');
const { updateShots } = await import(S + 'guns.js');
const { initStory, updateStory, tickFade } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { hall, initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { dist } = await import(S + 'util.js');
const { clean, capture, SAVE_KEY, peek } = await import(S + 'checkpoint.js');
const { seatOf } = await import(S + 'climax.js');
const { readSleeper, flow } = await import(S + 'persuade.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
// As the title's Continue does it: read from storage, then resume.
mem.set(SAVE_KEY, JSON.stringify(snap));
const { save } = peek();
assert(save, 'the checkpoint is offered');
G.on.resume(save); G.started = true;
const p = G.player;

function frame(dt = 1 / 30) {
  G.t += dt;
  tickFade(dt);
  if (G.hitstop > 0) { G.hitstop -= dt; return; }
  if (G.over) { endFrame(); return; }
  if (G.dialog) updateDialog();
  else {
    const wdt = dt;
    if (G.realm === 'sim') { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
    for (const r of G.residents) { if (r.dying) { r.dying += wdt; if (r.dying >= 1) r.alive = false; continue; } ag.updateResident(r, wdt); physics(r, wdt); }
    for (const u of G.ushers) { ag.updateGuard(u, wdt); physics(u, wdt); }
    if (G.registrar) { ag.updateKeeper(G.registrar, wdt); physics(G.registrar, wdt); if (!G.registrar.alive) G.registrar = null; }
    updateShots(wdt); ag.updateTally(wdt); updateStory(dt);
    G.residents = G.residents.filter(r => r.alive); G.ushers = G.ushers.filter(u => u.alive); G.ents = G.ents.filter(e => e.alive);
  }
  for (const e of G.ents) if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) throw new Error('NaN position on ' + e.id);
  endFrame();
}
const until = (cond, secs, each) => { for (let i = 0; i < secs * 30 && !cond(); i++) { if (each) each(i); frame(); } return !!cond(); };
const press = code => pressed.add(code);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const readScenes = () => { while (G.dialog && !G.dialog.options) { const d = G.dialog; G.dialog = null; if (d.onEnd) d.onEnd(); } };
const fed = () => G.feed.map(f => f.text).join(' | ');
function fight(target, i) {
  readScenes(); p.hp = Math.max(p.hp, 60);
  if (!target || !live(target)) return;
  if (dist(p, target) > 44) put(p, { x: target.x + 22, y: target.y });
  if (i % 4 === 0) press('KeyJ');
}

/* ---------- the story is where it was ---------- */

assert.equal(G.stage, snap.stage, 'the step');
assert.deepEqual(G.freed.map(r => r.id), snap.freed.map(f => f.id), 'who is out');
assert.deepEqual(G.freed.map(r => r.role), snap.freed.map(f => f.role), 'and their jobs at the camp');
assert(G.freed.every(r => !G.residents.includes(r)), 'nobody who is out is still on the street');
assert.equal(G.rank, snap.rank); assert.equal(G.act, snap.act); assert.equal(p.coins, snap.wren.coins);
assert.deepEqual(G.clues, snap.clues); assert.equal(G.dreamed, snap.dreamed);
assert.deepEqual(G.story, snap.story || {}, 'the story flags (choices, Max, the six, the climax) come back as saved');
assert.equal(p.hp, p.maxHp, 'full health'); assert(!G.ushers.length, 'nothing is after her');
assert.equal(G.realm, snap.stage === 2 ? 'real' : 'sim', 'the Hall for step 2, the street otherwise');
if (G.realm === 'sim') assert(world.walkPx(p.x, p.y), 'she stands somewhere she can stand');
// The checkpoint written now is the same story.
const again = clean(JSON.parse(JSON.stringify(capture())));
for (const k of ['stage', 'freed', 'rank', 'act', 'clues', 'dreamed', 'goal']) assert.deepEqual(again[k], snap[k], k + ' is written back unchanged');
// Every sleeper's convince state (doubt, marks, holds tried, patience, trust, what holds them) as it was saved.
assert.equal(typeof snap.sl, 'string', 'the checkpoint keeps the sleepers');
assert.equal(again.sl, snap.sl, 'every sleeper comes back where they were: ' + again.sl + ' vs ' + snap.sl);
for (const w of snap.sl ? snap.sl.split(' ') : []) {
  const s = readSleeper(w), a = G.byId.get('r' + s.slot);
  assert(a && a.doubt === s.doubt && !!a.argued === s.flags.argued && !!a.shown === s.flags.shown && a.patience === s.patience && a.hold === s.hold, 'r' + s.slot + ' as saved');
}

/* ---------- and it plays on ---------- */

let note = '';
if (G.stage === 0) {
  if (snap.clues.length >= 4) { assert(until(() => G.stage === 1, 10), 'enough noticed: the street stutters'); note = 'stuttered'; }
} else if (G.stage === 1) {
  if (G.dreamed) {
    assert(!G.oda.hidden, 'Ruth is by the lamp');
    put(p, { x: G.oda.x + 20, y: G.oda.y }); frame();
    assert.equal(G.hint && G.hint.kind, 'oda'); press('KeyE'); frame();
    // The choice at the tower: read through, then push the minute hand.
    for (let i = 0; i < 14 && !(G.dialog.options && G.dialog.idx === G.dialog.pages.length - 1); i++) { press('KeyE'); frame(); }
    press('Digit' + (1 + G.dialog.options.findIndex(o => /Push the hand/.test(o.label)))); frame(); readScenes();
    assert(until(() => G.stage === 2, 5), 'Ruth takes her out'); note = 'Ruth took her out';
  } else note = 'the seam is waiting';
} else if (G.stage === 2) {
  hall.grace = 99;
  if (!G.story.toldHall) {                         // the cot waits for Charon's speech at the lamp
    put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); frame(); press('KeyE'); frame(); readScenes();
    assert(G.story.toldHall, 'Ruth has told her');
  }
  put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame();
  assert.equal(G.hint && G.hint.kind, 'cot'); press('KeyE'); frame();
  assert(until(() => G.stage === 3 && G.realm === 'sim', 5), 'back in, and Ruth\'s lesson'); note = 'back in from the Hall';
} else if (G.stage === 3) {
  assert(until(() => G.ushers.length > 0, 5), 'the Watcher is sent again');
  assert(until(() => G.stage === 4, 60, i => fight(G.ushers.find(u => live(u) && !u.leaving), i)), 'and beaten');
  note = 'the Watcher beaten';
} else if (G.stage === 4) {
  assert(G.op.unlocked, "Max's console is open");
  if (G.freed.length) assert(until(() => G.freed.every(r => r.standIn), 3), 'stand-ins walk the street for everyone out');
  assert(!/stand-in where/.test(fed()), 'quietly');
  // Until she has met Argus at his console, nobody after the first is woken (src/hall.js argusDue).
  // (Batch E: one clause, the most urgent goal winning: a wake waiting, or anything further along, before the meeting.)
  if (G.freed.length && !G.story.metArgus) { frame(); assert(flow().step >= 2 || /Someone at the console wants to meet you/.test(G.objective), G.objective); }
  until(() => false, 10, () => { readScenes(); p.hp = p.maxHp; });
  assert.equal(G.stage, 4); assert.equal(G.freed.length, snap.freed.length);
  note = `freed ${G.freed.length}/${G.goal}, loom running`;
} else if (G.stage === 5) {
  const K = G.registrar;
  assert(K && K.alive, 'the Warden walks in again');
  // The Filing again (unless it already happened before the save): {focus} in its hand, then hold his hand.
  assert(until(() => G.stage === 6, 120, i => {
    const f = G.filing;
    if (f && f.phase === 'held') { if (f.open && i % 3 === 0) press('KeyQ'); return; }
    if (K.kneel) { readScenes(); if (dist(p, K) > 40) put(p, { x: K.x + 22, y: K.y }); if (!p.channel) press('KeyE'); return; }
    K.hp = Math.min(K.hp, 40); fight(K, i);
  }), 'and comes apart');
  assert.equal(G.rank, 6, 'rank 6 is earned in the fight');
  note = 'the Warden beaten';
}
if (G.stage === 6) {
  G.ushers.forEach(u => { u.leaving = true; }); readScenes(); G.dialog = null;
  // Four eleven: sit with Adrian at his table, then he walks out on his own.
  const sol = G.residents.find(r => r.kin && live(r) && !r.out);
  if (sol) {
    const seat = seatOf(sol);
    assert(until(() => dist(sol, seat) < 40, 40, readScenes), 'Adrian goes back to his table');
    for (const r of G.residents) if (r !== sol && dist(r, sol) < 70) put(r, r.home.door);
    put(p, { x: sol.x, y: sol.y + 22 });
    assert(until(() => G.hint && G.hint.kind === 'sit', 3, () => put(p, { x: sol.x, y: sol.y + 22 })), 'the prompt at his table');
    press('KeyE');
    assert(until(() => sol.dazed, 20, readScenes), 'the clock moves, and he wakes');
    const t2 = world.plaza.tower;
    put(sol, { x: t2.x - 58, y: t2.y + 30 }); put(p, { x: t2.x - 58, y: t2.y + 50 });
    assert(until(() => sol.out, 15, readScenes), 'and walks out');
    note = 'four eleven';
  }
  const tower = world.plaza.tower, ex = { x: tower.x - 58, y: tower.y };
  for (const r of G.residents) if (dist(r, ex) < 120) put(r, r.home.door);           // clear the way out
  G.oda.hidden = true; G.hitstop = 0;
  until(() => G.hint && G.hint.kind === 'exit', 2, () => put(p, ex));
  assert.equal(G.hint && G.hint.kind, 'exit', JSON.stringify({ d: dist(p, ex), stage: G.stage, roof: p.roof, auto: p.auto, ko: p.ko, x: p.x, ex }));  press('KeyE');
  assert(until(() => G.realm === 'real', 6, () => { readScenes(); p.hp = p.maxHp; }), 'logged out');
  put(hall.me, { x: hall.cabinet.x, y: hall.cabinet.y + 55 }); hall.grace = 99; frame();
  assert.equal(G.hint && G.hint.kind, 'cabinet'); press('KeyE'); frame();
  for (let i = 0; i < 14 && G.dialog && !(G.dialog.options && G.dialog.idx === G.dialog.pages.length - 1); i++) { press('KeyE'); frame(); }
  const i = G.dialog.options.findIndex(o => /Pull the breaker/.test(o.label)); press('Digit' + (i + 1)); frame();
  readScenes(); frame();                                                   // Lethe's last word
  assert(G.over && G.over.win, 'the ending'); note += (note ? ', ' : '') + 'the ending reached';
}
assert.deepEqual(errors, [], 'nothing was written to console.error');
console.log(`resume ${name}: stage ${snap.stage} · freed ${snap.freed.length} · ${note || 'as it was'}`);

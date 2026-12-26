// The one hack list (owner, 2026-12-24: "share one list"). Iris and Max share one numbered list of hacks
// (src/hacks.js ORDER): the same number is the same hack whether Iris asks Max for it from the street or Max fires it
// from his feed. His scripts hear her key as "on call n" with that same number and can add to the answer, never swap
// it. Locked hacks read locked on both sides; the pad and touch map each number the same way on both sides; Max's
// offer moved off 4 (to Y, D-pad down held) because 4 is now a hack; old saves of his shipped scripts load.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const W = await import(S + 'weft_host.js');
const B = await import(S + 'weft_book.js');
const D = await import(S + 'deep.js');
const H = await import(S + 'hacks.js');
const tk = await import(S + 'tick.js');
const { PROMPTS } = await import(S + 'prompts.js');
const fs = await import('node:fs/promises');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01);
const p = G.player;
const open = (x, y) => world.walkPx(x - 10, y - 10) && world.walkPx(x + 10, y - 10) && world.walkPx(x - 10, y + 10) && world.walkPx(x + 10, y + 10);

function reset() {
  G.stage = 4; G.act = 1; G.realm = 'sim'; G.control = 'wren'; G.watch = null; G.scramble = 0; G.dialog = null; G.registrar = null;
  G.op.unlocked = true; G.op.auto = true; G.op.down = 0; G.op.slack = 100; G.op.slackMax = 100;
  D.deep.trace = 0; D.deep.shut = 0; G.heat.clear(); M.forgetAll();
  for (const u of G.ushers) u.alive = false;
  G.ushers = []; G.arc.runs = 0; G.story.metArgus = false; G.feed.length = 0; G.tickLine = null; G.t += 5;
  Object.assign(p, { away: false, hidden: false, roof: false, ko: 0, hp: p.maxHp });
  H.initHacks();
}
// Iris on open ground a short walk from the nearest camera.
function byCamera() {
  for (const cm of H.CAMS) for (let a = 0; a < 6.28; a += 0.3) {
    const x = cm.x + Math.cos(a) * 120, y = cm.y + Math.sin(a) * 120;
    if (open(x, y)) { p.x = x; p.y = y; return cm; }
  }
  throw new Error('no camera with open ground near it');
}
// Only this script running in Max's slots (the rest cut).
function only(src) {
  for (let i = 0; i < W.operator.slots.length; i++) W.cutSlot(i);
  if (src) { const r = W.installSlot(0, src); assert.equal(r.ok, true, JSON.stringify(r.error)); }
}

test('one list: number n is the same hack, the same name and the same key on both sides', () => {
  assert.deepEqual(H.ORDER.map(id => H.HACKS[id].n), [1, 2, 3, 4, 5, 6], 'the list is numbered in its own order');
  for (let n = 1; n <= 6; n++) {
    const id = H.hackAt(n), row = H.hackRows()[n - 1];
    assert.equal(row.id, id); assert.equal(row.n, n); assert.equal(row.label, H.HACKS[id].label);
    assert.ok(row.short && H.HACKS[id].label.endsWith(row.short), id + ': its short name is the end of its full one');
    // Her key and his key, on the keys and on a pad, are one key.
    assert.ok(PROMPTS['ask' + n], 'ask' + n); assert.ok(PROMPTS['hack' + n], 'hack' + n);
    assert.equal(PROMPTS['ask' + n][0], String(n)); assert.equal(PROMPTS['hack' + n][0], String(n));
    assert.equal(PROMPTS['ask' + n][1], PROMPTS['hack' + n][1], 'pad: hack ' + n + ' is one button on both sides');
  }
  assert.equal(PROMPTS.ask[0], PROMPTS.hacks[0]); assert.equal(PROMPTS.ask[1], PROMPTS.hacks[1]);
  assert.notEqual(PROMPTS.offer[0], '4', 'his offer is not on a number: 4 is a hack');
});

test('Iris pressing n starts the very hack Max starts with n on his feed', () => {
  reset();
  G.act = 3; G.story.metArgus = true;                         // everything unlocked
  for (let n = 1; n <= 6; n++) {
    G.hacks.up = null; G.op.slack = 100;
    const ask = tk.askMax(n);
    assert.equal(ask.id, H.hackAt(n), 'her ' + n);
    if (!ask.no) assert.equal(G.hacks.up.id, H.hackAt(n), 'and it is what is uploading');
  }
  // Her camera: the one by her, uploading, with nothing to warn about.
  reset(); const cm = byCamera(); G.feed.length = 0;
  const ask = tk.askMax(1);
  assert.equal(ask.no, null, 'a camera in reach: done');
  assert.equal(G.hacks.up.id, 'cam'); assert.equal(G.hacks.up.tg, cm);
  assert.ok(!G.feed.some(f => f.tone === 'warn'), 'no warning when the hack itself answered');
  for (let i = 0; i < 40; i++) { G.t += 1 / 30; H.updateHacks(1 / 30); }
  assert.ok(cm.frozen > 0, 'and the camera is looped when it lands');
  // His feed: Digit1 on the same camera is the same hack.
  reset(); const cm2 = byCamera();
  G.control = 'tick'; G.realm = 'real'; assert.ok(H.openFeed()); G.watch.x = cm2.x; G.watch.y = cm2.y;
  pressed.add('Digit1'); H.updateHacks(1 / 30); endFrame();
  assert.equal(G.hacks.up?.id, 'cam', 'his 1 is the camera too'); assert.equal(G.hacks.up.tg, cm2);
  G.watch = null; G.control = 'wren'; G.realm = 'sim';
});

test('his scripts hear her key with the same number, and add to the hack', () => {
  reset(); byCamera();
  const heard = [];
  only('on call n: !say "heard " + n end');
  G.story.metArgus = true; G.act = 3;
  for (const n of [1, 4, 6]) { G.t += 1; tk.askMax(n); W.updateOperator(0.1); }
  for (const f of G.feed) { const m = /heard (\d)/.exec(f.text); if (m) heard.push(+m[1]); }
  assert.deepEqual(heard.sort(), [1, 4, 6], 'on call n is the number on the list');
  // A script adds a freeze to hack 1: both happen.
  reset(); byCamera(); G.hold = 0;
  only('on call n:\n  if n = 1: !hold 2 end\nend');
  tk.askMax(1);
  assert.equal(G.hacks.up?.id, 'cam', 'the hack'); assert.ok(G.hold > 1.5, 'and what the script adds');
  G.hold = 0; W.startLoom();
});

test('a key nothing answered says why, once; a hack refused but answered by a script is only a line from him', () => {
  reset(); only(null);
  G.feed.length = 0;
  tk.askMax(2);                                                // the door, locked in the first act
  assert.match(G.feed.map(f => f.text).join(' | '), /2 OPEN DOOR unlocks after your first rescue\./);
  assert.equal(G.feed.filter(f => f.tone === 'warn').length, 1, 'one warning');
  // The camera cooling: what the script adds still comes, and he says why the camera did not.
  reset(); byCamera(); only('on call n:\n  if n = 1: !hold 2 end\nend');
  G.hacks.cool.cam = 5; G.hold = 0;
  tk.askMax(1);
  assert.ok(!G.feed.some(f => f.tone === 'warn'), 'a script answered: no warning');
  assert.ok(G.hold > 1.5); assert.match(G.tickLine?.text || '', /FREEZE CAMERA: cooling/, 'he says why the camera was not done');
  G.hold = 0; W.startLoom();
});

// Review of the hack list (2026-12-24), M1: a locked hack is locked all through.
test('a locked hack gets nothing from his scripts, and says so', () => {
  reset(); only('on call n:\n  if n = 2: !hold 2 end\nend');
  G.hold = 0; const slack = G.op.slack;
  tk.askMax(2);
  assert.equal(G.hold, 0, 'no freeze added to a locked door'); assert.equal(G.op.slack, slack, 'nothing spent');
  assert.match(G.feed.map(f => f.text).join(' | '), /2 OPEN DOOR unlocks /);
  W.startLoom();
});

// M1: tapping a cooling key cannot chain freezes: what a script adds rests as long as the hack cools.
test('taps on a cooling key do not chain what his scripts add', () => {
  reset(); byCamera(); only('on call n:\n  if n = 1: !hold 2 end\nend');
  let holds = 0;
  tk.askMax(1); if (G.hold > 0) holds++;                      // the camera, and the freeze added to it
  G.hacks.up = null; G.hacks.cool.cam = H.HACKS.cam.cool;      // landed: the camera cools
  for (let i = 0; i < 4; i++) { G.t += 1; G.hold = 0; tk.askMax(1); if (G.hold > 0) holds++; }
  assert.equal(holds, 1, 'one freeze in five taps inside the camera\'s cooldown');
  G.t += H.HACKS.cam.cool; G.hold = 0; G.op.slack = 100; G.hacks.cool.cam = 0; tk.askMax(1);
  assert.ok(G.hold > 0, 'once it has cooled, the next tap adds it again');
  G.hold = 0; W.startLoom();
});

// L1: only commands that did something count as an answer; a line said or a refused command is not one.
test('a script that only talks, or is refused, has not answered: she is told why', () => {
  for (const src of ['on call n: !say "on it" end', 'on call n:\n  if n = 1: !hold 9 end\nend']) {
    reset(); only(src);
    G.hacks.cool.cam = 5; G.op.slack = 30;                       // the camera cooling; a 9 s hold wants 54
    tk.askMax(1);
    assert.match(G.feed.filter(f => f.tone === 'warn').map(f => f.text).join(' | '), /1 FREEZE CAMERA: cooling/, src);
  }
  assert.ok(!B.READY.some(r => r.id === 'lean'), 'no shipped script that only talks');
  W.startLoom();
});

// L2: his line about a hold on her key counts the hack's price too.
test('hurt: he names the key with a hold only when he can pay for the hack and the hold', () => {
  reset(); byCamera(); only('on call n:\n  if n = 1: !hold 3 end\nend');
  W.updateOperator(0.01); G.tick.names = null;
  const u = { kind: 'usher', id: 'ux', alive: true, x: p.x + 300, y: p.y, target: p, atk: { phase: 'idle' }, leaving: false };
  G.ushers = [u]; p.hp = 20;
  G.op.slack = 30; G.tick.said.delete('low'); G.tickLine = null; tk.updateTick(0);
  assert.doesNotMatch(G.tickLine?.text || '', /leaking/, '30 is not 20 for the camera and 18 for the hold');
  G.op.slack = 60; G.tick.said.delete('low'); G.tickLine = null; tk.updateTick(0);
  assert.match(G.tickLine?.text || '', /leaking/);
  G.ushers = []; p.hp = p.maxHp; W.startLoom();
});

test('locked reads locked on both sides: her list, his feed, her pills, his pills', async () => {
  reset();
  const rows = H.hackRows();
  assert.deepEqual(rows.map(r => r.state === 'locked'), [false, true, true, true, true, true], 'the first act: only the camera');
  for (const r of rows) {
    const hers = tk.askMax(r.n), his = H.refusal(r.id, null);
    G.hacks.up = null; G.op.slack = 100; for (const k in G.hacks.cool) G.hacks.cool[k] = 0;
    assert.equal(/^not yet/.test(hers.no || ''), r.state === 'locked', r.id + ': her side');
    assert.equal(/^not yet/.test(his || ''), r.state === 'locked', r.id + ': his side');
  }
  G.story.metArgus = true; G.act = 2;
  assert.deepEqual(H.hackRows().map(r => r.state === 'locked'), [false, false, true, false, false, false], 'act 2, Max met: all but traffic');
  // The touch pills: hers (unfolded from his button) and his (on the feed) dim the same ones.
  const src = await fs.readFile(new URL('../src/touch.js', import.meta.url), 'utf8');
  assert.ok(/button\('ask' \+ r\.n[\s\S]{0,200}code: 'Digit' \+ r\.n/.test(src) && /button\('hack' \+ r\.n[\s\S]{0,200}code: 'Digit' \+ r\.n/.test(src), 'both sides press Digit n');
});

test('the pad: the D-pad is the list on the street and on his feed alike; the offer is down held', async () => {
  const src = await fs.readFile(new URL('../src/pad.js', import.meta.url), 'utf8');
  assert.match(src, /LIST = \{ DL: \{ tap: 'Digit2', hold: 'Digit5' \}, DR: \{ tap: 'Digit3', hold: 'Digit6' \} \}/);
  assert.match(src, /DD: \{ tap: 'Digit4', hold: 'KeyY' \}/);
  assert.match(src, /ctx === 'feed' && LIST\[name\]/, 'the feed holds the same two');
});

test('her number keys go 1 to 6, and the offer is Y', async () => {
  const pl = await fs.readFile(new URL('../src/player.js', import.meta.url), 'utf8');
  assert.match(pl, /for \(let n = 1; n <= 6; n\+\+\) if \(hit\('Digit' \+ n\)\) emit\('ask', n\)/);
  // The bus: an 'ask' reaches Max once his line is wired.
  reset(); byCamera(); tk.updateTick(0);
  emit('ask', 1); assert.equal(G.hacks.up?.id, 'cam', "emit('ask', 1) asks for the camera");
  // The offer: Y takes it, 4 does not.
  reset(); p.hp = 30;
  G.tick.offer = { id: 'patch', label: 'PATCH YOU UP', cost: 15, until: G.t + 9, o: { when: () => true, does: q => { q.hp += 30; return 'ok'; } } };
  pressed.add('Digit4'); tk.updateTick(0); endFrame();
  assert.ok(G.tick.offer, '4 is a hack now, not the offer');
  pressed.add('KeyY'); tk.updateTick(0); endFrame();
  assert.equal(G.tick.offer, null); assert.equal(p.hp, 60);
});

test("old saves: Max's shipped call scripts come back as their new versions; the player's own are kept as written", () => {
  const old = `~ slot 2: Iris asks from inside with keys 1 2 3
on call n:
  if n = 1: !hold 6 end
  if n = 2: !blind 30 end
  if n = 3: !door 60 end
end
`, mine = 'on call n:\n  if n = 1: !hold 9 end\nend\n';
  assert.equal(B.renewed(old), B.STARTERS[1]);
  // L4: the starter from before the cast was renamed, and the lean calls (now no script at all).
  assert.equal(B.renewed(old.replace('Iris asks', 'Wren asks')), B.STARTERS[1]);
  assert.equal(B.renewed('~ lean calls: less of each, for less\non call n:\n  if n = 1: !hold 3 end\n  if n = 2: !blind 12 end\n  if n = 3: !door 30 end\nend\n'), '');
  assert.equal(B.renewed(mine), mine);
  mem.set('bt.weft.v1', JSON.stringify({ slots: [B.STARTERS[0], old, mine], woven: [B.STARTERS[0], old, mine], done: [] }));
  W.initOperator({ hall: {}, sfx() {} });
  assert.equal(W.operator.slots[1].src, B.STARTERS[1], 'the old starter is the new one');
  assert.equal(W.operator.slots[2].src, mine, 'what the player wrote is untouched');
  W.startLoom();
  assert.equal(W.operator.slots[1].woven, B.STARTERS[1]);
  for (const r of B.READY) assert.equal(B.renewed(r.src), r.src, r.id + ' is current');
  mem.delete('bt.weft.v1');
});

test('the field notes, the console and the HUD read the list, not copies of it', async () => {
  const read = f => fs.readFile(new URL('../src/' + f, import.meta.url), 'utf8');
  const [ref, con, ins] = await Promise.all([read('ui/reference.js'), read('console.js'), read('ui/instruments.js')]);
  assert.ok(/row\('mask'/.test(ref) && /row\('exit'/.test(ref), 'the notes list all six');
  assert.ok(/for \(const r of hackRows\(\)\)/.test(con), "the console's briefing lists the six");
  assert.ok(/hackRows\(\)/.test(ins) && !/callNames/.test(ins), "her HUD's list is the hack list");
  assert.match(B.WORDS['on call n'], /1 to 6/);
});

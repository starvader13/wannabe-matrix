// Batch B, the UI half (2026-12-24): the quiet screen and its More HUD info switch, one colour language for the
// markers (and the legend in the field notes), Max's hacks 5 and 6 and the Q/R cycle, Tab's reasons, Max introducing
// himself once, patience that never reads 3/2, the speaker's line under the right name, camp chatter, the Focus
// banner, the street objective in the Hall, the call from off screen, Esc that pauses, the phone at 667x375, the
// ending's last page, one meaning of "freed", the Watchers' banner, and the DOOR OUT range (tests/escort.test.mjs).
// Each test here fails on the code before Batch B.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, feed } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame, useDevice, escOnce, ESC_SAME, device } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, switchControl } = await import(S + 'story.js');
const { initHall, chatterPair } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const W = await import(S + 'weft_host.js');
const H = await import(S + 'hacks.js');
const pe = await import(S + 'persuade.js');
const SP = await import(S + 'script/spine.js');
const R = await import(S + 'script/rescues.js');
const { PROMPTS } = await import(S + 'prompts.js');
const { setSetting, getSetting, forgetSettings, SETTINGS } = await import(S + 'settings.js');
const { drawHUD } = await import(S + 'ui.js');
const I = await import(S + 'ui/instruments.js');
const F = await import(S + 'ui/field.js');
const { dialog, ending } = await import(S + 'ui/screens.js');
const { notesFor, LEGEND } = await import(S + 'ui/reference.js');
const { escPause, openPause } = await import(S + 'ui/menu.js');
const { whereText } = await import(S + 'checkpoint.js');
const { CUE_LIFE } = await import(S + 'ui/layers.js');
const { Nm, Up } = await import(S + 'names.js');
const { RED } = await import(S + 'ui/paint.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01);
const p = G.player;
const open = (x, y) => world.walkPx(x - 10, y - 10) && world.walkPx(x + 10, y - 10) && world.walkPx(x - 10, y + 10) && world.walkPx(x + 10, y + 10);
const spot = (() => { for (let y = 300; y < world.PH - 300; y += 32) for (let x = 300; x < world.PW - 300; x += 32) if ([[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => open(x + dx, y + dy))) return { x, y }; })();

// A canvas that draws nothing, keeps the scale and translation it is given, and writes down every word and colour.
function recorder() {
  const st = [{ a: 1, x: 0, y: 0 }], said = [], fills = [];
  const top = () => st[st.length - 1];
  const o = {
    said, fills, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px sans', textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (st.length === 0) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { const t = top(); t.a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; },
    rotate() {}, setTransform() {}, resetTransform() {}, setLineDash() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() {}, clip() {}, quadraticCurveTo() {}, bezierCurveTo() {}, strokeRect() {}, drawImage() {}, strokeText() {}, clearRect() {},
    fill() { fills.push({ color: o.fillStyle, alpha: o.globalAlpha }); }, fillRect() { fills.push({ color: o.fillStyle, alpha: o.globalAlpha }); },
    fillText(s, x, y) { const t = top(); if (o.globalAlpha > 0.05) said.push({ s: String(s), x: t.x + x * t.a, y: t.y + y * t.a, color: o.fillStyle }); },
    measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => null, getImageData: () => ({ data: [] }), putImageData() {},
  };
  return o;
}
const words = r => r.said.map(t => t.s).join(' | ');

function street() {
  G.stage = 4; G.act = 1; G.rank = 2; G.realm = 'sim'; G.control = 'wren'; G.watch = null; G.dialog = null; G.help = false; G.menu = null; G.over = null; G.code = false;
  G.registrar = null; G.stand = null; G.fade = null; G.banner = null; G.won = false; G.hint = null; G.tallyLine = null; G.tickLine = null; G.thought = null; G.voice = null;
  G.raid = null; G.hold = 0; G.scramble = 0; G.tempExit = 0; G.marks = []; G.feed.length = 0; G.is3d = true; G.campGoal = ''; G.slow = false; G.ts = 1; G.bt = 0; G.nope = null;
  G.op.unlocked = true; G.op.down = 0; G.op.slack = 100; G.op.auto = true; G.tick = null; G.swapCd = 0; G.switchPrompt = false; G.tips = { switched: true }; (G.story ??= {}).maxNamed = true;
  G.freed.length = 0; G.woken = 0; G.goal = 6; G.objective = 'Convince someone, wake them, defend them, and walk them to the clock tower  (0 of 6 freed)';
  for (const u of G.ushers) { if (u.host) u.host.away = false; u.alive = false; }
  G.ushers = []; G.ents = G.ents.filter(e => e.alive && e.kind !== 'usher' && e.kind !== 'registrar');
  Object.assign(p, { x: spot.x, y: spot.y, hp: p.maxHp, focus: 100, focusOn: false, perfectT: 0, away: false, auto: false, ko: 0, channel: null, roof: false, coins: 7, body: 100, stun: 0, dodge: null, charging: false });
  p.atk.phase = 'idle';
  for (const r of G.residents) { r.away = false; r.x = 40; r.y = 40; r.dazed = false; r.steady = false; r.follow = false; }
  G.heat.clear();
  G.toScreen = (x, y, h = 0) => ({ x: (x - p.x) * 1.2 + 720, y: (y - p.y) * 0.6 + 450 - h * 40, behind: false });
  useDevice('keys'); mem.clear(); forgetSettings();
}
// The HUD drawn for a while (it fades), returning the last frame's words.
function hud(frames = 40, w = 1440, h = 900) {
  let r;
  for (let i = 0; i < frames; i++) { G.t += 1 / 30; r = recorder(); G.dpr = 1; drawHUD(r, w, h, null); }
  return r;
}

/* ---------- 1. the quiet screen ---------- */

test('the quiet screen: a calm street shows the objective and little else; More HUD info brings every count back', () => {
  street();
  const r = hud();
  const all = words(r);
  assert.match(all, /Convince someone/, 'the objective is there');
  for (const gone of [/coins/, /Control power/, /YOUR OPERATOR/, /CAMP/, /IRIS HALE/, /HEALTH/, /FOCUS/, /↑ NORTH/, /04:10 PM/, /Inside the game/, /CONVINCE/, /take his offer/]) {
    assert.doesNotMatch(all, gone, 'not on the quiet screen: ' + gone);
  }
  assert.ok(r.said.length <= 6, 'a handful of words on screen, not ' + r.said.length + ': ' + all);
  setSetting('hudMore', true);
  const more = words(hud());
  for (const back of [/coins/, /YOUR OPERATOR/, /IRIS HALE/, /HEALTH/, /FOCUS/, /↑ NORTH/, /CONVINCE/]) assert.match(more, back, 'More HUD info: ' + back);
  setSetting('hudMore', false);
});

test('the quiet screen: health and Focus come up in a fight, when hurt, and go again; the objective stays one line', () => {
  street();
  hud();
  p.hp = p.maxHp - 20;                                   // a blow lands
  assert.match(words(hud(20)), /HEALTH|IRIS/, 'hurt a moment ago: her state shows');
  G.t += 10; p.hp = p.maxHp - 20;
  assert.doesNotMatch(words(hud(60)), /HEALTH/, 'a while later at most of her health: gone again');
  p.hp = p.maxHp * 0.3;
  assert.match(words(hud(20)), /HEALTH|IRIS/, 'low: it stays');
  p.hp = p.maxHp;
  // A long objective: never more than two rows on the quiet screen.
  G.objective = 'Walk Cass to the clock tower · Someone at the console wants to meet you: log out at the tower, when you can, and he will show you what he built for the walk out  (1 of 6 freed)';
  const r = recorder(), rows = I.objectiveRows(r, G.objective, 300, 16);
  assert.ok(rows.length <= 2 && /…\s*\(1 of 6 freed\)$/.test(rows[1]), rows.join(' / '));      // cut in the middle: the count stays
  assert.ok(I.objectiveRows(r, G.objective, 300, 16, true).length > 2, 'More HUD info: all of it');
});

test('the quiet screen: counts show for a few seconds when they change, not standing; the feed keeps to two lines', () => {
  street();
  hud();
  p.coins += 5;
  assert.match(words(hud(5)), /coins/, 'coins just changed: shown');
  assert.doesNotMatch(words(hud(30 * (I.QUIET.countsHold + 1))), /coins/, 'then gone');
  for (let i = 0; i < 5; i++) feed('Line number ' + i, 'good');
  const lines = hud(3).said.filter(t => /^Line number/.test(t.s));
  assert.ok(lines.length <= I.QUIET.feedRows, 'at most two feed lines: ' + lines.length);
});

test('the keys along the foot of the screen: only while they are being taught, on a roof, or with More HUD info', () => {
  street();
  assert.doesNotMatch(words(hud(3)), /Dodge|Ask/, 'stage 4, quiet: no key list');
  G.stage = 2; G.objective = '';
  assert.match(words(hud(3)), /Dodge|Run/, 'still learning: the keys');
  street(); setSetting('hudMore', true);
  assert.match(words(hud(3)), /Dodge/, 'More HUD info: the keys');
  setSetting('hudMore', false);
});

test('Settings › Game has More HUD info, off by default', () => {
  forgetSettings(); mem.clear();
  assert.ok(SETTINGS.includes('hudMore'));
  assert.equal(getSetting('hudMore'), false);
});

/* ---------- 2. the markers ---------- */

test('one colour language: on the map, nobody awake and lost is red, nor is Iris; only the named target is pinned', () => {
  street();
  const r0 = G.residents.find(r => !r.authored && !r.bot && r.alive);
  Object.assign(r0, { x: p.x + 50, y: p.y, dazed: true, steady: false });
  const six = G.residents.filter(r => r.authored);
  six.forEach((r, i) => { r.x = p.x + 100 + i * 40; r.y = p.y + 40; r.awake = false; r.dazed = false; });
  const fl = { step: 1, who: six[0], left: 0 };
  const r = recorder();
  F.field(r, 1440, 900, 1, I.advance(G.t, true), fl);
  const before = r.fills.length;
  F.map(r, 1440, 900, null, { real: false, touch: false, compact: false, combat: false }, 1, null);
  const reds = r.fills.slice(before).filter(f => f.color === RED);
  assert.equal(reds.length, 0, 'no red on a quiet map with no danger: ' + reds.length);
  const greens = r.fills.slice(before).filter(f => f.color === F.GOAL);
  assert.equal(greens.length, 1, 'one target pinned, in green: ' + greens.length);
  r0.dazed = false;
});

test('markers are capped: one way out, marks over the target only, the defence count in the objective not over heads', () => {
  street();
  const a = G.residents.find(r => !r.authored && !r.bot && r.alive);
  Object.assign(a, { x: p.x + 20, y: p.y, dazed: true, steady: true, follow: true, stay: false, hidden: 0, alive: true, r: a.r || 9.5 });
  G.tempExit = 30; G.exitDoor = { x: p.x + 200, y: p.y + 60, t: 30, who: a };
  const sleepers = G.residents.filter(r => !r.authored && !r.bot && r !== a && r.alive).slice(0, 6);
  sleepers.forEach((r, i) => { r.x = p.x - 100 + i * 30; r.y = p.y - 60; r.doubt = 1; r.awake = false; r.dazed = false; });
  const r = recorder();
  F.field(r, 1440, 900, 1, I.advance(G.t, true), { step: 4, who: a, left: 0 });
  const ways = r.said.filter(t => /EXIT|DOOR OUT|FRONT DOOR/.test(t.s));
  assert.ok(ways.length <= 1, 'the nearest way out only: ' + ways.map(t => t.s).join(', '));
  setSetting('hudMore', true);
  const m = recorder();
  F.field(m, 1440, 900, 1, I.advance(G.t, true), { step: 4, who: a, left: 0 });
  assert.ok(m.said.filter(t => /EXIT|DOOR OUT|FRONT DOOR/.test(t.s)).length >= 2, 'More HUD info: every way out');
  setSetting('hudMore', false);
  G.tempExit = 0; G.exitDoor = null; a.dazed = a.steady = a.follow = false;
  sleepers.forEach(r => { r.doubt = 0; });
});

test('the field notes carry the colour legend, and the four colours in it', () => {
  street();
  const all = notesFor(0).flat().map(r => r.join(' ')).join('\n');
  assert.match(all, /WHAT THE COLOURS MEAN/);
  for (const c of ['Green', 'Red', 'Gold', 'White']) assert.ok(LEGEND.some(r => r[0] === c), c);
  assert.match(LEGEND.find(r => r[0] === 'Red')[1], /only danger/);
  assert.match(all, /More HUD info/);
});

/* ---------- 11. calling for you, off camera ---------- */

test('"calling for you" shows at the edge of the screen when the walker is off camera, or behind it', () => {
  street();
  const a = G.residents.find(r => !r.authored && !r.bot && r.alive);
  Object.assign(a, { x: p.x + 900, y: p.y, dazed: true, steady: true, follow: true, stay: false, hidden: 0, lostT: 1, alive: true });
  G.toScreen = (x, y, h = 0) => ({ x: (x - p.x) * 1.2 + 720, y: (y - p.y) * 0.6 + 450 - h * 40, behind: x > p.x + 400 });     // behind the camera
  const r = recorder();
  F.field(r, 1440, 900, 1, I.advance(G.t, true), { step: 4, who: a, left: 0 });
  const call = r.said.find(t => /calling for you/.test(t.s));
  assert.ok(call, 'the call is on screen: ' + words(r));
  assert.ok(call.x > 0 && call.x < 1440 && call.y > 0 && call.y < 900, 'inside the frame');
  a.dazed = a.steady = a.follow = false;
});

/* ---------- 4. Max's hacks 5 and 6, and Q/R ---------- */

test('hacks 5 and 6 have keys on every device: no raw {hack5} on the feed', () => {
  for (const r of H.hackRows()) assert.ok(PROMPTS['hack' + r.n], 'hack' + r.n);
  assert.equal(PROMPTS.hack5.length, 3); assert.equal(PROMPTS.hack6.length, 3);
});

test('Q and R step past a walker (MASK) to the next target instead of sticking on it', () => {
  street(); H.initHacks();
  G.story.metArgus = true; G.act = 3;
  const a = G.residents.find(r => !r.authored && !r.bot && r.alive);
  Object.assign(a, { x: p.x + 20, y: p.y, dazed: true, steady: true, follow: true, alive: true, out: false, dying: false });
  G.control = 'tick'; G.realm = 'real';
  G.watch = { x: a.x, y: a.y, camX: a.x, camY: a.y, t0: 0, sel: null, pointer: false };
  const all = H.targetsInReach();
  assert.ok(all.some(t => t.kind === 'mask') && all.length >= 3, 'a walker and other targets in reach');
  const seen = new Set();
  for (let i = 0; i < all.length + 2; i++) { pressed.add('KeyR'); H.updateHacks(1 / 30); endFrame(); if (G.watch?.sel) seen.add(G.watch.sel.id); }
  assert.ok(seen.size >= 3, 'R walks through the targets: ' + [...seen].join(', '));
  G.watch = null; G.control = 'wren'; G.realm = 'sim'; a.dazed = a.steady = a.follow = false; G.story.metArgus = false;
});

/* ---------- 5. Tab's reasons, the first-time cue, a key nobody answers ---------- */

test('Tab refused: the reason is said under the objective, even for the ones the feed says nothing about', () => {
  street();
  p.climb = { t: 0 };
  switchControl();
  assert.equal(G.control, 'wren');
  assert.ok(I.nopeUp() && /land/.test(G.nope.text), 'mid-climb: ' + G.nope?.text);
  assert.match(words(hud(2)), /not now/);
  p.climb = null;
});

test('the first-time Max cue stops asking after a while', () => {
  street();
  G.switchPrompt = true; G.tips = {}; G.switchPromptAt = G.t;
  assert.match(words(hud(2)), /see your street/);
  G.t += CUE_LIFE + 1;
  assert.doesNotMatch(words(hud(2)), /see your street/);
  G.switchPrompt = false; G.tips = { switched: true };
});

test('a call key nothing answered says so, decided by what the scripts did, not by reading them', async () => {
  street();
  const { emit } = await import(S + 'state.js');
  G.op.auto = true; G.op.down = 0; G.op.slack = 100;
  const n = W.operator.slots.length;
  const only = src => { for (let i = 0; i < n; i++) W.cutSlot(i); const r = W.installSlot(0, src); assert.equal(r.ok, true, JSON.stringify(r.error)); };
  const call = k => { G.feed.length = 0; G.hold = 0; G.op.slack = 100; emit('call', k); return G.feed.some(f => /answers key/.test(f.text)); };
  only('on call n:\n  if n = 1: !hold 4 end\nend');
  assert.ok(call(2), 'key 2: the only handler ran and gave no command');
  assert.ok(!call(1), 'key 1 is answered');
  // The review's three: a comparison, a handler naming its key k, a catch-all.
  only('on call n:\n  if n > 1: !hold 3 end\nend'); assert.ok(!call(2), 'if n > 1');
  only('on call k:\n  if k = 2: !hold 3 end\nend'); assert.ok(!call(2), 'a handler variable named k');
  only('on call n: !hold 3 end'); assert.ok(!call(3), 'a catch-all');
  for (let i = 0; i < n; i++) W.cutSlot(i);
  assert.ok(call(1), 'no handler at all');
  W.startLoom();
});

/* ---------- 6. Max once, patience, the line under the name, chatter ---------- */

test('Max introduces himself once: never again on the radio after the first rescue, nor at the meeting', () => {
  assert.doesNotMatch(SP.ARGUS_RADIO, new RegExp(`I am ${Nm.max}`));
  assert.doesNotMatch(SP.ARGUS_MEET[0][1], new RegExp(`\\b${Nm.max}\\b`));
});

test('patience never reads over its limit, and the limit does not move with the mood', () => {
  const a = G.residents.find(r => !r.authored && !r.bot && r.alive && r.doubt !== undefined) || G.residents.find(r => !r.authored && !r.bot);
  a.trusted = true; a.patience = 3; a.rel.set('player', 10);       // trust won, then the mood fell under 30
  assert.equal(pe.maxPatience(a), 3, 'trusted for good: three');
  a.trusted = false; a.patience = 3;
  assert.equal(pe.maxPatience(a), 2);
  const elias = G.residents.find(r => r.authored === 'elias');
  assert.equal(pe.maxPatience(elias), 4, 'Elias: his own four');
  // The six named keep trust's extra point (their own number + 1), and the count still never goes over it.
  const named = G.residents.find(r => r.authored && r.authored !== 'elias');
  const base = pe.maxPatience({ ...named, trusted: false });
  named.trusted = true; assert.equal(pe.maxPatience(named), base + 1, named.authored + ': trust adds one');
  named.trusted = false;
  a.patience = 2;
});

test("the line under a speaker's name is only shown on that speaker's pages", () => {
  G.dialog = { speaker: 'Elias', speakers: ['Elias', 'Iris'], sub: 'asleep · patience 2/4', pages: ['I know what you are.', 'He is scared.'], idx: 1, options: null, onEnd: null };
  const r = recorder(); dialog(r, 1280, 720, false);
  assert.doesNotMatch(words(r), /patience/, 'not under IRIS');
  G.dialog.idx = 0; const r2 = recorder(); dialog(r2, 1280, 720, false);
  assert.match(words(r2), /patience/, 'under ELIAS');
  G.dialog = null;
});

test('camp chatter: nobody born out here (Ruth, Max) says the lines of someone who was asleep', () => {
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const pr = chatterPair([Nm.ruth, Nm.max, 'Leona'], [Nm.ruth, Nm.max], Math.random);
    assert.equal(pr[0], 'Leona'); n++;
  }
  assert.equal(chatterPair([Nm.ruth, Nm.max], [Nm.ruth, Nm.max]), null, 'nobody who was asleep: no chatter');
  assert.ok(n);
});

/* ---------- 8 and 9. the Focus banner, the Hall ---------- */

test('the Focus banner does not say hold: Q is a toggle on keys', () => {
  assert.doesNotMatch(SP.RANK_TEXT[1][1], /Hold \{focus\}/i);
});

test("the street's objective is not shown in the Hall", () => {
  street();
  G.realm = 'real';
  assert.doesNotMatch(I.goalText(), /Convince someone/);
  G.campGoal = 'Someone at cot 3 needs you'; assert.equal(I.goalText(), G.campGoal);
  G.campGoal = ''; G.stage = 6; G.objective = 'Log out.'; assert.equal(I.goalText(), 'Log out.', 'the Hall\'s own steps still show');
  street();
});

/* ---------- 7 and QA2. one meaning of "freed"; the Watchers' banner ---------- */

test('"freed" means the six named everywhere, and anyone else is shown beside it', () => {
  const list = [{ id: 'r1' }, { id: 'r17' }];
  assert.deepEqual(R.freedSplit(list, 6), { named: 1, others: 1, goal: 6 });
  assert.equal(R.freedWords(list, 6), '1 of 6 freed · 1 other');
  assert.equal(R.freedWords([{ id: 'r17' }], 3), '1 of 3 freed', 'a short game counts everyone');
  assert.equal(whereText({ stage: 4, t: 600, goal: 6, freed: [{ id: 'r40' }] }).split('  ·  ')[0], 'Waking the district · 0 of 6 freed · 1 other');
  // The HUD says the same: an unnamed person out is not "01" freed.
  street(); setSetting('hudMore', true);
  const leona = { id: 'r40', name: 'Leona', role: '' }; G.freed.push(leona); G.woken = 1;
  const all = words(hud(3));
  assert.match(all, /FREED {2}\/ {2}06 {2}· \+1/); assert.match(all, /\b00\b/);
  setSetting('hudMore', false); G.freed.length = 0; G.woken = 0;
});

test('the banner says the Watchers are gone only when none is still after her, and counts them right', () => {
  street();
  const a = G.residents.find(r => !r.authored && !r.bot && r.alive);
  assert.equal(pe.waveKicker({ n: 1 }, a), `THE ${Up.watcher} IS GONE`);
  assert.equal(pe.waveKicker({ n: 3 }, a), `THE ${Up.watchers} ARE GONE`);
  const u = ag.spawnGuard(p, { quiet: true }); u.target = p; u.spawnT = 0;
  assert.match(pe.waveKicker({ n: 3 }, a), /STILL ON YOU/);
  u.alive = false;
});

/* ---------- 16. Esc ---------- */

test('Esc on the street opens the pause menu (and lets the mouse go); playing Max it stays his way back', () => {
  street();
  let released = 0;
  globalThis.document = { pointerLockElement: {}, exitPointerLock() { released++; this.pointerLockElement = null; } };
  pressed.add('Escape');
  assert.ok(escPause(), 'paused'); assert.ok(G.help && G.menu?.screen === 'pause'); assert.equal(released, 1, 'the mouse let go');
  endFrame(); G.help = false; G.menu = null;
  G.control = 'tick'; pressed.add('Escape'); assert.ok(!escPause(), 'Max: not the pause'); endFrame(); G.control = 'wren';
  delete globalThis.document;
});

test('one Esc reaching the page twice (the key, and the capture it let go) is one press', () => {
  endFrame();
  const t = 1e6;
  assert.ok(escOnce('key', t)); endFrame();
  assert.ok(!escOnce('lock', t + 50), 'the capture let go for that key: the same press'); assert.ok(!pressed.has('Escape'));
  assert.ok(escOnce('key', t + 120), 'a quick second key press after the release is a new press (it closes the pause)'); endFrame();
  assert.ok(escOnce('lock', t + 3000)); assert.ok(escOnce('key', t + 3050), 'release first, then a key: two presses'); endFrame();
  assert.ok(escOnce('key', t + ESC_SAME + 4000), 'a new press later');
  endFrame();
  assert.ok(escOnce('key', t + 5000)); assert.ok(escOnce('key', t + 5100), 'two key presses are two presses'); endFrame();
});

/* ---------- 18. the ending's last page ---------- */

test("the ending's page button says FIRST PAGE on the last page, not NEXT PAGE", () => {
  G.over = { win: true, title: 'Done', lines: Array.from({ length: 30 }, (_, i) => 'A long paragraph of the ending, number ' + i + ', that keeps going for a while so the pages turn.'), page: 0 };
  const draw = () => { const r = recorder(); ending(r, 667, 375); return words(r); };
  const first = draw();
  assert.match(first, /NEXT PAGE/);
  const n = Number((first.match(/\d+ \/ (\d+)/) || [])[1]);
  assert.ok(n > 1, 'pages: ' + n);
  G.over.page = n - 1;
  const last = draw();
  assert.doesNotMatch(last, /NEXT PAGE/); assert.match(last, /FIRST PAGE/);
  G.over = null;
});

/* ---------- the full-flow QA's extras (2026-12-24) ---------- */

test('meeting Max is written to the save the moment it starts, not after the last page and a fade', async () => {
  const { SAVE_KEY } = await import(S + 'checkpoint.js');
  street(); G.story.metArgus = false; mem.delete(SAVE_KEY);
  G.on.meetArgus();
  assert.ok(G.dialog, 'the meeting is on');
  assert.equal(JSON.parse(mem.get(SAVE_KEY) || '{}').story?.metArgus, true, 'a reload mid-meeting keeps MASK and DOOR OUT');
  G.dialog = null;
});

test("the locked escort hacks speak to Max, who reads them: not 'once you have met Max'", () => {
  for (const id of ['mask', 'exit']) { assert.doesNotMatch(H.HACKS[id].from, /you have met/); assert.match(H.HACKS[id].from, new RegExp(Nm.iris)); }
});

test('in a fight E offers no errands: no meal, no game, no talk with Ruth; a way out still is', async () => {
  const { streetHint, fighting } = await import(S + 'story.js');
  const world2 = world;
  street(); G.stage = 3;
  const cafe = world2.buildings.find(b => b.type === 'cafe');
  Object.assign(p, { x: cafe.door.x, y: cafe.door.y + 4 });
  streetHint(); assert.equal(G.hint?.kind, 'place', 'calm: the café is offered');
  const u = ag.spawnGuard(p, { quiet: true }); u.x = p.x + 60; u.y = p.y; u.spawnT = 0;
  assert.ok(fighting());
  streetHint(); assert.notEqual(G.hint?.kind, 'place', 'not mid-fight');
  G.oda.hidden = false; G.oda.x = p.x + 20; G.oda.y = p.y; streetHint(); assert.notEqual(G.hint?.kind, 'oda', 'no talk with Ruth mid-fight');
  u.alive = false; G.ushers = []; G.ents = G.ents.filter(e => e.alive); G.oda.hidden = true;
  // And in the last steps (the Warden, the cabinet) the street's errands are over.
  G.stage = 6; Object.assign(p, { x: cafe.door.x, y: cafe.door.y + 4 }); streetHint(); assert.notEqual(G.hint?.kind, 'place', 'stage 6: no meal at the window table');
  G.stage = 4;
});

test("the Warden's bar tells where the fight is: it will not fall before the gap, and kneels for a hand", () => {
  street(); G.stage = 5; G.rank = 5; G.story.filed = false;
  const K = { hp: 300, maxHp: 320, kneel: false };
  assert.equal(I.wardenNote(K), '');
  K.hp = 1; assert.match(I.wardenNote(K), /FOCUS/);
  K.kneel = true; K.hp = 0; assert.match(I.wardenNote(K), /HOLD HIS HAND/);
  G.stage = 4; G.rank = 2;
});

test("Max's new hacks: one short line each, a few seconds apart; a Continue does not announce again what he already had", () => {
  street(); G.story.metArgus = true; G.act = 3;
  G.hacks.known.clear(); G.hacks.news = []; G.hacks.newsT = -1e9; G.hacks.told = false; G.feed.length = 0;
  H.updateHacks(0.01);
  // (Batch H: once one long row listing three hacks. Now one line, and the next only after NEWS_GAP seconds.)
  const said = () => G.feed.filter(f => /^New: /.test(f.text));
  assert.equal(said().length, 1, said().map(f => f.text).join(' / '));
  assert.doesNotMatch(said()[0].text, / and /);
  const t0 = G.t;
  G.t = t0 + H.NEWS_GAP - 0.5; H.updateHacks(0.01); assert.equal(said().length, 1, 'not yet');
  G.t = t0 + H.NEWS_GAP; H.updateHacks(0.01); assert.equal(said().length, 2, 'the next one, a moment later');
  // A Continue (resumeStory calls knowUnlocked), with a dialog up so game time stands still: still known, not news.
  G.hacks.known.clear(); G.hacks.news = []; G.feed.length = 0; G.dialog = { pages: ['x'], idx: 0 }; H.knowUnlocked();
  for (let i = 0; i < 5; i++) H.updateHacks(0.01);
  assert.equal(said().length, 0, 'after a Continue: known, not news');
  G.dialog = null;
  G.story.metArgus = false; G.act = 1;
});

test("Max's line on screen is not also a feed row at the same moment", async () => {
  const { tickSay } = await import(S + 'tick.js');
  const { latest, spoken } = await import(S + 'ui/notices.js');
  street(); G.op.down = 0;
  assert.ok(tickSay('One coming, south.', { log: true, dur: 5 }));
  assert.ok(spoken(G.feed[0]));
  assert.notEqual(latest(), G.feed[0]);
  assert.doesNotMatch(words(hud(2)).replace(/One coming, south\.(?! \|)/, ''), /Max: One coming/);
  G.t += 6; assert.ok(!spoken(G.feed[0]), 'kept in the feed for later');
  G.tickLine = null;
});

test("the Hall: Control's cabinet has no E on it before her father is out; Ruth is named at the lamp", async () => {
  const { hall, hallHint } = await import(S + 'hall.js');
  street(); G.realm = 'real'; G.stage = 6;
  const m = hall.me; m.x = hall.cabinet.x; m.y = hall.cabinet.y + 30;
  hallHint(m); assert.equal(G.hint?.kind, 'cabinetShut'); assert.doesNotMatch(G.hint.text, /^E /);
  const dad = G.residents.find(r => r.kin); G.freed.push(dad);
  hallHint(m); assert.equal(G.hint?.kind, 'cabinet');
  G.freed.length = 0;
  G.stage = 4; m.x = hall.camp.x; m.y = hall.camp.y + 20; G.doubt = null; hallHint(m);
  assert.doesNotMatch(G.hint?.text || '', /woman by the lamp/);
  G.realm = 'sim';
});

/* ---------- round 2 (2026-12-24): slots at the foot, marks over heads, the LOWs ---------- */

const { slots } = await import(S + 'ui/notices.js');
const apart = list => { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (a.y0 < b.y1 && b.y0 < a.y1) return `${a.who} ${Math.round(a.y0)}-${Math.round(a.y1)} meets ${b.who} ${Math.round(b.y0)}-${Math.round(b.y1)}`; } return ''; };

test("the foot of the screen is slots: Max's first-time cue, the teaching line and the subtitles never overlap", () => {
  street(); G.tips = {}; G.switchPrompt = true; G.switchPromptAt = G.t; G.feed.length = 0;
  // The teaching line alone, with the cue (the overlap in after_fight.png).
  const teach = () => { G.thought = { text: 'Its shoulder drew back. Dodge now: Space, just before it lands.', until: G.t + 30 }; };
  teach(); G.switchPromptAt = G.t; hud(2);
  assert.deepEqual(slots.map(s => s.who).sort(), ['cue', 'thought']);
  assert.equal(apart(slots), '');
  // Control's loudspeaker, Max on the radio and the cue: stacked, each in its own place.
  G.thought = null; G.switchPromptAt = G.t;
  G.tallyLine = { text: 'I have arranged an early finish for the West Side. Please head home. There is no need to ask for leave.', until: G.t + 30, who: 'LOUDSPEAKER' };
  G.tickLine = { text: 'It just put on Tobiah. South of you, and walking, and I do not like the look of it.', until: G.t + 30, t0: G.t };
  hud(2);
  // (Batch H: one voice at a time, desktop too. Max first; Control's line waits, keeping its time, then has its turn.)
  assert.ok(['max', 'cue'].every(k => slots.some(s => s.who === k)) && !slots.some(s => s.who === 'control'), slots.map(s => s.who).join());
  assert.equal(apart(slots), '');
  G.tickLine.until = G.t; G.t += 0.02; hud(2);
  assert.ok(['control', 'cue'].every(k => slots.some(s => s.who === k)), slots.map(s => s.who).join());
  assert.equal(apart(slots), '');
  G.tallyLine = null; G.tickLine = null; G.switchPrompt = false; G.tips = { switched: true };
});

test('marks over heads keep the colour language: only the goal on the quiet screen, and no cyan; numbers ride their owner', async () => {
  const { headMark, floatAt } = await import(S + 'marks.js');
  street();
  const [a, b] = G.residents.filter(r => !r.bot && !r.awake && !r.kin);
  a.doubt = 0; b.doubt = 0; a.cracked = b.cracked = false; G.markWho = a;
  assert.equal(headMark(a, false), 'goal'); assert.equal(headMark(b, false), null, 'a passer-by: nothing over the head');
  assert.equal(headMark(b, true), 'plain'); b.doubt = 3; assert.equal(headMark(b, false), 'goal', 'ready to wake');
  assert.equal(headMark({ bot: true }, false), null);
  const src = (await import('node:fs')).readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.slice(src.indexOf('const MARK = {'), src.indexOf('const MARK = {') + 400), /0x5abee1|color: CYAN/);
  const u = { x: 10, y: 10, kind: 'usher' };
  const f = { tone: 'dmg', owner: u, x: 0, y: 0 }; u.x = 300; assert.deepEqual(floatAt(f), { x: 300, y: 10 }, 'the number moves with who took the blow');
  assert.equal(floatAt({ tone: 'dmg', owner: p, x: 0, y: 0 }), null, 'no number over Iris');
  G.markWho = null; b.doubt = 0;
});

test('one wording for what holds a sleeper; no greyed "· · ·" option; the ending says the lamp line once', async () => {
  const { streetHint } = await import(S + 'story.js');
  const { ENDING_2 } = await import(S + 'script/climax.js');
  const { END_CAMP } = await import(S + 'script/camp.js');
  street();
  const a = G.residents.find(r => !r.bot && !r.awake && !r.kin && !r.authored);
  a.read = true; a.hold = 'fear'; a.doubt = 0; a.cracked = false; a.x = p.x + 20; a.y = p.y; a.moving = false;
  G.oda.hidden = true;
  streetHint();
  assert.equal(G.hint?.ref, a, JSON.stringify(G.hint?.text));
  assert.match(G.hint.text, /held by fear/); assert.doesNotMatch(G.hint.text, new RegExp('held by ' + Nm.control));
  G.stage = 1; pe.residentMenu(a);
  assert.ok(G.dialog && !G.dialog.options.some(o => /· · ·/.test(o.label)), 'no placeholder row');
  G.dialog = null; G.stage = 4;
  const lines = ENDING_2(false).lines.slice(); lines.splice(lines.length - 1, 0, END_CAMP.door.kee);
  assert.equal(lines.filter(l => /lamp/.test(l)).length, 1, lines.join(' / '));
  a.x = 40; a.y = 40; a.read = false;
});

test('a curfew starting where Iris is says so in one short banner; Settings names the tab keys readably', async () => {
  const { CURFEW_BANNER } = await import(S + 'script/civic.js');
  assert.match(CURFEW_BANNER.title('West Side'), /WEST SIDE .*CURFEW/);
  const src = (await import('node:fs')).readFileSync(new URL('../src/civic.js', import.meta.url), 'utf8');
  assert.match(src.slice(src.indexOf('function startCurfew')), /G\.banner = \{ kicker: W\.CURFEW_BANNER/);
  assert.ok(PROMPTS.tabs, 'a tabs key');
});

/* ---------- the independent review of the UI diff ---------- */

test("Q/R steps through Control's notices too (they have no id: the same objects every frame)", () => {
  const a = { x: 1, y: 1 }, b = { x: 2, y: 2 };
  assert.ok(H.same(a, a)); assert.ok(!H.same(a, b), 'two id-less notices are two');
  assert.ok(H.same({ id: 'x', kind: 'mask' }, { id: 'x', kind: 'mask' }), 'an escort target rebuilt with the same id');
});

test('the one-line objective is cut in the middle: the countdown or the freed count at the end stays', () => {
  const r = recorder();
  const rows = I.objectiveRows(r, 'Walk Yara all the way across the district to the clock tower and stay inside the ring · 23s', 300, 15, false, 1);
  assert.equal(rows.length, 1); assert.match(rows[0], /… · 23s$/);
  const f = I.objectiveRows(r, 'Still asleep: Cass, Nico, Ines, Bas, Elias, Mira · talk to them  (0 of 6 freed)', 300, 15, false, 1);
  assert.match(f[0], /…\s*\(0 of 6 freed\)$/);
});

test("the Hall's quiet footer keeps the camp's key; nothing drawn at the top returns 0", async () => {
  const { controls } = await import(S + 'ui/notices.js');
  street(); G.realm = 'real'; G.stage = 4; G.camp = G.camp || { members: [], queue: [] };
  const texts = [];
  const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), fillText: s => texts.push(String(s)) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
  controls(ctx, 1440, 900, { real: true, compact: false, touch: false, combat: false, fg: '#fff', dt: 0 });
  assert.ok(texts.some(t => /Camp/.test(t)), texts.join('|'));
  G.realm = 'sim';
  const src = (await import('node:fs')).readFileSync(new URL('../src/ui/instruments.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!objective && !step && !p\.auto && !boss && !active\) return nopeUp\(\) \? nopeLine\(c, X, 40, max, d\.fg\) : 0/);
});

test('the field notes and the settings name the tab the switch is really on', async () => {
  const fs = await import('node:fs');
  for (const f of ['ui/reference.js', 'settings.js', 'ui/instruments.js']) assert.doesNotMatch(fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), /Settings › Game\b.*More HUD|More HUD info \(Settings › Game\)/, f);
});

/* ---------- Chrome QA lows (2026-12-24, merged Batch B) ---------- */

test('DOOR OUT with no door in the band says it is too far for the walker, with the range', () => {
  street(); G.story.metArgus = true;
  const a = G.residents.find(r => !r.bot && !r.kin && !r.authored);
  Object.assign(a, { dazed: true, steady: true, alive: true, out: false, exitUsed: false, follow: true });
  // 260 px from the nearest door, far from the tower.
  const others = G.residents.filter(r => r !== a); for (const r of others) { r.dazed = false; r.steady = false; }
  // A spot whose nearest door is just past the band (the QA case: 260 px).
  const why = (() => { for (let y = 64; y < world.PH - 64; y += 24) for (let x = 64; x < world.PW - 64; x += 24) { a.x = x; a.y = y; const near = Math.min(...H.DOORS.map(o => Math.hypot(o.front.x - a.x, o.front.y - a.y))); if (near > H.EXIT_NEAR && near < H.EXIT_NEAR + 60 && H.exitOk(a)) return H.refusal('exit', null); } return null; })();
  assert.ok(why, 'found a spot');
  assert.match(why, new RegExp(`too far for ${a.name}`)); assert.match(why, /\d+ to \d+m/); assert.doesNotMatch(why, /nothing in reach/);
  a.dazed = a.steady = a.follow = false; G.story.metArgus = false;
});

test("a world label never sits on the top of the HUD (Tab's refusal under the objective)", () => {
  street(); G.nope = { text: 'Max: not now. You cannot hide with them this close.', t: G.t };
  hud(2);
  assert.ok(G.hudTop > 60, 'the top HUD reports how far down it drew: ' + G.hudTop);
  assert.ok(F.tagTop() >= G.hudTop + 20);
  G.nope = null;
});

test('the feed wraps balanced: no lone last word', () => {
  street(); G.feed.length = 0;
  feed('Someone set a tin down in the camp crate for the people who walked out', 'good');
  const r = hud(2), rows = r.said.filter(t => /tin|crate|walked|people/.test(t.s) && t.x > 1000).map(t => t.s);
  assert.ok(rows.length >= 2, rows.join(' | '));
  assert.ok(rows.at(-1).trim().split(/\s+/).length > 1, rows.join(' | '));
});

test('the H legend draws each colour word in its colour; no roof that way is not red', async () => {
  for (const [k, , , hue] of LEGEND.slice(1, 5)) assert.ok(Array.isArray(hue) && hue.length === 2, k);
  const src = (await import('node:fs')).readFileSync(new URL('../src/edges3d.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.match(/glowFor = \{[^}]*\}/)[0], /RED/);
  assert.doesNotMatch(src, /#e8442a/);
});

test('"Adrian stands beside you" only when he does', async () => {
  const { cabinetSub } = await import(S + 'climax.js');
  const { hall } = await import(S + 'hall.js');
  const L = await import(S + 'script/climax.js');
  street(); G.stage = 6; const dad = G.residents.find(r => r.kin); G.freed.push(dad);
  hall.me.x = hall.cabinet.x - 60; hall.me.y = hall.cabinet.y + 40; assert.equal(cabinetSub(), L.CABINET_SUB);
  hall.me.x = hall.cabinet.x + 900; assert.equal(cabinetSub(), L.CABINET_SUB_ALONE);
  G.freed.length = 0; G.stage = 4;
});

test('two easy followers show one "2 following" tag over Iris', () => {
  street();
  const [a, b] = G.residents.filter(r => !r.bot && !r.kin && !r.authored);
  for (const [r, dx] of [[a, -30], [b, 30]]) Object.assign(r, { x: p.x + dx, y: p.y + 25, dazed: true, steady: true, follow: true, stay: false, hidden: 0, alive: true, out: false, away: false, kx: 0, ky: 0 });
  G.hint = null;
  assert.match(words(hud(2)), /2 following/);
  for (const r of [a, b]) Object.assign(r, { dazed: false, steady: false, follow: false, x: 40, y: 40 });
});

test('QA d2e2: Ruth\'s gold THE WAY OUT and the green EXIT on the same spot are drawn once, not as two words', () => {
  street();
  const a = G.residents.find(r => !r.authored && !r.bot && r.alive);
  Object.assign(a, { x: p.x + 20, y: p.y, dazed: true, steady: true, follow: true, stay: false, hidden: 0, alive: true, r: a.r || 9.5 });
  const ex = pe.exitPoint();
  const r0 = recorder();
  F.field(r0, 1440, 900, 1, I.advance(G.t, true), { step: 4, who: a, left: 0 });
  assert.ok(r0.said.some(t => /EXIT/.test(t.s)), 'no lesson: the green EXIT');
  G.lessons.mark = { x: ex.x, y: ex.y, label: 'THE WAY OUT' };
  const r = recorder();
  F.field(r, 1440, 900, 1, I.advance(G.t, true), { step: 4, who: a, left: 0 });
  const words = r.said.map(t => t.s).filter(s => /EXIT|THE WAY OUT/.test(s));
  assert.ok(words.some(s => /THE WAY OUT/.test(s)), 'Ruth\'s gold mark: ' + words.join(', '));
  assert.ok(!words.some(s => /^EXIT/.test(s)), 'and not the green EXIT on top of it: ' + words.join(', '));
  G.lessons.mark = null; a.dazed = a.steady = a.follow = false;
});

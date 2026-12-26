// The three layers (src/switching.js): Iris in the City, Max on the line (the street feed), Max on his feet in the
// Hall. One key to Max (he sits down by himself), one way back from anywhere, what each layer shows, what happens to
// Iris meanwhile and the exploits that are closed, the story's gates, the first-time prompts, and the wipes that the
// Calm camera cuts. Keys, the pad (tests/pad.test.mjs has its buttons) and the touch screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame, useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, switchControl, updateStory } = await import(S + 'story.js');
const { initHall, hall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const { hunt, LOSE } = await import(S + 'mind/hunt.js');
const W = await import(S + 'weft_host.js');
const D = await import(S + 'deep.js');
const H = await import(S + 'hacks.js');
const SW = await import(S + 'switching.js');
const L = await import(S + 'ui/layers.js');
const { PROMPTS, GLYPH, keyed } = await import(S + 'prompts.js');
const { context } = await import(S + 'pad.js');
const { TIP_SWITCH } = await import(S + 'script/spine.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01);
const p = G.player;
const open = (x, y) => world.walkPx(x - 10, y - 10) && world.walkPx(x + 10, y - 10) && world.walkPx(x - 10, y + 10) && world.walkPx(x + 10, y + 10);
function spot() { for (const h of world.places.home) for (let a = 0; a < 6.28; a += 0.3) { const x = h.door.x + Math.cos(a) * 60, y = h.door.y + Math.sin(a) * 60; if (open(x, y)) return { x, y }; } throw new Error('nowhere'); }
const at = spot();

function reset() {
  G.stage = 4; G.act = 1; G.realm = 'sim'; G.control = 'wren'; G.watch = null; G.dialog = null; G.registrar = null; G.fade = null; G.over = null; G.code = false;
  G.op.unlocked = true; G.op.down = 0; G.op.slack = 100; G.op.carrying = false; G.op.x = 96; G.op.y = 770;
  G.swapCd = 0; G.swapHeat = 0; G.heatHold = 0; G.swapFx = null; G.swapFlash = -99; G.calm = false; G.codeT = -9; G.menuT = -9; G.help = false; G.menu = null; G.padLost = false; G.irisWarn = -99; G.irisNear = Infinity;
  G.story = { ...(G.story || {}), metArgus: false }; G.freed.length = 0; G.tips = {}; G.switchPrompt = false; G.switchAge = 0; G.tickLine = null;
  G.t += 30;                                         // (each case a while after the last: Max does not repeat a line inside 25 s)
  G.heat.clear(); M.forgetAll(); D.deep.trace = 0; D.deep.shut = 0;
  for (const u of G.ushers) { if (u.host) u.host.away = false; u.alive = false; }
  G.ushers = []; G.ents = G.ents.filter(e => e.alive && e.kind !== 'registrar');
  Object.assign(p, { x: at.x, y: at.y, away: false, hidden: false, present: false, roof: false, ko: 0, hp: p.maxHp, iframes: 0, channel: null, auto: false, climb: null, dodge: null, vault: null, wallRun: null, overEdge: null, dropFrom: null, dropT: 0, reaction: null });
  hall.seen = 0; hall.grace = 99; G.feed.length = 0;
  H.initHacks();
  for (const r of G.residents) { r.away = false; r.x = 40; r.y = 40; r.act = { type: 'idle', t: 99 }; }
  useDevice('keys');
}
const back = () => SW.updateSwitching(0, () => {});         // unused stand-in
const frame = (dt = 1 / 30) => { G.t += dt; updateStory(dt); endFrame(); };
const press = code => { pressed.add(code); };
const guard = (x, y) => { const u = ag.spawnGuard(p, { at: { x, y }, quiet: true }); u.x = x; u.y = y; u.spawnT = 0; return u; };
const said = re => G.feed.some(f => re.test(f.text));

test('Tab always lands Max on the line: he sits down at the console by himself, wherever he was in the Hall', () => {
  reset();
  for (const [x, y] of [[96, 770], [700, 300], [1400, 850]]) {
    reset(); G.op.x = x; G.op.y = y;
    switchControl();
    assert.equal(G.control, 'tick'); assert.ok(G.watch, `from ${x},${y}: on the line`);
    assert.equal(SW.layer(), 'line'); assert.equal(context(), 'feed');
    const s = SW.seat(); assert.equal(hall.me.x, s.x); assert.equal(hall.me.y, s.y);
    assert.ok(said(/on the line/), 'the feed says where you are');
    // The one way back: Tab again.
    switchControl(); assert.equal(G.control, 'wren'); assert.equal(G.watch, null); assert.equal(SW.layer(), 'street');
  }
});

test('step count: Iris to the line and back is two presses on keys, from any stage-4 state', () => {
  reset(); G.op.x = 1400; G.op.y = 100;        // Max left on the far side of the Hall last time
  let presses = 0;
  presses++; switchControl(); assert.ok(G.watch);
  presses++; press('Escape'); frame(); assert.equal(G.control, 'wren');
  assert.equal(presses, 2);
});

test('a tin in his hands keeps him on his feet: Tab lands in the Hall; F only sits him down near the console, hands empty', () => {
  reset(); G.story.metArgus = true; G.op.carrying = true; G.op.x = 900; G.op.y = 500;
  switchControl();
  assert.equal(SW.layer(), 'hall'); assert.ok(SW.maxHall()); assert.equal(hall.me.x, 900);
  press('KeyF'); frame(); assert.equal(G.watch, null, 'hands full'); assert.ok(said(/hands are full/));
  G.op.carrying = false; hall.me.x = 900;
  press('KeyF'); frame(); assert.equal(G.watch, null, 'too far from the console'); assert.ok(said(/Too far/));
  assert.ok(!SW.canSit());
  hall.me.x = hall.console.x + 300; hall.me.y = hall.console.y; assert.ok(SW.canSit(), 'within reach of the console');
  press('KeyF'); frame(); assert.ok(G.watch, 'F near the console: back on the line'); assert.equal(hall.me.x, SW.seat().x);
});

test('the Hall opens once they have met (or someone is out): before that, Stand up keeps him on the line', () => {
  reset(); switchControl(); assert.ok(G.watch);
  G.t += 1; press('KeyF'); frame();
  assert.ok(G.watch, 'not before the meeting'); assert.match(G.watch.line.text, /Stay on the line/);
  assert.ok(!SW.hallOpen());
  hall.seen = 0.3; press('KeyF'); frame(); assert.equal(G.watch, null, 'but a Drone on him lets him move'); hall.seen = 0;
  reset(); G.freed.push({ id: 'x' }); assert.ok(SW.hallOpen(), 'someone out is enough'); G.freed.length = 0;
  reset(); G.story.metArgus = true; switchControl(); G.t += 1;
  press('KeyF'); frame(); assert.equal(G.watch, null, 'after the meeting F stands him up');
  assert.equal(SW.layer(), 'hall'); assert.ok(G.tips.hall); assert.match(G.tickLine.text, /This is the Hall/);
});

test('one way back from every Max layer: Esc on the line and in the Hall, Tab anywhere; Esc that closed the scripts is not one', () => {
  reset(); G.story.metArgus = true;
  switchControl(); press('Escape'); frame(); assert.equal(G.control, 'wren', 'Esc on the line');
  G.swapCd = 0; switchControl(); G.t += 1; press('KeyF'); frame(); assert.equal(SW.layer(), 'hall');
  press('Escape'); frame(); assert.equal(G.control, 'wren', 'Esc in the Hall');
  G.swapCd = 0; switchControl(); G.codeT = G.t; press('Escape'); frame(); assert.equal(G.control, 'tick', 'the Esc that shut the editor stays there');
  G.t += 1; press('Escape'); frame(); assert.equal(G.control, 'wren');
  // E on the line opens his scripts (on touch, the Scripts button; on a pad, LT).
  reset(); let opened = 0; const was = G.on.console; G.on.console = () => opened++;
  switchControl(); press('KeyE'); frame(); assert.equal(opened, 1); G.on.console = was;
  // Every device names the same ways.
  assert.match(PROMPTS.wren[0], /Esc/); assert.equal(PROMPTS.wren[1], GLYPH.B);
  assert.equal(PROMPTS.tick[1], GLYPH.VIEW, 'a tap of View on a pad');
  assert.ok(PROMPTS.tally[1].includes('(hold)'), 'Control is the held one');
  assert.equal(PROMPTS.feedleave[1], GLYPH.X); assert.equal(PROMPTS.watch[2], 'Sit down'); assert.equal(PROMPTS.scripts[1], GLYPH.LT);
});

test('no flicking: a moment after coming back before Max can be played again, said on the button', () => {
  reset(); switchControl(); switchControl();
  assert.equal(G.control, 'wren');
  assert.equal(SW.whyNot().code, 'cool'); assert.match(SW.whyNot().short, /WAIT/);
  switchControl(); assert.equal(G.control, 'wren', 'too soon');
  for (let i = 0; i < 50; i++) frame();
  assert.equal(SW.whyNot(), null); switchControl(); assert.equal(G.control, 'tick');
});

test('the Warden: no switching while it is after her (the button says so), and it arriving pulls her back', () => {
  reset();
  const K = { kind: 'registrar', alive: true, leaving: false, x: p.x + 2000, y: p.y, hp: 100, maxHp: 100 };
  G.registrar = K;
  assert.equal(SW.whyNot().code, 'warden'); assert.equal(SW.whyNot().short, 'WARDEN');
  switchControl(); assert.equal(G.control, 'wren'); assert.ok(said(/Warden is after her/));
  // Already Max when it comes: straight back to her.
  G.registrar = null; switchControl(); assert.equal(G.control, 'tick');
  G.registrar = K; frame(); assert.equal(G.control, 'wren'); assert.ok(said(/pulls you back: the Warden/));
  G.registrar = null;
});

test('Watchers do not give up on her while Max is played; their search clock waits; Wanted holds; she is pulled back with 0.6 s of safety', () => {
  reset();
  const u = guard(p.x + 700, p.y); u.target = p;
  G.heat.set('player', 60);
  switchControl(); assert.equal(G.control, 'tick');
  for (let i = 0; i < 30; i++) ag.updateGuard(u, 1 / 30);
  assert.ok(!u.leaving, 'still after her');
  // The search clock does not run while she is hidden.
  u.hunt = { seenT: -99, kx: p.x, ky: p.y, kt: M.MIND?.now ?? 0, lostT: 3, clock: 0, next: 99, mode: 'search', n: 0, spot: null, spotT: 0, best: 0, stallT: 0 };
  for (let i = 0; i < 60; i++) hunt(u, p, 1 / 30);
  assert.equal(u.hunt.lostT, 3, 'the search clock waited');
  assert.ok(LOSE > 0);
  // Wanted stays where it was while she is away, despite Control losing sight of her.
  const tally = n => { for (let i = 0; i < n; i++) { G.t += 1 / 30; ag.updateTally(1 / 30); SW.updateSwitching(1 / 30, () => {}); } };
  tally(90);
  assert.ok(G.heat.get('player') >= 60, 'Wanted held');
  // One of them reaches her: back, unhurt for a moment.
  u.x = p.x + 60; frame();
  assert.equal(G.control, 'wren'); assert.ok(p.iframes >= SW.SW.iframes - 1e-9);
  // ...and Wanted holds a few seconds more before it cools.
  const h0 = G.heat.get('player');
  tally(60);
  // (Control may spend some on sending a Watcher, 25 at a time, as ever: none of it cools away.)
  const spent = h0 - G.heat.get('player');
  assert.ok(spent >= -1e-9 && Math.abs(spent / 25 - Math.round(spent / 25)) < 1e-6, 'held for the first seconds back: ' + spent);
  tally(90);
  assert.ok(G.heat.get('player') < h0, 'then it cools as before');
  u.alive = false;
});

test('the Iris card warns before the pull-back: a Watcher closing in', () => {
  reset();
  const u = guard(p.x + 600, p.y); u.target = p;
  switchControl();
  SW.updateSwitching(1 / 30, () => {});
  let s = SW.irisState(); assert.equal(s.state, 'searched'); assert.ok(!s.warn);
  u.x = p.x + 280; G.t += 0.1; SW.updateSwitching(1 / 30, () => {});
  s = SW.irisState(); assert.ok(s.warn, 'closing inside 300 px'); assert.ok(s.near < SW.SW.warnR);
  assert.equal(G.control, 'tick', 'a warning, not yet a pull-back');
  u.alive = false;
});

test('a Watcher close by: Max cannot be played, and the MAX button and the HUD say SEEN before it is pressed', async () => {
  reset();
  const u = guard(p.x + 80, p.y);
  assert.equal(SW.whyNot().code, 'seen');
  switchControl(); assert.equal(G.control, 'wren'); assert.ok(said(/cannot hide/));
  const { layout, pad } = await import(S + 'touch.js');
  pad.w = 844; pad.h = 390; useDevice('touch'); layout('play', true);
  const b = pad.buttons.find(x => x.id === 'max');
  assert.ok(b && b.dim && b.label === 'SEEN', 'the MAX button is dimmed with the reason');
  u.alive = false; G.ushers = []; G.ents = G.ents.filter(e => e.alive);
  layout('play', true);
  const b2 = pad.buttons.find(x => x.id === 'max');
  assert.ok(b2 && !b2.dim && b2.code === 'Tab', 'clear: one tap');
  useDevice('keys');
});

test('touch on the line and in the Hall: IRIS back, Stand up (dimmed before the meeting), Scripts; Sit down near the console', async () => {
  const { layout, pad } = await import(S + 'touch.js');
  reset(); pad.w = 844; pad.h = 390; useDevice('touch');
  switchControl(); layout('feed', true);
  const ids = pad.buttons.map(b => b.id);
  for (const id of ['swap', 'leave', 'scripts']) assert.ok(ids.includes(id), id);
  assert.ok(pad.buttons.find(b => b.id === 'leave').dim, 'Stand up waits for the meeting');
  assert.equal(pad.buttons.find(b => b.id === 'scripts').code, 'KeyE');
  G.story.metArgus = true; G.t += 1; press('FeedLeave'); frame(); assert.equal(SW.layer(), 'hall');
  hall.me.x = hall.console.x + 250; hall.me.y = hall.console.y - 100; updateHall(0.01); layout('tick', true);
  const sit = pad.buttons.find(b => b.id === 'watch');
  assert.ok(sit && sit.label === 'Sit down', 'Sit down from across the room');
  assert.ok(pad.buttons.find(b => b.id === 'swap'), 'and the way back');
  useDevice('keys');
});

test('before stage 4: Tab says nobody is on the line (from the waking on), and nothing before it', () => {
  reset(); G.op.unlocked = false;
  G.stage = 0; switchControl(); assert.ok(!said(/Nobody is on the line/));
  G.stage = 3; switchControl(); assert.ok(said(/Nobody is on the line yet/));
  G.feed.length = 0; switchControl(); assert.ok(!said(/Nobody/), 'and only now and then');
  G.op.unlocked = true;
});

test('Max asks to be played the first quiet moment of stage 4, and the cue stays lit until he is', () => {
  reset();
  for (let i = 0; i < 30; i++) frame();
  assert.ok(!G.switchPrompt, 'not at once');
  for (let i = 0; i < 120; i++) frame();
  assert.ok(G.switchPrompt, 'after a few quiet seconds');
  assert.match(G.tickLine.text, /\{tick\}/);
  assert.equal(G.switchPromptAt, G.tickLine.until, 'the lit cue waits for his line to end (QA wave 2: one at a time)');
  useDevice('touch'); assert.match(keyed(G.tickLine.text), /^(Max here, on your line\. )?Tap MAX/); useDevice('keys');
  switchControl(); assert.ok(G.tips.switched); assert.ok(!G.switchPrompt, 'lit until the first switch');
  // The tip at his console says the new way too.
  assert.match(TIP_SWITCH, /on his line/);
  // After his first hack lands, how to get back.
  const c = H.CAMS.find(cm => H.reachOf(cm) < H.HK.reach);
  if (c) {
    G.watch.line = null; G.hacks.fired.cam = 1;
    SW.updateSwitching(1 / 30, () => {}); assert.match(G.watch.line.text, /\{wren\}/);
  }
});

test('the Hall label says the key for keys and leaves it to the button on touch', () => {
  reset(); G.story.metArgus = true; switchControl(); G.t += 1; press('KeyF'); frame();
  hall.me.x = hall.console.x + 10; hall.me.y = hall.console.y + 20; updateHall(0.01);
  assert.equal(G.hint.kind, 'console'); assert.match(G.hint.text, /\{watch\}  Sit down/);
  useDevice('touch'); updateHall(0.01); assert.equal(G.hint.text, 'E  Use the console'); useDevice('keys');
});

test('the wipes and the dip: into the line, between the line and the Hall, back to Iris; none with the Calm camera or reduced motion', () => {
  reset(); G.story.metArgus = true;
  switchControl(); assert.equal(G.swapFx.kind, 'wipe'); assert.equal(G.swapFx.dur, SW.SW.wipe);
  G.t += 1; press('KeyF'); frame(); assert.equal(G.swapFx.kind, 'dip');
  for (let i = 0; i < 10; i++) frame(); assert.equal(G.swapFx, null, 'over in a fifth of a second');
  switchControl(); assert.equal(G.swapFx.kind, 'back');
  assert.ok(SW.SW.wipe <= 0.3 && SW.SW.dip <= 0.25 && SW.SW.back <= 0.25, 'short enough never to be in the way');
  // Drawn: something over the screen while it runs, nothing at all when still.
  const calls = []; const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }) }, { get: (o, k) => o[k] ?? ((...a) => calls.push(k)), set: (o, k, v) => { o[k] = v; return true; } });
  L.swapOverlay(ctx, 1280, 720); assert.ok(calls.length > 0);
  calls.length = 0; G.calm = true; L.swapOverlay(ctx, 1280, 720); assert.equal(calls.length, 0, 'Calm camera: no wipe drawn');
  G.swapCd = 0; switchControl(); assert.equal(G.swapFx, null, 'and none started'); G.calm = false;
  switchControl(); G.swapCd = 0;
  SW._motion({ matches: true }); switchControl(); assert.equal(G.swapFx, null, 'reduced motion: the cut only'); SW._motion(null);
});

test('what each layer shows: the chip and the strip, Max\'s own panel in the Hall, the Iris card on the line', () => {
  const texts = [];
  const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), fillText: s => texts.push(String(s)) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
  reset(); G.story.metArgus = true; switchControl(); G.t += 1; press('KeyF'); frame();
  L.maxPanel(ctx, 30, 32, { still: true, touch: false });
  const all = texts.join('|');
  assert.match(all, /IN THE HALL/); assert.match(all, /IRIS/); assert.match(all, /HALL/); assert.match(all, /DRONE/);
  assert.match(all, /HIDING/, 'the Iris card');
  texts.length = 0; G.swapCd = 0; switchControl(); G.swapCd = 0; switchControl();
  L.lineLayers(ctx, 1280, 720, { still: true, touch: false });
  assert.match(texts.join('|'), /HIDING/); assert.match(texts.join('|'), /LINE/);
  assert.equal(SW.layer(), 'line');
  // The strip shows after a switch and fades.
  assert.ok(G.t - G.swapFlash < SW.SW.flash);
});

test('the exploit that is closed: leaving for Max no longer sends every Watcher home', () => {
  reset();
  const u = guard(p.x + 500, p.y); u.target = p;
  switchControl();
  for (let i = 0; i < 90; i++) ag.updateGuard(u, 1 / 30);
  assert.ok(!u.leaving, 'they stay on the hunt');
  // Logged out to the real Hall herself (not Max), they still go, as before.
  switchControl(); G.swapCd = 0;
  p.away = true; G.realm = 'real';
  ag.updateGuard(u, 1 / 30); assert.ok(u.leaving);
  p.away = false; G.realm = 'sim'; u.alive = false;
});

test('the street hint bar names the Max key, and the reason when he cannot be played; his Hall talk stays in the Hall', async () => {
  const { controls } = await import(S + 'ui/notices.js');
  const texts = [];
  const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), fillText: s => texts.push(String(s)) }, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
  reset(); G.stage = 4;
  // Batch B: the quiet screen keeps the street's key strip for More HUD info (the reason Tab did nothing shows under
  // the objective instead: tests/batchB-ui.test.mjs).
  const { setSetting } = await import(S + 'settings.js'); setSetting('hudMore', true);
  controls(ctx, 1280, 720, { real: false, compact: false, touch: false, combat: false, fg: '#fff', dt: 0 });
  assert.ok(texts.some(t => /Tab {2}Max/.test(t)), 'Tab  Max: ' + texts.join('|'));
  texts.length = 0; const u = guard(p.x + 70, p.y);
  controls(ctx, 1280, 720, { real: false, compact: false, touch: false, combat: false, fg: '#fff', dt: 0 });
  assert.ok(texts.some(t => /Max {2}· SEEN/.test(t)), 'the reason: ' + texts.join('|'));
  setSetting('hudMore', false);
  u.alive = false; G.ushers = []; G.ents = G.ents.filter(e => e.alive);
  // Max's words in the Hall do not follow her back into the City.
  reset(); G.story.metArgus = true; switchControl(); G.t += 1; press('KeyF'); frame();
  assert.match(G.tickLine.text, /This is the Hall/);
  switchControl(); assert.equal(G.tickLine, null);
});

test('on a phone the feed\'s Scripts button sits clear of the hack pills and the way back', async () => {
  const { layout, pad } = await import(S + 'touch.js');
  reset(); pad.w = 844; pad.h = 390; useDevice('touch'); switchControl(); layout('feed', true);
  const s = pad.buttons.find(b => b.id === 'scripts');
  for (const b of pad.buttons) if (b !== s) {
    const apart = b.pill ? Math.abs(s.x - b.x) > s.r + b.w / 2 || Math.abs(s.y - b.y) > s.r + b.h / 2 : Math.hypot(s.x - b.x, s.y - b.y) >= s.r + b.r;
    assert.ok(apart, 'Scripts is clear of ' + b.id);
  }
  useDevice('keys');
});

/* ---------- the review of 2026-12-23: each finding, closed ---------- */

const menu = await import(S + 'ui/menu.js');
const campUi = await import(S + 'ui/camp.js');
const C = await import(S + 'civic.js');
const A = await import(S + 'arc.js').catch(() => null);

test('review #2: the Esc that resumes the pause menu, or shuts the camp panel, does not also send Max back to Iris', () => {
  // The order of src/main.js: the menu takes the key, then the game (whose Esc is the way back).
  reset(); switchControl(); G.t += 2;
  assert.ok(menu.openPause(true)); press('Escape'); menu.updateMenu();
  assert.equal(G.help, false, 'the menu is closed'); frame();
  assert.equal(G.control, 'tick', 'Max is still on the line');
  // Tab (the pad's B and View) the same frame: the same.
  menu.openPause(true); press('Escape'); menu.updateMenu(); press('Tab'); switchControl(); frame();
  assert.equal(G.control, 'tick', 'nor a Tab in the same moment');
  // A moment later Esc is the way back again.
  for (let i = 0; i < 10; i++) frame(); press('Escape'); frame(); assert.equal(G.control, 'wren');
  // The camp panel, Max on his feet in the Hall.
  reset(); G.story.metArgus = true; G.camp = G.camp || { day: 1, members: [] };
  switchControl(); G.t += 2; press('KeyF'); frame(); assert.equal(SW.layer(), 'hall');
  assert.ok(campUi.openCamp()); press('Escape'); menu.updateMenu(); assert.equal(G.help, false); frame();
  assert.equal(G.control, 'tick', 'the camp panel shut, Max still in the Hall');
});

test("review #2: the pause menu's own 'Back to Iris' row still takes Max back", () => {
  reset(); switchControl(); G.t += 2;
  let q = [];
  for (let i = 0; i < 12 && !q.includes('Tab'); i++) { G.help = false; G.menu = null; menu.openPause(); G.menu.sel = i; press('Enter'); menu.updateMenu(); endFrame(); q = menu.menuKeys(); }
  assert.ok(q.includes('Tab'), 'the row is there'); assert.equal(G.help, false);
  G.t += 1 / 60; switchControl();                            // the next frame: src/main.js reads the queued Tab
  assert.equal(G.control, 'wren');
});

test('review #2: src/main.js spends the closing key on the menu, skipping the game for that frame', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(src, /const wasHelp = !!G\.help;/);
  assert.match(src, /!G\.help && !wasHelp\) \{\s*if \(hit\('KeyV'\)\)/, 'Tab is not read the frame a menu closed');
  assert.match(src, /else if \(wasHelp\) ageEffects\(dt\);\s*\/\/[^\n]*\n\s*else update\(w?dt\);/, 'nor is the rest of the game');      // (wdt: Settings › Slower world, Batch D-3b)
});

test('review #3: a Wanted the story clears while Max is played stays cleared (a clean count, a seam shut, put back under)', () => {
  reset(); G.heat.set('player', 60); switchControl(); frame();
  G.heat.delete('player');                                   // what a clean count does (src/arc.js)
  for (let i = 0; i < 10; i++) { ag.updateTally(1 / 30); frame(); }
  assert.ok(!(G.heat.get('player') > 0), 'cleared while away: ' + G.heat.get('player'));
  // Back, and put back under inside the hold: her doorstep, no Wanted waiting for her there.
  reset(); G.heat.set('player', 60); switchControl(); frame(); press('Escape'); frame();
  assert.equal(G.control, 'wren'); assert.ok(G.heatHold > 0);
  G.on.respawn(); for (let i = 0; i < 10; i++) { ag.updateTally(1 / 30); frame(); }
  assert.ok(!(G.heat.get('player') > 0), 'cleared by being put back under: ' + G.heat.get('player'));
});

test('review #3 and #4: Wanted neither cools nor drops while she is away; what a hot trace adds there stays', () => {
  reset(); G.heat.set('player', 10); switchControl(); frame();
  G.heat.set('player', G.heat.get('player') + 44);           // two hot traces from his hacks (src/hacks.js hot())
  for (let i = 0; i < 90; i++) { ag.updateTally(1 / 30); frame(); }
  assert.ok(G.heat.get('player') >= 54 - 1e-9, 'the trace stands: ' + G.heat.get('player'));
  // Not from the snapshot: from the real Wanted. Back to Iris, held a moment, then it cools.
  press('Escape'); frame(); const h0 = G.heat.get('player');
  for (let i = 0; i < 60; i++) { ag.updateTally(1 / 30); frame(); }
  assert.ok(G.heat.get('player') >= h0 - 25 - 1e-9, 'held');
  assert.ok(!('swapHeat' in G) || !(G.swapHeat > 0), 'no snapshot');
});

test('review #5: time as Max does not run out a curfew she owes; it starts when she is free again', () => {
  reset(); C.initCivic();
  const ar = G.civic.areas[0]; C.setPhase(0, 1); ar.pending = true; ar.owedT = M.MIND.now;
  switchControl(); assert.equal(G.control, 'tick');
  for (let i = 0; i < 1300; i++) { ag.updateTally(0.1); G.t += 0.1; updateStory(0.1); endFrame(); if (G.control !== 'tick') break; }
  assert.equal(G.control, 'tick', 'still Max after 130 s');
  assert.ok(ar.pending, 'the curfew is still owed: ' + ar.phase);
  assert.ok(M.MIND.now - ar.owedT < 5, 'its clock waited');
  // As Iris, it still lapses after the usual wait if she is never free (not changed).
  press('Escape'); frame(); assert.equal(G.control, 'wren');
});

test('review #6: a Drone that has Max in sight cannot be escaped by switching: he cannot leave, and its meter waits for him', () => {
  reset(); G.story.metArgus = true; switchControl(); G.t += 2; press('KeyF'); frame();
  hall.me.x = 1400; hall.me.y = 850; hall.seen = 0.95;
  assert.equal(SW.whyNotBack().code, 'seen'); assert.equal(SW.whyNotBack().short, 'SEEN');
  press('Escape'); frame(); assert.equal(G.control, 'tick', 'Esc refused'); assert.ok(said(/Drone has/));
  switchControl(); assert.equal(G.control, 'tick', 'Tab refused');
  // Pulled back by force (one of them on her): that is never refused. And then the Drone's meter is still there.
  hall.seen = 0.95; G.control = 'tick'; p.away = true;
  const u = guard(p.x + 60, p.y); u.target = p; frame(); assert.equal(G.control, 'wren', 'pulled back');
  u.alive = false; u.leaving = true; G.ushers = []; G.ents = G.ents.filter(e => e !== u);
  assert.ok(hall.seen >= 0.9, 'the meter is kept: ' + hall.seen);
  for (let i = 0; i < 60; i++) frame(); G.swapCd = 0;
  switchControl(); assert.equal(G.control, 'tick');
  assert.ok(hall.seen >= 0.9, 'kept across the switch: ' + hall.seen);
  assert.notEqual(hall.me.x, SW.seat().x, 'not carried off to the chair'); assert.equal(hall.me.x, 1400);
  assert.equal(G.watch, null, 'on his feet, to get out of its sight'); assert.equal(hall.grace, 0, 'no grace either');
  // Out of its sight, the meter runs down and he can go.
  hall.seen = 0; assert.equal(SW.whyNotBack(), null); press('Escape'); frame(); assert.equal(G.control, 'wren');
});

test('review #7: a wipe or dip is never left frozen over the pause, the notes, a lost pad, a scene or the editor', () => {
  for (const cover of ['help', 'padLost', 'dialog', 'code']) {
    reset(); switchControl(); assert.ok(G.swapFx, 'a wipe');
    assert.ok(SW.fxShown(), 'drawn while playing');
    G[cover] = cover === 'dialog' ? { pages: ['x'], idx: 0 } : true;
    assert.equal(SW.fxShown(), null, cover + ': not drawn over it'); assert.equal(G.swapFx, null, cover + ': and gone');
    G[cover] = cover === 'dialog' ? null : false;
    assert.equal(SW.fxShown(), null, cover + ': nor back when it closes');
  }
});

test('review #8: the Esc the browser keeps (it lets the captured mouse go) is taken as Esc while Max is on his feet', async () => {
  const { lockEsc } = await import(S + 'input.js');
  const doc = { hidden: false, hasFocus: () => true };
  reset(); G.story.metArgus = true; switchControl(); G.t += 2; press('KeyF'); frame(); assert.equal(SW.layer(), 'hall');
  assert.equal(lockEsc(doc), true, 'in the Hall as Max');
  assert.equal(lockEsc({ hidden: true, hasFocus: () => false }), false, 'not a lost window or a hidden tab');
  assert.equal(lockEsc({ hidden: false, hasFocus: () => false }), false);
  G.help = true; assert.equal(lockEsc(doc), false, 'not a menu opening'); G.help = false;
  press('KeyF'); frame(); assert.ok(G.watch); assert.equal(lockEsc(doc), false, 'not the feed (it never captures)');
  // Owner decision 2026-12-24: playing Iris, the same lost capture is Esc too, and opens the pause (src/ui/menu.js escPause).
  press('Escape'); frame(); assert.equal(G.control, 'wren'); assert.equal(lockEsc(doc), true, 'Iris: Esc, for the pause');
});

test('review #9: no handing over mid-move (a climb, a leap, a vault, a fall), with Control walking her, or during a fade', () => {
  for (const [k, v] of [['climb', { t: 0 }], ['dodge', { leap: true, t: .3 }], ['vault', { t: .1 }], ['wallRun', { t: .1 }], ['overEdge', { ax: 'x' }], ['dropFrom', 30], ['dropT', .4]]) {
    reset(); p[k] = v;
    assert.equal(SW.whyNot().code, 'move', k); switchControl(); assert.equal(G.control, 'wren', k + ': Tab refused'); p[k] = null;
  }
  reset(); p.dodge = { leap: false, t: .2 }; assert.equal(SW.whyNot(), null, 'a dodge on the street is not a move that has to land'); p.dodge = null;
  reset(); p.auto = true; assert.equal(SW.whyNot().code, 'auto'); switchControl(); assert.equal(G.control, 'wren'); assert.ok(p.auto, 'the reins are not dropped');
  assert.ok(said(/walking her/)); p.auto = false;
  // A fade: no way in, and no way back either (Esc as well as Tab).
  reset(); G.fade = { t: 0, dur: 1 }; switchControl(); assert.equal(G.control, 'wren'); G.fade = null;
  switchControl(); assert.equal(G.control, 'tick'); G.t += 2;
  G.fade = { t: 0, dur: 1 }; press('Escape'); SW.updateSwitching(0, () => { G.control = 'wren'; }); endFrame(); assert.equal(G.control, 'tick', 'Esc waits for the fade');
  switchControl(); assert.equal(G.control, 'tick', 'Tab too'); G.fade = null;
  press('Escape'); frame(); assert.equal(G.control, 'wren');
});

test('review #10: the new-hack line names the one key, through names.js', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/hacks.js', import.meta.url), 'utf8');
  assert.ok(!/Play him \(\{tick\}\)/.test(src), 'the old two-step line is gone');
  // (Batch B: several gained at once are one line, so the line names a list of them.)
  // (The hack list, 2026-12-24: each gained hack carries its number, and asking by number comes first.)
  // (Batch H: one short line per hack, "New: {ask5} Mask"; the first adds how to ask.)
  assert.match(src, /`New: \{ask\$\{HACKS\[id\]\.n\}\} /);
  assert.equal(keyed('Press {tick} to work her street.'), 'Press Tab to work her street.');
});

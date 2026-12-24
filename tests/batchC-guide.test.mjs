// Batch C, guidance half (2026-12-24): the lessons' quick wins (Focus is press-to-switch and every string says so,
// Settings › Hold Q for Focus, the rank-2 banner split in three), the clock tower (a real dial on every face, hands that
// read the game's own time with the minute still pinned by the story, a silhouette of its own), and the QA oddity
// (a pause menu that a dodge could choose "Let Control play" in; a pad press carried from one screen to the next).
// Each test fails on the code before Batch C.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let pads = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'node', getGamepads: () => pads } });
const S = new URL('../src/', import.meta.url).href;
const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const THREE = await import('three');
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame, useDevice, device } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, updateStory, tickFade, resumeStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { setSetting, getSetting, forgetSettings, focusHow, focusWay } = await import(S + 'settings.js');
const { keyPressed } = await import(S + 'input.js');
const { openPause, updateMenu, menuKeys, openSettings } = await import(S + 'ui/menu.js');
const { notesFor } = await import(S + 'ui/reference.js');
const SP = await import(S + 'script/spine.js');
const { pollPad, resetPad } = await import(S + 'pad.js');
const TW = await import(S + 'tower3d.js');
const CP = await import(S + 'checkpoint.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;
const reset = () => { G.dialog = null; G.fade = null; G.help = false; G.menu = null; G.over = null; G.code = false; G.realm = 'sim'; G.control = 'wren'; p.auto = false; p.ko = 0; p.stun = 0; keys.clear(); pressed.clear(); useDevice('keys'); };

/* ---------- Focus: press to switch, or held if the player asks ---------- */

test('Focus: Q switches it on and off by default; Settings › Hold Q for Focus makes it last while Q is held', () => {
  reset(); mem.clear(); forgetSettings(); G.stage = 4; G.rank = 1; p.focus = 100; p.focusOn = false;
  assert.equal(getSetting('holdFocus'), false, 'off by default');
  // Default: a press switches it on, letting go changes nothing, a second press switches it off.
  keys.add('KeyQ'); pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame();
  assert.ok(p.focusOn); keys.delete('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(p.focusOn, 'let go: still on');
  pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(!p.focusOn, 'pressed again: off');
  // Hold: on while Q is down, off the moment it comes up.
  setSetting('holdFocus', true); p.focus = 100;
  keys.add('KeyQ'); pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(p.focusOn && G.slow);
  for (let i = 0; i < 10; i++) { updatePlayer(1 / 60); endFrame(); } assert.ok(p.focusOn, 'held: still on');
  keys.delete('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(!p.focusOn && !G.slow, 'let go: off');
  // A key pressed and let go inside one frame is still a key: with Hold on, it is a flash of Focus, not a switch.
  keyPressed.add('KeyQ'); pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(p.focusOn);
  updatePlayer(1 / 60); endFrame(); assert.ok(!p.focusOn, 'Q already up: off again');
  p.focus = 100;
  // The pad's trigger is a tap of Q on the squeeze and on the release (no key held): unchanged by the setting.
  pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(p.focusOn, 'a tap (the pad) switches on');
  updatePlayer(1 / 60); endFrame(); assert.ok(p.focusOn, 'and is not ended by Q being up');
  pressed.add('KeyQ'); updatePlayer(1 / 60); endFrame(); assert.ok(!p.focusOn);
  setSetting('holdFocus', false);
});

test('every Focus string says how it really works, on every device; the setting is in Settings for keys and pads', () => {
  mem.clear(); forgetSettings();
  assert.match(SP.RANK_TEXT[1][1], /Press \{focus\} to stand in the gap, and press it again/);
  assert.equal(focusHow('keys'), 'Press {focus} for Focus, and press it again to end it.');
  assert.match(focusHow('pad'), /^Hold \{focus\}.*let go/);
  assert.match(focusHow('touch'), /^Tap \{focus\}/);
  setSetting('holdFocus', true); assert.match(focusHow('keys'), /^Hold \{focus\}.*let go/); setSetting('holdFocus', false);
  assert.doesNotMatch(src('ui/reference.js'), /Q toggles Focus/);
  assert.match(src('ui/reference.js'), /focusHow\(device\.kind\)/);
  for (const f of ['ui/reference.js', 'story.js', 'ui/instruments.js', 'ui/notices.js', 'ui/action.js', 'script/climax.js'])
    assert.doesNotMatch(src(f), /[Hh]old \{focus\}|Q toggles|hold Q/i, f);
  // The FOCUS banner says hold only where it is held: the pad, or the keyboard with the setting on.
  assert.equal(focusWay('keys'), 'press'); assert.equal(focusWay('pad'), 'hold'); assert.equal(focusWay('touch'), 'tap');
  setSetting('holdFocus', true); assert.equal(focusWay('keys'), 'hold'); setSetting('holdFocus', false);
  // Worded when drawn (the device can change while the banner is up), not when the rank came.
  assert.match(src('ui/notices.js'), /bn\.focusHow \? \(bn\.text \|\| ''\)\.replace\(FOCUS_HOW\.press, FOCUS_HOW\[focusWay\(device\.kind\)\]\)/);
  assert.match(src('story.js'), /focusHow: G\.rank === 1/);
  // Settings: a switch on the GAME tab, for keys and pads, not on a phone.
  assert.match(src('ui/menu.js'), /toggle\('Hold Q for Focus', 'holdFocus'/);
  assert.match(src('ui/menu.js'), /device\.kind === 'touch' \? \[\] :/);
});

/* ---------- rank 2: three skills, three banners ---------- */

test('rank 2 names one skill; the wall kick and the car vault follow, one each, at calm moments', () => {
  reset(); G.stage = 4; G.rank = 1; G.freed.length = 0; G.banner = null; G.story.rank2 = undefined; G.t = 1000;
  const r = G.residents.filter(x => !x.kin).slice(0, 2);
  G.freed.push(...r);
  const titles = [];
  for (let i = 0; i < 30 * 120; i++) {
    G.t += 1 / 30; updateStory(1 / 30); endFrame();
    if (G.banner && /RANK/.test(G.banner.kicker) && titles[titles.length - 1] !== G.banner.title) titles.push(G.banner.title);
    if (titles.length >= 3) break;
  }
  assert.deepEqual(titles.slice(0, 3), ['FLYING KICK', 'WALL KICK', 'CAR VAULT']);
  assert.equal(SP.RANK_TEXT[2][0], 'FLYING KICK', 'one skill in the rank banner, not three');
  assert.equal(G.story.rank2, 2, 'saved: both follow-ups shown');
  G.freed.length = 0;
});

test('a save from before the split does not show the follow-ups again', () => {
  reset();
  G.stage = 4; G.rank = 2; G.act = 1; for (const k of Object.keys(G.story)) delete G.story[k];
  const save = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
  assert.ok(save && save.rank === 2 && save.story.rank2 === undefined, 'an old save: rank 2, no follow-up flag');
  resumeStory(save);
  assert.equal(G.story.rank2, SP.RANK2_MORE.length);
});

/* ---------- the clock tower ---------- */

test('the clock tower: its own silhouette, a ledge to sit on, a dial on every face where the hands are', () => {
  const mats = Object.fromEntries(['granite', 'stone', 'brick', 'trim', 'copper', 'dark', 'gold'].map(k => [k, new THREE.MeshStandardMaterial()]));
  const tw = TW.buildTower(mats, 1.6, null);
  const box = new THREE.Box3().setFromObject(tw);
  // Its footprint stays inside the solid square the street stops people at (src/world.js TOWER_HALF), in its own units.
  const half = world.TOWER_HALF / world.T / 1.6;
  assert.ok(box.max.x <= half + 0.02 && box.min.x >= -half - 0.02 && box.max.z <= half + 0.02, 'footprint ' + box.max.x.toFixed(3) + ' vs ' + half.toFixed(3));
  // Taller than the old model's 7.48, with a spire: the tallest thing in the square.
  assert.ok(box.max.y > 9, 'height ' + box.max.y);
  // Four dials, each at DIAL.y, just behind where the hands turn (0.975 out, src/render3d.js).
  const dials = tw.children.filter(c => c.name === 'dial');
  assert.equal(dials.length, 4);
  for (const d of dials) { assert.ok(Math.abs(d.position.y - TW.DIAL.y) < 1e-9); assert.ok(Math.hypot(d.position.x, d.position.z) < 0.975 && Math.hypot(d.position.x, d.position.z) > 0.93); }
  // A ledge at the foot: the granite step stands out past the wall above it, at sitting height.
  const granite = tw.children.find(c => c.material === mats.granite), stone = tw.children.find(c => c.material === mats.stone);
  const gb = new THREE.Box3().setFromObject(granite), sb = new THREE.Box3().setFromObject(stone);
  assert.ok(gb.max.x > sb.max.x + 0.04 && gb.max.y * 1.6 > 0.35 && gb.max.y * 1.6 < 0.6, 'a step to sit on');
  // The render builds it (no beige block loaded) and turns the hands from the story's minute hand.
  const r = src('render3d.js');
  assert.match(r, /buildTower\(tmat, TOWER_K, dialTexture\(\)\)/);
  assert.doesNotMatch(r, /M\.tower\.clone/);
  assert.match(r, /minuteHand\(G, performance\.now\(\) \/ 1000\)/, 'the minute is still the story\'s (src/climax.js, spine minuteHand)');
  assert.match(r, /handAngles\(Math\.PI \/ 2 - minute, G\.wt\)/);
  assert.match(r, /G\.story\?\.met411 \|\| G\.gapStop > 0\) h\.ghost\.visible = false/);
});

test('the hands read the game time: ten past four, four eleven after the café, the second hand on the world clock', () => {
  const at = m => TW.handAngles(SP.minuteHand({ clockMin: m, stage: 0 }, 0), 0);
  const fromTwelve = rot => ((Math.PI / 2 - rot) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  const ten = at(10);
  assert.ok(Math.abs(fromTwelve(ten.min) - 10 / 60 * 2 * Math.PI) < 1e-9, 'minute at ten past');
  assert.ok(Math.abs(fromTwelve(ten.hour) - (4 + 10 / 60) / 12 * 2 * Math.PI) < 1e-9, 'hour just past four');
  const eleven = TW.handAngles(SP.minuteHand({ story: { met411: true } }, 0), 0);
  assert.ok(fromTwelve(eleven.hour) > fromTwelve(ten.hour), 'the hour hand creeps on with the minute');
  assert.ok(Math.abs(fromTwelve(TW.handAngles(0, 15.7).sec) - Math.PI / 2) < 1e-9, 'fifteen seconds is a quarter turn, stepping on the second');
  assert.equal(TW.handAngles(0, 15.2).sec, TW.handAngles(0, 15.9).sec, 'it ticks, it does not sweep');
});

/* ---------- the QA oddity: menus and Let Control play with nobody choosing them ---------- */

test('a pause that comes up by itself: dodges and steps mashed into it choose nothing (Let Control play, Field notes)', () => {
  reset(); G.stage = 4;
  assert.ok(openPause(true), 'the tab was hidden: paused');
  // An automated driver (or a player mid-fight) still sending street keys: back, back, back, dodge.
  for (const k of ['KeyS', 'KeyS', 'KeyS', 'Space', 'KeyS', 'Space', 'KeyW', 'KeyW', 'Space']) { pressed.add(k); updateMenu(); endFrame(); }
  assert.ok(G.help && G.menu?.screen === 'pause', 'still on the pause list, not the field notes');
  assert.deepEqual(menuKeys(), [], 'Let Control play was never chosen');
  // Enter (and the pad's A, a click, a tap) still choose.
  G.menu.sel = 1; pressed.add('Enter'); updateMenu(); endFrame();
  assert.ok(G.help && !G.menu, 'Enter on Field notes opens them');
  G.help = false;
});

test('a pad press belongs to the screen it was made on: a View held when a menu opens never lets Control play', () => {
  reset(); resetPad(); G.stage = 4; G.help = false; G.menu = null;
  const gp = { id: 'Xbox (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  pads = [gp];
  let clock = 1000; const poll = () => { clock += 1000 / 60; pollPad(clock); };
  poll(); endFrame();
  gp.buttons[8] = { pressed: true, value: 1 };                // View down on the street
  poll(); endFrame();
  openPause(true);                                           // the tab is hidden for a moment: the pause comes up
  const seen = new Set();
  for (let i = 0; i < 90; i++) { poll(); for (const k of pressed) seen.add(k); endFrame(); }
  gp.buttons[8] = { pressed: false, value: 0 }; poll(); for (const k of pressed) seen.add(k); endFrame();
  assert.ok(!seen.has('KeyT'), 'no T (Let Control play) from a View held through the pause');
  assert.ok(!seen.has('Tab'), 'and no Tab into the menu when it comes up');
  pads = []; resetPad(); G.help = false; G.menu = null;
});

test('keys: nothing is held on after the window or the mouse is lost, and a held key never repeats as presses', () => {
  const s = src('input.js');
  assert.match(s, /addEventListener\('blur', forget\)/);
  assert.match(s, /if \(!locked\(\)\) \{ forget\(\);/);
  assert.match(s, /else if \(!e\.repeat\) \{ pressed\.add\(e\.code\);/);
});

test('review fixes: the trigger held through a conversation still ends Focus; the tower reads to its spire; hands are cheap', () => {
  reset(); resetPad(); G.stage = 4; G.rank = 1; p.focus = 100; p.focusOn = false;
  const gp = { id: 'Xbox (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  pads = [gp];
  let clock = 5000; const step = () => { clock += 1000 / 60; pollPad(clock); if (!G.dialog) updatePlayer(1 / 60); endFrame(); };
  step();
  gp.buttons[6] = { pressed: true, value: 1 }; step(); assert.ok(p.focusOn, 'squeezed: Focus');
  G.dialog = { pages: ['x'], idx: 0 }; step(); step();
  gp.buttons[6] = { pressed: false, value: 0 }; step(); step();        // let go during the conversation
  G.dialog = null; step(); step();
  assert.ok(!p.focusOn, 'back on the street: Focus ended, not left on to drain');
  pads = []; resetPad();
  // Sight lines and the camera treat the tower's tiles as tall as its spire.
  assert.ok(TW.TOWER_SIGHT >= 8 && TW.TOWER_SIGHT < TW.TOP);
  assert.match(src('render3d.js'), /heightGrid\[i\] = KERB \+ TOWER_SIGHT \* TOWER_K/);
  // One mesh a hand, one material a colour.
  assert.match(src('render3d.js'), /new THREE\.Mesh\(mergeGeometries\(parts\.map\(q => q\.index \? q\.toNonIndexed\(\) : q\)\), handMat\(c\)\)/);
});

/* ---------- Round 3: the Chrome QA lows ---------- */

test('QA C: the camera stops at the tower, not cut through it; the clock shot comes when she looks and at four eleven', async () => {
  const R = src('render3d.js'), C = src('climax.js');
  // Cut away by the street's wall cut, the brick vanished and the quoins floated (shot 07). The tower is never cut;
  // the boom is shortened against it instead, as a wall is outside town.
  assert.doesNotMatch(R, /tw\.traverse\(clipWall\)/);
  assert.match(R, /const free = town \? clearance\(solidTower,/);
  assert.match(R, /G\.dialog\?\.shot === 'clock' \|\| G\.clockLook > G\.t/);
  // The tick turns the camera to the tower, and the objective stops saying "Sit with your father" once she is sitting.
  assert.match(C, /scene = \{ t: 0, step: 0, a \}; G\.objective = L\.STEP6\.listen;\s*\n\s*G\.clockLook = G\.t \+/);
  assert.match(C, /if \(scene\) \{ G\.objective = L\.STEP6\.listen;/);
  const { STEP6 } = await import(S + 'script/climax.js');
  assert.doesNotMatch(STEP6.listen, /^Sit/);
});

test('QA C: Control never possesses the one Iris is convincing, waking or walking out; a repeated feed line is one row', () => {
  reset(); G.stage = 4;
  const r = G.residents.find(c => !c.kin && !c.authored && !c.bot && !c.tobiah && !c.of && c.alive !== false);
  r.x = p.x + 200; r.y = p.y; r.dazed = false; r.awake = false; r.roof = false; r.act = { type: 'idle' };
  r.doubt = 0; r.cracked = false; G.flowWho = null; G.markWho = null;
  const before = ag.hostable(r, p);
  G.flowWho = r;
  assert.equal(ag.hostable(r, p), false, 'the objective\'s one is never taken');
  assert.notEqual(ag.hostFor(p), r);
  G.flowWho = null; G.markWho = r;
  assert.equal(ag.hostable(r, p), false, 'nor the one the marks and the map point at');
  G.markWho = null; assert.equal(ag.hostable(r, p), before);
  // "Max: Holding them. Move!" four times in a row in the feed: one row, counted.
  return import(S + 'state.js').then(({ feed }) => {
    G.feed.length = 0;
    for (let i = 0; i < 4; i++) { feed('Max: Holding them. Move!', 'good'); G.t += 1; }
    assert.equal(G.feed.length, 1); assert.equal(G.feed[0].n, 4);
    feed('Something else'); feed('Max: Holding them. Move!', 'good');
    assert.equal(G.feed.length, 3, 'a line said again after another is a new row');
  });
});

// Batch E, the UI half (2026-12-24 full-flow QA): STOP TRAFFIC against the Warden, the volumes, the Settings tabs,
// the pause's Quit to title, the completed mark, the title's keys, the escort hacks' "no target", the plain unlock
// line, Y with nothing offered, the maps' words, and the phone's edge tag clear of round buttons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });

function recorder() {
  const st = [{ a: 1, x: 0, y: 0 }], said = [];
  const top = () => st[st.length - 1];
  const o = {
    said, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px sans', textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px', lineJoin: 'miter',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (st.length === 0) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { const t = top(); t.a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; },
    getTransform() { const t = top(); return { a: t.a, d: t.a, e: t.x, f: t.y }; },
    rotate() {}, setTransform() {}, resetTransform() {}, setLineDash() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() {}, clip() {}, quadraticCurveTo() {}, bezierCurveTo() {}, strokeRect() {}, strokeText() {}, clearRect() {}, drawImage() {}, fill() {}, fillRect() {},
    fillText(s, x, y) { const t = top(); if (o.globalAlpha > 0.05) said.push({ s: String(s), x: t.x + x * t.a, y: t.y + y * t.a, color: o.fillStyle }); },
    measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => null,
  };
  return o;
}
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; this.ctx = recorder(); } getContext() { return this.ctx; } };

const S = new URL('../src/', import.meta.url).href;
const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame, useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { setSetting, getSetting, forgetSettings, SETTINGS } = await import(S + 'settings.js');
const H = await import(S + 'hacks.js');
const tk = await import(S + 'tick.js');
const D = await import(S + 'deep.js');
const MAP = await import(S + 'ui/map.js');
const menu = await import(S + 'ui/menu.js');
const { zones, clearZones } = await import(S + 'ui/zones.js');
const CP = await import(S + 'checkpoint.js');
const AU = await import(S + 'audio.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory();
const p = G.player;

function street(stage = 4) {
  Object.assign(G, { started: true, stage, act: 1, realm: 'sim', control: 'wren', watch: null, dialog: null, help: false, menu: null, over: null, code: false, padLost: false,
    registrar: null, stand: null, beat: null, marks: [], is3d: true, camYaw: 0, tempExit: 0, exitDoor: null, goHere: null, calm: false, hint: null, fade: null });
  G.ushers = [];
  for (const r of G.residents) { r.away = false; r.dazed = false; r.steady = false; r.follow = false; r.dying = false; }
  p.x = home.door.x; p.y = home.door.y + 6; p.facing = 0; p.away = false; p.ko = 0;
  G.op.unlocked = true; G.op.down = 0; G.op.slack = 100; G.op.slackMax = 100; G.op.auto = true;
  D.deep.trace = 0; D.deep.shut = 0; G.feed.length = 0; G.floaters.length = 0; G.tickLine = null; G.t += 30;
  G.story.metArgus = false;
  H.initHacks(); tk.initTick();
  MAP.setMapWho(null); MAP.resetLadder();
  useDevice('keys'); mem.clear(); forgetSettings(); pressed.clear();
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- E4: STOP TRAFFIC against the Warden ---------- */

test('E4: with the Warden out, her 3 jams the crossing nearest the Warden, and the Warden wades through it', () => {
  street(5); G.act = 3;
  // Iris at one junction; the Warden at another still in Max's reach of her.
  const J = H.JUNCS;
  let a = null, b = null;
  for (const x of J) for (const y of J) if (x !== y && dist(x, y) > 250 && dist(x, y) < H.HK.reach - 40) { a = x; b = y; break; }
  assert.ok(a && b, 'two junctions within reach of each other');
  p.x = a.x + 20; p.y = a.y + 20;
  const K = { kind: 'registrar', id: 'reg', alive: true, leaving: false, spawnT: 0, x: b.x + 10, y: b.y, r: 14 };
  G.registrar = K; G.ents.push(K);
  try {
    const ask = tk.askMax(3);
    assert.equal(ask.no, null, 'not refused: ' + ask.no);
    assert.equal(ask.tg, b, 'aimed at the crossing by the Warden, not the one by Iris');
    // The Warden standing on the crossing does not bounce it (it does for a Watcher).
    for (let i = 0; i < 40; i++) H.updateHacks(0.05);
    assert.equal(G.hacks.jams.length, 1, 'the jam is down');
    assert.ok(H.jamPace(K) < 1, 'the Warden is slowed in it');
    assert.equal(G.tickLine?.text, H.WARDEN_JAM, 'and Max says so');
  } finally { G.ents.splice(G.ents.indexOf(K), 1); G.registrar = null; }
});

test('E4: with the Warden standing in no crossing in reach, her 3 is refused and costs nothing', () => {
  street(5); G.act = 3;
  const a = H.JUNCS[5]; p.x = a.x + 20; p.y = a.y + 20;
  // Half way between two crossings along a road: farther than a jam's reach from either.
  const b = H.JUNCS.find(j => j !== a && Math.abs(j.y - a.y) < 1 && dist(j, a) < H.HK.reach);
  const K = { kind: 'registrar', id: 'reg', alive: true, leaving: false, spawnT: 0, x: (a.x + b.x) / 2, y: a.y + 200, r: 14 };
  assert.ok(H.JUNCS.every(j => dist(j, K) >= H.HK.jamR), 'the Warden is clear of every crossing');
  G.registrar = K; G.ents.push(K);
  try {
    const slack = G.op.slack, ask = tk.askMax(3);
    assert.match(ask.no, /no crossing near the Warden/);
    assert.equal(G.op.slack, slack, 'nothing spent'); assert.equal(G.hacks.up, null, 'no upload');
  } finally { G.ents.splice(G.ents.indexOf(K), 1); G.registrar = null; }
});

test('Quit to title with a save that cannot be written: no reload, the pause stays, and later saves still go through', () => {
  street(4);
  const real = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() { throw new Error('quota'); }, removeItem() {} } });
  let reloaded = 0;
  try { assert.equal(CP.quitToTitle(() => { reloaded++; }), false); } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: real }); }
  assert.equal(reloaded, 0, 'stays in the game');
  assert.equal(CP.writeNow(false), true, 'nothing is held: the next save is written');
  assert.match(src('ui/menu.js'), /if \(quitToTitle\(\)\) resume\(\); else if \(G\.menu\) G\.menu\.saveFail/);
});

test('the notes send Hunger to Settings › Play', () => {
  assert.match(src('camp.js'), /Settings › Play\)/);
  assert.doesNotMatch(src('camp.js') + src('story.js'), /Settings › Progress/);
});

test('E4: with no Warden, her 3 still jams the crossing nearest her', () => {
  street(5); G.act = 3;
  const a = H.JUNCS[5]; p.x = a.x + 20; p.y = a.y + 20;
  const ask = tk.askMax(3);
  assert.equal(ask.tg, H.JUNCS.filter(H.inReach).sort((x, y) => dist(x, p) - dist(y, p))[0]);
});

/* ---------- the plain unlock line; Y with nothing offered; NO TARGET ---------- */

test('a locked hack says when it unlocks, plainly, with one colon at most', () => {
  street(4);
  tk.askMax(2);
  const line = G.feed.map(f => f.text).find(t => /OPEN DOOR/.test(t));
  assert.equal(line, '2 OPEN DOOR unlocks after your first rescue.');
  assert.ok(!/not yet/.test(line) && (line.match(/:/g) || []).length === 0);
  for (const id of H.ORDER) assert.ok(H.UNLOCKS[id], id + ' has an unlock line');
});

test('Y with no offer standing: a small mark over her every time, and a deny sound', () => {
  street(4);
  G.tick.offer = null;
  for (let i = 0; i < 2; i++) {
    pressed.add('KeyY'); tk.updateTick(0.016); endFrame();
    assert.equal(G.floaters.filter(f => f.text === tk.NO_OFFER).length, 1, 'press ' + (i + 1) + ': one mark, not stacked');
  }
});

test('MASK and DOOR OUT read NO TARGET with nobody walking out, and READY once someone is', () => {
  street(4); G.story.metArgus = true;
  const rows = H.hackRows(), mask = rows.find(r => r.id === 'mask'), exit = rows.find(r => r.id === 'exit');
  assert.equal(mask.state, 'notarget'); assert.equal(exit.state, 'notarget');
  assert.match(mask.why, /nobody/); assert.ok(exit.why.length > 0);
  const r = G.residents.find(x => !x.authored);
  Object.assign(r, { dazed: true, steady: true, alive: true, out: false, dying: false });
  assert.equal(H.hackRows().find(x => x.id === 'mask').state, 'ready');
  r.dazed = r.steady = false;
  assert.match(src('ui/feed.js'), /notarget: NO_TARGET/); assert.equal(H.NO_TARGET, 'NO TARGET');
});

/* ---------- E7: volumes ---------- */

test('E7: master, music and effects are settings, kept, and shape the mix', () => {
  street(4);
  for (const k of ['volMaster', 'volMusic', 'volEffects']) assert.ok(SETTINGS.includes(k));
  setSetting('volMaster', 0.5); setSetting('volMusic', 0.2); setSetting('volEffects', 0);
  assert.equal(mem.get('volMaster'), '0.5');
  const m = AU.mix();
  assert.equal(m.master, AU.MIX.master * 0.5); assert.equal(m.music, 0.2); assert.equal(m.sfx, 0); assert.equal(m.fx, 0);
  assert.equal(AU.mix(getSetting, true).master, 0, '?mute still silences');
  assert.match(src('audio.js'), /set\(musBus\.gain, lv\.mus \* m\.music/);
  assert.match(src('audio.js'), /set\(ambBus\.gain, lv\.amb \* m\.fx/);
});

test('E7 + Settings: the SOUND tab works by keys; tabs follow the device; Hunger is under PLAY, not PROGRESS', () => {
  street(4);
  useDevice('keys');
  assert.deepEqual(menu.settingsTabs(), ['CAMERA', 'GAME', 'PLAY', 'SOUND', 'PROGRESS', 'TOUCH']);
  useDevice('touch');
  assert.deepEqual(menu.settingsTabs(), ['TOUCH', 'CAMERA', 'GAME', 'PLAY', 'SOUND', 'PROGRESS']);
  useDevice('keys');
  menu.openSettings('pause');
  assert.equal(G.menu.tab, 0);
  const key = code => { pressed.add(code); menu.updateMenu(); endFrame(); };
  key('PageDown'); key('PageDown'); key('PageDown');
  assert.equal(menu.settingsTabs()[G.menu.tab], 'SOUND');
  G.menu.sel = 0; key('ArrowLeft');
  assert.equal(getSetting('volMaster'), 0.95, 'left turns the master down a step');
  key('ArrowDown'); key('ArrowLeft'); key('ArrowLeft');
  assert.ok(Math.abs(getSetting('volMusic') - 0.7) < 1e-9);
  // Drawn: three sliders, each a drag zone (a finger), and the key hint on a line of its own at the foot.
  const c = recorder(); clearZones(); G.menu.preview = 0; menu.drawMenu(c, 1000, 640);
  for (const k of ['volMaster', 'volMusic', 'volEffects']) assert.ok(zones().some(z => z.key === 'drag' + k), k + ' can be dragged');
  const hint = c.said.find(s => /TABS/.test(s.s));
  assert.ok(hint && hint.y > 600, 'the key hint sits at the foot, not crushed beside the tabs');
  // PLAY holds hunger; PROGRESS only the two that throw something away.
  G.menu.tab = menu.settingsTabs().indexOf('PLAY'); clearZones(); menu.drawMenu(c, 1000, 640);
  assert.ok(c.said.some(s => s.s === 'Hunger'));
  const c2 = recorder(); G.menu.tab = menu.settingsTabs().indexOf('PROGRESS'); clearZones(); menu.drawMenu(c2, 1000, 640);
  assert.ok(!c2.said.some(s => s.s === 'Hunger' || s.s === 'Wider dodge window'));
  G.menu = null; G.help = false;
});

/* ---------- pause: Quit to title; the completed mark; the title's keys ---------- */

test('the pause has Quit to title, asked twice; it saves the story first and goes back to the title', () => {
  street(4);
  menu.openPause();
  const c = recorder(); clearZones(); menu.drawMenu(c, 1000, 640);
  assert.ok(c.said.some(s => s.s === 'Quit to title'));
  let reloaded = 0;
  const ok = CP.quitToTitle(() => { reloaded++; });
  assert.equal(reloaded, 1); assert.equal(ok, true);
  assert.ok(mem.has(CP.SAVE_KEY), 'the story is saved for Continue');
  assert.match(src('ui/menu.js'), /name: 'Quit to title', kind: 'action', confirm: true/);
  G.menu = null; G.help = false;
});

test('an ending reached is remembered and marked on the title', () => {
  mem.clear();
  assert.equal(CP.doneInfo(), null);
  G.over = { win: true, title: 'Logged out', lines: [] };
  CP.updateCheckpoint(0.016); CP.updateCheckpoint(0.016);
  assert.deepEqual(CP.doneInfo(), { n: 1, last: 'Logged out' }, 'once per ending, not per frame');
  G.over = null;
  CP.readTitle();
  assert.match(CP.doneText(), /COMPLETED/); assert.match(CP.doneText(), /LOGGED OUT/);
  assert.match(src('ui/screens.js'), /label\(c, done, 0, headAt/);           // (over Continue, as high as a note is under it: Batch I)
});

test('the title footer offers only keys that work there: V switches the calm camera, H is not offered', () => {
  assert.match(src('ui/screens.js'), /pick\('V   Calm camera' \+ \(G\.calm \? ' on' : ''\), ''\)/);
  assert.doesNotMatch(src('ui/screens.js'), /\{HELP\}   Field notes/);
  assert.match(src('main.js'), /if \(hit\('KeyV'\)\) \{ toggleCalm\(true\); sfx\('ui'\); \}/);
  const was = !!G.calm; menu.toggleCalm(true); assert.equal(G.calm, !was); menu.toggleCalm(true);
});

/* ---------- maps ---------- */

test('maps: the way out keeps off the clock face; no person\'s name sits on a shop mark; the heading says what is next', () => {
  for (const [w, h, dev] of [[667, 375, 'touch'], [1440, 900, 'keys']]) {
    street(4); useDevice(dev);
    for (const r of G.residents.filter(r => r.authored)) r.met = true;
    MAP.openMap();
    MAP.drawMapPanel(recorder(), w, h, 1, (a, b) => new OffscreenCanvas(a, b));
    const { boxes, map } = MAP.mapLayout, s = map.s, lm = MAP.landmarkBoxes(s), face = lm.face[0];
    const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    for (const b of boxes) assert.ok(!over(b, face), `${w}x${h}: "${b.s}" is on the clock face`);
    assert.ok(boxes.some(b => b.s === 'way out'), `${w}x${h}: the way out is named`);
    // On the desktop map there is room for every name clear of the shops' marks (a phone may have to touch one).
    if (w > 1000) for (const b of boxes.filter(b => /home$|^Home$|^way out$/.test(b.s))) for (const g of lm.shops) assert.ok(!over(b, g), `${w}x${h}: "${b.s}" on a shop's mark`);
    MAP.closeMap();
  }
  const tw = world.plaza.tower, m = MAP.offFace({ kind: 'exitPlain', ...MAP.exitSpot() }, 0.4, 9.6);
  assert.ok(Math.hypot(m.x - tw.x, m.y - tw.y) * 0.4 >= MAP.FACE_R * 0.4 + 9.6, 'the ring clears the face');
  assert.equal(MAP.mapHeading('West Side', { kind: 'person', label: 'Ines' }), 'You are in West Side  ·  Next: Ines');
  assert.equal(MAP.mapHeading('West Side', { kind: 'place', label: 'the clock tower' }), 'You are in West Side  ·  Try: the clock tower');
  useDevice('keys');
});

test('phone: an edge tag keeps off a round button (the floating MAX swap) and its name', async () => {
  street(4);
  const F = await import(S + 'ui/field.js');
  const { pad: touchPad } = await import(S + 'touch.js');
  const saved = touchPad.buttons.slice();
  touchPad.buttons.length = 0; touchPad.buttons.push({ id: 'max', x: 600, y: 300, r: 34 });
  F.taken.length = 0;
  const box = F.placeTag(recorder(), 'Amara · 22m', 600, 300, true, 844, 390, 1);
  const bt = [600 - 40, 300 - 40, 600 + 40, 300 + 34 + F.BUTTON_NAME + 6];
  assert.ok(!(box[0] < bt[2] && box[2] > bt[0] && box[1] < bt[3] && box[3] > bt[1]), 'the tag moved off the button: ' + box.map(Math.round));
  touchPad.buttons.length = 0; touchPad.buttons.push(...saved);
});

test('the awning thins only when looked down on from close by', async () => {
  const C = await import(S + 'city3d.js').catch(() => null);
  if (!C) { assert.match(src('city3d.js'), /awningVeil\(new THREE\.MeshStandardMaterial/); return; }
  assert.equal(C.awningFade(0.5, 6), 0, 'level: whole');
  assert.ok(C.awningFade(5, 6) > 0.5, 'from above and close: thinned');
  assert.equal(C.awningFade(9, 12), 0, 'far: whole');
});

// Browser QA (Batch E): on a phone an arrow pointing right sat at the screen's edge under the offer button, and its name
// was pushed in toward the middle, far from it. The arrow keeps clear of the buttons, and its name stays beside it.
test('phone: an edge arrow keeps off the buttons and its name stays beside it', async () => {
  street(4);
  const F = await import(S + 'ui/field.js');
  const { pad: touchPad } = await import(S + 'touch.js');
  const saved = touchPad.buttons.slice();
  // A landscape phone: the right column of buttons, the offer button by the edge and the floating swap inside it.
  touchPad.buttons.length = 0;
  touchPad.buttons.push({ id: 'offer', x: 812, y: 120, r: 30 }, { id: 'max', x: 535, y: 150, r: 30 }, { id: 'focus', x: 790, y: 230, r: 30 }, { id: 'strike', x: 790, y: 330, r: 34 });
  const hit = (b, list) => list.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  for (const ang of [0, 0.15, -0.15, 0.4, -0.4]) {
    F.taken.length = 0;
    F.taken.push([494, 276, 606, 306]);                   // the interact prompt's label, as in the browser
    const prompt = F.taken[0];
    const out = F.placeArrow(recorder(), Math.cos(ang), Math.sin(ang), 'Amara · 29m', 844, 390, 1, true);
    const btn = F.thumbBoxesNow();
    const ab = [out.x - 30, out.y - 12, out.x + 8, out.y + 12];
    assert.ok(!hit(ab, btn), `angle ${ang}: the arrow is clear of the buttons (${Math.round(out.x)}, ${Math.round(out.y)})`);
    const tb = [out.tag[0] - 50, out.tag[1] - 15, out.tag[0] + 50, out.tag[1] + 15];
    assert.ok(!hit(tb, btn) && !hit(tb, [prompt]), `angle ${ang}: the name is clear of the buttons and the prompt`);
    assert.ok(Math.hypot(out.tag[0] - out.x, out.tag[1] - out.y) < 130, `angle ${ang}: the name is beside its arrow (${out.tag.map(Math.round)} vs ${Math.round(out.x)}, ${Math.round(out.y)})`);
  }
  // A desktop is as before: the arrow at the edge.
  F.taken.length = 0;
  const d = F.placeArrow(recorder(), 1, 0, 'Amara · 29m', 1440, 900, 1, false);
  assert.equal(Math.round(d.x), 1440 - 40);
  touchPad.buttons.length = 0; touchPad.buttons.push(...saved);
});

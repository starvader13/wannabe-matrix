// Batch C, the map half (2026-12-24): the mini-map's city drawn once per size (the 86 ms frame was the old plate
// redrawn whenever a fight shrank the map and again when it grew back), its markers filtered by the colour language
// and the quiet HUD, the objective's target and the help ladder's gold "go here", the full map on M (Esc and M close
// it, pad START held, a tap on the mini-map), and the street's way-finding (corner signs and banners).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });

// A canvas that draws nothing and counts: fills, words, and the bitmaps copied onto it.
function recorder() {
  const st = [{ a: 1, x: 0, y: 0 }], said = [], fills = [], images = [];
  const top = () => st[st.length - 1];
  const o = {
    said, fills, images, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px sans', textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px', lineJoin: 'miter',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (st.length === 0) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { const t = top(); t.a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; },
    getTransform() { const t = top(); return { a: t.a, d: t.a, e: t.x, f: t.y }; },
    rotate() {}, setTransform() {}, resetTransform() {}, setLineDash() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() {}, clip() {}, quadraticCurveTo() {}, bezierCurveTo() {}, strokeRect() {}, strokeText() {}, clearRect() {},
    drawImage(img) { images.push(img); },
    fill() { fills.push(o.fillStyle); }, fillRect() { fills.push(o.fillStyle); },
    fillText(s, x, y) { const t = top(); if (o.globalAlpha > 0.05) said.push({ s: String(s), x: t.x + x * t.a, y: t.y + y * t.a, color: o.fillStyle }); },
    measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
  };
  return o;
}
// Offscreen bitmaps for the cached layers: each one is a recorder of its own, so what was drawn into it can be read.
const bitmaps = [];
globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; this.ctx = recorder(); bitmaps.push(this); } getContext() { return this.ctx; } };

const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame, escOnce, mapEsc, useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { setSetting, forgetSettings } = await import(S + 'settings.js');
const { drawHUD } = await import(S + 'ui.js');
const MAP = await import(S + 'ui/map.js');
const { updateMenu, escPause, openPause, drawMenu } = await import(S + 'ui/menu.js');
const { zones, clearZones } = await import(S + 'ui/zones.js');
const { RED } = await import(S + 'ui/paint.js');
const { STREETS, PARKS } = await import(S + 'names.js');
const { PROMPTS } = await import(S + 'prompts.js');
const WF = await import(S + 'wayfind.js');
const { updateGuide, resetGuide } = await import(S + 'guide.js');
const { LEADS } = await import(S + 'story.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory();
const p = G.player;

function street(stage = 4) {
  Object.assign(G, { started: true, stage, realm: 'sim', control: 'wren', watch: null, dialog: null, help: false, menu: null, over: null, code: false, padLost: false,
    registrar: null, stand: null, beat: null, marks: [], is3d: true, camYaw: 0, tempExit: 0, exitDoor: null, goHere: null, calm: true, hint: null, fade: null });
  G.ushers = [];
  for (const r of G.residents) { r.away = false; r.dazed = false; r.steady = false; r.follow = false; r.dying = false; }
  p.x = home.door.x; p.y = home.door.y + 6; p.facing = 0;
  MAP.setMapWho(null); MAP.resetLadder();
  useDevice('keys'); mem.clear(); forgetSettings(); pressed.clear();
}
const kinds = list => list.map(m => m.kind);

/* ---------- the city layer ---------- */

test('the city is drawn once per size: a fight shrinking the mini-map and growing it back redraws nothing', () => {
  street();
  MAP.forgetLayers();
  const d = { touch: false, compact: false, combat: false, real: false, lefty: false, corner: 0 };
  const before = MAP.layerStats.draws;
  const make = (w, h) => new OffscreenCanvas(w, h);
  MAP.miniMap(recorder(), 1440, 900, null, d, 1, make);
  const first = MAP.layerStats.draws - before;
  assert.ok(first <= 2, 'the first frame draws the map and warms the fight size, no more: ' + first);
  for (let i = 0; i < 20; i++) { d.combat = i % 2 === 0; MAP.miniMap(recorder(), 1440, 900, null, d, 1, make); }
  assert.equal(MAP.layerStats.draws - before, first, 'twenty frames in and out of a fight: no redraw');
  // A frame copies the city and draws only its markers: a few dozen fills, not the thousands the city takes.
  const r = recorder();
  MAP.miniMap(r, 1440, 900, null, d, 1, make);
  assert.equal(r.images.length, 1, 'the city is one copied bitmap');
  const city = bitmaps[bitmaps.length - 1].ctx.fills.length;
  assert.ok(r.fills.length < 120 && city > 400, `per frame ${r.fills.length} fills, the city itself ${city}`);
});

test('the mini-map tells blocks apart: each kind its own colour, roads, zebras, parks and the tower', () => {
  MAP.forgetLayers(); bitmaps.length = 0;
  MAP.layer(178, 178 * world.PH / world.PW, 2, false, (w, h) => new OffscreenCanvas(w, h));
  const fills = new Set(bitmaps[0].ctx.fills);
  const types = new Set(world.buildings.map(b => b.type));
  assert.ok(types.size >= 5, 'the city has homes, cafés, workshops, offices and arcades');
  for (const t of types) assert.ok(fills.has(MAP.BLOCK[t].fill), t + ' is drawn in its own colour');
  assert.equal(new Set(Object.values(MAP.BLOCK).map(b => b.fill)).size, 5, 'five kinds, five colours');
  for (const c of ['#22262a', '#b9b6a8', '#41503a', '#e9dfc6']) assert.ok(fills.has(c), 'road, zebra, park and tower: ' + c);
  // No block is a marker's colour.
  for (const b of Object.values(MAP.BLOCK)) for (const m of [MAP.GOAL, MAP.SEAM, RED]) assert.notEqual(b.fill.toLowerCase(), m.toLowerCase());
});

/* ---------- markers ---------- */

test('the quiet mini-map: Iris, threats and allies; nobody else until More HUD info', () => {
  street();
  const u = { kind: 'usher', x: p.x + 200, y: p.y, alive: true, target: p }, gone = { kind: 'usher', x: p.x - 200, y: p.y, alive: true, leaving: true };
  G.ushers = [u, gone];
  const ally = G.residents.find(r => !r.authored && !r.kin);
  ally.dazed = ally.steady = ally.follow = true;
  const quiet = MAP.marks(false, false);
  assert.equal(quiet.filter(m => m.kind === 'watcher').length, 1, 'the Watcher out to get her, not the one leaving');
  assert.ok(quiet.every(m => m.kind !== 'resident' && m.kind !== 'standin'), 'no crowd on the quiet map');
  assert.ok(kinds(quiet).includes('ally') && kinds(quiet).includes('iris'));
  const iris = quiet.find(m => m.kind === 'iris');
  p.facing = 1.2; assert.equal(MAP.marks(false, false).find(m => m.kind === 'iris').facing, 1.2, 'the arrow points where she faces');
  for (const m of quiet) {
    if (m.kind === 'watcher' || m.kind === 'warden' || m.kind === 'told') assert.equal(m.color, RED);
    else assert.notEqual(m.color, RED, m.kind + ' is not danger: not red');
  }
  assert.equal(iris.color, '#fff5dc', 'Iris is white');
  const more = MAP.marks(false, true);
  assert.ok(kinds(more).includes('resident'), 'More HUD info: the street is back');
  assert.ok(kinds(more).filter(k => k === 'watcher').length === 2, 'and every Watcher');
});

test('the objective: the one to see is green; in step 0 the lead is a gold ring, on the mini-map after 45 s idle', () => {
  street(4);
  const who = G.residents.find(r => r.authored);
  MAP.setMapWho(who);
  let m = MAP.marks(false, false), pin = m.filter(x => x.kind === 'sleeper');
  assert.equal(pin.length, 1, 'only the objective\'s sleeper is pinned'); assert.equal(pin[0].color, MAP.GOAL);
  // Walking someone out: the way out is the goal, green.
  who.dazed = who.steady = who.follow = true;
  assert.equal(MAP.goal().kind, 'exit');
  assert.ok(MAP.marks(false, false).some(x => x.kind === 'exit' && x.color === MAP.GOAL));
  who.dazed = who.steady = who.follow = false;
  // Step 0, nothing found yet: the next lead is the clock tower.
  street(0); G.clues = []; G.t = 100; resetGuide();
  const g = MAP.goal();
  assert.equal(g.kind, 'place'); assert.equal(g.label, 'the clock tower');
  assert.ok(MAP.marks(true, false).some(x => x.kind === 'goto' && x.color === MAP.SEAM), 'the full map shows the lead at once, gold');
  assert.ok(!MAP.marks(false, false).some(x => x.kind === 'goto'), 'the mini-map waits');
  updateGuide(61, LEADS);
  assert.ok(MAP.marks(false, false).some(x => x.kind === 'goto' && x.color === MAP.SEAM), 'the guide\'s ladder marks it: the gold ring comes up on the mini-map');
  G.clues = ['clock']; updateGuide(0.01, LEADS);
  assert.ok(!MAP.marks(false, false).some(x => x.kind === 'goto'), 'a clue found: the ladder starts again');
  assert.match(MAP.goal().label, /father/, 'and the next lead is the café');
  // Someone else (a lesson) pins a place: gold, at once.
  G.goHere = { x: 500, y: 500, label: 'the Quiet Yard' };
  assert.ok(MAP.marks(false, false).some(x => x.kind === 'goto' && x.x === 500));
  G.goHere = null;
  // The guidance half's help ladder (G.guide.mark, src/guide.js): a gold ring on both maps, at once; absent, nothing.
  G.guide = { mark: { x: 640, y: 320, label: 'the clock tower' } };
  for (const full of [false, true]) assert.ok(MAP.marks(full, false).some(x => x.kind === 'goto' && x.x === 640 && x.color === MAP.SEAM), 'the guide\'s mark, gold' + (full ? ' (full map)' : ''));
  G.guide = { mark: null }; assert.doesNotThrow(() => MAP.marks(false, false));
  delete G.guide; G.clues = [];
});

test('the full map: districts, streets, parks, landmarks, a legend, known homes; never in the Hall', () => {
  street(4);
  bitmaps.length = 0; MAP.forgetLayers();
  const who = G.residents.find(r => r.authored);
  who.met = true;
  assert.ok(MAP.openMap(), 'M opens it on the street');
  const r = recorder();
  MAP.drawMapPanel(r, 1440, 900, 1, (w, h) => new OffscreenCanvas(w, h));
  const inMap = bitmaps.flatMap(b => b.ctx.said.map(t => t.s)), onTop = r.said.map(t => t.s), all = inMap.concat(onTop).join(' | ');
  for (const w of ['WEST SIDE', 'CLOCK SQUARE', 'EAST SIDE', 'Clock tower', 'Café', 'Arcade', ...STREETS.ns, ...STREETS.we, ...PARKS]) assert.ok(all.includes(w), 'the map names ' + w);
  for (const w of ['THE MAP', 'Homes', 'Go here', 'The way out', 'Walking with you']) assert.ok(all.includes(w), 'the legend says ' + w);
  assert.ok(onTop.includes(who.name + "'s home"), 'a sleeper Iris has met: her home is on the map');
  assert.ok(onTop.some(s => /closes the map/.test(s)), 'and how to close it');
  MAP.closeMap();
  street(4); G.realm = 'real';
  assert.ok(!MAP.openMap(), 'no map of the street in the Hall');
  street(4); G.control = 'tick'; assert.ok(!MAP.openMap(), 'nor playing Max');
  street(4); G.dialog = { pages: [''] }; assert.ok(!MAP.openMap(), 'nor in a conversation');
});

/* ---------- M and Esc ---------- */

test('M opens the map and M closes it; Esc closes it and does not open the pause; the world waits', () => {
  street(4);
  assert.ok(MAP.openMap());
  assert.ok(G.help && G.menu.screen === 'map', 'it rides on the pause (G.help): the game clock stops');
  pressed.add('KeyM'); updateMenu(); endFrame();
  assert.ok(!G.help && !G.menu, 'M again: closed');
  MAP.openMap();
  pressed.add('Escape'); updateMenu();
  assert.ok(!G.help && !G.menu, 'Esc: closed');
  assert.ok(!escPause(), 'the same Esc does not open the pause the frame the map closed');
  endFrame();
  // With the mouse captured the browser keeps the Esc and lets the mouse go: that release is the Esc that closes it.
  MAP.openMap();
  const doc = { hidden: false, hasFocus: () => true };
  assert.ok(mapEsc(doc), 'a capture lost with the map up is its Esc');
  escOnce('lock'); updateMenu(); endFrame();
  assert.ok(!G.help && !G.menu, 'closed by the mouse being let go');
  assert.ok(!mapEsc(doc), 'and only while the map is up');
  // The pause menu has a Map row.
  openPause();
  const r = recorder(); drawMenu(r, 1440, 900);
  assert.ok(r.said.some(t => t.s === 'Map'), 'the pause menu has a Map row');
  G.menu = null; G.help = false;
  assert.equal(PROMPTS.map[0], 'M', 'the key hint reads M');
  assert.match(PROMPTS.map[1], /hold/, 'and the pad holds START');
});

test('a tap on the mini-map opens the full map (touch)', async () => {
  street(4);
  const { touchDown, touchUp, resetTouch } = await import(S + 'touch.js');
  resetTouch(); useDevice('touch');
  clearZones();
  G.dpr = 1;
  drawHUD(recorder(), 844, 390, null);
  const z = zones().find(z => z.key === 'minimap');
  assert.ok(z, 'the mini-map is a place to tap');
  const t0 = 1e6;
  touchDown(7, z.x + z.w / 2, z.y + z.h / 2, t0); touchUp(7, z.x + z.w / 2, z.y + z.h / 2, t0 + 80);
  assert.ok(G.menu?.screen === 'map', 'the full map is up');
  MAP.closeMap(); useDevice('keys');
});

/* ---------- the street ---------- */

test('every junction inside the district has its two street names on a corner; the other corners fly banners', () => {
  const { signs, banners } = WF.corners();
  assert.equal(signs.length, 40); assert.equal(banners.length, 40);
  const junctions = new Set(signs.map(s => s.ns + ',' + s.we));
  for (let ns = 1; ns < STREETS.ns.length - 1; ns++) for (let we = 1; we < STREETS.we.length - 1; we++) assert.ok(junctions.has(ns + ',' + we), `the corner of ${STREETS.ns[ns]} and ${STREETS.we[we]} is signed`);
  for (const s of signs) { assert.ok(STREETS.ns[s.ns] && STREETS.we[s.we]); assert.ok(s.area >= 0 && s.area <= 2); }
  // The part of town is the map's: west of the first edge the West Side, past the second the East Side.
  assert.ok(banners.some(b => b.area === 0) && banners.some(b => b.area === 1) && banners.some(b => b.area === 2));
  assert.equal(new Set(WF.ACCENT).size, 3);
  for (const c of WF.ACCENT) for (const m of [MAP.GOAL, MAP.SEAM, RED]) assert.notEqual(c, m, 'a district accent is never a marker colour');
  for (const t of ['cafe', 'workshop', 'office', 'arcade']) assert.ok(WF.ROOF_SIGN[t], t + ' has a roof sign');
});

/* ---------- the review's findings (Grok, 2026-12-24) ---------- */

test('review 1: with the mouse captured the map keeps it; only the player\'s own Esc (not the game letting go) closes it', async () => {
  street(4);
  const { shouldRelease, letGo } = await import(S + 'input.js');
  // A page with a captured pointer: exitPointerLock lets it go, as the browser does.
  const doc = { hidden: false, hasFocus: () => true, pointerLockElement: {}, exitPointerLock() { this.pointerLockElement = null; } };
  assert.ok(MAP.openMap());
  assert.equal(shouldRelease(), false, 'the 3D view does not let the mouse go for the map');
  G.menu = { screen: 'pause' }; assert.equal(shouldRelease(), true, 'it does for the pause menu'); G.menu = { screen: 'map' };
  // Should anything in the game let go anyway, that release is not taken as Esc.
  assert.ok(letGo(doc, 10000)); assert.equal(doc.pointerLockElement, null);
  assert.equal(mapEsc(doc, 10100), false, 'a release the game asked for is not the player pressing Esc');
  updateMenu(); endFrame();
  assert.equal(G.menu?.screen, 'map', 'and the map stays up');
  assert.equal(mapEsc(doc, 20000), true, 'a later loss of the capture, with the map up, is the player\'s Esc');
  escOnce('lock', 20000); updateMenu(); endFrame();
  assert.ok(!G.menu && !G.help, 'which closes it');
});

test('review 2-3: west-to-east names sit over blocks, never on a crossing road; no map in a fade, and a fade closes it', () => {
  street(4);
  MAP.openMap();
  MAP.drawMapPanel(recorder(), 1440, 900, 1, (w, h) => new OffscreenCanvas(w, h));
  const { s } = MAP.mapLayout.map;
  let n = 0;
  for (const b of MAP.mapLayout.boxes.filter(b => STREETS.we.includes(b.s))) { n++; assert.ok(Math.floor((b.x0 + b.x1) / 2 / s / world.T) % 15 >= 3, b.s + ' is not drawn down a north-south road'); }
  assert.ok(n >= 6, 'the west-to-east streets are named: ' + n);
  MAP.closeMap();
  G.fade = { t: 0 }; assert.ok(!MAP.openMap(), 'no map while the picture fades between places');
  G.fade = null; assert.ok(MAP.openMap());
  G.fade = { t: 0 }; updateMenu(); endFrame();
  assert.ok(!G.menu && !G.help, 'a fade starting closes it'); G.fade = null;
});

test('review 4-8: the layer follows the city stamp and lets evicted bitmaps go; banners face their street; roof signs clear a head; a close button; N is Minds', async () => {
  street(4);
  MAP.forgetLayers();
  const make = (w, h) => new OffscreenCanvas(w, h);
  assert.equal(typeof world.cityStamp(), 'number');
  const evicted = []; for (let i = 0; i < 9; i++) evicted.push(MAP.layer(100 + i, 70, 1, false, make));
  assert.equal(evicted[0].width, 0, 'an evicted bitmap is let go at once');
  for (const f of WF.corners().banners) {
    const pose = WF.bannerPose(f);
    assert.equal(Math.abs(pose.yaw), Math.PI / 2, 'faces look along the west-to-east street');
    const y = f.y + pose.dz, iy = Math.floor((f.y - 3) / 13) * 13 + 3;
    assert.ok(f.north ? y < iy + 0.22 : y > iy + 9.78, 'it hangs out towards the street, not into the block');
  }
  for (const [t, r] of Object.entries(WF.ROOF_SIGN)) assert.ok(r.y - r.w * 96 / 512 / 2 > 1.12 + 0.4, t + ': the foot of the roof sign is well over a head');
  setSetting('hudMore', true);
  const d = { touch: false, compact: false, combat: false, real: false };
  const r = recorder(); MAP.miniMap(r, 1440, 900, null, d, 1, make);
  assert.ok(r.said.some(t => t.s === '↑ NORTH') && !r.said.some(t => t.s === 'N ↑'), 'north reads NORTH, never taken for the N key');
  setSetting('hudMore', false);
  MAP.openMap(); clearZones();
  MAP.drawMapPanel(recorder(), 844, 390, 1, make);
  const close = zones().find(z => z.key === 'mapclose');
  assert.ok(close && close.w >= 96 && close.h >= 44, 'a close button a thumb can hit');
  close.tap(); assert.ok(!G.menu);
  const fs = await import('node:fs');
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /M switches it off|M brings the model back/, 'Minds is N everywhere');
});

/* ---------- Chrome QA of Batch C (2026-12-24) ---------- */

test('QA M1: every step whose objective names a person or place has its marker on both maps', async () => {
  const { STEP6 } = await import(S + 'script/climax.js');
  const has = (full, pred) => MAP.marks(full, false).some(pred);
  const goalMark = m => ['goto', 'person', 'exit', 'sleeper', 'seam'].includes(m.kind) && m.color !== RED;
  // Step 0 (a lead with a place) and step 1 (the stranger / the tower).
  street(0); G.clues = []; G.t = 0; MAP.resetLadder();
  resetGuide(); assert.ok(has(true, goalMark), 'step 0: the lead'); updateGuide(61, LEADS); assert.ok(has(false, goalMark), 'step 0: mini-map once the guide marks it');
  street(1); assert.ok(has(true, goalMark) && has(false, goalMark), 'step 1: the stranger at the tower');
  // Step 3: the Watcher she must beat.
  street(3); G.ushers = [{ kind: 'usher', x: p.x + 90, y: p.y, alive: true, target: p }];
  assert.ok(has(false, m => m.kind === 'watcher'), 'step 3: the Watcher');
  // Step 4: someone to talk to; someone to defend; someone to walk out; someone waiting in a doorway; a seam.
  street(4); G.clues = [];
  const six = G.residents.filter(r => r.authored);
  for (const r of six) { r.doubt = 0; r.awake = false; r.away = false; }
  assert.ok(has(false, goalMark) && has(true, goalMark), 'step 4: the one to talk to');
  G.stand = { who: six[1], phase: 'warn', n: 1, spawned: 0, id: 'x', t: 5 };
  assert.ok(MAP.goal().ref === six[1] && has(false, goalMark), 'step 4: the one to defend');
  G.stand = null;
  six[2].dazed = six[2].steady = six[2].follow = true;
  assert.equal(MAP.goal().kind, 'exit'); assert.ok(has(false, m => m.kind === 'exit'), 'step 4: the way out while walking them');
  six[2].stay = true;
  assert.equal(MAP.goal().ref, six[2], 'step 4: someone waiting in a doorway is the target'); assert.ok(has(false, goalMark));
  six[2].stay = false; six[2].dazed = six[2].steady = six[2].follow = false;
  const at = { x: p.x + 300, y: p.y, alive: true };
  G.beat = { kind: 'run', at, left: 20 };
  assert.ok(has(false, m => m.kind === 'goto' && m.x === at.x && m.color === MAP.SEAM), 'step 4: the seam, gold');
  G.beat = null;
  // Step 5: the Warden (red, a threat).
  street(5); G.registrar = { x: p.x + 100, y: p.y, alive: true };
  assert.ok(has(false, m => m.kind === 'warden'), 'step 5: the Warden'); G.registrar = null;
  // Step 6: sit with your father (the window table), then walk him to the tower.
  street(6); G.objective = STEP6.sit;
  assert.ok(has(false, goalMark) && has(true, goalMark), 'step 6: sit with your father');
  assert.match(MAP.goal().label, /window table/);
  G.objective = STEP6.walk;
  assert.ok(has(false, m => m.kind === 'exit'), 'step 6: walk him to the tower');
  G.objective = STEP6.logout; G.realm = 'real';
  assert.equal(MAP.goal(), null, 'the Hall has no street map');
  street(4);
});

test('QA M2: the full map lays its words out without overlaps, phone and desktop, and fills the panel', () => {
  for (const [w, h, dev] of [[667, 375, 'touch'], [844, 390, 'touch'], [1440, 900, 'keys'], [1024, 600, 'keys']]) {
    street(4); useDevice(dev);
    const six = G.residents.filter(r => r.authored);
    for (const r of six) r.met = true;
    MAP.setMapWho(six[0]);
    MAP.openMap();
    MAP.drawMapPanel(recorder(), w, h, 1, (a, b) => new OffscreenCanvas(a, b));
    const { boxes, map } = MAP.mapLayout;
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      assert.ok(a.x0 >= 0 && a.y0 >= 0 && a.x1 <= map.w && a.y1 <= map.h, `${w}x${h}: ${a.s} stays on the map`);
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        assert.ok(!(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0), `${w}x${h}: "${a.s}" and "${b.s}" overlap`);
      }
    }
    assert.ok(boxes.some(b => b.s === 'Clock tower'), `${w}x${h}: the tower is named`);
    assert.ok(boxes.some(b => /home$/.test(b.s)), `${w}x${h}: a known home is named`);
    if (dev === 'touch') assert.ok(map.w * map.h > w * h * .55, `${w}x${h}: the map fills the panel (${Math.round(map.w)}x${Math.round(map.h)})`);
    MAP.closeMap();
  }
  useDevice('keys');
});

test('QA L4 + L7: a tag keeps off the interact prompt, and on a phone off the buttons under the thumbs', async () => {
  street(0);
  const F = await import(S + 'ui/field.js');
  const { pad: touchPad } = await import(S + 'touch.js');
  G.toScreen = (x, y, h = 0) => ({ x: (x - p.x) + 720, y: (y - p.y) * 0.6 + 450 - h * 40, behind: false });
  G.dialog = null; G.player.channel = null;
  // The café's door: Adrian's prompt, and the guide's gold "go here" a step beside it.
  G.hint = { x: p.x + 10, y: p.y, text: 'E  Talk to Adrian', kind: 'talk' };
  G.guide = { mark: { x: p.x + 50, y: p.y, label: 'THE CAFÉ', lead: 'father' }, skip: [] };
  const d = { real: false, touch: false, still: true, fg: '#fff5dc', phase: 0 };
  F.field(recorder(), 1440, 900, 1, d, { who: null });
  const [prompt, ...rest] = F.taken;
  assert.ok(rest.length >= 1, 'the gold tag was drawn');
  for (const b of rest) assert.ok(!(b[0] < prompt[2] && b[2] > prompt[0] && b[1] < prompt[3] && b[3] > prompt[1]), 'the gold tag is clear of the prompt');
  G.hint = null; G.guide = { mark: null, skip: [] };
  // A phone: a button where an edge tag would go.
  const saved = touchPad.buttons.slice();
  touchPad.buttons.length = 0; touchPad.buttons.push({ id: 'tick', x: 600, y: 300, w: 120, h: 70 });
  F.taken.length = 0;
  const box = F.placeTag(recorder(), 'Amara · 26m', 600, 300, true, 844, 390, 1);
  const bt = [600 - 66, 300 - 41, 600 + 66, 300 + 41];
  assert.ok(!(box[0] < bt[2] && box[2] > bt[0] && box[1] < bt[3] && box[3] > bt[1]), 'the edge tag moved off the button: ' + box.map(Math.round));
  touchPad.buttons.length = 0; touchPad.buttons.push(...saved);
  delete G.guide;
});

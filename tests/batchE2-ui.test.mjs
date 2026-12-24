// Batch E2 (UI side): the pause's Settings note names sound, the Hall's off-screen chevron has a name, and the way out's
// word keeps off the shops' marks on a phone's map (the Batch C backlog, checked again).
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

const { drawMenu, openPause } = menu;
const THREE_HOOK = await import('node:module');
THREE_HOOK.registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const r3 = await import(S + 'render3d.js');

/* ---------- 3: Settings names sound ---------- */

test('E2-3: the pause menu\'s Settings note mentions sound', () => {
  street(4);
  openPause();
  const r = recorder(); drawMenu(r, 1440, 900);
  const note = r.said.find(t => /camera, .*graphics/.test(t.s));
  assert.ok(note, 'the Settings note is drawn');
  assert.match(note.s, /sound/);
  G.menu = null; G.help = false;
});

/* ---------- 4: the Hall's off-screen chevron is named ---------- */

test('E2-4: an off-screen floor mark (the Hall\'s guide, the camp) draws its name beside the chevron', () => {
  const s = src('render3d.js');
  const fn = s.slice(s.indexOf('function floorMark('), s.indexOf('export function edgeWord('));
  const off = fn.slice(fn.indexOf('Off the screen: a chevron'));
  assert.match(off, /if \(word\)/); assert.match(off, /fillText\(word, w\.x, w\.y/);
  // The name stays on the screen and inside the chevron, for every direction.
  const sw = 1440, sh = 900, tw = 90;
  for (let a = -Math.PI; a < Math.PI; a += 0.2) {
    const m = Math.min((sw / 2 - 60) / Math.abs(Math.cos(a) || 1e-6), (sh / 2 - 110) / Math.abs(Math.sin(a) || 1e-6));
    const ex = sw / 2 + Math.cos(a) * m, ey = sh / 2 + Math.sin(a) * m, w = r3.edgeWord(a, ex, ey, tw, sw, sh);
    assert.ok(w.x - tw / 2 >= 0 && w.x + tw / 2 <= sw && w.y >= 11 && w.y <= sh - 11, 'on screen at ' + a.toFixed(1));
    assert.ok(Math.hypot(w.x - ex, w.y - ey) < tw / 2 + 60, 'beside its chevron at ' + a.toFixed(1));
  }
});

/* ---------- 7: the map's words on a phone ---------- */

test('E2-7: on a phone\'s map the way out and Home keep off the shops\' marks, and the way out is still named', () => {
  for (const [w, h] of [[667, 375], [740, 360], [844, 390], [932, 430]]) {
    street(4); useDevice('touch');
    for (const r of G.residents.filter(r => r.authored)) r.met = true;
    MAP.openMap();
    MAP.drawMapPanel(recorder(), w, h, 1, (a, b) => new OffscreenCanvas(a, b));
    const { boxes, map } = MAP.mapLayout, lm = MAP.landmarkBoxes(map.s);
    const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    assert.ok(boxes.some(b => b.s === 'way out'), `${w}x${h}: the way out is named`);
    for (const b of boxes.filter(b => /^Home$|^way out$/.test(b.s))) for (const g of lm.shops) assert.ok(!over(b, g), `${w}x${h}: "${b.s}" on a shop's mark`);
    MAP.closeMap();
  }
});

// Batch F: the smallest phone (568 x 320). The way out's word tries a wider ring first; if nothing near is clear of
// the shops' marks it is left out (its ring and the legend still say it), never laid on a mark.
test('Batch F: on a 568 x 320 phone map no way out or Home word touches a shop\'s mark; from 640 wide the way out is named', () => {
  for (const [w, h] of [[568, 320], [640, 360], [667, 375]]) for (const stage of [2, 4]) {
    street(stage); useDevice('touch');
    for (const r of G.residents.filter(r => r.authored)) r.met = true;
    MAP.openMap();
    MAP.drawMapPanel(recorder(), w, h, 1, (a, b) => new OffscreenCanvas(a, b));
    const { boxes, map } = MAP.mapLayout, lm = MAP.landmarkBoxes(map.s);
    const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
    for (const b of boxes.filter(b => /^Home$|^way out$/.test(b.s))) for (const g of lm.shops) assert.ok(!over(b, g), `${w}x${h} step ${stage}: "${b.s}" on a shop's mark`);
    if (w >= 640) assert.ok(boxes.some(b => b.s === 'way out'), `${w}x${h}: the way out is named`);
    MAP.closeMap();
  }
  // Walking someone out on the smallest phone: the way out is the goal; its word keeps off the marks too, and the
  // heading still says where to head.
  street(4); useDevice('touch');
  const r = G.residents.find(x => !x.authored); Object.assign(r, { dazed: true, steady: true, follow: true, alive: true, out: false, dying: false, x: p.x + 20, y: p.y });
  assert.equal(MAP.goal().kind, 'exit');
  MAP.openMap(); const rec = recorder(); MAP.drawMapPanel(rec, 568, 320, 1, (a, b) => new OffscreenCanvas(a, b));
  const { boxes, map } = MAP.mapLayout, lm = MAP.landmarkBoxes(map.s);
  const over = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  for (const b of boxes.filter(b => b.s === 'way out')) for (const g of lm.shops) assert.ok(!over(b, g), 'walking: "way out" on a shop\'s mark');
  assert.match(rec.said.map(t => t.s).join(' '), /Head for:\s+way out/, 'the heading says it');
  MAP.closeMap(); Object.assign(r, { dazed: false, steady: false, follow: false });
});

/* ---------- 8: first-use hitches ---------- */

test('E2-8: the warm frame behind the title also draws what starts hidden: the roof glow, the gold landing ring, seam patches, the gold rules', () => {
  const s = src('render3d.js');
  const warm = s.slice(s.indexOf('  if (!warmed) {'), s.indexOf('warmKit();', s.indexOf('  if (!warmed) {')));
  assert.match(warm, /held = warmHidden\(\)/);
  assert.match(warm, /for \(const o of held\) o\.visible = true;[\s\S]*renderer\.render\(city, camera\);[\s\S]*held\.forEach\(\(o, i\) => \{ o\.visible = heldWas\[i\]; \}\)/, 'shown for the warm frame, then put back');
  const fn = s.slice(s.indexOf('function warmHidden('), s.indexOf('}', s.indexOf('return [', s.indexOf('function warmHidden('))));
  for (const k of ['edges?.glow', 'edges?.mark', 'edges?.box', '...seamPool', 'rules?.lines', 'rules?.halo', 'rules?.veil']) assert.ok(fn.includes(k), k);
  assert.match(fn, /if \(!rules && city && cityB\.length\) \{[^}]*buildRules\(/, 'the rules are built ahead, behind the title');
  // Why: the edge marks start hidden, in materials (no fog, no tone mapping) nothing else in the street shares.
  const e = src('edges3d.js');
  assert.match(e, /for \(const o of \[glow, mark, box\]\) \{ o\.visible = false; scene\.add\(o\); \}/);
  assert.match(e, /toneMapped: false, fog: false/);
});

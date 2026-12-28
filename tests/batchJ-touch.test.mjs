// Batch J (phone audit): taps on either side of Max's street feed pick; the open hack list stays on the acting edge,
// out of the middle of the screen; a fresh tap on a conversation's choice is taken at once. Harness as tests/touch.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
// The page: its listeners (so a finger, a key or a hidden tab can be sent by hand), its size, a phone's pointer.
const listeners = {}, onCanvas = {};
globalThis.addEventListener = (name, f) => { (listeners[name] ||= []).push(f); };
let hidden = false;
globalThis.document = { addEventListener: (name, f) => { (listeners['doc:' + name] ||= []).push(f); }, pointerLockElement: null, getElementById: () => null,
  documentElement: { classList: { add() {} } }, get hidden() { return hidden; } };
globalThis.innerWidth = 844; globalThis.innerHeight = 390;
globalThis.matchMedia = q => ({ matches: /coarse/.test(q), addEventListener() {} });
const buzzes = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { maxTouchPoints: 5, getGamepads: () => [], vibrate: ms => { buzzes.push(ms); return true; } } });
const canvas = { addEventListener: (name, f) => { (onCanvas[name] ||= []).push(f); }, setPointerCapture() {} };
const send = (name, e = {}) => (listeners[name] || []).forEach(f => f(e));
// A synthetic PointerEvent, as a finger makes them.
let prevented = 0;
const finger = (type, id, x, y, kind = 'touch') => (onCanvas[type] || []).forEach(f => f({ type, pointerId: id, pointerType: kind, clientX: x, clientY: y, button: 0, cancelable: true, preventDefault() { prevented++; }, target: canvas }));

const { G } = await import('../src/state.js');
const { initInput, keys, pressed, look, hit, down, endFrame, moveAxes, device, useDevice } = await import('../src/input.js');
const { TOUCH, pad, initTouch, pollTouch, layout, touchDown, touchMove, touchUp, resetTouch, touchState, buzz, nameAt, mapBox, MIDDLE } = await import('../src/touch.js');
const { context, pollPad, resetPad } = await import('../src/pad.js');
const { keyed, spoken, GLYPH, PROMPTS, onTouch, hasGlyph } = await import('../src/prompts.js');
const { getSetting, setSetting, range, SETTINGS, forgetSettings } = await import('../src/settings.js');
const { setQuality, getQuality, QUALITY_LEVELS, onQuality } = await import('../src/quality.js');
const { openPause, openSettings, updateMenu, drawMenu, menuKeys, settingsTabs } = await import('../src/ui/menu.js');
const { zones, zoneAt, clearZones } = await import('../src/ui/zones.js');
const { takeTurns, turn, latest } = await import('../src/ui/notices.js');
const { dialog, ending, endingLayout, title: drawTitle } = await import('../src/ui/screens.js');
const checkpoint = await import('../src/checkpoint.js');
const { drawTouch } = await import('../src/ui/touchpad.js');
const { drawGlyph, hasIcon } = await import('../src/ui/glyphs.js');
const { measure, text } = await import('../src/ui/paint.js');
const { makePlayer, updatePlayer } = await import('../src/player.js');
const { tiles, clearSolids } = await import('../src/world.js');
const { things } = await import('../src/things.js');
const { cars } = await import('../src/traffic.js');
const { updateDialog } = await import('../src/ui.js');
const { operator } = await import('../src/weft_host.js');

initInput(canvas, null);
let firsts = 0;
initTouch(canvas, () => { firsts++; });

// A canvas context that draws nothing and measures by the letter.
const noop = () => {};
const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 8 }), createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) }, { get: (o, k) => o[k] ?? noop });

let clock = 1000;
// One frame, 1/60 s on. Returns what was pressed in it; the frame is then closed as the game closes it.
function frame(n = 1) { let got; for (let i = 0; i < n; i++) { clock += 1000 / 60; pollTouch(clock); got = new Set(pressed); endFrame(); } return got; }
const W = 844, H = 390;
function street(over = {}) {
  keys.clear(); pressed.clear(); resetTouch(); resetPad(); mem.clear(); forgetSettings(); buzzes.length = 0; clearZones();
  things.length = cars.length = 0; tiles.fill(0); clearSolids();
  const p = makePlayer(971, 600);
  Object.assign(G, { started: true, is3d: true, moveYaw: -Math.PI / 2, camYaw: -Math.PI / 2, stage: 3, rank: 3, realm: 'sim', control: 'wren', act: 1,
    player: p, ents: [p], ushers: [], residents: [], freed: [], slow: false, hitstop: 0, hold: 0, scramble: 0, tempExit: 0, floaters: [], fx: [], feed: [], dialog: null, help: false, menu: null,
    code: false, over: null, fade: null, calm: false, padLost: false, hint: null, tick: null, allyCd: 0, t: 10 }, over);
  G.op.unlocked = false; G.op.auto = true; G.op.down = 0; G.op.slack = 60;
  operator.slots.length = 0;
  look.dx = look.dy = 0; look.touchT = -1e9;
  useDevice('touch');
  frame();
  return p;
}
const btn = id => pad.buttons.find(b => b.id === id);
const ids = () => pad.buttons.map(b => b.id).sort().join(' ');
const press = (id, finger = 5) => { const b = btn(id); assert.ok(b, 'there is a ' + id + ' button'); touchDown(finger, b.x, b.y, clock); return b; };
const lift = (finger = 5) => touchUp(finger, 0, 0, clock);
const PHONES = [[568, 320], [667, 375], [844, 390], [932, 430]];
const atSize = (w, h) => { globalThis.innerWidth = w; globalThis.innerHeight = h; };
const restore = () => { atSize(W, H); Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 }); setSetting('textSize', 1); setSetting('lefty', false); };

/* ---------- 1. Max's street feed: a tap on either side picks ---------- */

test("on Max's feed a short, still tap on the stick side picks there, as one on the other side does; a drag only moves", () => {
  for (const lefty of [false, true]) {
    street({ stage: 4, rank: 4 }); atSize(667, 375); setSetting('lefty', lefty);
    Object.assign(G, { realm: 'real', control: 'tick', watch: { x: 0, y: 0, t0: 0 } }); G.op.unlocked = true;
    G.t += 1; frame();
    assert.equal(context(), 'feed');
    const x = lefty ? 667 - 130 : 130, where = lefty ? 'left-handed: ' : 'right-handed: ';
    // The audit's tap: (130,155) on a right-handed 667x375 (mirrored for the other hand).
    touchDown(9, x, 155, clock); touchUp(9, x, 155, clock + 90);
    assert.deepEqual(G.watch.tap, { x, y: 155 }, where + 'the tap on the stick side is a pick');
    G.watch.tap = undefined; frame();
    // The other side still picks.
    const o = lefty ? 300 : 367;
    touchDown(9, o, 155, clock); touchUp(9, o, 155, clock + 90);
    assert.deepEqual(G.watch.tap, { x: o, y: 155 }, where + 'and on the other side');
    G.watch.tap = undefined; frame();
    // A drag on the stick side moves (it is the stick), and picks nothing.
    touchDown(9, x, 200, clock); touchMove(9, x + 40, 200, clock + 60); assert.ok(pad.stick.on, where + 'the stick is under the thumb');
    touchUp(9, x + 40, 200, clock + 120);
    assert.equal(G.watch.tap, undefined, where + 'a drag is not a pick');
    // A long press that never moves is not a tap either.
    touchDown(9, x, 200, clock); touchUp(9, x, 200, clock + 800);
    assert.equal(G.watch.tap, undefined, where + 'a long press is not a pick');
    // Two quick taps on the feed pick twice and never lock a run on.
    touchDown(9, x, 155, clock); touchUp(9, x, 155, clock + 60); G.watch.tap = undefined;
    touchDown(9, x, 155, clock + 120); touchUp(9, x, 155, clock + 180);
    assert.ok(G.watch.tap && !pad.stick.lock, where + 'a second tap picks too, and locks nothing');
  }
  // Iris on the street is untouched: a tap on the stick side is the stick's (and the double tap still locks the run).
  street(); touchDown(1, 190, 270, clock); touchUp(1, 190, 270, clock + 60); touchDown(1, 190, 270, clock + 120);
  assert.ok(pad.stick.lock, 'on the street the double tap still locks the run'); touchUp(1, 190, 270, clock + 180);
  restore();
});

/* ---------- 2. the hack list stays on the acting edge ---------- */

const open = (w, h, lefty, ts, mode) => {
  const p = street({ stage: 4, rank: 4 });
  G.op.unlocked = true; G.op.slack = 100; p.hadGun = true; p.ammo = 2; G.hint = { text: 'E  Talk to Ruth', x: 0, y: 0 };
  atSize(w, h); setSetting('lefty', lefty); setSetting('textSize', ts); Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 });
  G.freed = mode.includes('crew') ? [{ name: 'Adrian', role: 'fighter' }] : [];
  G.tick = { offer: mode.includes('offer') ? { label: 'RING THE NEXT STREET', cost: 20, until: G.t + 9 } : null };
  G.t += 1; frame();
  if (mode.includes('fan')) { press('tick'); lift(); frame(Math.ceil((TOUCH.arm ?? .35) * 60) + 2); }
  return `${w}x${h} ${lefty ? 'left' : 'right'}-handed text ${ts * 100}% ${mode}: `;
};
const outOfMiddle = (b, w) => (b.x + b.w / 2 <= w * (.5 - MIDDLE) + 1e-6) || (b.x - b.w / 2 >= w * (.5 + MIDDLE) - 1e-6);

test("the open hack list, his offer and the fighters never enter the middle of the screen, on any phone, for either hand", () => {
  const bad = [];
  for (const [w, h] of PHONES) for (const lefty of [false, true]) for (const ts of [1, 1.3]) for (const mode of ['fan', 'fan+crew', 'fan+crew+offer', 'offer']) {
    const where = open(w, h, lefty, ts, mode);
    const pills = pad.buttons.filter(b => b.pill), fixed = pad.buttons.filter(b => !b.pill);
    assert.ok(pills.length, where + 'something is open');
    for (const b of pills) {
      if (!outOfMiddle(b, w)) bad.push(where + b.id + ' spans x ' + (b.x - b.w / 2).toFixed(0) + '-' + (b.x + b.w / 2).toFixed(0));
      if ((b.x < w / 2) !== lefty) bad.push(where + b.id + ' is not on the acting side');
      assert.ok(b.x - b.w / 2 >= 0 && b.x + b.w / 2 <= w && b.y - b.h / 2 >= 90 && b.y + b.h / 2 <= h, where + b.id + ' on the glass, under the map');
      // Thumb-sized as before: a hack cell is never narrower than the wide column's half, nor shorter than a pill.
      const s = pad.place;
      assert.ok(b.h >= 44 * s - 1e-6, where + b.id + ' is ' + b.h.toFixed(1) + ' tall');
      if (b.compact) assert.ok(b.w >= (150 * s * TOUCH.listWide - 6 * s) / 2 - 1e-6, where + b.id + ' is ' + b.w.toFixed(1) + ' wide');
      // Over nothing still there: what the list covers has stepped aside.
      for (const o of fixed) {
        const dx = Math.max(Math.abs(o.x - b.x) - b.w / 2, 0), dy = Math.max(Math.abs(o.y - b.y) - b.h / 2, 0);
        if (Math.hypot(dx, dy) < o.r + 3) bad.push(where + b.id + ' over ' + o.id);
      }
    }
    // Strike and Dodge, the menu and MAX stay, whatever is open.
    for (const id of ['strike', 'dodge', 'menu', 'max']) assert.ok(btn(id), where + id + ' is still there');
  }
  assert.deepEqual(bad, []);
  restore();
});

test('where the edge cannot hold the whole list it turns in pages, and every hack and the fighters can be reached', () => {
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    const where = open(w, h, lefty, 1, 'fan+crew+offer'), seen = new Set();
    for (let i = 0; i < 8 && pad.fan; i++) {
      for (const b of pad.buttons) if (b.pill) { assert.ok(outOfMiddle(b, w), where + b.id + ' is out of the middle on its page'); seen.add(b.id); }
      drawTouch(ctx);
      const m = btn('more');
      if (!m) break;
      touchDown(5, m.x, m.y, clock); touchUp(5, m.x, m.y, clock + 60); frame();
      assert.ok(pad.fan, where + 'MORE keeps the list open');
    }
    for (const id of ['offer', 'ask1', 'ask2', 'ask3', 'ask4', 'ask5', 'ask6', 'crew']) assert.ok(seen.has(id), where + id + ' can be reached');
    // A hack on a later page is taken as on the first.
    const a6 = btn('ask6') || (() => { for (let i = 0; i < 8 && !btn('ask6'); i++) { const m = btn('more'); touchDown(5, m.x, m.y, clock); touchUp(5, m.x, m.y, clock + 60); frame(); } return btn('ask6'); })();
    touchDown(5, a6.x, a6.y, clock); assert.ok(hit('Digit6'), where + 'hack 6 from its page'); touchUp(5, a6.x, a6.y, clock + 60); endFrame(); frame();
    assert.ok(!pad.fan, where + 'and the list folds');
  }
  restore();
});

test("a second tap where Max's button was, straight after opening the list over it, folds the list and spends nothing", () => {
  open(667, 375, false, 1, '');
  const t = btn('tick'), at = { x: t.x, y: t.y };
  touchDown(5, at.x, at.y, clock); touchUp(5, at.x, at.y, clock + 60); frame();
  assert.ok(pad.fan && !btn('tick'), 'open, over where his button was');
  const under = pad.buttons.find(b => b.pill && Math.abs(b.x - at.x) <= b.w / 2 && Math.abs(b.y - at.y) <= b.h / 2);
  assert.ok(under, 'a hack lies where his button was');
  touchDown(5, at.x, at.y, clock); const spent = [...pressed].filter(k => /^Digit/.test(k)); touchUp(5, at.x, at.y, clock + 60); frame();
  assert.deepEqual(spent, [], 'no hack is asked for');
  assert.ok(!pad.fan && btn('tick'), 'the list folds, and his button is back');
  // Taken a moment later, it is the hack.
  touchDown(5, at.x, at.y, clock); touchUp(5, at.x, at.y, clock + 60); frame(Math.ceil((TOUCH.arm ?? .35) * 60) + 2);
  const u = pad.buttons.find(b => b.pill && Math.abs(b.x - at.x) <= b.w / 2 && Math.abs(b.y - at.y) <= b.h / 2);
  touchDown(5, at.x, at.y, clock); assert.ok(hit(u.code), 'once the list has been open a moment, the hack there is taken'); touchUp(5, at.x, at.y, clock + 60); endFrame();
  restore();
});

test("Max's feed keeps his hacks on the edge too, out of the middle where he picks, and every one is reachable", () => {
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    street({ stage: 4, rank: 4 }); atSize(w, h); setSetting('lefty', lefty);
    Object.assign(G, { realm: 'real', control: 'tick', watch: { x: 0, y: 0, t0: 0 } }); G.op.unlocked = true; G.t += 1; frame();
    const where = `${w}x${h} ${lefty ? 'left' : 'right'}-handed feed: `, seen = new Set();
    for (let i = 0; i < 6; i++) {
      for (const b of pad.buttons.filter(b => b.pill)) {
        seen.add(b.id);
        assert.ok(outOfMiddle(b, w), where + b.id + ' spans x ' + (b.x - b.w / 2).toFixed(0) + '-' + (b.x + b.w / 2).toFixed(0));
        assert.ok(b.h >= 44 * pad.place - 1e-6, where + b.id + ' is thumb-tall');
      }
      for (const id of ['swap', 'leave', 'scripts', 'menu']) assert.ok(btn(id), where + id + ' stays');
      drawTouch(ctx);                                         // (the cells, their prices and MORE draw)
      const m = btn('more'); if (!m) break;
      touchDown(5, m.x, m.y, clock); touchUp(5, m.x, m.y, clock + 60); frame();
    }
    for (let n = 1; n <= 6; n++) assert.ok(seen.has('hack' + n), where + 'hack ' + n + ' can be reached');
  }
  restore();
});

/* ---------- 3. a fresh first choice on glass ---------- */

test("a conversation's choice pressed and lifted on one row is taken at once; a finger from before the choices, or one that slid, waits", () => {
  street();
  let chose = null;
  const pick = i => () => { chose = i; G.dialog = null; };
  const real = performance.now;
  performance.now = () => clock;
  // open(): the choices drawn; seen(): the game has had them on screen for an update (src/ui.js d.shown).
  const draw = () => { clearZones(); dialog(ctx, 690, 390, false); };
  const openIt = () => { chose = null; G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages: ['Well?'], options: [{ label: 'Yes', fn: pick(0) }, { label: 'Give 2 coins', disabled: true, fn: pick(1) }, { label: 'No', fn: pick(2) }] }; frame(); draw(); };
  const row = i => { const z = zones().find(z => z.key === 'choice' + i); return { x: z.x + z.w / 2, y: z.y + z.h / 2 }; };
  const tap = (r, ms = 80) => { touchDown(1, r.x, r.y, clock); clock += ms; touchUp(1, r.x, r.y, clock); updateDialog(); endFrame(); };
  // A fresh, deliberate tap 100 ms after the choices came up: taken.
  openIt(); updateDialog(); endFrame(); clock += 20;
  tap(row(2)); assert.equal(chose, 2, 'a fresh tap on a row is taken at once');
  openIt(); updateDialog(); endFrame(); clock += 20;
  tap(row(0)); assert.equal(chose, 0, 'and on the first row');
  // A locked row never is.
  openIt(); updateDialog(); endFrame(); clock += 20;
  tap(row(1)); assert.ok(chose === null && G.dialog, 'a locked row is not taken');
  // A finger already down when the choices came up (carried over from the page before) still waits its moment.
  openIt();
  touchDown(1, row(0).x, row(0).y, clock); updateDialog(); endFrame(); clock += 80; touchUp(1, row(0).x, row(0).y, clock); updateDialog(); endFrame();
  assert.ok(chose === null && G.dialog, 'a carried-over finger does not choose');
  // A conversation's earlier page: a finger that came down on it and lifts on the choices waits too.
  chose = null;
  G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages: ['First.', 'Well?'], options: [{ label: 'Yes', fn: pick(0) }, { label: 'No', fn: pick(1) }] }; frame(); draw(); updateDialog(); endFrame();
  touchDown(1, 200, 200, clock); G.dialog.idx = 1; draw(); updateDialog(); endFrame(); clock += 60;
  touchUp(1, row(0).x, row(0).y, clock); updateDialog(); endFrame();
  assert.ok(chose === null && G.dialog, 'a finger from the page before does not choose');
  // Pressed on one row and lifted on another, straight away: not taken yet (the moment's wait still holds).
  openIt(); updateDialog(); endFrame(); clock += 20;
  touchDown(1, row(0).x, row(0).y, clock); touchMove(1, row(2).x, row(2).y, clock + 40); clock += 80; touchUp(1, row(2).x, row(2).y, clock); updateDialog(); endFrame();
  assert.ok(chose === null && G.dialog, 'a slide from one row to another waits its moment');
  // Once the moment has passed, the slide is taken as before.
  clock += 400; touchDown(1, row(0).x, row(0).y, clock); touchMove(1, row(2).x, row(2).y, clock + 40); clock += 80; touchUp(1, row(2).x, row(2).y, clock); updateDialog(); endFrame();
  assert.equal(chose, 2, 'after the moment, the slide takes the row it lifts from');
  performance.now = real;
  G.dialog = null;
});

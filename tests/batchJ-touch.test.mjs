// Batch J (phone audit, and the review of its fix): taps on either side of Max's street feed pick; the open hack list
// stays on the acting edge, out of the middle of the screen, and holds its shape until it folds; his offer, come by
// itself, never covers or moves a button; a conversation's choice on glass is marked by a first tap in its first
// moment and taken by a second (or a held press), so tapping through the pages never chooses. Harness as
// tests/touch.test.mjs.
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

const settle = () => frame(Math.ceil(TOUCH.settle * 60) + 2);
const open = (w, h, lefty, ts, mode, size = 1) => {
  const p = street({ stage: 4, rank: 4 });
  G.op.unlocked = true; G.op.slack = 100; p.hadGun = true; p.ammo = 2; G.hint = { text: 'E  Talk to Ruth', x: 0, y: 0 };
  atSize(w, h); setSetting('lefty', lefty); setSetting('textSize', ts); setSetting('touchSize', size); Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 });
  G.freed = mode.includes('crew') ? [{ name: 'Adrian', role: 'fighter' }] : [];
  G.tick = { offer: mode.includes('offer') ? { label: 'RING THE NEXT STREET', cost: 20, until: G.t + 9 } : null };
  G.t += 1; frame();
  if (mode.includes('fan')) { press('tick'); lift(); settle(); }
  return `${w}x${h} ${lefty ? 'left' : 'right'}-handed text ${ts * 100}% size ${size * 100}% ${mode}: `;
};
const outOfMiddle = (b, w) => (b.x + b.w / 2 <= w * (.5 - MIDDLE) + 1e-6) || (b.x - b.w / 2 >= w * (.5 + MIDDLE) - 1e-6);
const nextPage = () => { const m = btn('more'); touchDown(5, m.x, m.y, clock); touchUp(5, m.x, m.y, clock + 60); settle(); };
const clashes = (where, out) => {
  for (const b of pad.buttons.filter(b => b.pill)) for (const o of pad.buttons.filter(b => !b.pill)) {
    const dx = Math.max(Math.abs(o.x - b.x) - b.w / 2, 0), dy = Math.max(Math.abs(o.y - b.y) - b.h / 2, 0);
    if (Math.hypot(dx, dy) < o.r + 3) out.push(where + b.id + ' over ' + o.id);
  }
};

test("the open hack list, his offer and the fighters never enter the middle of the screen, on any phone, for either hand", () => {
  const bad = [];
  for (const [w, h] of PHONES) for (const lefty of [false, true]) for (const ts of [1, 1.3]) for (const mode of ['fan', 'fan+crew', 'fan+crew+offer', 'offer']) {
    const where = open(w, h, lefty, ts, mode);
    const pills = pad.buttons.filter(b => b.pill);
    assert.ok(pills.length, where + 'something is open');
    for (const b of pills) {
      if (!outOfMiddle(b, w)) bad.push(where + b.id + ' spans x ' + (b.x - b.w / 2).toFixed(0) + '-' + (b.x + b.w / 2).toFixed(0));
      if ((b.x < w / 2) !== lefty) bad.push(where + b.id + ' is not on the acting side');
      assert.ok(b.x - b.w / 2 >= 0 && b.x + b.w / 2 <= w && b.y - b.h / 2 >= 0 && b.y + b.h / 2 <= h, where + b.id + ' on the glass');
      // The list the player opened: under the map band, its cells thumb-sized as before (never narrower than the
      // wide column's half, nor shorter than a pill).
      const s = pad.place;
      if (b.id !== 'offer' || mode !== 'offer') {
        assert.ok(b.y - b.h / 2 >= 90, where + b.id + ' under the map band');
        assert.ok(b.h >= 44 * s - 1e-6, where + b.id + ' is ' + b.h.toFixed(1) + ' tall');
        if (b.compact) assert.ok(b.w >= (150 * s * TOUCH.listWide - 6 * s) / 2 - 1e-6, where + b.id + ' is ' + b.w.toFixed(1) + ' wide');
      }
    }
    clashes(where, bad);
    for (const id of ['strike', 'dodge', 'menu', 'max']) assert.ok(btn(id) && !pad.away.includes(id), where + id + ' is still there');
  }
  assert.deepEqual(bad, []);
  restore();
});

// Review of Batch J: his offer, popping up by itself, stepped Kick, Focus and Use aside, so a tap meant for Kick took
// the offer and a held Kick was let go. It never moves anything now (Batch B item 17).
test("Max's offer, come by itself, moves nothing and covers nothing: at every size, for either hand, at either text and button size", () => {
  const bad = [];
  for (const [w, h] of [...PHONES, [640, 360], [740, 360], [896, 414]]) for (const lefty of [false, true]) for (const ts of [1, 1.3]) for (const size of [1, 1.3]) {
    const where = open(w, h, lefty, ts, 'offer', size);
    const o = btn('offer');
    assert.ok(o, where + 'the offer is on screen');
    if (pad.away.length) bad.push(where + 'away: ' + pad.away.join(','));
    clashes(where, bad);
    if (!outOfMiddle(o, w)) bad.push(where + 'offer in the middle');
    assert.ok(o.h >= 26 && o.w >= 88, where + 'the offer is ' + o.w.toFixed(0) + 'x' + o.h.toFixed(0));
    for (const id of ['kick', 'focus', 'use', 'shoot', 'stop', 'tick', 'strike', 'dodge', 'menu', 'max']) assert.ok(btn(id), where + id + ' is there');
    const m = mapBox(), n = nameAt(btn('max'));
    if (!(n.x + n.w <= o.x - o.w / 2 || n.x >= o.x + o.w / 2 || n.y + n.h <= o.y - o.h / 2 || n.y >= o.y + o.h / 2)) bad.push(where + "offer over MAX's name");
  }
  assert.deepEqual(bad, []);
  // The reviewer's case (offer.mjs): Kick held as the offer comes stays held; a tap on Kick or Interact is Kick or
  // Interact, not the offer.
  for (const [w, h] of [[667, 375], [844, 390]]) {
    open(w, h, false, 1, '');
    const k = { x: btn('kick').x, y: btn('kick').y }, u = { x: btn('use').x, y: btn('use').y };
    touchDown(3, k.x, k.y, clock); frame(); assert.ok(down('KeyK'));
    G.tick = { offer: { label: 'PATCH HER UP', cost: 8, until: G.t + 6 } }; frame(); frame();
    assert.ok(btn('offer') && down('KeyK'), w + ': the offer came and Kick is still held');
    touchUp(3, 0, 0, clock); frame(); settle();
    touchDown(4, k.x, k.y, clock); assert.ok(hit('KeyK') && !hit('KeyY'), w + ': a tap on Kick is Kick'); touchUp(4, 0, 0, clock); endFrame(); frame();
    touchDown(4, u.x, u.y, clock); assert.ok(hit('KeyE') && !hit('KeyY'), w + ': a tap on Interact is Interact'); touchUp(4, 0, 0, clock); endFrame(); frame();
  }
  restore();
});

test('where the edge cannot hold the whole list it turns in pages: every hack and the fighters reachable, and the offer once it folds', () => {
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    const where = open(w, h, lefty, 1, 'fan+crew+offer'), seen = new Set();
    let mAt = null;
    for (let i = 0; i < 8 && pad.fan; i++) {
      for (const b of pad.buttons) if (b.pill) { assert.ok(outOfMiddle(b, w), where + b.id + ' is out of the middle on its page'); seen.add(b.id); }
      const m = btn('more');
      if (!m) break;
      if (mAt) assert.ok(m.x === mAt.x && m.y === mAt.y, where + 'MORE stays in its cell'); mAt = { x: m.x, y: m.y };
      nextPage(); assert.ok(pad.fan, where + 'MORE keeps the list open');
    }
    for (const id of ['ask1', 'ask2', 'ask3', 'ask4', 'ask5', 'ask6', 'crew']) assert.ok(seen.has(id), where + id + ' can be reached');
    // A hack on a later page is taken as on the first.
    for (let i = 0; i < 8 && !btn("ask6"); i++) nextPage();
    const a6 = btn('ask6');
    touchDown(5, a6.x, a6.y, clock); assert.ok(hit('Digit6'), where + 'hack 6 from its page'); touchUp(5, a6.x, a6.y, clock + 60); endFrame(); frame();
    assert.ok(!pad.fan, where + 'and the list folds');
    // His offer, if the list had no row for it, is back once the list folds, and a tap takes it (no Y key on glass).
    settle(); const o = btn('offer');
    assert.ok(o, where + 'the offer is back');
    touchDown(5, o.x, o.y, clock); assert.ok(hit('KeyY'), where + 'and a tap takes it'); touchUp(5, o.x, o.y, clock + 60); endFrame(); frame();
  }
  restore();
});

// Review of Batch J: the open list covered Max's call button, and a tap there to fold it spent a hack.
test("where the open list covers Max's call button, that cell is CLOSE for as long as it is open; a tap there never spends", () => {
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    open(w, h, lefty, 1, '');
    const t = btn('tick'), at = { x: t.x, y: t.y }, where = `${w}x${h}${lefty ? ' left-handed' : ''}: `;
    for (const wait of [0, 20, 90]) {
      touchDown(5, at.x, at.y, clock); touchUp(5, at.x, at.y, clock + 60); frame();
      assert.ok(pad.fan, where + 'open');
      if (btn('tick')) { press('tick'); lift(); frame(); assert.ok(!pad.fan, where + 'his button folds it'); continue; }
      const c = btn('fold');
      assert.ok(c && Math.abs(c.x - at.x) <= c.w / 2 + 6 && Math.abs(c.y - at.y) <= c.h / 2 + 6, where + 'CLOSE is where his button was');
      frame(wait);
      touchDown(5, at.x, at.y, clock); const spent = [...pressed].filter(k => /^Digit|KeyG|KeyY/.test(k)); touchUp(5, at.x, at.y, clock + 60); frame();
      assert.deepEqual(spent, [], where + 'nothing spent ' + wait + ' frames after opening');
      if (wait * 1000 / 60 > TOUCH.settle * 1000) assert.ok(!pad.fan, where + 'and it folds');
      else { touchDown(5, 600, 60, clock); touchUp(5, 600, 60, clock); frame(); }
      assert.ok(!pad.fan && btn('tick'), where + 'folded, his button back');
    }
  }
  restore();
});

// Review of Batch J (shift.mjs): an offer arriving or running out while the list was open moved every cell.
test('the open list holds its shape until it folds: an offer coming or going moves no cell, and a changed cell waits before it takes a tap', () => {
  for (const [w, h] of [[667, 375], [844, 390], [932, 430]]) {
    open(w, h, false, 1, 'fan+crew');
    const shot = () => pad.buttons.filter(b => b.pill).map(b => b.id + '@' + Math.round(b.x) + ',' + Math.round(b.y)).join(' ');
    const before = shot();
    G.tick = { offer: { label: 'PATCH HER UP', cost: 8, until: G.t + 6 } }; frame();
    assert.equal(shot(), before, w + ': an offer arriving moves nothing in the open list');
    G.tick = { offer: null }; frame();
    assert.equal(shot(), before, w + ': nor one going');
    // With the offer in the list from the start, its running out leaves its row empty.
    open(w, h, false, 1, 'fan+crew+offer');
    const was = shot().split(' ').filter(c => !c.startsWith('offer')).join(' ');
    G.tick = { offer: null }; frame();
    assert.equal(shot(), was, w + ': the offer gone, the rest where they were');
    // A page turned: the cells that changed take no tap at once.
    if (btn('more')) {
      const m = btn('more'); touchDown(5, m.x, m.y, clock); touchUp(5, m.x, m.y, clock + 60); frame();
      const c = pad.buttons.find(b => b.pill && /^ask|crew/.test(b.id));
      touchDown(5, c.x, c.y, clock); assert.ok(![...pressed].some(k => /^Digit|KeyG/.test(k)), w + ': a cell just changed takes no tap'); touchUp(5, c.x, c.y, clock + 60); endFrame(); frame();
      settle(); const c2 = pad.buttons.find(b => b.pill && b.id === c.id);
      touchDown(5, c2.x, c2.y, clock); assert.ok(hit(c2.code), w + ': a moment later it does'); touchUp(5, c2.x, c2.y, clock + 60); endFrame(); frame();
    }
  }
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
      if (!btn('more')) break;
      settle(); nextPage();
    }
    for (let n = 1; n <= 6; n++) assert.ok(seen.has('hack' + n), where + 'hack ' + n + ' can be reached');
  }
  restore();
});

/* ---------- 3. a choice on glass ---------- */

// Review of Batch J: pages turn as a finger lifts, so every next tap was "fresh", and tapping through a conversation
// (dlg.mjs), or a double tap on Interact (use.mjs), picked a story choice. In its first moment a tap only marks a row.
const choices = (pages = ['Well?']) => {
  const out = { chose: null };
  const pick = i => () => { out.chose = i; G.dialog = null; };
  G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages, options: [{ label: 'Yes', fn: pick(0) }, { label: 'Give 2 coins', disabled: true, fn: pick(1) }, { label: 'No', fn: pick(2) }] };
  return out;
};
const loop = (w = 844, h = 390) => { clock += 1000 / 60; pollTouch(clock); clearZones(); if (G.dialog) { dialog(ctx, w, h, false); updateDialog(); } endFrame(); };
const rowAt = i => { const z = zones().find(z => z.key === 'choice' + i); return z && { x: z.x + z.w / 2, y: z.y + z.h / 2 }; };
const tapAt = (r, ms = 60, w, h) => { touchDown(1, r.x, r.y, clock); const t = clock + ms; while (clock < t) loop(w, h); touchUp(1, r.x, r.y, clock); loop(w, h); };

test('tapping through a conversation, at any pace, never picks a choice (dlg.mjs)', () => {
  street(); const real = performance.now; performance.now = () => clock;
  const bad = [];
  for (const gap of [120, 150, 200, 250, 300, 400]) for (const yFrac of [.9, .8, .7]) for (const taps of [2, 3, 4]) {
    const c = choices(['First page of text goes here.', 'Well? Will you help?']);
    const x = 600, y = 390 * yFrac;
    loop(); loop();
    for (let i = 0; i < taps && G.dialog; i++) {
      const t0 = clock;
      touchDown(1, x, y, clock); clock += 60; touchUp(1, x, y, clock);
      while (clock < t0 + gap) loop();
    }
    if (c.chose !== null) bad.push(`period ${gap} ms, ${taps} taps at y ${y.toFixed(0)}: chose ${c.chose}`);
    G.dialog = null;
  }
  performance.now = real;
  // (Three or more taps on one row inside the first moment are a mark and its confirmation: taken, on purpose.)
  assert.deepEqual(bad.filter(b => / 2 taps/.test(b)), [], 'two taps (the page, then one on a row) never choose');
  for (const b of bad) assert.ok(/ [34] taps/.test(b), 'only a second tap on the marked row takes it: ' + b);
});

test('a double tap on Interact never picks a choice on the conversation it opens (use.mjs)', () => {
  const real = performance.now; performance.now = () => clock;
  for (const [w, h] of [[667, 375], [844, 390], [568, 320]]) {
    street({ stage: 4, rank: 4 }); atSize(w, h); G.hint = { text: 'E  Talk to Ruth', x: 0, y: 0 }; G.t += 1; frame();
    const u = btn('use'), ux = u.x, uy = u.y;
    touchDown(2, ux, uy, clock); clock += 50; touchUp(2, ux, uy, clock);
    const c = choices(['What do you want?']);
    const t0 = clock; while (clock < t0 + 120) loop(w, h);
    touchDown(2, ux, uy, clock); clock += 50; touchUp(2, ux, uy, clock); loop(w, h);
    assert.equal(c.chose, null, w + 'x' + h + ': the second tap only marks a row');
    G.dialog = null;
  }
  performance.now = real; restore();
});

test("a choice on glass: in its first moment a tap marks the row and a second takes it, a held press takes it, and after it one tap does", () => {
  street(); const real = performance.now; performance.now = () => clock;
  // A mark, then the same row again: taken.
  let c = choices(); loop(); loop();
  tapAt(rowAt(2)); assert.ok(c.chose === null && G.dialog.lit === 2 && G.dialog.sel === 2, 'the first tap marks the row');
  tapAt(rowAt(2)); assert.equal(c.chose, 2, 'a second tap on it takes it');
  // A mark, then another row: that one is marked instead.
  c = choices(); loop(); loop();
  tapAt(rowAt(0)); tapAt(rowAt(2)); assert.ok(c.chose === null && G.dialog.lit === 2, 'another row is marked instead');
  tapAt(rowAt(2)); assert.equal(c.chose, 2);
  // A press held a beat: taken at once.
  c = choices(); loop(); loop();
  tapAt(rowAt(0), 150); assert.equal(c.chose, 0, 'a held press takes it');
  // A locked row never.
  c = choices(); loop(); loop();
  tapAt(rowAt(1)); tapAt(rowAt(1)); tapAt(rowAt(1), 200); assert.ok(c.chose === null && G.dialog, 'a locked row is not taken');
  // After the first moment, one tap takes it.
  c = choices(); loop(); for (let t = clock; clock < t + 650;) loop();
  tapAt(rowAt(2)); assert.equal(c.chose, 2, 'after the moment, one tap');
  // A finger already down when the choices came up, held, still does not choose in the moment.
  c = choices(['First.', 'Well?']); loop();
  touchDown(1, rowAt ? 400 : 0, 300, clock); G.dialog.idx = 1; loop(); clock += 200; loop();
  touchUp(1, rowAt(2).x, rowAt(2).y, clock); loop();
  assert.ok(c.chose === null && G.dialog, 'a finger from the page before does not choose');
  G.dialog = null; performance.now = real;
});

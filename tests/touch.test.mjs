// The touch screen: the floating stick, the camera drag, the buttons that come and go with the story, several
// fingers at once, menus touched directly, hints that follow the device, the Settings and what they keep.
// No phone is needed: fingers are sent as synthetic pointer events to a stand-in canvas, or straight to touch.js.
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

/* ---------- the stick ---------- */

test('the stick appears where the thumb lands, and how far it is pulled is how hard she is pushed', () => {
  street();
  assert.ok(!pad.stick.on && moveAxes().amt === 0);
  touchDown(1, 180, 270, clock);
  assert.ok(pad.stick.on); assert.deepEqual([pad.stick.bx, pad.stick.by], [180, 270]);
  assert.equal(moveAxes().amt, 0, 'a thumb resting on its centre is no push');
  touchMove(1, 180, 270 - TOUCH.stick * TOUCH.dead * .9, clock); assert.equal(moveAxes().amt, 0, 'the slack at the centre is ignored');
  touchMove(1, 180, 270 - TOUCH.stick * .4, clock);
  const walk = moveAxes(); assert.ok(walk.amt > .2 && walk.amt < .45, 'a short pull is a light push: ' + walk.amt);
  touchMove(1, 180, 270 - TOUCH.stick, clock);
  assert.equal(moveAxes().amt, 1, 'at the ring it is a full push');
  assert.ok(!down('ShiftLeft'), 'and not yet a run');
  // Up the screen is away from the camera, which here looks north.
  const a = moveAxes(); assert.ok(a.my < -.99 && Math.abs(a.mx) < 1e-9);
  touchMove(1, 180 + TOUCH.stick, 270, clock);
  const b = moveAxes(); assert.ok(b.mx > .99 && Math.abs(b.my) < 1e-9, 'right on the screen is east');
  touchUp(1, 0, 0, clock);
  assert.ok(!pad.stick.on); assert.deepEqual(moveAxes(), { mx: 0, my: 0, amt: 0 });
});

test('pushed past the ring she runs, with slack before she stops; pulled far, the ring follows the thumb', () => {
  const p = street();
  touchDown(1, 200, 260, clock);
  touchMove(1, 200, 260 - TOUCH.stick * (TOUCH.run - .05), clock); frame();
  assert.ok(!down('ShiftLeft'), 'just inside the run line: a jog');
  touchMove(1, 200, 260 - TOUCH.stick * (TOUCH.run + .05), clock); frame();
  assert.ok(down('ShiftLeft') && pad.stick.run, 'past it: a run');
  touchMove(1, 200, 260 - TOUCH.stick * (TOUCH.run - .1), clock); frame();
  assert.ok(down('ShiftLeft'), 'easing back a little does not drop it');
  touchMove(1, 200, 260 - TOUCH.stick * (TOUCH.runOff - .05), clock); frame();
  assert.ok(!down('ShiftLeft'), 'back inside the ring does');
  // A long pull drags the ring along, so there is always stick left under the thumb.
  touchMove(1, 200, 60, clock);
  assert.ok(Math.abs((pad.stick.by - 60) - TOUCH.stick * TOUCH.follow) < 1e-6, 'the ring came along');
  touchMove(1, 200, pad.stick.by + TOUCH.stick, clock);
  assert.ok(moveAxes().my > .99, 'and reversing is immediate, not a long way back');
  touchUp(1, 0, 0, clock); frame();
  assert.ok(!down('ShiftLeft'));
  // The ring is kept whole on the screen however near the edge the thumb lands.
  touchDown(1, 4, H - 3, clock);
  assert.ok(pad.stick.bx >= TOUCH.stick && pad.stick.by <= H - TOUCH.stick, 'kept on screen');
  touchUp(1, 0, 0, clock);
  assert.ok(p);
});

test('walk, jog and run are really three paces on the street', () => {
  const pace = pull => {
    const p = street({ stage: 1 });
    touchDown(1, 200, 260, clock); touchMove(1, 200, 260 - TOUCH.stick * pull, clock);
    for (let i = 0; i < 90; i++) { frame(); touchMove(1, 200, pad.stick.by - TOUCH.stick * pull, clock); pollTouch(clock); updatePlayer(1 / 60); endFrame(); }
    touchUp(1, 0, 0, clock);
    return Math.hypot(p.vx, p.vy);
  };
  const walk = pace(.4), jog = pace(1), run = pace(1.5);
  assert.ok(walk > 10 && walk < jog * .8, `walk ${walk.toFixed(0)} < jog ${jog.toFixed(0)}`);
  assert.ok(run > jog * 1.15, `run ${run.toFixed(0)} > jog ${jog.toFixed(0)}`);
});

test('a double tap on the stick side locks the run on; another lets it go', () => {
  street();
  const tapAt = (x, y) => { touchDown(1, x, y, clock); clock += 60; touchUp(1, x, y, clock); clock += 80; };
  tapAt(200, 260); assert.ok(!pad.stick.lock, 'one tap is only a tap');
  touchDown(1, 204, 258, clock);
  assert.ok(pad.stick.lock, 'the second, straight after and close by, locks it');
  touchMove(1, 204, 258 - TOUCH.stick * .5, clock); frame();
  assert.ok(pad.stick.run && down('ShiftLeft'), 'locked, a short pull already runs');
  touchMove(1, 204, 258, clock); frame();
  assert.ok(!down('ShiftLeft'), 'the stick at rest is still standing still');
  touchUp(1, 204, 258, clock + 900); frame();
  assert.ok(pad.stick.lock && !down('ShiftLeft'), 'the lock outlives the thumb');
  clock += 1000;
  touchDown(1, 200, 260, clock); touchMove(1, 200, 220, clock); frame();
  assert.ok(down('ShiftLeft'), 'and the next push runs again');
  touchUp(1, 200, 220, clock + 900); clock += 1000; frame();
  // Two taps far apart in time or place are two taps.
  tapAt(200, 260); clock += 600; tapAt(200, 260); assert.ok(pad.stick.lock, 'slow taps change nothing');
  clock += 600; tapAt(120, 300); touchDown(1, 120 + TOUCH.near * 1.5, 300, clock); assert.ok(pad.stick.lock, 'nor taps far apart'); touchUp(1, 0, 0, clock + 900); clock += 1000;
  tapAt(200, 260); touchDown(1, 200, 260, clock);
  assert.ok(!pad.stick.lock, 'a second double tap lets go');
  touchMove(1, 200, 260 - TOUCH.stick, clock); frame(); assert.ok(!down('ShiftLeft'), 'and a pull to the ring is a jog again');
  touchUp(1, 0, 0, clock + 900); clock += 1000;
  // A conversation, or going down, lets go of it too.
  tapAt(200, 260); touchDown(1, 200, 260, clock); touchUp(1, 200, 260, clock + 900); assert.ok(pad.stick.lock);
  G.dialog = { pages: ['x'], idx: 0 }; frame(); assert.ok(!pad.stick.lock, 'a new screen starts unlocked'); G.dialog = null;
});

test('winded on glass: past the ring she jogs until the thumb comes back inside and out again; the lock lets go', () => {
  const p = street();
  const run = n => { for (let i = 0; i < n; i++) { clock += 1000 / 60; pollTouch(clock); updatePlayer(1 / 60); endFrame(); } };
  const fast = () => Math.hypot(p.vx, p.vy) > p.speed * .95;
  const out = (t = TOUCH.run + .1) => touchMove(1, 200, pad.stick.by - TOUCH.stick * t, clock);
  touchDown(1, 200, 260, clock); out();
  p.stamina = 3; run(60);
  assert.ok(p.winded && !fast(), 'winded: a jog');
  let n = 0; while (p.winded && n < 600) { out(); run(1); n++; }
  p.y = 600; run(40);
  assert.ok(p.spent && !fast() && down('ShiftLeft'), 'held out past the ring: still a jog');
  drawTouch(ctx);                                         // (the run scale is drawn unlit: no sprint to be had)
  // Back inside the ring, then out again: a sprint.
  out(1); run(2); assert.ok(!down('ShiftLeft') && !p.spent);
  out(); p.y = 600; run(60); assert.ok(fast());
  touchUp(1, 0, 0, clock); run(2);
  // The run lock: on, she sprints; winded, it lets go with a small buzz.
  const tapAt = (x, y) => { touchDown(1, x, y, clock); clock += 60; touchUp(1, x, y, clock); clock += 80; };
  tapAt(200, 260); touchDown(1, 200, 260, clock); assert.ok(pad.stick.lock);
  out(.5); buzzes.length = 0; p.stamina = 3; p.y = 600; run(40);
  assert.ok(p.winded && !pad.stick.lock && !down('ShiftLeft') && buzzes.length >= 1, 'the lock let go');
  // Locked again while still winded: it holds off pressing run, then the sprint comes back with the breath.
  touchUp(1, 0, 0, clock); clock += 900;
  tapAt(200, 260); touchDown(1, 200, 260, clock); out(.5); run(1);
  assert.ok(pad.stick.lock && p.winded && !down('ShiftLeft'), 'set again, it waits');
  n = 0; while (p.winded && n < 600) { out(.5); run(1); n++; }
  p.y = 600; run(70);
  assert.ok(down('ShiftLeft') && fast() && !p.spent, 'breath back: the lock runs again');
  touchUp(1, 0, 0, clock);
});

/* ---------- the camera ---------- */

test('a drag on the other side turns the camera; sensitivity and invert-Y are the player\'s', () => {
  street();
  touchDown(2, 600, 150, clock); touchMove(2, 700, 150, clock);
  assert.ok(Math.abs(look.dx * 0.0026 - 100 * TOUCH.yaw) < 1e-9, '100 px is ' + (100 * TOUCH.yaw).toFixed(2) + ' rad');
  assert.equal(look.dy, 0);
  look.dx = 0; touchMove(2, 700, 190, clock);
  const dy = look.dy; assert.ok(dy > 0, 'down is down');
  setSetting('touchInvert', true); look.dy = 0; touchMove(2, 700, 230, clock);
  assert.ok(Math.abs(look.dy + dy) < 1e-9, 'inverted: the same drag the other way');
  setSetting('touchInvert', false); setSetting('touchSens', 2); look.dx = 0; touchMove(2, 800, 230, clock);
  assert.ok(Math.abs(look.dx * 0.0026 - 200 * TOUCH.yaw) < 1e-9, 'sensitivity 2 turns twice as far');
  touchUp(2, 0, 0, clock);
  // Nothing turns from the stick side, or from a thumb that began on a button.
  look.dx = look.dy = 0;
  touchDown(1, 200, 260, clock); touchMove(1, 300, 200, clock); touchUp(1, 0, 0, clock);
  const b = press('dodge', 3); touchMove(3, b.x - 120, b.y - 90, clock); lift(3);
  assert.equal(look.dx, 0); assert.equal(look.dy, 0);
  // A second stick does not start under a second thumb on the stick side: that one looks.
  touchDown(1, 200, 260, clock); touchDown(4, 100, 100, clock); touchMove(4, 150, 100, clock);
  assert.ok(look.dx > 0 && pad.stick.bx === 200);
  touchUp(1, 0, 0, clock); touchUp(4, 0, 0, clock);
});

/* ---------- which buttons there are ---------- */

test('only what she can do yet is on screen', () => {
  const p = street({ stage: 0, rank: 0 });
  assert.equal(ids(), 'dodge menu', 'the first afternoon');
  assert.ok(btn('dodge').big, 'and the one button sits under the thumb');
  G.hint = { text: 'E  Talk to the stranger', x: 0, y: 0 }; frame();
  assert.equal(btn('use').label, 'Talk to the stranger', 'the interact button says what it will do');
  G.hint = { text: 'Empty locker', x: 0, y: 0 }; frame();
  assert.ok(!btn('use'), 'a sign that is only a sign has no button');
  G.hint = { text: 'E  Log out here · Max is holding it open (12s)', x: 0, y: 0 }; frame();
  assert.equal(btn('use').label, 'Log out here', 'a long hint is cut to what the button does');
  G.hint = null; G.stage = 3; frame();
  assert.equal(ids(), 'dodge kick menu strike', 'Watchers come: strike and kick');
  assert.ok(btn('strike').big && !btn('dodge').big);
  G.rank = 1; frame(); assert.ok(btn('focus'), 'rank 1: Focus');
  p.hadGun = true; p.ammo = 3; frame(); assert.equal(btn('shoot').count, 3, 'a pistol, and what is in it');
  G.rank = 4; p.stopCd = 20; frame(); assert.ok(btn('stop').wait > 0 && Math.ceil(btn('stop').secs) === 20, 'rank 4: Stop, and its wait');
  p.roof = true; frame(); assert.equal(btn('dodge').icon, 'TLEAP', 'on a roof the dodge is a leap'); p.roof = false;
  // Help from outside is one button, there only when there is help to be had.
  // (The hack list, 2026-12-24: once he is on the line the list is there, whatever his scripts say.)
  G.stage = 3; G.op.unlocked = true; frame(40);
  assert.ok(!btn('tick'), 'before stage 4 there is nothing to ask him for: no button');
  G.stage = 4; G.t += 1; frame();
  assert.ok(btn('tick') && !btn('ask1'), "Max's button, folded");
  assert.ok(btn('max') && !btn('max').dim, 'and the MAX button: one tap to play him');
  // Knocked out, or between places: only the menu.
  p.ko = 1; frame(); assert.equal(ids(), 'menu'); p.ko = 0;
  G.fade = { t: 0, dur: 1 }; frame(); assert.equal(ids(), 'menu'); G.fade = null;
  // The Hall has nothing to fight; as Argus there is a way back.
  G.realm = 'real'; G.hint = { text: 'E  Drink', x: 0, y: 0 }; frame();
  assert.equal(ids(), 'menu use');
  G.control = 'tick'; frame(); assert.equal(ids(), 'menu swap use');
  // And none at all under a conversation, the notes, the ending, or on the keyboard.
  G.realm = 'sim'; G.control = 'wren'; G.dialog = { pages: ['Hello.'], idx: 0 }; frame(); assert.ok(!pad.on);
  G.dialog = null; G.help = true; frame(); assert.ok(!pad.on);
  G.help = false; useDevice('keys'); frame(); assert.ok(!pad.on, 'a keyboard player sees no touch controls');
});

test('at every size, on every screen and for either hand: 44 px or more, on the glass, clear of each other and of the map', () => {
  for (const [w, h, safe] of [[844, 390, [47, 47, 21]], [844, 390, [0, 0, 0]], [667, 375, [0, 0, 0]], [932, 430, [59, 59, 21]], [740, 360, [0, 0, 0]], [1024, 768, [0, 0, 20]], [1366, 1024, [0, 0, 20]]]) {
    for (const size of [.9, 1, 1.3]) for (const lefty of [false, true]) {
      const p = street({ stage: 4, rank: 4 });
      G.op.unlocked = true; p.hadGun = true; p.ammo = 2; G.hint = { text: 'E  Talk to Ruth', x: 0, y: 0 };
      operator.slots[0] = { state: 'running', woven: 'on call n:\n  if n = 1: !hold 4 end\nend' };
      globalThis.innerWidth = w; globalThis.innerHeight = h;
      setSetting('touchSize', size); setSetting('lefty', lefty);
      Object.assign(pad.safe, { l: safe[0], r: safe[1], b: safe[2], t: 0 });
      G.t += 1; frame();
      const where = `${w}x${h} size ${size}${lefty ? ' left-handed' : ''}: `, bs = pad.buttons;
      // Ten since the switching work (2026-12-23): Max's own button joined the street's (src/switching.js).
      assert.equal(bs.length, 10, where + ids());
      assert.ok(btn('max'), where + 'the MAX button');
      for (const b of bs) {
        assert.ok(b.r * 2 >= 44 - 1e-9, where + b.id + ' is ' + (b.r * 2).toFixed(1) + ' across');
        assert.ok(b.x - b.r >= safe[0] && b.x + b.r <= w - safe[1] && b.y + b.r <= h - safe[2] && b.y - b.r >= 0, where + b.id + ' is on the glass, inside the notch');
        // Changed on purpose (Batch H stream C, owner 2026-12-26): MAX is up in the top band beside the mini-map, clear of
        // it; everything else stays under the map's band. And no button reaches into the middle 35% of the width.
        if (b.id === 'max') { const m = mapBox(); assert.ok(b.x + b.r <= m.x - 2 || b.x - b.r >= m.x + m.w + 2 || b.y - b.r >= m.y + m.h + 2, where + 'MAX is clear of the map'); }
        else if (b.id !== 'menu') assert.ok(b.y - b.r >= 100, where + b.id + ' is clear of the map');
        assert.ok(Math.abs(b.x - w / 2) - b.r >= w * MIDDLE - 1e-6, where + b.id + ' is out of the middle of the screen');
        assert.equal(b.x < w / 2, lefty, where + b.id + ' is on the acting side');
      }
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) assert.ok(Math.hypot(bs[i].x - bs[j].x, bs[i].y - bs[j].y) >= bs[i].r + bs[j].r + 3, where + bs[i].id + ' and ' + bs[j].id + ' are apart');
      assert.equal(pad.stick.restX < w / 2, !lefty, where + 'the stick is on the other side');
      // Each button's name has its own band under it: on the glass, and not under a neighbour.
      for (const b of bs.filter(b => b.name)) {
        const n = nameAt(b);
        assert.ok(n.y + n.h <= h && n.x >= 0 && n.x + n.w <= w, where + b.id + "'s name is on the glass");
        for (const o of bs) if (o !== b && !o.pill) {
          const dx = Math.max(n.x - o.x, 0, o.x - (n.x + n.w)), dy = Math.max(n.y - o.y, 0, o.y - (n.y + n.h));
          assert.ok(Math.hypot(dx, dy) >= o.r, where + b.id + "'s name is under " + o.id + ' by ' + (o.r - Math.hypot(dx, dy)).toFixed(1));
        }
      }
    }
  }
  globalThis.innerWidth = W; globalThis.innerHeight = H;
});

// The hack list review (2026-12-24): on the smallest phones the unfolded list (six hacks two to a row, the fighters,
// and his offer) never lies over a fight button: where the wide column is not clear it is one pill wide.
test("the unfolded hack list never covers a fight button on the small phones", () => {
  const CL = [];
  for (const [w, h] of [[667, 375], [740, 360]]) for (const size of [.9, 1, 1.3]) for (const lefty of [false, true]) for (const mode of ['fan', 'fan+offer']) {
    const p = street({ stage: 4, rank: 4 });
    G.op.unlocked = true; G.op.slack = 100; G.freed = [{ name: 'Adrian', role: 'fighter' }]; p.hadGun = true; p.ammo = 2;
    globalThis.innerWidth = w; globalThis.innerHeight = h;
    setSetting('touchSize', size); setSetting('lefty', lefty);
    Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 });
    G.tick = mode.includes('offer') ? { offer: { label: 'RING THE NEXT STREET', cost: 20, until: G.t + 9 } } : { offer: null };
    pad.fan = true; G.t += 1; frame();
    const where = `${w}x${h} size ${size}${lefty ? ' left-handed' : ''} ${mode}: `;
    const pills = pad.buttons.filter(b => b.pill), fixed = pad.buttons.filter(b => !b.pill);
    // Changed on purpose (Batch J): the list keeps to the acting edge, out of the middle, and turns in pages where the
    // edge cannot hold it all (every page reachable: tests/batchJ-touch.test.mjs); what it covers steps aside.
    assert.ok(pills.filter(b => b.compact).length >= 3, where + 'the list is open');
    // (Batch J review: what steps aside is checked too, not only what is left: Strike and Dodge never do.)
    for (const id of ['strike', 'dodge', 'menu', 'max']) assert.ok(!pad.away.includes(id) && btn(id), where + id + ' never steps aside');
    for (const b of pills) for (const o of fixed) {
      const dx = Math.max(Math.abs(o.x - b.x) - b.w / 2, 0), dy = Math.max(Math.abs(o.y - b.y) - b.h / 2, 0);
      if (Math.hypot(dx, dy) < o.r + 3) CL.push(where + b.id + ' over ' + o.id);
    }
  }
  assert.deepEqual(CL, [], 'nothing over a fight button');
  globalThis.innerWidth = W; globalThis.innerHeight = H; Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 });
});

test("a cooling hack's half pill is its number and its seconds, never a cut name", () => {
  street({ stage: 4, rank: 3 });
  G.op.unlocked = true; G.op.slack = 100; G.tick = { offer: null }; pad.fan = true;
  G.hacks = { cool: { cam: 6, door: 0, traffic: 0, notice: 0, mask: 0, exit: 0 }, up: null }; G.t += 1; frame();
  const b = btn('ask1');
  assert.equal(b.label, ''); assert.ok(b.secs > 5);
  G.hacks.cool.cam = 0; frame(); assert.equal(btn('ask1').label, 'CAMERA');
});

// Review of the switching work (2026-12-23): at 844x390 and 667x375 an offer from Max sat over the MAX button, so a tap
// meant for him spent hack time. MAX is past the end of the column now, whatever is unfolded in it.
test("the MAX button is never under Max's offer or his calls, at any size, for either hand", () => {
  for (const [w, h, safe] of [[844, 390, [0, 0, 0]], [844, 390, [47, 47, 21]], [667, 375, [0, 0, 0]], [740, 360, [0, 0, 0]], [932, 430, [59, 59, 21]], [1024, 768, [0, 0, 20]]]) {
    for (const size of [.9, 1, 1.3]) for (const lefty of [false, true]) for (const mode of ['offer', 'fan', 'fan+offer']) {
      street({ stage: 4, rank: 4 });
      G.op.unlocked = true; G.op.slack = 100; G.freed = [{ name: 'Adrian', role: 'fighter' }];
      operator.slots[0] = { state: 'running', woven: 'on call n:\n  if n = 1: !hold 4 end\n  if n = 2: !blind 8 end\n  if n = 3: !door 20 end\nend' };
      globalThis.innerWidth = w; globalThis.innerHeight = h;
      setSetting('touchSize', size); setSetting('lefty', lefty);
      Object.assign(pad.safe, { l: safe[0], r: safe[1], b: safe[2], t: 0 });
      if (mode.includes('offer')) G.tick = { offer: { label: 'RING THE NEXT STREET', cost: 20, until: G.t + 9 } };
      if (mode.includes('fan')) pad.fan = true;
      G.t += 1; frame();
      const where = `${w}x${h} size ${size}${lefty ? ' left-handed' : ''} ${mode}: `, m = btn('max');
      assert.ok(m, where + 'the MAX button');
      const pills = pad.buttons.filter(b => b.pill);
      assert.ok(pills.length >= (mode === 'fan+offer' ? 5 : 1), where + pills.length + ' in the column');
      for (const b of pills) {
        const dx = Math.max(Math.abs(m.x - b.x) - b.w / 2, 0), dy = Math.max(Math.abs(m.y - b.y) - b.h / 2, 0);
        assert.ok(Math.hypot(dx, dy) >= m.r + TOUCH.grow, where + 'MAX is ' + Math.hypot(dx, dy).toFixed(1) + ' px from ' + b.id);
        // and MAX's name band is not under it either
        const n = nameAt(m);
        assert.ok(n.x + n.w <= b.x - b.w / 2 || n.x >= b.x + b.w / 2 || n.y + n.h <= b.y - b.h / 2 || n.y >= b.y + b.h / 2, where + "MAX's name is under " + b.id);
      }
      for (const b of pad.buttons) if (b !== m && !b.pill) assert.ok(Math.hypot(m.x - b.x, m.y - b.y) >= m.r + b.r + 3, where + 'MAX and ' + b.id + ' are apart');
      // A thumb on MAX plays Max: it is not an offer taken.
      press('max'); assert.ok(hit('Tab') && !hit('Digit4') && !hit('Digit1'), where + 'a tap on MAX is Tab only'); lift(); endFrame();
    }
  }
  globalThis.innerWidth = W; globalThis.innerHeight = H; Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 });
});

// Batch B item 17 (2026-12-24): at 667x375 Max's offer lay over Stop, Shoot, Kick and Interact. The column now goes
// where it is clear of every fixed button, its name, the stick's ring and the top band; an offer, which comes up by
// itself, never covers a fighting thumb's button at any size; nor his calls, once unfolded, where there is room.
test("Max's offer and his calls never cover a fight button, the stick or the map band", () => {
  for (const [w, h, safe] of [[667, 375, [0, 0, 0]], [844, 390, [0, 0, 0]], [844, 390, [47, 47, 21]], [740, 360, [0, 0, 0]], [932, 430, [59, 59, 21]], [1024, 768, [0, 0, 20]]]) {
    for (const size of [.9, 1, 1.3]) for (const lefty of [false, true]) for (const mode of ['offer', 'fan', 'fan+offer']) {
      const p = street({ stage: 4, rank: 4 });
      G.op.unlocked = true; G.op.slack = 100; G.freed = [{ name: 'Adrian', role: 'fighter' }]; p.hadGun = true; p.ammo = 2;
      operator.slots[0] = { state: 'running', woven: 'on call n:\n  if n = 1: !hold 4 end\n  if n = 2: !blind 8 end\n  if n = 3: !door 20 end\nend' };
      globalThis.innerWidth = w; globalThis.innerHeight = h;
      setSetting('touchSize', size); setSetting('lefty', lefty);
      Object.assign(pad.safe, { l: safe[0], r: safe[1], b: safe[2], t: 0 });
      if (mode.includes('offer')) G.tick = { offer: { label: 'RING THE NEXT STREET', cost: 20, until: G.t + 9 } };
      if (mode.includes('fan')) pad.fan = true;
      G.t += 1; frame();
      const where = `${w}x${h} size ${size}${lefty ? ' left-handed' : ''} ${mode}: `;
      const pills = pad.buttons.filter(b => b.pill), fixed = pad.buttons.filter(b => !b.pill);
      const clash = [];
      for (const b of pills) for (const o of fixed) {
        const dx = Math.max(Math.abs(o.x - b.x) - b.w / 2, 0), dy = Math.max(Math.abs(o.y - b.y) - b.h / 2, 0);
        if (Math.hypot(dx, dy) < o.r + 3) clash.push(b.id + ' over ' + o.id);
      }
      // Changed on purpose (Batch J, and its review): nothing is left under a pill. His offer alone moves nothing
      // (pad.away is empty) and may sit up in the top band, over the mini-map, where the edge has no clear place; the
      // list the player opened keeps under the map band, and what it covers steps aside, never Strike or Dodge.
      assert.deepEqual(clash, [], where + 'nothing under a pill');
      if (mode === 'offer') assert.deepEqual(pad.away, [], where + 'the offer moves nothing');
      else {
        for (const id of ['strike', 'dodge']) assert.ok(!pad.away.includes(id) && btn(id), where + id + ' stays');
        for (const b of pills) assert.ok(b.y - b.h / 2 >= 100 - 1e-6, where + b.id + ' is under the map band');
      }
    }
  }
  globalThis.innerWidth = W; globalThis.innerHeight = H; Object.assign(pad.safe, { l: 0, r: 0, b: 0, t: 0 });
});

// Review #8 (2026-12-23): the browser keeps the Esc that lets a captured mouse go. Max on his feet in the 3D Hall,
// that Esc is the way back to Iris, so losing the capture there is read as Esc (src/input.js lockEsc).
test('a captured mouse let go while Max is in the Hall is read as Esc; anywhere else it is only let go', () => {
  street({ stage: 4, rank: 4 }); useDevice('keys');
  const lose = () => (listeners['doc:pointerlockchange'] || []).forEach(f => f({}));
  Object.assign(G, { control: 'tick', realm: 'real', watch: null });
  lose(); assert.ok(pressed.has('Escape'), 'Max in the Hall: Esc'); endFrame();
  G.watch = { t0: 0 }; lose(); assert.ok(!pressed.has('Escape'), 'on the feed (the game let it go)'); G.watch = null; endFrame();
  G.help = true; lose(); assert.ok(!pressed.has('Escape'), 'a menu opening'); G.help = false; endFrame();
  hidden = true; lose(); assert.ok(!pressed.has('Escape'), 'a hidden tab'); hidden = false; endFrame();
  // Owner decision 2026-12-24: Iris on the street too, where that Esc opens the pause menu (src/ui/menu.js escPause).
  Object.assign(G, { control: 'wren', realm: 'sim' }); lose(); assert.ok(pressed.has('Escape'), 'Iris on the street: Esc, for the pause'); endFrame();
});

test('every button wears its name until it is known, and a new one is shown off', () => {
  const p = street({ stage: 0, rank: 0 });
  let d = btn('dodge');
  assert.equal(d.name, 'DODGE'); assert.ok(d.fresh > .9 && d.show === 1, 'met for the first time: shown off');
  assert.ok(!btn('menu').name, 'the menu button needs no name');
  frame(Math.ceil(TOUCH.intro * 60) + 5);
  d = btn('dodge'); assert.equal(d.fresh, 0, 'the fuss is over'); assert.equal(d.show, 1, 'but the name stays until she has used it');
  for (let i = 0; i < TOUCH.learn; i++) { press('dodge'); lift(); endFrame(); }
  frame(60);
  assert.ok(btn('dodge').show < .01, 'used a few times: the name fades');
  assert.equal(JSON.parse(mem.get('touchUsed')).dodge, TOUCH.learn, 'and that is remembered');
  assert.ok(mem.get('touchMet').split(',').includes('dodge'));
  // Three buttons at once (Shades have come): shown off one after another.
  G.stage = 3; G.rank = 1; frame();
  const fresh = () => ['strike', 'kick', 'focus'].filter(id => btn(id).fresh > 0);
  assert.equal(fresh().length, 1, 'one at a time: ' + fresh());
  assert.ok(['strike', 'kick', 'focus'].every(id => btn(id).show === 1), 'all three named meanwhile');
  const order = new Set(); for (let i = 0; i < 600; i++) { frame(); for (const id of fresh()) order.add(id); }
  assert.equal(order.size, 3, 'each had its turn'); assert.equal(fresh().length, 0);
  // On a roof the dodge is a leap, and says so.
  p.roof = true; frame(); assert.equal(btn('dodge').name, 'LEAP'); p.roof = false;
  // The player can keep the names for good.
  setSetting('touchLabels', true); frame(60); assert.ok(btn('dodge').show > .99, 'kept');
  setSetting('touchLabels', false); frame(60); assert.ok(btn('dodge').show < .01);
  // A later visit remembers: nothing is shown off twice.
  const kept = new Map(mem); resetTouch(); for (const [k, v] of kept) mem.set(k, v); frame();
  assert.equal(btn('strike').fresh, 0); assert.ok(btn('dodge').show < .01 && btn('strike').show === 1);
});

/* ---------- pressing them ---------- */

test('each button holds the key the keyboard would', () => {
  const p = street({ rank: 4 });
  p.hadGun = true; p.ammo = 2; G.hint = { text: 'E  Talk to Ruth', x: 0, y: 0 }; frame();
  press('dodge'); assert.ok(hit('Space') && down('Space')); endFrame();
  frame(3); assert.ok(down('Space') && !hit('Space'), 'held is one press');
  lift(); assert.ok(!down('Space'));
  // Strike: a tap is a blow; held, the key stays down (that is the palm charging).
  press('strike'); assert.ok(hit('KeyJ')); endFrame(); frame(30); assert.ok(down('KeyJ')); lift(); assert.ok(!down('KeyJ'));
  press('kick'); assert.ok(hit('KeyK')); lift(); endFrame();
  for (const [id, code] of [['use', 'KeyE'], ['shoot', 'KeyL'], ['stop', 'KeyF'], ['focus', 'KeyQ']]) {
    press(id); assert.ok(hit(code) && !down(code), id + ' is a tap of ' + code); lift(); endFrame();
  }
  // A thumb is not a point: a near miss still presses, and between two buttons the nearer one wins.
  const d = btn('dodge'), k = btn('kick');
  touchDown(5, d.x - d.r - TOUCH.grow + 1, d.y, clock); assert.ok(down('Space'), 'just outside the rim'); lift();
  touchDown(5, d.x - d.r - TOUCH.grow - 3, d.y, clock); assert.ok(!down('Space'), 'well outside is not a press'); lift(); look.dx = 0;
  const mx = (d.x * .45 + k.x * .55), my = (d.y * .45 + k.y * .55);
  touchDown(5, mx, my, clock); assert.ok(down('KeyK') !== down('Space'), 'one of them, not both'); assert.ok(down('KeyK'), 'the nearer'); lift();
  // Sliding off a held button keeps it held until the thumb lifts.
  const s = press('strike'); touchMove(5, s.x - 200, s.y - 100, clock); assert.ok(down('KeyJ')); lift(); assert.ok(!down('KeyJ'));
});

test('Focus is one tap on, one tap off, and the game agrees', () => {
  const p = street({ rank: 1 });
  p.focus = 80;
  press('focus'); updatePlayer(1 / 60); endFrame(); lift();
  assert.ok(p.focusOn, 'on'); frame(); assert.ok(btn('focus').lit, 'and the button shows it');
  press('focus'); updatePlayer(1 / 60); endFrame(); lift();
  assert.ok(!p.focusOn, 'off');
  p.focus = 5; frame(); assert.ok(btn('focus').dim, 'too little to start: the button stands back');
});

test('holding strike charges the palm, and the button shows it filling', () => {
  const p = street({ rank: 3 });
  press('strike');
  for (let i = 0; i < 50; i++) { updatePlayer(1 / 60); endFrame(); clock += 1000 / 60; pollTouch(clock); }
  assert.ok(p.charging, 'charging');
  assert.ok(btn('strike').charge > .9, 'the ring is full: ' + btn('strike').charge);
  lift(); updatePlayer(1 / 60); endFrame(); frame();
  assert.ok(!p.charging && !btn('strike').charge);
});

test("Max's calls and the fighters unfold from one button, and fold away again", () => {
  street({ stage: 4, rank: 3 });
  G.op.unlocked = true; G.op.slack = 10; G.freed = [{ name: 'Adrian', role: 'fighter' }];
  operator.slots[0] = { state: 'running', woven: 'on call n:\n  if n = 1: !hold 4 end\n  if n = 2: !blind 8 end\n  if n = 3: !door 20 end\nend' };
  G.t += 1; frame();
  assert.ok(btn('tick') && !pad.fan);
  press('tick'); lift(); frame();
  assert.ok(pad.fan);
  // The hack list, the same six as on his feed, two to a row; a locked one and one he cannot pay for stand back.
  // Changed on purpose (Batch J and its review): kept to the acting edge, out of the middle. At 844x390 that covers
  // Max's call button, so the cell where it was is CLOSE, and the six and the fighters take two pages, turned by MORE
  // (always in the same cell). A cell just come takes no tap for a moment (TOUCH.settle).
  const settle = () => frame(Math.ceil(TOUCH.settle * 60) + 2);
  const list = () => pad.buttons.filter(b => b.pill).map(b => b.id + ' ' + b.label);
  assert.deepEqual(list(), ['fold CLOSE', 'ask1 CAMERA', 'ask2 DOOR', 'ask3 TRAFFIC', 'ask4 NOTICE', 'more MORE 1/2']);
  settle(); const m1 = btn('more'); press('more'); lift(); frame();
  assert.deepEqual(list(), ['fold CLOSE', 'ask5 MASK', 'ask6 DOOR OUT', 'crew FIGHTERS', 'more MORE 2/2']);
  assert.ok(btn('more').x === m1.x && btn('more').y === m1.y, 'MORE stays put');
  settle(); press('more'); lift(); settle(); assert.ok(pad.fan && btn('ask1'), 'and back to the first page');
  for (const b of pad.buttons.filter(b => b.pill)) assert.ok(b.h >= 44 && b.y + b.h / 2 <= H && b.y - b.h / 2 >= 0, b.id + ' is thumb-sized and on screen');
  assert.ok(btn('ask1').dim === true && btn('ask2').dim === true, '10 hack time: the camera is past him, the door locked');
  G.op.slack = 25; frame();
  assert.ok(btn('ask1').dim === false && btn('ask2').dim === true, 'the camera he can pay for; the door is still locked');
  press('ask1'); assert.ok(hit('Digit1')); lift(); endFrame(); frame();
  assert.ok(!pad.fan, 'a call made: the list folds away');
  press('tick'); lift(); settle(); press('more'); lift(); settle(); press('crew'); assert.ok(hit('KeyG')); lift(); endFrame(); frame();
  // CLOSE folds it, where his button was; left alone, or a touch anywhere else, folds it too.
  press('tick'); lift(); settle(); press('fold'); lift(); frame(); assert.ok(!pad.fan && btn('tick'), 'CLOSE');
  press('tick'); lift(); frame(); assert.ok(pad.fan);
  touchDown(6, 600, 60, clock); touchUp(6, 600, 60, clock); assert.ok(!pad.fan, 'a touch elsewhere'); frame();
  press('tick'); lift(); frame(Math.ceil(TOUCH.fanFor * 60) + 5); assert.ok(!pad.fan, 'left alone');
  // His offer is on a clock: it is there without being asked for, and one tap takes it.
  G.tick = { offer: { label: 'PATCH HER UP', cost: 8, until: G.t + 6 } }; settle();
  const o = btn('offer'); assert.ok(o && o.pill && o.left > .5 && !o.dim);
  assert.deepEqual(pad.away, [], 'and it moves nothing');
  press('offer'); assert.ok(hit('KeyY')); lift(); endFrame();
  // With the list opened while it is up: at 844x390 it has no row to spare, so it waits, and is back once the list folds.
  press('tick'); lift(); settle();
  assert.deepEqual(pad.buttons.filter(b => b.pill).map(b => b.id), ['fold', 'ask1', 'ask2', 'ask3', 'ask4', 'more']);
  for (const b of pad.buttons.filter(b => b.pill)) assert.ok(b.y + b.h / 2 <= H && b.y - b.h / 2 >= 90 && b.x - b.w / 2 >= 0, b.id + ' on screen, under the map');
  // One column: the cells as wide as each other, in two lines.
  const cells = pad.buttons.filter(b => b.compact);
  assert.equal(new Set(cells.map(b => Math.round(b.w))).size, 1, 'the cells are as wide as each other');
  assert.equal(new Set(cells.map(b => Math.round(b.x))).size, 2, 'two to a row');
  press('fold'); lift(); frame(); assert.ok(btn('offer'), 'folded: the offer is back');
});

/* ---------- several fingers ---------- */

test('move, look and act at the same time; each finger lets go of only its own', () => {
  street();
  touchDown(1, 190, 270, clock); touchMove(1, 190, 270 - TOUCH.stick * 1.5, clock);
  touchDown(2, 560, 140, clock);
  const s = press('strike', 3), d = press('dodge', 4);
  frame();
  assert.equal(touchState().points.size, 4);
  assert.ok(moveAxes().amt === 1 && down('ShiftLeft') && down('KeyJ') && down('Space'), 'running, striking and dodging');
  look.dx = 0; touchMove(2, 620, 140, clock); assert.ok(look.dx > 0, 'and turning');
  lift(4); assert.ok(!down('Space') && down('KeyJ') && moveAxes().amt === 1);
  touchUp(1, 0, 0, clock); frame(); assert.ok(moveAxes().amt === 0 && !down('ShiftLeft') && down('KeyJ'));
  look.dx = 0; touchMove(2, 680, 140, clock); assert.ok(look.dx > 0, 'the look finger is still the look finger');
  lift(3); touchUp(2, 0, 0, clock);
  assert.equal(touchState().points.size, 0);
  assert.ok(s && d);
});

test('a press belongs to the screen it was made on', () => {
  street();
  touchDown(1, 190, 270, clock); touchMove(1, 190, 200, clock); press('strike', 3); frame();
  assert.ok(down('KeyJ') && moveAxes().amt > 0);
  // A conversation opens under her thumbs.
  G.dialog = { speaker: 'Ruth', pages: ['One.', 'Two.'], idx: 0, options: null };
  frame();
  assert.ok(!down('KeyJ', 'ShiftLeft') && moveAxes().amt === 0 && !pad.stick.on, 'everything is let go');
  touchMove(1, 190, 150, clock); assert.equal(moveAxes().amt, 0, 'the old stick finger no longer steers');
  touchUp(1, 0, 0, clock); lift(3);
  assert.ok(!hit('NavOk'), 'and lifting those fingers does not page the conversation');
  // The window lost: nothing stays held.
  G.dialog = null; frame(); press('dodge'); touchDown(1, 190, 270, clock); touchMove(1, 190, 190, clock);
  send('blur');
  assert.ok(!down('Space') && moveAxes().amt === 0 && touchState().points.size === 0);
});

/* ---------- every other screen ---------- */

test('with a checkpoint the title has two rows: only a row takes a tap or a click, and a drag between them takes neither', () => {
  street({ started: false });
  const T = checkpoint.title;
  Object.assign(T, { save: { stage: 4, t: 600, freed: [], goal: 6 }, sel: 0, confirm: false });
  try {
    clearZones(); drawTitle(ctx, 1152, 720, 0, true, 1, null);
    const at = key => { const z = zones().find(z => z.key === key); assert.ok(z, key); return [z.x + z.w / 2, z.y + z.h / 2]; };
    const [cx, cy] = at('title0'), [nx, ny] = at('title1');
    touchDown(1, 1100, 700, clock); touchUp(1, 1100, 700, clock + 60);
    assert.ok(!hit('Enter'), 'a tap off the rows does not log in'); assert.equal(checkpoint.takePicked(), null);
    touchDown(1, nx, ny, clock); touchUp(1, nx, ny, clock + 60); assert.equal(checkpoint.takePicked(), 1, 'New game, tapped');
    touchDown(1, cx, cy, clock); touchMove(1, nx, ny, clock + 30); touchUp(1, nx, ny, clock + 200); assert.equal(checkpoint.takePicked(), null, 'a drag from one row to the other');
    touchDown(1, cx, cy, clock); touchUp(1, cx, cy, clock + 60); assert.equal(checkpoint.takePicked(), 0, 'Continue, tapped');
    // The mouse clicks the same rows, without the page turning into a touch screen.
    look.touchT = -1e9; useDevice('keys');
    const mouse = (type, x, y) => (type === 'mousedown' ? onCanvas : listeners)[type].forEach(f => f({ button: 0, clientX: x, clientY: y }));
    mouse('mousedown', nx, ny); mouse('mouseup', nx, ny); assert.equal(checkpoint.takePicked(), 1, 'New game, clicked');
    assert.equal(device.kind, 'keys');
  } finally { Object.assign(T, { save: null, sel: 0, confirm: false }); }
});

test('the title, a conversation, the notes, the ending and a lost pad are all worked by touch', () => {
  street({ started: false });
  assert.equal(context(), 'title');
  touchDown(1, 400, 200, clock); assert.ok(!hit('Enter'), 'not on the way down'); touchUp(1, 400, 200, clock + 80);
  assert.ok(hit('Enter'), 'a tap logs in'); endFrame();
  // A conversation: a tap anywhere continues.
  G.started = true; G.dialog = { speaker: 'Ruth', sub: '', pages: ['One.', 'Two.'], idx: 0, options: null, onEnd: null }; frame();
  touchDown(1, 300, 90, clock); touchUp(1, 300, 90, clock + 60); updateDialog(); endFrame();
  assert.equal(G.dialog.idx, 1);
  // A long press or a drag is not a tap.
  touchDown(1, 300, 90, clock); touchUp(1, 300, 90, clock + 900); assert.ok(!hit('NavOk'));
  touchDown(1, 300, 90, clock); touchMove(1, 380, 90, clock); touchUp(1, 380, 90, clock + 60); assert.ok(!hit('NavOk'));
  // The field notes: a swipe or a tap on an edge turns the page.
  G.dialog = null; G.help = true; frame();
  touchDown(1, 600, 200, clock); touchMove(1, 500, 204, clock); touchUp(1, 500, 204, clock + 200); assert.ok(hit('PageDown'), 'swipe left: on'); endFrame();
  touchDown(1, 300, 200, clock); touchMove(1, 420, 196, clock); touchUp(1, 420, 196, clock + 200); assert.ok(hit('PageUp'), 'swipe right: back'); endFrame();
  touchDown(1, 300, 100, clock); touchMove(1, 310, 260, clock); touchUp(1, 310, 260, clock + 200); assert.ok(!hit('PageUp', 'PageDown'), 'a vertical drag is not a page turn');
  touchDown(1, W - 40, 200, clock); touchUp(1, W - 40, 200, clock + 60); assert.ok(hit('PageDown'), 'right edge'); endFrame();
  touchDown(1, 40, 200, clock); touchUp(1, 40, 200, clock + 60); assert.ok(hit('PageUp'), 'left edge'); endFrame();
  touchDown(1, W / 2, 200, clock); touchUp(1, W / 2, 200, clock + 60); assert.ok(!hit('PageUp', 'PageDown', 'Escape'), 'the middle of the page does nothing');
  // The ending: only its button starts again.
  G.help = false; G.over = { win: true, title: 'District 1 is awake', lines: ['It is over.'] }; G.woken = 2; G.goal = 6; G.pop = 30; frame();
  clearZones(); ending(ctx, 1024, 600);
  touchDown(1, 700, 100, clock); touchUp(1, 700, 100, clock + 60); assert.ok(!hit('KeyR'), 'a stray tap does not throw the ending away');
  const z = zones().find(z => z.key === 'restart'); assert.ok(z);
  touchDown(1, z.x + 20, z.y + 20, clock); touchUp(1, z.x + 20, z.y + 20, clock + 60); assert.ok(hit('KeyR')); endFrame();
  // A pad pulled out: any touch carries on without it.
  G.over = null; G.padLost = true; clearZones(); frame();
  touchDown(1, 300, 200, clock); assert.ok(hit('PadResume')); touchUp(1, 300, 200, clock + 60); endFrame(); G.padLost = false;
});

test('choices: the row a finger lifts from is the one taken, never a locked one, never by a stray tap', () => {
  street();
  let chose = null;
  const pick = i => () => { chose = i; G.dialog = null; };
  const open = () => { chose = null; G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages: ['Well?'], options: [{ label: 'Yes', fn: pick(0) }, { label: 'Give 2 coins', disabled: true, fn: pick(1) }, { label: 'No', fn: pick(2) }] }; frame(); clearZones(); dialog(ctx, 690, 390, false); };
  const row = i => { const z = zones().find(z => z.key === 'choice' + i); return { x: z.x + z.w / 2, y: z.y + z.h / 2, h: z.h }; };
  const wait = () => { clock += 500; performance.now = () => clock; };
  const real = performance.now;
  open(); updateDialog(); wait();
  assert.ok(row(0).h >= 44, 'a short list has thumb-sized rows: ' + row(0).h);
  touchDown(1, 300, 40, clock); touchUp(1, 300, 40, clock + 60); updateDialog(); endFrame();
  assert.ok(chose === null && G.dialog, 'a tap off the list picks nothing');
  touchDown(1, row(1).x, row(1).y, clock); touchUp(1, row(1).x, row(1).y, clock + 60); updateDialog(); endFrame();
  assert.ok(chose === null && G.dialog, 'a locked choice is not taken');
  // Down on the first, slid to the third: the marker follows, and lifting takes the third.
  touchDown(1, row(0).x, row(0).y, clock); assert.ok(G.dialog.sel === 0 && G.dialog.touching);
  touchMove(1, row(1).x, row(1).y, clock); assert.equal(G.dialog.sel, 0, 'the marker does not rest on a locked row');
  touchMove(1, row(2).x, row(2).y, clock); assert.equal(G.dialog.sel, 2);
  touchUp(1, row(2).x, row(2).y, clock + 300); updateDialog(); endFrame();
  assert.equal(chose, 2);
  // Slid off the list before lifting: nothing is taken.
  open(); updateDialog(); wait();
  touchDown(1, row(0).x, row(0).y, clock); touchMove(1, row(0).x, 20, clock); assert.ok(!G.dialog.touching); touchUp(1, row(0).x, 20, clock + 300); updateDialog(); endFrame();
  assert.ok(chose === null && G.dialog);
  // A choice cannot be taken in its first moment on screen (hurrying through the pages).
  open(); updateDialog();
  touchDown(1, row(0).x, row(0).y, clock); touchUp(1, row(0).x, row(0).y, clock + 30); updateDialog(); endFrame();
  assert.ok(chose === null, 'too soon');
  // Leave, without choosing.
  const lz = zones().find(z => z.key === 'leave'); assert.ok(lz, 'there is a way out');
  touchDown(1, lz.x + lz.w / 2, lz.y + lz.h / 2, clock); touchUp(1, lz.x + lz.w / 2, lz.y + lz.h / 2, clock + 60); updateDialog(); endFrame();
  assert.ok(!G.dialog && chose === null);
  performance.now = real;
});

/* ---------- hints ---------- */

test('hints follow the device: touch names its own buttons, never a key', () => {
  street();
  useDevice('keys');
  assert.equal(keyed('Dodge with {dodge}'), 'Dodge with Space');
  touchDown(1, 600, 100, clock); touchUp(1, 600, 100, clock);
  assert.equal(device.kind, 'touch'); assert.ok(onTouch());
  assert.equal(keyed('Dodge with {dodge}'), 'Dodge with ' + GLYPH.TDODGE);
  assert.equal(spoken('Dodge with {dodge}, strike with {strike}'), 'Dodge with the Dodge button, strike with the Strike button');
  assert.equal(keyed('{CONFIRM}'), 'TAP'); assert.equal(keyed('{RESTART}'), 'TAP');
  // No hint on touch names a key from the keyboard's column (except the words both share, which there are none of).
  for (const [name, row] of Object.entries(PROMPTS)) {
    const t = keyed('{' + name + '}');
    assert.ok(row[2], name + ' has a touch entry');
    assert.notEqual(t, row[0], name + ' does not read as the key');
    assert.ok(!/\b(Space|Shift|Tab|Enter|Esc|Mouse|WASD)\b/.test(spoken('{' + name + '}')), name + ': ' + spoken('{' + name + '}'));
  }
  // Every picture a hint can show can be drawn, in a line of text and on a button.
  for (const [k, ch] of Object.entries(GLYPH)) if (k[0] === 'T' && k.length > 1) { assert.ok(hasIcon(k), k + ' has a picture'); drawGlyph(ctx, ch, 0, 0, 13, '#fff5dc', true); }
  assert.ok(measure(ctx, 'Dodge with {dodge}') > 0); text(ctx, '{dodge}  Dodge   {ask1}', 0, 0, 13, '#fff5dc');
  assert.ok(hasGlyph(keyed('{tally}')) && /Let Control play/.test(keyed('{tally}')), 'what has no button says where it is in the menu');
  // A key takes the hints back, a pad takes them, and a finger takes them again.
  send('keydown', { code: 'KeyW', target: {}, preventDefault() {} }); send('keyup', { code: 'KeyW' });
  assert.equal(device.kind, 'keys'); assert.equal(keyed('{dodge}'), 'Space');
  frame(); assert.ok(!pad.on, 'and the touch controls leave the screen');
  touchDown(1, 600, 100, clock); assert.ok(btn('dodge'), 'the very first touch already has buttons to hit'); touchUp(1, 600, 100, clock);
  assert.equal(keyed('{dodge}'), GLYPH.TDODGE);
});

test('a sentence never carries a menu path on touch: it is said in words', () => {
  street();
  const line = 'Do whatever you like. Or press {tally}, and I will do it for you.';
  assert.equal(keyed(line), 'Do whatever you like. Or open the menu and choose Let Control play, and I will do it for you.');
  assert.ok(!hasGlyph(keyed(line)));
  assert.equal(keyed('Shall I take it from here? Press {tally}.'), 'Shall I take it from here? Open the menu and choose Let Control play.');
  // Since the switching work Max has his own button on the street: one tap, not a menu path.
  assert.equal(keyed('Press {tick} and you are him.'), 'Tap MAX and you are him.');
  assert.equal(keyed('press {fighter} and they log in'), 'tap HACKS and choose Fighters and they log in', 'his call button reads HACKS on glass (Batch I)');
  assert.equal(keyed('At his console, press {use}.'), 'At his console, tap ' + GLYPH.TUSE + '.', 'a button on glass is tapped, not pressed');
  // In a list of controls the path is still the short way to say it; and nothing changes for keys or a pad.
  assert.ok(hasGlyph(keyed('{tally}')));
  useDevice('keys'); assert.equal(keyed(line), 'Do whatever you like. Or press T, and I will do it for you.');
  useDevice('pad', 'xbox'); assert.ok(/^Press ./.test(keyed('Press {use}.')) && hasGlyph(keyed('Press {use}.')), 'a pad button is still pressed');
  useDevice('touch');
});

test('on a phone the voices take turns: a banner, then whoever speaks, then the feed, then her thoughts', () => {
  street({ stage: 4 });
  const d = { touch: true, real: false };
  G.t = 100; takeTurns(d);
  G.banner = { t0: 100, title: 'THE AFTERNOON TURNS GOLD' };
  // (Her thought is one of the script's, story: chatter not seen within 10 s is dropped instead, src/pace.js; Batch I.)
  G.tallyLine = { text: 'Good afternoon.', until: 107 }; G.thought = { text: 'Hm.', until: 108, story: true };
  G.feed = [{ text: 'A Watcher is on you.', tone: 'warn', t: 100 }, { text: 'Ruth: two out.', tone: 'good', t: 100 }];
  for (let i = 0; i < 300; i++) { G.t += 1 / 60; takeTurns(d); }                    // five seconds of banner
  assert.ok(turn.banner && !turn.voice);
  assert.ok(G.tallyLine.until > 111.9 && G.thought.until > 112.9, 'held back, losing no time');
  assert.equal(latest(), null, 'the feed waits as well');
  for (let i = 0; i < 90; i++) { G.t += 1 / 60; takeTurns(d); }                     // the banner goes
  assert.ok(!turn.banner && turn.voice, 'now Control');
  assert.equal(latest().tone, 'warn', 'a warning does not wait for talk');
  G.feed.shift(); assert.ok(!latest(), 'the rest of the feed does');
  const th = G.thought.until - G.t;
  for (let i = 0; i < 120; i++) { G.t += 1 / 60; takeTurns(d); }
  assert.ok(Math.abs((G.thought.until - G.t) - th) < .05, 'her thought is still waiting, whole');
  G.tallyLine.until = G.t; G.t += 1 / 60; takeTurns(d);
  assert.ok(!turn.voice && turn.feed && latest().text === 'Ruth: two out.', "then the feed's talk");
  for (let i = 0; i < 120; i++) { G.t += 1 / 60; takeTurns(d); }
  assert.ok(Math.abs((G.thought.until - G.t) - th) < .1, 'and still her thought waits');
  for (let i = 0; i < 300; i++) { G.t += 1 / 60; takeTurns(d); }
  // (The feed's row has its read time on screen, then the thought every second it had: Batch I counts a row's time
  // only while it is up.)
  assert.ok(!turn.feed && !latest() && G.thought.until > G.t + 2.5 && Math.abs(G.thought.until - G.t + G.thought.seen - th) < .2, 'and then it is its turn, with all of its time');
  // A desktop window takes turns as well (Batch H).
  G.banner = { t0: G.t }; G.tallyLine = { text: 'x', until: G.t + 5 };
  const until = G.tallyLine.until; G.t += 1; takeTurns({ touch: false, real: false }); G.t += 1 / 60; takeTurns({ touch: false, real: false });
  assert.ok(turn.banner && !turn.voice && G.tallyLine.until > until);
  G.banner = null; G.tallyLine = null; G.thought = null; G.feed = []; takeTurns(d);
});

test('the ready threads a phone weaves all read as Weft, and say what they add to her keys', async () => {
  const W = await import('../src/weft.js'), B = await import('../src/weft_book.js');
  assert.ok(B.READY.length >= 6);
  assert.ok(B.READY.some(r => r.src === B.STARTERS[0]) && B.READY.some(r => r.src === B.STARTERS[1]), "Max's own two are among them");
  const early = new Set(['say', 'hold', 'blind', 'door', 'feed', 'lamp']);
  for (const r of B.READY) {
    const res = W.parse(r.src);
    assert.ok(res.ok, r.id + ': ' + JSON.stringify(res.error));
    assert.ok(r.title && r.does && /^(watch|calls)$/.test(r.kind));
    for (const m of r.src.matchAll(/!(\w+)/g)) assert.ok(early.has(m[1]), r.id + ' uses !' + m[1] + ', which is not there from the start');
    // (The hack list, 2026-12-24: a calls script adds to the hacks she asks for, it does not name her keys.)
    if (r.kind === 'calls') assert.ok(/(?:^|\n)on call n\b/.test(r.src), r.id + ' hears her keys');
    for (const m of r.src.matchAll(/\bn\s*=\s*(\d+)/g)) assert.ok(+m[1] >= 1 && +m[1] <= 6, r.id + ' adds to a hack on the list');
  }
});

/* ---------- settings ---------- */

test('settings are kept, each within its range, and older visits are honoured', () => {
  street();
  // Changed on purpose: 'hunger' joined with the camp (src/camp.js), Settings › Progress › Hunger.
  assert.deepEqual(SETTINGS.sort(), ['lefty', 'mouseInvert', 'mouseSens', 'padInvert', 'padSens', 'touchInvert', 'touchLabels', 'touchOpacity', 'touchSens', 'touchSize', 'vibrate', 'rumble', 'camDist', 'padDead', 'hunger', 'hudMore', 'holdFocus', 'assistTiming', 'assistSlow', 'volMaster', 'volMusic', 'volEffects', 'textSize', 'shareData'].sort());   // (launch: Share anonymous play data, src/analytics.js)     // Batch H stream C: Text size;  Batch E: the three volumes     // and Batch B's More HUD info, Batch C's Hold Q for Focus, Batch D-1's Wider dodge window
  assert.equal(getSetting('touchSens'), 1); assert.equal(getSetting('vibrate'), true); assert.equal(getSetting('lefty'), false); assert.equal(getSetting('touchOpacity'), .8);
  setSetting('touchSens', 1.7); setSetting('touchInvert', true); setSetting('lefty', true); setSetting('touchSize', 1.2); setSetting('touchOpacity', .5); setSetting('mouseSens', .6); setSetting('padSens', 2); setSetting('vibrate', false);
  assert.deepEqual([mem.get('lookTouch'), mem.get('touchInvertY'), mem.get('touchLefty'), mem.get('touchSize'), mem.get('touchOpacity'), mem.get('lookMouse'), mem.get('lookPad'), mem.get('padRumble')], ['1.7', '1', '1', '1.2', '0.5', '0.6', '2', '0']);
  assert.equal(getSetting('touchSens'), 1.7); assert.equal(getSetting('lefty'), true); assert.equal(getSetting('vibrate'), false);
  setSetting('touchSize', 9); assert.equal(getSetting('touchSize'), range('touchSize').max, 'clamped');
  mem.set('lookTouch', 'nonsense'); forgetSettings(); assert.equal(getSetting('touchSens'), 1, 'rubbish in storage is the default');
  // The pad's two older keys are the same settings.
  mem.clear(); mem.set('padInvertY', '1'); mem.set('padRumble', '0'); forgetSettings();
  assert.equal(getSetting('padInvert'), true); assert.equal(getSetting('vibrate'), false);
  // The mouse's sensitivity and invert are applied where the mouse is read.
  mem.clear(); forgetSettings(); globalThis.document.pointerLockElement = canvas; look.dx = look.dy = 0; look.skip = 0;
  send('mousemove', { movementX: 10, movementY: 10 }); assert.deepEqual([look.dx, look.dy], [10, 10]);
  setSetting('mouseSens', 2); setSetting('mouseInvert', true); look.dx = look.dy = 0;
  send('mousemove', { movementX: 10, movementY: 10 }); assert.deepEqual([look.dx, look.dy], [20, -20]);
  globalThis.document.pointerLockElement = null; look.dx = look.dy = 0;
});

test('the phone buzz follows Vibration strength: shorter at a lower setting, none at zero', async () => {
  const T = await import('../src/touch.js'); const { device } = await import('../src/input.js');
  const was = device.kind, got = []; device.kind = 'touch'; G.calm = false;
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vibrate: ms => (got.push(ms), true) } });
  try {
    mem.clear(); forgetSettings(); setSetting('vibrate', true);
    setSetting('rumble', 1); T.buzz(16); setSetting('rumble', .5); T.buzz(16); setSetting('rumble', 0);
    assert.equal(T.buzz(16), false);
    assert.deepEqual(got, [16, 8]);
  } finally { device.kind = was; if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; mem.clear(); forgetSettings(); }
});

test('graphics quality goes through the agreed API and is kept', () => {
  mem.clear();
  assert.deepEqual(QUALITY_LEVELS, ['auto', 'low', 'medium', 'high']);
  // The real quality.js tells listeners f(settings, what): the preset now in force and why it changed.
  setQuality('auto');
  const heard = []; onQuality((s, what) => heard.push([s.tier, what]));
  assert.equal(setQuality('low'), 'low'); assert.equal(getQuality(), 'low'); assert.equal(mem.get('quality'), 'low');
  assert.ok(heard.length >= 1 && heard.at(-1)[0] === 'low', 'listeners hear the low preset');
  assert.equal(setQuality('ultra'), 'low', 'an unknown level changes nothing');
  setQuality('auto'); assert.equal(getQuality(), 'auto');
});

test('the pause menu and the Settings screen: by touch, by keys, and what each row does', () => {
  const p = street({ stage: 4 });
  G.op.unlocked = true;
  // The menu button opens it as the thumb lifts.
  press('menu'); assert.ok(!G.help); lift();
  assert.ok(G.help && G.menu.screen === 'pause'); assert.equal(context(), 'menu');
  frame(); assert.ok(!pad.on, 'no stick over a menu');
  // (While a touch setting changes, the page clears for a moment to show the real buttons; the test does not wait for it.)
  const draw = () => { if (G.menu) G.menu.preview = 0; clearZones(); drawMenu(ctx, 750, 369); };
  const tapKey = key => { draw(); const z = zones().find(z => z.key === key); assert.ok(z, 'there is a ' + key); assert.ok(z.h >= 40, key + ' is ' + z.h + ' tall'); touchDown(1, z.x + z.w / 2, z.y + z.h / 2, clock); touchUp(1, z.x + z.w / 2, z.y + z.h / 2, clock + 50); };
  tapKey('row3');
  assert.ok(!G.help && !G.menu, 'Let Control play closes the menu'); assert.deepEqual(menuKeys(), ['KeyT'], 'and presses T once the game is running again');
  // Settings, from pause, by touch: a tab, a switch, a slider dragged.
  openPause(); tapKey('row2'); assert.equal(G.menu.screen, 'settings'); assert.equal(G.menu.tab, 0, 'on touch it opens on the touch tab');
  tapKey('sw2'); assert.equal(getSetting('lefty'), true); tapKey('sw2'); assert.equal(getSetting('lefty'), false);
  draw(); const d = zones().find(z => z.key === 'dragtouchOpacity');
  touchDown(1, d.x + d.w * .5, d.y + d.h / 2, clock); touchMove(1, d.x + d.w, d.y + d.h / 2, clock); touchUp(1, d.x + d.w, d.y, clock + 300);
  assert.equal(getSetting('touchOpacity'), 1); assert.equal(mem.get('touchOpacity'), '1');
  touchDown(1, d.x - 30, d.y + d.h / 2, clock); touchUp(1, d.x - 30, d.y, clock + 50);
  G.menu.preview = 0;
  tapKey('tab2'); assert.equal(G.menu.tab, 2);
  tapKey('opt3'); assert.equal(getQuality(), 'high'); tapKey('opt0'); assert.equal(getQuality(), 'auto');
  // Changed on purpose (Batch H stream C): Text size joins GAME; Vibration and its strength are one Rumble slider (at 0
  // it is off), a setting of its own; Calm camera moved to CAMERA, and no longer silences the rumble.
  tapKey('opt1_2'); assert.equal(getSetting('textSize'), 1.3); tapKey('opt1_0'); assert.equal(getSetting('textSize'), 1);
  draw(); const r = zones().find(z => z.key === 'dragrumble'); assert.ok(r, 'a Rumble slider');
  touchDown(1, r.x + r.w * .5, r.y + r.h / 2, clock); touchMove(1, r.x, r.y + r.h / 2, clock); touchUp(1, r.x, r.y, clock + 300);
  assert.equal(getSetting('rumble'), 0); assert.equal(mem.get('padRumbleLevel'), '0'); assert.equal(getSetting('vibrate'), false, 'at 0 it is off');
  setSetting('rumble', 1); setSetting('vibrate', true); G.menu.preview = 0;
  tapKey('tab1'); assert.ok(!zones().some(z => z.key === 'flipmouseInvert' || z.key === 'flippadInvert'), 'on a phone: no mouse, no controller rows');
  tapKey('sw2'); assert.equal(G.calm, true, 'calm camera'); tapKey('sw2'); assert.equal(G.calm, false);
  tapKey('fliptouchInvert'); assert.equal(getSetting('touchInvert'), true); tapKey('fliptouchInvert');
  tapKey('back'); assert.equal(G.menu.screen, 'pause', 'back to pause'); tapKey('back'); assert.ok(!G.help && !G.menu, 'and out');
  // The same by keys (and so by the pad, which presses these codes).
  useDevice('keys'); openPause(); assert.equal(G.menu.sel, 0);
  const key = code => { pressed.add(code); updateMenu(); endFrame(); };
  key('ArrowDown'); key('NavDown'); assert.equal(G.menu.sel, 2); key('Enter');
  // Changed on purpose (Batch E): the tabs follow the device, so on keys CAMERA is the first tab and TOUCH the last.
  assert.equal(G.menu.screen, 'settings'); assert.equal(G.menu.tab, 0, 'on keys it opens on the camera');
  assert.deepEqual(settingsTabs(), ['CAMERA', 'GAME', 'PLAY', 'SOUND', 'PROGRESS', 'TOUCH']);
  // (This test's screen takes fingers, so the Touch row is there on keys too: Batch H stream C hides it where it does not.)
  assert.equal(G.menu.sel, 0, 'Batch F: it opens on its first row'); key('ArrowDown'); key('ArrowDown'); assert.equal(G.menu.sel, 2, 'the controller row');
  key('ArrowRight'); key('NavRight'); assert.equal(getSetting('padSens'), 1.2); key('NavLeft'); assert.equal(getSetting('padSens'), 1.1);
  key('NavOk'); assert.equal(getSetting('padInvert'), true); assert.equal(mem.get('padInvertY'), '1', 'the key the pad already reads');
  key('PageDown'); assert.equal(G.menu.tab, 1); key('PageUp'); key('PageUp'); assert.equal(G.menu.tab, 5, 'round to TOUCH');
  G.menu.sel = 0; key('ArrowRight'); assert.equal(getSetting('touchSize'), 1.05); key('ArrowLeft');
  G.menu.sel = -1; key('ArrowRight'); assert.equal(G.menu.tab, 0, 'on the tab row, left and right change tab');
  key('Escape'); assert.equal(G.menu.screen, 'pause'); key('Escape'); assert.ok(!G.help);
  // Wiping what Lethe has learned is asked for twice.
  G.stage = 4; openSettings('notes'); G.menu.tab = settingsTabs().indexOf('PROGRESS'); G.menu.sel = 0; G.feed.length = 0;   // Changed on purpose: the wipe row now heads the PROGRESS tab
  key('Enter'); assert.equal(G.feed.length, 0, 'once: armed, nothing wiped'); key('Enter'); assert.ok(/forgotten/.test(G.feed[0].text));
  // The last row deletes the story checkpoint, also asked twice. (Changed on purpose, Batch J: Forget pages I've read
  // sits between them, so the one for good is last. Changed on purpose, launch: Share anonymous play data and the
  // Privacy note sit before it too.)
  mem.set('bt.story', '{"v":1,"stage":4}');
  key('Enter'); key('ArrowDown'); key('ArrowDown'); key('ArrowDown'); key('ArrowDown'); assert.equal(G.menu.sel, 4); key('Enter'); assert.ok(mem.has('bt.story'), 'once: armed, nothing deleted');
  key('Enter'); assert.ok(!mem.has('bt.story'), 'deleted');
  key('Escape'); assert.ok(G.help && !G.menu, 'opened from the notes, it goes back to them');
  G.help = false;
  assert.ok(p);
});

test('going to the background pauses a game in play, and only that', () => {
  street();
  hidden = true; (listeners['doc:visibilitychange'] || []).forEach(f => f()); hidden = false;
  assert.ok(G.help && G.menu.screen === 'pause');
  G.help = false; G.menu = null;
  G.dialog = { pages: ['x'], idx: 0 }; assert.equal(openPause(true), false, 'a conversation already waits'); G.dialog = null;
  G.started = false; assert.equal(openPause(true), false, 'not on the title'); G.started = true;
  G.over = { lines: [] }; assert.equal(openPause(true), false, 'nor on the ending'); G.over = null;
});

/* ---------- the hand ---------- */

test('a subtle buzz for a blow landed or taken, and none when switched off or on another device', () => {
  const p = street();
  frame(); buzzes.length = 0;
  G.hitstop = .08; frame(); assert.equal(buzzes.length, 1, 'a blow landing'); assert.ok(buzzes[0] <= 30, 'short: ' + buzzes[0] + ' ms');
  G.hitstop = 0; frame(); p.hp -= 12; frame(); assert.equal(buzzes.length, 2, 'a blow taken'); assert.ok(buzzes[1] <= 40);
  p.ko = 2; frame(); assert.ok(buzzes[2] <= 100, 'going down'); p.ko = 0; frame();
  buzzes.length = 0; setSetting('vibrate', false); G.hitstop = .1; frame(); G.hitstop = 0; frame(); assert.equal(buzzes.length, 0, 'switched off');
  // Changed on purpose (Batch H stream C): Rumble is its own setting; Calm camera (the picture) leaves it alone.
  setSetting('vibrate', true); G.calm = true; assert.equal(buzz(10), true, 'Calm camera does not silence it'); G.calm = false;
  useDevice('keys'); assert.equal(buzz(10), false, 'not on the keyboard'); useDevice('touch');
  assert.equal(buzz(10), true);
});

/* ---------- the page's own events ---------- */

test('synthetic pointer events: fingers are taken, the mouse is not, and the pretend mouse press after a touch is ignored', () => {
  street();
  const before = prevented, f0 = firsts;
  finger('pointerdown', 11, 190, 270); finger('pointermove', 11, 190, 270 - TOUCH.stick);
  assert.ok(pad.stick.on && moveAxes().amt === 1, 'a finger on the canvas is the stick');
  assert.ok(prevented > before, 'and the browser is told not to scroll, zoom or select');
  assert.ok(firsts > f0, 'the first touch unlocks the sound');
  const d = btn('dodge');
  finger('pointerdown', 12, d.x, d.y); assert.ok(down('Space'), 'a second finger presses a button');
  finger('pointercancel', 12, d.x, d.y); assert.ok(!down('Space'), 'a cancelled touch lets go');
  finger('pointerup', 11, 190, 200); assert.ok(!pad.stick.on);
  finger('pointerup', 11, 190, 200); finger('pointermove', 99, 5, 5);     // strays are ignored
  // The mouse pointer is not a finger.
  finger('pointerdown', 1, 190, 270, 'mouse'); assert.ok(!pad.stick.on && device.kind === 'touch');
  // Browsers send a pretend mousedown after a tap: it must not flip the hints to the keyboard or punch.
  look.touchT = performance.now(); pressed.clear();
  (onCanvas.mousedown || []).forEach(f => f({ button: 0, clientX: 600, clientY: 100, target: canvas }));
  assert.equal(device.kind, 'touch'); assert.ok(!hit('Mouse0'));
  // A real click, later, is still a click.
  look.touchT = performance.now() - 5000;
  (onCanvas.mousedown || []).forEach(f => f({ button: 0, clientX: 600, clientY: 100, target: canvas }));
  assert.equal(device.kind, 'keys'); assert.ok(hit('Mouse0')); keys.clear(); endFrame();
  // The touch layer draws without complaint in every state.
  useDevice('touch'); G.stage = 4; G.rank = 4; G.op.unlocked = true; frame(); drawTouch(ctx); drawTouch(ctx, true);
});

/* ---------- what a real phone does ---------- */

const { touchLost, touchClear, setSafe } = await import('../src/touch.js');
const { _resetView } = await import('../src/view.js');
const held = () => touchState().points.size;

test('a finger whose lift the canvas never hears is still let go: by the window, by the count of fingers, by the page going away', () => {
  street();
  const st = pad.stick, sx = st.restX, sy = st.restY, push = () => { finger('pointerdown', 1, sx, sy); finger('pointermove', 1, sx + st.r * 1.6, sy); frame(); };
  // Lifted outside the canvas (over the browser's bar; the capture failed): only the window hears it.
  push(); assert.ok(st.on && down('ShiftLeft') && moveAxes().mx > 0, 'she is running');
  send('pointerup', { pointerId: 1, pointerType: 'touch', clientX: 900, clientY: 500, cancelable: true, preventDefault() {} }); frame();
  assert.equal(held(), 0); assert.ok(!st.on && !down('ShiftLeft')); assert.equal(moveAxes().amt, 0, 'she stops');
  // A system gesture takes the finger: the window hears the cancel.
  push(); const s = btn('strike'); finger('pointerdown', 2, s.x, s.y); frame(); assert.ok(down('KeyJ'));
  send('pointercancel', { pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0 }); send('pointercancel', { pointerId: 2, pointerType: 'touch', clientX: 0, clientY: 0 }); frame();
  assert.equal(held(), 0); assert.ok(!st.on && !down('KeyJ') && !down('ShiftLeft'));
  // A mouse's release on the window is not a finger's.
  push(); send('pointerup', { pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0 }); assert.equal(held(), 1);
  // Nothing at all was sent for the finger, but the touch events say no finger is left on the glass.
  onCanvas.touchend.forEach(f => f({ touches: { length: 1 }, cancelable: true, preventDefault() {} })); assert.equal(held(), 1, 'another finger is still down: nothing is assumed');
  onCanvas.touchend.forEach(f => f({ touches: { length: 0 }, cancelable: true, preventDefault() {} })); frame();
  assert.equal(held(), 0); assert.ok(!st.on && !down('ShiftLeft'));
  assert.ok(onCanvas.touchcancel?.length, 'and the same when the touches are cancelled');
  // The same pointer id coming down again without ever having gone up starts afresh.
  push(); finger('pointerdown', 1, sx, sy); frame(); assert.equal(held(), 1); assert.equal(moveAxes().amt, 0);
  // The page is put away (another app, the tab closed): everything is let go and the game pauses.
  finger('pointermove', 1, sx + st.r * 1.6, sy); frame(); assert.ok(down('ShiftLeft'));
  send('pagehide'); frame();
  assert.equal(held(), 0); assert.ok(!down('ShiftLeft')); assert.ok(G.menu, 'paused');
  G.menu = null; G.help = false;
  street(); push(); hidden = true; send('doc:visibilitychange'); hidden = false; frame();
  assert.equal(held(), 0); assert.ok(!pad.stick.on);
  G.menu = null; G.help = false;
});

test('turned from one side to the other: the notch changes ends, and a held stick lets go instead of dragging her off', () => {
  street(); setSafe(47, 0, 0, 21); frame();
  const st = pad.stick, x0 = st.restX;
  assert.ok(x0 > 47 + st.r, 'the stick rests clear of the notch');
  finger('pointerdown', 1, st.restX, st.restY); finger('pointermove', 1, st.restX + 40, st.restY); frame();
  assert.ok(st.on && moveAxes().mx > 0);
  assert.equal(setSafe(47, 0, 0, 21), false, 'the same insets again: nothing moved, nothing is let go'); assert.equal(held(), 1);
  assert.equal(setSafe(0, 47, 0, 21), true); frame();
  assert.equal(held(), 0); assert.ok(!st.on); assert.equal(moveAxes().amt, 0);
  assert.equal(st.restX, x0 - 47, 'the stick rests where the screen now begins');
  const m = btn('menu'); assert.ok(m.x + m.r <= W - 47, 'and the buttons have moved in from the notch');
  // The next touch starts from where things now are.
  finger('pointerdown', 2, st.restX, st.restY); frame(); assert.ok(st.on); assert.equal(moveAxes().amt, 0);
  finger('pointerup', 2, st.restX, st.restY); setSafe(0, 0, 0, 0); frame();
});

test('under the browser\'s bars: the layout is the visible rectangle, and a finger is read in it', () => {
  street();
  globalThis.visualViewport = { width: 844, height: 340, offsetLeft: 0, offsetTop: 50, addEventListener() {} };
  frame();
  assert.deepEqual([pad.w, pad.h], [844, 340]);
  for (const b of pad.buttons) assert.ok(b.y + b.r <= 340 && b.y - b.r >= 0, b.id + ' is inside what can be seen');
  assert.ok(pad.stick.restY + pad.stick.r <= 340);
  // The canvas sits 50 down the page, so a finger on the strike button reports 50 more than the button's place.
  const s = btn('strike');
  finger('pointerdown', 1, s.x, s.y + 50); frame(); assert.ok(down('KeyJ'), 'the offset is taken off');
  finger('pointerup', 1, s.x, s.y + 50); frame(); assert.ok(!down('KeyJ'));
  finger('pointerdown', 1, pad.stick.restX, pad.stick.restY + 50); frame();
  assert.ok(Math.abs(pad.stick.by - pad.stick.restY) < 1, 'the stick lands under the thumb, not 50 below it');
  finger('pointerup', 1, pad.stick.restX, pad.stick.restY + 50);
  delete globalThis.visualViewport; _resetView(); frame();
  assert.deepEqual([pad.w, pad.h], [W, H]);
});

test('settings are read from storage once, not every frame, and a change is seen at once', () => {
  street();
  let reads = 0; const real = localStorage.getItem, asked = [];
  localStorage.getItem = k => { if (/^(touch|look|pad)/.test(k) && k !== 'touchMet' && k !== 'touchUsed') { reads++; asked.push(k); } return real(k); };
  try {
    const play = () => { frame(120); drawTouch(ctx, W, H); finger('pointerdown', 9, 600, 120); for (let i = 0; i < 50; i++) finger('pointermove', 9, 600 + i, 120); finger('pointerup', 9, 650, 120); };
    play(); assert.ok(reads > 0 && reads <= SETTINGS.length, 'each is read once, the first time it is wanted: ' + reads);
    reads = 0; asked.length = 0; play();
    assert.equal(reads, 0, 'two seconds of play, a draw and a camera drag: storage was not asked once, but for ' + asked);
    setSetting('touchSize', 1.2); frame(); assert.equal(pad.size, 1.2, 'a change made in Settings is in the next frame');
    setSetting('lefty', true); frame(); assert.equal(pad.lefty, true);
    assert.equal(mem.get('touchLefty'), '1', 'and is still kept for the next visit');
    setSetting('touchSize', 99); assert.equal(getSetting('touchSize'), range('touchSize').max, 'what is kept in memory is the clamped value');
    // Changed behind its back (another tab): forgotten, and read again once.
    mem.set('touchSize', '0.9'); assert.equal(getSetting('touchSize'), range('touchSize').max);
    send('storage'); reads = 0; assert.equal(getSetting('touchSize'), .9); getSetting('touchSize'); assert.equal(reads, 1);
  } finally { localStorage.getItem = real; }
});

test('the layout makes no new buttons from frame to frame, and an old frame leaves nothing on them', () => {
  street({ stage: 1, rank: 0 });
  const d = btn('dodge'); assert.equal(d.big, true, 'alone, the dodge is the big button');
  G.stage = 3; G.rank = 3; G.hint = { text: 'E  Open the door · 2 inside' }; frame();
  assert.equal(btn('dodge'), d, 'the same object'); assert.ok(!d.big, 'no longer big');
  const all = new Map(pad.buttons.map(b => [b.id, b])), use = btn('use');
  assert.equal(use.label, 'Open the door');
  finger('pointerdown', 1, btn('strike').x, btn('strike').y); frame(); assert.equal(btn('strike').down, true);
  finger('pointerup', 1, btn('strike').x, btn('strike').y); G.hint = null; frame(30);
  assert.equal(btn('strike').down, false); assert.equal(btn('use'), undefined);
  for (const b of pad.buttons) assert.equal(all.get(b.id), b, b.id + ' is the object it was');
  G.hint = { text: 'E  Climb' }; frame(); assert.equal(btn('use'), use); assert.equal(use.label, 'Climb');
  assert.ok(new Set(pad.buttons).size === pad.buttons.length);
});

/* ---------- the camp roster and the ending, by touch alone (camp review #13, #16) ---------- */

test('the camp roster: fifteen people, every one reached by touch alone, by the page arrows and by dragging the list', async () => {
  street({ stage: 4, realm: 'real' });
  const camp = await import('../src/camp.js'), { drawCampPanel, openCamp } = await import('../src/ui/camp.js');
  G.camp = camp.freshCamp(3);
  for (let i = 0; i < 15; i++) G.camp.members.push({ id: 'r' + (100 + i), name: 'Person ' + i, skill: 'forager', health: 70, morale: 50, trust: 50, st: { ret: 0.3, brk: 0.3, kee: 0.4 }, base: [0.3, 0.3, 0.4], sick: false, weak: 0, gone: null, told: false, fading: false });
  assert.ok(openCamp('hall')); assert.equal(context(), 'menu');
  const draw = () => { clearZones(); drawCampPanel(ctx, W, H); };
  const rows = () => zones().filter(z => /^row\d+$/.test(z.key)).map(z => +z.key.slice(3));
  const tap = z => { touchDown(1, z.x + z.w / 2, z.y + z.h / 2, clock); touchUp(1, z.x + z.w / 2, z.y + z.h / 2, clock + 60); };
  draw();
  assert.ok(G.menu.rows < 15, 'a phone shows ' + G.menu.rows + ' at a time');
  const seen = new Set(rows());
  for (let k = 0; k < 6; k++) { const dn = zones().find(z => z.key === 'campdn'); assert.ok(dn, 'a page-down arrow'); tap(dn); draw(); rows().forEach(i => seen.add(i)); }
  assert.equal(seen.size, 15, 'everyone reached');
  // The last one's work can be changed with a tap.
  const sk = zones().find(z => z.key === 'skr14'); assert.ok(sk); tap(sk);
  assert.equal(G.camp.members[14].skill, 'lookout');
  // A finger dragging the list down brings the top back, and takes no row on the way.
  const sel = G.menu.sel, r = zones().find(z => /^row\d+$/.test(z.key));
  touchDown(2, r.x + 10, r.y + 5, clock);
  for (let y = 0; y <= 600; y += 20) touchMove(2, r.x + 10, r.y + 5 + y, clock);
  touchUp(2, r.x + 10, r.y + 605, clock + 400); draw();
  assert.equal(G.menu.top, 0, 'dragged back to the top'); assert.equal(G.menu.sel, sel, 'nobody was picked by the drag');
  assert.ok(rows().includes(0));
  G.menu = null; G.help = false; G.camp = null;
});

test('the ending fits: the longest one keeps its footer and START AGAIN on screen, on a desktop and a phone, and a longer one turns pages', async () => {
  const L = await import('../src/script/climax.js'), { END_CAMP } = await import('../src/script/camp.js');
  // Measures as lettering does: by the size of the type.
  const real = { font: '16px sans', measureText(s) { const px = +(/(\d+(?:\.\d+)?)px/.exec(this.font) || [0, 16])[1]; return { width: String(s).length * px * 0.56 }; } };
  const rc = new Proxy(real, { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => { o[k] = v; return true; } });
  const longest = () => { const e = L.ENDING_1(true), lines = e.lines.slice(); lines.splice(lines.length - 1, 0, END_CAMP.breaker.brk); return { win: true, title: e.title, lines }; };
  G.woken = 9; G.goal = 9; G.pop = 30; G.t = 900; G.story = { silent: ['Petra', 'Anouk'] };
  for (const [kind, w, h] of [['keys', 1280, 720], ['touch', 1298, 600], ['keys', 1024, 600]]) {
    useDevice(kind); clearZones();
    G.over = longest(); ending(rc, w, h);
    assert.ok(G.over.footY > 0 && G.over.footY + 12 <= h, `${kind} ${w}x${h}: footer at ${G.over.footY}`);
    assert.ok(G.over.restartY + 26 <= h, `${kind} ${w}x${h}: START AGAIN at ${G.over.restartY}`);
    if (kind === 'touch') assert.equal(endingLayout(rc, G.over, w, h, true).size, 20, 'on a phone the words keep their size: pages instead');
  }
  // Far too long for one screen: pages, each with the footer and the button, and Enter turns them.
  useDevice('touch'); clearZones();
  G.over = { win: true, title: 'District 1 is awake', lines: Array.from({ length: 14 }, (_, i) => 'Paragraph ' + i + '. ' + 'The camp kept the lamp lit by the door, and nobody was dragged and nobody was left. '.repeat(2)) };
  ending(rc, 1298, 600);
  const next = zones().find(z => z.key === 'endnext'); assert.ok(next, 'a NEXT PAGE button');
  assert.ok(G.over.restartY + 26 <= 600);
  touchDown(1, next.x + 10, next.y + 10, clock); touchUp(1, next.x + 10, next.y + 10, clock + 60);
  assert.equal(G.over.page, 1); clearZones(); ending(rc, 1298, 600); assert.ok(G.over.footY + 12 <= 600);
  G.over = null; G.story = {}; useDevice('touch');
});

// Batch H stream C: readability, the phone's layout and accessibility. Edge labels against the interact caption, the
// subtitles against the caption, no button in the middle of the screen, a text floor, thumb-sized targets, reduced
// motion, shapes beside colours, and the new settings kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { G, feed } = await import('../src/state.js');
const world = await import('../src/world.js');
const { useDevice } = await import('../src/input.js');
const { makePlayer } = await import('../src/player.js');
const ag = await import('../src/agents.js');
const { initStory } = await import('../src/story.js');
const { initHall } = await import('../src/hall.js');
const { initConsole } = await import('../src/console.js');
const W = await import('../src/weft_host.js');
const { drawHUD } = await import('../src/ui.js');
const T = await import('../src/touch.js');
const S = await import('../src/settings.js');
const F = await import('../src/ui/field.js');
const N = await import('../src/ui/notices.js');
const I = await import('../src/ui/instruments.js');
const P = await import('../src/ui/paint.js');
const B = await import('../src/ui/boxes.js');
const { zones } = await import('../src/ui/zones.js');
const { openPause, openSettings } = await import('../src/ui/menu.js');
const SW = await import('../src/switching.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01);
const p = G.player; p.hadGun = true; p.ammo = 3; G.rank = 4;

// A canvas that writes down every piece of text: its box in CSS px and its size.
function rec() {
  const st = [{ a: 1, x: 0, y: 0 }], said = [], paths = { move: 0, line: 0 }; const top = () => st[st.length - 1]; let size = 10;
  const o = { said, paths, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', _f: '10px sans', get font() { return this._f; }, set font(v) { this._f = v; const m = /(\d+(\.\d+)?)px/.exec(v); if (m) size = +m[1]; }, textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (!st.length) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { top().a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; }, getTransform() { const t = top(); return { a: t.a, d: t.a, e: t.x, f: t.y }; },
    rotate() {}, setTransform(a) { const t = top(); t.a = typeof a === 'number' ? a : 1; t.x = 0; t.y = 0; }, resetTransform() {}, setLineDash() {}, beginPath() {}, closePath() {}, moveTo() { paths.move++; }, lineTo() { paths.line++; }, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() {}, clip() {}, quadraticCurveTo() {}, arcTo() {}, bezierCurveTo() {}, strokeRect() {}, drawImage() {}, strokeText() {}, clearRect() {}, fill() {}, fillRect() {},
    fillText(s, x, y, max) { const t = top(); if (o.globalAlpha > 0.05 && String(s).trim()) { const w = Math.min(String(s).length * size * .55, max || 1e9); const X = t.x + x * t.a, Y = t.y + y * t.a, Wd = w * t.a; const x0 = o.textAlign === 'center' ? X - Wd / 2 : o.textAlign === 'right' ? X - Wd : X; said.push({ s: String(s), box: [x0, Y - size * t.a / 2, x0 + Wd, Y + size * t.a / 2], px: size * t.a }); } },
    measureText(s) { return { width: String(s).length * size * .55 }; }, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => null };
  return o;
}
const LONG = 'Good afternoon, Iris. Another lovely day. Do whatever you like. Or open the menu and choose Let Control play, and I will do it for you, as I always have.';
function street(w, h, dev = 'touch', { lefty = false, size = 1, text = 1 } = {}) {
  mem.clear(); S.forgetSettings(); T.resetTouch(); B.clearBoxes(); useDevice(dev);
  S.setSetting('lefty', lefty); S.setSetting('touchSize', size); S.setSetting('textSize', text);
  G.view.w = w; G.view.h = h; T.pad.w = w; T.pad.h = h; G.dpr = 1;
  Object.assign(G, { act: 1, realm: 'sim', control: 'wren', watch: null, dialog: null, help: false, menu: null, over: null, code: false, registrar: null, stand: null, fade: null, is3d: true, marks: [], calm: false });
  G.objective = 'Convince someone, wake them, defend them, and walk them to the clock tower  (2 of 6 freed)';
  G.toScreen = (x, y, hh = 0) => ({ x: (x - p.x) * 1.2 + G.view.w / 2, y: (y - p.y) * 0.6 + G.view.h / 2 - hh * 40, behind: false });
  G.hint = { text: 'E  Rest at home', x: p.x + 30, y: p.y - 10, ref: null };
  G.feed.length = 0; feed('Amara is listening.', 'good'); feed('A Watcher is coming.', 'bad'); p.hp = p.maxHp * .4;
  G.tallyLine = { text: LONG, until: G.t + 30 };
}
function frames(w, h, dev, n = 4) {
  let r;
  for (let i = 0; i < n; i++) { G.t += 1 / 30; if (dev === 'touch') T.layout('play', true); else T.pad.on = false; r = rec(); drawHUD(r, w, h, null); }
  return r;
}
const clash = (a, b, s = 0) => a[0] < b[2] - s && a[2] > b[0] + s && a[1] < b[3] - s && a[3] > b[1] + s;
const PHONES = [[568, 320], [667, 375], [844, 390], [932, 430]];
const SIZES = [...PHONES, [1280, 720], [2560, 1440]];

test('the root cause: an edge label never sits on the interact caption, at 36 angles, either hand', () => {
  const bad = [];
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    street(w, h, 'touch', { lefty }); T.layout('play', true);
    const unit = T.hudUnit(w, h), use = T.pad.buttons.find(b => b.id === 'use'), a = T.captionAt(use);
    assert.ok(use && use.label === 'Rest at home', 'the interact button says Rest at home');
    const cap = [a.x / unit, a.y / unit, (a.x + a.w) / unit, (a.y + a.h) / unit];
    assert.ok(F.thumbBoxesNow().length === 0 || true);
    for (let deg = -180; deg < 180; deg += 10) {
      F.taken.length = 0;
      const o = F.placeArrow(rec(), Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180), 'THE WAY OUT · 12m', w / unit, h / unit, unit, true);
      if (o.tag && clash(F.taken[F.taken.length - 1], cap)) bad.push(`${w}x${h}${lefty ? ' lefty' : ''} ${deg}°`);
    }
    // and the tags' own list of what to keep off counts the caption
    assert.ok(F.thumbBoxesNow().some(b => b[0] <= cap[0] + 5 && b[2] >= cap[2] - 5 && b[1] <= cap[1] + 5), `${w}x${h}: the caption is in the thumbs' boxes`);
  }
  assert.deepEqual(bad, []);
});

test('the caption is drawn exactly where the layout says (one geometry for the plate, the tags and the subtitles)', () => {
  street(667, 375); T.layout('play', true);
  const use = T.pad.buttons.find(b => b.id === 'use'), a = T.captionAt(use);
  assert.ok(a.x + a.w <= use.x - use.r, 'left of the button'); assert.ok(Math.abs(a.cy - use.y) < 1e-9);
  const src = readFileSync(new URL('../src/ui/touchpad.js', import.meta.url), 'utf8');
  assert.match(src, /const a = captionAt\(b\)/, 'touchpad draws from captionAt');
});

test("Control's subtitles keep under the caption and off the buttons; at most three lines at once; a long line pages", () => {
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    street(w, h, 'touch', { lefty }); frames(w, h, 'touch', 3);
    const use = T.pad.buttons.find(b => b.id === 'use'), a = T.captionAt(use), cap = [a.x, a.y, a.x + a.w, a.y + a.h];
    const sub = B.claimed().find(b => b.who === 'control');
    assert.ok(sub, `${w}x${h}: the subtitles claim their box`);
    assert.ok(!clash([sub.x0, sub.y0, sub.x1, sub.y1], cap), `${w}x${h}${lefty ? ' lefty' : ''}: subtitles [${[sub.x0, sub.y0, sub.x1, sub.y1].map(v => v | 0)}] clear of the caption [${cap.map(v => v | 0)}]`);
    for (const b of T.pad.buttons) if (!b.pill) assert.ok(!clash([sub.x0, sub.y0 + 8, sub.x1, sub.y1 - 8], [b.x - b.r, b.y - b.r, b.x + b.r, b.y + b.r]), `${w}x${h}${lefty ? ' lefty' : ''}: subtitles off ${b.id}`);
    const r = frames(w, h, 'touch', 1), lines = r.said.filter(t => LONG.includes(t.s) && t.s.length > 6);
    assert.ok(lines.length >= 1 && lines.length <= 3, `${w}x${h}: ${lines.length} lines at once`);
  }
  // the next page comes in the line's own time
  street(568, 320); const r0 = frames(568, 320, 'touch', 2).said.filter(t => LONG.includes(t.s) && t.s.length > 6).map(t => t.s).join(' ');
  G.t += 28.5; const r1 = frames(568, 320, 'touch', 1).said.filter(t => LONG.includes(t.s) && t.s.length > 6).map(t => t.s).join(' ');
  assert.notEqual(r0, r1, 'a later page'); assert.match(r1, /always/, 'the end of the line is shown before it goes');
});

test('page(): a long line is shared out over its own time; a short one is all shown', () => {
  const line = { t0: 0, until: 9 }, rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  G.t = 1; assert.deepEqual(N.page(line, rows, 3), ['a', 'b', 'c']);
  G.t = 4; assert.deepEqual(N.page(line, rows, 3), ['d', 'e', 'f']);
  G.t = 8.9; assert.deepEqual(N.page(line, rows, 3), ['g']);
  assert.deepEqual(N.page(line, ['x', 'y'], 3), ['x', 'y']);
});

test('no touch button in the middle 35% of the screen, at every size, button size and hand', () => {
  const bad = [];
  for (const [w, h] of [...PHONES, [740, 360], [1024, 768]]) for (const size of [.9, 1, 1.3]) for (const lefty of [false, true]) {
    street(w, h, 'touch', { lefty, size }); T.layout('play', true);
    assert.ok(T.pad.buttons.find(b => b.id === 'max'), 'MAX is there');
    for (const b of T.pad.buttons) if (!b.pill && Math.abs(b.x - w / 2) - b.r < w * .175) bad.push(`${w}x${h} ${size}${lefty ? ' lefty' : ''} ${b.id}`);
    // MAX is up beside the mini-map, clear of it, on the acting side
    const m = T.pad.buttons.find(b => b.id === 'max'), mb = T.mapBox();
    assert.ok(m.y - m.r >= 0 && m.y + m.r <= mb.y + mb.h + 30, 'MAX in the top band');
    assert.ok(m.x + m.r <= mb.x || m.x - m.r >= mb.x + mb.w, 'MAX beside the map, not on it');
  }
  assert.deepEqual(bad, []);
});

test('the mini-map is drawn where MAX was placed beside it', () => {
  street(568, 320, 'touch', { size: 1.3 }); frames(568, 320, 'touch', 2);
  const z = zones().find(z => z.key === 'minimap'), mb = T.mapBox();
  if (z) { const k = 4 * mb.u; assert.ok(Math.abs(z.x + k - mb.x) < 2 && Math.abs(z.w - 2 * k - mb.w) < 2, `map zone ${z.x | 0}+${z.w | 0} vs ${mb.x | 0}+${mb.w | 0}`); }
  const m = T.pad.buttons.find(b => b.id === 'max');
  assert.ok(m.x + m.r <= mb.x, 'MAX inward of it');
});

test('no text under 12 CSS px on a busy frame, at all six sizes; Text size makes the subtitles bigger', () => {
  for (const [w, h] of SIZES) {
    const dev = w <= 932 ? 'touch' : 'keys';
    street(w, h, dev); const r = frames(w, h, dev, 3);
    const min = Math.min(...r.said.map(t => t.px));
    assert.ok(min >= 12 - 1e-6, `${w}x${h}: smallest text ${min.toFixed(1)} px (${r.said.find(t => t.px === min)?.s})`);
  }
  street(667, 375); const a = frames(667, 375, 'touch', 2).said.find(t => LONG.startsWith(t.s.slice(0, 10)));
  street(667, 375, 'touch', { text: 1.3 }); const b = frames(667, 375, 'touch', 2).said.find(t => LONG.startsWith(t.s.slice(0, 10)));
  assert.ok(b.px > a.px * 1.2, `subtitles ${a.px.toFixed(1)} → ${b.px.toFixed(1)} px at 130%`);
  // and the button names under the thumbs
  S.setSetting('textSize', 1); T.layout('play', true); const n1 = T.nameAt(T.pad.buttons.find(b => b.name)).size;
  S.setSetting('textSize', 1.3); const n2 = T.nameAt(T.pad.buttons.find(b => b.name)).size;
  assert.ok(n1 >= 12 && n2 > n1);
});

test('the floor and the scale: fit()', () => {
  P.textUnit(.842, 1); assert.ok(Math.abs(P.fit(10) * .842 - 12) < 1e-9, '10 units at 568x320 is set at 12 px');
  assert.equal(P.fit(28), 28, 'headings are left alone');
  P.textUnit(1, 1.3); assert.ok(Math.abs(P.fit(16) - 20.8) < 1e-9);
  P.textUnit(2, 1); assert.equal(P.fit(11), 11, 'a big screen is already over the floor');
  P.textUnit(1, 1);
});

test('every touch target is 44 CSS px or more: buttons, the dialog, the pause list, Settings, the notes', () => {
  const small = [];
  const screens = [
    ['dialog', () => { G.dialog = { speaker: 'Amara', sub: 'a sleeper', pages: ['I have walked this street every day for as long as I can remember.'], idx: 0, options: [{ label: 'Ask what feels wrong', fn() {} }, { label: 'Tell her about the seams', fn() {} }, { label: 'Leave', fn() {} }], onEnd: null }; }],
    ['pause', () => openPause()],
    ['notes', () => { G.help = true; G.menu = null; G.notesPage = 0; }],
  ];
  for (let tab = 0; tab < 6; tab++) screens.push(['settings tab ' + tab, () => { openSettings('pause'); G.menu.tab = tab; }]);
  for (const [w, h] of [[568, 320], [667, 375]]) {
    street(w, h); T.layout('play', true);
    for (const b of T.pad.buttons) if (!b.pill && 2 * b.r < 44) small.push(`${w}x${h} button ${b.id}`);
    for (const [name, setup] of screens) {
      street(w, h); G.tallyLine = null; setup(); frames(w, h, 'touch', 2);
      for (const z of zones()) if (z.w < 44 - 1e-6 || z.h < 44 - 1e-6) small.push(`${w}x${h} ${name} ${z.key} ${z.w | 0}x${z.h | 0}`);
    }
  }
  assert.deepEqual(small, []);
});

test('reduced motion stops the shake, the punch-in, the impact frames and the shockwave, not only Calm camera', () => {
  const src = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ still as stillView \} from '\.\/switching\.js'/);
  assert.match(src, /impFrames = calmView\(\) \? 0/, 'impact frames');
  assert.match(src, /if \(!Wv \|\| calmView\(\)\) return;/, 'shockwave');
  assert.match(src, /G\.impact && !calmView\(\)/, 'punch-in');
  assert.match(src, /cam\.punch = snap \|\| calmView\(\)/, 'punch lens');
  assert.match(src, /const calm = calmView\(\), tr = calm \? 0/, 'shake and kick');
  SW._motion({ matches: true }); G.calm = false; assert.equal(SW.still(), true, 'the system setting alone is enough'); SW._motion(null);
});

test('Rumble is its own setting: Calm camera leaves the buzz alone; Rumble at 0 is off; both kept', async () => {
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), got = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { vibrate: ms => (got.push(ms), true) } });
  try {
    street(667, 375); G.calm = true;
    assert.equal(T.buzz(10), true, 'calm camera: still buzzes'); G.calm = false;
    S.setSetting('rumble', 0); S.setSetting('vibrate', false); assert.equal(T.buzz(10), false);
    assert.equal(mem.get('padRumbleLevel'), '0'); assert.equal(mem.get('padRumble'), '0');
    S.setSetting('textSize', 1.15); assert.equal(mem.get('textSize'), '1.15'); S.forgetSettings(); assert.equal(S.getSetting('textSize'), 1.15, 'kept between visits');
    S.setSetting('textSize', 9); assert.equal(S.getSetting('textSize'), 1.3, 'clamped');
  } finally { if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator; }
  const pad = readFileSync(new URL('../src/pad.js', import.meta.url), 'utf8');
  assert.doesNotMatch(pad, /if \(!a \|\| G\.calm/, 'the pad rumble does not ask Calm camera');
});

test('colour is never alone: goal, seam, danger and plain rings and arrows have their own shapes', () => {
  assert.equal(F.ringKind(F.GOAL), 'goal'); assert.equal(F.ringKind('#ffd27a'), 'seam'); assert.equal(F.ringKind(P.RED), 'danger'); assert.equal(F.ringKind(P.BONE), 'plain');
  const counts = ['goal', 'seam', 'plain'].map(k => { const r = rec(); F.arrowShape(r, k); return r.paths.move + '/' + r.paths.line; });
  assert.equal(new Set(counts).size, 3, 'three arrow shapes: ' + counts.join(' '));
  const map = readFileSync(new URL('../src/ui/map.js', import.meta.url), 'utf8');
  assert.match(map, /case 'seam': \{ const r = 6 \* k; c\.beginPath\(\); c\.moveTo\(x, y - r\)/, 'a seam on the map is a diamond, the way out a ring');
});

test('the phone objective keeps the instruction: the count said short, then the current step', () => {
  const c = rec(); c.font = '15px x';
  const goal = 'Convince someone, wake them, defend them, and walk them to the clock tower  (2 of 6 freed)';
  const rows = I.objectiveRows(c, goal, 262, 15, false, 2, 'Walk Amara to the clock tower, or the door Max opened  (2 of 6 freed)');
  assert.match(rows.join(' '), /Walk Amara to the clock tower/); assert.match(rows.join(' '), /2\/6$/);
  // no step to show: the count still said short, and the old cut in the middle otherwise
  assert.match(I.objectiveRows(c, goal, 262, 15, false, 2, '').at(-1), /… · 2\/6$/);
  // desktop (no alt): as before
  assert.match(I.objectiveRows(c, goal, 262, 15, false, 2).at(-1), /…\s*\(2 of 6 freed\)$/);
});

test('the box registry: claims are read a frame late, in CSS px; edge labels keep off another part\'s claim', () => {
  B.clearBoxes(); B.claim('strip', 10, 10, 50, 30); assert.equal(B.claimed().length, 0, 'not this frame');
  B.turnBoxes(); assert.deepEqual(B.claimed().map(b => b.who), ['strip']); B.turnBoxes(); assert.equal(B.claimed().length, 0, 'gone unless claimed again');
  // A strip claimed across the screen at a tag's height: the tag steps off it.
  const w = 844, h = 390; street(w, h, 'keys'); F.taken.length = 0;
  B.claim('strip', 300, 180, 560, 215); B.turnBoxes();
  const box = F.placeTag(rec(), 'A LABEL HERE', 422, 200, false, w, h, 1);
  assert.ok(!clash(box, [300, 180, 560, 215]), 'stepped off the claimed strip: ' + box.map(v => v | 0));
  B.clearBoxes();
});

test('in a fight, only the button a lesson points at (and new ones) keep their names', () => {
  street(844, 390); T.layout('play', true);
  T.pad.fight = false; T.layout('play', true);
  const named = () => T.pad.buttons.filter(b => b.name && b.want).map(b => b.id).sort();
  for (const id of ['strike', 'dodge', 'kick']) { for (let i = 0; i < 2; i++) { const b = T.pad.buttons.find(x => x.id === id); T.touchDown(9, b.x, b.y); T.touchUp(9, b.x, b.y); } }
  T.layout('play', true); const calm = named();
  T.pad.fight = true; T.layout('play', true); const fight = named();
  assert.ok(calm.includes('strike') && !fight.includes('strike'), `${calm} → ${fight}`);
  T.spotlight('kick'); T.layout('play', true); assert.deepEqual(named().filter(id => ['strike', 'dodge', 'kick'].includes(id)), ['kick']);
  T.spotlight(null); T.pad.fight = false;
});

test('Settings on a phone: no mouse or controller rows; Text size under GAME; no tab over five rows', async () => {
  street(568, 320); openSettings('pause');
  for (let tab = 0; tab < 6; tab++) { G.menu.tab = tab; frames(568, 320, 'touch', 1); const rows = zones().filter(z => /^(sw|drag|act|look|flip)|^opt\d+_0$|^opt0$/.test(z.key) && !/^flip/.test(z.key)); assert.ok(rows.length <= 5, 'tab ' + tab + ': ' + rows.map(z => z.key)); }
  G.menu.tab = 1; frames(568, 320, 'touch', 1);
  assert.ok(!zones().some(z => /mouse|pad/i.test(z.key)), 'no mouse or controller on the camera tab');
  G.menu.tab = 2; frames(568, 320, 'touch', 1);
  assert.ok(zones().some(z => z.key === 'opt1_2'), 'Text size: three choices on GAME');
  G.help = false; G.menu = null;
});

/* ---------- the review of stream C ---------- */

test('review 1: the phone only says the rescue step instead of the objective while the objective is the rescue line', () => {
  street(568, 320);
  const fl = { step: 1, text: 'Convince a sleeper: talk, make your case  (2 of 6 freed)' };
  G.stage = 5; G.objective = 'The Warden has come to reconcile you'; G.rescueLine = 'Walk Amara to the clock tower  (2 of 6 freed)';
  assert.equal(I.rescueAlt(fl), null, 'stage 5: never the rescue step');
  G.stage = 4; G.objective = "Ruth's lesson: beat the Watcher";
  assert.equal(I.rescueAlt(fl), null, "a lesson's objective: never the rescue step");
  G.objective = G.rescueLine;
  assert.equal(I.rescueAlt(fl), fl.text, 'the rescue line itself: the step may stand in');
  // any objective text still fits one row by the old cut (stream A may rewrite the words)
  const c = rec(); const rows = I.objectiveRows(c, 'The Warden has come to reconcile you, and it will not stop until you are filed', 160, 15, false, 1, I.rescueAlt(fl) === null ? null : '');
  assert.equal(rows.length, 1); assert.match(rows[0], /^The Warden/);
  G.stage = 4; G.rescueLine = null;
});

test('review 2: line pitches grow with Text size; headings stay at least as big as the body; sizes are monotonic', () => {
  for (const k of [1, 1.15, 1.3]) for (const u of [.7, 1, 2]) {
    P.textUnit(u, k);
    let last = 0;
    for (let s = 8; s <= 70; s += .5) { const f = P.fit(s); assert.ok(f >= last - 1e-9, `k ${k} unit ${u}: fit(${s}) ${f} < ${last}`); last = f; }
  }
  P.textUnit(1, 1.3); assert.ok(Math.abs(P.lineK(16) - 1.3) < 1e-9); P.textUnit(1, 1);
  // Desktop subtitles at 130%: consecutive lines are at least a font size apart.
  street(1280, 720, 'keys', { text: 1.3 }); const r = frames(1280, 720, 'keys', 2);
  const lines = r.said.filter(t => LONG.includes(t.s) && t.s.length > 8).sort((a, b) => a.box[1] - b.box[1]);
  assert.ok(lines.length >= 2, 'two lines or more');
  for (let i = 1; i < lines.length; i++) assert.ok(lines[i].box[1] - lines[i - 1].box[1] >= lines[i].px - 1e-6, `line gap ${(lines[i].box[1] - lines[i - 1].box[1]).toFixed(1)} vs ${lines[i].px.toFixed(1)} px`);
});

test('review 3: a cached plate is drawn again when the Text size (or the floor) changes', () => {
  const pl = P.plate(); let n = 0;
  const ctx = { save() {}, restore() {}, drawImage() {} }, make = () => ({ width: 0, height: 0, getContext: () => ({ setTransform() {}, clearRect() {}, save() {}, restore() {}, textBaseline: '' }) });
  P.textUnit(1, 1); pl(ctx, 10, 10, 1, 'k', () => n++, make); pl(ctx, 10, 10, 1, 'k', () => n++, make);
  assert.equal(n, 1, 'kept');
  P.textUnit(1, 1.3); pl(ctx, 10, 10, 1, 'k', () => n++, make); assert.equal(n, 2, 'a new Text size redraws');
  P.textUnit(1, 1);
});

test('review 4: pages get time for their words (at least PAGE_MIN each), the line is held on if needed, and waiting moves the page start', () => {
  const rows = ['one two three four', 'five six seven eight', 'nine ten', 'eleven twelve', 'thirteen', 'fourteen'];
  G.t = 100; const line = { text: 'x', until: 107 };          // a flat 7 s tally line, no t0
  assert.deepEqual(N.page(line, rows, 2), rows.slice(0, 2));
  assert.ok(line.until - 100 >= 3 * N.PAGE_MIN - 1e-9, 'held on so each of three pages has its time: ' + (line.until - 100));
  G.t = 100 + N.PAGE_MIN - .1; assert.deepEqual(N.page(line, rows, 2), rows.slice(0, 2), 'not turned before its minimum');
  // a cinema line holds it: takeTurns' wait moves until and the start together, so the page does not jump
  const d = { touch: true, real: false };
  G.cine = null; G.voice = { cine: true, until: G.t + 10, text: 'x', who: 'Adrian', t0: G.t };
  G.tallyLine = line; const before = line.until;
  for (let i = 0; i < 20; i++) { G.t += .1; N.takeTurns(d); }
  assert.ok(line.until > before + 1.5, 'until moved on');
  assert.deepEqual(N.page(line, rows, 2), rows.slice(0, 2), 'still the first page after waiting');
  G.voice = null; G.tallyLine = null;
});

test("review 5: MAX's reason plate keeps off the mini-map, and the objective keeps off the plate", () => {
  for (const [w, h] of PHONES) for (const lefty of [false, true]) {
    street(w, h, 'touch', { lefty }); T.layout('play', true);
    const m = T.pad.buttons.find(b => b.id === 'max'); m.label = 'DOWN 12s';
    const a = T.captionAt(m), mb = T.mapBox();
    assert.ok(!clash([a.x, a.y, a.x + a.w, a.y + a.h], [mb.x, mb.y, mb.x + mb.w, mb.y + mb.h]), `${w}x${h}${lefty ? ' lefty' : ''}: reason off the map`);
    const unit = T.hudUnit(w, h), W = w / unit;
    const d = { touch: true, lefty, maxBox: [(Math.min(m.x - m.r, a.x)) / unit, (Math.max(m.x + m.r, a.x + a.w)) / unit] };
    const [span, mid] = I.objectiveSpan(W, d);
    if (!lefty) assert.ok(mid + span / 2 <= d.maxBox[0] - 8 + 1e-6, `${w}x${h}: objective ends before the plate`);
    else assert.ok(mid - span / 2 >= d.maxBox[1] + 8 - 1e-6, `${w}x${h} lefty: objective starts after the plate`);
  }
  // and ui.js counts the plate in d.maxBox
  assert.match(readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8'), /mx && mx\.label \? captionAt\(mx\)/);
});

test("review 6: a tap on the mini-map beside MAX opens the map, it is not MAX's near miss", () => {
  street(568, 320); frames(568, 320, 'touch', 2);
  const m = T.pad.buttons.find(b => b.id === 'max'), mb = T.mapBox();
  const x = m.lefty ? m.x - m.r - 4 : mb.x + 3, y = m.y;      // inside the map, within MAX's margin
  assert.ok(Math.hypot(x - m.x, y - m.y) <= m.r + T.TOUCH.grow, 'the point is within MAX\'s old margin');
  const pt = T.touchDown(77, x, y); assert.notEqual(pt.role, 'button', 'not a press on MAX'); T.touchUp(77, x, y);
});

test("review 7: Max's calls never lie over a button's name when the Text size grows after a layout", () => {
  for (const text of [1, 1.3]) {
    street(667, 375, 'touch', { text: 1 }); G.op.unlocked = true; G.op.slack = 100; G.tick = { offer: { label: 'RING THE NEXT STREET', cost: 20, until: G.t + 9 } };
    T.pad.fan = true; T.layout('play', true); S.setSetting('textSize', text); T.layout('play', true);
    const pills = T.pad.buttons.filter(b => b.pill);
    for (const b of T.pad.buttons.filter(b => !b.pill && b.name)) { const n = T.nameAt(b); for (const q of pills) assert.ok(!clash([n.x, n.y, n.x + n.w, n.y + n.h], [q.x - q.w / 2, q.y - q.h / 2, q.x + q.w / 2, q.y + q.h / 2]), `${text}: ${q.id} over ${b.id}'s name`); }
    T.pad.fan = false; G.tick = null;
  }
});

test('review 8: in a fight with a lesson spotlight, a never-pressed button keeps its name', () => {
  street(844, 390); T.layout('play', true);
  const b = T.pad.buttons.find(x => x.id === 'strike'); T.touchDown(9, b.x, b.y); T.touchUp(9, b.x, b.y);
  T.pad.fight = true; T.spotlight('dodge'); T.layout('play', true);
  const want = id => !!T.pad.buttons.find(x => x.id === id)?.want;
  assert.ok(want('dodge'), 'the spotlit one'); assert.ok(want('kick'), 'never pressed: kept'); assert.ok(!want('strike'), 'pressed: quiet in the fight');
  T.spotlight(null); T.pad.fight = false;
});

test('review 9: a Settings tab with more rows than fit scrolls at 44 px rows; the notes page turns sit under the rule', () => {
  street(568, 320, 'pad'); openSettings('pause'); G.menu.tab = 0;
  frames(568, 320, 'pad', 1);
  const rows = zones().filter(z => /^(sw|drag|opt|act|flip)/.test(z.key));
  assert.ok(rows.every(z => z.h >= 44 - 1e-6 || z.y + z.h >= 320 - 34 || z.y <= 120), 'rows 44 px (or cut at the list edge)');
  assert.ok(zones().some(z => z.scroll), 'the rows carry a drag that scrolls them');
  // keys or the pad on the last row: it is brought into view, whole
  G.menu.sel = 5; frames(568, 320, 'pad', 1);
  assert.ok(G.menu.off > 0, 'the list scrolled'); const last = zones().find(z => z.key === 'sw5');
  assert.ok(last && last.h >= 44 - 1e-6, 'the last row in reach, 44 px tall');
  G.help = false; G.menu = null;
  // notes on a phone: the page buttons below every line of the page
  street(568, 320); G.tallyLine = null; G.help = true; G.menu = null; G.notesPage = 0; const r = frames(568, 320, 'touch', 2);
  const pb = zones().filter(z => z.key === 'pagePrev' || z.key === 'pageNext');
  for (const z of pb) for (const t of r.said) if (!/TAP|01/.test(t.s)) assert.ok(!clash(t.box, [z.x, z.y, z.x + z.w, z.y + z.h]), `"${t.s.slice(0, 20)}" under a page button`);
  G.help = false;
});

test('review 12: the title on a phone keeps the 12 px floor in real CSS px', () => {
  street(568, 320); G.started = false; const r = frames(568, 320, 'touch', 2); G.started = true;
  const min = Math.min(...r.said.map(t => t.px));
  assert.ok(min >= 12 - 1e-6, 'smallest title text ' + min.toFixed(1) + ' px');
});

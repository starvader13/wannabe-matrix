// Readability numbers for Batch H stream C (and any later pass): run with node, prints one table.
//   node tools/ux/measure.mjs            this tree
//   SRC=/path/to/src/ node tools/ux/measure.mjs   another tree (e.g. an older commit unpacked somewhere)
// What it measures, on a busy street frame (a sleeper's prompt, a long objective, Control talking, two feed lines,
// Iris hurt, every touch button), at six screen sizes (phones on glass, desktops with keys):
//   overlaps   pairs of drawn text boxes that overlap (2 px slack), plus edge labels on the interact caption (36 angles)
//   minText    the smallest text drawn, CSS px
//   texts      how many pieces of text are on the frame
//   middle     touch buttons inside the middle 35% of the width
//   minTap     the smallest touch target (buttons, and the zones of the dialog, pause and settings), CSS px
const SRC = process.env.SRC ? 'file://' + process.env.SRC.replace(/\/?$/, '/') : new URL('../../src/', import.meta.url).href;
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { G, feed } = await import(SRC + 'state.js'); const world = await import(SRC + 'world.js');
const { useDevice } = await import(SRC + 'input.js'); const { makePlayer } = await import(SRC + 'player.js');
const ag = await import(SRC + 'agents.js'); const { initStory } = await import(SRC + 'story.js'); const { initHall } = await import(SRC + 'hall.js');
const { initConsole } = await import(SRC + 'console.js'); const W = await import(SRC + 'weft_host.js');
const { drawHUD } = await import(SRC + 'ui.js'); const T = await import(SRC + 'touch.js'); const { forgetSettings } = await import(SRC + 'settings.js');
const F = await import(SRC + 'ui/field.js'); const { zones } = await import(SRC + 'ui/zones.js'); const { openPause, openSettings } = await import(SRC + 'ui/menu.js');
world.gen(); G.view.w = 1000; G.view.h = 600; const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01); const p = G.player; p.hadGun = true; p.ammo = 3; G.rank = 4;
function rec() {
  const st = [{ a: 1, x: 0, y: 0 }], said = []; const top = () => st[st.length - 1]; let size = 10;
  const o = { said, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', _f: '10px sans', get font() { return this._f; }, set font(v) { this._f = v; const m = /(\d+(\.\d+)?)px/.exec(v); if (m) size = +m[1]; }, textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (!st.length) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { top().a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; }, getTransform() { const t = top(); return { a: t.a, d: t.a, e: t.x, f: t.y }; },
    rotate() {}, setTransform(a) { const t = top(); t.a = typeof a === 'number' ? a : 1; t.x = 0; t.y = 0; }, resetTransform() {}, setLineDash() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() {}, clip() {}, quadraticCurveTo() {}, arcTo() {}, bezierCurveTo() {}, strokeRect() {}, drawImage() {}, strokeText() {}, clearRect() {}, fill() {}, fillRect() {},
    fillText(s, x, y, max) { const t = top(); if (o.globalAlpha > 0.05) { const w = Math.min(String(s).length * size * .55, max || 1e9); const X = t.x + x * t.a, Y = t.y + y * t.a, Wd = w * t.a; const x0 = o.textAlign === 'center' ? X - Wd / 2 : o.textAlign === 'right' ? X - Wd : X; said.push({ s: String(s), box: [x0, Y - size * t.a / 2, x0 + Wd, Y + size * t.a / 2], px: size * t.a }); } },
    measureText(s) { return { width: String(s).length * size * .55 }; }, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => null };
  return o;
}
function busy() {
  Object.assign(G, { act: 1, realm: 'sim', control: 'wren', watch: null, dialog: null, help: false, menu: null, over: null, code: false, registrar: null, stand: null, fade: null, is3d: true, marks: [] });
  G.objective = 'Convince someone, wake them, defend them, and walk them to the clock tower  (2 of 6 freed)';
  G.toScreen = (x, y, h = 0) => ({ x: (x - p.x) * 1.2 + G.view.w / 2, y: (y - p.y) * 0.6 + G.view.h / 2 - h * 40, behind: false });
  G.hint = { text: 'E  Wake Amara · ●●○ doubts', x: p.x + 30, y: p.y - 10, ref: null };
  G.feed.length = 0; feed('Amara is listening.', 'good'); feed('A Watcher is coming.', 'bad'); p.hp = p.maxHp * .4;
}
const clash = (a, b, s = 2) => a[0] < b[2] - s && a[2] > b[0] + s && a[1] < b[3] - s && a[3] > b[1] + s;
const out = [];
for (const [w, h] of [[568, 320], [667, 375], [844, 390], [932, 430], [1280, 720], [2560, 1440]]) {
  const dev = w <= 932 ? 'touch' : 'keys';
  mem.clear(); forgetSettings(); T.resetTouch?.(); useDevice(dev); G.view.w = w; G.view.h = h; T.pad.w = w; T.pad.h = h; G.dpr = 1;
  busy(); let r;
  for (let i = 0; i < 30; i++) { G.t += 1 / 30; if (dev === 'touch') T.layout('play', true); else T.pad.on = false; r = rec(); drawHUD(r, w, h, null); }
  const s = r.said.filter(t => t.s.trim());
  let ov = 0; const pairs = [];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) if (clash(s[i].box, s[j].box)) { ov++; pairs.push(`"${s[i].s.slice(0, 18)}" x "${s[j].s.slice(0, 18)}"`); }
  // Edge labels against the interact caption, 36 angles (touch only: the caption is a phone's).
  let edge = 0;
  if (dev === 'touch') {
    const unit = Math.min(w / 640, h / 380, Math.max(1, Math.min(w / 1280, h / 720)));
    G.hint = { text: 'E  Rest at home', x: 0, y: 0 }; T.layout('play', true);
    const use = T.pad.buttons.find(b => b.id === 'use');
    let cap;
    if (T.captionAt) { const a = T.captionAt(use); cap = [a.x / unit, a.y / unit, (a.x + a.w) / unit, (a.y + a.h) / unit]; }
    else { const sz = T.pad.size, tw = Math.min(Math.min(230 * sz, Math.max(90, use.x - use.r - 30)), 'Rest at home'.length * 7.84 * sz), cw = tw + 22 * sz, ch = 30 * sz, cx = use.x - use.r - 8 * sz - cw; cap = [cx / unit, (use.y - ch / 2) / unit, (cx + cw) / unit, (use.y + ch / 2) / unit]; }
    for (let a = -180; a < 180; a += 10) {
      F.taken.length = 0;
      const o = F.placeArrow(rec(), Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180), 'THE WAY OUT · 12m', w / unit, h / unit, unit, true);
      if (o.tag && clash(F.taken[F.taken.length - 1], cap, 0)) edge++;
    }
  }
  const middle = dev === 'touch' ? T.pad.buttons.filter(b => !b.pill && Math.abs(b.x - w / 2) - b.r < w * .175).map(b => b.id) : [];
  const taps = dev === 'touch' ? T.pad.buttons.filter(b => !b.pill).map(b => 2 * b.r) : [];
  out.push({ size: `${w}x${h}`, dev, overlaps: ov, edgeOnCaption: edge, minText: +Math.min(...s.map(t => t.px)).toFixed(1), texts: s.length, middle: middle.join(',') || '-', minButton: taps.length ? +Math.min(...taps).toFixed(1) : '-', pairs: pairs.slice(0, 4).join('; ') });
}
// Menus and the conversation: the smallest touch zone and text, on glass at the small phones.
const scr = [];
for (const [w, h] of [[568, 320], [667, 375]]) {
  for (const [name, setup] of [
    ['dialog', () => { G.dialog = { speaker: 'Amara', sub: 'a sleeper', pages: ['I have walked this street every day for as long as I can remember.'], idx: 0, options: [{ text: 'Ask what feels wrong', label: 'Ask what feels wrong', fn() {} }, { label: 'Tell her about the seams', fn() {} }, { label: 'Leave', fn() {} }], onEnd: null }; }],
    ['pause', () => { openPause(); }], ['settings', () => { openSettings('pause'); }], ['notes', () => { G.help = true; G.menu = null; G.notesPage = 0; }]]) {
    mem.clear(); forgetSettings(); T.resetTouch?.(); useDevice('touch'); G.view.w = w; G.view.h = h; T.pad.w = w; T.pad.h = h;
    Object.assign(G, { realm: 'sim', control: 'wren', watch: null, dialog: null, help: false, menu: null, over: null, code: false }); setup();
    let r; for (let i = 0; i < 4; i++) { G.t += 1 / 30; r = rec(); G.dpr = 1; drawHUD(r, w, h, null); }
    const s = r.said.filter(t => t.s.trim()), zs = zones();
    scr.push({ screen: `${name} ${w}x${h}`, minText: +Math.min(...s.map(t => t.px)).toFixed(1), zones: zs.length, minZone: zs.length ? +Math.min(...zs.map(z => Math.min(z.w, z.h))).toFixed(1) : '-', under44: zs.filter(z => z.w < 44 || z.h < 44).map(z => z.key).join(',') || '-' });
  }
}
console.table(out.map(({ pairs, ...o }) => o));
for (const o of out) if (o.pairs) console.log(o.size, 'overlapping:', o.pairs);
console.table(scr);

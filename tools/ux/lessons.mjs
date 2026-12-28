// The LESSONS page on a phone (Batch I, stream iCam item 5): how much air the chosen Trial's lettering and its best-grade
// chalk keep from the gold box drawn round it, in CSS px, on each side. Drawn through the real HUD (drawHUD).
//   node tools/ux/lessons.mjs          this tree            SRC=/path/to/src/ node tools/ux/lessons.mjs   another tree
// Also run by tests/batchI-lessons.test.mjs (chosen()).
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const SRC = process.env.SRC ? 'file://' + process.env.SRC.replace(/\/?$/, '/') : new URL('../../src/', import.meta.url).href;
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { G } = await import(SRC + 'state.js');
const world = await import(SRC + 'world.js');
const { useDevice } = await import(SRC + 'input.js');
const { makePlayer } = await import(SRC + 'player.js');
const ag = await import(SRC + 'agents.js');
const TK = await import(SRC + 'tick.js');
const HK = await import(SRC + 'hacks.js');
const LN = await import(SRC + 'lessons.js');
const MA = await import(SRC + 'mastery.js');
const { drawHUD } = await import(SRC + 'ui.js');
const T = await import(SRC + 'touch.js');
const { setSetting, forgetSettings } = await import(SRC + 'settings.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(12); HK.initHacks(); TK.initTick();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null });
G.op.unlocked = true;

const GOLD = '#ffd27a';
// Remembers words, the boxes stroked in gold, and every stroked path's extent (the chalk), in CSS px.
function rec() {
  const st = [{ a: 1, x: 0, y: 0 }], said = [], golds = [], paths = [], top = () => st[st.length - 1]; let size = 10, path = [];
  const P = (x, y) => { const t = top(); return [t.x + x * t.a, t.y + y * t.a]; };
  const o = { said, golds, paths, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', _f: '10px sans', get font() { return this._f; }, set font(v) { this._f = v; const m = /(\d+(\.\d+)?)px/.exec(v); if (m) size = +m[1]; }, textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px', lineCap: 'butt',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (!st.length) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { top().a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; }, getTransform() { const t = top(); return { a: t.a, d: t.a, e: t.x, f: t.y }; },
    rotate() {}, setTransform(a) { const t = top(); t.a = typeof a === 'number' ? a : 1; t.x = 0; t.y = 0; }, resetTransform() {}, setLineDash() {},
    beginPath() { path = []; }, closePath() {}, moveTo(x, y) { path.push(P(x, y)); }, lineTo(x, y) { path.push(P(x, y)); }, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() { if (path.length) paths.push({ pts: path.slice(), w: o.lineWidth * top().a, color: o.strokeStyle }); }, clip() {}, quadraticCurveTo() {}, arcTo() {}, bezierCurveTo() {}, drawImage() {}, strokeText() {}, clearRect() {}, fill() {}, fillRect() {},
    strokeRect(x, y, w, h) { if (String(o.strokeStyle).toLowerCase() === GOLD) { const [x0, y0] = P(x, y), [x1, y1] = P(x + w, y + h); golds.push({ box: [x0, y0, x1, y1], w: o.lineWidth * top().a }); } },
    fillText(s, x, y, max) { const t = top(); if (o.globalAlpha > 0.05) { const w = Math.min(String(s).length * size * 0.55, max || 1e9); const X = t.x + x * t.a, Y = t.y + y * t.a, Wd = w * t.a; const x0 = o.textAlign === 'center' ? X - Wd / 2 : o.textAlign === 'right' ? X - Wd : X; said.push({ s: String(s), box: [x0, Y - size * t.a / 2, x0 + Wd, Y + size * t.a / 2], px: size * t.a }); } },
    measureText(s) { return { width: String(s).length * size * 0.55 }; }, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => null };
  return o;
}
// The chosen Trial (with a best grade) on the page at w x h: the gold box, and the least air between its line's inner edge
// and anything drawn inside it, on each side.
export function chosen(w, h, textSize = 100, dev = 'touch') {
  mem.clear(); forgetSettings(); useDevice(dev); setSetting('textSize', textSize / 100);
  LN.initLessons(); LN.LS.on = true; LN.LS.mode = 'teach';
  for (const id of ['shoulder', 'gap', 'answer', 'walls', 'listen', 'stand', 'home', 'voice', 'focus', 'count']) LN.LS.done[id] = 2;
  MA.initMastery();
  const rows = MA.lessonsPage(), items = MA.pageItems(rows), k = items.findIndex(it => it.what === 'trial');
  if (k < 0) return null;
  MA.MS.best[items[k].row.id] = 2; MA.MS.sel = k; MA.MS.seenAt = performance.now();
  Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, help: true, menu: null, notesPage: 0, dialog: null, over: null, code: false, dpr: 1 });
  G.view.w = w; G.view.h = h; T.pad.w = w; T.pad.h = h;
  let r; for (let i = 0; i < 2; i++) { r = rec(); MA.MS.seenAt = performance.now(); drawHUD(r, w, h, null); }
  const g = r.golds[r.golds.length - 1]; if (!g) return null;
  const half = g.w / 2, inner = [g.box[0] + half, g.box[1] + half, g.box[2] - half, g.box[3] - half];
  const inside = b => b[0] < inner[2] + 4 && b[2] > inner[0] - 4 && b[1] < inner[3] + 4 && b[3] > inner[1] - 4;
  const things = [];
  for (const t of r.said) if (inside(t.box)) things.push({ what: 'text "' + t.s + '"', box: t.box });
  for (const q of r.paths) {
    const xs = q.pts.map(v => v[0]), ys = q.pts.map(v => v[1]), e = q.w / 2;
    const box = [Math.min(...xs) - e, Math.min(...ys), Math.max(...xs) + e, Math.max(...ys)];      // (butt caps: no reach along a stroke)
    if (box[2] - box[0] < 40 && inside(box)) things.push({ what: 'chalk', box });
  }
  const gap = { left: Infinity, top: Infinity, right: Infinity, bottom: Infinity, worst: null };
  for (const t of things) {
    const s = { left: t.box[0] - inner[0], top: t.box[1] - inner[1], right: inner[2] - t.box[2], bottom: inner[3] - t.box[3] };
    for (const k2 of ['left', 'top', 'right', 'bottom']) if (s[k2] < gap[k2]) { gap[k2] = s[k2]; if (s[k2] === Math.min(gap.left, gap.top, gap.right, gap.bottom)) gap.worst = t.what + ' (' + k2 + ')'; }
  }
  gap.least = Math.min(gap.left, gap.top, gap.right, gap.bottom);
  return { w, h, textSize, box: g.box, gap, things };
}
export const SIZES = [[568, 320], [667, 375], [844, 390], [1280, 720]];
if (process.argv[1]?.endsWith('lessons.mjs')) {
  for (const ts of [100, 130]) for (const [w, h] of SIZES) {
    const r = chosen(w, h, ts, w > 1000 ? 'keys' : 'touch');
    if (!r) { console.log(`${w}x${h}: no Trial chosen`); continue; }
    const f = v => v.toFixed(1);
    console.log(`${w}x${h} text ${ts}%: least ${f(r.gap.least)}px  left ${f(r.gap.left)} top ${f(r.gap.top)} right ${f(r.gap.right)} bottom ${f(r.gap.bottom)}  worst: ${r.gap.worst}`);
  }
}

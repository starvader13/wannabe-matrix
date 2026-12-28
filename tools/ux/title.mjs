// The title's Continue rows on glass (Batch I, stream iCam item 3): how much room the saved game's line has between the
// CONTINUE button above it and the NEW GAME row below it, in CSS px, on phones, at 100% and 130% Text size.
//   node tools/ux/title.mjs            this tree           SRC=/path/to/src/ node tools/ux/title.mjs   another tree
// Also run by tests/batchI-hud.test.mjs (screen()).
const SRC = process.env.SRC ? 'file://' + process.env.SRC.replace(/\/?$/, '/') : new URL('../../src/', import.meta.url).href;
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { G } = await import(SRC + 'state.js');
const { useDevice } = await import(SRC + 'input.js');
const { drawHUD } = await import(SRC + 'ui.js');
const T = await import(SRC + 'touch.js');
const { setSetting, forgetSettings } = await import(SRC + 'settings.js');
const { title } = await import(SRC + 'checkpoint.js');

// A context that remembers every word and every filled box, in CSS px (scale and translate only: the title uses no turns).
function rec() {
  const st = [{ a: 1, x: 0, y: 0 }], said = [], boxes = [], top = () => st[st.length - 1]; let size = 10;
  const o = { said, boxes, globalAlpha: 1, fillStyle: '#000', strokeStyle: '#000', _f: '10px sans', get font() { return this._f; }, set font(v) { this._f = v; const m = /(\d+(\.\d+)?)px/.exec(v); if (m) size = +m[1]; }, textAlign: 'left', textBaseline: 'middle', lineWidth: 1, letterSpacing: '0px',
    save() { st.push({ ...top(), alpha: o.globalAlpha }); }, restore() { const t = st.pop(); if (!st.length) st.push({ a: 1, x: 0, y: 0 }); if (t?.alpha != null) o.globalAlpha = t.alpha; },
    scale(k) { top().a *= k; }, translate(x, y) { const t = top(); t.x += x * t.a; t.y += y * t.a; }, getTransform() { const t = top(); return { a: t.a, d: t.a, e: t.x, f: t.y }; },
    rotate() {}, setTransform(a) { const t = top(); t.a = typeof a === 'number' ? a : 1; t.x = 0; t.y = 0; }, resetTransform() {}, setLineDash() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, roundRect() {},
    stroke() {}, clip() {}, quadraticCurveTo() {}, arcTo() {}, bezierCurveTo() {}, drawImage() {}, strokeText() {}, clearRect() {}, fill() {},
    fillRect(x, y, w, h) { const t = top(); boxes.push({ box: [t.x + x * t.a, t.y + y * t.a, t.x + (x + w) * t.a, t.y + (y + h) * t.a], color: o.fillStyle }); },
    strokeRect(x, y, w, h) { const t = top(); boxes.push({ box: [t.x + x * t.a, t.y + y * t.a, t.x + (x + w) * t.a, t.y + (y + h) * t.a], color: o.strokeStyle, line: true }); },
    fillText(s, x, y, max) { const t = top(); if (o.globalAlpha > 0.05) { const w = Math.min(String(s).length * size * 0.55, max || 1e9); const X = t.x + x * t.a, Y = t.y + y * t.a, Wd = w * t.a; const x0 = o.textAlign === 'center' ? X - Wd / 2 : o.textAlign === 'right' ? X - Wd : X; said.push({ s: String(s), box: [x0, Y - size * t.a / 2, x0 + Wd, Y + size * t.a / 2], px: size * t.a }); } },
    measureText(s) { return { width: String(s).length * size * 0.55 }; }, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), createPattern: () => null };
  return o;
}
const SAVE = { stage: 4, freed: [{ id: 'r1' }], goal: 6, t: 3 * 60 + 12 };
const { titleRows, title: saved0 } = await import(SRC + 'checkpoint.js');
// One title frame on a screen of the title: 'continue' (a saved game: CONTINUE with its note, NEW GAME), 'confirm' (START
// OVER with its warning, KEEP MY SAVE), 'ask' (ONE THING FIRST, two answers each with a note), 'done' (an ending reached:
// its line over CONTINUE). dev 'touch' or 'keys'; safeB: a home bar, CSS px. Returns the rows' parts top to bottom
// ({ what, box }), the least gap between neighbours, the gap from the tagline to the first, and from the last to the foot
// (the screen's edge less the home bar on glass, the strip of keys' rule with keys). All CSS px.
export function screen(w, h, { textSize = 100, kind = 'continue', dev = 'touch', safeB = 0 } = {}) {
  mem.clear(); forgetSettings(); useDevice(dev); setSetting('textSize', textSize / 100);
  Object.assign(G, { started: false, over: null, help: false, menu: null, dialog: null, code: false, view: { ...(G.view || {}), w, h }, dpr: 1 });
  T.pad.w = w; T.pad.h = h; T.setSafe(0, 0, 0, safeB);
  Object.assign(title, { save: { ...SAVE }, bad: false, sel: kind === 'confirm' ? 1 : 0, confirm: kind === 'confirm', read: true, ask: kind === 'ask', done: kind === 'done' ? { last: 'the door is open', n: 1 } : null });
  let r;
  for (let i = 0; i < 3; i++) { r = rec(); drawHUD(r, w, h, null); }
  T.setSafe(0, 0, 0, 0);
  const mid = b => (b[1] + b[3]) / 2, parts = [];
  for (const row of titleRows()) {
    const name = r.said.find(t => t.s === row.name);
    if (!name) continue;
    const key = r.boxes.filter(b => Math.abs(mid(b.box) - mid(name.box)) < 4 && b.box[2] <= name.box[0] + 1 && b.box[2] > name.box[0] - 80).pop();
    const box = key ? [key.box[0], Math.min(key.box[1], name.box[1]), name.box[2], Math.max(key.box[3], name.box[3])] : name.box;
    parts.push({ what: row.name, box });
    if (row.note) { const n = r.said.find(t => t.s === row.note); if (n) parts.push({ what: 'note: ' + row.note, box: n.box, px: n.px }); }
  }
  const head = r.said.find(t => /HOW DO YOU LIKE|COMPLETED/.test(t.s));
  if (head) parts.push({ what: 'head', box: head.box });
  parts.sort((a, b) => a.box[1] - b.box[1]);
  let least = Infinity, where = '';
  for (let i = 1; i < parts.length; i++) { const g = parts[i].box[1] - parts[i - 1].box[3]; if (g < least) { least = g; where = parts[i - 1].what + ' / ' + parts[i].what; } }
  const tag = r.said.find(q => q.s === 'Nobody logged out.'), first = parts[0], last = parts[parts.length - 1];
  const foot = dev === 'touch' ? h - safeB : h - 76;
  return { w, h, textSize, kind, dev, safeB, parts, least, where, tagGap: tag && first ? first.box[1] - tag.box[3] : null, footGap: last ? foot - last.box[3] : null,
    offRight: Math.max(0, ...parts.map(p => p.box[2] - w)), notePx: Math.min(...parts.filter(p => p.px).map(p => p.px)) };
}
export const SIZES = [[568, 320], [667, 375], [844, 390]];
export const KINDS = ['continue', 'confirm', 'ask', 'done'];
if (process.argv[1]?.endsWith('title.mjs')) {
  const f = v => v == null ? '-' : v.toFixed(1);
  const show = r => console.log(`${r.dev} ${r.w}x${r.h} ${r.kind.padEnd(8)} text ${r.textSize}%${r.safeB ? ' bar ' + r.safeB : ''}: least gap ${f(r.least)} (${r.where})  tagline ${f(r.tagGap)}  foot ${f(r.footGap)}${r.offRight ? '  OFF RIGHT' : ''}`);
  for (const kind of KINDS) for (const ts of [100, 130]) {
    for (const [w, h] of SIZES) show(screen(w, h, { textSize: ts, kind }));
    show(screen(1280, 720, { textSize: ts, kind, dev: 'keys' }));
  }
  for (const [w, h] of SIZES) show(screen(w, h, { kind: 'ask', safeB: 21 }));
}

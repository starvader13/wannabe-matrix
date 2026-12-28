// The title's Continue rows on glass (Batch I, stream iCam item 3): how much room the saved game's line has between the
// CONTINUE button above it and the NEW GAME row below it, in CSS px, on phones, at 100% and 130% Text size.
//   node tools/ux/title.mjs            this tree           SRC=/path/to/src/ node tools/ux/title.mjs   another tree
// Also run by tests/batchI-title.test.mjs (rows()).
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
// One title frame: the CONTINUE button's box, the save line's box, the NEW GAME row's box, and the gaps between.
export function rows(w, h, textSize = 100) {
  mem.clear(); forgetSettings(); useDevice('touch'); setSetting('textSize', textSize / 100);
  Object.assign(G, { started: false, over: null, help: false, menu: null, dialog: null, code: false, view: { ...(G.view || {}), w, h }, dpr: 1 });
  T.pad.w = w; T.pad.h = h;
  Object.assign(title, { save: { ...SAVE }, bad: false, sel: 0, confirm: false, read: true, ask: false, done: null });
  let r;
  for (let i = 0; i < 3; i++) { r = rec(); drawHUD(r, w, h, null); }
  const note = r.said.find(t => /played/.test(t.s)), cont = r.said.find(t => t.s === 'CONTINUE'), fresh = r.said.find(t => t.s === 'NEW GAME');
  // the key box: a filled box level with the word CONTINUE, left of it
  const mid = b => (b[1] + b[3]) / 2;
  const key = r.boxes.filter(b => !b.line && cont && Math.abs(mid(b.box) - mid(cont.box)) < 4 && b.box[2] <= cont.box[0] + 1).pop();
  const quietKey = r.boxes.filter(b => b.line && fresh && Math.abs(mid(b.box) - mid(fresh.box)) < 4).pop();
  const above = key ? Math.max(key.box[3], cont.box[3]) : cont?.box[3];
  const below = quietKey ? Math.min(quietKey.box[1], fresh.box[1]) : fresh?.box[1];
  return { w, h, textSize, note: note && { s: note.s, box: note.box, px: note.px }, cont: key?.box, fresh: quietKey?.box,
    gapAbove: note && above != null ? note.box[1] - above : null, gapBelow: note && below != null ? below - note.box[3] : null,
    tagGap: (() => { const t = r.said.find(q => q.s === 'Nobody logged out.'); return t && key ? Math.min(key.box[1], cont.box[1]) - t.box[3] : null; })(),
    offRight: note ? Math.max(0, note.box[2] - w) : 0, roomBelow: quietKey ? h - quietKey.box[3] : null };
}
export const SIZES = [[568, 320], [667, 375], [844, 390]];
if (process.argv[1]?.endsWith('title.mjs')) {
  for (const ts of [100, 130]) for (const [w, h] of SIZES) {
    const r = rows(w, h, ts);
    console.log(`${w}x${h} text ${ts}%: line over CONTINUE ${r.tagGap?.toFixed(1)}px  save line ${r.note?.px.toFixed(1)}px  gap to CONTINUE ${r.gapAbove?.toFixed(1)}px  gap to NEW GAME ${r.gapBelow?.toFixed(1)}px  NEW GAME to the foot ${r.roomBelow?.toFixed(0)}px  ${r.offRight ? 'OFF SCREEN ' + r.offRight.toFixed(0) : ''}  "${r.note?.s}"`);
  }
}

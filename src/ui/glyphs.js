// Pad buttons, drawn. No pictures: discs, bars and a cross, lettered in the style of the pad in hand.
// Each one is sized from the lettering it sits in, so it flows inside a line of text like a word.
import { device } from '../input.js';
import { glyphName } from '../prompts.js';

const TAU = 2 * Math.PI;
const FACE = { A: 0, B: 1, X: 2, Y: 3 };
const LETTER = {
  xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT' },
  ps: { LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2' },
  nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR' },
};
const wide = name => name === 'LB' || name === 'RB' || name === 'LT' || name === 'RT' || name === 'VIEW' || name === 'START';
// How much of the line a button takes, in the units of the lettering round it.
export function glyphWidth(ch, size) { return (wide(glyphName(ch)) ? 1.95 : 1.42) * size; }

// The letter on a button is cut in whichever of dark or pale stands out against the button.
function ink(color) {
  const m = /^#([0-9a-f]{6})/i.exec(color);
  if (!m) return '#0a0c0c';
  const n = parseInt(m[1], 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.5 ? '#0a0c0c' : '#fff5dc';
}
function bar(c, x, y, w, h, top, foot) {
  c.beginPath();
  c.moveTo(x + top, y); c.lineTo(x + w - top, y); c.quadraticCurveTo(x + w, y, x + w, y + top);
  c.lineTo(x + w, y + h - foot); c.quadraticCurveTo(x + w, y + h, x + w - foot, y + h);
  c.lineTo(x + foot, y + h); c.quadraticCurveTo(x, y + h, x, y + h - foot);
  c.lineTo(x, y + top); c.quadraticCurveTo(x, y, x + top, y); c.closePath();
}
function bar2(c, x, y, w, h, r) {                            // a second bar in the same path as the first
  c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function letter(c, str, x, y, px, color) {
  const font = c.font, align = c.textAlign, spacing = c.letterSpacing;
  c.letterSpacing = '0px';
  c.font = '700 ' + px + 'px "Helvetica Neue", Helvetica, Arial, sans-serif'; c.textAlign = 'center';
  c.fillStyle = color; c.fillText(str, x, y + px * .04);
  c.font = font; c.textAlign = align; c.letterSpacing = spacing;
}
function wedge(c, x, y, dx, dy, s) {                         // a small arrowhead pointing along (dx, dy)
  c.beginPath(); c.moveTo(x + dx * s, y + dy * s);
  c.lineTo(x - dx * s * .5 - dy * s * .8, y - dy * s * .5 + dx * s * .8);
  c.lineTo(x - dx * s * .5 + dy * s * .8, y - dy * s * .5 - dx * s * .8); c.closePath(); c.fill();
}

// Draw one button with its left edge at x and its middle on y. edge: a dark rim, for pale buttons over the street.
export function drawGlyph(c, ch, x, y, size, color, edge = false) {
  const name = glyphName(ch), w = glyphWidth(ch, size), cx = x + w / 2, cut = ink(color), style = LETTER[device.style] ? device.style : 'xbox';
  const rim = () => { if (edge) { c.strokeStyle = 'rgba(10,12,12,0.62)'; c.lineWidth = 2.4; c.stroke(); } c.fillStyle = color; c.fill(); };
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (ICONS[name]) {
    // A touch button: the same picture that is under the thumb, on a disc. The stick and the drag are drawn bare.
    const r = .7 * size, bare = name === 'TS' || name === 'TRUN' || name === 'TLOOK';
    if (bare) { if (edge) drawIcon(c, name, cx, y, r * 1.2, 'rgba(10,12,12,0.62)', 2.4); return drawIcon(c, name, cx, y, r * 1.2, color); }
    c.beginPath(); c.arc(cx, y, r, 0, TAU); rim();
    return drawIcon(c, name, cx, y, r, cut, 0, color);
  }
  if (name in FACE) {
    const r = .64 * size;
    c.beginPath(); c.arc(cx, y, r, 0, TAU); rim();
    if (style !== 'ps') return letter(c, LETTER[style][name], cx, y, size * .86, cut);
    // PlayStation: the four shapes.
    const k = r * .46;
    c.strokeStyle = cut; c.lineWidth = Math.max(1.2, size * .13); c.beginPath();
    if (name === 'A') { c.moveTo(cx - k, y - k); c.lineTo(cx + k, y + k); c.moveTo(cx + k, y - k); c.lineTo(cx - k, y + k); }
    else if (name === 'B') c.arc(cx, y, k * 1.08, 0, TAU);
    else if (name === 'X') c.rect(cx - k, y - k, 2 * k, 2 * k);
    else { c.moveTo(cx, y - k * 1.15); c.lineTo(cx + k * 1.15, y + k * .85); c.lineTo(cx - k * 1.15, y + k * .85); c.closePath(); }
    c.stroke();
  } else if (name === 'LB' || name === 'RB' || name === 'LT' || name === 'RT') {
    // Bumpers are flat bars; triggers are taller, with a rounded crown.
    const trigger = name[1] === 'T', bw = 1.75 * size, bh = (trigger ? 1.3 : 1.02) * size;
    bar(c, cx - bw / 2, y - bh / 2, bw, bh, (trigger ? .55 : .3) * size, .2 * size); rim();
    letter(c, LETTER[style][name], cx, y + (trigger ? size * .04 : 0), size * .7, cut);
  } else if (name === 'VIEW' || name === 'START') {
    const bw = 1.6 * size, bh = .98 * size, u = size * .09;
    bar(c, cx - bw / 2, y - bh / 2, bw, bh, bh / 2, bh / 2); rim();
    c.strokeStyle = c.fillStyle = cut; c.lineWidth = Math.max(1.1, size * .11); c.beginPath();
    if (style === 'nintendo') { c.moveTo(cx - 3 * u, y); c.lineTo(cx + 3 * u, y); if (name === 'START') { c.moveTo(cx, y - 3 * u); c.lineTo(cx, y + 3 * u); } }
    else if (name === 'START') for (const o of [-2.6, 0, 2.6]) { c.moveTo(cx - 3.2 * u, y + o * u); c.lineTo(cx + 3.2 * u, y + o * u); }   // three lines: Menu, Options
    else if (style === 'ps') for (const o of [-2.6, 0, 2.6]) { c.moveTo(cx + o * u, y + 2.4 * u); c.lineTo(cx + o * 1.5 * u, y - 2.4 * u); }   // three rays: Create
    else { c.rect(cx - 3.4 * u, y - 2.6 * u, 4.4 * u, 3.6 * u); c.rect(cx - 1 * u, y - 1 * u, 4.4 * u, 3.6 * u); }                           // two windows: View
    c.stroke();
  } else if (name[0] === 'D') {
    // The cross, faint, with the arm (or arms) to press at full strength.
    const arm = .23 * size, span = .68 * size, alpha = c.globalAlpha, r = .1 * size;
    const cross = () => { bar(c, cx - arm, y - span, 2 * arm, 2 * span, r, r); bar2(c, cx - span, y - arm, 2 * span, 2 * arm, r); };
    if (edge) { cross(); c.strokeStyle = 'rgba(10,12,12,0.62)'; c.lineWidth = 2.4; c.stroke(); }
    c.globalAlpha = alpha * .26; cross(); c.fillStyle = color; c.fill(); c.globalAlpha = alpha;
    const lit = { DU: 'u', DD: 'd', DL: 'l', DR: 'r', DA: 'ulr', DV: 'ud' }[name];
    c.fillStyle = color;
    for (const a of lit) {
      const dx = a === 'l' ? -1 : a === 'r' ? 1 : 0, dy = a === 'u' ? -1 : a === 'd' ? 1 : 0;
      // Only the arm itself, from just off the centre to its tip, so each direction reads apart at HUD size.
      const len = span - arm * .55, x0 = dx < 0 ? cx - span : dx > 0 ? cx + arm * .55 : cx - arm, y0 = dy < 0 ? y - span : dy > 0 ? y + arm * .55 : y - arm;
      bar(c, x0, y0, dx ? len : 2 * arm, dy ? len : 2 * arm, r, r);
      c.fill();
    }
  } else {
    // A stick: a cap inside a ring. Pressed in (L3, R3), the ring is solid and an arrow points down into it.
    const r = .64 * size, click = name[1] === '3';
    c.beginPath(); c.arc(cx, y, r - size * .05, 0, TAU);
    if (edge) { c.strokeStyle = 'rgba(10,12,12,0.62)'; c.lineWidth = size * .1 + 2.4; c.stroke(); }
    c.strokeStyle = color; c.lineWidth = Math.max(1.2, size * .1); c.stroke();
    c.beginPath(); c.arc(cx, y, r * .68, 0, TAU); c.fillStyle = color; c.fill();
    letter(c, name[0], cx, y, size * .62, cut);
    if (click) { c.fillStyle = color; wedge(c, cx, y + r + size * .16, 0, 1, size * .2); }
  }
}

// A rounded box (older phones have no roundRect).
export function rr(c, x, y, w, h, r) {
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
// The pictures on the touch buttons. Each is drawn about (0, 0) in a circle of radius 1, in one colour.
const ICONS = {
  TDODGE(c) { c.beginPath(); for (const x of [-.4, .04]) { c.moveTo(x, -.36); c.lineTo(x + .36, 0); c.lineTo(x, .36); } c.stroke(); },
  // A leap, where the dodge button means one (on a roof): an arc and where it lands.
  TLEAP(c) { c.beginPath(); c.moveTo(-.44, .3); c.quadraticCurveTo(-.05, -.72, .36, .22); c.moveTo(.1, .2); c.lineTo(.38, .26); c.lineTo(.42, -.04); c.stroke(); },
  // A fist, seen from the front: four knuckles over the block of the hand, the thumb across it.
  TSTRIKE(c, w, cut) {
    c.beginPath(); rr(c, -.4, -.16, .8, .56, .14); c.fill();
    c.beginPath(); for (const x of [-.29, -.097, .097, .29]) { c.moveTo(x + .1, -.18); c.arc(x, -.18, .1, 0, TAU); } c.fill();
    if (cut) { c.strokeStyle = cut; c.lineWidth = w * .8; c.beginPath(); c.moveTo(-.4, .1); c.lineTo(.08, .1); c.lineTo(.16, .22); c.stroke(); }
  },
  // A boot, swinging: the shaft, the foot, and the air it moves.
  TKICK(c, w) {
    c.beginPath(); c.moveTo(-.2, -.46); c.lineTo(.1, -.46); c.lineTo(.1, -.02); c.lineTo(.42, .1); c.quadraticCurveTo(.5, .14, .5, .24); c.lineTo(.5, .36); c.lineTo(-.2, .36); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-.52, -.2); c.lineTo(-.36, -.2); c.moveTo(-.56, .04); c.lineTo(-.36, .04); c.moveTo(-.52, .28); c.lineTo(-.36, .28); c.lineWidth = w * .7; c.stroke();
  },
  TUSE(c) { c.beginPath(); c.arc(0, 0, .4, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, .15, 0, TAU); c.fill(); },
  // The dial the whole game is built round: its strokes, and the hand held between two of them.
  TFOCUS(c, w) {
    c.beginPath();
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12, r = i % 3 ? .4 : .3; c.moveTo(Math.sin(a) * .52, -Math.cos(a) * .52); c.lineTo(Math.sin(a) * r, -Math.cos(a) * r); }
    c.lineWidth = w * .62; c.stroke();
    c.beginPath(); c.moveTo(0, .06); c.lineTo(.13, -.3); c.lineWidth = w; c.stroke();
    c.beginPath(); c.arc(0, .06, .07, 0, TAU); c.fill();
  },
  TSHOOT(c) {
    c.beginPath(); c.arc(0, 0, .3, 0, TAU);
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x * .16, y * .16); c.lineTo(x * .5, y * .5); }
    c.stroke();
  },
  // A raised hand, flat: everything stops.
  TSTOP(c, w) {
    c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i + .5) * TAU / 8; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * .48, Math.sin(a) * .48); } c.closePath(); c.stroke();
    c.beginPath(); rr(c, -.26, -.09, .52, .18, .05); c.fill();
  },
  TCREW(c) {
    for (const [x, y] of [[-.32, .04], [.32, .04], [0, -.1]]) {
      c.beginPath(); c.arc(x, y - .2, .11, 0, TAU); c.fill();
      c.beginPath(); rr(c, x - .12, y - .04, .24, .4, .08); c.fill();
    }
  },
  // Tick on the line: a point and the signal coming off it.
  TTICK(c) {
    c.beginPath(); c.arc(-.26, .26, .11, 0, TAU); c.fill();
    c.beginPath(); c.arc(-.26, .26, .36, -1.42, -.15); c.stroke();
    c.beginPath(); c.arc(-.26, .26, .64, -1.42, -.15); c.stroke();
  },
  TMENU(c) { c.beginPath(); for (const y of [-.26, 0, .26]) { c.moveTo(-.36, y); c.lineTo(.36, y); } c.stroke(); },
  TSWAP(c) {
    c.beginPath(); c.moveTo(-.4, -.17); c.lineTo(.36, -.17); c.moveTo(.16, -.36); c.lineTo(.38, -.17); c.lineTo(.16, .02);
    c.moveTo(.4, .2); c.lineTo(-.36, .2); c.moveTo(-.16, .01); c.lineTo(-.38, .2); c.lineTo(-.16, .39); c.stroke();
  },
  TX(c) { c.beginPath(); c.moveTo(-.28, -.28); c.lineTo(.28, .28); c.moveTo(.28, -.28); c.lineTo(-.28, .28); c.stroke(); },
  // The stick: a ring and the cap inside it. Pushed past the ring, it is a run.
  TS(c) { c.beginPath(); c.arc(0, 0, .52, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, .24, 0, TAU); c.fill(); },
  TRUN(c) {
    c.beginPath(); c.arc(0, .14, .42, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, -.26, .2, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-.2, -.56); c.lineTo(0, -.74); c.lineTo(.2, -.56); c.stroke();
  },
  // A fingertip and the two ways it slides.
  TLOOK(c) {
    c.beginPath(); c.arc(0, 0, .17, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-.3, 0); c.lineTo(-.6, 0); c.moveTo(-.46, -.15); c.lineTo(-.62, 0); c.lineTo(-.46, .15);
    c.moveTo(.3, 0); c.lineTo(.6, 0); c.moveTo(.46, -.15); c.lineTo(.62, 0); c.lineTo(.46, .15); c.stroke();
  },
};
export const hasIcon = name => !!ICONS[name];
// One picture, centred on (x, y) inside a circle of radius r. cut: the colour behind it, for lines cut into a solid shape.
export function drawIcon(c, name, x, y, r, color, extra = 0, cut = null) {
  const draw = ICONS[name];
  if (!draw) return;
  const w = Math.max(1.3 / r, .15) + extra / r;
  c.save(); c.translate(x, y); c.scale(r, r);
  c.lineJoin = 'round'; c.lineCap = 'round'; c.lineWidth = w; c.strokeStyle = c.fillStyle = color;
  draw(c, w, cut);
  c.restore();
}

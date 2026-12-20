// Every key hint in the game, for every device, in one table.
// Text anywhere may name an action in braces: 'Dodge with {dodge}'. It is resolved when it is drawn, not when it is
// written, so a line already on screen changes the moment the player picks up the other device.
// On keys {dodge} reads "Space" ({DODGE} reads "SPACE"). On a pad it is one private character per button,
// which src/ui/glyphs.js draws as the button itself, lettered the way that make of pad is.
import { device } from './input.js';

// One character per pad button, in the order of the standard gamepad's buttons (0 to 15), then the two sticks,
// then the D-pad with several arms lit: DA is up, left and right (Tick's three calls), DV is up and down (a list).
const NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'START', 'L3', 'R3', 'DU', 'DD', 'DL', 'DR', 'LS', 'RS', 'DA', 'DV'];
export const GLYPH = Object.fromEntries(NAMES.map((n, i) => [n, String.fromCharCode(0xE000 + i)]));
export const isGlyph = ch => { const k = ch.charCodeAt(0); return k >= 0xE000 && k < 0xE000 + NAMES.length; };
export const hasGlyph = str => /[\uE000-\uE013]/.test(str);
export const glyphName = ch => NAMES[ch.charCodeAt(0) - 0xE000];
const g = GLYPH;

// action: [on keys, on a pad, (on touch, once there is a touch layer; until then it reads as the pad)]
export const PROMPTS = {
  move: ['WASD', g.LS], look: ['Mouse', g.RS], turn: ['← →', g.RS],
  run: ['Shift', g.RT], walk: ['C', g.LS],
  dodge: ['Space', g.A], strike: ['J', g.X], kick: ['K', g.Y], use: ['E', g.B],
  focus: ['Q', g.LT], shoot: ['L', g.RB], stop: ['F', g.LB], fighter: ['G', g.R3 + ' (hold)'],
  ask: ['1 2 3', g.DA], ask1: ['1', g.DU], ask2: ['2', g.DL], ask3: ['3', g.DR], offer: ['4', g.DD],
  tally: ['T', g.VIEW], tick: ['Tab', g.VIEW + ' (hold)'], wren: ['Tab', g.VIEW],
  help: ['H', g.START], loom: ['O', g.Y], resume: ['O', "Tick's " + g.Y], calm: ['V', g.Y], calmhow: ['V', g.Y + ' in the field notes'], wipe: ['X', g.X],
  confirm: ['Enter', g.A], next: ['E', g.A], back: ['Esc', g.B], close: ['H or Esc', g.B],
  page: ['← →', g.LB + g.RB], nav: ['↑ ↓', g.DV], restart: ['R', g.START],
};

const COLUMN = { keys: 0, pad: 1, touch: 2 };
const TOKEN = /\{([A-Za-z0-9]+)\}/g;
const cache = new Map();
let epoch = -1;
// Fill in every {action} for the device in hand. Anything else in braces is left alone.
export function keyed(str) {
  if (typeof str !== 'string' || !str.includes('{')) return str;
  if (epoch !== device.epoch) { epoch = device.epoch; cache.clear(); }
  let out = cache.get(str);
  if (out === undefined) {
    out = str.replace(TOKEN, (all, name) => {
      const row = PROMPTS[name.toLowerCase()];
      if (!row) return all;
      const label = row[COLUMN[device.kind] ?? 0] ?? row[1];
      return device.kind === 'keys' && name === name.toUpperCase() ? label.toUpperCase() : label;
    });
    if (cache.size > 400) cache.clear();
    cache.set(str, out);
  }
  return out;
}
export const onPad = () => device.kind === 'pad';
// Whole sentences that differ by device (how a stick walks is not how a key walks).
export const pick = (keys, pad, touch = pad) => device.kind === 'pad' ? pad : device.kind === 'touch' ? touch : keys;

// What each button is called on each make of pad. A Nintendo pad has the same four letters the other way round.
const SAY = {
  xbox: {},
  ps: { A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', VIEW: 'Create', START: 'Options' },
  nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', VIEW: 'Minus', START: 'Plus' },
};
const XBOX = { VIEW: 'View', START: 'Menu', DU: 'D-pad up', DD: 'D-pad down', DL: 'D-pad left', DR: 'D-pad right', DA: 'D-pad up, left or right', DV: 'D-pad up or down', LS: 'Left stick', RS: 'Right stick' };
export const buttonName = (name, style = device.style) => SAY[style]?.[name] ?? XBOX[name] ?? name;
// The same line with the buttons spelled out, for anywhere that cannot draw them (a page element, a log, a test).
export const spoken = str => { str = keyed(str); return hasGlyph(str) ? str.replace(/[\uE000-\uE013]/g, ch => buttonName(glyphName(ch))) : str; };

// Which lettering a pad wears, from the name the browser gives it.
export function padStyle(id = '') {
  if (/054c|dualshock|dualsense|playstation|ps[345]\b/i.test(id)) return 'ps';
  if (/057e|nintendo|switch|joy-?con/i.test(id)) return 'nintendo';
  return 'xbox';
}

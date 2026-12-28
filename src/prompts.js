// Every key hint in the game, for every device, in one table.
// Text anywhere may name an action in braces: 'Dodge with {dodge}'. It is resolved when it is drawn, not when it is
// written, so a line already on screen changes the moment the player picks up the other device.
// On keys {dodge} reads "Space" ({DODGE} reads "SPACE"). On a pad it is one private character per button,
// which src/ui/glyphs.js draws as the button itself, lettered the way that make of pad is.
import { device } from './input.js';
import { G } from './state.js';
import { Nm, Cap, Up, poss } from './names.js';

// One character per pad button, in the order of the standard gamepad's buttons (0 to 15), then the two sticks,
// then the D-pad with several arms lit: DA is up, left and right, DV is up and down (a list).
// After those, the buttons drawn on a touch screen (src/touch.js): the same picture in a hint as under the thumb.
// Last, DP: the whole D-pad lit, the hack list (1 to 4 tapped, 5 and 6 held left and right).
const NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'START', 'L3', 'R3', 'DU', 'DD', 'DL', 'DR', 'LS', 'RS', 'DA', 'DV',
  'TS', 'TRUN', 'TLOOK', 'TDODGE', 'TSTRIKE', 'TKICK', 'TUSE', 'TFOCUS', 'TSHOOT', 'TSTOP', 'TCREW', 'TTICK', 'TMENU', 'TSWAP', 'TX', 'DP'];
export const GLYPH = Object.fromEntries(NAMES.map((n, i) => [n, String.fromCharCode(0xE000 + i)]));
export const isGlyph = ch => { const k = ch.charCodeAt(0); return k >= 0xE000 && k < 0xE000 + NAMES.length; };
export const hasGlyph = str => /[\uE000-\uE03F]/.test(str);
export const glyphName = ch => NAMES[ch.charCodeAt(0) - 0xE000];
const g = GLYPH;

const OFFER = '\u0001offer\u0001';             // (filled in by keyed: offerWord)
// action: [on keys, on a pad, on a touch screen]. A row with no third entry reads as the pad's on touch.
export const PROMPTS = {
  move: ['WASD', g.LS, g.TS], look: ['Mouse', g.RS, g.TLOOK], turn: ['← →', g.RS, g.TLOOK], zoom: ['Wheel', g.R3, 'Settings › Camera'], centre: ['Wheel', g.R3, 'a camera drag'],      // (glass: no button for either; Batch H stream C)
  // Space is the dodge tapped and the run held (owner, 2026-12-26): {run} names the key, and the words around it say
  // "hold". (Shift, a pad's RT and L3 still run too; on glass the stick past its ring is the run hand's own way.)
  run: ['Space', g.A, g.TRUN], walk: ['C', g.LS, g.TS],
  dodge: ['Space', g.A, g.TDODGE], strike: ['J', g.X, g.TSTRIKE], kick: ['K', g.Y, g.TKICK], use: ['E', g.B, g.TUSE],
  focus: ['Q', g.LT, g.TFOCUS], shoot: ['L', g.RB, g.TSHOOT], stop: ['F', g.LB, g.TSTOP], fighter: ['G', g.R3 + ' (hold)', g.TTICK + ' › Fighters'],
  // The hack list (src/hacks.js ORDER) is one list: Iris asks for hack n ({askn}) with the very key and button Max
  // fires it with ({hackn}). Only the touch column differs (hers unfolds from his button, his are pills on the feed).
  // On a pad: the D-pad's four arms tapped are 1 to 4; held left and right, 5 and 6. Held down, his offer.
  // On glass his call button reads HACKS and the list unfolds from it: hack n is that button, then pill n (Batch I: "Max's
  // button 5" read as the MAX button, which switches to him). His offer is a pill of its own that wears the offer's
  // name (src/touch.js): with one up, a hint names it ("tap DOOR OUT"); with none, "Max's offer" (offerWord below).
  ask: ['1 to 6', g.DP, g.TTICK], ask1: ['1', g.DU, g.TTICK + ' 1'], ask2: ['2', g.DL, g.TTICK + ' 2'], ask3: ['3', g.DR, g.TTICK + ' 3'],
  ask4: ['4', g.DD, g.TTICK + ' 4'], ask5: ['5', g.DL + ' (hold)', g.TTICK + ' 5'], ask6: ['6', g.DR + ' (hold)', g.TTICK + ' 6'],
  offer: ['Y', g.DD + ' (hold)', OFFER],
  tally: ['T', g.VIEW + ' (hold)', g.TMENU + ` › Let ${Nm.control} play`], tick: ['Tab', g.VIEW, g.TSWAP + ' ' + Up.max], wren: ['Tab or Esc', g.B, g.TSWAP],
  help: ['H', g.START, g.TMENU], loom: ['O', g.Y, g.TMENU + ` › ${Cap.scripts}`], resume: ['O', `${poss(Nm.max)} ` + g.Y, g.TMENU + ` › ${Cap.scripts}`],
  calm: ['V', g.Y, 'Settings'], calmhow: ['V', g.Y + ' in the field notes', 'Calm camera in Settings'], wipe: ['X', g.X, 'Wipe'],
  skip: ['Z', g.X, 'Tap'],                         // past pages read before (src/readpages.js; Batch I)
  confirm: ['Enter', g.A, 'Tap'], next: ['E', g.A, 'Tap'], back: ['Esc', g.B, g.TX], close: ['H or Esc', g.B, g.TX],
  page: ['← →', g.LB + g.RB, 'Swipe'], tabs: ['Q E', g.LB + g.RB, 'Tap'], nav: ['↑ ↓', g.DV, 'Tap'], restart: ['R', g.START, 'Tap'], endpage: ['Enter', g.RB, 'Tap'],
  settings: ['S', g.VIEW, 'Settings'],
  camp: ['C', g.Y, g.TCREW],
  map: ['M', g.START + ' (hold)', 'Tap the map'],
  // Argus's street feed (src/hacks.js).
  watch: ['F', g.X, 'Sit down'], scripts: ['E', g.LT, 'Scripts'], pan: ['WASD or mouse', g.LS, g.TS], hackgo: ['Space or click', g.A, 'Tap'],
  hacks: ['1 to 6', g.DP, 'Tap'], hack1: ['1', g.DU, 'Tap'], hack2: ['2', g.DL, 'Tap'], hack3: ['3', g.DR, 'Tap'], hack4: ['4', g.DD, 'Tap'],
  // The escort hacks, held left and right as on her side (the bumpers and A, stepping to the target, still work).
  hack5: ['5', g.DL + ' (hold)', 'Tap'], hack6: ['6', g.DR + ' (hold)', 'Tap'],
  hackcycle: ['Q R', g.LB + g.RB, 'Tap'], feedleave: ['F', g.X, 'Stand up'],
};

const COLUMN = { keys: 0, pad: 1, touch: 2 };
// His offer on glass, as it reads at this moment: the pill's own label while one is up, else what it is.
export function offerWord() {
  const f = G.tick && G.tick.offer;
  return f && G.t < f.until && f.label ? f.label : `${poss(Nm.max)} offer`;
}
// On a phone some things have no button: they are a row in the menu. In a list of controls that is shown as a
// path. In a sentence ("Press {tally}") a path reads badly, so there the whole instruction is said in words.
const WORDS = { tally: `open the menu and choose Let ${Nm.control} play`, tick: `tap ${Up.max}`, wren: 'tap IRIS',
  loom: `open the menu and pause or resume ${poss(Nm.max)} ${Nm.scripts}`, resume: `open the menu and choose Resume ${Nm.scripts}`, fighter: 'tap HACKS and choose Fighters',
  offer: 'tap ' + OFFER, help: 'open the menu' };
const inWords = str => str.replace(/\b([Pp])ress \{([a-z0-9]+)\}/g, (all, p, name) => { const w = WORDS[name]; return w ? (p === 'P' ? w[0].toUpperCase() + w.slice(1) : w) : all; });
const TOKEN = /\{([A-Za-z0-9]+)\}/g;
const cache = new Map();
let epoch = -1;
// Fill in every {action} for the device in hand. Anything else in braces is left alone.
export function keyed(str) {
  if (typeof str !== 'string' || !str.includes('{')) return str;
  if (epoch !== device.epoch) { epoch = device.epoch; cache.clear(); }
  let out = cache.get(str);
  if (out === undefined) {
    const touch = device.kind === 'touch';
    out = (touch ? inWords(str) : str).replace(TOKEN, (all, name) => {
      const row = PROMPTS[name.toLowerCase()];
      if (!row) return all;
      const label = row[COLUMN[device.kind] ?? 0] ?? row[1];
      return device.kind !== 'pad' && name === name.toUpperCase() ? label.toUpperCase() : label;
    });
    if (touch) out = out.replace(/\b([Pp])ress(?= [\uE000-\uE03F])/g, (all, p) => p === 'P' ? 'Tap' : 'tap');     // a button on glass is tapped
    if (cache.size > 400) cache.clear();
    cache.set(str, out);
  }
  return out.includes('\u0001') ? out.replace(/\u0001(offer|OFFER)\u0001/g, (all, w) => w === 'OFFER' ? offerWord().toUpperCase() : offerWord()) : out;
}
export const onPad = () => device.kind === 'pad';
export const onTouch = () => device.kind === 'touch';
// Whole sentences that differ by device (how a stick walks is not how a key walks).
export const pick = (keys, pad, touch = pad) => device.kind === 'pad' ? pad : device.kind === 'touch' ? touch : keys;

// What each button is called on each make of pad. A Nintendo pad has the same four letters the other way round.
const SAY = {
  xbox: {},
  ps: { A: 'Cross', B: 'Circle', X: 'Square', Y: 'Triangle', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', VIEW: 'Create', START: 'Options' },
  nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R', LT: 'ZL', RT: 'ZR', VIEW: 'Minus', START: 'Plus' },
};
const XBOX = { VIEW: 'View', START: 'Menu', DU: 'D-pad up', DD: 'D-pad down', DL: 'D-pad left', DR: 'D-pad right', DA: 'D-pad up, left or right', DV: 'D-pad up or down', DP: 'the D-pad', LS: 'Left stick', RS: 'Right stick',
  TS: 'the stick', TRUN: 'the stick pushed past its ring', TLOOK: 'a drag across the screen', TDODGE: 'the Dodge button', TSTRIKE: 'the Strike button', TKICK: 'the Kick button',
  TUSE: 'the action button', TFOCUS: 'the Focus button', TSHOOT: 'the Shoot button', TSTOP: 'the Stop button', TCREW: 'the Fighters button', TTICK: 'the HACKS button',
  TMENU: 'the \u2261 button', TSWAP: 'the IRIS button', TX: 'the \u2715 button' };
// (On glass: the action button wears the word for what it does, Talk or Open, and the menu and close buttons are icons,
// so a hint describes them; the others are called by the name on their plate, src/touch.js PLATES.)
export const buttonName = (name, style = device.style) => SAY[style]?.[name] ?? XBOX[name] ?? name;
// The same line with the buttons spelled out, for anywhere that cannot draw them (a page element, a log, a test). The
// switch button wears IRIS on his side and MAX on hers ({tick} draws it with its MAX plate): said as it reads.
// Hack n on glass is HACKS, then pill n: said so.
const SWAP_MAX = new RegExp(GLYPH.TSWAP + ' ' + Up.max + '\\b', 'g'), HACK_N = new RegExp(GLYPH.TTICK + ' ([1-6])\\b', 'g');
export const spoken = str => { str = keyed(str); return hasGlyph(str) ? str.replace(SWAP_MAX, `the ${Up.max} button`).replace(HACK_N, 'the HACKS button, then number $1').replace(/[\uE000-\uE03F]/g, ch => buttonName(glyphName(ch))) : str; };

// Which lettering a pad wears, from the name the browser gives it.
export function padStyle(id = '') {
  if (/054c|dualshock|dualsense|playstation|ps[345]\b/i.test(id)) return 'ps';
  if (/057e|nintendo|switch|joy-?con/i.test(id)) return 'nintendo';
  return 'xbox';
}

// The opening's words (src/intro.js): three short lines in Control's voice, the skip hint for each device, and the
// pause menu's row that plays it again. Sparse on purpose: the pictures carry it, and the title's own tagline
// ("Everyone here logged in years ago. / Nobody logged out.") is the last word.
import { Nm } from '../names.js';

// [from, to] in seconds of the opening, who says it, and the line.
export const INTRO_LINES = [
  [2.2, 6.8, Nm.control, 'Good afternoon. It is ten past four.'],
  [16.6, 21.6, Nm.control, 'Stay as long as you like. Everyone does.'],
  [32.6, 36.8, Nm.control, 'Nothing needs to change.'],
];

// Bottom right, small, following the device in hand. Holding skips (a tap only wakes the sound and lights the hint);
// Esc on the keys skips at once.
export const INTRO_SKIP = { keys: 'HOLD ANY KEY TO SKIP', pad: 'HOLD ANY BUTTON TO SKIP', touch: 'HOLD TO SKIP' };

// Pause menu: the row, and its note.
export const INTRO_ROW = ['Watch the opening', 'the City at ten past four, from the start'];

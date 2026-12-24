// Every name and term the player reads, in one place. Change a word here and the whole game says the new one.
// Text everywhere is a template that reads from these tables: `${Nm.control} sent a ${Nm.watcher}`.
//   Nm   as written, mid-sentence      Nm.city    'the City'
//   Cap  at the start of a sentence    Cap.city   'The City'
//   Up   in capitals (HUD, banners)    Up.city    'THE CITY'
// and poss(Nm.max) gives "Max's". Articles that belong to the name ("the City") live here; articles a sentence
// chooses ("a Watcher", "the Watchers") stay in the sentence.
//
// The names before 2026-12-22, kept here so nobody has to dig: Lethe is now Control, Argus is Max, Charon is Ruth,
// the Shades are the Watchers, Elysium is the City, Slack is hack time, "Lethe's attention" is Wanted, the loom and
// its threads of Weft are Max's scripts, and the camp's Returners, Breakers and Keepers are Go back, Break out and
// Stay put. Internal ids never changed (usher, registrar, G.op, kind 'oda', the {tally} {tick} key tokens), and the
// old words still run in a script so saved ones keep working (src/weft.js, src/weft_host.js).

export const Nm = {
  // The cast.
  iris: 'Iris', irisFull: 'Iris Hale',             // the player, "she"
  adrian: 'Adrian', adrianFull: 'Adrian Hale',     // her father
  control: 'Control',                              // the AI that runs the city, "it", no article: "Control is watching"
  max: 'Max',                                      // Iris's operator at the console, "he"
  ruth: 'Ruth',                                    // the camp's mentor, "she"
  watcher: 'Watcher', watchers: 'Watchers',        // Control's enforcers (code: usher)
  warden: 'Warden',                                // the boss (code: registrar)
  // Places.
  city: 'the City', district: 'District 1', hall: 'the Hall',
  // On-screen terms.
  hackTime: 'hack time',                           // Max's one budget (code: G.op.slack)
  wanted: 'wanted',                                // how hard Control is looking for Iris (code: heat)
  power: 'Control power',                          // what each sleeper lends Control (code: compute)
  script: 'script', scripts: 'scripts',            // what Max writes at his console (code: weft threads on the loom)
  console: 'console',
  buttons: 'Buttons',                              // the controls page, named so it never reads as Control
  // The camp's three groups (code: ret, brk, kee), their HUD tags, and a member of each.
  goBack: 'Go back', breakOut: 'Break out', stayPut: 'Stay put',
  tagBack: 'BACK', tagOut: 'OUT', tagStay: 'STAY',
  // The three parts of District 1 (src/civic.js) and the three levels Control can put one of them on.
  west: 'West Side', square: 'Clock Square', east: 'East Side',
  calm: 'Calm', watched: 'Watched', curfew: 'Curfew',
  loudspeaker: 'loudspeaker',                      // how Control talks to a whole street at once
  // How a part of town feels about Control, from glad of its help to looking after each other (src/civic.js mood).
  grateful: 'grateful', obliging: 'obliging', uneasy: 'uneasy', wary: 'wary', stubborn: 'stubborn',
  changeNotice: 'change notice',                   // Max's fourth hack: he rewrites one of Control's notices
  // What keeps a sleeper asleep (code: a.hold comfort / fear / someone / pride), as Iris reads it: "held by fear".
  holdComfort: 'comfort', holdFear: 'fear', holdSomeone: 'love', holdPride: 'pride',
  // The three ways a sleeper's doubt is won, on the conversation's card.
  words: 'words', proof: 'proof', trust: 'trust',
  // Max's escort hacks, after Iris has met him: he takes a woken person off Control's cameras, turns a door near
  // them into a way out, or opens a seam beside them and pulls them both through.
  mask: 'mask', exitDoor: 'door out', seamPull: 'seam pull',
};

// The streets of District 1, on the corner signs (src/city3d.js) and the full map (src/ui/map.js). The six roads that
// run north to south, west to east; then the five that run west to east, north to south. Plain, made-up names.
export const STREETS = {
  ns: ['Kiln Lane', 'Mercer Street', 'Bell Street', 'Clock Street', 'Garner Street', 'Rook Lane'],
  we: ['North Road', 'Market Road', 'Square Road', 'Linden Road', 'South Road'],
};
// The three parks, in the order the city is laid out (src/world.js parks): the east one, the one below the square,
// the south-west one.
export const PARKS = ['Orchard Park', 'Linden Gardens', 'Mill Green'];

// MASK and DOOR OUT with nobody to use them on: one word for Max's feed, the HUD and Iris's refusal (src/hacks.js).
export const NO_TARGET = 'NO TARGET';

export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export const up = s => String(s).toUpperCase();
// "Max's", "Control's", "the Watchers'".
export const poss = s => /s$/.test(s) ? s + "'" : s + "'s";

export const Cap = Object.fromEntries(Object.entries(Nm).map(([k, v]) => [k, cap(v)]));
export const Up = Object.fromEntries(Object.entries(Nm).map(([k, v]) => [k, up(v)]));

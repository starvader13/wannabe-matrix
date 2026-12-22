// Every word of Control's politics (src/civic.js), in one place to read and review: the notices pasted up beside
// each workplace, what the loudspeakers say, what an informer says when Iris asks why, and the small lines around them.
//
// The voice is the velvet glove: kind, reasonable, total. Short lines, plain English. Control never threatens and
// never explains; it has simply arranged things, and it thanks everyone for agreeing. Original writing only.
import { Nm, Cap, Up } from '../names.js';

// The three levels, as the player reads them (src/civic.js keeps five steps inside, but only these words show).
export const LEVEL_WORD = [Nm.calm, Nm.watched, Nm.curfew];

// A notice: a heading in capitals, two short lines, and a small line at the foot. `area` is the part of town's name.
export const NOTICE = {
  calm: area => ({ title: 'GOOD AFTERNOON', lines: ['Take all the time you like.', 'Your place will be kept.'], foot: area }),
  watched: area => ({ title: 'LOOK AFTER ONE ANOTHER', lines: ['Has someone near you been acting oddly?', 'Tell me. I can help them.'], foot: `${area} · ${Up.watched}` }),
  warn: area => ({ title: 'AN EARLY FINISH', lines: [`Everyone in ${area} may go home.`, 'Please be home by ten past four.'], foot: `${area} · ${Up.curfew}` }),
  quiet: area => ({ title: 'A QUIET AFTERNOON', lines: ['Your neighbours are resting at home.', 'There is nothing to see outside.'], foot: `${area} · ${Up.curfew}` }),
  again: area => ({ title: 'BY POPULAR REQUEST', lines: ['A little more time at home.', 'You liked it so much last time.'], foot: `${area} · ${Up.curfew}` }),
  reopen: area => ({ title: 'ALL IS WELL', lines: ['Thank you for your patience.', 'Your usual place is ready again.'], foot: `${area} · ${Up.watched}` }),
  // Under the Warden (stage 5) nothing new is printed; after it falls, the paper is left blank.
  blank: () => ({ title: 'GOOD AFTERNOON', lines: ['', ''], foot: '' }),
};
// The receipt: a line printed under the notice when Control has paid someone for telling it about Iris.
export const RECEIPT = name => ({ head: 'WITH OUR THANKS', line: `${name} told me what they saw.`, paid: 'Lunch paid in full · 3 coins' });

// The loudspeakers. Each is short enough for one subtitle on a phone.
export const SPEAKER = `${Up.control} · ${Up.loudspeaker}`;
export const PA = {
  watched: area => `Has someone in ${area} been acting oddly? They may be finding things hard. Tell me, and I will help.`,
  paid: () => 'Thank you to the neighbour who called. Your lunch is paid for.',
  warn: area => `I have arranged an early finish for ${area}. Please head home. There is no need to ask for leave.`,
  again: area => `You found the last quiet afternoon in ${area} so helpful that I have arranged another.`,
  quiet: () => 'There is no need to come outside to see what happened. I have seen it for you.',
  reopen: area => `Thank you, ${area}. I have put everything back where you like it.`,
};

// Control to Iris herself, at a café it has closed: nobody behind the glass, the order on the counter anyway.
export const KEPT_OPEN = 'I kept the counter open for you, Iris. I know you like to have somewhere to go.';
export const KEPT_OPEN_THINK = 'There was nobody behind the glass. The change was warm.';

// The moment someone is paid, as the feed says it (only when Iris is near enough to have seen the hand go up).
export const PAID_FEED = name => `${name} told ${Nm.control} about you. ${Cap.control} paid them 3 coins.`;
export const PAID_FLOAT = '+3 COINS · THANK YOU';
// The word on an informer's prompt until the episode is over: what Iris can read before she asks.
export const PAID_TAG = eating => (eating ? `eating the lunch ${Nm.control} paid for` : `paid 3 coins by ${Nm.control} for telling it`);

// Why they told, when Iris asks. One per temperament (src/agents.js traitName), so the same person always has the
// same reason. Each is a little sad and entirely reasonable, and fits whatever it was they saw (a climb, a leap, a
// fight or a shot).
export const WHY = {
  greedy: 'I had one coin. Have you ever tried to buy lunch with one coin?',
  kind: 'You looked like you were in trouble. I thought somebody would come and help you.',
  'hot-tempered': 'People do not do what you did. Not here. Somebody had to say something.',
  timid: 'It asked so nicely. I did not want to be the one who saw it and said nothing.',
};
// Iris, after she has heard it.
export const WHY_THINK = 'Three coins. That is what you cost, today.';

// Max, once, when a curfew has emptied a street Iris has just come back to.
export const MAX_QUIET = 'They have stopped looking for you. They have given everybody else the afternoon off.';

// The notes page (src/ui/reference.js): what the line in the corner means, in plain words.
export const NOTES = [
  'The street',
  `Each part of town (${Nm.west}, ${Nm.square}, ${Nm.east}) is ${Nm.calm}, ${Nm.watched} or under ${Nm.curfew}; the small line under ${Nm.wanted} says which. When someone tells ${Nm.control} about you it pays them, and the street is ${Nm.watched}. More trouble there brings a ${Nm.curfew.toLowerCase()}: shops close and everyone goes home for a while. The notice by each workplace says what it has decided, and who it paid.`,
];

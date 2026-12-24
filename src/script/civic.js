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
// The same slip once Iris has talked the informer into taking it back: they gave the coins back too.
export const RECEIPT_BACK = name => ({ head: 'WITH OUR THANKS', line: `${name} has changed their mind.`, paid: 'Lunch returned · 3 coins' });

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
export const KEPT_OPEN = `I kept the counter open for you, ${Nm.iris}. I know you like to have somewhere to go.`;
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

/* ---------- half 2: people push back ---------- */

// How a part of town feels about Control, one plain word after its level on the corner line ("WATCHED · uneasy").
// From -2 (glad of its help: they tell it everything and hurry home) to +2 (they look after each other instead).
export const MOOD_WORD = [Nm.grateful, Nm.obliging, Nm.uneasy, Nm.wary, Nm.stubborn];

// Someone near Iris answers the curfew announcement, in the street's own voice. One of three, by the mood there.
export const REPLY = {
  glad: ["Good. I was wondering how I'd get home.", 'An early finish. It thinks of everything.'],
  quiet: ["Did you hear anything? I didn't hear anything.", "Best not to ask. Let's just go."],
  kind: ["You go on. I'll wait at the door for the others.", "I'm finishing my coffee first. It can wait."],
};
// Someone who saw Iris and chose not to tell (a wary or stubborn street), when she is close enough to hear.
export const REFUSE = ["I didn't see anything.", 'Not my business. Not today.', 'Saw what? I was looking at my shoes.'];
export const REFUSE_FLOAT = 'LOOKS AWAY';
// Someone in a grateful street, telling Control quickly and gladly.
export const EAGER = ["There. I've told it. It always knows what to do.", 'Done. It said thank you. It always says thank you.'];

// The person at risk: a neighbour Iris knows, named on the notice because they were near her. Excused from work, for
// their own good. The notice while it stands, after Iris put her name down instead, and once it has gone through.
export const LEAVE = {
  notice: name => ({ title: 'PAID LEAVE', lines: [`${name} has been excused from work.`, 'Please let them rest at home.'] }),
  signed: name => ({ title: 'A SECOND ACCOUNT', lines: [`${Nm.irisFull} says ${name} did nothing wrong.`, 'Her name has been kept.'] }),
  lost: name => ({ title: 'PAID LEAVE', lines: [`${name} will not be needed today.`, 'Thank you for understanding.'] }),
};
// On their prompt, after what they are doing.
export const AT_RISK_TAG = 'named on the notice';
export const LOST_TAG = 'lost today\u2019s work';
// Someone staying out through a curfew in a stubborn street.
export const LINGER_TAG = 'staying out';
// What they say when Iris comes to them, and what she can do.
export const RISK_HELLO = 'My name is on the notice. Somebody told it I was standing next to you.';
export const SIGN = { label: 'Put my name down instead', note: 'trouble here brings a curfew sooner today', hold: 'Putting your name down' };
export const OTHER = 'Talk about something else';
export const LEAVE_IT = 'Leave it';
export const SIGNED_THANKS = 'You did not have to do that.';
export const SIGNED_CONTROL = `Thank you, ${Nm.iris}. I have put your name in the space you cleared.`;
export const SIGNED_THINK = "It didn't ask who you were. It already knew.";
// At the informer: who they named, and Iris asking them to take it back.
export const NAMED_WHO = name => `It asked who else was there. I said ${name}.`;
export const TAKE_BACK = { label: 'Ask them to take it back', note: 'they give back the 3 coins' };
export const TOOK_BACK = "Fine. I'll tell it I was wrong. There goes lunch.";
// The informer has already spent the three coins: nothing to give back, so no taking it back (Iris can still sign).
export const SPENT = "I can't give it back. I ate it. That's what it was for.";
export const TOOK_BACK_CONTROL = 'People do change their minds. I have made a note of that too.';
// When it goes through: the feed, and the person themselves if Iris asks afterwards.
export const KEPT_FEED = name => `${name} keeps their place at work.`;
export const LOST_FEED = name => `${name} has lost today's work. Nobody spoke up for them.`;
export const LOST_LINES = ['They said I could rest. I did not ask to rest.', 'You were there. So was I.'];
// Max, once, when a neighbour of Iris's is named.
export const MAX_RISK = name => `${name} is on that notice because of you. Talk to them, or to whoever told.`;

// Max's fourth hack (src/hacks.js): he rewrites the notice. The sheet he leaves, and what Control says about it.
export const CORRECTION = (area, foot) => ({ title: 'CORRECTION', lines: ['The afternoon is open again.', 'People asked about going home: 0.'], foot: `${area} · ${foot}`, fix: true });
export const CORRECTED_PA = 'There seems to be a mistake on the notice. I will leave it up. You all look so pleased.';
export const MAX_FIX = ['Found the form. It only had a box for yes. I added one.', 'Notice changed. Watch the street.', 'Rewritten. They will read it before it notices.'];
export const FIX_FROM = 'when a notice goes up';
// Why a notice cannot be changed right now (on the street feed, under the lit notice).
export const FIX_NO = { none: 'no notices now', calm: `nothing to change: ${Nm.calm.toLowerCase()}`, fixed: 'already changed', opening: 'already opening' };
export const FIX_BOUNCE = ['The notice changed before I got there. I got half of it back.', 'Upload bounced: the notice changed'];

// The Hall remembers (src/camp.js talk): a pair at the lamp, once, the first evening they sit there.
export const HALL = {
  // Said the same whichever way Iris got their name off it (her own name, or the informer taking it back).
  stood: [['{name}', 'I remember you outside my work. You got my name off that notice.'], [Nm.ruth, 'She does that. Eat something.']],
  told: [[Nm.ruth, `{name} told ${Nm.control} about you once. Ask what it paid before you decide about them.`], ['{name}', 'Lunch. The first time it was lunch.']],
};
// When someone who once told on the street tells on the camp too (the camp's own rule, src/camp.js inform).
export const TOLD_AGAIN = name => `${Nm.max}: It was ${name}. The same one who told ${Nm.control} about you on the street.`;
// The notes page: mood and what Iris can do about a name on a notice.
export const NOTES_MORE = `Each part of town has a mood, the word after its level: ${Nm.grateful} streets tell ${Nm.control} everything and hurry home; ${Nm.stubborn} ones look away, take their time and stay out. Hurting people makes a street more ${Nm.grateful}; standing up for people makes it more ${Nm.stubborn}. If ${Nm.control} names someone you know on a notice, talk to them or to whoever told. ${Nm.max} can change a notice from his street feed.`;

// The banner when a curfew starts where Iris is (src/civic.js startCurfew): brief, plain.
export const CURFEW_BANNER = { kicker: Up.curfew, title: area => `${area.toUpperCase()} IS UNDER ${Up.curfew}`, text: 'Shops are shutting and everyone is going home until it lifts.' };

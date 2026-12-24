// The six authored sleepers of District 01 (story treatment §5): who they are, what they say, and what each one's
// rescue asks of Iris. Plain data and small helpers only; the conversation is run by src/persuade.js and the street
// side (Tobiah, the arcade, the camera, the camp) by src/rescues.js. Rescues can come in any order, so no line here
// assumes another rescue has happened.
//
// A line is a string (the sleeper speaking) or [speaker, text]. THINK marks one of Iris's own thoughts.
import { Nm } from '../names.js';
export const THINK = 'Iris, thinking';

// Fixed resident slots, so a checkpoint's freed ids ('r1'...'r6') always mean the same people.
export const IDS = ['cass', 'nico', 'ines', 'bas', 'elias', 'mira'];
export const SLOT = { cass: 1, nico: 2, ines: 3, bas: 4, elias: 5, mira: 6 };
// What "freed" counts, everywhere it is shown (the HUD, the objective, the title's checkpoint line): the six named
// sleepers the district hangs on. Anyone else walked out is welcome, and is shown beside it as "others", never in it.
// A short test game (goal under six) counts everyone. list: G.freed, or a checkpoint's freed ids ('r1'...).
const NAMED = new Set(IDS.map(id => 'r' + SLOT[id]));
export function freedSplit(list = [], goal = IDS.length) {
  const named = goal < IDS.length ? list.length : list.filter(r => r && (r.authored || NAMED.has(r.id))).length;
  return { named, others: list.length - named, goal };
}
// "2 of 6 freed", "2 of 6 freed · 1 other". short: "2/6 freed · +1".
export function freedWords(list, goal, short = false) {
  const f = freedSplit(list, goal);
  if (short) return `${f.named}/${f.goal} freed` + (f.others ? ` · +${f.others}` : '');
  return `${f.named} of ${f.goal} freed` + (f.others ? ` · ${f.others} other${f.others > 1 ? 's' : ''}` : '');
}

export const SLEEPERS = {
  cass: {
    name: 'Cass', full: 'Cass Moreau', who: 'your oldest friend', hold: 'someone', trait: 'kind', doubt: 1,
    hello: 'Do I know you? You look like someone who owes me something.',
    think: 'You do. A coffee. From the day it rained.',
    chat: ['Lovely afternoon. I keep thinking I am meant to be meeting someone. Not you, obviously.'],
    noCase: 'she does not remember you',                   // nothing to argue with: Lethe took the memory, not a belief
    coffee: 'That is kind. I do not know why that is kind. Have we… no.',
    sky: 'It never rains here. So why do I remember rain? A bus shelter. Cold. You laughing.',
    marks: { 3: 'You dared me. One afternoon, you said. Iris. You said one.' },
    out: [['Cass', 'You still owe me that coffee.'], [THINK, 'There is no coffee out here.'], ['Cass', 'Then you owe me forever. Good.']],
  },
  nico: {
    early: true,               // says this from the first afternoon
    name: 'Nico', full: 'Nico Brandt', who: 'runs the café', hold: 'comfort', trait: 'greedy', doubt: 1,
    hello: "Second cup's for your father's girl. I pour it at ten past four. Nineteen years, nobody's drunk it.",
    chat: ['Sit, if you like. The cake is fresh. The cake is always fresh.'],
    arg: ['Nothing ever runs out. Who is paying?', 'Paying. Nobody pays. Nobody has paid for anything in years.'],
    miss: ['Do not talk to me about cost. I ran a café out there. Everything cost.'],
    marks: {
      2: 'The milk never sours. I used to lie awake over the milk.',
      3: [['Nico', "He came in after her. He said, 'Let me be here when she comes round the corner.' And it said yes."],
        [THINK, 'Ten past four. That was when you said you would meet him.']],
    },
    out: [['Nico', 'Tell your father the coffee was never any good. It just never ran out.']],
  },
  ines: {
    early: true,
    name: 'Ines', full: 'Ines Calder', who: 'waiting for Tobiah', hold: 'someone', trait: 'kind', doubt: 1,
    hello: 'Tobiah is late. He is always late. Forty-one years, and I have never once minded.',
    chat: ['He likes the bandstand at ten past four. The band never starts. He never minds either.'],
    arg: ['What colour are his eyes?', 'Brown. Going green at the edge, in the sun. I know every fleck of them. Of course I know.'],
    possessed: 'It wore her husband to come for you. She did not even look up.',
    marks: { 3: 'Is he out there? Iris. Look at me. Is he out there?' },
    truth: { label: 'Tell her the truth.', lines: [['Iris', `No. He died six years ago. ${Nm.ruth} was with him.`], ['Ines', 'Then I want to see where. Take me.']] },
    lie: { label: 'Tell her he is waiting outside.', lines: [['Iris', 'He is waiting for you.'], [Nm.control, 'That is what I tell her. Welcome, Iris.']] },
    out: [['Ines', 'Thank you for not doing what it does.']],
    outLie: [['Ines', `You meant it kindly. So did ${Nm.control}.`]],          // at the camp, after Charon has told her
  },
  bas: {
    early: true,
    name: 'Bas', full: 'Bas Quint', who: 'arcade champion', hold: 'pride', trait: 'hot-tempered', doubt: 1,
    hello: 'Bas Quint. Yes, that Bas. Lantern Run, top of the board, top of every board.',
    chat: ['Ask me my best time. Go on. Nobody ever asks, because everybody knows.'],
    arg: ['When did you last lose?', 'Lose? I do not lose. That is sort of my whole thing.'],
    challenge: 'Go on, then. Beat me. Nobody has. In… how long has it been?',
    score: 'NEW HIGH SCORE. For both of you.',
    bored: 'Forget it. Nobody beats me anyway. Nobody ever turns up.',          // he waited at the arcade, and she never came
    boredIris: 'Bas got tired of waiting at the arcade. Find him and ask again.',
    scored: "That is not how a score works. One of us loses. That is the entire point of a score.",
    marks: { 3: 'I have never lost. I have never won either, have I? It just says so.' },
    out: [['Bas', 'No scoreboard out here.'], ['Iris', 'No.'], ['Bas', 'Then nobody is winning.'], ['Iris', 'Nobody is losing either.'], ['Bas', '…I\'ll take it.']],
  },
  elias: {
    name: 'Elias', full: 'Elias Thorne', who: 'stonemason · pulled out once', hold: 'pride', trait: 'hot-tempered', doubt: 0,
    hello: 'I know what you are. I have met your sort. She dragged me out by the wire.',
    chat: ['I trusted the last one.'],
    miss: ['You think I have not heard it? I heard it lying on a concrete floor with my teeth chattering.'],
    capNote: 'only your word will do',
    patience: 4, missCost: 2, worse: { comfort: 3, fear: 3 },   // he runs out twice as fast, and comfort or fear only make it worse
    marks: {
      1: 'The woman by the lamp. Is she still out there? Does she still say \'only an afternoon\'?',
      2: 'I am not afraid of the cold. I am afraid of being taken. There is a difference. She never saw it.',
    },
    promise: { label: 'Promise him the door back in, if he wants it.',
      lines: [['Iris', 'Come out. If you hate it, I will walk you back to your cot myself.'], ['Elias', 'Your word. Not hers. Yours. …All right. I want to tell her to her face.']] },
    camp: [['Elias', 'You could have asked.'], [Nm.ruth, 'Yes.'], ['Elias', 'Well. She asked.']],
  },
  mira: {
    early: true,
    name: 'Mira', full: 'Mira Sato', who: 'keeps to the walls', hold: 'fear', trait: 'timid', doubt: 0,
    hello: 'Keep your voice down. There is a baby crying somewhere. There is always a baby crying somewhere.',
    think: `There is no baby in ${Nm.city}. You have looked.`,
    chat: ['Can you hear it? No. Nobody ever can.'],
    capNote: 'it is not your voice she needs',
    walk: 'Only if we keep to the wall. And you keep talking.',
    before: 'That is my mother. Do not say anything clever. Get her under a camera.',
    // Through the camera's speaker. Each of Argus's pages is a mark; Iris on her own can add at most one.
    camera: [[Nm.max, 'Hello. You do not know my voice. It got lower.', 1], ['Mira', 'Who is that? Where is that coming from?'],
      [Nm.max, `Eighteen. Third row. You held me for one night. It was a good night, ${Nm.ruth} says. I would not know.`, 1],
      ['Mira', 'I left you in the dark.'], [Nm.max, 'I have got a lamp now. Come and see it.', 1]],
    out: [['Mira', 'Is he tall?'], ['Iris', 'He talks with his hands.'], ['Mira', '…So did my father.']],
    after: 'She is at the lamp. She is just… there. Give me a minute, Iris.',
  },
};

// Argus, when a line goes quiet for good. Cot numbers count from 1, along the rows.
export const silentLine = n => `Line's gone quiet on cot ${n}. That was a person, Iris.`;
// What Iris sees when one of the six is knocked down: a name cannot be disconnected, only dazed.
export const knockedLine = name => `${name} is down, dazed. ${Nm.control} will not let go of a name that easily.`;

// The objective, naming whoever is still asleep.
export function stillAsleep(names) { return names.length ? `Still asleep: ${names.join(', ')}` : ''; }

// [speaker, text] pages from a mix of plain lines and pairs.
export function pagesOf(who, list) {
  const out = [];
  for (const l of [].concat(list)) {
    if (l == null || l === '') continue;
    if (Array.isArray(l) && Array.isArray(l[0])) out.push(...pagesOf(who, l));
    else out.push(Array.isArray(l) ? [l[0], l[1]] : [who, l]);
  }
  return out;
}

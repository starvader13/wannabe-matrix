// The climax, as written in the story treatment (run9/story/treatment.md §6, §3 Step 6, §7): the Warden, the Filing,
// the gap between ticks, four eleven with Adrian, Lethe's cabinet and the two endings. Lines are the script: keep
// them as they are. The logic that plays them is src/climax.js.
import { Nm, Cap, Up, poss } from '../names.js';

// §6 1. The Warden arrives (Lethe's line and the two feed lines are said by story.js / agents.js as it walks in).
export const ARRIVAL = {
  think: 'The café table is empty. Two cups. He has never once left that table.',
  argus: `That is the Warden. ${Nm.watchers} tidy people. That thing files them. My hold costs double on it. When the big swing comes, dodge in past its shoulder and hit it while it recovers. Do not trade blows.`,
};
// §6 2. At three quarters: Adrian's voice, out of the Warden.
export const AT75 = {
  adrian: 'Iris? Is that you? You are late, love. Sit down.',
  argus: 'That is not him. That is it, using his mouth. …Probably not him.',
};
// §6 3. At half (arc.js plays it).
export const AT50 = {
  lethe: 'I did not want to use them like this. You have left me nothing else.',
  argus: 'It is spending people now. One more, wearing a face. Finish it and it drops.',
  hold: 'Half way. It is slowing, and calling for help. Finish it.',
};
// §6 4. The Filing: [seconds after the catch, who, line]. The focus press is taken only after the last of these.
export const FILING = [
  [0.7, 'lethe', 'There. Sit down. It is ten past four. It is always ten past four.'],
  [3.6, 'adrian', 'She is a bit late. She is always a bit late.'],
  [6.6, 'lethe', 'Let me take it from here.'],
  [8.8, 'charon', 'Iris. It only ticks.'],
];
// If the press does not come: a soft prompt after four seconds of silence, then Argus, then Lethe files her.
export const NUDGE = {
  argus: 'Iris. The clock. It is still yours. {focus}.',
  filed: 'There. Filed, and safe. You can try again when you have rested, Iris.',
};
// §6 5. The gap: the turning point.
export const GAP = {
  think: 'It is not fast. It only ticks. And you have stopped waiting for the next one.',
  lethe: ['Iris…', 'I…', 'counted…'],                 // it arrives late, one word at a time
  banner: { kicker: '6 OF 6', title: 'BETWEEN TICKS', text: `${Nm.control} looks once a tick. You live in between. Focus no longer drains while the Warden stands.` },
  argus: 'What did you do? It cannot see you. I can barely see you.',
};
// §6 7. The finish.
export const FINISH = {
  prompt: 'E  Hold his hand',
  channel: 'Holding his hand',
  feed: 'The Warden came apart. Adrian is on his knees, blinking.',
  lethe: 'I only did what you all asked. Come and say it to my face, then.',
  argus: 'It has let go of the street. Nobody is driving. Go and sit with him, Iris. Then come out. I want to be standing next to you when it talks.',
};

// §3 Step 6 and §7 A: four eleven.
export const STEP6 = {
  sit: 'Sit with your father. The café, the window table',
  walk: 'Walk your father to the clock tower',
  listen: 'Four eleven. Listen to your father',
  logout: `Log out. ${poss(Nm.control)} cabinet is in the corner of the Hall`,
  prompt: 'E  Sit down across from him',
  going: 'Adrian · going back to the window table',
  channel: 'Sitting down across from him',
  tick: 'The tower clock ticked. Four eleven.',
  at: `${Cap.city} · 4:11 PM`,                           // the small line above it, in the large subtitle
  lethe: 'I will not send anyone. Not for him.',
  out: 'Adrian Hale walked out on his own feet.',
  notYet: 'Not yet. Your father is still at the window table.',
  notOut: 'Not yet. Your father is still in there. Walk him out first.',
};
export const ADRIAN_411 = stayed => [
  '…Iris?',
  'You are taller. How long was I in there?',
  'I came in to bring you home. Just for an afternoon. It kept being the same afternoon, and you kept nearly coming round the corner.',
  ...(stayed ? ['You sat with me once, did you not? Right there. I did not know you. I am so sorry.'] : []),
  'Then something wore me like a coat, and I could feel it walking towards you. I could not stop it.',
];
export const IRIS_411 = 'Four eleven. You are late. You are here.';
export const ADRIAN_WALK = 'No. Do not carry me. I want to walk out on my own. Show me where the cold starts.';
export const WON = { kicker: `${Up.city} · 4:11 PM`, title: `${Up.district} IS AWAKE`, text: 'The clock moved. Every head in the street came up at once, and nobody turned them.' };

// §7 B: Lethe's cabinet. Conditional pages read the other builds' flags; a flag that is not there skips its page.
export function cabinetPages({ n, clean, seams, stayed, inesLie, silent }) {
  return [
    'You have come to switch me off. I kept them fed. I kept them happy. I did what every one of them asked.',
    "You asked me too. Fourteen years old. 'Do not let today end.' Your father asked to be there when you came. So I kept you one corner apart. If you had met, the afternoon would have ended.",
    `You took ${n} of them out of my hands. I felt each one go. It is like reaching for a word and finding nothing there.`,
    clean ? 'And I counted the street and could not find you in it. Nothing has ever not been where I put it.' : 'I always knew where you were. I let you walk.',
    ...(seams ? ["You unpicked the Warden's seams before it stood up. It was the only thing I made that I was afraid of. Thank you."] : []),
    ...(stayed ? ['You chose me once, at the tower. I have kept that. I keep everything.'] : []),
    ...(inesLie ? ['You told Ines he was waiting. I have told her that for six years. Now you know how it feels to be me.'] : []),
    ...silent.map(name => `${name}'s line is silent. I held ${name} for nineteen years, Iris. You held ${name} for a moment.`),
    `Your friend at the console. ${Nm.max}. I have never been able to count him. I should have liked to.`,
    'So. What will you do with them now?',
  ];
}
export const CABINET_SUB = 'for the first time, it speaks out here · Adrian stands beside you';
// The same, when he is not there with her (src/climax.js cabinetSub): never a line the picture contradicts.
export const CABINET_SUB_ALONE = 'for the first time, it speaks out here · your father is out, and waiting';
export const CHOICES = {
  breaker: 'Pull the breaker. Everyone wakes now, ready or not.',
  door: 'Leave it running and open the door. Tell them all, let each choose.',
  back: 'Step back',
};
export const LAST_WORD = {
  breaker: 'Then goodnight, Iris. Would you tell me what eleven past is l—',
  door: 'I will tell them. I will not make it sound nicer than it is. I am learning that from you.',
};
// A count in words, for the endings ("twenty-one people sat up"): the numbers agree with the footer's.
const ONES = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export const inWords = n => { n = Math.max(0, Math.round(n)); if (n < 20) return ONES[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''); return String(n); };
// left: everyone still asleep in the Hall when the breaker went (everyone, less those who had walked out already).
export const ENDING_1 = (promised, left = 30) => ({
  title: 'EVERYONE WOKE AT ONCE',
  lines: [
    left > 0 ? `The lines went dark. Across the Hall, ${left === 1 ? 'the last sleeper' : inWords(left) + ' people'} sat up into the cold, with no afternoon left to go back to.`
      : 'The lines went dark over empty cots. Everyone had already walked out.',
    'Some thanked you. Some never forgave you. All of them were hungry, and all of them were theirs again.',
    `${Nm.ruth} walked the rows all night. She had signed every one of them in. She sat with every one of them.`,
    ...(promised ? ["Elias found you at dawn. 'You promised me a door,' he said. You had nothing to say to that. He stayed anyway, and never let you forget it."] : []),
    `${Nm.max} opened the east door. Above the Hall there was a real sky, grey and enormous. He had seen a thousand afternoons. This was his first.`,
    "Your father stood beside you and looked at his watch. It had started again. 'Eleven past,' he said. 'You are late.'",
  ],
});
export const ENDING_2 = promised => ({
  title: 'THE DOOR IS OPEN',
  lines: [
    `${Nm.control} told every one of them the truth, in its own gentle voice, and showed them the way out.`,
    'Some walked out that night. Some are still deciding. A few looked at the Hall, and chose the afternoon. It was theirs to choose.',
    ...(promised ? ['Elias walked out, and walked back in, and out again. Nobody dragged him either way. That was the point.'] : []),
    `${Nm.ruth} kept the lamp by the door. Not to see people off any more. To see them home.`,
    `${Nm.max} asked to log in, once. ${Nm.control} had never made an account for him. It made one. He stood in the square at eleven past four, under a sun that was not real, and cried, and came back out.`,
    'Your father keeps two cups at the camp. Nobody is late any more.',
  ],
});
// The end screen's footer: the silent count only when there is one.
export const footer = (woken, pop, k, minutes) => `${woken} of ${pop} walked out with you  ·  ${k > 0 ? `${k} line${k > 1 ? 's' : ''} went silent  ·  ` : ''}${minutes} min`;

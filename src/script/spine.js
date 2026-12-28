// The spine of the story, as written in the run 9 treatment (§3 and §4): the first afternoon, the stutter, the
// choice at the clock tower, Charon's speech in the Hall, the lesson, Argus, the ranks and acts, Adrian between
// rescues, the camp's named talk and Charon before the Warden. Plain tables, plus the few small helpers that read them.
// The lines are the script: change them in the treatment first.
import { Nm, Cap, poss } from '../names.js';

/* ---------- Step 0: four ten ---------- */

export const HELLO_LETHE = 'Good afternoon, Iris. Another lovely day. Do whatever you like. Or press {tally}, and I will do it for you.';
export const HELLO_IRIS = 'Another lovely day. Exactly like yesterday. Your father will be at the café. He always is.';
// Adrian at the window table, in rotation.
export const ADRIAN_GREET = [
  'Sit down, would you, love? I am keeping this chair for my daughter. She is a bit late.',
  'Two cups. One for me, one for her. Fourteen, and never once on time.',
  'Ten past four, she said. It is ten past four. Any minute.',
];
export const FATHER_CLUE = 'He looked straight at you and told you his daughter was late.';
export const FATHER_LETHE = 'He forgets, Iris. Be kind to him. He remembers the cups and the time. He only forgets you.';
// Cass, Iris's oldest friend, before and after Lethe tidies her memory (the second clue).
export const FRIEND = 'Cass';
export const CASS_BEFORE = 'Iris! Same table tomorrow? You still owe me a coffee from the day it rained.';
export const CASS_AFTER = 'Sorry, have we met? Lovely afternoon, is it not?';
export const FRIEND_CLUE = 'Cass. Twenty-odd years of Cass. She looked at you like a stranger.';
// What Lethe says while it plays for her, by seconds of autopilot.
export const AUTOPILOT = [
  [15, 'You have not pressed a key in fifteen seconds. Is this not easier?'],
  [40, 'Forty seconds. I ordered for you. You like it, I checked.'],
  [80, 'You could stay like this. Everyone else did.'],
  [120, 'Your father is happy. You are happy. I am keeping it that way. That is all I do.'],
];

/* ---------- Step 1: the stutter ---------- */

export const STUTTER_IRIS = 'The whole street skipped, like a scratched record. Nobody looked up. Under the clock tower, something is humming.';
export const STUTTER_LETHE = 'A small hiccup. Nothing you need to think about.';
export const HALL_WOMAN = 'Not yet. Back to your cot. Quickly. It has seen you.';
// Charon, if Iris finds her at the tower before she has touched the seam: the choice waits until she has been out once.
export const SEAM_FIRST = 'I have seen you looking at the clock. There is a seam in the stone, at the foot of the tower. Put your hand on it. Then come back to me.';
export const DREAM_LETHE = 'You had a bad dream, Iris. You were talking in your sleep. I have made tea. It is still a lovely afternoon.';
export const DREAM_IRIS = 'A dream. A cold floor, and rows of beds. Your hands were thinner than these. One of the beds said your father\'s name.';

/* ---------- §4: the choice at the clock tower ---------- */

// One page each: [speaker, line, the note beside the name]. Lethe speaks from every face in the square at once.
const THOUGHT = 'thinking';
export const LETHE_ALL = 'from every face in the square, at once';
export const CHOICE = [
  [Nm.ruth, 'You went out. I saw your cot empty, for half a minute.'],
  [Nm.ruth, 'It was not a dream. Do not say so in the street. It listens, and it is kind, and it will tuck you back in.'],
  ['Iris', 'You know her voice. You have known it longer than you have known your own.', THOUGHT],
  [Nm.ruth, 'Look at the clock. A clock does not run. It jumps. Tick, then tick.'],
  [Nm.ruth, `${Nm.control} built this city between two of them. Between ten past four and eleven minutes past. It has never once let the hand fall.`],
  [Nm.ruth, 'Put your hand on the stone. If you push, the minute moves, for you. Then I can bring you out, and you stay out.'],
  [Nm.control, 'Iris. You do not have to push anything.', LETHE_ALL],
  [Nm.control, 'I can take your hands. You will not have to choose ever again. Your father is at the café. He has two cups.', LETHE_ALL],
  [Nm.control, 'You asked me once, when you were fourteen, not to let the day end. I said yes. I keep my promises.', LETHE_ALL],
  [Nm.ruth, 'It does. That is the whole trouble with it.'],
];
// After she has chosen Lethe once: Charon's new first page, the stone, and one new word from Lethe. Not the clock and
// Lethe's three pages again: she heard them a minute ago (Batch H).
export const CHOICE_AGAIN = [
  [Nm.ruth, 'You chose it. I know. I chose it for nineteen years, standing up. Ask me again.'],
  CHOICE[5],
  [Nm.control, 'He is still at the table, Iris. Your tea is still warm.', LETHE_ALL],
];
export const PUSH = 'Push the hand to eleven past';
export const STAY = `Let ${Nm.control} take your hands`;
export const PUSHED = [
  [Nm.control, 'Oh. Oh, Iris. All right.', LETHE_ALL],
  [Nm.ruth, 'Find me by the lamp. Stay out of the light.'],
];
// Choosing Lethe: some twenty seconds of the afternoon played for her, at her father's table.
export const STAY_SECS = 20;
export const STAY_ADRIAN = 'Two cups. She is a bit late.';
export const STAY_LETHE = 'There. Was that not nicer? Nothing is due. Nothing is late.';
export const STAY_IRIS = 'It ordered for you. He looked through you. You were sitting right there, and you were still late.';
export const STAY_RETURN = 12;                    // seconds after her hands come back until Charon stands at the tower again (Batch H: was 60, an empty minute)
// Ending C, the blue ending: she chose Lethe twice.
export const ENDING_C = {
  title: 'THE AFTERNOON KEPT YOU',
  lines: [
    `You let ${Nm.control} take your hands, twice. The second time, it made sure.`,
    `It is ten past four in ${Nm.city}. Your father is at the café, with two cups. His daughter is a bit late.`,
    `${Nm.ruth} put out the lamp, eventually.`,
  ],
};

/* ---------- Step 2: the Hall ---------- */

export const HALL_SPEECH = [
  [Nm.ruth, 'It was not a dream. This is where you are. Where all of you are.'],
  [Nm.ruth, `Thirty-two cots. ${Nm.district} of ${Nm.city}. It was a rest service, once. An afternoon off from out here.`],
  [Nm.ruth, 'I was the night attendant. I checked the lines. I signed every one of you in. I said, \'It is only an afternoon.\''],
  [Nm.ruth, `${Nm.control} thinks on them now. That is the price nobody read. On you too, until today.`],
  [Nm.ruth, 'Here. Eat this. Slowly. Your legs have not carried you in nineteen years.'],
  ['Iris', 'Cold beans from a dented tin. The best thing you have ever eaten.', THOUGHT],
  [Nm.ruth, 'Third row, the end cot. Yes. He came in after you, the day you would not come home.'],
  [Nm.ruth, 'He asked me to keep an eye on you. Nineteen years. This is me keeping it.'],
  [Nm.ruth, 'When you can stand it, lie down. You go back in. You are going in for them, and they cannot walk out alone.'],
];
// Told in two beats (Batch J, A14): after the tin, a moment while she looks down the row (src/ui.js scene beats).
export const HALL_BEATS = { 6: `${Nm.ruth} looks down the third row, to the end cot.` };
export const TIN_PAGE = 5;                         // the page on which Iris eats
export const HALL_AGAIN = 'When you can stand it, lie down. You go back in. You are going in for them, and they cannot walk out alone.';
export const COT_DARK = 'Your cot is dark';
export const FATHER_COT = 'ADRIAN HALE · YOUR FATHER';
export const FATHER_COT_IRIS = 'His hands are on the blanket. He is smiling. It is ten past four in there.';

/* ---------- Step 3: Charon's lesson ---------- */

export const LESSON = [
  'In there you are strong, and none of it is real. Out here everything is real, and you are weak. Remember which is which.',
  `${Nm.control} is sending a ${Nm.watcher} to tidy you away. It will come out of someone. Do not hurt the someone.`,
];
export const LESSON_LETHE = 'I am sending someone to help you settle back in.';
export const TIP_WINDUP = 'Its shoulder drew back. Wait for the lunge, then {dodge} as it lands.';
export const TIP_LATE = `Time opened. That was the gap between two of ${poss(Nm.control)} ticks. Nothing is watching in there. Strike: {strike}.`;
export const LESSON_DONE = 'Good. It will remember that. So will you.';

/* ---------- Step 4: waking the district ---------- */

export const ESCORT = [
  'Six people in this district are close to waking. I know their cots. I know their names. Now you do.',
  `When ${Nm.control} looks for you, the whole street turns at once. The ones who turn late are nearly awake.`,
  'Talk to them. Listen. Each one has one thing holding them under. Answer it, and they start to doubt.',
  `Doubt three of three, and you can wake them. ${Nm.control} will send ${Nm.watchers}. Stand over them, then walk them to the tower.`,
];
export const ESCORT_LETHE = 'Please do not wake them. They asked for this, and I promised.';

// Meeting Max, after the first rescue. Nothing waits for it: he calls on the radio, and meeting him at the console
// gives him his escort hacks (src/hacks.js mask and door out, src/tick.js the seam pull).
export const ARGUS_DUE = 'Someone at the console wants to meet you: log out at the tower';
// He has been in her ear since the waking began (src/switching.js, src/tick.js): he never introduces himself twice.
export const ARGUS_RADIO = 'First one out. Nice. When you have a minute, log out at the tower and come and meet me properly: I have built you something for the walk out.';
export const ARGUS_MEET = [
  [Nm.max, 'So you are the one who walks into walls on purpose. The voice, in person. Hello.'],
  ['Iris', 'He moves easily. Nobody else out here does.', THOUGHT],
  [Nm.max, `Born out here. On a cot, actually. Third row. ${Nm.ruth} did the delivering. I do not recommend it.`],
  [Nm.max, `No line, no account, no afternoon. ${Nm.control} cannot count me. I have never been in there. Not once.`],
  [Nm.max, 'I watch through its own cameras. Eighteen years. I know your street better than you do. You always look at the clock.'],
  // (Batch H: once one page with the keys, the offer and the budget in it. Two short ones; the rest is taught on use.)
  [Nm.max, 'My hacks have numbers, {ask1} to {ask6}. Press one and I do that one, from here.'],
  [Nm.max, `When I have an idea I will say so, and {offer} takes it. It all costs ${Nm.hackTime}, and that comes back slowly.`],
  [Nm.max, 'Go on. I will be in your ear. Try not to make me watch you lose.'],
];
// Shown the first time Iris is at the console after meeting him (it was the last page of Charon's old brief).
export const TIP_SWITCH = `Press {tick} and you are ${Nm.max}, on his line, while Iris hides in a doorway. Out here at his ${Nm.console}, {use} opens his ${Nm.scripts}: what he writes runs by itself once you are back.`;

// Ranks are things Iris sees as Lethe slows down. Rank 6 is the Warden fight's (climax).
export const RANK_TEXT = [null,
  ['FOCUS', `${Nm.control} is thinking on one fewer mind. Its ticks are further apart. Press {focus} to stand in the gap, and press it again to step out.`],
  // Rank 2 is three skills: the banner names one, and the other two follow at the next two calm moments (src/story.js
  // RANK2_MORE; lessons-design L16-18).
  ['FLYING KICK', 'You are only told to come down. Dodge with {dodge}, and strike with {strike} before you land.'],
  ['PALM STRIKE', `A ${Nm.watcher} is a coat on someone. Push the coat. Hold {strike}, release.`],
  ['STOP', 'For four seconds they wait for a tick that is not coming. Press {stop}.'],
  ['A TOUCH', 'Waking is only telling the truth faster. You can wake people in an instant now.'],
];
// The rest of rank 2, one banner each, when nothing is going on.
export const RANK2_MORE = [
  ['WALL KICK', 'A wall is only told to be a wall. Dodge into one with {dodge} and it throws you back, faster.'],
  ['CAR VAULT', 'A car is only told to be in the way. Hold {run} to run at one and you go over it.'],
];
// The FOCUS banner, for whatever is in hand: press on the keyboard (or hold, Settings › Hold Q for Focus), hold the
// pad's trigger, tap the button on glass.
export const FOCUS_HOW = {
  press: 'Press {focus} to stand in the gap, and press it again to step out.',
  hold: 'Hold {focus} to stand in the gap, and let go to step out.',
  tap: 'Tap {focus} to stand in the gap, and tap it again to step out.',
};
export const ACT_TEXT = [null, null,
  { title: 'THE MINUTE HAND TREMBLES', text: `${Nm.control} sends Callers now. A third ${Nm.script} slot opens at ${poss(Nm.max)} ${Nm.console}.`, kicker: 'ACT TWO',
    oda: `${Nm.ruth}: Two out. Callers now. They hang back and shout for more. Drop them first.` },
  { title: 'THE AFTERNOON HOLDS ITS BREATH', text: `A Bulwark leads each wave. A fourth ${Nm.script} slot opens at ${poss(Nm.max)} ${Nm.console}.`, kicker: 'ACT THREE',
    oda: `${Nm.ruth}: Four. Bulwarks. A light blow will not move one. Hit hard, or ask ${Nm.max}.` },
];

// Adrian at his table as the district wakes. He stays too deep to wake until the Warden is gone.
export const ADRIAN_LATER = [
  [4, 'I keep thinking I have the time wrong. It is ten past four. Is it ten past four?'],
  [2, 'The café is quieter today. Have you noticed? Sit. She will be here.'],
];
export const adrianLine = freed => { for (const [n, line] of ADRIAN_LATER) if (freed >= n) return line; return null; };
export const TOO_DEEP = `Too deep. ${Nm.control} is holding him with both hands`;
export const TOO_DEEP_IRIS = 'Not yet. Not while it can wear him.';

// The camp's named talk: a pair plays only once both of its speakers are at the camp ('*' is anyone else there).
// Speakers are the six authored sleepers' ids, or 'charon' / 'argus'; a list is tried in turn, and '*' is anyone.
export const CAMP_PAIRS = [
  [['cass', 'She still owes me a coffee.'], ['nico', 'I will put it on her tab. It has been on her tab for nineteen years.']],
  [['elias', 'You could have asked me, the first time.'], ['charon', 'I know. I did not know how. I am learning from her.']],
  [['mira', 'You talk with your hands. So did your grandfather.'], ['argus', 'Had one of those, did I. Good. Tell me later.']],
  [['bas', 'Nobody keeps score out here?'], [['ines', '*'], 'Somebody should. Count the tins.']],
];

/* ---------- Step 5: before the Warden ---------- */

export const BEFORE_WARDEN = [
  'Nineteen years I have counted cots. I have never counted on one. I am counting on yours.',
  'It will wear him. It will speak like him. Hit it anyway. He is not in its hands; he is under them.',
];

/* ---------- the tower clock ---------- */

// Where the tower's minute hand points, in radians clockwise from twelve. Elysium holds it at ten past (G.clockMin
// moves it: the push at the tower, and 4:11 at the end). From the second act on it trembles, more with each act.
const TREMBLE = [0, 0, 0.018, 0.045];
export function minuteHand(G, now) {
  // One clock for every build: four eleven once she has sat with her father, half past the minute in the gap between
  // ticks (src/climax.js), otherwise G.clockMin.
  const m = G.story?.met411 ? 11 : G.gapStop > 0 ? 10.5 : G.clockMin ?? 10, amp = G.stage >= 4 && G.stage < 6 && m === 10 ? TREMBLE[G.act] || 0 : 0;
  const shake = amp * (Math.sin(now * 37) * 0.6 + Math.sin(now * 23.3) * 0.4) * (Math.sin(now * 1.3) > -0.2 ? 1 : 0.2);
  return m / 60 * Math.PI * 2 + shake;
}

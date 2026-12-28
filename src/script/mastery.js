// Every word of lesson mastery (Batch D-3b): the LESSONS page in the field notes, replays, Ruth's Trials and Max's
// Bets, the Assist rows. Data only. Lines are twelve words or fewer; names come from names.js. A line is a string, or
// [keys, pad, touch] where the devices need different words ({tokens} become the right key when drawn).
import { Nm, poss } from '../names.js';

export const PAGE = {
  title: 'Lessons',
  head: 'LESSONS',
  empty: `None yet. ${Nm.ruth} counts them as they come.`,
  learned: who => `Learned with ${who}`,
  skipped: 'Skipped: replay any time',
  skippedStory: 'Skipped',                     // (no replay: the row already says it comes again in the story)
  notYet: 'Not yet',
  replay: 'REPLAY', trial: 'TRIAL', bet: 'BET', best: 'BEST', untried: 'not tried',
  story: 'comes again in the story',
  keys: ['↑ ↓  CHOOSE     ENTER  REPLAY OR TRY', '{nav}  CHOOSE     {confirm}  REPLAY OR TRY', 'TAP REPLAY, OR A TRIAL TO TRY IT'],
  armed: 'ON: settled by your next walk out',
};

// The power rows of the field notes (design §3.8).
export const POWER = { learned: who => `Learned with ${who} · `, notYet: 'Not yet learned' };

// Why a replay (or a Trial) cannot start now. Short: it is shown under the row.
export const WHY = {
  off: 'lessons are off',
  story: 'a story moment: it comes again in the story',
  notMet: 'not met yet',
  stage: `after ${poss(Nm.ruth)} fight`,
  realm: `in ${Nm.city} only`,
  max: `as Iris, not ${Nm.max}`,
  stand: 'not while you stand over someone',
  beat: 'not during a count or a seam run',
  warden: `not with the ${Nm.warden} on you: get clear of it first`,
  wardenDue: `not with the ${Nm.warden} on its way`,
  betLate: `only before the ${Nm.warden} comes`,
  hunted: 'not while you are hunted',
  follow: 'not while someone follows you',
  lesson: 'finish the lesson you are on first',
  busy: 'one at a time',
  scene: 'not now',
  maxLine: `after ${Nm.max} is on the line`,
  armed: 'already on',
  betOn: `not while ${poss(Nm.max)} bet is on`,
  moving: 'once both feet are down',
};

// Ruth's Trials and Max's Bets. title, intro (said as it starts), goal (the card), pass, fail; fails: a fail line for
// each reason it can end (the reason floated over her: src/trials.js api.fail), where it needs its own.
export const TRIAL_LINES = {
  'five-clean': {
    title: 'Three without a mark',
    intro: 'Three ordinary ones this time. Not one mark on you.',
    goal: `Beat all three ${Nm.watchers}. One hit ends it`,
    pass: 'Not a mark. I will count that one twice.',
    fail: 'A mark. Again, whenever you like.',
  },
  'tower-cafe': {
    title: 'Tower to café',
    intro: 'Tower to the café. Roofs only. Thirty seconds.',
    goal: 'Roofs only to the café, under thirty seconds',
    pass: 'Never touched the street. They never look up.',
    fail: 'The street had you. Again from the tower.',
    fails: { 'TOO SLOW': 'Too slow. Again from the tower.' },
  },
  between: {
    title: 'Between two ticks',
    intro: 'Two of them, one meter. Stay in the gap.',
    goal: ['Beat both inside Focus ({focus}). Out a second, it ends', 'Beat both inside Focus ({focus}). Out a second, it ends', 'Beat both inside Focus ({focus}). Out a second, it ends'],
    pass: 'Two, and you never left the gap.',
    fail: 'You stepped out of the gap. It ticked.',
    fails: { 'NO FOCUS': 'You never went in. Focus first, then them.', DOWN: 'Down. Again, inside the gap.' },
  },
  shoestring: {
    title: 'Shoestring',
    intro: `Bet you cannot walk the next one out on forty.`,
    goal: `Next one out on under 40 ${Nm.hackTime}`,
    pass: 'On a shoestring. I owe you a hot meal.',
    fail: 'Over budget. Fine. My treat this time.',
  },
  blind: {
    title: 'Three blind corners',
    intro: 'Three cameras before the next walk out. Under a hundred. Bet?',
    goal: [`Freeze three cameras ({ask1}), next one out, under 100`, `Freeze three cameras ({ask1}), next one out, under 100`, `Freeze three cameras, next one out, under 100`],
    pass: 'Three blind corners. It never saw a thing.',
    fail: 'It saw you. Bet\'s off.',
    fails: { ONLY: 'Short of three. It saw you. Bet\'s off.', 'OVER BUDGET': 'Too dear. Bet\'s off.' },
  },
  // Batch D-3a: the later powers.
  'no-street': {
    title: 'Never touch the street',
    intro: 'Feet off the road. Over two cars, then a flying kick. One minute.',
    goal: 'Off the road. Two cars (hold {run}), then flying kick: {dodge} then {strike}',
    pass: 'The street never had you. Not once.',
    fail: 'Not this time. The cars will still be there.',
    fails: { 'TOO SLOW': 'Too slow. The cars will still be there.', 'THE STREET': 'Your feet found the road. Again, when you like.', DOWN: 'Down. The cars will still be there.' },
  },
  'into-wall': {
    title: 'Into the wall',
    intro: 'Push the coat into the wall behind it.',
    goal: ['Palm it into a wall: hold {strike}, let go', 'Palm it into a wall: hold {strike}, let go', 'Palm it into a wall: hold {strike}, lift your thumb'],
    pass: 'The wall felt that one. So did it.',
    fail: 'Not this time. The walls are still there.',
  },
  'one-hand': {
    title: 'One hand, one stand',
    intro: 'Three of them. One Stop. Not a mark on you.',
    goal: [`One Stop ({stop}), three ${Nm.watchers} down, no marks`, `One Stop ({stop}), three ${Nm.watchers} down, no marks`, `One Stop ({stop}), three ${Nm.watchers} down, no marks`],
    pass: 'One hand. That is all it took.',
    fail: 'Not this time. Again, when you like.',
    fails: { 'ONE HAND': 'A second hand. One was the deal.', MARKED: 'A mark. Again, when you like.', 'NO STOP': 'Three down, but no Stop. Use the hand.' },
  },
};

// A run's card and the pause menu (src/ui/lesson.js, src/ui/menu.js).
export const RUN = {
  // Batch H: said once, after the second rescue, so the Trials are found (the field notes open on Lessons).
  // [keys, pad, touch]: H opens the notes themselves; a pad's START and the menu button on glass open the pause menu,
  // where the notes are the row under Resume (launch audit 2026-12-28).
  trialsTold: ['You are getting good. Want proof? My Trials are in your field notes, under Lessons: {help}.',
    'You are getting good. Want proof? My Trials are in your field notes, under Lessons: {help} › Field notes.',
    'You are getting good. Want proof? My Trials are in your field notes, under Lessons: {help} › Field notes.'],
  replay: 'REPLAY',
  leave: ['Hold Backspace to leave', 'Leave: {help} › Leave', 'Leave: menu › Leave'],
  leaveRow: 'Leave the replay', leaveTrial: 'Leave the trial', dropBet: 'Call off the bet',
  left: 'Another time, then.',
  ko: 'Up. That one does not count.',
  back: 'Back where you were.',
  lapsed: 'Time. We will call that a draw.',
};

// Settings › PLAY, the Assist rows (src/ui/menu.js). Both off by default; reached only from Settings.
export const ASSIST_ROWS = {
  timing: ['Timing assist', `wider late-dodge window (the ${Nm.warden} too); only lesson ${Nm.watchers} slow down`],
  slow: ['Slower world', `${Nm.city} runs at four-fifths speed; the ${Nm.warden} too`],
};

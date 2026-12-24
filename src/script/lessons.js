// Every line the lessons say (src/lessons.js runs them, src/ui/lesson.js draws the card). Data only, like
// script/spine.js. Names come from names.js. Each line is twelve words or fewer (tests/lessons.test.mjs counts).
// A line is a string, or [keys, pad, touch] where the devices need different words; {tokens} become the right key,
// button or on-glass button when drawn (src/prompts.js keyed). Ruth counts in chalk, five strokes at a time: that is
// the tally on the card. Nothing here borrows from anything else: the lessons happen in the real City.
import { Nm } from '../names.js';

export const TEACHER = { ruth: Nm.ruth, max: Nm.max, control: Nm.control };

export const LINES = {
  // L4 · Read the shoulder (Ruth's fight, part one: a gate)
  'shoulder.title': 'Read the shoulder',
  'shoulder.walk': `Follow ${Nm.ruth} round behind the clock tower`,
  'shoulder.lead': 'Not out front. Round the back, where it looks a tick late.',
  'shoulder.here': 'It will come out of someone. Watch the shoulder.',
  'shoulder.goal': 'Wait for the lunge. Dodge as it comes: {dodge}',
  'shoulder.h1': 'Too soon, and it follows you. Wait for the lunge.',
  'shoulder.h2': 'I have slowed it for you. Wait for it, then {dodge}.',
  'shoulder.h3': 'Stay with it. I can make the gap wider.',
  'shoulder.pass': 'Good. You saw it coming. Now later.',
  // L5 · The gap
  'gap.title': 'The gap',
  'gap.intro': 'Later. Wait until it is nearly on you. Then go.',
  'gap.goal': 'Dodge at the last moment, as the blow comes: {dodge}',
  'gap.first': 'There. The gap between two ticks. Nothing watches in it.',
  'gap.h1': 'Too soon. Let it come closer before you go.',
  'gap.h2': 'I have slowed it. Wait for it. Now.',
  'gap.h3': 'Still early? I can make the gap wider.',
  // L6 · Answer it (the gate)
  'answer.title': 'Answer it',
  'answer.intro': 'In the gap, answer. Do not wait for it to recover.',
  'answer.goal': 'Answer it, then finish it',
  'answer.counter': 'Counter: dodge late, then {strike}',
  'answer.combo': 'Three blows in a row: {strike} {strike} {strike}',
  'answer.kick': 'A heavy kick: {kick}',
  'answer.beat': `Now finish the ${Nm.watcher}`,
  'answer.again': 'It fell before you read it. Here comes another.',
  'answer.h1': 'Dodge late, then {strike} at once. That is a counter.',
  'answer.h2': 'Keep pressing {strike}. Three in a row is a combo.',
  'answer.h3': 'Or just beat it. The rest will come.',
  // L7 · Walls are only told
  'walls.title': 'Walls are only told',
  'walls.intro': 'Every brick here was laid by a rule. Rules have gaps.',
  'walls.goal': 'Up, across and down again',
  'walls.vault': 'Run at a bench or a bin, over it',
  'walls.climb': ['Climb: hold {run}, push square into a wall', 'Climb: hold {run}, push square into a wall', 'Climb: run straight at a wall, keep pushing'],
  'walls.roof': 'Stand on a roof',
  'walls.leap': ['Leap: hold {run} at a roof edge', 'Leap: hold {run} at a roof edge', 'Leap: run at a roof edge'],
  'walls.down': ['Down: hold {walk}, push into the edge', 'Down: push gently into the roof edge', 'Down: push gently into the roof edge'],
  'walls.did.climb': 'Up here they cannot follow. They never look up.',
  'walls.did.leap': 'Roofs are only told to be apart.',
  'walls.did.down': 'Down the careful way. Never just fall.',
  'walls.h1': 'That wall. Face it square, then keep pushing.',
  'walls.h2': 'There, the chalk mark. That wall will let you.',
  'walls.h3': 'Or leave it for now. The walls will wait.',
  'walls.pass': 'Good. Now nowhere in this City is out of reach.',
  // L12 · Stand in the gap (Focus: the centrepiece)
  'focus.title': 'Stand in the gap',
  'focus.intro': 'You found the gap by accident. Now walk into it on purpose.',
  'focus.on.press': 'Press {focus}: the world slows',
  'focus.on.hold': 'Hold {focus}: the world slows',
  'focus.on.tap': 'Tap {focus}: the world slows',
  'focus.hits': 'Three blows while it is slow: {strike}',
  'focus.again.press': 'Slow it again first: press {focus}',
  'focus.again.hold': 'Slow it again first: hold {focus}',
  'focus.again.tap': 'Slow it again first: tap {focus}',
  'focus.refill': 'It drains. A late dodge fills it: {dodge}',
  'focus.off.press': 'Press {focus} again before it runs dry',
  'focus.off.hold': 'Let go of {focus} before it runs dry',
  'focus.off.tap': 'Tap {focus} again before it runs dry',
  'focus.offon.press': 'Press {focus}, then again before it runs dry',
  'focus.offon.hold': 'Hold {focus}, then let go before it runs dry',
  'focus.offon.tap': 'Tap {focus}, then again before it runs dry',
  'focus.empty': 'Empty. Dodge late to fill it.',
  'focus.h1': 'Its ticks are further apart. Step into the space between.',
  'focus.h2': 'I have slowed it. You have all the time there is.',
  'focus.h3': 'Not today? It will keep.',
  'focus.pass': 'One day it will hold you in its hand. It only ticks.',
  // Every lesson
  'any.ko': 'Up. Again. I have your line.',
  'any.known': 'You already knew that one.',
  'any.later': 'Another time, then.',
  'any.skip': 'As you like. It is in the field notes.',
  'any.assist': 'There. The gap is wider now.',
};

// Feedback floaters over Iris (src/lessons.js), short and in capitals like the fight's own.
export const FLOAT = { clean: 'CLEAN', hit: 'HIT', early: 'EARLY', counter: 'COUNTER ×2', refill: '+20 FOCUS', push: 'KEEP PUSHING', wider: 'WIDER GAP' };

// The card's small print, by device: how to skip, and the help on offer.
export const SKIP = ['Hold Backspace to skip', 'Skip: {help} › Skip lesson', 'Skip: menu › Skip lesson'];
export const ASSIST = ['Wider gap? Press {use}', 'Wider gap? Press {use}', 'Wider gap: menu › Wider dodge window'];

// The New Game question (src/checkpoint.js titleRows).
export const ASK = {
  teach: { name: 'TEACH ME AS I GO', note: `${Nm.ruth} shows you each power in the street, as it comes` },
  prove: { name: "I'VE PLAYED GAMES LIKE THIS", note: 'Lessons keep out of sight. Each one passes when you do it' },
};

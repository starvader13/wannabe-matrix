// Lethe's day. The clock face says ten past four and always will, but the town still keeps a rhythm under it:
// a morning walk to work, lunch at the café, an afternoon, an evening at home. The loop is short, so a player
// sees a whole day in a few minutes, and the same day again after it. Everyone runs a little early or late.
import { MIND } from './senses.js';

export const DAY = 480;                                   // world seconds for one turn of Lethe's day
// Where this visit's clock sits in the rhythm: a Continue starts the street at the point it was saved (src/street.js).
export const CLOCK = { off: 0 };
export const PHASES = [
  ['morning', 0.25], ['lunch', 0.4], ['afternoon', 0.75], ['evening', 1],
];
// What each part of the day makes people want. Multipliers on the scores a resident already gives each choice.
const PULL = {
  morning:   { work: 2.2, eat: 0.6, play: 0.6, home: 0.5, chat: 0.8, wander: 0.9, use: 0.6 },
  lunch:     { work: 0.5, eat: 2.6, play: 0.9, home: 0.5, chat: 1.4, wander: 1, use: 1.4 },
  afternoon: { work: 1.4, eat: 0.8, play: 1.3, home: 0.6, chat: 1.1, wander: 1, use: 1.1 },
  evening:   { work: 0.4, eat: 1, play: 1.3, home: 2.3, chat: 1.3, wander: 0.8, use: 0.9 },
};
// The goals a day plan can be made of. The model may only order these; it cannot add to them.
export const GOALS = ['work', 'eat', 'play', 'home', 'chat', 'wander', 'use'];
const SHAPE = {
  morning: ['work', 'work'], lunch: ['eat', 'chat'], afternoon: ['work', 'play', 'use'], evening: ['home', 'chat'],
};

export function dayPart(a, now = MIND.now) {
  const f = (((now + CLOCK.off) / DAY + (a && a.mind ? a.mind.shift : 0)) % 1 + 1) % 1;
  for (const [name, end] of PHASES) if (f < end) return name;
  return 'evening';
}
export const pull = (a, type, now) => (PULL[dayPart(a, now)][type] ?? 1);

// A plan for the rest of the day, worked out without any help: what the day's shape asks for, bent by the person.
export function offlinePlan(a, now = MIND.now) {
  const start = PHASES.findIndex(([n]) => n === dayPart(a, now));
  const out = [];
  for (let i = start; i < PHASES.length; i++) for (const g of SHAPE[PHASES[i][0]]) out.push(g);
  const t = a.traits || {};
  if (t.kind > 0.6) out.splice(1, 0, 'chat');
  if (t.greedy > 0.6) out.unshift('work');
  if (t.timid > 0.6) out.push('home');
  return out.slice(0, 6);
}

// A plan from anywhere (the model, a save) is only kept if every step is a goal the game offers.
export function cleanPlan(goals) {
  if (!Array.isArray(goals) || !goals.length || goals.length > 6) return null;
  return goals.every(g => GOALS.includes(g)) ? goals.slice() : null;
}

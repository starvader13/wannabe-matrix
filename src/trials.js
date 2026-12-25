// Lesson mastery, as data (Batch D-3b; run9/story/lessons-design.md §3.5, §4): how each lesson is replayed, and its
// optional Trial (Ruth's) or Bet (Max's). src/mastery.js runs them; src/script/mastery.js holds every word.
//
// A new lesson adds itself here and nothing else has to change (D-3a's L16-L25 included):
//
//   REPLAYS.air = { place: 'yard', foe: true };
//   addTrial({ id: 'no-street', lesson: 'air', kind: 'trial', place: 'yard', window: 120,
//     setup(T, api) {...}, update(T, dt, api) {...}, on: { landed(T, kind, counter, focus, api) {...} }, grade: T => 1..3 });
//   + its words in src/script/mastery.js TRIAL_LINES['no-street'].
//
// REPLAYS[lessonId]
//   place  'yard'    Ruth's: a short fade to the Quiet Yard, the lesson runs there, a fade back to where she stood
//          'console' Max's: he is put at his console (on his street feed) and the lesson opens from there
//          'here'    where she stands (Max over the line)
//   step   the step the replay starts on (a walk to the yard is not walked again)
//   foe    keep one practice Watcher about while it runs (a fight lesson that does not send its own)
//   from   for 'console': the step to start on once he is in the chair (else `step`)
// A lesson with no REPLAYS entry is a story moment (a first conversation, a walk out, the count): it is not replayed,
// it comes again in the story.
//
// TRIALS[id] (one per lesson at most; `lesson` is the lesson's id in src/lessons.js ORDER)
//   kind   'trial' (Ruth) or 'bet' (Max)
//   place  'yard' | 'tower' (a fade to the clock tower's foot) | 'here' | 'live' (armed now, settled by later play:
//          a Bet on the next walk out). Every place but 'live' is a replay: it never changes the story.
//   window seconds before it lapses (a lapse is not a failure, nothing is graded)
//   needs  () => '' when it can be armed now, else why not (on top of the replay's safety rules)
//   setup(T, api), update(T, dt, api), on: { event(T, ...args, api) } (any bus event: src/state.js emit)
//   grade  (T) => 1..3 chalk strokes; api.pass(T) settles with it, api.fail(T, floater) ends it ungraded
//   tally  (T) => [have, need] for the card, or omitted; clock: true shows the time.
import { G } from './state.js';
import { places, plaza, TOWER_HALF, T as TILE, ROAD, tileAt } from './world.js';
import { cars } from './traffic.js';

export const REPLAYS = {
  shoulder: { place: 'yard', step: 1, foe: true },
  gap: { place: 'yard', foe: true },
  answer: { place: 'yard', foe: true },
  walls: { place: 'yard' },
  focus: { place: 'yard' },
  voice: { place: 'here' },
  chair: { place: 'console', step: 1, from: 2 },
  // Batch D-3a: the later powers. Each sends its own practice Watchers (or needs none); the car vault is wherever the
  // traffic is. The seam, a Caller, a Bulwark, the notice, the touch and the micro-lessons come again in the story.
  air: { place: 'yard' },
  wall: { place: 'yard' },
  traffic: { place: 'here' },
  palm: { place: 'yard' },
  hand: { place: 'yard' },
};

export const TRIALS = {};
export function addTrial(def) {
  if (!def || !def.id || !def.lesson) throw new Error('a trial needs an id and a lesson');
  TRIALS[def.id] = { kind: 'trial', place: 'yard', window: 180, ...def };
  return TRIALS[def.id];
}
// The Trial or Bet that belongs to a lesson, if it has one.
export const trialOf = lessonId => Object.values(TRIALS).find(t => t.lesson === lessonId) || null;

const P = () => G.player;
const hits = T => (T.hits === 0 ? 3 : T.hits <= 1 ? 2 : 1);

// L6 · "Three without a mark": three ordinary Watchers (not the slow lesson kind), all down without taking a hit. A
// mark ends it; the grade is the time.
export const CLEAN = { foes: 3, three: 45, two: 75 };
addTrial({
  id: 'five-clean', lesson: 'answer', kind: 'trial', place: 'yard', window: 240,
  setup(T, api) { T.beaten = 0; for (let i = 0; i < CLEAN.foes; i++) api.spawn({ ordinary: true }); },
  tally: T => [T.beaten, CLEAN.foes],
  on: {
    hurt(T, by, api) { if (by && by.trial) api.fail(T, 'MARKED'); },
    guardDown(T, u, by, api) { if (u.trial) { T.beaten++; api.float('|'.repeat(T.beaten)); if (T.beaten >= CLEAN.foes) api.pass(T); } },
  },
  grade: T => (T.t < CLEAN.three ? 3 : T.t < CLEAN.two ? 2 : 1),
});

// L7 · "Tower to café": from the foot of the clock tower to the café, roofs only, under 30 s, never touching the street.
export const TOWER_CAFE = { limit: 30, grace: 0.3, three: 20, two: 25 };
export function cafeNear(t = plaza.tower) {
  let best = null, bd = Infinity;
  for (const b of places.cafe || []) {
    const cx = b.x + b.pw / 2, cy = b.y + b.ph / 2, d = Math.hypot(cx - t.x, cy - t.y);
    if (d > 250 && d < bd) { bd = d; best = b; }
  }
  return best || (places.cafe || [])[0] || null;
}
const onCafe = (b, q) => q.roof && q.x > b.x - 12 && q.x < b.x + b.pw + 12 && q.y > b.y - 12 && q.y < b.y + b.ph + 12;
// On the street: not on a roof, not on a wall, not in the air.
export const onStreet = q => !q.roof && !q.climb && !q.overEdge && !q.leapPlan && !q.landing && !q.dropFrom && !q.wallRun;
addTrial({
  id: 'tower-cafe', lesson: 'walls', kind: 'trial', place: 'tower', window: TOWER_CAFE.limit + 5, clock: true,
  needs: () => (cafeNear() ? '' : 'no café in reach'),
  setup(T, api) {
    T.cafe = cafeNear(); T.up = false; T.low = 0;
    if (T.cafe) api.mark({ x: T.cafe.x + T.cafe.pw / 2, y: T.cafe.y + T.cafe.ph / 2, label: 'THE CAFÉ' });
  },
  update(T, dt, api) {
    const q = P(), b = T.cafe;
    if (!b) { api.fail(T); return; }
    if (T.t > TOWER_CAFE.limit) { api.fail(T, 'TOO SLOW'); return; }
    if (q.roof || q.climb) T.up = true;
    // Up once, she stays up: the street touched (more than a stumble's worth) ends it.
    if (T.up && onStreet(q)) { T.low += dt; if (T.low > TOWER_CAFE.grace) { api.fail(T, 'THE STREET'); return; } } else T.low = 0;
    if (onCafe(b, q)) api.pass(T);
  },
  grade: T => (T.t < TOWER_CAFE.three ? 3 : T.t < TOWER_CAFE.two ? 2 : 1),
});

// L12 · "Between two ticks": beat two lesson Watchers without leaving Focus for more than a second, on one meter.
export const BETWEEN = { off: 1, start: 6 };
addTrial({
  id: 'between', lesson: 'focus', kind: 'trial', place: 'yard', window: 180,
  setup(T, api) { T.beaten = 0; T.hits = 0; T.off = 0; T.on = false; P().focus = 100; api.spawn({}); api.spawn({}); },
  tally: T => [T.beaten, 2],
  update(T, dt, api) {
    const q = P();
    if (q.focusOn) { T.on = true; T.off = 0; return; }
    // Before the first press: a few seconds to start it. After: out of the slow for more than a second ends it.
    if (!T.on) { if (T.t > BETWEEN.start) api.fail(T, 'NO FOCUS'); return; }
    T.off += dt;
    if (T.off > BETWEEN.off) api.fail(T, 'OUT OF THE GAP');
  },
  on: {
    hurt(T, by, api) { if (by && by.trial) T.hits++; },
    guardDown(T, u, by, api) { if (u.trial) { T.beaten++; if (T.beaten >= 2) api.pass(T); } },
  },
  grade: hits,
});

// Max's Bets are settled by the next walk out, for real: hack time he spends is spent. Armed from the Lessons page.
const leftToFree = () => (G.freed?.length || 0) < (G.goal || 6);
// L11 · "Shoestring": get the next sleeper out spending under 40 hack time.
export const SHOESTRING = { budget: 40, three: 20, two: 30 };
addTrial({
  id: 'shoestring', lesson: 'voice', kind: 'bet', place: 'live', window: 0,
  needs: () => (G.stage !== 4 ? 'while there are people to free' : !leftToFree() ? 'nobody left to walk out' : ''),
  tally: T => [Math.round(T.spent), SHOESTRING.budget],
  update(T, dt, api) { if (T.spent >= SHOESTRING.budget) api.fail(T, 'OVER BUDGET'); },
  on: { out(T, a, api) { if (T.spent < SHOESTRING.budget) api.pass(T); else api.fail(T, 'OVER BUDGET'); } },
  grade: T => (T.spent < SHOESTRING.three ? 3 : T.spent < SHOESTRING.two ? 2 : 1),
});
// L14 · "Three blind corners": freeze three different cameras, then the next one out, on under 100 hack time. Three
// cameras and nothing else (60: FREEZE CAMERA is 20, src/hacks.js) is three strokes; up to 80 (a camera wasted) two.
export const BLIND = { cams: 3, budget: 100, three: 60, two: 80 };
addTrial({
  id: 'blind', lesson: 'chair', kind: 'bet', place: 'live', window: 0,
  needs: () => (G.stage !== 4 ? 'while there are people to free' : !leftToFree() ? 'nobody left to walk out' : ''),
  setup(T) { T.cams = new Set(); },
  tally: T => [T.cams.size, BLIND.cams],
  update(T, dt, api) { if (T.spent >= BLIND.budget) api.fail(T, 'OVER BUDGET'); },
  on: {
    hack(T, id, tg, api) { if (id === 'cam' && !T.cams.has(tg)) { T.cams.add(tg); api.float('BLIND ' + T.cams.size); } },
    out(T, a, api) { if (T.cams.size >= BLIND.cams && T.spent < BLIND.budget) api.pass(T); else api.fail(T, T.cams.size < BLIND.cams ? 'ONLY ' + T.cams.size : 'OVER BUDGET'); },
  },
  grade: T => (Math.round(T.spent) <= BLIND.three ? 3 : Math.round(T.spent) <= BLIND.two ? 2 : 1),
});

// Where a 'tower' trial starts: the foot of the clock tower, on its plaza.
export const towerFoot = () => ({ x: plaza.tower.x, y: plaza.tower.y + TOWER_HALF + 40 });

/* ---------- Batch D-3a: the later powers' Trials (design §4 L16-L18, L21, L23) ---------- */

// L16-18 · "Never touch the street": over two cars, then a flying kick on a Watcher, inside a minute, her feet never on
// the road. The pavement, the cars, the roofs and the air are hers; standing on the road surface longer than a landing
// between two cars (grace) ends it. (Started on the road, the rule holds once she is off it.) Where the traffic is: a
// car within `near` of her. Its Watcher is always there to kick: beaten early, a fresh one steps in (`again` s later).
export const NO_STREET = { cars: 2, limit: 60, three: 30, two: 45, grace: 1, near: 700, again: 1.5 };
// On the road itself, both feet down (src/world.js ROAD tiles; a vault, a dodge, a leap or a landing is in the air).
const kicking = q => !!q.atk && q.atk.phase !== 'idle' && (q.atk.kind === 'flykick' || q.atk.kind === 'wallkick');
export const onRoad = q => onStreet(q) && !q.vault && !q.dodge && !kicking(q) && tileAt(Math.floor(q.x / TILE), Math.floor(q.y / TILE)) === ROAD;
addTrial({
  id: 'no-street', lesson: 'air', kind: 'trial', place: 'here', window: NO_STREET.limit + 5, clock: true,
  needs: () => (P() && cars.some(c => Math.hypot(c.x - P().x, c.y - P().y) < NO_STREET.near) ? '' : 'where the traffic is'),
  setup(T, api) { T.cars = 0; T.kick = false; T.road = 0; T.off = false; T.gone = 0; api.spawn({}); },
  tally: T => [Math.min(T.cars, NO_STREET.cars) + (T.kick ? 1 : 0), NO_STREET.cars + 1],
  update(T, dt, api) {
    if (T.t > NO_STREET.limit) { api.fail(T, 'TOO SLOW'); return; }
    if (G.ushers.some(u => u.trial && u.alive && !u.leaving && !u.dying && u.hp > 0)) T.gone = 0;
    else if ((T.gone += dt) > NO_STREET.again) { T.gone = 0; api.spawn({}); }
    if (!onRoad(P())) { T.off = true; T.road = 0; return; }
    if (T.off && (T.road += dt) > NO_STREET.grace) api.fail(T, 'THE STREET');
  },
  on: {
    vault(T, on, api) { if (on && on.len) { T.cars++; api.float('CAR ' + T.cars); } },
    // The kick is the last of it: one before the two cars is a good kick, not the Trial.
    landed(T, kind, counter, focus, t, api) {
      if (kind !== 'flykick' || !t?.trial || T.kick) return;
      if (T.cars < NO_STREET.cars) { api.float('CARS FIRST'); return; }
      T.kick = true; api.float('OFF THE GROUND'); api.pass(T);
    },
  },
  grade: T => (T.t < NO_STREET.three ? 3 : T.t < NO_STREET.two ? 2 : 1),
});
// L21 · "Into the wall": a palm that drives a Watcher into a wall (src/combat.js wallHit).
export const INTO_WALL = { three: 30, two: 60 };
addTrial({
  id: 'into-wall', lesson: 'palm', kind: 'trial', place: 'yard', window: 120,
  setup(T, api) { api.spawn({}); },
  on: { wallHit(T, e, by, kind, api) { if (e?.trial && kind === 'palm' && by === P()) api.pass(T); } },
  grade: T => (T.t < INTO_WALL.three ? 3 : T.t < INTO_WALL.two ? 2 : 1),
});
// L23 · "One hand, one stand": one Stop, then three Watchers down without a mark. (A second Stop, or a mark, ends it.)
export const ONE_HAND = { foes: 3, three: 40, two: 70 };
addTrial({
  id: 'one-hand', lesson: 'hand', kind: 'trial', place: 'yard', window: 150,
  setup(T, api) { T.stops = 0; T.beaten = 0; for (let i = 0; i < ONE_HAND.foes; i++) api.spawn({}); },
  tally: T => [T.beaten, ONE_HAND.foes],
  on: {
    stop(T, api) { if (++T.stops > 1) api.fail(T, 'ONE HAND'); },
    hurt(T, by, api) { if (by && by.trial) api.fail(T, 'MARKED'); },
    guardDown(T, u, by, api) { if (!u.trial) return; T.beaten++; if (T.beaten >= ONE_HAND.foes) { if (T.stops === 1) api.pass(T); else api.fail(T, 'NO STOP'); } },
  },
  grade: T => (T.t < ONE_HAND.three ? 3 : T.t < ONE_HAND.two ? 2 : 1),
});

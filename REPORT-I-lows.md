# Batch I, stream iLows: logic lows

Branch `iLows`, based on 7c89b52 (live). Plan: run9/briefs/batchI-plan.md, "Stream iLows", items 1-8.
No camera, render3d, touch or HUD layout files touched. The only HUD edits are logic: `goalText()` and its duplicate check
in `src/ui/instruments.js`, and one line in `src/ui/lesson.js` (the Trial card records what it said).

## Items

### 1. Put back clear of cars after a replay (fixed)
- `src/mastery.js` `clearSpot()` (about line 311): where she stood, unless a car now covers it (girth + 6 px). If one
  does, the nearest walkable spot clear of every car: pavement first, the nearest clear bit of road only if no pavement
  is within 96 px. On a roof, or in the flat view (no cars), where she stood. Used by `leave()` (about line 458) in its
  fade back.
- `src/traffic.js` `carOver(x, y, g, pad)`: is a body inside any car (3D only).
- Test: a van parked on her road spot during a `gap` replay; after Leave she stands on the pavement beside it, under
  200 px away, not inside it.

### 2. The practice's own objective (fixed)
- `src/mastery.js` `practiceGoal()` (about line 574): during a replay, the replay card's current goal (the first
  unchecked item, as the card shows it); during a Trial, the Trial's goal; '' while the run fades in or out; null with
  no run (a Bet is played in the real street, so the story's objective stays).
- `src/ui/instruments.js` `goalText()` returns it first. The story's `G.objective` is never changed, so it comes back
  by itself when the run ends.
- The duplicate check ("the card already says it") now holds for the Trial card too: `src/ui/lesson.js` trialStrip sets
  `said`, and the two checks in instruments.js no longer need `d.card` (the lesson card was the only one before).
  So over a card the objective row is empty; when a banner hides the card, the objective row shows the practice goal.

### 3. RANK banner during the count (was broken, fixed)
- Confirmed broken: a teaching banner queued behind EVERYONE STOPS came up 6 s in, when that banner's time ran out,
  with 18 s of the count still to go. The queue waited only for a defence (`G.stand`).
- `src/banners.js` `busy()` now also waits for `G.beat` (the count, and the run for a seam). News banners (how a rescue
  went) still show during a set piece, and urgent ones still take over at once.

### 4. Informer news told twice (fixed)
- `src/camp.js`: Max's City relay now keys the news by the informer (`inform:<id>`), not by the day he says it.
  `settle()` checks `heardInform()`: if he already said it, the Hall's line is `INFORMER.heard` instead of the full
  news. What happens next (the member marked, the raid brought forward) is unchanged. Older saves keyed by day still
  count when the day is on or after the day this informer was decided.
- `src/script/camp.js` `INFORMER.heard`.

### 5. Y with no offer (mostly done in Batch B lowsY; the gaps fixed)
- Already there: in the City, Y with nothing on offer showed NO OFFER over Iris and Max said "Nothing worth your hack
  time right now..." (`src/tick.js` take()).
- What was still silent: Y in the Hall (or anywhere `updateTick` returned early) did nothing. And in the City, if
  Max's line was busy, his answer was dropped and only the small NO OFFER mark showed.
- Now (`src/tick.js` `nothingNow()`, `NOTHING_NOW`): in both cases the NO OFFER mark plus a quiet line under the
  objective (the existing `G.nope` row, as for Tab refusals). When Max can say his own line, the quiet line is cleared
  so it is not said twice. Before Max is met, Y does nothing (the key is not taught yet).

### 6. Lesson fights drift out of the Quiet Yard (fixed; the Batch E leash pointed the wrong way)
- A soft leash already existed (Batch E: only while circling, the Watcher went to the *road* side of her). Measured, it
  did not hold: the fight followed her swings and chases.
- `src/agents.js` `leashTo()`: off the yard (over 70 px), a yard Watcher wants to stand on the *yard* side of her.
  `circle()` uses it, and so does `src/mind/fight.js` guardMelee: before a new tactic or blow, if it is more than
  0.6 rad off that side, it steps round her (ring, in reach, 1.25x speed) first. She steps in and strikes towards the
  yard, and chases back into it. Not on a roof, not during her Focus.
- The Batch E test (`tests/batchE-lessons.test.mjs`) now expects the yard side; its comment says why.

Measured with the new `tools/ux/yard-drift.mjs` (6 seeds, 60 s each; a bot that walks in, strikes, dodges every
wind-up, half straight back and half to a side, and sometimes backs off):

| | on a road tile | over 120 px from the yard | mean distance | largest | Watcher blows/min |
|---|---|---|---|---|---|
| before (7c89b52) | 46.4% | 92.3% | 451 px | 1168 px | 17.7 |
| road side, everywhere (tried) | 46.7% | 81.7% | 662 px | 1605 px | |
| after (yard side) | 11.2% | 22.6% | 89 px | 441 px | 15.8 |

The lesson keeps its pace (15.8 blows a minute against 17.7).

### 7. Escort trailing (already done in Batch B)
- Batch B (e0dabee) replaced the fixed brisk walk with a pace-matching follow (`src/agents.js` dazed(): FOLLOW.gap
  56, gain, match); `tests/batchB-follow.test.mjs` checks the jog and the full-run walk out.
- Measured again with the new `tools/ux/escort-trail.mjs` (5 seeds x 4 homes, the slowest walker (35), home door to
  the clock tower on the street's route, 1.5 s stops every fifth waypoint):

| Iris's pace | mean gap | largest | frames touching her |
|---|---|---|---|
| walk 60 | 46 px | 78 px | 0.4% |
| jog 87 | 56 px | 91 px | 0.2% |
| run 140 | 62 px | 114 px | 0% |

  Against the 124 px average and 226 px worst in the plan (numbers from before Batch B). Not tightened further: the
  mean is already at the 56 px gap and they hardly ever touch her.

### 8. Followers (already done in Batch B)
- No new wake while 2 or more are still inside with her: `src/persuade.js` `wakeBlock()` (`walk out the N you woke
  first`, shown on the wake option). Test: batchB-follow "no new wake while two woken...".
- A lost follower waits in a doorway: `src/agents.js` dazed() (FOLLOW.grace, FOLLOW.door, `lostWait`); only coming
  right up (80 px) brings them along. Test: batchB-follow "a lost follower makes for a doorway...".
- "N following": `src/ui/field.js` residents(): two or more keeping up get one `N following` tag over Iris, with no
  line or tag each. Anyone falling behind, lost, held by the hand or calling still gets their own.

## New player-facing words
- `Max has nothing for you right now` (Y with no offer, when Max's own line cannot be said; uses `Nm.max`)
- `Max: Like I told you out there. Control knows where we sleep now. Keep the lamp low.` (Hall, informer news already
  relayed; uses `Nm.max`, `Nm.control`)

## Tests
- New: `tests/batchI-lows.test.mjs`, 10 tests for items 1-6. All 10 fail on 7c89b52; 20 runs out of 20 pass.
  `tests/batchE-lessons.test.mjs` (leash test updated): 20 out of 20 pass.
- Tools: `tools/ux/yard-drift.mjs`, `tools/ux/escort-trail.mjs`.
- Full suite and smokes: see below.

- Full suite: `# tests 1282 / pass 1282 / fail 0 / cancelled 0`. (The first run had one failure, uxB-fair "one Watcher
  blow in three is firm": that test calls guardMelee with no movement helpers, and the new leash check read
  `act.leash` on undefined. Fixed with `act?.leash`, then the suite was run again: all pass.)
- Smokes: `SEED=7` and `SEED=2 story.smoke` ok; `SEED=7 lessons.smoke` ok; `SOLIDS=1 SEED=3 lessons.smoke` ok;
  `SEED=7 resume.smoke` ok. Lessons SEED=7 and story SEED=7 were run again after the fix: ok.

## Doubts
- Item 6: the drift numbers come from a bot. A real player who walks away on purpose still can: it is a soft leash.
  In Trials with three Watchers, all three want the same side of her. They still take turns to swing (token), but they
  bunch on that side.
- Item 2: the map (src/ui/map.js) still reads `G.objective` for its marker during practice. Left as it is: it is a
  map-screen choice, and the map is a pause screen.
- Item 5: in the Hall the quiet line names Max even though he is in the room. It is plain and true, and it reads fine.

## Review fixes (second commit)
- HIGH 1, Y in the Hall: `swap('real')` sets `p.away`, so the earlier check never fired. Now in the Hall (realm 'real',
  control 'wren') Max answers in his own voice under the objective: `Max: Nothing for you in here. I make offers when
  you are in the City.` (`NOTHING_HALL`), with no NO OFFER mark (her City body is not on screen). While she plays Max,
  Y stays quiet. The test goes through the real fade and swap.
- MEDIUM 2, the leash can let go (src/mind/fight.js): no leash past 190 px (the ordinary chase runs); if the yard-side
  spot has no room (wall, trunk, furniture, car), the nearest open spot within ±0.8 rad is used, and if there is none
  the leash rests for 1.5 s (`LEASH_GO`). It also rests if the Watcher has not got round within 1.5 s. Tests: a yard
  behind a wall (it swings within 4 s), and a far Watcher (no leash logged).
- MEDIUM 3, Trials of three: only the first yard Watcher on her keeps the leash (`leashLead`, src/agents.js). That was
  not enough on its own: the third still never swung (12, 12, 0 blows in 30 s), because the first two traded the token
  by update order. Yard Watchers now take turns by who has waited longest (`yardWaits` in token, src/mind/fight.js):
  9, 9, 9. This applies to yard Watchers only.
- MEDIUM 4, Y twice: while Max's own "Nothing worth..." line is up, a second Y gives only the mark. While an urgent line
  of his is up, it is not overwritten; the "nothing" goes to the quiet line instead.
- LOW 5, clearSpot: her whole body must have room (`openAt`: walls, trunks, furniture), and nobody may be standing
  there.
- LOW 6, the folded card: lessons have no short form of their goals, so this is left as it is (as the review allows).
  While the card is folded, the objective row shows the practice goal.
- Drift after these: mean 105 px from the yard, road 20.3%, blows a minute 16.7. Before Batch I: 451 px and 46.4%.
- New words: `Max: Nothing for you in here. I make offers when you are in the City.` This replaces `Max has nothing for
  you right now` in the Hall. In the City that line stays, as the quiet fallback.
- Tests: tests/batchI-lows.test.mjs now has 15 tests. The 6 new ones all fail on dc12734. 20 runs out of 20 pass.
- Full suite after the review fixes: 1287 tests, 1287 pass, 0 fail, 0 cancelled. Smokes: story SEED=7 and SEED=2,
  lessons SEED=7, lessons SOLIDS=1 SEED=3, resume SEED=7: all ok.

# Batch D-3a: the later lessons (L16–L26, the micro-lessons) and three wave-2 lows

Branch `batchD3a`, off live 02a8b5e. Design: `run9/story/lessons-design.md` §3 and §4.
Not in this batch: Trials and Bets, the LESSONS page and replay, and Assist. Those are batchD3b.

Every lesson runs on the D-1/D-2 runner (`src/lessons.js`), the same way as the earlier ones:
- the card plus a one-line objective;
- the help ladder;
- skip;
- "I've played" (watch-only: nobody is sent and the card stays down unless she stalls);
- one character each in the save word.

Lines are in `src/script/lessons.js`. Each is 12 words or fewer, has no banned words, and names the real key, pad button or on-glass button. All the new lessons pause for a real Watcher, as before. Some are about the street (the seam, a Caller, a Bulwark, the touch, the pistol, the fighters); those run on through the fight.

## The lessons

| # | Lesson | Teacher | Starts | Passes when | Soft fail / help |
|---|---|---|---|---|---|
| L16 | Off the ground | Ruth | rank 2, at a calm moment. A sturdy practice Watcher is sent. | 2 flying kicks land on a Watcher | The knockout is soft. Dodging at it four times with no kick counts as a miss. Rung 2 slows the Watcher. Window 240 s. |
| L17 | Off the wall | Ruth | the calm moment after the story's WALL KICK banner (`story.rank2 >= 1`) | 1 wall kick (new `wallKick` event) | The Quiet Yard's wall is marked in gold from rung 1. Window 180 s. |
| L18 | Over the traffic | Ruth | after the CAR VAULT banner | a vault over a car (`vault` with `on.len`). A bench does not count. | Rung 2 marks the nearest car in gold, on the map too. Window 180 s. |
| L19 | Run for the seam | Max | the seam run starts (new `seamStart`) | the seam is pulled. Grade 3 if she used his door (slip) or his hold, else 2. | A goal line tells her to ask for hack 2 if a building is in the way. Under 14 s left: "I can hold it: Y". Sewn shut = his word, met. A set piece: it is firm and never pauses. |
| L20 | The ones who shout | Ruth | the first Caller (`guard` event, `variant caller`) | a Caller downed by her before its call lands | A call that lands floats CALLED and Max says "Too slow…". The lesson then waits for the next Caller. With no Caller about for 8 s it stands aside (not met), and the next Caller brings it back. |
| L21 | Push the coat | Ruth | rank 3, practice Watcher | 2 palms land | Letting go too soon floats TOO SOON (new `palmEarly`). The knockout is soft. Window 240 s. |
| L22 | Heavy | Ruth (+ Max) | the first Bulwark | a Bulwark downed with at least one heavy blow in it (kick, palm, flying or wall kick, or a counter) | Light blows float TOO LIGHT. One downed by light blows only = a miss plus Ruth's word, and the lesson waits for the next. In act 3 Max offers to jam the crossing (3). |
| L23 | Hold up a hand | Ruth | rank 4, two practice Watchers | Stop used with 2 near, then 2 blows while they wait | Fewer than 2 near floats TOO FEW. If the 4 s run out first, the count resets and the card says "Forty seconds… then again". |
| L24 | Rewrite the notice | Max | after meeting him, once a notice can be changed | hack 4 lands on a notice | Out of reach = his word plus a miss. The nearest notice is marked in gold from rung 1. |
| L25 | A touch | Ruth | rank 5, at a calm moment, or a wake begun | the next wake (instant at rank 5) | Window 300 s. Ignored = met. |
| L26 | Between ticks | — | the Filing (src/climax.js), never run as a lesson | the gap opens. Graded by the Filing's own hint ladder: no cue 3, soft cue 2, Max's nudge 1. | The Filing's FOCUS cue now has Ruth's chalk under it: one stroke, empty while she waits, filled as the gap opens. No LEARNED card over the gap's banner. |
| — | The pistol | Max | the first pistol taken (`gunTaken`) | one shot (HEARD) | Window 120 s. In Teach me, the pickup feed line no longer repeats what the card says. |
| — | Fighters | Ruth | calm, once a freed person is a fighter | one call (G) | Window 180 s. |
| — | The camp | Ruth | in the Hall (Iris logged out, nothing open) with someone freed | camp screen opened (C) | It waits, card hidden, while she is on the street. |
| — | Max's book | Max | his console opened as him (polite: never pushes a lesson aside) | the book's next lesson passed (`lesson` event) | It waits outside the Hall and console. Window 600 s. |

Micro-lessons have no number on the card ("MAX · THE PISTOL").

## Wave-2 lows (fixed)

1. **The card stayed up during real fights.** A lesson about the street now folds its card to the head and chalk tally while a real Watcher is on Iris. This covers L14 "Press Tab when nobody is on you" with two on her, and L8 shut out. A step that is about the fight keeps its line: L9's defence, a Caller, a Bulwark, the seam, the touch, the pistol, the fighters.
2. **Stage 4: Max's "Press Tab…" line and the lit `Tab  Max` cue showed at once.** The cue now waits until his line ends, then asks for its usual 20 s.
3. **The count pushed L11 aside at its offer step.** A lesson on the last step of several is now let finish. The newcomer (the count) waits up to 6 s, and in that time the set piece does not pause the lesson. If the offer is taken, L11 is learned and the count lesson begins. If not, L11 stands aside (unmet, it comes again) and the count begins. A lesson on its first step still stands aside at once.

## For batchD3b (the Lessons page)

- `lessonTable()` (src/lessons.js) lists every defined lesson in save order. Each row has: `{ id, n (null for micro), micro, title, teacher, teacherName, gate, passive, state: done|skipped|met|unmet, grade, marks: 3 }`.
- The four micro-lessons were added to the end of `ORDER`: `pistol fighters camp scripts`. No earlier save position moved. `cleanLessons` is unchanged (`[TP][0-3sm]{0,40}`). If D3b adds a `t` (Trial) character, widen that regex.
- `filing` is `passive`. `startLesson('filing')` returns null, so a replay of it needs D3b's own path.
- Old saves: each rank's power lesson is marked skipped (air, wall, traffic at rank 2; palm at 3; hand at 4; touch at 5). `story.filed` marks Between ticks as passed.

## Not done as written (owner calls)

1. **L19:** Max does not open a building by himself. The card tells her to ask for hack 2 (the one hack list), and the existing "Slip through" prompt does the rest.
2. **L20:** the raised-arm closing ring was not drawn. The Caller's existing CALLING floater is the tell.
3. **L21:** no arrow points at the HOLD/RELEASE read, and there is no STAND STILL floater for a hold during a dodge.
4. **L22's floater** is TOO LIGHT, not the design's NO EFFECT. Light blows do still hurt a Bulwark, so NO EFFECT would be untrue.
5. **L24:** taught with Iris's key 4, not by a trip to the console. With the one hack list, both do the same hack.
6. **Rank banners** are not shortened to "Ruth wants a word". The card waits under the banner, as before.

## Tests

- **New `tests/lessons-d3a.test.mjs`, 17 tests.** Each lesson is tested for pass, soft fail or ladder, skip, and "I've played". There are also tests for:
  - the three lows;
  - L26's grade and tally;
  - the micro-lessons;
  - save, old saves and `lessonTable`;
  - the new body events from real `updatePlayer` (Stop, palm too soon, shot).

  All 17 fail on 02a8b5e. 20 runs, 0 failures.
- **`tests/lessons.smoke.mjs`** now teaches, proves, skips and ignores all 14 new lessons (seam, L16–L25, pistol, fighters, camp, book). It uses real inputs where the headless game allows:
  - the flying kick, the wall kick into the yard wall, the palm, Stop and blows;
  - touching the seam, Caller and Bulwark fights, hack 4 at a notice, the instant wake, a shot, G, and C in the Hall.

  The car vault and the console's opening and pass are sent as events, because headless has no traffic or console page. In ignore, each window is run to its last seconds rather than sat through.
- **Updated tests (intended changes):**
  - `tests/lessons.test.mjs`: the registry now lists the new lessons and numbers.
  - `tests/switching.test.mjs`: the cue waits for Max's line.
- **Results:**
  - Full suite: 1090 / 1090 pass.
  - Smokes: see the reply.

## Merge review fixes (batchD3-merge, efcd2d8)

- HIGH: a Hall-only lesson (camp; Max's book) that is paused outside the Hall now ends as 'yield'. It comes back through HALL/STARTS, and the calm lessons are no longer stuck behind it.
- Pending/grace: the pending entry now records the lesson it waits on (`waits`), and only that lesson is pushed aside. A lesson that started some other way (seam, count) keeps the street. A firm set piece is never dropped: it takes the place of a waiting non-firm lesson.
- Fight lessons (shout, heavy) are marked `holds`. A newcomer waits until the fight is over, so a Caller no longer pushes the Bulwark lesson aside.
- L23 counts only while her own Stop holds (`LS.stopT`, within 4 s). Max's HOLD alone proves nothing.
- Heavy: a Bulwark counts only when she downs it herself (`by === player`).
- The pistol re-arms on every `gunTaken`. The short feed line is used only while the pistol lesson is running.
- The Filing tally is drawn only in Teach me. Saves with `story.filed` mark the Filing done, whatever their `ls` word.
- Practice-Watcher lessons (air, palm, hand) start at least 30 s apart. The calm scan runs twice a second; it was every frame.
- No per-frame allocations: `mine()` counts without building an array, and the wall mark is built once.
- Replays added: air, wall, palm and hand in the Quiet Yard; traffic where she stands.
- Trials added:
  - "Never touch the street" (no-street): over two cars, then a flying kick.
  - "Into the wall" (into-wall): a palm that drives a Watcher into a wall. combat.js now emits `wallHit`.
  - "One hand, one stand" (one-hand): one Stop, three down, no marks.
- Lessons page: micro-lessons show no number, and "Between ticks" is listed last.
- Tests: tests/lessons-d3fix.test.mjs, 7 tests, all failing on 534715f. Two D-3a tests were updated to the new rules. lessons.smoke resets the practice spacing before each calm lesson.
- Lessons smoke failures on seeds 3/7/11 at 534715f: in a clean worktree, 534715f passes all six of those runs (plain and SOLIDS). The failures came from my edits landing during the coordinator's run (or from my stash during it), not from the merge itself.

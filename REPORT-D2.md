# Batch D-2: the people and Max (L8–L11, L13–L15)

Branch `batchD2`, off 9eb33ff. Design: `run9/story/lessons-design.md` §4 (and §3, §5, §6).

All seven lessons are built and taught by doing it. None were skipped. Each lesson runs on the D-1 runner (`src/lessons.js`). That means the card plus a one-line objective under it, the help ladder, soft fail ("later" or "met"), skip, and the "I've played" (prove) mode. The save word gets one character per lesson. Lines are in `src/script/lessons.js` (12 words or fewer, no banned words). Each control shows the real key on keys, pad and touch.

## What each lesson teaches

| # | Lesson | Teacher | Starts | Teaches | Passes when | Soft fail |
|---|---|---|---|---|---|---|
| L8 | Listen (gate) | Ruth | the first conversation with a sleeper (stage 4) | Read what they say, then pick the line that answers it. Doubt has 3 marks. | Doubt reaches 3/3: hers, or anyone's (the story's own way through) | A miss shows MISSED and climbs the ladder. Rung 3 marks the strong row in gold on the conversation card. Shut out = Ruth's word, the lesson waits for the next person. A gate has no window. |
| L9 | Stand over them | Ruth | her first wake | Stand still through the wake (moving breaks it: STAY STILL). Then a Watcher's grip is broken with a blow. | Wake → defended → steady | Put back to sleep = Ruth's word, the lesson ends 'later' and restarts on the next wake. Window 150 s. |
| L10 | Walk them home (gate) | Ruth | someone steady | Take their hand (that row is marked in their menu). Follow the gold THE WAY OUT marker. Tuck them in a doorway when a Watcher turns. | The first one out | Lost = Ruth's word. The marker shows at rung 1. The idle ladder resets on real progress. A gate has no window. |
| L11 | The voice in your ear | Max | a calm moment after the first one out | Ask him for hack 1 (FREEZE CAMERA) by number. Then take his offer on Y / D-pad down held / the offer pill. | Asked, then offer taken. The first offer is free. | If the offer is ignored he repeats it once, then lets go ('later'). Window 120 s. |
| L13 | The count | Max | Control's count | Each turn shows UNSEEN or SEEN. Be out of sight: a roof, a corner, his static, a looped camera. | 3 unseen turns | Seen too often = Max's word, met but not learned. Keeps running while she plays Max (never paused). |
| L14 | Max's chair | Max | after meeting him at the console | Go back in, Tab to be him, look along the street, freeze a camera (1), stand up (F), go back (Esc) | All steps. Tabbing back to Iris early rewinds to the Tab step. | Window 300 s. If no camera is in reach, the camera step is skipped. The card follows him onto his feed and into the Hall. |
| L15 | Walk them out, together | Max | someone steady after the meeting | His escort hacks: 5 MASK, 6 DOOR OUT, his pull. Those offers are pinned first and come sooner. | Any escort hack used | A missed offer is repeated once. Out alone = met, not learned. |

## Also in this batch

- **Batch E QA:** the gate fight lessons (L4–L6) now pause for a real Watcher. Its own Watcher holds its blow and circles until the real fight is over (`u.lessonHeld`).
- **D-1 leftover:** on touch, the button a step is about pulses with the same ring a new button gets, and only while the card is up (`touch.js spotlight/spotlit`).
- **One at a time:** a story event takes over the street from a lesson that was only waiting for calm. That lesson comes back later, still unmet. Firm lessons (the gates, the count) are never pushed aside.
- **Old saves:** a save from before lessons existed is read for what it proves. Someone out → L8–L11 learned. Two out → the count. Met Max → the chair. Both → together.
- **Hooks added:** events `doubt shut argued wakeStart wakeOff talk gripBroken hand hide asked offerTaken offerGone countStart pulse metMax switch switchNo maxUp`, plus `G.on.talkLesson` (the lesson line on the conversation card) and `G.on.offerPin`. Story's switchTip stays quiet while lessons are on.
- **Fix:** Max's chair now updates while she is in the Hall (`story.js`: `updateLessons` on the Hall path).

## Tests

- `tests/lessons-d2.test.mjs`: 13 tests (pass, soft fail, skip and "I've played" for each lesson; preemption; the gate pause; the touch pulse; saving). All 13 fail on the base and pass here. 20 runs, none flaky.
- `tests/lessons.test.mjs`: numbering and control checks extended to the new lessons.
- `tests/lessons.smoke.mjs`: the bot now teaches, proves, skips and ignores all seven. Ignored, the gates pass by the story's own exits and the rest let go. Seed 7 gives teach 3333333 · prove 3333333 · skip sssssss · ignore 3 3 2 m 3 m m.

## Owner calls

1. **Count banner (src/arc.js:57)** still says "Max's static (2)", but his static is no longer hack 2 on the shared list. I didn't change it because it belongs to the arc text. Suggest "Max's static" with no number.
2. **L11's first offer is free** (Max: "first one on him"), so the lesson can't fail for lack of hack time. Is that OK?
3. **L14's camera step** is skipped when no camera is in reach of his line. The alternative is to wait for one, which could be never.
4. **L8 card in the conversation:** Ruth's line sits on the conversation card (gold, italic) and the row to try gets a gold bar. Outside conversations the normal lesson card shows. Check it in the browser for clutter.
5. **Pre-existing, not mine:** `SOLIDS=1 SEED=3 lessons.smoke` (ignore pass, the walls window) fails on the base the same way. SOLIDS isn't in the required runs for the lessons smoke.

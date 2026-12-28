# Batch I, stream iMsg: message timing

The goal: every line the player needs is shown in time and long enough to read. Nothing stale arrives late, and nothing contradicts the moment. Batch H's rule of one voice at a time still holds.

## How it works

`src/pace.js` (new) is a small timing layer under the three voices (Control `G.tallyLine`, Max `G.tickLine`, Iris `G.thought`). It only acts while the HUD is drawing: `takeTurns` calls `paceLines` every frame. Headless (the smokes and unit tests), lines replace each other as before.

- **Read time:** a line stays up for `readFor(text)` = max(2.5 s, letters / 17). This counts from when it is first actually on screen, not from when it was said.
- **Waiting:** a new line for a voice that has not finished being read waits in a queue (at most 3) and then gets its full time.
  - A warning (`urgent`) or the answer to a key press (`again`) goes straight in front.
  - The line it pushed aside goes back to the front of the queue and comes back from its start, never as its tail.
- **Deadlines:** a line not seen in time is dropped, not shown late.

  | Kind of line | May wait |
  |---|---|
  | Fight tip | 1.5 s |
  | About this moment (`now`) | 3 s |
  | Chatter | 8 s |
  | A plain thought | 10 s |
  | The script's own lines (`story`) | 20 s |

  A line with a `while` test is dropped the frame it stops holding. A line from another story step or the other world that is not on screen is dropped.
- **Feed (phone):** `takeTurns` drives the feed one row at a time, oldest first.
  - Each row gets its read time, counted only while it is the feed's turn.
  - Warnings come straight up.
  - A row that waited more than 8 s is let go.
- **Banners** (`src/banners.js`):
  - News that is not up within 8 s is dropped.
  - A teaching banner waits out a defence, the Warden, a talk, a scene and the Hall, and is dropped once its step has passed.
  - Two waiting teaching banners are folded into one card that stays up 10 s.
  - A line being read holds the next banner (teaching up to 6 s, news up to 3 s; warnings never wait).
  - A banner paused under a talk resumes only if it is unread, paused for less than 8 s, and still in the same step.

## Per item

- **A2: deadlines, minimum time on screen, no cut-line tails.** `src/pace.js` (all of it).
  - Wired into `src/state.js:80,107` (`tally` and `think` go through `sayLine` and return the line) and `src/tick.js` (`tickSay` returns the line and takes `now`, `story`, `dl` and `while`).
  - `src/ui/notices.js:110-131` (`paceLines` with what is shown).
- **A3: holds and repeats.**
  - CONTROL HEARD no longer holds Max's defence call: the stand line is `now` and has `while: G.stand?.who === a` (`src/tick.js:293`), so it is dropped when the defence ends.
  - The steady line has `while: following` (`src/tick.js:295`).
  - Waiting before IS STEADY is now at most 3 s for news (`NEWS_CHAIN`, `src/banners.js:90`); it was 6 s for everything (`CHAIN_WAIT`).
  - PUT BACK is no longer shown 15 s later: news is brought back only within `NEWS_FRESH`, and old news is dropped (`src/banners.js:41,51,100`).
- **A4: phone hints.** `src/prompts.js:37-39,56-58,95,101-102`.
  - Hack n reads "the HACKS button, then n".
  - The switch reads "the MAX button" or "the IRIS button".
  - The offer reads "the gold button"; Fighters reads "tap HACKS and choose Fighters".
  - `src/script/lessons.js:127` keeps the offer line within the 12-word limit on touch.
  - Test: every touch hint names a label that is on screen.
- **A5: the stage-5 banner ate Max's how-to, Control's line and the trip offer.**
  - The banner now waits out the Warden (`busy()`, `src/banners.js:38`) and a talk.
  - Control's Warden line (`src/story.js:139`) and the arrival lines (`src/arc.js:193-194,206`) are `story`, and hold only in step 5.
  - Max holds his offer until he has finished his sentence (`midLine`, `src/tick.js:207`). The offer expires when its line is dropped (`src/tick.js:214-215`).
- **A6: teaching banners.** They are dropped once their step has passed, held during the Warden and scenes, and folded into one card (`src/banners.js:36-41,98-120`). `bannersWord` unfolds a folded card for a checkpoint.
- **A7: fight tips.** `src/story.js:547` adds `now: true, tip: true` (1.5 s deadline) and an `onDrop` that resets the tip so it can fire again. A tip pushes the other voices aside: `turn.tip` at `src/ui/notices.js:110`.
- **A11: tests and tools.**
  - `tools/ux/sim.mjs`: the same-frame banner asserts now say "within BANNER_SOON s" (`:146,579,790`), and every line said or dropped is logged (`:155`).
  - `tools/ux/pacing.mjs` (new) counts flash, short, late, lost and dropped lines, has a `LIMITS` table and a `--check` flag.
  - `tests/pacing.smoke.mjs` (new) runs it on seeds 3, 7 and 11, plus SOLIDS=1 TRAFFIC=1 on seed 3.
- **A12: after the dream, the taunt, and the blank objective.**
  - The dream thought is `first` (the other voices wait for it) and `story` (`src/story.js:191`).
  - The AUTOPILOT taunts are skipped while `autoLock` is on (`src/story.js:1021`).
  - The objective on the stay path is `STAY_WORDS` (`src/story.js:486,492,508`).
- **A13: the hint ladder on resume.** `src/guide.js:82-84,103,143`, and `resumeStory` sets `resetGuide().resume = true` (`src/story.js:868`).
- **A14: pages already read.** `src/readpages.js` (new) keeps a hash per page under settings key `pagesRead`.
  - `src/ui.js:65` marks a page read when you advance past it.
  - `src/ui.js:73`: Esc, pad B or touch SKIP on a page read before skips to the first unread page. It stops at the choices page, or ends the talk, and runs each skipped page's `onPage`/`onEnd`.
  - `src/ui/screens.js:276-277` draws the hint.
  - All content is kept. I did not split Ruth's long Hall speech into beats; it seemed risky for the ordering in the story smoke.
- **A15: Max's steady line, Ruth's burst, the lamp line.**
  - The steady line no longer repeats the banner (`src/tick.js:295`).
  - Ruth's 4-row burst: on a phone the feed now shows one row at a time, each for its read time (`pickRow`, `src/ui/notices.js:143`). On desktop the feed is a list, so this is unchanged.
  - "The camp wants you at the lamp" is now in the objective: `MEETING_TAIL` (`src/story.js:484,1047`, using `meetingCalled` at `src/camp.js:203`).
- **Also fixed:** Max's voice in the Hall was never drawn ("This is the Hall..." was lost). `heardMax` (`src/ui/notices.js:75`) draws him in the Hall when you are Max on his feet.

## Before and after (`tools/ux/pacing.mjs` on `tools/ux/sim.mjs`, LESSONS=teach)

What the columns count:

- **flash:** a line up for under 1 s.
- **short:** a line up for less than its read time.
- **late:** first shown more than 10 s after it was said (20 s for the script's own lines).
- **lost:** said, never shown, and never dropped.

| Run | Before (flash / short / late / lost) | After (flash / short / late / lost / dropped) |
|---|---|---|
| Seed 3 | 17 / 18 / 7 / 24 | 7 / 6 / 0 / 0 / 58 |
| Seed 7 | 21 / 15 / 11 / 28 | 5 / 9 / 0 / 0 / 61 |
| Seed 11 | 16 / 13 / 7 / 26 | 7 / 10 / 0 / 1 / 59 |
| Seed 3, SOLIDS=1 TRAFFIC=1 | 19 / 18 / 10 / 27 | 8 / 9 / 0 / 0 / 56 |

- The "before" build failed the sim's own steady-banner check (16 s); it was run with BANNER_SOON=40.
- After: the steady banner is up within 0–0.8 s.
- `LIMITS = { flash: 14, short: 16, late: 2, lost: 3 }`. The before numbers fail on late and lost.
- What is left among the flashes: lines cut by a warning (Control's "Please do not wake them" when Max calls one coming), and phone feed rows pushed off by a warning row.

## Tests

- New: `tests/uxI-msg.test.mjs`, 22 tests covering pace, banners, phone words, pages read before, the guide on resume, the story's words and the pacing tool. New: `tests/pacing.smoke.mjs`.
- Changed on purpose:
  - `tests/touch.test.mjs`: the Fighters words. The turn-taking test's thought is now marked `story`, because a plain thought not seen in 10 s is now dropped.
  - `tests/uxA.test.mjs:189-192`: `tickSay` returns the line.
  - `tests/spine.test.mjs`: no autopilot taunt while Control holds her hands.
- Full suite: 1294 tests, 1294 pass, 0 fail. All five smokes pass, and so does TRAFFIC=1 SOLIDS=1 SEED=2 story. `node tests/pacing.smoke.mjs` passes (about 36 s).

## New or changed words the player sees

- Max: "Good. Now the tower. I have your back the whole way."
- Objective while Control holds her hands: "Control has your hands. It is walking you to the café", then "Your hands are your own again".
- Objective tail: "  ·  the camp is meeting at the lamp".
- Talk hint: "SKIP, READ BEFORE".
- "Sometimes I have an idea. Then you press {offer}."
- Phone: "the gold button", "tap the gold button", "tap HACKS and choose Fighters", "the HACKS button", "the HACKS button, then n", "the IRIS button", "the MAX button".

## Files outside message logic

- `src/ui/screens.js`: the skip hint and its touch zone (near iCam's area).
- `src/ui.js`: the skip key in `updateDialog`.
- `src/state.js`: `tally`/`think` return the line; feed de-dupe.
- `src/camp.js`: `meetingCalled`.
- `src/lessons.js`: banner life.
- `src/arc.js`, `src/climax.js`: story flags.
- `tools/ux/sim.mjs`.

Possible overlaps:

- With iLows #3: `busy()` now includes `G.beat`, so a RANK banner waits out the count.
- With iLows #4: `meetingCalled` reads the camp relay.

## Doubts

- Phone feed: I changed `fit` so the row on screen keeps its place until it has had its read time.
- The pacing numbers come from the bot's compressed play. A real player is slower, so expect fewer drops.
- I did not split Ruth's Hall speech into beats.

## Review fixes (second pass), then merged with iAll

1. **No gold button on the phone.**
   - On a phone, `{offer}` now names the offer's own label while one is up ("Tap DOOR OUT"), and otherwise says "Max's offer" (`src/prompts.js` `offerWord`).
   - I did not use "the button above HACKS": the column is placed wherever there is room (`src/touch.js` `columnAt`), so that position is not always true.
   - Buttons with no fixed word are described instead: "the action button", "the ≡ button", "the ✕ button".
   - Hack n reads "the HACKS button, then number n".
   - The test checks every hint against the real plate words (`src/touch.js` `PLATES`, newly exported).
2. **A `first` thought or a fight tip now holds the other voices only for its read time** (`unread(th)`, `src/ui/notices.js`). In the dream, Control is shown after her thought; in a fight, Max's instruction is shown once the tip has been read.
3. **Story lines are never dropped for waiting.** They go only when their step or world passes or their `while` test fails (`src/pace.js`). A queued line is dropped the moment its moment goes.
   - The Warden's "The café table is empty…" now goes `first` (`src/arc.js`).
   - A test plays `setStage(5)` through the real `takeTurns` and checks every story line is shown.
4. **News banners that tell the player what to do** (STEADY, AWAKE, PUT BACK, IS DOWN) now carry `how` and a `holds()` test. They are dropped only when `holds()` fails; plain news counts its 8 s only while the screen is free.
   - News brought back after being pushed off waits behind newer news.
   - A folded card keeps a kicker only if both banners share it.
5. **Skip has its own control.** Z on keys, X on a pad, or the "SKIP · ALREADY READ" chip on the phone; Esc and B keep their old meaning.
   - Pages are keyed by scene, speaker and text.
   - `skipRead` decides each page only after the previous page's `onPage` has run.
   - Read pages are still kept across a new game, on purpose.
6. **A line Max never got to say** (dropped before it was seen) no longer counts as said: it clears `lastSaid`, its `k.said` key and the naming flag. A line he logs goes back to the top of the feed unread, so the lesson fallbacks still reach the player.
7. **A phone feed row a voice talks over** is only done once it has been on screen for its read time.
8. **Tests.**
   - `tests/uxI-msg.test.mjs` is rewritten.
   - New `tests/uxI-msg2.test.mjs` (10 tests) drives the real `takeTurns` and story code: the dream, a fight tip plus Max, the step-5 opening, defence and steady, dropped lines, Continue (via a real save), instruction news, the meeting tail, a fight tip that resets, and `unsay` on a queued line.
   - Checked against the pre-fix commit 903ee2a: all the changed behaviours fail there. The steady, meeting, Continue and tip-reset tests replace regex checks for things fixed in the first pass; they pass on 903ee2a and fail at base, where src/pace.js does not exist.
   - Both files pass 20 times in a row.
9. **Wording:** "SKIP · ALREADY READ", "the HACKS button, then number n", and the folded-card kicker rule.
10. **Merged `iAll`.**
    - `src/banners.js`: kept iLows' wait for the count and seam run (`G.beat`) alongside the Warden, talk and scene holds.
    - `src/tick.js`: kept iCam's `naming` flag. `unsay` also takes a still-queued line out of the queue (`src/pace.js` `unqueue`) and leaves a line that is already over alone.
    - `src/switching.js`: the ask is the line `tickSay` returns, which may still be queued.

After the merge:
- Full suite: 1348 tests, 1348 pass, 0 fail.
- Story, resume and TRAFFIC/SOLIDS story smokes for seeds 2 and 7 pass, and lessons 7 passes.
- **Lessons SEED=2 fails** with "the story is unchanged by the replay" (`maxNamed` true → false). It fails the same way on iAll itself at e994d91, without this branch; it comes from iCam's replay `unsay` taking Max's introduction away. Not fixed here.

Pacing (flash / short / late / lost), before → after the merge:

| Run | Before | After the merge |
|---|---|---|
| Seed 3 | 17/18/7/24 | 9/8/0/0 |
| Seed 7 | 21/15/11/28 | 6/13/0/0 |
| Seed 11 | 16/13/7/26 | 8/10/0/0 |
| Seed 3, SOLIDS TRAFFIC | 19/18/10/27 | 7/9/0/0 |

New files touched outside message logic: `src/pad.js` (dialog X → Z), `src/touch.js` (the `PLATES` export), `src/persuade.js` (`how`/`holds` on banners), and `src/story.js`, where `setStage` is now exported for the tests.

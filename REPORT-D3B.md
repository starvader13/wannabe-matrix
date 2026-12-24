# Batch D-3b: lesson mastery (the LESSONS page, replay, Trials and Bets, Assist)

Branch `batchD3b`, off live `02a8b5e`. Design: `run9/story/lessons-design.md` §3.4 (rung 3), §3.5, §3.6–§3.8, §4 (each
lesson's Trial / Bet), §5. Built beside D-3a (L16–L25, in `run9/batchD3a`). Original game only: no training space,
no programs. Replays happen in the real Quiet Yard, and Ruth keeps score in chalk.

## What the player sees

1. **Field notes (H) open on a new first page, LESSONS,** once a lesson has been met. It is Ruth's chalk on a slate,
   in the lesson card's style. Each row shows:
   - the lesson's number and name;
   - its chalk grade (1–3 strokes);
   - how it stands: "Learned with Ruth", "Skipped: replay any time" or "Not yet";
   - **REPLAY**;
   - its **TRIAL** (Ruth's) or **BET** (Max's), with the best grade in chalk.

   Story moments (the first conversation, the walk home, the count, the walk out together) say "comes again in the
   story" instead of REPLAY.
   - **Keys:** ↑ ↓ choose a stop, Enter takes it.
   - **Pad:** the D-pad or stick chooses, A takes it.
   - **Touch:** tap the stop.

   Nothing is chosen when the page opens. So Enter still closes the notes, and a dodge mashed into the pause takes
   nothing. A stop that can't be taken now says why under its row in gold italics (e.g. "Not now: not while you are
   hunted"). The list scrolls with the choice. Rows are at least 44 px on touch and fit 667×375.
2. **Replay** works only when it is safe:
   - no stand, no count or seam run, no Warden;
   - not hunted: no Watcher on her and heat under 30;
   - in the City, as Iris, past Ruth's fight (stage ≥ 4: stage 3 is the fight itself);
   - nobody following her, no lesson running, no scene or fade.

   **Ruth's replays** fade to the Quiet Yard (the same 1.2 s fade as the story's), with Ruth there. The card reads
   `RUTH · REPLAY · THE GAP`. Then a fade takes her back to where she stood.
   - Fight lessons keep a practice Watcher about.
   - L4 starts on its dodge step (she is already in the yard).

   **Max's replay** (his chair) puts him straight at his console and opens on the feed step. If he can't sit down, it
   opens on the Tab step.

   **The voice in your ear** replays where she stands, over the line.

   **What a replay can and can't change:**
   - It never changes the story. Watchers beaten, strikes, tips, coins, her pistol, Max's cooldowns and the "I've
     played" counters are all put back.
   - Hack time it spent comes back, and what a lesson gave free (Max's free ask and free freeze) goes again. Normal
     refill carries on.
   - A checkpoint written mid-run saves the story as it stood before the run.
   - It can only *raise* the lesson's grade, and it never runs on into the next lesson.
   - Replaying a skipped lesson and passing it makes it learned.

   **Leaving a replay:** hold Backspace, or use the pause menu's "Leave the replay". That marks nothing. If the story
   takes the street (a stand, a set piece, the Warden, a real Watcher), the replay gives way at once and cleans up.
3. **Trials and Bets** (optional, never block anything):
   - **L6 "Five without a mark"** (yard): beat three *ordinary* Watchers (not the slow lesson kind, no pistols).
     Grade 3 = no hit, 2 = one, 1 = more.
   - **L7 "Tower to café"** (fade to the tower's foot): roofs only to the nearest café 250 px or more away, under 30 s.
     The café is marked in gold. The street touched for more than 0.3 s after the first climb ends it. Grade 3 under
     20 s, 2 under 25 s, 1 under 30 s.
   - **L12 "Between two ticks"** (yard): two lesson Watchers, one full meter. She has 6 s to switch Focus on. After
     that, more than a second out of it ends the Trial. Graded by hits taken.
   - **L11 Bet "Shoestring"** (armed, settled live): the next sleeper out spending under 40 hack time. Grade 3 under
     20, 2 under 30.
   - **L14 Bet "Three blind corners"** (armed, settled live): three different cameras frozen, then the next one out,
     under 60 hack time. Grade 3 under 30, 2 under 45.

   **How Trials and Bets run:**
   - A Trial runs like a replay: same safety rules, story untouched, fade back. Its card shows the tally or the clock.
     A knockout ends it ungraded (Ruth: "Up. That one does not count."), with no strike and no trip home.
   - A Bet is armed from the page and shows as one slim line (`MAX · BET · SHOESTRING 12 / 40`). It is settled by the
     next walk out, for real. The pause menu can call it off.
   - The best grade is kept, never lowered, saved and shown on the page.
4. **Settings › PLAY › Assist** (both off by default):
   - **Timing assist.** This is the old "Wider dodge window" row, reconciled into one row (same storage key, so older
     visits keep their choice). It makes the late-dodge window ×1.6 and lesson Watchers' wind-up ×2.
   - **Slower world.** The City runs at 0.8 speed. The game's step and clock are scaled in the loop; the Hall is not
     slowed.
   - **At a lesson's third rung,** the card offers the timing assist next to Skip, as it did since D-1. Taken there,
     it lasts that lesson only.
   - **The Warden:** the ×2 wind-up only ever touches lesson Watchers. The Warden changes only if the player turns a
     setting on for good.
5. **Field notes power rows:** Dodge, Strike, Roofs and Rank 1 (Focus) get a line under them: "Learned with Ruth ·
   |||" (the lowest grade of their lessons) or "Not yet learned". Ranks 2–5 light up the moment D-3a's lessons (`air`,
   `wall`, `traffic`, `palm`, `hand`, `touch`) exist in `DEFS`. Until then they say nothing.

## Built

| Part | Where |
|---|---|
| **Mastery data.** How each lesson replays (`REPLAYS`); the Trials and Bets (`TRIALS`, `addTrial`). | `src/trials.js` (new) |
| **Mastery runner.** Page model, safety gate, replays and Trials (fade, snapshot, restore), Bets, Assist's `worldRate`, power notes, the `lt` save. | `src/mastery.js` (new) |
| Words (≤ 12 words a line, three devices where needed). | `src/script/mastery.js` (new) |
| **The LESSONS page:** drawn each frame over the notes' cached paper, with touch zones per stop. | `src/ui/lessons-page.js` (new) |
| Notes: the LESSONS page as page one, the power rows, the cache key. | `src/ui/reference.js` |
| The card: REPLAY in its head, the Trial card, the Bet strip, DONE / NOT THIS TIME. | `src/ui/lesson.js` |
| **Lesson hooks (kept small for the D-3a merge).**<br>• New block at the end: `replayBegin`, `replayPass`, `endReplay`, `replaying`.<br>• Seven one-line guards: `shown`, `pass`, `end` (met), the two stage checks in `updateLessons`, `skipLesson`, `trigger`, `calm` (`LS.busy`). | `src/lessons.js` |
| **Story hooks:**<br>• `tickFade` runs a fade's `then`;<br>• `playerKO` → `runSafe` / `runKO`;<br>• `initMastery`, `updateMastery` (street and Hall);<br>• `G.on.toMax` / `toIris`;<br>• capture → `masteryCapture`. | `src/story.js` |
| `wdt = dt * worldRate()` for `G.t` and `update`; `masteryBack` / `initMastery`; LESSONS page keys (an Enter the page used is not also a close). | `src/main.js` |
| `lt` (optional, `/^[0-3]{1,40}$/`). | `src/checkpoint.js clean` |
| `assistSlow`. | `src/settings.js` |
| Assist rows; replay's "Leave the replay"; Trial and Bet rows in the pause menu. | `src/ui/menu.js` |
| `lessonWind()`: a lesson Watcher's wind-up, ×2 under the timing assist. | `src/mind/fight.js` |
| Notes: A, D-pad up/down and stick up/down. | `src/pad.js` help map |

**Adding a lesson's Trial (for D-3a): data only.**
- `REPLAYS.air = { place: 'yard', foe: true }`
- `addTrial({ id, lesson: 'air', kind, place, window, setup, update, on: { anyBusEvent(T, ...args, api) }, grade, tally })`
- its words in `TRIAL_LINES[id]`

The runner wires any bus event a Trial names. The page, the save (`lt`, one character per `ORDER` slot) and the card
pick it up. One test adds a made-up lesson this way.

**Saving:**
- `lt` is the best Trial/Bet grade for each lesson in `ORDER`.
- Old saves have no `lt` and read as untried. A bad `lt` is dropped. Saves from before lessons still fill the page
  from what `lessonsBack` works out.
- A run in progress is never saved. After a reload she is where the story put her. An armed Bet is not saved either:
  re-arm it.

## Tests

- **`tests/lessons-d3b.test.mjs`: 16 tests,** all failing on `02a8b5e`. They cover:
  - page contents and drawing on keys, pad and touch;
  - phone fit;
  - page keys and the pad (nothing chosen at first, why-not shown);
  - every replay gate;
  - a replay leaving the story byte-identical (a mid-run checkpoint too) and raising, never lowering, the grade;
  - a skipped lesson becoming learned, leaving marking nothing, the story pre-empting a replay cleanly;
  - Max's console replay;
  - each of the five Trials and Bets (grades saved and resumed, never lowered);
  - a knockout in a Trial;
  - data-driven Trials;
  - Assist (default off, ×2 wind-up for lesson Watchers only, the slower world, one reconciled row);
  - power rows;
  - old saves.
- **20 runs: 0 failures.**
- **`tests/lessons.smoke.mjs` gets a `mastery` pass.** From a step-4 save it:
  - refuses a replay while hunted;
  - replays L5 in the yard (the bot dodges late);
  - replays the skipped Focus lesson, which becomes learned;
  - tries Five without a mark;
  - arms and calls off a Bet.

  After each run it asserts the story is unchanged and she is back where she stood, and that `lt` round-trips.
- **Tests updated for intended changes:**
  - `lessons.test.mjs`: the PLAY row is "Timing assist" now;
  - `touch.test.mjs`: the new `assistSlow` setting;
  - `pad.test.mjs`: A under the notes is NavOk, used only on a chosen LESSONS row;
  - `switching.test.mjs`: main's `update(wdt)`.

**Results:** see the bottom of this report.

## Owner calls / notes

1. **Replay starts at stage 4, not 3.** Stage 3 *is* Ruth's fight. A replay then would race the story's own exit, so
   the page says "after Ruth's fight".
2. **Story moments are not replayed.** These are Listen, Stand over them, Walk them home, The count and Walk them out
   together: each needs a real sleeper or a set piece. The voice in your ear replays where she stands, since it is
   Max over the line.
3. **"Five without a mark" uses three Watchers** (the design's text). The name is kept as written.
4. **"Tower to café" picks the nearest café at least 250 px from the tower.** On some layouts 30 s over roofs may be
   hard. It is optional and never blocks anything.
5. **Slower world is 0.8 and, as a setting, it is "for good"**, so it slows the Warden too (said on the row).
6. **Not done:**
   - a separate "Lessons" row in the pause menu (design §5.4.6): "Field notes" opens on the LESSONS page already, and
     the menu stays short;
   - a browser check (no browser was to be launched).
7. **Merge with D-3a:**
   - `src/lessons.js` changes are the seven one-line guards plus a block at the end.
   - `src/script/lessons.js` is untouched.
   - D-3a's rank lessons get the power rows automatically, and their Trials ("Never touch the street", "Into the
     wall", "One hand, one stand") are a few lines each in `src/trials.js`.

## Results

- **Full suite:** 1089 / 1089 pass (base was 1073; +16 new).
- **Smokes:** 30 / 30 pass. That is SEED 1 2 3 7 11 × six smokes: story, resume, SOLIDS=1 story, TRAFFIC=1 SOLIDS=1
  story, lessons (now with the `mastery` pass), SOLIDS=1 lessons.
  - The mastery pass printed "gap 3 · focus 3" and "kills kept" on every run.
  - The bot passed Ruth's Trial on some seeds (best 3) and failed it cleanly on others. Either way the story was
    unchanged.
- **`tests/lessons-d3b.test.mjs` 20×:** 0 failures.

## Review fixes (Grok review: 4 HIGH, 1 MEDIUM, 1 LOW)

Each fix has a test in `tests/lessons-d3b.test.mjs` that fails before the fix.

- **H1, roofs:**
  - A run keeps her roof and roof height. A replay started on a roof brings her back onto it.
  - No replay or Trial starts mid-climb, mid-leap, mid-vault, mid-dodge, while landing or while dropping ("once both
    feet are down").
- **H2, what a run puts back:** looped cameras (`frozen`, `spot`), TRACE and a cut line (`deep.trace` / `shut`),
  Wanted (`heat`), and her exact health (a free patch-up no longer stays).
  - An upload the run started is dropped, so `land()` can't fire after the restore.
  - An upload already on its way before the run is left alone.
- **H3, Trial Watchers are practice everywhere:**
  - `reinforce()` is not set off by them, woken friends don't join, camp fighters ignore them (`src/agents.js`).
  - Anything real that arrived during a run is sent off at the end, and its host let go.
- **H4, Bets:** no Replay or Trial while a Bet is on ("not while Max's bet is on"), so practice can't count toward it.
- **M1, slower world:** it now also holds while Max watches the street on his feed. Only walking the Hall runs at full
  speed.
- **New guard test:** a diff of the whole saveable state before and after a replay and a Trial: sleepers, politics,
  Wanted, TRACE, cameras, hosts, health, roof.
- **LOW, not done:** caching the page model. It is about 12 rows, built only while the notes are open (15–30 fps), so
  there is little to gain. A cache keyed on `masteryKey` would also hide the live why-not reasons, which depend on the
  street.
- **Test updated:** `lessons.test.mjs` M2's source pattern now accepts `f.trial`.
- **After the fixes:** full suite 1095 / 1095; 30 / 30 smokes; `lessons-d3b.test.mjs` (22 tests) 20×, 0 failures.

# Batch D-1: interactive lessons, wave 1 (runner, chalk card, Quiet Yard, L4–L7, L12)

Branch `batchD1`, from `merged`. Design: `run9/story/lessons-design.md`, in its "Batch D-1" build order.
Nothing here copies The Matrix. There is no training space, no sparring or jump program, and no pills. Every lesson
happens in the real City, and Ruth keeps score in chalk tallies.

## What a new player sees in the first 10 minutes (Teach me as I go)

1. **New Game asks one question:** "Teach me as I go" or "I've played games like this", each with a one-line note.
   Enter (or A, or a tap) picks the first answer. Esc backs out. START OVER on a kept save asks the same question.
2. **The first afternoon is unchanged** (the clock tower, clues, Control). Batch C's guide already teaches it.
3. **At the first Watcher fight,** the objective reads "Ruth's lesson: beat the Watcher" and a chalk card comes up
   under it: `RUTH · LESSON 4 · READ THE SHOULDER`, the goal, and Ruth's line quoted in serif italic. She walks
   to **the Quiet Yard**, a courtyard near the clock tower that stays clear of traffic. A gold "GO HERE" ring
   marks it. Then one Watcher practises on Iris there.
4. **The fight is taught in three lessons:**
   - **L4:** three clean dodges, each marked CLEAN, HIT or EARLY over her head.
   - **L5:** two perfect dodges ("between ticks").
   - **L6:** a counter, a combo and a kick, then beat the Watcher.
   Each lesson ends with LEARNED and a 1–3 chalk tally for 3 s.
   - **Being knocked out costs nothing:** Ruth says "Up. Again." and the Watcher steps back.
   - **Help climbs a ladder:**
     - fights: 25/50/80 s idle or 2/4/6 misses;
     - places: 45/90/150 s;
     - rung 1 gives a plainer line;
     - rung 2 slows the Watcher's wind-up;
     - rung 3 offers the wider dodge window (E, or the pause menu).
5. **After the fight, two more lessons** wait for a calm moment (5 s with no one hunting her):
   - **L7, walls:** vault, climb, reach a roof, leap, come down, within 180 s.
   - **L12, Focus:** turn it on, land three blows in it, refill it with a perfect dodge, turn it off. A sturdier
     Watcher is sent for this.
   A lesson she ignores times out quietly. It is marked "met" and never asks again.

**"I've played" shows nothing.** No card, no walk to the yard, and no Watcher is sent. Each lesson watches her real
fights and moves, and passes the moment she shows the move. The card appears only if she stalls (rung 2).

## Built (per the D-1 build order)

| Part | Where |
|---|---|
| **Lesson runner.** <br>27 lesson ids in save order. Steps and checklists; passes, misses, idle time; the help ladder; skip; assist; pause rules: it pauses for dialog, fades, other realms and Control playing, and in teach mode for stands, beats and the registrar. | `src/lessons.js` (new) |
| **Lesson events, emitted only on state changes.**<br>• focus on/off/need/empty, dodge(late), perfect<br>• vault, climb, roof, climbOff, down, leap(kind)<br>• landed(kind, counter, focusOn) | `src/player.js`, `src/combat.js` |
| Words: every line is 12 words or fewer and comes in three device versions. Names come from `names.js`. | `src/script/lessons.js` (new) |
| **Chalk card.** <br>Quiet HUD with device words. It sits under the objective. Its small print shows the assist offer and the skip. The result card shows LEARNED / SKIPPED / ALREADY KNOWN plus the grade tally. | `src/ui/lesson.js` (new), `src/ui.js` |
| **Gold "GO HERE" marker.** <br>A ring, a tag, and an arrow at the screen edge; it also appears on the map through `G.goHere`. It is never green. | `src/ui/field.js lessonMark` |
| **Lesson progress is saved.** <br>`ls` is a short word, e.g. `T0000333300003`: mode T or P, then one character per lesson (0, 1–3, s = skipped, m = met). Saves from before this batch still load: progress is worked out from stage, rank, tips and freed people. | `lessonsWord`, `cleanLessons`, `lessonsBack`; `src/checkpoint.js clean()` |
| **Soft fail.** <br>A knockout during a lesson does not count (owner default 3). | `lessonSafe`/`lessonKO`, hooked in `story.js playerKO` |
| **Skip.** <br>Hold Backspace 1 s (keys), or the pause menu's "Skip this lesson" (pad and touch). Skipping a fight lesson skips the rest of the fight chain. | `skipLesson`, `lessonRows` → `src/ui/menu.js` |
| **Wider dodge window** (owner default 6). <br>Offered at rung 3 for one lesson; Settings › Progress can keep it on (`assistTiming`). It makes the window ×1.6. Owner default 5 (no gameplay bonuses) still holds: this is an assist, not a reward. | `src/player.js assist()`, `src/settings.js` |
| **Quiet Yard.** <br>A courtyard near the clock tower: a building face with no traffic around it, chosen once per city, with the plaza as fallback. Ruth walks there. | `quietYard()` |
| **Replay hook.** <br>`startLesson(id)` / `ORDER`. The Lessons page itself belongs to D-3. | `src/lessons.js` |
| **New Game question.** <br>Owner default 1. | `src/checkpoint.js titleRows/chooseRow`, `src/ui/screens.js`, `src/main.js` |

**Story gates (owner default 2: only 3 lessons block the story).** Wave 1 has a single gate: the fight lessons. They
hold stage 3's exit until the lessons are done, skipped or ignored. Then the story goes on: an ignored lesson still
passes once she has 2 kills. Walls and Focus never block.

## Tests

- `tests/lessons.test.mjs`, 13 tests:
  - registry, and words on all 3 devices;
  - no Matrix words in any line;
  - grades, the help ladder, assist;
  - timeout → met;
  - prove mode hides the card;
  - skip on keys and through the menu;
  - save round trip, `clean`, reading old saves;
  - the New Game question;
  - drawing the card;
  - soft fail;
  - the assist window ×1.6;
  - focus events;
  - the Quiet Yard.
- `tests/lessons.smoke.mjs`, a smoke in which a bot plays every lesson. Each pass runs in its own process:
  - **teach:** all graded 3, card shown about 40 s.
  - **prove:** the card is hidden unless she stalls; the passes come from her own play.
  - **skip:** `T0000ssss0000s`, and the story goes on.
  - **ignore:** nothing is blocked, 2 kills, `T0000m01m0000m`.
  - **resume:** L5 restarts after a reload, L4 is kept, and an old save loads.
  It passes for SEED 1 2 3 7 11, with SOLIDS on and off.
- The story smokes don't change by default. `LESSONS=teach|prove` is opt-in.
- **Tests updated for intended changes:**
  - the New Game question now needs one more Enter/A in `checkpoint`, `pad-scene`, `spine-scene` and `scene`;
  - `touch` gains the setting `assistTiming`;
  - the tool scripts that log in (`tools/cam/probe.mjs`, anim, perf, touch) answer the question. probe answers
    "I've played", so nothing is staged around its camera checks.

**Results:**
- Full suite: 971 / 971 pass (after the review fixes below).
- Smokes: 20 / 20 pass (SEED 1 2 3 7 11 × story, resume, SOLIDS=1 story, TRAFFIC=1 SOLIDS=1 story).
- Lesson smoke: passes for every seed.

## Browser check

Checked in the owner's Chrome, one tab, muted server on port 5293. Screenshots are in `run9/batchD1-shots/`:
- `title-question.jpg`
- `l4-follow-ruth-quiet-yard.jpg`
- `l4-quiet-yard-dodge.jpg`
- `l4-dodge-card-tally.jpg`
- `pause-skip-and-wider-gap.jpg`
- `l12-focus-card.jpg`

The first yard pick was a kerb by a junction. It now counts road tiles against a spot and picks a courtyard on
grass.

## Owner calls / notes

1. **Skip on keys is "hold Backspace 1 s"** (the design left the key open). Pad and touch skip from the pause menu.
   A held button on the pad would be possible, but every pad button is already taken.
2. **Walls window is 180 s and Focus is 240 s** before an ignored lesson quietly goes "met". In "I've played" mode
   the windows are ×3, because those lessons only watch her real fights and moves.
3. **The Focus lesson's Watcher has 110 hp** (it sends up to 8), so three blows inside Focus don't kill it before
   the refill step.
4. **If she beats L4's Watcher early, one more is sent, once.** After that the chain passes on what she showed.
5. **The touch spotlight pulse (§4.3) is not done.** On glass the card and the gold mark do the job. It is queued
   for D-2.
6. **Left for later waves:**
   - D-2/D-3: the Lessons page and replay UI, Max's console lessons, and the rest of the 27.
   - Here only the hooks exist (`ORDER`, `startLesson`).

## Review fixes (2026-12-24, Claude review: "do not ship yet")

Each fix has a test in `tests/lessons.test.mjs` (5 review tests). All of them fail on the first D-1 commit.

- **M1:**
  - A knockout is free only when her own lesson's Watcher put her down, and only while that lesson runs for real: not paused, not watch-only, and in the City. `playerKO` now passes the attacker.
  - Focus (and any lesson other than the fight lessons) ends as "met" once the stage is no longer 4.
- **M2:**
  - The Focus lesson counts its own Watchers whoever they are fighting, and sends a new one only when none is left.
  - A lesson Watcher that someone else hits keeps targeting Iris.
  - Woken people and allies leave lesson Watchers alone.
  - Lesson Watchers spawn quietly, so Max doesn't call each one out.
- **M3:** No E prompts show while the card is up and a lesson Watcher is on her, so E goes to the wider-gap offer.
- **L4:** The Backspace skip is checked after the pause check, and only while the card is up.
- **L5:** When a lesson ends, Ruth stops walking.
- **L6:** Ruth's slow also applies to Watchers that arrive after the help step.
- **L8:** `begin()` does nothing while a lesson is already running.
- **L7:** "I've played" shows no skip row and no LEARNED / SKIPPED / ALREADY KNOWN word unless the card was shown. The "already knew that one" feed line is also Teach-only now.
- **L9:** The walls intro line is now: 'Every brick here was laid by a rule. Rules have gaps.'
- **Card height:**
  - The objective shrinks to one line while the card is up.
  - The Batch C action prompt ("SPACE Dodge now") is hidden under the card, because the card already names the key.
  - The skip small print shows only in the lesson's first 8 s, once help has climbed a rung, or with an offer.

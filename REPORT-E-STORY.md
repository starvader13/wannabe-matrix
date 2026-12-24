# Batch E, story half: report

Branch `batchE-story`, off 7b92b94. I stayed out of the UI builder's items (callouts, audio settings, menus/pause/title,
map labels, camera, HUD wording). The only UI files I touched are two small hooks for the help ladder: `src/ui/field.js`
`guideMark` (stage 1 and the faint rung) and `src/render3d.js` (a gold floor mark in the Hall, sharing the camp marker's
drawing code). Neither touches the callout or HUD layout code.

## Commits
- 37ab2de: act-2 wake defence and seam run staggered; the step-4 objective is one clause and the most urgent goal wins
- 3687bf2: convinced sleepers wait for Iris and face her; the wake prompt reaches 90 px and the wake channel holds over it
- cc2133f: help ladder for stage 1 and the Hall
- e880b95: lessons stand aside for a real fight (L12), Quiet Yard soft leash, L4 cue and window, stand-in naming, breaker counts, tower/cot double-tap guard
- (final) this report

## Items
**E1 Act 2 stagger (done).** `src/arc.js`: if a wake turns into a defence while a set piece is running, the set piece
is put back at the front of the queue with its counters undone, and Max says "The seam can wait. Keep X safe." No set
piece starts during a wake channel, a defence, or while anyone woken is still inside (`busyRescue`). It starts about 8 s
after the walk-out. `src/persuade.js` flow: the defence line is now `Defend <name> · 2 Watchers coming / 1 Watcher left /
grabbed · 2s`.

**Overlong objectives (done).** `src/story.js stepFourLine`: one clause, in this order: defence, then set piece, then the
rescue step. The meeting with Max is the line only while nothing more pressing is on (step 1). Before, it was tacked
onto every step. Flow lines are shorter too: `Wake Naoko · 1 Watcher will come`, `Answer Ines`, `Fetch Cass, then the
clock tower`. The freed count stays on the end.

**E5 Stage 1 and Hall ladder (done).** `src/guide.js updatePlaceGuide`, with leads from `src/story.js placeLead`: the hum
at the seam stone, then the stranger after the dream, then the lamp in the Hall, then her cot.
- 20 s: Iris has a thought and the objective names the place. Before that the screen stays silent, as designed.
- 40 s: a faint gold shimmer on the spot, with no words.
- 60 s: the gold ring, its name and the edge arrow.
- Conversations and fades hold the ladder. In the Hall, the ladder's lamp nudge replaces the old 40 s "waving you over" feed line.

**E6 Convinced sleepers wait (done).** `src/agents.js`: at doubt 3/3 (step 4) they stop their day. They stay where they
were convinced (`convAt`), walk back if pushed off it, face Iris within 320 px, and show "waiting for you". The brain no
longer makes them avoid her. The wake prompt reach is now `WAKE_REACH` = 90 px (was 52), for convinced sleepers only.
The wake channel's break distance follows it (104 px; it was a fixed 64, which would have broken a wake started at
90 px). The feed now says "They will wait for you to wake them."

**L12 Lessons and real fights (done).** `src/lessons.js realFight()`. No lesson starts while a non-lesson Watcher or the
Warden targets Iris, at any distance. A running Teach-me lesson pauses: the card goes, its clock stops, and its own
Watcher drops its blow and circles. It resumes when the fight is over. While paused, a real knockout counts as a real
knockout.
Root cause found on the way: lesson Watchers were drawing Control's reinforcements (passers-by taken over), so real
Watchers kept joining Ruth's practice. Reinforcements now ignore lesson Watchers (`src/agents.js`). Without this the
paused Focus lesson never ran out in the lessons smoke.

**Stand-ins in the feed (done).** `bodyName()`: "Control stepped into Anouk's stand-in." The Watcher's name, "lost its
grip on…", and Max's "It just put on…" use the same wording.

**Breaker ending numbers (done).** `ENDING_1(promised, left)`: "twenty-one people sat up". The count is `G.pop − G.woken`,
the same two numbers the footer uses ("9 of 30 walked out with you").

**E double duty at the tower (done).** `SWAP_LOCK` = 1.2 s after crossing between worlds (the fade included). In that time
the other door's E does nothing. Any other deliberate E (talking to Max, for example) ends the guard early.

**Quiet Yard leash (done).** A lesson Watcher in the yard carries `u.yard`. When Iris is more than 70 px off the yard, it
circles to the road side of her and holds there. Its pressure, and her steps back from it, then point into the yard.
This only changes which way it circles and how fast, so the fight still plays the same.

**L4 dodge (done; my call).** New card line: "Wait for the lunge. Dodge as it comes." The two help lines changed to
match, as did Ruth's stage-3 line and the windup tip. From help rung 2 (Ruth's slow), the lesson Watcher follows a dodge
at 120 px/s instead of 260. The clean window grows from roughly the last 0.35 s to the last 0.75 s, so the slow helps
instead of catching early dodgers. L5 still teaches the true last-moment gap.

Skipped: none.

## Tests
- New, all failing on the old code: `tests/batchE-story.test.mjs` (11) and `tests/batchE-lessons.test.mjs` (5).
- Updated on purpose for the one-clause objective, where a waiting wake now wins over the Max meeting:
  - `tests/spine.test.mjs` (the meeting test)
  - `tests/story.smoke.mjs:785`
  - `tests/resume.smoke.mjs:155`
- Final, all on e880b95:
  - `node --test tests/`: 1004 tests, 1004 pass, 0 fail (baseline at 7b92b94: 988/988)
  - Seeds 1 2 3 7 11, all ok: `story.smoke`, `resume.smoke`, `SOLIDS=1 story.smoke`, `TRAFFIC=1 SOLIDS=1 story.smoke`, `lessons.smoke`
- No browser was launched. Browser QA should cover:
  - the gold shimmer and ring in stage 1 and the Hall
  - a convinced sleeper waiting
  - the L4 card in play

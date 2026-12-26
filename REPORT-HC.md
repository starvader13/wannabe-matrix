# Batch H · stream C — readability, phone layout, accessibility

Branch `uxC` (on `dodgeG`). Brief: `run9/briefs/uxC-readability.md`. Owner decisions honoured: declutter; green = goal/ally,
red = danger, gold = seams/lessons; phone MAX and Stop moved out to the edge near the map/menu, middle of the screen kept clear.

## Numbers (tools/ux/measure.mjs, busy street frame: sleeper prompt, long objective, Control talking, two feed lines, Iris hurt, every button)

| size | overlaps before → after | edge label on caption (/36) | min text px | texts | buttons in middle 35% | min button |
|---|---|---|---|---|---|---|
| 568x320 | 2 → 0 | 10 → 0 | 9.3 → 12 | 27 → 23 | max,use → none | 44 → 44 |
| 667x375 | 0 → 0 | 31 → 0 | 10.4 → 12 | 27 → 23 | max,use → none | 44 → 44 |
| 844x390 | 0 → 0 | 5 → 0 | 10.5 → 12 | 25 → 23 | max → none | 44 → 44 |
| 932x430 | 0 → 0 | 2 → 0 | 10.5 → 12 | 24 → 23 | max → none | 44 → 44 |
| 1280x720 (keys) | 0 → 0 | – | 11 → 12 | 20 → 20 | – | – |
| 2560x1440 (keys) | 0 → 0 | – | 22 → 22 | 20 → 20 | – | – |

Smallest touch zone (dialog / pause / settings / notes): 568x320 36.1 / 42.1 / 35.4 / 47.2 → 44 / 44 / 44 / 44 px;
667x375 42.3 / 49.3 / 41.4 / 55.3 → 44 / 49.3 / 44 / 44. Min text on those screens 9.8–12.8 → 12+.
("before" = commit 906e443 unpacked and measured with the same script: `SRC=… node tools/ux/measure.mjs`.)
In a fight the button names drop further (only the spotlit step's, new ones, and never-pressed ones).

## The box registry (for streams A and B)

`src/ui/boxes.js`, three calls:

- `claim(who, x0, y0, x1, y1)` — this frame, CSS pixels of the whole canvas.
- `claimed()` — last frame's claims `[{who,x0,y0,x1,y1}]`, read-only.
- `turnBoxes()` — called once per frame by `drawHUD` (src/ui.js) before drawing. (`clearBoxes()` for tests.)

Who claims today: the subtitles (`control`, `max`, `voice`, `cinema`, desktop `thought`) and a phone's thought. The world's
labels and edge labels keep off every claim (src/ui/field.js `readOthers`/`avoidAll`). Stream A's "new moves" strip and
stream B's edge chevrons only need to `claim()` their box each frame to be kept clear of. The touch buttons and the
interact caption are not claimed: they are known the same frame from `src/touch.js` (`captionAt`, `nameAt`).

## What changed

- Root cause (edge label under "Rest at home"): `captionAt(b)` in src/touch.js is the one geometry for the caption plate;
  touchpad.js `caption()` draws from it, field.js `thumbBoxes()` counts it for every labelled, non-pill button, and the
  subtitles cap their lines under it. The interact reservation in `field()` now uses tag()'s own clamp (`tagWidth`/`tagX`).
  Last frame's claimed boxes (subtitles etc.) are in the labels' avoid list. Regression test at 36 angles, 4 phones, both hands.
- HIGH 1/2 phone subtitles: `phoneMessages()` in notices.js — the strip spans the real gap between the stick's run scale
  and the cluster's lowest buttons (`stripSpan`), names go above the first line, at most 3 lines (2 each with two voices),
  fewer if a button/name/caption over the strip leaves less room (`ceiling`), long lines paged over the line's own time
  (`page`). Desktop path unchanged.
- HIGH 3: MAX is in the top band, inward of the mini-map, level with the menu (`maxSpot`); the mini-map narrows a little
  only where MAX would otherwise reach the middle (568x320 at large button sizes; `mapBox`, map.js reads `d.mapW`).
  Stop moved to the top of the outer arc (old Max's-calls corner); the calls button took Stop's old place; interact,
  kick and focus nudged so nothing enters the middle 35% at any size/hand. The objective on touch keeps 8 units clear of
  MAX (`objectiveSpan`, instruments.js), giving up to 24 units on the other side rather than width.
- HIGH 4: `fit()` in paint.js — no text under 12 CSS px; Text size (100/115/130%) scales text under 20 units. Button names
  12 px+ and scale too; the thumbs' layer draws in screen px (`screenText`). Text size is under Settings › Game.
- MEDIUM 5: 44 CSS px via `tapUnits()` — dialog choices and Leave (screens.js), pause rows, settings tabs, rows, slider
  drag (menu.js), notes page turns.
- MEDIUM 6: `objectiveRows(…, alt)` — on a phone, when it will not fit: the count said short (" · 2/6"), then the rescue's
  current step (flow().text), dropping ", or the door…" if that is what it takes; the old middle cut only as last resort.
- MEDIUM 7: render3d.js `calmView()` (= switching.js `still()`) gates impact frames, shockwave, punch-in, shake and kick.
  Rumble is its own setting: one "Rumble" slider under Game (0 = off; it writes the old Vibration switch too); Calm
  camera no longer silences the pad or the phone (pad.js `rumble`, touch.js `buzz`). Calm camera moved to Camera.
- MEDIUM 8: rings by shape (field.js `ground`/`ringKind`): goal solid + inward chevrons, seam dashed + diamonds, danger
  jagged rim, plain ticks; edge arrows: goal double chevron, seam diamond tail (`arrowShape`); map seam a diamond. The
  escort line was already shape-paired (dots following, long dashes falling behind). The palette setting was not added.
- MEDIUM 9: in a fight on touch only the spotlit button, new ones and never-pressed ones keep their names (touch.js
  `wear`, `pad.fight` set from drawHUD); the phone's feed line waits for a voice unless urgent (instruments.js `latest()`).
- LOWs: Settings › Camera hides absent devices (no Mouse/Controller rows on a phone unless a pad is plugged in; no Touch
  row on a desktop without a touch screen); notes draw ‹ › page buttons and say "TAP ‹ › OR SWIPE"; prompts.js zoom/centre
  on touch read "Settings › Camera" / "a camera drag". Desktop two-voice stacking left to stream A.

## Tests

- New `tests/uxC-layout.test.mjs` (16 tests, 20/20 runs green).
- Changed on purpose: tests/touch.test.mjs (MAX allowed in the top band beside the map + middle-zone assertion; settings
  list has textSize; settings menu walk: Text size, Rumble slider, Calm camera under Camera, no mouse/controller rows on a
  phone; Calm camera no longer silences the buzz), tests/pad.test.mjs (calm camera no longer silences rumble).
- Full suite (before adding the new file and the pad.test fix): 1168 tests, 1166 pass. Two `not ok`: pad.test rumble (expected the
  calm camera to silence rumble — updated on purpose, now 16/16) and the traffic soak's 15-minute test, which was
  *cancelled on its 600 s timeout* with the machine at load ~100–120 (three builders' suites at once); run alone, still
  under that load, its five other tests pass and the same one times out. It drives tools/traffic_soak.mjs (no HUD code).
  Re-run it on a quiet machine. With the new file the suite is 1184 tests.
- Smokes, all exit 0: SEED=7 story, SEED=7 lessons, SOLIDS=1 SEED=3 lessons, TRAFFIC=1 SOLIDS=1 SEED=2 story.

## Doubts / for a browser

- Button reach: Stop at the top of the acting edge and MAX beside the map are a stretch for the thumb on big phones; the
  owner asked for edge placement. Check 568x320 at 130% buttons (the mini-map narrows to ~72 units there).
- The subtitle strip is widened only a little at 568x320 (≈270 units); paging is what stops the tower. Watch a long
  Control line page over at 568x320 and 667x375; check the lefty mirror.
- Text size 130% on menus/notes: line pitches are fixed; text was checked only by harness, not by eye.
- Ring chevrons/diamonds and jagged danger rims need a look in 3D perspective (sizes in world px: chevrons ±6 at r+3..11).
- The canvas measurer in `captionAt` uses an OffscreenCanvas; in node it estimates (0.56 em per letter).

## Review fixes (second pass)

1. HIGH: the phone's shorter objective (`rescueAlt`, instruments.js) is used only while `G.objective` is the rescue line
   story.js sets (`G.rescueLine`, set beside `stepFourLine`); any other objective (Warden, climax, lessons, stream A's new
   words) is fitted by the plain cut.
2. Line pitches grow with the text: `lineK(size)` (paint.js) scales desktop and phone subtitle pitches, names and slots,
   thoughts, objective rows and the notes' line height. `fit()` is monotonic: headings take half the Text size but never
   fall under scaled body text.
3. `plate()` keys include the Text size and the floor: notes, title and camp plates redraw on a change.
4. Paging: `wait()` moves a line's stored start too; each page gets time for its words (≥ 2.6 s, `PAGE_MIN`), and a line
   too short for its pages is held on.
5. MAX's reason plate stays off the mini-map (reaches inward), and `d.maxBox` counts it, so the objective clears it.
6. MAX's near-miss margin stops at the mini-map (`buttonAt`): a tap on the map opens it.
7. `columnAt`'s cache key includes the buttons' name widths.
8. In a fight, never-pressed buttons keep their names even with a lesson spotlight.
9. Settings tabs with more rows than fit (phone + controller, Camera) scroll with 44 px rows (drag, or keys bring the
   chosen row into view; a bar shows the position). Notes on a phone reserve the foot for the page-turn buttons.
11. The font-string cache is bounded; the thumbs' boxes are worked out once a frame, not once a tag.
12. The title sheet keeps the 12 px floor in real CSS px (`zoomText`).
Tests: 10 more in tests/uxC-layout.test.mjs (26 in all, 20/20 runs).

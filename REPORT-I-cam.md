# Batch I — stream iCam: camera and phone polish

Branch `iCam` (worktree run9/iCam), on the live version 7c89b52.

## 1. Nothing thin hides Iris in a fight

**Cause, measured.** I added `tools/cam/occlusion.mjs`. It runs the real main loop and stages fights: Iris next to a corner
sign, a lamp, a tree, a meter or bench, or a café front, with a Watcher on her. She dodges every blow she sees coming,
late, so bullet time starts, and she punches back in between. On every frame of the fight shot it casts two rays from the
lens, one to her chest and one to her head. A ray counts as blocked by the first thing it meets that the shaders still
draw mostly whole there (more than 60% kept). "Whole" is worked out the same way the shaders do it: the lens hole (`lensKeep`), the near veil, the wall cut,
and the awning's veil. Four things were letting her be hidden:

- **The corner signs' street-name blades** were the top hider. They were a `MeshBasicMaterial` merged mesh, so they never
  took the lens at all. This is the reported Mercer Street sign.
- **The district banners** on the lamp posts had no lens either.
- **The skyline past the district edge.** In a fight on the outer road the camera boom swung back into a skyline block,
  and that block was not cut with the district's walls.
- **Lens timing.** A hole waits 0.22 s before it opens, and that wait is frozen while she is in the air. In a dodge, a
  pole that came between the lens and Iris stayed shut through the whole jump and the wait after it.

**Changes**

- `src/street3d.js:126` adds `SEE.fight` (wait 0.05 s, open time 0.09 s). In a fight shot, `seeStep` uses it and its wait
  keeps counting while she is in the air. `aimLens` gets a new `fight` flag (`:31`), which `src/render3d.js:2160` passes
  (a foe is framed and `cam.cf > .5`). Outside fights nothing changes: `jump-view` still passes with zero lens blinks.
- `src/street3d.js:221` `watchMerged`: gives a merged mesh a hole and a near veil per part, stored on its vertices
  (`aSee` and `aNear`, read by the shader under a new `LENS_VERTEX` define, `:60`). `src/wayfind3d.js:47-68`: each corner's
  blades are one part, and they veil along with their pole. The blades are now an emissive-only Lambert material, so they
  still look unlit.
- `src/street3d.js:235` `shareLens`/`shareBox`: one hole for many awnings that share a material. `src/city3d.js:96,126`
  puts the café awnings on it.
- `src/street3d.js:244` `postBox`: a banner (`userData.hangs`) gets the near veil as if it reached the ground.
  `src/wayfind3d.js:81` puts the banners in the lens.
- `src/render3d.js:2621`: the street cameras' poles are now one instanced, lensed prop. They were the only poles that
  neither opened nor veiled.
- `src/render3d.js:465` with `src/city3d.js:273`: the skyline is cut along with the district's walls.

**Before / after.** `node tools/cam/occlusion.mjs 20 1 2 3`: 60 fights, 19,349 fight-shot frames.

| | before | after |
|---|---|---|
| Iris hidden, all fight frames | **2.7%** | **0.4%** |
| in bullet time | 1.2% | 0.5% |
| during a dodge | 1.8% | 1.3% |
| near a corner sign | 1.6% | 0.1% |
| hidden by corner signs | 228 frames | 2 |
| hidden by banners | 121 | 2 |
| hidden by skyline | 63 | 0 |
| hidden by awnings | (counted as building) | 12 |

What is left is mostly tree trunks in the ~0.1 s it takes them to open.

## 2. Speech pills whole on the glass

The clipped "…uesday." pill was a resident's overheard line ("Is it Tuesday? It feels like a Tuesday.",
`src/street.js:553`, through `bubble`). It is drawn as a speech plate in `src/render3d.js`, centred on the speaker with no
clamp.

- `src/ui/boxes.js:31` `onGlass`: moves a box in just far enough to keep it whole, with a margin and any notch or
  home-bar insets.
- `src/ui/boxes.js:40` `placeSpeech`: does that plus the old stacking of nearby plates.
- `src/render3d.js:1780` (speech plates), `:1796` (words over heads) and `:1843` (fight callouts) all go through it now.
  The field labels and tags already clamped themselves (`placeTag`).

## 3. Title on phones

**Cause.** At 1.3× scale the 12 px floor makes the save line 15.6 px. With the row spacing fixed, that left the line
overlapping the CONTINUE key, and the tagline sat almost on CONTINUE.

**Changes.**

- `src/ui/screens.js:168` `titleRowsLayout`: places the note and the next row from the note's real drawn size, with
  `TITLE_GAP` = 8 CSS px either side. It never places them closer than before, so the desktop layout is unchanged.
- `src/ui/screens.js:179` `titleStack`: on touch, the rows sit between the tagline and the bottom edge, keeping 8 px from
  the tagline and 12 px plus the inset from the bottom. On a short screen they scale from 1.3 down to 1.2 rather than crowd.
- `:174` `TAGLINE`: on touch the tagline sits 18 units higher.

`node tools/ux/title.mjs` (CSS px):

| | gap below CONTINUE | gap above NEW GAME | tagline to CONTINUE | NEW GAME to bottom |
|---|---|---|---|---|
| 568x320 before | −2.0 | −0.3 | 2.8 | 32 |
| 568x320 after | 8.0 | 8.5 | 11.7 | 13 |
| 667x375 before | −1.0 | 1.0 | 3.7 | 37 |
| 667x375 after | 8.0 | 8.6 | 14.1 | 21 |
| 844x390 before | 0.3 | 2.8 | 4.5 | 14 |
| 844x390 after | 8.0 | 8.6 | 11.2 | 13 |

At 130% text the numbers are the same: on these phones the 12 px floor is already larger than 130% of the base size.

## 4. Max's "Tab · see your street" during practice

**Cause.** The lit cue was already hidden in replays (Batch F). The ask itself was not. Max's line "Press Tab. I will show
you your street from up here.", the ask, and the lit MAX button could all start during a Quiet Yard replay, or carry into
one.

**Change.** `src/switching.js:203-213`: while a replay or Trial runs (`G.mastery.run`), the ask is withdrawn and his line
is cut within 0.2 s. The ask comes back from the start of a quiet spell once practice is over.

## 5. LESSONS page: air inside the gold box

`src/ui/lessons-page.js:23-33,105-121`:

- The Trial stop lays out its name and chalk row from their real drawn sizes, with `BOX_AIR` = 6 CSS px clear of the box
  line on every side. The chalk's dark edge counts, and the chalk is drawn with butt line caps.
- `rowHeight` grows only when the lettering needs it: 54 instead of 46 units at 568x320 (one fewer row on screen, and the
  list scrolls), 48 at 667x375, unchanged on desktop.

`node tools/ux/lessons.mjs`, least clearance inside the box (CSS px):

| | 568x320 | 667x375 | 844x390 | 1280x720 |
|---|---|---|---|---|
| before | 2.2 | 3.6 | 3.8 | 2.0 |
| after | 6.0 | 6.0 | 6.0 | 6.0 |

The 130% figures were 1.5–3.3 before and are 6.0 after.

## Tests

- `tests/batchI-cam.test.mjs`: fight-mode lens timing, with no change outside fights; signs, banners, camera poles,
  awnings and skyline are all lensed or cut; staged fights at corner signs and a café keep Iris hidden on under 1.5% of
  frames. On the old code the fights give 4.3%.
- `tests/batchI-hud.test.mjs`: `onGlass` and `placeSpeech`; `render3d` uses them; title gaps at 3 phones × 2 text
  sizes; Max's ask in a replay and a Trial (this test fails on the old `switching.js`); LESSONS box air at 4 sizes × 2
  text sizes.
- Each new file run 20×: batchI-hud passed 20/20, batchI-cam passed 20/20. Full suite: 1281 pass, 0 fail. Smokes (story SEED=7 and SEED=2, lessons SEED=7, resume SEED=7): all ok.
- `tools/ux/measure.mjs` gives identical output before and after: no HUD overlaps, minimum text 12 px and minimum button
  44 px unchanged.

## New player-facing words

None.

## Browser-only checks

1. The corner signs look the same as before in daylight and fog (emissive Lambert replacing Basic). Shaders compile with
   `LENS_VERTEX`: headless runs do not compile GLSL.
2. In fights, the holes through blades, banners, awnings and camera poles read as an even dither. Posts that open sooner
   do not feel like flicker.
3. A fight on the outer road: the skyline cut leaves no visible seam or hollow.
4. Phone: speech plates at the screen edge sit whole, including next to a notch.
5. Title at 568x320, 667x375 and 844x390, including with a home bar.
6. LESSONS page at 568x320: four rows and scrolling feel fine.
7. A Quiet Yard replay at stage 4 before Max has been played: no line, no cue, MAX button not lit. He asks again after.

## Doubts

- **Fight lens timing.** In a fight, a post that a dodge sweeps past can now open for a moment. That is a deliberate
  trade: her body comes first in a fight.
- **Awnings share one hole number per colour.** The hole is only ever cut in front of Iris, so this should be harmless.
- **The occlusion fights are staged.** Half the runs point the camera past the prop at her. The tool's rays ignore leaf
  cards (those are counted separately).

## Files touched outside camera / HUD / touch

- `src/street3d.js`, `src/wayfind3d.js`, `src/city3d.js`: the lens, signs, awnings and skyline.
- `src/switching.js`: item 4.
- `tools/anim/scene.mjs`: optional `SCENE_SEED`.
- New tools: `tools/cam/occlusion.mjs`, `tools/ux/title.mjs`, `tools/ux/lessons.mjs`.

## Review fixes (second pass)

1. **HIGH: the question's last note fell off phones.** `titleRowsLayout(rows, touch, ask, noteH, gap)` now gives each row's
   middle (`ys`), the note's place (`noteAt`), the head line's place (`headAt`) and the stack's real `bottom`. Both `titleStack`
   and the drawing use it, so they can't disagree any more. The old pitches are kept (touch 54, ask 58, desktop 68). The stack
   tries, in order: 8 px gaps under the tagline, then 6 px, then dropping the tagline (the wordmark stays) at 8 or 6 px, then 4 px.
   Only the question on phones and at 130% on desktop needs to drop the tagline. Every other screen keeps it.

   Last note y (top–bottom), before → after:

   | screen | before (99dc92c) | after |
   |---|---|---|
   | 568x320 | 314–328 (past the edge) | 294–308 |
   | 667x375 | 366–380 (past the edge) | 347–363 |
   | 844x390 | 388–400 (past the edge) | 362–378 |
   | 1280x720 at 130% | 634–651 (strip rule at 644) | 619–636 |

   Least gap on the question went from −1.2–2.9 px to 8 px.
2. **The home-bar inset** is now `safe.b * w / (titleW || w)`. With a 21 px bar, the question sits 12 px over the bar on all three phones.
3. **Off-screen speakers.** `onGlass(..., far = 0.5)` returns null once the box's middle is more than half a box past an edge.
   Speech plates (via `placeSpeech`), word floaters, callouts and damage numbers then skip drawing, as they did before Batch I.
4. **Max's introduction.** `tickSay` marks the line `naming`. The new `unsay(line)` in src/tick.js cuts it, clears its
   `lastSaid` entry and resets `G.story.maxNamed`. switching.js uses it, so the next ask after a replay says the whole introduction.
5. **Desktop title over the key strip.** The foot on desktop is now h − 76 − gap. Every desktop screen clears it by 5–18 px at 100% and 130%.
6. **Plates with no room above** now try below the earlier plate. If neither way is clear, the later plate is not drawn.

Tests:
- tools/ux/title.mjs `screen()` now covers the continue, start-over, question and ending screens, phone and desktop, and an optional home bar.
- New behavioural tests: the real 3D loop draws an edge plate whole and draws nothing for an off-screen speaker; a corner's
  blades open round Iris and close again; the off-screen and no-room-above unit tests; Max is re-introduced after a cut.
- Removed `KEEP > 0.5` and the source-grep test.
- All six new checks fail on 99dc92c. The blade test fails on 7c89b52.
- tests/batchE-ui.test.mjs grepped for the literal `-27`. It now greps for `headAt`.

# REPORT-G: Space is the dodge and the run; a new dodge (2026-12-26)

## Controls
- **Tap Space = dodge, hold Space = run.** The dodge fires on the press itself. Nothing waits to tell a tap from a hold, and DODGE_BUFFER works as before. If Space is still down `RUN_HOLD` = 0.2 s later (the dodge is 0.2 s), she runs for as long as it stays down. While she is moving, that reads as a burst into a sprint. Letting go ends the run, and letting go is never a dodge. A new press while running is a new dodge. Held while standing still: one dodge, then she stands.
- **Shift** still runs as a backup. Stamina works the same for every run input: winded, a held run stays a jog until it is let go and held again.
- **Pad:** A works the same way (A holds Space). RT and the L3 latch still run.
- **Touch:** the Dodge button works the same way (it holds Space). The stick pushed past its ring still runs.
- **Roofs (one deliberate deviation):** a Space press on a roof is a leap, and a leap is never a last-moment save. So on a roof the press waits. Let go within 0.2 s and it is a tap, so she leaps now. Held past 0.2 s, it is the run, which takes the gold-ring leap at the edge by itself. A press that is already let go inside its frame (a pad tap, a finger, tests) leaps at once. On the street nothing changes: the press dodges at once.
- Code: `src/input.js` (`holdTick`, `spaceRun`, `runHeld`, `RUN_HOLD`). `src/player.js` and `src/render3d.js` now call `runHeld()` everywhere they used to read Shift directly. The roof tap is `p.roofTap` in `updatePlayer`.

## Control words (verbatim)
- Title strip: `Hold {RUN}  Run` in 3D or on a pad; `HOLD SPACE  Run` in the 2D strip.
- Notices: `Hold {RUN}  Run`, `Tap {DODGE}  Dodge`. On a roof: `Hold {RUN}  Leap to the gold ring`, `Tap {DODGE}  Leap now`.
- `{run}` now reads Space / A / the stick past its ring. Trials: `Two cars (hold {run})`. Car vault banner: `Hold {run} to run at one and you go over it.` Walls tip: `... Up there, holding {run} carries you across ...`.
- Winded feed line: `Breath back. Let go of {run} and hold it again to sprint.`
- Field notes controls page: `Hold Space to run (a tap is a dodge; Shift also runs)`. The pad and touch versions say the same in their own words. This is the only place Shift is named.

## Dodge animation (src/anim/dodge.js, layers.js, ik.js dodgeFeet, motion.js, render3d.js)
Gameplay is untouched: the same clock, distance, i-frames, cooldowns and hop curve. Only the body changes:
- **Three beats.** Push: the far shoe stays on the pavement and drives, the heel up at once. Skim: both shoes are off the ground, the near leg reaching. Catch: the near shoe comes down where she stops, then a 0.26 s settle (slower in bullet time) with a small give in the knees and a lean that carries on over the planted shoe.
- **Directional, in her own frame.** To a side she leans and steps that way. Back is a lean back from the hips. Forward on the run is a low burst whose landing shoe is the stride's next catch, so the run carries straight on. The old captured duck clip, and the forward bow it applied whichever way she went, are gone for Iris. Other characters still use them.
- **Head and shoulders first, then the hips.** The hips ride a low arc of their own, so the visual hop is taken in the legs: no jolt up at the push, no thump at the catch.
- **In fights she keeps facing the foe during a ground dodge** (render3d `s.yaw`). Before, the body whipped round to face the dodge direction and then back.
- **Transitions.**
  - Going in, each shoe starts from where it really was the frame before.
  - The stride's phase now runs on without a break to the landing shoe's catch. Before, it froze and then jumped at 40% of the dodge.
  - Coming out on the run, the stride plants that shoe itself. Standing, the stance takes over the planted shoe in place.
- **Measured** with `tools/anim/dodge.mjs` on the real skeleton, fed the way render3d feeds it.
  - Old: a standing shoe skated 0.25–0.4 units in one 60 Hz frame, and the head leaned the wrong way on side and back dodges.
  - New, across every case: skating at most 0.73 u/s, hips at most 2.7 u/s frame to frame, joints at most 36 rad/s. The plain run itself reaches ~22–26 rad/s.

## Tests
- New: `tests/dodgeG-input.test.mjs` (11 tests) and `tests/dodgeG-anim.test.mjs` (6 tests). Both passed 20 runs out of 20.
  - Input covers: a press dodges at once, tap vs hold, release, re-press, holding while standing, Shift, the buffer, stamina, the roof tap and hold, pad A and RT, a touch-style source, and losing the window.
  - Animation covers: run, standing guard in 4 directions, 30, 60 and 144 Hz, bullet time, a blocked dodge, a chained second dodge, head leading, and no crouch.
- Updated on purpose: `pad.test.mjs` (the run hint is A / Cross), `controls.test.mjs` (the hop cue reads SPACE), `freerun.test.mjs` ("hold it again").
- Full suite: 1168 / 1168 pass (baseline 1151 + 17 new). All four smokes exit 0 (story SEED=7, lessons SEED=7, lessons SOLIDS=1 SEED=3, story TRAFFIC=1 SOLIDS=1 SEED=2).

## Needs eyes in a browser
- The dodge at full speed and in bullet time: side slips in a fight, the lean back, the burst on the run and the settle. The lean amounts and the settle time `REC` were tuned blind from numbers. The direction of the roll and the hip shift was set by measurement (the head goes the way she dodges); the direction of the chest twist (`DG.twist` in `layers.js`) was not measured.
- The bullet-time perfect-dodge "evade" capture is unchanged.
- On touch, `Hold {RUN}` shows the stick-past-ring glyph. That is accurate, but check that it reads well.
- Roofs: the tap-to-leap now goes off on release.

## Review fixes (after 906e443)
- **Roof press under fire:** when she is threatened (a blow winding up, or a bolt near), a roof press leaps on the press itself, as the perfect dodge it is. A pending tap also fires at once if a threat turns up.
- **Hold timer:**
  - `holdTick(dt, mode)` now runs once a frame from `main.js`, in real seconds (not world rate). Mode is 'play', 'hold' (hit-pause: a held run stays held and nothing counts) or 'off' (dialog, notes, console, menu, playing Max: the count is let go).
  - Only a press seen in play counts up, and a fresh press always restarts the count. A key let go and pressed again while play was away is never a run on the first frame back.
  - `render3d` reads the same state, so while paused it sees no Space run.
  - `updatePlayer` still ticks it itself when nothing else has that frame (tests).
- **`p.roofTap`** is now a timestamp. It expires after 350 ms and is cleared by `resetAction` and when the window loses focus.
- **Winded tip** is now "Breath back. Run again when you like." on every device. It no longer asks for a fresh hold, which on Space would start with a dodge.
- **`motion.js`:** `slipping`, `slipFrom`, `slipGo` and `slipU` start at 0 and false (no NaN stride).
- **`ik.js`:** a new dodge's foot anchors are taken on its first frame even when a kick has the shoes that frame (`dodgeFresh`).
- **New tests:** 5 input, 1 animation. `freerun.test.mjs` now checks the new tip text.

# Batch C, guidance half: the first afternoon, the clock tower, the lessons' quick wins, the QA oddity

Branch `batchC-guide`, from `merged` (live game + Batch B). The map, the mini-map and city readability are left to the
other builder (`batchC-map`): nothing here touches `src/ui/field.js map()` or the mini-map.
Tests: `tests/guide.test.mjs` (6), `tests/batchC-guide.test.mjs` (9). Both fail on the code before this batch.

## 1. First-time guidance (lessons-design L1 and the help ladder)

Root cause: the step-0 objective named a place, not an action ("try: the clock tower"). Nothing said "walk to its foot
and press E". The clock's prompt only fired within about 116 px of the tower's middle, and someone walking past could
take it. Nothing pointed at the tower from far away. (The objective did move on once the clue was found. The
play-tester had never found it.)

- `src/guide.js` (new). Each lead has an action line, so the objective now reads
  `Something is off 0/4 · the clock tower: walk to its foot and press E` (it changes with the device: B on a pad, the
  button on touch).
- The help ladder climbs while nothing is found (`LADDER` in `src/guide.js`):
  - 0 s: quiet. Only the action line.
  - 20 s: a nudge. Iris's own thought, a little plainer. For the clock lead the tower also strikes four (new
    `sfx('bell')`), and strikes again every 20 s.
  - 40 s: Control says it out loud and plainly (it means to put her off, so it points straight at the place).
  - 60 s: a gold "go here" marker: a ring where to stand, a `THE CLOCK · GO HERE` tag, and an arrow on the screen's
    edge with the distance when the place is off screen. It is gold, never green (it uses the seam colour).
  - 150 s: if she still has not taken the lead, the objective moves on to the next one. Any four clues will do.
- The ladder resets when she finds a clue by doing something. The free sky clue (at 135 s) counts, but it does not
  take away a marker she is following. The ladder waits while Control plays for her or during a fade. It is not saved.
- The clock prompt:
  - reach 50 → 90 (`CLOCK_REACH`), and ×1.6 once the marker is on the clock;
  - it beats someone walking past (extra 0.5);
  - it sits on the side of the tower she is on (`towerFoot`).
- Headless "new player" test: she stands at her door, the ladder climbs, and she follows the marker with the movement
  keys along the street path. Clock 71 s, father 63 s, café 61 s (each must be under 180 s). The objective moves on
  after each one.
- `G.guide.mark` is `{x, y, label, lead}`, there for the map builder to draw a gold ring on the mini-map and full map
  (lessons-design rung 1 wants it on the map too).

## 2. The clock tower

`src/tower3d.js` (new) builds it in code. The old `tower.glb` was a beige block with a hat and is no longer loaded.

- The tower, bottom to top:
  - a knee-high granite step all round the foot (the ledge, somewhere to sit and look up);
  - a rusticated stone base with a stone ledge stepping out, and an arched door;
  - a brick shaft with pale quoins and a tall slit window on each face;
  - a clock stage with a real dial on every face;
  - an open belfry with louvres, corner pinnacles, and a steep verdigris copper spire with a gold ball and a
    weathervane.
  - It is 9.35 units tall in its own units (the old one was 7.48), so the silhouette is like nothing else in the
    square.
- The dial texture: cream enamel, Roman numerals (IIII), sixty minute marks and a bezel, lit a touch so it reads in
  shade.
- The hands are real clock hands: a tail, a shaft and a spade near the tip, a red needle for the seconds, and a brass
  boss.
  - The minute hand is still `minuteHand(G)` (src/script/spine.js): pinned at ten past, 10.5 in the gap, four eleven
    after the café, and the act tremble. The climax logic is unchanged.
  - The hour hand now follows the minute, so it reads 4:10, then 4:11. It used to be a fixed −0.9.
  - The second hand ticks on the world clock `G.wt`: it slows in bullet time and stops on a hit-stop.
- Its footprint stays inside `TOWER_HALF`. The dials sit at the old face height and depth, so the hands, the clock
  camera shot and `towerBox` all still line up.
- Not done: the tower is not climbable in play. The roofs and climbing code treat the tower as a wall, and opening it
  would touch roofs.js and the story's tower beats. **Owner call.**

## 3. Lessons quick wins (Build order item 1)

- **Focus:** pressing Q switches it on and off. Every string now says so:
  - the rank-1 banner says "Press {focus} to stand in the gap, and press it again to step out". It says Hold on a
    pad, or with the new setting on, and Tap on touch;
  - the field notes use `focusHow(device)`, which replaces "Q toggles Focus.".
- **Settings › GAME › Hold Q for Focus** (`holdFocus`, off by default, not shown on touch). With it on, Focus lasts
  while Q is held and ends when Q is let go. The pad's trigger (which taps Q on squeeze and on release) is unchanged.
- **hack5/hack6 PROMPTS rows:** Batch B had already added them. Checked, no change.
- **Rank 2 split:** the banner now says `FLYING KICK` only. `WALL KICK` and `CAR VAULT` follow, one banner each, at the
  next calm moments: no fight, no scene, no other banner, at least 25 s apart.
  - Saved in `G.story.rank2`.
  - A save from before the split is marked as already seen, so those players do not get the two banners again.

## 4. The QA oddity (pause, then Field notes with "Let Control play" on, nobody at the keys)

What I checked in `src/input.js`:
- `escOnce` and `lockEsc`;
- the blur, visibility and pointer-lock forget;
- `wasHelp`, H in `main.js`, T in `player.js`;
- the menu queue, the pad and touch.

The keyboard has no such path. Every held key is dropped on blur, on a hidden tab and on losing the mouse. A key
presses only on a fresh keydown that is not a repeat, so a held key never repeats as presses.

Two paths are real:

1. **The pause comes up by itself** when the tab is hidden, the page is hidden, the phone is turned, or the mouse is
   let go while the window is focused. That is by design. But the pause list took the street's keys straight away: S
   and W moved the cursor and **Space (dodge) chose the row**. A driver, or a player mid-fight, still sending
   S, S, S, Space picks row 4, "Let Control play" (it resumes and queues T). One S then Space opens the Field notes.
   That matches the QA report exactly.
   - Fix: Space no longer chooses on the pause list. Enter, the pad's A, a click and a tap do. Space still works the
     Settings rows.
2. **A pad press carried across screens.** A View held on the street kept timing after a menu opened, and fired T, or
   a Tab when let go, into the new screen.
   - Fix: a pad press now belongs to the screen it was made on, as a finger's already did. When the screen changes,
     held codes let go, a pending View hold never fires, and the button must come up before it presses anything new.

Not fixed (**owner call**): a device that reports a button as held from the moment it appears (a stuck button, or a
HID device that is not really a pad) would still press START or View once. I tried a "seen at rest first" rule. It
broke the deliberate "the first firm touch wakes the pad" behaviour (16 pad tests), so I backed it out.

## Also

- `src/traffic.js`: a car giving way with no knot on record threw in `updateTraffic` (`c.knot` undefined). I saw it
  once in the Chrome check after moving Iris by hand. It is guarded now.
- The edge-arrow tag "THE CLOCK · 27m" sits close to its arrow at the right edge. This is the existing `arrow()`
  layout, shared with the seam and exit arrows. It is readable.

## Screenshots (owner's Chrome, one tab, muted server)

- `run9/batchC-guide-shots/clock-tower.jpg`: the dial at 4:10, the belfry and the copper spire.
- `run9/batchC-guide-shots/clock-tower-silhouette.jpg`: the tower over the square.
- `run9/batchC-guide-shots/ladder-gold-marker.jpg`: rung 3, the gold ring and "THE CLOCK · GO HERE", with Iris's nudge
  and Control's line.
- `run9/batchC-guide-shots/ladder-arrow-offscreen.jpg`: rung 3 from her door, the gold edge arrow.

## Owner calls

1. Make the clock tower climbable (the ledge is visual for now)?
2. The help-ladder times: 20/40/60 s, and the lead moves on at 150 s.
3. Space no longer confirms on the pause list (Enter does).
4. Guard against a pad that reports a button held from the moment it appears (this changes the first-touch wake)?
5. The map builder can draw `G.guide.mark` as a gold ring on the mini-map and full map.

## Review round (Claude review, no highs)

1. MED, pad Focus: an LT held through a conversation or the pause, then let go, now owes the Q. Focus ends once she is
   back on the street instead of staying on and draining (`S.oweQ`, src/pad.js).
2. MED, clock prompt: once the clock clue is found, its reach is back to 50 and it gets no score head start, so it no
   longer takes E from residents by the tower.
3. Tower heights: sight lines and the camera treat the tower tiles as 8.6 tall (`TOWER_SIGHT`, the spire), not 7.2.
4. The help ladder waits during a conversation and once four clues are found.
5. `ACTION.hands` now reads "let Control play ({tally}), then move", which works on keys, pad and touch.
6. Clock hands: one merged mesh per hand, one shared material per colour, and the boss rides on the hour hand. That is
   16 draw calls, the same as before Batch C.
7. Hold Q: a Q pressed and let go inside one frame is still known to be a key (`keyPressed` in src/input.js). With
   Hold on, it flashes Focus on and off instead of switching it on.
8. The rank-1 banner words how to work Focus when it is drawn (`focusWay`, src/ui/notices.js), not when the rank came,
   so it follows a device change.

## Chrome QA lows (round 3)

1. Clock clue: pressing E at the tower now gives a 2.8 s look-up at the dial (`G.clockLook`). It reuses `CLOCK_SHOT`
   in render3d.js `sceneShot`. Once the clue is found, the clock has no prompt at all.
2. Camera beside the tower: the tower and its hands are no longer cut by the street's wall cut, which was what clipped
   the brick and left the quoins floating. In town, the boom now shortens against `solidTower`, a box a little wider
   than the tower and up to the weathervane, the way it does against walls outside town.
3. Four eleven: the tick sets `G.clockLook` for 2.4 s, so the camera turns to the tower. While the scene plays, the
   objective reads "Four eleven. Listen to your father" (`STEP6.listen`), not "Sit with your father".
4. Hitches: measured in the owner's Chrome (one tab, my own muted port, closed afterwards) with the JS self-profiler
   and `renderer.info`. At the gold ring, at the first Watcher at stage 4 and at "put back under", **no** new shader
   programs, textures or geometries are created, and the long frames hold only about 30 ms of JS samples. The machine
   was at load average 31 to 33 (a VM at about 490% CPU plus test runs), and frames ran 500 to 1600 ms with nothing
   happening at all. No cold resource was found to warm. The QA numbers need re-measuring on a quiet machine before
   anything more is changed.
5. Possession: `spared()` in agents.js. `hostable` and `hostFor` never take the objective's convince, wake or walk-out
   target (`G.flowWho`, set by story.js from `flow().who`) or the map's target (`G.markWho`). Feed: the same line again while it is still the newest (within 20 s) updates that row
   with a count ("×4") instead of stacking copies (state.js `feed`).

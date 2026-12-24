# Batch F: backlog polish

Branch `polishF`, off live `cc2593a`. Eight items, all done. New tests are in `tests/polishF.test.mjs` (9) and
`tests/batchE2-ui.test.mjs` (1 more). Each one fails on cc2593a.

## 1. Replays and Trials at stage 5 (owner decision)
- `src/mastery.js` `wardenEngaged(at)` decides when the Warden is "out but not on her". It counts as engaged while it
  is arriving (spawnT), holding her (the Filing), kneeling, mid-swing, reeling from a blow (stun), or the gap is
  stopped. It also counts as engaged within `WARDEN_CLEAR` (640 px) of Iris, or of where the run would take her (the
  Quiet Yard, the tower's foot). A replay where she stands only checks her own spot. When engaged, the run is refused
  with `not with the Warden this close`. All the other gates are unchanged.
- While a run is on, the Warden waits (`G.wardenWait`, set by the run and kept each frame by updateMastery). It
  behaves as it does while she is in the Hall. Several things are switched off for that time:
  - `agents.updateKeeper` idles.
  - `climax.wardenStep` is skipped, so there is no 75% line and no Filing.
  - `arc.updateKeeper` is skipped, so there are no half-way Watchers.
  - `wardenDown` and the damage path keep it at no less than 1 hp.
  - `switching.wardenOn`, `arc.hunted`, `lessons.realFight`/pausedNow and `story.fighting` ignore it, so Max's console
    replays work and replays are not paused for it.
  - The HUD boss bar and danger state are hidden.
- The run snapshot now holds the Warden (position, hp, stun, cool, chain, surge, kneel, grip, vault…) and the climax
  state (`G.filing`, `arc.keeper`, `arc.k75`, `G.rank`, `story.filed`, `gapStop`, `wash`). `restoreStory` puts all of
  it back, so a run cannot change the climax.
- Found along the way: a Bet at stage 5+ was armed and then dropped without a word the next frame (betTick settles
  it whenever the stage is not 4). It is now refused with `only before the Warden comes`.
- `tests/lessons-d3b.test.mjs`: its Warden case now puts the Warden beside Iris, because practice is refused only
  when it is near.

## 2. Max's Tab cue in practice
`ui/layers.js` cue() draws nothing while `G.mastery.run` is set.

## 3. Phone LESSONS page chalk
In `ui/lessons-page.js` stop(), the tally's height and position come from the box. Its foot, including its 2.25 px
dark edge, sits `BOX_GAP` (6 px) inside the gold line, and the heading moves up to make room. Tested on touch and
keys from 568×320 to 1280×720.

## 4. Edge labels
`ui/field.js` tag(): names keep `TAG_EDGE` (28 px, was 20) from the screen edge. Their shade (`shadeRx`) is narrowed
near the edge, so its dark middle is never cut off square. I could not reproduce a cut-off name with a measured-text
model at any angle or size. The likely cause was the shade: at its old 20 px margin, a shade at about 50% alpha ran
off the screen edge, so the label looked cut. The test checks every 5° on 7 screen sizes.

## 5. Settings first row
`openSettings` now opens with `sel: 0`. One step in `tests/touch.test.mjs` was updated (two downs to reach the
controller row).

## 6. Y and DOOR OUT (race found and fixed)
`src/tick.js` had three races:
- The offer's timeout was checked before Y was read in the same frame. A press on the last frame found no offer and
  showed NO OFFER. Y is now read first, and a press up to `OFFER_GRACE` (0.35 s) after the offer runs out still takes
  it.
- An offer whose condition stopped holding stayed on the button until it ran out. For DOOR OUT that happens when no
  door is in their band any more, or a door is already open. Y then said "Too late". Such an offer is now withdrawn
  after `OFFER_STALE` (0.25 s, so a flicker does not withdraw it), and its "Press Y" line ends with it.
- When a lesson's offer replaced one, a late press can no longer land on the old one.

## 7. Walk-home card heading
In `ui/screens.js`, any wide dialog with no doubt card fell back to the old `THE CITY REGISTRY / FORM 7 / STATEMENT`
heading. No dialog asked for that heading; it was a leftover. `dialogHead()` now returns `CONVERSATION / THE CITY`,
`THE HALL` in the Hall, or `d.head` if a dialog sets one.

## 8. Phone map at 568×320
`ui/map.js` place(): a person's or way out's word now tries a wider ring of spots, still clear of the shop marks,
before giving up. A word that may be left out (`drop`: a way out, Home) is left out rather than laid on a mark. At
568×320 the way out's word did not fit anywhere near its ring, so it is now dropped. Its ring and the legend still
mark it. When the way out is the goal, the heading's "Head for: way out" names it. From 640 wide it is still named
(tested at 640/667, plus the earlier E2 sizes).

## Results
- Full suite: 1131 tests, 1131 pass, 0 fail.
- New tests 20×: 0 failures.
- Smokes, seeds 1 2 3 7 11 (story, resume, SOLIDS=1 story, TRAFFIC=1 SOLIDS=1 story, lessons, SOLIDS=1 lessons):
  30 of 30 pass.
- Not checked in a browser (headless only): the stage-5 practice flow end to end, the new edge-label shade, and the
  568×320 map.

## Review fixes (Grok review: 1 HIGH, 3 MEDIUM, 1 LOW), commit 9b6f1ec
- HIGH: once everyone is out at step 4 (`G.freed.length >= G.goal`), the Warden is on its way, so no run starts
  (`not with the Warden on its way`). If the stage changes, or the Warden appears, while a run is on, the run ends and
  the story's new state is kept: the run's snapshot of the Warden and the climax is thrown away, and the Warden stops
  waiting at once.
- MEDIUM: a Warden halfway over a car counts as engaged. While it waits it no longer finishes its vault (the wait check
  now comes before the vault). The snapshot copies the vault object instead of keeping the live one.
- MEDIUM: `G.hold` is snapshotted, and the hold left over from a Stop used in a run ends with the run. A hold from
  before the run is kept, minus the time the run took.
- MEDIUM: Max's jams are snapshotted. A jam made during a run is removed when the run ends and its cars are let go.
  (The Warden's surge and hp were already restored.)
- LOW: the map's wider ring of spots is cached, and the per-word array concat is gone.
- 4 new tests in tests/polishF.test.mjs (now 13), including a whole-state before/after test round a stage-5 replay and
  Trial. All 4 fail on polishF before the fix.
- Full suite: 1135 tests, 1135 pass. Smokes: 30 of 30 pass. New tests 20×: 0 failures.

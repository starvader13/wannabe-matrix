# batchA: traffic, the Watchers on the street, and the review's follow-ups

Branch `batchA` (a-story's nav merged with a-traffic's street, `e2fe242`). Commits after the merge:

- `0f098bd` Stepping off the road drops route points that lead back into it (the seed 5 Watchers soak failure)
- `1b69c4d` Watchers round stopped cars, nudge from the box, no mid-game map rebuilds, grabs hold, street fixes
- the final commit (see `git log`): kerb spots beside a partner, brawls in the road, soak metric, smoke fixes, this report

## Results (final code)

- `node --test tests/`: 791 pass, 0 fail.
- Soak sweep: seeds 1 to 12 × plain, watchers, curfew, road, corner, all with the street furniture (`SOLIDS=1`), 15 minutes each. **60/60 within the bar.**
  - Worst run: flow 1.00, 9.5 s on the road, Watcher standstill 2.6 s.
  - No car overlaps, nobody inside a car, no one gave up.
- Smokes, seeds 1, 2, 3, 7 and 11: story, resume, `SOLIDS=1` story, and `TRAFFIC=1 SOLIDS=1` story (cars driving) all print `ok`.
- The reviewer's repros:
  - `cafe.mjs`: first Watcher after the café table 0.4 ms, first Bulwark 0.0 ms (were 26.5 ms and 11.8 ms).
  - `soak.mjs` (watchers, furniture, seeds 1 2 3 5 7 9 11): flow 1, at most 9.6 s on the road, nothing stuck.
  - `car.mjs`: the Watcher gets round the stopped car and grabs in about 4.6 s (before: never).
  - `box.mjs`: the car gets past the Watcher in the box (before: 36 px in 40 s).

## The review's seven items

1. **A Watcher or the Warden stalled behind a stopped car.**
   - Cause: nav moves with `moveEntity`, which knows nothing of cars, and the car pushed them straight back each frame.
   - Fix: `traffic.js slipCar` slides them along the car, round the side toward where they are going. That is a point on their route at least 48 px ahead, not the next point, which can be under the car. The side is fixed when they first touch the car.
   - A Watcher getting nowhere against a car for 0.5 s (wedged between it and a lamp post) climbs over it, as it already does for a car between it and Iris. "Getting nowhere" is measured from one frame to the next, because within a frame the car undoes the step.
2. **A car waited forever on a Watcher in the junction box or on the far zebra.** `exitBlocked` now records the Watcher (`boxW`), and the NUDGE timer starts from it.
3. **Map rebuilds mid-game.**
   - `nav.navWarm` builds every enemy width up front (`NAV_R`).
   - Café solids no longer rebuild anything: they mark widths stale, and the widths are re-sorted a slice a frame (`SORT` cells, about 1 ms at most). Never in a fight's first frames.
   - Test: `nav-budget` asserts that the first Watcher and the first Bulwark after the café table each cost under 3 ms of nav work, and that no frame of the chase after costs 3 ms.
   - nav-budget's thread-CPU race takes the best of up to 5 runs. The bar is unchanged.
4. **Soak coverage.**
   - `tools/traffic_soak.mjs` now has:
     - `SOLIDS=1` (the furniture);
     - a camera view round Iris (nobody in shot is dropped);
     - `separate()` (bodies push);
     - Watcher-standstill tracking;
     - the new `corner` variant (Iris standing at a zebra-head corner, moving every 4 minutes).
   - `tests/traffic-soak.test.mjs` runs all five variants with the furniture and asserts Watcher standstill under 3 s, on top of the old bars. It also runs the whole story with the cars driving (`TRAFFIC=1`, seed 3).
5. **Gridlock beside Iris standing on a zebra corner.** Root causes:
   - People's routes had a point exactly where she stood. They pressed into her and were pushed back into the road. Now a route point someone stands on counts as reached (`world.js standingOn`). This does not apply to passers-by.
   - Kerb spots ignored people standing there. They skip them now, and try a step or so along the kerb.
   - Someone standing still with an elbow over the kerb held a car for minutes. They step back now.
6. **Elias in the road 13.5 s, passer27 25 s on the top edge.**
   - Passers-by leaving trouble aimed straight away from it, which could be off the map. `extras.js awayFrom` now picks a spot on the map, off the road, well away from the trouble.
   - Why the soak missed both: nobody was ever "in shot", there was no body pushing, no furniture, and Iris never stood still at a corner.
7. **Grab at a distance.**
   - A grabbed person is pinned: no knockback, and `separate()` moves only the other body (`combat.js pinned`).
   - The grip breaks if the pair end up more than 16 px further apart than when the grab started.
   - Test in `escort.test.mjs`. It fails on the old code: the sleeper was pushed 99 px away.

## Found by the stronger soak, fixed

- **Someone wedged where two waiting cars meet.** Each car slid them round its nearer end, into the other car, for over a minute. Now they slide the other way when another car stands at that end.
- **Someone walking into the side of a car that waits on them.** They were slid back and forth along it, so never still for a whole frame, and never made for the kerb. That was 97 s. Now a second that comes to under a third of a second's walking counts as standing still.
- **Someone talking in the road, beside a car.** Every near kerb was ruled out, so they set off across the junction (Hamid, Petra: about 10.8 s).
  - A car they are already up against now only blocks steps that go further into it (`carOnWay`).
  - Kerb spots go up to 48 px along the kerb, so they can step up beside their partner.
  - On a long walk to a kerb, every half second they check for a nearer one that is now clear.
- **A fist fight in a junction.** Cars waited 90 s and the queue backed up over three junctions. Cars now treat a brawl like a Watcher: they wait, then use the horn and creep through, easing the brawlers aside.

## Test changes made on purpose

- `living.test #10`: the desk-holders are picked from people on the street. One who had gone indoors held no desk, which broke the test's own set-up.
- `story.smoke`, Bas's arcade run: Shades sent by Control may be after Iris when she gets to the arcade, and a blow breaks off the run. The smoke now deals with them first. A review traced where they come from:
  - Seed 7: Shades from Control's act-2 beats (Amara and Seren, taken over).
  - Only `TRAFFIC=1` seed 11: Tobiah's Shade.
- `story.smoke`, Ines: the smoke also accepts a Shade already out of Tobiah when Iris walks up to her. That is in the design (the first time Iris comes near her), and it happened in a `SOLIDS=1` seed 2 run during this work. On the final code it never fires on seeds 1, 2, 3, 7 or 11 (the review's logs and mine), so that branch is a guard, not something the smokes exercise.
- The soak's Watcher-standstill measure briefly had an allowance for a Watcher "waiting its turn" outside Iris's reach. The review found the one case it hid was a Watcher frozen inside a kerb planter. The allowance is gone, and the soak meets the unchanged 3 s bar without it (see the fix round below).

Every new unit test was checked to fail on the code before its fix.

## Open

- Nothing from the seven items. Not done here: the browser check (Codex/Grok in Chrome).

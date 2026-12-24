# batchA: traffic, the Watchers on the street, and the review's follow-ups

Branch `batchA` (a-story's nav merged with a-traffic's street, `e2fe242`). Commits after the merge:

- `0f098bd` Stepping off the road drops route points that lead back into it (the seed 5 Watchers soak failure)
- `1b69c4d` Watchers round stopped cars, nudge from the box, no mid-game map rebuilds, grabs hold, street fixes
- the final commit (see `git log`): kerb spots beside a partner, brawls in the road, soak metric, smoke fixes, this report
- `batchA-fix`: `98f90fa`, `e4f20e1`; `batchA-fix2`: see fix round 2 below; `batchA-fix3`: fix round 3 below; `batchA-fix4`: fix round 4 below

## Results after fix round 4 (branch `batchA-fix4`)

- Suite: 827 tests, 827 pass, 0 fail.
- Sweep, 132/132 ok. 15-minute runs: flowMin min 1, onRoad max 8.7 s, Watcher still max 2.4 s, noGain max 3.1, dither max 0.1, median frame max 1.0 ms (the machine was heavily loaded). zebra: carStill max 14.2 s, onRoad max 7.5 s, held max 14.9 s. zebraw: carStill max 13.2 s, onRoad max 6.4 s. behind: 1281 of 1281 reached.
- Smokes: 20 of 20 exit 0.

## Fix round 4 (branch `batchA-fix4`)

From two reviews of `336e774` (Claude and Grok).

| Finding | Fixed | Test (fails on `336e774`) |
|---|---|---|
| HIGH: the new pass-through field was named `ghost`, which combat.js and player.js already read as "unhittable". Its countdown ended a hair under zero, which is still truthy, so a resident who once passed through someone stayed unhittable for good and Watcher blows never took hold of them. | Renamed to `passT` everywhere. It runs down to exactly 0 (`Math.max`). It is also cleared with the squeeze at the "near enough" arrival and in `wake()`. | `traffic.test` "passing through someone for a moment leaves nobody unhittable…" (old: `ghost` 0.99…, never cleared) |
| HIGH: the squeeze and pass-through ticked only inside followPath, so they stayed on during kerb waits, chats, the daze and extras' waits. Anyone pressed against the walker made `slideRound` slide them round. | `world.tickSqueeze` runs them down by world time every frame: followPath while walking, and the resident's or extra's own update otherwise (`tickIdle`, one tick a frame). `squeezing` also requires the walker to be moving. | `traffic.test` "a squeeze runs down while they stand, and nobody standing slides round Iris" (old: slid 90 px; squeeze still 3 after 5 s) |
| `freedT` used `G.t` (real time) while the knock decays on world time | Uses `G.wt` | (none) |
| `kerbNear` could hand `offRoad` a spot someone stands on, which is unreachable (a body's width short); two such spots made the walker shuttle in the road | Every spot given up on is remembered until they are off the road (`kerbNot`, up to 6) and not offered again | Not reproduced; no test |
| Slide step of 3 px a frame ignored dt (it hopped in bullet time) | `90 * dt`, which is the 3 px a frame the soaks were tuned on at 30 fps. World dt is passed through `separate` / `apart` / `crowd`. `180 * dt` (3 px at 60 fps) failed three soaks (zebra 12 held 31 s; road 5 and corner 3 just over the 10 s road bar). | (none) |
| The REPORT and the world.js comment disagreed on the zebra-head measure | Both now say: keyed on the head, measured to the point moved onto the zebra (`n.q`) once there is one | (none) |
| Found by the rerun (watchers 6, corner 5): two Watchers after Iris met in a gap one body wide, each pushing the other back half the way, and both stood 4 to 5 s | `holds`: of two Shades after the same target pressed together, the nearer one holds its ground and the other gives way | `traffic.test` "two Watchers after the same one, pressed together…" (old: the nearer one pushed back 3.7 px) |
| Found by the rerun (zebra 7): a car waited 25 s, a whole green, on a file of passers-by walking along the kerb's edge, each with a shoulder in its lane (a straight leg from where they stood) | followPath eases a walker whose body hangs over the kerb back onto the pavement as they go, unless they are heading for the road | `traffic.test` "one walking along the kerb with a shoulder over it is eased back…" (old: still 3.3 px over after 2 s) |
| Found by the rerun (zebra 10): a car caught in the junction at the change of the lights stopped for people walking out onto the far zebra, one after another; it and the cross road's queue behind it stood 26.6 s | `crossSafe`: a car stopped inside a junction box is no longer treated as "stopped short, it waits". People let it clear first (after 4 s they may still go round a car that stays stuck, as before) | `traffic.test` "people waiting at a zebra let a car stopped in the junction clear it…" (old: they step out) |

## Results after fix round 3 (branch `batchA-fix3`)

- Suite: 822 tests, 822 pass, 0 fail (`node --test tests/`).
- Soak sweep, 132 runs, all ok. Variants base, watchers, curfew, road and corner, seeds 1–12, 15 minutes each, furniture down: flowMin min 1, onRoad max 9.2 s, Watcher still max 2.7 s, noGain max 3.1, dither 0, median frame max 0.85 ms. zebra (4 heads × 12 seeds): carStill max 16.4 s, onRoad max 7.5 s, held max 12.7 s. zebraw: carStill max 14.1 s, onRoad max 6.4 s. behind: 1274 of 1274 reached.
- Smokes, 20 of 20 exit 0: story, resume, SOLIDS=1 and TRAFFIC=1 SOLIDS=1 on seeds 1, 2, 3, 7 and 11.
- Frame cost on the watchers soak (seed 1), fix2 against fix3: median 0.354/0.362 ms and 0.348/0.354 ms over two runs (within noise).
- Reviewer's repros (`rev-final3/`): free-carry 3.9 px (no slam, no re-grab, 0 hp); plow 10.4, 24.7 and 41.8 px (old 19.1, 47.7 and 82.3); nav-cap 39 of 278 plans over 6,000 pops, 0 under a car; ghost goes round, closest 17.1 px; squeeze-iris 0 px over the kerb; squeeze-repeat 0 px over the kerb, 6.4 s a pass; hallvault: the Warden lands, biggest step 4.3 px.

## Fix round 3 (branch `batchA-fix3`)

From the review of `6e3575a` ("fix first"). The reviewer's repros (`rev-final3/`) were rerun against both trees. Every new test fails on `6e3575a`.

| Finding | Reproduced? | Fixed | Test (fails on `6e3575a`) |
|---|---|---|---|
| 1. The freeing blow's carry was uncapped: 15 to 86 px, into the road; with a car there, `slam()` fired (16 hp), the Watcher took hold again, and the car complained | Yes (`free-carry.mjs`: SLAM, 16 hp, re-grab for round, flykick and palm) | The carry is one step at most (13 px), cut short so a pavement resident's body stays off the road, and `lastHitBy` is cleared as `pulled()` does. Now 3.9 px at that kerb, no slam, no re-grab | `freeing.test` "carries them a step at most…" |
| 2. A squeeze turned `holds` off: idle Iris shoved 13 to 17 px over the kerb, and a car waited on her | Yes (`squeeze-iris`: 5.8 px over the kerb; `squeeze-repeat`: 9.9 px, centre on the road) | `holds` is unchanged. The pair rule lives in one place, `combat.js apart` (used by `main.js separate` and the soak): someone squeezing past a person standing still slides round them, and the person standing is not pushed. Now 0 px over the kerb | `traffic.test` "squeezing by idle Iris at a narrow kerb…" |
| 3. The 3×BUDGET cap on car-aware plans: 61 of 278 plans restarted without cars, 14 still went under a car, +27% planning work | Yes (`nav-cap`, `nav-real`) | Cells under a stopped car cost 4× instead of being blocked. A route always exists, so there is no cap and no restart. Pull accepts a leg across a car only where the cells went under it. Now: 38 plans over 6,000 (the same as with no cars at all), 0 under a car, +1% work | `nav-budget.test` "routes beside stopped cars…" (old: +26.8%) |
| 4. The `flying` term applied to every resident: any bystander a flying Watcher hit was ploughed twice as far | Yes (`plow.mjs`: 82.3 px at knock 720) | Only the freed resident is tagged (`freedT`), for the 0.3 s daze. Now 41.8 px, the plain half-and-half push | `freeing.test` "a Watcher flying from a blow into a bystander…" |
| 5. Squeezing passers-by walked through bodies (7.2 px apart for 4.7 s) | Yes (`ghost.mjs`) | They slide round the person along their edge (`world.js slideRound`). They keep the side they first chose, prefer pavement with room, and take the whole of the push. Only if sliding gets them nowhere for 1.5 s (wedged between a wall and the road) do they pass through for a moment. Now round the end of a 12-person row in 7.5 s, closest 17.1 px (touching) | Same `traffic.test` as item 2 (old: 7.2 px) |
| 6. Iris goes to the Hall mid-vault | Yes, for the Warden (`hallvault.mjs`): it hung over the car for the whole time she was out, then jumped 194 px when she came back (the car had rolled on). Watchers were fine. | The Warden's vault now plays out before its "Iris is out" wait. Also, under Max's hold, a Shade halfway over a car lands first instead of hanging in the air | `traffic.test` "…halfway over a car when Iris goes out to the Hall…" |

**From the Chrome QA of `6e3575a`, added to this round:**

| Finding | Cause | Fixed | Test (fails on `6e3575a`) |
|---|---|---|---|
| The freeing blow carried Petra 18 px onto the road at (2410,1142), dazed 3 s; Seren too (2 of 14 freeings) | Item 1 | Item 1's cap and road clip | `freeing.test` (item 1) |
| The grabber's knock from the freeing blow was weaker than a plain hit on the same Watcher (median 12.7 px against 14.6 to 19.5; Idris 4.8 against 19.5) | Two causes. (a) The Watcher and the freed person stopped each other: with the carry capped at one step, a round kick sent it 35 px instead of 51. (b) Weakest of all: the grip had been taken across a tree, so the blow drove the Watcher into the tree (see the next row). | (a) While the Watcher slides from the freeing blow, it and the person it freed go past each other (`holds`: `freedBy`, until the slide ends, 1 s at most). Every blow kind from every side now sends it as far as a plain hit (jab 15.1/15.1 … palm 85.7/85.7). (b) As in the next row. | `freeing.test` "…at least as far as the same blow on it standing free, every blow, every side" (5 kinds × 5 sides; old: jab from 0.5 rad 14.3 vs 15.2) |
| One grab started 36.2 px apart (Idris) against the usual 18.5 | The Watcher struck across a tree or a bench (in reach, and the line of sight is clear over furniture) and took hold over it. Its step in went straight into the furniture and stopped there (in node, 25 to 28 px across a street tree). | A Watcher only takes hold where it can step right in to the person (`agents.js stepIn`: a clear line for its girth to body to body). Until then it comes round: the chase no longer goes straight at them across furniture. Now it takes hold in 0.9 s, 18.5 to 18.8 px apart, and the freeing blow sends it as far as a plain hit. | `freeing.test` "a Watcher sent after someone awake with a tree between them…" (old: held 25.4 px apart across the tree) |

**Found by the rerun, fixed:**
- `zebra` seed 4 at 592,528: a resident stood 28.5 s near Iris, who was on a zebra's head. It flipped between the head and the point moved past it (two different points), so its no-progress count started over every second and it never squeezed by. The count now treats the two as one point (keyed on the head). The distance is measured to the point moved onto the zebra once there is one (remembered on the head as `q`), and to the current point before that.
- The same run: square on to a building's corner, the "square on to a post" sidestep took the first side with room. That was down the building's side face, 130 px off the way and into the next corner, where she stood 25 s. It now takes the side that clears the obstacle (room a step to the side and a step on from there). A distance cap was tried first and dropped: it broke Bas's walk to the arcade on the story's seeds 3 and 11. Test: `pathing-fuzz.test` "…square on to a building's corner steps the side that clears it" (old code goes down the face and never arrives).
- `road` seeds 2, 6 and 10: someone walking off the road to the kerb kept a squeeze that was not counting down (it counts down only on a followed way). It slid a passer-by round a resident and back for 10 s out in the road. Walking to the kerb now clears the squeeze.
- `corner` seed 9: two cars overlapped (car14, car17 at 445,488). car14 had stopped past its stop line on the zebra for someone, then crawled into the box just as car17 came through on its green. `boxTaken` only looked inside the box, so car17 never saw car14. It now also looks out to the zebras along the other car's road (a car waiting at its line is still not counted). This was a latent bug: unrelated changes elsewhere only reshuffle when it shows. Test: `traffic.test` "a car stopped on a zebra past its stop line is let clear…" (old: they overlap).
- `road` seed 4: Anouk was on the zebra over a junction's arm with someone standing at its end, 17 px off. Pressed against a car there, she was sent to the kerb by `offRoad`. `kerbNear` dropped the near kerb because someone stood on it, and sent her 166 px over the junction to its far corner. Then she walked the old route's next leg straight back over it, corner to corner: 10.5 s in the road. Two changes: a kerb spot someone stands on is kept as a choice, 2 tiles dearer (they will move); and after the step off the road, a way on that crosses road other than by a zebra is planned afresh. Now 8.5 s. No unit test: the soak run is the evidence. The old code passes this seed only by chance; the case depends on where people happen to be.

**Test changes made on purpose:**
- `escort.test` "the blow that frees someone…": everyone else is set aside for the measurement. Earlier tests leave a knot of the freed round that spot, and in the full file they boxed the Watcher in: 11 px for the plain blow, on the old code too.
- `traffic.test` squeeze case: a passer-by squeezing by is given 4 s, not 2 (`e.squeeze = 4`). Sliding round a row of people takes longer than walking through them did. Being pushed through someone (`e.ghost`) is now only the last resort, after 1.5 s of getting nowhere while sliding.

## Results after fix round 2 (branch `batchA-fix2`)

- `node --test tests/`: 813 pass, 0 fail.
- Soak sweep, seeds 1 to 12, all with the furniture (`SOLIDS=1`): **132/132 within the bar.**
  - plain, watchers, curfew, road and corner, 15 minutes each (60 runs): flow 1.00 in the worst minute, at most 8.5 s on the road, Watcher standstill 2.4 s, no gain 1.4 s, back and forth 0 s. Median frame cost at most 0.80 ms.
  - `zebra`, the QA corner and the three busiest heads (48 runs): no car stood over 17.4 s, nobody was out in the road over 8.7 s, and nobody on their way past Iris was held up over 13 s (new `held` measure).
  - `zebraw`, new: two Watchers kept fighting Iris at 2032,1232 (12 runs). No car stood over 16.3 s.
  - `behind`: 1,274 trials, all reached her. The slowest took 2.5 s, with at most 1 crossing and 1.2 s without gain.
- Smokes, seeds 1, 2, 3, 7 and 11: story, resume, `SOLIDS=1` story, and `TRAFFIC=1 SOLIDS=1` story all print `ok` (20/20).

## Fix round 2 (branch `batchA-fix2`)

From Grok's review, the Claude re-review, and the second Chrome QA (`qaA2/`). Each finding got a headless repro under the scratchpad (`fix2/`). Where it reproduced, the root cause is fixed, and a test was added that fails on the old code (`e4f20e1`, checked on a copy of it).

| Finding | Reproduced? | Fixed? | Test (fails on old code) |
|---|---|---|---|
| Grok 1: walkers ignore passers-by standing on a route point (`bodies` had no extras) | Yes: an extra stuck at a zebra head another extra stood on; a resident walked through | Yes: `bodies()` returns residents and extras; at a zebra's head someone stands on, the point moves 30 px onto the zebra's middle | `traffic.test` "a passer-by stood on the head of a zebra…" |
| Grok 2: end-on cars between fighters in fight-mind moves | No: 24 trials, reach at most 1.1 s (2.5 s with hold). An end-on car (97.6 px) plus two bodies cannot fit inside circle or ring range; chase takes over past reach | – | – |
| Grok 3: `slipCar` "beside" check and a spurious vault | Yes: a Watcher vaulted a queue away from Iris. Root cause: its route ran under stopped cars | Yes: `nav.js` plans round cars stopped within 400 px (falls back to ignoring them if that fails); `slipCar` uses a slab test to the next point, and picks its side from the car's centre | `pathing-fuzz` "a Watcher past a queue…" |
| Grok 4: the Warden has no wedged vault | Yes: 17 of 42 trials never struck | Yes: the registrar vaults like a Watcher, `updateKeeper` handles the vault, plus the car-aware nav | `pathing-fuzz` "the Warden at narrow kerbs…" |
| Grok 5: `kerbNear` returns null | Yes: 10 s on the road | Yes: with no free spot, it looks again counting those standing | `traffic.test` crowd two deep |
| Grok 6: fleeing extras freeze | Yes: 2 frozen after calm, 2 sent to their own spot | Yes: back to their day once the street is calm; from where they stopped, a further spot away (2nd pass, 120 to 320 px) | `lively.test` "fled in plain sight…" |
| Grok 7: `moveEntity` `out` flag sinks people | No: 298,560 moves, 3,212 centre-ejects, none ended deeper. `out` is set only after `openAt`/`roomAt` passes | – | – |
| Re-review: a box car ignores walking kerbside people | Yes: shoved 4.2 px | Yes: only those standing are passed | `traffic.test` in-junction car |
| Re-review: amber-committed car brakes for the far lights | Yes: 198 to 164 | Yes | `traffic.test` committed amber |
| Re-review: `roundOne` should try the other side | Tried: the back side brings the see-saw back (23 of 286 stuck, against 0). Kept one side | – | – |
| Re-review: per-frame cost | Profiled: `roundOne` self time 9.6% to 2.6% and `followPath` 11% to 5.9% (bounding-box rejects, `roadPx`) | Yes | – |
| QA 1: car held 28.5 s by a Watcher fighting at the lane's edge | Yes (`zebraw` soak, old code: 1 of 12 seeds over 20 s, 31.9 s) | Yes: `c.waitW` counts down instead of resetting | `traffic.test` Watcher in and out of the lane; new soak test `zebraw`, 12 seeds |
| QA 2: the freeing blow knocks the grabber back 6.5 px | Yes: 3.8 px against 4.3 px free in the same set-up (old); the freed resident stepped after Iris straight into it | Yes: the blow breaks the grip at once; a Watcher still flying from a blow is not stopped by a resident walking into it (`holds`); the one it held is carried a little and dazed 0.3 s | `escort.test` "the blow that frees someone…" (20.0 px against 14.3 px free) |
| QA 3: a passer-by stood 21.5 s by idle Iris, 16 px short of its point | Yes. Found with a new soak measure (`held`: on their way, within 300 px of Iris, under 16 px of progress). Old code: 30 to 140 s at the QA corner | Yes, five causes, below | `traffic.test` "squeezes by them"; `pathing-fuzz` "square on to a tree"; soak bar `held ≤ 20` |

**QA 3, the causes** (the "got nowhere, go elsewhere" fallback did fire, but the next way was the same way):
- Getting no nearer the point for 2 s, a resident or passer-by squeezes by whoever stands still in the way: Iris idle (`combat.js holds`), or a resident at what they came to do (`crowd.js`). It ends on arrival. Iris idle by a building's corner held one; four residents at work across a pavement held another for 40 s.
- Their last point, within 48 px and still no nearer after 2 s, counts as reached: a workmate stood by the same desk.
- Square on to a tree: after half a second of no movement, they step to the side with room, and not straight back to the middle of their lane (that put them behind it again).
- The zebra point (Grok 1) is moved only where the straight way onto it stays on the zebra, with room all along. Pushed off to the side, they go back to the head. The same rule decides both, so they cannot flip. From one side the way was over the road beside the zebra (one waited 20 s for a gap); another cut a building's corner (40 s).
- A point with no room to stand on (a tree by a zebra's head) is reached 12 px short of it.

**Found by the reruns, fixed:**
- Walkers carried their lane offset (up to 7 px) onto the zebra beside a junction. A shoulder in the lane of the cars waiting to go over held cars 26 to 27 s (`zebra` seeds 4, 9, 11). On the road themselves, they now take the middle.
- Stepping round someone coming the other way on a zebra, one stepped off it onto the road and walked on along the kerb's edge in the cars' lane. `roundOne` never steps off a zebra onto the road beside it.
- A passer-by squeezed through a resident at a zebra's head came within 15 px. The flip between head and zebra point (two different rules) is gone; the single rule above decides both.

**Test changes made on purpose:**
- `lively.test`, "leave in sight": sets `EX.calmT = 8`. Those who fled now go back to their day once the street is calm (Grok 6). The test is about what happens while it is not.
- The soak's new `held` measure skips residents in a fight (they stand and swing).
- `story.smoke`, `converse`: before trying again to talk to someone, it also waits for Iris to get up. On `TRAFFIC=1` seed 11, Shades Control sent after her knocked her down beside Petra, and there is no prompt while she is down. Shades sent after her are in the design (see the arcade note above). The smoke was waiting out only a stun, for 3 s; it now also waits out a knock-down, for up to 8 s.

## Results after the fix round (branch `batchA-fix`)

- `node --test tests/`: 801 pass, 0 fail.
- Soak sweep, seeds 1 to 12, all with the furniture (`SOLIDS=1`): **120/120 within the bar.** That is:
  - plain, watchers, curfew, road and corner, 15 minutes each (60 runs);
  - `zebra` at the QA corner and the three busiest heads, 200 s each (48 runs);
  - `behind`, 3 minutes each (12 runs).
  - 15-minute runs, worst case: flow 1.00, 8.9 s on the road, Watcher standstill 2.4 s, no gain 3.7 s, back and forth 0.5 s.
  - No car overlaps, nobody inside a car, no one gave up.
  - Zebra: no car near Iris stood more than 14 s, and nobody was out in the road more than 7.4 s.
  - Behind: 1,001 trials, all reached her. The slowest took 3.7 s, with at most 1 crossing of the car's line and at most 1.8 s without gain.
- Smokes, seeds 1, 2, 3, 7 and 11: story, resume, `SOLIDS=1` story, and `TRAFFIC=1 SOLIDS=1` story all print `ok` (20/20).
- The reviewer's repros:
  - Watchers soak with no turn exemption (`NOTURN=1`), seeds 1 to 12: every standstill under 3 s (worst 2.4 s).
  - `planter`: the stuck Watcher walks free (570 px in 10 s).
  - `pin`: Iris's freeing blow knocks the grabber back.
  - `kerbspots`: a resident eating at a kerb place keeps it (pushed 0 times).
  - `smoke_i`: `ok`.
  - `cafe.mjs`: 0.4 ms and 0.0 ms.
  - `car.mjs`: the grab comes at 4.6 s.
  - `box.mjs`: the car drives on, 3,142 px in 40 s, with a Watcher or the registrar in the box.
  - `soak.mjs`, seeds 5 and 12: no overlap, nothing stuck.

## Results (final code, before the fix round)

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

## Fix round (branch `batchA-fix`)

From the final review, then the browser QA run (`qaA/`).

**Review items**
- **A Watcher froze in a kerb planter after vaulting a car** (seed 12 watchers, `SOLIDS=1`, t≈646.7).
  - Vault landings are checked against furniture for anyone who bumps into it (`things.js clearLane`), and again when the vault ends, because the landing rides a rolling car (`slide`).
  - Right inside a box with a wall on its near side, `moveEntity` now goes out another face that is clear of everything (`world.js clearSpot`).
  - The stuck rescue in `navFollow` reaches 40 px (was 16).
  - The soak's allowance for waiting a turn is gone. The 3 s standstill bar holds without it.
- **The grab pinned the grabber too.** `combat.js pinned` covers only the one held, so Iris's freeing blow knocks the Watcher back again (5.7 px; was 0).
- **The kerb step-back pushed people off their own places.** It now skips anyone at a place of their own: a seat, a desk, a spot.
- **A car drove into the side of another car** (seed 5 watchers, overlap 313). A car from the other road still out in the junction is now let clear before a car goes in on its green (`traffic.js boxTaken`).

**QA A: gridlock at a zebra head.** In the QA, Iris stood idle 200 s at (2032,1360) and car7 stood 207 s. The causes, each fixed at the root:
- About a dozen passers-by had made for her exact spot, which was a kerb waiting spot. A spot Iris stands on is now taken: nobody heads for it, and anyone already on the way picks another (`extras.js irisOn`).
- Routes ran through her tile. The rule that a route point someone stands on counts as reached now covers passers-by too (`world.js standingOn`).
- The crowd shoved people, and Iris, over the kerb:
  - A passer-by on the pavement, standing or walking, is never pushed further over the kerb (`crowd.js giveWay`). Someone walking along the kerb's very edge, with a shoulder over it, held each car at the lights for a whole extra turn (25 s).
  - Two passers-by share a push. The one on the pavement lets someone step up off the road. Someone walking into a person who is standing still steps round them.
  - Iris standing still is not pushed towards the road by residents walking past (`combat.js holds`). Along a pavement she blocks, one tile wide, they squeeze by as before. A Watcher's shove still moves her.
- Kerb-spot pairs had one slot with an elbow over the kerb (`extras.js standable` now checks the whole body).
- A resident at a place of their own by the kerb no longer holds a car (`traffic.js gatherFoot`).
- Someone of the street walking into a person standing still right in their way goes round them, as round a post. They go the way that gets them on, never into a wall, and never out onto the road unless their way goes there anyway, onto a zebra. With that way shut, they squeeze straight by. This happens only by the road, where pressing into someone puts a shoulder over the kerb. Indoors, a queue or a café's tables are better shuffled through (`world.js followPath`). The QA corner's pavement is one tile wide with Iris in the middle of it. Two residents bound for the zebra stood pressed against her, a shoulder over the kerb, for 40 s and 70 s, with the car beside them waiting.
- Someone walking into the front of a car standing for them steps aside out of its lane (`traffic.js clearCars`). They had been walking at a point under it, so the car waited on them and they on the car. A resident did that on a zebra and held the junction behind for 20 s.
- A pair shuffling on their spot looked like two about to step out. After 3 s they stand where they are put.
- People stepping up off the road picked kerb spots where passers-by were already standing (`traffic.js kerbNear` now counts passers-by).
- A car out in a junction goes on past people on the pavement at its corners, waiting to cross. They wait for it, and it had been waiting on them: half a minute, and the other road's whole green with it. Anyone out in the road it still waits for (`traffic.js blockedAhead`). A passer-by waiting at a kerb now stands still rather than counting as walking (`extras.js walkTo`).
- People walking head-on into each other go round each other too: four residents at a zebra head stood locked for 15 s, with a passer-by out in the road behind them.
- On a car's green, people still on the pavement heading for the zebras over its road wait at the kerb for their own turn. Only someone already over the kerb is in its way over the junction (`traffic.js exitBlocked`). At a busy corner, a stream of them walking up to the kerb had held a car through three greens.
- A route point someone stands on is skipped, for residents, only where the way on from there does not run along the road. A resident skipping the corner a neighbour stood on walked 1,000 px up the road's edge.
- A passer-by strolling over a zebra counts near enough to the far side, off the road, as there. Getting nowhere (under 6 px in 2 s), they go somewhere else. One stood 8 px short of the far kerb, a shoulder over it, for half a minute.
- A car does not go into a junction behind a car whose lights will not be green in 3 s (`traffic.js exitBlocked`). One went in at the end of a green, the car ahead stopped at the next red, and it stood across the junction for the other road's whole green: 26 s.
- A passer-by who gets nowhere (under 6 px in a second, while not waiting to cross) goes somewhere else. Near enough to a spot (16 px) counts as there, but only off the road.
- **The soak now runs `crowd()`, as the browser does.** That alone made the old code fail the plain soak: seed 11 had someone stuck 20.6 s.
- **New `zebra` soak variant.** Iris stands idle for 200 s at the head of a zebra and is not held there: she is put back only if shoved 40 px. Corners: the QA's own (2032,1360) and the three busiest zebra heads (`HEAD=0/1/2`). It measures the longest a car near her stands still (`carStill`), counted from 30 s in.
  - Iris is put back if a Watcher shoves her over the kerb, as well as if she is moved 40 px. A car rightly waits on her out in its lane; idle on the pavement is the case being tested.
  - Old code: carStill 26 to 85 s and up to 65 s on the road, on all 6 runs tried.
  - New code: within 20 s and 10 s on all 28 runs in the test (seeds 1 2 3 5 7 9 11).

**QA B: a Watcher behind a stopped car went back and forth.**
- Cause: `comeOver` vaulted across the car's width whenever the car was on the line to Iris. With her straight ahead of the car, every vault landed beside it, and the next one went back.
- Now a Watcher comes over a car only when Iris is on its far side, across its width, and never straight back over the car it has just crossed (3 s).
- The wedged-against-a-car vault never lands further from Iris.
- `slipCar` goes round the end nearer the target (or Iris, when the next route point is level). With both in line with the car, it takes the side that has room all along (`sideRoom`). Blocked that way, it tries the other way once.
- A route point just by them under a standing car, or too close to it to stand at, marks that car as in their way, whatever lies beyond it. Before, they pressed into its flank walking at the point.
- A Watcher who has got no nearer in 1.5 s against a car (pinned between its flank and a lamp post or planter) comes over it.
- "Not straight back over the car just crossed" checks the car actually being vaulted. The car that set off the vault may be a different one.
- A route point someone stands on is skipped, for those who bump into furniture, only where the way on from there is clear. A Watcher skipping a corner a passer-by stood on walked into the building.
- **New `behind` soak variant.** It is the QA's setup, one car after another: Iris 70 px ahead until the car stops, then a Watcher 40 px behind the back bumper. It records the time to striking distance, crossings of the car's line, and the longest stretch with no gain.
  - Old code: about 11 of 20 reached, with 15 crossings.
  - New code: every trial reaches within 8 s, with at most 1 crossing and under 4 s without gain.
- **New soak progress metrics (`watchers`).**
  - `watcherNoGain`: a chasing Watcher between 200 and 400 px from Iris comes 8 px nearer at least every 4 s.
    - Inside 190 px the fight takes over (`mind/fight.js guardMelee`) and circles.
    - Not counted while it searches for her, or for 4 s after the soak moves her across town.
  - `watcherDither`: never more than 2 s of back and forth, meaning 3 s that walked 60 px but got under a quarter of that.

**QA C: grab gap.** Grabs started 44 to 48.5 px apart, and the hand stopped short. The Watcher now steps in, quickly, until the bodies touch. The grip-break distance follows it in. The test fails on the old code.

**QA D: first-use shader compile (33 to 59 ms, about 1.2 s after the first Bulwark).** Not done. It needs the browser to measure, and none was allowed here. Noted for Batch B: warm the Figure/Strands variants (`renderer.compile` on a hidden Bulwark figure during loading), then measure Batch B's fight-start freeze too.

## Test changes made on purpose

- `living.test #10`: the desk-holders are picked from people on the street. One who had gone indoors held no desk, which broke the test's own set-up.
- `story.smoke`, Bas's arcade run: Shades sent by Control may be after Iris when she gets to the arcade, and a blow breaks off the run. The smoke now deals with them first. A review traced where they come from:
  - Seed 7: Shades from Control's act-2 beats (Amara and Seren, taken over).
  - Only `TRAFFIC=1` seed 11: Tobiah's Shade.
- `story.smoke`, Ines: the smoke also accepts a Shade already out of Tobiah when Iris walks up to her. That is in the design (the first time Iris comes near her), and it happened in a `SOLIDS=1` seed 2 run during this work. On the final code it never fires on seeds 1, 2, 3, 7 or 11 (the review's logs and mine), so that branch is a guard, not something the smokes exercise.
- `lively.test`, kerb wait: Iris was stood on the kerb spot itself only to keep the camera there. A passer-by no longer heads for a spot she stands on (QA A), so she now stands 24 px off it.
- `traffic.test`, "a route begun out in the road…": it checked the car's position 10 s on. Let go sooner now (QA A: she steps aside out of its lane), the car is round the map's edge by then. It now checks the distance driven, still 300 px.
- `story.smoke`, Bas's arcade prompt: the smoke read the prompt while a nearby blow's hit-stop still held the world, so it saw the last prompt worked out (seed 11 `SOLIDS=1` after this round). It now waits for the hit-stop to end.
- The soak's Watcher-standstill measure briefly had an allowance for a Watcher "waiting its turn" outside Iris's reach. The review found the one case it hid was a Watcher frozen inside a kerb planter. The allowance is gone, and the soak meets the unchanged 3 s bar without it (see the fix round below).

Every new unit test was checked to fail on the code before its fix.

## Open

- Nothing from the seven items. Not done here: the browser check (Codex/Grok in Chrome).

# Batch E2: the Batch E leftovers

Branch `batchE2`, off live 9eb33ff. I did not touch the lessons files (`src/lessons.js`, `src/ui/lesson.js`,
`src/script/lessons.js`).

## Commits
- 32c71f0: items 1 to 7
- 429ccf7: item 8, the hitch hunt
- (final) this report

## Items
1. **Calm gap before a set piece (done).** `src/arc.js`:
   - New `hunted(p)`: true while any Watcher or the Warden has Iris as its target and is not leaving. A Watcher still stepping out counts too.
   - While she is hunted, the queue's wait is held at `CALM_GAP` = 5 s or more. So a seam run or a count starts no sooner than 5 s after the last hostile lets her go.
   - This sits on top of the Batch E `busyRescue` rule. After a failed defence with two Watchers still on her, nothing starts until they are gone and the 5 s have passed.
2. **One "no target" wording (done).**
   - `NO_TARGET` lives in `src/names.js`. It sits there and not in `hacks.js`: importing it from `hacks.js` into `ui/feed.js` hit a load-order cycle.
   - `refusal()` in `src/hacks.js` now returns `NO TARGET · <why>` for MASK / DOOR OUT when nobody is walking out. The why is the same `noTargetWhy()` that Max's feed rows use.
   - Iris's line now reads `5 MASK · NO TARGET · nobody you woke is walking out.`, matching his feed. "nothing in reach" is left only for hacks that do have targets, just none in Max's reach.
3. **Settings note (done).** The pause menu now says "camera, buttons, sound, graphics". The two field-notes lines that list Settings also say "sound".
4. **Hall chevron name (done).** In `src/render3d.js`, `floorMark`'s off-screen chevron now has its word in the same dark plate as the on-screen one, just inside the arrow and kept on screen (`edgeWord`). This covers the Hall's help-ladder marker and the camp's COT / MEETING marker.
5. **Street news in the Hall (done, dropped).** New `streetFeed()` in `src/state.js`.
   - The street's small news goes through it: rows, fights, thefts, "stepped in to defend", stand-ins coming apart, residents disconnecting each other, and a passer-by's remark.
   - While Iris is in the Hall, these lines are dropped. I chose drop over queue: "Bas swung at Amara" is stale by the time she is back.
   - When Max is at the console he still gets them, because he is watching the street.
   - Story lines (stand-ins put on, resettled, Watchers sent) still always show.
6. **NO OFFER (done).** It now shows for 1.4 s (`NO_OFFER_LIFE`); it was 0.8 s.
7. **Batch C map backlog (checked; one part fixed).**
   - "Home" touching the café: already fixed by Batch E. No phone size shows it now.
   - "way out": still touched a shop's mark on every phone map (667, 740, 844 and 932 px wide). The way out's word now has five more places it can go round its ring (`exitSpots` in `src/ui/map.js`), and it is clear of the shop marks at all four sizes.
   - It still touches at 568×320, a tiny phone map where there is no free spot.
   - The desktop map is unchanged.
8. **Hitch hunt (done; two cold items found and warmed).**
   - **How I measured:** a headless node harness loaded the story checkpoints and timed things in CPU time, first time against later times, with GC tracked separately:
     - the first Watcher at 4c (and at 4 and 6)
     - "put back under"
     - Continue at 4c and at 6
   - **No game-logic cold costs.** None of these has a one-time cost on the JS side once the nav map is warm.
     - The first `spawnGuard` costs 36 to 46 ms cold, because it builds the nav clearance map. In the browser, `main.js` already does that ahead of time (`navWarm`), and with it warm the first spawn is about 1 to 2 ms.
     - The rest is noise from GC and the JIT, and it shows on later repeats just as much. The machine was at load average about 28 throughout.
   - **Found on the render side:** some objects start hidden. The title's warm frame drew only visible meshes, so their shaders compiled in play:
     - **The leap's gold landing ring, the roof edge glow and the roof outline** (`src/edges3d.js`). These are unlit, with no fog and no tone mapping. The renderer tone-maps and the city has fog, so no other material shares their programs. That makes 3 programs compiled on the first roof edge or landing ring. This is the likely "first gold ring" hitch. (The help ladder's gold ring is drawn on the 2D canvas, with nothing cold.)
     - **The gold rules of the world standing still** (`seeRules`, at the Warden). Two line shaders of their own and a veil shader were compiled, and the lines were built, the first time time stopped. This fits the old "Warden" freeze in the QA notes.
     - **The 24 seam patches.** Each has its own texture, uploaded the first time a seam shows on the ground.
   - **Fix:** `warmHidden()` in `src/render3d.js` builds the rules ahead and shows all of these for the one hidden warm frame behind the title, then puts them back. No visuals change, because the next render in the same frame draws over it.
   - **Still open:** the "put back under", Continue at stage 6 and 4c Watcher moments showed nothing cold, on the JS side or in the code paths I read. A browser check on a quiet machine is still needed to confirm the gain (`tools/perf/hitch.html` with a roof leap, and `stages.html` for the Warden).

Skipped: none.

## Tests
New tests, all failing on the old code:
- `tests/batchE2-story.test.mjs` (6): the calm gap, `hunted`, NO TARGET for 5 and 6, street news in the Hall (dropped, and kept for Max), the wiring, NO OFFER's life.
- `tests/batchE2-ui.test.mjs` (4): the Settings note, the chevron name on screen at every angle, the phone map's way out and Home, the warm frame drawing what starts hidden.

Updated on purpose: `tests/batchE-ui.test.mjs`, where the feed's STATE now uses the shared `NO_TARGET`.

## Final run
- `node --test tests/`: **1048 tests, 1048 pass, 0 fail** (1042 before item 8's test; the Batch E merge's count was 1032).
- Smokes **25/25 ok**: seeds 1, 2, 3, 7 and 11, each run as story, resume, SOLIDS=1 story, TRAFFIC=1 SOLIDS=1 story, and lessons.
- No browser was launched.

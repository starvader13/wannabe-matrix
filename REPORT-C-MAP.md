# Batch C, map half: the mini-map, the full map, and finding your way in the street

Owner, 2026-12-24: "improve the map" means both the map and the city. Both are done here. Tests are in
`tests/batchC-map.test.mjs` (8 tests). Full suite: 928 pass, 0 fail. All 20 smokes pass, with one update in `tests/pad.test.mjs` (START is now tap or hold).
Screenshots from the owner's Chrome, one tab, muted server: `run9/batchC/shots-map/`.

## 1. The mini-map (`src/ui/map.js`; `field.js` re-exports `map`)

| Before | Now |
|---|---|
| Grey blocks that all looked alike (`02-before-minimap.png`) | Each kind of block has its own muted colour and a small mark: homes (taupe), café (tan, a cup), workshop (brick, a cog), office (slate, a grid), arcade (violet, a star). Parks are sage, yards are darker, the plaza is stone, the clock tower has a face. Roads are asphalt, pavements lighter, zebras striped the way the traffic runs. Doors show as notches (`03-after-minimap.png`) |
| Iris was a dot and a cone | An arrow that points where she faces, over a faint camera cone (the keys follow the camera) |
| Every resident and stand-in shown as a dot | Quiet map: Iris, the objective's target, allies walking with her, anyone awake and lost, real threats (a Watcher still out, not one leaving; the Warden), a seam. More HUD info brings back the crowd, the stand-ins, Max's other marks, all six sleepers, the "Control thinks you are here" ring, and the "{map} MAP" hint |
| No objective target, except one of the six | `goal()` turns the objective into a place. A person is green (the one to see). The way out is green while someone walks with her (the nearest only; every way out with More). A **place** is a **gold "go here" ring** (lessons-design 3.4): the step-0 lead (clock tower, your father at the café, the nearest café, your workshop, the edge of town), and the stranger or the tower in step 1. The guidance half's help-ladder target, `G.guide.mark` (`src/guide.js` on batchC-guide), is drawn the same way, gold, on both maps at once (the guard allows it to be missing; reads `{x, y}`, or `.ref`/`.at`, and `label`). `G.goHere = {x, y, label}` lets Batch L pin a place too |
| — | Help ladder, rung 1: a gold place shows on the **full map at once**, and on the **mini-map after 45 s** with the same lead and no clue found. It starts again when a clue is found |

**The 86 ms frame: root cause and fix.** The old `plate()` cache kept one bitmap, keyed by its size. A fight
shrinks the mini-map (178 to 128 px) and shrinks it back afterwards, so the whole city was redrawn, and a new
canvas made, on the first frame of every fight and again at its end. The city layer is now cached per size (up to 8,
keyed by size and a world stamp). The fight size is drawn in a quiet moment on the first frame. Each frame copies one
bitmap and draws only the markers.

Measured in Chrome (400 frames, in and out of a fight every 20): the old map averaged 0.126 ms a frame with 1.40 ms
spikes (each one a full redraw). The new map averages 0.065 ms, and after the first frame no frame redraws anything.
I could not reproduce 86 ms itself. It was most likely the redraw plus making a canvas, landing on a throttled frame.
The cause is gone either way. Test: "the city is drawn once per size…" (20 frames in and out of a fight: zero redraws;
under 120 fills a frame, against more than 400 for the city).

## 2. The full map (M)

- **Opening it:** M on keys. On a pad, **hold START** (a tap of START is still the field notes, now on release). On
  touch, tap the mini-map; a drag that starts on it still turns the camera. There is also a **Map** row in the pause
  menu.
- **The world waits:** the map rides on the notes' pause (`G.help`, `G.menu.screen = 'map'`), the same way the camp
  panel does.
- **It shows:** the whole City, each part of town named in its colour (West Side, Clock Square, East Side), and all
  11 street names. It also shows the parks (Orchard Park, Linden Gardens, Mill Green) and the clock tower, with every
  shop named on its roof. On top of that: Adrian at the café, Iris's home, the homes of the six once Iris has talked
  to them, the way out (white until it is the goal), threats, allies and the objective. The heading reads
  "You are in West Side · try: the clock tower". A legend explains the blocks, the marker colours and the districts
  (`04-full-map.jpg`).
- **Closing it, and pointer lock:** opening the map does **not** release a captured mouse, so M closes it and play
  goes straight on. Esc closes it too. With the mouse captured, the browser keeps the Esc and lets the mouse go; that
  release (`mapEsc()` in `src/input.js`) is the Esc that closes the map, and it never opens the pause in the same
  frame. Mouse movement behind the map turns nothing. On the pad, B, A or START close it. A tap on the map closes it.
- **Not available:** in the Hall, while playing Max, or in a conversation.
- **Minds toggle moved:** Minds (model on or off) moved from **M to N**, and the field notes say so.

## 3. The city from street level (`src/wayfind.js` for the data, `src/wayfind3d.js` for the drawing, `src/city3d.js`)

- **Corner signs:** two crossed name blades on a corner lamp at every junction (40 corners), with the two streets'
  names and a band in the part of town's colour. They are unlit, so the names read in any light. One merged mesh, one
  texture.
- **District banners:** cloth banners on the other 40 corner lamps, in the part of town's colour (West Side blue,
  Clock Square stone, East Side plum). One instanced mesh.
- **Café awnings:** each awning wears its part of town's stripe (blue, terracotta, plum).
- **Roof signs:** every café, workshop, office and arcade has a sign on its roof. The shop fronts face the yards, so
  from the road behind you saw only a plain back wall. The arcade's sign is the largest, with yellow lettering. The
  posts are thin and high enough to walk under, so nothing new blocks the way, and no new solids are added (the smokes
  and nav are unchanged). Views: `05-street-roof-sign-and-corner.jpg`, `06-corner-signs-banners-awning.png`.
- **Cost:** the roof signs reuse the shop-sign materials and the batched stone, so they add no new draw call. The
  blades and banners add 2 draw calls. At the same spot, renderer.info read 269 calls and 834k triangles here against
  275 and 849k on the base (crowd noise; nothing measurable added). `tools/perf` launches its own Chrome, which the
  browser rule forbids, so I took these numbers in the owner's Chrome.
- **Colours:** none of the district accents or block colours is a marker colour (green, red, gold); a test checks
  this.

## Owner calls

1. **Pad: hold START for the map.** Every pad button is already taken on the street. START now opens the notes on
   release instead of on press (about 0.1 s later). The other choice would be a pause-menu row only.
2. **Minds toggle: M → N.**
3. **The clock tower** is the guidance half's (`src/tower3d.js` on batchC-guide). The map draws it as a face labelled
   "Clock tower". Nothing here touches the tower, so the two branches merge cleanly.
4. **Names:** I made up the street names (Kiln Lane, Mercer Street, Bell Street, Clock Street, Garner Street, Rook
   Lane; North, Market, Square, Linden and South Road) and the park names (Orchard Park, Linden Gardens, Mill Green).
   They are in `src/names.js` (`STREETS`, `PARKS`). Rename them freely.

## Grok review fixes (2026-12-24)

1. HIGH, opening the map dropped the mouse and the map closed itself: `releasePointer()` let go of the mouse whenever
   `G.help` was set. Now `shouldRelease()` (`src/input.js`) keeps the mouse captured over the map. A release the game
   asks for goes through `letGo()`, and `mapEsc()` ignores a lock loss within 500 ms of one. Test: review 1.
2. The west-to-east street names sat on the north-south roads. They now sit over block centres.
3. The map refuses to open during a fade, and closes if a fade, the Hall or a scene starts.
4. The layer cache is keyed by `cityStamp()`, which `gen()` bumps. Evicted bitmaps are shrunk to 0 so their memory
   goes at once.
5. Banners stick out towards the west-to-east street beside their lamp, faces along it (`bannerPose`).
6. Roof signs: the posts stand in the parapet and the board's foot is about 1.8 above the roof (people are 1.12).
7. Step-0 leads "talk to someone twice", "let Control play" and "watch the sky" are actions, not places, so they get
   no ring. This is deliberate; the heading still names them.
8. Minds is "N" everywhere (main.js, model.js). The full map has a CLOSE button for a thumb. The More HUD north mark
   reads "↑ NORTH".

## Chrome QA fixes (2026-12-24)

- **M1, a marker for every step:** `goal()` is now audited step by step.
  - Step 0: the guide's current lead, following its rotation. The mini-map shows it once `G.guide.mark` is up.
  - Step 1: the stranger or the tower.
  - Step 3: the Watcher (red).
  - Step 4: whoever `flow()` names: the one to talk to, wake, defend, or fetch from a doorway. Also the way out while
    walking someone, and the seam (gold).
  - Step 5: the Warden (red).
  - Step 6: "sit with your father" marks Adrian at the window table (green), and "walk him" marks the tower.
  - The Hall has no street map.
  - Test "QA M1" walks every step.
- **M2, the full map on a phone:**
  - On a phone on its side the map takes the full height, with the heading and CLOSE in a column beside it.
  - No word is baked into the cached picture any more. Every label is placed each frame by priority (people and the
    objective, then landmarks, shops, streets). Each tries fallback spots, keeps clear of marker boxes and other
    words, and is dropped when there is no room.
  - Text sizes follow the map's scale, and the district names shrink to fit their part of town.
  - Test "QA M2": no overlaps and everything on the map at 667x375, 844x390, 1024x600 and 1440x900; on phones the map
    fills more than 55% of the panel.
  - Shots: `07-phone-full-map-667x375.png`, `08-full-map-1440x900.png`, drawn in the page and saved by the server.
- **L4, tags over the prompt:** the interact prompt's spot is reserved before anything else draws. Every tag steps up
  (or, at the top, down) until it clears the prompt and the tags already drawn.
- **L7, tags under thumb buttons:** on a phone, tags (edge-arrow names included) also step off the on-screen buttons.

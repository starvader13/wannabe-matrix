# Batch E, UI half (branch batchE-ui, off 7b92b94)

Story/lesson items were left to batchE-story. I did not touch act-2 staggering, the guide ladder, sleepers, lessons, feed naming, objectives, the tower E prompt or the ending text.

## Medium

**E2: one fight callout at a time.** New `src/ui/callouts.js` (`arrange`, `clearOf`) is the single channel for every word over a head:
- the fight's words: RIPOSTE, PARRIED, FEINT, the broken guard, COUNTER, FLANK
- the lessons' CLEAN / HIT / EARLY / COUNTER ×2 / +20 FOCUS (`src/script/lessons.js` FLOAT)
- the damage numbers

How it behaves:
- The newest word is drawn about 25% larger, with a small pop.
- An older word fades out within 0.14 s once a newer one is up.
- Numbers keep only the newest per person.
- In slow motion only one overlay shows: the newest word, or failing that the newest number.
- The lead callout steps up clear of the interact prompt, the EXIT/world tags and the other HUD tags. `src/ui/field.js` publishes those boxes as `G.tagBoxes`.
- Street speech plates are not part of this channel and are unchanged.
- Both the 3D and the flat renderer use it.

**E3: camera.**
- *Canopy:* a tree crown with the lens inside it, or within 0.35 tiles of it, takes the near veil (90% of it drops out) as a whole. It uses the existing per-instance `aNear` path: `inCrown` in `src/street3d.js`, and leaf material flagged `userData.crown`. This applies to every tree, not only the one by the tower.
- *Top-down:* past 0.62 rad of pitch, buildings stop the boom the way the tower does, fully by 0.85 rad. Between those angles it blends, so there is no jump. A level view still uses the wall cut. Nothing changes when the boom starts indoors. This is `roofStop` in `src/camera.js`, so the camera no longer goes through a roof and shows the café's insides.
- *Red camera cone:* the fan's fill and edge now fade toward the bottom of the follow view: full strength down to 60% of the screen height, gone by 97%. The red peak alpha is also lower (0.30 → 0.20). The Max feed and the flat view keep a flat fill (`fanInk` in `src/ui/feed.js`).
- *Awning (I read "Adrian hidden behind the awning" as the 3D café):* seen from above and close by, the café awning thins to a stipple of up to 80%. It stays whole when seen level or from far off. This is `awningVeil` / `awningFade` in `src/city3d.js`.

**E4: STOP TRAFFIC against the Warden.** I made it work, through Iris's shared key 3:
- While the Warden is out, her 3 jams the junction nearest the Warden that is within Max's reach of her, instead of the one nearest her.
- The Warden standing on that crossing does not bounce the upload (a Watcher still does): the jam is built round it.
- Inside the jam the Warden moves at the existing √0.5 pace (about 71%) for the jam's 10 s. Max says "The crossing is jammed round the Warden. It has to wade. Use it."
- Why this and not changing the text: the boss rule is "the Warden cannot be held for long; it can be tripped". A slow-down it can walk out of fits that rule. It costs 45 time and 24 trace, and a hot trace already makes the Warden faster, so it is a real trade. The 3 s TRIP offer stays the stronger tool. Tab to Max's feed stays shut during the fight, so nothing in the boss design changes. The unlock text ("from the third act, and against the Warden") is now true.

**E7: volumes.**
- Settings has a new SOUND tab with Master volume, Music and Effects. Effects covers blows, steps and the street's ambience.
- They are saved in localStorage as `volMaster`, `volMusic` and `volEffects` (defaults 1 / 0.8 / 1).
- They are applied live by `applyVolumes()` as soon as a slider moves, even while the menu has paused the frames, and `updateAudio` re-applies them every frame.
- Keys and pad: ←/→ in steps of 5%. Touch: drag zones. `?mute` still silences everything.

## Low
- **Title footer:** V now works on the title (calm camera, with the on/off shown live). H is no longer advertised there, because the notes open inside the story.
- **Settings key hint:** now a full-width line at the foot of the panel, instead of the few pixels left beside the tabs.
- **Settings order:** tabs follow the device. Keys/pad: CAMERA, GAME, PLAY, SOUND, PROGRESS, TOUCH. Touch: TOUCH first. The new PLAY tab holds Hold Q for Focus, Wider dodge window and Hunger. PROGRESS now holds only the two rows that throw something away.
- **MASK / DOOR OUT:** new hackRows state `notarget`, with a reason (`why`): "nobody you woke is walking out", or `exitWhy()`. The feed shows "NO TARGET · …", and the HUD and touch pills dim.
- **Refusal wording:** Iris's warning for a locked hack is now "2 OPEN DOOR unlocks after the first seam." (no colons). `UNLOCKS` in `src/hacks.js` holds the line for each hack. Max's feed and `refusal()` keep their own words.
- **Y with no offer:** a small "NO OFFER" mark over Iris on every press (it does not stack), plus a deny sound. Max's line is still on its 5 s gap.
- **Completed marker:**
  - A win ending is recorded under its own key, `bt.done` (count and ending title), once per ending.
  - The title shows "✓ COMPLETED · <ENDING>" (with "· N TIMES" after more than one) over Continue, or on a fresh title.
  - Delete saved progress keeps this record.
- **Quit to title:** last row of the pause menu, asked twice ("Press again to quit"). `quitToTitle()` writes the save, stops any further writes this visit and reloads to the title, where Continue picks the story up. On a short phone the pause list goes into two columns, so rows stay at least 44 px.
- **Maps:**
  - The clock face is a box that words keep off.
  - A way-out ring that would touch the face is moved out past its rim; its word goes to its far side, or above or below.
  - People's names try spots clear of the shops' marks first: this fixes "Home" touching the café, and "Adrian, the window table".
  - "Clock tower" is placed first.
  - The heading now reads "You are in West Side · Next: Ines" (also "Try:" and "Head for:").
- **Phone edge tag vs the ⇄ MAX button:** round buttons had no width, so their keep-out box was NaN and never got in the way. Their box now comes from the radius, plus the name under the button.

## Tests (failing first where practical)
- `tests/callouts.test.mjs` (6): one word at a time, lesson labels in the same channel, one number per person, slow motion shows one overlay, speech not included, stepping clear of a prompt, renderer wiring.
- `tests/batchE-cam.test.mjs` (3): crown veil, roof stop with its blend and the indoor case, fan fade.
- `tests/batchE-ui.test.mjs` (13): E4 aimed at the Warden and the no-Warden case, unlock wording, Y feedback, NO TARGET, volume mix, SOUND tab by keys with drag zones and the foot hint, device tab order, Hunger in PLAY, Quit to title saving, completed mark, title keys, maps (face, shop marks, heading) at phone and desktop sizes, edge tag vs round button, awning fade.
- Tests updated on purpose:
  - `touch.test.mjs`: tab indices on keys, the three new settings.
  - `hacknum.test.mjs` and `story.smoke.mjs`: the new "unlocks" warning wording.

## Final run
- `node --test tests/`: **1010 tests, 1010 pass, 0 fail.** The baseline at 7b92b94 was 994.
- Smokes: **25/25 ok**. That is seeds 1, 2, 3, 7 and 11, each run as story, resume, SOLIDS=1 story, TRAFFIC=1 SOLIDS=1 story, and lessons.
- No browser was launched. These still need checking in Chrome:
  - how the canopy veil looks
  - the awning stipple from above
  - the fan fade
  - callout readability in a real fight

## Review fixes (Grok review, commit 3504278)
All six findings were real and are fixed:
- **HIGH: camera cones on Max's feed.** With a screen height of 0 the fan now gets a flat fill, so the cones show on the feed again.
- **MEDIUM: other words stealing the lead.** The callout channel now takes only:
  - fight words (`tone: 'fight'` in mind/fight.js, combat.js and main.js)
  - lesson marks (their FLOAT words)
  - damage numbers

  NO OFFER, hack names, CAMERA, SEARCHING and BETWEEN TICKS go back to their old drawing, a row each.
- **LOW: callouts placed against last frame's labels.** Callouts are now drawn after the HUD (`drawCallouts`), so they use this frame's prompt and label positions.
- **MEDIUM: STOP TRAFFIC spent for nothing.** With the Warden out, only crossings within the jam's reach of the Warden count. If there are none, the hack is refused with "no crossing near the Warden" and costs nothing.
- **MEDIUM: Quit to title after a failed save.** It now reloads only after the save is written. If the write fails, the pause menu stays open and shows "Could not save here: not quitting", and nothing is held back, so later saves still write.
- **LOW: wrong Settings tab in the notes.** The camp and story notes now say Hunger is under Settings › Play.

After the fixes: **1015 tests, 1015 pass.** Smokes **25/25 ok**.

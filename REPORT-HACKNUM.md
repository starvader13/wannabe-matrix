# One hack list for Iris and Max (branch hacknum)

Owner's decision (2026-12-24): Iris and Max share one numbered hack list.

## The list (src/hacks.js ORDER, numbered in unlock order)

| # | Hack | Short name | Unlocks |
|---|------|------------|---------|
| 1 | FREEZE CAMERA | CAMERA | when Max comes on the line (stage 4) |
| 2 | OPEN DOOR | DOOR | act 2, or after the first seam |
| 3 | STOP TRAFFIC | TRAFFIC | act 3, and against the Warden |
| 4 | CHANGE NOTICE | NOTICE | after meeting Max, while Control runs the City |
| 5 | MASK | MASK | after meeting Max |
| 6 | DOOR OUT | DOOR OUT | after meeting Max |

## How it works
- **Iris's key n asks Max for hack n.** He does that hack (`askHack` in src/hacks.js) at the best target in his reach of her: for the camera, one that has her in shot comes first; otherwise the nearest target that will take it. Cost, trace, cooldown and upload are the same as when he fires it from his feed. Max's feed is unchanged: it is still where he aims.
- **Scripts add to an answer. They never swap it for another hack.** `on call n` still runs, and n is now the hack's number on the list. Whatever a script does comes on top of the hack. So "same number = same hack" always holds, and the HUD can always show the hack's real name.
- **Warnings (keeps the Batch B rule).** Iris is warned only when neither the hack nor any script did anything. The warning says why: e.g. "2 OPEN DOOR: not yet: from the second act...". If the hack failed but a script did something, Max says why in a short spoken line, not as a warning. Bare `call` events (from lessons and tests) still give the old "nothing I am running answers key n" warning.
- **Locked hacks look locked everywhere** (all read `hackRows()`):
  - Iris's HUD list: faint, no price
  - Max's feed: faint, with when it unlocks
  - both touch pill sets: dimmed
  - field notes: say when each unlocks
  - console briefing: "locked: ..."
  - Iris asking for a locked hack gets the same "not yet" reason the feed gives.
- **Max's offer moved off key 4, because 4 is now a hack.** Keys: **Y**. Pad: **D-pad down held**. Touch: the offer pill (it now sends KeyY).
- **Pad mapping, the same for Iris and Max:** D-pad up/left/right/down tapped = 1/2/3/4; left and right held = 5/6. Max's old bumpers + A still work on the feed. New `DP` glyph (whole D-pad) for the "1 to 6" hints.
- **Touch:** Iris's fan now shows the same six as Max's feed pills, two to a row, inside the old column width, plus the fighters. Locked or unaffordable ones are dimmed.
- **HUD:** a 3x2 list ("1 CAMERA 20 / 2 DOOR ...") in More HUD info. On the quiet screen it shows for 4 s after Iris presses a number key, then folds away. I did not make it a standing row on the quiet screen, to respect the owner's "too much data" rule (Batch B).
- **Shipped scripts:**
  - New slot-2 starter: adds a 3 s hold to hack 1 and 10 s of static to hack 3 when she is hunted.
  - Ready "calls" scripts rewritten as add-ons: fight, slip, lean.
  - `WORDS['on call n']`, the console briefing and the phone "calls" section are reworded to match.
  - The 'low health' line from Max now names whichever key a script adds a hold to.
- **Old saves:** a saved slot holding one of the four old shipped call scripts word for word loads as its new version (`weft_book.js` RETIRED / `renewed`, applied in `weft_host` load). Scripts the player wrote are kept as written and still run, now as add-ons. Game saves (checkpoints) needed no change.
- **Text:** Max's meeting line, the new-hack feed line (each hack now shows its key), and the field notes. The notes have a new "One list" entry and all six hacks are listed with their keys; before, only 3 were listed.

## Review fixes (round 2)
- **M1: a locked hack is locked all the way through.** His scripts get no `call` for it, so nothing is added and nothing is spent. Iris gets the "not yet" warning.
  - An unlocked hack that can't be done right now (cooling, out of reach, nothing to target) still gets the script add-ons: Max does what he can.
  - What a script adds to key n rests for as long as hack n cools. Tapping a cooling key can't chain freezes.
  - The walk-out smoke step uses the slip script's front door on key 1 (the camera), since key 2 is locked in act 1.
- **L1: only commands that actually did something count as an answer.** A refused command or a `!say` line is not an answer, so she gets the proper warning.
  - "Lean calls" is removed from the ready scripts.
  - An old saved copy of Lean calls loads as an empty slot.
- **L2: Max's "leaking" line checks he can pay for the hack and the hold together.**
- **L3: pressing a number while Max's scripts are paused still fires the hack.** This is intended: he does the hack by hand. Only the script add-ons stop. If he is down, the hack is refused with "Max is down Ns".
- **L4: the pre-rename starter ("Wren asks from inside...") is mapped to the new starter.**
- **L5: Iris's phone column.**
  - It is 1.32 pills wide only where that column is clear of every fight button. Otherwise it is 1 pill wide, as before, and the hack cells write the number before the name instead of boxing it.
  - A cooling cell shows its number and seconds only.
  - New tests at 667x375 and 740x360 (sizes .9/1/1.3, both hands, fan and fan+offer): no pill over a fight button.
- **New tests for these fixes:** tests/hacknum.test.mjs (5 new or extended) and tests/touch.test.mjs (2 new). All fail on the previous commit and pass now.

## Files
src/hacks.js, tick.js, weft_host.js, weft_book.js, player.js, prompts.js, pad.js, touch.js, console.js, script/spine.js, ui/instruments.js, ui/reference.js, ui/touchpad.js, ui/glyphs.js.

## Tests
- New **tests/hacknum.test.mjs** (9 tests). All 9 fail on `merged` and pass here:
  - same number = same hack / name / key / pad button
  - Iris's n starts the same upload as Max's n on the feed
  - `on call n` gets the list's number; scripts add on top of the hack
  - warns only when nothing answered
  - locked agrees on both sides
  - pad and touch map numbers the same way
  - player.js handles keys 1-6; Y takes the offer and 4 no longer does
  - old saves are migrated
  - notes, console and HUD read the list
- Updated tests, all intended behaviour changes:
  - **arc:** reads script add-ons now; the offer is on Y
  - **host:** the starter's hold only fires when Iris is hunted; the refusal test uses an explicit door script
  - **pad:** DL/DR/DD are tap-or-hold
  - **touch:** the list is there from stage 4; 8 pills; two cells per row; the offer is KeyY; the ready-scripts rule
  - **hacks:** the notes list all six from the table
  - **switching:** new wording of the new-hack line
  - **story.smoke:** keys 1 and 2 ask for camera and door; the door walk-out uses the slip script on key 2
- Full suite after round 2: **968 tests, 968 pass**; smokes 20/20 ok. (Round 1: 962/962. Baseline on `merged` was 953/953. In the full run on my branch, 3 tests failed: the checkpoint resume test and the furniture seeds 7 and 11. That run started while I was still editing story.smoke. I re-ran checkpoint.test and pathing-fuzz.test on their own after the smoke was updated: 41/41 pass. I did not re-run the whole suite in one go after that.
- Smokes: **20/20 ok** (SEED 1 2 3 7 11 × story, resume, SOLIDS=1 story, TRAFFIC=1 SOLIDS=1 story).
- Browser check (owner's Chrome, one new tab, serve3 on port 5294, in-page events only; the tab is closed and the server stopped):
  - Pressing 1 started the camera upload next to Iris.
  - Pressing 2 in act 1 gave "2 OPEN DOOR: not yet...".
  - The quiet HUD list appeared and folded away.
  - Locked entries showed faint.

## Owner calls
1. **Scripts add, they don't replace.** That is the only way the same number can always mean the same hack. Want a "replace" option?
2. **HOLD is no longer a key of its own.** Iris now gets a freeze from scripts: the starter adds one to key 1 when she is hunted, and slot 1 still freezes on hurt. Max's offer can also trip the Warden. OK for the Matrix feel?
3. **Offer key is now Y / D-pad down held.** D-pad left and right held give 5 and 6. Different keys?
4. **Short names** (CAMERA, DOOR...) are used in Iris's cramped HUD list and phone pills. Full names (FREEZE CAMERA...) are used everywhere else.
5. **On the quiet HUD the list shows only for 4 s after a number press.** Make it standing?

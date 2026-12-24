# Batch B, UI half: the quiet screen and the markers

Owner, 2026-12-24: "too much data on the game screen", "too many green and red markers". The street now keeps a
quiet screen by default. **Settings › Camera › More HUD info** (off by default, `hudMore`) brings every count, key
and label back exactly as before. The rules live at the top of `src/ui/instruments.js` (`QUIET`) and
`src/ui/field.js` (the colour table). Tests: `tests/batchB-ui.test.mjs`, plus a phone test in `tests/touch.test.mjs`.

## HUD inventory (desktop 1440x900 unless noted)

| Element (where) | Before | Now (default) | Why |
|---|---|---|---|
| IRIS HALE name + tally (top left) | always | conditional, with the vitals | a name is not information |
| Health number + meter | always | conditional: fight, low (half or less), hurt in the last 4 s; fades in/out | only matters when it moves |
| Focus row | always ("FOCUS / LOCKED" before rank 1) | conditional, with the vitals, and never while locked | a locked meter is nothing to read |
| Body meter | Hall, or body under 40 | kept (Hall: when under 40) | it is the Hall's one concern |
| WANTED meter | always in stage 4 | conditional: 30 or more ("Watchers coming") | actionable only then |
| District line (WEST SIDE / CURFEW · mood) | always in stage 4 | behind toggle | background state |
| Times caught | when on | kept | rule is off today anyway |
| Objective (top centre) | all rows | kept, one line (two only if it must wrap, then ellipsis); phone: one under the action cue | the one thing to do |
| Rescue steps row (01 CONVINCE ...) | always in stage 4 | behind toggle (the DEFEND count stays: it is the objective then) | duplicated the objective |
| Escapement ornament over the objective | always | kept (only with the objective) | the game's signature, tiny |
| Action cue (Dodge now, Car vault...) | when actionable | kept | actionable by definition |
| Control is playing for you | when on | kept | actionable |
| Warden bar | in the fight | kept | real threat |
| FREED big number + tally (top right) | always | conditional: 4 s after the count changes ("FREED · 1 of 6 · coins") | progress, not a standing gauge |
| Control power % · coins | always | conditional, with the count (power: toggle) | numbers nobody acts on |
| MAX / YOUR OPERATOR + status | always | behind toggle; reasons for Tab now appear under the objective | status, not action |
| Hack time meter | always | behind toggle (the feed and offer pill show cost) | status |
| Call row ({ask1} HOLD 36 ...) | always | behind toggle (and in the field notes) | a reference card, not a prompt |
| "{offer} take his offer, when he makes one" | always | cut (the real offer pill shows when he makes one) | a prompt with nothing to act on |
| Max's offer pill | when offered | kept | actionable, on a clock |
| Effects (held / blinded / door open) | always while on | kept, one line | Max's help working now |
| CAMP / roles line | always | behind toggle | status |
| Drone raid clock | when on | kept | urgent |
| Feed (right) | up to ~14 s, many lines | two lines, 7 s; in a fight only warnings | stacked text was the worst clutter |
| Reason Tab did nothing ("Max: not now. ...") | feed line, or nothing | conditional, one line under the objective for 2.6 s | readable where the eye is |
| Footer "THE CITY / Inside the game" | always | behind toggle | flavour |
| Footer key list | always | conditional: while being taught (before the first fight), on a roof (the leap), Max on his feet (back / sit), mouse-look reminder | the field notes hold the rest |
| First-time "Tab Max: see your street" cue | until Tab is pressed (forever) | conditional: 20 s, then stops (button on phone stays lit) | it never went away |
| Mini-map | always | kept | orientation |
| Mini-map "N ↑" and "04:10 PM" | always | behind toggle | flavour |
| SAVED | 2.4 s | kept | fades by itself |
| Corner scrims (dark slabs) | always | only under what is drawn | an empty dark corner is clutter too |
| Phone: quiet counts (freed, coins, Max) | always | conditional, as desktop | same rules |
| Phone: hp + focus | always | conditional, fades | same rules |

## Markers inventory and the colour language

Green = your goal, and help on your side. Red = danger only. Gold = seams (and the roof landing ring). White = the rest.
The legend is the first block of WHO IS WHO in the field notes (H).

| Marker (file) | Before | Now |
|---|---|---|
| Follower link line (field.js) | green / white / **red** when far or lost | green while following well, white when falling behind or lost |
| "lost you · go back" arrow and tag | red | white |
| "calling for you" tag | red, and missing when the walker was off camera / behind it | white, and an edge-of-screen tag with an arrow when off camera |
| Grip ring + GRABBED tag | red | red (danger) |
| Walking-out count ring | green, red hand | green, green hand |
| Way out rings: EXIT / FRONT DOOR / DOOR OUT | all three (one arrow) | nearest only (all with toggle) |
| Escort "show them" ring | gold | green (it is the goal) |
| Sleepers' doubt marks over heads | every sleeper within 300 px | the objective's target, anyone ready, and anyone Iris has already moved nearby (all with toggle) |
| READY tag | gold | green |
| "not listening" slash | red | white |
| Arrow to the objective's person | white or gold | green |
| Defence ring | white (warn) / red (wave) | same; the "Watchers left N" tag only with toggle (the objective says it) |
| Max's marks | every mark | the nearest one, plus a seam (all with toggle) |
| Seam ring | gold | gold |
| Map: someone awake and lost | red dot | white dot |
| Map: Iris + view cone | red | white |
| Map: Max's marks | red | white (gold for a seam) |
| Map: the six asleep | all six (white, gold when ready) | the objective's one only, green (all six with toggle) |
| Map: "where Control thinks you are" dashed ring | red, always | toggle only |
| Map: Watchers, the Warden | red | red |
| 3D: "?" over someone awake and lost | orange | dark grey |
| 3D: "››" over a follower | green | green |
| Hacks: looped camera fan + LOOPED tag | blue | green (Max's help) |
| Hacks: camera settling on her | red | red |
| Hacks: Max's open doors | green | green |
| Hacks: jammed junction | amber | green |
| Hall: someone at a cot | red | green (the goal) |
| Hall: the meeting | gold | white |
| Blows winding up, aimed pistol, the tell glint | red / white | unchanged (danger) |

## The other items

- 4: `{hack5}`/`{hack6}` were raw: prompts.js now has hack5/hack6 (pad: bumpers then A), the feed falls back to the
  number. Q/R stuck on MASK: escort targets are new objects every call, so `indexOf` never found the lit one; it
  matches on id now, and the stepped-to target stays lit while the cursor rests on it.
- 5: the footer "Tab Max · SEEN" pill is gone from the quiet screen; a refused Tab says why under the objective
  (also for the silent cases: mid-move, knocked down). A call key no running script answers now says so in the feed.
  The first-time cue stops after 20 s.
- 6: Max says who he is the first time he speaks (stage 4 prompt, or the radio after the first rescue), never twice;
  the meeting no longer re-introduces him. Camp chatter's first line (cold, the café, a sister, "happier asleep")
  is only ever said by someone who was asleep, never Ruth or Max. The sleeper's status line shows only on their own
  pages. Patience: the limit comes from trust once won (`a.trusted`), not today's mood, and the count is clamped.
  (I could not reproduce Elias at 2/2 from 4/4: with the new limit he always reads x/4; please re-check in play.)
- 7 + QA2: one meaning, `freedSplit`/`freedWords` in src/script/rescues.js: the six named, others beside it:
  objective "(1 of 6 freed · 2 others)", HUD "FREED / 06 · +2", title "Waking the district · 1 of 6 freed · 2 others".
- QA2 banner: "THE WATCHERS ARE GONE" only when none is still after Iris or the one she defended; "THE WATCHER IS
  GONE" for one; otherwise "ONE WATCHER IS STILL ON YOU" / "N WATCHERS ARE STILL ON YOU".
- 8: the rank-1 banner says "Use {focus} to stand in the gap" (Q toggles; the pad's trigger holds).
- 9: in the Hall the street objective gives way to the Hall's own line ("Max is at his console: go and meet him" or
  "Your cot takes you back in"); camp goals and later steps' Hall objectives still show.
- 11: an edge indicator for "calling for you" when the walker is off camera or behind it.
- 16: Esc on the street opens the pause menu, and the Esc the browser keeps when it lets the mouse go is taken as the
  same press (one press = release + pause; deduplicated so it cannot open and close the menu at once). Playing Max,
  Esc stays his way back to Iris.
- 17: phone 667x375: the objective is capped (one line under the action cue, two otherwise) so it stays clear of MAX;
  Max's offer/call column is placed where it is clear of every fight button, its name, the stick and the map band.
  The offer is clear at every tested size; with everything unfolded by hand on the smallest phones it falls back to
  the old spot. Subtitles go up over a low column instead of squeezing beside it.
- 18: the ending's page button reads FIRST PAGE on the last page.
- DOOR OUT: band is 80 to 250 px (owner's 250 px max).

## Full-flow QA extras (added mid-batch)

- HIGH `{hack5}`/`{hack6}` raw: fixed (above). The feed's hint already reads "1 to 6 By number".
- (b) Locked MASK / DOOR OUT read "once Iris has come to meet you" (the feed is read only as Max).
- (c) Stale Hall objective: the Hall shows its own line in steps 4/5 (item 9).
- (d) Meeting Max is written to the save the moment the meeting starts (it waited for the last page, then a
  1.2 s delayed checkpoint that pauses through fades).
- (e) E prompts: in a fight (a Watcher within 320 px, a defence, the Warden, Iris mid-blow) no errands are
  offered (Ruth, café, arcade, shift; people and ways out still are); the errands also stop after step 4 (no "Eat" at
  the father's window table, no Lantern Run mid-Warden, no "Talk to Ruth" in the first fight).
- (f) Warden bar: its health never goes below 0; under a quarter before the turning point the bar says
  "IT WILL NOT FALL · LET IT GRAB YOU, THEN Q"; kneeling, "IT KNEELS · E HOLD HIS HAND".
- (g) FREED count: one definition (above).
- (h) A Max line in the subtitles is not also a feed row while it is on screen (kept in the feed for later).
  New hacks in one frame are one line ("Max can loop..., open... and jam... now"), and a Continue does not
  re-announce what he had before the save.
- LOW: Adrian's escort option reads "Take his hand"; the lamp says "Talk to Ruth" from her lesson on; Control's
  cabinet has no E on it until her father is out ("Control's cabinet · not yet"); patience 3/2 fixed (item 6).

## Round 2

- The foot of the screen is a stack of slots (src/ui/notices.js `slots`): from the bottom Control/loudspeaker,
  Max's radio, a voice, then Iris's thought (the teaching line); Max's first-time cue goes above the highest one.
  Tested: no two boxes intersect (the loudspeaker's name above its line was meeting Max's line too).
- The floating "8": a blow's damage number stayed where the blow landed (over a doorway, mid-air once the target
  moved); it now rides on whoever took it, and there is none over Iris (her health says it). src/marks.js floatAt.
- The cyan diamonds were a mark over every sleeper's head (cyan; amber once ready). Now: only the objective's one and
  anyone ready to wake, in green; every sleeper (white) and stand-ins (grey boxes) only with More HUD info.
- One wording: "held by fear / comfort / love / pride" once read (street label and conversation), else "asleep".
- Edge arrows pointing the same way stack their names; a thing marked twice gets one ring and one name.
- The camp is silent over any scene and in the last step (the cabinet, the end).
- A curfew starting where Iris is: one short banner ("WEST SIDE IS UNDER CURFEW").
- The ending's camp line no longer repeats Ruth's lamp line; the greyed "· · ·" option is gone.
- Settings names the tab keys ("Q E  TABS", the pad's bumpers) at a readable size and ink.

Not done: (a) hack numbering, put to the owner. TOUCH tab left as is.

Not done (owner call or out of time): (a) the two numbered lists are different systems (Iris's calls are named by
whichever of Max's scripts answers keys 1-3; Max's console hacks are fixed 1-6), so unifying them is a design change:
the quiet screen now hides Iris's call row (More HUD info shows it). "held by Control" vs "held by fear", the "8"
glyphs, overlapping SEAM labels, camp barks over the last scene, the curfew banner, the ending's repeated lamp line,
the greyed "· · ·" option, the TOUCH tab on desktop (deliberate: "every tab is always there"; desktop opens on
CAMERA), and the tab-switch glyph.

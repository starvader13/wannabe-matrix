# Batch B, world/AI half

Branch `batchB-world` (from `merged`). New tests: `tests/batchB-fight.test.mjs`, `tests/batchB-follow.test.mjs`, a fight
soak in `tests/traffic-soak.test.mjs` (`tools/traffic_soak.mjs VARIANT=fight`). Each test fails on the old code.

## Fight reactions (top priority)
- **One answer to "is there a fight here?"** `src/panic.js fightZone()`: a Watcher or the Warden near Iris that is fighting
  (swinging, aiming, gripping, or within 300 px of its target), Iris knocked down, or a real blow, shot or crash near her
  in the last 4 s. A punch or kick at nothing is not a fight. Root cause of "a punch at nothing empties the street":
  `extras.js trouble()` treated any swing of Iris's (`p.atk.phase !== 'idle'`) as trouble.
- **Passers-by:** 40% duck into the nearest doorway that is not towards the fight and go indoors (allowed in shot); the
  rest run if close, or hurry if further off. Before moving they give a short startled look (shorter the closer they are).
  Where they stop they cower (`e.cower` gives the render a strong hunch) and turn to watch the fight. They no longer stand
  frozen. After the calm, people step back out of doors in plain sight (`EX.back`, 10 s).
- **Residents scatter too** (`agents.js scatterStep/startScatter`, new act `scatter`). This covers everyone within
  540 px of the fight (760 px for a shot), not just passers-by within 260 px. Some duck into doorways, the rest go well
  away along the pavements. They wait at kerbs for the lights and cars like anyone else (`atKerb`). If they are kept at a
  kerb more than 8 s, they hide where they are. If the fight comes close, they move on again. They cower until it has been
  quiet for about 6–10 s, then go back to their day. Never affected: the woken, Adrian, stand-ins (Control's eyes: they
  watch), anyone a story beat is directing, escorts, anyone talking with Iris, anyone in a grip. Plus a short "gasp" sound.
- **Running obeys traffic:** `flee` is no longer exempt from the road rules (`ROAD_OK`). It waits at kerbs and steps off
  the road if it stops there.
- **Watchers take bystanders during fights** (`agents.js reinforce`). Only in step 4, after 4 s of real fighting. First a
  0.8 s tell in world time: the person stops dead, flickers to wireframe, and a red ring closes twice. Then `possess()`.
  A passer-by can be taken too: a Watcher simply replaces them. A blow during the tell breaks it ("REACH BROKEN").
  Limits: cap per fight = 1, +1 from act 2, +1 at Wanted ≥ 60 (max 3). Wait between = max(5, 12 − 2·(act−1) − Wanted/30)
  s. Never more than 4 Watchers on Iris. Hosts must be 120–460 px from her, and in shot is preferred. Never taken: the
  six, Adrian, the woken, escorts, Ruth or Max, anyone directed by a story beat, anyone talking with her. Story beats
  (`arc.js`, waves, `updateTally` heat) are unchanged.

## Followers
- `persuade.js wakeBlock`: no new wake while 2 woken are still inside. The reason ("walk out the 2 you woke first") shows
  on the wake option, and is checked again when the channel finishes.
- A lost follower (600 px, 5 s) walks to the nearest door within 320 px and waits there (`lostWait`). Passing by no longer
  picks them up (before, anything within 350 px did). They come when Iris gets within 80 px, or asks, or takes their hand.
  The field shows "X is waiting · go back".
- `ui/field.js`: two or more following close and easy collapse into one "N following" tag over Iris. Anyone falling
  behind, lost, held or calling still gets their own line.

## Other items
- Item 3 (passers-by frozen mid-stride during cine lines): `extras.js held()` now clears `moving`.
- Item 10: a light wall bump no longer drops the hand (only a fall does). `takeHand()` out of a doorway now starts the
  45 s hide cooldown.
- Item 12: followers match Iris's speed plus a catch-up per pixel over 56 px, between brisk walk and run. While she
  jogs they average under 90 px back (before: 124 px average, 226 px max).
- QA4 squeeze: the 48 px shove is fixed. `combat.js holds` now lets the street jostle idle Iris at most 5 px from where
  she stopped (`p.restAt`, set in `player.js`); after that she holds. The pass-through as a last resort, Batch A's design,
  is kept: a stricter "never through Iris" version broke Batch A's narrow-kerb test, because the walker could never get
  by.
- QA4 Tobiah: trailing someone (`follow`) is "calm" walking: by the pavement and the zebra, never across the lanes.
- QA (MEDIUM 3), a wake that fails silently: the person being woken now holds still through the channel whatever the
  street does. They are never scattered or taken over mid-wake. A broken-off wake now says why in the feed (you moved /
  hit before it took / they moved away / can't be reached). So does a wake refused at the end ("not woken: …").
- Traffic: `slipCar` now picks the other way round a car when the Watcher's target is plainly on the other side. A stale
  slip direction after Iris jumped across town held a Watcher 3 s at a bus nose (soak seed 2, watchers).

## Camera, visuals, health (picked from batchB-cam: 512ca74, 58800ef)
- Item 14, health 100→70 after a roof climb: Watchers at the foot of the building landed blows and bolts on Iris
  mid-climb, before her `roof` flag was set. Street blows and bolts now miss her while she is raised (`raised()`).
- Camera inside a brick wall: the wall cut now also opens when a corner is right against the lens (`lensCrowded`).
- Roof-drop clip: if the lens is inside a wall, the cut opens on the first frame.
- Tree crowns now thin only near Iris on screen (`CROWN_REACH`). The Warden fight gets a see-through hole for the foe.
- Lamp posts, poles, signs and meters close in front of the camera fade out as a whole.
- Cyan wireframe buildings (plan item 13 and QA HIGH 2): at most 1 building goes cyan (2 late in the story), never near
  the camera or Iris, never on Max's feed. People go cyan only on a seam actually drawn. Floor patches are limited to
  open ground, at most 4.
- QA 4: Ruth's lesson Watcher throws only plain single blows, at 55% damage. Pinned against a wall it now deals 13
  damage in 7 s (before: 45).
- QA 6: Warden health is floored at 0 after it kneels.
- Item 15, grab at 65–70 px: Batch A already closes grabs body to body (its tests pass); no change.

## First-use hitches (picked from batchB-perf: 83d5405, 3da1222)
- Every body material is warmed at the title, including Figure and Strands with the hit flash and the Watcher wire look
  (which is now kept, not disposed). So are the shadow pass, the 2D picture-slip, the Hall build and the cabinet. The
  sound card opens while loading. After the title no shaders compile, against 10 before.
- Measured in Chrome, worst frame before → after: new game 760 → 26–60 ms; first person taken over 593 → 12–17 ms;
  first kick 101 → 12–23 ms; first Watcher 73 → 18–37 ms; entering the Hall 104 → 11 ms.
- The QA's 1.2–2.4 s freezes (Continue, Warden, ending) could not be reproduced on this Mac, on the old code or the new.
  The likely causes above are fixed. `tools/perf/stages.html` measures those transitions.
- Item 3, render side: the poses already settle to standing; only the `moving` flag on passers-by was wrong (fixed).

## Design calls for the owner
1. Reinforcements: step 4 only, at most 1–3 per fight, a 0.8 s tell, and a blow breaks it. Should a bystander being taken
   show a word ("TAKEN") as well as the ring and flicker? Kept off for now, for the HUD declutter.
2. The six named sleepers scatter in fights like anyone (they come back), but are never taken over.
3. A lost follower waits in a doorway and comes only when Iris is within 80 px (or asks them).
4. Wake cap = 2 woken inside at once.
5. While climbing, leaping or dropping, Iris can't be hit by street blows or bolts (camera fork side effect).
6. Narrow kerb: the walker still passes through idle Iris as a last resort (Batch A). The alternative is that they turn
   back after a few seconds of being wedged.

## Evidence
- `node --test tests/`: 859/859 pass.
- Smokes: story, resume, SOLIDS story and TRAFFIC+SOLIDS story for seeds 1 2 3 7 11. All 20 pass.
- Soak sweep (`briefs/batchA-evidence/bA/sweep.sh` adapted, with a 6th variant, `fight`): 72/72 runs ok. Worst values:
  flowMin 1, onRoad 8.2 s, wstill 2.4 s, median 0.71 ms.
- Fight soak over 12 seeds:
  - Share of residents within reach who ran (per fight): minimum 0.5, average 0.92–1.
  - Bystanders taken: 13–15 per 15 minutes.
  - Everyone back at their day within 13.9 s of calm.

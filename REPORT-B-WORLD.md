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
- QA4 squeeze: `world.js slideRound` never passes anyone through Iris. Wedged with no way round, they are held out of
  her, and after a few seconds they turn back (`wedgeT`). `combat.js holds`: idle Iris also holds along the pavement
  against residents walking into her (the 48 px shove).
- QA4 Tobiah: trailing someone (`follow`) is "calm" walking: by the pavement and the zebra, never across the lanes.
- Items 2, 3 (render/anim side), 13, 14, 15 and the camera in a brick wall: see the cam/perf sections below.

## Evidence
(filled in below)

# Between Ticks: interactive lessons

Design, 2026-12-24. Written for the request: *"all these superpowers we need to teach also, so like when Iris comes alive we need to teach her lessons and these lessons need to be interactive."*

Audited against `run9/batchA-fix3` (src/, tests/). No code was changed. Code names (G.stage, p.perfectT and so on) are the real ones, so each pass check can be built as written.

---

## 0. The idea in one paragraph

Nobody stops the game to teach. **Ruth counts.** For nineteen years she counted cots in chalk, five strokes at a time. Now she counts Iris's moves the same way. Every lesson is a real moment in the real City, placed just before the skill is first needed. It has a teacher with a reason to be there (Ruth for the body and the powers, Max for the hacks, Control for the first afternoon), one clear goal and a chalk tally that fills as Iris gets it right. Failure costs nothing while a lesson runs: Ruth "holds her line", so a knockout is a stumble, not a trip home. Each lesson is passed by **doing the thing** a set number of times. It can be skipped by proving it, or skipped outright, and it can be replayed from the field notes. Each one also has a harder optional **Trial** (Ruth's) or **Bet** (Max's) for players who want mastery. Bullet time and the fight come first: the Focus lesson is the centrepiece, and the Warden's Filing is its final exam.

---

## 1. Audit: how the game teaches today

### 1.1 Where teaching happens now

| Surface | Where | What it does | Verdict |
|---|---|---|---|
| Opening lines | `story.js setStage(0)`, `SP.HELLO_LETHE/IRIS` | Control offers to play for her ({tally}). Nothing else. | Good tone. Teaches no controls. |
| Objective line | `G.objective`, set in `story.js` | Step 0: `Something is off n/4 · try: <lead>`. Step 1: blank on purpose. Step 3: "Beat the Watcher. Dodge with {dodge}…". Step 4: the rescue flow text from `persuade.js flow()` and `arc.js beatText()`. | The step-0 lead names a place but **not the action** ("try: the clock tower" says nothing about walking to its base and pressing {use}). Step 1 is blank, and the stutter only hints with a thought. |
| Context prompt | `findHint()` → `G.hint` → `ui/field.js tag()` | "E  Look at the clock", "Talk to the stranger", "Touch the seam", "Log out", "Slip through"… | Works, but only within reach: the clock hint fires within ~116 px of the tower centre (`dist-66 < 50`) and competes with passers-by. There is no beacon from far away. |
| Thoughts and tips | `think()`, `TIPS` + `updateTips()` | windup → late dodge → combo/kick, chained in Ruth's fight. `walls` (climb) fires 45 s into step 4, whatever she is doing. | The only "teach in the moment" logic, and it is good. But each tip shows once, never checks she did it, and is gone. |
| Rank banners | `updateRank()`, `SP.RANK_TEXT` | FOCUS; FLYING KICK · WALL KICK · VAULT; PALM; STOP; A TOUCH. | A banner plus one sentence, shown mid-escort. Rank 2 is **three skills in one banner**. The FOCUS text says "**Hold** {focus}", but the code **toggles** on a press (`player.js:659`). |
| Act banners | `updateActs()`, `SP.ACT_TEXT` | Callers (act 2) and Bulwarks (act 3), with one Ruth line in the feed. | A line in the feed while the player is fighting. Easy to miss. |
| Ruth's talk | `talkOda()` | One line a step: "Watch its shoulder…" | Only if the player thinks to talk to her. |
| Max's voice | `tick.js` `wire()`, `updateTick()` | Contextual: "Behind you!", "Big one, kick it", the heat warning, "{ask1} buys you a hold", the offers ("…Press {offer}"). | The best teaching in the game: diegetic and timed. But it is **one line for 5 s**, and offers last 9 s. A first-timer never learns what 1/2/3 do: their meaning comes from a script (`callNames()`). |
| Max's meeting | `SP.ARGUS_MEET` | One dialog page lists {ask1}–{ask3} and {offer}, then `TIP_SWITCH` the first time at the console. | All told, nothing done. The three layers (Iris / Max in the Hall / the street feed) are explained in two sentences. |
| Max's scripts book | `weft_book.js LESSONS` (7), `weft_host.js practice()` | A real interactive lesson ladder: a scenario, a goal check, a reward verb. | **Already the model to follow.** The lesson system should borrow its shape (scenario, goal → true or a "still missing" line, reward). |
| Field notes (H) | `ui/reference.js contents()` | Buttons, Who is who, Freeing someone (convince, wake, defend, walk out), hacks table, camp notes. | Thorough reference text that changes by device. A manual, not a lesson, and it does not track what the player has learned. |
| Feed / notices | `feed()`, `ui/notices.js` | Event lines ("You have X by the hand…"), and one sprint lesson in `player.js tire()` ("Let go of {run} and press it again"). | Fine as confirmation. Lines scroll away. |
| Touch intro | `touch.js` (`touchMet`, intro timing) | A button gets a short intro the first time it appears. | Good hook: lessons can drive *which* button appears and pulses. |
| Hall | `hall.js`, `SP.HALL_SPEECH`, `HALL_WOMAN` | Ruth's speech (cannot be skipped), the tin, "back to your cot". Drones walk her back. | Drone stealth is never taught. The player learns it by being caught. |
| Camp | `camp.js`, `ui/camp.js` (C) | The camp screen, the council, rations. | Reached through a key the player was never told about in play. |
| Saving | `checkpoint.js` | Saves silently at every step. "Back where you left off: …" on Continue. | Fine. One line the first time is enough. |

### 1.2 Every skill: when it is first needed, and how it is taught

Legend for "taught": **D** = done in play with feedback, **T** = told once (a tip or banner), **R** = only in the field notes, **—** = not taught.

| # | Skill | Input (keys / pad / touch) | Unlocked | First needed | Taught now | Where players stick |
|---|---|---|---|---|---|---|
| 1 | Move, look | WASD + mouse / LS RS / stick + drag | start | step 0 | R | 3D camera-relative keys (see browser-test gotchas) |
| 2 | Walk (C) | C / light stick / short pull | start | conversations, lining up a leap | R | — |
| 3 | Sprint, stamina, re-press | Shift / RT or L3 / past the ring | start | step 0 (the edge of town) | T (feed, once winded) | holding Shift at empty: "why won't I sprint?" |
| 4 | Interact (E) | E / B / Use | start | step 0 clues | context prompt | **the clock tower**: does not know to go to the base |
| 5 | Let Control play (T) | T / hold View / menu | start | clue "hands" | T (Control's line) | — |
| 6 | Channel (hold still) | stay put after E | start | step 1 seam, eating, waking | — | moving breaks it, and nothing says why |
| 7 | Hall: walk, avoid Drone light, eat, cot | WASD, E | step 2 | step 2 | — (caught, then told) | Drone cones |
| 8 | Dodge | Space / A / Dodge | step 3 | step 3 | T + objective | fine |
| 9 | Late dodge (slow time, perfectT) | Space at the windup | step 3 | step 3 | T (`TIP_LATE` after it happens by luck) | most never do it on purpose |
| 10 | Strike, combo, flurry | J / X / Strike | step 3 | step 3 | T | — |
| 11 | Kick (sweep) | K / Y / Kick | step 3 | Bulwarks | T | — |
| 12 | Counter (strike in perfectT) | J in the window | step 3 | always | R ("double damage") | not known to exist |
| 13 | Vault (bench, planter) | run into it | step 3 (cars rank 2) | escapes | R | — |
| 14 | Climb a wall | Shift, push square into the wall | step 3 (`G.stage>=3`) | the count, escapes | T at **45 s into step 4** | angle must be within ~35° of square; push time |
| 15 | Roof leap, edges, climb down | Shift to an edge / C at the edge | with climb | the count, seams | T | edges (owner's 12-23 note, now fixed in code but untaught) |
| 16 | Break line of sight / "they never look up" | — | step 4 | the count | T (Max, on heat ≥30) | — |
| 17 | Conversation: read the hold, words/proof/trust | E → card | step 4 | step 4 | R + Ruth's 4-page speech | **owner: "hard and unintuitive"** |
| 18 | Wake (channel, firm past halfway) | card → wake | step 4 | step 4 | — | being hit mid-wake |
| 19 | Defend: break a grab | hit the grabbing Watcher | step 4 | step 4 | feed (`stand`) | not knowing a grab is breakable |
| 20 | Escort: follow, hold hand, hide, tower ring | card options | step 4 | step 4 | R | **owner: "escort too hard"** |
| 21 | Focus / bullet time | Q / LT / Focus | rank 1 | after the first rescue | T (banner; says "Hold", which is wrong) | **the heart of the game, taught by one banner** |
| 22 | Flying kick (J mid-dodge/vault) | | rank 2 | | T (shared banner) | — |
| 23 | Wall kick (dodge into a wall) | | rank 2 | | T (shared banner) | — |
| 24 | Car vault | run at a car | rank 2 | | T (shared banner) | — |
| 25 | Palm strike (hold J ≥0.6 s, release) | | rank 3 | Bulwarks | T | the charge read (`ui/action.js` HOLD/RELEASE) exists, but nobody points at it |
| 26 | Stop (F, 4 s, 40 s cooldown) | F / LB / Stop | rank 4 | | T | — |
| 27 | A Touch (instant wake) | | rank 5 | | T | — |
| 28 | Pistol | L / RB / Shoot | after taking one | | R | "Control hears every shot" |
| 29 | Call fighters | G / hold R3 / Max › Fighters | first fighter at camp | | R | — |
| 30 | Max's calls 1/2/3 (HOLD, STATIC, DOOR by default) | 1 2 3 / D-pad / Max button | step 4 | first fight in step 4 | T (meeting page) + Max nudge at low hp | the meaning depends on the script |
| 31 | Max's offer (4): TRIP, HOLD SEAM, RING, MASK, DOOR OUT, SEAM PULL, PATCH | 4 / D-down | step 4 | | Max's line, 9 s | missed offers |
| 32 | Switch to Max (Tab), the layers, back | Tab / View / MAX | step 4 | the count, the seam | T (`TIP_SWITCH`) | **owner: "switching too hard"** (whyNot reasons) |
| 33 | Street feed: pan, pick, fire, cycle | WASD, Space, Q/R, 1–4 | step 4 | the count | R | — |
| 34 | FREEZE CAMERA | feed 1 | step 4 | the count | R | — |
| 35 | OPEN DOOR + slip through (E at the door) | feed 2 | act 2 or first seam | the seam run | R + prompt | — |
| 36 | STOP TRAFFIC | feed 3 | act 3 | the Warden | R | — |
| 37 | CHANGE NOTICE | feed 4 | after meeting Max | civic curfews | R | — |
| 38 | MASK, DOOR OUT (250 px min), SEAM PULL | feed 5/6, offers | after meeting Max | escorts | offer line | `{hack5}`/`{hack6}` print as raw tokens (Batch B) |
| 39 | Trace / hack time budgets | — | step 4 | | R | — |
| 40 | Scripts (console, E) | E at the console | step 4 | optional | **D** (the book) | — |
| 41 | Pause or resume scripts (O) | O / Y / menu | step 4 | | R | — |
| 42 | Camp: council, rations (C) | C / Y / Fighters button | first out | | R | — |
| 43 | Map (mini; full map on M is coming in Batch C) | — | start | step 0 leads, the six | — | the mini-map is all grey blocks (Batch C) |
| 44 | Field notes, settings, calm camera | H, S, V | start | | — | — |
| 45 | Saving / Continue | automatic | start | | feed on Continue | — |
| 46 | Warden: dodge the big swing; the Filing: press Focus in the grip | Q | step 5 | step 5 | **D** (a hint ladder: 4 s quiet, then Max, then filed) | good, and the model for the "help ladder" below |

**Findings**

1. Only two things are taught by doing: Ruth's first fight (partly) and the Filing. Everything else is told once or left to the notes.
2. Pacing clumps up. The four powers arrive as banners **during escorts**, the worst moment to try something new.
3. The core loop the owner found hard (convince → wake → defend → escort) is taught by a four-page speech plus the notes.
4. **The help ladder is missing in step 0.** That is where the tester lost 30 minutes. The lead line is static, there is no map marker, the prompt only appears up close, and nothing escalates.
5. Wrong or confusing text: FOCUS "Hold {focus}" (it is a toggle); `{hack5}`/`{hack6}` (no PROMPTS rows); rank 2 bundles three moves.
6. Climbing is enabled silently at step 3 but first explained 45 s into step 4.
7. Hall stealth is learned by getting caught.

---

## 2. Principles (benchmark)

How strong action games teach, as principles. No content is borrowed.

1. **Learn by doing in a safe space, then use it under pressure.** Introduce, develop, twist, combine: a level-design rhythm seen in classic platformer first worlds and puzzle-chamber games. Ours: one verb in a quiet moment, then the same verb in the next real fight.
2. **One verb at a time.** Never introduce two inputs in one beat. The rank-2 banner breaks this. Split it.
3. **Just in time.** Teach a skill seconds before the story first needs it, not at the start.
4. **Show the tell.** Freeflow brawlers teach counters by marking the incoming blow. We already draw the windup, and the Filing shows the next blow as a ghost. Lessons use the same visual language and fade it out as mastery grows.
5. **Failure is cheap and fast.** Mentor-ghost and precision-platformer games restart a failed attempt in seconds. Lessons never send Iris home.
6. **Three times to learn it.** A tally of three, not one lucky success. Prompts fade after a skill is used successfully a few times.
7. **Diegetic voice.** A mentor and an operator who teach as people, with reasons. Their lines carry character, not manuals.
8. **Respect the expert.** Prove-it skips: do the thing unprompted and the lesson marks itself passed. A global "I know action games" choice.
9. **Optional depth.** Challenge rooms and grades for players who want mastery, never on the critical path.
10. **Assist, not condescend.** Timing assists and a slower world can be switched on, offered after repeated failure and never forced (the precision-platformer assist-mode model).

---

## 3. The lesson system

### 3.1 Who teaches, and why

| Teacher | Teaches | In-world reason |
|---|---|---|
| **Control** | Lesson 0 only: moving about the perfect afternoon | It is helpful, relentlessly. Its "help" is the eerie joke: it teaches her to walk the City it owns. It never teaches anything that would help her leave. |
| **Ruth** | The body: dodge, counter, the walls, the roofs. The powers: Focus, kicks, palm, Stop, Touch. The people: conversation, waking, escort. The Hall. The camp. | She has been awake inside the City for nineteen years, "standing up". She cannot fight anymore ("I am old in here too"), but she has watched Watchers longer than anyone. She counts in chalk tallies. |
| **Max** | Calls 1/2/3, the offer, switching, the street feed, every hack, trace and hack time, scripts (his book already exists) | He sees through Control's own cameras. He teaches over comms in short, dry lines. He cannot see inside Iris's head, so he teaches what the street shows. |
| **The sleepers** | Small, one-off: each of the six teaches one kind of hold in their own conversation | Each first conversation is a lesson in disguise (comfort, fear, love, pride). |

### 3.2 Why failure is safe in a lesson (in-world)

**Ruth holds her line.** As the old night attendant she can still put a thumb on one cot's line from inside. While she does, Control cannot tidy Iris away: a knockout in a lesson is a stagger. Iris gets up where she fell (the `koStand` path that already exists in `persuade.js`/`story.js respawn`), and nothing counts against her (no `G.strikes++`, no `takenBack`). It costs Ruth something visible: she sits down on the kerb afterwards and is out of breath. That is why it only happens during lessons. Max has the same for his lessons: "dry runs". His book's `practice()` runs scenarios that touch nothing, and his street-feed lessons are free the first time ("first one's on me").

**The Quiet Yard.** Ruth's body lessons happen first, and on replay, in a real place: the service yard behind the clock tower, where the attendant's maintenance line once entered the City. Control looks there "a tick late". It still sends Watchers there, but slow ones, half-built, that strike only on a long windup. This is an ordinary corner of the real street with railings, a bench, a parked van and a low wall up to a low roof: no white void and no special program. Later lessons happen wherever the story is.

**The lesson Watcher.** A normal Watcher (`spawnGuard`) with a `lesson` flag: the windup is 1.6× as long, the damage half, it never grabs, never calls, never draws a pistol, and it leaves (`u.leaving = true`) when the lesson ends. Every lesson Watcher still steps out of someone, so "do not hurt the someone" still holds.

### 3.3 The shape of every lesson

```
trigger   →  intro (1–2 short lines, no dialog box unless the story already has one)
          →  steps: each has a goal line, a live tally (chalk marks), device-correct prompts,
             live feedback (EARLY / NOW / LATE, a ring, a floater), a pass count
          →  help ladder on failure or idle (see 3.4)
          →  pass: one Ruth or Max line, chalk banner, reward (a power, a perk, a field-note page)
          →  mastery grade: 1–3 chalk marks
          →  optional Trial (Ruth) or Bet (Max), replayable
```

Rules:
- **Never a modal** except where the story already uses one (the Hall speech, Max's meeting). The lesson card is a small HUD strip; the game keeps running.
- **Never more than one lesson active.** Lessons queue. A lesson never starts during a dialog, a fade, an active stand, a seam run, a count or the Warden (`G.dialog`, `G.fade`, `G.stand`, `G.beat`, `G.registrar`), unless the lesson *is* that beat.
- **Never blocks the story** except the three lessons that are already gates today (Ruth's fight, the first conversation, the first walk out). Any other lesson can be ignored, and it simply ends after its window.

### 3.4 The help ladder (the fix for "try: the clock tower")

Every lesson and every objective gets the same four-rung ladder. A rung climbs on **idle time** (no progress) or **failed tries**, whichever comes first:

| Rung | After | What appears |
|---|---|---|
| 0 | at once | The goal line, **with the action**: "Look at the clock: walk to the foot of the tower and press {use}" |
| 1 | 45 s idle / 2 fails | A marker on the mini-map and the full map, and a compass tick at the screen edge |
| 2 | 90 s idle / 4 fails | In-world: a ring on the ground where to stand, plus a sound cue (the tower hums, a chime). The teacher says a plainer line. |
| 3 | 150 s idle / 6 fails | The teacher acts. Ruth walks over and points, or Max marks it with `!mark`. On timing lessons: offer **Assist** (wider window, slower world). Always offer **Skip** ({back} held). |

The ladder resets when progress is made. Its state is per lesson and is not saved (a reload starts at rung 0, which is fine).

### 3.5 Skipping, proving it, replay, saving

- **New game choice**: "Teach me as I go" (default) or "I have played games like this" (lessons start in *prove-it* mode: the card stays hidden unless the player stalls, and each lesson passes the first time its pass check is met unprompted).
- **Per-lesson skip**: hold {back} for 1 s while the card shows "Hold {back} to skip". A skipped lesson is marked `skipped`, not `done`: its power still unlocks, and it shows in the Lessons page as "skipped: replay any time".
- **Prove-it, always on**: if the pass condition is met before the lesson triggers (an expert does a late dodge in step 0 of the fight), the lesson passes silently with a one-line Ruth acknowledgement ("You already knew that one.").
- **Replay**: field notes (H) get a new first page, **LESSONS**. It shows each lesson met so far with its chalk grade, Replay, and the Trial. Replay is allowed only when safe (no stand, no beat, no Warden, not hunted, `G.realm==='sim'`, stage ≥ 3). Ruth's replays walk Iris to the Quiet Yard (a short fade, the same as `go()`), and Max's replays open on his console. A replay never changes story state; it only raises a mastery grade.
- **Saving**: `G.lessons` goes into the checkpoint (see 5.3). A lesson in progress is not saved mid-way. On resume it restarts at step 0, the same rule as fights today ("a step that is a fight starts it over").

### 3.6 Prompts on every device

All lesson text uses the existing `{token}` system (`prompts.js keyed()`), so a line changes the moment the device changes. Rules:
- Each step names **one** token. Device-specific whole sentences use `pick(keys, pad, touch)`, as the field notes do.
- **Keys**: a key cap. **Pad**: the button glyph, lettered per make (`padStyle`). **Touch**: the on-glass button **pulses** (hook into `touch.js` intro timing). A button the lesson teaches is introduced by the lesson, not before.
- **Hold vs press** is always explicit ("hold {strike}, release"; "press {focus}").
- New PROMPTS rows needed: `hack5`, `hack6` (fixes the Batch B raw tokens), `skip` (= back, held), `replay`.
- Touch has no "hold the key while pushing into the wall". The climb lesson says "run straight at the wall and keep pushing" and checks the same state.

### 3.7 Accessibility

- **No timer in a lesson** by default (seams and counts keep their timers, because those are story).
- **Timing assist** (Settings › Assist, also offered at rung 3): late-dodge window ×1.6, lesson Watcher windup ×2. Off by default. Never changes the Warden's rules unless the player turns it on for good.
- **Focus: toggle or hold** (Settings › Controls). Keep toggle as the default and fix the banner text.
- **Tells are never colour alone**: the windup tell is a shape (a shoulder flare plus a ring that closes) plus a sound (`sfx('pip')`), plus a rumble on a pad.
- **Calm camera** stays respected: lesson feedback flashes go through the same `G.calm` gate.
- **Captions**: Max's and Ruth's lesson lines always go to the feed log (`tickSay(..., { log:true })`), so a missed 5 s line can be read again.
- **Text size**: the lesson card follows the HUD scale. Lines are kept to 12 words or fewer.
- **Left-handed touch** (`lefty`): the lesson card avoids the thumb zones (`ui/zones.js`).

### 3.8 HUD and map tie-ins

- **Lesson card**: a slim strip under the objective line: `RUTH · Read the shoulder   ||| ` (the chalk tally, using `paint.js tally/marks`) plus the step line with its glyph. It fades to just the tally while she is fighting.
- **Objective line**: while a lesson is active its goal *is* the objective (the current one is kept and restored after).
- **Feedback floaters**: `EARLY`, `NOW`, `LATE`, `COUNTER ×2`, `CLEAN` through the existing `say(p, text, …)` floaters.
- **Mini-map / full map** (Batch C): help-ladder rung 1 adds a marker (a ring in the gold SEAM colour for "go here"; never green). Lessons that are about places (the clock, the seam, the Quiet Yard, the six) use it.
- **Field notes**: the LESSONS page (3.5). Each power's notes row gets "Learned with Ruth · |||" or "Not yet learned".
- **Rank banners**: still shown, but shortened to the power's name plus "Ruth wants a word." The lesson follows.

---

## 4. The lessons, in order

Chapters follow the story steps. **Gate** = already a story gate today. Every other lesson is non-blocking.

| # | Lesson | Chapter / trigger | Teacher | Skill |
|---|---|---|---|---|
| 0 | An ordinary afternoon | step 0, start | Control | move, look, sprint, walk, interact, map |
| 1 | Things that do not add up | step 0, first clue lead | Control / the street | clue hunting + help ladder (fixes the clock tower) |
| 2 | The hum | step 1 | the stranger (Ruth) | channel (hold still) |
| 3 | Legs | step 2, the Hall | Ruth | Hall movement, Drone light, tin, cot |
| 4 | Read the shoulder | step 3 | Ruth | dodge **(gate, part 1)** |
| 5 | The gap | step 3 | Ruth | late dodge (slow time) |
| 6 | Answer it | step 3 | Ruth | strike, counter, combo, kick → beat the Watcher **(gate)** |
| 7 | Walls are only told | step 4, start | Ruth | vault, climb, roof, leap, climb down, line of sight |
| 8 | Listen | step 4, first sleeper | Ruth (+ the sleeper) | conversation: hold, words, proof, trust **(gate)** |
| 9 | Stand over them | step 4, first wake | Ruth | wake channel, break a grab |
| 10 | Walk them home | step 4, first steady | Ruth | follow, hand, hide, tower ring **(gate: first out)** |
| 11 | The voice in your ear | first out (Max radio) | Max | calls 1/2/3, offer 4 |
| 12 | Stand in the gap | rank 1 (first out) | Ruth | **Focus / bullet time** |
| 13 | The count | first count set piece | Max | hiding: roof, corner, STATIC |
| 14 | Max's chair | meeting Max at the console | Max | switching, the street feed, FREEZE CAMERA, back |
| 15 | Walk them out together | first escort after meeting | Max | MASK, DOOR OUT, SEAM PULL |
| 16 | Off the ground | rank 2 (2 out) | Ruth | flying kick |
| 17 | Off the wall | rank 2, next fight | Ruth | wall kick |
| 18 | Over the traffic | rank 2, next street | Ruth | car vault |
| 19 | Run for the seam | first seam run (act 2) | Max | OPEN DOOR, slip, HOLD SEAM OPEN |
| 20 | The ones who shout | act 2, first Caller | Ruth | Callers first |
| 21 | Push the coat | rank 3 | Ruth | palm strike |
| 22 | Heavy | act 3, first Bulwark | Ruth + Max | kick/palm/counter Bulwarks, STOP TRAFFIC |
| 23 | Hold up a hand | rank 4 | Ruth | Stop |
| 24 | Rewrite the notice | first changeable notice | Max | CHANGE NOTICE |
| 25 | A touch | rank 5 | Ruth | instant wake |
| — | Micro: The pistol | first pistol taken | Max | shoot, noise |
| — | Micro: Fighters | first fighter at camp | Ruth | call fighters |
| — | Micro: The camp | first time in the Hall with someone freed | Ruth | camp screen (C), rations |
| — | Micro: Scripts | first time at the console | Max | opens the existing book (lesson 1) |
| 26 | Between ticks (final exam) | the Filing | Ruth | Focus in the grip (already built in `climax.js`) |

Micro-lessons are one goal, one line and no Trial.

---

### L0 · An ordinary afternoon
- **Trigger**: new game, `setStage(0)`, after `HELLO_IRIS`.
- **Place**: her doorstep and street.
- **Teacher**: Control (lines in the `tally()` voice).
- **Beats**:
  - Control: "Good afternoon. Your legs are where you left them. {move}."
  - (moved 3 m) Control: "Lovely. In a hurry? {run}. Not that anything is due."
  - (sprinted until winded) Control: "Out of breath. Let go, and ask again once you have it back."
  - (near the café) Control: "The café. Your father is inside. {use}, if you like."
  - The map: "Lost? You cannot be. But here is a map." (mini-map pulses; full map on M once Batch C lands.)
- **Goal**: move 3 m, look round, sprint 2 s, interact once.
- **Pass check**: `travelled > 90px && sprintT > 2 && G.lessonsEv.interact >= 1` (any `G.on.interact` that resolves a hint).
- **Failure help**: none needed. If idle for 20 s, Control: "Nothing to do? I could do it for you. {tally}." (Teaches T as Control's temptation, which the story wants anyway.)
- **Reward**: nothing. This lesson is invisible: no chalk card, Control's lines only. Prove-it passes it for anyone who moves.

### L1 · Things that do not add up (the clock tower fix)
- **Trigger**: L0 passed, or 30 s into step 0.
- **Teacher**: nobody; the street itself. This is the help ladder applied to `LEADS`.
- **Beats**: the objective changes from `try: the clock tower` to an action line:
  - `Something is off 0/4 · Look at the clock: go to the foot of the tower, {use}`
  - The per-lead action lines: café → "sit with your father, {use} at his table"; eat → "eat at the café: {use} at the counter"; echo → "talk to the same person twice"; edge → "walk to the edge of town"; hands → "let Control play ({tally}), then move to stop it"; work → "work three shifts: {use} at a workshop"; sky → "stand still and watch the sky".
- **Rung 1 (45 s)**: a gold ring on the map at the lead's place.
- **Rung 2 (90 s)**: the tower clock **chimes the wrong hour** (four chimes, ten past four, every 20 s), and a passer-by says "Ten past already? It was ten past when I came out." A ground ring at the clock's interaction point (`plaza.tower.y + 70`).
- **Rung 3 (150 s)**: the stranger (Ruth) appears at the foot of the tower, early, and looks at the clock, then at Iris. The `G.oda` sprite is visible and the hint radius at the tower doubles. Also the lead rotates: if one lead is stuck, the line moves on to the next lead not yet found (any 4 count).
- **Pass check**: `G.clues.length >= 4` (unchanged).
- **Also fix**: widen the clock hint range (`range 50 → 90`), and let it win over passers-by (`extra 0.5`).
- **Reward**: none; the stutter.

### L2 · The hum
- **Trigger**: `setStage(1)`.
- **Teacher**: Ruth, still "the stranger".
- **Beats**: the stutter, then the hum gets louder the nearer Iris is to the tower (an audio gradient; and a faint gold seam line flickers in the stone, visible from the plaza). The objective stays blank on purpose, but rung 1 appears at 60 s: a thought, "The humming. Under the tower."
  - At the stone: prompt "E  Touch the seam in the stone" (existing). The channel runs 1.4 s.
  - If she moves and breaks it: thought "It goes when you move. Be still." (teaches channels).
- **Goal / pass**: the seam channel completes (`go('real')`).
- **Reward**: the first waking. "Channels" goes in the field notes.

### L3 · Legs (the Hall)
- **Trigger**: first time in the Hall, after `HALL_SPEECH` (the tin page teaches eating, unchanged).
- **Teacher**: Ruth, in person.
- **Beats**:
  - Ruth: "The lights walk. The Drones carry them. Stay out of the light and they do not know you are up."
  - A Drone passes on its path. A dashed cone outline shows for this lesson only.
  - Ruth: "Come to me. Round, not through." (She stands by the camp lamp.)
  - Ruth: "Now your cot. Lie down, and you go back in."
- **Goal**: cross to Ruth without being seen; reach her cot and press {use}.
- **Pass check**: reached `hall.camp` with `hall.seen === 0` throughout (or seen but recovered), then the cot interaction.
- **Failure help**: seen → the existing walk-back-to-cot, but within a lesson the Drone only "looks away" (Ruth holds the line: "Not yet. Again."). Rung 2 draws the safe path as faint floor marks.
- **Reward**: Hall stealth is learned; field notes "Drones" row → "Learned".
- **Trial (Ruth's)**: "The long way round": tin from the far locker to the camp, unseen, under 40 s.

### L4 · Read the shoulder (gate, part 1)
- **Trigger**: `setStage(3)`, replacing the current single spawn. Ruth walks Iris to the **Quiet Yard** first (a 6 s walk the camera leads, not a cut).
- **Teacher**: Ruth.
- **Beats**:
  - Ruth: "In there you are strong. Out here you are weak. Remember which is which." (existing `LESSON[0]`)
  - Ruth: "It will come out of someone. Watch the shoulder. When it draws back, step aside."
  - A lesson Watcher steps out of a passer-by.
  - Each windup: a closing ring around the Watcher (the tell). The card counts `| | |`.
  - Floaters per dodge: `EARLY` (the dodge ended before the blow), `NOW` (avoided), `HIT`.
- **Goal**: avoid 3 blows by dodging.
- **Pass check**: per attack by the lesson Watcher, count +1 if `p.dodge` started while `u.atk.phase === 'windup'` and no `hurt` event on Iris came from that attack. 3 to pass.
- **Failure help**: rung 1 after 2 hits: Ruth: "Not when it moves. When the shoulder goes back." Rung 2: the ring tell gets brighter and slower. Rung 3: offer Assist.
- **Reward**: chalk; on to L5 without a break.
- **Mastery**: 3 marks = 3 dodges in a row with no hit.

### L5 · The gap
- **Trigger**: L4 passed (same fight, same Watcher).
- **Beats**:
  - Ruth: "Later. Wait until it is nearly on you. Then go."
  - On the first perfect dodge, time slows (existing). Ruth: "There. That is the gap between two of Control's ticks. Nothing is watching in it." (replaces `TIP_LATE`; said only *after* she does it on purpose)
  - A thin timing bar under the Watcher during its windup, with the late window lit (lesson only; fades on replay at 3 marks).
- **Goal**: 2 late dodges.
- **Pass check**: 2 times `p.perfectT` going from 0 to above 0 (rising edge) inside the lesson.
- **Failure help**: `EARLY` floaters climb the ladder. Rung 2: the Watcher's windup slows to ×2. Rung 3: Assist (window ×1.6) and Skip.
- **Mastery**: 3 marks = 4 in a row without an early press.

### L6 · Answer it (gate)
- **Trigger**: L5 passed.
- **Beats**:
  - Ruth: "In the gap, answer. {strike}." On a counter: floater `COUNTER ×2`.
  - Ruth: "Keep going. Three is a combo. {kick} sweeps." (existing `hit` tip)
  - The Watcher's host is left almost awake when it falls; Ruth: "Good. It will remember that. So will you." (existing `LESSON_DONE`)
- **Goal**: 1 counter (a strike landing while `p.counterT > 0`), 1 three-hit combo, 1 kick, then beat it.
- **Pass check**: `counterLanded >= 1 && comboHits >= 3 && kickLanded >= 1`, then `G.usherKills > 0` (the existing step-3 exit). Prove-it: a kill alone passes the lesson once the late dodge is done (do not hold a skilled player in the yard).
- **Failure help**: knocked down: Ruth holds the line ("Up. Again."), and a fresh lesson Watcher if it left (`retryGuard` already does this). Rung 3: a "just beat it" skip, which still passes the gate.
- **Reward**: step 4. Chalk on the Lessons page.
- **Trial "Five without a mark"**: three ordinary Watchers, finish without taking a hit; the grade shows on the Lessons page.

### L7 · Walls are only told
- **Trigger**: step 4 start, after `ESCORT` (replaces the 45 s `walls` tip). It runs in the yard: the low wall, a bench, and a roof row are already there.
- **Teacher**: Ruth (from the ground, then on the roof).
- **Beats**:
  1. "Run at the bench. Do not stop." → **vault**: `p.vault` started on a prop.
  2. "That wall. Face it square, run, keep pushing." → **climb**: `p.climb` caught (`c.caught`). Feedback: if the angle is off, floater `SQUARE UP`; if she lets go early, `KEEP PUSHING`.
  3. "Up here they cannot follow. They never look up." → `p.roof === true`.
  4. "The next roof. Run at the edge." → **leap**: an aimed leap lands (`leapPlan.kind === 'land'|'catch'`).
  5. "Down is {walk} at the edge. Do not just fall." → climb down (`p.climb?.down` completes) or a deliberate drop.
- **Pass check**: all five flags in one session (in any order; prove-it accepts any she has already done since step 3).
- **Failure help**: a wall refused → floater on why (`WINDED`, `SQUARE UP`). Rung 2: a gold chalk line on the wall at the best spot. Rung 3: Ruth climbs it herself, slowly (an animation on `G.oda`), and Skip.
- **Reward**: roofs on the map get their edge outline; Max's "Stay high" line is unlocked.
- **Trial "Tower to café"**: roofs only, under 30 s, never touching the street.

### L8 · Listen (gate)
- **Trigger**: step 4, first time Iris opens a sleeper's card (`residentMenu` on an authored sleeper).
- **Teacher**: Ruth, in Iris's thoughts (short, in her voice, recalled), plus the sleeper.
- **Beats**:
  - Before the card: Ruth (a recalled line, in the thought strip): "Hear what holds them before you answer it."
  - Card step 1, **the hold**: the greeting plays; Iris's thought names it (existing). The lesson highlights the hold word and the three empty marks: `words · proof · trust`.
  - Step 2, **words**: "Answer what they just said." A wrong line costs patience: floater `MISSED · patience −1` and Ruth: "That answered something else."
  - Step 3, **proof**: "Show them something wrong." If nothing is in sight: "Ask them to walk with you." The map marks the nearest proof spot (rung 1 at once for this step).
  - Step 4, **trust**: "Coins, small talk. It adds up." The trust bar shows `n/30`.
- **Pass check**: the first sleeper reaches `a.doubt >= 3` with one mark from each source (`a.argued && a.shown && a.trusted`). Prove-it: any 3-mark sleeper.
- **Failure help**: shut out (`ESC.shut`): Ruth: "They have stopped listening. Give it twenty seconds. Coins still reach them." Rung 2 shows the *kind* of line that would land (by hold, not the answer). Rung 3: Ruth tells her which of the three options answers this hold.
- **Reward**: the conversation card loses its lesson highlights; field notes "Freeing someone · 01 Convince" → "Learned".
- **Note**: each of the six authored sleepers is a mini-lesson on their hold type the first time that type comes up (comfort, fear, love, pride). One extra highlight, nothing more.

### L9 · Stand over them
- **Trigger**: first wake channel started (step 4).
- **Beats**:
  - "Stay with them. A blow in the first half breaks it. Past halfway, it holds." The channel bar shows a halfway notch (new).
  - On the first `grab` event: Max (if on the line) or Ruth: "It has hands on them. Hit it. Three seconds." The grab shows a 3 s ring around the sleeper.
- **Goal**: finish a wake; break one grab.
- **Pass check**: `wake` event for the lesson sleeper, and a `freedBy` set on a grab (combat.js) by Iris.
- **Failure help**: sleeper put back: "Not your fault. They are still nearly awake. Again." (they keep 2 doubt, `ESC.backTo`).
- **Reward**: none; it flows into L10.

### L10 · Walk them home (gate)
- **Trigger**: the first sleeper becomes `steady`.
- **Beats**:
  - "They will follow. Not fast. Take their hand if it gets bad." The card's *Hold their hand* row pulses.
  - When a Watcher turns their way: "A doorway. Tuck them in." *Hide here* pulses if `hideSpot(a)`.
  - Map: the tower exit ring (existing) plus a dotted path line for this lesson.
  - At the tower ring (act ≥ 2): "Hold them in the ring. Control is leaning on the door." Ring countdown.
- **Pass check**: the first `out` event.
- **Failure help**: lost (`resettle`): rung 1 marks them on the map; rung 2: Ruth: "Hold their hand through the busy streets."
- **Reward**: rank 1 (Focus) and the Max radio call (both already happen).

### L11 · The voice in your ear
- **Trigger**: the first `out`, after `ARGUS_RADIO`, at the next quiet moment (no fight for 5 s).
- **Teacher**: Max, over comms (the `tickSay` strip, logged).
- **Beats**:
  - Max: "Quick tour. {ask1}, {ask2}, {ask3}: you ask, I do. Names are on your screen." (The HUD call names from `callNames()` flash.)
  - Max: "Try {ask2}. Static. Nobody can report you for a bit." → she presses 2.
  - Max: "Now and then I'll have an idea. I'll say it, you press {offer}. Or don't."
  - He then **makes one offer at once** (a lesson offer: PATCH YOU UP, cost 0 the first time: "First one's on me").
- **Pass check**: an `emit('call', 2)` (or any call) that resolved to a verb, and one offer taken (`take()` ran).
- **Failure help**: an offer ignored: the lesson offer repeats once, 20 s later. Then the lesson closes quietly as *skipped*.
- **Reward**: the HUD call strip becomes permanent; field notes "Max" page.
- **Bet (Max's)** "Shoestring": get the next sleeper out spending under 40 hack time.

### L12 · Stand in the gap (the centrepiece)
- **Trigger**: rank 1, the first quiet moment after L11 (or right after L10 if Max's lesson is skipped). Ruth comes to Iris (she walks out of the crowd), and a lesson Watcher steps out of someone near the tower.
- **Teacher**: Ruth.
- **Beats**:
  - Banner: `FOCUS`. Text fixed: "Its ticks are further apart. **Press** {focus} and stand in the gap."
  - Ruth: "You have been landing in the gap by accident. Now walk into it."
  - Step 1: press {focus}. The world slows (`G.slow`). Card: `Focus ▮▮▮▮▯` (the existing meter, pointed at).
  - Step 2: "Three blows while it is slow." Land 3 strikes with `p.focusOn`.
  - Step 3: "It drains. Late dodges fill it back." Make a late dodge (`perfectT` rising), and see the meter jump +20 (floater `+20 FOCUS`).
  - Step 4: "Off. Save it." Press {focus} again to turn it off before it runs dry.
  - Ruth, closing (the setup for the Filing): "One day it will have you in its hand. It still only ticks."
- **Pass check**: `focusOn` toggled on; 3 hits landed with `focusOn`; one perfect dodge refill during the lesson; `focusOn` toggled off with `p.focus > 0`.
- **Failure help**: "NEED 16 FOCUS" (existing) → Ruth: "Empty. Dodge late to fill it." Rung 2: Assist. Skip at rung 3.
- **Reward**: Focus. Chalk. The field notes Focus row shows the real rule (toggle, drain, refill).
- **Trial "Between two ticks"**: beat two lesson Watchers without leaving Focus for more than a second, on one meter (refill only by late dodges). The mastery showcase.

### L13 · The count
- **Trigger**: the first `count` set piece (`arc.js`, PLAN[1]).
- **Teacher**: Max.
- **Beats**:
  - Banner (existing). Max: "It's counting heads. Four times. Be where nobody's looking each time."
  - Before pulse 1: "Roof, corner, or press {ask2} and I'll static it."
  - Per pulse: floater `UNSEEN` / `SEEN`.
- **Pass check**: the count ends with Iris unseen on at least 3 of 4 pulses (or `G.arc.clean` incremented).
- **Failure help**: none; it is a set piece. Seen → Watchers (the existing cost). Lesson grade only.
- **Reward**: "Hiding" row learned.

### L14 · Max's chair
- **Trigger**: the meeting at the console (`meetArgus`), right after `ARGUS_MEET`. This replaces `TIP_SWITCH` with doing.
- **Teacher**: Max, in person.
- **Beats** (three layers, one at a time, with a layer pip on the HUD: `IRIS › MAX › FEED`):
  1. "Go back in, and press {tick} when nobody's on you. You'll be me." → back in the City, then `switchControl()` succeeds. If refused, the `whyNot` text plus "SEEN: break their line first" (existing).
  2. In the feed: "That's my view. {pan} to look about." → pan 200 px.
  3. "That camera has you. Freeze it: {hack1}, then {hackgo}." → `fire('cam')` on a camera whose cone holds Iris (the lesson guarantees one within reach, cost free).
  4. "Stand up, {feedleave}. That's me in the Hall. The console's {use}: that's where scripts live. Later." → stands.
  5. "Back to her: {wren}." → `backToWren()`.
- **Pass check**: the sequence `switch → pan → hack('cam') → stand → back` within the lesson.
- **Failure help**: each step's ladder; Max is dry about it ("You're glaring at the camera. Press {hack1}.").
- **Reward**: the escort hacks (existing `metArgus`), the layer pip HUD, the FREEZE CAMERA notes row.
- **Bet** "Three blind corners": freeze three cameras on her route out, under 60 hack time.

### L15 · Walk them out, together
- **Trigger**: the first escort after `metArgus`.
- **Teacher**: Max.
- **Beats**: the lesson rigs the offers' timing, not their rules:
  - Watchers on the walker → MASK offered (existing `when`). Max: "{offer}. They vanish off its cameras. It'll look at you instead."
  - A door 250–450 px from the walker → DOOR OUT offered. Max: "There's a door. I can make it go all the way out." (Range per the owner: 250 is the floor.)
  - Far from the tower → SEAM PULL (existing).
- **Pass check**: any one escort hack used on this walk (`hack` event mask/exit, or `pulled`).
- **Failure help**: an offer missed → it repeats once with "Last chance on that one."
- **Reward**: the hacks table rows go to "Learned".

### L16–18 · Off the ground / Off the wall / Over the traffic (rank 2, split in three)
- **Trigger**: rank 2. The banner reads `FLYING KICK` only. L17 and L18 follow at the next two calm moments, each with its own short banner.
- **Teacher**: Ruth (a quick visit; she appears at a corner).
- **L16 beats**: "Dodge, and strike before you land." Pass: `v.kick` or a `dg` flying kick landing on a Watcher (the `player.js:868` path) ×2.
- **L17 beats**: "Dodge into a wall. It will push you back faster." Pass: a wall-kick rebound (`player.js:858`) ×1, ideally into a hit.
- **L18 beats**: "Cars are only told to be in the way. Run at one." Pass: a vault over a car (`near.len && G.rank >= 2`) ×1.
- **Failure help**: L16 at rung 2 slows the lesson Watcher. L18 at rung 2 marks a parked car on the map.
- **Trial "Never touch the street"**: cross a junction over two cars and kick a Watcher off a dodge.

### L19 · Run for the seam
- **Trigger**: the first seam run (`arc.js`, PLAN[2]).
- **Teacher**: Max.
- **Beats**:
  - "Loose stitch, east. Get there before it sews it up." (existing beat)
  - If OPEN DOOR is unlocked: "That building's in your way. I'll open it. In one door, out the far side." → door opens; prompt "E  Slip through · Max's door" (existing).
  - With under 14 s left: HOLD THE SEAM OPEN offer (existing).
- **Pass check**: the seam pulled (`seam` event true). Lesson grade only: slip used? hold used?
- **Reward**: OPEN DOOR learned.

### L20 · The ones who shout
- **Trigger**: act 2, the first Caller spawned (`guard` event, `u.variant === 'caller'`).
- **Teacher**: Ruth, a single line pinned on the lesson card (not only the feed).
- **Beats**: "That one hangs back and calls for more. Reach it first." A raised-arm tell gets a closing ring.
- **Pass check**: a Caller downed before its call finishes.
- **Failure help**: a call finishes → Max: "Too slow, two more coming. Next one, go for the shouter." The lesson stays open for the next Caller.

### L21 · Push the coat
- **Trigger**: rank 3.
- **Teacher**: Ruth.
- **Beats**: "A Watcher is a coat on someone. Push the coat. Hold {strike}… now let go." The existing `HOLD → RELEASE` action read (`ui/action.js`) is pointed at with an arrow on the first try.
- **Pass check**: 2 palm strikes landed (`strike(p,'palm')` hits).
- **Failure help**: released early (no palm) → floater `TOO SOON`. Held during a dodge → `STAND STILL`.
- **Trial "Into the wall"**: a palm that drives a Watcher into a wall (`wallImpact`).

### L22 · Heavy
- **Trigger**: act 3, the first Bulwark.
- **Teacher**: Ruth for the body, Max for STOP TRAFFIC.
- **Beats**:
  - Max (existing): "Big one. Do not punch it. Kick it, or leave it to me."
  - Ruth: "Light blows will not move it. Kick, palm, or answer it in the gap."
  - If near a junction: Max: "Or I jam the crossing. {hack3}. It climbs, you go over."
- **Pass check**: a Bulwark downed with at least one heavy (kick, palm or counter).
- **Failure help**: the light-strike floater `NO EFFECT` on a Bulwark (new).

### L23 · Hold up a hand
- **Trigger**: rank 4.
- **Teacher**: Ruth.
- **Beats**: "For four seconds they wait for a tick that is not coming. {stop}." Then: "Forty seconds before it comes back. Spend it well."
- **Pass check**: Stop used while at least 2 Watchers are near, then 2 hits landed on frozen Watchers (or a grab broken during it).
- **Trial "One hand, one stand"**: Stop once, then hold a whole stand without being hit.

### L24 · Rewrite the notice
- **Trigger**: the first notice that `correctNotice` can change, after `metArgus`.
- **Teacher**: Max (comms, then the feed).
- **Beats**: "Control posted a curfew on the West Side. I can rewrite it. Get me a minute at the console: {tick}." In the feed: "{hack4} on the notice."
- **Pass check**: `fire('notice')` succeeded.
- **Reward**: the civic notes row learned.

### L25 · A touch
- **Trigger**: rank 5.
- **Beats**: Ruth: "Waking is only telling the truth faster. Put your hand on their shoulder." Pass: the next wake is instant (rank-5 path).

### L26 · Between ticks (the final exam)
- **Already built** in `climax.js` (the Filing hint ladder). Ties in:
  - Ruth's line at the end of L12 sets it up; "It only ticks" calls it back.
  - The Filing's hint ladder uses the same visual language as the lesson card (the chalk tally appears, empty, then fills one mark when Focus is pressed).
  - The Lessons page shows it last as "Between ticks · |||" once passed.

### Micro-lessons
- **The pistol** (first pistol taken): Max: "That's loud. {shoot} fires at the nearest. Control hears every shot." Pass: one shot. A floater `HEARD` shows where wanted rises.
- **Fighters** (first fighter at the camp): Ruth: "Some of them want to fight. {fighter} calls them, once a minute." Pass: one call.
- **The camp** (first visit to the Hall with one freed): Ruth: "They are yours now. {camp} opens the camp." Pass: the camp screen opened once. The council and rations are taught by the camp screen itself (camp-design.md).
- **Scripts** (first time at the console): Max: "My book's on the desk. {use}." It opens the existing scripts book at lesson 1. Pass: book lesson 1 passed. Ties the book's grades into the Lessons page.

---

## 5. How it is built

### 5.1 Modules

```
src/lessons.js            the registry and the runner (no drawing): G.lessons, triggers, steps, ladder, pass, grade
src/script/lessons.js     every lesson line (data only, names from names.js), like script/spine.js
src/ui/lesson.js          the lesson card, the chalk tally, the timing bar, the ground rings, the LESSONS notes page
```

**A lesson, as data** (`src/script/lessons.js` holds the text; `src/lessons.js` holds the checks):

```js
{
  id: 'shoulder', n: 4, chapter: 3, teacher: 'ruth',          // 'ruth' | 'max' | 'control' | 'street'
  title: 'Read the shoulder', skill: 'dodge',
  gate: true,                                                  // only 3 lessons (plus Ruth's fight) are gates
  when: G => G.stage === 3 && !G.dialog,                       // the trigger
  safe: true,                                                  // Ruth holds the line: soft knockouts
  place: 'yard',                                               // 'yard' | 'here' | 'console' | 'hall'
  setup(L) { L.guard = spawnLessonGuard({ windup: 1.6, dmg: .5 }); },
  steps: [
    { say: 'shoulder.1', goal: 'shoulder.goal', need: 3,
      on: { dodge: (L, e) => L.windupNow ? L.mark() : null, hurt: (L, e) => L.miss('HIT') },
      ladder: ['shoulder.h1', 'shoulder.h2', 'assist'] },
  ],
  prove: G => (G.lessonsEv.cleanDodge || 0) >= 3,             // passes silently if already shown
  grade: L => L.streak >= 3 ? 3 : L.misses <= 2 ? 2 : 1,
  reward(G) {},                                                // most rewards are the story's own (ranks, hacks)
  trial: 'five-clean',                                         // optional
}
```

**The runner** (`updateLessons(dt)`, called from `updateStory` after `updateTips`, which it then replaces):
- `G.lessons = { done: {id: grade}, skipped: Set, active: null, queue: [], ev: counters }`.
- Each frame: if nothing is active and nothing blocks (`G.dialog`, `G.fade`, an active stand unless the lesson is about stands…), pop the queue, or test `when()` on the next unmet lesson in order.
- The active lesson's step listens to **lesson events**. The help ladder counts idle time and misses. `L.mark()` adds a chalk stroke; reaching `need` advances the step; the last step passes.
- On pass: `done[id] = grade`, `checkpoint()`, a banner (the existing `banner()` queue, kicker `RUTH · LESSON 4`), `reward()`.
- Skip: holding {back} for 1 s while a lesson is active → `skipped.add(id)`, run `reward()`, end.

**Lesson events**: one small bus on top of `state.js emit/listen`. Most exist already (`hurt`, `grab`, `guardDown`, `wake`, `steady`, `out`, `call`, `hack`, `seam`, `count`, `pulled`, `gap`, `lesson`). Add these emits in `player.js`/`combat.js`, each a single line:

| event | where | args |
|---|---|---|
| `dodge` | dodge start | `{ late:boolean, windupNear:boolean }` |
| `perfect` | `player.js:825` (perfectT set) | — |
| `landed` | combat hit by the player | `{ kind, counter, focus, target }` |
| `vault`, `climb`, `roof`, `leap`, `down` | traversal starts and ends | `{ on }` |
| `focus` | Q toggle | `on` |
| `stop` | F | — |
| `palm` | palm release | — |
| `switch` | `switchControl`, `backToWren` | `'max' | 'iris'` |
| `feedPan`, `feedLeave` | `hacks.js` feed | — |
| `offerTaken` | `tick.js take()` | `id` |
| `interact` | `story.js interact()` | `h.kind` |

These are cheap (the bus is a Map of arrays) and also useful for analytics and tests.

**Soft failure** (`safe: true`): `G.on.respawn` checks `G.lessons.active?.def.safe`. If set, it takes the existing `koStand` path (get up where she fell, 40% hp), makes no `takenBack`, no `G.strikes++`, no `p.body` cost, and Ruth's "Up. Again." line plays. The lesson Watcher resets its windup.

**The lesson Watcher**: `spawnLessonGuard(opts)` in `agents.js`. It wraps `spawnGuard` with `u.lesson = opts`; `combat.js`/`mind/fight.js` read `u.lesson` to scale the windup and damage and to forbid grab, call and pistol. It leaves when `G.lessons.active` ends.

**The Quiet Yard**: one named place. Pick a fixed back lot next to the plaza at world build (`world.js` already sets `plaza.tower`). Make it `places.yard`, checked to have a bench, a wall face up to a roof, and a second roof within leap reach. Since the city layout varies per load, choose it by search near the tower, with a fallback to the plaza itself.

### 5.2 Story hooks

| Hook | Change |
|---|---|
| `setStage(n)` | Queue the stage's lessons (`queueLessons(n)`), keeping all existing lines. Step 3 calls `startLesson('shoulder')` instead of a bare `spawnGuard`, and the step-3 exit (`G.usherKills > 0`) is unchanged. |
| `updateTips` | Folds into lessons (each tip becomes a lesson step). Keep `G.tips` written for old saves. |
| `updateRank` / `RANK_TEXT` | The banner text is shortened and fixed (Focus: press). `updateRank` queues the rank's lesson. Rank 2 queues three lessons. |
| `updateActs` | Queues L20 / L22 on the first Caller / Bulwark `guard` event, not at the act change. |
| `meetArgus` | Its scene's `onEnd` starts L14. `TIP_SWITCH` is removed (L14 replaces it). |
| `tick.js` | `scanOffers` reads `G.lessons.active?.offer` (a lesson can pin which offer is next and make the first free). `take()` emits `offerTaken`. |
| `story.js updateStory` step 0 | `G.objective` is built from `LEADS` with action text, and the L1 ladder adds the rung cues. |
| `findHint` | Clock range 50→90, and the clock wins over passers-by (`extra 0.5`). |
| `climax.js` | The Filing's ladder draws the lesson card (visual only). |

### 5.3 Saving

A compact field in the checkpoint, written like `sl`/`lk` (an optional key, so `VERSION` stays 1 and older saves load):

- `ls`: a string of one character per lesson in registry order: `0` unmet, `1`–`3` passed with that grade, `s` skipped, `t` passed + Trial done. For example `"3321s2…"`. That is 30 characters at most, well under the 3000-byte cap the smoke test asserts.
- `clean()`: `typeof d.ls === 'string' && /^[0-3st]{0,40}$/.test(d.ls)`, else drop it.
- `capture()` via `G.on.capture`: `snap.ls = lessonsWord()`. `resumeStory` calls `lessonsBack(s.ls)`.
- **Older saves** (no `ls`): infer from what they have. stage ≥ 3 → L0–L3 passed; stage ≥ 4 → L4–L6 passed; `tips.walls` → L7; `G.freed.length ≥ 1` → L8–L10; `rank ≥ n` → the rank lessons marked **skipped** (the power works; replay is offered); `story.metArgus` → L14.
- An active lesson is never saved. On resume, if the step's gate lesson was active, it restarts (the stage logic already restarts the fight).
- Settings (not the save): `assistTiming`, `focusHold`, `lessonMode` ('teach' | 'prove'), in `settings.js TABLE`.

### 5.4 UI pieces

1. **The lesson card** (`ui/lesson.js`): drawn in `ui/layers.js` under the objective. Teacher tag, title, chalk tally (`paint.js tally`), step line via `keyed()`, and "Hold {back} to skip" at rung ≥ 1. Phone: top-centre, narrower, inside `zones.js` safe areas.
2. **The tell ring** and **the timing bar** (3D, `render3d.js`): drawn only for lesson Watchers or at a low mastery grade. They fade at grade 3.
3. **Ground rings / chalk lines**: a gold dashed ring (`ui/field.js ground()` already draws rings) for rung 2 places.
4. **Map markers**: reuse `G.marks` (already drawn on the mini-map) with a lesson colour.
5. **The LESSONS page**: a new first page in the field notes (`ui/reference.js contents()`): lessons met so far, grade, Replay, Trial. On a pad: the D-pad moves, {confirm} replays. On touch: tap a row.
6. **The pause menu row**: "Lessons" (`ui/menu.js`) opens the same page.
7. **The banner**: reuse `banner()` with kicker `RUTH · LESSON n`.
8. **Touch button pulse**: `touch.js` exports `spotlight(id)`; the lesson calls it for the button being taught.

---

## 6. Testing headlessly

Follow `tests/story.smoke.mjs`: a seeded `Math.random`, an in-memory `localStorage`, the real modules, keys driven through `input.js pressed` and `endFrame`.

**New files**

1. `tests/lessons.test.mjs` (unit tests of the runner, with no world):
   - Registry sanity: unique ids; every `say`/`goal` key exists in `script/lessons.js`; every line ≤ 12 words; no unresolved `{token}` after `keyed()` for `device.kind` ∈ keys, pad, touch; the pad text has glyphs, and the touch text says "tap" or "open the menu".
   - Each lesson's checks against synthetic events: feed `dodge{windupNear:true}` ×3 → L4 passes; `hurt` → miss counted; ladder rungs climb at 45/90/150 s of `dt`.
   - Prove-it: counters already over threshold → passes without showing the card.
   - Skip: hold `Escape` for 1 s → `skipped` holds the id, and `reward` ran.
   - Grades: a perfect streak → 3, misses → 1.
   - Banned words (keep it original): grep every lesson line for a deny-list (`pill`, `construct`, `jump program`, `dojo`, `spoon`, `the one`, `white rabbit`, `there is no`) and fail on a hit.

2. `tests/lessons.smoke.mjs` (a full play-through with a lesson bot):
   - `LESSONS=do` (default): the bot does each lesson's action. Dodge: watch `u.atk.phase === 'windup'` and `dist < 110`, then press Space at windup progress 0.8 for a late dodge. Strike: J. Focus: Q. Climb: hold Shift and the move axis into a mapped wall face. And so on. It asserts that every lesson that should trigger by the end did trigger, that each passed with grade ≥ 1, and the order (L4 before L5 before L6; L12 only after the first `out`).
   - `LESSONS=skip`: the bot skips every lesson at once. The story still completes to stage 6 (no lesson blocks the story).
   - `LESSONS=ignore`: the bot never does the lesson actions, only the story actions. Non-gate lessons time out to "unmet" without blocking; the gates are passed by the story's own exits (a kill, 3 marks, first out).
   - `LESSONS=prove` (`lessonMode='prove'`): no lesson card is ever drawn (assert `G.lessons.cardShownT === 0`) while the bot plays well.
   - Soft fail: force `p.hp = 0` during L4 → `G.strikes` is unchanged, `G.stage === 3`, and Iris is where she fell.
   - Checkpoints: at each lesson pass, `capture → JSON → clean` round-trips `ls` exactly (extend `keep()` with `'ls'`), and the save stays under 3000 bytes.
   - Resume: take a snapshot mid-lesson (L5 active), reload → L5 restarts at step 0, L4 still passed.
   - Old save: an `ls`-less snapshot from `tests/resume.smoke.mjs` loads with the inferred lessons.
   - Seeds 1, 2, 3, 7, 11, plus `GOAL=3`, plus `SOLIDS=1` (the yard search must succeed or fall back on every layout).

3. Extend `tests/story.smoke.mjs`: assert that the step-0 objective always contains an action word (`{use}`, "walk", "talk", "watch", "let") and that the L1 ladder escalates: run 160 s with no clue found → a mark exists in `G.marks` and the clock hint radius has grown.

4. Device tests: extend `tests/touch.test.mjs` / `pad.test.mjs`. A lesson step's `spotlight(id)` pulses the right touch button; the pad glyph for `{focus}` is LT on Xbox and L2 on PS.

5. Browser check (manual or Chrome QA, muted per the house rule): one run each on keys, pad and touch through L0–L12; screenshot each card; the Lessons page; replay L12 from the menu.

---

## 7. Risks

| Risk | Mitigation |
|---|---|
| **Tutorial creep buries the Matrix feel.** Too many cards and Ruth everywhere. | Lessons are short (one goal, 3 marks). Only three are gates. Non-gate lessons start only in calm moments, and prove-it hides them from experts. Budget: no more than ~90 s of lesson-only time across the whole game. The fight lessons *are* fights. |
| **Lessons collide with story dialogs, set pieces and stands.** | One active lesson; blocked by `G.dialog/G.fade/G.beat/G.stand/G.registrar` unless it is that beat. A queue with a time-out. The smoke modes `skip` and `ignore` prove nothing deadlocks. |
| **The lesson Watcher feels fake.** | It is a real Watcher out of a real host, just slow. Ruth names it ("Control sends its spare hands first"). The `lesson` flag never leaks: it is cleared on lesson end, and the Watcher leaves. |
| **Soft fail exploited** (farm safety). | Only during an active lesson. Replays raise grades only and give no story progress or ranks. |
| **The Quiet Yard is not found on a random layout.** | Search with a fallback to the plaza; assert it across seeds in the smoke. |
| **Save bloat or corruption.** | One ≤ 40-character string, validated by regex, optional; older saves inferred. |
| **Device text goes wrong** (raw tokens, wrong verbs on touch). | The `keyed()` sweep test across 3 devices; new PROMPTS rows (`hack5`, `hack6`, `skip`). |
| **Timing lessons frustrate some players.** | The ladder to Assist, no timers, skip always available; the Assist setting persists. |
| **Overlap with Batch B/C work** (the map, the clock tower, `{hack5}`). | L1's ladder, the PROMPTS rows and the Focus text fix are small and can land inside Batch C. The full system is its own batch (Batch D). |
| **Copying risk.** | No training void, no programs, no sparring room. Lessons happen in the real street, and the motifs are chalk tallies and a held line. The deny-list test above. |
| **Performance**: new emits on hot paths. | Emits only at state changes (dodge start, hit), not per frame. The bus is a no-op with no listener. |

---

## 8. Build order (suggested)

1. **Quick wins inside Batch C**: L1 (the action lines + the help ladder + the clock hint range), the FOCUS text fix, the `hack5/hack6` PROMPTS rows, splitting the rank-2 banner.
2. **Batch D-1**: `lessons.js` runner, lesson events, the card UI, saving, soft fail, the Quiet Yard. Lessons L4–L7 and L12 (the fight and Focus, which is the heart). The unit tests + smoke `do/skip/ignore`.
3. **Batch D-2**: L8–L11, L13–L15 (the people and Max, which is the owner's 12-23 pain).
4. **Batch D-3**: L16–L25, the micro-lessons, Trials and Bets, the LESSONS page with replay, Assist.

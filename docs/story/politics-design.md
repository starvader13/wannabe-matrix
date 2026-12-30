# Lethe's politics in the city (design, round 3 of 3)

**Status** — Draft for the owner's approval. Includes a read-only audit of the current game, a proposed division of District 01 into neighbourhoods, the systems and their costs, and a build order.

Builds on `src/mind/tally.js`, `src/grip.js`, the existing street and console, the camp in `src/camp.js` and the living street described in `story/street-audit.md`.

## The idea

Outside the café there is a little notice in cream and green.

> **GOOD AFTERNOON**  
> If you are worried about somebody, please tell us.  
> There is no charge for looking after one another.

Iris runs up the side of a building. A woman puts a hand to her ear.

A little later the woman buys lunch with the three coins Lethe gave her for being a good neighbour.

Then the loudspeakers come on.

> **LETHE** — “I am sorry about the disturbance. Everyone in the West Gardens may have the rest of the afternoon off. I have sent word to your employers.”

The café finishes serving the people already in the queue. The office lets out. Two sisters start home together.

The notice has changed.

> **WEST GARDENS · A QUIET AFTERNOON**  
> Please be at home by 4:10.  
> Thank you for agreeing.

*IRIS — You were standing here when it asked. Nobody said anything.*

That is how Lethe governs Elysium. It gives people something they genuinely want, makes a decision for them and remembers that they asked it to.

The Hall has arguments, votes and consequences. In the city every vote is unanimous.

---

## 1. What is already there

References are to the current `base` worktree. The round 2 references in the last table are to the agreed design, whose implementation is in progress.

### What Lethe knows

| Where | What it does now | Opening for round 3 |
|---|---|---|
| `src/agents.js:784–809` | `addHeat` records attention by entity id. For Iris it also remembers the origin of the trouble in `G.heatAt`. `guessWren()` uses a sighting up to 40 world seconds old, then a fuzzy guess around older evidence, the trouble or the plaza. | Keep heat, knowledge and the government's response separate. |
| `src/agents.js:1042–1065` | Heat falls by 1.5 per world second. About once a world second, at 30 or more, Lethe can dispatch a Shade or borrow a body. The limit is `min(3, ceil(heat/45))` active pursuers for that target. A dispatch spends 25 heat. | Leave every number alone. A neighbourhood can stay under curfew after the last Shade has gone. |
| `src/story.js:575`, `src/agents.js:685–740,794–800` | A shot adds 14 heat. A blow to a resident adds 9, or 2 in self-defence. Disconnecting an ordinary person adds 80. There are separate checks for witnesses. | Serious, attributable incidents already have a place and a cause. Avoid deriving policy from the fluctuating heat total. |
| `src/mind/senses.js:7–40,67–82` | Fourteen kinds of street event, a sequence number, position, time, actor, fear, salience and oddness. The event ring holds 64 for two seconds. Sight has range, direction and obstruction checks. Hearing travels through walls. | The original event is the right unit for a public incident. Preserve the difference between seeing and hearing. |
| `src/mind/brain.js:54–63,76–116` | `MIND.now` advances in world seconds. Each resident thinks every 0.25–0.45 seconds. The sight of bullet time is emitted every 0.8 world seconds. A hunted Iris may be reported on sight. | Use the existing staggered thoughts. Never turn each pulse of Focus into a new political incident. |
| `src/mind/brain.js:67–74,128–178` | Traits and circumstances decide whether to watch, flee, investigate or report. Adrian never reports. Slipping residents refuse. Stand-ins are especially eager. An optional model can change a still-current reaction. | Keep the same choices and eligibility. A small incentive can influence an ordinary resident's discretionary choice. |
| `src/mind/brain.js:181–210`, `src/agents.js:493–497` | Reporting takes 1.2 seconds, hand to ear. The cooldown is eight seconds for a person, five for a stand-in. Labels and feed messages are already restrained. | Only a completed, accepted report can earn anything. Keep the existing warning. |
| `src/mind/tally.js:7–25,35–49` | `BOARD` maps a person to `{x,y,t,by,exact}`. Newer information wins. `reports` holds twelve recent reports. Static rejects one before it reaches either record. Accepted odd reports can add 9 heat from stage 4, outside a defence or hunt. | Add an observation point after acceptance. No polling the board and no second call to `report()`. |
| `src/mind/memory.js:18–28`, `src/mind/brain.js:216–230` | Nearby similar memories can merge. Gossip carries the original time, reduced salience and `src:'told'`. It can already reach Lethe. | Carry a small separate record of direct evidence through the report action. A retelling cannot earn another lunch. |
| `src/mind/hunt.js:42–72`, `src/ui/field.js:70–74` | The Shades look, share sightings, go to the last known place, search and lose Iris. The map can draw a dashed ring where Lethe believes she is. | Keep the ring and the hunt honest. A neighbourhood notice must never improve the accuracy of a sighting. |
| `src/agents.js:606–641`, `src/hacks.js:201–231` | Stand-ins watch Iris at close range. Cameras can put her on the board and keep existing heat warm. Neither needs an ordinary person's reporting action. | These are Lethe's instruments. They earn no coins and count for no public opinion. |

There is a useful distinction here already. Lethe can be very interested in Iris and quite wrong about where she is. It can also know exactly where she is and have no reason to send anyone.

Round 3 adds a third possibility. It has stopped looking for her, but the people on this street are still living with what happened.

### The hand behind the people

| Where | What it does now | Opening for round 3 |
|---|---|---|
| `src/grip.js:14–58` | `look()` stops eligible sleepers within 330 pixels for 1.3 seconds by default. They face the supplied point, a recent report or Iris. One can speak in Lethe's voice. It emits `look` with the number and the people who missed it. | This is the strongest existing political image. Let an announcement sometimes follow a look that already happened. |
| `src/grip.js:61–95`, `src/agents.js:373–388` | The held pose takes precedence over ordinary action. Crossing 30 heat can trigger the look after a 25-second gap. At 66% attention Lethe can steer a nearby visible sleeper into watching Iris. | A curfew must yield to both. Never call `look()` merely to decorate an announcement. |
| `src/mind/tally.js:22–24`, `src/grip.js:36–45` | At one mark of doubt a person turns 0.35 seconds late. At two, or when cracked, a real sleeper slips the hold. | Someone who keeps serving tea while everyone else turns is telling Iris something useful. |
| `src/persuade.js:101–132,136–181,211–218` | Doubt has authored caps and special requirements. Seeing a Shade come apart or noticing someone gone can move it. Resettling lowers it. Three marks normally allow waking. | Public mood must never award a free mark or satisfy an authored condition. |
| `src/agents.js:851–882`, `src/persuade.js:141–149` | A borrowed body is released shaken. Beating the Shade cracks an ordinary host, normally convincing them outright. The six have separate protection. Host selection has its own rules. | Cracked people can disobey an ordinary instruction. Preserve possession and release exactly. |
| `src/arc.js:24–40,62–96,183–210` | Counts follow the first and fourth departures, seams the second and fifth. The count has four turns, sight checks, cameras and a clean escape. The Warden has its own turns, spending of people and final release. | These events own the street while they run. No extra turns, announcements, sanctions or interruptions. |

**Important detail.** `slipping()` protects the report decision, mass look and steering. Several other paths write directly to the board, including an eyewitness to a blow. `hostFor()` also has its own exclusions. Round 3 should preserve those distinctions rather than silently changing them into a universal immunity.

### Argus, the HUD and the story

| Where | What it does now | Opening for round 3 |
|---|---|---|
| `src/story.js:109–123,209–233,430–434`, `src/hall.js:106–113,348–349` | The loom starts at stage 4. Iris meets Argus after the first rescue. The player can become him, sit at the console and watch her street. Some set pieces continue while he helps. | Let him read the same public notices as Iris and alter one. Keep the meeting intact. |
| `src/hacks.js:29–42,96–168,284–310,359–385` | Cameras, doors and traffic are targets within 560 pixels of Iris. An upload spends shared slack, takes time, has a cooldown, can be broken and raises trace. A watched hack can give Lethe information. | A proper notice hack belongs in this system. Its existing costs and risks are enough. |
| `src/tick.js:54–125,145–169` | Keys 1–3 reflect woven threads. The fourth call is an offer suited to the moment. Argus warns about attacks, heat, the seam and the Warden. | Keep his combat calls first. A notice needs no fourth standing call. |
| `src/console.js:146–194,284–326,545–569` | The loom editor pauses the world. Phones have a shorter loom using ready threads. Practice has a pretend city. | Give any new Weft words the same help, practice and phone coverage. |
| `src/weft.js:551–554,625,861–878`, `src/weft_host.js:14–48,194–214,397–436` | A bounded interpreter, host queries and checked verbs. `!blind`, `!calm`, `!stir` and `!stall` already act on reports, heat, doubt and raids in different ways. | Keep the language and its limits. Add a small query before considering a new verb. |
| `src/weft_host.js:503–553,602–612`, `src/weft_book.js:3–27` | The live loom checks availability, listens for game events and runs installed threads. Starter threads already answer calls and help during raids. | No new starter thread and no automatic spending of slack. |
| `src/ui/instruments.js:45,157–160,182–186,374,425` | **LETHE'S ATTENTION** shows heat against 90. At 30 it warns about Shades, including in compact layouts. | Leave that meter alone. Use place names and words for local policy. |
| `src/state.js:46–53`, `src/ui/notices.js:54–73,92–146` | Lethe has a timed subtitle. Argus, thoughts and feed messages share limited space, particularly on phones. | Add a low-priority public voice with an explicit right to be interrupted. |
| `src/story.js:280–308`, `src/script/spine.js:145–150` | Acts advance at two and four people out. Their banners introduce Callers, Bulwarks and extra loom slots. Ranks and acts share a queue. | Change the language of notices with the act. Never put a municipal announcement in the banner queue. |

### The district, the camp and the next street

| Where | What it does now or will do | Opening for round 3 |
|---|---|---|
| `src/world.js:3–14,26–73` | One district, 78 × 55 tiles, five block columns and four rows. A central plaza, three parks and 32 buildings with doors. | Divide the existing geography into three readable neighbourhoods. |
| `src/city3d.js:278–318`, `src/street3d.js:179–195,219–221` | The street already has green signs and two shelters carrying Lethe's advertising. Both shelters are on the plaza. Props are instanced and can be solid. | Keep the visual language. Give workplaces local notices so the system reaches the whole map. |
| `src/story.js:461–491,494–545` | Exit, story, resident and building interactions share one prompt. Facing, distance and the previous selection influence it. | A notice is a low-priority, optional interaction beside a door. |
| `src/main.js:126–164,240–283` | Residents and minds use `wdt`. Focus slows it and the gap stops it. Elysium continues while Iris is in the Hall. Hit pause, dialogue, help and the editor stop simulation updates. | All new street durations use world seconds. `G.t` alone is unsuitable. |
| `src/camp.js:91–109,154–188,280–313` | Street relationships and impressions seed camp trust. A low-trust Returner may inform at dawn. Consequences wait for Iris in a calm Hall. | Give the person Iris protected something specific to remember when they arrive. |
| `src/camp.js:535–584,611–638`, `src/hall.js:113` | A real camp raid selects a target, starts a shared countdown and can take people back. Dousing the lamp can save them. The six and Adrian are protected. | Build on this raid. Never start another raid mechanism. |
| `src/story.js:548,755–763` | The older side-story raid and doubter are disabled. `updateCamp(dt)` is active. | Use the built camp, despite the older comment about raids being off. |
| `story/street-audit.md:136–175,184–243` | Round 2 supplies a 480-world-second rhythm, persistent jobs, work positions, paid tasks, meal cooldowns, café queues and paid meals in hand. | Curfew can close a queue, interrupt a routine and make going home matter. |
| `story/street-audit.md:245–282` | Up to three lasting ties per ordinary person, directional affection, households, meetings and favours. | A report can cost a friendship. A sister can wait for somebody Lethe has excused from work. |
| `story/street-audit.md:294–352` | Direct incidents, second-hand panic, filming, restrained incidental dialogue and visible gestures. | Reuse the incident id and the distinction between a witness and someone simply frightened. |
| `story/street-audit.md:356–393` | Durable street records keyed to original residents. Positions, panic, current actions and temporary sightings are discarded on Continue. | Save policy and its durable consequences alongside them. Rebuild the performance of the policy. |

### Two checks against the current game

- **Geography.** I ran the existing `world.gen()` in memory and inspected every building door. The west has two cafés, the east one, and the middle has both remaining central offices. A division into three areas works without moving anything.
- **Save pressure.** A synthetic set of 29 freed records with the role `forager` takes 862 JSON characters. The corresponding eleven-field active camp member rows take another 1,007. With the surrounding `freed` and `camp.m` keys that is **1,893 characters**, before the rest of the camp, story or street. This is a size illustration using the current formats, not a measured maximum game save.

The first check makes neighbourhoods cheap. The second makes a shared checkpoint format part of the build.

---

## 2. The gaps, in order of return

| Rank | Addition | What Iris would notice | Work | Risk |
|---|---|---|---|---|
| 1 | Notices and the public voice | Lethe speaks to somebody other than her. | Small | Low |
| 2 | Local alert and recovery | She can leave trouble behind and return to find evidence of it. | Small | Low |
| 3 | A curfew that changes ordinary routines | The office empties and the café stops taking orders. | Medium | Medium |
| 4 | Paid informers and a receipt | She recognises the person who told and understands why. | Small–medium | Low–medium |
| 5 | Public mood and quiet disobedience | Two streets under the same order behave differently. | Medium | Medium |
| 6 | A named person to protect | A report can hurt someone Iris has come to know. | Medium | Medium |
| 7 | Argus altering a notice | His console can change what happens to ordinary people. | Medium | Medium |
| 8 | The debt carried into the Hall | Someone remembers what Iris did when they were still asleep. | Small | Medium |
| 9 | Programmable policy, more signs and recorded announcements | More ways to use and hear the same system. | Medium–large | Medium–high |

**Build the first four together.** One witness, one changed street, one announcement and one receipt make a whole experience.

---

## 3. Three neighbourhoods in District 01

Keep the city's name and the district number. Give parts of it the names a person might use when telling somebody where they live.

These names are proposals.

| Neighbourhood | Block columns | In the current layout | First notice |
|---|---|---|---|
| **West Gardens** | 0–1 | 14 buildings, including cafés 0 and 2, office 0, workshop 1 and the first arcade. Iris's home and Adrian's table. | The café window, left of the door. |
| **Clock Square** | 2 | Four buildings, offices 1 and 2, the plaza, tower and central park. | Both shelters and the offices. |
| **East Gardens** | 3–4 | 14 buildings, including café 1, workshops 0 and 2 and the other arcade. | The café window and workshop fronts. |

- Put the boundaries down the middle of the roads between columns 1/2 and 2/3. In the current grid these are `31.5*T` and `46.5*T`.
- `areaAt(x,y)` is two comparisons. Derive the boundaries from the block pitch and road width in one place.
- Assign every building its area at generation. Use the door for a workplace and the original incident position for trouble.
- Roads belong to one side or the other. Walking along a boundary must never count an incident twice.
- A person's home, job and present location can be in three different areas.
- At a crossing, wait for Iris to be 24 pixels inside a new area before changing her displayed neighbourhood. This affects presentation only.
- On other layouts, place notices from actual building types and safe positions. Fall back to an ordinary frontage in an area with no workplace.

There is no need for a new map, loading boundary, population or city generator.

### The record

A proposed `src/civic.js` owns `G.civic`. Put the writing in `src/script/civic.js`.

| Record | Contents |
|---|---|
| `areas[3]` | `phase`, `left`, `mood`, `by`, `target`, `flags`, `quiet` |
| Area flags | Paid, protected, amended, sanction applied and public announcement already delivered. |
| Resident bits | Three 30-bit sets for an informer already paid this street turn, a public kindness already counted this turn, and somebody who remembers Iris protecting them. |
| Live evidence | A bounded list of recent incident ids, area, kind, source time and direct witnesses. |
| Live presentation | Current area, last announcement, one pending line, notice revision and nearby notice reference. |

All resident fields use original `r0`–`r29` slots. A missing id has a separate sentinel. Never use the resident's name as an identity.

One small state machine per area is enough.

---

## 4. Lethe takes an interest

Public policy begins in stage 4. Before that, Lethe is simply running a very agreeable city.

### What starts an alert

| Evidence | Effect |
|---|---|
| An accepted, first-hand report of Iris climbing, vaulting, leaping or running along a wall | One incident. |
| An accepted, first-hand report of Iris in a fight | One incident. |
| An accepted report from somebody who actually saw Iris fire a shot | Two incidents' worth. |
| Iris disconnects a real resident, with an existing direct witness | Two incidents' worth. |
| A plain sighting, a camera keeping track of Iris, a stand-in watching her, gossip, filming or second-hand panic | No new public incident. |
| The repeated sight of bullet time, a scripted wave, a count, a seam or the Warden | No new public incident. |

The direct witnesses are already doing most of this work.

- Carry the event's `seq`, origin, original time and whether the reporter saw it alongside `a.act.about`. Do not change the episode Lethe currently receives.
- A report rejected by static, abandoned halfway through, supplied by a stand-in or finished after the witness slips the hold earns nothing politically.
- For the civic layer, require an original event no more than six world seconds old on acceptance. The existing rules for older information on the board still apply.
- A tagged fight event can retain the victim's original id for the civic layer. Use the existing self-defence judgement when considering harm to a resident.
- Count a sequence number once, regardless of how many hands go up.
- Treat ordinary blows and related reports in the same area within eight seconds as one disturbance. A serious incident may escalate that disturbance once.
- Keep at most 32 recent incident records for twelve world seconds. Drop them on Continue.
- Ignore civic input during a scripted defence, count, seam or climax. Do not give extra political penalties for doing the story.

### The five states

Starting times for play testing, in world seconds.

| Phase | Alert | Duration | What happens |
|---|---|---|---|
| **Open** | 0 | Indefinite | The usual afternoon. |
| **Concerned** | 1 | 60 s | The notice requests information. A real informer's receipt may appear. |
| **Going home** | 2 | 12 s | A curfew is announced. Workers finish the task in their hands. |
| **Quiet** | 3 | 45 s | The neighbourhood is under curfew. |
| **Reopening** | 1 | 25 s | Lethe thanks everyone. Places reopen in small groups. |

One incident takes Open to Concerned. A second independent incident during Concerned takes it to Going home. A serious incident can go straight there.

- An uneventful Concerned period returns to Open.
- Going home, Quiet and Reopening run to completion. Further trouble still has all of its usual combat consequences, but cannot extend this curfew.
- Start the twelve-second warning when the street is free to show the consequence. A fight can earn a pending curfew without starting a departure procession in the middle of it.
- Once started, the order runs on the street clock, including while Iris is away.
- Crossing a boundary neither cancels nor spreads an order.
- The 480-second street turn resets the two per-turn reward limits. It leaves a running order alone.
- A clean count, `!calm` or the disappearance of every Shade does not undo an order already issued.

**A moment**

Iris gets over the roofs and loses the Shades. Her attention meter empties.

On the other side of the road a man is carrying on with his lunch. Behind her, the café is putting the chairs away.

> **ARGUS** — “They've stopped looking for you. They've given everybody else the afternoon off.”

---

## 5. Public notices and the voice of Elysium

The notices should look like the existing advertisements. Warm paper, dark green, a small sun and a great deal of empty space. No warning stripes, military insignia or new enemy colours.

### Where they live

- One small notice beside each of the nine places of work. Use a façade or a window. Keep the actual door and its approach clear.
- The existing two shelter advertisements carry the Clock Square version.
- At Adrian's café, place it on the opposite side of the door from the window table.
- The flat view gets a small cream rectangle with the same sun and interaction.
- At a distance the headline and the amount of paper pasted over it are enough. Close up, press the existing interaction button to read it.
- A notice never wins a prompt already needed for a rescue, exit, console door, person, chair or building action. Give it a distinct reading position and a small range.
- A page in Field notes lists the three areas, their current instruction and the last public receipt. Derive the page from the same state. Update its cache key on policy changes.

### The loudspeakers

Use Lethe's existing style of subtitle with a small **ELYSIUM · PUBLIC ADDRESS** heading. The words are addressed to everyone on that street.

A soft two-note call in the existing audio system can precede the subtitle. It must be distinguishable from the tick before a count, a perfect dodge, a Caller and an alarm.

The first build uses written voice and the call. Actual recorded speech can follow if original recordings become available. Everything must be intelligible with sound off.

- Ordinary service announcements are rare, at most one per 90 world seconds across the city.
- A change of local policy gets priority over ordinary chatter. Allow at least 18 seconds between public lines.
- Keep one pending local line. Replace it if the policy changes. Discard it when stale or when Iris leaves.
- A public line yields immediately to a combat warning, story speech, thought, banner, Argus's call or rescue scene.
- Never let a postponed broadcast delay an existing line by extending its timer.
- No announcements in the Hall. Lethe's first speech out there still belongs to the cabinet.

### A first book of notices

| Occasion | Printed notice | Loudspeaker |
|---|---|---|
| Ordinary afternoon | **TIME FOR YOURSELF** · Your place will be kept. | “Good afternoon. If you have a little time to spare, I have kept a little more for you.” |
| Lunch | **A TABLE FOR EVERYONE** · Nobody will be turned away. | “Those who have already eaten are very welcome to come again.” |
| Concerned | **LOOK AFTER ONE ANOTHER** · A word from you may put somebody at ease. | “Has somebody near you been behaving unusually? They may be finding things difficult. I can help.” |
| Reward | **WITH OUR THANKS** · One lunch, paid in full. | “Thank you to the neighbour who took the trouble to call. Your lunch is ready.” |
| Going home | **AN EARLY FINISH** · Please be home by 4:10. | “I have arranged an early finish for West Gardens. There is no need to ask for leave.” |
| Quiet | **A QUIET AFTERNOON** · Your neighbours have chosen to stay at home. | “There is no need to come outside to see what happened. I have seen it for you.” |
| Reopening | **ALL IS WELL** · Your usual place is available. | “Thank you for your patience. I have put everything back where you like it.” |
| Repeated curfew | **BY POPULAR REQUEST** · A little more time at home. | “You found the last quiet afternoon so helpful that I have arranged another.” |

### The cracks change with the act

- **Act one.** Ordinary generosity. The café thanks a named resident for buying their first lunch immediately after they finish their second.
- **Act two.** The notices begin to count people. The number of employees on the office roll stays the same after one walks out.
- **Act three.** The wording becomes more personal. A notice welcomes a replacement back from leave the original never took.
- **Stage 5.** No new notices or public lines. The last sheet stays where it is. The Warden owns the street.
- **Stage 6.** Clear active restrictions. Leave the paper blank under the heading **GOOD AFTERNOON**. After the clock moves, somebody is still looking at the blank space.

These are things Iris can discover. They award no additional clue, rank, rescue or ending condition.

---

## 6. What a curfew does to a living street

The important thing is that Iris can walk through it.

Lethe does not put up a wall. It takes away everybody else's reasons to be outside.

### Going home

- On their next ordinary decision, held sleepers in the affected area prefer home to another shift, play, wandering or an ordinary meeting.
- Stagger the decision over the warning using the person's stable mind offset.
- A worker finishes an already started seven-second paid task. No payment for a task they never started.
- A café stops admitting new customers. Finish the order being handed over. Release the remaining queue without charging.
- A customer who has paid keeps their meal. They can finish on the way home or at home.
- An existing pair tries to leave together. Keep round 2's limit on waiting for somebody.
- A person crossing the road finishes the crossing before changing plans.

### Quiet

| Person | What Iris sees |
|---|---|
| Ordinary worker | At home, or walking back from an interrupted afternoon. |
| Hungry customer | Tries a nearby open café, asks a friend or rests at home. |
| Person with one mark of doubt | Finishes what they were doing and looks at the notice before leaving. |
| Person slipping Lethe's hold | Can keep an ordinary appointment or stay outside. |
| Stand-in | Complies promptly with the public routine. Its existing watching behaviour remains intact. |
| A frightened crowd | Gets clear of danger first. Only then does anyone consider the curfew. |
| A partner waiting for someone | Waits once at their usual place, then goes home alone. |

Let people stay at their home fronts, sit or go about the small routines round 2 supplies. There are no building interiors to disappear into. Avoid a line of identical people facing identical doors.

At a home without a safe free place, use a nearby rest position. Do not create collision bodies or continually retry the route.

**The six and Adrian remain available.** Nico can finish serving. Ines is still with Tobiah. Bas's challenge and Mira's walk to a camera continue. The curfew never takes a required conversation away from Iris.

**Iris keeps every existing interaction.** She can eat, work, play, rest and leave at the existing prices and times. At a closed café, Lethe serves her itself.

> **LETHE** — “I kept the counter open for you, Iris. I know you like to have somewhere to go.”

*IRIS — There was nobody behind the glass. The change was warm.*

### Reopening

Restore jobs, meetings and meals at ordinary action boundaries over 25 seconds. Let the first worker arrive before the second. A café can use its existing unattended service fallback.

No reset of needs, money, friendships or grudges.

**A moment at the office**

Petra has gone home. Odette has two marks of doubt and is still at the desk.

The street turns to look for Iris. Odette continues stamping forms.

> **ODETTE** — “She'll be annoyed. We said we'd walk home together.”

She puts the stamp down and waits outside.

---

## 7. A good neighbour

Lethe pays for information. It calls it reimbursement.

### Who can earn it

An ordinary, original sleeper who completes the first eligible direct report in an area's new disturbance receives **three coins**, enough for lunch.

- A maximum of one payment per area episode and one payment per person per 480-second street turn.
- The money comes from Lethe. It is new city money, recorded in `a.money`. Nothing comes out of Iris's pocket or the camp crate.
- The payment and the receipt are one transaction. Mark the reward used before making any presentation.
- No payment for gossip, a camera, a stand-in, filming, panic, an interrupted report or a failed report.
- No new informer story for Adrian, the six or Tobiah. Their existing behaviour remains authored.
- If several reports finish together, accept them normally and choose the first eligible completion, with original slot as the tie-break for the same simulation step.
- Somebody reporting a second time can still tell Lethe everything they normally would. They simply receive no second lunch.

The incentive can add up to six points to the existing discretionary report score for a person with fewer than three coins. A person who fears the incident enough to flee must still be able to flee. Never add a report option to a reaction that did not already have one.

Start the first play test with the payment alone. Add the score change only if the street needs it.

### The receipt

The public notice prints a short additional line.

> **A NEIGHBOUR'S THANKS**  
> Ravi · Office 1  
> Time given to the community · 3 coins

The interaction label on Ravi can say *lunch paid for by Lethe* until his next meal or the end of the episode.

If Iris speaks to him before then, give him one contextual line.

> **RAVI** — “I had one coin. Have you ever tried to have lunch with one coin?”

Give somebody else a different reason.

> **GRETA** — “He said she was frightened. I thought somebody would come and sit with her.”

There is no permanent badge over an informer's head. No new class of villain. The same person can lend a friend money in the next street turn.

### The second name

When the report concerns an incident with more than one direct witness, Lethe may put a second name on the notice.

Choose one other ordinary original who **saw that same incident**, works in the affected area and did not make the accepted report. Prefer a colleague or a close tie of the reporter. Resolve ties by original slot.

Record the candidate from the same perception pass round 2 already runs. Allow a short window for staggered thoughts. Never invent a second witness to fill the form.

> **PAID LEAVE**  
> Odette has been excused from her next shift.  
> Please allow her to rest.

Her job is now temporarily unavailable to her. The café uses its other worker. At the office somebody covers her place. The next attempted task is turned into a rest, once, with no wage for an unworked task.

The printed heading says *paid leave*. No six coins arrive.

*IRIS — You count what she had before. You count it again.*

- Apply this only once per episode, after the warning period for intervention.
- An order expires on reopening, or when Concerned ends if the area never went under curfew.
- Give at least 20 usable world seconds to intervene before the missed task can take effect. A fight, scripted event or required conversation cannot consume that opportunity.
- If the target leaves, wakes, disappears, is taken over or becomes otherwise ineligible, cancel the outstanding instruction. Never transfer it to their stand-in or choose a replacement victim.
- A missed meeting uses the ordinary tie record. A colleague who covered the shift can remember doing it.
- No health loss, forced possession, permanent disconnection or automatic raid follows a city report.

**A moment**

> **PETRA** — “It asked who else was there.”  
> **ODETTE** — “You could have said you were on your own.”  
> **PETRA** — “I was looking straight at you.”

---

## 8. Public mood

One small signed number per neighbourhood, from **−3 to +3**.

It measures whether people take comfort in Lethe making decisions for them or are beginning to look after one another without asking it.

It is distinct from personal affection, fear, doubt and camp morale.

| Mood | Field notes | Visible behaviour |
|---|---|---|
| −3 to −2 | **Glad of the help** | People follow the notice promptly. More of them volunteer information. |
| −1 to +1 | **Keeping their heads down** | The existing mixture of personalities. |
| +2 to +3 | **Looking after one another** | People wait for companions, cover a counter or quietly finish an appointment during curfew. |

### How Iris moves it

| What happens publicly | Change |
|---|---:|
| Iris deliberately strikes an ordinary resident outside self-defence, with another direct witness | −1 |
| Iris disconnects a real resident where someone sees it | −2 |
| A witnessed shot by Iris frightens the street | −1 |
| Iris gives enough through the existing gift interaction to let a hungry, broke worker afford lunch, with a friend present | +1 |
| A friend directly sees somebody Iris protected make it safely out | +1 |
| Iris clears the name of somebody put on leave | +1 |
| Argus publishes the actual account of a disturbance | +1 |

- Use the strongest applicable effect per incident. A lethal blow cannot charge the same neighbourhood for the blow, the death and every witness.
- Count a public gift once per recipient per street turn. Require an actual shortfall before the gift and sufficient money afterwards.
- Count a witnessed departure once for that extraction, using the existing `out` event and a real observer. Rebuilding a save supplies no event.
- Keep a witnessed fight against Shades neutral. Fighting well and using Focus should never make the player wish they had played a different game.
- No score for repeatedly reading notices, waiting at home or standing near a crowd.
- At each turn of the street day, move mood one point toward zero. A local habit lasts for a while but needs people to sustain it.
- Clamp after every change. No automatic spread across neighbourhoods.

### What it changes

Start small.

- At the favourable extreme, reduce the ordinary discretionary report score by eight. At the other extreme, raise it by four. Cap the total political adjustment, including the lunch incentive, at ±8.
- Leave the mandatory hunted-sighting path, direct combat witnesses, stand-ins and cameras unchanged.
- At favourable mood, a held sleeper with a close companion can spend up to twelve extra seconds helping them before going home. A slipping sleeper can keep serving a final customer.
- At unfavourable mood, a person is more likely to take the early departure and give up an optional meeting.
- Mood chooses the local writing when there is something real to talk about.

It never changes an attack, enemy count, health, focus, sight radius, opinion threshold for defence, doubt cap or ending condition.

### Three replies to the same announcement

> **LETHE** — “Nobody needs to be outside this afternoon.”

**Glad of the help**

> “Good. I was wondering how I was going to get home.”

**Keeping their heads down**

> “Did you hear anything? I didn't hear anything.”

**Looking after one another**

> “You go on. I'll keep the door for her.”

That is the mood display Iris should notice most often.

---

## 9. What Iris and Argus can do about it

### Iris can put her name down

At a notice naming somebody on leave, give Iris a choice using the existing dialogue style.

> **OFFICE OF THE AFTERNOON**  
> Odette has been excused from work on the recommendation of a neighbour.  
> A second account is welcome.

- **“I was there. Take her name off it.”** Stand at the notice for 2.5 seconds to sign.
- **“Leave it.”**

The channel uses the same interruption rules as working a shift. Check the area, episode and target again on completion.

A successful signature clears the sanction, gives the person a favourable memory of Iris and moves local mood by one. The receipt stays. The reporter keeps their lunch.

If the worker has already missed the task, the correction restores their place at the next one. No backdated wages.

> **LETHE** — “Thank you, Iris. I have put your name in the space you cleared.”

*IRIS — There was room for thirty-two names. Yours was already there.*

The cost is time and going back to the affected street. Do not add heat for reading or signing, reveal a hidden position or make a new fight mandatory.

### Iris can protect the person instead

The ordinary route remains available. Talk to them, help them buy lunch, convince them, defend them and walk them out.

- A successful exit clears any outstanding sanction on that person.
- A witnessed rescue can move mood.
- A nearby friend sees the original leave. The replacement still knows nothing of what was promised.
- A person already slipping Lethe's hold is free to disregard the instruction to go home. The office can still refuse them a shift.

### Argus can alter the notice

A fourth **street-feed hack**, available after Iris has met him. Keep it out of the existing three woven calls and the fourth contextual offer.

| Property | Proposed value |
|---|---|
| Name | **CORRECT NOTICE** |
| Target | An active neighbourhood notice within the existing 560-pixel reach |
| Slack | 20 |
| Trace | 10 |
| Upload | 0.8 seconds |
| Cooldown | 20 seconds |
| Limit | Once per area episode |

Use the existing refusal, upload, interruption, target-watching and trace machinery. A Shade standing on the notice can spoil the upload as it does with another hack.

Add an explicit notice type to the target selection and rendering. The current fallback in `src/hacks.js:301` treats an unrecognised target as traffic.

When the upload lands, publish the actual account.

> **CORRECTION**  
> Answers received · 1  
> People consulted about going home · 0  
> The afternoon remains open.

- Clear a pending sanction.
- During Concerned, end the request for information and enter Reopening.
- During Going home or Quiet, begin Reopening early.
- Move mood by one, once. A signature and an amendment cannot both collect the same protection reward.
- The previous report, its payment, heat, the board and every Shade already out remain as they were.
- Existing trace consequences still apply. Show the price before confirming.

> **ARGUS** — “Found the vote. It has a box for yes.”  
> **IRIS** — “And the other one?”  
> **ARGUS** — “That's where it puts the date.”

### The loom

The cheapest useful addition is a read-only `?alert` query returning the current alert level around Iris, or zero outside the relevant street state.

Optional second pass, `?mood` and `?curfew`, the latter returning remaining curfew seconds or zero.

An example for the book, using the existing language:

```text
every 5:
  if ?alert >= 2:
    !say "They are sending this street home."
    wait 45
  end
end
```

A programmable correction can follow later. It must use the same availability checks, slack, trace, upload and once-only receipt as the manual hack. Never offer a second, cheaper route through the interpreter.

Practice uses its own supplied civic record. Existing saved threads, aliases, lessons, limits and starter slots remain intact.

---

## 10. What comes out into the Hall

The most useful connection is already built. `trustOf()` in `src/camp.js:92–97` starts with the resident's relationship to Iris and their impression of her.

### Somebody she stood up for

- A successful intervention sets one durable bit on the protected original.
- When that person first joins the camp, give them **+10 starting trust**, capped at 100. Consume the bit when applied.
- Keep it separate from their ordinary relationship with Iris so a Continue cannot lose the benefit with a temporary memory.
- Never apply it twice during restoration or after a Drone takes them back.
- At a quiet lamp, the person has one line about it.

> “I remember you standing outside the office. You were the only person on that piece of paper who had actually asked to be there.”

### Somebody who told

A paid informer can come out too. Their city receipt alone never makes them betray the camp.

The existing camp rule is much more interesting.

- At dawn, an eligible member with trust below 30 and Returner leaning of at least 0.45 can inform.
- The camp already limits this to one opportunity in three days, uses its own dice and respects the closed charging bay.
- The consequence waits for Iris in the Hall, brings the next raid forward and makes it stronger.
- The normal raid has 22 seconds. The stronger one has 15 and can take two people. The council's Hall watch adds eight seconds.
- Argus can still stall it. Iris can still douse the lamp.

Let a familiar city name or a reference to the receipt colour this scene if the information is available. Avoid a second roll or a second timer.

> **CHARON** — “They offered him something he wanted. Ask him what it was before you decide what sort of man he is.”

If he is there when she asks:

> “Lunch. The first time it was lunch.”

### The council's console vote

`src/camp.js:502–519` already gives a street watch more slack and brings a raid closer. A Hall watch buys more time during raids.

Correcting public notices gives that decision another use. Preserve both outcomes, their existing costs and the hunger-off setting.

The city has limitless lunches. Nobody can bring one back through the tower.

---

## 11. Data and Continue

The strict limit is **fewer than 3,000 characters for the entire story checkpoint**, including the camp and street.

`src/checkpoint.js:45–62,70–96,119–156` captures and cleans the snapshot, debounces writes, saves periodically and flushes on leaving. `src/story.js:620,630–674` rebuilds the city and restores progress. The compact camp representation is in `src/camp.js:923–977`.

### What survives

| Data | Continue |
|---|---|
| Each area's phase, remaining time, mood and remaining incident cooldown | Keep |
| Receipt, original reporter, named target and outcome | Keep |
| Per-turn payment and kindness limits | Keep |
| Protection remembered for the Hall | Keep |
| Position of signs, employment and households | Rebuild from world and street roster |
| Active announcement, recent incident ring, witnesses and report actions | Discard |
| Queues, individual curfew routes and gestures | Rebuild as ordinary street decisions |
| Pursuit, heat, board and combat state | Existing fresh-city rules |
| Camp informer, scheduled or active raid | Existing camp snapshot |

### A small political record

Use an optional field `p` in the existing story checkpoint. A local six-bit alphabet such as the URL-safe Base64 alphabet is sufficient. No dependency.

- One character for the civic format version.
- Seven per neighbourhood for phase, whole seconds left, shifted mood, reporter slot, target slot, flags and cooldown.
- Five characters for each of the three 30-bit resident sets.
- That is **37 payload characters and 44 with the JSON field and comma**. Reserve 64 for minor revisions.
- Use separate sentinels for missing people. Keep durations below 64 seconds and round remaining durations up on capture.
- If the intervention grace needs its own counter, use another character per area. Keep the total inside 64.

The aim is a simple fixed record with named encode/decode helpers and round-trip tests. The live game continues to use readable objects.

### The shared budget

A proposed allocation, including JSON keys and punctuation.

| Owner | Target maximum |
|---|---:|
| Story, player, acts, clues, tips, identities and authored choices | 850 |
| Camp, including members, events and news | 950 |
| Street, including needs, jobs, durable ties and favours | 1,050 |
| Politics | 64 |
| Reserve | 85 |
| **Total** | **2,999** |

These are engineering targets to verify against the combined implementation. The current verbose `freed` list alone can exceed its proposed allocation.

**Compact the common data before adding the final street fields.**

1. Encode the ordered freed list as original slots and skill indices. Preserve order, since other systems use it.
2. Give the six and all ordinary residents one stable identity table. Encode silent lines by slot and recover names from that table for current saves. Keep reading legacy name lists.
3. Pack camp member rows at their existing precision. Skill, health, morale, trust, stance percentages, flags, weakness and baseline leaning all have small bounds. Preserve the distinction between gone, fading and present.
4. Encode camp news as event kinds, original slots and small values. Reconstruct the words when they are shown.
5. Save each street pair once with both directional affection values. Rebuild fixed jobs, household assignments and default ties from the roster.
6. Keep a single tested disk codec around the existing capture and clean boundary. Preserve the public shape that story and camp restoration consume.
7. If a new outer checkpoint version is necessary, implement the existing migration path. Continue must accept the previous camp and street formats.

Test the **actual stored JSON** and the existing capture-size contracts. Do not move required story data into a second storage key, raise the limit or silently truncate people to pass the test.

### Restoration order

1. Build the world, original roster and notices.
2. Restore story flags, freed and silent originals.
3. Restore camp membership and the saved street rhythm, jobs and ties.
4. Decode the civic record. Validate slots, ranges, phase combinations, duplicate rewards and target eligibility.
5. Rebuild the public display from the resulting state. Give residents their curfew decisions at ordinary action boundaries.

An absent or damaged `p` starts three open, neutral neighbourhoods. A missing reporter cannot make an already paid receipt payable again.

Stage 5 suppresses civic activity. Stage 6 clears restrictions even if the checkpoint was captured during a transition.

Use ordinary `checkpoint()` requests for a payment, order, intervention, protection or material mood change. No writes on a timer decrement, passing a sign or hearing a line.

---

## 12. Rules for the build

- The Matrix feel comes first. No changes to fighting, targeting, camera, hit pause, Focus, the stopped gap, traversal, weapons, attack warnings or enemy tactics.
- Preserve heat decay, dispatch, possession, the hunt, counts, seams, waves and Warden rules.
- Never write a political sighting into `BOARD` or add heat from a notice, mood change, missed shift or curfew.
- Let scripts, current danger, `directed`, `inStep`, steering, stun, daze, waking, extraction and existing interactions take precedence.
- Use ordinary resident actions for leaving work, going home, waiting and helping. No mass cancellation of paths or instantaneous turn toward home.
- Respect round 2's reservations and release them when an action changes, an owner goes away or a task is cancelled.
- No new physics bodies, curfew gates, patrols, government employees or extra cars.
- Use original resident slots and stable choices. Consume no new random numbers in the combat loop.
- Keep internal ids unchanged. Use the current player-facing names everywhere, including notices, prompts, help, Weft examples and tests.
- Plain ES modules and the existing three.js. No service, download, speech API, model call or additional dependency.
- No new compulsory conversation or task. A player can finish the entire game without reading a notice.
- Give every interaction an equivalent on keyboard, pad and touch. Preserve the flat view.
- The story's four-clue threshold, six rescues, Adrian, the cabinet and all three endings stay intact.

### Performance budget

| Item | Proposed limit |
|---|---|
| Area update | Three fixed records, at most four updates per world second. |
| Evidence | Piggyback on perception and completed reports. At most 32 recent incidents. No additional town-wide sight pass. |
| Decisions | Constant-time area lookup and at most three existing ties at a normal decision. |
| Routes | Share round 2's limit of one additional routine path search per frame across the whole street. No departure burst. |
| Notices | At most eleven existing-frontage or shelter displays. Three shared current notice textures, updated on revision only. |
| Rendering | At most three additional 3D draw calls for the batched notice faces, no added shadow draws or lights. |
| UI | One optional local line, one pending broadcast. No extra render loop or continuously rebuilt canvas texture. |
| CPU | Target under 0.05 ms of additional simulation work at the 95th percentile on the reference desktop, under 0.15 ms on the low-quality device. |
| Power | Under 2% additional main-thread busy time in an ordinary street against round 2, under 3% during departures. No measurable fight regression. |
| Inactive states | No new timers, rendering or polling while hidden. No civic simulation during pause, dialogue or the loom editor. |

### How to measure it

Use `tools/perf/power.mjs:1–9,89–138,152–177` in an authorised build pass, with the muted development server and private headless browser.

Compare the landed round 2 build and the same build with round 3, on the same machine, resolution, quality, population and display rate.

- Run the existing `title,street,fight,hall,pause,dialog,hidden` sequence at 60 and 30 Hz.
- Use ten-second samples and at least five matched runs. Compare medians and inspect the worst transition.
- Add matched stage 4 scenes for a busy lunch, a report, all three neighbourhoods leaving work, reopening and a fight across a boundary.
- The default street scene starts early in the story and the fight scene only requires stage 3. Neither alone exercises the proposed politics.
- Use the harness's existing seeded crowd and `--tweak` support or small dedicated scene fixtures. Search the generated world for suitable positions.
- Compare `taskMs`, `scriptMs`, `cpuTotal`, `gapP95`, `glHz`, `hudHz`, `shadowHz`, calls, triangles, textures, timeouts and intervals. Check GPU time where available.
- Measure the simulation percentile separately with temporary instrumentation around the civic update and decision hooks. `power.mjs` reports frame spacing and aggregate work.
- Reject a result that meets the CPU target by lowering resolution, dropping render quality or doing less of the existing fight.

These are acceptance targets. No power measurements were run for this read-only draft.

---

## 13. Tests

Add deterministic tests for the rules and play the moments in both views.

### Evidence and attention

- A completed direct report raises the correct area's alert once. Three people reporting the same incident do not make it three incidents.
- Heard-only news, gossip, filming, a runner, a camera, a stand-in and a plain sighting earn no political credit.
- Static, a broken report and a reporter slipping the hold produce no payment.
- A report of an old event uses its original time and place. It cannot refresh a curfew.
- Focus held for a minute produces no automatic series of curfews.
- Heat, `G.heatAt`, board entries, hunt destinations, dispatch thresholds and quantities match the existing rules for identical evidence.
- No political line or transition fires during the count, seam, defence, first fight or Warden sequence.

### Neighbourhoods and people

- Every building has a valid area. All three have readable notices. Crossing a boundary leaves the original order in place.
- Test every transition, expiry, cooldown and the maximum duration under continuous trouble.
- Going home is staggered. Ordinary tasks finish or cancel exactly once. No new shifts start under an applicable restriction.
- A paid meal stays paid, abandoned customers lose no money and an unattended café can still serve Iris.
- A pair never waits in the road. An absent partner, a stand-in, a sick camp member and a taken body cannot hold a reservation.
- A slipping person misses the look as before and can disregard the instruction. Adrian and all six remain accessible.
- The informer's balance rises by exactly three once. Leaving the district, reading the receipt or reloading cannot pay them again.
- A second name requires a real second witness. No eligible witness means no sanction.
- Mood changes in the intended direction, stays bounded and never changes a rescue requirement.
- Signing, rescuing and correcting a notice cannot grant the same protection twice.

### Argus and the Hall

- A correction checks unlock, reach, slack, cooldown, trace, broken uploads and a target that expired during the upload.
- An amendment changes the notice and releases the order without erasing accepted evidence.
- A practice thread cannot touch live policy or spend live slack.
- The original `!blind`, `!calm`, `!stir`, `!stall`, calls, offers and saved threads retain their behaviour.
- Protected trust applies once. An ordinary paid informer is still eligible to become a healthy, trusted camp member.
- Camp betrayal still requires the built trust, stance, cooldown and chance rules. The consequence waits for Iris in the Hall.
- Test strong raids, both console votes, bay closure, lamp protection, Argus's stall and hunger off.

### Saves, time and presentation

- Round-trip every civic state, including a half-served warning, an unpaid sanction, a cleared receipt and a protected original.
- Continue during curfew starts Iris safely with the policy intact and no restored pursuit.
- Old saves, missing data, corrupt characters, invalid ids, an unknown civic version and a damaged street section fail independently.
- Combine the largest camp, 30 original identities, maximum street ties, all flags, full news, silent lines and all three active areas. Assert the combined checkpoint is under 3,000 characters.
- Retain the smaller fixture below 1,500 and the existing camp size checks unless their representation intentionally changes.
- Check 30 and 60 fps, Focus, hit pause, the stopped gap, the Hall, Argus control, the loom, dialogue and a hidden page.
- Check subtitles on a narrow phone, both touch handedness settings and reduced motion. A public line never hides a strike warning or important voice.
- The existing names, story and ending tests stay green.

Relevant size tests are `tests/story.smoke.mjs:46–55`, `tests/checkpoint.test.mjs:38–45` and `tests/camp.test.mjs:651–663`.

Keep the existing suite at zero failures with `node --test --test-reporter=tap tests/`. Run `SEED=n node tests/story.smoke.mjs` for 1, 3, 7 and 11, each ending in `ok`. Include `node tests/resume.smoke.mjs`.

---

## 14. Build order and cuts

### Pass one — Lethe has a city

Three areas, the evidence rules, alert, expiry, one notice at each type of workplace, public subtitles and the compact save record.

The first proof is a notice changing in the street where Iris caused trouble while a notice across town stays the same.

### Pass two — The city obeys

Curfew decisions, shifts ending, a closing café, the reward and receipt. Test the rush home against round 2's route budget.

This is the minimum version worth playing.

### Pass three — People disagree

Public mood, different degrees of obedience, the named second witness, Iris's signature and the remembered favour at the lamp.

This is where the politics acquires a human cost.

### Pass four — Argus finds the form

Manual notice correction, the read-only Weft query, extra writing and the act variations. Finish the shared save and power checks against the complete street.

### If scope must shrink

Cut in this order.

1. Recorded announcements, extra notice locations, programmable correction and additional Weft queries.
2. The custom street-feed target. An occasional quiet, low-priority Argus offer can correct a nearby notice using the same shared transaction.
3. The second witness's lost shift and the camp trust bonus. Keep the paid receipt and the ability to correct an order.
4. Mood modifiers to reporting. Keep mood visible in meetings, routines and speech.
5. Additional curfew variations. One warning, one staggered closure and one reopening are enough.

**Keep the five things the owner asked for.** A public voice, notices, local alert, an actual curfew, rewarded information and a mood Iris can move all fit without new enemies or a management screen.

Do not pay for any of them with a worse fight, a broken rescue or a larger checkpoint.

---

## 15. The owner's play test

Stand outside Adrian's café.

Read the notice. Watch somebody go to work, somebody buy lunch and two people leave together.

Do something impossible in front of them.

Can you tell who saw it? Can you tell who told? Can you understand why they did?

Get away from the Shades. Come back when the attention meter is empty.

Has something changed here? Is the next neighbourhood still getting on with its afternoon?

Now help somebody Lethe has inconvenienced. Come back a little later. Can you recognise a small act of kindness that would not have happened before?

Finally, stand in the street when Lethe takes a count.

Everyone is frightened in their own way. One woman is looking for her sister. A man is trying to finish his lunch. Somebody has a phone in both hands.

Every head turns together.

One doesn't.

The loudspeaker thanks them for their cooperation.

That is the city I would build.

---

*Audit scope — Current source, story treatment, camp design and round 2 street design, plus an in-memory inspection of the generated district and a synthetic checkpoint-size calculation. No files changed, no network access, no browser, sound, test suite or performance run. The neighbourhood names, dialogue, tuning, storage allocation and new mechanics are proposals for round 3.*
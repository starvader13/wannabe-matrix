# A living street: the people of Elysium (design, round 2 of 3)

**Status** — Draft for the owner's approval. Includes a read-only audit of the current game, a proposed roster checked against the district, and a build plan.

Builds on `src/agents.js`, `src/mind/`, the existing buildings, traffic, character animation and story checkpoints.

## The idea

The first time Iris passes the café, a woman is buying lunch. The second time, she is buying another. The third time the man behind the counter has her order ready before she opens her mouth.

Across the street two office workers leave together. One waits at the crossing for the other. A fight breaks out. Someone runs, someone gets a phone out, someone goes looking for their sister.

Then Lethe looks for Iris. In the middle of all that untidy, ordinary human behaviour, a dozen heads turn at exactly the same instant.

That is what this round buys us. The more convincing the people are, the stranger it is when Lethe takes their hands.

The Hall has real days and real shortages. Elysium has a beautiful afternoon, enough of everything, and nobody in it ever gets what they need.

---

## 1. What is already there

References are to the current `base` worktree. Costs below are per simulation frame unless a different frequency is given.

There are 30 original residents. For the cost estimates, **N** is the number of residents, **E** all entities, **U** Shades, **C** cars, and **K** the people in a local search.

### The street and its clock

| Where | What it does now | Cost and opening for round 2 |
|---|---|---|
| `src/main.js:29–57` | Generates the district, starts the view, makes Iris, 30 residents, the Hall and story, then 18 cars in 3D. | Once at boot. Hand out jobs and households here, before the story starts. |
| `src/world.js:26–73` | A 78 × 55 tile district, three parks, a plaza, 32 buildings. Three cafés, three workshops, three offices, two arcades and 21 homes. Each building has a door. | Generated once with `mulberry(7)` in this version. Enough places already. Give the fronts of buildings usable positions. |
| `src/agents.js:120–153` | `r0` through `r29`, homes by slot, workplaces picked at random, individual speed, traits, food, fun, social, coins and a relationship map. Cass already knows Iris. Adrian has his chair. The six have fixed identities and traits. Nico works at the first café. | O(N) once. Stable ids are excellent for families and saves. Random workplaces leave no guarantee of a staffed café. |
| `src/main.js:126–172` | Iris moves in real seconds. Residents, physics, Shades, shots, traffic and minds use world seconds (`wdt`). Focus eases the world toward 22% speed. The gap stops it. Elysium carries on while Iris is in the Hall. | One pass over each population, plus their own costs. Use `wdt` for every new street timer. |
| `src/main.js:240–251,277–286`, `src/loop.js:20–57` | Hit pause stops updates. Conversations, help and the loom stop the simulation. A hidden page sleeps. `G.t` can still advance during dialogue. | No separate timers. The distinction between `G.t` and world time matters for meals and shifts. |
| `src/main.js:67–88` | Pushes overlapping characters apart, with special handling for people thrown into enemies. | O(E²), already 465 possible pairs for Iris and 30 residents alone. Extra bodies and crowded doorways have a real cost. |
| `src/world.js:89–141` | Movement tests walls and nearby solids. Everyone avoids trunks. Ordinary residents pass through most street furniture. | Local tile checks per step. Choose standing positions clear of furniture explicitly. |
| `src/world.js:143–251` | Eight-way A* with reusable search arrays, a heap and compressed paths. Pedestrian routes charge 14 times as much for road tiles away from crossings. Walkers ease into turns and stops. | Following a route is cheap. Finding one can search much of the grid, roughly O(tiles × log tiles), with allocations. Avoid bursts of searches. |
| `src/world.js:263–289` | `lineClear` walks the intervening tiles, with finer checks around the tower. | Proportional to sightline length. Reuse existing perception. |
| `src/traffic.js:8–45,48–111,143–152` | Cars follow lanes, lights, brakes, horns, alarms and people in the road. Overlaps are pushed clear. An 18-second light cycle uses `G.t`. | 3D only. O(C × (E + C)) plus another O(E × C) clearance pass. Leave it alone. |
| `src/agents.js:337–369,402–406,470–504` | Walkers wait at zebra crossings in 3D. Chasing someone uses direct movement nearby and replans at roughly 0.7-second intervals or when a route runs out. | Cheap kerb checks, potentially expensive pursuit. Friends can agree on a destination instead of constantly chasing each other. |

### The mind

| Where | What it does now | Cost and opening for round 2 |
|---|---|---|
| `src/mind/index.js:1–9` | Exports the public vocabulary of minds, senses, memories, plans and reports. | No tick of its own. Keep these interfaces. |
| `src/mind/brain.js:17–50,76–89` | A stable hash of the id gives each person a preference, a schedule offset and a staggered first thought. Subsequent thoughts are 0.25–0.45 world seconds apart. Scripts can take over and release a body. | O(1) timer per resident. About 86 thoughts per world second for 30 people before frame rounding. Put new judgement here. |
| `src/mind/brain.js:54–63`, `src/mind/senses.js:27–63` | Advances `MIND.now`, expires events after two seconds, rebuilds a grid of 128-pixel cells, emits the sight of bullet time every 0.8 world seconds. | O(E + allocated cells) each frame, event ring capped at 64. `near` searches a square of cells. Check actual distance too. |
| `src/mind/senses.js:11–25,67–82` | Knows shots, fights, crashes, alarms, theft, flight, waking and impossible movement. Sight reaches 280 pixels, all-round inside 64, shorter looking up at roofs. Hearing carries through walls. | Distance and cone first, then a sightline. Sound is a distance check. All the important causes of panic already exist. |
| `src/mind/brain.js:87–122` | Consumes unseen events, remembers what was seen or heard, acts on the strongest event, recognises Iris, follows her with the eyes, reports her or avoids her. | Per thought, O(new events × sight cost), plus a check for Iris and sometimes O(U). No need for a second perception pass. |
| `src/mind/brain.js:128–179` | Traits score watch, ignore, flee, investigate and report. Everybody can glance. Adrian has unusually limited choices. A late model answer has to match the same incident and action. | A handful of scores and a small sort on reaction. Flight and investigation can start A*. Extend watching with different visible behaviour. |
| `src/mind/memory.js:5–49,52–90` | Ten fading episodes, eight beliefs about people with impressions from −1 to 1, four frightening places. Similar memories merge. JSON helpers already exist. | Bounded scans. Forgetting every sixth thought. Good for recent feelings. Eight replaceable beliefs cannot hold a permanent family. |
| `src/mind/brain.js:214–233,294–307` | Friendly chats exchange the strongest unfamiliar memory at 70% strength. Gossip can change an impression and reach Lethe. Fear affects wandering and play. | At chat completion, at most two small nested memory searches. Wary wandering tries at most four points. Prefer telling someone trusted. |
| `src/mind/schedule.js:6–46` | A 480-world-second day under the frozen clock. Morning, lunch, afternoon and evening pull on existing choices. Traits modify a plan of up to six goals. | Four phase checks per lookup, tiny plan on demand. Already the right clock for shifts and meetings. |
| `src/mind/brain.js:237–260` | Gives a resident a plan when their shifted day changes or the old plan empties. Completing the first matching goal advances it. | On decisions, with occasional planning. Plans should remain suggestions when hunger, work or danger intervenes. |
| `src/mind/talk.js:8–25`, `src/mind/brain.js:264–290` | Written small talk appears immediately. An optional reply can replace it within 2.5 seconds. Fixed facts include personality, impression-related context, phase and three memories. Adrian and the six are excluded. | On request, including a sort of at most ten memories. Write the new lines locally. |
| `src/mind/model.js:8–40,44–115` | Optional local-server assistance with talk, reactions and plans. Validates replies, limits requests to ten per minute, two in flight, 80 cached entries. | No continuous inference. The town already works offline. Round 2 needs no additional calls or vocabulary exposed to the model. |

### Choosing and doing

| Where | What it does now | Cost and opening for round 2 |
|---|---|---|
| `src/agents.js:64–104,198–248` | `decide` scores wandering, eating, work, play, using things, chat, theft, fighting and recovery. Traits, money, news and relationships matter. `describe` puts the result in the interaction prompt. | On action boundaries, separate from staggered thinking. Two local searches and a scan of `rel`. Add motives here without rescoring every frame. |
| `src/agents.js:250–294,301–335` | `begin` picks destinations and durations. `order` exposes common verbs to scripts. Benches, lamps, shelters and planters can be used, with a park fallback. | Usually one route per start. Finding street furniture scans the full `things` list. Keep new work and meals inside these verbs. |
| `src/agents.js:373–419` | Food rises by 1.1 per second, fun by 0.9 and social by 1, capped at 100. Eating takes four seconds, costs three coins, clears hunger and restores 15 HP. Seven seconds of work pays six. Six seconds at home restores health. | O(1) each frame plus movement. Travel gives up after 45 seconds. There is no tiredness or service transaction. |
| `src/agents.js:421–438,514–543` | Conversations actually involve two people. They gain affection or argue, spread gossip, sometimes fight. Theft transfers coins. Witnesses take a dim view of it. | Chase while approaching, cheap timers while talking, O(N) for a noticed theft. A good place for recognition and grudges. |
| `src/agents.js:441–508,705–746` | Residents fight, flee, watch, report and investigate. A blow changes opinions. Some witnesses run, some defend someone they like. | Movement and attack updates per participant, O(N) bystander work per relevant hit. Keep the existing intervention rules. |
| `src/agents.js:547–700` | Waking makes a person dazed, then they follow Iris. Extraction removes them and schedules a stand-in. Resettling clears grievances. A reclaimed person can return. Ordinary people can be disconnected. | Mostly transitions, plus following and pending replacements. Every departure needs to release its place in the street. |
| `src/agents.js:608–641,849–878` | Stand-ins look like the person, have their own id and empty relationships, and watch Iris. A Shade can borrow a sleeper and leave them shaken when released. | Stand-ins check nearby sight each frame. Possession is occasional. Treat the original and its replacement as different people. |
| `src/grip.js:30–95` | Lethe can turn a whole crowd in step or steer one sleeper. Doubt changes who obeys. | O(N) on a look or steering search, O(1) per resident for the held pose. This is already the best contrast to a natural crowd. |

### Lethe and the fights

| Where | What it does now | Cost and boundary |
|---|---|---|
| `src/mind/brain.js:181–210`, `src/mind/tally.js:7–49` | A 1.2-second report, restrained labels, a last-known-position board and twelve recent reports. Old news keeps its original time. Doubt, cracking and Argus's interference matter. | Mostly O(1) on a report, with small searches of labels and Shades. Filming must never silently become reporting. |
| `src/agents.js:781–805,1037–1061` | Heat decays each frame. Once a world second Lethe checks for trouble and sends or possesses Shades. A sighting and a guess are different things. | O(heat entries) each frame, plus searches of Shades and possible hosts on dispatch. Preserve exactly. |
| `src/mind/hunt.js:10–82`, `src/agents.js:939–954` | Hunting Shades check sight about five times a second, pursue recent sightings, search and eventually give up. Scripted waves are relentless. | Cheap state each frame, periodic sightlines, movement and pathfinding. No new sources of Iris's location. |
| `src/mind/fight.js:57–68,101–137,193–222,276–292,374–545` | Reads Iris's moves, caches the engaged squad, predicts responses, coordinates tactics, feints, parries and blows. | Every fighting frame. O(U) bookkeeping with possible O(U²) squad coordination and movement. Untouched. |
| `src/mind/wren.js:9–25,45–85,90–140` | Short and long memories of Iris's fighting habits. Ten actions, at most 180 full situations. | Small fixed arrays on observation and prediction, larger bounded scans for summaries. Separate from resident memory. |
| `src/mind/playbook.js:6–25,46–75` | Bounds the tactics, limits how dominant one can get, eases the live playbook toward its target. | Eighteen parameters eased each fight-system frame. Untouched. |
| `src/mind/learn.js:32–104,107–157` | Studies a finished fight locally, optionally queues a server lesson and retains the opponent model across visits when available. | At fight end or on replies, no resident tick. Keep its storage and reset completely separate. |

### What the player sees, and what survives Continue

| Where | What it does now | Cost and opening |
|---|---|---|
| `src/people_look.js:11–48,65–75` | Recognisable clothes, colour and build by name. The six are dressed individually. | Cached by identity and state. We can already recognise a regular customer. |
| `src/render3d.js:805–840,956–985` | Gaze follows targets, conversations, reports and remembered sights. Otherwise nearby action attracts attention every 0.34–0.58 seconds. | Occasional O(E) scan per eligible nearby actor. Supply a gaze target during exchanges. |
| `src/render3d.js:2021–2066`, `src/people3d.js:137–193` | Culls distant and off-screen actors, poses bodies with shared clips, skips some distant poses, solves limbs nearby. | O(E) visibility checks, then animation and drawing for visible people. Keep the existing distance rules. |
| `src/anim/layers.js:43–44,159–172`, `src/anim/contact.js:61–70,127–147` | Sitting, talking, working hands, raised hands and procedural hand placement already exist. | Per posed body. A few upper-body gestures can use these foundations. A bench description alone currently supplies no seated pose. |
| `src/combat.js:210–232`, `src/render.js:148–215` | Physics advances the flat view's walking clock. Canvas draws facing, arm movement, attack warnings and resident markers. | Constant work per drawn person. Give the flat view simple equivalents for the new gestures. |
| `src/story.js:459–489,492–543` | Iris can eat and work directly at doors. Nearby residents and buildings compete for her prompt. `describe` already tells her what someone is doing. | Scans residents and buildings and sorts nearby candidates. Keep the doorways usable. |
| `src/persuade.js:136–190,307–325,378–421` | Trust, gifts, coffee with Cass, doubt, early repeated greetings and authored conversations. Talking replaces the resident's current action. | Event-driven except for related story updates. Interrupting a shift must be safe. |
| `src/rescues.js:31–51,59–80,85–138` | Tracks permanent losses, Tobiah beside Ines, Bas at the arcade, Mira's escort and Cass forgetting Iris. | A small set of searches and scripted actions. Several replace actions directly, outside the director. |
| `src/checkpoint.js:44–94,115–154`, `src/story.js:625–686` | A versioned story snapshot in `bt.story`, debounced, also written periodically and on leaving. Continue rebuilds a fresh city, restores progress, freed people and silent lines. | Serialization on writes. Ordinary relationships, needs, jobs, plans and mind memories currently disappear. |

### What the numbers say

Two small, in-memory checks against the current source, with no browser or network.

- **Walking.** I measured all 207 pedestrian routes from the 23 ordinary residents' starting homes to the nine workplaces. All have paths. **64 exceed 1,800 pixels and 27 exceed 2,160.** At 40–48 pixels per second, even the fastest walker cannot finish those last 27 within the 45-second travel limit. Traffic lights make it worse.
- **Thinking.** In a seeded eight-minute Node simulation at 60 steps per second, after a 30-second warm-up, the median was one thought per frame, the 95th percentile three, and the maximum ten.
- **Cost.** In that same sample, resident updates including physics averaged 0.020 ms per frame, traffic 0.060 ms, and tally plus mind-world upkeep 0.006 ms. Their respective 95th percentiles were 0.030, 0.067 and 0.006 ms.
- **Limits of the sample.** Seed 11, stationary Iris, a starting population of 30, cars enabled, no renderer, story updates, street furniture or pair separation. These are local timings of individual update loops. Browser and phone performance still need measuring.

The inexpensive part is wanting something. Getting there, staying there and looking convincing while doing it are the parts to watch.

---

## 2. The gaps, in order of return

Ranked by how much more alive the street should feel for the work and risk involved.

| Rank | Gap | What Iris would notice if fixed | Work | Risk |
|---|---|---|---|---|
| 1 | A meal sets hunger to zero. Tiredness is missing. Home is only considered below 60% HP. | The same person asks for lunch twice and falls asleep waiting to go home. | Small | Low |
| 2 | Workplaces are random and some commutes cannot finish. Work means standing at a door. | Recognisable workers arrive together, do something and leave. | Small–medium | Low |
| 3 | People have opinions but no lasting place in one another's lives. | A familiar pair waits, walks and eats together. One notices when the other is missing. | Medium | Low–medium |
| 4 | Panic has no second wave. Watching has one expression. | Fear travels round a corner. Someone films while somebody else pulls away. | Medium | Medium |
| 5 | A café has neither customers in order nor anyone required to serve them. | A worker actually takes an order, hands it over and serves the next person. | Medium | Medium |
| 6 | Continue gives the street collective amnesia. | The couple, their argument, the job and the empty place at lunch are still there tomorrow. | Medium | Medium |
| 7 | Many activities read only as standing still. | Hands exchange a cup, straighten paperwork, rub tired eyes or hold a phone. | Medium | Medium |

**Build the first three together.** They give the rest something worth watching. Add the café and the crowd next, then carry the results through Continue. Give each behaviour its smallest readable gesture as it goes in.

Two particularly cheap fixes are hiding in the current code.

- `agents.js:234–243` applies `pull()` and the plan bonus before adding chat and home. Chat gets its own phase multiplier later. Home never gets one. Neither gets the plan bonus.
- `senses.js:17` gives flight a salience of 0.25. `brain.js:116` requires 0.3 to react. A running neighbour can be remembered, but that event alone can never start another reaction.

---

## 3. A day that never ends

Keep `DAY = 480`, `dayPart`, the individual offsets and the existing plans.

| World seconds | Underneath the afternoon | What happens in the street |
|---|---|---|
| 0–120 | Morning | Offices fill. Workshops open. The cafés already have someone behind the counter. |
| 120–192 | Lunch | Workers take turns coming out. Friends meet. The queue moves. |
| 192–360 | Afternoon | Work resumes. Someone buys a second lunch. A couple finds a bench. |
| 360–480 | Evening | People leave work, meet at home, sit down and get tired. |
| 480 | Morning again | The same shops open under the same sun. The tower still says 4:10. |

- The city gets no night, date, day counter or change of light.
- The turn of the day changes what people want. It never teleports them, clears their memories or ends an action halfway through.
- Stagger arrivals using the existing personal offset, with a smaller shared offset for people meeting one another.
- Keep using world time while Iris is in the Hall. No catching up from wall-clock time after closing a tab.
- No connection to the camp's day count. Those days are real.

## 4. People who need things

Keep `needs.food`, `needs.fun`, `needs.social` and `money`. Add `needs.tired`, also 0–100. A higher number means a stronger need.

Starting values below are tuning proposals.

| Need | What raises it | What helps | What Lethe gets wrong |
|---|---|---|---|
| Hunger | 0.65 per world second, a little more during work | A three-coin meal takes off 45, with a floor of 35. Keep the existing 15 HP recovery. | Hunger returns almost at once. Occasionally the customer recognises it. |
| Tiredness | 0.28 per second, an additional 0.35 while working | A proper rest at home takes off 70. A bench takes off 24. | Nobody sleeps through the afternoon. They get up to go to work again. |
| Company | Existing social need | Conversation, a shared meal, meeting somebody they know | A stand-in can finish the conversation but never remembers the arrangement. |
| Fun | Existing fun need | Arcade, park, a break with a friend | The same pleasure is new every time. |
| Money | Meals cost three. Gifts and theft already move coins. | A completed stretch of work pays six. | There is always another shift. Nobody knows what the office actually finishes. |

**How they choose**

- Keep the current utility scores. Assemble all eligible choices before applying phase and plan preferences.
- Below three coins, paid meals are unavailable. Give work more weight. Someone hungry and broke can ask a friend for help.
- At 70 tired, favour a nearby seat. At 85, favour home strongly enough to beat an ordinary shift. Keep existing health recovery.
- A worker gets a short break after being paid. A customer waits at least 35 world seconds before considering another meal.
- A plan step is a preference. Skip an impossible step after two failed attempts so an unaffordable lunch cannot stall the whole plan.
- Needs change on the current cheap update. Choices change on completion, interruption or a scheduled thought. No endless switching while walking.
- Nobody dies of hunger in Elysium. No fatigue penalties to fighting, no changes to Iris's stamina, and no effect on camp supplies.
- `G.bodyOff` governs real-body pressure. The city's imitation of hunger remains visible with it on or off.

**A moment**

A woman finishes lunch. She counts what is left in her palm.

> “Three. Oh, good. That's enough for lunch.”

## 5. Jobs that somebody does

Give each ordinary resident a permanent workplace and a job there. Use `a.work` for the building and a new `a.job` for the street job. Leave `a.role` to the camp.

### A first roster

These are existing resident slots. The workplace numbers are indices in `places`, starting at zero.

| Place | Staff | What they do |
|---|---|---|
| Café 0 | Nico, Anouk | Serve the window café. Anouk covers Nico. |
| Café 1 | Greta, Felix | Take orders and clear the counter. |
| Café 2 | Yara, Colm | Serve lunch and prepare the next order. |
| Office 0 | Petra, Odette, Ravi | Receive and stamp forms. |
| Office 1 | Amara, Seren, Sunniva, Naoko | Sort forms and take them to the next desk. |
| Office 2 | Teo, Oskar, Hamid, Idris | Check the forms and send them back. |
| Workshop 0 | Leona, Hugo | Fit and inspect parts. |
| Workshop 1 | Viktor, Elodie, Zane | Assemble and pack a small box. |
| Workshop 2 | Dario, Maren | Unpack it and check the pieces. |

This covers all 23 ordinary residents plus Nico. The longest home-to-work pedestrian route I measured for this roster is about **1,019 pixels**, roughly 26 seconds at the slowest normal walking speed before holdups.

Keep the other five authored sleepers free for their stories. They can eat, rest and go about their existing routines. Adrian keeps his chair.

### Making a workplace

- Use the existing façade and its yard. The rooms visible behind the glass are drawn by a shader (`src/facade3d.js:73`). There is no need to build interiors.
- Give each workplace two or three standing positions beside its door, facing one another or the work surface.
- Generate positions once from the door. Check walkability, clearance, furniture, the road and other positions. Reserve the approach to the door for Iris.
- At the first café, exclude Adrian's table and both chairs (`src/agents.js:155–170`).
- Store positions in a little workplace record with the ids of their occupants. No extra people or collision bodies.
- A shift consists of arrival, taking a place, a visible seven-second task, payment and a choice to stay for another task or leave. Limit consecutive paid tasks to three before a break.
- During a quiet shift, two colleagues turn to one another, exchange a form or inspect the same box. They leave in small groups.
- Give the opening street a little life immediately. Begin one ordinary worker at each café and one at each office, in a valid position. The others come from home.
- In a smaller test population, fill available jobs in order and tolerate missing staff.

**The crack at the office**

A clerk receives a form, stamps it and passes it to the person on the left. That person reads it carefully and passes it back.

> “That's the last one. Could you just bring me the first one again?”

### The café

The café is the most important workplace. Make one good exchange here before dressing the other buildings.

1. A hungry customer chooses the nearest open café with room. Each café has one service position and up to three waiting positions.
2. An on-duty worker turns to the first customer. The customer looks back. The worker prepares the order for about two seconds.
3. The worker reaches across. The customer takes the cup or small plate and moves aside.
4. Charge three coins once, on the handover. Four seconds of eating give the meal's benefit. The next customer can already be served.
5. A pair who came together waits for both orders, then eats facing one another.
6. If interrupted before payment, cancel the order without charging. After payment, keep a single `hasMeal` flag until they finish it. They can finish elsewhere.

A queue belongs to the café. A customer has at most one place in it. Use arrival order, release abandoned places and never let someone on the other side of town hold up the counter.

If both workers are absent, try another nearby café or go on with the day. After a short wait at an unattended counter, Lethe can leave a perfectly made order there. Once in a while Iris should catch it doing so.

Nico remains available to speak to and wake. After he leaves, Anouk can run the café alone.

**Iris never has to queue.** Her existing meal, shift, coin amounts, interaction times and clues stay exactly as they are (`src/story.js:475–489,559`). A free worker can acknowledge her purchase.

## 6. People who belong to one another

The existing `rel` map says how much someone likes someone else, from −100 to 100. Keep it. Add a small permanent list of ties by original resident id.

A tie says who somebody is to you. A row can change how you feel about your sister without ceasing to make her your sister.

### Four relationships to see on the first day

| Kind | A first pair | Visible routine | When things go wrong |
|---|---|---|---|
| Family | Petra and Odette, sisters | They share a home and leave the office together. One waits outside if the other finishes late. | One runs, then turns back to look for the other. |
| Couple | Anouk and Zane | They live together, work at different places and meet outside the café after work. | After a row they walk home separately. The next afternoon one still waits. |
| Friends | Amara and Seren | They save each other a place at lunch and exchange the day's news. | One can pay for the other. Someone who has just been let down tells somebody else instead. |
| Rivals | Oskar and Hamid | They try to reach the same office position first and watch each other's work. | A stolen coin or a public embarrassment lasts into the next turn of the day. |

Petra and Odette already share a home by the current assignment, as do Anouk and Zane. Make that intentional and reserve those households.

### How ties work

- At most three ties per ordinary person. Seed the four pairs above and a few additional friends among neighbours and colleagues.
- Use reciprocal records with a kind and a small amount of history. One shared pair record is enough for a promise, a missed meeting or a meal owed.
- Keep `rel` directional. Start close pairs around +25 and rivals around −20. Existing defence and hostility thresholds remain consequences people can reach through play.
- A good conversation raises affection as it does today. Repeated friendly meetings can make a friend. A serious argument or theft can make a rival. Family and couple ties persist.
- Prefer a nearby friend for a chat and the most trusted available person for gossip. Retain the existing fading and provenance of memories.
- A pair agrees on a place and a time. Each walks there once. Wait at most twelve seconds, then wave, leave or carry on alone.
- At a crossing, the first person waits on the pavement for a nearby companion. Never wait in the road.
- A person with at least nine coins can cover a close companion's three-coin lunch once per turn of the day. Record the favour. Never create coins or touch Iris's wallet.

### When someone wakes

This is where the street meets the camp.

- A partner can see someone being walked out and remember that they went. Leave the existing doubt and rescue rules alone.
- The next time they meet, the stand-in has the right face and the wrong habits. It keeps its own empty relationships. It does not inherit favours, gossip or promises.
- A person looking for someone who has gone waits once at their usual place, not indefinitely.
- A resettled sleeper keeps family ties. Lethe clears their negative opinions as it does now.
- A person taken back from the Hall resumes their own identity and job. A disconnected person stays absent.
- The six, Adrian, Cass's forgotten friendship and Ines's relationship with Tobiah remain authored. Generated relationships never overwrite them.

**A moment**

Anouk has been out for a while. Her stand-in has just served Zane.

> “She asked me what I take in it.”

A beat.

> “We bought the cups together.”

## 7. A crowd that behaves like a crowd

Keep the existing direct reactions to a blow, gunshot, crash or impossible movement. Add a second, quieter layer to what witnesses do.

### The first few seconds

| Who | Response |
|---|---|
| A timid witness close to danger | Gets away immediately through the existing flee behaviour. |
| A nearby friend of the victim | Looks toward them. The existing rules decide whether they intervene. |
| Someone who only heard it | Turns toward the sound. May move away after seeing others run. |
| A curious person at a safe distance | Stops, leans for a better look, then watches. |
| A particularly curious witness with a clear view | Holds a phone out in both hands and films for a few seconds. |
| Someone late for work | Glances back twice and keeps walking. |

### Panic travels

- Give a direct incident an id, an origin and an expiry in world time. Reuse the originating event's sequence number.
- A resident fleeing that incident can carry the alarm to a neighbour. The neighbour must see the runner nearby or hear several people running.
- In the existing staggered thought, inspect at most six nearby candidates within 140 pixels when an alarm is active.
- One runner worries a timid neighbour. Two runners together can move a calmer one. A familiar face counts more.
- Start with **two hops**, a six-second life for the incident and a twelve-second cooldown per person. Each person passes on the same alarm at most once.
- Run away from the original danger when known. Otherwise follow the direction of the people getting clear.
- Once safe, slow down, look back, find a companion or continue the interrupted day.
- Flight caused by an ordinary theft or personal argument does not start a district-wide panic.

Keep this separate from reportable sensory evidence. Seeing somebody run does not tell Lethe where Iris is, who fired a shot or what happened behind a wall.

### Rubbernecking and filming

- Extend `watch` with a small `style` field for a glance, a sustained look or filming.
- A filmer must have seen a fight, have a clear view and be outside immediate danger. No filming a noise through a wall.
- Prefer people about 120–260 pixels from the incident. Stop if danger closes in, sight is lost or a stronger reaction wins.
- Limit each incident to two filmers and a handful of sustained watchers. Everyone else can glance or continue.
- Watch from the pavement already occupied. No pathfinding toward the middle of a fight and no ring of new obstacles around Iris.
- Filming is visible behaviour. It neither adds heat nor supplies a sighting. The existing report decision still works by its own rules.
- A phone is held horizontally, low and in both hands. Reporting is the familiar raised hand. A Caller keeps its unmistakable warning.
- After a fight, somebody may show a friend what they saw. Use the existing gossip exchange, once, with the original time and source.

**The crack in the crowd**

Three people are watching a fight. One is filming. One is looking the other way for a friend.

Lethe calls for the look. All three turn together. The phone stays pointed at the empty piece of pavement where the fight began.

Then everybody carries on.

## 8. Making it readable

No new management screen, needs bars or permanent symbols over people's heads.

- Extend `describe` with short phrases such as *waiting for Odette*, *serving lunch*, *on a second lunch*, *covering for Nico*, *filming the fight*.
- Give a nearby ordinary resident one occasional line drawn from what just happened. Keep the repeated early greeting intact for the echo clue.
- Keep these lines out of fights, dialogue, rescue scenes, warnings and Argus's instructions. At most one incidental line near Iris every fifteen seconds.
- Recognise a routine by its gesture first. Text is there if Iris comes close.
- Make a real bench supply a seated pose when its position is suitable. Reserve it while occupied. Use a standing rest in the flat view or when no suitable bench exists.
- Use the existing talk and busy layers, with small hand targets for serving, receiving, eating and holding a phone. Reuse a few simple props and materials.
- A distant worker needs only a turn and a pause. No extra skeletal work for a person too far away to read.
- In the flat view, use facing, a small cup or phone shape, and the same descriptions. Preserve attack warnings.

The small wrong things should support the existing hunger, work, clock and echo clues (`src/story.js:36–67`). They award no extra clues and never move the story forward by themselves.

## 9. Data and Continue

Keep the following division of responsibility.

| Data | Lives on | Kept in checkpoint |
|---|---|---|
| Food, fun, social, tiredness, coins | Resident | Yes |
| Workplace, job, household | Original resident id and roster | Rebuild from the roster, save any changes |
| Family, couple, friendship, rivalry | Bounded pair records | Yes |
| Affection between tied residents | Existing `rel` map | Yes, both directions |
| Favours, missed meetings, knowing someone is gone | Pair record | Yes |
| Paid meal still in hand, recent meal cooldown | Resident | Yes |
| Time within the 480-second rhythm | Street | Yes |
| Paths, queues, occupied seats, poses, current actions | Live simulation | Rebuild |
| Witnesses, active panic, phone gestures, recent sightings and pursuit | Live simulation | Discard |
| Camp membership, roles, authored choices, silent lines | Existing story and camp systems | Keep their own rules |

Use an optional, versioned `street` section of the existing checkpoint. Compact rows keyed by resident slot are sufficient. Save remaining durations instead of absolute timestamps. Validate numbers, ids, tie kinds, limits and duplicate pairs on load.

Restore the roster and durable relationships against the original people. Reconcile freed and disconnected residents with the existing story restore before filling jobs and places. Never bind a relationship to a temporary stand-in id.

A fresh street starts at a safe point in the saved rhythm. Restore its phase with a schedule offset so fight clocks and temporary memories still start fresh.

Older checkpoints get a fresh street. A damaged street section loses only the street section. New Game starts everyone over.

**Save size matters.** `tests/story.smoke.mjs:46–51` currently requires the entire story checkpoint to be under 3,000 characters. `tests/checkpoint.test.mjs:38–45` checks a smaller fixture under 1,500. Aim for a street section under 1,500 characters with a full population. Measure the combined save alongside round 1. If the story limit needs to change, document the new data and the measured worst case, and keep a separate explicit limit for each addition.

## 10. Rules for the build

- The Matrix feel comes first. Keep the fighting, timing, camera, attack warnings, bullet time, hit pause, pursuit, possession and the Warden exactly as they are.
- An ordinary routine yields immediately to danger, Lethe, a script, Iris talking, waking or extraction. It never holds somebody in place against any of those.
- Respect `directed`, `inStep`, steering, `away`, stun, daze, the current attack and scripted orders. The arcade challenge and Mira's escort also need explicit protection.
- Check reservations against the current owner and action. Release them on interruption, timeout, replacement or disappearance. Several systems replace `a.act` directly.
- If an ordinary trip fails, give up its place and choose something nearby. A second failed attempt gets a longer cooldown.
- Nobody needs a new fighter, a new collision body or a new pathfinding system. The existing residents do the work.
- Keep the story's 30 identities, the internal ids, home and workplace references, the order vocabulary and the existing interaction controls.
- Use the current plain ES modules and three.js. No external services, dependencies, new model requests or required downloads.
- Use stable id-based choices for new preferences and pairings. Avoid consuming extra random numbers in the combat loop.
- All new writing is original. Let residents speak about the small thing that is bothering them. Let Iris draw the conclusion.

### Performance budget

| Item | Proposed limit |
|---|---|
| Thinking | Keep 0.25–0.45 world seconds per person, staggered. No additional town-wide thinking loop. |
| Needs | Four bounded numbers per person. Constant arithmetic. |
| Relationships | Three durable ties per ordinary resident. Direct id lookup. |
| Panic | Six local candidates per relevant thought, two hops, short expiry. No all-pairs contagion. |
| Workplaces | Nine small records. Three waiting customers per café. Occupancy checks on arrival and departure. |
| Routes | At most one additional routine path search per frame across the town. Defer optional trips. Never defer a combat or story route. |
| Rendering | At most two visible phone props per incident. Pool cups, forms and phones. No extra shadow pass, lights or high-resolution textures. |
| CPU | Target under 0.15 ms added at the 95th percentile per active frame on the reference desktop, under 0.4 ms on the low-quality test device. Measure separately from rendering. |
| Power | No new timers while paused or hidden. Aim for less than 3% extra main-thread busy time in the street and no measurable fight regression. |

Use the existing power harness (`tools/perf/power.mjs:1–9`) for matched before-and-after runs of street, fight, Hall, dialogue, pause and hidden scenes. Also measure a busy lunch and a panic at a crossing. Compare frame spacing, CPU, draw calls, shadows and triangles. Test at 60 and 30 fps.

These are acceptance targets. The local simulation sample is a starting point for comparison.

## 11. Tests

Add deterministic tests for the rules, then play the moments.

### People and places

- Hunger rises, meals cost three, eating never clears hunger, repeated meals respect the cooldown.
- Tiredness causes a healthy person to rest. Evening makes home attractive. A blocked plan cannot trap somebody.
- Work pays exactly once per completed task. Walking toward work, waiting and an interrupted task pay nothing.
- Every original ordinary resident has one valid job. Every workplace has staff. Check actual pedestrian routes and timeouts on the generated district.
- Café customers are served in order. No double charge, stealing a place, serving an absent customer or losing an already paid meal.
- Test a full queue, missing staff, Nico's rescue, a taken worker, a broken bench and the flat view.
- Iris can always reach the café interaction, her chair, Adrian, the office and the workshop.

### Relationships and crowds

- The two sisters and the couple share their intended homes. The friends meet. Rivals remain capable of working.
- Affection changes in the correct direction. A favour moves exactly three coins. No duplicate loans or self-pairing.
- A disagreement does not erase family. A friendly chat can still spread a real memory.
- A fleeing witness can start a second wave. A wall blocks visual imitation. Two hops stop it. A repeated alarm does not sustain itself.
- A witness can film only a visible fight. The phone goes down on flight, interruption or losing sight.
- Neither filming nor second-hand panic invents a report, heat or a new position on Lethe's board.
- The existing mass look interrupts the crowd cleanly. People slipping Lethe's hold still miss the beat.

### Story and saves

- Waking, extracting, disconnecting, resettling, borrowing a body and taking somebody back release all reservations.
- A stand-in looks familiar and inherits no personal promises. The original can return to the same ties.
- Save and Continue preserve the durable street, including an unpaid favour and an absent partner. No restored fight, queue, active panic or stale report.
- Test a previous-version checkpoint, missing street data, malformed values, unknown ids, duplicate ties and the maximum save size.
- Early repeated dialogue, the four-clue threshold, Cass, Nico, Ines and Tobiah, Bas, Elias, Mira, Adrian and the endings still work.
- Hunger off leaves the street convincing. The Hall's supplies and real-body rules remain independent.
- With model assistance off, unavailable or returning junk, the same seeded simulation gives the same outcome.
- Test Focus, hit pause, the stopped gap, dialogue, switching worlds, 30 fps and 60 fps.

Keep the existing suite at zero failures with `node --test --test-reporter=tap tests/`. Run `SEED=n node tests/story.smoke.mjs` for 1, 3, 7 and 11, each ending in `ok`. Include the checkpoint-resume smoke.

### The owner's play test

Stand outside the first café for a few minutes without pressing anything.

Can you tell who works there? Can you recognise a regular? Can you tell that two of the people know each other? Can you watch someone eat and come back hungry?

Start a fight nearby. Can you see the difference between somebody frightened, somebody curious and somebody telling Lethe? Can you still read every incoming blow?

Walk somebody out. Come back. Is there one small thing wrong with the afternoon that only somebody who knew them would notice?

If those answers are yes, the street is alive enough.

---

## Round 3, for reference

Lethe's politics in the city. Notices, a radio voice, neighbourhood alert levels, curfews, informers and public mood. By then there will be people with jobs, loyalties and ordinary places to be when those rules change.

---

*Audit scope — Source inspection and two local, in-memory checks only. No files changed, no network access, no browser or full test run. The roster, tuning values, performance targets and new dialogue are proposals for round 2.*
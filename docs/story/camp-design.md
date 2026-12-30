# The camp: a real society in the Hall (design, round 1 of 3)

Status: draft for the owner's approval. Builds on what exists in `src/hall.js`, `src/story.js` (raid, doubter),
the `role` field on freed residents (forager, lookout, fixer, fighter), the camp crate and Iris's `body`.

## The idea

The city is Lethe's imitation of life, where nothing runs out and nothing changes. The Hall is real life: things
run out, people get sick and people disagree. The camp is where waking someone has a cost and a meaning. It is the
quiet half of the game. It never interrupts a fight, and every camp event waits until Iris is in the Hall.

## 1. Time is real out here

- The Hall keeps a day count ("DAY 4 SINCE YOU WOKE"). One Hall day is about 8 minutes of play, counted while
  anyone is awake, and the lamp dims for night. The city's clock never moves, but this one does.
- Days drive consumption, recovery and the council (§5).

## 2. People, not counters

Every freed person becomes a camp member with:
- **Needs:** food (from the crate), warmth (the lamp, blankets), health.
  - People out of a cot after years are weak and recover over days.
  - Underfed people get sick.
- **Morale**, from 0 to 100. It rises with food, warmth, rescues and wins, and falls with hunger, deaths, raids and
  lost votes.
- **A skill.** These are the existing four (forager, lookout, fixer, fighter) plus **medic**, who treats the sick
  and Iris's real-body injuries. The six named sleepers get fixed skills that fit them:
  - Nico cooks, which makes rations go further.
  - Ines is a medic.
  - Bas is a fixer.
  - Elias is a fighter.
  - Mira is a lookout.
  - Cass is a forager.
- **A stance** (§4) that shifts with events and with what Iris says.
- **A visible routine:**
  - Foragers leave through the east door and come back with tins.
  - The lookout stands at the rail.
  - The medic kneels by the sick.
  - Everyone sleeps in a row at night and gathers at the lamp in the evening.
  - Camp talk comes from the camp's real state: hunger, the last vote, who left.

## 3. Supplies

- **Tins:** foragers bring them, and everyone eats one ration a day.
- **Blankets:** a fixer makes them from cot covers.
- **Medicine:** rare, found by foraging.
- **Rationing:** the council sets Full, Half or Quarter.
  - Lower rations make tins last longer.
  - They also cost health and morale.
  - They apply to Iris's body too.
- With hunger switched off in Settings (the existing `G.bodyOff`), food pressure is off and the society keeps the
  rest: morale, stances, votes.

## 4. Politics: three stances

Each person leans toward one stance. The leaning moves with events.

| Stance | Who leans that way at first | Wants | Pushes for |
|---|---|---|---|
| **Returners** | the frightened, the grieving (Ines at first) | to go back in; the afternoon was kinder | let people go back to their cots; stop waking people |
| **Breakers** | the angry (Elias) | everyone unplugged now, whatever it costs | risky raids, waking the weak, fighting the Drones |
| **Keepers** | Charon | slow, careful, nobody left behind | the current plan |

- The camp's balance shows as three small marks in the Hall HUD and in the camp panel.
- The balance colours the ending without locking it. Lethe's cabinet speech and the end screen speak to what the
  camp became. Breakers lean toward EVERYONE WOKE AT ONCE, and Keepers toward THE DOOR IS OPEN.

## 5. The council

At fixed points, a camp meeting is called at the lamp the next time Iris comes out:
- after the second rescue;
- after the fourth;
- before the Warden;
- whenever morale crashes.

**How a meeting works:** one issue, two or three named speakers argue, and Iris chooses or abstains. Choosing is a
locked scene in the existing dialogue style, never on a timer. Each outcome moves supplies, morale and stances, and
some outcomes start events. The first set of issues:
1. **Rations.** Full, Half or Quarter.
2. **The old man in row six.** He may not survive being woken. Wake him, or leave him asleep.
3. **Elias's raid.** Break into the Drones' charging bay: fewer Drones, but someone may be dragged back.
4. **Ines wants to go back in.** Let her, or talk her out. This is her truth-or-lie thread from the street,
   continued out here.
5. **Argus's console.** Use it harder for the street, which costs his slack, or keep it for the Hall's safety.

## 6. Consequences, the things that make it real

- **Hunger:** underfed people get sick, and sick people can't work. A medic can save them; without one, someone's
  line goes silent. The six named sleepers and Adrian never die, by the existing rule, but they can fall ill and stop
  working.
- **Going back in:** when morale is low and Returners lead, someone climbs back into their cot at night. Iris can
  find them and try to talk them out. If she can't, they're lost to the camp and their role goes with them.
- **A reckless act:** when Breakers lead, someone tries to unplug a sleeper by force. Iris has to get there in time,
  or that line goes silent.
- **An informer:** someone with a poor opinion of Iris and a Returner stance may tell Lethe, and then the next Drone
  raid comes sooner and stronger. This uses the existing impression memory.
- **Winning back trust:** rescues, keeping promises (Elias), sharing her own ration and sitting at the lamp all lift
  morale and bring people toward the Keepers.

## 7. The camp panel

- **Opening it:** C in the Hall (a pad button and a touch button too), and a page in Field notes.
- **Contents:** people, with name, skill, health, morale and stance; supplies; days left at the current ration; the
  next council.
- **Actions:** assign skills (Bas could forage instead of fix) and see who is sick.
- **Look:** the game's existing minimal style. Readable on a phone.

## 8. Rules for the build

- The Matrix feel comes first. Nothing here touches fights or bullet time, and no camp event fires during a fight or
  in the street.
- The camp ticks a few times a second at most, which is free next to the power budget (see
  `tools/perf/power.mjs`).
- All state goes in the checkpoint and survives Continue. Older saves start with a fresh camp at day 1.
- The camp lines are original writing in the story's voice. No Matrix names, lines or scenes.
- There are tests for every rule: consumption, rationing, recovery, stances, each council outcome, each consequence,
  saves and the hunger-off mode. Smokes stay green.

## Rounds after this one (for reference)

- **Round 2, a living street:** needs-driven residents (hunger, tiredness, money), jobs, lasting relationships and
  crowds that react.
- **Round 3, Lethe's politics in the city:** notices and a radio voice, an alert level per neighbourhood, curfews,
  informers and public mood.

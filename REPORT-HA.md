# Batch H · stream A — guidance and messages

Branch `uxA` (on `dodgeG`). Brief: `run9/briefs/uxA-guidance.md`. Items #7, #12, #13, #14 (Max's page) and #15 ("...")
were built on `uxA-hk`, #10 and #11 on `uxA-camp`, both merged here.

## Before / after (tools/ux)

`tools/ux/sim.mjs` is the audit's logger (the story smoke, logging every message that reaches the screen), now also
logging what a desktop window actually shows once the voices take turns (`S_*` lines). `tools/ux/metrics.mjs` counts.
Before = `dodgeG` base, after = `uxA` with both merges.

| | t7 before | t7 after | t2 before | t2 after | n7 before | n7 after |
|---|---|---|---|---|---|---|
| half-seconds with 4+ new messages on screen | 33 | 5 | 36 | 7 | 27 | 4 |
| seconds with 3+ voices on screen at once | 196 | 0 | 223 | 0 | 216 | 0 |
| teaching banners never on screen 4.5 s | 5 (FLYING KICK 1.0 s, PALM 2.4, STOP 0.8, CAR VAULT 3.1, A TOUCH 4.1) | 0 | 3 | 0 | 3 | 0 |
| "Another time, then." / "Out on your own" scolds | 4 | 0 | 4 | 0 | 0 | 0 |
| seconds the lesson card names someone other than the objective | 33 | 0 | 0 | 0 | 0 | 0 |
| seconds of the walls lesson before anyone is out | 58 | 0 | 58 | 0 | – | – |
| Max saying the same line again within 30 s | 4 | 0 | 2 | 1* | 0 | 0 |
| objective changes in step 4's first 10 s | 2 | 1 | 2 | 1 | 2 | 2 |
| street news rows, whole run | 15 | 8 | 11 | 5 | 17 | 7 |

t = `LESSONS=teach`, n = lessons off. *the repeat is an answer to a key press (always given).
"Max before his intro" stays 1–2 in the logger only because the smoke names him itself just before its own check of his
scripts' chatter.

## Per finding

1. **Banners overwrite teaching banners (HIGH)** — new `src/banners.js` (urgent / news / teach). Urgent takes the
   screen (a newer emergency over an older one too); news takes it from a lesson banner; a teaching banner pushed off
   unread (under 4.5 s) goes back to the front with its full 6 s; teaching banners wait out a defence; a banner drawn
   straight over ours (the gap) is caught and re-queued. persuade.js:291, 527, 772, 801 now call `banner()`;
   story.js:327 (`urgentArc` for arc.js's EVERYONE STOPS / RUN), 332, 340, 355 (rank, rank-2, acts: teach),
   ~1008 district (urgent). Rescue banners keep their own sound (`quiet`).
2. **Scold after praise (HIGH)** — lessons.js `end(L, how, quiet)` ~877: a lesson the story moved past ends without a
   word (stage change, ~980), and no "Another time" after a lesson's own closing word; together.out (L15) ~485 ends
   silently (`together.later` removed). story.js setStage(4) ~129 sends away any practice Watcher still out.
3. **Lessons fight the objective (HIGH)** — walls (L7) waits for `wallsDue()` lessons.js:131: first one out and Max met,
   or two out, or 150 s of step 4 (the lessons-off walls tip uses it too). Listen card (L8) follows `G.flowWho`
   lessons.js ~262, "again" only once talked to. Step 3 in Teach me: the objective IS the lesson step (`fightGoal`
   lessons.js:1192, story.js stage-3 loop and setStage(3) leave it to the lesson). The street's windup/late/hit tips stay
   quiet once Ruth's fight is resolved.
4. **New keys vanish (HIGH)** — `src/ui/newmoves.js`: each newly given key keeps a chip in the key list's old place
   (notices.js `controls`), max 3, newest first, gone after 3 uses or 180 s on screen, saved in `G.story.mv`; not
   counted during replays/Trials. The hack list shows whenever Max is on the line (instruments.js:380).
5. **Warden (HIGH)** — `wardenLine()` story.js:1056 sets step 5's objective each frame; Max's arrival line agrees
   (script/climax.js:9). `REPEAT_GAP = 25` in tick.js:54 (same words not again inside 25 s unless answering a press,
   `again`); trip offer gap 22→30, "Behind you!" gap 5→20; offers whose line was said lately are not made.
6. **Too many voices (HIGH)** — notices.js `takeTurns` on every screen (`turn.on = true`, was phones only); Max before
   Control (`turn.hush`); Max's split-second calls are not held behind a banner. His scripts' "Max: …" feed chatter
   waits until he has said who he is (weft_host.js `chatterHeld`). Step 4's objective is set once (story.js:131).
   Hack unlocks: one short line each, 4 s apart (uxA-hk, hacks.js `gainedLine`, `NEWS_GAP`).
7. **One word: doubt (MEDIUM)** — uxA-hk: Ruth's brief, the feed, floaters and cards say doubt; the put-back banner
   persuade.js:291 and Ruth's touch hint (script/lessons.js:255) too.
8. **Objective names target + place (MEDIUM)** — persuade.js `flow()` ~931-960: "Talk to Cass, at the café · 5 more
   asleep", kept on one person (`flowAim`, the one she talks to takes it), place looked up every 8 s (`placeWord`); a
   bystander takes the objective (and their doubt rows count as story news) only once she chose to talk to them.
9. **Feed (MEDIUM)** — state.js:64 `streetFeed`: nothing while defending, escorting, a banner or a talk; else one row in
   20 s; losses always.
10. **Camp ↔ City (MEDIUM)** — uxA-camp: Max relays camp news in the City (one line a minute at most, never in a
    fight/banner); one meeting per visit; meeting words computed when it plays.
11. **Trials announced (MEDIUM)** — uxA-camp: Ruth, once, after the second rescue (mastery.js `tellTrials`).
12. **Hack order (MEDIUM)** — uxA-hk: 1, then 2 and 3 at the first rescue, 4–6 at Max's meeting; reasons in plain words.
13. **Control branch (MEDIUM)** — uxA-hk: 12 s not 60; the second asking is three pages, none repeated.
14. **Heavy speeches (LOW)** — Max's meeting page split in two (uxA-hk). Ruth's tower and Hall speeches not touched.
15. **Flicker / "..." (LOW)** — story.js `doingWord` ~1043: turning to listen keeps what they were doing; the "..." row is
    gone (uxA-hk).

## New player-facing lines

- Card: "Talk to $who: {use}"
- Objective: "Talk to {name}, {at the café | at the arcade | by the workshop | by the offices | by the houses | in Clock
  Square | in the park | on the West Side…} · {n} more asleep"; "Bas is waiting at the arcade · {n} more asleep"
- Objective, step 5: "The Warden: dodge its big swing, then hit it while it recovers" / "It will not fall. Let it grab
  you, then {focus}" / "It kneels. Hold his hand: {use}"
- Max (arrival): "…My hold costs double on it. Dodge the big swing, hit it while it recovers. Do not trade blows."
- Banner: "Their doubt is down to 2 of 3. Talk to them again: one more doubt and they are ready."
- Ruth (touch hint): "Doubt three of three? Your hand on their shoulder. That is all."
- Chips: "{tick}  Max · new", "{FOCUS}  Focus · new", "{DODGE} then {STRIKE}  Flying kick · new", "{DODGE} into a wall
  Wall kick · new", "Hold {RUN} at a car  Car vault · new", "Hold {STRIKE}  Palm strike · new", "{STOP}  Stop · new",
  "{SHOOT}  Shoot · new", "{ask1}  Camera · new" … "{ask6}  Door out · new"
- uxA-hk and uxA-camp lines: see their sections in the handback (hack lines "New: {ask2} Open door", Ruth's doubt
  brief, Control's "He is still at the table, Iris. Your tea is still warm.", Max's two meeting pages, Max's camp relays,
  Ruth's Trials line "You are getting good. Want proof? My Trials are in your field notes, under Lessons: {help}.").

## Tests

New: `tests/uxA.test.mjs` (16), `tests/uxA-hk.test.mjs` (7), `tests/uxA-camp.test.mjs` (6). Updated on purpose:
touch.test (desktop takes turns), batchB-ui (Max before Control at the foot), batchE-story (a bystander once chosen),
batchE2-story (one street row in 20 s), rescues.test (new objective words), story.smoke (his scripts' chatter after he
is named), lessons.smoke (the walls wait stood in for with `step4Seconds`; a real Watcher turning up mid-lesson is sent
off in Teach me, as `quietStreet` does before each lesson), plus uxA-hk's and uxA-camp's.

## Doubts

- Desktop now takes turns like a phone: Control's flavour lines and the feed wait while Max or a banner speaks. Calmer,
  but some lines arrive later than before; worth a look in the browser.
- New-moves chips are drawn only where the key list was (keyboard/pad); phones already label their buttons.
- The walls lesson's 150 s fallback is a guess.
- The lessons smoke needed help against real Watchers turning up mid-lesson: the street's timing shifts with any change.
- Full suite on the final commit: 1197 tests, 1197 pass (the traffic soak and the nav-budget timing test had timed out
  earlier while the machine ran at a 100+ load average; they pass once it is quieter).
- Smokes on the final commit, all exit 0: SEED=7 and SEED=2 story, SEED=7 lessons, SOLIDS=1 SEED=3 lessons,
  TRAFFIC=1 SOLIDS=1 SEED=2 story, SEED=7 resume.

## Review fixes (after the stream review)

- M1 step 3: `story.js fightObjective` puts back the plain fight line once no lesson step stands (skip, ignore, the extra
  Watcher), after 1.5 s between parts; never while Ruth talks.
- M2 banners: Max's warnings (`tickSay urgent`, or ≤2 s) are drawn at the foot under a banner and never held
  (`turn.now`). The interact prompt stays on desktop under a banner. The next non-urgent banner waits up to
  `CHAIN_WAIT` = 6 s for a line the last banner held back (`line.held`).
- M3 the 25 s rule: lines with a key, `again` or `urgent` are exempt. Urgent now: "Behind you!", the Caller, the Big one,
  "It just put on…", "Seen again…", the countdown, "They are on you", "One of them is heading her way". Tab refusal: again.
- M4 lessons smoke: there is no per-frame help any more. A real Watcher is sent off only after a 30 s pause, and the
  walls wait is played out in real time. `tools/ux/stalls.mjs` measures unhelped pauses (seeds 1 2 3 7 11): one pause in
  five seeds (seed 7, the air lesson, 82 s); SOLIDS=1, none. Since they can be long, the card now says why it waits:
  "Deal with the Watcher on you first. The lesson waits."
- L5 the offer clock waits with its line. L6 a reload keeps: the chips' time (mv `a0.9`), whom she chose (`story.ch`), the
  camp news Max passed on (`camp.rl`) and teaching banners not yet read (`bq`). A save from before the chips shows no
  chips for moves she already had. `metVisit` is not saved: it resets anyway on leaving the Hall, and Continue starts
  outside it.
- L7 Max's first non-urgent line in step 4 says who he is ("Max here, on your line. …"), and `maxNamed` is set only
  when a line actually played.
- L8 "near Clock Square". L9 skipped: the Trials need lessons on (`trialWhyNot` → off). L10 news pushed off by an urgent
  banner comes back once (no chime); newer news may cut it short.
- reference.js: "marks" → "doubt".
- Tests: tests/uxA-review.test.mjs (11), 20/20. Full suite 1208/1208. All six smokes exit 0.

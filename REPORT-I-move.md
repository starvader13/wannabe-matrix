# REPORT-I-move: climbing on a held Space, a quiet run start, the Warden tip, pistol pacing, getting up near the Warden (2026-12-28)

Stream iMove of Batch I (A1, A16, A8, A9, A10 from the iAudit findings). Branch `iMove`, built on live 7c89b52.

## A1 (HIGH): a held Space climbs as well as Shift does
**Problem.** At rank 2 and up, a held Space into a building started with a dodge. The dodge hit the wall and set off the
wall kick (`player.js` dodge-into-wall rule). The climb only began after the kick and its landing, 1.5–1.6 s in. At
rank 1 the dodge ended blocked and the climb waited for the push, 0.45–0.53 s. Pad A and the touch Dodge button hold
Space, so they did the same.

**Change** (`src/player.js`):
- `underThreat(p)` (l.419). Counts as threat: a blow or bolt about to land (`threatened`), or a Watcher, the Warden or a
  resident fighting her, hunting her within `HUNT_NEAR` = 320 px.
- Each dodge now records `hold`: was it started by a press that is still down? (l.884 `fromPress`, set where the dodge
  is created.)
- Dodging into a building (l.968):
  - If the press is still held, she is not under threat and the stage is 3 or later, she waits at the wall
    (`dg.wall`) and does not kick off it.
  - Otherwise, at rank 2+, she wall kicks as before (`wallKick`, l.357, moved out unchanged).
- `wallHold` (l.370) settles the wait:
  - **Let go** (a tap): at rank 2+ it was the wall kick after all, so she kicks. At rank 1 the dodge ends against the wall.
  - **A threat turns up:** she kicks at once.
  - **Still held when the hold becomes a run** (`RUN_HOLD`), or after `WALL_WAIT` = 0.4 s: she climbs. The stamina and
    NO BREATH rule is the same as Shift's.
  - While waiting she takes the last step or two to the face. Before this, she stopped 8 px short and the climb gate
    never saw her against the wall.
- A tap into a wall in a calm moment (the L17 lesson) still kicks: on the press if the key is already up, otherwise on
  release.

**Measured** (wallprobe, climb start in seconds; gap 10/25/45 px, standing or running in at 140):

| | 10/0 | 10/140 | 25/0 | 25/140 | 45/0 | 45/140 |
|---|---|---|---|---|---|---|
| Shift, every rank (unchanged) | 0.33 | 0.15 | 0.53 | 0.28 | 0.52 | 0.40 |
| Space / pad A / touch Dodge, rank 1, before | 0.53 | 0.52 | 0.50 | 0.48 | 0.45 | 0.45 |
| same, rank 2–3, before (wall kick first) | 1.55 | 1.52 | 1.58 | 1.53 | 1.60 | 1.55 |
| same, every rank, **after** (no wall kick) | 0.20 | 0.20 | 0.20 | 0.20 | 0.20 | 0.20 |

## A16: a quiet run start, and the dodge after it is not lost
- **Sound.** `pressSound` (l.431) picks the sound for a Space press on the street with nobody after her: the new
  `'burst'` (`src/audio.js` l.215), the same cloth sound at half volume and no hiss. Late dodges, roof leaps, takeoffs
  and any press under threat keep the full dodge sound. I-frames are unchanged (harmless when nothing threatens her).
- **Cooldown.** `p.runStart` (l.672). Once a held press is plainly a run (`spaceRun()`), the 0.55 s dodge cooldown it
  started is cleared. So let go and press again, and the new dodge comes out on its press.
  - Before: a press 0.25 s after the run began sat in the 0.2 s buffer and was lost.
  - A tap followed straight by another tap still has its cooldown (unchanged).

## A8: one answer to the Warden's big swing
The tip now matches REPORT-HB M1, which measured that a dodge forward and through the swing does best:

- KO card (`src/fair.js:40`): "The big swing is wide: dodge in toward it, past its shoulder, then hit it while it recovers. Backing off keeps you in its reach."
- Max, as the Warden arrives (`src/script/climax.js:9`): "That is the Warden. Watchers tidy people. That thing files them. My hold costs double on it. When the big swing comes, dodge in past its shoulder and hit it while it recovers. Do not trade blows."
- Ruth, stage 5 (`src/story.js:522`): "It does not flinch. When the big swing comes, dodge in past its shoulder, then hit it while it recovers."
- Objective (`src/story.js:1089`): "The Warden: dodge in past its big swing, then hit it while it recovers"
- No lesson teaches the Warden's swing, so there was no lesson text to change. `tests/uxA.test.mjs` is updated to the new
  objective.

## A9: pistols
**Finding.** A late dodge on a bolt did not reliably beat it. Logged hits on a model that does read bolts showed the
perfect dodge firing (perfectT 1.7) and the same bolt landing 0.6 s later: the i-frames (0.34 s) had run out while the
dodge carried her along the bolt's line, and bullet time slows the bolt more than it slows her i-frames.

**Changes:**
- `src/guns.js` `slipBolts` (l.35): a late dodge marks every bolt that is closing in within 110 px as slipped, and a
  slipped bolt passes through her. `boltNear` ignores bolts she has already slipped. Called from the late-dodge branch
  (`player.js` l.929).
- `PISTOL = { aim: 0.8, gap: 2.5 }` (`guns.js` l.28):
  - The raised-pistol warning goes from 0.6 s to 0.8 s.
  - No pistol is raised at her within 2.5 s of the last bolt fired at her, from any shooter, and none while another is
    raised at her (`agents.js` l.1205 `otherAim`, l.1384). So at most one bolt every 3.3 s.
  - The aim line and the off-screen chevron read `PISTOL.aim` instead of a fixed 0.6 (`render.js:300`,
    `render3d.js:1641`, `ui/threats.js:17`; each a one-token change).
- `tools/fair`:
  - New option `read`: the model also dodges the bolts it sees, timed for 0.15 s before impact, with its usual reaction
    time and miss rate. Without it, as before, the models answer blows only and let every bolt land, so the share of
    damage from guns is partly a limit of the sim.
  - Four `read` rows added to `run.sh`.
  - `TW` can now tweak `guns.js` exports.
  - `resetBolts` runs between runs.

**Measured** (`tools/fair/run.sh`, N=16; columns are the share of damage from guns, then gun damage per fight):

| scenario | before | after |
|---|---|---|
| poor, 4 + 1 gun | 48% · 22.5 | 41% · 16.3 |
| average, 3 + 1 gun | 68% · 18.6 | 73% · 11.3 |
| good, 4 + 1 gun | 82% · 15.8 | 77% · 10.1 |
| poor, 3, pistols by roll | 37% · — | 20% · 3.4 |
| average, 3, pistols by roll | 36% · 3.4 | 16% · 1.1 |
| poor, 4 + gun, **read** | 44% · 16.3 | 38% · 10.7 |
| average, 3 + gun, **read** | 65% · 8.4 | 54% · 6.2 |
| good, 4 + gun, **read** | 63% · 4.5 | 48% · 2.8 |
| average, roll, **read** | 17% | 0% |

- Gun damage per fight is down 30–60% everywhere.
- The share stays high for average and good players facing a stand-off gunner because their melee damage is near zero
  (median total damage 7–16).
- Melee-only rows and Warden rows are identical to before, to the digit.
- The learning eval in `tests/fight.test.mjs` passes unchanged (it has no pistols).

## A10: getting up near the Warden
- `src/arc.js` `riseNearWarden` (l.234, `RISE = { r: 300, steps: 16 }`): when she is knocked down while the Warden is
  out, she comes to 300 px from it, on open pavement it can see, on the bearing nearest the café (her own door if there
  is no café). It tries 16 bearings at 300, 240 and 375 px.
- `src/story.js` `takenBack` (l.212–228) uses that spot for a knockout only.
- Nothing else changes: the strike still counts, the Warden keeps its health and stays after her, the people she woke
  still hide, and her health comes back full as before.
- A Drone, her body giving out, no Warden, a beaten Warden, or a Warden waiting out her practice all still send her to
  her doorstep.
- New feed line: "You were put back under, and came to down the street from the Warden. It is still waiting."

## Tests
- New: `tests/batchI-move.test.mjs` (9 tests) and `tests/batchI-rise.test.mjs` (3 tests). Both passed 20 runs out of 20.
  - A1: Space, pad and touch against Shift at ranks 1–3, three gaps, standing and running; tap-kick on press and on
    release; rank-1 tap; hunted and threat-arrives kicks; out of breath.
  - A16: the run start's cooldown is cleared for Space and pad; tap-tap keeps its cooldown; the sound choice.
  - A8: all four texts.
  - A9: a slipped bolt never lands, even slowed and after the i-frames end; an early press slips nothing; aim length
    and the gap between bolts.
  - A10: the spot, the café side, the doorstep cases.
- Changed on purpose: `tests/uxA.test.mjs` (the objective's new wording).
- Full suite: 1284 tests, 1284 pass, 0 fail, 0 cancelled (the 15-minute traffic soak included).
- Smokes all `ok`: `SEED=7` and `SEED=2 story.smoke` (THE DOOR IS OPEN, checkpoints read back), `SEED=7 lessons.smoke`, `SEED=7 resume.smoke`.

## Doubts
- A press with nobody after her is quiet whether it turns out to be a tap or a hold, because the sound has to play
  before the game can tell which it is. In a calm moment a tap dodge (the L17 wall lesson, for one) now has the quiet
  burst sound.
- From a standstill, Space now climbs sooner than Shift (0.20 s against 0.33–0.53 s): the wait at the wall counts as the
  push. If Shift should match, lower `CLIMB_IN.held`.
- Under threat, a fresh held Space into a wall is still the wall kick, as the brief asked. To climb away from a chase,
  run in already holding Space, or use Shift.
- A9: the sim's `read` model is my estimate of a player who watches bolts. Pacing (one bolt per 3.3 s) is a balance
  call, and so is the 0.8 s aim. Bolt damage (9) was not touched.
- Files outside the stream's area: `src/story.js` (the 2 Warden lines and the `takenBack` spot), `src/script/climax.js`
  (Max's line), `src/audio.js` (`burst`), `src/render.js`, `src/render3d.js` and `src/ui/threats.js` (one-token aim
  constant).

## Review fixes (same day)
- **HIGH 1, chained holds no longer give near-constant i-frames** (`player.js` `p.runStart` block). A held press that
  becomes a run clears the dodge cooldown only when she is not under threat, and then also sets `p.iframes = 0`: it
  was a run, not a dodge. Under threat the 0.55 s cooldown stays.
  - Frames without i-frames in the reviewer's chain probe (hold 13/14/16 frames, release 1, press again), Watcher close
    by, out of 569: before 2 / 1 / 4 (bullet time 96 / 0 / 64); after 100 / 216 / 164 (bullet time 318 / 311 / 357).
    Plain tap spam is 143.
  - With nobody about, the chain still runs nearly covered (23–174 open frames), but then there is nothing to dodge.
- **HIGH 2, a chaser no longer stops the climb.** The wall gate and `wallHold` use `threatened(p)` (a blow in its tell
  window, or a bolt within 78 px), not `underThreat`. Someone merely chasing her does not stop a held press from
  climbing. `underThreat` is now used only for the burst sound and the HIGH 1 guard.
  - Reviewer's chased probe (Watcher 280 px behind): before, rank 2–3 wall-kicked and then climbed at 1.58 s. After, it
    climbs at 0.27 s at every rank with no wall kick (Shift 0.45 s).
- **MEDIUM, finger and pad taps still kick.** `WALL_HOLD` = 0.27 s: the press must have been held that long, timed from
  the press, before the wait at the wall turns into a climb (a cap of `WALL_WAIT` 0.4 s at the wall still applies).
  Taps of 50, 120, 170 and 220 ms on Space, pad A and touch Dodge all wall-kick (tested), which covers L17.
  Space / pad / touch now climb at 0.27 s everywhere (was 0.20).
- **Shift from a standstill.** `CLIMB_IN.held` lowered from .26 to .18. It cannot go lower without breaking a rule:
  `traversal.test` pins "a tap of Shift (0.16 s) is not a climb". Shift climbs at 0.25 s from 10 px (was 0.33) and
  0.45 s from 25 px (was 0.53); the other cases are unchanged (0.15 / 0.28 / 0.52 / 0.40).
- **MEDIUM, getting up near the Warden only in its own fight** (`arc.js` `riseNearWarden`, `story.js` `takenBack`).
  - The Warden must be after her (`K.target === p`), and either within 600 px or the last to hit her. Otherwise she
    wakes on her doorstep.
  - The spot is the best pavement or plaza tile centre 220–420 px from the Warden: clear of every solid (`openAt` with
    all), at least 48 px from any car, and in the Warden's sight. Scored by bearing towards the café plus distance from
    300 px. No such tile means the doorstep.
  - Getting up: 1 s of i-frames, and the Warden lets go of its swing with `cool` of at least 1 s (`RISE.grace`).
- **slipBolts** is generous on purpose: a late dodge slips every bolt closing in within 110 px, not only the one that
  triggered it.
- Tests:
  - `batchI-move`: the "hunted" kick test is now a blow winding up; added "a mere chaser climbs" (ranks 1–3 × Space,
    pad, touch), taps of 50–220 ms kick, the chained-hold i-frame test with a Watcher close by, and no i-frames after a
    run start.
  - `batchI-rise`: the Warden's own fight, pavement and grace checks, a test for someone else's fight and a parked car.
  - 16 tests in the two files, 20 runs out of 20.
- tools/fair: identical to the numbers above (no sim scenario holds Space).
- Full suite after the fixes: 1288 tests, 1288 pass, 0 fail, 0 cancelled. Smokes: story SEED 7 and 2, lessons SEED 7 and resume SEED 7 all `ok`.

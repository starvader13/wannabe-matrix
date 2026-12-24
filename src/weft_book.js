// The book on Max's desk (names in src/names.js): starter scripts, the lesson ladder and the word list. Data only.
// Code ids keep the old words: weft, loom, thread.
import { Nm, poss } from './names.js';

export const STARTERS = [
`~ slot 1: keeps Iris standing
on hurt:
  if @iris.hp < 35 and @iris.hunted > 0: !hold 5 end
end
on watcher g: !say "one coming, " + g.dir end
every 5:
  if @iris.body < 30: !feed end
end
on raid: wait 14 !lamp 20 end
`,
`~ slot 2: Iris asks for my hacks by number, 1 to 6.
~ I always do the hack. This adds to it: n is its number.
on call n:
  if n = 1 and @iris.hunted > 0: !hold 3 end
  if n = 3 and @iris.hunted > 0: !blind 10 end
end
`,
];

// Ready scripts: whole scripts that can be run as they are. A phone has no room to write one, so its
// console offers these instead (src/console.js). `watch` scripts act by themselves; `calls` scripts add to her keys:
// she asks for hack n on the one list (src/hacks.js ORDER), Max always does it, and these add something to it.
// They use only the verbs Max starts with.
export const READY = [
  { id: 'stand', kind: 'watch', title: 'Keep her standing', does: `Freezes the ${Nm.watchers} when she is badly hurt and hunted, calls out each ${Nm.watcher} that comes, feeds her body, and puts the camp lamp out in a raid.`, src: STARTERS[0] },
  { id: 'quiet', kind: 'watch', title: 'Quiet watch', does: `Only calls out ${Nm.watchers} and feeds her body. Spends almost nothing, so the ${Nm.hackTime} is saved for what she asks for.`,
    src: `~ a quiet watch: warn her and feed her, nothing more
on watcher g: !say "one coming, " + g.dir end
every 5:
  if @iris.body < 30: !feed end
end
` },
  { id: 'guard', kind: 'watch', title: 'Hard hold', does: 'Steps in sooner and for longer: an eight second freeze as soon as she is under half health and hunted. Costly.',
    src: `~ a hard hold: step in early, and for longer
on hurt:
  if @iris.hp < 50 and @iris.hunted > 0: !hold 8 end
end
on raid: wait 14 !lamp 30 end
` },
  { id: 'calls', kind: 'calls', title: `${poss(Nm.max)} calls`, does: `With the camera (1), a short freeze if ${Nm.watchers} are on her; with the jam (3), a few seconds of static.`, src: STARTERS[1] },
  { id: 'fight', kind: 'calls', title: 'Calls for a fight', does: 'With the camera (1), a long freeze to finish a fight; with the jam (3), a short cheap one to break a wind-up.',
    src: `~ calls for a fight: a freeze with the camera and the jam
on call n:
  if n = 1: !hold 6 end
  if n = 3: !hold 3 end
end
` },
  { id: 'slip', kind: 'calls', title: 'Calls for slipping away', does: 'With the camera (1), her front door as a way out for a minute; with the open door (2), half a minute nobody can report her.',
    src: `~ calls for slipping away: a way out with the camera, static with the door
on call n:
  if n = 1: !door 60 end
  if n = 2: !blind 30 end
end
` },
];

// The call scripts as they shipped before the one hack list (2026-12-24), when her keys 1 2 3 were whatever slot 2
// said. A save still holding one of these word for word gets its new version (src/weft_host.js load): the player
// never wrote them. Anything the player wrote is left exactly as it is, and still runs (its lines now add to a hack).
// (The lean calls are gone: "the hacks and nothing added" is no script at all, so an old copy empties its slot.)
export const RETIRED = new Map([
  [`~ slot 2: Iris asks from inside with keys 1 2 3
on call n:
  if n = 1: !hold 6 end
  if n = 2: !blind 30 end
  if n = 3: !door 60 end
end
`, 'calls'],
  [`~ calls for a fight
on call n:
  if n = 1: !hold 10 end
  if n = 2: !hold 3 end
  if n = 3: !blind 20 end
end
`, 'fight'],
  [`~ calls for slipping away
on call n:
  if n = 1: !blind 60 end
  if n = 2: !door 90 end
  if n = 3: !hold 3 end
end
`, 'slip'],
  [`~ lean calls: less of each, for less
on call n:
  if n = 1: !hold 3 end
  if n = 2: !blind 12 end
  if n = 3: !door 30 end
end
`, 'lean'],
].map(([old, id]) => [old.trim(), id]));
// The starter as it shipped before the cast was renamed (the player had another name then) is the same text.
const unrenamed = t => t.trim().replace(/^~ slot 2: \w+ asks from inside with keys 1 2 3/, `~ slot 2: ${Nm.iris} asks from inside with keys 1 2 3`);
export const renewed = src => { const id = typeof src === 'string' ? RETIRED.get(unrenamed(src)) : null; return id === 'lean' ? '' : id ? READY.find(r => r.id === id).src : src; };

// A phone can't type the new verb into a script. Offer one use of each
// earned word, at exactly the point the editor lets Max use it.
const earned = [
  ['mark', `Ring each ${Nm.watcher}`, `Marks each arriving ${Nm.watcher} for eight seconds. Costs 2 ${Nm.hackTime}.`, 'on watcher g: !mark g end'],
  ['stun', 'Stop the pistols', `Stuns each armed ${Nm.watcher} on arrival. Costs 10 ${Nm.hackTime}.`, 'on watcher g: if g.armed: !stun g end end'],
  ['bait', 'Draw them off', `Turns new ${Nm.watchers} on Iris if they were after someone else. Costs 8 ${Nm.hackTime}.`, 'on watcher g: if not g.oniris: !bait g end end'],
  ['mend', 'Patch her up', `Gives Iris 20 health when a hit leaves her below 50. Costs 15 ${Nm.hackTime}.`, 'on hurt: if @iris.hp < 50: !mend @iris end end'],
  ['shed', 'Thin the crowd', `When Iris is hurt, sends away a wounded ${Nm.watcher} with 25 health or less. Costs 30 ${Nm.hackTime}.`, `on hurt:
  let g = ?watchers | where hp <= 25 | first
  if g: !shed g end
end`],
  ['calm', 'Lose the trail', `Every ten seconds, if Iris is 30 or more ${Nm.wanted}, brings it down by 30. Costs 12 ${Nm.hackTime}.`, 'every 10: if @iris.wanted >= 30: !calm end end'],
  ['stir', 'Plant a doubt', `Every ten seconds, reaches a nearby sleeper who has no doubts yet. Costs 25 ${Nm.hackTime}.`, `every 10:
  let s = ?sleepers | where doubt = 0 | near @iris 100 | nearest @iris | first
  if s: !stir s end
end`],
  ['stall', 'Buy time', `Delays each raid by ten seconds. Costs 15 ${Nm.hackTime}.`, 'on raid: !stall 10 end'],
  ['drag', 'Slow the patrol', `When a raid starts, slows the first Drone in the Hall for 20 seconds. Costs 10 ${Nm.hackTime}.`, `on raid:
  let d = ?drones | first
  if d: !drag d, 20 end
end`],
].map(([id, title, does, src]) => ({ id, title, does, src, kind: 'earned' }));
export const phoneThreads = unlocked => READY.concat(earned.filter(r => unlocked?.has(r.id)));

const of = (calls, verb) => calls.filter(c => c.verb === verb);
const bare = src => String(src || '').replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/~.*$/gm, '');
// the lesson is about a feature: a script that gets the result some other way has not learned it yet
const uses = (info, re) => re.test(bare(info && info.src));

/*
 A scenario is a small scripted world that practice() runs in an instant:
   wren      { hp, body, heat }                         Iris stands at 0, 0
   guards    [{ id, hp, maxHp, x, y, armed, onwren }]
   sleepers  [{ id, name, doubt, hold, x, y }]
   raid      seconds left on a raid that is already running
   dur       how long the practice runs, in seconds
   script    [{ t, wren: {..}, guard: { id: {..} }, emit: event, with: id | number }]
 goal(calls, info) gets every verb that went through, as { verb, args, t, raid }, and
 info.src. It returns true, or a short line saying what is still missing.
*/
export const LESSONS = [
  {
    id: 1, act: 1, title: 'One word, one number',
    teaches: ['!verb', 'numbers', '~ notes'],
    ask: `Hold them for three. A script is a list of orders, one per line. !hold freezes every ${Nm.watcher} for the number of seconds you give it. Change the number so they stay frozen for at least three seconds.`,
    starter:
`~ a line that starts with ~ is a note to yourself. The script skips it.
~ !hold n freezes every ${Nm.watcher} for n seconds (n is 1 to 10).
!hold 1
`,
    reward: '!mark', unlock: ['mark'],
    scenario: { wren: { hp: 80 }, guards: [{ id: 'g1', hp: 55, x: 120, y: 0, onwren: true }], dur: 2 },
    goal(calls) {
      const h = of(calls, 'hold');
      if (!h.length) return 'no !hold went through';
      return h.some(c => c.args[0] >= 3) ? true : `you held for ${h[0].args[0]}: hold for 3 or more`;
    },
  },
  {
    id: 2, act: 1, title: 'Only when it matters',
    teaches: ['on', 'if', '@iris.hp', 'reading an error'],
    ask: `Only when she is under 35. This script holds the ${Nm.watchers} every time Iris is hurt, which wastes ${Nm.hackTime}. First it will not run at all: read the error, it names the line where a block was opened and never closed with "end". Fix that, then put the hold inside an "if" so it only fires when @iris.hp is under 35.`,
    starter:
`on hurt:
  ~ this block runs each time Iris is hit
  ~ if @iris.hp < 35: ... end
  !hold 5
`,
    reward: '!stun', unlock: ['stun'],
    scenario: {
      wren: { hp: 80 }, guards: [{ id: 'g1', hp: 55, x: 60, y: 0, onwren: true }], dur: 4,
      script: [{ t: 0.5, emit: 'hurt' }, { t: 2, wren: { hp: 30 }, emit: 'hurt' }],
    },
    goal(calls, info) {
      const h = of(calls, 'hold');
      if (h.some(c => c.t < 2)) return 'you held while she was still at 80: check @iris.hp first';
      if (!h.length) return 'she dropped to 30 and nothing held them';
      if (!uses(info, /(?:^|\s)on\s+hurt\b/) || !uses(info, /(?:^|\s)if\b/)) return 'answer each hit: "on hurt:", and inside it "if @iris.hp < 35: ... end"';
      return h.length === 1 ? true : 'one hold is enough';
    },
  },
  {
    id: 3, act: 1, title: 'Look at what is coming',
    teaches: ['on watcher g', 'properties'],
    ask: `Stop the ones with pistols. "on watcher g" runs once for each new ${Nm.watcher}, and g is that ${Nm.watcher}. Ask it things with a dot: g.armed is yes when it carries a pistol. Three ${Nm.watchers} are about to arrive. Stun only the armed one.`,
    starter:
`on watcher g:
  ~ g.armed is yes or no. Try: if g.armed: ... end
  !stun g
end
`,
    reward: '!bait, !mend', unlock: ['bait', 'mend'],
    scenario: {
      wren: { hp: 80 }, dur: 3,
      guards: [
        { id: 'g1', hp: 55, x: 200, y: 0, armed: false, onwren: true },
        { id: 'g2', hp: 55, x: 0, y: 260, armed: true, onwren: true },
        { id: 'g3', hp: 55, x: -180, y: 0, armed: false, onwren: true },
      ],
      script: [{ t: 0.5, emit: 'watcher', with: 'g1' }, { t: 1, emit: 'watcher', with: 'g2' }, { t: 1.5, emit: 'watcher', with: 'g3' }],
    },
    goal(calls, info) {
      const s = of(calls, 'stun');
      if (!s.length) return `the armed ${Nm.watcher} was never stunned`;
      if (!uses(info, /(?:^|\s)on\s+(?:watcher|shade|guard)\b/)) return `meet each ${Nm.watcher} as it arrives: "on watcher g: ... end"`;
      if (s.some(c => !c.args[0] || !c.args[0].gun)) return `you stunned a ${Nm.watcher} with empty hands`;
      return s.length === 1 ? true : 'one stun, on the armed one';
    },
  },
  {
    id: 4, act: 2, title: 'Count them, pick one',
    teaches: ['each', 'where', '#', 'nearest'],
    ask: 'If three are on her, drop the weakest. ?watchers is a list. "| where oniris = yes" keeps the ones chasing Iris, and # counts a list. When Iris is hurt and three or more are on her, walk the list with "each" to find the one with the lowest hp, and !shed it. With fewer than three, do nothing.',
    starter:
`on hurt:
  let on_her = ?watchers | where oniris = yes
  ~ #on_her is how many there are
  let weak = on_her | first
  ~ each g in on_her: ... end   walks the list
  ~ inside it: if g.hp < weak.hp: let weak = g end
  !shed weak
end
`,
    reward: '!shed, !calm', unlock: ['shed', 'calm'],
    scenario: {
      wren: { hp: 60 }, dur: 4,
      guards: [
        { id: 'g1', hp: 26, maxHp: 55, x: 40, y: 0, onwren: true },
        { id: 'g2', hp: 50, maxHp: 55, x: 0, y: 70, onwren: true },
        { id: 'g3', hp: 14, maxHp: 55, x: -220, y: 0, onwren: false },
      ],
      script: [{ t: 0.5, emit: 'hurt' }, { t: 1.5, guard: { g3: { onwren: true } } }, { t: 2, emit: 'hurt' }],
    },
    goal(calls, info) {
      const s = of(calls, 'shed');
      if (s.some(c => c.t < 1.5)) return 'only two were on her and you shed one anyway';
      if (!s.length) return 'three were on her and none was shed';
      if (!uses(info, /(?:^|\s)on\s+hurt\b/)) return 'look again each time she is hurt: "on hurt: ... end"';
      if (!uses(info, /#|\|\s*count\b/)) return 'count the ones on her with # before you shed';
      if (s.some(c => c.args[0].id !== 'g3')) return 'that was not the weakest of them';
      return s.length === 1 ? true : 'one shed is enough';
    },
  },
  {
    id: 5, act: 2, title: 'Read what she cannot',
    teaches: ['.hold', 'text +', 'on call'],
    ask: 'Tell her what keeps the nearest one asleep. Every sleeper has a .hold: the thing that keeps them here. Iris cannot see it, you can. When she calls with key 1, find the sleeper nearest to her ("?sleepers | nearest @iris | first") and !say its name and its hold. + joins text together.',
    starter:
`on call n:
  let s = ?sleepers | first
  ~ that is the first on the list, not the nearest
  !say s.name + " is asleep"
end
`,
    reward: '!stir', unlock: ['stir'],
    scenario: {
      wren: { hp: 80 }, dur: 2,
      sleepers: [
        { id: 's1', name: 'Mara', doubt: 1, hold: 'comfort', x: 300, y: 40 },
        { id: 's2', name: 'Ines', doubt: 2, hold: 'pride', x: -60, y: 30 },
        { id: 's3', name: 'Tomas', doubt: 0, hold: 'fear', x: 150, y: -150 },
      ],
      script: [{ t: 0.5, emit: 'call', with: 1 }],
    },
    goal(calls, info) {
      const s = of(calls, 'say').map(c => String(c.args[0]));
      if (!s.length) return 'she called and you said nothing';
      if (!uses(info, /(?:^|\s)on\s+call\b/)) return 'answer her call: "on call n: ... end"';
      if (!uses(info, /\.hold\b/)) return 'read it from the sleeper: s.hold';
      if (s.some(t => t.includes('comfort') || t.includes('fear'))) return 'that is not the nearest sleeper';
      return s.some(t => t.includes('pride')) ? true : 'say the hold of the nearest sleeper (s.hold)';
    },
  },
  {
    id: 6, act: 3, title: 'Not yet. Now.',
    teaches: ['wait', 'while', 'let'],
    ask: 'Lamp out with 8s of raid left, not before. ?raid is the seconds until the Drone reaches the camp. The camp needs its light, so do not douse early: when a raid is called, keep checking with "while" and "wait" until ?raid is down to 8, then !lamp 20.',
    starter:
`on raid:
  let left = ?raid
  ~ while left > 8: wait 0.5  let left = ?raid end
  !lamp 20
end
`,
    reward: '!stall, !drag', unlock: ['stall', 'drag'],
    scenario: { wren: { hp: 80 }, raid: 14, dur: 12, script: [{ t: 0.2, emit: 'raid' }] },
    goal(calls, info) {
      const l = of(calls, 'lamp');
      if (!l.length) return 'the lamp was still lit when the Drone arrived';
      if (!uses(info, /(?:^|\s)on\s+raid\b/) || !uses(info, /\?raid\b/)) return 'start when the raid does ("on raid:") and keep reading ?raid';
      const at = l[0].raid;
      if (at > 9) return `too soon: the lamp went out with ${Math.round(at)}s left`;
      if (at < 6) return `too late: only ${Math.round(at)}s were left`;
      return true;
    },
  },
  {
    id: 7, act: 3, title: 'Say it once',
    teaches: ['rite', 'give', '&name'],
    ask: `One rite, used twice. A rite is a named routine: a piece of script you call with &name. Finish the rite below so it holds the ${Nm.watchers} for n seconds, but only when Iris is under 35 hp, and gives back yes or no. Then call that one rite from both places: when she is hurt, and when she calls with key 1. Write !hold only once.`,
    starter:
`rite cover n:
  ~ if @iris.hp >= 35: give no end
  !hold n
  give yes
end
on hurt:
  &cover 4
end
on call n:
  if n = 1:
    !hold 6
  end
end
`,
    reward: `${Nm.hackTime} up to 120`, unlock: [],
    scenario: {
      wren: { hp: 80 }, guards: [{ id: 'g1', hp: 55, x: 50, y: 0, onwren: true }], dur: 14,
      script: [{ t: 0.5, emit: 'hurt' }, { t: 2, wren: { hp: 30 }, emit: 'hurt' }, { t: 9, emit: 'call', with: 1 }],
    },
    goal(calls, info) {
      const h = of(calls, 'hold');
      if (h.some(c => c.t < 2)) return 'the rite held while she was still at 80';
      if (!h.some(c => c.t >= 2 && c.t < 9)) return 'nothing held them when she was hurt';
      if (!h.some(c => c.t >= 9)) return 'nothing held them when she called';
      const src = bare(info && info.src), names = [...src.matchAll(/(?:^|\s)rite\s+([a-z_][a-z0-9_]*)/g)].map(m => m[1]);
      if (!names.length) return 'there is no rite in this script';
      const used = n => (src.match(new RegExp('&' + n + '(?![a-z0-9_])', 'g')) || []).length;
      if (!names.some(n => used(n) >= 2)) return `call &${names[names.length - 1]} from both handlers`;
      return (src.match(/!hold(?![a-z0-9_])/g) || []).length === 1 ? true : 'write !hold once, inside the rite';
    },
  },
];

// One way through each lesson. The tests run these; the game never shows them.
export const SOLUTIONS = {
  1: `~ three seconds is enough to get clear
!hold 3
`,
  2: `on hurt:
  if @iris.hp < 35:
    !hold 5
  end
end
`,
  3: `on watcher g:
  if g.armed:
    !stun g
  end
end
`,
  4: `on hurt:
  let on_her = ?watchers | where oniris = yes
  if #on_her >= 3:
    let weak = on_her | first
    each g in on_her:
      if g.hp < weak.hp:
        let weak = g
      end
    end
    !shed weak
  end
end
`,
  5: `on call n:
  let s = ?sleepers | nearest @iris | first
  !say s.name + " holds on to " + s.hold
end
`,
  6: `on raid:
  let left = ?raid
  while left > 8:
    wait 0.5
    let left = ?raid
  end
  !lamp 20
end
`,
  7: `rite cover n:
  if @iris.hp >= 35:
    give no
  end
  !hold n
  give yes
end
on hurt:
  &cover 4
end
on call n:
  if n = 1:
    &cover 6
  end
end
`,
};

export const WORDS = {
  // keywords
  '~': 'the rest of the line is a note; the script skips it',
  'let': 'let x = 3 names a value; say it again to change it',
  'if': 'if test: ... end runs the block only when the test holds',
  'elif': 'inside an if: another test, tried when the ones before failed',
  'else': 'inside an if: the block for when no test held',
  'end': 'closes the block that the last open ":" started',
  'each': 'each g in list: ... end runs the block once per item',
  'in': 'part of each: each g in ?watchers',
  'while': 'while test: ... end repeats as long as the test holds',
  'on': 'on event x: ... end runs every time that event happens (top of a script only)',
  'every': 'every 5: ... end runs again every 5 seconds (0.5 at least)',
  'rite': 'rite name a b: ... end is a named routine you call with &name',
  'give': 'inside a rite: hand a value back and leave the rite',
  'wait': 'wait 2 pauses this run for 2 seconds; everything else carries on',
  'stop': 'ends this run of the block; the script keeps running',
  'cut': 'stops the whole script',
  'and': 'a and b holds when both hold',
  'or': 'a or b holds when either holds',
  'not': 'not a turns yes into no',
  'yes': 'truth',
  'no': 'not so; no, nil, 0, "" and [] all count as no',
  'nil': 'nothing at all',
  '&name': 'calls a rite: &cover 4, or (&cover 4) inside an expression',
  '#': '#list is how many items; #text is how many letters',
  '+': 'adds numbers; joins when either side is text',
  '= != < > <= >=': 'compare two values and give yes or no',
  '[ ]': '[1, 2, 3] makes a list',
  '|': 'passes a list through a filter: ?watchers | where hp < 20',
  'where': 'list | where hp < 20 keeps the items whose property passes',
  'near': 'list | near @iris 150 keeps the items within 150 of that thing',
  'nearest': 'list | nearest @iris sorts the list, closest to that thing first',
  'take': 'list | take 2 keeps the first 2',
  'first': 'list | first gives the first item, or nil',
  'count': 'list | count gives how many',
  // verbs
  '!say': `!say t puts a line from ${Nm.max} on Iris\'s feed (free, 2 a second)`,
  '!hold': `!hold n freezes every ${Nm.watcher} for n seconds, 1 to 10 (6 ${Nm.hackTime} a second, double near the Warden)`,
  '!blind': `!blind n stops stand-ins seeing Iris for n seconds, up to 60 (n/2 ${Nm.hackTime})`,
  '!door': `!door n holds an exit open at Iris\'s front door for n seconds, up to 90 (30 ${Nm.hackTime})`,
  '!feed': `!feed fetches a tin for Iris\'s body; it lands 12 seconds later (10 ${Nm.hackTime})`,
  '!lamp': `!lamp n puts the camp lamp out for n seconds, up to 30 (10 ${Nm.hackTime})`,
  '!mark': `!mark x rings a thing in the city on Iris\'s screen for 8 seconds (2 ${Nm.hackTime})`,
  '!stun': `!stun g stops one ${Nm.watcher} for 1.5 seconds and breaks its wind-up (10 ${Nm.hackTime})`,
  '!bait': `!bait g turns one ${Nm.watcher} onto Iris (8 ${Nm.hackTime})`,
  '!mend': `!mend x gives a woken resident 25 hp, or Iris 20 (15 ${Nm.hackTime})`,
  '!shed': `!shed g sends away one ${Nm.watcher} at half hp or less (30 ${Nm.hackTime})`,
  '!calm': `!calm makes Iris 30 less ${Nm.wanted} (12 ${Nm.hackTime})`,
  '!stir': `!stir s adds one doubt to a sleeper, up to 2, once each (25 ${Nm.hackTime})`,
  '!stall': `!stall n pushes a raid back n seconds, up to 20, once per raid (15 ${Nm.hackTime})`,
  '!knock': `!knock x asks the wall about x (free, but ${Nm.control} hears it); ?reply is the answer`,
  '!poke': `!poke 417 makes a deep call: three digits that change what someone is (12 ${Nm.hackTime} when it takes)`,
  '!spill': `!spill @iris lets one random power loose in someone awake, good or bad (12 ${Nm.hackTime})`,
  '!keep': '!keep 417 makes a working deep call permanent: one for each wall down',
  '!drop': '!drop 417 lets go of a kept call',
  '!drag': `!drag d, n slows one Drone to half speed for n seconds, up to 20 (10 ${Nm.hackTime})`,
  // things and queries
  '@iris': 'Iris: .hp .body .wanted .hunted',
  '@warden': 'the Warden, or nil when it is not here: .hp .dist .dir',
  '?watchers': `list of ${Nm.watchers}: .hp .dist .dir .armed .kind .held .oniris`,
  '?sleepers': 'list of sleepers: .name .doubt .hold .dist .dir',
  '?woken': 'list of woken residents still inside: .name .hp .steady .dist .dir',
  '?standins': 'list of stand-ins: .dist .dir',
  '?drones': 'list of Drones in the Hall: .dist .dir, measured from the console',
  '?stand': 'the resident being defended right now, or nil',
  '?wave': `${Nm.watchers} still to beat in this defence`,
  '?raid': 'seconds until the Drone reaches the camp, or nil when no raid',
  '?door': 'seconds the front-door exit stays open',
  '?hacktime': `${Nm.hackTime} you have left to spend`,
  '?curfew': `the street ${Nm.iris} is in: 0 ${Nm.calm.toLowerCase()}, 1 ${Nm.watched.toLowerCase()}, 2 under a ${Nm.curfew.toLowerCase()}`,
  '?tins': 'tins left in the crate and the lockers',
  '?freed': 'how many people are out',
  '?act': 'which act this is: 1, 2 or 3',
  '?time': 'seconds since the city started',
  '?exit': 'the way out, as a place: use with near, nearest and .dist',
  '?reply': 'what the wall said to the last knock',
  '?trace': `how close ${Nm.control} is to finding you, 0 to 100`,
  '?walls': 'how many walls are down',
  // properties
  '.hp': 'health',
  '.body': 'how fed Iris\'s real body is, 0 to 100',
  '.wanted': `how ${Nm.wanted} Iris is, 0 to 100`,
  '.hunted': `how many ${Nm.watchers} are after Iris`,
  '.dist': 'distance from Iris',
  '.dir': 'which way from Iris: "north", "east", "south" or "west"',
  '.armed': `yes when the ${Nm.watcher} carries a pistol`,
  '.kind': '"watcher", "caller" or "bulwark"',
  '.held': `yes while the ${Nm.watcher} is frozen or stunned`,
  '.oniris': `yes when the ${Nm.watcher} is after Iris`,
  '.name': 'what they are called',
  '.doubt': 'how far a sleeper is from waking, 0 to 3',
  '.hold': 'what keeps a sleeper asleep: "comfort", "fear", "someone" or "pride"',
  '.steady': 'yes once a woken resident has been defended',
  '.is': 'what sort of thing it is: "watcher", "sleeper", "woken" and so on',
  '.alive': 'yes while it is still there',
  // events
  'on watcher g': `a ${Nm.watcher} has arrived; g is that ${Nm.watcher}`,
  'on down g': `a ${Nm.watcher} was beaten`,
  'on wake r': 'a resident woke up',
  'on steady r': 'a defence was won; r will follow Iris',
  'on lost r': 'a resident was put back to sleep',
  'on out r': 'a resident got out',
  'on hurt': 'Iris was hit (once a second at most)',
  'on raid': 'a Drone has set off for the camp',
  'on call n': 'Iris asked for hack n (1 to 6, the numbers on your street feed); you do the hack, this adds to it',
};

// Pillar A: convince a sleeper, wake them, hold off the Watchers Control sends, walk them out.
//   convince  three ways a sleeper's doubt is won, shown on the conversation's card: words (the argument that answers
//             what holds them, which Iris reads in their greeting), proof (something wrong in the City, in their sight:
//             a sleeper with doubt walks with her to it) and trust (30). Street events add marks too.
//   wake      a channel beside them: a blow breaks it in the first half, past halfway it holds.
//   defend    Control sends Watchers. A Watcher's hands on them start a visible grab (ESC.grab seconds): hit it to
//             break the grip. Iris down for longer than ESC.koGrace and they are put back. Put back costs one mark.
//   walk out  steady, they follow; she can hold their hand (they keep her pace, she cannot fight), hide them by a
//             door, and, once she has met Max, he masks them from cameras, opens a door near them as a way out, or
//             pulls them both through a seam. From the second act Control holds the door: ESC.tower seconds in the ring.
import { G, feed, streetFeed, listen, emit, think } from './state.js';
import { PW, PH, plaza, places, parkSpots, lineClear, buildings, findPath, walkPx } from './world.js';
import { dist, pick, mulberry } from './util.js';
import { live } from './combat.js';
import { addRel, relOf, wake, lineFor, traitName, begin, extract, resettle, spawnGuard, hostFor, possess, order, FOLLOW } from './agents.js';
import { SLEEPERS, IDS, THINK, pagesOf, stillAsleep, freedSplit, freedWords } from './script/rescues.js';
import { CAMS } from './hacks.js';
import { sfx } from './audio.js';
import { voice } from './mind/talk.js';
import { TOO_DEEP, TOO_DEEP_IRIS, ARGUS_RADIO } from './script/spine.js';
import { Nm, Up, cap } from './names.js';
import { tickSay } from './tick.js';
import { resetAction } from './player.js';
import { receiptWhy, civicMenu, areaAt, areaName } from './civic.js';
import { banner } from './banners.js';

const HOLD = { greedy: 'comfort', timid: 'fear', kind: 'someone', 'hot-tempered': 'pride' };
const HOLDS = ['comfort', 'fear', 'someone', 'pride'];

/* ---------- the balance, in one place ---------- */
export const ESC = {
  shut: 20,              // seconds a sleeper stops listening once their patience runs out (small talk and coins still reach them)
  weak: 15,              // trust a gentler argument needs before it lands (below it: "nearly", and no patience lost)
  walkWith: 40,          // seconds a doubting sleeper walks with Iris to see something wrong
  grab: 3,               // seconds a Watcher needs its hands on a woken person to put them back
  koGrace: 6,            // seconds Iris can be down in a defend before they are put back
  backTo: 2,             // doubt left after being put back
  linger: 35, lingerLate: 25,   // seconds a woken person can stay inside before another Watcher is sent (the third act: faster)
  hide: 30, hideNear: 80, hideCd: 45, maskRate: 0.25,       // seconds hidden by a door, and how near a door they must be
  tower: 3, towerFrom: 2,       // from this act, seconds in the ring at the way out before they are out
  ruth: 260,             // Ruth speaks when they come this close to the tower
  pull: 400, pullFrom: 600,     // the seam pull: how far along the way out, and only this far from it
};
// What holds them, as Iris reads it, and the thought she has the first time she reads it.
const HOLD_NAME = { comfort: Nm.holdComfort, fear: Nm.holdFear, someone: Nm.holdSomeone, pride: Nm.holdPride };
export const holdName = h => HOLD_NAME[h] || h;
const READ = {
  comfort: `${cap(Nm.holdComfort)} has them. Nothing in their afternoon has ever cost them anything.`,
  fear: `${cap(Nm.holdFear)} has them. They keep to the lit side and call it safe.`,
  someone: `${cap(Nm.holdSomeone)} has them. They are waiting for someone who never comes round the corner.`,
  pride: `${cap(Nm.holdPride)} has them. They cannot have been fooled, so nothing can be wrong.`,
};
const NEARLY = ['Nearly. I do not know you well enough to hear that from you.', 'Maybe. Ask me again when I know you a little better.'];

// What a sleeper says when you walk up. Each one gives away what is keeping them here.
const TELL = {
  comfort: [
    'I had the almond cake again. Third time today, I think. It never runs out, and it is never any less good.',
    'My flat has a window seat now. I do not remember asking for one. I am hardly going to complain, am I?',
    'Why would anyone want more than this? Warm bread, a soft chair, nothing due on Monday.',
  ],
  fear: [
    'I keep to the lit side of the street. I could not tell you what is on the other side. I would rather not find out.',
    'You hear about people who went round asking questions. Well. You do not hear about them, exactly. That is rather the point.',
    'Could you keep your voice down? I do not know who is listening, and that is exactly why.',
  ],
  someone: [
    'I am meeting my sister at four. She is always a little late. I do not mind waiting for her.',
    'I could not go anywhere, even if I wanted to. Who would walk old Mrs Adeyo home? She only has me.',
    'He will be back from his shift any minute. I like to be standing right here when he comes round the corner.',
  ],
  pride: [
    'Best joiner in the district, three years running. Ask anyone. I earned every bit of this.',
    'I am nobody\'s fool. If something were wrong with this town, I would have been the first to spot it.',
    'People round here come to me for advice, you know. I have never once been wrong about a person.',
  ],
};

// What Iris can say, and what it shakes loose. One is offered per hold; only the one that fits this sleeper lands.
export const ARGS = {
  comfort: [
    ['When did the cake last cost you anything? Nothing free is ever yours.', 'It has never cost me anything. Not once. Why did that never bother me?'],
    ['You have eaten all day and you are still hungry. Check. I will wait.', '...I am. I am still hungry. I have been hungry for a long time, have I not?'],
    ['Nothing here ever runs out. So nobody is making it. Who is feeding you?', 'Nobody. I have never seen anyone bake it. It is simply there, every morning.'],
    ['It is comfortable the way a bed is, an hour after you should have got up.', 'Oh, do not. I know that feeling. I know exactly that feeling.'],
  ],
  fear: [
    ['What you are afraid of already has you. Out there you can at least see it.', 'It has me. Yes. And I have been calling that safe, have I not?'],
    ['I have been out. A cold hall, one lamp, people sharing tins. That is all.', 'A lamp and some tins. I had pictured so much worse than a lamp and some tins.'],
    ['You will not be alone for one step of it. I walk in front.', 'In front. You promise? All right. All right. Keep talking.'],
    ['Being frightened means part of you is awake. Sleepers are never scared.', 'I thought being scared meant I should stay put. You are telling me it means the opposite.'],
  ],
  someone: [
    ['What colour are their eyes? You wait every day. Tell me their eyes.', 'Their eyes. I... give me a moment. I know this. Why do I not know this?'],
    ['They are on the cot beside yours. You can only reach them from out there.', 'That close. And all this time I have been waving at a picture of them.'],
    ['Have they ever actually come round that corner? Or do you only ever wait?', 'Any minute now. It has been any minute now for... I do not know how long.'],
    ['Come out, and we come back in for them together. As I am doing now.', 'You came back in. For someone. Then it can be done. Then I could do it too.'],
  ],
  pride: [
    ['What did you make yesterday? Name one thing. You of all people would know.', 'Yesterday I... no. Wait. I will have it in a second. I always have it.'],
    ['Something is moving your hands for you, and letting you take the credit.', 'Nobody moves my hands. Nobody. ...Show me how I would even tell.'],
    ['You never lose here. When did you last beat anything that fought back?', 'Never lost. No. I took that for being good. It is not the same thing, is it?'],
    ['I am not saying you were fooled. I am saying only you could catch it.', 'Well. If anyone was going to catch it. Go on, then. What am I looking for?'],
  ],
};
// Which argument answers which greeting: TELL[hold][i] is answered best by ARGS[hold][LINK_IDX[hold][i]]. That is the
// strong line in the case menu; one other line for the same hold is the gentle one (it needs a little trust); the rest
// answer some other hold and miss. Reading what they just said is how Iris picks the right one.
const LINK_IDX = { comfort: [2, 0, 1], fear: [1, 0, 2], someone: [2, 3, 0], pride: [1, 3, 2] };
// The two of the six with no line of their own answer to one of the hold's: Mira's hush, Elias's pride.
const AUTH_LINK = { mira: 2, elias: 3 };
export const LINK = {};
for (const h in TELL) TELL[h].forEach((t, i) => { LINK[t] = ARGS[h][LINK_IDX[h][i]][0]; });
const MISS = {
  comfort: ['That is a grim way to talk to someone on a full stomach. I am fine. I am better than fine.', 'You have picked the wrong person for that speech. Everything I want is right here.'],
  fear: ['Easy to say, standing out in the open like that. And keep your voice down.', 'None of that makes it any safer, does it? You are not hearing me.'],
  someone: ['That is not it at all. I have someone to think of. I cannot simply go.', 'You talk as if I were here on my own. I am not.'],
  pride: ['Are you explaining my own life to me? I know exactly what I am doing.', 'I do not need looking after. Try that on somebody softer.'],
};
const SHUT = ['I think we are done. Lovely afternoon. Do go and enjoy it somewhere else.', 'No. Enough. I have somewhere to be, and it is not here with you.'];
const SHUT_HELLO = ['Not now. Please.', 'I said what I had to say.', 'Lovely afternoon. Goodbye.'];
const READY = [
  'I keep looking at the clock now. You did that. I cannot stop.',
  'Tell me it is real, out there. Say it once more and I will go.',
  'I am ready, I think. Do it before I talk myself out of it.',
];
const ODD = {
  clock: { note: 'the clock', line: 'Ten past four. It was ten past four when I sat down. It is always ten past four, is it not?' },
  edge: { note: 'the edge of town', line: 'I walked out that way once. Then I was walking back in. I never turned round. I never turned round.' },
  seam: { note: 'a seam', line: 'The wall has lines in it. Like a drawing of a wall. Do not let go of my sleeve.' },
  stutter: { note: 'the stutter', line: 'Everyone just... skipped. All of them, at once. And nobody looked up.' },
};

let wired = false, waveId = 0;

export const exitPoint = () => ({ x: plaza.tower.x - 80, y: plaza.tower.y });
// The ways out. r: for that walker only (Max's door out is for the one he opened it for).
export function exits(r = null) {
  const list = [exitPoint()];
  if (G.tempExit > 0 && G.player) list.push(G.player.home.door);       // the door Max is holding open
  if (G.exitDoor && (!r || !G.exitDoor.who || G.exitDoor.who === r)) list.push(G.exitDoor);     // a door out, for its walker
  return list;
}

const holdOf = a => HOLD[traitName(a)] || 'comfort';
// The six authored sleepers (src/script/rescues.js) and the story flags this file owns in G.story.
const auth = a => (a && a.authored && SLEEPERS[a.authored]) || null;
const story = () => (G.story ??= {});
// One limit, from what they are (an authored sleeper's own number) and whether they have come to trust Iris (once, for
// good: a.trusted), never from today's mood. The count shown is never over it ('patience 3/2' was trust won, then
// the mood dropping under 30 while the extra point stayed).
export const maxPatience = a => (auth(a)?.patience || 2) + (a.trusted ? 1 : 0);      // trust adds one, for the six named too
// How far doubt can go on its own. Elias will not wake for anything but Iris's word; Mira needs to hear Argus.
export function doubtCap(a) {
  if (a.authored === 'elias' && !story().eliasPromise) return 2;
  if (a.authored === 'mira' && !a.argusSpoke && !a.onCamera) return 1;
  return 3;
}
// What happens in the street can give one of the six a single mark at most: the rest is their own story.
const nudged = a => { if (!a.authored) return false; if (a.nudged) return true; a.nudged = true; return false; };
const inesAsks = a => a.authored === 'ines' && a.doubt >= 3 && story().inesLie == null;
// A camera close enough to Mira for Argus to speak through it.
export const cameraBy = a => CAMS.find(c => dist(c, a) < 140 && lineClear(c, a)) || null;
const atCafe = p => places.cafe.some(c => dist(c.door, p) < 140);
const sleeper = a => !!a && a.alive && !a.dying && !a.bot && !a.awake && !a.out;
const dots = (n, of) => `${Math.max(0, Math.min(of, n))}/${of}`;          // 'patience 2/3': plain numbers read at a glance
const float = (a, text) => G.floaters.push({ x: a.x, y: a.y, up: 34, owner: a, text, t: 0, life: 1.3 });
// Adrian stays out of reach until the Warden falls; after that, a lost stand or a raid never puts him back out of reach
const tooDeep = a => a.kin && !a.cracked && !a.loosened;

function ensure(a, i = 0) {
  if (!a || a.bot || a.doubt !== undefined) return a;
  const S = auth(a);
  a.doubt = S ? S.doubt : a.kin ? 0 : a.restless ? 2 : a.friend ? 1 : i % 2;
  a.hold = S ? S.hold : holdOf(a);
  a.marksDue = [];
  a.shutT = 0;
  a.argued = a.shown = a.stirred = a.steady = a.stay = a.touched = a.read = false;
  a.tried = new Set(); a.escort = 0; a.hidden = a.masked = 0; a.grab = null;
  a.trusted = !!G.player && relOf(a, G.player) >= 30 && a.authored !== 'elias';
  a.patience = maxPatience(a);
  a.fresh = wordOf(a).slice(1);              // how the first afternoon made them (the save leaves them out while they are)
  return a;
}

/* ---------- the save: where each sleeper stands ---------- */

// One short word per person still in the City whose convince state is not what a fresh street gives them, so a
// Continue picks every conversation up exactly where it was (src/checkpoint.js keeps it as `sl`):
//   slot (0-35, base 36) · doubt (0-3) · flags (three base-36 characters, FLAGS below, room for 15) · holds already tried (a
//   hex digit, one bit per HOLDS) · marks still to be spoken (0-7, one bit per mark 1-3) · patience (0-9) ·
//   seconds of not listening (0-20, base 36) · how they feel about Iris (two base-36 characters, rel + 100) ·
//   what holds them (an index into HOLDS: everyone else's traits are rolled afresh on each load).
// Nothing in the middle of happening is kept (a walk with her, a challenge, a defend): those start over, as fights do.
const FLAGS = ['argued', 'shown', 'read', 'trusted', 'nudged', 'argusSpoke', 'greeted', 'heardArgus', 'tobiahWorn', 'wiped', 'chose', 'cracked', 'drifted', 'stirred'];      // new ones only ever go on the end
export const SLEEPER_WORD = /^([0-9a-z])([0-3])([0-9a-z]{3})([0-9a-f])([0-7])([0-9])([0-9a-k])([0-9a-z]{2})([0-3])$/;
const slotOf = id => (/^r\d{1,2}$/.test(id) ? +id.slice(1) : -1);
const relWord = a => Math.max(0, Math.min(200, Math.floor(relOf(a, { id: 'player' })) + 100)).toString(36).padStart(2, '0');     // floored: never over a line it had not reached
function wordOf(a) {
  const i = slotOf(a.id);
  if (i < 0 || i > 35 || a.bot || a.out || a.doubt === undefined) return '';
  let bits = 0; FLAGS.forEach((f, k) => { if (a[f]) bits |= 1 << k; });
  let tried = 0; HOLDS.forEach((h, k) => { if (a.tried?.has(h)) tried |= 1 << k; });
  const cam = a.onCamera;                              // mid-way through Max's talk: as she was before it
  let due = 0; for (const k of (cam ? cam.due : a.marksDue) || []) if (k >= 1 && k <= 3) due |= 1 << (k - 1);
  const w = i.toString(36) + Math.max(0, Math.min(3, (cam ? cam.from : a.doubt) | 0)) + bits.toString(36).padStart(3, '0') + tried.toString(16) + due
    + Math.max(0, Math.min(9, a.patience | 0)) + Math.max(0, Math.min(20, Math.ceil(a.shutT || 0))).toString(36) + relWord(a) + Math.max(0, HOLDS.indexOf(a.hold));
  return w;
}
const sleeperWord = a => { const w = wordOf(a); return w && w.slice(1) !== a.fresh ? w : ''; };     // as the first afternoon made them: nothing to say
export function sleepersWord() { return G.residents.map(sleeperWord).filter(Boolean).join(' '); }
// Read a word back (null if it does not fit the pattern).
export function readSleeper(w) {
  const m = SLEEPER_WORD.exec(w);
  if (!m) return null;
  const bits = parseInt(m[3], 36), tried = parseInt(m[4], 16), due = +m[5];
  const flags = Object.fromEntries(FLAGS.map((f, k) => [f, !!(bits & (1 << k))]));
  return { slot: parseInt(m[1], 36), doubt: +m[2], flags, tried: HOLDS.filter((h, k) => tried & (1 << k)), marksDue: [1, 2, 3].filter(k => due & (1 << (k - 1))),
    patience: +m[6], shutT: parseInt(m[7], 36), rel: Math.max(-100, Math.min(100, parseInt(m[8], 36) - 100)), hold: HOLDS[+m[9]] };
}
// On a fresh city, after the freed are out again: everyone still in the City as they were. `word` undefined means a
// save from before this was kept: what its story flags prove is given back instead (oneShots).
export function sleepersBack(word) {
  for (const w of typeof word === 'string' ? word.split(' ') : []) {
    const s = readSleeper(w), a = s && G.byId.get('r' + s.slot);
    if (!a || a.kind !== 'resident' || a.bot || a.out) continue;
    ensure(a);
    Object.assign(a, s.flags);
    a.doubt = s.doubt; a.tried = new Set(s.tried); a.marksDue = s.marksDue; a.patience = s.patience; a.shutT = s.shutT;
    a.rel.set('player', s.rel);
    if (!a.authored && !a.kin && s.hold !== a.hold) {
      // Everyone else's traits were rolled again on this load: the one that shows what holds them leads again.
      a.hold = s.hold;
      const t = a.traits, k = { comfort: 'greedy', fear: 'timid', someone: 'kind', pride: 'temper' }[s.hold];
      t[k] = Math.max(t.kind, t.greedy, t.temper, t.timid) + 0.01;
    }
  }
  oneShots(word === undefined);
}
// A one-shot offer is never lost: where a story flag says it was taken, its mark is there. An older save kept the
// flags and not the sleepers, so the six come back as the flags prove they were: Elias with Iris's word (offered only
// at doubt 2, it made 3), Ines with her question answered (asked only at 3). With the sleepers saved, it is the
// same check, and only lifts someone the flags say cannot be lower.
function oneShots(old) {
  const S = story(), elias = G.residents.find(r => r.authored === 'elias' && !r.bot), ines = G.residents.find(r => r.authored === 'ines' && !r.bot);
  if (elias && sleeper(ensure(elias)) && S.eliasPromise === true && elias.doubt < 3 && (old || (elias.argued && elias.shown))) elias.doubt = 3;
  if (ines && sleeper(ensure(ines)) && S.inesLie != null && old && ines.doubt < 3) ines.doubt = 3;
}

export function pips(a) { return dots(Math.min(3, Math.max(0, (a && a.doubt) || 0)), 3); }     // 'doubt 2/3'

export function waveSize() { return Math.min(3, 1 + Math.floor(G.freed.length / 3)); }

export function initPersuade() {
  G.residents.forEach((a, i) => ensure(a, i));
  G.stand = null;
  if (wired) return;
  wired = true;
  listen('cracked', a => {
    if (a && a.kin) a.loosened = true;
    if (G.stage < 4) return;                 // doubt is a stage 4 idea: before that, nobody has heard of it
    ensure(a);
    if (!a || a.bot || a.doubt >= 3) return;
    if (a.authored) { addDoubt(a, 1, 'is shaken'); return; }        // the six are won with words, not a fright
    a.doubt = 3; a.shutT = 0;
    float(a, 'doubt 3/3'); sfx('pip');
  });
  listen('guardDown', u => {
    if (G.stage < 4) return;
    for (const r of G.residents) {
      if (r === u.host || !sleeper(r) || r.away || dist(r, u) > 260 || !lineClear(r, u) || nudged(r)) continue;
      addDoubt(r, 1, `saw a ${Nm.watcher} come apart`);
    }
  });
  listen('out', a => {
    if (G.stage < 4) return;
    // The first one out: Max calls. Meeting him is not in the way of anything; it gives him his escort hacks.
    if (G.freed.length === 1 && !story().metArgus) tickSay(ARGUS_RADIO, { dur: 9, log: true, intro: `I am ${Nm.max}, the voice in your ear. ` });
    const pool = G.residents.filter(r => r !== a && sleeper(r) && !r.away && !r.kin && ensure(r).doubt < 3).sort(() => Math.random() - 0.5).slice(0, 2);
    for (const r of pool) if (!nudged(r)) addDoubt(r, 1, `noticed ${a.name} is gone`);
  });
  listen('resettle', a => {
    ensure(a);
    if (!a || a.bot) return;
    // Put back costs one mark, and what was done for it: the case and the showing can be made again. Nobody sulks.
    a.doubt = ESC.backTo; a.argued = a.shown = false; a.shutT = 0; a.steady = a.stay = false;
    a.grab = null; a.hidden = a.masked = 0; a.outT = 0; a.pulled = false; a.ruthSaid = false; a.held = false;
    a.hideCd = 0; a.hides = 0; a.exitUsed = false; a.outWarned = false; a.stagger = 0;
    if (G.exitDoor?.who === a) G.exitDoor = null;
    if (G.player?.hand === a) dropHand();
    banner({ title: `${a.name.toUpperCase()} WAS PUT BACK TO SLEEP`, text: `Their doubt is down to ${ESC.backTo} of 3. Talk to them again: one more doubt and they are ready.`, kicker: `THE ${Up.watchers} GOT THROUGH`, quiet: true,
      how: true, holds: () => !a.steady && !a.follow && (a.doubt ?? 0) < 3 && a.alive !== false }, 'news');     // (while talking to them again is still the thing to do)
    if (G.stand && G.stand.who === a) endStand();
  });
}

export function addDoubt(a, n = 1, why = '') {
  ensure(a);
  const cap = doubtCap(a);
  if (!sleeper(a) || a.doubt >= cap || n <= 0) return false;
  const before = a.doubt;
  a.doubt = Math.min(cap, a.doubt + n);
  // One of the six says something at each mark: the next page of the conversation, now or the next time she talks.
  if (auth(a)) for (let k = before + 1; k <= a.doubt; k++) if (auth(a).marks?.[k]) (a.marksDue ??= []).push(k);
  float(a, `+${a.doubt - before} doubt`);
  sfx('pip');
  emit('doubt', a, a.doubt);                    // the lessons (src/lessons.js L8)
  if (a.doubt >= 3) feed(`${a.name}: doubt ${pips(a)}. They will wait for you to wake them.`, 'good');      // (one word for it: doubt)
  // (A bystander's doubt, someone she has not chosen to talk to, is the street's news: src/state.js streetFeed.)
  else if (why) (auth(a) || a.chosen ? feed : streetFeed)(`${a.name} ${why}. Doubt ${pips(a)}`);
  return true;
}

function checkTrust(a) {
  if (a.trusted || relOf(a, G.player) < 30 || a.authored === 'elias') return;      // trust does nothing for Elias
  a.trusted = true; a.patience = Math.min(maxPatience(a), a.patience + 1);
  addDoubt(a, 1, 'has started to trust you');
}

/* ---------- the conversation ---------- */

function say(speaker, pages, onEnd, sub = '') {
  G.dialog = { speaker, sub, pages, idx: 0, options: null, onEnd };
}

// Something nearby that Control cannot explain away. (G.seams are the passing glitches on screen; Max's seam is the
// one that stays.)
function oddity() {
  const p = G.player;
  if (G.stutter > 0) return ODD.stutter;
  if (dist(p, plaza.tower) < 320) return ODD.clock;
  for (const s of G.seams) {
    const dx = Math.max(s.x - p.x, 0, p.x - (s.x + s.w)), dy = Math.max(s.y - p.y, 0, p.y - (s.y + s.h));
    if (Math.hypot(dx, dy) < 200) return ODD.seam;
  }
  if (G.beat?.at && dist(p, G.beat.at) < 200) return ODD.seam;
  if (p.x < 200 || p.y < 200 || p.x > PW - 200 || p.y > PH - 200) return ODD.edge;
  return null;
}
export const oddityHere = () => !!oddity();
// Iris has brought someone she is walking with to the spot she was taking them to ('Walk with me').
export const atWalkTo = a => !!(a && a.escort > 0 && a.walkTo && G.player && dist(G.player, a.walkTo) < 220);
const walkToOdd = a => (atWalkTo(a) ? Object.values(ODD).find(o => o.note === a.walkTo.note) || ODD.edge : null);
const compass = (from, to) => {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  return Math.abs(a) < 0.79 ? 'east' : Math.abs(a) > 2.36 ? 'west' : a > 0 ? 'south' : 'north';
};
// The nearest place a sleeper could be shown something wrong: the clock, Max's seam, the edge of town.
// { x, y, note, m (metres), dir }
export function nearestOddity(from = G.player) {
  const list = [{ note: ODD.clock.note, x: plaza.tower.x, y: plaza.tower.y + 150 }];
  if (G.beat?.at) list.push({ note: ODD.seam.note, x: G.beat.at.x, y: G.beat.at.y });
  for (const e of [{ x: 120, y: from.y }, { x: PW - 120, y: from.y }, { x: from.x, y: 120 }, { x: from.x, y: PH - 120 }]) {
    if (walkPx(e.x, e.y)) list.push({ note: ODD.edge.note, x: e.x, y: e.y });
  }
  const best = list.reduce((b, o) => (!b || dist(o, from) < dist(b, from) ? o : b), null);
  return { ...best, m: Math.round(dist(best, from) / 32), dir: compass(from, best) };
}

// The conversation's card: the three ways in, which are done, and what each still needs.
function card(a) {
  const S = auth(a), rel = Math.max(0, Math.round(relOf(a, G.player)));
  const odd = a.shown ? null : oddity() || walkToOdd(a), far = a.shown || odd ? null : nearestOddity();
  const proof = a.shown ? 'seen' : a.authored === 'cass' ? 'the sky' : a.authored === 'bas' ? 'the arcade' : a.authored === 'mira' ? `${Nm.max}, by a camera`
    : odd ? odd.note + ' · here' : `${far.note} · ${far.m}m ${far.dir}`;
  return { doubt: Math.min(3, a.doubt | 0), slots: [
    { k: Up.words, done: !!a.argued, note: S?.noCase ? 'not for her' : a.read ? holdName(a.hold) : 'read them' },
    { k: Up.proof, done: !!a.shown, note: proof },
    { k: Up.trust, done: a.authored === 'elias' ? !!story().eliasPromise : !!a.trusted, note: a.authored === 'elias' ? 'your word' : a.trusted ? 'trusts you' : `${rel}/30` },
  ] };
}

// Woken and still inside (not yet walked out): each of them keeps to Iris. WAKE_MAX of them at once, and no more
// wakes until one is out (the play-test's street had a train of the woken behind her).
export const WAKE_MAX = 2;
// How far the wake prompt reaches for someone convinced (src/story.js talkReach), and how far the wake's channel holds
// (src/player.js breaks a channel whose anchor is further than its reach).
export const WAKE_REACH = 90;
export const wokenInside = () => G.residents.filter(r => r.dazed && live(r) && !r.out).length;
export function wakeBlock(a) {
  if (tooDeep(a)) return TOO_DEEP;
  if (a.doubt < 3) return 'needs doubt 3/3';
  if (inesAsks(a)) return 'she asked you something';
  if (G.stand) return `finish with ${G.stand.who.name} first`;
  const n = wokenInside();
  if (n >= WAKE_MAX) return `walk out the ${n} you woke first`;
  return '';
}

// The line under the name. With the card on screen (withCard) the doubt is on the card, so it is left off here.
function subFor(a, lead = '', withCard = false) {
  const S = auth(a), who = a.kin ? 'your father · ' : a.chose ? 'went back by choice · ' : S ? `${S.full} · ${S.who} · ` : '';
  const held = a.read && !a.kin ? ` · held by ${holdName(a.hold)}` : '';
  const pat = a.shutT > 0 ? `not listening ${Math.ceil(a.shutT)}s` : `patience ${dots(a.patience, maxPatience(a))}`;
  return `${lead}${who}asleep${withCard ? '' : ` · doubt ${pips(a)}`} · ${pat}${held}`;
}

// Iris reads what holds them: from the greeting for anyone, after a chat for one of the six (their own story first).
function readHold(a) {
  if (a.read || a.kin || a.chose || !READ[a.hold]) return;
  a.read = true;
  think(READ[a.hold], 6);
}

function shutOut(a) {
  a.patience = 0; a.shutT = ESC.shut;
  emit('shut', a);
  feed(`${a.name} has stopped listening for ${ESC.shut}s. Small talk and coins still reach them.`, 'warn');
  sfx('deny');
  // What the misses taught her: the holds it is not.
  const not = [...a.tried].map(h => `Not ${holdName(h)}.`).join(' ');
  if (not) think(`${not} Something else holds ${a.name}.`, 6);
  say(a.name, [pick(SHUT)], () => { if (sleeper(a) && live(a)) begin(a, 'wander'); }, `not listening · ${ESC.shut}s`);
}

// The four arguments Iris can make in this conversation: the strong one that answers what they just said (their own
// for one of the six), a gentler one for the same hold that needs a little trust (none for Elias), and two that answer
// some other hold. A miss is shown as one, then swapped for a fresh wrong line: crossing lines off solves nothing.
const seeded = id => { let h = 2166136261; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return mulberry(h >>> 0); };
const argOf = (h, x, kind) => ({ h, kind, text: x[0], reply: x[1] });
function freshWrong(a, conv) {
  const used = conv.used, pool = [];
  for (const h of HOLDS) if (h !== a.hold) for (const x of ARGS[h]) if (!used.has(x[0])) pool.push([h, x]);
  if (!pool.length) { for (const h of HOLDS) if (h !== a.hold) for (const x of ARGS[h]) if (![...conv.rows].some(r => r.text === x[0])) pool.push([h, x]); }
  const [h, x] = pool[Math.floor(conv.rng() * pool.length)];
  used.add(x[0]);
  return argOf(h, x, 'wrong');
}
function caseRows(a, conv) {
  if (conv.rows) {
    // A miss stays on screen once, marked; after that its row holds a fresh wrong line.
    conv.rows = conv.rows.map(r => (r.missed && r.seen ? freshWrong(a, conv) : r));
    for (const r of conv.rows) if (r.missed) r.seen = true;
    return conv.rows;
  }
  const S = auth(a), own = ARGS[a.hold], tell = TELL[a.hold]?.indexOf(conv.hello) ?? -1;
  conv.rng = seeded(a.id + ':' + tell); conv.used = new Set();
  const strong = S?.arg || own[tell >= 0 ? LINK_IDX[a.hold][tell] : AUTH_LINK[a.authored] ?? 0];
  const rows = [argOf(a.hold, strong, 'strong')];
  if (a.authored !== 'elias') { const rest = own.filter(x => x !== strong); rows.push(argOf(a.hold, rest[Math.floor(conv.rng() * rest.length)], 'gentle')); }
  for (const r of rows) conv.used.add(r.text);
  conv.rows = rows;
  while (rows.length < 4) rows.push(freshWrong(a, conv));
  rows.sort(() => conv.rng() - 0.5);
  return rows;
}
const weakOk = a => relOf(a, G.player) >= ESC.weak || a.trusted;

function caseMenu(a, conv, line) {
  const p = G.player, S = auth(a);
  const options = caseRows(a, conv).map(o => {
    const note = o.missed ? `missed · not ${holdName(o.h)}` : o.nearly ? (weakOk(a) ? 'gentler · they trust you now' : `nearly · needs trust ${ESC.weak}`) : '';
    return { label: o.text, disabled: !!o.missed, note, fn() {
      if (o.kind === 'strong' || (o.kind === 'gentle' && weakOk(a))) {
        a.argued = true;
        emit('argued', a, true);
        addDoubt(a, 1, 'heard you');
        sleeperMenu(a, conv, o.reply, 'that landed · ');
        return;
      }
      if (o.kind === 'gentle') { o.nearly = true; sfx('deny'); caseMenu(a, conv, pick(NEARLY)); return; }      // the right thing, too soon: no harm done
      o.missed = true; o.seen = false;
      a.tried.add(o.h);
      emit('argued', a, false, o.h);
      a.patience -= S ? (S.worse?.[o.h] ?? S.missCost ?? 1) : 1;           // Elias runs out twice as fast
      addRel(a, p, -4);
      if (a.patience <= 0) { shutOut(a); return; }
      sfx('deny');
      caseMenu(a, conv, pick(S?.miss || MISS[a.hold]));
    } };
  });
  options.push({ label: 'Say nothing yet', fn() { sleeperMenu(a, conv, conv.hello); } });
  // What they said stays on the page: it is what the right line answers. Their reaction to a miss is said over their
  // head instead (one of the six, who has only the one greeting, says it on the page).
  const keep = line && !S && TELL[a.hold]?.includes(conv.hello);
  if (keep) G.floaters.push({ x: a.x, y: a.y, up: 40, owner: a, text: line, t: 0, life: 3.2, key: 'reply' });
  G.dialog = { speaker: a.name, sub: subFor(a, line ? 'not that · ' : '', true), pages: [keep ? conv.hello : line || conv.hello], idx: 0, options, onEnd: null, card: card(a) };
  G.on.talkLesson?.(a, 'case', conv.rows);       // Ruth's lesson, on the card (src/lessons.js L8)
}

// The pages a conversation opens with: what was just said, then anything one of the six says at a mark just reached.
function opening(a, line, fallback = '') {
  const S = auth(a), pages = pagesOf(a.name, line);
  if (S && a.marksDue?.length) {
    for (const k of a.marksDue) if (!(k === 3 && a.authored === 'ines')) pages.push(...pagesOf(a.name, S.marks[k]));
    a.marksDue = [];
  }
  if (!pages.length && fallback && !inesAsks(a)) pages.push([a.name, fallback]);
  return pages;
}
function show(a, pages, options, sub, onEnd = null, withCard = false) {
  G.dialog = { speaker: a.name, speakers: pages.map(p => p[0]), sub, pages: pages.map(p => p[1]), idx: 0, options, onEnd, card: withCard ? card(a) : null };
}
// One of the six says something outside the menu (src/rescues.js): their line, then any mark it brought.
export function sayAs(a, line, lead = '') { ensure(a); show(a, opening(a, line), null, subFor(a, lead)); }

// Ines, at her third mark: the one question. Lethe remembers the answer, and so does the cabinet.
function inesQuestion(a, conv, pages) {
  const S = auth(a);
  pages.push(...pagesOf(a.name, S.marks[3]));
  const answer = lie => () => { story().inesLie = lie; sleeperMenu(a, conv, (lie ? S.lie : S.truth).lines, lie ? `${Nm.control} heard · ` : 'the truth · '); };
  show(a, pages, [
    { label: S.truth.label, note: 'what happened', fn: answer(false) },
    { label: S.lie.label, note: `what ${Nm.control} tells her`, fn: answer(true) },
  ], subFor(a, 'she asked you · '));
}

// Mira hears Argus through the camera's speaker. Each of his pages is a mark; the last one opens the menu again.
function miraCamera(a, conv) {
  const steps = auth(a).camera;
  // The whole talk counts, or none of it: until Max's last page, a checkpoint keeps her as she was before it (wordOf),
  // and a talk broken off is undone the next time Iris speaks to her (residentMenu). Only then is it spent.
  a.onCamera = { from: a.doubt, due: [...(a.marksDue || [])] }; a.escort = 0;
  let i = 0;
  const next = () => {
    const [who, text, mark] = steps[i++];
    if (mark) addDoubt(a, 1);
    if (i >= steps.length) { a.argusSpoke = true; a.onCamera = null; sleeperMenu(a, conv, [[who, text]], 'through the camera · '); return; }
    show(a, [[who, text]], null, subFor(a, 'through the camera · '), next);
  };
  next();
}

// Lethe lets Ines go: the lie it has told her for six years, told back. No Shades come for her.
function letGo(a) {
  wake(a);
  if (!a.dazed) return;
  a.letGo = a.steady = a.follow = true; a.stay = false; a.insideT = 0;
  banner({ title: `${a.name.toUpperCase()} IS AWAKE`, text: `${Nm.control} let her go. Walk ${a.name} to the clock tower.`, kicker: 'NOBODY CAME FOR HER', quiet: true, how: true, holds: () => !!a.follow && !a.out }, 'news');
  emit('steady', a);
}

function sleeperMenu(a, conv, line, lead = '') {
  const pages = opening(a, line, conv.hello);
  if (inesAsks(a)) { inesQuestion(a, conv, pages); return; }
  const p = G.player, S = auth(a), n = waveSize(), odd = oddity(), block = wakeBlock(a), rel = Math.max(0, Math.round(relOf(a, p)));
  const trust = a.authored === 'elias' ? 'trust will not move him' : a.trusted ? 'trusts you' : `trust ${rel}/30`;
  const capped = a.doubt >= doubtCap(a) && a.doubt < 3, coffee = a.authored === 'cass' && atCafe(p);
  // Not listening: small talk and coins still reach them; the case and the showing wait.
  const deaf = a.shutT > 0 ? `not listening ${Math.ceil(a.shutT)}s` : '';
  const options = [
    { label: 'Chat', disabled: conv.chatted, note: conv.chatted ? 'said enough for now' : a.authored === 'elias' ? trust : `+8 · ${trust}`, fn() {
      conv.chatted = true; addRel(a, p, 8); a.needs.social = 0; checkTrust(a);
      const more = (a.kin || a.chose) ? [lineFor(a)] : S ? S.chat : TELL[a.hold].filter(t => t !== conv.hello);
      const line = a.doubt >= 3 ? pick(READY) : pick(more);
      if (S) readHold(a);                    // one of the six: what holds them shows once they have talked a while
      sleeperMenu(a, conv, line);
      voice(a, a.doubt >= 3 ? 'ready to leave' : 'small talk', line);      // the written line stands unless a better one comes in a beat
    } },
    // Cass, at the café: the coffee Iris has owed her since the day it rained.
    { label: coffee ? 'Buy her a coffee · 2 coins' : 'Give 2 coins', disabled: p.coins < 2, note: p.coins < 2 ? 'you are short' : a.authored === 'elias' ? trust : `+${coffee ? 30 : 18} · ${trust}`, fn() {
      p.coins -= 2; a.money += 2; addRel(a, p, coffee ? 30 : 18); sfx('coin'); checkTrust(a);
      sleeperMenu(a, conv, coffee ? S.coffee : a.authored === 'elias' ? S.chat[0] : `How thoughtful. ${Nm.control} will note it down.`);
    } },
    { label: 'Make your case', disabled: a.argued || a.doubt >= 3 || !!S?.noCase || capped || !!deaf,
      note: a.doubt >= 3 ? 'doubt 3/3' : deaf || S?.noCase || (capped ? S.capNote : a.argued ? 'already landed' : `answer what they said · patience ${dots(a.patience, maxPatience(a))}`),
      fn() { caseMenu(a, conv, ''); } },
  ];
  if (a.authored === 'bas' && places.arcade.length) {
    // Bas's mark is the machine itself: a run at Lantern Run while he watches (src/rescues.js).
    options.push({ label: 'Challenge him at Lantern Run', disabled: a.shown || a.challenged || a.doubt >= 3 || capped || !!deaf,
      note: a.doubt >= 3 ? 'doubt 3/3' : a.shown ? 'already shown' : deaf || (a.challenged ? 'he is waiting at the arcade' : a.drifted ? 'he gave up waiting · ask again · 2 coins' : 'play while he watches · 2 coins'), fn() {
        a.challenged = true; a.drifted = false; a.basT = a.basIdle = 0;
        a.arcade = places.arcade.reduce((b, x) => (!b || dist(x.door, a) < dist(b.door, a) ? x : b), null);
        order(a, 'goto', a.arcade);
        show(a, pagesOf(a.name, S.challenge), null, subFor(a, 'challenged · '));
      } });
  } else {
    const sky = a.authored === 'cass', what = sky ? { note: 'the sky', line: S.sky } : odd || walkToOdd(a);     // it never rains in the City
    const far = what ? null : nearestOddity();
    options.push({ label: 'Point at it', disabled: a.shown || a.doubt >= 3 || !what || capped || !!deaf,
      note: a.doubt >= 3 ? 'doubt 3/3' : a.shown ? 'already shown' : deaf || (capped ? S.capNote : what ? what.note : `nothing here · ${far.note} ${far.m}m ${far.dir}`), fn() {
        a.shown = true; a.facing = Math.atan2(p.y - a.y, p.x - a.x); a.escort = 0;
        addDoubt(a, 1, 'saw it too');
        sleeperMenu(a, conv, what.line, 'they saw it · ');
      } });
    // Nothing odd here: someone with a little doubt will walk with her to see it.
    if (!what && !a.shown && !capped && a.doubt >= 1 && a.doubt < 3 && a.authored !== 'mira' && !a.kin && !a.chose) {
      options.push({ label: 'Walk with me', disabled: a.escort > 0 || !!deaf, note: deaf || (a.escort > 0 ? 'walking with you' : `${far.note} · ${far.m}m ${far.dir} · ${ESC.walkWith}s`), fn() {
        a.escort = ESC.walkWith; a.walkTo = { x: far.x, y: far.y, note: far.note }; a.seeIt = false;
        order(a, 'follow', p); if (a.act.type === 'follow') a.act.t = ESC.walkWith;
        feed(`${a.name} walks with you for ${ESC.walkWith}s. Bring them to ${far.note} and talk to them there.`, 'good');
        show(a, [[a.name, pick(WALK)]], null, subFor(a, 'walking with you · '));
      } });
    }
  }
  if (a.authored === 'mira' && !a.argusSpoke) {
    const cam = cameraBy(a), met = !!story().metArgus;
    options.push(cam ? { label: 'Stand her under the camera', disabled: !met, note: met ? `${Nm.max} is on the line` : `you have not met ${Nm.max} yet`, fn() { miraCamera(a, conv); } }
      : { label: 'Walk her to a camera', disabled: !met, note: met ? 'she follows you a little way' : `you have not met ${Nm.max} yet`, fn() {
        a.escort = 40; order(a, 'follow', p); a.act.t = 40;
        show(a, pagesOf(a.name, S.walk), null, subFor(a, 'walking with you · '));
      } });
  }
  if (a.authored === 'elias' && a.doubt === 2 && !story().eliasPromise) {
    options.push({ label: S.promise.label, note: 'he will hold you to it', fn() {
      story().eliasPromise = true; addDoubt(a, 1, 'took your word');
      sleeperMenu(a, conv, S.promise.lines, 'your word · ');
    } });
  }
  const free = a.authored === 'ines' && story().inesLie;
  options.push(
    { label: G.stage === 6 ? `Wake them · ${Nm.control} sends no one now` : free ? `Wake her · ${Nm.control} will send no one` : `Wake them · ${Nm.control} will send ${n} ${Nm.watcher}${n > 1 ? 's' : ''}`, disabled: !!block, note: block || (optional(a) ? 'optional · hold still beside them' : 'hold still beside them'), fn() {
      G.dialog = null;
      emit('wakeStart', a);                          // the lessons (src/lessons.js L9)
      // A blow in the first half breaks it off; past halfway it holds (src/player.js, firm).
      p.channel = { t: 0, total: a.cracked || G.rank >= 5 ? 0.35 : 1.4, label: 'Waking ' + a.name, anchor: a, reach: WAKE_REACH + 14, firm: true, done() {
        const no = !sleeper(a) || !live(a) ? `${a.name} can't be woken now` : G.stand ? `finish with ${G.stand.who.name} first` : wakeBlock(a);
        if (no) { float(a, 'NOT WOKEN'); feed(`${a.name} was not woken: ${no}.`, 'warn'); sfx('deny'); return; }
        a.cracked = false;
        if (free) letGo(a); else beginStand(a);
      } };
    } },
    { label: 'Walk away', fn() { G.dialog = null; } },
  );
  show(a, pages, options, subFor(a, lead, true), null, true);
  G.on.talkLesson?.(a, 'menu');                   // Ruth's lesson, on the card (src/lessons.js L8)
}
const WALK = ['All right. A little way. Not far.', 'Show me, then. I will walk with you.', 'Fine. But if it is nothing, I am going straight back.'];

// Before Iris knows what the town is, talking to people is just talking to people.
function earlyMenu(a) {
  const p = G.player;
  const able = a.doubt >= 2 || a.cracked;
  const early = G.stage < 2;
  const S = auth(a), who = S && !a.friend ? S.who : traitName(a);
  const sub = early ? (a.friend ? 'your oldest friend' : a.kin ? 'your father' : who) : a.chose ? 'went back by choice' : a.kin ? `your father · played by ${Nm.control} · very deep` : `${who} · played by ${Nm.control} · ${able ? 'restless: has noticed something' : 'deep asleep'}`;
  const options = [
    { label: 'Chat', fn() { addRel(a, p, 8); a.needs.social = 0; const line = G.stage < 2 && !a.friend && !a.kin ? (a.said2 = a.said2 || lineFor(a)) : lineFor(a); say(a.name, [line], null, sub); if (!a.friend && !a.kin) voice(a, 'small talk', line); } },
    { label: 'Give 2 coins', disabled: p.coins < 2, fn() { p.coins -= 2; a.money += 2; addRel(a, p, 18); sfx('coin'); say(a.name, [`How thoughtful. ${Nm.control} will note it down.`], null, sub); } },
    { label: 'Walk away', fn() { G.dialog = null; } },
  ];
  // Early on, everyone says exactly what they said last time. Word for word.
  const hello = early && !a.friend && !a.kin ? (a.said = a.said || lineFor(a)) : lineFor(a);       // Adrian has his three, in turn
  if (early) { if (a.friend && a.forgot) G.on.clue('friend'); else if (a.kin) G.on.clue('father'); else if (a.met && !a.friend) G.on.clue('echo'); a.met = true; }
  G.dialog = { speaker: a.name, sub, pages: [hello], idx: 0, options, onEnd: null };
}

// Near enough a door to tuck in out of sight.
export const hideSpot = a => buildings.some(b => dist(b.door, a) < ESC.hideNear);
function dazedMenu(a) {
  const p = G.player, inStand = !a.steady, held = p.hand === a;
  const sub = inStand ? `awake · keep the ${Nm.watchers} off them` : held ? 'steady · holding your hand' : a.hidden > 0 ? `steady · hidden ${Math.ceil(a.hidden)}s` : a.stay ? 'steady · waiting here' : 'steady · following you';
  const tell = { label: 'Tell them what this place is', fn() { const line = 'A game? Then... where am I really? Do not leave me here.'; say(a.name, [line], null, sub); voice(a, 'just told the town is not real', line); } };
  const leave = { label: 'Walk away', fn() { G.dialog = null; } };
  const hand = held ? { label: 'Let go of their hand', note: 'your hands are free', fn() { dropHand(); G.dialog = null; } }
    : { label: a.kin ? 'Take his hand' : 'Hold their hand', note: 'they keep your pace · you cannot fight', disabled: !canHold(a), fn() { G.dialog = null; takeHand(a); } };
  const hide = { label: 'Hide here', disabled: a.hidden > 0 || a.hideCd > 0 || !hideSpot(a), note: a.hidden > 0 ? `hidden ${Math.ceil(a.hidden)}s` : a.hideCd > 0 ? `too soon · ${Math.ceil(a.hideCd)}s` : !hideSpot(a) ? 'no doorway near' : a.hides ? `again · ${Nm.control} counts at full speed` : `in a doorway, out of sight · ${ESC.hide}s`, fn() { G.dialog = null; hideHere(a); } };
  const options = inStand ? [tell, leave] : [
    hand,
    a.stay || a.hidden > 0 ? { label: 'Come with me', note: 'they follow again', fn() { if (a.hidden > 0) a.hideCd = ESC.hideCd; a.stay = false; a.hidden = 0; G.dialog = null; feed(`${a.name} is with you again.`, 'good'); } }
      : { label: 'Stay here', note: 'they wait on this spot', fn() { a.stay = true; dropHand(); G.dialog = null; feed(`${a.name} will wait here. ${Nm.control} still knows where they are.`, 'warn'); } },
    hide, tell, leave,
  ];
  const hello = inStand ? lineFor(a) : pick(['I am here. I am right behind you. Do not walk too fast.', 'Which way? Just say which way.', `It is so loud without ${Nm.control}. Keep talking, would you?`]);
  G.dialog = { speaker: a.name, sub, pages: [hello], idx: 0, options, onEnd: null };
  G.on.talkLesson?.(a, 'dazed');                  // Ruth's walk home: the hand, or the doorway (src/lessons.js L10)
}

export function residentMenu(a) {
  const p = G.player;
  if (a.bot) { const line = lineFor(a); say(a.name, [line], null, 'stand-in · there is no one in there'); voice(a, `a stand-in made by ${Nm.control}, hollow`, line); return; }
  ensure(a);
  if (a.onCamera) { a.doubt = a.onCamera.from; a.marksDue = a.onCamera.due; a.onCamera = null; }       // Max's talk was broken off
  if (a.dazed) { dazedMenu(a); return; }
  a.act = { type: 'listen', other: p, t: 4, age: 0 }; a.path = null;      // a walk with Iris goes on after the talk
  if (G.stage < 4) { earlyMenu(a); return; }
  a.chosen = true; if (!a.kin) aimAt(a);           // she chose them: the objective follows (flow)
  { const ch = story().ch = Array.isArray(story().ch) ? story().ch : []; if (!ch.includes(a.id) && /^r\d{1,3}$/.test(a.id)) { ch.push(a.id); if (ch.length > 40) ch.shift(); } }   // (kept in the save)
  emit('talk', a);                                 // the first conversation is a lesson (src/lessons.js L8)
  a.hold = a.hold || holdOf(a);
  if (a.patience <= 0 && !(a.shutT > 0)) a.patience = maxPatience(a);
  const S = auth(a);
  const hello = a.shutT > 0 ? pick(SHUT_HELLO) : a.kin || a.chose ? lineFor(a) : a.doubt >= 3 ? pick(READY) : S ? S.hello : pick(TELL[a.hold]);
  let open = hello;
  if (S && !(a.shutT > 0)) {
    // Marks that landed while Iris was away speak first. The first time, Iris has a thought of her own.
    if (a.marksDue?.length) open = [];
    else if (!a.greeted) { a.greeted = true; open = S.think ? [hello, [THINK, S.think]] : hello; }
    if (a.authored === 'mira' && story().metArgus && !a.heardArgus && !a.argusSpoke) { a.heardArgus = true; open = [...pagesOf(a.name, open), [Nm.max, S.before]]; }
  }
  if (tooDeep(a)) think(TOO_DEEP_IRIS, 6);
  else if (!S) readHold(a);                // anyone else gives it away in their greeting
  const conv = { hello, chatted: false };
  // Control's notice is about them (src/civic.js): named on it, the one who named someone, or out of work for the day.
  if (!(a.shutT > 0) && civicMenu(a, () => sleeperMenu(a, conv, open), traitName(a))) return;
  // Control paid them for telling it about her (src/civic.js): the first time she asks, they say why.
  const why = a.shutT > 0 ? null : receiptWhy(a, traitName(a));
  if (why) open = [...why, ...pagesOf(a.name, open)];
  sleeperMenu(a, conv, open);
}

/* ---------- walking out: Iris's own help ---------- */

// Holding a hand: they keep her pace (src/agents.js dazed), she keeps to a jog and cannot fight, climb or dodge with
// it. Anything like that lets go (handCheck), as does a cut (src/player.js settleAction).
export const canHold = a => { const p = G.player; return !!a && a.dazed && a.steady && live(a) && !!p && !p.roof && !p.climb && !(p.ko > 0) && dist(p, a) < 70; };
export function takeHand(a) {
  if (!canHold(a)) return false;
  const p = G.player;
  if (a.hidden > 0) a.hideCd = ESC.hideCd;          // out of the doorway by the hand: the same wait as any other way out
  p.hand = a; p.handPace = FOLLOW.hand; a.stay = false; a.follow = true; a.hidden = 0; a.lostT = 0;
  float(a, 'HOLDING HANDS'); sfx('ui');
  emit('hand', a);
  feed(`You have ${a.name} by the hand. They keep your pace; you cannot fight until you let go.`, 'good');
  return true;
}
export function dropHand(why = '') {
  const p = G.player, a = p?.hand;
  if (!a) return;
  p.hand = null;
  if (why) float(a, why);
}
function handCheck() {
  const p = G.player, a = p?.hand;
  if (!a) return;
  if (!live(a) || !a.dazed || a.out || G.realm !== 'sim' || p.away) { dropHand(); return; }
  // (A light bump into a wall only turns her shoulder: the hands hold. Knocked off her feet, they part.)
  if (p.ko > 0 || p.stun > 0 || (p.reaction && !(p.reaction.wall && !p.reaction.fall)) || p.auto) { dropHand('LET GO'); return; }
  if (p.atk.phase !== 'idle' || p.dodge || p.climb || p.roof || p.vault || p.channel || dist(p, a) > 70) dropHand('LET GO');
}
// Into a doorway for ESC.hide seconds. Out again, they cannot hide for ESC.hideCd seconds, and a second hide in the
// same walk out does not slow Control's count. Watchers already on their way go to the doorway and search it.
// Iris knocked out and sent home (src/story.js takenBack): everyone she had woken and not yet walked out ducks into the
// nearest doorway for ESC.hide seconds, as if told to hide, instead of being put back to sleep with all she had argued
// and shown them gone. Out again, they wait there for her. Returns their names.
export function hideOnKO() {
  const names = [];
  endStand();                                       // no wave goes on coming for someone hidden while she is away
  for (const r of G.residents) {
    if (!live(r) || !r.dazed || r.out) continue;
    if (r.grab) { if (r.grab.u && r.grab.u.grabbing === r) r.grab.u.grabbing = null; r.grab = null; }
    if (G.player?.hand === r) dropHand();
    let door = null, bd = Infinity;
    for (const b of buildings) { const d = dist(b.door, r); if (d < bd) { bd = d; door = b.door; } }
    if (door) { r.x = door.x; r.y = door.y; }
    r.path = null; r.kx = r.ky = 0; r.stun = 0; r.reaction = null;
    r.steady = true; r.stay = true; r.lostT = 0; r.hidden = ESC.hide; r.hideCd = 0;
    for (const u of G.ushers) if (u.target === r) u.leaving = true;
    names.push(r.name);
  }
  return names;
}
export function hideHere(a) {
  if (!a?.dazed || !a.steady || !hideSpot(a) || a.hideCd > 0 || a.hidden > 0) return false;
  if (G.player?.hand === a) dropHand();
  a.hidden = ESC.hide; a.stay = true; a.lostT = 0; a.hides = (a.hides || 0) + 1;
  for (const u of G.ushers) if (u.target === a && !u.leaving) u.searchAt = { x: a.x, y: a.y };
  feed(a.hides > 1 ? `${a.name} tucks into a doorway again. ${Nm.control} keeps counting at full speed now.`
    : `${a.name} tucks into a doorway, out of sight for ${ESC.hide}s. ${Nm.control} keeps counting, slower.`, 'good');
  float(a, 'HIDDEN'); sfx('ui');
  emit('hide', a);
  return true;
}

// Max opens a seam beside them and pulls them, and Iris, most of a street nearer the way out. Once per walk out.
export function seamPull(a) {
  const p = G.player, ex = exitPoint();
  if (!a?.dazed || !a.steady || a.pulled || a.grab || dist(a, ex) < ESC.pullFrom || dist(a, p) > 150) return false;
  const path = findPath(a.x, a.y, ex.x, ex.y);
  if (!path || !path.length) return false;
  let left = ESC.pull, at = { x: a.x, y: a.y };
  for (const n of path) {
    const d = dist(at, n);
    if (d >= left) { at = { x: at.x + (n.x - at.x) * left / d, y: at.y + (n.y - at.y) * left / d }; left = 0; break; }
    left -= d; at = { x: n.x, y: n.y };
  }
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 8, t: 0, life: 0.6, color: '#ffd27a', owner: a });
  a.pulled = true; a.x = at.x; a.y = at.y; a.path = null; a.kx = a.ky = 0; a.lostT = 0; a.hidden = 0; a.stay = false; a.follow = true;
  if (G.realm === 'sim' && !p.away) { const h = p.hand; resetAction(p, true); p.hand = h; p.x = at.x + 18; p.y = at.y; p.kx = p.ky = 0; p.path = null; }
  // Anything after them has to find them again.
  for (const u of G.ushers) if (u.target === a && !u.leaving && dist(u, a) > 120) u.leaving = true;
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 8, t: 0, life: 0.7, color: '#ffd27a', owner: a });
  G.stutter = Math.max(G.stutter, 0.45); sfx('glitch');
  emit('pulled', a);
  return true;
}

/* ---------- the stand ---------- */

function endStand() {
  const s = G.stand;
  G.stand = null;
  if (!s) return;
  for (const u of G.ushers) if (u.wave === s.id && u.target === s.who) u.leaving = true;
}

export function beginStand(a) {
  ensure(a);
  wake(a);
  if (!a.dazed) return;
  a.hp = a.maxHp;
  if (G.stage === 6) return;                 // Lethe has let go: no wave comes, and they are steady at once
  const n = waveSize();
  const k = G.act === 2 && n >= 2 ? (G.bigWaves2 = (G.bigWaves2 || 0) + 1) - 1 : 0;      // (src/persuade.js bulwarkFirst)
  G.stand = { id: 'w' + (++waveId), who: a, phase: 'warn', t: 4, n, spawned: 0, plain: false, k };
  banner({ title: `${Up.control} HEARD · ${n} ${Nm.watcher}${n > 1 ? 's' : ''} coming for ${a.name}`, text: `Stay close to ${a.name} and keep the ${Nm.watchers} off them. They cannot run yet.`, kicker: 'DEFEND', quiet: true }, 'urgent');
  sfx('alarm');
  emit('stand', a, n);
}

// The Bulwark (the Watcher a jab does not stagger) comes from the second act, first of a wave of two or more, so the
// Warden's rule (it does not flinch: dodge, then hit) is met long before the Warden (Batch H: the curve). Not in the
// first such wave of the act, which brings the first Caller: one new Watcher (and one lesson) at a time. k: how many
// waves of two or more the second act has sent before this one.
export const bulwarkFirst = (act, n, i, k = 1) => i === 0 && (act >= 3 || (act === 2 && n >= 2 && k >= 1));
function sendNext(s) {
  const a = s.who, i = s.spawned++;
  const variant = bulwarkFirst(G.act, s.n, i, s.k) ? 'bulwark' : G.act >= 2 && s.n >= 2 && i === s.n - 1 ? 'caller' : null;
  if (!variant && !s.plain) {
    s.plain = true;
    const host = Math.random() < 0.5 ? hostFor(a) : null;
    if (host) { possess(host, a, { wave: s.id }); return; }
  }
  spawnGuard(a, { wave: s.id, variant });
}

const waveAlive = id => G.ushers.filter(u => u.wave === id && u.alive && !u.leaving).length;

// What the banner says about the Watchers once a wave is beaten: only "gone" when none is still after Iris or the one
// she defended (a Watcher sent for someone else, or one already about, outlasts the wave), and in the right number.
export function waveKicker(s, a, p = G.player) {
  const left = G.ushers.filter(u => u.alive && !u.leaving && !u.away && !u.dying && (u.target === p || u.target === a)).length;
  if (left) return left === 1 ? `ONE ${Up.watcher} IS STILL ON YOU` : `${left} ${Up.watchers} ARE STILL ON YOU`;
  return s.n === 1 ? `THE ${Up.watcher} IS GONE` : `THE ${Up.watchers} ARE GONE`;
}
function steadyNow(s) {
  const a = s.who, p = G.player, clean = !a.touched, focus = G.rank >= 1;
  G.stand = null;
  a.steady = a.follow = true; a.stay = false; a.insideT = 0;
  banner({ title: `${a.name.toUpperCase()} IS STEADY`, text: `${a.name} will follow you without being asked. Walk them to the clock tower.`, kicker: clean ? `CLEAN WAKE · +5 coins${focus ? ' · +30 focus' : ''}` : waveKicker(s, a, p) , quiet: true, how: true, holds: () => !!a.follow && !a.out }, 'news');
  sfx('clear');
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 12, t: 0, life: 0.7, color: '#2f8f5b', owner: a });
  if (clean) {
    p.coins += 5; p.focus = Math.min(100, p.focus + 30);
    float(a, 'CLEAN WAKE');
    feed(`Clean wake: no ${Nm.watcher} laid a hand on ${a.name}. +5 coins${focus ? ', +30 focus' : ''}.`, 'good');
  } else feed(`${a.name} is steady, and following you.`, 'good');
  emit('steady', a);
}

// A Watcher has its hands on a woken person: the grip runs ESC.grab seconds of world time unless the Watcher is hit
// or stunned. Both stand pinned meanwhile (src/agents.js dazed, updateGuard): walking away does nothing. The clock is
// world time, so bullet time stretches it, and it stands still while Max holds them and in the gap between ticks.
function grip(r, dt) {
  const g = r.grab;
  if (!g) return;
  const u = g.u;
  // (Parted from arm's length, the hands are off them: nothing should part them while the grip holds, src/combat.js pinned.)
  if (!live(u) || u.leaving || u.stun > 0 || !(u.grabbing === r) || !r.dazed || Math.hypot(u.x - r.x, u.y - r.y) > (g.d ?? u.r + r.r) + 16) {
    r.grab = null; if (u && u.grabbing === r) u.grabbing = null;
    float(r, 'GRIP BROKEN'); sfx('pip');
    emit('gripBroken', r, u);
    return;
  }
  // (Nor while Iris is down in a defence, src/story.js playerKO: the grip waits for her to get up and break it.)
  g.t += G.hold > 0 || G.gapStop > 0 || G.player?.ko > 0 ? 0 : dt * (G.ts ?? 1);
  if (g.t >= ESC.grab) { r.grab = null; u.grabbing = null; resettle(r); }
}

export function updateStand(dt) {
  const p = G.player;
  handCheck();
  if (G.exitDoor && (G.exitDoor.t -= dt) <= 0) G.exitDoor = null;
  for (const r of G.residents) {
    if (r.bot || r.doubt === undefined) continue;
    if (r.shutT > 0) { r.shutT -= dt; if (r.shutT <= 0) { r.shutT = 0; r.patience = maxPatience(r); } }
    if (!r.dazed || !live(r)) continue;
    grip(r, dt);
    if (!r.dazed) continue;                                  // the grip just put them back
    if (r.masked > 0) r.masked = Math.max(0, r.masked - dt);
    if (r.hideCd > 0) r.hideCd = Math.max(0, r.hideCd - dt);
    if (r.hidden > 0 && (r.hidden -= dt) <= 0) { r.hidden = 0; r.hideCd = ESC.hideCd; feed(`${r.name} comes out of the doorway and waits.`, 'warn'); }
    if (!r.steady) {
      // Awake with no wave coming for them: nothing left to defend against.
      if (!G.stand || G.stand.who !== r) { r.steady = r.follow = true; r.insideT = 0; }
      continue;
    }
    // Control does not forget someone who is awake and still inside: masked by Max, it loses count; hidden, it counts
    // slower, and whoever it sends waits for them to come out.
    if (G.stage === 6 || r.letGo) continue;                // except in step 6, or someone Control let go of
    r.insideT = (r.insideT || 0) + dt * (r.masked > 0 ? ESC.maskRate : r.hidden > 0 && r.hides <= 1 ? 0.5 : 1);
    const every = G.act >= 3 ? ESC.lingerLate : ESC.linger;
    if (r.insideT >= every && !(r.hidden > 0)) {
      r.insideT = 0;
      spawnGuard(r);
      feed(`${Nm.control} sent a ${Nm.watcher} for ${r.name}. Every ${every}s they stay inside, another comes.`, 'bad');
    }
    // Near the tower, Ruth is at the door.
    if (!r.ruthSaid && dist(r, exitPoint()) < ESC.ruth) { r.ruthSaid = true; feed(`${Nm.ruth}: Bring them in. I have the door.`, 'good'); }
  }
  const s = G.stand;
  if (!s) return;
  const a = s.who;
  if (!a.alive || a.out || !a.dazed) { endStand(); return; }
  // Iris down in a defence (src/story.js playerKO): she gets up where she fell after ESC.koGrace. Meanwhile only a
  // grab that runs its course puts them back.
  if (s.phase === 'warn') {
    s.t -= dt;
    if (s.t > 0) return;
    s.phase = 'wave'; s.t = 0;
  } else s.t += dt;
  while (s.spawned < s.n && s.t >= s.spawned * 3) sendNext(s);
  if (s.spawned >= s.n && waveAlive(s.id) === 0 && !a.grab) steadyNow(s);
}

/* ---------- walking out ---------- */

// Into the ring at a way out. From the second act Control holds the door: ESC.tower seconds in the ring, and every
// Watcher about turns on them. A grip starts the count again.
export function tryExtract(dt = 1 / 30) {
  if (G.stage < 4) return;
  for (const r of G.residents.slice()) {
    if (!r.dazed || !r.steady || !live(r)) continue;
    if (!exits(r).some(ex => dist(r, ex) < 70)) { r.outT = 0; continue; }
    if (G.act < ESC.towerFrom || G.stage === 6 || r.letGo) { out(r); continue; }
    if (!r.outT) {
      r.outT = 1e-6;
      if (!r.outWarned) {                      // the alarm and the warning once per walk out, not on every step back in
        r.outWarned = true;
        for (const u of G.ushers) if (u.alive && !u.leaving && u.kind === 'usher' && dist(u, r) < 700) u.target = r;
        feed(`${Nm.control} is holding the door. Keep ${r.name} in the ring for ${ESC.tower}s.`, 'warn');
        sfx('alarm');
      }
    }
    if (r.grab) { r.outT = 1e-6; continue; }
    r.outT += dt;
    if (r.outT >= ESC.tower) { r.outT = 0; out(r); }
  }
}
function out(r) {
  if (G.exitDoor?.who === r) G.exitDoor = null;       // Max's door out was for them alone
  extract(r);
}

// "freed n/6" counts the six: anyone else walked out is welcome, but the district hangs on them. A short test game
// (G.goal under six) counts everyone.
export const freedCount = () => freedSplit(G.freed, G.goal).named;

// Someone outside the six (a bystander she chose to talk to): welcome to walk out, but the district does not hang on
// them, so every line about them says "(optional)", and while one of the six is still asleep the line says who is
// next instead of a wave count (Batch J: "Wake Petra", "Defend Petra", "Walk Petra" read exactly as a rescue that
// counts, and the count then said "· 1 other"). One clause and the count: a phone cuts the middle of anything longer.
// Adrian is his own story, and a short test game counts everyone: neither is marked.
export const optional = r => !!r && G.goal >= IDS.length && !r.authored && !r.kin;
const OPT = ' (optional)';
const named = r => r.name + (optional(r) ? OPT : '');

export function flow() {
  const p = G.player, tail = `  (${freedWords(G.freed, G.goal)})`;
  if (G.stage < 4 || !p) return { step: 0, who: null, left: 0, text: '' };
  const near = list => list.reduce((b, r) => (!b || dist(r, p) < dist(b, p) ? r : b), null);
  const asleep = G.residents.filter(r => sleeper(r) && !r.away && r.doubt !== undefined);
  const six = IDS.map(id => asleep.find(r => r.authored === id)).filter(Boolean);
  const waiting = six.find(r => r.authored === 'bas' && r.challenged && !r.shown);      // where the arcade run waits
  // The next of the six: the one the marker was last on among them (mainAim), while they can still be talked to; else
  // the nearest. Kept, so the name does not flick between two as she walks or talks to someone optional in between.
  const nextOf = () => {
    const ok = r => !!r && six.includes(r) && !(r.shutT > 0);
    const who = waiting || (ok(flowAim) ? flowAim : ok(mainAim) ? mainAim : near(six.filter(r => !(r.shutT > 0)))) || six[0] || null;
    if (who) mainAim = who;
    return who;
  };
  const nextWords = () => { const who = nextOf(); return !who ? '' : who === waiting ? 'Bas, at the arcade' : `${who.name}, ${placeWord(who)}`; };
  const s = G.stand;
  if (s) {
    // One clause, and the one being defended's state in it: grabbed (and how long the grip has left), or the wave.
    const left = (s.n - s.spawned) + waveAlive(s.id), g = s.who.grab;
    const state = g ? `grabbed · ${Math.max(1, Math.ceil(ESC.grab - g.t))}s` : s.phase === 'warn' ? `${s.n} ${s.n === 1 ? Nm.watcher : Nm.watchers} coming`
      : `${left} ${left === 1 ? Nm.watcher : Nm.watchers} left`;
    return { step: 3, who: s.who, left, text: `Defend ${named(s.who)} · ${state}` };
  }
  // Walking someone out. Two at once: one of the six is named before anyone optional, and the one named stays named
  // while they are still walking (Batch J review: the nearest flipped between two as they jostled).
  const walkers = G.residents.filter(r => r.dazed && r.steady && live(r));
  const keep = walkAim && walkers.includes(walkAim) && (!optional(walkAim) || !walkers.some(r => !optional(r))) ? walkAim : null;
  const steady = keep || near(walkers.filter(r => !optional(r))) || near(walkers);
  walkAim = steady || null;
  if (steady) {
    const where = G.exitDoor ? 'the clock tower, or the door Max opened' : G.tempExit > 0 ? 'the clock tower, or your front door' : 'the clock tower';
    const n = optional(steady) && six.length ? nextWords() : '';
    const go = steady.stay ? `Fetch ${named(steady)}, then ${n ? 'the clock tower' : where}` : `Walk ${named(steady)} to ${n ? 'the clock tower' : where}`;
    return { step: 4, who: steady, left: 0, text: go + (n ? ` · next: ${n}` : '') + tail };
  }
  // Convinced and ready to wake: one of the six, or someone she chose to talk to. A bystander a fright in the street
  // talked round does not take the objective by themselves (Batch H: "Wake Maren" out of nowhere).
  const ready = near(asleep.filter(r => r.doubt >= 3 && !tooDeep(r) && (r.authored || r.chosen)));
  if (ready && inesAsks(ready)) return { step: 2, who: ready, left: 0, text: `Answer ${ready.name}` + tail };
  if (ready && ready.authored === 'ines' && story().inesLie) return { step: 2, who: ready, left: 0, text: `Wake ${ready.name} · nobody will come` + tail };
  if (ready) {
    const n = optional(ready) && six.length ? nextWords() : '';
    const rest = n ? `next: ${n}` : `${waveSize()} ${waveSize() > 1 ? Nm.watchers : Nm.watcher} will come`;
    return { step: 2, who: ready, left: 0, text: `Wake ${named(ready)} · ${rest}` + tail };
  }
  // The six close to waking are named until they are out; after that, anyone who will listen.
  const top = Math.max(0, ...asleep.filter(r => !r.kin).map(r => r.doubt));
  // One name, the one the marker is over, and where they are (Batch H: six names and no places). It stays on them
  // while they can still be talked to; the one she last talked to takes it over. One outside the six she talked to
  // does not take it from the six (Batch J): the six are named, and that one is said beside it, as optional.
  const open = r => !!r && sleeper(r) && !r.away && !(r.shutT > 0) && asleep.includes(r);
  const aimed = flowAim && open(flowAim) && (six.includes(flowAim) || flowAim.chosen) ? flowAim : null;
  const aside = aimed && optional(aimed) && six.length ? aimed : null;
  const who = waiting || (aside ? nextOf() : aimed) || near(six.filter(r => !(r.shutT > 0))) || near(asleep.filter(r => !r.kin && r.doubt === top && !(r.shutT > 0)));
  if (who && !aside) flowAim = who;
  if (who && six.includes(who)) mainAim = who;
  const more = six.filter(r => r !== who).length, rest = aside ? ` · ${aside.name}${OPT} is listening` : more ? ` · ${more} more asleep` : '';
  const text = waiting ? `Bas is waiting at the arcade${rest}` : who && (six.includes(who) || who.chosen) ? `Talk to ${named(who)}, ${placeWord(who)}${rest}`
    : six.length ? `${stillAsleep(six.map(r => r.name))} · talk to them` : 'Convince a sleeper: talk, make your case, point at what does not add up';
  return { step: 1, who, left: 0, text: text + tail };
}
// Who step 1's objective names: kept while they can still be talked to, so the name does not flick between two people
// as she walks (src/persuade.js residentMenu: the one she talks to takes it). mainAim: the last of the six it was on,
// named as next beside someone optional. walkAim: the one walking out who is named.
let flowAim = null, mainAim = null, walkAim = null;
export const aimAt = a => {
  if (flowAim && flowAim.authored && IDS.includes(flowAim.authored)) mainAim = flowAim;     // (the six one she was aimed at stays next)
  flowAim = a || null;
};

// Where someone is, in a few words, for the objective: a door they stand at, the square, a park, else the part of town.
const PLACE_AT = { cafe: 'at the café', arcade: 'at the arcade', workshop: 'by the workshop', office: 'by the offices', home: 'by the houses' };
// (Looked again every PLACE_EVERY seconds, not every frame: someone walking past a door does not make the line flicker.)
const PLACE_EVERY = 8;
export function placeWord(a) {
  if (a.placeW && G.t - a.placeW.t < PLACE_EVERY && G.t >= a.placeW.t) return a.placeW.text;
  a.placeW = { text: placeNow(a), t: G.t };
  return a.placeW.text;
}
function placeNow(a) {
  const near = (pts, r) => pts.some(q => q && Math.hypot(q.x - a.x, q.y - a.y) < r);
  let best = null, bd = 4 * 32;
  for (const [type, list] of Object.entries(places)) for (const b of list) {
    const d = b.door ? Math.hypot(b.door.x - a.x, b.door.y - a.y) : Infinity;
    if (d < bd && PLACE_AT[type]) { bd = d; best = type; }
  }
  if (best) return PLACE_AT[best];
  if (Math.hypot(plaza.x - a.x, plaza.y - a.y) < 7 * 32) return `in ${Nm.square}`;
  if (near(parkSpots, 2 * 32)) return 'in the park';
  // (The middle part is a square: "near Clock Square", never "on the Clock Square".)
  const area = areaName(areaAt(a.x));
  return area === Nm.square ? `near ${Nm.square}` : `on the ${area}`;
}

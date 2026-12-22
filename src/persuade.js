// Pillar A: convince a sleeper, wake them, hold off the Shades Lethe sends, walk them out.
import { G, feed, listen, emit, think } from './state.js';
import { PW, PH, plaza, places, lineClear } from './world.js';
import { dist, pick } from './util.js';
import { live } from './combat.js';
import { addRel, relOf, wake, lineFor, traitName, begin, extract, resettle, spawnGuard, hostFor, possess, order } from './agents.js';
import { SLEEPERS, IDS, THINK, pagesOf, stillAsleep } from './script/rescues.js';
import { CAMS } from './hacks.js';
import { sfx } from './audio.js';
import { voice } from './mind/talk.js';
import { TOO_DEEP, TOO_DEEP_IRIS, ARGUS_BLOCK } from './script/spine.js';
import { Nm, Up } from './names.js';
import { receiptWhy, civicMenu } from './civic.js';

const HOLD = { greedy: 'comfort', timid: 'fear', kind: 'someone', 'hot-tempered': 'pride' };
const HOLDS = ['comfort', 'fear', 'someone', 'pride'];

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

const exitPoint = () => ({ x: plaza.tower.x - 80, y: plaza.tower.y });
export function exits() {
  const list = [exitPoint()];
  if (G.tempExit > 0 && G.player) list.push(G.player.home.door);       // the door Argus is holding open
  return list;
}

const holdOf = a => HOLD[traitName(a)] || 'comfort';
// The six authored sleepers (src/script/rescues.js) and the story flags this file owns in G.story.
const auth = a => (a && a.authored && SLEEPERS[a.authored]) || null;
const story = () => (G.story ??= {});
const maxPatience = a => auth(a)?.patience || (relOf(a, G.player) >= 30 ? 3 : 2);
// How far doubt can go on its own. Elias will not wake for anything but Iris's word; Mira needs to hear Argus.
export function doubtCap(a) {
  if (a.authored === 'elias' && !story().eliasPromise) return 2;
  if (a.authored === 'mira' && !a.argusSpoke) return 1;
  return 3;
}
// What happens in the street can give one of the six a single mark at most: the rest is their own story.
const nudged = a => { if (!a.authored) return false; if (a.nudged) return true; a.nudged = true; return false; };
const inesAsks = a => a.authored === 'ines' && a.doubt >= 3 && story().inesLie == null;
// A camera close enough to Mira for Argus to speak through it.
export const cameraBy = a => CAMS.find(c => dist(c, a) < 140 && lineClear(c, a)) || null;
const atCafe = p => places.cafe.some(c => dist(c.door, p) < 140);
const sleeper = a => !!a && a.alive && !a.dying && !a.bot && !a.awake && !a.out;
const dots = (n, of) => '●'.repeat(Math.max(0, n)) + '○'.repeat(Math.max(0, of - n));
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
  a.argued = a.shown = a.stirred = a.steady = a.stay = a.touched = false;
  a.trusted = !!G.player && relOf(a, G.player) >= 30 && a.authored !== 'elias';
  a.patience = S?.patience || (a.trusted ? 3 : 2);
  return a;
}

export function pips(a) { return dots(Math.min(3, Math.max(0, (a && a.doubt) || 0)), 3); }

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
    float(a, 'convinced'); sfx('pip');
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
    const pool = G.residents.filter(r => r !== a && sleeper(r) && !r.away && !r.kin && ensure(r).doubt < 3).sort(() => Math.random() - 0.5).slice(0, 2);
    for (const r of pool) if (!nudged(r)) addDoubt(r, 1, `noticed ${a.name} is gone`);
  });
  listen('resettle', a => {
    ensure(a);
    if (!a || a.bot) return;
    a.doubt = 1; a.argued = a.shown = false; a.shutT = 20; a.steady = a.stay = false;
    G.banner = { title: `${a.name.toUpperCase()} WAS PUT BACK TO SLEEP`, text: 'Their doubt is down to one pip. Give them a moment, then start again.', t0: G.t, kicker: `THE ${Up.watchers} GOT THROUGH` };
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
  if (a.doubt >= 3) feed(`${a.name} is convinced ${pips(a)}. They can be woken now.`, 'good');
  else if (why) feed(`${a.name} ${why}. Doubt ${pips(a)}`);
  return true;
}

function checkTrust(a) {
  if (a.trusted || relOf(a, G.player) < 30 || a.authored === 'elias') return;      // trust does nothing for Elias
  a.trusted = true; a.patience++;
  addDoubt(a, 1, 'has started to trust you');
}

/* ---------- the conversation ---------- */

function say(speaker, pages, onEnd, sub = '') {
  G.dialog = { speaker, sub, pages, idx: 0, options: null, onEnd };
}

// Something nearby that Lethe cannot explain away.
function oddity() {
  const p = G.player;
  if (G.stutter > 0) return ODD.stutter;
  if (dist(p, plaza.tower) < 320) return ODD.clock;
  for (const s of G.seams) {
    const dx = Math.max(s.x - p.x, 0, p.x - (s.x + s.w)), dy = Math.max(s.y - p.y, 0, p.y - (s.y + s.h));
    if (Math.hypot(dx, dy) < 200) return ODD.seam;
  }
  if (p.x < 200 || p.y < 200 || p.x > PW - 200 || p.y > PH - 200) return ODD.edge;
  return null;
}

function wakeBlock(a) {
  if (tooDeep(a)) return TOO_DEEP;
  if (G.stage === 4 && G.freed.length >= 1 && !G.story?.metArgus) return ARGUS_BLOCK;       // after the first rescue, Argus first
  if (a.doubt < 3) return 'needs ●●●';
  if (inesAsks(a)) return 'she asked you something';
  if (G.stand) return `finish with ${G.stand.who.name} first`;
  return '';
}

function subFor(a, lead = '') {
  const S = auth(a), who = a.kin ? 'your father · ' : a.chose ? 'went back by choice · ' : S ? `${S.full} · ${S.who} · ` : '';
  return `${lead}${who}asleep · doubt ${pips(a)} · patience ${dots(a.patience, maxPatience(a))}`;
}

function shutOut(a) {
  a.patience = 0; a.shutT = 45;
  feed(`${a.name} has stopped listening. Try again in a little while.`, 'warn');
  sfx('deny');
  say(a.name, [pick(SHUT)], () => { if (sleeper(a) && live(a)) begin(a, 'wander'); }, 'not listening · 45s');
}

function caseMenu(a, conv, line) {
  const p = G.player, S = auth(a);
  // One of the six has their own right argument; the other three are the usual wrong ones.
  if (!conv.order) conv.order = HOLDS.slice().sort(() => Math.random() - 0.5).map(h => { const [text, reply] = S?.arg && h === a.hold ? S.arg : pick(ARGS[h]); return { h, text, reply }; });
  const options = conv.order.map(o => ({
    label: o.text, disabled: conv.tried.has(o.h), note: conv.tried.has(o.h) ? 'missed' : '',
    fn() {
      if (o.h === a.hold) {
        a.argued = true;
        addDoubt(a, 1, 'heard you');
        sleeperMenu(a, conv, o.reply, 'that landed · ');
        return;
      }
      conv.tried.add(o.h);
      a.patience -= S ? (S.worse?.[o.h] ?? S.missCost ?? 1) : 1;           // Elias runs out twice as fast
      addRel(a, p, -4);
      if (a.patience <= 0) { shutOut(a); return; }
      sfx('deny');
      caseMenu(a, conv, pick(S?.miss || MISS[a.hold]));
    },
  }));
  options.push({ label: 'Say nothing yet', fn() { sleeperMenu(a, conv, conv.hello); } });
  G.dialog = { speaker: a.name, sub: subFor(a, line ? 'that missed · ' : ''), pages: [line || conv.hello], idx: 0, options, onEnd: null };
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
function show(a, pages, options, sub, onEnd = null) {
  G.dialog = { speaker: a.name, speakers: pages.map(p => p[0]), sub, pages: pages.map(p => p[1]), idx: 0, options, onEnd };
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
  a.argusSpoke = true; a.escort = 0;
  let i = 0;
  const next = () => {
    const [who, text, mark] = steps[i++];
    if (mark) addDoubt(a, 1);
    if (i >= steps.length) { sleeperMenu(a, conv, [[who, text]], 'through the camera · '); return; }
    show(a, [[who, text]], null, subFor(a, 'through the camera · '), next);
  };
  next();
}

// Lethe lets Ines go: the lie it has told her for six years, told back. No Shades come for her.
function letGo(a) {
  wake(a);
  if (!a.dazed) return;
  a.letGo = a.steady = a.follow = true; a.stay = false; a.insideT = 0;
  G.banner = { title: `${a.name.toUpperCase()} IS AWAKE`, text: `${Nm.control} let her go. Walk ${a.name} to the clock tower.`, t0: G.t, kicker: 'NOBODY CAME FOR HER' };
  emit('steady', a);
}

function sleeperMenu(a, conv, line, lead = '') {
  const pages = opening(a, line, conv.hello);
  if (inesAsks(a)) { inesQuestion(a, conv, pages); return; }
  const p = G.player, S = auth(a), n = waveSize(), odd = oddity(), block = wakeBlock(a), rel = Math.max(0, Math.round(relOf(a, p)));
  const trust = a.authored === 'elias' ? 'trust will not move him' : a.trusted ? 'trusts you' : `trust ${rel}/30`;
  const capped = a.doubt >= doubtCap(a) && a.doubt < 3, coffee = a.authored === 'cass' && atCafe(p);
  const options = [
    { label: 'Chat', disabled: conv.chatted, note: conv.chatted ? 'said enough for now' : a.authored === 'elias' ? trust : `+8 · ${trust}`, fn() {
      conv.chatted = true; addRel(a, p, 8); a.needs.social = 0; checkTrust(a);
      const more = (a.kin || a.chose) ? [lineFor(a)] : S ? S.chat : TELL[a.hold].filter(t => t !== conv.hello);
      const line = a.doubt >= 3 ? pick(READY) : pick(more);
      sleeperMenu(a, conv, line);
      voice(a, a.doubt >= 3 ? 'ready to leave' : 'small talk', line);      // the written line stands unless a better one comes in a beat
    } },
    // Cass, at the café: the coffee Iris has owed her since the day it rained.
    { label: coffee ? 'Buy her a coffee · 2 coins' : 'Give 2 coins', disabled: p.coins < 2, note: p.coins < 2 ? 'you are short' : a.authored === 'elias' ? trust : `+${coffee ? 30 : 18} · ${trust}`, fn() {
      p.coins -= 2; a.money += 2; addRel(a, p, coffee ? 30 : 18); sfx('coin'); checkTrust(a);
      sleeperMenu(a, conv, coffee ? S.coffee : a.authored === 'elias' ? S.chat[0] : `How thoughtful. ${Nm.control} will note it down.`);
    } },
    { label: 'Make your case', disabled: a.argued || a.doubt >= 3 || !!S?.noCase || capped,
      note: a.doubt >= 3 ? 'convinced' : S?.noCase || (capped ? S.capNote : a.argued ? 'already landed' : `one will land · patience ${dots(a.patience, maxPatience(a))}`),
      fn() { caseMenu(a, conv, ''); } },
  ];
  if (a.authored === 'bas' && places.arcade.length) {
    // Bas's mark is the machine itself: a run at Lantern Run while he watches (src/rescues.js).
    options.push({ label: 'Challenge him at Lantern Run', disabled: a.shown || a.challenged || a.doubt >= 3 || capped,
      note: a.doubt >= 3 ? 'convinced' : a.shown ? 'already shown' : a.challenged ? 'he is waiting at the arcade' : a.drifted ? 'he gave up waiting · ask again · 2 coins' : 'play while he watches · 2 coins', fn() {
        a.challenged = true; a.drifted = false; a.basT = a.basIdle = 0;
        a.arcade = places.arcade.reduce((b, x) => (!b || dist(x.door, a) < dist(b.door, a) ? x : b), null);
        order(a, 'goto', a.arcade);
        show(a, pagesOf(a.name, S.challenge), null, subFor(a, 'challenged · '));
      } });
  } else {
    const sky = a.authored === 'cass', what = sky ? { note: 'the sky', line: S.sky } : odd;     // it never rains in Elysium
    options.push({ label: 'Point at it', disabled: a.shown || a.doubt >= 3 || !what || capped,
      note: a.doubt >= 3 ? 'convinced' : a.shown ? 'already shown' : capped ? S.capNote : what ? what.note : 'nothing odd in sight', fn() {
        a.shown = true; a.facing = Math.atan2(p.y - a.y, p.x - a.x);
        addDoubt(a, 1, 'saw it too');
        sleeperMenu(a, conv, what.line, 'they saw it · ');
      } });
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
    { label: G.stage === 6 ? `Wake them · ${Nm.control} sends no one now` : free ? `Wake her · ${Nm.control} will send no one` : `Wake them · ${Nm.control} will send ${n} ${Nm.watcher}${n > 1 ? 's' : ''}`, disabled: !!block, note: block || 'hold still beside them', fn() {
      G.dialog = null;
      p.channel = { t: 0, total: a.cracked || G.rank >= 5 ? 0.35 : 1.4, label: 'Waking ' + a.name, anchor: a, done() {
        if (!sleeper(a) || !live(a) || G.stand) return;
        a.cracked = false;
        if (free) letGo(a); else beginStand(a);
      } };
    } },
    { label: 'Walk away', fn() { G.dialog = null; } },
  );
  show(a, pages, options, subFor(a, lead));
}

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
    { label: '· · ·', disabled: true },
    { label: 'Walk away', fn() { G.dialog = null; } },
  ];
  // Early on, everyone says exactly what they said last time. Word for word.
  const hello = early && !a.friend && !a.kin ? (a.said = a.said || lineFor(a)) : lineFor(a);       // Adrian has his three, in turn
  if (early) { if (a.friend && a.forgot) G.on.clue('friend'); else if (a.kin) G.on.clue('father'); else if (a.met && !a.friend) G.on.clue('echo'); a.met = true; }
  G.dialog = { speaker: a.name, sub, pages: [hello], idx: 0, options, onEnd: null };
}

function dazedMenu(a) {
  const inStand = !a.steady;
  const sub = inStand ? `awake · keep the ${Nm.watchers} off them` : a.stay ? 'steady · waiting here' : 'steady · following you';
  const tell = { label: 'Tell them what this place is', fn() { const line = 'A game? Then... where am I really? Do not leave me here.'; say(a.name, [line], null, sub); voice(a, 'just told the town is not real', line); } };
  const leave = { label: 'Walk away', fn() { G.dialog = null; } };
  const options = inStand ? [tell, leave] : [
    a.stay ? { label: 'Come with me', note: 'they follow again', fn() { a.stay = false; G.dialog = null; feed(`${a.name} is with you again.`, 'good'); } }
      : { label: 'Stay here', note: 'they wait on this spot', fn() { a.stay = true; G.dialog = null; feed(`${a.name} will wait here. ${Nm.control} still knows where they are.`, 'warn'); } },
    tell, leave,
  ];
  const hello = inStand ? lineFor(a) : pick(['I am here. I am right behind you. Do not walk too fast.', 'Which way? Just say which way.', `It is so loud without ${Nm.control}. Keep talking, would you?`]);
  G.dialog = { speaker: a.name, sub, pages: [hello], idx: 0, options, onEnd: null };
}

export function residentMenu(a) {
  const p = G.player;
  if (a.bot) { const line = lineFor(a); say(a.name, [line], null, 'stand-in · there is no one in there'); voice(a, `a stand-in made by ${Nm.control}, hollow`, line); return; }
  ensure(a);
  if (a.dazed) { dazedMenu(a); return; }
  if (G.stage >= 4 && a.shutT > 0) { say(a.name, [pick(SHUT_HELLO)], null, `not listening · ${Math.ceil(a.shutT)}s`); return; }
  a.act = { type: 'listen', other: p, t: 4, age: 0 }; a.path = null;
  if (G.stage < 4) { earlyMenu(a); return; }
  a.hold = a.hold || holdOf(a);
  if (a.patience <= 0) a.patience = maxPatience(a);
  const S = auth(a);
  const hello = a.kin || a.chose ? lineFor(a) : a.doubt >= 3 ? pick(READY) : S ? S.hello : pick(TELL[a.hold]);
  let open = hello;
  if (S) {
    // Marks that landed while Iris was away speak first. The first time, Iris has a thought of her own.
    if (a.marksDue?.length) open = [];
    else if (!a.greeted) { a.greeted = true; open = S.think ? [hello, [THINK, S.think]] : hello; }
    if (a.authored === 'mira' && story().metArgus && !a.heardArgus && !a.argusSpoke) { a.heardArgus = true; open = [...pagesOf(a.name, open), [Nm.max, S.before]]; }
  }
  if (tooDeep(a)) think(TOO_DEEP_IRIS, 6);
  // Control's notice is about them (src/civic.js): named on it, the one who named someone, or out of work for the day.
  if (civicMenu(a, () => sleeperMenu(a, { hello, chatted: false, tried: new Set(), order: null }, open), traitName(a))) return;
  // Control paid them for telling it about her (src/civic.js): the first time she asks, they say why.
  const why = receiptWhy(a, traitName(a));
  if (why) open = [...why, ...pagesOf(a.name, open)];
  sleeperMenu(a, { hello, chatted: false, tried: new Set(), order: null }, open);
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
  G.stand = { id: 'w' + (++waveId), who: a, phase: 'warn', t: 4, n, spawned: 0, plain: false };
  G.banner = { title: `${Up.control} HEARD · ${n} ${Nm.watcher}${n > 1 ? 's' : ''} coming for ${a.name}`, text: `Stay close to ${a.name} and keep the ${Nm.watchers} off them. They cannot run yet.`, t0: G.t, kicker: 'DEFEND' };
  sfx('alarm');
  emit('stand', a, n);
}

function sendNext(s) {
  const a = s.who, i = s.spawned++;
  const variant = G.act >= 3 && i === 0 ? 'bulwark' : G.act >= 2 && s.n >= 2 && i === s.n - 1 ? 'caller' : null;
  if (!variant && !s.plain) {
    s.plain = true;
    const host = Math.random() < 0.5 ? hostFor(a) : null;
    if (host) { possess(host, a, { wave: s.id }); return; }
  }
  spawnGuard(a, { wave: s.id, variant });
}

const waveAlive = id => G.ushers.filter(u => u.wave === id && u.alive && !u.leaving).length;

function steadyNow(s) {
  const a = s.who, p = G.player, clean = !a.touched, focus = G.rank >= 1;
  G.stand = null;
  a.steady = a.follow = true; a.stay = false; a.insideT = 0;
  G.banner = { title: `${a.name.toUpperCase()} IS STEADY`, text: `${a.name} will follow you without being asked. Walk them to the clock tower.`, t0: G.t, kicker: clean ? `CLEAN WAKE · +5 coins${focus ? ' · +30 focus' : ''}` : `THE ${Up.watchers} ARE GONE` };
  sfx('clear');
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 12, t: 0, life: 0.7, color: '#2f8f5b', owner: a });
  if (clean) {
    p.coins += 5; p.focus = Math.min(100, p.focus + 30);
    float(a, 'CLEAN WAKE');
    feed(`Clean wake: no ${Nm.watcher} laid a hand on ${a.name}. +5 coins${focus ? ', +30 focus' : ''}.`, 'good');
  } else feed(`${a.name} is steady, and following you.`, 'good');
  emit('steady', a);
}

export function updateStand(dt) {
  const p = G.player;
  for (const r of G.residents) {
    if (r.bot || r.doubt === undefined) continue;
    if (r.shutT > 0) { r.shutT -= dt; if (r.shutT <= 0) { r.shutT = 0; r.patience = maxPatience(r); } }
    if (!r.dazed || !live(r)) continue;
    if (!r.steady) {
      // Awake with no wave coming for them: nothing left to defend against.
      if (!G.stand || G.stand.who !== r) { r.steady = r.follow = true; r.insideT = 0; }
      continue;
    }
    // Lethe does not forget someone who is awake and still inside.
    r.insideT = (r.insideT || 0) + dt;
    if (r.insideT >= 35 && G.stage !== 6 && !r.letGo) {          // except in step 6, or someone Lethe let go of
      r.insideT = 0;
      spawnGuard(r);
      feed(`${Nm.control} sent a ${Nm.watcher} for ${r.name}. Every 35s they stay inside, another comes.`, 'bad');
    }
  }
  const s = G.stand;
  if (!s) return;
  const a = s.who;
  if (!a.alive || a.out || !a.dazed) { endStand(); return; }
  if (p.ko > 0) { resettle(a); if (G.stand === s) endStand(); return; }
  if (s.phase === 'warn') {
    s.t -= dt;
    if (s.t > 0) return;
    s.phase = 'wave'; s.t = 0;
  } else s.t += dt;
  while (s.spawned < s.n && s.t >= s.spawned * 3) sendNext(s);
  if (s.spawned >= s.n && waveAlive(s.id) === 0) steadyNow(s);
}

/* ---------- walking out ---------- */

export function tryExtract() {
  if (G.stage < 4) return;
  const list = exits();
  for (const r of G.residents.slice()) {
    if (!r.dazed || !r.steady || !live(r)) continue;
    if (list.some(ex => dist(r, ex) < 70)) extract(r);
  }
}

// "freed n/6" counts the six: anyone else walked out is welcome, but the district hangs on them. A short test game
// (G.goal under six) counts everyone.
export const freedCount = () => (G.goal < IDS.length ? G.freed.length : G.freed.filter(r => r.authored).length);

export function flow() {
  const p = G.player, tail = `  (freed ${freedCount()}/${G.goal})`;
  if (G.stage < 4 || !p) return { step: 0, who: null, left: 0, text: '' };
  const s = G.stand;
  if (s) {
    const left = (s.n - s.spawned) + waveAlive(s.id);
    const text = s.phase === 'warn' ? `${Nm.watchers} are coming for ${s.who.name}. Stand by them` : `Keep the ${Nm.watchers} off ${s.who.name} · ${Nm.watchers} left ${left}`;
    return { step: 3, who: s.who, left, text };
  }
  const near = list => list.reduce((b, r) => (!b || dist(r, p) < dist(b, p) ? r : b), null);
  const steady = near(G.residents.filter(r => r.dazed && r.steady && live(r)));
  if (steady) {
    const where = G.tempExit > 0 ? 'the clock tower, or your front door' : 'the clock tower';
    return { step: 4, who: steady, left: 0, text: (steady.stay ? `${steady.name} is waiting. Fetch them and walk them to ${where}` : `Walk ${steady.name} to ${where}`) + tail };
  }
  const asleep = G.residents.filter(r => sleeper(r) && !r.away && r.doubt !== undefined);
  const ready = near(asleep.filter(r => r.doubt >= 3 && !tooDeep(r)));
  if (ready && inesAsks(ready)) return { step: 2, who: ready, left: 0, text: `${ready.name} asked you something. Answer her` + tail };
  if (ready && ready.authored === 'ines' && story().inesLie) return { step: 2, who: ready, left: 0, text: `Wake ${ready.name}. ${Nm.control} will send no one` + tail };
  if (ready) return { step: 2, who: ready, left: 0, text: `${ready.name} is convinced. Wake them, and be ready for ${waveSize()} ${Nm.watcher}${waveSize() > 1 ? 's' : ''}` + tail };
  // The six close to waking are named until they are out; after that, anyone who will listen.
  const six = IDS.map(id => asleep.find(r => r.authored === id)).filter(Boolean);
  const top = Math.max(0, ...asleep.filter(r => !r.kin).map(r => r.doubt));
  const who = near(six.filter(r => !(r.shutT > 0))) || near(asleep.filter(r => !r.kin && r.doubt === top && !(r.shutT > 0)));
  const waiting = six.find(r => r.authored === 'bas' && r.challenged && !r.shown);      // where the arcade run waits
  const text = six.length ? `${stillAsleep(six.map(r => r.name))} · ${waiting ? 'Bas is waiting at the arcade' : 'talk to them'}` : 'Convince a sleeper: talk, make your case, point at what does not add up';
  return { step: 1, who, left: 0, text: text + tail };
}

// Argus, on the line. He sits at the console in the Hall and watches the street Iris is standing in.
//   his voice    he calls out what she cannot see: a Shade stepping out of someone, a blow from behind, Lethe's
//                attention climbing. One line at a time under the picture, and never while he is down.
//   keys 1 to 6  the hack list (src/hacks.js ORDER), shared with his street feed: key n asks him for hack n and he does
//                it at the best target round her. His scripts can add to an answer (on call n), never swap it.
//   Y            his offer. He reads the moment and proposes one hack with a price in slack: ring the next street
//                so Lethe hunts her there, patch her up, hold a seam open, trip the Warden. Take it or let it pass.
// Slack is the one budget for everything he does, so every call is a choice.
import { G, feed, listen, emit } from './state.js';
import { hit } from './input.js';
import { dist } from './util.js';
import { live } from './combat.js';
import { randomWalkPoint } from './world.js';
import { sfx } from './audio.js';
import { operator, VERBS } from './weft_host.js';
import { MIND, stir } from './mind/senses.js';
import { tell } from './mind/tally.js';
import { hunts, ground } from './mind/hunt.js';
import { Nm, Up, poss, NO_TARGET } from './names.js';
import { unlocked, walkers, maskOn, exitNear, doorNear, HACKS, UNLOCKS, askHack, hackAt } from './hacks.js';
import { seamPull, exitPoint, ESC } from './persuade.js';
import { sayLine, midLine, unqueue } from './pace.js';

const OFFER_FOR = 9, OFFER_GAP = 10;
// An offer's line kept from the screen this long (a banner, a talk) is withdrawn with it: a price for a moment that
// has passed (Batch I).
const PACE_OFFER = 4;
// Batch F (Y once did not take DOOR OUT): a press on the frame an offer runs out, or just after, still takes it; and an
// offer that stops holding (no door in their band now, a door already open) is withdrawn within OFFER_STALE seconds,
// its "Press Y" line with it, so the button never stands for something Y can no longer do.
export const OFFER_GRACE = 0.35, OFFER_STALE = 0.25;
// Low pass (Y): his offer's "Press Y" line lives and dies with the offer. Withdrawn for any reason (run out, stale, Max
// down, his scripts paused, Iris off the street), the line ends then too. Any other line of his may still take the
// screen (one line at a time; a warning or a story beat matters more), but the offer's clock stops while its line is
// off, and the line comes back when the other ends, for the time it had left and at least OFFER_RESHOW seconds.
export const OFFER_RESHOW = 2.5;
// Its clock waits at most OFFER_FOR more seconds in all (a key mashed for "I am dry" must not hold it for ever), and
// the first-time "Tab  Max" cue (src/ui/layers.js, CUE_LIFE 20 s) waits for the line again rather than sit beside it.
const CUE_FOR = 20;
const ready = () => G.op.unlocked && G.op.auto && !(G.op.down > 0);
const compass = (from, to) => {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  return Math.abs(a) < 0.79 ? 'east' : Math.abs(a) > 2.36 ? 'west' : a > 0 ? 'south' : 'north';
};
export const dirTo = to => compass(G.player, to);
// Someone Iris woke and is walking out (the nearest to her), optionally one that passes a test.
const escortee = (ok = () => true) => { const p = G.player; return walkers().filter(ok).sort((a, b) => dist(a, p) - dist(b, p))[0] || null; };
const onWren = () => G.ushers.filter(u => u.target === G.player && live(u) && !u.leaving && !(u.spawnT > 0));

export function initTick() {
  G.tick = { said: new Map(), offer: null, offerT: 6, scanT: 0, was: 0, names: null, namesT: 0 };
  lastSaid.clear();
  G.tickLine = null;
}

// The same words twice inside this many seconds is nagging (Batch H: "Behind you!" three times in fifteen seconds,
// his Warden offer three times). An answer to something she just pressed (again) is always given.
export const REPEAT_GAP = 25;
const lastSaid = new Map();
export const saidLately = text => G.t - (lastSaid.get(text) ?? -1e9) < REPEAT_GAP;

// One line from Argus. key and gap stop him repeating himself; log also writes it to the feed, for lines worth keeping.
// again: an answer to something she just pressed, said even if he said it a moment ago.
// urgent: a warning about now ("Behind you!", a Caller): never held behind a banner (src/ui/notices.js takeTurns), and
// said before he has introduced himself if it must be.
// The 25 s rule is for his chatter and advice only: a line with its own key and gap keeps to that instead, and an
// answer (again) or a warning (urgent) is always given (Batch H review).
// Before he has said who he is (step 4, not yet met), his first line of anything else says it first (intro: in his
// own words, else MAX_INTRO), and only a line that played counts as the introduction.
export const MAX_INTRO = () => `${Nm.max} here, on your line. `;
// (G.tick.reintro: his introduction was cut or never seen. A runtime mark, not the story's, so a replay that cuts it
// leaves the story as it was; the next line he says introduces him again.)
export const maxUnnamed = () => G.stage === 4 && (!G.story?.maxNamed || G.tick?.reintro) && !G.story?.metArgus;
// now / while / dl (src/pace.js): a line about this moment waits PACE.now seconds at most and is drawn under a banner;
// while is a test, the line dropped once it no longer holds; dl its own longest wait. Returns the line, or false.
export function tickSay(text, { dur = 5, key = null, gap = 0, log = false, again = false, urgent = false, intro = null, now = false, story = false, dl = null, while: still = null, grace = 0 } = {}) {
  const k = G.tick || (initTick(), G.tick);
  if (!G.op.unlocked || G.op.down > 0) return false;        // down, he says nothing: the silence is the cost
  const naming = !urgent && maxUnnamed();
  if (naming) text = (intro ?? MAX_INTRO()) + text;
  if (!again && !urgent && !key && saidLately(text)) return false;
  const was0 = key ? k.said.get(key) : undefined, t = G.t;
  if (key) { if (G.t - (was0 ?? -999) < gap) return false; k.said.set(key, G.t); }
  lastSaid.set(text, G.t);
  const f = k.offer, was = G.tickLine;              // his offer's line put aside: what it had left is owed to it
  if (f?.said && was === f.said && was.until > G.t) f.owed = Math.max(f.owed || 0, was.until - G.t);
  const line = { text, until: G.t + dur + (naming ? 2 : 0), t0: G.t, urgent, again, now, story, naming };
  if (dl != null) line.dl = dl;
  if (still) { line.while = still; if (grace > 0) line.grace = grace; }
  if (naming) { (G.story ??= {}).maxNamed = true; k.reintro = false; }
  // A line dropped before anyone saw it (src/pace.js) was never said: it does not count against saying it again, a
  // line that never played did not introduce him (the next one says who he is), and one he logs is put back at the
  // top of the feed, fresh, so it is not lost without a word (Batch I review).
  line.undo = () => {
    if (line.seen) return;
    if (lastSaid.get(text) === t) lastSaid.delete(text);
    if (key && k.said.get(key) === t) { if (was0 == null) k.said.delete(key); else k.said.set(key, was0); }
    if (naming) k.reintro = true;
    if (log) {
      const row = G.feed.find(f => f.text === `${Nm.max}: ` + text);
      if (row) { G.feed.splice(G.feed.indexOf(row), 1); }
      feed(`${Nm.max}: ` + text);
    }
  };
  sayLine('tickLine', line);
  if (log) feed(`${Nm.max}: ` + text);
  return line;
}
// Cut a line of his short (in a blink), as if it had not been said: if it was the one where he says who he is, he is not
// counted named, and the line may be said again (Batch I: Max's first ask cut by a replay took his introduction with it).
// (Still waiting its turn behind another line, src/pace.js: taken out of the queue, never to come up.)
export function unsay(line) {
  if (!line) return;
  // (Only a line still on screen or still waiting: one already said and over stays said.)
  const live = G.tickLine === line && G.t < line.until && !line.dropped;
  if (!live && !unqueue('tickLine', line)) return;
  line.own = true;                                  // (not put back in the queue if something cuts it now)
  if (live) line.until = Math.min(line.until, G.t + 0.2);
  lastSaid.delete(line.text);
  if (line.naming) (G.tick || (initTick(), G.tick)).reintro = true;
}

/* ---------- keys 1 to 6: the hack list, and what his scripts add ---------- */

const NAME = { hold: 'HOLD', blind: 'STATIC', door: 'FRONT DOOR', feed: 'TIN', lamp: 'LAMP', calm: 'CALM', mend: 'MEND', mark: 'MARK', stun: 'STUN', shed: 'SHED', say: 'SAY' };
function price(verb, n) {
  if (verb === 'hold') return 6 * (n || 0) * (G.registrar && G.registrar.alive ? 2 : 1);
  if (verb === 'blind') return (n || 0) / 2;
  const v = VERBS.find(x => x.name === verb), c = v && Number(v.cost);
  return Number.isFinite(c) ? c : null;
}
// What his running scripts add when she asks for hack n (1 to 6): [{ n, verb, label, cost }], only the keys a line
// such as "if n = 1: !hold 3 end" answers. A reading of the text for the console and his voice, never what decides
// whether a key was answered (that is what the scripts did, src/weft_host.js).
export function scriptAdds() {
  const k = G.tick || (initTick(), G.tick);
  if (k.names && G.t - k.namesT < 0.5) return k.names;
  const src = operator.slots.filter(s => s.state === 'running' && typeof s.woven === 'string').map(s => s.woven).join('\n');
  k.namesT = G.t;
  k.names = [];
  for (let n = 1; n <= 6; n++) {
    const m = new RegExp('\\bn\\s*=\\s*' + n + '(?![\\d.])[^:\\n]*:\\s*!(\\w+)\\s*([\\d.]+)?').exec(src);
    if (!m) continue;
    const arg = m[2] ? Number(m[2]) : null;
    k.names.push({ n, verb: m[1], label: (NAME[m[1]] || m[1].toUpperCase()) + (arg && m[1] !== 'door' ? ' ' + arg + 's' : ''), cost: price(m[1], arg) });
  }
  return k.names;
}

// Iris presses n: Max does hack n (src/hacks.js askHack), then his scripts hear the call with the same n and may add
// to it. Only when neither the hack nor any script did a thing is she told why (the Batch B rule: a key nothing
// answered says so); a hack that could not be done but was answered otherwise is a line from him, not a warning.
// A locked hack is locked all through: nothing is added to it. An unlocked one that cannot be done right now (cooling,
// nothing in reach) still gets what his scripts add, but what they add rests as long as the hack itself cools: taps
// on a cooling key cannot chain freezes.
export function askMax(n) {
  const p = G.player;
  if (!G.op.unlocked || !p || !(n >= 1 && n <= 6)) return null;
  const k = G.tick || (initTick(), G.tick);
  k.askedT = G.t;                                   // the quiet HUD shows the list for a moment (src/ui/instruments.js)
  const ask = askHack(n);
  G.floaters.push({ x: p.x, y: p.y, up: 26, owner: p, text: n + ' ' + ask.label, t: 0, life: 0.8 });
  ask.answered = false;
  const added = k.added || (k.added = {}), rest = ask.id ? HACKS[ask.id].cool : 0;
  if (!ask.locked && !(G.t - (added[n] ?? -1e9) < rest)) {
    emit('call', n, ask);                           // src/weft_host.js: his scripts' on call n, and whether one answered
    if (ask.answered) added[n] = G.t;
  }
  if (ask.no) {
    const sep = ask.no.startsWith(NO_TARGET) ? ' · ' : ': ';
    if (ask.answered) tickSay(`${ask.label}${sep}${ask.no}.`, { again: true, dur: 3, key: 'askno', gap: 2 });
    else feed(ask.locked ? `${n} ${ask.label} unlocks ${UNLOCKS[ask.id]}.` : `${n} ${ask.label}${sep}${ask.no}.`, 'warn');
  }
  emit('asked', n, ask);                            // the lessons (src/lessons.js L11)
  return ask;
}

/* ---------- his offer (Y): what Argus can do about this moment ---------- */

const OFFERS = [
  // The Warden cannot be held for long. It can be tripped.
  { id: 'trip', label: 'TRIP THE WARDEN', cost: 40, gap: 30,
    when: p => G.registrar && live(G.registrar) && !(G.registrar.spawnT > 0) && dist(G.registrar, p) < 260,
    line: () => 'I cannot hold that thing. I can trip it. Three seconds, and it costs me most of what I have.',
    does: () => { G.hold = Math.max(G.hold, 3); return 'Now. Hit it now.'; } },
  // A seam about to close: he can keep his thumb on it.
  { id: 'seam', label: 'HOLD THE SEAM OPEN', cost: 25, gap: 999,
    when: () => G.beat && G.beat.kind === 'run' && G.beat.left < 14 && !G.beat.held,
    line: () => 'It is sewing the seam shut. I can keep a thumb in it for fifteen seconds.',
    does: () => { G.beat.left += 15; G.beat.held = true; return 'Thumb is in. Fifteen more. Run.'; } },
  // Shades that are hunting her on reports can be sent somewhere else.
  { id: 'ring', label: 'RING THE NEXT STREET', cost: 20, gap: 25,
    when: p => { const us = onWren().filter(u => hunts(u, p)); return us.length > 0 && us.every(u => dist(u, p) > 110); },
    line: () => `I can ring every phone one street over. ${Nm.control} will swear you are standing there.`,
    does: p => {
      // Away from the nearest Shade, a street off: a sighting Lethe believes, and a noise the street turns to.
      const u = onWren().reduce((b, e) => (!b || dist(e, p) < dist(b, p) ? e : b), null);
      const a = u ? Math.atan2(p.y - u.y, p.x - u.x) + 1.2 : 0;
      const w = randomWalkPoint(p.x + Math.cos(a) * 380, p.y + Math.sin(a) * 380, 90), pt = ground(w.x, w.y);
      tell('player', pt.x, pt.y, MIND.now + 0.05, 'tick', true);
      for (const g of onWren()) if (g.hunt && hunts(g, p) && MIND.now - g.hunt.seenT > 0.4) g.hunt.seenT = -99;
      stir('alarm', pt.x, pt.y, { r: 300 });
      G.scramble = Math.max(G.scramble, 8);
      const h = (G.heat.get('player') || 0) - 20; if (h > 0) G.heat.set('player', h); else G.heat.delete('player');
      return `Ringing. You are ${compass(p, pt)} of here, as far as it knows. Go the other way.`;
    } },
  // Walking someone out, once Iris has met him: his escort hacks, offered when they would help.
  // Someone she woke has Watchers after them, or Control is about to send one: off its cameras for a while.
  { id: 'mask', label: `${Up.mask} THEM`, get cost() { return HACKS.mask.cost; }, gap: 25,
    when: () => unlocked('mask') && !(G.hacks?.cool.mask > 0) && !!escortee(r => !(r.masked > 0) && (G.ushers.some(u => u.target === r && live(u) && !u.leaving) || (r.insideT || 0) > (G.act >= 3 ? ESC.lingerLate : ESC.linger) - 10)),
    line: () => `I can take ${escortee().name} off ${Nm.control}'s cameras for twenty seconds. It will look harder for you instead.`,
    does: () => { const r = escortee(r => !(r.masked > 0)); if (r) maskOn(r); return `${r ? r.name : 'They'} are masked. Twenty seconds. Use them.`; } },
  // A long way still to go, and a door near them: a way out right there, for a minute.
  { id: 'exit', label: Up.exitDoor, get cost() { return HACKS.exit.cost; }, gap: 30,
    when: () => unlocked('exit') && !G.exitDoor && !(G.hacks?.cool.exit > 0) && !!escortee(r => !!doorNear(r)),
    line: () => `There is a door near ${escortee().name}. I can make it go all the way out, for a minute.`,
    does: () => { const r = escortee(r => !!doorNear(r)); if (r) exitNear(doorNear(r), undefined, r); return 'Door is open, all the way out. Walk them in.'; } },
  // Far from the tower: a seam beside them, and the two of them most of a street nearer. Once per walk out.
  { id: 'pull', label: Up.seamPull, cost: 50, gap: 40,
    when: () => !!G.story?.metArgus && G.stage === 4 && !!escortee(r => !r.pulled && dist(r, G.player) < 150 && dist(r, exitPoint()) > ESC.pullFrom && !G.ushers.some(u => u.grabbing === r)),
    line: () => `I can open a seam beside ${escortee().name} and pull you both most of a street nearer the tower. Once.`,
    does: () => { const r = escortee(r => !r.pulled && dist(r, G.player) < 150 && dist(r, exitPoint()) > ESC.pullFrom); return r && seamPull(r) ? 'Through. Keep walking, do not look back.' : 'It would not open. Sorry.'; } },
  // Hurt, with a moment to breathe.
  { id: 'patch', label: 'PATCH YOU UP', cost: 15, gap: 30,
    when: p => p.hp < p.maxHp * 0.5 && !(p.ko > 0) && G.ents.every(e => !((e.kind === 'usher' || e.kind === 'registrar') && live(e) && !e.leaving && dist(e, p) < 130)),
    // (Hurt is the only time he offers it himself; a lesson's free offer can come at full health: QA d2e2.)
    line: p => (p.hp < p.maxHp ? `You are at ${Math.ceil(p.hp)}. I can paper over that from here.` : 'Not a scratch on you. Take one anyway, so you know how it feels.'),
    does: p => { p.hp = Math.min(p.maxHp, p.hp + 30); return 'Papered over. Do not make me do it twice.'; } },
];

function scanOffers(k, p) {
  // A lesson may pin which offers come (src/lessons.js L15: the escort ones, on the first walk out after the meeting).
  const pin = G.on.offerPin?.();
  // He finishes what he is saying before he offers anything (Batch I: the Warden trip offer landed on his how-to for
  // the Warden a second after it, and neither was read).
  if (midLine('tickLine')) return;
  for (const o of OFFERS) {
    if (pin && !pin.includes(o.id)) continue;
    if (G.t - (k.said.get('offer:' + o.id) ?? -999) < o.gap || o.cost > G.op.slack || !o.when(p)) continue;
    if (saidLately(o.line(p) + '  Press {offer}.')) continue;          // (the same offer in the same words: not yet)
    k.said.set('offer:' + o.id, G.t);
    k.offer = { id: o.id, label: o.label, cost: o.cost, until: G.t + OFFER_FOR, o };
    const said = tickSay(o.line(p) + '  Press {offer}.', { dur: 6, dl: PACE_OFFER });
    if (said) { k.offer.said = said; said.own = true; const f = k.offer; said.onDrop = () => { if (k.offer === f) f.until = Math.min(f.until, G.t); }; }
    sfx('ui');
    return;
  }
}

// A lesson's offer (src/lessons.js L11: "first one's on me"): one of his offers made now, free, standing a little
// longer than usual, whatever the moment. It is taken and spent like any other.
export function lessonOffer(id) {
  const k = G.tick || (initTick(), G.tick), o = OFFERS.find(x => x.id === id), p = G.player;
  if (!o || !p || !G.op.unlocked || !ready()) return false;
  k.offer = { id, label: o.label, cost: 0, until: G.t + OFFER_FOR + 4, o: { ...o, when: () => true }, lesson: true };
  k.said.set('offer:' + id, G.t);
  k.gone = null;                                    // (a press now is for this one, never the one it replaced)
  const said = tickSay(o.line(p) + '  Press {offer}.', { dur: 6, again: true });
  if (said) { k.offer.said = said; said.own = true; }
  sfx('ui');
  return true;
}

export const NO_OFFER = 'NO OFFER';
// Long enough to read (Batch E2: 0.8 s was gone before the eye got there).
export const NO_OFFER_LIFE = 1.4;
// Y with nothing on offer, said quietly under the objective (src/ui/instruments.js nopeLine) whenever his own line
// cannot be: before step 4, or while another line of his is up (Batch I). In the Hall he is in the room with her: his
// own words, and no mark (her City body is not on screen there).
export const NOTHING_NOW = `${Nm.max} has nothing for you right now`;
export const NOTHING_HALL = `${Nm.max}: Nothing for you in here. I make offers when you are in the City.`;
const NONE_LINE = `Nothing worth your ${Nm.hackTime} right now. I will shout when there is.`;
function nothingNow(p, text = NOTHING_NOW) {
  if (p) {
    G.floaters = G.floaters.filter(x => !(x.owner === p && x.key === 'nooffer'));
    G.floaters.push({ x: p.x, y: p.y, up: 26, owner: p, text: NO_OFFER, t: 0, life: NO_OFFER_LIFE, key: 'nooffer' });
  }
  sfx('deny');
  G.nope = { text, t: G.t, feed: '' };
}
// The offer withdrawn (run out, Max down or paused, or no longer holding): kept a moment for a late press.
function withdraw(k, why) {
  const f = k.offer;
  k.offer = null; k.offerT = why === 'stale' ? 3 : OFFER_GAP;
  k.gone = why === 'time' ? { f, at: G.t } : null;
  hush(f);                                          // whatever the reason (it once stayed up when his scripts paused)
  emit('offerGone', f.id);
}
// The offer's line ends with it (in a blink, so it does not snap off mid-word); another line of his is left alone.
function hush(f) { if (f?.said && G.tickLine === f.said) G.tickLine.until = Math.min(G.tickLine.until, G.t + 0.2); }
// Another line took the screen while the offer stands: once that line is done, the offer's line is back.
function reshow(f) {
  if (!f.owed || !f.said || f.said.dropped || (G.tickLine && G.tickLine.until > G.t)) return;
  const until = G.t + Math.max(f.owed, OFFER_RESHOW);
  f.owed = 0; f.said.until = until; f.said.t0 = G.t; f.until = Math.max(f.until, until);
  G.tickLine = f.said;
  const cueAt = G.switchPromptAt;                   // (one at a time: the cue asks again once this line is done)
  if (G.switchPrompt && !G.tips?.switched && cueAt != null && cueAt < until && G.t - cueAt <= CUE_FOR) G.switchPromptAt = until;
}
function take(k, p) {
  const late = !k.offer && k.gone && G.t - k.gone.at <= OFFER_GRACE ? k.gone.f : null;
  const f = k.offer || late;
  k.gone = null;
  if (!ready()) { feed(G.op.down > 0 ? `${Nm.max} cannot answer {offer}: he is down for ${Math.ceil(G.op.down)}s.` : `${Nm.max} cannot answer {offer}: his ${Nm.scripts} are paused ({resume}).`, 'warn'); return; }
  // No offer standing: a small mark over her every time (his line has a gap, so a second press used to show nothing).
  if (!f) {
    const cur = G.tickLine && G.t < G.tickLine.until ? G.tickLine : null;
    // His "nothing" still up: the mark again, not "nothing" a second time. An urgent line of his up (a defence, "Seen
    // again"): it stays, and the "nothing" is said quietly under the objective.
    if (cur && cur.text === NONE_LINE) { nothingNow(p); G.nope = null; return; }
    if (cur && cur.urgent) { nothingNow(p); return; }
    nothingNow(p);
    if (tickSay(NONE_LINE, { again: true, dur: 3, key: 'none', gap: 5 })) G.nope = null;
    return;
  }
  if (f.cost > G.op.slack) { tickSay('I am dry. Give me a few seconds.', { again: true, dur: 3 }); sfx('deny'); return; }
  if (!f.o.when(p)) { if (k.offer === f) k.offer = null; k.offerT = 3; tickSay('Too late for that one.', { again: true, dur: 3 }); return; }
  G.op.slack -= f.cost;
  k.offer = null; k.offerT = OFFER_GAP;
  emit('offerTaken', f.id);                         // the lessons (src/lessons.js L11, L15)
  const line = f.o.does(p);
  G.floaters.push({ x: p.x, y: p.y, up: 26, owner: p, text: `${Up.max} · ` + f.label, t: 0, life: 1 });
  tickSay(line, { again: true, dur: 4, log: true });
  sfx('weave');
}

/* ---------- his voice ---------- */

function wire() {
  listen('ask', n => askMax(Number(n) || 0));      // her number keys (src/player.js)
  listen('guard', u => {
    const p = G.player;
    if (!p || u.target !== p || G.realm !== 'sim') return;
    const d = compass(p, u);
    if (u.host) tickSay(`It just put on ${u.host.bot ? `${poss(u.host.name)} stand-in` : u.host.name}. ${d[0].toUpperCase() + d.slice(1)} of you, and walking.`, { key: 'worn', gap: 3, urgent: true });
    else if (u.variant === 'caller') tickSay(`Caller, ${d}. Drop it before it finishes the sentence.`, { key: 'caller', gap: 6, urgent: true });
    else if (u.variant === 'bulwark') tickSay(`Big one, ${d}. Do not punch it. Kick it, or leave it to me.`, { key: 'bulwark', gap: 6, urgent: true });
  });
  // The defence's call is about this moment: drawn under the CONTROL HEARD banner, and gone with the defence (Batch I:
  // held behind the banner it came 6 s late, sometimes after the fight).
  listen('stand', (a, n) => tickSay(`${n} coming for ${a.name}. Stand on top of them. Anything behind you, I will call.`, { key: 'stand', now: true, while: () => G.stand?.who === a }));
  // (The IS STEADY banner has just said it: he does not say it again, he says what he will do. Batch I.)
  listen('steady', a => tickSay('Good. Now the tower. I have your back the whole way.', { key: 'steady', while: () => !!a.follow && !a.out && a.alive !== false }));
  listen('resettle', a => tickSay(`It has ${a && a.name ? a.name : 'them'} again. Not your fault. Next one.`, { key: 'lost', dur: 4 }));
}
let wired = false;

export function updateTick(dt) {
  const p = G.player, k = G.tick || (initTick(), G.tick);
  if (!wired) { wired = true; wire(); }
  if (!G.op.unlocked || G.stage < 4 || G.realm !== 'sim' || !p || p.away) {
    // (Not a silent key, Batch I: in the Hall, where swap() has her City body away, his word; playing Max, nothing.)
    if (G.op.unlocked && p && G.started && G.control === 'wren' && hit('KeyY')) {
      if (G.realm === 'real') nothingNow(null, NOTHING_HALL);
      else if (!p.away) nothingNow(p);
    }
    hush(k.offer); k.offer = null; return;
  }
  const us = onWren(), heat = G.heat.get('player') || 0;
  // A blow winding up where she is not looking.
  for (const u of us) {
    if (u.atk.phase !== 'windup' || dist(u, p) > 130) continue;
    const a = Math.atan2(u.y - p.y, u.x - p.x) - p.facing;
    if (Math.cos(a) < -0.2 && us.length > 1) { tickSay('Behind you!', { dur: 1.6, key: 'behind', gap: 20, urgent: true }); break; }
  }
  if (k.was < 30 && heat >= 30) tickSay('It is looking your way. Break the line: a corner, a roof, anything. They never look up.', { key: 'heat', gap: 45 });
  k.was = heat;
  if (p.roof && us.length) tickSay('Good. Stay high. They path like furniture.', { key: 'roof', gap: 90, dur: 4 });
  // Hurt and hunted: if a script of his adds a hold to one of her keys, he names the key (when he can pay for both).
  const h = scriptAdds().find(a => a.verb === 'hold' && unlocked(hackAt(a.n)));
  if (p.hp < 35 && us.length && ready() && h && h.cost + HACKS[hackAt(h.n)].cost <= G.op.slack && !(G.hold > 0)) tickSay(`You are leaking. {ask${h.n}} and I hold them while I do it. I am good for it.`, { key: 'low', gap: 40, dur: 4 });

  // The offer: one at a time, on the clock, and not while he is down or the loom is paused.
  // Y first: a press on the offer's last frame takes it (it used to run out just before the key was read).
  if (hit('KeyY')) take(k, p);
  const f = k.offer;
  if (f) f.stale = !f.lesson && !f.o.when(p) ? (f.stale || 0) + dt : 0;
  if (f?.owed && (f.held || 0) < OFFER_FOR) { f.until += dt; f.held = (f.held || 0) + dt; }   // its line is off: its clock waits (a while)
  if (f && (G.t > f.until || !ready() || f.stale > OFFER_STALE)) withdraw(k, f.stale > OFFER_STALE ? 'stale' : G.t > f.until ? 'time' : 'down');
  if (k.offer) reshow(k.offer);
  if (!k.offer && ready()) {
    k.offerT -= dt; k.scanT -= dt;
    if (k.offerT <= 0 && k.scanT <= 0) { k.scanT = 0.5; scanOffers(k, p); }
  }
}

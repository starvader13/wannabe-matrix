// Batch I stream iMsg, played on the real game (the review of iMsg): the HUD's own turn-taking (src/ui/notices.js
// takeTurns, every frame, so lines keep time as in the browser) over the story's own calls. Her waking thought goes
// first and Control still speaks; a fight tip goes first and Max's instructions still come; the step-5 opening shows
// every line of the script, her father's empty table too; Max's defence call ends with the defence; a line nobody saw
// does not count as said; the hint ladder after a Continue; news that tells her what to do is not lost to age.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 7;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G, emit, tally, think } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const ST = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const TK = await import(S + 'tick.js');
const BN = await import(S + 'banners.js');
const P = await import(S + 'pace.js');
const GD = await import(S + 'guide.js');
const CP = await import(S + 'checkpoint.js');
const { takeTurns, turn } = await import(S + 'ui/notices.js');
const { ARRIVAL } = await import(S + 'script/climax.js');
const SP = await import(S + 'script/spine.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(24); ag.spawnOda(); initHall(); ST.initStory();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, dialog: null, fade: null });
G.op.unlocked = true;

const D = { real: false };
function fresh(stage = 4) {
  BN.resetBanners(); P.resetPace();
  TK.updateTick(0);                                // (wires his listeners, as the first frame of play does)
  G.ushers.length = 0; G.feed.length = 0; G.dialog = null; G.stage = stage; G.realm = 'sim'; G.control = 'wren'; G.watch = null;
  G.beat = null; G.stand = null; G.tickLine = null; G.tallyLine = null; G.thought = null; G.banner = null; G.registrar = null; G.voice = null;
  G.op.down = 0; G.op.unlocked = true; p.ko = 0; p.away = false; G.won = false;
  (G.story ??= {}).maxNamed = true; TK.initTick(); useDevice('keys');
  G.t += 100; takeTurns(D);
}
// The HUD's frames (and the banners' own clock, as src/story.js runs it): which lines got on screen, and for how long.
const seen = new Map();
function frames(secs, dt = 1 / 30, each = null) {
  for (let t = 0; t < secs; t += dt) {
    G.t += dt; BN.updateBanners(); takeTurns(D); each?.();
    for (const v of P.VOICES) if (turn.show[v] && G[v]) seen.set(G[v].text, (seen.get(G[v].text) || 0) + dt);
  }
}
const readOK = text => (seen.get(text) || 0) >= P.readFor(text) - 0.1;

test('her waking thought goes first, for its read time; then Control is shown, not dropped (story.js dream)', () => {
  fresh(1); seen.clear();
  const tl = tally('A dream. Nothing you need to think about, Iris. Go back to sleep, it is ten past four.', 9);
  const th = think(SP.DREAM_IRIS, 11, { first: true, story: true });
  frames(1);
  assert.ok(turn.show.thought && !turn.show.tallyLine, 'her thought first');
  frames(14);
  assert.ok(readOK(th.text), 'her thought read');
  assert.ok(!tl.dropped, `Control's line not dropped (${tl.dropped})`);
  assert.ok(readOK(tl.text), `Control's line shown long enough (${(seen.get(tl.text) || 0).toFixed(1)} s)`);
});

test('a fight tip goes before Max, for its read time only: his instruction is shown after it, not dropped', () => {
  fresh(5); seen.clear();
  const tk = TK.tickSay('Half way. It is slowing. Finish it.', { dur: 6, log: true }), t0 = G.t;
  const th = think('Its shoulder drew back. Wait for the lunge, then {dodge} as it lands.', 7, { now: true, tip: true });
  frames(0.5);
  assert.ok(turn.tip && turn.show.thought && !turn.show.tickLine, 'the tip first');
  let tkAt = null;
  frames(10, undefined, () => { if (tkAt == null && turn.show.tickLine && G.tickLine === tk) tkAt = G.t; });
  assert.ok(readOK(th.text), 'the tip read');
  assert.ok(tkAt != null && tkAt - t0 < P.readFor(th.text) + 0.6, `Max is on once the tip has been read, not when it runs out (${tkAt && (tkAt - t0).toFixed(1)} s)`);
  assert.ok(!tk.dropped, `Max's instruction not dropped (${tk.dropped})`);
  assert.ok(readOK(tk.text), `Max's instruction shown long enough (${(seen.get(tk.text) || 0).toFixed(1)} s)`);
});

test('the step-5 opening, played through the HUD: every line of the script is shown, her father\'s empty table too', () => {
  fresh(4); seen.clear();
  const dad = G.residents.find(r => r.kin);
  assert.ok(dad, 'her father is in the street');
  dad.awake = false; dad.away = false;
  ST.setStage(5);
  assert.ok(G.registrar && G.registrar.host, 'the Warden walks in wearing someone');
  const lines = [G.tallyLine, G.tickLine, G.thought, ...P.queued('tallyLine'), ...P.queued('tickLine'), ...P.queued('thought')].filter(l => l && l.story);
  assert.ok(lines.some(l => l.text === ARRIVAL.think), 'her thought about the empty table was said');
  frames(45);
  for (const l of lines) {
    assert.ok(!l.dropped, `dropped (${l.dropped}): "${l.text.slice(0, 60)}"`);
    assert.ok(readOK(l.text), `shown ${(seen.get(l.text) || 0).toFixed(1)} s: "${l.text.slice(0, 60)}"`);
  }
  assert.ok((seen.get(ARRIVAL.think) || 0) > 0 && !G.thought?.dropped, 'the table');
});

test("Max's defence call ends with the defence; his steady line is said while they follow, and goes when they stop", () => {
  fresh(4); seen.clear();
  const a = G.residents.find(r => !r.kin);
  G.stand = { who: a };
  emit('stand', a, 2);
  const call = G.tickLine;
  assert.match(call.text, /2 coming for/);
  frames(0.5);
  G.stand = null; frames(0.1);
  assert.equal(call.dropped, 'over', 'the defence is over: so is its call');
  a.follow = true; a.out = false;
  emit('steady', a);
  const st = [G.tickLine, ...P.queued('tickLine')].find(l => /Now the tower/.test(l?.text || ''));
  assert.equal(st.text, 'Good. Now the tower. I have your back the whole way.', 'his line does not say the banner again');
  a.follow = false; frames(0.2);
  assert.equal(st.dropped, 'over');
});

test('a line of Max\'s dropped unseen was never said: he may say it again, and one he logs comes back to the feed', () => {
  fresh(4);
  const a = TK.tickSay('Too far from the console. Walk back towards it, and quickly please.', { dur: 9 });
  frames(0.3);
  const b = TK.tickSay('Behind you, three of them, take the alley on the left right now.', { dur: 9, log: true, key: 'k1', gap: 60 });
  assert.equal(TK.saidLately(b.text), true, 'counted as said while it waits');
  G.stage = 5; frames(0.2);                       // its step is over before it came up: dropped unseen
  assert.ok(b.dropped && !b.seen, 'dropped unseen');
  assert.equal(TK.saidLately(b.text), false, 'not counted as said');
  assert.ok(TK.tickSay('Something else, keyed.', { key: 'k1', gap: 60 }), 'its key is free again');
  assert.equal(G.feed[0]?.text === `Max: ${b.text}` || G.feed.some(f => f.text === `Max: ${b.text}` && !f.seenT), true, 'logged: back in the feed, unread');
  assert.ok(a);
});

test('after a Continue the help ladder starts at rung 1 (a save loaded in step 0); a new game at rung 0', () => {
  fresh(0); G.clues = []; G.realm = 'sim';
  const save = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
  ST.resumeStory(save);
  assert.equal(G.guide.resume, true, 'resumeStory marks it');
  GD.updateGuide(0.05, [['clock', 1]]);
  assert.equal(G.guide.rung, 1, 'the first nudge at once');
  GD.resetGuide(); GD.updateGuide(0.05, [['clock', 1]]);
  assert.equal(G.guide.rung, 0, 'a new game waits');
});

test('news that says what to do is not dropped for waiting behind other banners; dropped once it no longer holds', () => {
  fresh(4);
  const a = G.residents.find(r => !r.kin);
  a.follow = true; a.out = false;
  BN.banner({ title: 'CONTROL HEARD · 3 Watchers coming for Elias', text: 'x' }, 'urgent');
  BN.banner({ title: `${a.name.toUpperCase()} IS STEADY`, text: `Walk ${a.name} to the clock tower.`, how: true, holds: () => !!a.follow && !a.out }, 'news');
  frames(5.5);
  BN.banner({ title: 'EVERYONE STOPS', text: 'y' }, 'urgent');
  let upAt = null;
  frames(8, undefined, () => { if (upAt == null && /STEADY/.test(G.banner?.title || '')) upAt = G.t; });
  assert.ok(upAt != null, 'up after two urgent banners, over 11 s after it was asked for');
  fresh(4);
  BN.banner({ title: 'CONTROL HEARD', text: 'x' }, 'urgent');
  BN.banner({ title: `${a.name.toUpperCase()} WAS PUT BACK TO SLEEP`, text: 'Talk to them again.', how: true, holds: () => !a.follow }, 'news');
  a.follow = true; frames(7);
  assert.ok(!/PUT BACK/.test(G.banner?.title || '') && !BN.bannerQueued(/PUT BACK/), 'no longer true: never shown');
});

test('the camp meeting Max passed on stays in the objective until she has been (src/story.js MEETING_TAIL)', () => {
  fresh(4);
  const c = G.camp;
  assert.ok(c, 'the camp');
  const was = { queue: c.queue.slice(), relayed: c.relayed, metVisit: c.metVisit };
  try {
    c.queue.length = 0; c.queue.push({ id: 'test' }); c.metVisit = false; c.relayed = new Set();
    ST.updateStory(1 / 60);
    assert.ok(!G.objective.endsWith(ST.MEETING_TAIL), 'not before Max has said it');
    c.relayed.add('meet:' + (c.visits || 0));
    ST.updateStory(1 / 60);
    assert.ok(G.objective.endsWith('  ·  the camp is meeting at the lamp'), G.objective);
    c.metVisit = true; ST.updateStory(1 / 60);
    assert.ok(!G.objective.endsWith(ST.MEETING_TAIL), 'gone once she has been');
  } finally { c.queue.length = 0; c.queue.push(...was.queue); c.relayed = was.relayed; c.metVisit = was.metVisit; G.stand = null; }
});

test('a fight tip nobody saw in 1.5 s is let go, and given again the next time the move comes (src/story.js tips)', () => {
  fresh(4); G.tips = {};
  const u = { kind: 'usher', target: p, leaving: false, alive: true, atk: { phase: 'windup' }, x: p.x + 40, y: p.y, hp: 10, maxHp: 10 };
  G.ushers.push(u);
  G.banner = { t0: G.t, title: 'CONTROL HEARD', life: 6 };      // a warning has the screen: the tip waits, and runs out
  ST.updateStory(1 / 60);
  const tip = G.thought;
  assert.match(tip?.text || '', /shoulder/i, 'the windup tip');
  frames(2);
  assert.equal(tip.dropped, 'late', 'not seen within 1.5 s: dropped');
  assert.ok(!G.tips.windup, 'free to come again');
  G.banner = null;
  ST.updateStory(1 / 60);
  assert.match(G.thought?.text || '', /shoulder/i, 'given again');
  assert.notEqual(G.thought, tip);
  G.ushers.length = 0;
});

test('a line of Max\'s unsaid while still waiting its turn is taken out of the queue, and its introduction with it (src/tick.js unsay)', () => {
  fresh(4);
  TK.tickSay('Something he is in the middle of saying, a sentence long enough to hold the floor.', { dur: 9 });
  frames(0.3);
  G.story.maxNamed = false;
  const ask = TK.tickSay('Press {tick}. I will show you your street from up here.', { dur: 8 });
  assert.ok(ask && ask.naming && P.queued('tickLine').includes(ask), 'queued behind the first, introducing him');
  assert.equal(G.story.maxNamed, true);
  TK.unsay(ask);
  assert.ok(!P.queued('tickLine').includes(ask), 'out of the queue');
  assert.equal(TK.maxUnnamed(), true, 'not counted named: the next line introduces him');
  assert.equal(G.story.maxNamed, true, 'the story itself untouched');
  frames(12);
  assert.ok(!seen.has(ask.text), 'never comes up');
});

// Low pass (Y): Max's "Press Y" line lives and dies with his offer. Withdrawn while his scripts are paused, the line
// ends too (it used to stay up); another line of his that takes the screen while the offer stands gives it back
// when done, so the prompt is never lost while Y still works. Both fail on bc1bd22.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { useDevice, pressed, endFrame } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const HK = await import(S + 'hacks.js');
const TK = await import(S + 'tick.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
HK.initHacks(); TK.initTick();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null, registrar: null });
useDevice('keys');

const shown = () => G.tickLine && G.t < G.tickLine.until ? G.tickLine.text : null;
const idle = (dt = 1 / 60) => { G.t += dt; TK.updateTick(dt); endFrame(); };
const y = (dt = 1 / 60) => { G.t += dt; pressed.add('KeyY'); TK.updateTick(dt); endFrame(); };
// One of his offers, made the way he makes them (its line said through tickSay, and kept as its own).
function offer(until = 9) {
  const k = G.tick; let took = 0;
  Object.assign(G.op, { unlocked: true, auto: true, down: 0, slack: 80 });
  k.offer = { id: 'exit', label: 'DOOR OUT', cost: 10, until: G.t + until, o: { when: () => true, does: () => { took++; return 'Door is open.'; } } };
  // (again: the same offer line in test after test, seconds apart; in play scanOffers waits out REPEAT_GAP itself.)
  assert.ok(TK.tickSay('There is a door near them.  Press {offer}.', { dur: 6, again: true })); k.offer.said = G.tickLine;
  return () => took;
}
const PROMPT = /Press \{offer\}/;

test('his offer withdrawn while his scripts are paused: its "Press Y" line ends with it', () => {
  idle(); offer(); assert.match(shown(), PROMPT);
  G.op.auto = false;                                // pause menu: Pause scripts
  idle();
  assert.equal(G.tick.offer, null, 'the offer is withdrawn');
  for (let i = 0; i < 20; i++) idle();
  assert.equal(shown(), null, 'and its line is gone, not left up for seconds');
  // Max down: the same.
  idle(); G.tick.offerT = 99; offer(); G.op.down = 5; idle(); for (let i = 0; i < 20; i++) idle();
  assert.equal(G.tick.offer, null); assert.equal(shown(), null);
  // Iris off the street (the Hall): the same.
  G.op.down = 0; offer(); p.away = true; idle(); for (let i = 0; i < 20; i++) idle(); p.away = false;
  assert.equal(G.tick.offer, null); assert.equal(shown(), null);
  // A line of his that is not the offer's is left alone when the offer goes.
  offer(); TK.tickSay('Behind you!', { again: true, dur: 3 }); G.op.auto = false; idle(); for (let i = 0; i < 20; i++) idle();
  assert.equal(G.tick.offer, null); assert.equal(shown(), 'Behind you!');
  G.op.auto = true; G.tickLine = null;
});

test('another line of his while the offer stands: one line at a time, then the "Press Y" line is back while Y still works', () => {
  G.tickLine = null; G.tick.offerT = 99; idle();
  const took = offer(9);
  idle(1);
  TK.tickSay('Behind you!', { again: true, dur: 1.6 });
  assert.equal(shown(), 'Behind you!', 'the warning takes the screen (one line, never two)');
  idle(); assert.equal(shown(), 'Behind you!', 'and keeps it while it lasts');
  for (let i = 0; i < 100; i++) idle();             // 1.6 s on
  assert.ok(G.tick.offer, 'the offer still stands');
  assert.match(shown(), PROMPT, 'its line is back');
  // A long story line that outlasts the offer's clock: the offer waits for its line to be seen again.
  idle(1); TK.tickSay('Head count. Get above them.', { again: true, dur: 7, log: true });
  for (let i = 0; i < 7 * 60 + 2; i++) idle();
  assert.ok(G.tick.offer, 'still standing after the long line (it was owed its time on screen)');
  assert.match(shown(), PROMPT);
  assert.ok(G.tickLine.until - G.t >= TK.OFFER_RESHOW - 0.1 && G.tick.offer.until >= G.tickLine.until, 'shown long enough to read, and Y good for as long');
  y(); assert.equal(took(), 1, 'Y takes it'); assert.equal(shown(), 'Door is open.');
  // Taken or withdrawn, it never comes back.
  for (let i = 0; i < 6 * 60; i++) idle();
  assert.doesNotMatch(shown() || '', PROMPT);
  // Its line running out on its own (dur 6 of an offer of 9) is not a line put aside: no re-show.
  G.tick.offerT = 99; offer(9); for (let i = 0; i < 6.5 * 60; i++) idle();
  assert.ok(G.tick.offer); assert.equal(shown(), null, 'nothing pushed it aside, so nothing to give back');
  G.tick.offer = null; G.tickLine = null;
});

test('review fixes: a mashed line cannot hold the offer for ever; the re-shown line fades in; the Tab cue waits for it', async () => {
  const { CUE_LIFE } = await import(S + 'ui/layers.js');
  G.tickLine = null; G.tick.offerT = 99; G.switchPrompt = false; idle();
  offer(9);
  // "I am dry" every 2 s (a line that never goes idle): the clock waits only so long, then the offer runs out.
  let gone = false;
  for (let i = 0; i < 40 * 60 && !gone; i++) { if (i % 120 === 0) TK.tickSay('I am dry.', { again: true, dur: 3 }); idle(); gone = !G.tick.offer; }
  assert.ok(gone, 'withdrawn in the end (its clock held at most OFFER_FOR more)');
  // Re-shown: it fades in again rather than snapping on at full.
  G.tickLine = null; G.tick.offerT = 99; offer(9); idle(1);
  TK.tickSay('Behind you!', { again: true, dur: 1 }); for (let i = 0; i < 62; i++) idle();
  assert.match(shown(), PROMPT); assert.ok(G.t - G.tickLine.t0 < 0.2, 'its fade starts again');
  // The first-time Tab cue (due as the other line ended) waits until the re-shown line is done.
  G.tickLine = null; G.tick.offer = null; G.tick.offerT = 99; offer(9); idle(1);
  G.switchPrompt = true; G.tips = { ...(G.tips || {}) }; delete G.tips.switched;
  TK.tickSay('Press {tick}. I will show you your street from up here.', { dur: 2 }); G.switchPromptAt = G.tickLine.until;
  for (let i = 0; i < 2 * 60 + 2; i++) idle();
  assert.match(shown(), PROMPT);
  assert.ok(G.switchPromptAt >= G.tickLine.until - 1e-9, 'the cue waits for the line, one at a time');
  assert.ok(CUE_LIFE === 20, 'CUE_FOR in src/tick.js follows CUE_LIFE');
  G.switchPrompt = false; G.tick.offer = null; G.tickLine = null;
});

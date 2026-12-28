// Batch I stream iMsg, message timing (run9/briefs/batchI-plan.md): every line the player needs is shown in time and
// long enough to read, nothing stale arrives late, nothing contradicts the moment. src/pace.js (deadlines, read time,
// cut lines back from their start), src/banners.js (old news and passed lessons dropped, two lessons folded into one
// card, a line being read finishes first), the phone's words (src/prompts.js), pages read before (src/readpages.js),
// the hint ladder on Continue (src/guide.js), and the story's lines (src/tick.js, src/story.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const { G, tally, think } = await import(S + 'state.js');
const P = await import(S + 'pace.js');
const BN = await import(S + 'banners.js');
const RP = await import(S + 'readpages.js');
const { device } = await import(S + 'input.js');
const PR = await import(S + 'prompts.js');
const GD = await import(S + 'guide.js');
const ST = await import(S + 'story.js');

const reset = () => {
  P.resetPace(); BN.resetBanners();
  Object.assign(G, { t: 100, stage: 4, realm: 'sim', banner: null, tallyLine: null, tickLine: null, thought: null, stand: null, dialog: null, filing: null, beat: null, fade: null, voice: null, registrar: null });
};
// One HUD frame: the voices on screen this frame (as takeTurns decides), then time moves on.
const frame = (shown, dt = 0.1) => { P.paceLines(dt, shown); G.t += dt; };
const run = (secs, shown) => { for (let t = 0; t < secs - 1e-9; t += 0.1) frame(shown); };
const ALL = { tallyLine: true, tickLine: true, thought: true };

/* ---------- A2: deadlines and read time (src/pace.js) ---------- */

test('read time is at least 2.5 s, and longer for a long line at 17 letters a second', () => {
  assert.equal(P.readFor('Go.'), 2.5);
  const long = 'x'.repeat(170);
  assert.equal(P.readFor(long), 10);
  assert.equal(P.readFor('{dodge}'), 2.5, 'a key counts as a short word');
});

test('without the HUD (headless) a new line replaces the last at once, as it always did', () => {
  reset();
  const a = tally('First thing she says, quite a long sentence.', 6);
  const b = tally('Second thing.', 6);
  assert.equal(G.tallyLine, b); assert.notEqual(G.tallyLine, a);
  assert.equal(P.queued('tallyLine').length, 0);
});

test('with the HUD, a line not yet read is not cut: the next waits behind it, then gets its own time', () => {
  reset(); frame({});
  const a = tally('Please do not wake them. They asked for this, and I promised.', 4);
  frame(ALL);
  const b = tally('There is nothing out that way, Iris.', 4);
  assert.equal(G.tallyLine, a, 'the first is still up');
  assert.deepEqual(P.queued('tallyLine'), [b]);
  run(P.readFor(a.text) + 0.5, ALL);
  assert.equal(G.tallyLine, b, 'the second comes up after');
  assert.ok(a.seen >= P.readFor(a.text) - 0.1, `the first had its read time (${a.seen.toFixed(1)} s)`);
  assert.ok(G.tallyLine.until - G.t >= 3, 'and the second its own time from when it came up');
});

test('a line shown later than it was said still gets its full read time', () => {
  reset(); frame({});
  const a = tally('A sentence with more than forty letters in it, said briefly.', 1);
  run(0.5, {});                                    // said but not on screen (a banner had it)
  frame(ALL);
  assert.ok(a.until - G.t >= P.readFor(a.text) - 0.2, 'until pushed out to its read time');
});

test('a line nobody saw in time is dropped, not shown late (chatter 8 s, a thought 10 s, a line of the story 20 s)', () => {
  reset(); frame({});
  const a = tally('Chatter.', 60), b = think('A thought of hers.', 60), c = tally('x', 60, { story: true });
  assert.equal(a.dl, P.PACE.soon); assert.equal(b.dl, P.PACE.thought); assert.equal(c.dl, P.PACE.story);
  G.tallyLine = a;
  run(P.PACE.soon + 0.3, {});
  assert.equal(a.dropped, 'late');
  assert.ok(P.dropped.some(d => d.text === 'Chatter.' && d.why === 'late'));
});

test('a line about this moment waits 3 s at most; a fight tip 1.5 s, and it is let go to be said another time', () => {
  reset(); frame({});
  const warn = tally('Behind you!', 9, { now: true });
  assert.equal(warn.dl, P.PACE.now);
  let gone = false;
  const tip = think('Its shoulder drew back. Wait for the lunge.', 6, { now: true, tip: true, onDrop: () => { gone = true; } });
  assert.equal(tip.dl, P.PACE.tip);
  run(1.7, {});
  assert.equal(tip.dropped, 'late'); assert.ok(gone, 'the tip is free to fire again (src/story.js resets tips[id])');
  assert.match(src('story.js'), /now: true, tip: true, onDrop: \(\) => \{ tips\[id\] = false; \}/, 'the fight tips use it');
});

test('a line whose moment has passed (while) is dropped the frame it stops holding', () => {
  reset(); frame({});
  let on = true;
  const l = tally('2 coming for Bas. Stand on top of them.', 6, { while: () => on });
  frame(ALL); on = false; frame(ALL);
  assert.equal(l.dropped, 'over');
});

test('a warning goes in front of a line being read; that line comes back after it from its start', () => {
  reset(); frame({});
  const a = tally('Every mind you take, the afternoon gets a little shorter.', 6);
  run(1, ALL);
  const w = tally('Behind you!', 2, { urgent: true });
  assert.equal(G.tallyLine, w);
  assert.equal(P.queued('tallyLine')[0], a, 'back at the front of the queue');
  assert.ok(a.cut, 'marked cut: shown again from its start, never its tail');
  run(P.readFor(w.text) + 0.3, ALL);
  assert.equal(G.tallyLine, a);
  frame(ALL);
  assert.ok(a.until - G.t >= P.readFor(a.text) - 0.3, 'its whole read time again');
});

test('the queue holds three: the oldest waiting is dropped as late', () => {
  reset(); frame({});
  tally('Holding the floor for a good while yet, this one.', 9); frame(ALL);
  const lines = ['one', 'two', 'three', 'four'].map(t => tally(t, 5));
  assert.equal(P.queued('tallyLine').length, 3);
  assert.equal(lines[0].dropped, 'late');
});

test('a line from another step of the story, not on screen, is dropped when the step changes', () => {
  reset(); frame({});
  const l = think('They all turned at once.', 9);
  G.stage = 5; frame({});
  assert.equal(l.dropped, 'over');
});

/* ---------- A3, A5, A6: banners (src/banners.js) ---------- */

test('news not up within 8 s of being asked for is dropped (A3: PUT BACK came back 15 s later)', () => {
  reset();
  BN.banner({ title: 'FLYING KICK', text: 'x' }, 'teach'); G.t += 0.5;
  G.stand = { who: {} };                           // the teaching banner waits out a defence; the news does not
  BN.banner({ title: 'RAVI WAS PUT BACK TO SLEEP', text: 'y' }, 'news');
  assert.match(G.banner.title, /PUT BACK/, 'news takes the screen from a lesson');
  G.t += 2; BN.updateBanners();
  BN.banner({ title: 'CONTROL HEARD', text: 'z' }, 'urgent');
  G.t += BN.NEWS_FRESH + 1; BN.updateBanners();
  G.banner = null; BN.updateBanners();
  assert.ok(!BN.bannerQueued(/PUT BACK/), 'not brought back once old');
});

test('a teaching banner waits out the Warden and a talk, and is dropped once its step has passed (A6)', () => {
  reset(); G.stage = 5;
  G.registrar = { alive: true };
  BN.banner({ title: 'PALM STRIKE', text: 'x' }, 'teach');
  BN.updateBanners();
  assert.equal(G.banner, null, 'not during the Warden');
  G.registrar = null; G.dialog = { pages: ['a'] }; BN.updateBanners();
  assert.equal(G.banner, null, 'not during a talk');
  G.dialog = null; G.stage = 6; BN.updateBanners();
  assert.equal(G.banner, null); assert.equal(BN.bannersWaiting(), 0, 'its step passed: dropped');
});

test('two teaching banners waiting are folded into one card, up for longer; a checkpoint keeps both (A6)', () => {
  reset(); G.stand = { who: {} };
  BN.banner({ title: 'FOCUS', text: 'Stand in the gap.' }, 'teach');
  BN.banner({ title: 'FLYING KICK', text: 'Off a wall.' }, 'teach');
  G.stand = null; BN.updateBanners();
  assert.equal(G.banner.title, 'FOCUS  ·  FLYING KICK');
  assert.equal(G.banner.text, 'Stand in the gap. Off a wall.');
  assert.equal(BN.lifeOf(G.banner), BN.FOLD_LIFE);
  assert.deepEqual(BN.bannersWord().map(b => b.title), ['FOCUS', 'FLYING KICK']);
});

test('a line being read holds the next banner (teach 6 s, news 3 s at most), not a warning (A3, A15)', () => {
  reset(); frame({});
  tally('Good. Now the tower. I have your back the whole way, all of it.', 6); frame(ALL);
  BN.banner({ title: 'BAS IS STEADY', text: 'x' }, 'news');
  assert.equal(G.banner, null, 'held while the line is read');
  run(BN.NEWS_CHAIN + 0.2, ALL); BN.updateBanners();
  assert.match(G.banner?.title || '', /STEADY/, 'up within NEWS_CHAIN');
  reset(); frame({});
  tally('Good. Now the tower. I have your back the whole way, all of it.', 6); frame(ALL);
  BN.banner({ title: 'CONTROL HEARD', text: 'x' }, 'urgent');
  assert.match(G.banner?.title || '', /CONTROL HEARD/, 'a warning goes up at once');
});

/* ---------- A4: phone words (src/prompts.js) ---------- */

// The labels on a phone's buttons (src/touch.js NAMES, src/ui/hud's MENU, the gold offer, the close X).
const ON_SCREEN = ['DODGE', 'STRIKE', 'KICK', 'FOCUS', 'SHOOT', 'STOP', 'HACKS', 'IRIS', 'MAX', 'Interact', 'Fighters', 'Menu', 'gold', 'Close'];
test('every touch hint names a button by a label that is on the screen (A4)', () => {
  const was = device.kind; device.kind = 'touch'; device.epoch = (device.epoch || 0) + 1;
  try {
    for (const name of Object.keys(PR.PROMPTS)) {
      const said = PR.spoken(`Press {${name}}.`);
      const named = [...said.matchAll(/the (\w+) button/g)].map(m => m[1]);
      for (const n of named) assert.ok(ON_SCREEN.some(l => l.toUpperCase() === n.toUpperCase()), `{${name}} on a phone says "${said}": no button reads ${n}`);
      assert.doesNotMatch(said, /Max's button|Max button \d|the Tick/i, `{${name}}: an old name`);
    }
    assert.equal(PR.spoken('{tick}'), 'the MAX button');
    assert.equal(PR.spoken('{ask5}'), 'the HACKS button, then 5');
    assert.equal(PR.spoken('Press {offer}.'), 'Tap the gold button.');
    assert.equal(PR.spoken('Press {fighter}.'), 'Tap HACKS and choose Fighters.');
    assert.equal(PR.spoken('{wren}'), 'the IRIS button');
  } finally { device.kind = was; device.epoch++; }
});

/* ---------- A14: pages read before (src/readpages.js) ---------- */

test('a page read before can be skipped, up to the first new page; the page with the choices never is (A14)', () => {
  RP.forgetPages();
  const d = { pages: ['One.', 'Two.', 'Three.', 'Choose.'], idx: 0, options: [{ label: 'a' }] };
  assert.equal(RP.canSkip(d), false, 'nothing read yet');
  RP.markRead('One.'); RP.markRead('Two.');
  assert.equal(RP.canSkip(d), true);
  assert.equal(RP.skipTo(d), 2, 'to the first page not read');
  RP.markRead('Three.'); RP.markRead('Choose.');
  assert.equal(RP.skipTo(d), 3, 'to the choices, never past them');
  d.idx = 3; assert.equal(RP.canSkip(d), false);
  const e = { pages: ['One.', 'Two.'], idx: 0 };
  assert.equal(RP.skipTo(e), -1, 'all read, no choices: to the end');
  assert.ok(RP.readBefore('Two.'), 'kept');
  RP.forgetPages(); assert.ok(!RP.readBefore('Two.'));
});

/* ---------- A13: the hint ladder on Continue (src/guide.js) ---------- */

test('after a Continue the hint ladder starts at rung 1, a new game at 0 (A13)', () => {
  reset(); G.clues = []; G.stage = 0;
  const leads = [['clock', 1]];
  GD.resetGuide(); GD.updateGuide(0.1, leads);
  assert.equal(G.guide.rung, 0, 'new game: no nudge yet');
  GD.resetGuide().resume = true; GD.updateGuide(0.1, leads);
  assert.equal(G.guide.rung, 1, 'Continue: the first nudge at once');
  assert.match(src('story.js'), /resetGuide\(\)\.resume = true/, 'resumeStory sets it');
});

/* ---------- A12, A15: the story's own words ---------- */

test('while Control has her hands the objective says so, then that they are hers again (A12)', () => {
  assert.equal(ST.STAY_WORDS.held, 'Control has your hands. It is walking you to the café');
  assert.equal(ST.STAY_WORDS.back, 'Your hands are your own again');
  assert.match(src('story.js'), /p\.auto && !stay && !\(p\.autoLock > 0\)/, 'no "fifteen seconds" taunt while her hands are locked');
});

test('the camp meeting is in the objective, not only a line up for 0.4 s (A15)', () => {
  assert.equal(ST.MEETING_TAIL, '  ·  the camp is meeting at the lamp');
  assert.match(src('story.js'), /meetingCalled\(\)\) G\.objective \+= MEETING_TAIL/);
});

test("Max's steady line does not repeat the banner, and is said only while they follow; his defence call ends with the defence (A3, A15)", () => {
  const tk = src('tick.js');
  assert.match(tk, /tickSay\('Good\. Now the tower\. I have your back the whole way\.', \{ key: 'steady', while: /);
  assert.doesNotMatch(tk, /is steady\. Now the tower/i);
  assert.match(tk, /key: 'stand', now: true, while: \(\) => G\.stand\?\.who === a/);
});

test('the stage-5 banner comes after Ruth\'s talk, and the Warden lines hold only in step 5 (A5)', () => {
  const s = src('story.js'), arc = src('arc.js');
  assert.match(s, /story: true, while: \(\) => G\.stage === 5/);
  assert.match(arc, /story: true/);
});

test('the pacing limits catch the old pacing: a late line, a lost line (tools/ux/pacing.mjs, A11)', async () => {
  const { pacing, check, LIMITS } = await import('../tools/ux/pacing.mjs');
  const row = (t, k, text) => `[${t.toFixed(1).padStart(7)}] st4 sim ${k.padEnd(5)} | ${text}`;
  const log = [
    row(10, 'SAY', 'CTRL Old news, said and shown much later.'),
    row(25, 'S_CTRL', 'Old news, said and shown much later.'),
    row(30, 'S_CTRL', 'false'),
    row(31, 'SAY', 'MAX Never shown at all.'),
    row(50, 'SAY', 'MAX A flash.'),
    row(50, 'S_MAX', 'A flash.'),
    row(50.2, 'S_MAX', 'false'),
    row(80, 'FEED', 'end'),
  ].join('\n');
  const out = pacing(log);
  assert.equal(out.late.length, 1, out.late.join('\n'));
  assert.equal(out.lost.length, 1, out.lost.join('\n'));
  assert.equal(out.flash.length, 1, out.flash.join('\n'));
  assert.deepEqual(check(out, { flash: 0, late: 0, lost: 0 }), ['flash 1 > 0', 'late 1 > 0', 'lost 1 > 0']);
  assert.ok(LIMITS.late <= 2 && LIMITS.lost <= 3);
});

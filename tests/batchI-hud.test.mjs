// Batch I, stream iCam items 2-5: pills whole on the glass, the title's rows with real gaps on phones, Max's first ask
// held back in practice, and the LESSONS page's gold box with air round its chalk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen, SIZES as TITLE_SIZES, KINDS } from '../tools/ux/title.mjs';
import { chosen, SIZES as PAGE_SIZES } from '../tools/ux/lessons.mjs';
import { onGlass, placeSpeech } from '../src/ui/boxes.js';
import { G } from '../src/state.js';
import { updateSwitching, SW } from '../src/switching.js';
import { MS } from '../src/mastery.js';
import { maxUnnamed } from '../src/tick.js';

/* ---------- item 2: a speech plate (or any word over a head) is never cut by the screen's edge ---------- */

test('item 2: a plate near the left edge of a 667x375 phone is moved in whole; one well inside is not moved', () => {
  // The play-test: a resident at the left edge said "Is it Tuesday? It feels like a Tuesday." and the plate showed "…uesday.".
  const w = 260, h = 21;
  const a = onGlass(40, 180, w, h, 667, 375, 6);
  assert.ok(a.x - w / 2 >= 6 && a.x + w / 2 <= 661, `left ${a.x - w / 2}`);
  assert.equal(a.y, 180);
  const b = onGlass(330, 180, w, h, 667, 375, 6);
  assert.deepEqual(b, { x: 330, y: 180 }, 'inside: where it was');
  const c = onGlass(650, 8, w, h, 667, 375, 6);
  assert.ok(c.x + w / 2 <= 661 && c.y - h / 2 >= 6, 'the top right corner as well');
  // a notch on the left (landscape) keeps it clear of the notch too
  const d = onGlass(10, 180, w, h, 844, 390, 6, { l: 47, r: 47, t: 0, b: 21 });
  assert.ok(d.x - w / 2 >= 53, `clear of the notch: ${d.x - w / 2}`);
  // wider than the screen: centred, not flung off one side
  assert.equal(onGlass(0, 50, 900, 20, 667, 375, 6).x, 333.5);
});

test('item 2: two speakers side by side at the edge stack, both whole', () => {
  const plates = [];
  const one = placeSpeech(20, 150, 240, 21, plates, 667, 375, 1);
  const two = placeSpeech(60, 150, 240, 21, plates, 667, 375, 1);
  for (const p of [one, two]) assert.ok(p.x - 120 >= 6 && p.x + 120 <= 661);
  assert.ok(Math.abs(one.y - two.y) >= 21, 'the later one stands above, not across');
});

test('item 2: a box whose anchor is off the screen is not pinned to the edge: nothing is placed', () => {
  // (Within half a box of the edge it is still moved in whole; further out it is someone off screen.)
  assert.ok(onGlass(-100, 180, 260, 21, 667, 375, 6), 'half off at the left: moved in');
  assert.equal(onGlass(-140, 180, 260, 21, 667, 375, 6), null, 'wholly off at the left');
  assert.equal(onGlass(820, 180, 260, 21, 667, 375, 6), null, 'off at the right');
  assert.equal(onGlass(300, -30, 260, 21, 667, 375, 6), null, 'above the top');
  assert.equal(onGlass(300, 420, 260, 21, 667, 375, 6), null, 'below the foot');
  assert.equal(placeSpeech(-400, 150, 240, 21, [], 667, 375, 1), null, 'a speaker off screen says nothing on it');
});

test('item 2: a second speaker at the top edge, no room above: the later plate goes under the earlier one, not across it', () => {
  const plates = [];
  const one = placeSpeech(300, 10, 240, 21, plates, 667, 375, 1);
  const two = placeSpeech(320, 10, 240, 21, plates, 667, 375, 1);
  assert.ok(one && two);
  assert.ok(two.y - one.y >= 21, `under it: ${one.y} then ${two.y}`);
  assert.equal(plates.length, 2);
});

/* ---------- item 3: the title's save line has room on a phone ---------- */

test('item 3: every title screen (continue, start over, the question, an ending) keeps its rows apart, under the tagline and over the foot, on phones and desktop, 100% and 130%', () => {
  for (const kind of KINDS) for (const ts of [100, 130]) for (const [w, h, dev] of [...TITLE_SIZES.map(([a, b]) => [a, b, 'touch']), [1280, 720, 'keys']]) {
    const r = screen(w, h, { textSize: ts, kind, dev }), at = `${dev} ${w}x${h} ${kind} ${ts}%`;
    assert.ok(r.parts.length >= 3, `${at}: drawn (${r.parts.map(p => p.what).join(', ')})`);
    assert.ok(r.least >= 5.9, `${at}: ${r.least.toFixed(1)} px between ${r.where}`);
    if (r.tagGap != null) assert.ok(r.tagGap >= 5.9, `${at}: ${r.tagGap.toFixed(1)} px under the tagline`);
    assert.ok(r.footGap >= (dev === 'touch' ? 11.9 : 5.9), `${at}: ${r.footGap.toFixed(1)} px over the ${dev === 'touch' ? 'foot' : 'strip of keys'}`);
    assert.equal(r.offRight, 0, at);
    assert.ok(r.notePx >= 11.99, `${at}: the floor holds (${r.notePx})`);
  }
  // the saved game's own line: 8 px clear of CONTINUE and NEW GAME on the three phones
  for (const [w, h] of TITLE_SIZES) {
    const r = screen(w, h, { kind: 'continue' });
    assert.match(r.parts.find(p => /played/.test(p.what)).what, /Waking the district · 1 of 6 freed {2}· {2}3 min played/);
    assert.ok(r.least >= 7.9, `${w}x${h}: ${r.least}`);
  }
});

test('item 3: a home bar lifts the rows clear of it (the question, the tallest screen)', () => {
  // (21: a phone's home bar on its side. 34, upright-sized, on the shortest phone: the last fallback, 4 px gaps.)
  for (const [w, h] of TITLE_SIZES) for (const bar of [21, 34]) {
    const r = screen(w, h, { kind: 'ask', safeB: bar }), plain = screen(w, h, { kind: 'ask' });
    assert.ok(r.footGap >= 11.9, `${w}x${h} bar ${bar}: ${r.footGap.toFixed(1)} px over the bar`);
    assert.ok(r.least >= (bar > 21 ? 3.9 : 5.9), `${w}x${h} bar ${bar}: ${r.least.toFixed(1)} px between ${r.where}`);
    const last = p => p.parts[p.parts.length - 1].box[3];
    assert.ok(last(r) <= last(plain) - bar + 13, `${w}x${h}: the bar moved the rows up (${last(plain).toFixed(0)} -> ${last(r).toFixed(0)})`);
  }
});

/* ---------- item 4: Max's first ask waits out a replay or a Trial ---------- */

function street() {
  G.player = G.player || { x: 0, y: 0, ko: 0, reaction: null };
  Object.assign(G, { stage: 4, realm: 'sim', control: 'wren', dialog: null, fade: null, over: null, ushers: [], tips: {}, switchPrompt: false, switchPromptAt: null, switchAge: 0, switchLine: null, swapCd: 0, t: 100 });
  G.op = G.op || {}; Object.assign(G.op, { unlocked: true, down: 0 });
  MS.run = null;
}
test('item 4: in a replay Max does not ask to be played; an ask already up is withdrawn, its line cut, and asked again after', () => {
  street();
  MS.run = { kind: 'replay', id: 'shoulder', phase: 'on' };
  for (let i = 0; i < 120; i++) { G.t += 0.1; updateSwitching(0.1, () => {}); }
  assert.equal(G.switchPrompt, false, 'no ask during the replay');
  MS.run = null;
  for (let i = 0; i < (SW.promptAfter + 1) * 10; i++) { G.t += 0.1; updateSwitching(0.1, () => {}); }
  assert.equal(G.switchPrompt, true, 'asked once the practice is over');
  const line = G.tickLine;
  assert.ok(line && /show you your street/.test(line.text || line.say || JSON.stringify(line)), 'his line is the ask');
  // A Trial starts while the ask stands: it is withdrawn, and the line ends within a blink.
  MS.run = { kind: 'trial', id: 'gap', phase: 'in' };
  updateSwitching(0.1, () => {});
  assert.equal(G.switchPrompt, false);
  assert.ok(G.tickLine.until <= G.t + 0.21, 'the line is cut short');
  MS.run = null;
});

test('item 4: if the cut line was the one where Max says who he is, he says it again when he asks again', () => {
  street(); G.story = {}; G.tickLine = null;
  for (let i = 0; i < (SW.promptAfter + 1) * 10; i++) { G.t += 0.1; updateSwitching(0.1, () => {}); }
  assert.ok(G.switchPrompt && G.story.maxNamed, 'the first ask names him');
  const first = G.tickLine.text;
  MS.run = { kind: 'replay', id: 'shoulder', phase: 'in' }; updateSwitching(0.1, () => {});
  assert.equal(maxUnnamed(), true, 'cut short: not counted said');
  assert.equal(G.story.maxNamed, true, 'and the story is untouched by the replay');
  MS.run = null;
  for (let i = 0; i < (SW.promptAfter + 1) * 10; i++) { G.t += 0.1; updateSwitching(0.1, () => {}); }
  assert.ok(G.switchPrompt, 'asked again');
  assert.equal(G.tickLine.text, first, 'with his introduction, word for word');
  assert.ok(G.story.maxNamed);
});

/* ---------- item 5: the LESSONS page's gold box keeps air round its lettering and chalk ---------- */

test('item 5: a chosen Trial with a best grade keeps 6 px clear of its gold box on every side, phones and desktop, 100% and 130%', () => {
  for (const ts of [100, 130]) for (const [w, h] of PAGE_SIZES) {
    const r = chosen(w, h, ts, w > 1000 ? 'keys' : 'touch'), at = `${w}x${h} ${ts}%`;
    assert.ok(r, at + ': a Trial is chosen');
    assert.ok(r.things.some(t => t.what === 'chalk'), at + ': the best grade is drawn');
    assert.ok(r.gap.least >= 5.9, `${at}: ${r.gap.least.toFixed(1)} px (${r.gap.worst})`);
  }
});

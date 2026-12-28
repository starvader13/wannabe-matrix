// Batch I, stream iCam items 2-5: pills whole on the glass, the title's rows with real gaps on phones, Max's first ask
// held back in practice, and the LESSONS page's gold box with air round its chalk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rows, SIZES as TITLE_SIZES } from '../tools/ux/title.mjs';
import { chosen, SIZES as PAGE_SIZES } from '../tools/ux/lessons.mjs';
import { onGlass, placeSpeech } from '../src/ui/boxes.js';
import { G } from '../src/state.js';
import { updateSwitching, SW } from '../src/switching.js';
import { MS } from '../src/mastery.js';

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

test('item 2: the 3D view draws its speech plates, words and callouts through onGlass', () => {
  const src = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(src, /placeSpeech\(qs\.x/, 'speech plates');
  assert.equal((src.match(/onGlass\(/g) || []).length >= 3, true, 'words over heads and the callouts');
  assert.doesNotMatch(src, /ctx\.fillText\(f\.text, qs\.x, y\)/, 'no plate drawn at the raw anchor');
});

/* ---------- item 3: the title's save line has room on a phone ---------- */

test('item 3: the saved game line keeps 8 px from CONTINUE and from NEW GAME, at 100% and 130% text, on three phones', () => {
  for (const ts of [100, 130]) for (const [w, h] of TITLE_SIZES) {
    const r = rows(w, h, ts), at = `${w}x${h} ${ts}%`;
    assert.ok(r.note, at + ': the save line is drawn');
    assert.match(r.note.s, /Waking the district · 1 of 6 freed {2}· {2}3 min played/);
    assert.ok(r.gapAbove >= 7.5, `${at}: ${r.gapAbove} px under CONTINUE`);
    assert.ok(r.gapBelow >= 7.5, `${at}: ${r.gapBelow} px over NEW GAME`);
    assert.ok(r.tagGap >= 7.5, `${at}: ${r.tagGap} px between "Nobody logged out." and CONTINUE`);
    assert.ok(r.roomBelow >= 12, `${at}: NEW GAME ${r.roomBelow} px from the foot`);
    assert.equal(r.offRight, 0, at);
    assert.ok(r.note.px >= 12, `${at}: the floor holds (${r.note.px} px)`);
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

/* ---------- item 5: the LESSONS page's gold box keeps air round its lettering and chalk ---------- */

test('item 5: a chosen Trial with a best grade keeps 6 px clear of its gold box on every side, phones and desktop, 100% and 130%', () => {
  for (const ts of [100, 130]) for (const [w, h] of PAGE_SIZES) {
    const r = chosen(w, h, ts, w > 1000 ? 'keys' : 'touch'), at = `${w}x${h} ${ts}%`;
    assert.ok(r, at + ': a Trial is chosen');
    assert.ok(r.things.some(t => t.what === 'chalk'), at + ': the best grade is drawn');
    assert.ok(r.gap.least >= 5.9, `${at}: ${r.gap.least.toFixed(1)} px (${r.gap.worst})`);
  }
});

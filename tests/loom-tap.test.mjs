import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G, listen } from '../src/state.js';
import { shortLoom } from '../src/console.js';
import { tapLoom } from '../src/ui/loom.js';
import { tiles } from '../src/loom_tiles.js';
import { LESSONS, phoneThreads, SOLUTIONS } from '../src/weft_book.js';
import * as D from '../src/deep.js';
import * as H from '../src/weft_host.js';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v),
} });
const events = [];
for (const event of ['lesson', 'wallDown']) listen(event, id => events.push([event, id]));
const noop = () => '';
function start(seed = 1) {
  mem.clear(); events.length = 0;
  Object.assign(G, { act: 1, player: { kind: 'player', name: 'Wren', hp: 80, alive: true }, tempExit: 0, scramble: 0 });
  Object.assign(G.op, { unlocked: true, slack: 100, slackMax: 100 });
  H.initOperator(); D.initDeep({ seed });
  const ui = tapLoom({ esc: String, plot: noop, bars: noop, play: noop, fall: noop, callsHtml: noop });
  // Resolve each press from what the short loom actually offered.
  const press = (field, value) => {
    const html = ui.html(), buttons = [...html.matchAll(/<button ([^>]*?)>(.*?)<\/button>/gs)];
    const b = buttons.find(([, attrs, label]) => field === 'choice' ? attrs.includes('data-choice') && label === String(value)
      : attrs.includes(`data-${field}="${value}"`));
    assert.ok(b && !b[1].includes('disabled'), 'missing or disabled ' + field + ' ' + value + '\n' + html);
    ui.tap({ [field]: b[1].match(new RegExp('data-' + field + '="([^"]+)"'))[1] });
  };
  return {
    page: page => ui.tap({ page }), act: a => press('tap', a), gap: i => press('gap', i),
    pick: (...vs) => vs.forEach(v => press('choice', v)), digit: n => press('digit', n),
    run: line => ui.tap({ run: line }), html: ui.html,
  };
}

test('the typing loom stays on tablets and desktops, including small windows', () => {
  globalThis.matchMedia = () => ({ matches: true });
  for (const [w, h, short] of [[667, 375, true], [390, 844, true], [1024, 768, false], [900, 520, false]]) {
    Object.assign(globalThis, { innerWidth: w, innerHeight: h });
    assert.equal(shortLoom(), short);
  }
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.innerHeight = 375;
  assert.equal(shortLoom(), false);
});

test('BOOK grades the actual programs, teaches the loose end and keeps live threads, act gates and rewards', () => {
  const ui = start(), live = structuredClone(H.operator.slots);
  ui.page('book');
  assert.match(ui.html(), /data-tap="practice"[^>]*disabled/);
  ui.pick(1); ui.act('practice');
  assert.match(ui.html(), /held for 1/); assert.equal(H.operator.done.size, 0);
  const answers = [[3], ['<', 'end'], ['g.armed'], ['onwren = yes', '>= 3', '<'],
    ['nearest @wren | first', 's.hold'], ['> 8', '?raid'], ['>=', '&cover 4', '&cover 6']];
  for (const l of LESSONS) {
    if (G.act < l.act) {
      assert.match(ui.html(), /next lesson opens/); assert.doesNotMatch(ui.html(), /data-choice/);
      G.act = l.act; ui.page('threads'); ui.page('book');
    }
    assert.ok(ui.html().includes(l.ask)); assert.doesNotMatch(ui.html(), /<textarea|<input/);
    if (l.id === 2) {
      assert.match(ui.html(), /line 1.*loose end/);
      ui.pick('<', 'stop'); ui.act('practice');
      assert.match(ui.html(), /loose end/); ui.gap(0);
    }
    for (const [i, value] of answers[l.id - 1].entries()) { ui.gap(i); ui.pick(value); }
    ui.act('practice'); assert.match(ui.html(), /PASSED/);
    assert.ok(l.unlock.every(v => H.operator.unlocked.has(v)));
    ui.act('next');
  }
  assert.match(ui.html(), /Every lesson is done/);
  assert.deepEqual(events, LESSONS.map(l => ['lesson', l.id]));
  assert.equal(G.op.slackMax, 120); assert.equal(G.op.slack, 100);
  assert.deepEqual(H.operator.slots, live);
  H.initOperator(); assert.equal(H.operator.done.size, LESSONS.length);
});

test('WALL knocks, spends hints, rejects a key and takes the corrected key through the host', () => {
  const ui = start(), d = D.deep;
  ui.page('wall'); ui.digit(0); ui.act('knock');
  assert.equal(d.knocks[0].y, 2); assert.equal(d.trace, 1.5);
  d.credits = 1; ui.act('ask'); assert.equal(d.credits, 0); assert.ok(ui.html().includes(D.WALLS[0].hints[0]));
  d.keySrc = '~ my unfinished key';
  ui.act('key'); ui.pick(6, 3, 23); ui.act('break');
  assert.equal(d.keySrc, '~ my unfinished key');
  assert.match(ui.html(), /wall wanted/); assert.equal(d.down, 0);
  assert.equal(d.fails, 1); assert.equal(d.trace, 15.5);
  ui.act('listen'); ui.act('key'); ui.gap(1); ui.pick(2); ui.act('break');
  assert.equal(d.down, 1); assert.deepEqual(events, [['wallDown', 1]]);
  assert.match(ui.html(), /THE PORCH IS DOWN/); ui.act('calls');
  const code = D.codeFor('wren', 'pace', 2);
  for (const digit of D.write(code)) ui.digit(digit);
  ui.act('poke'); assert.equal(G.op.slack, 88); assert.ok(d.calls.get(code).ok);
  ui.run('keep ' + D.write(code)); assert.deepEqual(d.kept, [code]);
  ui.run('drop ' + D.write(code)); assert.deepEqual(d.kept, []);
});

test('earned words become usable in ready threads at the same point they unlock in the editor', () => {
  start(); G.act = 3;
  const available = () => phoneThreads(H.operator.unlocked).filter(r => r.kind === 'earned');
  assert.deepEqual(available(), []);
  for (const l of LESSONS) {
    const before = available();
    assert.ok(H.practice(SOLUTIONS[l.id], l.id).passed);
    const fresh = available().filter(r => !before.includes(r));
    assert.deepEqual(fresh.map(r => r.id), l.unlock);
    for (const r of fresh) {
      assert.ok(r.src.includes('!' + r.id));
      const install = H.installSlot(0, r.src);
      assert.ok(install.ok, JSON.stringify(install.error));
    }
  }
});

test('all five walls can fall by tapping, including list knocks and Watchman readings', () => {
  const ui = start(), d = D.deep;
  ui.page('wall');
  const keys = [[6, 2, 23], [3, 2, 100, 2, 8], ['Sum above first', 3], [3, 3, 50], [12, 3, 7, 61]];
  for (const [i, key] of keys.entries()) {
    if (i === 2) {
      ui.digit(1); ui.digit(7); ui.act('erase'); ui.act('comma'); ui.digit(2); ui.act('knock');
      assert.deepEqual(d.knocks[0].x, [1, 2]);
    } else if (i === 3) {
      ui.digit(3); ui.act('knock'); ui.run('door 60'); ui.digit(3); ui.act('knock');
      assert.deepEqual(d.knocks.map(k => k.city), [{ slack: 100, door: 0 }, { slack: 70, door: 60 }]);
      assert.match(ui.html(), /slack 70 · door 60/);
    } else if (i === 4) {
      ui.act('knock'); assert.deepEqual(d.knocks[0].x, []); assert.equal(d.knocks[0].y, 12);
    }
    ui.act('key'); ui.pick(...key); ui.act('break');
    assert.equal(d.down, i + 1, ui.html()); ui.act('next');
  }
  assert.match(ui.html(), /Every deep call is open/);
  assert.deepEqual(events, [1, 2, 3, 4, 5].map(i => ['wallDown', i]));
  D.initDeep(); assert.equal(d.down, 5);
});

test('tile ranges cover different saves, including every Ledger rule and zero as a real value', () => {
  start();
  const kinds = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    D.initDeep({ seed });
    for (const [i, w] of D.deep.walls.entries()) {
      const t = tiles('wall', i + 1), nums = w.solve.match(/\d+/g).map(Number);
      assert.equal(t.source(), null);
      if (i === 2) { kinds.add(w.kind); t.pick(t.options[0][w.kind]); t.pick(nums.at(-1)); }
      else if (i === 3) { t.pick(nums[0]); t.pick(nums[1]); t.pick(nums[3]); }
      else for (const n of nums) t.pick(n);
      assert.ok(t.complete, w.solve);
      assert.ok(H.breakWall(t.source()).ok, t.source());
    }
  }
  assert.equal(kinds.size, 3);
});

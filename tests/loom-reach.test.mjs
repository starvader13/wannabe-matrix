// Every value a puzzle can need must be reachable by tapping. The walls roll
// new constants per save, so this sweeps many seeds through the real tap UI
// (enabled buttons only) and lets the live grader decide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { tapLoom } from '../src/ui/loom.js';
import { tiles, wallKey } from '../src/loom_tiles.js';
import { LESSONS } from '../src/weft_book.js';
import * as D from '../src/deep.js';
import * as H from '../src/weft_host.js';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: {
  getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v),
} });
const noop = () => '';
function start(seed) {
  mem.clear();
  Object.assign(G, { act: 3, player: { kind: 'player', name: 'Iris', hp: 80, alive: true }, tempExit: 0, scramble: 0 });
  Object.assign(G.op, { unlocked: true, slack: 100, slackMax: 100 });
  H.initOperator(); D.initDeep({ seed });
  const ui = tapLoom({ esc: String, plot: noop, bars: noop, play: noop, fall: noop, callsHtml: noop });
  // Tap only what the page shows, and only if it is enabled.
  const press = (field, value) => {
    const html = ui.html(), b = [...html.matchAll(/<button ([^>]*?)>(.*?)<\/button>/gs)].find(([, attrs, label]) =>
      field === 'choice' ? attrs.includes('data-choice') && label === String(value) : attrs.includes(`data-${field}="${value}"`));
    assert.ok(b && !b[1].includes('disabled'), `seed ${seed}: no enabled ${field} ${value}`);
    ui.tap({ [field]: b[1].match(new RegExp('data-' + field + '="([^"]+)"'))[1] });
  };
  return { ui, press };
}

test('every rolled wall key can be tapped in and breaks its wall, over 300 saves', () => {
  const seen = [[], [], [], [], []].map(() => new Set());
  for (let seed = 1; seed <= 300; seed++) {
    const { ui, press } = start(seed * 2654435761 >>> 0), d = D.deep;
    for (let i = 0; i < D.WALLS.length; i++) {
      d.down = i; d.shut = 0;
      ui.tap({ page: 'threads' }); ui.tap({ page: 'wall' }); press('tap', 'key');
      const key = wallKey(i + 1, d.walls[i]);
      key.forEach((v, gap) => { seen[i].add(gap + ':' + v); press('gap', gap); press('choice', v); });
      const t = tiles('wall', i + 1);
      key.forEach(v => t.pick(v));
      assert.deepEqual(t.values, key, `seed ${seed} wall ${i + 1}: a rolled value has no tile`);
      press('tap', 'break');
      assert.equal(d.down, i + 1, `seed ${seed} wall ${i + 1}: ${d.walls[i].solve}\n${ui.html()}`);
    }
  }
  // The sweep has to have met the edges: zero, both Ledger extremes, three-digit numbers.
  assert.ok(seen[1].has('1:0') && seen[1].has('2:140'));
  assert.equal([...seen[2]].filter(v => v.startsWith('0:')).length, 3);
  assert.ok(seen[4].has('0:5') && seen[4].has('0:20'));
});

test('every BOOK lesson has a tile answer the live grader passes, and it is the one the guide teaches', () => {
  const taught = [[3], ['<', 'end'], ['g.armed'], ['oniris = yes', '>= 3', '<'],
    ['nearest @iris | first', 's.hold'], ['> 8', '?raid'], ['>=', '&cover 4', '&cover 6']];
  for (const l of LESSONS) {
    const t = tiles('book', l.id), combos = t.options.reduce((all, opts) => all.flatMap(c => opts.map(v => [...c, v])), [[]]);
    const pass = combos.filter(c => {
      const u = tiles('book', l.id);
      c.forEach(v => u.pick(v));
      return H.practice(u.source(), l.id).passed;
    }).map(c => c.join('|'));
    assert.ok(pass.includes(taught[l.id - 1].join('|')), `lesson ${l.id}: ${pass}`);
    assert.ok(pass.length < combos.length, `lesson ${l.id}: the grader passes every tile`);
  }
});

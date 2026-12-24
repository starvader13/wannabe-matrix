import { test } from 'node:test';
import assert from 'node:assert/strict';

// a tiny localStorage, so saving can be checked headless
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
});

const { G } = await import('../src/state.js');
const state = await import('../src/state.js');
const { parse } = await import('../src/weft.js');
const { STARTERS, LESSONS, WORDS, SOLUTIONS } = await import('../src/weft_book.js');
const H = await import('../src/weft_host.js');
const { makeHost, practice, VERBS, QUERIES, ATS, operator } = H;

function fake(over = {}) {
  const wren = { kind: 'player', id: 'player', name: 'Iris', x: 0, y: 0, hp: 50, maxHp: 100, body: 20, alive: true };
  const guard = (id, x, y, o = {}) => ({ kind: 'usher', id, name: 'a Shade', x, y, hp: 55, maxHp: 55, alive: true, stun: 0, leaving: false, target: null, atk: { phase: 'windup', t: 0.2 }, ...o });
  const res = (id, name, x, y, o = {}) => ({ kind: 'resident', id, name, x, y, hp: 60, maxHp: 60, alive: true, awake: false, doubt: 0, hold: 'fear', traits: { kind: 0, greedy: 0, temper: 0, timid: 1 }, ...o });
  const g = {
    t: 0, player: wren, registrar: null, stand: null, act: 1, heat: new Map([['player', 50]]),
    ushers: [guard('g1', 100, 0, { target: wren }), guard('g2', 0, 200, { hp: 20, gun: true }), guard('g3', -50, 0, { variant: 'caller' })],
    residents: [res('s1', 'Mara', 300, 0, { doubt: 1 }), res('s2', 'Ines', 0, -40, { doubt: 2 }), res('w1', 'Tomas', 10, 10, { awake: true, dazed: true, hp: 30 }), res('b1', 'Stand-in', 60, 60, { bot: true })],
    freed: [], raid: null, hold: 0, scramble: 0, tempExit: 0, marks: [],
    op: { unlocked: true, auto: true, down: 0, fetchT: 0, slack: 100, slackMax: 100, slots: 2 },
    ...over,
  };
  const hall = { crate: 1, lockers: [{ tins: 2 }], wardens: [{ x: 30, y: 40 }], console: { x: 0, y: 0 }, lampOff: 0 };
  const fed = [], record = [];
  const world = { G: g, hall, fx: { feed: (t, tone) => fed.push(t), sfx() {} }, unlocked: 'all', record, exit: { x: 500, y: 0 } };
  return { world, g, hall, fed, record, host: makeHost(world), wren };
}

// run a verb; check effect cost and that a refusal spends nothing
function spends(w, name, args, cost) {
  const before = w.g.op.slack;
  const r = w.host.verb(name, args, { slot: 0, line: 1 });
  assert.equal(r, true, `!${name} should go through, got ${r}`);
  assert.ok(Math.abs(before - w.g.op.slack - cost) < 1e-9, `!${name} cost ${before - w.g.op.slack}, wanted ${cost}`);
}
function refuses(w, name, args, re) {
  const before = w.g.op.slack, n = w.record.length;
  const r = w.host.verb(name, args, { slot: 0, line: 1 });
  assert.equal(typeof r, 'string', `!${name} should be refused`);
  if (re) assert.match(r, re);
  assert.equal(w.g.op.slack, before, 'a refusal spends nothing');
  assert.equal(w.record.length, n);
}

test('book: shapes, and every word documented', () => {
  assert.equal(STARTERS.length, 2);
  assert.equal(LESSONS.length, 7);
  LESSONS.forEach((l, i) => {
    assert.equal(l.id, i + 1);
    for (const k of ['title', 'ask', 'starter', 'reward']) assert.equal(typeof l[k], 'string');
    assert.ok(Array.isArray(l.teaches) && Array.isArray(l.unlock) && l.scenario && typeof l.goal === 'function');
    assert.ok(l.starter.split('\n').length <= 60);
  });
  assert.deepEqual(LESSONS.map(l => l.act), [1, 1, 1, 2, 2, 3, 3]);
  for (const v of VERBS) { assert.ok(WORDS['!' + v.name], `!${v.name} in WORDS`); assert.ok(v.does && typeof v.cost === 'string'); }
  for (const q of QUERIES) assert.ok(WORDS[q.name[0] === '@' ? q.name : '?' + q.name], `${q.name} in WORDS`);
  for (const a of ATS) assert.ok(WORDS['@' + a.name], `@${a.name} in WORDS`);
  for (const k of ['let', 'if', 'elif', 'else', 'end', 'each', 'in', 'while', 'on', 'every', 'rite', 'give', 'wait', 'stop', 'cut', 'and', 'or', 'not', 'yes', 'no', 'nil', 'where', 'near', 'nearest', 'take', 'first', 'count', '~', '#', '|'])
    assert.ok(WORDS[k], `${k} in WORDS`);
  for (const p of ['hp', 'body', 'wanted', 'hunted', 'dist', 'dir', 'armed', 'kind', 'held', 'oniris', 'name', 'doubt', 'hold', 'steady', 'is', 'alive'])
    assert.ok(WORDS['.' + p], `.${p} in WORDS`);
  for (const w in WORDS) assert.ok(!WORDS[w].includes('\n'));
  const lessonVerbs = LESSONS.flatMap(l => l.unlock).sort();
  assert.deepEqual(lessonVerbs, VERBS.filter(v => v.unlock > 0).map(v => v.name).sort());
  for (const l of LESSONS) for (const u of l.unlock) assert.equal(VERBS.find(v => v.name === u).unlock, l.id);
});

test('host: known, names, queries, properties', () => {
  const w = fake(), h = w.host;
  assert.equal(h.known('verb', 'hold'), 'ok');
  assert.equal(h.known('verb', 'hodl'), 'none');
  assert.equal(h.known('query', 'watchers'), 'ok');
  assert.equal(h.known('query', 'hacktime'), 'ok');
  assert.equal(h.known('query', 'gards'), 'none');
  assert.equal(h.known('at', 'iris'), 'ok');
  assert.equal(h.known('at', 'oda'), 'none');
  assert.ok(h.names('verb').includes('shed') && h.names('query').includes('exit') && h.names('at').includes('warden'));
  // Old names still work, so scripts saved before the renames keep running, but are never offered.
  assert.equal(h.known('query', 'guards'), 'ok');
  assert.equal(h.known('query', 'shades'), 'ok');
  assert.equal(h.known('query', 'slack'), 'ok');
  assert.equal(h.known('at', 'wren'), 'ok');
  assert.equal(h.known('at', 'keeper'), 'ok');
  assert.ok(!['guards', 'shades', 'slack'].some(n => h.names('query').includes(n)) && !h.names('at').includes('wren') && !h.names('at').includes('keeper'));
  assert.equal(h.at('wren'), h.at('iris'));
  assert.deepEqual(h.query('guards'), h.query('watchers'));
  assert.deepEqual(h.query('shades'), h.query('watchers'));
  const locked = makeHost({ ...w.world, unlocked: new Set(['say']) });
  assert.equal(locked.known('verb', 'shed'), 'locked');
  assert.match(locked.verb('shed', [w.g.ushers[1]], {}), /not yours yet/);

  const gs = h.query('guards');
  assert.equal(gs.length, 3);
  assert.equal(h.query('guards')[0], gs[0], 'same object for the same entity');
  assert.equal(h.prop(gs[0], 'dist'), 100);
  assert.equal(h.prop(gs[0], 'dir'), 'east');
  assert.equal(h.prop(gs[1], 'dir'), 'south');
  assert.equal(h.prop(gs[2], 'dir'), 'west');
  assert.equal(h.prop(gs[0], 'oniris'), true);
  assert.equal(h.prop(gs[0], 'onwren'), true, 'the old name for .oniris still reads');
  assert.equal(h.prop(gs[1], 'armed'), true);
  assert.equal(h.prop(gs[0], 'armed'), false);
  assert.equal(h.prop(gs[2], 'kind'), 'caller');
  assert.equal(h.prop(gs[0], 'kind'), 'watcher');
  assert.equal(h.prop(gs[0], 'is'), 'watcher');
  assert.equal(h.prop(gs[0], 'alive'), true);
  assert.equal(h.prop(gs[0], 'nonsense'), undefined);
  assert.equal(h.prop(gs[0], 'held'), false);
  const wr = h.at('iris');
  assert.equal(wr, w.wren);
  assert.equal(h.prop(wr, 'hp'), 50);
  assert.equal(h.prop(wr, 'body'), 20);
  assert.equal(h.prop(wr, 'wanted'), 50);
  assert.equal(h.prop(wr, 'heat'), 50, 'the old name for .wanted still reads');
  assert.equal(h.prop(wr, 'hunted'), 1);
  assert.equal(h.at('warden'), null);
  const sl = h.query('sleepers');
  assert.deepEqual(sl.map(s => h.prop(s, 'name')), ['Mara', 'Ines']);
  assert.equal(h.prop(sl[0], 'hold'), 'fear');
  assert.equal(h.prop(sl[1], 'doubt'), 2);
  assert.equal(h.prop(sl[1], 'dir'), 'north');
  const wk = h.query('woken');
  assert.equal(wk.length, 1);
  assert.equal(h.prop(wk[0], 'steady'), false);
  assert.equal(h.prop(wk[0], 'is'), 'woken');
  assert.equal(h.query('standins').length, 1);
  assert.equal(h.prop(h.query('drones')[0], 'dist'), 50);
  assert.equal(h.query('stand'), null);
  assert.equal(h.query('wave'), 0);
  assert.equal(h.query('raid'), null);
  assert.equal(h.query('tins'), 3);
  assert.equal(h.query('hacktime'), 100);
  assert.equal(h.query('slack'), 100);
  assert.equal(h.query('freed'), 0);
  assert.equal(h.query('act'), 1);
  const ex = h.query('exit');
  assert.equal(h.query('exit'), ex);
  assert.equal(h.prop(ex, 'dist'), 500);
  assert.equal(h.dist(wr, gs[1]), 200);
  assert.equal(h.label(wr), 'Iris');
  assert.equal(h.label(sl[0]), 'Mara');
  // the wave: unspawned plus living Shades of that wave
  w.g.stand = { id: 'r9', who: sl[0], n: 3, spawned: 2 };
  gs[0].wave = 'r9'; gs[1].wave = 'r9'; gs[1].leaving = true;
  assert.equal(h.query('wave'), 2);
  assert.equal(h.query('stand'), sl[0]);
  // a hold read from traits when persuade has not set one
  assert.equal(h.prop({ kind: 'resident', traits: { kind: 0.1, greedy: 0.9, temper: 0.2, timid: 0.3 }, x: 0, y: 0 }, 'hold'), 'comfort');
});

test('verbs: say, hold, blind, door, feed, lamp', () => {
  const w = fake();
  spends(w, 'say', ['hello'], 0);
  assert.equal(w.fed.at(-1), 'Max: hello');
  spends(w, 'say', [3], 0);
  const n = w.fed.length;
  assert.equal(w.host.verb('say', ['third in one second'], { slot: 0 }), true);
  assert.equal(w.fed.length, n, 'two a second per thread');
  assert.equal(w.host.verb('say', ['other thread'], { slot: 1 }), true);
  assert.equal(w.fed.length, n + 1);

  spends(w, 'hold', [5], 30);
  assert.equal(w.g.hold, 5);
  refuses(w, 'hold', [5], /already held/);
  refuses(w, 'hold', [4], /already held/);
  refuses(w, 'hold', ['x'], /!hold wants a number, got text/);
  refuses(w, 'hold', [11]);
  w.g.op.slack = 50;
  refuses(w, 'hold', [10], /not enough hack time: !hold wants 60, has 50/);
  w.g.hold = 0; w.g.op.slack = 100; w.g.registrar = { kind: 'registrar', alive: true, hp: 300, x: 0, y: 0 };
  spends(w, 'hold', [3], 36);
  w.g.registrar = null;

  w.g.op.slack = 100;
  spends(w, 'blind', [30], 15);
  assert.equal(w.g.scramble, 30);
  refuses(w, 'blind', [61]);
  spends(w, 'door', [60], 30);
  assert.equal(w.g.tempExit, 60);
  refuses(w, 'door', [91]);
  w.g.op.slack = 12;
  refuses(w, 'door', [90], /not enough hack time: !door wants 30, has 12/);

  w.g.op.slack = 100;
  spends(w, 'feed', [], 10);
  assert.equal(w.hall.crate, 0);
  assert.equal(w.g.op.fetchT, 12);
  refuses(w, 'feed', [], /on its way/);
  w.g.op.fetchT = 0;
  spends(w, 'feed', [], 10);
  assert.equal(w.hall.lockers[0].tins, 1);
  w.g.op.fetchT = 0; w.hall.lockers[0].tins = 0;
  refuses(w, 'feed', [], /no tins/);

  spends(w, 'lamp', [20], 10);
  assert.equal(w.hall.lampOff, 20);
  refuses(w, 'lamp', [31]);
  assert.equal(w.record.filter(c => c.verb === 'lamp').length, 1);
});

test('verbs: mark, stun, bait, mend, shed, calm, stir, stall, drag', () => {
  const w = fake(), [g1, g2, g3] = w.g.ushers, [s1, s2, w1] = w.g.residents;
  spends(w, 'mark', [g1], 2);
  assert.deepEqual(w.g.marks, [{ ref: g1, t: 8 }]);
  spends(w, 'mark', [w.host.query('exit')], 2);
  refuses(w, 'mark', [w.hall.wardens[0]], /city/);
  refuses(w, 'mark', [4], /!mark wants a thing, got number/);
  refuses(w, 'mark', [{ ...g1, id: 'gone', dying: 0.01, hp: 0, leaving: true }], /gone/);

  spends(w, 'stun', [g1], 10);
  assert.equal(g1.stun, 1.5);
  assert.equal(g1.atk.phase, 'idle');
  assert.equal(w.host.prop(g1, 'held'), true);
  refuses(w, 'stun', [3], /!stun wants a Watcher, got number/);
  refuses(w, 'stun', [s1], /!stun wants a Watcher, got sleeper/);
  const keeper = { kind: 'registrar', alive: true, hp: 300, x: 0, y: 0 };
  refuses(w, 'stun', [keeper], /Warden/);

  spends(w, 'bait', [g2], 8);
  assert.equal(g2.target, w.wren);
  refuses(w, 'bait', [g2]);

  spends(w, 'mend', [w1], 15);
  assert.equal(w1.hp, 55);
  spends(w, 'mend', [w.wren], 15);
  assert.equal(w.wren.hp, 70);
  refuses(w, 'mend', [s1], /!mend wants/);
  w.g.op.slack = 100;

  refuses(w, 'shed', [g1], /half/);
  refuses(w, 'shed', [keeper], /Warden/);
  spends(w, 'shed', [g2], 30);
  assert.equal(g2.leaving, true);
  assert.equal(w.host.query('guards').length, 2);

  spends(w, 'calm', [], 12);
  assert.equal(w.g.heat.get('player'), 20);
  spends(w, 'calm', [], 12);
  assert.equal(w.g.heat.has('player'), false);
  refuses(w, 'calm', []);

  w.g.op.slack = 100;
  spends(w, 'stir', [s1], 25);
  assert.equal(s1.doubt, 2);
  assert.equal(s1.stirred, true);
  refuses(w, 'stir', [s1], /already/);
  refuses(w, 'stir', [s2], /past 2/);
  refuses(w, 'stir', [g3], /!stir wants a sleeper, got watcher/);

  refuses(w, 'stall', [10], /no raid/);
  w.g.raid = { t: 12, who: {} };
  spends(w, 'stall', [10], 15);
  assert.equal(w.g.raid.t, 22);
  refuses(w, 'stall', [10], /already/);
  w.g.raid = { t: 5, who: {} };
  refuses(w, 'stall', [21]);

  const d = w.hall.wardens[0];
  spends(w, 'drag', [d, 15], 10);
  assert.equal(d.slowT, 15);
  refuses(w, 'drag', [g1, 5], /!drag wants a drone, got watcher/);
  refuses(w, 'drag', [d, 21]);
});

test('starters and lesson starters parse (lesson 2 excepted)', () => {
  for (const s of STARTERS) assert.equal(parse(s).ok, true);
  for (const l of LESSONS) if (l.id !== 2) { const r = parse(l.starter); assert.equal(r.ok, true, `lesson ${l.id}: ${JSON.stringify(r.error)}`); }
  for (const id in SOLUTIONS) { const r = parse(SOLUTIONS[id]); assert.equal(r.ok, true, `solution ${id}: ${JSON.stringify(r.error)}`); }
});

test('real loom: init, starters, saving, slack refill, events, practice', async t => {
  const fakeHall = { crate: 2, lockers: [], wardens: [], console: { x: 0, y: 0 }, lampOff: 0 };
  const wren = { kind: 'player', id: 'player', name: 'Iris', x: 0, y: 0, hp: 80, maxHp: 100, body: 60, alive: true };
  const reset = () => {
    Object.assign(G, { player: wren, registrar: null, stand: null, act: 1, ushers: [], residents: [], freed: [], raid: null, hold: 0, scramble: 0, tempExit: 0, marks: [], code: false, t: 0, feed: [] });
    G.heat = new Map();
    G.op = Object.assign(G.op || {}, { unlocked: true, auto: true, down: 0, fetchT: 0, slack: 60, slackMax: 100, slots: 2 });
    wren.hp = 80; wren.body = 60;
  };
  reset();
  mem.clear();
  H.initOperator({ hall: fakeHall, sfx() {}, exit: () => ({ x: 10, y: 10 }) });
  const M = operator.machine;
  assert.ok(M);
  assert.equal(operator.slots.length, 4);
  assert.equal(operator.slots[0].src, STARTERS[0]);

  await t.test('startLoom weaves both starters', () => {
    H.startLoom();
    assert.equal(operator.slots[0].state, 'running', JSON.stringify(operator.log));
    assert.equal(operator.slots[1].state, 'running');
    const st = M.status();
    assert.equal(st.find(s => s.slot === 0).state, 'running');
    assert.equal(st.find(s => s.slot === 1).state, 'running');
    assert.ok(JSON.parse(mem.get('bt.weft.v1')).slots[1].includes('on call n'));
  });

  await t.test('slack refills 3 a second, plus 1 per fixer, up to the cap', () => {
    G.op.slack = 10;
    H.updateOperator(1);
    assert.ok(Math.abs(G.op.slack - 13) < 1e-6);
    G.freed = [{ role: 'fixer', out: true }, { role: 'fixer', out: true }, { role: 'forager', out: true }];
    H.updateOperator(1);
    assert.ok(Math.abs(G.op.slack - 18) < 1e-6);
    H.updateOperator(100);
    assert.equal(G.op.slack, 100);
    G.freed = [];
  });

  await t.test('timers: hold, blind, door, marks, tin, Argus down', () => {
    G.hold = 2; G.scramble = 1; G.tempExit = 0.5; G.marks = [{ ref: wren, t: 1 }, { ref: wren, t: 8 }];
    G.op.fetchT = 0.5; wren.body = 20;
    H.updateOperator(1);
    assert.equal(G.hold, 1);
    assert.equal(G.scramble, 0);
    assert.equal(G.tempExit, 0);
    assert.equal(G.marks.length, 1);
    assert.equal(wren.body, 65);
    assert.equal(G.op.fetchT, 0);
    G.op.down = 0.5;
    H.updateOperator(1);
    assert.equal(G.op.down, 0);
    G.hold = 0;
  });

  await t.test('call 1 fires slot 2; the loom rests when paused or down', () => {
    const run = n => { for (let i = 0; i < n; i++) H.updateOperator(0.1); };
    // (The hack list, 2026-12-24: slot 2's starter adds a short hold to hack 1 when she is hunted.)
    G.op.slack = 100; G.ushers = [{ kind: 'usher', id: 'u0', alive: true, x: 40, y: 0, hp: 55, maxHp: 55, target: wren }];
    M.emit('call', 1);
    run(3);
    assert.equal(G.hold > 2, true, 'hold 3 from slot 2');
    assert.ok(G.op.slack < 100 - 18 + 2);
    G.ushers = [];
    // slot 1 feeds her every 5s when her body is low: not while the loom is paused or Argus is down
    G.hold = 0; G.op.slack = 100; wren.body = 20;
    G.op.auto = false;
    run(70);
    assert.equal(G.op.fetchT, 0, 'loom paused with O');
    G.op.auto = true; G.op.down = 3;
    run(20);
    assert.equal(G.op.fetchT, 0, 'Argus is down');
    run(70);
    assert.equal(G.op.fetchT > 0, true, 'resumes');
    assert.equal(fakeHall.crate, 1);
    G.op.fetchT = 0; wren.body = 60;
    G.scramble = 0;
  });

  await t.test('bus events reach threads under their Weft names', { skip: typeof state.listen !== 'function' || typeof state.emit !== 'function' }, () => {
    const g1 = { kind: 'usher', id: 'u1', name: 'a Shade', x: 0, y: -90, hp: 55, maxHp: 55, alive: true, target: wren };
    G.ushers = [g1];
    assert.equal(H.installSlot(0, 'on down g: !say "down " + g.dir end\non lost r: !say "lost " + r.name end\non hurt: !say "ow" end\n').ok, true);
    state.emit('guardDown', g1, wren);
    state.emit('resettle', { kind: 'resident', name: 'Mara', x: 5, y: 5, alive: true });
    G.t += 2;                 // !say is limited to two a second per thread
    state.emit('hurt', g1); state.emit('hurt', g1);
    for (let i = 0; i < 3; i++) H.updateOperator(0.1);
    const said = G.feed.map(f => f.text);
    assert.ok(said.includes('Max: down north'), said.join(' | '));
    assert.ok(said.includes('Max: lost Mara'));
    assert.equal(said.filter(s => s === 'Max: ow').length, 1, 'hurt at most once a second');
    G.ushers = [];
  });

  await t.test('installSlot: errors, loom full, locked verbs, cut, drafts', () => {
    let r = H.installSlot(0, 'on hurt:\n  !hold 4\n');
    assert.equal(r.ok, false);
    assert.equal(r.error.line, 1);
    assert.match(r.error.msg, /never met 'end'/);
    assert.equal(operator.slots[0].state, 'draft');
    r = H.installSlot(2, '!say "hi"');
    assert.equal(r.ok, false);
    assert.match(r.error.msg, /only 2 script slots are open/);
    r = H.installSlot(0, 'on guard g: !shed g end');
    assert.equal(r.ok, false);
    assert.match(r.error.msg, /!shed is not yours yet/);
    r = H.installSlot(0, STARTERS[0]);
    assert.deepEqual(r, { ok: true, error: null });
    assert.equal(operator.slots[0].state, 'running');
    H.saveDraft(0, STARTERS[0] + '~ edited\n');
    assert.equal(operator.slots[0].state, 'draft');
    assert.ok(JSON.parse(mem.get('bt.weft.v1')).slots[0].endsWith('~ edited\n'));
    H.saveDraft(0, STARTERS[0]);
    assert.equal(operator.slots[0].state, 'running');
    H.cutSlot(0);
    assert.equal(operator.slots[0].state, 'cut');
    assert.equal(M.status().find(s => s.slot === 0).state !== 'running', true);
    assert.ok(operator.log.length > 0 && operator.log.length <= 40);
    assert.ok(operator.log.every(l => typeof l.text === 'string' && 'tone' in l && 't' in l));
  });

  await t.test('lesson 2 starter reports line 1', () => {
    const r = practice(LESSONS[1].starter, 2);
    assert.equal(r.ok, false);
    assert.equal(r.passed, false);
    assert.equal(r.error.line, 1);
    assert.match(r.error.msg, /never met 'end'/);
    assert.match(r.lines[0], /^line 1: /);
  });

  await t.test('no starter passes its own lesson', () => {
    for (const l of LESSONS) {
      const r = practice(l.starter, l.id);
      assert.equal(r.passed, false, `lesson ${l.id} starter must not pass`);
      assert.ok(r.lines.length > 0);
    }
    assert.equal(operator.done.size, 0);
  });

  await t.test('wrong answers fail with a reason', () => {
    const wrong = {
      1: '!hold 2\n',
      3: 'on guard g: if not g.armed: !stun g end end\n',
      4: 'on hurt:\n  let l = ?guards | where onwren = yes\n  if #l >= 3: !shed l | first end\nend\n',
      5: 'on call n: !say "someone holds on to fear" end\n',
      6: 'on raid: wait 9 !lamp 20 end\n',
      7: 'on hurt:\n  if @wren.hp < 35: !hold 4 end\nend\non call n:\n  if @wren.hp < 35: !hold 6 end\nend\n',
    };
    for (const id in wrong) {
      const r = practice(wrong[id], Number(id));
      assert.equal(r.ok, true, `lesson ${id}: ${JSON.stringify(r.error)}`);
      assert.equal(r.passed, false, `lesson ${id} wrong answer passed`);
      assert.match(r.lines.at(-1), /^not yet: /);
    }
  });

  await t.test('shortcuts that skip what a lesson teaches do not pass; a helper rite does', () => {
    const shortcuts = {
      3: '!stun ?guards | where armed | first',
      4: 'wait 2\n!shed ?guards | where hp < 20 | first',
      5: '!say "pride"',
      6: 'wait 6.5\n!lamp 20',
    };
    for (const id in shortcuts) {
      const r = practice(shortcuts[id], Number(id));
      assert.equal(r.passed, false, `lesson ${id} shortcut passed: ${r.lines.join(' / ')}`);
    }
    const helper = 'rite low:\n  give @wren.hp < 35\nend\nrite cover n:\n  if (&low): !hold n end\nend\non hurt: &cover 4 end\non call n: if n = 1: &cover 6 end end';
    const r = practice(helper, 7);
    assert.equal(r.passed, true, r.lines.join(' / '));
    operator.done.clear(); operator.unlocked = new Set(['say', 'hold', 'blind', 'door', 'feed', 'lamp']);
    G.op.slackMax = 100;
    mem.set('bt.weft.v1', JSON.stringify({ ...JSON.parse(mem.get('bt.weft.v1')), done: [] }));
  });

  await t.test('lessonNow follows the act; every solution passes and unlocks', () => {
    const heard = [];
    if (typeof state.listen === 'function') state.listen('lesson', id => heard.push(id));
    assert.equal(H.lessonNow().id, 1);
    for (const l of LESSONS) {
      G.act = l.act;
      assert.equal(H.lessonNow().id, l.id);
      for (const v of l.unlock) assert.equal(operator.unlocked.has(v), false);
      // a script written before the renames (on shade, ?shades, ?slack, .heat) still passes, before the new one counts
      const old = SOLUTIONS[l.id].replace(/\bon watcher\b/g, 'on shade').replace(/\?watchers\b/g, '?shades').replace(/\?hacktime\b/g, '?slack').replace(/\.wanted\b/g, '.heat');
      const was = practice(old, l.id);
      assert.equal(was.ok && was.passed, true, `lesson ${l.id} in the old words: ${JSON.stringify(was.error)} ${was.lines.join(' / ')}`);
      const r = practice(SOLUTIONS[l.id], l.id);
      assert.equal(r.ok, true, `lesson ${l.id}: ${JSON.stringify(r.error)}`);
      assert.equal(r.passed, true, `lesson ${l.id}: ${r.lines.join(' / ')}`);
      assert.ok(operator.done.has(l.id));
      for (const v of l.unlock) assert.ok(operator.unlocked.has(v));
    }
    assert.equal(H.lessonNow(), null);
    assert.equal(G.op.slackMax, 120);
    if (typeof state.listen === 'function' && typeof state.emit === 'function') assert.deepEqual(heard, [1, 2, 3, 4, 5, 6, 7]);
    G.act = 1;
    assert.equal(H.installSlot(0, 'on guard g: !shed g end').ok, true, 'unlocked verbs now weave');
    // practice never touches the real world
    assert.equal(G.hold, 0);
    assert.deepEqual(JSON.parse(mem.get('bt.weft.v1')).done, [1, 2, 3, 4, 5, 6, 7]);
  });

  await t.test('a reload weaves what was woven, keeps drafts as text, and keeps what was learned', () => {
    // slot 1 runs the starter; a lesson draft typed over it is kept as text but not woven on reload
    assert.equal(H.installSlot(1, STARTERS[1]).ok, true);
    H.saveDraft(1, '~ mine\n!say "kept"\n');
    reset();
    H.initOperator({ hall: fakeHall, sfx() {} });
    assert.equal(operator.slots[1].src, '~ mine\n!say "kept"\n');
    assert.equal(operator.slots[1].state, 'draft');
    assert.ok(operator.unlocked.has('shed'));
    assert.equal(G.op.slackMax, 120);
    H.startLoom();
    assert.equal(operator.slots[0].state, 'running');
    assert.equal(operator.slots[1].state, 'draft');
    assert.equal(operator.slots[1].woven, STARTERS[1]);
    assert.equal(operator.machine.status().find(s => s.slot === 1).state, 'running');
    H.updateOperator(0.1);
    assert.ok(!G.feed.some(f => f.text === 'Max: kept'));
    G.op.slack = 100; G.ushers = [{ kind: 'usher', id: 'u0', alive: true, x: 40, y: 0, hp: 55, maxHp: 55, target: wren }];
    state.emit('call', 1);
    assert.ok(G.hold > 2, 'the woven starter still adds to key 1');
    G.hold = 0; G.ushers = [];
  });

  await t.test('a cut thread stays cut after a reload', () => {
    H.cutSlot(1);
    reset();
    H.initOperator({ hall: fakeHall, sfx() {} });
    H.startLoom();
    assert.equal(operator.slots[1].state, 'draft');
    assert.notEqual(operator.machine.status().find(s => s.slot === 1)?.state, 'running');
    assert.equal(H.installSlot(1, STARTERS[1]).ok, true);
  });

  await t.test('weaving while the loom rests runs nothing until it runs again', () => {
    G.op.auto = false; G.op.slack = 60; G.hold = 0;
    const r = H.installSlot(0, '!hold 3\n!lamp 9');
    assert.equal(r.ok, true);
    assert.equal(r.waiting, true);
    assert.equal(G.hold, 0);
    assert.equal(G.op.slack, 60);
    assert.equal(operator.slots[0].state, 'running');
    H.updateOperator(0.1);
    assert.equal(G.hold, 0);
    assert.equal(operator.slots[0].state, 'running', 'the chip stays on running while it waits');
    assert.equal(H.installSlot(0, '!hodl 3').ok, false, 'errors still show while it rests');
    assert.equal(H.installSlot(0, '!hold 3').ok, true);
    G.feed.length = 0;
    state.emit('call', 2);
    assert.match(G.feed.map(f => f.text).join(' | '), /paused/);
    G.op.auto = true;
    H.updateOperator(0.1);
    assert.equal(G.hold > 2.5, true, 'woven once the loom runs');
    G.hold = 0;
  });

  await t.test('a refused call reaches Iris; a notes-only thread is not shown running', () => {
    // (The hack list: the starter's lines changed; a script with the old door line still says why it was refused.)
    assert.equal(H.installSlot(1, 'on call n:\n  if n = 3: !door 60 end\nend').ok, true);
    G.op.slack = 12; G.tempExit = 0; G.feed.length = 0;
    state.emit('call', 3);
    assert.match(G.feed.map(f => f.text).join(' | '), /key 3: not enough hack time: !door wants 30, has 12/);
    assert.equal(H.installSlot(0, '~ just a note').ok, true);
    H.updateOperator(0.1);
    assert.notEqual(operator.slots[0].state, 'running');
  });

  await t.test('an install that would overflow the stack is refused, not thrown', () => {
    for (const n of [5000, 6000, 7000, 9000]) {
      let r;
      assert.doesNotThrow(() => { r = H.installSlot(0, '!say ' + 'not '.repeat(n) + '1'); });
      assert.equal(typeof r.ok, 'boolean');
    }
    H.cutSlot(0);
  });
});

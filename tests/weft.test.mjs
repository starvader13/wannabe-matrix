import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as weft from '../src/weft.js';

const { parse, scramble, fmt, createMachine } = weft;

function world(over = {}) {
  const calls = [];
  const logs = [];
  const g1 = { label: 'g1', hp: 50, dist: 300, armed: false, is: 'guard', alive: true };
  const g2 = { label: 'g2', hp: 20, dist: 90, armed: true, is: 'guard', alive: true };
  const g3 = { label: 'g3', hp: 40, dist: 150, armed: false, is: 'guard', alive: true };
  const wren = { label: 'Iris', hp: 30, body: 80, heat: 0, hunted: 0, is: 'wren', alive: true };
  const verbs = ['say', 'hold', 'mark', 'stun'];
  const locked = ['shed'];
  const queries = { guards: () => [g1, g2, g3], slack: () => 60, raid: () => null, stand: () => null };
  const ats = { wren: () => wren, keeper: () => null };
  const refuse = new Set(over.refuse || []);
  const host = {
    known(kind, name) {
      if (kind === 'verb') return verbs.includes(name) ? 'ok' : locked.includes(name) ? 'locked' : 'none';
      if (kind === 'query') return name in queries ? 'ok' : 'none';
      if (kind === 'at') return name in ats ? 'ok' : 'none';
      return 'none';
    },
    names(kind) {
      return kind === 'verb' ? [...verbs, ...locked] : kind === 'query' ? Object.keys(queries) : Object.keys(ats);
    },
    query: name => queries[name](),
    at: name => ats[name](),
    prop: (thing, name) => thing[name],
    verb(name, args) {
      if (refuse.has(name)) return `slack dry: !${name} wants 18, has 2`;
      calls.push([name, ...args]);
      return true;
    },
    dist: (a, b) => (a === wren ? b.dist : a.dist) ?? 0,
    label: t => t.label,
  };
  const M = createMachine(host, over.opts);
  M.onLog = (slot, line, text, tone) => logs.push({ slot, line, text, tone });
  const st = () => M.status().find(s => s.slot === 1);
  const run = src => M.install(1, src);
  const ok = src => { const r = run(src); assert.deepEqual(r, { ok: true }); return r; };
  const said = () => calls.filter(c => c[0] === 'say').map(c => c[1]);
  return { M, host, calls, logs, g1, g2, g3, wren, st, run, ok, said };
}

// ------------------------------------------------------------ the 17 spec cases

test('01 verb with a number', () => {
  const w = world();
  w.ok('!hold 3');
  assert.deepEqual(w.calls, [['hold', 3]]);
});

test('02 text join, property, comment', () => {
  const w = world();
  w.ok('!say "hp " + @wren.hp ~ note');
  assert.deepEqual(w.calls, [['say', 'hp 30']]);
});

test('03 if / elif / else on one line', () => {
  const w = world();
  w.ok('if @wren.hp < 20: !say "a" elif @wren.hp < 35: !say "b" else: !say "c" end');
  assert.deepEqual(w.calls, [['say', 'b']]);
});

test('04 where and count', () => {
  const w = world();
  w.ok('!say ?guards | where hp < 45 | count');
  assert.deepEqual(w.calls, [['say', 2]]);
});

test('05 nearest and first', () => {
  const w = world();
  w.ok('!mark ?guards | nearest @wren | first');
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0][0], 'mark');
  assert.equal(w.calls[0][1], w.g2);
});

test('06 let inside each rebinds the outer name', () => {
  const w = world();
  w.ok('let n = 0\neach g in ?guards: let n = n + 1 end\n!say n');
  assert.deepEqual(w.calls, [['say', 3]]);
});

test('07 on guard g', () => {
  const w = world();
  w.ok('on guard g: if g.armed: !stun g end end');
  w.M.emit('guard', w.g1);
  w.M.emit('guard', w.g2);
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0][0], 'stun');
  assert.equal(w.calls[0][1], w.g2);
});

test('07b on watcher g: the new name for the event, and every old name hears every emit', () => {
  for (const [src, ev] of [['on watcher g: !stun g end', 'guard'], ['on watcher g: !stun g end', 'shade'], ['on watcher g: !stun g end', 'watcher'], ['on shade g: !stun g end', 'watcher'], ['on guard g: !stun g end', 'shade']]) {
    const w = world();
    w.ok(src);
    w.M.emit(ev, w.g2);
    assert.deepEqual(w.calls, [['stun', w.g2]], `${src} / emit ${ev}`);
  }
});

test('08 wait suspends the activation', () => {
  const w = world();
  w.ok('!say "a" wait 2 !say "b"');
  w.M.tick(1);
  assert.deepEqual(w.said(), ['a']);
  w.M.tick(1.1);
  assert.deepEqual(w.said(), ['a', 'b']);
});

test('09 every 1 over seven half-second ticks', () => {
  const w = world();
  w.ok('every 1: !say "t" end');
  for (let i = 0; i < 7; i++) w.M.tick(0.5);
  assert.deepEqual(w.said(), ['t', 't', 't']);
});

test('10 recursive rite with give', () => {
  const w = world();
  w.ok('rite fact n: if n < 2: give 1 end give n * (&fact n - 1) end\n!say (&fact 5)');
  assert.deepEqual(w.calls, [['say', 120]]);
});

test('11 loose end reports the open block', () => {
  const w = world();
  const r = w.run('on hurt:\n!hold 4');
  assert.equal(r.ok, false);
  assert.equal(r.error.line, 1);
  assert.match(r.error.msg, /never met 'end'/);
  assert.deepEqual(w.calls, []);
});

test('12 unknown verb names the closest', () => {
  const w = world();
  const r = w.run('!hodl 3');
  assert.equal(r.ok, false);
  assert.equal(r.error.line, 1);
  assert.match(r.error.msg, /no verb !hodl.*!hold/);
});

test('13 nil property is a fault with its line', () => {
  const w = world();
  w.ok('let g = ?guards | where hp < 0 | first\n!say g.hp');
  assert.deepEqual(w.calls, []);
  assert.equal(w.st().lastError.line, 2);
  assert.match(w.st().lastError.msg, /nil has no \.hp/);
  assert.equal(w.st().faults, 1);
});

test('14 a runaway loop frays', () => {
  const w = world();
  const r = w.run('while yes: let x = 1 end');
  assert.equal(r.ok, true);
  assert.match(w.st().lastError.msg, /frayed/);
  assert.equal(w.st().acts, 0);
});

test('15 while with wait runs across ticks', () => {
  const w = world();
  w.ok('let n = 0 while n < 3: !say n wait 1 let n = n + 1 end');
  for (let i = 0; i < 50; i++) w.M.tick(0.1);
  assert.deepEqual(w.calls, [['say', 0], ['say', 1], ['say', 2]]);
  assert.equal(w.st().faults, 0);
  assert.equal(w.st().lastError, null);
});

test('16 cut removes the thread', () => {
  const w = world();
  w.ok('on hurt: !say "x" cut end');
  w.M.emit('hurt');
  w.M.emit('hurt');
  assert.deepEqual(w.said(), ['x']);
  assert.equal(w.st().state, 'cut');
});

test('17 a refusal is logged and is not a fault', () => {
  const w = world({ refuse: ['hold'] });
  w.ok('!hold 3 !say "after"');
  assert.deepEqual(w.calls, [['say', 'after']]);
  assert.equal(w.st().faults, 0);
  const line = w.logs.find(l => l.tone === 'refuse');
  assert.ok(line);
  assert.equal(line.line, 1);
  assert.equal(line.slot, 1);
  assert.match(line.text, /slack dry/);
});

// ------------------------------------------------------------ more

test('precedence: arithmetic, comparison, not, and, or', () => {
  const w = world();
  w.ok([
    '!say 1 + 2 * 3',
    '!say (1 + 2) * 3',
    '!say 10 - 4 - 3',
    '!say 7 % 4 + 8 / 2',
    '!say not 1 = 2',
    '!say 1 < 2 and 2 < 3 or no',
    '!say no and yes or 5',
    '!say -2 * 3',
    '!say # ?guards | where hp < 45',
  ].join('\n'));
  assert.deepEqual(w.said(), [7, 9, 3, 7, true, true, 5, -6, 2]);
});

test('newlines: end args, ignored after an operator, a colon and inside brackets', () => {
  const w = world();
  w.ok('!say 1 +\n  2\n!say [1,\n 2,\n 3] | count\n!say (\n 4\n *\n 2)\nif yes:\n\n  !say "in"\nend\n!say ?guards\n  | where armed\n  | count');
  assert.deepEqual(w.said(), [3, 3, 8, 'in', 1]);

  const v = world();
  v.ok('rite f:\n  give\n  !say "never"\nend\n!say (&f)\n!say "a"\n!say "b"');
  assert.deepEqual(v.said(), [null, 'a', 'b']);

  const r = world().run('!say\n"x"');
  assert.equal(r.ok, false);
  assert.equal(r.error.line, 2);
});

test('scoping: block lets stay in the block, rites see parameters and globals only', () => {
  const w = world();
  w.ok('let a = 1\nif yes:\n  let a = 2\n  let b = 5\nend\n!say a\n!say b');
  assert.deepEqual(w.said(), [2]);
  assert.match(w.st().lastError.msg, /nothing called b/);
  assert.equal(w.st().lastError.line, 7);

  const v = world();
  v.ok('let total = 10\nrite bump k:\n  let total = total + k\n  give local\nend\non call n:\n  let local = n\n  &bump n\nend');
  v.M.emit('call', 2);
  assert.match(v.st().lastError.msg, /nothing called local/);
  v.M.install(2, 'let total = 10\nrite bump k: let total = total + k end\non call n: &bump n !say total end');
  v.M.emit('call', 5);
  assert.deepEqual(v.said(), [15]);
});

test('each over lists and nil, while with a counter', () => {
  const w = world();
  w.ok('each x in [3, 4]: !say x * 2 end\neach x in nil: !say "no" end\nlet i = 3\nwhile i > 0: let i = i - 1 end\n!say i\neach x in 5: !say x end');
  assert.deepEqual(w.said(), [6, 8, 0]);
  assert.match(w.st().lastError.msg, /each wants a list, got number/);
});

test('nested rites, give with no value, rite as a statement', () => {
  const w = world();
  w.ok([
    'rite double n: give n * 2 end',
    'rite quad n: give (&double (&double n)) end',
    'rite shout t: !say t + "!" end',
    'rite pick list:',
    '  each g in list:',
    '    if g.armed: give g end',
    '  end',
    'end',
    '!say (&quad 3)',
    '&shout "hey"',
    '!say (&shout "x")',
    '!mark (&pick ?guards)',
  ].join('\n'));
  assert.deepEqual(w.said(), [12, 'hey!', 'x!', null]);
  assert.equal(w.calls.at(-1)[1], w.g2);
});

test('rite errors: unknown, wrong count, depth limit, give outside a rite', () => {
  let r = world().run('rite fact n: give n end\n!say (&fcat 2)');
  assert.match(r.error.msg, /no rite &fcat \(closest: &fact\)/);
  assert.equal(r.error.line, 2);
  r = world().run('rite fact n: give n end\n&fact 1, 2');
  assert.match(r.error.msg, /&fact wants 1, got 2/);
  r = world().run('give 3');
  assert.match(r.error.msg, /give belongs inside a rite/);
  r = world().run('rite f: give 1 end\n!say &f');
  assert.match(r.error.msg, /wrap a rite call/);

  const w = world();
  w.ok('rite down n: give (&down n + 1) end\n!say (&down 0)');
  assert.match(w.st().lastError.msg, /tangled/);
  assert.deepEqual(w.calls, []);
});

test('the 8-activation cap drops further events', () => {
  const w = world();
  w.ok('on hurt: wait 5 !say "late" end');
  for (let i = 0; i < 12; i++) w.M.emit('hurt');
  assert.equal(w.st().acts, 8);
  w.M.tick(5);
  assert.equal(w.said().length, 8);
  assert.equal(w.st().acts, 0);
  w.M.emit('hurt');
  assert.equal(w.st().acts, 1);
});

test('the 60-line cap', () => {
  const w = world();
  const lines = n => Array.from({ length: n }, () => '!say 1').join('\n');
  assert.equal(w.run(lines(60) + '\n\n').ok, true);
  const r = w.run(lines(61));
  assert.equal(r.ok, false);
  assert.equal(r.error.line, 61);
  assert.match(r.error.msg, /60 lines/);
});

test('the third fault cuts the thread', () => {
  const w = world();
  w.ok('on hurt: !say nil.hp end\non raid: !say "alive" end');
  w.M.emit('hurt');
  w.M.emit('hurt');
  assert.equal(w.st().state, 'running');
  assert.equal(w.st().faults, 2);
  w.M.emit('raid');
  w.M.emit('hurt');
  assert.equal(w.st().state, 'cut');
  assert.equal(w.st().faults, 3);
  w.M.emit('raid');
  assert.deepEqual(w.said(), ['alive']);
  assert.equal(w.logs.filter(l => l.tone === 'fault' && /nil has no \.hp/.test(l.text)).length, 3);
});

test('every has a floor of 0.5 and never overlaps itself', () => {
  const w = world();
  w.ok('every 0.1: !say "t" end');
  for (let i = 0; i < 10; i++) w.M.tick(0.1);
  assert.equal(w.said().length, 2);

  const v = world();
  v.ok('every 1: !say "go" wait 2.5 end');
  for (let i = 0; i < 12; i++) v.M.tick(0.5);
  assert.equal(v.said().length, 2);
  assert.ok(v.st().acts <= 1);
});

test('closest-name hints for queries, things, filters and events; locked verbs', () => {
  let r = world().run('!say ?gards');
  assert.match(r.error.msg, /no query \?gards \(closest: \?guards\)/);
  r = world().run('!say 1\n!say @wern.hp');
  assert.equal(r.error.line, 2);
  assert.match(r.error.msg, /no thing @wern \(closest: @wren\)/);
  r = world().run('!say ?guards | frist');
  assert.match(r.error.msg, /no filter 'frist' \(closest: first\)/);
  r = world().run('on wacher g: !say 1 end');
  assert.match(r.error.msg, /no event 'wacher' \(closest: watcher\)/);
  r = world().run('if yes:\n  !shed ?guards | first\nend');
  assert.deepEqual(r.error, { line: 2, msg: '!shed is not yours yet' });
  r = world().run('!zzzzzzzzzz');
  assert.equal(r.error.msg, 'no verb !zzzzzzzzzz');
});

test('elif chains pick the first true arm, else is optional', () => {
  const w = world();
  w.ok('rite size n:\n  if n < 10: give "small"\n  elif n < 100: give "mid"\n  elif n < 1000: give "big"\n  else: give "vast"\n  end\nend\n' +
    '!say (&size 5)\n!say (&size 50)\n!say (&size 500)\n!say (&size 5000)\nif no: !say "x" elif no: !say "y" end\n!say "done"');
  assert.deepEqual(w.said(), ['small', 'mid', 'big', 'vast', 'done']);
});

test('lists, #, identity and false values', () => {
  const w = world();
  w.ok([
    'let l = [1, "two", [3]]',
    '!say #l',
    '!say #"four"',
    '!say #[]',
    '!say l = l',
    '!say [1] = [1]',
    '!say (?guards | first) = (?guards | take 1 | first)',
    'each v in [no, nil, 0, "", []]: if v: !say "true" end end',
    '!say "" + [1, "a", yes, nil]',
    '!say ?guards | take 2 | count',
    '!say ?guards | near @wren 160 | count',
    '!say l.size',
  ].join('\n'));
  assert.deepEqual(w.said(), [3, 4, 0, true, false, true, '[1, a, yes, nil]', 2, 2]);
  assert.match(w.st().lastError.msg, /that is a list: use each or first/);
});

test('text escapes, joins and number printing', () => {
  const w = world();
  w.ok('!say "a \\"b\\"\\nc"\n!say "n=" + 10 / 4\n!say 1 / 3 + ""\n!say "at " + @wren + " " + yes + " " + nil\n!say "~ not a comment" ~ but this is');
  assert.deepEqual(w.said(), ['a "b"\nc', 'n=2.5', '0.3', 'at Iris yes nil', '~ not a comment']);
  const r = world().run('!say "open');
  assert.equal(r.ok, false);
  assert.match(r.error.msg, /loose text/);
});

test('scramble keeps the layout and hides every letter and digit', () => {
  const src = 'on hurt:\n  if @wren.hp < 35: !hold 5 end ~ Note\nend\n';
  const out = scramble(src);
  assert.equal(out.length, src.length);
  assert.doesNotMatch(out, /[A-Za-z0-9]/);
  for (let i = 0; i < src.length; i++) {
    if (/[A-Za-z0-9]/.test(src[i])) assert.notEqual(out[i], src[i]);
    else assert.equal(out[i], src[i]);
  }
  assert.equal(scramble(src), out);
  assert.equal(scramble('aa'), scramble('a') + scramble('a'));
  const marks = new Set('abcdefghijklmnopqrstuvwxyz0123456789'.split('').map(scramble));
  assert.equal(marks.size, 36);
  for (const m of marks) assert.equal(m.length, 1);
});

test('fmt', () => {
  assert.equal(fmt(3), '3');
  assert.equal(fmt(2.25), '2.3');
  assert.equal(fmt(-0.01), '0');
  assert.equal(fmt('t'), 't');
  assert.equal(fmt(true), 'yes');
  assert.equal(fmt(false), 'no');
  assert.equal(fmt(null), 'nil');
  assert.equal(fmt([1, 'a', null]), '[1, a, nil]');
  assert.equal(fmt({ label: 'Mara' }), 'Mara');
  assert.equal(fmt({}), 'thing');
});

test('parse: shape, stray words and misplaced blocks', () => {
  const p = parse('let a = 1\non hurt: !say a end');
  assert.equal(p.ok, true);
  assert.equal(p.ast.body.length, 2);
  assert.deepEqual(parse('!say 1\nend').error, { line: 2, msg: "did not expect 'end'" });
  assert.deepEqual(parse('if yes:\n  on hurt: stop end\nend').error, { line: 2, msg: 'on belongs at the top of a script' });
  assert.match(parse('each g in [1]:\n every 2: stop end\nend').error.msg, /every belongs at the top/);
  assert.match(parse('x = 3').error.msg, /did not expect 'x' \(to set a name: let x = \.\.\.\)/);
  assert.match(parse('let Big = 1').error.msg, /did not expect 'B'/);
  assert.match(parse('let if = 1').error.msg, /did not expect 'if'/);
  assert.deepEqual(parse('!say 1\n\non hurt:\n  if yes:\n    stop\n').error, { line: 4, msg: "loose end: ':' never met 'end'" });
  // the indentation says the 'end' on line 3 belongs to line 1, so the 'if' is the one left open
  assert.deepEqual(parse('on hurt:\n  if yes: stop\nend').error, { line: 2, msg: "loose end: ':' never met 'end'" });
  assert.deepEqual(parse('on hurt:\nif yes: stop\nend').error.line, 1);
  assert.equal(parse('').ok, true);
  assert.equal(parse('~ only a note\n').ok, true);
});

test('faults: types, division, unknown property', () => {
  const cases = [
    ['!say 1 + @wren', /cannot do number \+ thing/],
    ['!say 4 / 0', /divide by nothing/],
    ['!say 4 % 0', /divide by nothing/],
    ['!say nothing_here', /nothing called nothing_here/],
    ['!say ?guards.hp', /that is a list: use each or first/],
    ['!say @wren.wings', /Iris has no \.wings/],
    ['!say @keeper.hp', /nil has no \.hp/],
    ['!say ?raid < 10', /cannot do nil < number/],
    ['wait "long"', /wait wants a number, got text/],
    ['!say 5 | count', /count wants a list, got number/],
  ];
  for (const [src, re] of cases) {
    const w = world();
    w.ok(src);
    assert.match(w.st().lastError.msg, re, src);
    assert.equal(w.st().faults, 1);
    assert.deepEqual(w.calls, []);
  }
});

test('stop ends one activation; handlers run in source order; globals are shared', () => {
  const w = world();
  w.ok('let seen = 0\non hurt: let seen = seen + 1 !say "first " + seen end\non hurt:\n  if seen < 2: stop end\n  !say "second"\nend');
  w.M.emit('hurt');
  w.M.emit('hurt');
  assert.deepEqual(w.said(), ['first 1', 'first 2', 'second']);
  assert.equal(w.st().state, 'running');
});

test('slots: install replaces, a bad install keeps the old thread, cut and cutAll, status', () => {
  const w = world();
  assert.deepEqual(w.M.status(), []);
  w.ok('on hurt: !say "one" end');
  w.ok('on hurt: !say "two" end');
  w.M.emit('hurt');
  assert.deepEqual(w.said(), ['two']);
  assert.equal(w.run('on hurt: !say "three"').ok, false);
  w.M.emit('hurt');
  assert.deepEqual(w.said(), ['two', 'two']);

  w.M.install(2, 'every 1: !say "tick" end');
  assert.deepEqual(w.M.status().map(s => [s.slot, s.state]), [[0, 'empty'], [1, 'running'], [2, 'running']]);
  w.M.cut(1);
  w.M.emit('hurt');
  assert.equal(w.st().state, 'cut');
  w.M.cutAll();
  w.M.tick(3);
  assert.deepEqual(w.said(), ['two', 'two']);
  assert.ok(w.M.status().slice(1).every(s => s.state === 'cut' && s.acts === 0));
  w.ok('');
  assert.equal(w.st().state, 'empty');
});

test('the step budget resets after each wait', () => {
  const w = world();
  w.ok('let n = 0\nwhile n < 5:\n  let i = 0\n  while i < 60: let i = i + 1 end\n  let n = n + 1\n  wait 0\nend\n!say n');
  for (let i = 0; i < 6; i++) w.M.tick(0.1);
  assert.deepEqual(w.said(), [5]);
  assert.equal(w.st().faults, 0);
});

test('events raised while a thread runs are queued, not lost', () => {
  const w = world();
  const verb = w.host.verb;
  w.host.verb = (name, args, at) => {
    const r = verb(name, args, at);
    if (name === 'stun') w.M.emit('down', args[0]);
    return r;
  };
  w.ok('on guard g: !stun g !say "after stun" end\non down g: !say "down " + g end');
  w.M.emit('guard', w.g3);
  assert.deepEqual(w.said(), ['after stun', 'down g3']);
});

test('weft.js has no imports and only the spec exports', () => {
  assert.deepEqual(Object.keys(weft).sort(), ['createMachine', 'fmt', 'parse', 'scramble']);
});

test('beginner slips get errors that say what to do', () => {
  assert.deepEqual(parse('on hurt\n  if @wren.hp < 35: !hold 5 end\nend').error, { line: 1, msg: "on needs a ':' before its block (found 'if')" });
  assert.match(parse('on hurt:\n  if @wren.hp < 35 !hold 5 end\nend').error.msg, /^if needs a ':'/);
  assert.match(parse('!Hold 3').error.msg, /lowercase/);
  assert.match(parse('! hold 3').error.msg, /no space after !: !hold/);
  assert.match(parse('!hold 3.').error.msg, /property name/);
});

test('a missing inner end is blamed on the block that lost it', () => {
  const src = 'on hurt:\n  if @wren.hp < 35: !hold 5\nend\non guard g: !say g end\n';
  assert.deepEqual(parse(src).error, { line: 2, msg: "loose end: ':' never met 'end'" });
  const two = 'on call n:\n  if n = 1: !hold 6 end\n  if n = 2: !say 2\n  if n = 3: !say 3 end\nend\n';
  assert.deepEqual(parse(two).error, { line: 3, msg: "loose end: ':' never met 'end'" });
});

test('install never throws on a tree too deep to check', () => {
  const M = createMachine({ known: () => 'ok', names: () => [], query: () => null, at: () => null, prop: () => 0, verb: () => true, label: () => 'x', dist: () => 0 });
  for (const n of [5000, 6000, 7000, 9000]) {
    let r;
    assert.doesNotThrow(() => { r = M.install(0, '!say ' + 'not '.repeat(n) + '1'); });
    assert.equal(typeof r.ok, 'boolean');
  }
});

// The story's spine (run 9 treatment §3, §4): Adrian at his table, the father clue, the choice at the clock tower and
// both of its roads (ending C included), Charon's speech before the cot, Argus met before the second rescue, the
// story flags in the checkpoint, the camp's named talk, and the tower's minute hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, updateStory, tickFade } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { hall, initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const pe = await import(S + 'persuade.js');
const SP = await import(S + 'script/spine.js');
const H = await import(S + 'hacks.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player, adrian = G.residents[0], tower = world.plaza.tower;

// Everything Lethe said and everything that reached the feed, in order (the feed itself keeps only the last few).
const heard = [], seenFeed = new WeakSet();
function frame(dt = 1 / 30) {
  G.t += dt;
  if (G.tallyLine && heard[heard.length - 1] !== G.tallyLine.text) heard.push(G.tallyLine.text);
  for (const f of G.feed) if (!seenFeed.has(f)) { seenFeed.add(f); heard.push(f.text); }
  if (!G.over) tickFade(dt);
  if (G.over) { /* the end screen */ }
  else if (G.dialog) updateDialog();
  else {
    if (G.realm === 'sim') { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
    for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
    updateStory(dt);
  }
  endFrame();
}
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { if (each) each(i); frame(); } };
const press = code => { pressed.add(code); frame(); };
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const lastPage = () => G.dialog && G.dialog.idx === G.dialog.pages.length - 1;
const readTo = () => { for (let i = 0; i < 20 && G.dialog && !(G.dialog.options && lastPage()); i++) press('KeyE'); };
const said = () => heard;

test('Adrian keeps the window table at the café, with two cups; the friend is Cass', () => {
  const s = G.cafeSeat, cafe = world.places.cafe[0];
  assert.ok(s && adrian.seat === s && adrian.kin && adrian.name === 'Adrian');
  assert.ok(Math.hypot(s.x - cafe.door.x, s.y - cafe.door.y) < 2 * world.T, 'by the café door');
  assert.ok(world.walkPx(s.x, s.y) && world.walkPx(s.hers.x, s.hers.y), 'both chairs stand on the pavement');
  assert.equal(G.residents[1].name, 'Cass'); assert.ok(G.residents[1].friend);
  run(3);
  assert.ok(Math.hypot(adrian.x - s.x, adrian.y - s.y) < 8, 'he is in his chair');
  assert.equal(adrian.act.seat, s); assert.equal(adrian.facing, s.facing);
  // He says his three lines in turn.
  const lines = [0, 1, 2, 3].map(() => ag.lineFor(adrian));
  assert.deepEqual(lines.slice(0, 3).sort(), SP.ADRIAN_GREET.slice().sort()); assert.equal(lines[3], lines[0]);
});

test('the father clue: he tells her his daughter is late, and Control answers it once', () => {
  assert.equal(G.stage, 0);
  G.dialog = null; put(p, { x: adrian.x, y: adrian.y + 22 });
  pe.residentMenu(adrian);
  assert.ok(SP.ADRIAN_GREET.includes(G.dialog.pages[0]), G.dialog.pages[0]);
  assert.ok(G.clues.includes('father'));
  assert.equal(G.thought.text, SP.FATHER_CLUE);
  assert.equal(G.tallyLine && G.tallyLine.text, SP.FATHER_LETHE);
  G.dialog = null; G.tallyLine = null;
  pe.residentMenu(adrian); G.dialog = null;
  assert.equal(G.clues.filter(c => c === 'father').length, 1); assert.equal(G.tallyLine, null, 'once');
  assert.ok(!G.clues.includes('echo'), 'his lines turn over: that is not the echo');
});

test('the stutter, the dream, and the choice at the tower: locked, read through, two roads', () => {
  G.clues = ['father', 'clock', 'hungry']; G.crackIn = 0;
  G.on.clue('cloud'); assert.ok(G.crackIn > 0);
  run(8); assert.equal(G.stage, 1); assert.equal(G.thought.text, SP.STUTTER_IRIS);
  G.dreamed = true; G.oda.hidden = false;                     // the first trip out, done by the smoke
  put(p, { x: G.oda.x + 20, y: G.oda.y }); G.hint = { kind: 'oda' }; G.on.interact();
  const d = G.dialog;
  assert.ok(d && d.locked, 'a locked scene'); assert.equal(d.speaker, 'Ruth'); assert.equal(d.pages.length, SP.CHOICE.length);
  press('Escape'); assert.equal(G.dialog, d, 'Escape does not close it');
  press('KeyE'); press('KeyE'); assert.equal(d.speaker, 'Iris', 'her thought is a page'); assert.equal(d.sub, 'thinking');
  for (let i = 0; i < 4; i++) press('KeyE');
  assert.equal(d.speaker, 'Control'); assert.equal(d.sub, SP.LETHE_ALL);
  const choir = G.residents.filter(r => r.choir);
  assert.ok(choir.every(r => r.lookUntil > G.t), 'everyone near enough turns to her while Control speaks');
  readTo();
  assert.ok(lastPage() && d.speaker === 'Ruth');
  assert.deepEqual(d.options.map(o => o.label), [SP.PUSH, SP.STAY]);
  press('Escape'); assert.equal(G.dialog, d, 'nor the choice');
  assert.ok(G.residents.every(r => !r.choir), 'and they let go when it is done');
});

test('letting Control take her hands: twenty seconds at her father\'s table, then Ruth asks again', () => {
  press('Digit2');
  assert.equal(G.dialog, null); assert.equal(G.story.stayed, 1);
  assert.ok(p.auto && p.autoLock > 19, 'Control has her hands'); assert.ok(G.oda.hidden, 'Ruth is gone');
  // Nothing she presses takes them back for twenty seconds.
  run(3, i => { if (i % 10 === 0) pressed.add('KeyW'); });
  assert.ok(p.auto, 'input is ignored');
  assert.ok(run(17) || true);
  assert.ok(said().some(t => t === `Adrian: "${SP.STAY_ADRIAN}"`), 'she sat at his table and he looked through her');
  assert.ok(Math.hypot(p.x - G.cafeSeat.hers.x, p.y - G.cafeSeat.hers.y) < 30, 'in the chair he keeps for her');
  // (Batch I: not "You have not pressed a key in fifteen seconds" while no key would do anything: that taunt is for
  // when she lets Control play by choice.)
  assert.ok(!said().includes(SP.AUTOPILOT[0][1]), 'no autopilot taunt while Control holds her hands');
  run(1);
  assert.ok(!p.auto, 'her hands come back'); assert.equal(G.tallyLine.text, SP.STAY_LETHE);
  run(5); assert.equal(G.thought.text, SP.STAY_IRIS);
  assert.ok(G.oda.hidden); run(SP.STAY_RETURN - 4); assert.ok(!G.oda.hidden, 'Ruth is back at the tower');
  // Saved: a reload offers the second asking, not the first.
  const back = clean(JSON.parse(JSON.stringify(capture())));
  assert.equal(back.story.stayed, 1);
  G.hint = { kind: 'oda' }; G.on.interact();
  assert.equal(G.dialog.pages[0], SP.CHOICE_AGAIN[0][1]); assert.equal(G.dialog.pages[1], SP.CHOICE[5][1], 'then the stone, not the clock again');
  // (Batch H: Control's three pages are not said twice.)
  for (const pg of SP.CHOICE.slice(6, 9)) assert.ok(!G.dialog.pages.includes(pg[1]), 'not again: ' + pg[1]);
  assert.ok(G.dialog.locked);
});

test('choosing Control twice is the blue ending: THE AFTERNOON KEPT YOU', () => {
  readTo();
  const saved = JSON.stringify(G.story);
  press('Digit2');
  assert.ok(G.over && !G.over.win); assert.equal(G.over.title, SP.ENDING_C.title);
  assert.deepEqual(G.over.lines, SP.ENDING_C.lines);
  assert.equal(G.story.stayed, 2);
  // Back to where it was, for the rest of the story.
  G.over = null; G.story.stayed = JSON.parse(saved).stayed;
});

test('pushing the hand: the minute moves, Control lets go, and Ruth brings her out', () => {
  G.hint = { kind: 'oda' }; G.on.interact(); readTo();
  press('Digit1');
  assert.equal(G.story.pushed, true); assert.equal(G.clockMin, 11, 'eleven past, for her');
  assert.ok(G.dialog && G.dialog.locked); assert.equal(G.dialog.speaker, 'Control'); assert.equal(G.dialog.pages[0], SP.PUSHED[0][1]);
  press('Escape'); assert.ok(G.dialog, 'locked too');
  press('KeyE'); assert.equal(G.dialog.speaker, 'Ruth'); press('KeyE');
  assert.equal(G.dialog, null); assert.equal(G.clockMin, 10, 'and in here it is ten past again');
  run(1.5);
  assert.equal(G.realm, 'real'); assert.equal(G.stage, 2);
});

test('the Hall: the cot stays dark until Ruth has spoken; she hands over a tin; his cot has his name', () => {
  hall.grace = 99;
  put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); run(0.1);
  assert.equal(G.hint.kind, 'dark'); assert.equal(G.hint.text, SP.COT_DARK);
  press('KeyE'); run(0.5); assert.equal(G.realm, 'real', 'the dark cot does nothing');
  const cot = hall.cots.find(c => c.res && c.res.kin);
  put(hall.me, { x: cot.x + 30, y: cot.y }); run(0.1);
  assert.equal(G.hint.kind, 'father'); press('KeyE'); assert.equal(G.thought.text, SP.FATHER_COT_IRIS);
  put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); run(0.1); press('KeyE');
  const d = G.dialog;
  assert.ok(d && d.locked && d.speaker === 'Ruth'); assert.equal(d.pages.length, SP.HALL_SPEECH.length);
  press('Escape'); assert.equal(G.dialog, d);
  p.body = 40;
  for (let i = 0; i < SP.TIN_PAGE; i++) press('KeyE');
  assert.equal(d.speaker, 'Iris'); assert.ok(p.body >= 85 && hall.ateOnce, 'she eats as part of the scene');
  for (let i = 0; i < 10 && G.dialog; i++) press('KeyE');
  assert.ok(G.story.toldHall);
  put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); run(0.1);
  assert.equal(G.hint.kind, 'cot');
  put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); run(0.1); press('KeyE');
  assert.deepEqual(G.dialog.pages, [SP.HALL_AGAIN], 'the second time, only the last line'); G.dialog = null;
});

test('after the first rescue, Max calls by radio; nothing waits for him, and meeting him gives his escort hacks', () => {
  G.stage = 4; G.realm = 'sim'; G.control = 'wren'; G.op.unlocked = true;
  const a = G.residents.find(r => !r.kin && !r.friend && r.alive);
  pe.addDoubt(a, 3 - a.doubt, 'test');
  const fake = { id: 'rX', name: 'Someone', out: true };
  G.freed.push(fake);
  put(p, { x: a.x + 20, y: a.y }); pe.residentMenu(a);
  const wake = G.dialog.options.find(o => /^Wake them/.test(o.label));
  assert.ok(!wake.disabled, 'the wake is open before the meeting: ' + wake.note); G.dialog = null;
  assert.ok(!H.unlocked('mask') && !H.unlocked('exit'), 'no escort hacks before the meeting');
  // (Batch E: one clause, the most urgent goal winning. A wake waiting is more pressing than the meeting; with nobody
  // convinced, the meeting is the line.)
  run(0.2); assert.match(G.objective, /^Wake /, 'the wake wins over the meeting'); assert.doesNotMatch(G.objective, /console/);
  const d0 = a.doubt; a.doubt = 2;
  run(0.2); assert.match(G.objective, /Someone at the console wants to meet you/, 'nothing more pressing: the meeting is the line');
  a.doubt = d0;
  // At the console in the Hall.
  G.realm = 'real'; hall.grace = 99; put(hall.me, { x: hall.console.x + 10, y: hall.console.y + 30 }); run(0.1);
  assert.equal(G.hint.kind, 'argus'); press('KeyE');
  const d = G.dialog; assert.ok(d.locked); assert.equal(d.speaker, 'Max'); assert.equal(d.pages.length, SP.ARGUS_MEET.length);
  press('KeyE'); assert.equal(d.speaker, 'Iris');
  for (let i = 0; i < 10 && G.dialog; i++) press('KeyE');
  assert.ok(G.story.metArgus);
  run(0.1); assert.equal(G.hint.kind, 'console'); assert.equal(G.thought.text, SP.TIP_SWITCH, 'the switch tip, the first time the console is near');
  assert.ok(H.unlocked('mask') && H.unlocked('exit'), 'and now he has his escort hacks');
  G.realm = 'sim';
  G.freed.pop();
});

test('Adrian between rescues, and too deep to wake while Control can wear him', () => {
  const was = G.freed.slice();
  G.freed.length = 0; G.freed.push({}, {});
  assert.equal(ag.lineFor(adrian), SP.ADRIAN_LATER[1][1]);
  G.freed.push({}, {});
  assert.equal(ag.lineFor(adrian), SP.ADRIAN_LATER[0][1]);
  G.freed.length = 0; G.freed.push(...was);
  put(p, { x: adrian.x + 20, y: adrian.y }); pe.residentMenu(adrian);
  assert.equal(G.dialog.options.find(o => /^Wake them/.test(o.label)).note, SP.TOO_DEEP);
  assert.equal(G.thought.text, SP.TOO_DEEP_IRIS); G.dialog = null;
});

test('the story flags ride in the checkpoint, and an old save without them reads back empty', () => {
  G.story.weird = { no: 1 }; G.story['bad key'] = true; G.story.rescued = ['cass', 'nico', { x: 1 }];
  const s = clean(JSON.parse(JSON.stringify(capture())));
  assert.equal(s.story.pushed, true); assert.equal(s.story.toldHall, true); assert.equal(s.story.metArgus, true);
  assert.deepEqual(s.story.rescued, ['cass', 'nico']); assert.ok(!('weird' in s.story) && !('bad key' in s.story));
  const old = capture(); delete old.story;
  assert.deepEqual(clean(JSON.parse(JSON.stringify(old))).story, {});
  delete G.story.weird; delete G.story['bad key']; delete G.story.rescued;
  // Resuming fills the same object: nothing holding G.story loses it.
  const keep = G.story;
  G.on.resume(s);
  assert.equal(G.story, keep); assert.equal(G.story.metArgus, true);
});

test('ranks and acts read as things Iris sees; the minute hand trembles more with each act', () => {
  assert.equal(SP.RANK_TEXT[1][0], 'FOCUS'); assert.match(SP.RANK_TEXT[1][1], /stand in the gap/);
  assert.equal(SP.ACT_TEXT[2].title, 'THE MINUTE HAND TREMBLES'); assert.match(SP.ACT_TEXT[2].oda, /^Ruth: Two out\./);
  const spread = act => { G.stage = 4; G.act = act; let lo = 9, hi = -9; for (let t = 0; t < 20; t += 0.013) { const a = SP.minuteHand(G, t); lo = Math.min(lo, a); hi = Math.max(hi, a); } return hi - lo; };
  const ten = 10 / 60 * Math.PI * 2;
  G.stage = 0; assert.equal(SP.minuteHand(G, 3), ten, 'ten past, still');
  assert.equal(spread(1), 0); assert.ok(spread(2) > 0.01); assert.ok(spread(3) > spread(2) * 1.5);
  G.clockMin = 11; G.stage = 6; assert.equal(SP.minuteHand(G, 3), 11 / 60 * Math.PI * 2); G.clockMin = 10;
});

test('camp talk: a named pair plays once both speakers are at the camp', async () => {
  const { updateHall: tickHall } = await import(S + 'hall.js');
  G.realm = 'real'; G.control = 'wren'; G.stage = 4; hall.grace = 99; G.dialog = null;
  const was = G.freed.slice();
  G.freed.length = 0;
  G.freed.push({ name: 'Cass Moreau', authored: 'cass' }, { name: 'Bas Quint', authored: 'bas' });
  hall.talk.t = 0; hall.talk.i = 9; hall.talk.lines = []; hall.talk.heard = new Set();
  const heard = [];
  for (let i = 0; i < 400; i++) { tickHall(0.1); const l = hall.talk.lines[hall.talk.i]; if (l && heard[heard.length - 1] !== l) heard.push(l); }
  assert.ok(heard.includes('Bas Quint: Nobody keeps score out here?'), 'Bas, with anyone: ' + heard.slice(0, 6).join(' | '));
  assert.ok(!heard.some(l => /tab for nineteen years/.test(l)), 'no Nico, no reply from him');
  G.freed.push({ name: 'Nico Brandt', authored: 'nico' }); hall.talk.t = 0; hall.talk.i = 9;
  for (let i = 0; i < 100; i++) { tickHall(0.1); const l = hall.talk.lines[hall.talk.i]; if (l && heard[heard.length - 1] !== l) heard.push(l); }
  assert.ok(heard.includes('Cass Moreau: She still owes me a coffee.') && heard.includes('Nico Brandt: I will put it on her tab. It has been on her tab for nineteen years.'));
  G.freed.length = 0; G.freed.push(...was); G.realm = 'sim';
});

test('before the Warden, Ruth says her piece; then the Warden walks in', () => {
  G.realm = 'sim'; G.stage = 4; G.dialog = null; G.goal = G.freed.length || 1;
  if (!G.freed.length) G.freed.push({ name: 'Someone', out: true });
  frame();
  assert.ok(G.dialog && G.dialog.speaker === 'Ruth'); assert.deepEqual(G.dialog.pages, SP.BEFORE_WARDEN);
  assert.equal(G.stage, 4, 'not yet');
  press('KeyE'); press('KeyE');
  assert.equal(G.stage, 5);
});

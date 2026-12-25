// QA (Trials and Bets, 2026-12-25): Trials and Bets do what their words say, and practice never changes the City.
// 1. "Three blind corners" could not be won: FREEZE CAMERA costs 20 and the Bet's budget was "under 60", so the third
//    camera always settled it OVER BUDGET. Now: under 100, three cameras alone (60) the top grade.
// 2. Practice ran in the live street ("Never touch the street", the Car vault replay): a resident who saw her vault a
//    car reported it and the City grew Watched (saved in `p`), even after the run was over. Now the street forgets
//    practice (src/mind/senses.js PRACTICE): nothing remembered, passed on or reported, before or after the run ends.
// 3. "Never touch the street" never checked the street. Now the road surface (not the pavement) ends it, the kick
//    comes after the two cars, and it needs a car near her.
// Review of 90a5de3: a run puts back where Lethe last placed her (BOARD); her blows on someone real in a run leave
//    nothing behind; the no-street Watcher is always there to kick; a real Watcher's blow is not practice; the flying
//    kick is in the air.
// 5. A fail says why (src/script/mastery.js TRIAL_LINES[id].fails), and Max's hack count is put back after a run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const HK = await import(S + 'hacks.js');
const TK = await import(S + 'tick.js');
const TF = await import(S + 'traffic.js');
const LN = await import(S + 'lessons.js');
const MA = await import(S + 'mastery.js');
const TR = await import(S + 'trials.js');
const CV = await import(S + 'civic.js');
const SN = await import(S + 'mind/senses.js');
const { finishReport, think, mindOf, reactions, gossip } = await import(S + 'mind/brain.js');
const { report, tell, BOARD } = await import(S + 'mind/tally.js');
const { hooks } = await import(S + 'combat.js');
const { tickFade } = await import(S + 'story.js');
const { LS } = LN, { MS } = MA, { MIND } = SN;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(12); HK.initHacks(); TK.initTick(); TF.initTraffic(6);
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null, rank: 4 });
G.op.unlocked = true; G.op.auto = true;
const ALL = ['voice', 'chair', 'air', 'traffic', 'walls', 'focus', 'hand'];
function fresh() {
  LN.initLessons(); MA.initMastery(); LS.on = true; LS.mode = 'teach';
  for (const id of ALL) LS.done[id] = 2;
  for (const u of G.ushers) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  G.ushers.length = 0; G.heat.clear(); G.freed = []; G.goal = 6; G.op.slack = 100; G.watch = null; G.feed.length = 0;
  Object.assign(G, { stage: 4, dialog: null, fade: null, stand: null, beat: null, registrar: null });
  Object.assign(p, { x: home.door.x, y: home.door.y + 6, ko: 0, koStand: false, roof: false, vault: null, dodge: null, landing: null, focusOn: false });
}
const tick = secs => { for (let t = 0; t < secs; t += 0.1) { G.t += 0.1; tickFade(0.1); HK.updateHacks(0.1); MA.updateMastery(0.1); } };
const throughFade = () => { for (let i = 0; i < 30 && G.fade; i++) { G.t += 0.1; tickFade(0.1); MA.updateMastery(0.1); } };
const settleOut = () => { tick(0.2); throughFade(); tick(0.2); };
const said = re => G.feed.some(f => re.test(f.text));
const witness = () => G.residents.find(r => r.kind === 'resident' && !r.bot && !r.kin && !r.authored && !r.awake && !r.dazed && !r.out && r.alive !== false);
// A road tile with pavement beside it, and where to stand on each (tile centres).
function kerb() {
  const { T, W, H, ROAD, PAVE, tileAt } = world;
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    if (tileAt(x, y) === ROAD && tileAt(x, y - 1) === PAVE) return { road: { x: (x + 0.5) * T, y: (y + 0.5) * T }, pave: { x: (x + 0.5) * T, y: (y - 0.5) * T } };
  }
  return null;
}
const carBy = at => { TF.cars.push({ id: 'qacar', x: at.x + 200, y: at.y, len: 96, wid: 46, dx: 1, dy: 0, v: 0 }); };
const noCar = () => { for (let i = TF.cars.length - 1; i >= 0; i--) if (TF.cars[i].id === 'qacar') TF.cars.splice(i, 1); };

test('"Three blind corners" is won by freezing three cameras the real way, and the top grade is theirs alone', () => {
  fresh(); for (const c of HK.CAMS) c.frozen = 0;
  assert.ok(MA.startTrial('chair'));
  for (const cam of HK.CAMS.slice(0, 3)) {
    G.hacks.cool.cam = 0; p.x = cam.x + 10; p.y = cam.y + 10;
    assert.equal(HK.fire('cam', cam), null, 'the freeze goes in');
    tick(1);
  }
  ag.extract(witness());
  assert.equal(MS.best.chair, 3, `three cameras at ${HK.HACKS.cam.cost} each, under ${TR.BLIND.budget}: settled ${MS.last?.how}`);
  assert.ok(said(/Three blind corners/));
});

test('practice is forgotten by the street: a report from the Trial changes neither the City nor Wanted, even landing after it', () => {
  fresh(); CV.initCivic();
  const before = JSON.stringify(CV.civicSnapshot() ?? null), board = G.heat.get('player') || 0;
  assert.ok(MA.startTrial('air'));
  tick(0.1);
  assert.ok(SN.PRACTICE.open, 'the run is practice');
  // What she does meanwhile is tagged as it happens: heads turn, nobody keeps it, nobody offers to tell.
  const a = witness();
  a.x = p.x + 30; a.y = p.y; a.act = { type: 'idle', t: 1 }; mindOf(a);
  const ev = SN.stir('vault', p.x, p.y, { who: p });
  assert.equal(ev.practice, true);
  assert.ok(!reactions(a, ev, true).some(o => o[0] === 'report'), 'nobody reports practice');
  think(a);
  assert.ok(!mindOf(a).mem.eps.some(e => e.what === 'vault' && e.who === 'player'), 'and nobody remembers it');
  // One already on their way to tell (an act from before the tag, or dated inside the run) is turned away, then or later.
  const ep = { what: 'vault', who: 'player', x: p.x, y: p.y, t: MIND.now, sal: 0.9, src: 'saw' };
  a.act = { type: 'report', t: 0, about: ep, phase: 'do' };
  MA.leaveRun(); tick(0.3);
  assert.equal(SN.PRACTICE.open, null, 'the run is over');
  finishReport(a);                                         // (the report lands a little after: she walked off to make it)
  assert.equal(JSON.stringify(CV.civicSnapshot() ?? null), before, 'the City as it stood before the Trial');
  assert.equal(report(a, ep, () => G.heat.set('player', 99)), false, 'nor Wanted');
  assert.equal(G.heat.get('player') || 0, board);
  // Passed on in gossip? Not from practice.
  const b = G.residents.find(r => r !== a && r.kind === 'resident' && !r.bot);
  mindOf(a).mem.eps.push({ ...ep, id: 'qa-practice' });
  assert.ok(!gossip(a, b).some(([, , e]) => e.id === 'qa-practice'), 'no rumour of it');
  mindOf(a).mem.eps = mindOf(a).mem.eps.filter(e => e.id !== 'qa-practice');
  // The street outside a run is the street as ever.
  const real = SN.stir('vault', p.x, p.y, { who: p });
  assert.equal(real.practice, false);
  assert.ok(reactions(a, real, true).some(o => o[0] === 'report'), 'a real vault can be reported');
});

test('the Car vault replay (where she stands) is practice too', () => {
  fresh(); carBy(p);
  try {
    assert.equal(MA.replayWhyNot('traffic'), '');
    assert.ok(MA.startReplay('traffic'));
    tick(0.1);
    assert.ok(SN.PRACTICE.open, 'on while the replay runs');
    assert.equal(SN.stir('vault', p.x, p.y, { who: p }).practice, true);
    const t = MIND.now;
    MA.leaveRun(); settleOut();
    assert.equal(MS.run, null); assert.equal(SN.PRACTICE.open, null);
    assert.equal(SN.practiceEp({ what: 'vault', who: 'player', t }), true, 'what was seen in it stays practice');
  } finally { noCar(); }
});

test('"Never touch the street": the road ends it (the pavement does not), the kick comes after the cars, and it needs a car near', () => {
  const k = kerb(); assert.ok(k, 'a kerb');
  fresh(); p.x = k.pave.x; p.y = k.pave.y;
  const traffic = TF.cars.splice(0);                       // (the street's own cars are put back after)
  try {
    assert.equal(MA.trialWhyNot('air'), 'where the traffic is', 'no car near her');
    carBy(k.pave);
    assert.equal(MA.trialWhyNot('air'), '');
    assert.ok(MA.startTrial('air')); tick(0.2);
    assert.ok(TR.onRoad({ ...p, x: k.road.x, y: k.road.y }) && !TR.onRoad(p), 'the road is road, the pavement is not');
    p.x = k.road.x; p.y = k.road.y; p.vault = { dx: 0, dy: 1 }; tick(2); p.vault = null;
    assert.ok(MS.run && !MS.run.done, 'in the air over the road: still on');
    tick(TR.NO_STREET.grace - 0.2); assert.ok(!MS.run.done, 'a landing between two cars: still on');
    p.x = k.pave.x; p.y = k.pave.y; tick(3); assert.ok(!MS.run.done, 'the pavement is hers');
    const foe = G.ushers.find(u => u.trial && !u.leaving);
    emit('landed', 'flykick', false, false, foe); assert.ok(!MS.run.done, 'the kick before the cars is not it');
    emit('vault', { len: 96 }); emit('vault', { len: 96 });
    emit('landed', 'flykick', false, false, foe);
    assert.ok(MS.best.air >= 1, 'two cars, then the kick');
    assert.ok(said(/The street never had you/));
    settleOut();
    // Walking the road: over.
    p.x = k.pave.x; p.y = k.pave.y; assert.ok(MA.startTrial('air')); tick(0.2);
    p.x = k.road.x; p.y = k.road.y; tick(TR.NO_STREET.grace + 0.3);
    assert.equal(MS.last.how, 'fail'); assert.ok(said(/Your feet found the road/), 'its own words');
    settleOut();
  } finally { noCar(); TF.cars.push(...traffic); }
});

test('a fail says why: each Trial\'s reason has its own line', () => {
  fresh();
  const k = kerb(); p.x = k.pave.x; p.y = k.pave.y; carBy(k.pave);
  try {
    // Between two ticks, Focus never started.
    MA.startTrial('focus'); throughFade(); tick(TR.BETWEEN.start + 0.5);
    assert.ok(said(/You never went in/)); assert.ok(!said(/stepped out of the gap/)); settleOut();
    // Tower to café, out of time.
    MA.startTrial('walls'); throughFade(); p.roof = true; tick(TR.TOWER_CAFE.limit + 0.5); p.roof = false;
    assert.ok(said(/Too slow\. Again from the tower/)); assert.ok(!said(/The street had you/)); settleOut();
    // One hand, one stand: three down with no Stop, and a second Stop.
    MA.startTrial('hand'); throughFade(); for (const u of G.ushers.filter(u => u.trial && !u.leaving)) emit('guardDown', u, p);
    assert.ok(said(/no Stop/)); settleOut();
    MA.startTrial('hand'); throughFade(); emit('stop'); emit('stop');
    assert.ok(said(/A second hand/)); settleOut();
    // Never touch the street, knocked down.
    p.x = k.pave.x; p.y = k.pave.y; MA.startTrial('air'); tick(0.2); MA.runKO();
    assert.ok(said(/"Down\. The cars/)); assert.ok(!said(/Too slow\. The cars/)); settleOut();
  } finally { noCar(); }
});

test('Max\'s hack count is put back after a run (what a Trial or a replay fired is not his)', () => {
  fresh();
  const was = { ...G.hacks.fired };
  assert.ok(MA.startTrial('focus')); throughFade();
  G.hacks.fired.cam += 3;
  MA.leaveRun(); settleOut();
  assert.deepEqual(G.hacks.fired, was);
});

test('a run puts back where Lethe last placed her: a sighting made in practice is never used after it', () => {
  fresh(); carBy(p);
  try {
    tell('player', 10, 20, MIND.now, 'r1', true);
    const before = JSON.stringify(BOARD.get('player'));
    assert.ok(MA.startTrial('air')); tick(0.1);
    tell('player', p.x, p.y, MIND.now + 1, 'r2', true);          // (a stand-in, a camera, someone she hit: src/agents.js, src/hacks.js)
    MA.leaveRun(); settleOut();
    assert.equal(JSON.stringify(BOARD.get('player')), before);
    BOARD.delete('player');
    assert.ok(MA.startTrial('air')); tick(0.1); tell('player', p.x, p.y, MIND.now, 'r2', true);
    MA.leaveRun(); settleOut();
    assert.equal(BOARD.has('player'), false, 'nothing known before: nothing known after');
  } finally { noCar(); }
});

test('her blows on someone real in a run leave nothing behind: never down, no grudge, no feed, health given back', () => {
  fresh(); carBy(p);
  try {
    const r = witness(), by = G.residents.find(o => o !== r && o.kind === 'resident' && !o.bot);
    r.hp = 5; r.act = { type: 'idle', t: 1 }; r.x = p.x + 20; r.y = p.y; by.x = p.x + 40; by.y = p.y;
    const rel = r.rel.get('player') || 0, relBy = by.rel.get('player') || 0, heat = G.heat.get('player') || 0;
    assert.ok(MA.startTrial('air')); tick(0.1);
    G.feed.length = 0;
    r.hp -= 16; hooks.onHit(p, r, { dmg: 16 }, 'jab', 16);       // (a blow that would have disconnected them)
    assert.ok(r.hp >= 1 && !r.dying, 'still up'); assert.equal(r.act.type, 'flee', 'they back off');
    assert.equal(r.rel.get('player') || 0, rel); assert.equal(by.rel.get('player') || 0, relBy, 'nobody takes sides');
    assert.ok(!said(/disconnected|stepped in/), 'nothing in the feed'); assert.equal(G.heat.get('player') || 0, heat);
    MA.leaveRun(); settleOut();
    assert.equal(r.hp, 5, 'their health as it was');
    // Outside a run, the same blow is real.
    r.hp = 30; r.act = { type: 'idle', t: 1 }; r.hp -= 16; hooks.onHit(p, r, { dmg: 16 }, 'jab', 16);
    assert.ok((r.rel.get('player') || 0) < rel, 'a real blow is remembered');
    r.hp = r.maxHp; r.rel.set('player', rel); G.heat.clear();
  } finally { noCar(); }
});

test('"Never touch the street": its Watcher beaten before the cars, a fresh one steps in; the flying kick is in the air', () => {
  const k = kerb();
  fresh(); p.x = k.pave.x; p.y = k.pave.y; carBy(k.pave);
  try {
    assert.ok(MA.startTrial('air')); tick(0.2);
    const first = G.ushers.find(u => u.trial && !u.leaving);
    first.hp = 0; first.leaving = true; first.dying = 0.01;      // (worn down by early kicks)
    tick(TR.NO_STREET.again + 0.3);
    const next = G.ushers.find(u => u.trial && u !== first && u.alive && !u.leaving);
    assert.ok(next, 'someone to kick');
    emit('vault', { len: 96 }); emit('vault', { len: 96 }); emit('landed', 'flykick', false, false, next);
    assert.ok(MS.best.air >= 1);
    settleOut();
    // The kick clears her dodge, and she is still off the ground.
    assert.equal(TR.onRoad({ ...p, x: k.road.x, y: k.road.y, dodge: null, atk: { phase: 'active', kind: 'flykick' } }), false);
    assert.equal(TR.onRoad({ ...p, x: k.road.x, y: k.road.y, dodge: null, atk: { phase: 'idle', kind: 'flykick' } }), true);
    // A real Watcher's blow on her in a run is not practice; hers and a practice Watcher's are.
    assert.ok(MA.startTrial('air')); tick(0.2);
    const real = { kind: 'usher', id: 'qa-real' }, prac = G.ushers.find(u => u.trial && !u.leaving);
    assert.equal(SN.stir('fight', p.x, p.y, { who: real, on: p }).practice, false);
    assert.equal(SN.stir('fight', p.x, p.y, { who: prac, on: p }).practice, true);
    assert.equal(SN.stir('fight', p.x, p.y, { who: p, on: prac }).practice, true);
    MA.leaveRun(); settleOut();
  } finally { noCar(); }
});

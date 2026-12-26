// The escort rework (src/persuade.js, src/agents.js, src/hacks.js, src/tick.js): convincing that can be read instead
// of guessed, a loss that costs one mark instead of two and a 45 s sulk, and a walk out Iris can actually do something
// about: a hand to hold, a doorway to hide in, Max's mask, door and seam pull, and the door Control holds from act 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { endFrame, pressed } = await import(S + 'input.js');
const { makePlayer, updatePlayer, resetAction } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const CB = await import(S + 'combat.js'), { physics, hooks } = CB;
const { initStory } = await import(S + 'story.js');
const rs = await import(S + 'rescues.js');
const SP = await import(S + 'script/spine.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');
const H = await import(S + 'hacks.js');
const { Up, Nm } = await import(S + 'names.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.realm = 'sim'; G.act = 1; G.op.unlocked = true;
const p = G.player, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const plain = () => G.residents.filter(r => !r.authored && !r.kin && !r.bot && r.alive && !r.awake && !r.dazed);
// A stretch of open pavement with room around it.
const open = (() => { for (let y = 200; y < world.PH - 200; y += 32) for (let x = 200; x < world.PW - 200; x += 32) if ([[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => world.walkPx(x + dx, y + dy))) return { x, y }; })();
// One frame of the street the way main.js runs it: Iris, the people, the Watchers (unless Max holds them), then the
// story's own clocks.
function frame(dt = 1 / 30) {
  G.t += dt;
  updatePlayer(dt); physics(p, dt);
  const w = dt * (G.ts ?? 1);
  for (const r of G.residents) { ag.updateResident(r, w); physics(r, w); }
  for (const u of G.ushers) { if (!(G.hold > 0) || u.leaving) ag.updateGuard(u, w); physics(u, w); }
  pe.updateStand(dt); pe.tryExtract(dt);
  endFrame();
}
const step = () => { for (let i = 0; i < 10 && G.dialog && !G.dialog.options; i++) { const d = G.dialog; if (d.idx < d.pages.length - 1) d.idx++; else { G.dialog = null; d.onEnd?.(); } } };
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { if (each) each(i); frame(); } };
const quiet = () => { for (const u of G.ushers) { u.alive = false; u.leaving = true; } G.ushers.length = 0; G.stand = null; };
// Someone awake and steady beside Iris, ready to walk out.
function walker() {
  quiet();
  const a = plain()[0];
  put(p, open); put(a, { x: open.x + 30, y: open.y });
  pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a);
  a.steady = a.follow = true; a.stay = false; a.insideT = 0; a.hp = a.maxHp;
  return a;
}
const usherAt = (a, dx = 20) => { const u = ag.spawnGuard(a); put(u, { x: a.x + dx, y: a.y }); u.spawnT = 0; return u; };

// Iris lands a real blow on u: face it, step in, press the strike key until it connects.
function blow(u) {
  for (let i = 0; i < 60 && !(u.stun > 0); i++) {
    if (dist(p, u) > 30) put(p, { x: u.x - 24, y: u.y });
    p.facing = Math.atan2(u.y - p.y, u.x - p.x);
    if (i % 6 === 0) pressed.add('KeyJ');
    frame();
  }
  return u.stun > 0;
}
const caseOf = a => { pe.residentMenu(a); step(); G.dialog.options.find(o => /Make your case/.test(o.label)).fn(); return G.dialog.options.slice(0, -1); };
const fresh = (a, rel = 0) => { a.read = false; a.shutT = 0; a.patience = 3; a.argued = false; a.tried.clear(); a.rel.set('player', rel); a.trusted = false; a.escort = 0; put(p, open); put(a, { x: open.x + 20, y: open.y }); };

test('every new word is a plain name from src/names.js', () => {
  for (const k of ['mask', 'exitDoor', 'seamPull', 'words', 'proof', 'trust', 'holdComfort', 'holdFear', 'holdSomeone', 'holdPride']) assert.ok(Up[k] && Nm[k], k);
  assert.equal(H.HACKS.mask.label, Up.mask); assert.equal(H.HACKS.exit.label, Up.exitDoor);
});

test('the greeting gives away what holds them; the card shows the three ways in; plain numbers, no tick marks', () => {
  const a = plain()[1]; fresh(a);
  pe.residentMenu(a); step();
  assert.ok(a.read, 'read on the greeting');
  assert.match(G.dialog.sub, new RegExp('held by ' + pe.holdName(a.hold)));
  assert.match(G.dialog.sub, /patience \d\/\d/); assert.doesNotMatch(G.dialog.sub, /doubt/, 'the card has the doubt');
  assert.doesNotMatch(G.dialog.sub + G.dialog.options.map(o => o.note).join(), /[●○]/);
  const k = G.dialog.card;
  assert.deepEqual(k.slots.map(s => s.k), [Up.words, Up.proof, Up.trust]);
  assert.equal(k.slots[0].note, pe.holdName(a.hold));
  if (a.doubt < 3) assert.equal(G.dialog.options.find(o => /^Wake them/.test(o.label)).note, 'needs doubt 3/3');
  G.dialog = null;
});

test('the argument that lands is the one that answers what they just said; rows carry no hold names', () => {
  const a = plain()[2]; fresh(a);
  const rows = caseOf(a), hello = G.dialog.pages[0];
  assert.ok(rows.every(o => !o.note), 'no notes before anything is tried: ' + rows.map(o => o.note));
  const strong = pe.LINK[hello];
  assert.ok(strong && rows.some(o => o.label === strong), 'the linked line is offered');
  rows.find(o => o.label === strong).fn();
  assert.ok(a.argued, 'it lands'); G.dialog = null;
});

test('the gentle line waits for trust; a miss is shown once, then swapped for a fresh wrong line', () => {
  const a = plain()[3]; fresh(a);
  let rows = caseOf(a);
  const hello = G.dialog.pages[0], own = new Set(pe.ARGS[a.hold].map(x => x[0]));
  const gentle = rows.find(o => own.has(o.label) && o.label !== pe.LINK[hello]);
  assert.ok(gentle, 'one more line for their hold');
  gentle.fn(); assert.equal(a.patience, 3, 'nearly: free'); assert.ok(!a.argued);
  rows = G.dialog.options.slice(0, -1);
  assert.match(rows.find(o => o.label === gentle.label).note, /^nearly · needs trust/);
  const wrong = rows.find(o => !own.has(o.label));
  wrong.fn(); assert.equal(a.patience, 2, 'a miss costs patience');
  rows = G.dialog.options.slice(0, -1);
  const shown = rows.find(o => o.label === wrong.label);
  assert.ok(shown.disabled && /^missed · not /.test(shown.note), 'shown as a miss');
  // Next choice: the missed row now holds a different wrong line.
  rows.find(o => o.label === gentle.label).fn();          // still nearly (no trust): free
  rows = G.dialog.options.slice(0, -1);
  assert.ok(!rows.some(o => o.label === wrong.label), 'the missed line is gone');
  assert.equal(rows.filter(o => !own.has(o.label)).length, 2, 'two wrong lines again: crossing off solves nothing');
  // With trust, the gentle line lands.
  a.rel.set('player', pe.ESC.weak);
  G.dialog.options.find(o => o.label === gentle.label).fn();
  assert.ok(a.argued, 'it lands with trust');
  G.dialog = null;
});

test('balance: matching labels or picking blind does not always land; reading the greeting does', () => {
  const people = G.residents.filter(r => !r.bot && !r.kin && !r.authored && r.alive && !r.awake && !r.dazed);
  const tryAll = pickRow => {
    let landed = 0, n = 0;
    for (let k = 0; k < 4; k++) for (const a of people) {
      fresh(a); a.doubt = 0;
      const rows = caseOf(a), hello = G.dialog.pages[0];
      for (let t = 0; t < 6 && !a.argued && !(a.shutT > 0) && G.dialog?.options; t++) {
        const live = G.dialog.options.slice(0, -1).filter(o => !o.disabled);
        const o = pickRow(live, a, hello, t); if (!o) break; o.fn();
      }
      n++; if (a.argued) landed++; G.dialog = null; a.shutT = 0; a.argued = false;
    }
    return landed / n;
  };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const label = tryAll((rows, a) => rows.find(o => o.note === pe.holdName(a.hold)) || rows[Math.floor(rnd() * rows.length)]);
  const blind = tryAll(rows => rows[Math.floor(rnd() * rows.length)]);
  const read = tryAll((rows, a, hello) => rows.find(o => o.label === pe.LINK[hello]));
  assert.ok(label < 0.95 && blind < 0.95, `label ${label.toFixed(2)} blind ${blind.toFixed(2)}`);
  assert.equal(read, 1, 'reading the link always lands');
});

test(`out of patience they stop listening for ${pe.ESC.shut}s, but the menu stays open for small talk`, () => {
  const a = plain()[4]; fresh(a); a.patience = 1;
  const own = new Set(pe.ARGS[a.hold].map(x => x[0]));
  caseOf(a).find(o => !own.has(o.label)).fn();
  assert.equal(a.shutT, pe.ESC.shut); G.dialog = null;
  pe.residentMenu(a); step();
  assert.ok(G.dialog.options, 'a menu, not one line');
  assert.ok(G.dialog.options.find(o => /Make your case/.test(o.label)).disabled);
  assert.ok(!G.dialog.options.find(o => /^Chat/.test(o.label)).disabled, 'small talk still reaches them');
  G.dialog = null; a.shutT = 0; a.patience = 3;
});

test('"Walk with me": talking on the way does not end it, and at the spot "Point at it" works', () => {
  const a = plain()[5]; fresh(a); a.shown = false; a.doubt = 1;
  pe.residentMenu(a); step();
  const walk = G.dialog.options.find(o => /^Walk with me/.test(o.label));
  if (pe.oddityHere()) { assert.ok(!walk, 'not offered with something already in sight'); G.dialog = null; return; }
  assert.ok(walk && !walk.disabled, 'offered'); assert.match(walk.note, /\d+m [a-z]+/);
  walk.fn(); step(); G.dialog = null;
  assert.equal(a.escort, pe.ESC.walkWith); assert.ok(a.walkTo);
  pe.residentMenu(a); step(); G.dialog = null;
  assert.ok(a.escort > 0, 'opening the menu does not cancel the walk');
  // At the spot (within 220 of it), with them beside her: the feed and the menu agree.
  const w = a.walkTo, at = [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60], [100, 0], [-100, 0], [0, 100], [0, -100]].map(([dx, dy]) => ({ x: w.x + dx, y: w.y + dy })).find(q => world.walkPx(q.x, q.y));
  put(p, at); put(a, { x: at.x + 20, y: at.y }); G.feed.length = 0;
  rs.updateRescues(1 / 30);
  assert.ok(a.seeIt, 'told they can see it');
  pe.residentMenu(a); step();
  const pt = G.dialog.options.find(o => /^Point at it/.test(o.label));
  assert.ok(pt && !pt.disabled, 'and Point at it is there: ' + pt?.note);
  pt.fn(); assert.ok(a.shown); G.dialog = null;
});

test('Mira: shown something first, then walked to a camera, she keeps walking', () => {
  G.story.metArgus = true;
  const m = G.residents.find(r => r.authored === 'mira');
  put(p, open); put(m, { x: open.x + 20, y: open.y }); m.shown = true; m.argusSpoke = false; m.escort = 0;
  pe.residentMenu(m); step();
  const walk = G.dialog.options.find(o => /Walk her to a camera/.test(o.label));
  if (!walk) { G.dialog = null; return; }                  // a camera right here: she is stood under it instead
  walk.fn(); step(); G.dialog = null;
  rs.updateRescues(1 / 30);
  assert.ok(m.escort > 0, 'the walk holds');
  m.escort = 0;
});

test(`a grab pins them: walking away does nothing, and only a blow on the ${Nm.watcher} frees them`, () => {
  const a = walker(), u = usherAt(a, -20);
  hooks.onHit(u, a);
  assert.ok(a.grab && u.grabbing === a, 'grabbed'); assert.ok(a.dazed, 'not put back by the blow');
  const at = { x: a.x, y: a.y };
  // Iris walks off.
  for (let i = 0; i < 30; i++) { p.x += 4; frame(); }
  assert.ok(a.grab, 'still held'); assert.ok(dist(a, at) < 4, 'and pinned where they stood');
  assert.ok(blow(u), 'a blow lands'); frame();
  assert.ok(!a.grab && !u.grabbing, 'the blow frees them'); assert.ok(a.dazed);
  quiet();
});

test(`a grab taken at arm's length closes in: the ${Nm.watcher} steps right up to them, body to body`, () => {
  // The browser QA: every grab began 44 to 48.5 px apart (bodies 11 and 9.5), and stayed there: the hand on screen
  // stopped short of her.
  const a = walker(), u = usherAt(a, -46);
  hooks.onHit(u, a);
  assert.ok(a.grab && u.grabbing === a, 'grabbed');
  const at = { x: a.x, y: a.y };
  for (let i = 0; i < 9; i++) frame();                   // 0.3 s
  assert.ok(a.grab && u.grabbing === a, 'still held');
  assert.ok(dist(a, u) <= u.r + a.r, `in contact: ${dist(a, u).toFixed(1)} px apart, bodies ${u.r} and ${a.r}`);
  assert.ok(dist(a, at) < 2, 'the one held is not pushed off by it');
  quiet();
});

test(`two ${Nm.watcher}s on one: the second one's blows do not knock them out of the first one's hands`, () => {
  // A play-test saw Bas shown GRABBED 38 to 87 px from the Watcher holding him: the other Watcher's blows had pushed
  // him off while the grip ran on.
  const a = walker(), u = usherAt(a, -20), v = usherAt(a, 20);
  hooks.onHit(u, a);
  assert.ok(a.grab && u.grabbing === a, 'grabbed by the first');
  const at = { x: a.x, y: a.y };
  for (let k = 0; k < 4; k++) {
    a.kx += -240; a.ky += 60;                          // the second one's blow lands (src/combat.js land: the knock)
    hooks.onHit(v, a);
    for (let i = 0; i < 12; i++) frame();
  }
  assert.ok(a.grab && a.grab.u === u, 'still in the first one\'s grip');
  assert.ok(dist(a, at) < 4, `pinned where they stood: moved ${dist(a, at).toFixed(1)} px`);
  assert.ok(dist(a, u) < a.grab.d + 1, 'within its hands');
  // And if they are parted anyway (carried off by something else), the grip is broken, not kept at a distance.
  a.x += 80; frame();
  assert.ok(!a.grab && !u.grabbing, 'parted: the grip is broken');
  quiet();
});

test(`Iris's blow that frees them knocks the ${Nm.watcher} back as any blow does (only the one held is pinned)`, () => {
  // The review: the grip pinned the one holding as well as the one held, so the freeing blow landed with no knock.
  const a = walker(), u = usherAt(a, -20);
  hooks.onHit(u, a);
  assert.ok(a.grab && u.grabbing === a, 'grabbed');
  put(p, { x: u.x - 24, y: u.y }); p.facing = 0;
  let moved = -1;
  for (let i = 0; i < 60 && moved < 0; i++) { if (i % 6 === 0) pressed.add('KeyJ'); const s0 = u.stun, x0 = u.x; frame(); if (u.stun > 0 && !(s0 > 0)) moved = Math.abs(u.x - x0); }
  assert.ok(moved >= 0, 'a blow lands');
  assert.ok(moved > 3, `and knocks it back: ${moved.toFixed(1)} px on impact`);
  assert.ok(!a.grab, 'and frees them');
  quiet();
});

test(`left alone, the grab takes ${pe.ESC.grab}s of world time: they keep two marks, no sulk; Max's hold and the gap stop it`, () => {
  const a = walker(), u = usherAt(a, -20);
  hooks.onHit(u, a);
  G.hold = 5; for (let i = 0; i < 30 * 4; i++) pe.updateStand(1 / 30);
  assert.ok(a.grab && a.dazed, 'Max holding them: the grip stands still'); G.hold = 0;
  G.gapStop = 5; for (let i = 0; i < 30 * 4; i++) pe.updateStand(1 / 30);
  assert.ok(a.grab && a.dazed, 'the gap between ticks: still'); G.gapStop = 0;
  G.ts = 0.22; for (let i = 0; i < 30 * (pe.ESC.grab + 0.2); i++) pe.updateStand(1 / 30);
  assert.ok(a.dazed, 'bullet time stretches it'); G.ts = 1;
  for (let i = 0; i < 30 * pe.ESC.grab; i++) pe.updateStand(1 / 30);
  assert.ok(!a.dazed && !a.awake, 'put back'); assert.equal(a.doubt, pe.ESC.backTo);
  assert.ok(!(a.shutT > 0) && !a.argued, 'not sulking, and the case can be made again');
  quiet();
});

test(`knocked out in a defence: up where she fell after ${pe.ESC.koGrace}s; nobody else is put back`, () => {
  const b = walker();                                       // walking out, not in this defence
  const a = walker(); a.steady = false; put(b, { x: open.x - 40, y: open.y });
  G.stand = { id: 'wK', who: a, phase: 'warn', t: 99, n: 1, spawned: 0, plain: true };
  const at = { x: p.x, y: p.y };
  G.on.playerKO();
  assert.equal(p.ko, pe.ESC.koGrace);
  run(pe.ESC.koGrace - 0.5);
  assert.ok(p.ko > 0 && a.dazed && b.dazed, 'still down; nobody put back');
  run(1);
  assert.ok(!(p.ko > 0) && p.hp > 0, 'up again'); assert.ok(dist(p, at) < 40, 'where she fell, not at home');
  assert.ok(a.dazed && b.dazed, 'the defended one and the walker are still awake');
  quiet();
});

// (Batch H: the grip's clock used to run while she was down, 3 s of a 6 s grace, so a knockout in a defence nearly always
// lost them. It waits for her now; once she is up, an unbroken grip still puts them back.)
test('knocked out in a defence while a Watcher has them: the grip waits for her to get up, then runs on', () => {
  const a = walker(); a.steady = false;
  G.stand = { id: 'wG', who: a, phase: 'wave', t: 0, n: 1, spawned: 1, plain: true };
  const u = usherAt(a, -20); u.wave = 'wG';
  G.on.playerKO(); hooks.onHit(u, a);
  run(pe.ESC.grab + 0.4);
  assert.ok(a.dazed && a.grab, 'still held, not put back while she is down'); assert.ok(p.ko > 0);
  run(pe.ESC.koGrace);
  assert.ok(!(p.ko > 0), 'up again');
  run(pe.ESC.grab + 0.4);
  assert.ok(!a.dazed, 'left alone, the grip finishes'); quiet();
});

test('hand in hand: a cut or a blow lets go; a Watcher must knock the hands apart before it can grab', () => {
  const a = walker(); put(a, { x: p.x - 15, y: p.y + 15 });
  assert.ok(pe.takeHand(a)); assert.equal(p.hand, a);
  resetAction(p); assert.equal(p.hand, null, 'a cut lets go');
  assert.ok(pe.takeHand(a));
  p.auto = true; pe.updateStand(1 / 30); assert.equal(p.hand, null, 'Control taking the reins lets go'); p.auto = false;
  assert.ok(pe.takeHand(a));
  const u = usherAt(a, -20);
  hooks.onHit(u, a);
  assert.ok(!a.grab && p.hand === null && a.stagger > 0, 'the first touch knocks the hands apart, no grab');
  const at = { x: a.x, y: a.y }; frame(); assert.ok(dist(a, at) < 2, 'they reel a moment');
  hooks.onHit(u, a);
  assert.ok(a.grab, 'the second touch takes hold');
  quiet(); a.grab = null; a.stagger = 0;
});

test('hidden in a doorway: half count once, a cooldown after, full count the second time; Watchers on the way search the door', () => {
  const a = walker(), b = world.buildings.find(b => world.walkPx(b.door.x, b.door.y + 20)) || world.buildings[0];
  put(a, { x: b.door.x, y: b.door.y + 20 }); put(p, { x: a.x + 25, y: a.y });
  const u = ag.spawnGuard(a); put(u, { x: a.x + 300, y: a.y }); u.spawnT = 0;
  assert.ok(pe.hideHere(a), 'by a door they can hide');
  a.insideT = 0; for (let i = 0; i < 30 * 2; i++) pe.updateStand(1 / 30);
  assert.ok(Math.abs(a.insideT - 1) < 0.1, 'half speed: ' + a.insideT);
  ag.updateGuard(u, 1 / 30); assert.ok(!u.leaving, 'the Watcher on its way keeps coming, to search');
  u.alive = false; quiet();
  for (let i = 0; i < 30 * (pe.ESC.hide + 1); i++) pe.updateStand(1 / 30);
  assert.ok(!(a.hidden > 0) && a.hideCd > 0, 'out, and a cooldown');
  assert.ok(!pe.hideHere(a), 'cannot hide again yet');
  for (let i = 0; i < 30 * (pe.ESC.hideCd + 1); i++) { pe.updateStand(1 / 30); a.insideT = 0; quiet(); }
  assert.ok(pe.hideHere(a), 'again after the cooldown');
  a.insideT = 0; for (let i = 0; i < 30 * 2; i++) pe.updateStand(1 / 30);
  assert.ok(a.insideT > 1.9, 'full count the second time');
  a.hidden = 0; quiet();
});

test(`${Nm.max}'s mask: cools 45s, slows Control's count to a quarter, and takes Iris past its threshold`, () => {
  const a = walker();
  G.story.metArgus = false; assert.ok(!H.unlocked('mask'));
  G.story.metArgus = true; assert.ok(H.unlocked('mask'));
  G.heat.delete('player'); G.hacks.cool.mask = 0;
  let up = 0, peak = 0;
  for (let i = 0; i < 30 * 120; i++) {
    if (!(a.masked > 0) && !(G.hacks.cool.mask > 0)) H.maskOn(a);
    H.updateHacks(1 / 30); pe.updateStand(1 / 30); quiet(); a.grab = null;
    if (a.masked > 0) up += 1 / 30;
    peak = Math.max(peak, G.heat.get('player') || 0);
  }
  assert.ok(up <= 60.5, 'masked at most half the time: ' + up.toFixed(1));
  assert.ok(peak >= 30, 'heat reaches 30: ' + peak);
  a.masked = 5; a.insideT = 0; for (let i = 0; i < 30 * 4; i++) pe.updateStand(1 / 30);
  assert.ok(Math.abs(a.insideT - 1) < 0.1, 'a quarter of the count while masked: ' + a.insideT);
  a.masked = 0; quiet();
});

test('DOOR OUT: only far from the tower, a short walk off, once per walk out, for that walker only, gone once they are out', () => {
  G.story.metArgus = true; G.exitDoor = null; G.hacks.cool.exit = 0; G.hacks.up = null; G.op.slack = 100;
  const ex = pe.exitPoint();
  const a = walker();
  // Near the tower: no targets.
  const nearSpot = [[200, 60], [-200, 60], [200, -60], [0, 220]].map(([dx, dy]) => ({ x: ex.x + dx, y: ex.y + dy })).find(q => world.walkPx(q.x, q.y));
  put(a, nearSpot); put(p, { x: a.x + 20, y: a.y });
  assert.equal(H.targetsInReach().filter(t => t.kind === 'exit').length, 0, 'nothing near the tower');
  // Far away: doors a short walk off (the owner's 250 px at most, 2026-12-24), on the pavement.
  assert.equal(H.EXIT_NEAR, 250, 'DOOR OUT reaches 250 px');
  assert.ok(H.EXIT_MIN > 0 && H.EXIT_MIN < H.EXIT_NEAR, 'and the band is not empty');
  const far = world.places.home.map(h => h.door).sort((x, y) => dist(y, ex) - dist(x, ex))[0];
  put(p, { x: far.x, y: far.y + 8 }); put(a, { x: far.x + 20, y: far.y + 8 });
  const tgs = H.targetsInReach().filter(t => t.kind === 'exit');
  assert.ok(tgs.every(t => dist(t, a) >= H.EXIT_MIN && dist(t, a) <= H.EXIT_NEAR && world.walkPx(t.x, t.y)), 'a short walk off, never on top of them');
  const door = H.doorNear(a);
  if (!door) { quiet(); return; }
  H.exitNear(door, undefined, a);
  assert.ok(G.exitDoor && G.exitDoor.who === a);
  assert.equal(H.doorNear(a), null, 'once per walk out');
  const b = walker(); put(b, { x: G.exitDoor.x, y: G.exitDoor.y }); b.outT = 0;
  pe.tryExtract(1 / 30); assert.ok(!b.out, 'not a way out for anyone else');
  put(a, { x: G.exitDoor.x, y: G.exitDoor.y }); G.act = 1;
  pe.tryExtract(1 / 30); assert.ok(a.out, 'out through it'); assert.equal(G.exitDoor, null, 'and the door goes with them');
  quiet();
});

test('DOOR OUT is cleared when its walker is put back', () => {
  const a = walker(); G.exitDoor = { x: 0, y: 0, t: 60, who: a };
  ag.resettle(a); assert.equal(G.exitDoor, null);
});

test('the seam pull: Iris beside them, most of a street nearer, once; only their own Watchers lose them', () => {
  const a = walker(), ex = pe.exitPoint();
  const far = world.places.home.map(h => h.door).sort((x, y) => dist(y, ex) - dist(x, ex))[0];
  put(p, { x: far.x + 300, y: far.y + 6 }); put(a, { x: far.x + 20, y: far.y + 6 });
  if (dist(a, ex) < pe.ESC.pullFrom) return;
  assert.ok(!pe.seamPull(a), 'not with Iris far from them');
  put(p, { x: far.x, y: far.y + 6 });
  const mine = usherAt(a, 300), hers = ag.spawnGuard(a); hers.target = p; put(hers, { x: a.x - 300, y: a.y }); hers.spawnT = 0;
  const len = q => world.findPath(q.x, q.y, ex.x, ex.y).reduce((s, n, i, l) => s + (i ? dist(n, l[i - 1]) : 0), 0);
  const before = len(a);
  assert.ok(pe.seamPull(a));
  assert.ok(before - len(a) > pe.ESC.pull * 0.5, 'nearer by the path');
  assert.ok(dist(p, a) < 40, 'Iris comes too');
  assert.ok(mine.leaving && !hers.leaving, 'only the walker\'s own Watchers lose them');
  assert.ok(!pe.seamPull(a), 'once');
  quiet();
});

test(`from act ${pe.ESC.towerFrom} Control holds the door: ${pe.ESC.tower}s in the ring, a grab starts it again, one alarm per walker`, () => {
  const a = walker(), ex = pe.exitPoint();
  G.act = 1; put(a, ex); pe.tryExtract(1 / 30); assert.ok(a.out, 'act 1: straight out');
  const b = walker(); G.act = 2; put(b, ex); put(p, { x: ex.x + 30, y: ex.y });
  const warn = () => G.feed.filter(f => /holding the door/.test(f.text)).length, n0 = warn();
  for (let i = 0; i < 30 * (pe.ESC.tower - 1); i++) pe.tryExtract(1 / 30);
  assert.ok(!b.out && b.outT > 0, 'still holding');
  put(b, { x: ex.x + 200, y: ex.y }); pe.tryExtract(1 / 30); put(b, ex);       // a step out and back in
  b.grab = { u: {}, t: 0 }; pe.tryExtract(1 / 30); assert.ok(b.outT < 0.01, 'a grab starts the count again'); b.grab = null;
  for (let i = 0; i < 30 * (pe.ESC.tower + 0.2); i++) pe.tryExtract(1 / 30);
  assert.ok(b.out, 'out'); assert.equal(warn() - n0, 1, 'one alarm');
  G.act = 1; quiet();
});

test(`followers: past ${ag.FOLLOW.lost} they call for ${ag.FOLLOW.grace}s before stopping to wait, and come again once she is within ${ag.FOLLOW.fetch}`, () => {
  const a = walker();
  for (let i = 0; i < 30 * (ag.FOLLOW.grace - 1); i++) { put(p, { x: a.x + ag.FOLLOW.lost + 50, y: a.y }); ag.updateResident(a, 1 / 30); }
  assert.ok(a.follow && a.lostT > 0, 'calling');
  for (let i = 0; i < 30 * 2; i++) { put(p, { x: a.x + ag.FOLLOW.lost + 50, y: a.y }); ag.updateResident(a, 1 / 30); }
  assert.ok(!a.follow && a.lostWait, 'stopped, to wait for her');
  // (Batch B: passing by no longer picks them up; she has to come right up to them.)
  put(a, { x: a.x, y: a.y }); a.waitAt = null;
  put(p, { x: a.x + ag.FOLLOW.regain - 20, y: a.y }); ag.updateResident(a, 1 / 30);
  assert.ok(!a.follow, 'not picked up in passing');
  put(p, { x: a.x + ag.FOLLOW.fetch - 20, y: a.y }); ag.updateResident(a, 1 / 30);
  assert.ok(a.follow, 'coming again');
  quiet();
});

test('the E prompt says "holding hands" while she holds them', () => {
  const a = walker(); put(a, { x: p.x - 15, y: p.y + 15 }); pe.takeHand(a);
  assert.equal(ag.describe(a), 'steady, holding your hand');
  pe.dropHand(); quiet();
});

test(`the blow that frees someone knocks the ${Nm.watcher} back as far as any blow, though it was body to body with them`, () => {
  // The second Chrome QA: struck from the far side, it was driven into the one it held (who does not give while the
  // grip lasts) and moved 6.5 px, against 13 to 19 for a blow on one standing free.
  const { holds } = CB;
  const sep = () => {                              // bodies kept apart, as src/main.js separate does
    const es = G.ents.filter(e => e.alive && !e.away);
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
      const a = es[i], b = es[j], dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || .01;
      if (d >= min) continue;
      const pa = holds(a, b), pb = holds(b, a); if (pa && pb) continue;
      const push = (min - d) / (pa || pb ? 1 : 2);
      if (!pa) world.moveEntity(a, -dx / d * push, -dy / d * push); if (!pb) world.moveEntity(b, dx / d * push, dy / d * push);
    }
  };
  // A frame in src/main.js's order: bodies kept apart (separate) before the grip is looked at (src/persuade.js).
  const step = (dt = 1 / 30) => {
    G.t += dt; updatePlayer(dt); physics(p, dt);
    for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
    for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
    sep(); pe.updateStand(dt); pe.tryExtract(dt); endFrame();
  };
  const knock = held => {
    const a = walker(), u = usherAt(a, -46); a.follow = a.steady = false;     // (stood where they are, not walking after Iris)
    // (Nobody else about: the earlier tests leave a knot of the freed round this spot, and it boxed the Watcher in.)
    const others = G.residents.filter(r => r !== a && !r.away); others.forEach(r => { r.away = true; });
    if (held) { hooks.onHit(u, a); for (let i = 0; i < 9; i++) { step(); } assert.ok(a.grab && u.grabbing === a); }
    else put(a, { x: a.x + 200, y: a.y });          // (nobody behind it)
    put(p, { x: u.x - 24, y: u.y }); p.facing = 0;
    let at = null, most = 0;
    for (let i = 0; i < 60 && !(u.stun > 0); i++) { at = { x: u.x, y: u.y }; p.facing = Math.atan2(u.y - p.y, u.x - p.x); if (i % 6 === 0) pressed.add('KeyJ'); step(); }
    for (let i = 0; i < 21 && u.stun > 0; i++) { step(); most = Math.max(most, dist(u, at)); }      // while it reels from the blow
    a.away = false; others.forEach(r => { r.away = false; }); quiet();
    return most;                                // (the furthest it was sent from where it was struck)
  };
  const free = knock(false), freeing = knock(true);
  assert.ok(freeing >= 0.8 * free && freeing > 12, `knocked ${freeing.toFixed(1)} px off the one it held, ${free.toFixed(1)} px standing free`);
});

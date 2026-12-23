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
const { endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer, resetAction } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, hooks } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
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
function frame(dt = 1 / 30) {
  G.t += dt;
  updatePlayer(dt); physics(p, dt);
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  pe.updateStand(dt); pe.tryExtract(dt);
  endFrame();
}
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

test('every new word is a plain name from src/names.js', () => {
  for (const k of ['mask', 'exitDoor', 'seamPull', 'words', 'proof', 'trust', 'holdComfort', 'holdFear', 'holdSomeone', 'holdPride']) assert.ok(Up[k] && Nm[k], k);
  assert.equal(H.HACKS.mask.label, Up.mask); assert.equal(H.HACKS.exit.label, Up.exitDoor);
});

test('the greeting gives away what holds them; the card shows the three ways in', () => {
  const a = plain()[1]; a.read = false; a.shutT = 0; a.patience = 3;
  put(p, open); put(a, { x: open.x + 20, y: open.y });
  pe.residentMenu(a);
  assert.ok(a.read, 'read on the greeting');
  assert.match(G.dialog.sub, new RegExp('held by ' + pe.holdName(a.hold)));
  assert.match(G.thought?.text || '', /./, 'Iris says it');
  const k = G.dialog.card;
  assert.deepEqual(k.slots.map(s => s.k), [Up.words, Up.proof, Up.trust]);
  assert.equal(k.slots[0].note, pe.holdName(a.hold));
  assert.equal(k.doubt, Math.min(3, a.doubt | 0));
  G.dialog = null;
});

test('the arguments stay the same between talks; a wrong one is crossed off; the gentle one waits for trust', () => {
  const a = plain()[2]; a.read = true; a.shutT = 0; a.patience = 3; a.argued = false; a.tried.clear();
  a.rel.set('player', 0); a.trusted = false;
  put(p, open); put(a, { x: open.x + 20, y: open.y });
  const labels = () => { pe.residentMenu(a); G.dialog.options.find(o => /Make your case/.test(o.label)).fn(); return G.dialog.options.slice(0, 4).map(o => o.label); };
  const one = labels(), two = labels();
  assert.deepEqual(one, two, 'stable per person');
  const opts = G.dialog.options.slice(0, 4);
  assert.equal(opts.filter(o => o.note === pe.holdName(a.hold)).length, 1, 'one strong argument for their hold');
  // The gentle one before trust: "nearly", and no patience lost.
  const weak = opts.find(o => /needs trust/.test(o.note));
  assert.ok(weak, 'a gentler one, waiting for trust');
  weak.fn(); assert.equal(a.patience, 3); assert.ok(!a.argued);
  // A wrong one costs patience and is crossed off.
  const wrong = G.dialog.options.slice(0, 4).find(o => !o.note.startsWith(pe.holdName(a.hold)));
  wrong.fn(); assert.equal(a.patience, 2); assert.equal(a.tried.size, 1);
  const crossed = G.dialog.options.slice(0, 4).find(o => o.label === wrong.label);
  assert.ok(crossed.disabled && /^missed · not /.test(crossed.note));
  // With trust, the gentle one lands.
  a.rel.set('player', pe.ESC.weak);
  G.dialog.options.slice(0, 4).find(o => o.label === weak.label).fn();
  assert.ok(a.argued, 'it lands with trust');
  G.dialog = null;
});

test(`out of patience they stop listening for ${pe.ESC.shut}s, but the menu stays open for small talk`, () => {
  const a = plain()[3]; a.read = true; a.shutT = 0; a.patience = 1; a.argued = false; a.tried.clear();
  put(p, open); put(a, { x: open.x + 20, y: open.y });
  pe.residentMenu(a); G.dialog.options.find(o => /Make your case/.test(o.label)).fn();
  G.dialog.options.slice(0, 4).find(o => !o.note.startsWith(pe.holdName(a.hold))).fn();
  assert.equal(a.shutT, pe.ESC.shut); G.dialog = null;
  pe.residentMenu(a);
  for (let i = 0; i < 6 && G.dialog && !G.dialog.options; i++) G.dialog.idx = G.dialog.pages.length - 1, G.dialog = G.dialog.options ? G.dialog : (pe.residentMenu(a), G.dialog);
  assert.ok(G.dialog.options, 'a menu, not one line');
  assert.ok(G.dialog.options.find(o => /Make your case/.test(o.label)).disabled);
  assert.ok(!G.dialog.options.find(o => /^Chat/.test(o.label)).disabled, 'small talk still reaches them');
  G.dialog = null; a.shutT = 0; a.patience = 3;
});

test('with nothing wrong in sight, "Walk with me" takes them to the nearest thing that is', () => {
  const a = plain()[4]; a.shutT = 0; a.escort = 0; a.shown = false; a.doubt = Math.max(1, a.doubt | 0);
  put(p, open); put(a, { x: open.x + 20, y: open.y });
  pe.residentMenu(a);
  const walk = G.dialog.options.find(o => /^Walk with me/.test(o.label));
  if (pe.oddityHere()) { assert.ok(!walk, 'not offered with something already in sight'); G.dialog = null; return; }
  assert.ok(walk && !walk.disabled, 'offered');
  assert.match(walk.note, /\d+m [a-z]+/, 'the note says how far and which way');
  walk.fn();
  for (let i = 0; i < 6 && G.dialog; i++) { const d = G.dialog; if (d.options) break; if (d.idx < d.pages.length - 1) d.idx++; else { G.dialog = null; d.onEnd && d.onEnd(); } }
  assert.equal(a.escort, pe.ESC.walkWith); assert.ok(a.walkTo);
  a.escort = 0; G.dialog = null;
});

test(`a Watcher's blow becomes a grab: hit it within ${pe.ESC.grab}s and it lets go; let it finish and they keep two marks`, () => {
  const a = walker(), u = usherAt(a);
  hooks.onHit(u, a);
  assert.ok(a.grab && u.grabbing === a, 'grabbed'); assert.ok(a.dazed, 'not put back by the blow');
  run(1);
  u.stun = 1; pe.updateStand(1 / 30);
  assert.ok(!a.grab && !u.grabbing, 'stunned, it lets go'); assert.ok(a.dazed);
  u.stun = 0; put(u, { x: a.x + 20, y: a.y });
  hooks.onHit(u, a); assert.ok(a.grab);
  run(pe.ESC.grab + 0.3);
  assert.ok(!a.dazed && !a.awake, 'put back'); assert.equal(a.doubt, pe.ESC.backTo);
  assert.ok(!(a.shutT > 0), 'and not sulking about it');
  quiet();
});

test(`Iris knocked out in a defence has ${pe.ESC.koGrace}s to get up`, () => {
  const a = walker(); a.steady = false;
  G.stand = { id: 'wT', who: a, phase: 'warn', t: 99, n: 1, spawned: 0, plain: true };
  p.ko = 99;
  for (let i = 0; i < (pe.ESC.koGrace - 1) * 30; i++) pe.updateStand(1 / 30);
  assert.ok(a.dazed && G.stand, 'still awake after a few seconds down');
  for (let i = 0; i < 2 * 30; i++) pe.updateStand(1 / 30);
  assert.ok(!a.dazed && !G.stand, 'put back once the grace runs out'); assert.equal(a.doubt, pe.ESC.backTo);
  p.ko = 0; quiet();
});

test('hand in hand they keep her pace; a blow, a dodge or a cut lets go', () => {
  const a = walker();
  assert.ok(pe.takeHand(a)); assert.equal(p.hand, a);
  // A cut (anything that resets Iris) lets go.
  resetAction(p); assert.equal(p.hand, null);
  assert.ok(pe.takeHand(a));
  p.atk.phase = 'windup'; pe.updateStand(1 / 30); assert.equal(p.hand, null, 'an attack lets go'); p.atk.phase = 'idle';
  // Walk a few seconds: they stay at her side.
  put(p, open); put(a, { x: open.x - 20, y: open.y }); pe.takeHand(a);
  for (let i = 0; i < 30; i++) { p.x += 2; p.facing = 0; ag.updateResident(a, 1 / 30); }
  assert.ok(dist(a, p) < 40, 'at her side: ' + dist(a, p));
  pe.dropHand(); quiet();
});

test('hidden in a doorway, Control counts at half speed and sends no one', () => {
  const a = walker(), b = world.buildings.find(b => world.walkPx(b.door.x, b.door.y + 20)) || world.buildings[0];
  put(a, { x: b.door.x, y: b.door.y + 20 });
  assert.ok(pe.hideHere(a), 'by a door they can hide');                       // no doorway in reach of this spot of pavement
  assert.equal(a.hidden, pe.ESC.hide);
  a.insideT = pe.ESC.linger - 1; const n = G.ushers.length;
  for (let i = 0; i < 30 * 4; i++) pe.updateStand(1 / 30);
  assert.equal(G.ushers.length, n, 'nobody sent while hidden');
  assert.ok(a.insideT > pe.ESC.linger - 1 && a.insideT < pe.ESC.linger + 1.5, 'half speed');
  a.hidden = 0; quiet();
});

test(`${Nm.max}'s escort hacks: only after the meeting; masked, Control stops counting; a door near them goes out`, () => {
  const a = walker();
  G.story.metArgus = false; assert.ok(!H.unlocked('mask') && !H.unlocked('exit'));
  G.story.metArgus = true; assert.ok(H.unlocked('mask') && H.unlocked('exit'));
  const heat = G.heat.get('player') || 0;
  H.maskOn(a); assert.equal(a.masked, H.HACKS.mask.lasts); assert.ok((G.heat.get('player') || 0) > heat, 'the trace is on Iris instead');
  a.insideT = 5; for (let i = 0; i < 30; i++) pe.updateStand(1 / 30); assert.equal(a.insideT, 5, 'not counted while masked');
  const door = H.doorNear(a) || H.DOORS[0];
  H.exitNear(door); assert.ok(G.exitDoor && G.exitDoor.t === H.HACKS.exit.lasts);
  assert.ok(pe.exits().some(e => dist(e, G.exitDoor) < 1), 'a way out now');
  for (let i = 0; i < 30 * (H.HACKS.exit.lasts + 1); i++) pe.updateStand(1 / 30);
  assert.equal(G.exitDoor, null, 'for a minute');
  a.masked = 0; quiet();
});

test('the seam pull: most of a street nearer the tower, once per walk out', () => {
  const a = walker(), ex = pe.exitPoint();
  // Somewhere far from the tower.
  const far = world.places.home.map(h => h.door).sort((x, y) => dist(y, ex) - dist(x, ex))[0];
  put(p, { x: far.x, y: far.y + 6 }); put(a, { x: far.x + 20, y: far.y + 6 });
  if (dist(a, ex) < pe.ESC.pullFrom) return;
  const before = world.findPath(a.x, a.y, ex.x, ex.y).reduce((s, n, i, l) => s + (i ? dist(n, l[i - 1]) : 0), 0);
  assert.ok(pe.seamPull(a));
  const after = world.findPath(a.x, a.y, ex.x, ex.y).reduce((s, n, i, l) => s + (i ? dist(n, l[i - 1]) : 0), 0);
  assert.ok(before - after > pe.ESC.pull * 0.5, `nearer by the path: ${before | 0} -> ${after | 0}`);
  assert.ok(dist(p, a) < 40, 'Iris comes too');
  assert.ok(!pe.seamPull(a), 'once');
  quiet();
});

test(`from act ${pe.ESC.towerFrom} Control holds the door: ${pe.ESC.tower}s in the ring, and a grab starts it again`, () => {
  const a = walker(), ex = pe.exitPoint();
  G.act = 1; put(a, ex); pe.tryExtract(1 / 30); assert.ok(a.out, 'act 1: straight out');
  const b = walker(); G.act = 2; put(b, ex); put(p, { x: ex.x + 30, y: ex.y });
  for (let i = 0; i < 30 * (pe.ESC.tower - 1); i++) pe.tryExtract(1 / 30);
  assert.ok(!b.out && b.outT > 0, 'still holding');
  b.grab = { u: {}, t: 0 }; pe.tryExtract(1 / 30); assert.ok(b.outT < 0.01, 'a grab starts the count again'); b.grab = null;
  for (let i = 0; i < 30 * (pe.ESC.tower + 0.2); i++) pe.tryExtract(1 / 30);
  assert.ok(b.out, 'out');
  G.act = 1; quiet();
});

test(`followers: past ${ag.FOLLOW.lost} they call for ${ag.FOLLOW.grace}s before stopping, and come again within ${ag.FOLLOW.regain}`, () => {
  const a = walker();
  put(p, { x: a.x + ag.FOLLOW.lost + 50, y: a.y });
  for (let i = 0; i < 30 * (ag.FOLLOW.grace - 1); i++) ag.updateResident(a, 1 / 30), put(p, { x: a.x + ag.FOLLOW.lost + 50, y: a.y });
  assert.ok(a.follow && a.lostT > 0, 'calling');
  for (let i = 0; i < 30 * 2; i++) ag.updateResident(a, 1 / 30), put(p, { x: a.x + ag.FOLLOW.lost + 50, y: a.y });
  assert.ok(!a.follow, 'stopped');
  put(p, { x: a.x + ag.FOLLOW.regain - 20, y: a.y }); ag.updateResident(a, 1 / 30);
  assert.ok(a.follow, 'coming again');
  assert.ok(ag.FOLLOW.near > 1 && ag.FOLLOW.far > ag.FOLLOW.near, 'and they hurry when far behind');
  quiet();
});

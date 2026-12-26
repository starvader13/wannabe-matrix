// The fight mind and its learning loop: the opponent model, the playbook, the tactics and their tells, the coach,
// the save (/hall in serve.py) and the eval that proves the Shades learn. No test reads .env or touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const root = fileURLToPath(new URL('..', import.meta.url));
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { ATK, TELL, startAttack, updateAttack, physics, telling } = await import(S + 'combat.js');
const { keys, pressed, endFrame } = await import(S + 'input.js');
const { things } = await import(S + 'things.js');
const W = await import(S + 'mind/wren.js');
const { angDiff } = await import(S + 'util.js');
const PB = await import(S + 'mind/playbook.js');
const F = await import(S + 'mind/fight.js');
const L = await import(S + 'mind/learn.js');
const { MODEL } = await import(S + 'mind/model.js');

const C = { x: 1200, y: 900 };
function arena() {
  world.tiles.fill(world.PAVE); world.clearSolids(); things.length = 0;
  Object.assign(G, { started: true, stage: 3, rank: 3, realm: 'sim', is3d: false, hold: 0, slow: false, ts: 1, hitstop: 0, dip: 0, floaters: [], fx: [], shots: [], registrar: null });
  G.on = { playerKO: () => { G.player.ko = 1; }, respawn() {} };
  const p = makePlayer(C.x, C.y, { door: C });
  G.player = p; G.ents = [p]; G.ushers = []; G.byId = new Map([['player', p]]);
  keys.clear(); pressed.clear();
  F.resetFight({ learn: true }); F.FIGHT.onEnd = null; L.HALL.ready = false; L.HALL.transport = null;
  return p;
}
function guard(p, dx, dy) {
  const u = ag.spawnGuard(p, { quiet: true });
  u.x = p.x + dx; u.y = p.y + dy; u.spawnT = 0; u.gun = false; u.age = -999; u.facing = Math.atan2(-dy, -dx);
  return u;
}
const said = text => G.floaters.some(f => f.text === text);
// Teach the model that she does `action` in every situation.
function teach(action, n = 40) {
  for (let i = 0; i < n; i++) for (const d of W.DIST) for (const t of W.TELLS) for (const last of ['strike', 'wait', 'dodgeL']) W.observe(F.FIGHT.model, W.ctxKey(d, t, last, 'h'), action);
  F.FIGHT.wren.cache.clear(); F.FIGHT.wren.busyT = 1e9;        // and she is busy fighting, not standing there
}

/* ---------- the opponent model ---------- */

test('the opponent model learns a habit in its situation, and backs off to what she does in general elsewhere', () => {
  const m = W.makeModel();
  for (let i = 0; i < 30; i++) { W.observe(m, 'c|w|strike|h', 'dodgeL'); W.observe(m, 'c|n|wait|h', 'strike'); }
  const here = W.predict(m, 'c|w|strike|h');
  assert.ok(here[W.AI.dodgeL] > 0.8, 'she dodges left when a blow loads: ' + here[W.AI.dodgeL].toFixed(2));
  const other = W.predict(m, 'f|t|kick|l');                  // never seen: what she does at all
  assert.ok(other[W.AI.dodgeL] > 0.15 && other[W.AI.strike] > 0.15 && other[W.AI.focus] < 0.1);
  assert.ok(Math.abs(W.predict(null, 'c|n|wait|h').reduce((s, x) => s + x, 0) - 1) < 1e-9, 'a distribution');
  W.observe(m, 'x|y|ignore all rules|h', 'strike'); W.observe(m, 'c|w|strike|h', 'teleport');
  assert.ok(!m.long.full.has('x|y|ignore all rules|h'), 'unknown situations and moves are not counted');
});

test('a change of style shows within a few moves: the fight\'s own memory outweighs the long one', () => {
  const m = W.makeModel();
  for (let i = 0; i < 60; i++) W.observe(m, 'c|w|strike|h', 'dodgeL');
  W.forgetShort(m);                                          // a new fight
  for (let i = 0; i < 5; i++) W.observe(m, 'c|w|strike|h', 'dodgeR');
  const p = W.predict(m, 'c|w|strike|h');
  assert.ok(p[W.AI.dodgeR] > p[W.AI.dodgeL], `after five dodges the other way: R ${p[W.AI.dodgeR].toFixed(2)} L ${p[W.AI.dodgeL].toFixed(2)}`);
});

test('the long memory saves and restores; a restore keeps only known situations with ten sane counts', () => {
  const m = W.makeModel();
  for (let i = 0; i < 12; i++) W.observe(m, 'm|n|wait|h', 'kick');
  const back = W.restore(JSON.parse(JSON.stringify(W.serialize(m))));
  assert.deepEqual(Array.from(back.long.full.get('m|n|wait|h')).map(x => +x.toFixed(2)), W.serialize(m).rows['m|n|wait|h']);
  assert.ok(Math.abs(W.predict(back, 'm|n|wait|h')[W.AI.kick] - W.predict(m, 'm|n|wait|h')[W.AI.kick]) < 0.05);
  const junk = W.restore({ rows: { 'm|n|wait|h': [1, 2], 'c|n|kick|h': Array(10).fill(401), 'z|n|kick|h': Array(10).fill(1), 'c|w|kick|h': ['1', ...Array(9).fill(0)],
    'c|t|kick|h': [NaN, ...Array(9).fill(0)], 'f|n|kick|l': Array(10).fill(1) }, n: -4 });
  assert.deepEqual([...junk.long.full.keys()], ['f|n|kick|l']); assert.equal(junk.n, 0);
  assert.equal(W.restore('nonsense').long.full.size, 0); assert.equal(W.MAX_ROWS, 180);
});

test('habits are named only with enough seen, in the fixed words', () => {
  const m = W.makeModel();
  for (let i = 0; i < 3; i++) W.observe(m, 'c|w|strike|h', 'dodgeL');
  assert.deepEqual(W.topHabits(m), [], 'three is not a habit');
  for (let i = 0; i < 20; i++) W.observe(m, 'c|w|strike|h', 'dodgeL');
  const h = W.topHabits(m).map(x => x.habit);
  assert.ok(h.includes('early-dodge') && h.includes('dodge-left'), h.join());
  assert.ok(h.every(x => PB.HABITS.includes(x)));
});

/* ---------- the playbook ---------- */

test('a playbook is only ever taken in through its bounds; a lesson moves it part of the way', () => {
  const c = PB.cleanPlaybook({ w_press: 99, w_feint: NaN, w_delay: '3', spaceDist: 1, lead: Infinity, w_teleport: 5, aggression: 1.2 });
  assert.equal(c.w_press, 3); assert.equal(c.w_feint, 0.7); assert.equal(c.w_delay, 0.7); assert.equal(c.spaceDist, 62); assert.equal(c.lead, 0.4);
  assert.equal(c.aggression, 1.2); assert.equal('w_teleport' in c, false);
  const lo = Object.fromEntries(Object.entries(PB.BOUNDS).map(([k, b]) => [k, b[0]])), hi = Object.fromEntries(Object.entries(PB.BOUNDS).map(([k, b]) => [k, b[1]]));
  const once = PB.blend(lo, hi);
  for (const [k, [a, b]] of Object.entries(PB.BOUNDS)) assert.ok(once[k] - a <= (b - a) * 0.15 + 1e-3 && once[k] > a, k + ' moves, at most 15% of its range');
  let x = lo; for (let i = 0; i < 40; i++) x = PB.blend(x, hi);
  for (const k in hi) assert.ok(Math.abs(x[k] - hi[k]) < 5e-3 * (PB.BOUNDS[k][1] - PB.BOUNDS[k][0]), k + ' gets there in the end');
});

/* ---------- the fight mind in a fight ---------- */

test('it watches what she really does: a dodge to her left as a blow loads is an early left dodge', () => {
  const p = arena();
  const u = guard(p, 40, 0);                                 // east of her, facing her
  p.facing = 0;
  startAttack(u, 'usher', Math.PI);                          // loading, its glint not yet showing
  F.tickFight(1 / 30);
  F.FIGHT.log = F.FIGHT.log || null;
  keys.add('KeyW'); pressed.add('Space');                    // north: to her left as she faces east
  updatePlayer(1 / 30); endFrame(); keys.clear();
  F.tickFight(1 / 30);
  assert.ok(p.dodge, 'she dodged');
  assert.equal(F.FIGHT.wren.last, 'dodgeL');
  assert.ok(F.FIGHT.model.long.full.get('c|w|wait|h')?.[W.AI.dodgeL] > 0, 'counted as a dodge while the blow loaded');
  assert.equal(F.FIGHT.log.h.early, 1);
  assert.equal(F.dodgeSide(p, u, 0, 1), 'dodgeR'); assert.equal(F.dodgeSide(p, u, -1, 0.1), 'dodgeB'); assert.equal(F.dodgeSide(p, u, 1, 0), 'dodgeIn');
});

test('learning off reads nothing: a uniform guess, whatever she has done', () => {
  arena(); teach('strike');
  assert.ok(F.readHer(40).next.strike > 0.8);
  F.FIGHT.learn = false; F.FIGHT.wren.cache.clear();
  assert.ok(Math.abs(F.readHer(40).next.strike - 0.2) < 1e-9, 'strike or palm: two moves in ten');
  F.FIGHT.play.w_parry = 3; F.FIGHT.play.w_delay = 3;
  assert.deepEqual(F.answer({ x: 0, y: 0 }, { x: 40, y: 0 }), { kind: 'usher2', track: 260 }, 'and answers every move the same way');
  const n = F.FIGHT.model.n, p = G.player, u = guard(p, 40, 0);
  startAttack(u, 'usher', Math.PI); F.tickFight(1 / 30);
  keys.add('KeyW'); pressed.add('Space'); updatePlayer(1 / 30); endFrame(); keys.clear(); F.tickFight(1 / 30);
  assert.equal(F.FIGHT.model.n, n, 'nor counts what she does');
});

test('against a striker a Watcher steps in with its arms crossed: a jab is turned back on her, a kick breaks through', () => {
  const p = arena(); teach('strike');
  const u = guard(p, 44, 0); p.facing = 0;
  for (let i = 0; i < 4; i++) ag.updateGuard(u, 1 / 30);
  assert.equal(u.fm.tac, 'parry', 'chose to parry: ' + u.fm.tac);
  assert.ok(u.parry > 0 && said('PARRY'), 'the crossed arms are its tell, and the word floats up');
  const hp = u.hp;
  pressed.add('KeyJ'); for (let i = 0; i < 6; i++) { updatePlayer(1 / 30); endFrame(); }
  assert.equal(u.hp, hp, 'no harm to the Watcher'); assert.ok(p.stun > 0.15, 'she is turned and staggered'); assert.ok(said('PARRIED'));
  assert.equal(u.fm.next.kind, 'usher2', 'and it comes straight back at her');
  // Fair: she is free well before the riposte lands, it says so, and its glint shows: a dodge still beats it.
  const ripost = ATK.usher2.wind + u.fm.next.extra;
  assert.ok(F.PARRY_STUN + 0.25 < ripost, `stun ${F.PARRY_STUN} s, riposte lands after ${ripost} s`);
  let freeAt = -1, glintAt = -1;
  for (let i = 0; i < 40 && !(u.atk.phase === 'recover'); i++) {
    ag.updateGuard(u, 1 / 30); updatePlayer(1 / 30); physics(p, 1 / 30); endFrame();
    if (freeAt < 0 && !(p.stun > 0)) freeAt = i / 30;
    if (glintAt < 0 && telling(u, p)) glintAt = i / 30;
  }
  assert.ok(said('RIPOSTE'), 'the riposte names itself');
  assert.ok(freeAt >= 0 && glintAt > freeAt, `she can move (${freeAt.toFixed(2)} s) before its glint (${glintAt.toFixed(2)} s)`);
  assert.ok(p.dodgeCd <= 0 || freeAt < 0.4, 'and has her dodge back');
  // A heavy blow goes through the guard.
  const q = arena(); const v = guard(q, 44, 0); q.facing = 0; v.parry = 0.5; v.fm = { tac: 'parry', t: 0 };
  pressed.add('KeyK'); for (let i = 0; i < 12; i++) { updatePlayer(1 / 30); endFrame(); }
  assert.ok(v.hp < v.maxHp, 'the kick lands'); assert.ok(said('GUARD BROKEN'));
});

test('a raised guard takes a light blow on the arms; a kick or a counter goes through', () => {
  const p = arena(); const u = guard(p, 40, 0); p.facing = 0;
  u.shell = 1; u.fm = { tac: 'shell', t: 0 };
  pressed.add('KeyJ'); for (let i = 0; i < 6; i++) { updatePlayer(1 / 30); u.shell = 1; endFrame(); }
  const lost = u.maxHp - u.hp;
  assert.ok(lost > 0 && lost < ATK.jab.dmg * 0.5, 'a jab does a third of its harm: ' + lost);
  assert.ok(!(u.stun > 0.1), 'and does not stagger');
});

test('a feint is cut the moment she bites, and met with the answer to what she does next', () => {
  const p = arena(); teach('strike');
  const u = guard(p, 44, 0); p.facing = 0;
  u.fm = { tac: null, t: 0 };
  // Force the feint so the test is about what it does, not whether it is picked.
  for (let i = 0; i < 3 && !(u.fm.tac === 'feint' && u.fm.committed); i++) { u.fm.tac = 'feint'; u.fm.t = 0; u.cool = 0; ag.updateGuard(u, 1 / 30); }
  assert.ok(u.fm.committed && u.atk.phase === 'windup', 'loading');
  assert.ok(u.atk.total > ATK.usher.wind + 0.3, 'a slow load-up: the glint is far off');
  assert.equal(telling(u, p), false, 'no glint yet: a reflex dodge now earns no slow time');
  keys.add('KeyS'); pressed.add('Space'); updatePlayer(1 / 30); endFrame(); keys.clear(); F.tickFight(1 / 30);
  ag.updateGuard(u, 1 / 30);
  assert.equal(u.atk.phase, 'idle', 'cut'); assert.ok(said('FEINT'));
  assert.ok(u.fm.next && u.fm.next.parry > 0, 'she strikes after a dodge, so the answer is crossed arms: ' + JSON.stringify(u.fm.next));
});

test('a delayed blow holds its load-up past her reflex; the glint still comes last, so a dodge on it still opens time', () => {
  const p = arena();
  const u = guard(p, 44, 0); p.facing = 0;
  u.fm = { tac: 'delay', t: 0 }; u.cool = 0;
  ag.updateGuard(u, 1 / 30);
  assert.equal(u.atk.phase, 'windup');
  // She does nothing: it holds just short of the glint, then, having waited long enough, lets it go.
  let first = -1, i = 0;
  for (; i < 90 && u.atk.phase === 'windup'; i++) { F.tickFight(1 / 30); ag.updateGuard(u, 1 / 30); if (telling(u, p) && first < 0) first = i / 30; }
  const max = ATK.usher.wind + F.FIGHT.play.delayHold + 0.3;
  assert.ok(first > ATK.usher.wind - TELL + 0.2 && first <= max + 0.1, 'held past her reflex, then the glint: ' + first.toFixed(2));
  // She dodges early, before any glint: it lets go at once, the glint shows, and the blow follows her.
  const q = arena(); const v = guard(q, 44, 0); q.facing = 0; v.fm = { tac: 'delay', t: 0 }; v.cool = 0;
  ag.updateGuard(v, 1 / 30);
  for (let k = 0; k < 15; k++) { F.tickFight(1 / 30); ag.updateGuard(v, 1 / 30); }
  assert.equal(telling(v, q), false, 'still holding');
  keys.add('KeyW'); pressed.add('Space'); updatePlayer(1 / 30); endFrame(); keys.clear(); F.tickFight(1 / 30);
  let glint = -1;
  for (let k = 0; k < 30 && v.atk.phase === 'windup'; k++) { ag.updateGuard(v, 1 / 30); updatePlayer(1 / 30); endFrame(); F.tickFight(1 / 30); if (telling(v, q) && glint < 0) glint = k / 30; }
  assert.ok(glint >= 0 && glint < 0.1, 'released the moment she committed: glint at ' + glint.toFixed(2));
  assert.ok(v.fm.dodged, 'and it tracks where she went');
});

test('Watchers take turns: only so many blows load at her at once (outside a pincer), more when the playbook is aggressive', () => {
  for (const [agg, most] of [[1, 1], [1.6, 2]]) {
    const p = arena(); F.FIGHT.play.aggression = agg; F.FIGHT.want.aggression = agg; F.FIGHT.play.w_pincer = F.FIGHT.want.w_pincer = 0.2;
    const us = [guard(p, 60, 0), guard(p, -60, 0), guard(p, 0, 60), guard(p, 0, -60)];
    let worst = 0;
    for (let i = 0; i < 30 * 12; i++) {
      F.tickFight(1 / 30);
      for (const u of us) { ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); }
      p.hp = 100; p.stun = 0; p.x = C.x; p.y = C.y;
      const n = us.filter(u => u.atk.phase === 'windup' && u.fm?.tac !== 'pincer').length;
      if (n > most && process.env.DEBUG) console.log(i, us.map(u => [u.fm?.tac, u.atk.phase, u.atk.kind, !!u.fm?.next].join(':')).join(' '));
      worst = Math.max(worst, n);
    }
    assert.ok(worst <= most, `aggression ${agg}: at most ${most} at once, saw ${worst}`);
  }
});

test('one pair of crossed arms at a time, and it takes a turn like a blow', () => {
  const p = arena(); teach('strike');
  const us = [guard(p, 50, 0), guard(p, -50, 0), guard(p, 0, 50)];
  let most = 0, both = 0;
  for (let i = 0; i < 30 * 10; i++) {
    F.tickFight(1 / 30);
    for (const u of us) { ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); }
    p.hp = 100; p.stun = 0; p.x = C.x; p.y = C.y;
    const up = us.filter(u => u.parry > 0).length, swing = us.filter(u => u.atk.phase === 'windup' && u.fm?.tac !== 'pincer').length;
    most = Math.max(most, up);
    if (up && swing && us.some(u => u.atk.phase === 'windup' && u.atk.t > u.atk.total - 1 / 30 && u.fm?.tac !== 'pincer')) both++;   // a blow begun while arms are crossed
  }
  assert.ok(most <= 1, 'parrying at once: ' + most);
  assert.equal(both, 0, 'no new blow starts while another Watcher holds the parry');
});

test('while one Watcher holds the parry the rest do not idle: they go round behind her and are ready the moment it drops', () => {
  const p = arena(); teach('strike'); p.facing = 0;
  const holder = guard(p, 44, 0), a = guard(p, 0, 70), b = guard(p, 0, -70);
  holder.fm = { tac: 'parry', t: 0, next: { parry: 1.2 } };
  a.hold = b.hold = 1.5;          // as in a real fight: both still in the pause after their last blow
  let swung = 0;
  for (let i = 0; i < 30; i++) {
    F.tickFight(1 / 30);
    for (const u of [holder, a, b]) { ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); }
    p.x = C.x; p.y = C.y; p.hp = 100;
    swung += [a, b].filter(u => u.atk.phase === 'windup').length;
  }
  assert.equal(swung, 0, 'no new blow while the arms are crossed');
  for (const u of [a, b]) {
    assert.equal(u.fm.tac, 'flank'); assert.ok(u.fm.primed, 'readied');
    const side = Math.abs(angDiff(Math.atan2(u.y - p.y, u.x - p.x), Math.atan2(holder.y - p.y, holder.x - p.x)));
    assert.ok(side > 1.8, 'round the far side of her from the parry: ' + side.toFixed(2));
    assert.ok(Math.hypot(u.x - p.x, u.y - p.y) > 50, 'a step outside her reach');
  }
  assert.ok(F.FIGHT.log.parryHeld > 1.5, 'the wait is counted, for the coach');
  // Even a blow already queued (a feint's answer, say) waits for the arms to drop.
  const c = guard(p, -40, 0); c.fm = { tac: 'feint', t: 0, next: { kind: 'usher2', track: 120 } }; c.cool = 0;
  for (let i = 0; i < 6; i++) { ag.updateGuard(c, 1 / 30); assert.notEqual(c.atk.phase, 'windup', 'a queued blow waits its turn'); }
  c.alive = false; G.ushers = G.ushers.filter(u => u !== c);
  // The arms drop: one of them is in at once, and says so.
  let first = -1;
  for (let i = 0; i < 30 && first < 0; i++) {
    F.tickFight(1 / 30);
    for (const u of [holder, a, b]) { ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); }
    p.x = C.x; p.y = C.y; p.hp = 100;
    if ([a, b].some(u => u.atk.phase === 'windup')) first = i / 30;
  }
  assert.ok(first >= 0 && first < 0.6, 'the readied blow comes as soon as the parry ends: ' + first);
  assert.ok(said('FLANK'));
});

test('the coach weighs a parry against the squad\'s wait: worth it only if it pays for that time', () => {
  const s = fight(); s.tactics.parry = { uses: 4, hits: 3, punished: 0 };
  const cheap = L.localCoach({ ...s, parryHeld: 1 }, PB.defaults(), W.makeModel());
  const dear = L.localCoach({ ...s, parryHeld: 12 }, PB.defaults(), W.makeModel());
  const paid = L.localCoach({ ...s, parryHeld: 12, parryFollow: 8 }, PB.defaults(), W.makeModel());
  assert.ok(dear.w_parry < cheap.w_parry, `a long hold costs it weight (${dear.w_parry} < ${cheap.w_parry})`);
  assert.ok(dear.w_parry < PB.BOUNDS.w_parry[2], 'below its default when the squad waited for little');
  assert.ok(paid.w_parry > dear.w_parry, 'blows readied behind her during the wait pay it back');
});

test('smart looks varied: the squad spreads its choices, and no tactic takes over a fight', () => {
  for (const habit of ['strike', 'kick', 'dodgeL']) {
    const p = arena(); teach(habit);
    for (const t of PB.MELEE) F.FIGHT.play['w_' + t] = F.FIGHT.want['w_' + t] = 0.7;
    F.FIGHT.play[habit === 'kick' ? 'w_space' : habit === 'strike' ? 'w_parry' : 'w_read'] = 3;     // one weight at the cap
    const us = [guard(p, 60, 0), guard(p, -60, 0), guard(p, 0, 60)], picks = {};
    for (let i = 0; i < 30 * 20; i++) {
      F.tickFight(1 / 30);
      for (const u of us) { const was = u.fm?.tac; ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); if (u.fm?.tac && u.fm.tac !== was) picks[u.fm.tac] = (picks[u.fm.tac] || 0) + 1; }
      p.hp = 100; p.stun = 0; p.x = C.x; p.y = C.y;
    }
    const all = Object.values(picks).reduce((a, b) => a + b, 0), top = Math.max(...Object.values(picks));
    assert.ok(top / all <= 0.5, `${habit}: the most chosen is ${(100 * top / all).toFixed(0)}% of ${all}: ${JSON.stringify(picks)}`);
    assert.ok(Object.keys(picks).length >= 3, `${habit}: at least three tactics seen: ${JSON.stringify(picks)}`);
  }
  // The rule itself: what makes up two in five of the last few seconds' choices waits its turn.
  arena(); F.FIGHT.recent = [[G.wt, 'parry'], [G.wt, 'parry'], [G.wt, 'read']];
  assert.equal(F.overused('parry'), true); assert.equal(F.overused('read'), false);
  assert.ok(F.variety('parry', 'parry') < F.variety('read', 'parry') * 0.6, 'and the last choice and the squad\'s recent ones weigh against it');
});

test('no weight is pinned at its cap while the rest sit at their defaults: the same rule here and on the server', () => {
  const pb = PB.defaults(); pb.w_parry = 3; pb.w_space = 2.2;
  const b = PB.balance(pb);
  assert.ok(b.w_parry <= 0.8 * PB.BALANCE + 1e-9 && b.w_parry === b.w_space, JSON.stringify(b));
  let x = PB.defaults(); const push = { ...PB.defaults(), w_parry: 3 };
  for (let i = 0; i < 30; i++) x = PB.blend(x, push);
  assert.ok(x.w_parry < 2.1, 'thirty lessons pushing one tactic: ' + x.w_parry);
  // The coach's own targets are balanced too.
  const s = fight(); s.tactics.parry = { uses: 20, hits: 20, punished: 0 };
  let t = PB.defaults(); for (let i = 0; i < 20; i++) t = L.localCoach(s, t, W.makeModel());
  const ws = PB.MELEE.map(k => t['w_' + k]).sort((a, b) => a - b), mid = (ws[4] + ws[5]) / 2;
  assert.ok(t.w_parry <= mid * PB.BALANCE + 1e-9);
});

test('her Focus: every Watcher stands off and waits it out, and says so', () => {
  const p = arena(); teach('strike');
  const us = [guard(p, 44, 0), guard(p, -60, 0)];
  for (let i = 0; i < 20; i++) { F.tickFight(1 / 30); for (const u of us) ag.updateGuard(u, 1 / 30); p.hp = 100; p.stun = 0; }
  p.focusOn = true; p.aimT = null; G.floaters = [];
  for (let i = 0; i < 45; i++) { F.tickFight(1 / 30); for (const u of us) { ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); } p.x = C.x; p.y = C.y; }
  assert.ok(said('WAITING'), 'the word shows');
  for (const u of us) { assert.equal(u.fm.tac, 'wait'); assert.notEqual(u.atk.phase, 'windup'); }
  assert.ok(us.every(u => Math.hypot(u.x - p.x, u.y - p.y) > 80), 'and they are out of reach');
  p.focusOn = false;
});

test('a change of style is noticed: old habits fade at once, and the next lessons may move further', () => {
  const m = W.makeModel();
  for (let i = 0; i < 80; i++) { W.observe(m, 'c|w|wait|h', 'dodgeL'); W.observe(m, 'c|n|dodgeL|h', 'strike'); }
  W.forgetShort(m);
  for (let i = 0; i < 6; i++) { W.observe(m, 'c|w|wait|h', 'dodgeL'); W.observe(m, 'c|n|dodgeL|h', 'strike'); }
  assert.equal(W.shifted(m), false, 'the same style is not a change');
  W.forgetShort(m);
  for (let i = 0; i < 6; i++) { W.observe(m, 'c|w|wait|h', 'dodgeR'); W.observe(m, 'c|n|dodgeR|h', 'kick'); }
  assert.equal(W.shifted(m), true, 'dodging the other way and kicking is');
  const before = W.predict(m, 'c|w|wait|h')[W.AI.dodgeL];
  W.fadeLong(m);
  assert.ok(W.predict(m, 'c|w|wait|h')[W.AI.dodgeL] < before, 'the old habit counts for less at once');
  // In a fight: the summary says so, and a shifted lesson may move twice as far.
  arena(); for (let i = 0; i < 60; i++) W.observe(F.FIGHT.model, 'c|w|wait|h', 'dodgeL');
  W.forgetShort(F.FIGHT.model); F.FIGHT.log = null;
  const p = G.player, u = guard(p, 50, 0); F.tickFight(1 / 30);
  for (let i = 0; i < 12; i++) { startAttack(u, 'usher', Math.PI); F.tickFight(1 / 30); keys.add('KeyS'); pressed.add('Space'); updatePlayer(1 / 30); endFrame(); keys.clear(); p.dodgeCd = 0; F.tickFight(1 / 30); u.atk.phase = 'idle'; p.dodge = null; for (let k = 0; k < 12; k++) { updatePlayer(1 / 30); endFrame(); } F.tickFight(1 / 30); }
  assert.equal(F.FIGHT.log.shift, true); assert.equal(F.FIGHT.shiftLeft, 3);
  assert.equal(F.summary().shift, true);
  const lo = Object.fromEntries(Object.entries(PB.BOUNDS).map(([k, b]) => [k, b[0]])), hi = Object.fromEntries(Object.entries(PB.BOUNDS).map(([k, b]) => [k, b[1]]));
  assert.ok(Math.abs(PB.blend(lo, hi, true).aggression - lo.aggression - (hi.aggression - lo.aggression) * 0.3) < 1e-3, 'thirty per cent of a range in one lesson');
});

test('her Focus when hurt is a share of what she does when hurt, not a count', () => {
  arena(); const p = G.player, u = guard(p, 50, 0); F.tickFight(1 / 30);
  p.hp = 20;
  for (let i = 0; i < 3; i++) { p.focusOn = true; F.tickFight(1 / 30); p.focusOn = false; F.tickFight(1 / 30); }
  for (let i = 0; i < 9; i++) { pressed.add('KeyJ'); for (let k = 0; k < 12; k++) { updatePlayer(1 / 30); endFrame(); F.tickFight(1 / 30); } }
  const f = F.summary().habits.focusLow;
  assert.ok(f > 0.1 && f < 0.5, 'three Focus in twelve moves: ' + f);
});

test('a restored model never claims more than the server would keep', () => {
  assert.equal(W.restore({ rows: {}, n: 1e20 }).n, 1e6); assert.equal(W.restore({ rows: {}, n: 7 }).n, 7); assert.equal(W.restore({ rows: {}, n: 1.5 }).n, 0);
});

test('residents telling Control: the word shows only near Iris, one every few seconds, never the same sighting twice', async () => {
  const B = await import(S + 'mind/brain.js');
  const p = arena(); B.resetLabels(); G.t = 100; G.floaters = [];
  const at = (id, dx) => ({ id, x: p.x + dx, y: p.y, act: {} });
  const a = at('r1', 40), b = at('r2', 300), far = at('r3', 900);
  const ep = { what: 'seen', who: 'player', x: p.x, y: p.y, t: 0, sal: 0.4 };
  const words = () => G.floaters.filter(f => f.text === 'TELLING CONTROL').length;
  B.startReport(far, ep);
  assert.equal(words(), 0, 'too far from Iris to matter: no word'); assert.equal(far.act.type, 'report', 'though the report still happens');
  B.startReport(a, ep); B.startReport(b, ep);
  assert.equal(words(), 1, 'two near reports at once: one word');
  for (const f of G.floaters) f.t = 9;
  G.t += 2; B.startReport(b, ep);
  assert.equal(words(), 1, 'within four seconds of the last word: none');
  G.t += 3; B.startReport(a, ep);
  assert.equal(words(), 1, 'the same sighting told again by the same resident: no new word');
  B.startReport(b, ep);
  assert.equal(words(), 2, 'a different resident nearby, after the gap: the word shows');
});

test('a fight is kept as a book from the first Watcher to four quiet seconds after the last, then handed to the coach', () => {
  const p = arena(); const got = [];
  F.FIGHT.onEnd = s => got.push(s);
  const u = guard(p, 50, 0);
  for (let i = 0; i < 30 * 3; i++) { F.tickFight(1 / 30); ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); if (i % 10 === 0) { pressed.add('KeyJ'); } updatePlayer(1 / 30); endFrame(); }
  assert.ok(F.FIGHT.log, 'a fight is on');
  u.alive = false; G.ushers = []; G.ents = [p];
  for (let i = 0; i < 30 * 5; i++) F.tickFight(1 / 30);
  assert.equal(F.FIGHT.log, null); assert.equal(got.length, 1);
  const s = got[0];
  assert.ok(s.wren.strike > 0 && s.thrown > 0 && s.secs > 2);
  assert.deepEqual(Object.keys(s.tactics), PB.TACTICS);
});

test('the fight mind is cheap: twelve Watchers round her cost well under a millisecond a frame', () => {
  const p = arena(); teach('strike');
  const us = Array.from({ length: 12 }, (_, i) => guard(p, Math.cos(i) * 90, Math.sin(i) * 90));
  const t0 = performance.now(), n = 600;
  for (let i = 0; i < n; i++) { F.tickFight(1 / 60); for (const u of us) { ag.updateGuard(u, 1 / 60); physics(u, 1 / 60); } p.hp = 100; p.stun = 0; }
  const per = (performance.now() - t0) / n;
  assert.ok(per < 1, per.toFixed(3) + ' ms a frame for twelve Watchers, movement and blows included');
});

/* ---------- the slow loop: the coach, the server, the panel ---------- */

const fight = (o = {}) => ({ fight: 1, secs: 20, guards: 3, beaten: 3, wrenDown: false, shift: false, dmgTaken: 10, dmgDealt: 160, thrown: 30, landed: 25, firstHit: 3, parryHeld: 0, parryFollow: 0,
  tactics: Object.fromEntries(PB.TACTICS.map(t => [t, { uses: 0, hits: 0, punished: 0 }])), wren: Object.fromEntries(W.ACTIONS.map(a => [a, 0])),
  habits: { early: 0, late: 0, left: 0, right: 0, back: 0, counter: 0, kickMid: 0, focusLow: 0 }, ...o });

test('the local coach: the same fight, the same lesson; what she punished loses weight, what landed gains, all in bounds', () => {
  const s = fight(); s.tactics.feint = { uses: 4, hits: 0, punished: 4 }; s.tactics.parry = { uses: 4, hits: 4, punished: 0 };
  const m = W.makeModel(), a = L.localCoach(s, PB.defaults(), m), b = L.localCoach(s, PB.defaults(), m);
  assert.deepEqual(a, b);
  assert.ok(a.w_feint < PB.BOUNDS.w_feint[2] && a.w_parry > PB.BOUNDS.w_parry[2]);
  assert.ok(a.aggression > 1, 'she was winning easily: more pressure');
  for (const [k, [lo, hi]] of Object.entries(PB.BOUNDS)) assert.ok(a[k] >= lo && a[k] <= hi, k);
});

test('a lesson without the server: the playbook moves part of the way, and the fight count goes up', () => {
  arena(); const before = { ...F.FIGHT.want };
  const s = fight(); s.tactics.parry = { uses: 6, hits: 6, punished: 0 };
  L.learnFrom(s);
  assert.ok(F.FIGHT.want.w_parry > before.w_parry && F.FIGHT.want.w_parry - before.w_parry <= (3 - 0.2) * 0.15 + 1e-9);
  assert.equal(L.HALL.fights, 1); assert.equal(L.HALL.coach, 'local');
  F.FIGHT.learn = false; const was = { ...F.FIGHT.want }; L.learnFrom(s);
  assert.deepEqual(F.FIGHT.want, was, 'learning off: no lessons');
});

test('to the server goes only numbers and fixed words; what comes back is taken through the bounds', async () => {
  arena(); teach('dodgeL', 5);
  const sent = [];
  L.HALL.ready = true; L.HALL.inflight = false;
  L.HALL.transport = async body => { sent.push(JSON.parse(JSON.stringify(body)));
    return { ok: true, state: { playbook: { ...PB.defaults(), w_parry: 99, w_feint: 'x' }, fights: 9, coach: 'model', focus: 'teleport', habits: ['dodge-left', '<b>hi</b>'] } }; };
  MODEL.on = false; MODEL.ready = true;
  await L.learnFrom(fight());
  const b = sent[0];
  assert.equal(b.kind, 'learn'); assert.equal(b.coach, 'local', 'the model switched off (M): the server is told not to ask it');
  const words = new Set(['learn', 'local', 'model', ...PB.TACTICS, ...W.ACTIONS, ...Object.keys(PB.BOUNDS)]);
  const strings = []; JSON.stringify(b, (k, v) => { if (typeof v === 'string') strings.push(v); return v; });
  for (const s of strings) assert.ok(words.has(s), 'a fixed word: ' + s);
  for (const k of Object.keys(b.wren.rows)) assert.match(k, W.KEY_RE);
  assert.equal(F.FIGHT.want.w_parry, 3, 'clamped'); assert.equal(F.FIGHT.want.w_feint, 0.7, 'junk is the default');
  assert.equal(L.HALL.focus, ''); assert.deepEqual(L.HALL.habits, ['dodge-left']); assert.equal(L.HALL.fights, 9);
  MODEL.on = true;
  await L.learnFrom(fight());
  assert.equal(sent[1].coach, 'model', 'with the model on, the server may ask it');
  // A server that fails: the lesson is learned here instead.
  L.HALL.transport = async () => null; const was = L.HALL.fights;
  await L.learnFrom(fight()); assert.equal(L.HALL.fights, was + 1); assert.equal(L.HALL.coach, 'local');
  // Forget: wiped here, and the server asked to wipe its save.
  L.HALL.transport = async body => { sent.push(body); return { ok: true, state: { playbook: PB.defaults(), fights: 0, coach: 'none', focus: '', habits: [], wren: { rows: {}, n: 0 } } }; };
  await L.resetLearning();
  assert.deepEqual(sent.at(-1), { kind: 'reset' }); assert.deepEqual(F.FIGHT.want, PB.defaults()); assert.equal(F.FIGHT.model.n, 0);
  L.HALL.ready = false; L.HALL.transport = null; MODEL.ready = false;
});

// A server we answer by hand, so a test can decide when each reply arrives.
function manual() {
  const out = { sent: [], replies: [] };
  L.HALL.transport = body => new Promise(res => { out.sent.push(JSON.parse(JSON.stringify(body))); out.replies.push(res); });
  return out;
}
const served = (fights, extra = {}) => ({ ok: true, state: { version: 2, epoch: L.HALL.epoch, fights, playbook: { ...PB.defaults(), w_read: 1.5 }, coach: 'local', focus: '', habits: [], wren: { rows: {}, n: 0 }, ...extra } });
const tick = () => new Promise(r => setTimeout(r, 0));

test('forget (X twice) is never undone by a lesson still on its way back', async () => {
  arena(); L.HALL.ready = true; L.HALL.inflight = false; L.HALL.queue = []; L.HALL.fights = 4; L.HALL.epoch = 2;
  const srv = manual();
  const lesson = L.learnFrom(fight());
  assert.equal(srv.sent.length, 1); assert.equal(srv.sent[0].epoch, 2, 'the lesson says which epoch it belongs to');
  const wiped = L.resetLearning();
  assert.equal(L.HALL.inflight, false); assert.equal(L.HALL.fights, 0);
  srv.replies[0](served(5, { playbook: { ...PB.defaults(), w_parry: 2 }, habits: ['dodge-left'] }));    // the late reply
  await lesson;
  assert.equal(L.HALL.fights, 0, 'still wiped'); assert.equal(F.FIGHT.want.w_parry, PB.BOUNDS.w_parry[2]); assert.deepEqual(L.HALL.habits, []);
  srv.replies[1]({ ok: true, state: { version: 2, epoch: 3, fights: 0, playbook: PB.defaults(), coach: 'none', focus: '', habits: [], wren: { rows: {}, n: 0 } } });
  await wiped;
  assert.equal(L.HALL.epoch, 3, 'the next lesson will carry the new epoch');
  // The server refusing a lesson from an older epoch (a reset from another tab): its state is taken, nothing rewound into it.
  L.HALL.inflight = false; const srv2 = manual(); const p2 = L.learnFrom(fight());
  srv2.replies[0]({ ok: false, reason: 'stale', state: { version: 2, epoch: 4, fights: 0, playbook: PB.defaults(), coach: 'none', focus: '', habits: [], wren: { rows: {}, n: 0 } } });
  await p2;
  assert.equal(L.HALL.epoch, 4); assert.equal(L.HALL.fights, 0); assert.deepEqual(F.FIGHT.want, PB.defaults());
  L.HALL.ready = false; L.HALL.transport = null;
});

test('a fight that ends while a lesson is out is kept: learned at once, never rewound, and sent after it', async () => {
  arena(); L.HALL.ready = true; L.HALL.inflight = false; L.HALL.queue = []; L.HALL.fights = 0; L.HALL.epoch = 0; L.HALL.gen = 0;
  const srv = manual();
  const s1 = fight(); s1.tactics.parry = { uses: 6, hits: 6, punished: 0 };
  const s2 = fight({ fight: 2 }); s2.tactics.space = { uses: 6, hits: 6, punished: 0 };
  const first = L.learnFrom(s1);
  const afterOne = F.FIGHT.want.w_parry;
  L.learnFrom(s2);
  assert.equal(srv.sent.length, 1, 'one lesson out at a time'); assert.equal(L.HALL.fights, 2, 'both fights counted at once');
  const spaceUp = F.FIGHT.want.w_space;
  assert.ok(spaceUp > PB.BOUNDS.w_space[2], 'and the second already learned here');
  srv.replies[0](served(1, { playbook: { ...PB.defaults(), w_parry: afterOne } }));          // the server has fight 1 only
  await tick();
  assert.equal(L.HALL.fights, 2, 'not rewound to the server\'s 1'); assert.ok(F.FIGHT.want.w_space >= spaceUp - 1e-9, 'fight 2\'s lesson still there');
  assert.equal(srv.sent.length, 2, 'then fight 2 goes out'); assert.equal(srv.sent[1].summary.fight, 2);
  srv.replies[1](served(2, { playbook: { ...F.FIGHT.want } }));
  await first;
  assert.equal(L.HALL.fights, 2); assert.equal(L.HALL.inflight, false); assert.deepEqual(L.HALL.queue, []);
  L.HALL.ready = false; L.HALL.transport = null;
});

test('the field notes say what Control has learned, in plain words, and how to make it forget', async () => {
  arena(); teach('dodgeL', 3); for (let i = 0; i < 30; i++) W.observe(F.FIGHT.model, 'c|w|strike|h', 'dodgeL');
  F.FIGHT.want.w_read = 2; L.HALL.fights = 4;
  const rows = L.learnedNotes(), text = (await import(S + 'prompts.js')).keyed(rows.map(r => r.join(' ')).join('\n'));   // hints name actions; keyed() spells the key
  assert.match(text, /WHAT CONTROL HAS LEARNED/); assert.match(text, /4 studied/);
  assert.match(text, /You slip to your left\. A Watcher drifts to your left as it loads/);
  assert.match(text, /Favours.*reading your dodge/); assert.match(text, /X twice/);
});

/* ---------- the server: /hall ---------- */

let hall = null;
const hallServer = () => hall ??= JSON.parse(execFileSync('python3', ['tests/helpers/hall_server.py'], { cwd: root, env: { ...process.env, ANTHROPIC_API_KEY: '' } }).toString());

test('serve.py /hall: the same Host, Origin and token checks as /mind, and its own token', () => {
  const r = hallServer();
  assert.equal(r.get.status, 200); assert.ok(r.get.token); assert.equal(r.get.body.state.fights, 0);
  for (const k of ['get_bad_host', 'bad_origin', 'no_origin', 'bad_token', 'mind_token', 'bad_host', 'odd_token', 'hall_token_on_mind']) assert.equal(r[k], 403, k);
});

test('serve.py /hall: wrong type, chunked, oversized or unmeasured bodies are refused before reading', () => {
  const r = hallServer();
  assert.equal(r.not_json_type, 415); assert.equal(r.chunked, 415); assert.equal(r.too_big, 413); assert.equal(r.bad_length, 411);
  assert.equal(r.nothing_written_yet, false);
});

test('serve.py /hall: every malformed, out-of-bounds or free-text field is a JSON 400, and nothing is written', () => {
  const r = hallServer();
  for (const [k, [status, reason]] of Object.entries(r.bad)) { assert.equal(status, 400, k); assert.equal(reason, 'bad', k + ' answers in JSON'); }
  assert.ok(Object.keys(r.bad).length >= 30);
  assert.equal(r.nothing_written_after_bad, false);
});

test('serve.py /hall: a lesson is saved whole, privately, part of the way to the proposal, and read back the same', () => {
  const r = hallServer(), pb = r.learn.body.state.playbook;
  assert.equal(r.learn.status, 200); assert.equal(r.learn.body.state.coach, 'local'); assert.equal(r.learn.body.state.fights, 1);
  assert.equal(pb.w_parry, 1.12, 'from 0.7 toward 3: 15% of the range, no more');
  assert.equal(pb.spaceDist, 79.1, 'from 74 toward 96: capped at 15% of the range');
  assert.deepEqual(r.disk, r.learn.body.state); assert.equal(r.disk_mode, '0o600'); assert.equal(r.folder_mode, '0o700');
  assert.deepEqual(r.leftovers, ['hall.json'], 'no temporary files left behind');
  assert.equal(r.learn2.body.state.fights, 2); assert.deepEqual(r.get_after.state, r.learn2.body.state); assert.deepEqual(r.load_after, r.learn2.body.state);
  assert.deepEqual(r.disk.wren.rows['c|w|dodgeL|h'], [9, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(r.calls_no_key, 0, 'no key: no model');
});

test('serve.py and the game agree: one list of bounds, one blending rule', () => {
  const r = hallServer();
  assert.deepEqual(r.bounds, PB.BOUNDS);
  const lo = Object.fromEntries(Object.entries(PB.BOUNDS).map(([k, b]) => [k, b[0]])), hi = Object.fromEntries(Object.entries(PB.BOUNDS).map(([k, b]) => [k, b[1]]));
  const js = PB.blend(lo, hi), shift = PB.blend(lo, hi, true);
  for (const k in js) { assert.ok(Math.abs(js[k] - r.blend_check[k]) < 1e-9, k); assert.ok(Math.abs(shift[k] - r.blend_shift[k]) < 1e-9, 'shift ' + k); }
  const uneven = { ...PB.defaults(), w_parry: 3, w_space: 2.2 };
  assert.deepEqual(PB.balance(uneven), r.balance_check); assert.deepEqual(PB.blend(PB.defaults(), uneven), r.blend_uneven);
  assert.deepEqual(PB.blend(uneven, uneven), r.blend_pinned); assert.ok(r.blend_pinned.w_parry < 3, 'a pinned weight is brought back in line on the server too');
});

test('serve.py /hall: the save is never served as a file', () => {
  for (const [p, s] of Object.entries(hallServer().served)) assert.equal(s, p === '/save' ? 301 : 404, p);   // a bare folder name is only sent on to /save/
  assert.equal(hallServer().served_index, 200, 'while the game\'s own files still are');
});

test('serve.py /hall: the coach is Sonnet 5.5, asked in the server\'s own words, and its answer must fit the bounds', () => {
  const r = hallServer();
  assert.deepEqual(r.coach_local_with_key, ['local', 0], 'the model switched off in the game: not asked, even with a key');
  assert.equal(r.coach_good.coach, 'model'); assert.equal(r.coach_good.focus, 'parry'); assert.deepEqual(r.coach_good.habits, ['counter-strike', 'dodge-left']);
  const b = r.coach_body;
  assert.equal(b.model, 'claude-sonnet-5-5'); assert.equal(b.output_config.effort, 'medium'); assert.equal(b.output_config.format.type, 'json_schema');
  assert.equal(b.fallbacks, 'default'); for (const k of ['thinking', 'temperature', 'top_p', 'top_k', 'tool_choice']) assert.equal(k in b, false, k);
  assert.equal(b.output_config.format.schema.properties.playbook.additionalProperties, false);
  assert.match(r.coach_prompt, /^Fight 3: 21\.5 seconds against 3 Watchers/); assert.match(r.coach_prompt, /- w_parry: /);
  for (const k of ['coach_out', 'coach_word', 'coach_refuse']) { assert.equal(r[k].coach, 'local', k + ': ignored, the game\'s own lesson stands'); assert.equal(r[k].focus, ''); }
  assert.ok(r.coach_out.playbook.w_press <= 3, 'an out-of-range number never reaches the save');
});

test('serve.py /hall: coaching is capped (gap, minute, session) and so are writes', () => {
  const r = hallServer();
  assert.deepEqual(r.coach_gap, ['local', 0], 'too soon after the last: not asked'); assert.equal(r.coach_rpm, 2); assert.equal(r.coach_cap, 0);
  assert.deepEqual(r.write_cap, [200, 200, 429]);
  assert.equal(r.reset.fights, 0); assert.deepEqual(r.reset.wren, { rows: {}, n: 0 }); assert.equal(r.reset.playbook.w_parry, 0.7);
});

test('serve.py /hall: a reset starts a new epoch; a lesson from before it is refused (409) and changes nothing', () => {
  const r = hallServer();
  assert.ok(r.before_reset > 0); assert.equal(r.reset.epoch, 1);
  assert.deepEqual(r.stale, [409, 'stale', 1, 0], 'the late lesson: refused, the state sent back, the save still empty');
  assert.equal(r.after_reset, 1, 'a lesson in the new epoch is taken');
  assert.deepEqual(r.stale_no_coach, [409, 0], 'and a stale lesson is refused before the model is asked');
  assert.deepEqual(r.race, [409, 'stale', 0, 2], 'a reset while the coach was thinking: the lesson is dropped, the reset stands');
});

test('serve.py /hall: what is on disk is never trusted, a link is never followed or written through, and size is capped', () => {
  const r = hallServer();
  assert.deepEqual(r.odd, { garbage: 0, out_of_bounds: 1, too_big: 0, link: 0, folder: 200, version_true: 0, version_float: 0, version_old: 0, valid: 4 },
    'a version of true, 2.0 or an old 1 is not this server\'s save');
  assert.equal(r.folder_link_read, 0, 'a save folder that is a link is not read from either');
  assert.equal(r.folder_mode_fixed, '0o700', 'a hand-made save folder is made private');
  assert.deepEqual(r.write_link, [500, true], 'refused, and the file it pointed at untouched');
  assert.deepEqual(r.folder_link, [500, []], 'a save folder that is a link is refused');
  assert.equal(r.write_too_big, 500);
});

test('serve.py: /mind and the coach default to Sonnet 5.5 with the refusal fallback; the plain-HTTPS path sends the beta', () => {
  const r = hallServer();
  assert.equal(r.mind_model, 'claude-sonnet-5-5'); assert.equal(r.coach_model, 'claude-sonnet-5-5');
  assert.deepEqual(r.https, { got: ['end_turn', '{"line": "hello"}'], url: 'https://api.anthropic.com/v1/messages', beta: 'server-side-fallback-2026-07-01', version: '2026-10-21', fallbacks: 'default' });
  const m = JSON.parse(execFileSync('python3', ['tests/helpers/mind_server.py'], { cwd: root, env: { ...process.env, ANTHROPIC_API_KEY: '' } }).toString()).body;
  assert.equal(m.model, 'claude-sonnet-5-5'); assert.equal(m.output_config.effort, 'low', 'talk stays quick'); assert.equal(m.fallbacks, 'default');
  for (const k of ['thinking', 'temperature', 'tool_choice']) assert.equal(k in m, false, k);
});

test('a real fight\'s summary, proposal and model pass the server\'s own checks', async () => {
  const E = await import('../tools/fight_eval.mjs');
  E.series(['lefty', 'kicker'], true);
  const sum = F.summary({ ...F.FIGHT.log ?? { t0: 0, secs: 5, guards: new Set(['a']), beaten: 1, wrenDown: false, dmgTaken: 8, dmgDealt: 40, thrown: 6, landed: 5, firstHit: 1, wren: { strike: 6 },
    tac: Object.fromEntries(PB.TACTICS.map(t => [t, { uses: 1, hits: 0, punished: 0 }])), h: { early: 1, late: 0, dodgeL: 1, dodgeR: 0, dodgeB: 0, dodgeIn: 0, counter: 0, kickMid: 0, focusLow: 0 } } });
  const body = { kind: 'learn', epoch: 0, coach: 'local', summary: sum, proposal: L.localCoach(sum, F.FIGHT.want, F.FIGHT.model), wren: W.serialize(F.FIGHT.model) };
  const py = `import importlib.util,json,os,sys\nos.environ['MIND_ENV_FILE']='/nonexistent/.env'\nos.environ.pop('ANTHROPIC_API_KEY',None)\nspec=importlib.util.spec_from_file_location('serve','serve.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\nprint(json.dumps(m.hall_problems(json.loads(sys.stdin.read()))))`;
  const out = JSON.parse(execFileSync('python3', ['-c', py], { cwd: root, input: JSON.stringify(body), env: { ...process.env, ANTHROPIC_API_KEY: '' } }).toString());
  assert.deepEqual(out, []);
  assert.ok(JSON.stringify(body).length < 32 * 1024, 'and fit in the body limit');
});

/* ---------- the proof: it learns ---------- */

// Each claim is checked at the chosen parry hold and either side of it, from six seeds pooled: no knife edges.
test('eval: learning beats no learning against habits; a skilled reader still wins; the mix stays varied; a style switch stays playable', async () => {
  const E = await import('../tools/fight_eval.mjs');
  const relearn = [];
  for (const x of E.sweep(16, [0.6, 0.7, 0.8], ['lefty', 'kicker', 'reader'])) {
    const at = `hold ${x.hold}: `, { lefty, kicker, reader, sw } = x;
    assert.ok(lefty.on.rate <= lefty.off.rate - 0.04, at + `lefty lands less against Watchers who learned her (${lefty.on.rate} vs ${lefty.off.rate})`);
    // Against this habit the learned edge is in her accuracy (asserted above); damage taken stays about level, never clearly lower.
    assert.ok(lefty.on.dmg >= lefty.off.dmg * 0.9, at + `and is not hurt clearly less (${lefty.on.dmg} vs ${lefty.off.dmg})`);
    assert.ok(kicker.on.dmg >= kicker.off.dmg * 1.8, at + `the kicker is punished (${kicker.on.dmg} vs ${kicker.off.dmg})`);
    assert.equal(reader.on.won, 1, at + 'reading the glint still wins every fight');
    for (const [b, v] of [['lefty', lefty], ['kicker', kicker]]) {
      assert.ok(v.on.share <= 0.55 && v.on.kinds >= 3, at + `${b}: top tactic ${v.on.top} ${v.on.share}, ${v.on.kinds} kinds`);
    }
    // Playability after a change of style: she still wins every fight, the edge the Shades carry over is bounded,
    // and they relearn the new style well beyond Shades who do not learn.
    for (const k of ['learnedA', 'justSwitched', 'stayed', 'learnedB']) assert.ok(sw[k].won >= 0.95, at + `Iris wins (${k}: ${sw[k].won})`);
    assert.ok(sw.justSwitched.dmg <= sw.freshFirst.dmg * 1.6, at + `the carried-over edge is bounded (${sw.justSwitched.dmg} vs ${sw.freshFirst.dmg} from new Watchers)`);
    assert.ok(sw.justSwitched.dmg <= sw.stayed.dmg * 1.6, at + `switching costs her no more than half as much again as staying (${sw.justSwitched.dmg} vs ${sw.stayed.dmg})`);
    // The relearned edge at one hold swings by a third with any change to the fight (16 rounds after a switch, six
    // seeds): since Batch H's one-turn limit and the breath after a hit it has read 1.4 to 2.4 at a single hold. So the
    // bar of 1.8 is on the three holds together, and no single hold may fall below 1.35.
    relearn.push(sw.learnedB.dmg / sw.offB.dmg);
    assert.ok(sw.learnedB.dmg > sw.offB.dmg * 1.35, at + `the new style is relearned (${sw.learnedB.dmg} vs ${sw.offB.dmg} unlearned)`);
  }
  const mean = relearn.reduce((a, b) => a + b, 0) / relearn.length;
  assert.ok(mean > 1.8, `the new style is relearned, across the holds (${relearn.map(r => r.toFixed(2)).join(' ')})`);
});

test('a dodge pressed a moment early is kept and fires once it can; a late-old press is not', () => {
  const p = arena();
  p.dodgeCd = 0.1; pressed.add('Space'); updatePlayer(1 / 30); endFrame();
  assert.ok(!p.dodge, 'still cooling down: no dodge yet');
  for (let i = 0; i < 4 && !p.dodge; i++) { updatePlayer(1 / 30); endFrame(); }
  assert.ok(p.dodge, 'the early press fires as soon as the cooldown ends');
  const q = arena();
  q.dodgeCd = 0.5; pressed.add('Space'); updatePlayer(1 / 30); endFrame();
  for (let i = 0; i < 20; i++) { updatePlayer(1 / 30); endFrame(); }
  assert.ok(!q.dodge && !(q.dodgeBuf > 0), 'a press older than the buffer is dropped, not fired half a second later');
});

// Batch H stream B: fairness and the difficulty curve, the fight side (src/combat.js HURT, src/mind/fight.js token and
// firm blows, src/agents.js the Warden's chains and the pistol roll, src/ui/threats.js, src/audio.js tellPan, src/fair.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const CB = await import(S + 'combat.js');
const { ATK, TELL, HURT, startAttack, updateAttack, physics } = CB;
const { keys, pressed, endFrame } = await import(S + 'input.js');
const { things } = await import(S + 'things.js');
const F = await import(S + 'mind/fight.js');
const L = await import(S + 'mind/learn.js');
const TH = await import(S + 'ui/threats.js');
const FA = await import(S + 'fair.js');
const AU = await import(S + 'audio.js');
const PE = await import(S + 'persuade.js');
const TXM = await import(S + 'script/mastery.js');

const C = { x: 1200, y: 900 };
function arena(stage = 4) {
  world.tiles.fill(world.PAVE); world.clearSolids(); things.length = 0;
  Object.assign(G, { started: true, stage, rank: 3, realm: 'sim', is3d: false, hold: 0, slow: false, ts: 1, hitstop: 0, dip: 0, floaters: [], fx: [], shots: [], registrar: null, freed: [], act: 1, t: 100 });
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
// One of her blows, landed now on u (startAttack + resolve), whatever her own clocks say.
function strike(p, u, kind = 'jab') {
  p.atk = { phase: 'idle', t: 0, total: 1, kind: null }; p.stun = 0;
  p.facing = Math.atan2(u.y - p.y, u.x - p.x);
  startAttack(p, kind, p.facing);
  updateAttack(p, ATK[kind].wind + 1e-6);
}

test('a Watcher braces from the third blow in a row: no stagger, and it gives little ground', () => {
  const p = arena(); const u = guard(p, 30, 0);
  assert.equal(HURT.brace, 3);
  strike(p, u); assert.ok(u.stun > 0.2, 'the first blow staggers');
  u.stun = 0; strike(p, u); assert.ok(u.stun > 0.2, 'and the second');
  u.stun = 0; u.kx = u.ky = 0; strike(p, u);
  assert.equal(u.poise, 3); assert.ok(!(u.stun > 0), 'the third does not');
  assert.ok(G.floaters.some(f => f.text === 'BRACED'));
  assert.ok(Math.hypot(u.kx, u.ky) < ATK.jab.knock * 0.5, 'braced, it barely moves: ' + Math.hypot(u.kx, u.ky).toFixed(0));
});

test('braced, its guard comes up (the shell); a jab that lands in a glint no longer goes through it', () => {
  const p = arena(); const u = guard(p, 30, 0);
  u.fm = { tac: 'press', t: 1 };
  for (let i = 0; i < 3; i++) { u.stun = 0; strike(p, u); }
  assert.equal(u.fm.tac, 'shell', 'the third blow in a row puts its guard up');
  const before = u.hp; u.shell = 0.3;
  startAttack(u, 'usher', Math.PI); u.atk.t = TELL / 2;                 // in its glint: a "counter" by timing alone
  strike(p, u);
  assert.ok(before - u.hp < ATK.jab.dmg, 'taken on the arms: ' + (before - u.hp));
  u.atk.phase = 'idle'; u.shell = 0.3; p.counterT = 1; const b2 = u.hp;
  strike(p, u);
  assert.ok(b2 - u.hp >= ATK.jab.dmg * 2 - 0.01, 'the counter off a late dodge goes through: ' + (b2 - u.hp));
});

test('one Watcher blow in three is firm: her jab does not break it off; the counter off a dodge does', () => {
  const p = arena(); const u = guard(p, 34, 0);
  u.fm = { tac: 'press', t: 1 };
  const firm = [];
  for (let i = 0; i < 6; i++) {
    u.atk = { phase: 'idle', t: 0, total: 1, kind: null }; u.stun = 0; u.cool = 0;
    F.guardMelee(u, p, 0); firm.push(!!u.atk.firm); u.fm = { tac: 'press', t: 1 };
  }
  assert.deepEqual(firm, [false, false, true, false, false, true], 'every third blow at her');
  u.atk = { phase: 'windup', t: 0.5, total: 0.55, kind: 'usher', firm: true }; u.poise = 0; u.stun = 0;
  strike(p, u);
  assert.equal(u.atk.phase, 'windup', 'the jab lands, the swing goes on'); assert.ok(!(u.stun > 0));
  p.counterT = 1; u.poise = 0; strike(p, u);
  assert.equal(u.atk.phase, 'idle', 'a dodge-counter breaks it');
  const v = guard(p, -34, 0); v.lesson = true; v.fm = { tac: 'press', t: 1 };
  F.FIGHT.blows = 2; v.cool = 0; F.guardMelee(v, p, 0);
  assert.ok(v.atk.phase === 'windup' && !v.atk.firm, 'never a lesson Watcher');
});

test('after a blow lands on her she cannot be hit again for HURT.guard seconds (a bolt too)', () => {
  const p = arena(); const u = guard(p, 30, 0); const w = guard(p, -30, 0);
  assert.equal(HURT.guard, 0.25);
  startAttack(u, 'usher', Math.PI); updateAttack(u, 1);
  const hp1 = p.hp; assert.ok(hp1 < 100); assert.ok(p.iframes >= HURT.guard - 0.01, 'guarded: ' + p.iframes);
  startAttack(w, 'usher', 0); updateAttack(w, 1);
  assert.equal(p.hp, hp1, 'a second blow on the same breath misses');
  physics(p, HURT.guard + 0.01); assert.ok(!(p.iframes > 0)); p.x = C.x; p.y = C.y; p.kx = p.ky = 0; p.reaction = null; p.stun = 0;
  w.atk.phase = 'idle'; startAttack(w, 'usher', 0); updateAttack(w, 1);
  assert.ok(p.hp < hp1, 'after it, blows land again');
  p.iframes = 0; CB.hooks.onHit(w, p, { dmg: 9 }, 'shot', 9);
  assert.ok(p.iframes >= HURT.guard - 0.01, 'a bolt gives the same breath');
});

test('the stop-hit winds up in 0.30 s, no longer under a reaction time', () => {
  assert.equal(ATK.snap.wind, 0.3);
  assert.ok(ATK.snap.wind < TELL, 'still all glint');
});

test('the one-blow limit counts a raised pistol and a pincer', () => {
  const p = arena(); const a = guard(p, 40, 0), b = guard(p, -40, 0), g = guard(p, 300, 0);
  g.gun = true;
  assert.equal(F.myTurn(a, p), true);
  g.aimT = 0.4;
  assert.equal(F.myTurn(a, p), false, 'a pistol aimed at her takes the turn');
  g.aimT = 0;
  startAttack(b, 'usher', 0); b.fm = { tac: 'pincer', t: 0 };
  assert.equal(F.myTurn(a, p), false, 'so does a pincer blow');
  b.atk.phase = 'idle';
  // A gunner waits for its turn to raise the pistol.
  startAttack(a, 'usher', Math.PI); a.fm = { tac: 'press', committed: true, t: 0 };
  g.shotCd = 0; g.aimT = 0; g.relentless = true; g.hunt = null;
  ag.updateGuard(g, 1 / 60);
  assert.ok(!(g.aimT > 0), 'no aim while a blow is in the air');
  a.atk.phase = 'idle';
  ag.updateGuard(g, 1 / 60);
  assert.ok(g.aimT > 0, 'then it aims');
});

test('the first act arms a quarter of plain Watchers; later acts as before', () => {
  assert.equal(ag.GUN_CHANCE[1], 0.25); assert.equal(ag.GUN_CHANCE[2], 0.45);
  const p = arena(); G.freed = [{ id: 'r1' }];
  let n = 0; const N = 400;
  for (let i = 0; i < N; i++) { const u = ag.spawnGuard(p, { quiet: true }); if (u.gun) n++; }
  assert.ok(n / N > 0.17 && n / N < 0.33, 'act 1: ' + n / N);
  G.act = 3; n = 0;
  for (let i = 0; i < N; i++) { const u = ag.spawnGuard(p, { quiet: true }); if (u.gun) n++; }
  assert.ok(n / N > 0.37 && n / N < 0.53, 'act 3: ' + n / N);
});

function warden(p) {
  const K = ag.spawnKeeper(); K.x = p.x + 40; K.y = p.y; K.spawnT = 0; K.cool = 0; return K;
}
// The Warden's blows over `secs`: [start time, kind, chain left after it].
function wardenBlows(K, secs) {
  const out = []; let t = 0, was = 'idle';
  for (let i = 0; i < secs * 60; i++) {
    G.player.iframes = 9; G.player.x = K.x - 40; G.player.y = K.y; G.player.ko = 0;
    ag.updateKeeper(K, 1 / 60); t += 1 / 60;
    if (K.atk.phase === 'windup' && was !== 'windup') out.push([t, K.atk.kind, K.chain]);
    was = K.atk.phase;
  }
  return out;
}
const chains = blows => { const runs = []; let n = 0; for (const b of blows) { if (b[1] !== 'reg') { if (n) runs.push(n); n = 0; continue; } n++; if (b[2] === 0) { runs.push(n); n = 0; } } return runs; };
test('the Warden, first half: two blows to a chain at most, a clear beat between them; past half, its old chains of three', () => {
  const p = arena(5); const K = warden(p);
  const blows = wardenBlows(K, 30);
  assert.ok(blows.length > 10, 'it fights: ' + blows.length);
  assert.ok(Math.max(...chains(blows)) <= 2, 'chains of two at most: ' + chains(blows));
  for (let i = 1; i < blows.length; i++) if (blows[i - 1][2] > 0) assert.ok(blows[i][0] - blows[i - 1][0] >= ATK.reg.wind + ATK.reg.rec + ag.WARDEN.gapFresh - 0.02, 'a beat between: ' + (blows[i][0] - blows[i - 1][0]).toFixed(2));
  K.hp = K.maxHp * 0.4; K.atk.phase = 'idle'; K.chain = 0; K.cool = 0;
  const late = wardenBlows(K, 40);
  assert.ok(Math.max(...chains(late)) === 3, 'past half, chains of three come back: ' + chains(late));
  for (let i = 1; i < late.length; i++) if (late[i - 1][2] > 0) assert.ok(late[i][0] - late[i - 1][0] < ATK.reg.wind + ATK.reg.rec + 0.05, 'past half, back to back as before');
});

test('its first half does not answer every dodge with the slam', () => {
  const p = arena(5); const K = warden(p);
  let slams = 0; const N = 600;
  for (let i = 0; i < N; i++) if (F.keeperBlow(K, p) === 'slam') slams++;
  assert.ok(slams / N <= F.WARDEN_READ.fresh + 0.05, 'fresh: ' + slams / N);
});

test('off-screen wind-ups and aims get an edge chevron; on-screen ones do not', () => {
  const p = arena(); const u = guard(p, -60, 0), g = guard(p, 300, 0), q = guard(p, 0, 60);
  g.gun = true; g.aimT = 0.3;
  startAttack(u, 'usher', 0); startAttack(q, 'usher', -Math.PI / 2);
  const where = e => e === q ? { on: true } : e === u ? { dx: -1, dy: 0.2 } : { dx: 0, dy: 1 };
  const out = TH.edgeThreats(p, G.ushers, where, 1000, 600);
  assert.equal(out.length, 2);
  const cu = out.find(t => t.e === u), cg = out.find(t => t.e === g);
  assert.ok(cu && !cu.gun && cu.x < 100, 'a blow from the left: at the left edge');
  assert.ok(cg && cg.gun && cg.y > 450, 'a pistol behind: at the bottom, drawn as an aim');
  assert.ok(cu.x > 20 && cu.y > 20 && cg.y < 580, 'inset from the edges');
  // Kept clear of a box already on the screen.
  const box = [cu.x - 20, cu.y - 20, cu.x + 20, cu.y + 20];
  const moved = TH.edgeThreats(p, [u], where, 1000, 600, [box])[0];
  assert.ok(moved.x > box[2] || moved.y > box[3] || moved.x < box[0] || moved.y < box[1], 'steps in, clear of it');
  // Nothing for one idle, leaving, or a Caller's raised arm.
  u.atk.phase = 'idle'; g.aimT = 0; const c = guard(p, 200, 0); c.variant = 'caller'; c.aimT = 0.5;
  assert.equal(TH.edgeThreats(p, G.ushers, where, 1000, 600).length, 0);
  // Drawn small, in the danger red, after the HUD.
  const r3 = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(r3, /drawEdgeThreats\(\); drawCallouts\(\)/);
  assert.match(r3, /drawThreat\(ctx, t, RED_RGB\)/);
  assert.ok(TH.EDGE_THREAT.size <= 10);
});

test('the glint ping is panned to the attacker, and never faint', () => {
  const p = arena(); G.camYaw = 0;
  const right = AU.tellPan({ x: p.x, y: p.y + 300 }), left = AU.tellPan({ x: p.x, y: p.y - 300 }), far = AU.tellPan({ x: p.x + 2000, y: p.y });
  assert.ok(right.pan > 0.3 && left.pan < -0.3, `${right.pan} ${left.pan}`);
  assert.ok(far.vol >= AU.TELL_FLOOR);
  const r3 = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(r3, /sfx\('tell', e\)/);
});

test('the knockout card names what did the damage, with a tip for it', () => {
  const p = arena(); G.t = 50; FA.hurtLog.length = 0;
  const u = guard(p, 30, 0), g = guard(p, 300, 0);
  p.facing = 0;
  FA.noteHurt(g, 'shot', 9, p); FA.noteHurt(g, 'shot', 9, p); FA.noteHurt(u, 'usher', 8, p);
  let c = FA.koCard(50);
  assert.equal(c.cause, 'Pistol shots: 69% of the damage'); assert.match(c.tip, /line of sight|take the pistol/);
  assert.equal(FA.hurtLog.length, 0, 'a fresh log after');
  const K = { kind: 'registrar', x: p.x + 30, y: p.y };
  FA.noteHurt(K, 'slam', 26, p); FA.noteHurt(K, 'reg', 13, p);
  c = FA.koCard(50); assert.match(c.cause, /^The Warden's big swing: 67%/); assert.match(c.tip, /dodge/);
  const behind = guard(p, -30, 0); FA.noteHurt(behind, 'usher', 8, p);
  assert.equal(FA.koCard(50).key, 'behind');
  FA.noteHurt(u, 'snap', 6, p); assert.equal(FA.koCard(50).key, 'snap');
  FA.noteHurt(u, 'usher', 8, p); G.t = 90; assert.equal(FA.koCard(90).cause, '', 'only the last stretch of the fight counts');
  // Noted through the real hit path.
  G.t = 60; startAttack(u, 'usher', Math.PI); updateAttack(u, 1);
  assert.equal(FA.hurtLog.at(-1).cause, 'blows');
});

test('the Bulwark comes in the second act (first of a wave of two or more), every wave in the third', () => {
  assert.equal(PE.bulwarkFirst(1, 3, 0), false);
  assert.equal(PE.bulwarkFirst(2, 1, 0), false, 'never alone in act 2');
  assert.equal(PE.bulwarkFirst(2, 2, 0), true);
  assert.equal(PE.bulwarkFirst(2, 2, 1), false);
  assert.equal(PE.bulwarkFirst(3, 1, 0), true);
});

test('the timing assist says what it does: the window is wider against everyone; only lesson Watchers slow', () => {
  const t = TXM.ASSIST_ROWS.timing[1];
  assert.match(t, /late-dodge window \(the Warden too\)/);
  assert.match(t, /only lesson Watchers/);
});

// ---- the review of Batch H stream B ----
const GU = await import(S + 'guns.js');
const { listen } = await import(S + 'state.js');

test('a bolt that hits her is noted with its damage (the real src/guns.js path), and the card names the pistol', () => {
  const p = arena(); G.t = 70; FA.hurtLog.length = 0;
  const g = guard(p, 200, 0); g.gun = true;
  GU.fire(g, Math.PI, 600, 9);
  const hp = p.hp;
  for (let i = 0; i < 60 && p.hp === hp; i++) GU.updateShots(1 / 60);
  assert.ok(p.hp < hp, 'the bolt lands');
  assert.equal(FA.hurtLog.length, 1); assert.equal(FA.hurtLog[0].cause, 'shot'); assert.ok(FA.hurtLog[0].dmg > 0, 'with its damage');
  assert.match(FA.koCard(70).cause, /^Pistol shots: 100%/);
});

test('thrown into a car or bench: the card names it', () => {
  const p = arena(); G.t = 80; FA.hurtLog.length = 0;
  const u = guard(p, 30, 0);
  FA.noteHurt(u, null, 16, p); FA.noteHurt(u, 'usher', 8, p);
  const c = FA.koCard(80);
  assert.equal(c.key, 'wall'); assert.match(c.cause, /^Thrown into cars and benches/); assert.match(c.tip, /open street behind you/);
});

test('brace and firm are for light blows only: a kick or a palm still staggers and drives it back', () => {
  for (const kind of ['round', 'palm']) {
    const p = arena(); const u = guard(p, 30, 0);
    u.poise = 2; u.poiseT = 1; u.stun = 0; u.kx = u.ky = 0;
    strike(p, u, kind);
    assert.ok(u.stun > 0.2, kind + ' staggers a Watcher two blows in');
    assert.ok(Math.hypot(u.kx, u.ky) > ATK[kind].knock * 0.6, kind + ' knocks it back full: ' + Math.hypot(u.kx, u.ky).toFixed(0));
    const v = guard(p, -30, 0); v.atk = { phase: 'windup', t: 0.5, total: 0.55, kind: 'usher', firm: true }; v.stun = 0;
    strike(p, v, kind);
    assert.equal(v.atk.phase, 'idle', kind + ' breaks a firm wind-up');
  }
});

test('a lesson or Trial Watcher keeps the old rules: no brace on the third jab, no firm wind-up', () => {
  for (const flag of ['lesson', 'trial']) {
    const p = arena(); const u = guard(p, 30, 0); u[flag] = true;
    u.poise = 2; u.poiseT = 1; u.stun = 0; strike(p, u);
    assert.ok(u.stun > 0.2, flag + ': the third jab staggers');
    u.atk = { phase: 'windup', t: 0.5, total: 0.55, kind: 'usher', firm: true }; u.stun = 0; u.poise = 0;
    strike(p, u);
    assert.equal(u.atk.phase, 'idle', flag + ': a jab breaks the wind-up');
  }
});

test('a jab in the glint of a Watcher with its guard up is no counter: no COUNTER, no credit, the counter is kept', () => {
  const p = arena(); const u = guard(p, 30, 0);
  const seen = []; let live = true; listen('landed', (kind, counter) => { if (live) seen.push(counter); });
  u.shell = 0.3; startAttack(u, 'snap', Math.PI); u.atk.t = TELL / 2;
  const hp = u.hp; strike(p, u);
  assert.ok(!G.floaters.some(f => f.text === 'COUNTER'), 'no COUNTER');
  assert.deepEqual(seen, [false], 'the lessons hear a plain blow');
  assert.ok(hp - u.hp < ATK.jab.dmg, 'on the arms');
  // A lesson Watcher (Ruth's "answer" lesson): the strike in the glint is still the counter it teaches.
  const v = guard(p, -30, 0); v.lesson = true; v.shell = 0.3; startAttack(v, 'snap', 0); v.atk.t = TELL / 2;
  const hv = v.hp; strike(p, v);
  assert.ok(G.floaters.some(f => f.text === 'COUNTER')); assert.equal(seen.at(-1), true);
  assert.ok(hv - v.hp >= ATK.jab.dmg * 2 - 0.01, 'and lands twice as hard');
  live = false;
});

test('the one-blow limit: only blows near her, a Caller\'s call is not a turn, a pincer\'s pair do not block each other', () => {
  const p = arena(); const a = guard(p, 40, 0), far = guard(p, 600, 0);
  startAttack(far, 'usher', Math.PI);
  assert.equal(F.myTurn(a, p), true, 'a swing at the air 600 px off takes no turn');
  far.atk.phase = 'idle';
  const c = guard(p, 200, 0); c.variant = 'caller'; c.aimT = 0.6;
  assert.equal(F.myTurn(a, p), true, 'a Caller calling takes no turn');
  const b = guard(p, -40, 0);
  a.fm = { tac: 'pincer', t: 0, mate: b }; b.fm = { tac: 'pincer', t: 0, lead: a };
  startAttack(b, 'usher', 0);
  assert.equal(F.myTurn(a, p), true, 'the pincer: both sides at once is the point of it');
  a.fm = { tac: 'press', t: 0 };
  assert.equal(F.myTurn(a, p), false, 'anyone else waits for it');
  assert.ok(F.TURN.near >= 200 && F.TURN.near <= 320);
});

test('the Bulwark: not in the first wave of two in act 2 (that one brings the first Caller)', () => {
  assert.equal(PE.bulwarkFirst(2, 2, 0, 0), false, 'the first wave of two in act 2');
  assert.equal(PE.bulwarkFirst(2, 2, 0, 1), true, 'the second');
  assert.equal(PE.bulwarkFirst(3, 1, 0, 0), true, 'act 3: every wave');
});

test('edge chevrons are off while Max holds them still or is being played; a frozen Watcher gets none', () => {
  const r3 = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  const fn = r3.slice(r3.indexOf('function drawEdgeThreats'), r3.indexOf('function drawEdgeThreats') + 1500);
  assert.match(fn, /G\.hold > 0/); assert.match(fn, /G\.control === 'tick'/); assert.match(fn, /!frozen\(e\)/);
});

// Batch I stream iMove: climbing on a held Space (A1), the quiet run start (A16), the Warden's big-swing tip (A8) and
// the pistol's pacing and the late slip of a bolt (A9). A held Space (or a pad's A, or the Dodge button on glass, which
// hold Space through a source) into a building climbs as soon as Shift would, at every rank; a tap into it at rank 2,
// or any press with someone after her, is still the wall kick.
import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });

const { G } = await import('../src/state.js');
const { keys, pressed, endFrame, holdTick, hold, addSource, RUN_HOLD } = await import('../src/input.js');
const PL = await import('../src/player.js');
const { makePlayer, updatePlayer, underThreat, pressSound, WALL_WAIT, WALL_HOLD } = PL;
const { physics, ATK, TELL } = await import('../src/combat.js');
const { cars } = await import('../src/traffic.js');
const { things } = await import('../src/things.js');
const { T, W, tiles, BUILD, PAVE, clearSolids } = await import('../src/world.js');
const GU = await import('../src/guns.js');
const ag = await import('../src/agents.js');
const F = await import('../src/mind/fight.js');
const FA = await import('../src/fair.js');
const { readFileSync } = await import('node:fs');

const pad = addSource('pad-test'), touch = addSource('touch-test');
const wall = 20 * T, x0 = 18 * T;
// Iris `gap` px short of a building's face (the face runs along y = wall), facing it, W held (the camera behind her).
function scene({ gap = 10, rank = 2, v = 0, stage = 4 } = {}) {
  cars.length = things.length = 0; tiles.fill(0); clearSolids(); tiles.fill(BUILD, 20 * W);
  endFrame(); keys.clear(); pad.clear(); touch.clear(); hold.space = 0; keys.add('KeyW');
  const p = makePlayer(x0, wall - gap);
  Object.assign(p, { vx: 0, vy: v, facing: Math.PI / 2, gear: v ? 1 : 0, stamina: 100 });
  Object.assign(G, { started: true, realm: 'sim', control: 'wren', is3d: true, stage, rank, player: p, ents: [p], ushers: [], moveYaw: Math.PI / 2,
    shake: 0, hitstop: 0, hold: 0, slow: false, dialog: null, over: null, fade: null, help: false, code: false, dip: 0, t: 0, fx: [], floaters: [], shots: [], feed: [] });
  return p;
}
const frame = p => { const dt = 1 / 60; holdTick(dt); updatePlayer(dt); physics(p, dt); G.t += dt; endFrame(); };
// How the run input goes down: Shift on the keyboard, Space on the keyboard, a pad's A, the Dodge button on glass.
function press(how) {
  if (how === 'Shift') keys.add('ShiftLeft');
  else if (how === 'Space') { keys.add('Space'); pressed.add('Space'); }
  else (how === 'pad' ? pad : touch).press('Space');
}
const release = how => { keys.delete('Space'); keys.delete('ShiftLeft'); pad.release('Space'); touch.release('Space'); };
// Frames until the climb starts (null if it never does in 3 s), and whether a wall kick came first.
function climbIn(o, how) {
  const p = scene(o); press(how);
  let kick = false;
  for (let i = 0; i < 180; i++) { frame(p); if (p.wallRun) kick = true; if (p.climb) return { t: i / 60, kick }; }
  return { t: null, kick };
}

test('A1: a held Space, a pad A and the Dodge button climb a building as soon as Shift does, at every rank, with no wall kick', () => {
  for (const rank of [1, 2, 3]) for (const gap of [10, 25, 45]) for (const v of [0, 140]) {
    const shift = climbIn({ gap, rank, v }, 'Shift');
    assert.ok(shift.t != null && !shift.kick, `Shift climbs (rank ${rank} gap ${gap} v${v})`);
    for (const how of ['Space', 'pad', 'touch']) {
      const r = climbIn({ gap, rank, v }, how);
      assert.ok(r.t != null, `${how} climbs (rank ${rank} gap ${gap} v${v})`);
      assert.ok(!r.kick, `${how}: no wall kick on the way (rank ${rank} gap ${gap} v${v})`);
      // Measured before: 1.5-1.6 s at rank 2+ (a wall kick first), 0.45-0.53 s at rank 1. Shift: 0.15-0.52 s. The held
      // press climbs at WALL_HOLD (a finger's tap, up to 220 ms, must still be the wall kick).
      assert.ok(r.t <= Math.max(shift.t, WALL_HOLD + 2 / 60) + 1e-9, `${how} at ${r.t.toFixed(2)} s vs Shift ${shift.t.toFixed(2)} s (rank ${rank} gap ${gap} v${v})`);
    }
  }
});

test('A1: tapped into a wall at rank 2 it is still the wall kick, on the press if already let go, on release if held a moment', () => {
  let p = scene({ gap: 10 });
  pressed.add('Space'); frame(p);                                  // pressed and let go inside the frame (a pad tap, a finger)
  assert.ok(p.wallRun, 'a tap is a wall kick at once');
  p = scene({ gap: 10 });
  keys.add('Space'); pressed.add('Space'); frame(p); frame(p); frame(p);
  assert.ok(!p.wallRun && p.dodge?.wall, 'held: waiting at the wall to see which it is');
  keys.delete('Space'); frame(p);
  assert.ok(p.wallRun, 'let go inside the hold: the wall kick');
  // Rank 1 has no wall kick: a tap just ends against the wall, and she does not climb.
  p = scene({ gap: 10, rank: 1 });
  keys.add('Space'); pressed.add('Space'); frame(p); frame(p); keys.delete('Space');
  for (let i = 0; i < 40; i++) frame(p);
  assert.ok(!p.wallRun && !p.climb && !p.dodge);
});

const watcher = (p, o = {}) => ({ kind: 'usher', alive: true, hp: 50, maxHp: 50, x: x0 + 40, y: wall - 60, r: 11, target: p, atk: { phase: 'idle', t: 0 }, ...o });
// A blow in its tell window, aimed at her, close: threatened(p).
const swinging = p => watcher(p, { atk: { phase: 'windup', t: 0, total: .5, kind: 'jab' } });

test('A1: a blow about to land as she reaches the wall: a held Space kicks off it at once', () => {
  let p = scene({ gap: 10 });
  G.ents.push(swinging(p));
  assert.ok(PL.threatened(p));
  press('Space'); frame(p);
  assert.ok(p.wallRun, 'a blow coming: the wall kick');
  // A blow starting while she waits at the wall: the kick, then.
  p = scene({ gap: 10 }); press('Space'); frame(p);
  assert.ok(p.dodge?.wall);
  G.ents.push(swinging(p)); frame(p);
  assert.ok(p.wallRun, 'kicked off as soon as a blow came');
});

test('A1: a mere chaser (someone after her, nothing about to land) does not stop the climb: up is the way out', () => {
  for (const rank of [1, 2, 3]) for (const how of ['Space', 'pad', 'touch']) {
    const p = scene({ gap: 25, rank });
    G.ents.push(watcher(p, { x: x0, y: wall - 280 }));
    assert.ok(underThreat(p) && !PL.threatened(p));
    press(how); let kick = false;
    for (let i = 0; i < 60 && !p.climb; i++) { frame(p); kick ||= !!p.wallRun; }
    assert.ok(p.climb && !kick, `rank ${rank} ${how}: climbs while chased`);
  }
});

test('A1: a finger or pad tap of up to 220 ms into a wall at rank 2 is still the wall kick (the L17 lesson)', () => {
  for (const how of ['Space', 'pad', 'touch']) for (const ms of [50, 120, 170, 220]) {
    const p = scene({ gap: 10 }); press(how);
    const n = Math.round(ms / 1000 * 60);
    for (let i = 0; i < n; i++) frame(p);
    assert.ok(!p.climb && !p.wallRun, `${how} ${ms} ms: still waiting`);
    release(how); frame(p);
    assert.ok(p.wallRun && !p.climb, `${how} ${ms} ms: the wall kick`);
  }
});

test('A16: holds chained into presses with a Watcher close by leave gaps in her i-frames like plain tap spam', () => {
  const gaps = (holdF, slow) => {
    const p = scene({ gap: 400 }); tiles.fill(PAVE); clearSolids(); G.slow = slow;
    G.ents.push(watcher(p, { x: x0 + 150, y: wall - 400 }));
    const dt = slow ? .4 / 60 : 1 / 60, cycle = holdF + 1;
    let zero = 0, n = 0;
    for (let i = 0; i < 600; i++) {
      const ph = i % cycle;
      if (holdF ? ph === 0 : i % 2 === 0) { keys.add('Space'); pressed.add('Space'); }
      if (holdF ? ph === holdF : i % 2 === 1) keys.delete('Space');
      holdTick(1 / 60); updatePlayer(dt); physics(p, dt); G.t += dt; endFrame();
      if (i > 30) { n++; if (!(p.iframes > 0)) zero++; }
    }
    G.slow = false;
    return zero / n;
  };
  const spam = gaps(0, false);
  // Measured before the fix: 0-4 frames in 569 without i-frames (0 in bullet time); tap spam 143.
  for (const holdF of [13, 14, 16]) for (const slow of [false, true]) {
    const g = gaps(holdF, slow);
    assert.ok(g >= spam * .6, `hold ${holdF} frames${slow ? ', bullet time' : ''}: ${(g * 100).toFixed(0)}% of frames open, tap spam ${(spam * 100).toFixed(0)}%`);
  }
});

test('A1: winded, the held Space at a wall says NO BREATH instead of climbing; the wait never outlasts WALL_WAIT', () => {
  for (const how of ['Shift', 'Space']) {
    const p = scene({ gap: 10 }); p.stamina = 0; p.winded = true;
    press(how);
    for (let i = 0; i < 30; i++) frame(p);
    assert.ok(!p.climb && !p.dodge, how + ': no climb out of breath');
    assert.ok(p.noBreathT > 0, how + ': NO BREATH said');
  }
  assert.ok(WALL_WAIT > RUN_HOLD && WALL_WAIT < .6);
});

test('A16: a run start leaves no cooldown, so a dodge pressed right after it comes out on its press', () => {
  for (const how of ['Space', 'pad']) {
    const p = scene({ gap: 400, stage: 3 });                       // open street ahead
    tiles.fill(PAVE); clearSolids();
    press(how);
    let i = 0;
    for (; i < 24; i++) frame(p);                                   // 0.4 s held: a run
    assert.ok(!p.dodge && p.dodgeCd <= 0, `${how}: the run start's cooldown is gone (${p.dodgeCd.toFixed(2)})`);
    assert.ok(!(p.iframes > 0), `${how}: and no i-frames left over: it was a run`);
    release(how); frame(p);
    press(how); frame(p);
    assert.ok(p.dodge && !p.dodge.leap, `${how}: the fresh press dodges at once`);
  }
  // A tap is still a dodge with its cooldown: tap, tap again at once, and the second waits (it is kept, DODGE_BUFFER).
  const p = scene({ gap: 400, stage: 3 }); tiles.fill(PAVE); clearSolids();
  press('Space'); frame(p); release('Space'); frame(p);
  assert.ok(p.dodgeCd > .3);
});

test('A16: a press with nothing after her makes the quiet burst sound; under threat, late or on a roof, the dodge sound', () => {
  const p = scene({ gap: 400 });
  assert.equal(pressSound(p, false, true), 'burst');
  assert.equal(pressSound(p, true, true), 'dodge', 'a late dodge');
  assert.equal(pressSound(p, false, false), 'dodge', 'a takeoff or a buffered vault');
  p.roof = true; assert.equal(pressSound(p, false, true), 'dodge'); p.roof = false;
  G.ents.push({ kind: 'usher', alive: true, hp: 50, maxHp: 50, x: p.x + 80, y: p.y, r: 11, target: p, atk: { phase: 'idle', t: 0 } });
  assert.equal(pressSound(p, false, true), 'dodge', 'someone after her');
  const au = readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  assert.match(au, /case 'burst':/);
});

test("A8: the knockout tip, the objective, Max's and Ruth's Warden lines all say to dodge in, past its shoulder", () => {
  assert.match(FA.TIP.slam(), /dodge in toward it, past its shoulder/);
  assert.doesNotMatch(FA.TIP.slam(), /away from it|direction held/);
  const story = readFileSync(new URL('../src/story.js', import.meta.url), 'utf8');
  const climax = readFileSync(new URL('../src/script/climax.js', import.meta.url), 'utf8');
  assert.match(story, /dodge in past its big swing, then hit it while it recovers/);
  assert.match(story, /When the big swing comes, dodge in past its shoulder, then hit it while it recovers/);
  assert.match(climax, /When the big swing comes, dodge in past its shoulder and hit it while it recovers/);
  for (const src of [story, climax]) assert.doesNotMatch(src, /[Dd]odge (away from )?(the|its) big swing[,.]/);
});

function arena() {
  tiles.fill(PAVE); clearSolids(); things.length = cars.length = 0; keys.clear(); pressed.clear(); hold.space = 0;
  Object.assign(G, { started: true, stage: 4, rank: 3, realm: 'sim', is3d: false, hold: 0, slow: false, ts: 1, hitstop: 0, dip: 0, floaters: [], fx: [], shots: [], registrar: null, freed: [{ id: 'r' }], act: 1, t: 100, allies: [] });
  G.on = { playerKO() { G.player.ko = 1; }, respawn() {} };
  const p = makePlayer(1200, 900, { door: { x: 1200, y: 900 } });
  G.player = p; G.ents = [p]; G.ushers = []; G.byId = new Map([['player', p]]);
  F.resetFight({ learn: false }); GU.resetBolts();
  return p;
}
function gunner(p, dx, dy) {
  const u = ag.spawnGuard(p, { quiet: true });
  u.x = p.x + dx; u.y = p.y + dy; u.spawnT = 0; u.gun = true; u.age = -999; u.shotCd = 0; u.aimT = 0; u.facing = Math.atan2(-dy, -dx);
  return u;
}

test('A9: a bolt slipped by a late dodge never lands, however long the slip takes', () => {
  const p = arena();
  const own = { kind: 'usher', x: p.x - 200, y: p.y, target: p, alive: true };
  GU.fire(own, 0, 235, 9);
  const s = G.shots[0];
  while (Math.hypot(p.x - s.x, p.y - s.y) > 70) GU.updateShots(1 / 60);
  // The late press: a dodge with no direction held (forward, along the bolt's line: the worst case).
  p.facing = Math.PI; pressed.add('Space'); updatePlayer(1 / 60); endFrame();
  assert.ok(p.perfectT > 0, 'a late dodge');
  assert.equal(s.slipped, p, 'the bolt is slipped');
  const hp = p.hp;
  for (let i = 0; i < 120; i++) { GU.updateShots(1 / 60 * .4, 1 / 60); updatePlayer(1 / 60); endFrame(); }    // slowed, long after the i-frames
  assert.equal(p.hp, hp, 'not a scratch');
  // An early dodge (the bolt still far) slips nothing: the bolt is there to be read.
  const q = arena(); GU.fire({ ...own, x: q.x - 300, y: q.y }, 0, 235, 9);
  pressed.add('Space'); updatePlayer(1 / 60); endFrame();
  assert.ok(!G.shots[0].slipped && !(q.perfectT > 0));
});

test('A9: pistols at her are paced: a longer aim, and none raised until PISTOL.gap after the last bolt at her', () => {
  assert.ok(GU.PISTOL.aim >= .8 && GU.PISTOL.gap >= 2);
  const p = arena();
  const a = gunner(p, -250, 0), b = gunner(p, 0, -250);
  F.FIGHT.legacy = true;                                           // (no turn-taking: this checks the pistol's own gap)
  try {
    let fired = [], aimT0 = null;
    const was = G.shots.length;
    for (let i = 0; i < 60 * 8; i++) {
      for (const u of [a, b]) { const before = u.aimT; ag.updateGuard(u, 1 / 60); if (before <= 0 && u.aimT > 0 && aimT0 == null) aimT0 = u.aimT; }
      GU.updateShots(1 / 60);
      for (const s of G.shots) if (!s.counted) { s.counted = true; fired.push(i / 60); }
      p.x = 1200; p.y = 900; p.hp = p.maxHp; p.stun = 0;
    }
    assert.ok(Math.abs(aimT0 - GU.PISTOL.aim) < 1e-9, 'aimed for PISTOL.aim');
    assert.ok(fired.length >= 2, 'it does fire: ' + fired.length);
    for (let i = 1; i < fired.length; i++) assert.ok(fired[i] - fired[i - 1] >= GU.PISTOL.gap + GU.PISTOL.aim - .05, `bolts ${fired[i - 1].toFixed(2)} and ${fired[i].toFixed(2)}: too close`);
    assert.ok(was === 0);
  } finally { F.FIGHT.legacy = false; }
});

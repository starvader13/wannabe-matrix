// Stage-5 practice reachable in normal play (low fix): the Warden engaged only when on her or doing something to
// her; a run is a pause (she, it and its swing put back), never a way out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const HK = await import(S + 'hacks.js');
const TK = await import(S + 'tick.js');
const LN = await import(S + 'lessons.js');
const CP = await import(S + 'checkpoint.js');
const MA = await import(S + 'mastery.js');
const TR = await import(S + 'trials.js');
const TXM = await import(S + 'script/mastery.js');
const { tickFade } = await import(S + 'story.js');
const C = await import(S + 'climax.js');
const ARC = await import(S + 'arc.js');
const SW = await import(S + 'switching.js');
const { LS } = LN;
const { MS } = MA;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(10);
HK.initHacks(); TK.initTick(); ARC.initArc();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null });
G.op.unlocked = true; G.op.auto = true;

const story = () => { const s = CP.capture(); for (const k of ['at', 't', 'ls', 'lt', 'street', 'camp', 'p', 'sl', 'lk', 'visits']) delete s[k]; return JSON.stringify(s); };
const { physics } = await import(S + 'combat.js');
// As src/main.js runs a frame: the fade first, then the Warden (its update and its physics, while it waits too), then
// the run. (Grok review: the fade-out frames once idled its swing and slid it on after the put-back.)
const throughFade = () => { for (let i = 0; i < 20 && G.fade; i++) { G.t += 0.1; tickFade(0.1); const K = G.registrar; if (K) { ag.updateKeeper(K, 0.1); if (!G.wardenWait) physics(K, 0.1); } MA.updateMastery(0.1); } };

// A walkable spot at least `d` from every point given.
function farFrom(pts, d = MA.WARDEN_GROUND + 60) {
  for (let i = 0; i < 4000; i++) {
    const q = world.randomWalkPoint(world.PW / 2, world.PH / 2, Math.max(world.PW, world.PH));
    if (q && pts.every(o => Math.hypot(q.x - o.x, q.y - o.y) >= d)) return q;
  }
  throw new Error('no far spot');
}

// Stage 5, the Warden out (arrived) but far from Iris and the Quiet Yard; lessons met.
function stage5() {
  LN.initLessons(); MA.initMastery(); C.initClimax(); LS.on = true; LS.mode = 'teach';
  for (const [id, v] of Object.entries({ shoulder: 3, gap: 2, answer: 2, walls: 2, voice: 2, focus: 2, chair: 2 })) LS.done[id] = v;
  for (const u of G.ushers) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  G.ushers.length = 0;
  if (G.registrar) { G.registrar.alive = false; G.ents = G.ents.filter(e => e !== G.registrar); G.registrar = null; }
  Object.assign(G, { stage: 5, realm: 'sim', control: 'wren', dialog: null, fade: null, stand: null, beat: null, help: false, menu: null, watch: null, banner: null, filing: null, gapStop: 0, rank: 5 });
  G.heat.clear(); G.freed = []; G.goal = 6; G.tips = {}; G.usherKills = 4; G.strikes = 0; G.op.slack = 50; G.story = {};
  for (const r of G.residents) { r.follow = false; r.out = false; r.away = false; }
  Object.assign(p, { x: home.door.x, y: home.door.y + 6, hp: 80, focus: 30, focusOn: false, ko: 0, koStand: false, channel: null, away: false, auto: false, roof: false, coins: 10, ammo: 0, stun: 0 });
  useDevice('keys');
  G.arc.keeper = 1; G.arc.k75 = false;
  const K = ag.spawnKeeper(); K.spawnT = 0;
  const at = farFrom([p, LN.quietYard(), TR.towerFoot()]);
  K.x = at.x; K.y = at.y; K.kx = K.ky = 0; K.path = null;
  if (K.host) { K.host.x = K.x; K.host.y = K.y; }
  G.on.capture = snap => MA.masteryCapture(snap);
  return K;
}
const W = TXM.WHY;


// A walkable spot `d` (±20) from `o` and at least WARDEN_GROUND from the yard and the tower's foot.
function at(o, d) {
  const yard = LN.quietYard(), tower = TR.towerFoot();
  for (let i = 0; i < 6000; i++) {
    const q = world.randomWalkPoint(o.x, o.y, d + 20);
    if (!q) continue;
    const r = Math.hypot(q.x - o.x, q.y - o.y);
    if (Math.abs(r - d) <= 20 && [yard, tower].every(t => Math.hypot(q.x - t.x, q.y - t.y) >= MA.WARDEN_GROUND)) return q;
  }
  return null;
}
// Iris somewhere clear of the practice grounds, the Warden `d` from her.
// (A few spots tried: on some cities the first has no clear ground d away; once 1 run in ~35 found none.)
function setUp(d) {
  const K = stage5();
  for (let n = 0; n < 12; n++) {
    const spot = farFrom([LN.quietYard(), TR.towerFoot()], MA.WARDEN_GROUND + 400);
    p.x = spot.x; p.y = spot.y;
    const w = at(p, d);
    if (w) { K.x = w.x; K.y = w.y; K.path = null; return K; }
  }
  return null;
}

test('stage 5, the Warden out and walking at her a few hundred px off: practice opens (it was refused within 640)', () => {
  let open = 0, tries = 0;
  for (let n = 0; n < 6; n++) {
    const K = setUp(400);
    if (!K) continue;
    tries++;
    assert.ok(Math.hypot(K.x - p.x, K.y - p.y) < 640, 'inside the old clear distance');
    assert.equal(MA.replayWhyNot('gap'), '', 'replay open'); assert.equal(MA.trialWhyNot('answer'), '', 'Trial open');
    // Let it come on: open while it is out of reach, refused once it is on her.
    let wasOpen = false, closed = false;
    for (let i = 0; i < 200 && !closed; i++) {
      G.t += 0.05; ag.updateKeeper(K, 0.05);
      const d = Math.hypot(K.x - p.x, K.y - p.y), why = MA.replayWhyNot('gap');
      if (d >= MA.WARDEN_CLEAR + 5 && K.atk.phase === 'idle' && !K.vault) { assert.equal(why, '', `open at ${d | 0}px`); wasOpen = true; }
      if (d < MA.WARDEN_CLEAR) { assert.equal(why, W.warden, `refused at ${d | 0}px`); closed = true; }
    }
    if (wasOpen) open++;
  }
  assert.ok(tries >= 3 && open >= 3, `reachable (${open}/${tries})`);
});

test('stage 5: a run started with the Warden on its way is a pause, not a way out: she and it come back as they stood', () => {
  const K = setUp(320);
  assert.ok(K, 'a spot');
  K.cool = 0.4; K.atk = { phase: 'recover', t: 0.21, total: 0.3, kind: 'reg' }; K.kx = 180; K.ky = 0;   // (still sliding from her palm)
  assert.equal(MA.replayWhyNot('gap'), '', 'its recovery after a blow, out of reach: open');
  const me = { x: p.x, y: p.y }, it = { x: K.x, y: K.y };
  assert.ok(MA.startReplay('gap')); throughFade();
  for (let i = 0; i < 20; i++) { G.t += 0.05; ag.updateKeeper(K, 0.05); MA.updateMastery(0.05); }
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.equal(MS.run, null); assert.equal(G.wardenWait, false, 'not left frozen');
  assert.ok(Math.hypot(p.x - me.x, p.y - me.y) < 1 && Math.hypot(K.x - it.x, K.y - it.y) < 1, 'both where they stood');
  assert.deepEqual(K.atk, { phase: 'recover', t: 0.21, total: 0.3, kind: 'reg' }, 'its swing exactly as it was');
  assert.equal(K.cool, 0.4); assert.equal(K.kx, 180, 'its slide kept for when it moves again, not spent while it waits');
});

test('stage 5: a run where she stands (voice) puts her back where she began: no walking off from a waiting Warden', () => {
  const K = setUp(320);
  assert.ok(K, 'a spot');
  const me = { x: p.x, y: p.y }, it = { x: K.x, y: K.y };
  assert.equal(MA.replayWhyNot('voice'), '');
  assert.ok(MA.startReplay('voice')); throughFade();
  assert.ok(MS.run && MS.run.phase === 'on');
  const away = farFrom([me, it], 1500); p.x = away.x; p.y = away.y;          // (walked off while it waited)
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.equal(MS.run, null); assert.equal(G.wardenWait, false);
  assert.ok(Math.hypot(p.x - me.x, p.y - me.y) < 1, 'back where she stood');
  assert.ok(Math.hypot(K.x - it.x, K.y - it.y) < 1);
});

test('stage 5: out of reach or not, grip, Filing, kneel, a blow winding up, its stun, a vault, arriving, or her reeling all refuse', () => {
  const cases = [
    [K => { K.grip = true; }, 'holding her'],
    [() => { G.filing = { phase: 'reach', t: 0 }; }, 'the Filing'],
    [K => { K.kneel = true; }, 'kneeling'],
    [K => { K.atk = { phase: 'windup', t: 0.3, total: 0.42, kind: 'reg' }; }, 'mid-swing'],
    [K => { K.stun = 0.4; }, 'reeling from her blow'],
    [K => { K.vault = { t: 0.1, total: 0.6, on: { x: K.x, y: K.y }, ax: 0, ay: 0, bx: 10, by: 0 }; }, 'vaulting'],
    [K => { K.spawnT = 1; }, 'arriving'],
    [() => { G.gapStop = 1; }, 'the gap held'],
    [() => { p.stun = 0.3; }, 'her reeling from its blow'],
    [K => { K.x = p.x + MA.WARDEN_CLEAR - 20; K.y = p.y; }, 'within reach'],
  ];
  for (const [set, why] of cases) {
    const K = setUp(400);
    assert.ok(K, 'a spot');
    assert.equal(MA.replayWhyNot('gap'), '', 'open before: ' + why);
    set(K);
    assert.equal(MA.replayWhyNot('gap'), W.warden, why); assert.equal(MA.startReplay('gap'), null, why);
    assert.equal(MA.trialWhyNot('answer'), W.warden, why); assert.equal(MA.replayWhyNot('voice'), W.warden, why);
    p.stun = 0; G.gapStop = 0; G.filing = null;
  }
  // A Warden standing in the practice ground still refuses a yard run (not one where she stands).
  const K = setUp(400); const y = LN.quietYard(); K.x = y.x + 300; K.y = y.y;
  assert.equal(MA.replayWhyNot('gap'), W.warden); assert.equal(MA.replayWhyNot('voice'), '');
  assert.match(W.warden, /get clear/);
});

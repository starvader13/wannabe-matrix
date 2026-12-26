// Batch H stream B: fairness on the story side. The knockout card (src/fair.js, src/ui/notices.js), those she woke hiding
// instead of being put back (src/persuade.js hideOnKO), the grip waiting while she is down, the Warden's half-health
// reinforcement (src/arc.js) and its health kept in the save (src/checkpoint.js wh, src/story.js wardenHealth).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, hooks, live } = await import(S + 'combat.js');
const ST = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');
const CP = await import(S + 'checkpoint.js');
const ARC = await import(S + 'arc.js');
const FA = await import(S + 'fair.js');
const { announce } = await import(S + 'ui/notices.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); ST.initStory(); initConsole();
G.started = true; G.stage = 4; G.realm = 'sim'; G.act = 1; G.op.unlocked = true;
const p = G.player, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const plain = () => G.residents.filter(r => !r.authored && !r.kin && !r.bot && r.alive && !r.awake && !r.dazed);
const open = (() => { for (let y = 200; y < world.PH - 200; y += 32) for (let x = 200; x < world.PW - 200; x += 32) if ([[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([dx, dy]) => world.walkPx(x + dx, y + dy))) return { x, y }; })();
const quiet = () => { for (const u of G.ushers) { u.alive = false; u.leaving = true; } G.ushers.length = 0; G.stand = null; };
function walker() {
  quiet();
  const a = plain()[0];
  put(p, open); put(a, { x: open.x + 30, y: open.y });
  pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a);
  a.steady = a.follow = true; a.stay = false; a.insideT = 0; a.hp = a.maxHp;
  return a;
}
const usherAt = (a, dx = 20) => { const u = ag.spawnGuard(a); put(u, { x: a.x + dx, y: a.y }); u.spawnT = 0; return u; };
// A canvas that keeps what is written on it.
function canvas() {
  const out = [];
  const c = new Proxy({ out }, {
    get(o, k) {
      if (k in o) return o[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (k === 'fillText') return s => out.push(String(s));
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      return typeof k === 'string' && /^[a-z]/.test(k) && !['font', 'fillStyle', 'strokeStyle', 'globalAlpha', 'lineWidth', 'textAlign', 'textBaseline', 'letterSpacing'].includes(k) ? () => {} : o[k];
    },
    set(o, k, v) { o[k] = v; return true; },
  });
  return c;
}

test('the knockout screen: what hit her and one tip, no tally and no "tidying up"', () => {
  quiet(); put(p, open); p.ko = 0; p.hp = 30; G.t = 400; FA.hurtLog.length = 0;
  const g = usherAt(p, 200); g.gun = true;
  FA.noteHurt(g, 'shot', 9, p); FA.noteHurt(g, 'shot', 9, p);
  G.on.playerKO(g);
  assert.ok(p.ko > 0);
  assert.match(G.koCard.cause, /^Pistol shots: 100% of the damage$/);
  const c = canvas(); announce(c, 1000, 600, 0, { fg: '#fff', still: true });
  const said = c.out.join(' | ');
  assert.match(said, /Knocked down/); assert.match(said, /Pistol shots: 100% of the damage/); assert.match(said, /line of sight/);
  assert.doesNotMatch(said, /tidying/);
  const src = readFileSync(new URL('../src/ui/notices.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.slice(src.indexOf('export function announce'), src.indexOf('const win = G.won')), /tally\(|G\.strikes/, 'no three-mark tally');
  p.ko = 0; p.hp = p.maxHp; quiet();
});

test('knocked out and sent home, those she woke hide in the nearest doorway and wait; they are not put back', () => {
  const a = walker(); a.argued = true; a.shown = true; const doubt = a.doubt;
  const u = usherAt(a, -20); hooks.onHit(u, a);                 // even one in a Watcher's grip
  G.stage = 4; p.ko = 0; p.koStand = false; G.stand = null;
  G.on.playerKO(u); G.on.respawn();
  assert.ok(a.dazed && a.awake, 'still awake');
  assert.equal(a.doubt, doubt); assert.ok(a.argued && a.shown, 'what she argued and showed them stands');
  assert.equal(a.hidden, pe.ESC.hide); assert.ok(a.stay && !a.grab, 'hidden, out of the grip');
  const door = world.buildings.reduce((b, x) => dist(x.door, a) < dist(b.door, a) ? x : b).door;
  assert.ok(dist(a, door) < 1, 'at a doorway');
  assert.ok(!G.ushers.some(w => w.target === a && !w.leaving), 'nobody is after them');
  assert.ok(G.feed.some(f => /hiding in a doorway, waiting for you/.test(f.text || f)), 'the feed says so');
  // Any other trip back (a Drone, her body giving out) still puts them back.
  G.on.takenBack('test');
  assert.ok(!a.dazed, 'a trip back that is not a knockout');
  quiet();
});

test('in a defence the grip waits while she is down', () => {
  const a = walker(); a.steady = false;
  G.stand = { id: 'wH', who: a, phase: 'wave', t: 0, n: 1, spawned: 1, plain: true };
  const u = usherAt(a, -20); u.wave = 'wH'; hooks.onHit(u, a);
  p.ko = 0; G.on.playerKO(u);
  assert.ok(p.koStand && p.ko > 0);
  for (let i = 0; i < 30 * (pe.ESC.grab + 1); i++) pe.updateStand(1 / 30);
  assert.ok(a.grab && a.grab.t < 0.01 && a.dazed, 'not a moment of the grip passed');
  p.ko = 0; p.koStand = false;
  for (let i = 0; i < 30 * (pe.ESC.grab + 0.2); i++) pe.updateStand(1 / 30);
  assert.ok(!a.dazed, 'up and leaving it alone, the grip finishes');
  p.hp = p.maxHp; quiet();
});

function wardenFight() {
  quiet(); put(p, open); p.hp = p.maxHp; p.ko = 0;
  G.stage = 5; G.realm = 'sim'; G.arc.keeper = 0;
  for (const r of G.residents) if (!r.awake && !r.kin && !r.authored) r.away = false;
  const K = ag.spawnKeeper(); K.host = null; K.spawnT = 0; K.x = p.x + 60; K.y = p.y;
  ARC.keeperArrives(K);
  // Sleepers about for Lethe to wear.
  plain().slice(0, 4).forEach((r, i) => put(r, { x: p.x + 120 * Math.cos(i), y: p.y + 120 * Math.sin(i) }));
  return K;
}
test('at half health Lethe sends one Watcher, not two, and holds it while she is below 40', () => {
  const K = wardenFight();
  assert.equal(ARC.AT50_SEND, 1); assert.equal(ARC.AT50_HOLD, 40);
  p.hp = 30; K.hp = K.maxHp * 0.5;
  const n0 = G.ushers.length;
  ARC.updateArc(1 / 30);
  assert.equal(G.arc.keeper, 2); assert.equal(G.ushers.length, n0, 'held back while she is low');
  for (let i = 0; i < 30; i++) ARC.updateArc(1 / 30);
  assert.equal(G.ushers.length, n0);
  p.hp = 41; ARC.updateArc(1 / 30);
  assert.equal(G.ushers.length, n0 + 1, 'one, once she is above 40');
  for (let i = 0; i < 30; i++) ARC.updateArc(1 / 30);
  assert.equal(G.ushers.length, n0 + 1, 'and only one');
  G.registrar = null; K.alive = false; G.ents = G.ents.filter(e => e !== K); G.stage = 4; quiet();
});

test('a save in the Warden fight keeps its health; a reload does not hand it back full', () => {
  const K = wardenFight();
  K.hp = Math.round(K.maxHp * 0.42);
  const s = CP.capture();
  assert.equal(s.wh, 0.42);
  const back = CP.clean(JSON.parse(JSON.stringify(s)));
  assert.equal(back.wh, 0.42);
  assert.equal(CP.clean({ ...JSON.parse(JSON.stringify(s)), stage: 4 }).wh, undefined, 'only in the Warden step');
  assert.equal(CP.clean({ ...JSON.parse(JSON.stringify(s)), wh: 'x' }).wh, undefined, 'junk is dropped');
  K.hp = K.maxHp; G.arc.keeper = 1;
  ST.wardenHealth(back.wh);
  assert.equal(K.hp, Math.round(K.maxHp * 0.42));
  assert.equal(G.arc.keeper, 2, 'past half'); assert.equal(G.arc.owed, 1, 'its one Watcher still owed');
  K.hp = K.maxHp; assert.equal(CP.capture().wh, undefined, 'unhurt: nothing written');
  G.registrar = null; K.alive = false; G.ents = G.ents.filter(e => e !== K); G.stage = 4; G.arc.keeper = 0; G.arc.owed = 0; quiet();
});

// ---- the review of Batch H stream B ----
const CB2 = await import(S + 'combat.js');
function herBlow(u, kind) {
  p.atk = { phase: 'idle', t: 0, total: 1, kind: null }; p.stun = 0; p.iframes = 0;
  p.facing = Math.atan2(u.y - p.y, u.x - p.x);
  CB2.startAttack(p, kind, p.facing); CB2.updateAttack(p, CB2.ATK[kind].wind + 1e-6);
}
test('a Watcher gripping someone lets go at the first blow that lands, braced or not, jab or kick', () => {
  for (const kind of ['jab', 'round']) {
    for (const poise of [0, 2, 5]) {
      const a = walker(); a.steady = false;
      const u = usherAt(a, -20); hooks.onHit(u, a);
      assert.ok(a.grab && u.grabbing, 'held');
      u.poise = poise; u.poiseT = 1.4; u.atk = { phase: 'windup', t: 0.3, total: 0.55, kind: 'usher', firm: true };
      put(p, { x: u.x - 24, y: u.y });
      const hp = u.hp; herBlow(u, kind);
      assert.ok(u.hp < hp, 'the blow lands');
      assert.ok(!a.grab, `${kind} at poise ${poise} frees them`);
      quiet();
    }
  }
});

test('knocked out outside a defence, the stand ends: no wave comes for someone hidden', () => {
  const a = walker(); a.steady = false;
  G.stand = { id: 'wK', who: a, phase: 'wave', t: 0, n: 2, spawned: 1, plain: false };
  const u = usherAt(a, -20); u.wave = 'wK'; u.target = a;
  pe.hideOnKO();
  assert.equal(G.stand, null, 'the stand is over');
  assert.ok(u.leaving, 'its Watcher goes');
  quiet();
});

test('the second act: the first wave of two brings the Caller, the Bulwark waits for the next', () => {
  const freed = G.freed; G.freed = [{}, {}, {}]; G.act = 2; G.bigWaves2 = 0; G.stage = 4;
  const ks = [];
  for (let i = 0; i < 2; i++) {
    const a = walker(); a.steady = false;
    assert.ok(a.dazed, 'woken and dazed');
    pe.beginStand(a); ks.push(G.stand && [G.stand.n, G.stand.k]);
    quiet();
  }
  assert.deepEqual(ks, [[2, 0], [2, 1]]);
  assert.equal(pe.bulwarkFirst(2, 2, 0, ks[0][1]), false); assert.equal(pe.bulwarkFirst(2, 2, 0, ks[1][1]), true);
  G.act = 1; G.bigWaves2 = 0; G.freed = freed;
});

test('reloaded under three quarters, the Warden does not say its three-quarter lines again', () => {
  const K = wardenFight();
  G.arc.k75 = false;
  ST.wardenHealth(0.6);
  assert.equal(G.arc.k75, true);
  G.arc.k75 = false; ST.wardenHealth(0.9);
  assert.equal(G.arc.k75, false, 'above it, they are still to come');
  G.registrar = null; K.alive = false; G.ents = G.ents.filter(e => e !== K); G.stage = 4; G.arc.keeper = 0; G.arc.owed = 0; quiet();
});

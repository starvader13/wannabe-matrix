// Batch E2 (story side): a calm gap after a fight before any set piece, one "no target" wording for MASK / DOOR OUT,
// the street's small news kept out of the Hall, and a NO OFFER mark long enough to read.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { endFrame } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const story = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const H = await import(S + 'weft_host.js');
const grip = await import(S + 'grip.js');
const arc = await import(S + 'arc.js');
const tk = await import(S + 'tick.js');
const pe = await import(S + 'persuade.js');
const street = await import(S + 'street.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); story.initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; H.startLoom(); H.updateOperator(0.01);
const p = G.player;

const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const plain = () => G.residents.filter(r => !r.bot && !r.kin && !r.friend && !r.authored);
function sleeper(i, doubt = 0) {
  const r = plain()[i];
  Object.assign(r, { away: false, awake: false, dazed: false, steady: false, stun: 0, lag: 0, doubt, cracked: false, inStep: null, steered: 0, out: false, alive: true, grab: null });
  r.act = { type: 'idle', t: 99 }; M.mindOf(r); return r;
}
function reset() {
  G.stage = 4; G.stand = null; G.beat = null; G.heat.clear(); G.scramble = 0; G.hold = 0; G.realm = 'sim'; G.dialog = null; G.registrar = null; G.control = 'wren';
  Object.assign(p, { away: false, roof: false, ko: 0, hp: p.maxHp, channel: null });
  for (const u of G.ushers) { if (u.host) u.host.away = false; u.alive = false; }
  G.ushers = []; G.ents = G.ents.filter(e => e.alive);
  for (const r of G.residents) { r.inStep = null; r.away = false; if (r.dazed) { r.dazed = false; r.awake = false; } }
  M.forgetAll(); grip.initGrip(); tk.initTick(); arc.initArc(); G.op.slack = 100; G.op.down = 0; G.op.auto = true;
}
const plaza = { x: world.plaza.x, y: world.plaza.y + 60 };

/* ---------- E1: the wake defence and the seam run never together ---------- */
const HK = await import(S + 'hacks.js');
const { streetFeed } = await import(S + 'state.js');

/* ---------- 1: a calm gap after a fight before any set piece ---------- */

test('E2-1: after a failed defence no set piece starts while a Watcher still hunts Iris, nor for a few seconds after', () => {
  reset(); put(p, plaza);
  G.arc.queue.push('run'); G.arc.wait = 0;
  // Two Watchers left over from the defence, still after her.
  const us = [0, 1].map(i => { const u = ag.spawnGuard(p); u.spawnT = 0; u.x = p.x + 60 + i * 20; u.y = p.y; return u; });
  assert.ok(us.every(u => u.target === p));
  for (let i = 0; i < 30 * 20; i++) arc.updateArc(1 / 30);
  assert.equal(G.beat, null, 'no seam run while they chase her');
  for (const u of us) u.leaving = true;
  for (let i = 0; i < 30 * 3; i++) arc.updateArc(1 / 30);
  assert.equal(G.beat, null, 'nor in the first seconds of calm');
  for (let i = 0; i < 30 * (arc.CALM_GAP + 0.5); i++) arc.updateArc(1 / 30);
  assert.ok(G.beat && G.beat.kind === 'run', 'then it starts');
  G.beat = null;
});

test('E2-1: a Watcher still stepping out (not yet live) counts; one after someone else does not', () => {
  reset(); put(p, plaza);
  const u = ag.spawnGuard(p);
  assert.ok(u.spawnT > 0); assert.equal(arc.hunted(p), true);
  u.target = plain()[0]; assert.equal(arc.hunted(p), false);
  u.target = p; u.leaving = true; assert.equal(arc.hunted(p), false);
});

/* ---------- 2: one "no target" wording ---------- */

test('E2-2: her 5 and 6 with nobody walking out say NO TARGET, as Max\'s feed does', () => {
  reset(); put(p, plaza);
  G.story.metArgus = true; HK.initHacks(); G.op.slack = 100; G.feed.length = 0;
  for (const r of G.residents) { if (r.dazed) r.dazed = false; r.steady = false; }
  for (const n of [5, 6]) {
    const ask = tk.askMax(n);
    const row = HK.hackRows().find(r => r.n === n);
    assert.equal(row.state, 'notarget');
    assert.equal(ask.no, `${HK.NO_TARGET} · ${row.why}`, 'her refusal is his feed\'s words');
    const line = G.feed.map(f => f.text).find(t => t.startsWith(n + ' '));
    assert.equal(line, `${n} ${ask.label} · ${HK.NO_TARGET} · ${row.why}.`);
    assert.doesNotMatch(line, /nothing in reach/);
  }
  G.story.metArgus = false;
});

/* ---------- 5: no street news in the Hall ---------- */

test('E2-5: the street\'s small news is dropped while Iris is in the Hall, and heard again on the street', () => {
  reset(); G.feed.length = 0;
  G.realm = 'real'; G.control = 'wren';
  assert.equal(streetFeed('Bas swung at Amara mid-argument.', 'warn'), false);
  assert.equal(G.feed.length, 0, 'not in the Hall');
  G.control = 'tick'; G.watch = null;
  assert.equal(streetFeed('Bas swung at Amara mid-argument.', 'warn'), false, 'Max stood up in the Hall: not watching the street (QA d2e2)');
  G.watch = { x: 0, y: 0 }; G.banner = null; G.t += 21; for (const r of G.residents) r.follow = false;
  assert.equal(streetFeed('Bas swung at Amara mid-argument.', 'warn'), true, 'Max at the console watches the street');
  G.feed.length = 0; G.control = 'wren'; G.realm = 'sim'; G.watch = null;
  G.t += 21;                                  // (one row of the street's news in 20 seconds: Batch H)
  assert.equal(streetFeed('Bas swung at Amara mid-argument.', 'warn'), true);
  assert.equal(G.feed.length, 1);
});

test('E2-5: the row, the theft and a passer-by\'s remark go through the street feed', async () => {
  const fs = await import('node:fs');
  const a = fs.readFileSync(new URL('../src/agents.js', import.meta.url), 'utf8'), s = fs.readFileSync(new URL('../src/street.js', import.meta.url), 'utf8');
  for (const re of [/streetFeed\(`\$\{a\.name\} swung at/, /streetFeed\(`\$\{a\.name\} and \$\{o\.name\} had a row/, /streetFeed\(`\$\{a\.name\} stole/, /streetFeed\(`\$\{a\.name\} lifted/]) assert.match(a, re);
  assert.match(s, /streetFeed\(`\$\{a\.name\}: "\$\{text\}"`\)/);
});

/* ---------- 6: NO OFFER long enough to read ---------- */

test('E2-6: NO OFFER stays about 1.4 s', () => {
  reset(); G.floaters.length = 0; G.tick.offer = null;
  assert.ok(tk.NO_OFFER_LIFE >= 1.3 && tk.NO_OFFER_LIFE <= 1.5);
});

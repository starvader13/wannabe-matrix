// Batch I, stream iLows (run9/briefs/batchI-plan.md): the logic lows.
// 1. After a long replay she was put back onto a spot a car had since moved onto: now the nearest spot clear of cars.
// 2. The story's objective stood over practice: a replay or a Trial shows its own goal, and the story's is back after.
// 3. A RANK banner came up during Control's count (EVERYONE STOPS) as soon as that banner's time was up: it now waits
//    out the set piece.
// 4. The informer's news was told twice (Max in the City, then the Hall in full): the Hall now says Max told her.
// 5. Y with no offer said nothing in the Hall (and nothing readable while Max was already talking): now a quiet line.
// 6. Quiet Yard lesson fights walked out into the roads: the yard Watcher steps round to the yard side of her.
// 7, 8 were done in Batch B (tests/batchB-follow.test.mjs); 7 is measured again here on the walk out.
// Each of 1-6 fails on 7c89b52.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 5;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const { pressed, keys, endFrame } = await import(S + 'input.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const HK = await import(S + 'hacks.js');
const TK = await import(S + 'tick.js');
const TF = await import(S + 'traffic.js');
const LN = await import(S + 'lessons.js');
const MA = await import(S + 'mastery.js');
const BN = await import(S + 'banners.js');
const CP = await import(S + 'camp.js');
const C = await import(S + 'script/camp.js');
const { TRIAL_LINES } = await import(S + 'script/mastery.js');
const { goalText } = await import(S + 'ui/instruments.js');
const { lessonCard, cardSays } = await import(S + 'ui/lesson.js');
const { tickFade } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { Nm } = await import(S + 'names.js');
const { LS } = LN, { MS } = MA;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(12); initHall(); HK.initHacks(); TK.initTick(); TF.initTraffic(0);
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null, rank: 4 });
G.op.unlocked = true; G.op.auto = true;
const ALL = ['shoulder', 'gap', 'answer', 'walls', 'focus', 'voice', 'chair', 'air', 'traffic', 'hand'];
const STORY = 'Convince someone, wake them, defend them, and walk them to the clock tower';
function fresh() {
  LN.initLessons(); MA.initMastery(); LS.on = true; LS.mode = 'teach';
  for (const id of ALL) LS.done[id] = 2;
  for (const u of G.ushers) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  G.ushers.length = 0; G.heat.clear(); G.freed = []; G.goal = 6; G.op.slack = 100; G.watch = null; G.feed.length = 0;
  Object.assign(G, { stage: 4, realm: 'sim', dialog: null, fade: null, stand: null, beat: null, registrar: null, banner: null, nope: null, objective: STORY, is3d: false });
  Object.assign(p, { x: home.door.x, y: home.door.y + 6, ko: 0, koStand: false, roof: false, vault: null, dodge: null, landing: null, focusOn: false, away: false });
  TF.cars.length = 0; BN.resetBanners();
}
const tick = secs => { for (let t = 0; t < secs; t += 0.1) { G.t += 0.1; tickFade(0.1); HK.updateHacks(0.1); MA.updateMastery(0.1); } };
const throughFade = () => { for (let i = 0; i < 40 && G.fade; i++) { G.t += 0.1; tickFade(0.1); MA.updateMastery(0.1); } };
const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const card = () => lessonCard(ctx, 1280, 720, 60, { touch: false, still: true });
const g = () => world.girth(p);

/* ---------- 1. put back clear of cars ---------- */

// A road tile with pavement beside it (tile centres).
function kerb() {
  const { T, W, H, ROAD, PAVE, tileAt } = world;
  for (let y = 20; y < H - 2; y++) for (let x = 20; x < W - 2; x++) {
    if (tileAt(x, y) === ROAD && tileAt(x, y + 1) === ROAD && tileAt(x, y - 1) === PAVE && tileAt(x - 1, y) === ROAD && tileAt(x + 1, y) === ROAD) return { road: { x: (x + 0.5) * T, y: (y + 0.5) * T }, pave: { x: (x + 0.5) * T, y: (y - 0.5) * T } };
  }
  return null;
}
const parkOn = at => TF.cars.push({ id: 'ilows', kind: 'car_van', x: at.x, y: at.y, len: 3.3 * world.T, wid: 1.45 * world.T, dx: 1, dy: 0, v: 0, stopT: 0 });

test('1. a long replay over, she is put back beside the car that has stopped where she stood, not inside it', () => {
  fresh(); G.is3d = true;
  const k = kerb(); assert.ok(k, 'a kerb');
  p.x = k.road.x; p.y = k.road.y;                       // she opens the LESSONS page standing out in the road
  assert.ok(MA.startReplay('gap'), MA.replayWhyNot('gap'));
  throughFade();
  assert.equal(MS.run.phase, 'on');
  parkOn(k.road);                                      // the lights changed while she practised: a van stands there now
  assert.ok(TF.carOver(k.road.x, k.road.y, g()), 'the spot she left is inside the van');
  MA.leaveRun(); throughFade(); tick(0.3);
  assert.ok(!MS.run, 'the run is over');
  assert.ok(!TF.carOver(p.x, p.y, g()), `put back clear of the van (at ${p.x.toFixed(0)},${p.y.toFixed(0)})`);
  assert.ok(world.walkPx(p.x, p.y), 'somewhere she can stand');
  const d = Math.hypot(p.x - k.road.x, p.y - k.road.y);
  assert.ok(d < 200, `close to where she stood (${d.toFixed(0)} px)`);
  const tile = world.tileAt(Math.floor(p.x / world.T), Math.floor(p.y / world.T));
  assert.notEqual(tile, world.ROAD, 'on the pavement beside it, not further out in the road');
});

test('1. with nothing on her spot (or on a roof) she is put back exactly where she stood', () => {
  fresh(); G.is3d = true;
  const k = kerb();
  assert.deepEqual(MA.clearSpot(k.road), k.road, 'no car: the same spot');
  parkOn(k.road);
  assert.deepEqual(MA.clearSpot(k.road, true), k.road, 'on a roof: the same spot');
  const at = MA.clearSpot(k.road);
  assert.ok(!TF.carOver(at.x, at.y, g()) && world.walkPx(at.x, at.y));
  G.is3d = false;
  assert.deepEqual(MA.clearSpot(k.road), k.road, 'the flat view has no cars');
  TF.cars.length = 0;
});

/* ---------- 2. the practice's own objective ---------- */

test('2. a replay shows its own goal in place of the story\'s, the card is not said twice, and the story\'s is back after', () => {
  fresh();
  assert.equal(goalText(), STORY);
  assert.ok(MA.startReplay('gap'), MA.replayWhyNot('gap'));
  assert.equal(goalText(), '', 'nothing during the fade in');
  throughFade(); card();
  const s = LN.cardState();
  assert.ok(s && s.goal, 'the replay\'s card is up');
  assert.notEqual(goalText(), STORY, 'not the story\'s objective over practice');
  assert.equal(goalText(), s.items ? (s.items.find(i => !i.done) || s.items[s.items.length - 1]).text : s.goal, 'the replay\'s own goal');
  assert.equal(cardSays(), goalText(), 'the card says it: the objective row keeps quiet (src/ui/instruments.js)');
  assert.equal(G.objective, STORY, 'the story\'s objective itself is untouched');
  MA.leaveRun(); throughFade(); tick(0.3);
  assert.equal(goalText(), STORY, 'back after the run');
});

test('2. a Trial shows the Trial\'s goal (said once, by its card); a Bet keeps the story\'s objective', () => {
  fresh();
  assert.ok(MA.startTrial('focus'), MA.trialWhyNot('focus'));
  throughFade(); card();
  const goal = TRIAL_LINES.between.goal[0];
  assert.equal(goalText(), goal);
  assert.equal(cardSays(), goal, 'the Trial card marks it as said');
  MA.leaveRun(); throughFade(); tick(0.3);
  assert.equal(goalText(), STORY);
  fresh();
  assert.ok(MA.startTrial('voice'), MA.trialWhyNot('voice'));
  assert.ok(MS.bet, 'a Bet armed');
  assert.equal(goalText(), STORY, 'a Bet is the real street: its objective stands');
  MA.leaveRun();
});

/* ---------- 3. a rank waits out the count ---------- */

test('3. a RANK banner asked for during the count waits until the count is over', () => {
  fresh(); G.t = 1000;
  G.beat = { kind: 'count', left: 24 };
  BN.banner({ kicker: 'CONTROL TAKES A COUNT', title: 'EVERYONE STOPS', text: 'x' }, 'urgent');
  BN.banner({ title: 'NEW RANK', text: 'y', kicker: 'RANK   /   2 OF 6' }, 'teach');
  const seen = new Set();
  for (let i = 0; i < 23 * 30; i++) { G.t += 1 / 30; BN.updateBanners(); if (G.banner && G.t - G.banner.t0 < BN.BANNER_LIFE) seen.add(G.banner.title); }
  assert.ok(!seen.has('NEW RANK'), 'not over the count');
  assert.equal(BN.bannersWaiting(), 1, 'still waiting its turn');
  G.beat = null;
  BN.updateBanners();
  assert.equal(G.banner.title, 'NEW RANK', 'up as soon as the count is over');
  // News (how a rescue went) is not held back by the count.
  fresh(); G.t = 2000; G.beat = { kind: 'count', left: 24 };
  BN.banner({ title: 'ANOUK IS AWAKE', text: 'z' }, 'news');
  assert.equal(G.banner.title, 'ANOUK IS AWAKE');
  G.beat = null;
});

/* ---------- 4. the informer, told once ---------- */

const settleHall = c => { G.realm = 'real'; G.control = 'wren'; CP.tick(c, 0.01); };      // (in the Hall, nothing else on)
test('4. Max passed the informer news on in the City: in the Hall he says so instead of telling it all again', () => {
  fresh();
  const rs = G.residents.filter(r => !r.bot && !r.kin).slice(0, 3);
  CP.initCamp();
  for (const r of rs) CP.addMember(r, { quiet: true });
  const c = G.camp, m = c.members[0];
  assert.ok(m, 'a camp member');
  c.cool.inform = c.day; c.held.push({ k: 'inform', id: m.id });
  const n = CP.campNews(c).find(x => x[0].startsWith('inform:'));
  assert.ok(n, 'there is informer news to pass on');
  assert.equal(n[0], 'inform:' + m.id, 'kept by who it is about, not the day he says it');
  (c.relayed || (c.relayed = new Set())).add(n[0]);        // he said it in the City
  G.feed.length = 0;
  settleHall(c);
  const lines = G.feed.map(f => f.text);
  assert.ok(lines.includes(C.INFORMER.heard), `the Hall says Max told her: ${JSON.stringify(lines)}`);
  assert.ok(!lines.includes(C.INFORMER.told), 'not the whole news again');
  assert.ok(m.told, 'the consequence still happens');
});
test('4. never told in the City (or a save keyed by the day before he said it): the Hall gives the news in full, or knows', () => {
  fresh();
  CP.initCamp();
  for (const r of G.residents.filter(r => !r.bot && !r.kin).slice(0, 3)) CP.addMember(r, { quiet: true });
  const c = G.camp, m = c.members[1];
  c.cool.inform = c.day; c.held.push({ k: 'inform', id: m.id }); c.relayed = new Set();
  G.feed.length = 0; settleHall(c);
  assert.ok(G.feed.some(f => f.text === C.INFORMER.told), 'told in full');
  const m2 = c.members[2];
  c.cool.inform = c.day; c.held.push({ k: 'inform', id: m2.id }); c.relayed = new Set(['inform:' + c.day]);
  G.feed.length = 0; settleHall(c);
  assert.ok(G.feed.some(f => f.text === C.INFORMER.heard), 'an older save\'s day key counts');
  assert.ok(/Max|told you/i.test(C.INFORMER.heard) && C.INFORMER.heard.startsWith(Nm.max + ':'), 'in Max\'s voice, saying he told her');
});

/* ---------- 5. Y with nothing on offer ---------- */

const yKey = () => { pressed.add('KeyY'); TK.updateTick(1 / 60); endFrame(); };
// Into the Hall the way the game goes there: the fade's middle calls swap('real') (src/story.js), which has her City body away.
function intoHall() { G.fade = { t: 0, dur: 1.2, to: 'real', done: false }; for (let i = 0; i < 20 && G.fade; i++) tickFade(0.1); }
function backToCity() { G.fade = { t: 0, dur: 1.2, to: 'sim', done: false }; for (let i = 0; i < 20 && G.fade; i++) tickFade(0.1); }
test('5. Y with no offer in the Hall (through the real swap): Max, in the room, says so quietly; no mark over her City body', () => {
  fresh(); G.t += 10; G.floaters = [];
  intoHall();
  assert.equal(G.realm, 'real'); assert.ok(p.away, 'swap() has her City body away');
  yKey();
  assert.ok(G.nope && G.nope.text === TK.NOTHING_HALL, `his word in the Hall: ${G.nope && G.nope.text}`);
  assert.ok(TK.NOTHING_HALL.startsWith(Nm.max + ':'), 'in his own voice');
  assert.ok(!G.floaters.some(f => f.key === 'nooffer'), 'no NO OFFER over a body that is not on screen');
  // Playing Max (his console in the Hall): Y is quiet.
  G.nope = null; G.control = 'tick';
  yKey();
  assert.ok(!G.nope, 'nothing while she plays Max');
  G.control = 'wren';
  backToCity(); assert.equal(G.realm, 'sim'); assert.ok(!p.away);
});

test('5. Y with no offer in the City: his own line once; a second Y while it is up is only the mark; an urgent line of his stays', () => {
  fresh(); G.t += 30; G.tickLine = null; G.tick.offer = null; G.floaters = [];
  yKey();
  assert.ok(G.tickLine && /Nothing worth/.test(G.tickLine.text), 'Max answers');
  assert.ok(!G.nope, 'not said twice');
  G.t += 1; G.floaters = [];
  yKey();
  assert.ok(/Nothing worth/.test(G.tickLine.text) && !G.nope, 'his "nothing" still up: no quiet "nothing" under it');
  assert.ok(G.floaters.some(f => f.key === 'nooffer'), 'the mark again, so the press is seen');
  // An urgent line of his (a call over a defence) is up: it is not overwritten.
  G.t += 10;
  assert.ok(TK.tickSay('Seen again. It is going to send someone.', { dur: 3.5, urgent: true }));
  const urgent = G.tickLine;
  yKey();
  assert.equal(G.tickLine, urgent, 'the urgent line stays');
  assert.ok(G.nope && G.nope.text === TK.NOTHING_NOW, 'the "nothing" said quietly under the objective instead');
  // Before Max is known, Y is no key at all.
  fresh(); G.op.unlocked = false; G.nope = null;
  yKey();
  assert.ok(!G.nope, 'nothing before Max');
  G.op.unlocked = true; G.tickLine = null;
});

/* ---------- 1 (review). put back clear of people and furniture too ---------- */

test('1. put back clear of a car, she does not land on someone standing there, nor half inside a wall', () => {
  fresh(); G.is3d = true;
  const k = kerb();
  parkOn(k.road);
  const first = MA.clearSpot(k.road);
  const r = G.residents.find(x => x.alive !== false && !x.away);
  const was = { x: r.x, y: r.y };
  r.x = first.x; r.y = first.y;                       // someone standing on the spot it chose
  const at = MA.clearSpot(k.road);
  assert.ok(Math.hypot(at.x - r.x, at.y - r.y) >= world.girth(p) + world.girth(r), 'not on top of them');
  assert.ok(world.openAt(at.x, at.y, world.girth(p)), 'room for her whole body there');
  r.x = was.x; r.y = was.y; TF.cars.length = 0;
});

test('1. someone who wandered onto where she stood: she goes back there exactly, and they step clear of her', () => {
  fresh(); G.is3d = true; TF.cars.length = 0;
  const k = kerb(), spot = k.pave || k.road;
  const r = G.residents.find(x => x.alive !== false && !x.away);
  const was = { x: r.x, y: r.y };
  r.x = spot.x + 5; r.y = spot.y + 3;                 // strolled onto her spot during the run
  assert.deepEqual(MA.clearSpot(spot), spot, 'where she stood, not a step off');
  MA.stepAside(spot);
  assert.ok(Math.hypot(r.x - spot.x, r.y - spot.y) >= world.girth(p) + world.girth(r), 'they are clear of her');
  assert.ok(world.openAt(r.x, r.y, world.girth(r)), 'and standing somewhere open');
  r.x = was.x; r.y = was.y;
});

/* ---------- 6. the Quiet Yard keeps its fight ---------- */

test('6. off the yard, the yard Watcher steps round to the yard side of her before its next blow', () => {
  fresh();
  const yard = LN.quietYard();
  if (yard.fallback) return;
  const me = { x: yard.x + 120, y: yard.y };
  if (!world.walkPx(me.x, me.y)) return;
  p.x = me.x; p.y = me.y;
  const u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.yard = { x: yard.x, y: yard.y }; u.spawnT = 0;
  u.x = me.x + 40; u.y = me.y; u.cool = 0; u.hold = 0; u.hunt = null;          // on the road side of her
  assert.ok(ag.leashTo(u, p) != null, 'she is off the yard');
  let blowFrom = null;
  for (let i = 0; i < 120 && !blowFrom; i++) { G.t += 1 / 30; ag.updateGuard(u, 1 / 30); p.x = me.x; p.y = me.y; if (u.atk.phase === 'windup') blowFrom = { x: u.x, y: u.y }; }
  assert.ok(blowFrom, 'it still swings');
  const here = Math.atan2(blowFrom.y - p.y, blowFrom.x - p.x), want = Math.atan2(yard.y - p.y, yard.x - p.x);
  const off = Math.abs(Math.atan2(Math.sin(here - want), Math.cos(here - want)));
  assert.ok(off < 0.8, `its blow comes from the yard side of her (off by ${off.toFixed(2)} rad)`);
  // On the yard: no leash.
  p.x = yard.x; p.y = yard.y;
  assert.equal(ag.leashTo(u, p), null);
  u.alive = false; G.ushers.length = 0;
});

test('6. a fought-out minute in the yard stays near it (the fight used to walk out across the roads)', () => {
  fresh();
  const yard = LN.quietYard();
  if (yard.fallback) return;
  p.x = yard.x; p.y = yard.y;
  let u = null;
  const spawn = () => { u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.yard = { x: yard.x, y: yard.y }; u.hp = u.maxHp = 9999; u.spawnT = 0; u.x = p.x + 60; u.y = p.y; };
  spawn();
  let sum = 0, n = 0, last = -9, hold = 0, hx = 0, hy = 0;
  const steer = (dx, dy) => { keys.clear(); if (dx > 0.38) keys.add('KeyD'); else if (dx < -0.38) keys.add('KeyA'); if (dy > 0.38) keys.add('KeyS'); else if (dy < -0.38) keys.add('KeyW'); };
  for (let i = 0; i < 60 * 30; i++) {
    G.t += 1 / 30;
    if (!u.alive || u.leaving) spawn();
    const d = Math.hypot(u.x - p.x, u.y - p.y) || 1, ax = (u.x - p.x) / d, ay = (u.y - p.y) / d;
    if (hold > 0) { hold--; steer(hx, hy); }
    else if (u.atk.phase === 'windup' && d < 110 && u.atk.t > 0.25 && G.t - last > 0.7) { const s = i % 4 < 2 ? 1 : -1; [hx, hy] = i % 3 ? [-ay * s, ax * s] : [-ax, -ay]; steer(hx, hy); pressed.add('Space'); hold = 6; last = G.t; }
    else if (d > 46) steer(ax, ay);
    else { keys.clear(); if (i % 6 === 0) pressed.add('KeyJ'); }
    updatePlayer(1 / 30); physics(p, 1 / 30);
    for (const w of G.ushers) { ag.updateGuard(w, 1 / 30); physics(w, 1 / 30); }
    G.ushers = G.ushers.filter(w => w.alive); G.ents = G.ents.filter(e => e.alive); G.floaters = []; G.fx = [];
    p.hp = p.maxHp; p.ko = 0;
    endFrame();
    sum += Math.hypot(p.x - yard.x, p.y - yard.y); n++;
  }
  keys.clear();
  const mean = sum / n;
  assert.ok(mean < 200, `on average ${mean.toFixed(0)} px from the yard (it was over 400)`);
  for (const w of G.ushers) w.alive = false; G.ushers.length = 0;
});

/* ---------- 6 (review). the leash lets go; three Watchers share the yard side ---------- */

const F = await import(S + 'mind/fight.js');
// A pavement tile with a wall on its west side and room to the east.
function byWall() {
  const { T, W, H, BUILD, tileAt } = world;
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 6; x++) {
    const c = { x: (x + 0.5) * T, y: (y + 0.5) * T };
    if (tileAt(x - 1, y) === BUILD && tileAt(x - 1, y - 1) === BUILD && tileAt(x - 1, y + 1) === BUILD && [0, 1, 2, 3].every(i => world.openAt(c.x + i * T, c.y, 12)) && world.openAt(c.x, c.y - T, 12) && world.openAt(c.x, c.y + T, 12)) return c;
  }
  return null;
}
test('6. a yard behind a wall (no room on the yard side of her): the Watcher gives up the leash and swings', () => {
  fresh();
  const at = byWall(); assert.ok(at, 'a wall');
  p.x = at.x; p.y = at.y;
  const u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.spawnT = 0; u.cool = 0; u.hold = 0; u.hunt = null;
  u.yard = { x: at.x - 400, y: at.y };                 // the yard is on the far side of the building
  u.x = at.x + 40; u.y = at.y;
  let swung = 0;
  for (let i = 0; i < 4 * 30 && !swung; i++) { G.t += 1 / 30; ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); p.x = at.x; p.y = at.y; if (u.atk.phase === 'windup') swung = G.t; }
  assert.ok(swung, 'it swings within 4 s instead of sliding along the wall');
  u.alive = false; G.ushers.length = 0;
});
test('6. far off (over 190 px) the leash is off: it chases her the ordinary way', () => {
  fresh();
  const yard = LN.quietYard(); if (yard.fallback) return;
  p.x = yard.x + 120; p.y = yard.y;
  if (!world.walkPx(p.x, p.y)) return;
  const u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.yard = { x: yard.x, y: yard.y }; u.spawnT = 0; u.hold = 0;
  u.x = p.x + 260; u.y = p.y;
  F.FIGHT.log = {};
  for (let i = 0; i < 10; i++) { G.t += 1 / 30; ag.updateGuard(u, 1 / 30); p.x = yard.x + 120; p.y = yard.y; }
  assert.ok(!F.FIGHT.log.leashed, 'no leash at that range');
  F.FIGHT.log = null; u.alive = false; G.ushers.length = 0;
});
test('6. a Trial of three yard Watchers: each takes its turn (none is crowded out of the yard side)', () => {
  fresh();
  const yard = LN.quietYard(); if (yard.fallback) return;
  const me = { x: yard.x + 120, y: yard.y };
  if (!world.walkPx(me.x, me.y)) return;
  p.x = me.x; p.y = me.y;
  const us = [0, 1, 2].map(i => { const u = LN.lessonGuard(ag.spawnGuard(p, { quiet: true })); u.yard = { x: yard.x, y: yard.y }; u.spawnT = 0; u.hp = u.maxHp = 9999; u.x = me.x + 50 * Math.cos(i * 2); u.y = me.y + 50 * Math.sin(i * 2); return u; });
  const blows = new Map(us.map(u => [u, 0])), was = new Map();
  for (let i = 0; i < 30 * 30; i++) {
    G.t += 1 / 30;
    for (const u of us) { ag.updateGuard(u, 1 / 30); physics(u, 1 / 30); if (u.atk.phase === 'windup' && was.get(u) !== 'windup') blows.set(u, blows.get(u) + 1); was.set(u, u.atk.phase); }
    p.x = me.x; p.y = me.y; p.hp = p.maxHp; p.ko = 0; p.stun = 0; p.iframes = 0; p.kx = p.ky = 0;
  }
  const n = [...blows.values()];
  assert.ok(n.every(b => b >= 2), `every one of the three swings at her: ${n.join(', ')}`);
  for (const u of us) u.alive = false; G.ushers.length = 0;
});

// A long headless stretch of the City with everything on the street at once: the residents, the High crowd of
// passers-by round Iris (who walks somewhere new every 40 s) and every car. Prints one line of JSON: whether the
// traffic kept flowing, and whether anyone idled, stuck or waited too long in or at the road.
//   SEED=n [VARIANT=watchers|curfew|road] node tools/traffic_soak.mjs [minutes]       (V=1 also prints each minute's traffic)
// watchers: two Watchers come for Iris wherever she goes; curfew: Control sends a part of town home every three
// minutes, in turn; road: Iris stands out in the road (the cars stop for her: she is the one person they always will).
// zebra: Iris idle the whole run at the zebra head by the busiest junction (HEAD=n for the n-th), jostled, not held.
// zebraw: the same with two Watchers kept fighting her there the whole run (the second Chrome QA's car held 28 s).
// corner: Iris stands still at the kerb end of a zebra, by a junction's corner, four minutes at a time (the play-test's
// gridlock beside her). SOLIDS=1 lays down the 3D street's furniture (and the café's table), as in the browser, and the planner's map
// with it (src/nav.js), as src/main.js does while the loading screen is up.
// fight: a fight in a busy street every minute (Iris, two Watchers on her, half a minute; then half a minute's calm),
// in step 4, so Control reaches for bystanders too (src/agents.js reinforce). Running is no excuse here: everyone who
// flees or scatters counts in the road metrics, and it also prints how much of the street ran (scatterMin), how many
// were taken (turned), and the longest anyone hid after the street went quiet (hideAfter).
// tests/traffic-soak.test.mjs runs it for several seeds and holds it to the bar.
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const SEED = +(process.env.SEED || 1);
let seed = SEED; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, pinned, holds, apart, ATK } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const ex = await import(S + 'extras.js');
const tr = await import(S + 'traffic.js');
const q = await import(S + 'quality.js');
const { updateThings } = await import(S + 'things.js');
const cv = await import(S + 'civic.js');
const nav = await import(S + 'nav.js');
const { crowd } = await import(S + 'crowd.js');
const VARIANT = process.env.VARIANT || '';
world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 1; G.is3d = true; G.realm = 'sim'; G.control = 'wren';
q.setQuality('high'); q.setSaver('off');
// The camera's view, roughly: a frame round Iris (in the browser nobody in shot is let go or made, src/extras.js).
G.inView = (x, y) => Math.abs(x - G.player.x) < 520 && Math.abs(y - G.player.y) < 340;
tr.initTraffic();
if (process.env.SOLIDS) { world.layStreetSolids(); nav.navWarm(); ag.cafeSolids(G.cafeSeat); }
const p = G.player, dt = 1 / 30, mins = +(process.argv[2] || 15), verbose = !!process.env.V;
const { T, ROAD } = world;
if (VARIANT === 'curfew') { G.stage = 4; cv.initCivic(); }
if (process.env.STAGE) G.stage = +process.env.STAGE;          // (the story's later stages put more about)
const roads = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) if (world.tileAt(tx, ty) === ROAD && !world.crossingAt(tx, ty) && (tx % 15 >= 3) !== (ty % 13 >= 3)) roads.push([(tx + .5) * T, (ty + .5) * T]);

// src/main.js separate(), as it is there (bodies on the same level never stand inside one another).
function separate(dt) {
  const es = G.ents, aloft = e => !!(e.dodge && e.dodge.leap) || e.dropT > 0 || !!e.vault || !!e.wallRun || !!e.climb;
  for (let i = 0; i < es.length; i++) {
    const a = es[i];
    if (!a.alive || a.dying || a.spawnT > 0 || a.away || aloft(a)) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j];
      if (!b.alive || b.dying || b.spawnT > 0 || b.away || aloft(b) || !!a.roof !== !!b.roof) continue;
      const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= min) continue;
      apart(a, b, dt);
    }
  }
}
// The pavement at the kerb end of each zebra, where the corner variant has Iris stand.
const heads = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) {
  const a = world.crossingAt(tx, ty - 1) || world.crossingAt(tx, ty + 1) || world.crossingAt(tx - 1, ty) || world.crossingAt(tx + 1, ty);
  if (a && world.tileAt(tx, ty) === world.PAVE && world.roomAt((tx + .5) * T, (ty + .5) * T, 10)) heads.push([(tx + .5) * T, (ty + .5) * T]);
}
// zebra: the browser QA's gridlock. Iris idle for the whole run at the head of a zebra by the busiest junction there is
// (HEAD=n: the n-th busiest), not held there: the crowd may jostle her, and she is only put back if moved 40 px.
const busy = h => { let rd = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (world.tileAt(Math.floor(h[0] / T) + dx, Math.floor(h[1] / T) + dy) === ROAD) rd++; return rd + 6 * tr.cars.filter(c => Math.hypot(c.x - h[0], c.y - h[1]) < 500).length; };
const ZEBRA = VARIANT === 'zebra' || VARIANT === 'zebraw';
const zebraHead = !ZEBRA ? null : process.env.AT ? process.env.AT.split(',').map(Number) : [...heads].sort((a, b) => busy(b) - busy(a))[+(process.env.HEAD || 0)];
// Iris walks from one pavement spot to another every 40 s, so the crowd lives in a new part of town each time.
const pave = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) if (world.tileAt(tx, ty) === world.PAVE && world.roomAt((tx + .5) * T, (ty + .5) * T, 10)) pave.push([(tx + .5) * T, (ty + .5) * T]);
let rs = SEED * 7 + 3; const pr = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
const onRoad = e => world.tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) === ROAD;
// A fight, a run or a grab happens where it happens (src/agents.js ROAD_OK): those are not idling.
const FIGHT = VARIANT === 'fight';
const FREE = e => !(FIGHT ? ['fight', 'steal'] : ['fight', 'flee', 'steal']).includes(e.act.type);
const fx = { scatter: [], turned: 0, hideAfter: 0, hideWho: '', ep: null };
if (FIGHT) G.stage = 4;

const gain = new Map(), wStill = new Map(), inCar = new Map(), odo = new Map(), was = new Map(), idle = new Map(), on = new Map(), still = new Map(), held = new Map();
const worst = { idle: [0, ''], on: [0, ''], stuck: [0, ''], kerbEx: [0, ''], kerbRes: [0, ''], carOverlap: [0, ''], inCar: [0, ''], wStill: [0, ''], wNoGain: [0, ''], wDither: [0, ''], held: [0, ''] };
const ms = { res: 0, traffic: 0, extras: 0 }, frames = [];
const keep = (k, v, tag) => { if (v > worst[k][0]) worst[k] = [v, tag]; };
let flowMin = 1, win = null, zebraMoved = 0;
// behind: the browser QA's Watcher behind a stopped car. Iris steps into the road 70 px ahead of a moving car until it
// stops; a Watcher is put 40 px behind its back bumper, and has 15 s to reach her (to striking distance). Over and over, a
// new car each time (none of the Watchers of the other variants about).
const trials = [], tried = new Set(); let bt = null;
function behindStep() {
  const W = world;
  if (!bt) {
    for (const u of G.ushers) { u.alive = false; u.leaving = true; G.ents = G.ents.filter(x => x !== u); }
    G.ushers.length = 0;
    if (i0 * dt < 20) return;                                             // (the cars spread out first)
    const front = c => [c.x + c.dx * (c.len / 2 + 70), c.y + c.dy * (c.len / 2 + 70)];
    const c = tr.cars.find(c => !tried.has(c) && c.v > 15 && c.x > 200 && c.y > 200 && c.x < W.PW - 200 && c.y < W.PH - 200 && (([x, y]) => W.tileAt(Math.floor(x / T), Math.floor(y / T)) === ROAD)(front(c)));
    if (!c) { if (tried.size) tried.clear(); return; }
    tried.add(c); const [fx, fy] = front(c); bt = { c, fx, fy, t: 0, phase: 'stop' };
  }
  p.x = bt.fx; p.y = bt.fy; p.kx = p.ky = 0; bt.t += dt;
  if (bt.phase === 'stop') {
    if (bt.c.v <= 1) {
      const c = bt.c, u = ag.spawnGuard(p); if (!u) { bt = null; return; }
      u.spawnT = 0; u.x = c.x - c.dx * (c.len / 2 + 40); u.y = c.y - c.dy * (c.len / 2 + 40); u.kx = u.ky = 0;
      Object.assign(bt, { phase: 'chase', u, t: 0, d0: Math.hypot(u.x - p.x, u.y - p.y), flips: 0, side: 0, best: Infinity, noGain: 0, worstNoGain: 0 });
    } else if (bt.t > 4) bt = null;
    return;
  }
  const { u, c } = bt, d = Math.hypot(u.x - p.x, u.y - p.y);
  // Which side of the car's line the Watcher is on: a change of side is a crossing over (or round) it.
  const sd = Math.sign((u.x - c.x) * c.dy - (u.y - c.y) * c.dx);
  if (sd && bt.side && sd !== bt.side) bt.flips++;
  if (sd) bt.side = sd;
  if (d < bt.best - 8) { bt.best = d; bt.noGain = 0; } else bt.worstNoGain = Math.max(bt.worstNoGain, bt.noGain += dt);
  // In reach: where it strikes from (src/agents.js updateGuard: its blow's range, to her body; a hair over for rounding).
  const reach = ATK.usher.range + p.r - 6 + 1;
  if (d < reach || bt.t > 15) {
    trials.push({ car: c.id, reach: d < reach ? +bt.t.toFixed(2) : null, flips: bt.flips, noGain: +bt.worstNoGain.toFixed(1), at: [Math.round(u.x), Math.round(u.y)], c: [Math.round(c.x), Math.round(c.y), c.dx, c.dy] });
    bt = null;
  }
}
let i0 = 0;
// The fight variant: each minute Iris is put on a pavement near a resident (the street round her busy), and two
// Watchers come at her for 30 s; then they are gone and the street has 30 s to come back.
function fightStep() {
  const t = (i0 * dt) % 60;
  if (i0 % (60 / dt) === 0) {
    const rs2 = G.residents.filter(r => r.alive && !r.away && !r.dazed && !r.bot);
    const r0 = rs2[Math.floor(pr() * rs2.length)];
    const near = pave.filter(q => Math.hypot(q[0] - r0.x, q[1] - r0.y) < 200);
    const [x, y] = near.length ? near[Math.floor(pr() * near.length)] : pave[Math.floor(pr() * pave.length)];
    p.x = x; p.y = y; p.stand = { x, y };
    for (let k = 0; k < 2; k++) { const g = ag.spawnGuard(p); if (g) { g.spawnT = 0; g.relentless = true; } }
    fx.ep = { at: i0, measured: false, n0: G.ushers.length };
  }
  if (fx.ep && !fx.ep.measured && t >= 4) {
    // 4 s in: of the ordinary residents within the fight's reach, how many are getting out of it.
    const z = { x: p.x, y: p.y }, inR = G.residents.filter(r => r.alive && !r.away && !r.dazed && !r.awake && !r.bot && !r.kin && Math.hypot(r.x - z.x, r.y - z.y) < 400);
    if (inR.length >= 2) fx.scatter.push(inR.filter(r => ['scatter', 'flee'].includes(r.act.type) || Math.hypot(r.x - z.x, r.y - z.y) > 300).length / inR.length);
    fx.ep.measured = true;
  }
  if (t >= 30 && G.ushers.length) { for (const u of G.ushers) { u.alive = false; G.ents = G.ents.filter(x => x !== u); } G.ushers.length = 0; }
  p.x = p.stand.x; p.y = p.stand.y;
  if (t >= 30) for (const r of G.residents) if (r.act.type === 'scatter' && t - 30 > fx.hideAfter) { fx.hideAfter = t - 30; fx.hideWho = `${r.name} ${r.act.phase} at ${Math.round(r.x)},${Math.round(r.y)}`; }
}
// How long any car near Iris (in the camera's reach, 700 px) has stood without moving, at a stretch. (From 30 s in:
// the first seconds the cars are where they were dealt and the crowd is all just made round her, crossing at once.)
const carStood = new Map(); let carStill = [0, ''];
for (let i = 0; i < 60 * mins / dt; i++) {
  i0 = i;
  if (FIGHT) fightStep();
  else if (VARIANT === 'behind') behindStep();
  // (Back on her spot if shoved 40 px off it, or over the kerb: a Watcher of Control's shoves her as it likes, and a
  // car rightly waits on her out in its lane. Idle on the pavement is the case here.)
  else if (ZEBRA) {
    // (zebraw: two Watchers on her all the while; one gone, or its minute up, another in its place.)
    if (VARIANT === 'zebraw') { for (const u of G.ushers) if (u.leaving || !u.alive) { u.alive = false; G.ents = G.ents.filter(x => x !== u); } G.ushers = G.ushers.filter(u => u.alive); while (G.ushers.length < 2) { const g = ag.spawnGuard(p); if (!g) break; g.spawnT = 0; } }
    if (i === 0 || Math.hypot(p.x - zebraHead[0], p.y - zebraHead[1]) > 40 || Math.hypot(...tr.offKerb2(p))) { p.x = zebraHead[0]; p.y = zebraHead[1]; if (i) zebraMoved++; }
  }
  else if (i % ((VARIANT === 'corner' ? 240 : 40) / dt) === 0) {
    const from = VARIANT === 'road' ? roads : VARIANT === 'corner' ? heads : pave;
    const [x, y] = from[Math.floor(pr() * from.length)]; p.x = x; p.y = y; p.stand = { x, y };
    if (VARIANT === 'watchers') for (let k = 0; k < 2; k++) { const g = ag.spawnGuard(p); if (g) g.spawnT = 0; }
  }
  if (VARIANT === 'curfew' && i % (180 / dt) === 0) { const k = (i / (180 / dt)) % 3; for (let j = 0; j < 3; j++) cv.setPhase(j, j === k ? cv.WARN : 0); }
  G.t += dt; G.wt += dt;
  // The street in the order src/main.js update runs it.
  const t0 = performance.now();
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
  const t1 = performance.now();
  const before = tr.cars.map(c => [c.x, c.y]);
  const t2 = performance.now();
  tr.updateTraffic(dt);
  const t3 = performance.now();
  updateThings(dt, () => {});
  separate(dt);
  tr.cars.forEach((c, k) => { const m = Math.hypot(c.x - before[k][0], c.y - before[k][1]); if (m < 50) odo.set(c, (odo.get(c) || 0) + m); });     // (not the wrap round the map)
  const t4 = performance.now();
  ex.updateExtras(dt);
  crowd(dt);                                                   // passers-by in shot give way to everyone (src/crowd.js)
  ag.updateTally(dt);
  const t5 = performance.now();
  ms.res += t1 - t0; ms.traffic += t3 - t2; ms.extras += t5 - t4; frames.push(t1 - t0 + t3 - t2 + t5 - t4);
  p.hp = 100; p.ko = 0; p.stun = 0;
  if (VARIANT === 'corner') { p.x = p.stand.x; p.y = p.stand.y; }        // standing her ground (not jostled into the road)
  // Each 60 s: what share of the cars got anywhere (more than 300 px driven).
  if (i % (60 / dt) === 0) {
    if (win) {
      const moved = tr.cars.filter(c => (odo.get(c) || 0) - win.get(c) > 300).length / tr.cars.length;
      flowMin = Math.min(flowMin, moved);
      if (verbose) console.log('minute', i * dt / 60, 'moved', moved.toFixed(2), tr.cars.filter(c => (odo.get(c) || 0) - win.get(c) <= 300).map(c => `${c.id}@${Math.round(c.x)},${Math.round(c.y)} ${c.block ? (c.block === 'someone' ? c.blockWho?.name : c.block.id) : '-'}`).join(' | '));
    }
    win = new Map(tr.cars.map(c => [c, odo.get(c) || 0]));
  }
  for (const c of tr.cars) {
    if (i * dt > 30 && Math.abs(c.v) < 1 && c.x > 0 && c.y > 0 && c.x < world.PW && c.y < world.PH && Math.hypot(c.x - p.x, c.y - p.y) < 700) { const v = (carStood.get(c) || 0) + dt; carStood.set(c, v); if (v > carStill[0]) carStill = [v, `${c.id} at ${Math.round(c.x)},${Math.round(c.y)} waiting on ${c.block === 'someone' ? c.blockWho?.name : c.block?.id || '-'}`]; }
    else carStood.delete(c);
  }
  // No two cars on the map inside each other; nobody inside a car.
  const onMap = c => c.x > 0 && c.y > 0 && c.x < world.PW && c.y < world.PH, box = c => [(c.dx ? c.len : c.wid) / 2, (c.dx ? c.wid : c.len) / 2];
  for (let a = 0; a < tr.cars.length; a++) for (let b = a + 1; b < tr.cars.length; b++) {
    const A = tr.cars[a], B = tr.cars[b]; if (!onMap(A) || !onMap(B)) continue;
    const [ax, ay] = box(A), [bx, by] = box(B);
    const ov = Math.max(0, Math.min(A.x + ax, B.x + bx) - Math.max(A.x - ax, B.x - bx)) * Math.max(0, Math.min(A.y + ay, B.y + by) - Math.max(A.y - ay, B.y - by));
    keep('carOverlap', ov, `${A.id} ${B.id} at ${Math.round(A.x)},${Math.round(A.y)}`);
  }
  for (const e of [...G.residents, ...G.extras, p]) {
    const inside = e.alive && !e.away && !e.roof && tr.cars.some(c => { const [hx, hy] = box(c); return Math.abs(e.x - c.x) < hx - 2 && Math.abs(e.y - c.y) < hy - 2; });
    if (inside) { const v = (inCar.get(e) || 0) + dt; inCar.set(e, v); keep('inCar', v, `${e.name} at ${Math.round(e.x)},${Math.round(e.y)}`); } else inCar.delete(e);
  }
  // A Watcher after Iris, still out of reach (over 60 px off), and getting nowhere: for how long at a stretch. (Not
  // while arriving, leaving, knocked about, or standing to aim. No allowance for waiting a turn: the one case that
  // looked like that was a Watcher frozen inside a kerb planter.)
  for (const u of G.ushers) {
    const lp = was.get(u) || u, sp = Math.hypot(u.x - lp.x, u.y - lp.y) / dt; was.set(u, { x: u.x, y: u.y });
    const o = u.target, chasing = u.alive && !u.leaving && !(u.spawnT > 0) && !(u.stun > 0) && !(u.ko > 0) && !(u.aimT > 0) && u.variant !== 'caller' && o && o.alive !== false && !o.away;
    if (chasing && Math.hypot(o.x - u.x, o.y - u.y) > 60 && sp < 10) { const v = (wStill.get(u) || 0) + dt; wStill.set(u, v); keep('wStill', v, `${u.id} at ${Math.round(u.x)},${Math.round(u.y)}, after ${o.name || o.kind} at ${Math.round(o.x)},${Math.round(o.y)}`); }
    else wStill.delete(u);
    // And getting somewhere: a Watcher after Iris, further off than where the fight takes it over (src/mind/fight.js
    // guardMelee: inside 190 px it circles and waits its turn; 200 for a stride) and near enough that the way to her is
    // about the straight line (400 px), comes 8 px nearer at least every so often: for how long it has not. And past
    // the fight, never back and forth: over the last 3 s, walked 60 px or more but got under a quarter of that from
    // where it was (over a car and back, round and round a corner): for how long at a stretch.
    const g = gain.get(u) || { best: Infinity, t: 0, ox: NaN, oy: NaN, trail: [], dither: 0 }; gain.set(u, g);
    // (Not while it searches for her where it was told she was, src/mind/hunt.js: a search goes round about.)
    const after = chasing && !(u.hunt && u.hunt.mode === 'search');
    const dd = o ? Math.hypot(o.x - u.x, o.y - u.y) : 0, tag = () => `${u.id} at ${Math.round(u.x)},${Math.round(u.y)}, ${Math.round(dd)} px from ${o.name || o.kind} at ${Math.round(o.x)},${Math.round(o.y)}`;
    // (Nor for 4 s after she jumps across town, as the soak moves her: it turns round and sets off.)
    if (o && !(Math.hypot(o.x - g.ox, o.y - g.oy) <= 30)) { g.jump = G.t; g.ox = o.x; g.oy = o.y; }
    const fresh = G.t - (g.jump ?? -9) < 4;
    if (!after || fresh || dd <= 200 || dd > 400) { g.best = dd; g.t = 0; }
    else if (dd < g.best - 8) { g.best = dd; g.t = 0; }
    else { g.t += dt; keep('wNoGain', g.t, tag()); }
    if (!after || fresh || dd <= 200 || u.vault) { if (!u.vault) { g.trail.length = 0; g.dither = 0; } }
    else {
      g.trail.push([u.x, u.y]); if (g.trail.length > 3 / dt) g.trail.shift();
      let walked = 0; for (let k = 1; k < g.trail.length; k++) walked += Math.hypot(g.trail[k][0] - g.trail[k - 1][0], g.trail[k][1] - g.trail[k - 1][1]);
      const net = Math.hypot(u.x - g.trail[0][0], u.y - g.trail[0][1]);
      if (g.trail.length >= 3 / dt && walked > 60 && net < walked / 4) { g.dither += dt; keep('wDither', g.dither, tag()); } else g.dither = 0;
    }
  }
  for (const e of [...G.residents, ...G.extras]) {
    if (!e.alive || e.away) continue;
    const lp = was.get(e) || e, sp = Math.hypot(e.x - lp.x, e.y - lp.y) / dt; was.set(e, { x: e.x, y: e.y });
    const tag = `${e.name} ${e.act.type}:${e.act.phase || ''} at ${Math.round(e.x)},${Math.round(e.y)}`;
    const road = onRoad(e) && FREE(e);
    // Out in the road at all, and standing still out in it.
    if (road) { const v = (on.get(e) || 0) + dt; on.set(e, v); keep('on', v, tag); } else on.delete(e);
    if (road && sp < 6) { const v = (idle.get(e) || 0) + dt; idle.set(e, v); keep('idle', v, tag); } else idle.delete(e);
    // Waiting at a kerb (src/extras.js walkTo, src/agents.js atKerb), this very frame.
    const atKerb = e.kerbAt === G.wt;
    if (atKerb) keep(e.extra ? 'kerbEx' : 'kerbRes', e.kerbT, tag);
    // A passer-by on the way somewhere, getting nowhere, and not because they are waiting to cross.
    if (e.extra && e.act.type === 'go' && e.act.start <= 0 && sp < 3 && !atKerb) { const v = (still.get(e) || 0) + dt; still.set(e, v); keep('stuck', v, tag); } else still.delete(e);
    // On their way somewhere within 300 px of Iris, and not 16 px from where they were (a light's wait and all): for
    // how long. (The browser QA: one stood 21.5 s on the pavement by Iris idle at a zebra's head, 16 px short of its
    // next point; on the old code one stood a minute and more.)
    const going = e.act.phase === 'travel' && e.act.type !== 'fight' || ['go', 'stroll', 'home'].includes(e.act.type), h0 = held.get(e);     // (a fight stands and swings)
    if (!going || Math.hypot(e.x - p.x, e.y - p.y) > 300 || !h0 || Math.hypot(e.x - h0.x, e.y - h0.y) > 16) held.set(e, { x: e.x, y: e.y, t: 0 });
    else { h0.t += dt; keep('held', h0.t, tag); }
  }
}
frames.sort((a, b) => a - b);
const r3 = x => +x.toFixed(3), n = frames.length;
console.log(JSON.stringify({
  seed: SEED, variant: VARIANT, solids: !!process.env.SOLIDS, mins,
  ...(FIGHT ? { scatterMin: fx.scatter.length ? +Math.min(...fx.scatter).toFixed(2) : null, scatterAvg: fx.scatter.length ? +(fx.scatter.reduce((a, b) => a + b, 0) / fx.scatter.length).toFixed(2) : null, turned: ag.RF.turnedTotal || 0, hideAfter: +fx.hideAfter.toFixed(1), hideWho: fx.hideWho } : {}), ...(zebraHead ? { head: zebraHead.map(Math.round), irisMoved: zebraMoved } : {}),
  carStill: +carStill[0].toFixed(1), carStillWho: carStill[1], ...(VARIANT === 'behind' ? { trials } : {}), knots: tr.knots.n, knotPass: tr.knots.pass, gaveUp: { extras: tr.kerbLog.extras, residents: tr.kerbLog.residents },
  carOverlap: Math.round(worst.carOverlap[0]), carOverlapWho: worst.carOverlap[1], inCar: +worst.inCar[0].toFixed(1), inCarWho: worst.inCar[1], flowMin: +flowMin.toFixed(2),
  roadIdle: +worst.idle[0].toFixed(1), roadIdleWho: worst.idle[1], onRoad: +worst.on[0].toFixed(1), onRoadWho: worst.on[1],
  stuck: +worst.stuck[0].toFixed(1), stuckWho: worst.stuck[1], held: +worst.held[0].toFixed(1), heldWho: worst.held[1], watcherStill: +worst.wStill[0].toFixed(1), watcherStillWho: worst.wStill[1], watcherNoGain: +worst.wNoGain[0].toFixed(1), watcherNoGainWho: worst.wNoGain[1], watcherDither: +worst.wDither[0].toFixed(1), watcherDitherWho: worst.wDither[1],
  kerbExtra: +worst.kerbEx[0].toFixed(1), kerbExtraWho: worst.kerbEx[1], kerbResident: +worst.kerbRes[0].toFixed(1), kerbResidentWho: worst.kerbRes[1],
  ms: { median: r3(frames[n >> 1]), p95: r3(frames[Math.floor(n * .95)]), residents: r3(ms.res / n), traffic: r3(ms.traffic / n), extras: r3(ms.extras / n) },
}));

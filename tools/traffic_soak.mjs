// A long headless stretch of the City with everything on the street at once: the residents, the High crowd of
// passers-by round Iris (who walks somewhere new every 40 s) and every car. Prints one line of JSON: whether the
// traffic kept flowing, and whether anyone idled, stuck or waited too long in or at the road.
//   SEED=n [VARIANT=watchers|curfew|road] node tools/traffic_soak.mjs [minutes]       (V=1 also prints each minute's traffic)
// watchers: two Watchers come for Iris wherever she goes; curfew: Control sends a part of town home every three
// minutes, in turn; road: Iris stands out in the road (the cars stop for her: she is the one person they always will).
// corner: Iris stands still at the kerb end of a zebra, by a junction's corner, four minutes at a time (the play-test's
// gridlock beside her). SOLIDS=1 lays down the 3D street's furniture (and the café's table), as in the browser, and the planner's map
// with it (src/nav.js), as src/main.js does while the loading screen is up.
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
const { physics, pinned } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const ex = await import(S + 'extras.js');
const tr = await import(S + 'traffic.js');
const q = await import(S + 'quality.js');
const { updateThings } = await import(S + 'things.js');
const cv = await import(S + 'civic.js');
const nav = await import(S + 'nav.js');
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
const roads = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) if (world.tileAt(tx, ty) === ROAD && !world.crossingAt(tx, ty) && (tx % 15 >= 3) !== (ty % 13 >= 3)) roads.push([(tx + .5) * T, (ty + .5) * T]);

// src/main.js separate(), as it is there (bodies on the same level never stand inside one another).
function separate() {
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
      const pa = pinned(a), pb = pinned(b);
      if (pa && pb) continue;
      const push = (min - d) / (pa || pb ? 1 : 2), ux = dx / d, uy = dy / d;
      if (!pa) world.moveEntity(a, -ux * push, -uy * push);
      if (!pb) world.moveEntity(b, ux * push, uy * push);
    }
  }
}
// The pavement at the kerb end of each zebra, where the corner variant has Iris stand.
const heads = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) {
  const a = world.crossingAt(tx, ty - 1) || world.crossingAt(tx, ty + 1) || world.crossingAt(tx - 1, ty) || world.crossingAt(tx + 1, ty);
  if (a && world.tileAt(tx, ty) === world.PAVE && world.roomAt((tx + .5) * T, (ty + .5) * T, 10)) heads.push([(tx + .5) * T, (ty + .5) * T]);
}
// Iris walks from one pavement spot to another every 40 s, so the crowd lives in a new part of town each time.
const pave = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) if (world.tileAt(tx, ty) === world.PAVE && world.roomAt((tx + .5) * T, (ty + .5) * T, 10)) pave.push([(tx + .5) * T, (ty + .5) * T]);
let rs = SEED * 7 + 3; const pr = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
const onRoad = e => world.tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) === ROAD;
// A fight, a run or a grab happens where it happens (src/agents.js ROAD_OK): those are not idling.
const FREE = e => !['fight', 'flee', 'steal'].includes(e.act.type);

const wStill = new Map(), inCar = new Map(), odo = new Map(), was = new Map(), idle = new Map(), on = new Map(), still = new Map();
const worst = { idle: [0, ''], on: [0, ''], stuck: [0, ''], kerbEx: [0, ''], kerbRes: [0, ''], carOverlap: [0, ''], inCar: [0, ''], wStill: [0, ''] };
const ms = { res: 0, traffic: 0, extras: 0 }, frames = [];
const keep = (k, v, tag) => { if (v > worst[k][0]) worst[k] = [v, tag]; };
let flowMin = 1, win = null;
for (let i = 0; i < 60 * mins / dt; i++) {
  if (i % ((VARIANT === 'corner' ? 240 : 40) / dt) === 0) {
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
  separate();
  tr.cars.forEach((c, k) => { const m = Math.hypot(c.x - before[k][0], c.y - before[k][1]); if (m < 50) odo.set(c, (odo.get(c) || 0) + m); });     // (not the wrap round the map)
  const t4 = performance.now();
  ex.updateExtras(dt);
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
  // while arriving, leaving, knocked about, or standing to aim; nor waiting its turn a stride outside her reach while
  // another of them is at her, as the fight mind has them do: src/mind/fight.js guardMelee. Iris never fights back
  // here, so that fight goes on all day.)
  const atHer = o => G.ushers.filter(m => m.alive && m.target === o && Math.hypot(o.x - m.x, o.y - m.y) < 60);
  for (const u of G.ushers) {
    const lp = was.get(u) || u, sp = Math.hypot(u.x - lp.x, u.y - lp.y) / dt; was.set(u, { x: u.x, y: u.y });
    const o = u.target, chasing = u.alive && !u.leaving && !(u.spawnT > 0) && !(u.stun > 0) && !(u.ko > 0) && !(u.aimT > 0) && u.variant !== 'caller' && o && o.alive !== false && !o.away;
    const turn = o && Math.hypot(o.x - u.x, o.y - u.y) < 100 && atHer(o).some(m => m !== u);
    if (chasing && !turn && Math.hypot(o.x - u.x, o.y - u.y) > 60 && sp < 10) { const v = (wStill.get(u) || 0) + dt; wStill.set(u, v); keep('wStill', v, `${u.id} at ${Math.round(u.x)},${Math.round(u.y)}, after ${o.name || o.kind} at ${Math.round(o.x)},${Math.round(o.y)}`); }
    else wStill.delete(u);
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
  }
}
frames.sort((a, b) => a - b);
const r3 = x => +x.toFixed(3), n = frames.length;
console.log(JSON.stringify({
  seed: SEED, variant: VARIANT, solids: !!process.env.SOLIDS, mins, knots: tr.knots.n, knotPass: tr.knots.pass, gaveUp: { extras: tr.kerbLog.extras, residents: tr.kerbLog.residents },
  carOverlap: Math.round(worst.carOverlap[0]), carOverlapWho: worst.carOverlap[1], inCar: +worst.inCar[0].toFixed(1), inCarWho: worst.inCar[1], flowMin: +flowMin.toFixed(2),
  roadIdle: +worst.idle[0].toFixed(1), roadIdleWho: worst.idle[1], onRoad: +worst.on[0].toFixed(1), onRoadWho: worst.on[1],
  stuck: +worst.stuck[0].toFixed(1), stuckWho: worst.stuck[1], watcherStill: +worst.wStill[0].toFixed(1), watcherStillWho: worst.wStill[1],
  kerbExtra: +worst.kerbEx[0].toFixed(1), kerbExtraWho: worst.kerbEx[1], kerbResident: +worst.kerbRes[0].toFixed(1), kerbResidentWho: worst.kerbRes[1],
  ms: { median: r3(frames[n >> 1]), p95: r3(frames[Math.floor(n * .95)]), residents: r3(ms.res / n), traffic: r3(ms.traffic / n), extras: r3(ms.extras / n) },
}));

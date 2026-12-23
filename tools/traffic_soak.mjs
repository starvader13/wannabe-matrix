// A long headless stretch of the City with everything on the street at once: the residents, the High crowd of
// passers-by round Iris (who walks somewhere new every 40 s) and every car. Prints one line of JSON: whether the
// traffic kept flowing, and whether anyone idled, stuck or waited too long in or at the road.
//   SEED=n node tools/traffic_soak.mjs [minutes]       (V=1 also prints each minute's traffic)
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
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const ex = await import(S + 'extras.js');
const tr = await import(S + 'traffic.js');
const q = await import(S + 'quality.js');
world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 1; G.is3d = true; G.realm = 'sim'; G.control = 'wren';
q.setQuality('high'); q.setSaver('off'); G.inView = () => false;
tr.initTraffic();
const p = G.player, dt = 1 / 30, mins = +(process.argv[2] || 15), verbose = !!process.env.V;
const { T, ROAD } = world;

// Iris walks from one pavement spot to another every 40 s, so the crowd lives in a new part of town each time.
const pave = [];
for (let ty = 2; ty < world.H - 2; ty++) for (let tx = 2; tx < world.W - 2; tx++) if (world.tileAt(tx, ty) === world.PAVE && world.roomAt((tx + .5) * T, (ty + .5) * T, 10)) pave.push([(tx + .5) * T, (ty + .5) * T]);
let rs = SEED * 7 + 3; const pr = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
const onRoad = e => world.tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) === ROAD;
// A fight, a run or a grab happens where it happens (src/agents.js ROAD_OK): those are not idling.
const FREE = e => !['fight', 'flee', 'steal'].includes(e.act.type);

const odo = new Map(), was = new Map(), idle = new Map(), on = new Map(), still = new Map();
const worst = { idle: [0, ''], on: [0, ''], stuck: [0, ''], kerbEx: [0, ''], kerbRes: [0, ''] };
const ms = { res: 0, traffic: 0, extras: 0 }, frames = [];
const keep = (k, v, tag) => { if (v > worst[k][0]) worst[k] = [v, tag]; };
let flowMin = 1, win = null;
for (let i = 0; i < 60 * mins / dt; i++) {
  if (i % (40 / dt) === 0) { const [x, y] = pave[Math.floor(pr() * pave.length)]; p.x = x; p.y = y; }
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
  tr.cars.forEach((c, k) => { const m = Math.hypot(c.x - before[k][0], c.y - before[k][1]); if (m < 50) odo.set(c, (odo.get(c) || 0) + m); });     // (not the wrap round the map)
  const t4 = performance.now();
  ex.updateExtras(dt);
  ag.updateTally(dt);
  const t5 = performance.now();
  ms.res += t1 - t0; ms.traffic += t3 - t2; ms.extras += t5 - t4; frames.push(t1 - t0 + t3 - t2 + t5 - t4);
  p.hp = 100;
  // Each 60 s: what share of the cars got anywhere (more than 300 px driven).
  if (i % (60 / dt) === 0) {
    if (win) {
      const moved = tr.cars.filter(c => (odo.get(c) || 0) - win.get(c) > 300).length / tr.cars.length;
      flowMin = Math.min(flowMin, moved);
      if (verbose) console.log('minute', i * dt / 60, 'moved', moved.toFixed(2), tr.cars.filter(c => (odo.get(c) || 0) - win.get(c) <= 300).map(c => `${c.id}@${Math.round(c.x)},${Math.round(c.y)} ${c.block ? (c.block === 'someone' ? c.blockWho?.name : c.block.id) : '-'}`).join(' | '));
    }
    win = new Map(tr.cars.map(c => [c, odo.get(c) || 0]));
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
  seed: SEED, mins, knots: tr.knots.n, flowMin: +flowMin.toFixed(2),
  roadIdle: +worst.idle[0].toFixed(1), roadIdleWho: worst.idle[1], onRoad: +worst.on[0].toFixed(1), onRoadWho: worst.on[1],
  stuck: +worst.stuck[0].toFixed(1), stuckWho: worst.stuck[1],
  kerbExtra: +worst.kerbEx[0].toFixed(1), kerbExtraWho: worst.kerbEx[1], kerbResident: +worst.kerbRes[0].toFixed(1), kerbResidentWho: worst.kerbRes[1],
  ms: { median: r3(frames[n >> 1]), p95: r3(frames[Math.floor(n * .95)]), residents: r3(ms.res / n), traffic: r3(ms.traffic / n), extras: r3(ms.extras / n) },
}));

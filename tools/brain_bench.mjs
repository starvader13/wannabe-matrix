// How long the town's brains take per frame, headless: node tools/brain_bench.mjs
// Thirty residents and a handful of Guards, the real update functions, seeded dice. Physics and drawing are left out:
// this times only the deciding, perceiving and moving the agents do for themselves.
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = Number(process.env.SEED || 5) | 0;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
console.error = () => {};
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4;
const p = G.player;
const FR = Number(process.env.FRAMES || 3600), dt = 1 / 60;
const times = [];
for (let i = 0; i < FR; i++) {
  G.t += dt; G.wt += dt;
  // Wren keeps moving round the plaza so people have something to look at; every so often she does something odd.
  const a = i / 300; p.x = world.plaza.x + Math.cos(a) * 260; p.y = world.plaza.y + 120 + Math.sin(a) * 120;
  if (i % 600 === 0 && G.ushers.length < 4) { const u = ag.spawnGuard(p); u.spawnT = 0; }
  // Odd things for the street to see and hear (before the minds existed nobody was listening, and this cost nothing).
  if (i % 120 === 0) emit('noise', i % 240 ? 'wallrun' : 'vault', p.x, p.y, { who: p });
  if (i % 900 === 450) emit('noise', 'shot', p.x, p.y, { who: p });
  const t0 = performance.now();
  for (const r of G.residents) { if (r.dying) { r.dying += dt * 1.2; if (r.dying >= 1) r.alive = false; continue; } ag.updateResident(r, dt); }
  for (const u of G.ushers) ag.updateGuard(u, dt);
  ag.updateTally(dt);
  const t1 = performance.now();
  if (i >= 300) times.push(t1 - t0);
  for (const r of G.residents) physics(r, dt);
  for (const u of G.ushers) physics(u, dt);
  if (p.hp < 50) p.hp = 100; p.ko = 0;
  G.residents = G.residents.filter(r => r.alive); G.ushers = G.ushers.filter(u => u.alive); G.ents = G.ents.filter(e => e.alive);
}
times.sort((a, b) => a - b);
const q = f => times[Math.floor(times.length * f)].toFixed(3);
const mean = (times.reduce((s, x) => s + x, 0) / times.length).toFixed(3);
console.log(`brains: ${G.residents.length} residents, ${G.ushers.length} Guards, ${times.length} frames. mean ${mean} ms, median ${q(0.5)}, p95 ${q(0.95)}, p99 ${q(0.99)}, max ${times[times.length - 1].toFixed(3)}`);

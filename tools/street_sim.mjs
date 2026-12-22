// A seeded stretch of Elysium with Iris standing still, printed as what the street did: node tools/street_sim.mjs [minutes]
// For tuning the living street (src/street.js): meals served, shifts paid, queues, meetings, panics, and the cost per frame.
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = +(process.env.SEED || 11); Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { ST } = await import(S + 'street.js');
const { MIND } = await import(S + 'mind/senses.js');
const { dayPart } = await import(S + 'mind/schedule.js');
world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole(); G.started = true; G.stage = 1;
const p = G.player, dt = 1 / 60, mins = +(process.argv[2] || 8);
const count = {}, money0 = new Map(G.residents.map(r => [r.id, r.money])), times = [];
let meals = 0, lastMeal = new Map(), served = 0, lethe = 0, maxQ = 0, worst = 0;
const was = new Map();
for (let i = 0; i < 60 * 60 * mins; i++) {
  G.t += dt; G.wt += dt;
  p.x = world.places.cafe[0].door.x; p.y = world.places.cafe[0].door.y + 90;
  const t0 = performance.now();
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  ag.updateTally(dt);
  const ms = performance.now() - t0; if (i > 1800) times.push(ms);
  p.hp = 100;
  for (const r of G.residents) {
    const k = r.act.type + (r.act.phase === 'queue' ? ':queue' : '');
    if (was.get(r) !== k) { count[k] = (count[k] || 0) + 1; was.set(r, k); }
    if (r.act.type === 'eat' && r.act.phase === 'do' && r.act.cafe && lastMeal.get(r) !== r.act) { lastMeal.set(r, r.act); meals++; if (r.act.by) served++; else lethe++; }
  }
  for (const s of ST.cafes) { maxQ = Math.max(maxQ, s.queue.length); s.dutyN = (s.dutyN || 0) + (s.spots.some(sp => sp.who && sp.who.act.phase === 'do') ? 1 : 0); }
  for (const s of ST.sites) for (const id of s.staff) { const r = G.byId.get(id); const k = r.act.type; (s.doing ||= {})[k] = (s.doing[k] || 0) + 1; }
}
times.sort((a, b) => a - b);
const pct = q => times[Math.floor(times.length * q)].toFixed(3);
const meets = ST.ties.map(t => `${G.byId.get(t.a).name}-${G.byId.get(t.b).name}:${t.k} met ${t.metDay} miss ${t.miss} fav ${t.fav}`);
console.log({ mins, part: dayPart(null), meals, served, lethe, maxQ, acts: count });
for (const s of ST.sites) console.log(s.kind, s.i, 'spots', s.spots.length, 'wait', s.wait.length, s.serve ? 'serve' : '', s.kind === 'cafe' ? 'duty ' + (s.dutyN / (3600 * mins)).toFixed(2) : '', JSON.stringify(Object.fromEntries(Object.entries(s.doing).map(([k, v]) => [k, +(v / 3600 / mins / s.staff.length).toFixed(2)]))));
console.log('tired', G.residents.map(r => Math.round(r.needs.tired)).join(' '));
console.log('food', G.residents.map(r => Math.round(r.needs.food)).join(' '));
console.log('money', G.residents.map(r => r.money).join(' '));
console.log(meets.join('\n'));
console.log('ms/frame median', pct(0.5), 'p95', pct(0.95), 'max', times[times.length - 1].toFixed(3));

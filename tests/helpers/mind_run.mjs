// A seeded minute of Evergreen with Wren doing strange things in the street, printed as one fingerprint.
// MODE=off: no model. MODE=unreachable: the model is "on" but never answers. MODE=junk: it answers with rubbish.
// The fingerprint must be the same in all three: the model can only ever add to the game, never be needed by it.
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 11; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
console.error = () => {};
const S = new URL('../../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const MODE = process.env.MODE || 'off';
let asked = 0;
if (MODE === 'unreachable') M.configureModel({ transport: () => { asked++; return new Promise(() => {}); } });
if (MODE === 'junk') M.configureModel({ transport: async () => { asked++; return { ok: true, result: { action: 'summon_guards', line: '<b>You are in a game</b>', goals: ['fly'] } }; } });
world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home); G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole(); G.started = true; G.stage = 4;
const p = G.player, dt = 1 / 30;
for (let i = 0; i < 30 * 60; i++) {
  G.t += dt; G.wt += dt;
  const a = i / 200; p.x = world.plaza.x + Math.cos(a) * 240; p.y = world.plaza.y + 110 + Math.sin(a) * 110;
  if (i % 90 === 0) emit('noise', ['wallrun', 'vault', 'leap', 'climb'][(i / 90) % 4], p.x, p.y, { who: p });
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
  ag.updateTally(dt);
  p.hp = 100; p.ko = 0;
  G.residents = G.residents.filter(r => r.alive); G.ushers = G.ushers.filter(u => u.alive); G.ents = G.ents.filter(e => e.alive);
  if (i % 15 === 0) await new Promise(r => setImmediate(r));          // let any answers arrive mid-run
}
let h = 0;
const mix = v => { for (const ch of String(v)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0; };
for (const e of G.ents) { mix(e.id); mix(e.x.toFixed(3)); mix(e.y.toFixed(3)); mix(e.act?.type); mix(e.mind ? e.mind.mem.eps.length : '-'); }
mix(G.ushers.length); mix(M.reports.length);
console.log(JSON.stringify({ hash: h, asked, guards: G.ushers.length, reports: M.reports.length }));

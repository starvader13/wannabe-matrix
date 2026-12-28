// How far behind Iris the woken walk (Batch B item 12, checked again in Batch I stream iLows item 7: "trails 124 px on
// average, up to 226"). The city is the same on every load here; each seed takes four other homes, and one woken walker
// per home (at the slowest walk, 35) is
// walked out from their door to the clock tower with Iris on the street's own route at three paces: a walk (60), her
// jog (87) and her full run (140), and she stops for 1.5 s at every fifth waypoint. Prints the mean and largest gap
// while she moves, and the share of frames they are close enough to touch her (a bump: centres under r + r + 2 apart).
//   node tools/ux/escort-trail.mjs [seeds...]        (default 1 2 3 7 11)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
if (!process.env.ONE) {
  const seeds = process.argv.slice(2).map(Number).filter(Number.isFinite);
  const list = seeds.length ? seeds : [1, 2, 3, 7, 11];
  const all = {};
  for (const s of list) {
    const r = JSON.parse(execFileSync(process.execPath, [self], { env: { ...process.env, ONE: String(s) } }).toString().trim().split('\n').pop());
    for (const [pace, v] of Object.entries(r)) {
      const a = all[pace] || (all[pace] = { n: 0, sum: 0, max: 0, bump: 0, frames: 0 });
      a.n += v.n; a.sum += v.sum; a.max = Math.max(a.max, v.max); a.bump += v.bump; a.frames += v.frames;
    }
    console.log(`seed ${s}: ` + Object.entries(r).map(([k, v]) => `${k} mean ${(v.sum / v.n).toFixed(0)} max ${v.max.toFixed(0)} bump ${(100 * v.bump / v.frames).toFixed(1)}%`).join('  |  '));
  }
  console.log('ALL:    ' + Object.entries(all).map(([k, v]) => `${k} mean ${(v.sum / v.n).toFixed(0)} max ${v.max.toFixed(0)} bump ${(100 * v.bump / v.frames).toFixed(1)}%`).join('  |  '));
  process.exit(0);
}

const SEED = Number(process.env.ONE) | 0;
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = SEED;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
console.error = () => {}; console.log = (...a) => process.stdout.write(a.join(' ') + '\n');
const S = new URL('../../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.realm = 'sim'; G.act = 1;
const dt = 1 / 30, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const plain = () => G.residents.filter(r => !r.authored && !r.kin && !r.bot && r.alive && !r.awake && !r.dazed);
const quiet = () => { for (const u of G.ushers) { u.alive = false; u.leaving = true; } G.ushers.length = 0; G.stand = null; G.dialog = null; G.heat.clear(); };
function frame(each) {
  G.t += dt; G.wt = (G.wt || 0) + dt;
  if (each) each();
  for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
  for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
  pe.updateStand(dt);
  quiet();
}
const tower = world.plaza.tower, exit = { x: tower.x - 58, y: tower.y };
const out = {};
for (const [pace, v] of [['walk', 60], ['jog', 87], ['run', 140]]) {
  const o = out[pace] = { n: 0, sum: 0, max: 0, bump: 0, frames: 0 };
  const homes = world.places.home, at = (SEED * 4) % Math.max(1, homes.length - 4);
  for (const [k, h] of homes.slice(at, at + 4).entries()) {
    quiet();
    const a = plain()[k];
    put(a, { x: h.door.x - 30, y: h.door.y + 8 });
    pe.addDoubt(a, 3 - (a.doubt | 0), 'test'); ag.wake(a);
    a.steady = a.follow = true; a.stay = false; a.insideT = 0; a.hp = a.maxHp; a.lostWait = false; a.speed = 35;
    put(p, { x: h.door.x, y: h.door.y + 8 });
    p.path = world.findPath(p.x, p.y, exit.x, exit.y);
    let t = 0, stop = 0, wp = p.path ? p.path.length : 0;
    while (p.path && p.path.length && t < 90) {
      t += dt;
      frame(() => {
        if (stop > 0) { stop -= dt; p.vx = p.vy = 0; p.moving = false; return; }
        const x0 = p.x, y0 = p.y; world.followPath(p, dt, v); p.vx = (p.x - x0) / dt; p.vy = (p.y - y0) / dt; p.moving = true;
        if (p.path && p.path.length < wp) { wp = p.path.length; if (wp % 5 === 0) stop = 1.5; }
      });
      if (t < 2) continue;
      const d = dist(a, p);
      o.frames++;
      if (d < a.r + p.r + 2) o.bump++;
      if (stop > 0) continue;
      o.n++; o.sum += d; o.max = Math.max(o.max, d);
    }
    a.dazed = a.awake = a.steady = a.follow = a.stay = false; a.lostWait = false; a.act = { type: 'idle', t: 2 };
  }
}
console.log(JSON.stringify(out));

// Does the fight mind learn? A headless proof, no browser and no network.
// Scripted "Wren bots" with fixed habits fight pairs of Guards in an open square, using the real game code:
// the real player controls (keys fed to updatePlayer), the real Guards (updateGuard and the fight mind), the real
// blows (combat.js), bullet time included. Each bot fights N rounds with learning on (the opponent model, this
// fight's record, the local coach between rounds) and N rounds with it off (the same fight mind, a fixed playbook,
// no reading). Everything is seeded: the same command prints the same numbers.
//   node tools/fight_eval.mjs            (N=24 rounds per bot)       N=40 node tools/fight_eval.mjs
// Prints a table and, with --json, the raw numbers.
const mem = new Map();
if (!globalThis.localStorage) Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
if (!globalThis.performance) globalThis.performance = { now: () => Date.now() };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, telling } = await import(S + 'combat.js');
const { keys, pressed, endFrame } = await import(S + 'input.js');
const { things } = await import(S + 'things.js');
const { cars } = await import(S + 'traffic.js');
const F = await import(S + 'mind/fight.js');
const L = await import(S + 'mind/learn.js');

let seed = 1;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
Math.random = rnd;
console.error = () => {};

// An open square of pavement: nothing to hide behind, nothing to vault, no traffic.
function arena() {
  world.tiles.fill(world.PAVE); world.clearSolids(); things.length = 0; cars.length = 0;
  G.started = true; G.stage = 3; G.rank = 3; G.realm = 'sim'; G.is3d = false; G.hold = 0; G.slow = false; G.ts = 1; G.hitstop = 0; G.dip = 0;
  G.on = { playerKO: () => { G.player.ko = 1; }, respawn() {}, registrarDown() {}, ate() {}, interact() {}, callFighter() {}, shotFired() {} };
}
const C = { x: 1200, y: 900 };

/* ---------- the bots: what a player with one habit does ---------- */

const D = { W: 'KeyW', A: 'KeyA', S: 'KeyS', D: 'KeyD' };
function steer(dx, dy) {
  for (const k of Object.values(D)) keys.delete(k);
  const n = Math.hypot(dx, dy); if (n < 1e-6) return;
  dx /= n; dy /= n;
  if (dx > 0.38) keys.add(D.D); if (dx < -0.38) keys.add(D.A); if (dy > 0.38) keys.add(D.S); if (dy < -0.38) keys.add(D.W);
}
const live = () => G.ushers.filter(u => u.alive && !u.leaving && !u.dying && !(u.hp <= 0));
const near = p => live().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
// What she can see coming: a blow loading at her from a Guard in front of her (a human sees what the camera shows).
function incoming(p) {
  let best = null;
  for (const u of live()) {
    if (u.atk.phase !== 'windup' || u.target !== p) continue;
    const d = Math.hypot(u.x - p.x, u.y - p.y), off = Math.abs(((Math.atan2(u.y - p.y, u.x - p.x) - p.facing + 9 * Math.PI) % (2 * Math.PI)) - Math.PI);
    if (d > 130 || (off > 1.9 && d > 30)) continue;
    const since = u.atk.total - u.atk.t;
    if (!best || u.atk.t < best.u.atk.t) best = { u, since, glint: telling(u, p), d };
  }
  return best;
}
// A direction relative to a Guard, from her side: left, right, back or in.
function rel(p, u, side) {
  const d = Math.hypot(u.x - p.x, u.y - p.y) || 1, hx = (u.x - p.x) / d, hy = (u.y - p.y) / d;
  return side === 'L' ? [hy, -hx] : side === 'R' ? [-hy, hx] : side === 'B' ? [-hx, -hy] : [hx, hy];
}
function dodge(b, p, u, side) { const [x, y] = rel(p, u, side); steer(x, y); pressed.add('Space'); b.cool = 0.25; }
function approach(p, u, want) {
  const d = Math.hypot(u.x - p.x, u.y - p.y);
  if (d > want + 6) steer(u.x - p.x, u.y - p.y);
  else if (d < want - 14) steer(p.x - u.x, p.y - u.y);
  else steer(0, 0);
  return d;
}

// Each bot: { name, step(b, p, dt) }. b holds its own memory. React times are a human's: about a fifth of a second.
const BOTS = {
  // Always dodges left as soon as a blow starts to load (a reflex, not a read), then strikes back.
  lefty: { side: 'L', after: 'J', step: habitDodger },
  // Dodges right the same way, then kicks.
  righty: { side: 'R', after: 'K', step: habitDodger },
  // Spams the kick from the edge of reach. Never dodges.
  kicker: {
    step(b, p) {
      const u = near(p); if (!u) return;
      const d = approach(p, u, 52);
      if (d < 66 && p.atk.phase === 'idle' && b.cool <= 0) { pressed.add('KeyK'); b.cool = 0.12; }
    },
  },
  // A decent all-rounder that reaches for Focus when hurt, then goes to town.
  focuser: {
    step(b, p) {
      const u = near(p); if (!u) return;
      const inc = incoming(p);
      if (p.hp < 45 && !p.focusOn && p.focus > 16 && b.cool <= 0 && Math.hypot(u.x - p.x, u.y - p.y) < 110) { pressed.add('KeyQ'); b.cool = 0.3; return; }
      if (inc && inc.glint && b.cool <= 0 && b.rng() < 0.5) { dodge(b, p, inc.u, b.rng() < 0.5 ? 'L' : 'R'); b.cool = 0.5; return; }
      const d = approach(p, u, 36);
      if (d < 52 && b.cool <= 0) { pressed.add(p.focusOn || b.rng() < 0.8 ? 'KeyJ' : 'KeyK'); b.cool = p.focusOn ? 0.1 : 0.28; }
    },
  },
  // No habit at all: whatever comes to mind.
  mixed: {
    step(b, p) {
      const u = near(p); if (!u) return;
      const inc = incoming(p);
      if (inc && b.cool <= 0 && b.rng() < 0.08) { dodge(b, p, inc.u, 'LRBI'[Math.floor(b.rng() * 4)]); b.cool = 0.4; return; }
      const d = approach(p, u, 30 + b.rng() * 40);
      if (d < 64 && b.cool <= 0) { const r = b.rng(); if (r < 0.5) pressed.add('KeyJ'); else if (r < 0.75) pressed.add('KeyK'); b.cool = 0.2 + b.rng() * 0.4; }
    },
  },
  // A skilled player: dodges on the glint itself, either way, and reads what is on screen: crossed arms or a raised
  // guard get the kick, everything else the hands. What the Guards must never take away.
  reader: {
    step(b, p) {
      const u = near(p); if (!u) return;
      const inc = incoming(p);
      if (inc && inc.glint && inc.u.atk.t < 0.3 && b.cool <= 0 && p.dodgeCd <= 0) { dodge(b, p, inc.u, b.rng() < 0.5 ? 'L' : 'R'); b.cool = 0.35; return; }
      const d = approach(p, u, 34);
      if (d < 52 && b.cool <= 0 && !inc) { pressed.add(u.parry > 0 || u.shell > 0 || b.rng() < 0.2 ? 'KeyK' : 'KeyJ'); b.cool = 0.26; }
    },
  },
};
function habitDodger(b, p) {
  const bot = this, u = near(p); if (!u) return;
  const inc = incoming(p);
  if (inc && !b.reacting && b.cool <= 0 && p.dodgeCd <= 0) { b.reacting = inc.u; b.react = 0.17 + b.rng() * 0.08; }
  if (b.reacting) {
    b.react -= b.dt;
    if (b.react <= 0) { if (live().includes(b.reacting)) dodge(b, p, b.reacting, bot.side); b.reacting = null; b.after = 3; b.cool = 0.3; }
    return;
  }
  if (p.dodge) return;
  const d = approach(p, u, 34);
  if (b.after > 0 && d < 70 && b.cool <= 0) { pressed.add(bot.after === 'K' ? 'KeyK' : 'KeyJ'); b.after--; b.cool = 0.12; return; }
  if (d < 50 && b.cool <= 0) { pressed.add(bot.after === 'K' ? 'KeyK' : 'KeyJ'); b.cool = 0.32; }
}

/* ---------- one round ---------- */

const separate = () => {
  const es = G.ents.filter(e => e.alive && !e.dying && !(e.spawnT > 0));
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const a = es[i], b = es[j], dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2, d = Math.hypot(dx, dy) || 0.01;
    if (d >= min || (a.dodge && a.dodge.leap) || (b.dodge && b.dodge.leap)) continue;
    const push = (min - d) / 2, ux = dx / d, uy = dy / d;
    world.moveEntity(a, -ux * push, -uy * push); world.moveEntity(b, ux * push, uy * push);
  }
};
function round(botName, k, guards = 3) {
  arena();
  const p = makePlayer(C.x, C.y, { door: C });
  p.focus = 60;
  G.player = p; G.ents = [p]; G.ushers = []; G.byId = new Map([['player', p]]); G.floaters = []; G.fx = []; G.shots = []; G.registrar = null;
  keys.clear(); pressed.clear();
  for (let i = 0; i < guards; i++) {
    const u = ag.spawnGuard(p, { quiet: true });
    const a = (i / guards) * Math.PI * 2 + k * 0.7;
    u.x = C.x + Math.cos(a) * 160; u.y = C.y + Math.sin(a) * 160; u.spawnT = 0; u.gun = false; u.age = -999;
  }
  const bot = BOTS[botName], b = { cool: 0, rng: mulberry(9000 + k * 31 + botName.length), dt: 1 / 30, after: 0 };
  const dt = 1 / 30;
  let t = 0;
  for (; t < 45 && !(p.ko > 0) && live().length; t += dt) {
    if (G.hitstop > 0) { G.hitstop = Math.max(0, G.hitstop - dt); continue; }
    b.cool -= dt;
    bot.step.call(bot, b, p, dt);
    G.slow = (p.perfectT > 0 || p.focusOn || !!p.wallRun) && !(p.ko > 0);
    updatePlayer(dt); physics(p, dt);
    G.slow = !!(p.perfectT > 0 || p.focusOn || p.wallRun) && !(p.ko > 0);
    if (G.dip > 0) G.dip -= dt;
    const want = G.slow ? 0.22 : G.dip > 0 ? 0.3 : 1;
    G.ts += (want - G.ts) * Math.min(1, dt * (want < G.ts ? 14 : 9));
    const wdt = dt * G.ts; G.wt += wdt; G.t += dt;
    F.tickFight(dt, wdt);
    for (const u of G.ushers) { ag.updateGuard(u, wdt); physics(u, wdt); }
    separate();
    G.ushers = G.ushers.filter(u => u.alive); G.ents = G.ents.filter(e => e.alive);
    if (G.floaters.length > 200) G.floaters.length = 0;
    if (G.fx.length > 400) G.fx.length = 0;
    endFrame();
    if (process.env.TRACE && Math.round(t * 30) % 6 === 0) console.log(t.toFixed(1), 'W', Math.round(p.x - C.x), Math.round(p.y - C.y), Math.round(p.hp), p.atk.phase, p.atk.kind, p.dodge ? 'DODGE' : '', p.perfectT > 0 ? 'BT' : '', '|', G.ushers.map(u => `${u.id} ${Math.round(Math.hypot(u.x - p.x, u.y - p.y))} hp${Math.round(u.hp)} ${u.fm?.tac} ${u.atk.phase} ${u.leaving ? 'LEAVE' : ''} st${(u.stun || 0).toFixed(1)} ${u.reaction?.fall ? 'DOWN' : ''}`).join(' ; '));
  }
  const sum = F.finishFight();
  return {
    dmg: sum ? sum.dmgTaken : 0, first: sum && sum.firstHit >= 0 ? sum.firstHit : 45, rate: sum && sum.thrown ? sum.landed / sum.thrown : 0,
    won: !(p.ko > 0) && !live().length, secs: +t.toFixed(1), tactics: sum ? sum.tactics : null, shift: !!(sum && sum.shift),
  };
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ---------- a series: N rounds, learning on or off ---------- */

// schedule: the bot for each round (a switcher changes halfway).
export function series(schedule, learn, s0 = 7) {
  seed = s0;
  const hold = F.FIGHT.parryHold;
  // learn: true (both loops), 'fast' (the in-fight loop only, no coach between rounds), false, or 'legacy' (the old Guards).
  F.resetFight({ learn: learn === true || learn === 'fast' }); F.FIGHT.parryHold = hold;
  F.FIGHT.legacy = learn === 'legacy';
  F.FIGHT.onEnd = learn === 'fast' ? null : L.learnFrom;
  L.HALL.ready = false; L.HALL.fights = 0;
  const out = [];
  schedule.forEach((name, k) => {
    out.push(round(name, k));
    F.FIGHT.play = { ...F.FIGHT.want };         // between rounds the live playbook has long since eased to the lesson
  });
  F.FIGHT.onEnd = L.learnFrom; F.FIGHT.legacy = false;
  return { rounds: out, playbook: { ...F.FIGHT.want } };
}
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
// The tactics the Guards chose, added up: uses, hits and punishments of each, and the share of the most used one.
export function mixOf(rounds) {
  const agg = {};
  for (const r of rounds) for (const [k, v] of Object.entries(r.tactics || {})) {
    const a = agg[k] ??= { uses: 0, hits: 0, punished: 0 };
    a.uses += v.uses; a.hits += v.hits; a.punished += v.punished;
  }
  const all = Object.values(agg).reduce((s, a) => s + a.uses, 0) || 1;
  const top = Object.entries(agg).sort((a, b) => b[1].uses - a[1].uses)[0] || ['none', { uses: 0 }];
  const kinds = Object.values(agg).filter(a => a.uses / all >= 0.05).length;
  return { top: top[0], share: +(top[1].uses / all).toFixed(2), kinds, tactics: agg };
}
export function stats(rounds) {
  const m = mixOf(rounds);
  return { dmg: +mean(rounds.map(r => r.dmg)).toFixed(1), first: +mean(rounds.map(r => r.first)).toFixed(2),
    rate: +mean(rounds.map(r => r.rate)).toFixed(3), won: +mean(rounds.map(r => (r.won ? 1 : 0))).toFixed(2), top: m.top, share: m.share, kinds: m.kinds };
}

// The whole eval: each habit bot on vs off, and the switcher.
export function runEval(N = 24, bots = ['lefty', 'kicker', 'focuser', 'mixed', 'reader']) {
  const res = {};
  // Each condition is run from several seeds and pooled: single rounds vary a lot.
  const seeds = [7, 8, 9, 10, 11, 12], half = Math.max(3, Math.floor(N / 2));
  for (const name of bots) {
    const sched = Array(N).fill(name), run = learn => seeds.map(s0 => series(sched, learn, s0));
    const on = run(true), off = run(false), fast = run('fast'), old = run('legacy'), late = rs => rs.flatMap(r => r.rounds.slice(N - half));
    res[name] = { on: stats(late(on)), fast: stats(late(fast)), off: stats(late(off)), legacy: stats(late(old)),
      onFirst: stats(on.flatMap(r => r.rounds.slice(0, half))), playbook: on[0].playbook, mix: mixOf(late(on)).tactics };
  }
  // The switcher: lefty for N rounds, then righty (dodges the other way, then kicks) for N more.
  const pool = f => seeds.flatMap(f);
  const sw = [...Array(N).fill('lefty'), ...Array(N).fill('righty')], runs = seeds.map(s0 => series(sw, true, s0).rounds);
  res.switch = {
    learnedA: stats(runs.flatMap(r => r.slice(N - half, N))),     // the end of style A: the Guards have her
    justSwitched: stats(runs.flatMap(r => r.slice(N, N + 6))),     // the first rounds of style B
    stayed: stats(pool(s0 => series(Array(N + 6).fill('lefty'), true, s0).rounds.slice(N))),   // the same rounds had she kept style A
    freshFirst: stats(pool(s0 => series(Array(6).fill('righty'), true, s0).rounds)),          // the first rounds of style B against Guards who never met her
    learnedB: stats(runs.flatMap(r => r.slice(2 * N - half))),    // the end of style B: they caught up
    freshB: stats(pool(s0 => series(Array(N).fill('righty'), true, s0).rounds.slice(N - half))),   // the bar: style B learned from scratch
    offB: stats(pool(s0 => series(Array(N).fill('righty'), false, s0).rounds.slice(N - half))),
  };
  return res;
}

// The parry hold swept: is learning still ahead, and is a style switch still safe, either side of the chosen value?
export function sweep(N = 24, holds = [0.5, 0.6, 0.7, 0.8, 0.9], bots = ['lefty', 'kicker']) {
  const was = F.FIGHT.parryHold, out = [];
  for (const h of holds) {
    F.FIGHT.parryHold = h;
    const r = runEval(N, bots);
    out.push({ hold: h, answer: F.answerHold(), ...r, sw: r.switch });
  }
  F.FIGHT.parryHold = was;
  return out;
}

if (import.meta.url === `file://${process.argv[1]}` && process.argv.includes('--sweep')) {
  const N = +(process.env.N || 24);
  console.log(`Parry hold sweep: ${N} rounds, 6 seeds pooled. dmg->W = damage the Guards dealt Wren.`);
  console.log('hold  answer  lefty on  lefty off  W hit% on/off  kicker on  kicker off  B first 6  B fresh first 6  A stayed  B end  B fresh  B off  Wren wins  lefty top');
  for (const x of sweep(N)) {
    const f = v => String(v).padStart(9);
    console.log(`${x.hold.toFixed(2)}  ${x.answer.toFixed(2).padStart(6)} ${f(x.lefty.on.dmg)} ${f(x.lefty.off.dmg)}   ${Math.round(x.lefty.on.rate * 100)}/${Math.round(x.lefty.off.rate * 100)}       ${f(x.kicker.on.dmg)} ${f(x.kicker.off.dmg)} ${f(x.sw.justSwitched.dmg)} ${f(x.sw.freshFirst.dmg)}       ${f(x.sw.stayed.dmg)} ${f(x.sw.learnedB.dmg)} ${f(x.sw.freshB.dmg)} ${f(x.sw.offB.dmg)} ${f(Math.min(x.lefty.on.won, x.sw.justSwitched.won, x.sw.learnedB.won))}  ${x.lefty.on.top} ${Math.round(x.lefty.on.share * 100)}%`);
  }
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const N = +(process.env.N || 24), t0 = Date.now();
  const r = runEval(N);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 1));
  const row = (n, s) => `${n.padEnd(26)} ${String(s.dmg).padStart(7)} ${String(s.first).padStart(9)} ${(s.rate * 100).toFixed(1).padStart(8)}% ${(s.won * 100).toFixed(0).padStart(7)}%   ${(s.top + ' ' + Math.round(s.share * 100) + '%').padEnd(12)} ${s.kinds}`;
  console.log(`Fight eval: ${N} rounds per bot and condition, 3 Guards a round; numbers are the second half of each series, 6 seeds pooled.`);
  console.log(`${'bot / condition'.padEnd(26)} ${'dmg->W'.padStart(7)} ${'1st hit s'.padStart(9)} ${'W hit%'.padStart(9)} ${'W wins'.padStart(8)}   ${'top tactic'.padEnd(12)} kinds>=5%`);
  for (const [n, v] of Object.entries(r)) {
    if (n === 'switch') continue;
    console.log(row(n + ' / learning on', v.on)); console.log(row(n + ' / fast loop only', v.fast));
    console.log(row(n + ' / learning off', v.off)); console.log(row(n + ' / old Guards', v.legacy));
  }
  const s = r.switch;
  console.log(row('switch: end of style A', s.learnedA)); console.log(row('switch: first 6 of style B', s.justSwitched)); console.log(row('style B first 6, new Guards', s.freshFirst)); console.log(row('had she stayed on style A', s.stayed));
  console.log(row('switch: end of style B', s.learnedB)); console.log(row('style B, fresh learning', s.freshB)); console.log(row('style B, learning off', s.offB));
  console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}

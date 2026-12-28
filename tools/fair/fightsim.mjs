// Headless difficulty sim: player archetypes vs Watchers / Warden. Read-only on the repo. Scenarios: tools/fair/run.sh.
// From the Batch H difficulty audit (copied in, so nothing depends on a scratch path).
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = Number(process.env.SEED || 1) | 0;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
Math.random = rnd;
const S = process.env.SRC || new URL('../../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { ATK, TELL, physics, telling, hooks, live } = await import(S + 'combat.js');
const { keys, pressed, endFrame } = await import(S + 'input.js');
const { things } = await import(S + 'things.js');
const F = await import(S + 'mind/fight.js');
const L = await import(S + 'mind/learn.js');
const { setSetting } = await import(S + 'settings.js');
const GUNS = await import(S + 'guns.js'), { updateShots } = GUNS;
const C = { x: 1200, y: 900 };
// TW='{"HURT":{"guard":0},"WARDEN":{"gapFresh":0.12}}': try a balance change without editing the game.
{ const TW = JSON.parse(process.env.TW || '{}'); const CB = await import(S + 'combat.js');
  for (const [k, v] of Object.entries(TW)) { const o = CB[k] || ag[k] || F[k] || (await import(S + 'guns.js'))[k]; if (o) Object.assign(o, v); } }
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

function arena(stage = 4) {
  world.tiles.fill(world.PAVE); world.clearSolids(); things.length = 0;
  Object.assign(G, { started: true, stage, rank: Number(process.env.RANK ?? 3), realm: 'sim', is3d: false, hold: 0, slow: false, ts: 1, hitstop: 0, dip: 0, floaters: [], fx: [], shots: [], registrar: null, residents: [], extras: [], freed: [] });
  G.on = { ...(G.on || {}), playerKO: () => { G.player.ko = 1; }, respawn() {}, registrarDown() {}, wardenDown(t) { t.hp = 0; t.alive = false; } };
  const p = makePlayer(C.x, C.y, { door: C });
  G.player = p; G.ents = [p]; G.ushers = []; G.byId = new Map([['player', p]]);
  keys.clear(); pressed.clear();
  GUNS.resetBolts?.();
  F.resetFight({ learn: true }); F.FIGHT.onEnd = null; L.HALL.ready = false; L.HALL.transport = null;
  if (globalThis.AGG) { F.FIGHT.play.aggression = F.FIGHT.want.aggression = globalThis.AGG; }
  return p;
}
function guard(p, ang, d = 120, o = {}) {
  const u = ag.spawnGuard(p, { quiet: true });
  u.x = p.x + Math.cos(ang) * d; u.y = p.y + Math.sin(ang) * d; u.spawnT = 0; if (!o.roll) u.gun = !!o.gun; u.age = -999; u.facing = ang + Math.PI;
  if (o.lesson) { u.lesson = true; u.dmgMul = F.LESSON.dmg; }
  return u;
}
function warden(p) {
  const r = { ...ag.spawnKeeper ? {} : {} };
  const K = ag.spawnKeeper(); K.x = p.x + 150; K.y = p.y; K.spawnT = 0; return K;
}

// archetypes: rt = reaction (s) to the glint/tell; miss = chance not to react at all
const ARCH = {
  idle: null,
  masher: { rt: 9, miss: 1, strike: 0.22 },
  poor: { rt: 0.34, sd: 0.08, miss: 0.4, strike: 0.3 },
  average: { rt: 0.24, sd: 0.05, miss: 0.15, strike: 0.25 },
  good: { rt: 0.19, sd: 0.04, miss: 0.05, strike: 0.2 },
};

// roll: plain Watchers get their pistols by the game's own roll (act `act`, someone already out); at50: the Warden's
// half-health reinforcement as the game sends it (src/arc.js AT50_SEND, held while she is below AT50_HOLD; an older
// build without them: two, at once).
const ARC = await import(S + 'arc.js').catch(() => ({}));
const AT50 = { send: ARC.AT50_SEND ?? 2, hold: ARC.AT50_HOLD ?? 0 };
// read: the player also reads pistol bolts (Batch I): it sees each one leave the gun and times a dodge to meet it a
// little before it lands (0.15 s, inside the late window), never sooner than its reaction allows; it misses as often
// as it misses a blow. Without it, as before, the model answers blows only and every bolt is left to land.
function run({ agg = 0, cue = 'glint', arch, foes = 1, lesson = false, gun = 0, keeper = false, assist = false, slow = false, T = 90, stage = 4, roll = false, act = 1, at50 = false, read = false }) {
  setSetting('assistTiming', assist); globalThis.AGG = agg;
  const p = arena(stage);
  G.act = act; if (roll) G.freed = [{ id: 'r1' }];
  const us = [];
  let owed = -1;
  for (let i = 0; i < foes; i++) us.push(guard(p, (i / Math.max(1, foes)) * Math.PI * 2 + 0.3, 110 + i * 15, { lesson, roll }));
  for (let i = 0; i < gun; i++) us.push(guard(p, Math.PI + i, 300, { gun: true }));
  let K = keeper ? warden(p) : null;
  const A = ARCH[arch];
  const hits = []; let dodges = 0, perfect = 0, tells = 0, beaten = 0;
  const wasHit = hooks.onHit;
  if (process.env.DEBUG === '3') { const prev = hooks.landed; hooks.landed = (f, tt, dmg) => { if (f === p) console.log('  hit', t.toFixed(2), f.atk.kind, 'dmg', dmg.toFixed(1), 'poise', tt.poise, 'shell', (tt.shell || 0).toFixed(2), 'tac', tt.fm && tt.fm.tac, 'ph', tt.atk.phase, tt.stun > 0 ? 'stun' : ''); if (prev) prev(f, tt, dmg); }; } // DEBUG3
  const seenTell = new Map(); // foe -> planned press time
  let strikeT = 0, t = 0, ko = -1;
  const dt = 1 / 60;
  const scale = slow ? 0.8 : 1;
  for (let f = 0; f < T * 60; f++) {
    t += dt;
    const hpBefore = p.hp;
    // decide input
    const foesLive = G.ents.filter(e => e !== p && live(e) && e.hp > 0);
    if (A) {
      for (const e of foesLive) {
        const W = cue === 'prompt' ? TELL * (assist ? 1.6 : 1) : cue === 'windup' ? 9 : TELL; const tel = e.target === p && e.atk.phase === 'windup' && e.atk.t < W;
        if (tel && !seenTell.has(e.atk)) {
          tells++;
          const react = rnd() < A.miss ? null : t + Math.max(0.1, A.rt + gauss() * (A.sd || 0)) / scale;
          seenTell.set(e.atk, react);
        }
      }
      if (read) for (const s of G.shots) {
        if (!s.foe || s.stopped || seenTell.has(s)) continue;
        const dx = p.x - s.x, dy = p.y - s.y, v = Math.hypot(s.vx, s.vy) || 1;
        if (dx * s.vx + dy * s.vy <= 0) continue;
        tells++;
        const land = Math.max(0, Math.hypot(dx, dy) - p.r) / v / scale;
        seenTell.set(s, rnd() < A.miss ? null : t + Math.max(Math.max(0.1, A.rt + gauss() * (A.sd || 0)) / scale, land - 0.15 + gauss() * (A.sd || 0)));
      }
      let press = false;
      for (const [atk, when] of seenTell) if (when != null && t >= when && t < when + dt * 1.5) press = true;
      if (press) { pressed.add('Space'); dodges++; }
      else {
        strikeT -= dt;
        const tgt = foesLive.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        if (tgt) { p.facing = Math.atan2(tgt.y - p.y, tgt.x - p.x); const d = Math.hypot(tgt.x - p.x, tgt.y - p.y);
          if (d > 45) { // step toward
            keys.clear(); const ang = p.facing; if (Math.cos(ang) > .38) keys.add('KeyD'); if (Math.cos(ang) < -.38) keys.add('KeyA'); if (Math.sin(ang) > .38) keys.add('KeyS'); if (Math.sin(ang) < -.38) keys.add('KeyW');
          } else { keys.clear(); if (strikeT <= 0) { pressed.add('KeyJ'); strikeT = A.strike; } }
        }
      }
    }
    if (at50 && K && owed < 0 && K.hp <= K.maxHp * 0.5) owed = AT50.send;
    if (owed > 0 && p.hp >= AT50.hold) { for (; owed > 0; owed--) guard(p, Math.random() * 6.28, 260); owed = 0; }
    const wdt = dt * scale;
    F.tickFight(wdt);
    for (const u of [...G.ushers]) { if (!u.alive) continue; ag.updateGuard(u, wdt); physics(u, wdt); }
    if (K && K.alive) { ag.updateKeeper(K, wdt); physics(K, wdt); }
    updateShots(wdt, dt);
    const pp = p.perfectT;
    updatePlayer(dt); physics(p, dt); endFrame();
    if (p.perfectT > pp + 0.5) perfect++;
    if (p.hp < hpBefore) {
      // who hit? any foe that just resolved
      const src = G.ents.find(e => e !== p && e.atk && e.atk.phase === 'recover' && Math.abs(e.atk.t - e.atk.total) < dt * 1.5) || null;
      const engagedWind = G.ents.filter(e => e !== p && e.target === p && e.atk && e.atk.phase === 'windup').length;
      let rel = null;
      if (src) rel = Math.abs(Math.atan2(Math.sin(Math.atan2(src.y - p.y, src.x - p.x) - p.facing), Math.cos(Math.atan2(src.y - p.y, src.x - p.x) - p.facing))) * 180 / Math.PI;
      hits.push({ t, dmg: hpBefore - p.hp, kind: src ? src.atk.kind : 'shot?', rel, wind: src ? src.atk.lastWind : null, after: engagedWind });
      if (process.env.DEBUG === '5' && !src) console.log('  bolt', t.toFixed(2), 'perfectT', (p.perfectT || 0).toFixed(2), 'cd', p.dodgeCd.toFixed(2), 'dodge', !!p.dodge, 'stun', (p.stun || 0).toFixed(2), 'atk', p.atk.phase, 'slow', G.slow, 'planned', [...seenTell].filter(([k]) => k.vx !== undefined).slice(-1).map(([k, w]) => w == null ? 'miss' : (w - t).toFixed(2)).join());
    }
    for (const e of G.ents) if (e.atk && e.atk.phase === 'windup' && e.atk.total && e.atk.lastWind !== e.atk.total) e.atk.lastWind = e.atk.total;
    if (process.env.DEBUG) for (const e of G.ents) { if (e === p || !e.atk) continue; const was = e._ph || 'idle', now = e.atk.phase;
      if (was === 'windup' && now !== 'windup') { const k = now === 'recover' ? (p.hp < hpBefore ? 'landed' : 'missed:' + Math.round(Math.hypot(e.x - p.x, e.y - p.y)) + (p.iframes > 0 ? 'i' : '')) : 'broken' + (e.stun > 0 ? ':stun' : ''); DBG[k.split(':')[0]] = (DBG[k.split(':')[0]] || 0) + 1; if (process.env.DEBUG === '2') console.log(t.toFixed(2), e.atk.kind, k, 'poise', e.poise, e.atk.firm ? 'FIRM' : ''); }
      e._ph = now; }
    if (process.env.DEBUG === '4' && f % 15 === 0) console.log(t.toFixed(2), G.ushers.filter(u => u.alive && u.hp > 0).map(u => `${u.id}:${u.fm?.tac}/${u.atk.phase[0]} d${Math.round(Math.hypot(u.x - p.x, u.y - p.y))} h${(u.hold || 0).toFixed(1)} c${(u.cool || 0).toFixed(1)} s${(u.stun || 0) > 0 ? 1 : 0} hp${Math.round(u.hp)}`).join(' | ')); // DEBUG4
    if (p.ko > 0 && ko < 0) { ko = t; break; }
    beaten = G.ushers.filter(u => u.hp <= 0 || !u.alive).length + (K && K.hp <= 0 ? 1 : 0);
    if (foesLive.length === 0 && t > 1) break;
  }
  hooks.onHit = wasHit; if (process.env.DEBUG === '3') hooks.landed = F.landed;
  const kinds = {}; for (const h of hits) kinds[h.kind] = (kinds[h.kind] || 0) + Math.round(h.dmg);
  const behind = hits.filter(h => h.rel != null && h.rel > 100).length;
  const piles = hits.filter((h, i) => i > 0 && h.t - hits[i - 1].t < 0.5).length;
  return { ko: ko < 0 ? null : +ko.toFixed(1), t: +t.toFixed(1), hp: Math.round(p.hp), hits: hits.length, dmg: kinds, behind, piles, dodges, perfect, tells, foesLeft: G.ents.filter(e => e !== p && live(e) && e.hp > 0).length, KhpFrac: K ? +(K.hp / K.maxHp).toFixed(2) : undefined };
}

const DBG = {};
const SC = JSON.parse(process.env.SC || '[]');
const N = Number(process.env.N || 8);
for (const sc of SC) {
  const res = [];
  for (let i = 0; i < N; i++) { seed = 1000 + i * 77; res.push(run(sc)); }
  const kos = res.filter(r => r.ko != null);
  const med = a => a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
  const agg = {};
  for (const r of res) for (const [k, v] of Object.entries(r.dmg)) agg[k] = (agg[k] || 0) + v;
  console.log(JSON.stringify({ sc, koRate: kos.length + '/' + res.length, medKO: med(kos.map(r => r.ko)), medT: med(res.map(r => r.t)), won: res.filter(r => r.foesLeft === 0).length, medHits: med(res.map(r => r.hits)), behindPct: Math.round(100 * res.reduce((s, r) => s + r.behind, 0) / Math.max(1, res.reduce((s, r) => s + r.hits, 0))), hitsAll: res.reduce((s, r) => s + r.hits, 0), pilesAll: res.reduce((s, r) => s + r.piles, 0), pilePct: Math.round(100 * res.reduce((s, r) => s + r.piles, 0) / Math.max(1, res.reduce((s, r) => s + r.hits, 0))), dodges: res.reduce((s, r) => s + r.dodges, 0), perfect: res.reduce((s, r) => s + r.perfect, 0), tells: res.reduce((s, r) => s + r.tells, 0), dmgBy: agg, medDmg: med(res.map(r => Object.values(r.dmg).reduce((a, b) => a + b, 0))), meanDmg: Math.round(res.reduce((s, r) => s + Object.values(r.dmg).reduce((a, b) => a + b, 0), 0) / res.length), gunPct: Math.round(100 * (agg['shot?'] || 0) / Math.max(1, Object.values(agg).reduce((a, b) => a + b, 0))), K: res.map(r => r.KhpFrac).filter(x => x != null).join(','), ...(process.env.DEBUG ? { dbg: { ...DBG } } : {}) })); for (const k in DBG) delete DBG[k];
}
process.exit(0);

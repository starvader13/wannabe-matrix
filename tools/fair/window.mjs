const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = process.env.SRC || new URL('../../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const { newFighter, startAttack, updateAttack, physics, ATK, TELL } = await import(S + 'combat.js');
const { keys, pressed, endFrame } = await import(S + 'input.js');
const { things } = await import(S + 'things.js');
const { setSetting } = await import(S + 'settings.js');
await import(S + 'agents.js');
function trial(kind, lead, dir, assist) {
  setSetting('assistTiming', assist);
  world.tiles.fill(world.PAVE); world.clearSolids(); things.length = 0;
  Object.assign(G, { started: true, stage: 4, rank: 3, realm: 'sim', is3d: false, hold: 0, slow: false, ts: 1, hitstop: 0, dip: 0, floaters: [], fx: [], shots: [], residents: [], extras: [], freed: [] });
  G.on = { ...(G.on||{}), playerKO() {}, respawn() {} };
  const p = makePlayer(1200, 900, { door: { x: 1200, y: 900 } }); p.facing = 0;
  const e = newFighter(kind === 'reg' || kind === 'slam' ? 'registrar' : 'usher', 1200 + 40, 900, { target: p, hp: 999, maxHp: 999 });
  e.facing = Math.PI; G.player = p; G.ents = [p, e]; G.ushers = []; G.byId = new Map([['player', p]]); keys.clear(); pressed.clear();
  startAttack(e, kind, Math.PI);
  const dt = 1 / 120, impact = ATK[kind].wind; let t = 0, perfect = false;
  const pressAt = impact - lead;
  let pressedOnce = false;
  while (t < impact + 0.3) {
    keys.clear();
    if (dir === 'side') keys.add('KeyS'); else if (dir === 'back') keys.add('KeyD'); else if (dir === 'in') keys.add('KeyA');
    if (!pressedOnce && t >= pressAt) { pressed.add('Space'); pressedOnce = true; }
    if (dir === 'none') keys.clear();
    updateAttack(e, dt); physics(e, dt);
    const pp = p.perfectT; updatePlayer(dt); physics(p, dt); endFrame();
    if (p.perfectT > pp + .5) perfect = true;
    t += dt;
  }
  return { hit: p.hp < 100, perfect };
}
for (const kind of ['npc', 'usher', 'usher2', 'snap', 'reg', 'slam']) for (const assist of [false, true]) for (const dir of ['side', 'back', 'none']) {
  const row = [];
  for (let lead = 0.02; lead <= Math.min(ATK[kind].wind, 0.9); lead += 0.04) { const r = trial(kind, lead, dir, assist); row.push(lead.toFixed(2) + (r.hit ? 'X' : r.perfect ? '*' : 'o')); }
  console.log(kind.padEnd(6), 'wind', ATK[kind].wind, assist ? 'A' : '-', dir.padEnd(4), row.join(' '));
}
process.exit(0);

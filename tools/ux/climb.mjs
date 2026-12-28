// Climbing on a held Space in the real loop (Batch J, the backlog: "Climbing with held Space not exercised in a full
// game loop"). A headless bot boots the game as tools/ux/sim.mjs does (the generated district, its street furniture,
// residents, the story at step 4), then, at real building faces in each of the three districts, holds W and Space into
// the wall in five ways and times it:
//   still      from a standstill, 30 px off the face: the press is a dodge into the wall, held, so she climbs
//   run        from a run, 230 px back: Space held the whole way (the run), into the face
//   chased     both of those with a real Watcher (spawnGuard, its own mind) after her from 250-300 px behind
//   blow       a Watcher beside her at the wall, its blow in its tell as she gets there: she must wall-kick, not climb
// Climb rows: success = she starts the climb within 3 s and ends on the roof. Blow rows: success = a wall kick and no
// climb. Times: from the first Space press to the climb's start (p.climb), and from reaching the face to it.
//
//   node tools/ux/climb.mjs                 seeds 1, 2 and 7, a table and a summary (each seed in its own process)
//   SEED=n node tools/ux/climb.mjs --one    one seed, JSON rows on stdout (what the table is made of)
//   RANK=1|2|3                              her rank (default 2: the wall kick is hers)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ONE = process.argv.includes('--one');
if (!ONE) {
  const seeds = (process.env.SEEDS || '1,2,7').split(',').map(Number);
  const rows = [];
  for (const s of seeds) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--one'], { env: { ...process.env, SEED: String(s) }, encoding: 'utf8', maxBuffer: 1 << 26 });
    if (r.status !== 0) { console.log(`seed ${s}: failed\n${r.stderr.slice(-3000)}`); process.exitCode = 1; continue; }
    const line = r.stdout.trim().split('\n').pop();
    rows.push(...JSON.parse(line));
  }
  const kinds = ['still', 'run', 'still+chased', 'run+chased', 'blow'];
  console.log('seed  area    spot                kind           ok   press>climb  wall>climb (s)  note');
  for (const r of rows) console.log(`${String(r.seed).padEnd(5)} ${r.area.padEnd(7)} ${r.spot.padEnd(19)} ${r.kind.padEnd(14)} ${r.ok ? 'yes' : 'NO '}  ${r.t == null ? '     -     ' : r.t.toFixed(2).padStart(9) + '  '} ${r.wall == null ? '      -       ' : r.wall.toFixed(2).padStart(9) + '     '} ${r.note || ''}`);
  console.log('\nsummary');
  for (const k of kinds) {
    const rs = rows.filter(r => r.kind === k), ok = rs.filter(r => r.ok), ts = ok.map(r => r.t).filter(t => t != null).sort((a, b) => a - b);
    const med = ts.length ? ts[Math.floor(ts.length / 2)] : null;
    const ws = ok.map(r => r.wall).filter(t => t != null).sort((a, b) => a - b), wm = ws.length ? ws[Math.floor(ws.length / 2)] : null;
    console.log(`  ${k.padEnd(14)} ${ok.length}/${rs.length} ok` + (ts.length ? `   press>climb min ${ts[0].toFixed(2)}  median ${med.toFixed(2)}  max ${ts[ts.length - 1].toFixed(2)} s` : '') +
      (ws.length ? `   wall>climb median ${wm.toFixed(2)}  max ${ws[ws.length - 1].toFixed(2)} s` : ''));
  }
  const bad = rows.filter(r => !r.ok);
  if (bad.length) process.exitCode = 1;
  process.exit();
}

/* ---------- one seed ---------- */

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const SEED = Number(process.env.SEED || 7) | 0;
let seed = SEED;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const RANK = Number(process.env.RANK || 2);
const S = new URL('../../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { keys, pressed, endFrame, holdTick, hold } = await import(S + 'input.js');
const { makePlayer, updatePlayer, resetAction, threatened } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, TELL } = await import(S + 'combat.js');
const { initStory, updateStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { areaAt, AREAS } = await import(S + 'civic.js');
const { T, W, H, BUILD, PAVE, PLAZA, tileAt, walkPx, openAt } = world;

world.gen(); G.view.w = 1000; G.view.h = 600;
world.layStreetSolids?.();
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;
Object.assign(G, { stage: 4, realm: 'sim', control: 'wren', is3d: true, rank: RANK, dialog: null, fade: null, help: false });
G.op.unlocked = true; G.story = G.story || {};

// Faces: a building tile with 8 tiles of open pavement/plaza straight out from it (room to run up), the tile beside
// it on both sides building too (a real face, not a corner). Spread over the three districts, a few each.
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const open = t => t === PAVE || t === PLAZA;          // (the foot of the face)
function faces() {
  const out = { 0: [], 1: [], 2: [] };
  for (let ty = 3; ty < H - 3; ty++) for (let tx = 3; tx < W - 3; tx++) {
    if (tileAt(tx, ty) !== BUILD) continue;
    for (const [dx, dy] of DIRS) {            // (dx, dy): the way she runs to reach this tile
      if (!open(tileAt(tx - dx, ty - dy))) continue;           // pavement at the foot of the face
      if (tileAt(tx + dy, ty + dx) !== BUILD || tileAt(tx - dy, ty - dx) !== BUILD) continue;
      // The face: the tile's edge she meets; she starts on the line through the tile's middle.
      const cx = (tx + 0.5) * T, cy = (ty + 0.5) * T;
      const face = { x: cx - dx * T / 2, y: cy - dy * T / 2, dx, dy, tx, ty };
      // Room to run up: every 16 px of the 240 px straight out from it open (pavement, a crossing, the road: the
      // traffic is not running), clear of the street's furniture.
      let run = true;
      for (let g = 14; g <= 240 && run; g += 16) { const x = face.x - dx * g, y = face.y - dy * g; run = walkPx(x, y) && openAt(x, y, p.r + 2); }
      if (!run) continue;
      out[areaAt(cx)].push(face);
    }
  }
  return out;
}
const all = faces();
const pick = list => { const n = Math.min(3, list.length), got = []; for (let i = 0; i < n; i++) got.push(list[Math.floor((i + 0.5) * list.length / n)]); return got; };

function clearStreet() {
  for (const u of [...G.ushers]) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  G.ushers.length = 0; G.heat.clear(); G.registrar = null;
}
function place(face, gap) {
  clearStreet();
  resetAction(p, true);
  Object.assign(p, { x: face.x - face.dx * gap, y: face.y - face.dy * gap, vx: 0, vy: 0, kx: 0, ky: 0, roof: false, roofHeight: 0, climb: null, dodge: null, wallRun: null, landing: null,
    stamina: 100, winded: false, hp: p.maxHp, ko: 0, stun: 0, iframes: 0, focusOn: false, dodgeCd: 0, gear: 0, facing: Math.atan2(face.dy, face.dx), away: false, hidden: false });
  G.moveYaw = Math.atan2(face.dy, face.dx);
  keys.clear(); pressed.clear?.(); hold.space = 0; endFrame();
}
function step(dt) {
  holdTick(dt, 'play');
  updatePlayer(dt); physics(p, dt);
  for (const r of G.residents) { if (r.dying) continue; ag.updateResident(r, dt); physics(r, dt); }
  for (const u of G.ushers) { ag.updateGuard(u, dt); physics(u, dt); }
  updateStory(dt);
  G.dialog = null; G.fade = null; G.banner = null;           // (nothing of the story's stops the bot's run)
  G.t += dt; endFrame();
}
function watcher(face, back, side = 0) {
  const u = ag.spawnGuard(p, { quiet: true });
  u.x = p.x - face.dx * back + face.dy * side; u.y = p.y - face.dy * back + face.dx * side;
  if (!walkPx(u.x, u.y)) { u.x = p.x - face.dx * back; u.y = p.y - face.dy * back; }
  u.spawnT = 0; u.target = p; u.host = null; u.gun = false;
  return u;
}

function trial(face, kind) {
  const running = kind.startsWith('run'), gap = running ? 230 : 30;
  place(face, gap);
  let u = null;
  if (kind.endsWith('chased')) u = watcher(face, 250 + Math.random() * 50, 0);
  keys.add('KeyW'); keys.add('Space'); pressed.add('Space');
  const dt = 1 / 60;
  let tClimb = null, tWall = null, kick = false, blowSet = false, roof = false, note = '';
  const dist = () => (face.x - p.x) * face.dx + (face.y - p.y) * face.dy;
  for (let i = 0; i < 60 * 6; i++) {
    if (kind === 'blow' && !blowSet && dist() < p.r + 14) {
      // A Watcher at her side, its blow in its tell, aimed at her: the moment she reaches the wall.
      u = watcher(face, 0, 26); u.x = p.x + face.dy * 26 - face.dx * 6; u.y = p.y + face.dx * 26 - face.dy * 6;
      u.atk = { ...u.atk, phase: 'windup', t: TELL * 0.8, total: 0.5, kind: 'jab' }; u.facing = Math.atan2(p.y - u.y, p.x - u.x);
      blowSet = true;
      if (!threatened(p)) note = 'blow set but not threatening';
    }
    step(dt);
    if (p.wallRun) kick = true;
    if (tWall == null && dist() < p.r + 6) tWall = (i + 1) * dt;      // at the face
    if (p.climb && tClimb == null) tClimb = (i + 1) * dt;
    if (tClimb != null && !p.climb) { roof = !!p.roof; break; }
    if (kind === 'blow' && (kick || tClimb != null) && i > 30) break;
    if (tClimb == null && i > 60 * 3 && kind !== 'blow') break;
  }
  keys.clear();
  if (kind === 'blow') return { kind, ok: kick && tClimb == null, t: null, note: note || (tClimb != null ? 'climbed under a blow' : kick ? '' : blowSet ? 'no kick' : 'never reached the wall') };
  const ok = tClimb != null && roof && !kick;
  return { kind, ok, t: tClimb, wall: tClimb != null && tWall != null ? Math.max(0, tClimb - tWall) : null, note: ok ? (u ? `watcher ${Math.round(Math.hypot(u.x - p.x, u.y - p.y))} px at the end` : '') : tClimb == null ? `no climb (at ${Math.round(dist())} px from the face, dodge ${!!p.dodge}, stamina ${Math.round(p.stamina)}${kick ? ', wall kick' : ''})` : !roof ? 'climb did not reach the roof' : 'wall kick first' };
}

const rows = [];
for (const a of [0, 1, 2]) for (const face of pick(all[a])) for (const kind of ['still', 'run', 'still+chased', 'run+chased', 'blow']) {
  const r = trial(face, kind);
  rows.push({ seed: SEED, area: AREAS[a], spot: `${face.tx},${face.ty} ${['S', 'N', 'E', 'W'][DIRS.findIndex(d => d[0] === face.dx && d[1] === face.dy)]}`, ...r });
}
console.log(JSON.stringify(rows));

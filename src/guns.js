// Recall pistols. Shades carry them; Iris can take one off a beaten Shade.
// Bolts are slow and visible on purpose: the point is to see them coming and step between them.
import { G, emit } from './state.js';
import { roomAt } from './world.js';
import { hooks, targetable, interrupt } from './combat.js';
import { sfx } from './audio.js';
import { mod } from './deep.js';
import { raised } from './roofs.js';
import { thingAt, strikeThing } from './things.js';

const hostile = e => e.kind === 'usher' || e.kind === 'registrar';

// sx, sy: where the bolt left the gun, so its trail is never drawn longer than the way it has come.
// shotYaw: the way the shooter fired, kept so the arm can stay on it while the legs go elsewhere.
export function fire(owner, angle, speed, dmg) {
  const x = owner.x + Math.cos(angle) * 14, y = owner.y + Math.sin(angle) * 14;
  G.shots.push({ x, y, sx: x, sy: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, owner, dmg, t: 0, life: 2.6, foe: hostile(owner) });
  G.fx.push({ type: 'ring', x, y, r: 2, t: 0, life: 0.18, color: hostile(owner) ? '#ffffff' : '#ffb35c', owner, muzzle: true });
  owner.shotYaw = angle;
  sfx('shot', owner);
  emit('noise', 'shot', owner.x, owner.y, { who: owner });         // heard right across the district
}

// Is a bolt about to hit Iris? A dodge at this moment is a late dodge, and opens time up.
export function boltNear(p) {
  for (const s of G.shots) {
    if (!s.foe || s.stopped) continue;
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
    if (d < 78 && dx * s.vx + dy * s.vy > 0) return true;
  }
  return false;
}

function spark(s, color) {
  for (let i = 0; i < 5; i++) { const a = Math.random() * 6.283, v = 60 + Math.random() * 140; G.fx.push({ type: 'spark', x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.25, color }); }
}

// rdt: real seconds. A bolt held by Stop hangs on the same clock as Stop itself, so they let go together.
export function updateShots(dt, rdt = dt) {
  const p = G.player;
  for (const s of G.shots) {
    s.t += dt;
    // Stop (F), or Argus's freeze: bolts hang in the air while it lasts, then drop and roll on the pavement.
    // Once Iris can Stop, a bolt that comes close in bullet time stops by itself, an arm's length from her face.
    const near = s.foe && !s.stopped && G.rank >= 4 && p.perfectT > 0 && Math.hypot(p.x - s.x, p.y - s.y) < 70;
    if (s.foe && !s.stopped && (G.hold > 0 || near)) {
      s.stopped = true; s.vx = s.vy = 0; s.hang = near ? 2.2 : Math.max(1.2, G.hold); s.life = s.t + s.hang + 1.4;
      s.spin = Math.random() * 6.283; sfx('stopBolt');
    }
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.stopped) {
      if (s.hang > 0) { s.hang -= rdt; s.spin += dt * 0.6; continue; }
      // falling: 0.62 tiles up, down to the stone in about a third of a second, then a short roll
      s.fallT = (s.fallT || 0) + dt;
      if (!s.landed && s.fallT > 0.32) { s.landed = true; sfx('clink', s); }
      continue;
    }
    if (!roomAt(s.x, s.y, 1)) { spark(s, '#cfd8dc'); s.t = s.life; continue; }
    // Cars and shelters stop a bolt. The first one through a shelter takes the glass with it.
    const wall = thingAt(s.x, s.y, 1, 'cover');
    if (wall && wall !== s.from && !(wall.kind === 'bus_stop' && wall.hurt > 0)) { const v = Math.hypot(s.vx, s.vy) || 1; spark(s, '#ffd9a0'); strikeThing(wall, s.x, s.y, s.vx / v, s.vy / v, 0.2); s.t = s.life; continue; }
    const targets = s.foe ? [p, ...G.allies] : G.ents.filter(hostile);
    for (const t of targets) {
      if (!targetable(t) || t.leaving || t.roof || (t.kind === 'player' && raised(t)) || t.iframes > 0 || Math.hypot(t.x - s.x, t.y - s.y) > t.r + 5) continue;
      const dmg = s.dmg * (s.owner ? mod(s.owner, 'fist') : 1) / mod(t, 'skin');
      t.hp -= dmg; t.lastHitBy = s.owner; t.hitFlash = 0.12;
      const d = Math.hypot(s.vx, s.vy) || 1;
      t.kx += s.vx / d * 90; t.ky += s.vy / d * 90;
      if (t.kind !== 'registrar') { t.stun = Math.max(t.stun, t === p ? 0.3 : 0.4); interrupt(t); }
      if (t === p) G.shake = Math.max(G.shake, 4);       // the stun breaks whatever she was doing, and says so
      G.floaters.push({ x: t.x, y: t.y, up: 16, owner: t, text: String(Math.max(1, Math.round(dmg))), t: 0, life: 0.7, tone: 'dmg' });
      spark(s, s.foe ? '#ffffff' : '#ffb35c'); sfx('hit');
      if (hooks.onHit) hooks.onHit(s.owner, t, { dmg: s.dmg }, 'shot');
      s.t = s.life;
      break;
    }
  }
  if (G.shots.some(s => s.t >= s.life)) G.shots = G.shots.filter(s => s.t < s.life);
}

import { G } from './state.js';
import { arrange, inChannel, FLOAT_GOLD } from './ui/callouts.js';
import { view, onView } from './view.js';
import { T, W, H, PW, PH, tiles, ROAD, PAVE, GRASS, PLAZA, buildings, trees, plaza } from './world.js';
import { clamp, mulberry, TAU } from './util.js';
import { ATK, blowLook } from './combat.js';
import { PISTOL } from './guns.js';
import { drawHUD } from './ui.js';
import { drawHall } from './hall.js';
import { drawHackWorld } from './ui/feed.js';
import { minuteHand } from './script/spine.js';
import { propOf } from './street.js';
import { CLIMB, climbHeight, wallRise, kickHeight } from './traversal.js';
import { flatNotices } from './ui/civic.js';

const CYAN = '#2aa7c9', CORAL = '#e0604a';
const HOME_TINT = ['#f4b6a6', '#f6d58e', '#a9d3d0', '#c9b6e4', '#f2c1d8', '#b8d4f0'];
const TYPE_COL = { cafe: '#f08a5d', workshop: '#7fb7be', office: '#9aa5d8', arcade: '#e86a92' };
const LABEL = { cafe: 'CAFÉ', workshop: 'WORKSHOP', office: 'OFFICE', arcade: 'ARCADE' };
const SIGN = '"Avenir Next", "Futura", "Helvetica Neue", Arial, sans-serif';

let cv, ctx, map, blue, mini;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// The city as residents see it: sun-bleached pastels in a permanent golden hour.
function makeMap() {
  const c = canvas(PW, PH), x = c.getContext('2d'), rng = mulberry(11);
  x.fillStyle = '#dcc6aa'; x.fillRect(0, 0, PW, PH);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const t = tiles[ty * W + tx], px = tx * T, py = ty * T;
    if (t === ROAD) {
      if (ty % 13 === 1 && tx % 15 >= 3) { x.fillStyle = '#efe0c8'; x.fillRect(px + 8, py + 14, 16, 4); }
      if (tx % 15 === 1 && ty % 13 >= 3) { x.fillStyle = '#efe0c8'; x.fillRect(px + 14, py + 8, 4, 16); }
      continue;
    }
    if (t === PLAZA) { x.fillStyle = (tx + ty) % 2 ? '#f8ecd9' : '#f1dfc4'; x.fillRect(px, py, T, T); continue; }
    if (t === PAVE) {
      x.fillStyle = '#f4e5cf'; x.fillRect(px, py, T, T);
      x.strokeStyle = 'rgba(200,170,130,0.25)'; x.lineWidth = 1; x.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      continue;
    }
    // grass, and the ground under trees and buildings
    x.fillStyle = t === GRASS || t === 4 ? '#bcdba3' : '#f4e5cf'; x.fillRect(px, py, T, T);
    if (t === GRASS || t === 4) for (let i = 0; i < 3; i++) {
      x.fillStyle = rng() < 0.5 ? 'rgba(255,255,220,0.35)' : 'rgba(110,160,100,0.25)';
      x.fillRect(px + rng() * 28, py + rng() * 28, 3, 3);
    }
  }
  // long late-afternoon shadows first, then the things casting them
  x.fillStyle = 'rgba(140,80,50,0.17)';
  for (const b of buildings) {
    x.beginPath(); x.moveTo(b.x, b.y + b.ph); x.lineTo(b.x + b.pw, b.y + b.ph); x.lineTo(b.x + b.pw, b.y);
    x.lineTo(b.x + b.pw + 26, b.y + 18); x.lineTo(b.x + b.pw + 26, b.y + b.ph + 18); x.lineTo(b.x + 26, b.y + b.ph + 18); x.closePath(); x.fill();
  }
  const tw = plaza.tower;
  x.beginPath(); x.moveTo(tw.x - 32, tw.y + 32); x.lineTo(tw.x + 32, tw.y + 32); x.lineTo(tw.x + 32, tw.y - 32);
  x.lineTo(tw.x + 110, tw.y + 22); x.lineTo(tw.x + 110, tw.y + 86); x.lineTo(tw.x + 46, tw.y + 86); x.closePath(); x.fill();
  for (const t of trees) { x.beginPath(); x.ellipse(t.x + 9, t.y + 8, 15 * t.s, 10 * t.s, 0.5, 0, TAU); x.fill(); }

  for (const b of buildings) {
    const col = TYPE_COL[b.type] || HOME_TINT[b.tint];
    x.fillStyle = col; x.fillRect(b.x, b.y, b.pw, b.ph);
    x.fillStyle = 'rgba(255,255,255,0.28)'; x.fillRect(b.x + 6, b.y + 6, b.pw - 12, b.ph - 12);
    x.strokeStyle = 'rgba(90,60,50,0.28)'; x.lineWidth = 2; x.strokeRect(b.x + 1, b.y + 1, b.pw - 2, b.ph - 2);
    x.beginPath(); x.moveTo(b.x + 6, b.y + b.ph / 2); x.lineTo(b.x + b.pw - 6, b.y + b.ph / 2); x.stroke();
    x.fillStyle = 'rgba(70,45,40,0.7)'; x.fillRect(b.x + b.pw / 2 - 9, b.y + b.ph - 5, 18, 5);       // door
    if (b.type === 'cafe') for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#fff4e0' : '#d9603d'; x.fillRect(b.x + i * 16, b.y + b.ph, 16, 7); }
    if (LABEL[b.type]) {
      x.font = `700 11px ${SIGN}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      const lw = x.measureText(LABEL[b.type]).width + 14;
      x.fillStyle = '#3a2e2a'; x.beginPath(); x.roundRect(b.x + b.pw / 2 - lw / 2, b.y + b.ph / 2 - 9, lw, 18, 4); x.fill();
      x.fillStyle = '#fbf3e4'; x.fillText(LABEL[b.type], b.x + b.pw / 2, b.y + b.ph / 2 + 1);
    }
  }
  x.fillStyle = '#e8c07a'; x.fillRect(tw.x - 32, tw.y - 32, 64, 64);
  x.fillStyle = 'rgba(255,255,255,0.3)'; x.fillRect(tw.x - 25, tw.y - 25, 50, 50);
  x.strokeStyle = 'rgba(90,60,50,0.35)'; x.lineWidth = 2; x.strokeRect(tw.x - 31, tw.y - 31, 62, 62);
  for (const t of trees) {
    x.fillStyle = '#7fb685'; x.beginPath(); x.arc(t.x, t.y, 14 * t.s, 0, TAU); x.fill();
    x.fillStyle = '#a3d0a0'; x.beginPath(); x.arc(t.x - 4 * t.s, t.y - 4 * t.s, 8 * t.s, 0, TAU); x.fill();
  }
  return c;
}

// The city as Lethe stores it: a technical drawing. Shown through the seams.
function makeBlueprint() {
  const c = canvas(PW, PH), x = c.getContext('2d');
  x.fillStyle = '#f2f7f8'; x.fillRect(0, 0, PW, PH);
  x.strokeStyle = 'rgba(42,167,201,0.13)'; x.lineWidth = 1;
  x.beginPath();
  for (let i = 0; i <= W; i++) { x.moveTo(i * T + 0.5, 0); x.lineTo(i * T + 0.5, PH); }
  for (let i = 0; i <= H; i++) { x.moveTo(0, i * T + 0.5); x.lineTo(PW, i * T + 0.5); }
  x.stroke();
  x.strokeStyle = CYAN; x.lineWidth = 1.5; x.font = '10px Menlo, monospace'; x.fillStyle = CYAN; x.textAlign = 'left'; x.textBaseline = 'top';
  x.setLineDash([6, 5]);
  for (let by = 0; by < 4; by++) for (let bx = 0; bx < 5; bx++) x.strokeRect((bx * 15 + 3) * T, (by * 13 + 3) * T, 12 * T, 10 * T);
  x.setLineDash([]);
  buildings.forEach((b, i) => {
    x.strokeRect(b.x, b.y, b.pw, b.ph);
    x.beginPath(); x.moveTo(b.x, b.y); x.lineTo(b.x + b.pw, b.y + b.ph); x.moveTo(b.x + b.pw, b.y); x.lineTo(b.x, b.y + b.ph); x.stroke();
    x.fillText(`${b.type.toUpperCase()}_${String(i).padStart(2, '0')}`, b.x + 4, b.y + 4);
  });
  for (const t of trees) { x.beginPath(); x.arc(t.x, t.y, 13 * t.s, 0, TAU); x.stroke(); }
  x.strokeRect(plaza.tower.x - 32, plaza.tower.y - 32, 64, 64);
  x.fillText('CLOCK_REF', plaza.tower.x - 30, plaza.tower.y + 36);
  return c;
}

function makeMini() {
  const s = 1 / 14, c = canvas(Math.round(PW * s), Math.round(PH * s));
  c.getContext('2d').drawImage(map, 0, 0, c.width, c.height);
  c.scale = s;
  return c;
}

// The 3D view borrows this for the corner map.
export function miniMap() { map = map || makeMap(); return makeMini(); }

function resize() {
  // Cap the number of pixels drawn each frame: a full Retina canvas is four times the work for little gain here.
  const dpr = Math.min(2, window.devicePixelRatio || 1, Math.max(1, Math.sqrt(2.0e6 / (view.w * view.h))));
  cv.width = Math.round(view.w * dpr); cv.height = Math.round(view.h * dpr);
  G.dpr = dpr; G.Z = clamp(view.h / 600, 1.1, 2.2);
  G.view.w = view.w / G.Z; G.view.h = view.h / G.Z;
}

export function initRender(canvasEl) {
  cv = canvasEl; ctx = cv.getContext('2d');
  map = map || makeMap(); blue = makeBlueprint(); mini = makeMini();
  resize();
  onView(resize);
}

const inSeam = e => G.seams.some(s => e.x > s.x && e.x < s.x + s.w && e.y > s.y && e.y < s.y + s.h);

function palette(e) {
  switch (e.kind) {
    case 'player': return { coat: '#ff8a1f', head: '#2c2320', fist: '#c98d62', stripe: '#ffe14d' };
    case 'ally': return { coat: e.color, head: e.hair, fist: e.skin, stripe: '#ffe14d' };
    case 'oda': return { coat: '#f6c21c', head: '#e9e4dc', fist: '#d9a47a', stripe: '#ff8a1f' };
    case 'usher': {                              // a taken-over resident keeps their own hair
      const P = { coat: '#fbf9f2', head: e.host ? e.host.hair : '#fbf9f2', fist: '#fbf9f2', line: '#aab3b8' };
      if (e.variant === 'caller') { P.coat = '#f3dc9c'; P.stripe = '#2b2b30'; }
      else if (e.variant === 'bulwark') { P.coat = '#dfe2e4'; P.fist = '#eceeef'; P.stripe = '#2b2b30'; P.scale = 1.2; }
      return P;
    }
    case 'registrar': return { coat: '#1f2a44', head: '#f4f1ea', fist: '#f4f1ea', stripe: '#f4f1ea' };
    default: return { coat: e.color, head: e.hair, fist: e.skin, line: e.bot ? CYAN : undefined };
  }
}

const HELD = { phone: [4, 8, '#1d2026'], cup: [5, 5, '#f3efe6'], form: [6, 8, '#f8f5ec'], box: [8, 8, '#a87a4a'] };
// Drawn larger the higher she is: on a roof, mid-leap, on the way up a wall and over its edge, off a wall at a Shade,
// and coming down off a roof (or a wall) to the street.
function heightScale(e) {
  if (e.climb) { const u = clamp(e.climb.t / e.climb.total, 0, 1); return 1 + .2 * clamp(climbHeight(u, e.climb.h) / e.climb.h, 0, 1.08); }
  if (e.wallRun) return 1 + .1 * wallRise(clamp(e.wallRun.t / e.wallRun.total, 0, 1));
  if (e.wallOff) return 1 + .1 * kickHeight(e.wallOff.t, e.wallOff.h0);
  if (e.dropT > 0 && e.dropTotal) { const u = 1 - e.dropT / e.dropTotal; return 1 + .2 * clamp(e.dropFrom != null ? e.dropFrom / CLIMB.flat : 1, 0, 1) * (1 - u * u); }
  return e.roof ? (e.dodge && e.dodge.leap ? 1.42 : 1.2) : 1;
}

function drawFighter(e, wire) {
  const r = e.r, pal = palette(e), a = e.atk, A = a.kind ? ATK[a.kind] : null;
  const fading = e.dying ? 1 - e.dying : 1;
  wire = wire || e.spawnT > 0 || e.dying > 0;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.globalAlpha = fading;
  const high = heightScale(e);                                                // up on a roof, or higher still mid-leap
  if (!wire) { ctx.fillStyle = 'rgba(120,70,40,0.24)'; ctx.beginPath(); ctx.ellipse(8 * (high > 1 ? 2.6 * high : 1), 7 * (high > 1 ? 2.6 * high : 1), r * 1.3, r * 0.8, 0.5, 0, TAU); ctx.fill(); }
  if (high > 1) ctx.scale(high, high);
  if (pal.scale && e.r < 12) ctx.scale(pal.scale, pal.scale);      // a Bulwark is drawn large even if its radius was not raised
  ctx.rotate(e.facing);

  // Enemy wind-ups show where the blow will land, so the player can read and dodge them.
  if (e.kind !== 'player' && a.phase === 'windup' && A) {
    const prog = 1 - a.t / a.total, R = A.range + 8;
    ctx.fillStyle = `rgba(214,60,50,${0.12 + prog * 0.22})`;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, -A.arc, A.arc); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(214,60,50,${0.5 + prog * 0.5})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, R * prog, -A.arc, A.arc); ctx.stroke();
  }

  const wind = a.phase === 'windup' ? 1 - a.t / a.total : 0;
  const rec = a.phase === 'recover' ? a.t / a.total : 0;
  const ext = a.phase === 'windup' ? wind : rec;
  const swing = e.moving ? Math.sin(e.animT) * 3.5 : 0;
  let lx = r * 0.45 + swing, rx = r * 0.45 - swing;
  const k = blowLook(a.kind);
  if (k === 'jab' || k === 'uppercut') lx += ext * 20;
  else if (k === 'cross' || k === 'hook') rx += ext * 24;
  else if (k === 'palm') { lx += ext * 24; rx += ext * 24; }
  else if (k === 'npc' || k === 'usher' || k === 'reg') { if (a.phase === 'windup') rx -= wind * 7; else rx += rec * 24; }

  // sweeping kicks leave an arc behind them
  if (a.phase === 'recover' && A && (k === 'round' || k === 'sweep' || k === 'slam' || k === 'flykick' || k === 'wallkick')) {
    ctx.strokeStyle = e.kind === 'player' ? `rgba(255,225,77,${rec * 0.9})` : `rgba(214,60,50,${rec * 0.8})`;
    ctx.lineWidth = 7 * rec + 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, A.range - 6, -A.arc * (1 - rec * 0.2), A.arc); ctx.stroke();
  }

  const fill = c => { if (wire) { ctx.strokeStyle = CYAN; ctx.lineWidth = 1.3; ctx.stroke(); } else { ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : c; ctx.fill(); if (pal.line) { ctx.strokeStyle = pal.line; ctx.lineWidth = 1; ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]); } } };
  // A cup, a form, a box or a phone held out in front (src/street.js): both hands come in to hold it, unless a blow
  // has them; a phone held up to film is raised in both hands, its screen lit.
  const held = e.kind === 'resident' && !wire && !e.dying ? propOf(e) : null, hold = held && !k && a.phase === 'idle';
  const hy = hold ? r * 0.38 : r * 0.95;
  if (hold) { lx = rx = r * (held === 'phone' ? 1.15 : 0.95); }
  ctx.beginPath(); ctx.arc(lx, -hy, r * 0.34, 0, TAU); fill(pal.fist);
  ctx.beginPath(); ctx.arc(rx, hy, r * 0.34, 0, TAU); fill(pal.fist);
  ctx.beginPath(); ctx.ellipse(0, 0, r * 0.74, r * 1.12, 0, 0, TAU); fill(pal.coat);
  if (pal.stripe && !wire) { ctx.fillStyle = pal.stripe; ctx.fillRect(-r * 0.2, -r * 1.05, r * 0.3, r * 2.1); }
  ctx.beginPath(); ctx.arc(r * 0.14, 0, r * 0.56, 0, TAU); fill(pal.head);
  if (hold) {
    const [w, h, c] = HELD[held], x = held === 'phone' ? r * 1.35 : r * 1.05;
    if (held === 'phone') { ctx.fillStyle = 'rgba(150,200,255,0.35)'; ctx.beginPath(); ctx.arc(x + 3, 0, 7, -0.9, 0.9); ctx.lineTo(x, 0); ctx.fill(); }
    ctx.fillStyle = c; ctx.strokeStyle = held === 'phone' ? '#9fd0ff' : '#3a2e2a'; ctx.lineWidth = 1;
    ctx.fillRect(x - w / 2, -h / 2, w, h); ctx.strokeRect(x - w / 2, -h / 2, w, h);
  }
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = fading;
  // Residents Lethe is playing carry a small marker. They all bob in perfect unison.
  if (e.kind === 'resident' && e.dazed && !wire) {      // awake and lost: no marker from Lethe, just a question
    ctx.fillStyle = e.follow ? '#2f8f5b' : '#d9822b'; ctx.font = `800 13px ${SIGN}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(e.follow ? '››' : '?', e.x + (e.follow ? 0 : Math.sin(G.t * 9 + e.x) * 1.5), e.y - r - 13);
  } else if (e.kind === 'resident' && e.bot && !wire) { // stand-ins carry a hollow square: nobody home
    const my = e.y - r - 13 + Math.sin(G.t * 2) * 1.5;
    ctx.strokeStyle = CYAN; ctx.lineWidth = 1.5; ctx.strokeRect(e.x - 3.5, my - 3.5, 7, 7);
  } else if (e.kind === 'resident' && !e.awake && !wire && G.stage >= 2) {   // nobody wears a marker until Iris knows what they are
    if (e.cracked && Math.floor(G.t * 8) % 2) { ctx.restore(); return; }      // shaken loose: the marker flickers
    const my = e.y - r - 13 + Math.sin(G.t * 2) * 1.5;
    ctx.fillStyle = e.doubt >= 3 ? '#e0a83a' : 'rgba(90,190,225,0.95)';     // amber: convinced, and can be woken
    ctx.beginPath(); ctx.moveTo(e.x, my - 4); ctx.lineTo(e.x + 3.5, my); ctx.lineTo(e.x, my + 4); ctx.lineTo(e.x - 3.5, my); ctx.closePath(); ctx.fill();
  }
  if (e.hp < e.maxHp && e.hp > 0 && e.kind !== 'player' && e.kind !== 'registrar' && !e.dying) {
    ctx.fillStyle = 'rgba(58,46,42,0.3)'; ctx.fillRect(e.x - 12, e.y + r + 6, 24, 3);
    ctx.fillStyle = '#e0604a'; ctx.fillRect(e.x - 12, e.y + r + 6, 24 * e.hp / e.maxHp, 3);
  }
  ctx.restore();
}

function drawClock() {
  const { x, y } = plaza.tower;
  ctx.fillStyle = '#fbf3e4'; ctx.strokeStyle = '#3a2e2a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 20, 0, TAU); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 15, y + Math.sin(a) * 15); ctx.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); ctx.stroke(); }
  // The clock always reads late afternoon. As the district wakes, a second set of hands drifts away from the first.
  const hand = (ang, len, col, wd) => { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke(); };
  const sec = Math.floor(G.t * G.ts * 2) / 2 * 0.2;
  hand(0.9, 10, '#3a2e2a', 2.5); hand(minuteHand(G, performance.now() / 1000) - Math.PI / 2, 14, '#2a201d', 2); hand(sec - 1.57, 15, '#3a2e2a', 1.5);
  if (G.glitchLv > 0.05 || G.stage >= 1) hand(sec * 1.7 + 1 + G.glitchLv * 3, 15, CYAN, 1.5);
}

export function render() {
  const { dpr, Z } = G, p = G.player, vw = G.view.w, vh = G.view.h, sw = view.w, sh = view.h;
  const fadeOver = () => {
    if (!G.fade) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = `rgba(234,246,249,${1 - Math.abs(2 * G.fade.t / G.fade.dur - 1)})`; ctx.fillRect(0, 0, sw, sh);
  };
  // Outside, or for the split second when a starving body bleeds through into the game.
  if ((G.realm === 'real' && !G.watch) || (G.bleed > 0 && !G.dialog && !G.watch)) {
    drawHall(ctx, sw, sh, G.realm !== 'real');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fadeOver();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawHUD(ctx, sw, sh, mini);
    return;
  }
  const fo = G.watch ? { x: G.watch.camX, y: G.watch.camY } : p;          // Argus's street feed follows its cursor
  const tx = clamp(fo.x - vw / 2, 0, Math.max(0, PW - vw)), ty = clamp(fo.y - vh / 2, 0, Math.max(0, PH - vh));
  G.cam.x += (tx - G.cam.x) * 0.14; G.cam.y += (ty - G.cam.y) * 0.14;
  const cx = G.cam.x + (Math.random() - 0.5) * G.shake, cy = G.cam.y + (Math.random() - 0.5) * G.shake;
  const world = () => ctx.setTransform(dpr * Z, 0, 0, dpr * Z, -cx * dpr * Z, -cy * dpr * Z);
  const screen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  screen(); ctx.fillStyle = '#dcc6aa'; ctx.fillRect(0, 0, sw, sh);
  world();
  ctx.drawImage(map, 0, 0);
  for (const s of G.seams) {
    ctx.drawImage(blue, s.x, s.y, s.w, s.h, s.x, s.y, s.w, s.h);
    ctx.strokeStyle = 'rgba(42,167,201,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);
  }
  drawClock();
  flatNotices(ctx);                                  // Control's notices, small, on the walls (src/ui/civic.js)

  // The cloud. The same one, on the same path, every forty-five seconds.
  { const k = (G.t % 45) / 45, cx = -500 + k * (PW + 1000), cy = PH * 0.42;
    ctx.fillStyle = 'rgba(70,50,40,0.11)';
    for (const [ox, oy, rx, ry] of [[0, 0, 300, 120], [210, 40, 200, 95], [-190, 30, 180, 85], [60, -60, 170, 80]]) { ctx.beginPath(); ctx.ellipse(cx + ox, cy + oy, rx, ry, 0, 0, TAU); ctx.fill(); } }

  // Shades taking aim, and bolts in the air.
  for (const u of G.ushers) if (u.gun && !u.leaving && !(u.spawnT > 0)) {       // the pistol itself, so you can tell who is armed
    ctx.save(); ctx.translate(u.x, u.y); ctx.rotate(u.facing); ctx.fillStyle = '#2b2b30'; ctx.fillRect(9, 3, 11, 4); ctx.restore();
  }
  for (const u of G.ushers) if (u.aimT > 0 && u.target && u.variant !== 'caller') {
    ctx.globalAlpha = 0.25 + 0.6 * Math.max(0, 1 - u.aimT / PISTOL.aim); ctx.strokeStyle = '#e0604a'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(u.x, u.y); ctx.lineTo(u.target.x, u.target.y); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  for (const s of G.shots) {
    const k = s.stopped ? Math.max(0, (s.life - s.t) / 0.8) : 1, a = Math.atan2(s.vy, s.vx);
    ctx.globalAlpha = k;
    if (!s.stopped) { ctx.strokeStyle = s.foe ? 'rgba(255,255,255,0.55)' : 'rgba(255,179,92,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - Math.cos(a) * 22, s.y - Math.sin(a) * 22); ctx.stroke(); }
    ctx.fillStyle = s.foe ? '#ffffff' : '#ffb35c'; ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU); ctx.fill();
    ctx.strokeStyle = s.foe ? '#2aa7c9' : '#3a2e2a'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const list = G.ents.filter(e => e.alive && !e.away && e.x > cx - 60 && e.x < cx + vw + 60 && e.y > cy - 60 && e.y < cy + vh + 60);
  if (G.oda && !G.oda.hidden) list.push(G.oda);
  list.sort((a, b) => a.y - b.y);
  for (const e of list) if (e !== p) drawFighter(e, inSeam(e));
  const koHide = p.ko > 0 && p.ko < 1.2;
  if (!G.slow && !koHide) drawFighter(p, false);

  for (const f of G.fx) {
    const k = f.t / f.life;
    if (f.type === 'spark') { ctx.globalAlpha = 1 - k; ctx.fillStyle = f.color; ctx.fillRect(f.x - 1.5, f.y - 1.5, 3, 3); }
    else if (f.type === 'ring') { ctx.globalAlpha = 1 - k; ctx.strokeStyle = f.color; ctx.lineWidth = 3 * (1 - k) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, f.r + k * 46, 0, TAU); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;

  // Slow motion: colour drains out of the world, clock ticks radiate from Iris, and only Iris keeps full colour.
  const amt = clamp((1 - G.ts) / 0.78, 0, 1);
  if (amt > 0.02) {
    screen();
    // A plain grey-blue wash. The 'saturation' blend looked a little better but is very slow on a large canvas.
    ctx.globalAlpha = amt * 0.58; ctx.fillStyle = '#8d9396'; ctx.fillRect(0, 0, sw, sh);
    ctx.globalAlpha = amt * 0.14; ctx.fillStyle = '#12384a'; ctx.fillRect(0, 0, sw, sh);
    ctx.globalAlpha = 1;
    world();
    for (let ring = 0; ring < 3; ring++) {
      const ph = (G.t * 0.55 + ring / 3) % 1, R = 34 + ph * 190;
      ctx.strokeStyle = `rgba(42,167,201,${(1 - ph) * 0.75 * amt})`; ctx.lineWidth = 2;
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU - Math.PI / 2, len = i % 3 === 0 ? 12 : 6;
        ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R); ctx.lineTo(p.x + Math.cos(a) * (R + len), p.y + Math.sin(a) * (R + len)); ctx.stroke();
      }
    }
    if (!koHide) drawFighter(p, false);
  }

  ctx.font = `800 13px ${SIGN}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const shown = arrange(G.floaters, { slow: !!G.slow });          // one callout at a time here too (src/ui/callouts.js)
  for (const f of G.floaters) {
    const how = shown.get(f);
    if (inChannel(f) && !how) continue;
    ctx.globalAlpha = (1 - f.t / f.life) * (how ? how.alpha : 1); ctx.fillStyle = f.gold ? FLOAT_GOLD : f.tone === 'dmg' ? CORAL : CYAN;      // gold: a lesson's NOW (src/lessons.js)
    ctx.fillText(f.text, f.x, f.y - (f.up || 0) - f.t * 26);   // floaters keep the owner's spot; up lifts them over a head
  }
  ctx.globalAlpha = 1;

  screen();
  // warm light over everything
  const grad = ctx.createRadialGradient(sw / 2, sh / 2, sh * 0.3, sw / 2, sh / 2, sh * 0.95);
  grad.addColorStop(0, 'rgba(255,190,110,0)'); grad.addColorStop(1, `rgba(214,120,60,${0.2 * (1 - amt)})`);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, sw, sh);

  // The stutter: bands of the picture slip sideways.
  if (G.stutter > 0) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 6; i++) {
      const by = Math.floor(Math.random() * cv.height), bh = 8 + Math.floor(Math.random() * 46), off = (Math.random() - 0.5) * 70 * Math.min(1, G.stutter);
      ctx.drawImage(cv, 0, by, cv.width, bh, off, by, cv.width, bh);
    }
    ctx.fillStyle = `rgba(42,167,201,${0.08 * Math.min(1, G.stutter)})`; ctx.fillRect(0, 0, cv.width, cv.height);
    screen();
  }

  // Argus's marks on the street, flat: height does not count up here.
  screen();
  const proj = (x, y) => ({ x: (x - cx) * Z, y: (y - cy) * Z, behind: false });
  drawHackWorld(ctx, { proj, poly: pts => { pts.forEach(([x, y], i) => { const q = proj(x, y); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); return true; } });
  G.watchPick = (sx, sy) => (G.watch ? { x: sx / Z + cx, y: sy / Z + cy } : null);

  fadeOver();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawHUD(ctx, sw, sh, mini);
}

// Passers-by. The thirty residents of the City are people with minds, days, ties and a place in the story; there are
// too few of them to make a street look lived in. These are the crowd around Iris: they walk to a café door, a bus
// stop, a shop window or a corner of the park, wait there, look at a phone, stand in a little ring and talk, and
// walk on. They have no mind, no name the player reads, no save, no camp and no report: they are not in G.residents
// or G.ents, and nothing in the story can see them. They live only near Iris, and are made and let go out of shot.
//
//   how many  High 30, Medium 15, Low none, and none in battery saver (CAP, extrasCap).
//   never in  a fight (they hurry out of it), Control's mass look (they stop and turn with everyone else, src/grip.js),
//             a scene, the Hall, a curfew (they go indoors), the Warden's fight (they are gone the moment it starts).
//   moving    their own pace (strollers to commuters), a lane of their own on the pavement, the street's mood in a
//             curfew, a look round before they set off.
//
// Their dice are their own (a small seeded generator), so the game's dice, and every test that rolls them, are untouched.
import { G } from './state.js';
import { T, W, H, places, buildings, parkSpots, tileAt, findPath, followPath, tickIdle, roomAt, moveEntity, crossingAt, PAVE, PLAZA, GRASS, BUILD, ROAD } from './world.js';
import { things } from './things.js';
import { activeQuality, saverOn } from './quality.js';
import { MIND, events } from './mind/senses.js';
import { ST, LINES, quiet, bubble } from './street.js';
import { mulberry, TAU, angDiff } from './util.js';
import { areaAt, WARN, QUIET, REOPEN } from './civic.js';
import { kerbWait, offRoad, kerbLog } from './traffic.js';
import { fightZone, awayFrom, doorAway, sinceFight, PANIC } from './panic.js';
export { awayFrom };

export const CAP = { high: 30, medium: 15, low: 0 };
// px from Iris: where they live (fewer people keep closer, so the street round her looks as full), when they are let
// go, and how close one may be made out of shot.
let NEAR = 760, FAR = 980;
const SPAWN_MIN = 400;
const rnd = mulberry(0x5eed1);
const r = (a = 1, b) => (b === undefined ? rnd() * a : a + rnd() * (b - a));
// fill: making several a frame (a new street); open: and they may be made in plain sight (the title, a real jump).
export const EX = { pool: [], cap: 0, calmT: 0, back: 0, backAt: -99, fill: true, open: true, last: null, spots: null, groups: new Map(), barkT: -99, crowd: 0, crowdT: 0, faded: null };
// The crowd's dice, for anything said or done about them elsewhere (src/crowd.js), so the game's own are untouched.
export const exRoll = () => rnd();

// How many may be out now.
export function extrasCap() {
  if (!G.is3d || saverOn()) return 0;
  return CAP[activeQuality()] ?? 0;
}

/* ---------- places to be ---------- */

// Built once: café and office fronts, park corners, bus stops, kerbs at the zebras and shop windows along the pavement.
// kind: what they do there; ring: up to how many stand there together; f: the way they face (null: the ring's centre).
function makeSpots() {
  const out = [], ok = (x, y) => roomAt(x, y, 9) && tileAt(Math.floor(x / T), Math.floor(y / T)) !== ROAD;
  const add = (x, y, kind, ring, f = null, w = 1) => { if (ok(x, y)) out.push({ x, y, kind, ring, f, w, who: [] }); };
  for (const b of places.cafe) { add(b.door.x - 40, b.door.y + 26, 'front', 4, null, 3); add(b.door.x + 44, b.door.y + 30, 'front', 3, null, 3); }
  for (const k of ['office', 'workshop', 'arcade']) for (const b of places[k]) add(b.door.x + 40, b.door.y + 24, 'front', 3, null, 1.5);
  for (const s of parkSpots) if ((s.x / T + s.y / T) % 3 < 1) add(s.x, s.y, 'park', 4, null, 1.2);
  for (const t of things) if (t.kind === 'bus_stop') add(t.x + (t.hx || 0) + 18, t.y + (t.hy || 0) + 18, 'stop', 3, null, 1.5);
  // A bench: sat on, facing the path it was set beside (as src/agents.js benchSeat), and given up to a resident.
  for (const t of things) {
    if (t.kind !== 'bench') continue;
    const along = t.hx >= t.hy;
    for (const k of [-1, 1]) {
      const fx = along ? t.x : t.x + k * (t.hx + 12), fy = along ? t.y + k * (t.hy + 12) : t.y;
      if (!ok(fx, fy)) continue;
      const seat = { x: along ? t.x : t.x + k * t.hx * .35, y: along ? t.y + k * t.hy * .35 : t.y, facing: along ? k * Math.PI / 2 : (k > 0 ? 0 : Math.PI) };
      out.push({ x: fx, y: fy, kind: 'bench', ring: 1, f: seat.facing, w: 1.6, who: [], seat, thing: t });
      break;
    }
  }
  // The kerb at each end of a zebra: wait there, then cross. Only where there is pavement at both ends (a zebra at
  // the edge of the map leads nowhere: whoever crossed it would be left standing in the road).
  const pair = (ax, ay, fa, bx, by, fb) => { if (ok(ax, ay) && ok(bx, by)) { add(ax, ay, 'kerb', 2, fa, .35); add(bx, by, 'kerb', 2, fb, .35); } };
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const c = crossingAt(tx, ty);
    if (c === 'h' && ty % 13 === 0) pair((tx + .5) * T, (ty - .4) * T, Math.PI / 2, (tx + .5) * T, (ty + 3.4) * T, -Math.PI / 2);
    if (c === 'v' && tx % 15 === 0) pair((tx - .4) * T, (ty + .5) * T, 0, (tx + 3.4) * T, (ty + .5) * T, Math.PI);
  }
  // Shop windows: a pavement tile with a building to its north, now and then.
  for (let ty = 1; ty < H - 1; ty++) for (let tx = 1; tx < W - 1; tx++) {
    if (tileAt(tx, ty) !== PAVE || tileAt(tx, ty - 1) !== BUILD || (tx * 7 + ty * 3) % 5) continue;
    add((tx + .5) * T, (ty + .4) * T, 'window', 1, -Math.PI / 2, .7);         // .4: far enough off the wall to have room
  }
  for (const sp of out) slots(sp);
  return out;
}
// Where each of a ring of n stands, worked out once per spot: every place on a pavement, a plaza or the grass with room
// for a body (never on the road, never in a wall or a trunk). At a kerb two wait side by side along it, facing the road.
// Elsewhere the ring turns until it fits, and draws in a little if it must; a ring that cannot fit is a smaller ring.
const SLOT_R = 9.5;
// (None of the body over the kerb either: a pair waiting side by side at a zebra by a junction put one with an elbow
// in the cross street's lane, and its cars waited on them.)
const standable = (x, y) => roomAt(x, y, SLOT_R) && [[0, 0], [-SLOT_R, 0], [SLOT_R, 0], [0, -SLOT_R], [0, SLOT_R]].every(([dx, dy]) => tileAt(Math.floor((x + dx) / T), Math.floor((y + dy) / T)) !== ROAD);
function slots(sp) {
  sp.slots = [];
  if (sp.seat) return;
  if (sp.kind === 'kerb') {
    const px = -Math.sin(sp.f) * 10, py = Math.cos(sp.f) * 10, pair = [{ x: sp.x + px, y: sp.y + py }, { x: sp.x - px, y: sp.y - py }];
    if (pair.every(q => standable(q.x, q.y))) sp.slots[2] = pair; else sp.ring = 1;
    return;
  }
  const base = rnd() * TAU;
  for (let n = 2; n <= sp.ring; n++) {
    let got = null;
    for (const rad of [15 + 3 * n, 12 + 2 * n]) for (let k = 0; k < 16 && !got; k++) {
      const set = [];
      for (let i = 0; i < n; i++) { const a = base + k * TAU / 16 + i * TAU / n; set.push({ x: sp.x + Math.cos(a) * rad, y: sp.y + Math.sin(a) * rad, a }); }
      if (set.every(q => standable(q.x, q.y))) got = set;
    }
    if (!got) { sp.ring = n - 1; break; }
    sp.slots[n] = got;
  }
}

/* ---------- the crowd's own body ---------- */

function make(i) {
  // An id the look code hashes for clothes and build (src/people_look.js); never shown.
  const e = { id: 'x' + i, name: 'passer' + i, kind: 'extra', extra: true, alive: true, r: 9.5, x: 0, y: 0, facing: 0, moving: false,
    hp: 1, maxHp: 1, stun: 0, kx: 0, ky: 0, act: { type: 'idle' }, path: null, out: false, atk: { phase: 'idle', t: 0, total: 1, kind: null } };
  return e;
}
// A new person: a pace (a stroller or someone with somewhere to be), a lane on the pavement, a habit when waiting.
function dress(e) {
  const kind = rnd();
  e.speed = kind < .25 ? r(32, 37) : kind < .8 ? r(38, 46) : r(47, 52);
  e.lane = r(-7, 7);
  e.habit = rnd() < .3 ? 'phone' : 'wait';
  e.chatty = rnd();
  e.lookT = 0; e.lookAt = null; e.lookUntil = 0; e.inStep = null; e.talking = false; e.listening = false;
  e.reaction = null; e.stun = 0; e.kx = e.ky = 0; e.bumpAt = -99; e.held = null; e.cower = false;
}

/* ---------- when there must be nobody ---------- */

// Gone: the Hall, a scene, the Warden, the gap between ticks, Max at the controls. (src/render3d.js does not draw
// them either while this holds, whatever the loop is running: a scene runs the dialog, not the street.)
export function extrasGone() {
  const p = G.player;
  return !p || G.realm !== 'sim' || G.control !== 'wren' || !!p.away || !!G.registrar || !!G.over || !!(G.dialog && G.dialog.locked) || G.gapStop > 0;
}
// Held where they are: one of Control's lines set large (4:11 among them: the street looks up), or the first half of a
// fade. They are cleared only at the fade's peak, when the picture is dark.
const held = () => !!(G.voice && G.voice.cine && G.voice.until > G.t) || !!(G.fade && G.fade.t < G.fade.dur / 2);
// Everyone let go at once, and every spot and ring emptied with them.
export function clearExtras() {
  for (const e of G.extras) { unsay(e); EX.pool.push(e); }
  G.extras.length = 0;
  if (EX.spots) for (const s of EX.spots) s.who.length = 0;
  EX.groups.clear();
}
// Their words go with them: a body let go is soon someone else.
function unsay(e) { const f = G.floaters; for (let i = f.length - 1; i >= 0; i--) if (f[i].owner === e) f.splice(i, 1); }
// Trouble near Iris: a fight (src/panic.js fightZone: a Watcher at it, a real blow, a shot, Iris down), a Watcher
// walking the street, an incident. Returns where it is, or null. Bullet time alone is not trouble: a wall run or Focus
// with nobody to fight leaves the street as it was; nor is a punch or a kick at nothing (the old street emptied at
// every swing of hers, and those who fled stood frozen where they stopped).
function trouble() {
  const p = G.player;
  const z = fightZone();
  if (z) return z;
  for (const u of G.ushers) if (u.alive && !u.leaving && !u.away && Math.hypot(u.x - p.x, u.y - p.y) < 900) return u;
  // A shot, a crash or a Watcher's blow clears the street round it; a row between two residents only the few metres round them.
  for (const i of ST.inc) if (i.until > MIND.now && Math.hypot(i.x - p.x, i.y - p.y) < (i.panic ? 600 : 260)) return i;
  for (const a of G.residents) if (a.act && (a.act.type === 'fight' || (a.act.type === 'flee' && a.alarm)) && Math.hypot(a.x - p.x, a.y - p.y) < 260) return a;
  return null;
}
// A curfew in this part of town (src/civic.js): Warn, Quiet, or a reopening after a shut.
const curfewAt = x => { const A = G.civic?.areas[areaAt(x)]; return !!A && (A.phase === WARN || A.phase === QUIET || (A.phase === REOPEN && A.shut)); };
// The street's mood in their stride (src/civic.js): brisk under Control's eye or in a grateful street, slower in a stubborn one.
const paceAt = x => { const A = G.civic?.areas[areaAt(x)]; return !A ? 1 : A.phase !== 0 ? 1.15 : 1 - .04 * A.mood; };

/* ---------- once a frame ---------- */

let pathBudget = 0;
export const KERB_MAX = 14;                       // seconds at a kerb before giving up on the way over (a turn of the lights and a gap)
export function updateExtras(dt, inView = G.inView) {
  const list = G.extras, p = G.player;
  if (!p) return;
  const cap = extrasCap();
  EX.cap = cap;
  NEAR = 420 + 340 * Math.min(1, cap / 30); FAR = NEAR + 220;
  if (extrasGone() || !cap) { if (list.length) clearExtras(); EX.fill = true; count(dt); return; }
  // (Stood where they are, not frozen mid-stride: the walk stops with them.)
  if (held()) { for (const e of list) e.moving = false; count(dt); return; }
  if (!EX.spots) EX.spots = makeSpots();
  // A fade's peak: cleared once, in the dark, and the street made again as the picture comes back.
  if (G.fade && EX.faded !== G.fade) { EX.faded = G.fade; clearExtras(); EX.fill = true; }
  const seen = (x, y) => !!inView && inView(x, y);
  if (!G.started) EX.open = true;
  // A jump of the camera (a teleport, a resume): start the street afresh, and fill it in plain sight. Anything else
  // (back from a scene, the Hall, a fade where she stood) fills it from out of shot, as people walk in.
  if (EX.last && Math.hypot(p.x - EX.last.x, p.y - EX.last.y) > 300) { clearExtras(); EX.fill = true; EX.open = true; }
  EX.last = { x: p.x, y: p.y };
  pathBudget = 2;
  const bad = trouble();
  if (bad) EX.calmT = 8;
  else if (EX.calmT > 0) { EX.calmT -= dt; if (EX.calmT <= 0) EX.back = 10; }     // calm again: people step back out of doors
  if (EX.back > 0) EX.back -= dt;
  // Make people: a few at once when the street is new (behind the title, after a jump), then one at a time, out of shot.
  if (!bad && EX.calmT <= 0 && list.length < cap) {
    const n = EX.fill ? Math.min(cap - list.length, 4) : 1;
    for (let k = 0; k < n; k++) spawn(seen, EX.fill, EX.open);
    if (EX.fill && list.length >= cap) EX.fill = EX.open = false;
  } else if (EX.fill && bad) EX.fill = EX.open = false;
  for (let i = list.length - 1; i >= 0; i--) {
    const e = list[i];
    step(e, dt, bad, seen);
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    // Let go out of shot only: too far, or gone indoors, or hurried out of a fight.
    if (e.out || ((d > FAR || (e.act.type === 'leave' && (d > 300 || e.act.t > 7)) || list.length > cap) && !seen(e.x, e.y))) drop(e, i);
  }
  count(dt);
}
// How many people are within earshot of Iris, for the murmur of the crowd (src/audio.js).
function count(dt) {
  if ((EX.crowdT -= dt) > 0) return;
  EX.crowdT = .5;
  const p = G.player;
  let n = 0;
  for (const e of G.extras) if (Math.hypot(e.x - p.x, e.y - p.y) < 260) n++;
  for (const a of G.residents) if (a.alive && !a.away && Math.hypot(a.x - p.x, a.y - p.y) < 260) n++;
  EX.crowd = G.crowd = G.realm === 'sim' ? n : 0;
}

function drop(e, i) {
  leaveSpot(e); unsay(e);
  G.extras.splice(i, 1);
  EX.pool.push(e);
}
let made = 0;

// Iris standing on a spot takes it: nobody heads for her feet. (Iris idle at a zebra's end drew a dozen passers-by to
// its kerb spot; they pressed round her, edged into the road, and the cars waited on them for minutes.)
const irisOn = s => Math.hypot(s.x - G.player.x, s.y - G.player.y) < 20;
// A spot near Iris, weighted by kind; one with room in its ring, in a part of town not under curfew.
function pickSpot(from, near = NEAR) {
  const p = G.player, list = [];
  let sum = 0;
  for (const s of EX.spots) {
    if (s.who.length >= s.ring || Math.hypot(s.x - p.x, s.y - p.y) > near || curfewAt(s.x) || irisOn(s)) continue;
    if (from && Math.hypot(s.x - from.x, s.y - from.y) < 40) continue;
    if (s.thing && (s.thing.hurt > 0 || (s.thing.by && s.thing.by.alive && s.thing.by.act?.thing === s.thing))) continue;
    // Somewhere near rather than across town, and a ring already started draws people to it: the café front with two
    // talking is where a third stops.
    const w = s.w * (s.who.length ? 2.5 : 1) / (1 + (from ? Math.hypot(s.x - from.x, s.y - from.y) : 0) / 220);
    list.push([s, w]); sum += w;
  }
  let x = rnd() * sum;
  for (const [s, w] of list) if ((x -= w) <= 0) return s;
  return null;
}
function spawn(seen, fill, open) {
  const p = G.player;
  for (let tries = 0; tries < 14; tries++) {
    // At a fill, half of them are already where they were going; otherwise they come in from out of shot.
    const atSpot = fill && rnd() < .5;
    let x, y, door = null;
    const s = atSpot ? pickSpot(null, 560) : null;
    // The street calm again after a fight: now and then someone steps back out of a doorway, in plain sight.
    if (!s && EX.back > 0 && G.t - EX.backAt > .5 && rnd() < .5) {
      const ds = buildings.map(b => b.door).filter(d => { const k = Math.hypot(d.x - p.x, d.y - p.y); return k > 120 && k < NEAR - 60 && !curfewAt(d.x); });
      const inShot = ds.filter(d => seen(d.x, d.y)), from = inShot.length && rnd() < .75 ? inShot : ds;      // (seen to: that is the point)
      door = from.length ? from[Math.floor(rnd() * from.length)] : null;
    }
    if (door) { x = door.x + r(-6, 6); y = door.y + r(-2, 4); }
    else if (s) { x = s.x + r(-10, 10); y = s.y + r(-10, 10); }
    else {
      const a = r(TAU), d = r(fill ? 160 : SPAWN_MIN, NEAR - 40);
      x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d;
    }
    const t = tileAt(Math.floor(x / T), Math.floor(y / T));
    if ((t !== PAVE && t !== PLAZA && t !== GRASS) || !roomAt(x, y, 9) || curfewAt(x)) continue;
    if (!(fill && open) && !door && seen(x, y)) continue;
    if (G.extras.some(o => Math.hypot(o.x - x, o.y - y) < 22) || G.residents.some(o => Math.hypot(o.x - x, o.y - y) < 22)) continue;
    const e = EX.pool.pop() || make(made++);
    dress(e);
    e.x = x; e.y = y; e.out = false; e.path = null; e.moving = false; e.facing = r(TAU);
    G.extras.push(e);
    if (door) EX.backAt = G.t;
    if (s) arrive(e, s, r(3, 14));
    else go(e);
    return e;
  }
  return null;
}

/* ---------- what each of them does ---------- */

function leaveSpot(e) {
  const s = e.act.spot;
  if (s) { const i = s.who.indexOf(e); if (i >= 0) s.who.splice(i, 1); ring(s); }
  e.talking = e.listening = false; e.attend = null; e.held = null;
}
function go(e) {
  leaveSpot(e);
  e.cower = false;
  const s = pickSpot(e);
  if (!s) { e.act = { type: 'stroll', t: r(2, 5) }; return; }
  s.who.push(e);
  e.act = { type: 'go', spot: s, t: 0, start: r(.15, .45) };       // start: a beat to look where they are going first
  e.path = null;
}
function arrive(e, s, t) {
  if (!s.who.includes(e)) s.who.push(e);
  e.act = { type: 'stay', spot: s, t, age: 0 };
  e.path = null; e.moving = false; e.squeeze = 0; e.passT = 0;
  if (s.kind !== 'kerb' && s.kind !== 'window' && e.habit === 'phone' && s.who.length < 2) e.held = 'phone';
  if (s.seat) { e.act.seat = s.seat; e.act.phase = 'do'; e.act.at = { x: s.seat.x, y: s.seat.y }; e.act.face = s.seat.facing; return; }
  ring(s);
}
// Stand those at a spot in a ring facing its middle (one alone faces the way the spot faces, or the street).
function ring(s) {
  if (s.seat) return;
  const here = s.who.filter(o => o.act.type === 'stay' && o.act.spot === s);
  const n = here.length;
  here.forEach((o, i) => {
    if (n < 2) { o.act.at = { x: s.x, y: s.y }; o.act.face = s.f ?? o.facing; o.held = o.habit === 'phone' && s.kind !== 'kerb' ? 'phone' : null; return; }
    const q = s.slots[n] ? s.slots[n][i] : { x: s.x, y: s.y };
    o.act.at = { x: q.x, y: q.y };
    // In a ring, facing its middle; side by side at a kerb, both facing the road.
    o.act.face = q.a != null ? Math.atan2(-Math.sin(q.a), -Math.cos(q.a)) : s.f ?? o.facing;
    o.held = null;
  });
  // A ring of two or more talks: one speaks at a time, the others listen (see talkStep).
  // (Two strangers waiting at a kerb do not.)
  if (n >= 2 && s.kind !== 'kerb') { if (!EX.groups.has(s)) EX.groups.set(s, { who: null, t: 0 }); } else EX.groups.delete(s);
}

function step(e, dt, bad, seen) {
  const p = G.player, act = e.act;
  tickIdle(e, dt);                  // the squeeze runs down when no route is walked too (src/world.js)
  if (e.reaction) { e.reaction.age += dt; if (e.reaction.age >= e.reaction.total) e.reaction = null; }
  if (e.stun > 0) { e.stun -= dt; e.moving = false; return; }
  // Control is reaching for them (src/agents.js reinforce): stopped dead, turned to her.
  if (e.turning) { e.moving = false; e.facing = Math.atan2(p.y - e.y, p.x - e.x); return; }
  if (Math.abs(e.kx) + Math.abs(e.ky) > 4) { moveEntity(e, e.kx * dt, e.ky * dt); const k = Math.exp(-9 * dt); e.kx *= k; e.ky *= k; }
  e.moving = false;
  // Control's mass look: stand still, turned with everyone else, then carry on (src/grip.js).
  if (e.inStep) {
    if (G.t >= e.inStep.until) e.inStep = null;
    else { if (G.t >= e.inStep.from) e.facing = Math.atan2(e.inStep.at.y - e.y, e.inStep.at.x - e.x); return; }
  }
  // Stood still out in the road: off it to the kerb first (src/traffic.js offRoad).
  if (offRoad(e, dt, e.speed)) return;
  // Trouble: out of it, briskly, away from where it is. A curfew: indoors.
  // Some duck into the nearest doorway that is not towards it, and are gone indoors; the rest run (close by) or hurry
  // (further off) well away, after a startled look at it (nearer, sooner).
  if (bad && act.type !== 'leave') {
    leaveSpot(e);
    const d = Math.hypot(e.x - bad.x, e.y - bad.y), door = rnd() < .4 ? doorAway(e, bad, buildings.map(b => b.door), 220) : null;
    e.act = { type: 'leave', t: 0, to: door ? { x: door.x, y: door.y } : awayFrom(e, bad), run: d < 400, door: !!door, start: Math.min(.6, d / 1200) + r(.05, .25) };
    e.lookAt = { x: bad.x, y: bad.y }; e.lookUntil = G.t + .8;
    e.path = null;
  } else if (curfewAt(e.x) && act.type !== 'leave' && act.type !== 'home') {
    leaveSpot(e);
    const doors = [...places.home, ...places.office, ...places.workshop, ...places.cafe, ...places.arcade].map(b => b.door);
    let best = null, bd = 1e9;
    for (const d of doors) { const k = Math.hypot(d.x - e.x, d.y - e.y); if (k < bd) { bd = k; best = d; } }
    e.act = { type: 'home', t: 0, to: best };
    e.path = null;
  }
  // Something no ordinary person does, nearby and in plain sight: every head turns to it.
  if ((e.lookT -= dt) <= 0) {
    e.lookT = .4;
    for (const ev of events) if (ev.odd && MIND.now - ev.t < .6 && Math.hypot(ev.x - e.x, ev.y - e.y) < 320) { e.lookAt = { x: ev.x, y: ev.y }; e.lookUntil = G.t + r(1.2, 2.2); }
  }
  switch (e.act.type) {
    case 'go': {
      const s = e.act.spot;
      if ((e.act.start -= dt) > 0) { e.lookAt = { x: s.x, y: s.y }; e.lookUntil = G.t + .5; return; }
      if (irisOn(s) && Math.hypot(s.x - e.x, s.y - e.y) < 60) { go(e); return; }        // she has stood on it meanwhile
      if (e.wedgeT > 1.5) { e.wedgeT = 0; e.squeeze = 0; e.passT = 0; go(e); return; }  // wedged against her, no way round: another way
      // Getting nowhere (Iris, or a knot of people, stood in the one way through, a pavement a body wide beside a
      // shop): under 6 px in a second, they think better of it and go somewhere else. Not while waiting
      // to cross.
      const g = e.act.got || (e.act.got = { x: e.x, y: e.y, t: 0 });
      if (G.wt - (e.kerbAt ?? -9) < .1) Object.assign(g, { x: e.x, y: e.y, t: 0 });
      else if ((g.t += dt) >= 1) { if (Math.hypot(e.x - g.x, e.y - g.y) < 6) { e.squeeze = 4; go(e); return; } Object.assign(g, { x: e.x, y: e.y, t: 0 }); }
      // (Given up for getting nowhere, the next way may well be the same one: it may squeeze by whoever stood in it.)
      // Near enough is there (off the road): the ring puts each in their place (ring). The very middle of a spot others
      // are standing or settling on is somewhere nobody can get to, and they went round it for good.
      if ((Math.hypot(s.x - e.x, s.y - e.y) > 16 || tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) === ROAD) && !walkTo(e, dt, s, e.speed * paceAt(e.x))) return;
      arrive(e, s, s.kind === 'kerb' ? r(2, 5) : s.kind === 'window' ? r(4, 9) : s.kind === 'bench' ? r(14, 30) : r(10, 26));
      return;
    }
    case 'stay': {
      const a = e.act;
      a.age += dt;
      // Settle into place in the ring.
      // (Jostled off their place after the first few seconds, they stand where they are put rather than shuffle back
      // for ever: a pair shuffling at a kerb looked to the cars like two about to step out, and the cars never went.)
      if (a.at) { const dx = a.at.x - e.x, dy = a.at.y - e.y, d = Math.hypot(dx, dy); if (d > 2 && (a.age < 3 || d > 12)) { const k = Math.min(1, 30 * dt / d); moveEntity(e, dx * k, dy * k); e.moving = d > 6; } }
      if (a.face != null) e.facing += angDiff(a.face, e.facing) * Math.min(1, 5 * dt);
      // A resident wants the bench: up, and on.
      if (a.seat && a.spot.thing.by && a.spot.thing.by.alive && a.spot.thing.by.act?.thing === a.spot.thing) { go(e); return; }
      talkStep(e, a.spot, dt);
      if ((a.t -= dt) > 0) return;
      // At a kerb: over the road on the zebra, to the other side, when the lights and the cars let them (until then
      // they wait where they stand, side by side, as people at a crossing do).
      if (a.spot.kind === 'kerb') {
        const f = a.spot.f, to = { x: e.x + Math.cos(f) * 4.2 * T, y: e.y + Math.sin(f) * 4.2 * T };
        e.kerbT = Math.max(0, -a.t);                                     // (how long they have stood waiting to cross)
        if (a.t > -KERB_MAX && kerbWait(e, to)) { e.kerbAt = G.wt; return; }
        if (a.t <= -KERB_MAX) kerbLog.extras++;
        leaveSpot(e); e.act = { type: 'stroll', t: 0, to }; return;
      }
      go(e);
      return;
    }
    case 'stroll': {
      const a = e.act;
      // Near enough, off the road, is there; and getting nowhere (under 6 px in 2 s, not waiting to cross), they
      // think better of it. (One over a zebra stood 8 px short of the far kerb, a shoulder over it, for half a minute,
      // and the car beside him waited out two greens.)
      if (a.to) {
        const g = a.got || (a.got = { x: e.x, y: e.y, t: 0 }), road = tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) === ROAD;
        if (G.wt - (e.kerbAt ?? -9) < .1) Object.assign(g, { x: e.x, y: e.y, t: 0 });
        else if ((g.t += dt) >= 2) { if (Math.hypot(e.x - g.x, e.y - g.y) < 6) { go(e); return; } Object.assign(g, { x: e.x, y: e.y, t: 0 }); }
        if (!road && Math.hypot(a.to.x - e.x, a.to.y - e.y) < 16 || walkTo(e, dt, a.to, e.speed)) go(e);
        return;
      }
      if ((a.t -= dt) <= 0) go(e);
      return;
    }
    case 'leave': {
      const a = e.act;
      a.t += dt;
      // The street calm again (eight seconds without trouble): back to the day, wherever they have got to.
      if (!bad && EX.calmT <= 0) { go(e); return; }
      // Into the doorway, and indoors: gone, even in plain sight (that is what a door is for).
      if (a.door && Math.hypot(a.to.x - e.x, a.to.y - e.y) < 14) { e.out = true; return; }
      // There, or getting nowhere (under 6 px in 2 s): with the trouble still close, further off; else they stand and
      // watch it from where they are.
      const g = a.got || (a.got = { x: e.x, y: e.y, t: 0 });
      let there = Math.hypot(a.to.x - e.x, a.to.y - e.y) < 16 && tileAt(Math.floor(e.x / T), Math.floor(e.y / T)) !== ROAD;
      if ((g.t += dt) >= 2) { if (Math.hypot(e.x - g.x, e.y - g.y) < 6) there = true; Object.assign(g, { x: e.x, y: e.y, t: 0 }); }
      if (there && bad && Math.hypot(e.x - bad.x, e.y - bad.y) < 400) { const to = awayFrom(e, bad); if (Math.hypot(to.x - e.x, to.y - e.y) > 40) { a.to = to; e.path = null; there = false; } }
      // Where they stopped: hunched and watching it, shifting from foot to foot (never a statue in the street), and a
      // step further back now and then while it goes on.
      if (there) {
        e.cower = !!bad;
        if (bad) { e.lookAt = { x: bad.x, y: bad.y }; e.lookUntil = G.t + .5; e.facing += angDiff(Math.atan2(bad.y - e.y, bad.x - e.x), e.facing) * Math.min(1, 4 * dt); }
        return;
      }
      e.cower = false;
      if ((a.start -= dt) > 0) { if (bad) { e.lookAt = { x: bad.x, y: bad.y }; e.lookUntil = G.t + .3; } return; }      // (the startled look first)
      walkTo(e, dt, a.to, a.run ? 95 : e.speed * 1.3);
      return;
    }
    case 'home': {
      if (walkTo(e, dt, e.act.to, e.speed * 1.15 * paceAt(e.x)) || Math.hypot(e.act.to.x - e.x, e.act.to.y - e.y) < 14) e.out = !seen(e.x, e.y) || Math.hypot(e.act.to.x - e.x, e.act.to.y - e.y) < 14;
      return;
    }
  }
}

// Along a pedestrian route to `to`; true on arrival. Routes are shared out, two a frame across the crowd.
function walkTo(e, dt, to, speed) {
  if (!e.path || e.pathTo !== to) {
    if (pathBudget <= 0) return false;
    pathBudget--;
    e.path = findPath(e.x, e.y, to.x, to.y, true);
    e.pathTo = to;
    if (!e.path) { e.path = [{ x: to.x, y: to.y }]; }
  }
  // At the kerb: wait for the lights at a zebra, and for a gap in the cars anywhere (src/traffic.js kerbWait). Kept
  // waiting too long (a car parked over the way), they think better of it and go somewhere else.
  // (Standing, not walking: a car sees one walking at the kerb's edge, facing the road, as stepping out in front of
  // it, and waits; and they on it. One stopped in a junction waited half a minute on two at the corner.)
  if (e.path.length && kerbWait(e, e.path[0])) {
    e.kerbT = (e.kerbT || 0) + dt; e.kerbAt = G.wt; e.moving = false;
    e.facing += angDiff(Math.atan2(e.path[0].y - e.y, e.path[0].x - e.x), e.facing) * Math.min(1, 5 * dt);
    if (e.kerbT > KERB_MAX && (e.act.type === 'go' || e.act.type === 'stroll')) { e.kerbT = 0; kerbLog.extras++; go(e); }
    return false;
  }
  e.kerbT = 0;
  return followPath(e, dt, speed);
}

// A ring takes turns: one talks for two to four seconds while the rest listen and nod, and now and then Iris, close
// by, overhears a line of it (src/street.js bubble: only when the street is quiet, and never over anything that matters).
function talkStep(e, s, dt) {
  const g = EX.groups.get(s);
  if (!g) { e.talking = e.listening = false; return; }
  const here = s.who.filter(o => o.act.type === 'stay' && o.act.spot === s);
  if (here[0] !== e) { e.talking = g.who === e; e.listening = !e.talking; e.attend = e.talking ? g.to : g.who; return; }
  // The first of the ring keeps the turns.
  if ((g.t -= dt) <= 0 || !here.includes(g.who)) {
    const next = here.filter(o => o !== g.who);
    g.who = next[Math.floor(rnd() * next.length)] || here[0];
    g.t = r(2, 4);
    const ears = here.filter(o => o !== g.who); g.to = ears[Math.floor(rnd() * ears.length)] || null;
    const p = G.player;
    if (G.t - EX.barkT > 9 && Math.hypot(g.who.x - p.x, g.who.y - p.y) < 200 && quiet() && rnd() < .5 && bubble(g.who, LINES.overheard[Math.floor(rnd() * LINES.overheard.length)])) EX.barkT = G.t;
  }
  e.talking = g.who === e; e.listening = !e.talking; e.attend = e.talking ? g.to : g.who;
}

// Control's mass look reaches the passers-by too (src/grip.js look): they turn in step with everyone else.
export function inStepExtras(at, r0, dur, from) {
  const p = G.player;
  for (const e of G.extras) if (Math.hypot(e.x - p.x, e.y - p.y) <= r0) e.inStep = { from: G.t + from, until: G.t + from + dur, at: { x: at.x, y: at.y } };
}

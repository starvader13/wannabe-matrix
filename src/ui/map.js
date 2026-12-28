// The map: the mini-map in the street's corner and the full map on M (Batch C, owner 2026-12-24: "improve the map",
// both of them). One picture of District 1 serves both, at two sizes:
//   the city     roads, pavements, zebras, yards, the plaza, and every block in its own colour by what it is (homes,
//                cafés, workshops, offices, the arcade, the parks, the clock tower). It never changes while the game
//                runs, so it is drawn once per size into an offscreen bitmap and only copied each frame (layer()).
//   the markers  Iris (an arrow that points where she faces), the objective's target, real threats, allies. Drawn
//                every frame, and nothing else is (marks() decides who, and is what the tests read).
// The colour language is src/ui/field.js's: green your goal and allies, red danger only, gold a seam and the help
// ladder's "go here" ring (run9/story/lessons-design.md 3.4, rung 1), white the rest. The quiet HUD shows the target
// and real threats; Settings › Camera › More HUD info brings everyone back.
import { G } from '../state.js';
import { PW, PH, T, W as TW, H as TH, tiles, cityStamp, buildings, parks, plaza, places, crossingAt, ROAD, GRASS, TREE, PLAZA, TOWER } from '../world.js';
import { BONE, INK, RED, ICE, TAU, rect, dot, line, label, text, font, shadow, limit, safe, wrap } from './paint.js';
import { hudMore } from '../settings.js';
import { known } from '../mind/tally.js';
import { STREETS, PARKS, Nm, Up } from '../names.js';
import { EDGE, areaName } from '../civic.js';
import { LEADS } from '../story.js';
import { currentLead } from '../guide.js';
import { flow } from '../persuade.js';
import { STEP6 } from '../script/climax.js';
import { hit, look } from '../input.js';
import { zone } from './zones.js';
import { pick } from '../prompts.js';

export const GOAL = '#7dffb0', SEAM = '#ffd27a';

// What each kind of block looks like from above. Muted, and none of them a marker's colour (no green, red or gold).
export const BLOCK = {
  home: { fill: '#8f8676', roof: '#a69d8b', word: 'Homes' },
  cafe: { fill: '#c9a27a', roof: '#dcb88f', word: 'Café' },
  workshop: { fill: '#94604f', roof: '#a8725f', word: 'Workshop' },
  office: { fill: '#7d8b99', roof: '#95a3b0', word: 'Office' },
  arcade: { fill: '#76598c', roof: '#8c6ea3', word: 'Arcade' },
};
const C = {
  plate: '#10130f', road: '#22262a', pave: '#3d3f39', zebra: '#b9b6a8', yard: '#37422f', tree: '#2a3526',
  park: '#41503a', parkPath: '#5a5a4e', plaza: '#6b6455', tower: '#e9dfc6', door: '#151715', lane: '#4a4e52',
};
// The three parts of District 1, as the 3D street's signs and banners colour them (src/city3d.js): a quiet accent
// each, never a marker's colour.
export const DISTRICT = ['#86a9d6', '#d9d2c2', '#b893cf'];

/* ---------- the city layer, drawn once per size ---------- */

// The block whose footprint a tile is in, by building (null for anything else).
function drawCity(c, w, h, full) {
  const s = w / PW;
  c.save(); c.scale(s, s);
  rect(c, 0, 0, PW, PH, C.pave);
  // Tiles: roads, yards, trees, park paths, the plaza. One rect per run of the same tile along a row.
  for (let y = 0; y < TH; y++) {
    let x = 0;
    while (x < TW) {
      const t = tiles[y * TW + x];
      let e = x + 1;
      while (e < TW && tiles[y * TW + e] === t) e++;
      const col = t === ROAD ? C.road : t === GRASS ? (inPark(x, y) ? C.park : C.yard) : t === TREE ? C.tree : t === PLAZA || t === TOWER ? C.plaza : null;
      if (col) rect(c, x * T, y * T, (e - x) * T + .5, T + .5, col);
      x = e;
    }
  }
  // The middle of each road, dashed, on the big map only (on the small one it is noise).
  if (full) {
    c.setLineDash([T * .7, T * .7]);
    for (let k = 0; k * 15 < TW; k++) line(c, (k * 15 + 1.5) * T, 0, (k * 15 + 1.5) * T, PH, C.lane, T * .08);
    for (let k = 0; k * 13 < TH; k++) line(c, 0, (k * 13 + 1.5) * T, PW, (k * 13 + 1.5) * T, C.lane, T * .08);
    c.setLineDash([]);
  }
  // Zebras: the stripes run with the traffic, as on the street.
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const k = crossingAt(x, y);
    if (!k) continue;
    for (let i = 0; i < 4; i++) {
      if (k === 'h') rect(c, x * T + 3, y * T + i * 8 + 1, T - 6, 4.5, C.zebra);
      else rect(c, x * T + i * 8 + 1, y * T + 3, 4.5, T - 6, C.zebra);
    }
  }
  // The blocks: a body, a lighter roof inset, and the door as a notch on the yard side.
  for (const b of buildings) {
    const look = BLOCK[b.type] || BLOCK.home, m = Math.min(b.pw, b.ph) * .14;
    rect(c, b.x, b.y, b.pw, b.ph, look.fill);
    rect(c, b.x + m, b.y + m, b.pw - 2 * m, b.ph - 2 * m, look.roof);
    rect(c, b.door.x - 14, b.y + b.ph - 10, 28, 10, C.door);
    if (b.type !== 'home') glyph(c, b.type, b.x + b.pw / 2, b.y + b.ph / 2 - 4, Math.min(b.pw, b.ph) * .28);
  }
  // The clock tower: a face and two hands, the one landmark everyone can find.
  const tw = plaza.tower;
  dot(c, tw.x, tw.y, 58, C.door); dot(c, tw.x, tw.y, 50, C.tower);
  line(c, tw.x, tw.y, tw.x, tw.y - 34, C.door, 9); line(c, tw.x, tw.y, tw.x + 26, tw.y + 8, C.door, 9);
  c.restore();
  if (full) names(c, w, h, s);
}
const inPark = (x, y) => parks.some(p => x >= p.ix && x < p.ix + 12 && y >= p.iy && y < p.iy + 10);
// A tiny mark for what a block is, so two the same colour on a small screen still read: a cup, a cog, a grid, a star.
function glyph(c, type, x, y, r) {
  c.save(); c.translate(x, y); c.strokeStyle = C.door; c.fillStyle = C.door; c.lineWidth = r * .22;
  c.beginPath();
  if (type === 'cafe') { c.rect(-r * .6, -r * .45, r, r * .95); c.moveTo(r * .4, -r * .2); c.arc(r * .4, r * .05, r * .26, -Math.PI / 2, Math.PI / 2); }
  else if (type === 'workshop') { c.arc(0, 0, r * .55, 0, TAU); for (let i = 0; i < 6; i++) { const a = i * TAU / 6; c.moveTo(Math.cos(a) * r * .55, Math.sin(a) * r * .55); c.lineTo(Math.cos(a) * r * .9, Math.sin(a) * r * .9); } }
  else if (type === 'office') { for (let i = -1; i <= 1; i++) { c.moveTo(-r * .7, i * r * .45); c.lineTo(r * .7, i * r * .45); c.moveTo(i * r * .45, -r * .7); c.lineTo(i * r * .45, r * .7); } }
  else { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, k = i % 2 ? .4 : .9; i ? c.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k) : c.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k); } c.closePath(); }
  c.stroke(); c.restore();
}
// The big map's words: the three parts of town, the streets, the parks and the landmarks.
function names(c, w, h, s) {
  // The parts of town: a faint band of their colour along the top and their name.
  const xs = [0, EDGE[0], EDGE[1], PW];
  for (let i = 0; i < 3; i++) {
    const x0 = xs[i] * s, x1 = xs[i + 1] * s;
    c.globalAlpha = .07; rect(c, x0, 0, x1 - x0, h, DISTRICT[i]); c.globalAlpha = 1;
    rect(c, x0 + 3, 0, x1 - x0 - 6, 3, DISTRICT[i]);
  }
}
// Every word on the big map is placed over the cached picture each frame it is open (it is a pause: cheap), by
// importance, and a word that would sit on another, or off the map, is left out (place()). Sizes follow the map's scale.
// prio: 0 the objective and people, 1 landmarks and parks, 2 shops, 3 streets. Map-local pixels.
function staticLabels(s) {
  const out = [], k = limit(s * T / 22, .62, 1);
  const st = Math.round(11 * k), big = Math.round(14 * k), shop = Math.round(11 * k);
  out.push({ s: 'Clock tower', x: plaza.tower.x * s, y: (plaza.tower.y - 3.1 * T) * s, size: big, weight: 700, color: BONE, prio: -1 });      // first: the one landmark everyone finds
  parks.forEach((p, i) => out.push({ s: PARKS[i] || 'Park', x: (p.ix + 6) * T * s, y: (p.iy + 2.2) * T * s, size: big, weight: 600, color: BONE, prio: 1 }));
  for (const b of buildings) if (b.type !== 'home') out.push({ s: BLOCK[b.type].word, x: (b.x + b.pw / 2) * s, y: (b.y + b.ph * .82) * s, size: shop, weight: 600, color: BONE, prio: 2, alt: [[0, (b.ph * .3) * s]] });
  STREETS.we.forEach((name, n) => { for (const bx of [0, 3]) out.push({ s: name, x: (bx * 15 + 9) * T * s, y: (n * 13 + 1.5) * T * s, size: st, weight: 600, color: '#c8c2b2', prio: 3 }); });
  STREETS.ns.forEach((name, n) => { for (const by of [1, 3]) out.push({ s: name, x: (n * 15 + 1.5) * T * s, y: (by * 13 + 8) * T * s, size: st, weight: 600, color: '#c8c2b2', prio: 3, up: true }); });
  return out;
}
// Spots farther out round a marker, nearest first: beside it either way, then above and below, then the corners.
const rings = new Map();
function wideRing(tw, th) {
  const key = Math.round(tw) * 64 + th;
  let out = rings.get(key);
  if (out) return out;
  if (rings.size > 256) rings.clear();
  rings.set(key, out = []);
  for (const r of [1, 1.5]) {
    const ax = tw / 2 + 10 * r, ay = (th + 4) * r;
    out.push([ax, 0], [-ax, 0], [0, -ay], [0, ay], [ax, -ay], [-ax, -ay], [ax, ay], [-ax, ay]);
  }
  return out;
}
// Lay the words out: highest priority first, each at its spot or one of its fallbacks, never over another word, a
// marker's own box, or past the map's edge. Returns those placed, with their boxes (for the tests: mapLayout).
export const mapLayout = { boxes: [], dropped: 0, map: null };
// soft: boxes only the objective's and people's names keep off (the shops' marks: a shop's own word sits by its mark).
function place(c, items, w, h, keepOut, soft = []) {
  const placed = [], boxes = keepOut.slice();
  const over = (b, list) => list.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);

  let dropped = 0;
  items.sort((a, b) => a.prio - b.prio);
  for (const it of items) {
    font(c, it.size, it.weight);
    const tw = c.measureText(it.s).width + 4, th = it.size + 3;
    const spots = [[0, 0], ...(it.alt || []), [0, -th - 2], [0, th + 2]];
    let ok = null;
    // A person's name tries every spot clear of the shops' marks first, and only then one that touches a mark. Before
    // touching one it tries a wider ring round its marker (Batch F: on a 568 x 320 phone every near spot of the way
    // out's word touched a shop). A word that may be left out (it.drop: a way out, Home) is left out rather than laid on
    // a mark: its marker, the legend and (the goal's way out) the heading's "Head for" still say what it is.
    const ring = it.prio === 0 && soft.length ? wideRing(tw, th) : [];
    for (const strict of it.prio === 0 && soft.length ? (it.drop ? [true] : [true, false]) : [false]) {
      const n = spots.length + (strict ? ring.length : 0);
      for (let i = 0; i < n; i++) {
        const [dx, dy] = i < spots.length ? spots[i] : ring[i - spots.length];
        const x = it.x + dx, y = it.y + dy;
        const b = it.up ? { x0: x - th / 2, x1: x + th / 2, y0: y - tw / 2, y1: y + tw / 2 } : { x0: x - tw / 2, x1: x + tw / 2, y0: y - th / 2, y1: y + th / 2 };
        if (b.x0 < 2 || b.y0 < 2 || b.x1 > w - 2 || b.y1 > h - 2 || over(b, boxes) || (strict && over(b, soft))) continue;
        ok = { ...it, x, y, box: b }; break;
      }
      if (ok) break;
    }
    if (!ok) { dropped++; continue; }
    boxes.push(ok.box); placed.push(ok);
  }
  return { placed, boxes: placed.map(p => ({ s: p.s, ...p.box })), dropped };
}

// Every size the city has been asked for, kept (a fight shrinks the mini-map and back: neither redraws it). Keyed by
// the bitmap's size and the world's own stamp, so a new city (a test laying another) draws afresh.
const cache = new Map();
export const layerStats = { draws: 0 };
const stamp = () => cityStamp() + ':' + buildings.length;
export function layer(w, h, scale, full, create) {
  const pw = Math.max(2, Math.ceil(w * scale)), ph = Math.max(2, Math.ceil(h * scale)), key = pw + 'x' + ph + (full ? 'F' : 'm') + stamp();
  let bm = cache.get(key);
  if (!bm) {
    if (cache.size >= 8) { const k = cache.keys().next().value; drop(cache.get(k)); cache.delete(k); }
    bm = create(pw, ph);
    const c = bm.getContext('2d');
    c.setTransform(pw / w, 0, 0, ph / h, 0, 0); c.clearRect(0, 0, w, h); c.textBaseline = 'middle';
    drawCity(c, w, h, full);
    layerStats.draws++;
    cache.set(key, bm);
  }
  return bm;
}
// A bitmap let go is shrunk to nothing, so its memory goes at once, not whenever the collector comes.
function drop(bm) { try { bm.width = bm.height = 0; } catch (e) { /* not resizable */ } }
export const forgetLayers = () => { for (const bm of cache.values()) drop(bm); cache.clear(); };

/* ---------- the objective's target ---------- */

// Where the objective points, as a place on the map: { x, y, kind, label, ref }. kind: 'person' (green: the one to see),
// 'exit' (green: the way out while someone walks with her), 'place' (gold: the help ladder's "go here").
// Someone else (a lesson, Batch L) may set G.goHere = { x, y, label } to pin a place of their own.
let mapWho = null;
export const setMapWho = who => { mapWho = who || null; };
const ok = e => e && e.alive !== false && !e.away && !e.out && !e.dying && isFinite(e.x) && isFinite(e.y);
const near = (list, p) => list.reduce((a, b) => (!a || Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a), null);
export function exitSpot() { return { x: plaza.tower.x - 80, y: plaza.tower.y }; }
// The clock face on the map (drawCity) is this wide, in map units: a ring or a word drawn on it hid the face (Batch E QA:
// "way out" sat over the clock). On the map, a way-out ring that would touch the face is moved out past its rim, the
// same way from the tower; the face itself is a box the words keep off.
export const FACE_R = 58;
export function offFace(m, s, r) {
  const tw = plaza.tower, dx = m.x - tw.x, dy = m.y - tw.y, d = Math.hypot(dx, dy) || 1, need = FACE_R + (r + 3) / s;
  if (d >= need) return m;
  const ux = d > 1 ? dx / d : -1, uy = d > 1 ? dy / d : 0;
  return { ...m, x: tw.x + ux * need, y: tw.y + uy * need };
}
const wordW = (c, str, k) => { font(c, Math.round(limit(11 * k, 10, 12)), 600); return c.measureText(str).width + 4; };
const ringR = (m, full) => (m.kind === 'person' ? 4.5 : 6) * (full ? 1.6 : 1);
// Where a way out's word may go round its ring, best first: its far side, then above or below. The last few (Batch E2)
// are for a small phone map, where the near spots all touched a shop's mark.
const exitSpots = (hw, k) => [[-hw - 10 * k, 12 * k], [-hw - 18 * k, 0], [-hw - 18 * k, 24 * k], [0, 24 * k], [0, 12 * k],
  [-hw - 10 * k, -12 * k], [0, -24 * k], [0, 36 * k], [-hw - 10 * k, 36 * k], [-hw - 18 * k, -24 * k]];
const clearFace = (list, s, full) => list.map(m => m.kind === 'exit' || m.kind === 'exitPlain' ? offFace(m, s, ringR(m, full)) : m);
// The boxes the words keep off besides the markers: the clock face always; the shops' marks for the people's names.
export function landmarkBoxes(s) {
  const tw = plaza.tower, r = FACE_R * s + 2;
  const face = [{ x0: tw.x * s - r, x1: tw.x * s + r, y0: tw.y * s - r, y1: tw.y * s + r }];
  const shops = buildings.filter(b => b.type !== 'home').map(b => {
    const g = Math.min(b.pw, b.ph) * .28 * s + 2, x = (b.x + b.pw / 2) * s, y = (b.y + b.ph / 2 - 4) * s;
    return { x0: x - g, x1: x + g, y0: y - g, y1: y + g };
  });
  return { face, shops };
}
// The full map's heading: where she is, and what is next, in plain words (Batch E QA: "You are in West Side · Ines"
// did not say who Ines was to her).
export function mapHeading(here, g) {
  const at = here ? 'You are in ' + here : '';
  const next = g && g.label ? (g.kind === 'place' ? 'Try: ' : g.kind === 'exit' ? 'Head for: ' : 'Next: ') + g.label : '';
  return at && next ? at + '  ·  ' + next : at || next;
}
export function goal() {
  const p = G.player;
  if (!p || G.realm === 'real') return null;
  // A replay or a Trial on (src/mastery.js): the practice's own place (a lesson's or a Trial's "go here"), else nothing:
  // never the story's target. The story's is back as it was when the run ends.
  if (G.mastery?.run) return G.goHere && isFinite(G.goHere.x) ? { x: G.goHere.x, y: G.goHere.y, kind: 'place', label: G.goHere.label || '', ladder: true } : null;
  // The help ladder's own "go here" in step 0 (src/guide.js: G.guide.mark), then anyone else's (G.goHere).
  const gm = G.stage === 0 && G.guide?.mark, at = gm && (isFinite(gm.x) ? gm : gm.ref || gm.at);
  if (at && isFinite(at.x) && isFinite(at.y)) return { x: at.x, y: at.y, kind: 'place', label: gm.label || gm.text || '', ladder: true };
  if (G.goHere && isFinite(G.goHere.x)) {
    // (Ruth's THE WAY OUT, L10, is the way out: one green ring and "Head for", not a gold lead over it: QA d2e2.)
    const ex = exitSpot();
    if (Math.hypot(G.goHere.x - ex.x, G.goHere.y - ex.y) < 60) return { ...ex, kind: 'exit', label: 'way out' };
    return { x: G.goHere.x, y: G.goHere.y, kind: 'place', label: G.goHere.label || '', ladder: true };
  }
  if (G.stage === 0) {
    // The lead the objective names: the guide's (src/guide.js rotates past one she is stuck on), else the first open.
    const lid = G.guide?.skip ? currentLead(LEADS) : LEADS.find(([id]) => !G.clues.includes(id))?.[0];
    const next = LEADS.find(([id]) => id === lid);
    if (!next || G.clues.length >= 4) return null;
    const id = next[0], label = next[1];
    if (id === 'clock') return { x: plaza.tower.x, y: plaza.tower.y + 2.4 * T, kind: 'place', label: 'the clock tower' };
    if (id === 'father' && G.cafeSeat) return { x: G.cafeSeat.x, y: G.cafeSeat.y, kind: 'place', label: 'your father, at the café' };
    if (id === 'hungry' && places.cafe.length) { const b = near(places.cafe.map(b => b.door), p); return { x: b.x, y: b.y, kind: 'place', label }; }
    if (id === 'work' && p.work?.door) return { x: p.work.door.x, y: p.work.door.y, kind: 'place', label };
    if (id === 'edge') {
      const m = 2.2 * T, opts = [{ x: m, y: p.y }, { x: PW - m, y: p.y }, { x: p.x, y: m }, { x: p.x, y: PH - m }];
      const e = near(opts, p); return { x: e.x, y: e.y, kind: 'place', label };
    }
    return null;
  }
  if (G.stage === 1) {
    if (G.oda && !G.oda.hidden && ok(G.oda)) return { x: G.oda.x, y: G.oda.y, kind: 'place', label: 'the stranger', ref: G.oda };
    return { x: plaza.tower.x, y: plaza.tower.y + 2.4 * T, kind: 'place', label: 'the clock tower' };
  }
  // Step 6: four eleven. Sit with him at the café's window table, then walk him to the tower (src/climax.js step6;
  // the Hall's log-out has no street map).
  if (G.stage >= 6) {
    const obj = G.objective || '';
    if (obj === STEP6.walk) return { ...exitSpot(), kind: 'exit', label: 'the clock tower' };
    if (obj === STEP6.sit) {
      const a = G.residents.find(r => r.kin && ok(r) && !r.host);
      if (a) return { x: a.x, y: a.y, kind: 'person', label: Nm.adrian + ', the window table', ref: a };
      if (G.cafeSeat) return { x: G.cafeSeat.x, y: G.cafeSeat.y, kind: 'person', label: 'the window table' };
    }
    return null;
  }
  if (G.stage >= 4) {
    // A seam Max found: reach it (gold), before anything else on the street.
    if (G.beat && G.beat.kind !== 'count' && ok(G.beat.at)) return { x: G.beat.at.x, y: G.beat.at.y, kind: 'place', label: 'the seam', ladder: true };
    const walking = G.residents.some(r => r.steady && r.dazed && !r.stay && !r.dying && !r.away);
    if (walking) {
      const ways = [{ ...exitSpot(), label: 'way out' }];
      if (G.tempExit > 0 && p.home?.door) ways.push({ x: p.home.door.x, y: p.home.door.y, label: 'front door' });
      if (G.exitDoor) ways.push({ x: G.exitDoor.x, y: G.exitDoor.y, label: Nm.exitDoor });
      const w = near(ways, p); return { x: w.x, y: w.y, kind: 'exit', label: w.label };
    }
    // The one the objective names (src/persuade.js flow: the one to talk to, wake, defend, or fetch from a doorway).
    const who = G.stage === 4 ? (flow().who || mapWho) : mapWho;
    if (ok(who)) return { x: who.x, y: who.y, kind: 'person', label: who.name, ref: who };
    if (G.stage >= 5 && /clock tower/i.test(G.objective || '')) return { ...exitSpot(), kind: 'exit', label: 'the clock tower' };
  }
  return null;
}
// The help ladder's rung 1 for the mini-map: a place to go shows there once the same lead has stood for this long with
// nothing found (the full map always shows it). A person or the way out is the current goal, always shown.
export const LADDER_IDLE = 45;
const ladder = { key: '', since: 0 };
export function goalShown(g, full) {
  if (!g) return false;
  const key = g.label + '/' + G.stage + '/' + (G.clues?.length || 0);
  if (key !== ladder.key) { ladder.key = key; ladder.since = G.t; }
  if (full || g.kind !== 'place' || g.ladder) return true;          // the guide's mark has climbed its own ladder already
  // With the guide running (src/guide.js) its ladder is the one: the mini-map shows a lead once it marks it (rung 3).
  if (G.guide?.skip && G.stage === 0) return false;
  return G.stage === 1 || G.t - ladder.since >= LADDER_IDLE;
}
export const resetLadder = () => { ladder.key = ''; ladder.since = 0; };

/* ---------- the markers ---------- */

// Who and what the map shows this frame, in the order drawn. full: the big map. Each: { kind, x, y, color, label }.
// The quiet map (default): Iris, the objective, allies walking with her, someone awake and lost, real threats (a
// Watcher out to get someone, the Warden), a seam. More HUD info adds everyone in the street, the stand-ins, Max's
// other marks, every one of the six and where Control thinks she is.
export function marks(full = false, more = hudMore()) {
  const out = [], p = G.player;
  if (!p) return out;
  const g = goal();
  for (const r of G.residents) {
    if (r.dying || r.away) continue;
    if (r.steady && r.dazed) out.push({ kind: 'ally', x: r.x, y: r.y, color: GOAL, label: full ? r.name : '' });
    else if (r.dazed) out.push({ kind: 'lost', x: r.x, y: r.y, color: BONE, label: full ? r.name : '' });
    else if (r.bot) { if (more) out.push({ kind: 'standin', x: r.x, y: r.y, color: ICE }); }
    else if (more && !(r.authored && G.stage === 4 && !r.awake)) out.push({ kind: 'resident', x: r.x, y: r.y, color: BONE });
  }
  // The six still asleep (step 4): the objective's one, green; with More HUD info all six (green once ready).
  if (G.stage === 4) for (const r of G.residents) {
    if (!r.authored || r.bot || r.awake || r.dying || r.away) continue;
    const target = g?.ref === r;
    if (!more && !target) continue;
    out.push({ kind: 'sleeper', x: r.x, y: r.y, color: target || r.doubt >= 3 ? GOAL : BONE, label: full || target ? r.name : '' });
  }
  // Their homes, once Iris knows them (she has talked to them): a house outline, on the big map.
  if (full && G.stage >= 4) for (const r of G.residents) {
    if (!r.authored || r.awake || r.dying || r.away || !r.home?.door || !(r.met || r.doubt >= 1)) continue;
    out.push({ kind: 'home', x: r.home.door.x, y: r.home.door.y - 40, color: g?.ref === r ? GOAL : BONE, label: r.name + "'s home" });
  }
  if (full && p.home?.door) out.push({ kind: 'home', x: p.home.door.x, y: p.home.door.y - 40, color: BONE, label: 'Home' });
  if (full && G.cafeSeat && G.stage !== 5 && G.stage < 6) out.push({ kind: 'landmark', x: G.cafeSeat.x, y: G.cafeSeat.y, color: BONE, label: Nm.adrian });
  // Threats: a Watcher still in the street and not on its way out; the Warden.
  for (const u of G.ushers) {
    if (u.alive === false || u.dying) continue;
    if (u.leaving && !more) continue;
    out.push({ kind: 'watcher', x: u.x, y: u.y, color: RED });
  }
  if (G.registrar?.alive) out.push({ kind: 'warden', x: G.registrar.x, y: G.registrar.y, color: RED, label: full ? Nm.warden : '' });
  const told = G.stage >= 4 && more && known('player', 20);
  if (told && G.ushers.some(u => u.target === p && !u.leaving && u.alive) && Math.hypot(told.x - p.x, told.y - p.y) > 40) out.push({ kind: 'told', x: told.x, y: told.y, color: RED });
  // Max's marks: a seam always (gold, it is the goal while it stands); the others with More HUD info.
  for (const m of G.marks) {
    if (!ok(m?.ref)) continue;
    const seam = G.beat?.at === m.ref;
    if (seam || more) out.push({ kind: seam ? 'seam' : 'mark', x: m.ref.x, y: m.ref.y, color: seam ? SEAM : BONE, label: full && seam ? 'seam' : '' });
  }
  // The stranger before the stutter is known: only with More (she is the objective's place in step 1).
  if (G.oda && !G.oda.hidden && more && G.stage !== 1) out.push({ kind: 'stranger', x: G.oda.x, y: G.oda.y, color: BONE });
  // (One of the six as the target is already its green diamond above.)
  const pinned = g?.kind === 'person' && out.some(o => o.kind === 'sleeper' && o.x === g.x && o.y === g.y);
  if (goalShown(g, full) && !pinned) out.push({ kind: g.kind === 'place' ? 'goto' : g.kind, x: g.x, y: g.y, color: g.kind === 'place' ? SEAM : GOAL, label: full ? g.label : '' });
  // Walking someone out with More HUD info: every way out, not only the nearest.
  if (more && g?.kind === 'exit') {
    const ways = [exitSpot()];
    if (G.tempExit > 0 && p.home?.door) ways.push(p.home.door);
    if (G.exitDoor) ways.push(G.exitDoor);
    for (const w of ways) if (w.x !== g.x || w.y !== g.y) out.push({ kind: 'exit', x: w.x, y: w.y, color: GOAL, label: '' });
  }
  // The way out with nobody walking: on the big map, so it can be found (white, it is not the goal yet).
  if (full && G.stage >= 2 && g?.kind !== 'exit') out.push({ kind: 'exitPlain', ...exitSpot(), color: BONE, label: 'way out' });
  out.push({ kind: 'iris', x: p.x, y: p.y, color: BONE, facing: p.facing ?? 0 });
  return out;
}

function marker(c, m, s, full) {
  const x = m.x * s, y = m.y * s, k = full ? 1.6 : 1;
  switch (m.kind) {
    case 'ally': rect(c, x - 3 * k, y - 3 * k, 6 * k, 6 * k, INK); rect(c, x - 2 * k, y - 2 * k, 4 * k, 4 * k, m.color); break;
    case 'lost': dot(c, x, y, 3 * k, INK); dot(c, x, y, 2 * k, m.color); break;
    case 'standin': c.strokeStyle = m.color; c.lineWidth = 1; c.strokeRect(x - 2 * k, y - 2 * k, 4 * k, 4 * k); break;
    case 'resident': rect(c, x - 1, y - 1, 2.3, 2.3, m.color); break;
    case 'sleeper': c.save(); c.translate(x, y); c.rotate(Math.PI / 4); rect(c, -4 * k, -4 * k, 8 * k, 8 * k, INK); rect(c, -2.6 * k, -2.6 * k, 5.2 * k, 5.2 * k, m.color); c.restore(); break;
    case 'home': {
      c.beginPath(); c.moveTo(x - 6, y + 5); c.lineTo(x - 6, y - 1); c.lineTo(x, y - 7); c.lineTo(x + 6, y - 1); c.lineTo(x + 6, y + 5); c.closePath();
      c.fillStyle = INK; c.fill(); c.strokeStyle = m.color; c.lineWidth = 1.6; c.stroke(); break;
    }
    case 'landmark': dot(c, x, y, 4, INK); dot(c, x, y, 2.6, m.color); break;
    case 'watcher': line(c, x - 3 * k, y - 3 * k, x + 3 * k, y + 3 * k, INK, 4 * k); line(c, x + 3 * k, y - 3 * k, x - 3 * k, y + 3 * k, INK, 4 * k);
      line(c, x - 3 * k, y - 3 * k, x + 3 * k, y + 3 * k, m.color, 2 * k); line(c, x + 3 * k, y - 3 * k, x - 3 * k, y + 3 * k, m.color, 2 * k); break;
    case 'warden': rect(c, x - 4 * k, y - 4 * k, 8 * k, 8 * k, m.color); rect(c, x - 2 * k, y - 2 * k, 4 * k, 4 * k, INK); break;
    case 'told': c.setLineDash([2, 2]); dot(c, x, y, 5 * k, m.color, 1.2); c.setLineDash([]); break;
    // A seam is a diamond, never a ring like the way out (Batch H stream C: gold and green are one colour to a
    // red-green colour-blind eye; the shapes keep them apart).
    case 'seam': { const r = 6 * k; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.lineWidth = 3.4; c.strokeStyle = INK; c.stroke(); c.lineWidth = 1.6; c.strokeStyle = m.color; c.stroke(); break; }
    case 'mark': dot(c, x, y, 5 * k, m.color, 1.2); break;
    case 'stranger': dot(c, x, y, 3.5 * k, m.color, 1.7); break;
    case 'goto': {        // gold: go here. A ring and a slow pulse, with ticks like the street's rings.
      const r = (full ? 11 : 6) + (G.calm ? 0 : Math.sin(G.t * 3) * 1.2);
      dot(c, x, y, r + 1.5, INK, 3); dot(c, x, y, r, m.color, 1.8);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; line(c, x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * (r + 4 * k), y + Math.sin(a) * (r + 4 * k), m.color, 1.4); }
      break;
    }
    case 'person': case 'exit': case 'exitPlain': {
      const r = m.kind === 'person' ? 4.5 * k : 6 * k;
      dot(c, x, y, r + 1.5, INK, 3); dot(c, x, y, r, m.color, 2);
      if (m.kind === 'person') dot(c, x, y, 1.8 * k, m.color);
      break;
    }
    case 'iris': {
      // An arrow that points the way she faces, over the camera's cone (the keys are turned to the camera).
      if (G.is3d && !m.key) {
        c.save(); c.translate(x, y); c.rotate(G.camYaw);
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, full ? 34 : 21, -.5, .5); c.closePath();
        c.fillStyle = '#fff5dc30'; c.fill(); c.restore();
      }
      c.save(); c.translate(x, y); c.rotate(m.facing);
      const a = full ? 9 : 6;
      c.beginPath(); c.moveTo(a * 1.25, 0); c.lineTo(-a * .8, -a * .8); c.lineTo(-a * .35, 0); c.lineTo(-a * .8, a * .8); c.closePath();
      c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = INK; c.stroke(); c.fillStyle = m.color; c.fill();
      c.restore(); break;
    }
  }
  // (The big map's names are laid out together by place(), in drawMapPanel.)
}

/* ---------- the mini-map ---------- */

const SIZES = { touch: 92, compact: 108, combat: 128, wide: 178 };
let warm = false;
// The mini-map in the corner. Returns where the HUD above it may reach down to (as field.js's map() did).
export function miniMap(c, w, h, mini, d, scale, create) {
  if (d.real || G.dialog) return h - 42;
  const mw = d.touch ? (d.mapW || SIZES.touch) : d.compact ? SIZES.compact : d.combat ? SIZES.combat : mini?.width || SIZES.wide, mh = mw * PH / PW, s = mw / PW;
  // On a phone the bottom corners belong to the thumbs: the map goes up beside the menu button, smaller.
  const left = d.touch ? (d.lefty ? d.corner + 2 : w - mw - d.corner - 2) : w - mw - 30, top = d.touch ? 18 : h - mh - 30;
  c.save(); c.translate(left, top);
  shadow(c, mw * .58, mh * .55, mw * 1.26, mh * 1.24);
  if (create) {
    c.drawImage(layer(mw, mh, scale, false, create), 0, 0, mw, mh);
    // The size a fight shrinks it to is drawn now, in a quiet moment, not in the fight's first frame.
    if (!warm && !d.touch && !d.compact) { warm = true; layer(SIZES.combat, SIZES.combat * PH / PW, scale, false, create); }
  } else { c.save(); drawCity(c, mw, mh, false); c.restore(); }
  rect(c, 0, 0, mw, 1, '#fff5dc55'); rect(c, 0, mh - 1, mw, 1, '#fff5dc55'); rect(c, 0, 0, 1, mh, '#fff5dc55'); rect(c, mw - 1, 0, 1, mh, '#fff5dc55');
  for (let i = 0; i <= 40; i++) {
    const X = mw * i / 40;
    rect(c, X, mh + 2, 1, i % 5 ? 3 : 7, BONE);
    rect(c, X, -2, 1, i % 5 ? -3 : -7, BONE);
  }
  if (!d.touch && hudMore()) { label(c, '↑ NORTH', 0, -20, BONE); label(c, G.story?.met411 ? '04:11 PM' : '04:10 PM', mw, -20, BONE, 'right'); }
  // Clipped to its frame: a marker by the edge never spills over the HUD beside it.
  c.save(); c.beginPath(); c.rect(-6, -6, mw + 12, mh + 12); c.clip();
  for (const m of clearFace(marks(false), s, false)) marker(c, m, s, false);
  c.restore();
  // A tap (or click) on it opens the full map.
  if (!G.help) zone(c, -4, -4, mw + 8, mh + 8, { key: 'minimap', tap: () => openMap() });
  if (!d.touch && !d.compact && hudMore()) label(c, '{map} MAP', mw, mh + 18, BONE, 'right');
  c.restore();
  return d.touch ? h : top - 34;
}

/* ---------- the full map (M) ---------- */

// Opens like the pause menu (the world waits: it rides on the notes' pause, G.help, as the camp panel does), but keeps
// the mouse captured if it was: M closes it and play goes straight on. Esc closes it too (and, with the mouse
// captured, the browser lets the mouse go: src/input.js turns that release into the same Esc).
export function canMap() {
  return !!(G.started && !G.over && !G.code && !G.dialog && !G.help && !G.padLost && !G.watch && !G.fade && G.realm !== 'real' && G.control !== 'tick');
}
export function openMap() {
  if (!canMap()) return false;
  G.help = true; G.notesPage = 0; G.menu = { screen: 'map', sel: 0, from: null, t: 0 };
  return true;
}
export function closeMap() {
  if (G.menu?.screen !== 'map') return false;
  G.menu = null; G.help = false; G.menuT = G.t;
  return true;
}
// Keys while it is up: M, Esc, Backspace (and the pad's B, which presses Esc in a menu) close it. The mouse turns
// nothing behind it.
export function updateMapPanel(m) {
  look.dx = look.dy = 0; look.wheel = 0;
  if (G.fade || G.realm === 'real' || G.dialog) { closeMap(); return; }      // a fade between places (or a scene) takes over: the map gives way
  if (hit('KeyM', 'Escape', 'Backspace', 'NavOk', 'Enter')) closeMap();
}

export function drawMapPanel(c, w, h, scale, create) {
  rect(c, -safe.l, -safe.t, w + safe.l + safe.r, h + safe.t + safe.b, '#070a0bf2');
  // Wide: a heading, the district names over the map, a legend beside it. Small (a phone on its side): one line of
  // heading beside CLOSE, the map filling the rest, the districts' names inside it, no legend.
  // A phone on its side is wider than the map: the heading and CLOSE go in a column beside it, and the map takes the
  // whole height.
  const small = w < 900 || h < 560, side = small && w - (h - 30) * PW / PH > 150;
  const legendW = small ? 0 : 230, pad = small ? 10 : 26, top = side ? 18 : small ? 54 : 92, foot = side ? 8 : small ? 8 : 46;
  const colW = side ? Math.min(220, w - (h - top - foot) * PW / PH - pad * 3) : 0;
  const availW = w - pad * 2 - legendW - (legendW ? 20 : 0) - (colW ? colW + pad : 0), availH = h - top - foot;
  const mw = Math.max(120, Math.min(availW, availH * PW / PH)), mh = mw * PH / PW, s = mw / PW;
  const x0 = pad + (availW - mw) / 2, y0 = top + (availH - mh) / 2;
  const bw = side ? Math.min(colW, 110) : small ? 84 : 96, bh = small ? 34 : 36, bx = w - pad - bw;
  const here = G.player ? areaName(G.player.x < EDGE[0] ? 0 : G.player.x < EDGE[1] ? 1 : 2) : '';
  const g = goal(), where = mapHeading(here, g);
  if (side) {
    const cx = w - pad - colW;
    text(c, Up.district, cx, 70, 15, BONE, 400, 'left', colW);
    wrap(c, where.replace('  ·  ', ' · '), colW, 12, 500).slice(0, 6).forEach((ln, i) => text(c, ln, cx, 92 + i * 16, 12, '#d8ceb8', 500, 'left', colW));
  } else if (small) {
    text(c, Up.district, pad, 18, 15, BONE, 400, 'left');
    text(c, where, pad, 38, 12, '#d8ceb8', 500, 'left', bx - pad - 12);
  } else {
    text(c, Up.district + ' · ' + Up.city, pad, 30, 22, BONE, 300, 'left');
    text(c, where, pad, 52, 13, '#d8ceb8', 500, 'left', bx - pad - 20);
  }
  c.save(); c.translate(x0, y0);
  if (create) c.drawImage(layer(mw, mh, scale, true, create), 0, 0, mw, mh); else drawCity(c, mw, mh, true);
  c.strokeStyle = '#fff5dc66'; c.lineWidth = 1; c.strokeRect(.5, .5, mw - 1, mh - 1);
  const k = limit(s * T / 16, 1, 1.6), list = clearFace(marks(true), s, true);
  for (const m of list) marker(c, m, s, true);
  // The words. Markers keep a box of their own clear; the district names come first (over the map when wide, along
  // its top row inside it when small), then the objective and people, landmarks, shops and streets.
  const lm = landmarkBoxes(s);
  const keep = list.filter(m => m.kind !== 'resident').map(m => ({ x0: m.x * s - 7 * k, x1: m.x * s + 7 * k, y0: m.y * s - 7 * k, y1: m.y * s + 7 * k })).concat(lm.face);
  const items = [], xs = [0, EDGE[0], EDGE[1], PW], dsz = small ? 10 : 13;
  // A way out stands west of the clock face: its word goes to its far side first, then above or below, never on the face.
  for (const m of list) if (m.label && m.kind !== 'goto') items.push({ s: m.label, x: m.x * s, y: m.y * s + (m.kind === 'landmark' ? 11 : -12) * k, size: Math.round(limit(11 * k, 10, 12)), weight: 600, color: m.color, prio: 0,
    alt: m.kind === 'exit' || m.kind === 'exitPlain' ? exitSpots(wordW(c, m.label, k) / 2, k) : [[0, 12 * k], [14 * k + 20, 0], [-14 * k - 20, 0]],
    drop: m.kind === 'exit' || m.kind === 'exitPlain' || m.kind === 'home' });      // (the goal's way out: the heading names it)
  items.push(...staticLabels(s));
  const laid = place(c, items, mw, mh, keep, lm.shops);
  for (const it of laid.placed) {
    if (it.up) { c.save(); c.translate(it.x, it.y); c.rotate(-Math.PI / 2); text(c, it.s, 0, 0, it.size, it.color, it.weight, 'center'); c.restore(); }
    else text(c, it.s, it.x, it.y, it.size, it.color, it.weight, 'center');
  }
  zone(c, 0, 0, mw, mh, { key: 'map', tap: () => closeMap() });
  c.restore();
  // District names over the map, centred on their part, shrunk to fit it (never run together).
  c.letterSpacing = '1.6px';
  for (let i = 0; i < 3; i++) {
    const room = (xs[i + 1] - xs[i]) * s - 10, name = Up[['west', 'square', 'east'][i]];
    let size = dsz; font(c, size, 700); while (size > 7 && c.measureText(name).width > room) font(c, --size, 700);
    text(c, name, x0 + (xs[i] + xs[i + 1]) / 2 * s, y0 - (small ? 7 : 13), DISTRICT[i], 700, 'center', room);
  }
  c.letterSpacing = '0px';
  mapLayout.boxes = laid.boxes; mapLayout.dropped = laid.dropped; mapLayout.map = { x0, y0, w: mw, h: mh, s };
  if (legendW) legend(c, w - pad - legendW, top + 6, legendW);
  // A close button a thumb can find, top right (a tap on the map closes it too).
  c.strokeStyle = '#fff5dcaa'; c.lineWidth = 1.5; c.strokeRect(bx, small ? 8 : 14, bw, bh);
  text(c, 'CLOSE', bx + bw / 2, (small ? 8 : 14) + bh / 2, 14, BONE, 700, 'center');
  zone(c, bx - 6, small ? 2 : 8, bw + 12, Math.max(48, bh + 12), { key: 'mapclose', tap: () => closeMap() });
  if (!small) text(c, pick('{map} or {back} closes the map', '{back} closes the map', 'Tap the map to close it'), w / 2, h - 20, 13, '#d8ceb8', 500, 'center');
}
const LEGEND_ROWS = [
  ['iris', 'You, facing'], ['goto', 'Go here (a lead)'], ['person', 'The one to see'], ['exit', 'The way out'],
  ['ally', 'Walking with you'], ['watcher', Nm.watchers + ': danger'], ['seam', 'A seam'], ['home', 'A home you know'],
];
function legend(c, x, y, w) {
  label(c, 'THE MAP', x, y, BONE);
  let Y = y + 26;
  for (const [type, word] of Object.entries(BLOCK)) {
    rect(c, x, Y - 7, 22, 14, word.fill); rect(c, x + 3, Y - 4, 16, 8, word.roof);
    if (type !== 'home') glyph(c, type, x + 11, Y, 5);
    text(c, word.word, x + 32, Y, 13, BONE, 500); Y += 22;
  }
  rect(c, x, Y - 7, 22, 14, C.park); text(c, 'Park', x + 32, Y, 13, BONE, 500); Y += 22;
  rect(c, x, Y - 7, 22, 14, C.road); for (let i = 0; i < 4; i++) rect(c, x + 2 + i * 5, Y - 6, 3, 12, C.zebra); text(c, 'Road and zebra', x + 32, Y, 13, BONE, 500); Y += 30;
  const colours = { iris: BONE, goto: SEAM, person: GOAL, exit: GOAL, ally: GOAL, watcher: RED, seam: SEAM, home: BONE };
  for (const [kind, word] of LEGEND_ROWS) {
    marker(c, { kind, x: (x + 11), y: Y, color: colours[kind], facing: 0, key: true }, 1, true);
    text(c, word, x + 32, Y, 13, BONE, 500); Y += 24;
  }
  Y += 8;
  for (let i = 0; i < 3; i++) { rect(c, x, Y - 2, 22, 4, DISTRICT[i]); text(c, areaName(i), x + 32, Y, 13, BONE, 500); Y += 20; }
}

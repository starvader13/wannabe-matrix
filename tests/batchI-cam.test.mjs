// Batch I, stream iCam item 1: nothing thin on the street hides Iris in a fight. A corner's street-name blades and its
// pole sat between the camera and her and hid her dodge (the Mercer Street sign). Runs the real loop
// (tools/cam/occlusion.mjs: two rays from the lens to her chest and head, each frame of the fight shot, through what the
// shaders really keep).
import test from 'node:test';
import assert from 'node:assert/strict';
import { G, step, _debug, fight, dice, begin } from '../tools/cam/occlusion.mjs';
import { contexts, keys, pressed } from '../tools/anim/scene.mjs';
import { corners } from '../src/wayfind.js';
import { T, walkPx } from '../src/world.js';
const { seeStep, SEE, _watched, _merged, _shared } = await import('../src/street3d.js');      // (after the loop has set up 'three')

test('item 1: in a fight a hole opens within a fifth of a second, in the air too; off a fight nothing changes', () => {
  const run = (air, t, fight, o = { see: 0, dwell: 0 }) => { for (let i = 0; i < Math.round(t * 60); i++) seeStep(o, true, air, 1 / 60, fight); return o.see; };
  assert.ok(run(true, 0.2, true) > 0.6, 'a sign that comes between the lens and her in a dodge opens before the dodge is out');
  assert.ok(run(false, 0.25, true) > 0.85, 'on the ground in a fight: open in a quarter of a second');
  assert.equal(run(false, 0.2, false), 0, 'walking: a post she passes in a fifth of a second is still left whole');
  assert.equal(run(true, 2, false), 0, 'jumping, no fight: nothing new opens in the air');
  assert.ok(SEE.fight.wait < SEE.wait && SEE.fight.open < SEE.open);
});

test('item 1: fights by corner signs, lamps and café fronts: Iris hidden in under 1.5% of fight frames, never by a corner sign for long', () => {
  // Before Batch I, on these same fights (tools/cam/occlusion.mjs 20 1 2 3): 2.7% of fight frames, a corner sign behind
  // 228 of them and a banner behind 121. After: 0.4%, 2 and 2.
  const rnd = dice(11), tot = { fight: 0, hid: 0, by: {} };
  for (const [i, kind] of ['sign', 'sign', 'cafe'].entries()) {
    const r = fight(kind, rnd, i % 2 === 0); if (!r) continue;
    tot.fight += r.fight; tot.hid += r.hid;
    for (const k in r.by) tot.by[k] = (tot.by[k] || 0) + r.by[k];
  }
  assert.ok(tot.fight > 450, `the fights happened (${tot.fight} frames)`);
  const share = tot.hid / tot.fight;
  assert.ok(share < 0.015, `hidden ${(share * 100).toFixed(1)}% (${JSON.stringify(tot.by)})`);
  assert.ok((tot.by['corner signs'] || 0) <= 6, `corner signs ${tot.by['corner signs']}`);
});

test('item 1: the corner signs, the district banners, the street cameras\' poles and the café awnings all take the lens', () => {
  const blades = _merged.find(m => m.name === 'corner signs');
  assert.ok(blades, 'the corner signs are watched');
  assert.ok([].concat(blades.material).every(m => m.userData.lens && m.defines?.LENS_VERTEX !== undefined), 'their material opens');
  const parts = blades.userData.see.parts, n = blades.geometry.attributes.position.count;
  assert.equal(parts.length * 16, n, 'one part a corner, sixteen vertices each');
  assert.equal(blades.geometry.attributes.aSee.count, n);
  assert.ok(_watched.some(o => o.name === 'district banners' && o.userData.hangs), 'banners');
  // the street cameras' poles are built with the cameras (stage 4)
  assert.ok(_watched.some(o => o.name === 'street camera poles'), 'street camera poles');
  assert.ok(_shared.length >= 1 && _shared.every(e => e.m.userData.awning) && _shared.some(e => e.boxes.length > 0), 'awnings');
  // the rest of the city past the edge is cut with the district's walls
  let root = blades; while (root.parent) root = root.parent;
  const sky = []; root.traverse(o => { if (o.isMesh && o.material?.emissiveMap && o.geometry.attributes.position.count > 400 && o.material.normalMap) sky.push(o); });
  assert.ok(sky.length >= 4 && sky.every(o => o.material.clippingPlanes?.length === 4), `skyline cut (${sky.length})`);
});

// Stand Iris at (x, y) px with the camera at yaw, nobody after her, and let the view settle.
function stand(x, y, yaw, pitch, settle = 30) {
  begin(); keys.clear(); pressed.clear();
  const p = G.player;
  for (const e of G.ents) if (e !== p && (e.kind === 'usher' || e.kind === 'registrar')) { e.away = true; e.alive = false; }
  Object.assign(p, { x, y, vx: 0, vy: 0, dodge: null, vault: null, roof: false, dropT: 0, ko: 0, perfectT: 0 });
  _debug.cam.yaw = yaw; _debug.cam.pitch = pitch;
  for (let i = 0; i < settle; i++) step();
  return p;
}

test('item 1: a corner\'s blades standing between the camera and Iris open round her, and close again once clear', () => {
  const blades = _merged.find(m => m.name === 'corner signs'), parts = blades.userData.see.parts, A = blades.geometry.attributes.aSee;
  let opened = null;
  for (const [i, s] of corners().signs.entries()) {
    for (const a of [0, 1.571, 3.142, 4.712]) {
      const x = (s.x + Math.cos(a) * 2) * T, y = (s.y + Math.sin(a) * 2) * T;
      if (!walkPx(x, y)) continue;
      stand(x, y, a, 0.12, 2);
      const part = parts[i], before = part.see;
      for (let f = 0; f < 40; f++) step();
      if (before < 0.05 && part.see > 0.9) { opened = { i, part }; break; }
    }
    if (opened) break;
  }
  assert.ok(opened, 'some corner sign between the lens and her opened');
  const { part } = opened;
  assert.ok(A.array[part.from] > 0.9 && A.array[part.from + part.count - 1] > 0.9, 'all its vertices carry the hole to the shader');
  assert.equal(A.array[parts[(opened.i + 1) % parts.length].from], 0, 'another corner is left whole');
  // walk the camera round so the sign is behind the camera: it closes
  _debug.cam.yaw += Math.PI; for (let f = 0; f < 60; f++) step();
  assert.ok(part.see < 0.1, `closed again (${part.see})`);
});

/* ---------- item 2, in the real 3D view: speech plates whole on the glass, none for someone off screen ---------- */

// Every word written on a 2D context this frame: [{ s, x, y }].
function written(fn) {
  const out = [], put = [];
  for (const c of contexts) { const was = Object.getOwnPropertyDescriptor(c, 'fillText'); put.push([c, was]); c.fillText = (s, x, y) => out.push({ s: String(s), x, y }); }
  try { fn(); } finally { for (const [c] of put) delete c.fillText; }
  return out;
}
const LINE = 'Is it Tuesday? It feels like a Tuesday.';
// A point on the pavement near her whose speech anchor lands where want(sx, sy) says, seen from the lens.
function spots(want) {
  const p = G.player, out = [];
  for (let r = 30; r < 320; r += 12) for (let k = 0; k < 48; k++) {
    const x = p.x + Math.cos(k / 48 * 6.283) * r, y = p.y + Math.sin(k / 48 * 6.283) * r;
    if (!walkPx(x, y)) continue;
    const q = G.toScreen(x, y, 1.42);
    if (!q.behind && want(q.x, q.y)) out.push({ x, y, q });
  }
  return out;
}
function say(at) {
  const f = { x: at.x, y: at.y, h: 0, up: 0, text: LINE, t: 0.6, life: 30, tone: 'say' };
  G.floaters.push(f);
  const got = written(() => step()).filter(w => w.s === LINE);
  G.floaters.splice(G.floaters.indexOf(f), 1);
  return got;
}
test('item 2: a resident at the left edge of the picture says a line: the plate is drawn whole; one out of the picture draws nothing', () => {
  stand(G.player.x, G.player.y, _debug.cam.yaw, 0.3, 20);
  const W = innerWidth, wordW = LINE.length * 8;                // (the loop's stand-in measures 8 px a letter)
  let drawn = 0;
  for (const at of spots((sx, sy) => sx > 2 && sx < 40 && sy > 80 && sy < innerHeight - 80).slice(0, 12)) {
    const got = say(at); if (!got.length) continue;           // (a wall in the way: not said)
    drawn++;
    for (const w of got) assert.ok(w.x - wordW / 2 >= 0 && w.x + wordW / 2 <= W, `whole: centre ${w.x.toFixed(0)}, anchor ${at.q.x.toFixed(0)}`);
  }
  assert.ok(drawn > 0, 'a line at the edge was drawn');
  let tried = 0;
  for (const at of spots(sx => sx < -wordW || sx > W + wordW).slice(0, 12)) { tried++; assert.equal(say(at).length, 0, `off screen at ${at.q.x.toFixed(0)}: not pinned to the edge`); }
  assert.ok(tried > 0, 'somewhere off screen was tried');
});


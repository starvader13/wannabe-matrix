// Batch I, stream iCam item 1: nothing thin on the street hides Iris in a fight. A corner's street-name blades and its
// pole sat between the camera and her and hid her dodge (the Mercer Street sign). Runs the real loop
// (tools/cam/occlusion.mjs: two rays from the lens to her chest and head, each frame of the fight shot, through what the
// shaders really keep).
import test from 'node:test';
import assert from 'node:assert/strict';
import { G, fight, dice, KEEP } from '../tools/cam/occlusion.mjs';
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
  assert.ok(KEEP > 0.5);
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

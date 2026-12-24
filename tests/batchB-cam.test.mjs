// Batch B, camera / visuals / health slice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/state.js';
import { makePlayer } from '../src/player.js';
import { newFighter, startAttack, updateAttack } from '../src/combat.js';
import { fire, updateShots } from '../src/guns.js';
import { cars } from '../src/traffic.js';
import { things } from '../src/things.js';
import { T, W, tiles, BUILD, clearSolids } from '../src/world.js';
import { CLIMB } from '../src/traversal.js';

const wall = 20 * T, x = 18 * T;
function scene() {
  cars.length = things.length = 0; tiles.fill(0); clearSolids(); tiles.fill(BUILD, 20 * W, 26 * W);
  const p = makePlayer(x, wall - 7);
  Object.assign(G, { started: true, realm: 'sim', control: 'wren', is3d: true, stage: 4, rank: 2, player: p, ents: [p], ushers: [], shots: G.shots || [], slow: false, t: 0, hold: 0 });
  G.shots.length = 0;
  // Half way up the face: her hands not yet on the coping, her roof flag still down.
  p.climb = { t: 0.5, total: 1, h: 7.2, face: wall, ax: false, s: 1, d0: 7 };
  p.roof = false;
  return p;
}

test('item 14: a Watcher at the foot of a building cannot land blows on Iris high on its wall', () => {
  const p = scene();
  const u = newFighter('usher', p.x, p.y - 28, { target: p, alive: true });
  u.facing = Math.PI / 2; G.ents.push(u);
  const hp = p.hp;
  for (let k = 0; k < 4; k++) { startAttack(u, 'usher', u.facing); for (let i = 0; i < 60 && u.atk.phase !== 'idle'; i++) updateAttack(u, 1 / 60); }
  assert.equal(p.hp, hp, 'no damage while she climbs');
  // Back on the street (the climb over), the same blow lands.
  p.climb = null;
  startAttack(u, 'usher', u.facing); for (let i = 0; i < 60 && u.atk.phase !== 'idle'; i++) updateAttack(u, 1 / 60);
  assert.ok(p.hp < hp, 'on the street it lands');
});

test('item 14: a recall bolt passes under Iris high on a wall', () => {
  const p = scene();
  const u = newFighter('usher', p.x, p.y - 120, { target: p, alive: true }); G.ents.push(u);
  const hp = p.hp;
  fire(u, Math.PI / 2, 600, 10);
  for (let i = 0; i < 40; i++) updateShots(1 / 60);
  assert.equal(p.hp, hp);
});

// ---- the camera ----
import { Plane, Vector3, PerspectiveCamera } from '../vendor/three/three.module.js';
import * as camMod from '../src/camera.js';
const { cutWalls, CUT } = camMod;

test('camera: a building corner right against the lens, beside the sight line, is cut away (the corner fight)', () => {
  const planes = [0, 1, 2, 3].map(() => new Plane()), root = new Vector3(0, 0, 0), eye = new Vector3(-5, 1.6, 0);
  // A corner a third of a tile to the lens's side, just ahead of it, and nothing on the line to Iris itself.
  const corner = (x, y, z) => x > -4.9 && x < -3 && z > 0.3 && z < 3 && y < 8;
  assert.equal(cutWalls(planes, corner, eye, root), true, 'cut');
  assert.ok(planes[0].distanceToPoint(new Vector3(-4.5, 1.5, 0.4)) < 0 && planes[3].distanceToPoint(new Vector3(-4.5, 1.5, 0.4)) < 0, 'the corner is inside the cut');
  // A building well off to the side (a street's width away) is left alone.
  assert.equal(cutWalls(planes, (x, y, z) => z > 2 && z < 5 && y < 8, eye, root), false);
});

test('camera: the lens inside a wall (the first instant of a roof drop) is cut at once, even in the air', () => {
  const planes = [0, 1, 2, 3].map(() => new Plane()), root = new Vector3(0, 0, 0), eye = new Vector3(-4, 1.6, 0);
  const wall = (x, y) => x < -3.6 && x > -4.4 && y < 6;
  const ease = { k: 0, hold: 0, seen: 0, air: true, dt: 1 / 60 };
  assert.equal(cutWalls(planes, wall, eye, root, ease), true, 'opens on the first frame');
  assert.ok(-(planes[2].constant + planes[3].constant) / 2 >= CUT.body);
});

test('camera: a seam turns a building to blueprint only away from the lens', () => {
  assert.equal(typeof camMod.wireAway, 'function');
  const eye = { x: 10, y: 2, z: 10 };
  assert.equal(camMod.wireAway(11, 9, 14, 13, eye), false, 'the building beside the camera keeps its bricks');
  assert.equal(camMod.wireAway(10 + camMod.WIRE_NEAR + 1, 9, 30, 13, eye), true, 'one down the street flickers');
});

test('lens: a tree crown between the camera and Iris thins only round her, not across the whole picture', async () => {
  await import('../tools/cam/probe.mjs');
  const fol = await import('../src/foliage.js');
  assert.equal(typeof fol.crownVeil, 'function');
  const wren = new Vector3(0, 0, -5);
  assert.ok(Math.abs(fol.crownVeil(new Vector3(0, 0.2, 3), wren, 1) - fol.CROWN_VEIL) < 1e-9, 'over her: the full veil');
  for (const z of [1.5, 3]) assert.equal(fol.crownVeil(new Vector3(2.5 * z / 5, 0, z), wren, 1), 0, `far to her side at depth ${z}: whole`);
});

test('lens: the one Iris is fighting gets a hole of its own (a traffic light in front of the Warden)', async () => {
  const st = await import('../src/street3d.js');
  const wren = new Vector3(0, 0, -5), foe = new Vector3(1.5, 0, -6);
  const inFront = new Vector3(1.5 * 3 / 6, 0, 3);           // on the line to the foe, half way
  assert.equal(st.lensKeep(inFront, wren, 1), 1, 'Iris alone: the post in front of the foe stays');
  assert.equal(st.lensKeep(inFront, wren, 1, foe), 0, 'with the foe: it opens');
  const c = new PerspectiveCamera(50, 1.6, 0.1, 100); c.position.set(0, 2, 6); c.lookAt(0, 0.75, 0); c.updateMatrixWorld();
  st.aimLens(c, 0, 0.75, 0, true, false, { x: 1, y: 0.75, z: -1 });
  assert.equal(st.lens.uFoeOn.value, 1);
  st.aimLens(c, 0, 0.75, 0, true, false);
  assert.equal(st.lens.uFoeOn.value, 0);
});

test('seams: late in the story only a building or two goes to blueprint, never by the lens or Iris, never on the feed', () => {
  const eye = { x: 0, z: 0 }, iris = { x: 5, z: 0 };
  const far = Array.from({ length: 10 }, (_, i) => ({ x0: 20 + i * 4, z0: 10, x1: 22 + i * 4, z1: 13 }));
  assert.equal(camMod.seamWires(far, eye, iris, 1, false).length, 2, 'the district slipping badly: two');
  assert.equal(camMod.seamWires(far, eye, iris, 0.3, false).length, 1, 'early on: one');
  assert.equal(camMod.seamWires(far, eye, iris, 1, true).length, 0, "none on Max's feed");
  assert.equal(camMod.seamWires([{ x0: 7, z0: -1, x1: 9, z1: 1 }], eye, iris, 1, false).length, 0, 'none beside Iris');
  assert.equal(camMod.seamWires([{ x0: 1, z0: 1, x1: 3, z1: 3 }], eye, iris, 1, false).length, 0, 'none beside the lens');
});

test('lens: a lamp post a pace in front of the glass fades as a whole; a tree, a post behind the lens or past Iris does not', async () => {
  await import('../tools/cam/probe.mjs');
  const st = await import('../src/street3d.js');
  assert.equal(typeof st.nearPost, 'function');
  const eye = { x: 0, y: 1.6, z: 0 }, box = (x0, z0, x1, z1, h = 3) => [x0, 0, z0, x1, h, z1];
  assert.equal(st.nearPost(box(1.4, -0.1, 1.6, 0.1), 0, eye, 1, 0, 5), true, 'a lamp post ahead, close');
  assert.equal(st.nearPost(box(1.4, 0.6, 1.6, 0.8), 0, eye, 1, 0, 5), true, 'off to the side of the picture too');
  assert.equal(st.nearPost(box(1, -1, 2.5, 1, 4), 0, eye, 1, 0, 5), false, 'a tree crown is not thin');
  assert.equal(st.nearPost(box(-1.6, -0.1, -1.4, 0.1), 0, eye, 1, 0, 5), false, 'behind the lens');
  assert.equal(st.nearPost(box(3.2, -0.1, 3.4, 0.1), 0, eye, 1, 0, 5), false, 'out of the near reach (her own hole opens it)');
  // Right by Iris, over her in the picture, where her hole stops short: it fades too (a traffic light over her, the QA).
  assert.equal(st.nearPost(box(4.6, -0.1, 4.8, 0.1), 0, eye, 1, 0, 5), true, 'a pole a step in front of her');
  assert.equal(st.nearPost(box(4.6, 1.2, 4.8, 1.4), 0, eye, 1, 0, 5), false, 'one beside her in the picture stays');
  assert.equal(st.nearPost(box(6.4, -0.1, 6.6, 0.1), 0, eye, 1, 0, 5), false, 'one behind her stays');
  assert.equal(st.nearPost(box(1.4, -0.1, 1.6, 0.1, 0.5), 0, eye, 1, 0, 5), false, 'a low bollard stays');
});

test('lens: the ground band the city counts as solid (below 0.15) never reads as something against the glass', () => {
  const eye = { x: 0, y: 0.7, z: 0 };
  // Only the ground band is solid, as solidCity has it (y < 0.15): a lens low over the pavement is not crowded.
  assert.equal(camMod.lensCrowded((x, y) => y < 0.15, eye, 1, 0), false);
  assert.equal(camMod.lensCrowded((x, y, z) => y < 3 && x > 0.2 && x < 0.5, eye, 1, 0), true, 'a wall ahead still is');
});

test("lens: lensKeep counts a thing's own near-veil, as the shader does (POST.veil * vNear)", async () => {
  await import('../tools/cam/probe.mjs');
  const st = await import('../src/street3d.js');
  const q = { x: 3, y: 0, z: 4 }, wren = { x: 0, y: 0, z: -6 };
  assert.equal(st.lensKeep(q, wren, 0), 1);
  const k = st.lensKeep(q, wren, 0, null, 1);
  assert.ok(k < 1, `veiled: ${k}`);
  assert.ok(Math.abs(k - (1 - st.POST.veil)) < 1e-9);
});

test('a scripted climax (the Warden grab) clears a crown in the way altogether, not to a dotted veil', async () => {
  const f = await import('../src/foliage.js');
  assert.equal(f.crownGone(1, 1), 1, 'gone in the climax');
  assert.equal(f.crownGone(1, 0), 0, 'a veil only (CROWN_VEIL), otherwise');
  assert.equal(f.crownGone(0, 1), 0, 'a crown not in the way stays');
  const { readFileSync } = await import('node:fs');
  const r = readFileSync(new URL('../src/render3d.js', import.meta.url), 'utf8');
  assert.match(r, /crownClear\.value = scriptedClimax\(\)/);
  assert.match(r, /G\.filing \|\| G\.beat/);
  assert.match(readFileSync(new URL('../src/foliage.js', import.meta.url), 'utf8'), /uClear > \.5 && vSee/);
});

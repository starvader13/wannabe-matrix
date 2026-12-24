// Trees and planting with real leaves: sprays of foliage on cards, shaded as one round crown. They sway on the world's own
// clock, so in bullet time the leaves slow down with everything else.
import * as THREE from 'three';
import { mulberry } from './util.js';
import { seeThrough, HOLE } from './street3d.js';

export const wind = { value: 0 };

function sprayTexture() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), rng = mulberry(77);
  const leaf = (px, py, a, L, tone) => {
    x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = tone;
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(L * 0.5, -L * 0.36, L, 0); x.quadraticCurveTo(L * 0.5, L * 0.36, 0, 0); x.fill();
    x.strokeStyle = 'rgba(255,255,225,0.28)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 0); x.lineTo(L * 0.9, 0); x.stroke(); x.restore();
  };
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2 + rng() * 0.4, R = N * (0.28 + rng() * 0.14);
    x.strokeStyle = '#6d5a40'; x.lineWidth = 2; x.beginPath(); x.moveTo(N / 2, N / 2); x.lineTo(N / 2 + Math.cos(a) * R, N / 2 + Math.sin(a) * R); x.stroke();
    for (let k = 0; k < 8; k++) {
      const r = R * (k + 1.5) / 9, v = 165 + Math.floor(rng() * 90);
      leaf(N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r, a + (k % 2 ? 0.8 : -0.8) + (rng() - 0.5) * 0.5, 20 + rng() * 15, `rgb(${v},${v},${Math.round(v * 0.86)})`);
    }
  }
  // Spread the leaf colour under the transparent parts, so distant leaves have no dark rim.
  const d = x.getImageData(0, 0, N, N);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 8) { d.data[i] = d.data[i + 1] = 200; d.data[i + 2] = 172; d.data[i + 3] = 1; }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

let leafM, barkM;
export const CROWN_VEIL = 0.5;           // the share of a crown's leaves dropped while it stands between the camera and Iris
// Only round her in the picture, not across the whole crown: a canopy between the eye and Iris thinned all of itself,
// and half the screen went see-through (play-test 2026-12-23). The veil is whole within IN tiles of her (measured at her
// depth, the hole's own measure, src/street3d.js) and gone past OUT; the rest of the crown stays as it is.
export const CROWN_REACH = { IN: 0.8, OUT: 1.6 };
// In a scripted climax (the Warden's grab, a count beat: render3d.js sets it) a crown between the camera and Iris goes
// altogether, not to a veil: the play-test had a crown hide Iris and the Warden through the whole of the grab.
export const crownClear = { value: 0 };
export function crownGone(see, clear = crownClear.value) { return clear > 0.5 && see > 0.001 ? Math.min(1, see) : 0; }
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// The veil's share at a point q seen from the camera (x right, y up, z depth ahead), with Iris at wren (view space, as
// lens.uWren) and the crown's hole open by `see`: the CPU twin of the shader line below.
export function crownVeil(q, wren, see) {
  const far = -wren.z, k = q.z / Math.max(far, 0.1);
  const r = Math.hypot(q.x / Math.max(k, 0.02) - wren.x, (q.y / Math.max(k, 0.02) - wren.y) / HOLE.TALL);
  return CROWN_VEIL * Math.min(1, Math.max(0, see)) * (1 - sm(CROWN_REACH.IN, CROWN_REACH.OUT, r));
}
function materials() {
  if (leafM) return;
  leafM = new THREE.MeshStandardMaterial({ map: sprayTexture(), alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.75, vertexColors: true, envMapIntensity: 0.8 });
  leafM.onBeforeCompile = s => {
    s.uniforms.uWind = wind; s.uniforms.uLeaf = leafSize; s.uniforms.uClear = crownClear;
    s.fragmentShader = `#define CROWN_VEIL ${CROWN_VEIL.toFixed(2)}\nuniform float uClear;\n` + s.fragmentShader;
    s.vertexShader = 'uniform float uWind, uLeaf; attribute vec3 heart;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed = heart + (transformed - heart) * uLeaf;
      float ph = instanceMatrix[3].x * 1.3 + instanceMatrix[3].z * .9;
      transformed += vec3(sin(uWind * 1.1 + ph), 0., cos(uWind * .9 + ph)) * .012 * position.y + vec3(sin(uWind * 3.1 + position.y * 9. + ph), cos(uWind * 2.7 + position.x * 8.), sin(uWind * 2.3 + position.z * 9.)) * .009;`);
    // light the cards by the round of the crown, whichever side of a card is showing
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      // only leaves right against the glass thin out, never a crown that merely stands near the camera
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n if (smoothstep(.35, 1., length(vViewPosition)) < .02 + .98 * lensB8(gl_FragCoord.xy)) discard;' +
        // a crown standing between the camera and Iris (the lens, src/street3d.js: vSee) thins to a light veil of leaves
        // round her in the picture (CROWN_REACH), as well as opening its hole: a canopy is wide, and the hole alone left
        // her half hidden; the whole crown thinned left half the screen see-through
        '\n if (uLens > .5 && uClear > .5 && vSee > .001 && lensB8(gl_FragCoord.xy + vec2(1., 2.)) < min(1., vSee * 1.5)) discard;' +
        '\n if (uLens > .5 && vSee > .001) { vec3 cq = vec3(-vViewPosition.xy, vViewPosition.z); float ck = cq.z / max(-uWren.z, .1);' +
        ` float cr = length((cq.xy / max(ck, .02) - uWren.xy) * vec2(1., ${(1 / HOLE.TALL).toFixed(3)}));` +
        ` if (lensB8(gl_FragCoord.xy + vec2(3., 5.)) < CROWN_VEIL * vSee * (1. - smoothstep(${CROWN_REACH.IN.toFixed(3)}, ${CROWN_REACH.OUT.toFixed(3)}, cr))) discard; }`);
  };
  leafM.userData.crown = true;                  // the near veil when the lens is inside a crown (src/street3d.js inCrown)
  seeThrough(leafM);
  barkM = new THREE.MeshStandardMaterial({ color: '#5b4a3b', roughness: 0.95 });
  seeThrough(barkM);
}

// Leaves scattered through a set of soft balls [x, y, z, radius].
function crown(balls, count, size, rng, palette) {
  const p = [], n = [], uv = [], c = [], hc = [], mid = balls.reduce((m, b) => m.add(new THREE.Vector3(b[0], b[1], b[2])), new THREE.Vector3()).divideScalar(balls.length);
  const lo = Math.min(...balls.map(b => b[1] - b[3])), hi = Math.max(...balls.map(b => b[1] + b[3])), total = balls.reduce((a, b) => a + b[3] ** 2, 0);
  const e = new THREE.Euler(), v = new THREE.Vector3(), out = new THREE.Vector3(), col = new THREE.Color();
  for (const b of balls) for (let i = 0, m = Math.round(count * b[3] ** 2 / total); i < m; i++) {
    const z = rng() * 2 - 1, a = rng() * 6.283, r = Math.sqrt(1 - z * z), deep = 0.62 + 0.38 * Math.sqrt(rng());
    out.set(r * Math.cos(a), z, r * Math.sin(a));
    const cx = b[0] + out.x * b[3] * deep, cy = b[1] + out.y * b[3] * deep * 0.88, cz = b[2] + out.z * b[3] * deep, s = size * (0.75 + rng() * 0.5);
    e.set(rng() * 6.283, rng() * 6.283, rng() * 6.283);
    col.set(palette[Math.floor(rng() * palette.length)]).multiplyScalar((0.45 + 0.55 * (cy - lo) / (hi - lo)) * (0.35 + 0.65 * ((deep - 0.62) / 0.38)));
    for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      v.set((u - 0.5) * s, (w - 0.5) * s, 0).applyEuler(e); p.push(cx + v.x, cy + v.y, cz + v.z); uv.push(u, w); c.push(col.r, col.g, col.b); hc.push(cx, cy, cz);
      v.set(cx + v.x, cy + v.y, cz + v.z).sub(mid).normalize().lerp(out, 0.45).normalize(); n.push(v.x, v.y, v.z);
    }
  }
  // Deal the cards into a mixed order (the same every time), so drawing only the first part of the list thins
  // the whole crown evenly instead of taking a bite out of one side.
  const cards = p.length / 18, order = Array.from({ length: cards }, (_, i) => i), mix = mulberry(cards + 5);
  for (let i = cards - 1; i > 0; i--) { const j = Math.floor(mix() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
  const deal = (q, d) => { const out = new Float32Array(q.length), per = 6 * d; order.forEach((from, to) => { for (let k = 0; k < per; k++) out[to * per + k] = q[from * per + k]; }); return out; };
  const g = new THREE.BufferGeometry();
  for (const [k, q, d] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2], ['color', c, 3], ['heart', hc, 3]]) g.setAttribute(k, new THREE.BufferAttribute(deal(q, d), d));
  g.userData.cards = cards;
  return g;
}

// How much of every crown is drawn, 0.3 to 1 (the quality level's `leaves`). Fewer leaves, each a little larger,
// so a thinned tree keeps its shape and its shade.
const crowns = [];
export const leafSize = { value: 1 };
export function setLeaves(share) {
  share = Math.min(1, Math.max(0.3, share)); leafSize.value = 1 / Math.sqrt(share);
  for (const g of crowns) g.setDrawRange(0, Math.max(6, Math.round(g.userData.cards * (g.userData.cards < 40 ? 1 : share))) * 6);
}

// A trunk and its boughs, as tapering tubes.
function limbs(list) {
  const p = [], n = [], N = 8, up = new THREE.Vector3(0, 1, 0);
  for (const [a, b, r0, r1] of list) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), q = new THREE.Quaternion().setFromUnitVectors(up, B.clone().sub(A).normalize());
    const at = (i, e) => { const t = i / N * 6.2832, d = new THREE.Vector3(Math.cos(t), 0, Math.sin(t)).applyQuaternion(q); return [(e ? B : A).clone().addScaledVector(d, (e ? r1 : r0) * (1 + 0.12 * Math.sin(i * 2.4))), d]; };
    for (let i = 0; i < N; i++) for (const [j, e] of [[i, 0], [i + 1, 1], [i + 1, 0], [i, 0], [i, 1], [i + 1, 1]]) { const [w, d] = at(j % N, e); p.push(w.x, w.y, w.z); n.push(d.x, d.y, d.z); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return g;
}

const GREENS = [['#7d9a45', '#6a8a3e', '#8fa64c', '#5f7f3c'], ['#8d9c42', '#a3a349', '#77903f', '#b3a04a'], ['#5f8448', '#6d9150', '#547a42', '#83a058']];
function put(scene, geo, mat, mats) {
  if (geo.userData.cards && !crowns.includes(geo)) crowns.push(geo);
  const m = new THREE.InstancedMesh(geo, mat, mats.length); mats.forEach((x, i) => m.setMatrixAt(i, x));
  m.castShadow = m.receiveShadow = true; scene.add(m); return m;
}

export function plantTrees(scene, mats) {
  materials();
  const rng = mulberry(404);
  for (let k = 0; k < 3; k++) {
    const mine = mats.filter((_, i) => i % 3 === k); if (!mine.length) continue;
    const top = 1.2, list = [[[0, -0.03, 0], [0, 0.12, 0], 0.085, 0.058], [[0, 0.12, 0], [0.02, top, 0.01], 0.058, 0.04]], balls = [[0, 1.95, 0, 0.42]];
    for (let i = 0; i < 6; i++) {
      const a = i * 1.047 + rng() * 0.5, r = 0.3 + rng() * 0.16, y = 1.42 + rng() * 0.36;
      balls.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.27 + rng() * 0.1]); list.push([[0.02, top - 0.12 - rng() * 0.1, 0.01], [Math.cos(a) * r, y, Math.sin(a) * r], 0.026, 0.01]);
    }
    list.push([[0.02, top, 0.01], [0, 1.95, 0], 0.036, 0.01]);
    put(scene, crown(balls, 420, 0.3, rng, GREENS[k]), leafM, mine); put(scene, limbs(list), barkM, mine);
  }
}

// What grows in the stone planters.
export function plantBoxes(scene, mats) {
  if (!mats.length) return;
  materials();
  const rng = mulberry(91), balls = [[-0.23, 0.36, 0, 0.15], [0, 0.4, 0, 0.19], [0.23, 0.36, 0, 0.15]];
  put(scene, crown(balls, 110, 0.17, rng, GREENS[2]), leafM, mats);
  put(scene, crown([[-0.2, 0.43, 0, 0.14], [0.06, 0.48, 0, 0.15], [0.25, 0.42, 0, 0.12]], 22, 0.075, rng, ['#e3a33c', '#d4553f', '#efe0c8']), leafM, mats);
}

// The clock tower in Clock Square: the landmark the first afternoon sends Iris to (src/guide.js), and the clock the
// whole story turns on (the push at ten past four, four eleven at the end: src/climax.js, src/script/spine.js
// minuteHand). It replaces the old boxy model (a beige block with a hat): a granite step to sit on all round the
// foot, a rusticated base under a stone ledge, a brick shaft with pale quoins and tall slit windows, a clock stage
// with a real dial on every face (numerals, minute marks, a bezel, lit a little so it reads in shade), an open
// belfry with louvres, corner pinnacles, and a verdigris copper spire with a gold ball and a weathervane: a
// silhouette nothing else in the district has.
// Built in the tower's own units (it is scaled by TOWER_K where it stands, src/render3d.js); the dials' middle is at
// 4.45 up and 0.955 out, where the hands have always been (render3d hands, the clock camera shot).
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/utils/BufferGeometryUtils.js';

export const DIAL = { y: 4.45, out: 0.957, r: 0.7 };            // where each dial sits, in the tower's units
export const TOP = 9.35;                                         // the weathervane's tip
export const TOWER_SIGHT = 8.6;                                  // the height sight lines and the camera treat the tower's tiles as (the spire, less its thin finial)

// The dial's face, drawn once: cream enamel, Roman numerals, sixty minute marks, two rings.
export function dialTexture(doc = globalThis.document) {
  const N = 512, cv = doc.createElement('canvas'); cv.width = cv.height = N;
  const x = cv.getContext('2d'), c = N / 2, R = N / 2 - 4;
  const g = x.createRadialGradient(c, c * 0.9, R * 0.1, c, c, R);
  g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#efe3c6');
  x.fillStyle = '#1d1816'; x.beginPath(); x.arc(c, c, R + 4, 0, Math.PI * 2); x.fill();
  x.fillStyle = g; x.beginPath(); x.arc(c, c, R - 10, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#2a201d'; x.lineWidth = 3; x.beginPath(); x.arc(c, c, R - 22, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 2; x.beginPath(); x.arc(c, c, R - 52, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * Math.PI * 2, big = i % 5 === 0, r0 = big ? R - 52 : R - 40, r1 = R - 24;
    x.lineWidth = big ? 7 : 2.5; x.strokeStyle = '#2a201d';
    x.beginPath(); x.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); x.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1); x.stroke();
  }
  const ROMAN = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  x.fillStyle = '#231b18'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, r = R - 92;
    x.save(); x.translate(c + Math.sin(a) * r, c - Math.cos(a) * r); x.rotate(a);
    x.font = `600 ${i % 3 === 0 ? 50 : 42}px Georgia, "Times New Roman", serif`; x.fillText(ROMAN[i], 0, 0); x.restore();
  }
  x.fillStyle = '#8a6a32'; x.beginPath(); x.arc(c, c, 16, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// UVs from the position, by the way each face looks (so a texture tiles at one size on every piece).
function planarUV(g, k) {
  const P = g.attributes.position, Nn = g.attributes.normal, uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) {
    const ax = Math.abs(Nn.getX(i)), az = Math.abs(Nn.getZ(i)), flat = Math.abs(Nn.getY(i)) > 0.9;
    uv[i * 2] = (flat ? P.getX(i) : ax > az ? P.getZ(i) : P.getX(i)) * k;
    uv[i * 2 + 1] = (flat ? P.getZ(i) : P.getY(i)) * k;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// mats: { granite, stone, brick, trim, copper, dark, gold, dial } (THREE materials). k: the scale it will stand at.
export function buildTower(mats, k = 1, dialMap = null) {
  const parts = new Map();
  const put = (mat, g, flat = false) => {
    let q = g.index ? g.toNonIndexed() : g;
    if (flat) q.computeVertexNormals();
    q = planarUV(q, k);
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(q);
  };
  const box = (mat, w, h, d, x, y, z) => put(mat, new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z));
  const ring4 = fn => { for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) fn(nx, nz); };
  // Something on one face: (along, up, out) on the face that looks along (nx, nz).
  const onFace = (nx, nz, along, out) => [nz !== 0 ? along : nx * out, nz !== 0 ? nz * out : along];
  const faceBox = (mat, nx, nz, w, h, d, along, y, out) => {
    const [x, z] = onFace(nx, nz, along, out);
    box(mat, nz !== 0 ? w : d, h, nz !== 0 ? d : w, x, y, z);
  };

  // The foot: a granite step all round, knee high: somewhere to sit and look up (the "ledge").
  box(mats.granite, 2.04, 0.12, 2.04, 0, 0, 0);
  box(mats.granite, 1.98, 0.16, 1.98, 0, 0.12, 0);
  // The base: rusticated stone (deep joints every course), under a stone ledge that steps out.
  box(mats.stone, 1.86, 0.78, 1.86, 0, 0.28, 0);
  for (let y = 0.42; y < 1.02; y += 0.16) box(mats.dark, 1.875, 0.018, 1.875, 0, y, 0);
  box(mats.trim, 1.98, 0.07, 1.98, 0, 1.06, 0);
  box(mats.trim, 2.02, 0.06, 2.02, 0, 1.13, 0);
  // The door to the stair (south), arched, with a stone surround.
  faceBox(mats.trim, 0, 1, 0.62, 0.86, 0.04, 0, 0.28, 0.935);
  faceBox(mats.dark, 0, 1, 0.46, 0.66, 0.05, 0, 0.28, 0.94);
  { const g = new THREE.CylinderGeometry(0.23, 0.23, 0.05, 16, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0.94, 0.94); put(mats.dark, g); }
  // The shaft: brick, set back, with pale quoins at the corners and a tall slit window on each face.
  box(mats.brick, 1.56, 2.3, 1.56, 0, 1.19, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0, y = 1.19; y < 3.42; i++, y += 0.23) {
    const L = i % 2 ? 0.2 : 0.3;
    box(mats.trim, i % 2 ? 0.12 : L, 0.2, i % 2 ? L : 0.12, sx * (0.78 - (i % 2 ? 0.06 : L / 2) + 0.01), y, sz * (0.78 - (i % 2 ? L / 2 : 0.06) + 0.01));
  }
  ring4((nx, nz) => {
    faceBox(mats.trim, nx, nz, 0.3, 1.0, 0.04, 0, 1.75, 0.79);
    faceBox(mats.dark, nx, nz, 0.18, 0.86, 0.05, 0, 1.79, 0.795);
    faceBox(mats.trim, nx, nz, 0.38, 0.06, 0.08, 0, 1.69, 0.8);         // its sill
  });
  // A string course, then the clock stage: stone, with pilasters, a square surround and a dial on every face.
  box(mats.trim, 1.74, 0.1, 1.74, 0, 3.49, 0);
  box(mats.stone, 1.85, 1.72, 1.85, 0, 3.59, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(mats.trim, 0.2, 1.72, 0.2, sx * 0.86, 3.59, sz * 0.86);
  ring4((nx, nz) => {
    faceBox(mats.trim, nx, nz, 1.58, 1.58, 0.03, 0, 3.66, 0.93);          // the dial's square surround
    const rot = Math.atan2(nx, nz);
    // The bezel: a dark ring a little proud of the surround.
    const bez = new THREE.CylinderGeometry(DIAL.r + 0.05, DIAL.r + 0.05, 0.03, 40).rotateX(Math.PI / 2).rotateY(rot).translate(nx * 0.934, DIAL.y, nz * 0.934);
    put(mats.dark, bez);
  });
  box(mats.trim, 1.98, 0.08, 1.98, 0, 5.31, 0);
  box(mats.trim, 2.06, 0.07, 2.06, 0, 5.39, 0);
  // The belfry: open on every side (dark, with louvres), on four stone piers.
  box(mats.dark, 1.3, 0.92, 1.3, 0, 5.46, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(mats.stone, 0.3, 0.92, 0.3, sx * 0.65, 5.46, sz * 0.65);
  ring4((nx, nz) => {
    for (let y = 5.56; y < 6.2; y += 0.11) faceBox(mats.trim, nx, nz, 1.0, 0.025, 0.06, 0, y, 0.66);
    faceBox(mats.stone, nx, nz, 1.6, 0.14, 0.12, 0, 6.24, 0.7);           // the lintel
  });
  box(mats.trim, 1.72, 0.08, 1.72, 0, 6.38, 0);
  // Pinnacles on the corners, and the spire: verdigris copper, four sided, steep.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(mats.copper, new THREE.ConeGeometry(0.13, 0.62, 4).rotateY(Math.PI / 4).translate(sx * 0.74, 6.46 + 0.31, sz * 0.74), true);
    put(mats.gold, new THREE.SphereGeometry(0.035, 8, 6).translate(sx * 0.74, 7.1, sz * 0.74));
  }
  put(mats.copper, new THREE.ConeGeometry(1.06, 2.35, 4, 1, true).rotateY(Math.PI / 4).translate(0, 6.46 + 1.175, 0), true);
  box(mats.copper, 1.48, 0.05, 1.48, 0, 6.44, 0);
  // The finial: a rod, a gold ball, a weathervane arrow.
  put(mats.dark, new THREE.CylinderGeometry(0.025, 0.03, 0.7, 6).translate(0, 8.75, 0));
  put(mats.gold, new THREE.SphereGeometry(0.09, 12, 8).translate(0, 8.82, 0));
  box(mats.gold, 0.7, 0.03, 0.03, 0, 9.12, 0);
  put(mats.gold, new THREE.ConeGeometry(0.06, 0.16, 4).rotateZ(-Math.PI / 2).translate(0.42, 9.135, 0));
  box(mats.gold, 0.02, 0.16, 0.16, -0.33, 9.06, 0);

  const g = new THREE.Group();
  g.name = 'ClockTower';
  for (const [mat, list] of parts) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  // The four dials: one texture, lit a touch so the numerals read in the tower's own shadow.
  const dialMat = mats.dial || new THREE.MeshStandardMaterial({ map: dialMap, emissiveMap: dialMap, emissive: new THREE.Color('#fff1d0'), emissiveIntensity: 0.32, roughness: 0.55 });
  ring4((nx, nz) => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(DIAL.r, 48), dialMat);
    d.rotation.y = Math.atan2(nx, nz); d.position.set(nx * DIAL.out, DIAL.y, nz * DIAL.out);
    d.name = 'dial'; d.receiveShadow = true;
    g.add(d);
  });
  return g;
}

// Where the hands point, from the minute hand's angle (radians from twelve, src/script/spine.js minuteHand) and the
// world's own clock in seconds. The hour hand follows the minute (four o'clock and a bit), as a real movement does.
// Angles are a hand's turn on the dial, for a hand drawn pointing at three: rotation.z.
export function handAngles(minute, worldSecs) {
  const hour = (4 / 12) * Math.PI * 2 + minute / 12;
  const sec = Math.floor(worldSecs) / 60 * Math.PI * 2;
  return { hour: Math.PI / 2 - hour, min: Math.PI / 2 - minute, sec: Math.PI / 2 - sec };
}

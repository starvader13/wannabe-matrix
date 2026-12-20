// Many still meshes drawn as a few. Everything that stands still and shares a material is welded into one mesh,
// in world space, so a street of buildings costs a handful of draw calls instead of hundreds.
// Each owner (a building) remembers where its triangles sit, so it can still be hidden on its own.
import * as THREE from 'three';

const v = new THREE.Vector3(), nm = new THREE.Matrix3();

// Weld meshes [{ geometry, matrixWorld }] into one geometry. Attributes one piece lacks are filled with zeros.
// Returns the geometry and, for each piece in order, [first vertex, vertex count].
export function weld(pieces) {
  const flat = pieces.map(p => p.geometry.index ? p.geometry.toNonIndexed() : p.geometry), names = new Map();
  let total = 0;
  for (const g of flat) { total += g.attributes.position.count; for (const k in g.attributes) if (!names.has(k)) names.set(k, g.attributes[k].itemSize); }
  const out = new THREE.BufferGeometry(), ranges = [], data = {};
  for (const [k, n] of names) data[k] = new Float32Array(total * n);
  let at = 0;
  flat.forEach((g, i) => {
    const m = pieces[i].matrixWorld, n = g.attributes.position.count;
    nm.getNormalMatrix(m);
    for (const [k, size] of names) {
      const a = g.attributes[k], d = data[k]; if (!a) continue;
      if (k === 'position') for (let j = 0; j < n; j++) v.fromBufferAttribute(a, j).applyMatrix4(m).toArray(d, (at + j) * 3);
      else if (k === 'normal') for (let j = 0; j < n; j++) v.fromBufferAttribute(a, j).applyMatrix3(nm).normalize().toArray(d, (at + j) * 3);
      else if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) d.set(a.array.subarray(0, n * size), at * size);
      else for (let j = 0; j < n; j++) for (let c = 0; c < size; c++) d[(at + j) * size + c] = a.getComponent(j, c);
    }
    ranges.push([at, n]); at += n;
    if (flat[i] !== pieces[i].geometry) flat[i].dispose();
  });
  for (const [k, n] of names) out.setAttribute(k, new THREE.BufferAttribute(data[k], n));
  // A plain index, so a run of triangles can be switched off (all its corners sent to vertex 0) and back on.
  const index = total > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  for (let i = 0; i < total; i++) index[i] = i;
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return { geometry: out, ranges };
}

// Collects meshes by material (and by any further key), then builds one mesh for each.
export class Batch {
  constructor() { this.bins = new Map(); this.owners = new Map(); this.meshes = []; }
  // tag: anything else that must keep meshes apart (a district, whether they cast shadows).
  add(mesh, owner, tag = '') {
    mesh.updateWorldMatrix(true, false);
    const key = mesh.material.uuid + '|' + tag + '|' + mesh.castShadow + '|' + mesh.renderOrder;
    let bin = this.bins.get(key); if (!bin) this.bins.set(key, bin = { like: mesh, tag, pieces: [] });
    bin.pieces.push({ geometry: mesh.geometry, matrixWorld: mesh.matrixWorld.clone(), owner });
  }
  build(scene) {
    for (const bin of this.bins.values()) {
      const { geometry, ranges } = weld(bin.pieces), like = bin.like, m = new THREE.Mesh(geometry, like.material);
      m.castShadow = like.castShadow; m.receiveShadow = like.receiveShadow; m.renderOrder = like.renderOrder;
      m.userData.mat = like.material; m.userData.shadow = like.castShadow; m.userData.tag = bin.tag;
      geometry.computeBoundingSphere(); geometry.computeBoundingBox();
      scene.add(m); this.meshes.push(m);
      bin.pieces.forEach((p, i) => { if (!this.owners.has(p.owner)) this.owners.set(p.owner, []); this.owners.get(p.owner).push({ mesh: m, at: ranges[i][0], n: ranges[i][1] }); p.geometry.dispose(); });
    }
    this.bins.clear();
    return this.meshes;
  }
  // Take one owner's triangles out of the picture (and out of the shadows), or put them back.
  hide(owner, off) {
    for (const { mesh, at, n } of this.owners.get(owner) || []) {
      const ix = mesh.geometry.index;
      if (off) ix.array.fill(0, at, at + n); else for (let i = at; i < at + n; i++) ix.array[i] = i;
      ix.needsUpdate = true;
    }
  }
  // Every corner of one owner, for drawing it some other way (as a wire frame).
  positions(owner) {
    const parts = this.owners.get(owner) || [], out = new Float32Array(parts.reduce((a, p) => a + p.n, 0) * 3);
    let k = 0;
    for (const { mesh, at, n } of parts) { out.set(mesh.geometry.attributes.position.array.subarray(at * 3, (at + n) * 3), k); k += n * 3; }
    return out;
  }
}

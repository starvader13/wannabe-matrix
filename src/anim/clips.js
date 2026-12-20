import { Quaternion } from '../../vendor/three/three.module.js';
import { clamp, lerp } from '../util.js';
import { cycle } from './motion.js';

export function skeleton(root) {
  const bones = {};
  root.traverse(b => {
    if (b.isBone) bones[b.name.replace(/^mixamorig\d*:?/, '')] = b;
  });
  return bones;
}

// One sample table shared by the whole town. The exporter samples at fixed intervals.
// Bind translations and scales belong to the wearer, even on the fingers.
export function capture(clips) {
  const bank = {};
  for (const c of clips) {
    const name = c.name.toLowerCase(), rotations = {};
    let hips;
    for (const track of c.tracks) {
      const [bone, prop] = track.name.replace(/^mixamorig\d*:?/, '').split('.');
      if (prop === 'position' && bone === 'Hips') hips = track.values;
      if (prop !== 'quaternion') continue;
      const q = rotations[bone] = track.values;
      // Keep four consecutive keys in the same hemisphere for cubic interpolation.
      for (let i = 4; i < q.length; i += 4) {
        if (q[i-4]*q[i] + q[i-3]*q[i+1] + q[i-2]*q[i+2] + q[i-1]*q[i+3] < 0)
          for (let j = i; j < i+4; j++) q[j] = -q[j];
      }
    }
    if (!hips) continue;
    const end = hips.length - 3;
    // The FBX armature stands on -Z. Remove travel but keep the weight transfer.
    const drift = name === 'idle' || name === 'fight_idle' || name === 'walk' || name === 'run' || name === 'sprint';
    for (let j = 0; j < 2; j++) {
      const first = hips[j], last = hips[end+j];
      for (let i = 0; i <= end; i += 3) hips[i+j] = drift ? hips[i+j] - lerp(first, last, i/end) : 0;
    }
    bank[name] = { rotations, hips, end: end / 3, duration: c.duration };
  }
  return bank;
}

const sample = new Quaternion();
function component(v, i, a, b, c, d, t) {
  return t.a*v[a+i] + t.b*v[b+i] + t.c*v[c+i] + t.d*v[d+i];
}

export class Layer {
  set(clip, time, loop, legs, arms, waist) {
    const n = clip.end, x = (loop ? cycle(time / clip.duration) : clamp(time / clip.duration, 0, 1)) * n;
    const i = Math.floor(x), u = x-i, v = u*u;
    this.clip = clip;
    this.legs = legs; this.arms = arms; this.waist = waist;
    this.a = -.5*u*(1-u)*(1-u); this.b = 1+v*(1.5*u-2.5);
    this.c = .5*u+v*(2-1.5*u); this.d = .5*v*(u-1);
    this.i = i > 0 ? i-1 : loop ? n-1 : 0;
    this.j = i; this.k = i < n ? i+1 : n;
    this.l = i+2 <= n ? i+2 : loop ? 1 : n;
    const p = clip.hips;
    this.x = component(p, 0, 3*this.i, 3*i, 3*this.k, 3*this.l, this);
    this.y = component(p, 1, 3*this.i, 3*i, 3*this.k, 3*this.l, this);
    this.z = component(p, 2, 3*this.i, 3*i, 3*this.k, 3*this.l, this);
    this.i *= 4; this.j *= 4; this.k *= 4; this.l *= 4;
  }
  read(v) {
    if (v.length <= 8) return sample.fromArray(v);
    const a = this.i, b = this.j, c = this.k, d = this.l;
    return sample.set(component(v,0,a,b,c,d,this), component(v,1,a,b,c,d,this),
      component(v,2,a,b,c,d,this), component(v,3,a,b,c,d,this)).normalize();
  }
}

const world = b => b.getWorldQuaternion(new Quaternion()).normalize();
export class PoseStack {
  layers = Array.from({ length: 16 }, () => new Layer());
  count = 0;
  constructor(bank, reference, bones) {
    this.bank = bank;
    this.hips = bones.Hips;
    this.size = this.hips.position.length() / reference.Hips.position.length();
    this.joints = [];
    for (const key in bones) {
      const b = bones[key], src = reference[key];
      if (!src) {
        if (key.endsWith('Eye')) this.joints.push({ key,b,rest:b.quaternion.clone() });
        continue;
      }
      // Change local axes at both ends of each bone. Its rest direction can differ from Iris's.
      const pre = world(b.parent).invert().multiply(world(src.parent));
      const post = world(src).invert().multiply(world(b));
      this.joints.push({ key, b, pre, post, finger: /Hand./.test(key),
        waist: key === 'Hips', leg: /Leg|Foot|Toe/.test(key), rest: b.quaternion.clone() });
    }
  }
  add(name, time, loop, legs, arms = legs, waist = legs) {
    if (Math.max(legs, arms, waist) < .0005 || !this.bank[name]) return;
    if (this.count >= this.layers.length) this.layers.push(new Layer());     // room for one more, never past the end
    this.layers[this.count++].set(this.bank[name], time, loop, legs, arms, waist);
  }
  apply(far) {
    const hips = this.hips.position;
    hips.set(0, 0, 0);
    for (let i = 0; i < this.count; i++) {
      const l = this.layers[i], w = l.waist;
      hips.x = lerp(hips.x,l.x,w); hips.y = lerp(hips.y,l.y,w); hips.z = lerp(hips.z,l.z,w);
    }
    hips.multiplyScalar(this.size);
    for (let i = 0; i < this.joints.length; i++) {
      const j = this.joints[i], q = j.b.quaternion;
      if (!j.pre) { q.copy(j.rest); continue; }
      if (far && j.finger) continue;
      let sampled = false;
      for (let k = 0; k < this.count; k++) {
        const l = this.layers[k], w = j.leg ? l.legs : j.waist ? l.waist : l.arms;
        if (w < .0005) continue;
        const v = l.clip.rotations[j.key];
        if (!v) continue;
        if (!sampled || w >= .99999) q.copy(l.read(v));
        else q.slerp(l.read(v), w);
        sampled = true;
      }
      if (sampled) q.premultiply(j.pre).multiply(j.post).normalize();
      else q.copy(j.rest);
    }
    this.count = 0;
  }
}

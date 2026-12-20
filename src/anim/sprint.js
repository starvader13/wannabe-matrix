// Fit the captures to Iris once, on load. Keep the sprinter's leg recovery
// and grip, with the more upright carriage and arm swing of the running take.
import { Group, Quaternion, Vector3 } from '../../vendor/three/three.module.js';
import { PoseStack, skeleton } from './clips.js';
import { cycle, smooth } from './motion.js';
import { solve } from './ik.js';
import { TUNE } from './tune.js';

const world = bone => bone.getWorldQuaternion(new Quaternion()).normalize();
const pos = bone => bone.getWorldPosition(new Vector3());
const right = new Vector3(1,0,0);
const rad = Math.PI/180;
const forward = new Vector3(0,0,1);
function tilt(bone, angle, axis = right) {
  const basis = world(bone.parent);
  bone.quaternion.premultiply(basis.clone().invert()
    .multiply(new Quaternion().setFromAxisAngle(axis,angle)).multiply(basis));
}

export function buildSprint(bank, reference, tune = TUNE) {
  const { run, sprint } = bank;
  if (!run || !sprint) return;
  const root = new Group();
  reference.Hips.updateWorldMatrix(true,false);
  reference.Hips.parent.matrixWorld.decompose(root.position,root.quaternion,root.scale);
  root.add(reference.Hips.clone(true));
  const bones = skeleton(root), stack = new PoseStack(bank,reference,bones);
  const n = 64, rotations = {}, hips = new Float32Array(3*(n+1));
  const previous = new Quaternion(), sides = ['Left','Right'];
  const sole = pos(bones.LeftToeBase).y, heel = pos(bones.LeftFoot).y;
  for (const j of stack.joints) rotations[j.key] = new Float32Array(4*(n+1));
  for (let i=0; i<=n; i++) {
    const phase = i/n;
    stack.add('sprint',phase*sprint.duration,true,1);
    stack.apply(false);
    const pelvis = world(bones.Hips);
    const grip = stack.joints.map(j => j.finger && j.b.quaternion.clone());
    // Match the two foot strikes. Let the elbow lead the hand through
    // the passing position. Both arms retain the captured asymmetry.
    stack.add('sprint',phase*sprint.duration,true,1);
    stack.add('run',phase*run.duration,true,0,1,.76);
    stack.apply(false);
    const undo = world(bones.Hips).invert().multiply(pelvis);
    const height = pos(bones.Hips).y;
    bones.Hips.position.z -= (.610 + (height-.586)*tune.spring - height)/root.scale.x;
    tilt(bones.Spine,rad*(3+tune.lean));
    tilt(bones.Neck,-rad*(3+tune.lean)*.7);
    for (let k=0; k<2; k++) {
      const side = sides[k], u = cycle(phase+.5*k);
      const arm = bones[side+'Arm'], elbow = bones[side+'ForeArm'];
      const swing = pos(elbow).sub(pos(arm)).normalize().z;
      tilt(arm,-(.39*tune.arms-.19)*swing-.12);
      tilt(arm,k ? -.19 : .19,forward);
      tilt(elbow,-.22-.13*swing);
      const thigh = bones[side+'UpLeg'], foot = bones[side+'Foot'], toe = bones[side+'ToeBase'];
      thigh.quaternion.premultiply(undo);
      const swingLeg = 1-smooth(.08,.29,u)+smooth(.76,.98,u);
      tilt(thigh,-rad*tune.knees*swingLeg);
      // Replace the loaded section of the captured foot path with the
      // distance the root will cover. Leave the free heel and toe roll
      // in the capture. Runtime IK only has to handle turns and terrain.
      const plant = smooth(.22,.31,u)*(1-smooth(.5,.605,u));
      if (plant) {
        const ankle = pos(foot), ball = pos(toe);
        const goal = ankle.clone();
        goal.z += (.406-u)*tune.stride+.021-ball.z;
        goal.y = Math.max(heel-.006,ankle.y+sole-ball.y);
        goal.x += (k ? -.057 : .057)-ball.x;
        const hip = pos(thigh), knee = pos(foot.parent);
        const reach = (hip.distanceTo(knee)+knee.distanceTo(ankle))*.975;
        const d = ankle.lerp(goal,plant).sub(hip).length();
        if (d > reach) ankle.setLength(reach);
        solve(foot,ankle.add(hip),new Vector3(0,0,1),true);
      }
    }
    for (let k=0; k<stack.joints.length; k++) {
      const j = stack.joints[k], q = grip[k] || j.b.quaternion, track = rotations[j.key];
      if (i && q.dot(previous.fromArray(track,4*i-4)) < 0) q.set(-q.x,-q.y,-q.z,-q.w);
      q.toArray(track,4*i);
    }
    bones.Hips.position.toArray(hips,3*i);
  }
  soften(rotations,n,10);
  return { rotations, hips, end:n, duration:sprint.duration };
}

// The running take has a sharp toe flick that survives into the first
// faster step. Filter it only on Iris's copy.
export function buildJog(run) {
  const rotations = { ...run.rotations };
  const toes = {};
  for (const key of ['LeftToeBase','RightToeBase'])
    toes[key] = rotations[key] = rotations[key].slice();
  soften(toes,run.end,.95);
  return { ...run, rotations };
}

function soften(rotations,n,width) {
  const previous = new Quaternion();
  // Smooth the 30 Hz capture across the loop as well as inside it.
  for (const track of Object.values(rotations)) {
    const src = track.slice();
    for (let i=0; i<=n; i++) {
      const center = new Quaternion().fromArray(src,4*i);
      const q = new Quaternion(0,0,0,0);
      for (let j=-6; j<=6; j++) {
        const sample = previous.fromArray(src,4*((i+j+n)%n));
        const w = Math.exp(-j*j/width)*(sample.dot(center)<0 ? -1 : 1);
        q.x+=sample.x*w; q.y+=sample.y*w; q.z+=sample.z*w; q.w+=sample.w*w;
      }
      q.normalize().toArray(track,4*i);
    }
  }
}

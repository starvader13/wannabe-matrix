import { Vector3, Quaternion } from '../../vendor/three/three.module.js';
import { clamp } from '../util.js';
import { solve, position } from './ik.js';
import { smooth } from './motion.js';
import { climbPose } from './climb.js';

const v = () => new Vector3();
const tip = v(), end = v(), aim = v(), joint = v(), origin = v(), pole = v(), offset = v();
const up = v().set(0,1,0), forward = v().set(0,0,1), yaw = new Quaternion(), q = new Quaternion(), local = new Quaternion(), inverse = new Quaternion();

// The game resolves against circles. Meet the near surface with the knuckles or shoe.
// The extra distance is a step in the picture only. Never extend a bone.
export function reach(body, s) {
  const f = body.strike;
  if (!f || !f.keys[4] || !f.drive) return;
  const g = body.g, k = g.scale.y, bones = body.bones, key = f.keys[4];
  const foot = key === 'RightFoot', left = key === 'LeftHand', hand = bones[key];
  const marker = bones[foot ? 'RightToeBase' : left ? 'LeftHandMiddle1' : 'RightHandMiddle1'];
  const lunge = body.model.position;
  yaw.setFromAxisAngle(up, body.motion.yaw);
  if (!s.target && !body.fixed) {
    lunge.z += f.drive * (foot ? .26 : .19);
    return;
  }
  // Save the contact relative to the attacker. Do not chase the victim through knockback.
  if (!body.fixed) {
    body.point.copy(s.target).sub(g.position);
    if (f.contact) body.fixed = true;
  }
  aim.copy(body.point).add(g.position);
  marker.getWorldPosition(tip);
  position(hand,end); position(hand.parent,joint); position(hand.parent.parent,origin);
  const len = (joint.distanceTo(origin) + end.distanceTo(joint)) * .994;
  offset.subVectors(tip,end);
  const palm = s.blow === 'palm';
  if (palm) offset.copy(forward).applyQuaternion(yaw).multiplyScalar(.027*k);
  body.goal.copy(aim).sub(offset);
  const anchor = end.subVectors(body.goal,origin).applyQuaternion(yaw.invert());
  // Let the heel come up on a high target, or dip under the guard on a low one.
  const dy = clamp(anchor.y,-len*.75,len*.75);
  const dx = clamp(anchor.x,-len*.4,len*.4);
  const dz = Math.sqrt(Math.max(.0001,len*len-dx*dx-dy*dy));
  const arc = s.blow === 'uppercut' ? .82 : s.blow === 'hook' ? .94 : .99;
  lunge.x += clamp((anchor.x-dx)/k,-.36,.36)*f.drive;
  lunge.y += clamp((anchor.y-dy)/k,-.17,.21)*f.drive;
  lunge.z += clamp((anchor.z-dz*arc)/k,-.11,foot ? 1.47 : 1.24)*f.drive;
  body.aimWeight = f.aim;
}

function palmUp(hand, weight) {
  // Fingers up, palm out. Take the hand axes from the current retargeted rig.
  const finger = hand.children.find(b => b.name.endsWith('Middle1'));
  if (!finger) return;
  finger.getWorldPosition(tip);
  position(hand,end);
  local.setFromUnitVectors(tip.sub(end).normalize(),up);
  hand.parent.getWorldQuaternion(q);
  local.premultiply(inverse.copy(q).invert()).multiply(q).multiply(hand.quaternion);
  hand.quaternion.slerp(local,weight);
}

// Fingers over the top of a ledge, palm down on it: the hand turned to point ahead and down.
const ahead = v();
function grip(hand, weight) {
  const finger = hand.children.find(b => b.name.endsWith('Middle1'));
  if (!finger) return;
  hand.updateWorldMatrix(true,false);
  finger.updateWorldMatrix(false,false);
  finger.getWorldPosition(tip);
  position(hand,end);
  local.setFromUnitVectors(tip.sub(end).normalize(),ahead.set(0,-.55,1).normalize().applyQuaternion(yaw));
  hand.parent.getWorldQuaternion(q);
  local.premultiply(inverse.copy(q).invert()).multiply(q).multiply(hand.quaternion);
  hand.quaternion.slerp(local,weight);
}

function place(body, side, x, y, z, w, open = false, out = .34) {
  if (w < .002) return;
  const hand = body.bones[side > 0 ? 'LeftHand' : 'RightHand'];
  const g = body.g, scale = g.scale.y;
  hand.getWorldPosition(end);
  aim.set(x,y,z).multiplyScalar(scale).applyQuaternion(yaw).add(g.position);
  pole.set(out*side,-1,-.15-.35*Math.max(0,out-.34)).normalize().applyQuaternion(yaw);
  solve(hand,end.lerp(aim,w),pole);
  if (open) palmUp(hand,w);
}

// Blend the solved rotations. Moving a target from chest to ground
// through the reach limit would snap the elbow straight, then fold it.
const upperQ = new Quaternion(), lowerQ = new Quaternion();
function support(hand, w, side) {
  const lower = hand.parent, upper = lower.parent;
  upperQ.copy(upper.quaternion); lowerQ.copy(lower.quaternion);
  hand.getWorldPosition(end); position(lower,joint); position(upper,origin);
  const reach = (joint.distanceTo(origin)+joint.distanceTo(end))*.965;
  const len = aim.sub(origin).length();
  const band = .065;
  if (len > reach-band) aim.setLength(reach-Math.max(0,reach+band-len)**2/(4*band));
  aim.add(origin);
  pole.set(side,0,-1).normalize().applyQuaternion(yaw);
  solve(hand,aim,pole,false,1);
  upper.quaternion.slerp(upperQ,1-w);
  lower.quaternion.slerp(lowerQ,1-w);
}

function hang(body, i, w) {
  const hand = body.hand[i], side = i ? -1 : 1;
  hand.getWorldPosition(end); position(body.arm[i],origin);
  // How far out to the side the hand sits from its own shoulder, along the body's left-right line.
  aim.set(1,0,0).applyQuaternion(yaw);
  const over = side*(offset.subVectors(end,origin).dot(aim)) - .012*body.g.scale.y;
  if (over <= 0) return;
  pole.set(.5*side,0,-1).normalize().applyQuaternion(yaw);
  solve(hand,end.addScaledVector(aim,-side*over*w),pole);
}

export function arms(body, s) {
  const m = body.motion, p = m.p, f = body.strike, g = body.g;
  yaw.setFromAxisAngle(up,m.yaw);
  if (body.aimWeight) {
    const limb = body.bones[f.keys[4]], leg = limb === body.bones.RightFoot;
    limb.getWorldPosition(end);
    pole.set(leg ? -.4 : limb === body.bones.LeftHand ? .5 : -.5, leg ? 1 : -1, 0).normalize().applyQuaternion(yaw);
    solve(limb,end.lerp(body.goal,body.aimWeight),pole,true);
    if (s.blow === 'palm') palmUp(limb,body.aimWeight);
  }
  if (p.runner && s.car && s.plantY != null) {
    const w = smooth(.27,.435,s.vault)*(1-smooth(.51,.65,s.vault));
    if (w) {
      const hand = body.hand[m.lead>0 ? 1 : 0];
      aim.set(-m.lead*.125,.055,.23).multiplyScalar(g.scale.y).applyQuaternion(yaw);
      aim.x += s.plantX+g.position.x; aim.z += s.plantZ+g.position.z;
      aim.y += s.plantY;
      support(hand,w,-m.lead);
    }
  }
  // Up a building's face: both hands go up for the coping and hold it, shoulder width, through the hang and the pull,
  // elbows out and back, until she is over it (src/anim/climb.js).
  if (p.runner && s.climb != null && s.lipY != null) {
    const w = climbPose(s.climb,body.climbPose ||= {}).reach;
    if (w > .002) for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1;
      aim.set(side*.15*g.scale.y,s.lipY+.01,Math.max(.05,s.wallD ?? .25)-.05).applyQuaternion(yaw).add(g.position);
      support(body.hand[i],w,side);
      grip(body.hand[i],w);
    }
  }
  if (s.blow === 'slam' && f) {
    const arc = smooth(0,.65,s.blowU) * (s.blowPhase === 'windup' ? 1-smooth(.69,1,s.blowU) : 0);
    const weight = Math.min(1,arc+f.drive);
    for (let side = -1; side <= 1; side += 2)
      place(body,side,.096*side,.32+.84*arc,.33-.24*arc,weight);
  }
  const idle = body.rest * (1-m.sit) * (1-m.talk) * (p.guard ? 0 : 1);
  const h = p.side;
  if (p.guard && body.rest > .001) {
    place(body,1,.046,.616,-.146,body.rest*.94);
    place(body,-1,-.058,.604,-.167,body.rest*.94);
  }
  // An arm at rest hangs from the shoulder. The capture holds it off the body like a bouncer's.
  if (!p.guard && idle > .01) for (let i = 0; i < 2; i++) hang(body,i,idle);
  if (p.arms === 1) place(body,h,h*.141,.622,.024,idle*.91);
  if (p.arms === 2) {
    // Hands folded at the belt, elbows out to the sides so the shoulders stay open.
    place(body,1,.034,.672,.142,idle,false,2.4);
    place(body,-1,-.03,.652,.158,idle,false,2.4);
  }
  if (p.arms === 3) place(body,-h,-h*.133,.564,-.056,idle*.78);
  const worry = body.unrest * idle;
  place(body,h,h*.066,.854,.128,worry);
  place(body,-1,-.069, .945+.105*body.raise, .405, Math.max(body.raise,body.aim), body.raise > .05);
  place(body,1,.05,.838,.293,body.aim*.85);
  place(body,1,.138,.765,.265,body.busy);
  place(body,-1,-.084,.786,.264,body.busy);
  // Filming: both hands up in front of the face, close together, the phone between them (people3d.js holdProp).
  place(body,1,.05,1.0,.3,body.film||0,false,.5);
  place(body,-1,-.04,1.0,.3,body.film||0,false,.5);
  if (body.land) {
    aim.set(-m.lead*.193,.071,.353).multiplyScalar(g.scale.y).applyQuaternion(yaw).add(g.position);
    support(body.hand[m.lead>0 ? 1 : 0],body.land,-m.lead);
  }
  if (f && (s.blow === 'flykick' || s.blow === 'wallkick')) {
    const foot = body.bones.LeftFoot;
    foot.getWorldPosition(end);
    aim.set(.09,.47,-.29).multiplyScalar(g.scale.y).applyQuaternion(yaw).add(g.position);
    pole.set(.55,0,1).normalize().applyQuaternion(yaw);
    solve(foot,end.lerp(aim,f.weight),pole);
  }
}

// Sample the defender at the current simulation position, even if draw order
// leaves its skeleton one frame behind its root.
export function surface(out, victim, x, y, z, fromX, fromZ, kind) {
  const { bones, g } = victim;
  const low = kind === 'low', face = kind === 'head', k = g.scale.y;
  const node = low ? bones.LeftLeg : face ? bones.Head : bones.Spine1;
  node.getWorldPosition(out).sub(g.position);
  if (low) {
    bones.RightLeg.getWorldPosition(tip).sub(g.position);
    if (Math.hypot(x+tip.x-fromX,z+tip.z-fromZ) < Math.hypot(x+out.x-fromX,z+out.z-fromZ)) out.copy(tip);
  }
  out.x += x; out.y += y+(face ? .049 : low ? -.085 : -.012)*k; out.z += z;
  const radius = (face ? .083 : low ? .06 : .113)*k;
  const d = Math.hypot(fromX-out.x,fromZ-out.z) || 1;
  out.x += radius*(fromX-out.x)/d; out.z += radius*(fromZ-out.z)/d;
  return out;
}

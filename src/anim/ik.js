import { Quaternion, Vector3 } from '../../vendor/three/three.module.js';
import { clamp, lerp } from '../util.js';
import { PUSH, CLIMB } from '../traversal.js';
import { climbFoot, wallFoot, climbPose } from './climb.js';
import { PUSH_OFF, TOUCH } from './dodge.js';
import { smooth, mix, cycle } from './motion.js';

const vector = () => new Vector3(), rotation = () => new Quaternion();
const a = vector(), b = vector(), c = vector(), line = vector(), pole = vector(), bend = vector();
const from = vector(), to = vector(), up = vector().set(0,1,0);
const delta = rotation(), inv = rotation(), endQ = rotation(), parentQ = rotation();
export const position = (bone, out) => out.setFromMatrixPosition(bone.matrixWorld);
function orientation(bone, q) {
  bone.matrixWorld.decompose(from, q, to);
  return q.normalize();
}
function point(bone, oldDir, newDir) {
  delta.setFromUnitVectors(oldDir.normalize(), newDir.normalize());
  orientation(bone.parent, parentQ);
  bone.quaternion.premultiply(inv.copy(parentQ).invert().multiply(delta).multiply(parentQ)).normalize();
  bone.updateWorldMatrix(false, false);
}

// Solve in world space. Constrain the bend to the capture's plane, with a pole
// for straight limbs. Read lengths after scaling, including the actor's scale.
export function solve(end, target, hint, keepEnd = false, poleWeight = 0) {
  const mid = end.parent, root = mid.parent;
  end.updateWorldMatrix(true, false);
  if (keepEnd) orientation(end, endQ);
  position(root,a); position(mid,b); position(end,c);
  const ab = a.distanceTo(b), bc = b.distanceTo(c);
  line.subVectors(target,a);
  if (line.lengthSq() < 1e-10 || ab*bc < 1e-9) return;
  const len = clamp(line.length(), Math.abs(ab-bc)+1e-5, (ab+bc)*.9998);
  line.normalize();
  from.subVectors(c,a).normalize();
  pole.subVectors(b,a);
  pole.addScaledVector(from, -pole.dot(from));
  if (hint) {
    const w = Math.max(poleWeight,smooth(.24, .025, pole.length()/ab));
    pole.normalize().lerp(hint, w);
  }
  pole.addScaledVector(line, -pole.dot(line));
  if (pole.lengthSq() < 1e-9) {
    pole.copy(Math.abs(line.y) < .9 ? up : from.set(0,0,1));
    pole.addScaledVector(line, -pole.dot(line));
  }
  const along = (ab*ab - bc*bc + len*len)/(2*len);
  bend.copy(line).multiplyScalar(along).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0,ab*ab-along*along)));
  point(root, from.subVectors(b,a), bend);
  mid.updateWorldMatrix(false,false); end.updateWorldMatrix(false,false);
  position(mid,b); position(end,c);
  point(mid, from.subVectors(c,b), to.copy(a).addScaledVector(line,len).sub(b));
  if (keepEnd) end.quaternion.copy(orientation(mid,parentQ).invert().multiply(endQ));
  end.updateWorldMatrix(false,false);
}

const raw = vector(), hip = vector(), knee = vector(), tip = vector(), offset = vector(), local = vector(), hint = vector();
const yawQ = rotation();

export class Foot {
  goal = vector(); anchor = vector(); ball = vector(); last = vector();
  free = true; landed = false;
  correction = vector(); pinned = false;
  brakeFrom = vector(); braking = false;
  catchToe = vector(); braced = false;
  raw = vector(); offs = vector(); ankle = vector(); base = vector(); seen = false;   // the captured ankle (and its toe) this frame; the solved ankle and the root last frame
  dgAnchor = vector(); dgStart = vector(); dgLand = vector(); dgPlanted = false; dgDown = false;
  locked = false; slide = 0; support = 0; valid = false; weight = 0;
  constructor(bones, side, sign) {
    this.sign = sign;
    this.toe = bones[side+'ToeBase'];
    this.foot = bones[side+'Foot'];
    this.sole = this.toe.getWorldPosition(tip).y;
    this.heel = this.foot.getWorldPosition(tip).y;
    this.flat = this.foot.getWorldQuaternion(rotation());
    this.flatToe = this.toe.getWorldQuaternion(rotation());
  }

  plan(body, s, dt, strength) {
    const m = body.motion, g = body.g, p = m.p, sign = this.sign, k = g.scale.y;
    const phase = cycle(m.phase + (sign < 0 ? .5 : 0));
    const run = m.run, walk = m.moving * body.freeLegs;
    const step = cycle(m.pivot + (sign < 0 ? .5 : 0));
    const turn = smooth(.015,.29,Math.abs(m.turn)) * (1-walk);
    const lift = turn * Math.sin(Math.PI * smooth(0,.5,step));
    // The sprint rolls up sooner. Give the heel room to lift before toe-off.
    const fast = p.runner ? m.sprint : 0;
    // Carry the toe through the last loaded sample on a straight stride.
    const peel = .038*fast*smooth(.10,.29,Math.abs(m.turn));
    const roll = run*.035*(1-smooth(.06,.32,Math.abs(m.turn)));
    const support = p.runner ? smooth(.28-.038*fast,.32,phase) *
      (1-smooth(lerp(.75,.496,run)-.05*fast-peel+roll,lerp(.85,.55,run)-.009*fast-peel+roll,phase)) :
      smooth(.28,.32,phase)*(1-smooth(lerp(.75,.475,run),lerp(.85,.57,run),phase));
    yawQ.setFromAxisAngle(up, m.yaw);
    const across = m.shuffle * walk;
    const sidestep = across * fast;
    if (p.runner && (body.brace || sidestep > .001)) {
      // Counter the folded pelvis on a hard landing. Front sole flat,
      // rear heel raised, toes still pointing along the roof/street.
      // In a sideways run the toe clears to the side, without the
      // full downward point of a straight sprint on the way through.
      const flatten = Math.max(body.brace, .78*sidestep);
      this.foot.parent.updateWorldMatrix(true,false);
      inv.copy(orientation(this.foot.parent,parentQ)).invert();
      endQ.copy(yawQ);
      if (sign !== m.lead && body.brace) endQ.multiply(delta.setFromAxisAngle(line.set(1,0,0),.73));
      this.foot.quaternion.slerp(inv.multiply(endQ).multiply(this.flat),flatten);
      this.foot.updateWorldMatrix(false,false);
      inv.copy(orientation(this.foot,parentQ)).invert();
      this.toe.quaternion.slerp(inv.multiply(yawQ).multiply(this.flatToe),flatten);
    }
    this.toe.updateWorldMatrix(true,false);
    position(this.foot,raw); position(this.toe,tip);
    this.raw.copy(raw);
    position(this.foot.parent.parent,hip); position(this.foot.parent,knee);
    const loaded = p.runner && (m.stopping || s.dodge || m.stop > .24 || Math.abs(m.turn) > .34);
    const reach = (hip.distanceTo(knee) + knee.distanceTo(raw)) * (body.brace ? .999-.039*body.brace : loaded ? .98 : .999-.02*smooth(0,.27,fast));
    offset.subVectors(tip, raw); this.offs.copy(offset);
    local.subVectors(raw,g.position).applyQuaternion(inv.copy(yawQ).invert()).divideScalar(k);

    // A shuffle carries the foot along the line of travel. The chest stays square.
    const stance = body.rest * (1-m.sit);
    local.x += sign * (.039*p.stance - .019) * stance;
    local.z += sign * (.025 + .055*p.stance) * p.side * stance;
    local.z += sign * .056 * m.stop * body.freeLegs;
    if (m.launch) {
      const swing = cycle(phase-.52);
      local.y += .031*m.launch*Math.sin(Math.PI*smooth(0,.78,swing));
    }
    let brakeSupport = 0;
    if (m.stopping) {
      const t = .4-m.stopping, front = sign === m.brace;
      const gather = smooth(.13,.30,t);
      // First catch with the lead foot. Transfer the load before the
      // trailing shoe lifts for the short final step.
      if (!this.braking) {
        this.brakeFrom.subVectors(this.last,g.position).applyQuaternion(inv).divideScalar(k);
        this.braking = true;
      }
      // Land from the actual incoming pose. Blending two running legs
      // with idle while also solving a catch used to fold the knee twice.
      const start = this.brakeFrom;
      const catchTime = front ? .06+.062*smooth(.02,.26,start.y) : .134;
      const u = smooth(0,catchTime,t), w = m.settle*(1-smooth(.31,.4,t));
      brakeSupport = this.locked ? 1 : smooth(catchTime-.02,catchTime,t);
      if (!front) brakeSupport *= 1-smooth(0,.17,gather)+smooth(.85,1,gather);
      const gatherLift = front ? 0 : .052*Math.sin(Math.PI*gather);
      const arc = (this.locked ? 0 : .024*smooth(.015,.105,start.y))*Math.sin(Math.PI*u);
      const floor = Math.max(this.heel,this.sole-offset.y/k);
      hint.copy(offset).applyQuaternion(inv).divideScalar(k);
      local.x = lerp(local.x,lerp(start.x,sign*.095,u)-hint.x,w);
      local.z = lerp(local.z,lerp(start.z,front ? .154 : -.089+.126*gather,u)-hint.z,w);
      local.y = lerp(local.y,Math.max(floor,lerp(start.y-hint.y,floor,u))+gatherLift+arc,w);
    } else this.braking = false;
    // Step into a corner before the planted shoe takes the load. The
    // pelvis banks further in than the foot, the outer leg clears the hip.
    if (fast && across < .001) {
      const lean = m.bank*fast*walk;
      local.x += lean*(.22+.14*sign*Math.sign(lean))*(1-smooth(.32,.65,phase)+smooth(.76,1,phase));
    }
    if (across > .001) {
      const u = cycle(phase-.30), supportTime = lerp(.46,.225,run);
      const swing = smooth(supportTime,1,u);
      // Keep the outside leg bent when Iris opens a fast shuffle.
      const through = clamp((u-supportTime)/(1-supportTime),0,1);
      const travel = (.5*supportTime-u+lerp(swing,through,.48*fast))*m.length;
      const d = (s.travel ?? m.yaw)-m.yaw;
      local.x = lerp(local.x, sign*.122 + Math.sin(d)*travel, across);
      local.z = lerp(local.z, sign*.074 + Math.cos(d)*travel, across);
      local.y = lerp(local.y, this.heel + .117*Math.sin(Math.PI*lerp(swing,through,fast)), across);
    }
    // The lead foot steps in early. The rear heel follows the transfer.
    const f = body.strike;
    if (f && f.keys[4]?.endsWith('Hand')) {
      const front = sign > 0;
      const stride = f.drive * (1-f.drive);
      const wind = s.blowPhase === 'windup';
      local.z += (front === wind ? .26 : -.26)*stride;
      local.y += (front === wind ? .21 : .075)*stride;
    }
    // The nearer foot catches the recoil. The far foot stays behind
    // until that catch, then gathers underneath the body.
    const hit = s.reaction;
    let stepping = 0;
    if (hit && !hit.fall) {
      const u = hit.age/hit.total, d = hit.yaw-m.yaw;
      const side = Math.sin(d), along = Math.cos(d);
      const lead = (Math.abs(side) > .35 ? side : along)*sign >= 0;
      const step = lead ? smooth(0,.54,u) : smooth(.39,1,u);
      stepping = Math.sin(Math.PI*step);
      const stride = (hit.pulled ? .38 : .31)*(step-smooth(0,.93,u));
      local.x += side*stride;
      local.z += along*stride;
      local.y += (hit.pulled ? .154 : .125)*stepping;
    }
    local.y += .087 * lift;
    local.z += turn * .065 * sign * Math.sin(step * Math.PI*2);
    this.goal.copy(local).multiplyScalar(k).applyQuaternion(yawQ).add(g.position).add(offset);
    const ground = s.ground ? s.ground(this.goal.x,this.goal.z) : g.position.y;
    const rest = this.sole*k;
    const height = Math.min(local.y-this.heel, (this.goal.y-g.position.y-rest)/k);
    const flat = 1 - smooth(.025,.095,height);
    const still = (1-smooth(.06,.55,lift)) * flat;
    let planted = lerp(still,support,walk);
    if (m.stopping) planted = lerp(planted,brakeSupport,m.settle*smooth(.4,.363,m.stopping));
    if (m.launch) planted *= 1-m.launch*smooth(.55,.74,phase)*(1-smooth(.96,1,phase));
    if (stepping) planted *= 1-smooth(0,.32,stepping);
    const stride = body.strike?.drive || 0;
    const freeFlight = s.drop != null || (s.leap ?? s.vault) > PUSH;
    // Short strides have time to load sooner. Peel earlier on long
    // strides so the shoe cannot drag the hip beyond the knee's reach.
    const load = .64-.42*fast*(1-smooth(1.9,2.18,m.length));
    const active = !body.brace && !freeFlight && !(p.runner && s.dodge) &&
      planted > load && strength > .55 && stride < .075 && !s.reset;
    const d = Math.hypot(this.goal.x-this.anchor.x,this.goal.z-this.anchor.z)/k;
    // A step that has outrun its anchor peels off, never snaps to a new one.
    const cut = p.runner && Math.abs(m.turn) > .34 && m.shuffle < .001 && !m.stopping;
    if (!active || d > (cut ? .10 : .21)) this.locked = false;
    if (!active) this.free = true;
    if (active && !this.locked && (this.free || m.v < .04 && d < .09)) {
      this.anchor.copy(this.goal); this.anchor.y = ground + rest;
      this.locked = true; this.valid = false; this.free = false;
    }
    this.support = strength * planted;
    this.weight = this.locked ? 1 : mix(this.weight,0,29,dt);
    if (s.reset) this.weight = 0;
    // In a free run the solver owns the full contact, including the
    // first push from idle and the catch on release. Only peel when free.
    const firm = p.runner && (strength > .99 || s.gather) && !body.strike && m.shuffle < .001 && !body.brace && !s.reset && !s.dodge;
    if (firm && this.locked) {
      this.correction.subVectors(this.anchor,this.goal).setY(0);
      this.goal.add(this.correction);
      this.pinned = true;
    } else if (firm && this.pinned) {
      // Fade the last solved offset, not the distance to the old plant.
      // The latter grows every frame, dragging a free heel back down.
      this.correction.multiplyScalar(Math.exp(-22*dt));
      // Roll across the ball of the foot on the way up. If a cut
      // interrupts a plant, carry some of the old contact until lift,
      // bounded by the reach of the shoe and a short time window.
      if (m.run > .9 && d < .22 && !s.gather) {
        const grip = smooth(.16,.36,this.weight)*smooth(.055,.01,(this.goal.y-ground-rest)/k);
        this.correction.x += (this.anchor.x-this.goal.x-this.correction.x)*grip;
        this.correction.z += (this.anchor.z-this.goal.z-this.correction.z)*grip;
      }
      this.goal.add(this.correction);
      if (this.weight < .01 || s.reset) this.pinned = false;
    } else {
      this.pinned = false;
      const pin = this.weight*(1-smooth(.106,.218,d));
      this.goal.x = lerp(this.goal.x,this.anchor.x,pin);
      this.goal.z = lerp(this.goal.z,this.anchor.z,pin);
    }
    // Clear the lip before the ankle crosses. Keep the last support on its own level.
    let level = this.locked ? this.anchor.y-rest : ground;
    if (s.ground && walk > 0 && !this.locked) {
      const angle = s.travel ?? m.yaw;
      const dx = .08*Math.sin(angle), dz = .08*Math.cos(angle);
      const next = s.ground(this.goal.x+dx,this.goal.z+dz);
      const near = s.ground(this.goal.x+dx*2,this.goal.z+dz*2);
      const behind = s.ground(this.goal.x-dx,this.goal.z-dz);
      level = Math.max(level, (near+next+ground+behind)*.25, next*.8, near*.5);
    }
    const sole = Math.max(level + rest, level + this.heel*k + offset.y - .009*k);
    this.goal.y = lerp(Math.max(sole,this.goal.y),sole,planted);
    // A tight corner can peel the shoe off early. Ease the lift away
    // through toe-off even if the turn finishes during the same step.
    if (p.runner && !this.locked && this.pinned)
      this.goal.y += .055*smooth(.12,.34,Math.abs(m.turn))*(1-this.weight)*smooth(.01,.15,this.weight)*k;
    this.goal.sub(offset).lerp(raw, 1-strength);
    if (s.lip != null) {
      hint.set(0,0,1).applyQuaternion(yawQ);
      const over = tip.copy(this.goal).add(offset).sub(g.position).dot(hint)-s.lip+.035*k;
      if (over > 0) this.goal.addScaledVector(hint,-over);
    }
    if (body.brace > 0) {
      local.set(sign*.133,Math.max(this.heel,this.sole-offset.y/k),sign*m.lead*.213-.023);
      // Keep local in the runner's frame for the knee hint below.
      hint.copy(local).multiplyScalar(k).applyQuaternion(yawQ).add(g.position);
      if (s.landing?.big) {
        // The pavement holds the balls of both shoes during compression.
        // When she pushes out, lift the back foot first. Keep the other
        // toe in world space even as her heel turns over it.
        if (!this.braced) this.catchToe.copy(hint).add(offset);
        this.braced = true;
        const lead = sign === m.lead;
        const step = smooth(lead ? .087 : .18,lead ? 0 : .018,s.landing.t);
        hint.copy(this.catchToe).sub(offset);
        this.goal.lerp(hint,1-step);
        this.goal.y += (lead ? .048 : .104)*Math.sin(Math.PI*step)*k;
      } else {
        this.braced = false;
        this.goal.lerp(hint,body.brace);
      }
    } else this.braced = false;
    const dx = this.goal.x-hip.x, dz = this.goal.z-hip.z;
    const allowed = Math.sqrt(Math.max(0,reach*reach-dx*dx-dz*dz));
    this.knee = clamp(local.x*1.6,-.42,.42);
    return Math.max(0,hip.y-this.goal.y-allowed);
  }

  plant(body, dt) {
    const yaw = body.motion.yaw + this.knee;
    hint.set(Math.sin(yaw),0,Math.cos(yaw));
    solve(this.foot,this.goal,hint,true,body.motion.p.runner ? body.brace : 0);
    this.toe.updateWorldMatrix(false,false);
    position(this.toe,this.ball);
    if (this.locked && this.valid && dt > 0)
      this.slide = Math.hypot(this.ball.x-this.last.x,this.ball.z-this.last.z)/dt;
    else this.slide = 0;
    this.landed = this.locked && !this.valid;
    this.valid = this.locked;
    this.last.copy(this.ball);
    position(this.foot,this.ankle); this.base.copy(body.g.position); this.seen = true;
  }
  release() { this.seen = false; this.braced = this.braking = this.pinned = false; this.weight = this.slide = this.support = 0; this.landed = this.valid = this.locked = false; this.free = true; }
}

// A shoe on a building's face (src/anim/climb.js says when, and at what height): the sole rolled flat onto the wall,
// toes up, knee up and a little out. y: the ankle's height over the root; d: the wall's distance ahead of the root.
function onWall(body, f, w, y, d) {
  if (w < .002) return;
  const g = body.g, k = g.scale.y, m = body.motion;
  yawQ.setFromAxisAngle(up,m.yaw);
  f.foot.getWorldPosition(raw);
  local.set(f.sign*.1*k,y,d-.055*k).applyQuaternion(yawQ).add(g.position);
  hint.set(.3*f.sign,1,.3).normalize().applyQuaternion(yawQ);
  solve(f.foot,raw.lerp(local,w),hint,false,w);
  inv.copy(orientation(f.foot.parent,parentQ)).invert();
  endQ.copy(yawQ).multiply(delta.setFromAxisAngle(line.set(1,0,0),-1.35));
  f.foot.quaternion.slerp(inv.multiply(endQ).multiply(f.flat),w);
  f.foot.updateWorldMatrix(false,false);
}
// A shoe in the air near the face must not go into it: hold the ankle a shoe's length off the wall plane.
function offWall(body, f, d) {
  const g = body.g, k = g.scale.y;
  yawQ.setFromAxisAngle(up,body.motion.yaw);
  f.toe.getWorldPosition(tip);
  local.subVectors(tip,g.position).applyQuaternion(inv.copy(yawQ).invert());
  const over = local.z-(d-.02*k);
  if (over <= 0) return;
  f.foot.getWorldPosition(raw);
  hint.set(0,0,-1).applyQuaternion(yawQ);
  raw.addScaledVector(hint,over);
  hint.set(.3*f.sign,1,.3).normalize().applyQuaternion(yawQ);
  solve(f.foot,raw,hint,true,1);
}

// On the face: the climb up to a roof, or the wall run. Each foot is on the wall while its stride carries her, and held
// off it while it swings. Hanging and pulling up, both toes are on the wall under the coping, walking up it.
function wallFeet(body, s) {
  const d = s.wallD ?? .25;
  for (const f of body.feet) {
    let w = 0, y = 0;
    if (s.climb != null) {
      const C = CLIMB, u = s.climb, on = climbFoot(u,f.sign,s.climbTop,s.climbSteps);
      w = on.w; y = on.y-s.rise;
      const pose = climbPose(u,body.climbPose ||= {});
      const hang = smooth(C.catch-.03,C.catch+.02,u)*(1-smooth(C.over-.06,C.over,u));
      if (hang > w) { w = hang; y = (f.sign > 0 ? .1 : .2)+.32*pose.tuck; }
    } else if (s.wall != null) {
      const on = wallFoot(s.wall,f.sign);
      w = on.w; y = on.y-s.rise;
    }
    // A leg cannot reach below the soles: past full stretch the shoe peels off the wall.
    w *= smooth(-.06,.04,y);
    onWall(body,f,w,Math.max(.03,y),d);
    if (w < .99) offWall(body,f,d);
  }
}

// Iris's shoes through a dodge (src/anim/dodge.js): the push shoe holds its place on the pavement and drives, then
// gathers under her; the near shoe comes up at once (up before it moves, so it never skates), rides with her reaching
// the way she goes, and comes down where she will stop, which it holds through the settle. Each starts from where it
// really was last frame, so nothing jumps going in. Both are handed back to the stride by d.w. Returns how far the
// hips must come down for the legs to reach (world units), as Foot.plan does.
const dir = vector(), want = vector(), hipAt = vector(), kneeAt = vector(), ankleAt = vector();
// The first frame of a dodge: where each shoe really is (last frame's solve). Always taken, whatever else the frame
// does with the shoes, so a dodge never starts from stale anchors.
function dodgeFresh(body, s, d) {
  const g = body.g, k = g.scale.y, root = g.position;
  const floor = d.floor ?? (s.ground ? s.ground(root.x,root.z) : root.y);
  for (const f of body.feet) {
    const ground = floor+Math.max(f.sole*k-f.offs.y,f.heel*k-.009*k);
    f.dgAnchor.copy(f.seen ? f.ankle : f.raw);
    f.dgPlanted = f.dgAnchor.y < ground+.04*k;
    if (f.dgPlanted) f.dgAnchor.y = ground;
    // Off the ground, a shoe goes on with her from where it was against her last frame.
    f.dgStart.subVectors(f.dgAnchor,f.seen ? f.base : root);
    f.dgDown = false;
  }
}
function dodgeFeet(body, s, d) {
  const g = body.g, k = g.scale.y, root = g.position, u = d.r == null ? d.u : 1;
  const floor = d.floor ?? (s.ground ? s.ground(root.x,root.z) : root.y);
  dir.set(Math.sin(d.dir),0,Math.cos(d.dir));
  let need = 0;
  for (const f of body.feet) {
    // The ankle's height with the shoe on the pavement, as the shoe is turned now (Foot.plan keeps the toe there).
    const ground = floor+Math.max(f.sole*k-f.offs.y,f.heel*k-.009*k);
    if (f.sign === d.lead) {
      // On the run it comes down as the dodge ends, onto the stride's own catch, so the run's next plant is this one.
      const touch = d.moving > .5 ? 1 : TOUCH;
      // Where it lands: under her where she stops, as the stance (or the stride) has it; until that is within a
      // leg's reach, as far on as it can (the body travels on over the planted shoe).
      // (On the run the stride's own catch already reaches ahead. Not down yet when the dodge's clock ran out, at a low
      // frame rate: it comes down in her stance where she has stopped.)
      if (!f.dgDown) {
        f.dgLand.subVectors(f.raw,root).addScaledVector(dir,Math.min(d.rest,(.12-.1*d.moving)*k)).add(root); f.dgLand.y = ground;
      }
      if (!f.dgDown && d.r == null && u < touch) {
        // Up first, then along: carried with her, reaching out the way she goes, toward where it will come down.
        want.subVectors(f.raw,root).addScaledVector(dir,(.12-.1*d.moving)*k*smooth(.1,.6,u));
        want.lerpVectors(f.dgStart,want,smooth(0,.4,u)).add(root);
        if (f.dgPlanted) {
          const along = smooth(.05,.3,u);
          want.x = lerp(f.dgAnchor.x,want.x,along); want.z = lerp(f.dgAnchor.z,want.z,along);
        }
        const come = smooth(.72,touch,u), air = (.08*Math.sin(Math.PI*smooth(0,touch,u))+.04*smooth(0,.17,u))*k;
        want.y = Math.max(want.y,ground+air);
        // Over its landing, still just off the pavement until it is set down on it.
        want.x = lerp(want.x,f.dgLand.x,come); want.z = lerp(want.z,f.dgLand.z,come);
        want.y = lerp(want.y,ground+air*.5*(touch < 1 ? 1-smooth(touch-.07,touch,u) : 1),come);
      } else {
        f.dgDown = true;
        want.copy(f.dgLand);
        // Standing, the stance takes this shoe over where it is: its plant is this one (no slide as the shoes are
        // handed back). On the run the stride plants it itself, here, on its catch.
        if (d.moving <= .5) { f.anchor.copy(f.dgLand).add(f.offs); f.anchor.y = floor+f.sole*k; f.locked = true; f.free = false; }
      }
    } else {
      // Drive off the pavement, then gather under her (on the run the stride's own swing carries it).
      // At this pace the drive is over in a moment: the heel is up at once, the toe leaves as she goes.
      const lift = (d.r == null ? .055*smooth(0,PUSH_OFF+.08,u)+.05*smooth(PUSH_OFF,.5,u) : .105*(1-smooth(0,.55,d.r)))*(1-.6*d.moving)*k;
      want.copy(f.raw); want.y = Math.max(want.y,ground+lift);
      if (f.dgPlanted) {
        const go = d.r == null ? smooth(PUSH_OFF*.6,.5,u) : 1;
        want.x = lerp(f.dgAnchor.x,want.x,go); want.z = lerp(f.dgAnchor.z,want.z,go);
      } else want.lerp(ankleAt.copy(f.dgStart).add(root),1-smooth(0,.3,u));
    }
    want.y = Math.max(want.y,ground);
    const knee = f.foot.parent, hip = knee.parent;
    position(hip,hipAt); position(knee,kneeAt); position(f.foot,ankleAt);
    const reach = (hipAt.distanceTo(kneeAt)+kneeAt.distanceTo(ankleAt))*.985;
    if (f.sign !== d.lead) {
      // The push leg straightens as she goes and the shoe rolls up off its toe: past full stretch it follows her
      // (up and off the ground), never dragging the hips down after it.
      // (Never quite straight: a locked knee would snap as it unlocked.)
      const gap = want.distanceTo(hipAt), most = .93*reach;
      if (gap > most) want.sub(hipAt).multiplyScalar(most/gap).add(hipAt);
      f.goal.lerp(want,d.w);
      continue;
    }
    f.goal.lerp(want,d.w);
    // How far down the hips must come for the near leg to reach its landing.
    const dx = f.goal.x-hipAt.x, dz = f.goal.z-hipAt.z;
    need = Math.max(need,hipAt.y-f.goal.y-Math.sqrt(Math.max(0,reach*reach-dx*dx-dz*dz)));
  }
  return need;
}

export function feet(body, s, dt, strength) {
  const left = body.feet[0], right = body.feet[1];
  const kick = body.strike?.keys[4] === 'RightFoot' ? body.strike.weight : 0;
  const flight = s.blow === 'flykick' || s.blow === 'wallkick';
  // Fade the last correction over toe-off. Killing IK on the first
  // airborne frame straightens a loaded knee before it has time to push.
  if (s.gather) strength = 1-smooth(PUSH,.19,s.leap ?? s.vault);
  if (s.drop != null) strength = Math.max(s.fromLeap ? 0 : 1-smooth(0,.105,s.drop),body.brace);
  if (strength < .005 || (!s.gather && (s.leap != null || s.vault != null)) || s.wall != null || s.climb != null) {
    left.release(); right.release(); body.lower = 0;
    if ((s.wall != null || s.climb != null && s.climb < CLIMB.over) && body.motion.p.runner) wallFeet(body,s);
    return;
  }
  if (flight) strength *= 1-kick;
  const l = left.plan(body, s, dt, strength), r = right.plan(body, s, dt, strength*(1-kick));
  let need = Math.max(l,r);
  const d = body.dg;
  if (d?.fresh) dodgeFresh(body,s,d);
  if (d && d.w > .001 && !kick) need = lerp(need,dodgeFeet(body,s,d),d.w);
  const drop = Math.min(.125,need / body.g.scale.y) * strength * (1-body.aimWeight);
  body.lower = Math.max(drop,mix(body.lower,drop,21,dt));
  body.model.position.y -= body.lower * (1-body.aimWeight);
  left.plant(body,dt);
  if (kick < .995) right.plant(body,dt);
  else right.release();
  if (kick && !flight && body.aimWeight < .98) {
    // The sweeping shoe skims the ground before it rises to the shin.
    right.toe.getWorldPosition(tip);
    const floor = s.ground ? s.ground(tip.x,tip.z) : body.g.position.y;
    const lift = floor+right.sole*body.g.scale.y-tip.y;
    if (lift > 0) {
      position(right.foot,raw);
      raw.y += lift;
      solve(right.foot,raw,null,true);
    }
  }
}

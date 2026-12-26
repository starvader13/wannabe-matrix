import { Quaternion } from '../../vendor/three/three.module.js';
import { DOWN, RISE, CRASH_DOWN, CRASH_RISE } from '../reactions.js';
import { angDiff, clamp, lerp, TAU } from '../util.js';
import { smooth, mix, strikePhase, strikes } from './motion.js';
import { CLIMB, WALL, dodgeHeight } from '../traversal.js';
import { climbPose } from './climb.js';
import { dodgeTrack, dodgeShape } from './dodge.js';

const spin = new Quaternion();
// Which way her spine leans and her hips go for a dodge to her left (+1). (Set from the skeleton: tests/dodgeG-anim.test.mjs.)
const DG = { roll: -1, twist: 1, x: 1 };
function hipsYaw(hips, angle) {
  // Up is -Z in the parent armature.
  hips.quaternion.premultiply(spin.set(0,0,-Math.sin(angle*.5),Math.cos(angle*.5)));
}

// Standing about, someone of the street has a way of standing of their own (p.arms: hands together, arms loose at the
// sides, weight on one hip, or loose with a phone in the pocket), and every few seconds a fidget: a look round, a shift
// of the feet, the phone out for a moment, a roll of the neck. Only standing still and at ease:
// walking, talking, sitting, a guard or a raised hand ends it at once. The dice are the body's own.
const FIDGETS = ['look', 'look', 'shift', 'shift', 'phone', 'neck'];
const LONG = { look: 2.6, shift: 1.5, phone: 5.5, neck: 1.9 };
export function idleLife(b, dt, s, move, sit, guard, m) {
  const p = m.p, stack = b.stack;
  // In Control's mass look (s.unison) nobody fidgets: a fidget running is dropped, and none starts.
  const calm = s.unison ? 0 : (1-move)*(1-sit)*(1-guard)*(1-m.talk)*(1-(b.raise || 0))*(1-(b.aim || 0))*(1-(b.film || 0))*(s.busy && b.fidget !== 'phone' ? 0 : 1);
  b.fyaw = b.fpitch = 0;
  if (b.fnext == null) { b.fnext = 2+7*((p.offset*7.3)%1); b.fseed = Math.floor(p.offset*1e6) | 1; }
  const roll = () => ((b.fseed = Math.imul(b.fseed ^ (b.fseed >>> 15), 2246822519) ^ 0x9e3779b9) >>> 0) / 4294967296;
  if (calm < .3) { if (b.fidget) { b.fidget = null; b.fnext = Math.max(b.fnext, 1.5); } }
  else if (!b.fidget && (b.fnext -= dt) <= 0) {
    let f = FIDGETS[Math.floor(roll()*FIDGETS.length)];
    if (f === 'phone' && (s.prop || p.arms === 0 && roll() < .5)) f = 'look';
    b.fidget = f; b.ft = 0; b.fdur = LONG[f]*(.8+.5*roll()); b.fside = roll() < .5 ? -1 : 1;
  }
  // A way of standing: the arms from the walk's passing pose (loose at the sides) over the captured idle.
  const loose = p.arms === 0 ? 0 : p.arms === 2 ? .5 : .8;
  if (calm > .01 && loose) stack.add('walk',.26*stack.bank.walk.duration,true,0,loose*calm,0);
  b.lean = p.arms === 2 ? calm*(p.side) : 0;
  if (!b.fidget) return calm;
  b.ft += dt;
  const u = b.ft/b.fdur, env = smooth(0,.22,u)*(1-smooth(.75,1,u))*calm;
  if (u >= 1) { b.fidget = null; b.fnext = 4+7*roll(); return calm; }
  switch (b.fidget) {
    case 'look': b.fyaw = .85*b.fside*Math.sin(TAU*u)*env; break;
    case 'shift': stack.add('walk',(b.fside > 0 ? .08 : .58)*stack.bank.walk.duration,true,.38*env,0,.2*env); break;
    case 'neck': b.fpitch = -.22*Math.sin(Math.PI*u)*env; b.fyaw = .25*b.fside*Math.sin(TAU*u)*env; break;
  }
  return calm;
}

// A phase mix owns each part of the body. On a combo the base stays in guard.
export function animate(b, dt, s) {
  const m = b.motion, p = m.p, stack = b.stack;
  const phase = m.phase, pace = m.time*p.tempo + p.offset;
  const step = Math.sin(TAU * phase);
  const jump = s.wall ?? s.leap;
  const rush = jump != null ? smooth(0,.22,jump)*(1-smooth(.79,1,jump)) : 0;
  const move = jump != null ? Math.max(m.moving,rush) : m.moving;
  const guard = m.guard, lowGuard = move*(1-.86*m.shuffle), sit = smooth(0,1,m.sit);
  const walk = (1-m.run)*move, fidget = Math.sin(3.24*pace+Math.sin(1.84*pace));
  b.unrest = smooth(.38, .98, fidget)*m.doubt;
  b.aimWeight = 0;
  // Fade the whole gait to idle once. Stacking three partial weights
  // would open the first stride before the weight has left the back foot.
  const gait = p.runner ? 1 : move;
  if (!p.runner) stack.add('idle',pace,true,1);
  if (!p.runner || move > .0001 || m.launch) {
    if (!p.runner || m.run < .99999)
      stack.add('walk',phase * stack.bank.walk.duration,true,gait,gait*(1-.32*m.daze));
    const run = p.runner ? 'jog' : 'run';
    if (!p.runner || m.sprint < .99999) stack.add(run,phase * stack.bank[run].duration,true,gait*m.run);
    const fast = p.runner && stack.bank.drive ? 'drive' : 'sprint';
    stack.add(fast,phase * stack.bank[fast].duration,true,gait*m.sprint);
  }
  if (p.runner) stack.add('idle',pace,true,1-move,1-Math.min(1,move+.24*m.launch));
  // Let both ankles finish the brake flat, independent of the passing
  // phase of the walk layer. The arms continue to counter the last step.
  if (m.stopping) stack.add('idle',pace,true,m.settle*smooth(.4,.27,m.stopping),0,0);
  // Keep the guard's base quiet. The bouncing capture only carries the upper body.
  stack.add('cross',.21,false,guard*(1-move),guard*(1-.56*lowGuard),guard*(1-.65*move));
  stack.add('fight_idle',pace*(p.keeper ? .62 : 1),true,0,guard*(1-.65*lowGuard)*(p.guard ? .46 : .82));
  stack.add('sit',pace,true,sit);
  stack.add('talk',pace*1.07,true,0,m.talk*(1-.32*sit)*(1-guard));
  if (p.idler) idleLife(b,dt,s,move,sit,guard,m);
  if (s.newHit) {
    const n = s.newHit;
    b.hit = n; b.hitTime = 0;
    b.hitLow = strikes[n.kind]?.[5] === 'body' || n.kind === 'sweep';
    b.hitYaw = Math.atan2(n.side,n.back);
  }
  if (b.hit && !s.newHit) b.hitTime += dt;
  if (b.hitTime > .74) b.hit = null;
  let flinch = 0;
  if (b.hit && !s.reaction?.pulled) {
    const t = b.hitTime;
    flinch = (1-smooth(.12,.53,t)) * smooth(0,.054,t+.012) * clamp(.47+b.hit.amt,.6,1);
    const rear = b.hit.back < -.25;
    stack.add(b.hitLow || rear ? 'hit_body' : 'hit_head', .05 + t*1.66, false,
      flinch*(1-move), flinch*(rear ? .6 : 1), flinch*(1-.82*move));
  }
  const hit = s.reaction, timed = hit?.fall;
  const age = timed && hit.wall ? (hit.age < CRASH_DOWN ? hit.age*DOWN/CRASH_DOWN :
    DOWN+(hit.age-CRASH_DOWN)*RISE/CRASH_RISE) : hit?.age;
  const fall = timed ? age < DOWN : s.down;
  if (timed) {
    // The capture falls backwards. Correct any remaining turn as the
    // shoulders go down, even if push was stopped by a wall.
    b.fallTime = Math.min(DOWN,age);
    b.fallYaw = angDiff(hit.yaw+Math.PI,m.yaw);
    // Keep the separate KO recovery clock idle. If the actor is culled
    // mid-fall, they must not get up a second time on reappearing.
    b.riseTime = 2;
    b.fallen = false;
  } else {
    if (fall && !b.fallen) {
      b.fallTime = 0;
      b.fallYaw = b.hit ? b.hitYaw : 0;
    }
    if (b.fallen && !fall) b.riseTime = 0;
    b.fallen = !!fall;
    if (fall) b.fallTime += dt;
    else b.riseTime += dt;
  }
  const riseTime = timed ? age-DOWN : b.riseTime;
  const rise = !fall && riseTime < RISE && !s.blow && !s.dodge;
  if (!rise && !fall) b.riseTime = 2;
  const fallWeight = fall ? smooth(0,.13,b.fallTime) :
    rise ? (1-smooth(.78,RISE,riseTime))*(timed ? 1 : 1-move) : 0;
  // The tail of knockdown flips onto the stomach. Catch the bounce on
  // the back instead, matching the first pose of getup.
  // Let the kicking leg finish dropping before holding the temporary fall.
  const fallenTime = .33 + Math.min(timed ? 1.22 : 1.045,b.fallTime*(p.keeper ? 1.5 : 2.09));
  if (fall || rise) {
    const settle = timed ? smooth(DOWN-.23,DOWN,b.fallTime) :
      smooth(p.keeper ? .69 : .5, p.keeper ? 1.04 : .77,b.fallTime);
    if (settle < 1) stack.add('knockdown',fallenTime,false,fallWeight);
    stack.add('getup',rise ? riseTime*1.92 : .02,false,fallWeight*(rise ? 1 : settle));
  }
  const dodge = s.dodge ? s.dodgeU ?? .5 : null;
  if (s.evade == null) b.interrupted = false;
  if (s.blow || s.newHit || s.down) b.interrupted = true;
  const evade = b.interrupted ? null : s.evade;
  // Iris's dodge and the settle after it (src/anim/dodge.js). Others keep the captured duck below.
  const dg = dodgeTrack(b,s,dt), dgs = dg ? dodgeShape(dg,b.dgShape ||= {}) : null;

  const L = s.landing;
  const u = p.runner ? s.leap ?? s.vault : null;
  const over = !p.runner && s.vault != null ? smooth(0,.24,s.vault)*(1-smooth(.74,1,s.vault)) : 0;
  if (over) stack.add('sit',.4,false,over,over*.6);
  // Stretch a single captured push, recovery and foot strike over the
  // flight. The elbows keep travelling as the front shin opens to land.
  const side = m.lead > 0 ? 0 : .5;
  const drive = stack.bank.drive;
  b.brace = !p.runner || s.blow || s.dodge ? 0 : s.drop != null ? smooth(.64,1,s.drop) :
    L?.big ? smooth(0,.42,L.t/L.total) : 0;
  let flight = 0, tuck = 0;
  if (u != null) {
    // When the target is open street, keep the leg tucked through roof
    // height. Finish this same step during the remaining fall.
    flight = smooth(.025,.335,u)*(s.miss ? 1 : 1-smooth(.76,1,u));
    const swing = -.045+(s.miss ? .24 : .355)*u;
    stack.add('drive',(side+swing)*drive.duration,true,flight);
    if (s.vault != null) {
      tuck = smooth(.11,.39,u)*(1-smooth(.62,.93,u));
      stack.add('sit',.35,false,.57*tuck,0,0);
    }
  } else if (p.runner && s.drop != null) {
    const d = s.drop;
    flight = s.fromLeap ? 1 : smooth(0,.32,d);
    const swing = s.fromLeap ? .195+.155*d : .03+.32*d;
    stack.add('drive',(side+swing)*drive.duration,true,flight);
    stack.add('dodge',.38+.38*d,false,0,.72*flight*smooth(.2,.91,d),0);
  } else if (b.brace) {
    stack.add('drive',(side+.35)*drive.duration,true,b.brace);
    stack.add('dodge',.76,false,0,.72*b.brace,0);
  }
  // Up a building's face (src/anim/climb.js): the sprint capture a half cycle a stride, then held poses for the hang,
  // the pull and the crouch on the coping. The hands and feet are put on the wall and the coping afterwards.
  let climbing = 0;
  const cp = p.runner && s.climb != null ? climbPose(s.climb,b.climbPose ||= {}) : null;
  if (cp) {
    const t = clamp((s.climb-CLIMB.plant)/(CLIMB.catch-CLIMB.plant),0,1);
    climbing = 1-smooth(.9,1,s.climb);
    stack.add('drive',(.31+.5*(s.climbSteps || 2)*t)*drive.duration,true,cp.run);
    stack.add('sit',.4,false,.85*cp.tuck,0,.4*cp.tuck);
    stack.add('dodge',.76,false,cp.crouch,.5*cp.crouch,.6*cp.crouch);
    stack.add('drive',(.56+.3*cp.stepU)*drive.duration,true,.75*cp.step,.4*cp.step,.5*cp.step);
  }
  // On a wall run: coiled on the face before the push, knees in and fists up. It lets go over the kick's first frames
  // instead of all at once, so the push-off has its anticipation and the kick grows out of it.
  const coil = s.wall != null ? smooth(WALL.coil-.1,1,s.wall) : 0;
  b.coil = s.wall != null ? coil : mix(b.coil || 0,0,s.blow ? 12 : 30,dt);
  if (p.runner && b.coil > .002) {
    stack.add('sit',.4,false,.7*b.coil,0,.35*b.coil);
    stack.add('cross',.21,false,0,.8*b.coil,0);
  }
  const air = Math.max(u != null ? flight : rush, over, flight, climbing,
    evade != null ? smooth(0,.17,evade)*(1-smooth(.82,1,evade)) : 0);
  const slip = dgs ? .8*dgs.head : dodge != null && evade == null ? Math.sin(Math.PI*dodge) : 0;
  const attack = !fall && strikes[s.blow];
  if (!attack || b.lastBlow !== s.blow || s.blowPhase === 'windup') b.fixed = false;
  b.lastBlow = s.blow;
  const f = b.strike = attack ? strikePhase(b.attack,s.blow,s.blowPhase,s.blowU) : null;
  if (evade != null && !f) {
    const u = evade;
    // One low take-off, linger on the flying split, then catch the ground.
    const time = u < .2 ? lerp(1.52,1.92,u/.2) : u < .76 ? lerp(1.92,2.29,(u-.2)/.56) : lerp(2.29,2.65,(u-.76)/.24);
    stack.add('evade',time,false,smooth(0,.14,u)*(1-smooth(.83,1,u)));
  } else if (dg) {
    // No captured duck: the legs keep the stride or the guard under them (the shoes are placed: src/anim/ik.js), and
    // the evasion is the lean below. On the run the arms take the burst's drive.
    if (dg.moving > .01) stack.add('drive',(side+.12+.3*Math.min(1,dg.u))*drive.duration,true,0,.7*dgs.body*dg.moving,0);
  } else if (dodge != null) {
    const duck = p.runner ? smooth(0,.36,dodge)*(1-smooth(.61,1,dodge)) :
      smooth(0,.22,dodge)*(1-smooth(.66,1,dodge));
    // Carry the leading leg through the slip. A blocked dodge stays low.
    if (p.runner && !s.blocked) stack.add('drive',(side+.33*dodge)*drive.duration,true,duck);
    stack.add('dodge',.27+.65*dodge,false,p.runner && !s.blocked ? .2*duck : duck,duck,.75*duck);
  }
  if (f) {
    const full = f.keys[4] === 'RightFoot';
    stack.add(f.keys[0],f.time,false,f.weight*(full ? 1 : 1-.8*move),f.weight,f.weight);
  }
  const w = f ? f.weight : 0;
  const free = (1-fallWeight)*(1-w)*(1-flinch)*(1-air)*(1-slip);
  b.freeLegs = (1-fallWeight)*(1-w);
  b.raise = mix(b.raise, s.raise ? 1 : 0, 18,dt)*free;
  b.aim = mix(b.aim,s.aim ? 1 : 0,25,dt)*free;
  b.busy = mix(b.busy,s.busy ? 1 : 0,12,dt)*free;
  b.film = mix(b.film || 0,s.film ? 1 : 0,9,dt)*free;
  b.rest = (1-guard)*(1-move)*free*(1-Math.max(b.raise,b.aim,b.busy,b.film));
  const compression = L ? smooth(0,.34,L.t/L.total) * smooth(0,L.big ? .255 : .24,1-L.t/L.total) : 0;
  b.land = L?.big ? compression*free : 0;
  b.rest *= 1-b.brace;
  const charge = b.charge = mix(b.charge,s.charge ? 1 : 0,14,dt)*(1-w)*(1-fallWeight);
  stack.add('cross',.78,false,.55*charge,charge);
  stack.add('cross',1.13,false,0,Math.max(b.raise,b.aim));
  stack.add('fight_idle',.4,false,0,Math.max(b.busy,b.film)*.57);
  stack.apply(b.far);

  const bones = b.bones, hips = bones.Hips;
  hips.position.x *= 1 - b.rest*(p.guard ? .94 : .32);
  const shift = Math.sin(.89*pace + .36*Math.sin(pace*.65));
  const hold = (1-move)*guard*free;
  const weight = p.sway * (.019+.02*p.stance) * shift * b.rest * (1-sit);
  const spring = Math.sin(pace*4.3);
  const stop = m.stop*(1-b.brace);
  let x = weight + hold * .023 * spring + step*.014*walk*p.sway*free;
  let y = -.014*b.rest*(1-sit) - .026*hold + .007*spring*hold - .029*stop*free;
  let z = -.056*stop*free - .013*charge + .098*m.press*guard*(1-fallWeight)*(1-flinch);
  y -= (p.keeper ? .035 : 0)*free + .019*b.unrest*b.rest + .042*charge;
  let pitch = (m.pitch.x + .14*m.daze + .13*sit + .33*Math.sin(m.sit*Math.PI)) * free;
  let roll = (m.bank + .057*shift*m.daze - weight*1.42)*free;
  // Weight on one hip, for those who stand that way; and the street's unease in the shoulders (s.hunch: a curfew).
  if (b.lean) { x += .03*b.lean*free; roll -= .07*b.lean*free; }
  if (s.hunch) { pitch += .1*s.hunch*free; y -= .012*s.hunch*free; }
  const running = p.runner ? move*m.run*(1-m.shuffle)*free : 0;
  x -= m.bank*.35*running;
  y -= (.024*m.launch+.041*m.brake+(p.runner ? .048*m.sprint*m.shuffle : 0))*free;
  z += (.012*m.launch-.026*m.brake)*free;
  roll += (m.bank*.32+.022*m.breath)*running;
  let twist = m.twist*free;
  let bow = 0;
  if (b.hit) {
    const t = b.hitTime, a = b.hit;
    const kick = a.amt * (1-fallWeight)*(1-w) * Math.sin(22*t)*Math.exp(-7*t);
    bow = (b.hitLow ? .74 : -a.back)*kick;
    roll += kick * a.side*.59;
    twist += kick * a.side*.47;
    x -= a.side*.09*kick;
    z -= a.back*.067*kick;
  }
  b.model.rotation.set(0,0,0,'YXZ');
  if (fall || rise) b.model.rotation.y = b.fallYaw*fallWeight*smooth(.02,timed ? .22 : .48,b.fallTime);
  if (hit && !timed) {
    // The waist goes with the shove. Sink as the first foot lands.
    const u = hit.age/hit.total, rock = Math.sin(Math.PI*u)*(hit.pulled ? 1.32 : 1);
    const d = hit.yaw-m.yaw;
    y -= .064*rock;
    x += .044*Math.sin(d)*rock;
    z += .044*Math.cos(d)*rock;
    roll -= .18*Math.sin(d)*rock;
    pitch += .17*Math.cos(d)*rock;
    if (hit.wall) {
      const shoulder = Math.sin(d) > 0 ? -1 : 1;
      const bump = smooth(0,.24,u)*(1-smooth(.28,.9,u));
      twist += shoulder*.5*bump;
      roll -= shoulder*.28*bump;
      pitch += .23*bump;
      bones[shoulder>0 ? 'LeftArm' : 'RightArm'].rotateZ(shoulder*.74*bump);
    }
    if (hit.pulled) {
      // A startled resident reaches for balance instead of taking guard.
      const spread = smooth(0,.24,u)*(1-smooth(.52,1,u));
      bones.LeftArm.rotateZ(.64*spread);
      bones.RightArm.rotateZ(-.72*spread);
      b.rest *= 1-spread;
      pitch += .35*Math.cos(d)*Math.sin(TAU*u);
    }
  }
  if (f) {
    const side = f.keys[4] === 'LeftHand' ? -1 : 1;
    twist += side*(.11*f.drive-.14*f.load);
    z -= .052*f.load;
    y -= .04*f.load;
    pitch += .071*f.drive;
    if (s.blow === 'slam') { pitch += 1.05*f.drive-.24*f.load; y -= .21*f.drive; }
    if (s.blow === 'wallkick' || s.blow === 'flykick') y += .165*f.weight;
    if (s.blow === 'sweep') y -= .036*f.drive;
  } else if (dg) {
    // Head and shoulders go first, the hips after; over to a side, back from the hips straight back, low and forward
    // on a burst. The push and the catch give a little in the knees, sharp, never a crouch; stopping, the lean carries
    // on over the planted shoe for a moment and comes back.
    const h = dgs.head, bd = dgs.body, run = dg.moving;
    const ahead = Math.max(0,dg.fwd), back = Math.max(0,-dg.fwd), lean = h+.35*dgs.carry;
    roll += .4*DG.roll*dg.left*lean;
    twist += .14*DG.twist*dg.left*h*(1-.5*run);
    pitch += (.2+.12*run)*ahead*(bd+.3*dgs.carry)-.3*back*lean+.08*dgs.catch;
    x += .045*DG.x*dg.left*(bd-.5*h+.5*dgs.carry);
    z += .04*back*bd-.025*ahead*dgs.push;
    y -= .028*bd*(1-.4*run)+.04*ahead*bd*run+.022*dgs.push+.045*dgs.catch*(1-.4*run);
    // Most of the hop is taken in the legs, the feet skimming up off the pavement and reaching back down to it: the
    // hips ride a low arc of their own that leaves and comes in level (no jolt up at the push, no thump at the catch).
    if (dg.r == null && !dg.blocked) { const t = clamp((dg.u-.15)/.85,0,1); y -= dodgeHeight(dg.u)*(1-1.92*t*(1-t)); }
  } else if (dodge != null && evade == null) {
    const a = Math.sin(dodge*Math.PI);
    pitch += .32*a; roll -= .32*(s.dodgeSide || 0)*a; y -= .038*a;
  } else if (cp) {
    // Angled out from the face as she runs up it, loaded low on the first plant, chest over the coping as she pulls.
    b.model.rotation.x = -cp.lean;
    pitch += cp.bow+.22*cp.load-.12*cp.reach*(1-cp.tuck);
    y -= .08*cp.load+.05*cp.crouch+.14*cp.fold;
    z += .1*cp.bow;
  } else if (s.wall != null) {
    // Angled out from the wall through the steps. In the coil the chest comes down over the knees and the shoulders
    // open toward whoever she is coming off it at.
    const lean = smooth(0,.16,s.wall);
    b.model.rotation.x = -.36*lean-.24*coil;
    pitch += .14*lean+.06*coil;
    y -= .05*coil;
    twist += clamp(s.wallAim ?? .9,-1.3,1.3)*.5*coil;
    z += .05*lean;
  } else if (u != null) {
    const push = smooth(0,.08,u)*(1-smooth(.08,.2,u));
    y -= .042*push;
    pitch += .16*push+.12*flight;
    const front = m.lead > 0 ? 'Left' : 'Right', rear = m.lead > 0 ? 'Right' : 'Left';
    // Fold the recovery heel clear. Over a car turn the pelvis away
    // from the supporting hand and bring both feet to the free side.
    bones[front+'UpLeg'].rotateX(.24*flight+.11*tuck);
    bones[front+'Leg'].rotateX(-.19*flight-.38*tuck);
    bones[rear+'Leg'].rotateX(-.43*flight-.42*tuck);
    if (s.vault != null) {
      const clear = smooth(.52,.76,u)*(1-smooth(.81,.98,u));
      bones[rear+'UpLeg'].rotateX(.87*clear);
      bones[rear+'Leg'].rotateX(-.41*clear);
    }
    if (s.car) {
      const support = smooth(.15,.445,u)*(1-smooth(.53,.85,u));
      // Bank the whole body over the straightening arm so the shoulder
      // can reach the roof without stretching the elbow.
      hips.rotateZ(m.lead*1.04*support);
      hips.rotateX(.39*support);
      pitch += .48*support;
      roll += m.lead*.17*support;
      twist += m.lead*.14*support;
      x += m.lead*.13*tuck;
      y -= .18*support+.08*smooth(.33,.435,u)*(1-smooth(.52,.65,u));
      bones[front+'UpLeg'].rotateZ(m.lead*.26*tuck);
      bones[rear+'UpLeg'].rotateZ(m.lead*.39*tuck);
    }
  } else if (p.runner && s.drop != null) {
    const gather = Math.sin(Math.PI*s.drop)*flight;
    const carry = s.fromLeap ? 1-smooth(0,.72,s.drop) : 0;
    const front = m.lead > 0 ? 'Left' : 'Right', rear = m.lead > 0 ? 'Right' : 'Left';
    pitch += .12*carry-.17*gather;
    bones[front+'UpLeg'].rotateX(.24*carry+.23*gather);
    bones[front+'Leg'].rotateX(-.19*carry-.32*gather);
    bones[rear+'UpLeg'].rotateX(.38*gather);
    bones[rear+'Leg'].rotateX(-.43*carry-.52*gather);
  } else if (s.vault != null) {
    // Feet first across it: sat back on one hip, a hand down behind, legs reaching for the far side.
    const a = over;
    b.model.rotation.x = -.34*a; b.model.rotation.z = .3*a;
    pitch -= .22*a; twist += .34*a;
    bones.LeftArm.rotateZ(.75*a); bones.LeftArm.rotateX(.55*a);
    bones.RightArm.rotateZ(-.7*a);
    bones.LeftLeg.rotateX(1.15*a); bones.RightLeg.rotateX(.75*a);
  } else if (!p.runner && (s.leap != null || s.drop != null)) {
    const u = s.leap ?? s.drop;
    const a = Math.sin(Math.PI*u);
    pitch += .29*a;
    bones.LeftArm.rotateZ(1.1*a); bones.RightArm.rotateZ(-.84*a);
    bones.LeftLeg.rotateX(-.51*a); bones.RightLeg.rotateX(-.68*a);
  } else if (L) {
    y -= (L.big ? .105 : L.slip ? .041 : .068)*compression+.172*b.land;
    pitch += .21*compression+.51*b.land;
    roll += m.lead*.47*b.land;
    z += .073*b.land;
  }
  b.model.position.set(x,y,z);
  hipsYaw(hips,twist);
  hips.rotateX(.91*b.land);
  const breath = m.breath * (p.guard ? .011 : .025) * (1-fallWeight);
  const gaze = (1-fallWeight)*(1-.72*flinch)*(1-.76*w)*(1-air);
  const eyes = !!bones.LeftEye && !!bones.RightEye;
  const focus = (m.glance*(eyes ? .81 : 1) - m.chest)*gaze;
  const down = (m.nod + m.neck.x + .24*m.daze + .125*b.unrest + m.talk*.049*Math.sin(5*pace))*gaze;
  for (let i=0; i<3; i++) {
    const spine = b.spine[i];
    spine.rotateY((m.chest*gaze - twist*.83)/3);
    spine.rotateX((pitch + bow*.48 + breath)/3);
    spine.rotateZ(roll/3);
  }
  bones.Neck.rotateX(down*.41 + bow*.21 - breath*.5);
  bones.Neck.rotateY(focus*.35);
  bones.Head.rotateX(down*.59 + bow*.42 - pitch*.28);
  bones.Head.rotateY(focus*.65);
  bones.Head.rotateZ(-roll*.37 + .051*shift*b.rest);
  if (b.fyaw) { bones.Neck.rotateY(.35*b.fyaw); bones.Head.rotateY(.65*b.fyaw); }
  if (b.fpitch) bones.Head.rotateX(b.fpitch);
  if (eyes) {
    const yaw = clamp(m.eyes-.81*m.glance,-.31,.31)*gaze;
    bones.LeftEye.rotateY(yaw); bones.RightEye.rotateY(yaw);
  }
  for (let i=0;i<2;i++) {
    const side = i ? -1 : 1, arm = b.arm[i], hand = b.hand[i];
    const rest = b.rest*(1-sit)*(1-m.talk);
    arm.rotateX((.064+.044*p.stance)*rest + side*running*(.038*m.breath+.16*m.bank));
    arm.rotateZ(side*(.42*step*(p.swing-1)*move*free*(1-running)+.038*rest));
    b.forearm[i].rotateZ(-side*(.11*rest + .13*m.daze*free));
    hand.rotateX((m.wrist.x+.046*Math.sin(2.77*pace+side))*free);
    if (side < 0 && (b.raise > .01 || s.blow === 'palm')) {
      const open = Math.max(b.raise,f?.drive || 0);
      for (const j of b.fingers) j.b.quaternion.slerp(j.rest,open);
    }
  }
  return Math.max(1-air,b.brace)*(1-fallWeight);
}

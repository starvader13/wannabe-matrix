import { clamp, angDiff, lerp, mulberry, TAU } from '../util.js';

import { TUNE } from './tune.js';
import { WALL } from '../traversal.js';

// Tiles per stride of Iris's sprint, as saved from the motion lab. A body may carry its own (motion.sprintStride).
export const JOG_STRIDE = 2.07;
export const SPRINT_STRIDE = TUNE.stride;
export const mix = (x, goal, rate, dt) => goal + (x - goal) * Math.exp(-rate * dt);
export const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
export const cycle = x => x - Math.floor(x);

export function character(name, kind) {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(31, h) + name.charCodeAt(i)) | 0;
  const r = mulberry(h), keeper = kind === 'registrar', guard = keeper || kind === 'usher', oda = kind === 'oda';
  return {
    runner: kind === 'player' || kind === 'wren', guard, keeper, oda, phase: r(), offset: r() * TAU, tempo: (guard ? .43 : oda ? .74 : .86) + .24 * r(),
    stride: keeper ? 1.07 : guard ? 1 : oda ? .85 : .91 + .18 * r(),
    swing: guard ? .85 : oda ? .61 : .69 + .51 * r(), sway: guard ? .32 : .55 + .65 * r(),
    pitch: keeper ? .08 : guard ? -.025 : oda ? .065 : r() * .1 - .04,
    side: r() < .5 ? 1 : -1, stance: r(), arms: Math.floor(r() * 4), breath: 1.32 + .57 * r(),
    // Someone of the street (a resident or a passer-by): stands in a way of their own and fidgets (anim/layers.js).
    idler: !guard && !oda && kind !== 'player' && kind !== 'wren' && kind !== 'hall',
  };
}

// Seconds in the source capture. The middle column is the contact sample.
export const strikes = {
  jab: ['jab', .09, .5, 1.1, 'LeftHand', 'body'],
  cross: ['cross', .47, 34/30, 1.52, 'RightHand', 'head'],
  hook: ['hook', .54, 34/30, 1.63, 'RightHand', 'head'],
  uppercut: ['uppercut', .29, .5, .61, 'LeftHand', 'head'],
  round: ['kick', .34, 32/30, 1.94, 'RightFoot', 'head'],
  sweep: ['sweep', .36, 1.1, 1.49, 'RightFoot', 'low'],
  flykick: ['sidekick', .36, .7, 1.29, 'RightFoot', 'body'],
  palm: ['cross', .64, 34/30, 1.53, 'RightHand', 'body'],
  slam: ['cross', .46, 34/30, 1.53, null, 'ground'],
};
strikes.wallkick = strikes.flykick;
strikes.npc = strikes.usher = strikes.cross;
strikes.usher2 = strikes.snap = strikes.jab;           // snap: a Shade's quick stop-hit
strikes.reg = strikes.hook;

export function strikePhase(out, kind, phase, fraction) {
  const keys = strikes[kind], u = clamp(fraction, 0, 1), wind = phase === 'windup';
  out.keys = keys;
  out.time = wind ? lerp(keys[1], keys[2], u * (.64 + .36 * u)) : lerp(keys[2], keys[3], u * (1.58 - .58 * u));
  out.load = wind ? Math.sin(u * Math.PI) : 0;
  out.weight = wind ? smooth(0, .48, u) : 1 - smooth(.34, 1, u);
  out.drive = wind ? smooth(.12, 1, u) : 1 - smooth(.065, .99, u);
  out.aim = wind ? smooth(.57, 1, u) : 1 - smooth(0, .45, u);
  out.contact = wind ? u === 1 : u === 0;
  return out;
}

// Exact damped spring about a constant goal. No Euler steps at low frame rates.
export class Spring {
  x = 0;
  v = 0;
  follow(goal, rate, dt) {
    const d = this.x - goal, a = this.v + rate * d, decay = Math.exp(-rate * dt);
    this.x = goal + (d + a * dt) * decay;
    this.v = (this.v - rate * a * dt) * decay;
    return this.x;
  }
}

// Follow intention with the eyes, pelvis and finally the feet. All angles turn +Z toward +X.
export class Motion {
  time = 0; v = 0; yaw = null; phase = 0; pivot = 0;
  turn = 0; bank = 0; push = 0; stop = 0; guard = 0; moving = 0;
  press = 0; lift = 0;
  takeoff = null; lead = 1;
  slipping = false; slipFrom = 0; slipGo = 0; slipU = 0;     // the dodge's run of the stride clock (advance)
  clock = 1; launch = 0; brake = 0; opening = 1; stopping = 0; settle = 0; brace = 1; carry = 0;
  doubt = 0; daze = 0; sit = 0; talk = 0; side = 0; back = 0; twist = 0;
  glance = 0; nod = 0; chest = 0; eyes = 0; alert = 0;
  pitch = new Spring(); wrist = new Spring(); neck = new Spring();
  constructor(person) {
    this.p = person;
    this.phase = person.phase;
    this.pivot = person.side > 0 ? 0 : .5;
  }
  advance(dt, s, scale) {
    const first = this.yaw == null, p = this.p;
    // Only locomotion follows focus. Blows and evades have their own clocks.
    const target = p.runner ? s.gaitClock || 1 : 1;
    const clock = this.clock = first || s.reset ? target : mix(this.clock,target,13,dt);
    const v = clamp((s.v || 0) / (scale*clock), 0, 5.6);
    const want = s.yaw ?? 0;
    if (first || s.reset) this.yaw = want;
    // Start the turn with the cut. A full reversal used to spend most
    // of the first stride travelling backwards under a forward run.
    const pivoting = p.runner && s.go && !s.blow && !s.dodge && !s.reaction;
    const delta = angDiff(want, this.yaw);
    const limit = s.blow ? 60 : s.dodge ? 24 : p.keeper ? 6 : pivoting ? 21 : 13;
    let turn = clamp(delta * (1 - Math.exp(-(s.blow ? 44 : pivoting ? 24 : 16) * dt)), -limit * dt, limit * dt);
    if (s.blow && s.blowPhase === 'recover' && s.blowU === 0) turn = delta;
    this.yaw += turn;
    this.time += dt;
    const vel = dt > 0 ? turn / dt : 0;
    this.turn = mix(this.turn, clamp(vel * .065, -.63, .63), 17, dt);
    this.bank = mix(this.bank, clamp(-vel * v * .023, -.21, .21), 10, dt);
    this.pivot = cycle(this.pivot + Math.abs(turn) / 3.65);
    const previous = this.v, dv = v - previous;
    this.press = mix(this.press, s.range == null ? 0 : smooth(.63,1.02,s.range)*(1-smooth(1.8,2.7,s.range)),12,dt);
    this.push = clamp(this.push * Math.exp(-10 * dt) + dv * .45, -1, 1);
    this.stop = clamp(this.stop * Math.exp(-9 * dt) - dv * .58, 0, 1);
    this.v = v;
    const approach = first ? 10 : dt;
    if (s.reaction?.pulled) this.alert = 0;
    else if (s.blow || s.newHit) this.alert = .56;
    else this.alert = Math.max(0, this.alert - dt);
    this.guard = mix(this.guard, s.guard || this.alert > 0 ? 1 : 0, 14, approach);
    this.doubt = mix(this.doubt, clamp(s.doubt || 0, 0, 1), 4, approach);
    this.daze = mix(this.daze, s.dazed ? 1 : 0, 6, approach);
    this.sit = clamp(this.sit + (s.sit ? 1 : -1) * approach * 1.47, 0, 1);
    this.talk = mix(this.talk, s.talk ? 1 : 0, 9, approach);
    const airborne = s.wall != null || s.leap != null || s.vault != null;
    this.moving = mix(this.moving, airborne && !p.runner ? 0 : smooth(.03,.72,v), v > .4 ? (p.runner ? 36 : 26) : 13, approach*clock);
    const angle = angDiff(s.travel ?? want, this.yaw), forward = Math.cos(angle);
    const strafe = this.guard * smooth(.1, .65, v);
    this.side = mix(this.side, Math.sin(angle) * strafe, 22, approach);
    this.back = mix(this.back, Math.max(0, -forward) * strafe, 22, approach);
    this.twist = mix(this.twist, clamp(this.side * .59, -.7, .7) + this.turn * .32, 18, approach);
    this.shuffle = Math.min(1, Math.hypot(this.side, this.back));
    const run = smooth(1.4,2.4,v), sprint = smooth(3.14,4.15,v);
    if (p.runner) this.gait(dt*clock,s,previous,run,sprint,first || s.reset);
    else { this.run = run; this.sprint = sprint; }
    const fidget = Math.sin(this.time * 3.51 + p.offset) * this.doubt;
    const stride = (p.runner ? 1 : p.stride) * (1 - .1 * this.daze + fidget * .066);
    const long = p.runner ? lerp(JOG_STRIDE,this.sprintStride ?? SPRINT_STRIDE,this.sprint)
      : lerp(2.07,1.98,this.sprint)*stride;
    const length = lerp(1.12*stride,long,this.run)*(1-.24*this.shuffle);
    // Filtered speed selects the clip. Actual displacement drives the feet.
    const speed = p.runner && s.travelSpeed != null ? s.travelSpeed/(scale*clock) : v;
    this.rate = clamp(speed / (length*(1-.21*this.launch)), .62, 2.9);
    if (this.stopping) this.rate = Math.max(this.rate,1.25*this.settle+.74*this.brake);
    this.length = v / this.rate;
    // Carry the same support foot across walk, run and sprint.
    const flight = s.leap ?? s.vault;
    if (p.runner && flight != null) {
      // Carry the supporting shoe through the gather. Transfer to the
      // landing leg under the full-weight flight pose, never on screen.
      if (this.takeoff == null || s.reset) {
        this.takeoff = this.phase;
        this.lead = cycle(.165-this.phase) < .5 ? 1 : -1;
      }
      const catchPhase = this.lead > 0 ? .31 : .81;
      if (flight < .34) {
        this.phase = cycle(this.phase + dt*clock*this.rate*(1-smooth(.06,.24,flight)));
      } else {
        this.phase = cycle(catchPhase-.21*smooth(1,.60,flight));
      }
    } else {
      if (this.takeoff != null && !s.reset) {
        this.phase = this.lead > 0 ? .31 : .81;
      } else if (p.runner && s.drop != null) {
        if (!this.dropping) this.lead = cycle(.165-this.phase) < .5 ? 1 : -1;
      } else if (p.runner && s.dodge && s.evade == null) {
        // The dodge lands on one shoe, never into sprint flight: the near shoe (src/anim/dodge.js). To a side it is the
        // shoe on that side; ahead or back, the one swinging through to its next catch (the other is the one on the
        // pavement, which drives). The stride's clock runs on, unbroken, to that shoe's catch (the left at .31, the
        // right at .81), so the run carries straight on from the landing.
        if (!this.slipping || s.dodgeU < this.slipU - 1e-6) {
          const side = s.dodgeDir == null ? 0 : Math.sin(angDiff(s.dodgeDir,this.yaw));
          this.lead = Math.abs(side) > .5 ? Math.sign(side) : cycle(.31-this.phase) < cycle(.81-this.phase) ? 1 : -1;
          this.slipFrom = this.phase; this.slipGo = cycle((this.lead > 0 ? .31 : .81)-this.phase);
        }
        this.slipU = s.dodgeU;
        this.phase = cycle(this.slipFrom+this.slipGo*smooth(0,1,s.dodgeU));
      } else if (p.runner && s.landing?.big && s.landing.t > .18) {
        this.phase = this.lead > 0 ? .32 : .82;
      } else if (v > .01 || this.moving > .05) {
        // Up a wall the strides are the wall's (src/anim/climb.js): each foot is in the capture's catch as it goes
        // onto the face (the left at .31, the right at .81), and the last is held through the coil.
        if (p.runner && s.wall != null) this.phase = cycle(.31+.5*WALL.steps*Math.min(1,s.wall/WALL.coil));
        else this.phase = cycle(this.phase + dt*clock*this.rate);
      }
      this.takeoff = null;
    }
    this.dropping = s.drop != null;
    this.slipping = s.dodge;
    this.lift += dt * (p.breath + this.doubt * .41);
    this.breath = Math.sin(p.offset + this.lift);
    const scan = this.time * p.tempo + p.offset;
    const wandering = (.32 * Math.sin(scan * .71) + .14 * Math.sin(scan * 1.7)) * (p.guard ? .08 : 1);
    const gaze = s.look == null ? wandering : angDiff(s.look, this.yaw);
    // A person of the street turns their head less far before the shoulders follow; the chest takes more of the look.
    const reach = p.idler ? .95 : 1.16, look = clamp(gaze + .28 * this.turn, -reach, reach);
    this.eyes = mix(this.eyes, look, 32, dt);
    this.glance = mix(this.glance, this.eyes, p.keeper ? 5 : 10, dt);
    this.nod = mix(this.nod, clamp(s.nod || 0, -.47, .49), 9, dt);
    this.chest = mix(this.chest, this.glance * (p.idler ? .4 : .24), 5, dt);
    const push = p.runner ? .10*this.push+.14*this.launch-.105*this.brake : .18*this.push;
    this.pitch.follow(push + p.pitch + .045 * this.run, this.launch > 0 ? 49 : 26, dt*clock);
    this.neck.follow(-.52 * this.pitch.x - .04 * this.stop, 17, dt*clock);
    this.wrist.follow(.17 * this.push + .12 * this.turn, 15, dt);
  }

  // Gather under a supporting foot before opening the stride. On release
  // let the other foot come through even after the root has stopped.
  gait(dt, s, previous, run, sprint, reset) {
    const v = this.v;
    const action = s.wall != null || s.leap != null || s.vault != null || s.drop != null || s.dodge;
    this.carry = action ? .09 : Math.max(0,this.carry-dt);
    const free = !this.carry && !s.blow && !s.down && !s.newHit && !s.aim && !s.landing;
    if (reset || !free) {
      this.opening = 1;
      this.stopping = 0;
    } else if (previous < .12 && v >= .12 && this.moving < .85 && !this.stopping) {
      this.opening = 0;
      this.phase = this.p.side > 0 ? .308 : .808;
    }
    // Crossing into a sprint while already running is not an event. The
    // stride lengthens with her speed. A loading dip here read as a flinch.
    // A car can remove one component of travel with the keys still down.
    // Use the catch only for a real release, even as the root coasts.
    const release = v < previous && (s.go == null
      ? (s.travelSpeed ?? v*this.clock) < 1.95*this.clock && this.stop > .45
      : !s.go && this.stop > .1);
    if (!reset && free && release && previous > 1.1 && !this.stopping &&
        this.opening > .19 && Math.abs(angDiff(s.yaw ?? 0,this.yaw)) < .8) {
      this.brace = cycle(this.phase+.15) < .5 ? 1 : -1;
      this.stopping = .4;
      this.settle = 1;
      this.opening = 1;
    }
    if (v > previous) this.settle = Math.max(0,this.settle-dt*10);
    if (!this.settle) this.stopping = 0;
    this.opening = Math.min(1,this.opening+dt);
    this.stopping = Math.max(0,this.stopping-dt);
    this.launch = (1-smooth(.10,.52,this.opening))*smooth(.1,1.95,v);
    this.brake = this.settle*smooth(0,.32,this.stopping)*smooth(.4,.30,this.stopping);
    if (this.stopping) this.moving = Math.max(this.moving,this.settle*smooth(0,.39,this.stopping));
    this.moving = Math.min(this.moving,smooth(0,.057,this.opening));
    // Let the arms and the stepping leg anticipate the filtered speed at
    // takeoff. Keep the distance clock continuous when Shift comes later.
    const starting = this.opening < .25 && this.launch && s.travelSpeed != null;
    if (starting) {
      run = Math.max(run,smooth(.95,2.5,s.travelSpeed/this.clock));
      sprint = Math.max(sprint,smooth(2.78,3.65,s.travelSpeed/this.clock));
    }
    const fade = reset ? 10 : dt;
    this.run = mix(this.run ?? run,run,run > this.run ? (starting ? 43 : 32) : 12,fade);
    this.sprint = mix(this.sprint ?? sprint,sprint,sprint > this.sprint ? (starting ? 29 : 16) : 11,fade);
    if (this.sprint < .0001) this.sprint = 0;
  }
}

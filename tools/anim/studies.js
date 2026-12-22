import { Vector3 } from '../../vendor/three/three.module.js';
import { Body, hasModel, dressBody } from '../../src/people3d.js';
import { appearance } from '../../src/people_look.js';
import { ATK } from '../../src/combat.js';
import { smooth, strikes, mix } from '../../src/anim/motion.js';
import { surface } from '../../src/anim/contact.js';
import { LEAP, airHeight, leapDistance, wallRise } from '../../src/traversal.js';
import { response } from '../../src/anim/velocity.js';
import { TUNE } from '../../src/anim/tune.js';
import { makeFeel, feel } from '../../src/feel.js';

export const groups = {
  Evergreen: ['idle','doubt','dazed','talk','listen','sit','stand','busy'],
  Travel: ['walk','run','sprint','start-stop','shift','corner','rooftop','turn','reverse','bend','kerb','strafe','back','circle'],
  Fight: ['guard','combo','charge',...Object.keys(ATK)],
  Impact: ['hit','hit-body','hit-left','hit-right','hit-back','fall','fall-side','getup'],
  Action: ['dodge','dive','wall-run','leap','drop','landing','raise','aim'],
};
export const speeds = { walk:1.25, run:2.75, sprint:4.375, kerb:1.27, strafe:1.18, circle:1.3, back:1.12, dazed:1.15, 'start-stop':4.375, shift:4.375, corner:4.375, rooftop:5.1625, reverse:2.05, bend:2.3 };
const names = ['Wren','Ilse','Tomas','Nadia','Kofi','Jun','Bram','Petra'];
const ramp = (x,a,b) => smooth(a,b,x);
const kerb = (x,z) => z >= 0 ? .12 : 0;
const combo = ['jab','cross','uppercut','hook','round'];

export function schedule(state) {
  const blows = [];
  let t = .62;
  for (const kind of state === 'combo' ? combo : ATK[state] ? [state] : []) {
    const a = ATK[kind], contact = t + a.wind, hold = kind === 'round' ? .32 : 0;
    const end = contact + hold + a.rec;
    blows.push({ kind, start:t, contact, hold, end });
    t = end;
  }
  return blows;
}

export class Study {
  time = 0; people = []; point = new Vector3();
  constructor(state, options = {}) {
    this.state = state;
    this.tune = options.tune || TUNE;
    this.camera = makeFeel();
    this.yaw = Math.PI/2;
    this.dip = this.heightFollow = 0;
    this.blows = schedule(state);
    this.duration = this.blows.length ? this.blows.at(-1).end+1.05 : 4;
    this.speed = options.speed ?? speeds[state] ?? 1.25;
    this.ik = options.ik !== false;
    this.gap = options.gap ?? 1.06;
    this.height = options.height ?? 1.06;
    this.pair = !!this.blows.length || state === 'circle' || state === 'talk' || state === 'listen';
    const count = this.pair ? 2 : options.count || 1;
    for (let i=0;i<count;i++) {
      const partner = this.pair && i === 1;
      const type = partner ? this.blows.length || state === 'circle' ? 'guard' : 'oda' : options.models?.[i] || options.model || 'wren';
      const name = hasModel(type) ? type : 'wren';
      const b = new Body(name,partner ? type : options.names?.[i] || names[i%8]+(i>=8 ? i : ''),
        !partner && options.keeper ? 'registrar' : name === 'guard' ? 'usher' : name,
        !partner && name === 'wren' ? options.tune : null);
      const who = !partner && options.keeper ? { kind:'registrar' } : name === 'guard' ? { kind:'usher', variant:options.variant } :
        name === 'wren' ? { kind:'player' } : name === 'oda' ? { kind:'oda' } : name === 'sol' ? { name:'Sol' } : { kind:'resident', name:names[i%8] };
      const look = { ...appearance(who), model:name };
      if (partner) look.scale = this.height;
      dressBody(b,look);
      this.people.push(b);
    }
    this.focus = new Vector3();
    this.sample(0);
  }
  dispose() { for (const b of this.people) b.dispose(); }

  // Split precisely on a contact, even on a coarse playback tick.
  advance(seconds) {
    const goal = Math.min(this.duration,this.time+seconds);
    while (this.time < goal-1e-9) {
      let next = Math.min(this.time+1/120,goal);
      for (const f of this.blows) if (this.time < f.contact && next > f.contact-1e-9) next = f.contact;
      const dt = next-this.time;
      this.time = next;
      this.sample(dt);
    }
    return this.time;
  }

  // Drive the transition studies with the game's acceleration and pose
  // filters. Start the corner and roof at speed. A leap clears velocity.
  route(b, s, dt) {
    const t = this.time, name = this.state, roof = name === 'rooftop';
    const shift = name !== 'shift' || t >= 1 && t < 3;
    const go = name !== 'start-stop' || t >= .5 && t < 2.5;
    s.go = go;
    const target = go ? this.speed*(shift ? 1 : .62) : 0;
    const leap = roof && t >= 1.25 && t < 1.83;
    if (leap) { s.leap = (t-1.25)/LEAP; s.gather = s.leap < .19; }
    if (roof && t >= 1.83 && t < 2.05) s.landing = {big:false,t:2.05-t,total:.22};
    s.yaw = name === 'corner' ? Math.PI*.5*Math.max(0,Math.min(1,(t-1.5)/.38)) : 0;
    const x = target*Math.sin(s.yaw), z = target*Math.cos(s.yaw);
    const m = b.route ??= {x,z,v:target};
    if (!leap && m.leap) m.z = target;
    const k = response(m.x,m.z,x,z,false,dt);
    m.x += (x-m.x)*k;
    m.z += (z-m.z)*k;
    if (leap || !go && Math.hypot(m.x,m.z)<5/32) m.x=m.z=0;
    const v = Math.hypot(m.x,m.z);
    if (!leap && !m.leap) {
      m.v = mix(m.v,v,v>m.v?35:21,dt);
      s.travelSpeed = v;
    }
    m.leap = leap;
    s.v = m.v;
    s.travel = Math.atan2(m.x,m.z);
    s.look = s.yaw;
    const root = b.g.position;
    root.x += m.x*dt;
    const u = s.leap ?? 0;
    root.z += leap ? (leapDistance(u,32*target)-leapDistance(u-dt/LEAP,32*target))/32 : m.z*dt;
    root.y = leap ? airHeight(u) : 0;
    if (b === this.people[0]) this.track(s,dt,m.x,m.z,go && shift,roof);
  }

  track(s, dt, x, z, shift, roof) {
    this.yaw = Math.PI/2-s.yaw;
    const L = s.landing;
    const dip = L ? .14*Math.min(1,L.t/L.total/.35) : 0;
    this.dip = mix(this.dip,dip,dip>this.dip?22:6,dt);
    this.heightFollow = mix(this.heightFollow,.25*this.people[0].g.position.y,12,dt);
    feel(this.camera,{ vx:x*32,vy:z*32,shift,go:!!(x||z),yaw:this.yaw,roof,leap:s.leap,
      landing:L,want:5.4,clear:5.4,tune:this.tune },dt);
  }

  sample(dt) {
    const t = this.time, state = this.state, v = this.speed;
    const f = this.blows.find(a => t >= a.start && t < a.end);
    this.current = f;
    for (let i=this.people.length-1;i>=0;i--) {
      const b = this.people[i], partner = this.pair && i === 1;
      const g = b.g, root = g.position;
      const s = { v:0, yaw:partner ? Math.PI : 0, ik:this.ik };
      const side = (i-(this.people.length-1)/2)*.72;
      if (!t) root.set(this.pair ? 0 : side,0,partner ? this.gap : state === 'kerb' ? -v*2 : 0);
      if (this.blows.length) {
        s.guard = true; s.range = this.gap;
        if (f && partner) {
          if (t === f.contact) s.newHit = { amt:Math.min(.95,.36+ATK[f.kind].knock/900), side:0, back:1, kind:f.kind };
          if (t > f.contact) {
            root.z = this.gap+.18*Math.sin(Math.PI*(t-f.contact)/(f.end-f.contact));
            s.v = Math.abs(root.z-this.lastZ)/dt;
            s.travel = 0;
          }
        } else if (f) {
          s.blow = f.kind;
          s.blowPhase = t < f.contact ? 'windup' : 'recover';
          s.blowU = t < f.contact ? (t-f.start)/ATK[f.kind].wind : Math.max(0,t-f.contact-f.hold)/ATK[f.kind].rec;
          const other = this.people[1];
          s.target = surface(this.point,other,0,0,other.g.position.z,0,0,strikes[f.kind][5]);
        }
        if (partner) this.lastZ = root.z;
      } else if (state === 'circle') {
        s.guard = true;
        if (!partner) {
          const a = v*t/this.gap;
          root.set(Math.sin(a)*this.gap,0,this.gap-Math.cos(a)*this.gap);
          s.yaw = -a; s.travel = Math.PI/2-a; s.v = v;
        } else s.yaw -= v*t/this.gap;
      } else if (state === 'talk' || state === 'listen') {
        s.talk = partner === (state === 'listen');
        s.look = s.yaw; s.nod = partner ? .065 : -.065;
      } else if (state === 'start-stop' || state === 'shift' || state === 'corner' || state === 'rooftop') {
        this.route(b,s,dt);
      } else if (state in speeds) {
        let speed = v;
        if (state === 'reverse') {
          s.yaw = t > 1.8 ? Math.PI : 0;
          speed *= Math.abs(1-2*ramp(t,1.74,1.86));
        }
        if (state === 'bend') s.yaw = t*1.5;
        s.guard = state === 'strafe' || state === 'back';
        s.travel = state === 'strafe' ? Math.PI/2 : state === 'back' ? Math.PI : s.yaw;
        s.v = speed;
        root.x += speed*Math.sin(s.travel)*dt; root.z += speed*Math.cos(s.travel)*dt;
        if (!i) this.track(s,dt,speed*Math.sin(s.travel),speed*Math.cos(s.travel),speed>3.1,false);
        if (state === 'kerb') { s.ground = kerb; root.y = .12*ramp(root.z,-.14,.14); }
        s.dazed = state === 'dazed';
      } else if (state.startsWith('hit') || state.startsWith('fall') || state === 'getup') {
        const side = state === 'hit-right' || state === 'fall-side' ? 1 : state === 'hit-left' ? -1 : 0;
        const u = t-.67, back = side ? 0 : state === 'hit-back' ? -1 : 1;
        s.guard = true;
        if (u >= 0 && u < dt) s.newHit = { side, back, amt:.78, kind:state === 'hit-body' ? 'jab' : 'cross' };
        s.down = u >= 0 && (state.startsWith('fall') || state === 'getup' && t<2.22);
        if (u >= 0) {
          s.v = 4.2*Math.exp(-8*u);
          s.travel = Math.atan2(-side,-back);
          root.z -= back*s.v*dt; root.x -= side*s.v*dt;
        }
      } else {
        const u = t-.65;
        s.guard = state === 'guard';
        s.sit = state === 'sit' ? u >= 0 && t<3 : state === 'stand' && t<1;
        s.doubt = state === 'doubt' ? 1 : 0;
        s.yaw = state === 'turn' ? t < .64 ? 0 : t < 2.35 ? 2.28 : -.34 : 0;
        s.raise = state === 'raise' && u >= 0 && u < 1.1;
        s.charge = state === 'charge' && u >= 0 && u < 1.3;
        s.aim = state === 'aim' && u >= 0 && u < 1.7;
        s.busy = state === 'busy' && u >= 0 && u < 2;
        if (state === 'dodge' && u >= 0 && u < .2) {
          s.dodge = true; s.dodgeU = u/.2; s.dodgeSide = 1; root.x += 6*dt;
        }
        if (state === 'dive' && u >= 0 && u < 1.5) { s.evade = u/1.5; root.z += dt*1.2; }
        if (state === 'wall-run' && u >= 0 && u < .42) {
          s.wall = u/.42; s.v = 4.8; root.y = s.rise = wallRise(s.wall); s.wallD = .25;
        } else if (state === 'wall-run') root.y = 0;
        if (state === 'leap' && u >= 0 && u < .58) {
          s.leap = u/LEAP; s.gather = s.leap < .19; s.v = 4; root.z += 4*dt; root.y = airHeight(s.leap);
        } else if (state === 'leap') root.y = 0;
        if (state === 'drop') {
          root.y = 1.4*(1-Math.min(1,Math.max(0,u/.42))**2);
          if (u >= 0 && u < .42) s.drop = u/.42;
        }
        const land = state === 'landing' ? u : state === 'drop' ? u-.42 : state === 'leap' ? u-.58 : -1;
        const total = state === 'leap' ? .22 : .5;
        if (land >= 0 && land < total) s.landing = { big:state !== 'leap', total, t:total-land };
      }
      b.update(dt,s);
    }
    this.focus.copy(this.people[0].g.position).lerp(this.people.at(-1).g.position,.5);
    this.focus.y = .57 + (state === 'drop' ? .42 : state === 'wall-run' || state === 'leap' || state === 'rooftop' ? .31 : 0);
    if (state === 'circle') this.focus.set(0,.57,this.gap);
  }
}

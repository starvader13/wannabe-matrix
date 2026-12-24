// Roof edges and leaps, on screen (src/roofs.js decides them; src/player.js keeps p.edge and p.aim). In the gold of
// the seam view (src/rules.js, the gap's outlines): what Iris's eye picks out when it matters, never a HUD.
//   the edge glow: a short line along the top of the coping she is heading for, brighter the nearer she is. Warm
//     white: an edge. Gold: an edge she can leap from (she holds the run and there is a roof to go to). Red: she
//     holds the run and there is no roof to go to.
//   the landing mark: a gold ring with four ticks where an aimed leap will put her down, while she lines it up at
//     the edge and while she is in the air. A leap that catches a coping marks where her hands will go.
//   the target's outline: in bullet time and the seam view, the roof she is going to, boxed in gold.
// Each is one or two small meshes moved about each frame; nothing is built per roof.
import * as THREE from 'three';
import { T } from './world.js';
import { EDGE } from './roofs.js';
import { CLIMB } from './traversal.js';

const S = 1/T;
// No roof that way is not danger: a plain pale edge, not red (red is danger only, src/ui/field.js).
const GOLD = '#ffd060', HALO = '#ffb347', AMBER = '#f2a33a', PLAIN = '#d8d2c4', INK = '#2a1d08';
export const glowFor = { aim: GOLD, edge: AMBER, none: PLAIN };

// Along its length the line fades in and out at the ends, so it reads as light on the stone, not a stripe of paint.
function fadeTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 4;
  const x = c.getContext('2d'), g = x.createLinearGradient?.(0, 0, 64, 0);
  if (g) { g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.25, '#fff'); g.addColorStop(.75, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect?.(0, 0, 64, 4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// over: drawn over whatever is in front (the mark is the eye's: a roof's own parapet must not hide it).
const flat = (geo, color, opacity, add, map = null, over = false) => {
  const m = new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity, depthWrite: false, depthTest: !over, toneMapped: false, fog: false,
    blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const o = new THREE.Mesh(geo.rotateX(-Math.PI/2), m); o.renderOrder = 3; o.frustumCulled = false;
  return o;
};

export function makeEdges(scene) {
  const fade = fadeTex();
  // The glow: a dark underlay for contrast on pale stone, a bright core, and a soft wider halo.
  const glow = new THREE.Group();
  const under = flat(new THREE.PlaneGeometry(1, 1), INK, .3, false, fade), core = flat(new THREE.PlaneGeometry(1, 1), GOLD, 1, false, fade), halo = flat(new THREE.PlaneGeometry(1, 1), HALO, .5, true, fade);
  glow.add(under, halo, core);
  // The mark: a ring and four ticks on a dark ring, lying on the roof.
  const mark = new THREE.Group();
  const shadow = flat(new THREE.RingGeometry(.36, .6, 48), INK, .32, false, null, true), ring = flat(new THREE.RingGeometry(.42, .52, 48), GOLD, 1, false, null, true);
  const glowRing = flat(new THREE.RingGeometry(.34, .66, 48), HALO, .35, true, null, true);
  mark.add(shadow, glowRing, ring);
  const tick = new THREE.PlaneGeometry(.08, .28);
  for (let i = 0; i < 4; i++) {
    const t = flat(tick.clone(), GOLD, 1, false, null, true), a = i*Math.PI/2;
    t.position.set(Math.cos(a)*.74, 0, Math.sin(a)*.74); t.rotation.y = -a+Math.PI/2;
    mark.add(t);
  }
  // The outline of the roof she is going to, in the seam view.
  const box = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3)),
    new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending }));
  box.frustumCulled = false; box.renderOrder = 3;
  for (const o of [glow, mark, box]) { o.visible = false; scene.add(o); }
  return { glow, under, core, halo, mark, ring, marks: mark.children, box, ga: 0, ma: 0, ba: 0, last: null, lastB: null, kind: 'edge' };
}

const ease = (a, b, k) => a+(b-a)*k;
// One strip of the glow along edge e: w wide (units), from a0 to a1 along it, at height y, `out` in from its wall.
function strip(o, e, w, y, out, mid, len) {
  o.position.set(e.ax === 'x' ? out : mid, y, e.ax === 'x' ? mid : out);
  o.scale.set(e.ax === 'x' ? w : len, 1, e.ax === 'x' ? len : w);
}
// info: dt, now (seconds), still (calm camera or reduced motion: no pulse), slow (bullet time or the seam view),
// top(b): the height of building b's roof in units, KERB included.
export function updateEdges(E, p, info) {
  const k = Math.min(1, info.dt*12);
  // The glow. On a roof, with an edge ahead and nothing else going on.
  const e = p && p.roof && !p.dodge && !p.climb && p.edge?.b ? p.edge : null;
  const P = p && (p.dodge?.leap ? p.dodge.plan : p.roof && !p.dodge ? p.aim : null);
  // Nothing to show and nothing still fading out: nothing to do (most frames, off the roofs).
  if (!e && !P && E.ga < .01 && E.ma < .01 && E.ba < .01) { E.glow.visible = E.mark.visible = E.box.visible = false; E.ga = E.ma = E.ba = 0; return; }
  const near = e ? Math.max(0, Math.min(1, 1-(e.d-EDGE)/40)) : 0;
  if (e) {
    E.kind = p.aim ? 'aim' : info.run && !p.overEdge ? 'none' : 'edge';
    const along = (e.ax === 'x' ? p.y : p.x), L = 2.4/S, a0 = Math.max(e.from, along-L/2), a1 = Math.min(e.to, along+L/2);
    const y = info.top(e.b)+CLIMB.lip+.006, out = (e.face-e.s*2.6)*S, mid = (a0+a1)/2*S, len = Math.max(.01, (a1-a0)*S);
    strip(E.under, e, .24, y, out, mid, len); strip(E.core, e, .1, y, out, mid, len); strip(E.halo, e, .32, y, out, mid, len);
    E.halo.position.y += .002; E.core.position.y += .004;
    const c = glowFor[E.kind]; E.core.material.color.set(c); E.halo.material.color.set(E.kind === 'none' ? PLAIN : HALO);
  }
  E.ga = ease(E.ga, near*(E.kind === 'edge' ? .85 : 1), k);
  E.core.material.opacity = E.ga; E.halo.material.opacity = .55*E.ga; E.under.material.opacity = .45*E.ga;
  E.glow.visible = E.ga > .01;

  // The mark, and the roof it is on: lining up at the edge with the run held, then all through the leap.
  const show = !!P && (P.kind === 'land' || P.kind === 'catch');
  if (show) {
    E.last = P;
    const b = P.to, top = b ? info.top(b) : 0, y = P.kind === 'catch' ? top+CLIMB.lip+.02 : top+.035;
    E.mark.position.set(P.land.x*S, y, P.land.y*S);
    if (b && b !== E.lastB) {                         // the outline: the roof's rim, at the top of its coping
      E.lastB = b;
      const x0 = b.x*S, z0 = b.y*S, x1 = (b.x+b.pw)*S, z1 = (b.y+b.ph)*S, h = top+CLIMB.lip+.02, a = E.box.geometry.attributes.position;
      a.array.set([x0, h, z0, x1, h, z0, x1, h, z0, x1, h, z1, x1, h, z1, x0, h, z1, x0, h, z1, x0, h, z0]); a.needsUpdate = true;
    }
  }
  E.ma = ease(E.ma, show ? 1 : 0, Math.min(1, info.dt*(show ? 14 : 9)));
  const pulse = info.still ? 1 : 1+.07*Math.sin(info.now*7);
  E.mark.scale.setScalar(pulse*(P?.kind === 'catch' ? .7 : 1));
  for (let i = 0; i < E.marks.length; i++) E.marks[i].material.opacity = (i === 0 ? .32 : i === 1 ? .35 : 1)*E.ma;
  E.mark.visible = E.ma > .01 && !!E.last;
  E.ba = ease(E.ba, show && info.slow ? 1 : 0, k);
  E.box.material.opacity = .9*E.ba; E.box.visible = E.ba > .01 && !!E.lastB;
}

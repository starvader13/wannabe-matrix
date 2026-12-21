// The gap between ticks (src/climax.js): the street's rules, as line segments for src/render3d.js to draw in gold.
// Only edges that mean something: each building's box and a line at each floor, the clock tower's box, and a small
// column or box for each prop on the street (trunks, posts, bins, benches, shelter panels). Never every triangle.
// Everything within reach of (cx, cz) is taken, nearest first, up to cap things. Plain numbers in, plain numbers out
// (no three.js), so it can be checked without a screen.
//   blocks  [{ b: building (pixels), h: roof height in units }]    tower  { min, max } in units, or null
//   solids  world.js solidList (pixels)                             S      units per pixel
// Returns v (x, y, z of both ends of every segment, flat) and n (how many things were outlined).
export const PROPS = 0.6;                                // how far out (a share of R) the street's props are outlined
export function ruleLines({ cx, cz, R, cap, S, KERB, GF, ST, blocks = [], tower = null, solids = [] }) {
  const v = [], e = 0.04;                                 // pushed out a hair, so a line never fights the wall it lies on
  const seg = (ax, ay, az, bx, by, bz) => v.push(ax, ay, az, bx, by, bz);
  const ring = (x0, z0, x1, z1, y) => { seg(x0, y, z0, x1, y, z0); seg(x1, y, z0, x1, y, z1); seg(x1, y, z1, x0, y, z1); seg(x0, y, z1, x0, y, z0); };
  const box = (x0, z0, x1, z1, y0, y1, bands = []) => {
    x0 -= e; z0 -= e; x1 += e; z1 += e;
    ring(x0, z0, x1, z1, y0 + 0.02); ring(x0, z0, x1, z1, y1 + e);
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) seg(x, y0, z, x, y1 + e, z);
    for (const y of bands) ring(x0, z0, x1, z1, y);
  };
  const near = [], far = (x, z) => Math.hypot(x - cx, z - cz);
  for (const c of blocks) {
    const b = c.b, d = far((b.x + b.pw / 2) * S, (b.y + b.ph / 2) * S) - Math.max(b.pw, b.ph) * S / 2;
    if (d < R * 1.15) near.push({ d, add() {
      const bands = [];                                   // the ground floor, then every upper storey below the roof
      for (let y = KERB + (GF[b.type] || 2.6); y < c.h - 0.5; y += ST) bands.push(y);
      box(b.x * S, b.y * S, (b.x + b.pw) * S, (b.y + b.ph) * S, KERB, c.h, bands);
    } });
  }
  if (tower) near.push({ d: far((tower.min.x + tower.max.x) / 2, (tower.min.z + tower.max.z) / 2) - 2, add() { box(tower.min.x, tower.min.z, tower.max.x, tower.max.z, KERB, tower.max.y); } });
  for (const o of solids) {
    if (o.off || o.roof) continue;
    const x = o.x * S, z = o.y * S, d = far(x, z);
    if (d > R * PROPS) continue;                        // far off, only the buildings: their outlines read, props would clutter
    near.push({ d: d + 0.5, add() {
      if (o.r > 0) {                                      // a trunk, a post, a bin: a six-sided column
        const r = o.r * S + e, h = o.tree ? 2.2 : r > 0.25 ? 1.1 : 1.0, P = [];
        for (let i = 0; i < 6; i++) P.push([x + Math.cos(i * Math.PI / 3) * r, z + Math.sin(i * Math.PI / 3) * r]);
        for (let i = 0; i < 6; i++) { const [ax, az] = P[i], [bx, bz] = P[(i + 1) % 6]; seg(ax, KERB + 0.02, az, bx, KERB + 0.02, bz); seg(ax, KERB + h, az, bx, KERB + h, bz); }
        for (let i = 0; i < 6; i += 2) seg(P[i][0], KERB, P[i][1], P[i][0], KERB + h, P[i][1]);
      } else {                                            // a bench, a shelter panel
        const hx = o.hx * S, hz = o.hy * S;
        box(x - hx, z - hz, x + hx, z + hz, KERB, KERB + (Math.max(hx, hz) > 0.9 ? 2.3 : 0.85));
      }
    } });
  }
  const take = near.sort((a, b) => a.d - b.d).slice(0, cap);
  take.forEach(t => t.add());
  return { v, n: take.length };
}

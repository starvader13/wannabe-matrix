// Where the street's way-finding goes, without drawing it (src/wayfind3d.js draws it; the tests read this). The
// colours are the map's (src/ui/map.js DISTRICT), deepened for paint and cloth. None is a HUD marker's colour.
import { T, lampPosts } from './world.js';
import { STREETS } from './names.js';
import { areaAt } from './civic.js';

export const ACCENT = ['#3f6fa8', '#cbbf9f', '#7d4b93'];          // West Side, Clock Square, East Side
export const AWNING = ['#3f6fa8', '#b9502f', '#7d4b93'];          // (Clock Square keeps the old terracotta stripe)
// The roof signs: the board's paint, the lettering, how wide (tiles) and how high over the roof its middle stands.
export const ROOF_SIGN = {
  cafe: { board: '#27473a', ink: '#f3e6c8', w: 2.4, y: 1.45 },
  workshop: { board: '#22282a', ink: '#f3e6c8', w: 2.6, y: 1.45 },
  office: { board: '#dcd7cb', ink: '#2b343a', w: 2.4, y: 1.45 },
  arcade: { board: '#1b1420', ink: '#ffe14d', w: 3.2, y: 1.8 },
};

// Which corner lamps carry signs, and which carry banners. A block's north-west lamp signs the junction north-west of
// it, its south-east lamp the one south-east: every junction inside the district gets a pair of blades. The other
// two corners fly banners. Pure, for the tests: [{ x, y (tiles), ns, we (street indexes), area }], [{ x, y, area }].
export function corners() {
  const signs = [], banners = [];
  for (const l of lampPosts()) {
    const ix = Math.floor((l.x - 3) / 15) * 15 + 3, iy = Math.floor((l.y - 3) / 13) * 13 + 3;
    const bx = (ix - 3) / 15, by = (iy - 3) / 13, west = l.x - ix < 6, north = l.y - iy < 5;
    const area = areaAt(l.x * T);
    if (west && north) signs.push({ x: l.x, y: l.y, ns: bx, we: by, area });
    else if (!west && !north) signs.push({ x: l.x, y: l.y, ns: bx + 1, we: by + 1, area });
    else banners.push({ x: l.x, y: l.y, area, west, north });
  }
  return { signs: signs.filter(s => s.ns < STREETS.ns.length && s.we < STREETS.we.length), banners };
}


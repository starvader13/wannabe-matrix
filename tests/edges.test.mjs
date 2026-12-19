import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gen, T, trees, plaza, buildings, moveEntity, addBox, girth, findPath, followPath, walkPx, tileAt, TREE } from '../src/world.js';
gen();
const wren = (x, y) => ({ kind: 'player', r: 10, x, y });
const push = (e, dx, dy, n = 80) => { for (let i = 0; i < n; i++) moveEntity(e, dx, dy); return e; };
test('she can stand right against a trunk, and never inside one', () => {
  for (const t of trees) for (let a = 0; a < 8; a++) {
    const ux = Math.cos(a * Math.PI / 4), uy = Math.sin(a * Math.PI / 4), e = wren(t.x - ux * 15, t.y - uy * 15);
    if (!walkPx(e.x, e.y)) continue;
    let near = 99; for (let i = 0; i < 40; i++) { moveEntity(e, ux, uy); near = Math.min(near, Math.hypot(e.x - t.x, e.y - t.y)); }
    const edge = 0.1 * t.s * T + girth(e);
    assert.ok(near >= edge - 0.01 && near < edge + 1.1, `stopped ${near.toFixed(1)}px off, the bark is at ${edge.toFixed(1)}`);
  }
});
test('walls and the clock tower stop her at the stone', () => {
  const b = buildings[0], e = push(wren(b.x + b.pw / 2, b.y + b.ph + 20), 0, -1); assert.ok(Math.abs(e.y - (b.y + b.ph) - girth(e)) < 1.1);
  const t = push(wren(plaza.tower.x, plaza.tower.y + 90), 0, -1); assert.ok(Math.abs(t.y - plaza.tower.y - 1.64 * T - girth(t)) < 1.1);
});
test('a box stops her on every side, lets her slide along it, and pushes her out if she is inside', () => {
  const x = 41 * T, y = 14.5 * T; addBox(x, y, 18, 6);
  assert.ok(Math.abs(push(wren(x, y + 30), 0, -1).y - y - 6 - girth(wren())) < 1.1);
  assert.ok(Math.abs(push(wren(x - 45, y), 1, 0).x - x + 18 + girth(wren())) < 1.1);
  const s = push(wren(x - 10, y + 14), 1, -1, 60); assert.ok(s.x > x + 18, 'slid round the end');
  const i = moveEntity(Object.assign(s, { x, y: y + 2 }), 0, 0) || s; assert.ok(i.y - y >= 6);
});
test('people still find their way past trees', () => {
  let walked = 0;
  for (const t of trees) {
    const a = { kind: 'resident', r: 9.5, x: t.x - 1.5 * T, y: t.y, speed: 45 }, gx = t.x + 1.5 * T;
    if (tileAt(Math.floor(a.x / T), Math.floor(a.y / T)) === TREE || !walkPx(a.x, a.y) || !walkPx(gx, t.y) || tileAt(Math.floor(gx / T), Math.floor(t.y / T)) === TREE) continue;
    a.path = findPath(a.x, a.y, gx, t.y); let i = 0; while (a.path && i++ < 900) if (followPath(a, 1 / 30, 45)) break;
    assert.ok(Math.hypot(a.x - gx, a.y - t.y) < 20, 'reached the far side'); walked++;
  }
  assert.ok(walked > 5);
});

// The one rule every roof action keeps (src/roofs.js holds; review of the roofs branch, 2026-12-23): whatever she
// was doing, once it ends or is cut short she is on a sound, prop-clear stretch of roof, plainly in the air, or on
// open ground. Random roof play in the real district (its own roofs, props and map edge), at 30, 60 and 120 Hz, in
// bullet time and out of it, cut into by blows, the switch to Max and back, Control taking the reins and the Warden's
// grab, with the rule checked after every frame. The net under it all (src/player.js roofNet) must never be needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { G, step, keys, pressed, stand } from '../tools/cam/probe.mjs';
import { buildings } from '../src/world.js';
import { holds, roofSpot } from '../src/roofs.js';
import { roofNet } from '../src/player.js';
import { spawnKeeper } from '../src/agents.js';
import { mulberry } from '../src/util.js';

const MOVES = [['KeyW'], ['KeyS'], ['KeyA'], ['KeyD'], ['KeyW', 'KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyS', 'KeyD'], []];
const where = p => `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) roof ${p.roof} climb ${!!p.climb} leap ${p.dodge?.leap ? p.dodge.plan.kind : '-'} drop ${(p.dropT || 0).toFixed(2)} over ${!!p.overEdge}`;

// What the random play got up to, so a run that never reaches an edge cannot pass for one that did.
const seen = {};
const note = (k) => { seen[k] = (seen[k] || 0)+1; };
function episode(rnd, hz, slow, cut, tag) {
  // Somewhere sound on a random roof, facing anywhere.
  const b = buildings[Math.floor(rnd()*buildings.length)];
  const q = roofSpot(b, b.x+b.pw*(.15+.7*rnd()), b.y+b.ph*(.15+.7*rnd()));
  if (!q) return 0;
  G.filing = null; G.control = 'wren'; G.realm = 'sim'; G.fade = null; G.over = null;
  Object.assign(G.player, { climb: null, overEdge: null, dodge: null, dropT: 0, clear: null, stun: 0, auto: false });
  // Half the time square to the walls and leaning on W, so she spends a good while at the edges, pushing.
  const square = rnd() < .5, p = stand(q.x, q.y, square ? Math.floor(rnd()*4)*Math.PI/2 : rnd()*6.283, .1+rnd()*.5, true, 2);
  Object.assign(p, { auto: false, away: false, hidden: false, stun: 0, climb: null, overEdge: null, hp: 100, stamina: 100, focus: 100, ko: 0, edgePush: 0 });
  G.op.unlocked = true; G.op.down = 0;
  if (slow) { p.focusOn = true; G.slow = true; }
  const fixes = roofNet.fixes, dt = 1000/hz, n = Math.round(hz*5);
  let keeper = null, frames = 0;
  for (let i = 0; i < n; i++) {
    // Change what is held every so often: a direction, Shift, the walk, and a press of the leap now and then.
    if (rnd() < (square ? .5 : 6)/hz) {
      keys.clear();
      for (const k of square && rnd() < .7 ? ['KeyW'] : MOVES[Math.floor(rnd()*MOVES.length)]) keys.add(k);
      if (rnd() < (square ? .25 : .5)) keys.add('ShiftLeft');
      if (rnd() < (square ? .4 : .2)) keys.add('KeyC');
    }
    if (rnd() < (square ? .3 : 1.5)/hz) pressed.add('Space');
    if (slow && rnd() < .3/hz) pressed.add('KeyQ');
    // The cuts.
    const r = rnd();
    if (cut === 'hit' && r < 1.2/hz) { const a = rnd()*6.283; p.stun = .25; p.kx = Math.cos(a)*320; p.ky = Math.sin(a)*320; }
    if (cut === 'max' && r < .8/hz) pressed.add('Tab');
    if (cut === 'control' && r < .6/hz) { if (p.auto) keys.add('KeyW'); else pressed.add('KeyT'); }
    if (cut === 'warden' && !keeper && i === Math.floor(n/5)) {
      G.stage = 5; keeper = spawnKeeper();
      Object.assign(keeper, { x: p.x+60, y: p.y+60, spawnT: 0, hp: 65 });
      G.filing = { phase: 'reach', t: 7, now: true };
    }
    p.hp = 100; p.stamina = Math.max(p.stamina, 40);
    const was = { leap: p.dodge?.leap, climb: p.climb, over: p.overEdge, roof: p.roof, auto: p.auto, away: p.away, held: G.filing?.phase };
    step(dt); frames++;
    if (!was.leap && p.dodge?.leap) note('leap '+p.dodge.plan.kind);
    if (!was.climb && p.climb) note(p.climb.down ? 'climb down' : p.climb.caught ? 'catch' : 'climb up');
    if (!was.over && p.overEdge) note('step off');
    if (was.roof && !p.roof) note('off a roof');
    if (!was.auto && p.auto) note('control');
    if (!was.away && p.away) note('max');
    if (was.held !== 'held' && G.filing?.phase === 'held') note('grabbed');
    if (p.stun > 0 && was.roof) note('hit on a roof');
    const s = holds(p);
    assert.ok(s, `${tag}: frame ${i}, nowhere sound: ${where(p)}`);
    assert.equal(roofNet.fixes, fixes, `${tag}: frame ${i}, the net had to catch her: ${where(p)}`);
  }
  keys.clear(); pressed.clear();
  if (keeper) { keeper.alive = false; keeper.away = true; G.ents.splice(G.ents.indexOf(keeper), 1); G.registrar = null; G.filing = null; G.stage = 4; }
  if (G.control === 'tick') { pressed.add('Tab'); step(); }
  G.slow = false; p.focusOn = false; p.auto = false;
  return frames;
}

for (const cut of ['none', 'hit', 'max', 'control', 'warden']) {
  test(`random roof play keeps the rule every frame (cut: ${cut}), at 30, 60 and 120 Hz, live and in bullet time`, () => {
    const rnd = mulberry(cut.length*7919+11);
    let frames = 0;
    for (const hz of [30, 60, 120]) for (const slow of [false, true]) for (let e = 0; e < 3; e++)
      frames += episode(rnd, hz, slow, cut, `${cut} ${hz} Hz${slow ? ' slow' : ''} #${e}`);
    assert.ok(frames > 2000, 'it ran: ' + frames + ' frames');
  });
}
test('the random play reached every kind of roof action and every cut', () => {
  console.log(JSON.stringify(seen));
  for (const k of ['leap land', 'leap free', 'catch', 'climb down', 'step off', 'off a roof', 'control', 'max', 'hit on a roof'])
    assert.ok(seen[k] > 0, k+': '+JSON.stringify(seen));
});

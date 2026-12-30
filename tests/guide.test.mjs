// Batch C, guidance (2026-12-24): the first afternoon's help ladder (docs/story/lessons-design.md L1). A new player
// who has read nothing stands at her door: the objective names the action, help climbs (a nudge, Control's line, a
// gold "go here" marker, never green), a player who follows it finds each opening clue inside three minutes, and the
// objective moves on the moment a clue is found. Fails on the code before Batch C (no ladder, "try: the clock tower").
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, keys, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const { initStory, updateStory, tickFade, CLOCK_REACH } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const guide = await import(S + 'guide.js');
const F = await import(S + 'ui/field.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;

function frame(dt = 1 / 30) {
  G.t += dt;
  tickFade(dt);
  if (G.dialog) updateDialog();
  else { updatePlayer(dt); physics(p, dt); updateStory(dt); }
  endFrame();
}
const run = (secs, each) => { for (let t = 0; t < secs; t += 1 / 30) { if (each) each(); frame(); } };
const fresh = () => {
  G.stage = 0; G.clues.length = 0; G.dialog = null; G.fade = null; G.t = 1; G.thought = null; G.tallyLine = null; G.crackIn = 0;
  p.x = home.door.x; p.y = home.door.y + 6; p.auto = false; p.channel = null; p.coins = 10;
  for (const r of G.residents) r.met = false;
  keys.clear(); pressed.clear(); guide.resetGuide();
};

// A new player who follows the gold marker: holds the arrow keys along the street's path to it (2D: W is up).
function walkTo(target, within = 20, limit = 90) {
  let path = null, t = 0, k = 0, tick = 0;
  while (t < limit) {
    const to = typeof target === 'function' ? target() : target;
    if (Math.hypot(to.x - p.x, to.y - p.y) < within) break;
    if (!path || tick++ % 15 === 0) { path = world.findPath(p.x, p.y, to.x, to.y) || [to]; k = 0; }
    while (k < path.length - 1 && Math.hypot(path[k].x - p.x, path[k].y - p.y) < 12) k++;
    const w = path[k] || to, dx = w.x - p.x, dy = w.y - p.y;
    keys.clear();
    if (dx > 6) keys.add('KeyD'); else if (dx < -6) keys.add('KeyA');
    if (dy > 6) keys.add('KeyS'); else if (dy < -6) keys.add('KeyW');
    frame(); t += 1 / 30;
  }
  keys.clear(); frame();
  return t;
}
const press = code => { pressed.add(code); frame(); };
function closeTalk() { for (let i = 0; i < 12 && G.dialog; i++) { G.dialog.idx = (G.dialog.pages || []).length; G.dialog = null; frame(); } }
// Idle until the gold marker comes up; returns how long that took.
function idleToMark(limit = 200) { let t = 0; while (!G.guide?.mark && t < limit) { frame(); t += 1 / 30; } return t; }

test('the objective names the action, not just a place', () => {
  fresh(); frame();
  assert.match(G.objective, /^Something is off\s+0\/4\s+·\s+the clock tower: walk to its foot and press \{use\}$/);
  assert.doesNotMatch(G.objective, /try:/);
  for (const id of ['clock', 'father', 'hungry', 'echo', 'edge', 'hands', 'work', 'cloud']) assert.ok(guide.ACTION[id] && guide.ACTION[id].length < 60, id);
});

test('an idle new player: the ladder climbs quiet → a nudge → Control → a gold marker, and never green', () => {
  fresh(); frame();
  assert.equal(G.guide.rung, 0); assert.equal(G.guide.mark, null);
  run(guide.LADDER.nudge - 2); assert.equal(G.guide.rung, 0, 'quiet at first');
  run(3); assert.equal(G.guide.rung, 1); assert.match(G.thought.text, /clock/i, 'her own thought points at the clock');
  run(guide.LADDER.voice - guide.LADDER.nudge); assert.equal(G.guide.rung, 2); assert.match(G.tallyLine.text, /tower/i, 'Control says it out loud');
  assert.equal(G.guide.mark, null, 'no marker yet');
  run(guide.LADDER.mark - guide.LADDER.voice); assert.equal(G.guide.rung, 3);
  const m = G.guide.mark;
  assert.ok(m && m.lead === 'clock' && /CLOCK/.test(m.label), 'a marker on the clock');
  assert.ok(Math.hypot(m.x - world.plaza.tower.x, m.y - world.plaza.tower.y) < world.TOWER_HALF + 40, 'at the foot of the tower');
  // Drawn gold (the seam colour) on the screen's edge from her door, never the goal's green.
  const fills = [], strokes = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }) }, {
    get(o, k) { if (k in o) return o[k]; return () => {}; },
    set(o, k, v) { if (k === 'strokeStyle') strokes.push(v); if (k === 'fillStyle') fills.push(v); o[k] = v; return true; },
  });
  G.toScreen = (x, y) => ({ x: x - p.x + 500, y: y - p.y + 300, behind: false });
  F.field(c, 1000, 600, 1, { still: true, real: false, fg: '#fff' }, null);
  assert.ok(strokes.includes('#ffd27a'), 'gold');
  assert.ok(!strokes.includes(F.GOAL) && !fills.includes(F.GOAL), 'not green');
});

test('a new player who follows the help finds every opening clue inside three minutes, and the objective moves on', () => {
  fresh(); frame();
  const order = [];
  // 1. The clock: wait for the marker, walk to it, press E at the prompt.
  let spent = idleToMark();
  assert.ok(G.guide.mark?.lead === 'clock');
  spent += walkTo(() => G.guide.mark || p, 14);
  assert.equal(G.hint?.kind, 'clock', 'the prompt is up where the marker stood: ' + (G.hint && G.hint.text));
  press('KeyE');
  assert.ok(G.clues.includes('clock'), 'the clock clue'); order.push(['clock', spent]);
  assert.ok(G.clockLook > G.t, 'the camera looks up at the dial with her (QA C: the dial was off screen)');
  frame(); assert.notEqual(G.hint?.kind, 'clock', 'and the prompt goes once the clue is found (QA C shot 02)');
  assert.doesNotMatch(G.objective, /clock tower/, 'the objective moved on: ' + G.objective);
  assert.match(G.objective, /1\/4 .*your father/);
  assert.equal(G.guide.rung, 0, 'the ladder starts again'); assert.equal(G.guide.mark, null);
  // 2. Her father: wait for the marker, walk up to him, press E.
  spent = idleToMark(); assert.equal(G.guide.mark?.lead, 'father');
  spent += walkTo(() => G.guide.mark || p, 30);
  assert.equal(G.hint?.kind, 'resident'); assert.ok(G.hint.ref.kin, 'his name is the prompt');
  press('KeyE'); closeTalk();
  assert.ok(G.clues.includes('father')); order.push(['father', spent]);
  // 3. Eat: the café door.
  spent = idleToMark(); assert.equal(G.guide.mark?.lead, 'hungry');
  spent += walkTo(() => G.guide.mark || p, 10);
  assert.match(G.hint?.text || '', /Eat/); press('KeyE'); run(1.6);
  assert.ok(G.clues.includes('hungry'), 'ate'); order.push(['hungry', spent]);
  console.log("found:", order.map(([i, t]) => i + " " + t.toFixed(0) + "s").join(", "));
  for (const [id, t] of order) assert.ok(t < 180, `${id} found in ${t.toFixed(0)} s`);
  assert.ok(G.clues.length >= 3);
});

test('a lead nobody takes moves on to the next after a while (any four will do)', () => {
  fresh(); frame();
  assert.equal(G.guide.lead, 'clock');
  run(guide.LADDER.rotate + 1);
  assert.notEqual(G.guide.lead, 'clock', 'the clock stops being the only suggestion');
  assert.match(G.objective, /your father/);
});

test('the clock prompt reaches further, wins over a passer-by, and sits on the side she is on', () => {
  fresh(); G.guide.rung = 0; frame();
  assert.equal(CLOCK_REACH, 90);
  const t = world.plaza.tower;
  // North side, 130 px from the middle: in reach now (it was 116).
  p.x = t.x; p.y = t.y - 130; G.hint = null; frame();
  assert.equal(G.hint?.kind, 'clock');
  assert.ok(G.hint.y < t.y, 'the prompt is on her side of the tower');
  // Someone walking right past does not snatch it.
  const r = G.residents.find(x => !x.kin && !x.friend);
  const ox = r.x, oy = r.y; r.x = p.x + 30; r.y = p.y + 4; r.moving = true;
  frame(); assert.equal(G.hint?.kind, 'clock');
  r.x = ox; r.y = oy;
});

test('Control playing her pauses the ladder; finding anything resets it', () => {
  fresh(); frame();
  p.auto = true; p.autoLock = 999;
  run(guide.LADDER.mark + 5);
  assert.equal(G.guide.rung, 0, 'no help climbs while Control has her hands');
  p.auto = false; p.autoLock = 0;
  run(guide.LADDER.voice + 1); assert.equal(G.guide.rung, 2);
  G.on.clue('echo'); frame();
  assert.equal(G.guide.rung, 0); assert.equal(G.guide.idle < 1, true);
});

test('review fixes: once the clock is read its prompt is ordinary; no help climbs while talking or after four', () => {
  fresh(); frame();
  const t = world.plaza.tower;
  G.clues.push('clock'); G.guide.found = 1;
  p.x = t.x; p.y = t.y - 130; G.hint = null; frame();
  assert.notEqual(G.hint?.kind, 'clock', 'read already: the long reach is gone');
  const r = G.residents.find(x => !x.kin && !x.friend), ox = r.x, oy = r.y;
  p.y = t.y - 100; r.x = p.x + 20; r.y = p.y; r.moving = false; G.hint = null; frame();
  assert.equal(G.hint?.kind, 'resident', 'and a person beside her wins over it');
  r.x = ox; r.y = oy;
  // Talking: the ladder waits (updateStory is not run while a conversation is up; the guard holds if it ever is).
  fresh(); frame(); G.dialog = { pages: ['x'], idx: 0 }; for (let i = 0; i < 30 * 70; i++) { G.t += 1 / 30; updateStory(1 / 30); }
  assert.equal(G.guide.rung, 0, 'not while talking'); G.dialog = null;
  fresh(); frame(); G.clues.push('clock', 'father', 'hungry', 'echo'); G.crackIn = 999; run(70);
  assert.equal(G.guide.mark, null, 'four found: nothing more to point at');
  assert.equal(guide.ACTION.hands, 'let Control play ({tally}), then move');
});

// Argus's own hacks (src/hacks.js): the balance table, when the story hands each one over, what each one costs and
// how long it cools, what trace does, each hack's effect on the street, how Lethe's cameras and Shades react, and the
// street feed he fires them from (keys, pad and touch).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame, useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, switchControl, watchOverHer, updateStory } = await import(S + 'story.js');
const { initHall, hall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const M = await import(S + 'mind/index.js');
const W = await import(S + 'weft_host.js');
const D = await import(S + 'deep.js');
const TR = await import(S + 'traffic.js');
const H = await import(S + 'hacks.js');
const arc = await import(S + 'arc.js');
const { context } = await import(S + 'pad.js');
const { PROMPTS } = await import(S + 'prompts.js');
const SWI = await import(S + 'switching.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01);
const p = G.player;
const open = (x, y) => world.walkPx(x - 10, y - 10) && world.walkPx(x + 10, y - 10) && world.walkPx(x - 10, y + 10) && world.walkPx(x + 10, y + 10);

function reset() {
  G.stage = 4; G.act = 1; G.realm = 'sim'; G.control = 'wren'; G.watch = null; G.scramble = 0; G.stand = null; G.dialog = null; G.registrar = null;
  G.op.unlocked = true; G.op.down = 0; G.op.slack = 100; G.op.slackMax = 100; G.op.owed = 0;
  G.swapCd = 0; G.swapHeat = 0; G.heatHold = 0;               // src/switching.js: no wait left from the last test
  D.deep.trace = 0; D.deep.shut = 0;
  G.heat.clear(); M.forgetAll(); G.heatAt = null;
  for (const u of G.ushers) { if (u.host) u.host.away = false; u.alive = false; }
  G.ushers = []; G.ents = G.ents.filter(e => e.alive && e.kind !== 'registrar');
  G.arc.runs = 0;
  Object.assign(p, { away: false, hidden: false, roof: false, ko: 0, hp: p.maxHp, slipT: 0 });
  H.initHacks();
  for (const r of G.residents) { r.away = false; r.x = 40; r.y = 40; r.act = { type: 'idle', t: 99 }; }
}
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { G.t += 1 / 30; G.wt += 1 / 30; if (each) each(i); H.updateHacks(1 / 30); } };
const press = code => { pressed.add(code); H.updateHacks(1 / 30); endFrame(); };
const guard = (x, y) => { const u = ag.spawnGuard(p, { at: { x, y }, quiet: true }); u.x = x; u.y = y; u.spawnT = 0; return u; };
// Iris on open ground near a target, a fair way off it.
function near(tg, d = 120) {
  for (let a = 0; a < 6.28; a += 0.2) { const x = tg.x + Math.cos(a) * d, y = tg.y + Math.sin(a) * d; if (open(x, y)) { p.x = x; p.y = y; return; } }
  throw new Error('nowhere to stand near ' + tg.id);
}

test('the balance table: every hack has its numbers, inside the agreed ranges', () => {
  // Round 3 half 2 added a fourth: Max changes one of Control's notices (src/civic.js). It lasts until the next
  // trouble rather than for a time, so its 'lasts' is 0.
  // The escort branch added two more, once Iris has met Max: a mask for someone she woke, and a door near them out.
  assert.deepEqual(H.ORDER, ['cam', 'door', 'traffic', 'notice', 'mask', 'exit']);
  for (const id of H.ORDER) {
    const h = H.HACKS[id];
    for (const k of ['cost', 'trace', 'cool', 'up', 'lasts']) assert(Number.isFinite(h[k]) && (h[k] > 0 || (id === 'notice' && k === 'lasts')), id + '.' + k);
    const slow = id === 'mask' ? 45 : 20;          // the mask cools for 45 s, so it cannot be kept up
    assert(h.cool >= 6 && h.cool <= slow, id + ' cools in 6 to ' + slow + ' s');
    assert(h.up >= 0.5 && h.up <= 1.5, id + ' uploads in 0.5 to 1.5 s');
    assert(h.cost >= 15 && h.cost <= 60, id + ' costs a real slice of slack, never most of it');
    assert(typeof h.from === 'string' && h.from.length);
  }
  // Bigger effect, bigger price: cost and trace rise together down the list.
  assert(H.HACKS.cam.cost < H.HACKS.door.cost && H.HACKS.door.cost < H.HACKS.traffic.cost);
  assert(H.HACKS.cam.trace < H.HACKS.door.trace && H.HACKS.door.trace < H.HACKS.traffic.trace);
  // Spam is impossible: three of the dearest back to back cannot be paid from a full pool.
  assert(H.HACKS.traffic.cost * 3 > G.op.slackMax);
});

test('the street has cameras, doors and junctions to work', () => {
  reset();
  assert(H.CAMS.length >= 8, 'a camera on most inner junctions');
  assert(H.DOORS.length >= 20, 'most buildings can be opened');
  assert(H.JUNCS.length >= 20);
  for (const c of H.CAMS) assert(world.walkPx(c.x, c.y), 'cameras stand on the pavement');
  for (const d of H.DOORS) assert(world.walkPx(d.front.x, d.front.y) && world.walkPx(d.far.x, d.far.y), 'both doors open onto the street');
});

test('gating: cameras when Max comes on, doors and traffic with the first rescue (or as older saves had them), in the list\'s order', () => {
  reset();
  G.stage = 3; assert(!H.ORDER.some(H.unlocked), 'nothing before Max');
  G.stage = 4; G.act = 1;
  assert(H.unlocked('cam') && !H.unlocked('door') && !H.unlocked('traffic'));
  G.arc.runs = 1; assert(H.unlocked('door'), 'the first seam brings doors'); G.arc.runs = 0;
  G.act = 2; assert(H.unlocked('door') && !H.unlocked('traffic'));
  G.act = 3; assert(H.unlocked('traffic'));
  // Batch H: the first rescue brings 2 and 3, before the Max meeting can bring 4 to 6.
  G.act = 1; const fr = G.freed; G.freed = [{ id: 'r1' }];
  assert(H.unlocked('door') && H.unlocked('traffic')); G.freed = fr; G.act = 3;
  // #16: not before Iris has met Max (the scene that introduces him), however far into stage 4 she is.
  G.story = { ...(G.story || {}), metArgus: false };
  assert(!H.unlocked('notice'), 'not before the Max meeting');
  G.story.metArgus = true;
  assert(H.unlocked('notice'), 'notices while Control runs the City, once Max is met');
  G.act = 1; G.stage = 5; assert(['cam', 'door', 'traffic'].every(H.unlocked), 'all of them against the Warden');
  assert(!H.unlocked('notice'), 'but the City is frozen under the Warden: no notice to change');
  G.stage = 4; G.op.unlocked = false; assert(!H.unlocked('cam'), 'not before Max is on the line');
  // The street is told when a new one comes.
  // (Batch H: one short line each, NEWS_GAP seconds apart: "New: {ask2} Open door".)
  reset(); G.act = 2; const n = G.feed.length; H.updateHacks(0.01); G.t += H.NEWS_GAP; H.updateHacks(0.01);
  assert(G.feed.slice(0, G.feed.length - n + 2).some(f => f.text === 'New: {ask2} Open door'));
  assert.equal(H.refusal('traffic', H.JUNCS[0]).startsWith('not yet'), true);
});

test('a hack costs slack at once, takes after its upload, cools, and raises trace', () => {
  reset();
  const c = H.CAMS[0]; near(c);
  assert.equal(H.fire('cam', c), null);
  assert.equal(G.op.slack, 100 - H.HACKS.cam.cost, 'slack goes when the upload starts');
  assert.equal(c.frozen, 0, 'nothing yet');
  assert.equal(H.refusal('door', H.DOORS[0]), 'not yet: ' + H.HACKS.door.from);
  run(H.HACKS.cam.up + 0.1);
  assert(c.frozen > H.HACKS.cam.lasts - 1, 'looped once the upload lands');
  assert(G.hacks.cool.cam > H.HACKS.cam.cool - 1, 'and the cooldown starts');
  assert(Math.abs(D.deep.trace - H.HACKS.cam.trace) < 1, 'trace rose by its price');
  const c2 = H.CAMS.find(o => o !== c && H.inReach(o)) || H.CAMS[1]; near(c2);
  assert(/^cooling/.test(H.refusal('cam', c2)), 'cooling refuses');
  G.hacks.cool.cam = 0; G.op.slack = 5;
  assert(/^needs/.test(H.refusal('cam', c2)), 'dry refuses');
  G.op.slack = 100; p.x = c2.x + H.HK.reach + 200; p.y = c2.y;
  assert.equal(H.refusal('cam', c2), 'out of reach');
  near(c2); D.deep.shut = 10; assert(/^line cut/.test(H.refusal('cam', c2)), 'a cut line refuses'); D.deep.shut = 0;
  G.op.down = 5; assert(/down/.test(H.refusal('cam', c2)));
});

test('cameras report Iris to Control; a looped one, or Max\'s static, sees nothing', () => {
  reset();
  // A camera and a spot in front of it it can see.
  let c = null, at = null;
  for (const cm of H.CAMS) {
    for (let d = 80; d < 240 && !at; d += 20) { const x = cm.x + Math.cos(cm.aim) * d, y = cm.y + Math.sin(cm.aim) * d; if (open(x, y) && world.lineClear(cm, { x, y })) at = { x, y }; }
    if (at) { c = cm; break; }
  }
  assert(c, 'some camera has a clear view');
  const hold = () => { c.look = c.aim; };
  p.x = at.x; p.y = at.y; c.ph = 0; G.heat.set('player', 5);     // Lethe is already a little interested
  // Keep the sweep pointing at her: freeze the clock it sweeps by.
  const wt = G.wt;
  run(1.2, () => { G.wt = wt; hold(); });
  const k = M.known('player');
  assert(k && k.by === c.id && k.exact, 'Control knows where she is, from that camera');
  assert((G.heat.get('player') || 0) >= H.HK.camHeat, 'and its interest climbs');
  assert.equal(H.camEye(p), c, 'the count would see her too');
  // Looped. (reset builds the street's things afresh: find the same camera again.)
  const id = c.id;
  reset(); c = H.CAMS.find(x => x.id === id); c.frozen = 10; p.x = at.x; p.y = at.y;
  run(1.2, () => { G.wt = wt; hold(); });
  assert(!M.known('player'), 'a looped camera reports nothing');
  assert.equal(H.camEye(p), null);
  // Nobody looking for her yet: it files her, and starts nothing.
  reset(); c = H.CAMS.find(x => x.id === id); p.x = at.x; p.y = at.y;
  run(1.2, () => { G.wt = wt; hold(); });
  assert(M.known('player') && !(G.heat.get('player') > 0), 'filed, but no hunt from a camera alone');
    // Static.
  reset(); c = H.CAMS.find(x => x.id === id); G.scramble = 5; p.x = at.x; p.y = at.y;
  run(1.2, () => { G.wt = wt; hold(); });
  assert(!M.known('player'), 'nor does one through static');
  // On a roof, out of its close range: nobody looks up.
  reset(); c = H.CAMS.find(x => x.id === id); p.x = at.x; p.y = at.y; p.roof = true;
  if (Math.hypot(p.x - c.x, p.y - c.y) > 140) assert(!H.camSees(c, p));
});

test('the count counts with Control\'s cameras', () => {
  reset();
  const c = H.CAMS[0];
  c.look = Math.atan2(p.y - c.y, p.x - c.x);
  const can = H.camSees(c, p);
  // Whatever the layout, camEye agrees with camSees, and a loop takes the camera out of the count.
  assert.equal(!!H.camEye(p), H.CAMS.some(x => H.camSees(x, p)));
  if (can) { c.frozen = 5; assert(!H.CAMS.some(x => H.camSees(x, p)) || H.camEye(p) !== c); }
});

test('open door: Iris steps in one door and out of the far one; it shuts on its clock', () => {
  reset(); G.act = 2;
  const d = H.DOORS.find(x => open(x.front.x, x.front.y + 6) && open(x.far.x, x.far.y));
  p.x = d.front.x; p.y = d.front.y + 4;
  assert.equal(H.slip(), false, 'a shut door goes nowhere');
  assert.equal(H.fire('door', d), null);
  run(H.HACKS.door.up + 0.1);
  assert(d.open > H.HACKS.door.lasts - 1, 'the building is open');
  assert(H.doorAt(p) && H.doorAt(p).door === d);
  const u = guard(d.front.x + 60, d.front.y + 30); u.hunt.seenT = M.MIND.now;
  assert(H.slip(), 'she slips through');
  assert(Math.hypot(p.x - d.far.x, p.y - d.far.y) < 20, 'and comes out of the far door');
  assert(!world.lineClear(u, p) || Math.hypot(u.x - p.x, u.y - p.y) > 120, 'the building is between her and the Watcher');
  assert.equal(H.slip(), false, 'not straight back through');
  run(H.HACKS.door.lasts + 1);
  assert.equal(d.open, 0, 'it shuts');
  p.slipT = 0; assert.equal(H.doorAt(p), null);
});

test('stop traffic: the cars stop dead, more are written into the crossing, and Watchers wade', () => {
  reset(); G.act = 3; G.is3d = true;
  TR.initTraffic();
  const j = H.JUNCS.find(x => x.x > 600 && x.y > 400 && x.x < world.PW - 600);
  // A car rolling toward it, close enough to be caught.
  const c0 = TR.cars[0]; Object.assign(c0, { dx: 1, dy: 0, x: j.x - 100, y: j.y + 0.75 * world.T, v: 150, held: 0 });
  near(j, 140);
  assert.equal(H.fire('traffic', j), null);
  run(H.HACKS.traffic.up + 0.1, () => TR.updateTraffic(1 / 30));
  const jam = G.hacks.jams[0];
  assert(jam && jam.at === j, 'the junction is jammed');
  assert(jam.cars.length >= 2, 'cars are held, and written in');
  assert(jam.cars.includes(c0), 'the car on its way in is stopped');
  const was = jam.cars.map(c => [c.x, c.y]);
  run(3, () => TR.updateTraffic(1 / 30));
  jam.cars.forEach((c, i) => assert(Math.hypot(c.x - was[i][0], c.y - was[i][1]) < 2, 'a jammed car does not move'));
  // Shades in the box climb through it at a crawl; Iris and anyone outside are not slowed.
  const u = guard(j.x, j.y), v = guard(j.x + 600, j.y);
  assert.equal(H.jamPace(u), H.HK.jamPace);
  assert.equal(H.jamPace(v), 1);
  assert.equal(H.jamPace(p), 1);
  // Only their legs (owner, 2026-12-20: closer to the Matrix): the update sees half the speed and the whole frame.
  u.speed = 100; let seen = null;
  H.inJam(u, (e, dt) => { seen = [e.speed, dt]; }, 1 / 60);
  assert.deepEqual(seen, [100 * H.HK.jamPace, 1 / 60]);
  assert.equal(u.speed, 100, 'and the pace is given back');
  assert.equal(H.refusal('traffic', j) !== null, true, 'one jam at a time on a junction');
  run(H.HACKS.traffic.lasts, () => TR.updateTraffic(1 / 30));
  assert.equal(G.hacks.jams.length, 0, 'the jam clears');
  p.x = j.x + 900;
  run(8, () => TR.updateTraffic(1 / 30));
  assert(jam.cars.some((c, i) => Math.hypot(c.x - was[i][0], c.y - was[i][1]) > 20), 'and the traffic drives on');
  G.is3d = false; TR.cars.length = 0;
});

test('a Watcher watching the upload makes it louder and sends Control to look; one standing on it bounces it', () => {
  reset();
  let c = H.CAMS[0]; near(c, 200);
  // Watching from a clear line.
  let spot = null;
  for (let a = 0; a < 6.28 && !spot; a += 0.3) { const x = c.x + Math.cos(a) * 150, y = c.y + Math.sin(a) * 150; if (open(x, y) && world.lineClear({ x, y }, c)) spot = { x, y }; }
  const u = guard(spot.x, spot.y);
  H.fire('cam', c); run(H.HACKS.cam.up + 0.1);
  assert(Math.abs(D.deep.trace - (H.HACKS.cam.trace + H.HK.noticed)) < 1, 'noticed: more trace');
  const k = M.known('player');
  assert(k && Math.hypot(k.x - c.x, k.y - c.y) < 1 && !k.exact, 'Control is pointed at the camera, not at her');
  // Standing on it.
  reset(); c = H.CAMS[0]; near(c, 200);
  const v = guard(c.x + 10, c.y);
  H.fire('cam', c); run(H.HACKS.cam.up + 0.1);
  assert.equal(c.frozen, 0, 'the upload bounced');
  assert.equal(G.op.slack, 100 - H.HACKS.cam.cost / 2, 'half the slack came back');
  assert.equal(D.deep.trace, 0, 'and it made no noise');
  void u; void v;
});

test('hot trace turns Control to the street and speeds the Warden; full trace cuts the line and sends Watchers', () => {
  reset();
  let c = H.CAMS[0]; near(c);
  D.deep.trace = H.HK.hot - 5;
  const K = ag.spawnKeeper(); K.spawnT = 0;
  H.fire('cam', c); run(H.HACKS.cam.up + 0.1);
  assert(D.deep.trace >= H.HK.hot);
  assert((G.heat.get('player') || 0) >= H.HK.hotHeat, 'heat lands on her');
  assert(G.heatAt && Math.hypot(G.heatAt.x - c.x, G.heatAt.y - c.y) < 260, 'placed round the hack, not on her');
  assert(K.surge > 0 && K.surgeK > 1, 'the Warden comes on faster');
  // Full.
  reset(); c = H.CAMS[0]; near(c);
  D.deep.trace = 97;
  H.fire('cam', c); run(H.HACKS.cam.up + 0.1);
  assert(D.deep.shut > 0, 'the line is cut');
  assert.equal(G.op.owed, 2, 'and Watchers are owed to Iris (the walls\' own consequence)');
  assert(/^line cut/.test(H.refusal('cam', H.CAMS[1])), 'no hacks while it is cut');
  G.registrar = null; K.alive = false;
});

test('the street feed: Tab at the desk opens it; keys pick and fire; F stands him up; Tab goes back to Iris', () => {
  reset(); G.act = 3; useDevice('keys');
  G.op.x = hall.console.x + 20; G.op.y = hall.console.y + 20; hall.grace = 99;
  for (const e of G.ents) if (e.kind === 'usher') e.alive = false;
  near(H.CAMS[0]);
  switchControl();
  assert.equal(G.control, 'tick'); assert(G.watch, 'on the feed');
  assert.equal(context(), 'feed');
  const c = H.nearest(G.watch.x, G.watch.y, 'cam');
  assert(c, 'a camera in reach');
  press('Digit1');
  assert(G.hacks.up && G.hacks.up.id === 'cam', '1 fires the camera hack on the nearest camera');
  run(1);
  assert(c.frozen > 0);
  // The cursor and the lit target.
  const t = H.targetsInReach().find(x => x.kind === 'door');
  G.watch.x = t.x; G.watch.y = t.y; H.updateHacks(0.01);
  assert.equal(G.watch.sel, t, 'the cursor lights the nearest target');
  press('Space'); assert(G.hacks.up && G.hacks.up.id === 'door', 'Space fires the lit target\'s own hack'); run(1.2);
  assert(t.open > 0);
  // F stands him up (src/switching.js), once he and Iris have met.
  G.t += 0.1; (G.story ??= {}).metArgus = true;
  pressed.add('KeyF'); SWI.updateSwitching(1 / 30, () => {}); endFrame(); assert.equal(G.watch, null, 'F stands him up');
  G.story.metArgus = false;
  switchControl(); assert.equal(G.control, 'wren');
  // Back as Argus (after the moment before he can be played again): a Drone on him breaks the upload.
  G.swapCd = 0; switchControl(); assert(G.watch); G.hacks.cool.cam = 0;
  G.op.slack = 100; G.hacks.cool.traffic = 0;
  const c2 = H.nearest(p.x, p.y, 'traffic');
  assert.equal(H.fire('traffic', c2), null); hall.seen = 0.8; H.updateHacks(0.05); assert.equal(G.hacks.up, null, 'a Drone on Max breaks the upload'); hall.seen = 0;
  switchControl(); assert.equal(G.watch, null, 'going back to Iris closes the feed');
});

test('Max can help in a set piece: the count and the seam go on while he plays, she stays seen, and he pulls her back when one is on her', () => {
  for (const kind of ['run', 'count']) {
    reset(); G.act = 3; hall.grace = 99; G.beat = null;
    for (const e of G.ents) if (e.kind === 'usher') e.alive = false;
    near(H.CAMS[0], 200);
    assert.equal(arc.startBeat(kind).kind, kind);
    for (const u of G.ushers) u.alive = false; G.ushers = []; G.ents = G.ents.filter(e => e.alive);
    switchControl();
    assert.equal(G.control, 'tick', kind + ': Max takes over');
    assert.equal(p.hidden, false, kind + ': a doorway does not hide her from the set piece');
    const left = G.beat.left ?? (24 - G.beat.t);
    // Through the story's own frame (in the Hall it returns early: the set piece must still be run).
    for (let i = 0; i < 60; i++) { G.t += 1 / 30; updateStory(1 / 30); }
    assert.equal(G.control, 'tick');
    assert(G.beat && G.beat.kind === kind, kind + ': it goes on while Max plays');
    assert((G.beat.left ?? (24 - G.beat.t)) < left - 1.5, kind + ': and its clock keeps running');
    // A Shade out on the street keeps after her: she is left standing there, not gone.
    const far = guard(p.x + 400, p.y); far.target = p;
    for (let i = 0; i < 10; i++) ag.updateGuard(far, 1 / 30);
    assert(!far.leaving, kind + ': a Watcher does not give up on her because Max is playing');
    far.alive = false;
    // One of them reaches her body: Argus pulls you straight back.
    const u = guard(p.x + 60, p.y); updateStory(1 / 30);
    assert.equal(G.control, 'wren', kind + ': pulled back to Iris'); assert.equal(p.away, false);
    assert(G.feed.some(f => /pulls you back/.test(f.text)));
    u.alive = false;
  }
  // From further off: a gun raised at her, or a hit that has already landed, pulls you back just the same.
  for (const how of ['aim', 'hurt', 'ko']) {
    reset(); G.act = 3; hall.grace = 99; G.beat = null; near(H.CAMS[0], 200);
    arc.startBeat('count'); for (const u of G.ushers) u.alive = false; G.ushers = []; G.ents = G.ents.filter(e => e.alive);
    switchControl(); assert.equal(G.control, 'tick');
    let g = null;
    if (how === 'aim') { g = guard(p.x + 400, p.y); g.target = p; g.aimT = 0.6; }
    if (how === 'hurt') p.hp -= 9;
    if (how === 'ko') p.ko = 2.4;
    updateStory(1 / 30);
    assert.equal(G.control, 'wren', how + ': pulled back to Iris');
    if (g) g.alive = false; p.ko = 0; p.hp = p.maxHp;
  }
  // Outside a set piece, ducking into a doorway still hides her, as before.
  reset(); G.act = 3; hall.grace = 99; G.beat = null; near(H.CAMS[0], 200);
  switchControl(); assert.equal(G.control, 'tick'); assert.equal(p.hidden, true); assert(!p.present);
  switchControl(); assert.equal(G.control, 'wren');
});

test('every device has its words for the feed, and the pad and the touch screen have a page for it', async () => {
  const { layout, pad } = await import(S + 'touch.js');
  reset(); G.act = 3; G.control = 'tick'; G.realm = 'real'; G.watch = { x: p.x, y: p.y, camX: p.x, camY: p.y, sel: null, zoom: 1, t0: 0 };
  assert.equal(context(), 'feed');
  pad.w = 844; pad.h = 390; layout('feed', true);
  const ids = pad.buttons.map(b => b.id);
  for (const id of ['hack1', 'hack2', 'hack3', 'leave', 'swap']) assert(ids.includes(id), id);
  const h1 = pad.buttons.find(b => b.id === 'hack1');
  assert.equal(h1.code, 'Digit1'); assert.equal(h1.cost, H.HACKS.cam.cost);
  G.watch.sel = H.CAMS[0]; layout('feed', true);
  assert(pad.buttons.find(b => b.id === 'hack1').urgent && pad.buttons.find(b => b.id === 'hack2').dim, 'the hack that fits the pick is lit, the others stand back');
  G.watch = null; G.control = 'wren'; G.realm = 'sim';
  for (const k of ['watch', 'pan', 'hackgo', 'hacks', 'hack1', 'hack2', 'hack3', 'hackcycle', 'feedleave']) {
    assert(PROMPTS[k] && PROMPTS[k].length === 3, k);
  }
});

test('the field notes carry the hacks, with their real numbers', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/ui/reference.js', import.meta.url), 'utf8');
  // (The hack list, 2026-12-24: every one of the six is a row named and numbered from the table itself.)
  assert(/up\(poss\(Nm\.max\)\)\} HACKS/.test(src) && /One list/.test(src));
  for (const id of ['cam', 'door', 'traffic', 'notice', 'mask', 'exit']) assert(src.includes(`row('${id}'`), id);
  assert(/\{ask\$\{H\[id\]\.n\}\}/.test(src) && /up\(H\[id\]\.label\)/.test(src), 'the number and the name come from the table');
  assert(/H\.cam\.lasts/.test(src), 'the notes read the table, not copies of it');
});

// Fixes from the independent review of the integrated story: Charon's Hall speech cannot be skipped by a Drone, Adrian
// is never disconnected or lost, a pushed hand stays pushed across a Continue, a silent line stays silent, Adrian stands
// by the cabinet, "Talk to Argus" is not offered while he is down; the climax's key lines are large centred subtitles;
// the gap's gold outlines are clean edges for everything around her, not every triangle of half the street.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, hooks } = await import(S + 'combat.js');
const { initStory, updateStory, tickFade, resumeStory } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall, updateHall, hall, enterHall, adrianStand } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const { voice } = await import(S + 'climax.js');
const { cinema, messages } = await import(S + 'ui/notices.js');
const { ruleLines, PROPS } = await import(S + 'rules.js');
const L = await import(S + 'script/climax.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;
const adrian = () => G.residents.find(r => r.kin) || [...G.byId.values()].find(r => r.kin && r.kind === 'resident');

function frame(dt = 1 / 30) {
  G.t += dt;
  if (!G.over) tickFade(dt);
  if (G.over) { /* the end screen */ }
  else if (G.dialog) updateDialog();
  else {
    if (G.realm === 'sim') { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
    updateStory(dt);
    G.residents = G.residents.filter(r => r.alive); G.ents = G.ents.filter(e => e.alive);
  }
  endFrame();
}
// Iris in the Hall, at step 2, with one Drone parked a little way off and looking straight at her.
function inHall(stage = 2) {
  G.stage = stage; G.realm = 'real'; G.control = 'wren'; p.away = true; G.dialog = null; G.fade = null; G.over = null;
  enterHall(); hall.grace = 0; hall.daze = 0;
  const m = hall.me, w = hall.wardens[0];
  Object.assign(w, { x: m.x - 90, y: m.y, facing: 0, path: [[m.x + 400, m.y], [m.x + 400, m.y]], i: 0, speed: 0.001 });
}

test('a Drone that catches her before Charon has spoken walks her back to her cot: the speech can never be skipped', () => {
  G.story.toldHall = false;
  inHall(2);
  hall.me.x += 120;                                           // out of bed
  hall.wardens[0].x = hall.me.x - 90; hall.wardens[0].y = hall.me.y;
  for (let i = 0; i < 90 && hall.seen < 0.95; i++) frame();
  for (let i = 0; i < 10; i++) frame();
  assert.equal(G.stage, 2, 'still step 2'); assert.equal(G.realm, 'real', 'still in the Hall');
  assert.ok(Math.hypot(hall.me.x - hall.myCot.x - 36, hall.me.y - hall.myCot.y) < 1, 'back beside her cot');
  assert.ok(G.feed.some(f => /walked you back to your cot/.test(f.text)));
  // Anything else that would put her back under at this point is turned the same way.
  G.on.takenBack('x'); assert.equal(G.stage, 2); assert.equal(G.realm, 'real');
  // Once Charon has spoken, a catch sends her back in as before (the lesson, step 3).
  G.story.toldHall = true;
  inHall(2);
  for (let i = 0; i < 90 && G.stage === 2; i++) frame();
  assert.equal(G.stage, 3); assert.equal(G.realm, 'sim');
  G.dialog = null;
});

test('Adrian is never disconnected: blows leave him dazed at every step, and step 6 puts a missing Adrian back in his chair', () => {
  G.realm = 'sim'; p.away = false;
  for (const stage of [0, 2, 4, 6]) {
    G.stage = stage;
    const a = adrian(); a.hp = 0; a.dying = 0;
    hooks.onHit(p, a);
    assert.ok(a.alive && !a.dying && a.hp > 0 && a.stun > 0, `step ${stage}: dazed, not disconnected`);
    assert.ok(!(G.story.silent || []).includes('Adrian'));
  }
  // However he went missing, step 6 never takes it for him walking out, and he is back at his table.
  G.stage = 6; G.won = false; G.dialog = null; G.freed = G.freed.filter(r => !r.kin);
  const a = adrian(); a.alive = false;
  G.residents = G.residents.filter(r => r !== a); G.ents = G.ents.filter(e => e !== a);
  frame();
  assert.equal(G.won, false, 'not won');
  assert.ok(G.residents.includes(a) && a.alive && !a.out, 'back on the street');
  assert.ok(Math.hypot(a.x - a.seat.x, a.y - a.seat.y) < 1, 'in his own chair');
  G.on.cabinet(); assert.equal(G.dialog, null, 'the cabinet waits for him');
});

test('Continue after pushing the hand: she wakes in the Hall, and the choice is never offered again', () => {
  G.stage = 1; G.dreamed = true; G.realm = 'sim'; p.away = false; G.dialog = null; G.fade = null;
  G.story = {}; G.story.pushed = true;
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  assert.equal(snap.stage, 1);
  resumeStory(snap);
  assert.equal(G.stage, 2, 'the push stands: step 2'); assert.equal(G.realm, 'real', 'on her cot in the Hall');
  assert.ok(G.story.pushed && G.dreamed);
  // And at the tower, a pushed hand is not offered again: Charon simply brings her out.
  G.stage = 1; G.realm = 'sim'; p.away = false; G.dialog = null; G.fade = null;
  G.hint = { kind: 'oda', ref: G.oda, x: G.oda.x, y: G.oda.y, text: '' };
  G.on.interact();
  assert.ok(!(G.dialog && G.dialog.options), 'no choice'); assert.ok(G.fade && G.fade.to === 'real', 'out she goes');
  G.fade = null;
});

test('a line that went silent stays silent after Continue (the rebuilt street does not bring them back)', () => {
  G.stage = 4; G.realm = 'sim'; p.away = false; G.story = {}; G.dialog = null; G.fade = null;
  const r = G.residents.find(x => !x.kin && !x.authored && !x.friend && !x.bot && x.alive);
  r.hp = 0; hooks.onHit(p, r);
  assert.deepEqual(G.story.silent, [r.name]); assert.deepEqual(G.story.silentIds, [r.id]);
  const snap = clean(JSON.parse(JSON.stringify(capture())));
  // A fresh street: everyone is rebuilt alive, as a reload does.
  Object.assign(r, { alive: true, dying: 0, hp: r.maxHp });
  if (!G.residents.includes(r)) G.residents.push(r);
  if (!G.ents.includes(r)) G.ents.push(r);
  resumeStory(snap);
  assert.deepEqual(G.story.silent, [r.name]);
  assert.ok(!r.alive && !G.residents.includes(r) && !G.ents.includes(r), 'still disconnected, off the street');
  const cot = hall.cots.find(c => c.res === r);
  if (cot) { G.realm = 'real'; G.control = 'wren'; hall.me.x = cot.x; hall.me.y = cot.y + 30; updateHall(0); assert.match(G.hint.text, /line is silent/); G.realm = 'sim'; }
});

test('at the cabinet Adrian stands by it, beside her, not at the lamp', () => {
  const a = adrian();
  G.stage = 5; assert.equal(adrianStand(), null);
  G.stage = 6; if (!G.freed.includes(a)) G.freed.push(a);
  const at = adrianStand();
  assert.ok(at && at.r === a);
  assert.ok(Math.hypot(at.x - hall.cabinet.x, at.y - hall.cabinet.y) < 130, 'by the cabinet');
  assert.match(L.CABINET_SUB, /Adrian stands beside you/);
  G.freed = G.freed.filter(r => r !== a);
});

test('"Talk to Argus" is not offered while a Drone has him down: the prompt says how long instead', () => {
  G.stage = 4; G.realm = 'real'; G.control = 'wren'; G.dialog = null; G.story.metArgus = false;
  const someone = G.residents.find(x => x.authored === 'cass'); if (!G.freed.includes(someone)) G.freed.push(someone);
  G.op.unlocked = true; G.op.down = 30;
  hall.me.x = hall.console.x + 10; hall.me.y = hall.console.y + 20; hall.wardens.forEach(w => { w.x = 1400; w.y = 900; });
  updateHall(0);
  assert.equal(G.hint.kind, 'argusDown'); assert.match(G.hint.text, /Argus is down for 30s/); assert.doesNotMatch(G.hint.text, /^E /);
  pressed.add('KeyE'); updateHall(0); endFrame();
  assert.equal(G.dialog, null, 'nothing to talk to');
  G.op.down = 0; updateHall(0); assert.equal(G.hint.kind, 'argus'); assert.match(G.hint.text, /E {2}Talk to Argus/);
  G.freed = G.freed.filter(r => r !== someone); G.realm = 'sim';
});

// A canvas that only records what is written on it, and where.
function canvas() {
  const out = [];
  let size = 10;
  const c = {
    out, font: '', textAlign: 'left', globalAlpha: 1, letterSpacing: '0px', lineWidth: 1, lineJoin: '', strokeStyle: '', fillStyle: '',
    measureText: s => ({ width: String(s).length * size * 0.52 }),
    fillText(s, x, y) { out.push({ s, x, y, size, align: c.textAlign, alpha: c.globalAlpha }); },
  };
  for (const k of ['strokeText', 'fillRect', 'drawImage', 'save', 'restore', 'translate', 'scale', 'beginPath', 'arc', 'fill', 'stroke', 'moveTo', 'lineTo'])
    c[k] = () => {};
  return new Proxy(c, { set(t, k, v) { if (k === 'font') size = parseFloat(/(\d+(\.\d+)?)px/.exec(v)?.[1] || size); t[k] = v; return true; } });
}

test("the climax's key lines are large, centred subtitles on a phone and a desktop, and not repeated in the corner", () => {
  G.realm = 'sim'; p.away = false; G.player.away = false;
  for (const [w, h, touch] of [[1280, 720, false], [820, 380, true]]) {
    voice('Charon', 'Iris. It only ticks.', 7, true);
    G.t += 0.6;
    const c = canvas(), d = { touch, real: false, still: false };
    cinema(c, w, h, d);
    const line = c.out.find(o => /only ticks/.test(o.s)), name = c.out.find(o => o.s === 'CHARON');
    assert.ok(line && name, 'the line and the speaker');
    assert.equal(line.align, 'center'); assert.equal(line.x, w / 2);
    assert.ok(line.size >= (touch ? 21 : 28), `large (${line.size}px)`);
    assert.ok(name.size < line.size && name.y < line.y, 'the name small, above');
    assert.ok(line.y > h * 0.5 && line.y < h - 60, 'low in the picture, clear of the foot');
    assert.ok(line.alpha > 0.9, 'faded in');
    const m = canvas(); messages(m, w, h, { ...d, compact: touch }, 1, 0, 0);
    assert.ok(!m.out.some(o => /only ticks/.test(o.s)), 'not also small in the corner');
  }
  // Lethe, late, a word at a time; Adrian in his own gold italic; Calm camera: no fade, it is simply there.
  voice('Lethe', 'Iris… I…', 5, true);
  const c = canvas(); cinema(c, 1280, 720, { touch: false, real: false, still: true });
  assert.ok(c.out.some(o => o.s === 'Iris… I…' && o.alpha === 1));
  G.voice.until = G.t - 1; const gone = canvas(); cinema(gone, 1280, 720, { touch: false, real: false, still: false });
  assert.equal(gone.out.length, 0, 'gone when it is over');
});

test('the gap view outlines every building and prop around her with clean edges, nearest first, capped', () => {
  const blocks = [], solids = [], S = 1 / 32;
  // A street of buildings on both sides of her, and a row of posts and benches along it.
  for (let i = -6; i <= 6; i++) for (const side of [-1, 1]) blocks.push({ b: { x: i * 320, y: side * 260 - (side < 0 ? 200 : 0), pw: 280, ph: 200, type: 'home' }, h: 0.12 + 2.5 + 3 * 2.2 });
  for (let i = -20; i <= 20; i++) solids.push({ x: i * 60, y: 40, r: 4, hx: 0, hy: 0 }, { x: i * 60 + 30, y: -40, r: 0, hx: 30, hy: 8 });
  solids.push({ x: 0, y: 0, r: 0, hx: 20, hy: 20, roof: true });
  const args = { cx: 0, cz: 0, R: 19, cap: 420, S, KERB: 0.12, GF: { home: 2.5 }, ST: 2.2, blocks, tower: null, solids };
  const { v, n } = ruleLines(args);
  const segs = v.length / 6;
  // Both sides of the street, every building within reach: 12 edges and a ring of four at each of its three floors (ground, 1st, 2nd; none at the roof), never triangles.
  const near = blocks.filter(c => Math.hypot((c.b.x + c.b.pw / 2) * S, (c.b.y + c.b.ph / 2) * S) - Math.max(c.b.pw, c.b.ph) * S / 2 < 19 * 1.15);
  assert.ok(near.some(c => c.b.y < 0) && near.some(c => c.b.y > 0));
  // Props only out to PROPS of the reach (polish round: far off only the buildings are outlined, so they read clearly).
  const P = 19 * PROPS, props = solids.filter(o => !o.roof && Math.hypot(o.x * S, o.y * S) <= P).length;
  assert.ok(props > 0 && props < solids.filter(o => !o.roof && Math.hypot(o.x * S, o.y * S) <= 19).length, 'the far props are left out');
  assert.equal(n, near.length + props, 'every building in reach and every prop near her, and nothing on a roof');
  assert.equal(segs, near.length * (12 + 4 * 3) + solids.filter(o => !o.roof && o.r > 0 && Math.hypot(o.x * S, o.y * S) <= P).length * 15
    + solids.filter(o => !o.roof && !(o.r > 0) && Math.hypot(o.x * S, o.y * S) <= P).length * 12);
  // The cap keeps a phone cheap, and keeps the nearest.
  const few = ruleLines({ ...args, cap: 10 });
  assert.equal(few.n, 10);
  const xs = []; for (let i = 0; i < few.v.length; i += 3) xs.push(Math.hypot(few.v[i], few.v[i + 2]));
  assert.ok(Math.max(...xs) < 12, 'the ten nearest');
});

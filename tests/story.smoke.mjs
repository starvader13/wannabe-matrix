// A headless play-through of the real game logic, start to finish: node tests/story.smoke.mjs
// SEED=n picks another run of the dice; GOAL=3 plays the short game. Any exception, NaN position or failed check ends it.
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
});
const SEED = Number(process.env.SEED || 7) | 0;
let seed = SEED;
Math.random = () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const GOAL = Number(process.env.GOAL || 6);
const errors = [];
console.error = (...a) => { errors.push(a.map(x => (x && x.stack) || String(x)).join(' ')); };

const S = new URL('../src/', import.meta.url).href;
const { G, listen } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, hit, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, live, hooks } = await import(S + 'combat.js');
const { updateShots } = await import(S + 'guns.js');
const { initStory, updateStory, tickFade, switchControl } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { hall, initHall, updateHall } = await import(S + 'hall.js');
const { initConsole, consoleOpen } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');
const { operator } = await import(S + 'weft_host.js');
const { dist } = await import(S + 'util.js');
const { capture, clean } = await import(S + 'checkpoint.js');

// Checkpoints: at every step of the story what would be saved is written out as text and read back, and must be the
// same story. SNAPS=file keeps them all, for tests/resume.smoke.mjs to carry on from.
const snaps = {};
function keep(name) {
  const s = capture(), text = JSON.stringify(s), back = clean(JSON.parse(text));
  assert(back, 'a checkpoint reads back at ' + name);
  assert(text.length < 3000, `a checkpoint is small (${text.length} bytes at ${name})`);
  for (const k of ['stage', 'goal', 'dreamed', 'rank', 'act', 'strikes', 'kills', 't', 'clues', 'freed', 'wren', 'arc', 'tips', 'visits', 'sol', 'story'])
    assert.deepEqual(back[k], s[k], `${k} survives the round trip at ${name}`);
  assert.equal(back.stage, G.stage); assert.equal(back.freed.length, G.freed.length);
  snaps[name] = back;
}

/* ---------- boot, as main.js does it ---------- */

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player, tower = world.plaza.tower, exit = { x: tower.x - 58, y: tower.y };

function bowl(a, b) {
  if (Math.hypot(a.kx, a.ky) < 300 || a.kind === 'player' || !(b.kind === 'usher' || b.kind === 'registrar' || b.bot)) return;
  b.kx += a.kx * 0.6; b.ky += a.ky * 0.6; a.kx *= 0.35; a.ky *= 0.35;
  b.hp -= 6; b.stun = Math.max(b.stun, 0.35); b.hitFlash = 0.12; b.lastHitBy = a.lastHitBy || p;
  if (b.hp <= 0 && hooks.onHit) hooks.onHit(b.lastHitBy, b);
}
function separate() {
  const es = G.ents;
  for (let i = 0; i < es.length; i++) {
    const a = es[i];
    if (!a.alive || a.dying || a.spawnT > 0 || a.away) continue;
    for (let j = i + 1; j < es.length; j++) {
      const b = es[j];
      if (!b.alive || b.dying || b.spawnT > 0 || b.away) continue;
      const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r - 2;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= min) continue;
      bowl(a, b); bowl(b, a);
      const push = (min - d) / 2, ux = dx / d, uy = dy / d;
      world.moveEntity(a, -ux * push, -uy * push);
      world.moveEntity(b, ux * push, uy * push);
    }
  }
}
function update(dt) {
  const inSim = G.realm === 'sim';
  G.slow = inSim && (p.perfectT > 0 || p.focusOn) && !(p.ko > 0);
  G.ts += ((G.slow ? 0.22 : 1) - G.ts) * Math.min(1, dt * 12);
  const wdt = dt * G.ts;
  if (inSim) { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
  for (const r of G.residents) {
    if (r.dying) { r.dying += wdt * 1.2; if (r.dying >= 1) r.alive = false; continue; }
    ag.updateResident(r, wdt); physics(r, wdt);
  }
  const held = G.hold > 0;
  for (const u of G.ushers) { if (!held || u.leaving) ag.updateGuard(u, wdt); physics(u, wdt); }
  if (G.registrar) { if (!held || G.registrar.leaving) ag.updateKeeper(G.registrar, wdt); physics(G.registrar, wdt); if (!G.registrar.alive) G.registrar = null; }
  for (const a of G.allies) { ag.updateAlly(a, wdt); physics(a, wdt); }
  G.allies = G.allies.filter(a => a.alive);
  updateShots(wdt);
  separate();
  ag.updateTally(wdt);
  updateStory(dt);
  for (const f of G.fx) f.t += dt;
  for (const f of G.floaters) { if (f.t === 0) floated.push(f.text); f.t += dt; }
  G.fx = G.fx.filter(f => f.t < f.life);
  G.floaters = G.floaters.filter(f => f.t < f.life);
  G.residents = G.residents.filter(r => r.alive);
  G.ushers = G.ushers.filter(u => u.alive);
  G.ents = G.ents.filter(e => e.alive);
}

const fed = [], heard = new WeakSet(), floated = [];
function frame(dt = 1 / 30) {
  G.t += dt;
  if (!G.over) tickFade(dt);
  const frozen = G.started && !G.over && !G.code && !G.dialog && G.hitstop > 0;      // keys pressed now wait for the thaw
  if (frozen) G.hitstop -= dt;
  else {
    if (!G.over && !G.dialog && !G.code) {
      if (hit('Tab')) switchControl();
      if (hit('KeyO') && G.op.unlocked) G.op.auto = !G.op.auto;
    }
    if (G.over || G.code) { /* nothing moves */ }
    else if (G.dialog) updateDialog();
    else update(dt);
  }
  for (const f of G.feed) if (!heard.has(f)) { heard.add(f); fed.push(f.text); }
  for (const e of G.ents) if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) throw new Error('NaN position on ' + e.id);
  if (!Number.isFinite(hall.me.x) || !Number.isFinite(hall.me.y)) throw new Error('NaN in the Hall');
  for (const k of ['hold', 'scramble', 'tempExit']) if (!Number.isFinite(G[k])) throw new Error('NaN in G.' + k);
  if (!Number.isFinite(G.op.slack) || !Number.isFinite(p.hp) || !Number.isFinite(p.body)) throw new Error('NaN in slack, hp or body');
  if (!frozen) endFrame();
}

/* ---------- a pair of hands ---------- */

const say = (...a) => console.log(...a);
const press = code => pressed.add(code);
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { if (each) each(i); frame(); } };
const until = (cond, secs, each) => { for (let i = 0; i < secs * 30 && !cond(); i++) { if (each) each(i); frame(); } return !!cond(); };
const adv = () => { for (let i = 0; i < 14 && G.dialog && !(G.dialog.options && G.dialog.idx === G.dialog.pages.length - 1); i++) { press('KeyE'); frame(); } };
const said = (re, from = 0) => fed.slice(from).some(t => re.test(t));
const clear = (x, y, r = 9) => world.walkPx(x - r, y - r) && world.walkPx(x + r, y - r) && world.walkPx(x - r, y + r) && world.walkPx(x + r, y + r);
function beside(e, d = 22) {
  for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, x = e.x + Math.cos(a) * d, y = e.y + Math.sin(a) * d; if (clear(x, y) && world.lineClear({ x, y }, e)) return { x, y }; }
  return { x: e.x, y: e.y };
}
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const goTo = (e, d) => put(p, beside(e, d));
const foes = () => G.ushers.filter(u => live(u) && !u.leaving);
const nearest = (list, o) => list.reduce((b, e) => (!b || dist(e, o) < dist(b, o) ? e : b), null);
function strike(u, i) { if (dist(p, u) > 44) goTo(u, 24); if (i % 4 === 0) press('KeyJ'); }
const fightAll = i => { const u = nearest(foes(), p); if (u) strike(u, i); };
// Between scenes: nothing is hunting Iris, and she is fed.
function quiet() {
  G.heat.clear(); G.ushers.forEach(u => { u.leaving = true; }); G.shots.length = 0; p.hp = p.maxHp; p.body = 90; p.stun = 0; hall.grace = 99;
  for (const r of G.residents) {               // and nobody she clipped in a fight is still after her
    if (r.rel.get('player') < 0) r.rel.set('player', 0);
    if (r.act.type === 'fight' && r.act.other === p) { r.act = { type: 'idle', t: 2 }; r.target = null; r.atk.phase = 'idle'; }
  }
}
// Charon's and Adrian's story scenes are read through, as a player would, so the town can go on.
const readScenes = () => { while (G.dialog && !G.dialog.options && /^(Charon|Adrian)$/.test(G.dialog.speaker)) { const d = G.dialog; G.dialog = null; if (d.onEnd) d.onEnd(); } };
const calm = () => { readScenes(); G.heat.clear(); p.body = 90; hall.grace = 99; };
// Send everyone else home, so E means the thing in front of Iris.
function shoo(spot, keep, r = 80) {
  const doors = world.places.home.map(h => h.door).filter(d => dist(d, spot) > 2 * r);
  for (const o of G.residents) {
    if (o === keep || !live(o) || o.dazed || dist(o, spot) >= r) continue;
    const d = dist(o.home.door, spot) > 2 * r ? o.home.door : doors[o.id.length % doors.length];
    put(o, { x: d.x, y: d.y }); o.act = { type: 'idle', t: 4 };
  }
}
function choose(re) {
  assert(G.dialog && G.dialog.options, 'a menu should be open for ' + re);
  const i = G.dialog.options.findIndex(o => re.test(o.label));
  assert(i >= 0, 'no option ' + re + ' among: ' + G.dialog.options.map(o => o.label).join(' | '));
  assert(!G.dialog.options[i].disabled, `option ${re} is greyed out (${G.dialog.options[i].note})`);
  press('Digit' + (i + 1)); frame();
}
const option = re => G.dialog.options.find(o => re.test(o.label));

// A quiet corner in sight of the clock tower, away from Charon and the way out, where Iris does her talking.
const corner = (() => {
  for (let d = 170; d <= 300; d += 20) for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 12, s = { x: tower.x + Math.cos(a) * d, y: tower.y + Math.sin(a) * d };
    if (clear(s.x, s.y, 40) && dist(s, exit) > 130 && dist(s, { x: world.plaza.x, y: world.plaza.y }) > 130 && world.places.home.every(h => dist(h.door, s) > 120)) return s;
  }
  throw new Error('no quiet corner by the tower');
})();

function walkUp(a, bring) {
  if (bring) { shoo(corner, a); put(a, corner); }
  a.act = { type: 'idle', t: 9 }; a.path = null; a.stun = 0; a.lag = 0;
  shoo(a, a, 60);
  goTo(a, 20); frame();
  return G.hint && G.hint.ref === a ? G.hint.text : null;
}
// The town goes on around Iris: now and then the sleeper she is working on is lost to a street fight.
class Gone extends Error {}
const gone = a => !a.alive || a.dying > 0;
function converse(a, bring = true) {
  G.dialog = null;
  for (let go = 0; go < 6 && !G.dialog; go++) {          // a stand-in she clipped may still be swinging at her
    if (gone(a)) throw new Gone(a.name);
    if (go) { quiet(); until(() => live(a) && !(p.stun > 0) && !(G.hitstop > 0), 3); }
    if (walkUp(a, bring) === null) continue;
    press('KeyE'); frame();
  }
  assert(G.dialog && G.dialog.speaker === a.name, `talking to ${a.name} (hint: ${G.hint && G.hint.text})`);
}

const seen = { variants: new Set(), acts: [], out: 0, steady: 0, lost: 0, stands: 0, calls: [] };
listen('guard', u => seen.variants.add(u.variant || (u.host ? 'possessed' : 'guard')));
listen('act', n => seen.acts.push(n));
listen('out', () => seen.out++);
listen('steady', () => seen.steady++);
listen('resettle', () => seen.lost++);
listen('stand', (a, n) => { seen.stands++; assert(a && n >= 1 && n <= 3, 'stand carries the resident and the count'); });
listen('call', n => seen.calls.push(n));

/* ---------- 0: a perfect afternoon, and what does not add up ---------- */

run(2);
assert.equal(G.stage, 0);
const cafe = world.places.cafe[0];
shoo(cafe.door); put(p, { x: cafe.door.x, y: cafe.door.y + 8 }); frame();
assert.match(G.hint.text, /Eat/); press('KeyE'); frame(); run(1.6);
const someone = G.residents.filter(r => !r.friend && !r.kin).sort((a, b) => dist(b, tower) - dist(a, tower))[0];
const meet = a => { converse(a, false); const l = G.dialog.pages[0]; G.dialog = null; return l; };
assert.equal(meet(someone), meet(someone), 'the same line, word for word');
const friend = G.residents.find(r => r.friend);
assert(friend.forgot, 'two clues and Lethe tidies the friend');
assert.match(meet(friend), /have we met/);
put(p, { x: tower.x, y: tower.y + 60 }); shoo(p); frame();
assert.match(G.hint.text, /clock/); press('KeyE'); frame();
say('0. clues', G.clues.join(','), '| crack in', G.crackIn);
keep('0');
assert(G.clues.length >= 4 && G.crackIn > 0);
run(8); assert.equal(G.stage, 1);
keep('1');

/* ---------- 1: the seam, the dream, the stranger ---------- */

put(p, { x: 40, y: world.PH / 2 }); run(1); assert(p.x > 40, 'the edge of town turns you round');
put(p, exit); shoo(p); frame();
assert.equal(G.hint.kind, 'seam'); press('KeyE'); frame(); run(3.2);
assert.equal(G.realm, 'real');
put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); frame(); press('KeyE'); frame();
assert.equal(G.dialog.speaker, 'A woman by a lamp'); adv(); G.dialog = null;
run(34);
assert.equal(G.realm, 'sim'); assert(G.dreamed); assert.equal(G.strikes, 0); assert(!G.oda.hidden);
keep('1b');
put(p, { x: G.oda.x + 20, y: G.oda.y }); shoo(p); frame();
assert.equal(G.hint.kind, 'oda'); press('KeyE'); frame();
assert(G.dialog.locked && G.dialog.speaker === 'Charon', 'the choice at the tower is a locked scene');
press('Escape'); frame(); assert(G.dialog, 'Escape does not close it');
adv(); assert.deepEqual(G.dialog.options.map(o => o.label), ['Push the hand to eleven past', 'Let Lethe take your hands']);
press('Escape'); frame(); assert(G.dialog && G.dialog.options, 'nor the choice');
// On some seeds she lets Lethe take her hands first: twenty seconds at her father's table, then Charon asks again.
if (SEED % 4 === 3) {
  choose(/Let Lethe take/); assert.equal(G.story.stayed, 1); assert(p.auto && G.oda.hidden);
  run(2, () => press('KeyW')); assert(p.auto, 'her keys do nothing while Lethe has her');
  assert(until(() => !p.auto, 25), 'her hands come back');
  assert(dist(p, G.cafeSeat.hers) < 30, 'she was walked to the chair across from her father');
  assert(until(() => !G.oda.hidden, 70), 'Charon is back at the tower');
  keep('1c');
  put(p, { x: G.oda.x + 20, y: G.oda.y }); shoo(p); frame();
  assert.equal(G.hint.kind, 'oda'); press('KeyE'); frame();
  assert.match(G.dialog.pages[0], /Ask me again/); adv();
  say('1. stayed once, asked again');
}
choose(/Push the hand/); assert(G.story.pushed && G.clockMin === 11, 'the minute moves');
for (let i = 0; i < 4 && G.dialog; i++) { press('KeyE'); frame(); }
run(1.5);
say('1. after the stranger: realm', G.realm, 'stage', G.stage);
assert.equal(G.realm, 'real'); assert.equal(G.stage, 2);
keep('2');

/* ---------- 2: the Hall ---------- */

hall.grace = 99;
const L = hall.lockers[1];
p.body = 40; put(hall.me, { x: L.x, y: L.y + 30 }); frame(); assert.match(G.hint.text, /ration tin/);
p.body = 40; const b0 = p.body; press('KeyE'); frame(); assert(p.body > b0 + 40 && L.tins === 0, 'a tin fills the body');
put(hall.me, { x: hall.console.x + 10, y: hall.console.y + 30 }); frame();
assert(!(G.hint && G.hint.kind === 'console'), 'no console for Iris before Argus is introduced');
put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame(); assert.equal(G.hint.kind, 'dark', 'the cot waits for Charon');
press('KeyE'); frame(); run(0.5); assert.equal(G.realm, 'real');
put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); frame(); press('KeyE'); frame();
assert(G.dialog && G.dialog.locked && G.dialog.speaker === 'Charon', 'Charon at the lamp');
for (let i = 0; i < 12 && G.dialog; i++) { press('KeyE'); frame(); }
assert(G.story.toldHall && hall.ateOnce, 'she has heard it, and eaten');
put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame(); assert.equal(G.hint.kind, 'cot');
press('KeyE'); frame(); run(2);
assert.equal(G.realm, 'sim'); assert.equal(G.stage, 3);
keep('3');

/* ---------- 3: the first Shade, beaten with her own hands ---------- */

adv(); assert(!G.dialog);
assert(until(() => G.stage === 4, 60, fightAll), 'the first Shade goes down');
say('3. Shade beaten: kills', G.usherKills, 'hp', Math.round(p.hp));
adv(); assert(!G.dialog, 'Charon has said her piece');
quiet(); run(1, calm);

/* ---------- 4: the loom is running ---------- */

assert(G.op.unlocked);
keep('4');
assert.deepEqual(operator.slots.slice(0, 2).map(s => s.state), ['running', 'running'], 'both starters woven at stage 4');
assert.deepEqual(operator.machine.status().map(s => s.state), ['running', 'running']);
assert.equal(G.act, 1); assert.equal(G.op.slots, 2);
G.goal = GOAL; frame();
assert(G.objective.endsWith(`(freed 0/${GOAL})`), G.objective); assert([1, 2].includes(pe.flow().step), 'the objective comes from flow()');

// hurt under 35 hp: the Shades are held, and it costs slack
{
  G.op.slack = 100; G.hold = 0; p.hp = 40; const mark = fed.length;
  const g = ag.spawnGuard(p); g.spawnT = 0; put(g, beside(p, 34));
  assert(until(() => G.hold > 0, 8), 'a blow under 35 hp fires !hold');
  say('4. hurt at hp', Math.round(p.hp), '-> hold', G.hold.toFixed(1), 'slack', Math.round(G.op.slack), '|', fed.slice(mark).filter(t => /^Argus/.test(t)).join(' / '));
  assert(G.hold > 4 && G.hold <= 5); assert(G.op.slack < 75 && G.op.slack > 65, 'hold 5 costs 30');
  assert(said(/^Argus: one coming, (north|east|south|west)$/, mark), 'the Shade was called out');
  const age = g.age; run(1); assert.equal(g.age, age, 'held Shades do nothing at all');
  p.hp = 100; assert(until(() => !g.alive || g.leaving, 30, i => strike(g, i)));
  quiet(); run(1.5, calm); G.hold = 0;
}
// keys 1 2 3
{
  G.op.slack = 100; G.hold = 0;
  press('Digit1'); frame(); assert(G.hold > 5.9, 'call 1 holds for 6');
  press('Digit2'); frame(); assert(G.scramble > 29.9, 'call 2 blinds for 30');
  press('Digit3'); frame(); assert(G.tempExit > 59.9, 'call 3 opens the door for 60');
  assert.deepEqual(seen.calls, [1, 2, 3]);
  assert(Math.abs(G.op.slack - (100 - 36 - 15 - 30)) < 2, 'slack after three calls: ' + G.op.slack);
  assert(floated.includes('CALL 2'));
  press('KeyO'); frame(); assert.equal(G.op.auto, false);
  G.hold = 0; G.op.slack = 100; press('Digit1'); frame(); assert.equal(G.hold, 0, 'a paused loom does nothing');
  press('KeyO'); frame(); assert.equal(G.op.auto, true);
  G.hold = 0; G.scramble = 0; G.tempExit = 0;
  say('   calls 1 2 3 worked; O pauses the loom');
}
// Argus feeds her when the body runs low (only while hunger is switched on)
if (!G.bodyOff) {
  const tins = hall.crate + hall.lockers.reduce((n, l) => n + l.tins, 0);
  p.body = 25; G.op.slack = 100;
  assert(until(() => G.op.fetchT > 0, 7), 'body under 30 sends Argus for a tin');
  assert.equal(hall.crate + hall.lockers.reduce((n, l) => n + l.tins, 0), tins - 1);
  assert(until(() => p.body > 60, 14), 'the tin lands');
}
// Argus's seat, and the console
{
  press('Tab'); frame(); assert.equal(G.control, 'tick'); assert.equal(G.realm, 'real');
  // At his desk, Tab puts him straight on the street feed (src/hacks.js); F stands him up again.
  assert(G.watch, 'Argus starts on the street feed'); press('KeyF'); frame(); assert.equal(G.watch, null, 'F leaves the feed');
  put(hall.me, { x: hall.console.x + 10, y: hall.console.y + 20 }); hall.grace = 99; frame();
  assert.equal(G.hint.kind, 'console'); press('KeyE'); frame();
  assert.equal(consoleOpen(), false); assert.equal(G.code, false, 'no page to draw on: the editor stays shut');
  press('Tab'); frame(); assert.equal(G.control, 'wren'); assert.equal(G.realm, 'sim');
  quiet();
  // a Drone catches Argus: he is down for 45 seconds and so are his threads
  press('Tab'); frame(); assert.equal(G.control, 'tick');
  const mark = fed.length, w = hall.wardens[0];
  assert(until(() => G.control === 'wren', 4, () => { hall.grace = 0; put(hall.me, { x: w.x + Math.cos(w.facing) * 70, y: w.y + Math.sin(w.facing) * 70 }); }), 'the Drone sees Argus');
  assert(said(/caught Argus/, mark)); assert(G.op.down > 43);
  G.hold = 0; G.op.slack = 100; press('Digit1'); frame(); assert.equal(G.hold, 0, 'no thread answers while Argus is down');
  press('Tab'); frame(); assert.equal(G.control, 'wren', 'and Tab does not reach him');
  assert(until(() => G.op.down <= 0, 46, calm)); assert(said(/Argus is back at the console/, mark));
  press('Digit1'); frame(); assert(G.hold > 5.9, 'he answers again'); G.hold = 0;
  say('   a Drone caught Argus: threads stopped for 45s, then came back');
  quiet();
}

/* ---------- the loop: convince, wake, defend, walk out ---------- */

const sleepers = () => G.residents.filter(r => !r.bot && !r.awake && !r.kin && !r.chose && live(r) && !(r.shutT > 0));
let misses = 0, landed = 0;

function argue(a) {
  const d0 = a.doubt;
  for (let round = 0; round < 3 && !a.argued && a.doubt < 3; round++) {
    if (a.shutT > 0) {
      const text = walkUp(a, true); assert.match(String(text), /not listening \d+s/);
      press('KeyE'); frame(); assert(G.dialog && !G.dialog.options, 'shut out: one line and no menu'); adv(); G.dialog = null;
      assert(until(() => !(a.shutT > 0) || gone(a), 50, calm));
      if (gone(a)) throw new Gone(a.name);
      assert(a.patience >= 2, 'patience comes back');
    }
    converse(a);
    choose(/Make your case/);
    for (let k = 0; k < 4 && !a.argued && !(a.shutT > 0); k++) {
      const before = a.patience, i = G.dialog.options.findIndex((o, j) => j < 4 && !o.disabled);
      press('Digit' + (i + 1)); frame();
      if (!a.argued) { misses++; assert.equal(a.patience, a.shutT > 0 ? 0 : before - 1, 'a miss costs patience'); }
    }
    if (a.shutT > 0) { assert.equal(Math.round(a.shutT), 45); adv(); }
  }
  if (a.argued) { landed++; assert(a.doubt > d0, 'the right argument adds a pip'); }
  else if (a.shutT > 0) { G.dialog = null; assert(until(() => !(a.shutT > 0) || gone(a), 50, calm)); }
}

function convince(a) {
  converse(a);
  const hint = G.hint.text;
  assert.match(hint, /doubt [●○]{3}$/, 'the hint shows pips: ' + hint);
  assert(G.dialog.options.every(o => typeof o.note === 'string' || o.label === 'Walk away'), 'every option has its note');
  if (a.doubt < 3) { const w = option(/^Wake them/); assert(w.disabled); assert.equal(w.note, 'needs ●●●'); }
  const d0 = a.doubt;
  if (a.doubt < 3) argue(a);
  if (a.doubt < 3) {
    converse(a);
    assert(!option(/Point at it/).disabled, 'the clock is in sight: ' + option(/Point at it/).note);
    choose(/Point at it/); assert(a.shown);
  }
  if (a.doubt < 3) {
    converse(a); choose(/^Chat/); assert(option(/^Chat/).disabled, 'one chat per conversation');
    for (let k = 0; k < 8 && !a.trusted; k++) { p.coins = Math.max(p.coins, 2); choose(/Give 2 coins/); }      // wrong guesses cost trust too
    assert(a.trusted, 'trust at 30');
  }
  if (a.doubt < 3) pe.addDoubt(a, 3 - a.doubt, 'was talked round');
  assert.equal(a.doubt, 3);
  return d0;
}

function wakeUp(a) {
  converse(a);
  const w = option(/^Wake them/), n = pe.waveSize();
  assert.match(w.label, new RegExp(`Lethe will send ${n} Shade`));
  const stands = seen.stands;
  for (let go = 0; go < 4 && !G.stand; go++) {
    if (go) { assert.equal(floated[floated.length - 1], 'BROKEN OFF', 'a wake that stops says so'); quiet(); converse(a); }
    floated.length = 0;
    choose(/^Wake them/);
    assert(p.channel && p.channel.anchor === a);
    until(() => G.stand || !p.channel, 3);
  }
  assert(G.stand, 'the wake cannot fail');
  assert.equal(G.stand.who, a); assert.equal(G.stand.phase, 'warn'); assert.equal(G.stand.n, n);
  assert(a.dazed && a.awake && !a.steady); assert.equal(seen.stands, stands + 1);
  assert.match(G.banner.title, /^LETHE HEARD · \d Shades? coming for /);
  assert.equal(pe.flow().step, 3);
  return n;
}

function defend(a) {
  const x = a.x, y = a.y;
  const won = until(() => !G.stand, 150, i => {
    const u = nearest(foes(), a);
    if (u) strike(u, i); else if (dist(p, a) > 60) goTo(a, 30);
    if (G.stand && G.stand.phase === 'wave') assert.equal(pe.flow().left, G.stand.n - G.stand.spawned + G.ushers.filter(g => g.wave === G.stand.id && g.alive && !g.leaving).length);
  });
  assert(won, 'the wave ends');
  assert(a.steady && a.follow && a.dazed, `${a.name} is steady (awake ${a.awake}, doubt ${a.doubt}, wren hp ${Math.round(p.hp)})`);
  assert(Math.hypot(a.x - x, a.y - y) < 140, 'they held their ground');
  assert.match(G.banner.title, /IS STEADY$/);
}

function walkOut(a, how) {
  const n = G.freed.length;
  if (how === 'door') {                       // Argus holds the front door open; the way out is there instead
    G.op.slack = 100; press('Digit3'); assert(until(() => G.tempExit > 50, 0.5), 'call 3 opens the front door, even pressed on the frame a blow lands');
    put(p, beside(p.home.door, 24)); put(a, beside(p.home.door, 40));
    assert(until(() => a.out, 3), 'out through the front door');
    G.tempExit = 0;
    return;
  }
  p.path = null;
  const ok = until(() => a.out, 200, i => {
    const u = nearest(foes(), a);
    if (u && (dist(u, a) < 300 || dist(u, p) < 300)) { strike(u, i); p.path = null; return; }
    if (!a.follow) { goTo(a, 40); p.path = null; return; }      // lost in the scuffle: go back for them
    if (dist(p, a) > 200) return;             // let them catch up
    if (!p.path || !p.path.length) p.path = world.findPath(p.x, p.y, exit.x, exit.y);
    world.followPath(p, 1 / 30, 150);
  });
  assert(ok, `${a.name} reached the way out (steady ${a.steady}, follow ${a.follow}, ${Math.round(dist(a, exit))} away)`);
  assert.equal(G.freed.length, n + 1);
}

function freeOne(a, k) {
  const was = a.doubt, d0 = k < 3 ? convince(a) : (pe.addDoubt(a, 3 - a.doubt, 'was talked round'), was);
  if (k >= 3) { shoo(corner, a); put(a, corner); a.act = { type: 'idle', t: 9 }; }
  const n = wakeUp(a);
  defend(a);
  if (k === 0) {
    // lose them, find them again
    put(p, { x: home.door.x, y: home.door.y + 6 });
    assert(dist(p, a) > 520); run(0.5); assert(!a.follow, 'past 520 they stop');     // 0.5: a finishing blow may still be holding the frame
    goTo(a, 60); run(0.2); assert(a.follow, 'within 300 they come again');
    // dawdle, and Lethe sends another. They can be told to wait where they are meanwhile
    converse(a, false); assert.match(G.dialog.sub, /steady · following you/); choose(/Stay here/); assert(a.stay && !G.dialog);
    const mark = fed.length;
    assert(until(() => said(/Every 35s they stay inside/, mark), 40, calm), `a Shade is sent for someone who lingers (${JSON.stringify({ steady: a.steady, dazed: a.dazed, awake: a.awake, alive: a.alive, dying: a.dying, away: a.away, insideT: a.insideT, out: a.out, x: a.x | 0, y: a.y | 0 })})`);
    assert(foes().concat(G.ushers.filter(u => u.spawnT > 0)).some(u => u.target === a), 'and it is after them');
    assert(until(() => !G.ushers.some(u => !u.leaving), 40, i => { calm(); a.insideT = 0; const u = nearest(foes().filter(g => dist(g, a) < 110 || dist(g, p) < 150), p); if (u) strike(u, i); }), 'it is beaten where they stand');
    assert(a.steady && !a.out && dist(a, corner) < 60, 'and they are still steady, where they were told to wait');
    converse(a, false); assert.match(G.dialog.sub, /steady · waiting here/); choose(/Come with me/); assert(!a.stay);
  }
  const role = ag.traitName(a);
  walkOut(a, k === 1 ? 'door' : 'tower');
  assert(a.out && G.freed.includes(a) && !G.residents.includes(a));
  say(`   ${G.freed.length}. ${a.name} is out · started at doubt ${d0} · wave of ${n} · ${role} · act ${G.act} rank ${G.rank}`);
  quiet(); run(0.5, calm);
}

// 1: someone who has already noticed something
say('A. the loop');
const pick = d => sleepers().find(r => r.doubt === d) || sleepers().sort((x, y) => y.doubt - x.doubt)[0];
function free(d, k) {
  for (let go = 0; go < 5; go++) {
    const a = pick(d);
    assert(a, 'someone is left to wake');
    try { freeOne(a, k); return a; } catch (err) {
      if (!(err instanceof Gone) || G.stand) throw err;
      say(`   (${err.message} was lost to the town before Iris could finish; someone else, then)`); G.dialog = null; quiet();
    }
  }
  throw new Error('nobody could be freed');
}
free(2, 0);
keep('4b');
// After the first rescue, nobody else is woken until Iris has met Argus at his console.
{
  assert(/Someone at the console wants to meet you/.test(G.objective), G.objective);
  quiet(); put(p, exit); shoo(p); G.oda.hidden = true; frame();
  assert.equal(G.hint.kind, 'exit'); press('KeyE'); frame(); assert(until(() => G.realm === 'real' && !G.fade, 5, calm), 'logged out to meet him');
  hall.grace = 99; put(hall.me, { x: hall.console.x + 10, y: hall.console.y + 30 }); frame();
  assert.equal(G.hint.kind, 'argus'); press('KeyE'); frame();
  assert(G.dialog && G.dialog.locked && G.dialog.speaker === 'Argus');
  for (let i = 0; i < 10 && G.dialog; i++) { press('KeyE'); frame(); }
  assert(G.story.metArgus, 'met');
  put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame(); assert.equal(G.hint && G.hint.kind, 'cot', JSON.stringify(G.hint)); press('KeyE'); frame();
  assert(until(() => G.realm === 'sim' && !G.fade, 5, calm), 'and back in'); G.oda.hidden = false;
  say('B. met Argus at his console');
  quiet(); run(1, calm);
}
assert.equal(G.rank, 1); assert(!G.raid, 'Drone raids are switched off');
assert(seen.out === 1 && seen.steady === 1);

// a lost stand: nobody defends, the resident is put back to sleep
{
  const a = pick(2); pe.addDoubt(a, 3, 'was talked round'); assert.equal(a.doubt, 3);
  shoo(corner, a); put(a, corner); a.act = { type: 'idle', t: 9 };
  wakeUp(a);
  put(p, { x: home.door.x, y: home.door.y + 6 });
  const lost = seen.lost;
  assert(until(() => !G.stand, 120, calm), 'the wave reaches them');
  assert(!a.awake && !a.dazed && !a.steady, 'resettled'); assert.equal(a.doubt, 1); assert.equal(seen.lost, lost + 1);
  assert(a.shutT > 15 && !a.argued && !a.shown); assert(a.touched);
  assert.match(G.banner.title, /WAS PUT BACK TO SLEEP$/);
  assert.match(String(walkUp(a, false)), /not listening \d+s$/);
  say('C. lost stand:', a.name, 'resettled, doubt', a.doubt, '· not listening', Math.ceil(a.shutT) + 's');
  quiet(); run(1, calm);
}

// 2 and 3: harder cases, all through the menu
free(1, 1);
free(0, 2);
keep('4c');
say('   arguments that landed:', landed, 'that missed:', misses, '| floaters seen:', ['+1 doubt', 'CLEAN WAKE', 'BRACED'].filter(t => floated.includes(t)).join(', '));
assert(floated.includes('+1 doubt'));

// from three out, someone at the camp wavers: Argus goes and talks to them
function steadyTheDoubter() {
  if (!G.doubt || G.doubt === 'done') return;
  quiet(); press('Tab'); frame(); assert.equal(G.control, 'tick');
  put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); hall.grace = 99; frame();
  if (G.hint && G.hint.kind === 'douse') { press('KeyE'); frame(); frame(); }
  assert.equal(G.hint.kind, 'doubt'); press('KeyE'); frame(); adv();
  choose(/The truth/); assert.equal(G.doubt, 'done');
  press('Tab'); frame(); assert.equal(G.control, 'wren');
  say('D. the doubter stays');
}

for (let k = 3; G.freed.length < G.goal && k < 30; k++) {
  if (G.stage !== 4) break;
  run(0.2, calm); steadyTheDoubter();
  free(2, k);
}
run(1, calm);
say('E. freed', G.freed.length, '· acts', seen.acts.join(','), '· slots', G.op.slots, '· guards seen:', [...seen.variants].join(', '), '· threads', operator.machine.status().map(s => s.state).join(','));
if (GOAL >= 8) {
  assert.deepEqual(seen.acts, [2, 3]); assert.equal(G.act, 3); assert.equal(G.op.slots, 4);
  assert(seen.variants.has('caller') && seen.variants.has('bulwark'), 'both variants turned up');
}
assert.equal(G.rank, 6);
assert.deepEqual(operator.machine.status().slice(0, 2).map(s => s.state), ['running', 'running'], 'the starters never faulted');

/* ---------- 5: the Warden ---------- */

assert.equal(G.stage, 5);
keep('5');
const K = G.registrar, sol = G.byId.get('r0'), worn = K && K.host === sol;
assert(K && sol.kin); assert.equal(worn, !!sol.away, 'the Warden wears Adrian if he is there to be worn');
assert(until(() => G.stage === 6, 90, i => {
  p.hp = Math.max(p.hp, 60); p.body = 90; K.hp = Math.min(K.hp, 40);
  if (live(K)) { if (dist(p, K) > 50) goTo(K, 26); if (i % 4 === 0) press('KeyJ'); }
}), 'the Warden comes apart');
say('F. stage', G.stage, '| Adrian back', !sol.away, 'cracked', !!sol.cracked, 'doubt', sol.doubt, '|', G.objective);
keep('6');
if (worn) { assert(!sol.away && sol.cracked); assert.equal(sol.doubt, 3, 'Adrian is convinced once the Warden is gone'); }
quiet();
run(20, i => { calm(); p.hp = 100; if (foes().length) fightAll(i); });
assert(!G.over);
say('G. twenty more seconds: no errors');

/* ---------- 6: Adrian, and the cabinet ---------- */

run(3, calm);
if (worn && !sol.awake && live(sol)) { freeOne(sol, 99); assert(sol.out); }
put(p, exit); shoo(p); G.oda.hidden = true; frame();
assert.equal(G.hint.kind, 'exit'); press('KeyE'); frame(); run(5, calm);
assert.equal(G.realm, 'real');
put(hall.me, { x: hall.cabinet.x, y: hall.cabinet.y + 55 }); hall.grace = 99; frame();
assert.equal(G.hint.kind, 'cabinet'); press('KeyE'); frame(); adv();
choose(SEED % 2 ? /Leave it running and open the door/ : /Pull the breaker/);       // both endings, between them, over the seeds
assert(G.over && G.over.win);
run(1);
say('H. ending:', G.over.title, '· freed', G.freed.length, '·', Math.round(G.t), 'seconds of play');

const faults = operator.log.filter(l => l.tone === 'fault');
assert.deepEqual(faults, [], 'no thread faulted');
assert.deepEqual(errors, [], 'nothing was written to console.error');
if (process.env.SNAPS) (await import('node:fs')).writeFileSync(process.env.SNAPS, JSON.stringify(snaps));
say('checkpoints read back at', Object.keys(snaps).join(' '));
say('ok');

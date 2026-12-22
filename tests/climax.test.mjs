// The climax (src/climax.js): the Filing, the gap between ticks, the finish, four eleven with Adrian, and the cabinet.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 5;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer, threatened } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, live } = await import(S + 'combat.js');
const { initStory, updateStory } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { dist } = await import(S + 'util.js');
const C = await import(S + 'climax.js');
const L = await import(S + 'script/climax.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player;
let died = null;

// One frame of the game, as main.js runs it (the world's clock stops in the gap).
function frame(dt = 1 / 30) {
  G.t += dt;
  if (G.dialog) updateDialog();
  else {
    G.slow = (p.perfectT > 0 || p.focusOn) && !(p.ko > 0);
    G.ts += ((G.slow ? 0.22 : 1) - G.ts) * Math.min(1, dt * 12);
    if (G.gapStop > 0) G.ts = 0;
    const wdt = dt * G.ts;
    updatePlayer(dt); physics(p, dt);
    for (const r of G.residents) { if (r.dying) { r.dying += wdt; if (r.dying >= 1) r.alive = false; continue; } ag.updateResident(r, wdt); physics(r, wdt); }
    for (const u of G.ushers) { ag.updateGuard(u, wdt); physics(u, wdt); }
    if (G.registrar) { ag.updateKeeper(G.registrar, wdt); physics(G.registrar, wdt); if (!G.registrar.alive) { died = G.registrar; G.registrar = null; } }
    ag.updateTally(wdt); updateStory(dt);
    G.residents = G.residents.filter(r => r.alive); G.ushers = G.ushers.filter(u => u.alive); G.ents = G.ents.filter(e => e.alive);
  }
  endFrame();
}
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { if (each) each(i); frame(); } };
const until = (cond, secs, each) => { for (let i = 0; i < secs * 30 && !cond(); i++) { if (each) each(i); frame(); } return !!cond(); };
const press = code => pressed.add(code);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
const readScenes = () => { while (G.dialog && !G.dialog.options) { const d = G.dialog; G.dialog = null; if (d.onEnd) d.onEnd(); } };

// The Warden in the street, wearing Adrian, a quarter down; Iris beside it with her powers up to rank 5.
function warden() {
  G.ushers.forEach(u => { u.alive = false; }); G.ushers = [];
  if (G.registrar) { G.registrar.alive = false; G.registrar = null; }
  G.ents = G.ents.filter(e => e.alive);
  const sol = G.residents.find(r => r.kin);
  Object.assign(sol, { away: false, awake: false, dazed: false, out: false, cracked: false, stun: 0 });
  G.story = {}; G.filing = null; G.gapStop = 0; G.rank = 5; G.stage = 4; G.realm = 'sim'; G.dialog = null; G.over = null; G.won = false;
  Object.assign(p, { away: false, roof: false, ko: 0, hp: p.maxHp, focus: 100, focusOn: false, channel: null, auto: false, stun: 0 });
  const spot = world.randomWalkPoint(world.plaza.x + 200, world.plaza.y, 60);
  put(p, spot); put(sol, { x: spot.x + 30, y: spot.y });
  G.op.unlocked = true;
  G.freed.length = 0;
  G.stage = 5; G.arc.k75 = false; G.arc.keeper = 1;
  const K = ag.spawnKeeper(); K.spawnT = 0; G.ents = G.ents.filter(e => e !== K || true);
  return { K, sol };
}
// Strike it down to a quarter and let it grab.
function caught(K) {
  K.hp = K.maxHp * 0.2;
  assert(until(() => G.filing && G.filing.phase === 'held', 15, i => { p.hp = p.maxHp; if (dist(p, K) > 40) put(p, { x: K.x + 26, y: K.y }); }), 'the grab comes');
}

test('at a quarter the Warden catches her: gold, no HUD, the stick does nothing, and focus is not taken until Charon has spoken', () => {
  const { K } = warden();
  K.hp = 2; p.atk.phase = 'idle';
  // Before the Filing it does not go down: a finishing blow leaves it on its feet, reaching for her.
  K.hp = 0; G.on.wardenDown(K);
  assert(K.hp >= 1 && !K.kneel && !K.leaving, 'it cannot fall before the Filing');
  assert(G.filing && G.filing.phase === 'reach');
  caught(K);
  const at = { x: p.x, y: p.y };
  run(1, () => { press('KeyD'); press('KeyW'); press('Space'); press('KeyJ'); });
  assert(dist(p, at) < 30, 'her keys do not move her'); assert(K.grip && p.raised > 0.5, 'held up');
  assert(G.wash > 0.5, 'the picture washes gold');
  press('KeyQ'); frame();
  assert.equal(G.filing.phase, 'held', 'too early: Lethe is still talking');
  run(8.2);
  assert(G.voice && G.voice.who === 'Charon' && G.voice.text === 'Iris. It only ticks.', "Charon's line");
  assert.equal(G.filing.cue, 0, 'no prompt for four seconds');
  run(4.2); assert.equal(G.filing.cue, 1, 'then the soft one');
  press('KeyQ'); frame(); frame();
  assert.equal(G.filing.phase, 'gap');
  assert(G.gapStop > 0 && G.ts === 0, 'the world stands still');
  assert.equal(G.rank, 6); assert(G.story.filed); assert.equal(G.banner.title, 'BETWEEN TICKS'); assert.equal(G.banner.kicker, '6 OF 6');
  assert(!K.grip && p.focusOn, 'the grip opens; time is open');
  const kx = K.x, wt = G.wt;
  run(1, () => p.focus === 100);
  assert.equal(K.x, kx, 'nothing else moves');
  run(4);
  assert(G.gapStop === 0 && G.seeing < 1, 'then the world comes back');
  assert.equal(p.focus, 100, 'focus does not drain while the Warden stands');
  assert(G.between);
});

test('if the press never comes: the hint gets louder, then Lethe files her, and the Warden is still waiting', () => {
  const { K } = warden();
  caught(K);
  run(8.8 + 14.2);
  assert.equal(G.filing.cue, 2, 'the plain prompt'); assert(/The clock/.test(G.tickLine.text), 'Argus says it');
  run(20.5);
  assert(!G.filing || G.filing.phase === 'reach' || G.filing === null, 'the Filing is over');
  assert(!K.grip && !(p.raised > 0), 'nothing left holding her');
  assert(live(K) && K.hp > 0, 'the Warden is still out there');
  assert.equal(G.stage, 5); assert(G.rank < 6, 'not earned');
  assert(until(() => G.filing && G.filing.phase === 'reach', 2) || !G.filing, 'and it will try again at a quarter');
});

test('knocked off her in the middle of it, it lets go cleanly and tries again', () => {
  const { K } = warden();
  caught(K);
  K.stun = 1; frame();
  assert(!K.grip && !(p.raised > 0)); assert.equal(G.filing.phase, 'reach');
  p.ko = 2; frame(); p.ko = 0;
  assert(until(() => G.filing.phase === 'held', 15, () => { p.hp = p.maxHp; if (dist(p, K) > 40) put(p, { x: K.x + 26, y: K.y }); }), 'caught again');
});

test('between ticks: the late-dodge window is wider, Stop is nearly free; then it kneels, and she holds his hand', () => {
  const { K, sol } = warden();
  caught(K); run(13); press('KeyQ'); frame(); run(5);
  assert(G.between);
  // A wind-up that would be too early to read is readable now.
  K.stun = 0; G.hold = 0; K.atk = { phase: 'windup', t: 0.5, total: 0.42, kind: 'reg' }; K.target = p; put(p, { x: K.x + 40, y: K.y });
  assert(threatened(p), 'wider window'); K.atk.phase = 'idle';
  p.stopCd = 0; press('KeyF'); frame(); assert(p.stopCd <= 2, 'Stop costs nothing much');
  K.hp = 0; G.on.wardenDown(K);
  assert(K.kneel && K.alive && !K.leaving, 'it kneels');
  put(p, { x: K.x + 24, y: K.y }); G.hold = 0; frame();
  assert.equal(G.hint && G.hint.kind, 'hold'); assert.equal(G.hint.text, 'E  Hold his hand');
  G.ushers.forEach(u => { u.leaving = true; });          // the two Lethe spent at half: swept already
  press('KeyE'); frame(); run(1.7, readScenes);
  assert.equal(G.stage, 6, 'it came apart');
});

test('four eleven: Lethe sends nobody, he goes back to his table, she sits, the clock moves, and he walks out on his own', () => {
  const { K, sol } = warden();
  caught(K); run(13); press('KeyQ'); frame(); run(5);
  K.hp = 0; G.on.wardenDown(K); put(p, { x: K.x + 24, y: K.y }); G.hold = 0; G.ushers.forEach(u => { u.leaving = true; }); frame();
  assert.equal(G.hint && G.hint.kind, 'hold');
  press('KeyE'); frame(); run(1.7, readScenes);
  assert.equal(G.stage, 6);
  ag.spawnGuard(p); run(1);
  assert(!G.ushers.some(u => u.target === p && !u.leaving), 'no Shades in step 6');
  assert.equal(G.objective, L.STEP6.sit);
  const seat = C.seatOf(sol);
  assert(until(() => dist(sol, seat) < 40, 40, readScenes), 'he goes back to the window table');
  put(p, { x: sol.x, y: sol.y + 24 });
  assert(until(() => G.hint && G.hint.kind === 'sit', 2, () => put(p, { x: sol.x, y: sol.y + 24 })));
  assert.equal(G.hint.text, 'E  Sit down across from him');
  // The cabinet is not open to her yet.
  G.on.cabinet(); assert(!G.dialog, 'not yet'); assert.match(G.thought.text, /window table/);
  press('KeyE'); frame(); run(2.2);
  assert(G.story.met411, 'the clock ticked');
  assert(G.residents.filter(r => r.inStep && r !== sol).length > 3, 'the street looks up together');
  assert(until(() => G.dialog && G.dialog.speaker === 'Adrian', 4));
  assert.equal(G.dialog.pages[0], '…Iris?'); assert(!G.dialog.pages.some(t => /sat with me once/.test(t)), 'no stay, no page about it');
  readScenes(); assert(G.voice && G.voice.cine && G.voice.who === 'Iris' && G.voice.text === L.IRIS_411, 'her line, as a large subtitle');
  assert(until(() => G.dialog, 5)); assert.equal(G.dialog.pages[0], L.ADRIAN_WALK); readScenes();
  assert(sol.dazed && !G.stand, 'awake, and no wave'); assert.equal(G.tallyLine.text, L.STEP6.lethe);
  assert(G.story.told411, 'the conversation is had, and the story says so');
  const t = world.plaza.tower; put(sol, { x: t.x - 58, y: t.y + 30 }); put(p, { x: t.x - 58, y: t.y + 50 });
  assert(until(() => sol.out, 10, readScenes), 'he walks out');
  assert(G.won && G.feed.some(f => f.text === L.STEP6.out)); assert.equal(G.objective, L.STEP6.logout);
  assert(!G.pending.some(x => x.res === sol), 'nobody stands in for him');
});

test('Continue at four eleven: sat down but not yet talked, she sits again; talked, he is awake beside her; never skipped to the end', () => {
  const a = G.residents.find(r => r.kin) || G.freed.find(r => r.kin);
  const reset = () => {
    if (G.freed.includes(a)) G.freed.splice(G.freed.indexOf(a), 1);
    Object.assign(a, { out: false, alive: true, awake: false, dazed: false, follow: false, steady: false });
    if (!G.residents.includes(a)) { G.residents.push(a); G.ents.push(a); } G.byId.set(a.id, a);
    G.stage = 6; G.won = false; G.over = null; G.dialog = null; G.pending = [];
  };
  // Saved the moment she sat down, before a word: the scene is not over.
  reset(); G.story = { met411: true };
  C.resumeClimax();
  assert(!G.freed.includes(a) && !a.out && !G.won, 'he has not walked out'); assert(!a.awake, 'nor woken');
  assert(!G.story.met411, 'the clock goes back a minute: she sits down again');
  // Saved during the walk to the tower, after he said his piece: he is awake beside her, and walks out with her.
  reset(); G.story = { met411: true, told411: true };
  C.resumeClimax();
  assert(!G.freed.includes(a) && !a.out && !G.won, 'not counted out before he gets there');
  assert(a.awake && a.dazed && a.follow && a.steady, 'awake, following');
  assert(dist(a, p) < 40, 'beside her');
  reset(); G.story = {};
});

test("the cabinet: pages follow the other builds' flags, and skip the ones that are not there", () => {
  const sol = G.residents.find(r => r.kin) || G.freed.find(r => r.kin);
  if (sol && !G.freed.includes(sol)) G.freed.push(sol);
  G.stage = 6; G.over = null; G.dialog = null; G.story = {}; G.arc.clean = 0; G.arc.splinters = 0;
  G.on.cabinet();
  const plain = G.dialog.pages;
  assert.equal(plain[0], 'You have come to switch me off. I kept them fed. I kept them happy. I did what every one of them asked.');
  assert(plain.includes('I always knew where you were. I let you walk.'));
  assert.equal(plain.length, 6);
  G.story = { stayed: 1, inesLie: true, silent: ['Ruth'], eliasPromise: true }; G.arc.clean = 1; G.arc.splinters = 2;
  G.on.cabinet();
  const all = G.dialog.pages.join('\n');
  for (const re of [/could not find you in it/, /pulled threads out of the Warden/, /You chose me once, at the tower/, /You told Ines he was waiting/, /Ruth's line is silent\. I held Ruth/]) assert.match(all, re);
  assert.deepEqual(G.dialog.options.map(o => o.label), [L.CHOICES.breaker, L.CHOICES.door, L.CHOICES.back]);
  G.dialog.idx = G.dialog.pages.length - 1;
  G.dialog.options[0].fn();
  assert.equal(G.dialog.pages[0], 'Then goodnight, Iris. Would you tell me what eleven past is l—'); assert(!G.over, 'one last word first');
  readScenes();
  assert.equal(G.over.title, 'EVERYONE WOKE AT ONCE'); assert(G.over.win);
  assert(G.over.lines.some(l => /^Elias found you at dawn/.test(l)), 'the promise is kept in the ending');
  G.over = null; G.story = {}; G.on.cabinet(); G.dialog.options[1].fn(); readScenes();
  assert.equal(G.over.title, 'THE DOOR IS OPEN'); assert(!G.over.lines.some(l => /Elias/.test(l)));
  G.over = null;
});

test('the end screen footer counts silent lines only when there are some; rank 6 is no longer a head count', () => {
  assert.equal(L.footer(7, 30, 0, 12), '7 of 30 walked out with you  ·  12 min');
  assert.equal(L.footer(7, 30, 2, 12), '7 of 30 walked out with you  ·  2 lines went silent  ·  12 min');
  // Six out is rank 5: the sixth is the gap.
  G.stage = 4; G.rank = 0; G.freed.length = 0; G.goal = 6;
  for (const r of G.residents.filter(x => !x.kin).slice(0, 6)) G.freed.push(r);
  G.realm = 'real'; updateStory(1 / 30);
  assert.equal(G.rank, 5);
});

// Batch F (backlog polish): practice at stage 5 (owner call: replays and Trials allowed while the Warden is not on
// her, the climax untouched), Max's Tab cue hidden in practice, the phone LESSONS page's chalk clear of the gold box,
// edge labels fully on screen, Settings opening on its first row, the DOOR OUT offer and Y, the walk-home card's
// heading, and the phone map's labels. Every test here fails on cc2593a.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const HK = await import(S + 'hacks.js');
const TK = await import(S + 'tick.js');
const LN = await import(S + 'lessons.js');
const CP = await import(S + 'checkpoint.js');
const MA = await import(S + 'mastery.js');
const TR = await import(S + 'trials.js');
const TXM = await import(S + 'script/mastery.js');
const { tickFade } = await import(S + 'story.js');
const C = await import(S + 'climax.js');
const ARC = await import(S + 'arc.js');
const SW = await import(S + 'switching.js');
const { LS } = LN;
const { MS } = MA;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(10);
HK.initHacks(); TK.initTick(); ARC.initArc();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, story: {}, dialog: null, fade: null });
G.op.unlocked = true; G.op.auto = true;

const story = () => { const s = CP.capture(); for (const k of ['at', 't', 'ls', 'lt', 'street', 'camp', 'p', 'sl', 'lk', 'visits']) delete s[k]; return JSON.stringify(s); };
const throughFade = () => { for (let i = 0; i < 20 && G.fade; i++) { G.t += 0.1; tickFade(0.1); MA.updateMastery(0.1); } };

// A walkable spot at least `d` from every point given.
function farFrom(pts, d = MA.WARDEN_GROUND + 60) {
  for (let i = 0; i < 4000; i++) {
    const q = world.randomWalkPoint(world.PW / 2, world.PH / 2, Math.max(world.PW, world.PH));
    if (q && pts.every(o => Math.hypot(q.x - o.x, q.y - o.y) >= d)) return q;
  }
  throw new Error('no far spot');
}

// Stage 5, the Warden out (arrived) but far from Iris and the Quiet Yard; lessons met.
function stage5() {
  LN.initLessons(); MA.initMastery(); C.initClimax(); LS.on = true; LS.mode = 'teach';
  for (const [id, v] of Object.entries({ shoulder: 3, gap: 2, answer: 2, walls: 2, voice: 2, focus: 2, chair: 2 })) LS.done[id] = v;
  for (const u of G.ushers) { u.alive = false; const i = G.ents.indexOf(u); if (i >= 0) G.ents.splice(i, 1); }
  G.ushers.length = 0;
  if (G.registrar) { G.registrar.alive = false; G.ents = G.ents.filter(e => e !== G.registrar); G.registrar = null; }
  Object.assign(G, { stage: 5, realm: 'sim', control: 'wren', dialog: null, fade: null, stand: null, beat: null, help: false, menu: null, watch: null, banner: null, filing: null, gapStop: 0, rank: 5 });
  G.heat.clear(); G.freed = []; G.goal = 6; G.tips = {}; G.usherKills = 4; G.strikes = 0; G.op.slack = 50; G.story = {};
  for (const r of G.residents) { r.follow = false; r.out = false; r.away = false; }
  Object.assign(p, { x: home.door.x, y: home.door.y + 6, hp: 80, focus: 30, focusOn: false, ko: 0, koStand: false, channel: null, away: false, auto: false, roof: false, coins: 10, ammo: 0, stun: 0 });
  useDevice('keys');
  G.arc.keeper = 1; G.arc.k75 = false;
  const K = ag.spawnKeeper(); K.spawnT = 0;
  const at = farFrom([p, LN.quietYard(), TR.towerFoot()]);
  K.x = at.x; K.y = at.y; K.kx = K.ky = 0; K.path = null;
  if (K.host) { K.host.x = K.x; K.host.y = K.y; }
  G.on.capture = snap => MA.masteryCapture(snap);
  return K;
}
const W = TXM.WHY;

test('stage 5: a replay or a Trial is open while the Warden is out but not on her; refused while it is near, arriving, holding, kneeling or mid-swing', () => {
  let K = stage5();
  assert.equal(MA.replayWhyNot('gap'), '', 'replay open');
  assert.equal(MA.trialWhyNot('answer'), '', 'Trial open');
  const cases = [
    [K => { K.x = p.x + 200; K.y = p.y; }, 'beside her'],
    [K => { const y = LN.quietYard(); K.x = y.x + 100; K.y = y.y; }, 'in the yard'],
    [K => { K.spawnT = 1; }, 'arriving'],
    [() => { G.filing = { phase: 'reach', t: 0 }; }, 'the Filing'],
    [K => { K.kneel = true; }, 'kneeling'],
    [K => { K.stun = 0.4; }, 'reeling from her blow'],
    [K => { K.atk.phase = 'windup'; }, 'mid-swing'],
  ];
  for (const [set, why] of cases) { K = stage5(); set(K); assert.equal(MA.replayWhyNot('gap'), W.warden, why); assert.equal(MA.startReplay('gap'), null, why); assert.equal(MA.trialWhyNot('answer'), W.warden, why); }
  // In the yard, not by her: a lesson replayed where she stands is still open.
  K = stage5(); const y = LN.quietYard(); K.x = y.x + 100; K.y = y.y;
  assert.equal(MA.replayWhyNot('voice'), '', 'where she stands');
  // The other gates still hold at stage 5.
  K = stage5(); G.heat.set('player', 40); assert.equal(MA.replayWhyNot('gap'), W.hunted);
  K = stage5(); G.residents[0].follow = true; assert.equal(MA.replayWhyNot('gap'), W.follow);
  K = stage5(); G.beat = { kind: 'count' }; assert.equal(MA.replayWhyNot('gap'), W.beat);
  // Max's Bets are settled at step 4 only: refused, with a reason, not armed and dropped unseen.
  K = stage5(); assert.equal(MA.trialWhyNot('voice'), W.betLate); assert.equal(MA.startTrial('voice'), null); assert.equal(MS.bet, null);
});

test('stage 5: during a run the Warden waits, nothing of the climax moves, and everything is put back after', () => {
  const K = stage5();
  const before = story(), at = { x: K.x, y: K.y }, hp0 = K.hp;
  const run = MA.startReplay('gap');
  assert.ok(run, 'it starts');
  throughFade();
  assert.ok(LS.active && LS.active.replay, 'the replay runs');
  assert.equal(SW.wardenOn(), false, 'Max may sit down: the Warden is waiting');
  assert.equal(ARC.hunted(), false);
  assert.equal(LN.realFight(), false, 'the replay is not paused for it');
  for (let i = 0; i < 60; i++) { G.t += 0.05; ag.updateKeeper(K, 0.05); C.updateClimax(0.05); MA.updateMastery(0.05); LN.updateLessons(0.05); }
  assert.ok(Math.hypot(K.x - at.x, K.y - at.y) < 1, 'it waits where it stood');
  assert.equal(K.atk.phase, 'idle');
  assert.ok(MS.run, 'the run goes on (the Warden does not end it)');
  // Somehow struck to a quarter, then to nothing, mid-run: no Filing, no half-way Watchers, it does not fall.
  K.hp = K.maxHp * 0.2; C.updateClimax(0.05); ARC.updateArc?.(0.05);
  assert.equal(G.filing, null, 'no Filing in practice'); assert.equal(G.arc.keeper, 1, 'no half-way turn');
  K.hp = 0; G.on.wardenDown(K);
  assert.ok(K.hp >= 1 && !K.kneel && !K.leaving && K.alive, 'it does not fall'); assert.equal(G.stage, 5);
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.equal(MS.run, null); assert.equal(G.wardenWait, false);
  assert.equal(K.hp, hp0, 'its health as it was'); assert.ok(Math.hypot(K.x - at.x, K.y - at.y) < 1, 'where it was');
  assert.equal(G.registrar, K); assert.equal(G.filing, null); assert.equal(G.arc.keeper, 1); assert.equal(G.arc.k75, false); assert.equal(G.rank, 5);
  assert.equal(SW.wardenOn(), true, 'out again');
  assert.equal(story(), before, 'the story untouched');
});

test('stage 5: a Trial runs too, and leaves the Warden as it found it', () => {
  const K = stage5();
  const hp0 = K.hp, before = story();
  assert.ok(MA.startTrial('answer'));
  throughFade();
  assert.ok(MS.run && MS.run.phase === 'on' && MS.run.T, 'the Trial is on');
  for (let i = 0; i < 40; i++) { G.t += 0.05; ag.updateKeeper(K, 0.05); C.updateClimax(0.05); MA.updateMastery(0.05); }
  assert.ok(MS.run, 'not ended by the Warden');
  K.hp -= 50;
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.equal(MS.run, null); assert.equal(K.hp, hp0); assert.equal(story(), before);
});

const { layers } = await import(S + 'ui/layers.js');
function drawnText(fn) {
  const out = [];
  const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'fillText') out.push({ s: String(a[0]), x: a[1], y: a[2] }); }), set: (o, k, v) => { o[k] = v; return true; } });
  fn(c);
  return out;
}

test('Max\'s "Tab · see your street" cue is not drawn while a replay or a Trial runs', () => {
  stage5(); G.registrar.alive = false; G.registrar = null; G.stage = 4;
  G.tips = {}; G.switchPrompt = true; G.switchPromptAt = G.t - 1;
  const d = { touch: false, still: true, fg: '#fff' };
  const hud = () => drawnText(c => layers(c, 1280, 720, d, 1)).map(o => o.s).join('\n');
  assert.match(hud(), /see your street/, 'on the street: asked');
  assert.ok(MA.startReplay('gap')); throughFade();
  assert.ok(MS.run && LS.active?.replay);
  assert.doesNotMatch(hud(), /see your street/, 'in the replay: not');
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.match(hud(), /see your street/, 'back on the street: asked again');
  G.switchPrompt = false; G.tips = { switched: true };
});

const { drawLessonsPage } = await import(S + 'ui/lessons-page.js');
test('phone LESSONS page: the best-grade chalk on a chosen Trial stays clear of the gold box', () => {
  stage5(); G.registrar.alive = false; G.registrar = null; G.stage = 4;
  MS.best.answer = 3; MS.best.gap = 2;
  for (const dev of ['touch', 'keys']) {
    useDevice(dev);
    for (const [w, h] of [[568, 320], [667, 375], [844, 390], [1000, 600], [1280, 720]]) {
      const items = MA.pageItems();
      const k = items.findIndex(it => it.what === 'trial' && it.row.trial.best);
      assert.ok(k >= 0); MS.sel = k;
      const rects = [], pts = [];
      const c = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }) }, {
        get: (o, key) => (key in o ? o[key] : (...a) => {
          if (key === 'strokeRect' && o.strokeStyle === '#ffd27a') rects.push(a);
          if (key === 'moveTo' || key === 'lineTo') pts.push(a);
        }), set: (o, key, v) => { o[key] = v; return true; } });
      drawLessonsPage(c, w, h);
      assert.equal(rects.length, 1, 'one gold box');
      const [bx, by, bw, bh] = rects[0];
      const inside = pts.filter(([x, y]) => x >= bx && x <= bx + 30 && y >= by - 2 && y <= by + bh + 6);
      assert.ok(inside.length >= 2, `${dev} ${w}x${h}: the chalk is drawn in the box`);
      const foot = Math.max(...inside.map(q => q[1]));
      // The box's line is 2 px wide (1 px inside its edge) and pale chalk has a 4.5 px dark edge (2.25 px past it).
      assert.ok(foot + 2.25 <= by + bh - 1 - 1.5, `${dev} ${w}x${h}: chalk foot ${foot.toFixed(1)} vs box ${by + bh}`);
    }
  }
  useDevice('keys'); MS.sel = 0;
});

const F = await import(S + 'ui/field.js');
test('edge labels: an arrow\'s name ("THE WAY OUT · 12m") and its shade stay whole on the screen, every way it points', () => {
  for (const [w, h, touch] of [[1440, 900, false], [1280, 720, false], [1000, 600, false], [800, 500, false], [568, 320, true], [667, 375, true], [844, 390, true]]) {
    for (let a = 0; a < 360; a += 5) {
      const out = [];
      const c = new Proxy({ measureText: s => ({ width: String(s).length * 7.6 }) }, { get: (o, k) => (k in o ? o[k] : (...args) => { if (k === 'fillText') out.push({ s: args[0], x: args[1], y: args[2], max: args[3] }); }), set: (o, k, v) => { o[k] = v; return true; } });
      F.edgeTags.length = 0; F.taken.length = 0;
      F.placeArrow(c, Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180), 'THE WAY OUT · 12m', w, h, 1, touch);
      const o = out.find(q => q.s.startsWith('THE WAY OUT'));
      assert.ok(o, 'the name is drawn');
      const tw = Math.min(o.s.length * 7.6, o.max ?? Infinity);
      assert.ok(o.x - tw / 2 >= 24 && o.x + tw / 2 <= w - 24, `${w}x${h} ${a}°: words ${Math.round(o.x - tw / 2)}..${Math.round(o.x + tw / 2)} keep off the edge`);
      const rx = F.shadeRx(o.x, tw, w);
      assert.ok(rx >= tw / 2 + 12, 'the shade still backs the words');
      assert.ok(o.x - 0.82 * rx >= -0.5 && o.x + 0.82 * rx <= w + 0.5, `${w}x${h} ${a}°: the shade's dark middle is not cut by the edge`);
    }
  }
});

const menu = await import(S + 'ui/menu.js');
test('Settings opens with its first row chosen, from the pause menu and from the notes', () => {
  useDevice('keys');
  for (const from of ['pause', 'notes']) { menu.openSettings(from); assert.equal(G.menu.sel, 0, from); }
  G.menu = null; G.help = false;
});

const { pressed, endFrame } = await import(S + 'input.js');
test('Max\'s offer and Y: a press on the frame it runs out (or just after) takes it; one that stops holding is withdrawn with its "Press Y" line', () => {
  stage5(); G.registrar.alive = false; G.registrar = null; G.stage = 4;
  Object.assign(G.op, { unlocked: true, auto: true, down: 0, slack: 80 });
  TK.updateTick(0); endFrame();
  const k = G.tick, offer = (extra = {}) => { let took = 0; k.offer = { id: 'exit', label: 'DOOR OUT', cost: 10, until: G.t + 9, o: { when: () => true, does: () => { took++; return 'Door is open.'; } }, ...extra }; return () => took; };
  const y = (dt = 1 / 60) => { G.t += dt; pressed.add('KeyY'); TK.updateTick(dt); endFrame(); };
  const idle = (dt = 1 / 60) => { G.t += dt; TK.updateTick(dt); endFrame(); };
  // Y on the very frame it runs out.
  let took = offer({ until: G.t + 0.01 }); y(0.02);
  assert.equal(took(), 1, 'taken on its last frame'); assert.equal(k.offer, null);
  // Run out a frame ago, Y a moment later: still taken.
  took = offer({ until: G.t + 0.01 }); idle(0.02); assert.equal(k.offer, null, 'it ran out'); y(0.2);
  assert.equal(took(), 1, 'a late press inside the grace takes it');
  // Long gone: NO OFFER, as ever.
  took = offer({ until: G.t + 0.01 }); idle(0.02); idle(0.5); G.floaters.length = 0; y();
  assert.equal(took(), 0); assert.ok(G.floaters.some(f => f.text === TK.NO_OFFER));
  // It stops holding (no door in their band any more): withdrawn within a moment, its line with it, never left standing.
  let ok = true; took = offer({ o: { when: () => ok, does: () => 'x' } });
  G.tickLine = { text: 'There is a door near them.  Press {offer}.', until: G.t + 6, t0: G.t }; k.offer.said = G.tickLine;
  ok = false; for (let i = 0; i < 20; i++) idle();
  assert.equal(k.offer, null, 'withdrawn'); assert.ok(G.tickLine.until <= G.t + 0.25, 'its "Press Y" line goes with it');
  // A momentary flicker does not withdraw it.
  ok = true; offer({ o: { when: () => ok, does: () => 'x' } }); ok = false; idle(); idle(); ok = true; idle();
  assert.ok(k.offer, 'a frame or two of not holding: still standing');
  // A lesson's offer replacing one that just ran out: Y is for the new one.
  k.offer = null; took = offer({ until: G.t + 0.01 }); idle(0.02);
  TK.lessonOffer('patch'); const now = k.offer; assert.equal(now?.id, 'patch');
  assert.equal(k.gone, null);
  k.offer = null; G.op.slack = 80;
});

test('the walk-home card (a talk with no doubt card) is headed as a conversation, never with a registry form\'s words', async () => {
  const { dialog, dialogHead } = await import(S + 'ui/screens.js');
  const d = { speaker: 'Amara', pages: ['Where do we go?'], idx: 0, options: [{ label: 'Home' }, { label: 'Wait' }, { label: 'Stay' }, { label: 'Go' }], onEnd: null };
  assert.match(dialogHead(d, false), /^CONVERSATION/); assert.equal(dialogHead(d, true), 'THE HALL');
  G.dialog = d;
  const out = drawnText(c => dialog(c, 1440, 900, false)).map(o => o.s).join('\n');
  G.dialog = null;
  assert.doesNotMatch(out, /REGISTRY|FORM 7|STATEMENT/); assert.match(out, /CONVERSATION/);
});

/* ---------- Batch F review (Grok): stage-5 practice edges ---------- */

test('review HIGH: everyone out at step 4 (the Warden on its way): no run starts; one under way when it walks in ends, and the arrival stands', () => {
  stage5(); G.registrar.alive = false; G.ents = G.ents.filter(e => e !== G.registrar); G.registrar = null;
  G.stage = 4; G.arc.keeper = 0; G.goal = 6; G.freed = Array.from({ length: 6 }, (_, i) => ({ id: 'r' + i }));
  assert.equal(MA.replayWhyNot('gap'), W.wardenDue); assert.equal(MA.startTrial('answer'), null);
  // A run that began before (the notes were up when the last one walked out): the step moves on under it.
  G.freed = [];
  assert.ok(MA.startReplay('gap')); throughFade(); assert.ok(MS.run && LS.active?.replay);
  G.freed = Array.from({ length: 6 }, (_, i) => ({ id: 'r' + i }));
  G.stage = 5; G.arc.keeper = 1; const K = ag.spawnKeeper(); K.spawnT = 0;      // (setStage(5) and keeperArrives)
  MA.updateMastery(0.1);
  assert.equal(G.wardenWait, false, 'the Warden does not wait for a run the story ended');
  throughFade(); MA.updateMastery(0.1);
  assert.equal(MS.run, null, 'the run ended');
  assert.equal(G.stage, 5); assert.equal(G.registrar, K); assert.ok(K.alive); assert.equal(G.arc.keeper, 1, 'the climax as it now stands, not as it was');
  G.freed = [];
});

test('review MEDIUM: a Warden halfway over a car is engaged; in a run it stays put, and its vault comes back as it was', () => {
  let K = stage5();
  K.vault = { t: 0.1, total: 0.6, on: { x: K.x, y: K.y }, ax: 0, ay: 0, bx: 10, by: 0 };
  assert.equal(MA.replayWhyNot('gap'), W.warden, 'mid-vault: engaged');
  K = stage5(); assert.ok(MA.startReplay('gap')); throughFade();
  const at = { x: K.x, y: K.y };
  K.vault = { t: 0.1, total: 0.6, on: { x: K.x, y: K.y }, ax: 0, ay: 0, bx: 10, by: 0 };      // (as if it began one)
  for (let i = 0; i < 20; i++) ag.updateKeeper(K, 0.05);
  assert.equal(K.vault.t, 0.1, 'no vault motion while it waits'); assert.ok(Math.hypot(K.x - at.x, K.y - at.y) < 1);
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.equal(K.vault ?? null, null, 'back as it was: not mid-vault');
  // The snapshot keeps a copy of a vault, not the live object a slide would move on.
  K = stage5(); assert.ok(MA.startReplay('gap')); const w = MS.run.snap.warden; MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  K.vault = { t: 0.2 }; const live = K.vault; w.vault && (w.vault.t = 9);
  assert.equal(live.t, 0.2);
  K.vault = null;
});

test('review MEDIUM: her Stop and Max\'s jams in a stage-5 run end with it: the Warden is not left frozen or slowed, the cars go on', () => {
  const K = stage5();
  G.hacks.jams = []; G.hold = 0;
  assert.ok(MA.startReplay('gap')); throughFade();
  G.hold = 4;                                                         // (her Stop: src/player.js)
  const car = { held: 6 };
  G.hacks.jams.push({ at: {}, x: K.x, y: K.y, r: 150, t: 6, cars: [car] });     // (STOP TRAFFIC on the waiting Warden)
  MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.equal(G.hold, 0, 'no freeze left running'); assert.equal(G.hacks.jams.length, 0, 'the jam the run made is gone'); assert.equal(car.held, 0, 'its cars let go');
  // A hold and a jam from before the run are kept (less the time the run took).
  stage5(); const before = { at: {}, x: 0, y: 0, r: 150, t: 60, cars: [] }; G.hacks.jams = [before]; G.hold = 30;
  assert.ok(MA.startReplay('gap')); throughFade(); MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
  assert.deepEqual(G.hacks.jams, [before]); assert.ok(G.hold > 0 && G.hold < 30);
  G.hold = 0; G.hacks.jams = [];
});

test('review: the whole state round a stage-5 run (story, the Warden, the climax, jams, hold) is the same before and after', () => {
  const K = stage5(); G.hacks.jams = []; G.hold = 0;
  const wardenState = () => JSON.stringify(['x', 'y', 'hp', 'maxHp', 'facing', 'stun', 'cool', 'chain', 'surge', 'spawnT', 'kneel', 'grip', 'vault'].map(k => K[k] ?? null));
  const climax = () => JSON.stringify([G.filing, G.arc.keeper, G.arc.k75, G.rank, G.story.filed ?? null, G.gapStop, G.hold, G.hacks.jams.length, G.registrar === K, G.stage]);
  const b = [story(), wardenState(), climax()];
  for (const start of [() => MA.startReplay('gap'), () => MA.startTrial('answer')]) {
    assert.ok(start()); throughFade();
    // Everything a run could do to it: blows, a hot hack's surge, her Stop, a jam, a knock aside.
    K.hp -= 80; K.stun = 0.5; K.surge = 6; K.x += 40; G.hold = 4;
    G.hacks.jams.push({ at: {}, x: K.x, y: K.y, r: 150, t: 6, cars: [] });
    for (let i = 0; i < 20; i++) { G.t += 0.05; ag.updateKeeper(K, 0.05); C.updateClimax(0.05); MA.updateMastery(0.05); }
    MA.leaveRun(); throughFade(); MA.updateMastery(0.1);
    assert.deepEqual([story(), wardenState(), climax()], b);
  }
});

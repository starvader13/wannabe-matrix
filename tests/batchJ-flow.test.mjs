// Batch J stream jFlow: flow and UX fixes from an independent audit (run9). One behavioural test per finding:
//   1 an optional rescue (someone not of the six) is marked optional, and the objective still names the next of the six
//   2 the café walk keeps its line for the whole walk
//   3 Continue keeps Iris's pistol and her shots
//   4 Max does not offer to be switched to when the switch is blocked; a queued offer is checked again
//   5 a desktop mouse click on a dialogue choice runs it
//   6 the confirm for wiping combat learning runs on real time, shows on the page, and disarms off the page
//   7 a failed autosave says so once, retries with backoff, and clears on success
//   8 the ending's restart says where it goes: Return to title
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => mem.get(k) ?? null,
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics } = await import(S + 'combat.js');
const ST = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { initHall, updateHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const CP = await import(S + 'checkpoint.js');
const pe = await import(S + 'persuade.js');
const H = await import(S + 'hacks.js');
const P = await import(S + 'pace.js');
const SW = await import(S + 'switching.js');
const { IDS } = await import(S + 'script/rescues.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); ST.initStory(); initConsole();
G.started = true;
const p = G.player;

function frame(dt = 1 / 30) {
  G.t += dt;
  if (!G.over) ST.tickFade(dt);
  if (G.dialog) updateDialog();
  else {
    if (G.realm === 'sim') { updatePlayer(dt); physics(p, dt); } else updateHall(dt);
    for (const r of G.residents) { ag.updateResident(r, dt); physics(r, dt); }
    ST.updateStory(dt);
  }
  endFrame();
}
const run = (secs, each) => { for (let i = 0; i < secs * 30; i++) { if (each) each(i); frame(); } };
const press = code => { pressed.add(code); frame(); };
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };

/* ---------- 2: the café walk ---------- */

test('2. choosing to stay: the café line is up for the whole walk, then the way back to the stranger', () => {
  G.clues = ['father', 'clock', 'hungry']; G.crackIn = 0;
  G.on.clue('cloud'); run(8); assert.equal(G.stage, 1);
  G.dreamed = true; G.oda.hidden = false;
  put(p, { x: G.oda.x + 20, y: G.oda.y });
  run(1);                                   // the guide follows the stranger, as in the seed 3 play-through
  G.hint = { kind: 'oda' }; G.on.interact();
  for (let i = 0; i < 20 && G.dialog && !(G.dialog.options && G.dialog.idx === G.dialog.pages.length - 1); i++) press('KeyE');
  assert.ok(G.dialog?.options, 'the choice at the tower');
  press('Digit2');
  assert.equal(G.story.stayed, 1);
  const seen = new Set();
  run(19.5, () => seen.add(G.objective));
  assert.deepEqual([...seen], [ST.STAY_WORDS.held], 'only the café line while Control walks her: ' + JSON.stringify([...seen]));
  run(1); assert.ok(!p.auto, 'her hands are back'); assert.equal(G.objective, ST.STAY_WORDS.back);
  run(14); assert.ok(!G.oda.hidden, 'the stranger is back');
  assert.match(G.objective, /stranger/i, 'and the objective says where she is');
  run(2); assert.match(G.objective, /stranger/i, 'and keeps saying it');
});

/* ---------- 1: optional rescues ---------- */

function stageFour() {
  G.dialog = null; G.stand = null; G.beat = null; G.objective = '';
  ST.setStage(4); G.dialog = null; G.goal = 6; G.freed = [];
  pe.initPersuade();
  pe.aimAt(null);
}
const bystander = () => G.residents.find(r => !r.authored && !r.kin && !r.friend && !r.bot && r.alive && !r.awake && !r.out && !r.dazed);

test('1. a bystander convinced to wake is marked optional; the objective still names the next of the six', () => {
  stageFour();
  const r = bystander();
  assert.ok(r, 'a bystander');
  // She talked to them (chosen): the step-1 line is still about the six, with them beside it as optional.
  r.chosen = true; r.doubt = 1; pe.aimAt(r);
  put(p, { x: r.x + 20, y: r.y });
  let fl = pe.flow();
  assert.equal(fl.step, 1);
  assert.ok(IDS.includes(fl.who?.authored), 'step 1 points at one of the six: ' + fl.text);
  assert.match(fl.text, new RegExp(`${r.name} \\(optional\\)`), fl.text);
  // Convinced: waking them is offered, marked optional, and the next of the six is named beside it.
  r.doubt = 3;
  fl = pe.flow();
  assert.equal(fl.step, 2); assert.equal(fl.who, r, 'the wake is still playable');
  const sixNames = IDS.map(id => G.residents.find(x => x.authored === id).name).join('|');
  assert.match(fl.text, new RegExp(`^Wake ${r.name} \\(optional\\) · next: (${sixNames}), [^·]+  \\(0 of 6 freed\\)$`), 'one clause, the next of the six, the count: ' + fl.text);
  assert.doesNotMatch(fl.text, /will come/, 'no wave count beside an optional one');
  // Before she commits: the wake row says so.
  G.dialog = null; pe.residentMenu(r);
  for (let i = 0; i < 10 && G.dialog && G.dialog.idx < G.dialog.pages.length - 1; i++) G.dialog.idx++;
  const wakeRow = G.dialog.options.find(o => /^Wake/.test(o.label));
  assert.match(wakeRow.label + ' ' + wakeRow.note, /optional/i, 'the wake row is marked optional: ' + wakeRow.label + ' / ' + wakeRow.note);
  G.dialog = null;
  // One of the six convinced: no optional mark anywhere.
  const six = G.residents.find(x => x.authored === 'nico'); r.doubt = 1; r.chosen = false; six.doubt = 3; six.chosen = true;
  put(p, { x: six.x + 20, y: six.y });
  fl = pe.flow();
  assert.equal(fl.who, six); assert.doesNotMatch(fl.text, /optional/, fl.text);
  six.doubt = 1;
});

test('1. walking out a bystander: marked optional, the six still named', () => {
  stageFour();
  const r = bystander();
  r.dazed = true; r.steady = true; r.follow = true;
  put(p, { x: r.x + 10, y: r.y });
  const fl = pe.flow();
  assert.equal(fl.step, 4); assert.equal(fl.who, r);
  assert.match(fl.text, new RegExp(`^Walk ${r.name} \\(optional\\) to the clock tower · next: `), fl.text);
  // Two walking out, one of them of the six: the six one is named, and stays named as they jostle.
  const six = G.residents.find(x => x.authored === 'elias');
  six.dazed = six.steady = six.follow = true;
  put(six, { x: p.x + 60, y: p.y });
  const names = new Set();
  for (let i = 0; i < 6; i++) { put(r, { x: p.x + (i % 2 ? 5 : 90), y: p.y }); put(six, { x: p.x + (i % 2 ? 90 : 5), y: p.y }); names.add(pe.flow().who.name); }
  assert.deepEqual([...names], [six.name], 'the six one is named, steadily: ' + [...names]);
  assert.match(pe.flow().text, new RegExp(`^Walk ${six.name} to `), pe.flow().text);
  six.dazed = six.steady = six.follow = false; r.dazed = r.steady = r.follow = false;
});

test('1. the main objective keeps the six one she was aimed at, across talks with someone optional (review repro)', () => {
  stageFour();
  const six = IDS.map(id => G.residents.find(r => r.authored === id));
  const by = bystander();
  put(p, { x: six[0].x + 10, y: six[0].y });
  assert.equal(pe.flow().who, six[0], 'Cass, the nearest');
  by.chosen = true; by.doubt = 1; pe.aimAt(by);
  assert.equal(pe.flow().who, six[0], 'Petra aside: Cass stays');
  pe.aimAt(six[5]); assert.equal(pe.flow().who, six[5], 'she talks to Mira: Mira');
  pe.aimAt(by);
  const fl = pe.flow();
  assert.equal(fl.who, six[5], 'Petra again: Mira is kept, not Cass: ' + fl.text);
  assert.match(fl.text, new RegExp(`^Talk to ${six[5].name}, [^·]+ · ${by.name} \\(optional\\) is listening  \\(`), fl.text);
  // With the six all up and about, she is named as optional in step 1 too.
  for (const r of six) r.awake = true;
  assert.match(pe.flow().text, new RegExp(`^Talk to ${by.name} \\(optional\\), `), pe.flow().text);
  by.doubt = 3;
  assert.match(pe.flow().text, new RegExp(`^Wake ${by.name} \\(optional\\) · 1 ${'Watcher'} will come`), 'no six left to name: the wave instead');
  for (const r of six) r.awake = false;
  by.doubt = 1; by.chosen = false; pe.aimAt(null);
});

/* ---------- 3: Continue keeps the pistol ---------- */

test('3. the pistol and its shots survive a checkpoint; an older save has none; a bad one is bounded', () => {
  p.hadGun = true; p.ammo = 5;
  const back = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
  assert.equal(back.wren.hadGun, true); assert.equal(back.wren.ammo, 5);
  const old = CP.clean({ v: 1, stage: 4, wren: { coins: 3, shifts: 0, plays: 0 } });
  assert.equal(old.wren.hadGun, false); assert.equal(old.wren.ammo, 0);
  const bad = CP.clean({ v: 1, stage: 4, wren: { coins: 3, hadGun: 'yes', ammo: 1e9 } });
  assert.equal(bad.wren.hadGun, false, 'only a true boolean'); assert.equal(bad.wren.ammo, 0, 'no gun, no shots');
  const big = CP.clean({ v: 1, stage: 4, wren: { hadGun: true, ammo: 1e9 } });
  assert.equal(big.wren.ammo, 8, 'shots are bounded');
  // And Continue gives them back.
  p.hadGun = false; p.ammo = 0;
  Object.assign(p, back.wren);
  assert.equal(p.hadGun, true); assert.equal(p.ammo, 5);
  p.hadGun = false; p.ammo = 0;
});

test('3. a Trial\'s pistol never reaches the save: it is saved as it stood before the run', async () => {
  const M = await import(S + 'mastery.js');
  p.hadGun = true; p.ammo = 8;                    // what the Trial handed her
  M.MS.run = { snap: { kills: 0, strikes: 0, slack: 60, tips: {}, coins: 4, hadGun: false, ammo: 0 } };
  try {
    const back = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
    assert.equal(back.wren.hadGun, false); assert.equal(back.wren.ammo, 0);
    M.MS.run.snap.hadGun = true; M.MS.run.snap.ammo = 3;
    const back2 = CP.clean(JSON.parse(JSON.stringify(CP.capture())));
    assert.equal(back2.wren.hadGun, true); assert.equal(back2.wren.ammo, 3);
  } finally { M.MS.run = null; p.hadGun = false; p.ammo = 0; }
});

/* ---------- 4: Max does not offer a blocked switch ---------- */

function camOnHer() {
  for (const c of H.CAMS) for (let d = 70; d <= 220; d += 15) {
    const spot = { x: c.x + Math.cos(c.aim) * d, y: c.y + Math.sin(c.aim) * d };
    if (!world.walkPx(spot.x, spot.y)) continue;
    put(p, spot);
    c.look = c.aim; c.frozen = 0;
    if (H.camSees(c, p)) return c;
  }
  return null;
}
function camWarn(c) {
  G.tick = null; G.tickLine = null; G.hacks.cool.cam = 0;
  c.spot = 0; c.gap = 0;
  c.ph = -G.wt * 6.283 / H.HK.camPeriod;     // looking straight down its aim
  for (let i = 0; i < 12 && !G.tickLine; i++) { H.updateHacks(0.1); }
  return G.tickLine;
}

test('4. the camera warning: Max on the line when she can switch; otherwise his hack, or out of its sight', () => {
  stageFour();
  G.op.unlocked = true; G.op.down = 0; G.op.slack = 100; G.story.maxNamed = true;
  G.realm = 'sim'; G.control = 'wren'; G.registrar = null; G.swapCd = 0; G.ushers = []; G.ents = G.ents.filter(e => e.kind !== 'usher');
  p.auto = false; p.ko = 0; p.hidden = false; p.away = false; G.wt = G.wt || 0;
  const c = camOnHer();
  assert.ok(c, 'a camera with her in shot');
  P.resetPace();
  assert.equal(SW.whyNot(p), null);
  assert.match(camWarn(c).text, /\{tick\}/, 'free to switch: he asks to be put on');
  // A passing reason (mid-vault) does not swing it.
  p.vault = { t: 0 }; assert.equal(SW.whyNot(p)?.code, 'move');
  assert.match(camWarn(c).text, /\{tick\}/, 'a vault is not a reason to say something else'); p.vault = null;
  // Put on, he could not loop it anyway (no hack time): not "put me on and I will loop it".
  G.op.slack = 0;
  assert.doesNotMatch(camWarn(c).text, /\{tick\}|\{ask1\}/, 'no false promise with no hack time'); G.op.slack = 100;
  // The Warden is on her: the switch is shut. He offers the hack she can ask for from the street.
  G.registrar = { alive: true, leaving: false, kind: 'registrar', x: p.x + 400, y: p.y, hp: 10, maxHp: 10 }; G.wardenWait = false;
  assert.equal(SW.whyNot(p)?.code, 'warden');
  let line = camWarn(c);
  assert.doesNotMatch(line.text, /\{tick\}/, 'no switch offered while it is shut: ' + line.text);
  assert.equal(line.text, 'Camera on you. Press {ask1} and I will loop it.', 'the street-side Freeze Camera instead');
  // Nothing he can do from here (no hack time): get out of its sight.
  G.op.slack = 0;
  line = camWarn(c);
  assert.doesNotMatch(line.text, /\{tick\}|\{ask1\}/, line.text);
  assert.match(line.text, /sight/i, line.text);
  G.op.slack = 100; G.registrar = null;
});

test('4. a queued switch offer is checked again when it reaches the screen', () => {
  const c = camOnHer();
  G.t += 120;                              // (he said it a moment ago, in the test above: not again so soon)
  P.resetPace(); P.paceBeat();
  // Max is mid-sentence: the camera warning waits behind it.
  G.tickLine = { text: 'A long line of his that nobody has read yet, still going on and on.', until: G.t + 10, t0: G.t };
  P.stamp(G.tickLine, 'tickLine'); G.tickLine.shown = true; G.tickLine.seen = 0;
  G.hacks.cool.cam = 0; c.spot = 0; c.gap = 0; c.ph = -G.wt * 6.283 / H.HK.camPeriod;
  for (let i = 0; i < 12 && !P.queued('tickLine').length; i++) { P.paceBeat(); H.updateHacks(0.1); }
  const q = P.queued('tickLine')[0];
  assert.ok(q && /\{tick\}/.test(q.text), 'the offer is waiting: ' + (q && q.text));
  // Before it is shown the Warden comes for her: the offer must not reach the screen.
  G.registrar = { alive: true, leaving: false, kind: 'registrar', x: p.x + 400, y: p.y, hp: 10, maxHp: 10 };
  G.tickLine.until = G.t;                  // his line is over
  P.paceLines(0.1, { tickLine: true });
  assert.ok(!(G.tickLine && /\{tick\}/.test(G.tickLine.text) && G.tickLine.until > G.t && !G.tickLine.dropped), 'the stale offer was dropped: ' + G.tickLine?.text);
  G.registrar = null;
});

test('4. a camera warning on screen is not cut off by a passing moment; it goes once it has stopped holding a second', () => {
  const c = camOnHer();
  G.t += 120; G.registrar = null; G.op.slack = 100;
  P.resetPace(); P.paceBeat();
  G.tickLine = null;
  G.hacks.cool.cam = 0; c.spot = 0; c.gap = 0; c.ph = -G.wt * 6.283 / H.HK.camPeriod;
  for (let i = 0; i < 12 && !G.tickLine; i++) { P.paceBeat(); H.updateHacks(0.1); }
  const line = G.tickLine;
  assert.match(line.text, /\{tick\}/);
  P.paceLines(0.1, { tickLine: true }); assert.ok(line.shown, 'on screen');
  // The Warden steps in for half a second, then is gone: the line stays.
  G.registrar = { alive: true, leaving: false, kind: 'registrar', x: p.x + 400, y: p.y, hp: 10, maxHp: 10 };
  for (let i = 0; i < 5; i++) { G.t += 0.1; P.paceLines(0.1, { tickLine: true }); }
  assert.ok(!line.dropped, 'half a second: still up');
  G.registrar = null;
  for (let i = 0; i < 3; i++) { G.t += 0.1; P.paceLines(0.1, { tickLine: true }); }
  assert.ok(!line.dropped && G.tickLine === line, 'and it carries on');
  // Shut for good: it goes, a little over a second later.
  G.registrar = { alive: true, leaving: false, kind: 'registrar', x: p.x + 400, y: p.y, hp: 10, maxHp: 10 };
  for (let i = 0; i < 8; i++) { G.t += 0.1; P.paceLines(0.1, { tickLine: true }); }
  assert.ok(!line.dropped, '0.8 s: not yet');
  for (let i = 0; i < 4; i++) { G.t += 0.1; P.paceLines(0.1, { tickLine: true }); }
  assert.ok(line.dropped, 'over a second: dropped');
  G.registrar = null;
});

/* ---------- 5: a mouse click on a choice ---------- */

test('5. a desktop click on an enabled choice runs it; a click that began before the choices does not; number keys stay', async () => {
  const T = await import(S + 'touch.js');
  const { dialog: drawDialog } = await import(S + 'ui/screens.js');
  const { zones, clearZones } = await import(S + 'ui/zones.js');
  const { useDevice, shouldRelease, letGo, relockDue, tryRelock } = await import(S + 'input.js');
  useDevice('keys');
  const noop = () => {};
  const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 8 }), createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) }, { get: (o, k) => o[k] ?? noop });
  let chose = null, clock = 50000;
  const real = performance.now; performance.now = () => clock;
  const pick = i => () => { chose = i; G.dialog = null; };
  const open = (pages = ['Well?']) => { chose = null; G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages, options: [{ label: 'Yes', fn: pick(0) }, { label: 'Give 2 coins', disabled: true, fn: pick(1) }, { label: 'No', fn: pick(2) }] }; };
  const draw = () => { clearZones(); drawDialog(ctx, 1000, 600, false); };
  const row = i => { const z = zones().find(z => z.key === 'choice' + i); return { x: z.x + z.w / 2, y: z.y + z.h / 2 }; };
  try {
    open(); draw(); updateDialog(); clock += 500;
    assert.ok(shouldRelease(), 'a captured mouse is let go over the choices, so the pointer can reach them');
    T.mouseDown(row(2).x, row(2).y); T.mouseUp(row(2).x, row(2).y); updateDialog(); endFrame();
    assert.equal(chose, 2, 'a click on No takes No');
    open(); draw(); updateDialog(); clock += 500;
    T.mouseDown(row(1).x, row(1).y); T.mouseUp(row(1).x, row(1).y); updateDialog(); endFrame();
    assert.ok(chose === null && G.dialog, 'a locked choice is not taken');
    // A click that went down on the page before the choices (it turned that page) does not choose on its way up.
    open(['First.', 'Well?']); draw();
    T.mouseDown(300, 100); pressed.add('Mouse0'); updateDialog(); endFrame();
    assert.equal(G.dialog.idx, 1, 'a click still turns an ordinary page');
    draw(); clock += 500;
    T.mouseUp(row(0).x, row(0).y); updateDialog(); endFrame();
    assert.ok(chose === null && G.dialog, 'not a fresh click: nothing chosen');
    pressed.add('Digit1'); updateDialog(); endFrame();
    assert.equal(chose, 0, 'the number keys still choose');
    // A press held while the talk is swapped for another: its release does nothing in the new one.
    open(); draw(); updateDialog(); clock += 500;
    T.mouseDown(row(0).x, row(0).y);
    open(); draw(); updateDialog(); clock += 500;
    T.mouseUp(row(0).x, row(0).y); updateDialog(); endFrame();
    assert.ok(chose === null && G.dialog, 'a release after the swap chooses nothing');
    // The mouse over a row lights it (a locked one is not lit).
    assert.equal(T.mouseHover(row(2).x, row(2).y), 2); assert.equal(G.dialog.hover, 2);
    assert.equal(T.mouseHover(row(1).x, row(1).y), null, 'a locked row is not lit');
    // Let go over the choices, the capture comes back with the first move of the mouse once they have closed.
    let asked = 0;
    const cv = { requestPointerLock() { asked++; } };
    const doc = { pointerLockElement: cv, exitPointerLock() { doc.pointerLockElement = null; } };
    const real3d = G.is3d; G.is3d = true;
    assert.ok(letGo(doc)); assert.ok(relockDue());
    assert.equal(tryRelock(cv), false, 'not while the choices are up'); assert.equal(asked, 0);
    G.dialog = null;
    assert.equal(tryRelock(cv), true); assert.equal(asked, 1, 'taken back');
    assert.equal(tryRelock(cv), false, 'once');
    // Let go for the pause instead: not taken back.
    doc.pointerLockElement = cv; G.help = true; assert.ok(letGo(doc)); assert.ok(!relockDue());
    G.help = false; G.is3d = real3d;
  } finally { performance.now = real; G.dialog = null; }
});

/* ---------- 6: the wipe confirm ---------- */

test('6. wiping what Control learned: armed on real time, shown on the page, disarmed off the page', async () => {
  const L = await import(S + 'mind/learn.js');
  const page = () => L.learnedNotes().find(r => r[0] === 'Forget')[1];
  const plain = page();
  let now = 1000;
  L.HALL.fights = 7;
  assert.equal(L.wipeKey(3, now), 'armed');
  assert.notEqual(page(), plain, 'the page shows it is armed: ' + page());
  assert.match(page(), /again/i);
  // Game time stands still on the notes; real time does not. Four real seconds later it has expired.
  now += 4000; L.watchWipe(true, 3, now);
  assert.equal(page(), plain, 'expired: the page is back to normal');
  assert.equal(L.wipeKey(3, now), 'armed', 'so this press arms it again, it does not wipe');
  assert.equal(L.HALL.fights, 7);
  // Leaving the page disarms it.
  L.watchWipe(true, 4, now + 100);
  assert.equal(L.wipeKey(4, now + 200), 'armed', 'another page: armed afresh');
  L.watchWipe(false, 4, now + 300);
  assert.equal(L.wipeKey(4, now + 400), 'armed', 'notes closed and opened: armed afresh');
  // Twice inside three seconds on the same page: wiped.
  assert.equal(L.wipeKey(4, now + 1500), 'wiped');
  assert.equal(L.HALL.fights, 0);
  assert.equal(page(), plain);
});

/* ---------- 7: a failed autosave ---------- */

test('7. a failed autosave: one quiet status, retries after 5, 10, 20, 40 s, cleared once a write lands', () => {
  G.over = null; G.fade = null; p.ko = 0; G.started = true;
  const tries = [];
  const real = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (k, v) => { tries.push(G.t); throw new Error('full'); };
  try {
    CP.checkpoint();
    for (let i = 0; i < 60; i++) { G.t += 0.05; CP.updateCheckpoint(0.05); }
    assert.equal(tries.length, 1, 'the checkpoint was tried');
    assert.equal(G.saveFail, true, 'the status is up');
    assert.equal(CP.saveStatus(), 'Progress not saved');
    for (let i = 0; i < 4000; i++) { G.t += 0.05; CP.updateCheckpoint(0.05); }
  } finally { globalThis.localStorage.setItem = real; }
  const gaps = tries.slice(1).map((t, i) => Math.round(t - tries[i]));
  assert.deepEqual(gaps.slice(0, 4), [5, 10, 20, 40], 'the waits: ' + gaps);
  assert.ok(gaps.slice(4).length && gaps.slice(4).every(g => g === 60), 'then once a minute: ' + gaps.slice(4));
  // The disk takes it again: the next try clears the status.
  for (let i = 0; i < 1400 && G.saveFail; i++) { G.t += 0.05; CP.updateCheckpoint(0.05); }
  assert.ok(!G.saveFail, 'cleared'); assert.equal(CP.saveStatus(), '');
  assert.ok(mem.get(CP.SAVE_KEY), 'and the save is there');
});

/* ---------- 8: the ending's restart ---------- */

test('8. the ending says Return to title (New Game and its confirm stay on the title)', async () => {
  const SC = await import(S + 'ui/screens.js');
  assert.equal(SC.RESTART_WORD, 'RETURN TO TITLE');
  const drawn = [];
  const noop = () => {};
  const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 8 }), fillText: s => drawn.push(String(s)), createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) }, { get: (o, k) => o[k] ?? noop });
  G.over = { win: true, title: 'THE DOOR IS OPEN', lines: ['It is done.'] };
  try { SC.ending(ctx, 1000, 600); } finally { G.over = null; }
  assert.ok(drawn.some(s => /RETURN TO TITLE/i.test(s)), 'drawn: ' + drawn.filter(s => /AGAIN|TITLE/i.test(s)));
  assert.ok(!drawn.some(s => /START AGAIN/i.test(s)));
  // A long ending turns pages: NEXT keeps clear of the longer words (a wide font: 11 px a letter).
  const wide = new Proxy({ measureText: s => ({ width: String(s).length * 11 }) }, { get: (o, k) => o[k] ?? noop });
  G.over = { win: true, title: 'LONG', lines: Array.from({ length: 120 }, (_, i) => 'A long line of the ending, number ' + i + '.') };
  try { SC.ending(wide, 1280, 720); assert.ok(G.over.nextX >= G.over.restartEnd + 40, `NEXT starts clear of RETURN TO TITLE: ${G.over.nextX} vs ${G.over.restartEnd}`); } finally { G.over = null; }
});

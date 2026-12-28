// Batch H stream A, guidance and messages (run9/briefs/uxA-guidance.md): one banner at a time by importance, lessons
// that end quietly when the story moves on, lessons that agree with the objective, the new-moves chips, the Warden's
// objective, Max not repeating himself, the street's news kept to the background, and the objective naming one person
// and where they are. Every test here fails on the code before it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = 11;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const S = new URL('../src/', import.meta.url).href;
const { G, emit, feed, streetFeed, AMBIENT_GAP } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { useDevice } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory, wardenLine } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const PS = await import(S + 'persuade.js');
const TK = await import(S + 'tick.js');
const BN = await import(S + 'banners.js');
const LN = await import(S + 'lessons.js');
const NM = await import(S + 'ui/newmoves.js');
const { takeTurns, turn } = await import(S + 'ui/notices.js');
const { LS, DEFS } = LN;

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
const p = G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(p); G.byId.set('player', p);
ag.spawnResidents(24); ag.spawnOda(); initHall(); initStory();
Object.assign(G, { started: true, realm: 'sim', control: 'wren', stage: 4, dialog: null, fade: null });
G.op.unlocked = true; G.op.auto = true;

function fresh() {
  BN.resetBanners(); LN.initLessons(); LS.on = true; LS.mode = 'teach';
  G.ushers.length = 0; G.feed.length = 0; G.dialog = null; G.stage = 4; G.realm = 'sim'; G.control = 'wren'; G.watch = null;
  G.story = {}; G.freed = []; G.beat = null; G.stand = null; G.tickLine = null; G.tallyLine = null; G.thought = null; G.banner = null; G.registrar = null;
  G.rank = 0; G.op.down = 0; TK.initTick(); useDevice('keys');
  for (const r of G.residents) { r.follow = false; r.dazed = false; r.awake = false; r.chosen = false; }
  G.t += 100;
}
const lessonsFor = (secs, dt = 0.1) => { for (let t = 0; t < secs; t += dt) { G.t += dt; LN.updateLessons(dt); } };
const bannersFor = secs => { for (let t = 0; t < secs; t += 0.1) { G.t += 0.1; BN.updateBanners(); } };
const sixer = id => G.residents.find(r => r.authored === id);

/* ---------- 1. banners: one at a time, by importance ---------- */

test('an urgent banner takes the screen from a teaching one, which comes back after with all of its time', () => {
  fresh();
  BN.banner({ title: 'FLYING KICK', text: 'x' }, 'teach');
  assert.equal(G.banner.title, 'FLYING KICK');
  bannersFor(1);
  assert.equal(BN.banner({ title: 'CONTROL HEARD · 1 Watcher coming for Anouk', text: 'y' }, 'urgent'), true);
  assert.match(G.banner.title, /^CONTROL HEARD/, 'urgent: at once');
  assert.ok(BN.bannerQueued(/FLYING KICK/), 'the teaching banner waits, not lost');
  bannersFor(6.1);
  assert.equal(G.banner.title, 'FLYING KICK', 'back once the urgent one is done');
  const t0 = G.banner.t0;
  bannersFor(5.5);
  assert.equal(G.banner.title, 'FLYING KICK'); assert.equal(G.banner.t0, t0, 'and it gets its whole six seconds');
});

test('a rescue\'s news takes the screen from a lesson banner; news waits behind news; old news is not shown again', () => {
  fresh();
  BN.banner({ title: 'STOP', text: 'x' }, 'teach'); bannersFor(0.8);
  BN.banner({ title: 'ANOUK IS STEADY', text: 'y' }, 'news');
  assert.equal(G.banner.title, 'ANOUK IS STEADY');
  BN.banner({ title: 'BAS IS AWAKE', text: 'z' }, 'news');
  assert.equal(G.banner.title, 'ANOUK IS STEADY', 'news does not cut news short');
  bannersFor(6.1); assert.equal(G.banner.title, 'BAS IS AWAKE', 'news before the lesson banner');
  bannersFor(6.1); assert.equal(G.banner.title, 'STOP');
  // An urgent banner over unread news: the news comes back after it (review: it was dropped).
  fresh();
  BN.banner({ title: 'SUNNIVA WAS PUT BACK TO SLEEP', text: 'x' }, 'news'); bannersFor(1);
  BN.banner({ title: 'CONTROL HEARD · 1 Watcher coming for Petra', text: 'y' }, 'urgent');
  assert.equal(BN.bannersWaiting(), 1);
  // A new emergency over an older one: the new one, now (the older one is not brought back).
  BN.banner({ title: 'RUN', text: 'z' }, 'urgent');
  assert.equal(G.banner.title, 'RUN');
  assert.equal(BN.bannersWaiting(), 1);
  bannersFor(6.1); assert.equal(G.banner.title, 'SUNNIVA WAS PUT BACK TO SLEEP');
});

test('a teaching banner waits out a defence; a banner drawn straight over one is caught and re-queued', () => {
  fresh();
  G.stand = { who: G.residents[0], phase: 'wave' };
  BN.banner({ title: 'PALM STRIKE', text: 'x' }, 'teach');
  assert.equal(G.banner, null, 'not while she is defending someone');
  bannersFor(10); assert.equal(G.banner, null);
  G.stand = null; bannersFor(0.2);
  assert.equal(G.banner.title, 'PALM STRIKE');
  // The gap (src/climax.js) writes G.banner itself: the rank banner under it comes back.
  bannersFor(1);
  G.banner = { title: 'THE GAP', text: '', t0: G.t };
  bannersFor(6.2);
  assert.equal(G.banner.title, 'PALM STRIKE');
});

test('the put-back banner says doubt, as the HUD does', () => {
  fresh();
  const a = G.residents.find(r => !r.bot && !r.authored && !r.kin);
  emit('resettle', a);
  assert.match(G.banner.title, /WAS PUT BACK TO SLEEP$/);
  assert.match(G.banner.text, /doubt/); assert.doesNotMatch(G.banner.text, /\bmarks?\b/);
});

/* ---------- 2. lessons: no scolding after praise ---------- */

test('a lesson the story moved past ends without a word; one whose window ran out still says so', () => {
  fresh();
  G.freed = [{ id: 'r1', role: '' }]; G.story.metArgus = true;
  LN.startLessons('teach'); lessonsFor(6);                    // a calm moment starts it
  assert.equal(LS.active?.id, 'walls');
  G.stage = 5; lessonsFor(0.2);
  assert.equal(LS.active, null);
  assert.ok(!G.feed.some(f => /Another time/.test(f.text)), 'nothing said: ' + G.feed.map(f => f.text).join(' | '));
  // Its window running out is different: Ruth lets it go out loud.
  fresh(); G.freed = [{ id: 'r1', role: '' }]; G.story.metArgus = true; LN.startLessons('teach');
  lessonsFor(6);
  assert.equal(LS.active?.id, 'walls');
  lessonsFor(DEFS.walls.window + 1, 0.5);
  assert.ok(G.feed.some(f => /Another time, then/.test(f.text)));
});

test('the first walk out without Max\'s hacks ends his lesson in silence', () => {
  fresh(); LN.startLessons('teach');
  G.story.metArgus = true; LS.done.home = 2;
  const a = G.residents.find(r => !r.bot && !r.kin);
  a.dazed = a.steady = a.follow = true; emit('steady', a);
  assert.equal(LS.active?.id, 'together');
  G.feed.length = 0; emit('out', a);
  assert.equal(LS.active, null);
  assert.ok(!G.feed.some(f => /Another time|on your own/.test(f.text)), G.feed.map(f => f.text).join(' | '));
});

/* ---------- 3. lessons agree with the objective ---------- */

test('the walls lesson waits until someone is out and Max has been met (or two are out)', () => {
  fresh();
  assert.equal(DEFS.walls.when(), false, 'not in the first minutes of step 4');
  G.freed = [{ id: 'r1', role: '' }];
  assert.equal(DEFS.walls.when(), false, 'one out, and Max still waiting to meet her');
  G.story.metArgus = true; assert.equal(DEFS.walls.when(), true);
  G.story.metArgus = false; G.freed.push({ id: 'r2', role: '' }); assert.equal(DEFS.walls.when(), true);
});

test('the listen card names whoever the objective names', () => {
  fresh(); LN.startLessons('teach');
  const [a, b] = G.residents.filter(r => !r.bot && !r.kin && !r.authored).slice(0, 2);
  for (const r of [a, b]) Object.assign(r, { alive: true, awake: false, out: false, doubt: 1, shutT: 0 });
  emit('talk', a);
  assert.equal(LS.active?.id, 'listen');
  G.flowWho = b; lessonsFor(0.2);
  const s = LN.cardState();
  assert.ok(s.goal.includes(b.name), s.goal);
  assert.doesNotMatch(s.goal, /again/, 'not "again": she has not talked to them yet');
  emit('talk', b); G.flowWho = b; lessonsFor(0.2);
  assert.match(LN.cardState().goal, new RegExp(`Talk to ${b.name} again`));
});

test('in step 3 the objective is the lesson\'s own step', () => {
  fresh(); G.stage = 3; LN.startLessons('teach');
  LN.beginFight();
  const goal = LN.fightGoal();
  assert.ok(goal);
  assert.equal(G.objective, goal);
  assert.equal(LN.cardState().goal, goal);
});

/* ---------- 5. the Warden ---------- */

test('the Warden\'s objective follows the fight, and agrees with the boss bar', () => {
  fresh(); G.stage = 5;
  const K = { alive: true, hp: 300, maxHp: 300 };
  assert.match(wardenLine(K), /dodge in past its big swing, then hit it while it recovers/);
  K.hp = 60; assert.equal(wardenLine(K), 'It will not fall. Let it grab you, then {focus}');
  G.story.filed = true; assert.match(wardenLine(K), /dodge in past its big swing/, 'filed: it can fall now');
  K.kneel = true; assert.match(wardenLine(K), /Hold his hand/);
});

/* ---------- 5, 6. Max ---------- */

test('Max does not say the same thing twice inside 25 seconds, unless answering a press', () => {
  fresh(); G.story.maxNamed = true;
  assert.ok(TK.tickSay('Behind you!'), 'said (tickSay gives the line: Batch I)');
  G.t += 10; assert.equal(TK.tickSay('Behind you!'), false, 'nagging');
  assert.ok(TK.tickSay('Too late for that one.', { again: true }));
  G.t += TK.REPEAT_GAP; assert.ok(TK.tickSay('Behind you!'));
});

test('before Max has said who he is, his scripts\' chatter stays on his console', async () => {
  fresh();
  const { chatterHeld } = await import(S + 'weft_host.js');
  assert.equal(chatterHeld('Max: one coming, south'), true);
  assert.equal(chatterHeld('Max is back at the console.'), false, 'news about him is not his chatter');
  G.story.maxNamed = true; assert.equal(chatterHeld('Max: Holding them. Move!'), false);
  G.story.maxNamed = false; G.stage = 5; assert.equal(chatterHeld('Max: one coming, south'), false);
});

test('one voice at a time on a desktop too: Max first, Control keeping its time', () => {
  fresh();
  const d = { touch: false, real: false };
  G.tallyLine = { text: 'Please do not wake them.', until: G.t + 6 }; G.tickLine = { text: 'Press Tab.', until: G.t + 4, t0: G.t };
  takeTurns(d);
  const left = G.tallyLine.until - G.t;
  for (let i = 0; i < 120; i++) { G.t += 1 / 60; takeTurns(d); }
  assert.ok(turn.hush, 'Control waits while Max talks');
  assert.ok(Math.abs((G.tallyLine.until - G.t) - left) < 0.05, 'losing no time');
  G.tickLine.until = G.t; G.t += 1 / 60; takeTurns(d);
  assert.ok(!turn.hush && turn.voice);
});

/* ---------- 9. the street's news ---------- */

test('the street\'s small news: one row in twenty seconds, none while defending, a loss always', () => {
  fresh(); G.t += 100;
  assert.equal(streetFeed('Ines and Ravi had a row.', 'warn'), true);
  G.t += 5; assert.equal(streetFeed('Greta stole 2 coins from Idris.', 'warn'), false, 'too soon');
  G.t += AMBIENT_GAP; G.stand = { who: G.residents[0] };
  assert.equal(streetFeed('Greta stole 2 coins from Idris.', 'warn'), false, 'not over a defence');
  assert.equal(streetFeed('Maren was disconnected by a Watcher.', 'bad'), true, 'a loss is never background');
  G.stand = null; assert.equal(streetFeed('Greta stole 2 coins from Idris.', 'warn'), true);
});

/* ---------- 4. new moves ---------- */

test('a key just given keeps a small chip until it has been used three times; never more than three chips', () => {
  fresh(); NM.resetNewMoves();
  G.op.unlocked = false; NM.updateNewMoves();
  assert.deepEqual(NM.newMoves(), []);
  G.rank = 4; G.story.rank2 = 2; G.op.unlocked = true; NM.updateNewMoves();
  const chips = NM.newMoves();
  assert.equal(chips.length, NM.SHOWN, 'three at most');
  assert.ok(chips.every(c => / · new$/.test(c.text)));
  assert.ok(chips.some(c => c.id === 'stop'), chips.map(c => c.id).join());
  for (let i = 0; i < 3; i++) emit('stop');
  assert.ok(!NM.newMoves().some(c => c.id === 'stop'), 'used three times: gone');
  assert.match(G.story.mv, /[a-z]3/, 'and saved');
  // Left alone long enough, a chip folds away too.
  const first = NM.newMoves()[0];
  NM.shownFor(NM.LIFE + 1, [first]);
  assert.ok(!NM.newMoves().some(c => c.id === first.id));
  // Read back from the save.
  const mv = G.story.mv; NM.resetNewMoves(); G.story.mv = mv;
  assert.ok(!NM.newMoves().some(c => c.id === 'stop'));
});

/* ---------- 8. the objective ---------- */

test('step 4\'s objective names one person and where they are; a bystander takes it only once she chose them', () => {
  fresh();
  const six = ['cass', 'nico', 'ines', 'bas', 'elias', 'mira'].map(sixer).filter(Boolean);
  for (const r of six) Object.assign(r, { alive: true, awake: false, out: false, away: false, shutT: 0 });
  PS.aimAt(null);
  const fl = PS.flow();
  assert.equal(fl.step, 1);
  assert.match(fl.text, new RegExp(`^Talk to ${fl.who.name}, (at|by|in|on) .+ · ${six.length - 1} more asleep`), fl.text);
  // Walking past others does not move it.
  const who = fl.who; for (let i = 0; i < 5; i++) assert.equal(PS.flow().who, who);
  // A bystander a fright talked round: not the objective, until she talks to them.
  const by = G.residents.find(r => !r.bot && !r.kin && !r.authored);
  Object.assign(by, { alive: true, awake: false, out: false, away: false, doubt: 3, shutT: 0, x: p.x, y: p.y });
  assert.notEqual(PS.flow().who, by);
  by.chosen = true;
  assert.equal(PS.flow().who, by);
  assert.match(PS.flow().text, new RegExp(`^Wake ${by.name}`));
  by.doubt = 1; by.chosen = false;
});

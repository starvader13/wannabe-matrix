// Batch H stream A, the review's findings: step 3's objective after a skip, Max's warnings under a banner, banners in a
// row leaving the voices their turn, the 25 s rule only for chatter, the offer's clock held with its line, Max saying
// who he is first, the place word, what a reload keeps (chips, chosen, the camp's relayed news, unread teaching
// banners), and the lesson card saying why it waits.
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
const { initStory, fightObjective, fightLine } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const PS = await import(S + 'persuade.js');
const TK = await import(S + 'tick.js');
const BN = await import(S + 'banners.js');
const LN = await import(S + 'lessons.js');
const NM = await import(S + 'ui/newmoves.js');
const { takeTurns, turn, messages, slots } = await import(S + 'ui/notices.js');
const CP = await import(S + 'checkpoint.js');
const CAMP = await import(S + 'camp.js');
const { Nm } = await import(S + 'names.js');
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

const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const desk = { touch: false, real: false, fg: '#fff', accent: '#fff', still: true };
// (takeTurns times itself from its last call: primed once after a jump in G.t.)
const prime = () => takeTurns(desk);
const frames = (n, d = desk) => { for (let i = 0; i < n; i++) { G.t += 1 / 30; takeTurns(d); BN.updateBanners(); } };

test('step 3: after Skip this lesson the objective goes back to the plain fight line, not the last step\'s words', () => {
  fresh(); G.stage = 3; LN.startLessons('teach'); G.objective = '';
  LN.beginFight(); fightObjective(0.1);
  const step = LN.fightGoal();
  assert.ok(step); assert.equal(G.objective, step);
  LN.skipLesson(); fightObjective(0.1);
  assert.equal(G.objective, fightLine());
  // Ruth talking, a lesson to come: it waits for the step's words (no flash of the plain line).
  fresh(); G.stage = 3; LN.startLessons('teach'); G.objective = ''; G.dialog = { speaker: 'Ruth' };
  for (let i = 0; i < 40; i++) fightObjective(0.1);
  assert.notEqual(G.objective, fightLine(), 'the lesson\'s words, or nothing yet');
  G.dialog = null;
});

test('a warning of Max\'s is drawn under a banner, never held or lost; other lines wait and are marked held', () => {
  fresh(); G.story.maxNamed = true;
  BN.banner({ title: 'CONTROL HEARD · 1 Watcher coming for Anouk', text: 'x' }, 'urgent');
  assert.ok(TK.tickSay('Caller, north. Drop it before it finishes the sentence.', { key: 'caller', gap: 6, urgent: true }));
  const until = G.tickLine.until;
  frames(15);
  assert.ok(turn.banner && turn.now);
  assert.equal(G.tickLine.until, until, 'not held');
  G.tallyLine = { text: 'Please do not wake them.', until: G.t + 5 };
  messages(ctx, 1440, 900, desk, 1, 60);
  assert.ok(slots.some(s => s.who === 'max'), 'his line is on screen under the banner');
  assert.ok(!slots.some(s => s.who === 'control'), 'nothing else');
  // An ordinary line waits for the banner, keeping its time.
  G.tickLine = null; G.t += 10; TK.initTick(); prime();
  BN.banner({ title: 'FLYING KICK', text: 'x' }, 'teach');
  assert.ok(TK.tickSay('Good. Stay high.', { dur: 4 }));
  const left = G.tickLine.until - G.t;
  frames(30);
  assert.ok(!turn.now);
  assert.ok(Math.abs(G.tickLine.until - G.t - left) < 0.05 && G.tickLine.held);
});

test('the interact prompt stays on a desktop under a banner (phones keep the screen clear)', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/ui/field.js', import.meta.url), 'utf8');
  assert.match(src, /!\(turn\.banner && d\.touch\)/);
});

test('banners one after another leave a held line its turn (at most CHAIN_WAIT seconds)', () => {
  fresh(); G.story.maxNamed = true;
  BN.banner({ title: 'FLYING KICK', text: 'x' }, 'teach');
  BN.banner({ title: 'WALL KICK', text: 'y' }, 'teach');
  G.t += 1; TK.tickSay('There are two of them, north.', { dur: 4 });
  frames(6 * 30);                                  // the first banner's time: his line waited under it
  assert.ok(G.tickLine.held && G.t < G.tickLine.until);
  assert.equal(G.banner.title, 'FLYING KICK');
  frames(10);
  assert.ok(!turn.banner, 'the screen is the voice\'s now');
  frames(4 * 30);
  assert.equal(G.banner.title, 'WALL KICK', 'and then the next banner');
  // A line that will not end does not hold the banners up for ever.
  fresh(); G.story.maxNamed = true;
  BN.banner({ title: 'FLYING KICK', text: 'x' }, 'teach'); BN.banner({ title: 'WALL KICK', text: 'y' }, 'teach');
  TK.tickSay('A very long line.', { dur: 60 });
  frames((6 + BN.CHAIN_WAIT + 0.5) * 30);
  assert.equal(G.banner.title, 'WALL KICK');
});

test('the 25 s rule is for chatter: keyed lines keep their own gap; answers and warnings always play', () => {
  fresh(); G.story.maxNamed = true;
  assert.ok(TK.tickSay('Caller, north.', { key: 'caller', gap: 6, urgent: true }));
  G.t += 8; assert.ok(TK.tickSay('Caller, north.', { key: 'caller', gap: 6, urgent: true }), 'its own 6 s gap');
  assert.ok(TK.tickSay('Out of reach.', { key: 'bounce', gap: 2 }));
  G.t += 3; assert.ok(TK.tickSay('Out of reach.', { key: 'bounce', gap: 2 }), 'a press answer with its key');
  assert.ok(TK.tickSay('Seen again. It is going to send someone.', { urgent: true }));
  G.t += 5; assert.ok(TK.tickSay('Seen again. It is going to send someone.', { urgent: true }));
  assert.ok(TK.tickSay('Nice weather.'));
  G.t += 5; assert.equal(TK.tickSay('Nice weather.'), false, 'chatter still waits 25 s');
});

test('an offer held behind a banner keeps its clock too', () => {
  fresh(); G.story.maxNamed = true; prime();
  BN.banner({ title: 'FLYING KICK', text: 'x' }, 'teach');
  TK.tickSay('I can patch you.  Press {offer}.', { dur: 6 });
  G.tick.offer = { id: 'patch', until: G.t + 9, said: G.tickLine };
  const left = G.tick.offer.until - G.t;
  frames(60);
  assert.ok(Math.abs(G.tick.offer.until - G.t - left) < 0.05, 'nine seconds once it can be read');
});

test('Max says who he is with his first line; a warning may come first; only a line that played names him', () => {
  fresh();
  assert.ok(TK.tickSay('Behind you!', { dur: 1.6, key: 'behind', gap: 20, urgent: true }));
  assert.equal(G.tickLine.text, 'Behind you!'); assert.ok(!G.story.maxNamed);
  G.op.down = 5; assert.equal(TK.tickSay('Good. Stay high.'), false); assert.ok(!G.story.maxNamed, 'down: nothing played, not named');
  G.op.down = 0; G.t += 30;
  assert.ok(TK.tickSay('Good. Stay high.'));
  assert.equal(G.tickLine.text, `${Nm.max} here, on your line. Good. Stay high.`); assert.ok(G.story.maxNamed);
  assert.ok(TK.tickSay('Good. Stay high.', { again: true })); assert.equal(G.tickLine.text, 'Good. Stay high.', 'once');
  fresh(); TK.tickSay('First one out.', { intro: `I am ${Nm.max}, the voice in your ear. ` });
  assert.equal(G.tickLine.text, `I am ${Nm.max}, the voice in your ear. First one out.`);
});

test('the place word never says "on the Clock Square"', () => {
  fresh();
  const words = new Set();
  for (let x = 0; x < world.PW; x += 48) for (let y = 0; y < world.PH; y += 96) words.add(PS.placeWord({ x, y }));
  assert.ok(![...words].some(w => /on the Clock Square/.test(w)), [...words].join(' | '));
  assert.ok([...words].some(w => /Clock Square/.test(w)));
});

test('a reload keeps the chips\' time, whom she chose, the news Max passed on, and unread teaching banners', () => {
  fresh(); NM.resetNewMoves(); G.rank = 4; G.story.rank2 = 2; NM.updateNewMoves();
  const c = NM.newMoves()[0];
  NM.shownFor(95, [c]);
  const mv = G.story.mv; NM.resetNewMoves(); G.story.mv = mv;
  NM.shownFor(NM.LIFE - 90, [NM.newMoves().find(x => x.id === c.id)]);
  assert.ok(!NM.newMoves().some(x => x.id === c.id), 'its time on screen carried over: ' + mv);
  // A save from before the strip: what she already had is not "new".
  fresh(); NM.resetNewMoves(); G.rank = 4; G.story.rank2 = 2; delete G.story.mv; G.tips = { switched: true };
  NM.seedKnown(); NM.updateNewMoves();
  assert.deepEqual(NM.newMoves(), []);
  // Whom she chose to talk to.
  fresh();
  const a = G.residents.find(r => !r.bot && !r.kin && !r.authored && /^r\d+$/.test(r.id));
  PS.residentMenu(a); G.dialog = null;
  assert.ok(CP.storyFlags(G.story).ch.includes(a.id));
  // The camp's news Max has passed on.
  const camp = { ...CAMP.cleanCamp({ day: 2 }) }; camp.relayed = new Set(['hungry:2', 'died:r12']);
  const back = CAMP.cleanCamp(CAMP.campSnapshot(camp));
  assert.deepEqual([...back.relayed].sort(), ['died:r12', 'hungry:2']);
  // A teaching banner still to be read.
  fresh();
  BN.banner({ title: 'EVERYONE STOPS', text: 'x' }, 'urgent');
  BN.banner({ title: 'WALL KICK', text: 'Dodge into a wall.' }, 'teach');
  const word = JSON.parse(JSON.stringify(BN.bannersWord()));
  assert.deepEqual(word.map(b => b.title), ['WALL KICK']);
  BN.resetBanners(); G.banner = null;
  BN.bannersBack(BN.cleanBanners(word)); BN.updateBanners();
  assert.equal(G.banner.title, 'WALL KICK');
  assert.deepEqual(BN.cleanBanners([{ title: 3 }, 'x', { title: 'A', text: 'b', evil: 1 }]), [{ title: 'A', text: 'b' }]);
});

test('news pushed off by an urgent banner comes back once; newer news may then cut it short', () => {
  fresh();
  BN.banner({ title: 'NAOKO WAS PUT BACK TO SLEEP', text: 'x' }, 'news'); bannersFor(1);
  BN.banner({ title: 'CONTROL HEARD · 1 Watcher coming for Petra', text: 'y' }, 'urgent');
  bannersFor(6.1);
  assert.equal(G.banner.title, 'NAOKO WAS PUT BACK TO SLEEP');
  BN.banner({ title: 'PETRA IS STEADY', text: 'z' }, 'news');
  assert.equal(G.banner.title, 'PETRA IS STEADY');
  bannersFor(6.1); assert.notEqual(G.banner?.title, 'NAOKO WAS PUT BACK TO SLEEP', 'not a third time');
});

test('a lesson paused by a real Watcher says so on the card', () => {
  fresh(); G.freed = [{ id: 'r1', role: '' }]; G.story.metArgus = true;
  LN.startLessons('teach'); lessonsFor(6);
  assert.equal(LS.active?.id, 'walls');
  const u = { kind: 'usher', alive: true, target: p, x: p.x + 60, y: p.y, atk: { phase: 'idle' } };
  G.ushers.push(u); lessonsFor(0.2);
  assert.ok(LS.active.paused);
  const w = LN.cardWaits();
  assert.ok(w); assert.equal(w.text, `Deal with the ${Nm.watcher} on you first. The lesson waits.`);
  G.ushers.length = 0; lessonsFor(0.2);
  assert.equal(LN.cardWaits(), null);
});

// Batch H stream A (hacks and words): Max's new hacks come in the list's order (1, then 2 and 3 with the first rescue,
// then 4 to 6 once Iris has met him), each said as one short line, a few seconds apart; the unlock reasons are plain
// (no "seam", which is also the log-out stone); the player reads one word for how far a sleeper has slipped, doubt;
// the second asking at the tower does not repeat Control's three pages; Max's meeting keeps one idea to a page.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const W = await import(S + 'weft_host.js');
const H = await import(S + 'hacks.js');
const pe = await import(S + 'persuade.js');
const SP = await import(S + 'script/spine.js');
const fs = await import('node:fs/promises');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true; W.startLoom(); W.updateOperator(0.01);

function reset() {
  G.stage = 4; G.act = 1; G.realm = 'sim'; G.control = 'wren'; G.dialog = null; G.freed = [];
  G.op.unlocked = true; G.op.auto = true; G.op.down = 0; G.arc.runs = 0; G.story.metArgus = false;
  G.feed.length = 0; G.t += 50;
  H.initHacks();
}
const news = () => G.feed.filter(f => /^New: /.test(f.text)).map(f => f.text).reverse();
// Run the hack clock for s seconds of game time, a tenth at a time.
function run(s) { for (let i = 0; i < s * 10; i++) { G.t += 0.1; H.updateHacks(0.1); } }

test('unlocks come in the list\'s order: 1 on the line, 2 and 3 with the first rescue, 4 to 6 with the meeting', () => {
  reset();
  const open = () => H.ORDER.filter(H.unlocked).map(id => H.HACKS[id].n);
  assert.deepEqual(open(), [1]);
  G.freed = [{ id: 'r1' }];
  assert.deepEqual(open(), [1, 2, 3], 'the first rescue');
  G.story.metArgus = true;
  assert.deepEqual(open(), [1, 2, 3, 4, 5, 6], 'met Max');
  // An older save that had doors by the second act or a seam run keeps them (nothing it had is taken away).
  reset(); G.act = 2; assert(H.unlocked('door'));
  reset(); G.arc.runs = 1; assert(H.unlocked('door'));
  reset(); G.act = 3; assert(H.unlocked('traffic'));
});

test('the unlock reasons are plain, and none says "seam"', () => {
  for (const id of H.ORDER) {
    assert.doesNotMatch(H.UNLOCKS[id], /seam|act\b/, id);
    assert.doesNotMatch(H.HACKS[id].from, /seam|act\b/, id);
  }
  assert.equal(H.UNLOCKS.door, 'after your first rescue');
});

test('each new hack is one short line, "New: {ask5} Mask", and the next waits NEWS_GAP seconds', () => {
  reset();
  run(0.2);
  assert.deepEqual(news(), [`New: {ask1} Freeze camera · ask ${'Max'} by number`], 'the first says how to ask');
  G.freed = [{ id: 'r1' }]; G.story.metArgus = true;
  run(1);
  assert.equal(news().length, 1, 'the next waits its gap');
  run(H.NEWS_GAP);
  assert.equal(news().length, 2, 'one at a time');
  assert.equal(news()[1], 'New: {ask2} Open door');
  run(H.NEWS_GAP * 5);
  assert.deepEqual(news().slice(2), ['New: {ask3} Stop traffic', `New: {ask4} ${H.HACKS.notice.label.charAt(0)}${H.HACKS.notice.label.slice(1).toLowerCase()}`, 'New: {ask5} Mask', 'New: {ask6} Door out']);
  for (const t of news()) assert.ok(t.length < 50, 'short: ' + t);
  // Spaced: never two in the same few seconds.
  const times = G.feed.filter(f => /^New: /.test(f.text)).map(f => f.t).sort((a, b) => a - b);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= H.NEWS_GAP - 1e-6, 'spaced out');
});

test('a scene up holds the next line; a hack taken away before it was said is not news', () => {
  reset(); run(0.2);
  G.freed = [{ id: 'r1' }];
  G.dialog = { pages: ['x'], idx: 0 };
  run(H.NEWS_GAP * 3);
  assert.equal(news().length, 1, 'nothing while a scene is up');
  G.dialog = null; G.freed = [];               // (a reload to before the rescue)
  run(H.NEWS_GAP * 3);
  assert.equal(news().length, 1, 'not said once it is gone again');
});

test('one word for it: doubt (not marks, not convinced)', async () => {
  for (const l of SP.ESCORT) assert.doesNotMatch(l, /\bmarks?\b|convinced/i, l);
  assert.ok(SP.ESCORT.some(l => /doubt/.test(l)), 'Ruth names doubt');
  const src = await fs.readFile(new URL('../src/persuade.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /note: a\.doubt >= 3 \? 'convinced'/);
  assert.doesNotMatch(src, /float\(a, 'convinced'\)/);
  // Full doubt says so in the feed, in those words.
  const a = G.residents.find(r => !r.bot && !r.kin && !r.authored && !r.awake);
  a.doubt = 2; G.feed.length = 0; G.stage = 4;
  pe.addDoubt(a, 1);
  assert.equal(G.feed[0].text, `${a.name}: doubt 3/3. They will wait for you to wake them.`);
});

test('asked again at the tower: not the clock, not Control\'s three pages again; Ruth is back in seconds, not a minute', () => {
  const again = SP.CHOICE_AGAIN.map(p => p[1]);
  for (const p of SP.CHOICE.slice(3, 5).concat(SP.CHOICE.slice(6, 10))) assert.ok(!again.includes(p[1]), 'not repeated: ' + p[1]);
  assert.ok(again.length <= 3);
  assert.ok(SP.STAY_RETURN <= 20);
});

test('Max\'s meeting: the keys, and the offer and its cost, on pages of their own', () => {
  const pages = SP.ARGUS_MEET.map(p => p[1]);
  const keys = pages.find(t => /\{ask1\}/.test(t)), offer = pages.find(t => /\{offer\}/.test(t));
  assert.ok(keys && offer && keys !== offer);
  for (const t of pages) assert.ok(t.length <= 130, 'one short idea a page: ' + t);
});

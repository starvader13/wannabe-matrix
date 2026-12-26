// The six authored sleepers (story treatment §5, src/script/rescues.js, src/rescues.js, src/persuade.js): who they
// are, what each rescue asks of Iris, and what the story remembers in G.story.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const { G, emit } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, endFrame } = await import(S + 'input.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { hooks } = await import(S + 'combat.js');
const { initStory, updateStory } = await import(S + 'story.js');
const { initHall, hall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const { updateDialog } = await import(S + 'ui.js');
const pe = await import(S + 'persuade.js');
const rs = await import(S + 'rescues.js');
const { CAMS } = await import(S + 'hacks.js');
const { SLEEPERS, IDS, SLOT, THINK } = await import(S + 'script/rescues.js');
const { appearance } = await import(S + 'people_look.js');

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true; G.stage = 4; G.op.unlocked = true;
const p = G.player;

const who = id => G.residents.find(r => r.authored === id && !r.bot);
const put = (e, s) => { e.x = s.x; e.y = s.y; e.kx = e.ky = 0; e.path = null; };
// A fresh conversation with one of the six, wherever they are: the menu as Iris would open it.
function fresh(id, extra = {}) {
  const a = who(id);
  Object.assign(a, { doubt: undefined, awake: false, dazed: false, out: false, alive: true, dying: 0, away: false, stun: 0, shutT: 0, marksDue: [], greeted: false, nudged: false, argusSpoke: false, heardArgus: false }, extra);
  pe.residentMenu(a); G.dialog = null;          // ensure() sets them up
  Object.assign(a, { greeted: false, heardArgus: false, marksDue: [] }, extra);
  return a;
}
const open = a => { G.dialog = null; put(p, { x: a.x + 20, y: a.y }); pe.residentMenu(a); return G.dialog; };
const opt = re => G.dialog.options.find(o => re.test(o.label));
const pick = re => { const o = opt(re); assert(o, 'no option ' + re + ' in ' + G.dialog.options.map(o => o.label).join(' | ')); assert(!o.disabled, `${re} disabled: ${o.note}`); o.fn(); };
const reset = () => { G.story = { maxNamed: true }; G.dialog = null; G.stand = null; G.stage = 4; G.realm = 'sim'; for (const u of G.ushers) u.alive = false; G.ushers = []; };

test('the six are fixed people in fixed slots, each with their own hold and camp job', () => {
  for (const id of IDS) {
    const a = G.residents[SLOT[id]];
    assert.equal(a.authored, id); assert.equal(a.name, SLEEPERS[id].name); assert.equal(ag.traitName(a), SLEEPERS[id].trait);
    assert(a.restless);
  }
  assert.equal(G.residents.filter(r => r.restless).length, 6, 'no random pool on top of the six');
  assert.equal(G.residents[1].friend, true, 'Cass is the friend Control wipes');
  assert.equal(who('nico').work, world.places.cafe[0], 'Nico works the café');
  const looks = new Set(IDS.map(id => { const l = appearance({ kind: 'resident', name: SLEEPERS[id].name }); return l.model + l.top; }));
  assert.equal(looks.size, 6, 'no two of them look alike');
});

test('the objective names who to talk to, where they are, and how many more are asleep', () => {
  reset();
  for (const id of IDS) fresh(id);
  // (Batch H: one name, the marker's, and a place, not the six names with none.)
  assert.match(pe.flow().text, /^Talk to (Cass|Nico|Ines|Bas|Elias|Mira), (at|by|in|on) [^·]+ · 5 more asleep/);
  const first = pe.flow().who;
  first.awake = true;
  assert.match(pe.flow().text, /^Talk to (Cass|Nico|Ines|Bas|Elias|Mira), [^·]+ · 4 more asleep/);
  assert.notEqual(pe.flow().who, first);
  first.awake = false;
});

test('one of the six cannot be disconnected; anyone else can, and Max says which cot went quiet', () => {
  reset(); G.op.down = 0;
  const cass = fresh('cass');
  cass.hp = 1; hooks.onHit(p, Object.assign(cass, { hp: 0 }));
  assert(cass.alive && !cass.dying && cass.hp > 0 && cass.stun > 0, 'Cass is down, dazed, not gone');
  assert(!(G.story.silent || []).length);
  const other = G.residents.find(r => !r.authored && !r.kin && !r.bot && hall.cots.some(c => c.res === r));
  other.hp = 0; hooks.onHit(p, other);
  assert(other.dying > 0);
  assert.deepEqual(G.story.silent, [other.name]);
  const n = hall.cots.findIndex(c => c.res === other) + 1;
  assert.equal(G.tickLine.text, `Line's gone quiet on cot ${n}. That was a person, Iris.`);
  Object.assign(other, { dying: 0, hp: other.maxHp });
});

test('Cass: no case to make; a coffee at the café earns her trust, and the sky is her oddity', () => {
  reset();
  const cass = fresh('cass', { forgot: true, wiped: false });
  cass.rel.set('player', 70);
  updateStory(0);                       // Lethe's wipe reaches the friendship
  assert.equal(cass.rel.get('player'), 0);
  put(cass, { x: 40, y: 40 });
  open(cass);
  assert.deepEqual(G.dialog.speakers, ['Cass', THINK], 'the first time, Iris has a thought');
  assert.equal(G.dialog.pages[1], SLEEPERS.cass.think);
  assert(opt(/^Make your case/).disabled); assert.equal(opt(/^Make your case/).note, SLEEPERS.cass.noCase);
  assert.equal(opt(/^Point at it/).note, 'the sky');
  assert(opt(/^Give 2 coins/), 'away from the café a gift is a gift');
  const cafe = world.places.cafe[0];
  put(cass, { x: cafe.door.x, y: cafe.door.y + 30 }); open(cass); p.coins = 10;
  pick(/^Buy her a coffee/);
  assert(cass.trusted); assert.equal(cass.doubt, 2); assert.equal(G.dialog.pages[0], SLEEPERS.cass.coffee);
  pick(/^Point at it/);
  assert.equal(cass.doubt, 3);
  assert.deepEqual(G.dialog.pages, [SLEEPERS.cass.sky, SLEEPERS.cass.marks[3]]);
});

test('Nico: his own argument, and the third mark is why it is ten past four', () => {
  reset();
  const nico = fresh('nico'); open(nico);
  assert.equal(G.dialog.pages[0], SLEEPERS.nico.hello);
  pick(/^Make your case/); pick(/Who is paying/);
  assert.equal(nico.doubt, 2); assert(G.dialog.pages.includes(SLEEPERS.nico.marks[2]));
  pe.addDoubt(nico, 1);
  open(nico);
  assert.deepEqual(G.dialog.speakers, ['Nico', THINK], 'a mark reached away from her speaks first next time');
  assert.equal(G.dialog.pages[1], SLEEPERS.nico.marks[3][1][1]);
});

test('Ines: the question at her third mark; the lie lets her go with no Watchers, and is remembered', () => {
  reset();
  for (const lie of [false, true]) {
    G.story = {};
    const ines = fresh('ines', { doubt: 2 }); open(ines);
    pe.addDoubt(ines, 1); open(ines);
    assert.equal(G.dialog.pages[G.dialog.pages.length - 1], SLEEPERS.ines.marks[3]);
    assert.deepEqual(G.dialog.options.map(o => o.label), [SLEEPERS.ines.truth.label, SLEEPERS.ines.lie.label], 'no wake until she has an answer');
    pick(lie ? /waiting outside/ : /the truth/);
    assert.equal(G.story.inesLie, lie);
    assert.deepEqual(G.dialog.speakers, lie ? ['Iris', 'Control'] : ['Iris', 'Ines']);
    const w = opt(/^Wake/);
    assert.equal(w.label, lie ? 'Wake her · Control will send no one' : `Wake them · Control will send ${pe.waveSize()} Watcher${pe.waveSize() > 1 ? 's' : ''}`);
    if (lie) {
      w.fn(); p.channel.done();
      assert(ines.dazed && ines.steady && ines.letGo && !G.stand, 'awake, steady, nobody coming');
      ines.insideT = 40; pe.updateStand(0.1); assert(!G.ushers.some(u => u.alive && u.target === ines), 'and nobody comes later either');
    }
  }
});

test('Ines: Control steps a Watcher out of Tobiah the first time Iris comes near', () => {
  reset();
  const ines = fresh('ines'); ines.tobiahWorn = false;
  put(ines, { x: world.plaza.x, y: world.plaza.y + 80 }); put(p, { x: 40, y: 40 });
  for (let i = 0; i < 80 && !G.residents.some(r => r.tobiah); i++) rs.updateRescues(0.5);
  const t = G.residents.find(r => r.tobiah);
  assert(t && t.bot, 'Tobiah: Control plays him, there is nobody in there');
  put(t, { x: ines.x + 20, y: ines.y }); put(p, { x: ines.x + 100, y: ines.y });
  rs.updateRescues(0.1);
  assert(G.ushers.some(u => u.host === t && u.target === p), 'a Watcher steps out of him, for Iris');
  assert.equal(G.thought.text, SLEEPERS.ines.possessed);
  const n = G.ushers.length; rs.updateRescues(0.1); assert.equal(G.ushers.length, n, 'once');
  emit('out', ines);
  assert(!t.alive, 'he goes when she does');
});

test('Bas: the challenge, and a score that says both of them won', () => {
  reset();
  const bas = fresh('bas', { doubt: 2 });
  put(bas, { x: 40, y: 40 }); open(bas);
  assert(!opt(/^Point at it/), 'his oddity is the machine');
  pick(/Challenge him at Lantern Run/);
  assert.equal(G.dialog.pages[0], SLEEPERS.bas.challenge); assert(!G.dialog.options);
  const arc = bas.arcade; assert(arc);
  assert(!rs.arcadeRun(arc), 'not while he is across town');
  put(bas, { x: arc.door.x, y: arc.door.y + 20 }); G.dialog = null; G.feed.length = 0;
  assert(rs.arcadeRun(arc));
  assert.equal(G.feed.at(-1).text === SLEEPERS.bas.score || G.feed.some(f => f.text === SLEEPERS.bas.score), true);
  assert.equal(bas.doubt, 3);
  assert.deepEqual(G.dialog.pages, [SLEEPERS.bas.scored, SLEEPERS.bas.marks[3]]);
  assert(!rs.arcadeRun(arc), 'once');
});

test('Elias: twice the impatience, no trust, and only Iris\'s word gives the third mark', () => {
  reset();
  const elias = fresh('elias');
  open(elias);
  assert.equal(elias.patience, 4);
  pick(/^Chat/); assert.equal(G.dialog.pages[0], 'I trusted the last one.'); assert(!elias.trusted);
  elias.rel.set('player', 90); pick(/^Give 2 coins/); assert(!elias.trusted, 'trust does nothing');
  pick(/^Make your case/);
  const right = new Set(pe.ARGS.pride.map(x => x[0]));
  // The wrong lines come from the other holds, fresh after each miss: comfort or fear cost him three, the rest two.
  const worse = o => [...pe.ARGS.comfort, ...pe.ARGS.fear].some(x => x[0] === o.label);
  const wrongs = () => G.dialog.options.slice(0, -1).filter(o => !o.disabled && !right.has(o.label));
  const first = wrongs().find(o => !worse(o)) || wrongs()[0];
  first.fn(); assert.equal(elias.patience, worse(first) ? 1 : 2, 'a miss costs two (comfort or fear, three)');
  assert.equal(G.dialog.pages[0], SLEEPERS.elias.miss[0]);
  if (!(elias.shutT > 0)) { (wrongs().find(worse) || wrongs()[0]).fn(); }
  assert(elias.shutT > 0, 'two misses and he is done');
  fresh('elias'); open(elias); pick(/^Make your case/);
  G.dialog.options.find(o => right.has(o.label)).fn();
  assert.equal(elias.doubt, 1); assert(G.dialog.pages.includes(SLEEPERS.elias.marks[1]));
  pe.addDoubt(elias, 5);
  assert.equal(elias.doubt, 2, 'capped at two');
  open(elias);
  assert(opt(/^Make your case/).disabled); assert.equal(opt(/^Make your case/).note, 'only your word will do');
  pick(/Promise him the door back in/);
  assert.equal(elias.doubt, 3); assert.equal(G.story.eliasPromise, true);
  assert.deepEqual(G.dialog.pages, SLEEPERS.elias.promise.lines.map(l => l[1]));
});

test('Mira: Iris adds one mark at most; Max, through a camera, does the rest (once Iris has met him)', () => {
  reset();
  const mira = fresh('mira');
  const cam = CAMS[0]; put(mira, { x: cam.x + 30, y: cam.y }); put(p, { x: cam.x + 50, y: cam.y });
  if (!world.lineClear(cam, mira)) put(mira, { x: cam.x, y: cam.y });
  open(mira);
  assert(!G.dialog.speakers.includes('Max'), 'no Max before they have met');
  let o = opt(/camera/); assert(o.disabled); assert.equal(o.note, 'you have not met Max yet');
  pe.addDoubt(mira, 1); assert(!pe.addDoubt(mira, 1)); assert.equal(mira.doubt, 1);
  G.story.metArgus = true; mira.greeted = false;
  open(mira);
  assert(G.dialog.pages.includes(SLEEPERS.mira.before) && G.dialog.speakers.includes('Max'));
  pick(/Stand her under the camera/);
  const heard = [];
  for (let i = 0; i < 10 && !G.dialog.options; i++) { heard.push([G.dialog.speakers[0], G.dialog.pages[0]]); pressed.add('KeyE'); updateDialog(); endFrame(); }
  heard.push([G.dialog.speakers[0], G.dialog.pages[0]]);
  assert.deepEqual(heard, SLEEPERS.mira.camera.map(([w, t]) => [w, t]));
  assert.equal(mira.doubt, 3);
  // Away from a camera, Iris can ask her to walk along.
  const far = fresh('mira'); put(far, { x: 40, y: 40 }); open(far); pick(/Walk her to a camera/);
  assert(far.escort > 0 && far.act.type === 'follow');
});

test('a street event gives one of the six a single mark at most', () => {
  reset();
  const nico = fresh('nico');
  const gone = G.residents.find(r => !r.authored && !r.kin && !r.bot);
  for (let i = 0; i < 30; i++) emit('out', gone);
  assert(nico.doubt <= SLEEPERS.nico.doubt + 1);
});

test('walking out: rescued in order, a word on the way out, and the camp scenes wait for the Hall', () => {
  reset(); rs.initRescues();
  for (const id of ['bas', 'elias']) { const a = fresh(id); a.out = true; G.freed.push(a); emit('out', a); }      // as freeOne does it
  assert.deepEqual(G.story.rescued, ['bas', 'elias']);
  G.dialog = null; rs.updateRescues(0.1);
  assert.deepEqual(G.dialog.speakers, ['Bas', 'Iris', 'Bas', 'Iris', 'Bas']); assert.equal(G.dialog.pages[4], '…I\'ll take it.');
  G.dialog = null; rs.updateRescues(0.1);
  assert.equal(G.dialog, null, 'Elias says his piece at the camp, not in the street');
  G.realm = 'real'; G.control = 'wren';
  for (let i = 0; i < 20 && !G.dialog; i++) rs.updateRescues(0.1);
  assert.deepEqual(G.dialog.pages, SLEEPERS.elias.camp.map(l => l[1]));
  G.dialog = null; G.realm = 'sim';
  const mira = fresh('mira'); emit('out', mira);
  rs.updateRescues(0.1); const end = G.dialog.onEnd; G.dialog = null; G.op.down = 0; end();
  assert.equal(G.tickLine.text, SLEEPERS.mira.after);
  for (const id of ['bas', 'elias', 'mira']) Object.assign(who(id), { out: false, alive: true });
  G.freed = G.freed.filter(a => !['bas', 'elias'].includes(a.authored));
});

test('the Warden comes only once all six are out', () => {
  reset();
  for (const id of IDS) who(id).out = false;
  G.goal = 6;
  assert(!rs.sixOut());
  for (const id of IDS) who(id).out = true;
  assert(rs.sixOut());
  for (const id of IDS) who(id).out = false;
  G.goal = 3; assert(rs.sixOut(), 'a short test game keeps its own count'); G.goal = 6;
});

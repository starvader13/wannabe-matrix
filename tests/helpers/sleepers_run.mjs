// One side of tests/sleepers-save.test.mjs, in a process of its own (each load is a fresh city, as in the browser).
//   MODE=make    boot, carry on into step 4, win marks the real way (the menus, the arcade), save, and print the save
//                and every sleeper's convince state.
//   MODE=resume  boot on another roll of the dice, Continue from SAVE (a JSON file), and print the same.
// Both print one JSON line: { save, people, elias: { wake } }.
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
let seed = Number(process.env.SEED || 7) | 0;
Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
console.error = () => {};

const S = new URL('../../src/', import.meta.url).href;
const { G } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { makePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { initStory } = await import(S + 'story.js');
const { initHall } = await import(S + 'hall.js');
const { initConsole } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');
const { arcadeRun, updateRescues } = await import(S + 'rescues.js');
const { SLEEPERS } = await import(S + 'script/rescues.js');
const { capture, clean, peek, SAVE_KEY } = await import(S + 'checkpoint.js');
const { makeHost } = await import(S + 'weft_host.js');
const { CAMS } = await import(S + 'hacks.js');
// Max's console, as a script line would call it: !stir on someone.
const stir = a => { G.op.slack = 100; return makeHost({ G, unlocked: 'all' }).verb('stir', [a]); };
// Mira under the nearest camera, and what her menu offers.
const miraCam = () => { const m = who('mira'), c = CAMS[0]; m.x = c.x + 20; m.y = c.y + 20; m.path = null; p.x = m.x + 20; p.y = m.y; return m; };
const miraState = () => { const m = miraCam(), d = talk(m); return { doubt: m.doubt, argusSpoke: !!m.argusSpoke, camera: d.options.some(o => /camera/.test(o.label) && !o.disabled), marksDue: [...(m.marksDue || [])] }; };
const stage4 = story => G.on.resume(clean({ v: 1, stage: 4, t: 1000, goal: 6, dreamed: true, rank: 2, act: 1, freed: '', story: { metArgus: true, ...story } }));

world.gen(); G.view.w = 1000; G.view.h = 600;
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
const p = G.player, who = id => G.residents.find(r => r.authored === id && !r.bot);

// Every field the card, the Wake check and the six's own stories read.
const FIELDS = ['doubt', 'argued', 'shown', 'read', 'trusted', 'nudged', 'argusSpoke', 'greeted', 'heardArgus', 'tobiahWorn', 'wiped', 'chose', 'cracked', 'stirred', 'patience', 'hold'];
const state = a => ({ ...Object.fromEntries(FIELDS.map(f => [f, f === 'doubt' || f === 'patience' ? a[f] : f === 'hold' ? a.hold : !!a[f]])),
  shut: Math.ceil(a.shutT || 0), tried: [...(a.tried || [])].sort(), marksDue: [...(a.marksDue || [])], rel: Math.floor(a.rel.get('player') || 0) });
// The menu as Iris sees it: open the conversation, pick a row by its words.
const talk = a => { G.dialog = null; pe.residentMenu(a); return G.dialog; };
const choose = (re, d = G.dialog) => { const o = d.options.find(o => re.test(o.label)); if (!o) throw new Error('no row ' + re + ' in ' + d.options.map(o => o.label).join(' / ')); if (o.disabled) throw new Error('row disabled: ' + o.label + ' · ' + o.note); o.fn(); return G.dialog; };
const wakeRow = a => talk(a).options.find(o => /^Wake/.test(o.label));
const near = (a, at) => { a.x = at.x; a.y = at.y; a.path = null; p.x = at.x + 20; p.y = at.y; };

if (process.env.MODE === 'camp') {
  // Continue from SAVE, then Iris in the Hall for a while: which camp scenes play, and what is left owed.
  mem.set(SAVE_KEY, readFileSync(process.env.SAVE, 'utf8'));
  const { save } = peek();
  if (!save) throw new Error('no save to continue');
  let threw = null;
  try { G.on.resume(save); } catch (e) { threw = String(e); }
  G.realm = 'real'; G.control = 'wren'; G.dialog = null;
  const played = [];
  for (let i = 0; i < 40; i++) {
    try { updateRescues(0.25); } catch (e) { threw = String(e); break; }
    if (G.dialog) { played.push(G.dialog.sub); G.dialog = null; }
  }
  const any = id => who(id) || G.freed.find(r => r.authored === id) || {}, elias = any('elias'), ines = any('ines');      // out: in G.freed, off the street
  process.stdout.write(JSON.stringify({ played, due: G.story.campDue, threw, under: { elias: !!elias.under, ines: !!ines.under } }) + '\n');
} else if (process.env.MODE === 'stir') {
  // !stir on Elias at doubt 0: once lifts him, a second time is refused. Then the save.
  stage4();
  const elias = who('elias'), first = stir(elias), again = stir(elias);
  process.stdout.write(JSON.stringify({ save: JSON.parse(JSON.stringify(capture())), first, again, doubt: elias.doubt }) + '\n');
} else if (process.env.MODE === 'mira') {
  // Mira under a camera, Max talking: a save after each of his pages, then the whole talk through.
  stage4();
  const m = miraCam(), saves = [];
  const start = m.doubt;
  talk(m); choose(/Stand her under the camera/);
  for (let k = 0; k < 20 && G.dialog && !G.dialog.options; k++) { saves.push(JSON.parse(JSON.stringify(capture()))); const d = G.dialog; G.dialog = null; d.onEnd && d.onEnd(); }
  process.stdout.write(JSON.stringify({ saves, start, after: { doubt: m.doubt, argusSpoke: !!m.argusSpoke } }) + '\n');
} else if (process.env.MODE === 'make') {
  // Into step 4 the way a Continue does it, from the plainest checkpoint of that step.
  G.on.resume(clean({ v: 1, stage: 4, t: 1000, goal: 6, dreamed: true, rank: 2, act: 1, freed: '', story: { metArgus: true } }));
  const clock = { x: world.plaza.tower.x, y: world.plaza.tower.y + 120 };      // something wrong in plain sight
  // Elias: the words, the proof at the clock, then her word (the one-shot offer).
  const elias = who('elias'); near(elias, clock); p.coins = 20;
  talk(elias); choose(/Make your case/); choose(new RegExp(escape(pe.ARGS.pride[3][0])));      // his: the pride line no one else is given
  talk(elias); choose(/Point at it/);
  talk(elias); choose(/Promise him/);
  // Bas: challenged, and Iris beats the arcade while he watches.
  const bas = who('bas'); talk(bas); choose(/Lantern Run/);
  const arc = bas.arcade; bas.x = arc.door.x; bas.y = arc.door.y + 10; G.dialog = null;
  if (!arcadeRun(arc)) throw new Error('the arcade run did not count');
  // Ines: her own argument and the clock make three, and she asks her question; Iris tells her the truth.
  const ines = who('ines'); near(ines, clock);
  talk(ines); choose(/Make your case/); choose(new RegExp(escape(SLEEPERS.ines.arg[0])));
  talk(ines); choose(/Point at it/);
  talk(ines); choose(new RegExp(escape(SLEEPERS.ines.truth.label)));
  // Cass: a coffee's worth of coins, and a chat.
  const cass = who('cass'); talk(cass); choose(/coins|coffee/); talk(cass); choose(/^Chat/);
  // Someone with no story of their own: one wrong argument (a hold crossed off, patience spent), coins, and read.
  const anon = G.residents.find(r => !r.authored && !r.kin && !r.friend && !r.bot && !r.out && r.doubt < 3);
  near(anon, { x: p.home.door.x + 60, y: p.home.door.y + 20 });
  talk(anon); choose(/Make your case/);
  G.dialog.options.find(o => Object.keys(pe.ARGS).some(h => h !== anon.hold && pe.ARGS[h].some(x => x[0] === o.label))).fn();
  talk(anon); choose(/Give 2 coins/);
  const save = JSON.parse(JSON.stringify(capture()));
  process.stdout.write(JSON.stringify({ save, people: Object.fromEntries(G.residents.filter(r => /^r\d+$/.test(r.id) && !r.bot).map(r => [r.id, state(r)])), anon: anon.id, elias: { wake: wakeRow(elias) } }) + '\n');
} else {
  mem.set(SAVE_KEY, readFileSync(process.env.SAVE, 'utf8'));
  const { save } = peek();
  if (!save) throw new Error('no save to continue');
  G.on.resume(save);
  const people = Object.fromEntries(G.residents.filter(r => /^r\d+$/.test(r.id) && !r.bot).map(r => [r.id, state(r)]));
  const elias = who('elias'), w = wakeRow(elias), card = G.dialog.card;
  const doubt = G.doubt === 'done' ? 'done' : G.doubt ? { id: G.doubt.who.id, t: G.doubt.t, out: !!G.doubt.who.out } : null;
  const saved = JSON.parse(JSON.stringify(capture()));
  const mira = who('mira') ? miraState() : null, again = stir(elias);
  process.stdout.write(JSON.stringify({ save: saved, people, elias: { wake: w, card }, doubt, mira, stirAgain: again }) + '\n');
}
function escape(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

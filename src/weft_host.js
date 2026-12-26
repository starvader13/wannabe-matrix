// Max's side of the console: what his scripts can see and do in the world, the slots they live in,
// and the practice runs that teach the language. (Code ids keep the old words: weft, loom, thread, weave.)
import * as state from './state.js';
import { clamp, dist } from './util.js';
import { createMachine, fmt } from './weft.js';
import { STARTERS, LESSONS, renewed } from './weft_book.js';
import * as D from './deep.js';
import { Nm, poss } from './names.js';
import { civicQuery } from './civic.js';

const G = state.G;
const KEY = 'bt.weft.v1', MAX_SLOTS = 4, LOG_MAX = 40;
const START = ['say', 'hold', 'blind', 'door', 'feed', 'lamp', 'knock', 'poke', 'spill', 'keep', 'drop'];
let sink = null;               // while a shell line runs, what it says is printed there too

export const VERBS = [
  { name: 'knock', args: 'x', cost: '0', does: 'asks the wall about x; ?reply is what it said', unlock: 0 },
  { name: 'poke', args: 'n', cost: '12', does: 'makes deep call n, 000 to 999; a miss is free but loud', unlock: 0 },
  { name: 'spill', args: 'x', cost: '12', does: 'lets one random power loose in someone awake, good or bad', unlock: 0 },
  { name: 'keep', args: 'n', cost: '0', does: 'makes a deep call you have made work permanent, one per wall down', unlock: 0 },
  { name: 'drop', args: 'n', cost: '0', does: 'lets go of a kept call', unlock: 0 },
  { name: 'say', args: 't', cost: '0', does: `puts a line from ${Nm.max} on Iris's feed`, unlock: 0 },
  { name: 'hold', args: 'n', cost: '6 x n', does: `freezes every ${Nm.watcher} for n seconds (1 to 10); double cost while the Warden is up`, unlock: 0 },
  { name: 'blind', args: 'n', cost: 'n / 2', does: `static in ${poss(Nm.control)} eyes for n seconds (up to 60): nobody can report Iris, and stand-ins cannot see her`, unlock: 0 },
  { name: 'door', args: 'n', cost: '30', does: "holds an exit open at Iris's front door for n seconds (up to 90)", unlock: 0 },
  { name: 'feed', args: '', cost: '10', does: "fetches a tin for Iris's body; it lands 12 seconds later", unlock: 0 },
  { name: 'lamp', args: 'n', cost: '10', does: 'puts the camp lamp out for n seconds (up to 30)', unlock: 0 },
  { name: 'mark', args: 'x', cost: '2', does: "rings a thing in the city on Iris's screen for 8 seconds", unlock: 1 },
  { name: 'stun', args: 'g', cost: '10', does: `stops one ${Nm.watcher} for 1.5 seconds and breaks its wind-up`, unlock: 2 },
  { name: 'bait', args: 'g', cost: '8', does: `turns one ${Nm.watcher} onto Iris`, unlock: 3 },
  { name: 'mend', args: 'x', cost: '15', does: 'a woken resident gets 25 hp, or Iris 20', unlock: 3 },
  { name: 'shed', args: 'g', cost: '30', does: `sends away one ${Nm.watcher} at half hp or less`, unlock: 4 },
  { name: 'calm', args: '', cost: '12', does: `makes Iris 30 less ${Nm.wanted}`, unlock: 4 },
  { name: 'stir', args: 's', cost: '25', does: 'one doubt for a sleeper, up to 2, once each', unlock: 5 },
  { name: 'stall', args: 'n', cost: '15', does: 'pushes a raid back n seconds (up to 20), once per raid', unlock: 6 },
  { name: 'drag', args: 'd, n', cost: '10', does: 'slows one Drone to half speed for n seconds (up to 20)', unlock: 6 },
];

export const QUERIES = [
  { name: 'watchers', does: `list of ${Nm.watchers}: .hp .dist .dir .armed .kind .held .oniris` },
  { name: 'sleepers', does: 'list of sleepers: .name .doubt .hold .dist .dir' },
  { name: 'woken', does: 'list of woken residents: .name .hp .steady .dist .dir' },
  { name: 'standins', does: 'list of stand-ins: .dist .dir' },
  { name: 'drones', does: 'list of Drones: .dist .dir, from the console' },
  { name: 'stand', does: 'the resident being defended, or nil' },
  { name: 'wave', does: `${Nm.watchers} left in this defence` },
  { name: 'raid', does: 'seconds until the Drone reaches the camp, or nil' },
  { name: 'door', does: 'seconds the front-door exit stays open' },
  { name: 'hacktime', does: `${Nm.hackTime} left to spend` },
  { name: 'tins', does: 'tins left in the crate and lockers' },
  { name: 'freed', does: 'how many people are out' },
  { name: 'act', does: 'the act: 1, 2 or 3' },
  { name: 'time', does: 'seconds since the city started' },
  { name: 'exit', does: 'the way out, as a place' },
  { name: 'reply', does: 'what the wall said to the last knock' },
  { name: 'trace', does: `how close ${Nm.control} is to finding you, 0 to 100` },
  { name: 'walls', does: 'how many walls are down' },
  { name: 'curfew', does: `the street ${Nm.iris} is in: 0 ${Nm.calm.toLowerCase()}, 1 ${Nm.watched.toLowerCase()}, 2 ${Nm.curfew.toLowerCase()}` },
];

export const ATS = [
  { name: 'iris', does: 'Iris: .hp .body .wanted .hunted' },
  { name: 'warden', does: 'the Warden, or nil: .hp .dist .dir' },
];
for (const a of ATS) QUERIES.push({ name: '@' + a.name, does: a.does });

export const operator = {
  machine: null,
  slots: Array.from({ length: MAX_SLOTS }, () => ({ src: '', state: 'empty', woven: null })),
  log: [],
  unlocked: new Set(START),
  done: new Set(),
};

let W = null;                  // the real world, set by initOperator
let clock = 0, lastHurt = -9, wired = false;
let toWeave = Array(MAX_SLOTS).fill(null);   // text owed to the loom: saved threads before stage 4, or woven while it rests
let loomStarted = false, calling = 0, verbs = 0;

/* ---------- shared pieces: used by the real world and by practice worlds ---------- */

function ensure(g) {
  g.op = g.op || {};
  const op = g.op;
  if (op.slack == null) op.slack = 60;
  if (op.slackMax == null) op.slackMax = 100;
  if (op.slots == null) op.slots = 2;
  if (op.auto == null) op.auto = true;
  if (op.down == null) op.down = 0;
  if (op.fetchT == null) op.fetchT = 0;
  if (!g.marks) g.marks = [];
  if (!g.heat) g.heat = new Map();
  for (const k of ['ushers', 'residents', 'freed']) if (!g[k]) g[k] = [];
  for (const k of ['hold', 'scramble', 'tempExit', 't']) if (g[k] == null) g[k] = 0;
  return g;
}

const compass = (from, to) => {
  const a = Math.atan2(to.y - from.y, to.x - from.x);
  return Math.abs(a) < 0.79 ? 'east' : Math.abs(a) > 2.36 ? 'west' : a > 0 ? 'south' : 'north';
};
const there = e => !!e && e.alive !== false && !e.dying;
const HOLD_OF = { greedy: 'comfort', timid: 'fear', kind: 'someone', temper: 'pride' };
function holdOf(r) {
  if (r.hold) return r.hold;
  const t = r.traits;
  if (!t) return 'comfort';
  return HOLD_OF[['kind', 'greedy', 'temper', 'timid'].sort((a, b) => t[b] - t[a])[0]];
}
const waveLeft = g => {
  const s = g.stand;
  if (!s) return 0;
  return Math.max(0, (s.n || 0) - (s.spawned || 0)) + g.ushers.filter(u => u.wave === s.id && there(u) && !u.leaving).length;
};

// Timers every world needs ticking: the levers Argus pulls, the tin on its way, marks and slack.
function stepTimers(world, dt) {
  const g = world.G, op = g.op, fx = world.fx;
  if (g.hold > 0) g.hold = Math.max(0, g.hold - dt);
  if (g.scramble > 0) g.scramble = Math.max(0, g.scramble - dt);
  if (g.tempExit > 0) g.tempExit = Math.max(0, g.tempExit - dt);
  if (op.down > 0) { op.down -= dt; if (op.down <= 0) { op.down = 0; fx.feed(`${Nm.max} is back at the console.`, 'good'); } }
  if (op.fetchT > 0) {
    op.fetchT -= dt;
    if (op.fetchT <= 0) {
      op.fetchT = 0;
      if (g.player) g.player.body = Math.min(100, (g.player.body || 0) + (op.fetchGain ?? 45));
      op.fetchGain = null;
      fx.feed(`${Nm.max}: Got a tin into you. Keep going.`, 'good');
    }
  }
  if (g.marks.length) {
    for (const m of g.marks) m.t -= dt;
    g.marks = g.marks.filter(m => m.t > 0 && there(m.ref) && !m.ref.out);
  }
  let fixers = 0;                                   // fixers who can work: not sick, nor dead, nor back under
  for (const r of g.freed) if (r.role === 'fixer' && !r.idle) fixers++;
  op.slack = clamp(op.slack + (3 + fixers) * (g === G ? D.modOf('tick', 'pace') : 1) * dt, 0, op.slackMax);
}

// Iris's daily portion, when this world is the real one and the camp keeps it (src/camp.js puts it on G.on).
const portion = g => (g === G && G.camp && G.on && G.on.portion) || null;

/* ---------- the host: everything the machine may ask of a world ---------- */

// (See makeHost: a line of his scripts' that waits on his console until he has said who he is.)
export const chatterHeld = (text, g = G) => g.stage === 4 && !g.story?.maxNamed && !g.story?.metArgus && typeof text === 'string' && text.startsWith(`${Nm.max}:`);

export function makeHost(world) {
  const g = ensure(world.G), hall = world.hall || {}, fx = world.fx || {};
  // In step 4, before Max has said who he is (src/switching.js, src/persuade.js), his scripts' chatter stays on his
  // console: "Max: one coming, south" from a voice she has never heard is noise (Batch H). What they do still happens.
  const say = (text, tone) => { if (fx.feed && !(g === G && chatterHeld(text))) fx.feed(text, tone); if (sink && g === G) sink(text, tone); };
  const real = () => (g === G ? null : 'that only works in the real console');
  // A call that takes shows on the people it took hold of.
  const flash = (c, ref) => {
    for (const e of g.ents || []) {
      if (!there(e) || e.away || (ref ? e !== ref : !D.reaches(e, c.who))) continue;
      g.floaters.push({ x: e.x, y: e.y, up: 34, owner: e, text: `${c.what.toUpperCase()} x${c.how}`, t: 0, life: 1.4 });
      g.fx.push({ type: 'ring', x: e.x, y: e.y, r: 12, t: 0, life: 0.6, color: '#5fe08a', owner: e });
    }
    g.stutter = Math.max(g.stutter || 0, 0.18);
  };
  const quietly = (text, tone) => { if (sink) sink(text, tone); else note(text, tone); };
  const p = () => g.player;
  const exitPlace = { place: true, name: 'the exit', x: 0, y: 0, alive: true };
  const said = new Map();
  const unlockedSet = () => (world.unlocked === 'all' ? null : world.unlocked || operator.unlocked);
  const bareName = n => String(n).replace(/^[!?@&.]/, '');

  const isDrone = t => !!hall.wardens && hall.wardens.includes(t);
  const isRes = t => t.kind === 'resident' || (!!t.traits && t.kind !== 'usher');
  function kindOf(t) {
    if (t === null || t === undefined) return 'nil';
    if (typeof t === 'number') return 'number';
    if (typeof t === 'string') return 'text';
    if (typeof t === 'boolean') return 'truth';
    if (Array.isArray(t)) return 'list';
    if (t === p()) return 'iris';
    if (t.kind === 'usher') return 'watcher';
    if (t.kind === 'registrar') return 'warden';
    if (t.place) return 'exit';
    if (isDrone(t)) return 'drone';
    if (isRes(t)) return t.bot ? 'standin' : t.out ? 'freed' : t.awake || t.dazed ? 'woken' : 'sleeper';
    return 'thing';
  }
  const origin = t => (isDrone(t) ? hall.console || p() : p());
  const pos = t => t && typeof t === 'object' && typeof t.x === 'number' && typeof t.y === 'number';

  function exit() {
    const e = typeof world.exit === 'function' ? world.exit() : world.exit;
    if (e) { exitPlace.x = e.x; exitPlace.y = e.y; }
    return exitPlace;
  }

  const queries = {
    watchers: () => g.ushers.filter(u => there(u) && !u.leaving),
    sleepers: () => g.residents.filter(r => there(r) && !r.awake && !r.bot && !r.out && !r.away),
    woken: () => g.residents.filter(r => there(r) && (r.dazed || r.awake) && !r.bot && !r.out),
    standins: () => g.residents.filter(r => there(r) && r.bot),
    drones: () => (hall.wardens || []).slice(),
    stand: () => (g.stand && g.stand.who) || null,
    wave: () => waveLeft(g),
    raid: () => (g.raid ? Math.max(0, Math.round(g.raid.t * 10) / 10) : null),
    door: () => Math.ceil(g.tempExit),
    hacktime: () => Math.floor(g.op.slack),
    tins: () => (hall.crate || 0) + (hall.lockers || []).reduce((n, l) => n + (l.tins || 0), 0),
    freed: () => g.freed.length,
    act: () => g.act || 1,
    time: () => Math.round(g.t * 10) / 10,
    exit,
    reply: () => { const k = D.deep.knocks; return k.length ? k[k.length - 1].y : null; },
    trace: () => Math.round(D.deep.trace),
    walls: () => D.deep.down,
    // Read-only: where Iris is, how Control has the street (src/civic.js). Practice has no City: always 0.
    curfew: () => (g === state.G ? civicQuery() : 0),
  };
  const ats = {
    iris: () => p() || null,
    warden: () => (there(g.registrar) ? g.registrar : null),
  };
  // Old names, so scripts saved before the renames keep running. They work but are never listed or hinted.
  const ALIAS = { query: { guards: 'watchers', shades: 'watchers', slack: 'hacktime' }, at: { wren: 'iris', keeper: 'warden' }, prop: { onwren: 'oniris', heat: 'wanted' } };
  const current = (kind, n) => { n = bareName(n); return ALIAS[kind][n] ?? n; };

  function prop(t, name) {
    if (!t || typeof t !== 'object') return undefined;
    const k = kindOf(t);
    name = ALIAS.prop[name] ?? name;
    if (name === 'is') return k;
    if (name === 'alive') return k === 'exit' || k === 'drone' ? true : there(t) && !t.out;
    if (name === 'dist' || name === 'dir') {
      const o = origin(t);
      if (!pos(t) || !pos(o)) return name === 'dist' ? 0 : 'north';
      return name === 'dist' ? Math.round(dist(o, t)) : compass(o, t);
    }
    const hp = () => Math.max(0, Math.round(t.hp || 0));
    if (k === 'iris') {
      if (name === 'hp') return hp();
      if (name === 'body') return Math.round(t.body || 0);
      if (name === 'wanted') return Math.round(g.heat.get(t.id) || 0);
      if (name === 'hunted') return g.ushers.filter(u => there(u) && !u.leaving && u.target === t).length + (there(g.registrar) && !g.registrar.leaving && g.registrar.target === t ? 1 : 0);
      if (name === 'name') return t.name || 'Iris';
    } else if (k === 'warden') {
      if (name === 'hp') return hp();
      if (name === 'name') return 'the Warden';
    } else if (k === 'watcher') {
      if (name === 'hp') return hp();
      if (name === 'armed') return !!t.gun;
      if (name === 'kind') return t.variant || 'watcher';
      if (name === 'held') return g.hold > 0 || t.stun > 0;
      if (name === 'oniris') return t.target === p();
      if (name === 'name') return t.name || `a ${Nm.watcher}`;
    } else if (k === 'sleeper' || k === 'woken' || k === 'standin' || k === 'freed') {
      if (name === 'name') return t.name || '';
      if (name === 'hp') return hp();
      if (name === 'doubt') return t.doubt || 0;
      if (name === 'hold') return holdOf(t);
      if (name === 'steady') return !!t.steady;
    }
    return undefined;
  }

  function label(t) {
    const k = kindOf(t);
    if (k === 'iris') return 'Iris';
    if (k === 'warden') return 'the Warden';
    if (k === 'exit') return 'the exit';
    if (k === 'drone') return 'a Drone';
    if (k === 'watcher') return t.name || `a ${Nm.watcher}`;
    return (t && t.name) || 'something';
  }

  // Each verb: check(args) gives a refusal text or nothing; cost(args) the slack; run(args) the effect.
  const want = (verb, what, v) => `!${verb} wants ${what}, got ${kindOf(v)}`;
  const num = (verb, v, lo, hi) => (typeof v !== 'number' || Number.isNaN(v) ? want(verb, 'a number', v)
    : v < lo || v > hi ? `!${verb} takes ${lo} to ${hi}, got ${fmt(v)}` : null);
  const guard = (verb, v) => (kindOf(v) === 'warden' ? `!${verb} cannot touch the Warden`
    : kindOf(v) !== 'watcher' ? want(verb, `a ${Nm.watcher}`, v) : !there(v) || v.leaving ? `that ${Nm.watcher} is gone` : null);

  const verbs = {
    knock: {
      check: a => {
        if (real()) return real();
        const r = D.knock(a[0] === undefined ? null : a[0]);
        if (r.no) return r.no;
        a.answer = r.text;
        return null;
      },
      cost: () => 0,
      run: a => quietly(a.answer, 'answer'),
    },
    poke: {
      check: a => {
        if (real()) return real();
        if (typeof a[0] !== 'number') return want('poke', 'a number', a[0]);
        const r = D.look(a[0]);
        return r.no || (r.miss ? D.poke(a[0]).no : null);
      },
      cost: () => 12,
      run: a => { const r = D.poke(a[0]); say(`${Nm.max}: ` + r.text, 'good'); flash(r.c); if (fx.sfx) fx.sfx('weave'); },
    },
    spill: {
      check: a => real() || (!a[0] || typeof a[0] !== 'object' ? want('spill', 'someone', a[0]) : !there(a[0]) ? 'that is gone' : D.canSpill(a[0])),
      cost: () => 12,
      run: a => { const r = D.spill(a[0]); say(`${Nm.max}: ` + r.text, 'good'); flash(r.c, a[0]); if (fx.sfx) fx.sfx('weave'); },
    },
    keep: {
      check: a => real() || (typeof a[0] !== 'number' ? want('keep', 'a number', a[0]) : (a.r = D.keep(a[0])).no || null),
      cost: () => 0,
      run: a => say(`${Nm.max}: ` + a.r.text, 'good'),
    },
    drop: {
      check: a => real() || (typeof a[0] !== 'number' ? want('drop', 'a number', a[0]) : (a.r = D.drop(a[0])).no || null),
      cost: () => 0,
      run: a => say(`${Nm.max}: ` + a.r.text),
    },
    say: {
      check: a => (a.length < 1 ? '!say wants some text' : null),
      cost: () => 0,
      run: (a, ctx) => {
        const key = ctx && ctx.slot, times = (said.get(key) || []).filter(t => t > g.t - 1 && t <= g.t);
        if (times.length >= 2) return 'quiet';
        times.push(g.t); said.set(key, times);
        const v = a[0], text = typeof v === 'string' ? v : v && typeof v === 'object' && !Array.isArray(v) ? label(v) : fmt(v);
        a[0] = text;
        say(`${Nm.max}: ` + text);
      },
    },
    hold: {
      check: a => num('hold', a[0], 1, 10) || (g.hold >= a[0] ? 'already held' : null),
      cost: a => 6 * a[0] * (there(g.registrar) ? 2 : 1),
      run: a => { g.hold = a[0]; say(`${Nm.max}: Holding them. Move!`, 'good'); },
    },
    blind: {
      check: a => num('blind', a[0], 1, 60) || (g.scramble >= a[0] ? 'already blind' : null),
      cost: a => a[0] / 2,
      run: a => { g.scramble = Math.max(g.scramble, a[0]); say(`${Nm.max}: Static in its eyes. Nobody can tell it where you are.`, 'good'); },
    },
    door: {
      check: a => num('door', a[0], 1, 90) || (g.tempExit >= a[0] ? 'already open' : null),
      cost: () => 30,
      run: a => { g.tempExit = Math.max(g.tempExit, a[0]); say(`${Nm.max}: Your front door is an exit, for now.`, 'good'); },
    },
    feed: {
      // In the real Hall a tin for Iris is her one portion for the day (src/camp.js feedIris): nothing with hunger
      // off, nothing twice, and nothing more out of the crate than dawn already counted.
      check: () => (g.op.fetchT > 0 ? 'a tin is already on its way' : portion(g) ? portion(g).why() || null : queries.tins() <= 0 ? 'no tins left' : null),
      cost: () => 10,
      run: () => {
        const P = portion(g);
        if (P) g.op.fetchGain = P.claim();
        else { if (hall.crate > 0) hall.crate--; else (hall.lockers || []).find(l => l.tins > 0).tins--; g.op.fetchGain = 45; }
        g.op.fetchT = 12;
        say(`${Nm.max}: You are fading. I am fetching you a tin, hold on.`);
      },
    },
    lamp: {
      check: a => num('lamp', a[0], 1, 30) || (hall.lampOff >= a[0] ? 'already dark' : null),
      cost: () => 10,
      run: a => { hall.lampOff = Math.max(hall.lampOff || 0, a[0]); say(`${Nm.max}: Lamp is out. Everyone down.`, 'good'); },
    },
    mark: {
      check: a => {
        const k = kindOf(a[0]);
        if (k === 'drone') return '!mark only reaches things in the city';
        if (!['iris', 'warden', 'watcher', 'exit', 'sleeper', 'woken', 'standin'].includes(k)) return want('mark', 'a thing', a[0]);
        return k !== 'exit' && !there(a[0]) ? 'that is gone' : null;
      },
      cost: () => 2,
      run: a => {
        const ref = a[0], m = g.marks.find(x => x.ref === ref);
        if (m) m.t = 8; else g.marks.push({ ref, t: 8 });
      },
    },
    stun: {
      check: a => guard('stun', a[0]),
      cost: () => 10,
      run: a => {
        const u = a[0];
        u.stun = Math.max(u.stun || 0, 1.5);
        if (u.atk && u.atk.phase !== 'idle') { u.atk.phase = 'idle'; u.atk.t = 0; }     // the follow-through too: no arm left out
        if (u.aimT > 0) u.aimT = 0;
      },
    },
    bait: {
      // a Shade turned on someone it cannot see simply leaves, so there is nothing to bait it onto while she hides
      check: a => guard('bait', a[0]) || (a[0].target === p() ? 'already on her' : p() && p().away ? 'Iris is out of sight' : null),
      cost: () => 8,
      run: a => { a[0].target = p(); a[0].path = null; },
    },
    mend: {
      check: a => {
        const k = kindOf(a[0]);
        if (k !== 'iris' && k !== 'woken') return want('mend', 'iris or a woken resident', a[0]);
        if (!there(a[0])) return 'too late to mend';
        return a[0].hp >= (a[0].maxHp || 100) ? 'nothing to mend' : null;
      },
      cost: () => 15,
      run: a => { const t = a[0]; t.hp = Math.min(t.maxHp || 100, t.hp + (t === p() ? 20 : 25)); },
    },
    shed: {
      check: a => guard('shed', a[0]) || (a[0].hp > (a[0].maxHp || 55) / 2 ? `!shed needs a ${Nm.watcher} at half hp or less` : null),
      cost: () => 30,
      run: a => { a[0].leaving = true; },
    },
    calm: {
      check: () => (p() && (g.heat.get(p().id) || 0) > 0 ? null : 'nothing to calm'),
      cost: () => 12,
      run: () => {
        const h = (g.heat.get(p().id) || 0) - 30;
        if (h > 0) g.heat.set(p().id, h); else g.heat.delete(p().id);
      },
    },
    stir: {
      check: a => (kindOf(a[0]) !== 'sleeper' ? want('stir', 'a sleeper', a[0])
        : a[0].stirred ? 'already stirred' : (a[0].doubt || 0) >= 2 ? '!stir cannot lift doubt past 2' : null),
      cost: () => 25,
      run: a => { a[0].doubt = Math.min(2, (a[0].doubt || 0) + 1); a[0].stirred = true; say(`${Nm.max}: I gave ${a[0].name} something to wonder about.`); },
    },
    stall: {
      check: a => num('stall', a[0], 1, 20) || (!g.raid ? 'no raid to stall' : g.raid.stalled ? 'already stalled' : null),
      cost: () => 15,
      run: a => { g.raid.t += a[0]; g.raid.stalled = true; say(`${Nm.max}: I have sent the Drone the long way round.`, 'good'); },
    },
    drag: {
      check: a => (kindOf(a[0]) !== 'drone' ? want('drag', 'a drone', a[0]) : num('drag', a[1], 1, 20)),
      cost: () => 10,
      run: a => { a[0].slowT = Math.max(a[0].slowT || 0, a[1]); },
    },
  };

  function verb(name, args, ctx) {
    name = bareName(name);
    const v = verbs[name];
    if (!v) return `no verb !${name}`;
    const a = Array.isArray(args) ? args.slice() : [];
    const no = v.check(a);
    if (no) return no;
    const un = unlockedSet();
    if (un && !un.has(name)) return `!${name} is not yours yet`;
    const cost = v.cost(a), op = g.op;
    if (cost > op.slack + 1e-9) return `not enough ${Nm.hackTime}: !${name} wants ${fmt(cost)}, has ${Math.floor(op.slack)}`;
    if (v.run(a, ctx) === 'quiet') return true;
    op.slack = Math.max(0, op.slack - cost);
    if (world.record) world.record.push({ verb: name, args: a, t: Math.round(g.t * 100) / 100, raid: g.raid ? g.raid.t : null, cost, slot: ctx && ctx.slot, line: ctx && ctx.line });
    return true;
  }

  return {
    known(kind, name) {
      name = bareName(name);
      if (kind === 'verb') {
        if (!verbs[name]) return 'none';
        const un = unlockedSet();
        return !un || un.has(name) ? 'ok' : 'locked';
      }
      if (kind === 'query') return queries[current('query', name)] ? 'ok' : 'none';
      if (kind === 'at') return ats[current('at', name)] ? 'ok' : 'none';
      return 'none';
    },
    names: kind => Object.keys(kind === 'verb' ? verbs : kind === 'query' ? queries : kind === 'at' ? ats : {}),
    query: name => { const q = queries[current('query', name)]; return q ? q() : null; },
    at: name => { const f = ats[current('at', name)]; return f ? f() : null; },
    prop, verb, label,
    dist: (a, b) => (pos(a) && pos(b) ? dist(a, b) : Infinity),
  };
}

/* ---------- saving ---------- */

function store() { try { return globalThis.localStorage || null; } catch { return null; } }
function save() {
  try {
    const s = store();
    if (s) {
      const woven = operator.slots.map((x, i) => (toWeave[i] != null ? toWeave[i] : x.woven != null ? x.woven : null));
      s.setItem(KEY, JSON.stringify({ slots: operator.slots.map(x => x.src), woven, done: [...operator.done] }));
    }
  } catch { /* private windows, full disks */ }
}
function load() {
  try {
    const s = store(), raw = s && s.getItem(KEY);
    if (!raw) return false;
    const d = JSON.parse(raw), list = Array.isArray(d) ? d : d && d.slots;
    if (!Array.isArray(list)) return false;
    // what goes back on the loom is what was woven, not whatever was left half-typed; older saves only kept the text
    const woven = d && Array.isArray(d.woven) ? d.woven : list;
    // A shipped call script from before the one hack list comes back as its new version (src/weft_book.js RETIRED).
    operator.slots.forEach((sl, i) => {
      sl.src = typeof list[i] === 'string' ? renewed(list[i]) : ''; sl.state = sl.src.trim() ? 'draft' : 'empty'; sl.woven = null;
      toWeave[i] = typeof woven[i] === 'string' && woven[i].trim() ? renewed(woven[i]) : null;
    });
    for (const id of (d && d.done) || []) learn(LESSONS.find(l => l.id === id));
    return operator.slots.some((sl, i) => sl.src.trim() || toWeave[i]);
  } catch { return false; }
}

function learn(lesson) {
  if (!lesson) return;
  operator.done.add(lesson.id);
  for (const v of lesson.unlock) operator.unlocked.add(v);
  if (lesson.id === 7) ensure(G).op.slackMax = Math.max(G.op.slackMax, 120 + (G.op.streetBonus ? 30 : 0));     // on top of the camp's vote
}

function note(text, tone = 'info') {
  operator.log.push({ t: G.t || 0, text, tone });
  if (operator.log.length > LOG_MAX) operator.log.splice(0, operator.log.length - LOG_MAX);
}

/* ---------- the real loom ---------- */

const loomRuns = () => { const op = G.op; return !!op && op.unlocked && op.auto && !(op.down > 0); };

export function initOperator({ hall, sfx, exit, traced } = {}) {
  ensure(G);
  D.initDeep({ traced });
  shell = null;
  W = { G, hall: hall || {}, fx: { feed: (t, tone) => state.feed(t, tone), sfx: sfx || (() => {}) }, exit };
  if (!exit) {
    // the way out sits beside the clock tower; ask the map for it once it is needed
    let plaza = null;
    import('./world.js').then(m => { plaza = m.plaza; }, () => {});
    W.exit = () => (plaza ? { x: plaza.tower.x - 80, y: plaza.tower.y } : null);
  }
  // Every command a script gives goes through host.verb. The ones that did something are counted, so a call key can
  // tell afterwards whether anything answered it: a refused command (no hack time, not yet his) is not an answer, and
  // nor is a line said (!say helps nobody in a fight).
  const host = makeHost(W), verb = host.verb;
  host.verb = (...a) => { const r = verb(...a); if (r === true && String(a[0]).replace(/^!/, '') !== 'say') verbs++; return r; };
  const M = createMachine(host);
  operator.machine = M;
  M.onLog = (slot, line, text, tone) => {
    note(`script ${slot + 1}${line ? ', line ' + line : ''}: ${text}`, tone);
    if (tone === 'fault' && !G.code) state.feed(`${Nm.max}: script ${slot + 1} broke. ${text}`, 'bad');
    else if (tone === 'refuse' && calling && !G.code) state.feed(`${Nm.max}, to key ${calling}: ${text}`, 'warn');
  };
  operator.log.length = 0;
  operator.unlocked = new Set(START);
  operator.done = new Set();
  toWeave = Array(MAX_SLOTS).fill(null);
  loomStarted = false;
  if (!load()) STARTERS.forEach((src, i) => { operator.slots[i].src = src; operator.slots[i].state = 'draft'; operator.slots[i].woven = null; toWeave[i] = src; });
  clock = 0; lastHurt = -9;
  if (!wired && typeof state.listen === 'function') {
    wired = true;
    const pass = (bus, ev, arg = x => x) => state.listen(bus, (...a) => { if (loomRuns() && operator.machine) operator.machine.emit(ev, arg(a[0])); });
    const thing = x => (x && typeof x === 'object' ? x : null);
    pass('guard', 'watcher', thing);
    pass('guardDown', 'down', thing);
    pass('wake', 'wake', thing);
    pass('steady', 'steady', thing);
    pass('resettle', 'lost', thing);
    pass('out', 'out', thing);
    pass('raid', 'raid', thing);
    // Iris's number keys (src/tick.js askMax): Max has already tried the hack with that number on the one list, and
    // hands it here as ask; the scripts then hear "call n" with the same n and may add to it. ask.answered tells him
    // whether any script did something, and he decides what to tell her. A bare call (a lesson, a test) is answered
    // and warned about here, as before.
    state.listen('call', (n, ask) => {
      const op = G.op, M = operator.machine, hack = ask && typeof ask === 'object' ? ask : null;
      if (!M || !op || !op.unlocked) return;
      if (!loomRuns()) {
        if (hack) return;                           // the hack is done by hand; scripts paused or him down add nothing
        state.feed(op.down > 0 ? `${Nm.max} cannot answer key ${n}: he is down for ${Math.ceil(op.down)}s.` : `${Nm.max} cannot answer key ${n}: his ${Nm.scripts} are paused (O).`, 'warn');
        return;
      }
      calling = Number(n) || 0;
      // A key nothing answered: say so, instead of nothing at all. Decided after the fact, from what the scripts did:
      // no handler for a call at all, or every one that ran finished without giving a single command (a refused
      // command already says why, src/weft_host.js onLog). One still running (it waits first) is given the benefit.
      const before = verbs;
      let started = null;
      try { started = M.emit('call', calling); } finally {
        const silent = Array.isArray(started) && verbs === before && started.every(a => a.done);
        if (hack) hack.answered = !silent;
        else if (silent) state.feed(`${Nm.max}: nothing I am running answers key ${calling}. A ${Nm.script} at my ${Nm.console} can.`, 'warn');
        calling = 0;
      }
    });
    pass('stand', 'stand', thing);
    pass('cracked', 'cracked', thing);
    pass('act', 'act', n => Number(n) || 0);
    pass('lesson', 'lesson', n => Number(n) || 0);
    state.listen('hurt', by => {
      if (!loomRuns() || !operator.machine || clock - lastHurt < 1) return;
      lastHurt = clock;
      operator.machine.emit('hurt', thing(by));
    });
  }
}

// Stage 4: put the saved threads on the loom, or the starters when nothing was saved.
export function startLoom() {
  if (!operator.machine) return;
  ensure(G);
  loomStarted = true;
  D.wakeDeep();
  weavePending();
  save();
  try { W.fx.sfx('weave'); } catch { /* no such cue yet */ }
}

function tryInstall(M, i, src) {
  try { return M.install(i, src) || { ok: false }; } catch { return { ok: false, error: { line: 0, msg: 'too tangled to read' } }; }
}

// Put owed text on the loom once it runs: saved threads at stage 4, slots opened by a new act, threads woven while it rested.
function weavePending() {
  const M = operator.machine;
  if (!M || !loomStarted || !loomRuns()) return;
  for (let i = 0; i < Math.min(G.op.slots, MAX_SLOTS); i++) {
    const text = toWeave[i];
    if (text == null) continue;
    toWeave[i] = null;
    const s = operator.slots[i], r = tryInstall(M, i, text);
    if (r.ok) {
      s.woven = text;
      s.state = s.src === text ? 'running' : 'draft';
      note(`script ${i + 1} is running`);
    } else {
      M.cut(i);
      s.woven = null;
      s.state = s.src.trim() ? 'draft' : 'empty';
      const e = r.error || { line: 0, msg: 'would not run' };
      note(`script ${i + 1}, line ${e.line}: ${e.msg}`, 'fault');
      save();
    }
  }
}

export function updateOperator(dt) {
  if (!W) return;
  ensure(G);
  clock += dt;
  stepTimers(W, dt);
  D.updateDeep(dt);
  if (shell && loomRuns()) shell.tick(dt);
  const M = operator.machine;
  if (!M) return;
  weavePending();
  if (loomRuns()) M.tick(dt);
  const status = M.status();
  operator.slots.forEach((s, i) => {
    if (s.state !== 'running' || toWeave[i] != null) return;
    const st = status.find(x => x.slot === i);
    if (!st || st.state !== 'running') s.state = st && st.state === 'cut' ? 'cut' : 'draft';
  });
}

// Check a thread the way the loom would, in a pretend world, without anything happening for real.
function check(src) {
  const w = practiceWorld({}, null);
  w.unlocked = operator.unlocked;
  return tryInstall(createMachine(makeHost(w)), 0, src);
}

export function installSlot(i, src) {
  const s = operator.slots[i], M = operator.machine;
  src = String(src == null ? '' : src);
  if (!s || !M) return { ok: false, error: { line: 0, msg: 'no such slot' } };
  const open = Math.min(ensure(G).op.slots, MAX_SLOTS);
  s.src = src;
  if (i >= open) {
    s.state = src.trim() ? 'draft' : 'empty'; save();
    note(`script ${i + 1}: only ${open} script slots are open`, 'refuse');
    return { ok: false, error: { line: 0, msg: `only ${open} script slots are open` } };
  }
  toWeave[i] = null;
  if (!src.trim()) { M.cut(i); s.state = 'empty'; s.woven = null; save(); return { ok: true, error: null }; }
  // a resting loom runs nothing, not even a thread's first lines: check it now, weave it when the loom runs
  const waiting = !loomStarted || !loomRuns();
  const r = waiting ? check(src) : tryInstall(M, i, src);
  if (r && r.ok && waiting) {
    M.cut(i);
    s.state = 'running'; s.woven = src; toWeave[i] = src;
    note(`script ${i + 1} is ready; it starts when the ${Nm.scripts} run again`);
    save();
    return { ok: true, error: null, waiting: true };
  }
  if (r && r.ok) {
    s.woven = src;
    s.state = M.status().some(x => x.slot === i && x.state === 'running') ? 'running' : 'draft';
    note(s.state === 'running' ? `script ${i + 1} is running` : `script ${i + 1} has nothing to run: notes only`);
  } else {
    M.cut(i);                 // nothing half-woven stays running
    s.state = 'draft'; s.woven = null;
    const e = (r && r.error) || { line: 0, msg: 'would not run' };
    note(`script ${i + 1}, line ${e.line}: ${e.msg}`, 'fault');
    save();
    return { ok: false, error: e };
  }
  save();
  return { ok: true, error: null };
}

export function cutSlot(i) {
  const s = operator.slots[i];
  if (!s || !operator.machine) return;
  operator.machine.cut(i);
  toWeave[i] = null;
  s.woven = null;
  s.state = s.src.trim() ? 'cut' : 'empty';
  note(`script ${i + 1} stopped`);
  save();
}

export function saveDraft(i, src) {
  const s = operator.slots[i];
  if (!s) return;
  src = String(src == null ? '' : src);
  if (src === s.src) return;
  s.src = src;
  if (s.state !== 'running' || src !== s.woven) s.state = !src.trim() && s.woven == null ? 'empty' : s.woven != null && src === s.woven ? 'running' : 'draft';
  save();
}

export function lessonNow() {
  const act = G.act || 1;
  return LESSONS.find(l => !operator.done.has(l.id) && l.act <= act) || null;
}

/* ---------- the shell: one line at a time, run at once ---------- */

let shell = null, shellSay = () => {};
const SHELL_WORDS = new Set(['let', 'if', 'each', 'while', 'wait', 'stop']);

// above: the text in the editor. Its rites can be called from the shell, so a key can be tried by hand: (&key 5)
export function shellRun(line, above = '', print = () => {}) {
  line = String(line).trim();
  if (!line || !W) return;
  const out = (text, tone) => print(text, tone);
  shellSay = out;
  if (!shell) {
    const base = makeHost(W);
    shell = createMachine({
      ...base,
      known: (kind, name) => (kind === 'verb' && name === 'print' ? 'ok' : base.known(kind, name)),
      verb: (name, args, ctx) => {
        if (name !== 'print') return base.verb(name, args, ctx);
        shellSay(args.map(v => showThing(base, v)).join('  '), 'answer');
        return true;
      },
    }, { maxSteps: 2000 });
    shell.onLog = (slot, at, text, tone) => shellSay(text, tone === 'info' ? '' : 'err');
  }
  const first = (line.match(/^[a-z_]+/) || [''])[0], isVerb = VERBS.some(v => v.name === first) || first === 'print';
  const code = isVerb ? '!' + line : /^[!&]/.test(line) || SHELL_WORDS.has(first) ? line : '!print ' + line;
  const was = sink;
  sink = out;
  try {
    const n = above.split('\n').length;
    let r = above.trim() ? shell.install('shell', above + '\n' + code, n) : shell.install('shell', code);
    if (!r.ok && above.trim() && !(r.error && r.error.line > n)) r = shell.install('shell', code);      // the thread above is half written: leave it out
    if (!r.ok) out(r.error.msg, 'err');
  } catch { out('too tangled to read', 'err'); } finally { sink = was; }
}
// A thing printed whole, the way a programmer wants to see it.
function showThing(host, v) {
  if (Array.isArray(v)) return v.length ? (typeof v[0] === 'object' ? '\n' : '[') + v.slice(0, 12).map(x => showThing(host, x)).join(typeof v[0] === 'object' ? '\n' : ', ') + (v.length > 12 ? ` ... ${v.length} in all` : '') + (typeof v[0] === 'object' ? '' : ']') : '[]';
  if (!v || typeof v !== 'object') return fmt(v);
  const ps = ['hp', 'body', 'wanted', 'hunted', 'doubt', 'hold', 'armed', 'kind', 'dist', 'dir'].map(k => [k, host.prop(v, k)]).filter(p => p[1] !== undefined);
  return host.label(v) + '  ' + ps.map(([k, x]) => `.${k} ${fmt(x)}`).join('  ');
}

/* ---------- a key against the wall ---------- */

export function runKey(src, test) {
  const world = practiceWorld({}, null), g = world.G;
  g.op.slack = test.city.slack; g.tempExit = test.city.door;
  const base = makeHost(world);
  let got, bad = null;
  const M = createMachine({ ...base,
    known: (kind, name) => (kind === 'verb' && name === 'answer_' ? 'ok' : base.known(kind, name)),
    verb: (name, args, ctx) => { if (name !== 'answer_') return base.verb(name, args, ctx); got = args[0]; return true; },
  }, { maxLines: 61 });
  M.onLog = (slot, line, text, tone) => { if (tone === 'fault' && !bad) bad = { no: text, line }; };
  const r = M.install(0, `${src}\n!answer_ (&key ${D.shown(test.x)})`);
  if (!r.ok) return /^no rite &key/.test(r.error.msg) ? { no: 'there is no rite called key in here:  rite key x: ... end', line: 0 } : /^&key wants/.test(r.error.msg) ? { no: 'a key takes one thing:  rite key x: ... end', line: 0 } : { no: r.error.msg, line: r.error.line };
  if (bad) return bad;
  if (got === undefined) return { no: 'the key never gave an answer. It cannot wait, or stop', line: 0 };
  if (typeof got === 'number' && Math.abs(got - Math.round(got)) < 1e-6) got = Math.round(got);
  return { y: got };
}
export function breakWall(src, { saveKey = true } = {}) {
  // The tap controls have their own draft. A miss there must not overwrite
  // a half-written key from the full editor on the same device.
  if (saveKey) { D.deep.keySrc = String(src); D.save(); }
  const r = D.tryKey(t => runKey(String(src), t));
  if (r.ok) { note(`${r.wall.name} is down`, 'info'); if (typeof state.emit === 'function') state.emit('wallDown', r.n); }
  return r;
}

/* ---------- practice weaves ---------- */

function practiceWorld(sc, record) {
  const wren = { kind: 'player', id: 'player', name: 'Iris', x: 0, y: 0, hp: 100, maxHp: 100, body: 60, alive: true, ...(sc.wren || {}) };
  const g = ensure({
    t: 0, player: wren, registrar: null, stand: null, act: 3, heat: new Map(),
    ushers: (sc.guards || []).map(d => ({
      kind: 'usher', id: d.id, name: `a ${Nm.watcher}`, x: d.x || 0, y: d.y || 0, hp: d.hp == null ? 55 : d.hp, maxHp: d.maxHp || 55,
      gun: !!d.armed, variant: d.variant, target: d.onwren ? wren : null, alive: true, stun: 0, leaving: false, atk: { phase: 'idle', t: 0 },
    })),
    residents: (sc.sleepers || []).map(d => ({
      kind: 'resident', id: d.id, name: d.name, x: d.x || 0, y: d.y || 0, hp: 60, maxHp: 60, doubt: d.doubt || 0, hold: d.hold, alive: true, awake: false,
    })),
    freed: [], raid: sc.raid == null ? null : { t: sc.raid, who: { name: 'someone', out: true } },
    op: { unlocked: true, auto: true, down: 0, fetchT: 0, slack: 100, slackMax: 100, slots: 1 },
  });
  if (sc.wren && sc.wren.heat) g.heat.set('player', sc.wren.heat);
  const hall = { crate: sc.tins == null ? 3 : sc.tins, lockers: [], wardens: (sc.drones || []).map(d => ({ id: d.id, x: d.x || 0, y: d.y || 0 })), console: { x: 0, y: 0 }, lampOff: 0 };
  return { G: g, hall, fx: { feed() {}, sfx() {} }, unlocked: 'all', record, exit: { x: 400, y: 0 } };
}

export function practice(src, lessonId) {
  const lesson = lessonId == null ? lessonNow() : LESSONS.find(l => l.id === lessonId);
  if (!lesson) return { ok: false, error: { line: 0, msg: 'no lesson to practise' }, passed: false, lines: ['no lesson to practise'] };
  src = String(src == null ? '' : src);
  const sc = lesson.scenario || {}, calls = [], lines = [];
  const world = practiceWorld(sc, calls), g = world.G;
  const M = createMachine(makeHost(world));
  let seen = 0;
  const flush = () => { for (; seen < calls.length; seen++) { const c = calls[seen]; lines.push(`${c.t.toFixed(1)}s  !${c.verb} ${c.args.map(v => (v && typeof v === 'object' && !Array.isArray(v) ? v.kind === 'usher' ? 'guard ' + v.id : v.name || v.id : fmt(v))).join(', ')}`.trimEnd()); } };
  M.onLog = (slot, line, text, tone) => { flush(); if (tone !== 'info') lines.push(`${g.t.toFixed(1)}s  ${tone === 'refuse' ? 'refused' : 'line ' + line}: ${text}`); };
  const r = M.install(0, src);
  if (!r || !r.ok) {
    const e = (r && r.error) || { line: 0, msg: 'would not run' };
    return { ok: false, error: e, passed: false, lines: [`line ${e.line}: ${e.msg}`] };
  }
  const find = id => g.ushers.find(u => u.id === id) || g.residents.find(x => x.id === id) || world.hall.wardens.find(x => x.id === id);
  const script = (sc.script || []).slice().sort((a, b) => a.t - b.t);
  const dt = 0.1, steps = Math.round((sc.dur || 5) / dt);
  let next = 0;
  for (let i = 0; i <= steps; i++) {
    while (next < script.length && script[next].t <= g.t + 1e-6) {
      const s = script[next++];
      if (s.wren) Object.assign(g.player, s.wren);
      for (const id in s.guard || {}) {
        const u = find(id), ch = s.guard[id];
        if (!u) continue;
        for (const k in ch) { if (k === 'onwren') u.target = ch[k] ? g.player : null; else if (k === 'armed') u.gun = !!ch[k]; else u[k] = ch[k]; }
      }
      if (s.emit) M.emit(s.emit, typeof s.with === 'string' ? find(s.with) || null : s.with == null ? null : s.with);
    }
    M.tick(dt);
    stepTimers(world, dt);
    for (const u of g.ushers) if (u.stun > 0) u.stun = Math.max(0, u.stun - dt);
    if (g.raid) g.raid.t = Math.max(0, g.raid.t - dt);
    g.t = Math.round((g.t + dt) * 1000) / 1000;
  }
  flush();
  const verdict = lesson.goal(calls, { src });
  const passed = verdict === true;
  if (passed) {
    lines.push(`passed: ${lesson.reward} is yours`);
    const fresh = !operator.done.has(lesson.id);
    learn(lesson);
    if (fresh) {
      save();
      note(`lesson ${lesson.id} passed: ${lesson.reward}`);
      if (typeof state.emit === 'function') state.emit('lesson', lesson.id);
    }
  } else lines.push(`not yet: ${typeof verdict === 'string' ? verdict : 'that is not what was asked'}`);
  return { ok: true, error: null, passed, lines };
}

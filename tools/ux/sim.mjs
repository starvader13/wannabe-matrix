// UX logger: tests/story.smoke.mjs plus a line for every message that appears on screen (from the onboarding audit).
// Usage: SEED=7 LESSONS=teach node tools/ux/sim.mjs > log.txt; node tools/ux/metrics.mjs log.txt
// A headless play-through of the real game logic, start to finish: node tests/story.smoke.mjs
// SEED=n picks another run of the dice; GOAL=3 plays the short game; SOLIDS=1 lays down the street's furniture;
// TRAFFIC=1 drives the cars and keeps the 3D street's rules; LESSONS=teach or prove plays it with the lessons on.
// Any exception, NaN position or failed check ends it.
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

const S = new URL('../../src/', import.meta.url).href;
const { G, listen, SKILLS } = await import(S + 'state.js');
const world = await import(S + 'world.js');
const { pressed, hit, endFrame } = await import(S + 'input.js');
const { makePlayer, updatePlayer } = await import(S + 'player.js');
const ag = await import(S + 'agents.js');
const { physics, live, hooks, pinned, holds } = await import(S + 'combat.js');
const { updateShots } = await import(S + 'guns.js');
const { initStory, updateStory, tickFade, switchControl, fighting } = await import(S + 'story.js');
const { updateDialog } = await import(S + 'ui.js');
const { hall, initHall, updateHall } = await import(S + 'hall.js');
const { initConsole, consoleOpen } = await import(S + 'console.js');
const pe = await import(S + 'persuade.js');
const { operator, installSlot } = await import(S + 'weft_host.js');
const { dist } = await import(S + 'util.js');
const { capture, clean } = await import(S + 'checkpoint.js');
const { seatOf } = await import(S + 'climax.js');
const { SLEEPERS, IDS, THINK } = await import(S + 'script/rescues.js');
const { CAMS } = await import(S + 'hacks.js');
const { READY, STARTERS } = await import(S + 'weft_book.js');
const SP = await import(S + 'script/spine.js');
const CAMP = await import(S + 'camp.js');
const { updateMenu } = await import(S + 'ui/menu.js');
const { CABINET_CAMP: CAMP_LINES } = await import(S + 'script/camp.js');

// Checkpoints: at every step of the story what would be saved is written out as text and read back, and must be the
// same story. SNAPS=file keeps them all, for tests/resume.smoke.mjs to carry on from.
const snaps = {};
function keep(name) {
  const s = capture(), text = JSON.stringify(s), back = clean(JSON.parse(text));
  assert(back, 'a checkpoint reads back at ' + name);
  assert(text.length < 3000, `a checkpoint is small (${text.length} bytes at ${name})`);
  for (const k of ['stage', 'goal', 'dreamed', 'rank', 'act', 'strikes', 'kills', 't', 'clues', 'wren', 'arc', 'tips', 'visits', 'sol', 'story', 'sl'])
    assert.deepEqual(back[k], s[k], `${k} survives the round trip at ${name}`);
  // Who walked out is a compact string on disk (src/checkpoint.js), the same people at the same work once read back.
  assert.deepEqual(back.freed.map(f => f.id + ':' + f.role), G.freed.filter(r => /^r\d+$/.test(r.id)).map(r => r.id + ':' + (SKILLS.includes(r.role) ? r.role : '')), `freed survives the round trip at ${name}`);
  assert.equal(back.stage, G.stage); assert.equal(back.freed.length, G.freed.length);
  snaps[name] = back;
}

/* ---------- boot, as main.js does it ---------- */

world.gen(); G.view.w = 1000; G.view.h = 600;
if (process.env.SOLIDS) world.layStreetSolids();      // SOLIDS=1: the 3D street's furniture stands in the way, as in the browser
// TRAFFIC=1: the 3D street's own rules too, as in the browser: the cars driving, people keeping to the pavement and
// waiting at the kerb (src/traffic.js), the whole story long.
const tr = process.env.TRAFFIC ? await import(S + 'traffic.js') : null;
if (tr) { G.is3d = true; tr.initTraffic(); }
const home = world.places.home[0];
G.player = makePlayer(home.door.x, home.door.y + 6, home);
G.ents.push(G.player); G.byId.set('player', G.player);
ag.spawnResidents(30); ag.spawnOda(); initHall(); initStory(); initConsole();
G.started = true;
// LESSONS=teach|prove: as if New Game had been answered "Teach me as I go" or "I've played" (src/lessons.js). Without
// it no lessons run, which is the story as it always was (main.js starts them only from the title).
if (process.env.LESSONS) (await import(S + 'lessons.js')).startLessons(process.env.LESSONS);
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
      const pa = holds(a, b), pb = holds(b, a);                // as main.js: one in a grip does not give
      if (pa && pb) continue;
      const push = (min - d) / (pa || pb ? 1 : 2), ux = dx / d, uy = dy / d;
      if (!pa) world.moveEntity(a, -ux * push, -uy * push);
      if (!pb) world.moveEntity(b, ux * push, uy * push);
    }
  }
}
function update(dt) {
  const inSim = G.realm === 'sim';
  G.slow = inSim && (p.perfectT > 0 || p.focusOn) && !(p.ko > 0);
  G.ts += ((G.slow ? 0.22 : 1) - G.ts) * Math.min(1, dt * 12);
  if (G.gapStop > 0) G.ts = 0;                   // the gap between ticks: as main.js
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
  if (tr) tr.updateTraffic(wdt);
  separate();
  ag.updateTally(wdt);
  updateStory(dt);
  for (const f of G.fx) f.t += dt;
  for (const f of G.floaters) { if (f.t === 0) { floated.push(f.text); everFloated.add(f.text); } f.t += dt; }
  G.fx = G.fx.filter(f => f.t < f.life);
  G.floaters = G.floaters.filter(f => f.t < f.life);
  G.residents = G.residents.filter(r => r.alive);
  G.ushers = G.ushers.filter(u => u.alive);
  G.ents = G.ents.filter(e => e.alive);
}

// everFloated: every floater of the run (floated is cleared now and then); which argument lands first is the dice's.
// bannerLog: every banner put up, and when (banners queue behind one another now: a check says "within N s", never
// "on this very frame"; Batch I).
const bannerLog = []; let lastBanner = null;
const bannerSince = (re, t0) => bannerLog.some(b => b.t >= t0 && re.test(b.title));
const BANNER_SOON = Number(process.env.BANNER_SOON || 8);   // (BANNER_SOON=40 measures an older build)
const fed = [], heard = new WeakSet(), floated = [], banners = new Set(), everFloated = new Set();
const __N = await import(S + 'ui/notices.js');
const __lessons = await import(S + 'lessons.js');
const __prompts = await import(S + 'prompts.js').catch(()=>null);
// Every line said and every line dropped (src/pace.js, Batch I), for tools/ux/pacing.mjs: SAY when it was said, DROP
// when it was let go unshown (late: waited too long; over: its moment passed; replaced: a warning took its place).
const __pace = await import(S + 'pace.js').catch(() => null);
const __V = { tallyLine: 'CTRL', tickLine: 'MAX', thought: 'THINK', banner: 'BAN' };
__pace?.hookPace?.((ev, voice, line, why) => console.log(`[${G.t.toFixed(1).padStart(7)}] st${G.stage} ${G.realm} ${(ev === 'say' ? 'SAY' : 'DROP').padEnd(6)}| ${__V[voice] || voice}${ev === 'say' && line.story ? '*' : ''} ${ev === 'drop' ? why + ' ' : ''}${String(line.text).slice(0, 240)}`));
const __last = {};
function __log(k, v) { const t = (v==null||v==='')?'':String(v); if (__last[k] === t) return; __last[k] = t; if (t || ['LESSN','BANNR','OBJ','MARK'].includes(k)) console.log(`[${G.t.toFixed(1).padStart(7)}] st${G.stage} ${G.realm} ${k.padEnd(6)}| ${t.slice(0,260)}`); }
function __watch() {
  __log('OBJ', G.objective);
  __log('HINT', G.hint && G.hint.text);
  __log('BANNR', G.banner && (G.banner.title + ' — ' + G.banner.text));
  __log('THINK', G.thought && G.thought.until > G.t && G.thought.text);
  __log('CTRL', G.tallyLine && G.tallyLine.until > G.t && G.tallyLine.text);
  __log('MAX', G.tickLine && G.tickLine.until > G.t && G.tickLine.text);
  __log('NOPE', G.nope && G.nope.text);
  __log('FEED', G.feed[0] && G.feed[0].text);
  __log('DLG', G.dialog && (G.dialog.speaker + ': [' + (G.dialog.idx||0) + '/' + G.dialog.pages.length + '] ' + G.dialog.pages[G.dialog.idx||0] + (G.dialog.options ? ' {' + G.dialog.options.map(o=>o.label).join(' | ') + '}' : '')));
  try { const s = __lessons.cardUp() ? __lessons.cardState() : null; __log('LESSN', s && `${s.teacher} L${s.n} ${s.title}: ${s.goal||''} ${s.line||''}`); } catch(e) { __log('LESSN','ERR '+e.message); }
  __log('LLAST', __lessons.LS.last && (__lessons.LS.last.id + ':' + __lessons.LS.last.how)); __log('LACT', __lessons.LS.active && (__lessons.LS.active.id + ' step ' + __lessons.LS.active.step));
  // What a desktop window actually shows this frame (src/ui/notices.js takeTurns: one voice at a time).
  try {
    const d = { touch: false, real: G.realm === 'real' }; __N.takeTurns(d); const T = __N.turn;
    const tl = G.tallyLine, tk = G.tickLine, th = G.thought;
    __log('S_BAN', T.banner && (G.won && G.t - G.wonT < 9 ? 'WON' : G.banner && G.banner.title));
    // (Batch I: takeTurns says which voice is on screen, turn.show: Max's calls about this moment under a banner, a
    // fight tip before the voices, nothing over a talk.)
    const sh = T.show || {};
    __log('S_CTRL', sh.tallyLine && tl.text);
    __log('S_MAX', sh.tickLine && tk.text);
    __log('S_THNK', sh.thought && th.text);
    const f = __N.latest(); __log('S_FEED', f && f.text);
  } catch (e) { __log('S_ERR', e.message); }
  __log('MARK', G.guide && G.guide.mark && G.guide.mark.label);
}
function frame(dt = 1 / 30) {
  G.t += dt;
  __watch();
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
  if (G.banner) banners.add(G.banner.title);
  if (G.banner && G.banner !== lastBanner) { lastBanner = G.banner; bannerLog.push({ title: G.banner.title || '', t: G.t }); }
  for (const e of G.ents) if (!Number.isFinite(e.x) || !Number.isFinite(e.y)) throw new Error('NaN position on ' + e.id);
  if (!Number.isFinite(hall.me.x) || !Number.isFinite(hall.me.y)) throw new Error('NaN in the Hall');
  for (const k of ['hold', 'scramble', 'tempExit']) if (!Number.isFinite(G[k])) throw new Error('NaN in G.' + k);
  if (!Number.isFinite(G.op.slack) || !Number.isFinite(p.hp) || !Number.isFinite(p.body)) throw new Error('NaN in slack, hp or body');
  if (!frozen) endFrame();
}

/* ---------- a pair of hands ---------- */

const say = (...a) => console.log(...a);
const press = code => pressed.add(code);
// A blow's hitstop holds keys until it thaws (src/main.js): a key pressed then lands a few frames late, as in the browser.
const thaw = () => { for (let i = 0; i < 30 && G.hitstop > 0; i++) frame(); };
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
// The six's lines on the way out, and their camp scenes, are read the same way (and kept, to check them).
const scenesRead = [];
const readScenes = () => { while (G.dialog && !G.dialog.options && /^(Ruth|Adrian|Cass|Nico|Ines|Bas|Elias|Mira|Max|Control|Iris.*)$/.test(G.dialog.speaker)) { const d = G.dialog; scenesRead.push(...d.pages); G.dialog = null; if (d.onEnd) d.onEnd(); } };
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
  adv();                                     // a conversation may have a page or two before its choices
  assert(G.dialog && G.dialog.options, 'a menu should be open for ' + re);
  const i = G.dialog.options.findIndex(o => re.test(o.label));
  assert(i >= 0, 'no option ' + re + ' among: ' + G.dialog.options.map(o => o.label).join(' | '));
  assert(!G.dialog.options[i].disabled, `option ${re} is greyed out (${G.dialog.options[i].note})`);
  press('Digit' + (i + 1)); frame();
}
const option = re => { adv(); return G.dialog.options.find(o => re.test(o.label)); };
const pages = () => (G.dialog ? G.dialog.pages.join(' | ') : '');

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
  // (Or Shades Control sent after her knocked her down, TRAFFIC=1 seed 11: she gets up first. No prompt while down.)
  for (let go = 0; go < 6 && !G.dialog; go++) {          // a stand-in she clipped may still be swinging at her
    if (gone(a)) throw new Gone(a.name);
    if (go) { quiet(); until(() => live(a) && !(p.stun > 0) && !(p.ko > 0) && !(G.hitstop > 0), 8); }
    if (walkUp(a, bring) === null) continue;
    press('KeyE'); frame();
  }
  assert(G.dialog && G.dialog.speaker === a.name, `talking to ${a.name} (hint: ${G.hint && G.hint.text})`);
  // Control's paper may be about them (named on a notice, or the one who named someone: src/civic.js civicMenu).
  // That comes first; "Talk about something else" opens the ordinary conversation.
  if (G.dialog.options && G.dialog.options.some(o => o.label === 'Talk about something else') || (G.dialog.pages || []).some(t => /name is on the notice/.test(t))) {
    if (option(/^Talk about something else$/)) { seen.civicMenus = (seen.civicMenus || 0) + 1; choose(/^Talk about something else$/); }
  }
}

const seen = { variants: new Set(), acts: [], out: 0, steady: 0, lost: 0, stands: 0, calls: [] };
listen('guard', u => seen.variants.add(u.variant || (u.host ? 'possessed' : 'guard')));
listen('act', n => seen.acts.push(n));
listen('out', () => seen.out++);
listen('steady', () => seen.steady++);
listen('resettle', () => seen.lost++);
listen('grab', () => seen.grabs = (seen.grabs || 0) + 1);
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
assert(friend.forgot, 'two clues and Control tidies the friend');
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
assert(G.dialog.locked && G.dialog.speaker === 'Ruth', 'the choice at the tower is a locked scene');
press('Escape'); frame(); assert(G.dialog, 'Escape does not close it');
adv(); assert.deepEqual(G.dialog.options.map(o => o.label), ['Push the hand to eleven past', 'Let Control take your hands']);
press('Escape'); frame(); assert(G.dialog && G.dialog.options, 'nor the choice');
// On some seeds she lets Lethe take her hands first: twenty seconds at her father's table, then Charon asks again.
if (SEED % 4 === 3) {
  choose(/Let Control take/); assert.equal(G.story.stayed, 1); assert(p.auto && G.oda.hidden);
  run(2, () => press('KeyW')); assert(p.auto, 'her keys do nothing while Control has her');
  assert(until(() => !p.auto, 25), 'her hands come back');
  assert(dist(p, G.cafeSeat.hers) < 30, 'she was walked to the chair across from her father');
  assert(until(() => !G.oda.hidden, 70), 'Ruth is back at the tower');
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
assert(!(G.hint && G.hint.kind === 'console'), 'no console for Iris before Max is introduced');
put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame(); assert.equal(G.hint.kind, 'dark', 'the cot waits for Ruth');
press('KeyE'); frame(); run(0.5); assert.equal(G.realm, 'real');
put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); frame(); press('KeyE'); frame();
assert(G.dialog && G.dialog.locked && G.dialog.speaker === 'Ruth', 'Ruth at the lamp');
for (let i = 0; i < 12 && G.dialog; i++) { press('KeyE'); frame(); }
assert(G.story.toldHall && hall.ateOnce, 'she has heard it, and eaten');
put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame(); assert.equal(G.hint.kind, 'cot');
press('KeyE'); frame(); run(2);
assert.equal(G.realm, 'sim'); assert.equal(G.stage, 3);
keep('3');

/* ---------- 3: the first Shade, beaten with her own hands ---------- */

adv(); assert(!G.dialog);
assert(until(() => G.stage === 4, 60, fightAll), 'the first Watcher goes down');
say('3. Watcher beaten: kills', G.usherKills, 'hp', Math.round(p.hp));
adv(); assert(!G.dialog, 'Ruth has said her piece');
quiet(); run(1, calm);

/* ---------- 4: the loom is running ---------- */

assert(G.op.unlocked);
keep('4');
assert.deepEqual(operator.slots.slice(0, 2).map(s => s.state), ['running', 'running'], 'both starters woven at stage 4');
assert.deepEqual(operator.machine.status().map(s => s.state), ['running', 'running']);
assert.equal(G.act, 1); assert.equal(G.op.slots, 2);
G.goal = GOAL; frame();
assert(G.objective.endsWith(`(0 of ${GOAL} freed)`), G.objective); assert([1, 2].includes(pe.flow().step), 'the objective comes from flow()');

// hurt under 35 hp: the Shades are held, and it costs slack. (His scripts' chatter reaches her feed once he has said
// who he is: before that it stays on his console, Batch H. As if his first line had come.)
G.story.maxNamed = true;
{
  G.op.slack = 100; G.hold = 0; p.hp = 40; const mark = fed.length;
  const g = ag.spawnGuard(p); g.spawnT = 0; put(g, beside(p, 34));
  assert(until(() => G.hold > 0, 8), 'a blow under 35 hp fires !hold');
  say('4. hurt at hp', Math.round(p.hp), '-> hold', G.hold.toFixed(1), 'slack', Math.round(G.op.slack), '|', fed.slice(mark).filter(t => /^Max/.test(t)).join(' / '));
  assert(G.hold > 4 && G.hold <= 5); assert(G.op.slack < 75 && G.op.slack > 65, 'hold 5 costs 30');
  assert(said(/^Max: one coming, (north|east|south|west)$/, mark), 'the Watcher was called out');
  const age = g.age; run(1); assert.equal(g.age, age, 'held Watchers do nothing at all');
  p.hp = 100; assert(until(() => !g.alive || g.leaving, 30, i => strike(g, i)));
  quiet(); run(1.5, calm); G.hold = 0;
}
// keys 1 to 6: the hack list (src/hacks.js ORDER), shared with his feed. Her 1 is his 1: he loops the camera by her.
// Slot 2's starter adds a short hold to 1 when she is hunted; a locked number says when it comes.
{
  const was = { x: p.x, y: p.y }, cam = CAMS.find(c => clear(c.x + 90, c.y) || clear(c.x - 90, c.y)) || CAMS[0];
  put(p, clear(cam.x + 90, cam.y) ? { x: cam.x + 90, y: cam.y } : { x: cam.x - 90, y: cam.y });
  G.op.slack = 100; G.hold = 0; G.hacks.up = null; G.hacks.cool.cam = 0; cam.frozen = 0;
  let mark = fed.length;
  press('Digit1'); frame(); assert.equal(G.hacks.up?.id, 'cam', 'her 1 is his camera');
  assert(until(() => !G.hacks.up, 3)); assert(CAMS.some(c => c.frozen > 0), 'a camera is looped');
  assert(!said(/answers key|^1 FREEZE CAMERA:/, mark), 'the hack answered: nothing to warn about');
  mark = fed.length;
  const door = G.act >= 2 || G.arc.runs > 0;
  press('Digit2'); frame();
  assert(door ? G.hacks.up?.id === 'door' || said(/^2 OPEN DOOR: /, mark) : said(/^2 OPEN DOOR unlocks /, mark), 'her 2 is his door: ' + fed.slice(mark).join(' | '));
  // (A locked hack is locked all through: his scripts do not hear it.)
  assert.deepEqual(seen.calls, door ? [1, 2] : [1], 'his scripts heard the same numbers, the locked one not at all');
  assert(floated.includes('1 FREEZE CAMERA') && floated.includes('2 OPEN DOOR'));
  G.hacks.up = null;
  press('KeyO'); frame(); assert.equal(G.op.auto, false);
  G.hold = 0; G.op.slack = 100; press('Digit1'); frame(); assert.equal(G.hold, 0, 'a paused loom adds nothing');
  press('KeyO'); frame(); assert.equal(G.op.auto, true);
  G.hold = 0; G.scramble = 0; G.tempExit = 0; G.hacks.up = null; put(p, was);
  say('   keys 1 and 2 asked for his camera and his door; O pauses the loom');
}
// Argus feeds her when the body runs low (only while hunger is switched on)
if (!G.bodyOff) {
  // It is her one portion for the day (src/camp.js feedIris): counted out at dawn, so nothing more leaves the crate.
  G.camp.ate = 0; G.camp.shared = 0; G.camp.fed = 1;
  const tins = hall.crate + hall.lockers.reduce((n, l) => n + l.tins, 0);
  p.body = 25; G.op.slack = 100;
  assert(until(() => G.op.fetchT > 0, 7), 'body under 30 sends Max for a tin');
  assert.equal(hall.crate + hall.lockers.reduce((n, l) => n + l.tins, 0), tins);
  assert(until(() => p.body > 60, 14), 'the tin lands');
  assert.equal(G.camp.ate, G.camp.day, 'that was her portion today');
}
// Argus's seat, and the console
{
  quiet();                                       // no Watcher left on her from the minutes above: this is about the seat
  thaw(); press('Tab'); frame(); assert.equal(G.control, 'tick'); assert.equal(G.realm, 'real');
  // Tab sits him down at his console and puts him straight on the street feed (src/switching.js). Before he and Iris
  // have met he stays on the line; after, F stands him up in the Hall.
  assert(G.watch, 'Max starts on the street feed'); press('KeyF'); frame(); assert(G.watch, 'before they have met, F keeps him on the line');
  const met = !!G.story.metArgus; G.story.metArgus = true;
  press('KeyF'); frame(); assert.equal(G.watch, null, 'F stands him up'); G.story.metArgus = met;
  put(hall.me, { x: hall.console.x + 10, y: hall.console.y + 20 }); hall.grace = 99; frame();
  assert.equal(G.hint.kind, 'console'); press('KeyE'); frame();
  assert.equal(consoleOpen(), false); assert.equal(G.code, false, 'no page to draw on: the editor stays shut');
  thaw(); press('Tab'); frame(); assert.equal(G.control, 'wren'); assert.equal(G.realm, 'sim');
  quiet();
  // a Drone catches Argus: he is down for 45 seconds and so are his threads (after the moment before he can be played again)
  assert(until(() => !(G.swapCd > 0), 3)); thaw(); press('Tab'); frame(); assert.equal(G.control, 'tick');
  const mark = fed.length, w = hall.wardens[0];
  assert(until(() => G.control === 'wren', 4, () => { hall.grace = 0; put(hall.me, { x: w.x + Math.cos(w.facing) * 70, y: w.y + Math.sin(w.facing) * 70 }); }), 'the Drone sees Max');
  assert(said(/caught Max/, mark)); assert(G.op.down > 43);
  G.hold = 0; G.op.slack = 100; press('Digit1'); frame(); assert.equal(G.hold, 0, 'no thread answers while Max is down');
  thaw(); press('Tab'); frame(); assert.equal(G.control, 'wren', 'and Tab does not reach him');
  assert(until(() => G.op.down <= 0, 46, calm)); assert(said(/Max is back at the console/, mark));
  until(() => !(p.ko > 0), 5, calm);           // a Shade may have stepped out of Tobiah meanwhile (src/rescues.js)
  const back = fed.length; press('Digit1'); frame();
  assert(!said(/is down/, back), 'he answers again: ' + fed.slice(back).join(' | ')); G.hold = 0; G.hacks.up = null;
  say('   a Drone caught Max: threads stopped for 45s, then came back');
  quiet();
}

/* ---------- the loop: convince, wake, defend, walk out ---------- */

const sleepers = () => G.residents.filter(r => !r.bot && !r.awake && !r.kin && !r.chose && !r.authored && live(r) && !(r.shutT > 0));
let misses = 0, landed = 0;

// Blind guesses, on purpose, to walk the miss path: a wrong hold costs patience, the right hold's gentler line before
// trust costs nothing ("nearly"), and out of patience they stop listening, though the menu stays open for small talk.
function argue(a) {
  const d0 = a.doubt;
  for (let round = 0; round < 3 && !a.argued && a.doubt < 3; round++) {
    if (a.shutT > 0) {
      const text = walkUp(a, true); assert.match(String(text), /not listening \d+s/);
      press('KeyE'); frame(); adv();
      assert(G.dialog && G.dialog.options, 'shut out: the menu still opens');
      assert(option(/Make your case/).disabled && /not listening/.test(option(/Make your case/).note), 'but the case waits');
      assert(!option(/^Chat/).disabled, 'small talk still reaches them'); G.dialog = null;
      assert(until(() => !(a.shutT > 0) || gone(a), 30, calm));
      if (gone(a)) throw new Gone(a.name);
      assert(a.patience >= 2, 'patience comes back');
    }
    converse(a);
    assert.match(G.dialog.sub, new RegExp('held by ' + pe.holdName(a.hold)), 'Iris read what holds them: ' + G.dialog.sub);
    assert(G.dialog.card && G.dialog.card.slots.length === 3, 'the conversation carries its card');
    choose(/Make your case/);
    const skip = new Set();
    for (let k = 0; k < 6 && !a.argued && !(a.shutT > 0); k++) {
      const before = a.patience, i = G.dialog.options.findIndex((o, j) => j < 4 && !o.disabled && !skip.has(j));
      if (i < 0) break;
      const label = G.dialog.options[i].label;
      press('Digit' + (i + 1)); frame();
      if (a.argued) break;
      const now = G.dialog?.options?.find(o => o.label === label);
      if (now && /^nearly/.test(now.note)) { skip.add(i); assert.equal(a.patience, before, 'nearly: no patience lost'); continue; }
      misses++; assert.equal(a.patience, a.shutT > 0 ? 0 : before - 1, 'a miss costs patience');
      assert(a.tried.size > 0, 'a miss is remembered on them');
    }
    if (a.shutT > 0) { assert.equal(Math.round(a.shutT), pe.ESC.shut); adv(); }
    G.dialog = null;
  }
  if (a.argued) { landed++; assert(a.doubt > d0, 'the right argument adds a pip'); }
  else if (a.shutT > 0) { G.dialog = null; assert(until(() => !(a.shutT > 0) || gone(a), 30, calm)); }
}

function convince(a) {
  converse(a);
  const hint = G.hint.text;
  assert.match(hint, /doubt [0-3]\/3$/, 'the hint shows the doubt: ' + hint);
  assert(G.dialog.options.every(o => typeof o.note === 'string' || o.label === 'Walk away'), 'every option has its note');
  if (a.doubt < 3) { const w = option(/^Wake them/); assert(w.disabled); assert.equal(w.note, 'needs doubt 3/3'); }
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
  assert.match(w.label, new RegExp(`Control will send ${n} Watcher`));
  const stands = seen.stands;
  for (let go = 0; go < 4 && !G.stand; go++) {
    if (go) { assert(floated.includes('BROKEN OFF'), 'a wake that stops says so: ' + floated.join('|')); quiet(); converse(a); }
    else quiet();                    // nobody already after her (a report earlier in the walk): the wake itself is what is tested
    floated.length = 0;
    choose(/^Wake them/);
    assert(p.channel && p.channel.anchor === a);
    until(() => G.stand || !p.channel, 3);
  }
  assert(G.stand, 'the wake cannot fail');
  assert.equal(G.stand.who, a); assert.equal(G.stand.phase, 'warn'); assert.equal(G.stand.n, n);
  assert(a.dazed && a.awake && !a.steady); assert.equal(seen.stands, stands + 1);
  assert.match(G.banner.title, /^CONTROL HEARD · \d Watchers? coming for /);
  assert.equal(pe.flow().step, 3);
  return n;
}

function defend(a) {
  const x = a.x, y = a.y, t0 = G.t;
  const won = until(() => !G.stand, 150, i => {
    const u = nearest(foes(), a);
    if (u) strike(u, i); else if (dist(p, a) > 60) goTo(a, 30);
    if (G.stand && G.stand.phase === 'wave') assert.equal(pe.flow().left, G.stand.n - G.stand.spawned + G.ushers.filter(g => g.wave === G.stand.id && g.alive && !g.leaving).length);
  });
  assert(won, 'the wave ends');
  assert(a.steady && a.follow && a.dazed, `${a.name} is steady (awake ${a.awake}, doubt ${a.doubt}, wren hp ${Math.round(p.hp)})`);
  assert(Math.hypot(a.x - x, a.y - y) < 140, 'they held their ground');
  const t1 = G.t;
  assert(until(() => bannerSince(/IS STEADY$/, t0), BANNER_SOON, () => { if (dist(p, a) > 60) goTo(a, 30); }), 'the steady banner within ' + BANNER_SOON + ' s');
  say('   steady banner after', (G.t - t1).toFixed(1) + 's');
}

function walkOut(a, how) {
  const n = G.freed.length;
  if (how === 'door') {                       // Argus holds the front door open; the way out is there instead
    // His slip-away calls add her front door to hack 1 (the camera, unlocked from the start: a locked hack gets no
    // add-ons), whether or not a camera is in reach.
    assert.equal(installSlot(1, READY.find(r => r.id === 'slip').src).ok, true);
    G.op.slack = 100; press('Digit1'); assert(until(() => G.tempExit > 50, 0.5), 'key 1 adds the front door, even pressed on the frame a blow lands');
    assert.equal(installSlot(1, STARTERS[1]).ok, true);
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
  const was = a.doubt, d0 = a.authored ? (named(a), was) : k < 3 ? convince(a) : (pe.addDoubt(a, 3 - a.doubt, 'was talked round'), was);
  if (k >= 3 || a.authored) { shoo(corner, a); put(a, corner); a.act = { type: 'idle', t: 9 }; }
  const lie = a.authored === 'ines' && G.story.inesLie;
  const n = lie ? wakeLetGo(a) : wakeUp(a);
  if (!lie) defend(a);
  if (k === 0) {
    // lose them, find them again
    // Past FOLLOW.lost they call for her for FOLLOW.grace seconds, then stop; inside FOLLOW.regain they come again.
    const far = world.places.home.map(h => h.door).sort((x, y) => dist(y, a) - dist(x, a))[0];
    put(p, { x: far.x, y: far.y + 6 });
    assert(dist(p, a) > ag.FOLLOW.lost);
    run(1); assert(a.follow && a.lostT > 0, 'calling for her, still following');
    run(ag.FOLLOW.grace); assert(!a.follow, `past ${ag.FOLLOW.lost} for ${ag.FOLLOW.grace}s they stop`);
    goTo(a, 60); run(0.2); assert(a.follow, `within ${ag.FOLLOW.regain} they come again`);
    // dawdle, and Lethe sends another. They can be told to wait where they are meanwhile
    converse(a, false); assert.match(G.dialog.sub, /steady · following you/); choose(/Stay here/); assert(a.stay && !G.dialog);
    const waitAt = { x: a.x, y: a.y }, mark = fed.length;
    assert(until(() => said(/Every 35s they stay inside/, mark), 40, calm), `a Watcher is sent for someone who lingers (${JSON.stringify({ steady: a.steady, dazed: a.dazed, awake: a.awake, alive: a.alive, dying: a.dying, away: a.away, insideT: a.insideT, out: a.out, x: a.x | 0, y: a.y | 0 })})`);
    assert(foes().concat(G.ushers.filter(u => u.spawnT > 0)).some(u => u.target === a), 'and it is after them');
    assert(until(() => !G.ushers.some(u => !u.leaving), 40, i => { calm(); a.insideT = 0; const u = nearest(foes().filter(g => dist(g, a) < 110 || dist(g, p) < 150), p); if (u) strike(u, i); }), 'it is beaten where they stand');
    assert(a.steady && !a.out && dist(a, waitAt) < 60, 'and they are still steady, where they were told to wait');
    converse(a, false); assert.match(G.dialog.sub, /steady · waiting here/); choose(/Come with me/); assert(!a.stay);
  }
  const role = ag.traitName(a);
  walkOut(a, k === 1 ? 'door' : 'tower');
  assert(a.out && G.freed.includes(a) && !G.residents.includes(a));
  if (a.authored) outScene(a);
  say(`   ${G.freed.length}. ${a.name} is out · started at doubt ${d0} · wave of ${n} · ${role} · act ${G.act} rank ${G.rank}`);
  quiet(); run(0.5, calm);
}

/* ---------- the six named sleepers, each through their own rescue (src/script/rescues.js) ---------- */

const named6 = id => G.residents.find(r => r.authored === id && !r.bot && !r.out);
// In an order that changes with the seed. Mira needs Argus, who is met after the first rescue; and the first rescue
// carries the checks on a dawdling follower, so it is not Ines when Lethe lets her go.
const order6 = IDS.slice().sort(() => Math.random() - 0.5);
while (order6[0] === 'mira' || order6[0] === 'ines') order6.push(order6.shift());
const nextNamed = () => { const id = order6.find(id => named6(id)); return id ? named6(id) : null; };
const lieToInes = SEED % 2 === 1;
// Somewhere to talk: the quiet corner by the tower (the clock is in sight), or a spot by a building's door.
function talkAt(a, spot) {
  G.dialog = null;
  if (spot) { shoo(spot, a); put(a, spot); a.act = { type: 'idle', t: 9 }; put(p, beside(a, 20)); frame(); press('KeyE'); frame(); assert.equal(G.dialog && G.dialog.speaker, a.name); }
  else converse(a);
  adv();
}
const doorSpot = b => beside({ x: b.door.x, y: b.door.y }, 30);
const S_ = a => SLEEPERS[a.authored];

// Marks can also land outside a conversation (someone seen walking out, a Shade coming apart), so every check is
// relative: what each step adds, and every page heard along the way.
function named(a) {
  const S = S_(a), id = a.authored, heard = [];
  const hear = () => { if (G.dialog) heard.push(...G.dialog.pages); };
  const pick1 = (re, d) => { const d0 = a.doubt; choose(re); hear(); if (d) assert.equal(a.doubt, Math.min(3, d0 + d), `${re} adds ${d}`); };
  // Their hold's lines: the strong one lands; the gentle one may only say 'nearly' (no trust yet), so try the other.
  const arg = texts => {
    choose(/^Make your case/); const d0 = a.doubt;
    for (const o of G.dialog.options.filter(o => texts.has(o.label))) { const i = G.dialog.options.findIndex(x => x.label === o.label); press('Digit' + (i + 1)); frame(); hear(); if (a.doubt > d0) break; }
    assert.equal(a.doubt, Math.min(3, d0 + 1), 'their hold\'s line adds 1');
  };
  const due = (a.marksDue || []).length > 0 || a.doubt >= 3;      // then the marks (or a ready line) speak first
  talkAt(a); hear();
  assert.match(G.dialog.sub, new RegExp(S.full), 'the sub names them in full');
  const hello = due || heard.includes(S.hello);
  if (id === 'cass') {
    assert(due || (heard.includes(S.hello) && heard.includes(S.think) && G.dialog.speakers.includes(THINK)), 'Cass does not know her; Iris thinks of the coffee');
    if (a.doubt < 3) assert(option(/^Make your case/).disabled && option(/^Make your case/).note === S.noCase, 'nothing to argue with Cass');
    assert(!a.trusted && (a.rel.get('player') || 0) < 30, 'the wipe took the friendship with it');
    talkAt(a, doorSpot(world.places.cafe[0])); hear(); p.coins = Math.max(p.coins, 2);
    if (a.doubt < 3) { pick1(/^Buy her a coffee/, 1); assert(a.trusted && heard.includes(S.coffee), 'a coffee, at the café: she trusts you'); }
    if (a.doubt < 3) { talkAt(a); hear(); pick1(/^Point at it/, 1); assert(heard.includes(S.sky)); }
    assert(heard.includes(S.marks[3]), 'the dare');
  } else if (id === 'nico') {
    assert(hello);
    if (a.doubt < 3) { choose(/^Make your case/); pick1(/Who is paying/, 1); }
    if (a.doubt < 3) { talkAt(a); hear(); pick1(/^Point at it/, 1); }
    assert(heard.includes(S.marks[2]), 'the milk');
    assert(heard.includes(S.marks[3][0][1]) && heard.includes(S.marks[3][1][1]), 'he knows why it is ten past four');
  } else if (id === 'ines') {
    // Tobiah is at her elbow. The first time Iris comes near, a Shade steps out of him.
    G.dialog = null;
    // (Iris walking up to talk to her may already have been the first time: then the Shade is out of him already.)
    const stepped = r => G.ushers.some(u => u.host === r && u.alive && !u.dying);       // (still stepping out, too)
    const t = G.residents.find(r => r.tobiah && (live(r) || stepped(r))); assert(t, 'Control plays Tobiah beside her');
    const worn = stepped(t);
    shoo(corner, a); put(a, corner); a.act = { type: 'idle', t: 9 }; put(p, beside(a, 110));
    if (!worn) { put(t, beside(a, 30)); a.tobiahWorn = false; }
    const mark = worn ? 0 : fed.length; frame(); frame();
    assert(G.ushers.some(u => u.host === t), 'a Watcher stepped out of Tobiah'); assert(said(new RegExp(S.possessed), mark));
    assert(until(() => !foes().length, 40, i => { calm(); fightAll(i); }), 'and was beaten'); quiet(); run(0.5, calm);
    talkAt(a); hear(); assert(hello);
    if (a.doubt < 3) { choose(/^Make your case/); pick1(/What colour are his eyes/, 1); assert(heard.includes(S.arg[1])); }
    if (a.doubt < 3) { talkAt(a); hear(); pick1(/^Point at it/, 1); }
    assert(heard.includes(S.marks[3]), 'she asks'); assert(option(/Tell her the truth/) && option(/waiting outside/));
    assert.equal(option(/^Tell her/).label, S.truth.label);
    choose(lieToInes ? /waiting outside/ : /Tell her the truth/); hear();
    assert.equal(G.story.inesLie, lieToInes);
    assert(heard.includes((lieToInes ? S.lie : S.truth).lines[1][1]));
    if (lieToInes) assert.match(option(/^Wake her/).label, /Control will send no one/);
  } else if (id === 'bas') {
    assert(hello);
    if (a.doubt < 3) { choose(/^Make your case/); pick1(/When did you last lose/, 1); }
    if (a.doubt < 3) {
      // (A Shade out after her, Tobiah's say, from passing Ines on the way: dealt with first, or its blow breaks off the run.)
      if (foes().length) { G.dialog = null; assert(until(() => !foes().length, 40, i => { calm(); fightAll(i); }), 'nobody after her'); quiet(); }
      talkAt(a); p.coins = Math.max(p.coins, 4); choose(/Challenge him at Lantern Run/); assert(pages().includes(S.challenge)); adv(); G.dialog = null;
      assert(a.challenged && a.arcade, 'he heads for the arcade');
      const arc = a.arcade, mark = fed.length;
      assert(until(() => dist(a, arc.door) < 70, 40, i => { calm(); if (i % 30 === 0 && dist(a, arc.door) > 70 && a.act.type !== 'goto') put(a, beside(arc.door, 40)); }), 'Bas waits at the arcade');
      // (Tobiah's Shade, out of him as she passed Ines, may be on her by now: dealt with first, or a blow, or the stagger
      // it leaves, breaks off the run.)
      if (foes().length) { assert(until(() => !foes().length, 40, i => { calm(); fightAll(i); }), 'nobody after her'); quiet(); if (dist(a, arc.door) > 70) put(a, beside(arc.door, 40)); }
      // (A Watcher after her at the door is a fight, and a fight offers no game (src/story.js findHint: no errands
      // mid-fight): one that turns up while she settles there is dealt with first, then she stands at the door again.)
      for (let tries = 0; tries < 4; tries++) {
        shoo(arc.door, a, 50); put(p, { x: arc.door.x, y: arc.door.y + 8 }); frame();
        // (Read once the world is moving: in a hit-stop from a blow nearby, the prompt is still the last one worked out.)
        until(() => !(p.stun > 0) && !(G.hitstop > 0), 3, calm); frame();
        if (!fighting()) break;
        assert(until(() => !foes().length && !fighting(), 40, i => { calm(); fightAll(i); }), 'nobody after her at the arcade'); quiet();
        if (dist(a, arc.door) > 70) put(a, beside(arc.door, 40));
      }
      assert.match(G.hint?.text || '', /Lantern Run/, JSON.stringify({ hint: G.hint, fight: fighting() })); press('KeyE'); frame();
      assert(until(() => G.dialog, 4), 'a run while he watches'); hear();
      assert(said(/^NEW HIGH SCORE\. For both of you\.$/, mark)); assert(a.shown && a.doubt === 3);
      assert(heard.includes(S.scored), 'that is not how a score works');
    }
    assert(heard.includes(S.marks[3]), 'it just says so');
  } else if (id === 'elias') {
    assert(hello); assert.equal(a.patience, 4);
    pick1(/^Chat/); assert(heard.includes(S.chat[0]) && !a.trusted, 'he trusted the last one');
    const right = new Set(pe.ARGS.pride.map(x => x[0]));
    if (a.doubt < 2) {
      choose(/^Make your case/);
      const wrong = G.dialog.options.findIndex((o, j) => j < 4 && !right.has(o.label)), before = a.patience;
      press('Digit' + (wrong + 1)); frame();
      assert(before - a.patience >= 2, 'a miss costs him twice the patience');
      if (a.shutT > 0) { G.dialog = null; assert(until(() => !(a.shutT > 0), 50, calm)); talkAt(a); hear(); }
      else { G.dialog = null; talkAt(a); hear(); }
      arg(right);
    }
    if (a.doubt < 2) { talkAt(a); hear(); pick1(/^Point at it/, 1); }
    assert.equal(a.doubt, 2);
    assert(heard.includes(S.marks[1]) && heard.includes(S.marks[2]), 'the woman by the lamp; being taken');
    assert(!pe.addDoubt(a, 1, 'saw something') && a.doubt === 2, 'nothing but her word will do');
    talkAt(a); hear(); assert.equal(option(/^Make your case/).note, S.capNote);
    pick1(/Promise him the door back in/, 1); assert(G.story.eliasPromise);
    assert(heard.includes(S.promise.lines[1][1]));
  } else if (id === 'mira') {
    assert(due || (heard.includes(S.hello) && heard.includes(S.think)));
    assert(heard.includes(S.before), 'Max, before she says anything clever');
    if (a.doubt < 1) arg(new Set(pe.ARGS.fear.map(x => x[0])));
    assert.equal(a.doubt, 1);
    talkAt(a); assert(option(/^Point at it/).disabled && option(/^Point at it/).note === S.capNote, 'Iris alone adds one mark at most');
    // Walk her to a camera: she follows.
    choose(/Walk her to a camera/); adv(); G.dialog = null;
    const cam = CAMS.find(c => dist(c, a) > 200) || CAMS[0];
    const spot = beside(cam, 50), d0 = dist(a, spot);
    put(p, spot); run(3, calm);
    assert(dist(a, spot) < d0 - 40, 'Mira walks with her');
    // Whatever came for Iris on the walk over (a report, a Shade in someone) is sent off: this scene is Argus's.
    quiet(); shoo(cam, a, 60); put(a, beside(cam, 40)); a.act = { type: 'idle', t: 9 }; put(p, beside(a, 20)); frame(); press('KeyE'); frame(); adv();
    assert.equal(G.dialog.speaker, 'Mira');
    choose(/Stand her under the camera/);
    for (let i = 0; i < 12 && !G.dialog.options; i++) { hear(); press('KeyE'); frame(); }
    hear();
    for (const [, line] of S.camera) assert(heard.includes(line), 'heard: ' + line);
    assert.equal(a.doubt, 3, 'Max talked her round');
  }
  G.dialog = null;
  assert.equal(a.doubt, 3, a.name + ' is convinced');
}

// Ines, told he is waiting: Lethe lets her go, and nobody comes.
function wakeLetGo(a) {
  converse(a); choose(/^Wake her · Control will send no one/);
  assert(until(() => a.dazed, 3)); frame();
  assert(!G.stand && a.steady && a.follow && a.letGo, 'awake, steady, and no wave');
  { const t0 = G.t - 4; assert(until(() => bannerSince(/IS AWAKE$/, t0), BANNER_SOON), 'the awake banner within ' + BANNER_SOON + ' s'); }
  return 0;
}

// What they say on the way out (or, for Elias and an Ines who was lied to, later at the camp).
function outScene(a) {
  const S = S_(a);
  assert.equal(G.story.rescued[G.story.rescued.length - 1], a.authored, 'rescued, in order');
  const camp = a.authored === 'elias' || (a.authored === 'ines' && G.story.inesLie);
  if (camp) { run(0.2); assert(!G.dialog || !S.out || G.dialog.pages[0] !== S.out[0][1], 'saved for the camp'); return; }
  assert(until(() => G.dialog, 1), 'a word on the way out');
  for (const [, line] of S.out) assert(G.dialog.pages.includes(line), 'out: ' + line);
  const after = fed.length; readScenes();
  if (S.after) { run(0.2); assert(said(new RegExp(S.after.slice(0, 20)), after), 'Max, after his mother'); }
}

// Before Argus has been met, Mira's camera is out of reach.
function miraBeforeArgus() {
  const m = named6('mira');
  converse(m); assert(!pages().includes(SLEEPERS.mira.before), 'no Max yet');
  const o = option(/camera/); assert(o && o.disabled && /not met Max/.test(o.note), 'the camera waits for Max');
  G.dialog = null; m.greeted = false;
  say('   Mira waits for Max:', o.note);
}

// 1: one of the six
say('A. the loop · the six in the order', order6.join(', '), '· Ines is', lieToInes ? 'told he is waiting' : 'told the truth');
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
miraBeforeArgus();
freeOne(nextNamed(), 0);
keep('4b');
// After the first rescue Max calls by radio. Nothing waits for the meeting: it gives him his escort hacks.
{
  assert(said(/First one out/), 'Max on the radio after the first one out');
  // (Batch E: the objective is one clause and the most urgent goal wins: with someone convinced and waiting to be woken,
  // the wake is the line; otherwise the meeting.)
  assert(pe.flow().step >= 2 ? /^Wake |^Answer /.test(G.objective) && !/console/.test(G.objective) : /Someone at the console wants to meet you/.test(G.objective), G.objective);
  const next = sleepers().find(r => r.doubt >= 1);
  if (next) { const d0 = next.doubt; pe.addDoubt(next, 3 - next.doubt, 'test'); converse(next); assert(!option(/^Wake them/).disabled, 'a wake is open before the meeting'); G.dialog = null; next.doubt = d0; }
  quiet(); put(p, exit); shoo(p); G.oda.hidden = true; frame();
  assert.equal(G.hint.kind, 'exit'); press('KeyE'); frame(); assert(until(() => G.realm === 'real' && !G.fade, 5, calm), 'logged out to meet him');
  hall.grace = 99; put(hall.me, { x: hall.console.x + 10, y: hall.console.y + 30 }); frame();
  assert.equal(G.hint.kind, 'argus'); press('KeyE'); frame();
  assert(G.dialog && G.dialog.locked && G.dialog.speaker === 'Max');
  for (let i = 0; i < 10 && G.dialog; i++) { press('KeyE'); frame(); }
  assert(G.story.metArgus, 'met');
  put(hall.me, { x: hall.myCot.x + 36, y: hall.myCot.y }); frame(); assert.equal(G.hint && G.hint.kind, 'cot', JSON.stringify(G.hint)); press('KeyE'); frame();
  assert(until(() => G.realm === 'sim' && !G.fade, 5, calm), 'and back in'); G.oda.hidden = false;
  say('B. met Max at his console');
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
  const lost = seen.lost, grabs0 = seen.grabs || 0, t0 = G.t;
  assert(until(() => !G.stand, 120, calm), 'the wave reaches them');
  // A Watcher's grip, not a blow, puts them back; they keep two marks and are not sulking.
  assert(!a.awake && !a.dazed && !a.steady, 'resettled'); assert.equal(a.doubt, pe.ESC.backTo); assert.equal(seen.lost, lost + 1);
  assert(!(a.shutT > 0) && !a.argued && !a.shown); assert(a.touched); assert(seen.grabs > grabs0, 'a grab first');
  assert(until(() => bannerSince(/WAS PUT BACK TO SLEEP$/, t0), BANNER_SOON, calm), 'the put-back banner within ' + BANNER_SOON + ' s');
  assert.match(String(walkUp(a, false)), /doubt 2\/3$/);
  say('C. lost stand:', a.name, 'grabbed and put back, doubt', a.doubt);
  quiet(); run(1, calm);
}

// 2 and 3: harder cases, all through the menu
free(1, 1);
free(0, 2);
keep('4c');
say('   arguments that landed:', landed, 'that missed:', misses, '| floaters seen:', ['+1 doubt', 'CLEAN WAKE', 'BRACED'].filter(t => floated.includes(t)).join(', '));
assert(everFloated.has('+1 doubt'), 'a landed argument shows its pip over their head');

// from three out, someone at the camp wavers: Argus goes and talks to them
function steadyTheDoubter() {
  if (!G.doubt || G.doubt === 'done') return;
  quiet(); until(() => !(G.swapCd > 0), 3); thaw(); press('Tab'); frame(); assert.equal(G.control, 'tick');
  if (G.watch) { press('KeyF'); frame(); }     // he sits down at the console: up, to walk to the lamp
  put(hall.me, { x: hall.camp.x + 20, y: hall.camp.y - 20 }); hall.grace = 99; frame();
  if (G.hint && G.hint.kind === 'douse') { press('KeyE'); frame(); frame(); }
  assert.equal(G.hint.kind, 'doubt'); press('KeyE'); frame(); adv();
  choose(/The truth/); assert.equal(G.doubt, 'done');
  thaw(); press('Tab'); frame(); assert.equal(G.control, 'wren');
  say('D. the doubter stays');
}

for (let k = 3; G.stage === 4 && k < 30; k++) {
  run(0.2, calm); steadyTheDoubter();
  const a = nextNamed();
  if (a) freeOne(a, k); else free(2, k);
}
if (GOAL >= 6) { assert.deepEqual(G.story.rescued.slice().sort(), IDS.slice().sort(), 'all six are out'); assert.deepEqual(G.story.rescued, order6); }
run(1, calm);
say('E. freed', G.freed.length, '· acts', seen.acts.join(','), '· slots', G.op.slots, '· guards seen:', [...seen.variants].join(', '), '· threads', operator.machine.status().map(s => s.state).join(','));
if (GOAL >= 8) {
  assert.deepEqual(seen.acts, [2, 3]); assert.equal(G.act, 3); assert.equal(G.op.slots, 4);
  assert(seen.variants.has('caller') && seen.variants.has('bulwark'), 'both variants turned up');
}
assert.equal(G.rank, 5, 'rank 6 is not a head count: it is earned in the Warden fight');
assert.deepEqual(operator.machine.status().slice(0, 2).map(s => s.state), ['running', 'running'], 'the starters never faulted');

/* ---------- 5: the Warden ---------- */

assert.equal(G.stage, 5);
// The district turned when the last of the six was out: her words on the way out first, then Charon, then the Warden.
assert(SP.BEFORE_WARDEN.every(l => scenesRead.includes(l)), 'Ruth spoke before the Warden came');
keep('5');
const K = G.registrar, sol = G.byId.get('r0'), worn = K && K.host === sol;
assert(K && sol.kin); assert.equal(worn, !!sol.away, 'the Warden wears Adrian if he is there to be worn');
// The Filing: at a quarter it catches her, and only {focus} (after Charon has spoken) opens the gap.
const caught = { held: false, early: false, gap: false, stopped: false, knelt: false };
assert(until(() => G.stage === 6, 120, i => {
  p.hp = Math.max(p.hp, 60); p.body = 90; if (!caught.gap) K.hp = Math.min(K.hp, Math.max(1, K.maxHp * 0.2));
  else if (!K.kneel) K.hp = Math.min(K.hp, 40);
  const f = G.filing;
  if (f && f.phase === 'held') {
    caught.held = true;
    if (!f.open && i % 4 === 0) { press('KeyQ'); caught.early = true; }      // too soon: nothing happens
    else if (f.open && f.cue) press('KeyQ');                                  // the soft prompt is up: take it
    return;
  }
  if (f && f.phase === 'gap') { caught.gap = true; if (G.gapStop > 0) caught.stopped = true; }
  if (G.story && G.story.filed) caught.gap = true;
  if (K.kneel) { caught.knelt = true; readScenes(); if (dist(p, K) > 40) goTo(K, 24); if (!p.channel) press('KeyE'); return; }
  if (live(K)) { if (dist(p, K) > 50) goTo(K, 26); if (i % 4 === 0) press('KeyJ'); }
}), 'the Warden comes apart');
assert(caught.held && caught.early && caught.gap && caught.stopped, 'caught, waited for, and let go between ticks: ' + JSON.stringify(caught));
assert.equal(G.rank, 6, 'rank 6, earned'); assert(G.story.filed);
if (worn) assert(caught.knelt, 'it knelt, and she held his hand');
assert(banners.has('CONTROL IS LOSING THE DISTRICT'), 'the district turned (banner): ' + [...banners].slice(-4).join(' / '));
say('F. stage', G.stage, '| Adrian back', !sol.away, 'cracked', !!sol.cracked, 'doubt', sol.doubt, '|', G.objective);
keep('6');
if (worn) { assert(!sol.away && sol.cracked); assert.equal(sol.doubt, 3, 'Adrian is convinced once the Warden is gone'); }
quiet();
run(20, i => { calm(); p.hp = 100; if (foes().length) fightAll(i); });
assert(!G.over);
say('G. twenty more seconds: no errors');

/* ---------- 6: Adrian at four eleven, and the cabinet ---------- */

run(3, calm);
assert(!G.ushers.some(u => live(u) && !u.leaving && u.target === p), 'Control sends nobody in step 6');
if (worn && live(sol)) {
  assert.match(G.objective, /Sit with your father/);
  const seat = seatOf(sol);
  assert(until(() => dist(sol, seat) < 40, 40, calm), 'Adrian goes back to the window table');
  shoo(sol, sol, 70); goTo(sol, 22); frame();
  assert.equal(G.hint && G.hint.kind, 'sit', 'the prompt at his table: ' + (G.hint && G.hint.text));
  press('KeyE'); frame(); run(2.4);
  assert(G.story.met411, 'she sat down across from him, and the clock moved');
  assert(Math.abs(SP.minuteHand(G, 0) - 11 / 60 * 2 * Math.PI) < 1e-9, 'every clock reads four eleven');
  assert(until(() => sol.dazed, 15, calm), 'he talks, and wakes on his own');
  assert(!G.stand, 'no wave comes for him');
  put(sol, beside({ x: exit.x + 20, y: exit.y }, 30)); put(p, beside(exit, 40));
  assert(until(() => sol.out, 15, calm), 'he walks out on his own feet');
  assert(said(/Adrian Hale walked out on his own feet/) && G.won, 'and the district is awake');
}
put(p, exit); shoo(p); G.oda.hidden = true; frame();
assert.equal(G.hint.kind, 'exit'); press('KeyE'); frame(); run(5, calm);
assert.equal(G.realm, 'real');
// The scenes kept for the camp play once Iris is in the Hall: Elias to Charon, and Ines if she was told he waits.
if (GOAL >= 6) {
  const want = [SLEEPERS.elias.camp[2][1], ...(G.story.inesLie ? [SLEEPERS.ines.outLie[0][1]] : [])];
  assert(until(() => want.every(l => scenesRead.includes(l)), 6, calm), 'the camp scenes played');
  say('   at the camp:', want.join(' / '));
}
// The camp (src/camp.js): whatever it needs of Iris right now first, then every council it owes, held at the lamp
// and answered a different way over the seeds. Then a look at the camp panel.
{
  const c = G.camp; assert(c && CAMP.active(c).length >= 2, 'a camp of the people she freed');
  for (let n = 0; n < 4 && c.ev; n++) {
    const ev = c.ev, at = CAMP.eventSpot(c);
    put(hall.me, { x: at.x + (ev.kind === 'raid' ? 10 : 52), y: at.y - (ev.kind === 'raid' ? 40 : 0) }); hall.grace = 99; frame();
    if (ev.kind === 'raid') { assert.equal(G.hint && G.hint.kind, 'douse'); press('KeyE'); frame(); run(ev.t + 1, calm); }
    else { assert.equal(G.hint && G.hint.kind, 'campev', JSON.stringify(G.hint)); press('KeyE'); frame(); adv(); press('Digit1'); frame(); }
    say('   at the camp:', ev.kind, ev.kind === 'raid' ? '· lamp doused' : '· ' + ev.name + ' talked round');
  }
  let held = 0;
  while (c.queue.length && held < 5) {
    put(hall.me, { x: hall.camp.x + 10, y: hall.camp.y - 40 }); hall.grace = 99; frame();
    assert.equal(G.hint && G.hint.kind, 'council', JSON.stringify(G.hint)); press('KeyE'); frame();
    assert(G.dialog && G.dialog.locked && G.dialog.council, 'the meeting is a locked scene');
    const key = G.dialog.council; adv();
    const n = G.dialog.options.length; press('Digit' + (1 + (SEED + held) % n)); frame();
    assert(G.dialog && G.dialog.speaker === 'The camp', 'one closing line');
    say('   council:', key, '·', G.dialog.pages[0]); press('KeyE'); frame();
    held++;
  }
  assert(held >= 1 && !c.queue.length, 'the camp met');
  press('KeyC'); frame(); assert(G.menu && G.menu.screen === 'camp', 'C opens the camp panel');
  press('Escape'); updateMenu(); endFrame(); assert(!G.help && !G.menu, 'and Esc closes it');      // this harness has no pause loop
  say('   the camp: day', c.day, '·', CAMP.active(c).length, 'out ·', Math.floor(c.tins), 'tins ·', c.ration, 'rations · leans', CAMP.lead(c));
}
put(hall.me, { x: hall.cabinet.x, y: hall.cabinet.y + 55 }); hall.grace = 99; frame();
assert.equal(G.hint.kind, 'cabinet'); press('KeyE'); frame(); adv();
assert(G.dialog.pages.some(pg => Object.values(CAMP_LINES).includes(pg)), 'Control speaks of the camp');
assert.equal(G.dialog.speaker, 'Control');
choose(SEED % 2 ? /Leave it running and open the door/ : /Pull the breaker/);       // both endings, between them, over the seeds
assert(G.dialog && !G.over, 'Control has one last word'); adv(); press('KeyE'); frame();
assert(G.over && G.over.win);
run(1);
say('H. ending:', G.over.title, '· freed', G.freed.length, '·', Math.round(G.t), 'seconds of play');

const faults = operator.log.filter(l => l.tone === 'fault');
assert.deepEqual(faults, [], 'no thread faulted');
assert.deepEqual(errors, [], 'nothing was written to console.error');
if (process.env.SNAPS) (await import('node:fs')).writeFileSync(process.env.SNAPS, JSON.stringify(snaps));
say('checkpoints read back at', Object.keys(snaps).join(' '));
if (process.env.LESSONS) say('lessons:', G.lessons.started.join(','), '· saved as', capture().ls, '· card shown', Math.round(G.lessons.cardShownT), 's');
say('ok');

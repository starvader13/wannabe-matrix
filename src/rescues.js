// The street side of the six authored rescues (story treatment §5): what happens around the conversations that
// src/persuade.js runs. Tobiah walking beside Ines, Bas waiting at the arcade, Mira walking with Iris to a camera,
// the lines each one says on the way out, the scenes that wait for the camp, and Argus noticing when a line goes
// quiet. Story flags written here live in G.story: rescued (authored ids, in the order they walked out) and silent
// (names of the people whose line went quiet). Lines are in src/script/rescues.js.
import { G, feed, listen, think } from './state.js';
import { places } from './world.js';
import { dist } from './util.js';
import { live, newFighter } from './combat.js';
import { order, possess, goneForGood } from './agents.js';
import { addDoubt, sayAs, cameraBy, oddityHere, atWalkTo } from './persuade.js';
import { hall } from './hall.js';
import { tickSay } from './tick.js';
import { SLEEPERS, IDS, pagesOf, silentLine } from './script/rescues.js';
import { Nm } from './names.js';

const story = () => (G.story ??= {});
const sleeping = a => !!a && a.alive && !a.dying && !a.awake && !a.out && !a.bot;
export const authored = id => G.residents.find(r => r.authored === id && !r.bot) || G.freed.find(r => r.authored === id) || null;
// Words on the way out still waiting to be said (story.js lets them finish before Charon speaks).
export const streetScenes = () => scenes.length;
// The district is Lethe's to lose only once all six are out. A short test game (G.goal under six) keeps the count.
export const sixOut = () => G.goal < IDS.length || IDS.every(id => authored(id)?.out);

const scenes = [];                   // lines waiting for a quiet moment on the street
// The camp scenes waiting for Iris in the Hall: the ids are kept in G.story.campDue, so a Continue still plays them.
// Each has what it needs to be true when it plays (Ines's is about the lie she was told: only if she was told it).
const CAMP_SCENE = {
  ines: { needs: st => !!st.inesLie, make: () => ({ lines: SLEEPERS.ines.outLie, sub: `at the camp · ${Nm.ruth} has told her` }) },
  elias: { needs: () => true, make: () => ({ lines: SLEEPERS.elias.camp, sub: 'at the camp · face to face' }) },
};
// The queue, always a list of scene ids (a save can hold anything there): anything else is dropped. Made only when
// something goes in it (make), so a story that never needed one saves none.
const NONE = Object.freeze([]);
export function campDue(make = false) {
  const st = story(), q = st.campDue;
  if (q === undefined && !make) return NONE;
  if (!Array.isArray(q) || q.some(id => typeof id !== 'string' || !Object.hasOwn(CAMP_SCENE, id))) st.campDue = Array.isArray(q) ? q.filter(id => typeof id === 'string' && Object.hasOwn(CAMP_SCENE, id)) : [];
  return st.campDue;
}
// Still at the camp to say it: out, not taken back or gone back under, alive, and one of the camp now (not gone from
// it, nor fading).
function atCamp(a) {
  if (!a || !a.out || a.under || !G.freed.includes(a) || goneForGood(a)) return false;
  return !G.camp || G.camp.members.some(m => m.id === a.id && !m.gone && !m.fading);
}
let wired = false, tobiahT = 0, campT = 0;

export function initRescues() {
  scenes.length = 0; tobiahT = 0; campT = 0;
  if (wired) return;
  wired = true;
  listen('out', a => {
    if (!a || !a.authored) return;
    const st = story(), S = SLEEPERS[a.authored];
    st.rescued ??= [];
    if (!st.rescued.includes(a.authored)) st.rescued.push(a.authored);
    if (a.authored === 'ines') { const t = G.residents.find(r => r.tobiah); if (t) t.alive = false; }       // he was only ever for her
    if ((a.authored === 'ines' && st.inesLie) || a.authored === 'elias') { const q = campDue(true); if (!q.includes(a.authored)) q.push(a.authored); }
    else scenes.push({ lines: S.out, after: S.after || null });
  });
  // Taken back before Iris saw them at the camp: the scene waiting for them there is gone with them.
  listen('taken', a => { if (a?.authored && G.story && G.story.campDue !== undefined) G.story.campDue = campDue().filter(id => id !== a.authored); });
  // A line went quiet for good: Argus says so, and the cabinet will remember the name.
  listen('silent', t => {
    if (!t || t.bot || t.authored) return;
    const st = story();
    (st.silent ??= []).push(t.name);
    const ids = st.silentIds ??= [];                     // the id beside the name, so a Continue silences the same person
    while (ids.length < st.silent.length - 1) ids.push('');
    ids.push(t.id);
    const n = hall.cots.findIndex(c => c.res === t) + 1;
    if (n > 0) tickSay(silentLine(n), { dur: 6, log: true });
  });
}

function play(list, sub, onEnd = null) {
  const pages = pagesOf('', list);
  G.dialog = { speaker: pages[0][0], speakers: pages.map(p => p[0]), sub, pages: pages.map(p => p[1]), idx: 0, options: null, onEnd };
}

// Lethe still plays Tobiah for Ines every afternoon: a stand-in at her elbow, with nobody inside.
function tobiah(ines, dt) {
  let t = G.residents.find(r => r.tobiah && live(r));
  if (!t) {
    if ((tobiahT -= dt) > 0) return;
    tobiahT = 40;
    t = newFighter('resident', ines.x + 18, ines.y, {
      id: 'tobiah', name: 'Tobiah', hp: 70, maxHp: 70, r: 9.5, speed: ines.speed, color: '#5d6b7a', hair: '#c9c4ba', skin: ines.skin,
      traits: { kind: 0.5, greedy: 0, temper: 0.05, timid: 0 }, needs: { food: 0, fun: 0, social: 0 },
      money: 0, home: ines.home, work: ines.work, rel: new Map(), awake: false, bot: true, tobiah: true, lag: 0, path: null, sawT: 1e9,
    });
    t.act = { type: 'idle', t: 1 };
    G.residents.push(t); G.ents.push(t); G.byId.set(t.id, t);
  }
  if (t.away) return;
  if (dist(t, ines) > 70 && t.act.type !== 'follow') order(t, 'follow', ines);
  if (t.act.type === 'follow') t.act.t = 20;
  // The first time Iris comes near her, Lethe steps a Shade out of him. Ines does not look up.
  const p = G.player;
  if (!ines.tobiahWorn && !G.stand && !G.dialog && G.realm === 'sim' && live(p) && !p.away && dist(p, ines) < 150 && dist(t, ines) < 220) {
    ines.tobiahWorn = true;
    possess(t, p);
    think(SLEEPERS.ines.possessed, 7);
  }
}

// Bas walks to the arcade when challenged, and waits there for Iris's run. Not forever: once she has been away from
// the arcade for BAS_WAIT seconds (or the whole challenge has dragged on for BAS_GIVE_UP), he gives up and drifts back
// to his afternoon. Nothing is lost: the challenge is offered again the next time she talks to him.
export const BAS_WAIT = 90, BAS_GIVE_UP = 240;
function bas(a, dt) {
  if (!a.challenged || a.shown || !a.arcade || a.stun > 0) return;
  const d = dist(a, a.arcade.door), p = G.player;
  a.basT = (a.basT || 0) + dt;
  if (d > 60) { if (a.act.type !== 'goto') order(a, 'goto', a.arcade); }
  else {
    a.act = { type: 'watch', other: a.arcade.door, t: 2, age: 0, phase: 'do' };
    a.basIdle = p && !p.away && dist(p, a.arcade.door) < 360 ? 0 : (a.basIdle || 0) + dt;      // she is near: he keeps waiting
  }
  if ((a.basIdle || 0) > BAS_WAIT || a.basT > BAS_GIVE_UP) basGivesUp(a);
}
function basGivesUp(a) {
  const S = SLEEPERS.bas;
  Object.assign(a, { challenged: false, arcade: null, basT: 0, basIdle: 0, drifted: true, path: null, act: { type: 'idle', t: 1 } });
  feed(`Bas: "${S.bored}"`);
  think(S.boredIris, 7);
}

// Iris played Lantern Run. With Bas watching, it says the same thing to both of them: his mark.
export function arcadeRun(b) {
  const a = authored('bas'), S = SLEEPERS.bas;
  if (!a || !sleeping(a) || !a.challenged || a.shown || !b || dist(a, b.door) > 160 || G.stage < 4) return false;
  a.shown = true;
  feed(S.score, 'good');
  addDoubt(a, 1, 'saw the score');
  sayAs(a, S.scored, 'the scoreboard · ');
  return true;
}

// Someone with doubt walks with Iris while she asks (src/persuade.js 'Walk with me', and Mira to a camera). Too far
// behind, or the time up, and they go back to their afternoon. Once they can see the thing she brought them to (or,
// for Mira, once she is under a camera), Iris is told to talk to them there.
const WALK_LOST = 420;
function walker(a, dt) {
  if (!(a.escort > 0)) return;
  a.escort -= dt;
  const p = G.player;
  const lost = a.authored !== 'mira' && p && dist(a, p) > WALK_LOST;          // Mira keeps after her to the camera
  if (a.escort <= 0 || a.argusSpoke || (a.shown && a.authored !== 'mira') || !p || p.away || lost) {
    if (a.escort > 0 && lost) feed(`${a.name} lost you, and went back to their afternoon.`, 'warn');
    a.escort = 0; a.walkTo = null;
    if (a.act.type === 'follow') a.act = { type: 'idle', t: 2 };
    return;
  }
  if (a.act.type !== 'follow' && G.dialog?.speaker !== a.name) order(a, 'follow', p);      // talking to her: they stand and listen
  if (a.act.type === 'follow') a.act.t = 5;
  if (a.authored === 'mira') {
    const cam = cameraBy(a);
    if (cam && a.underCam !== cam) { a.underCam = cam; feed('Mira is under a camera. Talk to her there.', 'good'); }
  } else if (!a.seeIt && oddityNear(a)) { a.seeIt = true; feed(`${a.name} can see it now. Talk to them here.`, 'good'); }
}
// One test with "Point at it": Iris is where something wrong is in plain sight (src/persuade.js oddity), or at the
// spot she was walking them to, with them beside her.
const oddityNear = a => dist(G.player, a) < 90 && (oddityHere() || atWalkTo(a));

export function updateRescues(dt) {
  // Cass: Lethe took Iris out of her memory, and the friendship went with it.
  const cass = G.residents.find(r => r.authored === 'cass' && !r.bot);
  if (cass && cass.forgot && !cass.wiped) { cass.wiped = true; cass.rel.set('player', 0); cass.trusted = false; }
  if (G.stage === 4 && G.realm === 'sim') {
    const ines = authored('ines');
    if (sleeping(ines) && !ines.away) tobiah(ines, dt);
    const b = authored('bas'); if (sleeping(b)) bas(b, dt);
  }
  if (G.stage === 4 && G.realm === 'sim') for (const r of G.residents) if (r.escort > 0 && sleeping(r)) walker(r, dt);
  if (G.dialog || G.fade) return;
  if (scenes.length) {
    const s = scenes.shift();
    play(s.lines, 'out', s.after ? () => tickSay(s.after, { dur: 7, log: true }) : null);
    return;
  }
  // The camp scenes wait until Iris is in the Hall to see them.
  if (G.realm === 'real' && G.control === 'wren' && campDue().length) {
    campT += dt;
    if (campT > 1.5) {
      campT = 0;
      // Played only with its speaker still at the camp, and what it is about still true; otherwise dropped.
      const id = campDue().shift(), sc = CAMP_SCENE[id];
      if (atCamp(authored(id)) && sc.needs(story())) { const s = sc.make(); play(s.lines, s.sub); }
    }
  } else campT = 0;
}

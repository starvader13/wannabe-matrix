// Argus's own hacks: what he does to the street himself, from the console, when you play him.
//   FREEZE CAMERA  Lethe keeps cameras on the corners. Each one sweeps a junction and reports Iris to Lethe the way a
//                  sleeper would. Argus loops one: for a while it shows an empty street, a blind spot.
//   OPEN DOOR      Argus unlocks a building for Iris alone. She steps in one door and out the far side, and nobody
//                  saw her leave. Lethe's own people still find it locked.
//   STOP TRAFFIC   Argus jams a junction: every car near it stops dead and he writes three more into the crossing.
//                  A Shade has to climb through the cars; Iris goes over them.
//   CHANGE NOTICE  Max rewrites one of Control's notices (src/civic.js correctNotice): a curfew lifts and places start
//                  to reopen, a Watched street stops asking, and a neighbour named on it keeps their place. Once per
//                  part of town per disturbance, only where there is something to change.
// He fires them from the street feed: the console's view of the street round Iris. Each one is a short upload, costs
// slack (his one budget, shared with the loom), has its own cooldown and raises TRACE (the meter the walls already
// use). A hot trace turns Lethe's attention to the street; a full one cuts his line and sends Shades, as knocking does.
import { G, feed, tally, emit } from './state.js';
import { T, W, H, PW, PH, buildings, walkPx, lineClear, tileAt, PLAZA, PAVE, plaza } from './world.js';
import { hRoads, vRoads, jamJunction } from './traffic.js';
import * as D from './deep.js';
import { MIND, sees, stir } from './mind/senses.js';
import { tell } from './mind/tally.js';
import { sfx } from './audio.js';
import { hit, down, moveAxes, mouse, device } from './input.js';
import { mulberry, dist } from './util.js';
import { hall } from './hall.js';
import { tickSay } from './tick.js';
import { whyNot } from './switching.js';
import { Nm, Up, poss, NO_TARGET } from './names.js';
import { liveNotices, noticeRefusal, correctNotice, noticeEp } from './civic.js';
import { FIX_FROM, MAX_FIX, FIX_BOUNCE } from './script/civic.js';

/* ---------- the balance, in one place ----------
   slack: what it costs Argus (his pool is 100, 120 after the seventh lesson, refilling at 3 a second plus 1 per fixer).
   trace: what it adds to TRACE (0 to 100; it drains 2.5 a second; at 100 his line is cut for 25 s and two Shades come).
   cool:  seconds before the same hack can be fired again.   up: seconds of upload before it takes.   lasts: seconds it holds.
   from:  when the story hands it to him.   short: its noun, where two share a row (her HUD's list, her phone's pills). */
// What Iris is told when she asks for one still locked (Batch E: plain, one line, no stacked colons).
// (Batch H: plain reasons, in the list's own order. "Seam" is not used here: it is also the log-out stone.)
export const UNLOCKS = { cam: `when ${Nm.max} comes on the line`, door: 'after your first rescue', traffic: 'after your first rescue',
  notice: `once you have met ${Nm.max}, while ${Nm.control} runs the City`, mask: `once you have met ${Nm.max}`, exit: `once you have met ${Nm.max}` };
export const HACKS = {
  //        key    name             slack trace cool  up    lasts   from
  cam:     { n: 1, label: 'FREEZE CAMERA', short: 'CAMERA', cost: 20, trace: 10, cool: 8, up: 0.6, lasts: 18, from: 'from your first day on the line' },
  door:    { n: 2, label: 'OPEN DOOR', short: 'DOOR', cost: 35, trace: 16, cool: 14, up: 0.9, lasts: 20, from: 'from your first rescue' },
  traffic: { n: 3, label: 'STOP TRAFFIC', short: 'TRAFFIC', cost: 45, trace: 24, cool: 20, up: 1.2, lasts: 10, from: 'from your first rescue' },
  notice:  { n: 4, label: Up.changeNotice, short: 'NOTICE', cost: 20, trace: 10, cool: 20, up: 0.8, lasts: 0, from: FIX_FROM },
  // The escort hacks, once Iris has met him: a woken person off Control's cameras, or a door near them as a way out.
  // (The feed is only ever read as Max: "you" is him, so the wait is for Iris to come to him.)
  mask:    { n: 5, label: Up.mask, short: Up.mask, cost: 30, trace: 14, cool: 45, up: 0.6, lasts: 20, from: `once ${Nm.iris} has come to meet you`, herFrom: `once you have met ${Nm.max}` },
  exit:    { n: 6, label: Up.exitDoor, short: Up.exitDoor, cost: 30, trace: 16, cool: 20, up: 0.9, lasts: 60, from: `once ${Nm.iris} has come to meet you`, herFrom: `once you have met ${Nm.max}` },
};
// THE HACK LIST (owner, 2026-12-24: Iris and Max share one list). This order is the list: number n is ORDER[n - 1],
// the same hack whoever presses it. Max fires it from his street feed; Iris's number key asks him for it, and he
// does that very hack at the best target round her (askHack). Max's scripts can add to an answer (on call n, where n
// is this number) but never swap it for another. Everything that shows a number (her HUD row and pills, his feed,
// the field notes, the console, the pad and touch hints) reads it from here, through hackRows.
export const ORDER = ['cam', 'door', 'traffic', 'notice', 'mask', 'exit'];
export const hackAt = n => ORDER[n - 1] || null;
// Masking puts the trace on Iris instead: Control looks harder for her while it cannot count them (35 heat takes her
// past the 30 at which it acts). A door out has to be a real way off: the walker still far from the tower, the door a
// short walk away (EXIT_MIN to EXIT_NEAR), once per walk out, and only for the one it was opened for.
// EXIT_NEAR is the owner's 250 px (2026-12-24): a door out is one they can see from where they stand.
export const MASK_HEAT = 35, EXIT_MIN = 80, EXIT_NEAR = 250, EXIT_FAR = 700;
const towerOut = () => ({ x: plaza.tower.x - 80, y: plaza.tower.y });
export const exitOk = r => !r.exitUsed && dist(r, towerOut()) > EXIT_FAR;
const exitBand = (r, d) => { const k = dist(r, d.front); return k >= EXIT_MIN && k <= EXIT_NEAR && walkPx(d.front.x, d.front.y); };
export const HK = {
  reach: 560,          // how far from Iris Argus's line reaches into the street
  snap: 120,           // the feed's cursor picks the nearest target this close
  noticed: 8,          // extra trace if a Shade watched the thing being hacked
  noticeR: 230,        // ...from this far, with a clear line
  onR: 48,             // a Shade standing this close to the target breaks the upload (half the slack comes back)
  hot: 60,             // trace at or over this after a hack: Lethe turns to the street it came from
  hotHeat: 22,         // ...and that much heat lands on Iris, placed round the hack, not on her
  surge: 6, surgeK: 1.35,   // a hot hack with the Warden out: it moves this much faster for this long
  // The cameras.
  camRange: 300, camCone: 0.5, camSweep: 0.6, camPeriod: 9, camSpot: 0.7, camHeat: 12, camGap: 4,
  // The jam: cars this close to the junction stop; Shades and the Warden inside it move at this pace.
  jamR: 150, jamPace: 0.5,
  slipR: 30, slipCd: 1.5,   // how close Iris has to be to a door to slip through, and the pause before the next
};

/* ---------- the street's hackable things ---------- */

export const CAMS = [], DOORS = [], JUNCS = [];
export function initHacks() {
  CAMS.length = DOORS.length = JUNCS.length = 0;
  // A camera on one corner of each inner junction, looking into it. The corner is fixed for the district.
  const rng = mulberry(41);
  for (let i = 1; i < vRoads.length - 1; i++) for (let j = 1; j < hRoads.length - 1; j++) {
    const jx = vRoads[i], jy = hRoads[j], corners = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    for (let k = 0, s = Math.floor(rng() * 4); k < 4; k++) {
      const [sx, sy] = corners[(s + k) % 4], x = jx + sx * 1.8 * T, y = jy + sy * 1.8 * T;
      const t = tileAt(Math.floor(x / T), Math.floor(y / T));
      if (t !== PAVE && t !== PLAZA) continue;
      const aim = Math.atan2(jy - y, jx - x);
      CAMS.push({ kind: 'cam', id: 'cam' + CAMS.length, name: 'The corner camera', x, y, aim, look: aim, ph: rng() * 6.28, frozen: 0, spot: 0, gap: 0, h: 3.3 });
      break;
    }
  }
  // Every building can be opened. The front door faces its yard; the far door is on the street behind.
  buildings.forEach((b, i) => {
    const cx = b.x + b.pw / 2, cy = b.y + b.ph / 2;
    const ways = [{ x: cx, y: b.y - T / 2 }, { x: b.x - T / 2, y: cy }, { x: b.x + b.pw + T / 2, y: cy }];
    const far = ways.find(w => walkPx(w.x, w.y));
    if (!far || !walkPx(b.door.x, b.door.y)) return;
    DOORS.push({ kind: 'door', id: 'door' + i, b, name: (b.type === 'home' ? 'a house' : 'the ' + b.type), x: cx, y: cy, front: { x: b.door.x, y: b.door.y }, far, open: 0 });
  });
  // Every junction can be jammed.
  for (const x of vRoads) for (const y of hRoads) if (x > T && y > T && x < PW - T && y < PH - T) JUNCS.push({ kind: 'traffic', id: `j${JUNCS.length}`, name: 'the junction', x, y });
  G.hacks = { cool: { cam: 0, door: 0, traffic: 0, notice: 0, mask: 0, exit: 0 }, up: null, jams: [], known: new Set(), fired: { cam: 0, door: 0, traffic: 0, notice: 0, mask: 0, exit: 0 }, hotT: 0, said: 0 };
  G.exitDoor = null;
  G.watch = null;
}
// One new hack, as one short line: "New: 5 Mask". The very first also says how to ask.
export const NEWS_GAP = 4;
const plain = l => l.charAt(0) + l.slice(1).toLowerCase();
export const gainedLine = (id, first = false) => `New: {ask${HACKS[id].n}} ${plain(HACKS[id].label)}` + (first ? ` · ask ${Nm.max} by number` : '');
// Who is awake, steady and still inside: the people the escort hacks are for.
export const walkers = () => G.residents.filter(r => r.dazed && r.steady && r.alive && !r.out && !r.dying);
// The escort targets: each walker (mask), and the doors near one (exit). Made fresh each time they are asked for.
const maskList = () => walkers().map(r => ({ kind: 'mask', id: 'mask' + r.id, name: r.name, x: r.x, y: r.y, who: r }));
const exitList = () => { const out = []; for (const r of walkers()) if (exitOk(r)) for (const d of DOORS) if (exitBand(r, d)) out.push({ kind: 'exit', id: 'exit' + d.id + r.id, name: d.name, x: d.front.x, y: d.front.y, door: d, who: r }); return out; };
// No door out to offer: say why, for the walker, with the range (the band is EXIT_MIN to EXIT_NEAR from them).
const metres = px => Math.round(px / 32);
export function exitWhy() {
  const all = walkers();
  if (!all.length) return 'nobody walking out to open one for';
  const ok = all.filter(exitOk);
  if (!ok.length) return all.some(r => r.exitUsed) ? 'their door out is used: once per walk out' : 'they are nearly at the tower: no door needed';
  // The nearest door past the far end of the band (the usual case), else the one inside its near end.
  let far = null, near = null;
  for (const r of ok) for (const d of DOORS) {
    if (!walkPx(d.front.x, d.front.y)) continue;
    const k = dist(r, d.front);
    if (k > EXIT_NEAR) { if (!far || k < far.k) far = { r, k }; } else if (!near) near = { r, k };
  }
  const best = far || near;
  if (!best) return 'no door near them';
  const range = `${metres(EXIT_MIN)} to ${metres(EXIT_NEAR)}m`;
  return best.k > EXIT_NEAR ? `too far for ${best.r.name}: the nearest door is ${metres(best.k)}m (a door out is ${range} from them)`
    : `too close to ${best.r.name}: a door out is ${range} from them`;
}
// MASK and DOOR OUT with nobody to use them on: one wording for Max's feed, the HUD and Iris's own refusal
// (Batch E2: hers said "nothing in reach", his "NO TARGET").
export { NO_TARGET };
export const noTargetWhy = id => (id === 'exit' ? exitWhy() : 'nobody you woke is walking out');
const noneFor = id => (id === 'mask' || id === 'exit') && !listOf[id]().length;
// What each hack can be fired at. Notices: only the ones with something to change, in a list kept between frames.
const listOf = { cam: () => CAMS, door: () => DOORS, traffic: () => JUNCS, notice: liveNotices, mask: maskList, exit: exitList };

// When the story gives each one to Argus, in the list's order (Batch H: they once came 1, 4-6, 2, 3). The cameras come
// with him; doors and traffic with the first rescue (or the first seam run, the second act, the Warden: an older save
// that had them keeps them); the notice and the escort hacks once Iris has met him, which is after the first rescue.
export function unlocked(id) {
  if (!G.op.unlocked || G.stage < 4) return false;
  if (id === 'cam') return true;
  const rescued = (G.freed?.length || 0) >= 1;
  if (id === 'door') return rescued || G.act >= 2 || (G.arc?.runs || 0) > 0 || G.stage >= 5;
  if (id === 'traffic') return rescued || G.act >= 3 || G.stage >= 5;
  // Control's notices are only up while it runs the City, and Max only offers to change one once Iris has met him.
  if (id === 'notice') return G.stage === 4 && !!G.story?.metArgus;
  if (id === 'mask' || id === 'exit') return G.stage === 4 && !!G.story?.metArgus;
  return false;
}
export const anyUnlocked = () => ORDER.some(unlocked);

// The same target from one frame to the next: the very object, or (escort targets are built afresh each call) the same
// id. Control's notices have no id, but are the same objects every frame.
export const same = (a, b) => !!a && !!b && (a === b || (a.id != null && a.id === b.id && kindOf(a) === kindOf(b)));
// How far a target is from Iris, measured to the nearer of a building's doors.
export function reachOf(tg, p = G.player) {
  if (tg.kind === 'door') return Math.min(dist(p, tg.front), dist(p, tg.far));
  return dist(p, tg);
}
export const inReach = tg => reachOf(tg) <= HK.reach;

// The Warden, out and after her (not arriving, not leaving): STOP TRAFFIC is aimed at it.
export const wardenFoe = () => { const K = G.registrar; return K && K.alive && !K.leaving && !(K.spawnT > 0) ? K : null; };
// Why a hack cannot be fired at this target right now, or null if it can.
export function refusal(id, tg) {
  const h = HACKS[id], s = G.hacks;
  if (!unlocked(id)) return 'not yet: ' + h.from;
  if (G.op.down > 0) return `${Nm.max} is down ${Math.ceil(G.op.down)}s`;
  if (D.deep.shut > 0) return `line cut ${Math.ceil(D.deep.shut)}s`;
  if (s.up) return 'uploading';
  if (s.cool[id] > 0) return `cooling ${Math.ceil(s.cool[id])}s`;
  if (noneFor(id)) return `${NO_TARGET} · ${noTargetWhy(id)}`;
  if (G.op.slack < h.cost) return `needs ${h.cost} ${Nm.hackTime}`;
  if (!tg) return id === 'exit' ? exitWhy() : 'nothing in reach';
  if (!inReach(tg)) return 'out of reach';
  if (tg.kind === 'cam' && tg.frozen > 0) return 'already looped';
  if (tg.kind === 'door' && tg.open > 0) return 'already open';
  if (tg.kind === 'traffic' && s.jams.some(j => j.at === tg)) return 'already jammed';
  if (tg.kind === 'notice') return noticeRefusal(tg.area);
  if (tg.kind === 'mask' && tg.who.masked > 0) return 'already masked';
  if (tg.kind === 'exit' && G.exitDoor) return 'a door is already open';
  if (tg.kind === 'exit' && !(tg.who && exitOk(tg.who) && exitBand(tg.who, tg.door))) return 'not a way out for them';
  return null;
}

// Start a hack: the slack goes now, the effect when the upload finishes.
export function fire(id, tg) {
  const no = refusal(id, tg);
  if (no) { if (G.watch) G.watch.no = { text: no, t: G.t }; sfx('deny'); return no; }
  const h = HACKS[id];
  G.op.slack -= h.cost;
  // A notice upload is tied to the episode it was aimed at: a new disturbance there meanwhile and it bounces.
  G.hacks.up = { id, tg, t: 0, dur: h.up, noticed: null, ep: tg.kind === 'notice' ? noticeEp(tg.area) : 0 };
  sfx('ui');
  return null;
}

// What the upload looks like from the street: any Shade watching the thing notices it.
function watching(tg) {
  return G.ents.find(e => (e.kind === 'usher' || e.kind === 'registrar') && e.alive && !e.leaving && !(e.spawnT > 0) && !e.away
    && dist(e, tg) < HK.noticeR && lineClear(e, tg)) || null;
}

function land(u) {
  const { id, tg } = u, h = HACKS[id], s = G.hacks;
  s.up = null;
  // A Shade standing on it: the camera's pole, the door, the crossing. The upload has nothing to take hold of.
  // (Not the Warden on a crossing: the jam is built round it; that is the point.)
  const on = G.ents.find(e => (e.kind === 'usher' || (e.kind === 'registrar' && id !== 'traffic')) && e.alive && !e.leaving && (tg.kind === 'door' ? Math.min(dist(e, tg.front), dist(e, tg.far)) : dist(e, tg)) < HK.onR);
  if (on) {
    G.op.slack = Math.min(G.op.slackMax, G.op.slack + h.cost / 2); s.cool[id] = 3;
    say(`A ${Nm.watcher} is standing on it. Upload bounced. I got half of it back.`, 'jam');
    if (G.watch) G.watch.no = { text: `Upload bounced: a ${Nm.watcher} is on it`, t: G.t };
    sfx('deny');
    return;
  }
  // A notice that changed under the upload (the curfew ended, or it was already changed): nothing to take hold of.
  if (id === 'notice' && (noticeRefusal(tg.area) || noticeEp(tg.area) !== u.ep)) {
    G.op.slack = Math.min(G.op.slackMax, G.op.slack + h.cost / 2); s.cool[id] = 3;
    say(FIX_BOUNCE[0], 'jam');
    if (G.watch) G.watch.no = { text: FIX_BOUNCE[1], t: G.t };
    sfx('deny');
    return;
  }
  s.cool[id] = h.cool; s.fired[id]++;
  if (id === 'cam') { tg.frozen = h.lasts; tg.spot = 0; }
  else if (id === 'notice') correctNotice(tg.area);
  else if (id === 'door') { tg.open = h.lasts; sfx('door'); }
  else if (id === 'mask') maskOn(tg.who, h.lasts);
  else if (id === 'exit') exitNear(tg.door, h.lasts, tg.who);
  else {
    const held = jamJunction(tg.x, tg.y, HK.jamR, h.lasts);
    s.jams.push({ at: tg, x: tg.x, y: tg.y, r: HK.jamR, t: h.lasts, cars: held });
    stir('alarm', tg.x, tg.y, { r: 380 });                 // every horn in the street at once: the street turns to look
  }
  G.fx.push({ type: 'ring', x: tg.x, y: tg.y, r: 10, t: 0, life: 0.7, color: '#7dffb0' });
  G.stutter = Math.max(G.stutter, 0.3);
  sfx('weave');
  if (G.watch) G.watch.done = { id, t: G.t };
  const K = id === 'traffic' && wardenFoe();
  if (K && dist(K, tg) < HK.jamR) say(WARDEN_JAM, 'done:' + id);
  else say(LINES[id][s.fired[id] % LINES[id].length], 'done:' + id);
  emit('hack', id, tg);
  // The noise of it. A Shade who watched it happen makes it louder, and points Lethe at the spot.
  let add = h.trace;
  if (u.noticed) { add += HK.noticed; tell('player', tg.x, tg.y, MIND.now - 1, u.noticed.id, false); }
  const cut = D.raiseTrace(add);
  if (cut || D.deep.trace >= HK.hot) hot(tg, cut);
}

// Lethe hears the line. It does not know where Iris is, but it knows which street Argus was working in.
function hot(tg, cut) {
  const a = Math.random() * 6.28, d = 60 + Math.random() * 140;
  const at = { x: tg.x + Math.cos(a) * d, y: tg.y + Math.sin(a) * d, t: MIND.now };
  G.heat.set('player', (G.heat.get('player') || 0) + HK.hotHeat);
  G.heatAt = at;
  const K = G.registrar;
  if (K && K.alive && !K.leaving) { K.surge = HK.surge; K.surgeK = HK.surgeK; }
  if (cut) return;                                         // the cut has its own words (story.js)
  if (G.t - G.hacks.hotT > 12) {
    G.hacks.hotT = G.t;
    tally(K && K.alive ? 'Someone is fiddling with my street. Warden, would you look?' : 'Someone is fiddling with my street. I will send someone to tidy up.', 6);
    feed(`TRACE is hot: ${Nm.control} is listening to the street ${Nm.max} worked in.` + (K && K.alive ? ' The Warden heard it too.' : ''), 'bad');
  }
}

export const WARDEN_JAM = `The crossing is jammed round the ${Nm.warden}. It has to wade. Use it.`;
const LINES = {
  cam: ['Looped. It is showing yesterday\'s empty corner.', 'That camera is watching a still life now.', 'Blind spot. Use it.'],
  door: [`Door is open, for her only. ${Nm.control} still thinks it is locked.`, 'Unlocked. In the front, out the back.', 'There is your way through.'],
  traffic: ['Junction is jammed. Let them climb through that.', 'Every car in that crossing just forgot how to drive.', 'Gridlock. Not my best work, but it will hold.'],
  notice: MAX_FIX,
  mask: [`Masked. ${poss(Nm.control)} cameras see an empty street where they are standing.`, 'They are off its books for twenty seconds. Move them.'],
  exit: ['That door is a way out now. A minute. Walk them through it.', 'Door is open, and it goes all the way out.'],
};

// The escort hacks' effects, also taken from Iris's side when he offers them (src/tick.js, his offer).
export function maskOn(a, secs = HACKS.mask.lasts) {
  if (!a) return;
  a.masked = secs;
  if (G.hacks) G.hacks.cool.mask = Math.max(G.hacks.cool.mask || 0, HACKS.mask.cool);     // the offer cools it too
  G.heat.set('player', (G.heat.get('player') || 0) + MASK_HEAT);
  G.fx.push({ type: 'ring', x: a.x, y: a.y, r: 10, t: 0, life: 0.7, color: '#7dffb0', owner: a });
}
export function exitNear(door, secs = HACKS.exit.lasts, who = null) {
  if (!door) return;
  G.exitDoor = { x: door.front.x, y: door.front.y, t: secs, name: door.name, who };
  if (who) who.exitUsed = true;
  if (G.hacks) G.hacks.cool.exit = Math.max(G.hacks.cool.exit || 0, HACKS.exit.cool);
  G.fx.push({ type: 'ring', x: door.front.x, y: door.front.y, r: 10, t: 0, life: 0.8, color: '#a4ebbe' });
  sfx('door');
}
// The door nearest someone awake, for Max's offer.
export function doorNear(a) {
  if (!a || !exitOk(a)) return null;
  let best = null, bd = Infinity;
  for (const d of DOORS) { const k = dist(a, d.front); if (k < bd && exitBand(a, d)) { bd = k; best = d; } }
  return best;
}
function say(text, key) {
  // Argus is the one talking: in the feed it is his own line; with Iris it comes over the line.
  if (G.watch) { G.watch.line = { text, t: G.t }; return; }
  tickSay(text, { dur: 3.5, key, gap: 2 });
}

/* ---------- the cameras, each frame ---------- */

// Does this camera see her now? The same eyes as everyone: a cone, a range, no seeing through buildings,
// and a roof only from close by. A looped camera sees nothing; nor does any camera through Argus's static.
export function camSees(c, p = G.player) {
  // Away (in the Hall, or Argus playing) she is out of shot; but in a set piece Argus is helping with, she is standing
  // in a doorway on the street, where a camera can still see her (src/story.js switchControl).
  if (!p || (p.away && !p.present) || p.hidden || c.frozen > 0 || G.scramble > 0) return false;
  const d = dist(c, p);
  if (d > (p.roof ? 140 : HK.camRange)) return false;
  const a = Math.atan2(p.y - c.y, p.x - c.x), off = Math.atan2(Math.sin(a - c.look), Math.cos(a - c.look));
  return Math.abs(off) <= HK.camCone && lineClear(c, p);
}
// A camera that can see her right now, for the count.
export const camEye = p => (G.stage >= 4 ? CAMS.find(c => camSees(c, p)) || null : null);

// Max's word when a camera has filed her: put him on (the switch open), or ask him for FREEZE CAMERA from the street
// (her {ask1}: he loops it from where he sits), or, with neither, get out of its sight.
export const CAM_WORDS = {
  switch: 'Camera on you. Put me on ({tick}) and I will loop it.',
  ask: 'Camera on you. Press {ask1} and I will loop it.',
  hide: 'Camera on you. Get out of its sight: round a corner, or behind something.',
  line: 'Camera on her. Loop it before it files her again.',
};
// Only what keeps the switch shut for a while decides it (the Warden, Max down, Control walking her, the Hall): a vault,
// a stumble, a Watcher passing or the moment after a switch do not swing the line one way and back (Batch J review).
// And "put me on and I will loop it" only when the loop itself would take.
const SHUT = new Set(['locked', 'hall', 'down', 'auto', 'warden']);
export function camLine(c, p = G.player) {
  if (!unlocked('cam')) return `That camera just filed you with ${Nm.control}.`;
  if (G.control === 'tick') return CAM_WORDS.line;          // he is already on (a set piece goes on in the street)
  if (refusal('cam', c)) return CAM_WORDS.hide;
  const no = whyNot(p);
  return no && SHUT.has(no.code) ? CAM_WORDS.ask : CAM_WORDS.switch;
}
function updateCams(dt) {
  const p = G.player, hunting = G.stage >= 4;
  for (const c of CAMS) {
    if (c.frozen > 0) { c.frozen = Math.max(0, c.frozen - dt); c.spot = 0; continue; }      // a loop does not move
    c.look = c.aim + Math.sin(G.wt * 6.283 / HK.camPeriod + c.ph) * HK.camSweep;
    if (c.gap > 0) c.gap -= dt;
    if (!hunting || !camSees(c, p)) { c.spot = Math.max(0, c.spot - dt * 0.5); continue; }
    c.spot += dt;
    if (c.spot < HK.camSpot || c.gap > 0) continue;
    // Seen long enough to be sure: Lethe knows exactly where she is, so any Shade hunting her is sent straight here.
    // A camera alone does not start a hunt (she is only a woman on a corner), but it keeps Lethe's attention warm:
    // if Lethe is already looking for her, every sighting adds to it.
    c.spot = 0; c.gap = HK.camGap;
    tell('player', p.x, p.y, MIND.now, c.id, true);
    const hunted = G.ushers.some(u => u.target === p && !u.leaving && u.alive);
    if (!hunted && !G.stand && (G.heat.get('player') || 0) > 0) { G.heat.set('player', (G.heat.get('player') || 0) + HK.camHeat); G.heatAt = { x: p.x, y: p.y, t: MIND.now }; }
    G.floaters.push({ x: c.x, y: c.y, up: 40, owner: c, text: 'CAMERA', t: 0, life: 1.1 });
    if (G.realm === 'sim') sfx('tick');
    // What he tells her to do is what she can do now (Batch J: he asked to be put on while the Warden or a Watcher on
    // her had the switch shut). Checked again when it reaches the screen: a line that no longer holds is dropped.
    const said = camLine(c, p);
    tickSay(said, { key: 'cam', gap: 45, dur: 4, while: () => camLine(c, G.player) === said, grace: 1 });
  }
}

/* ---------- doors, for Iris ---------- */

// The open door she is standing at, if any: { door, from, to }.
export function doorAt(p = G.player) {
  if (!p || p.roof || p.ko > 0 || p.away) return null;
  for (const d of DOORS) {
    if (!(d.open > 0)) continue;
    if (dist(p, d.front) < HK.slipR) return { door: d, from: d.front, to: d.far };
    if (dist(p, d.far) < HK.slipR) return { door: d, from: d.far, to: d.front };
  }
  return null;
}
// In one door and out of the other. Lethe's people cannot follow: the door is locked to them.
export function slip(p = G.player) {
  const at = doorAt(p);
  if (!at || (p.slipT || 0) > G.t) return false;
  const { door, to } = at, b = door.b;
  // Out a step clear of the wall, on the far side.
  const ox = to.x < b.x ? -1 : to.x > b.x + b.pw ? 1 : 0, oy = to.y < b.y ? -1 : to.y > b.y + b.ph ? 1 : 0;
  p.x = to.x + ox * 8; p.y = to.y + oy * 8; p.kx = p.ky = 0; p.vx = p.vy = 0; p.path = null;
  p.slipT = G.t + HK.slipCd; p.facing = Math.atan2(oy, ox || (oy ? 0 : 1));
  G.fx.push({ type: 'ring', x: at.from.x, y: at.from.y, r: 6, t: 0, life: 0.5, color: '#7dffb0' }, { type: 'ring', x: p.x, y: p.y, r: 6, t: 0, life: 0.6, color: '#7dffb0' });
  G.stutter = Math.max(G.stutter, 0.35); sfx('door'); sfx('glitch');
  emit('slip', door);
  return true;
}

/* ---------- the jam ---------- */

// One frame of a Shade's (or the Warden's) own update with its walking pace cut by the jam: only `speed` is
// scaled, so chasing and circling slow down while wind-ups, blows and cooldowns keep their own clock.
export function inJam(e, update, dt) {
  const k = jamPace(e);
  if (k === 1) return update(e, dt);
  const s = e.speed;
  e.speed = s * k;
  try { return update(e, dt); } finally { e.speed = s; }
}

// How fast someone of Lethe's moves this frame: climbing through stopped cars is slow work. Iris goes over them.
export function jamPace(e) {
  const s = G.hacks;
  if (!s || !s.jams.length || e.roof || !(e.kind === 'usher' || e.kind === 'registrar')) return 1;
  for (const j of s.jams) if (Math.hypot(e.x - j.x, e.y - j.y) < j.r) return e.kind === 'registrar' ? Math.sqrt(HK.jamPace) : HK.jamPace;
  return 1;
}

/* ---------- the street feed (Argus at the console) ---------- */

export const feedOn = () => !!G.watch;
export function openFeed() {
  if (!anyUnlocked() || G.control !== 'tick') return false;
  const p = G.player;
  G.watch = { x: p.x, y: p.y, camX: p.x, camY: p.y, sel: null, zoom: 1, mx: mouse.x, my: mouse.y, line: null, no: null, done: null, t0: G.t };
  sfx('glitch');
  if (!G.hacks.said++) G.watch.line = { text: 'This is her street, from up here. Point at something lit and I will take it.', t: G.t };
  return true;
}
export function closeFeed() { G.watch = null; }

// Everything Argus could reach from here, of the kinds he has.
export function targetsInReach() {
  const out = [];
  for (const id of ORDER) if (unlocked(id)) for (const t of listOf[id]()) if (inReach(t)) out.push(t);
  return out;
}
const kindOf = tg => (HACKS[tg.kind] ? tg.kind : 'traffic');
// The nearest target to a point: of one kind, or of any the cursor can pick.
export function nearest(x, y, id = null, r = Infinity) {
  let best = null, bd = r;
  for (const t of id ? (unlocked(id) ? listOf[id]() : []) : targetsInReach()) {
    if (!inReach(t)) continue;
    const d = t.kind === 'door' ? Math.min(Math.hypot(t.x - x, t.y - y), Math.hypot(t.front.x - x, t.front.y - y), Math.hypot(t.far.x - x, t.far.y - y)) : Math.hypot(t.x - x, t.y - y);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

function feedInput(f, dt) {
  const p = G.player;
  // Pan: keys and sticks move the cursor across the street; the mouse points straight at it.
  const { mx, my, amt } = moveAxes();
  if (mx || my) { const l = Math.hypot(mx, my) || 1, sp = 520 * Math.max(0.35, amt); f.x += mx / l * sp * dt; f.y += my / l * sp * dt; f.pointer = false; }
  if (device.kind === 'keys' && (mouse.x !== f.mx || mouse.y !== f.my) && G.watchPick) {
    f.mx = mouse.x; f.my = mouse.y;
    const q = G.watchPick(mouse.x, mouse.y);
    if (q) { f.x = q.x; f.y = q.y; f.pointer = true; }
  }
  if (f.tap && G.watchPick) {                                  // a finger on the street: that spot, and whatever is lit there
    const q = G.watchPick(f.tap.x, f.tap.y); f.tap = null;
    if (q) { f.x = q.x; f.y = q.y; const t = nearest(q.x, q.y, null, HK.snap * 1.4); if (t) { f.x = t.x; f.y = t.y; } sfx('ui'); }
  }
  // The cursor stays near Iris: past the reach there is nothing of Argus's to take.
  const dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy), lim = HK.reach + 120;
  if (d > lim) { f.x = p.x + dx / d * lim; f.y = p.y + dy / d * lim; }
  f.x = Math.max(0, Math.min(PW, f.x)); f.y = Math.max(0, Math.min(PH, f.y));
  // Cycle through what is in reach, nearest to Iris first.
  if (hit('KeyQ', 'KeyR', 'HackPrev', 'HackNext')) {
    const all = targetsInReach().sort((a, b) => reachOf(a) - reachOf(b));
    if (all.length) {
      // Targets are made fresh each time they are asked for (a walker to mask, a door out for them): match on id.
      const i = f.sel ? all.findIndex(t => same(t, f.sel)) : -1, step = hit('KeyQ', 'HackPrev') ? -1 : 1;
      const t = all[((i < 0 ? (step > 0 ? -1 : 0) : i) + step + all.length) % all.length];
      f.x = t.x; f.y = t.y; f.pointer = false; f.pick = t; sfx('ui');
    }
  }
  // The one stepped to stays lit while the cursor rests on it, even with another target on the same spot (a walker
  // beside a camera): otherwise Q and R would land on it and the nearest would win it straight back.
  const kept = f.pick && (mx || my || f.pointer ? null : targetsInReach().find(t => same(t, f.pick) && Math.hypot(t.x - f.x, t.y - f.y) < HK.snap));
  if (!kept) f.pick = null;
  f.sel = kept || nearest(f.x, f.y, null, HK.snap);
  // The camera drifts after the cursor, and the wheel (or the right stick's travel) zooms.
  const k = 1 - Math.exp(-6 * dt);
  f.camX += (f.x - f.camX) * k; f.camY += (f.y - f.camY) * k;
  // Fire: the lit target's own hack, or a hack by number on the nearest of its kind.
  if (hit('Space', 'Enter', 'Mouse0', 'HackGo')) {
    if (f.sel) fire(kindOf(f.sel), f.sel);
    else { f.no = { text: 'Nothing lit under the cursor', t: G.t }; sfx('deny'); }
  }
  for (const id of ORDER) if (hit('Digit' + HACKS[id].n)) {
    const t = f.sel && kindOf(f.sel) === id ? f.sel : nearest(f.x, f.y, id);
    if (t) { f.x = t.x; f.y = t.y; }
    fire(id, t);
  }
  // Standing up (F, the pad's X, Stand up) and the way back to Iris (Esc, Tab, B) are src/switching.js's.
}

/* ---------- each frame ---------- */

// After a Continue: whatever is already his is known, not news.
export function knowUnlocked() { if (G.hacks) for (const id of ORDER) if (unlocked(id)) G.hacks.known.add(id); }
export function updateHacks(dt) {
  const s = G.hacks;
  if (!s) return;
  for (const id of ORDER) if (s.cool[id] > 0) s.cool[id] = Math.max(0, s.cool[id] - dt);
  // The story hands him a new one: he says so, one short line each, a few seconds apart (Batch H: three hacks in one
  // long row came with everything else at once). A Continue does not announce again what he had before the save
  // (story.js resumeStory calls knowUnlocked). The number is the key she asks with and the key he hacks with.
  for (const id of ORDER) if (!s.known.has(id) && unlocked(id)) { s.known.add(id); (s.news || (s.news = [])).push(id); }
  if (s.news?.length) {
    s.news = s.news.filter(unlocked);                     // (taken away again before it was said: not news)
    if (s.news.length && G.t - (s.newsT ?? -1e9) >= NEWS_GAP && !G.dialog) { s.newsT = G.t; feed(gainedLine(s.news.shift(), !s.told), 'good'); s.told = true; }
  }
  updateCams(dt);
  for (const d of DOORS) if (d.open > 0) d.open = Math.max(0, d.open - dt);
  for (const j of s.jams) j.t -= dt;
  if (s.jams.some(j => j.t <= 0)) s.jams = s.jams.filter(j => j.t > 0);
  // The upload. It goes on whether or not anyone is watching the feed; a Drone on Argus, or a cut line, breaks it.
  const u = s.up;
  if (u) {
    u.t += dt;
    if (!u.noticed) u.noticed = watching(u.tg);
    if (D.deep.shut > 0 || G.op.down > 0 || (G.control === 'tick' && hall.seen > 0.5)) {
      s.up = null; s.cool[u.id] = 3;
      if (G.watch) G.watch.no = { text: 'Upload broken', t: G.t };
      sfx('deny');
    } else if (u.t >= u.dur) land(u);
  }
  const f = G.watch;
  if (f && (G.control !== 'tick' || G.realm !== 'real' || G.op.down > 0)) G.watch = null;
  else if (f) feedInput(f, dt);
}

// For the HUDs: each hack's state, in order. state: 'locked' | 'uploading' | 'cooling' | 'notarget' | 'dry' | 'ready'.
export function hackRows() {
  const s = G.hacks;
  return ORDER.map(id => {
    const h = HACKS[id], cool = s ? s.cool[id] : 0;
    // The escort hacks need someone walking out (MASK) or a door in their band (DOOR OUT): with none, not READY but
    // 'notarget', and why (Batch E QA: both read READY with nobody to use them on).
    const none = unlocked(id) && noneFor(id);
    const state = !unlocked(id) ? 'locked' : s && s.up && s.up.id === id ? 'uploading' : cool > 0 ? 'cooling' : none ? 'notarget' : G.op.slack < h.cost ? 'dry' : 'ready';
    return { id, n: h.n, label: h.label, short: h.short, cost: h.cost, trace: h.trace, cool, coolOf: h.cool, state, from: h.from, herFrom: h.herFrom || h.from,
      why: state === 'notarget' ? noTargetWhy(id) : '' };
  });
}

// Iris asks for hack n from the street. Max does that very hack, the one with the same number on his feed, at the best
// target in his reach of her: for a camera, one with her in shot first; otherwise the nearest that will take it.
// Nothing is aimed: the feed is where he aims. Returns { n, id, label, tg, no }: no is why it could not be done (the
// same words his feed would show), or null once the upload has started; locked: true for one not his yet.
export function askHack(n) {
  const id = hackAt(n);
  if (!id) return { n, id: null, label: '', tg: null, no: 'no such hack' };
  const h = HACKS[id], out = { n, id, label: h.label, tg: null, no: null };
  if (!unlocked(id)) { out.no = 'not yet: ' + (h.herFrom || h.from); out.locked = true; sfx('deny'); return out; }
  // STOP TRAFFIC with the Warden out: the crossing nearest the Warden (in Max's reach of her), so it wades through
  // the jam (Batch E: the unlock line promises it against the Warden, and Tab to his feed is shut until it is down).
  const p = G.player, K = wardenFoe(), rank = t => (id === 'cam' && camSees(t, p) ? -1e6 : 0) + (id === 'traffic' && K ? dist(t, K) : reachOf(t, p));
  let all = p ? listOf[id]().filter(inReach).sort((a, b) => rank(a) - rank(b)) : [];
  // Against the Warden only a crossing it is standing in will do: one farther off would cost him for nothing.
  if (id === 'traffic' && K) {
    all = all.filter(t => dist(t, K) < HK.jamR);
    if (!all.length) { out.no = `no crossing near the ${Nm.warden}`; sfx('deny'); return out; }
  }
  out.tg = all.find(t => !refusal(id, t)) || all[0] || null;
  out.no = fire(id, out.tg);
  return out;
}
export { kindOf };

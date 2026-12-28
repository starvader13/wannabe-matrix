// The help ladder for the first afternoon (run9/story/lessons-design.md §3.4 and L1, "the clock tower fix").
// A Grok play-tester spent half an hour at the opening: the objective said "try: the clock tower" and nothing said
// what to do there. Now the objective always names the action, and when nothing has been found for a while help
// climbs, one rung at a time, and never past what is needed:
//   rung 0  at once      the objective, with the action ("the clock tower: walk to its foot and press {use}")
//   rung 1  NUDGE s      a nudge: Iris's own thought, plainer; the tower clock strikes the wrong hour (the clock lead)
//   rung 2  VOICE s      Control says it out loud, plainly (meaning to put her off, which is the point)
//   rung 3  MARK s       a gold "go here" ring on the ground and a gold arrow on the screen's edge (never green:
//                        green is a goal someone gave her, gold is the city's own stitching showing, src/ui/field.js)
// A lead nobody takes for ROTATE s moves on to the next one not found (any four will do), and the ladder starts again.
// Finding anything resets it. It is not saved: a reload starts at rung 0, which is fine.
// Every opening clue is meant to be found inside three minutes by someone who has read nothing (tests/guide.test.mjs).
import { G, think, tally } from './state.js';
import { plaza, places, PW, PH, T, TOWER_HALF } from './world.js';
import { sfx } from './audio.js';
import { Nm } from './names.js';

export const LADDER = { nudge: 20, voice: 40, mark: 60, rotate: 150, chime: 20 };

// What to do, for each lead: the objective's line after "Something is off n/4 ·".
export const ACTION = {
  clock: 'the clock tower: walk to its foot and press {use}',
  father: 'your father, at the café: walk up to him and press {use}',
  hungry: 'eat at the café: press {use} at its door',
  echo: 'talk to someone, then talk to them again',
  edge: 'walk to the edge of town',
  hands: `let ${Nm.control} play ({tally}), then move`,
  work: 'work three shifts: press {use} at a workshop door',
  cloud: 'stand still and watch the sky',
};
// Rung 1: her own thought, a little plainer.
const NUDGE = {
  clock: 'The clock on the tower. When did it last move? I could walk right up to it and look.',
  father: 'Dad is at the café, at his window table. Have I said hello to him today?',
  hungry: 'I could eat. The café is just there.',
  echo: 'That person I said hello to. Would they say it again, word for word, if I asked?',
  edge: 'Where does the street go, past the last houses? I could just keep walking.',
  hands: `If I let ${Nm.control} take over for a moment ({tally}), would I feel my hands come back?`,
  work: 'A shift at the workshop. What do they even make in there?',
  cloud: 'That cloud. If I stood still a minute and watched it...',
};
// Rung 2: Control, out loud, plainly. It means to put her off. It points straight at the thing instead.
const VOICE = {
  clock: 'The clock? It says ten past four, Iris. There is no need to walk up to the tower and look.',
  father: 'Your father is at the café, at the window, as always. Say hello if you like. It changes nothing.',
  hungry: 'Hungry? The café is open. It is always open. Press {use} at the door.',
  echo: 'People here are very reliable. You would never catch one saying the same thing twice.',
  edge: 'There is nothing at the edge of town. You need not walk out there to see.',
  hands: 'Tired? Press {tally} and I will carry you for a while. You will not even notice.',
  work: 'The workshops always want hands. Three shifts, and the afternoon goes by.',
  cloud: 'Look at that sky. Stand still and enjoy it. It is the same lovely sky as ever.',
};
// What the gold ring and arrow call the place.
const LABEL = { clock: 'THE CLOCK', father: 'YOUR FATHER', hungry: 'THE CAFÉ', echo: 'SOMEONE TO TALK TO', edge: 'THE EDGE OF TOWN', work: 'A WORKSHOP', cloud: 'THE SKY' };

// The foot of the clock tower nearest to someone: where to stand to read the clock.
export function towerFoot(from, out = 22) {
  const t = plaza.tower, dx = from.x - t.x, dy = from.y - t.y, m = Math.max(Math.abs(dx), Math.abs(dy)) || 1, k = (TOWER_HALF + out) / m;
  return { x: t.x + dx * k, y: t.y + dy * k };
}
const near = (p, list) => list.reduce((b, x) => (!b || Math.hypot(x.x - p.x, x.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? x : b), null);

// Where a lead is, now (people move; the nearest door is the nearest from where she stands). null: nowhere to point.
export function leadPlace(id, p = G.player) {
  if (!p) return null;
  if (id === 'clock') return towerFoot(p);
  if (id === 'father') { const a = G.residents.find(r => r.kin && r.alive !== false); return a ? a : null; }
  if (id === 'hungry') { const b = near(p, places.cafe.map(c => c.door)); return b && { x: b.x, y: b.y }; }
  if (id === 'work') { const b = near(p, [...places.workshop, ...places.office].map(c => c.door)); return b && { x: b.x, y: b.y }; }
  if (id === 'echo') {
    const met = G.residents.filter(r => r.met && !r.friend && !r.kin && r.alive !== false);
    return near(p, met.length ? met : G.residents.filter(r => !r.friend && !r.kin && r.alive !== false));
  }
  if (id === 'edge') {
    const m = 1.6 * T, opts = [{ x: m, y: p.y }, { x: PW - m, y: p.y }, { x: p.x, y: m }, { x: p.x, y: PH - m }];
    return near(p, opts);
  }
  return null;                                     // hands and the sky are not places
}

export function resetGuide() { G.guide = { lead: null, idle: 0, rung: 0, skip: [], found: G.clues.length, chime: 0, mark: null }; return G.guide; }
// After a Continue (resume: true) the first lead starts at rung 1, not 0: she has been here before, and a blank
// objective for the first 20 s read as nothing to do (Batch I). The ring still waits its time after that.
// Only for the step that was loaded (resumeAt, src/story.js): once the story moves on to another step the flag is
// cleared, so a later step's first lead starts at rung 0 and does not nudge at once (Batch J).
const first = (g, rung1) => { const idle = g.resume && g.resumeAt === G.stage ? rung1 : 0; g.resume = false; return idle; };
const stepMoved = g => { if (g.resume && g.resumeAt !== G.stage) g.resume = false; };
// A Continue: the ladder starts again, at rung 1 for this step's first lead.
export function resumeGuide() { const g = resetGuide(); g.resume = true; g.resumeAt = G.stage; return g; }

// Which lead the objective names: the first not found and not skipped (skipped ones come back once all are tried).
export function currentLead(leads, g = G.guide || resetGuide()) {
  const open = leads.filter(([id]) => !G.clues.includes(id));
  return (open.find(([id]) => !g.skip.includes(id)) || open[0] || [null])[0];
}

// Once a frame in step 0. busy: a conversation, a fade or Control playing her: the ladder waits.
export function updateGuide(dt, leads, busy = false) {
  const g = G.guide || resetGuide();
  stepMoved(g);
  // Progress: a clue found by doing something resets the ladder. One that only happened to her (the sky, after a
  // while) counts, but must not take away a marker she is following.
  if (G.clues.length !== g.found) {
    const last = G.clues[G.clues.length - 1];
    g.found = G.clues.length;
    if (last !== 'cloud' || last === g.lead) { g.idle = 0; g.rung = 0; g.mark = null; g.skip = []; }
  }
  const lead = currentLead(leads, g);
  if (lead !== g.lead) { g.lead = lead; g.idle = lead ? first(g, LADDER.nudge) : 0; g.rung = 0; g.mark = null; }
  if (!lead) { g.mark = null; return g; }
  if (!busy) g.idle += dt;
  const want = g.idle >= LADDER.mark ? 3 : g.idle >= LADDER.voice ? 2 : g.idle >= LADDER.nudge ? 1 : 0;
  while (g.rung < want) {
    g.rung++;
    if (g.rung === 1) { think(NUDGE[lead], 8); if (lead === 'clock') { sfx('bell'); g.chime = LADDER.chime; } }
    else if (g.rung === 2) tally(VOICE[lead], 9);
    else if (g.rung === 3) sfx('pip');
  }
  // The tower keeps striking the wrong hour while the clock is the lead and she has not come.
  if (lead === 'clock' && g.rung >= 1 && !busy) { g.chime -= dt; if (g.chime <= 0) { g.chime = LADDER.chime; sfx('bell'); } }
  const at = g.rung >= 3 ? leadPlace(lead) : null;
  g.mark = at ? { x: at.x, y: at.y, label: LABEL[lead] || '', lead } : null;
  if (g.idle >= LADDER.rotate && leads.some(([id]) => id !== lead && !G.clues.includes(id) && !g.skip.includes(id))) {
    g.skip.push(lead);
  }
  return g;
}

// The objective for step 0.
export function stepZeroLine(leads, need) {
  if (G.clues.length >= need) return 'Something is about to happen';
  const lead = currentLead(leads);
  return `Something is off  ${G.clues.length}/${need}` + (lead ? `  ·  ${ACTION[lead]}` : '');
}

/* ---------- after the first afternoon: stage 1 and the Hall ---------- */

// The same ladder, one place at a time, for the steps that had none (Batch E QA: stage 1 said nothing, and the seam had
// no mark until she was 42 px from it). The step's own lead (src/story.js placeLead): the hum at the tower's foot, the
// stranger, the lamp in the Hall, her cot. Each rung, on time spent without getting there:
//   rung 1  PLACE.nudge s   her own thought, and the objective names the place (until then the screen says nothing)
//   rung 2  PLACE.shimmer s a faint gold shimmer on the spot itself, no words (src/ui/field.js, src/render3d.js)
//   rung 3  PLACE.mark s    the gold ring, its name and the edge arrow, as the first afternoon's
// lead: { id, x, y, label, nudge, line } or null. busy: a conversation or a fade: the ladder waits.
export const PLACE = { nudge: 20, shimmer: 40, mark: 60 };
export function updatePlaceGuide(dt, lead, busy = false) {
  const g = G.guide || resetGuide();
  stepMoved(g);
  const id = lead ? lead.id : null;
  if (id !== g.lead) { g.lead = id; g.idle = id ? first(g, PLACE.nudge) : 0; g.rung = 0; g.mark = null; g.place = true; }
  if (!lead) { g.mark = null; return g; }
  if (!busy) g.idle += dt;
  const want = g.idle >= PLACE.mark ? 3 : g.idle >= PLACE.shimmer ? 2 : g.idle >= PLACE.nudge ? 1 : 0;
  while (g.rung < want) {
    g.rung++;
    if (g.rung === 1 && lead.nudge) think(lead.nudge, 8);
    else if (g.rung === 3) sfx('pip');
  }
  if (g.rung >= 2 && isFinite(lead.x) && isFinite(lead.y)) {
    const m = g.placeMark || (g.placeMark = { x: 0, y: 0, label: '', lead: null, faint: false });       // kept, not made each frame
    m.x = lead.x; m.y = lead.y; m.label = lead.label || ''; m.lead = id; m.faint = g.rung === 2;
    g.mark = m;
  } else g.mark = null;
  return g;
}
// The objective for a place lead: nothing until the first rung (the first waking is hers to find), then its line.
export const placeLine = (lead, g = G.guide) => (lead && g && g.lead === lead.id && g.rung >= 1 ? lead.line || '' : '');

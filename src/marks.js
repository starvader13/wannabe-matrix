// What the 3D view hangs over people (src/render3d.js), kept apart from three.js so the tests can read it.
// The colour language is src/ui/field.js's: green is the goal, white the rest, red danger.
import { G } from './state.js';

// What hangs over a resident's head: 'goal' (green: the objective's one, or ready to wake), 'plain' (white), 'bot'
// (a grey box over a stand-in), or nothing. Only the goal on the quiet screen.
export function headMark(e, more) {
  if (e.bot) return more ? 'bot' : null;
  if (e.awake || G.stage < 2 || (e.cracked && Math.floor(G.t * 8) % 2)) return null;
  // (A replay or a Trial on, src/mastery.js: the story's one is not the goal of practice, so no green over anyone.)
  const goal = !G.mastery?.run && (e.doubt >= 3 || e === G.markWho);
  return goal ? 'goal' : more ? 'plain' : null;
}
// Where a floating word or number stands: a blow's number rides on whoever took it; nothing over Iris's own hurt.
export function floatAt(f) {
  if (f.tone !== 'dmg' || !f.owner) return { x: f.x, y: f.y };
  return f.owner.kind === 'player' ? null : { x: f.owner.x, y: f.owner.y };
}

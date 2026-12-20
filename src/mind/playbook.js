// The Shades' playbook: how much each tactic is favoured, and the numbers that shape them (timings, spacing,
// aggression). It is what the slow learning loop changes between fights, and what the server saves in save/hall.json.
// One list of limits for the game and the server: serve.py reads BOUNDS out of this file (name: [lo, hi, default]),
// so a playbook can never hold a value the game was not built for. Keep each entry on one line in that shape.

export const BOUNDS = {
  w_press: [0.2, 3, 1],         // plain exchange: a burst of two or three blows
  w_feint: [0.2, 3, 0.7],       // load up, cut it before the glint, strike as she commits
  w_delay: [0.2, 3, 0.7],       // hold the load-up past her reaction, then a tracking blow
  w_read: [0.2, 3, 0.7],        // step to the side she always dodges to, and strike there
  w_space: [0.2, 3, 0.7],       // hover just outside her kick, punish the whiff
  w_parry: [0.2, 3, 0.7],       // offer a blow, cross the arms, turn her counter back on her
  w_flank: [0.2, 3, 0.8],       // circle to her blind side before stepping in
  w_pincer: [0.2, 3, 0.8],      // two Shades, two blows, one dodge's length apart
  w_shell: [0.2, 3, 0.8],       // guard up while she is mid-flurry or in Focus
  w_wait: [0.2, 3, 0.8],        // spread out of reach when she is about to use Focus
  w_call: [0.2, 3, 1],          // a Caller calls when she is busy, not when she is coming
  w_lead: [0.2, 3, 1],          // an armed Shade aims where she is going
  feintCut: [0.25, 0.8, 0.5],   // how far into the load-up a feint is cut (fraction)
  delayHold: [0.1, 0.6, 0.3],   // extra seconds a delayed blow is held
  spaceDist: [62, 96, 74],      // how far from her a spacing Shade hovers
  pincerGap: [0.2, 0.6, 0.38],  // seconds between the two blows of a pincer
  aggression: [0.5, 1.6, 1],    // how soon a Shade comes again (and how many may swing at once)
  lead: [0, 1, 0.4],            // how far ahead of her an armed Shade aims, as a fraction of the bolt's flight
};

export const TACTICS = Object.keys(BOUNDS).filter(k => k.startsWith('w_')).map(k => k.slice(2));
export const PARAMS = Object.keys(BOUNDS).filter(k => !k.startsWith('w_'));

// What the panel and the coach may say about her: fixed words, never text from anywhere else.
export const HABITS = ['early-dodge', 'late-dodge', 'dodge-left', 'dodge-right', 'dodge-back', 'counter-strike', 'kick-mid',
  'focus-low', 'flurry', 'stands-still', 'shoots'];

export const defaults = () => Object.fromEntries(Object.entries(BOUNDS).map(([k, b]) => [k, b[2]]));
const clampTo = (k, v) => Math.min(BOUNDS[k][1], Math.max(BOUNDS[k][0], v));

// A playbook from anywhere (the save, the server, a test) is only ever taken through here: every known key,
// a finite number inside its bounds; anything else is the default.
export function cleanPlaybook(o) {
  const out = defaults();
  if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(BOUNDS)) if (typeof o[k] === 'number' && Number.isFinite(o[k])) out[k] = clampTo(k, o[k]);
  return out;
}

// Learning is gradual: a step goes part of the way to the coach's target, and never further than a fixed amount.
// For a few lessons after her style changes (shift), further and faster, so the Shades can unlearn her old habits.
// The server uses the same rule (serve.py, hall_blend) before it writes anything.
export const RATE = 0.35;
export function blend(old, target, shift = false) {
  const a = cleanPlaybook(old), b = cleanPlaybook(target), out = {}, [rate, frac] = shift ? [0.6, 0.3] : [RATE, 0.15];
  for (const k of Object.keys(BOUNDS)) {
    const [lo, hi] = BOUNDS[k], step = (hi - lo) * frac;
    const d = Math.max(-step, Math.min(step, (b[k] - a[k]) * rate));
    out[k] = +clampTo(k, a[k] + d).toFixed(3);
  }
  return balance(out);
}

// Variety is part of being smart: no fighting tactic may weigh more than BALANCE times the median of them all,
// so one answer can never take over while the rest sit at their defaults. serve.py reads both lines below.
export const MELEE = ['press', 'feint', 'delay', 'read', 'space', 'parry', 'flank', 'pincer', 'shell', 'wait'];
export const BALANCE = 2.4;
export function balance(pb) {
  const ws = MELEE.map(t => pb['w_' + t]).sort((x, y) => x - y), n = ws.length;
  const mid = n % 2 ? ws[(n - 1) / 2] : (ws[n / 2 - 1] + ws[n / 2]) / 2, out = { ...pb };
  for (const t of MELEE) { const k = 'w_' + t; out[k] = +Math.max(BOUNDS[k][0], Math.min(out[k], mid * BALANCE)).toFixed(3); }
  return out;
}

// The live playbook eases toward the saved one over a few seconds, so a new lesson never makes Shades jump.
export function ease(live, want, dt) {
  const k = Math.min(1, dt * 0.6);
  for (const key of Object.keys(BOUNDS)) live[key] += (want[key] - live[key]) * k;
}

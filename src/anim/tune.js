// Iris's sprint, as the owner tuned it in the motion lab (tools/people-lab.html, "Tune sprint").
// sprint.json holds whole numbers only: degrees, percent, stride in hundredths of a tile, bank in tenths of a degree.
// The game, the lab and the tests all read this one file. A broken file falls back to the authored defaults.
import saved from './sprint.json' with { type: 'json' };

// key: [min, max, step, default]
export const LIMITS = {
  lean: [-6, 6, 1, 0],          // degrees more (or less) forward than the authored run
  knees: [-8, 8, 1, 0],         // degrees of extra knee lift on the recovering leg
  arms: [80, 115, 5, 100],      // % arm swing
  stride: [190, 250, 2, 190],   // hundredths of a tile per stride (two steps)
  spring: [40, 120, 5, 55],     // % of the authored rise between steps
  speed: [0, 120, 5, 100],      // % of the sprint camera: wider lens, lower, a little ahead
  push: [0, 120, 5, 100],       // % of the extra kick of the camera when Shift goes down
  bank: [0, 16, 1, 12],         // tenths of a degree the camera leans into a turn
};
export const DEFAULTS = Object.freeze(Object.fromEntries([['version', 1], ...Object.entries(LIMITS).map(([k, l]) => [k, l[3]])]));

// Exactly the known fields, in range and on a step. Returns the list of problems (empty when it is fine).
export function problems(o) {
  const out = [];
  if (!o || typeof o !== 'object' || Array.isArray(o)) return ['not an object'];
  if (o.version !== 1) out.push('version must be 1');
  for (const k of Object.keys(o)) if (k !== 'version' && !(k in LIMITS)) out.push('unknown setting ' + k);
  for (const [k, [lo, hi, step]] of Object.entries(LIMITS)) {
    const v = o[k];
    if (typeof v !== 'number' || !Number.isInteger(v)) out.push(k + ' must be a whole number');
    else if (v < lo || v > hi) out.push(`${k} must be between ${lo} and ${hi}`);
    else if ((v - lo) % step) out.push(`${k} must move in steps of ${step}`);
  }
  return out;
}

// From the file's whole numbers to the units the code works in.
export function real(o) {
  return Object.freeze({
    lean: o.lean, knees: o.knees, arms: o.arms / 100, stride: o.stride / 100, spring: o.spring / 100,
    speed: o.speed / 100, push: o.push / 100, bank: o.bank / 10,
  });
}

const bad = problems(saved);
if (bad.length) console.warn('[sprint.json] ignored, using the defaults:', bad.join('; '));
export const SAVED = Object.freeze(bad.length ? { ...DEFAULTS } : { ...saved });
export const TUNE = real(SAVED);
export const AUTHORED = real(DEFAULTS);

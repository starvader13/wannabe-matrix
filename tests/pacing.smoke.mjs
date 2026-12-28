// Message pacing, played through (Batch I stream iMsg, A11): node tests/pacing.smoke.mjs
// Runs the full-flow logger (tools/ux/sim.mjs, the HUD's takeTurns every frame, LESSONS=teach) on seeds 3, 7 and 11,
// and on seed 3 with the street's furniture and traffic (SOLIDS=1 TRAFFIC=1), then counts with tools/ux/pacing.mjs:
// lines up under a second, lines short of their read time, lines first shown over 10 s after they were said (20 s for
// the script's own), lines said and never shown nor dropped. Each count must be within LIMITS. SEEDS=3,7 runs fewer.
// No network: the sim runs the game's logic in this process's children, nothing else.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pacing, check, LIMITS } from '../tools/ux/pacing.mjs';

const sim = fileURLToPath(new URL('../tools/ux/sim.mjs', import.meta.url));
const runs = (process.env.SEEDS || '3,7,11').split(',').map(s => ({ SEED: s.trim() }));
if (!process.env.SEEDS) runs.push({ SEED: '3', SOLIDS: '1', TRAFFIC: '1' });
let bad = 0;
for (const r of runs) {
  const name = Object.entries(r).map(([k, v]) => `${k}=${v}`).join(' ');
  let log;
  try {
    log = execFileSync(process.execPath, [sim], { env: { ...process.env, LESSONS: 'teach', ...r }, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 300000 });
  } catch (e) { console.log(`not ok ${name}: the sim failed\n${String(e.stdout || '').split('\n').filter(l => /Assert|Error/.test(l)).slice(0, 4).join('\n')}`); bad++; continue; }
  const out = pacing(log), over = check(out, LIMITS);
  console.log(`${over.length ? 'not ok' : 'ok'} ${name}: ${Object.entries(out).map(([k, v]) => `${k} ${v.length}`).join(', ')}${over.length ? ' (over: ' + over.join('; ') + ')' : ''}`);
  if (over.length) { bad++; for (const k of ['flash', 'late', 'lost']) for (const l of out[k].slice(0, 6)) console.log(`    ${k} ${l}`); }
}
assert.equal(bad, 0, `${bad} run(s) over the pacing limits`);
console.log('pacing smoke: all within limits');

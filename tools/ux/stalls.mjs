// How long the step-4 lessons stand paused when a real Watcher turns up mid-lesson, with nobody helping (Batch H
// review): runs tests/lessons.smoke.mjs's "teach" pass with NOHELP=1 STALLS=1 for each seed, in parallel, and prints
// the seconds each lesson was paused by a real fight.
//   node tools/ux/stalls.mjs [seeds...]        (default 1 2 3 7 11)
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const smoke = fileURLToPath(new URL('../../tests/lessons.smoke.mjs', import.meta.url));
const seeds = process.argv.slice(2).map(Number).filter(Number.isFinite);
const list = seeds.length ? seeds : [1, 2, 3, 7, 11];
const one = seed => new Promise(done => execFile(process.execPath, [smoke], { env: { ...process.env, PASS: 'teach', SEED: String(seed), NOHELP: '1', STALLS: '1' }, maxBuffer: 1 << 24, timeout: 900000 },
  (err, out, errOut) => {
    const m = /STALLS teach seed \d+: (\{.*?\}) helped/.exec(String(out));
    done({ seed, stalls: m ? JSON.parse(m[1]) : null, failed: err ? (String(out).split('\n').slice(-3).join(' ') + ' ' + String(errOut).split('\n').find(l => /Error/.test(l))).trim() : null });
  }));
const rows = await Promise.all(list.map(one));
let all = [];
for (const r of rows) {
  const v = r.stalls ? Object.values(r.stalls) : [];
  all = all.concat(v);
  console.log(`seed ${r.seed}: ${r.stalls ? JSON.stringify(r.stalls) : '-'}  total ${v.reduce((a, b) => a + b, 0)}s${r.failed ? '  FAILED: ' + r.failed : ''}`);
}
all.sort((a, b) => a - b);
console.log(`stalls: ${all.length}, median ${all.length ? all[all.length >> 1] : 0}s, longest ${all.length ? all[all.length - 1] : 0}s`);

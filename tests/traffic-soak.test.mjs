// The long soak (tools/traffic_soak.mjs): fifteen minutes of the whole street at once, for several seeds side by side
// (each in its own process, so each is a fresh City): the residents, the High crowd of thirty passers-by round Iris
// and all eighteen cars. The play-test that found the gridlock watched sixteen of eighteen cars stand still for forty
// seconds after ten minutes, and passers-by penned on a zebra for over a minute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const tool = fileURLToPath(new URL('../tools/traffic_soak.mjs', import.meta.url));
const SEEDS = [1, 2, 3, 7, 11], MINUTES = 15;
const KERB_MAX = 10;                               // src/extras.js: a passer-by gives up on crossing after this long

test(`${MINUTES} minutes of the whole street, seeds ${SEEDS.join(' ')}: the traffic flows and nobody stands in the road`, { timeout: 240000 }, async () => {
  const out = await Promise.all(SEEDS.map(seed => run(process.execPath, [tool, String(MINUTES)], { env: { ...process.env, SEED: String(seed), V: '' }, maxBuffer: 1 << 20 })));
  for (const { stdout } of out) {
    const r = JSON.parse(stdout.trim().split('\n').pop()), at = `seed ${r.seed}`;
    // In every minute, at least 70% of the cars drove somewhere (300 px or more).
    assert.ok(r.flowMin >= 0.7, `${at}: only ${Math.round(r.flowMin * 100)}% of the cars moved in the worst minute`);
    // Nobody stands still in the road for more than a few seconds (a fight, a run or a grab aside), nor is out in it
    // for long at all: crossing a street takes three or four seconds, two zebras back to back seven.
    assert.ok(r.roadIdle <= 4, `${at}: ${r.roadIdleWho} stood ${r.roadIdle}s in the road`);
    assert.ok(r.onRoad <= 10, `${at}: ${r.onRoadWho} was ${r.onRoad}s out in the road`);
    // No passer-by on the way somewhere is stuck (not waiting to cross) for more than a few seconds.
    assert.ok(r.stuck <= 3, `${at}: ${r.stuckWho} stuck for ${r.stuck}s`);
    // Waiting to cross: a passer-by gives up after KERB_MAX; a resident never waits more than a turn of the lights and
    // a gap in the cars.
    assert.ok(r.kerbExtra <= KERB_MAX + 0.5, `${at}: ${r.kerbExtraWho} waited ${r.kerbExtra}s at a kerb`);
    assert.ok(r.kerbResident <= 20, `${at}: ${r.kerbResidentWho} waited ${r.kerbResident}s at a kerb`);
  }
});

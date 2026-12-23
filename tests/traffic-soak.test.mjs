// The long soak (tools/traffic_soak.mjs): fifteen minutes of the whole street at once, for several seeds side by side
// (each in its own process, so each is a fresh City): the residents, the High crowd of thirty passers-by round Iris
// and all eighteen cars. The play-test that found the gridlock watched sixteen of eighteen cars stand still for forty
// seconds after ten minutes, and passers-by penned on a zebra for over a minute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const run = promisify(execFile);
const tool = fileURLToPath(new URL('../tools/traffic_soak.mjs', import.meta.url));
const SEEDS = [1, 2, 3, 5, 7, 9, 11], MINUTES = 15;
// The plain street, then the same with two Watchers after Iris wherever she goes, with Control's curfews sending one
// part of town after another home, with Iris standing out in the road, and with Iris standing still at the head of a
// zebra by a corner for minutes on end (a play-test's gridlock beside her). All of it with the 3D street's furniture
// down, as in the browser (SOLIDS), and a camera's view round Iris (nobody in shot is let go).
const VARIANTS = ['', 'watchers', 'curfew', 'road', 'corner'];
const PAR = Math.max(2, os.cpus().length - 2);

// Runs every seed and variant, a few processes at a time.
async function soakAll() {
  const jobs = VARIANTS.flatMap(v => SEEDS.map(seed => ({ v, seed }))), out = [];
  let next = 0;
  await Promise.all(Array.from({ length: PAR }, async () => {
    while (next < jobs.length) {
      const { v, seed } = jobs[next++];
      const { stdout } = await run(process.execPath, [tool, String(MINUTES)], { env: { ...process.env, SEED: String(seed), VARIANT: v, SOLIDS: '1', V: '' }, maxBuffer: 1 << 20 });
      out.push(JSON.parse(stdout.trim().split('\n').pop()));
    }
  }));
  return out;
}

test(`${MINUTES} minutes of the whole street, seeds ${SEEDS.join(' ')}, plain and with Watchers, curfews, Iris in the road and Iris idle on a corner: the traffic flows and nobody stands in the road`, { timeout: 600000 }, async () => {
  for (const r of await soakAll()) {
    const at = `seed ${r.seed}${r.variant ? ' ' + r.variant : ''}`;
    // In every minute, at least 70% of the cars drove somewhere (300 px or more).
    assert.ok(r.flowMin >= 0.7, `${at}: only ${Math.round(r.flowMin * 100)}% of the cars moved in the worst minute`);
    // Nobody stands still in the road for more than a few seconds (a fight, a run or a grab aside), nor is out in it
    // for long at all: crossing a street takes three or four seconds, two zebras back to back seven.
    assert.ok(r.roadIdle <= 4, `${at}: ${r.roadIdleWho} stood ${r.roadIdle}s in the road`);
    assert.ok(r.onRoad <= 10, `${at}: ${r.onRoadWho} was ${r.onRoad}s out in the road`);
    // No passer-by on the way somewhere is stuck (not waiting to cross) for more than a few seconds.
    assert.ok(r.stuck <= 3, `${at}: ${r.stuckWho} stuck for ${r.stuck}s`);
    // Waiting to cross: a resident never waits more than a turn of the lights and a gap in the cars, and in fifteen
    // minutes nobody gives up on crossing at all (passers-by give up after KERB_MAX in src/extras.js; a resident's
    // errand that runs out after a long wait at a kerb counts too). One a run is let by: a passer-by can arrive at a
    // kerb just as the queue for the next green forms.
    assert.ok(r.kerbResident <= 20, `${at}: ${r.kerbResidentWho} waited ${r.kerbResident}s at a kerb`);
    assert.ok(r.gaveUp.residents === 0, `${at}: ${r.gaveUp.residents} residents gave up an errand at a kerb`);
    assert.ok(r.gaveUp.extras <= 1, `${at}: ${r.gaveUp.extras} passers-by gave up crossing`);
    // The deadlock breaker (one car of a ring backs off) works without ever letting a car drive through another;
    // nobody is ever inside a car, and no two cars on the map ever overlap.
    assert.equal(r.knotPass, 0, `${at}: a knot was let through by driving cars through each other`);
    assert.equal(r.carOverlap, 0, `${at}: cars overlapped (${r.carOverlapWho})`);
    assert.ok(r.inCar <= 0.2, `${at}: ${r.inCarWho} was ${r.inCar}s inside a car`);
    // A Watcher after someone, out of reach, never stands getting nowhere (a car stopped in its lane, a lamp post by
    // the kerb beside it) for long.
    assert.ok(r.watcherStill < 3, `${at}: ${r.watcherStillWho}, stood ${r.watcherStill}s getting nowhere`);
  }
});

// The whole story start to finish on the 3D street: the cars driving and everyone keeping the street's rules.
test('seed 3: the story plays through start to finish with the cars driving and the furniture down', { timeout: 480000 }, async () => {
  const smoke = fileURLToPath(new URL('./story.smoke.mjs', import.meta.url));
  const { stdout } = await run(process.execPath, [smoke], { env: { ...process.env, SEED: '3', SOLIDS: '1', TRAFFIC: '1' }, maxBuffer: 1 << 24 });
  assert.equal(stdout.trim().split('\n').pop(), 'ok');
});

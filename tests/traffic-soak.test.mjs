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
    // Nor walks without getting anywhere: past the fight's own dance round her it comes nearer every few seconds, and
    // never goes back and forth (over a car and back again, round a corner and back) for long.
    assert.ok(r.watcherNoGain < 4, `${at}: ${r.watcherNoGainWho}, ${r.watcherNoGain}s without coming any nearer`);
    assert.ok(r.watcherDither < 2, `${at}: ${r.watcherDitherWho}, ${r.watcherDither}s going back and forth`);
  }
});

// The browser QA's Watcher behind a stopped car: Iris in the road 70 px ahead of a car until it stopped, a Watcher
// put 40 px behind its back bumper. In seven trials of nine it never reached her: it went over the car sideways and
// back, every second or so, for good. Here: a new car every time, three minutes of it on each of six seeds.
test('a Watcher put behind a car that has stopped for Iris gets round it to her, every time, without going back and forth', { timeout: 600000 }, async () => {
  const out = await Promise.all([1, 3, 5, 7, 9, 11].map(async seed => {
    const { stdout } = await run(process.execPath, [tool, '3'], { env: { ...process.env, SEED: String(seed), VARIANT: 'behind', SOLIDS: '1', V: '' }, maxBuffer: 1 << 20 });
    return JSON.parse(stdout.trim().split('\n').pop());
  }));
  for (const r of out) {
    assert.ok(r.trials.length >= 20, `seed ${r.seed}: only ${r.trials.length} trials`);
    for (const t of r.trials) {
      const at = `seed ${r.seed}, behind ${t.car} at ${t.c}`;
      assert.ok(t.reach !== null && t.reach < 8, `${at}: ${t.reach === null ? 'never reached her (left at ' + t.at + ')' : 'took ' + t.reach + 's'}`);
      assert.ok(t.flips <= 1, `${at}: crossed the car's line ${t.flips} times`);
      assert.ok(t.noGain < 4, `${at}: ${t.noGain}s without coming any nearer`);
    }
  }
});

// The browser QA's gridlock: Iris idle 200 s at the head of a zebra beside a busy junction (Watchers gone). A car
// stood 207 s at the line, waiting on one passer-by after another and then on her: a dozen passers-by had made for
// her very spot, pressed round her and edged her and each other over the kerb. Here: the QA's own corner (2032,1360)
// and the three busiest zebra heads of each seed, Iris left to be jostled (only put back if shoved 40 px).
test('Iris idle 200 s at a zebra head by a busy junction, seeds 1 2 3 5 7 9 11, four corners each: no car stands over 20 s, nobody is out in the road over 10 s', { timeout: 600000 }, async () => {
  const jobs = SEEDS.flatMap(seed => [{ AT: '2032,1360' }, { HEAD: '0' }, { HEAD: '1' }, { HEAD: '2' }].map(h => ({ seed, h }))), out = [];
  let next = 0;
  await Promise.all(Array.from({ length: PAR }, async () => {
    while (next < jobs.length) {
      const { seed, h } = jobs[next++];
      const { stdout } = await run(process.execPath, [tool, '3.34'], { env: { ...process.env, SEED: String(seed), VARIANT: 'zebra', SOLIDS: '1', V: '', ...h }, maxBuffer: 1 << 20 });
      out.push(JSON.parse(stdout.trim().split('\n').pop()));
    }
  }));
  for (const r of out) {
    const at = `seed ${r.seed} at ${r.head}`;
    assert.ok(r.carStill <= 20, `${at}: ${r.carStillWho} stood ${r.carStill}s`);
    assert.ok(r.onRoad <= 10, `${at}: ${r.onRoadWho} was ${r.onRoad}s out in the road`);
    assert.ok(r.roadIdle <= 4, `${at}: ${r.roadIdleWho} stood ${r.roadIdle}s in the road`);
    assert.equal(r.carOverlap, 0, `${at}: cars overlapped (${r.carOverlapWho})`);
    assert.ok(r.inCar <= 0.2, `${at}: ${r.inCarWho} was ${r.inCar}s inside a car`);
    assert.ok(r.flowMin >= 0.7, `${at}: only ${Math.round(r.flowMin * 100)}% of the cars moved in the worst minute`);
    // Nobody on their way past her stands held up near her for long (a light's wait and a gap in the cars aside).
    assert.ok(r.held <= 20, `${at}: ${r.heldWho} stood ${r.held}s getting nowhere near her`);
  }
});

// The second browser QA: the same zebra head 2032,1232 with two Watchers kept alive and fighting Iris there. In one run
// of three a car stood 28.5 s: a Watcher stood at its lane's edge, and the car's patience with it started again from
// nothing each time the Watcher stepped an inch out of it (src/traffic.js waitW). Twelve seeds, the Watchers topped up.
test('Iris fighting two Watchers at a zebra head by a busy junction, seeds 1 to 12: no car stands over 20 s', { timeout: 600000 }, async () => {
  const seeds = Array.from({ length: 12 }, (_, k) => k + 1), out = [];
  let next = 0;
  await Promise.all(Array.from({ length: PAR }, async () => {
    while (next < seeds.length) {
      const seed = seeds[next++];
      const { stdout } = await run(process.execPath, [tool, '3.34'], { env: { ...process.env, SEED: String(seed), VARIANT: 'zebraw', SOLIDS: '1', V: '', AT: '2032,1232' }, maxBuffer: 1 << 20 });
      out.push(JSON.parse(stdout.trim().split('\n').pop()));
    }
  }));
  for (const r of out) {
    const at = `seed ${r.seed} at ${r.head}`;
    assert.ok(r.carStill <= 20, `${at}: ${r.carStillWho} stood ${r.carStill}s`);
    assert.ok(r.onRoad <= 10, `${at}: ${r.onRoadWho} was ${r.onRoad}s out in the road`);
    assert.equal(r.carOverlap, 0, `${at}: cars overlapped (${r.carOverlapWho})`);
    assert.ok(r.inCar <= 0.2, `${at}: ${r.inCarWho} was ${r.inCar}s inside a car`);
  }
});

// The whole story start to finish on the 3D street: the cars driving and everyone keeping the street's rules.
test('seed 3: the story plays through start to finish with the cars driving and the furniture down', { timeout: 480000 }, async () => {
  const smoke = fileURLToPath(new URL('./story.smoke.mjs', import.meta.url));
  const { stdout } = await run(process.execPath, [smoke], { env: { ...process.env, SEED: '3', SOLIDS: '1', TRAFFIC: '1' }, maxBuffer: 1 << 24 });
  assert.equal(stdout.trim().split('\n').pop(), 'ok');
});

// A fight in a busy street every minute (tools/traffic_soak.mjs VARIANT=fight): two Watchers on Iris for half a
// minute, in step 4 so Control takes bystanders too, then half a minute's calm. The whole street runs from it, and
// running is no excuse: whoever flees or scatters counts in the road metrics like anyone else. The cars keep moving,
// nobody stands in the road, and everyone who hid is back at their day before the next fight.
test('a fight in a busy street every minute: the street empties without gridlock or anyone standing in the road, and comes back', { timeout: 600000 }, async () => {
  const out = await Promise.all([1, 2, 3, 7, 11].map(async seed => {
    const { stdout } = await run(process.execPath, [tool, '10'], { env: { ...process.env, SEED: String(seed), VARIANT: 'fight', SOLIDS: '1', V: '' }, maxBuffer: 1 << 20 });
    return JSON.parse(stdout.trim().split('\n').pop());
  }));
  for (const r of out) {
    const at = `seed ${r.seed} fight`;
    assert.ok(r.flowMin >= 0.7, `${at}: only ${Math.round(r.flowMin * 100)}% of the cars moved in the worst minute`);
    assert.ok(r.roadIdle <= 4, `${at}: ${r.roadIdleWho} stood ${r.roadIdle}s in the road`);
    assert.ok(r.onRoad <= 10, `${at}: ${r.onRoadWho} was ${r.onRoad}s out in the road`);
    assert.ok(r.stuck <= 3, `${at}: ${r.stuckWho} stuck for ${r.stuck}s`);
    assert.equal(r.carOverlap, 0, `${at}: cars overlapped (${r.carOverlapWho})`);
    assert.ok(r.inCar <= 0.2, `${at}: ${r.inCarWho} was ${r.inCar}s inside a car`);
    assert.ok(r.gaveUp.residents === 0, `${at}: ${r.gaveUp.residents} residents gave up an errand at a kerb`);
    // Most of the residents round each fight got out of it, and every one who hid was back at their day well before
    // the next fight.
    assert.ok(r.scatterMin === null || r.scatterMin >= 0.5, `${at}: in one fight only ${Math.round(r.scatterMin * 100)}% of the residents round it ran`);
    assert.ok(r.scatterAvg === null || r.scatterAvg >= 0.75, `${at}: on average only ${Math.round(r.scatterAvg * 100)}% ran`);
    assert.ok(r.hideAfter < 25, `${at}: ${r.hideWho} still hiding ${r.hideAfter}s after the street went quiet`);
    assert.ok(r.turned >= 1, `${at}: Control never took a bystander`);
  }
});

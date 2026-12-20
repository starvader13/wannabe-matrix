import test from 'node:test';
import assert from 'node:assert/strict';

import {init,people} from '../tools/anim/headless.mjs';
import {sampleGait} from '../tools/anim/plant.mjs';
await init([]);

test('captured sprint and run carry stable toe plants across refresh rates', () => {
  const b = new people.Body('wren','Iris','player');
  assert.notEqual(b.clips.drive,b.clips.sprint);
  assert.equal(b.clips.drive.duration,b.clips.sprint.duration);
  for (const fps of [30,60,120]) for (const v of [86.8/32,140/32]) {
    const {peak,steps,contacts,high,maxTurn,p95}=sampleGait(fps,v);
    // Keep a swing and limit abrupt knee corrections as well as slide.
    assert.ok(high>v && high<10 && maxTurn<56);
    assert.ok(steps>=7 && steps<17 && contacts>fps*.65);
    assert.ok(peak<.05,`planted toe moved at ${peak} on ${fps} Hz`);
    assert.ok(p95<.45,`low toe p95 ${p95} on ${fps} Hz`);
  }
});

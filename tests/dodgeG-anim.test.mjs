// Iris's dodge on the final skeleton (src/anim/dodge.js, src/anim/ik.js dodgeFeet): run -> dodge -> run and
// guard -> dodge -> guard, every way, at several refresh rates and in bullet time. Nothing jumps from one frame to the
// next (the joints, the hips), a shoe on the pavement does not skate, and the head and shoulders lead the way she goes.
// (Measured by tools/anim/dodge.mjs, fed as src/render3d.js feeds a body. The old duck, measured the same way, let a
// standing shoe skate 0.25 to 0.4 of a unit in one 60 Hz frame and leaned the head the wrong way on half the dodges.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

const missing = !['wren', 'anims'].every(n => existsSync('assets/people/' + n + '.glb'));
const load = async () => {
  const H = await import('../tools/anim/headless.mjs');
  if (!H.people.peopleReady()) await H.init([]);
  return import('../tools/anim/dodge.mjs');
};
const LEFT = Math.PI/2, RIGHT = -Math.PI/2, BACK = Math.PI, AHEAD = 0;

// Per second, so every refresh rate is held to the same bar. The run itself turns the knee at up to ~22 rad/s.
const JOINT = 42, HIPS = 3.5, SLIDE = 1;
function check(r, fps, label) {
  assert.ok(r.jointStep*fps < JOINT, `${label}: a joint turned ${(r.jointStep*fps).toFixed(1)} rad/s at ${JSON.stringify(r.jointStepAt)}`);
  assert.ok(r.hipsJump*fps < HIPS, `${label}: the hips jumped ${(r.hipsJump*fps).toFixed(2)} u/s at ${JSON.stringify(r.hipsJumpAt)}`);
  assert.ok(r.slide*fps < SLIDE, `${label}: a shoe on the pavement slid ${(r.slide*fps).toFixed(2)} u/s at ${JSON.stringify(r.slideAt)}`);
}
const lead = r => { const l = r.lean.filter(x => x.u > .25 && x.u < .75); return l.reduce((a, x) => a + x.along, 0)/l.length; };

test('run -> dodge -> run: no pop going in or out, no skating, at 30, 60 and 144 Hz', { skip: missing }, async () => {
  const { dodgeRun } = await load();
  for (const fps of [30, 60, 144]) check(dodgeRun({ fps, moving: true, dir: AHEAD }), fps, `run ${fps} Hz`);
});

test('standing in guard, a dodge every way: sharp, clean and planted', { skip: missing }, async () => {
  const { dodgeRun } = await load();
  for (const fps of [30, 60]) for (const [name, dir] of Object.entries({ LEFT, RIGHT, BACK, AHEAD })) {
    check(dodgeRun({ fps, moving: false, dir }), fps, `${name} ${fps} Hz`);
  }
});

test('in bullet time (focus) the same, and a blocked dodge too', { skip: missing }, async () => {
  const { dodgeRun } = await load();
  check(dodgeRun({ fps: 60, moving: true, dir: AHEAD, slow: true }), 60, 'slow run');
  check(dodgeRun({ fps: 60, moving: false, dir: LEFT, slow: true }), 60, 'slow slip');
  check(dodgeRun({ fps: 60, moving: false, dir: RIGHT, blocked: true }), 60, 'blocked');
});

test('a second dodge straight out of the first one\'s settle starts from where the body is', { skip: missing }, async () => {
  const { dodgeRun } = await load();
  check(dodgeRun({ fps: 60, moving: true, dir: AHEAD, again: .3 }), 60, 'run, twice');
  check(dodgeRun({ fps: 60, moving: false, dir: LEFT, again: .32, slow: true }), 60, 'slip, twice, in bullet time');
});

test('head and shoulders lead: the head goes the way she dodges, ahead of the hips', { skip: missing }, async () => {
  const { dodgeRun } = await load();
  for (const [name, dir] of Object.entries({ LEFT, RIGHT, BACK, AHEAD })) {
    const r = dodgeRun({ fps: 60, moving: false, dir }), l = lead(r);
    assert.ok(l > .012, `${name}: the head moved ${l.toFixed(3)} the way of the dodge (against the hips)`);
    // ... and it gets there before the hips have: the lean is already most of the way by a third of the dodge.
    const early = r.lean.find(x => x.u >= .3)?.along ?? 0, most = Math.max(...r.lean.map(x => x.along));
    assert.ok(early > .5*most, `${name}: head first (${early.toFixed(3)} of ${most.toFixed(3)} by a third of the way)`);
  }
  assert.ok(lead(dodgeRun({ fps: 60, moving: true, dir: AHEAD })) > .012, 'the burst on the run leans into it');
});

test('a slip, never a crouch: the hips stay up, then the settle brings her back to her stance', { skip: missing }, async () => {
  const { dodgeRun } = await load();
  for (const dir of [LEFT, RIGHT, BACK, AHEAD]) {
    const r = dodgeRun({ fps: 60, moving: false, dir }), stand = r.frames.find(f => f.t > -.05).hips[1];
    const low = Math.min(...r.frames.filter(f => f.t >= 0 && f.t < .5).map(f => f.hips[1]));
    assert.ok(low > .8*stand, `hips down to ${(low/stand*100).toFixed(0)}% of standing`);
    const end = r.frames[r.frames.length - 1].hips[1];
    assert.ok(Math.abs(end - stand) < .02, `settled back to the stance (${end.toFixed(3)} against ${stand.toFixed(3)})`);
  }
});

test('a first dodge with no stride clock set still has a stride, and its shoes are anchored by her', { skip: missing }, async () => {
  await load();
  const { people } = await import('../tools/anim/headless.mjs');
  const { Motion, character } = await import('../src/anim/motion.js');
  const m = new Motion(character('Iris', 'player'));
  m.slipping = true;                                            // as if left so by an earlier frame
  m.advance(1/60, { v: 3, yaw: 0, dodge: true, dodgeU: .3, dodgeDir: 0 }, 1);
  assert.ok(Number.isFinite(m.phase), 'the stride clock is a number');
  // Anchors are taken on the first frame even when the shoes are busy elsewhere that frame.
  const b = new people.Body('wren', 'Iris', 'player');
  for (let i = 0; i < 30; i++) { b.g.position.z += 3/60; b.update(1/60, { v: 3, yaw: 0, travel: 0, go: true, travelSpeed: 3 }); }
  b.update(1/60, { v: 3, yaw: 0, travel: 0, dodge: true, dodgeU: .08, dodgeDir: 0, dodgeRest: 3, dodgeFloor: 0 });
  for (const f of b.feet) assert.ok(f.dgAnchor.distanceTo(b.g.position) < 1, 'anchored by her, not at the world origin');
});

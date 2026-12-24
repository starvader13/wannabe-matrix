import test from 'node:test';
import assert from 'node:assert/strict';
import {G, step, keys, pressed, blur, _debug} from '../tools/anim/scene.mjs';

test('title to street, Focus, paused notes, Hall and back all reach the renderer', () => {
  assert.ok(G.is3d);
  assert.ok(step() >= 1);
  pressed.add('Enter');
  assert.equal(step(),1);
  pressed.add('Enter');                     // New Game asks how to learn (Batch D-1): Teach me as I go
  assert.equal(step(),1);
  assert.ok(G.started);
  G.rank = 1;
  G.player.focus = 70;
  pressed.add('KeyQ');
  assert.equal(step(),1);
  assert.ok(G.slow && G.ts < 1 && G.bt > 0);
  pressed.add('KeyQ');
  step();
  assert.ok(!G.slow);
  G.stage = 4;
  G.op.unlocked = true;
  pressed.add('KeyH');
  assert.equal(step(),0);
  const time = G.t;
  pressed.add('ArrowRight');
  assert.equal(step(),0);
  assert.equal(G.notesPage,1);
  assert.equal(G.t,time);
  pressed.add('Escape');
  assert.equal(step(),1);
  // The Hall shares the camera. The city-only car vault path must be off.
  G.realm = 'real'; G.control = 'tick';
  for (let i=0; i<120; i++) {
    assert.equal(step(),1);
    assert.ok(_debug.camera.matrixWorld.elements.every(Number.isFinite));
  }
  G.realm = 'sim'; G.control = 'wren';
  assert.equal(step(),1);
  assert.ok(_debug.camera.matrixWorld.elements.every(Number.isFinite));
});

test('losing the window cancels both pending presses and held actions', () => {
  keys.add('KeyJ'); pressed.add('Space');
  Object.assign(G.player,{vaultQ:{t:.2},holdT:.6,charging:true});
  blur();
  assert.equal(pressed.size+keys.size,0);
  assert.ok(!G.player.vaultQ && !G.player.charging && !G.player.holdT);
});

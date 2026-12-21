// Power: the frame pacer on fast displays, the still screens that idle, a hidden page that stops, and the battery
// saver that comes on by itself only on battery and never against the player's choice. Pure logic, a fake clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../src/quality.js';
import { makeLoop, screenRate } from '../src/loop.js';

const desk = { touch: false, width: 1512, height: 982, dpr: 2, memory: 8, cores: 12, gpu: 'Apple M3 Max', ua: '' };
const shelf = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m }; };
// A display refreshing hz times a second for `secs`, its timestamps a little unsteady as real ones are. Returns the
// times of the frames the pacer let through.
function display(pacer, hz, secs, want, start = 1000) {
  const ran = []; let r = 7;
  const jitter = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4;      // ±0.2 ms
  for (let i = 0; i < hz * secs; i++) { const t = start + i * 1000 / hz + jitter(); if (pacer.due(t, want)) ran.push(t); }
  return ran;
}
const gaps = ts => ts.slice(1).map((t, i) => t - ts[i]);

test('the pacer holds 60 on a 120 Hz display, every other refresh, evenly', () => {
  const ran = display(Q.makePacer(), 120, 10, 60), g = gaps(ran);
  assert.ok(Math.abs(ran.length / 10 - 60) <= 0.2, ran.length / 10 + ' a second');
  assert.ok(g.every(x => Math.abs(x - 16.667) < 1), 'never a doubled or a dropped frame: ' + Math.min(...g).toFixed(2) + '..' + Math.max(...g).toFixed(2));
});

test('the pacer averages 60 on a 144 Hz display, two and three refreshes apart and nothing else', () => {
  const ran = display(Q.makePacer(), 144, 10, 60), g = gaps(ran);
  assert.ok(Math.abs(ran.length / 10 - 60) <= 0.2, ran.length / 10 + ' a second');
  assert.ok(g.every(x => Math.abs(x - 13.89) < 1 || Math.abs(x - 20.83) < 1), 'only two- or three-refresh steps');
  // and it does not drift: any second of it has 60 frames, give or take one
  for (let s = 1; s < 9; s++) { const n = ran.filter(t => t >= 1000 + s * 1000 && t < 2000 + s * 1000).length; assert.ok(n >= 59 && n <= 61, `second ${s}: ${n}`); }
});

test('the pacer at 60 Hz lets every frame through, at 30 every other, and Unlimited everything', () => {
  assert.ok(Math.abs(display(Q.makePacer(), 60, 10, 60).length - 600) <= 2);
  assert.ok(Math.abs(display(Q.makePacer(), 60, 10, 30).length - 300) <= 2);
  assert.ok(Math.abs(display(Q.makePacer(), 120, 10, 30).length - 300) <= 2);
  assert.ok(Math.abs(display(Q.makePacer(), 144, 10, 30).length - 300) <= 2);
  assert.equal(display(Q.makePacer(), 120, 10, 0).length, 1200);
  // A 90 Hz display held to 60: two of every three refreshes, still 60.
  assert.ok(Math.abs(display(Q.makePacer(), 90, 10, 60).length - 600) <= 2);
});

test('the pacer learns the display, and starts again after a stall instead of rushing to catch up', () => {
  const p = Q.makePacer();
  display(p, 120, 1, 60);
  assert.ok(Math.abs(p.refresh - 8.33) < 0.5, 'measured refresh ' + p.refresh);
  // A two-second stall (a hitch, a hidden tab): the next refresh runs, and then the even rhythm again, no burst.
  const ran = display(p, 120, 1, 60, 4000);
  assert.ok(gaps(ran).every(x => x > 15), 'no burst of frames after the stall');
});

test('Frame rate: 60 by default, 30 / 60 / Unlimited kept, an older battery switch honoured', () => {
  const s = shelf();
  Q._reset(desk, s);
  assert.equal(Q.getFrameRate(), 60, 'the default, whatever the display');
  assert.deepEqual(Q.FRAME_RATES, [30, 60, 0]);
  assert.equal(Q.setFrameRate(0), 0); assert.equal(s.m.get('frameRate'), '0');
  Q._reset(desk, s); assert.equal(Q.getFrameRate(), 0, 'read back');
  assert.equal(Q.setFrameRate(45), 60, 'nonsense falls back to 60');
  const old = shelf(); old.m.set('fpsCap', '30'); Q._reset(desk, old); assert.equal(Q.getFrameRate(), 30, 'the old battery switch');
  Q._reset(desk, shelf());
});

test('frameDue: the chosen rate, the idle rate of a still screen, whichever is lower', () => {
  Q._reset(desk, shelf());
  const count = (hz, idle) => { let n = 0; for (let i = 0; i < hz * 5; i++) if (Q.frameDue(10000 * (idle + 1) + hz + i * 1000 / hz, idle)) n++; return n / 5; };
  assert.ok(Math.abs(count(120, 0) - 60) <= 1, 'play at 60 on 120 Hz');
  assert.ok(Math.abs(count(120, 15) - 15) <= 1, 'a menu at 15');
  assert.ok(Math.abs(count(144, 30) - 30) <= 1, 'the title at 30 on 144 Hz');
  Q.setFrameRate(30); assert.ok(Math.abs(count(120, 0) - 30) <= 1, 'the player chose 30');
  Q.setFrameRate(0); assert.ok(Math.abs(count(120, 0) - 120) <= 1, 'Unlimited');
  assert.ok(Math.abs(count(120, 30) - 30) <= 1, 'Unlimited still idles on a still screen');
  Q._reset(desk, shelf());
});

test('still screens idle; play does not', () => {
  const G = { started: true };
  assert.equal(screenRate(G), 0, 'play');
  assert.equal(screenRate({ started: false }), 30, 'the title');
  assert.equal(screenRate({ ...G, help: true, menu: {} }), 15, 'the pause menu');
  assert.equal(screenRate({ ...G, help: true, menu: {} }, true), 30, 'with a pad to poll');
  assert.equal(screenRate({ ...G, help: true }), 15, 'the field notes');
  assert.equal(screenRate({ ...G, code: true }), 15, 'the loom');
  assert.equal(screenRate({ ...G, dialog: {} }), 30, 'a conversation');
  assert.equal(screenRate({ ...G, over: {} }), 30, 'the ending');
});

// A fake browser for the loop: one display refreshing at hz, timers, and a page that can be hidden.
function browser(hz = 120) {
  const B = { t: 0, k: 0, rafs: [], timers: [], hidden: false, frames: 0, id: 0 };
  B.env = { raf: f => B.rafs.push(f), timeout: (f, ms) => { const id = ++B.id; B.timers.push({ id, at: B.t + ms, f }); return id; }, clear: id => { B.timers = B.timers.filter(x => x.id !== id); },
    now: () => B.t, hidden: () => B.hidden };
  // Run the world for ms: refreshes call what asked for them; timers fire on time.
  B.run = ms => {
    const end = B.t + ms, per = 1000 / hz;
    while (B.t < end) {
      B.t = ++B.k * per;
      for (const x of B.timers.filter(x => x.at <= B.t)) { B.timers = B.timers.filter(y => y !== x); x.f(); }
      const f = B.rafs.splice(0); B.wakes = (B.wakes || 0) + (f.length ? 1 : 0); for (const g of f) g(B.t);
    }
  };
  return B;
}
// (Play asks the pacer for 60, as the Frame rate's default does in src/quality.js frameDue.)
function game(B, screen) {
  const pace = Q.makePacer(), state = { screen };
  const loop = makeLoop(B.env, { due: (t, idle) => pace.due(t, idle || 60), wait: pace.wait, refresh: () => pace.refresh, reset: pace.reset }, () => state.screen, () => { B.frames++; (B.times ||= []).push(B.t); loop.next(); });
  loop.start();
  return { loop, state };
}

test('the loop: 60 frames a second in play on 120 Hz; a still menu sleeps between its 15 and wakes at once for a key', () => {
  const B = browser(120), { loop, state } = game(B, 0);
  B.run(2000); B.frames = 0; B.wakes = 0; B.run(1000);
  assert.ok(Math.abs(B.frames - 60) <= 1, 'play: ' + B.frames);
  state.screen = 15; B.run(500); B.frames = 0; B.wakes = 0; B.run(2000);
  assert.ok(Math.abs(B.frames / 2 - 15) <= 1, 'a menu: ' + B.frames / 2 + ' a second');
  assert.ok(B.wakes / 2 < 40, 'and the page is not woken on every refresh between them: ' + B.wakes / 2 + ' wakes a second');
  // A key while it sleeps: the frame runs on the next refresh, not up to 66 ms later.
  B.run(20); const before = B.frames; loop.wake(); B.run(9);
  assert.equal(B.frames, before + 1, 'answered within a refresh');
  // Back to play after the menu's long sleeps: straight back to an even 60, no doubled frames while it settles.
  state.screen = 0; B.times = []; B.run(1000);
  const g = gaps(B.times);
  assert.ok(g.slice(1).every(x => Math.abs(x - 16.667) < 1), 'even from the first frames: ' + g.slice(0, 6).map(x => x.toFixed(1)));
});

test('the loop: a hidden page runs nothing, and comes back when shown', () => {
  const B = browser(120), { loop } = game(B, 0);
  B.run(500);
  B.hidden = true; B.run(100); B.frames = 0; B.wakes = 0; B.run(5000);
  assert.equal(B.frames, 0, 'no frames while hidden');
  assert.equal(B.rafs.length + B.timers.length, 0, 'nothing even asked for');
  assert.ok(loop.asleep);
  B.hidden = false; assert.equal(loop.visible(), true); B.run(1000);
  assert.ok(Math.abs(B.frames - 60) <= 2, 'back at 60: ' + B.frames);
  assert.equal(loop.visible(), false, 'showing it twice starts nothing twice');
  B.frames = 0; B.run(1000); assert.ok(Math.abs(B.frames - 60) <= 1, 'one loop, not two: ' + B.frames);
});

test('battery saver: Auto comes on only when discharging, and the player\'s choice always stands', () => {
  Q._reset(desk, shelf());
  assert.equal(Q.getSaver(), 'auto'); assert.equal(Q.saverOn(), false, 'plugged in: off');
  assert.equal(Q.settings().cap, 60);
  assert.equal(Q.noteBattery(false), false); assert.equal(Q.saverOn(), false, 'charging: still off');
  assert.equal(Q.noteBattery(true), true, 'on battery: Auto turns it on, and says so');
  assert.equal(Q.saverOn(), true); const s = Q.settings();
  assert.equal(s.cap, 30); assert.equal(s.saver, true);
  assert.ok(s.pixels <= 1.8e6 && s.dprMax <= 1.5 && s.shadow.size <= 2048, 'fewer pixels, a smaller shadow map');
  let n = 0; for (let i = 0; i < 600; i++) if (Q.frameDue(50000 + i * 8.333)) n++;
  assert.ok(Math.abs(n - 150) <= 2, '30 a second on 120 Hz: ' + n / 5);
  assert.equal(Q.noteBattery(true), false, 'told again: nothing new to say');
  Q.noteBattery(false); assert.equal(Q.saverOn(), false, 'plugged back in: off again');
  // The player switches it off on battery: unplugging does not switch it back on.
  Q.setSaver('off'); assert.equal(Q.noteBattery(true), false); assert.equal(Q.saverOn(), false, 'Off stays off on battery');
  assert.equal(Q.settings().cap, 60);
  // On: on even when plugged in.
  Q.setSaver('on'); Q.noteBattery(false); assert.equal(Q.saverOn(), true, 'On stays on when charging');
  // Unlimited chosen, then on battery with Auto: the saver holds 30; plugged in again, Unlimited is back.
  Q.setSaver('auto'); Q.setFrameRate(0); Q.noteBattery(true); assert.equal(Q.settings().cap, 30);
  Q.noteBattery(false); assert.equal(Q.settings().cap, 0, 'the choice was kept');
  assert.equal(Q.setSaver('sometimes'), 'auto', 'nonsense is refused');
  Q._reset(desk, shelf());
});

test('battery saver: the choice is remembered; a laptop is watched, a phone is not', async () => {
  const s = shelf(); Q._reset(desk, s); Q.setSaver('off'); Q._reset(desk, s); assert.equal(Q.getSaver(), 'off');
  Q._reset(desk, shelf());
  const said = [];
  let charging = false; const ev = new EventTarget();
  globalThis.navigator ??= {};
  const nav = globalThis.navigator, had = Object.getOwnPropertyDescriptor(nav, 'getBattery');
  Object.defineProperty(nav, 'getBattery', { configurable: true, value: async () => Object.defineProperty(ev, 'charging', { configurable: true, get: () => charging }) });
  try {
    assert.equal(await Q.watchBattery(on => said.push(on)), true);
    assert.equal(Q.saverOn(), true); assert.deepEqual(said, [true], 'said once');
    charging = true; ev.dispatchEvent(new Event('chargingchange')); assert.equal(Q.saverOn(), false, 'plugged in: off');
    charging = false; ev.dispatchEvent(new Event('chargingchange')); assert.equal(Q.saverOn(), true);
    Q._reset({ ...desk, touch: true, width: 390, height: 844 }, shelf());
    assert.equal(await Q.watchBattery(), false, 'a phone is always on battery: Auto leaves it alone');
    assert.equal(Q.saverOn(), false);
  } finally {
    if (had) Object.defineProperty(nav, 'getBattery', had); else delete nav.getBattery;
    Q._reset(desk, shelf());
  }
});

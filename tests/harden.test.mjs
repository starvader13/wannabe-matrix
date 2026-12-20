// What a real phone does that a desk does not: sound interrupted by a call, browser bars sliding over the page, a
// graphics context that never comes back, smooth edges that cost too much memory. No phone is needed: the browser's
// parts are stand-ins.
import test from 'node:test';
import assert from 'node:assert/strict';

const listeners = {};
const send = (name, e = {}) => (listeners[name] || []).forEach(f => f(e));
globalThis.addEventListener = (name, f) => { (listeners[name] ||= []).push(f); };
let hidden = false, active = null;
const css = {};
globalThis.document = { addEventListener: (name, f) => { (listeners['doc:' + name] ||= []).push(f); }, get hidden() { return hidden; }, get activeElement() { return active; },
  documentElement: { style: { setProperty: (k, v) => { css[k] = v; } } } };
globalThis.window = globalThis;
globalThis.innerWidth = 844; globalThis.innerHeight = 390;
globalThis.fetch = () => Promise.reject(new Error('no network in tests'));

// An AudioContext that makes no sound: it only keeps its state, and counts how often it was asked to resume.
const made = [];
const node = () => new Proxy(function () {}, { get: (o, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : (o[k] ??= node()), set: (o, k, v) => { o[k] = v; return true; }, apply: () => node(), construct: () => node() });
class FakeAudio {
  constructor() { this.state = 'suspended'; this.resumes = 0; this.refuse = false; this.currentTime = 0; this.sampleRate = 44100; this.destination = node(); made.push(this); }
  resume() { this.resumes++; if (this.refuse) return Promise.reject(new Error('not in a gesture')); this.state = 'running'; return Promise.resolve(); }
}
globalThis.AudioContext = new Proxy(FakeAudio, { construct: (T, a) => new Proxy(new T(...a), { get: (o, k) => k in o ? o[k] : k === 'then' ? undefined : (o[k] = node()) }) });

const { initAudio, sfx, audioStatus, _resetAudio } = await import('../src/audio.js');
const { view, measure, onView, watchView, _resetView } = await import('../src/view.js');
const Q = await import('../src/quality.js');

test('a new sound context is asked to start inside the very touch that made it', () => {
  _resetAudio(); made.length = 0;
  initAudio();
  assert.equal(made.length, 1);
  assert.equal(made[0].resumes, 1, 'resume() was called at once, not on some later touch');
  assert.equal(audioStatus().state, 'running');
});

test('sound that iOS interrupted (a call, Siri, another app) is asked for again: on return, on the next touch, on the next effect', () => {
  _resetAudio(); made.length = 0; initAudio();
  const ac = made[0];
  for (const state of ['interrupted', 'suspended']) {
    ac.state = state; ac.resumes = 0;
    initAudio();                                             // the next tap (src/touch.js calls this on every touch)
    assert.equal(ac.resumes, 1, state + ': the next touch asks'); assert.equal(ac.state, 'running');
    ac.state = state; hidden = true; send('doc:visibilitychange');
    assert.equal(ac.resumes, 1, 'nothing is asked of a page nobody is looking at');
    hidden = false; send('doc:visibilitychange');
    assert.equal(ac.resumes, 2, state + ': coming back to the page asks'); assert.equal(ac.state, 'running');
    ac.state = state; send('pageshow'); assert.equal(ac.resumes, 3, state + ': so does the page being shown again');
    ac.state = state; sfx('select'); assert.equal(ac.resumes, 4, state + ': and so does the next sound the game wants');
  }
  // Running: left alone. Refused (no gesture yet): no error escapes, and the next touch asks again.
  ac.state = 'running'; ac.resumes = 0; initAudio(); send('pageshow'); assert.equal(ac.resumes, 0);
  ac.state = 'interrupted'; ac.refuse = true;
  assert.doesNotThrow(() => { initAudio(); send('pageshow'); }); assert.equal(ac.resumes, 2); assert.equal(ac.state, 'interrupted');
  ac.refuse = false; initAudio(); assert.equal(ac.state, 'running');
  assert.equal(made.length, 1, 'one context for the whole visit');
});

test('the game is sized to what can be seen: the visual viewport where there is one, the window where there is not', () => {
  delete globalThis.visualViewport; _resetView();
  assert.deepEqual({ ...view }, { w: 844, h: 390, x: 0, y: 0 }, 'no visual viewport: the window');
  // Safari's bars are over the page: the window says 390 high, 340 of it can be seen, starting 50 down.
  const vl = {};
  globalThis.visualViewport = { width: 844, height: 340, offsetLeft: 0, offsetTop: 50, addEventListener: (n, f) => { (vl[n] ||= []).push(f); } };
  let told = 0; onView(() => told++);
  watchView();
  assert.deepEqual({ ...view }, { w: 844, h: 340, x: 0, y: 50 });
  assert.deepEqual([css['--view-w'], css['--view-h'], css['--view-x'], css['--view-y']], ['844px', '340px', '0px', '50px'], 'the canvases are placed by these');
  assert.ok(vl.resize?.length && vl.scroll?.length, 'its own resize and scroll are listened to');
  const before = told;
  watchView(); assert.equal(told, before, 'nothing changed: nobody is told (it is asked every frame)');
  // The bars slide away.
  Object.assign(visualViewport, { height: 390, offsetTop: 0 }); vl.resize[0]();
  assert.equal(told, before + 1); assert.deepEqual({ ...view }, { w: 844, h: 390, x: 0, y: 0 });
  // The page scrolled under the bars without changing size: the offset alone is a change.
  Object.assign(visualViewport, { offsetTop: 12 }); vl.scroll[0]();
  assert.equal(told, before + 2); assert.equal(view.y, 12);
  // No event at all (phones do this): the once-a-frame look still catches it.
  Object.assign(visualViewport, { height: 360, offsetTop: 0 });
  assert.equal(watchView(), true); assert.equal(view.h, 360); assert.equal(told, before + 3);
  // A keyboard is up over the loom: the game behind it keeps its size.
  active = { tagName: 'INPUT' }; Object.assign(visualViewport, { height: 150 });
  assert.equal(watchView(), false); assert.equal(view.h, 360);
  active = null; assert.equal(watchView(), true); assert.equal(view.h, 150);
  // A viewport that reports nothing useful (seen while a page is being restored) is not believed.
  Object.assign(visualViewport, { width: 0, height: 0 }); measure();
  assert.deepEqual([view.w, view.h], [844, 390]);
  delete globalThis.visualViewport; _resetView();
});

const shelf = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m }; };
const desk = { touch: false, ios: false, width: 1920, height: 1080, dpr: 1, memory: 8, cores: 12, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)', ua: '', saveData: false };
const iphone = { touch: true, ios: true, width: 390, height: 844, dpr: 3, memory: undefined, cores: 6, gpu: 'Apple GPU', ua: 'iPhone', saveData: false };
const android = { touch: true, ios: false, width: 412, height: 915, dpr: 2.6, memory: 8, cores: 8, gpu: 'Adreno (TM) 740', ua: 'Android', saveData: false };

test('smooth edges: never on Low, and not for Auto on iOS or where memory is tight; a level chosen by hand keeps them', () => {
  assert.equal(Q.PRESETS.low.msaa, false); assert.equal(Q.PRESETS.medium.msaa, true); assert.equal(Q.PRESETS.high.msaa, true);
  Q._reset(desk, shelf()); assert.equal(Q.getQuality(), 'auto'); assert.equal(Q.settings().msaa, true, 'a desk on Auto');
  Q.setQuality('low'); assert.equal(Q.settings().msaa, false, 'Low, anywhere');
  Q._reset(iphone, shelf()); assert.equal(Q.activeQuality(), 'medium'); assert.equal(Q.settings().msaa, false, 'an iPhone on Auto');
  Q.setQuality('medium'); assert.equal(Q.settings().msaa, true, 'Medium asked for by hand');
  Q.setQuality('high'); assert.equal(Q.settings().msaa, true);
  Q.setQuality('low'); assert.equal(Q.settings().msaa, false);
  Q._reset(android, shelf()); assert.equal(Q.settings().budget.tight, true); assert.equal(Q.settings().msaa, false, 'a phone on Auto: its memory is tight');
  Q._reset({ ...desk, memory: 4 }, shelf()); assert.equal(Q.settings().msaa, false, 'a 4 GB laptop on Auto');
  Q._reset(desk, shelf());
});

test('smooth edges are fixed when the page loads, so choosing a level that wants them says to reload', () => {
  Q._reset(iphone, shelf()); Q.noteLoaded(); Q.noteMSAA(Q.settings().msaa);            // loaded on Auto: no smooth edges
  assert.equal(Q.reloadAdvised(), false); assert.equal(Q.reloadReason(), '');
  Q.setQuality('medium'); assert.equal(Q.reloadReason(), 'edges'); assert.equal(Q.reloadAdvised(), true);
  Q.setQuality('high'); assert.equal(Q.reloadReason(), 'textures', 'the bigger reason is the one given');
  Q.setQuality('low'); assert.equal(Q.reloadAdvised(), false);
  Q.setQuality('auto'); assert.equal(Q.reloadAdvised(), false);
  // Loaded with them: stepping down needs no reload (the canvas keeps what it has).
  Q._reset(desk, shelf()); Q.noteLoaded(); Q.noteMSAA(true); Q.setQuality('low'); assert.equal(Q.reloadAdvised(), false);
  Q._reset(desk, shelf());
});

test('a lost picture is waited for a few seconds of being looked at, then a reload is offered', () => {
  assert.equal(Q.lostTooLong(500, false), false); assert.equal(Q.lostTooLong(3900, false), false);
  assert.equal(Q.lostTooLong(4100, false), true);
  assert.equal(Q.lostTooLong(600000, true), false, 'time in the background does not count');
});

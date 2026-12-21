// The quality levels: which one a device starts on, that the choice is kept, and that Auto keeps the frame rate
// without see-sawing. Pure logic: no browser, no graphics card.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../src/quality.js';

const phone = { touch: true, width: 390, height: 844, dpr: 3, memory: 6, cores: 8, gpu: 'Adreno (TM) 740', ua: 'Android' };
const desk = { touch: false, width: 1920, height: 1080, dpr: 1, memory: 8, cores: 12, gpu: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)', ua: '' };
// A stand-in for localStorage.
const shelf = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m }; };
// Feed a governor `seconds` of frames that each take `ms`; returns every change it asked for.
function run(g, ms, seconds) { const out = []; for (let t = 0; t < seconds * 1000; t += ms) { const c = g.sample(ms); if (c) out.push(c); } return out; }

test('the API the settings screen relies on', () => {
  assert.deepEqual(Q.QUALITY_LEVELS, ['auto', 'low', 'medium', 'high']);
  assert.equal(typeof Q.setQuality, 'function'); assert.equal(typeof Q.getQuality, 'function');
  for (const t of ['low', 'medium', 'high']) for (const k of ['pixels', 'dprMax', 'shadow', 'fog', 'tex', 'people', 'leaves']) assert.ok(k in Q.PRESETS[t], `${t} has ${k}`);
});

test('each lever only ever gets cheaper from high to medium to low', () => {
  const { high: h, medium: m, low: l } = Q.PRESETS;
  for (const f of [p => p.pixels, p => p.shadow.size, p => p.shadow.reach, p => p.fog[1], p => p.tex.people, p => p.tex.surface, p => p.env, p => p.leaves, p => p.people.shadow, p => p.draw, p => p.aniso])
    assert.ok(f(h) >= f(m) && f(m) >= f(l), String(f));
  assert.ok(h.people.skip <= m.people.skip && m.people.skip <= l.people.skip);
  assert.ok(l.leaves >= 0.5 && l.fog[1] >= 120 && l.shadow.size >= 1024, 'low keeps trees, depth and shadows: plainer, not bare');
});

test('Auto picks a starting level from what the device says', () => {
  assert.equal(Q.pickTier(desk), 'high');
  assert.equal(Q.pickTier({ ...desk, gpu: 'ANGLE (Intel, Intel(R) UHD Graphics 620)' }), 'medium', 'built-in laptop graphics');
  assert.equal(Q.pickTier({ ...desk, memory: 4 }), 'medium');
  assert.equal(Q.pickTier({ ...desk, gpu: 'Google SwiftShader' }), 'low', 'no graphics card at all');
  assert.equal(Q.pickTier(phone), 'medium', 'a recent phone starts on medium, never high');
  assert.equal(Q.pickTier({ ...phone, gpu: 'Apple GPU', memory: undefined, ua: 'iPhone' }), 'medium', 'an iPhone says little: medium');
  assert.equal(Q.pickTier({ ...phone, gpu: 'Mali-G52', memory: 4 }), 'low', 'a mid-range phone');
  assert.equal(Q.pickTier({ ...phone, memory: 2 }), 'low');
  assert.equal(Q.pickTier({ ...phone, cores: 4 }), 'low');
  assert.equal(Q.pickTier({ ...phone, saveData: true }), 'low', 'the player asked the browser to save data');
  assert.equal(Q.pickTier({ ...desk, touch: true, width: 1366, height: 1024, gpu: 'Apple GPU' }), 'medium', 'a large tablet: medium, like anything held in the hand');
  assert.equal(Q.pickTier({ touch: false, width: 1440, height: 900 }), 'medium', 'nothing known: the middle');
});

test('the graphics chip is read by name', () => {
  for (const [name, k] of [['Mali-T860', 0], ['Adreno (TM) 506', 0], ['PowerVR Rogue GE8320', 0], ['Mali-G72', 1], ['Adreno (TM) 640', 1], ['Intel(R) Iris(R) Xe', 1], ['Apple GPU', 2], ['ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max)', 2], ['Adreno (TM) 750', 2], ['AMD Radeon RX 6600', 2], ['', 1]])
    assert.equal(Q.gpuClass(name), k, name);
});

test('phones keep a tighter texture budget than desktops at the same level', () => {
  for (const t of ['low', 'medium', 'high']) assert.ok(Q.textureBudget(phone, t).mb < Q.textureBudget(desk, t).mb);
  assert.equal(Q.textureBudget({ ...desk, ios: true }, 'medium').tight, true);
  assert.equal(Q.textureBudget(desk, 'medium').tight, false);
});

test('the choice is remembered, and nonsense is refused', () => {
  const s = shelf();
  Q._reset(desk, s);
  assert.equal(Q.getQuality(), 'auto'); assert.equal(Q.activeQuality(), 'high');
  assert.equal(Q.setQuality('low'), 'low'); assert.equal(s.m.get('quality'), 'low'); assert.equal(Q.activeQuality(), 'low');
  assert.equal(Q.setQuality('ultra'), 'low', 'an unknown level changes nothing'); assert.equal(s.m.get('quality'), 'low');
  Q._reset(desk, s); assert.equal(Q.getQuality(), 'low', 'read back on the next visit');
  Q.setQuality('auto'); assert.equal(Q.activeQuality(), 'high'); assert.equal(s.m.get('quality'), 'auto');
  s.m.set('quality', 'garbage'); Q._reset(desk, s); assert.equal(Q.getQuality(), 'auto', 'a spoiled entry falls back to auto');
  assert.equal(Q.setFpsCap(30), 30); assert.equal(s.m.get('frameRate'), '30'); Q._reset(desk, s); assert.equal(Q.getFpsCap(), 30);
  assert.equal(Q.setFpsCap(45), 0, 'only 30 or none'); assert.equal(Q.getFpsCap(), 0);
});

test('a store that throws (private browsing) is survived', () => {
  Q._reset(desk, { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } });
  assert.equal(Q.getQuality(), 'auto'); assert.equal(Q.setQuality('medium'), 'medium'); assert.equal(Q.getQuality(), 'medium');
  Q._reset(desk, shelf());
});

test('listeners hear a change of level, and settings() carries the level in force', () => {
  Q._reset(desk, shelf());
  const heard = []; const off = Q.onQuality((s, what) => heard.push([s.tier, what]));
  Q.setQuality('medium'); Q.setQuality('medium'); Q.setQuality('low');
  assert.deepEqual(heard, [['medium', 'tier'], ['medium', 'scale'], ['low', 'tier']]);
  const s = Q.settings(); assert.equal(s.tier, 'low'); assert.equal(s.scale, 1); assert.equal(s.shadow.size, Q.PRESETS.low.shadow.size);
  off(); Q.setQuality('high'); assert.equal(heard.length, 3);
});

test('once the graphics chip is known, Auto may start lower; a fixed choice is left alone', () => {
  Q._reset({ ...desk, gpu: '' }, shelf());
  assert.equal(Q.noteGPU('Google SwiftShader'), 'low');
  Q.setQuality('high'); assert.equal(Q.noteGPU('Google SwiftShader'), 'high');
});

test('Auto: smooth frames change nothing', () => {
  const g = Q.makeGovernor({ tier: 'medium' });
  assert.deepEqual(run(g, 16.7, 120), []); assert.deepEqual(g.state(), { tier: 'medium', scale: 1, target: 60 });
});

test('Auto: slow frames lower the resolution first, then the level, then settle for a steady 30', () => {
  const g = Q.makeGovernor({ tier: 'high' }), seen = run(g, 26, 120).map(c => `${c.tier} ${c.scale} ${c.target}`);
  assert.ok(seen.length >= 6);
  const first = seen.findIndex(s => s.startsWith('medium'));
  assert.ok(first > 0 && seen.slice(0, first).every(s => s.startsWith('high')), 'resolution steps come before the level drops');
  assert.ok(+seen[first - 1].split(' ')[1] <= Q.PRESETS.high.floor + 0.01, 'the level drops only from the resolution floor');
  assert.ok(seen.includes(`low ${Q.PRESETS.low.floor} 30`), 'the last resort: lowest picture, 30 a second');
  // It cannot see whether 60 has become possible, so it tries now and then. Over an hour those tries must add up to
  // very little time away from the steady 30.
  let at60 = 0, t = 0; const hour = 3600 * 1000;
  while (t < hour) { t += 26; g.sample(26); if (g.state().target === 60) at60 += 26; }
  assert.ok(at60 / hour < 0.03, `time spent failing to hold 60: ${(at60 / hour * 100).toFixed(1)}%`);
  assert.equal(g.state().tier, 'low');
});

test('Auto: a brief stutter is not a slow device', () => {
  const g = Q.makeGovernor({ tier: 'high' }); run(g, 16.7, 10);
  for (let i = 0; i < 6; i++) g.sample(60);                    // six bad frames in a row
  assert.deepEqual(run(g, 16.7, 20), []);
  assert.equal(g.sample(4000), null, 'a hidden tab');
  assert.deepEqual(run(g, 16.7, 5), []); assert.equal(g.state().scale, 1);
});

test('Auto: when frames are smooth again the resolution comes back, a step at a time', () => {
  const g = Q.makeGovernor({ tier: 'high' }); run(g, 24, 9);
  const low = g.state().scale; assert.ok(low < 1 && g.state().tier === 'high');
  const ups = run(g, 16.7, 120);
  assert.ok(ups.length >= 1 && ups.every((c, i) => c.scale > (i ? ups[i - 1].scale : low)), 'only upward');
  assert.equal(g.state().scale, 1);
});

test('Auto never see-saws: a step up that does not hold is undone, and tried again less and less often', () => {
  // A device that holds 60 at 0.85 of the resolution and below, and not above: the worst case for flapping.
  const g = Q.makeGovernor({ tier: 'medium' }); let scale = 1, changes = [], t = 0;
  const hour = 3600 * 1000;
  while (t < hour) { const ms = scale > 0.86 ? 22 : 16.7; t += ms; const c = g.sample(ms); if (c) { scale = c.scale; changes.push([t, c.scale]); } }
  const tries = changes.filter(c => c[1] > 0.86);
  assert.ok(tries.length >= 2 && tries.length <= 9, `tried the higher resolution ${tries.length} times in an hour`);
  const gaps = tries.slice(1).map((c, i) => c[0] - tries[i][0]);
  assert.ok(gaps.every((d, i) => !i || d >= gaps[i - 1] * 0.99), 'each wait is at least as long as the one before');
  assert.ok(gaps.at(-1) >= 5 * 60 * 1000, 'ending many minutes apart');
  const high = changes.reduce((a, c, i) => a + (c[1] > 0.86 ? (changes[i + 1]?.[0] ?? hour) - c[0] : 0), 0);
  assert.ok(high / hour < 0.02, `time spent stuttering at the too-high resolution: ${(high / hour * 100).toFixed(1)}%`);
});

test('Auto climbs back a level only after a long smooth spell, and never above where the device started', () => {
  const g = Q.makeGovernor({ tier: 'medium', top: 'medium' }); run(g, 30, 30);
  assert.equal(g.state().tier, 'low');
  run(g, 16.7, 15); assert.equal(g.state().tier, 'low', 'not after a few good seconds');
  run(g, 16.7, 400); assert.deepEqual(g.state(), { tier: 'medium', scale: 1, target: 60 });
  run(g, 16.7, 400); assert.equal(g.state().tier, 'medium', 'medium was the ceiling');
});

test('a fixed level sheds resolution but keeps its level and never caps the frame rate by itself', () => {
  const g = Q.makeGovernor({ tier: 'high', lockTier: true }); run(g, 40, 60);
  assert.deepEqual(g.state(), { tier: 'high', scale: Q.PRESETS.high.floor, target: 60 });
});

test('the 30 cap: the budget doubles, so 30 a second counts as smooth; taking it off goes back to 60', () => {
  const g = Q.makeGovernor({ tier: 'medium', cap: 30 });
  assert.equal(g.state().target, 30); assert.deepEqual(run(g, 33.3, 60), []);
  g.setCap(0); assert.equal(g.state().target, 60);
  assert.ok(run(g, 33.3, 10).length > 0, 'and now 33 ms frames are slow');
});

test('the frame cap lets every other refresh through, and all of them without a cap', () => {
  Q._reset(desk, shelf()); Q.setQuality('high'); Q.setFpsCap(0);
  let n = 0; for (let i = 0; i < 120; i++) if (Q.frameDue(1000 + i * 16.667)) n++;
  assert.equal(n, 120);
  Q.setFpsCap(30); n = 0; for (let i = 0; i < 120; i++) if (Q.frameDue(5000 + i * 16.667)) n++;
  assert.ok(n >= 59 && n <= 61, `${n} of 120 at 60 Hz`);
  n = 0; for (let i = 0; i < 240; i++) if (Q.frameDue(9000 + i * 8.333)) n++;
  assert.ok(n >= 59 && n <= 61, `${n} of 240 at 120 Hz`);
  Q.setFpsCap(0);
});

test('losing the graphics context steps Auto down a level and keeps it there; a fixed level stays', () => {
  Q._reset(desk, shelf()); assert.equal(Q.activeQuality(), 'high');
  Q.contextLost(); assert.equal(Q.activeQuality(), 'medium'); assert.equal(Q.getQuality(), 'auto');
  for (let t = 0; t < 600000; t += 16.7) Q.frameTime(16.7);
  assert.equal(Q.activeQuality(), 'medium', 'it does not climb back to the level that ran out of memory');
  Q.setQuality('high'); Q.contextLost(); assert.equal(Q.activeQuality(), 'high');
  Q._reset(desk, shelf());
});

test('a higher level chosen after loading says its textures wait for a reload; a lower one does not', () => {
  Q._reset(desk, shelf()); Q.setQuality('medium'); Q.noteLoaded();
  assert.equal(Q.reloadAdvised(), false);
  Q.setQuality('low'); assert.equal(Q.reloadAdvised(), false);
  Q.setQuality('high'); assert.equal(Q.reloadAdvised(), true);
  Q.setQuality('medium'); assert.equal(Q.reloadAdvised(), false);
  Q._reset(desk, shelf());
});

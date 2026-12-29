// How much work the game asks of the machine, scene by scene: the power bill, not the frame rate.
// A private headless Chrome (its own profile, never the owner's browser) plays fixed scenes and counts, per second:
// loop frames, 3D renders, HUD redraws, shadow-map renders, main-thread busy time, CPU of the page, GPU and browser
// processes, timers; and per frame: draw calls, triangles, textures, canvas pixels and the frame-to-frame spacing.
//   node tools/perf/power.mjs --base http://127.0.0.1:5190 [--hz 120] [--secs 4] [--label before] [--scenes title,street,...]
//                             [--mobile 1 --cpu 4] [--tweak '<js>'] [--profile street,fight] [--w 1512 --h 945 --dpr 2] [--shots out/folder] [--port 9350] [--battery discharging]
// --hz N    stands in for an N Hz display: requestAnimationFrame is replaced by a clock that calls back on an N Hz grid
//           (headless Chrome's own is fixed at 60). 0 keeps the browser's own.
// Writes tools/perf/out/power-<label>.json and prints a table.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('base', 'http://127.0.0.1:5190'), hz = +arg('hz', 120), secs = +arg('secs', 4), label = arg('label', 'run');
const W = +arg('w', 1512), H = +arg('h', 945), DPR = +arg('dpr', 2), shots = arg('shots', ''), battery = arg('battery', '');
const scenes = String(arg('scenes', 'title,street,fight,hall,pause,dialog,hidden')).split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Put in the page before anything else runs: the display clock, and counters on timers.
const PRELUDE = `(() => {
  const P = window.__power = { raf: 0, timeouts: 0, intervals: new Set(), hz: ${hz} };
  try { localStorage.clear(); } catch (e) {}
  // The same town and the same crowd on every run (as tools/perf/bench.html).
  { let s = 321; Math.random = () => ((s = Math.imul(s, 1664525) + 1013904223 >>> 0) / 4294967296); }
  ${battery ? `navigator.getBattery = () => Promise.resolve(Object.assign(new EventTarget(), { charging: ${battery !== 'discharging'}, level: 0.8, chargingTime: Infinity, dischargingTime: 9000 }));` : ''}
  const st = window.setTimeout.bind(window), si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
  window.setTimeout = (f, ms, ...a) => st(typeof f === 'function' ? (...b) => { P.timeouts++; f(...b); } : f, ms, ...a);
  window.setInterval = (f, ms, ...a) => { const id = si(f, ms, ...a); P.intervals.add(id); return id; };
  window.clearInterval = id => { P.intervals.delete(id); ci(id); };
  if (${hz} > 0) {
    // A display that refreshes ${hz} times a second: callbacks run on its grid, with the grid's time, like vsync.
    // (a timer may fire a hair early by the page's clock: each grid slot is used once, never twice)
    const per = 1000 / ${hz}; let q = [], id = 0, timer = 0, slot = 0, used = -1;
    const tick = () => { timer = 0; used = slot; const t = slot * per, run = q; q = []; for (const [, f] of run) { P.raf++; try { f(t); } catch (e) { console.error(e); } } };
    window.requestAnimationFrame = f => { q.push([++id, f]); if (!timer) { const now = performance.now(); slot = Math.max(used + 1, Math.floor(now / per) + 1); timer = st(tick, Math.max(0, slot * per - now)); } return id; };
    window.cancelAnimationFrame = i => { q = q.filter(e => e[0] !== i); };
  } else { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = f => raf(t => { P.raf++; f(t); }); }
})();`;

// Once the game is up: count 3D renders, shadow renders and HUD redraws.
const HOOK = `(async () => {
  const P = window.__power, { _debug } = await import('/src/render3d.js'), R = _debug.renderer;
  window.M = {}; for (const m of ['input', 'agents', 'state', 'hall', 'quality', 'ui/menu', 'ui']) M[m] = await import('/src/' + m + '.js');
  Object.assign(P, { gl: 0, shadow: 0, hud: 0, at: [], R, gpu: 0 });
  // GPU time of every render, where the driver offers a timer (one query open at a time).
  const g = R.getContext(), ext = g.getExtension('EXT_disjoint_timer_query_webgl2'), open = [];
  P.timer = !!ext;
  const draw = R.render.bind(R);
  R.render = (s, c) => {
    P.gl++; P.at.push(performance.now());
    const q = ext && g.createQuery(); if (q) g.beginQuery(ext.TIME_ELAPSED_EXT, q);
    draw(s, c);
    if (q) { g.endQuery(ext.TIME_ELAPSED_EXT); open.push(q); }
    for (let i = open.length - 1; i >= 0; i--) if (g.getQueryParameter(open[i], g.QUERY_RESULT_AVAILABLE)) { if (!g.getParameter(ext.GPU_DISJOINT_EXT)) P.gpu += g.getQueryParameter(open[i], g.QUERY_RESULT) / 1e6; g.deleteQuery(open[i]); open.splice(i, 1); }
  };
  const sm = R.shadowMap, smr = sm.render.bind(sm);
  sm.render = (...a) => { if (sm.enabled && (sm.autoUpdate || sm.needsUpdate)) P.shadow++; return smr(...a); };
  const hud = document.getElementById('c'), cr = CanvasRenderingContext2D.prototype.clearRect;
  CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (this.canvas === hud) P.hud++; return cr.apply(this, a); };
  return R.info.render.calls >= 0;
})()`;

const chrome = await launch({ port: +arg('port', 9350), flags: ['--autoplay-policy=no-user-gesture-required'] });
const page = await chrome.page();
const ev = js => page.evaluate(js);
const run = (fn, ...a) => ev('(' + fn + ')(' + a.map(x => JSON.stringify(x)).join(',') + ')');
// The browser itself, for the CPU time of every process (the GPU process does the drawing).
const ver = await fetch(`http://127.0.0.1:${chrome.port}/json/version`).then(r => r.json());
const bws = new WebSocket(ver.webSocketDebuggerUrl); await new Promise(ok => { bws.onopen = ok; });
let bid = 0; const bwait = new Map(); bws.onmessage = m => { const d = JSON.parse(m.data); bwait.get(d.id)?.(d.result); bwait.delete(d.id); };
const bsend = (method, params = {}) => new Promise(ok => { bwait.set(++bid, ok); bws.send(JSON.stringify({ id: bid, method, params })); });
const cpu = async () => { const r = await bsend('SystemInfo.getProcessInfo'); const o = {}; for (const p of r?.processInfo || []) o[p.type] = (o[p.type] || 0) + p.cpuTime; return o; };

// --mobile 1 [--cpu 4]: a phone (touch, mobile viewport, so the light assets), its CPU slowed N times.
await page.device({ w: W, h: H, dpr: DPR, mobile: arg('mobile', '') === '1', cpu: +arg('cpu', 1) });
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: PRELUDE });
await page.send('Performance.enable', { timeDomain: 'timeTicks' });
await page.goto(base + '/index.html?mute');
for (let i = 0; i < 240; i++) { await sleep(250); if (await ev('!!(window.G && G.is3d && G.peopleWait == null)').catch(() => false)) break; }
if (!await ev('!!(window.G && G.is3d)')) throw new Error('the game did not start:\n' + page.log.join('\n'));
await ev(HOOK);
// --tweak '<js>': run in the page before measuring, for experiments (e.g. switching a pass off to see its cost).
if (arg('tweak', '')) await ev(arg('tweak'));
await sleep(1500);

const wait = ms => sleep(ms);
// The scenes. Each leaves the game in a state to measure; the city layout differs per load, so places are searched for.
const SCENES = {
  title: async () => {},
  street: async () => {
    await run(() => { M.input.pressed.add('Enter'); }); await wait(100); await run(() => { M.input.pressed.add('Enter'); }); await wait(1200);      // log in; Teach me as I go
    await run(() => { G.dialog = null; G.over = null; G.help = false; G.menu = null; });
    await wait(800);
    // Walk: hold W (camera-relative) for the whole window.
    await run(() => { M.input.keys.add('KeyW'); dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w' })); });
    await wait(600);
  },
  fight: async () => {
    await run(() => {
      M.input.keys.delete('KeyW'); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' }));
      G.dialog = null; G.help = false; G.menu = null; G.stage = Math.max(G.stage, 3); G.rank = Math.max(G.rank || 0, 3);
      const p = G.player; for (let i = 0; i < 3; i++) { const u = M.agents.spawnGuard(p); u.spawnT = 0; }
    });
    // Let them reach her, then hold them close for the window.
    for (let i = 0; i < 16; i++) { await wait(250); if (await run(() => G.ushers.every(u => Math.hypot(u.x - G.player.x, u.y - G.player.y) < 90))) break; }
  },
  hall: async () => {
    await run(() => { for (const u of G.ushers) u.alive = false; const p = G.player; p.focusOn = false; G.dialog = null; G.realm = 'real'; G.control = 'wren'; p.away = true; M.hall.enterHall(); M.hall.hall.daze = 0; M.hall.hall.grace = 1e9; });
    await wait(1500);
    await run(() => { G.dialog = null; M.hall.hall.daze = 0; });
  },
  pause: async () => {
    await run(() => { G.dialog = null; G.realm = 'sim'; G.player.away = false; });
    await wait(800);
    await run(() => { G.dialog = null; M['ui/menu'].openPause(); });
    await wait(500);
  },
  dialog: async () => {
    await run(() => { G.help = false; G.menu = null; M.ui.say('Ruth', ['The street will keep. Listen first.', 'Then move.'], null); });
    await wait(500);
  },
  // A busy lunch: a dozen hungry people sent to the first café at lunchtime, Iris standing outside it.
  lunch: async () => {
    await run(async () => {
      M.input.keys.delete('KeyW'); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w' }));
      const W = await import('/src/world.js'), S = await import('/src/mind/senses.js'), D = await import('/src/mind/schedule.js');
      for (const u of G.ushers) u.alive = false;
      G.dialog = null; G.help = false; G.menu = null; G.realm = 'sim'; G.player.away = false; G.player.focusOn = false;
      S.MIND.now += (D.DAY - ((S.MIND.now + (D.CLOCK?.off || 0)) % D.DAY)) + D.DAY * 0.3;      // lunchtime
      const c = W.places.cafe[0].door, p = G.player; p.x = c.x; p.y = c.y + 70; p.facing = -Math.PI / 2;
      let n = 0;
      for (const r of G.residents) { if (r.kin || r.authored || r.bot || n >= 12) continue; n++; const a = n * 0.5; r.x = c.x + Math.cos(a) * 140; r.y = c.y + 60 + Math.sin(a) * 40; r.needs.food = 95; r.money = Math.max(r.money, 9); r.path = null; r.act = { type: 'idle', t: 0.05 * n }; W.settle(r); }
      G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;
    });
    await wait(5000);
  },
  // A panic at a crossing: a gunshot on a zebra with a crowd on both kerbs (repeated through the window).
  panic: async () => {
    await run(async () => {
      const W = await import('/src/world.js');
      G.dialog = null; G.help = false; G.menu = null; G.realm = 'sim'; G.player.away = false;
      const p = G.player; let at = null;
      for (let ty = 0; ty < W.H && !at; ty++) for (let tx = 0; tx < W.W && !at; tx++) if (W.crossingAt(tx, ty) === 'h' && tx > 15 && ty > 13) at = { x: (tx + 0.5) * W.T, y: (ty + 0.5) * W.T };
      p.x = at.x + 60; p.y = at.y; window.__cross = at;
      let n = 0;
      for (const r of G.residents) { if (r.kin || n >= 16) continue; n++; r.x = at.x + (n % 2 ? -1 : 1) * (50 + (n % 5) * 18); r.y = at.y + ((n >> 1) % 4 - 1.5) * 26; r.path = null; r.act = { type: 'idle', t: 0.3 }; W.settle(r); }
      G.cam.x = p.x - G.view.w / 2; G.cam.y = p.y - G.view.h / 2;
    });
    await wait(400);
  },
  hidden: async () => {
    await run(() => { G.dialog = null; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await wait(500);
  },
};
// Things that must hold during a scene (a fight in bullet time with nobody dying).
const KEEP = { fight: () => { const p = G.player; p.hp = p.maxHp; p.focus = 100; p.focusOn = true; for (const u of G.ushers) { u.hp = u.maxHp; } },
  // a shot on the crossing every second and a half, so the panic keeps going through the window
  panic: async () => { const P = window.__power; P.shotN = (P.shotN || 0) + 1; if (P.shotN % 6 === 1) { const S = await import('/src/mind/senses.js'); S.stir('shot', window.__cross.x, window.__cross.y, { who: G.player }); } } };

const results = [];
for (const name of scenes) {
  await SCENES[name]();
  const keep = KEEP[name];
  if (keep) await run(keep);
  const m0 = Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])), c0 = await cpu();
  await run(() => { const P = window.__power; P.raf0 = P.raf; P.gl0 = P.gl; P.shadow0 = P.shadow; P.hud0 = P.hud; P.to0 = P.timeouts; P.gpu0 = P.gpu; P.at = []; P.t0 = performance.now(); });
  const prof = arg('profile', '').split(',').includes(name);
  if (prof) { await page.send('Profiler.enable'); await page.send('Profiler.setSamplingInterval', { interval: 200 }); await page.send('Profiler.start'); }
  const t0 = Date.now();
  for (let s = 0; s < secs * 4; s++) { await sleep(250); if (keep) await run(keep); }
  const wall = (Date.now() - t0) / 1000;
  if (prof) {
    // --profile scene,...: the functions that took the most time themselves, by file and line.
    const { profile: P } = await page.send('Profiler.stop'), self = new Map(), dts = P.timeDeltas, total = dts.reduce((a, b) => a + b, 0);
    const byId = new Map(P.nodes.map(n => [n.id, n])), hits = new Map();
    P.samples.forEach((id, i) => hits.set(id, (hits.get(id) || 0) + (dts[i] || 0)));
    for (const [id, t] of hits) { const f = byId.get(id).callFrame, k = (f.functionName || '(anon)') + ' ' + f.url.split('/').slice(-2).join('/') + ':' + (f.lineNumber + 1); self.set(k, (self.get(k) || 0) + t); }
    console.log('profile', name, [...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, t]) => (100 * t / total).toFixed(1) + '% ' + k).join('\n  '));
  }
  const m1 = Object.fromEntries((await page.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value])), c1 = await cpu();
  const r = await run(() => {
    const P = window.__power, R = P.R, dt = (performance.now() - P.t0) / 1000, gaps = [];
    for (let i = 1; i < P.at.length; i++) gaps.push(P.at[i] - P.at[i - 1]);
    const mean = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0, sd = gaps.length ? Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) : 0;
    const s = [...gaps].sort((a, b) => a - b), gl = document.getElementById('gl'), hud = document.getElementById('c');
    let ac = null; try { ac = window.__ac?.state ?? null; } catch (e) {}
    return { loopHz: (P.raf - P.raf0) / dt, glHz: (P.gl - P.gl0) / dt, hudHz: (P.hud - P.hud0) / dt, shadowHz: (P.shadow - P.shadow0) / dt, timeoutsHz: (P.timeouts - P.to0) / dt, gpuMs: P.timer ? +((P.gpu - P.gpu0) / dt).toFixed(1) : null, intervals: P.intervals.size,
      gapMs: +mean.toFixed(2), gapSd: +sd.toFixed(2), gapP50: +(s[Math.floor(s.length * 0.5)] || 0).toFixed(2), gapP99: +(s[Math.floor(s.length * 0.99)] || 0).toFixed(2), gapP95: +(s[Math.floor(s.length * 0.95)] || 0).toFixed(2), gapMax: +(s[s.length - 1] || 0).toFixed(2),
      calls: R.info.render.calls, tris: R.info.render.triangles, textures: R.info.memory.textures, geometries: R.info.memory.geometries,
      gl: gl.width + 'x' + gl.height, glPx: gl.width * gl.height, rdpr: +R.getPixelRatio().toFixed(3), hud: hud.width + 'x' + hud.height, hudPx: hud.width * hud.height, dpr: devicePixelRatio,
      filter: gl.style.filter || '', q: M.quality._state?.(), state: { started: G.started, help: G.help, dialog: !!G.dialog, realm: G.realm, slow: G.slow, ushers: G.ushers.length } };
  });
  const per = k => +(((m1[k] || 0) - (m0[k] || 0)) * 1000 / wall).toFixed(1);       // ms of work per second
  const cp = k => +(((c1[k] || 0) - (c0[k] || 0)) * 100 / wall).toFixed(1);          // % of one core
  const row = { scene: name, ...r, taskMs: per('TaskDuration'), scriptMs: per('ScriptDuration'), layoutMs: per('LayoutDuration'), cpuRenderer: cp('renderer'), cpuGpu: cp('GPU'), cpuBrowser: cp('browser'), cpuTotal: +Object.keys(c1).reduce((a, k) => a + (c1[k] - (c0[k] || 0)), 0).toFixed(3) };
  row.cpuTotal = +(row.cpuTotal * 100 / wall).toFixed(1);
  row.scriptPerFrame = row.loopHz ? +(row.scriptMs / row.loopHz).toFixed(2) : null;     // main-thread JS per loop frame, ms
  for (const k of ['loopHz', 'glHz', 'hudHz', 'shadowHz', 'timeoutsHz']) row[k] = +row[k].toFixed(1);
  results.push(row);
  console.log(name.padEnd(7), `loop ${row.loopHz}  3D ${row.glHz}  hud ${row.hudHz}  shadow ${row.shadowHz}  gpu ${row.gpuMs}ms/s  busy ${row.taskMs}ms/s  script ${row.scriptMs}  cpu r/g/b ${row.cpuRenderer}/${row.cpuGpu}/${row.cpuBrowser} = ${row.cpuTotal}%  gap ${row.gapMs}±${row.gapSd} p50 ${row.gapP50} p95 ${row.gapP95} p99 ${row.gapP99} max ${row.gapMax}  js/frame ${row.scriptPerFrame}ms  calls ${row.calls} tris ${row.tris} tex ${row.textures}  gl ${row.gl} (${row.rdpr}) hud ${row.hud}  timeouts ${row.timeoutsHz}/s int ${row.intervals}`);
  if (shots && (name === 'street' || name === 'fight')) { mkdirSync(shots, { recursive: true }); await page.shot(join(shots, `${label}-${name}.png`)); }
}
const errs = page.log.filter(l => /uncaught|error/i.test(l));
if (errs.length) console.log('page errors:\n' + errs.slice(0, 8).join('\n'));
const out = join(here, 'out'); mkdirSync(out, { recursive: true });
writeFileSync(join(out, `power-${label}.json`), JSON.stringify({ label, hz, secs, W, H, DPR, battery, results }, null, 1));
bws.close(); page.close(); chrome.close();
process.exit(0);

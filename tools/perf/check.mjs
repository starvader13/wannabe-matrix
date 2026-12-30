// Things only a real graphics card can show, checked in a private headless Chrome (vsync on, as on a device):
//   1. changing the quality level while the game runs: no errors, the look changes, a picture of each
//   2. the 30 frames-a-second cap
//   3. losing the graphics context and getting it back
//   4. Auto under load: the resolution steps down when frames run slow and comes back when they do not
//   node tools/perf/check.mjs [--port 5185]      writes out/check-*.png and prints what it found
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(root, 'out');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const port = +arg('port', 5185), sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const server = spawn('python3', [join(root, 'tools/serve3.py'), root, String(port), out], { stdio: 'inherit' });
const chrome = await launch({ port: port + 4000 });
let failed = 0; const ok = (cond, text) => { console.log((cond ? 'ok   ' : 'FAIL ') + text); if (!cond) failed++; };
try {
  await sleep(500);
  const page = await chrome.page();
  await page.device({ w: 844, h: 390, dpr: 3, cpu: 1, mobile: true });
  await page.goto(`http://127.0.0.1:${port}/tools/perf/bench.html?q=high&adapt=1`);
  for (let i = 0; i < 400; i++) { await sleep(250); if (await page.evaluate('!!window.bench').catch(() => false)) break; }
  if (!await page.evaluate('!!window.bench').catch(() => false)) throw new Error('the page never became ready:\n' + page.log.join('\n'));
  const ev = js => page.evaluate(js);
  await ev(`(async () => { await bench.stand('plaza'); bench.api._freeze(true); })()`);

  // 1. every level, one after another, on the same page
  for (const level of ['low', 'medium', 'high', 'low', 'high']) {
    await ev(`(async () => { bench.api.setQuality('${level}'); await bench.frames(40); })()`);
    const s = await ev(`bench.look()`);
    await page.shot(join(out, `check-switch-${level}.png`));
    console.log('     ' + level + ': ' + JSON.stringify(s));
    ok(s.tier === level && s.glError === 0, `switched to ${level} while running (shadow map ${s.shadow}, buffer ${s.buffer})`);
  }
  ok(await ev(`localStorage.getItem('quality')`) === 'high', 'the choice is kept in localStorage');

  // 2. the cap
  const rate = async () => ev(`(async () => { const a = bench.steps(); const t = performance.now(); await new Promise(r => setTimeout(r, 2000)); return (bench.steps() - a) / (performance.now() - t) * 1000; })()`);
  const free = await rate(); await ev(`bench.api.setFpsCap(30)`); const capped = await rate(); await ev(`bench.api.setFpsCap(0)`); const after = await rate();
  ok(free > 50 && capped > 27 && capped < 33 && after > 50, `frame cap: ${free.toFixed(1)} fps free, ${capped.toFixed(1)} capped at 30, ${after.toFixed(1)} after taking it off`);

  // 3. context loss
  await ev(`(async () => { bench.api.setQuality('auto'); bench.api._freeze(true); await bench.frames(30); })()`);
  const before = await ev(`bench.look()`);
  await page.shot(join(out, 'check-context-0-before.png'));
  await ev(`(async () => { window.__lose = bench.gl.getExtension('WEBGL_lose_context'); __lose.loseContext(); await new Promise(r => setTimeout(r, 600)); })()`);
  const during = await ev(`({ lost: !!G.gfxLost, t: G.t })`); await sleep(400);
  const held = await ev(`G.t`);
  await page.shot(join(out, 'check-context-1-lost.png'));
  await ev(`(async () => { __lose.restoreContext(); for (let i = 0; i < 100 && G.gfxLost; i++) await new Promise(r => setTimeout(r, 100)); await bench.frames(60); })()`);
  const back = await ev(`bench.look()`);
  await page.shot(join(out, 'check-context-2-restored.png'));
  ok(during.lost && held === during.t, 'context lost: the game holds still and says so');
  await sleep(300); const errAfter = await ev(`(bench.look(), bench.look().glError)`);
  ok(!back.lost && errAfter === 0 && back.env, `context restored: drawing again, sky light rebuilt, level ${before.tier} -> ${back.tier}`);

  // 4. Auto under load
  await ev(`(async () => { bench.api.setQuality('auto'); bench.api._freeze(false); await bench.frames(10); })()`);
  const start = await ev(`bench.api._state()`);
  await page.send('Emulation.setCPUThrottlingRate', { rate: 12 });
  const trail = [];
  for (let i = 0; i < 16; i++) { await sleep(1000); const s = await ev(`bench.api._state()`); trail.push(`${s.tier} ${s.scale}${s.target === 30 ? ' @30' : ''}`); }
  const loaded = await ev(`bench.api._state()`);
  await page.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  for (let i = 0; i < 45; i++) { await sleep(1000); const s = await ev(`bench.api._state()`); trail.push(`${s.tier} ${s.scale}${s.target === 30 ? ' @30' : ''}`); if (arg('trace')) console.log('      ', i, JSON.stringify(s.window)); }
  const eased = await ev(`bench.api._state()`);
  console.log('     ' + trail.filter((t, i) => t !== trail[i - 1]).join(' -> '));
  const rank = s => ['low', 'medium', 'high'].indexOf(s.tier) * 10 + s.scale + (s.target === 60 ? 100 : 0);
  ok(rank(loaded) < rank(start), `under load Auto stepped down: ${JSON.stringify(start)} -> ${JSON.stringify(loaded)}`);
  ok(rank(eased) > rank(loaded), `with the load gone it stepped back up: ${JSON.stringify(eased)}`);
  const flips = trail.filter((t, i) => i && t !== trail[i - 1]).length;
  ok(flips <= 14, `it settled rather than see-sawing (${flips} changes in ${trail.length} s)`);
  const errs = [...new Set(page.log)].filter(l => !/favicon|\/mind|\/hall|context lost|CONTEXT_LOST|Context Lost/i.test(l));
  ok(errs.length === 0, 'no errors or warnings from the page' + (errs.length ? ':\n  ' + errs.join('\n  ') : ''));
} finally { chrome.close(); server.kill(); }
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

// How long the game takes to start, and where the time goes. Runs the real page in a private headless Chrome.
//   node tools/perf/load.mjs [--profile phone-land] [--q low] [--port 5184] [--shot name]
// Prints the time to the first picture, and the long stretches of work on the main thread (the page cannot answer during those).
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const port = +arg('port', 5184), prof = arg('profile', 'phone-land'), q = arg('q', '');
const PROFILES = { desktop: { w: 1440, h: 900, dpr: 2, cpu: 1 }, 'phone-land': { w: 844, h: 390, dpr: 3, cpu: 4, mobile: true }, phone: { w: 390, h: 844, dpr: 3, cpu: 4, mobile: true } };
const server = spawn('python3', [join(root, '../../serve3.py'), root, String(port), join(root, 'out')], { stdio: 'inherit' });
const chrome = await launch({ port: port + 4000 });
try {
  await new Promise(r => setTimeout(r, 500));
  const page = await chrome.page();
  await page.device(PROFILES[prof]);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `${q ? `try { localStorage.setItem('quality', '${q}'); } catch (e) {}` : ''}
    window.__long = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
    window.__bar = []; new MutationObserver(() => { const b = document.querySelector('#boot'); if (b) __bar.push([Math.round(performance.now()), b.lastChild.textContent, b.children[1].firstChild.style.transform]); }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });` });
  await page.goto(`http://127.0.0.1:${port}/index.html`);
  let t = null;
  for (let i = 0; i < 300 && !t; i++) { await new Promise(r => setTimeout(r, 200)); t = await page.evaluate('window.G && G.is3d ? Math.round(performance.now()) : null').catch(() => null); if (i === 12 && arg('shot')) await page.shot(join(root, 'out', arg('shot') + '.png')); }
  await new Promise(r => setTimeout(r, 1500));
  const r = await page.evaluate(`({ long: __long, bar: __bar.filter((b, i, a) => !i || b[1] !== a[i - 1][1]).slice(0, 12), steps: __bar.length, bytes: Math.round(performance.getEntriesByType('resource').reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0) / 1048576 * 10) / 10, files: performance.getEntriesByType('resource').length, bootGone: !document.querySelector('#boot') })`);
  console.log(`${prof}${q ? ' / ' + q : ''}: first picture after ${t} ms; ${r.files} files, ${r.bytes} MB`);
  console.log('long tasks [start, ms]:', JSON.stringify(r.long.filter(l => l[1] > 120)));
  console.log('loading bar:', r.steps, 'updates;', JSON.stringify(r.bar), 'removed:', r.bootGone);
  if (page.log.length) console.log([...new Set(page.log)].filter(l => !/favicon|mind|hall/.test(l)).join('\n'));
} finally { chrome.close(); server.kill(); }
process.exit(0);

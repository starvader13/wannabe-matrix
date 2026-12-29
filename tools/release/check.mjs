// Plays the built release in a private headless Chrome, served the way Vercel would serve it (vercel.json's headers,
// CSP included), on a desktop and on a phone held sideways.
//   node tools/release/build.mjs && node tools/release/check.mjs [--port 0]
// It plays /Users/starvader/Developer/matrix-game-sprint/release (tools/release/guard.mjs), the one folder the build writes.
// Fails on: any request that is not answered 200 from the release folder, any request off the page's own origin
// (localhost servers, /mind, /hall), a CSP refusal, an uncaught error, window.G or ?skipintro working, the game not
// starting from the title, or Iris not moving under the keys. No network beyond the local server it starts and stops.
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { launch } from '../perf/cdp.mjs';
import { RELEASE, releaseDir } from './guard.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const dir = releaseDir(arg('dir', RELEASE));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rules = JSON.parse(readFileSync(join(dir, 'vercel.json'), 'utf8')).headers.map(h => ({ re: new RegExp('^' + h.source + '$'), headers: h.headers }));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

const served = [];
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = normalize(join(dir, path === '/' ? 'index.html' : path));
  const ok = file.startsWith(dir + sep) && !path.split('/').some(p => p.startsWith('.')) && existsSync(file) && statSync(file).isFile() && !file.endsWith('vercel.json');
  served.push({ path, status: ok ? 200 : 404 });
  if (!ok) { res.writeHead(404); res.end('not found'); return; }
  const headers = { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' };
  for (const r of rules) if (r.re.test(path === '/' ? '/index.html' : path)) for (const h of r.headers) headers[h.key] = h.value;
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(+arg('port', 0), '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const chrome = await launch({ port: 9400 + Math.floor(Math.random() * 400) });
const fail = [];
const problem = m => { fail.push(m); console.error('FAIL ' + m); };

async function play(name, device, { start = true, query = '' } = {}) {
  const page = await chrome.page();
  const asked = [], refused = [];
  await page.send('Network.enable');
  await page.send('Network.setCacheDisabled', { cacheDisabled: true });
  page.on('Network.requestWillBeSent', p => asked.push(p.request.url));
  page.on('Network.loadingFailed', p => { if (!/ERR_ABORTED/.test(p.errorText)) refused.push(p.errorText + ' ' + p.requestId); });
  page.on('Log.entryAdded', p => { if (/Content Security Policy|Refused to/i.test(p.entry.text)) refused.push('CSP: ' + p.entry.text.slice(0, 200)); });
  await page.device(device);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); window.__csp = []; addEventListener('securitypolicyviolation', e => __csp.push(e.violatedDirective + ' ' + e.blockedURI));` });
  const from = served.length;
  await page.goto(`${origin}/index.html${query}`);
  let booted = false;
  for (let i = 0; i < 300 && !booted; i++) { await sleep(200); booted = await page.evaluate(`!document.querySelector('#boot') && document.getElementById('gl').style.display === 'block'`).catch(() => false); }
  if (!booted) problem(`${name}: the 3D view never finished loading`);
  const G = `(await import('${origin}/src/state.js')).G`;
  const r = { name, booted };
  r.exposed = await page.evaluate(`typeof window.G`);
  if (r.exposed !== 'undefined') problem(`${name}: window.G is exposed in the release`);
  r.prod = await page.evaluate(`import('${origin}/src/env.js').then(m => m.PROD)`);
  if (r.prod !== true) problem(`${name}: PROD is not on`);
  r.startedBeforeKey = await page.evaluate(`(async () => ${G}.started)()`);
  if (r.startedBeforeKey) problem(`${name}: the game started without the title (?skipintro or similar)`);
  if (start && booted) {
    const key = async (type, code, keyName, vk) => page.send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: vk });
    // The opening (src/intro.js) plays first on a first visit in a browser that is not marked headless (the phone's UA):
    // Esc skips it, and nothing of it may stay.
    r.intro = await page.evaluate(`(async () => !!${G}.intro)()`);
    if (r.intro) {
      await key('keyDown', 'Escape', 'Escape', 27); await sleep(80); await key('keyUp', 'Escape', 'Escape', 27);
      await sleep(600);
      if (await page.evaluate(`(async () => !!${G}.intro)()`)) problem(`${name}: Esc did not skip the opening`);
      if (await page.evaluate(`(async () => ${G}.started)()`)) problem(`${name}: skipping the opening started the game`);
    }
    // The title takes two Enters: past the log-in, then "Teach me as I go".
    for (let i = 0; i < 4 && !r.started; i++) {
      await key('keyDown', 'Enter', 'Enter', 13); await sleep(80); await key('keyUp', 'Enter', 'Enter', 13);
      await sleep(900);
      r.started = await page.evaluate(`(async () => ${G}.started)()`);
    }
    await sleep(1000);
    if (!r.started) problem(`${name}: Enter on the title did not start the game`);
    const at = await page.evaluate(`(async () => { const p = ${G}.player; return [p.x, p.y]; })()`);
    for (const [code, k, vk] of [['KeyW', 'w', 87], ['KeyD', 'd', 68]]) { await key('keyDown', code, k, vk); await sleep(1500); await key('keyUp', code, k, vk); }
    await sleep(500);
    const now = await page.evaluate(`(async () => { const p = ${G}.player; return [p.x, p.y]; })()`);
    r.moved = Math.round(Math.hypot(now[0] - at[0], now[1] - at[1]));
    // (A lesson may hold her still at first; moving at all is the check, not how far.)
    if (!(r.moved > 0) && !(await page.evaluate(`(async () => !!(${G}.dialog || ${G}.help || ${G}.lesson))()`))) problem(`${name}: Iris did not move under W and D`);
    await sleep(3000);
  }
  r.csp = await page.evaluate('__csp');
  for (const c of r.csp) problem(`${name}: CSP violation ${c}`);
  for (const f of refused) problem(`${name}: ${f}`);
  const errs = page.log.filter(l => !/favicon/.test(l));
  for (const e of errs) if (/^uncaught|^error|^log/.test(e)) problem(`${name}: ${e}`);
  const off = asked.filter(u => !u.startsWith(origin + '/') && !u.startsWith('data:') && !u.startsWith('blob:'));
  for (const u of off) problem(`${name}: request off the page's origin: ${u}`);
  for (const u of asked.filter(u => /\/(mind|hall)(\?|$)/.test(u))) problem(`${name}: asked the dev server: ${u}`);
  const mine = served.slice(from);
  for (const s of mine.filter(s => s.status !== 200)) problem(`${name}: 404 ${s.path}`);
  r.requests = mine.length; r.lite = mine.filter(s => s.path.startsWith('/assets-lite/')).length; r.full = mine.filter(s => s.path.startsWith('/assets/')).length;
  r.warnings = errs.filter(e => /^warning/.test(e)).slice(0, 5);
  console.log(JSON.stringify(r));
  page.close();
  return mine;
}

let all = [];
try {
  all = all.concat(await play('desktop', { w: 1440, h: 900, dpr: 1, cpu: 1 }));
  all = all.concat(await play('phone-land', { w: 844, h: 390, dpr: 2, cpu: 1, mobile: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }));
  all = all.concat(await play('skipintro', { w: 1280, h: 800, dpr: 1, cpu: 1 }, { start: false, query: '?skipintro' }));
  // The icons the manifest and the page name, asked as a phone's home screen or a browser tab would ask them.
  const icons = [...JSON.parse(readFileSync(join(dir, 'manifest.webmanifest'), 'utf8')).icons.map(i => i.src),
    ...[...readFileSync(join(dir, 'index.html'), 'utf8').matchAll(/<link[^>]*\brel="(?:icon|apple-touch-icon)"[^>]*\bhref="([^"]+)"/g)].map(m => m[1])];
  for (const src of new Set(icons)) {
    const res = await fetch(`${origin}/${src}`);
    if (res.status !== 200 || !/^image\//.test(res.headers.get('content-type') || '')) problem(`icon ${src}: ${res.status} ${res.headers.get('content-type')}`);
  }
  console.log(`icons: ${new Set(icons).size} answered`);
} finally { chrome.close(); server.close(); }
const paths = [...new Set(all.map(s => s.path))].sort();
console.log(`${paths.length} distinct paths requested, ${paths.filter(p => /^\/assets/.test(p)).length} of them assets`);
if (arg('list')) console.log(paths.join('\n'));
if (fail.length) { console.error(`\n${fail.length} problem(s)`); process.exit(1); }
console.log('release check passed');
process.exit(0);

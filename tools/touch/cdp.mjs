// A phone, pretended: a separate headless Chrome (its own profile, never the owner's browser) driven over the
// DevTools protocol, with a phone's screen, a coarse pointer and real touch events. No dependencies.
// Serve the game muted first (tools/serve3.py); pass that address here.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function phone({ url, out, port = 9333, profile, width = 844, height = 390, scale = 2 }) {
  mkdirSync(out, { recursive: true });
  rmSync(profile, { recursive: true, force: true });
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
    '--mute-audio', '--hide-scrollbars', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=' + width + ',' + height, 'about:blank'], { stdio: 'ignore' });
  let info;
  for (let i = 0; i < 60 && !info; i++) { await sleep(250); try { info = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(t => t.type === 'page'); } catch (e) { /* not up yet */ } }
  if (!info) { chrome.kill(); throw new Error('Chrome did not start'); }
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let seq = 0; const waiting = new Map(), log = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) { const [ok, no] = waiting.get(d.id); waiting.delete(d.id); d.error ? no(new Error(d.error.message)) : ok(d.result); }
    else if (d.method === 'Runtime.consoleAPICalled' && (d.params.type === 'error' || d.params.type === 'warning')) log.push(d.params.type + ': ' + d.params.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 600));
    else if (d.method === 'Runtime.exceptionThrown') log.push('uncaught: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 600));
  };
  const send = (method, params = {}) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  const size = async (w, h) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: true, screenOrientation: { type: w > h ? 'landscapePrimary' : 'portraitPrimary', angle: w > h ? 90 : 0 } });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  };
  await size(width, height);
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', platform: 'iPhone' });
  await send('Page.navigate', { url });

  // Run a piece of JavaScript in the page and give back what it returns (awaited).
  const run = async (fn, ...args) => {
    const r = await send('Runtime.evaluate', { expression: '(' + fn + ')(' + args.map(a => JSON.stringify(a)).join(',') + ')', awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const frames = n => run(n => new Promise(done => { const f = () => --n > 0 ? requestAnimationFrame(f) : done(1); requestAnimationFrame(f); }), n);
  const fingers = new Map();
  const list = () => [...fingers].map(([id, p]) => ({ id, x: p.x, y: p.y, radiusX: 8, radiusY: 8, force: 1 }));
  const touch = {
    async down(id, x, y) { fingers.set(id, { x, y }); await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: list() }); },
    async move(id, x, y, steps = 6) {
      const p = fingers.get(id), x0 = p.x, y0 = p.y;
      for (let i = 1; i <= steps; i++) { p.x = x0 + (x - x0) * i / steps; p.y = y0 + (y - y0) * i / steps; await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: list() }); await frames(1); }
    },
    async up(id) { fingers.delete(id); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: list() }); },
    async tap(x, y, hold = 3) { await touch.down(9, x, y); await frames(hold); await touch.up(9); await frames(3); },
  };
  const shot = async name => {
    await frames(2);
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(out + '/' + name + '.png', Buffer.from(r.data, 'base64'));
  };
  const close = async () => { try { await send('Browser.close'); } catch (e) { /* gone */ } ws.close(); chrome.kill(); };
  return { send, run, frames, touch, shot, size, log, close, sleep };
}

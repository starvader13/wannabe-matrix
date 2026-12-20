// A small driver for a private, headless Chrome over its debugging socket. No dependencies: Node's own WebSocket.
// It never touches the owner's browser: its own profile folder, its own port, and it is killed when done.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function launch({ port = 9333, uncapped = false, flags = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'bt-perf-'));
  const args = ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
    '--mute-audio', '--hide-scrollbars', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--window-size=1440,900',
    ...(uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), ...flags, 'about:blank'];
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let info = null;
  for (let i = 0; i < 80 && !info; i++) { await sleep(150); info = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => null); }
  if (!info) { proc.kill(); throw new Error('Chrome did not start'); }
  const close = () => { try { proc.kill('SIGKILL'); } catch (e) {} try { rmSync(dir, { recursive: true, force: true }); } catch (e) {} };
  return { port, proc, close, page: () => openPage(port) };
}

// One tab. send(method, params) -> result; on(event, fn); evaluate(js) awaits promises and returns the value.
async function openPage(port) {
  const t = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then(r => r.json());
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(), subs = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
    else for (const f of subs.get(m.method) || []) f(m.params);
  };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  const on = (ev, f) => { if (!subs.has(ev)) subs.set(ev, []); subs.get(ev).push(f); };
  const log = [];
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  on('Runtime.consoleAPICalled', p => { if (p.type === 'error' || p.type === 'warning') log.push(p.type + ': ' + p.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 600)); });
  on('Runtime.exceptionThrown', p => log.push('uncaught: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text).slice(0, 600)));
  on('Log.entryAdded', p => { if (p.entry.level === 'error') log.push('log: ' + p.entry.text.slice(0, 300) + ' ' + (p.entry.url || '')); });
  const evaluate = async (expression, timeout = 180000) => {
    const r = await Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), sleep(timeout).then(() => { throw new Error('evaluate timed out: ' + expression.slice(0, 80)); })]);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    send, on, evaluate, log,
    // A phone or a desktop: viewport in CSS pixels, device pixel ratio, touch, and how many times slower the CPU runs.
    async device({ w, h, dpr = 1, mobile = false, cpu = 1, ua }) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile, screenWidth: w, screenHeight: h });
      await send('Emulation.setTouchEmulationEnabled', mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
      if (ua) await send('Emulation.setUserAgentOverride', { userAgent: ua, platform: mobile ? 'iPhone' : 'MacIntel' });
      await send('Emulation.setCPUThrottlingRate', { rate: cpu });
    },
    async goto(url) { await send('Page.navigate', { url }); },
    async shot(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      (await import('node:fs')).writeFileSync(file, Buffer.from(data, 'base64'));
    },
    close: () => ws.close(),
  };
}

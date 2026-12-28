import { launch } from '/Users/starvader/Developer/matrix-game-sprint/run9/lIcon/tools/perf/cdp.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
const D = '/Users/starvader/Developer/matrix-game-sprint/run9/lIcon/icons/';
const jobs = JSON.parse(process.argv[2]); // [[svg, size, outPath]]
const chrome = await launch({ port: 9800 + Math.floor(Math.random() * 100) });
try {
  const page = await chrome.page();
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const [svg, n, out] of jobs) {
    await page.device({ w: n, h: n, dpr: 1 });
    const src = 'data:image/svg+xml;base64,' + readFileSync(D + svg).toString('base64');
    const html = `<html><body style="margin:0;background:transparent"><img id=i src="${src}" width=${n} height=${n} style="display:block"></body></html>`;
    await page.goto('data:text/html;base64,' + Buffer.from(html).toString('base64'));
    for (let k = 0; k < 50 && !(await page.evaluate('!!document.getElementById("i")').catch(() => false)); k++) await new Promise(r => setTimeout(r, 50));
    await page.evaluate(`new Promise(r => { const i = document.getElementById('i'); i.complete ? r() : i.onload = r; })`);
    await new Promise(r => setTimeout(r, 150));
    const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: n, height: n, scale: 1 } });
    writeFileSync(out, Buffer.from(data, 'base64'));
  }
  page.close();
} finally { chrome.close(); }
process.exit(0);

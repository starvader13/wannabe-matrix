// Benchmark the game in a private headless Chrome, as a desktop and as an emulated mid-range phone.
//   node tools/perf/bench.mjs [--label before] [--levels none|low,medium,high,auto] [--profiles desktop,phone,phone-land]
//                             [--scenes door,plaza,avenue,crowd] [--shots] [--port 5183]
// Writes out/bench-<label>.json and .md, and with --shots out/<label>-<profile>-<level>-<scene>.png.
// Frame rate is uncapped (no vsync) so the gap between frames is the real cost of a frame, not the display's 60 Hz.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(root, 'out');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]?.startsWith('--') || process.argv[i + 1] === undefined ? true : process.argv[i + 1]; };
const label = arg('label', 'run'), port = +arg('port', 5183), shots = !!arg('shots', false), capped = !!arg('capped', false);
const levels = String(arg('levels', 'none')).split(','), scenes = String(arg('scenes', 'door,plaza,avenue,crowd,hall')).split(',');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
export const PROFILES = {
  desktop: { w: 1440, h: 900, dpr: 2, cpu: 1 },
  // A mid-range phone held upright and on its side: a 390x844 screen at 3 device pixels each, the CPU slowed four times.
  phone: { w: 390, h: 844, dpr: 3, cpu: 4, mobile: true, ua: IPHONE },
  'phone-land': { w: 844, h: 390, dpr: 3, cpu: 4, mobile: true, ua: IPHONE },
};
const profiles = String(arg('profiles', 'desktop,phone-land')).split(',');
mkdirSync(out, { recursive: true });

const server = spawn('python3', [process.env.SERVE || join(root, '../../serve3.py'), root, String(port), out], { stdio: 'inherit' });
const chrome = await launch({ port: port + 4000, uncapped: !capped });
const rows = [], meta = {};
try {
  await new Promise(r => setTimeout(r, 600));
  for (const prof of profiles) for (const level of levels) {
    const page = await chrome.page();
    await page.device(PROFILES[prof]);
    await page.goto(`http://127.0.0.1:${port}/tools/perf/bench.html${level === 'none' ? '' : '?q=' + level}`);
    for (let i = 0; i < 400; i++) { await new Promise(r => setTimeout(r, 250)); if (await page.evaluate('!!window.bench').catch(() => false)) break; if (i === 399) throw new Error('bench page never became ready: ' + page.log.join('\n')); }
    const head = await page.evaluate('({ loadMs: bench.loadMs, renderer: bench.renderer, timerQuery: bench.timerQuery, quality: bench.quality() })');
    meta[prof + '/' + level] = head;
    console.log(`\n== ${prof} / ${level}: loaded in ${head.loadMs} ms, ${head.renderer}`);
    for (const scene of scenes) {
      const r = await page.evaluate(`bench.run(${JSON.stringify(scene)}, 180, false)`);
      if (shots) await page.shot(join(out, `${label}-${prof}-${level}-${scene}.png`));
      rows.push({ profile: prof, level, ...r });
      if (arg('detail', false)) console.log('  shadow: ' + r.top.shadow.join(' | ') + '\n  main:   ' + r.top.main.join(' | ') + '\n  textures (' + r.mem.textureCount + '): ' + r.mem.bigTextures.join(' | '));
      console.log(`${scene.padEnd(8)} ${String(r.fps).padStart(6)} fps  gap ${r.gapMs} (p95 ${r.gapP95})  js ${r.jsMs} = draw ${r.drawMs} + logic ${r.logicMs}  gpu ${r.gpuMs ?? '-'}  calls ${r.calls} (shadow ${r.shadowCalls})  tris ${r.tris} (shadow ${r.shadowTris})  mem ${r.mem.totalMB} MB  ${r.mem.buffer} ${r.state ? JSON.stringify(r.state) : ''}`);
    }
    const turn = await page.evaluate(`bench.run('plaza', 240, true)`);
    rows.push({ profile: prof, level, ...turn });
    console.log(`turning  ${String(turn.fps).padStart(6)} fps  gap ${turn.gapMs} (p95 ${turn.gapP95}, max ${turn.gapMax})  js ${turn.jsMs}  calls ${turn.calls} (max ${turn.callsMax})  tris ${turn.tris}`);
    if (page.log.length) console.log('page messages:\n  ' + [...new Set(page.log)].slice(0, 12).join('\n  '));
    meta[prof + '/' + level].log = [...new Set(page.log)];
    page.close();
  }
} finally { chrome.close(); server.kill(); }

// The tables.
const md = [`# Benchmark: ${label}`, '', `Headless Chrome, ${capped ? 'vsync on' : 'frame rate uncapped'}. Phone profiles: 390x844 CSS px at DPR 3, CPU throttled 4x. GPU is this machine's (${Object.values(meta)[0]?.renderer}).`, ''];
for (const prof of profiles) {
  md.push(`## ${prof}`, '', '| level | scene | fps | frame ms (p95) | JS ms | of which draw | logic | GPU ms | draw calls | shadow calls | triangles | buffer | shadow map | GPU mem MB (tex/shadow/fb) | programs | skinned |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows.filter(r => r.profile === prof)) md.push(`| ${r.level}${r.quality && r.quality !== r.level && r.level !== 'none' ? ' (' + r.quality + ')' : ''} | ${r.scene} | ${r.fps} | ${r.gapMs} (${r.gapP95}) | ${r.jsMs} | ${r.drawMs} | ${r.logicMs} | ${r.gpuMs ?? 'n/a'} | ${r.calls} | ${r.shadowCalls} | ${(r.tris / 1000).toFixed(0)}k | ${r.mem.buffer}${r.mem.msaa ? ' x' + r.mem.msaa : ''} | ${r.mem.shadowMap} | ${r.mem.totalMB} (${r.mem.texturesMB}/${r.mem.shadowMB}/${r.mem.framebufferMB}) | ${r.mem.programs} | ${r.mem.skinned} |`);
  md.push('');
  for (const level of levels) md.push(`- ${level}: loaded in ${meta[prof + '/' + level]?.loadMs} ms`);
  md.push('');
}
writeFileSync(join(out, `bench-${label}.json`), JSON.stringify({ meta, rows }, null, 1));
writeFileSync(join(out, `bench-${label}.md`), md.join('\n'));
console.log(`\nwrote out/bench-${label}.md`);
process.exit(0);

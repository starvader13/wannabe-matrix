// Headless look at the climax's large subtitles and the gap's gold outlines, at 1280x720 (a desktop: no touch) and
// 844x390 (a phone with safe areas). Not part of the test suite. Serve muted first (tools/serve3.py), then:
//   node tools/touch/scenes2.mjs http://127.0.0.1:5186 <out folder>
import { phone } from './cdp.mjs';
const [base, out] = process.argv.slice(2);
for (const [w, h, desk] of [[1280, 720, true], [844, 390, false]]) {
  const tag = w + 'x' + h;
  const ph = await phone({ url: base + '/index.html?mind=off' + (desk ? '' : '&safe=47,47,21'), out, port: 9346, profile: (process.env.TMPDIR || '/tmp') + '/bt-scenes2-' + tag, width: w, height: h, scale: 1 });
  const { run, frames, shot, send } = ph;
  try {
    if (desk) {                                  // a desktop: no touch, a desktop browser, and the page loaded again
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', platform: 'MacIntel' });
      await send('Page.navigate', { url: base + '/index.html?mind=off' });
    }
    for (let i = 0; i < 120; i++) { await ph.sleep(300); try { if (await run(() => !!(window.G && G.is3d))) break; } catch (e) { /* loading */ } }
    await run(async () => { window.M = {}; for (const m of ['input', 'agents', 'state', 'render3d']) M[m] = await import('/src/' + m + '.js'); localStorage.clear(); return 1; });
    await run(() => { M.input.pressed.add('Enter'); }); await frames(2); await run(() => { M.input.pressed.add('Enter'); }); await frames(60);      // log in; Teach me as I go
    await run(() => { G.dialog = null; G.over = null; G.help = false; });
    await frames(30);
    console.log(tag, 'device', await run(() => M.input.device.kind));
    await run(() => {
      G.dialog = null; G.over = null; const p = G.player;
      G.stage = 5; G.arc.keeper = 1; G.rank = 5; G.story ??= {}; G.unlocked = true; p.focus = 100;
      const K = M.agents.spawnKeeper(); K.spawnT = 0; K.hp = K.maxHp * 0.2; p.x = K.x + 26; p.y = K.y; p.hp = p.maxHp;
    });
    let held = false;
    for (let i = 0; i < 80 && !held; i++) { await frames(10); held = await run(() => { G.dialog = null; const p = G.player, K = G.registrar; if (K && Math.hypot(p.x - K.x, p.y - K.y) > 40) { p.x = K.x + 26; p.y = K.y; } p.hp = p.maxHp; return !!(G.filing && G.filing.phase === 'held'); }); }
    console.log(tag, 'held', held, await run(() => G.registrar && G.registrar.name));
    const at = async (secs, name) => { for (let i = 0; i < 200; i++) { if (await run(s => G.filing && G.filing.t >= s, secs)) break; await frames(4); } await shot(tag + '_' + name); console.log(tag, name, JSON.stringify(await run(() => G.voice && { who: G.voice.who, text: G.voice.text, cine: G.voice.cine }))); };
    await at(1.6, 'filing_lethe');
    await at(4.4, 'filing_adrian');
    await at(9.6, 'filing_charon');
    await at(13.4, 'filing_cue');
    await run(() => { M.input.pressed.add('KeyQ'); }); await frames(2); await run(() => { M.input.pressed.add('KeyQ'); });
    for (let i = 0; i < 100; i++) { if (await run(() => G.filing && G.filing.phase === 'gap' && G.filing.t > 1.2)) break; await frames(3); }
    await shot(tag + '_gap_view');
    console.log(tag, 'gap', JSON.stringify(await run(() => ({ phase: G.filing && G.filing.phase, seeing: G.seeing, rules: M.render3d.rulesInfo(), voice: G.voice && G.voice.text }))));
    for (let i = 0; i < 100; i++) { if (await run(() => !G.filing || G.filing.t > 3.4)) break; await frames(3); }
    await shot(tag + '_gap_words');
    console.log(tag, 'words', JSON.stringify(await run(() => G.voice && G.voice.text)));
    console.log(tag, 'log', JSON.stringify(ph.log.filter(l => /error|uncaught/i.test(l)).slice(0, 5)));
  } catch (e) { console.log(tag, 'ERR', e.message); }
  await ph.close();
}

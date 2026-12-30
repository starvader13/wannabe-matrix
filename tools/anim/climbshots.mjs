// Frame strips of Iris's wall moves in a real headless Chrome, on a stepped clock so every frame is the same
// distance apart (1/60 s of game time). Not part of the test suite. Serve muted first (tools/serve3.py), then:
//   node tools/anim/climbshots.mjs http://127.0.0.1:5193 <out folder> [1280x720|844x390] [climb,climbbt,wall,drop]
// Writes <scene>_<nn>.png per captured frame, and <scene>.json with what the game said at each.
import { phone } from '../touch/cdp.mjs';
const [base, out, size = '1280x720', only = 'climb,climbbt,wall,wallbt,drop', view = 'default'] = process.argv.slice(2);
// view: default (the game's own camera), or side (a closer three-quarter view of the wall, for looking at the body)
const [w, h] = size.split('x').map(Number), desk = w >= 1000;
const ph = await phone({ url: 'about:blank', out, port: 9354, profile: (process.env.TMPDIR || '/tmp') + '/bt-climb-' + size, width: w, height: h, scale: 1 });
const { run, send } = ph;
// The page's own frames are held by the stepped clock, so take the picture straight away.
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(out + '/' + name + '.png', Buffer.from(r.data, 'base64')); };
// The game's clock, held by hand: requestAnimationFrame waits for step(), and performance.now reads the stepped time.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const rn = performance.now.bind(performance), rr = requestAnimationFrame.bind(window);
  let manual = false, t = 0, q = [];
  performance.now = () => manual ? t : rn();
  window.requestAnimationFrame = f => manual ? (q.push(f), q.length) : rr(f);
  window.__clock = { on() { if (!manual) { t = rn(); manual = true; } }, step(ms) { t += ms; const k = q; q = []; for (const f of k) f(t); } };
})();` });
if (desk) {
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', platform: 'MacIntel' });
}
await send('Page.navigate', { url: base + '/index.html?mind=off' + (desk ? '' : '&safe=47,47,21') });
for (let i = 0; i < 160; i++) { await ph.sleep(300); try { if (await run(() => !!(window.G && G.is3d && window.__clock))) break; } catch (e) { /* loading */ } }
await run(async () => { window.M = {}; for (const m of ['input', 'agents', 'state', 'render3d', 'world', 'things', 'player']) M[m] = await import('/src/' + m + '.js'); localStorage.clear(); return 1; });
await run(() => { M.input.pressed.add('Enter'); }); await run(() => { M.input.pressed.add('Enter'); });      // log in; Teach me as I go
await ph.sleep(2500);
await run(() => { __clock.on(); });
const step = (n = 1) => run(n => { for (let i = 0; i < n; i++) { G.dialog = null; G.help = false; if (window.__move != null) G.moveYaw = __move; if (window.__view) Object.assign(M.render3d._debug.cam, __view); __clock.step(1000 / 60 + .01); } return 1; }, n);
await step(30);
// Let the opening lines go by, so captions are not over her feet.
await step(600);
const EVERY = +(process.env.EVERY || 3);

// Somewhere to climb: the middle of a south face with open pavement in front, nothing in the way, a building of
// the given storeys, and the camera behind her looking at it.
async function stand(tall, back = 70) {
  return run((tall, back, view) => {
    const { T, BUILD, tileAt, walkable, roomAt, buildings } = M.world, p = G.player;
    const free = (x, y) => walkable(Math.floor(x / T), Math.floor(y / T)) && roomAt(x, y, 9) && !M.things.thingAt(x, y, 9);
    let pick = null;
    for (const b of buildings) {
      if (pick || b.type === 'cafe' || (tall ? b.roofHeight < 9 : b.roofHeight > 7.5)) continue;
      // Each face: the outward direction, and points along it at tile centres.
      for (const [nx, ny] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        if (pick) break;
        const n = nx ? b.ph / T : b.pw / T;
        for (let i = 1; i < n - 1 && !pick; i++) {
          const fx = nx > 0 ? b.x + b.pw : nx < 0 ? b.x : b.x + (i + .5) * T, fy = ny > 0 ? b.y + b.ph : ny < 0 ? b.y : b.y + (i + .5) * T;
          let ok = tileAt(Math.floor((fx - nx * 4) / T), Math.floor((fy - ny * 4) / T)) === BUILD;
          for (let d = 10; ok && d < back + 30; d += 6) for (const o of [-10, 0, 10]) ok &&= free(fx + nx * d + ny * o, fy + ny * d + nx * o);
          // No tree between her and the camera.
          for (let d = 0; ok && d < back + 200; d += 16) for (const o of [-40, 0, 40]) ok &&= M.world.tileAt(Math.floor((fx + nx * d + ny * o) / T), Math.floor((fy + ny * d + nx * o) / T)) !== M.world.TREE;
          if (ok) pick = { b, fx, fy, nx, ny };
        }
      }
    }
    if (!pick) return null;
    const { b, fx, fy, nx, ny } = pick, yaw = Math.atan2(-ny, -nx);
    G.dialog = null; G.over = null; G.help = false;
    Object.assign(G, { stage: 5, rank: 5 }); G.story ??= {}; G.unlocked = true;
    G.thought = G.tallyLine = null;          // the opening lines would sit over her feet
    M.player.resetAction(p, true);
    Object.assign(p, { x: fx + nx * back, y: fy + ny * back, facing: yaw, stamina: 100, winded: false, spent: false, focus: 100, hp: p.maxHp, roof: false, gear: 1 });
    M.render3d._debug.cam.yaw = G.moveYaw = window.__move = yaw;
    window.__view = view === 'side' ? { yaw: yaw + 1.05, want: 3.3, pitch: .18 } : view === 'close' ? { yaw: yaw + 1.3, want: 2.5, pitch: .12 } : view === 'profile' ? { yaw: yaw + Math.PI / 2, want: 3, pitch: .06 } : null;
    window.__turn = view === 'close' ? 1.3 : view === 'profile' ? Math.PI / 2 : 1.05;
    for (const u of G.ushers) { u.alive = false; u.leaving = true; }
    window.__face = { nx, ny };
    return { b: { x: b.x, y: b.y, pw: b.pw, ph: b.ph, h: b.roofHeight }, face: [fx, fy, nx, ny] };
  }, tall, back, view);
}
const state = () => run(() => { const p = G.player, A = M.render3d._debug.actors.get(p); return { x: +p.x.toFixed(1), y: +p.y.toFixed(1), roof: p.roof, h: A ? +A.height.toFixed(2) : null, climb: p.climb ? +(p.climb.t / p.climb.total).toFixed(2) : null, wall: p.wallRun ? +(p.wallRun.t / p.wallRun.total).toFixed(2) : null, atk: p.atk.phase === 'idle' ? null : p.atk.kind + ':' + p.atk.phase, drop: p.dropT > 0 ? +p.dropT.toFixed(2) : null, land: p.landing ? (p.landing.big ? 'big' : 'small') : null, slow: G.slow, shade: G.ushers.filter(u => u.alive && !u.leaving).map(u => Math.round(u.hp)).join(), stamina: Math.round(p.stamina), say: G.floaters.filter(f => f.owner === p).map(f => f.text) }; });
const { writeFileSync } = await import('node:fs');
async function strip(name, frames, every, setup) {
  const log = [];
  for (let i = 0; i < frames; i++) {
    if (setup) await setup(i);
    await step(1);
    if (i % every === 0) { await shot(size + (view === 'default' ? '' : '_' + view) + '_' + name + '_' + String(log.length).padStart(EVERY < 3 ? 3 : 2, '0')); log.push(await state()); }
  }
  writeFileSync(out + '/' + size + (view === 'default' ? '' : '_' + view) + '_' + name + '.json', JSON.stringify(log, null, 1));
  console.log(name, log.length, 'frames', JSON.stringify(log.map(l => [l.h, l.roof, l.climb ?? l.wall ?? l.atk ?? l.drop ?? l.land])));
}
const keys = (on, ...k) => run((on, k) => { for (const c of k) on ? M.input.keys.add(c) : M.input.keys.delete(c); }, on, k);

for (const scene of only.split(',')) {
  if (scene === 'climb' || scene === 'climbbt') {
    console.log(scene, JSON.stringify(await stand(scene === 'climbbt', 60)));
    if (scene === 'climbbt') await run(() => { G.player.focusOn = true; });
    await step(20);
    await keys(true, 'KeyW', 'ShiftLeft');
    await strip(scene, scene === 'climbbt' ? 150 : 96, EVERY);
    await keys(false, 'KeyW', 'ShiftLeft');
    await step(30);
  }
  if (scene === 'wall' || scene === 'wallbt') {
    console.log(scene, JSON.stringify(await stand(false, 60)));
    // A Shade a few strides behind her, for the kick to find.
    await run(() => { const p = G.player, u = M.agents.spawnGuard(p, { quiet: true }); u.x = p.x + __face.nx * 25 + __face.ny * 12; u.y = p.y + __face.ny * 25 + __face.nx * 12; u.spawnT = 0; u.hold = 9; u.cool = 9; });
    if (scene === 'wallbt') await run(() => { G.player.focusOn = true; });
    await step(10);
    await keys(true, 'KeyW');
    await step(14);
    await run(() => { M.input.pressed.add('Space'); });
    await strip(scene, 110, EVERY, async i => { if (i === 30) await keys(false, 'KeyW'); });
    await keys(false, 'KeyW');
  }
  if (scene === 'drop') {
    console.log(scene, JSON.stringify(await stand(false, 60)));
    // From the roof: walk off the edge she climbed.
    await run(() => { const p = G.player, { nx, ny } = __face; p.x -= nx * 90; p.y -= ny * 90; p.roof = true; p.facing = Math.atan2(ny, nx); M.render3d._debug.cam.yaw = G.moveYaw = __move = p.facing; if (__view) __view.yaw = p.facing + __turn; });
    await step(40);
    await keys(true, 'KeyW');
    await strip(scene, 90, EVERY, async i => { if (i === 40) await keys(false, 'KeyW'); });
    await keys(false, 'KeyW');
  }
}
console.log('log', JSON.stringify(ph.log.filter(l => /error|uncaught/i.test(l)).slice(0, 5)));
await ph.close();

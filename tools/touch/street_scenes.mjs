// Headless look at the living street (src/street.js), at 1280x720 (a desktop) and 844x390 (a phone with safe areas):
// the café serving its queue, office workers passing forms, the sisters leaving together, someone filming a fight while
// others run, Lethe turning the crowd, and a stand-in after a partner was freed. Not part of the test suite.
//   node tools/touch/street_scenes.mjs http://127.0.0.1:5192 <out folder> [scene,scene...]
import { phone } from './cdp.mjs';
const [base, out, only] = process.argv.slice(2);
const want = only ? only.split(',') : null;
for (const [w, h, desk] of [[1280, 720, true], [844, 390, false]]) {
  const tag = w + 'x' + h;
  const ph = await phone({ url: base + '/index.html?mind=off' + (desk ? '' : '&safe=47,47,21'), out, port: 9353, profile: (process.env.TMPDIR || '/tmp') + '/bt-street-' + tag, width: w, height: h, scale: 1 });
  const { run, frames, shot, send } = ph;
  try {
    if (desk) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', platform: 'MacIntel' });
      await send('Page.navigate', { url: base + '/index.html?mind=off' });
    }
    for (let i = 0; i < 120; i++) { await ph.sleep(300); try { if (await run(() => !!(window.G && G.is3d))) break; } catch (e) { /* loading */ } }
    await run(async () => {
      window.M = {}; for (const m of ['input', 'agents', 'state', 'render3d', 'street', 'world', 'grip', 'mind/senses', 'mind/schedule', 'combat']) M[m] = await import('/src/' + m + '.js');
      localStorage.clear();
      // Helpers for the scenes, in the page.
      window.H = {
        clock(part) { const S = M['mind/senses'], D = M['mind/schedule'], f = { morning: 0.1, lunch: 0.3, afternoon: 0.55, evening: 0.85 }[part]; S.MIND.now += (D.DAY - ((S.MIND.now + D.CLOCK.off) % D.DAY)) + D.DAY * f; for (const r of G.residents) if (r.mind) r.mind.planDay = -1; },
        who: n => G.residents.find(r => r.name === n && !r.bot),
        put(e, x, y, f) { e.x = x; e.y = y; e.kx = e.ky = 0; e.path = null; if (f !== undefined) e.facing = f; M.world.settle(e); },
        // Iris stands at (x, y), the camera behind her looking along yaw, a little further out than usual.
        iris(x, y, yaw, want = 6.5, pitch = 0.32) { const p = G.player; p.x = x; p.y = y; p.kx = p.ky = 0; p.facing = yaw; p.hp = p.maxHp; const c = M.render3d._debug.cam; c.yaw = yaw; c.want = c.cur = want; c.pitch = pitch; G.cam.x = x - G.view.w / 2; G.cam.y = y - G.view.h / 2; },
        clear(spot, r, keep = []) { const far = M.world.places.home.map(h => h.door).filter(d => Math.hypot(d.x - spot.x, d.y - spot.y) > 600); let i = 0; for (const o of G.residents) { if (keep.includes(o) || o.kin || Math.hypot(o.x - spot.x, o.y - spot.y) > r) continue; const d = far[i++ % far.length]; H.put(o, d.x, d.y); o.act = { type: 'idle', t: 6 }; } },
        quiet() { G.thought = null; G.tallyLine = null; G.dialog = null; G.over = null; G.help = false; G.menu = null; G.heat.clear(); for (const u of G.ushers) u.alive = false; G.feed.length = 0; },
      };
      return 1;
    });
    await run(() => { M.input.pressed.add('Enter'); }); await frames(2); await run(() => { M.input.pressed.add('Enter'); }); await frames(60);      // log in; Teach me as I go
    await run(() => { H.quiet(); });
    await frames(30);
    const scene = async (name, setup, ready, secs = 14, after) => {
      if (want && !want.includes(name)) return;
      await run(setup);
      let ok = false;
      for (let i = 0; i < secs * 6 && !ok; i++) { await frames(10); ok = await run(ready); }
      if (after) await run(after);
      await frames(3);
      await shot(tag + '_' + name);
      console.log(tag, name, ok ? 'ready' : 'NOT READY', JSON.stringify(await run(() => window.__say || null)));
    };

    // 1. The first café at lunch: staff behind the counter serving a queue.
    await scene('cafe', () => {
      H.quiet(); G.stage = 1; H.clock('lunch');
      const c = M.world.places.cafe[0], site = c.site, d = c.door;
      H.clear(d, 500, []);
      const anouk = H.who('Anouk'), greta = H.who('Felix');
      const staff = [anouk, H.who('Nico')].filter(Boolean);
      staff.forEach((a, i) => { const sp = site.spots[i]; if (!sp) return; H.put(a, sp.x, sp.y, sp.f); for (const x of site.spots) if (x.who === a) x.who = null; sp.who = a; a.act = { type: 'work', phase: 'do', t: 30, dur: 7, age: 0, site, spot: sp }; a.tasks = 0; });
      // Five customers for one counter: one served, the rest in line behind (the line holds three).
      const names = ['Seren', 'Amara', 'Ravi', 'Teo', 'Petra'];
      names.forEach((n, i) => { const a = H.who(n); if (!a) return; H.put(a, d.x - 150 + i * 22, d.y + 90 + (i % 2) * 16); a.needs.food = 95; a.money = 12; a.eatCd = 0; a.meal = 0; M.agents.begin(a, 'eat'); });
      const sv = site.serve; H.iris(sv.x - 62, sv.y + 40, -0.62, 2.9, 0.1);
      window.__say = null;
    }, () => { const s = M.world.places.cafe[0].site; window.__say = { c: ['Seren', 'Amara', 'Ravi', 'Teo', 'Petra'].map(n => { const a = H.who(n); return n + ':' + a.act.type + ':' + a.act.phase + ':' + Math.round(a.x) + ',' + Math.round(a.y); }), q: s.queue.map(a => a.name), served: s.queue[0]?.act.served?.name || null, eating: G.residents.filter(r => r.act.type === 'eat' && r.act.phase === 'do').map(r => r.name), cam: window.__cam }; return s.queue.length >= 3 && !!s.queue[0].act.served && s.queue.every((a, i) => Math.hypot(a.x - (i ? s.wait[i - 1] : s.serve).x, a.y - (i ? s.wait[i - 1] : s.serve).y) < 4); }, 25,
    () => {
      // From the side of the line, a little back: the counter at one end, the line running towards the camera.
      const s = M.world.places.cafe[0].site, sv = s.serve, end = s.wait[s.wait.length - 1], dx = end.x - sv.x, dy = end.y - sv.y, L = Math.hypot(dx, dy) || 1;
      const mx0 = (sv.x + end.x) / 2, my0 = (sv.y + end.y) / 2, x = mx0 + 80, y = my0 + 18;
      const mx = (sv.x + end.x) / 2, my = (sv.y + end.y) / 2; H.iris(x, y, Math.atan2(my - y, mx - x), 2.8, 0.36); window.__cam = [x, y, sv.x, sv.y, end.x, end.y, s.wait.map(w => Math.round(w.x) + ',' + Math.round(w.y)).join(' ')].join(' ');
    });

    // 2. An office: four clerks at the front, a form going across.
    await scene('office', () => {
      H.quiet(); H.clock('morning');
      const b = M.world.places.office[0], site = b.site, d = b.door;
      H.clear(d, 400, []);
      ['Petra', 'Odette', 'Ravi', 'Hamid'].forEach((n, i) => { const a = H.who(n), sp = site.spots[i]; if (!a || !sp) return; for (const x of site.spots) if (x.who === a) x.who = null; H.put(a, sp.x, sp.y, sp.f); sp.who = a; a.act = { type: 'work', phase: 'do', t: 7 * (0.5 + i * 0.12), dur: 7, age: 0, site, spot: sp }; a.tasks = 0; });
      const cx = site.spots.reduce((s, x) => s + x.x, 0) / site.spots.length, cy = site.spots.reduce((s, x) => s + x.y, 0) / site.spots.length;
      H.iris(cx + 40, cy + 62, Math.atan2(-62, -40), 2.6, 0.1);
    }, () => G.residents.some(r => r.give && r.give.t > 0.3 && r.give.t < 0.7 && r.give.to && r.act.site && r.act.site.kind === 'office'), 14);

    // 3. The sisters leaving the office together at the end of the day.
    await scene('sisters', () => {
      H.quiet(); H.clock('evening');
      const b = M.world.places.office[0], site = b.site, d = b.door, P = H.who('Petra'), O = H.who('Odette');
      H.clear(d, 500, [P, O]);
      const sp = site.spots[0]; for (const x of site.spots) x.who = null; H.put(O, sp.x, sp.y, sp.f); sp.who = O; O.act = { type: 'work', phase: 'do', t: 2, dur: 7, age: 0, site, spot: sp }; O.tasks = 9;
      H.put(P, d.x - 70, d.y + 50); P.act = { type: 'idle', t: 0.1 }; P.breakT = 1e9; for (const t of M.street.tiesOf(P)) { t.metDay = -1; t.meet = null; t.rowDay = -1; }
      H.iris(d.x + 60, d.y + 170, -Math.PI / 2 - 0.5, 6.5, 0.3);
    }, () => { const P = H.who('Petra'), O = H.who('Odette'); window.__say = [P.act.type, O.act.type, P.act.with?.name, Math.round(Math.hypot(P.x - O.x, P.y - O.y))]; return P.act.type === 'home' && O.act.type === 'home' && P.act.with === O && P.act.age > 1.6; }, 30,
    () => {
      // Ahead of them on their way, looking back: the two of them walking side by side.
      const P = H.who('Petra'), O = H.who('Odette'), n = P.path && P.path.length ? P.path[Math.min(1, P.path.length - 1)] : P.home.door;
      const mx = (P.x + O.x) / 2, my = (P.y + O.y) / 2, dx = n.x - mx, dy = n.y - my, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      const x = mx + ux * 95 + uy * 30, y = my + uy * 95 - ux * 30; H.iris(x, y, Math.atan2(my - y, mx - x), 2.4, 0.1);
    });

    // 4. A fight in the street: a Shade has hold of Hugo. Someone films it; others run. Iris watches from the kerb.
    await scene('film', () => {
      H.quiet(); G.stage = Math.max(G.stage, 3); G.rank = Math.max(G.rank || 0, 3); H.clock('afternoon');
      const pl = M.world.plaza, p = G.player;
      H.clear(pl, 600, []);
      const fx = pl.x - 70, fy = pl.y - 6, V = H.who('Hugo');
      H.put(V, fx, fy);
      const u = M.agents.spawnGuard(V); u.spawnT = 0; H.put(u, fx + 24, fy + 10); window.__u = u; window.__v = V; window.__fight = { x: fx, y: fy };
      V.traits.timid = 0; V.traits.temper = 1; M.agents.begin(V, 'fight', u);
      H.iris(fx - 80, fy - 20, 0.25, 3.3, 0.14);
      // A ring of people round the fight, facing it: the bold ones stay, the timid run.
      const ring = ['Seren', 'Amara', 'Ravi', 'Teo', 'Idris', 'Greta', 'Felix', 'Leona', 'Elodie'];
      ring.forEach((n, i) => { const a = H.who(n); if (!a) return; const ang = 0.25 - 1.15 + i * 0.29, r = 128 + (i % 3) * 38; H.put(a, fx + Math.cos(ang) * r, fy + Math.sin(ang) * r); a.facing = Math.atan2(fy - a.y, fx - a.x); a.act = { type: 'idle', t: 9 }; a.traits.timid = i % 2 ? 0.9 : 0.15; });
      window.__f = setInterval(() => { const V = window.__v, u = window.__u; if (!V || !u) return; M['mind/senses'].stir('fight', V.x, V.y, { who: u, on: V }); V.hp = V.maxHp; V.stun = 0; u.hp = u.maxHp; if (V.act.type !== 'fight') M.agents.begin(V, 'fight', u); const p = G.player; p.x = window.__fight.x - 80; p.y = window.__fight.y - 20; }, 450);
    }, () => { const f = G.residents.filter(r => r.act.type === 'watch' && r.act.style === 'film'), r = G.residents.filter(r => r.act.type === 'flee'); window.__say = { film: f.map(a => a.name), flee: r.map(a => a.name), look: G.residents.filter(r => r.act.type === 'watch' && r.act.style !== 'film').map(a => a.name) }; return f.length >= 1 && r.length >= 2 && G.residents.some(r => r.act.type === 'flee' && r.act.age > 0.8); }, 12,
    () => {
      // Beside the nearest filmer, a little in front: their face, the phone held up in both hands, the fight beyond.
      const F = G.residents.filter(r => r.act.type === 'watch' && r.act.style === 'film').sort((a, b) => Math.hypot(a.x - G.player.x, a.y - G.player.y) - Math.hypot(b.x - G.player.x, b.y - G.player.y))[0], v = window.__fight;
      clearInterval(window.__f); window.__f = setInterval(() => { const V = window.__v, u = window.__u; if (!V || !u) return; M['mind/senses'].stir('fight', V.x, V.y, { who: u, on: V }); V.hp = V.maxHp; V.stun = 0; u.hp = u.maxHp; if (V.act.type !== 'fight') M.agents.begin(V, 'fight', u); }, 450);
      const dx = v.x - F.x, dy = v.y - F.y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      const x = F.x + ux * 26 + uy * 62, y = F.y + uy * 26 - ux * 62, tx = F.x + ux * 40, ty = F.y + uy * 40;
      H.iris(x, y, Math.atan2(ty - y, tx - x), 2.2, 0.08);
    });

    // 5. Lethe turns the crowd: everyone in step, to where it thinks Iris is; the phone still up, pointing at nothing.
    await scene('lethe', () => { G.stage = Math.max(G.stage, 2); const p = G.player; M.grip.look({ at: { x: p.x - 120, y: p.y - 60 }, r: 420, dur: 3, speak: true }); },
      () => G.residents.filter(r => r.inStep && G.t >= r.inStep.from).length >= 3, 3);
    await run(() => { clearInterval(window.__f); for (const u of G.ushers) u.alive = false; });

    // 6. Anouk walked out; her stand-in serves at the café, and Zane meets it.
    await scene('standin', () => {
      H.quiet(); G.stage = Math.max(G.stage, 4); H.clock('afternoon');
      const A = H.who('Anouk'), Z = H.who('Zane'), c = M.world.places.cafe[0], site = c.site, d = c.door;
      H.clear(d, 500, [A, Z]);
      if (!A.out) { M.agents.extract(A); G.pending.forEach(s => { s.t = 0; }); }
      window.__phase = 0;
    }, () => {
      const A = M.state.G.freed.find(r => r.name === 'Anouk'), b = A && A.standIn, Z = H.who('Zane'), c = M.world.places.cafe[0], site = c.site;
      if (!b) return false;
      if (window.__phase === 0) {
        window.__phase = 1; G.feed.length = 0;
        const sp = site.spots[0]; for (const x of site.spots) x.who = null; H.put(b, sp.x, sp.y, sp.f); sp.who = b; b.act = { type: 'work', phase: 'do', t: 40, dur: 7, age: 0, site, spot: sp };
        const s2 = site.spots[1]; if (s2) { const N = H.who('Nico'); if (N) { H.put(N, s2.x, s2.y, s2.f); s2.who = N; N.act = { type: 'work', phase: 'do', t: 40, dur: 7, age: 0, site, spot: s2 }; } }
        H.put(Z, site.serve.x - 6, site.serve.y + 40); Z.needs.food = 95; Z.money = 12; Z.eatCd = 0; M.agents.begin(Z, 'eat');
        M.street.ST.lineT = -99;
        const sv = site.serve; H.iris(sv.x - 62, sv.y + 40, -0.62, 2.9, 0.1);
      }
      window.__say = { z: Z.act.type + ':' + Z.act.phase, feed: G.feed.map(f => f.text).slice(-3) };
      return G.feed.some(f => /what I take/.test(f.text)) && G.feed.some(f => /cups together/.test(f.text));
    }, 40);
    console.log(tag, 'log', JSON.stringify(ph.log.filter(l => /error|uncaught/i.test(l)).slice(0, 5)));
  } catch (e) { console.log(tag, 'ERR', e.message); }
  await ph.close();
}

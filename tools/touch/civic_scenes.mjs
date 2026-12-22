// Headless look at Control's politics (src/civic.js), at 1280x720 (a desktop) and 844x390 (a phone with safe areas):
// the owner's play test, moment by moment. Not part of the test suite.
//   node tools/touch/civic_scenes.mjs http://127.0.0.1:5195 <out folder> [scene,scene...] [--port 9356]
import { phone } from './cdp.mjs';
const args = process.argv.slice(2), pi = args.indexOf('--port'), port = pi >= 0 ? +args.splice(pi, 2)[1] : 9356;
const [base, out, only] = args;
const want = only ? only.split(',') : null;
const SIZES = process.env.SIZES ? process.env.SIZES.split(",").map(s => { const [w, h] = s.split("x").map(Number); return [w, h, w >= 1000]; }) : [[1280, 720, true], [844, 390, false]];
for (const [w, h, desk] of SIZES) {
  const tag = w + 'x' + h;
  const ph = await phone({ url: base + '/index.html?mind=off' + (desk ? '' : '&safe=47,47,21'), out, port, profile: (process.env.TMPDIR || '/tmp') + '/bt-civic-' + tag, width: w, height: h, scale: 1 });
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
      window.M = {}; for (const m of ['input', 'agents', 'state', 'render3d', 'street', 'world', 'civic', 'mind/senses', 'mind/schedule', 'mind/brain', 'persuade']) M[m] = await import('/src/' + m + '.js');
      localStorage.clear();
      window.H = {
        clock(part) { const S = M['mind/senses'], D = M['mind/schedule'], f = { morning: 0.1, lunch: 0.3, afternoon: 0.55, evening: 0.85 }[part]; S.MIND.now += (D.DAY - ((S.MIND.now + D.CLOCK.off) % D.DAY)) + D.DAY * f; for (const r of G.residents) if (r.mind) r.mind.planDay = -1; },
        who: n => G.residents.find(r => r.name === n && !r.bot),
        put(e, x, y, f) { e.x = x; e.y = y; e.kx = e.ky = 0; e.path = null; if (f !== undefined) e.facing = f; M.world.settle(e); },
        iris(x, y, yaw, want = 6.5, pitch = 0.32) { const p = G.player; p.x = x; p.y = y; p.kx = p.ky = 0; p.facing = yaw; p.hp = p.maxHp; const c = M.render3d._debug.cam; c.yaw = yaw; c.want = c.cur = want; c.pitch = pitch; G.cam.x = x - G.view.w / 2; G.cam.y = y - G.view.h / 2; M.civic.updateCivic(0.001); },
        quiet() { G.thought = null; G.tallyLine = null; G.tickLine = null; G.dialog = null; G.over = null; G.help = false; G.menu = null; G.banner = null; G.heat.clear(); for (const u of G.ushers) u.alive = false; G.feed.length = 0; G.floaters.length = 0; },
        // The West Side's first café and its notice; an office in the same part of town.
        cafe: () => M.world.places.cafe[0], notice: b => G.civic.notices.find(n => n.b === b),
        stage4() { G.stage = 4; G.rank = Math.max(G.rank || 0, 3); G.unlocked = true; G.dreamed = true; G.objective = 'Convince someone, wake them, defend them, and walk them to the clock tower  (freed 0/6)'; },
        // Make a witness report Iris, as their mind would after seeing her run up a wall.
        // Along the pavement in front of a block's doors (no trees grow there): its ends, in pixels.
        row(d) { const T = M.world.T, bx = Math.floor(d.x / T / 15); return [(bx * 15 + 3.6) * T, (bx * 15 + 14.4) * T]; },
        report(a, what = 'wallrun') { const p = G.player, S = M['mind/senses']; a.act = { type: 'report', t: 0.01, about: { what, who: 'player', x: p.x, y: p.y, t: S.MIND.now, sal: 0.9, src: 'saw' }, phase: 'do', other: null }; a.path = null; a.raiseT = 1.2; },
      };
      return 1;
    });
    await run(() => { M.input.pressed.add('Enter'); }); await frames(60);
    await run(() => { H.quiet(); H.stage4(); M.civic.initCivic(); window.__calm = setInterval(() => { G.heat.clear(); G.stutter = 0; G.seams = []; for (const u of G.ushers) u.leaving = true; }, 50); });
    await frames(30);
    const scene = async (name, setup, ready, secs = 14, after) => {
      if (want && !want.includes(name)) return;
      await run(setup);
      let ok = false;
      for (let i = 0; i < secs * 6 && !ok; i++) { await frames(10); ok = await run(ready); }
      if (after) await run(after);
      await frames(4);
      await shot(tag + '_' + name);
      console.log(tag, name, ok ? 'ready' : 'NOT READY', JSON.stringify(await run(() => window.__say || null)));
    };
    // Iris in front of a notice, looking at it: the sheet on the wall, and the card that comes up to read.
    const atNotice = (b, back = 0) => { const n = H.notice(b); H.iris(n.rx, n.ry + 14 + back, -Math.PI / 2, 2.4 + back / 40, 0.05); };

    // 1. The notice outside the West Side café on an ordinary afternoon.
    await scene('1_notice_before', () => { H.quiet(); H.clock('lunch'); M.civic.initCivic(); window.__say = null; const b = M.world.places.cafe[0]; const n = H.notice(b); H.iris(n.rx + 4, n.ry + 6, -Math.PI / 2 - 0.25, 2.6, 0.08); },
      () => !!G.civic && G.civic.areas.every(a => a.phase === 0), 2);

    // 2. Iris runs up a wall; a woman by the café tells Control, and is paid.
    await scene('2_informer_paid', () => {
      H.quiet(); const T = M.world.T, b = H.cafe(), d = b.door, p = G.player;
      G.beat = null; G.arc.queue.length = 0; G.stand = null;
      H.iris(d.x - 5.4 * T, d.y + 10, -0.12, 2.7, 0.1);
      const a = H.who('Greta') || G.residents.find(r => M.street.ordinary(r));
      H.put(a, d.x - 2.9 * T, d.y + 2, Math.PI); a.money = 1; a.doubt = 0;
      H.report(a); window.__w = a;
    }, () => { const a = window.__w; a.facing = Math.atan2(G.player.y - a.y, G.player.x - a.x); window.__say = { phase: G.civic.areas.map(x => x.phase), beat: !!G.beat, stand: !!G.stand, money: a.money, feed: G.feed.map(f => f.text).slice(0, 2) }; return G.civic.areas[0].receipt && G.floaters.some(f => /COINS/.test(f.text)); }, 4);

    // 3. The loudspeaker: "Has someone in West Side been acting oddly?"
    await scene('3_loudspeaker_watched', () => { G.floaters.length = 0; },
      () => !!(G.tallyLine && G.tallyLine.pa && G.tallyLine.until - G.t > 2), 6);

    // 4. The notice after the trouble: Watched, and the receipt pasted on.
    await scene('4_notice_after', () => { H.quiet(); const b = H.cafe(), n = H.notice(b); H.iris(n.rx + 4, n.ry + 6, -Math.PI / 2 - 0.25, 2.6, 0.08); },
      () => G.civic.areas[0].phase === 1 && !!G.civic.areas[0].receipt, 2);

    // 5. Iris asks the informer why.
    await scene('5_receipt_why', () => {
      H.quiet(); const a = window.__w; H.iris(a.x - 28, a.y + 8, 0, 2.6, 0.1); a.act = { type: 'idle', t: 30 };
      if (a.doubt) a.doubt = 0; M.persuade.residentMenu(a);
    }, () => !!G.dialog, 2);

    // 6. A second disturbance: the curfew is announced over the loudspeakers, in subtitles.
    await scene('6_loudspeaker_curfew', () => {
      H.quiet(); const S = M['mind/senses']; S.MIND.now += 9;
      const b = H.cafe(), d = b.door, a = H.who('Viktor') || G.residents.filter(r => M.street.ordinary(r))[3];
      H.iris(d.x - 60, d.y + 90, -Math.PI / 2 + 0.4, 3.6, 0.2);
      H.put(a, d.x - 120, d.y + 120); H.report(a, 'leap'); G.civic.saidT = -99;
    }, () => G.civic.areas[0].phase === 2 && !!(G.tallyLine && G.tallyLine.pa), 6);

    // 7. The café closing: the people already queuing are served; nobody new joins.
    await scene('7_cafe_closing', () => {
      H.quiet(); M.civic.setPhase(0, 1); G.civic.areas[0].pending = false;
      const c = H.cafe(), site = c.site;
      for (const s of M.street.ST.cafes) s.queue.length = 0;
      for (const x of site.spots) x.who = null;
      const staff = [H.who('Anouk'), H.who('Nico')].filter(Boolean);
      staff.forEach((a, i) => { const sp = site.spots[i]; if (!sp) return; H.put(a, sp.x, sp.y, sp.f); sp.who = a; a.act = { type: 'work', phase: 'do', t: 3 + i, dur: 7, age: 0, site, spot: sp }; a.tasks = 1; });
      ['Seren', 'Amara', 'Ravi'].forEach((n, i) => { const a = H.who(n); if (!a) return; const at = i ? site.wait[i - 1] : site.serve; H.put(a, at.x, at.y); a.needs.food = 95; a.money = 12; a.eatCd = 0; a.meal = 0; a.doubt = 0; a.act = { type: 'eat', phase: 'travel', cafe: site, t: 0, age: 0 }; M.street.joinQueue(a, site); });
      M.civic.setPhase(0, 2);
      // Someone else arrives after the café has shut: turned away.
      const late = H.who('Teo'); if (late) { late.doubt = 0; late.needs.food = 95; late.money = 12; late.eatCd = 0; H.put(late, site.serve.x + 60, site.serve.y + 70); M.agents.begin(late, 'eat'); }
      const T = M.world.T, d = c.door; H.iris(d.x + 0.3 * T, d.y + 4.2 * T, -Math.PI / 2 - 0.42, 3.4, 0.4);
    }, () => { const s = H.cafe().site; window.__say = { q: s.queue.map(a => a.name), served: s.queue[0]?.act.served?.name, phase: G.civic.areas[0].phase }; return !!s.queue[0]?.act.served && s.queue.length >= 2; }, 8);

    // 8. Two sisters walking home together.
    await scene('8_walking_home', () => {
      H.quiet(); const T = M.world.T, P = H.who('Petra'), O = H.who('Odette'), d = P.home.door, k = M.civic.areaAt(d.x);
      M.civic.setPhase(k, 3); G.civic.areas[k].left = 1e6;
      const [x0, x1] = H.row(d), far = d.x - x0 > x1 - d.x ? x0 : x1, s = Math.sign(far - d.x);
      H.put(P, far, d.y - 4); H.put(O, far - s * 16, d.y + 8);
      for (const x of [P, O]) { x.doubt = 0; x.act = { type: 'idle', t: 99 }; }
      for (const t of M.street.tiesOf(P)) { t.metDay = -1; t.meet = null; }
      M.street.ST.paths = 4; P.act = { type: 'idle', t: 0 };
      window.__walk = { d, s, far };
      H.iris(d.x + s * 2.2 * T, d.y + 30, s > 0 ? -0.3 : Math.PI + 0.3, 2.4, 0.1);
    }, () => { const P = H.who('Petra'), O = H.who('Odette'), w = window.__walk; window.__say = [P.act.type, P.act.with?.name, O.act.type, Math.round(Math.hypot(P.x - O.x, P.y - O.y)), Math.round(Math.abs(P.x - w.d.x))]; const near = Math.hypot(P.x - G.player.x, P.y - G.player.y); window.__say.push(Math.round(near)); return P.act.type === 'home' && P.act.with === O && near < 120; }, 16);

    // 9. The quiet street: the West Side under curfew, everyone outside their own door.
    await scene('9_quiet_street', () => {
      H.quiet(); M.civic.setPhase(0, 3); G.civic.areas[0].left = 1e6;
      for (const r of G.residents) if (M.civic.areaAt(r.x) === 0 && M.civic.sendHome(r)) { r.act = { type: 'idle', t: Math.random() * 0.5 }; }
      // The West Side block with the most people at home, seen along its pavement.
      const homes = M.world.places.home.filter(h => M.civic.areaAt(h.door.x) === 0).map(h => [h, G.residents.filter(r => r.home === h).length]).sort((a, b) => b[1] - a[1]);
      const d = homes[0][0].door, [x0, x1] = H.row(d), end = d.x - x0 > x1 - d.x ? x0 : x1, T = M.world.T; window.__row = { d, end };
      H.iris(end, d.y + 0.7 * T, end < d.x ? 0 : Math.PI, 6, 0.34);
    }, () => { const sent = G.residents.filter(r => M.civic.areaAt(r.x) === 0 && M.civic.sendHome(r)); const there = sent.filter(r => r.act.type === 'home' && r.act.phase === 'do'); window.__say = [there.length, sent.length]; return there.length >= sent.length * 0.85; }, 40);

    // 10. Across town at the same moment: the East Side's notice is unchanged, its café open.
    await scene('10_across_town', () => {
      H.quiet(); const b = M.world.buildings.filter(b => b.site && M.civic.areaAt(b.door.x) === 2).sort((x, y) => (x.type === 'cafe' ? 0 : 1) - (y.type === 'cafe' ? 0 : 1))[0];
      window.__b = b; const n = H.notice(b); H.iris(n.rx - 4, n.ry + 6, -Math.PI / 2 + 0.25, 2.6, 0.08);
    }, () => G.civic.areas[2].phase === 0 && G.civic.areas[0].phase === 3, 2);

    // 11. Reopening: thanks over the loudspeaker, the first worker back at the office.
    await scene('11_reopening', () => {
      H.quiet(); M.civic.setPhase(0, 3); G.civic.areas[0].left = 0.01; G.civic.saidT = -99; G.civic.line = G.civic.after = null; G.tallyLine = null;
      const c = H.cafe(), d = c.door, T = M.world.T; H.iris(d.x - 5.4 * T, d.y + 6, 0, 5, 0.26);
    }, () => { G.thought = null; window.__say = { ph: G.civic.areas[0].phase, line: G.tallyLine && G.tallyLine.pa && G.tallyLine.until - G.t, free: M.civic.free(), pend: G.civic.line && G.civic.line.text }; return G.civic.areas[0].phase === 4 && !!(G.tallyLine && G.tallyLine.pa && G.tallyLine.until - G.t > 2); }, 25);

    // 12. The line in the corner, on the East Side, calm.
    await scene('12_hud_line', () => { H.quiet(); const b = window.__b, d = b.door; H.iris(d.x - 40, d.y + 120, -Math.PI / 2, 6.5, 0.32); }, () => G.civic.here === 2, 2);
    console.log(tag, 'log', JSON.stringify(ph.log.filter(l => /error|uncaught/i.test(l)).slice(0, 5)));
  } catch (e) { console.log(tag, 'ERR', e.message); }
  await ph.close();
}

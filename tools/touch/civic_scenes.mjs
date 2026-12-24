// Headless look at Control's politics (src/civic.js), at 1280x720 (a desktop) and 844x390 (a phone with safe areas):
// the owner's play test, moment by moment. Not part of the test suite. Scenes 13 on are half 2: two moods under one
// curfew, a neighbour named and Iris standing up for them, Max changing a notice, and the Hall remembering.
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
      window.M = {}; for (const m of ['input', 'agents', 'state', 'render3d', 'street', 'world', 'civic', 'mind/senses', 'mind/schedule', 'mind/brain', 'persuade', 'hacks', 'story', 'hall', 'camp']) M[m] = await import('/src/' + m + '.js');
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
    await run(() => { M.input.pressed.add('Enter'); }); await frames(2); await run(() => { M.input.pressed.add('Enter'); }); await frames(60);      // log in; Teach me as I go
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

    /* ---------- half 2: people push back ---------- */
    // Helpers live in the page (run() sends each function over on its own, without what is around it).
    await run(() => {
      Object.assign(H, {
        // A block in part of town k with the most people living on it, seen along its pavement from one end.
        block(k) {
          const homes = M.world.places.home.filter(h => M.civic.areaAt(h.door.x) === k).map(h => [h, G.residents.filter(r => r.home === h && M.street.ordinary(r)).length]).sort((a, b) => b[1] - a[1]);
          const d = homes[0][0].door, [x0, x1] = H.row(d), end = d.x - x0 > x1 - d.x ? x0 : x1, T = M.world.T; return { d, end, T };
        },
        // The same curfew in two parts of town, the West Side grateful and the East Side stubborn.
        moodCurfew(k, owed) {
          H.quiet(); M.civic.initCivic(); for (const r of G.residents) { r.doubt = 0; r.awake = false; }
          const C = G.civic; for (let i = 0; i < 2; i++) { M.civic.nudge(0, -1); M.civic.nudge(2, 1); }
          // Owed a curfew (as after a second disturbance): it starts at once, over the loudspeakers, where Iris is.
          C.here = k; G.player.x = H.block(k).d.x; G.player.y = H.block(k).d.y + 20;
          for (const i of [0, 2]) { M.civic.setPhase(i, 1); C.areas[i].pending = true; C.areas[i].owedT = M['mind/senses'].MIND.now; }
          C.saidT = -99; C.chatT = -99; G.feed.length = 0; M.street.ST.lineT = -99;
          // Everyone who lives in these two parts of town is out on their own pavement when it starts.
          for (const r of G.residents) if (M.street.ordinary(r) && !r.friend && [0, 2].includes(M.civic.areaAt(r.home.door.x))) { const hd = r.home.door; H.put(r, hd.x + (Math.random() - 0.5) * 180, hd.y + 30 + Math.random() * 20); r.act = { type: 'idle', t: Math.random() * 0.5 }; }
          H.frameBusy(k); C.here = k;
          // Close to a few of them, to hear the answer.
          const r = G.residents.filter(r => M.street.ordinary(r) && !r.friend && M.civic.areaAt(r.x) === k).sort((a, b) => Math.hypot(a.x - G.player.x, a.y - G.player.y) - Math.hypot(b.x - G.player.x, b.y - G.player.y))[0];
          if (owed && r) { for (const o of G.residents) if (M.street.ordinary(o) && M.civic.areaAt(o.x) === k && Math.hypot(o.x - r.x, o.y - r.y) < 260) o.act = { type: 'idle', t: 6 + Math.random() * 4 }; H.iris(r.x - 20, r.y + 70, -Math.PI / 2 + 0.3, 3.2, 0.22); }
        },
        // Iris looking at whoever is staying out in part of town k, where most of them are together.
        // Iris at the end of the busiest block in part of town k, seen from a little higher so the whole block shows.
        frameBusy(k) {
          const people = G.residents.filter(r => M.street.ordinary(r) && r.alive && M.civic.areaAt(r.x) === k);
          const d = M.world.places.home.filter(h => M.civic.areaAt(h.door.x) === k).map(h => h.door).map(d => [d, people.filter(r => Math.hypot(r.x - d.x, r.y - d.y) < 300).length]).sort((a, b) => b[1] - a[1])[0][0];
          const [x0, x1] = H.row(d), end = d.x - x0 > x1 - d.x ? x0 : x1, T = M.world.T;
          H.iris(end, d.y + 0.7 * T, end < d.x ? 0 : Math.PI, 8.5, 0.5);
          window.__say = { ...window.__say, out: people.filter(M.civic.lingering).map(r => r.name + ':' + r.act.type) };
        },
        settled(k) { const near = G.residents.filter(r => M.street.ordinary(r) && M.civic.areaAt(r.x) === k); const sent = near.filter(M.civic.sendHome), there = sent.filter(r => r.act.type === 'home' && r.act.phase === 'do'); window.__say = { mood: M.civic.moodWord(k), home: there.length, sent: sent.length, out: near.length - sent.length }; return there.length >= sent.length * 0.85; },
        // A neighbour Iris knows, named on the notice beside the informer, outside the West Side café.
        named() {
          H.quiet(); M.civic.initCivic(); const T = M.world.T, b = H.cafe(), d = b.door;
          // Odette (or failing that someone else who works in the West Side) saw it too: only a witness can be named.
          const a = H.who('Greta'), o = [H.who('Odette'), ...G.residents].find(r => r && M.street.ordinary(r) && r !== a && r.work && !r.friend && M.civic.areaAt(r.work.door.x) === 0);
          for (const x of [a, o]) { x.doubt = 0; x.awake = false; x.act = { type: 'idle', t: 99 }; }
          o.rel.set('player', 24);
          H.put(a, d.x - 2.9 * T, d.y + 2, Math.PI); H.put(o, d.x - 1.6 * T, d.y + 1.2 * T, Math.PI / 2);
          H.iris(d.x - 4 * T, d.y + 10, 0, 2.7, 0.1);
          const S = M['mind/senses'], pl = G.player;
          if (o.mind) o.mind.mem.eps.push({ what: 'wallrun', who: 'player', x: pl.x, y: pl.y, t: S.MIND.now, sal: 0.9, src: 'saw' });
          H.report(a); window.__w = a; window.__o = o;
        },
        atNotice() { const n = H.notice(H.cafe()); H.iris(n.rx + 4, n.ry + 6, -Math.PI / 2 - 0.25, 2.6, 0.08); },
        // The Hall at dusk: the neighbour Iris stood up for, and the one who told, both out now, at the lamp.
        lamp(which) {
          H.quiet(); window.__waited = window.__waited || 0; const o = window.__o, a = window.__w;
          if (!G.freed.includes(o)) { G.civic.stood.add(o.id); G.civic.told.add(a.id); M.agents.extract(o); M.agents.extract(a); }
          G.banner = null; G.feed.length = 0; if (G.arc) G.arc.queue.length = 0;
          G.realm = 'real'; G.control = 'wren'; G.player.away = true; M.hall.enterHall(); M.hall.hall.daze = 0; M.hall.hall.grace = 1e9;
          G.camp.t = M.camp.DAY * 0.66; G.camp.queue.length = 0; G.camp.ev = null;
          const { hall } = M.hall; hall.me.x = hall.camp.x + 70; hall.me.y = hall.camp.y + 50; hall.me.facing = Math.PI * 1.15;
          // The Hall's own chatter brings it up (src/hall.js): the camp's set pairs already said, so the paper comes next.
          if (which === 'stood') { hall.talk.heard = new Set(Array.from({ length: 60 }, (_, i) => i)); hall.talk.lines.length = 0; hall.talk.i = 0; hall.talk.t = 0; hall.talk.about = null; }
          window.__lamp = { who: (which === 'stood' ? o : a).id, i: which === 'stood' ? 0 : 1 };
        },
        lampReady() { const t = M.hall.hall.talk, L = window.__lamp; window.__say = { about: t.about, i: t.i, line: t.lines[t.i] }; if (t.about === L.who && t.i === L.i) { t.t = 99; return true; } return false; },
      });
    });
    // The same order in both: the announcement, and someone near Iris answering it in their street's mood.
    // (run() sends each function on its own, so the part of town goes through the page: window.__k.)
    for (const [k, tag] of [[0, '13_mood_grateful'], [2, '14_mood_stubborn']]) {
      await run(new Function(`window.__k = ${k};`));
      await scene(tag + '_announced', () => H.moodCurfew(window.__k, true), () => { const f = G.feed.find(x => /: "/.test(x.text)); window.__say = { pa: G.tallyLine && G.tallyLine.text, said: f && f.text, ph: G.civic.areas[window.__k].phase, reply: G.civic.reply, here: G.civic.here, lineT: M.street.ST.lineT, t: G.t, near: G.residents.filter(r => Math.hypot(r.x - G.player.x, r.y - G.player.y) < 300).length, feed: G.feed.slice(0,3).map(x => x.text) }; return !!f && !!(G.tallyLine && G.tallyLine.pa); }, 20);
      await scene(tag + '_curfew', () => { G.civic.areas[window.__k].left = 1e6; }, () => H.settled(window.__k), 80, () => H.frameBusy(window.__k));
    }
    await scene('15_named_notice', () => H.named(), () => { const L = M.civic.leaveOf(window.__o); if (L) { H.atNotice(); G.feed.length = 0; } window.__say = L; return !!L && G.civic.areas[0].phase === 1; }, 6);
    await scene('16_protect', () => { H.quiet(); const o = window.__o; o.act = { type: 'idle', t: 99 }; H.iris(o.x - 30, o.y + 10, 0, 2.6, 0.1); M.persuade.residentMenu(o); }, () => !!G.dialog && !!G.dialog.options, 2,
      () => { G.dialog.idx = G.dialog.pages.length - 1; });
    await scene('17_signed', () => { const opt = G.dialog.options[0]; opt.fn(); const ch = G.player.channel; G.player.channel = null; ch.done(); G.dialog = null; H.quiet(); H.atNotice(); },
      () => { const L = M.civic.leaveOf(window.__o); window.__say = { L, mood: M.civic.moodWord(0) }; return !!L && L.how === 'signed'; }, 2);
    // Max at his console: the West Side under a curfew, its notice lit on his street feed.
    await scene('18_max_feed', () => {
      H.quiet(); M.civic.initCivic(); M.civic.setPhase(0, 3); G.civic.areas[0].left = 1e6;
      for (const r of G.residents) if (M.civic.areaAt(r.x) === 0 && M.civic.sendHome(r)) { const sp = M.civic.homeSpot(r); H.put(r, sp.x, sp.y); r.act = { type: 'home', phase: 'do', t: 2 + Math.random() * 3, dur: 8, other: null, age: 0, rp: 0, seat: sp }; }
      const n = H.notice(H.cafe()), T = M.world.T; H.iris(n.rx, n.ry + 3 * T, -Math.PI / 2, 6, 0.3);
      const op = G.op; op.unlocked = true; op.down = 0; op.slack = op.slackMax; G.story.metArgus = true; M.hacks.initHacks();
      const { hall } = M.hall; op.x = hall.console.x; op.y = hall.console.y + 30;
      M.story.switchControl();
      if (G.watch) { G.watch.x = n.x; G.watch.y = n.y; G.watch.camX = n.x; G.watch.camY = n.y; G.watch.line = null; }
      window.__n = n;
    }, () => { window.__say = { watch: !!G.watch, sel: G.watch && G.watch.sel && G.watch.sel.kind, control: G.control }; return !!(G.watch && G.watch.sel && G.watch.sel.kind === 'notice'); }, 4);
    await scene('18b_max_upload', () => { M.hacks.fire('notice', window.__n); }, () => { window.__say = { up: !!G.hacks.up, fixed: G.civic.areas[0].fixed }; return !!G.hacks.up && G.hacks.up.t > 0.35; }, 3);
    await scene('18c_max_done', () => {}, () => { window.__say = { fixed: G.civic.areas[0].fixed, phase: G.civic.areas[0].phase, line: G.watch && G.watch.line && G.watch.line.text }; return G.civic.areas[0].fixed; }, 3);
    // Back on the street: the correction pasted over the notice, and people coming back out.
    await scene('19_street_reopens', () => { M.story.switchControl(); H.quiet(); const n = window.__n, T = M.world.T; H.iris(n.rx + 1.5 * T, n.ry + 2.5 * T, -Math.PI / 2 - 0.5, 4.2, 0.22); },
      () => { const out = G.residents.filter(r => M.civic.areaAt(r.x) === 0 && M.street.ordinary(r) && !M.civic.sendHome(r) && r.act.type !== 'home').length; window.__say = { phase: G.civic.areas[0].phase, out, mood: M.civic.moodWord(0) }; return G.civic.areas[0].phase === 4 && out >= 3; }, 14);
    await scene('19b_correction_card', () => { H.quiet(); H.atNotice(); }, () => !!M.civic.noticeOf(0).fix, 2);
    await scene('20_lamp_stood', () => H.lamp('stood'), () => { G.banner = null; return H.lampReady(); }, 40, () => { G.banner = null; });
    await scene('21_lamp_told', () => { M.hall.hall.talk.t = 0.01; H.lamp('told'); }, () => { G.banner = null; return H.lampReady(); }, 60, () => { G.banner = null; });
    console.log(tag, 'log', JSON.stringify(ph.log.filter(l => /error|uncaught/i.test(l)).slice(0, 5)));
  } catch (e) { console.log(tag, 'ERR', e.message); }
  await ph.close();
}

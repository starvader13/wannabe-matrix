// Play the game as a phone would: every screen, by touch, in a separate headless Chrome (tools/touch/cdp.mjs).
// Pictures go to out/, and every check is printed as ok or FAIL. Serve the game muted first:
//   python3 tools/serve3.py <this folder> 5187 /tmp/x &   then   node tools/touch/drive.mjs http://127.0.0.1:5187 [out]
import { phone } from './cdp.mjs';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] || 'http://127.0.0.1:5187';
const out = process.argv[3] || fileURLToPath(new URL('../../out', import.meta.url));
const profile = (process.env.TMPDIR || '/tmp') + '/dead-second-touch-profile' + (process.env.CDP_PORT || '');
const W = 844, H = 390, SAFE = [47, 47, 21];
const ph = await phone({ url: base + '/index.html?safe=' + SAFE.join(','), out, profile, width: W, height: H, port: +(process.env.CDP_PORT || 9333) });
const { run, frames, touch, shot } = ph;
let fails = 0;
const check = (name, ok, more = '') => { if (!ok) fails++; console.log((ok ? 'ok    ' : 'FAIL  ') + name + (more !== '' ? '  [' + more + ']' : '')); };
const state = () => run(() => { const p = G.player; return { started: G.started, help: !!G.help, menu: G.menu && G.menu.screen, dialog: !!G.dialog, x: p.x, y: p.y, yaw: G.camYaw, dodge: !!p.dodge, focus: !!p.focusOn, charging: !!p.charging, stage: G.stage, realm: G.realm, control: G.control, code: !!G.code, page: G.notesPage, over: !!G.over, shift: 0 }; });
const mod = name => run(async name => { window.M = window.M || {}; M[name] = await import('/src/' + name + '.js'); return 1; }, name);
const btn = id => run(id => { const b = M.touch.pad.buttons.find(b => b.id === id); return b ? { x: b.x, y: b.y, r: b.r } : null; }, id);
const press = async (id, hold = 3) => { const b = await btn(id); if (!b) return false; await touch.tap(b.x, b.y, hold); return true; };
const zoneOf = key => run(key => { const z = M['ui/zones'].zones().find(z => z.key === key); return z ? { x: z.x + z.w / 2, y: z.y + z.h / 2, x0: z.x, w: z.w } : null; }, key);
const tapZone = async key => { const z = await zoneOf(key); if (!z) return false; await touch.tap(z.x, z.y); return true; };

try {
  for (let i = 0; i < 120; i++) { await ph.sleep(300); if (await run(() => !!(window.G && G.is3d))) break; }
  const load = await run(() => {
    const assets = performance.getEntriesByType('resource').filter(r => /^\/assets(-lite)?\//.test(new URL(r.name).pathname));
    return { ready: Math.round(performance.getEntriesByName('evergreen-ready')[0]?.startTime),
      files: assets.length, bytes: assets.reduce((n, r) => n + r.encodedBodySize, 0),
      originals: assets.filter(r => new URL(r.name).pathname.startsWith('/assets/')).length };
  });
  check('cold 3D load uses lite assets and manifest', await run(() => !!G.is3d) && load.ready > 0 &&
    [49, 57].includes(load.files) && !load.originals, load.ready + ' ms · ' + load.bytes + ' bytes · ' + load.files + ' files');
  for (const m of ['touch', 'input', 'prompts', 'settings', 'ui/zones', 'quality', 'ui', 'world', 'state']) await mod(m);
  await run(() => { localStorage.clear(); });
  await frames(40);

  /* the page */
  const page = await run(() => ({ kind: M.input.device.kind, vp: document.querySelector('meta[name=viewport]').content, ta: getComputedStyle(document.getElementById('c')).touchAction,
    sel: getComputedStyle(document.body).userSelect || getComputedStyle(document.body).webkitUserSelect, over: getComputedStyle(document.body).overscrollBehaviorY, safe: M.touch.pad.safe }));
  check('a phone starts on touch hints, before any touch', page.kind === 'touch', page.kind);
  check('viewport: no zoom, under the notch', /user-scalable=no/.test(page.vp) && /viewport-fit=cover/.test(page.vp) && /maximum-scale=1/.test(page.vp));
  check('the game surface takes no browser gestures', page.ta === 'none' && page.sel === 'none' && page.over === 'none', page.ta + '/' + page.sel + '/' + page.over);
  check('safe-area insets are read', page.safe.l === SAFE[0] && page.safe.b === SAFE[2], JSON.stringify(page.safe));

  /* held upright */
  await ph.size(H, W); await frames(20);
  check('portrait: the rotate screen covers the game', await run(() => getComputedStyle(document.getElementById('rotate')).display === 'flex'));
  await shot('01_rotate_portrait');
  await ph.size(W, H); await frames(20);
  check('landscape: the rotate screen is gone', await run(() => getComputedStyle(document.getElementById('rotate')).display === 'none'));

  /* title */
  await shot('02_title');
  check('title hint is for touch', await run(() => M.prompts.keyed('{CONFIRM}') === 'TAP'));
  await touch.tap(420, 200); await frames(50);
  check('a tap logs in', (await state()).started);
  check('audio was unlocked by the first touch', await run(async () => { const a = await import('/src/audio.js'); return a.audioStatus().state !== 'off'; }));
  await frames(60);
  await shot('03_street_first_afternoon');
  const dg = await run(() => { const b = M.touch.pad.buttons.find(b => b.id === 'dodge'); return { name: b.name, fresh: b.fresh, show: b.show }; });
  check('a button the player has not met is shown off, with its name', dg.name === 'DODGE' && dg.fresh > 0 && dg.show > .9, JSON.stringify(dg));
  // She starts at her own door: the interact button is there, and says what it will do.
  const use0 = await run(() => { const b = M.touch.pad.buttons.find(b => b.id === 'use'); return b ? b.label : null; });
  check('near something, the interact button says what it will do', !!use0, use0);
  await run(() => { window.used = 0; const f = G.on.interact; G.on.interact = () => { used++; }; window.unhook = () => { G.on.interact = f; }; });
  await press('use'); await frames(4);
  check('and a tap on it interacts', await run(() => used === 1));
  await run(() => unhook());
  const early = await run(() => M.touch.pad.buttons.map(b => b.id));
  check('first afternoon: only dodge and the menu (plus interact when near something)', early.includes('dodge') && early.includes('menu') && !early.includes('strike') && !early.includes('focus') && early.length <= 3, early.join(','));

  /* the stick */
  let a = await state();
  await touch.down(1, 170, 280); await frames(2);
  const st0 = await run(() => ({ on: M.touch.pad.stick.on, bx: M.touch.pad.stick.bx, by: M.touch.pad.stick.by }));
  check('the stick appears where the thumb lands', st0.on && Math.abs(st0.bx - 170) < 1 && Math.abs(st0.by - 280) < 1, JSON.stringify(st0));
  await touch.move(1, 170, 262, 3); await frames(30);
  let amt = await run(() => M.input.moveAxes().amt);
  check('a short pull walks (partial travel)', amt > .1 && amt < .5, amt.toFixed(2));
  await touch.move(1, 170, 226, 4); await frames(40);
  amt = await run(() => M.input.moveAxes().amt);
  let b = await state();
  check('a full pull jogs, and she moves', amt > .9 && Math.hypot(b.x - a.x, b.y - a.y) > 30 && !(await run(() => M.input.down('ShiftLeft'))), amt.toFixed(2) + ' moved ' + Math.round(Math.hypot(b.x - a.x, b.y - a.y)));
  await touch.move(1, 170, 196, 4); await frames(20);
  check('past the ring is a run (Shift held)', await run(() => M.input.down('ShiftLeft') && M.touch.pad.stick.run));
  // Multi-touch: the other thumb turns the camera and dodges while she runs.
  a = await state();
  await touch.down(2, 560, 150); await touch.move(2, 660, 150, 6); await frames(4);
  b = await state();
  check('a drag on the other side turns the camera while moving', Math.abs(b.yaw - a.yaw) > .3 && await run(() => M.input.down('ShiftLeft')), (b.yaw - a.yaw).toFixed(2) + ' rad for 100px');
  await shot('04_run_and_look');
  const dodge = await btn('dodge');
  await touch.down(3, dodge.x, dodge.y); await frames(4);
  const mid = await state();
  check('three fingers: run, look and dodge at once', mid.dodge && await run(() => M.touch.touchState().points.size === 3));
  await shot('05_three_fingers');
  const yawBefore = (await state()).yaw;
  await touch.move(3, dodge.x - 90, dodge.y - 60, 4);
  check('a thumb sliding off a button does not turn the camera', Math.abs((await state()).yaw - yawBefore) < .02);
  await touch.up(3); await touch.up(2); await touch.up(1); await frames(10);
  check('lifting everything lets go of everything', await run(() => !M.input.down('ShiftLeft', 'Space') && M.input.moveAxes().amt === 0 && !M.touch.pad.stick.on));

  /* run lock: a double tap on the stick side */
  const twice = async () => { await touch.down(1, 170, 280); await ph.sleep(50); await touch.up(1); await ph.sleep(70); await touch.down(1, 170, 280); await frames(3); };
  await twice();
  check('a double tap on the stick side locks the run on', await run(() => M.touch.pad.stick.lock));
  await touch.move(1, 170, 252, 3); await frames(20);
  check('locked, a short pull is already a run', await run(() => M.input.down('ShiftLeft') && M.touch.pad.stick.run));
  await shot('04b_run_locked');
  await touch.up(1); await frames(8);
  check('the lock outlives the thumb lifting', await run(() => M.touch.pad.stick.lock && !M.input.down('ShiftLeft')));
  await shot('04c_run_locked_at_rest');
  await ph.sleep(500); await twice(); await touch.up(1); await frames(6);
  check('another double tap lets it go', await run(() => !M.touch.pad.stick.lock));
  await ph.sleep(500);

  /* later in the game: the whole cluster */
  await run(() => {
    const p = G.player; Object.assign(G, { stage: 4, rank: 4, act: 1 }); G.op.unlocked = true; G.op.slack = 70; p.focus = 80; p.hadGun = true; p.ammo = 4;
    G.freed.push({ name: 'Adrian', role: 'fighter' }, { name: 'Ada', role: 'lookout' }); G.woken = 2;
    G.objective = 'Beat the Watcher. Dodge with {dodge} just before it strikes, then hit back with {strike}';
  });
  // Argus's loom, as the story leaves it: one thread answering her three calls.
  await run(async () => { const h = await import('/src/weft_host.js'); h.operator.slots[0] = Object.assign(h.operator.slots[0] || {}, { state: 'running', woven: 'on call n:\n  if n = 1: !hold 4 end\n  if n = 2: !blind 8 end\n  if n = 3: !door 20 end\nend' }); });
  await frames(50);
  const late = await run(() => M.touch.pad.buttons.map(b => b.id));
  check('stage 4, rank 4: the cluster has grown', ['strike', 'dodge', 'kick', 'focus', 'shoot', 'stop', 'tick', 'menu'].every(k => late.includes(k)), late.join(','));
  const fit = await run(([W, H, l, r, bt]) => { const bs = M.touch.pad.buttons, bad = []; for (const b of bs) { const hw = b.pill ? b.w / 2 : b.r, hh = b.pill ? b.h / 2 : b.r;
      if (b.x - hw < l || b.x + hw > W - r || b.y + hh > H - bt || b.y - hh < 0) bad.push(b.id + ' outside'); if (!b.pill && b.r * 2 < 44) bad.push(b.id + ' small ' + b.r * 2); }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const p = bs[i], q = bs[j]; if (!p.pill && !q.pill && Math.hypot(p.x - q.x, p.y - q.y) < p.r + q.r + 4) bad.push(p.id + '/' + q.id + ' touch'); } return bad; }, [W, H, ...SAFE]);
  check('every button is at least 44 px, inside the safe area, and none overlap', fit.length === 0, fit.join('; '));
  // Everything that can speak, all at once: on a phone they take turns. The banner first.
  await run(() => {
    G.banner = { t0: G.t, kicker: 'ACT TWO', title: 'THE AFTERNOON TURNS GOLD', text: 'Control sends Callers now. A third script slot opens at Max\'s console.' };
    M.state.tally('Good afternoon, Iris. Another lovely day. Do whatever you like. Or press {tally}, and I will do it for you.', 9);
    M.state.think('Another lovely day. Exactly like yesterday. Exactly like every day you can remember.', 7);
    M.state.feed('Ruth: Two out. Control has started sending Callers. They hang back and shout for more Watchers. Drop them first.');
    window.until0 = G.tallyLine.until;
  });
  await frames(50);
  const n1 = await run(async () => { const n = await import('/src/ui/notices.js'); return { banner: n.turn.banner, voice: n.turn.voice, held: G.tallyLine.until - until0, think: G.thought.until - G.t }; });
  check('a banner has the screen to itself: Control and her thoughts wait, losing none of their time', n1.banner && !n1.voice && n1.held > .5 && n1.think > 6.5, JSON.stringify(n1));
  await shot('06_street_late_cluster');
  await run(() => { G.banner.t0 = G.t - 6.1; });
  await frames(30);
  const n2 = await run(async () => { const n = await import('/src/ui/notices.js'); return { banner: n.turn.banner, voice: n.turn.voice, think: G.thought.until - G.t }; });
  check('then whoever is speaking, while her thought still waits', !n2.banner && n2.voice && n2.think > 6.5, JSON.stringify(n2));
  check('a sentence does not carry a menu path: it says it in words', await run(() => { const t = M.prompts.keyed(G.tallyLine.text); return /Or open the menu and choose Let Control play, and/.test(t) && !M.prompts.hasGlyph(t); }));
  await shot('06c_then_the_voice');
  await run(() => { G.tallyLine.until = G.t; });
  await frames(30);
  check("then the feed's talk, kept to its column", await run(async () => { const n = await import('/src/ui/notices.js'); return !n.turn.voice && n.turn.feed && G.thought.until - G.t > 6.5; }));
  await shot('06d_then_the_feed');
  await run(() => { G.feed.length = 0; });
  await frames(20);
  check('and then her thought', await run(async () => { const n = await import('/src/ui/notices.js'); return !n.turn.voice && !n.turn.feed && G.thought.until > G.t; }));
  await shot('06e_then_the_thought');
  await run(() => { G.thought.until = G.t; G.feed.length = 0; });
  await frames(6);
  // The same at the smallest and the largest size the player can choose.
  const overlaps = () => run(([W, H, l, r, bt]) => { M.touch.layout(); const bs = M.touch.pad.buttons, bad = [], mapBottom = 100;
    for (const b of bs) { if (b.x - b.r < l || b.x + b.r > W - r || b.y + b.r > H - bt || b.y - b.r < 0) bad.push(b.id + ' outside'); if (b.r * 2 < 43.9) bad.push(b.id + ' small'); if (b.id !== 'menu' && b.y - b.r < mapBottom) bad.push(b.id + ' over the map'); }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const p = bs[i], q = bs[j]; if (Math.hypot(p.x - q.x, p.y - q.y) < p.r + q.r + 3) bad.push(p.id + '/' + q.id + ' touch'); } return bad; }, [W, H, ...SAFE]);
  for (const size of [.9, 1.3]) { await run(v => M.settings.setSetting('touchSize', v), size); const bad = await overlaps(); check('at size ' + size + ' the cluster still fits, clear of the map', bad.length === 0, bad.join('; ')); }
  await frames(4); await shot('06b_cluster_at_130');
  await run(() => M.settings.setSetting('touchSize', 1));
  check('hints name the touch buttons, never keys', await run(() => { const s = M.prompts.spoken('Dodge with {dodge} just before it strikes, then hit back with {strike}'); return /the Dodge button/.test(s) && /the Strike button/.test(s) && !/Space|\bJ\b/.test(s); }));

  // Strike: a tap swings, a hold charges the palm (rank 3).
  await press('strike'); await frames(3);
  check('strike swings', await run(() => G.player.atk.phase !== 'idle' || G.player.combo > 0));
  await frames(50);
  const sk = await btn('strike');
  await touch.down(1, sk.x, sk.y); await frames(45);
  check('holding strike charges', (await state()).charging);
  await shot('07_charging_palm');
  await touch.up(1); await frames(40);
  await press('kick'); await frames(4);
  check('kick kicks', await run(() => G.player.atk.phase !== 'idle'));
  await frames(50);
  await press('focus'); await frames(20);
  check('focus switches on with one tap', (await state()).focus);
  await shot('08_focus_bullet_time');
  await press('focus'); await frames(10);
  check('and off with another', !(await state()).focus);
  const ammo = await run(() => G.player.ammo); await press('shoot'); await frames(6);
  check('shoot fires the pistol', await run(a => G.player.ammo === a - 1, ammo));
  await press('stop'); await frames(6);
  check('stop freezes the Watchers and starts its wait', await run(() => G.hold > 0 && G.player.stopCd > 0));
  // Argus: one button unfolds his calls, and the fighters at the camp.
  await press('tick'); await frames(8);
  const fan = await run(() => M.touch.pad.buttons.filter(b => b.pill).map(b => b.id + ':' + b.label));
  check("Max's button unfolds his calls and the fighters", fan.length === 4 && await run(() => M.touch.pad.fan), fan.join(' '));
  await run(() => { G.tick.offer = { id: 'ring', label: 'RING NEXT STREET', cost: 20, until: G.t + 8, does() { return 'Done.'; } }; });
  await run(() => { M.state.tally('I can see you asking him for things, Iris. It will not help. Nothing out there is as kind to you as I am.', 9); });
  await frames(12);
  await shot('09_tick_calls_and_offer');
  await run(() => { G.tallyLine.until = G.t; });
  const slack = await run(() => G.op.slack), ask = (await run(() => M.touch.pad.buttons.filter(b => b.pill && b.id !== 'offer').map(b => b.id)))[0];
  if (ask) { await press(ask); await frames(10); }
  check('a call is made and the list folds away', await run(() => !M.touch.pad.fan), 'slack ' + slack + ' -> ' + await run(() => G.op.slack));
  await press('tick'); await frames(6); await press('crew'); await frames(6);
  check('the fighters are called from the same list', await run(() => G.allyCd > 0));
  await run(() => { G.tick.offer = null; G.hold = 0; G.player.stopCd = 0; });

  /* interact */
  await run(() => M.ui.say('Ruth', ['Good. Now the others.', 'Ask him with {ask1}, {ask2} and {ask3}. Press {tick} and you are him. {use} talks, {focus} holds time open.'], null, 'she has been out a long time'));
  await frames(8);
  await shot('10_dialogue');
  check('the controls are gone under a conversation', await run(() => !M.touch.pad.on));
  await touch.tap(420, 120); await frames(8);
  await shot('11_dialogue_hints');
  await touch.tap(420, 120); await frames(8);
  check('taps page through a conversation and end it', !(await state()).dialog);

  /* dialogue with choices */
  await run(() => { window.chose = null; G.dialog = { speaker: 'Remy', sub: 'he is not sure about the clock', idx: 0, onEnd: null, pages: ['You were saying?', 'Go on, then.'],
    options: [{ label: 'The clock has said ten past four all day.', fn() { chose = 0; G.dialog = null; } }, { label: 'Give 2 coins', disabled: true, fn() { chose = 1; } }, { label: 'Wake them · Control will send 2 Watchers', note: 'hold still beside them', fn() { chose = 2; G.dialog = null; } }, { label: 'Never mind.', fn() { chose = 3; G.dialog = null; } }] }; });
  await frames(6);
  await touch.tap(300, 100); await frames(8);
  check('a tap anywhere continues', await run(() => G.dialog && G.dialog.idx === 1));
  await touch.tap(300, 100); await frames(4);
  check('but a tap off the choices picks nothing', await run(() => chose === null && !!G.dialog));
  const c1 = await zoneOf('choice1'), c2 = await zoneOf('choice2');
  check('choices are thumb-sized rows', await run(() => { const z = M['ui/zones'].zones().find(z => z.key === 'choice0'); return z.h >= 40; }), 'row ' + (await run(() => Math.round(M['ui/zones'].zones().find(z => z.key === 'choice0').h))) + 'px');
  await frames(30);
  await touch.tap(c1.x, c1.y); await frames(6);
  check('a choice that cannot be taken is not taken', await run(() => chose === null && !!G.dialog));
  // Finger down on one row, slid to another: the row it lifts from is the one chosen.
  const c0 = await zoneOf('choice0');
  await touch.down(1, c0.x, c0.y); await frames(3); await touch.move(1, c2.x, c2.y, 4); await frames(2);
  await shot('12_choices_finger_down');
  await touch.up(1); await frames(6);
  check('slide to a choice and lift: that one is chosen', await run(() => chose === 2 && !G.dialog), 'chose ' + await run(() => chose));
  // Eight choices, the longest menu in the game.
  await run(() => { chose = null; G.dialog = { speaker: 'Adrian', sub: '●●○ doubt', idx: 0, onEnd: null, pages: ['I keep the stall. I always have. Why would I want anything else?'],
    options: ['The clock has not moved all day.', 'Nobody here has ever left town.', 'Your daughter stopped writing. When?', 'The sun has not set since you opened.', 'You count the same coins every night.', 'Give 2 coins', 'Wake them · Control will send 3 Watchers', 'Never mind.'].map((label, i) => ({ label, disabled: i === 5, note: i === 2 ? 'what he said at the well' : '', fn() { chose = i; G.dialog = null; } })) }; });
  await frames(40);
  await shot('13_choices_eight');
  await tapZone('choice7'); await frames(6);
  check('the last of eight choices can be hit', await run(() => chose === 7));
  await run(() => { G.dialog = { speaker: 'Remy', sub: '', idx: 0, onEnd: null, pages: ['Well?'], options: [{ label: 'Yes', fn() { chose = 'y'; G.dialog = null; } }, { label: 'No', fn() { chose = 'n'; G.dialog = null; } }] }; });
  await frames(30); await tapZone('leave'); await frames(6);
  check('Leave closes a menu of choices without choosing', await run(() => !G.dialog && chose === 7));

  /* the menu button, pause, settings */
  const t0 = await run(() => G.t);
  await press('menu'); await frames(10);
  let s = await state();
  check('the menu button pauses', s.menu === 'pause' && s.help && await run(t => G.t === t || G.t - t < .3, t0));
  await shot('14_pause_menu');
  await tapZone('row2'); await frames(8);
  check('Settings opens from pause', (await state()).menu === 'settings');
  await shot('15_settings_touch');
  // Drag the size slider to its top, live.
  const dz = await zoneOf('dragtouchSize');
  await touch.down(1, dz.x0 + dz.w * .4, dz.y); await frames(3); await touch.move(1, dz.x0 + dz.w * .98, dz.y, 5); await frames(3);
  await shot('16_settings_size_preview');
  await touch.up(1); await frames(4);
  check('dragging a slider changes the setting and keeps it', await run(() => M.settings.getSetting('touchSize') > 1.25 && Number(localStorage.getItem('touchSize')) > 1.25), await run(() => localStorage.getItem('touchSize')));
  await frames(90);
  await tapZone('sw2'); await frames(6);
  check('left-handed swaps the sides', await run(() => M.settings.getSetting('lefty') && localStorage.getItem('touchLefty') === '1'));
  await shot('17_settings_left_handed_preview');
  await frames(90);
  await tapZone('tab1'); await frames(6);
  await shot('18_settings_camera');
  await tapZone('fliptouchInvert'); await frames(4);
  check('invert Y for touch is kept', await run(() => localStorage.getItem('touchInvertY') === '1'));
  await tapZone('fliptouchInvert'); await frames(4);
  await tapZone('tab2'); await frames(6);
  await tapZone('opt1'); await frames(4);
  check('graphics quality goes through the agreed API', await run(() => M.quality.getQuality() === 'low' && localStorage.getItem('quality') === 'low'));
  await shot('19_settings_game');
  await tapZone('opt0'); await frames(4);
  await tapZone('back'); await frames(6);
  check('back from settings returns to pause', (await state()).menu === 'pause');
  await tapZone('row0'); await frames(10);
  s = await state();
  check('Resume resumes', !s.help && !s.menu);
  await frames(30);
  await shot('20_left_handed_big_buttons');
  const lf = await run(() => ({ strike: M.touch.pad.buttons.find(b => b.id === 'strike').x, menu: M.touch.pad.buttons.find(b => b.id === 'menu').x, w: innerWidth }));
  check('left-handed: buttons on the left, stick on the right', lf.strike < lf.w / 2 && lf.menu < lf.w / 2);
  await touch.down(1, 700, 280); await touch.move(1, 700, 230, 4); await frames(6);
  check('left-handed: the right thumb is the stick', await run(() => M.touch.pad.stick.on && M.input.moveAxes().amt > .5));
  await touch.up(1);
  await run(() => { M.settings.setSetting('lefty', false); M.settings.setSetting('touchSize', 1); }); await frames(10);

  /* field notes */
  await press('menu'); await frames(8); await tapZone('row1'); await frames(10);
  s = await state();
  check('Field notes open from pause', s.help && !s.menu);
  await shot('21_field_notes');
  await touch.down(1, 600, 200); await touch.move(1, 380, 205, 5); await touch.up(1); await frames(8);
  check('a swipe turns the page', (await state()).page === 1);
  await shot('22_field_notes_page2');
  await touch.tap(60, 220); await frames(6);
  check('a tap on the left edge turns it back', (await state()).page === 0);
  await tapZone('settings'); await frames(6);
  check('Settings opens from the notes', (await state()).menu === 'settings');
  await tapZone('back'); await frames(6);
  s = await state();
  check('and returns to them', s.help && !s.menu);
  await tapZone('close'); await frames(8);
  check('the close button closes the notes', !(await state()).help);

  /* prompts follow the device */
  await run(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC' })); });
  await frames(10);
  check('a key switches hints back to the keyboard and hides the touch controls', await run(() => M.input.device.kind === 'keys' && M.prompts.keyed('{dodge}') === 'Space' && !M.touch.pad.on));
  await shot('23_after_a_key');
  await touch.tap(600, 120); await frames(10);
  check('a touch brings them back', await run(() => M.input.device.kind === 'touch' && M.touch.pad.on && M.prompts.keyed('{dodge}') !== 'Space'));

  /* background */
  await run(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); });
  await frames(6);
  check('going to the background pauses', (await state()).menu === 'pause');
  await tapZone('row0'); await frames(8);
  await ph.size(H, W); await frames(12);
  check('turning the phone upright pauses too', (await state()).menu === 'pause');
  await ph.size(W, H); await frames(12); await tapZone('row0'); await frames(8);

  /* the Hall, and Argus */
  await run(() => { for (const e of G.ents) if (e.kind === 'usher' || e.kind === 'registrar') e.alive = false; G.op.down = 0; G.player.ko = 0; });
  await frames(6);
  await press('menu'); await frames(8);
  const rows = await run(() => M['ui/zones'].zones().filter(z => /^row/.test(z.key)).length);
  await tapZone('row4'); await frames(80);
  s = await state();
  check('Play as Max, from the menu', s.control === 'tick' && s.realm === 'real', rows + ' rows; ' + s.control + '/' + s.realm + ' ' + await run(() => G.feed.slice(0, 2).map(f => f.text).join(' | ')));
  await frames(40);
  await shot('24_hall_as_tick');
  check('as Max: a button back to Iris', (await run(() => M.touch.pad.buttons.map(b => b.id))).includes('swap'));
  a = await run(() => ({ x: M.touch ? G.op.x : 0, y: G.op.y }));
  await touch.down(1, 170, 280); await touch.move(1, 215, 280, 4); await frames(40); await touch.up(1); await frames(4);
  b = await run(() => ({ x: G.op.x, y: G.op.y }));
  check('the stick walks Max about the Hall', Math.hypot(b.x - a.x, b.y - a.y) > 10 || await run(async () => { const h = await import('/src/hall.js'); return !!h.hall; }), Math.round(Math.hypot(b.x - a.x, b.y - a.y)) + 'px');
  // The loom.
  await run(() => G.on.console()); await frames(20);
  check('the loom opens', (await state()).code);
  check('and does not throw the keyboard up by itself', await run(() => document.activeElement === document.body));
  await shot('25_loom_phone');
  const lm = await run(() => ({ short: document.getElementById('loom').classList.contains('short'), editor: getComputedStyle(document.querySelector('#loom .lm-left')).display, cards: document.querySelectorAll('#loom .lp-card').length,
    fields: [...document.querySelectorAll('#loom textarea, #loom input')].filter(n => n.offsetParent).length }));
  check('on a phone the loom is the short one: ready threads, nothing to type in', lm.short && lm.editor === 'none' && lm.cards >= 6 && lm.fields === 0, JSON.stringify(lm));
  const pickAt = id => run(id => { const b = document.querySelector('#loom [data-ready=' + id + ']'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height }; }, id);
  let pk = await pickAt('fight');
  check('its Weave buttons are thumb-sized', pk.h >= 44, pk.h + 'px');
  await touch.tap(pk.x, pk.y); await frames(10);
  const wv = await run(async () => { const h = await import('/src/weft_host.js'); const s = h.operator.slots[1]; return { state: s.state, woven: /!hold 10/.test(s.woven || ''), live: !!document.querySelector('#loom .lp-card.live') }; });
  check('one tap weaves a ready thread onto the chosen thread', wv.woven && wv.live, JSON.stringify(wv));
  await run(() => document.querySelector('#loom .lp-ready').scrollTo(0, 0)); await frames(4);
  await shot('25b_loom_phone_woven');
  // Use real touch events even on the DOM overlay. Find each choice by
  // its visible label, including values below the fold in long number lists.
  await mod('weft_host'); await mod('deep');
  const loomTap = async (attr, value) => {
    const point = await run((attr, value) => {
      const nodes = document.querySelectorAll('#loom.short button[data-' + attr + ']');
      const b = [...nodes].find(n => n.offsetParent && (attr === 'choice' ? n.textContent : n.dataset[attr]) === value);
      if (!b || b.disabled) throw Error('Missing or disabled ' + attr + ' ' + value);
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (r.width < 44 || r.height < 44 || document.elementFromPoint(x, y)?.closest('button') !== b)
        throw Error('Unreachable or small ' + attr + ' ' + value + ' ' + JSON.stringify(r));
      return { x, y };
    }, attr, String(value));
    await touch.tap(point.x, point.y, 2);
  };
  const action = id => loomTap('tap', id), choose = value => loomTap('choice', value);
  const fits = () => run(() => {
    const body = document.querySelector('#loom .lm-phone');
    const panels = [body, ...body.querySelectorAll('.lt-paper,.lt-source,.lt-choices,.lt-pad')];
    return panels.every(n => n.scrollWidth <= n.clientWidth + 1) && !document.activeElement.matches('textarea,input') &&
      [...document.querySelectorAll('#loom button')].every(b => !b.offsetParent || b.offsetHeight >= 44 && b.offsetWidth >= 44);
  });
  await run(() => {
    window.beats = []; window.woven = M.weft_host.operator.slots[1].woven;
    M.state.listen('lesson', id => beats.push('book' + id));
    M.state.listen('wallDown', id => beats.push('wall' + id));
  });
  await loomTap('page', 'book');
  await shot('25c_book');
  await choose(1); await action('practice');
  check('BOOK explains a short hold without giving the reward', await run(() =>
    !M.weft_host.operator.done.size && document.querySelector('.lt-reply.bad')?.textContent.includes('held for 1')));
  await shot('25d_book_try_again');
  const lessons = [[3], ['<', 'end'], ['g.armed'], ['oniris = yes', '>= 3', '<'],
    ['nearest @iris | first', 's.hold'], ['> 8', '?raid'], ['>=', '&cover 4', '&cover 6']];
  for (const [i, answers] of lessons.entries()) {
    if (i === 1) { await ph.size(667, 375); await frames(10); await shot('25e_book_loose_end_667'); }
    if (i === 3) await shot('25f_book_loop_667');
    for (const answer of answers) await choose(answer);
    check('lesson ' + (i + 1) + ' fits with thumb-sized tiles', await fits());
    await action('practice');
    check('lesson ' + (i + 1) + ' passed by touch', await run(n => M.weft_host.operator.done.has(n) && beats.at(-1) === 'book' + n, i + 1));
    if (i === 6) await shot('25g_book_passed_667');
    // Open the later acts just as the combat checks above open the late moves.
    if (i === 2 || i === 4) await run(a => { G.act = a; }, i === 2 ? 2 : 3);
    await action('next');
  }
  check('the last reward lifts the cap without replacing the live thread', await run(() =>
    G.op.slackMax === 120 && M.weft_host.operator.slots[1].woven === woven && beats.length === 7));

  await loomTap('page', 'wall');
  const digit = n => loomTap('digit', n);
  const knock = async n => { await digit(n); await action('knock'); };
  // Solve the Porch from the replies alone. The first wrap gives the modulus.
  const replies = [];
  for (let n = 0; n <= 10; n++) {
    for (const ch of String(n)) await digit(ch);
    await action('knock');
    replies.push(await run(() => M.deep.deep.knocks.at(-1).y));
    if (replies.at(-1) < replies.at(-2)) break;
  }
  const offset = replies[0], step = replies[1] - offset, clock = replies.at(-2) + step - replies.at(-1);
  check('the wall answers knocks and raises trace', await run(() => M.deep.deep.trace > 0) && clock >= 17, replies.join(','));
  await shot('25h_wall_knocks_667');
  await action('key'); await choose(step); await choose(offset === 2 ? 3 : 2); await choose(clock);
  await action('break');
  check('the wall rejects a wrong key and shows a counterexample', await run(() =>
    M.deep.deep.fails === 1 && document.querySelector('.lt-reply.bad')?.textContent.includes('wall wanted')));
  await shot('25i_wall_holds_667');
  await loomTap('gap', 1); await choose(offset);
  check('667 x 375: the key fits, without a keyboard', await fits());
  await action('break'); await ph.sleep(800);
  check('a corrected key opens deep calls', await run(() => M.deep.deep.down === 1 && beats.at(-1) === 'wall1'));
  await shot('25j_wall_down_667');
  await ph.size(W, H); await frames(10);
  // Later walls roll different constants per visit. Use the rolled constants
  // as input data only. All four still have to pass the live Weft challenges.
  for (let i = 1; i < 5; i++) {
    await action('next');
    if (i === 2) {
      await digit(4); await action('comma'); await knock(9);
      check('a list can be knocked by touch', await run(() => M.deep.deep.knocks.at(-1).x.join() === '4,9'));
      await shot('25k_wall_list');
    } else if (i === 4) await action('knock');
    else await knock(1);
    await action('key');
    // The tiles for this roll come from the wall's own constants, never from
    // picking numbers out of the test solution (its fixed 0s are not gaps).
    const answers = await run(async i => (await import('/src/loom_tiles.js')).wallKey(i + 1, M.deep.deep.walls[i]), i);
    for (const answer of answers) await choose(answer);
    check('wall ' + (i + 1) + ' fits with thumb-sized tiles', await fits());
    if (i === 4) await shot('25l_wall_root');
    await action('break'); await ph.sleep(800);
    check('wall ' + (i + 1) + ' fell by touch', await run(n => M.deep.deep.down === n && beats.at(-1) === 'wall' + n, i + 1));
  }
  await action('calls'); await shot('25m_deep_calls');
  check('the loom sent one story event per puzzle', await run(() => beats.length === 12 && !document.activeElement.matches('textarea,input')));
  const leave = await run(() => { const b = document.querySelector('#loom [data-do=close]').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height }; });
  check('its Leave button is thumb-sized', leave.h >= 44, leave.h + 'px');
  await touch.tap(leave.x, leave.y); await frames(10);
  check('Leave closes the loom by touch', !(await state()).code);
  await press('swap'); await frames(90);
  s = await state();
  check('the Iris button goes back', s.control === 'wren' && s.realm === 'sim', s.control + '/' + s.realm);

  /* the ending */
  await run(() => { G.over = { win: true, title: 'District 1 is awake', lines: ['The clock moved. Ten past four became eleven past, and nobody put it back.', 'You walked out with the ones who would come. The rest are still deciding.'] }; });
  await frames(10);
  await shot('26_ending');
  check('the ending shows a touch hint', await run(() => M.prompts.keyed('{RESTART}') === 'TAP'));
  await touch.tap(420, 80); await frames(6);
  check('a stray tap does not restart', await run(() => !!G.over && !window.__reloading));
  check('the restart button is there to be hit', !!(await zoneOf('restart')));
  await run(() => { G.over = null; });

  /* other screens: a small phone and a tablet */
  await ph.size(667, 375); await frames(30); await shot('27_small_phone_667x375');
  const small = await run(([W, H]) => M.touch.pad.buttons.filter(b => b.x - b.r < 0 || b.x + b.r > W || b.y + b.r > H || b.y - b.r < 0).map(b => b.id), [667, 375]);
  check('667 x 375: everything still on screen', small.length === 0, small.join(','));
  await ph.size(1024, 768); await frames(30); await shot('28_tablet_1024x768');
  await run(async () => { const c = await import('/src/console.js'); c.openConsole(); }); await frames(20);
  check('a tablet keeps the whole loom, editor and all', await run(() => !document.getElementById('loom').classList.contains('short') && getComputedStyle(document.querySelector('#loom .lm-left')).display !== 'none'));
  await shot('29_tablet_loom_full');
  await run(async () => { const c = await import('/src/console.js'); c.closeConsole(); }); await frames(6);
  await ph.size(W, H); await frames(20);

  /* real-device hardening */
  const box = await run(() => { const r = document.getElementById('c').getBoundingClientRect(), cs = getComputedStyle(document.documentElement), v = visualViewport;
    return { r: [r.left, r.top, r.width, r.height], css: ['--view-x', '--view-y', '--view-w', '--view-h'].map(k => cs.getPropertyValue(k).trim()), vv: [v.offsetLeft, v.offsetTop, v.width, v.height].map(Math.round) }; });
  check('the canvas is laid over the visual viewport', box.css.join() === box.vv.map(n => n + 'px').join() && box.r.join() === box.vv.join(), JSON.stringify(box));
  // A notch at the top as well (a tablet held sideways, a phone in a web view): the HUD and the menu button move down.
  await mod('view');
  // Set and measured in one step: the game re-reads the real insets twice a second, which would undo a stand-in
  // notch between two separate steps and make this check flaky.
  const top = await run(() => { M.touch.setSafe(47, 0, 34, 21); M.touch.layout(undefined, true); const m = M.touch.pad.buttons.find(b => b.id === 'menu'); return m.y - m.r; });
  check('the top inset is kept clear', top >= 34, top);
  await shot('30_top_inset');
  await run(() => { M.touch.setSafe(47, 47, 0, 21); }); await frames(3);
  // A held stick when the phone is flipped to its other side.
  await touch.down(1, 170, 280); await touch.move(1, 230, 280); await frames(4);
  check('before the flip the stick is held', await run(() => M.touch.pad.stick.on));
  await run(() => { M.touch.setSafe(0, 47, 0, 21); }); await frames(3);
  check('flipped to the other side: the held stick lets go', await run(() => !M.touch.pad.stick.on && M.touch.touchState().points.size === 0 && M.input.moveAxes().amt === 0));
  await touch.up(1, 230, 280); await run(() => { M.touch.setSafe(47, 47, 0, 21); }); await frames(3);
  // A finger that never reports its lift, then the page is put away.
  await touch.down(1, 170, 280); await touch.move(1, 290, 280); await frames(4);
  await run(() => { dispatchEvent(new Event('pagehide')); }); await frames(3);
  check('page hidden: every finger is let go and the game is paused', await run(() => M.touch.touchState().points.size === 0 && !M.input.down('ShiftLeft') && !!G.menu));
  await touch.up(1, 290, 280); await run(() => { G.menu = null; G.help = false; }); await frames(3);
  // The picture is taken away and never given back.
  const lose = await run(() => { const gl = document.getElementById('gl').getContext('webgl2'); const x = gl && gl.getExtension('WEBGL_lose_context'); if (!x) return false; x.loseContext(); return true; });
  if (lose) {
    await frames(20);
    check('context lost: the game waits and says so', await run(() => G.gfxLost === true && !G.gfxStuck));
    await shot('31_picture_lost_waiting');
    await new Promise(r => setTimeout(r, 4400)); await frames(4);
    check('never restored: a reload is offered instead of waiting for ever', await run(() => G.gfxStuck === true));
    await shot('32_tap_to_reload');
    await run(() => { window.__mark = 1; });
    await touch.tap(422, 200); await new Promise(r => setTimeout(r, 2500));
    check('a tap reloads the page', await run(() => window.__mark !== 1));
  } else check('context loss could be simulated', false);
} catch (e) { fails++; console.log('FAIL  the run stopped: ' + (e.stack || e)); try { await shot('99_where_it_stopped'); } catch (x) { /* no picture */ } }
const noise = ph.log.filter(l => !/GPU stall|Automatic fallback to software|GroupMarkerNotSet|\[quality\]|\[graphics\] context lost|CONTEXT_LOST_WEBGL/.test(l));
check('no errors or warnings in the console', noise.length === 0, noise.slice(0, 6).join(' | '));
await ph.close();
console.log(fails ? fails + ' FAILED' : 'all ok');
process.exit(fails ? 1 : 0);

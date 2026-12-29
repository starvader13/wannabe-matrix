// Launch analytics (src/analytics.js, src/config.js): anonymous PostHog events, off unless a key is set on a real site
// with no Do Not Track / GPC and the player's setting on; a queue flushed in batches by fetch or sendBeacon; no
// cookies; track never throws; and the hooks fire at the right moments in headless runs of the real game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
registerHooks({ resolve: (id, ctx, next) => id === 'three' ? { shortCircuit: true, url: new URL('../vendor/three/three.module.js', import.meta.url).href } : next(id, ctx) });

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) } });
const S = new URL('../src/', import.meta.url).href;
const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const AN = await import(S + 'analytics.js');
const CFG = await import(S + 'config.js');
const { setSetting, getSetting, SETTINGS } = await import(S + 'settings.js');
const { G } = await import(S + 'state.js');

const SITE = { node: false, host: 'play.example.com', prod: true, dnt: false, gpc: false };
const on = (env = SITE) => AN.__analytics({ key: 'phc_test', host: 'https://us.i.posthog.com', env: { ...env }, reset: true });
const off = () => AN.__analytics({ key: '', host: CFG.POSTHOG_HOST, env: null, reset: true });
function stubNet() {
  const posts = [], beacons = [];
  const was = { fetch: globalThis.fetch, nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  globalThis.fetch = (url, init) => { posts.push({ url, init }); return Promise.resolve({ ok: true }); };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { sendBeacon: (url, body) => { beacons.push({ url, body }); return true; } } });
  return { posts, beacons, restore() { globalThis.fetch = was.fetch; if (was.nav) Object.defineProperty(globalThis, 'navigator', was.nav); else delete globalThis.navigator; } };
}

test('config: the key is empty or a public PostHog project key, the host is a PostHog cloud ingestion host', () => {
  assert.match(CFG.POSTHOG_KEY, /^(|phc_[A-Za-z0-9]{20,})$/);
  assert.match(CFG.POSTHOG_HOST, /^https:\/\/(us|eu)\.i\.posthog\.com$/);
  assert.match(src('config.js'), /owner/i);
});

test('off: no key, node tests, localhost and friends, Do Not Track, GPC, or the setting off', () => {
  off();
  assert.equal(AN.offWhy(), 'nokey', 'no key means off');
  AN.__analytics({ key: 'phc_test', env: null });
  assert.equal(AN.offWhy(), 'node', 'under node tests');
  // Private network addresses too: a phone on the same Wi-Fi testing the game must send nothing.
  for (const host of ['localhost', '127.0.0.1', 'game.localhost', 'between.test', '', '[::1]', '0.0.0.0', '192.168.1.20', '10.0.0.5', '172.20.1.1', 'mac.local']) {
    on({ ...SITE, host }); assert.equal(AN.offWhy(), 'local', host || '(no host)');
  }
  on({ ...SITE, prod: false }); assert.equal(AN.offWhy(), 'dev', 'not a deployment (src/env.js PROD off)');
  on({ ...SITE, dnt: true }); assert.equal(AN.offWhy(), 'dnt');
  on({ ...SITE, gpc: true }); assert.equal(AN.offWhy(), 'gpc');
  on(); assert.equal(AN.offWhy(), '', 'a real site with a key');
  assert.ok(SETTINGS.includes('shareData')); assert.equal(getSetting('shareData'), true, 'on by default');
  setSetting('shareData', false); assert.equal(AN.offWhy(), 'setting');
  // Off: nothing is queued and nothing is written to the browser, not even the id.
  mem.delete('bt.anon'); AN.track('game_open', { device: 'desktop' });
  assert.equal(AN.__analytics().q.length, 0); assert.ok(!mem.has('bt.anon'));
  setSetting('shareData', true);
  off();
});

test('the switch is in Settings › PROGRESS, with its one-line note, before the delete that stays last', async () => {
  const menu = await import(S + 'ui/menu.js');
  const { useDevice } = await import(S + 'input.js');
  useDevice('keys'); G.stage = 4; G.realm = 'sim';
  menu.openSettings('notes'); G.menu.tab = menu.settingsTabs().indexOf('PROGRESS');
  const said = [];
  const rec = new Proxy({ measureText: s => ({ width: String(s).length * 7 }), createLinearGradient: () => ({ addColorStop() {} }), fillText: s => said.push(String(s)), getTransform: () => ({ d: 1 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  menu.drawMenu(rec, 1000, 640, 1);
  const i = said.indexOf(menu.SHARE_DATA[0]);
  assert.ok(i >= 0, 'the row: ' + said.join(' | '));
  assert.ok(said.includes(menu.SHARE_DATA[1]), 'its note');
  assert.ok(said.includes('Privacy note'));
  assert.ok(said.indexOf('Delete saved progress') > i, 'the delete stays last');
  // Toggled like any switch (Enter on the row): the setting follows.
  const { pressed, endFrame } = await import(S + 'input.js');
  const rows = said.filter(s => ["Forget pages I've read", menu.SHARE_DATA[0], 'Privacy note', 'Delete saved progress'].includes(s) || /^Wipe what/.test(s));
  G.menu.sel = rows.indexOf(menu.SHARE_DATA[0]);
  pressed.add('Enter'); menu.updateMenu(); endFrame();
  assert.equal(getSetting('shareData'), false, 'Enter turns it off');
  pressed.add('Enter'); menu.updateMenu(); endFrame();
  assert.equal(getSetting('shareData'), true, 'and on again');
  G.menu = null; G.help = false;
});

test('events queue, and flush in one batch by fetch (text/plain, no credentials) or sendBeacon as the page goes', () => {
  const net = stubNet();
  try {
    on();
    AN.track('game_open', { device: 'touch', screen: 'phone', lite: true });
    AN.track('story_step', { step: 2, min: 3 });
    const A = AN.__analytics();
    assert.equal(A.q.length, 2); assert.equal(net.posts.length, 0, 'nothing is sent at once');
    assert.ok(A.timer, 'a flush is due');
    assert.equal(AN.flush(), true);
    assert.equal(net.posts.length, 1); assert.equal(A.q.length, 0); assert.equal(A.timer, null);
    const { url, init } = net.posts[0], body = JSON.parse(init.body);
    assert.equal(url, 'https://us.i.posthog.com/batch/');
    assert.equal(init.method, 'POST'); assert.equal(init.credentials, 'omit'); assert.equal(init.keepalive, true);
    assert.equal(init.headers['Content-Type'], 'text/plain', 'a simple request: no CORS preflight');
    assert.equal(body.api_key, 'phc_test');
    assert.deepEqual(body.batch.map(e => e.event), ['game_open', 'story_step']);
    const e = body.batch[0];
    assert.equal(e.properties.device, 'touch'); assert.equal(e.properties.lite, true);
    assert.equal(e.properties.$process_person_profile, false, 'no person profiles');
    assert.match(e.properties.distinct_id, /^[\w-]{8,64}$/); assert.equal(e.properties.distinct_id, mem.get('bt.anon'), 'the random id, kept in localStorage');
    assert.ok(!Number.isNaN(Date.parse(e.timestamp)));
    assert.equal(AN.flush(), false, 'an empty queue sends nothing');
    // The page going away: sendBeacon carries it.
    AN.track('quit', { stage: 4, min: 12 });
    assert.equal(AN.flush(true), true);
    assert.equal(net.beacons.length, 1); assert.equal(net.posts.length, 1);
    assert.equal(net.beacons[0].url, 'https://us.i.posthog.com/batch/');
    // Capped: about 50 queued, the rest dropped quietly.
    for (let i = 0; i < 80; i++) AN.track('lesson', { id: 'x' + i, result: 'pass' });
    assert.equal(A.q.length, AN.LIMITS.queue);
    // The setting turned off before the flush: the queue is dropped, not sent.
    setSetting('shareData', false); assert.equal(AN.flush(), false); assert.equal(A.q.length, 0); assert.equal(net.posts.length, 1);
    setSetting('shareData', true);
    // EU host, trailing slash: the same endpoint shape.
    AN.__analytics({ host: 'https://eu.i.posthog.com/' }); AN.track('perf', { fps: '53+' }); AN.flush();
    assert.equal(net.posts.at(-1).url, 'https://eu.i.posthog.com/batch/');
  } finally { net.restore(); off(); }
});

test('a failed post is dropped silently; props stay small and flat', async () => {
  const net = stubNet();
  try {
    on();
    globalThis.fetch = () => Promise.reject(new Error('offline'));
    AN.track('trial', { id: 'five-clean', grade: 2 });
    assert.equal(AN.flush(), true); assert.equal(AN.__analytics().q.length, 0, 'not kept for a retry');
    await new Promise(r => setTimeout(r, 5));               // (an unhandled rejection would fail the test run)
    globalThis.fetch = () => { throw new Error('blocked'); };
    AN.track('trial', { id: 'x' });
    assert.equal(AN.flush(), false);
    globalThis.fetch = (u, init) => { net.posts.push({ u, init }); return Promise.resolve({}); };
    AN.track('x', { s: 'y'.repeat(500), o: { deep: 1 }, f: () => 1, n: NaN, i: Infinity, b: false, k: 1.23456, ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['p' + i, i])) });
    AN.flush();
    const p = JSON.parse(net.posts.at(-1).init.body).batch[0].properties;
    assert.equal(p.s.length, AN.LIMITS.text); assert.ok(!('o' in p) && !('f' in p) && !('n' in p) && !('i' in p));
    assert.equal(p.b, false); assert.equal(p.k, 1.23);
    assert.ok(Object.keys(p).filter(k => !/^(\$|distinct_id|session)/.test(k)).length <= AN.LIMITS.keys);
  } finally { net.restore(); off(); }
});

test('no cookies: nothing touches document.cookie, and the source never names it', () => {
  const net = stubNet(), writes = [];
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { hidden: false, addEventListener() {}, get cookie() { writes.push('read'); return ''; }, set cookie(v) { writes.push(v); } } });
  try {
    on();
    AN.track('game_open', { device: 'desktop' }); AN.trackError(new Error('boom')); AN.flush(); AN.track('quit', {}); AN.flush(true);
    assert.deepEqual(writes, []);
    assert.ok(!/cookie/i.test(src('analytics.js').replace(/\/\/.*$/gm, '')), 'no cookie in the code (comments aside)');
  } finally {
    if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document;
    net.restore(); off();
  }
});

test('track never throws: odd names and props, storage, crypto and network all failing', () => {
  const net = stubNet();
  const ls = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    on();
    const evil = {}; Object.defineProperty(evil, 'boom', { enumerable: true, get() { throw new Error('getter'); } });
    const loop = {}; loop.self = loop;
    for (const [n, p] of [[undefined, undefined], [null, null], [{}, 5], [Symbol('s'), 'x'], ['a', evil], ['b', loop], ['c', { big: 10n }], ['d', new Proxy({}, { ownKeys() { throw new Error('keys'); } })]])
      assert.doesNotThrow(() => AN.track(n, p));
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } } });
    AN.__analytics({ reset: true });
    assert.doesNotThrow(() => AN.track('game_open', {}));
    globalThis.fetch = () => { throw new Error('csp'); };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { sendBeacon() { throw new Error('beacon'); } } });
    assert.doesNotThrow(() => AN.flush()); AN.track('quit', {}); assert.doesNotThrow(() => AN.flush(true));
    assert.doesNotThrow(() => AN.trackError(undefined)); assert.doesNotThrow(() => AN.trackError({ get message() { throw new Error('x'); } }));
    assert.doesNotThrow(() => AN.perfTick(NaN, true, () => { throw new Error('q'); }));
    // And it is quick: a thousand calls with the queue full cost next to nothing.
    const t0 = performance.now(); for (let i = 0; i < 1000; i++) AN.track('lesson', { id: 'l', result: 'pass' });
    assert.ok(performance.now() - t0 < 100, 'cheap');
  } finally { Object.defineProperty(globalThis, 'localStorage', ls); net.restore(); off(); }
});

test('errors: message and file:line only, five a visit; perf: one coarse bucket after 60 s of play', () => {
  const net = stubNet();
  try {
    on();
    const err = new Error('x is undefined\n  more'); err.stack = 'Error: x\n    at f (https://play.example.com/src/story.js?v=3:812:9)';
    AN.trackError(err);
    const e = AN.__analytics().q[0];
    assert.equal(e.event, 'error'); assert.equal(e.properties.msg, 'x is undefined'); assert.equal(e.properties.at, 'story.js:812');
    AN.trackError('Script error.', 'https://play.example.com/src/main.js#x', 40);
    assert.equal(AN.__analytics().q[1].properties.at, 'main.js:40');
    for (let i = 0; i < 10; i++) AN.trackError(new Error('again ' + i));
    assert.equal(AN.__analytics().q.filter(q => q.event === 'error').length, AN.LIMITS.errors);
    AN.__analytics({ reset: true });
    let t = 0; AN.perfTick(t, true);
    for (let i = 0; i < 30 * 30; i++) { t += 1000 / 30; AN.perfTick(t, true); }      // 30 s at 30 fps
    t += 5000; AN.perfTick(t, true);                                                                 // a gap: not timed
    for (let i = 0; i < 30 * 40; i++) { t += 1000 / 30; AN.perfTick(t, true); }
    AN.perfTick(t + 16, false);                                                                     // (a menu: not timed)
    const perf = AN.__analytics().q.filter(q => q.event === 'perf');
    assert.equal(perf.length, 1, 'once'); assert.equal(perf[0].properties.fps, '28-39');
    for (let i = 0; i < 3000; i++) { t += 16; AN.perfTick(t, true); }
    assert.equal(AN.__analytics().q.filter(q => q.event === 'perf').length, 1, 'never again');
    assert.equal(AN.fpsBucket(59), '53+'); assert.equal(AN.fpsBucket(12), '<20');
    assert.equal(AN.screenBucket(844, 390), 'phone'); assert.equal(AN.screenBucket(1920, 1080), 'large');
  } finally { net.restore(); off(); }
});

test('hooks: one line each, in the places named (main.js, story.js, lessons.js, mastery.js, checkpoint.js, agents.js)', () => {
  const main = src('main.js');
  assert.match(main, /initAnalytics\(\);/);
  assert.match(main, /track\('game_open', \{ device: [^\n]*screen: screenBucket[^\n]*lite: useLite/);
  assert.match(main, /track\(how === 'continue' && title\.save \? 'continue' : 'new_game'/);
  assert.match(main, /console\.error\(err\); trackError\(err\);/, 'a frame that throws is reported');
  assert.match(main, /perfTick\(now, G\.started/);
  assert.match(src('story.js'), /if \(G\.started && s !== G\.stage\) track\('story_step'/);
  assert.match(src('story.js'), /track\('knockout', \{ stage: G\.stage, warden:/);
  assert.match(src('lessons.js'), /track\('lesson', \{ id: L\.id, result:/);
  assert.match(src('mastery.js'), /track\('trial', \{ id: r\.def\.id/);
  assert.match(src('agents.js'), /track\('rescue', \{ freed: G\.freed\.length/);
  assert.match(src('checkpoint.js'), /track\('ending_reached'/);
  assert.match(src('analytics.js'), /addEventListener\('pagehide', \(\) => \{ track\('quit'/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), priv = readFileSync(new URL('../privacy.html', import.meta.url), 'utf8');
  assert.match(html, /<a id="privacy" href="privacy\.html"/);
  assert.match(priv, /No cookies/); assert.match(priv, /Share anonymous play data/);
});

test('ending_reached: once, when the story ends (won or lost), with the minutes', async () => {
  const CP = await import(S + 'checkpoint.js');
  on();
  try {
    Object.assign(G, { started: true, t: 31 * 60, over: { win: true, title: 'BETWEEN TICKS: THE LONG WAY OUT', lines: [] } });
    CP.updateCheckpoint(0.1); CP.updateCheckpoint(0.1);
    const ends = AN.__analytics().q.filter(q => q.event === 'ending_reached');
    assert.equal(ends.length, 1); assert.equal(ends[0].properties.min, 31); assert.equal(ends[0].properties.win, true);
    G.over = { win: false, title: 'YOU NEVER LOGGED OUT AGAIN', lines: [] }; CP.updateCheckpoint(0.1);
    assert.equal(AN.__analytics().q.filter(q => q.event === 'ending_reached').at(-1).properties.win, false);
  } finally { G.over = null; G.started = false; off(); }
});

// The real game, headless: tests/story.smoke.mjs and tests/lessons.smoke.mjs run with analytics on (a stubbed network,
// tests/helpers/analytics_run.mjs), and the events they queued are read back.
const run = (smoke, env) => {
  const dir = mkdtempSync(join(tmpdir(), 'bt-an-')), out = join(dir, 'ev.json');
  try {
    execFileSync(process.execPath, [fileURLToPath(new URL('./helpers/analytics_run.mjs', import.meta.url)), smoke], { env: { ...process.env, ...env, OUT: out }, stdio: 'pipe', timeout: 300000 });
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
const names = d => d.events.map(e => e.event);

test('headless story (seed 7, lessons on): steps 1-6 in order with minutes, lessons, rescues counted up', () => {
  const d = run('story.smoke.mjs', { SEED: '7', LESSONS: 'teach' });
  const steps = d.events.filter(e => e.event === 'story_step');
  assert.deepEqual(steps.map(e => e.p.step), [1, 2, 3, 4, 5, 6], 'each step once, in order');
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].p.min >= steps[i - 1].p.min, 'minutes only go up');
  const rescues = d.events.filter(e => e.event === 'rescue').map(e => e.p.freed);
  assert.ok(rescues.length >= 3); assert.deepEqual(rescues, rescues.map((_, i) => i + 1), 'freed counts 1, 2, 3...');
  const lessons = d.events.filter(e => e.event === 'lesson');
  assert.ok(lessons.length >= 5 && lessons.every(e => ['pass', 'skip', 'fail'].includes(e.p.result) && e.p.id));
  assert.ok(lessons.some(e => e.p.result === 'pass'));
  assert.equal(d.posts, 0, 'nothing posted by a timer during the run');
  assert.ok(d.events.every(e => e.p.$process_person_profile === false && e.p.distinct_id === d.events[0].p.distinct_id));
});

test('headless lessons: skip reports skip; a knockout in a lesson; a Trial reports its result and grade', () => {
  const skip = run('lessons.smoke.mjs', { SEED: '7', PASS: 'skip' });
  assert.ok(skip.events.some(e => e.event === 'lesson' && e.p.result === 'skip'), names(skip).join(','));
  const teach = run('lessons.smoke.mjs', { SEED: '7', PASS: 'teach' });
  const ko = teach.events.find(e => e.event === 'knockout');
  assert.ok(ko && ko.p.stage === 3 && ko.p.warden === false, 'knocked down in Ruth\'s fight lesson');
  const m = run('lessons.smoke.mjs', { SEED: '7', PASS: 'mastery' });
  const trials = m.events.filter(e => e.event === 'trial');
  assert.ok(trials.length >= 1, names(m).join(','));
  for (const t of trials) { assert.ok(t.p.id && ['pass', 'fail', 'lapsed', 'left'].includes(t.p.result)); assert.equal(typeof t.p.grade, 'number'); }
  assert.ok(m.events.some(e => e.event === 'lesson' && e.p.replay === true), 'a replay says so');
});

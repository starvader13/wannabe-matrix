// Runs one of the headless smokes with analytics switched on (as on a real site, with a key), and writes every event
// it queued to OUT as JSON when the process ends: node tests/helpers/analytics_run.mjs <smoke> (tests/launch-analytics).
// Nothing leaves the machine: fetch and sendBeacon are stubs, and the queue is never flushed by its timer.
import { writeFileSync } from 'node:fs';
const S = new URL('../../src/', import.meta.url).href;
const posts = [];
globalThis.fetch = async (url, init) => { posts.push({ url, body: init && init.body }); return { ok: true }; };
const AN = await import(S + 'analytics.js');
const A = AN.__analytics({ key: 'phc_test', host: 'https://us.i.posthog.com', env: { node: false, host: 'play.example.com', prod: true, dnt: false, gpc: false }, reset: true });
AN.LIMITS.queue = 1e6; AN.LIMITS.flushMs = 1e9;           // keep everything for the test to read
process.on('exit', () => { try { writeFileSync(process.env.OUT, JSON.stringify({ events: A.q.map(e => ({ event: e.event, p: e.properties })), posts: posts.length })); } catch (e) { /* */ } });
await import(new URL('../' + process.argv[2], import.meta.url).href);

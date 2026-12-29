// The game is called Dead Second (renamed from Between Ticks, 2026-12-28). "Between ticks" stays as in-game words
// for the gap the Warden opens (a lesson, a banner, a callout), so only the old title, capitalised as a name, is caught.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const files = dir => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.(js|mjs)$/.test(n) ? [p] : [];
});
const FILES = ['index.html', 'ui.css', 'manifest.webmanifest', 'privacy.html', 'tools/release/THIRD_PARTY_NOTICES.txt'].map(f => join(ROOT, f));

test('no player-facing file still calls the game Between Ticks', () => {
  const hits = [];
  for (const p of [...FILES, ...files(join(ROOT, 'src'))]) {
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      if (/Between Ticks|between-ticks|T\|CKS/.test(line) || (p.endsWith('.css') || p.endsWith('.html')) && /BETWEEN TICKS/.test(line)) hits.push(`${p.slice(ROOT.length)}:${i + 1}  ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(hits, []);
});

test('the page, the manifest and the home-screen label say Dead Second', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8'), m = JSON.parse(readFileSync(join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.match(html, /<title>Dead Second<\/title>/);
  assert.match(html, /apple-mobile-web-app-title" content="Dead Second"/);
  assert.equal(m.name, 'Dead Second'); assert.equal(m.short_name, 'Dead Second');
  assert.ok(m.short_name.length <= 12, 'fits under a home-screen icon');
  assert.match(readFileSync(join(ROOT, 'ui.css'), 'utf8'), /content: "DEAD SECOND"/);
});

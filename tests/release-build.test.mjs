// The release build's choices (tools/release/guard.mjs, plan.mjs), checked without building: the build empties the
// release folder as it starts, so nothing here runs it. Scratch folders are made under the system temp folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const G = await import('../tools/release/guard.mjs');
const P = await import('../tools/release/plan.mjs');
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const scratch = () => mkdtempSync(join(tmpdir(), 'release-test-'));

test('the build writes to one folder only: ~/release, a relative path, another project\'s dist/release are refused', () => {
  assert.equal(G.RELEASE, '/Users/starvader/Developer/matrix-game-sprint/release');
  assert.throws(() => G.releaseDir(join(homedir(), 'release')), /refusing/, '~/release (the old default, run from the main repo)');
  assert.throws(() => G.releaseDir('release'), /refusing/, 'a relative path');
  assert.throws(() => G.releaseDir('./release'), /refusing/);
  const other = scratch();
  try {
    mkdirSync(join(other, 'dist/release'), { recursive: true });
    assert.throws(() => G.releaseDir(join(other, 'dist/release')), /refusing/, 'another project\'s dist/release');
    // A link named release, even in the right place's stead, is not the folder.
    symlinkSync(join(other, 'dist/release'), join(other, 'release'));
    assert.throws(() => G.releaseDir(join(other, 'release')), /refusing/);
  } finally { rmSync(other, { recursive: true, force: true }); }
  for (const bad of ['', null, undefined, '/', root, join(root, 'release'), G.RELEASE + '/..', G.RELEASE + '/src']) assert.throws(() => G.releaseDir(bad), /refusing/, String(bad));
});

test('the one allowed release folder is taken, by its real path', { skip: !existsSync('/Users/starvader/Developer/matrix-game-sprint') && 'not on the owner\'s machine' }, () => {
  assert.equal(G.releaseDir(G.RELEASE), G.RELEASE);
  // Reached through a link to its parent folder: the same folder, so taken (and named by its real path).
  const d = scratch();
  try {
    symlinkSync('/Users/starvader/Developer/matrix-game-sprint', join(d, 'sprint'));
    assert.equal(G.releaseDir(join(d, 'sprint/release')), G.RELEASE);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('wiping keeps .vercel/ (the Vercel CLI project link) and nothing else', () => {
  const d = scratch();
  try {
    mkdirSync(join(d, '.vercel')); writeFileSync(join(d, '.vercel/project.json'), '{}');
    mkdirSync(join(d, 'src')); writeFileSync(join(d, 'src/old.js'), ''); writeFileSync(join(d, 'index.html'), ''); writeFileSync(join(d, '.stray'), '');
    G.clearKeeping(d);
    assert.deepEqual(readdirSync(d), ['.vercel']);
    assert.equal(readFileSync(join(d, '.vercel/project.json'), 'utf8'), '{}');
    assert.deepEqual(G.KEEP, ['.vercel']);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('assets, light assets and three.js are cached a day with stale-while-revalidate, never immutable (names are reused)', () => {
  const v = P.vercel('<script type="importmap">{}</script>');
  const cache = src => v.headers.find(h => h.source === src)?.headers.find(x => x.key === 'Cache-Control')?.value;
  for (const src of ['/assets/(.*)', '/assets-lite/(.*)', '/vendor/(.*)']) assert.equal(cache(src), 'public, max-age=86400, stale-while-revalidate=604800', src);
  assert.doesNotMatch(JSON.stringify(v), /immutable/);
  assert.equal(cache('/assets-lite/manifest.json'), 'public, max-age=0, must-revalidate');
});

test('from src/ and vendor/ only what the imports reach ships, plus the listed data and the licence', () => {
  const { ship, problems } = P.planSource(root);
  assert.deepEqual(problems, []);
  assert.ok(ship.includes('src/main.js') && ship.includes('src/loading.js') && ship.includes('src/render3d.js'));
  assert.ok(ship.includes('src/anim/sprint.json'), 'the one data file');
  assert.ok(!ship.includes('src/mind/index.js'), 'never imported: left out');
  assert.deepEqual(ship.filter(f => f.startsWith('vendor/')), ['vendor/three/LICENSE', 'vendor/three/loaders/GLTFLoader.js', 'vendor/three/three.module.js', 'vendor/three/utils/BufferGeometryUtils.js']);
  assert.ok(ship.every(f => /^(src|vendor)\//.test(f)));
});

test('a stray file in src/ or any link fails the plan instead of shipping', () => {
  const d = scratch();
  try {
    const put = (f, s = '') => { mkdirSync(join(d, f, '..'), { recursive: true }); writeFileSync(join(d, f), s); };
    put('src/loading.js'); put('src/main.js', "import { x } from './a.js';\nimport * as T from 'three';\n"); put('src/a.js', 'export const x = 1;');
    put('src/anim/sprint.json', '{}'); put('vendor/three/three.module.js'); put('vendor/three/LICENSE');
    assert.deepEqual(P.planSource(d).problems, [], 'a clean tree');
    put('vendor/three/examples/unused.js');
    assert.ok(!P.planSource(d).ship.includes('vendor/three/examples/unused.js'), 'vendor: only what is imported');
    put('src/notes.txt', 'draft');
    assert.ok(P.planSource(d).problems.some(m => /neither imported nor listed.*src\/notes\.txt/.test(m)), 'an unlisted src file fails');
    rmSync(join(d, 'src/notes.txt'));
    symlinkSync(join(d, 'src/a.js'), join(d, 'src/b.js'));
    assert.ok(P.planSource(d).problems.some(m => /refusing a link: src\/b\.js/.test(m)), 'a link fails, imported or not');
    rmSync(join(d, 'src/b.js'));
    symlinkSync(join(d, 'vendor/three/three.module.js'), join(d, 'vendor/three/alias.js'));
    assert.ok(P.planSource(d).problems.some(m => /refusing a link: vendor\/three\/alias\.js/.test(m)));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('the build and the release check take their folder from the guard, with no ../../release default', () => {
  for (const f of ['build.mjs', 'check.mjs']) {
    const s = readFileSync(join(root, 'tools/release', f), 'utf8');
    assert.doesNotMatch(s, /\.\.\/\.\.\/release/, f);
    assert.match(s, /releaseDir\(arg\('(out|dir)', RELEASE\)\)/, f);
  }
});

test('the app icons: every one the page, the privacy page and the manifest name is in ICONS and on disk, and the reverse', () => {
  const named = new Set();
  for (const page of ['index.html', 'privacy.html']) for (const m of readFileSync(join(root, page), 'utf8').matchAll(/<link[^>]*\brel="(?:icon|apple-touch-icon)"[^>]*\bhref="([^"]+)"/g)) named.add(m[1]);
  const man = JSON.parse(readFileSync(join(root, 'manifest.webmanifest'), 'utf8'));
  for (const i of man.icons) named.add(i.src);
  assert.deepEqual([...named].sort(), [...P.ICONS].sort());
  for (const f of P.ICONS) assert.ok(existsSync(join(root, f)), f);
  assert.ok(man.icons.some(i => i.purpose === 'maskable') && man.icons.some(i => i.purpose === 'any'));
  assert.equal(man.theme_color, '#131614'); assert.equal(man.background_color, '#131614');
  assert.doesNotMatch(readFileSync(join(root, 'index.html'), 'utf8'), /href="data:,"/);
});

// The public build: a clean static site for Vercel (or any static host), with only what the game loads.
//   node tools/release/build.mjs [--out <dir>]
// Default output: ../../release next to the run folders (/Users/…/matrix-game-sprint/release). Only that folder is
// wiped. The page code is copied as is, except src/env.js, which gets PROD baked on.
//
// What is copied: index.html, ui.css, manifest.webmanifest, src/, vendor/, vercel.json, THIRD_PARTY_NOTICES.txt,
// and the runtime assets the source asks for (read from the lists in the source below, so a new model or sound
// cannot be forgotten), plus their light copies in assets-lite/ for phones. Never: .env, save/, tests/, tools/,
// serve.py, reports, .git, the Mixamo FBX sources, or anything else in assets/.
//
// Checks before it says done: no dotfiles, nothing that looks like a key or token (reported by file and kind,
// never the value), every import and every asset path resolves inside the output, and the size against Vercel's
// limits. Exits non-zero on any failure.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, lstatSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const out = resolve(arg('out', join(root, '../../release')));
// >>> ANALYTICS (PostHog): when it is added, put its hosts here, e.g. for the US cloud
//   script: ['https://us-assets.i.posthog.com'], connect: ['https://us.i.posthog.com', 'https://us-assets.i.posthog.com']
// (EU cloud: eu.i.posthog.com / eu-assets.i.posthog.com, or your own reverse-proxy path, which needs nothing here).
const ANALYTICS = { script: [], connect: ['https://us.i.posthog.com'] };   // src/config.js POSTHOG_HOST; use eu.i.posthog.com for an EU project
// <<<

const fail = [];
const problem = m => { fail.push(m); console.error('FAIL ' + m); };

// Never wipe anything but a folder called release that is not the game itself.
if (!/(^|[\\/])release$/.test(out) || out === root || root.startsWith(out + sep)) throw new Error('refusing to wipe ' + out);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/* ---------- what the game asks for ---------- */

const read = p => readFileSync(join(root, p), 'utf8');
const list = (file, re) => {
  const m = re.exec(read(file));
  if (!m) throw new Error(`asset list not found in ${file}: ${re}`);
  const names = [...m[1].matchAll(/'([\w-]+)'/g)].map(x => x[1]);
  if (!names.length) throw new Error(`empty asset list in ${file}`);
  return names;
};
const models = [...list('src/render3d.js', /^const MODELS = \[([^\]]*)\]/m), ...list('src/render3d.js', /^const EXTRA = \[([^\]]*)\]/m)];
const people = ['anims', ...list('src/people3d.js', /^export const MODELS = \[([^\]]*)\]/m)];
const surfaces = list('src/pbr.js', /^export const SURF = \[([^\]]*)\]/m);
// The sounds: every name in the SETS block of src/audio.js (each set is `name: ['file', ...]`).
const sounds = [...new Set(list('src/audio.js', /^const SETS = \{([\s\S]*?)^\};/m))];
const hdri = [...new Set([...read('src/render3d.js').matchAll(/'assets\/(hdri\/[\w.-]+\.hdr)'/g)].map(m => m[1]))];

const ASSETS = [
  ...hdri,
  ...models.map(n => `models/${n}.glb`),
  ...people.map(n => `people/${n}.glb`),
  ...surfaces.flatMap(n => ['diff', 'nor', 'arm'].map(k => `textures/${n}_${k}.jpg`)),
  ...sounds.map(n => `audio/${n}.ogg`),
];
if (!sounds.length || !hdri.length) throw new Error('sound or sky list not found');
for (const a of ASSETS) if (!existsSync(join(root, 'assets', a))) problem('missing asset ' + a);

/* ---------- copy ---------- */

const copy = (from, to = from) => {
  const src = join(root, from);
  if (lstatSync(src).isSymbolicLink() && from !== 'assets') throw new Error('refusing a link: ' + from);
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(src, join(out, to), { recursive: true, dereference: true, filter: s => !relative(src, s).split(sep).some(p => p.startsWith('.')) });
};
for (const f of ['index.html', 'ui.css', 'manifest.webmanifest', 'privacy.html', 'privacy.css', 'src', 'vendor']) copy(f);
for (const a of ASSETS) copy('assets/' + a);
// Phones: the light copies, only of files that are shipped, and a manifest that lists exactly those.
const liteAll = JSON.parse(read('assets-lite/manifest.json'));
const lite = liteAll.filter(p => ASSETS.includes(p) && existsSync(join(root, 'assets-lite', p)));
for (const p of lite) copy('assets-lite/' + p);
writeFileSync(join(out, 'assets-lite/manifest.json'), JSON.stringify(lite, null, 2) + '\n');
// The deployment switch.
const envPath = join(out, 'src/env.js'), env = readFileSync(envPath, 'utf8');
if (!/^const BAKED = null;$/m.test(env)) throw new Error('src/env.js has no BAKED line to set');
writeFileSync(envPath, env.replace(/^const BAKED = null;$/m, 'const BAKED = true;   // set by tools/release/build.mjs'));
// Credits, and the host's config (vercel.json, written from VERCEL below).
cpSync(join(root, 'tools/release/THIRD_PARTY_NOTICES.txt'), join(out, 'THIRD_PARTY_NOTICES.txt'));
writeFileSync(join(out, 'vercel.json'), JSON.stringify(vercel(readFileSync(join(out, 'index.html'), 'utf8')), null, 2) + '\n');

/* ---------- vercel.json ---------- */


// The page's one inline script (the import map) is allowed by its hash, so no 'unsafe-inline' is needed for scripts.
function vercel(html) {
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  const csp = [
    "default-src 'self'",
    `script-src 'self' ${inline.join(' ')} ${ANALYTICS.script.join(' ')}`,
    "style-src 'self'",
    "img-src 'self' data: blob:",                          // GLTFLoader hands embedded textures over as blob: URLs
    `connect-src 'self' data: blob: ${ANALYTICS.connect.join(' ')}`,
    "media-src 'self' blob:",
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",                               // blocks embedding on other sites (itch.io, portals): owner's call
  ].map(d => d.replace(/\s+/g, ' ').trim()).join('; ');
  const cache = v => [{ key: 'Cache-Control', value: v }];
  const type = v => [{ key: 'Content-Type', value: v }];
  const FRESH = 'public, max-age=0, must-revalidate';         // the code: not content-hashed, so always checked (ETag)
  const LONG = 'public, max-age=31536000, immutable';         // assets and three.js: never change a file in place, rename it
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    cleanUrls: false,
    trailingSlash: false,
    headers: [
      { source: '/(.*)', headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
        { key: 'Cache-Control', value: FRESH },
      ] },
      { source: '/vendor/(.*)', headers: cache(LONG) },
      { source: '/assets/(.*)', headers: cache(LONG) },
      { source: '/assets-lite/(.*)', headers: cache(LONG) },
      { source: '/assets-lite/manifest.json', headers: cache(FRESH) },
      { source: '/(.*)\\.glb', headers: type('model/gltf-binary') },
      { source: '/(.*)\\.hdr', headers: type('application/octet-stream') },
      { source: '/(.*)\\.ogg', headers: type('audio/ogg') },
      { source: '/(.*)\\.json', headers: type('application/json; charset=utf-8') },
      { source: '/(.*)\\.webmanifest', headers: type('application/manifest+json; charset=utf-8') },
    ],
  };
}

/* ---------- checks ---------- */

const walk = (d, acc = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); e.isDirectory() ? walk(p, acc) : acc.push(p); } return acc; };
const all = walk(out), rel = p => relative(out, p).split(sep).join('/');
for (const f of all) {
  if (rel(f).split('/').some(p => p.startsWith('.'))) problem('dotfile in output: ' + rel(f));
  if (lstatSync(f).isSymbolicLink()) problem('link in output: ' + rel(f));
}
for (const bad of [/(^|\/)save\//, /(^|\/)tests?\//, /(^|\/)tools\//, /serve\d*\.py$/, /REPORT/i, /\.fbx$/i, /\.md$/i, /\.py$/, /\.env/]) for (const f of all) if (bad.test(rel(f))) problem('excluded file shipped: ' + rel(f));

// Secrets: named by file and kind, the value never printed.
const SECRET = [
  ['Anthropic key', /sk-ant-[A-Za-z0-9_-]{10,}/], ['OpenAI-style key', /\bsk-[A-Za-z0-9]{20,}/], ['xAI key', /\bxai-[A-Za-z0-9]{20,}/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/], ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}/], ['Google key', /\bAIza[0-9A-Za-z_-]{30,}/],
  ['Slack token', /\bxox[abpr]-[A-Za-z0-9-]{10,}/], ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/], ['PostHog personal key', /\bphx_[A-Za-z0-9]{20,}/],
  ['assigned secret', /\b(api[_-]?key|secret|password|auth[_-]?token|ANTHROPIC_API_KEY)\b\s*[:=]\s*['"][^'"\s]{12,}['"]/i],
];
const text = /\.(js|json|html|css|webmanifest|txt|mjs)$/;
for (const f of all) if (text.test(f)) {
  const s = readFileSync(f, 'utf8');
  for (const [kind, re] of SECRET) if (re.test(s)) problem(`possible ${kind} in ${rel(f)} (value not shown)`);
}

// Every module import resolves inside the output, starting from the page's own scripts.
const seen = new Set(), queue = ['src/loading.js', 'src/main.js'];
const importmap = { three: 'vendor/three/three.module.js' };
while (queue.length) {
  const f = queue.pop();
  if (seen.has(f)) continue;
  seen.add(f);
  if (!existsSync(join(out, f))) { problem('import not in output: ' + f); continue; }
  if (!f.endsWith('.js')) continue;
  const s = readFileSync(join(out, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  for (const m of s.matchAll(/(?:\bimport\s*(?:[\w*{}\s,$]+from\s*)?|\bexport\s*[\w*{}\s,$]+from\s*|\bimport\()\s*['"]([^'"]+)['"]/g)) {
    const spec = m[1];
    if (/^https?:/.test(spec)) { problem(`remote import in ${f}: ${spec}`); continue; }
    queue.push(importmap[spec] || relative(out, resolve(join(out, dirname(f)), spec)).split(sep).join('/'));
  }
}
const unused = all.map(rel).filter(p => p.startsWith('src/') && !seen.has(p));
// Every asset the source names exists, as does its manifest's light copy.
for (const a of ASSETS) if (!existsSync(join(out, 'assets', a))) problem('asset not in output: ' + a);
for (const p of lite) if (!existsSync(join(out, 'assets-lite', p))) problem('lite asset not in output: ' + p);
for (const f of all.map(rel).filter(p => p.startsWith('assets/'))) if (!ASSETS.includes(f.slice(7))) problem('unlisted asset shipped: ' + f);

/* ---------- size ---------- */

const sizes = all.map(f => [rel(f), statSync(f).size]).sort((a, b) => b[1] - a[1]);
const total = sizes.reduce((a, [, n]) => a + n, 0), MB = n => (n / 1048576).toFixed(2) + ' MB';
const group = {};
for (const [p, n] of sizes) { const g = p.split('/').slice(0, p.startsWith('assets') ? 2 : 1).join('/'); group[g] = (group[g] || 0) + n; }
console.log(`\nrelease: ${out}`);
console.log(`files: ${sizes.length}, total ${MB(total)}`);
console.log('by folder:'); for (const [g, n] of Object.entries(group).sort((a, b) => b[1] - a[1])) console.log(`  ${MB(n).padStart(10)}  ${g}`);
console.log('largest files:'); for (const [p, n] of sizes.slice(0, 12)) console.log(`  ${MB(n).padStart(10)}  ${p}`);
if (unused.length) console.log(`src files no module imports (shipped anyway, harmless): ${unused.join(', ')}`);
// Vercel Hobby, as known in 2026: check https://vercel.com/docs/limits before launch. Static files from the CLI: 100 MB
// per deployment upload; files per deployment well above this; a single static file's size is not the bottleneck here.
const LIMIT = { total: 100 * 1048576, files: 15000, file: 100 * 1048576 };
if (total > LIMIT.total) problem(`total ${MB(total)} is over the ${MB(LIMIT.total)} Hobby upload limit`);
if (sizes.length > LIMIT.files) problem(`${sizes.length} files is over ${LIMIT.files}`);
if (sizes[0][1] > LIMIT.file) problem(`${sizes[0][0]} is over ${MB(LIMIT.file)}`);
if (fail.length) { console.error(`\n${fail.length} problem(s)`); process.exit(1); }
console.log('\nall checks passed');

// The public build: a clean static site for Vercel (or any static host), with only what the game loads.
//   node tools/release/build.mjs
// Output: /Users/starvader/Developer/matrix-game-sprint/release, and nowhere else (tools/release/guard.mjs: --out is
// taken only if it is that same folder). It is emptied first, except .vercel/ (the Vercel CLI's project link). The
// page code is copied as is, except src/env.js, which gets PROD baked on, and src/assets.js, which gets the asset names.
//
// What is copied: index.html, ui.css, manifest.webmanifest, privacy.html/.css, the icons in ICONS, vercel.json,
// THIRD_PARTY_NOTICES.txt;
// from src/ and vendor/ only the modules the page's imports reach (walked from its two scripts and the import map),
// the data files in DATA, and three.js's LICENSE; and the runtime assets the source asks for (read from the lists in
// the source below, so a new model or sound cannot be forgotten), plus their light copies in assets-lite/ for phones.
// Each asset ships under a fingerprinted name (wren.15895fdee7.glb) baked into the release copy of src/assets.js, so
// the host keeps them a year; where tools/assets/opt.mjs made a smaller copy with the same look (assets-opt/), that
// copy ships instead while it is still of the same original. index.html gets a <link rel=modulepreload> for every
// module the page always loads (tools/release/plan.mjs preloadList).
// Never: .env, save/, tests/, tools/, serve.py, reports, .git, the Mixamo FBX sources, anything else in assets/, or a
// link of any kind (only assets/ itself may be one: in a run folder it points at the game's assets). A file in src/
// that is neither reached, nor in DATA, nor in LEFT_OUT fails the build, so a new file is a decision, not an accident.
//
// Checks before it says done: no dotfiles, nothing that looks like a key or token (reported by file and kind,
// never the value), every import and every asset path resolves inside the output, and the size against Vercel's
// limits. Exits non-zero on any failure.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, lstatSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE, KEEP, releaseDir, wipeRelease } from './guard.mjs';
import { DATA, VENDOR_EXTRA, ICONS, ENTRIES, importWalk, planSource, preloadList, isLink, vercel } from './plan.mjs';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const out = releaseDir(arg('out', RELEASE));            // throws for anything but the one release folder

const fail = [];
const problem = m => { fail.push(m); console.error('FAIL ' + m); };

if (out === root || root.startsWith(out + sep)) throw new Error('refusing to wipe ' + out);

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

/* ---------- what the page imports ---------- */

// From src/ and vendor/: only what the imports reach, the listed extras, and nothing unaccounted for
// (tools/release/plan.mjs).
const { ship: SHIP, problems: planned } = planSource(root);
for (const m of planned) problem(m);

/* ---------- copy ---------- */

// Only now is the release folder emptied (but its .vercel/), so a tree that fails the plan leaves the last build alone.
if (fail.length) { console.error(`\n${fail.length} problem(s); the release folder was not touched`); process.exit(1); }
wipeRelease(out);
mkdirSync(out, { recursive: true });

// One file at a time, never a link: every folder on the way (but assets/ itself, see above) and the file are checked
// with lstat, and a link fails the build.
const copy = (from, to = from) => {
  const parts = from.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const part = parts.slice(0, i).join('/');
    if (part === 'assets') continue;
    if (isLink(join(root, part))) { problem('refusing a link: ' + part); return; }
  }
  const src = join(root, from);
  if (statSync(src).isDirectory()) { problem('refusing a folder (files only): ' + from); return; }
  mkdirSync(dirname(join(out, to)), { recursive: true });
  cpSync(src, join(out, to), { filter: s => { if (isLink(s)) { problem('refusing a link: ' + relative(root, s)); return false; } return true; } });
};
for (const f of ['index.html', 'ui.css', 'manifest.webmanifest', 'privacy.html', 'privacy.css', ...ICONS, ...SHIP]) copy(f);
// The assets, each under a name that carries its content's fingerprint (anims.3f9c1a2b7d.glb), so the host can let
// browsers keep them for a year (vercel.json): a changed file is a new name. The names are baked into the release
// copy of src/assets.js below, which is how the game asks for them. Where tools/assets/opt.mjs made a smaller copy of
// an original with the same look (assets-opt/), that copy is shipped instead, but only while its manifest's
// fingerprint of the original still matches: a model or picture replaced since then ships as it is, with a warning.
const NAMES = {}, optUsed = [], optStale = [];
const fingerprint = b => createHash('sha256').update(b).digest('hex').slice(0, 10);
const opt = existsSync(join(root, 'assets-opt/manifest.json')) ? JSON.parse(read('assets-opt/manifest.json')) : {};
const ship = (dir, a) => {
  let from = `${dir}/${a}`;
  if (dir === 'assets' && opt[a]) {
    if (opt[a].src === createHash('sha256').update(readFileSync(join(root, from))).digest('hex').slice(0, 16) && existsSync(join(root, 'assets-opt', a))) { from = 'assets-opt/' + a; optUsed.push(a); }
    else optStale.push(a);
  }
  const to = `${dir}/${a.replace(/(\.[\w]+)$/, '.' + fingerprint(readFileSync(join(root, from))) + '$1')}`;
  copy(from, to);
  NAMES[`${dir}/${a}`] = to;
};
for (const a of ASSETS) ship('assets', a);
if (optStale.length) console.warn(`note: assets-opt/ is out of date for ${optStale.join(', ')} (shipped as is); run node tools/assets/opt.mjs`);
// Phones: the light copies, only of files that are shipped, and a manifest that lists exactly those.
const liteAll = JSON.parse(read('assets-lite/manifest.json'));
const lite = liteAll.filter(p => ASSETS.includes(p) && existsSync(join(root, 'assets-lite', p)));
for (const p of lite) ship('assets-lite', p);
writeFileSync(join(out, 'assets-lite/manifest.json'), JSON.stringify(lite, null, 2) + '\n');
// The names, into the release copy of src/assets.js.
const assetsJs = join(out, 'src/assets.js'), assetsSrc = readFileSync(assetsJs, 'utf8');
if (!/^const NAMES = null;$/m.test(assetsSrc)) throw new Error('src/assets.js has no NAMES line to set');
writeFileSync(assetsJs, assetsSrc.replace(/^const NAMES = null;$/m, () => `const NAMES = ${JSON.stringify(NAMES)};   // set by tools/release/build.mjs`));
// The page asks for every module it will need at once (<link rel=modulepreload>), instead of finding them a level of
// imports at a time: about 140 files, which on a phone's connection was a waterfall of round trips before the first
// asset was even asked for. Only what is always loaded: the static imports of the two scripts and of the 3D view.
const pagePath = join(out, 'index.html'), pageHtml = readFileSync(pagePath, 'utf8');
const preload = preloadList(out).map(f => `<link rel="modulepreload" href="${f}">`).join('\n');
if (!/<\/script>\n<\/head>/.test(pageHtml)) throw new Error('index.html: no </script></head> after the import map to put the module preloads at');
writeFileSync(pagePath, pageHtml.replace(/<\/script>\n<\/head>/, () => `</script>\n<!-- Every module the page always loads, asked for at once (tools/release/build.mjs). -->\n${preload}\n</head>`));
// The deployment switch.
const envPath = join(out, 'src/env.js'), env = readFileSync(envPath, 'utf8');
if (!/^const BAKED = null;$/m.test(env)) throw new Error('src/env.js has no BAKED line to set');
writeFileSync(envPath, env.replace(/^const BAKED = null;$/m, 'const BAKED = true;   // set by tools/release/build.mjs'));
// Credits, and the host's config (vercel.json, from tools/release/plan.mjs).
cpSync(join(root, 'tools/release/THIRD_PARTY_NOTICES.txt'), join(out, 'THIRD_PARTY_NOTICES.txt'));
writeFileSync(join(out, 'vercel.json'), JSON.stringify(vercel(readFileSync(join(out, 'index.html'), 'utf8')), null, 2) + '\n');

/* ---------- checks ---------- */

// (.vercel/ at the top is the CLI's project link, kept across builds and never uploaded: not part of the site.)
const walk = (d, acc = []) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (d === out && KEEP.includes(e.name)) continue;
    e.isDirectory() ? walk(p, acc) : acc.push(p);                   // (a link is not a directory here: listed, and failed below)
  }
  return acc;
};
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
const text = /\.(js|json|html|css|webmanifest|txt|mjs|svg)$/;
for (const f of all) if (text.test(f)) {
  const s = readFileSync(f, 'utf8');
  for (const [kind, re] of SECRET) if (re.test(s)) problem(`possible ${kind} in ${rel(f)} (value not shown)`);
}

// Every module import resolves inside the output, starting from the page's own scripts; and src/ and vendor/ hold
// nothing else but the listed extras.
const shipped = importWalk(out, ENTRIES);
for (const f of shipped.missing) problem('import not in output: ' + f);
for (const r of shipped.remote) problem('remote import in ' + r);
for (const f of all.map(rel).filter(p => /^(src|vendor)\//.test(p))) if (!shipped.seen.has(f) && !DATA.includes(f) && !VENDOR_EXTRA.includes(f)) problem('unreached file in output: ' + f);
// Every asset the source names exists, as does its manifest's light copy.
for (const a of ASSETS) if (!NAMES['assets/' + a] || !existsSync(join(out, NAMES['assets/' + a]))) problem('asset not in output: ' + a);
for (const p of lite) if (!NAMES['assets-lite/' + p] || !existsSync(join(out, NAMES['assets-lite/' + p]))) problem('lite asset not in output: ' + p);
const hashed = new Set(Object.values(NAMES));
for (const f of all.map(rel).filter(p => /^assets(-lite)?\//.test(p) && p !== 'assets-lite/manifest.json')) if (!hashed.has(f)) problem('unlisted asset shipped: ' + f);
// Each fingerprint is the file's own: what is in the output is what its name says.
for (const f of hashed) { const m = /\.([0-9a-f]{10})\.\w+$/.exec(f); if (!m || !existsSync(join(out, f)) || fingerprint(readFileSync(join(out, f))) !== m[1]) problem('fingerprint does not match: ' + f); }
// Every module preloaded is shipped.
for (const m of readFileSync(join(out, 'index.html'), 'utf8').matchAll(/rel="modulepreload" href="([^"]+)"/g)) if (!existsSync(join(out, m[1]))) problem('preloaded module not in output: ' + m[1]);

// Every icon the pages and the manifest name is shipped, and icons/ holds nothing else.
const named = new Set();
for (const page of ['index.html', 'privacy.html']) for (const m of readFileSync(join(out, page), 'utf8').matchAll(/<link[^>]*\brel="(?:icon|apple-touch-icon)"[^>]*\bhref="([^"]+)"/g)) named.add(m[1]);
for (const i of JSON.parse(readFileSync(join(out, 'manifest.webmanifest'), 'utf8')).icons || []) named.add(i.src);
for (const n of named) if (!existsSync(join(out, n))) problem('icon named but not in output: ' + n);
for (const f of all.map(rel).filter(p => p.startsWith('icons/'))) if (!named.has(f)) problem('icon shipped but named nowhere: ' + f);
if (!named.size) problem('no icon named in index.html or the manifest');

/* ---------- size ---------- */

const sizes = all.map(f => [rel(f), statSync(f).size]).sort((a, b) => b[1] - a[1]);
const total = sizes.reduce((a, [, n]) => a + n, 0), MB = n => (n / 1048576).toFixed(2) + ' MB';
const group = {};
for (const [p, n] of sizes) { const g = p.split('/').slice(0, p.startsWith('assets') ? 2 : 1).join('/'); group[g] = (group[g] || 0) + n; }
console.log(`\nrelease: ${out}`);
console.log(`files: ${sizes.length}, total ${MB(total)}`);
console.log(`optimized copies (assets-opt/): ${optUsed.length} of ${ASSETS.length} assets`);
console.log('by folder:'); for (const [g, n] of Object.entries(group).sort((a, b) => b[1] - a[1])) console.log(`  ${MB(n).padStart(10)}  ${g}`);
console.log('largest files:'); for (const [p, n] of sizes.slice(0, 12)) console.log(`  ${MB(n).padStart(10)}  ${p}`);
// Vercel Hobby, as known in 2026: check https://vercel.com/docs/limits before launch. Static files from the CLI: 100 MB
// per deployment upload; files per deployment well above this; a single static file's size is not the bottleneck here.
const LIMIT = { total: 100 * 1048576, files: 15000, file: 100 * 1048576 };
if (total > LIMIT.total) problem(`total ${MB(total)} is over the ${MB(LIMIT.total)} Hobby upload limit`);
if (sizes.length > LIMIT.files) problem(`${sizes.length} files is over ${LIMIT.files}`);
if (sizes[0][1] > LIMIT.file) problem(`${sizes[0][0]} is over ${MB(LIMIT.file)}`);
if (fail.length) { console.error(`\n${fail.length} problem(s)`); process.exit(1); }
console.log('\nall checks passed');

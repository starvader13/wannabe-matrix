// What the public build takes from src/ and vendor/, and the host's config. Kept apart from tools/release/build.mjs
// (which empties the release folder as it starts) so the tests can check the choices without building.
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';

// >>> ANALYTICS (PostHog): when it is added, put its hosts here, e.g. for the US cloud
//   script: ['https://us-assets.i.posthog.com'], connect: ['https://us.i.posthog.com', 'https://us-assets.i.posthog.com']
// (EU cloud: eu.i.posthog.com / eu-assets.i.posthog.com, or your own reverse-proxy path, which needs nothing here).
export const ANALYTICS = { script: [], connect: ['https://us.i.posthog.com'] };   // src/config.js POSTHOG_HOST; use eu.i.posthog.com for an EU project
// <<<

// From src/: the page's own non-module data, beyond what the imports reach. Found by a grep of src/ for fetch( and for
// imports of anything but .js: sprint.json is imported (with { type: 'json' }); every other fetch is of assets/,
// assets-lite/manifest.json (written by the build), or the development servers (/mind, /hall) that a deployment
// never asks.
export const DATA = ['src/anim/sprint.json'];
// From src/: files no page imports, left out on purpose. (src/mind/index.js: a barrel for the node tools.)
export const LEFT_OUT = ['src/mind/index.js'];
// The app icons, as index.html, privacy.html and manifest.webmanifest name them (icons/icon.svg and icon-maskable.svg
// are the sources the PNGs are drawn from, and are not shipped).
export const ICONS = ['icons/favicon.svg', 'icons/favicon-32.png', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
// From vendor/: three.js's licence, beside the modules the imports reach.
export const VENDOR_EXTRA = ['vendor/three/LICENSE'];

// Every module reached from the page's two scripts, through the import map, static and dynamic imports alike. Run on
// the working tree to choose what is copied, and again on the output to prove it all arrived (tools/release/build.mjs).
export const IMPORTMAP = { three: 'vendor/three/three.module.js' };
export function importWalk(base, entries, { dynamic = true } = {}) {
  const seen = new Set(), missing = [], remote = [], queue = [...entries];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (!existsSync(join(base, f))) { missing.push(f); continue; }
    if (!f.endsWith('.js')) continue;
    const s = readFileSync(join(base, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of s.matchAll(/(?:\bimport\s*(?:[\w*{}\s,$]+from\s*)?|\bexport\s*[\w*{}\s,$]+from\s*|\bimport\()\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (!dynamic && /\bimport\($/.test(m[0].slice(0, m[0].indexOf(spec) - 1).trim())) continue;
      if (/^https?:/.test(spec)) { remote.push(`${f}: ${spec}`); continue; }
      queue.push(IMPORTMAP[spec] || relative(base, resolve(join(base, dirname(f)), spec)).split(sep).join('/'));
    }
  }
  return { seen, missing, remote };
}
export const ENTRIES = ['src/loading.js', 'src/main.js'];
// The modules the page always loads, for <link rel=modulepreload> (tools/release/build.mjs): the static imports of its
// two scripts and of the 3D view (src/main.js imports it dynamically, but always unless ?2d). The 2D fallback and other
// dynamic imports are left to be asked for when they are needed. three.js first: the largest.
export const PRELOAD_DYNAMIC = ['src/render3d.js'];
export function preloadList(base) {
  const { seen } = importWalk(base, [...ENTRIES, ...PRELOAD_DYNAMIC], { dynamic: false });
  const all = [...seen].filter(f => f.endsWith('.js') && existsSync(join(base, f)) && !ENTRIES.includes(f));
  return [...all.filter(f => f.startsWith('vendor/')), ...all.filter(f => !f.startsWith('vendor/')).sort()];
}

export const isLink = p => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

// Every file under `d` (relative to `base`, with / between parts). A link is listed as a file, never followed.
function tree(base, d, acc = []) {
  for (const e of readdirSync(join(base, d), { withFileTypes: true })) { const p = d + '/' + e.name; e.isDirectory() ? tree(base, p, acc) : acc.push(p); }
  return acc;
}
// The src/ and vendor/ files to ship from the tree at `root`, and what is wrong with it (empty when nothing is): an
// import that is missing, a listed file that is missing, a link anywhere in src/ or vendor/, or a file in src/ that is
// neither reached, nor DATA, nor LEFT_OUT.
export function planSource(root) {
  const problems = [];
  const reached = importWalk(root, ENTRIES);
  for (const f of reached.missing) problems.push('import not in the working tree: ' + f);
  for (const r of reached.remote) problems.push('remote import in ' + r);
  for (const f of reached.seen) if (!/^(src|vendor)\//.test(f)) problems.push('import outside src/ and vendor/: ' + f);
  for (const f of [...DATA, ...VENDOR_EXTRA]) if (!existsSync(join(root, f))) problems.push('listed file missing: ' + f);
  const ship = [...new Set([...reached.seen].filter(f => /^(src|vendor)\//.test(f) && existsSync(join(root, f))).concat(DATA, VENDOR_EXTRA))].sort();
  for (const d of ['src', 'vendor']) {
    if (isLink(join(root, d))) { problems.push('refusing a link: ' + d); continue; }
    for (const f of tree(root, d)) {
      if (isLink(join(root, f))) problems.push('refusing a link: ' + f);
      else if (d === 'src' && !ship.includes(f) && !LEFT_OUT.includes(f)) problems.push(`src file neither imported nor listed (add it to DATA or LEFT_OUT in tools/release/plan.mjs): ${f}`);
    }
  }
  return { ship, problems };
}

/* ---------- vercel.json ---------- */

// The page's one inline script (the import map) is allowed by its hash, so no 'unsafe-inline' is needed for scripts.
export function vercel(html) {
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
  // three.js: a day fresh, then served from cache for up to a week while it is checked again. Not immutable: its
  // names are reused on an upgrade.
  const LONG = 'public, max-age=86400, stale-while-revalidate=604800';
  // The assets: their names carry their content's fingerprint (anims.3f9c1a2b7d.glb, tools/release/build.mjs), so a
  // changed file is a new name, and a browser may keep each one for a year without asking again.
  const FOREVER = 'public, max-age=31536000, immutable';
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
      { source: '/assets/(.*)', headers: cache(FOREVER) },
      { source: '/assets-lite/(.*)', headers: cache(FOREVER) },
      { source: '/assets-lite/manifest.json', headers: cache(FRESH) },
      { source: '/(.*)\\.glb', headers: type('model/gltf-binary') },
      { source: '/(.*)\\.hdr', headers: type('application/octet-stream') },
      { source: '/(.*)\\.ogg', headers: type('audio/ogg') },
      { source: '/(.*)\\.json', headers: type('application/json; charset=utf-8') },
      { source: '/(.*)\\.webmanifest', headers: type('application/manifest+json; charset=utf-8') },
    ],
  };
}

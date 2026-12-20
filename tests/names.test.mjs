// The cast was renamed (2026-12-20): Wren is Iris, Tally is Lethe, Tick is Argus, Oda is Charon, Sol is Adrian,
// Guards are Shades, the Keeper is the Warden and Evergreen is Elysium. Internal ids kept their old spelling
// (usher, registrar, G.op, kind 'oda', sfx('tick'), the {tally} {tick} {wren} key tokens, camelCase names such as
// spawnGuard), so only a whole word with a capital is a display name. This catches one creeping back in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OLD = /\b(Wren|WREN|Tally|TALLY|Tick|TICK|Oda|ODA|Sol|SOL|Guards?|GUARDS?|Keeper|KEEPER|Evergreen|EVERGREEN)\b/g;
// Whole words that may stay: the game's title, key tokens resolved by src/prompts.js, the fight cue for a
// raised guard (the combat stance, not the enemy), and the clock's own sound in Charon's line at the tower.
const ALLOW = ['Between Ticks', '{WREN}', '{TALLY}', "'GUARD UP'", "'GUARD BROKEN'", 'Tick, then tick.'];
// Weft words the player types: the old ones still run as aliases (src/weft_host.js ALIAS, src/weft.js
// EVENT_ALIAS) but nothing shown should teach them.
const OLD_WEFT = /@wren\b|@keeper\b|\?guards\b|(?<!\w)\.onwren\b|\bon guard [a-z]/g;     // d.onwren is scenario data, not Weft

const files = dir => readdirSync(dir).flatMap(n => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.(js|mjs)$/.test(n) ? [p] : [];
});

test('no old cast name is left in src, index.html or the manifest', () => {
  const hits = [];
  for (const p of [...files(join(ROOT, 'src')), join(ROOT, 'index.html'), join(ROOT, 'manifest.webmanifest')]) {
    readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
      let rest = line;
      for (const a of ALLOW) rest = rest.split(a).join('');
      for (const m of rest.matchAll(OLD)) hits.push(`${p.slice(ROOT.length)}:${i + 1}  ${m[0]}  ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(hits, []);
});

test('the Weft help, book and tiles teach only the new names', () => {
  const hits = [];
  for (const f of ['src/weft_book.js', 'src/console.js', 'src/loom_tiles.js', 'src/ui/loom.js', 'src/weft_host.js']) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(OLD_WEFT)) hits.push(`${f}:${i + 1}  ${m[0]}`);
    });
  }
  assert.deepEqual(hits, []);
});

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

// The second rename (2026-12-22): the myth names and the jargon became plain words, all held in src/names.js.
// Lethe is Control, Argus is Max, Charon is Ruth, the Shades are the Watchers, Elysium is the City, Slack is hack time,
// the loom and its threads of Weft are Max's scripts, and the camp's Returners, Breakers and Keepers are Go back,
// Break out and Stay put. Only text the player can read is scanned: every string literal and template part in src
// (through a small lexer, so comments and identifiers never count), plus the page and the model prompts in serve.py.
import { strings } from './helpers/strings.mjs';
import { Nm, Cap, Up, poss, cap } from '../src/names.js';

const MYTH = /\b(Lethe|LETHE|Argus|ARGUS|Charon|CHARON|Shades?|SHADES?|Elysium|ELYSIUM|Slack|SLACK|slack|[Ll]ooms?|LOOM|[Ww]eft|WEFT|[Tt]hreads?|THREADS?|[Ww]eave|[Ww]oven|Returners?|Breakers|Keepers|RET|BRK|District 01|DISTRICT 01)\b/g;
// A string with no space, all lower case, is an id (a sound, a storage key, a CSS selector, a module path), not text.
const isId = s => /^[a-z0-9_.#\/-]+$/.test(s);
// GLSL source rides in template strings; its comments are not text.
const isShader = s => /\buniform\b|gl_FragColor|void main\(|\bvec[234]\b|\bfloat \w+ =/.test(s);

test('no myth name or old jargon is left in any text the player reads', () => {
  const hits = [];
  for (const p of files(join(ROOT, 'src'))) {
    if (p.endsWith('/names.js')) continue;
    for (const s of strings(readFileSync(p, 'utf8'))) {
      if (isId(s.text) || isShader(s.text)) continue;
      for (const m of s.text.replace(/\{[A-Za-z0-9]+\}/g, '').replace(/[\w-]+="[^"]*("|$)/g, '').matchAll(MYTH)) hits.push(`${p.slice(ROOT.length)}:${s.line}  ${m[0]}  ${s.text.trim().slice(0, 90)}`);
    }
  }
  for (const f of ['index.html', 'manifest.webmanifest']) {
    readFileSync(join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      const text = line.replace(/<[^>]*>/g, ' ').replace(/\b(id|class)="[^"]*"/g, '');
      for (const m of text.matchAll(MYTH)) if (!/#loom|loom\./.test(line)) hits.push(`${f}:${i + 1}  ${m[0]}`);
    });
  }
  assert.deepEqual(hits, []);
});

test('the model prompts in serve.py use the new names; the old words are only accepted, never said', () => {
  const hits = [];
  readFileSync(join(ROOT, 'serve.py'), 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*#/.test(line) || /OLD_SAYS = |^\s+'a Guard': |^\s+'a Guard vaulting a car': |WHOS = |EVENT_WORDS \| |\.replace\('a (Guard|Shade) vaulting/.test(line)) return;
    for (const m of line.replace(/#.*$/, '').matchAll(/\b(Lethe|Argus|Charon|Shades?|Elysium|Slack|slack|loom|Weft)\b/g)) hits.push(`serve.py:${i + 1}  ${m[0]}`);
  });
  assert.deepEqual(hits, []);
});

test('src/names.js: the tables and the helpers that keep sentences right', () => {
  assert.equal(Nm.control, 'Control'); assert.equal(Nm.max, 'Max'); assert.equal(Nm.ruth, 'Ruth');
  assert.equal(Nm.city, 'the City'); assert.equal(Cap.city, 'The City'); assert.equal(Up.city, 'THE CITY');
  assert.equal(poss(Nm.max), "Max's"); assert.equal(poss('the Watchers'), "the Watchers'"); assert.equal(cap('hack time'), 'Hack time');
  assert.equal(Up.hackTime, 'HACK TIME'); assert.equal(Nm.buttons, 'Buttons');
  // Every table has the same keys, and nothing in them is empty.
  assert.deepEqual(Object.keys(Cap), Object.keys(Nm)); assert.deepEqual(Object.keys(Up), Object.keys(Nm));
  for (const v of Object.values(Nm)) assert.ok(typeof v === 'string' && v.length);
});

test('the lexer behind the scan sees text and skips comments, identifiers and regular expressions', () => {
  const s = strings("// Lethe in a comment\nconst Lethe = /Lethe's/g; f('Max ' + `a ${x ? 'b' : `c${1}`} d`); /* Argus */ x = 4 / 2; y = 'e';");
  assert.deepEqual(s.map(p => p.text), ['Max ', 'a ', 'b', 'c', '', ' d', 'e']);
});

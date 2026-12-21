// Seeing the rules is gold seam lines, never green falling code (owner's call, 2026-12-21). Bullet time's edges, the
// impact frames, the district's curtain and Argus's seam marker all speak the gap's language: warm gold hairlines
// over a drained picture. Source-level checks, so a later change cannot quietly bring the green back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const R = src('render3d.js');
// The body of a top-level function: from its header to the next line that starts a new top-level declaration.
const body = (s, name) => { const a = s.indexOf('function ' + name + '('); assert.ok(a >= 0, name); const b = s.slice(a + 1).search(/\n(function|const|let|export|\/\*)/); return s.slice(a, a + 1 + b); };
// [r, g, b] triples written as rgba(...) or vec3(...): green-dominant means green well above both red and blue.
const greenish = (r, g, b, k) => g > r + k && g > b + k;

test('bullet time draws gold seams at the edges, never rows of glyphs', () => {
  const bt = body(R, 'bulletTime');
  assert.doesNotMatch(bt, /fillText|GLYPH|Menlo|monospace|RAIN/, 'no text in bullet time');
  assert.match(bt, /SEAMS/, 'the edge seams');
  assert.match(bt, /lineTo/, 'drawn as hairlines');
  assert.doesNotMatch(R, /\bGLYPH\b|\bRAIN\b/, 'the glyph rain is gone from the renderer');
});

test('no hue turn anywhere in the 3D grade: bullet time, the gap and the impact frames stay off green', () => {
  assert.doesNotMatch(R, /hue-rotate/, 'no hue-rotate in render3d');
  for (const f of ['bulletTime', 'goldTime', 'impactFrame']) assert.doesNotMatch(body(R, f), /hue-rotate/, f);
  const imp = R.match(/const IMPACT_INK = '([^']+)', IMPACT_TINT = '([^']+)'/);
  assert.ok(imp, 'the impact filters');
  assert.match(imp[2], /sepia/, 'impact frames are black and amber');
  assert.match(R, /IMPACT_INVERT = IMPACT_INK \+ ' invert\(1\)' \+ IMPACT_TINT/, 'a finisher still inverts, to bone white and black');
  assert.doesNotMatch(R, /IMPACT_GREEN/);
});

test('no green-dominant overlay colours in the renderer', () => {
  for (const m of R.matchAll(/rgba\((\d+),\s*(\d+),\s*(\d+)/g)) assert.ok(!greenish(+m[1], +m[2], +m[3], 40), 'green overlay ' + m[0]);
});

test('the district edge is a curtain of gold threads: no glyph atlas, no green constants', () => {
  const e = body(R, 'buildEdge');
  assert.doesNotMatch(e, /fillText|GLYPH|Menlo|texture2D|CanvasTexture|sampler2D/, 'no glyph atlas');
  const v = [...e.matchAll(/vec3\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)/g)];
  assert.ok(v.length >= 3, 'colour constants found');
  for (const m of v) assert.ok(!greenish(+m[1], +m[2], +m[3], 0.05), 'green colour in the edge shader: ' + m[0]);
  for (const s of ['thread', 'glint', 'tick', 'seam', 'ring', 'flash', 'haze', 'prox']) assert.match(e, new RegExp('float ' + s + '\\b'), s);
  assert.match(e, /seen \* code \+ vec3\(1\.0, 0\.93, 0\.8\) \* haze \* \(1\.0 - code\)/, 'the pale heat shimmer before she knows');
});

test('a seam Argus finds is marked in gold', () => {
  const f = src('ui/field.js');
  assert.match(f, /SEAM = '#ffd27a'/);
  assert.match(f, /color = seam \? SEAM : BONE/);
});

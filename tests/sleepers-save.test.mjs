// Continue keeps every conversation where it was (src/persuade.js sleepersWord / sleepersBack, src/checkpoint.js `sl`).
// A live play-test found a Continue put every sleeper back to their first afternoon: Bas had beaten the arcade and Ines
// had answered her question, and both were back at doubt 1; Elias had Iris's word (a one-shot offer, saved as a flag)
// and was back at 0, and as the offer never came back he could never wake. Each side runs in a process of its own
// (tests/helpers/sleepers_run.mjs), so the Continue is into a freshly rolled city, as in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clean, cleanSleepers } from '../src/checkpoint.js';

const run = fileURLToPath(new URL('./helpers/sleepers_run.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'bt-sleepers-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));
const go = (env) => JSON.parse(execFileSync(process.execPath, [run], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop());
function resume(save, seed, name) {
  const file = join(dir, name + '.json');
  writeFileSync(file, JSON.stringify(save));
  return go({ MODE: 'resume', SAVE: file, SEED: String(seed) });
}

for (const seed of [3, 11]) {
  test(`seed ${seed}: every sleeper's convince state comes back exactly after Continue, in a newly rolled city`, () => {
    const made = go({ MODE: 'make', SEED: String(seed) });
    const P = made.people;
    // What was won before the save, the real way.
    assert.equal(P.r5.doubt, 3, 'Elias: words, proof and her word'); assert.equal(made.save.story.eliasPromise, true);
    assert.ok(P.r4.shown, 'Bas saw the score'); assert.ok(P.r4.doubt >= 2);
    assert.equal(P.r3.doubt, 3, 'Ines heard her own argument and saw the clock'); assert.equal(made.save.story.inesLie, false, 'and was told the truth');
    assert.ok(P[made.anon].tried.length === 1 && P[made.anon].patience < 2, 'someone else: one hold crossed off, patience spent');
    assert.ok(P.r1.rel > 70, 'Cass: coins and a chat');
    assert.equal(made.elias.wake.disabled, false, 'Elias can be woken before the save');
    assert.ok(JSON.stringify(made.save).length < 3000, 'the checkpoint stays small');

    const back = resume(made.save, seed * 7 + 1, 'seed' + seed);
    // Someone nobody has talked to is left out of the save, and what holds them is rolled again with their traits.
    const kept = new Set(made.save.sl.split(' ').map(w => 'r' + parseInt(w[0], 36)));
    assert.ok(['r1', 'r3', 'r4', 'r5', made.anon].every(id => kept.has(id)), 'everyone Iris talked to is in the save');
    const as = (id, x) => (kept.has(id) ? x : { ...x, hold: '' });
    for (const id of Object.keys(P)) assert.deepEqual(as(id, back.people[id]), as(id, P[id]), `${id} comes back exactly as saved`);
    assert.equal(back.elias.wake.disabled, false, 'Elias can still be woken after Continue: ' + back.elias.wake.note);
    assert.deepEqual(back.elias.card.slots.map(s => s.done), [true, true, true], 'his card: words, proof and her word');
    assert.equal(back.elias.card.doubt, 3);
    // And the save written after the Continue says the same thing again.
    assert.equal(back.save.sl, made.save.sl, 'written back unchanged');
  });
}

test('an older save without the sleepers: Elias gets the mark of her word back, Ines her answered question', () => {
  const made = go({ MODE: 'make', SEED: '5' });
  const old = JSON.parse(JSON.stringify(made.save));
  delete old.sl;
  const back = resume(old, 77, 'old');
  assert.equal(back.people.r5.doubt, 3, 'Elias: her word made three, and the offer is never made twice');
  assert.equal(back.elias.wake.disabled, false, 'so he can be woken: ' + back.elias.wake.note);
  assert.equal(back.people.r3.doubt, 3, 'Ines answered her question at three');
  assert.equal(typeof back.save.sl, 'string', 'and from now on the save keeps the sleepers');
});

test('the sleepers section is read word by word: junk and repeated slots are dropped, an older save has none', () => {
  assert.equal(cleanSleepers('5301v00402s3 5301v00402s3 xx 9!01v00402s3 a200000202s0'), '5301v00402s3 a200000202s0');
  assert.equal(cleanSleepers('5301v00402s9'), '', 'a hold that does not exist');
  const base = { v: 1, stage: 4, t: 10, freed: '' };
  assert.equal('sl' in clean(base), false, 'none in an older save');
  assert.equal(clean({ ...base, sl: '5301v00402s3' }).sl, '5301v00402s3');
  assert.equal(clean({ ...base, sl: '' }).sl, '', 'kept empty: nobody has moved yet, which is not the same as an older save');
});

test('a camp scene still waiting for Iris (Elias face to face, Ines told the truth by Ruth) survives a Continue', async () => {
  const { G, emit } = await import('../src/state.js');
  const { initRescues, updateRescues } = await import('../src/rescues.js');
  const { SLEEPERS } = await import('../src/script/rescues.js');
  const elias = { authored: 'elias', name: 'Elias', id: 'r5', out: true }, ines = { authored: 'ines', name: 'Ines', id: 'r3', out: true };
  Object.assign(G, { residents: [], freed: [elias, ines], camp: null, stage: 4, realm: 'sim', control: 'wren', dialog: null, fade: null, story: { inesLie: true } });
  initRescues();
  emit('out', elias); emit('out', ines);
  assert.deepEqual(G.story.campDue, ['elias', 'ines'], 'kept with the story flags, which the checkpoint saves');
  // A Continue: a fresh load starts the street's queues empty, and the story flags come back as saved.
  const kept = JSON.parse(JSON.stringify(G.story));
  initRescues(); G.story = kept; G.realm = 'real';
  for (let i = 0; i < 3 && !G.dialog; i++) updateRescues(1);
  assert.ok(G.dialog && G.dialog.pages.includes(SLEEPERS.elias.camp.at(-1)[1]), 'Elias says his piece at the camp');
  assert.deepEqual(G.story.campDue, ['ines'], 'and is crossed off; Ines is next');
  G.dialog = null; for (let i = 0; i < 3 && !G.dialog; i++) updateRescues(1);
  assert.ok(G.dialog && /told her/.test(G.dialog.sub)); assert.deepEqual(G.story.campDue, []);
  G.dialog = null; G.realm = 'sim';
});

test('review repro: a camp scene is never played for someone taken back, and a save cannot name a scene that is not one', async () => {
  const { G, emit } = await import('../src/state.js');
  const { initRescues, updateRescues } = await import('../src/rescues.js');
  const elias = { authored: 'elias', name: 'Elias', id: 'r5', out: true };
  // Out, then taken back by Control before Iris visits the Hall: the scene waiting for him goes with him.
  Object.assign(G, { residents: [], freed: [elias], camp: null, stage: 4, realm: 'sim', control: 'wren', dialog: null, fade: null, story: {} });
  initRescues(); emit('out', elias);
  assert.deepEqual(G.story.campDue, ['elias']);
  G.freed = []; elias.out = false; emit('taken', elias);
  assert.deepEqual(G.story.campDue, [], 'taken back: crossed off');
  // A save written before that rule (his scene still due, nobody at the camp): Continue does not play it.
  initRescues(); G.story = { campDue: ['elias'] }; G.realm = 'real';
  for (let i = 0; i < 4; i++) updateRescues(1);
  assert.equal(G.dialog, null, 'nobody at the camp to say it');
  // Names that are not scenes, including the ones every object has: dropped quietly, nothing thrown.
  G.story = { campDue: ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'mira'] };
  assert.doesNotThrow(() => { for (let i = 0; i < 12; i++) updateRescues(1); });
  assert.equal(G.dialog, null); assert.deepEqual(G.story.campDue, []);
  G.realm = 'sim';
});

test('verify repros: no camp scene for someone gone back under, none about a lie never told, and junk in the queue is harmless', () => {
  const made = go({ MODE: 'make', SEED: '3' });
  const base = JSON.parse(JSON.stringify(made.save));
  const camp = (save, name) => { const file = join(dir, name + '.json'); writeFileSync(file, JSON.stringify(save)); return go({ MODE: 'camp', SAVE: file, SEED: '5' }); };
  const with_ = (freed, m, story) => ({ ...base, freed, camp: { ...(base.camp || {}), ...(m ? { m } : {}) }, story: { ...base.story, ...story } });
  // Elias out, then gone back under (camp row "05b"): he is on his cot, not at the camp to say anything.
  let r = camp(with_('05-', '05b', { campDue: ['elias'] }), 'camp-elias-back');
  assert.equal(r.under.elias, true, 'he is back under after the Continue'); assert.deepEqual(r.played, [], 'and his scene does not play');
  // The same for Ines, told the lie.
  r = camp(with_('03-', '03b', { campDue: ['ines'], inesLie: true }), 'camp-ines-back');
  assert.deepEqual(r.played, []);
  // Ines at the camp but never told the lie: the scene is about the lie, so it does not play.
  r = camp(with_('03-', null, { campDue: ['ines'], inesLie: false }), 'camp-ines-nolie');
  assert.deepEqual(r.played, [], 'no scene about a lie she was never told');
  // Each one at the camp with their scene owed: it plays (the rule is not just "never").
  r = camp(with_('03-05-', null, { campDue: ['ines', 'elias'], inesLie: true }), 'camp-both');
  assert.equal(r.played.length, 2, 'both play: ' + r.played); assert.deepEqual(r.due, []);
  // A queue that is not a list at all: read as empty, nothing thrown, and Elias walking out after it still has his.
  r = camp(with_('', null, { campDue: true }), 'camp-junk');
  assert.equal(r.threw, null); assert.deepEqual(r.due, []);
});

test('review repro: !stir is once per sleeper, across a Continue too', () => {
  const made = go({ MODE: 'stir', SEED: '3' });
  assert.equal(made.first, true); assert.equal(made.again, 'already stirred'); assert.equal(made.doubt, 1);
  const back = resume(made.save, 31, 'stir');
  assert.equal(back.people.r5.stirred, true, 'still stirred'); assert.equal(back.people.r5.doubt, 1, 'with the doubt it gave');
  assert.equal(back.stirAgain, 'already stirred', 'and Max cannot do it twice');
});

test('review repro: a save in the middle of Max talking to Mira through a camera keeps the talk, after every page', () => {
  const made = go({ MODE: 'mira', SEED: '3' });
  assert.ok(made.saves.length >= 3, 'a save on each of his pages: ' + made.saves.length);
  assert.equal(made.after.argusSpoke, true); assert.equal(made.after.doubt, 3, 'the whole talk: three marks');
  made.saves.forEach((save, k) => {
    const back = resume(save, 40 + k, 'mira' + k);
    assert.equal(back.mira.doubt, made.start, `page ${k + 1}: as she was before the talk`);
    assert.equal(back.mira.argusSpoke, false, `page ${k + 1}: the talk is not spent`);
    assert.equal(back.mira.camera, true, `page ${k + 1}: the camera is offered again`);
  });
});

test('the camp\'s doubter is kept: once settled it never comes up again after Continue, and one still sitting apart is still there', () => {
  const made = go({ MODE: 'make', SEED: '9' });
  const base = { ...JSON.parse(JSON.stringify(made.save)), freed: '07-08-09-' };       // three out: the doubter is due
  const done = resume({ ...base, story: { ...base.story, doubter: 'done' } }, 21, 'doubt-done');
  assert.equal(done.doubt, 'done', 'talked round (or gone back) before the save: settled for good');
  assert.equal(done.save.story.doubter, 'done', 'and the next save says so too');
  const sitting = resume({ ...base, story: { ...base.story, doubter: 'r7:30' } }, 22, 'doubt-sitting');
  assert.deepEqual(sitting.doubt, { id: 'r7', t: 30, out: true }, 'the same person, the same time left');
  assert.equal(sitting.save.story.doubter, 'r7:30');
  // Not someone who is out (taken back since), or junk: nobody is sitting apart, and the event can come in its turn.
  for (const f of ['r12:30', 'r7:abc', 7]) assert.equal(resume({ ...base, story: { ...base.story, doubter: f } }, 23, 'doubt-bad').doubt, null, String(f));
  // Review repro: Petra (r7) died at the camp, so she stays in G.freed (her rescue counts) but cannot sit apart.
  assert.equal(resume({ ...base, camp: { ...(base.camp || {}), m: '07d' }, story: { ...base.story, doubter: 'r7:30' } }, 25, 'doubt-dead').doubt, null, 'nobody dead sits apart');
  // An older save has no flag at all: it still loads, as before.
  const old = resume(base, 24, 'doubt-old');
  assert.equal(old.doubt, null); assert.equal('doubter' in old.save.story, false);
});

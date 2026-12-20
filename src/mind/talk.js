// When Iris talks to someone, the model may give them their own words. The written line is always on the page first;
// a generated one replaces it only if it arrives within a beat, passes every check, and the same page is still showing.
// Persuasion and the story's scripted lines are never handed over: only small talk is.
import { G } from '../state.js';
import { ask, modelLive, cached } from './model.js';
import { facts } from './brain.js';

const BEAT = 2500;           // ms: past this, the written line stands
export function voice(a, situation, fallback) {
  const d = G.dialog, f = a && facts(a);
  if (!d || !f || !modelLive() || d.pages[d.idx] !== fallback) return false;
  const idx = d.idx;
  // Early on, everyone says the same thing twice, word for word: so the key leaves the dice out.
  const key = `${a.id}:${situation}:${G.stage < 2 ? 'early' : G.stage}:${a.awake ? 1 : 0}:${a.doubt ?? ''}`;
  const hit = cached(key);
  if (hit) { d.pages[idx] = hit; return true; }
  const sub = d.sub || '';
  d.sub = sub + ' · …'; d.thinking = true;
  ask('talk', { ...f, situation }, { key, wait: BEAT }).then(line => {
    if (G.dialog !== d) return;
    d.sub = sub; d.thinking = false;
    if (line && d.pages[idx] === fallback) d.pages[idx] = line;
  });
  return true;
}

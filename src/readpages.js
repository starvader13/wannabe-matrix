// Pages of talk she has read before (Batch I, from the full-flow audit: about 21 pages before the first fight, ten
// of them Ruth's, and nothing let a player who had read them once, before a reload or on a second play, through them
// faster). Every word stays: a page read once may be skipped, never cut. Kept beside the settings (not in the save),
// so a new game started on the same machine knows them too (on purpose: a replay can skip what it has read).
//
// A page is known by its scene, its speaker and its words together (the same words in another scene, or from someone
// else, are a different page). The skip has its own control (src/ui.js: Z, a pad's X, the chip on glass); Esc and B
// keep their old meaning.
import { G } from './state.js';
import { recall, keep } from './settings.js';

const KEY = 'pagesRead', MAX = 900;
let read = null;
// A short fingerprint (djb2, base 36): enough to know a page again, small enough to keep hundreds.
export const hash = text => {
  let h = 5381;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};
// The page idx of a dialog: scene (d.scene, else its first speaker), the page's own speaker, and its words.
export const pageKey = (d, i = d.idx) => hash([d.scene || d.speaker || '', (d.speakers && d.speakers[i]) || d.speaker || '', d.pages[i]].join('\u0001'));
function load() {
  if (read) return read;
  read = new Set(String(recall(KEY) || '').split(',').filter(Boolean));
  return read;
}
export const readBefore = (d, i = d.idx) => i >= 0 && i < d.pages.length && load().has(pageKey(d, i));
export function markRead(d, i = d.idx) {
  if (!(i >= 0 && i < d.pages.length)) return;
  const s = load(), k = pageKey(d, i);
  if (s.has(k)) return;
  s.add(k);
  if (s.size > MAX) s.delete(s.values().next().value);
  keep(KEY, [...s].join(','));
}
export function forgetPages() { read = new Set(); keep(KEY, ''); }

// Whether the page showing can be skipped (it was read before, and it is not where a choice is made).
export const canSkip = d => !!d && d.pages.length > 0 && !(d.options && d.idx === d.pages.length - 1) && readBefore(d);
// Skip from the page showing: past it and each page after it that was read before, one at a time (each page's onPage
// runs, and may change the pages or the choices: the next is judged on what is there then), stopping at the first new
// page, the choices, or the end of the talk (its onEnd runs). Returns how many pages went by.
export function skipRead(d) {
  let n = 0;
  while (G.dialog === d && canSkip(d) && n < 200) {
    n++;
    if (d.idx < d.pages.length - 1) { d.idx++; if (d.onPage) d.onPage(d); }
    else { G.dialog = null; if (d.onEnd) d.onEnd(); }
  }
  return n;
}

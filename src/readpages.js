// Pages of talk she has read before (Batch I, from the full-flow audit: about 21 pages before the first fight, ten
// of them Ruth's, and nothing let a player who had read them once, before a reload or on a second play, through them
// faster). Every word stays: a page read once may be skipped, never cut. Kept beside the settings (not in the save),
// so a new game started on the same machine knows them too.
import { recall, keep } from './settings.js';

const KEY = 'pagesRead', MAX = 900;
let read = null;
// A short fingerprint of a page's words (djb2, base 36): enough to know a page again, small enough to keep hundreds.
export const pageKey = text => {
  let h = 5381;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};
function load() {
  if (read) return read;
  read = new Set(String(recall(KEY) || '').split(',').filter(Boolean));
  return read;
}
export const readBefore = text => load().has(pageKey(text));
export function markRead(text) {
  const s = load(), k = pageKey(text);
  if (s.has(k)) return;
  s.add(k);
  if (s.size > MAX) s.delete(s.values().next().value);
  keep(KEY, [...s].join(','));
}
export function forgetPages() { read = new Set(); keep(KEY, ''); }

// Where a skip from page idx lands: the first page not read before, else the page with the choices (never skipped:
// a choice is always made by hand), else the end (-1). Returns idx itself when the page showing has not been read.
export function skipTo(d) {
  const last = d.pages.length - 1, stop = d.options ? last : Infinity;
  let i = d.idx;
  if (i >= stop || !readBefore(d.pages[i])) return i;
  while (i < d.pages.length && i < stop && readBefore(d.pages[i])) i++;
  return i >= d.pages.length ? -1 : i;
}
// Whether the page showing can be skipped (it was read before, and it is not where a choice is made).
export const canSkip = d => !!d && !(d.options && d.idx === d.pages.length - 1) && readBefore(d.pages[d.idx]);

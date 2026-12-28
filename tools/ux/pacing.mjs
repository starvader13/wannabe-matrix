// Message pacing from a tools/ux/sim.mjs log (Batch I): is every line shown in time, and long enough to read?
// Usage: SEED=7 LESSONS=teach node tools/ux/sim.mjs > log.txt; node tools/ux/pacing.mjs log.txt [--check] [--list]
//   flash    a line on screen under 1 s (a voice's line, a feed row on the phone's one-line feed, a banner)
//   short    a line on screen for less than its reading time, max(2.5 s, letters / 17), with 0.2 s of slack
//   late     a line first shown more than LATE (10) s after it was said (a banner: after it was asked for); a line
//            of the script itself (src/pace.js story, SAY MAX*), STORY_LATE (20) s
//   lost     a line said and never shown, that nothing chose to drop (overwritten while it waited)
//   dropped  a line let go unshown on purpose (src/pace.js: waited too long, or its moment had passed)
// --check exits 1 when a count is over its limit (LIMITS below; tests/pacing.smoke.mjs runs it on several seeds).
// Works on logs from before Batch I too (no SAY rows: a line counts as said when it first became the voice's line).
import { readFileSync } from 'node:fs';

// (Batch I after: flash 5-10, short 5-10, late 0, lost 0-1 on seeds 3, 7, 11 and SOLIDS TRAFFIC 3; before: flash 16-21,
// short 13-18, late 7-11, lost 24-28. Flashes left are lines a warning cut, and feed rows a warning pushed off.)
export const LIMITS = { flash: 14, short: 16, late: 2, lost: 3 };
export const LATE = 10, STORY_LATE = 20;
const ROW = /^\[\s*([\d.]+)\] st(\d) (\w+)\s+(\w+)\s*\| ?(.*)$/;
const SHOWN = { S_CTRL: 'CTRL', S_MAX: 'MAX', S_THNK: 'THINK', S_FEED: 'FEED', S_BAN: 'BAN' };
const on = v => v && v !== 'false';
// Lines that are counts or labels, not sentences to read (a doubt tally, a number).
const counter = text => /^\d|^Doubt \d|doubt \d\/3$/.test(text);

export function pacing(src) {
  const rows = [];
  for (const ln of src.split('\n')) { const m = ROW.exec(ln); if (m) rows.push({ t: +m[1], st: +m[2], realm: m[3], k: m[4], text: m[5] }); }
  const hasSay = rows.some(r => r.k === 'SAY');
  const out = { flash: [], short: [], late: [], lost: [], dropped: [] };
  // When each line was said: SAY rows (voice + text), or else the raw row when it first became the voice's line.
  const story = new Set();          // lines of the script itself (SAY MAX*): they may wait STORY_LATE seconds
  const said = new Map(), add = (key, t) => { if (!said.has(key)) said.set(key, []); said.get(key).push(t); };
  for (const r of rows) {
    if (r.k === 'SAY') {
      const sp = r.text.indexOf(' '), voice = r.text.slice(0, sp).replace('*', ''), key = voice + '|' + r.text.slice(sp + 1);
      add(key, r.t);
      if (r.text[sp - 1] === '*') story.add(key);
    }
    else if (!hasSay && ['CTRL', 'MAX', 'THINK'].includes(r.k) && on(r.text)) add(r.k + '|' + r.text, r.t);
    if (r.k === 'BANNR' && on(r.text)) add('BAN|' + r.text.split(' — ')[0], r.t);
    if (r.k === 'BASK') add('BAN|' + r.text, r.t);
    if (r.k === 'DROP') {
      const [voice, why, ...rest] = r.text.split(' '), text = rest.join(' ');
      out.dropped.push(`${r.t} ${voice} ${why} "${text.slice(0, 90)}"`); add('DROP|' + voice + '|' + text, r.t);
      if (why === 'over') add('OVER|' + text, r.t);
    }
  }
  const before = (key, t) => { const l = said.get(key); if (!l) return null; let b = null; for (const x of l) if (x <= t + 0.05) b = x; return b; };
  // Time on screen, per showing of a line: from when it was said (a voice), asked for (a banner) or came in (a feed row)
  // to the next time it is, every span added up. A line put aside (a warning, a banner, a talk; the logger's bot opens
  // and shuts talks in a tenth of a second, which no player does) and back from its start later is one showing.
  const occ = new Map(), seenShown = new Map(), cur = {};
  const span = (k, c, t) => {
    const key = SHOWN[k] + '|' + c.text, t0 = before(key, c.t) ?? c.t, id = key + '|' + t0;
    const o = occ.get(id) || { k, text: c.text, t: c.t, d: 0, end: t };
    o.d += t - c.t; o.end = t; occ.set(id, o);
  };
  for (const r of rows) {
    if (r.k === 'FEED' && on(r.text)) add('FEED|' + r.text, r.t);
    if (!SHOWN[r.k]) continue;
    const c = cur[r.k];
    if (c && on(c.text)) span(r.k, c, r.t);
    cur[r.k] = r;
    if (!on(r.text) || r.k === 'S_FEED') continue;
    const key = SHOWN[r.k] + '|' + r.text, t0 = before(key, r.t);
    if (!seenShown.has(key)) seenShown.set(key, []);
    const shows = seenShown.get(key), again = t0 != null && shows.some(s => s >= t0 - 0.05);
    shows.push(r.t);
    // (Its first showing since it was said: one cut short and brought back is not late again.)
    if (t0 != null && !again && r.t - t0 > (story.has(key) ? STORY_LATE : LATE)) out.late.push(`${r.t} ${r.k} +${(r.t - t0).toFixed(1)}s "${r.text.slice(0, 90)}"`);
  }
  const end = rows.length ? rows[rows.length - 1].t : 0;
  for (const k of Object.keys(cur)) if (cur[k] && on(cur[k].text)) span(k, cur[k], end);
  for (const o of occ.values()) {
    const need = Math.max(2.5, o.text.length / 17);
    if (counter(o.text) || end - o.end < 0.05) continue;
    // (Taken off because its moment had passed, src/pace.js while: the defence over, the one she walked out gone.)
    if ((said.get('OVER|' + o.text) || []).some(t => t >= o.t - 0.05 && t <= o.end + 0.2)) continue;
    if (o.d < 1) out.flash.push(`${o.t} ${o.k} ${o.d.toFixed(1)}s "${o.text.slice(0, 90)}"`);
    else if (o.d < need - 0.2) out.short.push(`${o.t} ${o.k} ${o.d.toFixed(1)}s<${need.toFixed(1)} "${o.text.slice(0, 90)}"`);
  }
  // Said in the street (not in a talk's own pages, nor the Hall, where no subtitle is drawn) and never shown.
  for (const [key, ts] of said) {
    const [voice] = key.split('|');
    if (voice === 'DROP' || voice === 'BAN' || voice === 'OVER' || voice === 'FEED') continue;
    const text = key.slice(voice.length + 1), shows = seenShown.get(key) || [], drops = said.get('DROP|' + key) || [];
    for (const t of ts) {
      const row = rows.find(r => r.t >= t);
      if (row && row.realm === 'real') continue;
      const nextSay = ts.find(x => x > t) ?? Infinity;
      if (shows.some(s => s >= t - 0.05 && s < nextSay + 0.05) || drops.some(d => d >= t - 0.05)) continue;
      if (end - t < 8) continue;                    // (still waiting when the log ends)
      out.lost.push(`${t} ${voice} "${text.slice(0, 90)}"`);
    }
  }
  return out;
}

export function check(out, limits = LIMITS) {
  const over = [];
  for (const [k, n] of Object.entries(limits)) if (out[k].length > n) over.push(`${k} ${out[k].length} > ${n}`);
  return over;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2], list = process.argv.includes('--list');
  const out = pacing(readFileSync(file, 'utf8'));
  for (const k of Object.keys(out)) {
    console.log(`${k.padEnd(8)} ${out[k].length}`);
    if (list) for (const l of out[k].slice(0, 80)) console.log('    ' + l);
  }
  if (process.argv.includes('--check')) { const over = check(out); if (over.length) { console.log('OVER: ' + over.join(', ')); process.exit(1); } }
}

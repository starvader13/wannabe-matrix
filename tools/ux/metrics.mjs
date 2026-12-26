// Numbers from a tools/ux/sim.mjs log: how crowded the screen gets, and where the messages trip over each other.
//   SEED=7 LESSONS=teach node tools/ux/sim.mjs > log.txt; node tools/ux/metrics.mjs log.txt [--list]
import { readFileSync } from 'node:fs';

const file = process.argv[2], list = process.argv.includes('--list');
const rows = [];
for (const ln of readFileSync(file, 'utf8').split('\n')) {
  const m = /^\[\s*([\d.]+)\] st(\d) (\w+)\s+(\w+)\s*\| ?(.*)$/.exec(ln);
  if (m) rows.push({ t: +m[1], st: +m[2], realm: m[3], k: m[4], text: m[5] });
}
const SIX = ['Cass', 'Nico', 'Ines', 'Bas', 'Elias', 'Mira'];
const MSG = new Set(['OBJ', 'BANNR', 'THINK', 'CTRL', 'MAX', 'NOPE', 'FEED', 'LESSN']);
const norm = s => s.replace(/\d+/g, '#');
const out = {};

// 1. Busy moments: half seconds in which 4 or more new messages came up (a count ticking over is not new). A log with
// the S_ lines (what a desktop window shows once the voices take turns) is counted on those; an older log on the raw
// lines, which a desktop showed all at once (and the feed's newest line only).
const SEEN = rows.some(r => r.k.startsWith('S_'));
const VIS = SEEN ? new Set(['OBJ', 'LESSN', 'NOPE', 'S_BAN', 'S_CTRL', 'S_MAX', 'S_THNK', 'S_FEED']) : MSG;
const lastN = {}, buckets = new Map();
let think = '';
for (const r of rows) {
  if (!VIS.has(r.k) || !r.text || r.text === 'false') continue;
  const n = norm(r.text);
  if (lastN[r.k] === n) continue;
  lastN[r.k] = n;
  if (r.k === 'THINK' || r.k === 'S_THNK') think = r.text;
  if ((r.k === 'FEED' || r.k === 'S_FEED') && r.text === think) continue;            // her thought copied into the feed is one message
  const b = Math.floor(r.t * 2);
  buckets.set(b, (buckets.get(b) || 0) + 1);
}
out.busyHalfSeconds = [...buckets.values()].filter(v => v >= 4).length;
out.busyCountedOn = SEEN ? 'what the screen shows (turns taken)' : 'raw lines (all shown at once)';
// Seconds with three or more voices on screen at once (Control, Max, a thought, the feed's line, a banner).
if (SEEN) {
  const on = {}; let at = 0, crowd = 0;
  for (const r of rows) {
    const n = Object.values(on).filter(Boolean).length; if (n >= 3) crowd += r.t - at; at = r.t;
    if (r.k.startsWith('S_')) on[r.k] = !!r.text && r.text !== 'false';
  }
  out.secondsWith3Voices = Math.round(crowd);
} else {
  const on = {}; let at = 0, crowd = 0, map = { BANNR: 1, CTRL: 1, MAX: 1, THINK: 1, FEED: 1 }, feedT = -1e9;
  for (const r of rows) {
    const live = { ...on, FEED: r.t - feedT < 6 }; const n = Object.values(live).filter(Boolean).length; if (n >= 3) crowd += r.t - at; at = r.t;
    if (r.k === 'FEED' && r.text) feedT = r.t;
    else if (map[r.k]) on[r.k] = !!r.text && r.text !== 'false';
  }
  out.secondsWith3Voices = Math.round(crowd);
}

// 2. Banners: how long each stayed up, and how many were replaced before their six seconds.
const bn = rows.filter(r => r.k === 'BANNR');
const cut = [];
for (let i = 0; i < bn.length; i++) {
  if (!bn[i].text) continue;
  const nx = bn.slice(i + 1).find(r => r.text !== bn[i].text);
  if (nx && nx.text && nx.t - bn[i].t < 5.5) cut.push(`${bn[i].t} ${bn[i].text.split(' — ')[0]} -> ${nx.text.split(' — ')[0]} after ${(nx.t - bn[i].t).toFixed(1)}s`);
}
out.banners = bn.filter(r => r.text).length;
// The teaching banners (a power, a move, an act: not a rescue's news) that never had BANNER_READ (4.5 s) on screen.
const best = new Map();
for (let i = 0; i < bn.length; i++) {
  if (!bn[i].text) continue;
  const nx = bn.slice(i + 1).find(r => r.text !== bn[i].text), title = bn[i].text.split(' — ')[0];
  best.set(title, Math.max(best.get(title) || 0, nx ? nx.t - bn[i].t : 6));
}
const news = /IS STEADY|IS AWAKE|PUT BACK|HEARD ·|IS DOWN|LOSING THE DISTRICT/;
out.teachBannersNeverRead = [...best].filter(([t, d]) => !news.test(t) && d < 4.5).map(([t, d]) => `${t} ${d.toFixed(1)}s`);
out.bannersCutShort = cut.length;

// 3. A scold straight after praise, and a practice Watcher sent once the story fight is won.
const scold = rows.filter(r => /Another time, then|Out on your own/.test(r.text));
out.scolds = scold.length;
out.extraWatcherAfterStage3 = rows.filter(r => r.st >= 4 && /Here comes another/.test(r.text)).length;

// 4. Objective and lesson card: seconds the card names someone the objective does not, and the walls card before
// anyone is out.
let disagree = 0, wallsEarly = 0, obj = '', card = '', at = 0;
for (const r of rows) {
  const dt = r.t - at; at = r.t;
  if (card) {
    const names = SIX.filter(n => new RegExp('\\b' + n + '\\b').test(card));
    // The objective's own target: the name after its '·' (Bas is waiting at the arcade), else its only name; a list of
    // everyone still asleep agrees with any of them.
    const tail = obj.includes('·') ? obj.slice(obj.indexOf('·')) : '', inObj = SIX.filter(n => new RegExp('\\b' + n + '\\b').test(obj));
    const target = SIX.find(n => new RegExp('\\b' + n + '\\b').test(tail)) || (inObj.length <= 2 ? inObj[0] : null);
    if (names.length && target && !names.includes(target)) disagree += dt;
    if (/ L7 /.test(card) && /\(0 of \d freed/.test(obj)) wallsEarly += dt;
  }
  if (r.k === 'OBJ') obj = r.text;
  if (r.k === 'LESSN') card = r.text;
}
out.cardDisagreesSec = Math.round(disagree);
out.wallsBeforeFirstRescueSec = Math.round(wallsEarly);

// 5. Max saying the same line again within 30 s; Max before he has said who he is.
const maxSaid = new Map();
let repeats = 0, introAt = Infinity;
for (const r of rows) {
  if (r.k !== 'MAX' || !r.text || r.text === 'false') continue;
  if (/Max here|I am Max/.test(r.text) && introAt === Infinity) introAt = r.t;
  if (r.t - (maxSaid.get(r.text) ?? -1e9) < 30) repeats++;
  maxSaid.set(r.text, r.t);
}
out.maxRepeatsWithin30s = repeats;
const st4 = rows.find(r => r.st === 4)?.t ?? Infinity;
// (The smoke names him itself just before its "4. hurt" check, to test his scripts' chatter: that counts as his intro.)
const lines = readFileSync(file, 'utf8').split('\n');
{ let t = 0; for (const ln of lines) { const m = /^\[\s*([\d.]+)\]/.exec(ln); if (m) t = +m[1]; else if (/^4\. hurt/.test(ln)) { introAt = Math.min(introAt, t); break; } } }
const pre = rows.filter(r => r.t >= st4 && r.t < introAt && ((r.k === 'FEED' && /^Max: /.test(r.text)) || (r.k === 'MAX' && r.text && r.text !== 'false')));
if (list) for (const r of pre) console.log('  before intro ' + r.t + ' ' + r.k + ' ' + r.text);
out.maxBeforeIntro = rows.filter(r => r.t >= st4 && r.t < introAt && ((r.k === 'FEED' && /^Max: /.test(r.text)) || (r.k === 'MAX' && r.text && r.text !== 'false'))).length;

// 6. The feed in stage 4: rows a minute.
const feed4 = rows.filter(r => r.st === 4 && r.k === 'FEED' && r.text);
const span = feed4.length > 1 ? (feed4[feed4.length - 1].t - feed4[0].t) / 60 : 1;
out.feedRowsPerMinSt4 = +(feed4.length / Math.max(span, 1)).toFixed(1);
out.ambientRowsSt4 = feed4.filter(r => /had a row|stole |lifted .* coins|swung at|ran from|and walked off|stepped in to defend|^(?!Ruth|Max|Control)[A-Z][a-z]+: "/.test(r.text)).length;
const amb = feed4.filter(r => /had a row|stole |lifted .* coins|swung at|ran from|and walked off|stepped in to defend|^(?!Ruth|Max|Control)[A-Z][a-z]+: "/.test(r.text));
let close = 0; for (let i = 1; i < amb.length; i++) if (amb[i].t - amb[i - 1].t < 20) close++;
out.ambientRowsUnder20sApart = close;

// 7. Objective changes in the first 10 s of stage 4.
out.objChangesFirst10sSt4 = rows.filter(r => r.k === 'OBJ' && r.t >= st4 && r.t < st4 + 10).length;

console.log(JSON.stringify(out, null, 1));
if (list) { console.log('cut short:'); for (const c of cut) console.log('  ' + c); for (const s of scold) console.log('  scold ' + s.t + ' ' + s.text); }

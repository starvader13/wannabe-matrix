// The phone's desk. It owns only unfinished choices. The same host that runs
// the editor grades the work, records progress, spends hack time and tells the story.
import { G } from '../state.js';
import * as H from '../weft_host.js';
import { parse } from '../weft.js';
import { LESSONS } from '../weft_book.js';
import * as D from '../deep.js';
import { tiles } from '../loom_tiles.js';
import { Nm, Cap, Up } from '../names.js';

export function tapLoom({ esc, bars, plot, callsHtml, play, fall }) {
  const d = D.deep;
  let page = 'threads', book, key, building = false, knock = '', code = '', reply = '', cleared;
  const disabled = yes => yes ? ' disabled' : '';
  const action = (id, text, off = false, main = false) =>
    `<button data-tap="${id}"${main ? ' class="lm-main"' : ''}${disabled(off)}>${text}</button>`;
  const message = (text, bad = false) => `<div role="status" class="lt-reply${bad ? ' bad' : ''}">${esc(text)}</div>`;
  // Story text that names script words: never break a line between a sigil and its word ("?watchers").
  const prose = text => esc(String(text).replace(/([?!#@&])(?=\w)/g, '$1\u2060'));
  const current = () => page === 'book' ? book : key;
  const list = () => d.down === 2 || d.down === 4;
  const input = () => list() ? '[' + knock + ']' : knock;

  function change(to) {
    page = to; reply = ''; cleared = null;
    if (page === 'book') {
      const id = H.lessonNow()?.id;
      if (book?.id !== id) book = id && tiles(page, id);
    }
    if (page === 'wall' && key?.id !== d.down + 1) {
      building = false; knock = '';
      key = D.WALLS[d.down] && tiles(page, d.down + 1);
    }
  }

  function paper(html, buttons = '') {
    return `<div class="lt-sheet"><div class="lt-paper">${reply}${html}</div>`
      + (buttons ? `<div class="lt-actions">${buttons}</div>` : '') + '</div>';
  }
  function program(t) {
    const src = t.pieces().map((part, i) => {
      if (!i) return esc(part);
      const n = i - 1, value = t.values[n];
      return `<button data-gap="${n}" aria-pressed="${t.gap === n}" aria-label="Gap ${i}, ${esc(value ?? 'empty')}">${esc(value ?? '···')}</button>${esc(part)}`;
    }).join('');
    const opts = t.options[t.gap], numbers = typeof opts[0] === 'number';
    const choices = opts.map((v, i) => `<button data-choice="${i}" aria-pressed="${t.values[t.gap] === v}">${esc(v)}</button>`).join('');
    return `<div class="lt-game"><pre class="lt-source">${src}</pre>
      <div class="lt-tray"><h4>GAP ${t.gap + 1} / ${t.values.length} · ${opts.length > 12 ? 'SCROLL FOR MORE' : 'CHOOSE A TILE'}</h4>
      <div class="lt-choices${numbers ? ' numbers' : ''}">${choices}</div></div></div>`;
  }

  function lesson() {
    const l = H.lessonNow();
    if (!l) {
      const next = LESSONS.find(l => !H.operator.done.has(l.id));
      return paper(`<h4>BOOK · ${H.operator.done.size} / ${LESSONS.length}</h4><h3>${next ? 'Caught up' : `The ${Nm.scripts} are yours`}</h3>
        <p>${next ? 'The next lesson opens in act ' + next.act + '.' : 'Every lesson is done.'}</p>`, action('wall', 'Go to Wall'));
    }
    const error = parse(l.starter).error;
    return paper(`<h4>LESSON ${l.id} / ${LESSONS.length} · ACT ${l.act}</h4><h3>${esc(l.title)}</h3>
      <strong>Earn ${esc(l.reward)}</strong>${error ? message('Starter · line ' + error.line + ' · ' + error.msg, true) : ''}
      <p>${prose(l.ask)}</p><p class="lt-note">Tap a gap to revise it. Practice leaves your running scripts alone.</p>`,
    action('practice', 'Practice', !book.complete, true)) + program(book);
  }

  function pad(calls) {
    const text = calls ? code : knock, full = calls ? text.length === 3 : text.split(',').at(-1).length >= 2;
    const digits = [...'1234567890'].map(v => `<button data-digit="${v}"${disabled(full)}>${v}</button>`).join('');
    const empty = calls ? code.length !== 3 : (!knock && d.down !== 4) || knock.endsWith(',');
    const label = calls ? 'Poke' : 'Knock';
    return `<div class="lt-game lt-pad">
      <div class="lt-display"><h4>${calls ? `CALL · 12 ${Up.hackTime}` : list() ? 'LIST · USE A COMMA' : 'NUMBER'}</h4>
      <b>${calls ? code.padEnd(3, '·') : input() || '··'}</b></div>
      <div class="lt-digits">${digits}</div><div class="lt-actions">
      ${action('erase', 'Undo', !text)}${!calls && list() ? action('comma', ', Next', !knock || knock.endsWith(',') || knock.split(',').length >= 5) : ''}
      ${action(calls ? 'poke' : 'knock', label, empty || d.shut > 0, true)}</div></div>`;
  }
  function wall(cut) {
    const i = d.down, w = D.WALLS[i];
    if (!w) return paper(bars() + '<h3>ROOT</h3><p>Every deep call is open. The two strongest amounts are yours, and calls last twice as long.</p>', action('calls', 'Deep calls'));
    const heard = D.scraps(), pts = d.knocks, n = d.hints[i];
    const rows = records => '<div class="lm-knocks">' + records.map(k =>
      `<span>${esc(D.shown(k.x))}<b>→ ${esc(k.y)}</b>${k.city ? ` · ${Nm.hackTime} ` + esc(k.city.slack) + ' · door ' + esc(k.city.door) : ''}</span>`).join('') + '</div>';
    let body = bars() + `<h3>${w.name}</h3>`;
    if (pts.length) body += '<h4>KNOCKS · NEWEST FIRST</h4>' + rows(pts.slice().reverse());
    if (heard.length) body += '<h4>OVERHEARD</h4>' + rows(heard);
    if (i < 2 && pts.length > 1) body += plot(pts);
    if (i === 3) {
      const c = D.city(G);
      body += `<p>${Cap.hackTime} ${c.slack} · door ${c.door}s</p><div class="lt-actions"><button data-run="blind 10">Blind · 5</button><button data-run="door 60">Door · 30</button></div>`;
    }
    body += `<p>${prose(w.says)} It wants ${esc(D.shapeNow())}.</p><p>Knock to learn its rule. Match every reply with your key. ${Nm.control} hears each knock and every wrong key.</p>`;
    if (building) body += i === 2 ? '<p class="lt-note">#x counts the numbers on the list.</p>'
      : i === 3 ? '<p class="lt-note">?door counts the seconds the door stays open.</p>'
      : '<p class="lt-note">% gives the remainder after division.</p>';
    const canAsk = n < w.hints.length && d.credits > 0;
    body += '<h4>WHAT PEOPLE REMEMBER</h4>' + w.hints.slice(0, n).map(h => `<p>${prose(h)}</p>`).join('');
    if (n < w.hints.length && !canAsk) body += '<p class="lt-note">Free someone or miss four times to earn a hint.</p>';
    const buttons = building ? action('listen', 'Knocks') + action('break', 'Break', !key.complete || d.shut > 0, true)
      : (canAsk ? action('ask', `Ask · ${d.credits}`) : '') + action('key', 'Build key →');
    return paper(cut + body, buttons) + (building ? program(key) : pad(false));
  }
  function html() {
    if (cleared) return paper(`<h4>${page === 'book' ? 'PASSED' : 'CLEARANCE ' + d.down + ' / ' + D.WALLS.length}</h4>
        <h3>${esc(cleared.title)}</h3><strong>${esc(cleared.reward)}</strong>`,
      action('next', 'Continue', false, true) + (page === 'wall' ? action('calls', 'Deep calls') : ''))
      + `<div class="lt-game"><pre class="lt-source">${esc(cleared.src)}</pre></div>`;
    if (page === 'book') return lesson();
    const cut = d.shut > 0 ? message(`${Nm.control} cut the line. Leave the console to let the city run.`, true) : '';
    if (page === 'calls') return paper(cut + callsHtml(), d.down ? '' : action('wall', 'Go to Wall')) + (d.down ? pad(true) : '');
    return wall(cut);
  }

  function submit() {
    const src = current()?.source();
    if (!src) return;
    if (page === 'book') {
      const l = H.lessonNow();
      if (l?.id !== book.id) return;
      const r = H.practice(src, l.id);
      if (r.passed) cleared = { title: l.title, reward: l.reward + (l.unlock.length ? ` · available in ${Cap.scripts}` : ' is yours'), src };
      reply = message((r.passed ? r.lines.slice(0, -1) : r.lines).join('\n'), !r.passed);
    } else {
      const r = H.breakWall(src, { saveKey: false });
      if (r.ok) {
        cleared = { title: r.wall.name + ' IS DOWN', reward: 'Deep calls for ' + r.wall.opens + ' are open.', src };
        reply = message(`${r.right} / ${r.of} right · You can keep ${d.down}.`);
        fall();
      } else reply = message(r.no || r.miss, true);
    }
    play(cleared ? 'clear' : 'deny');
  }

  function command(line) {
    H.shellRun(line, '', (text, tone) => { reply = message(text, tone === 'err' || tone === 'bad'); });
  }
  function tap(data) {
    const t = current(), calls = page === 'calls', a = data.tap;
    if (data.page) { if (page !== data.page) change(data.page); return; }
    if (a === 'next') { change(page); return; }
    if (a === 'wall' || a === 'calls') { change(a); return; }
    if (data.gap != null) t.gap = +data.gap;
    else if (data.choice != null) { t.pick(t.options[t.gap][+data.choice]); reply = ''; }
    else if (a === 'practice' || a === 'break') submit();
    else if (a === 'key' || a === 'listen') { building = a === 'key'; reply = ''; }
    else if (data.digit != null) { if (calls) code += data.digit; else knock += data.digit; }
    else if (a === 'comma') knock += ',';
    else if (a === 'erase') { if (calls) code = code.slice(0, -1); else knock = knock.slice(0, -1); }
    else if (a === 'ask') { const h = D.hint(); reply = message(h.no || h.text, !!h.no); }
    else if (a === 'knock') { command('knock ' + input()); knock = ''; }
    else if (a === 'poke') { command('poke ' + code); code = ''; }
    else if (data.run) command(data.run);
  }
  return { get page() { return page; }, tap, html, reset: () => change('threads') };
}

// Max's scripts console (code name: the loom), a DOM overlay above both canvases. The world is paused while it is open.
import { urlParam } from './env.js';
import { G, emit } from './state.js';
import * as H from './weft_host.js';
import * as W from './weft.js';
import * as B from './weft_book.js';
import * as A from './audio.js';
import * as D from './deep.js';
import { scriptAdds } from './tick.js';
import { hackRows } from './hacks.js';
import { tapLoom } from './ui/loom.js';
import { Nm, Cap, Up, poss } from './names.js';

const LINE_H = 20, PAD = 10, MAX_LINES = 60;
const TABS = ['start', 'wall', 'calls', 'book', 'words', 'log'];
const KEYFILE = 4;              // the fifth page in the editor: the key for the wall. It is never on the loom.
const MARKS = '▖▗▘▙▚▛▜▝▞▟◢◣◤◥◆◇□■△▽';

const PROPS = [
  ['@iris', '.hp .body .wanted .hunted'],
  ['@warden', '.hp .dist .dir'],
  ['?watchers', '.hp .dist .dir .armed .kind .held .oniris'],
  ['?sleepers', '.name .doubt .hold .dist .dir'],
  ['?woken', '.name .hp .steady .dist .dir'],
  ['?standins ?drones', '.dist .dir'],
  ['any thing', '.is .alive'],
];
const KEYWORDS = {
  'let x = 1': 'name a value',
  'if a: … end': 'also elif and else',
  'each g in list: … end': 'once for every item',
  'while a: … end': 'again while it holds',
  'on event x: … end': 'when it happens: watcher down wake steady lost out hurt raid call',
  'every n: … end': 'again each n seconds',
  'rite name a: … end': 'your own word, used as &name',
  'give x': 'hand a value back from a rite',
  'wait n': 'rest n seconds',
  'stop': 'end this run',
  'cut': 'stop the whole script',
  'list | where hp < 40': 'filters: where near nearest take first count',
  '# list': 'how many',
  '~ note': 'a note to yourself',
};

let el = null;          // { root, ta, gutter, errbar, status, ... }
let open = false, readable = true;
let cur = 1, tab = 'start';      // a first visit opens on the briefing, beside the thread that adds to her keys 1 to 6
let dirty = [false, false, false, false, false];
let drafts = ['', '', '', '', ''];   // unsaved-to-loom text per slot, this sitting
let err = null;         // { line, msg } shown in the gutter
let result = null;      // last practice result: { lessonId, title, res }
let swallow = false, timer = 0, checkT = 0;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const op = () => H.operator || {};
const slotCount = () => Math.max(1, Math.min(4, (G.op && G.op.slots) || 2));
const slotSrc = i => { if (i === KEYFILE) return D.deep.keySrc; const s = (op().slots || [])[i]; return (s && typeof s.src === 'string') ? s.src : ''; };
const play = name => { try { if (A.sfx) A.sfx(name); } catch (e) { /* no sound yet */ } };
// Ctrl+T opens a tab in Windows and Linux browsers before the page ever sees it, so they get Ctrl+Shift+Enter
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const KEY_PRACTICE = MAC ? 'Ctrl+T' : 'Ctrl+Shift+Enter', KEY_PANEL = MAC ? 'Cmd+/' : 'Ctrl+/';
const wovenText = i => { const s = (op().slots || [])[i]; return s && typeof s.woven === 'string' ? s.woven : null; };

function marks(src) {
  try { if (W.scramble) return W.scramble(src); } catch (e) { /* fall through */ }
  return String(src).replace(/[A-Za-z0-9]/g, c => MARKS[c.charCodeAt(0) % MARKS.length]);
}

function slotState(i) {
  if (dirty[i]) return 'draft';
  const s = (op().slots || [])[i];
  let st = s && s.state;
  if (!st || st === 'empty') {
    try {
      const m = op().machine;
      const row = m && m.status().find(r => r.slot === i);
      if (row && row.state !== 'empty') st = row.state;
    } catch (e) { /* machine not ready */ }
  }
  if (st === 'running' || st === 'cut' || st === 'draft') return st;
  return slotSrc(i).trim() ? 'draft' : 'empty';
}

function build() {
  const root = document.createElement('div');
  root.id = 'loom';
  root.innerHTML = `
<div class="lm-frame">
  <div class="lm-head">
    <span class="lm-title">${Up.scripts}</span>
    <span class="lm-sub" data-k="sub"></span>
    <nav class="lp-nav" aria-label="${Cap.scripts}">
      <button data-page="threads">${Up.scripts}</button><button data-page="book">BOOK</button>
      <button data-page="wall">WALL</button><button data-page="calls">CALLS</button>
    </nav>
    <button data-do="close">Leave<kbd>Esc</kbd></button>
  </div>
  <div class="lm-body">
    <div class="lm-left">
      <div class="lm-tabs" data-k="slots"></div>
      <div class="lm-edit">
        <div class="lm-gutter" data-k="gutter"></div>
        <div class="lm-wrap">
          <div class="lm-errbar" data-k="errbar"></div>
          <textarea data-k="ta" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off"></textarea>
        </div>
      </div>
      <div class="lm-status" data-k="status"></div>
      <div class="lm-acts">
        <button class="lm-main" data-do="weave"><span data-k="mainWord">Run</span><kbd data-k="kWeave"></kbd></button>
        <button data-do="practice" data-k="bPractice">Practice<kbd data-k="kPractice"></kbd></button>
        <button data-do="cut" data-k="bCut">Stop<kbd>Ctrl+.</kbd></button>
      </div>
      <div class="lm-shell" data-k="shell">
        <div class="lm-out" data-k="out" role="log"></div>
        <label class="lm-prompt"><b>&gt;</b><input data-k="cmd" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" aria-label="Shell" placeholder="knock 5"></label>
      </div>
    </div>
    <div class="lm-phone" data-k="phone"></div>
    <div class="lm-right">
      <div class="lm-tabs" data-k="tabs">
        <button data-tab="start">START</button><button data-tab="wall">WALL</button><button data-tab="calls">CALLS</button><button data-tab="book">BOOK</button><button data-tab="words">WORDS</button><button data-tab="log">LOG</button>
      </div>
      <div class="lm-pane" data-k="pane"></div>
    </div>
  </div>
  <div class="lm-foot">
    <div class="lm-slack">${Up.hackTime} <div class="lm-bar"><i data-k="slack"></i></div> <span data-k="slackN"></span></div>
    <div class="lm-slack">TRACE <div class="lm-bar hot"><i data-k="trace"></i></div> <span data-k="traceN"></span></div>
    <div class="lm-chips" data-k="chips"></div>
    <div class="lm-keys" data-k="keys"></div>
  </div>
</div>`;
  document.body.appendChild(root);
  const e = { root };
  root.querySelectorAll('[data-k]').forEach(n => { e[n.dataset.k] = n; });
  e.kWeave.textContent = MAC ? 'Cmd+Enter' : 'Ctrl+Enter';
  e.kPractice.textContent = KEY_PRACTICE;
  return e;
}

// On a phone or tablet, putting the caret in a field brings the keyboard up over half the screen. So the loom never
// does it by itself there: the keyboard comes when the player touches the editor or the shell, and stays theirs.
const soft = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches;
function focus(node) {
  if (soft() && document.activeElement !== el.ta && document.activeElement !== el.cmd) return;
  node.focus();
}
// A phone has no room to write a thread, and no keyboard worth writing one on. Its loom is a short one: pick what
// each thread does from ready ones (weft_book.js). Tablets and computers get the whole editor. ?loom=short or
// ?loom=full forces either, for testing.
export function shortLoom() {
  const q = urlParam('loom');
  if (q === 'short' || q === 'full') return q === 'short';
  return soft() && Math.min(globalThis.innerWidth || 9999, globalThis.innerHeight || 9999) < 520;
}
let armed = '';          // the ready thread that was tapped once over a thread the player wrote: a second tap replaces it
const same = (a, b) => String(a || '').trim() === String(b || '').trim();
const readyThreads = () => B.phoneThreads(op().unlocked);
const readyOn = i => { const text = wovenText(i) ?? slotSrc(i); return readyThreads().find(r => same(r.src, text)) || null; };
// What this script adds when Iris asks for hack n (the one list, src/hacks.js ORDER), and what that costs in hack time.
const KEYNAME = { hold: 'Hold', blind: 'Static', door: 'Front door', say: 'Says' };
function keysOf(src) {
  return [1, 2, 3, 4, 5, 6].map(n => {
    const m = new RegExp('\\bn\\s*=\\s*' + n + '(?![\\d.])[^:\\n]*:\\s*!(\\w+)\\s*([\\d.]+)?').exec(src);
    if (!m) return null;
    const v = m[1], a = Number(m[2]) || 0, cost = v === 'hold' ? 6 * a : v === 'blind' ? a / 2 : v === 'door' ? 30 : 0;
    return { n, name: '+ ' + (KEYNAME[v] || v) + (a && v !== 'door' ? ' ' + a + 's' : ''), cost: Math.ceil(cost) };
  }).filter(Boolean);
}
function phoneHtml() {
  const n = slotCount(), on = readyOn(cur), st = slotState(cur), mine = !on && slotSrc(cur).trim();
  let html = `<div class="lp-threads"><h4>${Up.scripts}</h4>`;
  for (let i = 0; i < Math.max(3, n); i++) {
    if (i >= n) { html += `<button disabled class="lp-thread"><b>${i + 1}</b><span>opens in act ${i}</span></button>`; continue; }
    const r = readyOn(i), s = slotState(i), text = slotSrc(i).trim();
    html += `<button data-slot="${i}" class="lp-thread${i === cur ? ' on' : ''}"><b>${i + 1}</b><span>${esc(r ? r.title : text ? 'Your own script' : 'Empty')}</span><i class="${s}">${s === 'running' ? 'running' : s === 'cut' ? 'stopped' : s === 'empty' ? '' : 'not running'}</i></button>`;
  }
  html += `<button data-do="cut" class="lp-cut"${st === 'running' ? '' : ' disabled'}>Stop script ${cur + 1}</button>`;
  html += '</div>';
  html += `<div class="lp-ready"><h4>PUT IN SCRIPT ${cur + 1}</h4>`;
  if (mine) html += `<p class="lp-own">Script ${cur + 1} holds one you wrote${st === 'running' ? ', and it is running' : ''}. Picking a ready one replaces it.</p>`;
  const sections = { calls: `ADDS TO HER CALLS · she asks for hack 1 to 6 and you do it; these add something, at its cost in ${Nm.hackTime}`,
    earned: 'FROM THE BOOK · acts by itself', watch: 'WATCHES OVER HER · acts by itself' };
  for (const [kind, title] of Object.entries(sections)) {
    const cards = readyThreads().filter(r => r.kind === kind);
    if (!cards.length) continue;
    html += `<h5>${title}</h5>`;
    for (const r of cards) {
      const live = on === r && st === 'running', keys = keysOf(r.src);
      html += `<div class="lp-card${live ? ' live' : ''}"><div><b>${esc(r.title)}${kind === 'earned' ? ' · !' + r.id : ''}</b>`
        + (keys.length ? `<div class="lp-keys">${keys.map(k => `<span><i>${k.n}</i>${esc(k.name)}<s>${k.cost}</s></span>`).join('')}</div>` : '')
        + `<p>${esc(r.does)}</p></div>`
        + (live ? '<em>RUNNING</em>' : `<button data-ready="${r.id}" class="${armed === r.id ? 'lp-sure' : 'lm-main'}">${armed === r.id ? 'Replace mine' : 'Run'}</button>`) + '</div>';
    }
  }
  return html + '<p class="lp-note">Scripts run by themselves while you are Iris. Writing your own takes a keyboard: open the console on a tablet or a computer.</p></div>';
}
const phone = tapLoom({ esc, bars: () => bars(), plot, callsHtml, play, fall });
let phoneKey = '';
function drawPhone(data = {}) {
  const puzzles = phone.page !== 'threads';
  const html = puzzles ? phone.html() : phoneHtml();
  if (html === phoneKey) return;
  for (const b of el.root.querySelectorAll('[data-page]')) b.setAttribute('aria-pressed', b.dataset.page === phone.page);
  el.phone.classList.toggle('puzzles', puzzles);
  const keep = el.phone.querySelector('.lp-ready')?.scrollTop || 0;
  const scroll = el.phone.querySelector('.lt-paper')?.scrollTop || 0;
  phoneKey = html; el.phone.innerHTML = html;
  const list = el.phone.querySelector('.lp-ready'); if (list) list.scrollTop = keep;
  if (data.gap != null || data.choice != null || data.digit != null || ['erase', 'comma'].includes(data.tap))
    el.phone.querySelector('.lt-paper').scrollTop = scroll;
  for (const node of el.phone.querySelectorAll('.puzzles [aria-pressed=true]')) node.scrollIntoView({ block: 'nearest' });
  // A pane with more to read fades at that edge, so a cut line reads as "scroll", not as a glitch.
  for (const n of el.phone.querySelectorAll('.lt-paper, .lt-source')) { edges(n); n.onscroll = () => edges(n); }
}
function edges(n) {
  n.classList.toggle('more-up', n.scrollTop > 2);
  n.classList.toggle('more-down', n.scrollTop + n.clientHeight < n.scrollHeight - 2);
}
function weaveReady(id) {
  const r = readyThreads().find(r => r.id === id);
  if (!r || !open || !readable) return;
  // Something the player wrote is never thrown away by one stray tap.
  if (!readyOn(cur) && slotSrc(cur).trim() && armed !== id) { armed = id; drawPhone(); return; }
  armed = '';
  let res;
  try { res = H.installSlot(cur, r.src); } catch (e) { res = { ok: false }; }
  if (res && res.ok) { el.ta.value = r.src; dirty[cur] = false; err = null; play('weave'); }
  else play('deny');
  drawAll();
}

// With the on-screen keyboard up, what is left of the screen goes to the field being typed in.
function fit() {
  const vv = globalThis.visualViewport, root = el && el.root;
  if (!vv || !root) return;
  const typing = soft() && vv.height < innerHeight * .78, at = document.activeElement;
  root.style.setProperty('--vvh', Math.round(vv.height) + 'px');
  root.style.setProperty('--vvt', Math.round(vv.offsetTop) + 'px');
  root.classList.toggle('typing', typing);
  root.classList.toggle('in-cmd', typing && at === el.cmd);
}

export function initConsole() {
  if (el || typeof document === 'undefined') return;
  el = build();
  const { root, ta } = el;
  if (globalThis.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); root.addEventListener('focusin', fit); root.addEventListener('focusout', () => setTimeout(fit, 60)); }

  // Keep the caret in the editor: buttons act without taking focus.
  root.addEventListener('mousedown', e => {
    if (root.classList.contains('short')) return;
    if (e.target === ta || (e.target.closest && e.target.closest('.lm-prompt, .lm-out, .lm-pane'))) return;      // text out there can be selected and copied
    e.preventDefault(); if (open && readable) focus(document.activeElement === el.cmd ? el.cmd : ta);
  });
  root.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.do) act(b.dataset.do);
    else if (open && readable && root.classList.contains('short') && (b.dataset.page || phone.page !== 'threads')) {
      armed = ''; phone.tap(b.dataset); drawPhone(b.dataset); drawFoot();
    }
    else if (b.dataset.tab) setTab(b.dataset.tab);
    else if (b.dataset.ready) weaveReady(b.dataset.ready);
    else if (b.dataset.slot) switchSlot(+b.dataset.slot);
    else if (b.dataset.run) { shellLine(b.dataset.run); focus(el.cmd); }
  });
  ta.addEventListener('input', () => {
    if (!readable) return;
    dirty[cur] = true;
    err = null;
    setStatus('');
    drawGutter(); drawSlots(); drawChips();
    if (tab === 'book') drawPane();
    clearTimeout(checkT);
    checkT = setTimeout(liveCheck, 500);
  });
  ta.addEventListener('scroll', syncScroll);
  // Capture on window: while the loom is open no key reaches the game.
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', () => { swallow = false; }, true);
}

export const consoleOpen = () => open;

export function openConsole(opts = {}) {
  if (!el) initConsole();
  if (!el) return;
  readable = opts.readable !== false;
  open = true;
  G.code = true;
  emit('console', readable);                                      // (src/lessons.js: Max's book)
  swallow = true;
  err = null; result = null;
  dirty = [false, false, false, false, false];
  drafts = ['', '', '', '', ''];
  const { root, ta } = el;
  root.classList.add('open');
  root.classList.toggle('unread', !readable);
  root.classList.toggle('short', readable && shortLoom());
  phone.reset(); phoneKey = '';
  armed = '';
  ta.readOnly = !readable;
  if (readable) {
    if (cur !== KEYFILE && cur >= slotCount()) cur = 0;
    if (shortLoom() && cur === KEYFILE) cur = Math.min(1, slotCount() - 1);      // the key page is for writing: not on a phone
    ta.value = slotSrc(cur);
    setStatus('');
    if (!el.out.childElementCount) greet();
  } else {
    cur = 0;
    ta.value = marks(slotSrc(0));
    setStatus(`Iris cannot read the ${Nm.scripts}. Only ${Nm.max} can.`);
  }
  ta.scrollTop = 0;
  ta.setSelectionRange(0, 0);
  drawAll();
  if (!root.classList.contains('short')) focus(readable ? el.cmd : ta);
  el.out.scrollTop = el.out.scrollHeight;
  clearInterval(timer);
  timer = setInterval(() => {
    if (!open) return;
    drawFoot();
    if (root.classList.contains('short')) { if (phone.page === 'threads') drawPhone(); }
    else if ((tab === 'log' || tab === 'start') && readable) drawPane();
  }, 300);
}

export function closeConsole() {
  G.code = false;
  if (!el || !open) return;
  open = false;
  clearInterval(timer); clearTimeout(checkT);
  if (readable) stash();
  el.ta.blur();
  el.root.classList.remove('open');
}

function stash() {
  if (!dirty[cur]) return;
  drafts[cur] = el.ta.value;
  if (cur === KEYFILE) { D.deep.keySrc = el.ta.value; D.save(); return; }
  try { if (H.saveDraft) H.saveDraft(cur, el.ta.value); } catch (e) { /* host not ready */ }
}

function onKey(e) {
  if (!open) return;
  e.stopPropagation();
  const { ta } = el;
  const mod = e.ctrlKey || e.metaKey;
  if (e.code === 'Escape') { e.preventDefault(); closeConsole(); return; }
  if (el.root.classList.contains('short')) return;
  if (swallow && e.repeat) { e.preventDefault(); return; }
  swallow = false;
  if (e.code === 'F1' || (mod && e.code === 'Slash')) { e.preventDefault(); if (readable) setTab(TABS[(TABS.indexOf(tab) + 1) % TABS.length]); return; }
  if (!readable) {
    if (e.code === 'Tab' || (!mod && e.key && e.key.length === 1)) e.preventDefault();
    return;
  }
  if ((mod && e.shiftKey && e.code === 'Enter') || (e.ctrlKey && e.code === 'KeyT')) { e.preventDefault(); act('practice'); return; }
  if (mod && e.code === 'Enter') { e.preventDefault(); act('weave'); return; }
  if (mod && e.code === 'Period') { e.preventDefault(); act('cut'); return; }
  if (e.altKey && /^Digit[05]$/.test(e.code)) { e.preventDefault(); switchSlot(KEYFILE); return; }
  if (e.code === 'F2' || (e.ctrlKey && e.code === 'Backquote')) { e.preventDefault(); (e.target === el.cmd ? ta : el.cmd).focus(); return; }
  if (e.target === el.cmd) { shellKey(e); return; }
  if (e.altKey && /^Digit[1-4]$/.test(e.code)) { e.preventDefault(); switchSlot(+e.code.slice(5) - 1); return; }
  if (e.target !== ta) { ta.focus(); if (e.code === 'Tab') e.preventDefault(); return; }
  if (e.code === 'Tab') { e.preventDefault(); insert('  '); return; }
  if (e.code === 'Enter' && !mod && !e.altKey && !e.shiftKey) {
    const head = ta.value.slice(0, ta.selectionStart);
    const line = head.slice(head.lastIndexOf('\n') + 1);
    let ind = line.match(/^ */)[0];
    if (/:\s*(~.*)?$/.test(line)) ind += '  ';
    if (ind) { e.preventDefault(); insert('\n' + ind); }
  }
}

function insert(text) {
  const { ta } = el;
  let ok = false;
  try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
  if (!ok) {
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  }
}

function act(what) {
  if (what === 'close') { closeConsole(); return; }
  if (!open || !readable) return;
  if (what === 'starter') { loadStarter(); drawAll(); return; }
  if (what === 'woven' || what === 'tick') { putBack(what); drawAll(); return; }
  const src = el.ta.value;
  if (cur === KEYFILE) { if (what === 'weave') breakIt(); return; }
  if (what === 'weave') {
    let res;
    try { res = H.installSlot(cur, src); } catch (e) { res = { ok: false, error: { line: 0, msg: 'the console is not answering' } }; }
    if (res && res.ok) {
      dirty[cur] = false; err = null;
      const st = slotState(cur);
      setStatus(res.waiting ? `saved · script ${cur + 1} starts when the ${Nm.scripts} run again (O)`
        : st === 'running' ? `saved · script ${cur + 1} is running` : `saved · script ${cur + 1} has nothing to run`, 'good');
      play('weave');
    } else showError(res && res.error, 'not running');
  } else if (what === 'cut') {
    try { if (H.cutSlot) H.cutSlot(cur); } catch (e) { /* host not ready */ }
    setStatus(`script ${cur + 1} stopped · the text stays`, '');
  } else if (what === 'practice') {
    let lesson = null;
    try { lesson = H.lessonNow ? H.lessonNow() : null; } catch (e) { lesson = null; }
    tab = 'book';
    if (!lesson) { result = null; setStatus('no lesson to practise right now'); drawAll(); return; }
    let res;
    try { res = H.practice(src, lesson.id); } catch (e) { res = { ok: false, error: { line: 0, msg: 'the practice run would not start' }, passed: false, lines: [] }; }
    res = res || { ok: false, passed: false, lines: [] };
    result = { lessonId: lesson.id, title: lesson.title, reward: lesson.reward, res };
    if (res.error) showError(res.error, 'practice');
    else if (res.passed) { err = null; setStatus(`practice passed · ${lesson.reward || 'lesson done'}`, 'good'); play('clear'); }
    else { err = null; setStatus('practice ran · not what was asked yet'); }
  }
  drawAll();
}

function showError(error, what) {
  err = error && error.msg ? { line: error.line | 0, msg: String(error.msg) } : { line: 0, msg: what + ': refused' };
  setStatus(err.line > 0 ? `line ${err.line}: ${err.msg}` : err.msg, 'err');
  play('deny');
  revealLine(err.line);
}

function liveCheck() {
  if (!open || !readable || !dirty[cur] || !W.parse) return;
  let res;
  try { res = W.parse(el.ta.value); } catch (e) { return; }
  if (res && !res.ok && res.error) {
    err = { line: res.error.line | 0, msg: String(res.error.msg) };
    setStatus(err.line > 0 ? `line ${err.line}: ${err.msg}` : err.msg, 'err');
  } else if (lineCount() > MAX_LINES) {
    err = { line: MAX_LINES + 1, msg: `a script holds ${MAX_LINES} lines` };
    setStatus(`line ${err.line}: ${err.msg}`, 'err');
  } else return;
  drawGutter();
}

function switchSlot(i) {
  if (!open || !readable || i === cur || i < 0 || (i !== KEYFILE && i >= slotCount())) return;
  stash();
  cur = i; err = null; armed = '';
  el.ta.value = dirty[i] ? drafts[i] : slotSrc(i);
  el.ta.scrollTop = 0;
  el.ta.setSelectionRange(0, 0);
  setStatus('');
  drawAll();
  focus(el.ta);
}

function setTab(t) { tab = t; drawTabs(); drawPane(); }

function setStatus(text, tone = '') {
  el.status.textContent = text;
  el.status.className = 'lm-status' + (tone ? ' ' + tone : '');
}

const lineCount = () => el.ta.value.split('\n').length;

function revealLine(line) {
  if (!(line > 0)) return;
  const { ta } = el;
  const y = (line - 1) * LINE_H;
  if (y < ta.scrollTop || y > ta.scrollTop + ta.clientHeight - LINE_H * 2) ta.scrollTop = Math.max(0, y - LINE_H * 3);
}

function syncScroll() {
  const { ta, gutter, errbar } = el;
  gutter.scrollTop = ta.scrollTop;
  if (err && err.line > 0 && readable) {
    errbar.style.display = 'block';
    errbar.style.top = (PAD + (err.line - 1) * LINE_H - ta.scrollTop) + 'px';
  } else errbar.style.display = 'none';
}

function drawGutter() {
  const n = lineCount();
  let html = '';
  for (let i = 1; i <= n; i++) html += (err && err.line === i && readable) ? `<i class="err">${i}</i>` : `<i>${readable ? i : '·'}</i>`;
  // Spare rows so the gutter can follow the textarea past its last line.
  el.gutter.innerHTML = html + '<i>&nbsp;</i>'.repeat(40);
  syncScroll();
}

function drawSlots() {
  const n = slotCount();
  let html = readable ? `<button data-slot="${KEYFILE}" class="lm-keytab ${cur === KEYFILE ? 'on' : ''}" title="Alt+0">key</button>` : '';
  for (let i = 0; i < 4; i++) {
    if (!readable && i > 0) break;
    if (i < n) {
      const st = slotState(i);
      html += `<button data-slot="${i}" class="${i === cur ? 'on' : ''}" title="Alt+${i + 1}"><span class="lm-dot ${st}"></span>${readable ? 'script ' + (i + 1) : marks('script') + ' ' + MARKS[4]}</button>`;
    } else {
      html += `<button disabled title="script ${i + 1} opens in act ${i}">act ${i}</button>`;
    }
  }
  const lines = lineCount();
  html += `<span class="lm-count${lines > MAX_LINES ? ' bad' : ''}">${readable ? lines + '/' + MAX_LINES + ' lines' : ''}</span>`;
  el.slots.innerHTML = html;
}

function drawTabs() {
  el.tabs.querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', readable && b.dataset.tab === tab);
    b.disabled = !readable;
  });
}

function isUnlocked(v) {
  const o = op();
  const name = String(v.name || '').replace(/^!/, '');
  if (o.unlocked && o.unlocked.has && (o.unlocked.has(name) || o.unlocked.has('!' + name))) return true;
  if (!v.unlock || v.unlock === 'start') return true;
  return !!(o.done && o.done.has && o.done.has(v.unlock));
}

function costText(v) {
  const c = v.cost;
  if (typeof c === 'number') return c ? String(c) : 'free';
  if (typeof c === 'string') return c;
  return '';
}

function bookHtml() {
  let lesson = null;
  try { lesson = H.lessonNow ? H.lessonNow() : null; } catch (e) { lesson = null; }
  let html = '';
  if (result) {
    const r = result.res;
    const head = r.error ? `<span class="bad">did not run</span>` : r.passed ? `<span class="good">PASSED</span>` : `<span class="bad">not yet</span>`;
    html += `<h4>PRACTICE · ${esc(result.title || 'lesson ' + result.lessonId)}</h4><p>${head}`;
    if (r.error) html += ` <span class="bad">· ${r.error.line > 0 ? 'line ' + (r.error.line | 0) + ': ' : ''}${esc(r.error.msg || '')}</span>`;
    if (r.passed && result.reward) html += ` <span class="dim">· yours now: ${esc(result.reward)}</span>`;
    html += '</p>';
    if (r.lines && r.lines.length) html += `<pre>${esc(r.lines.join('\n'))}</pre>`;
  }
  if (lesson) {
    html += `<h4>LESSON ${esc(lesson.id)}</h4><h3>${esc(lesson.title || '')}</h3><p class="ask">${esc(lesson.ask || '')}</p>`;
    if (lesson.teaches && lesson.teaches.length) html += `<p class="dim">new here: ${esc(lesson.teaches.join('  '))}</p>`;
    if (lesson.reward) html += `<p class="dim">passing gives: ${esc(lesson.reward)}</p>`;
    if (lesson.starter) html += `<h4>STARTER</h4><pre>${esc(lesson.starter)}</pre><p>${cur === KEYFILE ? '<span class="dim">Open a script to practise in.</span>' : `<button data-do="starter">Put the starter in script ${cur + 1}</button>`}</p>`;
    html += `<p class="dim">Practice runs your script against a pretend city. Nothing real is spent, and nothing goes live until you press Run: the script already running keeps going.</p>`;
  } else {
    const all = (B.LESSONS || []).length, done = op().done && op().done.size || 0;
    html += `<h4>BOOK</h4><p>${all && done >= all ? `Every lesson is done. The ${Nm.scripts} are yours.` : 'No lesson waiting. More come as the city opens up.'}</p>`;
    html += `<p class="dim">${Cap.scripts} keep running after you leave. Iris asks for your hacks from inside by number, 1 to 6, the same numbers as on your street feed.</p>`;
  }
  html += backHtml();
  return html;
}

// The briefing: who Argus is, what is happening to Iris this second, what he can be asked for and what it costs,
// and the three things this console is for, simplest first. It is the first pane a new player sees.
const DOES = { hold: `every ${Nm.watcher} freezes where it stands`, blind: `nobody can tell ${Nm.control} where she is, and stand-ins go blind`, door: 'her own front door becomes a way out, for a minute',
  feed: 'you fetch a tin for her body', lamp: 'the camp lamp goes out', calm: `she is 30 less ${Nm.wanted}`, mend: 'gives back some health' };
const HACK_DOES = { cam: 'the camera nearest her (one with her in shot first) shows an empty street for a while', door: 'the building nearest her opens for her alone: in one door, out the far one',
  traffic: 'the junction nearest her jams; cars stop dead', notice: `the notice nearest her is rewritten`, mask: `someone she woke goes off ${poss(Nm.control)} cameras`, exit: 'a door near someone she woke goes all the way out' };
function startHtml() {
  const p = G.player || {}, o = G.op || {}, max = o.slackMax || 100;
  const on = (G.ushers || []).filter(u => u.target === p && u.alive && !u.leaving).length, heat = Math.round((G.heat && G.heat.get('player')) || 0);
  const running = (op().slots || []).slice(0, slotCount()).map((s, i) => (slotState(i) === 'running' ? i + 1 : 0)).filter(Boolean);
  const row = (a, b, c) => `<div class="lm-row"><b>${esc(a)}</b><s>${esc(b)}</s><span>${esc(c)}</span></div>`, two = (a, b) => `<div class="lm-row two"><b>${esc(a)}</b><span>${esc(b)}</span></div>`;
  let html = `<h3>YOU ARE ${Up.max}, IRIS'S OPERATOR</h3><p>You sit out here in the Hall. She is inside ${Nm.city}. From this console you reach into the city for her: you hold ${Nm.watchers}, blind ${Nm.control}, open doors. The city is held still while the console is open.</p>`;
  html += '<h4>RIGHT NOW</h4>'
    + two('Iris', `${Math.ceil(p.hp || 0)} health · ${on ? on + (on === 1 ? ` ${Nm.watcher}` : ` ${Nm.watchers}`) + ' on her' : 'nobody on her'}` + (G.registrar ? ' · the Warden is in the street' : ''))
    + two(Nm.control, heat >= 30 ? `looking for her (${heat} of 90) · ${Nm.watchers} are coming` : heat > 0 ? `half an eye on her (${heat} of 90)` : 'not looking for her')
    + two(Cap.city, `act ${G.act || 1} · ${G.freed ? G.freed.length : 0} of ${G.goal || 6} people out` + (G.beat ? (G.beat.kind === 'count' ? ` · ${Nm.control} is counting heads` : ' · a seam is open') : ''))
    + two(Cap.scripts, (running.length ? `${running.length > 1 ? 'scripts' : 'script'} ${running.join(' and ')} running` : 'nothing running') + (o.auto === false ? ' · PAUSED, press O outside' : '') + ` · ${Nm.hackTime} ${Math.floor(o.slack || 0)} of ${max}`);
  // The one list (src/hacks.js): her key n is your hack n. What a running script adds is shown under it.
  html += `<h4>WHAT SHE CAN ASK FOR · her key is your hack's number, cost in ${Nm.hackTime}</h4>`;
  const adds = scriptAdds();
  for (const r of hackRows()) {
    const add = adds.find(a => a.n === r.n), more = add ? ` Your ${Nm.script} adds: ${add.label.toLowerCase()}` + (DOES[add.verb] ? ` (${DOES[add.verb]})` : '') + '.' : '';
    html += row(`${r.n}  ${r.label}`, r.state === 'locked' ? '' : String(r.cost), (r.state === 'locked' ? 'locked: ' + r.from + '.' : HACK_DOES[r.id]) + more);
  }
  html += row('Y  your offer', '15+', 'you spot a chance and call it: ring the next street, patch her up, hold a seam open, trip the Warden. She has nine seconds to take it.');
  html += `<p class="dim">You always do the hack she asks for. Script 2, on the left, can add to it: "on call n" hears her key, and n is the hack's number. Change a line, press Run, and that key does a little more.</p>`;
  html += '<h4>WHAT IT COSTS</h4>'
    + two(Up.hackTime, `Your one budget, bottom left. Every call spends it and it comes back at about 3 a second. A call you cannot pay for is refused, and Iris is told.`)
    + two('TRACE', `Only knocking on ${poss(Nm.control)} walls raises it. If it fills, ${Nm.control} cuts your line and sends ${Nm.watchers} to ask Iris about it.`)
    + two('The Drone', 'Walks the Hall. If its light finds you away from the console, you are out for 45 seconds and nothing here answers.');
  html += '<h4>WHAT TO DO HERE · simplest first</h4>'
    + two('Nothing', 'The two scripts already running watch her back. Esc leaves the console, Tab makes you Iris again.')
    + two('BOOK', 'Short lessons in writing scripts. Each one you pass earns a new verb.')
    + two('WALL', `The long game. ${Nm.control} built five walls round itself. Knock in the shell below, work out each wall's rule, and break it to change what people are.`);
  return html;
}

function wordsHtml() {
  let html = `<h4>VERBS · ${Nm.hackTime}</h4>`;
  const verbs = H.VERBS || [];
  let locked = 0;
  for (const v of verbs) {
    if (!isUnlocked(v)) { locked++; continue; }
    const name = '!' + String(v.name).replace(/^!/, '');
    html += `<div class="lm-row"><b>${esc(name + (v.args ? ' ' + v.args : ''))}</b><s>${esc(costText(v))}</s><span>${esc(v.does || '')}</span></div>`;
  }
  if (!verbs.length) html += '<p class="dim">The console is still warming up.</p>';
  if (locked) html += `<p class="dim">${locked} more ${locked === 1 ? 'verb' : 'verbs'} to earn in the BOOK.</p>`;
  html += '<h4>QUERIES · free</h4>';
  for (const q of (H.QUERIES || [])) {
    const name = String(q.name);
    html += `<div class="lm-row two"><b>${esc(/^[?@]/.test(name) ? name : '?' + name)}</b><span>${esc(q.does || '')}</span></div>`;
  }
  html += '<h4>PROPERTIES</h4>';
  for (const [a, b] of PROPS) html += `<div class="lm-row two"><b>${esc(a)}</b><span>${esc(b)}</span></div>`;
  html += '<p class="dim">.dist and .dir are measured from Iris.</p><h4>KEYWORDS</h4>';
  const words = (B.WORDS && Object.keys(B.WORDS).length) ? B.WORDS : KEYWORDS;
  // verbs, queries and properties are listed above, and only once they are earned
  for (const k of Object.keys(words)) if (!/^[!?@.]/.test(k)) html += `<div class="lm-row two"><b>${esc(k)}</b><span>${esc(words[k])}</span></div>`;
  return html;
}

function logHtml() {
  const log = (op().log || []).slice(-40);
  if (!log.length) return '<h4>LOG</h4><p class="dim">Nothing yet. Faults and refusals from running scripts land here.</p>';
  let html = '<h4>LOG · last 40</h4><div class="lm-log">';
  for (const l of log) {
    const t = Math.max(0, l.t | 0);
    const stamp = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
    html += `<div class="${esc(l.tone || 'info')}"><span class="t">${stamp}</span>${esc(l.text)}</div>`;
  }
  return html + '</div>';
}

/* ---------- the shell ---------- */

const past = [];
let back = 0;
function print(text, tone = '') {
  const d = document.createElement('div');
  if (tone) d.className = tone;
  d.textContent = text;
  el.out.appendChild(d);
  while (el.out.childElementCount > 240) el.out.firstChild.remove();
  el.out.scrollTop = el.out.scrollHeight;
}
function greet() {
  print(`${Nm.city.toLowerCase()} / ${Nm.district.toLowerCase()} / no account`, 'dim');
  if (D.deep.down >= D.WALLS.length) { print('root. it is all open.', 'good'); return; }
  print(D.deep.down ? `${D.WALLS[D.deep.down].name} is in front of you. type help` : 'you are outside the wall. it answers when you knock. try: knock 0', '');
}
const HELP = [
  ['knock 5', 'ask the wall about something, and see what it says'],
  ['break', 'try the key in the key page against things you never asked'],
  ['ask', 'spend a memory from someone who got out'],
  ['poke 000', 'make a deep call. three digits, once THE PORCH is down'],
  ['spill @iris', 'let something random loose in someone'],
  ['keep 000 / drop 000', 'nail a working call down for good, or let it go'],
  ['?watchers  @iris.hp  2 + 2', 'any line of script, run at once'],
  ['let n = 0 while n < 9: !knock n let n = n + 1 end', 'loops work here too'],
  ['(&key 5)', 'try your own key by hand'],
];
function shellLine(line) {
  line = line.trim();
  if (!line) return;
  if (past[past.length - 1] !== line) past.push(line);
  back = past.length;
  print('> ' + line, 'in');
  const word = line.toLowerCase();
  if (word === 'help') { for (const [a, b] of HELP) print(a.padEnd(22) + (a.length > 21 ? '\n' + ' '.repeat(22) : '') + b, 'dim'); return; }
  if (word === 'clear') { el.out.textContent = ''; return; }
  if (word === 'break') { breakIt(); return; }
  if (word === 'ask') { const r = D.hint(); print(r.no || r.text, r.no ? 'err' : 'good'); setTab('wall'); return; }
  const shut = D.deep.shut, calls = D.deep.calls.size;
  H.shellRun(line, el.ta.value, print);
  if (D.deep.shut > shut) traced();
  if (/knock/.test(line)) tab = 'wall'; else if (D.deep.calls.size !== calls || /^!?(poke|spill|keep|drop)/.test(word)) tab = 'calls';
  drawTabs(); drawPane(); drawFoot();
}
function traced() {
  print(`!! ${Up.control} HAS FOUND THE LINE. It is cut, and anything not kept is gone. ${Nm.watchers} are on their way to Iris.`, 'err');
  play('glitch');
}
function shellKey(e) {
  if (e.code === 'Enter' && !e.isComposing) { e.preventDefault(); const v = el.cmd.value; el.cmd.value = ''; shellLine(v); }
  else if (e.code === 'Tab') { e.preventDefault(); el.ta.focus(); }
  else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    e.preventDefault();
    back = Math.max(0, Math.min(past.length, back + (e.code === 'ArrowUp' ? -1 : 1)));
    el.cmd.value = past[back] || '';
    el.cmd.setSelectionRange(el.cmd.value.length, el.cmd.value.length);
  }
}

/* ---------- the wall, and the key to it ---------- */

function fall() {
  el.root.classList.remove('fell'); void el.root.offsetWidth; el.root.classList.add('fell');
}
function breakIt() {
  if (cur !== KEYFILE) switchSlot(KEYFILE);
  const before = D.deep.down, r = H.breakWall(el.ta.value);
  if (r.ok) {
    err = null; dirty[KEYFILE] = false;
    print(`${r.right} of ${r.of} right. ${r.wall.name} is down.`, 'good');
    print(`open now: deep calls for ${r.wall.opens}. ` + (before ? 'You can keep one more.' : 'Three digits. Nobody knows which. poke 000'), 'good');
    el.ta.value = D.deep.keySrc;
    setStatus(`${r.wall.name} is down`, 'good');
    play('clear');
    fall();
    tab = 'calls';
  } else if (r.no) {
    err = { line: r.line | 0, msg: r.no };
    setStatus(err.line > 0 ? `line ${err.line}: ${err.msg}` : err.msg, 'err');
    print((err.line > 0 ? `line ${err.line}: ` : '') + r.no, 'err'); play('deny'); revealLine(err.line);
  } else {
    err = null;
    print(`${r.right} right, then: ${r.miss}`, 'err');
    setStatus('the wall holds', 'err'); play('deny');
    if (r.traced) traced();
    tab = 'wall';
  }
  drawAll();
}

const bars = () => `<div class="lm-walls">${D.WALLS.map((w, i) => `<i class="${i < D.deep.down ? 'down' : i === D.deep.down ? 'now' : ''}" title="${i <= D.deep.down ? w.name : 'not reached yet'}"></i>`).join('')}</div>`;

// Every answer so far as a plot: most of these walls show themselves there first.
function plot(pts) {
  const W0 = 380, H0 = 170, xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const x0 = Math.min(0, ...xs), x1 = Math.max(10, ...xs), y0 = Math.min(0, ...ys), y1 = Math.max(10, ...ys);
  const X = x => 34 + (x - x0) / (x1 - x0) * (W0 - 46), Y = y => H0 - 20 - (y - y0) / (y1 - y0) * (H0 - 32);
  let s = `<svg class="lm-plot" viewBox="0 0 ${W0} ${H0}" role="img" aria-label="Answers plotted against knocks">`;
  for (const y of [y0, (y0 + y1) / 2, y1]) s += `<line x1="34" x2="${W0 - 12}" y1="${Y(y)}" y2="${Y(y)}"/><text x="28" y="${Y(y) + 4}" text-anchor="end">${Math.round(y)}</text>`;
  for (const x of [x0, (x0 + x1) / 2, x1]) s += `<text x="${X(x)}" y="${H0 - 4}" text-anchor="middle">${Math.round(x)}</text>`;
  pts.forEach((p, i) => { s += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${i === pts.length - 1 ? 5 : 3.5}" class="${i === pts.length - 1 ? 'last' : ''}"><title>${p.x} -> ${p.y}</title></circle>`; });
  return s + '</svg>';
}
function wallHtml() {
  const i = D.deep.down, w = D.WALLS[i];
  if (!w) return bars() + '<h3>ROOT</h3><p>There is nothing left between you and it. Every deep call is open, the two strongest amounts too, and they last twice as long.</p>';
  let html = bars() + `<h3>${w.name}</h3><p>${esc(w.says)}</p><p class="dim">It wants ${esc(D.shapeNow())}. Behind it: deep calls for ${esc(w.opens)}.</p>`;
  const heard = D.scraps(), pts = D.deep.knocks;
  if (heard.length) html += `<h4>OVERHEARD</h4><pre>${heard.map(k => esc(D.shown(k.x) + '  ->  ' + k.y)).join('\n')}</pre>`;
  html += '<h4>YOUR KNOCKS</h4>';
  if (!pts.length) html += '<p class="dim">None yet. Type knock 0 in the shell.</p>';
  else {
    const flat = pts.filter(k => typeof k.x === 'number');
    if (flat.length > 1) html += plot(flat);
    const rows = flat.length === pts.length && i !== 3 ? pts.slice().sort((a, b) => a.x - b.x) : pts;
    html += `<div class="lm-knocks">${rows.map(k => `<span>${esc(D.shown(k.x))}<b>${k.y}</b></span>`).join('')}</div>`;
  }
  const n = D.deep.hints[i];
  html += '<h4>WHAT PEOPLE REMEMBER</h4>' + w.hints.slice(0, n).map(h => `<p class="ask">${esc(h)}</p>`).join('');
  html += n >= w.hints.length ? '' : D.deep.credits ? `<p><button data-run="ask">Ask someone who got out (${D.deep.credits})</button></p>` : '<p class="dim">Nobody left to ask. Each person Iris frees remembers one thing. So does a wall that has turned you away four times.</p>';
  return html;
}
function callsHtml() {
  const d = D.deep;
  if (!d.down) return bars() + '<h3>DEEP CALLS</h3><p>Behind the first wall, people are only numbers, and numbers can be changed. Break THE PORCH to reach them.</p>';
  const all = [...d.calls].sort((a, b) => a[0] - b[0]), good = all.filter(c => c[1].ok), bad = all.filter(c => !c[1].ok);
  let html = bars() + `<h3>DEEP CALLS</h3><p>Three digits each. There is no list, but the numbers were not given out at random. Two calls that differ by one digit will tell you what that digit is for.</p>`;
  html += `<p><button data-run="spill @iris">Spill one into Iris</button></p>`;
  const now = D.active().filter(m => !m.kept);
  if (now.length) html += `<h4>RUNNING</h4><pre>${now.map(m => esc(`${D.write(m.code)}  ${m.ref ? m.ref.name : D.SHOWN[m.who] || m.who} ${m.what} x${m.mul}  ${Math.ceil(m.t)}s`)).join('\n')}</pre>`;
  html += `<h4>WORKING · KEPT ${d.kept.length} OF ${d.down}</h4>`;
  html += good.length ? good.map(([n, c]) => `<div class="lm-call"><b>${D.write(n)}</b><span>${esc(D.SHOWN[c.who] || c.who)} · ${esc(c.what)} x${c.how}</span><button data-run="${d.kept.includes(n) ? 'drop' : 'keep'} ${D.write(n)}">${d.kept.includes(n) ? 'Drop' : 'Keep'}</button></div>`).join('') : '<p class="dim">None yet.</p>';
  if (bad.length) html += `<h4>NOTHING THERE · DIGITS THAT MEAN SOMETHING</h4><div class="lm-knocks">${bad.map(([n, c]) => `<span>${D.write(n)}<b>${c.sealed ? 'sealed' : c.hits}</b></span>`).join('')}</div>`;
  return html;
}

let paneKey = '';
function drawPane() {
  const { pane } = el;
  let html;
  if (!readable) {
    html = `<div class="lm-marks">${esc(marks(`run script stop ${Nm.hackTime} hold blind door lamp ${Nm.watcher} sleeper woken raid `.repeat(9)))}</div>`;
  } else html = tab === 'start' ? startHtml() : tab === 'wall' ? wallHtml() : tab === 'calls' ? callsHtml() : tab === 'words' ? wordsHtml() : tab === 'log' ? logHtml() : bookHtml();
  if (html === paneKey) return;
  const stick = tab === 'log' && pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 30;
  const keep = paneKey.slice(0, 40) === html.slice(0, 40) ? pane.scrollTop : 0;
  paneKey = html;
  pane.innerHTML = html;
  pane.scrollTop = (tab === 'log' && readable && (stick || !keep)) ? pane.scrollHeight : keep;
}

// The text in the editor can always go back to what is running, or to Max's own first scripts.
function backHtml() {
  if (!el || cur === KEYFILE) return '';
  const now = el.ta.value, woven = wovenText(cur), mine = (B.STARTERS || [])[cur];
  let html = '';
  if (woven != null && woven !== now) html += `<button data-do="woven">Put back what script ${cur + 1} is running</button> `;
  if (mine && mine !== now && mine !== woven) html += `<button data-do="tick">Put back ${poss(Nm.max)} own script ${cur + 1}</button>`;
  return html ? `<h4>SCRIPT ${cur + 1}</h4><p>${html}</p>` : '';
}

function putBack(what) {
  const text = what === 'woven' ? wovenText(cur) : (B.STARTERS || [])[cur];
  if (text == null || !readable) return;
  const { ta } = el;
  focus(ta);
  ta.select();
  insert(text);
  ta.setSelectionRange(0, 0);
  ta.scrollTop = 0;
  setStatus(what === 'woven' ? `script ${cur + 1} shows what is running again` : `${poss(Nm.max)} own script ${cur + 1} is back in the editor · Run to start it`);
}

function loadStarter() {
  let lesson = null;
  try { lesson = H.lessonNow ? H.lessonNow() : null; } catch (e) { lesson = null; }
  if (!lesson || !lesson.starter || !readable) return;
  const { ta } = el;
  focus(ta);
  ta.select();
  insert(lesson.starter);
  ta.setSelectionRange(0, 0);
  ta.scrollTop = 0;
  setStatus(`starter for lesson ${lesson.id} is in script ${cur + 1} · not running yet`);
}

const SAY_STATE = { cut: 'stopped', draft: 'not running' };     // a slot's state, in words
function drawChips() {
  let html = '';
  for (let i = 0; i < slotCount(); i++) {
    const st = slotState(i);
    html += `<span class="lm-chip ${st}">${i + 1} ${SAY_STATE[st] || st}</span>`;
  }
  el.chips.innerHTML = html;
}

function drawFoot() {
  const o = G.op || {};
  const max = o.slackMax || 100, v = Math.max(0, Math.min(max, o.slack == null ? 0 : o.slack));
  el.slack.style.width = (100 * v / max) + '%';
  el.slackN.textContent = Math.floor(v) + '/' + max + (o.auto === false ? ` · ${Nm.scripts} paused (O)` : '');
  const tr = D.deep.trace;
  el.trace.style.width = tr + '%';
  el.traceN.textContent = D.deep.shut > 0 ? `line cut ${Math.ceil(D.deep.shut)}s` : Math.round(tr) + '/100';
  el.root.classList.toggle('hot', tr > 65 || D.deep.shut > 0);
  drawChips();
  el.keys.innerHTML = readable
    ? `<b>F2</b> shell or editor · <b>Alt+0..${slotCount()}</b> page · <b>F1</b> panel`
    : `<b>Esc</b> leave · only ${Nm.max} can read the ${Nm.scripts}`;
}

function drawAll() {
  const lock = !readable;
  el.root.querySelectorAll('.lm-acts button').forEach(b => { b.disabled = lock; });
  const key = cur === KEYFILE && !lock;
  el.mainWord.textContent = key ? 'Break' : 'Run';
  el.bPractice.hidden = el.bCut.hidden = key;
  if (key && D.deep.down >= D.WALLS.length) el.root.querySelector('.lm-main').disabled = true;
  el.sub.textContent = readable
    ? `${poss(Nm.max)} console · act ${G.act || 1} · the city is held still while you ${el.root.classList.contains('short') ? 'choose' : 'write'}`
    : 'marks, nothing more';
  if (readable) el.sub.textContent += D.deep.down ? ` · clearance ${D.deep.down} of 5` : '';
  drawSlots(); drawGutter(); drawTabs(); drawPane(); drawFoot();
  if (readable && el.root.classList.contains('short')) drawPhone();
}

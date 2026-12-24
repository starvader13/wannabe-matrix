// Weft: the operator's language. Zero imports, no DOM.

const KEYWORDS = new Set(['let', 'if', 'elif', 'else', 'end', 'each', 'while', 'on', 'every', 'rite',
  'give', 'wait', 'stop', 'cut', 'and', 'or', 'not', 'yes', 'no', 'nil']);
const FILTERS = ['where', 'near', 'nearest', 'take', 'first', 'count'];
const EVENTS = ['watcher', 'down', 'wake', 'steady', 'lost', 'out', 'hurt', 'raid', 'call'];
// Older names still read, so scripts saved before the renames keep running: "on guard g" and "on shade g" are "on watcher g".
const EVENT_ALIAS = { guard: 'watcher', shade: 'watcher' };
const EXTRA_EVENTS = ['stand', 'act', 'cracked', 'lesson'];
const CMP = new Set(['<', '>', '=', '!=', '<=', '>=']);
const ADD = new Set(['+', '-']);
const MUL = new Set(['*', '/', '%']);
const MAX_DEPTH = 32;
const EPS = 1e-9;

const MARKS = '▖▗▘▙▚▛▜▝▞▟◢◣◤◥◧◨◩◪◰◱◲◳▤▥▦▧' + '▨▩◫◬◭◮▣◈◘◙';

class WeftError extends Error {
  constructor(line, msg) { super(msg); this.line = line; this.msg = msg; }
}
class Fault extends Error {
  constructor(msg) { super(msg); this.msg = msg; }
}
class Give { constructor(value) { this.value = value; } }
const STOP = { sig: 'stop' };
const CUT = { sig: 'cut' };

// ---------------------------------------------------------------- values

function tname(v) {
  if (v === null || v === undefined) return 'nil';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return 'text';
  if (typeof v === 'boolean') return 'truth';
  if (Array.isArray(v)) return 'list';
  return 'thing';
}

function truthy(v) {
  return !(v === false || v === null || v === undefined || v === 0 || v === '' ||
    (Array.isArray(v) && v.length === 0));
}

function fmtNum(n) {
  if (!Number.isFinite(n)) return String(n);
  const r = Math.round(n * 10) / 10;
  return String(r === 0 ? 0 : r);
}

export function fmt(value, label) {
  switch (tname(value)) {
    case 'nil': return 'nil';
    case 'number': return fmtNum(value);
    case 'text': return value;
    case 'truth': return value ? 'yes' : 'no';
    case 'list': return '[' + value.map(v => fmt(v, label)).join(', ') + ']';
    default: {
      if (label) return String(label(value));
      const l = value.label ?? value.name ?? value.is;
      return typeof l === 'string' ? l : 'thing';
    }
  }
}

export function scramble(src) {
  let out = '';
  for (const ch of String(src)) {
    const c = ch.toLowerCase();
    if (c >= 'a' && c <= 'z') out += MARKS[c.charCodeAt(0) - 97];
    else if (c >= '0' && c <= '9') out += MARKS[26 + c.charCodeAt(0) - 48];
    else out += ch;
  }
  return out;
}

function editDistance(a, b) {
  let prev = [];
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function closest(name, names) {
  let best = null, bd = Infinity;
  for (const n of names || []) {
    const d = editDistance(name, n);
    if (d < bd) { bd = d; best = n; }
  }
  const limit = Math.max(2, Math.floor(name.length / 2));
  return best !== null && bd <= limit ? best : null;
}

function hint(prefix, name, names) {
  const c = closest(name, names);
  return c ? ` (closest: ${prefix}${c})` : '';
}

// ---------------------------------------------------------------- lexer

const isNameStart = c => (c >= 'a' && c <= 'z') || c === '_';
const isDigit = c => c >= '0' && c <= '9';
const isNameChar = c => isNameStart(c) || isDigit(c);

function lex(src) {
  const toks = [];
  let i = 0, line = 1, nl = true, start = 0, lineAt = 0;
  const push = (t, v, raw) => { toks.push({ t, v, raw, line, nl, col: start - lineAt }); nl = false; };
  const readName = () => {
    const s = i;
    while (i < src.length && isNameChar(src[i])) i++;
    return src.slice(s, i);
  };
  while (i < src.length) {
    const c = src[i];
    start = i;
    if (c === '\n') { line++; nl = true; i++; lineAt = i; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '~') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (isDigit(c)) {
      const s = i;
      while (i < src.length && isDigit(src[i])) i++;
      if (src[i] === '.' && isDigit(src[i + 1] || '')) {
        i++;
        while (i < src.length && isDigit(src[i])) i++;
      }
      const raw = src.slice(s, i);
      push('num', Number(raw), raw);
      continue;
    }
    if (isNameStart(c)) {
      const name = readName();
      push(KEYWORDS.has(name) ? 'kw' : 'name', name, name);
      continue;
    }
    if (c === '"') {
      let j = i + 1, text = '', closed = false;
      while (j < src.length) {
        const d = src[j];
        if (d === '\n') break;
        if (d === '\\' && j + 1 < src.length && src[j + 1] !== '\n') {
          const e = src[j + 1];
          text += e === 'n' ? '\n' : e;
          j += 2;
          continue;
        }
        if (d === '"') { closed = true; j++; break; }
        text += d;
        j++;
      }
      if (!closed) throw new WeftError(line, 'loose text: a " never met its pair');
      const raw = src.slice(i, j);
      i = j;
      push('text', text, raw);
      continue;
    }
    if (c === '!' || c === '&' || c === '@' || c === '?') {
      const next = src[i + 1] || '';
      if (c === '!' && next === '=') { i += 2; push('op', '!=', '!='); continue; }
      if (isNameStart(next)) {
        i++;
        const name = readName();
        push(c === '!' ? 'verb' : c === '&' ? 'call' : c === '@' ? 'at' : 'query', name, c + name);
        continue;
      }
      if (next >= 'A' && next <= 'Z') throw new WeftError(line, `did not expect '${c}${next}' (names are lowercase: ${c}${next.toLowerCase()}...)`);
      if ((next === ' ' || next === '\t') && isNameStart(src.slice(i + 1).trimStart()[0] || '')) {
        throw new WeftError(line, `did not expect '${c} ' (no space after ${c}: ${c}${src.slice(i + 1).trimStart().match(/^[a-z_][a-z0-9_]*/)[0]})`);
      }
      throw new WeftError(line, `did not expect '${c}'`);
    }
    if ((c === '<' || c === '>') && src[i + 1] === '=') { i += 2; push('op', c + '=', c + '='); continue; }
    if (':,()[].|+-*/%#<>='.includes(c)) { i++; push('op', c, c); continue; }
    if (c >= 'A' && c <= 'Z') throw new WeftError(line, `did not expect '${c}' (names are lowercase)`);
    throw new WeftError(line, `did not expect '${c}'`);
  }
  toks.push({ t: 'eof', v: null, raw: '', line: toks.length ? toks[toks.length - 1].line : 1, nl: true, col: 0 });
  return toks;
}

// ---------------------------------------------------------------- parser

function parseTokens(toks) {
  let i = 0, depth = 0, inRite = false;
  const open = [];                // blocks still waiting for their 'end': { line, col }
  const suspects = [];            // blocks closed by an 'end' indented less than they were: likely missing their own
  const calls = [];
  const rites = {};

  const peek = () => toks[i];
  const isOp = (t, v) => t.t === 'op' && t.v === v;
  const isKw = (t, v) => t.t === 'kw' && t.v === v;
  const sameLine = t => !t.nl || depth > 0;
  const fail = (t, msg) => { throw new WeftError(t.line, msg); };
  const looseEnd = () => {
    throw new WeftError(suspects.length ? suspects[0] : open[open.length - 1].line, "loose end: ':' never met 'end'");
  };
  const unexpected = (t, extra = '') => {
    if (t.t === 'eof') {
      if (open.length) looseEnd();
      throw new WeftError(t.line, 'the script stops short');
    }
    throw new WeftError(t.line, `did not expect '${t.raw}'${extra}`);
  };
  const expectOp = v => { const t = peek(); if (!isOp(t, v)) unexpected(t); i++; return t; };
  // the ':' that opens a block; a missing one is the commonest slip, so say so plainly
  const colon = word => {
    const t = peek();
    if (isOp(t, ':')) { i++; return; }
    const prev = toks[i - 1];
    throw new WeftError(t.t === 'eof' || t.nl ? prev.line : t.line, `${word} needs a ':' before its block${t.t === 'eof' ? '' : ` (found '${t.raw}')`}`);
  };
  const openBlock = (line, col) => open.push({ line, col });
  const closeBlock = () => {
    const b = open.pop(), e = toks[i - 1];
    if (e && e.nl && e.col < b.col) suspects.push(b.line);
  };
  const expectName = () => { const t = peek(); if (t.t !== 'name') unexpected(t); i++; return t.v; };
  const startsExpr = t => t.t === 'num' || t.t === 'text' || t.t === 'name' || t.t === 'at' || t.t === 'query' ||
    (t.t === 'op' && (t.v === '(' || t.v === '[' || t.v === '-' || t.v === '#')) ||
    (t.t === 'kw' && (t.v === 'not' || t.v === 'yes' || t.v === 'no' || t.v === 'nil'));

  function program() {
    const body = [];
    while (peek().t !== 'eof') body.push(statement(true));
    for (const c of calls) {
      const r = rites[c.name];
      if (!r) throw new WeftError(c.line, `no rite &${c.name}${hint('&', c.name, Object.keys(rites))}`);
      if (r.params.length !== c.args.length) {
        throw new WeftError(c.line, `&${c.name} wants ${r.params.length}, got ${c.args.length}`);
      }
    }
    return { k: 'program', body, rites };
  }

  function bodyUntil(stops) {
    const out = [];
    for (;;) {
      const t = peek();
      if (t.t === 'kw' && stops.includes(t.v)) return out;
      if (t.t === 'eof') unexpected(t);
      out.push(statement(false));
    }
  }

  function block(line, word, col) {
    colon(word);
    openBlock(line, col);
    const body = bodyUntil(['end']);
    i++;
    closeBlock();
    return body;
  }

  function args() {
    const out = [];
    const t = peek();
    if (!sameLine(t)) return out;
    if (t.t === 'call') fail(t, `wrap a rite call in ( ): (${t.raw} ...)`);
    if (!startsExpr(t)) return out;
    out.push(expr());
    while (isOp(peek(), ',')) { i++; out.push(expr()); }
    return out;
  }

  function statement(top) {
    const t = peek();
    const line = t.line, col = t.col;
    // a block keyword only allowed at the top, found in a block at its depth or shallower: an 'end' went missing above
    const atTop = word => {
      if (top) return;
      if (open.length && t.nl && col <= open[open.length - 1].col) looseEnd();
      fail(t, `${word} belongs at the top of a script`);
    };
    if (t.t === 'verb') { i++; return { k: 'verb', name: t.v, args: args(), line }; }
    if (t.t === 'call') {
      i++;
      const node = { k: 'call', name: t.v, args: args(), line };
      calls.push(node);
      return node;
    }
    if (t.t === 'name') {
      unexpected(t, isOp(toks[i + 1], '=') ? ` (to set a name: let ${t.v} = ...)` : ' (a verb starts with !)');
    }
    if (t.t !== 'kw') unexpected(t);
    switch (t.v) {
      case 'let': {
        i++;
        const name = expectName();
        expectOp('=');
        return { k: 'let', name, e: expr(), line };
      }
      case 'if': {
        i++;
        const arms = [];
        let els = null;
        let c = expr();
        colon('if');
        openBlock(line, col);
        for (;;) {
          const body = bodyUntil(['end', 'elif', 'else']);
          arms.push({ c, body });
          const s = toks[i++];
          if (s.v === 'end') break;
          if (s.v === 'elif') { c = expr(); colon('elif'); continue; }
          colon('else');
          els = bodyUntil(['end']);
          i++;
          break;
        }
        closeBlock();
        return { k: 'if', arms, els, line };
      }
      case 'each': {
        i++;
        const name = expectName();
        const n = peek();
        if (!(n.t === 'name' && n.v === 'in')) unexpected(n);
        i++;
        const e = expr();
        return { k: 'each', name, e, body: block(line, 'each', col), line };
      }
      case 'while': {
        i++;
        const c = expr();
        return { k: 'while', c, body: block(line, 'while', col), line };
      }
      case 'on': {
        atTop('on');
        i++;
        const word = expectName(), ev = EVENT_ALIAS[word] ?? word;
        let param = null;
        if (peek().t === 'name') param = expectName();
        return { k: 'on', ev, param, body: block(line, 'on', col), line };
      }
      case 'every': {
        atTop('every');
        i++;
        const e = expr();
        return { k: 'every', e, body: block(line, 'every', col), line };
      }
      case 'rite': {
        atTop('rite');
        i++;
        const name = expectName();
        const params = [];
        while (peek().t === 'name') params.push(expectName());
        if (rites[name]) fail(t, `two rites called ${name}`);
        const node = { k: 'rite', name, params, body: null, line };
        rites[name] = node;
        inRite = true;
        node.body = block(line, 'rite', col);
        inRite = false;
        return node;
      }
      case 'give': {
        if (!inRite) fail(t, 'give belongs inside a rite');
        i++;
        const n = peek();
        if (sameLine(n) && n.t === 'call') fail(n, `wrap a rite call in ( ): (${n.raw} ...)`);
        const e = sameLine(n) && startsExpr(n) ? expr() : null;
        return { k: 'give', e, line };
      }
      case 'wait': i++; return { k: 'wait', e: expr(), line };
      case 'stop': i++; return { k: 'stop', line };
      case 'cut': i++; return { k: 'cut', line };
      default: return unexpected(t);
    }
  }

  function expr() {
    let a = andExpr();
    for (;;) {
      const t = peek();
      if (!(isKw(t, 'or') && sameLine(t))) return a;
      i++;
      a = { k: 'or', a, b: andExpr(), line: t.line };
    }
  }
  function andExpr() {
    let a = notExpr();
    for (;;) {
      const t = peek();
      if (!(isKw(t, 'and') && sameLine(t))) return a;
      i++;
      a = { k: 'and', a, b: notExpr(), line: t.line };
    }
  }
  function notExpr() {
    const t = peek();
    if (isKw(t, 'not')) { i++; return { k: 'not', a: notExpr(), line: t.line }; }
    return cmp();
  }
  function cmp() {
    const a = sum();
    const t = peek();
    if (t.t === 'op' && CMP.has(t.v) && sameLine(t)) {
      i++;
      return { k: 'bin', op: t.v, a, b: sum(), line: t.line };
    }
    return a;
  }
  function sum() {
    let a = mul();
    for (;;) {
      const t = peek();
      if (!(t.t === 'op' && ADD.has(t.v) && sameLine(t))) return a;
      i++;
      a = { k: 'bin', op: t.v, a, b: mul(), line: t.line };
    }
  }
  function mul() {
    let a = unary();
    for (;;) {
      const t = peek();
      if (!(t.t === 'op' && MUL.has(t.v) && sameLine(t))) return a;
      i++;
      a = { k: 'bin', op: t.v, a, b: unary(), line: t.line };
    }
  }
  function unary() {
    const t = peek();
    if (isOp(t, '-')) { i++; return { k: 'neg', a: unary(), line: t.line }; }
    if (isOp(t, '#')) { i++; return { k: 'len', a: unary(), line: t.line }; }
    return pipe();
  }
  function pipe() {
    const src = post();
    if (!isOp(peek(), '|')) return src;
    const filters = [];
    while (isOp(peek(), '|')) {
      i++;
      const t = peek();
      if (t.t === 'eof') unexpected(t);
      if (t.t !== 'name' || !FILTERS.includes(t.v)) {
        fail(t, `no filter '${t.raw}'${t.t === 'name' ? hint('', t.v, FILTERS) : ''}`);
      }
      i++;
      const f = { k: t.v, line: t.line };
      if (t.v === 'where') {
        const p = peek();
        if (p.t !== 'name' && p.t !== 'kw') unexpected(p);
        i++;
        f.prop = p.v;
        const o = peek();
        if (o.t === 'op' && CMP.has(o.v) && sameLine(o)) {
          i++;
          f.op = o.v;
          const m = peek();
          if (isOp(m, '-')) { i++; f.val = { k: 'neg', a: post(), line: m.line }; }
          else f.val = post();
        } else { f.op = null; f.val = null; }
      } else if (t.v === 'near') { f.a = post(); f.b = post(); }
      else if (t.v === 'nearest') f.a = post();
      else if (t.v === 'take') f.a = post();
      filters.push(f);
    }
    return { k: 'pipe', src, filters, line: src.line };
  }
  function post() {
    let a = atom();
    while (isOp(peek(), '.')) {
      const d = toks[i++];
      const p = peek();
      if (p.t !== 'name' && p.t !== 'kw') fail(d, "a '.' wants a property name after it, like .hp");
      i++;
      a = { k: 'prop', a, name: p.v, line: d.line };
    }
    return a;
  }
  function atom() {
    const t = peek();
    const line = t.line;
    switch (t.t) {
      case 'num': i++; return { k: 'lit', v: t.v, line };
      case 'text': i++; return { k: 'lit', v: t.v, line };
      case 'name': i++; return { k: 'name', name: t.v, line };
      case 'at': i++; return { k: 'at', name: t.v, line };
      case 'query': i++; return { k: 'query', name: t.v, line };
      case 'kw':
        if (t.v === 'yes') { i++; return { k: 'lit', v: true, line }; }
        if (t.v === 'no') { i++; return { k: 'lit', v: false, line }; }
        if (t.v === 'nil') { i++; return { k: 'lit', v: null, line }; }
        return unexpected(t);
      case 'call': return fail(t, `wrap a rite call in ( ): (${t.raw} ...)`);
      case 'op':
        if (t.v === '(') {
          i++; depth++;
          let node;
          const c = peek();
          if (c.t === 'call') {
            i++;
            node = { k: 'call', name: c.v, args: args(), line: c.line };
            calls.push(node);
          } else node = expr();
          expectOp(')');
          depth--;
          return node;
        }
        if (t.v === '[') {
          i++; depth++;
          const items = isOp(peek(), ']') ? [] : args();
          expectOp(']');
          depth--;
          return { k: 'list', items, line };
        }
        return unexpected(t);
      default: return unexpected(t);
    }
  }

  return program();
}

export function parse(src) {
  try {
    return { ok: true, ast: parseTokens(lex(String(src ?? ''))) };
  } catch (e) {
    if (e instanceof WeftError) return { ok: false, error: { line: e.line, msg: e.msg } };
    if (e instanceof RangeError) return { ok: false, error: { line: 1, msg: 'too tangled to read' } };
    throw e;
  }
}

function walk(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) walk(n, fn); return; }
  if (node.k) fn(node);
  for (const key in node) {
    const v = node[key];
    if (v && typeof v === 'object') walk(v, fn);
  }
}

// ---------------------------------------------------------------- machine

class Scope {
  constructor(parent) { this.vars = new Map(); this.parent = parent || null; }
  find(name) {
    for (let s = this; s; s = s.parent) if (s.vars.has(name)) return s;
    return null;
  }
  set(name, v) { (this.find(name) || this).vars.set(name, v); }
}

export function createMachine(host, opts = {}) {
  const maxSteps = opts.maxSteps ?? 300;
  const maxActs = opts.maxActs ?? 8;
  const maxLines = opts.maxLines ?? 60;
  const events = new Set([...EVENTS, ...EXTRA_EVENTS, ...(opts.events || [])]);

  const slots = new Map();
  const pending = [];
  let busy = 0, draining = false;

  const M = { install, cut, cutAll, emit, tick, status, onLog: () => {} };

  function log(slot, line, text, tone) {
    try { M.onLog(slot, line, text, tone); } catch { /* the log must never break a thread */ }
  }

  const label = v => {
    try { return String(host.label(v)); } catch { return 'thing'; }
  };
  const show = v => fmt(v, label);
  const norm = v => (v === undefined ? null : v);

  function getProp(v, name) {
    const t = tname(v);
    if (t === 'list') throw new Fault('that is a list: use each or first');
    if (t !== 'thing') throw new Fault(`${t} has no .${name}`);
    const r = host.prop(v, name);
    if (r === undefined) throw new Fault(`${label(v)} has no .${name}`);
    return r;
  }

  function compare(op, a, b) {
    if (op === '=') return a === b;
    if (op === '!=') return a !== b;
    const ta = tname(a), tb = tname(b);
    if (ta !== tb || (ta !== 'number' && ta !== 'text')) throw new Fault(`cannot do ${ta} ${op} ${tb}`);
    switch (op) {
      case '<': return a < b;
      case '>': return a > b;
      case '<=': return a <= b;
      default: return a >= b;
    }
  }

  function arith(op, a, b) {
    const ta = tname(a), tb = tname(b);
    if (op === '+' && (ta === 'text' || tb === 'text')) return show(a) + show(b);
    if (ta !== 'number' || tb !== 'number') throw new Fault(`cannot do ${ta} ${op} ${tb}`);
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': if (b === 0) throw new Fault('divide by nothing'); return a / b;
      default: if (b === 0) throw new Fault('divide by nothing'); return a % b;
    }
  }

  function asList(v, word) {
    const t = tname(v);
    if (t === 'list') return v;
    if (t === 'nil') return [];
    if (t === 'thing') return [v];
    throw new Fault(`${word} wants a list, got ${t}`);
  }

  function distOf(item, to, word) {
    if (tname(item) !== 'thing') throw new Fault(`${word} wants things, got ${tname(item)}`);
    const d = host.dist(item, to);
    return typeof d === 'number' ? d : Infinity;
  }

  function step(act, line) {
    act.line = line;
    if (act.th.dead) throw STOP;
    if (++act.steps > maxSteps) throw new Fault(`frayed: ${maxSteps} steps without a wait`);
  }

  function* ev(n, sc, act) {
    switch (n.k) {
      case 'lit': return n.v;
      case 'name': {
        const s = sc.find(n.name);
        if (!s) { act.line = n.line; throw new Fault(`nothing called ${n.name}`); }
        return s.vars.get(n.name);
      }
      case 'at': act.line = n.line; return norm(host.at(n.name));
      case 'query': act.line = n.line; return norm(host.query(n.name));
      case 'prop': {
        const base = yield* ev(n.a, sc, act);
        act.line = n.line;
        return getProp(base, n.name);
      }
      case 'list': {
        const out = [];
        for (const it of n.items) out.push(yield* ev(it, sc, act));
        return out;
      }
      case 'call': return yield* callRite(n, sc, act);
      case 'neg': {
        const v = yield* ev(n.a, sc, act);
        act.line = n.line;
        if (typeof v !== 'number') throw new Fault(`cannot do - ${tname(v)}`);
        return -v;
      }
      case 'len': {
        const v = yield* ev(n.a, sc, act);
        act.line = n.line;
        if (v === null) return 0;
        if (typeof v === 'string' || Array.isArray(v)) return v.length;
        throw new Fault(`cannot do # ${tname(v)}`);
      }
      case 'not': return !truthy(yield* ev(n.a, sc, act));
      case 'and': {
        const a = yield* ev(n.a, sc, act);
        return truthy(a) ? yield* ev(n.b, sc, act) : a;
      }
      case 'or': {
        const a = yield* ev(n.a, sc, act);
        return truthy(a) ? a : yield* ev(n.b, sc, act);
      }
      case 'bin': {
        const a = yield* ev(n.a, sc, act);
        const b = yield* ev(n.b, sc, act);
        act.line = n.line;
        return CMP.has(n.op) ? compare(n.op, a, b) : arith(n.op, a, b);
      }
      case 'pipe': {
        let v = yield* ev(n.src, sc, act);
        for (const f of n.filters) {
          act.line = f.line;
          const list = asList(v, f.k);
          if (f.k === 'where') {
            const want = f.val ? yield* ev(f.val, sc, act) : null;
            act.line = f.line;
            v = list.filter(it => {
              const pv = getProp(it, f.prop);
              return f.op ? compare(f.op, pv, want) : truthy(pv);
            });
          } else if (f.k === 'near') {
            const to = yield* ev(f.a, sc, act);
            const d = yield* ev(f.b, sc, act);
            act.line = f.line;
            if (tname(to) !== 'thing') throw new Fault(`near wants a thing, got ${tname(to)}`);
            if (typeof d !== 'number') throw new Fault(`near wants a number, got ${tname(d)}`);
            v = list.filter(it => distOf(it, to, 'near') <= d);
          } else if (f.k === 'nearest') {
            const to = yield* ev(f.a, sc, act);
            act.line = f.line;
            if (tname(to) !== 'thing') throw new Fault(`nearest wants a thing, got ${tname(to)}`);
            v = list.map(it => [distOf(it, to, 'nearest'), it]).sort((x, y) => x[0] - y[0]).map(p => p[1]);
          } else if (f.k === 'take') {
            const c = yield* ev(f.a, sc, act);
            act.line = f.line;
            if (typeof c !== 'number') throw new Fault(`take wants a number, got ${tname(c)}`);
            v = list.slice(0, Math.max(0, Math.floor(c)));
          } else if (f.k === 'first') v = list.length ? norm(list[0]) : null;
          else v = list.length;
        }
        return v;
      }
      default: throw new Fault('went wrong: unknown node ' + n.k);
    }
  }

  function* callRite(n, sc, act) {
    const rite = act.th.rites[n.name];
    const args = [];
    for (const a of n.args) args.push(yield* ev(a, sc, act));
    act.line = n.line;
    if (!rite) throw new Fault(`no rite &${n.name}`);
    if (act.depth >= MAX_DEPTH) throw new Fault(`tangled: rites nested past ${MAX_DEPTH}`);
    const inner = new Scope(act.th.globals);
    rite.params.forEach((p, k) => inner.vars.set(p, norm(args[k])));
    act.depth++;
    let out = null;
    try {
      yield* exec(rite.body, inner, act);
    } catch (e) {
      if (!(e instanceof Give)) throw e;
      out = e.value;
    }
    act.depth--;
    act.line = n.line;
    return out;
  }

  function* exec(body, sc, act) {
    for (const s of body) yield* stmt(s, sc, act);
  }

  function* stmt(s, sc, act) {
    step(act, s.line);
    switch (s.k) {
      case 'let': {
        const v = yield* ev(s.e, sc, act);
        sc.set(s.name, v);
        return;
      }
      case 'if': {
        for (const arm of s.arms) {
          if (truthy(yield* ev(arm.c, sc, act))) {
            yield* exec(arm.body, new Scope(sc), act);
            return;
          }
        }
        if (s.els) yield* exec(s.els, new Scope(sc), act);
        return;
      }
      case 'each': {
        const v = yield* ev(s.e, sc, act);
        act.line = s.line;
        const t = tname(v);
        if (t !== 'list' && t !== 'nil') throw new Fault(`each wants a list, got ${t}`);
        for (const item of (v || []).slice()) {
          step(act, s.line);
          const inner = new Scope(sc);
          inner.vars.set(s.name, norm(item));
          yield* exec(s.body, inner, act);
        }
        return;
      }
      case 'while': {
        while (truthy(yield* ev(s.c, sc, act))) {
          step(act, s.line);
          yield* exec(s.body, new Scope(sc), act);
        }
        return;
      }
      case 'give': throw new Give(s.e ? yield* ev(s.e, sc, act) : null);
      case 'wait': {
        const v = yield* ev(s.e, sc, act);
        act.line = s.line;
        if (typeof v !== 'number' || Number.isNaN(v)) throw new Fault(`wait wants a number, got ${tname(v)}`);
        yield Math.max(0, v);
        act.steps = 0;
        if (act.th.dead) throw STOP;
        return;
      }
      case 'stop': throw STOP;
      case 'cut': throw CUT;
      case 'verb': {
        const args = [];
        for (const a of s.args) args.push(yield* ev(a, sc, act));
        act.line = s.line;
        const r = host.verb(s.name, args, { slot: act.th.slot, line: s.line });
        if (r !== true) log(act.th.slot, s.line, typeof r === 'string' ? r : `!${s.name} refused`, 'refuse');
        return;
      }
      case 'call': yield* callRite(s, sc, act); return;
      default: return;
    }
  }

  // ---- threads and activations

  function cutThread(th) {
    th.dead = true;
    th.state = 'cut';
    for (const a of th.acts) a.done = true;
    th.acts = [];
  }

  function fault(th, line, msg) {
    th.faults++;
    th.lastError = { line, msg };
    log(th.slot, line, msg, 'fault');
    if (th.faults >= 3 && !th.dead) {
      cutThread(th);
      log(th.slot, line, 'three faults: the script is stopped', 'fault');
    }
  }

  function finish(act) {
    act.done = true;
    const k = act.th.acts.indexOf(act);
    if (k >= 0) act.th.acts.splice(k, 1);
  }

  function leave() {
    if (--busy > 0 || draining) return;
    draining = true;
    try {
      while (pending.length) {
        const [event, payload] = pending.shift();
        emitNow(event, payload);
      }
    } finally { draining = false; }
  }

  function run(act) {
    const th = act.th;
    busy++;
    act.steps = 0;
    try {
      const r = act.gen.next();
      if (r.done) finish(act);
      else act.wait = r.value;
    } catch (e) {
      finish(act);
      if (e === CUT) cutThread(th);
      else if (e === STOP || e instanceof Give) { /* ended quietly */ }
      else if (th.dead) { /* replaced or cut mid-run */ }
      else if (e instanceof Fault) fault(th, act.line, e.msg);
      else fault(th, act.line, 'went wrong: ' + (e && e.message ? e.message : String(e)));
    } finally {
      leave();
    }
  }

  function startAct(th, body, scope, line) {
    if (th.dead || th.acts.length >= maxActs) return null;
    const act = { th, gen: null, wait: 0, steps: 0, line, depth: 0, done: false };
    act.gen = exec(body, scope, act);
    th.acts.push(act);
    run(act);
    return act;
  }

  function interval(th, e) {
    const act = { th, steps: 0, line: e.node.line, depth: 0, done: false };
    busy++;
    try {
      const r = ev(e.node.e, th.globals, act).next();
      if (!r.done) throw new Fault('every cannot wait for its count');
      if (typeof r.value !== 'number' || Number.isNaN(r.value)) {
        throw new Fault(`every wants a number, got ${tname(r.value)}`);
      }
      return Math.max(0.5, r.value);
    } catch (err) {
      e.off = true;
      if (!th.dead) fault(th, act.line, err instanceof Fault ? err.msg : 'went wrong: ' + (err && err.message));
      return null;
    } finally {
      leave();
    }
  }

  function checkNames(ast) {
    const kinds = { verb: ['verb', '!'], query: ['query', '?'], at: ['thing', '@'] };
    let error = null;
    walk(ast.body, n => {
      if (error) return;
      if (n.k === 'on' && !events.has(n.ev)) {
        error = { line: n.line, msg: `no event '${n.ev}'${hint('', n.ev, EVENTS)}` };
        return;
      }
      const kind = n.k === 'verb' ? 'verb' : n.k === 'query' ? 'query' : n.k === 'at' ? 'at' : null;
      if (!kind) return;
      const [word, mark] = kinds[kind];
      const k = host.known(kind, n.name);
      if (k === 'ok') return;
      if (k === 'locked') error = { line: n.line, msg: `${mark}${n.name} is not yours yet` };
      else error = { line: n.line, msg: `no ${word} ${mark}${n.name}${hint(mark, n.name, host.names(kind))}` };
    });
    return error;
  }

  // after: only what is written below that line runs; the rites above it can still be called. The shell uses this.
  function install(slot, src, after = 0) {
    src = String(src ?? '');
    const lines = src.replace(/\s+$/, '').split('\n').length;
    if (lines - after > maxLines) {
      return { ok: false, error: { line: maxLines + 1, msg: `too long: a script holds ${maxLines} lines` } };
    }
    const p = parse(src);
    if (!p.ok) return { ok: false, error: p.error };
    if (after) p.ast.body = p.ast.body.filter(s => s.k === 'rite' || s.line > after);
    let bad;
    try { bad = checkNames(p.ast); } catch (e) {
      if (e instanceof RangeError) return { ok: false, error: { line: 1, msg: 'too tangled to read' } };
      throw e;
    }
    if (bad) return { ok: false, error: bad };

    const old = slots.get(slot);
    if (old && !old.dead) cutThread(old);
    if (!p.ast.body.length) { slots.delete(slot); return { ok: true }; }

    const th = {
      slot, state: 'running', dead: false, globals: new Scope(null), rites: p.ast.rites,
      ons: p.ast.body.filter(s => s.k === 'on'),
      everys: p.ast.body.filter(s => s.k === 'every').map(node => ({ node, t: 0, n: 0, act: null, off: false })),
      acts: [], faults: 0, lastError: null,
    };
    slots.set(slot, th);
    const top = p.ast.body.filter(s => s.k !== 'on' && s.k !== 'every' && s.k !== 'rite');
    busy++;
    try {
      if (top.length) startAct(th, top, th.globals, top[0].line);
      for (const e of th.everys) {
        if (th.dead) break;
        const n = interval(th, e);
        if (n !== null) { e.n = n; e.t = n; }
      }
    } finally {
      leave();
    }
    return { ok: true };
  }

  function cut(slot) {
    const th = slots.get(slot);
    if (th && !th.dead) cutThread(th);
  }

  function cutAll() {
    for (const th of slots.values()) if (!th.dead) cutThread(th);
  }

  // Returns the acts it started (the host can tell whether anything answered); emit returns null when the event was
  // queued behind a running one.
  function emitNow(event, payload) {
    const started = [];
    for (const th of [...slots.values()]) {
      for (const h of th.ons) {
        if (th.dead) break;
        if (h.ev !== event) continue;
        const sc = new Scope(th.globals);
        if (h.param) sc.vars.set(h.param, norm(payload));
        const a = startAct(th, h.body, sc, h.line);
        if (a) started.push(a);
      }
    }
    return started;
  }

  function emit(event, payload) {
    event = EVENT_ALIAS[event] ?? event;
    if (busy > 0) { pending.push([event, payload]); return null; }
    return emitNow(event, payload);
  }

  function tick(dt) {
    if (busy > 0 || !(dt > 0)) return;
    for (const th of [...slots.values()]) {
      if (th.dead) continue;
      for (const act of th.acts.slice()) {
        if (th.dead) break;
        if (act.done) continue;
        act.wait -= dt;
        // a long tick may owe several turns; `wait 0` always yields to the next tick
        for (let turns = 0; turns < 4 && !act.done && !th.dead && act.wait <= EPS; turns++) {
          const debt = Math.min(0, act.wait);
          run(act);
          if (act.done || act.wait <= 0) break;
          act.wait += debt;
        }
        if (!act.done && act.wait < 0) act.wait = 0;
      }
      for (const e of th.everys) {
        if (th.dead) break;
        if (e.off) continue;
        e.t -= dt;
        if (e.t > EPS) continue;
        if (!(e.act && !e.act.done)) {
          e.act = startAct(th, e.node.body, new Scope(th.globals), e.node.line);
          if (th.dead) break;
          const n = interval(th, e);
          if (n === null) continue;
          e.n = n;
        }
        e.t += e.n;
        if (e.t <= EPS) e.t = e.n;
      }
    }
  }

  function entry(slot) {
    const th = slots.get(slot);
    if (!th) return { slot, state: 'empty', acts: 0, faults: 0, lastError: null };
    return { slot, state: th.state, acts: th.acts.length, faults: th.faults, lastError: th.lastError };
  }

  function status() {
    const keys = [...slots.keys()];
    if (keys.length && keys.every(k => Number.isInteger(k) && k >= 0)) {
      const out = [];
      for (let k = 0, top = Math.max(...keys, (opts.slots ?? 0) - 1); k <= top; k++) out.push(entry(k));
      return out;
    }
    if (!keys.length && opts.slots) return Array.from({ length: opts.slots }, (_, k) => entry(k));
    return keys.map(entry);
  }

  return M;
}

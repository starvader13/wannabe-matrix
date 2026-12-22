// A small JavaScript lexer that finds the text a file can show: every string literal and every literal part of a
// template, with comments, identifiers and regular expressions skipped. tests/names.test.mjs reads src through it,
// so an old name in a comment or in a variable name is fine and one in a line of dialogue is not.
// Each piece comes back as { text, line, start, end, quote } (start/end are offsets of the text inside the source).

const REGEX_AFTER = /[(,=:[!&|?{};+\-*%<>~^]$/;           // a '/' after one of these starts a regular expression
const REGEX_WORDS = /\b(return|typeof|case|do|else|in|of|new|delete|void|throw|yield|await)$/;

export function strings(src) {
  const out = [];
  let i = 0;
  const stack = [];                                       // open template literals: brace depth inside each ${ }
  const push = (start, end, quote) => out.push({ text: src.slice(start, end), line: lineAt(start), start, end, quote });
  const lines = [0];
  for (let k = 0; k < src.length; k++) if (src[k] === '\n') lines.push(k + 1);
  const lineAt = pos => { let lo = 0, hi = lines.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (lines[m] <= pos) lo = m; else hi = m - 1; } return lo + 1; };
  // Read a template's literal parts from i (just after ` or }) until ` closes it or ${ opens an expression.
  const template = () => {
    const s = i;
    while (i < src.length) {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '`') { push(s, i, '`'); i++; return; }
      if (src[i] === '$' && src[i + 1] === '{') { push(s, i, '`'); i += 2; stack.push(0); return; }
      i++;
    }
  };
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2); i = i < 0 ? src.length : i + 2; continue; }
    if (c === '\'' || c === '"') {
      const s = ++i;
      while (i < src.length && src[i] !== c) { if (src[i] === '\\') i++; i++; }
      push(s, i, c); i++; continue;
    }
    if (c === '`') { i++; template(); continue; }
    if (c === '{' && stack.length) { stack[stack.length - 1]++; i++; continue; }
    if (c === '}' && stack.length) {
      if (stack[stack.length - 1] === 0) { stack.pop(); i++; template(); continue; }
      stack[stack.length - 1]--; i++; continue;
    }
    if (c === '/') {
      const before = src.slice(Math.max(0, i - 12), i).trimEnd();
      if (!before || REGEX_AFTER.test(before) || REGEX_WORDS.test(before)) {   // a regular expression: skip it whole
        i++; let cls = false;
        while (i < src.length && src[i] !== '\n') {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; else if (src[i] === '/' && !cls) break;
          i++;
        }
        i++; while (/[a-z]/.test(src[i] || '')) i++;
        continue;
      }
    }
    i++;
  }
  return out;
}

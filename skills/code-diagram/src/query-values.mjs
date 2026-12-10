import { quotedLiteral, settingContext } from './setting-context.mjs';

const parameter = /[?&]([\w$.-]+)=/gu;
const quote = ch => ch === '"' || ch === "'" || ch === '`';
const word = /[\p{ID_Start}_$][\p{ID_Continue}$]*/uy;
const number = /-?\d+(?:\.\d+)?(?![\w$])/uy;

function skipSpace(text, at) {
  while (at < text.length) {
    if (/\s/u.test(text[at])) at++;
    else if (text.startsWith('/*', at)) {
      const close = text.indexOf('*/', at + 2);
      if (close < 0) return text.length;
      at = close + 2;
    } else if (text.startsWith('//', at)) {
      const newline = text.indexOf('\n', at + 2);
      if (newline < 0) return text.length;
      at = newline + 1;
    } else break;
  }
  return at;
}

// Only block-scoped declarations visible at a use can supply that value.
// Keep all possible assignments when the source does not identify a single one.
function bindingIndex(text, file, context) {
  const byName = new Map();
  const root = { start: 0, end: text.length };
  const stack = [root];
  const blockScoped = /\.[cm]?[jt]sx?$/iu.test(file);
  const tokens = /[{}]|(?<![\w$.])(?:(const|let|var)\s+)?([\p{ID_Start}_$][\p{ID_Continue}$]*)(?:[ \t]*:[ \t]*(?:string|str|String|number))?\s*=(?!=|>)/gu;
  for (const match of text.matchAll(tokens)) {
    if (!context.isCode(match.index)) continue;
    if (match[0] === '{') stack.push({ start: match.index + 1, end: text.length });
    else if (match[0] === '}') {
      if (stack.length > 1) stack.pop().end = match.index;
    } else {
      const name = match[2];
      if (!byName.has(name)) byName.set(name, []);
      const scope = blockScoped && (match[1] === 'const' || match[1] === 'let') ? stack.at(-1) : root;
      byName.get(name).push({ at: match.index + match[0].length, scope });
    }
  }
  return byName;
}

// Read only the pieces that supply this URL parameter. A following parameter,
// fragment, or method call belongs to the surrounding code.
export function queryValues(text, file, recognizes, remember, unknown) {
  const queries = [...text.matchAll(parameter)].filter(match => recognizes(match[1]));
  if (!queries.length) return;
  const handled = new Set();
  const context = settingContext(text, file);
  const literals = context.strings.values();
  let interval = literals.next().value;
  const uses = [];
  const groups = [];

  function segment(start, end, template, parts, component = false) {
    let from = start;
    for (let i = start; i < end; i++) {
      if (text[i] === '\\') { i++; continue; }
      if (!component && (text[i] === '&' || text[i] === '#')) {
        parts.push(text.slice(from, i));
        return false;
      }
      if (template && text.startsWith('${', i)) {
        parts.push(text.slice(from, i));
        const close = skipSpace(text, expression(i + 2, parts, component));
        if (text[close] !== '}') return false;
        from = close + 1;
        i = close;
      }
    }
    parts.push(text.slice(from, end));
    return true;
  }

  function expression(start, parts, component = false) {
    let at = skipSpace(text, start);
    while (at < text.length) {
      number.lastIndex = at;
      const numeric = number.exec(text);
      if (quote(text[at])) {
        const literal = quotedLiteral(text, at);
        if (!segment(literal.content, literal.end, text[at] === '`', parts, component)) return literal.next;
        at = literal.next;
      } else if (text[at] === '(') {
        at = skipSpace(text, expression(at + 1, parts, component));
        if (text[at] !== ')') return at;
        at++;
      } else if (numeric) {
        parts.push(numeric[0]);
        at += numeric[0].length;
      } else {
        word.lastIndex = at;
        const match = word.exec(text);
        if (!match) break;
        at = word.lastIndex;
        const next = skipSpace(text, at);
        if (/^(?:encodeURIComponent|encodeURI)$/u.test(match[0]) && text[next] === '(') {
          at = skipSpace(text, expression(next + 1, parts, true));
          if (text[at] !== ')') return at;
          at++;
        } else {
          // A property or function names a runtime lookup, not a local literal.
          if ('.[('.includes(text[next] ?? '\0') || text.startsWith('?.', next)) return at;
          const use = { name: match[0], at: match.index, definitions: [] };
          parts.push(use);
          uses.push(use);
        }
      }
      const next = skipSpace(text, at);
      if (text[next] !== '+' || text[next + 1] === '+') break;
      at = skipSpace(text, next + 1);
    }
    return at;
  }

  for (const match of queries) {
    const start = match.index + match[0].length;
    while (interval && interval.end < start) interval = literals.next().value;
    const parts = [];
    groups.push(parts);
    if (interval && interval.start < start && start <= interval.end) {
      handled.add(match.index + 1);
      if (!segment(start, interval.end, text[interval.start] === '`', parts)) continue;
      const plus = skipSpace(text, interval.next);
      if (text[plus] === '+') expression(plus + 1, parts);
    } else {
      // URLs can also occur in comments and unquoted configuration values.
      if (context.isCode(match.index) && /\.(?:[cm]?[jt]sx?|py)$/iu.test(file)) continue;
      handled.add(match.index + 1);
      const tail = /^(?:\[hidden\]|[^\s'"`<>)\]}])*/u.exec(text.slice(start))[0];
      if (!segment(start, start + tail.length, true, parts)) continue;
      const stop = start + tail.length;
      const plus = skipSpace(text, stop + 1);
      if (quote(text[stop]) && text[plus] === '+') expression(plus + 1, parts);
    }
  }

  if (uses.length) {
    const assignments = bindingIndex(text, file, context);
    const parsed = new Map();
    for (const use of uses) {
      const visible = (assignments.get(use.name) ?? []).filter(({ scope }) => scope.start <= use.at && use.at < scope.end);
      const nearest = visible.reduce((start, entry) => Math.max(start, entry.scope.start), 0);
      for (const { at, scope } of visible) {
        if (scope.start < nearest) continue;
        if (!parsed.has(at)) {
          const parts = [];
          parsed.set(at, parts);
          expression(at, parts, true);
          groups.push(parts);
        }
        use.definitions.push(parsed.get(at));
      }
    }
  }

  const resolved = new Map();
  function learn(parts, visiting) {
    let joined = '';
    let complete = true;
    for (const part of parts) {
      let value = part;
      if (typeof part !== 'string') {
        const [definition] = part.definitions;
        value = undefined;
        if (part.definitions.length === 1 && !visiting.has(definition)) {
          if (!resolved.has(definition)) {
            visiting.add(definition);
            resolved.set(definition, learn(definition, visiting));
            visiting.delete(definition);
          }
          value = resolved.get(definition);
        }
      }
      if (value === undefined || (unknown && value.includes(unknown))) {
        complete = false;
        joined = '';
      } else if (value) {
        remember(value);
        if (joined.length + value.length <= text.length) {
          joined += value;
          if (joined !== value) remember(joined);
        } else {
          // Repeated aliases can expand exponentially beyond the source.
          complete = false;
          joined = '';
        }
      }
    }
    return complete ? joined : undefined;
  }
  for (const parts of groups) learn(parts, new Set());
  return handled;
}

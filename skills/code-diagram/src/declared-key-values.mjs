// The agent named this setting as a key. A literal may sit after an environment
// lookup, or several quoted pieces may supply one value. Inspect source as text
// only. Stop at the end of the expression so neighbouring settings stay readable.
export function collectExpressionLiterals(text, start, remember, leadingSchemeLength = 0) {
  let depth = 0;
  let previousEnd = start;
  let joined = '';
  let joinedSchemeLength = 0;
  for (let at = start; at < text.length; at++) {
    const ch = text[at];
    if (text.startsWith('/*', at)) {
      const end = text.indexOf('*/', at + 2);
      if (end === -1) break;
      at = end + 1;
      continue;
    }
    if (ch === '#' || text.startsWith('//', at)) {
      const newline = text.indexOf('\n', at);
      if (newline < 0 || (!depth && !/(?:\+|\|\||\?\?|\bor)\s*$/u.test(text.slice(start, at)))) break;
      at = newline;
      continue;
    }
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) {
      if (depth === 0) break;
      depth--;
    } else if (depth === 0 && (ch === ';' || ch === ',')) break;
    else if (depth === 0 && ch === '\n') {
      // A trailing operator or an explicit line continuation continues the value.
      if (!/(?:\+|\|\||\?\?|\bor|\\)\s*$/u.test(text.slice(start, at))) break;
    }
    if (!['"', "'", '`'].includes(ch)) continue;
    const delimiter = ch !== '`' && text.startsWith(ch.repeat(3), at) ? ch.repeat(3) : ch;
    const contentStart = at + delimiter.length;
    let end = contentStart;
    while (end < text.length && !text.startsWith(delimiter, end)) {
      end += text[end] === '\\' ? 2 : 1;
    }
    // A scheme belongs only to the opening literal. Every later piece is credential text.
    const schemeLength = at === start ? leadingSchemeLength : 0;
    const value = text.slice(contentStart, end);
    const between = text.slice(previousEnd, at)
      .replace(/\/\*[\s\S]*?\*\/|(?:\/\/|#)[^\n]*|\\\r?\n/gu, ' ');
    // The quoted name in an environment lookup identifies its location. The
    // next literal, for example a default argument, holds the private value.
    if (!/(?:\benv(?:iron)?\s*\[|\b(?:getenv|(?:env|environ)\.get)\s*\()\s*$/u.test(between)) {
      remember(value, schemeLength);
      if (!joined || !/^\s*(?:\+\s*)?$/u.test(between)) {
        joined = value;
        joinedSchemeLength = schemeLength;
      } else {
        joined += value;
        remember(joined, joinedSchemeLength);
      }
    } else joined = '';
    at = end + delimiter.length - 1;
    previousEnd = at + 1;
  }
}

export function collectLookupDefaults(text, keyNames, remember) {
  const dot = /(?:process\.env|import\.meta\.env)\.([\w$]+)\s*(?:\|\||\?\?)\s*/gu;
  const bracket = /(?:process\.env|import\.meta\.env|os\.environ)\[\s*(['"])([\w.-]+)\1\s*\]\s*(?:\|\||\?\?|or\b)\s*/gu;
  const call = /(?:os\.getenv|os\.environ\.get|Deno\.env\.get)\(\s*(['"])([\w.-]+)\1\s*(?:,\s*|\)\s*(?:\|\||\?\?|or\b)\s*)/gu;
  for (const regex of [dot, bracket, call]) {
    for (const match of text.matchAll(regex)) {
      if (keyNames.has(match.at(-1))) collectExpressionLiterals(text, match.index + match[0].length, remember);
    }
  }
}

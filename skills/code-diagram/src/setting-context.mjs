// The assignment and lookup scanners need to distinguish code from examples
// inside comments and strings. A quoted property name is still code.
export function quotedLiteral(text, start, yaml) {
  const quote = text[start];
  const triple = !yaml && quote !== '`' && text.startsWith(quote.repeat(3), start);
  const delimiter = triple ? quote.repeat(3) : quote;
  const content = start + delimiter.length;
  let end = content;
  while (end < text.length) {
    if (yaml && quote === "'" && text.startsWith("''", end)) {
      end += 2;
      continue;
    }
    if (text.startsWith(delimiter, end)) break;
    end += text[end] === '\\' ? 2 : 1;
  }
  return { value: text.slice(content, end), content, end, next: end + delimiter.length };
}

// YAML literal and folded scalars run to the next unindented property.
export function yamlBlock(text, keyStart, valueStart) {
  const headerEnd = text.indexOf('\n', valueStart);
  const header = text.slice(valueStart, headerEnd < 0 ? text.length : headerEnd);
  if (!/^[>|][1-9+-]{0,2}[ \t]*(?:#.*)?$/u.test(header)) return;
  if (headerEnd < 0) return { lines: [], end: text.length };
  const keyLineStart = text.lastIndexOf('\n', keyStart - 1) + 1;
  const indent = text.slice(keyLineStart, keyStart).match(/^[ \t]*/u)[0].length;
  const lines = [];
  let pos = headerEnd + 1;
  while (pos < text.length) {
    const newline = text.indexOf('\n', pos);
    const line = text.slice(pos, newline < 0 ? text.length : newline);
    if (line.trim() && line.length - line.trimStart().length <= indent) break;
    lines.push(line.trimStart());
    pos = newline < 0 ? text.length : newline + 1;
  }
  return { lines, end: pos };
}

export function settingContext(text, file, observeValue) {
  const covered = new Uint8Array(text.length);
  const strings = new Map();
  const yaml = /\.ya?ml$/iu.test(file);
  const lineSettings = /\.(?:ya?ml|ini|conf|cfg|properties|toml|txt)$/iu.test(file);
  const hashComment = /\.(?:ya?ml|py|rb|pl|pm|sh|bash|zsh|fish|ini|conf|cfg|properties|toml|txt)$/iu.test(file) ||
    /(?:^|\/)(?:Makefile|Dockerfile|Rakefile)$/u.test(file);
  const tokens = /\/\*|\/\/|<!--|#|["'`]|:[ \t]*[|>]/gu;
  for (let token; (token = tokens.exec(text));) {
    const start = token.index;
    const marker = token[0];
    if (marker === '#' && !hashComment) continue;
    const isQuote = marker === '"' || marker === "'" || marker === '`';
    let next;
    if (isQuote) {
      const literal = quotedLiteral(text, start, yaml);
      strings.set(literal.content, { start, end: literal.end, next: literal.next });
      observeValue?.(literal.value);
      next = literal.next;
    } else if (marker.startsWith(':')) {
      const block = yaml && yamlBlock(text, start, tokens.lastIndex - 1);
      if (!block) continue;
      for (const line of block.lines) observeValue?.(line);
      // Keep the colon available to the assignment scanner.
      covered.fill(1, start + 1, block.end);
      tokens.lastIndex = block.end;
      continue;
    } else if (marker === '/*' || marker === '<!--') {
      const closing = marker === '/*' ? '*/' : '-->';
      const end = text.indexOf(closing, tokens.lastIndex);
      next = end < 0 ? text.length : end + closing.length;
    } else {
      const end = text.indexOf('\n', tokens.lastIndex);
      next = end < 0 ? text.length : end;
    }
    covered.fill(isQuote ? 1 : 2, start, next);
    tokens.lastIndex = next;
  }
  function isAssignment(match) {
    const [assignment, name] = match;
    const index = match.index;
    const quoted = strings.get(index);
    if (covered[index] && quoted?.end !== index + name.length) return false;
    if (!quoted && !assignment.trimEnd().endsWith(':')) return true;
    // Colons also follow switch values and the first arm of a conditional.
    // A property belongs at a mapping, object, or bracket-key position.
    const start = quoted?.start ?? index;
    let before = start - 1;
    while (before >= 0 && (covered[before] === 2 || /\s/u.test(text[before]))) before--;
    if (lineSettings && /^\s*(?:-\s*)?$/u.test(text.slice(text.lastIndexOf('\n', start - 1) + 1, start))) return true;
    return before >= 0 && '{[,'.includes(text[before]);
  }
  return {
    strings,
    isCode: index => !covered[index],
    endsString: index => covered[index] === 1 && covered[index + 1] !== 1,
    isAssignment,
  };
}

import { bindHiddenEvidence } from './card-checks.mjs';
import { collectExpressionLiterals, collectLookupDefaults } from './declared-key-values.mjs';
import { authorizationSchemeLength, collectEnvironmentValues } from './environment-values.mjs';
import { maskShape, privateSpellings } from './mask-shape.mjs';
import { Refusal } from './refusal.mjs';

const marker = '[hidden]';
const insideTextLength = 16;
const credentialWord = /^(?:key|apikey|secret|token|password|passphrase|passwd|passcode|pwd|credential|credentials|authorization)$/u;

function isCredentialName(name) {
  // Match pieces of code names: apiKey, API_KEY and keyboardHint have different endings.
  const words = name.replace(/([a-z\d])([A-Z])/gu, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/gu, '$1_$2').toLowerCase().split(/[^a-z\d]+/u);
  const last = words.at(-1);
  if (credentialWord.test(last)) return true;
  if (/^(?:count|length|size|type|name|path|file|id|hint|index|enabled|expiry|ttl)$/u.test(last)) return false;
  return words.some(word => word !== 'key' && credentialWord.test(word)) ||
    (words.at(-2) === 'key' && /^(?:value|[a-z]|\d+)$/u.test(last));
}

function isLong(value) {
  return value.length >= insideTextLength && [...value].length >= insideTextLength;
}

function looksLikeEnvironmentSecret(value) {
  return isLong(value) && !/\s/u.test(value) && /\p{L}/u.test(value) &&
    /\p{N}/u.test(value) && Number.isNaN(Number(value));
}

const assignment = /(?<![\w$.-])([\w$.-]+)["']?(?:\s*\])?[ \t]*(?::[ \t]*(?:string|String|str)(?=[ \t]*=))?[ \t]*(?::=|=>|=(?!=|>)|:(?!=))[ \t]*/gu;
const keyShapes = [
  /(?:github_pat_|gh[pousr]_|glpat-|(?<![\p{L}\p{N}_])sk[-_](?:live_|test_)?|rk_(?:live|test)_|xox[baprs]-|npm_|pypi-|AIza)[A-Za-z0-9_-]{8,}/gu,
  /(?:AKIA|ASIA)[A-Z0-9]{16}/gu,
  /eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/gu,
  /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}/gu,
];

function quotedValue(text, start, yaml) {
  const quote = text[start];
  const triple = !yaml && quote !== '`' && text.startsWith(quote.repeat(3), start);
  const delimiter = triple ? quote.repeat(3) : quote;
  let end = start + delimiter.length;
  while (end < text.length) {
    if (yaml && quote === "'" && text.startsWith("''", end)) {
      end += 2;
      continue;
    }
    if (text.startsWith(delimiter, end)) break;
    end += text[end] === '\\' ? 2 : 1;
  }
  return text.slice(start + delimiter.length, end);
}

// YAML literal and folded block scalars run to the next unindented property.
function blockValue(text, keyStart, valueStart) {
  const headerEnd = text.indexOf('\n', valueStart);
  const header = text.slice(valueStart, headerEnd < 0 ? text.length : headerEnd);
  if (!/^[>|][1-9+-]{0,2}[ \t]*(?:#.*)?$/u.test(header)) return;
  if (headerEnd < 0) return [];
  const keyLineStart = text.lastIndexOf('\n', keyStart - 1) + 1;
  const indent = text.slice(keyLineStart, keyStart).match(/^[ \t]*/u)[0].length;
  const lines = [];
  let pos = headerEnd + 1;
  while (pos < text.length) {
    const newline = text.indexOf('\n', pos);
    const line = text.slice(pos, newline < 0 ? text.length : newline);
    if (line.trim() && line.length - line.trimStart().length <= indent) break;
    lines.push(line.trimStart());
    if (newline < 0) break;
    pos = newline + 1;
  }
  return lines;
}

function plainSetting(text, keyStart, start, file) {
  if (!/\.(?:ya?ml|ini|conf|cfg|properties)$/iu.test(file)) return;
  const keyLineStart = text.lastIndexOf('\n', keyStart - 1) + 1;
  const prefix = text.slice(keyLineStart, keyStart);
  if (!/^[ \t]*(?:-[ \t]+)?["']?$/u.test(prefix)) return;
  const key = text.slice(keyStart, start);
  if (key.includes('\n')) return;
  const newline = text.indexOf('\n', start);
  const value = text.slice(start, newline < 0 ? text.length : newline);
  const comment = /\.(?:ini|conf|cfg)$/iu.test(file) ? /\s+[;#]/u : /\s+#/u;
  return value.split(comment, 1)[0].trimEnd();
}

function collectNamedValues(text, remember, file, keyNames) {
  const yaml = /\.ya?ml$/iu.test(file);
  const code = /\.(?:[cm]?[jt]sx?|py|json5?)$/iu.test(file);
  const dotenv = /(?:^|\/)\.env(?:\.[^/]+)?$/u.test(file);
  if (code && keyNames.size) collectLookupDefaults(text, keyNames, remember);
  for (const match of text.matchAll(assignment)) {
    const name = match[1];
    const declared = keyNames.has(name) || keyNames.has(name.split('.').at(-1));
    if (!isCredentialName(name) && !declared) continue;
    if (match[1] === 'key' && isTagAttribute(text, match.index)) continue;
    let start = match.index + match[0].length;
    // An empty dotenv declaration ends here. Code assignments can continue on the next line.
    if (dotenv && (text[start] === '\r' || text[start] === '\n' || text[start] === '#')) {
      const rowStart = text.lastIndexOf('\n', match.index - 1) + 1;
      if (/^[ \t]*(?:export[ \t]+)?[\w.-]+[ \t]*=[ \t]*$/u.test(text.slice(rowStart, start))) continue;
    }
    while (start < text.length && /\s/u.test(text[start])) start++;
    if (['"', "'", '`'].includes(text[start])) {
      const literal = quotedValue(text, start, yaml);
      const schemeLength = authorizationSchemeLength(name, literal);
      if (code && (declared || schemeLength)) {
        collectExpressionLiterals(text, start, remember, schemeLength);
      }
      const authorization = /^(?:Basic|Bearer)[ \t]+(\S+)$/iu.exec(literal);
      const value = authorization ? authorization[1] : literal;
      const prefix = authorization ? 0 : schemeLength;
      remember(value, prefix);
      if (yaml && text[start] === "'" && literal.includes("''")) {
        remember(value.replaceAll("''", "'"), prefix);
      }
      continue;
    }
    if (declared && code) collectExpressionLiterals(text, start, remember);
    if (text[start] === '|' || text[start] === '>') {
      const lines = blockValue(text, match.index, start);
      if (lines) {
        remember(lines.join('\n'));
        if (text[start] === '>') remember(lines.join(' '));
        continue;
      }
    }
    // Keep common header schemes readable and protect the credential after them.
    const scheme = /(?:Basic|Bearer)[ \t]+/iy;
    scheme.lastIndex = start;
    if (scheme.test(text)) start = scheme.lastIndex;
    const setting = plainSetting(text, match.index, start, file);
    if (setting !== undefined) {
      remember(setting);
      continue;
    }
    const bareValue = /[^\s,\x22'\x60;{}()[\]<>&]+/uy;
    bareValue.lastIndex = start;
    const bare = bareValue.exec(text);
    if (!bare) continue;
    // An environment lookup names the secret's location. There is no value in
    // the expression to learn or replace. The actual dotenv value is learned separately.
    if (/^(?:(?:process|import\.meta)\.env|os\.environ|Deno\.env)(?:\.|$)/u.test(bare[0]) ||
        /^\$[a-z_]\w*$/iu.test(bare[0]) ||
        (bare[0] === '$' && text[bareValue.lastIndex] === '{') || text[bareValue.lastIndex] === '(') continue;
    if (/\.(?:[cm]?[jt]sx?|py)$/iu.test(file) && /^[\w$.]+$/u.test(bare[0]) && /^[a-z_$]/iu.test(bare[0])) continue;
    remember(bare[0]);
    // Prose can put a full stop directly after a pasted password. Protect the
    // word alone too, in case another card repeats it without punctuation.
    if (!file) remember(bare[0].replace(/[.!?]+$/u, ''));
  }
}

function isTagAttribute(text, index) {
  // Angle brackets in a preceding prop expression belong to the prop.
  return /<[A-Za-z][\w:.-]*\s(?:[^<>{}"'`]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*$/u.test(text.slice(0, index));
}

export async function createRedactor(projectFolder, list) {
  // A Keys page identifies settings that are private even under an ordinary
  // name. Learn their values across the same source set as recognized secrets.
  const keyNames = new Set();
  if (Array.isArray(list?.pages?.keys)) {
    for (const row of list.pages.keys) {
      if (typeof row?.key?.title === 'string') keyNames.add(row.key.title);
    }
  }
  const literals = new Map();
  const shapes = new Set();
  let matchRules;
  const observedFiles = new Set();
  function remember(raw, prefix = 0) {
    if (raw.length <= prefix) return;
    if (prefix) remember(raw.slice(prefix));
    matchRules = undefined;
    // Learn both the spelling on disk and its unescaped form. Keep each line of a
    // multiline literal so a card starting in its middle still hides that line.
    const decoded = raw.replace(/\\(["'\\`])/gu, '$1');
    for (const value of [raw, decoded]) {
      recordLiteral(value, prefix);
      let linePrefix = prefix;
      for (const line of value.split(/\r\n|\r|\n/u)) {
        if (line !== value && line.length > linePrefix) recordLiteral(line, linePrefix);
        linePrefix = 0;
      }
    }
  }

  function recordLiteral(value, prefix) {
    // Match the original value at its original boundary. Reveal the scheme only
    // when the same text was never also learned as a standalone credential.
    const previous = literals.get(value);
    if (!previous || prefix < previous.prefix) literals.set(value, { anywhere: isLong(value), prefix });
  }

  function learnKeyShapes(text) {
    for (const pattern of keyShapes) {
      for (const match of text.matchAll(pattern)) {
        shapes.add(match[0]);
        matchRules = undefined;
      }
    }
  }

  function matchingValues() {
    if (matchRules) return matchRules;
    matchRules = new Map(literals);
    for (const shape of shapes) {
      // The assignment supplies the exact value. A shape matched in prose can
      // swallow a second copy of that value or ordinary text immediately after it.
      let knownPrefix = false;
      for (const [value, rule] of literals) {
        if (rule.anywhere && shape.startsWith(value)) {
          knownPrefix = true;
          break;
        }
      }
      if (!knownPrefix) matchRules.set(shape, { anywhere: isLong(shape), prefix: 0 });
    }
    return matchRules;
  }

  function learn(text, file) {
    collectNamedValues(text, remember, file, keyNames);
    learnKeyShapes(text);
    for (const match of text.matchAll(/-----BEGIN [^-]*PRIVATE KEY-----([\s\S]*?)-----END [^-]*PRIVATE KEY-----/gu)) {
      remember(match[1]);
    }
  }

  function observe(text, file = '') {
    learn(text, file);
    if (file) observedFiles.add(file);
  }

  const environments = await collectEnvironmentValues(projectFolder, (name, value) => {
    if (isCredentialName(name) || keyNames.has(name)) {
      const header = /^(?:Basic|Bearer)[ \t]+(\S+)$/iu.exec(value);
      if (header) remember(header[1]);
      else remember(value, authorizationSchemeLength(name, value));
    } else if (looksLikeEnvironmentSecret(value)) remember(value);
  });
  const fields = [list?.project, list?.part?.name];
  for (const cards of [list?.part?.cards, list?.overview?.cards]) {
    if (!Array.isArray(cards)) continue;
    for (const card of cards) {
      fields.push(card?.title, card?.description);
      if (typeof card?.file === 'string') learnKeyShapes(card.file);
    }
  }
  for (const field of fields) if (typeof field === 'string') learn(field, '');

  // The drawing records mask positions and broad size/character classes, never the values.
  const maskRows = new Map();
  let previousRules;
  let relatedShapes;
  function shapesForHiddenText(raw) {
    const rules = matchingValues();
    if (previousRules !== rules) {
      previousRules = rules;
      relatedShapes = new Map();
      for (const [value, { prefix }] of rules) {
        const spellings = privateSpellings(value.slice(prefix));
        const shapes = Array.from(spellings, maskShape);
        for (const spelling of spellings) {
          if (!relatedShapes.has(spelling)) relatedShapes.set(spelling, new Map());
          const group = relatedShapes.get(spelling);
          for (const shape of shapes) group.set(JSON.stringify(shape), shape);
        }
      }
    }
    return relatedShapes.get(raw)?.values() ?? Array.from(privateSpellings(raw), maskShape);
  }
  function hideText(text, declarationRange, positions, portable, onRange) {
    // Union the spans before replacing. A shorter value can overlap a longer
    // one, and searching the replacement itself could expose a length or loop.
    const spans = declarationRange ? [declarationRange] : [];
    for (const [value, { anywhere, prefix }] of matchingValues()) {
      for (let at = text.indexOf(value); at !== -1; at = text.indexOf(value, at + 1)) {
        const end = at + value.length;
        if (anywhere || isWholeValue(text, at, end)) spans.push([at + prefix, end]);
      }
    }
    if (!spans.length) return text;
    spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let safe = '';
    let end = 0;
    let start;
    // Keep shapes for the individual hidden values as well as the merged
    // spans. An overlapping shorter value can reappear on its own later.
    if (portable) {
      const risks = new Map();
      for (const [from, to] of spans) {
        const raw = text.slice(from, to);
        for (const shape of shapesForHiddenText(raw)) risks.set(JSON.stringify(shape), shape);
      }
      portable.risks = [...risks.values()];
    }
    for (const [from, to] of spans) {
      if (from >= end) {
        if (start !== undefined) {
          if (portable) portable.spans.push(maskShape(text.slice(start, end)));
          onRange?.(start, end);
        }
        start = from;
        safe += text.slice(end, from);
        positions?.push(safe.length);
        safe += marker;
      }
      end = Math.max(end, to);
    }
    if (portable) portable.spans.push(maskShape(text.slice(start, end)));
    onRange?.(start, end);
    return safe + text.slice(end);
  }

  function hide(text) {
    return hideText(text);
  }

  function redactProof(original, localIdentity, hiddenWords = [], onRange) {
    const { file, startLine, endLine, lines: source } = original;
    const env = environments.get(file);
    const lines = source.map((line, index) => {
      const row = startLine - 1 + index;
      if (env && env.lines[row] !== line) throw new Refusal('1. An environment file changed during the drawing. Run the tool again.');
      const positions = [];
      const portable = localIdentity ? { spans: [] } : undefined;
      const safe = hideText(line, env?.valueRanges[row], positions, portable,
        onRange && ((first, last) => onRange(row, first, last)));
      if (positions.length) {
        if (!maskRows.has(file)) maskRows.set(file, new Map());
        maskRows.get(file).set(row + 1, { positions, ...portable });
      }
      return safe;
    });
    const safe = { file, startLine, endLine, lines, hiddenLines: lines.some((line, index) => line !== source[index]) };
    return bindHiddenEvidence(safe, original, localIdentity, hiddenWords);
  }

  function redactPart({ project, part, localIdentity }) {
    // A cropped range can start in the middle of a tag or a string. Use the
    // full-file context whenever the reader already supplied it.
    for (const card of part.cards) {
      if (part.overview && card.status === 'missing') continue;
      if (!observedFiles.has(card.file)) learn(card.lines.join('\n'), card.file);
    }
    const cards = part.cards.map(card => {
      // A missing card and all first-page headings are fixed tool text.
      if (part.overview && card.status === 'missing') return card;
      const title = part.overview ? card.title : hide(card.title);
      const description = hide(card.description);
      const hiddenWords = title !== card.title || description !== card.description
        ? [card.title, card.description] : [];
      const safe = redactProof(card, localIdentity, hiddenWords);
      return Object.assign(safe, { title, description }, part.overview ? { status: card.status } : {});
    });
    return { project: hide(project), part: { ...part, name: part.overview ? part.name : hide(part.name), cards } };
  }

  function unsafeDisplayPath(file) {
    for (const [value, { anywhere }] of matchingValues()) {
      if (anywhere && file.includes(value)) return true;
    }
    return keyShapes.some(shape => file.search(shape) !== -1);
  }

  return { observe, remember, hide, unsafeDisplayPath, redactPart, redactProof, maskRows };
}

function isWholeValue(text, start, end) {
  // Include a full Unicode neighbour plus a possible decimal point.
  const before = text.slice(Math.max(0, start - 3), start);
  const after = text.slice(end, end + 3);
  if (/\p{Nd}\.$/u.test(before) && /^\p{Nd}/u.test(text.slice(start, start + 2))) return false;
  if (/^\.\p{Nd}/u.test(after) && /\p{Nd}$/u.test(text.slice(Math.max(0, end - 2), end))) return false;
  const wordStart = /^[\p{L}\p{M}\p{N}\p{Pc}]/u;
  return !wordStart.test([...before].at(-1) ?? '') && !wordStart.test(after);
}

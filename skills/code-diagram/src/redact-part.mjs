import { bindHiddenEvidence } from './card-checks.mjs';
import { collectExpressionLiterals, collectLookupDefaults } from './declared-key-values.mjs';
import { authorizationSchemeLength, collectEnvironmentAssignments, collectEnvironmentValues } from './environment-values.mjs';
import { trackPrivateNames } from './key-names.mjs';
import { maskShape, privateSpellings } from './mask-shape.mjs';
import { queryValues } from './query-values.mjs';
import { Refusal } from './refusal.mjs';
import { quotedLiteral, settingContext, yamlBlock } from './setting-context.mjs';
import { labelKey } from './word-origins.mjs';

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

export function collectQueryValues(text, file, remember, unknown) {
  return queryValues(text, file, isCredentialName, remember, unknown);
}

function looksLikeEnvironmentSecret(value) {
  return isLong(value) && !/\s/u.test(value) && /\p{L}/u.test(value) &&
    /\p{N}/u.test(value) && Number.isNaN(Number(value));
}

const assignmentTail = String.raw`["']?(?:\s*\])?[ \t]*(?::[ \t]*(?:string|String|str)(?=[ \t]*=))?[ \t]*(?::=|=>|=(?!=|>)|:(?!=))[ \t]*`;
const assignment = new RegExp(String.raw`(?<![\w$.-])([\w$.-]+)` + assignmentTail, 'gu');
const privateAssignment = new RegExp(String.raw`(?<![\p{L}\p{N}\p{M}_$.-])([\p{L}\p{N}\p{M}_$.-]+)` + assignmentTail, 'gu');
const dotenvFile = /(?:^|\/)\.env(?:\.[^/]+)?$/u;
const keyShapes = [
  /(?:github_pat_|gh[pousr]_|glpat-|(?<![\p{L}\p{N}_])sk[-_](?:live_|test_)?|rk_(?:live|test)_|xox[baprs]-|npm_|pypi-|AIza)[A-Za-z0-9_-]{8,}/gu,
  /(?:AKIA|ASIA)[A-Z0-9]{16}/gu,
  /eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/gu,
  /(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}/gu,
];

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

function collectNamedValues(text, remember, file, keyNames, evidence, onlyDeclared = false, queries) {
  const yaml = /\.ya?ml$/iu.test(file);
  const code = /\.(?:[cm]?[jt]sx?|py|json5?)$/iu.test(file);
  const dotenv = dotenvFile.test(file);
  const context = evidence && settingContext(text, file, evidence.value);
  let quotes = context;
  if ((code || context) && keyNames.size) {
    const observeLookup = context && ((name, index) => {
      if (!context.isCode(index)) return false;
      evidence.name(name);
      return true;
    });
    collectLookupDefaults(text, keyNames, remember, observeLookup);
  }
  for (const match of text.matchAll(context ? privateAssignment : assignment)) {
    const name = match[1];
    if (context && !context.isAssignment(match)) continue;
    if (name === 'key' && isTagAttribute(text, match.index)) continue;
    evidence?.name(name);
    const declared = keyNames.has(name) || keyNames.has(name.split('.').at(-1));
    // The query scanner owns this assignment, including where its value ends.
    if (queries?.has(match.index)) continue;
    let start = match.index + match[0].length;
    if (!declared && (onlyDeclared || !isCredentialName(name))) {
      if (evidence) evidence.value(plainSetting(text, match.index, start, file));
      continue;
    }
    // An empty dotenv declaration ends here. Code assignments can continue on the next line.
    if (dotenv && (text[start] === '\r' || text[start] === '\n' || text[start] === '#')) {
      const rowStart = text.lastIndexOf('\n', match.index - 1) + 1;
      if (/^[ \t]*(?:export[ \t]+)?[\w.-]+[ \t]*=[ \t]*$/u.test(text.slice(rowStart, start))) continue;
    }
    while (start < text.length && /\s/u.test(text[start])) start++;
    if (['"', "'", '`'].includes(text[start])) {
      // The Keys page may name an otherwise ordinary setting. Its empty URL
      // slot also ends at the closing quote.
      if (code && /[?&]/u.test(text[match.index - 1] ?? '') && text[start - 1] === '=') {
        quotes ??= settingContext(text, file);
        if (quotes.endsString(start)) continue;
      }
      const { value: literal } = quotedLiteral(text, start, yaml);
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
      const lines = yamlBlock(text, match.index, start)?.lines;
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
  // The first read and the Keys page can both identify private settings.
  // Learn their values across the same source set as recognized secrets.
  const privateNames = list?.privateNames ?? [];
  const evidence = privateNames.length ? trackPrivateNames(privateNames) : undefined;
  const earlyNames = new Set(privateNames);
  // The Keys page names are what a drawing without privateNames already uses.
  const pageKeyNames = new Set();
  if (Array.isArray(list?.pages?.keys)) {
    for (const row of list.pages.keys) {
      if (typeof row?.key?.title === 'string') pageKeyNames.add(row.key.title);
    }
  }
  const keyNames = new Set([...earlyNames, ...pageKeyNames]);
  const literals = new Map();
  const nonQueryLiterals = new Map();
  const queryLiterals = new Set();
  // Values learned only because of privateNames are extra. They add masks but
  // never stand in for a broader rule the drawing without the list would use.
  let learningExtra = false;
  function asExtra(learnValues) {
    const before = learningExtra;
    learningExtra = true;
    try {
      learnValues();
    } finally {
      learningExtra = before;
    }
  }
  const shapes = new Set();
  const rulesBySource = new Map();
  const observedFiles = new Set();
  function remember(raw, prefix = 0, fromQuery = false) {
    if (raw.length <= prefix) return;
    if (prefix) remember(raw.slice(prefix), 0, fromQuery);
    rulesBySource.clear();
    // Learn both the spelling on disk and its unescaped form. Keep each line of a
    // multiline literal so a card starting in its middle still hides that line.
    const decoded = raw.replace(/\\(["'\\`])/gu, '$1');
    for (const value of [raw, decoded]) {
      recordLiteral(value, prefix, fromQuery);
      let linePrefix = prefix;
      for (const line of value.split(/\r\n|\r|\n/u)) {
        if (line !== value && line.length > linePrefix) recordLiteral(line, linePrefix, fromQuery);
        linePrefix = 0;
      }
    }
  }

  function recordLiteral(value, prefix, fromQuery) {
    if (fromQuery) queryLiterals.add(value);
    else keepRule(nonQueryLiterals, value, prefix);
    keepRule(literals, value, prefix);
  }

  function keepRule(table, value, prefix) {
    // Match the original value at its original boundary. Reveal the scheme only
    // when the same text was never also learned as a standalone credential.
    const previous = table.get(value);
    const extra = learningExtra && (!previous || previous.extra);
    if (!previous || prefix < previous.prefix) table.set(value, { anywhere: isLong(value), prefix, extra });
    else if (previous.extra && !extra) previous.extra = false;
  }

  function learnKeyShapes(text) {
    for (const pattern of keyShapes) {
      for (const match of text.matchAll(pattern)) {
        shapes.add(match[0]);
        rulesBySource.clear();
      }
    }
  }

  function matchingValues(source = literals) {
    if (rulesBySource.has(source)) return rulesBySource.get(source);
    const matchRules = new Map(source);
    for (const shape of shapes) {
      // The assignment supplies the exact value. A shape matched in prose can
      // swallow a second copy of that value or ordinary text immediately after it.
      let knownPrefix = false;
      for (const [value, rule] of source) {
        if (rule.anywhere && !rule.extra && shape.startsWith(value)) {
          knownPrefix = true;
          break;
        }
      }
      if (!knownPrefix) matchRules.set(shape, { anywhere: isLong(shape), prefix: 0 });
    }
    rulesBySource.set(source, matchRules);
    return matchRules;
  }

  // What a drawing without privateNames protects. The list may only add to it.
  function learnRecognized(text, file) {
    const queries = collectQueryValues(text, file, value => remember(value, 0, true));
    collectNamedValues(text, remember, file, pageKeyNames, undefined, false, queries);
    learnKeyShapes(text);
    for (const match of text.matchAll(/-----BEGIN [^-]*PRIVATE KEY-----([\s\S]*?)-----END [^-]*PRIVATE KEY-----/gu)) {
      remember(match[1]);
    }
  }

  // Code context is the proof that a listed name is a real setting. It never
  // narrows the recognized credentials learned above, including those in comments.
  function learn(text, file) {
    learnRecognized(text, file);
    if (evidence && file) asExtra(() => collectNamedValues(text, remember, file, keyNames, evidence));
  }

  function observe(text, file = '') {
    if (evidence && dotenvFile.test(file)) {
      if (!environments.has(file)) {
        environments.set(file, collectEnvironmentAssignments(text.split('\n'), learnEnvironment));
      }
      learnRecognized(text, file);
    } else learn(text, file);
    if (file) observedFiles.add(file);
  }

  function learnEnvironment(name, value, onlyEarly = false) {
    evidence?.name(name);
    evidence?.value(value);
    const names = onlyEarly ? earlyNames : keyNames;
    const declared = names.has(name) || (evidence && names.has(name.split('.').at(-1)));
    const ordinary = !onlyEarly && (pageKeyNames.has(name) || isCredentialName(name));
    if (declared || ordinary) {
      const keep = () => {
        const header = /^(?:Basic|Bearer)[ \t]+(\S+)$/iu.exec(value);
        if (header) remember(header[1]);
        else remember(value, authorizationSchemeLength(name, value));
      };
      if (ordinary) keep();
      else asExtra(keep);
    } else if (!onlyEarly && looksLikeEnvironmentSecret(value)) remember(value);
  }
  const environments = await collectEnvironmentValues(projectFolder, learnEnvironment);
  function observeSettings(text, file) {
    if (dotenvFile.test(file)) {
      if (!environments.has(file)) {
        collectEnvironmentAssignments(text.split('\n'), (name, value) => learnEnvironment(name, value, true));
      }
    } else asExtra(() => collectNamedValues(text, remember, file, earlyNames, evidence, true));
  }
  for (const name of privateNames) learnKeyShapes(name);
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
  let relatedSpellings;
  function shapesForHiddenText(raw) {
    const rules = matchingValues();
    if (previousRules !== rules) {
      previousRules = rules;
      relatedShapes = new Map();
      relatedSpellings = new Set();
      for (const [value, { prefix }] of rules) {
        const spellings = privateSpellings(value.slice(prefix));
        const shapes = Array.from(spellings, maskShape);
        for (const spelling of spellings) {
          if (spellings.size > 1) relatedSpellings.add(spelling);
          if (!relatedShapes.has(spelling)) relatedShapes.set(spelling, new Map());
          const group = relatedShapes.get(spelling);
          for (const shape of shapes) group.set(JSON.stringify(shape), shape);
        }
      }
    }
    return relatedShapes.get(raw)?.values() ?? Array.from(privateSpellings(raw), maskShape);
  }
  function hideText(text, rules, declarationRange, positions, portable, onRange) {
    // Union the spans before replacing. A shorter value can overlap a longer
    // one, and searching the replacement itself could expose a length or loop.
    const spans = declarationRange ? [declarationRange] : [];
    for (const [value, { anywhere, prefix }] of rules) {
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
      // Only this spelling needs protecting when every rule covered exactly
      // one identical interval and none supplied extra decoded or split forms.
      const [first, last] = spans[0];
      const literal = text.slice(first, last);
      if (spans.every(([from, to]) => from === first && to === last) &&
          !relatedSpellings.has(literal) && privateSpellings(literal).size === 1) portable.singleLiteral = true;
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
    return hideText(text, matchingValues());
  }

  // Two labels can have identical visible words when one contains a literal
  // "[hidden]" and the other contains a replacement. A position is definitely
  // tool-written only if every use of those public words agrees on it.
  const labelMasks = new Map();
  function hideLabel(text) {
    const positions = [];
    const safe = hideText(text, matchingValues(), undefined, positions);
    if (safe.includes(marker)) {
      const key = labelKey(safe);
      const prior = labelMasks.get(key);
      labelMasks.set(key, prior ? prior.filter(at => positions.includes(at)) : positions);
    }
    return safe;
  }

  // Rules independently learned from settings, key shapes or earlier masks
  // still guard the entire published HTML, even if a URL uses the same value.
  function containsNonQueryValue(text) {
    return hideText(text, matchingValues(nonQueryLiterals)) !== text;
  }

  function containsQueryValue(text) {
    for (const value of queryLiterals) {
      for (let at = text.indexOf(value); at !== -1; at = text.indexOf(value, at + 1)) {
        if (isLong(value) || isWholeValue(text, at, at + value.length)) return true;
      }
    }
    return false;
  }

  // One source row masked as a panel would show it, without recording a mask.
  function redactLine(file, row, line) {
    return hideText(line, matchingValues(), environments.get(file)?.valueRanges[row - 1]);
  }

  function redactProof(original, localIdentity, hiddenWords = [], onRange) {
    const { file, startLine, endLine, lines: source } = original;
    const env = environments.get(file);
    const lines = source.map((line, index) => {
      const row = startLine - 1 + index;
      if (env && env.lines[row] !== line) throw new Refusal('1. An environment file changed during the drawing. Run the tool again.');
      const positions = [];
      const portable = localIdentity ? { spans: [] } : undefined;
      const safe = hideText(line, matchingValues(), env?.valueRanges[row], positions, portable,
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
      const title = part.overview ? card.title : hideLabel(card.title);
      const description = hideLabel(card.description);
      const hiddenWords = title !== card.title || description !== card.description
        ? [card.title, card.description] : [];
      const safe = redactProof(card, localIdentity, hiddenWords);
      return Object.assign(safe, { title, description }, part.overview ? { status: card.status } : {});
    });
    return { project: hideLabel(project), part: { ...part, name: part.overview ? part.name : hideLabel(part.name), cards } };
  }

  function unsafeDisplayPath(file) {
    for (const [value, { anywhere }] of matchingValues()) {
      if (anywhere && file.includes(value)) return true;
    }
    return keyShapes.some(shape => file.search(shape) !== -1);
  }

  return { observe, observeSettings, remember, hide, hideLabel, labelMasks, containsQueryValue, containsNonQueryValue,
    get hasQueryValues() { return queryLiterals.size > 0; },
    redactLine, unsafeDisplayPath, redactPart, redactProof, maskRows,
    validatePrivateNames: () => evidence?.validate(hide) };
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

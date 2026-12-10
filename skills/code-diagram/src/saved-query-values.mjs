// Old drawings can show a query value that has since disappeared from the project.
// Inspect their own saved source. Keep old rows and later marked rows on separate
// timelines so a historical declaration can be resolved in the file it came from.
import { collectQueryValues } from './redact-part.mjs';
import { hideSourceRow, legacyMarkedRowMasks, markedRowMasks, sourceMaskParts, storedRowMasks } from './source-mask-words.mjs';

// The comparison record mixes project evidence with generated identifiers,
// fingerprints, line numbers and counts. Only the fields below carry words.
export function* recordProjectWords(record, boxes, arrows, customPart) {
  yield* record.keys;
  yield* record.privateNames ?? [];
  if (customPart) {
    for (const [name] of record.pages) yield name;
  }
  for (const [file] of record.masks ?? []) yield file;
  for (const { file } of [...boxes, ...arrows]) yield file;
  for (const { from, to, ends } of arrows) {
    yield from;
    yield to;
    // Only extra board cards take their endpoint IDs from the project.
    for (const ref of ends) if (ref.startsWith('board.')) yield ref;
  }
  // Saved board places: [generated role, owner title, owner anchors].
  // Each anchor is [title, file, first line, last line].
  for (const role of Object.values(record.roles ?? {})) {
    if (!Array.isArray(role)) continue;
    if (typeof role[1] === 'string') yield role[1];
    if (!Array.isArray(role[2])) continue;
    for (const anchor of role[2]) {
      if (!Array.isArray(anchor)) continue;
      if (typeof anchor[0] === 'string') yield anchor[0];
      if (typeof anchor[1] === 'string') yield anchor[1];
    }
  }
}

function fileRows(files, file) {
  if (!files.has(file)) files.set(file, new Map());
  return files.get(file);
}

function collectFiles(files, values, unknown) {
  for (const [file, rows] of files) {
    const lines = [];
    let previous;
    for (const [number, versions] of [...rows].sort(([left], [right]) => left - right)) {
      // A gap is uncited source. Never join literals on its two sides.
      if (number !== previous + 1 && lines.length) lines.push(';');
      lines.push(...versions);
      previous = number;
    }
    // Earlier releases could mask the joining operator in '?token=' + 'value'
    // while still printing the value. Restore that operator for inspection only.
    const missing = '(?:' + unknown + '|' + /\[hidden\]/u.source + ')';
    const joiningOperator = new RegExp(/([?&][\w.-]+=["'`])/u.source + missing + /(?=["'`\w$])/u.source, 'gu');
    const source = lines.join('\n').replace(joiningOperator, '$1 + ');
    collectQueryValues(source, file, value => values.add(value), unknown);
  }
}

export function savedQueryEvidence(boxes, marked, decode, record) {
  // Choose a character sequence absent from every original letter. Only a
  // proven tool marker can become this placeholder during URL inspection.
  let unknown = '\uE000';
  while (marked?.includes(unknown) || boxes.some(box => box.was.some(line => line.includes(unknown)))) unknown += unknown;
  const positions = storedRowMasks(record);
  const sourceWords = new Set();
  function inspect(row, at) {
    const segments = sourceMaskParts(row, at);
    for (const segment of segments) if (segment) sourceWords.add(segment);
    return segments.join(unknown);
  }
  function hideSavedRow(box, n, line, redactor) {
    return hideSourceRow(line, positions(box, n), redactor);
  }
  const files = new Map();
  for (const box of boxes) {
    const { file, startLine, was } = box;
    const rows = fileRows(files, file);
    for (const [i, line] of was.entries()) {
      const number = startLine + i;
      const source = inspect(line, positions(box, number));
      if (!rows.has(number)) rows.set(number, new Set());
      rows.get(number).add(source);
    }
  }
  const values = new Set();
  collectFiles(files, values, unknown);
  if (!marked) return { values, sourceWords, hideSavedRow };
  const markedMasks = markedRowMasks(marked);
  // The whole changed range is not always in its excerpt. The before/now
  // pairs carry individual current lines, including ones outside that range.
  const current = new Map();
  for (const [, id, panel] of marked.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)) {
    const file = decode(panel.match(/<p class="file">([^<]*)<\/p>/u)[1]);
    const changes = fileRows(current, file);
    const afterPositions = markedMasks ? new Map(markedMasks[id] ?? []) : legacyMarkedRowMasks(panel, decode);
    const pairs = /<p class="file">Line (\d+)<\/p><pre[^>]*><span class="source-line"><span class="line-number">was<\/span><code>[^<]*<\/code><\/span>\s*<span class="source-line now-line[^"]*"><span class="line-number">now<\/span><code>([^<]*)<\/code>/gu;
    const numbered = /<span class="source-line now-line[^"]*"><span class="line-number">(\d+)<\/span><code>([^<]*)<\/code>/gu;
    for (const pattern of [pairs, numbered]) {
      for (const [, line, source] of panel.matchAll(pattern)) {
        const number = Number(line);
        if (!changes.has(number)) changes.set(number, new Set());
        const lineText = decode(source);
        changes.get(number).add(inspect(lineText, afterPositions.get(number)));
      }
    }
  }
  for (const [file, changed] of current) {
    if (!changed.size) continue;
    const timeline = new Map(files.get(file));
    for (const [number, lines] of changed) timeline.set(number, lines);
    collectFiles(new Map([[file, timeline]]), values, unknown);
  }
  return { values, sourceWords, hideSavedRow };
}

// A project may itself print "[hidden]". Only recorded character offsets identify
// the drawing's own substitutions. A literal occurrence keeps all its letters.
const marker = '[hidden]';

export function sourceMaskParts(row, positions = []) {
  const parts = [];
  let start = 0;
  for (const at of positions) {
    if (!Number.isSafeInteger(at) || at < start || !row.startsWith(marker, at)) return [row];
    parts.push(row.slice(start, at));
    start = at + marker.length;
  }
  parts.push(row.slice(start));
  return parts;
}

export function hideSourceRow(row, positions, redactor) {
  // Settings and known key shapes keep their older whole-row protection,
  // including any match spanning a placeholder.
  if (!positions?.length || redactor.containsNonQueryValue(row)) return redactor.hide(row);
  return sourceMaskParts(row, positions).map(redactor.hide).join(marker);
}

export function storedRowMasks(record) {
  const files = new Map((record.masks ?? []).map(([file, rows]) => [file, new Map(rows)]));
  const checked = new Map(Object.entries(record.recheckedMasks ?? {}).map(([n, rows]) => [Number(n), new Map(rows)]));
  return (box, row) => (checked.get(box.number) ?? files.get(box.file))?.get(row)?.positions;
}

const markedMasks = /<template id="marked-source-masks">([^<]*)<\/template>/u;

export function markedRowMasks(html) {
  const entry = html.match(markedMasks);
  return entry && JSON.parse(entry[1]);
}

export function writeMarkedRowMasks(html, changes) {
  const byBox = Object.fromEntries(changes.filter(box => box.nowMaskPositions?.length)
    .map(box => [box.number, box.nowMaskPositions]));
  if (!Object.keys(byBox).length) return html;
  // An older reader already removes this section when restoring the original.
  // The marked seal protects both the rows and this purely numeric companion.
  return html.replace('<section class="comparison-guidance">', section =>
    section + '<template id="marked-source-masks">' + JSON.stringify(byBox) + '</template>');
}

// A released mark saved a yes/no for its displayed excerpt. With exactly one
// occurrence there, a yes identifies it. Two occurrences cannot be assigned.
export function legacyMarkedRowMasks(panel, decode) {
  const excerpt = panel.match(/<h3>The real lines, as they are now<\/h3><p class="file">[^<]*\. Secret letters were hidden in these lines\.(?:<!--previously-clear-->)?<\/p>\s*<pre[^>]*>([\s\S]*?)<\/pre>/u);
  if (!excerpt) return new Map();
  const found = [];
  const rows = /<span class="line-number">(\d+)<\/span><code>([^<]*)<\/code>/gu;
  for (const [, n, encoded] of excerpt[1].matchAll(rows)) {
    for (const match of decode(encoded).matchAll(/\[hidden\]/gu)) found.push([Number(n), [match.index]]);
  }
  return new Map(found.length === 1 ? found : []);
}

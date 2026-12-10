import { createHash } from 'node:crypto';
import { privateFingerprint } from './hidden-evidence.mjs';
import { sealDrawing } from './drawing-integrity.mjs';

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// An old reader starts its boundary guard just after the visible excerpt.
// Cover the rest of the body and the original boundary in one guard for it.
export function excerptGuard(end, visible, raw, identity) {
  const guard = { ...end, count: visible.length - 1, tail: fingerprint(visible) };
  delete guard.tailLetters;
  if (raw.some((line, i) => line !== visible[i])) guard.tailLetters = identity ? privateFingerprint(identity, raw) : null;
  return guard;
}

// Only recover matching masked lines in memory for the normal range locator.
// A missing fingerprint is distinct from every possible line of source.
export function matchTail(source, rows) {
  if (!source) return rows.map(() => null);
  source.byFingerprint ??= new Map([...source.occurrences.keys()].map(line => [fingerprint(line), line]));
  return rows.map(hash => source.byFingerprint.get(hash) ?? null);
}

// Reissue the original hashes without reading a changed neighbour as the
// historical truth. If the original boundary can no longer be reconstructed,
// a released reader must ask for a redraw. A current reader still has the
// full original guard and each original body fingerprint.
export function migrateTail({ tail, end, letters, box, location, source, raw, identity, exact }) {
  const excerpt = { unseen: { rows: tail.map(fingerprint), end, letters } };
  if (!end) return excerpt;
  const unknownGuard = { ...end, count: end.count + tail.length, tail: fingerprint('old boundary unavailable') };
  excerpt.guard = unknownGuard;
  if (!source) return excerpt;
  const start = location.start;
  const after = start + box.was.length;
  const boundary = rows => [...rows.slice(after, after + end.count), rows[after + end.count] ?? null];
  const neighbours = boundary(source.lines);
  if (fingerprint(neighbours) !== end.tail) return excerpt;
  const rawEnd = boundary(raw);
  const opening = raw.slice(start, start + box.visibleLineCount);
  const rawTail = raw.slice(start + box.visibleLineCount, after);
  excerpt.guard = excerptGuard(end, [...tail, ...neighbours], [...rawTail, ...rawEnd], identity);
  // An old letter hash covers the complete function, so the prefix and tail
  // may only inherit separate hashes when all the old letters are proven.
  const proven = exact && identity && privateFingerprint(identity, raw.slice(start, after)) === letters;
  if (letters !== undefined && !proven) excerpt.guard.tailLetters = null;
  if (end.tailLetters !== undefined && (!identity || privateFingerprint(identity, rawEnd) !== end.tailLetters)) {
    excerpt.guard.tailLetters = null;
  }
  if (letters !== undefined && box.was.slice(0, box.visibleLineCount).some((row, i) => row !== opening[i])) {
    excerpt.openingLetters = proven ? privateFingerprint(identity, opening) : null;
  }
  return excerpt;
}

// Older diagrams carried the words themselves. Convert their record on output,
// after all four original seals and any existing reader marks were checked.
export function forgetTailWords(html, excerpts) {
  if (!excerpts.size) return html;
  const updated = html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
    const record = JSON.parse(json.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
    record.unseen ??= {};
    for (const [n, excerpt] of excerpts) {
      record.unseen[n] = excerpt.unseen;
      if (excerpt.guard) record.functions[n] = excerpt.guard;
      if (record.letters) delete record.letters[n];
      if (excerpt.openingLetters !== undefined) (record.letters ??= {})[n] = excerpt.openingLetters;
      delete record.tails[n];
    }
    return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
  });
  return sealDrawing(updated);
}

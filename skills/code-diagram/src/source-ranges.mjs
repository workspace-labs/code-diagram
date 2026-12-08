// The index contains only the already-redacted current lines of one file.
export function indexSource(lines) {
  const occurrences = new Map();
  for (const [offset, line] of lines.entries()) {
    if (!occurrences.has(line)) occurrences.set(line, []);
    occurrences.get(line).push(offset);
  }
  return { lines, occurrences };
}

export function locateRange({ lines, occurrences }, was, startLine) {
  const old = startLine - 1;
  const fits = at => at >= 0 && at + was.length <= lines.length;
  const exact = at => fits(at) && was.every((line, i) => line === lines[at + i]);
  if (exact(old)) return { start: old, exact: true };

  // Ascending occurrences give the earlier copy priority when distances tie.
  let nearest;
  for (const at of occurrences.get(was[0]) ?? []) {
    if (exact(at) && (nearest === undefined || Math.abs(at - old) < Math.abs(nearest - old))) nearest = at;
  }
  if (nearest !== undefined) return { start: nearest, exact: true };

  // A row containing a word or number and appearing only once in this file
  // can suggest a window. All such surviving rows must agree on its start.
  const candidates = new Set();
  for (const [i, line] of was.entries()) {
    const positions = occurrences.get(line);
    if (positions?.length === 1 && /[\p{L}\p{N}]/u.test(line.replaceAll('[hidden]', ''))) {
      candidates.add(positions[0] - i);
    }
  }
  if (candidates.size === 1) {
    const [at] = candidates;
    if (fits(at)) return { start: at, exact: false };
  }
  return fits(old) ? { start: old, exact: false } : undefined;
}

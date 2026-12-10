// The index contains only the already-redacted current lines of one file.
export function indexSource(lines) {
  const occurrences = new Map();
  for (const [offset, line] of lines.entries()) {
    if (!occurrences.has(line)) occurrences.set(line, []);
    occurrences.get(line).push(offset);
  }
  return { lines, occurrences };
}

// The same lines found at another place prove a move only when they stood once
// in the file when drawn (`canMove`) and stand exactly once now. Otherwise the
// copy may be another copy, so the lines are compared where they were saved.
export function locateRange({ lines, occurrences }, was, startLine, { canMove = false } = {}) {
  const old = startLine - 1;
  const fits = at => at >= 0 && at + was.length <= lines.length;
  const exact = at => fits(at) && was.every((line, i) => line === lines[at + i]);
  if (exact(old)) return { start: old, exact: true };

  // Ascending occurrences give the earlier copy priority when distances tie.
  const copies = (occurrences.get(was[0]) ?? []).filter(exact);
  if (copies.length === 1 && canMove) return { start: copies[0], exact: true };
  if (copies.length) {
    if (fits(old)) return { start: old, exact: false };
    const nearest = copies.reduce((best, at) => Math.abs(at - old) < Math.abs(best - old) ? at : best);
    return { start: nearest, exact: false, unproven: true };
  }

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
    if (fits(at) || (!fits(old) && at >= 0 && at < lines.length)) return { start: at, exact: false };
  }
  // Compare only real rows. If the old start is beyond EOF, the last
  // possible window is an estimate for a reader, never proof of a move.
  const start = old < lines.length ? old : Math.max(0, lines.length - was.length);
  return { start, exact: false };
}

// Drawing and accepting a second reading count the same unmasked source.
export function repeatedRange(lines, range) {
  let found = false;
  for (let at = 0; at + range.length <= lines.length; at++) {
    if (lines[at] !== range[0] || !range.every((line, i) => line === lines[at + i])) continue;
    if (found) return true;
    found = true;
  }
  return false;
}

// Lines holding a hidden value cannot prove they moved: another line with a
// different value can look the same once hidden.
export const showsHidden = lines => lines.some(line => line.includes('[hidden]'));

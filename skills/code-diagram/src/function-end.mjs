import { createHash } from 'node:crypto';

// A deeper page shows whole functions. Changes to the cited body or either
// adjacent guarded region can change a function and require a fresh drawing.

function indentOf(line) {
  let width = 0;
  for (const character of line) {
    if (character === ' ') width++;
    else if (character === '\t') width += 4 - (width % 4);
    else break;
  }
  return width;
}

const closing = /^[ \t]*(?:[}\])]|end\b)/u;

// The last row of the block that starts at `start`: rows indented deeper than
// its first row, plus a closing bracket or `end` at the same depth. Used only
// for diagrams drawn before the lines after a function were saved.
export function blockEnd(lines, start) {
  const base = indentOf(lines[start]);
  let end = start;
  for (let row = start + 1; row < lines.length; row++) {
    const line = lines[row];
    if (!line.trim()) continue;
    const indent = indentOf(line);
    if (indent > base) {
      end = row;
      continue;
    }
    if (indent === base && closing.test(line)) end = row;
    break;
  }
  return end;
}

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tailRows = (lines, end, count) => [...lines.slice(end, end + count), lines[end + count] ?? null];
const headRows = (lines, start, count) => [lines[start - count - 1] ?? null, ...lines.slice(Math.max(0, start - count), start)];

// Compare the public form first. If masking removed letters at draw time, the
// raw rows must also match their drawing-folder fingerprint.
export function functionEnd(was, lines, start, saved, windowSame, raw, compareLetters) {
  if (!windowSame) return { moved: true };
  if (saved !== undefined) {
    const end = start + was.length;
    const guards = [['boundary', tailRows, end, saved.count, saved.tail, saved.tailLetters]];
    if (saved.head !== undefined) guards.push(['head', headRows, start, saved.before, saved.head, saved.headLetters]);
    let unverified = saved.head === undefined ? 'head' : undefined;
    for (const [note, rows, at, count, publicHash, letters] of guards) {
      if (fingerprint(rows(lines, at, count)) !== publicHash) return { moved: true, note };
      if (letters === undefined) continue;
      const result = compareLetters(letters, rows(raw, at, count));
      if (result === 'different') return { moved: true, note };
      if (result !== 'same') unverified = result;
    }
    return { moved: false, unverified };
  }
  // An older drawing: the indentation can still show growth, but it cannot
  // prove that the function did not grow, so the owner is told.
  const length = was.length;
  if (blockEnd(was, 0) === length - 1 && blockEnd(lines, start) !== start + length - 1) return { moved: true, note: 'boundary' };
  return { moved: false, unverified: 'older' };
}

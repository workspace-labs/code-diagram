// Broad, unordered character families and a width bucket. Many different
// values have the same description. No letters, order or digest are saved.
const marker = '[hidden]';
const whitespace = /\s/u;

function family(unit) {
  if (unit >= 'a' && unit <= 'z') return 0;
  if (unit >= 'A' && unit <= 'Z') return 1;
  if (unit >= '0' && unit <= '9') return 2;
  if (whitespace.test(unit)) return 3;
  if ('-_./'.includes(unit)) return 4;
  if ('[]{}<>'.includes(unit)) return 5;
  return 6;
}

function families(text, start, end) {
  let classes = 0;
  for (let i = start; i < end; i++) classes |= 1 << family(text[i]);
  return classes;
}

// String indices, mask positions and widths all use UTF-16 code units.
export function maskShape(value) {
  if (value.length < 4) return { min: 1, max: 3, classes: 0 };
  const min = value.length - value.length % 2;
  return { min, max: min + 1, classes: families(value, 0, value.length) };
}

// A quoted setting can supply several spellings to the existing redactor,
// including each decoded line of a multiline value.
export function privateSpellings(text) {
  const spellings = new Set([text]);
  for (const value of [text.replaceAll("''", "'"), text.replace(/\\(["'\\`])/gu, '$1')]) {
    spellings.add(value);
    const multiline = value.replaceAll('\\n', '\n').replaceAll('\\r', '\r');
    spellings.add(multiline);
    for (const line of multiline.split(/\r\n|\r|\n/u)) if (line) spellings.add(line);
  }
  spellings.delete('');
  return spellings;
}

function validShape(shape) {
  if (!shape) return false;
  const { min, max, classes } = shape;
  if (min === 1) return max === 3 && classes === 0;
  return Number.isSafeInteger(min) && min >= 4 && min % 2 === 0 && max === min + 1 &&
    Number.isInteger(classes) && classes >= 1 && classes <= 127;
}

// A saved public passage can rule out a value at the same boundaries. Check
// three neighbouring units on either side (the redactor also checks decimal
// boundaries). A marker interrupts the evidence and contributes no letters.
function alreadyPublic(text, start, end, passages) {
  const first = Math.max(0, start - 3);
  const last = Math.min(text.length, end + 3);
  const context = text.slice(first, last);
  for (const [i, passage] of passages.entries()) {
    if ((start < 3 && i !== 0) || (end + 3 > text.length && i !== passages.length - 1)) continue;
    if (start < 3 && end + 3 > text.length) {
      if (passage === context) return true;
    } else if (start < 3) {
      if (passage.startsWith(context)) return true;
    } else if (end + 3 > text.length) {
      if (passage.endsWith(context)) return true;
    } else if (passage.includes(context)) {
      return true;
    }
  }
  return false;
}

function possibleWindow(text, width, classes, passages, covered) {
  // Slide a histogram rather than allocating every possible substring.
  const counts = Array(7).fill(0);
  let present = 0;
  for (let i = 0; i < text.length; i++) {
    if (i >= width) {
      const out = family(text[i - width]);
      if (--counts[out] === 0) present &= ~(1 << out);
    }
    const next = family(text[i]);
    if (counts[next]++ === 0) present |= 1 << next;
    if (i + 1 < width || (classes && present !== classes)) continue;
    if (covered.some(([first, last]) => first <= i + 1 - width && i < last)) continue;
    if (!passages.length || !alreadyPublic(text, i + 1 - width, i + 1, passages)) return true;
  }
  return false;
}

export function couldContainMask(text, shapes, publicText = '', covered = []) {
  if (!text.length) return false;
  if (!Array.isArray(shapes)) return true;
  const passages = publicText ? publicText.split(marker) : [];
  const seen = new Set();
  for (const shape of shapes) {
    if (!validShape(shape)) return true;
    if (text.length < shape.min) continue;
    const key = shape.min + ':' + shape.classes;
    if (seen.has(key)) continue;
    seen.add(key);
    for (let width = shape.min; width <= Math.min(text.length, shape.max); width++) {
      if (possibleWindow(text, width, shape.classes, passages, covered)) return true;
    }
  }
  return false;
}

// Match only genuine marker positions, so a literal "[hidden]" in public
// text stays literal. Keep reachable offsets rather than choosing one split
// when private text contains a separator or two masks are adjacent.
export function fitsSavedMasks(raw, was, positions, shapes) {
  if (!Array.isArray(positions) || !Array.isArray(shapes) ||
      positions.length !== shapes.length || !shapes.every(validShape)) return false;
  const edges = [];
  let previous = 0;
  for (const at of positions) {
    if (!Number.isSafeInteger(at) || at < previous || !was.startsWith(marker, at)) return false;
    edges.push(was.slice(previous, at));
    previous = at + marker.length;
  }
  edges.push(was.slice(previous));
  if (!raw.startsWith(edges[0]) || !raw.endsWith(edges.at(-1))) return false;

  // Bound each candidate by the remaining public edges and private widths.
  const remainingMin = Array(shapes.length + 1).fill(0);
  const remainingMax = Array(shapes.length + 1).fill(0);
  for (let i = shapes.length - 1; i >= 0; i--) {
    remainingMin[i] = remainingMin[i + 1] + edges[i + 1].length + shapes[i].min;
    remainingMax[i] = remainingMax[i + 1] + edges[i + 1].length + shapes[i].max;
  }
  if (raw.length < edges[0].length + remainingMin[0] || raw.length > edges[0].length + remainingMax[0]) return false;
  let offsets = new Set([edges[0].length]);
  for (const [i, shape] of shapes.entries()) {
    const next = new Set();
    const edge = edges[i + 1];
    for (const start of offsets) {
      for (let width = shape.min; width <= shape.max; width++) {
        const end = start + width;
        const after = end + edge.length;
        if (after + remainingMin[i + 1] > raw.length || after + remainingMax[i + 1] < raw.length) continue;
        if (!raw.startsWith(edge, end)) continue;
        if (!shape.classes || families(raw, start, end) === shape.classes) next.add(after);
      }
    }
    if (!next.size) return false;
    offsets = next;
  }
  return offsets.has(raw.length);
}

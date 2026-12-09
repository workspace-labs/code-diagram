// The offline router needs a box before the browser lays out the words. Use
// conservative Patrick Hand advances at the narrow end of each layout, and
// keep the full text in the panel for unusually long compact labels.
// Upper bounds from the bundled font, rounded up to the next .05em.
const advanceByLetter = new Map();
for (const [em, letters] of [
  [.20, "'|"], [.25, ' !,.:;I`ij'], [.30, ']l'], [.35, '"([t{}'],
  [.40, ')1469<>?FJL^acdefrsuv'], [.45, '*-/0358EY\\bghkopxyz'],
  [.50, '#+27ADGHPRSTnqw'], [.55, '$&@BCKNUZ~'], [.60, '=MOV_'],
  [.65, '%WX'], [.70, 'Qm'],
]) {
  for (const letter of letters) advanceByLetter.set(letter, em);
}

function wrappedLines(text, width, size, limit) {
  if (!text) return 0;
  let lines = 1, used = 0;
  for (const word of text.trim().split(/\s+/u)) {
    const pixels = handAdvance(word, size);
    if (used && used + size * .27 + pixels > width) { lines++; used = 0; }
    lines += Math.max(0, Math.ceil(pixels / width) - 1);
    used = pixels > width ? pixels % width || width : used + (used ? size * .27 : 0) + pixels;
    if (lines >= limit) return limit;
  }
  return lines;
}

export function handAdvance(text, size) {
  let advance = 0;
  for (const letter of text) advance += advanceByLetter.get(letter) ?? 1;
  return advance * size;
}

export function handCardHeight(item, textWidth, padding) {
  const titleLines = wrappedLines(item.title, textWidth, 19, 3);
  const bodyLines = wrappedLines(item.description, textWidth, 15.5, 6);
  return titleLines * 27 + bodyLines * 22 + 16 + padding;
}

import { escape } from './part-board-frame.mjs';

function differingText(was, now) {
  const tokens = value => value.match(/[\p{L}\p{M}\p{N}_$-]+|\s+|[^\s]/gu) ?? [];
  const before = tokens(was);
  const after = tokens(now);
  let first = 0;
  while (first < Math.min(before.length, after.length) && before[first] === after[first]) first++;
  let sharedEnd = 0;
  while (sharedEnd < Math.min(before.length, after.length) - first &&
      before[before.length - 1 - sharedEnd] === after[after.length - 1 - sharedEnd]) sharedEnd++;
  return [before, after].map(parts => parts.slice(first, parts.length - sharedEnd).join('').trim());
}

function quote(change, line) {
  const words = line.trim() ? change.replace(/\s+/gu, ' ') : 'an empty line';
  const characters = Array.from(words);
  const excerpt = characters.length > 44 ? characters.slice(0, 43).join('') + '…' : words;
  return '<u>' + escape(excerpt) + '</u>';
}

export function lineChangeSentence(was, now, hiddenChanged) {
  // Both strings have already passed through the drawing's hiding rules.
  if (was === null) return 'The previous line was not saved.';
  if (hiddenChanged) return 'A hidden value changed.';
  const [before, after] = differingText(was, now);
  if (!before && !after) return 'Only the spacing changed.';
  if (!before && was.trim()) return 'It now also reads ' + quote(after, now) + '.';
  if (!after && now.trim()) return 'It no longer reads ' + quote(before, was) + '.';
  return 'It read ' + quote(before, was) + '. Now it reads ' + quote(after, now) + '.';
}

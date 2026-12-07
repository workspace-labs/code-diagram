import { endCatalog } from './end-catalog.mjs';
import { Refusal } from './refusal.mjs';

// Apply limits to the words that will actually be drawn, including borrowed
// text and privacy replacements. Older End to end lists keep their own layout.
export function checkBoardReadability(pages) {
  const { paths, board, nodes } = pages.endToEnd;
  const boxes = endCatalog(pages).boxes;
  const problems = [];
  function short(value, max, label) {
    if (Array.from(value).length > max || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) {
      problems.push('Shorten ' + label + ' to one line of at most ' + max + ' characters.');
    }
  }
  function words(ref) {
    const {item} = boxes.get(ref);
    const title = item.title ?? item.name;
    const lines = item.lines ?? [item.description || item.proof.file];
    return {title, lines, compact: [title, ...(item.lines ?? [])].join(' · ')};
  }
  paths.forEach((p, i) => short(p.name, 24, 'path name ' + (i + 1)));
  board.stages.forEach((s, i) => short(s.heading, 16, 'stage heading ' + (i + 1)));
  board.screen.columns.forEach((c, i) => short(c.heading, 24, 'Screen column heading ' + (i + 1)));
  board.cards.forEach((c, i) => {
    if (!c.tag) return;
    short(c.tag, 12, 'the tag on board card ' + (i + 1));
    if (!board.side.includes(c.id)) problems.push('Use a tag only on a side card, which has a space for it.');
  });
  // Tight cells can shorten a word visually; their full panel is always retained.
  for (const [region, refs, maxLines] of [
    ['Brain', nodes.map(n => n.id), 1], ['People', board.people, 1],
    ['Side', board.side, 4], ['Data', board.data, 2],
  ]) {
    refs.forEach((ref, i) => {
      // Copied Brain boxes already shorten their original title and file or
      // description to one line each. Their part-page panel keeps the full text.
      if (region === 'Brain' && !ref.startsWith('board.')) return;
      const {title, lines} = words(ref);
      const label = region + ' card ' + (i + 1);
      short(title, 64, label + ' title');
      if (lines.length > maxLines) problems.push('Reduce ' + label + ' to at most ' + maxLines + ' quiet lines.');
      lines.forEach((line, j) => short(line, 64, label + ' line ' + (j + 1)));
    });
  }
  const compactRows = [...board.screen.columns.flatMap(col => col.items), ...board.written,
    board.screen.caption, board.dataCaption, board.brainCaption].filter(Boolean);
  compactRows.forEach((ref, i) => short(words(ref).compact, 80, 'board statement ' + (i + 1)));
  const numbers = board.numbers.map(ref => words(ref).compact);
  numbers.forEach((text, i) => short(text, 38, 'number ' + (i + 1)));
  // Leave room for the strip heading, ten check dots and the list separators.
  // A full-width glyph or capital W needs more space than a lowercase letter.
  const estimatedWidth = numbers.reduce((width, line) => width + Array.from(line).reduce((sum, char) =>
    sum + (/[^\x20-\x7e]|[MW@%]/u.test(char) ? 13 : 7), 0), 0);
  if (estimatedWidth > 1000) problems.push('Shorten the numbers or show fewer of them so the strip fits on one laptop row.');
  if (problems.length) throw new Refusal(problems.map((reason, i) => (i + 1) + '. ' + reason).join('\n'));
}

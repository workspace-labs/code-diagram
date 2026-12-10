import { createHash } from 'node:crypto';
import { locateRange, showsHidden } from './source-ranges.mjs';
import { validPath } from './read-part.mjs';

// An arrow on End to end can cite its own lines instead of a box's. From 0.5.0
// a drawing saves those lines, once per pair of ends, with a fingerprint of the
// line just above and below them and whether the lines stood more than once in
// their file. Each is compared like a box, but has no panel to check again, so a
// changed arrow means drawing the diagram again.

function decode(text) {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function readConnections(record, html, unreadable) {
  const saved = record.connections ?? [];
  if (!Array.isArray(saved)) throw unreadable();
  const arrows = saved.map((entry, i) => {
    const { ends, from, to, file, startLine, lines, around, maskedAround, repeated, letters } = entry ?? {};
    if (!Array.isArray(ends) || ends.length !== 2 || !ends.every(end => typeof end === 'string') ||
        typeof from !== 'string' || typeof to !== 'string' || !validPath(file) ||
        !Number.isSafeInteger(startLine) || startLine < 1 || !Array.isArray(lines) || !lines.length ||
        !lines.every(line => typeof line === 'string') || typeof around !== 'string' || !/^[0-9a-f]{64}$/u.test(around) ||
        (maskedAround !== undefined && !/^[0-9a-f]{64}$/u.test(maskedAround)) ||
        typeof repeated !== 'boolean' || !(letters === undefined || letters === null || /^[0-9a-f]{64}$/u.test(letters))) throw unreadable();
    // Negative numbers keep the arrows apart from every box in the saved masks.
    return { number: -1 - i, page: 'End to end', title: from + ' → ' + to, ends, from, to, file, startLine,
      was: lines, around, maskedAround, repeated, letters, visibleLineCount: lines.length };
  });
  // Older drawings can display a citation without saving the arrow evidence.
  // A box on the same lines cannot supply the arrow's original neighbours.
  const savedEnds = new Set(arrows.map(arrow => JSON.stringify(arrow.ends)));
  const unsaved = new Set();
  for (const [tag] of html.matchAll(/<(?:g|span)\b[^>]* data-file="[^"]*"[^>]*>/gu)) {
    const value = name => tag.match(new RegExp(' ' + name + '="([^"]*)"', 'u'))?.[1];
    const [from, to, start, end] = ['data-from', 'data-to', 'data-start-line', 'data-end-line'].map(value);
    if (start === undefined || end === undefined) continue;
    const ends = JSON.stringify([decode(from ?? ''), decode(to ?? '')]);
    if (!savedEnds.has(ends)) unsaved.add(ends);
  }
  return { arrows, unsaved: unsaved.size };
}

export function compareConnections(arrows, sources, masks, hide, compareLetters = () => 'missingLetters', compareAround) {
  const changed = [];
  const lost = [];
  const unverified = [];
  for (const arrow of arrows) {
    const source = sources.get(arrow.file);
    const old = arrow.startLine - 1;
    const end = arrow.was.length;
    const safe = { from: hide(arrow.from), to: hide(arrow.to), ends: arrow.ends, file: hide(arrow.file),
      startLine: arrow.startLine, endLine: arrow.startLine + end - 1 };
    const differs = at => arrow.was.flatMap((line, offset) => {
      const row = at + offset;
      if (row >= source.lines.length) return [];
      return source.lines[row] !== line || masks.hiddenChange(arrow, offset, row, source.lines[row]) ? [row + 1] : [];
    });
    const fits = at => source && at >= 0 && at + end <= source.lines.length;
    // The same lines at a new place count as moved only when they stood once in
    // the file then and now, the lines around them moved too, and no hidden span changed.
    const neighboursHold = at => fingerprint([at === 0 ? null : source.lines[at - 1],
      at + end === source.lines.length ? null : source.lines[at + end]]) === (arrow.maskedAround ?? arrow.around);
    const hidden = arrow.letters !== undefined || showsHidden(arrow.was);
    if (fits(old) && !differs(old).length) {
      const result = hidden ? compareLetters(arrow, old) : 'same';
      if (result === 'different') changed.push({ ...safe, hiddenSpan: true });
      else if (result !== 'same') unverified.push(safe);
      continue;
    }
    let location = source && locateRange(source, arrow.was, arrow.startLine, { canMove: !arrow.repeated });
    if (location?.exact && location.start !== old && hidden) {
      const movedLetters = compareLetters(arrow, location.start);
      if (movedLetters === 'key' && neighboursHold(location.start) && !differs(location.start).length) {
        unverified.push(safe);
        continue;
      }
      if (movedLetters !== 'same') location = locateRange(source, arrow.was, arrow.startLine, { canMove: false });
    }
    if (location?.exact && neighboursHold(location.start) && !differs(location.start).length) {
      const around = arrow.maskedAround ? compareAround(arrow, location.start) : 'same';
      if (around === 'same') continue;
      if (around !== 'different') {
        unverified.push(safe);
        continue;
      }
    }
    const at = location && !(location.exact && location.start !== old) ? location.start : fits(old) ? old : undefined;
    if (!source) {
      lost.push(safe);
      continue;
    }
    if (at === undefined || at + end > source.lines.length) {
      changed.push({ ...safe, rangeMissing: true });
      continue;
    }
    // A copy that cannot prove a move is named at all of its lines.
    const lines = location?.unproven && at === location.start ? arrow.was.map((_, offset) => at + offset + 1) : differs(at);
    changed.push({ ...safe, lineNumbers: lines.length ? lines : [at + 1], estimated: at !== old });
  }
  return { changed, lost, unverified };
}

function lineList(numbers) {
  return (numbers.length === 1 ? 'line ' : 'lines ') + numbers.join(', ');
}

export function connectionLines({ changed, lost, unsaved, unverified = [], all }) {
  const lines = [];
  const oneLine = text => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  // Two arrows of the drawing can share both titles, even when only one changed.
  // Their ends, as the card list names them, tell them apart.
  const pairs = new Map();
  for (const arrow of all ?? [...changed, ...lost, ...unverified]) {
    const pair = arrow.from + '\0' + arrow.to;
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  const label = (arrow, i) => {
    const repeated = pairs.get(arrow.from + '\0' + arrow.to) > 1 ? ` (${oneLine(arrow.ends[0])} → ${oneLine(arrow.ends[1])})` : '';
    return `${i + 1}. End to end — ${oneLine(arrow.from)} → ${oneLine(arrow.to)}${repeated} — ${arrow.file}`;
  };
  const savedRange = arrow => arrow.startLine === arrow.endLine ? 'line ' + arrow.startLine : 'lines ' + arrow.startLine + '–' + arrow.endLine;
  if (changed.length) {
    lines.push(changed.length + (changed.length === 1 ? ' arrow on End to end has' : ' arrows on End to end have') + ' changed since this diagram was drawn.');
    for (const [i, arrow] of changed.entries()) {
      if (arrow.rangeMissing) {
        lines.push(label(arrow, i) + ', saved at ' + savedRange(arrow) + '. The file no longer holds the full cited passage at those lines.');
        continue;
      }
      const where = arrow.hiddenSpan ? savedRange(arrow) : lineList(arrow.lineNumbers);
      lines.push(label(arrow, i) + ', ' + where + (arrow.estimated ? ' (possible new location).' : '.'));
    }
  }
  if (lost.length) {
    lines.push('File moved or gone for ' + lost.length + (lost.length === 1 ? ' arrow on End to end.' : ' arrows on End to end.'));
    for (const [i, arrow] of lost.entries()) {
      lines.push(label(arrow, i) + ', saved at ' + savedRange(arrow) + '.');
    }
  }
  if (unverified.length) {
    lines.push(unverified.length + (unverified.length === 1 ? ' arrow has' : ' arrows have') +
      ' hidden letters that could not be compared in this folder.');
    for (const [i, arrow] of unverified.entries()) lines.push(label(arrow, i) + ', saved at ' + savedRange(arrow) + '.');
  }
  if (unsaved) {
    lines.push(unsaved + (unsaved === 1 ? ' arrow on End to end cites lines' : ' arrows on End to end cite lines') +
      ' that this older diagram did not save, so they were not compared.');
  }
  return lines;
}

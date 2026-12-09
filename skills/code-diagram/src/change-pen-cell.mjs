import { handAdvance } from './hand-card-size.mjs';

const tracks = /<div class="lane-track">([\s\S]*?)<\/div><\/section>/gu;
const boxes = /<div class="lane-(node|refusal)" style="--col:(\d+);[^>]*>(?:(?!<\/div>)[\s\S])*?<a [^>]*\bid="([a-z\d-]+)"/gu;
const overview = /<div class="flow overview">((?:(?:\s|<a [^>]*>[\s\S]*?<\/a>|<div class="card missing">[\s\S]*?<\/div>))*)<\/div>/u;
const cards = /<a [^>]*\bid="([a-z\d-]+)"/gu;
const minWidePage = 973; // The existing 1051px wide layout, less gutters and scrollbar.
const maxPage = 1600;

function fits(text, width, maxLines) {
  let line = 0;
  let count = 1;
  // File names can break at a hyphen. Words separated by a space also
  // need that space's advance when they stay on the same line.
  for (const [, spaces, word] of text.matchAll(/( *)([^ -]+-?|-)/gu)) {
    const w = handAdvance(word, 17);
    if (w > width) return false;
    const gap = spaces.length * 5;
    if (line && line + gap + w > width) {
      if (++count > maxLines) return false;
      line = 0;
    }
    line += (line ? gap : 0) + w;
  }
  return true;
}

function ringsWidth(group) {
  // 22px minimum, plus roughly 8px per digit for rings above 99.
  return group.cards.reduce((width, card) =>
    width + 6 + Math.max(22, String(card.number).length * 8 + 8), 2);
}

function threshold(cell, group, copy) {
  // The wide board uses the bundled font. With fallback glyphs there is
  // no bounded advance to use for an in-board note.
  if (!/^[ -~]+$/u.test(copy)) return null;
  const rings = ringsWidth(group);
  const fit = page => fits(copy, cell.width(page) - rings - cell.inset, cell.lines);
  if (!fit(maxPage)) return null;
  let lo = minWidePage, hi = maxPage;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (fit(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function overviewCell(page) {
  const match = overview.exec(page);
  if (!match) return null;
  const links = [...match[1].matchAll(/<(?:a|article|div) class="card(?:\s[^"]*)?"/gu)];
  if (links.length !== 5) return null;
  const targets = new Map();
  links.forEach((link, index) => {
    const offset = link.index;
    const id = match[1].slice(offset, match[1].indexOf('>', offset)).match(/ id="([a-z\d-]+)"/u)?.[1];
    if (id) targets.set(id, { row: index < 3 ? 1 : 2, column: index % 3 + 1 });
  });
  const cell = { offset: match.index + match[0].length - 6, row: 2, start: 3, end: 4,
    width: pageWidth => (pageWidth - 32) / 3, inset: 28, lines: 2, overview: true };
  return { cells: [cell], targets };
}

function laneCells(page, groups) {
  if (!/\bid="part-(?:backend|api|keys)"/u.test(page)) return null;
  const stageCount = [...page.matchAll(/<span style="grid-column:\d+">/gu)].length;
  const last = stageCount * 2;
  const hasSide = page.includes('<aside class="part-side">');
  const changedIds = new Set(groups.flatMap(group => group.cards.map(card => card.id)));
  const targets = new Map();
  const cells = [];
  const laneList = [...page.matchAll(tracks)];
  for (const [row, track] of laneList.entries()) {
    const refusals = new Set();
    let markedRefusal = false;
    for (const [, type, column, id] of track[1].matchAll(boxes)) {
      const col = Number(column);
      targets.set(id, { type, column: col, row });
      if (type === 'refusal') {
        refusals.add(col);
        markedRefusal ||= changedIds.has(id);
      }
    }
    // The grid only creates the lower two rows when there is a no branch.
    // Its vertical arrow and label stay in the refusal's column.
    if (!refusals.size) continue;
    const offset = track.index + track[0].length - '</div></section>'.length;
    const inner = pageWidth => {
      const frame = Math.min(pageWidth, 1300) - (hasSide ? 266 : 0) - 34;
      return frame - Math.min(76, frame * .064) - 2; // Allow for frame/grid rounding.
    };
    const gap = w => Math.max(22, w * .04);
    const column = w => (w - gap(w) * (stageCount - 1)) / stageCount;
    const columnAt = pageWidth => column(inner(pageWidth));
    for (let start = 1; start < last; start += 2) {
      if (refusals.has(start)) continue;
      for (let end = start + 2; end <= last + 1 && !refusals.has(end - 2); end += 2) {
        // Use the clear gaps as well, ending at the final card column if
        // there is no gutter after it.
        const stop = Math.min(end, last);
        const gaps = Math.floor(stop / 2) - Math.floor(start / 2) - (stop % 2 === 0 ? 1 : 0);
        const width = pageWidth => {
          const w = inner(pageWidth);
          if (w <= 680) return 0; // On the stacked route these cells do not exist.
          return column(w) * ((end - start) / 2) + gaps * gap(w);
        };
        // A changed refusal has a minimum 51.3px box (padding, title and
        // changed tag), plus its 19px arrow row. In a single-cell run that
        // also leaves room for a third 19.72px line and the note's tilt.
        const lines = markedRefusal && width(maxPage) <= 265 ? 3 : 2;
        cells.push({ offset, row, start, end: stop, width, inset: 28, lines, columnAt });
      }
    }
  }
  for (const [, region, body] of page.matchAll(/<(aside|section) class="(?:part-side|part-band)[^"]*">([\s\S]*?)<\/\1>/gu)) {
    for (const [, id] of body.matchAll(cards)) targets.set(id, { type: region === 'aside' ? 'side' : 'band' });
  }
  return { cells, targets };
}

function distance(cell, targets) {
  return Math.min(...targets.map(target => {
    if (target.type === 'side' || target.type === 'band') return 100 + cell.row;
    // Prefer a cell directly beside a target, and the left side when both
    // are available. The note can still point to cards in other lanes.
    const middle = (cell.start + cell.end - 1) / 2;
    const dx = middle - target.column;
    return 8 * Math.abs(cell.row - target.row) + Math.abs(dx) + (dx > 0 ? .25 : 0);
  }));
}

function intersects(a, b) {
  return a.offset === b.offset && a.start < b.end && b.start < a.end;
}

export function noteCells(page, groups) {
  const layout = overviewCell(page) ?? laneCells(page, groups);
  const chosen = new Map();
  if (!layout) return chosen;
  const occupied = [];
  for (const group of groups) {
    const targets = group.cards.map(card => layout.targets.get(card.id));
    if (targets.some(target => !target)) continue;
    const options = [];
    for (const cell of layout.cells) {
      if (occupied.some(other => intersects(cell, other))) continue;
      const short = threshold(cell, group, group.short);
      if (short === null) continue;
      options.push({ cell, short, full: threshold(cell, group, group.short + group.extra),
        distance: distance(cell, targets), targets });
    }
    options.sort((a, b) =>
      // Keep the note near a box, then use the adjacent free columns to
      // fit the full sentence at more widths.
      Math.floor(a.distance / 8) - Math.floor(b.distance / 8) ||
      (a.full ?? Infinity) - (b.full ?? Infinity) ||
      a.short - b.short || a.distance - b.distance);
    const placement = options[0];
    if (!placement) continue;
    occupied.push(placement.cell);
    chosen.set(group.id, placement);
  }
  return chosen;
}

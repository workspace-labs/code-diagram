import { readFileSync } from 'node:fs';
import { noteCells } from './change-pen-cell.mjs';
import { handAdvance } from './hand-card-size.mjs';
import { escape } from './part-board-frame.mjs';

const stylesheet = readFileSync(new URL('./change-pen.css', import.meta.url), 'utf8');
const changedLinks = /<a ([^>]* data-changed)>([\s\S]*?)<\/a>/gu;
const pages = /<section class="diagram-page\b[\s\S]*?(?=<section class="diagram-page\b|<\/main>)/gu;
const columnDialogs = /<aside class="gb-columns"[^>]*>[\s\S]*?<\/aside>/gu;
const circle = '<svg class="change-pen-circle" viewBox="0 0 100 100" preserveAspectRatio="none">' +
  '<path d="M52 4 C80 2 98 22 97 50 C96 80 76 97 48 96 C20 95 3 78 3 50 C3 22 22 5 50 5 C58 5 66 7 72 10"/></svg>';

function ring(number) {
  return '<b class="change-pen-number">' + number + '</b>';
}

function mark(number) {
  return '<span class="change-pen-mark" style="anchor-name:--change-box-' + number +
    '" aria-hidden="true">' + circle + ring(number) + '</span>';
}

function noteCopy({ id, line, file, cards }, previous) {
  if (previous !== undefined) return {
    short: 'Same line ' + line + ' as note ' + previous + '.',
    extra: cards.length === 1 ? ' Check this box again.' : ' Check these ' + cards.length + ' boxes again.',
  };
  return {
    short: (id === 1 ? 'Start here. ' : '') + 'Line ' + line + ' of ' + file + ' changed.',
    extra: ' Press the box to see it.',
  };
}

function note({ id, cards, short, extra, file, repeated }, placement) {
  const attrs = placement ? ' data-pen-note="' + id + '" style="--pen-note:--change-note-' + id +
    ';--pen-cell:--change-cell-' + id + '"' : '';
  const body = repeated ? escape(short) : escape(short.slice(0, -file.length - ' changed.'.length)) +
    '<u>' + escape(file).replaceAll('-', '-<wbr>') + '</u> changed.';
  return '<a class="change-pen-note' + (placement ? ' change-pen-placed' : '') + '" href="#' + cards[0].id + '"' +
    attrs + '>' + cards.map(card => ring(card.number)).join(' ') + ' <span class="change-pen-copy">' +
    body + '<span class="change-pen-extra">' + extra + '</span></span></a>';
}

const trace = '<path d="M0 0 C38 9 70 69 100 100"/>';
const curveSvg = ' viewBox="0 0 100 100" preserveAspectRatio="none">';
const stroke = '<svg class="change-pen-line"' + curveSvg +
  trace + '<path d="M0 1 C36 4 73 76 100 100"/></svg>';
// The hit stroke stays below the board links even when the ink rises.
const hitStroke = '<svg focusable="false"' + curveSvg + trace + '</svg>';
const curves = ['east south', 'west south', 'east north', 'west north'].map(direction =>
  '<span class="change-pen-curve ' + direction + '">' + stroke + '</span>' +
  '<span class="change-pen-hit ' + direction + '">' + hitStroke + '</span>').join('');

function safeLaneApproach(cell, target, ringWidth, minPageWidth) {
  // The note run contains no drop label. At its right edge we can reach
  // the adjacent box from its empty lower-left gutter, below any "yes".
  // Require room for the in-card rings from the note's first visible
  // width onward. The dense-card CSS moves rings into a side gutter.
  return target.row === cell.row && target.column === cell.end &&
    cell.columnAt(minPageWidth) >= 112 && ringWidth <= 30;
}

function connector(group, card, cell, target) {
  const rising = cell.overview && target.row < cell.row;
  const left = target.column < (cell.start + cell.end - 1) / 2;
  const direction = cell.overview
    ? rising ? 'up' : 'left'
    : target.type === 'node' ? 'lane-rise' : 'lane-level';
  const fromTop = rising && target.column >= cell.start && target.column < cell.end;
  const from = fromTop ? ' from-top' : left ? ' from-left' : ' from-right';
  const tip = ' viewBox="0 0 14 14">' +
    (cell.overview ? '<path d="M2 2 L12 7 L2 12"/>' : '<path d="M4 2 L12 7 L4 12"/>') + '</svg>';
  return '<span class="change-pen-connector ' + direction + from +
    '" data-pen-box="' + card.id + '" data-pen-note="' +
    group.id + '" style="--pen-note:--change-note-' + group.id + ';--pen-box:--change-box-' + card.number +
    ';--pen-corner:' + (left ? 'right' : 'left') + ';--pen-corner-offset:' + (left ? -21 : 21) +
    'px" aria-hidden="true">' + curves +
    '<svg class="change-pen-tip"' + tip +
    '<svg class="change-pen-tip-hit" focusable="false"' + tip + '</span>';
}

function cellMarker(id, { start, end, overview }) {
  return '<span class="change-pen-cell' + (overview ? ' overview-cell' : '') + '" data-pen-note="' + id +
    '" style="--pen-cell-start:' + start + ';--pen-cell-end:' + end +
    ';anchor-name:--change-cell-' + id + '" aria-hidden="true"></span>';
}

function placementRules(id, { short, full }) {
  const selector = '[data-pen-note="' + id + '"]';
  const rule = '@container change-pen-page (min-width:' + short + 'px){' + selector +
    '{--pen-position:absolute;--pen-display:contents;--pen-tilt:rotate(-1deg);--pen-extra:none;' +
    '--pen-width:max-content;--pen-max:calc(anchor-size(var(--pen-cell) width, 100%) - 28px)}}';
  return full === null ? rule : rule + '@container change-pen-page (min-width:' + full + 'px){' +
    selector + '{--pen-extra:inline}}';
}

function connectorControl(groupId, boxId) {
  const active = ':is(:hover,:focus-visible)';
  const note = '> .change-pen-notes > .change-pen-note[data-pen-note="' + groupId + '"]';
  return '.diagram-page:has(' + note + active + ', #' + boxId + active + ')';
}

const hitHover = ':is(.change-pen-hit,.change-pen-tip-hit) path:hover';

function overviewLayers(short, controls) {
  const hover = '.diagram-page:has(> .change-pen-notes ' + hitHover + ')';
  return '@container change-pen-page (min-width:' + short + 'px){:is(' +
    [hover, ...controls].join(',') + ') > .overview{' +
    '--pen-card-layer:auto;--pen-card-face:"";--pen-card-frame-layer:3;--pen-card-words-layer:5}}';
}

function font(html) {
  if (html.includes('<template id="patrick-hand-license">')) return '';
  const data = readFileSync(new URL('../assets/fonts/PatrickHand.ttf', import.meta.url), 'base64');
  return "@font-face{font-family:'Patrick Hand';src:url(data:font/ttf;base64," + data +
    ") format('truetype');font-weight:400}\n";
}

function cardId(attrs) {
  return attrs.match(/\bid="([a-z\d-]+)"/u)?.[1];
}

function markCards(fragment, cards) {
  const byId = new Map(cards.map(card => [card.id, card]));
  return fragment.replace(changedLinks, (link, attrs, contents) => {
    const card = byId.get(cardId(attrs));
    return card ? '<a ' + attrs + '>' + contents + mark(card.number) + '</a>' : link;
  });
}

export function addChangePen(html, changes, anchorNumber, placements) {
  if (!changes.size) return html;
  let count = 0;
  let noteCount = 0;
  const firstNotes = new Map();
  const rules = [];
  const raised = ['.change-pen-connector:has(> ' + hitHover + ')'];
  const columnMarks = new Map();
  function collectCards(fragment) {
    const cards = [];
    for (const [, attrs] of fragment.matchAll(changedLinks)) {
      const id = cardId(attrs);
      const proof = anchorNumber(attrs);
      const box = changes.get(proof);
      if (id && box?.lineNumbers.length) {
        cards.push({ id, number: ++count, lines: box.lineNumbers, file: box.file });
        placements?.push({ proof, target: id, number: count });
      }
    }
    return cards;
  }

  function decorate(page, close) {
    const cards = collectCards(page);
    if (page.includes('id="part-database"')) {
      for (const [dialog] of html.matchAll(columnDialogs)) {
        const columns = collectCards(dialog);
        if (!columns.length) continue;
        columnMarks.set(dialog, markCards(dialog, columns));
        cards.push(...columns);
      }
    }
    if (!cards.length) return page;

    // A card with more than one changed line belongs to each of those
    // groups. Its circle stays the same and the notes each name one line.
    const groups = new Map();
    for (const card of cards) {
      for (const line of new Set(card.lines)) {
        const key = card.file + '\0' + line;
        if (!groups.has(key)) groups.set(key, {
          id: ++noteCount, line, file: card.file.split(/[\\/]/u).at(-1), cards: [],
        });
        groups.get(key).cards.push(card);
      }
    }
    const pageNotes = [...groups].map(([key, group]) => {
      const previous = firstNotes.get(key);
      if (previous === undefined) firstNotes.set(key, group.cards[0].number);
      return { ...group, ...noteCopy(group, previous), repeated: previous !== undefined };
    });
    const placements = noteCells(page, pageNotes);
    const markers = [];
    const links = [];
    const connected = new Set();
    const widestRing = Math.max(22, ...cards.map(card => handAdvance(String(card.number), 15) + 8));
    const anchors = pageNotes.map(group => {
      const placement = placements.get(group.id);
      if (placement) {
        const { cell, targets } = placement;
        markers.push({ offset: cell.offset, html: cellMarker(group.id, cell) });
        rules.push(placementRules(group.id, placement));
        const overviewControls = [];
        group.cards.forEach((card, index) => {
          const target = targets[index];
          // Several changed lines may point to the same card. One arrow
          // is enough, and a second tip would sit on the first.
          if (connected.has(card.id) ||
              (!cell.overview && !safeLaneApproach(cell, target, widestRing, placement.short))) return;
          links.push(connector(group, card, cell, target));
          const control = connectorControl(group.id, card.id);
          raised.push(control + ' .change-pen-connector[data-pen-box="' + card.id + '"]');
          if (cell.overview) overviewControls.push(control);
          connected.add(card.id);
        });
        if (overviewControls.length) rules.push(overviewLayers(placement.short, overviewControls));
      }
      return note(group, placement);
    });
    for (const { offset, html } of markers.sort((a, b) => b.offset - a.offset)) {
      page = page.slice(0, offset) + html + page.slice(offset);
    }
    page = markCards(page, cards);
    const notes = '<div class="change-pen-notes">' + anchors.join('') + links.join('') + '</div>';
    const at = page.lastIndexOf(close);
    return page.slice(0, at) + notes + page.slice(at);
  }

  const marked = html.includes('<main class="scrolling">')
    ? html.replace(pages, page => decorate(page, '</section>'))
      .replace(columnDialogs, dialog => columnMarks.get(dialog) ?? dialog)
    : html.replace(/<main>[\s\S]*?<\/main>/u, main => decorate(main, '</main>'));
  if (!count) return html;

  // Carry the same bundled font and attribution as a By hand drawing.
  const embeddedFont = font(marked);
  const license = embeddedFont ? '<template id="change-pen-license"><pre>' +
    escape(readFileSync(new URL('../assets/fonts/PatrickHand-OFL.txt', import.meta.url), 'utf8')) + '</pre></template>' : '';
  const interaction = raised.join(',\n') + '{--pen-line-layer:4;--pen-line-weight:2.5}';
  const placementCss = '@supports (top:anchor(--change-box top)){@media (min-width:1051px){' +
    rules.join('') + interaction + '}}';
  return marked.replace('</head>', () => '<style id="change-pen">' +
    embeddedFont + stylesheet + placementCss + '</style>' + license + '</head>');
}

export function removeChangePen(html) {
  return html.replace(/<style id="change-pen">[^<]*<\/style>/u, '')
    .replace(/<template id="change-pen-license">[\s\S]*?<\/template>/u, '')
    .replace(/<span class="change-pen-(?:cell|mark)\b[^>]*>[\s\S]*?<\/span>/gu, '')
    .replace(/<div class="change-pen-notes">[\s\S]*?<\/div>/gu, '');
}

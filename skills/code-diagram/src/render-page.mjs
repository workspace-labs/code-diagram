import { readFile } from 'node:fs/promises';
import { makeCardChecks } from './card-checks.mjs';
import { checkMark, checkStrip, checkNote } from './check-drawing.mjs';
import { handInkCss } from './hand-ink.mjs';
import { renderShape } from './page-shapes.mjs';
import { endCatalog } from './end-model.mjs';
import { renderBoard } from './board-drawing.mjs';
import { boardDescription } from './board-model.mjs';
import { renderEnd } from './end-drawing.mjs';
import { renderDiagramStamp } from './diagram-stamp.mjs';

function text(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function cardRow(cards, firstIndex, total) {
  const links = cards.map((card, offset) => {
    const number = firstIndex + offset + 1;
    return `<a class="card${number === total ? ' last-card' : ''}" id="card-${number}" href="#panel-${number}">
        <span class="card-title">${text(card.title)}</span>${checkMark(card.check.checked)}
        <span class="file">${text(card.file)}</span>
      </a>`;
  });
  return `<div class="card-row">${links.join('\n')}</div>`;
}

function overviewCard(card, index) {
  const words = `<span class="card-title">${text(card.title)}</span>
        <span class="card-description">${text(card.description)}</span>`;
  if (card.status === 'missing') {
    return `<div class="card missing">${words}</div>`;
  }
  const number = index + 1;
  const range = card.startLine === card.endLine ? `line ${card.startLine}` : `lines ${card.startLine}–${card.endLine}`;
  return `<a class="card" id="card-${number}" href="#panel-${number}">
        ${words}${checkMark(card.check.checked)}
        <span class="file">${text(card.file)} · ${range}</span>
      </a>`;
}

function partFlow(cards) {
  const rows = [];
  for (let i = 0; i < cards.length; i += 3) {
    rows.push(cardRow(cards.slice(i, i + 3), i, cards.length));
  }
  return `<div class="flow">${rows.join('\n')}</div>`;
}

function panel(card, index, hasEndCopy = false, boardOnly = false) {
  const number = index + 1;
  const rows = card.lines.map((line, offset) =>
    `<span class="source-line"><span class="line-number">${card.startLine + offset}</span><code>${text(line)}</code></span>`
  );
  // Both entry points share the source excerpt, but Close must return to the
  // exact card the reader opened, including its copy on End to end.
  const endClose = hasEndCopy
    ? `<a class="close end-close" id="end-panel-${number}" href="#end-card-${number}" aria-label="Close panel and return to End to end">×</a>`
    : '';
  return `<aside class="panel" id="panel-${number}" tabindex="-1" aria-labelledby="name-${number}" data-fingerprint="${card.check.fingerprint}">
    <a class="close" href="#${boardOnly ? 'end-' : ''}card-${number}" aria-label="Close panel and return to card">×</a>${endClose}
    ${checkMark(card.check.checked)}<h2 id="name-${number}">${text(card.title)}</h2>
    <p class="file">${text(card.file)}</p>
    <section><h3>What the agent says it does</h3><p>${text(card.description)}</p></section>
    <section><h3>The real lines</h3><p class="file">Copied from the file, lines ${card.startLine} to ${card.endLine}${card.functionLineCount ? `. Showing the opening lines of a function with ${card.functionLineCount} lines.` : ''}${card.hiddenLines ? '. Secret letters were hidden in these lines.' : ''}</p>
      <pre tabindex="0" aria-label="Numbered source lines">${rows.join('\n')}</pre>${checkNote(card.check.checked)}
    </section>
  </aside>`;
}

const shapes = [
  ['frontend', 'Frontend', 'Which screens open each other, what they share, and where to find each page.'],
  ['backend', 'Backend', 'Follow each request to see where it stops and what gets saved or sent back.'],
  ['api', 'API', 'Who can call each door, what it checks, and what comes back.'],
  ['database', 'Database', 'The sheets, what each one holds, and how they link together.'],
  ['keys', 'Keys and secrets', 'The names of the keys, where they live, and what uses them.'],
];

function functionGroups(groups, drawFunction) {
  return groups.map(({ file, functions }) =>
    `<section class="function-group"><h3 class="file">${text(file)}</h3>
      <ul>${functions.map(fn => `<li>${drawFunction(fn)}</li>`).join('\n')}</ul></section>`
  ).join('\n');
}

function scrollingSections(part, pages, overview, panels, checks, hand) {
  let cardIndex = part.cards.length;
  // Identity distinguishes two boxes even when their titles and evidence match.
  const originals = new Map();
  const catalog = pages.endToEnd ? endCatalog(pages).boxes : new Map();
  const graph = pages.endToEnd;
  const board = graph?.board;
  const boardRefs = board ? [...board.people, board.screen.caption, ...board.screen.columns.flatMap(c => c.items),
    board.brainCaption, ...board.side, ...board.data, board.dataCaption, ...board.written, ...board.numbers].filter(Boolean) : [];
  const compactItems = new Set([...boardRefs, ...(graph?.nodes.map(n => n.id) ?? [])].map(ref => catalog.get(ref).item));
  let nextBoardIndex = cardIndex;
  function boxAt(index, title, description, proof, cssClass, innerHtml, item) {
    nextBoardIndex = Math.max(nextBoardIndex,index + 1);
    const check = checks.card(index + 1, title, description || title, proof);
    const hasEndCopy = compactItems.has(item);
    if (hasEndCopy) {
      originals.set(item, { title, checked: check.checked, description: description || proof.file, panelId: 'panel-' + (index + 1) });
    }
    panels.push(panel({ ...proof, check, title, description: description || title }, index, hasEndCopy));
    const words = innerHtml ?? `<span class="box-title">${text(title)}</span>${
      description ? `<span class="box-description">${text(description)}</span>` : ''}`;
    return `<a class="${cssClass}" id="card-${index + 1}" href="#panel-${index + 1}">${words}${checkMark(check.checked)}</a>`;
  }
  const overviewSummary = part.cards.some(card => card.status === 'found')
    ? 'The parts found in the code. Select a card with a file to see its lines.'
    : 'The parts checked in this project.';
  const sections = [[part.name, overviewSummary, overview]];
  // Finish numbering the original cards before inserting any requested pages.
  const partDrawings = new Map();
  for (const [kind] of shapes) {
    if (pages[kind]) {
      partDrawings.set(kind, renderShape(kind, pages[kind], (...args) => boxAt(cardIndex++, ...args), hand));
    }
  }
  for (const [partIndex, [kind, name, summary]] of shapes.entries()) {
    if (!partDrawings.has(kind)) continue;
    sections.push([name, summary, partDrawings.get(kind)]);
    if (pages.deeper?.[kind]) {
      // Each part has its own sequence, independent of other opened parts.
      let nextIndex = cardIndex + partIndex;
      const drawing = functionGroups(pages.deeper[kind], ({ name, description, proof }) => {
        const card = boxAt(nextIndex, name, description, proof, 'shape-box');
        nextIndex += shapes.length;
        return card;
      });
      sections.push([name + ' · deeper', "Opened on request: the functions that do this part's work, file by file.", drawing]);
    }
  }
  if (pages.endToEnd) {
    for (const card of board?.cards ?? []) {
      const index = nextBoardIndex++;
      const description = boardDescription(card);
      const check = checks.card(index+1,card.title,description,card.proof);
      originals.set(card,{...card,description,checked:check.checked,panelId:'panel-'+(index+1)});
      panels.push(panel({...card.proof,check,title:card.title,description},index,true,true));
    }
    const original = id => originals.get(catalog.get(id).item);
    const drawing = board ? renderBoard(graph,original,hand) : renderEnd(graph,original,hand);
    sections.push(['End to end', 'Follow a request from the person who starts it to its result.', drawing, ' end-page']);
  }
  return sections.map(([name, summary, content, extraClass = ''], index) => {
    const n = index + 1;
    const position = `${n} of ${sections.length}${n < sections.length ? ' · scroll down for the next' : ''}`;
    return `<section class="diagram-page${extraClass}" aria-labelledby="page-${n}">
      <div class="page-heading">
        <span class="page-number" aria-hidden="true">${n}</span>
        <h2 id="page-${n}">${text(name)}</h2>
        <p class="page-summary">${summary}</p>
        <p class="page-position">${position}</p>
      </div>
      ${content}
    </section>`;
  }).join('\n');
}

export async function renderPage({ project, part, pages }, version, agreed = [], look = {}) {
  const hand = look.style === 'by-hand';
  const classes = [look.colour === 'light' && 'light', hand && 'by-hand'].filter(Boolean).join(' ');
  const checks = makeCardChecks(agreed);
  const firstCards = part.cards.map((card, index) => card.status === 'missing' ? card : {
    ...card, check: checks.card(index + 1, card.title, card.description, card),
  });
  const [css, font, license, overviewCss, checkCss, lookCss, controlsCss, handCss, handTypeCss, handRoutedCss] = await Promise.all([
    readFile(new URL('./diagram.css', import.meta.url), 'utf8'),
    readFile(new URL(hand ? '../assets/fonts/PatrickHand.ttf' : '../assets/fonts/Outfit.woff2', import.meta.url), 'base64'),
    readFile(new URL(hand ? '../assets/fonts/PatrickHand-OFL.txt' : '../assets/fonts/Outfit-OFL.txt', import.meta.url), 'utf8'),
    part.overview ? readFile(new URL('./overview.css', import.meta.url), 'utf8') : '',
    readFile(new URL('./card-checks.css', import.meta.url), 'utf8'),
    readFile(new URL('./looks.css', import.meta.url), 'utf8'),
    readFile(new URL('./look-controls.css', import.meta.url), 'utf8'),
    hand ? readFile(new URL('./hand-ink.css', import.meta.url), 'utf8') : '',
    hand ? readFile(new URL('./hand-type.css', import.meta.url), 'utf8') : '',
    hand ? readFile(new URL('./hand-routed.css', import.meta.url), 'utf8') : '',
  ]);
  let hint = 'Select a card to see the file and its lines.';
  let cards;
  if (part.overview) {
    cards = `<div class="flow overview">${firstCards.map(overviewCard).join('\n')}</div>`;
    hint = part.cards.some(card => card.status === 'found') ? 'Select a card with a file to see its lines.' : '';
  } else {
    cards = partFlow(firstCards);
  }
  const panels = firstCards.flatMap((card, index) => card.status === 'missing' ? [] : [panel(card, index)]);
  const content = pages ? scrollingSections(part, pages, cards, panels, checks, hand) : `<h2>${text(part.name)}</h2>
    ${hint ? `<p class="hint">${hint}</p>` : ''}
    ${cards}`;
  const styles = ['scrolling.css', 'page-shapes.css'];
  if (pages?.frontend) styles.push('frontend.css');
  if (pages?.backend) styles.push('backend.css');
  if (pages?.endToEnd) styles.push('end.css');
  if (pages?.endToEnd?.board) styles.push('board.css');
  if (pages?.deeper && Object.keys(pages.deeper).length > 0) styles.push('deeper.css');
  const scrollCss = pages ? (await Promise.all(styles.map(file =>
    readFile(new URL(file, import.meta.url), 'utf8')))).join('\n') : '';
  return `<!doctype html>
<html lang="en"${classes ? ` class="${classes}"` : ''}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${text(project)} — ${text(part.name)}</title>
  <style>
    @font-face {
      font-family: ${hand ? "'Patrick Hand'" : 'Outfit'};
      src: url(data:font/${hand ? 'ttf' : 'woff2'};base64,${font}) format('${hand ? 'truetype' : 'woff2'}');
      font-weight: ${hand ? '400' : '100 900'};
    }
    ${css}${overviewCss}${scrollCss}${checkCss}${lookCss}${controlsCss}${hand ? handInkCss + handCss + handTypeCss + handRoutedCss : ''}
  </style>
</head>
<body>
  <header>${look.links ?? ''}<h1>${text(project)} <span>— how it works inside</span></h1>${version ? renderDiagramStamp(version) : ''}</header>
  <main${pages ? ' class="scrolling"' : ''}>
    ${checkStrip(checks.finish())}${content}
  </main>
  ${panels.join('\n')}
  <template id="${hand ? 'patrick-hand' : 'outfit'}-license"><pre>${text(license)}</pre></template>
</body>
</html>
`;
}

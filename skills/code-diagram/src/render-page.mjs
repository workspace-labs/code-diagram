import { readFile } from 'node:fs/promises';
import { makeCardChecks } from './card-checks.mjs';
import { checkBanner, checkBannerStyle, checkMark, checkNote } from './check-drawing.mjs';
import { boardCardTilesCss, handInkCss } from './hand-ink.mjs';
import { registerPart } from './part-panel-order.mjs';
import { boardContext } from './part-board-frame.mjs';
import { renderGraphBoard } from './graph-boards.mjs';
import { renderLaneBoard } from './lane-boards.mjs';
import { endCatalog } from './end-model.mjs';
import { renderBoard } from './board-drawing.mjs';
import { boardDescription } from './board-model.mjs';
import { renderEnd } from './end-drawing.mjs';
import { branchList } from './end-elements.mjs';
import { inspectArrowLines } from './arrow-evidence.mjs';
import { sealDrawing } from './drawing-integrity.mjs';
import { darkNameRecord } from './look-set.mjs';
import { renderDiagramStamp, skillVersion } from './diagram-stamp.mjs';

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

function panel(card, index, hasEndCopy = false, boardOnly = false, closeTarget, copies = []) {
  const number = index + 1;
  const rows = card.lines.map((line, offset) =>
    `<span class="source-line"><span class="line-number">${card.startLine + offset}</span><code>${text(line)}</code></span>`
  );
  // Both entry points share the source excerpt, but Close must return to the
  // exact card the reader opened, including its copy on End to end.
  const endClose = hasEndCopy
    ? `<a class="close end-close" id="end-panel-${number}" href="#end-card-${number}" aria-label="Close panel and return to End to end">×</a>`
    : '';
  const copyCloses = copies.map(id =>
    `<a class="close copy-close" id="copy-panel-${id}" href="#copy-card-${id}" aria-label="Close panel and return to this board item">×</a>`
  ).join('');
  return `<aside class="panel" id="panel-${number}" tabindex="-1" aria-labelledby="name-${number}" data-fingerprint="${card.check.fingerprint}">
    <a class="close" href="#${closeTarget ?? ((boardOnly ? 'end-' : '') + 'card-' + number)}" aria-label="Close panel and return to card">×</a>${endClose}${copyCloses}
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

function scrollingSections(part, pages, overview, panels, checks, hand, record, cite, origins) {
  let cardIndex = part.cards.length;
  // Identity distinguishes two boxes even when their titles and evidence match.
  const originals = new Map();
  const catalog = pages.endToEnd ? endCatalog(pages).boxes : new Map();
  const graph = pages.endToEnd;
  const board = graph?.board;
  const boardRefs = board ? [...board.people, board.screen.caption, ...board.screen.columns.flatMap(c => c.items),
    board.brainCaption, ...board.side, ...board.data, board.dataCaption, ...board.written, ...board.numbers].filter(Boolean) : [];
  const compactItems = new Set([...boardRefs, ...(graph?.nodes.map(n => n.id) ?? [])].map(ref => catalog.get(ref).item));
  const details = [];
  const returns = new Map();
  const copies = new Map();
  // `role` goes into the agreement fingerprint; `place` is saved for the reader.
  function register(index, item, title, description, page, boardOnly = false, role, place = role, keyOwner) {
    const number = index + 1;
    if (item.projectSpans) (origins.claims ??= {})[number] = item.projectSpans;
    const check = checks.card(number, title, description || title, item.proof, role, page, keyOwner);
    const keyReading = check.keyWords && [originals.get(keyOwner).number, check.keyWords];
    record(number, page, item.proof, check.claim, place, keyReading);
    originals.set(item, { ...item, title, description: description || item.proof.file, number, checked: check.checked, panelId: 'panel-' + number });
    details.push({ index, item, title, description: description || title, check, boardOnly });
  }
  const overviewSummary = part.cards.some(card => card.status === 'found')
    ? 'The parts found in the code. Select a card with a file to see its lines.'
    : 'The parts checked in this project.';
  const sections = [[part.name, overviewSummary, overview]];
  for (const [kind, name] of shapes) {
    if (pages[kind]) registerPart(kind, pages[kind], (item, title, words, role, place, keyOwner) => {
      if (kind === 'frontend' && role?.[0] === 'frontend:opens' && !item.label) (origins.opens ??= []).push(cardIndex + 1);
      register(cardIndex++, item, title, words, name, false, role, place, keyOwner);
    });
  }
  // End to end cards keep the numbers issued before any part was opened deeper.
  for (const card of board?.cards ?? []) {
    register(cardIndex++, card, card.title, boardDescription(card), 'End to end', true);
    // End to end's optional quiet lines and tags are part of its own drawing.
    originals.get(card).description = boardDescription(card);
  }
  // Each part takes every fifth number after the last ordinary card, so
  // opening or closing one deeper page cannot shift another page's functions.
  const deeperDrawings = new Map();
  for (const [offset, [kind, name]] of shapes.entries()) {
    if (!pages.deeper?.[kind]) continue;
    let index = cardIndex + offset;
    deeperDrawings.set(kind, functionGroups(pages.deeper[kind], item => {
      register(index, item, item.name, item.description, name + ' · deeper');
      const { number, checked } = originals.get(item);
      index += shapes.length;
      return `<a class="shape-box" id="card-${number}" href="#panel-${number}"><span class="box-title">${text(item.name)}</span><span class="box-description">${text(item.description)}</span>${checkMark(checked)}</a>`;
    }));
  }
  for (const [offset, [kind, name, summary]] of shapes.entries()) {
    if (!pages[kind]) continue;
    const options = pages.boards?.[kind] ?? {};
    const extra = options.extra ?? [];
    // Separate number space for new evidence: opening another part deeper or
    // editing a different board cannot renumber the reader's agreements.
    extra.forEach((item, i) => register(100000 + offset * 100 + i, item, item.title, item.description, name));
    const context = boardContext(originals, returns, hand, copies, html => panels.push(html));
    const draw = kind === 'frontend' || kind === 'database' ? renderGraphBoard : renderLaneBoard;
    sections.push([name, summary, draw(kind, pages[kind], options, context)]);
    context.checkExtras(extra);
    if (deeperDrawings.has(kind)) {
      sections.push([name + ' · deeper', "Opened on request: the functions that do this part's work, file by file.", deeperDrawings.get(kind)]);
    }
  }
  for (const {index, item, title, description, check, boardOnly} of details) {
    panels.push(panel({ ...item.proof, title, description, check }, index, compactItems.has(item) || boardOnly, boardOnly, returns.get(item), copies.get(item)));
  }
  if (graph) {
    const original = id => originals.get(catalog.get(id).item);
    // An arrow can cite its own lines instead of a box's. Save those lines so a
    // later check sees when the code behind the arrow changes.
    const title = ref => (catalog.has(ref) && original(ref)?.title) || ref;
    const arrows = [...graph.edges, ...(board ? [...board.entries, ...board.starts] : [])];
    for (const { from, to, proof } of arrows) if (proof) cite(from, to, title(from), title(to), proof);
    const drawing = board ? renderBoard(graph,original,hand) : renderEnd(graph,original,hand);
    sections.push(['End to end', 'Follow a request from the person who starts it to its result.', drawing + branchList(graph, original), ' end-page']);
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

export async function renderPage({ project, part, pages, privateNames, maskRows, pathFingerprints, folder, keyedLocation, wordOrigins }, version, agreed = [], look = {}) {
  const hand = look.style === 'by-hand';
  const classes = [look.colour === 'light' && 'light', hand && 'by-hand'].filter(Boolean).join(' ');
  const checks = makeCardChecks(agreed);
  const firstCards = part.cards.map((card, index) => card.status === 'missing' ? card : {
    ...card, check: checks.card(index + 1, card.title, card.description, card, undefined, part.name),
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
  // The panel already holds its title, fingerprint and redacted source. Save only
  // what a later comparison cannot recover from those visible lines.
  const pageBoxes = new Map();
  const unseen = {};
  const roles = {};
  const readerClaims = {};
  const keyReadings = {};
  const functions = {};
  const copies = [];
  const letters = {};
  const usedMasks = new Map();
  const connections = [];
  function keepMasks(file, start, count) {
    const masks = maskRows?.get(file);
    if (!masks) return;
    for (let n = start; n < start + count; n++) {
      if (!masks.has(n)) continue;
      if (!usedMasks.has(file)) usedMasks.set(file, new Map());
      usedMasks.get(file).set(n, masks.get(n));
    }
  }
  function record(number, page, proof, claim, role, keyReading) {
    if (!pageBoxes.has(page)) pageBoxes.set(page, []);
    pageBoxes.get(page).push(number);
    readerClaims[number] = claim;
    if (keyReading) keyReadings[number] = keyReading;
    if (role) roles[number] = role;
    if (proof.functionEnd) functions[number] = proof.functionEnd;
    if (proof.repeated) copies.push(number);
    const bodyLetters = proof.unseen ? proof.openingLetters : proof.letters;
    if (bodyLetters !== undefined) letters[number] = bodyLetters;
    if (proof.unseen) unseen[number] = proof.unseen;
    const count = proof.functionLineCount ?? proof.lines.length;
    keepMasks(proof.file, proof.startLine, count);
  }
  // The arrow has its own ends and redraw advice, even when a box cites these lines.
  function cite(fromRef, toRef, from, to, proof) {
    if (connections.some(arrow => arrow.ends[0] === fromRef && arrow.ends[1] === toRef)) return;
    connections.push({ ends: [fromRef, toRef], from, to, file: proof.file, startLine: proof.startLine, lines: proof.lines,
      around: proof.around, ...(proof.maskedAround && { maskedAround: proof.maskedAround }), repeated: Boolean(proof.repeated), ...(proof.letters !== undefined && { letters: proof.letters }) });
    keepMasks(proof.file, proof.startLine, proof.lines.length);
  }
  firstCards.forEach((card, index) => {
    if (card.status !== 'missing') record(index + 1, part.name, card, card.check.claim);
  });
  const panels = firstCards.flatMap((card, index) => card.status === 'missing' ? [] : [panel(card, index)]);
  const origins = { ...wordOrigins };
  const content = pages ? scrollingSections(part, pages, cards, panels, checks, hand, record, cite, origins) : `<h2>${text(part.name)}</h2>
    ${hint ? `<p class="hint">${hint}</p>` : ''}
    ${cards}`;
  const pageKeyNames = (pages?.keys ?? []).map(row => row.key.title);
  // The Keys page names and the privateNames list stay apart, so a later
  // comparison hides exactly what this drawing hid. Boxes whose lines stood more
  // than once in their file are listed: a copy found later cannot prove a move.
  const comparison = { skillVersion, pathFingerprints, pages: [...pageBoxes], keys: pageKeyNames, pageKeys: true, tails: {},
    masks: Array.from(usedMasks, ([file, rows]) => [file, [...rows]]), copies, readerClaims };
  if (wordOrigins || Object.keys(origins).length) comparison.wordOrigins = origins;
  if (look.drawingId) comparison.drawingId = look.drawingId;
  if (Object.keys(unseen).length) comparison.unseen = unseen;
  if (privateNames?.length) comparison.privateNames = privateNames;
  if (Object.keys(keyReadings).length) comparison.keyReadings = keyReadings;
  if (Object.keys(roles).length) comparison.roles = roles;
  if (connections.length) comparison.connections = connections;
  if (Object.keys(functions).length) comparison.functions = functions;
  // Letter fingerprints of boxes and arrows with hidden values, tied to the
  // folder they were drawn in.
  if (Object.keys(letters).length) comparison.letters = letters;
  const hiddenGuard = Object.values(functions).some(fn => fn.headLetters !== undefined || fn.tailLetters !== undefined);
  const privateEvidence = hiddenGuard || Object.keys(letters).length || pathFingerprints?.some(entry => typeof entry === 'object') ||
    connections.some(arrow => arrow.letters !== undefined || arrow.maskedAround);
  if (privateEvidence && folder) comparison.folder = folder;
  // A wholly public drawing needs no identifying tag. It still records which
  // scheme to use if a second reading introduces its first hidden letters.
  if (keyedLocation) comparison.keyedLocation = privateEvidence ? keyedLocation : true;
  const styles = ['scrolling.css', 'page-shapes.css'];
  if (pages?.frontend) styles.push('frontend.css');
  if (pages?.backend) styles.push('backend.css');
  if (pages) styles.push('end.css', 'board.css');
  if (pages?.deeper && Object.keys(pages.deeper).length > 0) styles.push('deeper.css');
  const scrollCss = pages ? (await Promise.all(styles.map(file =>
    readFile(new URL(file, import.meta.url), 'utf8')))).join('\n') : '';
  const boardPenCss = hand && pages?.endToEnd?.board
    ? await readFile(new URL('./board-hand.css', import.meta.url), 'utf8') + boardCardTilesCss()
    : '';
  const boardStyles = [];
  if (pages && shapes.some(([kind]) => pages[kind])) boardStyles.push('part-board.css');
  if (pages?.backend || pages?.api || pages?.keys) boardStyles.push('lane-board.css');
  if (pages?.frontend || pages?.database) boardStyles.push('graph-boards.css');
  const boardCss = (await Promise.all(boardStyles.map(file =>
    readFile(new URL(file, import.meta.url), 'utf8')))).join('\n');
  return sealDrawing(inspectArrowLines(`<!doctype html>
<html lang="en"${classes ? ` class="${classes}"` : ''}>
<head>
  <meta charset="utf-8">${darkNameRecord(look.darkName)}
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${text(project)} — ${text(part.name)}</title>
  <style>
    @font-face {
      font-family: ${hand ? "'Patrick Hand'" : 'Outfit'};
      src: url(data:font/${hand ? 'ttf' : 'woff2'};base64,${font}) format('${hand ? 'truetype' : 'woff2'}');
      font-weight: ${hand ? '400' : '100 900'};
    }
    ${css}${overviewCss}${scrollCss}${boardPenCss}${checkCss}${lookCss}${controlsCss}${hand ? handInkCss + handCss + handTypeCss + handRoutedCss : ''}${boardCss}
  </style>
${checkBannerStyle}
</head>
<body>
  <header>${look.links ?? ''}<h1>${text(project)} <span>— how it works inside</span></h1>${version ? renderDiagramStamp(version) : ''}</header>
  <main${pages ? ' class="scrolling"' : ''}>
    ${checkBanner(checks.finish())}${content}
  </main>
  ${panels.join('\n')}
  <template id="source-comparison">${text(JSON.stringify(comparison))}</template>
  <template id="${hand ? 'patrick-hand' : 'outfit'}-license"><pre>${text(license)}</pre></template>
</body>
</html>
`, connections));
}

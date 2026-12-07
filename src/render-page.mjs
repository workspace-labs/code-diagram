import { readFile } from 'node:fs/promises';

function text(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function cardRow(cards, firstIndex, total) {
  const links = cards.map((card, offset) => {
    const number = firstIndex + offset + 1;
    return `<a class="card${number === total ? ' last-card' : ''}" id="card-${number}" href="#panel-${number}">
        <span class="card-title">${text(card.title)}</span>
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
        ${words}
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

function panel(card, index) {
  const number = index + 1;
  const rows = card.lines.map((line, offset) =>
    `<span class="source-line"><span class="line-number">${card.startLine + offset}</span><code>${text(line)}</code></span>`
  );
  return `<aside class="panel" id="panel-${number}" tabindex="-1" aria-labelledby="name-${number}">
    <a class="close" href="#card-${number}" aria-label="Close panel and return to card">×</a>
    <h2 id="name-${number}">${text(card.title)}</h2>
    <p class="file">${text(card.file)}</p>
    <section><h3>What the agent says it does</h3><p>${text(card.description)}</p></section>
    <section><h3>The real lines</h3><p class="file">Copied from the file, lines ${card.startLine} to ${card.endLine}${card.hiddenLines ? '. Secret letters were hidden in these lines.' : ''}</p>
      <pre tabindex="0" aria-label="Numbered source lines">${rows.join('\n')}</pre>
    </section>
  </aside>`;
}

export async function renderPage({ project, part }) {
  const [css, font, license, overviewCss] = await Promise.all([
    readFile(new URL('./diagram.css', import.meta.url), 'utf8'),
    readFile(new URL('../docs/fonts/Outfit.woff2', import.meta.url), 'base64'),
    readFile(new URL('../docs/fonts/Outfit-OFL.txt', import.meta.url), 'utf8'),
    part.overview ? readFile(new URL('./overview.css', import.meta.url), 'utf8') : '',
  ]);
  let hint = 'Select a card to see the file and its lines.';
  let cards;
  if (part.overview) {
    cards = `<div class="flow overview">${part.cards.map(overviewCard).join('\n')}</div>`;
    hint = part.cards.some(card => card.status === 'found') ? 'Select a card with a file to see its lines.' : '';
  } else {
    cards = partFlow(part.cards);
  }
  const panels = part.cards.flatMap((card, index) => card.status === 'missing' ? [] : [panel(card, index)]);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${text(project)} — ${text(part.name)}</title>
  <style>
    @font-face {
      font-family: Outfit;
      src: url(data:font/woff2;base64,${font}) format('woff2');
      font-weight: 100 900;
    }
    ${css}${overviewCss}
  </style>
</head>
<body>
  <header><h1>${text(project)} <span>— how it works inside</span></h1></header>
  <main>
    <h2>${text(part.name)}</h2>
    ${hint ? `<p class="hint">${hint}</p>` : ''}
    ${cards}
  </main>
  ${panels.join('\n')}
  <template id="outfit-license"><pre>${text(license)}</pre></template>
</body>
</html>
`;
}

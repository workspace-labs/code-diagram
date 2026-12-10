// The comparison record already holds the cited words behind an arrow. If an
// ordinary card does not show them, give the owner a panel to inspect them.
import { escape } from './part-board-frame.mjs';

const link = '<p class="hint"><a id="arrow-lines-link" class="file" href="#arrow-lines">Read the saved lines behind the arrows</a></p>';
const oldPanel = /<aside class="panel arrow-evidence" id="arrow-lines"[^>]*>[\s\S]*?<\/aside>/u;
const card = /<aside class="panel" id="panel-\d+"[^>]*>[\s\S]*?<\/aside>/gu;
const row = /<span class="source-line"><span class="line-number">(\d+)<\/span><code>([^<]*)<\/code><\/span>/gu;
const decode = text => text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');

export function inspectArrowLines(html, entries) {
  if (!entries) {
    const saved = html.match(/<template id="source-comparison">([^<]+)<\/template>/u);
    if (!saved || !saved[1].includes('"connections":')) return html;
    entries = JSON.parse(decode(saved[1])).connections;
  }
  if (!entries?.length) return html;
  const inPanels = new Set();
  for (const [panel] of html.matchAll(card)) {
    const file = decode(panel.match(/<p class="file">([^<]*)<\/p>/u)[1]);
    for (const [, n, text] of panel.matchAll(row)) inPanels.add(JSON.stringify([file, Number(n), decode(text)]));
  }
  const extra = entries.filter(({ file, startLine, lines }) => lines.some((text, i) =>
    !inPanels.has(JSON.stringify([file, startLine + i, text]))));
  const original = html.replace(link, '').replace(oldPanel, '');
  if (!extra.length) return original;
  const sections = extra.map(({ from, to, file, startLine, lines }) => {
    const rows = lines.map((text, i) => '<span class="source-line"><span class="line-number">' +
      (startLine + i) + '</span><code>' + escape(text) + '</code></span>');
    return '<section><h3>' + escape(from) + ' → ' + escape(to) + '</h3><p class="file">' + escape(file) +
      '</p><pre tabindex="0" aria-label="Numbered source lines">' + rows.join('\n') + '</pre></section>';
  });
  const panel = '<aside class="panel arrow-evidence" id="arrow-lines" tabindex="-1" aria-labelledby="arrow-lines-title">' +
    '<a class="close" href="#arrow-lines-link" aria-label="Close panel and return to End to end">×</a>' +
    '<h2 id="arrow-lines-title">Saved lines behind the arrows</h2>' + sections.join('') + '</aside>';
  return original.replace(/(<section class="diagram-page end-page"[^>]*>\s*<div class="page-heading">[\s\S]*?<\/div>)/u,
    heading => heading + link).replace('</main>', () => '</main>' + panel);
}

import { readFileSync } from 'node:fs';
import { lineChangeSentence } from './change-pen-line-note.mjs';

const stylesheet = readFileSync(new URL('./change-pen-panel.css', import.meta.url), 'utf8');
const codeRow = '<span class="source-line now-line">';
const penRow = '<span class="source-line now-line change-pen-code">';
const circle = '<svg class="change-pen-code-circle" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
  '<path d="M51 2 C78 1 96 1 98 6 Q99.5 11 99.2 35 L99.2 65 Q99.2 89 98 95 C96 99 68 99 48 98 C24 99 6 99 2 94 Q.6 89 .6 68 L.6 29 Q.4 9 2 6 C5 1 30 1 51 2 C63 2 71 3 78 4"/></svg>';
const pairPattern = /<p class="file">Line (\d+)<\/p><pre tabindex="0" aria-label="The line before and now">[\s\S]*?<\/pre>/gu;
const noteStart = '<p class="change-pen-panel-note">';

export function addChangePenPanel(panel, change, numbers) {
  if (!numbers.length) return panel;
  const start = change.newStartLine ?? change.startLine;
  const badges = '<span class="change-pen-panel-numbers">' + numbers.map(number =>
    '<b class="change-pen-number">' + number + '</b>').join(' ') + '</span>';
  return panel.replace(/<section class="what-changed">[\s\S]*?<\/section>/u, block =>
    block.replace(pairPattern, (pair, line) => {
      const index = Number(line) - start;
      const sentence = lineChangeSentence(change.was[index], change.now[index], change.hiddenChangedLines?.has(Number(line)));
      return pair.replace(codeRow, penRow).replace('</code></span></pre>', '</code>' + circle + '</span></pre>') +
        noteStart + badges + '<span>This is the line. ' + sentence + '</span></p>';
    }));
}

export function addChangePenPanelStyles(html) {
  return html.includes(noteStart)
    ? html.replace('</head>', () => '<style id="change-pen-panel">' + stylesheet + '</style></head>')
    : html;
}

export function removeChangePenPanel(html) {
  return html.replace(/<style id="change-pen-panel">[^<]*<\/style>/u, '')
    .replaceAll(penRow, codeRow).replaceAll(circle, '')
    .replace(/<p class="change-pen-panel-note">[\s\S]*?<\/p>/gu, '');
}

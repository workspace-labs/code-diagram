import { addChangePenNotes, removeChangePenNotes } from './change-pen-notes.mjs';
import { addChangePenPanel, addChangePenPanelStyles, removeChangePenPanel } from './change-pen-panel.mjs';

function collectDetails(changes, placements) {
  const numbers = new Map();
  const rows = new Map();
  for (const { proof, number, target } of placements) {
    if (numbers.has(proof)) {
      numbers.get(proof).push(number);
      continue;
    }
    numbers.set(proof, [number]);
    const box = changes.get(proof);
    const start = box.newStartLine ?? box.startLine;
    for (const line of box.lineNumbers) {
      const key = box.file + '\0' + line;
      if (!rows.has(key)) rows.set(key, {
        file: box.file, line, before: box.was[line - start], after: box.now[line - start],
        hiddenChanged: box.hiddenChangedLines?.has(line), boxes: [],
      });
      rows.get(key).boxes.push({ number, target, title: box.title, page: box.page });
    }
  }
  return { numbers, rows: [...rows.values()] };
}

export function addChangePenDetails(html, changes, placements, guidance, panelPattern) {
  if (!placements.length) return html;
  const { numbers, rows } = collectDetails(changes, placements);
  const instruction = placements.length === 1 ? 'Follow pen note 1 on the page.'
    : 'Follow the pen notes 1 to ' + placements.length + ' on the pages.';
  const withPanels = html.replace(panelPattern, (panel, n) => {
    const proof = Number(n);
    return numbers.has(proof) ? addChangePenPanel(panel, changes.get(proof), numbers.get(proof)) : panel;
  });
  const withGuidance = withPanels.replace(/(<section class="comparison-guidance">[\s\S]*?)(<\/p><\/section>)/u,
    (_, start, close) => start + ' ' + instruction + close);
  const sharedGuidance = guidance.map((line, i) => i === guidance.length - 1 ? line + ' ' + instruction : line);
  return addChangePenNotes(addChangePenPanelStyles(withGuidance), rows, sharedGuidance);
}

export function removeChangePenDetails(html) {
  return removeChangePenNotes(removeChangePenPanel(html));
}

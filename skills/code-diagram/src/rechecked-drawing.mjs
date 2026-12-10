import { anchorNumber, anchorPattern, panelPattern, shiftCardRange, sourceRow, text } from './marked-drawing.mjs';
import { checkMark, checkNote, checkStrip } from './check-drawing.mjs';
import { sealDrawing } from './drawing-integrity.mjs';

function recheckedPanel(panel, box) {
  const start = box.newStartLine;
  const last = start + box.visibleLineCount - 1;
  const excerpt = box.now.slice(0, box.visibleLineCount).map((line, i) => sourceRow(start + i, text(line))).join('\n');
  return panel.replace(/(?: data-rechecked)? tabindex="-1"/u, ' data-rechecked tabindex="-1"')
    .replace(/data-fingerprint="[a-f0-9]+"/u, 'data-fingerprint="' + box.fingerprint + '"')
    .replace(checkMark(false), checkMark(true))
    .replace(/Copied from the file, lines \d+ to \d+([^<]*)<\/p>/u, (_, extra) =>
      'Copied from the file, lines ' + start + ' to ' + last + extra.replace('. Secret letters were hidden in these lines.', '') +
      (box.nowHidden ? '. Secret letters were hidden in these lines.' : '') + '</p>')
    .replace(/(<pre tabindex="0" aria-label="Numbered source lines">)[\s\S]*?<\/pre>/u, (_, open) => open + excerpt + '</pre>')
    .replace(/<p class="check-note">[^<]*<\/p>/u, checkNote(true, true));
}

export function acceptedBaseline(original, accepted) {
  let html = original.replace(panelPattern, (panel, n) =>
    accepted.has(Number(n)) ? recheckedPanel(panel, accepted.get(Number(n))) : panel);
  html = html.replace(anchorPattern, (anchor, attrs, inner) => {
    const box = accepted.get(anchorNumber(attrs));
    if (!box) return anchor;
    const updated = shiftCardRange(inner, box.newStartLine - box.startLine).replace(checkMark(false), checkMark(true))
      .replace('<i role="img" aria-label="File found only" class="board-dot found-only"></i>',
        '<i role="img" aria-label="Checked" class="board-dot checked"></i>');
    return '<a ' + attrs + '>' + updated + '</a>';
  });
  const gained = [...accepted.values()].filter(box => !box.checked).length;
  html = html.replace(/<div class="check-strip"><b class="check-count [^"]+">(\d+) OF (\d+) CHECKED<[\s\S]*?<\/div>/u,
    (_, checked, total) => checkStrip({ checked: Number(checked) + gained, total: Number(total) }));
  html = html.replace(/(<template id="source-comparison">)([^<]*)(<\/template>)/u, (_, open, json, close) => {
    const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
    // An earlier hidden value could still appear elsewhere after this check.
    const risks = new Map((record.pastMaskRisks ?? []).map(shape => [JSON.stringify(shape), shape]));
    for (const box of accepted.values()) {
      const previous = record.recheckedMasks?.[box.number] ?? record.masks?.find(([file]) => file === box.file)?.[1] ?? [];
      for (const [n, mask] of previous) {
        if (n < box.startLine || n >= box.startLine + box.was.length) continue;
        for (const shape of mask.risks ?? []) risks.set(JSON.stringify(shape), shape);
      }
      record.recheckedMasks ??= {};
      record.recheckedMasks[box.number] = box.maskRows;
      const tail = box.now.slice(box.visibleLineCount);
      if (tail.length) record.tails[box.number] = tail;
      // The agreed lines are the new baseline. Whether they now stand twice in
      // their file decides whether a later copy can prove a move.
      if (Array.isArray(record.copies)) {
        record.copies = record.copies.filter(n => n !== box.number);
        if (box.repeatedNow) record.copies.push(box.number);
      }
      // The agreed lines' letters, when they hold hidden values: in the folder
      // they were read in they prove a later move; elsewhere nothing can.
      if (record.letters) delete record.letters[box.number];
      if (box.lettersNow !== undefined) {
        record.letters ??= {};
        record.letters[box.number] = box.lettersNow;
        if (box.lettersNow && box.folder && !record.folder) record.folder = box.folder;
      }
    }
    if (risks.size) record.pastMaskRisks = [...risks.values()];
    return open + text(JSON.stringify(record)) + close;
  });
  return sealDrawing(html);
}

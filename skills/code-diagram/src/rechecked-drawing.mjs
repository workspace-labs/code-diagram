import { anchorNumber, anchorPattern, panelPattern, shiftCardRange, sourceRow, text } from './marked-drawing.mjs';
import { checkMark, checkNote, updateCheckBanner } from './check-drawing.mjs';
import { inspectArrowLines } from './arrow-evidence.mjs';
import { sealDrawing } from './drawing-integrity.mjs';

function recheckedPanel(panel, box) {
  const start = box.newStartLine;
  const last = start + Math.min(box.now.length, box.visibleLineCount) - 1;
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
    const range = box.now.length === 1 ? 'line ' + box.newStartLine : 'lines ' + box.newStartLine + '–' + (box.newStartLine + box.now.length - 1);
    const located = box.was.length === box.now.length ? shiftCardRange(inner, box.newStartLine - box.startLine)
      : inner.replace(/(<span class="file">[^<]* · )lines? \d+(?:–\d+)?(<\/span>)/u, '$1' + range + '$2');
    const updated = located.replace(checkMark(false), checkMark(true))
      .replace('<i role="img" aria-label="File found only" class="board-dot found-only"></i>',
        '<i role="img" aria-label="Checked" class="board-dot checked"></i>');
    return '<a ' + attrs + '>' + updated + '</a>';
  });
  const gained = [...accepted.values()].filter(box => !box.checked).length;
  html = updateCheckBanner(html, gained);
  html = html.replace(/(<template id="source-comparison">)([^<]*)(<\/template>)/u, (_, open, json, close) => {
    const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
    // An earlier hidden value could still appear elsewhere after this check.
    const risks = new Map((record.pastMaskRisks ?? []).map(shape => [JSON.stringify(shape), shape]));
    for (const box of accepted.values()) {
      if (box.claim) {
        record.readerClaims ??= {};
        record.readerClaims[box.number] = box.claim;
      }
      const previous = record.recheckedMasks?.[box.number] ?? record.masks?.find(([file]) => file === box.file)?.[1] ?? [];
      for (const [n, mask] of previous) {
        // The new mask already protects the same proven spelling. Keep a
        // historical shape when the old value rotated or its proof was lost.
        if (n < box.startLine || n >= box.startLine + box.was.length || box.retainedMaskLines?.has(n)) continue;
        for (const shape of mask.risks ?? []) risks.set(JSON.stringify(shape), shape);
      }
      record.recheckedMasks ??= {};
      record.recheckedMasks[box.number] = box.maskRows;
      // Changed whole functions need a deeper redraw. An accepted packet
      // contains only rows the updated panel displays.
      delete record.tails[box.number];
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
        if (box.lettersNow && box.folder && !record.folder) {
          record.folder = box.folder;
          if (box.keyedLocation) record.keyedLocation = box.keyedLocation;
        }
      }
    }
    if (risks.size) record.pastMaskRisks = [...risks.values()];
    return open + text(JSON.stringify(record)) + close;
  });
  return sealDrawing(inspectArrowLines(html));
}

import { readFileSync } from 'node:fs';
import { graphBadgeStyles } from './graph-badge-styles.mjs';
import { sealDrawing, unsealMarkedDrawing } from './drawing-integrity.mjs';
import { allAgreed, checkMark, checkNote, checkStrip } from './check-drawing.mjs';
import { guidanceLines, hasNewFiles, newFileGuidance, noteSentence, panelGuidance, unverifiedLine } from './comparison-guidance.mjs';
import { addChangePen, removeChangePen } from './change-pen.mjs';
import { addChangePenDetails, removeChangePenDetails } from './change-pen-details.mjs';
import { connectionLines } from './connection-comparison.mjs';
import { writeMarkedRowMasks } from './source-mask-words.mjs';

const styles = readFileSync(new URL('./marked-drawing.css', import.meta.url), 'utf8');
const legend = '<li class="changed-key"><i aria-hidden="true"></i>Changed since the drawing</li>';
const panelPattern = /<aside class="panel" id="panel-(\d+)"[^>]*>[\s\S]*?<\/aside>/gu;
const anchorPattern = /<a ([^>]+)>([\s\S]*?)<\/a>/gu;
const stripPattern = /<div class="check-strip"[^>]*>[\s\S]*?<\/div>/u;
const markPattern = /<span class="check-mark (?:checked|found-only)">[^<]*<\/span>/u;
const changedMark = '<span class="check-mark changed">CHANGED</span>';
const lostMark = '<span class="check-mark changed">FILE MOVED OR GONE</span>';
const changedPanelMark = '<span class="check-mark changed">CHANGED SINCE THE DRAWING</span>';
const dotPattern = /<i role="img" aria-label="(?:Checked|File found only)" class="board-dot (?:checked|found-only)"><\/i>/u;
const markedDot = '<i role="img" aria-label="Changed" class="board-dot changed"></i><small class="board-tag changed-tag">changed</small>';

export { anchorNumber, shiftCardRange, sourceRow, text, panelPattern, anchorPattern };

const lostDot = markedDot.replace('aria-label="Changed"', 'aria-label="File moved or gone"')
  .replace('>changed</small>', '>FILE MOVED OR GONE</small>');

function text(value) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function guidePanel(mark, kind) {
  return mark + '<p class="mark-guidance">' + panelGuidance[kind] + '</p>';
}

function sourceRow(label, safeCode, current = false) {
  return '<span class="source-line' + (current ? ' now-line' : '') + '"><span class="line-number">' +
    label + '</span><code>' + safeCode + '</code></span>';
}

function sourceRows(html, replaceRow) {
  return html.replace(/<span class="source-line(?: now-line)?"><span class="line-number">(\d+)<\/span><code>([^<]*)<\/code><\/span>/gu,
    (row, n, code) => replaceRow(row, Number(n), code));
}

// Store just the offset. Source text and the agreement fingerprint stay in the
// panel, so removing a comparison restores the original drawing exactly.
function shiftRows(panel, delta) {
  return sourceRows(panel, (row, n) => row.replace('>' + n + '</span>', '>' + (n + delta) + '</span>'))
    .replace(/(Copied from the file, lines )(\d+) to (\d+)/u,
      (_, prefix, first, last) => prefix + (Number(first) + delta) + ' to ' + (Number(last) + delta));
}

function relocatePanel(panel, box) {
  const delta = box.newStartLine - box.startLine;
  if (!delta) return panel;
  const note = box.estimated ? 'Possible new location' : 'Lines moved';
  return shiftRows(panel, delta)
    .replace(' tabindex="-1"', ' data-line-shift="' + delta + '" tabindex="-1"')
    .replace('<pre tabindex="0" aria-label="Numbered source lines">', '<p class="line-location">' +
      note + '. This block was at line ' + box.startLine + (box.estimated ? ' and may now start at line ' : ', now at line ') + box.newStartLine + '.</p>$&');
}

function lostPanel(panel, box) {
  return panel.replace(' tabindex="-1"', ' data-before="' + (box.checked ? 'checked' : 'found-only') + '" tabindex="-1"')
    .replace(markPattern, guidePanel(lostMark, 'lost'))
    .replace('<h3>The real lines</h3>', '<h3>The lines as they were</h3>')
    .replace(/<p class="check-note">[^<]*<\/p>/u, '<p class="check-note">These saved lines could not be found now.</p>');
}

function markPanel(panel, change) {
  const start = change.newStartLine ?? change.startLine;
  const delta = start - change.startLine;
  const shorter = change.now.length < change.was.length;
  const differences = new Set(change.lineNumbers);
  // A range fingerprint cannot identify an individual changed line or word.
  const notes = change.note ? ['<p class="change-note">' + text(noteSentence[change.note]) + '</p>'] : [];
  const pairs = notes.concat(change.lineNumbers.map(n => {
    const i = n - start;
    return '<p class="file">Line ' + n + '</p><pre tabindex="0" aria-label="The line before and now">' +
      sourceRow('was', change.was[i] === null ? 'Previous line was not saved.' : text(change.was[i])) + '\n' + sourceRow('now', text(change.now[i]), true) + '</pre>';
  }));
  const locationNote = change.estimated ? 'Compared at a possible new location.' : 'Compared at the saved line numbers.';
  // A guard comparison names a region, not a changed source line.
  const location = change.note === 'head' || change.note === 'boundary' ? '' : '<p>' + locationNote + '</p>';
  // Keep the saved excerpt intact when some rows disappeared. Showing it
  // under a current-lines heading would give deleted rows new line numbers.
  const remaining = shorter && change.now.length
    ? '<h3>The current lines</h3><pre tabindex="0" aria-label="Current source lines">' +
      change.now.slice(0, change.visibleLineCount).map((line, i) => sourceRow(start + i, text(line), true)).join('\n') + '</pre>' : '';
  const block = '<section class="what-changed"><h3>What changed</h3>' + (change.now.length ? location : '') + pairs.join('') + remaining + '</section>';
  const note = change.checked
    ? 'A fresh agent agreed with this box before the change. Nobody has read it since.'
    : 'Nobody checked the words above before the change. Nobody has read the changed lines since.';
  if (shorter) {
    return panel.replace(' tabindex="-1"', ' data-before="' + (change.checked ? 'checked' : 'found-only') + '" tabindex="-1"')
      .replace(markPattern, guidePanel(changedPanelMark, change.endMoved ? 'function' : change.now.length ? 'changed' : 'empty'))
      .replace('<section><h3>The real lines</h3>', () => block + '<section><h3>The lines as they were</h3>')
      .replace(/<p class="check-note">[^<]*<\/p>/u, '<p class="check-note">' + note + '</p>');
  }
  const positioned = delta ? relocatePanel(panel, change) : panel;
  const updated = sourceRows(positioned, (row, n) => differences.has(n)
    ? sourceRow(n, text(change.now[n - start]), true) : row);
  const currentExcerpt = updated.replace(/(<p class="file">Copied from the file, lines [^<]*?)(\. Secret letters were hidden in these lines\.)?<\/p>/u,
    (_, prefix, hidden = '') => {
      if (typeof change.nowHidden !== 'boolean' || change.nowHidden === Boolean(hidden)) return prefix + hidden + '</p>';
      return prefix + (change.nowHidden ? '. Secret letters were hidden in these lines.' : '') +
        '<!--previously-' + (hidden ? 'hidden' : 'clear') + '--></p>';
    });
  return currentExcerpt.replace(' tabindex="-1"', ' data-before="' + (change.checked ? 'checked' : 'found-only') + '" tabindex="-1"')
    .replace(markPattern, guidePanel(changedPanelMark, change.endMoved ? 'function' : 'changed'))
    .replace('<section><h3>The real lines</h3>', () => block + '<section><h3>The real lines, as they are now</h3>')
    .replace(/<p class="check-note">[^<]*<\/p>/u, '<p class="check-note">' + note + '</p>');
}

function anchorNumber(attrs) {
  const target = attrs.match(/\bhref="#(?:(?:copy-|end-)?panel|columns)-(\d+)(?:-\d+)?"/u);
  return target && Number(target[1]);
}

function shiftCardRange(inner, delta) {
  if (!delta) return inner;
  return inner.replace(/(<span class="file">[^<]* · lines? )(\d+)(?:–(\d+))?(<\/span>)/u,
    (_, prefix, first, last, end) => prefix + (Number(first) + delta) +
      (last ? '–' + (Number(last) + delta) : '') + end);
}

function markAnchors(html, changes, missing, relocated) {
  return html.replace(anchorPattern, (anchor, attrs, inner) => {
    const id = anchorNumber(attrs);
    const box = changes.get(id) ?? relocated.get(id);
    if (!box) return anchor;
    if (box.newStartLine !== undefined && box.now.length === box.was.length) inner = shiftCardRange(inner, box.newStartLine - box.startLine);
    if (!changes.has(id)) return '<a ' + attrs + '>' + inner + '</a>';
    // A wire can open the same proof. Its arrow and label stay as drawn.
    if (!markPattern.test(inner) && !dotPattern.test(inner)) return anchor;
    if (box.now && box.now.length < box.was.length) {
      inner = inner.replace(/<span class="file">([^<]* · )(lines? \d+(?:–\d+)?<\/span>)/u,
        '<span class="file saved-range">$1saved $2');
    }
    const lost = missing.has(anchorNumber(attrs));
    return '<a ' + attrs + ' data-changed>' + inner.replace(markPattern, lost ? lostMark : changedMark)
      .replace(dotPattern, lost ? lostDot : markedDot) + '</a>';
  });
}

function markLegends(html) {
  // Columns can live outside their page in a CSS-only overlay.
  const columnsChanged = /<aside class="gb-columns"[^>]*>(?:(?!<\/aside>)[\s\S])*? data-changed>/u.test(html);
  return html.replace(/<section class="diagram-page\b[\s\S]*?(?=<section class="diagram-page\b|<\/main>)/gu, page => {
    if (!page.includes(' data-changed>') && !(columnsChanged && page.includes('id="part-database"'))) return page;
    return page.replace(/(<div class="part-key board-frame">[\s\S]*?<ul>|<ul class="end-key"[^>]*>)([\s\S]*?)<\/ul>/u,
      (_, start, entries) => start + entries + legend + '</ul>');
  });
}

export function arrowParagraph(arrows) {
  const lines = arrows ? connectionLines(arrows) : [];
  return lines.length ? '<p class="changed-arrows">' + lines.map(text).join('<br>') + '</p>' : '';
}

// The strip notes that have no panel of their own. Every look of one marked set
// must carry the same notes as the current comparison.
export const stripNotesPattern = /<p class="(?:changed-arrows|unchecked-functions)">[\s\S]*?<\/p>/gu;
export function stripNotes(html) {
  const strip = html.match(stripPattern)?.[0] ?? '';
  return (strip.match(stripNotesPattern) ?? []).join('');
}

function markStrip(html, changes, lost, newFiles, notice, guidance, arrows, unverified) {
  const main = html.slice(0, html.indexOf('</main>'));
  const primary = new Set(Array.from(main.matchAll(/\bid="((?:end-)?card-\d+)"/gu), m => m[1]));
  function boxLinks(boxes, caption) {
    if (!boxes.length) return '';
    const links = boxes.map(({ number, title }) => {
      const id = ['card-', 'end-card-'].find(prefix => primary.has(prefix + number)) ?? 'panel-';
      return '<a href="#' + id + number + '">' + text(title) + '</a>';
    });
    return '<p>' + caption + ' · ' + links.join(' · ') + '</p>';
  }
  return html.replace(stripPattern, strip => {
    const [, originalChecked, total] = strip.match(/>(\d+) OF (\d+) CHECKED</u);
    const affected = [...changes, ...lost];
    if (affected.length) {
      const stillChecked = Number(originalChecked) - affected.filter(box => box.checked).length;
      const counts = [];
      if (changes.length) counts.push(changes.length + ' CHANGED');
      if (lost.length) counts.push(lost.length + ' FILE MOVED OR GONE');
      counts.push(stillChecked + ' OF ' + total + ' STILL CHECKED');
      const summary = '<b class="check-count changed">' + counts.join(' · ') + '</b>' +
        boxLinks(changes, changes.length === 1 ? 'Changed box' : 'Changed boxes') + boxLinks(lost, 'File moved or gone');
      // A 0.2.0 file may use the old wording under the integrity seal.
      const corrected = /agreed with 1 card\.|The other 1 shows FILE FOUND ONLY/u.test(strip);
      // Restore the exact original wording when checking a sealed marked drawing.
      const wording = (corrected ? ' data-singular-count' : '') + (strip.includes('<p>' + allAgreed + '</p>') ? ' data-read-lines' : '');
      strip = strip.replace('<div class="check-strip">', '<div class="check-strip" data-before-count="' + originalChecked + '"' + wording + '>')
        .replace(/<b class="check-count [^"]+">[^<]*<\/b><p>[^<]*<\/p>/u, () => summary);
    }
    if (newFiles.length) {
      const lines = newFiles.map(text);
      if (hasNewFiles(newFiles)) lines[0] += ' <span class="new-file-guidance">' + newFileGuidance + '</span>';
      const list = '<p class="new-files">' + lines.join('<br>') + '</p>';
      strip = strip.replace('</div>', () => list + '</div>');
    }
    // An arrow has no panel to mark. Its change is listed in the strip instead.
    const arrowNote = arrowParagraph(arrows);
    if (arrowNote) strip = strip.replace('</div>', () => arrowNote + '</div>');
    // Every look names the boxes whose evidence could not be fully checked.
    if (unverified.length) {
      const note = boxLinks(unverified, text(unverifiedLine(unverified))).replace('<p>', '<p class="unchecked-functions">');
      strip = strip.replace('</div>', () => note + '</div>');
    }
    if (notice) strip = strip.replace('</div>', () => '<p class="privacy-note">' + text(notice) + '</p></div>');
    return guidance.length ? strip + '<section class="comparison-guidance"><h2>What to do now</h2>' +
      guidance.map(line => '<p>' + line + '</p>').join('') + '</section>' : strip;
  });
}

export function markDrawing(html, changes, comparedDate, { moved = [], lost = [], newFiles = [], notice = '', keepDate = false, arrows, unverified = [] } = {}) {
  const arrowCount = arrows ? arrows.changed.length + arrows.lost.length + arrows.unsaved + (arrows.unverified?.length ?? 0) : 0;
  if (!changes.length && !moved.length && !lost.length && !newFiles.length && !keepDate && !arrowCount && !unverified.length) return html;
  const byNumber = boxes => new Map(boxes.map(box => [box.number, box]));
  const differences = byNumber(changes);
  const missing = byNumber(lost);
  const relocated = byNumber(moved);
  const unchecked = byNumber(unverified.filter(box => box.ordinary));
  let marked = markLegends(markAnchors(html, byNumber([...changes, ...lost]), missing, relocated));
  marked = marked.replace(panelPattern, (panel, n) => {
    const id = Number(n);
    if (differences.has(id)) return markPanel(panel, differences.get(id));
    if (missing.has(id)) return lostPanel(panel, missing.get(id));
    if (unchecked.has(id)) return panel.replace(markPattern, mark => guidePanel(mark, 'unverified'));
    if (!relocated.has(id)) return panel;
    return relocatePanel(panel, relocated.get(id)).replace(markPattern, mark => guidePanel(mark, 'moved'));
  });
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(comparedDate + 'T00:00:00Z'));
  const guidance = guidanceLines(changes, moved, lost, newFiles, undefined, arrows, unverified);
  const result = markStrip(marked, changes, lost, newFiles, notice, guidance, arrows, unverified)
    .replace(/(<p class="hint file" id="diagram-stamp"[^>]*>[^<]*)<\/p>/u,
      (_, stamp) => stamp + '<span class="comparison-date"> Compared again on ' + date + '.</span></p>')
    .replace('</head>', () => '<style id="comparison-colours">' + styles + '\n' + graphBadgeStyles(marked) + '</style></head>');
  const placements = [];
  const withBoardPen = addChangePen(result, differences, anchorNumber, placements);
  const detailed = addChangePenDetails(withBoardPen, differences, placements, guidance, panelPattern);
  return sealDrawing(writeMarkedRowMasks(detailed, changes), true);
}

// The visible "was" rows are the saved evidence. Two small attributes preserve
// the original agreements, so checking a marked diagram never resets its baseline.
export function originalDrawing(html) {
  if (!html.includes('<style id="comparison-colours">')) return html;
  const before = new Map();
  const shifts = new Map();
  let original = removeChangePen(removeChangePenDetails(unsealMarkedDrawing(html))).replace(panelPattern, (panel, n) => {
    panel = panel.replace(/<p class="mark-guidance">[^<]*<\/p>/u, '');
    const status = panel.match(/ data-before="(checked|found-only)"/u);
    const shift = panel.match(/ data-line-shift="(-?\d+)"/u);
    if (shift) shifts.set(Number(n), Number(shift[1]));
    function restoreLocation(body) {
      if (!shift) return body;
      return shiftRows(body, -Number(shift[1])).replace(shift[0], '')
        .replace(/<p class="line-location">[^<]*<\/p>/u, '');
    }
    if (!status) return restoreLocation(panel);
    const checked = status[1] === 'checked';
    before.set(Number(n), checked);
    const was = new Map();
    const restored = panel.replace(/<section class="what-changed">([\s\S]*?)<\/section>/u, (_, block) => {
      if (panel.includes('<h3>The lines as they were</h3>')) return '';
      for (const row of block.matchAll(/<p class="file">Line (\d+)<\/p><pre[^>]*><span class="source-line"><span class="line-number">was<\/span><code>([^<]*)<\/code>/gu)) {
        was.set(Number(row[1]), row[2]);
      }
      return '';
    });
    return restoreLocation(sourceRows(restored, (row, line) => was.has(line) ? sourceRow(line, was.get(line)) : row))
      .replace(status[0], '').replace(changedPanelMark, checkMark(checked)).replace(lostMark, checkMark(checked))
      .replace('<h3>The lines as they were</h3>', '<h3>The real lines</h3>')
      .replace('. Secret letters were hidden in these lines.<!--previously-clear-->', '')
      .replace('<!--previously-hidden-->', '. Secret letters were hidden in these lines.')
      .replace('<h3>The real lines, as they are now</h3>', '<h3>The real lines</h3>')
      .replace(/<p class="check-note">[^<]*<\/p>/u, checkNote(checked, panel.includes(' data-rechecked')));
  });
  original = original.replace(anchorPattern, (anchor, attrs, inner) => {
    const shift = shifts.get(anchorNumber(attrs));
    if (shift) inner = shiftCardRange(inner, -shift);
    if (!attrs.endsWith(' data-changed')) return shift ? '<a ' + attrs + '>' + inner + '</a>' : anchor;
    inner = inner.replace(/<span class="file saved-range">([^<]* · )saved (lines? \d+(?:–\d+)?<\/span>)/u,
      '<span class="file">$1$2');
    const checked = before.get(anchorNumber(attrs));
    const dot = '<i role="img" aria-label="' + (checked ? 'Checked' : 'File found only') +
      '" class="board-dot ' + (checked ? 'checked' : 'found-only') + '"></i>';
    return '<a ' + attrs.slice(0, -' data-changed'.length) + '>' + inner.replace(markedDot, dot).replace(lostDot, dot).replace(changedMark, checkMark(checked)).replace(lostMark, checkMark(checked)) + '</a>';
  });
  return original.replace(stripPattern, strip => {
    if (!strip.includes(' data-before-count=')) return strip
      .replace(/<p class="new-files">[\s\S]*?<\/p>/u, '').replace(/<p class="changed-arrows">[\s\S]*?<\/p>/u, '')
      .replace(/<p class="unchecked-functions">[\s\S]*?<\/p>/u, '')
      .replace(/<p class="privacy-note">[^<]*<\/p>/u, '');
    const checked = Number(strip.match(/data-before-count="(\d+)"/u)[1]);
    const total = Number(strip.match(/ OF (\d+) STILL CHECKED</u)[1]);
    return checkStrip({ checked, total, legacyWording: !strip.includes(' data-singular-count'), oldComplete: !strip.includes(' data-read-lines') });
  }).replace(/<section class="comparison-guidance">[\s\S]*?<\/section>/u, '')
    .replaceAll(legend, '').replace(/<span class="comparison-date">[^<]*<\/span>/u, '')
    .replace(/<style id="comparison-colours">[^<]*<\/style>/u, '');
}

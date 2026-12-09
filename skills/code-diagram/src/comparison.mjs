import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { removeChangePenPanel } from './change-pen-panel.mjs';
import { guidanceLines, newFileGuidance } from './comparison-guidance.mjs';
import { codePaths, newFileReport, noInventory } from './code-inventory.mjs';
import { readPrivateNames } from './key-names.mjs';
import { createRedactor } from './redact-part.mjs';
import { savedMasks } from './comparison-masks.mjs';
import { directoryIdentity, readSource } from './project-source.mjs';
import { indexSource, locateRange } from './source-ranges.mjs';
import { validPath } from './read-part.mjs';
import { Refusal } from './refusal.mjs';

const recordPattern = /<template id="source-comparison">([^<]*)<\/template>/u;
const panelPattern = /<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu;
const rows = /<span class="source-line"><span class="line-number">(\d+)<\/span><code>([^<]*)<\/code><\/span>/gu;

function decode(text) {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}

// Navigation and styles differ across looks. Compare just the parts that
// supplied the evidence and restore any previous marks before calling here.
export function sameEvidence(leftHtml, rightHtml, { ignoreGuidance = false } = {}) {
  // Earlier marks have the same evidence without the owner's guidance.
  // Both source files are independently integrity-checked before comparison.
  const evidence = panel => ignoreGuidance && panel
    ? removeChangePenPanel(panel).replace(/<p class="mark-guidance">[^<]*<\/p>/gu, '') : panel;
  const record = leftHtml.match(recordPattern)?.[0];
  if (!record || record !== rightHtml.match(recordPattern)?.[0]) return false;
  const rightPanels = rightHtml.matchAll(panelPattern);
  for (const [panel] of leftHtml.matchAll(panelPattern)) {
    if (evidence(panel) !== evidence(rightPanels.next().value?.[0])) return false;
  }
  return rightPanels.next().done;
}

function unreadable() {
  return new Refusal('The saved lines in this diagram could not be read. Draw the diagram again before comparing its boxes.');
}

function readBoxes(html, record) {
  const pages = new Map();
  if (!Array.isArray(record?.pages) || !Array.isArray(record.keys) ||
      !record.keys.every(key => typeof key === 'string') || !record.tails) throw unreadable();
  for (const entry of record.pages) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) throw unreadable();
    for (const n of entry[1]) pages.set(n, entry[0]);
  }
  const boxes = [];
  for (const [panel, id, body] of html.matchAll(panelPattern)) {
    const number = Number(id);
    const page = pages.get(number);
    const title = body.match(/<h2 id="name-\d+">([^<]*)<\/h2>/u);
    const file = body.match(/<p class="file">([^<]*)<\/p>/u);
    const description = body.match(/<h3>What the agent says it does<\/h3><p>([^<]*)<\/p>/u);
    const proof = panel.match(/data-fingerprint="([0-9a-f]{64})"/u);
    const lines = [...body.matchAll(rows)];
    const startLine = Number(lines[0]?.[1]);
    if (!description || !proof || !page || !title || !file || !validPath(decode(file[1])) || !Number.isSafeInteger(startLine) ||
        startLine < 1 || lines.some((row, i) => Number(row[1]) !== startLine + i)) throw unreadable();
    const tail = record.tails[id] ?? [];
    if (!Array.isArray(tail) || !tail.every(line => typeof line === 'string')) throw unreadable();
    boxes.push({
      number, description: decode(description[1]), proof: proof[1], title: decode(title[1]), file: decode(file[1]), page, startLine, visibleLineCount: lines.length,
      checked: body.includes('<span class="check-mark checked">CHECKED</span>'),
      was: [...lines.map(row => decode(row[2])), ...tail],
    });
    pages.delete(number);
  }
  if (pages.size) throw unreadable();
  return boxes.sort((a, b) => a.number - b.number);
}

function comparisonMessage(changes, moved, lost, newFiles, notice) {
  const lines = [];
  const oneLine = text => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  const label = (box, i) => `${i + 1}. ${oneLine(box.page)} — ${oneLine(box.title)} — ${box.file}`;
  if (changes.length) {
    lines.push(changes.length + (changes.length === 1 ? ' box has' : ' boxes have') + ' changed since this diagram was drawn.');
    for (const [i, box] of changes.entries()) {
      const locations = (box.lineNumbers.length === 1 ? 'line ' : 'lines ') + box.lineNumbers.join(', ');
      lines.push(label(box, i) + ', ' + locations + (box.estimated ? ' (possible new location).' : '.'));
    }
  }
  if (moved.length) {
    lines.push(moved.length + (moved.length === 1 ? ' box has' : ' boxes have') + ' the same lines at new line numbers.');
    for (const [i, box] of moved.entries()) {
      lines.push(label(box, i) + ', was at line ' + box.startLine + ', now at line ' + box.newStartLine + '.');
    }
  }
  if (lost.length) {
    lines.push('File moved or gone for ' + lost.length + (lost.length === 1 ? ' box.' : ' boxes.'));
    for (const [i, box] of lost.entries()) lines.push(label(box, i) + '.');
  }
  lines.push(...newFiles);
  if (notice) lines[0] += ' ' + notice;
  lines.push(...guidanceLines(changes, moved, lost, newFiles, newFileGuidance));
  return lines.join('\n') || 'This diagram still matches the code.';
}

const olderMessage = 'An older code-diagram drew this file. You can still open it and read its saved lines. ' +
  'Draw it again once to check and mark exactly which boxes changed. ' + noInventory;

export async function compareDrawing(projectFolder, html, { forReader = false } = {}) {
  assertDrawingIntact(html);
  const found = html.match(recordPattern);
  if (!found) {
    const message = html.includes('data-fingerprint=') || html.includes('id="diagram-stamp"')
      ? olderMessage
      : 'This diagram cannot be compared because it has no readable comparison record.';
    return { changes: [], legacy: true, message };
  }

  let record, privateNames;
  try {
    record = JSON.parse(decode(found[1]));
    privateNames = readPrivateNames(record);
  } catch {
    throw unreadable();
  }
  if (!record?.skillVersion) return { changes: [], legacy: true, message: olderMessage };
  const boxes = readBoxes(html, record);
  const root = await realpath(projectFolder);
  const files = new Map();
  for (const file of new Set(boxes.map(box => box.file))) {
    const source = await readSource(root, file);
    if (source.lines) files.set(file, source.lines);
    else if (source.problem !== 'does not exist in the project.') {
      throw new Refusal('A file named by a box could not be read inside this project. The comparison could not finish.');
    }
  }
  if (boxes.length && !files.size) return { refused: true, message: 'This is a diagram of another project.' };

  const redactor = await createRedactor(projectFolder, {
    privateNames, pages: { keys: record.keys.map(title => ({ key: { title } })) },
  });
  const projectPaths = privateNames?.length ? await codePaths(root, redactor.observeSettings) : undefined;
  for (const [file, lines] of files) redactor.observe(lines.join('\n'), file);

  const identity = forReader ? await directoryIdentity(root) : undefined;
  const masks = await savedMasks(record, boxes, files, root, redactor);
  const sources = new Map();
  for (const [file, raw] of files) sources.set(file, indexSource(masks.visibleLines(file, raw)));

  const changes = [];
  const moved = [];
  const lost = [];
  for (const box of boxes) {
    const { file, startLine, was } = box;
    const source = sources.get(file);
    const location = source && locateRange(source, was, startLine);
    // The public spelling can stay the same when a hidden span changes shape.
    // Compare only the coarse descriptors already used by the hiding step.
    const hiddenChangedLines = new Set();
    if (location) {
      for (const [offset] of was.entries()) {
        const row = location.start + offset;
        if (masks.hiddenChange(box, offset, row, source.lines[row])) hiddenChangedLines.add(row + 1);
      }
    }
    const exact = location?.exact && !hiddenChangedLines.size;
    if (exact && location.start + 1 === startLine) continue;
    const safeBox = {
      ...box, description: redactor.hide(box.description), file: redactor.hide(file), title: redactor.hide(box.title), page: redactor.hide(box.page),
      was: was.map(redactor.hide),
    };
    if (!location) {
      lost.push(safeBox);
      continue;
    }
    const newStartLine = location.start + 1;
    const now = source.lines.slice(location.start, location.start + was.length);
    if (exact) {
      moved.push({ ...safeBox, newStartLine, now });
      continue;
    }
    const lineNumbers = [];
    const missingContext = masks.missingContext(box);
    for (let i = 0; i < was.length; i++) {
      const same = now[i] === was[i];
      if (same && !hiddenChangedLines.has(newStartLine + i)) continue;
      lineNumbers.push(newStartLine + i);
      if (!same && now[i] && masks.hideLine(file, location.start + i, now[i], was[i], missingContext)) now[i] = '[hidden]';
    }
    const reader = {};
    if (forReader) {
      const raw = files.get(file).slice(location.start, location.start + was.length);
      const concealed = raw.some((line, i) => line !== now[i]);
      reader.fingerprint = createHash('sha256').update(JSON.stringify([
        box.number, box.proof, box.page, box.title, box.description, file, newStartLine, now,
        concealed ? [identity, raw] : null,
      ])).digest('hex');
      reader.maskRows = masks.currentMasks(box, newStartLine, now, raw, identity);
    }
    changes.push({ ...reader,
      ...safeBox, newStartLine, estimated: newStartLine !== startLine, now, lineNumbers, hiddenChangedLines,
      nowHidden: now.slice(0, box.visibleLineCount).some((line, i) => line !== files.get(file)[location.start + i]),
    });
  }

  // An old public label may since have become a credential in the project.
  // Such a file must not be republished with that label in its stored baseline.
  function assertSafeForOutput(oldHtml) {
    const body = oldHtml.split('<body>')[1]?.split('<template id="source-comparison">')[0] ?? '';
    const content = body.replace(/<style>[\s\S]*?<\/style>/gu, '');
    const containsSecret = text => redactor.hide(text) !== text;
    for (const [, value] of content.matchAll(/>([^<>]+)</gu)) {
      if (containsSecret(decode(value))) throw new Refusal('This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.');
    }
    // Some board references and accessible labels appear only in attributes.
    for (const [tag] of content.matchAll(/<[a-z][^<>]*>/gu)) {
      for (const [, value] of tag.matchAll(/\s[\w:-]+="([^"]*)"/gu)) {
        if (containsSecret(decode(value))) throw new Refusal('This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.');
      }
    }
    if (boxes.some(box => box.was.some(containsSecret)) || record.keys.some(containsSecret)) {
      throw new Refusal('This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.');
    }
  }
  const newFiles = await newFileReport(root, record.pathFingerprints, redactor, masks.hideName, projectPaths);
  const notice = masks.notice;
  const message = comparisonMessage(changes, moved, lost, newFiles, notice);
  return { changes, moved, lost, newFiles, notice, message, keepDate: Boolean(record.recheckedMasks), legacy: false, assertSafeForOutput };
}

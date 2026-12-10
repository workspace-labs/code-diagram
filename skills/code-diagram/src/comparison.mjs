import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { removeChangePenPanel } from './change-pen-panel.mjs';
import { guidanceLines, newFileGuidance, noteSentence, unverifiedLine } from './comparison-guidance.mjs';
import { codePaths, newFileReport, noInventory } from './code-inventory.mjs';
import { compareConnections, connectionLines, readConnections } from './connection-comparison.mjs';
import { functionEnd } from './function-end.mjs';
import { readPrivateNames } from './key-names.mjs';
import { createRedactor } from './redact-part.mjs';
import { savedMasks } from './comparison-masks.mjs';
import { directoryIdentity, readSource } from './project-source.mjs';
import { boardPlace, ownerLocationKey } from './board-roles.mjs';
import { indexSource, locateRange, repeatedRange, showsHidden } from './source-ranges.mjs';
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

// Boxes that show one whole function: from 0.5.0 the record names them with a
// fingerprint of the lines after each function; earlier drawings draw them as
// deeper-page boxes and saved nothing after them.
function functionBoxes(html, record) {
  if (record.functions === undefined) {
    return new Map(Array.from(html.matchAll(/<a class="shape-box" id="card-(\d+)"/gu), match => [Number(match[1]), undefined]));
  }
  const entries = record.functions && typeof record.functions === 'object' && !Array.isArray(record.functions)
    ? Object.entries(record.functions) : [];
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const valid = saved => saved && typeof saved === 'object' && hex(saved.tail) && count(saved.count) &&
    (saved.head === undefined ? saved.before === undefined : hex(saved.head) && count(saved.before)) &&
    savedLetters(saved.headLetters) && savedLetters(saved.tailLetters);
  if (record.functions === null || entries.some(([n, saved]) => !/^\d+$/u.test(n) || !valid(saved))) throw unreadable();
  return new Map(entries.map(([n, saved]) => [Number(n), saved]));
}

const hex = value => typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);
const savedLetters = value => value === undefined || value === null || hex(value);

// From 0.5.0 a box with hidden letters keeps a fingerprint of its real lines,
// tied to the folder it was drawn in (null when the folder was unknown).
function readLetters(record) {
  if (record.folder !== undefined && !hex(record.folder)) throw unreadable();
  if (record.letters === undefined) return new Map();
  const entries = record.letters && typeof record.letters === 'object' && !Array.isArray(record.letters) ? Object.entries(record.letters) : null;
  if (!entries || entries.some(([n, value]) => !/^\d+$/u.test(n) || value === undefined || !savedLetters(value))) throw unreadable();
  return new Map(entries.map(([n, value]) => [Number(n), value]));
}

const fingerprint = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');


// From 0.5.0 the record lists the boxes whose lines stood more than once in their
// file. An older record cannot say, so no copy elsewhere proves a move for it.
function movableBoxes(record) {
  if (record.copies === undefined) return () => false;
  if (!Array.isArray(record.copies) || !record.copies.every(Number.isSafeInteger)) throw unreadable();
  const copies = new Set(record.copies);
  return number => !copies.has(number);
}

// 0.4.0 saved the privateNames list among the Keys page names. Read those names
// as listed only, which hides at least as much as the drawing did.
function pageKeyNames(record, privateNames) {
  if (record.pageKeys === true) return record.keys;
  return record.keys.filter(title => !privateNames?.includes(title));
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
    const role = record.roles?.[id];
    boxes.push({
      number, description: decode(description[1]), proof: proof[1], title: decode(title[1]), file: decode(file[1]), page, startLine, visibleLineCount: lines.length,
      ...(Array.isArray(role) && { role }),
      checked: body.includes('<span class="check-mark checked">CHECKED</span>'),
      was: [...lines.map(row => decode(row[2])), ...tail],
    });
    pages.delete(number);
  }
  if (pages.size) throw unreadable();
  return boxes.sort((a, b) => a.number - b.number);
}

function comparisonMessage(changes, moved, lost, newFiles, notice, arrows, unverified = []) {
  const lines = [];
  const oneLine = text => text.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  const label = (box, i) => `${i + 1}. ${oneLine(box.page)} — ${oneLine(box.title)} — ${box.file}`;
  if (changes.length) {
    lines.push(changes.length + (changes.length === 1 ? ' box has' : ' boxes have') + ' changed since this diagram was drawn.');
    for (const [i, box] of changes.entries()) {
      if (box.note) {
        lines.push(label(box, i) + '. ' + noteSentence[box.note]);
        continue;
      }
      const locations = (box.lineNumbers.length === 1 ? 'line ' : 'lines ') + box.lineNumbers.join(', ');
      lines.push(label(box, i) + ', ' + locations + (box.estimated ? ' (possible new location).' : '.') +
        (box.endMoved ? ' This function may have grown or shrunk.' : ''));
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
  lines.push(...connectionLines(arrows));
  if (unverified.length) {
    lines.push(unverifiedLine(unverified));
    for (const [i, box] of unverified.entries()) lines.push(label(box, i) + '.');
  }
  lines.push(...newFiles);
  if (notice) lines[0] += ' ' + notice;
  lines.push(...guidanceLines(changes, moved, lost, newFiles, newFileGuidance, arrows, unverified));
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
  const { arrows, unsaved } = readConnections(record, html, unreadable);
  const root = await realpath(projectFolder);
  const files = new Map();
  for (const file of new Set([...boxes, ...arrows].map(box => box.file))) {
    const source = await readSource(root, file);
    if (source.lines) files.set(file, source.lines);
    else if (source.problem !== 'does not exist in the project.') {
      throw new Refusal('A file named by a box could not be read inside this project. The comparison could not finish.');
    }
  }
  if (boxes.length && !boxes.some(box => files.has(box.file))) return { refused: true, message: 'This is a diagram of another project.' };

  const redactor = await createRedactor(projectFolder, {
    privateNames, pages: { keys: pageKeyNames(record, privateNames).map(title => ({ key: { title } })) },
  });
  const projectPaths = privateNames?.length ? await codePaths(root, redactor.observeSettings) : undefined;
  for (const [file, lines] of files) redactor.observe(lines.join('\n'), file);

  const identity = forReader ? await directoryIdentity(root) : undefined;
  const folderIdentity = await directoryIdentity(root);
  const sameFolder = Boolean(folderIdentity) && record.folder === fingerprint(folderIdentity);
  const masks = await savedMasks(record, [...boxes, ...arrows], files, root, redactor);
  const sources = new Map();
  for (const [file, raw] of files) sources.set(file, indexSource(masks.visibleLines(file, raw)));

  const functions = functionBoxes(html, record);
  const letters = readLetters(record);
  const canMove = movableBoxes(record);
  // In the folder it was drawn in, the real lines at `start` prove they are the
  // saved ones. Anywhere else nothing can prove it.
  function compareLetters(saved, raw) {
    if (!saved || !record.folder) return 'missingLetters';
    if (!folderIdentity) return 'unknownFolder';
    if (!sameFolder) return 'folder';
    return fingerprint([folderIdentity, raw]) === saved ? 'same' : 'different';
  }
  const windowLetters = (saved, file, start, length) => compareLetters(saved, files.get(file).slice(start, start + length));
  const unverified = [];
  const currentOwners = new Map();
  const changes = [];
  const moved = [];
  const lost = [];
  for (const box of boxes) {
    const { file, startLine, was } = box;
    const source = sources.get(file);
    const saved = letters.get(box.number);
    const hidden = saved !== undefined || showsHidden(was);
    let location = source && locateRange(source, was, startLine, { canMove: canMove(box.number) });
    // Lines with hidden values can look the same as other lines once hidden: they
    // count as moved only when their real letters prove it.
    if (location?.exact && location.start !== startLine - 1 && hidden && windowLetters(saved, file, location.start, was.length) !== 'same') {
      location = locateRange(source, was, startLine, { canMove: false });
    }
    // The portable mask can locate a shape change even in another folder.
    const hiddenChangedLines = new Set();
    if (location) {
      for (const [offset] of was.entries()) {
        const row = location.start + offset;
        if (masks.hiddenChange(box, offset, row, source.lines[row])) hiddenChangedLines.add(row + 1);
      }
    }
    const windowSame = Boolean(location?.exact) && !hiddenChangedLines.size;
    const whole = location && functions.has(box.number)
      ? functionEnd(was, source.lines, location.start, functions.get(box.number), windowSame, files.get(file), compareLetters) : undefined;
    // A matching public window can hide a rotation. Older boxes without a
    // letter fingerprint still have only their portable mask to compare.
    const bodyLetters = windowSame && !whole?.moved && saved !== undefined
      ? windowLetters(saved, file, location.start, was.length) : 'same';
    const hiddenChanged = bodyLetters === 'different';
    const reason = bodyLetters === 'same' ? whole?.unverified : bodyLetters;
    if (reason && !hiddenChanged) {
      unverified.push({ number: box.number, title: redactor.hide(box.title), page: redactor.hide(box.page),
        file: redactor.hide(file), ordinary: !whole, reason });
    }
    const endMoved = Boolean(whole && (whole.moved || hiddenChanged));
    const exact = windowSame && !endMoved && !hiddenChanged;
    // A saved board location names an owner as it stood when drawn. Only give
    // its current line to a reader when its unique cited evidence still holds.
    const ownerKey = forReader && ownerLocationKey(box);
    if (ownerKey && exact && canMove(box.number) && (!hidden || windowLetters(saved, file, location.start, was.length) === 'same')) {
      const raw = files.get(file);
      if (!repeatedRange(raw, raw.slice(location.start, location.start + was.length))) {
        currentOwners.set(ownerKey, location.start + 1);
      }
    }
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
      // An unproven copy elsewhere is compared in full: it may be another copy.
      const same = now[i] === was[i] && !location.unproven;
      if (same && !hiddenChangedLines.has(newStartLine + i)) continue;
      lineNumbers.push(newStartLine + i);
      if (!same && now[i] && masks.hideLine(file, location.start + i, now[i], was[i], missingContext)) now[i] = '[hidden]';
    }
    // When only the lines after a function changed, or only a hidden value, the
    // tool knows no changed line and no old words: it says so and shows none.
    const rangeNote = hiddenChanged ? (whole ? 'hidden' : 'hiddenBox') : whole?.note;
    const note = !lineNumbers.length ? rangeNote : undefined;
    const reader = {};
    if (endMoved) reader.endMoved = true;
    else if (forReader) {
      const raw = files.get(file).slice(location.start, location.start + was.length);
      const concealed = raw.some((line, i) => line !== now[i]);
      reader.fingerprint = createHash('sha256').update(JSON.stringify([
        box.number, box.proof, box.page, box.title, box.description, file, newStartLine, now,
        concealed ? [identity, raw] : null,
      ])).digest('hex');
      reader.maskRows = masks.currentMasks(box, newStartLine, now, raw, identity);
    }
    // A second reading makes these lines the new baseline; whether they now stand
    // twice decides whether a later copy can prove a move.
    // After a second reading the new lines' letters prove later moves, in this folder only.
    const rawNow = files.get(file).slice(location.start, location.start + was.length);
    const concealedNow = rawNow.some((line, i) => line !== source.lines[location.start + i]);
    const ownFolder = folderIdentity && (sameFolder || record.folder === undefined);
    const lettersNow = concealedNow ? (ownFolder ? fingerprint([folderIdentity, rawNow]) : null) : undefined;
    changes.push({ ...reader, ...(note && { note }), lettersNow, ...(ownFolder && { folder: fingerprint(folderIdentity) }),
      repeatedNow: repeatedRange(files.get(file), rawNow),
      ...safeBox, newStartLine, estimated: newStartLine !== startLine, now, lineNumbers, hiddenChangedLines,
      nowHidden: now.slice(0, box.visibleLineCount).some((line, i) => line !== files.get(file)[location.start + i]),
    });
  }

  if (forReader) {
    for (const box of changes) box.place = boardPlace(box.role, currentOwners);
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
    // The lines around arrows and after functions are saved as fingerprints only.
    if ([...boxes, ...arrows].some(box => box.was.some(containsSecret)) || record.keys.some(containsSecret)) {
      throw new Refusal('This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.');
    }
  }
  const newFiles = await newFileReport(root, record.pathFingerprints, redactor, masks.hideName, projectPaths);
  const notice = masks.notice;
  const arrowResult = { ...compareConnections(arrows, sources, masks, redactor.hide,
    (arrow, start) => windowLetters(arrow.letters, arrow.file, start, arrow.was.length)), unsaved,
    all: arrows.map(arrow => ({ from: redactor.hide(arrow.from), to: redactor.hide(arrow.to) })) };
  const message = comparisonMessage(changes, moved, lost, newFiles, notice, arrowResult, unverified);
  // 0.4.0 saved the Keys page names and the privateNames list together, so a
  // republished file could not be shown to hide what the drawing hid.
  const ambiguousKeys = Boolean(privateNames?.length) && record.pageKeys !== true;
  return { changes, moved, lost, newFiles, notice, arrows: arrowResult, unverified, message, ambiguousKeys,
    keepDate: Boolean(record.recheckedMasks), legacy: false, assertSafeForOutput };
}

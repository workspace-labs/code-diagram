import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { inspectArrowLines } from './arrow-evidence.mjs';
import { forgetTailWords } from './function-tail.mjs';
import { acceptedBaseline } from './rechecked-drawing.mjs';
import { agreementMap } from './card-checks.mjs';
import { compareDrawing, sameEvidence } from './comparison.mjs';
import { assertDrawingIntact, hasReleasedMark, resealLook, sealDrawing } from './drawing-integrity.mjs';
import { diagramLooks, saveLooks } from './look-files.mjs';
import { anyExists, linkTargets, lookSets, nameDarkLook, savedDarkName } from './look-set.mjs';
import { markDrawing, originalDrawing, stripNotes } from './marked-drawing.mjs';
import { today } from './project-version.mjs';
import { Refusal } from './refusal.mjs';

async function readRegularFile(file) {
  if (!(await stat(file)).isFile()) throw new Error('Not a regular file');
  return readFile(file, 'utf8');
}

async function readLook(file) {
  try {
    return await readRegularFile(file);
  } catch {
    throw new Refusal('The diagram file could not be read. To draw the marks, keep the four original files together and choose the Dark Clean file.');
  }
}

function verifyFourthName(fourth, looks, complete) {
  if (!fourth) return;
  const recorded = savedDarkName(fourth);
  if (!recorded || recorded === looks[0].filename || hasReleasedMark(fourth)) return;
  // 0.4.0 also reissues unchanged files with just their link targets renamed.
  // Trust that rename only when all four files agree and the saved name is for
  // a different stem. A competing filename for this same stem is ambiguous.
  const renamed = diagramLooks(recorded)[3].filename !== looks[3].filename;
  if (complete && renamed && !fourth.includes('<style id="comparison-colours">')) return;
  throw new Refusal('The saved Dark Clean name and the links beside it disagree. Choose the original Dark Clean file.');
}

// Earlier releases did not assign a set ID. Their owner-visible drawing text
// is common across appearances, even when fonts, SVG paths and layout differ.
function drawingWords(html) {
  return html.slice(html.indexOf('<body>'), html.indexOf('<template id="source-comparison">'))
    .replace(/<nav class="look-links"[\s\S]*?<\/nav>/u, '')
    .replace(/<style>[\s\S]*?<\/style>/gu, '')
    .replace(/<[^>]*>/gu, ' ').replace(/\s+/gu, ' ').trim();
}

function sameDrawing(left, right) {
  return sameEvidence(left, right) && drawingWords(left) === drawingWords(right);
}

// The four looks are one drawing. A check reads the chosen file, whichever look
// it is, and also verifies each look saved beside it: intact, the same drawing
// with the same marks and notes, and a switcher that links to its own looks.
// A look that is absent is named as not checked; one that cannot be read stops
// the check. A file saved on its own under another name can still be checked,
// and the answer says only that file was checked.
async function verifySet(raw, { looks, index }, folder, unknownDark = false) {
  const original = originalDrawing(raw);
  const absent = [];
  let fourth = index === 3 ? raw : undefined;
  for (const [i, look] of looks.entries()) {
    if (i === index || (unknownDark && i === 0)) continue;
    let html;
    try {
      html = await readRegularFile(path.join(folder, look.filename));
    } catch (error) {
      if (error.code === 'ENOENT') {
        absent.push(look.filename);
        continue;
      }
      throw new Refusal('The look beside it, ' + look.filename + ', could not be read. Keep the four looks of one drawing together as files.');
    }
    const beside = 'The changed file is the look beside it: ' + look.filename + '.';
    try {
      assertDrawingIntact(html);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      const [first, ...reasons] = error.message.split('\n');
      throw new Refusal([first, beside, ...reasons].join('\n'));
    }
    if (i === 3) fourth = html;
    if (!html.includes(look.links) ||
        !sameDrawing(original, originalDrawing(html)) ||
        !sameEvidence(raw, html) || stripNotes(raw) !== stripNotes(html)) {
      throw new Refusal('The look beside it, ' + look.filename + ', is not the same drawing. Keep the four looks of one drawing together.');
    }
  }
  if (!unknownDark) verifyFourthName(fourth, looks, !absent.length);
  return absent;
}

async function assertSiblingsIntact(file, raw) {
  // A file without a comparison record is not a drawing it can compare; the
  // comparison itself says so.
  if (!raw.includes('<template id="source-comparison">')) return '';
  const folder = path.dirname(file);
  let { sets, targets, genuine, recorded } = lookSets(file, raw);
  if (!sets.length) {
    if (!genuine) throw new Refusal('The look switcher in this file was changed: it does not link to the looks of any drawing. Choose a file from the original set of four.');
    if (await anyExists(folder, recorded ? [...targets, recorded] : targets)) {
      throw new Refusal('The look switcher in this file links to files that are not its own looks. Choose a file from the original set of four.');
    }
    return 'Its other three looks are not beside it under its own name, so only this file was checked.';
  }
  let unknownDark = false;
  if (sets[0].index === 3) {
    // Released fourth looks did not save the Dark Clean filename. A surviving
    // middle look names it. First establish that the chosen switcher is genuine
    // and that its decoded targets are direct siblings before opening any.
    const nearby = [];
    for (const target of targets) {
      try {
        nearby.push(...linkTargets(await readRegularFile(path.join(folder, target))));
      } catch (error) {
        if (error.code !== 'ENOENT') throw new Refusal('The look beside it, ' + target + ', could not be read. Keep the four looks of one drawing together as files.');
      }
    }
    const witnessed = lookSets(file, raw, nearby).sets.filter(set => nearby.includes(set.looks[0].filename));
    if (witnessed.length > 1) throw new Refusal('The looks beside it name different Dark Clean files. Choose the original Dark Clean file.');
    const saved = sets.find(set => set.looks[0].filename === recorded);
    if (witnessed.length) {
      // A 0.4.0 writer can rename a new drawing while retaining its original
      // filename record. A surviving switcher identifies the reissued set.
      if (saved && witnessed[0].looks[0].filename !== recorded &&
          (!hasReleasedMark(raw) || await anyExists(folder, [recorded]))) {
        throw new Refusal('The looks beside it disagree about the present Dark Clean file. Choose the original Dark Clean file.');
      }
      sets = witnessed;
    } else if (saved) sets = [saved];
    else unknownDark = true;
  }
  const absent = await verifySet(raw, sets[0], folder, unknownDark);
  const missing = absent.length ? 'Not found beside it, so not checked: ' + absent.join(', ') + '.' : '';
  if (unknownDark) {
    const reason = recorded ? 'Its saved Dark Clean name belongs to another filename.' : 'This older look does not record the Dark Clean filename.';
    return 'Only ' + path.basename(file) + ' could be verified. ' + reason + ' Choose Dark Clean to check it. ' + missing;
  }
  return missing;
}

export async function checkDiagram(project, file) {
  const raw = await readLook(file);
  assertDrawingIntact(raw);
  const unchecked = await assertSiblingsIntact(file, raw);
  const original = originalDrawing(raw);
  const comparison = await compareDrawing(project, original, { markedHtml: raw === original ? undefined : raw });
  if (comparison.legacy || comparison.refused) throw new Refusal(comparison.message);
  return unchecked ? comparison.message + '\n' + unchecked : comparison.message;
}

async function readComparison(project, input, forReader, reports) {
  const before = diagramLooks(input);
  const folder = path.dirname(input);
  const date = today();
  const originals = [];
  const marked = [];
  let missingSibling;
  for (const look of before) {
    let raw;
    try {
      raw = await readLook(path.join(folder, look.filename));
    } catch (error) {
      if (!originals.length) throw error;
      missingSibling = error;
      continue;
    }
    assertDrawingIntact(raw);
    const html = originalDrawing(raw);
    assertDrawingIntact(html);
    originals.push(html);
    marked.push(raw);
  }
  const source = originals[0];
  const comparison = await compareDrawing(project, source, { forReader,
    markedHtml: source === marked[0] ? undefined : marked[0] });
  function checkQueryWords() {
    for (const [index, html] of originals.entries()) {
      comparison.assertSafeForOutput?.(html, { queryOnly: true, marked: marked[index] });
    }
  }
  if (forReader) {
    if (source === marked[0]) {
      checkQueryWords();
      throw new Refusal('Choose the marked Dark Clean diagram to check its changed boxes.');
    }
    for (const [, n, body] of marked[0].matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)) {
      if (reports?.has(Number(n)) && body.includes('>FILE MOVED OR GONE</span>')) {
        checkQueryWords();
        throw new Refusal('The file for box ' + n + ' moved or is gone. Draw the diagram again for that box.');
      }
    }
  }
  if (comparison.legacy || comparison.refused) throw new Refusal(comparison.message);
  if (comparison.ambiguousKeys) {
    throw new Refusal('code-diagram 0.4.0 drew this diagram with privateNames and saved them together with the Keys page names, so a new copy might not hide what it hid. To mark it, draw a fresh diagram.');
  }
  if (missingSibling) throw missingSibling;
  for (const [index, look] of before.entries()) {
    const html = originals[index];
    if (!html.includes(look.links) || (index && (!sameDrawing(source, html) ||
        (forReader && !sameEvidence(marked[0], marked[index]))))) {
      throw new Refusal('Choose the original Dark Clean file and keep its three matching looks beside it.');
    }
    comparison.assertSafeForOutput(html, { marked: marked[index] });
  }
  verifyFourthName(marked[3], before, true);
  if (forReader) {
    const asOfNow = markDrawing(source, comparison.changes, date, comparison);
    // Arrows and older functions have no panels, so their notes in the strip are
    // compared too, in every look that will be published.
    const notes = stripNotes(asOfNow);
    if (!sameEvidence(asOfNow, marked[0], { ignoreGuidance: true }) || marked.some(html => stripNotes(html) !== notes)) {
      throw new Refusal('The project changed again. Mark the diagram again and have its current words, file and lines checked.');
    }
  }
  return { before, originals, marked, comparison, date };
}

export async function changedReaderInput(project, input) {
  const { comparison } = await readComparison(project, input, true);
  // A function that may have grown or shrunk is drawn again, never read from its old window.
  const boxes = comparison.changes.filter(box => !box.endMoved && !box.readingNeedsKey && box.now.length).map(box => ({
    card: box.number, page: box.page, ...(box.place && { place: box.place }),
    title: box.title, description: box.description, file: box.file,
    ...(box.estimated && { locationNote: 'This is a possible new location. Check that these lines support this card before agreeing.' }),
    startLine: box.newStartLine, endLine: box.newStartLine + box.now.length - 1, lines: box.now, fingerprint: box.fingerprint,
  }));
  return JSON.stringify(boxes, null, 2);
}

export async function markDiagram(project, input, output, agreements) {
  const applying = agreements !== undefined;
  const reports = applying ? agreementMap(agreements) : undefined;
  let { before, originals, marked, comparison, date } = await readComparison(project, input, applying, reports);
  const olderTail = comparison.legacyExcerpts?.size > 0;
  if (olderTail) {
    originals = originals.map(html => forgetTailWords(html, comparison.legacyExcerpts));
    comparison = await compareDrawing(project, originals[0], { forReader: applying });
  }
  let addedArrowPanel = false;
  originals = originals.map(html => {
    const inspected = inspectArrowLines(html);
    if (inspected === html) return html;
    addedArrowPanel = true;
    return sealDrawing(inspected);
  });
  const after = diagramLooks(output);
  const accepted = new Map();
  if (applying) {
    const changed = new Map(comparison.changes.map(box => [box.number, box]));
    for (const [n, fingerprint] of reports) {
      const box = changed.get(n);
      if (!box) throw new Refusal('Box ' + n + ' is not marked CHANGED. Only changed boxes can be checked again.');
      if (box.readingNeedsKey) throw new Refusal('Restore the comparison key or draw again before requesting a new reading for box ' + n + '.');
      if (!box.now.length) throw new Refusal('The file for box ' + n + ' is empty. Draw this box again when it has lines to read.');
      if (box.endMoved) throw new Refusal('Box ' + n + ' shows a whole function that may have grown or shrunk. Draw its deeper page again; it cannot be checked again from its old lines.');
      if (fingerprint !== box.fingerprint && fingerprint !== box.previousFingerprint) throw new Refusal('The agreement for box ' + n + ' does not match its current words, file or lines. Have the current box checked again.');
      accepted.set(n, box);
    }
  }
  const remaining = comparison.changes.filter(box => !accepted.has(box.number));
  const files = before.map((look, index) => {
    const destination = after[index];
    let html;
    if (applying && !accepted.size && !olderTail && !addedArrowPanel) {
      html = marked[index];
    } else {
      const baseline = accepted.size ? acceptedBaseline(originals[index], accepted) : originals[index];
      html = markDrawing(baseline, remaining, date, { ...comparison, keepDate: comparison.keepDate || accepted.size > 0 });
    }
    html = html.replace(look.links, () => destination.links);
    if (destination.darkName) {
      const named = nameDarkLook(html, destination.darkName);
      if (named !== html) html = resealLook(named, originalDrawing(named));
    }
    return { filename: destination.filename, html };
  });
  await saveLooks(path.dirname(output), files, project);
  const message = applying ? (accepted.size + (accepted.size === 1 ? ' box' : ' boxes') +
    ' returned to CHECKED. ' + remaining.length + (remaining.length === 1 ? ' box remains' : ' boxes remain') +
    ' CHANGED.') : comparison.message;
  return [message, ...files.map(file => file.filename)].join('\n');
}

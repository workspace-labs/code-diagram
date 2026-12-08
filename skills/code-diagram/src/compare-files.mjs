import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { acceptedBaseline } from './rechecked-drawing.mjs';
import { agreementMap } from './card-checks.mjs';
import { compareDrawing, sameEvidence } from './comparison.mjs';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { diagramLooks, saveLooks } from './look-files.mjs';
import { markDrawing, originalDrawing } from './marked-drawing.mjs';
import { today } from './project-version.mjs';
import { Refusal } from './refusal.mjs';

async function readLook(file) {
  try {
    if (!(await stat(file)).isFile()) throw new Error();
    return await readFile(file, 'utf8');
  } catch {
    throw new Refusal('The diagram file could not be read. To draw the marks, keep the four original files together and choose the Dark Clean file.');
  }
}

export async function checkDiagram(project, file) {
  const raw = await readLook(file);
  assertDrawingIntact(raw);
  const original = originalDrawing(raw);
  const comparison = await compareDrawing(project, original);
  if (comparison.refused) throw new Refusal(comparison.message);
  return comparison.message;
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
  if (forReader) {
    if (source === marked[0]) throw new Refusal('Choose the marked Dark Clean diagram to check its changed boxes.');
    for (const [, n, body] of marked[0].matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)) {
      if (reports?.has(Number(n)) && body.includes('>FILE MOVED OR GONE</span>')) {
        throw new Refusal('The file for box ' + n + ' moved or is gone. Draw the diagram again for that box.');
      }
    }
  }
  const comparison = await compareDrawing(project, source, { forReader });
  if (comparison.legacy || comparison.refused) throw new Refusal(comparison.message);
  if (missingSibling) throw missingSibling;
  for (const [index, look] of before.entries()) {
    const html = originals[index];
    if (!html.includes(look.links) || (index && (!sameEvidence(source, html) ||
        (forReader && !sameEvidence(marked[0], marked[index]))))) {
      throw new Refusal('Choose the original Dark Clean file and keep its three matching looks beside it.');
    }
    comparison.assertSafeForOutput(html);
  }
  if (forReader) {
    const asOfNow = markDrawing(source, comparison.changes, date, comparison);
    if (!sameEvidence(asOfNow, marked[0], { ignoreGuidance: true })) {
      throw new Refusal('The project changed again. Mark the diagram again and have its current words, file and lines checked.');
    }
  }
  return { before, originals, marked, comparison, date };
}

export async function changedReaderInput(project, input) {
  const { comparison } = await readComparison(project, input, true);
  const boxes = comparison.changes.map(box => ({
    card: box.number, page: box.page, title: box.title, description: box.description, file: box.file,
    startLine: box.newStartLine, endLine: box.newStartLine + box.now.length - 1, lines: box.now, fingerprint: box.fingerprint,
  }));
  return JSON.stringify(boxes, null, 2);
}

export async function markDiagram(project, input, output, agreements) {
  const applying = agreements !== undefined;
  const reports = applying ? agreementMap(agreements) : undefined;
  const { before, originals, marked, comparison, date } = await readComparison(project, input, applying, reports);
  const after = diagramLooks(output);
  const accepted = new Map();
  if (applying) {
    const changed = new Map(comparison.changes.map(box => [box.number, box]));
    for (const [n, fingerprint] of reports) {
      const box = changed.get(n);
      if (!box) throw new Refusal('Box ' + n + ' is not marked CHANGED. Only changed boxes can be checked again.');
      if (fingerprint !== box.fingerprint) throw new Refusal('The agreement for box ' + n + ' does not match its current words, file or lines. Have the current box checked again.');
      accepted.set(n, box);
    }
  }
  const remaining = comparison.changes.filter(box => !accepted.has(box.number));
  const files = before.map((look, index) => {
    const destination = after[index];
    let html;
    if (applying && !accepted.size) {
      html = marked[index];
    } else {
      const baseline = accepted.size ? acceptedBaseline(originals[index], accepted) : originals[index];
      html = markDrawing(baseline, remaining, date, { ...comparison, keepDate: comparison.keepDate || accepted.size > 0 });
    }
    return { filename: destination.filename, html: html.replace(look.links, () => destination.links) };
  });
  await saveLooks(path.dirname(output), files);
  const message = applying ? (accepted.size + (accepted.size === 1 ? ' box' : ' boxes') +
    ' returned to CHECKED. ' + remaining.length + (remaining.length === 1 ? ' box remains' : ' boxes remain') +
    ' CHANGED.') : comparison.message;
  return [message, ...files.map(file => file.filename)].join('\n');
}

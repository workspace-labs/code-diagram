import { preparePages, resolvePages } from './part-pages.mjs';
import { functionExcerpt } from './deeper.mjs';
import { createRedactor } from './redact-part.mjs';
import { inventoryFingerprints } from './code-inventory.mjs';
import { readPart } from './read-part.mjs';
import { readPrivateNames } from './key-names.mjs';
import { createHash } from 'node:crypto';

const fingerprint = lines => createHash('sha256').update(JSON.stringify(lines)).digest('hex');

export async function readDiagram(folder, list) {
  const privateNames = readPrivateNames(list);
  const redactor = await createRedactor(folder, list);
  const pathFingerprints = privateNames?.length ? await inventoryFingerprints(folder, redactor.observeSettings) : undefined;
  const details = list && Object.hasOwn(list, 'pages') ? preparePages(list) : undefined;
  let firstPage = list;
  if (details || privateNames !== undefined) {
    const { pages: _pages, privateNames: _privateNames, ...cards } = list;
    firstPage = cards;
  }
  if (details) {
    for (const word of details.words) redactor.observe(word);
    for (const proof of details.proofs) {
      if (typeof proof.file === 'string') redactor.observe(proof.file);
    }
    if (!Object.hasOwn(firstPage, 'overview')) {
      details.problems.push('Give a scrolling diagram its first page in overview.');
    }
  }
  const model = await readPart(folder, firstPage, redactor, details);
  const safe = redactor.redactPart(model);
  // Whether a box's lines stood more than once in their file when drawn is
  // counted on the real lines. A box with hidden letters also keeps a fingerprint
  // of its real lines tied to this project folder, the same kind its panel's
  // agreement fingerprint already holds: in that folder it proves a move and
  // shows a hidden value swapped for one of the same shape; anywhere else a box
  // with hidden letters cannot prove a move, however its hidden form compares.
  const letters = (safe, original) => safe.hiddenLines ? (model.localIdentity ? fingerprint([model.localIdentity, original.lines]) : null) : undefined;
  safe.part.cards.forEach((card, index) => {
    const original = model.part.cards[index];
    if (original.status === 'missing') return;
    card.repeated = original.repeated;
    if (letters(card, original) !== undefined) card.letters = letters(card, original);
  });
  const proofs = model.proofs?.map((original, index) => {
    const safe = redactor.redactProof(original, model.localIdentity);
    safe.repeated = original.repeated;
    if (original.repeated) safe.repeatedFile = original.repeatedFile;
    if (letters(safe, original) !== undefined) safe.letters = letters(safe, original);
    // Mask a neighbour as a panel row, including dotenv values on their own line.
    // Only a fingerprint of the masked lines is saved, never their words.
    const neighbour = (line, row) => line === null ? null : redactor.redactLine(original.file, row, line);
    if (details.functionProofs.has(index)) {
      const excerpt = functionExcerpt(safe, original);
      const head = original.head.map((line, i) => neighbour(line, original.startLine - original.head.length + i));
      const tail = original.tail.map((line, i) => neighbour(line, original.endLine + 1 + i));
      excerpt.functionEnd = { head: fingerprint(head), before: head.length - 1, tail: fingerprint(tail), count: tail.length - 1 };
      for (const [key, visible, raw] of [['headLetters', head, original.head], ['tailLetters', tail, original.tail]]) {
        if (visible.some((line, i) => line !== raw[i])) {
          excerpt.functionEnd[key] = model.localIdentity ? fingerprint([model.localIdentity, raw]) : null;
        }
      }
      excerpt.repeated = safe.repeated;
      if (safe.letters !== undefined) excerpt.letters = safe.letters;
      return excerpt;
    }
    safe.around = fingerprint([neighbour(original.before, original.startLine - 1), neighbour(original.after, original.endLine + 1)]);
    return safe;
  });
  const diagram = { ...safe, maskRows: redactor.maskRows, pathFingerprints: pathFingerprints ?? await inventoryFingerprints(folder) };
  if (model.localIdentity) diagram.folder = fingerprint(model.localIdentity);
  if (privateNames !== undefined) diagram.privateNames = privateNames;
  if (details) diagram.pages = resolvePages(details.pages, proofs, redactor.hide, model.localIdentity);
  return diagram;
}

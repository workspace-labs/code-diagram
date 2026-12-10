import { preparePages, resolvePages } from './part-pages.mjs';
import { excerptGuard } from './function-tail.mjs';
import { functionExcerpt } from './deeper.mjs';
import { createRedactor } from './redact-part.mjs';
import { wordOrigins } from './word-origins.mjs';
import { codePaths, inventoryFingerprints } from './code-inventory.mjs';
import { readPart } from './read-part.mjs';
import { readPrivateNames } from './key-names.mjs';
import { privateFingerprint } from './hidden-evidence.mjs';
import { createHash } from 'node:crypto';

const fingerprint = lines => createHash('sha256').update(JSON.stringify(lines)).digest('hex');

export async function readDiagram(folder, list) {
  const privateNames = readPrivateNames(list);
  const redactor = await createRedactor(folder, list);
  const projectPaths = privateNames?.length ? await codePaths(folder, redactor.observeSettings) : undefined;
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
  // of its real lines bound to the original key and project folder. This can
  // prove a move or distinguish two masked values of the same shape.
  const letters = original => privateFingerprint(model.localIdentity, original.lines);
  safe.part.cards.forEach((card, index) => {
    const original = model.part.cards[index];
    if (original.status === 'missing') return;
    card.repeated = original.repeated;
    if (card.hiddenLines) card.letters = letters(original);
  });
  const proofs = model.proofs?.map((original, index) => {
    const safe = redactor.redactProof(original, model.localIdentity);
    safe.repeated = original.repeated;
    if (original.repeated) safe.repeatedFile = original.repeatedFile;
    if (safe.hiddenLines) safe.letters = letters(original);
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
          excerpt.functionEnd[key] = privateFingerprint(model.localIdentity, raw);
        }
      }
      if (excerpt.functionLineCount) {
        const shown = excerpt.lines.length;
        const visibleTail = safe.lines.slice(shown);
        const rawTail = original.lines.slice(shown);
        excerpt.unseen = { rows: visibleTail.map(fingerprint), end: excerpt.functionEnd };
        if (safe.letters !== undefined) excerpt.unseen.letters = safe.letters;
        excerpt.functionEnd = excerptGuard(excerpt.functionEnd, [...visibleTail, ...tail],
          [...rawTail, ...original.tail], model.localIdentity);
        if (excerpt.hiddenLines) excerpt.openingLetters = privateFingerprint(model.localIdentity, original.lines.slice(0, shown));
      }
      excerpt.repeated = safe.repeated;
      if (safe.letters !== undefined) excerpt.letters = safe.letters;
      return excerpt;
    }
    const rawAround = [original.before, original.after];
    const visibleAround = [neighbour(original.before, original.startLine - 1), neighbour(original.after, original.endLine + 1)];
    safe.around = fingerprint(visibleAround);
    if (visibleAround.some((row, i) => row !== rawAround[i])) {
      safe.maskedAround = safe.around;
      safe.around = privateFingerprint(model.localIdentity, rawAround);
    }
    return safe;
  });
  const paths = projectPaths ?? await codePaths(folder);
  const diagram = { ...safe, maskRows: redactor.maskRows,
    pathFingerprints: inventoryFingerprints(paths, redactor, model.localIdentity) };
  diagram.folder = model.localIdentity.folder;
  diagram.keyedLocation = model.localIdentity.location;
  diagram.keyAvailable = model.localIdentity.available;
  if (privateNames !== undefined) diagram.privateNames = privateNames;
  if (details) {
    diagram.wordOrigins = wordOrigins(details.pages);
    diagram.pages = resolvePages(details.pages, proofs, redactor.hideLabel, model.localIdentity);
  }
  const masks = [...redactor.labelMasks].filter(([, positions]) => positions.length);
  if (masks.length) (diagram.wordOrigins ??= {}).labelMasks = Object.fromEntries(masks);
  return diagram;
}

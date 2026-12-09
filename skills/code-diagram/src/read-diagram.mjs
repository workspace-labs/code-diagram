import { preparePages, resolvePages } from './part-pages.mjs';
import { functionExcerpt } from './deeper.mjs';
import { createRedactor } from './redact-part.mjs';
import { inventoryFingerprints } from './code-inventory.mjs';
import { readPart } from './read-part.mjs';
import { readPrivateNames } from './key-names.mjs';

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
  const proofs = model.proofs?.map((original, index) => {
    const safe = redactor.redactProof(original, model.localIdentity);
    return details.functionProofs.has(index) ? functionExcerpt(safe, original) : safe;
  });
  const diagram = { ...safe, maskRows: redactor.maskRows, pathFingerprints: pathFingerprints ?? await inventoryFingerprints(folder) };
  if (privateNames !== undefined) diagram.privateNames = privateNames;
  if (details) diagram.pages = resolvePages(details.pages, proofs, redactor.hide, model.localIdentity);
  return diagram;
}

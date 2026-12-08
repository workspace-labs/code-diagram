import { preparePages, resolvePages } from './part-pages.mjs';
import { functionExcerpt } from './deeper.mjs';
import { createRedactor } from './redact-part.mjs';
import { inventoryFingerprints } from './code-inventory.mjs';
import { readPart } from './read-part.mjs';

export async function readDiagram(folder, list) {
  const redactor = await createRedactor(folder, list);
  if (!list || !Object.hasOwn(list, 'pages')) {
    const model = redactor.redactPart(await readPart(folder, list, redactor));
    return { ...model, maskRows: redactor.maskRows, pathFingerprints: await inventoryFingerprints(folder) };
  }
  const details = preparePages(list);
  for (const word of details.words) redactor.observe(word);
  for (const proof of details.proofs) {
    if (typeof proof.file === 'string') redactor.observe(proof.file);
  }

  const { pages, ...firstPage } = list;
  if (!Object.hasOwn(firstPage, 'overview')) {
    details.problems.push('Give a scrolling diagram its first page in overview.');
  }
  const model = await readPart(folder, firstPage, redactor, details);
  const safe = redactor.redactPart(model);
  const proofs = model.proofs.map((original, index) => {
    const safe = redactor.redactProof(original, model.localIdentity);
    return details.functionProofs.has(index) ? functionExcerpt(safe, original) : safe;
  });
  return { ...safe, maskRows: redactor.maskRows, pathFingerprints: await inventoryFingerprints(folder), pages: resolvePages(details.pages, proofs, redactor.hide, model.localIdentity) };
}

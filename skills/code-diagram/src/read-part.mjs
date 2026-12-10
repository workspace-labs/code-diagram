import { keyedEvidence, privateFingerprint } from './hidden-evidence.mjs';
import { realpath } from 'node:fs/promises';
import { buildOverview, checkOverviewParts, overviewLabel } from './overview.mjs';
import { directoryIdentity, readSource } from './project-source.mjs';
import { repeatedRange } from './source-ranges.mjs';
import { Refusal } from './refusal.mjs';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validPath(file) {
  return hasText(file) && !/[:\\\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(file) &&
    file.split('/').every(part => part !== '' && part !== '.' && part !== '..');
}

// Omitted fields have their own reasons. Ignore unknown field names in messages:
// a caller may have pasted a private value or a full path into a property name.
function checkExtraFields(object, allowed, label, problems) {
  if (Object.keys(object).some(field => !allowed.includes(field))) {
    problems.push(`${label} only accepts these fields: ${allowed.join(', ')}.`);
  }
}

function listCards(list, overview, problems) {
  if (!isObject(list)) {
    problems.push('The list must contain a project name and a part.');
    return [];
  }
  checkExtraFields(list, ['project', overview ? 'overview' : 'part'], 'The list', problems);
  if (!hasText(list.project)) problems.push('The project name is missing or needs text.');
  if (overview) {
    if (!isObject(list.overview)) {
      problems.push('The overview needs a list of cards for the five parts.');
      return [];
    }
    checkExtraFields(list.overview, ['cards'], 'The overview', problems);
    if (!Array.isArray(list.overview.cards)) {
      problems.push('The overview needs a list of cards for the five parts.');
      return [];
    }
    checkOverviewParts(list.overview.cards, problems);
    return list.overview.cards;
  }
  if (!isObject(list.part)) {
    problems.push('The list needs a part with a name and cards.');
    return [];
  }
  checkExtraFields(list.part, ['name', 'cards'], 'The part', problems);
  if (!hasText(list.part.name)) problems.push('The part name is missing or needs text.');
  if (!Array.isArray(list.part.cards) || list.part.cards.length === 0) {
    problems.push('The part needs a list with at least one card.');
    return [];
  }
  return list.part.cards;
}

function cardLabel(card, number, hide) {
  if (!hasText(card?.title)) return `Card ${number} (untitled)`;
  let title = hide(card.title);
  // A path can contain spaces. Keep the words before it and omit the rest.
  const pathStart = title.search(/(?<![\p{L}\p{N}_./-])\/|[a-z]:[\\/]|\\/iu);
  if (pathStart >= 0) title = title.slice(0, pathStart) + '[path hidden]';
  const printable = title.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ');
  return `Card ${number} ${JSON.stringify(printable)}`;
}

function checkCard(card, label, source, hide, problems, overview) {
  if (!isObject(card)) {
    problems.push(`${label}: supply a title, file, line numbers and description.`);
    return;
  }
  if (overview && card.status === 'missing') {
    checkExtraFields(card, ['title', 'status'], label, problems);
    return;
  }
  if (overview && card.status !== 'found') {
    problems.push(`${label}: set the status to found or missing.`);
    return;
  }
  const fields = ['title', 'file', 'startLine', 'endLine', 'description'];
  if (overview) fields.push('status');
  checkExtraFields(card, fields, label, problems);
  for (const field of ['title', 'description']) {
    if (!hasText(card[field])) problems.push(`${label}: the ${field} is missing or needs text.`);
  }
  if (!hasText(card.file)) {
    problems.push(`${label}: give the name of the file in the project.`);
  } else if (!validPath(card.file)) {
    problems.push(`${label}: give a path inside the project using forward slashes, such as folder/file.txt.`);
  }
  const validStart = Number.isSafeInteger(card.startLine) && card.startLine >= 1;
  const validEnd = Number.isSafeInteger(card.endLine) && card.endLine >= 1;
  if (!validStart) problems.push(`${label}: the first line must be a whole number of 1 or more.`);
  if (!validEnd) problems.push(`${label}: the last line must be a whole number of 1 or more.`);
  if (validStart && validEnd && card.endLine < card.startLine) {
    problems.push(`${label}: the last line comes before the first line.`);
  }

  if (!source) return;
  const file = hide(card.file);
  if (source.problem) {
    problems.push(`${label}: the file ${file} ${source.problem}`);
    return;
  }
  const requested = Math.max(validStart ? card.startLine : 0, validEnd ? card.endLine : 0);
  const length = source.lines.length;
  if (requested > length) {
    const unit = length === 1 ? 'line' : 'lines';
    problems.push(`${label}: the file ${file} has ${length} ${unit}, and the card asks for line ${requested}.`);
  }
}

export async function readPart(projectDir, list, redactor, details) {
  const problems = details?.problems ?? [];
  const overview = isObject(list) && Object.hasOwn(list, 'overview');
  const input = listCards(list, overview, problems);
  const entries = input.map((card, index) => ({ card, overview, index }));
  for (const card of details?.proofs ?? []) entries.push({ card, proofLabel: card.title });
  let root;
  let localIdentity;
  try {
    const resolved = await realpath(projectDir);
    localIdentity = await directoryIdentity(resolved);
    if (localIdentity) root = resolved;
  } catch {
    // Report the same plain reason for an absent or unreadable project folder.
  }
  if (!root) problems.push('The project folder does not exist or cannot be read.');

  // Learn values from the whole referenced file before naming any card in a
  // message. An early title can contain a password assigned in a later file.
  const sources = new Map();
  for (const { card, overview: firstPage } of entries) {
    if (firstPage && card?.status !== 'found') continue;
    if (!root || !validPath(card?.file) || sources.has(card.file)) continue;
    const source = await readSource(root, card.file);
    sources.set(card.file, source);
    if (source.lines && redactor) redactor.observe(source.lines.join('\n'), card.file);
  }
  redactor?.validatePrivateNames?.();
  const hide = value => redactor ? redactor.hide(value) : value;
  for (const { card, overview: firstPage, index, proofLabel } of entries) {
    const label = proofLabel ?? (firstPage ? overviewLabel(card, index + 1) : cardLabel(card, index + 1, hide));
    const source = sources.get(card?.file);
    checkCard(card, label, source, hide, problems, firstPage);
    // Every page shows the exact path, so every page refuses one that masking would change.
    if (source?.lines && (redactor?.unsafeDisplayPath?.(card.file) || hide(card.file) !== card.file)) {
      problems.push(`${label}: the file path contains a recognized secret and cannot be shown in the diagram.`);
    }
  }
  if (problems.length) {
    throw new Refusal(problems.map((reason, index) => `${index + 1}. ${reason}`).join('\n'));
  }
  const directory = localIdentity;
  if (redactor) localIdentity = await keyedEvidence(root, directory, true);
  // Lines that stand more than once in their file can never prove a move later:
  // a copy found elsewhere may be the other copy, not these lines moved.
  function withLines(card) {
    if (card.status === 'missing') return card;
    const lines = sources.get(card.file).lines.slice(card.startLine - 1, card.endLine);
    return { ...card, lines, repeated: repeatedRange(sources.get(card.file).lines, lines) };
  }
  // An arrow's lines can be moved or copied. The neighbouring lines tell a real
  // move from the same words still standing somewhere else.
  const repeatedFiles = new Map();
  function withNeighbours(proof) {
    const lines = sources.get(proof.file).lines;
    const result = withLines(proof);
    // Two identical declarations can trade places without changing either row.
    // Only their relationship agreements use this local revision of the file.
    if (result.repeated) {
      if (!repeatedFiles.has(proof.file)) {
        const hasHidden = redactor && lines.some((line, index) =>
          redactor.redactLine(proof.file, index + 1, line) !== line);
        repeatedFiles.set(proof.file, privateFingerprint(hasHidden ? localIdentity : directory, lines));
      }
      result.repeatedFile = repeatedFiles.get(proof.file);
    }
    return { ...result, before: lines[proof.startLine - 2] ?? null, after: lines[proof.endLine] ?? null };
  }
  // Include the preceding and following drawn function boundaries. A null
  // anchor distinguishes the beginning/end of the file from any real line.
  const functions = new Map();
  for (const index of details?.functionProofs ?? []) {
    const proof = details.proofs[index];
    if (!functions.has(proof.file)) functions.set(proof.file, []);
    functions.get(proof.file).push(proof);
  }
  function withGuards(proof) {
    const lines = sources.get(proof.file).lines;
    let previous = 0;
    let next = lines.length + 1;
    for (const other of functions.get(proof.file)) {
      if (other.endLine < proof.startLine) previous = Math.max(previous, other.endLine);
      if (other.startLine > proof.endLine) next = Math.min(next, other.startLine);
    }
    return { ...withNeighbours(proof),
      head: [lines[previous - 1] ?? null, ...lines.slice(previous, proof.startLine - 1)],
      tail: [...lines.slice(proof.endLine, next - 1), lines[next - 1] ?? null] };
  }
  const cards = input.map(withLines);
  const part = overview ? buildOverview(cards) : { name: list.part.name, cards };
  const result = { project: list.project, part, localIdentity };
  if (details) result.proofs = details.proofs.map((proof, index) => details.functionProofs.has(index) ? withGuards(proof) : withNeighbours(proof));
  return result;
}

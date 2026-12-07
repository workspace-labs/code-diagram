import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

function requireFields(object, fields, label) {
  if (object === null || typeof object !== 'object' || Array.isArray(object) ||
      Object.keys(object).length !== fields.length ||
      !fields.every(field => Object.hasOwn(object, field))) {
    throw new Error(`${label} must contain exactly these fields: ${fields.join(', ')}.`);
  }
}

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} must be nonempty text.`);
  }
}

function validateCard(card, label) {
  requireFields(card, ['title', 'file', 'startLine', 'endLine', 'description'], label);
  for (const field of ['title', 'file', 'description']) {
    requireText(card[field], `${label} ${field}`);
  }
  const parts = card.file.split('/');
  if (parts.some(part => part === '' || part === '.' || part === '..') || /[:\\\0]/u.test(card.file)) {
    throw new Error(`${label} needs a project-relative file path with forward slashes.`);
  }
  if (!Number.isSafeInteger(card.startLine) || !Number.isSafeInteger(card.endLine) ||
      card.startLine < 1 || card.endLine < card.startLine) {
    throw new Error(`${label} needs a line range starting at 1 or later and ending at or after its start.`);
  }
}

async function readSource(root, file) {
  const resolved = await realpath(path.join(root, file));
  const relative = path.relative(root, resolved);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error(`The file leads outside the project: ${file}`);
  }
  if (!(await stat(resolved)).isFile()) {
    throw new Error(`Expected a regular file: ${file}`);
  }

  const bytes = await readFile(resolved);
  if (bytes.includes(0)) throw new Error(`Expected a UTF-8 text file: ${file}`);
  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  const lines = source.split(/\r\n|\n|\r/u);
  // A final line ending terminates the preceding line. An empty file has no lines.
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

export async function readPart(projectDir, list) {
  requireFields(list, ['project', 'part'], 'The list');
  requireText(list.project, 'Project name');
  requireFields(list.part, ['name', 'cards'], 'The part');
  requireText(list.part.name, 'Part name');
  if (!Array.isArray(list.part.cards) || list.part.cards.length === 0) {
    throw new Error('The part needs at least one card.');
  }

  const root = await realpath(projectDir);
  if (!(await stat(root)).isDirectory()) throw new Error('Expected a project directory.');
  const sources = new Map();
  const cards = [];
  for (const [index, card] of list.part.cards.entries()) {
    const label = `Card ${index + 1}`;
    validateCard(card, label);
    if (!sources.has(card.file)) sources.set(card.file, await readSource(root, card.file));
    const source = sources.get(card.file);
    if (card.endLine > source.length) {
      throw new Error(`${label} requests line ${card.endLine}, but ${card.file} has ${source.length} lines.`);
    }
    cards.push({ ...card, lines: source.slice(card.startLine - 1, card.endLine) });
  }
  return { project: list.project, part: { name: list.part.name, cards } };
}

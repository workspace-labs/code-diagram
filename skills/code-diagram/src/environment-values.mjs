import { readdir, realpath } from 'node:fs/promises';
import { readSource } from './project-source.mjs';
import { Refusal } from './refusal.mjs';

function cannotRead() {
  return new Refusal('1. The tool could not read the project’s environment files safely to hide their values.');
}

// Only a header scheme at the start of an Authorization value is public.
export function authorizationSchemeLength(name, value) {
  if (!/(?:^|\.)authorization$/iu.test(name)) return 0;
  return /^(?:Basic|Bearer)[ \t]+/iu.exec(value)?.[0].length ?? 0;
}

// Keep the physical range of each declaration. A common value can be hidden
// here without matching an unrelated use of the same word elsewhere.
export function collectEnvironmentAssignments(lines, remember) {
  const valueRanges = Array(lines.length).fill(null);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(?:#|$)/u.test(line)) continue;
    const assignment = /^\s*(?:export\s+)?([\w.-]+)\s*=\s*/u.exec(line);
    if (!assignment) throw cannotRead();
    const name = assignment[1];
    let start = assignment[0].length;
    const quote = line[start];
    if (!['"', "'", '`'].includes(quote)) {
      const value = line.slice(start);
      const comment = value.indexOf('#');
      let literal = value.split('#', 1)[0].trimEnd();
      remember(name, literal);
      // Some readers accept a hash embedded in an unquoted word as literal.
      if (comment > 0 && !/\s/u.test(value[comment - 1])) {
        literal = value.split(/\s+#/u, 1)[0].trimEnd();
        remember(name, literal);
      }
      const schemeLength = authorizationSchemeLength(name, literal);
      if (literal.length > schemeLength) valueRanges[i] = [start + schemeLength, start + literal.length];
      continue;
    }

    const parts = [];
    start++;
    while (true) {
      const row = lines[i];
      let end = start;
      while (end < row.length && row[end] !== quote) {
        end += row[end] === '\\' ? 2 : 1;
      }
      end = Math.min(end, row.length);
      const part = row.slice(start, end);
      const schemeLength = parts.length === 0 ? authorizationSchemeLength(name, part) : 0;
      parts.push(part);
      if (end > start + schemeLength) valueRanges[i] = [start + schemeLength, end];
      if (end < row.length) {
        if (!/^\s*(?:#.*)?$/u.test(row.slice(end + 1))) throw cannotRead();
        break;
      }
      if (++i >= lines.length) throw cannotRead();
      start = 0;
    }
    const literal = parts.join('\n');
    remember(name, literal);
    if (quote === '"') remember(name, literal.replaceAll('\\n', '\n').replaceAll('\\r', '\r'));
  }
  return { lines, valueRanges };
}

export async function collectEnvironmentValues(projectFolder, remember) {
  let root, entries;
  try {
    root = await realpath(projectFolder);
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    throw new Refusal('1. The tool could not open the project folder to check its environment files.');
  }
  const files = new Map();
  for (const entry of entries) {
    if (entry.name !== '.env' && !entry.name.startsWith('.env.')) continue;
    if (entry.isDirectory()) continue;
    const source = await readSource(root, entry.name);
    if (source.problem) throw cannotRead();
    files.set(entry.name, collectEnvironmentAssignments(source.lines, remember));
  }
  return files;
}

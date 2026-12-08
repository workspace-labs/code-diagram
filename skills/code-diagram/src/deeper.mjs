import { bindExcerpt } from './card-checks.mjs';

const maxFiles = 12;
const maxFunctions = 24;
const excerptLines = 12;

function tooLarge(groups) {
  if (!Array.isArray(groups)) return false;
  if (groups.length > maxFiles) return true;
  let total = 0;
  for (const group of groups) {
    if (Array.isArray(group?.functions)) total += group.functions.length;
  }
  return total > maxFunctions;
}

export function prepareDeeper(input, pages, partNames, helpers, functionProofs) {
  const { fields, rows, proof, problems, text, unique } = helpers;
  const parts = fields(input, Object.keys(partNames), 'Deeper pages (the first page and End to end cannot be opened deeper)');
  const deeper = {};
  for (const [kind, title] of Object.entries(partNames)) {
    if (!Object.hasOwn(parts, kind)) continue;
    const label = title + ' deeper';
    if (!Object.hasOwn(pages, kind)) {
      problems.push(label + ' needs its own part page marked found on the first page.');
      continue;
    }
    const groups = parts[kind];
    if (tooLarge(groups)) {
      problems.push(`${label} can show up to ${maxFiles} files and ${maxFunctions} functions. Name fewer files and keep the functions that do this part's work.`);
      continue;
    }
    deeper[kind] = rows(groups, 1, maxFiles, label + ' files').map((value, i) => {
      const fileLabel = `${label} file ${i + 1}`;
      const group = fields(value, ['file', 'functions'], fileLabel);
      const file = text(group.file, fileLabel + ' path');
      const functions = rows(group.functions, 1, maxFunctions, fileLabel + ' functions').map((value, j) => {
        const fnLabel = `${fileLabel} function ${j + 1}`;
        const fn = fields(value, ['name', 'description', 'startLine', 'endLine'], fnLabel);
        const name = text(fn.name, fnLabel + ' name');
        const description = text(fn.description, fnLabel + ' description');
        if (/[\r\n\u2028\u2029]/u.test(name + description)) {
          problems.push(fnLabel + ' needs its name on one line and its description on one line.');
        }
        const source = proof({ file, startLine: fn.startLine, endLine: fn.endLine }, fnLabel);
        functionProofs.add(source);
        return { name, description, proof: source, start: Number.isSafeInteger(fn.startLine) ? fn.startLine : 0 };
      });
      unique(functions.map(fn => JSON.stringify([fn.name, fn.start])), fileLabel + ' function at the same line');
      functions.sort((a, b) => a.start - b.start);
      return { file, functions: functions.map(({ start, ...fn }) => fn) };
    });
    unique(deeper[kind].map(group => group.file), label + ' file');
  }
  return deeper;
}

// The reader has checked the full inclusive range, including the end of long
// functions. Keep its revision when showing only the opening lines in a panel.
export function functionExcerpt(full, original) {
  if (full.lines.length <= excerptLines) return full;
  const lines = full.lines.slice(0, excerptLines);
  return bindExcerpt({
    ...full, lines, endLine: full.startLine + lines.length - 1,
    hiddenLines: lines.some((line, index) => line !== original.lines[index]),
    functionLineCount: full.lines.length,
    comparisonTail: full.lines.slice(excerptLines),
  }, full);
}

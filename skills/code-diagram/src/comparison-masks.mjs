import { maskedRowRevision } from './card-checks.mjs';
import { couldContainMask, fitsSavedMasks, maskShape, privateSpellings } from './mask-shape.mjs';
import { directoryIdentity } from './project-source.mjs';
import { Refusal } from './refusal.mjs';

export const privacyNotice = 'Some text was hidden because it could contain a previously hidden value.';

// Learn an earlier mask when its surrounding public text still delimits it.
// This also protects a repeated value when its old declaration has gone away.
function retainMasks(was, positions, current, remember) {
  const edges = [];
  let previous = 0;
  for (const at of positions) {
    if (!Number.isSafeInteger(at) || at < previous || !was.startsWith('[hidden]', at)) throw new Refusal('The saved private lines could not be read. Draw the diagram again.');
    edges.push(was.slice(previous, at));
    previous = at + '[hidden]'.length;
  }
  edges.push(was.slice(previous));
  // Do not interpret an entire replacement line as a private value.
  if (!edges[0] && !edges.at(-1)) return false;
  if (edges.length === 1 || !current.startsWith(edges[0]) || !current.endsWith(edges.at(-1))) return false;
  let position = edges[0].length;
  const values = [];
  for (let i = 1; i < edges.length; i++) {
    const edge = edges[i];
    const last = i === edges.length - 1;
    if (!last && !edge) return false; // Adjacent masks have no public boundary.
    const end = last ? current.length - edge.length : current.indexOf(edge, position);
    if (end < position) return false;
    // A separator repeated inside a private value could split it at the
    // wrong character and leave part of that value readable elsewhere.
    if (!last && current.indexOf(edge, end + 1) !== -1) return false;
    const candidate = current.slice(position, end);
    // Refuse to join separate quoted strings into a single inferred mask.
    const quote = edges[i - 1].at(-1);
    if (candidate.includes('[hidden]') && candidate !== '[hidden]') return false;
    if (['"', "'", '`'].includes(quote) && candidate.includes(quote)) return false;
    values.push(candidate);
    position = end + edge.length;
  }
  for (const value of values) if (value !== '[hidden]') remember(value);
  return true;
}

// The pre-portable format could identify original rows only in the directory
// where the drawing was made. Keep reading those diagrams without guessing.
function legacyRow(file, mask, raw, identity, revisions) {
  if (!raw || !mask.revision) return undefined;
  if (!revisions.has(file)) {
    revisions.set(file, new Map(raw.map(row => [maskedRowRevision(identity, file, row), row])));
  }
  return revisions.get(file).get(mask.revision);
}

export async function savedMasks(record, boxes, files, root, redactor) {
  const saved = new Map((record.masks ?? []).map(([file, entries]) => [file, new Map(entries)]));
  const rechecked = new Map(Object.entries(record.recheckedMasks ?? {}).map(([n, rows]) => [Number(n), new Map(rows)]));
  function entriesFor(box) {
    return rechecked.get(box.number) ?? saved.get(box.file);
  }
  const seen = new Set();
  const missing = new Set();
  const rawRanges = new Map();
  const currentLines = new Map();
  for (const [file, raw] of files) {
    const ranges = new Map();
    rawRanges.set(file, ranges);
    currentLines.set(file, redactor.redactProof({ file, startLine: 1, endLine: raw.length, lines: raw },
      undefined, [], (row, first, last) => {
        if (!ranges.has(row)) ranges.set(row, []);
        ranges.get(row).push([first, last]);
      }).lines);
  }
  let missingEvidence = false;
  // The tool already printed these exact rows as public evidence in this
  // file. A similarly shaped private row must not change their rendering.
  const publicRows = new Map();
  for (const box of boxes) {
    const entries = entriesFor(box);
    if (!entries) continue;
    if (!publicRows.has(box.file)) publicRows.set(box.file, new Set());
    for (const [offset, row] of box.was.entries()) {
      if (!entries.has(box.startLine + offset)) publicRows.get(box.file).add(row);
    }
  }
  const renderings = new Map();
  const conflicting = new Set();
  const shapes = new Map((record.pastMaskRisks ?? []).map(shape => [JSON.stringify(shape), shape]));
  const portableMasks = [];
  const legacyRevisions = new Map();
  let localIdentity;
  let legacyUnknown = false;

  function rememberRendering(file, raw, visible) {
    if (!renderings.has(file)) renderings.set(file, new Map());
    const table = renderings.get(file);
    // null marks two incompatible saved renderings of this exact source line.
    table.set(raw, table.has(raw) && table.get(raw) !== visible ? null : visible);
  }

  for (const box of boxes) {
    const entries = entriesFor(box);
    if (!entries) continue;
    for (const [offset, visible] of box.was.entries()) {
      const n = box.startLine + offset;
      const key = box.file + '\0' + n;
      const mask = entries.get(n);
      if (!mask) continue;
      const evidence = JSON.stringify([key, visible, mask]);
      if (seen.has(evidence)) continue;
      seen.add(evidence);
      const raw = files.get(box.file);
      if (mask.spans && mask.risks) {
        portableMasks.push({ file: box.file, visible, mask });
        for (const shape of mask.risks) shapes.set(JSON.stringify(shape), shape);
        // Compatible public words and private spans can reproduce the saved
        // rendering. They do not establish that a credential never rotated.
        const current = currentLines.get(box.file);
        const recognized = current?.includes(visible);
        let found = false;
        for (const [i, row] of (raw ?? []).entries()) {
          if (publicRows.get(box.file).has(row) || (recognized && current[i] !== visible)) continue;
          if (!fitsSavedMasks(row, visible, mask.positions, mask.spans)) continue;
          rememberRendering(box.file, row, visible);
          found = true;
        }
        if (!found) {
          missingEvidence = true;
          if (!recognized) missing.add(key);
        }
        continue;
      }

      localIdentity ??= await directoryIdentity(root);
      const row = legacyRow(box.file, mask, raw, localIdentity, legacyRevisions);
      if (row === undefined) {
        legacyUnknown = true;
        continue;
      }
      const whole = visible === '[hidden]' && mask.positions?.length === 1;
      if (whole) redactor.remember(row);
      const recovered = whole || retainMasks(visible, mask.positions, row, redactor.remember);
      if (!recovered || redactor.hide(row) !== visible) {
        legacyUnknown = true;
        rememberRendering(box.file, row, visible);
      }
    }
  }
  const risks = [...shapes.values()];
  let concealed = false;
  function hide(uncertain) {
    if (uncertain) concealed = true;
    return uncertain;
  }
  return {
    visibleLines(file, raw) {
      const safe = localIdentity
        ? redactor.redactProof({ file, startLine: 1, endLine: raw.length, lines: raw }).lines
        : currentLines.get(file);
      const table = renderings.get(file);
      if (!table) return safe;
      return safe.map((line, i) => {
        const prior = table.get(raw[i]);
        if (prior === undefined) return line;
        if (prior !== null) {
          const visible = redactor.hide(prior);
          if (line === raw[i] || line === visible) return visible;
        }
        conflicting.add(file + '\0' + i);
        return '[hidden]';
      });
    },
    // The newly agreed excerpt can share a row with a box that still uses
    // the old evidence. Keep this box's mask positions with its own baseline.
    currentMasks(box, start, shown, raw, identity) {
      const proof = { file: box.file, startLine: start, endLine: start + raw.length - 1, lines: raw };
      const recognized = redactor.redactProof(proof, identity).lines;
      const result = [];
      for (const [i, visible] of shown.entries()) {
        if (visible === raw[i]) continue;
        const n = start + i;
        let mask;
        if (recognized[i] === visible) mask = redactor.maskRows.get(box.file)?.get(n);
        if (!mask) mask = portableMasks.find(entry => entry.file === box.file && entry.visible === visible &&
          fitsSavedMasks(raw[i], visible, entry.mask.positions, entry.mask.spans))?.mask;
        if (!mask && visible === '[hidden]') {
          const shape = maskShape(raw[i]);
          const known = redactor.maskRows.get(box.file)?.get(n)?.risks ?? [];
          const shapes = new Map([shape, ...risks, ...known].map(s => [JSON.stringify(s), s]));
          mask = { positions: [0], spans: [shape], risks: [...shapes.values()] };
        }
        if (!mask) throw new Refusal('The hidden lines could not be preserved for this box. Draw it again before checking it.');
        result.push([n, mask]);
      }
      return result;
    },
    missingContext(box) {
      return missing.size > 0 && box.was.some((_, i) => missing.has(box.file + '\0' + (box.startLine + i)));
    },
    hiddenChange(box, offset, row, now) {
      const was = box.was[offset];
      // A previously withheld whole row may have a different span layout
      // from the redactor's ordinary rendering of the same current row.
      if (was === '[hidden]' || currentLines.get(box.file)[row] !== now) return false;
      const previous = entriesFor(box)?.get(box.startLine + offset);
      const ranges = rawRanges.get(box.file)?.get(row) ?? [];
      if (now !== was && (previous?.positions?.length ?? 0) !== ranges.length) return true;
      if (!previous?.spans?.length || !ranges.length) return false;
      const current = ranges.map(([first, last]) => maskShape(files.get(box.file)[row].slice(first, last)));
      return JSON.stringify(previous.spans) !== JSON.stringify(current);
    },
    hideLine(file, row, now, was, missingContext) {
      // Without the saved context, protect changed rows of that box and
      // private substitutions. Screen independent public rows individually.
      const covered = rawRanges.get(file)?.get(row) ?? [];
      const raw = files.get(file)[row];
      return hide(legacyUnknown || missingContext || conflicting.has(file + '\0' + row) || (missingEvidence && covered.length > 0) ||
        couldContainMask(raw, risks, was, covered) ||
        (/[\\']/u.test(now) && [...privateSpellings(now)].some(spelling =>
          spelling !== now && couldContainMask(spelling, risks, was))));
    },
    hideName(file) {
      return hide(legacyUnknown || couldContainMask(file, risks));
    },
    get notice() { return concealed ? privacyNotice : ''; },
  };
}

import { createHash } from 'node:crypto';
import { sourceMaskParts } from './source-mask-words.mjs';

export const labelKey = publicLabel => createHash('sha256').update(publicLabel).digest('hex');

// These are slot descriptions, never source spellings. They are part of the
// sealed comparison record, together with the card numbers issued at render.
export function wordOrigins(pages) {
  const origins = {};
  if (!pages) return origins;
  const boards = pages.boards ?? {};
  if (pages.frontend && !boards.frontend?.lanes) origins.frontendGroups = true;
  if (pages.backend && !boards.backend?.stages) origins.backendStages = true;
  return origins;
}

// Keep the source of each piece when the renderer adds a sentence to an
// existing description. Offsets refer to the public, already-masked text.
export function appendDescription(item, separators, ...fields) {
  const spans = item.projectSpans ??= [[0, item.description.length]];
  for (const [i, separator] of separators.entries()) {
    item.description += separator;
    if (i < fields.length) {
      const start = item.description.length;
      item.description += fields[i];
      spans.push([start, item.description.length]);
    }
  }
}

// Old labels carry no position proof. Their literal and generated placeholders
// can have identical bytes, so keep their words under the legacy fallback.
export function labelSegments(label, origins) {
  if (!label.includes('[hidden]') || !origins?.labelMasks) return [label];
  return sourceMaskParts(label, origins.labelMasks[labelKey(label)]);
}

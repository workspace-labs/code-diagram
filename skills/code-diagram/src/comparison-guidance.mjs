import { noInventory } from './code-inventory.mjs';

export const panelGuidance = {
  changed: 'The code behind this box is different from when the diagram was drawn, so its words may no longer be true. Ask your agent: check the changed boxes again.',
  moved: 'Nothing to do. The code only moved; the lines are the same.',
  lost: 'The file this box read is not where it was. Do not rely on this box. Ask your agent: draw the diagram again.',
};

export const newFileGuidance = 'If a file matters, ask your agent: draw the diagram again.';

export function hasNewFiles(report) {
  return report.length > 0 && report[0] !== noInventory;
}

// The count strip and the command answer give the owner the same next steps.
export function guidanceLines(changes, moved, lost, newFiles, newFileLine = 'New files are on no page. ' + newFileGuidance) {
  const lines = [];
  if (changes.length) lines.push('Changed boxes may no longer describe the code. Ask your agent: check the changed boxes again.');
  if (lost.length) lines.push('Some boxes lost their files. Do not rely on those boxes. Ask your agent: draw the diagram again.');
  if (hasNewFiles(newFiles)) lines.push(newFileLine);
  if (!lines.length && moved.length) lines.push('Only the line numbers moved. Nothing needs doing.');
  return lines;
}

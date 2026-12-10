export const panelGuidance = {
  changed: 'The code behind this box is different from when the diagram was drawn, so its words may no longer be true. Ask your agent: check the changed boxes again.',
  moved: 'Nothing to do. The code only moved; the lines are the same.',
  lost: 'The file this box read is not where it was. Do not rely on this box. Ask your agent: draw the diagram again.',
  empty: 'This file is empty. Draw this box again when it has lines to read.',
  function: 'This function changed and may have grown or shrunk, so its saved lines may no longer hold all of it. Ask your agent: draw its deeper page again.',
  unverified: 'This mark comes from the saved drawing. The hidden letters could not be compared here.',
};
export const functionGuidance = 'A changed function may have grown or shrunk. Ask your agent: draw its deeper page again.';

export const newFileGuidance = 'If a file matters, ask your agent: draw the diagram again.';

export function hasNewFiles(report) {
  return /^\d+ files? (?:is|are) new /u.test(report[0] ?? '');
}

// The count strip and the command answer give the owner the same next steps.
export const arrowGuidance = 'An arrow on End to end may no longer be true. Ask your agent: draw the diagram again.';

// A fingerprint can identify a changed range without identifying a line.
export const noteSentence = {
  empty: 'The file is now empty.',
  shorter: 'The file ends before the full saved passage fits.',
  head: 'The lines before this function changed, so it may have grown or shrunk.',
  boundary: 'The lines after this function changed, so it may have grown or shrunk.',
  hidden: 'A hidden value in this function changed. Its letters are not shown.',
  hiddenBox: 'A hidden value changed in this box’s cited lines. Its letters are not shown.',
};

// Distinguish an older function's missing boundaries from hidden letters that
// cannot be verified for a box or a function.
export function unverifiedLine(unverified) {
  const count = reason => unverified.filter(box => box.reason === reason).length;
  const older = count('older');
  const sentences = [];
  if (older) {
    sentences.push(older + (older === 1 ? ' function on a deeper page' : ' functions on deeper pages') +
      ' could not be checked for lines added after ' + (older === 1 ? 'its end' : 'their ends') +
      ', because this older diagram did not save where ' + (older === 1 ? 'it ends' : 'they end') + '.');
  }
  const head = count('head');
  if (head) sentences.push(head + (head === 1 ? ' function' : ' functions') +
    ' could not be checked for changes above the saved lines, because this earlier drawing did not record them.');
  for (const [reason, why] of [
    ['key', 'the original comparison key is unavailable on this computer'],
    ['folder', 'the project is not in the folder where the diagram was drawn'],
    ['missingLetters', 'this diagram did not save a usable comparison for those letters in the drawing folder'],
    ['unknownFolder', 'the current project folder could not be identified'],
  ]) {
    const boxes = unverified.filter(box => box.ordinary && box.reason === reason).length;
    if (boxes) {
      const scope = reason === 'folder' ? 'in this folder' : 'letter by letter, because ' + why;
      sentences.push(boxes + (boxes === 1 ? ' box has' : ' boxes have') + ' hidden letters that could not be compared ' + scope + '.');
    }
    const n = count(reason) - boxes;
    if (n) sentences.push(n + (n === 1 ? ' function with hidden letters' : ' functions with hidden letters') +
      ' could not be compared letter by letter, because ' + why + '.');
  }
  return sentences.join(' ');
}

export function unverifiedGuidance(unverified) {
  const functions = unverified.filter(box => !box.ordinary).length;
  const lines = [];
  if (functions) lines.push(functions === 1 ? 'To check that function, ask your agent: draw its deeper page again.'
    : 'To check those functions, ask your agent: draw their deeper pages again.');
  if (functions < unverified.length) {
    lines.push('To check the hidden letters here, ask your agent: draw the diagram again.');
  }
  return lines.join(' ');
}

export function guidanceLines(changes, moved, lost, newFiles, newFileLine = 'New files are on no page. ' + newFileGuidance, arrows, unverified = []) {
  const lines = [];
  const needKey = changes.filter(box => box.readingNeedsKey).map(box => box.number);
  if (needKey.length) lines.push('Restore the comparison key or draw again before requesting a new reading for ' +
    (needKey.length === 1 ? 'box ' : 'boxes ') + needKey.join(', ') + '.');
  if (changes.some(box => !box.endMoved && !box.readingNeedsKey && box.note !== 'empty')) lines.push('Changed boxes may no longer describe the code. Ask your agent: check the changed boxes again.');
  if (changes.some(box => !box.endMoved && box.note === 'empty')) lines.push('For a box whose file is empty, draw it again when it has lines to read.');
  if (changes.some(box => box.endMoved)) lines.push(functionGuidance);
  if (lost.length) lines.push('Some boxes lost their files. Do not rely on those boxes. Ask your agent: draw the diagram again.');
  if (arrows?.changed.length || arrows?.lost.length || arrows?.unverified?.length) lines.push(arrowGuidance);
  else if (arrows?.unsaved) lines.push('To compare those arrows, ask your agent: draw the diagram again.');
  if (hasNewFiles(newFiles)) lines.push(newFileLine);
  if (unverified.length) lines.push(unverifiedGuidance(unverified));
  if (!lines.length && moved.length) lines.push('Only the line numbers moved. Nothing needs doing.');
  return lines;
}

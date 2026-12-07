import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { readPart } from './read-part.mjs';

let temporary;
let projectDir;
before(async () => {
  temporary = await mkdtemp(path.join(tmpdir(), 'read-part-'));
  projectDir = path.join(temporary, 'project');
  await mkdir(path.join(projectDir, 'src'), { recursive: true });
  await writeFile(path.join(projectDir, 'src', 'first.txt'), 'skip\r\n  indented\t\r\n\r\n<end>\r\n');
  await writeFile(path.join(projectDir, 'second.txt'), 'single unterminated line');
  await writeFile(path.join(temporary, 'outside.txt'), 'outside the project');
});
after(async () => {
  if (temporary) await rm(temporary, { recursive: true, force: true });
});

function card(overrides = {}) {
  return {
    title: 'Read a line', file: 'src/first.txt', startLine: 1, endLine: 1,
    description: 'This line supplies text.', ...overrides
  };
}

function list(...cards) {
  return { project: 'Sample', part: { name: 'Reading', cards } };
}

test('copies inclusive ranges in card order, with whitespace and blank lines intact', async () => {
  const input = list(card({ startLine: 2, endLine: 4 }), card({ file: 'second.txt' }), card());
  const result = await readPart(projectDir, input);
  assert.deepEqual(result.part.cards.map(entry => entry.lines), [
    ['  indented\t', '', '<end>'], ['single unterminated line'], ['skip']
  ]);
  assert.equal(Object.hasOwn(input.part.cards[0], 'lines'), false);
});

test('refuses missing files, directories and ranges past the last physical line', async () => {
  await assert.rejects(readPart(projectDir, list(card(), card({ file: 'absent.txt' }))), { code: 'ENOENT' });
  await assert.rejects(readPart(projectDir, list(card({ file: 'src' }))), /regular file/);
  await assert.rejects(readPart(projectDir, list(card({ startLine: 5, endLine: 5 }))), /has 4 lines/);
});

test('refuses malformed lists, agent-supplied source and invalid ranges', async () => {
  const missingFile = card();
  delete missingFile.file;
  for (const invalid of [
    null, { project: 'Sample' }, list(), list(null), list(missingFile),
    list(card({ lines: ['typed by the caller'] })), list(card({ description: ' ' })),
    list(card({ startLine: 0 })), list(card({ endLine: 0 })), list(card({ endLine: 1.5 })),
    list(card({ startLine: '1' }))
  ]) {
    await assert.rejects(readPart(projectDir, invalid));
  }
});

test('requires a path relative to the selected project, on every host platform', async () => {
  for (const file of ['../outside.txt', '/outside.txt', 'C:/outside.txt', 'C:outside.txt', 'src\\first.txt']) {
    await assert.rejects(readPart(projectDir, list(card({ file }))), /project-relative/);
  }
});

test('checks the real destination of a directory link before reading', async () => {
  await symlink(temporary, path.join(projectDir, 'linked'), 'junction');
  await assert.rejects(readPart(projectDir, list(card({ file: 'linked/outside.txt' }))), /outside the project/);
});

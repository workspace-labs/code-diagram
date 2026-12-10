import '../suite-home.mjs';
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
  await assert.rejects(readPart(projectDir, list(card(), card({ file: 'absent.txt' }))), {
    message: '1. Card 2 "Read a line": the file absent.txt does not exist in the project.'
  });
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
    await assert.rejects(readPart(projectDir, list(card({ file }))), /path inside the project/);
  }
});

test('checks the real destination of a directory link before reading', async () => {
  await symlink(temporary, path.join(projectDir, 'linked'), 'junction');
  await assert.rejects(readPart(projectDir, list(card({ file: 'linked/outside.txt' }))), /outside the project/);
});

test('reports all the problems, including other cards when the list itself is invalid', async () => {
  await writeFile(path.join(projectDir, 'bytes.bin'), Buffer.from([0xc3, 0x28]));
  await writeFile(path.join(projectDir, 'control.bin'), Buffer.from([65, 66, 1, 7]));
  const input = list(
    card({ title: 'First', file: 'missing.txt', description: '' }),
    card({ title: 'Second', endLine: 52 }),
    card({ title: 'Third', file: 'bytes.bin' }),
    card({ title: 'Fourth', file: '../outside.txt' }),
    card({ title: 'Fifth', file: 'control.bin' })
  );
  input.project = '';
  await assert.rejects(readPart(projectDir, input), error => {
    const lines = error.message.split('\n');
    assert.equal(lines.length, 7);
    lines.forEach((line, index) => assert.ok(line.startsWith(`${index + 1}. `), line));
    assert.match(lines[0], /project name/i);
    assert.match(lines[1], /Card 1 "First".*description/);
    assert.match(lines[2], /Card 1 "First".*missing\.txt does not exist/);
    assert.match(lines[3], /Card 2 "Second".*4 lines.*line 52/);
    assert.match(lines[4], /Card 3 "Third".*bytes\.bin.*text file/);
    assert.match(lines[5], /Card 4 "Fourth".*path inside the project/);
    assert.match(lines[6], /Card 5 "Fifth".*control\.bin.*text file/);
    assert.ok(!error.message.includes(temporary));
    return true;
  });
});

test('diagnostics omit absolute paths and stay on one line per reason', async () => {
  const file = path.join(projectDir, 'missing.txt');
  const input = list(card({ title: 'Read ' + file + '\ncontinued', file }));
  await assert.rejects(readPart(projectDir, input), error => {
    assert.match(error.message, /^1\. Card 1 "Read \[path hidden\]": .*path inside the project.*\.$/u);
    assert.ok(!error.message.includes(file));
    return true;
  });
});

test('learns secrets from a later file before reporting earlier titles and missing paths', async () => {
  const value = ['made', 'up', 'for', 'test'].join('-');
  const file = 'later.txt';
  await writeFile(path.join(projectDir, file), 'unused\n' + value + '\n');
  const input = list(
    card({ title: 'Read ' + value, file: value + '.txt' }),
    card({ file, startLine: 1, endLine: 1 })
  );
  let observed = false;
  const redactor = {
    observe(source) { observed ||= source.includes(value); },
    hide(text) { return observed ? text.replaceAll(value, '[hidden]') : text; },
  };
  await assert.rejects(readPart(projectDir, input, redactor), {
    message: '1. Card 1 "Read [hidden]": the file [hidden].txt does not exist in the project.'
  });
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { diagramLooks } from './look-files.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const file = 'shelf.js';

async function mark(t, before, after) {
  const root = await mkdtemp(path.join(tmpdir(), 'change-pen-wording-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const write = rows => writeFile(path.join(project, file), [...rows, 'finishShelf();'].join('\n') + '\n');
  await write(before);
  const list = path.join(root, 'list.json');
  await writeFile(list, JSON.stringify({
    project: 'Colour shelf', part: { name: 'Shelf', cards: [{
      title: 'Prepare the shelf', description: 'Read the current shades.',
      file, startLine: 1, endLine: before.length + 1,
    }] },
  }));
  const original = path.join(root, 'original.html');
  const marked = path.join(root, 'marked.html');
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { stdio: 'pipe' });
  run(project, list, original);
  await write(after);
  run('--mark', project, original, marked);
  return Promise.all(diagramLooks(marked).map(async look => ({
    name: look.filename, html: await readFile(path.join(root, look.filename), 'utf8'),
  })));
}

function sentences(html) {
  const panel = [...html.matchAll(/<p class="change-pen-panel-note">[\s\S]*?<\/b><\/span><span>This is the line\. (.*?)<\/span><\/p>/gu)]
    .map(match => match[1]);
  const notes = [...html.matchAll(/<li class="change-pen-notes-entry"><p>Line (\d+) of <u>shelf\.js<\/u> changed\. (.*?)<\/p>/gu)]
    .map(match => match[2]);
  return { panel, notes };
}

test('R1: Notes and panels share brief, masked wording in every look', async t => {
  const before = ['  return renderShelf(amber);', 'chooseShade(' + 'a'.repeat(52) + ');', ''];
  const after = ['  return renderShelf(violet);', 'chooseShade(' + 'z'.repeat(52) + ');', 'shelfReady = true;'];
  const expected = [
    'It read <u>amber</u>. Now it reads <u>violet</u>.',
    'It read <u>' + 'a'.repeat(43) + '…</u>. Now it reads <u>' + 'z'.repeat(43) + '…</u>.',
    'It read <u>an empty line</u>. Now it reads <u>shelfReady = true;</u>.',
  ];
  for (const { name, html } of await mark(t, before, after)) {
    const { panel, notes } = sentences(html);
    assert.deepEqual(panel, expected, name + ' panel');
    assert.ok(notes.every(note => !/<(?:code|pre)\b/u.test(note)), name + ' Notes quotes excerpts without code blocks');
    for (const wholeLine of [...before.slice(0, 2), ...after.slice(0, 2)]) {
      assert.ok(!notes.some(note => note.includes(wholeLine.trim())), name + ' Notes omits full code lines');
    }
    assert.deepEqual(notes, panel, name + ' Notes uses the same wording and underlines');
  }

  const oldKey = 'RoundTwoFakeNectar847961';
  const newKey = 'RoundTwoFakeCopperLantern736018';
  const secretLine = value => 'const apiKey = "' + value + '";';
  for (const extra of ['', ' // review']) {
    for (const { name, html } of await mark(t, [secretLine(oldKey)], [secretLine(newKey) + extra])) {
      for (const value of [oldKey, newKey]) {
        for (let i = 0; i <= value.length - 8; i++) {
          assert.ok(!html.includes(value.slice(i, i + 8)), name + ' hides every eight-letter or digit fragment of the synthetic keys');
        }
      }
      const { panel, notes } = sentences(html);
      assert.deepEqual(panel, ['A hidden value changed.'], name + ' panel');
      assert.deepEqual(notes, panel, name + ' Notes shows only the hidden-value sentence');
    }
  }
});

test('R2: additions and removals have separate wording in Notes and panels', async t => {
  const before = ['  return renderShelf(amber);', '  checkShelf(violet); // archived'];
  const after = ['  return renderShelf(amber); // review', '  checkShelf(violet);'];
  const expected = ['It now also reads <u>// review</u>.', 'It no longer reads <u>// archived</u>.'];
  for (const { name, html } of await mark(t, before, after)) {
    const { panel, notes } = sentences(html);
    assert.deepEqual(panel, expected, name + ' panel');
    assert.deepEqual(notes, expected, name + ' Notes');
  }
});

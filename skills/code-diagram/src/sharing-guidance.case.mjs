import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

test('R4-03: the sharing guidance covers folder and hidden-line comparisons across diagrams', async () => {
  const guidance = await readFile(new URL('../references/card-list.md', import.meta.url), 'utf8');
  assert.match(guidance, /comparing two diagrams[^.]*same project folder/iu);
  assert.match(guidance, /two panels[^.]*same complete hidden line/iu);
});

test('R4-03: only the original folder links the same hidden evidence across two drawings', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'sharing-guidance-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'original');
  const copy = path.join(root, 'copy');
  await mkdir(folder);
  const files = ['one.js', 'two.js'];
  const source = word => 'const drinkPassword = "' + word + '";\n';
  const cards = files.map(file => ({
    file, startLine: 1, endLine: 1, title: file, description: 'Read the setting.',
  }));
  async function record(folder) {
    const model = await readDiagram(folder, { project: 'Cafe', part: { name: 'Settings', cards } });
    const html = await renderPage(model, { date: '2026-12-10', reason: 'no-git' });
    for (const hidden of ['teacups', 'kettles', root]) {
      assert.ok(!html.includes(hidden), 'drawing contains a hidden sample or folder name');
    }
    return JSON.parse(html.match(/<template id="source-comparison">([^<]+)<\/template>/u)[1]);
  }
  for (const file of files) await writeFile(path.join(folder, file), source('teacups'));
  const first = await record(folder);
  assert.match(first.folder, /^[a-f0-9]{64}$/u);
  assert.match(first.letters[1], /^[a-f0-9]{64}$/u);
  assert.equal(first.letters[1], first.letters[2]);
  await writeFile(path.join(folder, files[1]), source('kettles'));
  const next = await record(folder);
  assert.equal(first.folder, next.folder);
  assert.equal(first.letters[1], next.letters[1]);
  assert.notEqual(first.letters[2], next.letters[2]);
  await cp(folder, copy, { recursive: true });
  const copied = await record(copy);
  assert.notEqual(next.folder, copied.folder);
  assert.notEqual(next.letters[1], copied.letters[1]);
});

test('F20: the four-file handover warns the owner and asks them to inspect newly shared code', async () => {
  const skill = await readFile(new URL('../SKILL.md', import.meta.url), 'utf8');
  const steps = skill.split(/^\d+\. /mu);
  assert.ok(steps[11].includes('This file contains lines of your code. Share it only with people who may see them.'));
  assert.match(steps[11], /ask the owner to open the (?:source |proof )?panels[^.]*before[^.]*shar/i);
  const [mark, apply] = steps[2].split('Apply its agreements');
  for (const handover of [mark, apply]) {
    assert.match(handover, /ask the owner to open[^.]*panel[^.]*before first sharing/iu);
  }
  for (const number of [2, 4, 5, 13]) assert.match(steps[number], /step 11/i, 'handover in step ' + number);
});

test('F20 control: the owner sees only the overview before approving the other pages', async () => {
  const skill = await readFile(new URL('../SKILL.md', import.meta.url), 'utf8');
  assert.match(skill, /Show the owner only “What this project has”/u);
  assert.match(skill, /Wait for the owner's yes\.[\s\S]*?6\. After that yes, keep the approved overview/u);
});

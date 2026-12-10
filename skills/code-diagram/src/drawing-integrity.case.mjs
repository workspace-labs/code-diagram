import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { checkDiagram, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'printed-label-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const project = path.join(folder, 'project');
  await mkdir(project);
  const file = 'labels.js';
  await writeFile(path.join(project, file), 'readLabel();\nsetLabel();\n');
  const cards = ['Read the label', 'Set the label'].map((title, i) => ({
    title, description: 'Handle this label.', file, startLine: i + 1, endLine: i + 1,
  }));
  const model = await readDiagram(project, { project: 'Labels', part: { name: 'Labels', cards } });
  const input = path.join(folder, 'drawing.html');
  for (const look of diagramLooks(input)) {
    const html = await renderPage(model, { date: '2026-12-08', reason: 'no-git' }, [], look);
    await writeFile(path.join(folder, look.filename), html);
  }
  return { folder, project, input, html: await readFile(input, 'utf8') };
}

test('changing two panel claims lists both original box titles before any project read, identically on check and mark', async t => {
  const { folder, input, html } = await fixture(t);
  const changed = html.replace('id="name-1">Read the label', 'id="name-1">Changed by hand')
    .replace('<code>setLabel();</code>', '<code>changedByHand();</code>');
  await writeFile(input, changed);
  const missingProject = path.join(folder, 'does-not-exist');
  const message = 'This diagram file was changed after it was drawn.\n1. Box 1 — Read the label.\n2. Box 2 — Set the label.';
  await assert.rejects(checkDiagram(missingProject, input), { message });
  await assert.rejects(markDiagram(missingProject, input, path.join(folder, 'output.html')), { message });
});

test('each look protects the visible title on the card separately from its panel', async t => {
  const { input, folder } = await fixture(t);
  for (const look of diagramLooks(input)) {
    const html = await readFile(path.join(folder, look.filename), 'utf8');
    assertDrawingIntact(html);
    const changed = html.replace('class="card-title">Read the label', 'class="card-title">Different claim');
    assert.throws(() => assertDrawingIntact(changed), /Box 1 — Read the label/u);
  }
});

test('version on the date line and in the comparison record comes from the current metadata', async t => {
  const { folder, input } = await fixture(t);
  const skill = await readFile(new URL('../SKILL.md', import.meta.url), 'utf8');
  const version = skill.match(/  version: "([^"]+)"/u)[1];
  for (const look of diagramLooks(input)) {
    const html = await readFile(path.join(folder, look.filename), 'utf8');
    assert.ok(html.match(/id="diagram-stamp"[^>]*>([^<]+)<\/p>/u)[1].includes('by code-diagram ' + version));
    const record = JSON.parse(html.match(/id="source-comparison">([^<]+)<\/template>/u)[1]);
    assert.equal(record.skillVersion, version);
  }
});

test('a genuine tool-marked comparison can be rechecked but a manual edit of its now row is refused', async t => {
  const { folder, project, input } = await fixture(t);
  await writeFile(path.join(project, 'labels.js'), 'readNewLabel();\nsetLabel();\n');
  const output = path.join(folder, 'marked.html');
  await markDiagram(project, input, output);
  const html = await readFile(output, 'utf8');
  assertDrawingIntact(html);
  assert.match(await checkDiagram(project, output), /1 box has changed/u);
  await markDiagram(project, output, path.join(folder, 'checked-again.html'));
  const changed = html.replace('<code>readNewLabel();</code>', '<code>editedNow();</code>');
  assert.notEqual(changed, html);
  await writeFile(output, changed);
  await assert.rejects(checkDiagram(project, output), /changed after it was drawn.*\n1. Box 1 — Read the label/u);
});

test('marking a set with an edited companion reports the affected box', async t => {
  const { folder, project, input } = await fixture(t);
  const sibling = path.join(folder, diagramLooks(input)[3].filename);
  const html = await readFile(sibling, 'utf8');
  await writeFile(sibling, html.replace('id="name-2">Set the label', 'id="name-2">Another title'));
  await assert.rejects(markDiagram(project, input, path.join(folder, 'new.html')), /changed after it was drawn.*\n1. Box 2 — Set the label/u);
});

test('altering hidden comparison inputs refuses the drawing without repeating edited text', async t => {
  const { html } = await fixture(t);
  const changed = html.replace('"keys":[]', '"keys":["made-up-private-edit"]');
  assert.notEqual(changed, html);
  assert.throws(() => assertDrawingIntact(changed), { message: 'This diagram file was changed after it was drawn.' });
  const stamp = html.replace('Drawn 8 December', 'Drawn 9 December');
  assert.notEqual(stamp, html);
  assert.throws(() => assertDrawingIntact(stamp), { message: 'This diagram file was changed after it was drawn.' });
  const dropped = html.replace(/<template id="drawing-integrity">[^<]*<\/template>\n/u, '');
  assert.throws(() => assertDrawingIntact(dropped), { message: 'This diagram file was changed after it was drawn.' });
});

test('the redacted part of a function saved below its opening lines belongs to its box', async t => {
  const { html } = await fixture(t);
  const changed = html.replace('"tails":{}', '"tails":{"2":["handwritten extra line"]}');
  assert.notEqual(changed, html);
  assert.throws(() => assertDrawingIntact(changed), {
    message: 'This diagram file was changed after it was drawn.\n1. Box 2 — Set the label.',
  });
});

test('changing the count strip of a marked file is detected before restoring its baseline', async t => {
  const { folder, project, input } = await fixture(t);
  await writeFile(path.join(project, 'labels.js'), 'aNewLabel();\nsetLabel();\n');
  const marked = path.join(folder, 'marked.html');
  await markDiagram(project, input, marked);
  const html = await readFile(marked, 'utf8');
  const edited = html.replace('1 CHANGED · 0 OF 2 STILL CHECKED', 'Both boxes have been checked');
  assert.notEqual(edited, html);
  await writeFile(marked, edited);
  await assert.rejects(checkDiagram(project, marked), { message: 'This diagram file was changed after it was drawn.' });
});

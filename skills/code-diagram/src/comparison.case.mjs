import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compareDrawing } from './comparison.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';
import { diagramLooks } from './look-files.mjs';
import { markDrawing, originalDrawing } from './marked-drawing.mjs';

async function fixture(t, { precedingFunction = false } = {}) {
  const project = await mkdtemp(path.join(tmpdir(), 'compare-pigments-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  const write = (file, content) => writeFile(path.join(project, file), content);
  const proof = { file: 'settings.js', startLine: 1, endLine: 1 };
  const palette = { file: 'palette.js', startLine: 1, endLine: 1 };
  const parts = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
  const box = title => ({ title, description: 'Read a setting.' });
  const list = {
    project: 'Colours',
    overview: { cards: parts.map(title => title === 'Keys and secrets'
      ? { title, status: 'found', description: 'Read a setting.', ...proof } : { title, status: 'missing' }) },
    pages: {
      keys: [{ proof, key: box('PIGMENT'), location: box('Palette settings'), uses: { ...box('Read a pigment'), proof: palette } }],
      deeper: { keys: [{ file: palette.file, functions: [{ name: 'paint', description: 'Read this colour.', startLine: 1, endLine: 14 }] }] },
    },
  };
  const rows = ['first brush', ...Array(12).fill('next brush'), 'finish("<last & brush>")'];
  if (precedingFunction) {
    rows.unshift('prepare the palette');
    const [paint] = list.pages.deeper.keys[0].functions;
    paint.startLine++;
    paint.endLine++;
    list.pages.deeper.keys[0].functions.unshift({ name: 'prepare', description: 'Prepare the palette.', startLine: 1, endLine: 1 });
  }
  await write(proof.file, 'const PIGMENT = "pretend-old-mauve";\n');
  await write(palette.file, rows.join('\n'));
  const model = await readDiagram(project, list);
  const draft = await renderPage(model);
  const agreed = [...draft.matchAll(/id="panel-(\d+)"[^>]+data-fingerprint="([a-f0-9]{64})"/gu)]
    .map(([, n, fingerprint]) => ({ card: Number(n), fingerprint }));
  const html = await renderPage(model, undefined, agreed);
  return { project, rows, write, html, model, agreed };
}

test('F07: every look withholds unseen function words and still finds their changed line', async t => {
  const { project, rows, write, model, agreed } = await fixture(t);
  const looks = await Promise.all(diagramLooks('prices.html').map(look => renderPage(model, undefined, agreed, look)));
  for (const html of looks) {
    assert.doesNotMatch(html, /last (?:&amp;|&) brush/u);
    assert.match(html, /first brush/u);
    assert.equal((await compareDrawing(project, html)).changes.length, 0);
  }
  rows[13] = 'finish("changed plum");';
  await write('palette.js', rows.join('\n'));
  for (const html of looks) {
    const comparison = await compareDrawing(project, html, { forReader: true });
    assert.deepEqual(comparison.changes.map(box => box.lineNumbers), [[14]]);
    assert.equal(comparison.changes[0].endMoved, true);
    const marked = markDrawing(html, comparison.changes, '2026-12-10', comparison);
    assert.doesNotMatch(marked, /last (?:&amp;|&) brush/u);
    assert.match(marked, /Previous line was not saved/u);
    assert.match(marked, /changed plum/u);
    assert.equal(originalDrawing(marked), html);
  }
});

test('comparison includes redacted lines beyond the twelve shown for an agreed function', async t => {
  const { project, rows, write, html } = await fixture(t);
  rows[13] = 'finish("<new & brush>")';
  await write('palette.js', rows.join('\n'));
  const { changes } = await compareDrawing(project, html);
  assert.equal(changes.length, 1);
  const [box] = changes;
  assert.equal(box.page, 'Keys and secrets · deeper');
  assert.equal(box.title, 'paint');
  assert.deepEqual(box.lineNumbers, [14]);
  assert.equal(box.visibleLineCount, 12);
  assert.equal(box.was[13], null);
  assert.equal(box.now[13], 'finish("<new & brush>")');
  assert.equal(box.checked, true);
});

test('comparison learns declared private settings across files before preparing any change', async t => {
  const { project, rows, write, html } = await fixture(t);
  const secret = 'pretend-new-cobalt';
  // The old value is still declared in a fallback scope. Both values are known,
  // so the change can show its public words while hiding the new one.
  await write('settings.js', 'const PIGMENT = "' + secret + '";\n{\nconst PIGMENT = "pretend-old-mauve";\n}\n');
  rows[0] = 'pick("' + secret + '")';
  await write('palette.js', rows.join('\n'));
  const result = await compareDrawing(project, html);
  const palette = result.changes.filter(box => box.file === 'palette.js');
  const settings = result.changes.filter(box => box.file === 'settings.js');
  assert.equal(palette.length, 2);
  assert.ok(palette.every(box => box.now[0] === 'pick("[hidden]")' && box.nowHidden));
  assert.equal(settings.length, 3);
  assert.ok(settings.every(box => box.now[0] === box.was[0] && box.hiddenChangedLines.has(1)));
  assert.ok(!JSON.stringify(result).includes(secret));
  result.assertSafeForOutput(html);
});

test('a previously public line that now contains a private value is masked in the report', async t => {
  const { project, write, html } = await fixture(t);
  await write('settings.js', 'const PIGMENT = "first brush";\n');
  const result = await compareDrawing(project, html);
  assert.ok(result.changes.length > 0);
  assert.ok(!JSON.stringify(result).includes('first brush'));
  assert.throws(() => result.assertSafeForOutput(html), /now contains words the project identifies as secret/u);
});

test('an earlier drawing with fingerprints opens normally and asks for a fresh drawing before marking', async t => {
  const { project, html } = await fixture(t);
  const earlier = html.replace(/<template id="drawing-integrity">[^<]*<\/template>\n/u, '').replace(/  <template id="source-comparison">[^<]*<\/template>\n/u, '');
  assert.ok(earlier.includes('data-fingerprint='));
  const result = await compareDrawing(project, earlier);
  assert.equal(result.legacy, true);
  assert.match(result.message, /older code-diagram.*read its saved lines.*Draw it again once/u);
  assert.deepEqual(result.changes, []);
});

test('a surviving use keeps its earlier mask after its declaration disappears', async t => {
  const { project, write } = await fixture(t);
  const value = 'imaginary-lilac';
  const file = 'brush.js';
  const card = { title: 'Brush\nlabel', description: 'Use a colour.', file, startLine: 1, endLine: 3 };
  await write(file, 'const token = "' + value + '";\npaint("' + value + '");\nfirst();');
  const before = await renderPage(await readDiagram(project, {project: 'Brush', part: {name: 'Paint', cards: [card]}}));
  assert.ok(!before.includes(value));
  await write(file, '// Declaration removed\npaint("' + value + '");\nsecond("' + value + '");');
  const result = await compareDrawing(project, before);
  assert.equal(result.message.split('\n').length, 3);
  assert.equal(result.changes[0].now[1], 'paint("[hidden]");');
  assert.equal(result.changes[0].now[2], '[hidden]');
  result.assertSafeForOutput(before);
  assert.ok(!JSON.stringify(result).includes(value));
});

test('unchanged source stays matched when the old list wording was its only secret declaration', async t => {
  const { project, write } = await fixture(t);
  const value = 'imaginary-turquoise';
  const file = 'ordinary.js';
  const card = { title: 'Brush', description: 'token = "' + value + '"', file, startLine: 1, endLine: 1 };
  await write(file, 'use("' + value + '");');
  const html = await renderPage(await readDiagram(project, { project: 'Paint', part: { name: 'Brush', cards: [card] } }));
  assert.ok(!html.includes(value));
  const result = await compareDrawing(project, html);
  assert.equal(result.message, 'This diagram still matches the code.');
  result.assertSafeForOutput(html);
});

test('if an earlier mask loses its surroundings, the changed line stays private in the marked copy', async t => {
  const { project, write } = await fixture(t);
  const value = 'imaginary-maroon';
  const file = 'ordinary.js';
  const card = { title: 'Brush', description: 'token = "' + value + '"', file, startLine: 1, endLine: 1 };
  await write(file, 'use("' + value + '");');
  const html = await renderPage(await readDiagram(project, { project: 'Paint', part: { name: 'Brush', cards: [card] } }));
  await write(file, 'const label = "' + value + '";');
  const result = await compareDrawing(project, html);
  assert.ok(!result.message.includes(value));
  assert.ok(!JSON.stringify(result).includes(value));
  assert.deepEqual(result.changes[0].now, ['[hidden]']);
  result.assertSafeForOutput(html);
});

test('a literal bracketed word is compared as ordinary source text', async t => {
  const { project, write } = await fixture(t);
  const file = 'ordinary.js';
  const card = { title: 'Read', description: 'Read a label.', file, startLine: 1, endLine: 1 };
  await write(file, 'show("[hidden]");');
  const html = await renderPage(await readDiagram(project, { project: 'Brush', part: { name: 'Labels', cards: [card] } }));
  await write(file, 'show("blue");');
  const result = await compareDrawing(project, html);
  assert.deepEqual(result.changes[0].was, ['show("[hidden]");']);
  assert.deepEqual(result.changes[0].now, ['show("blue");']);
});

test('recognizing a new credential never exposes its old value beside it', async t => {
  const { project, write } = await fixture(t);
  const file = 'brush.js';
  const card = { title: 'Brush', description: 'Read a setting.', file, startLine: 1, endLine: 1 };
  await write(file, 'const token = "pretend-brown";');
  const html = await renderPage(await readDiagram(project, { project: 'Brush', part: { name: 'Labels', cards: [card] } }));
  await write(file, 'const token = "pretend-purple"; show("pretend-brown");');
  const result = await compareDrawing(project, html);
  assert.deepEqual(result.changes[0].now, ['[hidden]']);
  for (const secret of ['pretend-brown', 'pretend-purple']) assert.ok(!JSON.stringify(result).includes(secret));
  result.assertSafeForOutput(html);
});

test('republication also protects old labels used only in board attributes', async t => {
  const { project, write, html } = await fixture(t);
  const old = html.replace('<main class="scrolling">', '<main class="scrolling" data-ref="old-palette">');
  await write('settings.js', 'const PIGMENT = "old-palette";');
  await assert.rejects(compareDrawing(project, old), /changed after it was drawn/u);
  const result = await compareDrawing(project, html);
  assert.throws(() => result.assertSafeForOutput(old), /now contains words the project identifies as secret/u);
});

test('F01 round 5: extra rows before the first checked function require a new drawing', async t => {
  const { project, rows, write, html } = await fixture(t);
  await write('palette.js', ['// inserted', '', '', ...rows].join('\n'));
  const result = await compareDrawing(project, html);
  const fn = result.changes.find(box => box.title === 'paint');
  assert.equal(fn.endMoved, true);
  assert.equal(fn.note, 'head');
  assert.deepEqual(fn.lineNumbers, []);
  assert.equal(fn.checked, true);
  assert.equal(fn.newStartLine, 4);
  assert.equal(fn.now.length, 14);
});

test('a checked function follows its complete saved tail through a move and an edit', async t => {
  const { project, rows, write, html } = await fixture(t, { precedingFunction: true });
  await write('palette.js', ['// inserted', '', '', ...rows].join('\n'));
  let result = await compareDrawing(project, html);
  const fn = result.moved.find(box => box.title === 'paint');
  assert.equal(fn.checked, true);
  assert.equal(fn.newStartLine, 5);
  assert.equal(fn.now.length, 14);
  assert.equal(fn.now[13], rows[14]);
  rows[14] = 'finish("next");';
  await write('palette.js', ['// inserted', '', '', ...rows].join('\n'));
  result = await compareDrawing(project, html);
  const edited = result.changes.find(box => box.title === 'paint');
  assert.equal(edited.estimated, true);
  assert.deepEqual(edited.lineNumbers, [18]);
  assert.equal(edited.now[13], rows[14]);
  await write('palette.js', rows.slice(0, 12).join('\n'));
  result = await compareDrawing(project, html, { forReader: true });
  const shorter = result.changes.find(box => box.title === 'paint');
  assert.deepEqual(result.lost, []);
  assert.deepEqual([shorter.startLine, shorter.was.length], [2, 14]);
  assert.equal(shorter.newStartLine, 2);
  assert.deepEqual(shorter.now, rows.slice(1, 12));
  assert.equal(shorter.endMoved, true);
  assert.equal(shorter.fingerprint, undefined);
  assert.match(result.message, /draw its deeper page again/u);
});

test('the original cross-file rotation with no surviving old declaration hides both changed rows', async t => {
  const { project, rows, write, html } = await fixture(t);
  const secret = 'pretend-new-cobalt';
  await write('settings.js', 'const PIGMENT = "' + secret + '";\n');
  rows[0] = 'pick("' + secret + '")';
  await write('palette.js', rows.join('\n'));
  const result = await compareDrawing(project, html);
  const palette = result.changes.filter(box => box.file === 'palette.js');
  assert.equal(palette.length, 2);
  for (const box of palette) {
    assert.equal(box.now[0], '[hidden]');
    assert.equal(box.nowHidden, true);
  }
  for (const privateValue of ['pretend-old-mauve', secret]) assert.ok(!JSON.stringify(result).includes(privateValue));
  result.assertSafeForOutput(html);
});

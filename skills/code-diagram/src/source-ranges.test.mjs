import assert from 'node:assert/strict';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compareDrawing } from './comparison.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

async function trial(t, lines, startLine, endLine, description = 'Read these lines.') {
  const root = await mkdtemp(path.join(tmpdir(), 'shift-source-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const write = (file, rows) => writeFile(path.join(root, file), rows.join('\n'));
  await write('spin.js', lines);
  await write('still.js', ['rest();']);
  const cards = [
    { title: 'Spin', description, file: 'spin.js', startLine, endLine },
    { title: 'Rest', description: 'Wait a moment.', file: 'still.js', startLine: 1, endLine: 1 },
  ];
  const model = await readDiagram(root, { project: 'Spindle', part: { name: 'Turns', cards } });
  const draft = await renderPage(model);
  const agreed = [...draft.matchAll(/id="panel-(\d+)"[^>]+data-fingerprint="([a-f0-9]{64})"/gu)]
    .map(([, number, fingerprint]) => ({ card: Number(number), fingerprint }));
  const html = await renderPage(model, undefined, agreed);
  return { root, html, write, check: () => compareDrawing(root, html) };
}

const wheel = ['heading', 'start();', 'spin();', 'stop();', 'footer'];

test('an exact block pushed down or pulled up keeps its agreement and gets its new location', async t => {
  const { check, write } = await trial(t, wheel, 2, 4);
  for (const [rows, expected] of [[[...wheel.slice(0, 1), '', '', '', ...wheel.slice(1)], 5], [wheel.slice(1), 1]]) {
    await write('spin.js', rows);
    const result = await check();
    assert.deepEqual(result.changes, []);
    assert.deepEqual(result.lost, []);
    assert.equal(result.moved.length, 1);
    assert.equal(result.moved[0].startLine, 2);
    assert.equal(result.moved[0].newStartLine, expected);
    assert.equal(result.moved[0].checked, true);
    assert.deepEqual(result.moved[0].now, wheel.slice(1, 4));
  }
});

test('duplicate blocks choose nearest first line, then the earlier one on a tie', async t => {
  const { check, write } = await trial(t, ['a', 'b', 'c', 'd', 'spin();'], 5, 5);
  await write('spin.js', ['spin();', '', '', '', '', 'spin();']);
  assert.equal((await check()).moved[0].newStartLine, 6);
  await write('spin.js', ['', '', '', 'spin();', '', 'spin();']);
  assert.equal((await check()).moved[0].newStartLine, 4);
});

test('a moved and edited block uses a suggested location only if its distinct surviving rows agree', async t => {
  const { check, write } = await trial(t, wheel, 2, 4);
  await write('spin.js', ['header', ...wheel.slice(0, 2), 'step();', ...wheel.slice(3)]);
  let result = await check();
  assert.deepEqual(result.moved, []);
  assert.equal(result.changes[0].estimated, true);
  assert.equal(result.changes[0].newStartLine, 3);
  assert.deepEqual(result.changes[0].lineNumbers, [4]);
  assert.deepEqual(result.changes[0].now, ['start();', 'step();', 'stop();']);
  await write('spin.js', ['header', 'insert', 'start();', 'step();', 'more();', 'stop();']);
  result = await check();
  assert.equal(result.changes[0].newStartLine, 2);
  assert.deepEqual(result.changes[0].lineNumbers, [2, 3, 4]);
});

test('renamed, removed and shortened files leave the other checked boxes intact', async t => {
  const { root, check, write } = await trial(t, wheel, 2, 4);
  await rename(path.join(root, 'spin.js'), path.join(root, 'rotate.js'));
  const lost = async () => {
    const result = await check();
    assert.deepEqual(result.lost.map(b => b.title), ['Spin']);
    assert.deepEqual(result.lost[0].was, wheel.slice(1, 4));
    assert.deepEqual(result.moved, []);
    assert.deepEqual(result.changes, []);
  };
  await lost();
  await rm(path.join(root, 'rotate.js'));
  await lost();
  await write('spin.js', ['heading', 'start();']);
  await lost();
  await write('spin.js', wheel.slice(1, 4));
  assert.equal((await check()).moved[0].newStartLine, 1);
});

test('secret masking follows a shifted line when its declaration came only from the original list', async t => {
  const fake = 'pretend-local-violet';
  const row = 'paint("' + fake + '");';
  const { check, write } = await trial(t, [row], 1, 1, 'token = "' + fake + '"');
  await write('spin.js', ['header', row]);
  const result = await check();
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.moved[0].now, ['paint("[hidden]");']);
  assert.ok(!JSON.stringify(result).includes(fake));
});

test('losing a stored secret declaration cannot expose its former value in another changed file', async t => {
  const fake = 'pretend-lost-ink';
  const { root, check, write } = await trial(t, ['const token = "' + fake + '";'], 1, 1);
  await rm(path.join(root, 'spin.js'));
  await write('still.js', ['rest("' + fake + '");']);
  const result = await check();
  assert.deepEqual(result.changes[0].now, ['[hidden]']);
  assert.ok(!JSON.stringify(result).includes(fake));
});

test('a similar replacement at the old location cannot expose a moved private value in another box', async t => {
  const fake = 'pretend-private-ochre';
  const row = 'paint("' + fake + '");';
  const { check, write } = await trial(t, [row], 1, 1, 'token = "' + fake + '"');
  await write('spin.js', ['paint("violet");', row]);
  await write('still.js', ['rest("' + fake + '");']);
  const result = await check();
  assert.ok(!JSON.stringify(result).includes(fake));
});

test('an inferred mask with different surroundings cannot authorize showing another changed line', async t => {
  const fake = 'pretend-private-ochre';
  const { check, write } = await trial(t, ['show("' + fake + '");', 'finish(0);'], 1, 2, 'token = "' + fake + '"');
  await write('spin.js', ['apply("' + fake + '");', 'finish(1);', 'show("other-label");']);
  const result = await check();
  assert.ok(!JSON.stringify(result).includes(fake));
  assert.deepEqual(result.changes[0].now, ['[hidden]', '[hidden]']);
});

test('a rotated credential protects the old value even when both declarations look identical after hiding', async t => {
  const fake = 'pretend-previous-mauve';
  const { check, write } = await trial(t, ['const token = "' + fake + '";', 'finish(0);'], 1, 2);
  await write('spin.js', ['const token = "pretend-next-ink";', 'apply("' + fake + '");']);
  await write(fake + '.js', ['export const touched = true;']);
  const result = await check();
  assert.deepEqual(result.changes[0].now, ['const token = "[hidden]";', '[hidden]']);
  assert.ok(!JSON.stringify(result).includes(fake));
  assert.deepEqual(result.newFiles, ['1 file is new since the drawing and on no page.', '[name hidden]']);
});

test('a separator inside a previous secret cannot uncover part of it in a changed line', async t => {
  const project = await mkdtemp(path.join(tmpdir(), 'mask-separator-'));
  t.after(() => rm(project, {recursive: true, force: true}));
  const first = 'pretendbronze@privatewordonly';
  const second = 'pretendlavender';
  const source = 'mix("' + first + '@' + second + '");';
  const file = 'paint.js';
  const put = (name, content) => writeFile(path.join(project, name), content);
  await put('.env', 'API_TOKEN=' + first + '\nAPI_KEY=' + second + '\n');
  await put(file, source + '\nfinish();\n');
  const card = {title:'Finish', description:'Finish the drawing.', file, startLine:1, endLine:2};
  const html = await renderPage(await readDiagram(project, {project:'Paint', part:{name:'Colours', cards:[card]}}));
  assert.ok(html.includes('[hidden]@[hidden]'));
  await rm(path.join(project, '.env'));
  await put(file, source + '\nfinish("' + first + '");\n');
  const result = await compareDrawing(project, html);
  assert.deepEqual(result.changes[0].lineNumbers, [2]);
  assert.ok(!JSON.stringify(result.changes).includes('privatewordonly'));
});

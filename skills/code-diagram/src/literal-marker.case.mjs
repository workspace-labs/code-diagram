import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const marker = '[hidden]';
const other = 'RavenPine48';
const query = "fetch('/url?token=' + 'hidden');";
const refusal = 'This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.';
const sourceLine = {
  'literal-row': 'display("[hidden]");',
  'masked-row': 'display("' + other + '");',
  'mixed-row': 'display("[hidden]", "' + other + '");',
};

async function releasedLooks(folder, kind) {
  // The 0.5.0 writer produced identical full files for the literal and masked project names.
  const archive = await readFile(new URL('./fixtures/v0.5.0-mask-origin.json.br', import.meta.url));
  const sets = JSON.parse(brotliDecompressSync(archive));
  const group = sets[kind.endsWith('-title') ? 'ambiguous-title' : kind];
  for (const { name, html, sha256 } of group) {
    let released = html;
    for (const font of ['PatrickHand.ttf', 'Outfit.woff2']) {
      const bytes = await readFile(new URL('../assets/fonts/' + font, import.meta.url), 'base64');
      released = released.replaceAll('{{' + font + '}}', bytes);
    }
    assert.equal(createHash('sha256').update(released).digest('hex'), sha256);
    await writeFile(path.join(folder, name), released);
  }
  return path.join(folder, kind.endsWith('-title') ? 'out.html' : 'd.html');
}

async function trial(t, { old, kind, known, eligible }) {
  const root = await mkdtemp(path.join(tmpdir(), 'marker-origin-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'source');
  await mkdir(project);
  const output = path.join(root, 'output');
  await mkdir(output);
  const first = sourceLine[kind] ?? 'render();';
  const source = (cited, withQuery) => writeFile(path.join(project, 'view.js'),
    [cited, 'const apiKey = "' + other + '";', withQuery ? query : '// original state'].join('\n') + '\n');
  await source(first, known);
  let file;
  if (old) {
    file = await releasedLooks(root, kind);
  } else {
    const projectName = kind === 'literal-title' ? marker : kind === 'masked-title' ? other : 'Shop';
    const model = await readDiagram(project, { project: projectName, part: { name: 'Source', cards: [
      { title: 'Show', description: 'Shows output.', file: 'view.js', startLine: 1, endLine: 1 },
    ] } });
    file = path.join(root, 'diagram.html');
    for (const look of diagramLooks(file)) {
      await writeFile(path.join(root, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
    }
  }
  const html = await readFile(file, 'utf8');
  if (sourceLine[kind]) {
    const saved = JSON.parse(html.match(/<template id="source-comparison">([^<]*)<\/template>/u)[1]);
    const rows = saved.masks.find(([name]) => name === 'view.js')?.[1] ?? [];
    const positions = rows.find(([n]) => n === 1)?.[1].positions ?? [];
    if (kind === 'literal-row' && !known) assert.deepEqual(positions, []);
    if (kind === 'masked-row') assert.deepEqual(positions, [9]);
    if (kind === 'mixed-row') assert.deepEqual(positions, [21]);
    if (kind === 'literal-row' && known) assert.deepEqual(positions, [10]);
  }
  await source(first + ' // changed', true);
  const marked = path.join(output, 'marked.html');
  const applied = path.join(output, 'applied.html');
  await checkDiagram(project, file);
  if (!eligible) {
    const reason = error => error.message === refusal;
    await assert.rejects(markDiagram(project, file, marked), reason);
    await assert.rejects(changedReaderInput(project, file), reason);
    await assert.rejects(markDiagram(project, file, applied, []), reason);
    assert.deepEqual(await readdir(output), []);
    return;
  }
  await markDiagram(project, file, marked);
  const packet = JSON.parse(await changedReaderInput(project, marked));
  assert.equal(packet.length, 1);
  assert.ok(!JSON.stringify(packet).includes(other));
  await markDiagram(project, marked, applied, packet.map(({ card, fingerprint }) => ({ card, fingerprint })));
  for (const set of [marked, applied]) {
    for (const { filename } of diagramLooks(set)) {
      const copy = await readFile(path.join(output, filename), 'utf8');
      assert.ok(!copy.includes(other));
      await checkDiagram(project, path.join(output, filename));
    }
  }
}

for (const [old, kind, known, eligible] of [
  [true, 'literal-row', false, false],
  [true, 'masked-row', false, true],
  [true, 'mixed-row', false, false],
  [true, 'literal-title', false, false],
  [true, 'masked-title', false, false],
  [false, 'literal-row', false, false],
  [false, 'masked-row', false, true],
  [false, 'mixed-row', false, false],
  [false, 'literal-row', true, true],
  [false, 'literal-title', false, false],
  [false, 'masked-title', false, true],
  [false, 'literal-title', true, true],
]) {
  test('query word hidden: ' + (old ? 'released' : 'fresh') + ' ' + kind +
    (known ? ', already private' : ', newly private') + (eligible ? ' can be shared' : ' refuses sharing'),
  t => trial(t, { old, kind, known, eligible }));
}

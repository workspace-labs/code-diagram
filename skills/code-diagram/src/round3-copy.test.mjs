import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDiagram, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const exampleKey = 'pretend-violet-orchard-kept-behind-the-painted-door';
const ordinaryLine = 'paint("fog");';
const editedLine = 'paint("sky");';
const filename = 'label.ts';

async function fixture(t, key = exampleKey, { environment = false } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'copy-proof-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const original = path.join(root, 'original');
  const copy = path.join(root, 'copy');
  const drawing = path.join(root, 'drawing.html');
  const secretRow = environment ? 'paint("' + key + '");' : 'const token = "' + key + '";';
  await mkdir(original);
  if (environment) await writeFile(path.join(original, '.env'), 'API_TOKEN=' + key + '\n');
  await writeFile(path.join(original, 'settings.js'), secretRow + '\nready();\n');
  await writeFile(path.join(original, 'paint.js'), ordinaryLine + '\n');
  await writeFile(path.join(original, 'queue.js'), 'wait();\n');
  const cards = [
    { title: 'Settings', file: 'settings.js', startLine: 1, endLine: 2 },
    { title: 'Paint', file: 'paint.js', startLine: 1, endLine: 1 },
    { title: 'Queue', file: 'queue.js', startLine: 1, endLine: 1 },
  ].map(card => ({ ...card, description: 'Prepare a shade.' }));
  const model = await readDiagram(original, { project: 'Ink', part: { name: 'Pigments', cards } });
  const version = { date: '2026-12-08', reason: 'no-git' };
  const draft = await renderPage(model, version);
  const agreed = Array.from(draft.matchAll(/id="panel-(\d+)"[^>]+data-fingerprint="([a-f0-9]{64})"/gu),
    ([, number, fingerprint]) => ({ card: Number(number), fingerprint }));
  assert.equal(agreed.length, cards.length);
  for (const look of diagramLooks(drawing)) {
    const html = await renderPage(model, version, agreed, look);
    assert.ok(!html.includes(key), 'the original drawing exposed the key');
    await writeFile(path.join(root, look.filename), html);
  }
  await cp(original, copy, { recursive: true });
  async function compare(project) {
    const destination = path.join(root, 'marks-' + path.basename(project));
    await mkdir(destination);
    const output = path.join(destination, 'drawing.html');
    const report = await checkDiagram(project, drawing);
    const marked = await markDiagram(project, drawing, output);
    assert.ok(marked.startsWith(report + '\n'));
    const html = [];
    for (const { filename } of diagramLooks(output)) {
      const file = path.join(destination, filename);
      html.push(await readFile(file, 'utf8'));
      assert.equal(await checkDiagram(project, file), report);
    }
    return { report, html };
  }
  return { original, copy, secretRow, compare };
}

function panel(html, number) {
  const result = html.match(new RegExp('<aside class="panel" id="panel-' + number + '"[^>]*>[\\s\\S]*?</aside>', 'u'));
  assert.ok(result, 'missing proof panel ' + number);
  return result[0];
}

function clean(result, secrets) {
  for (const output of [result.report, ...result.html]) {
    for (const secret of secrets) assert.ok(!output.includes(secret), 'a secret appeared in comparison output');
  }
}

function privacyExplanation(report) {
  return report.split(/(?<=\.)\s+|\n/u).find(sentence =>
    !sentence.includes('[name hidden]') && /(?:privat|secret|sensitive|credential|key|value)/iu.test(sentence) &&
    /(?:hidd|hid|withheld|conceal|protect|omit|suppress|private)/iu.test(sentence));
}

test('a copied project with its declared key still shows an unrelated edit and its new filename', async t => {
  const { original, copy, compare } = await fixture(t);
  for (const project of [original, copy]) {
    await writeFile(path.join(project, 'paint.js'), editedLine + '\n');
    await writeFile(path.join(project, filename), 'describe();\n');
  }
  const local = await compare(original);
  const copied = await compare(copy);
  clean(local, [exampleKey]);
  clean(copied, [exampleKey]);
  for (const [index, html] of copied.html.entries()) {
    const changed = panel(html, 2);
    assert.ok(changed.includes('>was</span><code>' + ordinaryLine + '</code>'));
    assert.ok(changed.includes('>now</span><code>' + editedLine + '</code>'));
    assert.ok(changed.includes('>1</span><code>' + editedLine + '</code>'));
    assert.equal(changed, panel(local.html[index], 2));
    assert.ok(html.match(/<p class="new-files">([\s\S]*?)<\/p>/u)?.[1].includes(filename));
  }
  assert.ok(copied.report.split('\n').includes(filename));
  assert.equal(copied.report, local.report);
});

test('moving a checked block containing a masked declaration in a copy retains its checked mark and new numbers', async t => {
  const { original, copy, secretRow, compare } = await fixture(t);
  for (const project of [original, copy]) {
    await writeFile(path.join(project, 'settings.js'), '// heading\n' + secretRow + '\nready();\n');
    await writeFile(path.join(project, 'paint.js'), editedLine + '\n');
    await writeFile(path.join(project, filename), 'describe();\n');
  }
  const local = await compare(original);
  const copied = await compare(copy);
  clean(copied, [exampleKey]);
  assert.equal(copied.report, local.report);
  assert.ok(copied.report.split('\n').includes(filename));
  for (const [index, html] of copied.html.entries()) {
    const moved = panel(html, 1);
    assert.equal(moved, panel(local.html[index], 1));
    assert.match(moved, />CHECKED</u);
    assert.ok(moved.includes('>2</span><code>const token = "[hidden]";</code>'));
    assert.ok(moved.includes('>3</span><code>ready();</code>'));
    assert.ok(panel(html, 2).includes('>now</span><code>' + editedLine + '</code>'));
  }
});

test('a rotated key in a copied project stays hidden in ordinary code and a filename, with the reason on the drawing and in the check', async t => {
  const previous = 'marigold';
  // Equal width and character families keep the visible masked declaration identical.
  const next = 'foxglove';
  const { copy, compare } = await fixture(t, previous);
  await writeFile(path.join(copy, 'settings.js'), 'const token = "' + next + '";\nready();\n');
  await writeFile(path.join(copy, 'paint.js'), 'mix("' + previous + '", "' + next + '");\n');
  await writeFile(path.join(copy, previous + '.ts'), 'describe();\n');
  // Both public additions are too short to contain either test credential.
  await writeFile(path.join(copy, 'queue.js'), 'go();\n');
  await writeFile(path.join(copy, 'a.js'), 'go();\n');
  const result = await compare(copy);
  clean(result, [previous, next]);
  assert.match(result.report, /2 files are new since the drawing and on no page/u);
  const reason = privacyExplanation(result.report);
  assert.ok(reason, 'the check must explain why evidence was hidden');
  assert.ok(result.report.split('\n').includes('a.js'));
  for (const html of result.html) {
    assert.ok(panel(html, 3).includes('>now</span><code>go();</code>'));
    assert.ok(panel(html, 2).includes('[hidden]'));
    assert.ok(panel(html, 2).includes('>was</span><code>' + ordinaryLine + '</code>'));
    assert.ok(html.slice(html.indexOf('<body>'), html.indexOf('<template id="source-comparison">')).includes(reason),
      'the marked drawing must give the same explanation');
  }
});

test('an ordinary-looking header label or filename can itself be the previous key', async t => {
  for (const previous of ['x-ink-tone', 'tone-map.mjs']) {
    const next = 'paleamethyst';
    const { copy, compare } = await fixture(t, previous);
    await writeFile(path.join(copy, 'settings.js'), 'const token = "' + next + '";\nready();\n');
    await writeFile(path.join(copy, 'paint.js'), 'headers.get("' + previous + '");\n');
    const added = previous.endsWith('.mjs') ? previous : previous + '.mjs';
    await writeFile(path.join(copy, added), 'go();\n');
    const result = await compare(copy);
    clean(result, [previous, next]);
    assert.match(result.report, /1 file is new since the drawing and on no page/u);
    for (const html of result.html) {
      assert.ok(panel(html, 2).includes('>was</span><code>' + ordinaryLine + '</code>'));
      assert.ok(panel(html, 2).includes('[hidden]'));
    }
  }
});

test('a literal bracketed word inside the former key cannot bypass hiding in a copy', async t => {
  const previous = 'ibis[hidden]fern';
  const next = 'lion[hidden]moss';
  const { copy, compare } = await fixture(t, previous);
  await writeFile(path.join(copy, 'settings.js'), 'const token = "' + next + '";\nready();\n');
  await writeFile(path.join(copy, 'paint.js'), 'log("' + previous + '");\n');
  await writeFile(path.join(copy, filename), 'go();\n');
  const result = await compare(copy);
  clean(result, [previous, next]);
  assert.ok(result.report.split('\n').includes(filename));
  for (const html of result.html) assert.ok(panel(html, 2).includes('[hidden]'));
});

test('a conflict between the current and saved mask has an explanation when it hides the whole row', async t => {
  const next = 'abcdefghijklmnop';
  const currentField = 'newprefix' + next + 'new';
  const previous = 'm'.repeat(currentField.length);
  const { copy, compare } = await fixture(t, previous, { environment: true });
  await writeFile(path.join(copy, '.env'), 'API_TOKEN=' + next + '\n');
  await writeFile(path.join(copy, 'settings.js'), 'paint("' + currentField + '");\nready();\n');
  const result = await compare(copy);
  clean(result, [previous, next]);
  for (const html of result.html) {
    if (panel(html, 1).includes('>now</span><code>[hidden]</code>')) {
      const reason = privacyExplanation(result.report);
      assert.ok(reason, 'the check must explain a conflicting mask that hides the entire row');
      assert.ok(html.includes(reason));
    }
  }
});

test('a public call beside a private call with the same shape stays readable in an unchanged project and copy', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'public-neighbour-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const reports = [];
  for (const declaration of ['environment', 'card list']) {
    const original = path.join(root, declaration);
    const copy = original + '-copy';
    await mkdir(original);
    const key = 'marigold';
    const publicCall = 'choose("foxglove");';
    const file = 'shades.js';
    await writeFile(path.join(original, file), 'choose("' + key + '");\n' + publicCall + '\n');
    if (declaration === 'environment') await writeFile(path.join(original, '.env'), 'API_TOKEN=' + key + '\n');
    const cards = [
      { title: 'First shade', file, startLine: 1, endLine: 1,
        description: declaration === 'card list' ? 'token = "' + key + '"' : 'Choose a shade.' },
      { title: 'Second shade', file, startLine: 2, endLine: 2, description: 'Choose another shade.' },
    ];
    const model = await readDiagram(original, { project: 'Ink', part: { name: 'Pigments', cards } });
    const drawing = path.join(root, declaration + '.html');
    for (const look of diagramLooks(drawing)) {
      const html = await renderPage(model, undefined, [], look);
      assert.ok(panel(html, 2).includes('>2</span><code>' + publicCall + '</code>'));
      assert.ok(!html.includes(key));
      await writeFile(path.join(root, look.filename), html);
    }
    await cp(original, copy, { recursive: true });
    for (const project of [original, copy]) {
      const report = await checkDiagram(project, drawing);
      const output = path.join(root, path.basename(project) + '-marks.html');
      await markDiagram(project, drawing, output);
      const html = await readFile(output, 'utf8');
      assert.ok(!html.includes(key));
      reports.push({ report, readable: panel(html, 2).includes('>2</span><code>' + publicCall + '</code>') });
    }
  }
  assert.deepEqual(reports, Array(4).fill({ report: 'This diagram still matches the code.', readable: true }));
});

test('a rotated escaped dotenv value keeps its shorter decoded line hidden in copied code and filenames', async t => {
  const { original, copy } = await fixture(t);
  const root = path.dirname(original);
  const drawing = path.join(root, 'lines.html');
  const former = 'dahlia';
  const replacement = 'indigo';
  await writeFile(path.join(original, '.env'), 'API_TOKEN="TallCopperValue3\\n' + former + '"\n');
  const cards = [
    { title: 'Settings', file: '.env', startLine: 1, endLine: 1 },
    { title: 'Colour', file: 'paint.js', startLine: 1, endLine: 1 },
  ].map(card => ({ ...card, description: 'Read this setting.' }));
  const model = await readDiagram(original, { project: 'Ink', part: { name: 'Paint', cards } });
  for (const look of diagramLooks(drawing)) {
    await writeFile(path.join(root, look.filename), await renderPage(model, undefined, [], look));
  }
  await writeFile(path.join(copy, '.env'), 'API_TOKEN="NewOpaqueValue54\\n' + replacement + '"\n');
  await writeFile(path.join(copy, 'paint.js'), 'use("' + former + '");\n');
  await writeFile(path.join(copy, former + '.ts'), 'paint();\n');
  const report = await checkDiagram(copy, drawing);
  const marked = path.join(root, 'updated.html');
  await markDiagram(copy, drawing, marked);
  assert.ok(report.includes('[name hidden]'));
  for (const look of diagramLooks(marked)) {
    const html = await readFile(path.join(root, look.filename), 'utf8');
    clean({ report, html: [html] }, [former, replacement]);
    assert.match(panel(html, 2), />now<\/span><code>\[hidden\]<\/code>/u);
  }
});

test('different private values can produce exactly the same portable comparison record', async t => {
  async function recordFor(key) {
    const { original } = await fixture(t, key);
    const html = await readFile(path.join(path.dirname(original), 'drawing.html'), 'utf8');
    const record = html.match(/<template id="source-comparison">([^<]*)<\/template>/u)[1];
    assert.ok(!record.includes(key));
    assert.ok(JSON.parse(record).masks.length > 0);
    return record;
  }
  assert.equal(await recordFor('marigold'), await recordFor('foxglove'));
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { sealDrawing } from './drawing-integrity.mjs';
import { markDrawing } from './marked-drawing.mjs';
import { readPart } from './read-part.mjs';
import { renderPage } from './render-page.mjs';
import { createRedactor } from './redact-part.mjs';
import { diagramLooks } from './look-files.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const values = ['Plum7Tree88zqWx', 'Zq9Lm2Vb7Kp4Rt', 'Hk3Jm9Pq2Lw8Xc', 'AbC123xyz789Qd',
  'Fern49Brook73Lg', 'Otter57LimeXq23', 'Mesa8Reed34SvK', 'Coral74Nest29Hy'];
const control = "  return fetch('/api/price?key=' + KEY).then(r => r.json());";
const rows = [
  'function showPrice() {',
  "  const KEY = '" + values[7] + "';",
  control,
  '}',
  "fetch('/api/a?token=' + '" + values[0] + "');",
  'fetch("/api/b?apikey=" + "' + values[1] + '");',
  "fetch(`/api/c?password=${'" + values[2] + "'}`);",
  "fetch('/api/e?secret=" + values[3] + "');",
  'fetch("/api?sort=low&passphrase=' + values[4] + '&page=2");',
  "const leaf = '" + values[5] + "';",
  'fetch("/api?sort=low&access_token=" + leaf);',
  'const shade = "' + values[6] + '";',
  'fetch(`/api?sort=low&passwd=${shade}&page=1`);',
];
const safeRows = rows.map(row => values.reduce((safe, value) => safe.replaceAll(value, '[hidden]'), row));

function assertPrivate(output, where) {
  for (const [index, value] of values.entries()) {
    for (const piece of [value, value.slice(0, 9), value.slice(3, 12), value.slice(-9)]) {
      assert.ok(!output.includes(piece), where + ' disclosed bytes from fixture value ' + (index + 1));
    }
  }
}

function decode(text) {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
}

test('S29-06: URL query credentials stay private in each drawing, record and changed reader packet', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'query-privacy-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'shop');
  await mkdir(project);
  const source = path.join(project, 'app.js');
  const cards = path.join(root, 'cards.json');
  const file = name => path.join(root, name + '.html');
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  await writeFile(cards, JSON.stringify({ project: 'Shop', part: { name: 'Client', cards: [
    { title: 'Get the price', description: 'Calls the price service.', file: 'app.js', startLine: 1, endLine: rows.length },
  ] } }));

  // The saved box contains public rows. The reader must receive the complete current excerpt.
  await writeFile(source, rows.map((row, i) => '// original row ' + (i + 1)).join('\n'));
  run(project, cards, file('before'));
  await writeFile(source, rows.join('\n'));
  // A scrolling drawing stores its arrow's source directly in the comparison record.
  const proof = { file: 'app.js', startLine: 1, endLine: rows.length };
  const overview = [{ title: 'Frontend', status: 'found', description: 'Shows prices.', ...proof },
    ...['Backend', 'API', 'Database', 'Keys and secrets'].map(title => ({ title, status: 'missing' }))];
  const screens = ['menu', 'price'].map(id => ({ id, title: id, description: 'Shows the ' + id + '.', proof }));
  const pages = { frontend: { screens, shared: [], pages: [], arrows: [{ from: 'menu', to: 'price', proof }] },
    endToEnd: { paths: [{ name: 'Check price', boxes: ['frontend.1', 'frontend.2'] }] } };
  await writeFile(cards, JSON.stringify({ project: 'Shop', overview: { cards: overview }, pages }));
  run(project, cards, file('current'));
  run('--mark', project, file('current'), file('redrawn-mark'));
  run('--mark', project, file('before'), file('marked'));
  const packet = run('--changed', project, file('marked'));
  const readers = JSON.parse(packet);
  assert.equal(readers.length, 1);
  const result = path.join(root, 'result.json');
  await writeFile(result, JSON.stringify({ agreed: readers.map(({ card, fingerprint }) => ({ card, fingerprint })) }));
  run('--apply', project, file('marked'), result, file('applied'));

  for (const stage of ['current', 'redrawn-mark', 'marked', 'applied']) {
    for (const { filename } of diagramLooks(file(stage))) {
      const html = await readFile(path.join(root, filename), 'utf8');
      const record = html.match(/<template id="source-comparison">([^<]+)<\/template>/u);
      assert.ok(record, 'comparison record exists in ' + filename);
      const saved = JSON.parse(decode(record[1]));
      assertPrivate(JSON.stringify(saved), filename + ' comparison record');
      if (stage === 'current' || stage === 'redrawn-mark') assert.deepEqual(saved.connections[0].lines, safeRows);
      assertPrivate(html, filename);
      for (const row of safeRows) assert.ok(decode(html).includes('<code>' + row + '</code>'), filename + ' should show ' + row);
    }
  }
  assertPrivate(packet, 'reader packet');
  assert.deepEqual(readers[0].lines, safeRows);
});

// Each bracketed span is private. Check that every other character survives the scan.
for (const [label, markedSource] of [
  ['a quoted value with a space', "fetch('/api?token=' + '«Cedar4 River9»');"],
  ['a numeric passcode joined to an address', "fetch('/api?passcode=' + «684357» + '&page=2#list');"],
  ['a numeric passcode from a local binding', "const n = «428597»; fetch('/api?view=all&passcode=' + n);"],
  ['short pieces, also repeated in one word', "fetch('/api?token=' + '«Ot4»' + '«Lm7»'); echo('«Ot4Lm7»');"],
  ['an unquoted URL in a comment', '// https://example.test/page?passcode=«LeafTwist47» followed by plain text'],
  ['a full URL with a public parameter and fragment', 'open("https://example.test/a?key=«Meadow84Crest»&view=all#notes");'],
  ['an ampersand in a URL-encoded binding', "const leaf = '«Oxbow8&Egret91»';\nfetch('/api?secret=' + encodeURIComponent(leaf));"],
]) {
  test('S29-06: ' + label, async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'query-scan-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const redactor = await createRedactor(root);
    const source = markedSource.replace(/[«»]/gu, '');
    redactor.observe(source, 'app.js');
    assert.equal(redactor.hide(source), markedSource.replace(/«[^»]+»/gu, '[hidden]'));
  });
}

const refusal = 'This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.';
const oldLine = "fetch('/api/e?secret=" + values[3] + "');";
const publicLine = "fetch('/api/e?sort=asc');";

// Recreate a pre-fix drawing with its unmasked source, without requiring an installed old version.
// A former mark can carry the exposed value only in its changed row, outside the original baseline.
async function oldShop(t, was, now, marked = false) {
  const root = await mkdtemp(path.join(tmpdir(), 'old-query-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'shop');
  await mkdir(project);
  const source = path.join(project, 'app.js');
  await writeFile(source, was);
  const card = { title: 'Read price', description: 'Reads the price.', file: 'app.js', startLine: 1, endLine: 1 };
  const model = await readPart(project, { project: 'Shop', part: { name: 'Client', cards: [card] } });
  const file = path.join(root, 'old.html');
  for (const look of diagramLooks(file)) {
    const page = await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look);
    const old = sealDrawing(page.replace(/"skillVersion":"\d+\.\d+\.\d+"/u, '"skillVersion":"0.5.0"'));
    const html = marked ? markDrawing(old, [{ number: 1, file: card.file, page: 'Client', title: card.title,
      startLine: 1, newStartLine: 1, visibleLineCount: 1, checked: false, nowHidden: false,
      was: [was], now: [now], lineNumbers: [1], hiddenChangedLines: new Set(),
    }], '2026-12-10') : old;
    await writeFile(path.join(root, look.filename), html);
  }
  await writeFile(source, now);
  return { root, project, file };
}

for (const [label, was, marked, rotated] of [
  ['its saved source', oldLine, false, false],
  ['only its previously marked row', publicLine, true, false],
  ['its saved source after rotation', oldLine, false, true],
  ['only its previously marked row after rotation', publicLine, true, true],
  // 0.5.0 could hide the joining operator itself while displaying both quoted strings.
  ['a joined value after rotation', 'fetch("/api/a?token="[hidden]"' + values[3] + '");', false, true],
]) {
  test('S29-06: an older drawing exposing a query value in ' + label + ' checks but refuses to share', async t => {
    const { root, project, file } = await oldShop(t, was, oldLine, marked);
    if (rotated) await writeFile(path.join(project, 'app.js'), oldLine.replace(values[3], values[0]));
    for (const { filename } of diagramLooks(file)) {
      const check = await checkDiagram(project, path.join(root, filename));
      assertPrivate(check, 'check message');
    }
    const before = (await readdir(root)).sort();
    const rejects = error => error.message === refusal;
    // The old drawing itself must trigger the sharing refusal, even before a reader runs.
    await assert.rejects(markDiagram(project, file, path.join(root, 'mark.html')), rejects);
    await assert.rejects(markDiagram(project, file, path.join(root, 'apply.html'), []), rejects);
    await assert.rejects(changedReaderInput(project, file), rejects);
    assert.deepEqual((await readdir(root)).sort(), before, 'no diagram was written');
  });
}

test('S29-06 control: an older drawing with ordinary query values still checks, marks, exports and applies', async t => {
  const next = publicLine.replace('asc', 'desc');
  const { root, project, file } = await oldShop(t, publicLine, next);
  assert.match(await checkDiagram(project, file), /changed/iu);
  const marked = path.join(root, 'marked.html');
  await markDiagram(project, file, marked);
  const packet = JSON.parse(await changedReaderInput(project, marked));
  assert.equal(packet.length, 1);
  assert.deepEqual(packet[0].lines, [next]);
  const applied = path.join(root, 'applied.html');
  await markDiagram(project, marked, applied, packet.map(({ card, fingerprint }) => ({ card, fingerprint })));
  for (const { filename } of diagramLooks(applied)) {
    const html = await readFile(path.join(root, filename), 'utf8');
    assert.ok(html.includes('<code>' + next + '</code>'));
    assert.ok(html.includes('<span class="check-mark checked">CHECKED</span>'));
  }
});

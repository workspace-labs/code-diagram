import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const proof = { file: 'palette.txt', startLine: 1, endLine: 1 };
const partNames = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const pageNames = { frontend: 'Frontend', backend: 'Backend', api: 'API', database: 'Database', keys: 'Keys and secrets' };

async function draw(t, data, source = 'draw the palette\napply the shade\n') {
  const root = await mkdtemp(path.join(tmpdir(), 'scrolling-drawing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, proof.file), source);
  const input = path.join(root, 'list.json');
  const output = path.join(root, 'drawing.html');
  await writeFile(input, JSON.stringify(data));
  const result = spawnSync(process.execPath, [cli, root, input, output], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return readFile(output, 'utf8');
}

function overview(foundNames) {
  return { cards: partNames.map(title => foundNames.includes(title)
    ? { title, description: 'Draw the palette.', status: 'found', ...proof }
    : { title, status: 'missing' }) };
}

function scrolling(pages) {
  return { project: 'Paint', overview: overview(Object.keys(pages).map(k => pageNames[k])), pages };
}

const item = title => ({ title });
const separateProof = { ...proof, startLine: 2, endLine: 2 };

function door(index) {
  return {
    proof, caller: item('Palette reader'),
    door: { title: `GET /paint/${index}`, description: 'Read a shade.' },
    ...(index % 2 ? { noCheck: item('No check in this door') } :
      { check: { title: 'Shade available?', proof: separateProof }, refusal: item('Shade unavailable') }),
    returns: item('The shade')
  };
}

function sheet(index, count) {
  return { id: `s${index}`, name: `Palette ${index}`, proof,
    columns: Array.from({ length: count }, (_, i) => ({ name: `tint_${i}`, meaning: `Tint number ${i}` })) };
}

function key(index) {
  return { proof, key: item(`PAINT_KEY_${index}`), location: item('Settings'), uses: item('Palette reader') };
}

function verifyPanelLinks(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/gu)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'each target is unique');
  const anchors = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gu)];
  assert.ok(anchors.length > 0);
  for (const [, href] of anchors) {
    assert.ok(href.startsWith('#') && ids.includes(href.slice(1)), href);
  }
  for (const [, n, contents] of html.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)) {
    assert.ok(contents.includes(`href="#card-${n}"`));
    assert.ok(contents.includes(proof.file) && contents.includes('class="source-line"'));
  }
}

test('tiny pages follow the overview in order and every fact opens real lines', async t => {
  const html = await draw(t, scrolling({ keys: [key(0)], database: { sheets: [sheet(0, 2)], links: [] }, api: [door(0)] }));
  const headings = [...html.matchAll(/<h2 id="page-\d+">([^<]+)<\/h2>/gu)].map(match => match[1]);
  assert.deepEqual(headings, ['What this project has', 'API', 'Database', 'Keys and secrets']);
  for (let n = 1; n <= 4; n++) {
    assert.ok(html.includes(`>${n} of 4${n < 4 ? ' · scroll down for the next' : ''}<`));
  }
  for (const label of ['WHO KNOCKS', 'THE DOOR', 'CHECK', 'COMES BACK', 'REFUSED WITH',
    'SHEET', 'THE KEY', 'WHERE IT LIVES', 'WHO USES IT']) assert.ok(html.toUpperCase().includes(label), label);
  assert.match(html, /2<\/span><code>apply the shade<\/code>/u);
  assert.doesNotMatch(html, /<script\b|<button\b|<input\b|(?:src|href)="https?:/iu);
  verifyPanelLinks(html);
});

test('missing parts stay faded and the last existing page closes the count', async t => {
  const html = await draw(t, scrolling({ api: [door(1)] }));
  assert.match(html, /This project has no database\./u);
  assert.match(html, /2 of 2<\/p>/u);
  assert.doesNotMatch(html, /id="page-3"|<h2 id="page-\d+">Database/u);
});

test('thirty doors, fifteen linked sheets of twenty-five columns, and thirty keys draw together', async t => {
  const sheets = Array.from({ length: 15 }, (_, i) => sheet(i, 25));
  const links = sheets.slice(1).map((s, i) => ({ from: sheets[i].id, to: s.id, label: `Mix ${i} feeds the next palette`, proof }));
  const html = await draw(t, scrolling({ api: Array.from({ length: 30 }, (_, i) => door(i)),
    database: { sheets, links }, keys: Array.from({ length: 30 }, (_, i) => key(i)) }));
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/u)[1];
  for (const label of ['GET /paint/29', 'Palette 14', 'tint_24', 'Mix 13 feeds the next palette', 'PAINT_KEY_29']) {
    assert.ok(main.includes(label), label);
  }
  verifyPanelLinks(html);
});

// Keep the approved fingerprints. Exclude only the date and the check
// presentation added since those versions. All earlier HTML and CSS must match.
function earlierHtmlHash(html) {
  const stamp = /(?<=<\/h1>)<p class="hint file" id="diagram-stamp" [^<>]+>Drawn [^<>]+<\/p>(?=<\/header>)/gu;
  assert.equal([...html.matchAll(stamp)].length, 1);
  const earlier = html.replaceAll('\r\n', '\n')
    .replace(stamp, '')
    .replace(/\/\* Card checks \*\/[\s\S]*?\/\* End card checks \*\/\n/u, '')
    .replace(/<div class="check-strip"><b class="check-count found-only">[^<]+<\/b><p>[^<]+<\/p><p class="check-honesty">[^<]+<\/p><\/div>/u, '')
    .replaceAll('<span class="check-mark found-only">FILE FOUND ONLY</span>', '')
    .replace(/<p class="check-note">[^<]+<\/p>/gu, '')
    .replace(/ data-fingerprint="[a-f0-9]{64}"(?=>)/gu, '');
  return createHash('sha256').update(earlier).digest('hex');
}

test('both earlier list formats match the complete HTML from the approved baseline apart from the date and check information', async t => {
  const card = { title: 'Frontend', description: 'Draw the palette.', ...proof };
  const cases = [
    [{ overview: overview(['Frontend']) }, '27422706404f3a75912afc3caaaecbd3a6f65924de8817f7db238a042e2a37f7'],
    [{ part: { name: 'Paint', cards: [card] } }, 'fd4df7994a76f583167587c118509f842c4a0b9fdcdc766e64a3f56f81b9f66e'],
  ];
  for (const [variant, expected] of cases) {
    const html = await draw(t, { project: 'Paint', ...variant }, 'draw the palette\n');
    assert.equal(earlierHtmlHash(html), expected);
  }
});

test('the earlier scrolling format still draws the complete approved HTML', async t => {
  const list = { project: 'Paint', overview: overview(partNames), pages: {
    keys: [key(0)], api: [door(1)], database: { sheets: [sheet(0, 1)], links: [] },
  } };
  const html = await draw(t, list);
  assert.equal(earlierHtmlHash(html), '6c393006092f9f62816eff0f7f1ffedd51df7c5448cf20b154014e9588e707df');
});

test('all five detail pages follow the overview in reading order, regardless of list order', async t => {
  const frontend = { screens: [{ id: 'first', title: 'Colours', description: 'Choose a colour.', proof }],
    arrows: [], shared: [], pages: [] };
  const backend = { paths: [{ name: 'Read a colour', steps: ['read'], ends: ['reply'] }], nodes: [
    { id: 'read', kind: 'step', title: 'Read', proof }, { id: 'reply', kind: 'end', title: 'Colour sent', proof },
  ] };
  const pages = { keys: [key(0)], backend, database: { sheets: [sheet(0, 1)], links: [] }, frontend, api: [door(1)] };
  for (const included of [pages, { backend, keys: pages.keys }, { frontend }]) {
    const html = await draw(t, scrolling(included));
    if (included === pages) {
      // The complete six-page file rendered by 915f46e, including its CSS.
      assert.equal(earlierHtmlHash(html),
        '540ef67415a90e0007fd66cef8f32e7d09d08d9bffcdabbcb6e9c6ae1fe80ef3');
    }
    const expected = ['What this project has', ...partNames.filter(part => Object.keys(included).some(k => pageNames[k] === part))];
    const names = [...html.matchAll(/<h2 id="page-\d+">([^<]+)<\/h2>/gu)].map(m => m[1]);
    assert.deepEqual(names, expected);
    for (let n = 1; n <= names.length; n++) assert.ok(html.includes(`>${n} of ${names.length}`));
    verifyPanelLinks(html);
  }
});

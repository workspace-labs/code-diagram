import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const proof = { file: 'palette.txt', startLine: 1, endLine: 1 };
const partNames = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const pageNames = { frontend: 'Frontend', backend: 'Backend', api: 'API', database: 'Database', keys: 'Keys and secrets' };

async function draw(t, data, source = 'draw the palette\napply the shade\n') {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'scrolling-drawing-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, 'project');
  await mkdir(root);
  await writeFile(path.join(root, proof.file), source);
  const input = path.join(root, 'list.json');
  const output = path.join(sandbox, 'drawing.html');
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
  const anchors = [...html.slice(html.indexOf('</header>')).matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gu)];
  assert.ok(anchors.length > 0);
  for (const [, href] of anchors) {
    assert.ok(href.startsWith('#') && ids.includes(href.slice(1)), href);
  }
  for (const [, n, contents] of html.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)) {
    const back = contents.match(/class="close" href="#([^"]+)"/u)?.[1];
    assert.ok(ids.includes(back), 'panel ' + n + ' has a reachable return');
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
  for (const label of ['WHO KNOCKS', 'THE DOOR', 'CHECK', 'COMES BACK', 'STOPS HERE',
    'SHEET', 'THE KEY', 'WHERE IT LIVES', 'WHO USES IT']) assert.ok(html.toUpperCase().includes(label), label);
  assert.match(html, /2<\/span><code>apply the shade<\/code>/u);
  assert.doesNotMatch(html, /<script\b|<button\b|(?:src|href)="https?:/iu);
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
  assert.match(html, /class="gb-column-list"[\s\S]+?tint_24/u);
  for (const label of ['GET /paint/29', 'Palette 14', 'Mix 13 feeds the next palette', 'PAINT_KEY_29']) {
    assert.ok(main.includes(label), label);
  }
  verifyPanelLinks(html);
});

// Recorded from 17e9a1c. Compare every card, panel, mark, source line and
// attribute in the body. Navigation, the date and embedded styles vary by look.
function earlierHtmlHash(html) {
  const body = html.slice(html.indexOf('<body>'))
    .replace(/  <template id="source-comparison">[^<]*<\/template>\n/u, '')
    .replace(/<nav class="look-links"[\s\S]*?<\/nav>/u, '')
    .replace(/<p class="hint file" id="diagram-stamp" [^<>]+>[^<>]+<\/p>/u, '')
    .replace(/<style>[\s\S]*?<\/style>/gu, '');
  return createHash('sha256').update(body.replaceAll('\r\n', '\n')).digest('hex');
}

test('both earlier list formats match the approved Dark Clean body apart from the date, look links and comparison record', async t => {
  const card = { title: 'Frontend', description: 'Draw the palette.', ...proof };
  const cases = [
    [{ overview: overview(['Frontend']) }, 'a9f20f6194360893b91bcb6615e9d4c182d7692dffc3660c0aa81560727f0073'],
    [{ part: { name: 'Paint', cards: [card] } }, 'b09ffab6ae63004aec2934a4872c68c1296c366969348dca731c7df4a6f6a783'],
  ];
  for (const [variant, expected] of cases) {
    const html = await draw(t, { project: 'Paint', ...variant }, 'draw the palette\n');
    assert.equal(earlierHtmlHash(html), expected);
  }
});

test('the earlier scrolling format draws its three boards with working proof links', async t => {
  const list = { project: 'Paint', overview: overview(partNames), pages: {
    keys: [key(0)], api: [door(1)], database: { sheets: [sheet(0, 1)], links: [] },
  } };
  const html = await draw(t, list);
  assert.deepEqual([...html.matchAll(/class="part-board" id="part-([a-z]+)"/gu)].map(m => m[1]), ['api', 'database', 'keys']);
  verifyPanelLinks(html);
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
    const expected = ['What this project has', ...partNames.filter(part => Object.keys(included).some(k => pageNames[k] === part))];
    const names = [...html.matchAll(/<h2 id="page-\d+">([^<]+)<\/h2>/gu)].map(m => m[1]);
    assert.deepEqual(names, expected);
    for (let n = 1; n <= names.length; n++) assert.ok(html.includes(`>${n} of ${names.length}`));
    verifyPanelLinks(html);
  }
});

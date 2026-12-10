import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));

async function attempt(t, { env, file, lines, description, cards }) {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'diagram-precision-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, 'project');
  await mkdir(root);
  const source = path.join(root, file);
  await mkdir(path.dirname(source), { recursive: true });
  await writeFile(source, lines.join('\n'));
  await writeFile(path.join(root, '.env'), env.join('\n'));
  const card = { title: 'Read a Road map', file, startLine: 1, endLine: lines.length, description };
  const list = { project: 'Road atlas', part: { name: 'Data panel', cards: cards ?? [card] } };
  const listFile = path.join(root, 'cards.json');
  const output = path.join(sandbox, 'page.html');
  await writeFile(listFile, JSON.stringify(list));
  const result = spawnSync(process.execPath, [cli, root, listFile, output], { encoding: 'utf8' });
  return { result, output };
}

async function draw(t, options) {
  const { result, output } = await attempt(t, options);
  assert.equal(result.status, 0, result.stderr);
  return readFile(output, 'utf8');
}

function rows(html) {
  return [...html.matchAll(/<span class="line-number">(\d+)<\/span><code>(.*?)<\/code>/gu)]
    .map(([, number, line]) => [Number(number), line.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')]);
}

test('common settings preserve the displayed path, card words and numbered source', async t => {
  const secret = ['Qm8f', 'V6n2', 'Rc4x', 'L9b3', 'Zh5p'].join('');
  const lines = [
    'const port = 3000; const on = true; // Roadmap and a banana',
    'const off = false; // Road, true, false, a and 3000',
    '<Row key="id" width={300} /> // widths and ideas',
    'const keyboardHint = "ctrl";  const label = "control room";',
    'const stage = "production"; // production settings'
  ];
  const html = await draw(t, {
    env: ['PORT=3000', 'DEBUG=true', 'DARK=false', 'MODE=a', 'APP_NAME=Road', 'STAGE=production', 'API_SECRET=' + secret],
    file: 'src/app.ts', lines, description: `Uses ${secret} twice ${secret} and is true about Road ideas.`
  });
  assert.ok(html.includes('<span class="file">src/app.ts</span>'), 'card path');
  assert.ok(html.includes('<p class="file">src/app.ts</p>'), 'panel path');
  assert.ok(html.includes('<title>Road atlas — Data panel</title>'), 'project and part names');
  assert.ok(html.includes('<span class="card-title">Read a Road map</span>'), 'card title');
  assert.ok(html.includes('<p>Uses [hidden] twice [hidden] and is true about Road ideas.</p>'));
  assert.deepEqual(rows(html), lines.map((line, i) => [i + 1, line]));
  assert.ok(!html.includes(secret));
});

test('twenty-character secrets stay hidden inside text, back to back and in a bearer header', async t => {
  const secret = ['Rt7p', '4qN2', 'Bc9g', '3Lm5', 'Vz8a'].join('');
  assert.equal(secret.length, 20);
  const html = await draw(t, {
    env: ['API_SECRET=' + secret], file: 'src/app.ts', description: 'Use the service.',
    lines: [`send("before${secret}${secret}after");`, `const headers = { Authorization: "Bearer ${secret}" };`]
  });
  assert.ok(!html.includes(secret));
  assert.deepEqual(rows(html), [
    [1, 'send("before[hidden][hidden]after");'],
    [2, 'const headers = { Authorization: "Bearer [hidden]" };']
  ]);
});

test('short named secrets mask whole values and leave longer words and numbers readable', async t => {
  const password = ['c', 'at'].join('');
  const pin = ['3', '0'].join('');
  const unknown = ['abcd1234', 'efgh5678', 'ijkl9012', 'mnop'].join('');
  const html = await draw(t, {
    env: ['SERVICE_TOKEN=' + pin], file: 'src/shop/catalog300.ts', description: 'Read the catalog of 300 settings.',
    lines: [
      `const dbPassword = "${password}";`,
      `print("${password}", "${pin}", "catalog", "bobcat", "300", "130", "café${password}");`,
      `const plain = "${unknown}";`
    ]
  });
  assert.ok(html.includes('<span class="file">src/shop/catalog300.ts</span>'));
  assert.ok(html.includes('<p class="file">src/shop/catalog300.ts</p>'));
  assert.ok(html.includes('<p>Read the catalog of 300 settings.</p>'));
  assert.deepEqual(rows(html), [
    [1, 'const dbPassword = "[hidden]";'],
    [2, `print("[hidden]", "[hidden]", "catalog", "bobcat", "300", "130", "café${password}");`],
    [3, `const plain = "${unknown}";`]
  ]);
});

test('an existing file whose path contains a long secret gets one private refusal', async t => {
  const value = ['test', 'L9p2', 'demo', 'f3G7', 'Zk4n'].join('');
  const { result, output } = await attempt(t, {
    env: ['SERVICE_SECRET=' + value], file: `src/report-${value}.ts`,
    lines: ['render();'], description: 'Open this report.'
  });
  assert.equal(result.status, 1);
  const reasons = result.stderr.trim().split('\n');
  assert.equal(reasons.length, 1);
  assert.match(reasons[0], /^1\. Card 1 "Read a Road map": .*path.*secret/iu);
  assert.ok(!result.stderr.includes(value) && !result.stdout.includes(value));
  await assert.rejects(readFile(output), { code: 'ENOENT' });
});

test('a cropped JSX key keeps its ordinary value after a comparison attribute', async t => {
  const file = 'src/rows.tsx';
  const lines = ['<Row', '  enabled={count > 0 && count < limit}', '  key="id"', '/>'];
  const html = await draw(t, {
    env: [], file, lines,
    cards: [{ title: 'Select a row', file, startLine: 3, endLine: 3, description: 'Read the row id.' }]
  });
  assert.deepEqual(rows(html), [[3, lines[2]]]);
  assert.ok(html.includes('<p>Read the row id.</p>'));
  assert.ok(!html.includes('Secret letters were hidden in these lines.'));
});

test('ordinary environment declarations are masked locally while their other uses are preserved', async t => {
  const file = 'src/settings.ts';
  const lines = ['const street = "Road";', 'show(3000, true);'];
  const description = 'Road uses 3000 when the setting is true.';
  const html = await draw(t, {
    env: ['APP_NAME="Road" # Road label', 'PORT=3000', 'DEBUG=true'], file, lines,
    cards: [
      { title: 'Read the settings', file: '.env', startLine: 1, endLine: 3, description },
      { title: 'Use the settings', file, startLine: 1, endLine: 2, description }
    ]
  });
  assert.deepEqual(rows(html), [
    [1, 'APP_NAME="[hidden]" # Road label'], [2, 'PORT=[hidden]'], [3, 'DEBUG=[hidden]'],
    [1, lines[0]], [2, lines[1]]
  ]);
  assert.equal(html.split(`<p>${description}</p>`).length - 1, 2);
  assert.equal(html.split('Secret letters were hidden in these lines.').length - 1, 1);
});

test('F04: a recognized short password used as a folder name is refused on every page shape', async t => {
  const password = ['c', 'at'].join('');
  const sandbox = await mkdtemp(path.join(tmpdir(), 'diagram-precision-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, 'project');
  await mkdir(root);
  const file = `src/${password}/catalog300.ts`;
  await mkdir(path.join(root, 'src', password), { recursive: true });
  await writeFile(path.join(root, file), `const dbPassword = "${password}";\nprint("catalog");\n`);
  const card = { title: 'Read the catalog', file, startLine: 1, endLine: 2, description: 'Read the catalog.' };
  const overview = { cards: [{ ...card, title: 'Frontend', status: 'found' }, { title: 'Backend', status: 'missing' },
    { title: 'API', status: 'missing' }, { title: 'Database', status: 'missing' }, { title: 'Keys and secrets', status: 'missing' }] };
  const shapes = {
    part: { project: 'Road atlas', part: { name: 'Data panel', cards: [card] } },
    overview: { project: 'Road atlas', overview },
    scrolling: { project: 'Road atlas', overview, pages: { frontend: { screens: [{ id: 'menu', title: 'Catalog',
      description: 'Read the catalog.', proof: { file, startLine: 1, endLine: 2 } }], arrows: [], shared: [], pages: [] } } },
  };
  for (const [shape, list] of Object.entries(shapes)) {
    const listFile = path.join(root, shape + '.json');
    const output = path.join(sandbox, shape + '.html');
    await writeFile(listFile, JSON.stringify(list));
    const result = spawnSync(process.execPath, [cli, root, listFile, output], { encoding: 'utf8' });
    assert.equal(result.status, 1, shape + ': ' + result.stdout);
    assert.match(result.stderr, /^1\. .*file path contains a recognized secret/mu, shape);
    assert.ok(!result.stderr.includes(file) && !result.stdout.includes(file), shape);
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  }
});

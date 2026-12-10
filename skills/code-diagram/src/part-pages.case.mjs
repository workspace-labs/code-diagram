import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readDiagram } from './read-diagram.mjs';

const proof = { file: 'source.txt', startLine: 1, endLine: 1 };
const box = title => ({ title });
const door = () => ({
  proof, caller: box('Signed-in reader'), door: { title: 'GET /items', description: 'Read saved items.' },
  check: box('Is it shared?'), returns: box('Items'), refusal: box('Access denied'),
});
const sheet = id => ({ id, name: id, columns: [{ name: 'rank', meaning: 'Position' }], proof });
const key = () => ({
  proof, key: box('PAINT'), location: box('Settings'), uses: box('The service'),
});

async function setup(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'diagram-pages-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, proof.file), 'Read stored items.\nRead settings.\n');
  const pages = {
    api: [door()], database: { sheets: [sheet('one'), sheet('two')],
      links: [{ from: 'one', to: 'two', label: 'Each row has one group', proof }] },
    keys: [key()],
  };
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map((title, i) =>
    i < 2 ? { title, status: 'missing' } : { ...proof, title, status: 'found', description: 'Found in source.' });
  return { root, list: { project: 'Drawing', overview: { cards }, pages } };
}

test('a box or column can replace the row proof; other boxes inherit its actual lines', async t => {
  const { root, list } = await setup(t);
  const other = { ...proof, startLine: 2, endLine: 2 };
  list.pages.api[0].check.proof = other;
  list.pages.database.sheets[0].columns[0].proof = other;
  list.pages.keys[0].uses.proof = other;
  const { pages } = await readDiagram(root, list);
  assert.deepEqual(pages.api[0].check.proof.lines, ['Read settings.']);
  assert.deepEqual(pages.api[0].returns.proof.lines, ['Read stored items.']);
  assert.deepEqual(pages.keys[0].uses.proof.lines, ['Read settings.']);
  assert.deepEqual(pages.database.sheets[0].columns[0].proof.lines, ['Read settings.']);
  assert.equal(pages.database.links[0].from, pages.database.sheets[0].id);
  assert.equal(pages.database.links[0].to, pages.database.sheets[1].id);
});

test('refusals number malformed, missing and unprovable details', async t => {
  const { root, list } = await setup(t);
  const cases = [
    [l => { delete l.pages.keys[0].proof; }, /Key row 1 proof/],
    [l => { l.pages.keys[0].location.proof = { ...proof, endLine: 3 }; }, /Key row 1 location.*line 3/],
    [l => { delete l.pages.api[0].check; l.pages.api[0].noCheck = box('Open'); }, /no check cannot have one/],
    [l => { delete l.pages.api[0].refusal; }, /needs a refusal/],
    [l => { l.pages.database.links[0].to = 'absent'; }, /both ends must name a sheet/],
    [l => { l.pages.database.links[0].to = 'one'; }, /same sheet/],
    [l => { l.pages.database.sheets[1].id = 'one'; }, /own nonempty text id/],
    [l => { delete l.pages.database; }, /Supply its page/],
    [l => { l.pages.api.push(door()); }, /API door is listed more than once/],
    [l => { l.pages.keys.push(key()); }, /same name and source is listed more than once/],
    [l => { l.pages.database.sheets[0].columns.push({ name: 'rank', meaning: 'Sort' }); }, /column name is listed more than once/],
    [l => { l.overview.cards[2] = { title: 'API', status: 'missing' }; }, /only when its first-page card is found/],
    [l => { l.pages.keys[0].uses.proof = { ...proof, file: '../outside' }; }, /path inside the project/],
    [l => { l.pages.database.links[0].proof.lines = ['supplied']; }, /only accepts these fields/],
    [l => { l.pages.keys[0].key.title = 'NAME=letters'; }, /only the key's name/],
    [l => { l.pages.api = Array.from({ length: 31 }, door); }, /1 to 30/],
    [l => { l.pages.keys = Array.from({ length: 31 }, key); }, /1 to 30/],
    [l => { l.pages.database.sheets = Array.from({ length: 33 }, (_, i) => sheet(String(i))); }, /1 to 32/],
    [l => { l.pages.database.sheets[0].columns = Array(26).fill({}); }, /1 to 25/],
  ];
  for (const [change, reason] of cases) {
    const invalid = structuredClone(list);
    change(invalid);
    await assert.rejects(readDiagram(root, invalid), error => {
      assert.match(error.message, reason);
      error.message.split('\n').forEach((line, i) => assert.ok(line.startsWith(`${i + 1}. `), line));
      return true;
    });
  }
});

test('later proof files mask key values in earlier pages, labels, panels and refusals', async t => {
  const { root, list } = await setup(t);
  const letters = ['private', 'colour', '73'].join('-');
  const short = ['b', '9', 'q'].join(''); // A hex fingerprint can never contain q.
  const pasted = ['gh', 'p_', 'x'.repeat(32)].join('');
  await writeFile(path.join(root, 'settings.js'), `const PAINT = "${letters}";\n`);
  await writeFile(path.join(root, '.env'), `BRUSH=${short}\n`);
  await writeFile(path.join(root, proof.file), `use("${letters}", "${short}");\n`);
  list.pages.keys[0].location.proof = { ...proof, file: 'settings.js' };
  list.pages.keys.push({ ...key(), key: box('BRUSH') });
  list.pages.keys[0].uses.description = `uses ${letters} and ${short}`;
  list.pages.database.links[0].label = pasted;
  list.pages.api[0].check.title = letters;
  list.pages.database.sheets[0].columns[0].name = letters;
  list.project = 'Example ' + letters;
  const model = await readDiagram(root, list);
  for (const value of [letters, short, pasted]) assert.ok(!JSON.stringify(model).includes(value));
  assert.equal(model.pages.keys[0].location.proof.lines[0], 'const PAINT = "[hidden]";');
  assert.equal(model.pages.keys[0].location.proof.hiddenLines, true);
  assert.deepEqual(model.pages.api[0].proof.lines, ['use("[hidden]", "[hidden]");']);

  list.pages.keys[1].uses.proof = { ...proof, file: short + '.txt' };
  await assert.rejects(readDiagram(root, list), error => {
    assert.match(error.message, /file \[hidden\]\.txt does not exist/);
    assert.ok(!error.message.includes(short));
    return true;
  });
});

test('declared key names also protect local defaults and joined literals in code and settings', async t => {
  const { root, list } = await setup(t);
  const first = ['sim', 'ple'].join('');
  const second = ['draw', 'ing'].join('');
  const full = first + second;
  const fallback = ['local', 'example', '57'].join('-');
  const jsonValue = ['stored', 'example', '93'].join('-');
  const pyFallback = ['other', 'default', '35'].join('-');
  const pyFirst = ['bal', 'sa'].join('');
  const pySecond = ['wo', 'od'].join('');
  const pyFull = pyFirst + pySecond;
  const specs = [
    ['settings.js', `const PAINT = process.env.PAINT || "${fallback}";\nconst BRUSH = "${first}" +\n "${second}";`],
    ['settings.py', `BRUSH = (\n '${pyFirst}'\n '${pySecond}'\n)\nother = os.getenv("PAINT", "${pyFallback}")`],
    ['settings.json', JSON.stringify({ PAINT: jsonValue, readable: 'public text' })],
  ];
  const source = i => ({ file: specs[i][0], startLine: 1, endLine: specs[i][1].split('\n').length });
  for (const [file, value] of specs) await writeFile(path.join(root, file), value);
  list.pages.keys[0].proof = source(0);
  list.pages.keys[0].uses.proof = source(1);
  list.pages.keys.push({ ...key(), key: box('BRUSH'), proof: source(2) });
  list.pages.api[0].returns.description = `Read ${full}, ${pyFull}, ${fallback}, ${pyFallback} and ${jsonValue}.`;
  const model = await readDiagram(root, list);
  for (const value of [first, second, full, pyFirst, pySecond, pyFull, fallback, pyFallback, jsonValue]) assert.ok(!JSON.stringify(model).includes(value));
  assert.ok(model.pages.keys[0].proof.lines[0].includes('process.env.PAINT'));
  assert.ok(model.pages.keys[1].proof.lines[0].includes('"readable":"public text"'));
});

test('new page words and excerpts share the same secret masking as the overview and old pages', async t => {
  const { root, list } = await setup(t);
  const secret = ['violet', 'paint', '37', 'example'].join('-');
  await writeFile(path.join(root, 'paint.js'), `const PAINT = "${secret}";\n`);
  const location = { ...proof, file: 'paint.js' };
  const screen = { title: secret, description: `Read ${secret}.`, proof: location };
  list.pages.frontend = {
    screens: [{ ...screen, id: 'one' }, { ...screen, id: 'two', title: 'Details' }],
    arrows: [{ from: 'one', to: 'two', label: secret, proof: location }],
    shared: [screen], pages: [{ ...screen, address: '/' + secret }],
  };
  list.pages.backend = {
    nodes: [
      { id: 'ask', kind: 'question', title: secret, no: screen, proof: location },
      { id: 'end', kind: 'end', ...screen },
    ],
    paths: [{ name: secret, steps: ['ask'], ends: ['end'] }],
  };
  for (const i of [0, 1]) Object.assign(list.overview.cards[i], { status: 'found', description: 'Present.', ...proof });
  const model = await readDiagram(root, list);
  assert.ok(!JSON.stringify(model).includes(secret));
  for (const page of [model.pages.frontend, model.pages.backend]) {
    assert.ok(JSON.stringify(page).includes('[hidden]'));
    assert.ok(JSON.stringify(page).includes('"hiddenLines":true'));
  }
  for (const kind of ['frontend', 'backend']) {
    const incomplete = structuredClone(list);
    delete incomplete.pages[kind];
    await assert.rejects(readDiagram(root, incomplete), /1\. The first page shows .* as found\. Supply its page/);
  }
});

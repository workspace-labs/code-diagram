import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { changedReaderInput, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const stamp = { date: '2026-12-10', reason: 'no-git' };
const source = ['export function order(cups) {', '  if (cups < 1) return refuse("Sold out");', '  return serve(cups);', '}', ''].join('\n');
const proof = { file: 'tea.js', startLine: 1, endLine: 4 };
const availability = { title: 'Availability', description: 'Reads the number of cups.' };

function list(apiRow) {
  const missing = title => ({ title, status: 'missing' });
  return {
    project: 'Tea shop',
    overview: { cards: [missing('Frontend'), missing('Backend'),
      { title: 'API', status: 'found', description: 'Takes tea orders.', ...proof }, missing('Database'), missing('Keys and secrets')] },
    pages: { api: [{ proof, caller: { title: 'Customer' }, door: { title: 'POST /order', description: 'Orders tea.' },
      returns: { title: 'Tea' }, ...apiRow }] },
  };
}
const asCheck = list({ check: availability, refusal: { title: 'Sold out', description: 'A cup is needed.' } });
const asOpenDoor = list({ noCheck: availability });

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'board-roles-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const project = path.join(folder, 'project');
  await mkdir(project);
  await writeFile(path.join(project, 'tea.js'), source);
  return { folder, project, draw: async (cards, agreed = [], look = {}) => renderPage(await readDiagram(project, cards), stamp, agreed, look) };
}

function panelOf(html, title) {
  const [, card, fingerprint] = html.match(new RegExp('<aside class="panel" id="panel-(\\d+)"[^>]*data-fingerprint="([0-9a-f]{64})">(?:(?!</aside>)[\\s\\S])*?<h2 id="name-\\d+">' + title + '</h2>', 'u'));
  return { card: Number(card), fingerprint };
}

test('F02: an agreement with a check does not pass to the same words drawn as an open door', async t => {
  const f = await fixture(t);
  const agreement = panelOf(await f.draw(asCheck), 'Availability');
  for (const look of diagramLooks(path.join(f.folder, 'tea.html'))) {
    const html = await f.draw(asCheck, [agreement], look);
    assert.match(html, /1 OF 6 CHECKED/u, look.filename);
  }
  await assert.rejects(f.draw(asOpenDoor, [agreement]),
    { message: new RegExp('^1\\. The agreement for card ' + agreement.card + ' does not match its current words, file, lines or place on the board\\.', 'u') });
  const reread = panelOf(await f.draw(asOpenDoor), 'Availability');
  assert.notEqual(reread.fingerprint, agreement.fingerprint);
  assert.match(await f.draw(asOpenDoor, [reread]), /1 OF 5 CHECKED/u);
});

test('F02: the second check names each changed box by its place on the board', async t => {
  const f = await fixture(t);
  const input = path.join(f.folder, 'tea.html');
  for (const look of diagramLooks(input)) await writeFile(path.join(f.folder, look.filename), await f.draw(asCheck, [], look));
  await writeFile(path.join(f.project, 'tea.js'), source.replace('cups < 1', 'cups < 2'));
  const marked = path.join(f.folder, 'marked.html');
  await markDiagram(f.project, input, marked);
  const places = Object.fromEntries(JSON.parse(await changedReaderInput(f.project, marked)).map(box => [box.title, box.place]));
  // The owner is named by its title and by where its code is (F02 round 3).
  assert.equal(places.Availability, 'the check the door POST /order makes before it answers (POST /order was drawn at tea.js, lines 1–4. Its current location could not be verified)');
  assert.equal(places['Sold out'], 'what the door POST /order answers when the check says no (POST /order was drawn at tea.js, lines 1–4. Its current location could not be verified)');
  assert.equal(places['POST /order'], 'the door: its method and address');
  assert.equal(places.API, undefined);
});

function partList(pages) {
  const missing = title => ({ title, status: 'missing' });
  const found = title => ({ title, status: 'found', description: 'Part.', ...proof });
  const names = { frontend: 'Frontend', backend: 'Backend', api: 'API', database: 'Database', keys: 'Keys and secrets' };
  return { project: 'Tea shop', overview: { cards: Object.entries(names).map(([kind, title]) => pages[kind] ? found(title) : missing(title)) }, pages };
}

test('F02: an agreement does not follow a box to another door, sheet, key or question', async t => {
  const f = await fixture(t);
  const door = (title, extra) => ({ proof, caller: { title: 'Customer' }, door: { title, description: 'Answers.' }, returns: { title: 'Tea' }, ...extra });
  const sheet = (id, name, columns) => ({ id, name, proof, columns });
  const keyRow = (key, uses) => ({ proof, key: { title: key }, location: { title: 'Settings' }, uses: { title: uses } });
  const question = (title, stop) => ({ paths: [{ name: 'Order', steps: ['ask'], ends: ['done'] }], nodes: [
    { id: 'ask', kind: 'question', title, proof, no: { title: stop, proof } }, { id: 'done', kind: 'end', title: 'Serve', proof }] });
  // Each pair keeps the box's number, words and lines and changes only what it belongs to.
  const cases = [
    ['a check under another door', 'Availability',
      partList({ api: [door('GET /tea', { check: availability, refusal: { title: 'Sold out' } })] }),
      partList({ api: [door('GET /menu', { check: availability, refusal: { title: 'Sold out' } })] })],
    ['a column under another sheet', 'cups',
      partList({ database: { sheets: [sheet('a', 'Stock', [{ name: 'cups', meaning: 'Cups left.' }])], links: [] } }),
      partList({ database: { sheets: [sheet('a', 'Orders', [{ name: 'cups', meaning: 'Cups left.' }])], links: [] } })],
    ['a use under another key', 'Order reader',
      partList({ keys: [keyRow('TEA_KEY', 'Order reader')] }),
      partList({ keys: [keyRow('MENU_KEY', 'Order reader')] })],
    ['a stop under another question', 'Sold out',
      partList({ backend: question('Cups left?', 'Sold out') }), partList({ backend: question('Paid?', 'Sold out') })],
  ];
  for (const [label, title, before, after] of cases) {
    const agreement = panelOf(await f.draw(before), title);
    assert.match(await f.draw(before, [agreement]), /1 OF \d+ CHECKED/u, label + ': control');
    assert.equal(panelOf(await f.draw(after), title).card, agreement.card, label + ': same card number');
    await assert.rejects(f.draw(after, [agreement]), { message: /place on the board/u }, label);
  }
});

test('F02: a Backend question drawn again as a step loses its agreement', async t => {
  const f = await fixture(t);
  const backend = kind => partList({ backend: { paths: [{ name: 'Order', steps: ['ask'], ends: ['done'] }], nodes: [
    { id: 'ask', kind, title: 'Cups left?', proof, ...(kind === 'question' && { no: { title: 'Sold out', proof } }) },
    { id: 'done', kind: 'end', title: 'Serve', proof }] } });
  const agreement = panelOf(await f.draw(backend('question')), 'Cups left\\?');
  assert.match(await f.draw(backend('question'), [agreement]), /1 OF \d+ CHECKED/u);
  await assert.rejects(f.draw(backend('step'), [agreement]), { message: /place on the board/u });
});


test('F02 round 3: two owners with the same title stay apart, by the file and lines each one cites', async t => {
  const f = await fixture(t);
  // Only the kitchen can say "Sold out"; the pantry always serves. Both questions read "Available?".
  await writeFile(path.join(f.project, 'shop.py'), ['def kitchen_available(cups):', '    return cups > 0', '',
    'def pantry_available():', '    return True', '', 'def kitchen_order(cups):', '    if not kitchen_available(cups):',
    '        return "Sold out"', '    return "Serve"', ''].join('\n'));
  const cite = (startLine, endLine = startLine) => ({ file: 'shop.py', startLine, endLine });
  const backend = (id, first, last) => partList({ backend: { paths: [{ name: 'Serve', steps: [id], ends: ['done'] }], nodes: [
    { id, kind: 'question', title: 'Available?', proof: cite(first, last),
      no: { title: 'Stop serving', description: 'This order refuses when no cups are available.', proof: cite(8, 9) } },
    { id: 'done', kind: 'end', title: 'Serve', proof: cite(10) }] } });
  const agreement = panelOf(await f.draw(backend('kitchen', 1, 2)), 'Stop serving');
  assert.match(await f.draw(backend('kitchen', 1, 2), [agreement]), /1 OF \d+ CHECKED/u, 'control');
  assert.equal(panelOf(await f.draw(backend('pantry', 4, 5)), 'Stop serving').card, agreement.card);
  await assert.rejects(f.draw(backend('pantry', 4, 5), [agreement]), { message: /place on the board/u });
});

test('F02 round 3: an arrow to another screen, a link between other sheets and an API check under a same-named door lose their agreement', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.project, 'more.js'), Array.from({ length: 8 }, (_, i) => 'line' + (i + 1) + '();').join('\n') + '\n');
  const at = line => ({ file: 'more.js', startLine: line, endLine: line });
  const screens = second => partList({ frontend: { screens: [{ id: 's1', title: 'Shop', description: 'Shows tea.', proof: at(1) },
    { id: 's2', title: 'Menu', description: 'Shows the menu.', proof: at(second) }],
    arrows: [{ from: 's1', to: 's2', label: 'Opens', proof: at(3) }], shared: [], pages: [] } });
  const sheets = second => partList({ database: { sheets: [{ id: 'a', name: 'Stock', proof: at(1), columns: [{ name: 'cups', meaning: 'Cups left.' }] },
    { id: 'b', name: 'Orders', proof: at(second), columns: [{ name: 'cup', meaning: 'The cup ordered.' }] }],
    links: [{ from: 'b', to: 'a', label: 'Takes from', proof: at(3) }] } });
  const doors = line => partList({ api: [{ proof: at(1), caller: { title: 'Customer' }, door: { title: 'GET /tea', description: 'Answers.' },
    check: availability, refusal: { title: 'Sold out' }, returns: { title: 'Tea' } }].map(row => ({ ...row, door: { ...row.door, proof: at(line) } })) });
  for (const [label, title, before, after] of [['frontend arrow', 'Opens', screens(2), screens(6)],
    ['database link', 'Takes from', sheets(2), sheets(6)], ['api check', 'Availability', doors(2), doors(6)]]) {
    const agreement = panelOf(await f.draw(before), title);
    assert.match(await f.draw(before, [agreement]), /1 OF \d+ CHECKED/u, label + ': control');
    await assert.rejects(f.draw(after, [agreement]), { message: /place on the board/u }, label);
  }
});

test('F02 round 4: two owners on the same line with the same title stay apart by name tag and words, and the same owner cited one line lower keeps its children', async t => {
  const f = await fixture(t);
  const rule = 'kitchen_ok = lambda cups: cups > 0; pantry_ok = lambda cups: True';
  await writeFile(path.join(f.project, 'shop.py'), [rule, rule, 'def order(cups):', '    if not kitchen_ok(cups):',
    '        return "Sold out"', '    return "Serve"', ''].join('\n'));
  const cite = (startLine, endLine = startLine) => ({ file: 'shop.py', startLine, endLine });
  const backend = (id, words, line = 1) => partList({ backend: { paths: [{ name: 'Serve', steps: [id], ends: ['done'] }], nodes: [
    { id, kind: 'question', title: 'Available?', description: words, proof: cite(line),
      no: { title: 'Stop serving', description: 'This order refuses when no cups are available.', proof: cite(4, 5) } },
    { id: 'done', kind: 'end', title: 'Serve', proof: cite(6) }] } });
  const kitchen = backend('kitchen', 'The kitchen checks the cups.');
  const agreement = panelOf(await f.draw(kitchen), 'Stop serving');
  assert.match(await f.draw(kitchen, [agreement]), /1 OF \d+ CHECKED/u, 'control');
  // Same line, same title: the name tag and words tell the pantry apart.
  await assert.rejects(f.draw(backend('pantry', 'The pantry always serves.'), [agreement]), { message: /place on the board/u });
  // The repeated rule already stands at line two. Repointing to it is not a move.
  await assert.rejects(f.draw(backend('kitchen', 'The kitchen checks the cups.', 2), [agreement]), { message: /place on the board/u });
  // Move a unique rule while keeping the child's source and coordinates.
  const put = rows => writeFile(path.join(f.project, 'shop.py'), rows.join('\n'));
  const body = ['def order(cups):', '    if not kitchen_ok(cups):', '        return "Sold out"', '    return "Serve"'];
  await put([rule, '', ...body]);
  const unique = panelOf(await f.draw(kitchen), 'Stop serving');
  await put(['', rule, ...body]);
  assert.match(await f.draw(backend('kitchen', 'The kitchen checks the cups.', 2), [unique]), /1 OF \d+ CHECKED/u);
});

for (const kind of ['api', 'keys']) {
  test('F02 round 5: identical ' + kind + ' declarations in different classes need their own agreement', async t => {
    const f = await fixture(t);
    const kitchen = kind === 'api' ? ['    def portion(self):', '        return 4'] : ['    default = 4', '    PORTION = default'];
    const pantry = kitchen.map(line => line.replace('4', '9'));
    const classes = ['class Kitchen:', ...kitchen, '', 'class Pantry:', ...pantry];
    await writeFile(path.join(f.project, 'shop.py'), classes.join('\n'));
    const title = kind === 'api' ? 'Availability' : 'Menu reader';
    const line = kind === 'api' ? 2 : 3;
    const listAt = n => {
      const location = { file: 'shop.py', startLine: n, endLine: n };
      if (kind === 'api') return list({ door: { title: 'GET /portion', description: 'Reads a serving size.', proof: location }, check: availability, refusal: { title: 'Sold out' } });
      return partList({ keys: [{ proof, key: { title: 'PORTION', proof: location }, location: { title: 'Settings' }, uses: { title } }] });
    };
    for (const look of diagramLooks(path.join(f.folder, 'tea.html'))) {
      const kitchen = listAt(line), pantry = listAt(line + 4);
      const old = panelOf(await f.draw(kitchen, [], look), title);
      assert.match(await f.draw(kitchen, [old], look), /1 OF \d+ CHECKED/u);
      await assert.rejects(f.draw(pantry, [old], look), { message: /place on the board/u });
      const fresh = panelOf(await f.draw(pantry, [], look), title);
      assert.match(await f.draw(pantry, [fresh], look), /1 OF \d+ CHECKED/u);
    }
  });
}

test('R5-02: a use card cannot carry its agreement to another key with a different hidden value', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.project, 'kitchen.py'), [
    'class Kitchen:', '    PORTION = "spoonfuls"', '', 'class Pantry:', '    PORTION = "forkfulss"', '',
  ].join('\n'));
  const listAt = line => partList({ keys: [{
    proof, key: { title: 'PORTION', proof: { file: 'kitchen.py', startLine: line, endLine: line } },
    location: { title: 'Settings' }, uses: { title: 'Menu reader' },
  }] });
  const cards = path.join(f.folder, 'cards.json');
  const result = path.join(f.folder, 'agreement.json');
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  const draw = (output, ...args) => spawnSync(process.execPath, [cli, f.project, cards, output, ...args], { encoding: 'utf8' });

  await writeFile(cards, JSON.stringify(listAt(2)));
  const first = path.join(f.folder, 'first.html');
  const initial = draw(first);
  assert.equal(initial.status, 0, initial.stderr);
  const agreement = panelOf(await readFile(first, 'utf8'), 'Menu reader');
  await writeFile(result, JSON.stringify({ agreed: [agreement] }));
  const same = path.join(f.folder, 'same.html');
  const unchanged = draw(same, result);
  assert.equal(unchanged.status, 0, unchanged.stderr);
  assert.match(await readFile(same, 'utf8'), /1 OF 4 CHECKED/u);

  await writeFile(cards, JSON.stringify(listAt(5)));
  const destination = path.join(f.folder, 'switched');
  await mkdir(destination);
  const switched = draw(path.join(destination, 'menu.html'), result);
  assert.equal(switched.status, 1, switched.stderr);
  assert.equal(switched.stderr.trim(), `1. The agreement for card ${agreement.card} does not match its current words, file, lines or place on the board. If its key changed, have this card read again with the current key on the new drawing.`);
  assert.deepEqual(await readdir(destination), []);
});

test('R4-01: the reader receives the proven current owner line, or an explicit historical citation', async t => {
  const f = await fixture(t);
  const owner = path.join(f.project, 'owner.txt');
  await writeFile(owner, 'first\nowner source\nlast');
  const cards = list({ door: { title: 'GET /portion', description: 'Reads a serving size.', proof: { file: 'owner.txt', startLine: 2, endLine: 2 } },
    check: availability, refusal: { title: 'Sold out' } });
  const input = path.join(f.folder, 'tea.html');
  for (const look of diagramLooks(input)) await writeFile(path.join(f.folder, look.filename), await f.draw(cards, [], look));
  await writeFile(path.join(f.project, 'tea.js'), source.replace('cups < 1', 'cups < 2'));
  const place = async name => {
    const marked = path.join(f.folder, name + '.html');
    await markDiagram(f.project, input, marked);
    const packet = JSON.parse(await changedReaderInput(f.project, marked));
    return packet.find(box => box.title === 'Availability').place;
  };
  assert.match(await place('stationary'), /GET \/portion is at owner\.txt, line 2\)/u);
  await writeFile(owner, 'first\nnew note\nowner source\nlast');
  assert.match(await place('moved'), /GET \/portion is at owner\.txt, line 3\)/u);
  await writeFile(owner, 'first\nnew note\nreplacement\nlast');
  assert.match(await place('unknown'), /was drawn at owner\.txt, line 2\. Its current location could not be verified/u);
});

test('F02 round 5: another class at the saved occurrence cannot inherit the old agreement', async t => {
  const f = await fixture(t);
  const file = path.join(f.project, 'shop.py');
  const write = (a, b) => writeFile(file, [a, b].join('\n\n'));
  const kitchen = 'class Kitchen:\n    def size(self):\n        return 4';
  const pantry = 'class Pantry:\n    def size(self):\n        return 9';
  const data = list({ door: { title: 'GET /portion', description: 'Reads a serving size.',
    proof: { file: 'shop.py', startLine: 2, endLine: 2 } }, check: availability, refusal: { title: 'Sold out' } });
  await write(kitchen, pantry);
  const agreement = panelOf(await f.draw(data), 'Availability');
  assert.match(await f.draw(data, [agreement]), /1 OF 6 CHECKED/u);
  await write(pantry, kitchen);
  for (const look of diagramLooks(path.join(f.folder, 'portion.html'))) {
    await assert.rejects(f.draw(data, [agreement], look), { message: /place on the board/u });
    const current = panelOf(await f.draw(data, [], look), 'Availability');
    assert.match(await f.draw(data, [current], look), /1 OF 6 CHECKED/u);
  }
});

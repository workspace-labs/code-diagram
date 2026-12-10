import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { sealDrawing } from './drawing-integrity.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const stamp = { date: '2026-12-10', reason: 'no-git' };
const parts = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const proof = { file: 'view.js', startLine: 1, endLine: 1 };
const result = ({ card, fingerprint }) => ({ card, fingerprint });
const heading = 'Returns the heading.';
const stale = /does not match its current words, file, lines or place/u;

function list() {
  return { project: 'Shop', overview: { cards: parts.map((title, i) => i ? { title, status: 'missing' } :
    { title, status: 'found', description: heading, ...proof }) },
    pages: { frontend: { screens: [{ id: 'shop', title: 'Shop', description: heading, proof }],
      arrows: [], shared: [], pages: [] } } };
}

async function fixture(t, cards = list()) {
  const root = await mkdtemp(path.join(tmpdir(), 'recheck-deeper-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'shop');
  await mkdir(project);
  const file = name => path.join(root, name + '.html');
  const write = (contents, name = proof.file) => writeFile(path.join(project, name), contents);
  const draw = async (agreed, look) => renderPage(await readDiagram(project, cards), stamp, agreed, look);
  async function save(legacy = false) {
    for (const look of diagramLooks(file('base'))) {
      let html = await draw([], look);
      if (legacy) html = sealDrawing(html.replace(/,"readerClaims":\{[^}]*\}/u, ''));
      await writeFile(path.join(root, look.filename), html);
    }
  }
  async function reread(before, after) {
    const marked = file(after + '-marked');
    await markDiagram(project, file(before), marked);
    const boxes = JSON.parse(await changedReaderInput(project, marked));
    const agreed = boxes.map(result);
    await markDiagram(project, marked, file(after), agreed);
    return agreed;
  }
  return { root, project, cards, write, save, draw, file, reread };
}

test('F08: two applied second readings carry into the deeper redraw; another edit needs its own agreements', async t => {
  const f = await fixture(t);
  await f.write('function heading() { return "Shop"; }');
  await f.save();
  await f.write('function heading() { return "Tea shop"; }');
  const agreed = await f.reread('base', 'again');
  assert.deepEqual(agreed.map(row => row.card), [1, 6]);
  assert.match(await readFile(f.file('again'), 'utf8'), /2 OF 2 CHECKED/u);
  f.cards.pages.deeper = { frontend: [{ file: proof.file,
    functions: [{ name: 'heading', description: heading, startLine: 1, endLine: 1 }] }] };
  for (const look of diagramLooks(f.file('deep'))) assert.match(await f.draw(agreed, look), /2 OF 3 CHECKED/u);

  await f.write('function heading() { return "Local tea shop"; }');
  await assert.rejects(f.draw(agreed), stale);
  const latest = await f.reread('again', 'latest');
  assert.match(await f.draw(latest), /2 OF 3 CHECKED/u);
  assert.notDeepEqual(latest, agreed);
});

test('F08: after a second reading, identical visible lines still bind masked source and masked card wording', async t => {
  const f = await fixture(t);
  const screen = f.cards.pages.frontend.screens[0];
  const first = 'example-umber';
  const next = 'example-azure';
  screen.title = first;
  await f.write('A_PASSWORD=' + first + '\nB_PASSWORD=' + next, '.env');
  await f.write('const apiKey = "' + first + '";');
  await f.save();
  await f.write('const apiKey = "' + next + '";');
  const agreed = await f.reread('base', 'again');
  assert.equal(agreed.length, 2);
  assert.match(await f.draw(agreed), /2 OF 2 CHECKED/u);
  screen.title = next;
  await assert.rejects(f.draw(agreed), stale);
  screen.title = first;
  await f.write('const apiKey = "' + first + '";');
  await assert.rejects(f.draw(agreed), stale);
});

test('F08: the reread child stays with its original door and role', async t => {
  const cards = list();
  cards.overview.cards[0] = { title: 'Frontend', status: 'missing' };
  cards.overview.cards[2] = { title: 'API', status: 'found', description: 'Answers requests.', ...proof };
  const row = { proof, caller: { title: 'Browser' }, door: { title: 'GET /tea', description: 'Serves tea.', proof: { ...proof, file: 'owner.js' } },
    check: { title: 'Available' }, refusal: { title: 'Sold out' }, returns: { title: 'Tea' } };
  cards.pages = { api: [row] };
  const f = await fixture(t, cards);
  await f.write('openDoor();', 'owner.js');
  await f.write('available();');
  await f.save();
  await f.write('availableToday();');
  const answers = await f.reread('base', 'again');
  const child = answers.find(a => a.card === 8);
  assert.ok(child);
  assert.match(await f.draw([child]), /1 OF 6 CHECKED/u);
  await f.write('differentDoor();', 'owner.js');
  await assert.rejects(f.draw([child]), stale);
  await f.write('openDoor();', 'owner.js');
  row.noCheck = row.check;
  delete row.check;
  delete row.refusal;
  await assert.rejects(f.draw([child]), stale);
});

test('F08: older public panels can carry provable agreements, including a pending older-format result on apply', async t => {
  const f = await fixture(t);
  const old = 'original();';
  const current = 'changed();';
  await f.write(old);
  await f.save(true);
  const base = await readFile(f.file('base'), 'utf8');
  assert.doesNotMatch(base, /"readerClaims"/u);
  const original = base.match(/id="panel-1"[^>]+data-fingerprint="([a-f0-9]{64})"/u)[1];
  await f.write(current);
  const agreed = await f.reread('base', 'again');
  assert.match(await f.draw(agreed), /2 OF 2 CHECKED/u);
  const previous = createHash('sha256').update(JSON.stringify([1, original, 'What this project has', 'Frontend',
    heading, proof.file, 1, [current], null])).digest('hex');
  await markDiagram(f.project, f.file('again-marked'), f.file('pending'), [{ card: 1, fingerprint: previous }]);
  assert.match(await readFile(f.file('pending'), 'utf8'), /1 OF 2 STILL CHECKED/u);
});

async function keyFixture(t, usesProof) {
  const cards = list();
  const source = { file: '.env', startLine: 1, endLine: 1 };
  cards.overview.cards[0] = { title: 'Frontend', status: 'missing' };
  cards.overview.cards[4] = { title: 'Keys and secrets', status: 'found', description: 'Stores the password.', ...source };
  cards.pages = { keys: [{ proof: source, key: { title: 'DB_PASSWORD' },
    location: { title: 'Settings file' }, uses: usesProof
      ? { title: 'Reads the password', proof: usesProof } : { title: 'Not used in code' } }] };
  const f = await fixture(t, cards);
  const setPassword = suffix => f.write('DB_PASSWORD=example' + suffix, source.file);
  return { f, setPassword };
}

test('S29-04: both children carry a fresh reading of their changed key and refuse it after another edit', async t => {
  const { f, setPassword } = await keyFixture(t);
  await setPassword(1);
  await f.save();
  const base = await readFile(f.file('base'), 'utf8');
  const original = [...base.matchAll(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/gu)]
    .map(([, number, fingerprint]) => ({ card: Number(number), fingerprint }));
  assert.deepEqual(original.map(entry => entry.card), [5, 6, 7, 8]);
  assert.match(await f.draw(original), /4 OF 4 CHECKED/u);

  await setPassword(2);
  // The original agreement for each child still needs its own new reading.
  for (const child of original.filter(entry => entry.card === 7 || entry.card === 8)) {
    await assert.rejects(f.draw([child]), stale);
  }
  const fresh = await f.reread('base', 'again');
  assert.deepEqual(fresh.map(entry => entry.card), [5, 6, 7, 8]);
  assert.match(await readFile(f.file('again'), 'utf8'), /4 OF 4 CHECKED/u);
  assert.match(await f.draw(fresh), /4 OF 4 CHECKED/u);

  // Reusing a child's evidence under a changed owner claim still needs a reading.
  const owner = f.cards.pages.keys[0].key;
  owner.description = 'Opens the archive.';
  for (const child of fresh.filter(entry => entry.card === 7 || entry.card === 8)) {
    await assert.rejects(f.draw([child]), stale);
  }
  delete owner.description;

  await setPassword(3);
  for (const entry of fresh) await assert.rejects(f.draw([entry]), stale);
  const latest = await f.reread('again', 'latest');
  assert.deepEqual(latest.map(entry => entry.card), [5, 6, 7, 8]);
  assert.match(await f.draw(latest), /4 OF 4 CHECKED/u);
});

test('S29-04: a separate use citation keeps its reading only with the key and folder it was read under', async t => {
  const { f, setPassword } = await keyFixture(t, proof);
  await setPassword(1);
  await f.write('loadSettings();');
  await f.save();
  await setPassword(2);
  await f.write('reloadSettings();');
  const answers = await f.reread('base', 'again');
  const use = answers.find(entry => entry.card === 8);
  assert.ok(use);
  assert.match(await f.draw([use]), /1 OF 4 CHECKED/u);

  const copy = path.join(f.root, 'copy');
  await cp(f.project, copy, { recursive: true });
  await assert.rejects(renderPage(await readDiagram(copy, f.cards), stamp, [use]), stale);

  // The use's own public line stays the same while only its owner's password changes.
  await setPassword(3);
  await assert.rejects(f.draw([use]), stale);
  await assert.rejects(markDiagram(f.project, f.file('again-marked'), f.file('stale'), [use]),
    /does not match its current words, file or lines/u);
});

for (const shorten of [false, true]) {
  test('S29-01: a price-shop second reading carries into a deeper redraw with a hidden key, ' +
    (shorten ? 'shortened file' : 'same-length edit'), async t => {
    const cards = list();
    const price = { file: 'price.js', startLine: 1, endLine: 3 };
    const screen = cards.pages.frontend.screens[0];
    screen.proof = price;
    screen.description = 'Shows the calculated price.';
    Object.assign(cards.overview.cards[0], { file: '.env', description: 'Reads the shop setting.' });
    const f = await fixture(t, cards);
    await f.write('SHOP_KEY=ox', '.env');
    const calculation = factor => shorten ? `export const priceFor = n => n * ${factor};` :
      `export function priceFor(n) {\n  return n * ${factor};\n}`;
    await f.write('export function priceFor(n) {\n  return n * 5;\n}', price.file);
    await f.save();
    const base = await readFile(f.file('base'), 'utf8');
    assert.match(base, /SHOP_KEY=\[hidden\]/u);
    const unchanged = { card: 1, fingerprint: base.match(/id="panel-1"[^>]*data-fingerprint="([a-f0-9]{64})"/u)[1] };

    await f.write(calculation(6), price.file);
    const agreed = await f.reread('base', 'again');
    assert.deepEqual(agreed.map(row => row.card), [6]);
    const marked = f.file('again-marked');
    const [box] = JSON.parse(await changedReaderInput(f.project, marked));
    if (shorten) price.endLine = 1;
    assert.deepEqual([box.startLine, box.endLine], [1, price.endLine]);
    assert.match(await readFile(f.file('again'), 'utf8'), /1 OF 2 CHECKED/u);
    assert.equal(await checkDiagram(f.project, f.file('again')), 'This diagram still matches the code.');
    cards.pages.deeper = { frontend: [{ file: price.file, functions: [
      { name: 'priceFor', description: screen.description, startLine: 1, endLine: price.endLine },
    ] }] };
    const latest = [unchanged, ...agreed];
    for (const look of diagramLooks(f.file('deep'))) assert.match(await f.draw(latest, look), /2 OF 3 CHECKED/u);

    await f.write(calculation(7), price.file);
    await assert.rejects(f.draw(latest), stale);
    await markDiagram(f.project, f.file('again'), f.file('next-marked'));
    const [next] = JSON.parse(await changedReaderInput(f.project, f.file('next-marked')));
    assert.notEqual(next.fingerprint, box.fingerprint);
    await assert.rejects(markDiagram(f.project, f.file('next-marked'), f.file('stale'), agreed),
      /does not match its current words, file or lines/u);
  });
}

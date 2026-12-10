import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeCardChecks, resultEntries } from './card-checks.mjs';
import { readDiagram } from './read-diagram.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const card = { title: 'Read a colour', description: 'Return the first colour.', file: 'colours.txt', startLine: 1, endLine: 1 };
const list = { project: 'Colours', part: { name: 'Read colours', cards: [card] } };

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'diagram-agree-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const project = path.join(folder, 'project');
  await mkdir(project);
  const source = path.join(project, card.file);
  const input = path.join(folder, 'list.json');
  const output = path.join(folder, 'final.html');
  const result = path.join(folder, 'result.json');
  await writeFile(input, JSON.stringify(list));
  await writeFile(source, 'Blue\nGreen\n');
  const draw = (filename, ...extra) => spawnSync(process.execPath, [cli, project, input, filename, ...extra], { encoding: 'utf8' });
  return { folder, project, source, input, output, result, draw };
}

test('the saved panel can be agreed; edited words, file, range or source refuse the old agreement', async t => {
  const { folder, project, source, input, output, result, draw } = await fixture(t);
  const draft = path.join(folder, 'draft.html');
  const initial = draw(draft);
  assert.equal(initial.status, 0, initial.stderr);
  const panel = (await readFile(draft, 'utf8')).match(/<aside\b[^>]*\bid="panel-1"[^>]*>/u)[0];
  const fingerprint = /data-fingerprint="([a-f0-9]{64})"/u.exec(panel)[1];
  await writeFile(result, JSON.stringify({ agreed: [{ card: 1, fingerprint }] }));
  await writeFile(source, 'Blue\nUpdated outside the range\n');
  const valid = draw(output, result);
  assert.equal(valid.status, 0, valid.stderr);
  assert.match(await readFile(output, 'utf8'), /1 OF 1 CHECKED/u);
  await writeFile(path.join(project, 'other.txt'), 'Blue\n');
  const refusedFile = path.join(folder, 'refused.html');
  for (const changed of [{ title: 'Return a colour' }, { description: 'Read the next colour.' },
    { file: 'other.txt' }, { endLine: 2 }, { startLine: 2, endLine: 2 }, {}]) {
    await writeFile(input, JSON.stringify({ ...list, part: { ...list.part, cards: [{ ...card, ...changed }] } }));
    if (!Object.keys(changed).length) await writeFile(source, 'Teal\nGreen\n');
    const refused = draw(refusedFile, result);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /^1\. The agreement for card 1 does not match/u);
    await assert.rejects(readFile(refusedFile), { code: 'ENOENT' });
  }
});

test('unknown and duplicate cards and an unreadable, malformed or unsupported result are refused safely', async t => {
  const { result, output, draw } = await fixture(t);
  const record = { card: 999, fingerprint: 'a'.repeat(64) };
  for (const [content, reason] of [
    [undefined, /could not be read/u], ['{', /valid JSON/u], [Buffer.from([255]), /valid JSON/u],
    ['null', /agreed list/u], [JSON.stringify({ agreed: [], extra: true }), /agreed list/u],
    [JSON.stringify({ agreed: [record] }), /card 999.*no panel/u],
    [JSON.stringify({ agreed: [record, record] }), /repeats card 999/u],
    [JSON.stringify({ agreed: [{ ...record, fingerprint: 'private-value' }] }), /fingerprint/u]
  ]) {
    if (content !== undefined) await writeFile(result, content);
    const refused = draw(output, result);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /^1\. /u);
    assert.match(refused.stderr, reason);
    assert.ok(!refused.stderr.includes('private-value'));
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  }
});

test('a masked source edit or masked claim edit changes the fingerprint even with identical displayed words', async t => {
  const { project: folder, source } = await fixture(t);
  const values = ['pretend-red', 'pretend-blue'];
  const current = structuredClone(list);
  await writeFile(path.join(folder, '.env'), 'A_PASSWORD=' + values[0] + '\nB_PASSWORD=' + values[1]);
  async function signature(description, line) {
    current.part.cards[0].description = description;
    await writeFile(source, line + '\n');
    const { part } = await readDiagram(folder, current);
    const proof = part.cards[0];
    assert.deepEqual([proof.description, proof.lines], ['[hidden]', ['[hidden]']]);
    return makeCardChecks().card(1, proof.title, proof.description, proof).fingerprint;
  }
  const first = await signature(values[0], values[0]);
  assert.equal(first, await signature(values[0], values[0]));
  assert.notEqual(first, await signature(values[1], values[0]));
  assert.notEqual(first, await signature(values[0], values[1]));
});

test('every malformed result entry has its own numbered reason', () => {
  assert.throws(() => makeCardChecks(resultEntries({ agreed: [null, { card: 0, fingerprint: 'a'.repeat(64) }] })),
    /^Error: 1\. Check result entry 1[^\n]+\n2\. Check result entry 2/u);
});

test('clean header and empty settings keep their agreements across copies while a masked credential stays local', async t => {
  const proofs = [
    { file: '.env.example', startLine: 1, endLine: 2 },
    { file: 'headers.js', startLine: 1, endLine: 1 },
    { file: 'headers.js', startLine: 2, endLine: 2 },
  ];
  const cards = proofs.map(proof => ({ ...card, ...proof }));
  const input = { ...list, part: { ...list.part, cards } };
  const headers = ["const header = { Authorization: 'Bearer ' + token };",
    "const saved = { Authorization: 'Bearer pretend-pigment' };"];
  async function fingerprints(folder) {
    await writeFile(path.join(folder, '.env.example'), 'API_TOKEN=\r\nMAIL_API_KEY=\r\n');
    await writeFile(path.join(folder, 'headers.js'), headers.join('\r\n'));
    const { part } = await readDiagram(folder, input);
    assert.deepEqual(part.cards.map(c => c.lines), [
      ['API_TOKEN=', 'MAIL_API_KEY='], [headers[0]], [headers[1].replace('pretend-pigment', '[hidden]')],
    ]);
    return part.cards.map((c, i) => makeCardChecks().card(i + 1, c.title, c.description, c).fingerprint);
  }
  const first = await fingerprints((await fixture(t)).project);
  const copy = await fingerprints((await fixture(t)).project);
  assert.deepEqual(copy.slice(0, 2), first.slice(0, 2));
  assert.notEqual(copy[2], first[2]);
});

test('masked card names and the screen links that use them need new agreements without expiring other screens', async t => {
  const { project: folder } = await fixture(t);
  await writeFile(path.join(folder, '.env'), 'A_PASSWORD=pretend-red\nB_PASSWORD=pretend-blue');
  const proof = { file: card.file, startLine: 1, endLine: 1 };
  const frontend = {
    screens: [
      { id: 'start', title: 'pretend-red', description: 'Pick a colour.', proof },
      { id: 'finish', title: 'Done', description: 'See your choice.', proof },
    ],
    arrows: [{ from: 'start', to: 'finish', label: 'Continue', proof }],
    pages: [], shared: [],
  };
  const overview = { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Frontend' ? { ...proof, title, status: 'found', description: 'Two screens.' } : { title, status: 'missing' }) };
  async function signatures() {
    const model = await readDiagram(folder, { project: 'Colours', overview, pages: { frontend } });
    const { screens, arrows } = model.pages.frontend;
    const stamp = (number, box) => makeCardChecks().card(number, box.title, box.description, box.proof).fingerprint;
    assert.equal(screens[0].title, '[hidden]');
    return [
      stamp(6, screens[0]),
      stamp(7, { ...arrows[0], title: arrows[0].label, description: screens[0].title + ' → ' + screens[1].title }),
      stamp(8, screens[1]),
    ];
  }
  const before = await signatures();
  frontend.screens[0].title = 'pretend-blue';
  const after = await signatures();
  assert.notEqual(before[0], after[0]);
  assert.notEqual(before[1], after[1]);
  assert.equal(before[2], after[2]);
});

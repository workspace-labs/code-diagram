import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { makeCardChecks } from './card-checks.mjs';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { sealDrawing } from './drawing-integrity.mjs';
import { diagramLooks } from './look-files.mjs';
import { markDrawing } from './marked-drawing.mjs';
import { readDiagram } from './read-diagram.mjs';
import { readPart } from './read-part.mjs';
import { renderPage } from './render-page.mjs';

const card = { title: 'Render', description: 'Renders results.', file: 'view.js', startLine: 1, endLine: 1 };
const initial = 'render();';
const list = { project: 'Widget', part: { name: 'Shown', cards: [card] } };
const long = makeCardChecks().card(1, card.title, card.description, { ...card, lines: [initial] }).fingerprint;
const values = ['a', '1', long];
const refusal = 'This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.';
const query = value => "fetch('/url?token=" + value + "');";

async function fixture(t, first = initial) {
  const root = await mkdtemp(path.join(tmpdir(), 'publication-roles-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const source = (...lines) => writeFile(path.join(project, card.file), lines.join('\n'));
  const file = name => path.join(root, name + '.html');
  await source(first);
  // Read the original source as displayed before query recognition. Use today's reader for fresh sets.
  async function draw(name, { fresh = false, alter, spec = list, markedRow } = {}) {
    const model = fresh ? await readDiagram(project, spec) : await readPart(project, spec);
    for (const look of diagramLooks(file(name))) {
      let html = await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look);
      if (alter) html = sealDrawing(alter(html));
      if (markedRow) html = markDrawing(html, [{ number: 1, title: card.title, file: card.file, page: 'Shown',
        startLine: 1, newStartLine: 1, visibleLineCount: 1, checked: false, nowHidden: false,
        was: [first], now: [markedRow], lineNumbers: [1], hiddenChangedLines: new Set(),
      }], '2026-12-10');
      await writeFile(path.join(root, look.filename), html);
    }
    return file(name);
  }
  return { root, project, source, file, draw };
}

// Each variation has the same guard input, except for the single project role under test.
// Insert only renderer-shaped fragments so incidental copies on another board or panel cannot satisfy the assertion.
const inMain = fragment => html => html.replace('</main>', fragment + '</main>');
function inRecord(change) {
  return html => html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, body, close) => {
    const record = JSON.parse(body);
    change(record);
    return open + JSON.stringify(record) + close;
  });
}

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const arrow = { ends: ['frontend.1', 'backend.1'], from: 'Menu', to: 'List', file: card.file, startLine: 1,
  lines: [initial], around: digest([null, null]), repeated: false };
const roles = {
  'shown source': value => ({ first: "display('" + value + "');" }),
  'card title': value => ({ spec: { ...list, part: { ...list.part, cards: [{ ...card, title: value }] } } }),
  'board column heading': value => ({ alter: inMain('<div class="board-columns"><div><h4 class="board-label">' + value + '</h4></div></div>') }),
  'lane accessible name': value => ({ alter: inMain('<section class="lane-path" aria-label="' + value + '"></section>') }),
  'composed board accessible label': value => ({ alter: inMain('<span role="img" class="board-drop board-item" aria-label="Opens Screen: ' + value + '" data-screen="Menu"></span>') }),
  'screen attribute': value => ({ alter: inMain('<span role="img" class="board-drop board-item" aria-label="Opens Screen: Menu" data-screen="' + value + '"></span>') }),
  'wire file attribute': value => ({ alter: inMain('<svg><g class="end-wire end-go" data-from="frontend.1" data-to="backend.1" data-file="' + value + '.js" data-start-line="1" data-end-line="1"></g></svg>') }),
  'saved arrow evidence': value => ({ alter: inRecord(record => { record.connections = [{ ...arrow, lines: ["display('" + value + "');"] }]; }) }),
  'saved arrow name': value => ({ alter: inRecord(record => { record.connections = [{ ...arrow, to: value }]; }) }),
  'saved page name': value => ({ alter: inRecord(record => { record.pages[0][0] = value; }) }),
  'saved board role owner': value => ({ alter: inRecord(record => { record.roles = { 1: ['database:column', value] }; }) }),
  'saved board role anchor': value => ({ alter: inRecord(record => { record.roles = { 1: ['database:column', 'Sheet', [[value, card.file, 1, 1]]] }; }) }),
  'marked row after rotation': value => ({ markedRow: query(value), rotated: true }),
};

async function assertRefuses(f, original) {
  await checkDiagram(f.project, original);
  const before = (await readdir(f.root)).sort();
  const reason = error => error.message === refusal;
  await assert.rejects(markDiagram(f.project, original, f.file('unpublished')), reason);
  await assert.rejects(markDiagram(f.project, original, f.file('unapplied'), []), reason);
  await assert.rejects(changedReaderInput(f.project, original), reason);
  assert.deepEqual((await readdir(f.root)).sort(), before);
}

for (const value of values) {
  const label = value === long ? 'panel fingerprint' : value;
  test('publication: generated wording, counts and identifiers allow old and fresh workflows for ' + label, async t => {
    const f = await fixture(t);
    await f.source(initial, query(value));
    const old = await f.draw('old');
    const fresh = await f.draw('fresh', { fresh: true });
    const oldHtml = await readFile(old, 'utf8');
    const collision = value === 'a' ? 'Select a card' : value === '1' ? '0 OF 1 CHECKED' : 'data-fingerprint="' + value + '"';
    assert.ok(oldHtml.includes(collision), 'fixture must contain the generated collision');
    await f.source('renderNext();', query(value));
    for (const [name, input] of [['old', old], ['fresh', fresh]]) {
      assert.match(await checkDiagram(f.project, input), /changed/iu);
      const marked = f.file(name + '-marked');
      await markDiagram(f.project, input, marked);
      const packet = JSON.parse(await changedReaderInput(f.project, marked));
      assert.equal(packet.length, 1);
      assert.deepEqual(packet[0].lines, ['renderNext();']);
      const applied = f.file(name + '-applied');
      await markDiagram(f.project, marked, applied, packet.map(({ card, fingerprint }) => ({ card, fingerprint })));
      for (const output of [marked, applied]) {
        for (const { filename } of diagramLooks(output)) {
          const html = await readFile(path.join(f.root, filename), 'utf8');
          assert.ok(html.includes('<code>renderNext();</code>'));
        }
      }
    }
  });

  for (const [role, prepare] of Object.entries(roles)) {
    test('publication: ' + label + ' in ' + role + ' refuses all three sharing commands', async t => {
      const options = prepare(value);
      const f = await fixture(t, options.first);
      const old = await f.draw('old', options);
      await f.source(options.first ?? initial, query(options.rotated ? 'NewWillow84' : value));
      await assertRefuses(f, old);
    });
  }
}

// The broader pre-query check still covers values from actual credential assignments, even when
// the same value is also learned from a URL and happens to coincide with tool-authored words.
test('publication: a value learned from both an ordinary secret declaration and a URL retains the older guard', async t => {
  const f = await fixture(t);
  const old = await f.draw('old');
  await f.source(initial, "const PASSWORD = 'a';", query('a'));
  await assert.rejects(markDiagram(f.project, old, f.file('not-shared')), error => error.message === refusal);
});

test('publication: only a project-defined board endpoint makes its matching number private in the comparison record', async t => {
  const f = await fixture(t);
  const withEndpoint = ref => ({ alter: inRecord(record => {
    record.connections = [{ ...arrow, ends: [ref, 'backend.1'] }];
  }) });
  const generated = await f.draw('generated', withEndpoint('frontend.1'));
  const supplied = await f.draw('supplied', withEndpoint('board.1'));
  const html = await readFile(supplied, 'utf8');
  assert.ok(!html.split('<template id="source-comparison">')[0].includes('board.1'));
  assert.ok(html.includes('"ends":["board.1","backend.1"]'));
  await f.source('renderNext();', query('1'));
  const marked = f.file('marked');
  await markDiagram(f.project, generated, marked);
  const packet = JSON.parse(await changedReaderInput(f.project, marked));
  assert.deepEqual(packet.map(box => box.lines), [['renderNext();']]);
  await markDiagram(f.project, marked, f.file('applied'), packet.map(({ card, fingerprint }) => ({ card, fingerprint })));
  await assertRefuses(f, supplied);
});

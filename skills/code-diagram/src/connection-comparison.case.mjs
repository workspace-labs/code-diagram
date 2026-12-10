import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { assertDrawingIntact, sealDrawing } from './drawing-integrity.mjs';
import { compareConnections, connectionLines } from './connection-comparison.mjs';
import { indexSource } from './source-ranges.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const proof = { file: 'drawing.txt', startLine: 1, endLine: 1 };
const bridge = { file: 'bridge.js', startLine: 2, endLine: 2 };
const names = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];

function list(linkProof) {
  return {
    project: 'Drawing',
    overview: { cards: names.map(title => ({ title, description: 'Part.', status: 'found', ...proof })) },
    pages: {
      frontend: { screens: [{ id: 's1', title: 'Picker', description: 'One picker.', proof }], arrows: [], shared: [], pages: [] },
      backend: { nodes: [{ id: 'read', kind: 'step', title: 'Read', proof }, { id: 'end', kind: 'end', title: 'Return shade', proof }],
        paths: [{ name: 'Look up', steps: ['read'], ends: ['end'] }] },
      api: [{ proof, caller: { title: 'Reader' }, door: { title: 'GET /shade', description: 'Looks up a shade.' }, noCheck: { title: 'Open' }, returns: { title: 'Reply' } }],
      database: { sheets: [{ id: 'a', name: 'Shades', proof, columns: [{ name: 'number', meaning: 'Shade number.' }] }], links: [] },
      keys: [{ proof, key: { title: 'SHADE_KEY' }, location: { title: 'Settings' }, uses: { title: 'Read shade' } }],
      endToEnd: { paths: [{ name: 'Pick and read', boxes: ['frontend.1', 'backend.1'] }], links: [{ from: 'frontend.1', to: 'backend.1', proof: linkProof }] },
    },
  };
}

async function fixture(t, linkProof = bridge) {
  const root = await mkdtemp(path.join(tmpdir(), 'connection-comparison-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  await writeFile(path.join(project, 'drawing.txt'), 'select a shade\n');
  await writeFile(path.join(project, 'bridge.js'), 'onPick(() => {\n  readShade();\n});\n');
  const input = path.join(root, 'drawing.html');
  const model = await readDiagram(project, list(linkProof));
  for (const look of diagramLooks(input)) {
    await writeFile(path.join(root, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
  }
  const record = async (file = input) => JSON.parse((await readFile(file, 'utf8')).match(/<template id="source-comparison">([^<]+)<\/template>/u)[1]
    .replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
  return { root, project, input, record };
}

test('F07: an arrow with separate source opens a panel; a shared citation is already inspectable', async t => {
  const separate = await fixture(t);
  const shared = await fixture(t, proof);
  for (const f of [separate, shared]) {
    const output = path.join(f.root, 'inspected.html');
    await markDiagram(f.project, f.input, output);
    for (const name of [f.input, output]) {
      for (const { filename } of diagramLooks(name)) {
        const html = await readFile(path.join(f.root, filename), 'utf8');
        const panel = html.match(/<aside class="panel arrow-evidence"[\s\S]*?<\/aside>/u)?.[0];
        if (f === separate) {
          assert.ok(html.includes('href="#arrow-lines"'), 'open the separate proof');
          assert.ok(panel?.includes('href="#arrow-lines-link"'), 'return to the link');
          assert.match(panel, /Picker → Read[\s\S]+bridge\.js[\s\S]+>2<\/span><code>  readShade\(\);/u);
        } else {
          assert.equal(panel, undefined);
          assert.match(html, /<span class="line-number">1<\/span><code>select a shade<\/code>/u);
        }
      }
    }
  }
});

test('F03: a changed line behind an arrow with its own citation is named, never called a match', async t => {
  const f = await fixture(t);
  // The lines around the arrow are saved as a fingerprint, never as words (R2-03).
  assert.deepEqual((await f.record()).connections, [{ ends: ['frontend.1', 'backend.1'], from: 'Picker', to: 'Read',
    file: 'bridge.js', startLine: 2, lines: ['  readShade();'],
    around: createHash('sha256').update(JSON.stringify(['onPick(() => {', '});'])).digest('hex'), repeated: false }]);
  assert.doesNotMatch(await readFile(f.input, 'utf8'), /onPick/u);
  assert.equal(await checkDiagram(f.project, f.input), 'This diagram still matches the code.');
  await writeFile(path.join(f.project, 'bridge.js'), 'onPick(() => {\n  stayHere();\n});\n');
  const expected = ['1 arrow on End to end has changed since this diagram was drawn.',
    '1. End to end — Picker → Read — bridge.js, line 2.',
    'An arrow on End to end may no longer be true. Ask your agent: draw the diagram again.'].join('\n');
  assert.equal(await checkDiagram(f.project, f.input), expected);
  const marked = path.join(f.root, 'marked.html');
  assert.equal((await markDiagram(f.project, f.input, marked)).split('\n').slice(0, 3).join('\n'), expected);
  for (const look of diagramLooks(marked)) {
    const html = await readFile(path.join(f.root, look.filename), 'utf8');
    assertDrawingIntact(html);
    assert.match(html, /<p class="changed-arrows">1 arrow on End to end has changed since this diagram was drawn\.<br>1\. End to end — Picker → Read — bridge\.js, line 2\.<\/p>/u);
    assert.match(html, /<h2>What to do now<\/h2><p>An arrow on End to end may no longer be true\./u);
  }
  assert.equal(await checkDiagram(f.project, marked), expected);
  assert.deepEqual(JSON.parse(await changedReaderInput(f.project, marked)), []);
  await writeFile(path.join(f.project, 'bridge.js'), 'onPick(() => {\n  readShade();\n});\n');
  assert.equal(await checkDiagram(f.project, marked), 'This diagram still matches the code.');
});

test('F03: an arrow whose file is gone is reported, and moved lines stay quiet', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.project, 'bridge.js'), '// moved down\nonPick(() => {\n  readShade();\n});\n');
  assert.equal(await checkDiagram(f.project, f.input), 'This diagram still matches the code.');
  await unlink(path.join(f.project, 'bridge.js'));
  assert.match(await checkDiagram(f.project, f.input), /^File moved or gone for 1 arrow on End to end\.\n1\. End to end — Picker → Read — bridge\.js, saved at line 2\./u);
});

test('F09: an arrow whose existing file is shorter names its saved range and requires a redraw', async t => {
  const f = await fixture(t, { ...bridge, startLine: 1, endLine: 3 });
  await writeFile(path.join(f.project, 'bridge.js'), 'pickAndRead();\n');
  const report = await checkDiagram(f.project, f.input);
  assert.match(report, /1 arrow on End to end has changed/u);
  assert.match(report, /saved at lines 1–3\. The file no longer holds the full cited passage/u);
  assert.doesNotMatch(report, /File moved or gone/u);
});

test('EX15-01: an arrow and the boxes citing the same public lines are each named in every look', async t => {
  const f = await fixture(t, proof);
  assert.equal(await checkDiagram(f.project, f.input), 'This diagram still matches the code.');
  await writeFile(path.join(f.project, proof.file), 'select a different shade\n');
  const message = await checkDiagram(f.project, f.input);
  const arrow = 'End to end — Picker → Read — drawing.txt, line 1.';
  assert.ok(message.includes(arrow), 'the changed arrow is named alongside the boxes');
  assert.match(message, /Frontend — Picker — drawing\.txt, line 1\./u);
  assert.match(message, /1 arrow on End to end has changed/u);
  assert.equal((await f.record()).connections.length, 1);
  const output = path.join(f.root, 'shared.html');
  assert.ok((await markDiagram(f.project, f.input, output)).startsWith(message + '\n'));
  for (const { filename } of diagramLooks(output)) {
    const file = path.join(f.root, filename);
    const html = await readFile(file, 'utf8');
    assert.equal(await checkDiagram(f.project, file), message);
    assert.ok(html.match(/<p class="changed-arrows">[\s\S]*?<\/p>/u)?.[0].includes(arrow));
    assert.match(html, /An arrow on End to end may no longer be true\. Ask your agent: draw the diagram again\./u);
    assert.match(html, /CHANGED SINCE THE DRAWING/u);
  }
});

async function omitSavedArrows(f) {
  for (const look of diagramLooks(f.input)) {
    const file = path.join(f.root, look.filename);
    const html = await readFile(file, 'utf8');
    const older = html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
      const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
      delete record.connections;
      return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
    });
    await writeFile(file, sealDrawing(older));
  }
}

test('F03: a diagram from before 0.5.0 says which arrows it could not compare', async t => {
  const f = await fixture(t);
  await omitSavedArrows(f);
  assert.equal(await checkDiagram(f.project, f.input), [
    '1 arrow on End to end cites lines that this older diagram did not save, so they were not compared.',
    'To compare those arrows, ask your agent: draw the diagram again.'].join('\n'));
});

test('EX15-01: an older drawing checks the shared boxes and reports the omitted arrow once', async t => {
  const f = await fixture(t, proof);
  await omitSavedArrows(f);
  await writeFile(path.join(f.project, proof.file), 'select a different shade\n');
  const message = await checkDiagram(f.project, f.input);
  assert.match(message, /Frontend — Picker — drawing\.txt, line 1\./u);
  assert.match(message, /1 arrow on End to end cites lines that this older diagram did not save/u);
  assert.match(message, /To compare those arrows, ask your agent: draw the diagram again/u);
  assert.doesNotMatch(message, /1 arrow on End to end has changed/u);
});

test('F03: the same line standing in another function does not clear a changed arrow', async t => {
  const twoFunctions = call => ['function placeOrder() {', '  ' + call, '}', 'function repeatOrder() {', '  readShade();', '}', ''].join('\n');
  const second = await fixture(t);
  await writeFile(path.join(second.project, 'bridge.js'), twoFunctions('readShade();'));
  // Draw where line 2 of a two-function file is the arrow's own citation.
  const input = path.join(second.root, 'two.html');
  const model = await readDiagram(second.project, list(bridge));
  for (const look of diagramLooks(input)) {
    await writeFile(path.join(second.root, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
  }
  await writeFile(path.join(second.project, 'bridge.js'), twoFunctions('stayHere();'));
  assert.equal((await checkDiagram(second.project, input)).split('\n').slice(0, 2).join('\n'),
    '1 arrow on End to end has changed since this diagram was drawn.\n1. End to end — Picker → Read — bridge.js, line 2.');
  // The line stood twice when drawn, so even the same file pushed down cannot prove a move.
  await writeFile(path.join(second.project, 'bridge.js'), '// header\n// notes\n' + twoFunctions('readShade();'));
  assert.match(await checkDiagram(second.project, input), /^1 arrow on End to end has changed/u);
  // A line that stood once moves with the lines around it, and stays quiet.
  await writeFile(path.join(second.project, 'bridge.js'), '// header\n// notes\nonPick(() => {\n  readShade();\n});\n');
  assert.equal(await checkDiagram(second.project, second.input), 'This diagram still matches the code.');
});

test('R2: an arrow whose line was copied, with the same neighbours, into another function before drawing is never cleared by that copy', async t => {
  const block = call => ['  prepare();', '  ' + call, '  finish();'];
  const file = call => ['function placeOrder() {', ...block(call), '}', 'function repeatOrder() {', ...block('goToOrders();'), '}', ''].join('\n');
  const f = await fixture(t, { file: 'bridge.js', startLine: 3, endLine: 3 });
  await writeFile(path.join(f.project, 'bridge.js'), file('goToOrders();'));
  const input = path.join(f.root, 'copy.html');
  const model = await readDiagram(f.project, list({ file: 'bridge.js', startLine: 3, endLine: 3 }));
  for (const look of diagramLooks(input)) {
    await writeFile(path.join(f.root, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
  }
  assert.equal((await f.record(input)).connections[0].repeated, true);
  await writeFile(path.join(f.project, 'bridge.js'), file('stayHere();'));
  assert.equal((await checkDiagram(f.project, input)).split('\n').slice(0, 2).join('\n'),
    '1 arrow on End to end has changed since this diagram was drawn.\n1. End to end — Picker → Read — bridge.js, line 3.');
});

function boardList(titles) {
  const evidence = [];
  const cite = words => {
    evidence.push('evidence: ' + words);
    return { file: 'board.txt', startLine: evidence.length, endLine: evidence.length };
  };
  const cards = [];
  const card = (id, title, lines = ['A box.']) => {
    cards.push({ id: 'board.' + id, title, lines, proof: cite(id) });
    return 'board.' + id;
  };
  const person = card('artist', 'Artist');
  const screen = card('picker', 'Shade picker');
  const tools = titles.map((title, i) => card('tool' + i, title));
  const backend = { nodes: [{ id: 'gate', kind: 'question', title: 'Shade ready?', proof: cite('gate'), no: { title: 'No shade', proof: cite('stop') } },
    { id: 'end', kind: 'end', title: 'Saved shade', proof: cite('end') }], paths: [{ name: 'Pick', steps: ['gate'], ends: ['end'] }] };
  const board = { cards, people: [person], screen: { columns: [{ heading: 'Screen', items: [screen] }] },
    stages: [{ heading: 'Choose', boxes: tools }, { heading: 'Check', boxes: ['backend.1'] }, { heading: 'Save', boxes: ['backend.2'] }],
    side: [], written: [], data: [], numbers: [], saved: ['backend.2'],
    entries: [{ from: person, to: screen, proof: cite('entry') }], starts: [{ from: screen, to: tools[0], proof: cite('start') }],
    membership: [person, screen].map(ref => ({ ref, paths: [1] })) };
  const overview = { cards: names.map(title => title === 'Backend'
    ? { title, status: 'found', description: 'Pick a shade.', ...cite('backend') } : { title, status: 'missing' }) };
  const paths = tools.map((id, i) => ({ name: 'Path ' + (i + 1), boxes: [id, 'backend.1', 'backend.2'] }));
  const links = tools.map((from, i) => ({ from, to: 'backend.1', proof: cite('link' + i) }));
  return { list: { project: 'Palette', overview, pages: { backend, endToEnd: { paths, links, board } } }, evidence };
}

async function drawBoard(t, titles) {
  const root = await mkdtemp(path.join(tmpdir(), 'connection-board-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const { list: cards, evidence } = boardList(titles);
  await writeFile(path.join(project, 'board.txt'), evidence.join('\n') + '\n');
  const input = path.join(root, 'board.html');
  const model = await readDiagram(project, cards);
  for (const look of diagramLooks(input)) {
    await writeFile(path.join(root, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
  }
  const changeArrows = () => writeFile(path.join(project, 'board.txt'),
    evidence.map(line => /: (?:entry|start|link\d)$/u.test(line) ? line + ' changed' : line).join('\n') + '\n');
  return { root, project, input, changeArrows };
}

test('F03: board entries, Screen starts and links are each saved and named once', async t => {
  const b = await drawBoard(t, ['Pencil', 'Brush', 'Roller']);
  const record = JSON.parse((await readFile(b.input, 'utf8')).match(/<template id="source-comparison">([^<]+)<\/template>/u)[1]
    .replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
  assert.deepEqual(record.connections.map(arrow => arrow.ends.join(' → ')).sort(), [
    'board.artist → board.picker', 'board.picker → board.tool0',
    'board.tool0 → backend.1', 'board.tool1 → backend.1', 'board.tool2 → backend.1'].sort());
  assert.equal(await checkDiagram(b.project, b.input), 'This diagram still matches the code.');
  await b.changeArrows();
  const message = await checkDiagram(b.project, b.input);
  assert.match(message, /^5 arrows on End to end have changed since this diagram was drawn\./u);
  for (const pair of ['Artist → Shade picker', 'Shade picker → Pencil', 'Pencil → Shade ready?', 'Brush → Shade ready?', 'Roller → Shade ready?']) {
    assert.ok(message.includes('End to end — ' + pair + ' — board.txt'), pair);
  }
});

test('F03: arrows with the same titles are told apart, and an older diagram counts each arrow once', async t => {
  const b = await drawBoard(t, ['Tool', 'Tool', 'Tool']);
  await b.changeArrows();
  const message = await checkDiagram(b.project, b.input);
  assert.match(message, /^5 arrows on End to end have changed/u);
  for (const i of [0, 1, 2]) assert.ok(message.includes('Tool → Shade ready? (board.tool' + i + ' → backend.1) — board.txt'), 'tool ' + i);
  for (const look of diagramLooks(b.input)) {
    const file = path.join(b.root, look.filename);
    const html = await readFile(file, 'utf8');
    await writeFile(file, sealDrawing(html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
      const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
      delete record.connections;
      return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
    })));
  }
  assert.match(await checkDiagram(b.project, b.input), /^5 arrows on End to end cite lines that this older diagram did not save/mu);
});

test('R1-01: applying no agreements refuses a marked set whose arrow warning is out of date', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.project, 'drawing.txt'), 'select a shade now\n');
  const marked = path.join(f.root, 'marked.html');
  await markDiagram(f.project, f.input, marked);
  const stale = { message: /^The project changed again\./u };
  await writeFile(path.join(f.project, 'bridge.js'), 'onPick(() => {\n  stayHere();\n});\n');
  await assert.rejects(markDiagram(f.project, marked, path.join(f.root, 'out1.html'), []), stale);
  const markedAgain = path.join(f.root, 'marked-again.html');
  await markDiagram(f.project, f.input, markedAgain);
  await writeFile(path.join(f.project, 'bridge.js'), 'onPick(() => {\n  readShade();\n});\n');
  await assert.rejects(markDiagram(f.project, markedAgain, path.join(f.root, 'out2.html'), []), stale);
  const current = path.join(f.root, 'current.html');
  await markDiagram(f.project, f.input, current);
  assert.match(await markDiagram(f.project, current, path.join(f.root, 'out3.html'), []), /^0 boxes returned to CHECKED\./u);
});


test('R1-01 round 3: a Light Clean file from an earlier mark beside three current looks is refused, with or without agreements', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.project, 'drawing.txt'), 'select a shade now\n');
  const earlier = path.join(f.root, 'earlier');
  const current = path.join(f.root, 'current');
  await mkdir(earlier);
  await mkdir(current);
  await markDiagram(f.project, f.input, path.join(earlier, 'marked.html'));
  // The arrow changes too: the current mark warns about it, the earlier one did not.
  await writeFile(path.join(f.project, 'bridge.js'), 'onPick(() => {\n  stayHere();\n});\n');
  const marked = path.join(current, 'marked.html');
  await markDiagram(f.project, f.input, marked);
  const [box] = JSON.parse(await changedReaderInput(f.project, marked));
  const light = diagramLooks(marked)[1].filename;
  await writeFile(path.join(current, light), await readFile(path.join(earlier, light), 'utf8'));
  const stale = { message: /^The project changed again\./u };
  await assert.rejects(markDiagram(f.project, marked, path.join(current, 'empty.html'), []), stale);
  await assert.rejects(markDiagram(f.project, marked, path.join(current, 'one.html'), [{ card: box.card, fingerprint: box.fingerprint }]), stale);
  await assert.rejects(checkDiagram(f.project, marked), { message: /is not the same drawing/u });
});

test('F03 round 3: an arrow whose hidden value changed shape is never cleared by the same visible text', () => {
  const lines = ['const token = "[hidden]";'];
  const around = createHash('sha256').update(JSON.stringify([null, null])).digest('hex');
  const arrow = { number: -1, from: 'Shop', to: 'Read', ends: ['frontend.1', 'backend.1'], file: 'a.js', startLine: 1, was: lines, around, repeated: false };
  const sources = new Map([['a.js', indexSource(lines)]]);
  const masks = { hiddenChange: () => true };
  const result = compareConnections([arrow], sources, masks, text => text);
  assert.equal(result.changed.length, 1);
  assert.deepEqual(result.changed[0].lineNumbers, [1]);
  assert.equal(compareConnections([arrow], sources, { hiddenChange: () => false }, text => text).unverified.length, 1);
  const same = compareConnections([arrow], sources, { hiddenChange: () => false }, text => text, () => 'same');
  assert.equal(same.changed.length + same.unverified.length, 0);
});

test('F03 round 3: one changed arrow of two with the same titles is named by its ends', () => {
  const twin = (from, line) => ({ from: 'Counter', to: 'Tea join', ends: [from, 'board.join'], file: 'bridge.js', startLine: line, endLine: line, lineNumbers: [line] });
  const all = [{ from: 'Counter', to: 'Tea join' }, { from: 'Counter', to: 'Tea join' }];
  assert.equal(connectionLines({ changed: [twin('board.one', 2)], lost: [], unsaved: 0, all })[1],
    '1. End to end — Counter → Tea join (board.one → board.join) — bridge.js, line 2.');
});

test('F03 round 4: an arrow whose hidden line is gone is never cleared by a different line that looks the same once hidden', () => {
  const was = ['  const token = "[hidden]";'];
  const around = createHash('sha256').update(JSON.stringify(['function a() {', '}'])).digest('hex');
  const arrow = { number: -1, from: 'Shop', to: 'Read', ends: ['frontend.1', 'backend.1'], file: 'a.js', startLine: 2, was, around, repeated: false, letters: 'f'.repeat(64) };
  // The cited line was replaced; another function holds a line with the same hidden form and the same neighbours.
  const lines = ['function a() {', '  stay();', '}', 'function a() {', '  const token = "[hidden]";', '}'];
  const sources = new Map([['a.js', indexSource(lines)]]);
  const result = compareConnections([arrow], sources, { hiddenChange: () => false }, text => text, () => 'different');
  assert.equal(result.changed.length, 1);
  assert.deepEqual(result.changed[0].lineNumbers, [2]);
  // In its own folder the real letters prove a genuine move.
  assert.equal(compareConnections([arrow], sources, { hiddenChange: () => false }, text => text, () => 'same').changed.length, 0);
});

async function hiddenSelector(t, shared) {
  const f = await fixture(t);
  const input = path.join(f.root, 'arrow.html');
  const order = path.join(f.project, 'bridge.js');
  const rows = ['function placeOrder() {', '  const drinkPassword = "teacups";', '  serve(drinkPassword);', '}'];
  await writeFile(order, rows.join('\n'));
  const cards = list(bridge);
  // The arrow and an ordinary box can independently read the same hidden line.
  if (shared) cards.pages.frontend.screens[0].proof = bridge;
  const model = await readDiagram(f.project, cards);
  for (const look of diagramLooks(input)) {
    await writeFile(path.join(f.root, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
  }
  assert.equal(await checkDiagram(f.project, input), 'This diagram still matches the code.');
  const copy = path.join(f.root, 'copy');
  await cp(f.project, copy, { recursive: true });
  await writeFile(order, ['// shifted', ...rows].join('\n'));
  const moved = await checkDiagram(f.project, input);
  if (shared) assert.match(moved, /Only the line numbers moved/u);
  else assert.equal(moved, 'This diagram still matches the code.');
  await writeFile(order, rows.join('\n').replace('teacups', 'kettles'));
  const warning = /End to end — Picker → Read — bridge\.js, line 2/u;
  const marked = path.join(f.root, 'swapped.html');
  assert.match(await checkDiagram(f.project, input), warning);
  assert.match(await markDiagram(f.project, input, marked), warning);
  for (const look of diagramLooks(marked)) {
    const html = await readFile(path.join(f.root, look.filename), 'utf8');
    assert.match(html, warning);
    assert.match(html, /draw the diagram again/u);
    assert.doesNotMatch(html, /teacups|kettles/u);
  }
  const reader = JSON.parse(await changedReaderInput(f.project, marked));
  assert.deepEqual(reader.map(box => [box.title, box.lines]), shared ? [['Picker', ['  const drinkPassword = "[hidden]";']]] : []);
  const unavailable = /1 arrow has hidden letters that could not be compared in this folder/u;
  const copied = path.join(f.root, 'copied.html');
  assert.match(await markDiagram(copy, input, copied), unavailable);
  for (const look of diagramLooks(copied)) assert.match(await readFile(path.join(f.root, look.filename), 'utf8'), unavailable);
}

test('F03 round 5: hidden selector at a saved arrow line', t => hiddenSelector(t, false));
test('F03 round 5: hidden selector at a saved arrow line also cited by a box', t => hiddenSelector(t, true));

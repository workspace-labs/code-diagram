import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { sealDrawing } from './drawing-integrity.mjs';
import { diagramLooks } from './look-files.mjs';
import { blockEnd } from './function-end.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const missing = title => ({ title, status: 'missing' });

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

function ok(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function deeperList(file, endLine) {
  const proof = { file, startLine: 1, endLine: 1 };
  return {
    project: 'Tea heading',
    overview: { cards: [{ title: 'Frontend', status: 'found', description: 'Shows the shop.', ...proof },
      missing('Backend'), missing('API'), missing('Database'), missing('Keys and secrets')] },
    pages: { frontend: { screens: [{ id: 'shop', title: 'Shop', description: 'Shows the shop.', proof }], arrows: [], shared: [], pages: [] },
      deeper: { frontend: [{ file, functions: [{ name: 'openShop', description: 'Returns the shop heading.', startLine: 1, endLine }] }] } },
  };
}

// The function ends at the first blank line, or at the end of the file.
const functionLength = lines => lines.includes('') ? lines.indexOf('') : lines.length;

async function project(t, file, lines, list = deeperList(file, functionLength(lines))) {
  const root = await mkdtemp(path.join(tmpdir(), 'function-end-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'project');
  await mkdir(folder);
  await writeFile(path.join(folder, file), lines.join('\n') + '\n');
  await writeFile(path.join(root, 'list.json'), JSON.stringify(list));
  const drawing = path.join(root, 'first.html');
  ok(folder, path.join(root, 'list.json'), drawing);
  return {
    root, drawing, write: rows => writeFile(path.join(folder, file), rows.join('\n') + '\n'),
    check: (input = drawing) => ok('--check', folder, input),
    mark: name => {
      const output = path.join(root, name + '.html');
      return { message: ok('--mark', folder, drawing, output), changed: JSON.parse(ok('--changed', folder, output)), output };
    },
    folder,
  };
}

const growth = /(?:This function|so it) may have grown or shrunk\./u;

test('F01: the indentation finds where JavaScript and Python functions end', () => {
  assert.equal(blockEnd(['function a() {', '  if (x) {', '    y();', '  }', '  return 1;', '}', 'next();'], 0), 5);
  assert.equal(blockEnd(['def a():', '    x = 1', '', '    return x', '', 'def b():'], 0), 3);
  assert.equal(blockEnd(['function a() { return 1; }', 'next();'], 0), 0);
  assert.equal(blockEnd(['function a() {', '// unindented', '}'], 0), 0);
});

test('F01: a JavaScript function that grows behind an unindented inner block is never renewed from its old lines', async t => {
  const old = ['function openShop() {', ...Array.from({ length: 13 }, (_, i) => '// prepare ' + (i + 2)), '}'];
  const p = await project(t, 'view.js', old);
  await p.write(['function openShop() {', ...Array.from({ length: 11 }, (_, i) => '// prepare ' + (i + 2)),
    'if (cups) {', '  showMenu();', '}', 'return 0;', '}']);
  const { message, changed } = p.mark('grown');
  assert.match(message, growth);
  assert.deepEqual(changed, []);
});

test('F01: a Python function that gains a line after its unchanged body is reported, not called a match', async t => {
  const p = await project(t, 'view.py', ['def openShop():', "    label = 'Tea'", '    print(label)', '', 'def other():', '    pass']);
  assert.equal(p.check(), 'This diagram still matches the code.');
  await p.write(['def openShop():', "    label = 'Tea'", '    print(label)', '    return label', '', 'def other():', '    pass']);
  const { message, changed } = p.mark('appended');
  // Only the lines after it changed: no line is named and no old words are invented (R3-01).
  assert.match(message, /^1 box has changed since this diagram was drawn\.\n1\. Frontend · deeper — openShop — view\.py\. The lines after this function changed, so it may have grown or shrunk\./u);
  assert.deepEqual(changed, []);
});

test('F01: a Python function edited inside and lengthened at its end stays CHANGED', async t => {
  const p = await project(t, 'view.py', ['def openShop():', "    label = 'Tea'", '    print(label)']);
  await p.write(['def openShop():', "    label = 'Green tea'", '    print(label)', '    return 0']);
  const { message, changed } = p.mark('renewed');
  assert.match(message, growth);
  assert.deepEqual(changed, []);
});

test('F01 round 3: an edit inside a function, its last line included, is drawn again and never renewed', async t => {
  for (const [file, before, after] of [
    ['view.js', ['function openShop() {', '  const label = "Tea";', '  return label;', '}', '', 'next();'],
      ['function openShop() {', '  const label = "Green tea";', '  return label;', '}', '', 'next();']],
    ['view.py', ['def openShop():', "    label = 'Tea'", '    return label', '', 'def other():', '    pass'],
      ['def openShop():', "    label = 'Tea'", '    return label.strip()', '', 'def other():', '    pass']],
  ]) {
    const p = await project(t, file, before);
    await p.write(after);
    const { message, changed, output } = p.mark('edited');
    assert.match(message, growth, file);
    assert.deepEqual(changed, [], file);
    // An agreement written from the old lines is refused.
    const fingerprint = [...(await readFile(output, 'utf8')).matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"[^>]*>([\s\S]*?)<\/aside>/gu)]
      .find(match => match[3].includes('>openShop</h2>'));
    await writeFile(path.join(p.root, 'agree.json'), JSON.stringify({ agreed: [{ card: Number(fingerprint[1]), fingerprint: fingerprint[2] }] }));
    const refused = run('--apply', p.folder, output, path.join(p.root, 'agree.json'), path.join(p.root, 'accepted.html'));
    assert.equal(refused.status, 1, file);
    assert.match(refused.stderr, /whole function that may have grown or shrunk/u, file);
  }
});

test('F01 round 3: a function that grows behind a comment at column zero is caught, Python and JavaScript', async t => {
  const end = ['', 'def other():', '    return 0'];
  const base = ['def openShop():', '    amount = 1', '# shared menu comment', ...end];
  const p = await project(t, 'view.py', base, deeperList('view.py', 2));
  assert.equal(p.check(), 'This diagram still matches the code.');
  await p.write([...base.slice(0, 3), '    return amount', ...end]);
  assert.match(p.check(), growth);
  assert.deepEqual(p.mark('grown').changed, []);
  const js = ['function openShop() {', '  return 1;', '}', '// note', '', 'next();'];
  const q = await project(t, 'view.js', js, deeperList('view.js', 3));
  await q.write([...js.slice(0, 4), '  stray();', ...js.slice(4)]);
  assert.match(q.check(), growth);
});

test('F01 round 3: a multi-line signature, a decorated function and tab indentation grow behind a blank line and are caught', async t => {
  const end = ['', 'def other():', '    return 0'];
  const signature = ['def openShop(', '    cups,', '):', '    total = cups'];
  const decorated = ['@staticmethod', 'def openShop():', '    amount = 1'];
  const tabs = ['def openShop():', '\tif True:', '\t\tvalue = 1', '\treturn value'];
  for (const [rows, added] of [[signature, '    return total'], [decorated, '    return amount'], [tabs, '\treturn value + 1']]) {
    const p = await project(t, 'view.py', [...rows, ...end], deeperList('view.py', rows.length));
    assert.equal(p.check(), 'This diagram still matches the code.', rows[0]);
    await p.write([...rows, '', added, ...end]);
    assert.match(p.check(), growth, rows[0]);
  }
});

test('F01 round 3: the lines after a function are saved as a fingerprint, never as words', async t => {
  const p = await project(t, 'view.py', ['def openShop():', '    amount = 1', '# a private remark', '', 'def other():', '    return 0'], deeperList('view.py', 2));
  for (const look of diagramLooks(p.drawing)) {
    const html = await readFile(path.join(p.root, look.filename), 'utf8');
    assert.doesNotMatch(html, /a private remark/u);
    assert.doesNotMatch(html, /def other/u);
  }
});

test('R1-04: an ordinary part named like a deeper page is checked again as an ordinary box', async t => {
  const list = { project: 'Tea', part: { name: 'Stock · deeper', cards: [{ title: 'Stock', description: 'Counts cups.', file: 'stock.js', startLine: 1, endLine: 1 }] } };
  const p = await project(t, 'stock.js', ['countCups();'], list);
  await p.write(['countCupsLeft();']);
  const { message, changed } = p.mark('ordinary');
  assert.doesNotMatch(message, growth);
  assert.equal(changed.length, 1);
});

test('F01: an older diagram says which unindented functions it cannot check for added lines', async t => {
  const p = await project(t, 'view.js', ['function openShop() {', 'return 1;', '}', '', 'next();']);
  for (const look of diagramLooks(p.drawing)) {
    const file = path.join(p.root, look.filename);
    const html = await readFile(file, 'utf8');
    await writeFile(file, sealDrawing(html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
      const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
      delete record.functions;
      return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
    })));
  }
  assert.equal(p.check(), ['1 function on a deeper page could not be checked for lines added after its end, because this older diagram did not save where it ends.',
    '1. Frontend · deeper — openShop — view.js.',
    'To check that function, ask your agent: draw its deeper page again.'].join('\n'));
});

async function withoutSavedEnds(p) {
  for (const look of diagramLooks(p.drawing)) {
    const file = path.join(p.root, look.filename);
    const html = await readFile(file, 'utf8');
    await writeFile(file, sealDrawing(html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
      const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
      delete record.functions;
      return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
    })));
  }
}

test('F01: in an older diagram the indentation alone still catches a Python function that grew', async t => {
  const p = await project(t, 'view.py', ['def openShop():', "    label = 'Tea'", '    print(label)', '', 'def other():', '    pass']);
  await withoutSavedEnds(p);
  await p.write(['def openShop():', "    label = 'Tea'", '    print(label)', '    return label', '', 'def other():', '    pass']);
  assert.match(p.check(), growth);
});

test('F01: an unindented function edited in place is drawn again, never checked from its old lines', async t => {
  const p = await project(t, 'view.js', ['function openShop() {', 'return 1;', '}', '', 'next();']);
  await p.write(['function openShop() {', 'return 2;', '}', '', 'next();']);
  const { message, changed } = p.mark('unindented');
  assert.match(message, growth);
  assert.deepEqual(changed, []);
});

test('F01 round 3: in an older diagram a tab-indented function that grew is CHANGED, not just unverified', async t => {
  const tabs = ['def openShop():', '\tif True:', '\t\tvalue = 1', '\treturn value'];
  const p = await project(t, 'view.py', [...tabs, '', 'def other():', '\treturn 0'], deeperList('view.py', 4));
  await withoutSavedEnds(p);
  await p.write([...tabs, '\tvalue += 2', '', 'def other():', '\treturn 0']);
  const message = p.check();
  assert.match(message, growth);
  assert.doesNotMatch(message, /could not be checked for lines added/u);
});

test('R2-02: every marked look names the older function it cannot check for growth, and how to check it', async t => {
  const p = await project(t, 'view.py', ['def openShop():', "    label = 'Tea'", '    return label', '', 'def other():', '    pass'], deeperList('view.py', 3));
  await withoutSavedEnds(p);
  const { output } = p.mark('untouched');
  for (const look of diagramLooks(output)) {
    const html = await readFile(path.join(p.root, look.filename), 'utf8');
    const note = html.match(/<p class="unchecked-functions">([\s\S]*?)<\/p>/u);
    assert.ok(note, look.filename);
    assert.match(note[1], /1 function on a deeper page could not be checked for lines added after its end/u, look.filename);
    assert.match(note[1], />openShop<\/a>/u, look.filename);
    assert.match(html, /To check that function, ask your agent: draw its deeper page again\./u, look.filename);
  }
  // Checking the marked file again keeps the same notes and no new ones.
  assert.match(p.check(output), /^1 function on a deeper page could not be checked/u);
});

test('F01 round 4: growth behind a continuation line or a form-feed comment is caught, because every line down to the next function is guarded', async t => {
  const end = ['', 'def other():', '    return 0'];
  for (const [label, odd] of [['continuation', '\\'], ['form feed', '\f# page break']]) {
    const base = ['def openShop():', '    amount = 1', odd, ...end];
    const p = await project(t, 'view.py', base, deeperList('view.py', 2));
    assert.equal(p.check(), 'This diagram still matches the code.', label);
    await p.write([...base.slice(0, 3), '    return amount', ...end]);
    assert.match(p.check(), growth, label);
  }
});

test('R3-01 and R2-03 round 4: when only the lines after a function changed, no line is named and no words are shown', async t => {
  const js = ['function openShop() {', '  return 1;', '}', '// a quiet remark', '', 'next();'];
  const p = await project(t, 'view.js', js, deeperList('view.js', 3));
  await p.write([...js.slice(0, 3), '// a louder remark', ...js.slice(4)]);
  const { message, output } = p.mark('boundary');
  assert.match(message, /openShop — view\.js\. The lines after this function changed, so it may have grown or shrunk\./u);
  for (const look of diagramLooks(output)) {
    const html = await readFile(path.join(p.root, look.filename), 'utf8');
    assert.doesNotMatch(html, /remark/u, look.filename);
    assert.doesNotMatch(html, /It read an empty line/u, look.filename);
    assert.match(html, /<p class="change-note">The lines after this function changed/u, look.filename);
  }
});

test('F01 round 4: a hidden value in a function swapped for one of the same shape is seen in its own folder, and named as unchecked in another', async t => {
  const fn = value => ['def openShop():', '    apiKey = "' + value + '"', '    return apiKey', '', 'def other():', '    return 0'];
  const p = await project(t, 'view.py', fn('ExampleOnlyOldCopper'), deeperList('view.py', 3));
  assert.equal(p.check(), 'This diagram still matches the code.');
  for (const look of diagramLooks(p.drawing)) assert.doesNotMatch(await readFile(path.join(p.root, look.filename), 'utf8'), /OldCopper/u);
  await p.write(fn('ExampleOnlyNewPurple'));
  const message = p.check();
  assert.match(message, /openShop — view\.py\. A hidden value in this function changed\. Its letters are not shown\./u);
  // The same unchanged project in another folder cannot compare the letters.
  await p.write(fn('ExampleOnlyOldCopper'));
  const moved = path.join(p.root, 'moved-project');
  await rename(p.folder, moved);
  assert.match(ok('--check', moved, p.drawing), /^1 function with hidden letters could not be compared letter by letter, because the project is not in the folder where the diagram was drawn\./u);
});

test('F01 round 5: a decorator added above a function requires a redraw even across blank or comment lines', async t => {
  const list = deeperList('view.py', 5);
  list.pages.deeper.frontend[0].functions[0].startLine = 4;
  const prefix = ['def double(fn):', '    return lambda: 2 * fn()', ''];
  const body = ['def openShop():', '    return 5'];
  const p = await project(t, 'view.py', [...prefix, ...body], list);
  assert.equal(p.check(), 'This diagram still matches the code.');
  await p.write([...prefix, '@double', '# applies to the following function', '', ...body]);
  const { message, output, changed } = p.mark('decorated');
  assert.match(message, /openShop — view\.py\. The lines before this function changed/u);
  assert.deepEqual(changed, []);
  for (const look of diagramLooks(output)) {
    const html = await readFile(path.join(p.root, look.filename), 'utf8');
    assert.match(html, /<h3>What changed<\/h3><p class="change-note">The lines before this function changed/u);
    assert.doesNotMatch(html, /@double|applies to the following/u);
  }
});

test('F01 round 5: hidden letters in the gap guard both functions and can only be compared in the drawing folder', async t => {
  const rows = ['def openShop():', '    return 5', 'drinkPassword = "teacups"', '', 'def after():', '    return 2'];
  const list = deeperList('view.py', 2);
  list.pages.deeper.frontend[0].functions.push({ name: 'after', description: 'Closes the shop.', startLine: 5, endLine: 6 });
  const p = await project(t, 'view.py', rows, list);
  assert.equal(p.check(), 'This diagram still matches the code.');
  await p.write(rows.map(line => line.replace('teacups', 'kettles')));
  const { message, output, changed } = p.mark('swapped');
  assert.match(message, /openShop — view\.py\. The lines after this function changed/u);
  assert.match(message, /after — view\.py\. The lines before this function changed/u);
  assert.deepEqual(changed, []);
  for (const look of diagramLooks(output)) {
    const html = await readFile(path.join(p.root, look.filename), 'utf8');
    assert.doesNotMatch(html, /teacups|kettles|drinkPassword/u);
  }
  await p.write(['# new heading', ...rows]);
  assert.match(p.check(), /after — view\.py, was at line 5, now at line 6/u);
  await p.write(rows);
  const moved = path.join(p.root, 'other-folder');
  await rename(p.folder, moved);
  assert.match(ok('--check', moved, p.drawing), /2 functions with hidden letters could not be compared letter by letter/u);
});

test('R4-04 round 5: a drawing with no folder identity gives only the reason it can establish', async t => {
  const rows = ['def openShop():', '    drinkPassword = "teacups"', '    return drinkPassword'];
  const p = await project(t, 'view.py', rows, deeperList('view.py', 3));
  assert.equal(p.check(), 'This diagram still matches the code.');
  for (const look of diagramLooks(p.drawing)) {
    const file = path.join(p.root, look.filename);
    const html = await readFile(file, 'utf8');
    await writeFile(file, sealDrawing(html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
      const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
      delete record.folder;
      for (const id of Object.keys(record.letters)) record.letters[id] = null;
      return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
    })));
  }
  const { message, output } = p.mark('unknown');
  assert.match(message, /could not be compared letter by letter, because this diagram did not save/u);
  for (const look of diagramLooks(output)) {
    const html = await readFile(path.join(p.root, look.filename), 'utf8');
    assert.match(html, /could not be compared letter by letter, because this diagram did not save/u);
    assert.doesNotMatch(html, /not in the folder where the diagram was drawn/u);
  }
});

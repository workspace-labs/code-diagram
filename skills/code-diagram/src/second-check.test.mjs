import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { diagramLooks } from './look-files.mjs';
import { assertDrawingIntact, sealDrawing } from './drawing-integrity.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
function run(...args) { return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' }); }
function ok(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
const panel = (html, id) => html.match(new RegExp('<aside class="panel" id="panel-' + id + '"[^>]*>[\\s\\S]*?<\\/aside>'))[0];
const answer = ({ card, fingerprint }) => ({ card, fingerprint });

async function fixture(t, { secret = false, title = 'Stir', deeper = false } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'second-reading-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'paint');
  await mkdir(project);
  const write = (content, file = 'mix.js') => writeFile(path.join(project, file), content);
  const first = secret ? 'const apiKey = "ExampleOnlyOldCopper"; // one' : 'first brush';
  // A deeper function is indented like real code, so the tool can see where it ends.
  const indent = deeper ? '  ' : '';
  const later = indent + (secret ? 'const apiKey = "ExampleOnlyNewPurple"; // two' : 'different brush <wax> $&');
  const rest = deeper ? ['  freestanding end', ...Array(12).fill('  fine point'), '}'] : ['freestanding end', ...Array(12).fill('fine point'), 'tail'];
  const lines = [first, ...rest];
  await write(lines.join('\n'));
  await write('dry slowly', 'dry.js');
  const proof = { file: 'mix.js', startLine: 1, endLine: 2 };
  const cards = [title, 'Wait', 'Finished'].map((name, i) => ({
    title: name, description: 'Prepare ' + name + '.', ...proof, ...(i === 2 ? { file: 'dry.js', endLine: 1 } : {}),
  }));
  const list = path.join(root, 'input.json');
  const model = deeper ? {
    project: 'Paint', overview: { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(name =>
      name === 'Frontend' ? { title: name, status: 'found', description: 'Start here.', ...proof } : { title: name, status: 'missing' }) },
    pages: { frontend: { screens: [{ id: 'mix', title: 'Stir', description: 'Read a colour.', proof }], arrows: [], shared: [], pages: [] },
      deeper: { frontend: [{ file: 'mix.js', functions: [{ name: 'mix', description: 'Mix a colour.', startLine: 1, endLine: lines.length }] }] } },
  } : { project: 'Paint', part: { name: 'Pigments', cards } };
  await writeFile(list, JSON.stringify(model));
  const file = name => path.join(root, name + '.html');
  ok(project, list, file('draft'));
  const draft = await readFile(file('draft'), 'utf8');
  const original = draft.match(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/u);
  const result = path.join(root, 'answer.json');
  const report = agreed => writeFile(result, JSON.stringify({ agreed }));
  await report([{ card: Number(original[1]), fingerprint: original[2] }]);
  ok(project, list, file('original'), result);
  await rm(list);
  // A deeper box keeps its last line, so the tool can see where the function ends.
  lines[deeper ? lines.length - 2 : 0] = later;
  await write(lines.join('\n'));
  ok('--mark', project, file('original'), file('marked'));
  const packet = () => JSON.parse(ok('--changed', project, file('marked')));
  const apply = (target, from = 'marked') => ok('--apply', project, file(from), result, file(target));
  const html = (name, look = 0) => readFile(path.join(root, diagramLooks(file(name))[look].filename), 'utf8');
  return { root, project, write, file, result, lines, first, later, packet, report, apply, html };
}

test('only changed boxes reach the reader; a subset, a disagreement, a second reading and a new comparison work across all looks', async t => {
  const f = await fixture(t);
  const boxes = f.packet();
  assert.deepEqual(boxes.map(b => b.card), [1, 2]);
  assert.deepEqual(boxes[1], { card: 2, title: 'Wait', page: 'Pigments', description: 'Prepare Wait.', file: 'mix.js',
    startLine: 1, endLine: 2, lines: f.lines.slice(0, 2), fingerprint: boxes[1].fingerprint });
  await f.report([]);
  assert.match(f.apply('declined'), /0 boxes returned to CHECKED. 2 boxes remain CHANGED/u);
  await f.report([answer(boxes[1])]);
  assert.match(f.apply('partial'), /1 box returned to CHECKED. 1 box remains CHANGED/u);
  for (let i = 0; i < 4; i++) {
    const before = await f.html('marked', i);
    const after = await f.html('partial', i);
    assert.equal(panel(after, 1), panel(before, 1));
    assert.equal(panel(after, 3), panel(before, 3));
    assert.match(panel(after, 2), />CHECKED<[\s\S]*The real lines[\s\S]*different brush &lt;wax&gt; \$&amp;[\s\S]*agreed with this box/u);
    assert.doesNotMatch(panel(after, 2), /now-line|What changed|mark-guidance/u);
    assert.match(after, /1 CHANGED · 1 OF 3 STILL CHECKED/u);
    assertDrawingIntact(after);
  }
  const copy = path.join(f.root, 'another-folder');
  await cp(f.project, copy, { recursive: true });
  assert.equal(ok('--check', copy, f.file('partial')), ok('--check', f.project, f.file('partial')));
  await f.report([answer(boxes[0])]);
  f.apply('finished', 'partial');
  for (let i = 0; i < 4; i++) {
    const finished = await f.html('finished', i);
    assert.match(finished, /2 OF 3 CHECKED/u);
    assert.match(finished, /Compared again on/u);
    assert.doesNotMatch(finished, /What to do now|data-changed>|class="what-changed"|class="changed-key"/u);
    assertDrawingIntact(finished);
  }
  assert.equal(ok('--check', copy, f.file('finished')), 'This diagram still matches the code.');
  ok('--mark', copy, f.file('finished'), f.file('again'));
  assert.match(await f.html('again'), /Compared again on/u);
  await f.write(['third brush', ...f.lines.slice(1)].join('\n'));
  ok('--mark', f.project, f.file('finished'), f.file('third'));
  assert.match(panel(await f.html('third'), 2), />was<\/span><code>different brush &lt;wax&gt; \$&amp;/u);
  assert.match(ok('--check', f.project, f.file('third')), /2 boxes have changed/u);
  await writeFile(f.file('edited'), (await f.html('finished')).replace('Prepare Wait.', 'A replaced claim.'));
  assert.match(run('--check', f.project, f.file('edited')).stderr, /changed after it was drawn/u);
});

test('reject stale public or private evidence, a different claim and lost, unknown or repeated boxes without publishing any file', async t => {
  const f = await fixture(t, { secret: true });
  const boxes = f.packet();
  assert.equal(boxes.length, 2);
  const checked = boxes.map(answer);
  await f.report([checked[0]]);
  const other = await fixture(t, { secret: true, title: 'Other words' });
  await other.report([checked[0]]);
  assert.match(run('--apply', other.project, other.file('marked'), other.result, other.file('bad')).stderr, /does not match its current words/u);
  await f.write(f.lines.join('\n').replace('ExampleOnlyNewPurple', 'ExampleOnlyNewOrange'));
  assert.match(run('--apply', f.project, f.file('marked'), f.result, f.file('bad')).stderr, /does not match its current words/u);
  await f.write(f.lines.join('\n') + '\n');
  await f.report([checked[0], checked[0]]);
  assert.match(run('--apply', f.project, f.file('marked'), f.result, f.file('bad')).stderr, /repeats card/u);
  await f.report([{ ...checked[0], card: 300 }]);
  assert.match(run('--apply', f.project, f.file('marked'), f.result, f.file('bad')).stderr, /not marked CHANGED/u);
  await f.report([checked[0]]);
  await f.write('different words\n' + f.lines.slice(1).join('\n'));
  assert.match(run('--apply', f.project, f.file('marked'), f.result, f.file('bad')).stderr, /changed again|does not match/u);
  await rename(path.join(f.project, 'mix.js'), path.join(f.project, 'ink.js'));
  ok('--mark', f.project, f.file('original'), f.file('lost'));
  assert.match(run('--apply', f.project, f.file('lost'), f.result, f.file('bad')).stderr, /Draw the diagram again for that box/u);
  assert.deepEqual((await readdir(f.root)).filter(name => name.startsWith('bad')), []);
});

test('partial and repeated readings preserve masked before and now rows, future evidence and privacy in another folder', async t => {
  const f = await fixture(t, { secret: true });
  const boxes = f.packet();
  assert.ok(boxes.every(box => box.lines[0].includes('[hidden]')));
  await f.report([answer(boxes[0])]);
  f.apply('partial');
  const copy = path.join(f.root, 'mirror');
  await cp(f.project, copy, { recursive: true });
  assert.match(ok('--check', copy, f.file('partial')), /1 box has changed/u);
  ok('--mark', copy, f.file('partial'), f.file('again'));
  for (const name of ['marked', 'partial', 'again']) for (let i = 0; i < 4; i++) {
    const html = await f.html(name, i);
    assert.match(panel(html, 2), />was<\/span><code>[^<]*\[hidden\][^<]*<\/code>[\s\S]*?>now<\/span><code>[^<]*\[hidden\]/u);
    assert.doesNotMatch(html, /ExampleOnlyOldCopper|ExampleOnlyNewPurple/u);
    assertDrawingIntact(html);
  }
  await f.report([answer(boxes[1])]);
  f.apply('finished', 'partial');
  assert.equal(ok('--check', f.project, f.file('finished')), 'This diagram still matches the code.');
  assert.match(ok('--check', copy, f.file('finished')), /2 boxes have hidden letters that could not be compared in this folder\.[\s\S]*Stir — mix\.js\.[\s\S]*Wait — mix\.js\./u);
});

test('F01 round 3: a changed line below a function excerpt sends the function to be drawn again, never to the second check', async t => {
  const f = await fixture(t, { deeper: true });
  // The function is never renewed from its old lines, so the reader gets nothing to read.
  assert.deepEqual(f.packet(), []);
  const message = ok('--check', f.project, f.file('original'));
  assert.match(message, /This function may have grown or shrunk\./u);
  assert.match(message, /draw its deeper page again/u);
  for (const look of [0, 1, 2, 3]) assert.match(await f.html('marked', look), /draw its deeper page again/u);
});

test('an intact marked set from before guidance can be checked, and a change in another marked panel requires a fresh comparison', async t => {
  const f = await fixture(t);
  const accounts = f.packet();
  for (const [i, look] of diagramLooks(f.file('marked')).entries()) {
    const old = (await f.html('marked', i)).replace(/<p class="mark-guidance">[^<]*<\/p>/gu, '')
      .replace(/<section class="comparison-guidance">[\s\S]*?<\/section>/u, '');
    await writeFile(path.join(f.root, look.filename), sealDrawing(old, true));
  }
  assert.deepEqual(f.packet(), accounts);
  await f.report([answer(accounts[1])]);
  f.apply('restored');
  await f.write('more drying', 'dry.js');
  assert.match(run('--apply', f.project, f.file('marked'), f.result, f.file('bad')).stderr, /changed again/u);
});

test('the agreed current range follows an offset and its saved proof survives a further move', async t => {
  const f = await fixture(t);
  await f.write(['heading', ...f.lines].join('\n'));
  ok('--mark', f.project, f.file('original'), f.file('shifted'));
  const boxes = JSON.parse(ok('--changed', f.project, f.file('shifted')));
  assert.equal(boxes[0].startLine, 2);
  assert.equal(boxes[0].endLine, 3);
  await f.report(boxes.map(answer));
  f.apply('accepted', 'shifted');
  assert.equal(ok('--check', f.project, f.file('accepted')), 'This diagram still matches the code.');
  await f.write(['further heading', 'heading', ...f.lines].join('\n'));
  ok('--mark', f.project, f.file('accepted'), f.file('moved'));
  assert.match(panel(await f.html('moved'), 1), /was at line 2, now at line 3/u);
  assert.match(panel(await f.html('moved'), 1), />CHECKED<[\s\S]*agreed with this box/u);
});

test('resolving all changed boxes retains outstanding lost files and new files, with only their guidance', async t => {
  const f = await fixture(t);
  await rename(path.join(f.project, 'dry.js'), path.join(f.project, 'cure.js'));
  ok('--mark', f.project, f.file('original'), f.file('mixed'));
  const boxes = JSON.parse(ok('--changed', f.project, f.file('mixed')));
  assert.deepEqual(boxes.map(b => b.card), [1, 2]);
  await f.report(boxes.map(answer));
  f.apply('accepted', 'mixed');
  const html = await f.html('accepted');
  assert.match(html, />1 FILE MOVED OR GONE · 2 OF 3 STILL CHECKED</u);
  assert.match(html, /1 file is new since the drawing/u);
  assert.equal(panel(html, 3), panel(await f.html('mixed'), 3));
  const advice = html.match(/<section class="comparison-guidance">[\s\S]*?<\/section>/u)[0];
  assert.doesNotMatch(advice, /check the changed boxes again/u);
  assert.match(advice, /draw the diagram again/u);
  assert.match(ok('--check', f.project, f.file('accepted')), /File moved or gone for 1 box/u);
});

test('agreeing to conservatively hidden rows preserves their protection if the declaration disappears', async t => {
  const f = await fixture(t, { secret: true });
  const row = 'const apiKey = "ExampleOnlyNewPurple"; show("ExampleOnlyOldCopper");';
  await f.write([row, ...f.lines.slice(1)].join('\n'));
  ok('--mark', f.project, f.file('original'), f.file('concealed'));
  const packets = JSON.parse(ok('--changed', f.project, f.file('concealed')));
  assert.ok(packets.every(box => box.lines[0] === '[hidden]'));
  await f.report(packets.map(answer));
  f.apply('accepted', 'concealed');
  assert.equal(ok('--check', f.project, f.file('accepted')), 'This diagram still matches the code.');
  const copy = path.join(f.root, 'new-home');
  await cp(f.project, copy, { recursive: true });
  await writeFile(path.join(copy, 'mix.js'), ['print("ExampleOnlyNewPurple");', ...f.lines.slice(1)].join('\n'));
  ok('--mark', copy, f.file('accepted'), f.file('rotated'));
  for (let i = 0; i < 4; i++) assert.doesNotMatch(await f.html('rotated', i), /ExampleOnlyOldCopper|ExampleOnlyNewPurple/u);
});

test('F01: a function that grew, or lost its closing line, stays CHANGED until its deeper page is drawn again', async t => {
  for (const [label, edit] of [
    ['grew by two lines', lines => [...lines.slice(0, -1), '  added step', '  another added step', lines.at(-1)]],
    ['lost its closing line', lines => [...lines.slice(0, -1), 'a new ending']],
  ]) {
    const f = await fixture(t, { deeper: true });
    const deeper = await f.html('original');
    const card = Number([...deeper.matchAll(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/gu)].at(-1)[1]);
    await f.write(edit([f.first, ...f.lines.slice(1, -2), '  fine point', '}']).join('\n'));
    const marked = f.file('resized-' + label.replaceAll(' ', '-'));
    const message = ok('--mark', f.project, f.file('original'), marked);
    assert.match(message, /This function may have grown or shrunk\./u, label);
    assert.match(message, /Ask your agent: draw its deeper page again\./u, label);
    assert.doesNotMatch(message, /check the changed boxes again/u, label);
    assert.deepEqual(JSON.parse(ok('--changed', f.project, marked)), [], label);
    await f.report([{ card, fingerprint: 'a'.repeat(64) }]);
    const refused = run('--apply', f.project, marked, f.result, f.file('never'));
    assert.match(refused.stderr, new RegExp('Box ' + card + ' shows a whole function that may have grown or shrunk', 'u'), label);
    const html = await readFile(marked, 'utf8');
    assert.match(panel(html, card), /may have grown or shrunk, so its saved lines may no longer hold all of it/u, label);
    assert.equal(ok('--check', f.project, marked).split('\n')[0], '1 box has changed since this diagram was drawn.', label);
  }
});

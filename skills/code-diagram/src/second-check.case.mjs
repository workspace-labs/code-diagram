import '../suite-home.mjs';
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

async function fixture(t, { secret = false, title = 'Stir', deeper = false, checkAll = false, draw = ok } = {}) {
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
  draw(project, list, file('draft'));
  const draft = await readFile(file('draft'), 'utf8');
  const originals = [...draft.matchAll(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/gu)];
  const result = path.join(root, 'answer.json');
  const report = agreed => writeFile(result, JSON.stringify({ agreed }));
  await report((checkAll ? originals : originals.slice(0, 1)).map(([, n, fingerprint]) => ({ card: Number(n), fingerprint })));
  draw(project, list, file('original'), result);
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

test('F22: a finished check describes reading the cited lines after both first and supplied-line agreements', async t => {
  const f = await fixture(t, { checkAll: true });
  const boxes = f.packet();
  assert.deepEqual(boxes.map(box => box.card), [1, 2]);
  await f.report(boxes.map(answer));
  f.apply('finished');
  for (let i = 0; i < 4; i++) {
    for (const name of ['finished', 'original']) {
      const html = await f.html(name, i);
      assert.match(html, /<p class="reading-caption">For each card, a fresh agent read the cited lines and agreed with its description\.<\/p><div class="check-strip"><b class="check-count checked">3 OF 3 CHECKED<\/b>/u);
    }
    assert.match(panel(await f.html('finished', i), 1), /read the current lines after the change/u);
  }
  assert.equal(ok('--check', f.project, f.file('finished')), 'This diagram still matches the code.');
});

test('F22 control: an all-agreed drawing with the earlier sealed wording still checks after marking', async t => {
  const f = await fixture(t, { checkAll: true });
  for (const [i, look] of diagramLooks(f.file('original')).entries()) {
    const html = (await f.html('original', i))
      .replace(/<div class="check-banner check-strip"><p class="reading-caption">[^<]*<\/p>(<div class="check-strip">[\s\S]*?<\/div>)<\/div>/u, '$1')
      .replace(/<style id="reading-caption">[\s\S]*?<\/style>\n/u, '');
    assert.doesNotMatch(html, /reading-caption/u);
    assert.match(html, /3 OF 3 CHECKED<\/b><p>A fresh agent opened every file and agreed with every card\.<\/p>/u);
    await writeFile(path.join(f.root, look.filename), sealDrawing(html));
  }
  ok('--mark', f.project, f.file('original'), f.file('earlier'));
  assert.match(ok('--check', f.project, f.file('earlier')), /2 boxes have changed/u);
  assert.deepEqual(JSON.parse(ok('--changed', f.project, f.file('earlier'))).map(box => box.card), [1, 2]);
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

// A packaged skill can point at an earlier CLI. A checkout uses its own release tag.
async function releasedCli(t, root) {
  if (process.env.CODE_DIAGRAM_050_CLI) return process.env.CODE_DIAGRAM_050_CLI;
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  const git = (...args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  if (git('cat-file', '-e', 'v0.5.0^{commit}').status !== 0) {
    t.skip('Set CODE_DIAGRAM_050_CLI to the released 0.5.0 draw.mjs or run in a checkout with tag v0.5.0.');
    return;
  }
  const archive = path.join(root, 'release.tar');
  const pack = git('archive', '--format=tar', '--output=' + archive, 'v0.5.0', 'skills/code-diagram');
  assert.equal(pack.status, 0, pack.stderr);
  // GNU tar treats a Windows drive-letter archive path as a remote host.
  const unpack = spawnSync('tar', ['-xf', 'release.tar'], { cwd: root, encoding: 'utf8' });
  assert.equal(unpack.status, 0, unpack.stderr);
  return path.join(root, 'skills', 'code-diagram', 'src', 'draw.mjs');
}

test('S29-02: 0.5.0 marks a fully checked drawing, checks its marked set and sends current lines for reading', async t => {
  const f = await fixture(t, { checkAll: true });
  const prior = await releasedCli(t, f.root);
  if (!prior) return;
  function old(...args) {
    const result = spawnSync(process.execPath, [prior, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  for (let i = 0; i < 4; i++) assert.match(await f.html('original', i), />3 OF 3 CHECKED</u);
  assert.match(old('--check', f.project, f.file('original')), /2 boxes have changed/u);
  old('--mark', f.project, f.file('original'), f.file('rollback'));
  assert.match(old('--check', f.project, f.file('rollback')), /2 boxes have changed/u);
  const boxes = JSON.parse(old('--changed', f.project, f.file('rollback')));
  assert.deepEqual(boxes.map(box => [box.card, box.lines]), [[1, f.lines.slice(0, 2)], [2, f.lines.slice(0, 2)]]);
  await f.report(boxes.map(answer));
  old('--apply', f.project, f.file('rollback'), f.result, f.file('rollback-applied'));
  assert.match(old('--check', f.project, f.file('rollback-applied')), /still matches the code/u);

  // The newer apply can also bring a genuinely older drawing forward.
  const legacy = await fixture(t, { checkAll: true, draw: old });
  assert.doesNotMatch(await legacy.html('original'), /class="reading-caption"/u);
  await legacy.report(legacy.packet().map(answer));
  legacy.apply('promoted');
  for (let i = 0; i < 4; i++) {
    const promoted = await legacy.html('promoted', i);
    assert.match(promoted, /<style id="reading-caption">/u);
    assert.match(promoted, /class="reading-caption">For each card,[^<]*<\/p><div class="check-strip"><b class="check-count checked">3 OF 3 CHECKED</u);
  }
  await legacy.write(['another brush', ...legacy.lines.slice(1)].join('\n'));
  old('--mark', legacy.project, legacy.file('promoted'), legacy.file('back-again'));
  assert.match(old('--check', legacy.project, legacy.file('back-again')), /2 boxes have changed/u);
  assert.deepEqual(JSON.parse(old('--changed', legacy.project, legacy.file('back-again'))).map(box => box.card), [1, 2]);
});

test('N1 rollback: 0.5.0 flags the visible query evidence in a fully checked drawing and can redraw it safely', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'price-rollback-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const prior = await releasedCli(t, root);
  if (!prior) return;
  const project = path.join(root, 'shop');
  await mkdir(project);
  const file = name => path.join(root, name + '.html');
  const list = path.join(root, 'list.json');
  const result = path.join(root, 'agreed.json');
  const privateValue = 'ExampleOrchidCopper';
  const privatePieces = [privateValue, 'ExampleOrchid', 'OrchidCopper'];
  function privateCheck(value) {
    for (const piece of privatePieces) assert.ok(!value.includes(piece), 'private fixture text appeared in output');
  }
  function old(...args) {
    const attempt = spawnSync(process.execPath, [prior, ...args], { encoding: 'utf8' });
    assert.ifError(attempt.error);
    privateCheck(attempt.stdout + attempt.stderr);
    return attempt;
  }
  const client = ['function load() {', '  const KEY = "' + privateValue + '";',
    "  return fetch('/api/price?key=' + KEY).then(r => r.json());", '}'];
  const price = factor => ['function priceFor(n) {', '  return n * ' + factor + ';', '}'];
  const cards = [{ file: 'client.js', title: 'Load', endLine: 4 }, { file: 'price.js', title: 'Price', endLine: 3 }]
    .map(card => ({ ...card, startLine: 1, description: 'Gets the current price.' }));
  await writeFile(path.join(project, 'client.js'), client.join('\n'));
  await writeFile(path.join(project, 'price.js'), price(5).join('\n'));
  await writeFile(list, JSON.stringify({ project: 'Shop', part: { name: 'Shop parts', cards } }));
  ok(project, list, file('draft'));
  const draft = await readFile(file('draft'), 'utf8');
  const agreements = [...draft.matchAll(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/gu)]
    .map(([, n, fingerprint]) => ({ card: Number(n), fingerprint }));
  assert.equal(agreements.length, 2);
  await writeFile(result, JSON.stringify({ agreed: agreements }));
  ok(project, list, file('checked'), result);
  await writeFile(result, JSON.stringify({ agreed: [] }));

  for (const factor of [5, 6]) {
    await writeFile(path.join(project, 'price.js'), price(factor).join('\n'));
    for (const look of diagramLooks(file('checked'))) {
      const saved = path.join(root, look.filename);
      const html = await readFile(saved, 'utf8');
      privateCheck(html);
      assert.match(html, />2 OF 2 CHECKED</u);
      const check = old('--check', project, saved);
      assert.equal(check.status, 0, check.stderr);
      assert.doesNotMatch(check.stdout, /This diagram still matches the code/u);
      assert.match(check.stdout, /box(?:es)? (?:has|have) changed/u);
      assert.ok(panel(html, 2).includes('<code>}</code>'));
    }
    const refused = old('--mark', project, file('checked'), file('refused'));
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /Draw a fresh diagram before sharing it/u);
  }

  // Use a genuine new marked file to exercise the old reader and apply paths.
  ok('--mark', project, file('checked'), file('marked'));
  for (const look of diagramLooks(file('marked'))) privateCheck(await readFile(path.join(root, look.filename), 'utf8'));
  for (const args of [['--changed', project, file('marked')], ['--apply', project, file('marked'), result, file('refused')]]) {
    const refused = old(...args);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /Draw a fresh diagram before sharing it|changed again|matching looks/u);
  }
  assert.deepEqual((await readdir(root)).filter(name => name.startsWith('refused')), []);

  // A fresh old-format drawing is a working way back. The older tool hides
  // the brace again, can compare all four looks, and can mark its own set.
  const redraw = old(project, list, file('old-drawing'));
  assert.equal(redraw.status, 0, redraw.stderr);
  for (const look of diagramLooks(file('old-drawing'))) {
    const saved = path.join(root, look.filename);
    const html = await readFile(saved, 'utf8');
    privateCheck(html);
    assert.match(panel(html, 2), /<code>\[hidden\]<\/code>/u);
    const check = old('--check', project, saved);
    assert.equal(check.status, 0, check.stderr);
    assert.equal(check.stdout.trim(), 'This diagram still matches the code.');
  }
  const marked = old('--mark', project, file('old-drawing'), file('old-marked'));
  assert.equal(marked.status, 0, marked.stderr);
  for (const look of diagramLooks(file('old-marked'))) privateCheck(await readFile(path.join(root, look.filename), 'utf8'));
});

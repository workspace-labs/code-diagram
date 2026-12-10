import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diagramLooks } from './look-files.mjs';
import { originalDrawing } from './marked-drawing.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}
function ok(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function fixture(t, { rows = 'first tint\nsecond tint\nthird tint\n', startLine = 1, endLine = 3, overview = false } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'proofs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const write = (file, content) => writeFile(path.join(project, file), content);
  await write('mix.js', rows);
  await write('dry.py', 'pause()\n');
  await write('unpictured.js', 'dry();\n');
  const cards = [
    { title: 'Mix', file: 'mix.js', startLine, endLine },
    { title: 'Dry', file: 'dry.py', startLine: 1, endLine: 1 },
  ].map(card => ({ ...card, description: 'Prepare a colour.' }));
  const list = path.join(root, 'list.json');
  const drawing = overview
    ? { overview: { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map((title, i) =>
      cards[i] ? { ...cards[i], title, status: 'found' } : { title, status: 'missing' }) } }
    : { part: { name: 'Colours', cards } };
  await writeFile(list, JSON.stringify({ project: 'Paint', ...drawing }));
  async function output(name) {
    const folder = path.join(root, name);
    await mkdir(folder);
    return path.join(folder, 'paint.html');
  }
  const draft = await output('draft');
  ok(project, list, draft);
  const draftHtml = await readFile(draft, 'utf8');
  const agreed = Array.from(draftHtml.matchAll(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/gu),
    ([, id, fingerprint]) => ({ card: Number(id), fingerprint }));
  const result = path.join(root, 'read.json');
  await writeFile(result, JSON.stringify({ agreed }));
  const base = await output('base');
  ok(project, list, base, result);
  return { root, project, write, base, output, rows };
}

function panel(html, n) {
  return html.match(new RegExp('<aside class="panel" id="panel-' + n + '"[^>]*>[\\s\\S]*?</aside>', 'u'))[0];
}

test('the next steps below the strip match the last lines of the check as each kind of change comes and goes', async t => {
  const { project, write, base, output, rows } = await fixture(t);
  const moved = 'Only the line numbers moved. Nothing needs doing.';
  const changed = 'Changed boxes may no longer describe the code. Ask your agent: check the changed boxes again.';
  const lost = 'Some boxes lost their files. Do not rely on those boxes. Ask your agent: draw the diagram again.';
  const newFileAction = 'If a file matters, ask your agent: draw the diagram again.';
  const added = 'New files are on no page. ' + newFileAction;

  async function verify(input, dest, expected) {
    const report = ok('--check', project, input);
    const target = await output(dest);
    ok('--mark', project, input, target);
    const html = await readFile(target, 'utf8');
    const card = html.match(/<\/div><section class="comparison-guidance"><h2>What to do now<\/h2>(.*?)<\/section>/u);
    const lines = card ? [...card[1].matchAll(/<p>(.*?)<\/p>/gu)].map(match => match[1]) : [];
    const guided = expected.includes(changed);
    if (guided) assert.match(lines.at(-1), / Follow pen note 1 on the page\.$/u);
    assert.deepEqual(lines.map(line => line.replace(/ Follow pen note 1 on the page\.$/u, '')), expected);
    if (expected.length) {
      const footer = expected.map(line => line === added ? newFileAction : line);
      assert.deepEqual(report.split('\n').slice(-footer.length), footer);
      if (expected.includes(added)) assert.equal(report.match(/on no page/giu)?.length, 1);
    } else {
      assert.equal(report, 'This diagram still matches the code.');
      assert.ok(!html.includes('<section class="comparison-guidance">'));
    }
    return target;
  }

  const clean = await verify(base, 'clean', []);
  await write('mix.js', 'opening\n' + rows);
  const onlyMoved = await verify(clean, 'only-moved', [moved]);
  await write('mix.js', 'opening\nfirst tint\nrevised\nthird tint\n');
  await rename(path.join(project, 'dry.py'), path.join(project, 'dry.txt'));
  await write('new.js', 'dry();\n');
  const all = await verify(onlyMoved, 'all-changes', [changed, lost, added]);
  await write('mix.js', rows);
  await rm(path.join(project, 'new.js'));
  const onlyLost = await verify(all, 'only-lost', [lost]);
  await rename(path.join(project, 'dry.txt'), path.join(project, 'dry.py'));
  await verify(onlyLost, 'clean-again', []);
});

test('moved, missing and uncertain locations keep the right words, counts and reversible proof in all looks', async t => {
  const { project, write, base, output, rows } = await fixture(t);
  const gone = path.join(project, 'dry.py');
  const elsewhere = path.join(project, 'finish.py');
  await write('mix.js', 'opening\n' + rows);
  await rename(gone, elsewhere);
  const first = await output('first');
  const report = ok('--check', project, base);
  assert.match(report, /was at line 1, now at line 2\./u);
  assert.match(report, /1 box has the same lines at new line numbers[\s\S]*File moved or gone for 1 box\.[\s\S]*1 file is new[\s\S]*finish\.py/u);
  ok('--mark', project, base, first);
  for (const { filename } of diagramLooks(first)) {
    const file = path.join(path.dirname(first), filename);
    const html = await readFile(file, 'utf8');
    assert.match(panel(html, 1), />CHECKED</u);
    assert.match(panel(html, 1), /Lines moved\. This block was at line 1, now at line 2\./u);
    assert.match(panel(html, 1), />4<\/span><code>third tint<\/code>/u);
    assert.doesNotMatch(panel(html, 1), /class="check-mark changed"/u);
    assert.match(panel(html, 2), /FILE MOVED OR GONE[\s\S]*pause\(\)[\s\S]*could not be found now/u);
    assert.match(html, />1 FILE MOVED OR GONE · 1 OF 2 STILL CHECKED</u);
    assert.ok(html.includes('1 file is new since the drawing and on no page. <span class="new-file-guidance">If a file matters, ask your agent: draw the diagram again.</span><br>finish.py'));
    assert.ok(panel(html, 1).includes('CHECKED</span><p class="mark-guidance">Nothing to do. The code only moved; the lines are the same.</p>'));
    assert.ok(panel(html, 2).includes('FILE MOVED OR GONE</span><p class="mark-guidance">The file this box read is not where it was. Do not rely on this box. Ask your agent: draw the diagram again.</p>'));
    assert.equal(ok('--check', project, file), report);
  }
  await write('mix.js', 'opening\nfirst tint\nrevised\nthird tint\n');
  const second = await output('second');
  ok('--mark', project, first, second);
  assert.match(ok('--check', project, second), /line 3 \(possible new location\)/u);
  const html = await readFile(second, 'utf8');
  assert.match(html, />1 CHANGED · 1 FILE MOVED OR GONE · 0 OF 2 STILL CHECKED</u);
  assert.match(panel(html, 1), /Possible new location\. This block was at line 1 and may now start at line 2/u);
  assert.match(panel(html, 1), />was<\/span><code>second tint[\s\S]*>now<\/span><code>revised/u);
  await write('mix.js', rows);
  await rename(elsewhere, gone);
  const restored = await output('restored');
  ok('--mark', project, second, restored);
  for (const { filename } of diagramLooks(base)) {
    const original = await readFile(path.join(path.dirname(base), filename));
    assert.deepEqual(await readFile(path.join(path.dirname(restored), filename)), original);
  }
});

test('the inventory stores path hashes, skips output and dependencies, reports only new source names safely up to its limit', async t => {
  const { project, write, base, output } = await fixture(t);
  const original = await readFile(base, 'utf8');
  assert.ok(original.includes(createHash('sha256').update('unpictured.js').digest('hex')));
  assert.ok(!original.includes('unpictured.js'));
  await rm(path.join(project, 'unpictured.js'));
  await write('saved.html', original);
  await write('notes.md', 'Some notes.');
  await write('binary.ts', Buffer.from([0, 1, 2]));
  try {
    await symlink(path.join(project, 'mix.js'), path.join(project, 'link.js'));
  } catch (error) {
    if (!['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code)) throw error;
    t.diagnostic('This system does not allow this test to create a file link, so the link case was not tried.');
  }
  for (const dir of ['.git', 'node_modules', 'build', '.cache']) {
    await mkdir(path.join(project, dir));
    await write(dir + '/generated.js', 'output()');
  }
  assert.equal(ok('--check', project, base), 'This diagram still matches the code.');
  await write('screen.html', '<!doctype html>\n<template id="source-comparison">Displayed text</template>');
  assert.match(ok('--check', project, base), /1 file is new[\s\S]*screen\.html/u);
  await rm(path.join(project, 'screen.html'));
  const secret = 'ghp_' + 'pretendCobalt12345678901234567890';
  await write(secret + '.js', 'mix()');
  // Windows allows neither < nor > in a file name. There & still needs escaping.
  const [oddName, oddNameHtml] = process.platform === 'win32'
    ? ['&blue-gold.js', '&amp;blue-gold.js']
    : ['<blue&gold>.js', '&lt;blue&amp;gold&gt;.js'];
  await write(oddName, 'paint()');
  for (let i = 0; i < 21; i++) await write('z' + String(i).padStart(2, '0') + '.py', 'paint()');
  const report = ok('--check', project, base);
  const lines = report.split('\n');
  assert.equal(lines[0], '23 files are new since the drawing and on no page.');
  assert.deepEqual(lines.slice(1, 3), [oddName, '[name hidden]']);
  assert.equal(lines.length, 23);
  assert.equal(lines.at(-2), 'And 3 more.');
  assert.equal(lines.at(-1), 'If a file matters, ask your agent: draw the diagram again.');
  const marked = await output('marked');
  ok('--mark', project, base, marked);
  for (const { filename } of diagramLooks(marked)) {
    const html = await readFile(path.join(path.dirname(marked), filename), 'utf8');
    assert.ok(!html.includes(secret));
    assert.ok(html.includes('23 files are new since the drawing and on no page. <span class="new-file-guidance">If a file matters, ask your agent: draw the diagram again.</span>'));
    assert.ok(html.includes(oddNameHtml + '<br>[name hidden]'));
    assert.match(html, /And 3 more\./u);
    assert.equal(panel(html, 1), panel(original, 1));
    assert.equal(ok('--check', project, path.join(path.dirname(marked), filename)), report);
  }
});

test('a folder with no cited paths receives a refusal before its settings are read and --mark writes nothing', async t => {
  const { base, output, root } = await fixture(t);
  const another = path.join(root, 'another');
  await mkdir(another);
  await writeFile(path.join(another, '.env'), 'would refuse if the tool went on to read this');
  const message = 'None of the cited files were found at their saved paths in this folder. They may have been renamed or removed, or this may be a different project. Choose the intended folder or draw the diagram again.';
  const check = run('--check', another, base);
  assert.equal(check.status, 1);
  assert.equal(check.stderr.trim(), message);
  const target = await output('refusal');
  const refusal = run('--mark', another, base, target);
  assert.equal(refusal.status, 1);
  assert.equal(refusal.stderr.trim(), message);
  assert.deepEqual(await readdir(path.dirname(target)), []);
});

test('F10: all files renamed, one common path and a complete copy distinguish coverage from project identity', async t => {
  const { project, base, root } = await fixture(t);
  const copy = path.join(root, 'copied-project');
  await cp(project, copy, { recursive: true });
  assert.equal(ok('--check', copy, base), 'This diagram still matches the code.');

  const other = path.join(root, 'unrelated');
  await mkdir(other);
  await writeFile(path.join(other, 'dry.py'), 'pause()\n');
  const partial = ok('--check', other, base);
  assert.match(partial, /File moved or gone for 1 box\./u);
  assert.match(partial, /Matching paths alone cannot identify the project\./u);
  assert.doesNotMatch(partial, /This diagram still matches|This is a diagram of another project/u);

  await rename(path.join(project, 'dry.py'), path.join(project, 'wait.py'));
  await rename(path.join(project, 'mix.js'), path.join(project, 'blend.js'));
  const result = run('--check', project, base);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /None of the cited files were found at their saved paths/u);
  assert.match(result.stderr, /may have been renamed or removed/u);
  assert.doesNotMatch(result.stderr, /This is a diagram of another project/u);
});

test('F09: a shorter passage goes through mark, changed-lines reading and apply with its actual range', async t => {
  const { project, base, root, write, output } = await fixture(t, { overview: true });
  await write('mix.js', 'mixAllThree();\n');
  const report = ok('--check', project, base);
  assert.match(report, /1 box has changed[\s\S]*Current line 1\./u);
  assert.doesNotMatch(report, /moved or gone/u);
  const marked = await output('shortened');
  ok('--mark', project, base, marked);
  for (const { filename } of diagramLooks(marked)) {
    const html = await readFile(path.join(path.dirname(marked), filename), 'utf8');
    const changed = panel(html, 1);
    assert.ok(html.includes('mix.js · saved lines 1–3</span>'), filename);
    const original = await readFile(path.join(path.dirname(base), filename), 'utf8');
    assert.ok(originalDrawing(html) === original, 'restores the exact saved drawing for ' + filename);
    assert.match(changed, /The current lines<\/h3>[\s\S]*mixAllThree\(\);[\s\S]*The lines as they were/u);
    assert.match(changed, /<span class="line-number">3<\/span><code>third tint<\/code>/u);
    assert.match(panel(html, 2), />CHECKED<\/span>/u);
  }
  const [box] = JSON.parse(ok('--changed', project, marked));
  assert.deepEqual([box.card, box.startLine, box.endLine, box.lines], [1, 1, 1, ['mixAllThree();']]);
  const agreements = path.join(root, 'shorter-agreement.json');
  await writeFile(agreements, JSON.stringify({ agreed: [{ card: box.card, fingerprint: box.fingerprint }] }));
  const accepted = await output('shorter-accepted');
  ok('--apply', project, marked, agreements, accepted);
  assert.equal(ok('--check', project, accepted), 'This diagram still matches the code.');
  for (const { filename } of diagramLooks(accepted)) {
    const html = await readFile(path.join(path.dirname(accepted), filename), 'utf8');
    assert.ok(html.includes('mix.js · line 1</span>'), filename);
    assert.ok(!html.includes('mix.js · saved lines'), filename);
    assert.match(panel(html, 1), /Copied from the file, lines 1 to 1/u);
  }

  await write('mix.js', '');
  const empty = await output('empty');
  assert.match(ok('--mark', project, accepted, empty), /The file is now empty/u);
  assert.match(panel(await readFile(empty, 'utf8'), 1), /This file is empty\. Draw this box again when it has lines to read\./u);
  assert.deepEqual(JSON.parse(ok('--changed', project, empty)), []);
  const refusal = run('--apply', project, empty, agreements, await output('empty-accepted'));
  assert.equal(refusal.status, 1);
  assert.match(refusal.stderr, /is empty/u);

  await write('dry.py', 'rest()\n');
  const both = await output('one-empty-one-readable');
  ok('--mark', project, accepted, both);
  const [readable] = JSON.parse(ok('--changed', project, both));
  assert.equal(readable.card, 2);
  const partial = await output('agreed-with-readable');
  await writeFile(agreements, JSON.stringify({ agreed: [{ card: readable.card, fingerprint: readable.fingerprint }] }));
  assert.match(ok('--apply', project, both, agreements, partial), /1 box returned to CHECKED\. 1 box remains CHANGED\./u);
  const partialHtml = await readFile(partial, 'utf8');
  assert.match(panel(partialHtml, 1), /This file is empty/u);
  assert.match(panel(partialHtml, 2), />CHECKED<\/span>/u);
  assert.match(ok('--check', project, partial), /draw it again when it has lines to read/u);

  await rm(path.join(project, 'mix.js'));
  assert.match(ok('--check', project, accepted), /File moved or gone for 1 box\./u);
});

test('F09: when the old start is beyond EOF, a second reader sees the range as an estimate', async t => {
  const { project, base, write, output } = await fixture(t, { rows: 'one\ntwo\nthree\nfour\nfirst tint\nsecond tint\nthird tint\n', startLine: 5, endLine: 7 });
  await write('mix.js', 'one\nfirst tint\nnew tint\n');
  const marked = await output('estimated');
  ok('--mark', project, base, marked);
  const [box] = JSON.parse(ok('--changed', project, marked));
  assert.deepEqual([box.startLine, box.endLine, box.lines], [2, 3, ['first tint', 'new tint']]);
  assert.match(box.locationNote, /possible new location/u);

  // No surviving anchor. Expose the remaining candidate with the same qualification.
  await write('mix.js', 'replacement\n');
  const replaced = await output('estimated-without-anchor');
  ok('--mark', project, base, replaced);
  const [candidate] = JSON.parse(ok('--changed', project, replaced));
  assert.deepEqual([candidate.startLine, candidate.endLine, candidate.lines], [1, 1, ['replacement']]);
  assert.match(candidate.locationNote, /possible new location/u);
});

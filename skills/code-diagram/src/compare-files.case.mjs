import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { diagramLooks } from './look-files.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));

function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
}

function ok(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'compare-boxes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  const old = path.join(root, 'old');
  const next = path.join(root, 'next');
  for (const dir of [project, old, next]) await mkdir(dir);
  const source = path.join(project, 'labels.js');
  const first = 'const label = "A & B";';
  const last = 'print(label);';
  await writeFile(source, first + '\n' + last + '\n');
  const list = path.join(root, 'list.json');
  const cards = [
    { title: 'Label & ink', startLine: 1, endLine: 2 },
    { title: 'Ink', startLine: 1, endLine: 1 },
    { title: 'Print', startLine: 2, endLine: 2 },
  ].map(card => ({ ...card, file: 'labels.js', description: 'Read the label.' }));
  await writeFile(list, JSON.stringify({ project: 'Printing', part: { name: 'Labels', cards } }));
  const trial = path.join(root, 'draft.html');
  ok(project, list, trial);
  const draft = await readFile(trial, 'utf8');
  const agreed = [...draft.matchAll(/<aside[^>]+id="panel-(\d+)"[^>]*data-fingerprint="([0-9a-f]{64})"/gu)]
    .map(([, card, fingerprint]) => ({ card: Number(card), fingerprint })).filter(row => row.card !== 2);
  assert.equal(agreed.length, 2);
  const result = path.join(root, 'result.json');
  await writeFile(result, JSON.stringify({ agreed }));
  const base = path.join(old, 'sheet.html');
  ok(project, list, base, result);
  // A later owner has kept only the HTML files.
  await rm(list);
  await rm(result);
  return { root, project, source, first, last, old, next, base };
}

test('the four original looks alone mark only overlapping boxes and preserve their original reading', async t => {
  const { root, project, source, first, last, old, next, base } = await fixture(t);
  const clean = 'This diagram still matches the code.';
  assert.equal(ok('--check', project, base), clean);
  const identical = path.join(root, 'identical');
  await mkdir(identical);
  ok('--mark', project, base, path.join(identical, 'sheet.html'));
  for (const { filename } of diagramLooks(base)) {
    const original = await readFile(path.join(old, filename));
    assert.deepEqual(await readFile(path.join(identical, filename)), original);
    assert.doesNotMatch(original.toString(), /CHANGED SINCE THE DRAWING|--color-changed:/u);
  }

  const secret = 'ghp_' + 'exampleOnly123456789';
  const revised = 'const token = "' + secret + '"; // $& <revised>';
  await writeFile(source, revised + '\n' + last + '\n');
  const report = ok('--check', project, base);
  const lines = report.split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines.at(-1), 'Changed boxes may no longer describe the code. Ask your agent: check the changed boxes again.');
  assert.match(lines[0], /2 boxes/i);
  assert.match(lines[1], /^1\..*Labels.*Label & ink.*labels\.js.*line 1/u);
  assert.match(lines[2], /^2\..*Labels.*Ink.*labels\.js.*line 1/u);
  const output = path.join(next, 'marked #2.html');
  const saved = ok('--mark', project, base, output);
  assert.ok(saved.startsWith(report));
  assert.ok(!saved.includes(secret));
  for (const look of diagramLooks(output)) {
    const html = await readFile(path.join(next, look.filename), 'utf8');
    assert.ok(html.includes(look.links));
    assert.ok(!html.includes(secret));
    assert.doesNotMatch(html, /<script\b/iu);
    const panels = [...html.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)];
    assert.equal(panels.length, 3);
    for (const [, id, body] of panels) {
      if (id === '3') {
        assert.ok(body.includes('>CHECKED<'));
        assert.ok(!body.includes('What changed'));
        assert.ok(!body.includes('class="mark-guidance"'));
      } else {
        assert.ok(body.includes('CHANGED SINCE THE DRAWING'));
        assert.ok(body.includes('CHANGED SINCE THE DRAWING</span><p class="mark-guidance">The code behind this box is different from when the diagram was drawn, so its words may no longer be true. Ask your agent: check the changed boxes again.</p>'));
        assert.ok(body.includes('const label = "A &amp; B";') || body.includes('A &amp; B'));
        assert.ok(body.includes('[hidden]') && body.includes('$&amp; &lt;revised&gt;'));
        assert.ok(body.includes('What changed'));
        assert.ok(!body.includes('>CHECKED<'));
      }
    }
    assert.equal(ok('--check', project, path.join(next, look.filename)), report);
  }
  await rm(old, { recursive: true });
  const repeated = path.join(root, 'again.html');
  ok('--mark', project, output, repeated);
  assert.equal(ok('--check', project, repeated), report);
  assert.equal(run('--mark', project, output, repeated).status, 1);
  await writeFile(source, first + '\n' + last + '\n');
  assert.equal(ok('--check', project, output), clean);
  const restored = path.join(root, 'restored.html');
  ok('--mark', project, output, restored);
  assert.doesNotMatch(await readFile(restored, 'utf8'), /CHANGED SINCE THE DRAWING|--color-changed:/u);
});

test('a missing sibling leaves the new output directory empty', async t => {
  const { project, base, old, next } = await fixture(t);
  await rm(path.join(old, diagramLooks(base)[3].filename));
  assert.equal(run('--mark', project, base, path.join(next, 'try.html')).status, 1);
  assert.deepEqual(await readdir(next), []);
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));

async function fixture(t) {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'draw-part-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, 'project');
  await mkdir(root);
  const listFile = path.join(root, 'list.json');
  const output = path.join(sandbox, 'diagram.html');
  const card = {
    title: 'Read <labels>', file: 'labels.txt', startLine: 2, endLine: 2,
    description: 'Read the short & long labels.'
  };
  await writeFile(path.join(root, card.file), 'first line\n  <label>A & B</label>\n');
  async function draw(cards) {
    await writeFile(listFile, JSON.stringify({ project: 'A & B', part: { name: 'Labels', cards } }));
    return spawnSync(process.execPath, [cli, root, listFile, output], { encoding: 'utf8' });
  }
  return { card, draw, output };
}

test('the command draws the evidence as text and bundles the licensed font', async t => {
  const { card, draw, output } = await fixture(t);
  const result = await draw([card]);
  assert.equal(result.status, 0, result.stderr);
  const html = await readFile(output, 'utf8');
  assert.match(html, /Read &lt;labels&gt;/);
  assert.match(html, /Read the short &amp; long labels/);
  assert.match(html, /  &lt;label&gt;A &amp; B&lt;\/label&gt;/);
  assert.match(html, /href="#panel-1"/);
  assert.match(html, /id="panel-1"/);
  assert.match(html, /data:font\/woff2;base64,d09GMg/);
  assert.match(html, /Copyright 2021 The Outfit Project Authors/);
  assert.doesNotMatch(html, /<script\b/i);

  const repeat = await draw([card, card]);
  assert.equal(repeat.status, 1);
  assert.equal(await readFile(output, 'utf8'), html);
});

test('a bad file or line on a later card produces no partial diagram', async t => {
  const { card, draw, output } = await fixture(t);
  for (const invalid of [{ ...card, file: 'missing.txt' }, { ...card, endLine: 3 }]) {
    const result = await draw([card, invalid]);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.trim());
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  }
});

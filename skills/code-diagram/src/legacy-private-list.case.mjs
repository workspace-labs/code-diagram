import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { brotliDecompressSync } from 'node:zlib';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const refusal = /0\.4\.0 drew this diagram with privateNames[\s\S]*draw a fresh diagram/u;

// These eight looks and both agreements were issued by the v0.4.0 writer.
// Restore the bundled fonts, then verify every released byte before using it.
async function releasedSet(t, kind) {
  const archive = await readFile(new URL('./fixtures/v0.4.0-marked.json.br', import.meta.url));
  const { looks, agreements } = JSON.parse(brotliDecompressSync(archive))[kind];
  const outfit = await readFile(new URL('../assets/fonts/Outfit.woff2', import.meta.url), 'base64');
  const hand = await readFile(new URL('../assets/fonts/PatrickHand.ttf', import.meta.url), 'base64');
  const work = await mkdtemp(path.join(tmpdir(), 'release-private-list-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  for (const { name, html, sha256 } of looks) {
    const released = html.replaceAll('{{PATRICK_HAND}}', hand).replaceAll('{{OUTFIT}}', outfit);
    assert.equal(createHash('sha256').update(released).digest('hex'), sha256, name);
    await writeFile(path.join(work, name), released);
  }
  const project = path.join(work, 'project');
  const output = path.join(work, 'output');
  await mkdir(project);
  await mkdir(output);
  await writeFile(path.join(project, 'settings.js'), 'const paletteChoice = "seagreen";\n// Example: paletteChoice = "orchardpurple";\n');
  await writeFile(path.join(project, 'draw.js'), 'paintCounter();\n');
  for (const [name, agreed] of [['empty', []], ['one', agreements]]) {
    await writeFile(path.join(work, name + '.json'), JSON.stringify({ agreed }));
  }
  const marked = 'released-mark.html';
  const run = (mode, ...args) => spawnSync(process.execPath, [cli, mode, project, ...args], { cwd: work, encoding: 'utf8' });
  return { run, output, marked, work, looks };
}

test('F05: release-issued private-list marks refuse reader export and both apply forms before any output', async t => {
  const { run, output, marked, work, looks } = await releasedSet(t, 'both');
  for (const { name } of looks) {
    const check = run('--check', name);
    assert.equal(check.status, 0, check.stderr);
    assert.match(check.stdout, /boxes have changed/u);
  }
  for (const [name, route, ...args] of [
    ['mark', '--mark', marked, 'output/mark/copy.html'], ['reader', '--changed', marked],
    ['empty', '--apply', marked, 'empty.json', 'output/empty/copy.html'],
    ['one', '--apply', marked, 'one.json', 'output/one/copy.html'],
  ]) {
    await t.test(name, async () => {
      const destination = path.join(output, name);
      await mkdir(destination);
      const before = await readdir(work);
      const result = run(route, ...args);
      assert.deepEqual(await readdir(destination), [], name + ' published a copy');
      assert.deepEqual(await readdir(work), before);
      assert.equal(result.status, 1, name);
      assert.equal(result.stdout, '', name);
      assert.match(result.stderr, refusal, name);
    });
  }
});

test('F05: the same release with just a Keys page permits a reader and publishes all four looks', async t => {
  const { run, output, marked } = await releasedSet(t, 'keys');
  const reader = run('--changed', marked);
  assert.equal(reader.status, 0, reader.stderr);
  assert.equal(JSON.parse(reader.stdout).length, 2);
  for (const name of ['empty', 'one']) {
    const result = run('--apply', marked, name + '.json', 'output/' + name + '.html');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, name === 'one' ? /1 box returned to CHECKED/u : /0 boxes returned to CHECKED/u);
    assert.equal((await readdir(output)).filter(file => file.startsWith(name)).length, 4);
  }
});

test('R1-05: a release-issued fourth look qualifies the unknown Dark Clean name when both middle looks are absent', async t => {
  const { run, work, looks } = await releasedSet(t, 'keys');
  const fourth = looks.find(({ name }) => name.includes('light-by-hand')).name;
  for (const { name } of looks) {
    if (name.includes('light-clean') || name.includes('dark-by-hand')) await rm(path.join(work, name));
  }
  const result = run('--check', fourth);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes('Only ' + fourth + ' could be verified.'));
  assert.match(result.stdout, /does not record the Dark Clean filename/u);
  assert.match(result.stdout, /Not found beside it, so not checked: released-mark-light-clean.html, released-mark-dark-by-hand.html\./u);
});

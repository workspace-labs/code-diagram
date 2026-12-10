import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('draw.mjs', import.meta.url));
const old = process.env.CODE_DIAGRAM_050_CLI;

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'private-inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  const first = path.join(root, 'first');
  const second = path.join(root, 'second');
  await Promise.all([project, first, second].map(dir => mkdir(dir)));
  const list = path.join(root, 'cards.json');
  const file = path.join(root, 'diagram.html');
  const named = 'cache-melon.js';
  await writeFile(path.join(project, named), 'read();\n');
  await writeFile(path.join(project, 'settings.js'), 'const password = "melon";\n');
  await writeFile(list, JSON.stringify({ project: 'Fruit', part: { name: 'Store', cards: [
    { title: 'Setting', description: 'Read a setting.', file: 'settings.js', startLine: 1, endLine: 1 },
  ] } }));
  function run(tool, home, ...args) {
    return spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  }
  function ok(tool, home, ...args) {
    const result = run(tool, home, ...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  ok(cli, first, project, list, file);
  return { root, project, first, second, list, file, named, run, ok };
}

const digest = name => createHash('sha256').update(name).digest('hex');
async function inventory(file) {
  const html = await readFile(file, 'utf8');
  return JSON.parse(html.match(/<template id="source-comparison">([^<]+)<\/template>/u)[1]).pathFingerprints;
}

test('an uncited filename containing a recognized secret uses keyed evidence and public-only edges', async t => {
  const { root, project, first, second, list, file, named, ok } = await fixture(t);
  const one = await inventory(file);
  assert.ok(!one.includes(digest(named)), 'a hidden filename can be confirmed by its public SHA-256 hash');
  assert.ok(one.includes(digest('settings.js')));
  const other = path.join(root, 'second.html');
  ok(cli, second, project, list, other);
  const two = await inventory(other);
  const hidden = entries => entries.find(entry => typeof entry === 'object');
  assert.notEqual(hidden(one).privatePath, hidden(two).privatePath);
  assert.equal(hidden(one).edges, hidden(two).edges);
  assert.doesNotMatch(ok(cli, first, '--check', project, file), /file is new|files are new|could not be compared/iu);
  await writeFile(path.join(project, '42.js'), 'draw();\n');
  const report = ok(cli, second, '--check', project, file);
  assert.match(report, /1 file is new[^\n]*\n42\.js/u);
  assert.match(report, /hidden letters in file names could not be compared/iu);
  assert.ok(!report.includes(named));
  await rename(path.join(project, named), path.join(project, 'cache-plums.js'));
  const renamed = ok(cli, first, '--check', project, file);
  assert.match(renamed, /2 files are new/u);
  assert.ok(renamed.includes('[name hidden]') && renamed.includes('42.js'));
});

test('0.5.0 refuses to republish a keyed file inventory, writes no files, and can draw again', { skip: !old }, async t => {
  const { root, project, first, list, file, ok, run } = await fixture(t);
  const out = path.join(root, 'older');
  await mkdir(out);
  const marked = path.join(out, 'out.html');
  const result = run(old, first, '--mark', project, file, marked);
  assert.equal(result.status, 1);
  assert.match(result.stderr + result.stdout, /saved file list could not be read/iu);
  assert.deepEqual(await readdir(out), []);
  ok(old, first, project, list, marked);
  assert.equal((await readdir(out)).length, 4);
  assert.match(ok(old, first, '--check', project, marked), /still matches/u);
});

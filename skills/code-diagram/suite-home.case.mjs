import './suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'diagram-home-check-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = path.join(root, 'caller');
  const folder = path.join(home, '.code-diagram');
  await mkdir(home);
  for (const name of ['suite.test.mjs', 'suite-home.mjs']) {
    await cp(new URL(name, import.meta.url), path.join(root, name));
  }
  function run(...files) {
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    // This process starts a separate Node test runner for the miniature suite.
    delete env.NODE_TEST_CONTEXT;
    return spawnSync(process.execPath, ['--test', ...files], { cwd: root, env, encoding: 'utf8' });
  }
  return { root, home, folder, run };
}

test('one temporary home reaches every case and its children, and is cleaned after a single file too', async t => {
  const { root, home, folder, run } = await fixture(t);
  const probe = `
    import { writeFileSync } from 'node:fs';
    import { execFileSync } from 'node:child_process';
    import { homedir } from 'node:os';
    import { test } from 'node:test';
    test('record homes', () => {
      const child = execFileSync(process.execPath, ['-p', 'require("node:os").homedir()'], {encoding:'utf8'}).trim();
      writeFileSync(new URL(import.meta.url + '.json'), JSON.stringify([homedir(), process.env.HOME, process.env.USERPROFILE, child]));
    });
  `;
  await writeFile(path.join(root, 'one.case.mjs'), "import './suite-home.mjs';\n" + probe);
  // A new case with no setup of its own still inherits the suite home.
  await writeFile(path.join(root, 'two.case.mjs'), probe);
  const recorded = async name => JSON.parse(await readFile(path.join(root, name + '.case.mjs.json'), 'utf8'));
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const first = await recorded('one');
  assert.notEqual(first[0], home);
  assert.deepEqual(first, Array(4).fill(first[0]));
  assert.deepEqual(await recorded('two'), first);
  await assert.rejects(stat(first[0]), { code: 'ENOENT' });
  const alone = run('one.case.mjs');
  assert.equal(alone.status, 0, alone.stdout + alone.stderr);
  const next = await recorded('one');
  assert.notEqual(next[0], home);
  assert.notEqual(next[0], first[0]);
  assert.deepEqual(next, Array(4).fill(next[0]));
  await assert.rejects(stat(next[0]), { code: 'ENOENT' });
  await assert.rejects(stat(folder), { code: 'ENOENT' });
});

for (const change of ['create', 'remove', 'rewrite', 'create and immediately remove']) {
  test('the suite fails if a case can ' + change + ' the caller’s key storage', async t => {
    const { root, folder, run } = await fixture(t);
    const key = path.join(folder, 'hidden-letters.key');
    if (change === 'remove' || change === 'rewrite') {
      await mkdir(folder);
      await writeFile(key, 'before');
    }
    const action = {
      create: 'mkdirSync(folder)',
      'create and immediately remove': 'mkdirSync(folder); rmSync(folder, { recursive: true })',
      remove: 'rmSync(folder, { recursive: true })',
      rewrite: "writeFileSync(key, 'after!')",
    }[change];
    await writeFile(path.join(root, 'change.case.mjs'), `
      import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
      import { test } from 'node:test';
      const folder = ${JSON.stringify(folder)};
      const key = ${JSON.stringify(key)};
      test('alter the synthetic caller home', () => { ${action}; });
    `);
    const result = run();
    assert.equal(result.status, 1, result.stdout + result.stderr);
    const message = change === 'create and immediately remove'
      ? /runner's \.code-diagram (changed|because its home changed)/
      : /runner's \.code-diagram changed/;
    assert.match(result.stdout + result.stderr, message);
  });
}

test('stopping a test worker cleans up its temporary home', async t => {
  const { root, home } = await fixture(t);
  // Raise the signal event in the worker so this also runs on Windows, where
  // sending SIGTERM from another process would terminate it unconditionally.
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import './suite-home.mjs';
    console.log(process.env.HOME);
    process.emit('SIGTERM');
  `], { cwd: root, env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: 'utf8' });
  assert.equal(result.status, 143, result.stderr);
  const temporary = result.stdout.trim();
  assert.ok(temporary && temporary !== home);
  await assert.rejects(stat(temporary), { code: 'ENOENT' });
});

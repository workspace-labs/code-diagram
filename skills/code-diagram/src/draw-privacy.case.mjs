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
  const sandbox = await mkdtemp(path.join(tmpdir(), 'diagram-privacy-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, 'project');
  await mkdir(root);
  const listFile = path.join(root, 'cards.json');
  const output = path.join(sandbox, 'page.html');
  const run = () => spawnSync(process.execPath, [cli, root, listFile, output], { encoding: 'utf8' });
  return { root, listFile, output, run };
}

test('the HTML hides secrets in names and prose and preserves numbered source around each mark', async t => {
  const { root, listFile, output, run } = await fixture(t);
  const fromEnv = ['invented', '<sample>', '&value'].join('-');
  const fromSecondEnv = ['another', 'sample', 'setting'].join('-');
  const assigned = ['painted', 'wooden', 'sample'].join('-');
  const shaped = ['gh', 'p_', 'a'.repeat(36)].join('');
  const filename = 'notes.txt';
  await writeFile(path.join(root, '.env'), `API_SECRET="${fromEnv}"\n`);
  await writeFile(path.join(root, '.env.local'), `SERVICE_TOKEN=${fromSecondEnv}\n`);
  await writeFile(path.join(root, filename), [
    `const servicePassword = "${assigned}";`,
    `  print("${fromEnv}", "${fromEnv}"); // <keep>`,
    'a plain line'
  ].join('\n'));
  const card = { title: `Read ${shaped}`, file: filename, startLine: 1, endLine: 2,
    description: `Read ${assigned} and ${fromEnv}.` };
  await writeFile(listFile, JSON.stringify({ project: `Project ${fromEnv}`,
    part: { name: `Part ${fromSecondEnv}`, cards: [card, { ...card, startLine: 3, endLine: 3 }] } }));

  const result = run();
  assert.equal(result.status, 0, result.stderr);
  const html = await readFile(output, 'utf8');
  for (const value of [fromEnv, fromSecondEnv, assigned, shaped]) assert.ok(!html.includes(value));
  assert.ok(html.includes('<title>Project [hidden] — Part [hidden]</title>'));
  assert.ok(html.includes('Read [hidden] and [hidden].'));
  assert.ok(html.includes('notes.txt'));
  assert.ok(html.includes('Read [hidden]</span>'));
  assert.ok(html.includes('1</span><code>const servicePassword = "[hidden]";</code>'));
  assert.ok(html.includes('2</span><code>  print("[hidden]", "[hidden]"); // &lt;keep&gt;</code>'));
  assert.ok(html.includes('3</span><code>a plain line</code>'));
  assert.equal(html.split('Secret letters were hidden in these lines.').length - 1, 1);
});

test('a refusal keeps known secret values out of the card title and filename', async t => {
  const { root, listFile, output, run } = await fixture(t);
  const value = ['paper', 'lantern', 'sample'].join('-');
  await writeFile(path.join(root, '.env'), `SERVICE_PASSWORD=${value}\n`);
  await writeFile(listFile, JSON.stringify({ project: 'Demo', part: { name: 'Files', cards: [
    { title: `Open ${value}`, file: `${value}.txt`, description: 'Open the file.', startLine: 1, endLine: 1 }
  ] } }));
  const result = run();
  assert.equal(result.status, 1);
  assert.ok(result.stderr.startsWith('1. Card 1 "Open [hidden]"'));
  assert.ok(result.stderr.includes('[hidden].txt'));
  assert.ok(!result.stderr.includes(value));
  await assert.rejects(readFile(output), { code: 'ENOENT' });
});

test('a missing list, malformed JSON and invalid UTF-8 each give a numbered refusal', async t => {
  const { listFile, output, run } = await fixture(t);
  for (const input of [undefined, '{', Buffer.from([0xff])]) {
    if (input !== undefined) await writeFile(listFile, input);
    const result = run();
    assert.equal(result.status, 1);
    assert.ok(/^1\. The card list /u.test(result.stderr));
    assert.ok(!result.stderr.includes(listFile));
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  }
});

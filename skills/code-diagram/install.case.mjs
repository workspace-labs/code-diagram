import './suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('copying just the skill carries its instructions, tool and both licensed fonts', async t => {
  const work = await mkdtemp(path.join(tmpdir(), 'diagram-install-'));
  t.after(() => rm(work, { recursive: true, force: true }));
  const installed = path.join(work, 'agent skills', 'code-diagram');
  await cp(fileURLToPath(new URL('.', import.meta.url)), installed, { recursive: true });

  for (const document of ['SKILL.md', 'fresh-reader.md']) {
    const words = await readFile(path.join(installed, document), 'utf8');
    for (const [, link] of words.matchAll(/\[[^\]]+\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
      const target = path.resolve(installed, link);
      assert.ok(target.startsWith(installed + path.sep), document + ' links outside the installed folder');
      await access(target);
    }
  }

  const project = path.join(work, 'project');
  const output = path.join(work, 'output');
  await mkdir(project);
  await mkdir(output);
  await writeFile(path.join(project, 'caption.txt'), 'An ordinary caption.\n');
  const card = { title: 'Caption', description: 'The caption text.', file: 'caption.txt', startLine: 1, endLine: 1 };
  const list = path.join(work, 'list.json');
  await writeFile(list, JSON.stringify({ project: 'Labels', part: { name: 'Captions', cards: [card] } }));
  const run = spawnSync(process.execPath, ['src/draw.mjs', project, list, path.join(output, 'diagram.html')],
    { cwd: installed, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const names = (await readdir(output)).sort();
  assert.deepEqual(names, ['diagram-dark-by-hand.html', 'diagram-light-by-hand.html', 'diagram-light-clean.html', 'diagram.html']);
  for (const name of names) {
    const html = await readFile(path.join(output, name), 'utf8');
    assert.ok(html.includes('An ordinary caption.'));
    assert.ok(html.includes('SIL OPEN FONT LICENSE'));
    assert.ok(html.includes(name.includes('by-hand') ? 'data:font/ttf;base64,' : 'data:font/woff2;base64,'));
  }
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { skillVersion } from './diagram-stamp.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const card = { title: 'Label', description: 'Read the label.', file: 'label.txt', startLine: 1, endLine: 1 };
const list = { project: 'Labels', part: { name: 'Words', cards: [card] } };
const hasGit = spawnSync('git', ['--version']).status === 0;
const needsGit = { skip: hasGit ? false : 'Creating a local commit needs Git.' };
const matching = 'This diagram still matches the code.';

async function fixture(t, withHistory = true) {
  const root = await mkdtemp(path.join(tmpdir(), 'draw-version-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  const listFile = path.join(root, 'list.json');
  const source = path.join(project, card.file);
  await mkdir(project);
  await writeFile(source, 'first label\n');
  await writeFile(listFile, JSON.stringify(list));
  const globalConfig = path.join(root, 'gitconfig');
  await writeFile(globalConfig, '');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: globalConfig };
  for (const name of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[name];
  function git(...args) {
    return execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
      ...args], { cwd: project, env, encoding: 'utf8' }).trim();
  }
  if (withHistory) {
    git('init', '-q', '--template=');
    git('add', card.file);
    git('commit', '-q', '-m', 'Save the first label');
  }
  function run(args, overrides = {}) {
    return spawnSync(process.execPath, [cli, ...args], { env: { ...env, ...overrides }, encoding: 'utf8' });
  }
  async function draw(name, overrides) {
    const file = path.join(root, name);
    const result = run([project, listFile, file], overrides);
    assert.equal(result.status, 0, result.stderr);
    return { file, html: await readFile(file, 'utf8'), message: result.stdout + result.stderr };
  }
  function check(file, overrides) {
    const result = run(['--check', project, file], overrides);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  return { root, project, listFile, source, git, draw, run, check };
}

function checkStamp(html, expected) {
  const marks = Array.from(html.matchAll(/<p\b([^>]*\bid="diagram-stamp"[^>]*)>([^<]+)<\/p>/g));
  assert.equal(marks.length, 1, 'one visible version line per diagram');
  const [, attributes, visible] = marks[0];
  const facts = Object.fromEntries(Array.from(attributes.matchAll(/data-([\w-]+)="([^"]*)"/g),
    ([, name, value]) => [name, value]));
  const today = new Date();
  const localDate = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')].join('-');
  const words = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  assert.deepEqual(facts, { date: localDate, ...expected });
  if (expected.commit) {
    const endings = {
      false: '.', true: ', plus changes not yet saved.', unknown: '. Unsaved changes could not be checked.'
    };
    assert.equal(visible, `Drawn ${words} by code-diagram ${skillVersion} from code version ${expected['short-commit']}${endings[expected.dirty]}`);
  } else {
    assert.ok(visible.startsWith(`Drawn ${words} by code-diagram ${skillVersion}.`));
    assert.doesNotMatch(visible, /from code version/);
  }
  return visible;
}

test('the stamp records the commit and dirty state while comparison reads the drawn lines', needsGit, async t => {
  const { root, project, source, listFile, git, draw, check } = await fixture(t);
  const commit = git('rev-parse', 'HEAD');
  const short = git('rev-parse', '--short', 'HEAD');
  const saved = { commit, 'short-commit': short, dirty: 'false' };
  const dirty = { ...saved, dirty: 'true' };
  const index = path.join(project, '.git', 'index');
  // Changing only the timestamp gives an ordinary status command a reason to refresh the index.
  await utimes(source, new Date(0), new Date(0));
  const indexBefore = await readFile(index);
  const clean = await draw('clean.html');
  checkStamp(clean.html, saved);
  const beforeCheck = (await readdir(root)).sort();
  assert.match(check(clean.file), /matches the code/);
  assert.deepEqual(await readFile(index), indexBefore);
  assert.equal(await readFile(clean.file, 'utf8'), clean.html);
  assert.deepEqual((await readdir(root)).sort(), beforeCheck);
  assert.deepEqual((await readdir(project)).sort(), ['.git', card.file]);
  assert.equal(await readFile(listFile, 'utf8'), JSON.stringify(list));

  const looseFile = path.join(project, 'another-label.txt');
  await writeFile(looseFile, 'second label\n');
  assert.equal(check(clean.file), matching);
  const untracked = await draw('untracked.html');
  checkStamp(untracked.html, dirty);
  assert.equal(check(untracked.file), matching);
  await unlink(looseFile);
  assert.equal(check(untracked.file), matching);

  await writeFile(source, 'edited label\n');
  checkStamp((await draw('edited.html')).html, dirty);
  git('add', card.file);
  checkStamp((await draw('staged.html')).html, dirty);
  git('commit', '-q', '-m', 'Save an edit');
  assert.match(check(clean.file), /label\.txt.*line 1/iu);
  checkStamp((await draw('second-save.html')).html, {
    commit: git('rev-parse', 'HEAD'), 'short-commit': git('rev-parse', '--short', 'HEAD'), dirty: 'false'
  });
});

test('changes on both sides are compared even with identical Git status', needsGit, async t => {
  const { project, source, git, draw, check } = await fixture(t);
  await writeFile(source, 'first unsaved wording\n');
  const drawn = await draw('unsaved.html');
  checkStamp(drawn.html, { commit: git('rev-parse', 'HEAD'), 'short-commit': git('rev-parse', '--short', 'HEAD'),
    dirty: 'true' });
  const identicalEdits = check(drawn.file);
  await writeFile(source, 'different unsaved wording\n');
  await writeFile(path.join(project, 'new-label.txt'), 'an extra label\n');
  const differentEdits = check(drawn.file);
  assert.equal(identicalEdits, matching);
  assert.match(differentEdits, /label\.txt.*line 1/iu);
});

test('a folder without Git produces a date and an explanation', async t => {
  const { draw, check } = await fixture(t, false);
  const plain = await draw('plain.html');
  if (hasGit) {
    assert.match(checkStamp(plain.html, { reason: 'no-git' }), /no saved code versions/);
    assert.equal(check(plain.file), matching);
  } else {
    assert.match(checkStamp(plain.html, { reason: 'git-missing' }), /Git/i);
  }
});

test('F21: checking an input without a comparison record fails, including a readable older drawing', async t => {
  const { root, project, run } = await fixture(t, false);
  const earlier = path.join(root, 'earlier.html');
  for (const [contents, expected] of [
    ['<!doctype html><title>Labels</title>', /no readable comparison record/u],
    ['<!doctype html><p id="diagram-stamp">Drawn from the code.</p>', /still open it and read its saved lines/u],
  ]) {
    await writeFile(earlier, contents);
    for (const args of [['--check', project, earlier], ['--mark', project, earlier, path.join(root, 'marked.html')]]) {
      const result = run(args);
      assert.equal(result.status, 1);
      assert.match(result.stderr, expected);
    }
    assert.equal(await readFile(earlier, 'utf8'), contents);
  }
});

test('F21 control: a completed comparison succeeds with unchanged evidence, new files, and changed lines', async t => {
  const { project, source, draw, check } = await fixture(t, false);
  const { file } = await draw('label.html');
  assert.equal(check(file), matching);
  await writeFile(path.join(project, 'reader.js'), 'readLabel();\n');
  assert.match(check(file), /1 file is new since the drawing[\s\S]*reader\.js/u);
  await writeFile(source, 'different label\n');
  assert.match(check(file), /1 box has changed[\s\S]*1 file is new since the drawing/u);
});

test('a change hidden from Git status is still found in the drawn lines', needsGit, async t => {
  const { source, git, draw, check } = await fixture(t);
  const clean = await draw('before.html');
  git('update-index', '--assume-unchanged', card.file);
  await writeFile(source, 'another label\n');
  assert.match(check(clean.file), /label\.txt.*line 1/iu);
  const hidden = await draw('hidden.html');
  checkStamp(hidden.html, { commit: git('rev-parse', 'HEAD'), 'short-commit': git('rev-parse', '--short', 'HEAD'),
    dirty: 'unknown' });
  assert.equal(check(hidden.file), matching);
});

test('a required external filter can be unavailable while the saved commit remains readable', needsGit, async t => {
  const { project, source, git, draw, check } = await fixture(t);
  await writeFile(path.join(project, '.gitattributes'), 'label.txt filter=fixture\n');
  git('add', '.gitattributes');
  git('commit', '-q', '-m', 'Describe the label format');
  git('config', 'filter.fixture.clean', './missing-label-filter');
  git('config', 'filter.fixture.required', 'true');
  // The bytes match HEAD, but Git would need the filter to verify that after an mtime change.
  await utimes(source, new Date(0), new Date(0));
  const result = await draw('filtered.html');
  checkStamp(result.html, { commit: git('rev-parse', 'HEAD'), 'short-commit': git('rev-parse', '--short', 'HEAD'),
    dirty: 'unknown' });
  assert.equal(check(result.file), matching);
});

test('an unavailable Git program allows drawing and is explained to the agent', needsGit, async t => {
  const { root, draw, check } = await fixture(t);
  const emptyPath = path.join(root, 'empty-bin');
  await mkdir(emptyPath);
  const noGit = { PATH: emptyPath };
  const result = await draw('missing-git.html', noGit);
  checkStamp(result.html, { reason: 'git-missing' });
  assert.match(result.message, /Git.*(?:missing|unavailable|not|found|installed)/i);
  assert.equal(check(result.file, noGit), matching);
});

test('a list cannot supply its own code version', async t => {
  const { root, project, listFile, run } = await fixture(t, false);
  const output = path.join(root, 'wrong.html');
  await writeFile(listFile, JSON.stringify({ ...list, commit: 'abcdef0' }));
  const result = run([project, listFile, output]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /list only accepts/i);
  await assert.rejects(readFile(output), { code: 'ENOENT' });
});

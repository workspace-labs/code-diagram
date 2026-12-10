import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
function ok(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'sharing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const source = path.join(project, 'menu.txt');
  await writeFile(source, 'First item\n');
  const list = path.join(root, 'cards.json');
  const proof = { file: 'menu.txt', startLine: 1, endLine: 1 };
  const spec = { project: 'First menu', part: { name: 'Items', cards: [{ ...proof, title: 'Item', description: 'Read the menu.' }] } };
  await writeFile(list, JSON.stringify(spec));
  const result = path.join(root, 'result.json');
  await writeFile(result, JSON.stringify({ agreed: [] }));
  return { root, project, source, list, spec, proof, result };
}

for (const command of ['mark', 'apply']) {
  for (const sameTitle of [false, true]) {
    test('F11 ' + command + ' refuses a sibling from a separate draw with ' + (sameTitle ? 'identical' : 'different') + ' headings', async t => {
      const { root, project, source, list, spec, result } = await fixture(t);
      const sets = [];
      for (const folder of ['first', 'second']) {
        const dir = path.join(root, folder);
        await mkdir(dir);
        if (!sameTitle && folder === 'second') await writeFile(list, JSON.stringify({ ...spec, project: 'Second menu' }));
        const file = path.join(dir, 'draw.html');
        ok(project, list, file);
        sets.push(file);
      }
      await writeFile(source, 'Second item\n');
      for (const [i, file] of sets.entries()) {
        if (command === 'apply') {
          const marked = path.join(path.dirname(file), 'marked.html');
          ok('--mark', project, file, marked);
          sets[i] = marked;
        }
      }
      const args = ['--' + command, project, sets[0], ...(command === 'apply' ? [result] : [])];
      ok(...args, path.join(root, 'control.html'));
      const sibling = file => path.join(path.dirname(file), diagramLooks(file)[1].filename);
      await copyFile(sibling(sets[1]), sibling(sets[0]));
      const refused = run(...args, path.join(root, 'mixed.html'));
      assert.equal(refused.status, 1, refused.stdout);
      assert.match(refused.stderr, /matching looks|same drawing/u);
      assert.equal((await readdir(root)).some(name => name.startsWith('mixed')), false);
    });
  }
}

test('F11 older records without a set ID also compare visible board headings outside the source panels', async t => {
  const { root, project, proof } = await fixture(t);
  const names = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
  const spec = { project: 'Menu', overview: { cards: names.map(title => title === 'Database'
    ? { title, description: 'Holds the menu.', status: 'found', ...proof } : { title, status: 'missing' }) },
    pages: { database: { sheets: ['menu', 'item'].map(id => ({ id, name: id, proof, columns: [{ name: 'label', meaning: 'A label.' }] })),
      links: [{ from: 'item', to: 'menu', label: 'Belongs to', proof }] },
      boards: { database: { columns: [{ name: 'Items', sheets: ['item'] }, { name: 'Menus', sheets: ['menu'] }] } } } };
  const base = path.join(root, 'plain.html');
  for (const alternate of [false, true]) {
    if (alternate) spec.pages.boards.database.columns[0].name = 'Another column';
    const model = await readDiagram(project, spec);
    for (const [i, look] of diagramLooks(base).entries()) {
      if (!alternate || i === 2) {
        await writeFile(path.join(root, look.filename), await renderPage(model, undefined, [], look));
      }
    }
    if (!alternate) ok('--mark', project, base, path.join(root, 'control.html'));
  }
  assert.equal(run('--check', project, base).status, 1);
  assert.equal(run('--mark', project, base, path.join(root, 'mixed.html')).status, 1);
});

for (const command of ['draw', 'mark', 'apply']) {
  test('F19 ' + command + ' refuses the source folder and its aliases and accepts outside folders', async t => {
    const { root, project, source, list, result } = await fixture(t);
    const drawn = path.join(root, 'initial.html');
    const marked = path.join(root, 'marked.html');
    ok(project, list, drawn);
    await writeFile(source, 'New menu\n');
    ok('--mark', project, drawn, marked);
    const nextToProject = path.join(root, 'project-pictures');
    const inside = path.join(project, 'pictures');
    const alias = path.join(root, 'alias');
    await mkdir(nextToProject);
    await mkdir(inside);
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    await symlink(project, alias, linkType);
    const outsideLink = path.join(project, 'outside');
    await symlink(nextToProject, outsideLink, linkType);
    const args = projectPath => command === 'draw' ? [projectPath, list] : command === 'mark'
      ? ['--mark', projectPath, drawn] : ['--apply', projectPath, marked, result];
    for (const [i, folder] of [root, nextToProject, outsideLink].entries()) {
      const output = path.join(folder, 'outside' + i + '.html');
      ok(...args(project), output);
      for (const look of diagramLooks(output)) assert.ok((await readdir(folder)).includes(look.filename));
    }
    const projectEntries = await readdir(project);
    for (const [folder, projectPath] of [[project, project], [inside, project], [alias, project],
      [inside, alias], [nextToProject + path.sep + '..' + path.sep + 'project', project]]) {
      const refused = run(...args(projectPath), folder + path.sep + 'should-refuse.html');
      assert.equal(refused.status, 1, refused.stdout);
      assert.match(refused.stderr, /^1\. .*outside the project/um);
      assert.deepEqual(await readdir(project), projectEntries);
      assert.deepEqual(await readdir(inside), []);
    }
  });
}

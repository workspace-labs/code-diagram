import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { diagramLooks, saveLooks } from './look-files.mjs';

async function folderFor(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'four-looks-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

const base = 'map.html';
const looks = diagramLooks(base);
const names = ['map.html', 'map-light-clean.html', 'map-dark-by-hand.html', 'map-light-by-hand.html'];
async function sourceFolder(folder) {
  const project = path.join(folder, 'project');
  await mkdir(project);
  return project;
}

const files = label => looks.map(({ filename, links }) => ({ filename, html: label + links }));

test('the supplied name still opens Dark Clean, with three names beside it', () => {
  assert.deepEqual(looks.map(look => look.filename), names);
  assert.deepEqual(diagramLooks('dist/map.v2.HTM').map(look => look.filename),
    ['map.v2.HTM', 'map.v2-light-clean.HTM', 'map.v2-dark-by-hand.HTM', 'map.v2-light-by-hand.HTM']);
  assert.deepEqual(diagramLooks('map').map(look => look.filename), ['map', ...names.slice(1)]);
  for (const bad of ['', '.', '..', 'dist/', 'dist\\']) {
    assert.throws(() => diagramLooks(bad), {
      message: 'Choose a filename for the Dark Clean diagram inside an existing folder.',
    });
  }
});

test('each switch changes one setting, resolves beside the current file and opens at the top', async t => {
  const folder = await folderFor(t);
  const unusual = diagramLooks(`daily #2 & "a"? 100% 日本.html`);
  for (const current of unusual) {
    const start = pathToFileURL(path.join(folder, current.filename));
    const anchors = [...current.links.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/gu)];
    assert.equal(anchors.length, 2);
    const others = unusual.filter(other => other !== current &&
      (other.colour === current.colour || other.style === current.style));
    const targets = anchors.map(([, href]) => new URL(href, start));
    assert.ok(targets.every(target => !target.hash && !target.search));
    assert.deepEqual(targets.map(target => fileURLToPath(target)).sort(),
      others.map(other => path.join(folder, other.filename)).sort());
    assert.deepEqual([...current.links.matchAll(/aria-current="true">([^<]+)/gu)].map(m => m[1]),
      [current.colour === 'dark' ? 'Dark' : 'Light', current.style === 'clean' ? 'Clean' : 'By hand']);
  }
});

test('a collision in any position leaves all four destinations exactly as found', async t => {
  for (const existing of names) {
    const folder = await folderFor(t);
    const project = await sourceFolder(folder);
    await writeFile(path.join(folder, existing), 'keep me');
    await assert.rejects(saveLooks(folder, files('try'), project), /already exists/u);
    assert.deepEqual((await readdir(folder)).sort(), [existing, 'project'].sort());
    assert.equal(await readFile(path.join(folder, existing), 'utf8'), 'keep me');
  }
});

test('two simultaneous writers publish one complete matching set and leave no staging files', async t => {
  const folder = await folderFor(t);
  const project = await sourceFolder(folder);
  const runs = ['first', 'second'];
  const outcomes = await Promise.allSettled(runs.map(label => saveLooks(folder, files(label), project)));
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.match(outcomes.find(result => result.status === 'rejected').reason.message, /already exists/u);
  const winner = runs[outcomes.findIndex(result => result.status === 'fulfilled')];
  assert.deepEqual((await readdir(folder)).sort(), [...names, 'project'].sort());
  for (const file of files(winner)) {
    assert.equal(await readFile(path.join(folder, file.filename), 'utf8'), file.html);
  }
});

test('one CLI run announces and writes four sibling documents linked by colour and style', async t => {
  const folder = await folderFor(t);
  const project = await sourceFolder(folder);
  const filename = 'labels.txt';
  await writeFile(path.join(project, filename), 'Read labels.\n');
  const listFile = path.join(folder, 'list.json');
  await writeFile(listFile, JSON.stringify({
    project: 'Labels',
    part: { name: 'Word list', cards: [{
      title: 'Read a label', description: 'Read the label.', file: filename, startLine: 1, endLine: 1,
    }] },
  }));
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  const run = spawnSync(process.execPath, [cli, project, listFile, path.join(folder, base)], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stdout.trim().split('\n').slice(1), names);
  for (const look of looks) {
    const document = await readFile(path.join(folder, look.filename), 'utf8');
    assert.ok(document.includes(look.links), look.filename);
    assert.match(document, /<code>Read labels\.<\/code>/u);
  }
});

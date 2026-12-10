import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const titles = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const missing = titles.map(title => ({ title, status: 'missing' }));
const page = cards => ({ project: 'Paint box', overview: { cards } });

async function fixture(t) {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'draw-overview-'));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const root = path.join(sandbox, 'project');
  await mkdir(root);
  const value = ['violet', 'paint', 'sample'].join('-');
  await writeFile(path.join(root, 'palette.mjs'), 'draw("palette");\nshow("paint");\n');
  await writeFile(path.join(root, 'paint.mjs'), `const password = "${value}";\n`);
  const front = { title: 'Frontend', status: 'found', description: 'Shows the paint palette.',
    file: 'palette.mjs', startLine: 1, endLine: 2 };
  const keys = { title: 'Keys and secrets', status: 'found', description: 'Holds the paint password.',
    file: 'paint.mjs', startLine: 1, endLine: 1 };
  const output = path.join(sandbox, 'diagram.html');
  async function draw(list) {
    const input = path.join(root, 'list.json');
    await writeFile(input, JSON.stringify(list));
    return spawnSync(process.execPath, [cli, root, input, output], { encoding: 'utf8' });
  }
  return { front, keys, output, draw, value };
}

test('the first page orders five parts and only links found parts to their own proof', async t => {
  const { front, keys, draw, output, value } = await fixture(t);
  front.description += ` Sample ${value}.`;
  const result = await draw(page([keys, missing[3], missing[2], missing[1], front]));
  assert.equal(result.status, 0, result.stderr);
  const html = await readFile(output, 'utf8');
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/u)[1];
  assert.match(main, /<h2>What this project has<\/h2>/u);
  const positions = titles.map(title => main.indexOf(`>${title}<`));
  assert.ok(positions.every((position, i) => position >= 0 && (!i || position > positions[i - 1])));
  for (const title of ['backend', 'API', 'database']) assert.ok(main.includes(`This project has no ${title}.`));
  const links = [...main.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gu)].map(match => match[0]);
  const panels = [...html.matchAll(/<aside\b[^>]*>[\s\S]*?<\/aside>/gu)].map(match => match[0]);
  assert.equal(links.length, 2);
  assert.equal(panels.length, 2);
  for (const [i, card] of [front, keys].entries()) {
    const panelId = links[i].match(/href="#([^"]+)"/u)[1];
    const cardId = links[i].match(/id="([^"]+)"/u)[1];
    const panel = panels.find(markup => markup.includes(`id="${panelId}"`));
    assert.ok(links[i].includes(card.title) && links[i].includes(card.file));
    assert.ok(panel.includes(`href="#${cardId}"`) && panel.includes(card.file) && panel.includes(card.title));
  }
  assert.ok(links[0].includes('Shows the paint palette. Sample [hidden].'));
  assert.ok(links[1].includes(keys.description));
  assert.match(links[0], /lines 1–2/u);
  assert.match(links[1], /line 1/u);
  assert.match(panels[0], /1<\/span><code>draw\("palette"\);<\/code>/u);
  assert.match(panels[0], /2<\/span><code>show\("paint"\);<\/code>/u);
  assert.match(panels[1], /1<\/span><code>const password = "\[hidden\]";<\/code>/u);
  assert.match(panels[1], /Secret letters were hidden/u);
  assert.ok(!html.includes(value));
});

test('five missing parts draw five plain absence messages and no links or panels', async t => {
  const { draw, output } = await fixture(t);
  const result = await draw(page(missing));
  assert.equal(result.status, 0, result.stderr);
  const html = await readFile(output, 'utf8');
  assert.equal((html.match(/<span class="card-description">This project has no /gu) ?? []).length, 5);
  assert.doesNotMatch(html.slice(html.indexOf('</header>')), /<a\b|<aside\b|<button\b|tabindex=/u);
});

test('invalid first-page lists give numbered reasons and leave no diagram', async t => {
  const { front, draw, output, value } = await fixture(t);
  const withFront = card => page([card, ...missing.slice(1)]);
  const cases = [
    [page([...missing, { title: value, status: 'missing' }]), /five parts/iu],
    [page([...missing, missing[4]]), /more than once|duplicate|twice/iu],
    [page(missing.slice(1)), /missing.*Frontend|Frontend.*missing/iu],
    [withFront({ ...front, file: undefined }), /file/iu],
    [withFront({ ...front, file: 'no-file.mjs' }), /no-file\.mjs/u],
    [withFront({ ...front, endLine: 3 }), /line 3/u],
    [withFront({ ...front, status: 'maybe' }), /found.*missing|missing.*found/iu],
    [withFront({ ...front, lines: ['made-up excerpt'] }), /fields/iu],
    [withFront({ ...missing[0], file: front.file }), /fields/iu],
    [{ ...page(missing), part: { name: 'Other page', cards: [] } }, /part|overview|first page/iu],
  ];
  for (const [list, reason] of cases) {
    const result = await draw(list);
    assert.equal(result.status, 1);
    assert.match(result.stderr, reason);
    const lines = result.stderr.trim().split('\n');
    assert.ok(lines.every((line, i) => line.startsWith(`${i + 1}. `)), result.stderr);
    assert.ok(!result.stderr.includes(value));
    await assert.rejects(readFile(output), { code: 'ENOENT' });
  }
});

test('older part lists still draw the original flow and mask copied evidence', async t => {
  const { front, keys, draw, output, value } = await fixture(t);
  const cards = [front, keys].map(({ status, ...card }) => card);
  const result = await draw({ project: 'Paint box', part: { name: 'What this project has', cards } });
  assert.equal(result.status, 0, result.stderr);
  const html = await readFile(output, 'utf8');
  assert.match(html, /<div class="flow"><div class="card-row">/u);
  assert.match(html, /<a class="card last-card" id="card-2" href="#panel-2">/u);
  assert.match(html, /const password = "\[hidden\]";/u);
  assert.ok(!html.includes(value));
  assert.ok(!html.match(/<main>[\s\S]*?<\/main>/u)[0].includes(front.description));
});

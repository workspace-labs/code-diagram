import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { changedReaderInput, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const body = factor => ['export function priceFor(n) {', '  return n * ' + factor + ';', '}'];
const reply = '  res.json({ price: priceFor(2) });';

async function shop(t, sources) {
  const root = await mkdtemp(path.join(tmpdir(), 'price-masks-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const put = (file, rows) => writeFile(path.join(project, file), rows.join('\n'));
  const cards = [];
  for (const [file, lines] of Object.entries(sources)) {
    await put(file, lines);
    cards.push({ title: 'Part ' + (cards.length + 1), description: 'Sets the price.', file, startLine: 1, endLine: lines.length });
  }
  const model = await readDiagram(project, { project: 'Shop', part: { name: 'Shop parts', cards } });
  const file = name => path.join(root, name + '.html');
  for (const look of diagramLooks(file('draw'))) {
    await writeFile(path.join(root, look.filename), await renderPage(model, undefined, [], look));
  }
  const looks = name => Promise.all(diagramLooks(file(name)).map(look => readFile(path.join(root, look.filename), 'utf8')));
  const mark = (from, to, agreed) => markDiagram(project, file(from), file(to), agreed);
  const packet = async name => JSON.parse(await changedReaderInput(project, file(name)));
  return { put, looks, mark, packet };
}

function assertPrivate(output, needles) {
  for (const needle of needles) assert.equal(output.includes(needle), false, 'test private text appeared in an output');
}

for (const named of [true, false]) {
  test('N1: an empty query value leaves the response and closing brace readable, ' + (named ? 'key' : 'ordinary name'), async t => {
    const setting = named ? 'KEY' : 'route';
    const value = '/orchidVat';
    const client = ['function load() {', "  const " + setting + " = '" + value + "';",
      "  return fetch('/api/price?" + setting + "=' + " + setting + ').then(r => r.json());', '}'];
    const f = await shop(t, { 'client.js': client, 'reply.js': [reply], 'price.js': body(5) });
    for (const html of await f.looks('draw')) {
      assert.ok(html.includes('<code>' + reply + '</code>'), 'ordinary reply is visible');
      assert.ok(html.includes('<code>}</code>'), 'ordinary closing brace is visible');
      if (named) assertPrivate(html, [value, 'orchidV', 'chidVat']);
      else assert.ok(html.includes(value));
    }
    await f.put('price.js', body(6));
    await f.mark('draw', 'marked');
    const [reader] = await f.packet('marked');
    assert.deepEqual(reader.lines, body(6));
    if (named) assertPrivate(JSON.stringify(reader), [value, 'orchidV', 'chidVat']);
  });
}

test('S29-03: a proven short private value leaves the independent arithmetic change readable', async t => {
  const f = await shop(t, { '.env': ['PRICE_KEY=ox'], 'price.js': body(5) });
  await f.put('price.js', body(6));
  await f.mark('draw', 'marked');
  assert.deepEqual((await f.packet('marked'))[0].lines, body(6));
  for (const html of await f.looks('marked')) {
    assert.ok(html.includes('<code>  return n * 6;</code>'));
    assert.ok(html.includes('PRICE_KEY=[hidden]'));
  }
});

test('S29-03 control: a rotated setting and a repeated former value stay private through applying a reading', async t => {
  const old = '/orchidVat';
  const next = '/violetPot';
  const f = await shop(t, { 'setting.js': ["const KEY = '" + old + "';"], 'price.js': body(5) });
  await f.put('setting.js', ["const KEY = '" + next + "';"]);
  await f.put('price.js', ['export function priceFor(n) {', "  return '" + old + "';", '}']);
  await f.mark('draw', 'marked');
  const readers = await f.packet('marked');
  assert.equal(readers.length, 2);
  assert.match(readers.find(r => r.file === 'price.js').lines[1], /\[hidden\]/u);
  const needles = [old, next, 'orchidV', 'chidVat', 'violetP', 'oletPot'];
  assertPrivate(JSON.stringify(readers), needles);
  await f.mark('marked', 'applied', readers.map(({ card, fingerprint }) => ({ card, fingerprint })));
  for (const stage of ['draw', 'marked', 'applied']) {
    for (const html of await f.looks(stage)) {
      assertPrivate(html, needles);
      assertPrivate(html.match(/<template id="source-comparison">([^<]*)<\/template>/u)[1], needles);
    }
  }
});

test('S29-03: after rereading a changed public comment, an unchanged setting leaves the next price edit readable', async t => {
  const f = await shop(t, { '.env': ['PRICE_KEY=ox # morning', '# old comment'], 'price.js': body(5) });
  await f.put('.env', ['PRICE_KEY=ox # afternoon', '# new comment']);
  await f.mark('draw', 'first');
  const agreed = (await f.packet('first')).map(({ card, fingerprint }) => ({ card, fingerprint }));
  assert.equal(agreed.length, 1);
  await f.mark('first', 'applied', agreed);
  await f.put('price.js', body(6));
  await f.mark('applied', 'next');
  assert.deepEqual((await f.packet('next'))[0].lines, body(6));
  for (const html of await f.looks('next')) {
    assert.ok(html.includes('PRICE_KEY=[hidden] # afternoon'));
    assert.ok(html.includes('<code>  return n * 6;</code>'));
  }
});

test('N1 control: an adjacent quoted setting and concatenated private pieces stay hidden', async t => {
  const first = 'orchidVat';
  const second = 'violetPot';
  const f = await shop(t, { 'client.js': [
    "const path = '/?key='; const KEY = '" + first + "';",
    "const authorization = 'Bearer ' + '" + second + "';",
    "use('" + first + "', '" + second + "');",
  ], 'price.js': body(5) });
  for (const html of await f.looks('draw')) {
    assertPrivate(html, [first, second, 'orchidV', 'chidVat', 'violetP', 'oletPot']);
  }
});

test('S29-03 control: a value first repeated after its setting was rotated and reread stays private', async t => {
  const first = '/orchidVat';
  const next = '/violetPot';
  const f = await shop(t, { 'setting.js': ["const KEY = '" + first + "';"], 'price.js': body(5) });
  await f.put('setting.js', ["const KEY = '" + next + "';"]);
  await f.mark('draw', 'rotate');
  const agreed = (await f.packet('rotate')).map(({ card, fingerprint }) => ({ card, fingerprint }));
  assert.equal(agreed.length, 1);
  await f.mark('rotate', 'applied', agreed);
  await f.put('price.js', [body(5)[0], "  return '" + first + "';", '}']);
  await f.mark('applied', 'next');
  const packet = await f.packet('next');
  assert.match(packet[0].lines[1], /\[hidden\]/u);
  const needles = [first, next, 'orchidV', 'chidVat', 'violetP', 'oletPot'];
  assertPrivate(JSON.stringify(packet), needles);
  for (const html of await f.looks('next')) assertPrivate(html, needles);
});

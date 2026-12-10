import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { brotliDecompressSync } from 'node:zlib';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const refusal = 'This drawing now contains words the project identifies as secret. Draw a fresh diagram before sharing it.';
const query = value => "fetch('/url?token=' + '" + value + "');";
const proof = { file: 'view.js', startLine: 1, endLine: 1 };
const recordPattern = /(<template id="source-comparison">)([^<]+)(<\/template>)/u;

function list(owner) {
  const screens = ['First', 'Next'].map(id => ({ id, title: id, description: 'Shows details.', proof }));
  const frontend = { screens, arrows: [{ from: 'First', to: 'Next', label: 'Continue', proof }], shared: [], pages: [] };
  const pages = { frontend };
  if (owner) pages.boards = { frontend: { lanes: [{ name: 'Group 1', columns: [['First'], ['Next']] }] } };
  return { project: 'Widget', overview: { cards: [
    { title: 'Frontend', description: 'Runs screens.', status: 'found', ...proof },
    ...['Backend', 'API', 'Database', 'Keys and secrets'].map(title => ({ title, status: 'missing' })),
  ] }, pages };
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'heading-origin-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'source');
  await mkdir(project);
  const source = (line, hasQuery, value = '1') => writeFile(path.join(project, proof.file), line + '\n' + (hasQuery ? query(value) + '\n' : ''));
  const draw = async (folderName, spec) => {
    const folder = path.join(root, folderName);
    await mkdir(folder);
    const model = await readDiagram(project, spec);
    const file = path.join(folder, 'diagram.html');
    for (const look of diagramLooks(file)) {
      const html = await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look);
      await writeFile(path.join(folder, look.filename), html);
    }
    return file;
  };
  return { root, project, source, draw };
}

async function refuses(project, file) {
  const folder = path.dirname(file);
  const before = (await readdir(folder)).sort();
  const message = error => error.message === refusal;
  await assert.rejects(markDiagram(project, file, path.join(folder, 'mark.html')), message);
  await assert.rejects(changedReaderInput(project, file), message);
  await assert.rejects(markDiagram(project, file, path.join(folder, 'apply.html'), []), message);
  assert.deepEqual((await readdir(folder)).sort(), before);
}

test('0.5.0: Group 1 from either list has the same released bytes and refuses all sharing commands', async t => {
  const f = await fixture(t);
  await f.source('render();', true);
  // The 0.5.0 writer produced the same four hashes for the default and explicit lists above.
  // The archive stores one copy per matching pair, with the skill's bundled fonts factored out.
  const bundle = await readFile(new URL('./fixtures/v0.5.0-group.json.br', import.meta.url));
  const archived = JSON.parse(brotliDecompressSync(bundle));
  assert.equal(archived.length, 4);
  for (const folderName of ['automatic', 'owner']) {
    const folder = path.join(f.root, folderName);
    await mkdir(folder);
    for (const { name, html, sha256 } of archived) {
      let released = html;
      for (const font of ['PatrickHand.ttf', 'Outfit.woff2']) {
        const bytes = await readFile(new URL('../assets/fonts/' + font, import.meta.url), 'base64');
        released = released.replaceAll('{{' + font + '}}', bytes);
      }
      assert.equal(createHash('sha256').update(released).digest('hex'), sha256);
      assert.ok(released.includes('>Group 1<'));
      await writeFile(path.join(folder, name), released);
    }
    const file = path.join(folder, 'diagram.html');
    await checkDiagram(f.project, file);
    await refuses(f.project, file);
  }
});

for (const knownAtDraw of [true, false]) {
  test('fresh Group 1: the source of the heading decides when the secret is ' + (knownAtDraw ? 'present at draw' : 'introduced later'), async t => {
    const f = await fixture(t);
    await f.source('render();', knownAtDraw);
    const automatic = await f.draw('automatic', list(false));
    const owner = knownAtDraw ? undefined : await f.draw('owner', list(true));
    assert.ok((await readFile(automatic, 'utf8')).includes('>Group 1<'));
    if (owner) assert.ok((await readFile(owner, 'utf8')).includes('>Group 1<'));
    await f.source('renderNext();', true);
    const marked = path.join(path.dirname(automatic), 'marked.html');
    await markDiagram(f.project, automatic, marked);
    const packet = JSON.parse(await changedReaderInput(f.project, marked));
    assert.ok(packet.length > 0 && packet.every(box => box.lines.includes('renderNext();')));
    const applied = path.join(path.dirname(automatic), 'applied.html');
    await markDiagram(f.project, marked, applied, packet.map(({ card, fingerprint }) => ({ card, fingerprint })));
    for (const set of [marked, applied]) {
      for (const { filename } of diagramLooks(set)) {
        assert.ok((await readFile(path.join(path.dirname(set), filename), 'utf8')).includes('>Group 1<'));
      }
    }
    if (owner) {
      await checkDiagram(f.project, owner);
      await refuses(f.project, owner);
    }
  });
}

// Keep the price shop's two named paths and its screen-to-server evidence. Changing
// a cited line gives the reader real work, so an empty packet cannot pass the test.
function priceShop() {
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    ['Frontend', 'Backend'].includes(title)
      ? { title, description: 'Shows the price.', status: 'found', ...proof }
      : { title, status: 'missing' });
  const frontend = { screens: [{ id: 'price', title: 'Price', description: 'Shows the price from the server.', proof }],
    arrows: [], shared: [], pages: [] };
  const backend = { nodes: [
    { id: 'route', kind: 'step', title: 'Receive the price request', proof },
    { id: 'reply', kind: 'end', title: 'Send the price', proof },
  ], paths: [{ name: 'Get the price', steps: ['route'], ends: ['reply'] }] };
  const endToEnd = { paths: [{ name: 'Get the price', boxes: ['frontend.1', 'backend.1', 'backend.2'] }],
    links: [{ from: 'frontend.1', to: 'backend.1', proof }] };
  return { project: 'Price shop', overview: { cards }, pages: { frontend, backend, endToEnd } };
}

const slotValue = 'Qm4Zp8Lk2Wx6';
for (const [label, value, page] of [
  ['backend path name', slotValue, 'backend'],
  ['end-to-end path name', slotValue, 'endToEnd'],
  ['owner-typed Group 1', '1'],
  ['price shop with the article the', 'the'],
]) {
  test('S29-08: a freshly masked heading can be marked, exported and applied: ' + label, async t => {
    const f = await fixture(t);
    const spec = value === '1' ? list(true) : priceShop();
    if (page) spec.pages[page].paths[0].name += ' ' + value;
    const heading = page ? spec.pages[page].paths[0].name : value === '1' ? 'Group 1' : 'Get the price';
    const masked = heading.replace(value, '[hidden]');
    const before = "showPrice('" + value + "');";
    const after = "updatePrice('" + value + "');";
    await f.source(before, true, value);
    const original = await f.draw('original', spec);
    // The number and article legitimately occur in generated HTML and fingerprints.
    // Look for their owner-written contexts; the unique slot value can be checked everywhere.
    const prohibited = [heading, before, after];
    if (page) prohibited.push(value);
    if (value === 'the') prohibited.push('Shows the price', 'from the server', 'Receive the price', 'Send the price');
    function assertPrivate(text, where) {
      for (const phrase of prohibited) assert.ok(!text.includes(phrase), where + ' contains ' + phrase);
    }
    async function inspect(file) {
      const looks = diagramLooks(file);
      assert.equal(looks.length, 4);
      for (const look of looks) {
        const html = await readFile(path.join(path.dirname(file), look.filename), 'utf8');
        const record = JSON.parse(html.match(recordPattern)[2].replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
        assertPrivate(html, look.filename);
        assertPrivate(JSON.stringify(record), look.filename + ' record');
        assert.ok(html.includes('>' + masked + '<'), look.filename + ' must retain the masked heading');
      }
    }
    await inspect(original);
    await f.source(after, true, value);
    const marked = path.join(f.root, 'marked.html');
    await markDiagram(f.project, original, marked);
    await inspect(marked);
    const packet = await changedReaderInput(f.project, marked);
    assertPrivate(packet, 'reader packet');
    const readers = JSON.parse(packet);
    assert.ok(readers.length > 0);
    for (const box of readers) assert.deepEqual(box.lines, ["updatePrice('[hidden]');"]);
    const applied = path.join(f.root, 'applied.html');
    const message = await markDiagram(f.project, marked, applied, readers.map(({ card, fingerprint }) => ({ card, fingerprint })));
    assert.match(message, /0 boxes remain CHANGED/u);
    await inspect(applied);
  });
}

test('editing only the origin record to claim an owner heading was tool-made invalidates the drawing', async t => {
  const f = await fixture(t);
  await f.source('render();', false);
  const automatic = await f.draw('automatic', list(false));
  const owner = await f.draw('owner', list(true));
  const autoHtml = await readFile(automatic, 'utf8');
  const supplied = await readFile(owner, 'utf8');
  const autoRecord = JSON.parse(autoHtml.match(recordPattern)[2]);
  assert.ok(autoRecord.wordOrigins, 'fresh drawings must record the origin');
  const edited = supplied.replace(recordPattern, (_, open, json, close) => {
    const record = JSON.parse(json);
    assert.notDeepEqual(record.wordOrigins, autoRecord.wordOrigins);
    record.wordOrigins = autoRecord.wordOrigins;
    return open + JSON.stringify(record) + close;
  });
  await writeFile(owner, edited);
  await f.source('render();', true);
  const changedFile = /This diagram file was changed after it was drawn/u;
  await assert.rejects(checkDiagram(f.project, owner), changedFile);
  const folder = path.dirname(owner);
  const before = (await readdir(folder)).sort();
  await assert.rejects(markDiagram(f.project, owner, path.join(folder, 'marked.html')), changedFile);
  assert.deepEqual((await readdir(folder)).sort(), before);
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const proof = { file: 'palette.txt', startLine: 1, endLine: 1 };
const routes = [1, 2, 3].map(n => ({
  name: 'Choose shade ' + n,
  boxes: ['api.' + n + '.caller', 'frontend.' + n, 'backend.1',
    ...(n === 3 ? ['backend.1.no'] : ['backend.2', 'database.1'])],
}));
const link = (from, to) => ({ from, to, proof });

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'end-page-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(path.join(folder, proof.file), 'Read the selected shade.\n');
  const overview = { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Keys and secrets' ? { title, status: 'missing' } :
      { title, status: 'found', description: 'Read the shade.', ...proof }) };
  const frontend = { arrows: [], shared: [], pages: [], screens: routes.map((p, i) => ({
    id: String(i), title: 'Shade ' + (i + 1), description: 'Choose a shade.', proof,
  })) };
  const api = routes.map((p, i) => ({
    proof, caller: { title: 'Reader' }, door: { title: 'GET /shade/' + i, description: 'Read the shade.' },
    noCheck: { title: 'Open' }, returns: { title: 'Shade' },
  }));
  const backend = { nodes: [
    { id: 'check', kind: 'question', title: 'In the palette?', no: { title: 'Missing', proof }, proof },
    { id: 'success', kind: 'end', title: 'Shade selected', proof },
  ], paths: [{ name: 'Choose a shade', steps: ['check'], ends: ['success'] }] };
  const database = { sheets: [{ id: 'palette', name: 'Palette', columns: [{ name: 'shade', meaning: 'Colour' }], proof }], links: [] };
  const links = routes.flatMap(({ boxes }) => [link(boxes[0], boxes[1]), link(boxes[1], boxes[2])]);
  links.push(link('backend.2', 'database.1'));
  const list = { project: 'Colours', overview, pages: { frontend, api, backend, database, endToEnd: { paths: routes, links } } };
  return { folder, list, draw: (style = 'clean') => readDiagram(folder, list).then(model => renderPage(model, undefined, [], { style })) };
}

test('End to end closes the scrolling file and shares its part-page panels', async t => {
  const { list, draw } = await fixture(t);
  const html = await draw();
  const finalPage = html.slice(html.indexOf('class="diagram-page end-page"'), html.indexOf('</main>'));
  assert.match(finalPage, /End to end<\/h2>/u);
  assert.match(finalPage, /6 of 6/u);
  assert.doesNotMatch(html, /<script\b|(?:src|href)="https?:/iu);
  const copies = [...finalPage.matchAll(/href="#end-(panel-\d+)"/gu)].map(match => match[1]);
  assert.equal(copies.length, 10);
  assert.equal(new Set(copies).size, copies.length);
  const crossPageWire = finalPage.match(/<g\b[^>]*data-from="frontend\.1"[^>]*data-to="backend\.1"[^>]*>/u)?.[0];
  assert.ok(crossPageWire, 'the cross-page arrow reaches the question');
  for (const mark of ['data-file="palette.txt"', 'data-start-line="1"', 'data-end-line="1"']) {
    assert.ok(crossPageWire.includes(mark), 'the standalone arrow keeps its checked evidence range');
  }
  delete list.pages.endToEnd;
  const previous = await draw();
  // The arrow records after the panels belong to the End to end page.
  const panels = drawing => drawing.slice(drawing.indexOf('<aside class="panel"'), drawing.indexOf('<template id="source-comparison">'));
  assert.equal(panels(html).replace(/<a class="close end-close"[^>]*>×<\/a>/gu, ''), panels(previous));
  for (const id of copies) assert.ok(previous.includes('href="#' + id + '"'));
});

test('a single backend journey draws just its server band', async t => {
  const { list, draw } = await fixture(t);
  list.pages.endToEnd = { paths: [{ name: 'Select a shade', boxes: ['backend.1', 'backend.2'] }] };
  const html = await draw();
  const end = html.slice(html.indexOf('class="diagram-page end-page"'), html.indexOf('</main>'));
  assert.match(end, /data-band="server"/u);
  assert.doesNotMatch(end, /data-band="(?:people|screens|saved)"/u);
});

test('a journey back to its screen keeps the question outcomes together, with yes before no', async t => {
  const { list, draw } = await fixture(t);
  list.pages.endToEnd = {
    paths: [{ name: 'Pick', boxes: ['frontend.1', 'backend.1', 'backend.2'] },
      { name: 'Pick again', boxes: ['backend.1', 'frontend.1'] }],
    links: [link('frontend.1', 'backend.1'), link('backend.1', 'frontend.1')],
  };
  const html = await draw();
  const labels = new Map([...html.matchAll(/<h2 id="(name-\d+)">([^<]+)<\/h2>/gu)].map(m => [m[1], m[2]]));
  const branches = [...html.matchAll(/role="img" aria-labelledby="(name-\d+) end-relation-(\w+) (name-\d+)"/gu)];
  assert.deepEqual(branches.map(([, from, outcome, to]) => [labels.get(from), outcome, labels.get(to)]), [
    ['Shade 1', 'go', 'In the palette?'], ['In the palette?', 'yes', 'Shade selected'],
    ['In the palette?', 'yes', 'Shade 1'], ['In the palette?', 'no', 'Missing'],
  ]);
});

test('a journey through a simple door shows only the marks it uses', async t => {
  const { list, draw } = await fixture(t);
  list.pages.endToEnd = { paths: [{ name: 'Read a shade', boxes: ['api.1.caller', 'api.1.door'] }] };
  const html = await draw();
  const legend = html.match(/<ul class="end-key"[^>]*>([\s\S]*?)<\/ul>/u)[1];
  const entries = [...legend.matchAll(/<\/i>([^<]*)<\/li>/gu)].map(m => m[1]);
  assert.deepEqual(entries, ['step', 'goes on']);
});

test('a final page cannot silently omit the frontend and backend marked found on its overview', async t => {
  const { list, draw } = await fixture(t);
  delete list.pages.frontend;
  delete list.pages.backend;
  list.pages.endToEnd = { paths: [{ name: 'Read a shade', boxes: ['api.1.caller', 'api.1.door'] }] };
  await assert.rejects(draw(), /1\. The first page shows Frontend as found[^\n]*\n2\. The first page shows Backend as found/u);
});

// Executed by the outer measurement page. The diagram's own frame has scripts disabled.
function inspect(frame) {
  const doc = frame.contentDocument;
  const main = doc.querySelector('main');
  const end = doc.querySelector('.end-page');
  const all = (query, root = end) => [...root.querySelectorAll(query)];
  const opacity = el => Number(frame.contentWindow.getComputedStyle(el).opacity);
  const cards = all('a.end-card');
  const visibleWires = all('.end-wire').filter(el => el.getBoundingClientRect().height || el.getBoundingClientRect().width);
  const obstacles = cards.map(el => ({ name: el.dataset.ref, rect: el.getBoundingClientRect() }));
  const words = all('.end-band h3, .end-wire text, .end-answer').filter(el => el.getBoundingClientRect().width);
  for (const el of words) {
    const range = doc.createRange();
    range.selectNodeContents(el);
    obstacles.push({ name: el.textContent, rect: range.getBoundingClientRect() });
  }
  const collisions = [];
  for (const line of visibleWires.flatMap(group => [...group.querySelectorAll('.end-line')])) {
    const group = line.closest('.end-wire');
    const transform = line.getScreenCTM();
    const distance = line.getTotalLength();
    for (let i = 1; i < distance; i += 2) {
      const { x, y } = line.getPointAtLength(i).matrixTransform(transform);
      const hit = obstacles.find(({ rect }) => x > rect.left + 1 && x < rect.right - 1 &&
        y > rect.top + 1 && y < rect.bottom - 1);
      if (hit) { collisions.push(group.dataset.from + ' to ' + group.dataset.to + ' crosses ' + hit.name); break; }
    }
  }
  const cardByRef = Object.fromEntries(cards.map(el => [el.dataset.ref, el]));
  const apiReaders = all('.lm-api .lane-track > .lane-node:first-child a', main);
  const originalReaders = apiReaders.every((reader, i) => '#end-' + reader.hash.slice(1) === cardByRef['api.' + (i + 1) + '.caller'].hash);
  end.scrollIntoView({ block: 'start' });
  const before = main.scrollTop;
  const states = all('input[type=radio]').map(radio => {
    radio.labels[0].click();
    return {
      label: radio.labels[0].textContent.trim(), checked: radio.checked,
      top: main.scrollTop, outside: opacity(apiReaders[0]),
      lit: cards.filter(el => opacity(el) === 1).map(el => el.dataset.ref).sort(),
      litWires: visibleWires.filter(el => opacity(el) === 1).map(el => el.dataset.from + ' ' + el.dataset.to).sort(),
    };
  });
  // The last button is Where it stops. Open a faded caller with its own title-twin on each other API row.
  const faded = cardByRef['api.2.caller'];
  faded.click();
  const target = doc.querySelector(':target')?.closest('.panel');
  return {
    headerTop: doc.querySelector('header').getBoundingClientRect().top,
    panelBelowTitle: target?.getBoundingClientRect().top >= doc.querySelector('header').getBoundingClientRect().bottom,
    bands: all('[data-band]').map(el => el.dataset.band), states, before, originalReaders, collisions,
    width: frame.contentWindow.innerWidth, contentWidth: main.scrollWidth,
    open: target?.id === apiReaders[1].hash.slice(1) && target?.getClientRects().length > 0 &&
      target.querySelector('code')?.textContent === 'Read the selected shade.',
  };
}

test('Chrome operates all path filters and a faded duplicate-title card with diagram scripts disabled', {
  skip: process.env.BROWSER_BIN ? false : 'Set BROWSER_BIN to a local Chromium executable.',
}, async t => {
  const { folder, draw } = await fixture(t);
  const views = [];
  for (const style of ['clean', 'by-hand']) {
    await writeFile(path.join(folder, style + '.html'), await draw(style));
    for (const width of [1512, 390]) views.push({ style, width });
  }
  const harness = path.join(folder, 'probe.html');
  const frames = views.map(({ width, style }) => '<iframe sandbox="allow-same-origin" width="' + width +
    '" height="900" src="' + style + '.html"></iframe>').join('');
  await writeFile(harness, '<!doctype html>' + frames + '<pre id="result"></pre><script>onload=async()=>{try{' +
    'await Promise.all([...document.querySelectorAll("iframe")].map(f=>f.contentDocument.fonts.ready));' +
    'document.querySelector("pre").textContent=JSON.stringify(Array.from(document.querySelectorAll("iframe"),' +
    inspect.toString() + '));}catch(e){document.querySelector("pre").textContent=e.message;}}</script>');
  const result = spawnSync(process.env.BROWSER_BIN, [
    '--headless', '--disable-background-networking', '--disable-component-update', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--disable-sync',
    '--allow-file-access-from-files', '--virtual-time-budget=10000', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--user-data-dir=' + path.join(folder, 'profile'), '--dump-dom', pathToFileURL(harness).href,
  ], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const raw = result.stdout.match(/<pre id="result">([^<]*)<\/pre>/u)?.[1];
  assert.ok(raw?.startsWith('['), raw || 'browser returned no measurements');
  const snapshots = JSON.parse(raw);
  const pairs = ids => ids.slice(1).map((id, i) => ids[i] + ' ' + id);
  const every = values => [...new Set(values)].sort();
  const allBoxes = every(routes.flatMap(p => p.boxes));
  const allEdges = every(routes.flatMap(p => pairs(p.boxes)));
  assert.deepEqual(snapshots.map(s => s.width), views.map(view => view.width));
  for (const page of snapshots) {
    assert.deepEqual(page.bands, ['people', 'screens', 'server', 'saved']);
    assert.deepEqual(page.collisions, [], 'painted arrows clear the cards and words');
    assert.ok(page.open && page.originalReaders, 'each copy opens the exact original, even when faded');
    assert.ok(page.contentWidth <= page.width && page.before > 0);
    assert.ok(page.panelBelowTitle, 'the compact card opens its panel under the title bar');
    assert.equal(page.headerTop, 0, 'the title bar stays in view after opening a compact card');
    assert.deepEqual(page.states.map(s => s.label), ['Everything', ...routes.map(p => p.name), 'Where it stops']);
    assert.deepEqual(page.states.map(s => s.lit), [allBoxes, ...routes.map(p => [...p.boxes].sort()), ['backend.1', 'backend.1.no']]);
    assert.deepEqual(page.states.map(s => s.litWires), [allEdges, ...routes.map(p => pairs(p.boxes).sort()), ['backend.1 backend.1.no']]);
    for (const state of page.states) {
      assert.ok(state.checked);
      assert.equal(state.top, page.before, 'selecting a path preserves the scroll position');
      assert.equal(state.outside, 1, 'the original stays lit');
    }
  }
});

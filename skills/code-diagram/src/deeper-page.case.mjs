import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const parts = { frontend: 'Frontend', backend: 'Backend', api: 'API', database: 'Database', keys: 'Keys and secrets' };
const stamp = { date: '2026-01-07', commit: '0'.repeat(40), shortCommit: '0000000', dirty: false };
const proof = { file: 'tokens.js', startLine: 1, endLine: 1 };
const first = { name: 'mixPigment', description: 'Mixes the pigment.', startLine: 1, endLine: 1 };
const long = { name: 'readPigment', description: 'Reads the saved pigment.', startLine: 2, endLine: 16 };
const last = { name: 'storePigment', description: 'Stores a pigment.', startLine: 1, endLine: 1 };
const groups = [{ file: proof.file, functions: [first, long] }, { file: 'store.js', functions: [last] }];
const source = [
  'function mixPigment() { return 1; }',
  'function readPigment() {',
  ...Array.from({ length: 12 }, (_, i) => '  // source line ' + (i + 3)),
  '  return 1;',
  '}',
];

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'deeper-page-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(path.join(folder, proof.file), source.join('\n'));
  await writeFile(path.join(folder, 'store.js'), 'function storePigment() { return 1; }');
  const box = title => ({ title, description: 'Select a pigment.', proof });
  const pages = {
    frontend: { screens: [{ id: 'top', ...box('Colours') }], arrows: [], shared: [], pages: [] },
    backend: { nodes: [{ id: 'mix', kind: 'step', ...box('Mix') }, { id: 'send', kind: 'end', ...box('Send') }],
      paths: [{ name: 'Mix colours', steps: ['mix'], ends: ['send'] }] },
    api: [{ proof, caller: box('Painter'), door: box('GET /pigment'), returns: box('Pigment'), noCheck: box('Open') }],
    database: { sheets: [{ id: 'ink', name: 'Ink', columns: [{ name: 'shade', meaning: 'Colour' }], proof }], links: [] },
    keys: [{ proof, key: box('INK'), location: box('Settings'), uses: box('Palette') }],
    endToEnd: { paths: [{ name: 'Mix colours', boxes: ['backend.1', 'backend.2'] }] },
  };
  const overview = { cards: Object.values(parts).map(title => ({ title, status: 'found', description: 'Mix colours.', ...proof })) };
  const list = { project: 'Pigments', overview, pages };
  const draw = async (agreed = []) => renderPage(await readDiagram(folder, list), stamp, agreed);
  return { folder, list, pages, draw };
}

function entries(html) {
  return [...html.matchAll(/<aside\b[^>]*\bid="panel-(\d+)"[^>]*data-fingerprint="([\da-f]{64})"[^>]*>/gu)]
    .map(([, card, fingerprint]) => ({ card: Number(card), fingerprint }));
}

function pageSections(html) {
  return html.slice(html.indexOf('<main'), html.indexOf('</main>')).split(/(?=<section class="diagram-page)/u).slice(1);
}

test('the earlier seven-page diagram preserves all content and shares its original panels', async t => {
  const { draw } = await fixture(t);
  const html = await draw();
  assert.equal(pageSections(html).length, 7);
  // Recorded at 519d484. The five redesigned sections may change while the
  // overview, End to end and every original numbered agreement stay stable.
  // Changed for review finding F02: a part-page box's fingerprint now also
  // holds its role on the board and what it belongs to, so an agreement cannot
  // survive a role change or a move to another door, sheet, key or question.
  // Changed again in rounds 3 and 4: what a box belongs to is known by the
  // owner's name tag, title, words, file and line text, so two owners with one
  // title stay apart and an owner pushed down by an edit keeps its children.
  // F13 adds the accessible connection list to the End to end section.
  const sections = pageSections(html);
  const protectedEvidence = JSON.stringify([sections[0], sections.at(-1), entries(html)]);
  assert.equal(createHash('sha256').update(protectedEvidence).digest('hex'),
    'a58e706d73c94a5156da059b496788b233ca903bb8108ecf77167ff2545a4303');
});

for (const [kind, title] of Object.entries(parts)) {
  test(title + ' can open one level, in place, with original panels and working function proofs', async t => {
    const { pages, draw } = await fixture(t);
    const old = entries(await draw());
    const before = await draw(old);
    pages.deeper = { [kind]: groups };
    const html = await draw(old);
    const sections = pageSections(html);
    const titles = ['What this project has', ...Object.values(parts), 'End to end'];
    const deeperIndex = titles.indexOf(title) + 1;
    titles.splice(deeperIndex, 0, title + ' · deeper');
    assert.deepEqual(sections.map(s => s.match(/<h2 id="page-\d+">([^<]*)<\/h2>/u)[1]), titles);
    sections.forEach((s, i) => {
      assert.ok(s.includes('class="page-number" aria-hidden="true">' + (i + 1) + '<'));
      assert.ok(s.includes('class="page-position">' + (i + 1) + ' of 8'));
    });
    const originalSections = pageSections(before);
    const body = s => s.slice(s.indexOf('</div>') + 6).trimEnd();
    sections.filter((_, i) => i !== deeperIndex).forEach((s, i) => assert.equal(body(s), body(originalSections[i])));
    const deeper = sections[deeperIndex];
    assert.ok(deeper.includes("Opened on request: the functions that do this part's work, file by file."));
    assert.doesNotMatch(deeper, /<svg|class="[^"]*(wire|arrow)|[→↓]/u);
    const words = [proof.file, first.name, first.description, long.name, long.description, 'store.js', last.name, last.description];
    const positions = words.map(word => deeper.indexOf(word));
    assert.ok(positions.every((v, i) => v >= 0 && (!i || v > positions[i - 1])), 'file and function order');
    const links = [...deeper.matchAll(/<a\b[^>]*href="#(panel-\d+)"[^>]*>([\s\S]*?)<\/a>/gu)];
    assert.equal(links.length, 3);
    links.forEach(([, id, link], i) => {
      assert.match(link, /FILE FOUND ONLY/u);
      const panel = html.split('id="' + id + '"')[1].split('</aside>')[0];
      assert.ok(panel.includes([first, long, last][i].name));
      assert.ok(panel.includes(i === 2 ? 'store.js' : proof.file));
      assert.ok(panel.includes(i === 2 ? 'function storePigment()' : source[i]));
      if (i === 1) {
        assert.match(panel, /15 lines/u);
        assert.equal((panel.match(/class="source-line"/gu) || []).length, 12);
        assert.ok(panel.includes(source[12]) && !panel.includes(source[13]));
      }
    });
    for (const panel of before.matchAll(/<aside\b[\s\S]*?<\/aside>/gu)) assert.ok(html.includes(panel[0]), 'original panel kept');
    assert.ok(html.includes(old.length + ' OF ' + (old.length + 3) + ' CHECKED'));
    const all = entries(html);
    assert.equal(all.length, old.length + 3);
    const checked = await draw(all);
    assert.ok(checked.includes(all.length + ' OF ' + all.length + ' CHECKED'));
    assert.doesNotMatch(pageSections(checked)[deeperIndex], /FILE FOUND ONLY/u);
  });
}

test('a second requested page can be added or removed without expiring the first page agreements', async t => {
  const { pages, draw } = await fixture(t);
  pages.deeper = { keys: groups };
  const earlier = entries(await draw());
  pages.deeper.frontend = groups;
  const withBoth = await draw(earlier);
  assert.ok(withBoth.includes(earlier.length + ' OF ' + (earlier.length + 3) + ' CHECKED'));
  delete pages.deeper.frontend;
  assert.ok((await draw(earlier)).includes(earlier.length + ' OF ' + earlier.length + ' CHECKED'));
  pages.deeper.keys = [{ ...groups[0], functions: [{ ...first, description: 'Another meaning.' }, long] }, groups[1]];
  await assert.rejects(draw(earlier), /agreement.*does not match/iu);
});

test('opening and closing a deeper page preserves every End to end and part board agreement', async t => {
  const { pages, draw } = await fixture(t);
  const boxes = ['backend.1', 'board.inspect', 'backend.2'];
  pages.endToEnd = {
    paths: [{ name: 'Mix colours', boxes }],
    links: [{ from: boxes[0], to: boxes[1], proof }, { from: boxes[1], to: boxes[2], proof }],
    board: {
      cards: [{ id: boxes[1], title: 'Inspect the shade', proof }],
      stages: ['Mix', 'Inspect', 'Send'].map((heading, i) => ({ heading, boxes: [boxes[i]] })),
    },
  };
  pages.boards = {
    api: { side: [{ row: 1, extra: 1 }], extra: [{ title: 'Source of the shade', description: 'Reads the shade.', proof }] },
    keys: { side: [] },
  };
  const earlier = entries(await draw());
  const earlierNumbers = new Set(earlier.map(({ card }) => card));
  pages.deeper = { backend: groups };
  const expanded = await draw(earlier);
  const all = entries(expanded);
  assert.deepEqual(all.filter(({ card }) => earlierNumbers.has(card)), earlier);
  assert.equal(new Set(all.map(({ card }) => card)).size, earlier.length + 3);
  assert.ok(expanded.includes(earlier.length + ' OF ' + (earlier.length + 3) + ' CHECKED'));
  delete pages.deeper;
  assert.deepEqual(entries(await draw(earlier)), earlier);
});

test('invalid deeper targets, proof, empty groups and oversized pages have numbered reasons', async t => {
  const { list, pages, draw } = await fixture(t);
  const single = fn => [{ file: proof.file, functions: [fn] }];
  const attempts = [
    [{ overview: groups }, /part|first page|overview/iu], [{ endToEnd: groups }, /part|end to end/iu],
    [{ api: single({ name: 'mixPigment', description: 'Mixes.' }) }, /line|proof/iu],
    [{ api: single({ ...long, endLine: 17 }) }, /line/iu],
    [{ api: [{ file: 'absent.js', functions: [first] }] }, /file/iu],
    [{ api: [{ ...groups[0], functions: [] }] }, /function/iu],
    [{ api: [{ ...groups[0], functions: Array(25).fill(first) }] }, /fewer files/iu],
    [{ api: Array(13).fill(groups[1]) }, /fewer files/iu],
  ];
  list.overview.cards[3] = { title: 'Database', status: 'missing' };
  delete pages.database;
  attempts.push([{ database: groups }, /found|missing|faded|part page|first page/iu]);
  for (const [deeper, reason] of attempts) {
    pages.deeper = deeper;
    await assert.rejects(draw(), error => {
      assert.match(error.message, reason);
      error.message.split('\n').forEach((line, i) => assert.ok(line.startsWith(i + 1 + '. '), line));
      return true;
    });
  }
});

test('a function panel masks copied secrets and a changed value invalidates its agreement', async t => {
  const { folder, pages, draw } = await fixture(t);
  const letters = ['sample', 'masked', 'value', '57'].join('-');
  const save = value => writeFile(path.join(folder, 'store.js'), 'function storePigment() { const INK = "' + value + '"; return INK; }');
  await save(letters);
  pages.deeper = { backend: [groups[1]] };
  const html = await draw();
  assert.ok(!html.includes(letters));
  assert.ok(html.includes('const INK = "[hidden]";'));
  await save(letters + '1');
  await assert.rejects(draw(entries(html)), /agreement.*does not match/iu);
});

// The harness alone uses JavaScript. The diagram's frame has scripts disabled.
function inspectPhone(frame) {
  const doc = frame.contentDocument;
  const page = [...doc.querySelectorAll('.diagram-page')].find(el => el.querySelector('h2').textContent === 'Backend · deeper');
  const groups = [...page.querySelectorAll('.function-group')];
  const links = [...page.querySelectorAll('a[href^="#panel-"]')];
  const failures = [];
  for (const link of links) {
    link.scrollIntoView({ block: 'center' });
    const bounds = link.getBoundingClientRect();
    if (bounds.left < 0 || bounds.right > frame.contentWindow.innerWidth || link.scrollWidth > link.clientWidth + 1) {
      failures.push('Card overflows: ' + link.id);
    }
    const mark = link.querySelector('.check-mark');
    const rect = mark.getBoundingClientRect();
    const hit = doc.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!link.contains(hit)) failures.push('Mark covered: ' + link.id);
    link.click();
    const target = doc.querySelector(':target');
    if (target?.id !== link.hash.slice(1) || !target.querySelector('code') || !target.getBoundingClientRect().height) {
      failures.push('Panel did not open: ' + link.id);
    }
    target?.querySelector('.close')?.click();
    if (doc.querySelector(':target') !== link) failures.push('Close did not return to ' + link.id);
  }
  return {
    width: frame.contentWindow.innerWidth, content: doc.documentElement.scrollWidth,
    files: groups.map(group => group.querySelector('h3').textContent), cards: links.length, failures,
  };
}

test('function groups, marks and source panels work at phone width', {
  skip: process.env.BROWSER_BIN ? false : 'Set BROWSER_BIN to run the phone check.',
}, async t => {
  const { folder, pages, draw } = await fixture(t);
  pages.deeper = { backend: groups };
  await writeFile(path.join(folder, 'diagram.html'), await draw());
  const harness = path.join(folder, 'phone.html');
  await writeFile(harness, '<!doctype html><iframe width="390" height="844" sandbox="allow-same-origin" src="diagram.html"></iframe>' +
    '<pre id="report"></pre><script>onload=async()=>{const f=document.querySelector("iframe");' +
    'await f.contentDocument.fonts.ready; document.querySelector("pre").textContent=JSON.stringify((' +
    inspectPhone.toString() + ')(f));}</script>');
  const run = spawnSync(process.env.BROWSER_BIN, [
    '--headless', '--disable-background-networking', '--disable-component-update', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--disable-sync',
    '--allow-file-access-from-files', '--host-resolver-rules=MAP * ~NOTFOUND', '--virtual-time-budget=10000',
    '--user-data-dir=' + path.join(folder, 'profile'), '--dump-dom', pathToFileURL(harness).href,
  ], { encoding: 'utf8', timeout: 20000 });
  assert.equal(run.status, 0, run.error?.message || run.stderr);
  const report = JSON.parse(run.stdout.match(/<pre id="report">([^<]*)<\/pre>/u)[1]);
  assert.equal(report.width, 390);
  assert.ok(report.content <= report.width, 'diagram fits phone viewport');
  assert.deepEqual(report.files, [proof.file, 'store.js']);
  assert.equal(report.cards, 3);
  assert.deepEqual(report.failures, []);
});

test('editing the body beyond its displayed opening lines expires the function agreement', async t => {
  const { folder, pages, draw } = await fixture(t);
  pages.deeper = { backend: [groups[0]] };
  const old = entries(await draw());
  const revised = source.map(line => line === '  return 1;' ? '  return 2;' : line);
  await writeFile(path.join(folder, proof.file), revised.join('\n'));
  await assert.rejects(draw(old), /agreement.*does not match/iu);
});

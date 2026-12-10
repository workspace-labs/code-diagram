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
const parts = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const found = title => ({ title, status: 'found', description: 'Choose a shade.', ...proof });
const box = title => ({ title, description: 'Choose a shade.', proof });
const honesty = 'Drawn by an AI agent from the code. It can be wrong: select a card to see the real lines. It shows how the project works and does not look for what is wrong.';
const none = 'The files exist, but nobody checked that the cards say what the files do.';
const all = 'For each card, a fresh agent read the cited lines and agreed with its description.';
const checkedNote = 'A fresh agent, which did not draw this card, read these lines and agreed with the words above.';
const foundNote = 'Nobody checked the words above against these lines. Read them yourself, or ask for a check.';

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'card-marks-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(path.join(folder, proof.file), 'Select the shade.\nOpen the palette from home.\n');
  const screens = ['home', 'palette'].map(id => ({ id, ...box(id) }));
  const api = ['protected', 'public'].map((kind, i) => ({
    proof, caller: box('Reader'), door: box('GET /' + kind), returns: box('Shade'),
    ...(i ? { noCheck: box('Open door') } : { check: box('Shade saved?'), refusal: box('Missing shade') }),
  }));
  const sheets = ['Palette', 'Shade'].map(id => ({
    id, name: id === 'Shade' ? 'saved_palette_choices_under_a_long_sheet_name' : id, proof, columns: [{ name: 'name', meaning: 'Display name' }],
  }));
  const pages = {
    frontend: { screens, arrows: [{ from: 'home', to: 'palette', label: 'Open palette', proof: { ...proof, startLine: 2, endLine: 2 } }],
      shared: [box('Toolbar')], pages: [{ address: '/palette', ...box('Paint palette') }] },
    backend: { nodes: [
      { id: 'start', kind: 'step', ...box('Read palette') },
      { id: 'ask', kind: 'question', ...box('Available?'), no: box('Unavailable') },
      { id: 'end', kind: 'end', ...box('Shade selected') },
    ], paths: [{ name: 'Find shade', steps: ['start', 'ask'], ends: ['end'] }] },
    api, database: { sheets, links: [{ from: 'Palette', to: 'Shade', label: 'Includes', proof }] },
    keys: [{ key: box('PAINT'), location: box('Settings'), uses: box('Paint mixer'), proof }],
    endToEnd: { paths: [{ name: 'Find shade', boxes: ['backend.1', 'backend.2', 'backend.3'] }] },
  };
  const list = { project: 'Colours', overview: { cards: parts.map(found) }, pages };
  return { folder, list, model: await readDiagram(folder, list) };
}

function panels(html) {
  return [...html.matchAll(/<aside\s+(class="panel"[^>]*)>([\s\S]*?)<\/aside>/gu)].map(([, attrs, body]) => ({
    card: Number(attrs.match(/\bid="panel-(\d+)"/u)[1]),
    fingerprint: attrs.match(/\bdata-fingerprint="([a-f0-9]{64})"/u)?.[1], body,
  }));
}

function entries(html) {
  return panels(html).map(({ card, fingerprint }) => {
    assert.ok(fingerprint, 'panel ' + card + ' identifies the exact claim for the checker');
    return { card, fingerprint };
  });
}

function assertMark(body, agreed, name) {
  const marks = [...body.matchAll(/>(CHECKED|FILE FOUND ONLY)</gu)].map(m => m[1]);
  assert.deepEqual(marks, [agreed ? 'CHECKED' : 'FILE FOUND ONLY'], name);
}

test('all, some and no agreements reach every box, its panel, and its compact copies', async t => {
  const { model } = await fixture(t);
  const initial = await renderPage(model);
  const every = entries(initial);
  // Five overview cards, five frontend, four backend, nine API, five database and three key boxes.
  const originals = 31;
  assert.equal(every.length, originals);
  for (const agreed of [[], every, every.filter(({ card }) => card % 2)]) {
    const html = await renderPage(model, undefined, agreed);
    const accepted = new Set(agreed.map(row => row.card));
    const n = agreed.length;
    const strip = html.slice(html.indexOf('</header>'), html.indexOf('<section class="diagram-page'));
    const summary = n === originals ? all : n === 0 ? none : 'A fresh agent agreed with ' + n + ' cards. The other ' + (originals - n) + ' show FILE FOUND ONLY.';
    for (const word of [n + ' OF ' + originals + ' CHECKED', summary, honesty]) assert.ok(strip.includes(word), word);
    const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gu)];
    assert.equal(links.filter(([, attrs]) => attrs.includes('data-ref=')).length, 4);
    const marked = new Set();
    for (const [, attrs, body] of links) {
      const original = attrs.match(/\bid="card-(\d+)"/u);
      const target = attrs.match(/\bhref="#(?:(?:end|copy)-)?panel-(\d+)(?:-\d+)?"/u);
      if (!original && !target) continue;
      const number = Number((original || target)[1]);
      if (body.includes('class="board-dot ')) {
        const mark = accepted.has(number) ? 'checked' : 'found-only';
        assert.ok(body.includes('class="board-dot ' + mark + '"'), attrs);
        assert.ok(body.includes('aria-label="' + (accepted.has(number) ? 'Checked' : 'File found only') + '"'), attrs);
        marked.add(number);
      } else if (body.includes('check-mark')) {
        assertMark(body, accepted.has(number), attrs);
        marked.add(number);
      }
    }
    assert.deepEqual(marked, new Set(every.map(row => row.card)), 'each original proof has its mark or dot');
    for (const { card, body } of panels(html)) {
      assertMark(body, accepted.has(card), 'panel ' + card);
      const note = accepted.has(card) ? checkedNote : foundNote;
      assert.ok(body.indexOf(note) > body.indexOf('</pre>'), 'check sentence follows real lines in panel ' + card);
      assert.ok(body.indexOf(accepted.has(card) ? '>CHECKED<' : '>FILE FOUND ONLY<') < body.indexOf('What the agent says'));
    }
  }
});

test('earlier single-part and overview lists open with zero checked and faded parts carry no mark', async t => {
  const { folder } = await fixture(t);
  for (const variant of [
    { part: { name: 'Paint', cards: [{ title: 'Palette', description: 'Choose a shade.', ...proof }] } },
    { overview: { cards: parts.map((title, i) => i ? { title, status: 'missing' } : found(title)) } },
  ]) {
    const html = await renderPage(await readDiagram(folder, { project: 'Colours', ...variant }));
    assert.ok(html.includes('0 OF 1 CHECKED') && html.includes(none) && html.includes(honesty));
    assert.equal(panels(html).length, 1);
    const absent = [...html.matchAll(/<div class="card missing">([\s\S]*?)<\/div>/gu)];
    assert.equal(absent.length, variant.overview ? 4 : 0);
    for (const [, contents] of absent) assert.doesNotMatch(contents, /FILE FOUND ONLY|CHECKED/u);
  }
});

// Only the outside harness runs script. Inspect the painted text of each mark
// so a clipped label fails even if the full words are present in the HTML.
function inspect(frame) {
  const doc = frame.contentDocument;
  const main = doc.querySelector('main');
  const pill = doc.querySelector('.check-count');
  const failures = [];
  const marks = [...main.querySelectorAll('a .check-mark')];
  for (const mark of marks) {
    mark.scrollIntoView({ block: 'center', inline: 'nearest' });
    const link = mark.closest('a');
    const text = doc.createRange();
    text.selectNodeContents(mark);
    for (const rect of text.getClientRects()) {
      for (const x of [rect.left + 1, rect.right - 1]) {
        const el = doc.elementFromPoint(x, rect.top + rect.height / 2);
        if (!link.contains(el)) failures.push(link.className + ' ' + link.hash);
      }
    }
    if (!text.getBoundingClientRect().height || mark.scrollWidth > mark.clientWidth + 1) failures.push(link.hash);
  }
  const compact = [...main.querySelectorAll('.end-card')].map(card => {
    const bounds = card.getBoundingClientRect();
    const mark = card.querySelector('.check-mark').getBoundingClientRect();
    const edge = Math.min(mark.left - bounds.left, bounds.right - mark.right,
      mark.top - bounds.top, bounds.bottom - mark.bottom);
    const words = ['.end-title', '.end-caption'].map(selector => {
      const el = card.querySelector(selector);
      const box = el.getBoundingClientRect();
      const range = doc.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      // These synthetic words fit on one line. A squeezed line-box hides
      // glyphs even when the text and the entire pill are still in the DOM.
      const clipped = text.top < box.top - 1 || text.bottom > box.bottom + 1 ||
        text.left < box.left - 1 || text.right > box.right + 1;
      const gap = Math.max(mark.left - text.right, text.left - mark.right,
        mark.top - text.bottom, text.top - mark.bottom);
      return { clipped, gap, textHeight: text.height };
    });
    return { ref: card.dataset.ref, stop: card.classList.contains('end-stop'), edge, words };
  });
  const dots = [...main.querySelectorAll('a .board-dot')].filter(dot => dot.getClientRects().length);
  for (const dot of dots) {
    const rect = dot.getBoundingClientRect();
    const link = dot.closest('a').getBoundingClientRect();
    const paint = frame.contentWindow.getComputedStyle(dot);
    if (rect.width < 5 || rect.height < 5 || rect.left < link.left-1 || rect.right > link.right+1 ||
        rect.top < link.top-1 || rect.bottom > link.bottom+1 || paint.borderStyle === 'none' ||
        dot.classList.contains('checked') !== (paint.backgroundColor === 'rgb(85, 194, 106)')) {
      failures.push('dot on ' + dot.closest('a').outerHTML.slice(0,160));
    }
  }
  for (const count of main.querySelectorAll('.gb-slot .gb-sheet .part-quiet')) {
    const range = doc.createRange();
    range.selectNodeContents(count);
    const glyphs = range.getBoundingClientRect(), line = count.getBoundingClientRect();
    if (line.height < glyphs.height - 1 || count.scrollHeight > count.clientHeight + 1) {
      failures.push('sheet column count is clipped: ' + count.parentElement.textContent + ' (glyphs ' + glyphs.height + ', line ' + line.height + ', scroll ' + count.scrollHeight + ')');
    }
  }
  const arrow = [...main.querySelectorAll('#part-frontend .gb-mark a')].find(a => a.textContent.includes('Open palette'));
  arrow.scrollIntoView({ block:'center', inline:'center' });
  const words = doc.createRange();
  words.selectNodeContents(arrow.querySelector('.part-title') || arrow);
  const rect = words.getBoundingClientRect();
  const hit = doc.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2);
  hit?.closest('a')?.click();
  const panel = doc.querySelector(':target')?.closest('.panel');
  const info = {width:rect.width, height:rect.height, opened:panel?.getBoundingClientRect().height > 0 &&
    panel.querySelector('h2')?.textContent === 'Open palette' &&
    panel.querySelector('code')?.textContent === 'Open the palette from home.' };
  const style = frame.contentWindow.getComputedStyle(pill);
  const banner = doc.querySelector('.check-strip').innerText;
  // Exercise the fallback even on a current Chromium that understands :has().
  const captionStyles = doc.getElementById('reading-caption');
  captionStyles.textContent = captionStyles.textContent.replace('@supports selector(:has(*))', '@supports (display: unsupported-value)');
  const fallbackBanner = doc.querySelector('.check-strip').innerText;
  const fallbackCaption = frame.contentWindow.getComputedStyle(doc.querySelector('.check-honesty'), '::before').content;
  return { width: frame.contentWindow.innerWidth, contentWidth: main.scrollWidth, count: marks.length, dots:dots.length,
    text: pill.textContent, banner, fallbackBanner, fallbackCaption, colors: [style.color, style.backgroundColor], failures, info, compact };
}

test('Chrome paints readable marks, dots and pressable arrow words at desktop and phone widths', {
  skip: process.env.BROWSER_BIN ? false : 'Set BROWSER_BIN to run the phone check.',
}, async t => {
  const { folder, model } = await fixture(t);
  const every = entries(await renderPage(model));
  const scenarios = [[], every.slice(0, 1), every];
  const views = [];
  for (const style of ['clean', 'by-hand']) {
    for (const [i, agreed] of scenarios.entries()) {
      const name = style + '-' + i + '.html';
      await writeFile(path.join(folder, name), await renderPage(model, undefined, agreed, { style }));
      for (const width of [1512, 390]) views.push({ name, style, width, i });
    }
  }
  const frames = views.map(({ width, name }) => '<iframe sandbox="allow-same-origin" width="' + width + '" height="844" src="' + name + '"></iframe>');
  const harness = path.join(folder, 'probe.html');
  await writeFile(harness, '<!doctype html>' + frames.join('') + '<pre id="result"></pre><script>onload=async()=>{try{' +
    'const frames=[...document.querySelectorAll("iframe")];await Promise.all(frames.map(f=>f.contentDocument.fonts.ready));' +
    'document.querySelector("pre").textContent=JSON.stringify(frames.map(' + inspect.toString() +
    '));}catch(e){document.querySelector("pre").textContent=e.message;}}</script>');
  const result = spawnSync(process.env.BROWSER_BIN, [
    '--headless', '--disable-background-networking', '--disable-component-update', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--disable-sync',
    '--allow-file-access-from-files', '--host-resolver-rules=MAP * ~NOTFOUND',
    // Let the font-ready callbacks finish before Chromium serializes the harness.
    '--virtual-time-budget=10000', '--user-data-dir=' + path.join(folder, 'profile'),
    '--dump-dom', pathToFileURL(harness).href,
  ], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const raw = result.stdout.match(/<pre id="result">([^<]*)<\/pre>/u)?.[1];
  assert.ok(raw?.startsWith('['), raw || 'no phone measurements');
  const measurements = JSON.parse(raw);
  assert.equal(measurements.length, views.length);
  const cramped = [];
  for (const [index, page] of measurements.entries()) {
    const { style, width, i } = views[index];
    assert.equal(page.width, width);
    assert.ok(page.contentWidth <= page.width);
    assert.equal(page.count, 9); // Five overview originals and four End to end copies.
    assert.ok(page.dots >= 20, 'all five boards paint their evidence dots');
    assert.equal(page.text, scenarios[i].length + ' OF 31 CHECKED');
    assert.equal(page.banner.includes(all), i === 2, 'only the complete count shows the fresh-reading sentence');
    assert.doesNotMatch(page.banner, /opened every file/u, 'the earlier wording is hidden');
    assert.doesNotMatch(page.fallbackBanner, /opened every file/u, 'the earlier wording is also hidden without :has()');
    assert.equal(page.fallbackCaption, i === 2 ? '"' + all + '"' : 'none', 'fallback wording follows the actual count');
    assert.ok(page.colors.includes(i === 2 ? 'rgb(85, 194, 106)' : 'rgb(154, 158, 162)'), page.colors);
    assert.deepEqual(page.failures, [], 'full mark visible on every linked box');
    const info = page.info;
    assert.ok(info.opened && info.width > 1 && info.height >= 10, 'pressing visible arrow words opens their source');
    assert.equal(page.compact.length, 4);
    assert.ok(page.compact.some(box => box.stop), 'the negative branch has a compact stop');
    for (const { ref, edge, words } of page.compact) {
      // Reserve visible space between the painted pill and both the outline
      // and lettering. Four pixels from the outside leaves room for a 1px edge.
      if (edge < 4 || words.some(word => word.gap < 2 || word.clipped || word.textHeight < 10)) {
        cramped.push(style + ' ' + page.text + ' at ' + width + ': ' + ref + ' edge ' + edge + ', words ' + JSON.stringify(words));
      }
    }
  }
  assert.deepEqual(cramped, [], 'compact marks have room');
});

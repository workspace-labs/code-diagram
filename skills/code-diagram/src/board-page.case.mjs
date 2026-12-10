import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkBoardTags } from './board-tag-test-helper.mjs';
import { pathToFileURL } from 'node:url';
import { chromiumPage } from './chromium-test-helper.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';
import { diagramLooks } from './look-files.mjs';
import { inspectFrames, checkPaintClearance } from './board-pen-test-helper.mjs';

async function fixture(t, browserOptions) {
  const folder = await mkdtemp(path.join(tmpdir(), 'board-page-'));
  let browser;
  t.after(async () => {
    try { await browser?.close(); }
    finally { await rm(folder, { recursive: true, force: true }); }
  });
  if (browserOptions) browser = await chromiumPage(process.env.BROWSER_BIN, path.join(folder, 'profile'), browserOptions);
  const evidence = [];
  function cite(title) {
    evidence.push('Evidence for ' + title);
    return { file: 'drawing.txt', startLine: evidence.length, endLine: evidence.length };
  }
  const cards = [];
  function card(id, title, lines = [], tag) {
    const ref = 'board.' + id;
    cards.push({ id: ref, title, lines, ...(tag && { tag }), proof: cite(title) });
    return ref;
  }
  const person = card('artist', 'Artist', ['Picks a shade.']);
  const screen = card('picker', 'Shade picker', ['Choose from the palette.']);
  const capacity = card('limit', '12 shades');
  const service = card('shelf', 'Shelf', ['Store a shade.', 'Read by name.', 'List shades.'], 'DB');
  const sheet = card('shades', 'Shades', ['Shade name', 'Display value']);
  const writes = card('write', 'Shades', ['The picker writes the shade.']);
  const labels = ['Pencil', 'Brush', 'Roller'];
  const tools = labels.map(name => card(name.toLowerCase(), name, ['Choose a shade.']));
  const backend = { nodes: [
    { id: 'gate', kind: 'question', title: 'Shade ready?', description: '12 shades', proof: cite('Shade ready?'),
      no: { title: 'No shade', proof: cite('No shade') } },
    { id: 'end', kind: 'end', title: 'Saved shade', proof: cite('Saved shade') },
  ], paths: [{ name: 'Pick', steps: ['gate'], ends: ['end'] }] };
  const paths = tools.map((id, i) => ({ name: labels[i], boxes: [id, 'backend.1', 'backend.2'] }));
  const links = tools.map(from => ({ from, to: 'backend.1', proof: cite(from) }));
  const stages = [{ heading: 'Choose', boxes: tools }, { heading: 'Check', boxes: ['backend.1'] },
    { heading: 'Save', boxes: ['backend.2'] }];
  const board = { cards, people: [person], screen: { caption: card('hint','Pick a colour'), columns: [{ heading: 'Screen', items: [screen] }] },
    stages, side: [service], written: [writes], data: [sheet], numbers: [capacity], saved: ['backend.2'],
    entries: [{ from: person, to: screen, proof: cite('Open the picker') }],
    starts: [{ from: screen, to: tools[0], proof: cite('Use the pencil') }],
    membership: [person, screen, service, writes, sheet, capacity].map(ref => ({ ref, paths: [1] })) };
  const overview = { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Backend' ? { title, status: 'found', description: 'Pick a shade.', ...cite('Backend') } : { title, status: 'missing' }) };
  const list = { project: 'Palette', overview, pages: { backend, endToEnd: { paths, links, board } } };
  await writeFile(path.join(folder, 'drawing.txt'), evidence.join('\n') + '\n');
  return { folder, list, browser, draw: async (result = [], look) => renderPage(await readDiagram(folder, list), undefined, result, look) };
}

function agreements(html) {
  return [...html.matchAll(/<aside\b[^>]*id="panel-(\d+)"[^>]*data-fingerprint="([0-9a-f]+)"/gu)]
    .map(match => ({ card: Number(match[1]), fingerprint: match[2] }));
}

test('Chrome reads each End to end connection once, in order, in both layouts and every look', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to run the accessibility check.',
}, async t => {
  const { folder, list, draw, browser } = await fixture(t, {});
  const question = list.pages.backend.nodes[0];
  question.title = 'Shade <amber> & ready?';
  const answers = [question.title + ' If yes, go to Saved shade', question.title + ' If no, stop at No shade'];
  for (const layout of ['composed', 'simple']) {
    if (layout === 'simple') list.pages.endToEnd = { paths: [{ name: 'Pick', boxes: ['backend.1', 'backend.2'] }] };
    const expected = layout === 'simple' ? answers : [
      'Artist opens screen Shade picker', 'Shade picker goes to Pencil', 'Pencil goes to ' + question.title,
      'Brush goes to ' + question.title, 'Roller goes to ' + question.title,
      question.title + ' If yes, write to Saved shade', answers[1],
    ];
    for (const look of diagramLooks('diagram.html')) {
      const filename = path.join(folder, layout + '-' + look.filename);
      await writeFile(filename, await draw([], look));
      for (const width of [1512, 390]) {
        await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 982, deviceScaleFactor: 1, mobile: false });
        await browser.navigate(pathToFileURL(filename).href);
        const { nodes } = await browser.send('Accessibility.getFullAXTree');
        const listNode = nodes.find(n => n.role.value === 'list' && n.name?.value === 'Connections');
        const byId = new Map(nodes.map(n => [n.nodeId, n]));
        const names = listNode?.childIds.map(id => {
          const item = byId.get(id);
          assert.equal(item.role.value, 'listitem');
          const [wire] = item.childIds.map(child => byId.get(child)).filter(n => !n.ignored);
          return wire?.name.value;
        });
        assert.deepEqual(names, expected, filename + ' at ' + width);
        for (const name of expected) assert.equal(nodes.filter(n => !n.ignored && n.name?.value === name).length, 1);
        assert.equal(await browser.read("document.querySelectorAll('.end-wires[aria-hidden=true]').length"), 2);
        assert.ok(!nodes.some(n => n.name?.value?.startsWith('Opens Screen: ')));
      }
    }
  }
});

test('board-only panels count once, borrowed boxes preserve agreements and empty bands close up', async t => {
  const { list, draw } = await fixture(t);
  const { board } = list.pages.endToEnd;
  const original = list.pages.endToEnd;
  list.pages.endToEnd = { paths: [{ name: 'Pick', boxes: ['backend.1', 'backend.2'] }] };
  const earlier = await draw();
  const oldAgreements = agreements(earlier);
  list.pages.endToEnd = original;
  const html = await draw(oldAgreements);
  const current = agreements(html);
  assert.deepEqual(current.slice(0, oldAgreements.length), oldAgreements);
  assert.equal(current.length, oldAgreements.length + board.cards.length);
  assert.ok(html.includes(oldAgreements.length + ' OF ' + current.length + ' CHECKED'));
  assert.doesNotMatch(html, /<script\b|(?:src|href)="https?:/iu);
  assert.doesNotMatch(earlier.slice(earlier.indexOf('<body>')), /composed-board/);
  delete board.side;
  board.cards = board.cards.filter(item => item.id !== 'board.shelf');
  board.membership = board.membership.filter(item => item.ref !== 'board.shelf');
  const withoutSide = await draw();
  assert.doesNotMatch(withoutSide.slice(withoutSide.indexOf('<body>')), /data-band="side"/);
});

test('End to end uses the part-board pen, with clear text, dots and tags in both colours', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to run the browser checks.',
}, async t => {
  const { folder, draw, browser } = await fixture(t, { manyFragments: true });
  const checked = agreements(await draw()).filter((_, i) => i % 2 === 0);
  const clean = new Map();
  for (const look of diagramLooks('diagram.html')) {
    const filename = path.join(folder, look.filename);
    await writeFile(filename, await draw(checked, look));
    for (const width of [1512, 390]) {
      const metrics = { width, height: 982, deviceScaleFactor: 1, mobile: false };
      await browser.send('Emulation.setDeviceMetricsOverride', metrics);
      await browser.navigate(pathToFileURL(filename).href);
      const where = look.filename + ' at ' + width;
      const frames = await browser.read('(' + inspectFrames.toString() + ')()');
      assert.deepEqual(frames.problems, [], where);
      const view = await browser.read('(' + inspect.toString() + ')()');
      assert.deepEqual(view.failures, [], 'panel evidence and return links in ' + where);
      assert.deepEqual(view.collisions, [], 'wires clear boxes and labels in ' + where);
      const key = look.colour + width;
      const comparable = { colours: frames.colours, states: view.states };
      if (look.style === 'clean') {
        clean.set(key, comparable);
      } else {
        assert.deepEqual(comparable, clean.get(key), 'edge colours and path selection in ' + where);
        await checkPaintClearance(browser, metrics, where);
      }
    }
  }
});

test('the portable pen keeps its corners on a resized card and closes all four sides of the narrow Done bar', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to run the browser checks.',
}, async t => {
  const { folder, draw, browser } = await fixture(t, {});
  const file = path.join(folder, 'fallback.html');
  const html = await draw([], { colour: 'dark', style: 'by-hand' });
  // Select the portable branch in Chromium without editing either branch.
  await writeFile(file, html.replaceAll(/\(-webkit-mask-box-image-source:\s*none\)/gu, '(test-unsupported-property:none)'));
  await browser.navigate(pathToFileURL(file).href);
  await browser.read(`(() => {
    const board = document.querySelector('.composed-board');
    const samples = ['.board-person','.board-done'].map(s => board.querySelector(s).cloneNode(false));
    document.body.replaceChildren(board);
    board.replaceChildren(...samples);
    const style = document.head.appendChild(document.createElement('style'));
    style.textContent = '.composed-board{position:fixed;inset:0;display:block;background:black;--board-edge:white;--line:white}' +
      '.composed-board > * {position:absolute !important;left:16px;top:16px;transform:none;margin:0;background:black}';
  })()`);
  async function sample(selector, width, height) {
    const { source, clip } = await browser.read(`(() => {
      const el = document.querySelector('${selector}');
      for (const other of el.parentElement.children) other.style.display = other === el ? 'block' : 'none';
      Object.assign(el.style, {width:'${width}px',height:'${height}px'});
      const box = el.getBoundingClientRect();
      const frame = getComputedStyle(el,'::before');
      return { source:frame.webkitMaskBoxImageSource, clip:{
        x:box.left + el.clientLeft + parseFloat(frame.left),
        y:box.top + el.clientTop + parseFloat(frame.top),
        width:parseFloat(frame.width), height:parseFloat(frame.height), scale:1,
      } };
    })()`);
    assert.equal(source, 'none', 'native mask-box must be disabled');
    const { data:bitmap } = await browser.send('Page.captureScreenshot', { format:'png', clip });
    const { sides, corner } = await browser.read(`(async () => {
      const image = new Image();
      image.src = 'data:image/png;base64,${bitmap}';
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      const ink = (x,y,w,h) => ctx.getImageData(x,y,w,h).data.some((v,i) => i%4 === 0 && v > 32);
      const x = Math.floor(image.width/2), y = Math.floor(image.height/2);
      const sides = [ink(x,0,1,8),ink(x,image.height-8,1,8),ink(0,y,8,1),ink(image.width-8,y,8,1)];
      // Only the fixed 18px card tile belongs in the corner comparison.
      // The adjoining straight strokes scale with the card's width and height.
      const size = 18;
      const tile = ctx.getImageData(0,0,size,size).data;
      const corner = Array.from({length:size}, (_,row) =>
        Array.from({length:size}, (_,col) => tile[4*(row*size+col)] > 32 ? '#' : '.').join(''));
      return { sides, corner };
    })()`);
    assert.deepEqual(sides, [true,true,true,true], selector + ' has ink on all four sides');
    return corner;
  }
  const corner = await sample('.board-person',180,80);
  assert.ok(corner.at(-1).includes('#') && corner.some(row => row.endsWith('#')), 'corner joins both straight strokes');
  assert.ok(corner.some((row,i) => row[i] === '#') && corner[0][0] === '.' && corner.at(-1).endsWith('.'),
    'the ink curves through the tile');
  assert.deepEqual(await sample('.board-person',420,260), corner, 'corner shape and size stay the same as the card grows');
  await sample('.board-done',18,350);
});

// Runs in an offline browser. It follows each link and checks the visible source
// and return link, including links that the selected journey has faded.
async function inspect() {
  const board = document.querySelector('.composed-board');
  const page = board.closest('.diagram-page');
  const all = (s, root = page) => Array.from(root.querySelectorAll(s));
  const visible = el => !!el.getClientRects().length;
  const cards = all('a.board-box[data-ref]').filter(visible);
  const refs = cards.map(card => card.dataset.ref);
  const buttons = all('input[type=radio]');
  const weakWires = [];
  // The red branch and data lines must stay legible even when a path is faded.
  const context = document.createElement('canvas').getContext('2d');
  function rgb(color) {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }
  function luminance(rgb) {
    const linear = rgb.map(c => c / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  }
  const grid = rgb(getComputedStyle(board).getPropertyValue('--line'));
  const states = buttons.map(radio => {
    radio.labels[0].click();
    for (const line of all('.end-wire .end-line').filter(visible)) {
      const wire = line.closest('.end-wire');
      const style = getComputedStyle(line);
      const alpha = Number(getComputedStyle(wire).opacity) * Number(style.opacity);
      const ink = rgb(style.stroke).map((v, i) => alpha * v + (1 - alpha) * grid[i]);
      const [dark, light] = [luminance(ink), luminance(grid)].sort((a, b) => a - b);
      if ((light + .05) / (dark + .05) < 3) weakWires.push(wire.dataset.from + ' → ' + wire.dataset.to);
    }
    return { name: radio.labels[0].textContent.trim(), lit: cards.filter(card => getComputedStyle(card).opacity === '1').map(c => c.dataset.ref) };
  });
  const failures = [];
  for (const card of cards) {
    const ref = card.dataset.ref;
    card.click();
    const panel = document.querySelector(':target')?.closest('.panel');
    if (!panel || !visible(panel)) { failures.push(ref + ' panel'); continue; }
    const label = panel.querySelector('h2').textContent;
    if (panel.querySelector('code')?.textContent !== 'Evidence for ' + label) failures.push(ref + ' source');
    const mark = card.querySelector('.board-dot');
    const state = panel.querySelector('.check-mark')?.textContent;
    if (!mark || !mark.classList.contains(state === 'CHECKED' ? 'checked' : 'found-only')) failures.push(ref + ' mark');
    const close = all('a.close', panel).find(visible);
    close?.click();
    if (document.querySelector(':target') !== card) failures.push(ref + ' return');
  }
  const offscreen = cards.filter(c => {
    const r = c.getBoundingClientRect();
    return r.left < -1 || r.right > innerWidth + 1 || r.width < 1 || r.height < 1;
  });
  const key = board.querySelector('[data-band="key"]');
  const keyText = key.innerText.toLowerCase();
  const dots = [...new Set(cards.map(c => getComputedStyle(c.querySelector('.board-dot')).backgroundColor))];
  // Measure the painted SVG, including its aspect ratio at this viewport.
  const obstacles = cards.map(c => ({ name: c.dataset.ref, rect: c.getBoundingClientRect() }));
  for (const el of all('.board-path,.board-mobile-stage,.board-stages span,.board-map svg text')) {
    const range = document.createRange();
    range.selectNodeContents(el);
    if (visible(el)) obstacles.push({ name: el.textContent, rect: range.getBoundingClientRect() });
  }
  const collisions = [];
  for (const line of all('.end-wire .end-line').filter(visible)) {
    const transform = line.getScreenCTM();
    const edge = line.closest('[data-from]');
    for (let i = 1; i < line.getTotalLength(); i += 2) {
      const { x, y } = line.getPointAtLength(i).matrixTransform(transform);
      const hit = obstacles.find(({ rect: r }) => x > r.left + 1 && x < r.right - 1 && y > r.top + 1 && y < r.bottom - 1);
      if (hit) { collisions.push(edge.dataset.from + ' → ' + edge.dataset.to + ' intersects ' + hit.name); break; }
    }
  }
  return { bands: all('[data-band]').map(el => el.dataset.band), failures, states, refs, overflow: offscreen.map(c => c.dataset.ref),
    keyText, dots, collisions, weakWires, scroll: document.querySelector('main').scrollWidth, width: innerWidth };
}

test('the composed board opens its proof and filters across every band on desktop and phone', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to run the browser checks.',
}, async t => {
  const { folder, draw, browser } = await fixture(t, {});
  const initial = await draw();
  const checked = agreements(initial).filter((_, i) => i % 2 === 0);
  const filename = path.join(folder, 'diagram.html');
  await writeFile(filename, await draw(checked));
  const optional = ['artist', 'picker', 'shelf', 'write', 'shades', 'limit'].map(id => 'board.' + id);
  for (const width of [1512, 390, 320]) {
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 982, deviceScaleFactor: 1, mobile: false });
    await browser.navigate(pathToFileURL(filename).href);
    const view = await browser.read('(' + inspect.toString() + ')()');
    assert.deepEqual(view.failures, [], 'proof and return at ' + width);
    assert.deepEqual(view.overflow, [], 'cards fit at ' + width);
    assert.ok(view.scroll <= width);
    assert.match(view.keyText, /checked/u);
    assert.match(view.keyText, /file found only/u);
    assert.ok(view.dots.includes('rgb(85, 194, 106)'), 'Checked dot uses Works green');
    assert.ok(view.dots.includes('rgb(20, 22, 24)') || view.dots.includes('rgba(0, 0, 0, 0)'), 'File found only dot is hollow');
    assert.deepEqual(view.collisions, [], 'painted lines clear words and boxes at ' + width);
    assert.deepEqual(view.weakWires, [], 'faded arrows keep 3:1 contrast over the grid');
    const bands = view.bands.filter(b => b !== 'written');
    assert.deepEqual(bands, ['people', 'key', 'screen', 'brain', 'side', 'data', 'numbers']);
    assert.deepEqual(view.states.map(s => s.name), ['Everything', 'Pencil', 'Brush', 'Roller', 'Where it stops']);
    assert.equal(new Set(view.refs).size, view.refs.length, 'joined cards drawn once');
    assert.deepEqual(view.states[0].lit, view.refs);
    for (const ref of optional) {
      assert.ok(view.states[1].lit.includes(ref), ref + ' on Pencil');
      assert.ok(!view.states[2].lit.includes(ref), ref + ' outside Brush');
    }
    assert.deepEqual(view.states.at(-1).lit.sort(), ['backend.1', 'backend.1.no']);
  }
});

test('comparison tags clear their own words and neighbouring rows on the composed End to end board', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN for browser checks.',
}, async t => {
  const { folder, draw, browser } = await fixture(t, {});
  await browser.send('Emulation.setScriptExecutionDisabled', {value:true});
  for (const look of diagramLooks('board.html')) {
    const html = await draw([],look);
    for (const band of ['screen','written','side','data','numbers']) {
      assert.ok(html.includes('data-band="' + band + '"'), 'fixture exercises ' + band);
    }
    await checkBoardTags(browser, folder, html, look, ['.composed-board']);
  }
});

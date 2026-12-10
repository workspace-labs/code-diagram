import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { drawPenBoards, inspectPenBoards } from './change-pen-board-test-helper.mjs';
import { removeChangePen } from './change-pen.mjs';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';

const browserCheck = {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN for the pen pointer and keyboard checks.',
  timeout: 120000,
};
const offBoard = { x: 1, y: 1 };

async function fixture(t, draw = dir => drawPenBoards(dir, 'permit.txt', { labelClearance: true })) {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-input-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const drawing = await draw(dir);
  browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
  await browser.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width: 1650, height: 982, deviceScaleFactor: 1, mobile: false,
  });
  return { dir, browser, looks: diagramLooks(path.basename(drawing)) };
}

function inspectLines() {
  const drawn = element => {
    const r = element.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const box = item => {
    const { x, y, width, height } = item.getBoundingClientRect();
    return [x, y, width, height];
  };
  return [...document.querySelectorAll('.change-pen-connector')].map(connector => {
    const paths = [...connector.querySelectorAll('.change-pen-line path,.change-pen-tip path')]
      .filter(item => drawn(item.ownerSVGElement) && getComputedStyle(item).stroke !== 'rgba(0, 0, 0, 0)');
    return {
      id: connector.dataset.penBox,
      note: connector.dataset.penNote,
      paths: paths.map(item => {
        const style = getComputedStyle(item);
        const layer = item.closest('.change-pen-curve,.change-pen-tip');
        return {
          kind: layer.matches('.change-pen-tip') ? 'tip' : 'curve',
          color: style.stroke,
          width: parseFloat(style.strokeWidth),
          dash: style.strokeDasharray,
          bounds: box(layer),
          layer: Number(getComputedStyle(layer).zIndex),
        };
      }),
    };
  }).filter(line => line.paths.length);
}

function sampleApiStroke() {
  const board = document.querySelector('#part-api');
  const page = board.closest('.diagram-page');
  page.scrollIntoView({ block: 'start' });
  const connector = page.querySelector('.change-pen-connector');
  const curve = [...connector.querySelectorAll('.change-pen-line')].find(element => {
    const r = element.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  const region = curve.getBoundingClientRect();
  function pointsOf(stroke) {
    const length = stroke.getTotalLength();
    const matrix = stroke.getScreenCTM();
    return Array.from({ length: 161 }, (_, index) => {
      const { x, y } = stroke.getPointAtLength(length * index / 160).matrixTransform(matrix);
      return { x, y };
    });
  }
  const points = pointsOf(curve.querySelector('path'));
  const traces = [...page.querySelectorAll('.change-pen-line path,.change-pen-tip path')]
    .filter(stroke => {
      const r = stroke.ownerSVGElement.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(stroke).stroke !== 'rgba(0, 0, 0, 0)';
    });
  const ink = traces.flatMap(pointsOf);
  function hits(x, y) {
    return document.elementsFromPoint(x, y).find(el => !el.closest('.change-pen-connector'));
  }
  const drawable = points.slice(24, -24).filter(({ x, y }) => !hits(x, y)?.closest('a'));
  const on = drawable.at(Math.floor(drawable.length / 2));
  const nearby = on && [[0, -4], [0, 4], [-4, 0], [4, 0]].map(([dx, dy]) => ({ x: on.x + dx, y: on.y + dy }))
    .find(({ x, y }) => !hits(x, y)?.closest('a') && ink.every(p => Math.hypot(x - p.x, y - p.y) > 2.2));
  let beside;
  let free;
  // Use both the unchanged route card and empty board space. The card could
  // hide a bad rectangular target because it paints above the hit layer.
  for (let y = Math.ceil(region.top + 1); y < region.bottom - 1 && (!beside || !free); y += 2) {
    for (let x = Math.ceil(region.left + 1); x < region.right - 1; x += 2) {
      const underlying = hits(x, y);
      const distance = Math.min(...ink.map(p => Math.hypot(x - p.x, y - p.y)));
      if (distance < 11) continue;
      const link = underlying?.closest('a.part-card:not([data-changed])');
      if (!beside && link) beside = { x, y, href: link.getAttribute('href') };
      if (!free && board.contains(underlying) && !underlying.closest('a, input, label, .lane-wire, .lane-node, .lane-refusal')) {
        free = { x, y, distance };
      }
      if (beside && free) break;
    }
  }
  const note = page.querySelector('.change-pen-note[data-pen-note="' + connector.dataset.penNote + '"]');
  const center = el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  return { on, nearby, beside, free, note: center(note), box: connector.dataset.penBox };
}

function read(browser, inspect) {
  return browser.read('(' + inspect + ')()');
}

async function move(browser, { x, y }) {
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
}

async function press(browser, { x, y }) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}

function checkRaised(rest, current, ids, boxLayer) {
  assert.deepEqual(current.map(line => line.id), rest.map(line => line.id));
  for (const [index, before] of rest.entries()) {
    const after = current[index];
    if (!ids.includes(before.id)) {
      assert.deepEqual(after, before, 'other line stays at rest: ' + before.id);
      continue;
    }
    assert.equal(after.paths.length, before.paths.length);
    assert.ok(after.paths.some(stroke => stroke.kind === 'tip'), 'raised line includes its tip');
    for (const [at, stroke] of after.paths.entries()) {
      const original = before.paths[at];
      assert.ok(stroke.width > original.width, 'the ' + stroke.kind + ' is stronger');
      assert.ok(stroke.layer > boxLayer && stroke.layer > original.layer, 'the ' + stroke.kind + ' is above the boxes');
      assert.deepEqual([stroke.kind, stroke.color, stroke.dash, stroke.bounds],
        [original.kind, original.color, 'none', original.bounds]);
    }
  }
}

function coveredStroke(boxId) {
  const panel = document.querySelector('.panel:target');
  const bounds = panel.getBoundingClientRect();
  const line = [...document.querySelectorAll('.change-pen-connector')]
    .find(connector => connector.dataset.penBox === boxId);
  const pieces = [...line.querySelectorAll('.change-pen-line path,.change-pen-tip path')].filter(stroke => {
    const r = stroke.ownerSVGElement.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(stroke).stroke !== 'rgba(0, 0, 0, 0)';
  });
  const covered = [];
  for (const stroke of pieces) {
    const matrix = stroke.getScreenCTM();
    const length = stroke.getTotalLength();
    // Include ordinary visual paths in hit testing to check their paint order.
    // This leaves the pointer where it is and leaves the stacking unchanged.
    stroke.style.pointerEvents = 'stroke';
    try {
      for (let i = 0; i <= 100; i++) {
        const { x, y } = stroke.getPointAtLength(length * i / 100).matrixTransform(matrix);
        if (x <= bounds.left + 3 || x >= bounds.right - 3 || y <= bounds.top + 10 || y >= bounds.bottom - 10) continue;
        covered.push({ x, y, panelOnTop: panel.contains(document.elementFromPoint(x, y)) });
      }
    } finally {
      stroke.style.removeProperty('pointer-events');
    }
  }
  return covered;
}

test('real pointer raises only its pen lines and preserves a click inside the line rectangle', browserCheck, async t => {
  const { dir, browser, looks } = await fixture(t);
  for (const { filename } of looks) {
    const marked = path.join(dir, filename);
    const reference = path.join(dir, 'comparison-' + filename);
    await writeFile(reference, removeChangePen(await readFile(marked, 'utf8')));
    await browser.navigate(pathToFileURL(reference).href);
    const referenceShape = (await read(browser, inspectPenBoards)).map(page => page.shape);
    await browser.navigate(pathToFileURL(marked).href);
    await move(browser, offBoard);
    const probe = await read(browser, sampleApiStroke);
    assert.ok(probe.on, filename + ' has a visible stroke the pointer can reach');
    assert.ok(probe.nearby, filename + ' can sample a few pixels off the visible ink');
    assert.ok(probe.beside, filename + ' has a stable card inside the stroke rectangle');
    assert.ok(probe.free, filename + ' has free board space at least 11px from the pen paths inside the stroke rectangle');
    const rest = await read(browser, inspectLines);
    const selected = rest.find(line => line.id === probe.box);
    const peers = rest.filter(line => line.note === selected.note).map(line => line.id);
    assert.equal(peers.length, 2, filename + ' has a note pointing to two lines');
    assert.ok(rest.length > peers.length, 'unrelated note lines are also checked');
    const boxLayer = await browser.read(`Number(getComputedStyle(document.getElementById(${JSON.stringify(probe.box)})).zIndex)`);
    await move(browser, probe.on);
    checkRaised(rest, await read(browser, inspectLines), [probe.box], boxLayer);
    await move(browser, probe.nearby);
    checkRaised(rest, await read(browser, inspectLines), [probe.box], boxLayer);
    assert.deepEqual((await read(browser, inspectPenBoards)).map(page => page.shape), referenceShape,
      filename + ' board and card geometry remains equal to the drawing without pen');
    const hash = await browser.read('location.hash');
    await press(browser, probe.on);
    assert.equal(await browser.read('location.hash'), hash, 'a press on the stroke leaves navigation alone');
    await move(browser, probe.note);
    checkRaised(rest, await read(browser, inspectLines), peers, boxLayer);
    for (const id of peers) {
      const point = await browser.read(`(() => {
        const r = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await move(browser, point);
      checkRaised(rest, await read(browser, inspectLines), [id], boxLayer);
    }
    await move(browser, offBoard);
    assert.deepEqual(await read(browser, inspectLines), rest, filename + ' pointer away restores computed rest style');
    await move(browser, probe.free);
    assert.deepEqual(await read(browser, inspectLines), rest, filename + ' free space inside the rectangle keeps all lines at rest');
    t.diagnostic(`${filename} free point (${probe.free.x}, ${probe.free.y}) is ${probe.free.distance.toFixed(1)}px from the nearest pen path`);
    await move(browser, probe.beside);
    assert.deepEqual(await read(browser, inspectLines), rest, filename + ' beside the path leaves all lines at rest');
    await press(browser, probe.beside);
    assert.equal(await browser.read('location.hash'), probe.beside.href, filename + ' off-stroke press opens the underlying proof');
    // Put the real proof panel over the far end of this short line so the
    // exposed segment and covered segment can be checked at the same time.
    await browser.read(`(() => {
      const panel = document.querySelector('.panel:target');
      panel.style.width = (innerWidth - ${probe.on.x + 7} - 16) + 'px';
      panel.style.minHeight = '400px';
      document.querySelector('#part-api').closest('.diagram-page').scrollIntoView({ block: 'start' });
    })()`);
    await move(browser, probe.on);
    checkRaised(rest, await read(browser, inspectLines), [probe.box], boxLayer);
    const covered = await browser.read('(' + coveredStroke + ')(' + JSON.stringify(probe.box) + ')');
    assert.ok(covered.length > 0 && covered.every(point => point.panelOnTop), 'panel paints over the raised line');
    await move(browser, covered.at(-1));
    assert.deepEqual(await read(browser, inspectLines), rest, 'pointer on the panel cannot reach the stroke underneath');
    await browser.navigate('about:blank');
  }
});

function focusedStop() {
  const element = document.activeElement;
  if (element === document.body) return null;
  const style = getComputedStyle(element);
  return {
    tag: element.localName,
    target: element.getAttribute('href'),
    id: element.id,
    note: element.matches('.change-pen-note') ? element.dataset.penNote : undefined,
    line: Boolean(element.closest('.change-pen-connector')),
    ring: element.matches(':focus-visible') && style.outlineStyle === 'solid' && parseFloat(style.outlineWidth) >= 2,
  };
}

async function tabThrough(browser, count) {
  const stops = [];
  for (let i = 0; i <= count; i++) {
    await browser.key('Tab');
    const stop = await read(browser, focusedStop);
    if (!stop) return stops;
    stops.push(stop);
  }
  assert.fail('Tab never left the local drawing');
}

test('Tab keeps the existing focus order and draws the same stronger lines without motion', browserCheck, async t => {
  const { dir, browser, looks } = await fixture(t);
  for (const { filename } of looks) {
    const url = pathToFileURL(path.join(dir, filename)).href;
    await browser.navigate(url);
    await move(browser, offBoard);
    const rest = await read(browser, inspectLines);
    const penCss = await browser.read('document.getElementById("change-pen").textContent');
    assert.doesNotMatch(penCss, /\b(?:transition|animation)(?:-[a-z]+)*\s*:/u, filename);
    assert.equal(await browser.read('matchMedia("(prefers-reduced-motion: no-preference)").matches'), true);
    assert.equal(await browser.read('document.scripts.length'), 0);
    const tabLimit = await browser.read(`(() => {
      document.querySelectorAll('.change-pen-connector').forEach(line => line.remove());
      return document.querySelectorAll('a, input, [tabindex]').length;
    })()`);
    const original = await tabThrough(browser, tabLimit);
    await browser.navigate('about:blank');
    await browser.navigate(url);
    const boardLayer = await browser.read(`Number(getComputedStyle(document.querySelector('#part-api .part-card')).zIndex)`);
    let boxes = 0;
    let pair = false;
    for (const expected of original) {
      await browser.key('Tab');
      const stop = await read(browser, focusedStop);
      assert.deepEqual(stop, expected, filename + ' keeps the same Tab order and focus ring');
      const associated = rest.filter(line => line.id === stop.id || line.note === stop.note).map(line => line.id);
      if (associated.length) {
        const current = await read(browser, inspectLines);
        // Tab can scroll the board into view. Compare only the ink style and
        // layer here; the pointer test separately compares the full bounds.
        for (const line of [...rest, ...current]) for (const trace of line.paths) delete trace.bounds;
        checkRaised(rest, current, associated, boardLayer);
        assert.equal(stop.ring, true, filename + ' shows a focus ring');
        assert.equal(await browser.read('document.getAnimations().length'), 0, filename);
        if (stop.id) boxes++;
        if (stop.note && associated.length === 2) pair = true;
      }
    }
    await browser.key('Tab');
    const afterLast = await read(browser, focusedStop);
    // Headless Chrome can move focus out of the document or wrap directly.
    if (afterLast) assert.deepEqual(afterLast, original[0], filename + ' has no extra Tab stop');
    assert.ok(boxes >= 2 && pair, filename + ' reaches both changed boxes and their shared note by Tab');
    await browser.navigate('about:blank');
  }
});

async function drawOverviewCrossing(dir) {
  await drawPenBoards(dir, 'permit.txt');
  const input = path.join(dir, 'cards.json');
  const original = path.join(dir, 'overview-original.html');
  const marked = path.join(dir, 'overview-compared.html');
  const project = path.join(dir, 'project');
  const source = path.join(project, 'shelf.txt');
  const list = JSON.parse(await readFile(input, 'utf8'));
  const database = list.overview.cards.find(card => card.title === 'Database');
  const keys = list.overview.cards.find(card => card.title === 'Keys and secrets');
  database.file = 'shelf.txt';
  keys.description = 'The settings card identifies where the saved options are read before opening a shelf. '.repeat(5).trim();
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  await writeFile(input, JSON.stringify(list));
  await writeFile(source, 'The shelf stores paper records.\n');
  execFileSync(process.execPath, [cli, project, input, original]);
  await writeFile(source, 'The shelf stores labelled records.\n');
  execFileSync(process.execPath, [cli, '--mark', project, original, marked]);
  return marked;
}

function inspectCrossing() {
  const overview = document.querySelector('.overview');
  const page = overview.closest('.diagram-page');
  const note = page.querySelector('.change-pen-note');
  const card = overview.querySelector('.card:nth-child(5)');
  const words = card.querySelector('.card-description');
  const range = document.createRange();
  range.selectNodeContents(words);
  const letters = [...range.getClientRects()];
  const tracks = [...page.querySelectorAll('.change-pen-line path')].filter(path => {
    const r = path.ownerSVGElement.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(path).stroke !== 'rgba(0, 0, 0, 0)';
  });
  const inside = (r, x, y) => x > r.left && x < r.right && y > r.top && y < r.bottom;
  const cardBounds = card.getBoundingClientRect();
  const noteBounds = note.getBoundingClientRect();
  const result = { label: card.querySelector('.card-title').textContent,
    note: { x: noteBounds.left + noteBounds.width / 2, y: noteBounds.top + noteBounds.height / 2 },
    onText: 0, textAbove: 0, onFace: 0, strokeAboveFace: 0 };
  for (const track of tracks) {
    const matrix = track.getScreenCTM();
    const length = track.getTotalLength();
    track.style.pointerEvents = 'stroke';
    try {
      for (let i = 1; i < 500; i++) {
        const { x, y } = track.getPointAtLength(length * i / 500).matrixTransform(matrix);
        if (!inside(cardBounds, x, y)) continue;
        const hits = document.elementsFromPoint(x, y);
        const ink = hits.indexOf(track);
        if (ink === -1) continue;
        if (letters.some(rect => inside(rect, x, y))) {
          result.onText++;
          const text = hits.indexOf(words);
          if (text !== -1 && text < ink) result.textAbove++;
        } else if (hits.includes(card) && !hits[0].closest('.card > span')) {
          result.onFace++;
          if (ink < hits.indexOf(card)) result.strokeAboveFace++;
        }
      }
    } finally {
      track.style.removeProperty('pointer-events');
    }
  }
  return result;
}

test('a long raised overview stroke paints over the card face while the words stay above it', browserCheck, async t => {
  const { dir, browser, looks } = await fixture(t, drawOverviewCrossing);
  for (const { filename } of looks) {
    for (const width of [1280, 1650]) {
      const where = filename + ' at ' + width + 'px';
      await browser.send('Emulation.setDeviceMetricsOverride', {
        width, height: 982, deviceScaleFactor: 1, mobile: false,
      });
      await browser.navigate(pathToFileURL(path.join(dir, filename)).href);
      await move(browser, offBoard);
      const rest = await read(browser, inspectCrossing);
      assert.equal(rest.label, 'Keys and secrets');
      assert.ok(rest.onText > 0 && rest.onFace > 0, where + ' exercises a crossing');
      assert.equal(rest.strokeAboveFace, 0, where + ' at rest');
      await move(browser, rest.note);
      const raised = await read(browser, inspectCrossing);
      assert.ok(raised.onFace > 0 && raised.strokeAboveFace === raised.onFace, where + ' line is above the card face');
      assert.ok(raised.onText > 0 && raised.textAbove === raised.onText, where + ' words stay above the line');
      await browser.navigate('about:blank');
    }
  }
});

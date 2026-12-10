import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  drawDenseLaneBoard, drawPenBoards, inspectLaneClearance, inspectLaneInk, inspectOverviewInk, inspectPenBoards,
} from './change-pen-board-test-helper.mjs';
import { removeChangePen } from './change-pen.mjs';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';

const browserCheck = {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN for the rendered pen checks.',
  timeout: 120000,
};

test('grouped notes fit at six reading widths in all four looks across the seven boards', browserCheck, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-all-boards-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const widths = [1100, 1200, 1280, 1360, 1512, 1650, 500];
  const titles = ['What this project has', 'Frontend', 'Backend', 'API', 'Database', 'Keys and secrets', 'End to end'];
  const drawingPaths = [];
  for (const file of ['permit-access.txt', 'record-processing-service.cjs']) {
    drawingPaths.push(await drawPenBoards(path.join(dir, file), file));
  }
  const browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  try {
    await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
    for (const drawing of drawingPaths) {
      const records = [];
      for (const look of diagramLooks(path.basename(drawing))) {
        const marked = path.join(path.dirname(drawing), look.filename);
        const reference = path.join(path.dirname(drawing), 'without-pen-' + look.filename);
        await writeFile(reference, removeChangePen(await readFile(marked, 'utf8')));
        for (const width of widths) {
          const where = path.basename(path.dirname(drawing)) + ' / ' + look.filename + ' / ' + width;
          await browser.send('Emulation.setDeviceMetricsOverride', {
            width, height: 982, deviceScaleFactor: 1, mobile: false,
          });
          await browser.navigate(pathToFileURL(reference).href);
          const baseline = await browser.read('(' + inspectPenBoards + ')()');
          await browser.navigate(pathToFileURL(marked).href);
          const measured = await browser.read('(' + inspectPenBoards + ')()');
          assert.deepEqual(measured.map(page => page.title), titles, where);
          assert.deepEqual(measured.map(page => page.shape), baseline.map(page => page.shape),
            'board and card geometry relative to the page heading / ' + where);
          for (const page of measured) {
            assert.ok(page.notes.length > 0, page.title + ' missing notes / ' + where);
            for (const note of page.notes) {
              const context = page.title + ' / ' + where + ' / ' + note.text;
              assert.deepEqual(note.collisions, [], context);
              assert.ok(note.textFits, 'all note words fit / ' + context);
              assert.equal(note.fontSize, '17px', context);
              assert.ok(note.target && note.rings.length > 0, context);
              assert.ok(note.inBoard ? note.inCell : note.underBoard, 'note stays in its cell or below the board / ' + context);
            }
            const linked = new Set();
            for (const { note, box, ring } of page.lines) {
              const group = page.notes.find(candidate => candidate.id === note);
              assert.ok(group?.inBoard && group.rings.includes(ring), 'line points to its own note’s box / ' + where);
              const pair = note + ':' + box;
              assert.ok(!linked.has(pair), 'one line for a safely reachable box in a group / ' + where);
              linked.add(pair);
            }
            if (page.title === 'What this project has') {
              assert.equal(page.lines.length, page.notes.filter(note => note.inBoard)
                .reduce((total, note) => total + note.rings.length, 0), 'overview line remains / ' + where);
            }
          }
          const [overview, , backend, api, database, keys] = measured;
          assert.equal(backend.notes.length, 2, 'two changed lines get two separate notes / ' + where);
          assert.equal(api.notes.length, 1, 'one API note carries both changed boxes / ' + where);
          assert.equal(api.notes[0].rings.length, 2, where);
          assert.ok(api.notes[0].rings[0] < api.notes[0].rings[1], 'rings retain box reading order / ' + where);
          assert.match(api.notes[0].text, /Same line 40 as note 1\./u, where);
          assert.equal(measured.flatMap(page => page.notes).filter(note => note.text.includes('Start here.')).length, 1, where);
          assert.equal(database.notes.length, 1, 'one changed column has a note / ' + where);
          assert.ok(keys.notes.every(note => note.underBoard), 'a completely occupied Keys board uses the footer / ' + where);
          if (width === 500) {
            assert.ok(measured.every(page => page.notes.every(note => note.underBoard)), 'narrow fallback / ' + where);
          }
          if (width === 1650) {
            assert.deepEqual(await browser.read('(' + inspectOverviewInk + ')()'), [],
              'overview circle clears its card words / ' + where);
            assert.ok(overview.notes[0].inBoard, 'overview empty cell / ' + where);
            assert.ok(backend.notes.some(note => note.inBoard && note.text.includes('line 40')), 'Backend empty cells / ' + where);
            assert.ok(api.notes[0].inBoard, 'API empty cell run / ' + where);
            const ink = await browser.read('(' + inspectLaneInk + ')()');
            assert.deepEqual(ink.failures, [], 'any crossing stroke passes under unrelated cards / ' + where);
            assert.ok(ink.visibleStrokes > 0, 'pen strokes show in board gaps / ' + where);
          }
          if (look.filename === path.basename(drawing) && width !== 500) {
            records.push(width + ': ' + [overview, backend, api]
              .map(page => page.notes.map(note => note.inBoard ? 'on' : 'below').join('+')).join('/'));
          }
          if (width === 1650) {
            const target = await browser.read(`(() => {
              const note = document.querySelector('#part-database').closest('.diagram-page').querySelector('.change-pen-note');
              const target = document.getElementById(note.hash.slice(1));
              note.click();
              return {
                column: target.matches('.gb-column:target'),
                mark: [...target.querySelectorAll('.change-pen-circle,.change-pen-number')].map(el => el.getClientRects().length > 0),
              };
            })()`);
            assert.deepEqual(target, { column: true, mark: [true, true] }, 'database column mark and note link / ' + where);
          }
        }
      }
      t.diagnostic(path.basename(path.dirname(drawing)) + ' (overview, Backend, API) ' + records.join(', '));
    }
  } finally {
    await browser.close();
  }
});

test('lane pen ink clears headings and labels, and tips clear other rings and tips', browserCheck, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-labels-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await drawPenBoards(dir, 'permit.txt', { labelClearance: true });
  const browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  try {
    await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
    const collisions = [];
    const unsafeRoutes = [];
    for (const look of diagramLooks('compared.html')) {
      for (const width of [1280, 1650, 500]) {
        const where = look.filename + ' at ' + width + 'px';
        await browser.send('Emulation.setDeviceMetricsOverride', {
          width, height: 982, deviceScaleFactor: 1, mobile: false,
        });
        await browser.navigate(pathToFileURL(path.join(dir, look.filename)).href);
        const reports = await browser.read('(' + inspectLaneClearance + ')()');
        assert.deepEqual(reports.map(report => report.board), ['part-backend', 'part-api', 'part-keys'], where);
        const [backend, api] = reports;
        assert.deepEqual(backend.changedWithoutRefusal, ['Read the shelf'], where);
        assert.deepEqual(backend.noteRingCounts, [1, 1, 2], 'all Backend changed boxes keep their note rings / ' + where);
        assert.deepEqual(api.noteRingCounts, [3], 'API note still names its three changed boxes / ' + where);
        for (const { board, labels, circles, rings, labelHits, crowding } of reports) {
          assert.ok(labels > 0 && rings > 0 && circles > 0, board + ' / ' + where);
          collisions.push(...labelHits.map(hit => [where, board, ...hit]));
          collisions.push(...crowding.map(hit => [where, board, ...hit]));
        }
        if (width === 500) {
          assert.ok(reports.every(report => report.lines === 0 && report.tips === 0), 'narrow note fallback / ' + where);
        } else {
          assert.ok(backend.lines > 0 && backend.tips > 0, 'visible Backend connectors / ' + where);
          assert.ok(api.lines > 0, 'visible API connectors / ' + where);
          assert.ok(api.tipTargets.includes('Paper available?') && api.tipTargets.includes('Unavailable'),
            'stacked API boxes retain both safe tips / ' + where);
          assert.equal(api.sideMarks, 1, 'side proof keeps its ring / ' + where);
          if (backend.tipTargets.includes('Read the shelf')) unsafeRoutes.push('other lane / ' + where);
          if (api.sideTips) unsafeRoutes.push('side proof / ' + where);
        }
      }
    }
    assert.deepEqual(collisions, [], 'lane ink must clear label text and arrow tips must have room');
    assert.deepEqual(unsafeRoutes, [], 'notes keep the numbers of boxes beyond a proven route');
  } finally {
    await browser.close();
  }
});

test('dense nine-stage pen rings clear Changed badges without moving the lane board', browserCheck, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-dense-lane-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await drawDenseLaneBoard(dir);
  const browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  try {
    await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
    // A Mac's scrollbars float over the page. Windows keeps a gutter for them
    // beside the diagram, about 15px. Widen the window by that gutter so the
    // board gets the same room everywhere and stays the dense nine-stage board.
    await browser.navigate(pathToFileURL(path.join(dir, 'compared.html')).href);
    const gutter = await browser.read('(() => { const s = document.querySelector(".scrolling"); return s.offsetWidth - s.clientWidth; })()');
    for (const look of diagramLooks('compared.html')) {
      const marked = path.join(dir, look.filename);
      const reference = path.join(dir, 'without-pen-' + look.filename);
      await writeFile(reference, removeChangePen(await readFile(marked, 'utf8')));
      for (const width of [1096, 1650]) {
        const where = look.filename + ' at ' + width + 'px' + (gutter ? ' plus a ' + gutter + 'px scrollbar' : '');
        await browser.send('Emulation.setDeviceMetricsOverride', {
          width: width + gutter, height: 982, deviceScaleFactor: 1, mobile: false,
        });
        await browser.navigate(pathToFileURL(reference).href);
        const baseline = await browser.read('(' + inspectPenBoards + ')()');
        await browser.navigate(pathToFileURL(marked).href);
        const measured = await browser.read('(' + inspectPenBoards + ')()');
        assert.deepEqual(measured.map(page => page.shape), baseline.map(page => page.shape), where);
        const [lane] = await browser.read('(' + inspectLaneClearance + ')()');
        assert.equal(lane.stages, 9, where);
        assert.ok(lane.narrowestMarkedCardWidth > 0 && lane.narrowestMarkedCardWidth < 100,
          'fixture uses dense marked cards / ' + where);
        assert.ok(lane.rings >= 4 && lane.rings === lane.circles, 'all four route cards keep their pen / ' + where);
        assert.deepEqual(lane.labelHits, [], 'pen ink clears the dense board’s labels and badges / ' + where);
        assert.deepEqual(lane.crowding, [], 'visible arrow tips remain separate / ' + where);
      }
    }
  } finally {
    await browser.close();
  }
});

async function drawMarkedFixture(dir, changeQuestion = false) {
  const folder = path.join(dir, 'project');
  await mkdir(folder);
  const stable = { file: 'route.txt', startLine: 1, endLine: 1 };
  const changed = { file: 'decision.txt', startLine: 2, endLine: 2 };
  const card = (id, kind, title) => ({ id, kind, title, description: title + '.', proof: stable });
  const list = {
    project: 'Record desk',
    overview: { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
      title === 'Backend' ? { title, status: 'found', description: 'Read a record.', ...stable } : { title, status: 'missing' }) },
    pages: { backend: {
      nodes: [
        card('receive', 'step', 'Receive a record'),
        { ...card('verify', 'question', 'Can this record open?'),
          proof: changeQuestion ? { ...changed, startLine: 1, endLine: 1 } : stable,
          no: { title: 'Access declined', description: 'Decline access.', proof: changed } },
        card('display', 'end', 'Read the record'),
      ],
      paths: [{ name: 'Read the record', steps: ['receive', 'verify'], ends: ['display'] }],
    } },
  };
  const input = path.join(dir, 'cards.json');
  const original = path.join(dir, 'original.html');
  const source = path.join(folder, changed.file);
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  await writeFile(path.join(folder, stable.file), 'Receive, check, and display the record.\n');
  await writeFile(source, 'Access rule\nDecline when locked.\n');
  await writeFile(input, JSON.stringify(list));
  execFileSync(process.execPath, [cli, folder, input, original]);
  await writeFile(source, (changeQuestion ? 'Updated access rule' : 'Access rule') + '\nDecline when closed.\n');
  const marked = path.join(dir, 'compared.html');
  execFileSync(process.execPath, [cli, '--mark', folder, original, marked]);
  return { cli, folder, marked };
}

// Read real rendered geometry in the inspector, with page scripts disabled.
function inspectBackend() {
  const board = document.querySelector('#part-backend');
  const page = board.closest('.diagram-page');
  page.scrollIntoView({ block: 'start' });
  const pageBounds = page.getBoundingClientRect();
  const boardBounds = board.getBoundingClientRect();
  const bounds = el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x - pageBounds.x, y - pageBounds.y, width, height];
  };
  const cards = [...board.querySelectorAll('.part-card')];
  const note = page.querySelector('.change-pen-note');
  const shape = {
    board: bounds(board),
    cards: cards.map(card => [card.id, ...bounds(card)]),
  };
  const boardDocumentY = boardBounds.y + board.closest('main').scrollTop;
  if (!note) return { shape, boardDocumentY };
  const noteBounds = note.getBoundingClientRect();
  const area = board.querySelector('.part-main');
  const areaBounds = area.getBoundingClientRect();
  const style = getComputedStyle(note);
  const obstacles = [...cards, ...board.querySelectorAll([
    '.part-main > h3', '.part-main > p', '.lane-heading', '.lane-stage-row > span',
    '.lane-mobile-stage', '.lane-wire b', '.lane-stroke', '.lane-tip',
  ].join(','))];
  function overlaps(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.left < noteBounds.right && r.right > noteBounds.left
      && r.top < noteBounds.bottom && r.bottom > noteBounds.top;
  }
  return {
    shape,
    boardDocumentY,
    text: note.innerText.replace(/\s+/gu, ' ').trim(),
    font: [style.fontFamily, style.fontSize],
    foreground: style.color,
    boardBackground: getComputedStyle(area).backgroundColor,
    pageBackground: getComputedStyle(document.documentElement).backgroundColor,
    marks: page.querySelectorAll('.change-pen-mark').length,
    circles: page.querySelectorAll('.change-pen-circle').length,
    lines: [...page.querySelectorAll('.change-pen-connector')].filter(connector =>
      [...connector.querySelectorAll('.change-pen-line')].some(el => el.getBoundingClientRect().width > 0)).length,
    notes: page.querySelectorAll('.change-pen-note').length,
    collisions: obstacles.filter(overlaps).map(el => [el.id || el.className || el.textContent, bounds(el)]),
    noteBounds: bounds(note),
    inBoard: noteBounds.left >= areaBounds.left && noteBounds.right <= areaBounds.right
      && noteBounds.top >= areaBounds.top && noteBounds.bottom <= areaBounds.bottom,
    underBoard: noteBounds.top >= boardBounds.bottom,
    scripts: document.scripts.length,
    animations: document.getAnimations().length,
  };
}

function contrast(ink, paper) {
  function luminance(rgb) {
    const channels = rgb.match(/\d+/gu).slice(0, 3).map(channel => {
      const value = Number(channel) / 255;
      return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
    });
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  }
  const a = luminance(ink);
  const b = luminance(paper);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function inspectPanelLayers() {
  const panel = document.querySelector('.panel:target');
  if (!panel) throw new Error('The changed box did not open its panel.');
  const box = document.querySelector('a:has(> .change-pen-mark)');
  box.scrollIntoView({ block: 'start' });
  const cover = panel.getBoundingClientRect();
  const marks = Array.from(document.querySelectorAll([
    '.change-pen-circle', '.change-pen-number', '.change-pen-line', '.change-pen-tip', '.change-pen-note',
  ].join(',')));
  let checked = 0;
  const coveringPanel = [];
  for (const mark of marks) {
    const rect = mark.getBoundingClientRect();
    const left = Math.max(rect.left, cover.left + 20);
    const right = Math.min(rect.right, cover.right - 20);
    const top = Math.max(rect.top, cover.top + 20);
    const bottom = Math.min(rect.bottom, cover.bottom - 20);
    if (left >= right || top >= bottom) continue;
    // Include the otherwise inert pen in hit testing without altering paint order.
    mark.style.pointerEvents = mark instanceof SVGElement ? 'bounding-box' : 'auto';
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    if (!panel.contains(hit)) coveringPanel.push(mark.getAttribute('class'));
    mark.style.removeProperty('pointer-events');
    checked++;
  }
  return { checked, coveringPanel, underHeader: cover.top >= document.querySelector('header').getBoundingClientRect().bottom };
}

function inspectConnectors() {
  return [...document.querySelectorAll('.change-pen-connector')]
    .map(connector => [connector, [...connector.querySelectorAll('.change-pen-line')]
      .find(line => line.getBoundingClientRect().width > 0 && line.getBoundingClientRect().height > 0)])
    .filter(([, line]) => line)
    .map(([connector, line]) => {
      const target = document.getElementById(connector.dataset.penBox);
      const note = document.querySelector('.change-pen-note[data-pen-note="' + connector.dataset.penNote + '"]');
      const cell = document.querySelector('.change-pen-cell[data-pen-note="' + connector.dataset.penNote + '"]');
      const box = target.getBoundingClientRect();
      const noteBounds = note.getBoundingClientRect();
      const cellBounds = cell.getBoundingClientRect();
      const tip = connector.querySelector('.change-pen-tip path') ??
        document.querySelector('.change-pen-tip[data-pen-box="' + connector.dataset.penBox + '"] path');
      const stroke = line.getBoundingClientRect();
      // The open, symmetric arrow tip's midpoint is its apex.
      const apex = tip.getPointAtLength(tip.getTotalLength() / 2).matrixTransform(tip.getScreenCTM());
      const tipBounds = tip.getBoundingClientRect();
      const arrows = [...target.closest('.lane-track').querySelectorAll('.lane-across .lane-tip')]
        .map(element => element.getBoundingClientRect())
        .filter(arrow => arrow.top > box.top && arrow.bottom < box.bottom &&
          Math.min(Math.abs(arrow.right - box.left), Math.abs(arrow.left - box.right)) < 8);
      return {
        title: target.querySelector('.part-title').textContent,
        width: stroke.width,
        height: stroke.height,
        tipHeight: tipBounds.height,
        cornerGap: Math.min(Math.abs(box.left - apex.x), Math.abs(box.right - apex.x)),
        apexY: apex.y,
        boxMiddle: box.top + box.height / 2,
        boxBottom: box.bottom,
        arrowClearance: arrows.map(arrow => apex.y - arrow.bottom),
        cellOverflow: [cellBounds.left - noteBounds.left, cellBounds.top - noteBounds.top,
          noteBounds.right - cellBounds.right, noteBounds.bottom - cellBounds.bottom],
      };
    });
}

test('a pen tip reaches the refusal’s middle and the question’s lower corner after one agreement', browserCheck, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-connector-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const firstDir = path.join(dir, 'first');
  const secondDir = path.join(dir, 'second');
  await mkdir(firstDir);
  await mkdir(secondDir);
  const first = await drawMarkedFixture(firstDir);
  const { cli, folder, marked } = await drawMarkedFixture(secondDir, true);
  const boxes = JSON.parse(execFileSync(process.execPath, [cli, '--changed', folder, marked], { encoding: 'utf8' }));
  assert.equal(boxes.length, 2, 'the question and its refusal start changed');
  const refusal = boxes.find(box => box.title === 'Access declined');
  const agreement = path.join(dir, 'agreement.json');
  await writeFile(agreement, JSON.stringify({ agreed: [{ card: refusal.card, fingerprint: refusal.fingerprint }] }));
  const applied = path.join(dir, 'applied.html');
  execFileSync(process.execPath, [cli, '--apply', folder, marked, agreement, applied]);

  const browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  try {
    await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
    await browser.send('Emulation.setDeviceMetricsOverride', { width: 1512, height: 982, deviceScaleFactor: 1, mobile: false });
    for (const [filename, title, rising] of [
      [first.marked, 'Access declined', false], [applied, 'Can this record open?', true],
    ]) {
      for (const look of diagramLooks(path.basename(filename))) {
        await browser.navigate(pathToFileURL(path.join(path.dirname(filename), look.filename)).href);
        const connectors = await browser.read('(' + inspectConnectors + ')()');
        assert.equal(connectors.length, 1, look.filename);
        const [painted] = connectors;
        assert.equal(painted.title, title);
        assert.ok(painted.width > 0 && painted.height > 0 && painted.tipHeight > 0,
          `${look.filename} connector and arrow tip must have real area (${painted.width}×${painted.height})`);
        assert.ok(painted.cellOverflow.every(edge => edge <= 1),
          `${look.filename} note stays in its cell (left/top/right/bottom overflow ${painted.cellOverflow.join('/')}px)`);
        assert.ok(painted.cornerGap < 24,
          `${look.filename} tip sits near a side (gap ${painted.cornerGap}px)`);
        if (rising) {
          assert.ok(painted.apexY > painted.boxMiddle && Math.abs(painted.apexY - painted.boxBottom) < 22,
            `${look.filename} tip at y=${painted.apexY} reaches the lower corner (bottom ${painted.boxBottom})`);
          assert.ok(painted.arrowClearance.length > 0 && painted.arrowClearance.every(gap => gap > 0),
            `${look.filename} tip stays below the original incoming arrow`);
        } else {
          assert.ok(Math.abs(painted.apexY - painted.boxMiddle) < 12,
            `${look.filename} tip reaches the refusal’s middle (y=${painted.apexY}, middle ${painted.boxMiddle})`);
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('pen stays outside board content and keeps board geometry, fallback and keyboard behavior in all four looks', browserCheck, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-browser-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await drawMarkedFixture(dir);
  const browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  try {
    await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
    for (const look of diagramLooks('compared.html')) {
      const markedPath = path.join(dir, look.filename);
      const reference = path.join(dir, 'without-pen-' + look.filename);
      // Same comparison colours, tags, captions, and date, with only the pen stripped.
      await writeFile(reference, removeChangePen(await readFile(markedPath, 'utf8')));
      for (const width of [1512, 500]) {
        const where = look.filename + ' at ' + width + 'px';
        await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 982, deviceScaleFactor: 1, mobile: false });
        await browser.navigate(pathToFileURL(reference).href);
        const baseline = await browser.read('(' + inspectBackend + ')()');
        await browser.navigate(pathToFileURL(markedPath).href);
        const drawn = await browser.read('(' + inspectBackend + ')()');
        assert.ok(baseline.shape.cards.length >= 4, 'fixture must exercise multiple cards');
        assert.deepEqual(drawn.shape, baseline.shape, 'board and all cards keep their position and size in ' + where);
        if (width === 1512) assert.equal(drawn.boardDocumentY, baseline.boardDocumentY, 'board keeps its document position in ' + where);
        assert.deepEqual([drawn.marks, drawn.circles, drawn.notes], [1, 1, 1], where);
        assert.equal(drawn.text, '1 Start here. Line 2 of decision.txt changed. Press the box to see it.', where);
        assert.match(drawn.font[0], /Patrick Hand/u, where);
        assert.equal(drawn.font[1], '17px', where);
        assert.deepEqual(drawn.collisions, [], 'note clears every card, label and arrow in ' + where +
          ', note x/y/w/h ' + drawn.noteBounds.join('/'));
        assert.equal(drawn.scripts, 0, where);
        assert.equal(drawn.animations, 0, where);
        const desktop = width === 1512;
        assert.equal(drawn.inBoard, desktop, where);
        assert.equal(drawn.underBoard, !desktop, where);
        assert.equal(drawn.lines, desktop ? 1 : 0, where);
        const ratio = contrast(drawn.foreground, desktop ? drawn.boardBackground : drawn.pageBackground);
        assert.ok(ratio >= 4.5, 'pen text contrast in ' + where + ': ' + ratio.toFixed(2) + ':1');
        t.diagnostic(where + ' note contrast ' + ratio.toFixed(2) + ':1');
        if (desktop && look.filename === 'compared.html') {
          // Exercise the same stylesheet with its guarded placement rules omitted.
          await browser.read(`(() => {
            let removed = 0;
            for (const css of document.styleSheets) {
              for (let i = css.cssRules.length - 1; i >= 0; i--) {
                const rule = css.cssRules[i];
                if (rule.type !== CSSRule.SUPPORTS_RULE || !rule.conditionText.includes('anchor(')) continue;
                css.deleteRule(i);
                removed++;
              }
            }
            if (!removed) throw new Error('Missing guarded placement rules.');
          })()`);
          const fallback = await browser.read('(' + inspectBackend + ')()');
          assert.ok(fallback.underBoard, 'a browser without anchor placement uses the same numbered note under the board');
          assert.equal(fallback.text, drawn.text);
          assert.equal(fallback.lines, 0);
        }
      }

      const note = '.change-pen-note';
      const target = await browser.read('document.querySelector(' + JSON.stringify(note) + ').hash.slice(1)');
      for (let i = 0; i < 24; i++) {
        await browser.key('Tab');
        if (await browser.read('document.activeElement.matches(' + JSON.stringify(note) + ')')) break;
      }
      assert.ok(await browser.read("document.activeElement.matches('.change-pen-note:focus-visible') && " +
        'parseFloat(getComputedStyle(document.activeElement).outlineWidth) >= 2'), look.filename + ' note focus ring');
      await browser.key('Enter');
      assert.equal(await browser.read('document.activeElement.id'), target, look.filename + ' note links to changed box');
      await browser.key('Enter');
      const layers = await browser.read('(' + inspectPanelLayers + ')()');
      assert.ok(layers.underHeader, look.filename + ' panel opens below the title bar');
      assert.ok(layers.checked > 0, look.filename + ' panel overlaps an area painted by the pen');
      assert.deepEqual(layers.coveringPanel, [], look.filename + ' no pen appears over the panel');
    }
  } finally {
    await browser.close();
  }
});

import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));

export async function drawPenBoards(dir, file, { labelClearance = false } = {}) {
  const folder = path.join(dir, 'project');
  await mkdir(folder, { recursive: true });
  const proof = (file, startLine = 1) => ({ file, startLine, endLine: startLine });
  const stable = proof('steady.txt');
  const shared = proof(file, 40);
  const second = proof('decision.txt');
  const box = (title, evidence = stable) => ({ title, description: title + '.', proof: evidence });
  const route = (stem, question, refusal) => [
    { ...box('Read ' + stem), id: stem + '-read', kind: 'step' },
    { ...box('Find ' + stem), id: stem + '-find', kind: 'step' },
    { ...box('May I open ' + stem + '?', question), id: stem + '-check', kind: 'question',
      no: box('Cannot open ' + stem, refusal) },
    { ...box('Show ' + stem), id: stem + '-show', kind: 'end' },
  ];
  const stableRoute = route('folder', stable, second);
  const changeRoute = route('paper', shared, labelClearance ? shared : stable);
  const routes = [stableRoute, changeRoute];
  if (labelClearance) routes.push([
    { ...box('Read the shelf', proof('direct.txt')), id: 'shelf-read', kind: 'step' },
    { ...box('Show the shelf'), id: 'shelf-show', kind: 'end' },
  ]);
  const partNames = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
  const endBoxes = ['backend.1', 'backend.2', 'backend.3', 'backend.4'];
  const list = {
    project: 'Record desk',
    overview: { cards: partNames.map(title => ({
      title, description: 'Shows the recorded operation.',
      status: 'found', ...(title === 'API' ? shared : stable),
    })) },
    pages: {
      frontend: {
        screens: [{ id: 'list', ...box('List', proof('view.txt')) }, { id: 'detail', ...box('Detail') }],
        arrows: [{ from: 'list', to: 'detail', label: 'Open detail', proof: stable }],
        shared: [], pages: [],
      },
      backend: {
        nodes: routes.flat(),
        paths: routes.map(route => ({
          name: route[0].title, steps: route.slice(0, -1).map(box => box.id), ends: [route.at(-1).id],
        })),
      },
      api: [{
        proof: stable, caller: box('Reader'), door: box('GET /paper'),
        check: box('Paper available?', shared), refusal: box('Unavailable', labelClearance ? shared : stable),
        returns: box('Paper', labelClearance ? stable : shared),
      }],
      database: {
        sheets: [
          { id: 'records', name: 'Records', proof: stable, columns: [
            { name: 'state', meaning: 'Current state.', proof: proof('state.txt') },
          ] },
          { id: 'paper', name: 'Paper', proof: stable, columns: [{ name: 'size', meaning: 'Paper size.' }] },
        ],
        links: [{ from: 'records', to: 'paper', label: 'Uses paper', proof: stable }],
      },
      keys: [{ proof: stable, key: box('PAPER'), location: box('Settings'), uses: box('Press', proof('settings.txt')) }],
      endToEnd: {
        paths: [{ name: 'Read a folder', boxes: endBoxes }],
        board: {
          cards: [{ id: 'board.limit', title: 'Reading limit', proof: proof('limit.txt') }],
          stages: ['Read', 'Find', 'Check', 'Show'].map((heading, index) => ({ heading, boxes: [endBoxes[index]] })),
          numbers: ['board.limit'],
          membership: [{ ref: 'board.limit', paths: [1] }],
        },
      },
      boards: {
        backend: labelClearance ? {
          side: [],
          lanes: [{ row: 3, name: 'Shelf' }, { row: 1, name: 'Folder' }, { row: 2, name: 'Paper' }],
        } : { side: [] },
        api: { side: labelClearance ? [1] : [], band: [] },
      },
    },
  };
  const inputs = ['decision.txt', 'view.txt', 'state.txt', 'settings.txt', 'limit.txt'];
  if (labelClearance) inputs.push('direct.txt');
  const unchanged = 'This procedure reads the saved record.';
  const changed = 'This procedure opens the saved record.';
  const source = word => Array.from({ length: 40 }, (_, index) =>
    index === 39 ? word : 'A separate recorded operation ' + (index + 1) + '.').join('\n') + '\n';
  await writeFile(path.join(folder, stable.file), 'Read the selected record.\n');
  await writeFile(path.join(folder, file), source(unchanged));
  for (const name of inputs) await writeFile(path.join(folder, name), unchanged + '\n');
  const cards = path.join(dir, 'cards.json');
  const original = path.join(dir, 'original.html');
  const marked = path.join(dir, 'compared.html');
  await writeFile(cards, JSON.stringify(list));
  execFileSync(process.execPath, [cli, folder, cards, original]);
  await writeFile(path.join(folder, file), source(changed));
  for (const name of inputs) await writeFile(path.join(folder, name), changed + '\n');
  execFileSync(process.execPath, [cli, '--mark', folder, original, marked]);
  return marked;
}

export async function drawDenseLaneBoard(dir) {
  const folder = path.join(dir, 'project');
  await mkdir(folder);
  const proof = file => ({ file, startLine: 1, endLine: 1 });
  const stable = proof('steady.txt');
  const changed = proof('approval.txt');
  const steps = ['Read the document', 'Locate its record', 'Check the rule', 'Open the file',
    'Read the pages', 'Find the entry', 'Copy the number', 'Save the result', 'Show the result'];
  const nodes = steps.map((title, index) => ({
    id: 'step-' + index, title, proof: [0, 2, 3].includes(index) ? changed : stable,
    kind: index === 2 ? 'question' : index === 8 ? 'end' : 'step',
    ...(index === 2 ? { no: { title: 'Access declined', proof: changed } } : {}),
  }));
  const list = {
    project: 'Document shelf',
    overview: { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
      title === 'Backend' ? { title, status: 'found', description: 'Reads a document.', ...stable } : { title, status: 'missing' }) },
    pages: { backend: { nodes, paths: [{
      name: 'Review the shelf', steps: nodes.slice(0, -1).map(node => node.id), ends: [nodes.at(-1).id],
    }] } },
  };
  const cards = path.join(dir, 'cards.json');
  const original = path.join(dir, 'original.html');
  const marked = path.join(dir, 'compared.html');
  await writeFile(cards, JSON.stringify(list));
  await writeFile(path.join(folder, stable.file), 'Read the selected document.\n');
  await writeFile(path.join(folder, changed.file), 'Open the document when approved.\n');
  execFileSync(process.execPath, [cli, folder, cards, original]);
  await writeFile(path.join(folder, changed.file), 'Open the document when signed.\n');
  execFileSync(process.execPath, [cli, '--mark', folder, original, marked]);
  return marked;
}

// Runs in Chrome's inspector, including when the drawing itself cannot run scripts.
export function inspectPenBoards() {
  const boardSelector = '.overview, .part-board, .composed-board';
  const cardSelector = '.overview .card, .part-card, .board-box';
  const obstacleSelector = [
    cardSelector, '.lane-stage-row > span', '.lane-mobile-stage', '.lane-heading', '.lane-wire b',
    '.lane-stroke', '.lane-tip', '.gb-col-name', '.gb-lane-head', '.gb-mark',
    '.gb-wire', '.part-tools', '.part-counts', '.part-main > h3', '.part-main > p',
    '.part-side > h3', '.part-band > h3', '.part-band > p', '.board-heading', '.board-path',
    '.board-stages', '.board-mobile-stage', '.board-written', '.board-done', '.board-entry-rail',
    '.board-drop', '.end-wire path', '.end-wire text',
  ].join(',');
  const visible = el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const within = (rect, area, tolerance = .1) =>
    rect.left >= area.left - tolerance && rect.top >= area.top - tolerance &&
    rect.right <= area.right + tolerance && rect.bottom <= area.bottom + tolerance;
  const overlaps = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
  return [...document.querySelectorAll('.diagram-page:has(' + boardSelector + ')')].map(page => {
    const board = page.querySelector(boardSelector);
    const frame = page.getBoundingClientRect();
    const boardRect = board.getBoundingClientRect();
    const shape = el => {
      const rect = el.getBoundingClientRect();
      return [rect.left - frame.left, rect.top - frame.top, rect.width, rect.height]
        .map(n => Number(n.toFixed(2)));
    };
    const names = el => el.id || el.getAttribute('class') || el.tagName;
    const obstacles = [...page.querySelectorAll(obstacleSelector)].filter(visible);
    const notes = [...page.querySelectorAll('.change-pen-note')].filter(visible);
    const cells = [...page.querySelectorAll('.change-pen-cell')].filter(visible);
    return {
      title: page.querySelector('h2').textContent,
      shape: [shape(board), ...[...board.querySelectorAll(cardSelector + ', .card')].filter(visible).map(shape)],
      lines: [...page.querySelectorAll('.change-pen-connector')]
        .filter(connector => [...connector.querySelectorAll('.change-pen-line')].some(visible))
        .map(({ dataset }) => ({
          note: dataset.penNote,
          box: dataset.penBox,
          ring: Number(document.getElementById(dataset.penBox)?.querySelector('.change-pen-number')?.textContent),
        })),
      notes: notes.map(note => {
        const rect = note.getBoundingClientRect();
        const cell = cells.find(cell => cell.dataset.penNote === note.dataset.penNote);
        const cellRect = cell?.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(note.querySelector('.change-pen-copy') ?? note);
        const wordRects = [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0);
        return {
          id: note.dataset.penNote,
          text: note.innerText.replace(/\s+/gu, ' ').trim(),
          fontSize: getComputedStyle(note).fontSize,
          inBoard: within(rect, boardRect),
          underBoard: rect.top >= boardRect.bottom - .1,
          inCell: Boolean(cellRect && within(rect, cellRect)),
          // The hand font's descenders can extend two pixels past the line
          // box. The rotated font envelopes must still fit within half a
          // pixel of the cell, accounting for fractional rasterization.
          textFits: note.scrollWidth <= note.clientWidth + 1 && note.scrollHeight <= note.clientHeight + 3 &&
            (!within(rect, boardRect) || Boolean(cellRect && wordRects.every(r => within(r, cellRect, .5)))),
          collisions: [...obstacles, ...notes.filter(other => other !== note)]
            .filter(el => overlaps(rect, el.getBoundingClientRect())).map(names),
          target: document.getElementById(note.hash.slice(1))?.id ?? null,
          rings: [...note.querySelectorAll('.change-pen-number')].map(ring => Number(ring.textContent)),
        };
      }),
    };
  });
}

export function inspectLaneInk() {
  const failures = [];
  let visibleStrokes = 0;
  for (const board of document.querySelectorAll('.part-board:has(.lane-map)')) {
    const page = board.closest('.diagram-page');
    page.scrollIntoView({ block: 'start' });
    for (const line of page.querySelectorAll('.change-pen-line')) {
      const area = line.getBoundingClientRect();
      if (!area.width || !area.height) continue;
      const connector = line.closest('.change-pen-connector');
      const others = [...board.querySelectorAll('.lane-track .part-card')]
        .filter(card => card.id !== connector.dataset.penBox)
        .map(card => [card, card.getBoundingClientRect()]);
      const path = line.querySelector('path');
      if (!path) continue;
      path.style.pointerEvents = 'stroke';
      const distance = path.getTotalLength();
      const matrix = path.getScreenCTM();
      try {
        for (let step = 1; step < 100; step++) {
          const { x, y } = path.getPointAtLength(step / 100 * distance).matrixTransform(matrix);
          // This probe checks paint order. The transparent hit paths sit in
          // the same gaps as visible ink but do not paint over it.
          const elements = document.elementsFromPoint(x, y)
            .filter(element => !element.closest('.change-pen-hit,.change-pen-tip-hit'));
          const index = elements.indexOf(path);
          const inside = others.find(([, r]) =>
            x > r.left + 12 && x < r.right - 12 && y > r.top + 8 && y < r.bottom - 8);
          if (inside) {
            const [card] = inside;
            const cardIndex = elements.findIndex(element => card.contains(element));
            if (index >= 0 && (cardIndex < 0 || index < cardIndex)) failures.push(card.id);
          } else if (index === 0) {
            visibleStrokes++;
          }
        }
      } finally {
        path.style.removeProperty('pointer-events');
      }
    }
  }
  return { failures: [...new Set(failures)], visibleStrokes };
}

export function inspectOverviewInk() {
  const overlaps = [];
  for (const path of document.querySelectorAll('.overview .change-pen-circle path')) {
    const card = path.closest('.card');
    const words = [...card.querySelectorAll('.card-title,.card-description,.file')].flatMap(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
    });
    const length = path.getTotalLength();
    const matrix = path.getScreenCTM();
    for (let step = 0; step <= 250; step++) {
      const { x, y } = path.getPointAtLength(length * step / 250).matrixTransform(matrix);
      if (words.some(rect => x > rect.left && x < rect.right && y > rect.top && y < rect.bottom)) {
        overlaps.push(card.id);
        break;
      }
    }
  }
  return overlaps;
}

export function inspectLaneClearance() {
  const labelSelectors = [
    '.lane-heading', '.lane-stage-row > span', '.lane-mobile-stage', '.lane-wire b',
    '.part-main > h3', '.part-main > p', '.part-side > h3', '.part-band > h3', '.part-band > p',
    '.part-key b', '.part-key li', '.part-filters label', '.part-counts > b', '.part-counts > span',
  ];
  const cardWords = '.part-title,.part-quiet';
  const labelRectangles = '.lane-wire b,.part-tag,.changed-tag';
  const visible = rect => rect.width > 0 && rect.height > 0;
  const labelBoxes = el => {
    if (el.matches(labelRectangles)) return [el.getBoundingClientRect()].filter(visible);
    // A heading is a block. Use the browser's text fragments at every
    // line of its actual rendering, including headings that wrap.
    const range = document.createRange();
    range.selectNodeContents(el);
    const fragments = [...range.getClientRects()].filter(visible);
    if (!el.matches(cardWords)) return fragments;
    // The card's text block can clip a long line with an ellipsis.
    const clip = el.getBoundingClientRect();
    return fragments.map(rect => ({
      left: Math.max(clip.left, rect.left), right: Math.min(clip.right, rect.right),
      top: Math.max(clip.top, rect.top), bottom: Math.min(clip.bottom, rect.bottom),
    })).filter(rect => rect.right > rect.left && rect.bottom > rect.top);
  };
  const distanceToBox = ({ x, y }, r) => Math.hypot(
    Math.max(r.left - x, x - r.right, 0), Math.max(r.top - y, y - r.bottom, 0));
  const title = el => el?.querySelector('.part-title')?.textContent ?? el?.id;
  const sample = path => {
    const matrix = path.getScreenCTM();
    const length = path.getTotalLength();
    // Bound screen-space distance between consecutive points to 0.5px
    // even when the SVG viewBox is stretched differently along each axis.
    const scaleBound = Math.hypot(matrix.a, matrix.b, matrix.c, matrix.d);
    const count = Math.max(1, Math.ceil(length * scaleBound * 2));
    return Array.from({ length: count + 1 }, (_, i) =>
      path.getPointAtLength(i / count * length).matrixTransform(matrix));
  };
  const reports = [];
  for (const board of document.querySelectorAll('.part-board:has(.lane-map)')) {
    const page = board.closest('.diagram-page');
    const labels = [...board.querySelectorAll([...labelSelectors, cardWords, '.part-tag,.changed-tag'].join(','))]
      .flatMap(el => labelBoxes(el).map(rect => ({ rect, name: el.textContent.trim(), inCard: el.closest('.part-card') })));
    const rings = [...board.querySelectorAll('.change-pen-mark > .change-pen-number')].map(ring => {
      const rect = ring.getBoundingClientRect();
      return {
        rect, box: ring.closest('.part-card'),
        center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        radius: Math.max(rect.width, rect.height) / 2,
      };
    }).filter(ring => visible(ring.rect));
    const ink = [];
    for (const kind of ['line', 'tip', 'circle']) {
      for (const path of page.querySelectorAll('.change-pen-' + kind + ' path')) {
        if (!visible(path.ownerSVGElement.getBoundingClientRect())) continue;
        const connector = path.closest('.change-pen-connector');
        const box = kind === 'circle' ? path.closest('.part-card') : document.getElementById(connector.dataset.penBox);
        // Every pen stroke is non-scaling. Include its painted half-width
        // plus half of the maximum sampling interval.
        const radius = parseFloat(getComputedStyle(path).strokeWidth) / 2 + .25;
        ink.push({ kind, box, radius, points: sample(path) });
      }
    }
    const labelHits = [];
    for (const stroke of ink) {
      for (const label of labels) {
        // The connector layering test separately checks strokes masked by
        // the bodies of other cards. The card's own ink must clear its words.
        if (label.inCard && stroke.kind !== 'circle') continue;
        if (stroke.points.some(point => distanceToBox(point, label.rect) <= stroke.radius)) {
          labelHits.push([stroke.kind, title(stroke.box), label.name]);
        }
      }
    }
    for (const ring of rings) {
      for (const label of labels) {
        // The filled ring can hide a letter anywhere inside its outline.
        const nearest = distanceToBox(ring.center, label.rect);
        if (nearest <= ring.radius) labelHits.push(['ring', title(ring.box), label.name]);
      }
    }
    const tips = ink.filter(stroke => stroke.kind === 'tip');
    const crowding = [];
    const widestRing = Math.max(22, ...rings.map(ring => ring.rect.width));
    for (const [index, tip] of tips.entries()) {
      for (const ring of rings) {
        const gap = Math.min(...tip.points.map(({ x, y }) => Math.hypot(x - ring.center.x, y - ring.center.y))) -
          tip.radius - ring.radius;
        if (gap < (tip.box === ring.box ? 0 : ring.rect.width)) {
          crowding.push([title(tip.box), 'ring of ' + title(ring.box), Number(gap.toFixed(2))]);
        }
      }
      for (const other of tips.slice(index + 1)) {
        let gap = Infinity;
        for (const a of tip.points) {
          for (const b of other.points) gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y));
        }
        gap -= tip.radius + other.radius;
        if (gap < widestRing) crowding.push([title(tip.box), 'tip for ' + title(other.box), Number(gap.toFixed(2))]);
      }
    }
    reports.push({
      board: board.id, labels: labels.length, rings: rings.length, tips: tips.length,
      stages: board.querySelectorAll('.lane-stage-row > span').length,
      narrowestMarkedCardWidth: Math.min(...rings.map(ring => ring.box.getBoundingClientRect().width)),
      lines: ink.filter(stroke => stroke.kind === 'line').length, labelHits, crowding,
      circles: ink.filter(stroke => stroke.kind === 'circle').length,
      tipTargets: tips.map(tip => title(tip.box)),
      noteRingCounts: [...page.querySelectorAll('.change-pen-note')]
        .map(note => note.querySelectorAll('.change-pen-number').length),
      sideMarks: rings.filter(ring => ring.box.closest('.part-side')).length,
      sideTips: tips.filter(tip => tip.box.closest('.part-side')).length,
      changedWithoutRefusal: [...board.querySelectorAll('.lane-track:not(:has(.lane-refusal)) .part-card:has(.change-pen-mark)')]
        .map(title),
    });
  }
  return reports;
}

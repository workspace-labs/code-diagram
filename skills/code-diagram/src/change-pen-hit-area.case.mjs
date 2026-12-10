import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { drawPenBoards } from './change-pen-board-test-helper.mjs';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';

// Run in Chrome so transformed SVG stroke hit testing and paint order come
// from the browser. Measure against the visible artwork, not the hit paths.
function inspectHitGrid() {
  const hitSelector = '.change-pen-hit,.change-pen-tip-hit';
  const inside = (rect, x, y) => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;

  function tracePoints(path) {
    const distance = path.getTotalLength();
    const matrix = path.getScreenCTM();
    return Array.from({ length: 129 }, (_, i) => path.getPointAtLength(distance * i / 128).matrixTransform(matrix));
  }

  function nearTrace(points, x, y) {
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1];
      const dx = points[i].x - start.x;
      const dy = points[i].y - start.y;
      const lengthSquared = dx * dx + dy * dy;
      const fraction = lengthSquared ? ((x - start.x) * dx + (y - start.y) * dy) / lengthSquared : 0;
      const t = Math.max(0, Math.min(1, fraction));
      if (Math.hypot(x - start.x - dx * t, y - start.y - dy * t) <= 6) return true;
    }
    return false;
  }

  const results = [];
  for (const page of document.querySelectorAll('.diagram-page:has(.change-pen-connector)')) {
    page.scrollIntoView({ block: 'start' });
    for (const connector of page.querySelectorAll('.change-pen-connector')) {
      const kind = connector.classList.contains('lane-level') ? 'lane-level' :
        connector.classList.contains('lane-rise') ? 'lane-rise' : 'first page';
      const pieces = new Map();
      for (const hit of connector.querySelectorAll(hitSelector)) {
        const tip = hit.classList.contains('change-pen-tip-hit');
        const visualSelector = tip ? '.change-pen-tip' : '.' + hit.className.replace('change-pen-hit', 'change-pen-curve').replaceAll(' ', '.');
        const paint = connector.querySelector(visualSelector);
        const rect = paint.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        pieces.set(hit, { rect, tip, traces: [...paint.querySelectorAll('path')].map(tracePoints) });
      }
      if (!pieces.size) continue;

      const rects = [...pieces.values()].map(piece => piece.rect);
      const left = Math.max(0, Math.ceil(Math.min(...rects.map(rect => rect.left)) - 110));
      const right = Math.min(innerWidth, Math.ceil(Math.max(...rects.map(rect => rect.right)) + 110));
      const top = Math.max(0, Math.ceil(Math.min(...rects.map(rect => rect.top)) - 110));
      const bottom = Math.min(innerHeight, Math.ceil(Math.max(...rects.map(rect => rect.bottom)) + 110));
      const result = { kind, box: connector.dataset.penBox, points: 0, strokes: 0, tips: 0,
        ghosts: 0, linksBlocked: 0, linksAbove: 0, example: null };
      for (let y = top; y < bottom; y += 3) {
        for (let x = left; x < right; x += 3) {
          result.points++;
          const target = document.elementFromPoint(x, y);
          const hit = target?.closest(hitSelector);
          if (hit?.closest('.change-pen-connector') === connector) {
            const piece = pieces.get(hit);
            if (!piece || !inside(piece.rect, x, y) || !piece.traces.some(trace => nearTrace(trace, x, y))) {
              result.ghosts++;
              result.example ??= { x, y, piece: hit.getAttribute('class'), rect: piece?.rect.toJSON() };
            } else if (piece.tip) {
              result.tips++;
            } else {
              result.strokes++;
            }
            if (document.elementsFromPoint(x, y).some(element => element.closest('a[href]'))) result.linksBlocked++;
          } else if (target?.closest('a[href]') && rects.some(rect => inside(rect, x, y)) &&
              document.elementsFromPoint(x, y).some(element => pieces.has(element.closest(hitSelector)))) {
            result.linksAbove++;
          }
        }
      }
      results.push(result);
    }
  }
  return results;
}

test('a 3px pointer grid finds only drawn pen strokes and tips and preserves links', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN for the pen hit-area grid.',
  timeout: 120000,
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-hit-grid-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const drawing = await drawPenBoards(dir, 'permit.txt', { labelClearance: true });
  browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
  const totals = { points: 0, strokes: 0, tips: 0, linksAbove: 0 };
  for (const { filename } of diagramLooks(path.basename(drawing))) {
    const kinds = new Set();
    for (const width of [1650, 1100, 1200, 1280, 1360, 1512]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 982, deviceScaleFactor: 1, mobile: false });
      await browser.navigate(pathToFileURL(path.join(dir, filename)).href);
      const results = await browser.read('(' + inspectHitGrid + ')()');
      assert.ok(results.length > 0, `${filename} ${width}px contains drawn connectors`);
      for (const result of results) {
        const label = `${filename} ${width}px ${result.kind} ${result.box}`;
        assert.equal(result.ghosts, 0, `${label} has an off-stroke hit at ${JSON.stringify(result.example)}`);
        assert.equal(result.linksBlocked, 0, `${label} never catches the pointer above a page link`);
        if (result.strokes) kinds.add(result.kind);
        for (const key of Object.keys(totals)) totals[key] += result[key];
      }
    }
    assert.deepEqual([...kinds].sort(), ['first page', 'lane-level', 'lane-rise'], filename + ' exercises a real hit on each kind of line');
  }
  assert.ok(totals.tips > 0 && totals.linksAbove > 0, 'the grid reaches tips and finds links above pen targets');
  t.diagnostic(`${totals.points} grid probes, ${totals.strokes} stroke hits, ${totals.tips} tip hits, ${totals.linksAbove} links above pen targets`);
});

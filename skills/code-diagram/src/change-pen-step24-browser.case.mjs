import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { drawPenBoards } from './change-pen-board-test-helper.mjs';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';

const browserCheck = {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN for the rendered panel and Notes checks.',
  timeout: 120000,
};
const currentDraw = fileURLToPath(new URL('./draw.mjs', import.meta.url));

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-step24-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(dir, { recursive: true, force: true });
  });
  await drawPenBoards(dir, 'permit.txt');
  // A second panel holds a long, multi-word change that wraps. The other
  // panels keep the small correction shared by several boards.
  await writeFile(path.join(dir, 'project', 'decision.txt'),
    'Decline opening when the documents are no longer approved. '.repeat(4).trimEnd() + '\n');
  function mark(draw, filename) {
    execFileSync(process.execPath, [
      draw, '--mark', path.join(dir, 'project'), path.join(dir, 'original.html'), path.join(dir, filename),
    ]);
  }
  mark(currentDraw, 'current.html');
  const step23 = process.env.CODE_DIAGRAM_STEP23_DRAW;
  if (step23) mark(step23, 'step23.html');
  browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
  return { dir, browser, step23, looks: diagramLooks('current.html') };
}

function read(browser, inspect, ...options) {
  return browser.read('(' + inspect + ')(...' + JSON.stringify(options) + ')');
}

async function open(browser, dir, filename, width) {
  await browser.navigate('about:blank');
  await browser.send('Emulation.setDeviceMetricsOverride', {
    width, height: 982, deviceScaleFactor: 1, mobile: false,
  });
  await browser.navigate(pathToFileURL(path.join(dir, filename)).href);
}

async function press(browser, { x, y }) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
}

function cardPoint(long) {
  const changed = long
    ? [...document.querySelectorAll('#part-backend .part-card[data-changed]')]
      .find(card => card.textContent.includes('Cannot open folder'))
    : document.querySelector('.overview a[data-changed]');
  changed.scrollIntoView({ block: 'center' });
  const rect = changed.getBoundingClientRect();
  return {
    x: rect.x + rect.width / 2, y: rect.y + rect.height / 2,
    number: Number(changed.querySelector('.change-pen-number').textContent),
  };
}

// Measure the ink along the rendered SVG stroke, counting its painted width.
// Browser text ranges detect all the physical lines in wrapped code.
function inspectPanel() {
  const panel = document.querySelector('.panel:target');
  const area = panel.getBoundingClientRect();
  const comparison = panel.querySelector('.what-changed');
  const rows = [...comparison.querySelectorAll('pre .source-line')];
  const realLines = panel.querySelector('pre[aria-label="Numbered source lines"]');
  const notes = [...comparison.querySelectorAll('.change-pen-panel-note')];
  const circles = [...comparison.querySelectorAll('.change-pen-code-circle path')];
  function fragments(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    return [...range.getClientRects()].filter(rect => rect.width && rect.height);
  }
  const texts = [...rows, ...realLines.querySelectorAll('.source-line')].flatMap(row =>
    [...row.querySelectorAll('code,.line-number')].flatMap(el => fragments(el).map(rect => ({
      rect, kind: el.className || el.tagName, row: row.querySelector('.line-number').textContent,
    }))));
  function firstInkHit(stroke) {
    const matrix = stroke.getScreenCTM();
    const length = stroke.getTotalLength();
    const samples = Math.ceil(length * Math.hypot(matrix.a, matrix.b, matrix.c, matrix.d) * 2);
    const radius = parseFloat(getComputedStyle(stroke).strokeWidth) / 2 + .25;
    for (let sample = 0; sample <= samples; sample++) {
      const { x, y } = stroke.getPointAtLength(sample * length / samples).matrixTransform(matrix);
      const hit = texts.find(({ rect }) => Math.hypot(Math.max(rect.left - x, x - rect.right, 0),
        Math.max(rect.top - y, y - rect.bottom, 0)) <= radius);
      if (hit) return { x, y, kind: hit.kind, row: hit.row, glyphs: hit.rect.toJSON() };
    }
    return null;
  }
  const inside = r => r.width > 0 && r.height > 0 && r.left >= area.left &&
    r.right <= area.right && r.top >= area.top && r.bottom <= area.bottom;
  const firstCode = fragments(realLines.querySelector('code'));
  return {
    realLinesStartVisible: firstCode.length > 0 && inside(firstCode[0]),
    realLinesOffset: firstCode[0] && Math.round(firstCode[0].top - area.bottom),
    horizontalOverflow: panel.scrollWidth - panel.clientWidth,
    circles: circles.map(stroke => ({
      aroundNow: stroke.closest('.source-line')?.querySelector('.line-number').textContent === 'now',
      inside: inside(stroke.ownerSVGElement.getBoundingClientRect()),
      inkHit: firstInkHit(stroke),
      motion: getComputedStyle(stroke).transitionDuration + ' / ' + getComputedStyle(stroke).animationName,
    })),
    notes: notes.map(note => ({
      inside: inside(note.getBoundingClientRect()),
      font: getComputedStyle(note).fontFamily,
      size: getComputedStyle(note).fontSize,
      number: Number(note.querySelector('.change-pen-number').textContent),
      underlines: [...note.querySelectorAll('u')].map(word => ({
        word: word.textContent, style: getComputedStyle(word).textDecorationStyle,
      })),
    })),
  };
}

function inspectBoards() {
  const main = document.querySelector('main');
  const frame = main.getBoundingClientRect();
  const bounds = el => {
    const rect = el.getBoundingClientRect();
    return [rect.left - frame.left + main.scrollLeft, rect.top - frame.top + main.scrollTop,
      rect.width, rect.height];
  };
  return [...main.querySelectorAll('.overview,.part-board,.composed-board')]
    .map(board => ({
      board: bounds(board),
      boxes: [...board.querySelectorAll('.card,.part-card,.board-box,.gb-entry')]
        .filter(box => box.getClientRects().length).map(box => [box.id, bounds(box)]),
    }));
}

test('the now-line circle and note fit the panel and clear the code in all four looks', browserCheck, async t => {
  const { dir, browser, looks, step23 } = await fixture(t);
  for (const [index, { filename }] of looks.entries()) {
    for (const width of [1100, 1280, 1650]) {
      const where = filename + ' at ' + width + 'px';
      let baseline;
      const baselinePanels = [];
      if (step23) {
        const step23Filename = diagramLooks('step23.html')[index].filename;
        await open(browser, dir, step23Filename, width);
        baseline = await read(browser, inspectBoards);
        for (const long of [false, true]) {
          await press(browser, await read(browser, cardPoint, long));
          baselinePanels.push(await read(browser, inspectPanel));
          await browser.navigate(pathToFileURL(path.join(dir, step23Filename)).href);
        }
      }
      await open(browser, dir, filename, width);
      const closed = await read(browser, inspectBoards);
      assert.equal(closed.length, 7, where);
      if (baseline) assert.deepEqual(closed, baseline, 'board and box geometry compared to Step 23 / ' + where);
      for (const long of [false, true]) {
        const card = await read(browser, cardPoint, long);
        await press(browser, card);
        const panel = await read(browser, inspectPanel);
        const context = where + (long ? ' / wrapped code' : ' / short code');
        assert.deepEqual(panel.circles, [{
          aroundNow: true, inside: true, inkHit: null, motion: '0s / none',
        }], context);
        assert.equal(panel.notes.length, 1, context);
        const [note] = panel.notes;
        assert.equal(note.inside, true, context);
        assert.equal(note.size, '18px', context);
        assert.match(note.font, /Patrick Hand/u, context);
        assert.equal(note.number, card.number, context);
        if (!long) {
          assert.deepEqual(note.underlines, [
            { word: 'reads', style: 'wavy' }, { word: 'opens', style: 'wavy' },
          ], context);
        }
        assert.equal(panel.realLinesStartVisible, true, 'real lines still start in view / ' + context +
          ' / top relative to panel bottom: ' + panel.realLinesOffset +
          ' (Step 23: ' + baselinePanels[Number(long)]?.realLinesOffset + ')');
        if (step23) assert.ok(panel.horizontalOverflow <= baselinePanels[Number(long)].horizontalOverflow,
          'panel gains no horizontal overflow / ' + context);
        assert.deepEqual(await read(browser, inspectBoards), closed, 'opening the panel keeps boards in place / ' + context);
        const url = pathToFileURL(path.join(dir, filename)).href;
        await browser.navigate(url);
      }
    }
  }
});

function inspectNotes() {
  const main = document.querySelector('main');
  const notes = main.querySelector('.change-pen-notes-page');
  if (!notes) return null;
  notes.scrollIntoView({ block: 'start' });
  const area = notes.getBoundingClientRect();
  const entries = [...notes.querySelectorAll('.change-pen-notes-entry')];
  const shared = entries.filter(entry => entry.textContent.includes('permit.txt'));
  return {
    title: notes.querySelector('h2').textContent,
    positions: [...main.querySelectorAll('.page-position')].map(el => el.textContent.trim()),
    font: getComputedStyle(entries[0]).fontFamily,
    size: getComputedStyle(entries[0]).fontSize,
    noHorizontalScroll: main.scrollWidth === main.clientWidth &&
      notes.scrollWidth <= notes.clientWidth,
    oneColumn: entries.every((entry, index) => {
      const rect = entry.getBoundingClientRect();
      return rect.left >= area.left && rect.right <= area.right && entry.scrollWidth <= entry.clientWidth &&
        (!index || rect.top >= entries[index - 1].getBoundingClientRect().bottom);
    }),
    sharedEntries: shared.length,
    sharedLinks: shared.flatMap(entry => [...entry.querySelectorAll('.change-pen-notes-link')]).map(link => {
      const target = document.getElementById(link.hash.slice(1));
      return {
        hash: link.hash,
        ring: target.querySelector('.change-pen-number').textContent.trim(),
        number: link.textContent.trim().match(/^\d+/u)[0],
        page: target.closest('.diagram-page').querySelector('h2').textContent,
      };
    }),
  };
}

function linkState(hash, position) {
  const link = [...document.querySelectorAll('.change-pen-notes-link')].find(el => el.hash === hash);
  if (position) {
    link.scrollIntoView({ block: 'center' });
    const rect = link.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }
  const style = getComputedStyle(link);
  return {
    focused: document.activeElement === link,
    ring: link.matches(':focus-visible') && style.outlineStyle !== 'none' &&
      parseFloat(style.outlineWidth) >= 2,
  };
}

function visibleTarget() {
  const main = document.querySelector('main').getBoundingClientRect();
  const target = document.querySelector(':target');
  if (!target) return false;
  const rect = target.getBoundingClientRect();
  return rect.bottom > main.top && rect.top < main.bottom &&
    rect.right > main.left && rect.left < main.right;
}

test('Notes is one narrow column and its numbered links reach their actual boxes', browserCheck, async t => {
  const { dir, browser, looks } = await fixture(t);
  for (const { filename } of looks) {
    await open(browser, dir, filename, 390);
    const notes = await read(browser, inspectNotes);
    assert.ok(notes, 'marked drawing includes a Notes page / ' + filename);
    assert.equal(notes.title, 'Notes', filename);
    assert.equal(notes.size, '19px', filename);
    assert.match(notes.font, /Patrick Hand/u, filename);
    assert.equal(notes.noHorizontalScroll, true, filename);
    assert.equal(notes.oneColumn, true, filename);
    assert.equal(notes.sharedEntries, 1, filename);
    assert.deepEqual(notes.positions, Array.from({ length: 8 },
      (_, index) => (index + 1) + ' of 8' + (index < 7 ? ' · scroll down for the next' : '')), filename);
    const pages = new Set(notes.sharedLinks.map(link => link.page));
    assert.ok(pages.size >= 3, filename);
    assert.ok(notes.sharedLinks.every(link => link.number === link.ring), filename);
    for (const [index, { hash }] of notes.sharedLinks.entries()) {
      if (index === 0) {
        const maxStops = await browser.read("document.querySelectorAll('a,input,[tabindex]').length");
        for (let stop = 0; stop < maxStops; stop++) {
          await browser.key('Tab');
          if ((await read(browser, linkState, hash)).focused) break;
        }
        assert.deepEqual(await read(browser, linkState, hash), { focused: true, ring: true }, filename);
        await browser.key('Enter');
      } else {
        await press(browser, await read(browser, linkState, hash, true));
      }
      await browser.loaded(pathToFileURL(path.join(dir, filename)).href + hash);
      assert.equal(await read(browser, visibleTarget), true, 'jump reveals ' + hash + ' / ' + filename);
    }
  }
});

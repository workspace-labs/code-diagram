import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';

async function drawMarkedFiles(dir) {
  const folder = path.join(dir, 'project');
  await mkdir(folder);
  const proof = { file: 'colour.txt', startLine: 1, endLine: 1 };
  const source = path.join(folder, proof.file);
  const stable = { ...proof, file: 'keep.txt' };
  const removed = { ...proof, file: 'finish.js' };
  const question = { kind: 'question', id: 'pick', title: 'Can the reader choose another colour from this palette?',
    proof, no: { title: 'Keep colour', proof: stable } };
  const end = { kind: 'end', id: 'show', title: 'Show colour', proof: removed };
  const list = { project: 'Palette', overview: {
    cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map((title, i) => i !== 1
      ? { title, status: 'missing' } : { title, status: 'found', description: 'Choose a colour.', ...proof }),
  }, pages: { backend: { nodes: [question, end],
    paths: [{ name: 'Choose a colour', steps: ['pick'], ends: ['show'] }] } } };
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  const old = path.join(dir, 'original.html');
  const input = path.join(dir, 'list.json');
  await writeFile(input, JSON.stringify(list));
  await writeFile(path.join(folder, stable.file), 'Keep the current colour.');
  await writeFile(path.join(folder, removed.file), 'display();');
  await writeFile(source, 'red\nDisplay the colour.\n');
  execFileSync(process.execPath, [cli, folder, input, old]);
  await writeFile(source, 'blue\nDisplay the colour.\n');
  await writeFile(path.join(folder, stable.file), 'A new introduction.\nKeep the current colour.');
  await rename(path.join(folder, removed.file), path.join(folder, 'display.js'));
  execFileSync(process.execPath, [cli, '--mark', folder, old, path.join(dir, 'compared.html')]);
}

// This function is evaluated by the test inspector. The diagram has scripting disabled.
function markedAppearance() {
  const card = document.querySelector('.overview .card[data-changed]');
  const mark = card.querySelector('.check-mark');
  const tag = document.querySelector('.lane-node .part-question .changed-tag');
  tag.scrollIntoView({ block: 'center', inline: 'center' });
  const glyphs = document.createRange();
  glyphs.selectNodeContents(tag);
  const rect = glyphs.getBoundingClientRect();
  // The tag ignores clicks so its card can receive them. Enable hit testing
  // briefly to check that its lettering actually clears surrounding boxes.
  tag.style.pointerEvents = 'auto';
  const tagOnTop = [rect.left + 1, rect.right - 1].every(x =>
    tag.contains(document.elementFromPoint(x, rect.y + rect.height / 2)));
  tag.style.removeProperty('pointer-events');
  const board = tag.closest('a');
  const dot = board.querySelector('.board-dot');
  const title = document.createRange();
  title.selectNodeContents(board.querySelector('.part-title'));
  const badge = tag.getBoundingClientRect();
  const text = [...title.getClientRects()];
  const clear = text.every(line => badge.right <= line.left || badge.left >= line.right ||
    badge.bottom <= line.top || badge.top >= line.bottom);
  const frame = getComputedStyle(card, '::before');
  return {
    titleLines: text.length, clear, width: innerWidth, scrollWidth: document.querySelector('main').scrollWidth,
    count: document.querySelector('.check-count').textContent, key: document.querySelector('.part-key').innerText,
    mark: [mark.innerText, getComputedStyle(mark).color, getComputedStyle(mark).backgroundColor],
    pageColour: getComputedStyle(document.documentElement).backgroundColor,
    cardColour: getComputedStyle(card).backgroundColor,
    border: getComputedStyle(card).borderTopColor, pen: frame.backgroundColor,
    mask: [frame.maskImage, frame.webkitMaskBoxImageSource].some(value => value?.includes('url(')),
    tag: [tag.innerText, getComputedStyle(tag).color, getComputedStyle(tag).backgroundColor],
    dot: [getComputedStyle(dot).backgroundColor, dot.getBoundingClientRect().width],
    tagVisible: rect.width > 10 && rect.height > 5 && rect.left >= 0 && rect.right <= innerWidth
      && tagOnTop,
  };
}

// Hit-test both ends of every rendered line. A paragraph can fit its box
// while one line of text still disappears underneath a neighbouring element.
function readableGuidance(selector) {
  const nodes = [...document.querySelectorAll(selector)];
  return nodes.map(node => {
    node.scrollIntoView({ block: 'center', inline: 'nearest' });
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].every(rect =>
      [rect.left + 1, rect.right - 1].every(x => node.contains(document.elementFromPoint(x, rect.top + rect.height / 2))));
  });
}

function contrast(first, second) {
  function luminance(rgb) {
    const channels = rgb.match(/\d+/gu).map(component => {
      const v = Number(component) / 255;
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    });
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
  }
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

test('all four marked looks show a labelled dot and open the changed proof by keyboard at phone width', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to run the marked diagram checks.',
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'changed-looks-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await drawMarkedFiles(dir);
  const page = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  try {
    await page.send('Emulation.setScriptExecutionDisabled', { value: true });
    for (const look of diagramLooks('compared.html')) {
      const light = look.colour === 'light';
      const ink = light ? 'rgb(255, 255, 255)' : 'rgb(14, 16, 17)';
      const orange = light ? 'rgb(163, 87, 9)' : 'rgb(240, 145, 58)';
      for (const width of [1280, 390]) {
        await page.send('Emulation.setDeviceMetricsOverride', { width, height: 844, mobile: width === 390, deviceScaleFactor: 1 });
        const url = pathToFileURL(path.join(dir, look.filename)).href;
        await page.navigate(url);
        const seen = await page.read('(' + markedAppearance.toString() + ')()');
        assert.equal(seen.width, width);
        assert.ok(seen.scrollWidth <= width, look.filename + ' horizontal overflow');
        assert.match(seen.count, /2 CHANGED/iu);
        assert.match(seen.key, /changed/iu);
        assert.deepEqual(seen.mark, ['CHANGED', ink, orange]);
        assert.deepEqual(seen.tag, ['changed', ink, orange]);
        assert.ok(seen.tagVisible, 'board tag has visible words');
        assert.ok(seen.clear, 'changed tag clears every line of the lane question');
        if (width === 390) assert.ok(seen.titleLines >= 2, 'the phone question wraps');
        assert.equal(seen.dot[0], orange);
        assert.ok(seen.dot[1] >= 5);
        if (look.style === 'by-hand') {
          assert.equal(seen.pen, orange);
          assert.ok(seen.mask, 'original pen mask draws the changed frame');
        } else assert.equal(seen.border, orange);
        const pairs = [seen.pageColour, seen.cardColour, seen.mark[1]].map(background => contrast(seen.mark[2], background));
        assert.ok(pairs.every(ratio => ratio >= 4.5));
        if (width === 1280) t.diagnostic(look.filename + ' Changed/page, Changed/card, mark text/orange ' +
          pairs.map(ratio => ratio.toFixed(2) + ':1').join(', '));

        const summary = await page.read(`document.querySelector('.check-strip + .comparison-guidance').innerText`);
        assert.match(summary, /^What to do now[\s\S]*Changed boxes[\s\S]*Some boxes lost[\s\S]*New files/u);
        const readLines = selector => page.read('(' + readableGuidance.toString() + ')(' + JSON.stringify(selector) + ')');
        assert.deepEqual(await readLines('.new-file-guidance, .comparison-guidance > *'), Array(5).fill(true),
          look.filename + ' ' + width + ' summary and file advice');
        const panels = await page.read("Array.from(document.querySelectorAll('.mark-guidance'), p => p.closest('.panel').id)");
        assert.equal(panels.length, 4, 'two changed, one moved and one lost');
        for (const id of panels) {
          await page.navigate(url + '#' + id);
          assert.deepEqual(await readLines('.panel:target .mark-guidance'), [true], look.filename + ' ' + width + ' ' + id);
        }
      }
      // Reach the first count-strip link from the address bar’s normal starting position.
      await page.navigate(pathToFileURL(path.join(dir, look.filename)).href + '?keyboard');
      for (let i = 0; i < 12; i++) {
        await page.key('Tab');
        if (await page.read("document.activeElement.matches('.check-strip a')")) break;
      }
      assert.ok(await page.read("document.activeElement.matches('.check-strip a:focus-visible') && parseFloat(getComputedStyle(document.activeElement).outlineWidth) >= 2"));
      await page.key('Enter');
      assert.equal(await page.read('document.activeElement.id'), 'card-2');
      await page.key('Enter');
      const panel = await page.read("document.querySelector('.panel:target')?.innerText");
      assert.match(panel, /CHANGED SINCE THE DRAWING/u);
      assert.match(panel, /was\s*red\s*now\s*blue/u);
    }
  } finally { await page.close(); }
});

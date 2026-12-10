import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const roles = [
  ['card name', 'a.card .card-title'], ['card sentence', 'a.card .card-description'],
  ['card file', 'a.card .file'], ['proof mark', 'a.card .check-mark.checked', 'CHECKED'],
  ['count pill', '.check-count', 'CHECKED'], ['page number', '.page-number', '8'],
  ['date', '#diagram-stamp'], ['heading', '.page-heading h2'], ['page summary', '.page-summary'],
  ['question', '.part-question .part-title'], ['stop', '.part-stop .part-title'],
  ['compact name', '.end-title'], ['compact sentence', '.end-caption'], ['path button', '.end-filter span'],
  ['panel name', '.panel:target h2'], ['panel prose', '.panel:target section p'],
  // Round and shouldered lowercase letters can be shorter even when x matches.
].flatMap(([name, selector, glyph]) => (glyph ? [glyph] : ['x', 'e', 'n']).map(letter => [name, selector, letter]));

// Paint the very same glyph side by side with each real role's computed
// typography. A normal DOM paint honors @font-face size-adjust, CSS
// font-size-adjust, variable weights and stroke, as it does on the diagram.
function placeLetters(roles) {
  // These normal-length labels should fit the routed Backend slots without
  // being clamped, clipped by the card, or painted over the next label.
  if (document.documentElement.classList.contains('by-hand')) {
    for (const card of document.querySelectorAll('.lm-backend .lane-node .part-card')) {
      const box = card.getBoundingClientRect();
      let previousBottom = box.top;
      const labels = [...card.querySelectorAll('.part-title,.part-quiet')];
      labels.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      for (const label of labels) {
        const bounds = label.getBoundingClientRect();
        if (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1 ||
            bounds.left < box.left - 1 || bounds.right > box.right + 1 ||
            bounds.top < previousBottom - 1 || bounds.bottom > box.bottom + 1) {
          throw Error('Backend label exceeds its space: ' + label.textContent + ' ' + JSON.stringify({
            width: innerWidth, box: box.toJSON(), label: bounds.toJSON(), previousBottom,
            content: [label.scrollWidth, label.scrollHeight], room: [label.clientWidth, label.clientHeight],
          }));
        }
        previousBottom = bounds.bottom;
      }
    }
  }
  document.querySelector('a.card').click();
  const board = document.createElement('div');
  board.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;background:white';
  document.documentElement.append(board);
  const grid = document.createElement('div');
  board.attachShadow({ mode: 'open' }).append(grid);
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,88px);grid-auto-rows:60px;background:white';
  for (const [name, selector, glyph] of roles) {
    const node = document.querySelector(selector);
    if (!node?.getClientRects().length) throw Error('No visible ' + name);
    const computed = getComputedStyle(node);
    const sample = document.createElement('span');
    sample.style.cssText = 'display:block;color:black;line-height:60px;text-align:center;white-space:nowrap';
    for (const prop of ['font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch',
      'font-size-adjust', 'font-variation-settings', 'font-optical-sizing', 'font-synthesis', '-webkit-text-stroke-width']) {
      sample.style.setProperty(prop, computed.getPropertyValue(prop));
    }
    sample.textContent = glyph;
    grid.append(sample);
  }
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
}

// Measure rows of painted ink from the browser screenshot, excluding the
// faintest antialiasing fringe. Four device pixels give one CSS pixel.
async function readInk(data, count) {
  const png = await fetch('data:image/png;base64,' + data);
  const bitmap = await createImageBitmap(await png.blob());
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0);
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const scale = bitmap.width / (4 * 88);
  return Array.from({ length: count }, (_, index) => {
    const left = 88 * (index % 4) * scale, top = 60 * Math.floor(index / 4) * scale;
    let first = Infinity, last = -1;
    for (let y = top; y < top + 60 * scale; y++) {
      for (let x = left; x < left + 88 * scale; x++) {
        if (rgba[(y * bitmap.width + x) * 4] < 128) {
          first = Math.min(first, y);
          last = y;
          break;
        }
      }
    }
    return last < 0 ? 0 : (last - first + 1) / scale;
  });
}

async function measure(page, url) {
  await page.navigate(url);
  await page.read('(' + placeLetters.toString() + ')(' + JSON.stringify(roles) + ')');
  const { data } = await page.send('Page.captureScreenshot', { format: 'png',
    clip: { x: 0, y: 0, width: 4 * 88, height: Math.ceil(roles.length / 4) * 60, scale: 1 } });
  return page.read('(' + readInk.toString() + ')(' + JSON.stringify(data) + ',' + roles.length + ')');
}

test('By hand paints letters at least as tall as Clean and gives card names a larger x-height', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to compare rendered letter heights.',
}, async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'hand-type-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const proof = { file: 'words.txt', startLine: 1, endLine: 1 };
  await writeFile(path.join(folder, proof.file), 'Read the word.\n');
  const box = (id, kind, more) => ({ id, kind, title: id, description: 'Read the word.', proof, ...more });
  const model = await readDiagram(folder, { project: 'Words', overview: { cards:
    ['Frontend','Backend','API','Database','Keys and secrets'].map(title => title === 'Backend'
      ? { title, status: 'found', description: 'Read a word.', ...proof } : { title, status: 'missing' }) },
  pages: { backend: { nodes: [box('read','step'), box('saved','question', {
      title: 'Is the word available?', description: 'Looks for the requested word in the source.',
      no: { title: 'Word unavailable', description: 'Returns the list of available words.', proof },
    }), box('reply','end')],
    paths: [{ name: 'Show word', steps: ['read','saved'], ends: ['reply'] }] },
  endToEnd: { paths: [{ name: 'Show word', boxes: ['backend.1','backend.2','backend.3'] }] } } });
  const initial = await renderPage(model);
  const [, number, fingerprint] = initial.match(/<aside class="panel" id="panel-(\d+)"[^>]+data-fingerprint="([0-9a-f]{64})"/u);
  const agreed = [{ card: Number(number), fingerprint }];
  const looks = diagramLooks('words.html');
  const version = { date: '2026-01-01', reason: 'no-git' };
  for (const look of looks) {
    await writeFile(path.join(folder, look.filename), await renderPage(model, version, agreed, look));
  }
  const page = await chromiumPage(process.env.BROWSER_BIN, path.join(folder, 'profile'));
  const failures = [];
  try {
    for (const width of [1512, 390]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 4, mobile: width === 390 });
      for (const colour of ['dark', 'light']) {
        const samples = {};
        for (const look of looks.filter(look => look.colour === colour)) {
          samples[look.style] = await measure(page, pathToFileURL(path.join(folder, look.filename)).href);
        }
        const hand = samples['by-hand'];
        roles.forEach(([name, , glyph], i) => {
          assert.ok(samples.clean[i] > 0 && hand[i] > 0, name + ' has no painted ink');
          if (hand[i] < samples.clean[i]) failures.push(`${width} ${colour} ${name} (${glyph}): ${hand[i]}px < ${samples.clean[i]}px`);
        });
        const xHeight = role => hand[roles.findIndex(([name, , glyph]) => name === role && glyph === 'x')];
        if (xHeight('card name') <= xHeight('card sentence')) {
          failures.push(`${width} ${colour}: the card name needs a larger x-height than its sentence`);
        }
      }
    }
  } finally {
    await page.close();
  }
  assert.deepEqual(failures, []);
});

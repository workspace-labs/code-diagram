import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { frontendGroups } from './frontend-layout.mjs';
import { renderPage } from './render-page.mjs';

// A direct link between a pair of cards spans two longer routes. This also
// includes a fork and two separate starts that reach the same destination.
const proof = { file: 'drawing.txt', startLine: 1, endLine: 1, lines: ['Open the next screen.'] };
const screens = [...'ABCDEF'].map(id => ({ id, title: id, description: 'Choose a colour.', proof }));
const arrows = ['AC', 'BA', 'DA', 'DF', 'EC'].map(([from, to]) => ({
  from, to, label: 'Open the colour selector from ' + from + ' to ' + to, proof,
}));
arrows[0].label = 'Compare the shades in this collection and choose a different colour for the background';
const frontend = { screens, arrows, shared: [], pages: [] };

function intersects(a, b) {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

// Follow only wire segments belonging to the start screen, including forks.
// Right-angle crossings with other origins never join the two routes.
function checkConnections({ wires, cards }) {
  for (const arrow of arrows) {
    const source = cards.find(card => card.id === arrow.from);
    const dest = cards.find(card => card.id === arrow.to);
    const segments = wires.filter(w => w.from === arrow.from);
    const head = segments.find(w => w.to === arrow.to);
    assert.ok(source && dest && head, 'screen and arrowhead for ' + arrow.label);
    const reached = new Set(segments.filter(w => intersects(w, source)));
    for (const connected of reached) {
      for (const w of segments) if (intersects(w, connected)) reached.add(w);
    }
    assert.ok(reached.has(head) && intersects(head, dest), 'unbroken route for ' + arrow.label);
  }
}

function checkRoutes(wires, labels) {
  for (const wire of wires) {
    for (const label of labels) {
      assert.ok(!intersects(wire, label), 'wire touches label or proof mark: ' + label.name);
    }
  }
  for (const [i, a] of wires.entries()) {
    assert.ok(a.from, 'wire must have a source');
    for (const b of wires.slice(i + 1)) {
      if (a.from === b.from || a.vertical !== b.vertical) continue;
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const shared = a.vertical ? overlapX >= 0 && overlapY > 0 : overlapY >= 0 && overlapX > 0;
      assert.ok(!shared, 'different sources share a stretch: ' + a.from + ', ' + b.from);
      if (a.vertical && overlapX >= 0) {
        assert.ok(-overlapY >= 95.99, 'different sources look like one continuous vertical line');
      }
    }
  }
}

function span(grid) {
  const [start, end = start + 1] = String(grid).split('/').map(Number);
  return [start, end];
}

// In track units a horizontal border sits at the bottom of its row and a
// vertical one at the left of its column. Reserve the inside of each label
// cell; the CSS supplies the inset in actual pixels.
test('both screen layouts reserve label space and keep different origins on separate stretches', () => {
  const [group] = frontendGroups(frontend);
  for (const plan of [group.wide, group.narrow]) {
    const y = [0, 0]; // CSS grid lines start at 1.
    for (const track of plan.tracks.split(' ')) y.push(y.at(-1) + Number(track.match(/([\d.]+)px/u)[1]));
    const wires = plan.lines.map(line => {
      const [left, right] = span(line.column);
      const [top, bottom] = span(line.row);
      return { left, right: line.upright ? left : right, top: y[line.upright ? top : bottom],
        bottom: y[bottom], vertical: Boolean(line.upright), from: line.from };
    });
    const labels = [...plan.marks].map(([arrow, cell]) => {
      const [left, right] = span(cell.column);
      return { left: left + .01, right: right - .01, top: y[cell.row] + 1,
        bottom: y[cell.row + 1] - 1, name: arrow.label };
    });
    assert.equal(labels.length, arrows.length);
    checkRoutes(wires, labels);
    const heads = plan.lines.filter(w => w.head).map(w => w.from + w.to).sort();
    assert.deepEqual(heads, arrows.map(a => a.from + a.to).sort());
  }
});

test('geometry checks reject a mark on a wire and coincident stretches with different origins', () => {
  const rail = { left: 16, right: 17, top: 0, bottom: 65, vertical: true, from: 'A' };
  const crossing = { left: 0, right: 40, top: 40, bottom: 41, vertical: false, from: 'B' };
  const branch = { ...rail, top: 32, bottom: 90 };
  checkRoutes([rail, crossing, branch], []);
  assert.throws(() => checkRoutes([rail], [{ left: 17, right: 24, top: 20, bottom: 30, name: 'mark' }]),
    /touches label or proof mark/u);
  assert.throws(() => checkRoutes([rail, { ...branch, from: 'B' }], []), /different sources/u);
  assert.throws(() => checkRoutes([rail, { ...rail, from: 'B', top: 101, bottom: 130 }], []), /continuous vertical/u);
});

// Executed only in the test harness, inside each fixed-width iframe.
function measure(doc) {
  const rect = el => {
    const { left, top, right, bottom } = el.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  const hand = doc.documentElement.classList.contains('by-hand');
  const wires = [...doc.querySelectorAll('.fe-wire')].filter(el => el.getClientRects().length).map(el => {
    const vertical = el.classList.contains('fe-vertical');
    const painted = rect(el);
    // The grid item can be larger than the border that paints the segment.
    if (hand) {
      // These tracks paint a centred double stroke through a CSS mask. The
      // horizontal track also reserves space above and below for its arrowhead.
      if (vertical) {
        const middle = (painted.left + painted.right) / 2;
        painted.left = middle - 2;
        painted.right = middle + 2;
      } else {
        const middle = (painted.top + painted.bottom) / 2;
        painted.top = middle - 2;
        painted.bottom = middle + 2;
      }
    } else if (vertical) painted.right = painted.left + parseFloat(getComputedStyle(el).borderLeftWidth);
    else painted.top = painted.bottom - parseFloat(getComputedStyle(el).borderBottomWidth);
    return { ...painted, vertical, from: el.dataset.from, to: el.dataset.to };
  });
  const labels = [...doc.querySelectorAll('.fe-arrow-words, .fe-info, .fe-arrow-proof .check-mark')].map(el => ({
    ...rect(el), name: el.className + ' on ' + el.closest('.fe-arrow-proof').querySelector('.fe-arrow-words').textContent,
    clipped: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
  }));
  const arches = [...doc.querySelectorAll('.fe-crossing')].filter(el => el.getClientRects().length).map(el => {
    const css = doc.defaultView.getComputedStyle(el, '::after');
    const ink = hand ? css.maskImage !== 'none' && css.backgroundColor !== 'rgba(0, 0, 0, 0)'
      : parseFloat(css.borderTopWidth) > 0;
    return { ...rect(el), painted: ink && css.content !== 'none' && css.opacity !== '0' && css.visibility === 'visible' };
  });
  const main = doc.querySelector('main');
  const cards = [...doc.querySelectorAll('.fe-slot')].map(slot => ({
    ...rect(slot.querySelector('.fe-screen')), id: slot.dataset.screen,
  }));
  return { wires, labels, arches, cards, width: doc.defaultView.innerWidth, scrollWidth: main.scrollWidth };
}

// Inject each defect separately into this synthetic page. These controls keep
// the DOM probe honest if a browser or a future renderer changes the markup.
function controls(frame, read) {
  const doc = frame.contentDocument;
  const original = read(doc);
  const words = [...doc.querySelectorAll('.fe-arrow-words')].sort((a, b) => b.textContent.length - a.textContent.length)[0];
  words.style.cssText = 'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden';
  const clamped = read(doc);
  words.removeAttribute('style');
  const wire = [...doc.querySelectorAll('.fe-vertical')].find(el => el.getClientRects().length);
  const other = wire.cloneNode();
  other.dataset.from = 'another-start';
  wire.after(other);
  const coincident = read(doc);
  other.remove();
  const mark = doc.querySelector('.fe-info');
  const a = wire.getBoundingClientRect(), b = mark.getBoundingClientRect();
  mark.style.transform = 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top + 1) + 'px)';
  return { original, clamped, coincident, crossed: read(doc) };
}

test('painted screen wires clear words and proof marks at 1512 and 390 px', {
  skip: process.env.BROWSER_BIN ? false : 'Set BROWSER_BIN to a local Chromium executable to check actual pixels.',
}, async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'screen-geometry-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const model = { project: 'Colours', part: { overview: true, name: 'Parts', cards: [] }, pages: { frontend } };
  const views = [];
  for (const style of ['clean', 'by-hand']) {
    await writeFile(path.join(folder, style + '.html'), await renderPage(model, undefined, [], { style }));
    for (const width of [1512, 390]) views.push({ style, width });
  }
  const frames = views.map(({ width, style }) =>
    '<iframe width="' + width + '" height="900" sandbox="allow-same-origin" src="' + style + '.html"></iframe>');
  const harness = path.join(folder, 'frames.html');
  await writeFile(harness, '<!doctype html>' + frames.join('') + '<pre id="result"></pre><script>onload=async()=>{' +
    'await Promise.all([...document.querySelectorAll("iframe")].map(f=>f.contentDocument.fonts.ready));' +
    'const snapshots=Array.from(document.querySelectorAll("iframe"),f=>(' + controls.toString() +
    ')(f,' + measure.toString() + ')); document.getElementById("result").textContent=JSON.stringify(snapshots);}</script>');
  const result = spawnSync(process.env.BROWSER_BIN, [
    '--headless', '--disable-background-networking', '--disable-component-update', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--use-mock-keychain', '--disable-sync',
    '--allow-file-access-from-files', '--virtual-time-budget=10000', '--host-resolver-rules=MAP * ~NOTFOUND', '--user-data-dir=' + path.join(folder, 'profile'),
    '--dump-dom', pathToFileURL(harness).href,
  ], { encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const output = result.stdout.match(/<pre id="result">([^<]+)<\/pre>/u);
  assert.ok(output, 'browser returned a measured drawing');
  const snapshots = JSON.parse(output[1]);
  assert.deepEqual(snapshots.map(s => s.original.width), views.map(view => view.width));
  for (const { original: page, clamped, crossed, coincident } of snapshots) {
    assert.ok(page.wires.length >= arrows.length);
    assert.equal(page.labels.length, 3 * arrows.length);
    assert.ok(page.scrollWidth <= page.width);
    checkRoutes(page.wires, page.labels);
    if (page.width === 390) {
      assert.deepEqual(page.labels.filter(label => label.clipped).map(label => label.name), [], 'phone labels fit in full');
      assert.ok(clamped.labels.some(label => label.clipped), 'the synthetic long label detects a three-line clamp');
    }
    assert.ok(page.arches.length > 0, 'the fixture exercises a visible right-angle crossing');
    for (const arch of page.arches) {
      assert.ok(arch.painted, 'a crossing has visible bridge ink');
      for (const label of page.labels) assert.ok(!intersects(arch, label), 'crossing arch touches ' + label.name);
    }
    checkConnections(page);
    assert.throws(() => checkRoutes(crossed.wires, crossed.labels), /touches label or proof mark/u);
    assert.throws(() => checkRoutes(coincident.wires, coincident.labels), /different sources share a stretch/u);
  }
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

function contrast(a, b) {
  function luminance(rgb) {
    const linear = rgb.map(channel => {
      const v = channel / 255;
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    });
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  }
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

test('both approved palettes keep reading text and meaning colours legible', async () => {
  const marks = await readFile(new URL('marked-drawing.css', import.meta.url), 'utf8');
  for (const [file, expected] of [
    ['diagram.css', '0e1011 141618 f1f2f2 9a9ea2 2b2e31 ffffff 0e1011 55c26a e5412d'],
    ['looks.css', 'eef0f0 ffffff 0e1011 5d6165 d3d6d8 0e1011 ffffff 1f7a34 c2321f'],
  ]) {
    const css = await readFile(new URL(file, import.meta.url), 'utf8');
    const roles = ['page', 'surface', 'text', 'quiet', 'line', 'route', 'on-main', 'color-works', 'color-error'];
    const palette = Object.fromEntries(roles.map((role, i) => {
      const hex = css.match(new RegExp('--' + role + ': #([a-f0-9]{6});'))?.[1];
      assert.equal(hex, expected.split(' ')[i], role);
      return [role, hex.match(/../gu).map(byte => parseInt(byte, 16))];
    }));
    const light = file === 'looks.css';
    const changed = marks.match(light ? /:root\.light\s*\{\s*--color-changed: #([a-f0-9]{6});/u
      : /:root\s*\{\s*--color-changed: #([a-f0-9]{6});/u)?.[1];
    assert.equal(changed, light ? 'a35709' : 'f0913a');
    palette['color-changed'] = changed.match(/../gu).map(byte => parseInt(byte, 16));
    for (const [ink, paper] of [
      ['text','surface'], ['text','page'], ['quiet','surface'], ['quiet','page'],
      ['color-error','page'], ['color-works','page'], ['on-main','color-works'],
      ['color-changed','page'], ['color-changed','surface'], ['on-main','color-changed'],
      ['on-main','quiet'], ['on-main','route'],
    ]) assert.ok(contrast(palette[ink], palette[paper]) >= 4.5, file + ' ' + ink + '/' + paper);
  }
});

// Run inside the inspector, with scripting disabled inside the diagram itself.
function inspect(frame) {
  const doc = frame.contentDocument;
  const style = el => frame.contentWindow.getComputedStyle(el);
  const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
  const blend = (front, opacity, back) => front.map((v, i) => v * opacity + back[i] * (1 - opacity));
  const one = selector => doc.querySelector(selector);
  const root = style(doc.documentElement);
  const page = rgb(root.backgroundColor);
  const grid = style(one('.end-band[data-band=server]')).backgroundImage;
  // The first stop paints the opaque dot. By hand draws the band border separately.
  const dotStop = grid.match(/radial-gradient\([^,]+,\s*(rgb\([^)]+\))/u);
  if (!dotStop) throw Error('Missing opaque server-grid dot in ' + grid);
  const gridDot = rgb(dotStop[1]);
  const pairs = [];
  function record(role, foreground, background, minimum = 4.5) {
    pairs.push({ role, foreground, background, minimum });
  }
  function words(selector, surface = selector) {
    record(selector, rgb(style(one(selector)).color), rgb(style(one(surface)).backgroundColor));
  }
  words('.card .file', '.card:not(.missing)');
  words('.card.missing .card-description', '.card.missing');
  words('.check-count');
  words('.check-mark.checked');
  words('.check-mark.found-only');
  words('.check-honesty', '.check-strip');
  words('.end-filter :checked + span');
  words('.end-filter input:not(:checked) + span');
  words('.page-number');
  one('.card[href]').click();
  words('.panel:target .file', '.panel:target');
  words('.panel:target .line-number', '.panel:target pre');
  one('.panel:target .close').click();
  for (const kind of ['backend', 'api']) {
    const board = one('#part-' + kind);
    for (const group of ['g1', 'g2']) {
      board.querySelector('#part-' + kind + '-' + group).click();
      for (const label of board.querySelectorAll('.lane-wire b')) {
        const wire = label.parentElement;
        const alpha = Number(style(wire).opacity);
        const selected = wire.dataset.groups.split(' ').includes(group);
        if (selected !== (alpha === 1)) throw Error('Lane selection did not change in ' + kind);
        const ink = rgb(style(label).color), paper = rgb(style(label).backgroundColor);
        // The faded wire and label share one opacity layer over the board's dotted surface.
        for (const token of ['--surface', '--line']) {
          const backing = root.getPropertyValue(token).trim().slice(1).match(/../gu).map(n => parseInt(n, 16));
          record(kind + ' ' + label.textContent + (selected ? ' lit' : ' faded'),
            blend(ink, alpha, backing), blend(paper, alpha, backing));
        }
      }
    }
  }
  const expected = frame.getAttribute('src').startsWith('light') ? '238,240,240' : '14,16,17';
  if (page.join(',') !== expected) throw Error('Wrong palette on ' + frame.src);

  const collect = () => {
    for (const copy of doc.querySelectorAll('.end-card')) {
      const under = copy.classList.contains('end-check') ? page : rgb(style(copy).backgroundColor);
      const opacity = Number(style(copy).opacity);
      for (const child of copy.querySelectorAll('.end-title, .end-caption, .check-mark')) {
        const css = style(child);
        const background = child.classList.contains('check-mark') ? rgb(css.backgroundColor) : under;
        // Check both possible backgrounds under a translucent compact card.
        for (const backing of [page, gridDot]) {
          record('compact ' + child.className, blend(rgb(css.color), opacity, backing),
            blend(background, opacity, backing));
        }
      }
    }
    for (const wire of doc.querySelectorAll('.end-wide .end-wire')) {
      const groupAlpha = Number(style(wire).opacity);
      for (const line of wire.querySelectorAll('.end-line, .end-tip')) {
        const css = style(line);
        const ink = rgb(css.fill === 'none' ? css.stroke : css.fill);
        for (const backing of [page, gridDot]) {
          record('arrow ' + wire.classList, blend(ink, groupAlpha * Number(css.opacity), backing), backing, 3);
        }
      }
      for (const answer of wire.querySelectorAll('text')) {
        const css = style(answer);
        const hasBacking = css.paintOrder.startsWith('stroke') && parseFloat(css.strokeWidth) >= 2;
        for (const backing of [page, gridDot]) {
          const surface = hasBacking ? blend(rgb(css.stroke), groupAlpha, backing) : backing;
          record('route ' + answer.textContent, blend(rgb(css.fill), groupAlpha, backing), surface);
        }
      }
    }
  };
  collect();
  for (const radio of doc.querySelectorAll('.end-filter input:not(:checked)')) {
    radio.click();
    collect();
  }
  return pairs;
}

test('Chromium measures actual labels, panels, marks and route lines in every look, lit and faded', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to run rendered contrast checks.',
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'diagram-contrast-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const proof = { file: 'source.txt', startLine: 1, endLine: 1 };
  await writeFile(path.join(dir, proof.file), 'Choose a colour.\n');
  const node = (id, kind, rest = {}) => ({ id, kind, title: id, description: 'Pick one.', proof, ...rest });
  const model = await readDiagram(dir, { project: 'Colours', overview: {
    cards: ['Frontend','Backend','API','Database','Keys and secrets'].map(title => ['Backend','API'].includes(title)
      ? { title, status: 'found', description: 'Pick one.', ...proof } : { title, status: 'missing' }),
  }, pages: {
    backend: { nodes: [node('choose','step'), node('saved','question', { no: { title: 'skip', description: 'Already saved.', proof } }), node('done','end'), node('copy','step')],
      paths: [{ name: 'Choose', steps: ['choose','saved'], ends: ['done'] }, { name: 'Copy', steps: ['copy','saved'], ends: ['done'] }] },
    api: ['choose', 'copy'].map(name => {
      const box = title => ({title, description:'Read the choice.', proof});
      return {proof, caller:box('Reader'), door:box('GET /' + name), check:box('Ready?'), refusal:box('Wait'), returns:box('Choice')};
    }),
    endToEnd: { paths: [{ name: 'Choose', boxes: ['backend.1','backend.2','backend.3'] }] },
  } });
  const original = await renderPage(model);
  const matches = [...original.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]+data-fingerprint="([a-f0-9]{64})"/gu)];
  const agreed = matches.filter((_, i) => i % 2 === 0).map(([, card, fingerprint]) => ({ card: Number(card), fingerprint }));
  const frames = [];
  for (const colour of ['dark','light']) {
    for (const style of ['clean','by-hand']) {
      const filename = colour + '-' + style + '.html';
      await writeFile(path.join(dir, filename), await renderPage(model, undefined, agreed, { colour, style, filename, links: '' }));
      frames.push('<iframe width="1200" height="800" sandbox="allow-same-origin" src="' + filename + '"></iframe>');
    }
  }
  const harness = path.join(dir, 'inspect.html');
  await writeFile(harness, '<!doctype html>' + frames.join('') + '<pre id="result"></pre><script>onload=()=>{try{' +
    'document.querySelector("pre").textContent=JSON.stringify(Array.from(document.querySelectorAll("iframe"),' + inspect.toString() +
    '))}catch(e){document.querySelector("pre").textContent=e.stack}}</script>');
  const run = spawnSync(process.env.BROWSER_BIN, ['--headless', '--disable-background-networking', '--no-first-run',
    '--disable-component-update', '--disable-extensions', '--disable-sync', '--use-mock-keychain', '--allow-file-access-from-files',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--user-data-dir=' + path.join(dir, 'profile'), '--dump-dom', pathToFileURL(harness).href],
  { encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(run.status, 0, run.error?.message || run.stderr);
  const raw = run.stdout.match(/<pre id="result">([^<]*)<\/pre>/u)?.[1];
  assert.ok(raw?.startsWith('['), raw || 'Browser returned no measurements');
  const results = JSON.parse(raw);
  assert.equal(results.length, 4);
  for (const [index, pairs] of results.entries()) {
    assert.ok(pairs.length > 60);
    const lowest = new Map();
    for (const { role, foreground, background, minimum } of pairs) {
      const ratio = contrast(foreground, background);
      if (ratio < (lowest.get(minimum)?.ratio ?? Infinity)) lowest.set(minimum, { role, ratio });
      assert.ok(ratio >= minimum, frames[index] + ' ' + role + ' ' + ratio.toFixed(3) + ' (needs ' + minimum + ')');
    }
    const look = frames[index].match(/src="([^"]+)"/u)[1];
    t.diagnostic(look + ' ' + [...lowest.values()].map(({ role, ratio }) => role + ' ' + ratio.toFixed(2) + ':1').join(', '));
  }
});

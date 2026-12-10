import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';
import { assertDrawingIntact } from './drawing-integrity.mjs';

const proof = { file: 'words.txt', startLine: 1, endLine: 1 };
const pair = (id, title) => ({ id, title, description: 'Choose a word.', proof });
const list = {
  project: 'Word list',
  overview: { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map((title, i) =>
    i < 2 ? { title, status: 'found', description: 'Read a word.', ...proof } : { title, status: 'missing' }) },
  pages: {
    frontend: {
      screens: [pair('choose', 'Choose'), pair('read', 'Read')],
      arrows: [{ from: 'choose', to: 'read', label: 'Open', proof }], shared: [], pages: [],
    },
    backend: {
      nodes: [
        { kind: 'question', id: 'saved', title: 'Saved?', proof, no: { title: 'No word', proof } },
        { kind: 'end', id: 'return', title: 'Return word', proof },
      ],
      paths: [{ name: 'Open word', steps: ['saved'], ends: ['return'] }],
    },
    endToEnd: {
      paths: [{ name: 'Read word', boxes: ['frontend.1', 'frontend.2', 'backend.1', 'backend.2'] }],
      links: [{ from: 'frontend.2', to: 'backend.1', proof }],
    },
  },
};

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'look-keys-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await mkdir(path.join(folder, 'source'));
  await writeFile(path.join(folder, 'source', proof.file), 'Read a word.\n');
  const input = path.join(folder, 'list.json');
  await writeFile(input, JSON.stringify(list));
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  async function draw(directory) {
    const output = path.join(folder, directory);
    await mkdir(output);
    const run = spawnSync(process.execPath, [cli, path.join(folder, 'source'), input, path.join(output, 'words.html')],
      { encoding: 'utf8', timeout: 12000 });
    assert.equal(run.status, 0, run.error?.message || run.stderr);
    return output;
  }
  return { folder, draw };
}

// This function runs through the debugging pipe to observe a real keystroke.
// Radio focus is painted on the visible label next to its native input.
function focusInfo() {
  const el = document.activeElement;
  const visible = el.matches('input[type="radio"]') ? el.nextElementSibling : el;
  const style = getComputedStyle(visible);
  const rect = visible.getBoundingClientRect();
  return {
    id: el.id, target: el.hash, text: el.textContent, close: el.matches('.close'),
    filename: el.matches('.look-links a') ? el.href : '',
    ring: el.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
      && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight ? style.outlineColor : '',
  };
}

async function checkAppearance(page, look) {
  const expected = look.style === 'by-hand' ? 'Patrick Hand' : 'Outfit';
  const info = await page.read(`({
    width: innerWidth, actual: document.querySelector('main').scrollWidth,
    pageWidth: document.documentElement.scrollWidth,
    fonts: [...document.fonts].map(f => [f.family.replace(/['"]/g,''), f.status]),
    used: ['body', '.card-title', '.lane-node .part-title', '.gb-mark .part-title', '.end-filter span', '.end-title'].map(s =>
      getComputedStyle(document.querySelector(s)).fontFamily.split(',')[0].replace(/['"]/g,'').trim()),
    scripts: document.scripts.length,
    missingCards: document.querySelectorAll('.card.missing').length,
    sourceProofs: document.querySelectorAll('#part-frontend .gb-mark a').length,
    compactCards: document.querySelectorAll('a.end-card').length,
    openers: [...document.querySelectorAll('main a')].map(a => a.id)
  })`);
  assert.equal(info.width, 390);
  assert.ok(info.actual <= info.width && info.pageWidth <= info.width, 'phone width fits');
  assert.equal(info.scripts, 0);
  assert.deepEqual(info.fonts, [[expected, 'loaded']]);
  assert.deepEqual(new Set(info.used), new Set([expected]));
  assert.ok(info.missingCards > 0 && info.sourceProofs > 0 && info.compactCards > 0);
  const { root } = await page.send('DOM.getDocument');
  for (const selector of ['.card-title', '.gb-mark .part-title', '.end-title']) {
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    const { fonts } = await page.send('CSS.getPlatformFontsForNode', { nodeId });
    assert.ok(fonts.some(font => font.isCustomFont && font.glyphCount > 0 && font.familyName.includes(expected)),
      selector + ' painted using ' + expected);
  }
  assert.ok(info.openers.every(Boolean), 'each proof link has its own return target');
  assert.equal(new Set(info.openers).size, info.openers.length, 'return targets are unique');
  return info.openers;
}

async function walkDiagram(page, look, openers) {
  const ring = look.colour === 'light' ? 'rgb(14, 16, 17)' : 'rgb(255, 255, 255)';
  const focus = () => page.read('(' + focusInfo.toString() + ')()');
  const expectedFont = look.style === 'by-hand' ? 'Patrick Hand' : 'Outfit';
  const seen = new Set();
  let filtered = false;
  const partFilters = new Set();
  for (let i = 0; i < openers.length + 25 && seen.size !== openers.length; i++) {
    await page.key('Tab');
    const active = await focus();
    if (active.filename) {
      assert.equal(active.ring, ring, 'look control focus');
      continue;
    }
    if (/^part-(frontend|backend)-all$/u.test(active.id)) {
      assert.equal(active.ring, ring);
      await page.key('ArrowRight');
      const next = await focus();
      assert.equal(next.ring, ring);
      assert.notEqual(next.id, active.id);
      assert.ok(await page.read('document.activeElement.checked'));
      await page.key('ArrowLeft');
      assert.equal((await focus()).id, active.id);
      partFilters.add(active.id);
      continue;
    }
    if (active.id === 'end-all') {
      assert.equal(active.ring, ring, 'radio focus');
      for (const id of ['end-path-1', 'end-stops', 'end-all']) {
        await page.key('ArrowRight');
        const next = await focus();
        assert.equal(next.id, id);
        assert.equal(next.ring, ring, 'radio focus after switching');
        assert.equal(await page.read('document.activeElement.checked'), true);
        if (id === 'end-path-1') {
          assert.equal(await page.read("getComputedStyle(document.querySelector('.end-card.end-member-1')).opacity"), '1');
        }
      }
      filtered = true;
      continue;
    }
    if (!openers.includes(active.id)) continue;
    assert.equal(active.ring, ring, active.id + ' focus');
    assert.ok(!seen.has(active.id), 'Tab must advance after returning');
    seen.add(active.id);
    await page.key('Enter');
    const panel = await page.read(`(() => {
      const panel = document.querySelector(':target')?.closest('aside');
      if (!panel) return {};
      const r = panel.getBoundingClientRect();
      return {
        open: r.width > 0 && r.height > 0 && r.top >= document.querySelector('header').getBoundingClientRect().bottom,
        text: panel.querySelector('code').textContent,
        mono: getComputedStyle(panel.querySelector('code')).fontFamily,
        font: getComputedStyle(panel.querySelector('h2')).fontFamily.split(',')[0].replace(/['"]/g,'').trim()
      };
    })()`);
    assert.equal(panel.open, true, active.id + ' opens under header');
    assert.equal(panel.text, 'Read a word.');
    assert.match(panel.mono, /mono/iu);
    assert.equal(panel.font, expectedFont);
    let close = await focus();
    if (!close.close) {
      assert.equal(close.ring, ring, 'opened panel focus');
      await page.key('Tab');
      close = await focus();
    }
    assert.ok(close.close && close.ring === ring, 'visible keyboard close control');
    await page.key('Enter');
    const returned = await focus();
    assert.equal(returned.id, active.id, 'return to exact opener');
    assert.equal(returned.ring, ring);
    assert.equal(await page.read("[...document.querySelectorAll('.panel')].some(p => p.getClientRects().length)"), false);
  }
  assert.deepEqual(seen, new Set(openers));
  assert.ok(filtered);
  assert.deepEqual(partFilters, new Set(['part-frontend-all','part-backend-all']));
}

test('the same list produces identical hand drawings apart from the set ID and its seal', async t => {
  const { draw } = await fixture(t);
  const one = await draw('one'), two = await draw('two');
  function content(html) {
    assertDrawingIntact(html);
    return html.replace(/"drawingId":"[0-9a-f-]{36}"/u, '"drawingId":""')
      .replace(/<template id="drawing-integrity">[^<]+<\/template>/u, '');
  }
  for (const { filename } of diagramLooks('words.html').filter(look => look.style === 'by-hand')) {
    const first = await readFile(path.join(one, filename), 'utf8');
    const second = await readFile(path.join(two, filename), 'utf8');
    assert.ok(content(first) === content(second), filename + ' changed outside its ID and seal');
  }
});

test('keyboard operates every original, arrow proof and compact card, path filter and look link at phone width', {
  skip: process.env.BROWSER_BIN ? false : 'Set BROWSER_BIN for real offline keyboard interaction.',
  timeout: 60000,
}, async t => {
  const { folder, draw } = await fixture(t);
  const output = await draw('diagrams');
  const page = await chromiumPage(process.env.BROWSER_BIN, path.join(folder, 'profile'));
  try {
    await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, mobile: true, deviceScaleFactor: 1 });
    await page.send('Emulation.setScriptExecutionDisabled', { value: true });
    await page.send('DOM.enable');
    await page.send('CSS.enable');
    const looks = diagramLooks('words.html');
    let baseline;
    for (const look of looks) {
      const url = pathToFileURL(path.join(output, look.filename)).href;
      await page.navigate(url);
      const contents = await page.read(`({
        cards: [...document.querySelectorAll('main a, main .card.missing')].map(a => [a.id, a.textContent.trim(), a.hash]),
        panels: [...document.querySelectorAll('aside.panel')].map(p => [p.id, p.dataset.fingerprint, p.textContent.trim()]),
        count: document.querySelector('.check-strip').textContent.trim(),
        stamp: document.querySelector('#diagram-stamp').textContent.trim(),
        pages: [...document.querySelectorAll('.page-heading')].map(p => p.textContent.trim())
      })`);
      if (baseline) assert.deepEqual(contents, baseline, 'same cards, evidence, count, date and pages in every look');
      else baseline = contents;
      await walkDiagram(page, look, await checkAppearance(page, look));
      for (let index = 0; index < 2; index++) {
        // Reload from a fresh document so each switch is reached from the top.
        await page.navigate('about:blank');
        await page.navigate(url);
        const expected = await page.read(`document.querySelectorAll('.look-links a')[${index}].href`);
        for (let tab = 0; tab <= index; tab++) await page.key('Tab');
        assert.equal(await page.read('document.activeElement.href'), expected);
        await page.key('Enter');
        await page.loaded(expected);
        assert.equal(await page.read("document.querySelector('main').scrollTop"), 0);
      }
      await page.navigate('about:blank');
    }
  } finally {
    await page.close();
  }
});

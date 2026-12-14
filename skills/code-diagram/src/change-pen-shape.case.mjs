import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromiumPage } from './chromium-test-helper.mjs';
import { diagramLooks } from './look-files.mjs';

async function markFunction(dir) {
  const project = path.join(dir, 'project');
  await mkdir(project);
  const proof = { file: 'menu.js', startLine: 1, endLine: 1 };
  const description = 'Shows the menu.';
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Frontend' ? { title, status: 'found', description, ...proof } : { title, status: 'missing' });
  const pages = {
    frontend: { screens: [{ id: 'menu', title: 'Menu', description, proof }], arrows: [], shared: [], pages: [] },
    deeper: { frontend: [{ file: proof.file, functions: [
      { name: 'menu', description, startLine: 1, endLine: 1 },
      { name: 'price', description: 'Returns the price of tea.', startLine: 2, endLine: 4 },
    ] }] },
  };
  const list = path.join(dir, 'list.json');
  const original = path.join(dir, 'menu.html');
  const marked = path.join(dir, 'marked.html');
  const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
  const write = price => writeFile(path.join(project, proof.file),
    `function menu() { return "Tea " + price(); }\nfunction price() {\n  return ${price};\n}\n`);
  await writeFile(list, JSON.stringify({ project: 'Tea', overview: { cards }, pages }));
  await write(3);
  execFileSync(process.execPath, [cli, project, list, original]);
  await write(4);
  execFileSync(process.execPath, [cli, '--mark', project, original, marked]);
  return diagramLooks(marked);
}

function measureCircles() {
  return [...document.querySelectorAll('.function-group .shape-box > .change-pen-mark > .change-pen-circle')].map(svg => {
    const box = svg.closest('.shape-box');
    box.scrollIntoView({ block: 'center' });
    // Let hit testing see the normally click-through pen to check paint order.
    const mark = svg.parentElement;
    mark.style.pointerEvents = 'auto';
    const wordsInFront = [...box.querySelectorAll('.box-title,.box-description,.check-mark')].every(el => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
    });
    mark.style.removeProperty('pointer-events');
    return {
      name: box.querySelector('.box-title').textContent,
      wordsInFront,
      box: box.getBoundingClientRect().toJSON(),
      circle: svg.getBoundingClientRect().toJSON(),
    };
  });
}

test('the pen circle stays on its changed deeper function in all four looks', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN to measure deeper function circles.',
  timeout: 60000,
}, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'change-pen-shape-'));
  let browser;
  t.after(async () => {
    await browser?.close();
    await rm(dir, { recursive: true, force: true });
  });
  const looks = await markFunction(dir);
  assert.equal(looks.length, 4);
  browser = await chromiumPage(process.env.BROWSER_BIN, path.join(dir, 'profile'));
  await browser.send('Emulation.setScriptExecutionDisabled', { value: true });
  const failures = [];
  for (const { filename, style } of looks) {
    for (const width of [1440, 390]) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await browser.navigate(pathToFileURL(path.join(dir, filename)).href);
      const circles = await browser.read('(' + measureCircles + ')()');
      assert.deepEqual(circles.map(c => c.name), ['price'], `${filename} at ${width}px`);
      const [{ box, circle, wordsInFront }] = circles;
      assert.ok(box.width > 0 && box.height > 0, 'the changed function has a visible box');
      // The SVG extends 13px sideways and 11px vertically from inside the 1px border.
      const horizontal = [box.left - circle.left, circle.right - box.right];
      const vertical = [box.top - circle.top, circle.bottom - box.bottom];
      const surroundsBox = horizontal.every(n => n >= 11 && n <= 13) && vertical.every(n => n >= 9 && n <= 11);
      if (!surroundsBox || circle.width > box.width + 26 || circle.height > box.height + 22 ||
          (style === 'clean' && !wordsInFront)) {
        failures.push({ filename, width, box, circle, wordsInFront });
      }
    }
  }
  assert.deepEqual(failures, [], 'each circle should surround its own function box and stay behind Clean text');
});

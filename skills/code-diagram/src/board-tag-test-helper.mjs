import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { markDrawing } from './marked-drawing.mjs';

// Run in Chrome's inspector with the diagram's own JavaScript disabled.
// Measure text fragments rather than containing blocks. Clip ellipsized text
// to its painted box, then check each badge against its words and neighbours.
function inspectTags(selector) {
  const errors = [];
  let total = 0;
  for (const region of document.querySelectorAll(selector)) {
    const words = [];
    const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode, element = node.parentElement;
      if (!node.textContent.trim() || element.closest('style,script')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const clips = [];
      for (let el = element; el !== region; el = el.parentElement) {
        if (/hidden|clip/u.test(getComputedStyle(el).overflow)) clips.push(el.getBoundingClientRect());
      }
      for (const rect of range.getClientRects()) {
        const left = Math.max(rect.left, ...clips.map(c => c.left));
        const right = Math.min(rect.right, ...clips.map(c => c.right));
        const top = Math.max(rect.top, ...clips.map(c => c.top));
        const bottom = Math.min(rect.bottom, ...clips.map(c => c.bottom));
        if (right > left && bottom > top) words.push({element, left, right, top, bottom, text:node.textContent});
      }
    }
    for (const tag of region.querySelectorAll('.changed-tag')) {
      const box = tag.getBoundingClientRect();
      if (!box.width) continue;
      total++;
      if (tag.scrollWidth > tag.clientWidth + 1) errors.push(tag.parentElement.id + ' cuts off its tag');
      for (const w of words) {
        if (tag.contains(w.element)) continue;
        const across = Math.min(box.right, w.right) - Math.max(box.left, w.left);
        const down = Math.min(box.bottom, w.bottom) - Math.max(box.top, w.top);
        if (across > 0.5 && down > 0.5) errors.push(tag.parentElement.id + ' covers “' + w.text + '”');
      }
    }
  }
  return { errors, total };
}

export async function checkBoardTags(browser, folder, html, look, selectors) {
  const boxes = [];
  for (const [,number,body] of html.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*>([\s\S]*?)<\/aside>/gu)) {
    const title = body.match(/<h2[^>]*>([^<]+)<\/h2>/u)[1];
    const file = body.match(/<p class="file">([^<]+)<\/p>/u)[1];
    const startLine = Number(body.match(/<span class="line-number">(\d+)<\/span>/u)[1]);
    boxes.push({number:Number(number), title, file, startLine, lineNumbers:[startLine], was:['first'], now:['second']});
  }
  for (const gone of [false,true]) {
    const file = path.join(folder, 'tags-' + (gone ? 'missing-' : 'changed-') + look.filename);
    const marked = markDrawing(html, gone ? [] : boxes, '2026-12-08', { lost:gone ? boxes : [] });
    await writeFile(file,marked);
    for (const width of [1512,390]) {
      await browser.send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
      await browser.navigate(pathToFileURL(file).href);
      for (const selector of selectors) {
        if (selector === '.gb-columns:target') {
          await browser.read("document.querySelector('a[href^=\"#columns-\"]').click()");
        }
        const result = await browser.read('(' + inspectTags.toString() + ')(' + JSON.stringify(selector) + ')');
        const label = look.filename + ' ' + width + ' ' + selector + (gone ? ' missing' : ' changed');
        assert.ok(result.total > 0, label + ' has no comparison tag');
        assert.deepEqual(result.errors, [], label);
      }
    }
  }
}

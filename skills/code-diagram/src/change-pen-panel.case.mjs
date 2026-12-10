import '../suite-home.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { addChangePenPanel, addChangePenPanelStyles, removeChangePenPanel } from './change-pen-panel.mjs';

function pair(line) {
  return '<p class="file">Line ' + line + '</p><pre tabindex="0" aria-label="The line before and now">' +
    '<span class="source-line"><span class="line-number">was</span><code>before</code></span>\n' +
    '<span class="source-line now-line"><span class="line-number">now</span><code>after</code></span></pre>';
}

function panel(...lines) {
  return '<aside><section class="what-changed"><h3>What changed</h3>' + lines.map(pair).join('') +
    '</section><section><h3>The real lines, as they are now</h3>' + pair(100) + '</section></aside>';
}

test('panel ink decorates each changed pair, leaves the actual excerpt, and can be taken off', () => {
  const original = '<head></head>' + panel(14, 16);
  const input = { startLine: 10, newStartLine: 14, was: ['return oldThing(1)', 'same', ''],
    now: ['return newThing(2)', 'same', 'const ready = true'] };
  const html = addChangePenPanelStyles(addChangePenPanel(original, input, [7, 13]));
  assert.equal(html.match(/class="change-pen-code-circle"/gu).length, 2);
  assert.equal(html.match(/<b class="change-pen-number">7<\/b> <b class="change-pen-number">13<\/b>/gu).length, 2);
  assert.match(html, /It read <u>oldThing\(1<\/u>\. Now it reads <u>newThing\(2<\/u>\./u);
  assert.match(html, /It read <u>an empty line<\/u>\. Now it reads <u>const ready = true<\/u>\./u);
  assert.match(html, /<h3>The real lines, as they are now<\/h3><p class="file">Line 100<\/p>/u);
  assert.equal(removeChangePenPanel(html), original);
});

test('panel notes use only masked evidence, keep punctuation safe, and bound long quotes', () => {
  const html = addChangePenPanel(panel(1, 2, 3, 4), {
    startLine: 1,
    was: ['const api_key = "[hidden]"; return 1;', 'if (a < b)', 'before', 'a + b'],
    now: ['const api_key = "[hidden]"; return 2;', 'if (a > b)', 'z'.repeat(1000), 'a   + b'],
    hiddenChangedLines: new Set([1]),
  }, [1]);
  assert.match(html, /This is the line\. A hidden value changed\./u);
  assert.doesNotMatch(html, /\[hidden\]|return 1|return 2/u);
  assert.match(html, /It read <u>&lt;<\/u>\. Now it reads <u>&gt;<\/u>\./u);
  assert.match(html, /Now it reads <u>z{43}…<\/u>/u);
  assert.match(html, /This is the line\. Only the spacing changed\./u);
});

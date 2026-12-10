import '../suite-home.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { projectWords } from './project-words.mjs';

// Markup from the released graph board. Before roles were saved in comparison data,
// the board anchors still identified which panel belonged to a frontend arrow.
function legacyWords({ from = 'First', to = 'Next', claim = from + ' → ' + to,
    part = 'frontend', link = 'gb-link' } = {}) {
  const html = '<body><main><div class="part-board" data-kind="' + part + '">' +
    [from, to].map((title, i) => '<a class="part-card part-screen" data-kind="screen" id="card-' +
      (6 + i * 2) + '"><strong class="part-title">' + title + '</strong></a>').join('') +
    '<a class="part-card part-connection ' + link + '" data-kind="connection" href="#panel-7"></a>' +
    '</div></main><aside class="panel" id="panel-7"><section><h3>What the agent says it does</h3><p>' +
    claim + '</p></section></aside></body>';
  return [...projectWords(html, { skillVersion: '0.2.0', pages: [] })];
}

test('legacy frontend arrow claims contribute endpoint names without the generated joining arrow', () => {
  for (const link of ['gb-link', 'gb-entry']) {
    const words = legacyWords({ link });
    assert.ok(words.includes('First') && words.includes('Next'));
    assert.ok(!words.some(word => word.includes('→')));
  }
});

test('legacy claims retain project punctuation and keep unproven descriptions intact', () => {
  const words = legacyWords({ from: 'First → East' });
  assert.ok(words.includes('First → East'));
  assert.ok(!words.includes('First → East → Next'));
  for (const options of [{ part: 'database' }, { link: 'gb-source' }, { claim: 'Custom → words' }]) {
    assert.ok(legacyWords(options).includes(options.claim ?? 'First → Next'));
  }
});

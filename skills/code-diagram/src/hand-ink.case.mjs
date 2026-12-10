import '../suite-home.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { penPaths, twoStrokes } from './hand-ink.mjs';

test('two repeatable, distinct strokes retain the route ends, bridge and crossing gap', () => {
  const route = 'M0 0L176 0Q180 -5 184 0L200 0M206 0L240 0';
  const strokes = twoStrokes(route, 'route-3');
  assert.deepEqual(strokes, twoStrokes(route, 'route-3'));
  assert.notEqual(strokes[0], strokes[1]);
  assert.notDeepEqual(strokes, twoStrokes(route, 'route-4'));
  for (const stroke of strokes) {
    assert.ok(stroke.startsWith('M0 0Q'));
    assert.match(stroke, /176 0Q[\d. -]+ 184 0Q/);
    assert.ok(stroke.includes('200 0M206 0Q'));
    assert.ok(stroke.endsWith('240 0'));
  }
  const tip = penPaths('M-7 -3.5L0 0L-7 3.5', 'tip', 'end-tip');
  assert.equal((tip.match(/class="end-tip hand-pen"/g) || []).length, 2);
});

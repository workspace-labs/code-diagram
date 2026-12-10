import '../suite-home.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { savedQueryEvidence } from './saved-query-values.mjs';

function savedRow(value, withheld) {
  const line = 'open("/?token=' + value + '");';
  const box = { file: 'room.js', number: 1, startLine: 3, was: [line] };
  const masks = withheld ? [['room.js', [[3, { positions: [line.indexOf('[hidden]')] }]]]] : [];
  return savedQueryEvidence([box], undefined, text => text, { masks });
}

test('saved URL evidence after rotation preserves literal bracketed words and omits proven masks', () => {
  for (const value of ['[hidden]', 'left[hidden]right', '\uE000[hidden]']) {
    assert.deepEqual([...savedRow(value, false).values], [value]);
    assert.deepEqual([...savedRow(value, true).values], []);
  }
});

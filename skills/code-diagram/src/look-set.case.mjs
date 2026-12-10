import '../suite-home.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { linkTargets } from './look-set.mjs';

test('R4-02: the discovery list contains only direct siblings on the filesystem that will open them', () => {
  const nav = '<nav class="look-links"><a href="./Cups%5CApril.html">Light</a><a href="./Monthly.html">Clean</a></nav>';
  assert.deepEqual(linkTargets(nav, path.win32), ['Monthly.html']);
  assert.deepEqual(linkTargets(nav, path.posix), ['Cups\\April.html', 'Monthly.html']);
});

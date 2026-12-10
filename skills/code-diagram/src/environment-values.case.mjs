import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { collectEnvironmentValues } from './environment-values.mjs';

test('local environment masks change only values, preserving names, comments and physical rows', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'draw-env-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const middle = ['toy', 'value'].join('-');
  const lines = [
    '  export Road_MODE = Road   # Road is a name',
    ' DEBUG=false # false again',
    'EMPTY=   # leave this alone',
    'UNSET=""',
    '# no declaration here',
    'Road_MODE=Road',
    'MULTI = "Road',
    '',
    middle,
    'last"  # last',
    "QUOTED='false'  # false"
  ];
  await writeFile(path.join(root, '.env.local'), lines.join('\r\n'));
  const values = [];
  const files = await collectEnvironmentValues(root, (name, value) => values.push([name, value]));
  const entry = files.get('.env.local');
  assert.deepEqual(entry.lines, lines);
  assert.equal(entry.valueRanges.length, lines.length);
  const masked = entry.lines.map((line, i) => {
    const range = entry.valueRanges[i];
    if (range === null) return line;
    const [start, end] = range;
    assert.ok(start >= 0 && start < end && end <= line.length);
    return line.slice(0, start) + '[hidden]' + line.slice(end);
  });
  assert.deepEqual(masked, [
    '  export Road_MODE = [hidden]   # Road is a name',
    ' DEBUG=[hidden] # false again',
    'EMPTY=   # leave this alone',
    'UNSET=""',
    '# no declaration here',
    'Road_MODE=[hidden]',
    'MULTI = "[hidden]',
    '',
    '[hidden]',
    '[hidden]"  # last',
    "QUOTED='[hidden]'  # false"
  ]);
  assert.ok(values.some(([name, value]) => name === 'MULTI' && value === ['Road', '', middle, 'last'].join('\n')));
  assert.ok(values.some(([name, value]) => name === 'DEBUG' && value === 'false'));
});

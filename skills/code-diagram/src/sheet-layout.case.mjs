import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { databaseLayoutProblem, sheetLayouts } from './sheet-layout.mjs';

function graph(ids, pairs) {
  return { sheets: ids.map(id => ({ id })), links: pairs.map(([from, to]) => ({ from, to })) };
}

test('places branching neighbours one empty connector cell apart', () => {
  const db = graph(['b', 'x', 'a', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['d', 'b']]);
  const groups = sheetLayouts(db);
  assert.equal(groups.length, 2);
  const linked = groups.find(group => group.wires.length);
  const { grid } = linked;
  assert.equal(new Set([...grid.values()].map(p => p.join(','))).size, 4);
  for (const { from, to } of db.links) {
    const [x, y] = grid.get(from);
    const [toX, toY] = grid.get(to);
    assert.equal(Math.abs(x - toX) + Math.abs(y - toY), 2);
  }
});

test('distinct links between the same sheets get separate lanes', () => {
  const db = graph(['a', 'b'], [['a', 'b'], ['b', 'a']]);
  const [group] = sheetLayouts(db);
  assert.equal(group.grid, undefined);
  assert.equal(group.lanes, 2);
  assert.equal(new Set(group.wires.map(w => w.lane)).size, 2);
  assert.equal(databaseLayoutProblem(db), undefined);
});

test('dense links receive a readable refusal while a shuffled long chain uses one lane', () => {
  const ids = Array.from({ length: 15 }, (_, i) => 's' + i);
  const chain = graph([...ids.slice(6), ...ids.slice(0, 6)], ids.slice(1).map((id, i) => [ids[i], id]));
  assert.equal(sheetLayouts(chain)[0].lanes, 1);
  const dense = graph(ids, ids.slice(1).map(id => [ids[0], id]));
  assert.match(databaseLayoutProblem(dense), /Too many sheet links/);
});

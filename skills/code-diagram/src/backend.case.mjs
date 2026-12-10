import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';
import { backendGroups } from './backend-layout.mjs';

const proof = { file: 'work.txt', startLine: 1, endLine: 1 };
const proofAt = line => ({ ...proof, startLine: line, endLine: line });
const step = id => ({ id, kind: 'step', title: 'Start ' + id, proof });
const gate = id => ({ id, kind: 'question', title: 'Enough room?', proof: proofAt(2),
  no: { title: 'No space remains', proof: proofAt(3) } });
const end = id => ({ id, kind: 'end', title: 'Saved ' + id, proof: proofAt(4) });
const route = (name, steps, ends = ['record']) => ({ name, steps, ends });
const tiny = () => ({ nodes: [step('begin'), end('record')], paths: [route('Save one', ['begin'])] });
const joined = () => ({ nodes: [step('one'), step('two'), gate('space'), end('record'), end('receipt')],
  paths: ['one','two'].map(id => route(id, [id, 'space'], ['record','receipt'])) });

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'backend-drawing-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const letters = ['local', 'letters', '1086'].join('-');
  await writeFile(path.join(root, proof.file), ['receive work','check space','return full','write record',
    'password = "' + letters + '"'].join('\n'));
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Backend' ? { title, description: 'Receives work.', status: 'found', ...proof } : { title, status: 'missing' });
  return { letters, read: backend => readDiagram(root, { project: 'Drawing', overview: { cards }, pages: { backend } }) };
}

test('one small request draws only its named path, step and end, with copied source', async t => {
  const { read } = await fixture(t);
  const html = await renderPage(await read(tiny()));
  assert.match(html, /<h4 class="lane-heading"[^>]*>Save one</u);
  assert.match(html, /class="part-card part-step"/u);
  assert.match(html, /class="part-card part-result"/u);
  assert.doesNotMatch(html, /class="part-card part-(?:stop|question)"/u);
  assert.match(html, /<code>receive work<\/code>/u);
  assert.match(html, /<code>write record<\/code>/u);
});

test('two paths join one real decision, drop to its stop and finish at both ends', async t => {
  const { read, letters } = await fixture(t);
  const input = joined();
  input.paths[0].name += letters;
  input.nodes[2].no.description = letters;
  const model = await read(input);
  const html = await renderPage(model);
  assert.ok(!html.includes(letters));
  // The shared question appears in each path/result lane. All of its copies
  // open a single original proof, as do the stops and the two distinct ends.
  function targets(kind) {
    return new Set(Array.from(html.matchAll(new RegExp('<a class="part-card part-' + kind + '"[^>]+href="#panel-(\\d+)"', 'g')), m => m[1]));
  }
  assert.equal(targets('question').size, 1);
  assert.equal(targets('stop').size, 1);
  assert.equal(targets('result').size, 2);
  assert.match(html, /<code>return full<\/code>/u);
  const [group] = backendGroups(model.pages.backend);
  const gate = group.slots.find(slot => slot.node.question);
  for (const plan of ['wide', 'narrow']) {
    assert.ok(gate[plan].stop.y > gate[plan].y);
    const wires = group[plan].wires;
    assert.equal(wires.filter(w => w.no).length, 1);
    assert.ok(wires.some(w => w.yes));
    assertClear(group, plan);
  }
});

// Sample each horizontal/vertical segment against every box's open interior.
// Contacts at a box boundary are intentional and are excluded.
function assertClear(group, mode) {
  const boxes = group.slots.flatMap(slot => [slot[mode], ...(slot[mode].stop ? [slot[mode].stop] : [])]);
  for (const { points } of group[mode].wires) {
    for (let i = 1; i < points.length; i++) {
      const [x,y] = points[i-1], [tx,ty] = points[i];
      for (const b of boxes) {
        const cross = x === tx
          ? x > b.x && x < b.x+b.w && Math.max(y,ty) > b.y && Math.min(y,ty) < b.y+b.h
          : y > b.y && y < b.y+b.h && Math.max(x,tx) > b.x && Math.min(x,tx) < b.x+b.w;
        assert.equal(cross, false, 'connector inside a card on ' + mode);
      }
    }
  }
}

test('twelve long paths can converge at one decision without crossing a box', async t => {
  const { read } = await fixture(t);
  const paths = Array.from({length:12}, (_, i) => route('Flow ' + i,
    [...Array.from({length:7}, (_, j) => i + '-' + j), 'same']));
  const nodes = paths.flatMap(p => p.steps.slice(0,-1).map(step)).concat(gate('same'), end('record'));
  const model = await read({ paths, nodes });
  const [group] = backendGroups(model.pages.backend);
  assert.equal(group.slots.length, 86);
  assertClear(group, 'wide');
  assertClear(group, 'narrow');
  assert.equal((await renderPage(model)).match(/<h4 class="lane-heading"/gu).length, 12);
});

test('invalid proof, paths without ends, dangling, repeated and ambiguous routes give numbered reasons', async t => {
  const { read } = await fixture(t);
  const attempts = [
    [b => { delete b.nodes[2].no; }, /no answer a stop/],
    [b => { delete b.nodes[2].no.proof; }, /stop proof/],
    [b => { b.nodes[2].no.proof = proofAt(99); }, /line 99/],
    [b => { b.paths[0].ends = []; }, /path 1 ends needs a list/],
    [b => { b.paths[0].steps = ['absent']; }, /must name a step or question/],
    [b => { b.paths[0].ends = ['space']; }, /must name an end box/],
    [b => { b.paths[0].steps.push('one'); }, /step is listed more than once/],
    [b => { b.paths[1].ends.pop(); }, /splits after a shared box/],
    [b => { b.paths.push({...b.paths[0],name:'Again'}); }, /distinct first step/],
    [b => { b.paths = Array(13).fill(b.paths[0]); }, /1 to 12/],
    [b => { b.paths[0].steps = Array(9).fill('one'); }, /1 to 8/],
    [b => { b.nodes[0].kind = 'item'; }, /step, question or end/],
    [b => { b.nodes.push(step('extra')); }, /belong to a path/],
  ];
  for (const [change, reason] of attempts) {
    const input = joined();
    change(input);
    await assert.rejects(read(input), error => {
      assert.match(error.message, reason);
      for (const [i,line] of error.message.split('\n').entries()) assert.ok(line.startsWith((i+1) + '. '));
      return true;
    });
  }
});

test('deeply nested joins refuse before outside wires crowd the phone screen', async t => {
  const { read } = await fixture(t);
  const paths = Array.from({length:7}, (_, i) => route('Route ' + i,
    ['start' + i, ...Array.from({length:i+1}, (_, j) => 'join' + (i-j))]));
  const nodes = [...new Set(paths.flatMap(p => p.steps))].map(step).concat(end('record'));
  await assert.rejects(read({ nodes, paths }), /1\. Too many backend branches cross in the phone view/);
});

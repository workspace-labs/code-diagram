import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { frontendGroups } from './frontend-layout.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const proof = { file: 'source.txt', startLine: 1, endLine: 1 };
const card = title => ({ title, description: title + ' description', proof });
const screen = id => ({ id, ...card(id) });
const link = (from, to) => ({ from, to, label: 'Open ' + to, proof: { ...proof, startLine: 2, endLine: 2 } });
const small = () => ({ screens: [screen('First')], arrows: [], shared: [], pages: [] });

async function setup(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'screen-map-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await writeFile(path.join(folder, proof.file), 'First screen\nOpen next screen\n');
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Frontend' ? { ...card(title), ...proof, status: 'found' } : { title, status: 'missing' });
  delete cards[0].proof;
  return frontend => readDiagram(folder, { project: 'Colours', overview: { cards }, pages: { frontend } });
}

test('one screen without links draws three bands and its own proof', async t => {
  const read = await setup(t);
  const html = await renderPage(await read(small()));
  const bands = [...html.matchAll(/<section class="fe-band"><h3>([^<]*)<\/h3>/gu)].map(m => m[1]);
  assert.deepEqual(bands, ['The screens, and which opens which', 'Shared pieces', 'The pages']);
  assert.match(html, /class="shape-box fe-screen"[^>]+href="#panel-\d+"/u);
  assert.match(html, /<code>First screen<\/code>/u);
  assert.doesNotMatch(html, /class="fe-wire /u);
});

test('arrows have independent evidence; long labels and addresses remain complete in panels', async t => {
  const read = await setup(t);
  const label = '<open>' + ' words'.repeat(36);
  const frontend = {
    screens: [screen('First'), screen('Second'), screen('Third')],
    arrows: [{ ...link('First', 'Third'), label }, link('Third', 'Second'), link('Second', 'First')],
    shared: [card('Title bar')], pages: [
      { address: '/start', ...card('First') }, { address: '/colour/' + 'b'.repeat(360), ...card('Third') },
    ]
  };
  const model = await read(frontend);
  const html = await renderPage(model);
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/u)[1];
  assert.ok(main.indexOf('>First</span>') < main.indexOf('>Third</span>'));
  assert.ok(main.indexOf('>/start<') < main.indexOf('>/colour/'));
  assert.equal([...main.matchAll(/class="fe-arrow-proof"/gu)].length, 3);
  assert.equal([...main.matchAll(/class="fe-page"/gu)].length, 2);
  assert.equal([...main.matchAll(/class="shape-box fe-shared"/gu)].length, 1);
  const panelId = main.match(/class="fe-arrow-proof" id="[^"]+" href="#([^"]+)"/u)[1];
  const panel = html.split('id="' + panelId + '"')[1].split('</aside>')[0];
  assert.ok(panel.includes(label.replace('<open>', '&lt;open&gt;')));
  assert.ok(panel.includes('>First → Third<'));
  assert.ok(panel.includes('<code>Open next screen</code>'));
  assert.ok(!html.includes('<open>'));
  assert.ok(html.includes(frontend.pages[1].address + ' — Third description'));
});

test('forty connected screens draw in each layout; wires stay in their own columns', async t => {
  const read = await setup(t);
  const screens = Array.from({ length: 40 }, (_, i) => screen('View ' + i));
  const arrows = screens.slice(1).map((s, i) => link(screens[i].id, s.id));
  const model = await read({ screens, arrows, shared: [], pages: screens.map(s => ({ ...card(s.title), address: '/' + s.id })) });
  const html = await renderPage(model);
  assert.equal([...html.matchAll(/class="shape-box fe-screen"/gu)].length, 40);
  const [group] = frontendGroups(model.pages.frontend);
  for (const plan of [group.wide, group.narrow]) {
    assert.equal(plan.nodes.size, 40);
    assert.equal(plan.marks.size, 39);
    const cardColumns = new Set([...plan.nodes.values()].map(n => n.column));
    for (const wire of plan.lines) {
      const [start, end] = String(wire.column).split('/').map(Number);
      for (const column of cardColumns) assert.ok(column < start || column >= (end ?? start + 1));
    }
  }
});

test('unconnected landing stays first, reciprocal arrows and a wide fan retain separate proofs', async t => {
  const read = await setup(t);
  const screens = Array.from({ length: 24 }, (_, i) => screen('View ' + i));
  const arrows = screens.slice(2).map(s => link(screens[1].id, s.id));
  arrows.push(link(screens[2].id, screens[1].id));
  const model = await read({ ...small(), screens, arrows });
  const groups = frontendGroups(model.pages.frontend);
  assert.deepEqual(groups[0].isolated, [model.pages.frontend.screens[0].id]);
  assert.ok(groups[1].lanes <= 2);
  for (const plan of [groups[1].wide, groups[1].narrow]) assert.equal(plan.marks.size, arrows.length);
});

test('refusals identify the broken screen, connection, piece or page without drawing', async t => {
  const read = await setup(t);
  const cases = [
    [{ ...small(), arrows: [link('First', 'Missing')] }, /both ends must name a screen/],
    [{ ...small(), arrows: [link('First', 'First')] }, /cannot open itself/],
    [{ ...small(), screens: [screen('First'), screen('First')] }, /own nonempty text id/],
    [{ ...small(), screens: [screen('First'), screen('Next')], arrows: Array(2).fill(link('First', 'Next')) }, /same direction/],
    [{ ...small(), screens: Array.from({ length: 65 }, (_, i) => screen(String(i))) }, /1 to 64/],
    [{ ...small(), screens: [{ id: 'one', ...card('Hi'), proof: undefined }] }, /Screen 1 proof/],
    [{ ...small(), shared: [{ ...card('Hi'), proof: { ...proof, file: 'missing.txt' } }] }, /Shared piece 1.*does not exist/],
    [{ ...small(), pages: [{ address: '/', ...card('First'), proof: { ...proof, endLine: 34 } }] }, /page line 1.*line 34/],
  ];
  const screens = Array.from({ length: 8 }, (_, i) => screen('View ' + i));
  const arrows = screens.flatMap(s => screens.filter(t => t !== s).map(t => link(s.id, t.id)));
  cases.push([{ ...small(), screens, arrows }, /Too many screen arrows/]);
  for (const [input, reason] of cases) {
    await assert.rejects(read(input), error => {
      assert.match(error.message, /^1\. /u);
      assert.match(error.message, reason);
      return true;
    });
  }
});

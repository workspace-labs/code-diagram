import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readDiagram } from './read-diagram.mjs';
import { endCatalog } from './end-model.mjs';

const proof = { file: 'drawing.txt', startLine: 1, endLine: 1 };
const door = n => ({
  proof, caller: { title: 'Reader' }, door: { title: 'GET /shade/' + n, description: 'Looks up a shade.' },
  noCheck: { title: 'Open' }, returns: { title: 'Reply' },
});
const screen = i => ({ id: 's' + i, title: 'Picker', description: 'One picker.', proof });
const ref = (from, to) => ({ from, to, proof });
const names = { frontend: 'Frontend', backend: 'Backend', api: 'API', database: 'Database', keys: 'Keys and secrets' };

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'end-model-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, proof.file), 'select a shade\n');
  const pages = {
    frontend: { screens: [screen(1), screen(2)], arrows: [{ from: 's1', to: 's2', proof }], shared: [], pages: [] },
    backend: { nodes: [
      { id: 'read', kind: 'step', title: 'Read', proof },
      { id: 'gate', kind: 'question', title: 'Shade available?', proof, no: { title: 'Missing shade', proof } },
      { id: 'end', kind: 'end', title: 'Return shade', proof },
    ], paths: [{ name: 'Look up', steps: ['read', 'gate'], ends: ['end'] }] },
    api: [door(1), door(2)],
    database: { sheets: ['a', 'b'].map(id => ({ id, name: id, proof, columns: [{ name: 'number', meaning: 'Shade number.' }] })),
      links: [{ from: 'a', to: 'b', label: 'Uses', proof }] },
    keys: [{ proof, key: { title: 'SHADE_KEY' }, location: { title: 'Settings' }, uses: { title: 'Read shade' } }],
  };
  const read = endToEnd => readDiagram(root, {
    project: 'Drawing', overview: { cards: Object.values(names).map(title => ({
      title, description: 'Part.', status: 'found', ...proof,
    })) }, pages: { ...pages, endToEnd },
  });
  return { root, read };
}

test('source-backed joins share one box and one directed edge; only a journey taking no lights its stop', async t => {
  const { read } = await fixture(t);
  const run = ['api.1.caller', 'frontend.1', 'frontend.2', 'api.1.door', 'backend.1', 'backend.2'];
  const { pages } = await read({
    paths: [
      { name: 'Read', boxes: [...run, 'backend.3', 'database.1', 'database.2'] },
      { name: 'Refused', boxes: [...run, 'backend.2.no'] },
      { name: 'Through the door', boxes: ['api.2.caller', 'api.2.door', 'backend.1', 'backend.2', 'backend.3'] },
    ],
    links: [ref(run[0], run[1]), ref(run[2], run[3]), ref(run[3], run[4]), ref('api.2.door', run[4]), ref('backend.3', 'database.1')],
  });
  const { nodes, edges } = pages.endToEnd;
  assert.deepEqual([...new Set(nodes.map(n => n.band))].sort(), ['people', 'saved', 'screens', 'server']);
  assert.equal(new Set(nodes.map(n => n.id)).size, nodes.length);
  assert.equal(new Set(edges.map(e => [e.from, e.to].join(' '))).size, edges.length);
  assert.deepEqual(nodes.find(n => n.id === 'backend.2').paths, [0,1,2]);
  assert.deepEqual(nodes.find(n => n.id === 'backend.2.no').paths, [1]);
  assert.deepEqual(edges.find(e => e.kind === 'no').paths, [1]);
  assert.deepEqual(edges.find(e => e.kind === 'yes').paths, [0,2]);
  assert.deepEqual(edges.find(e => e.from === 'frontend.1').proof.lines, ['select a shade']);
  const { boxes } = endCatalog(pages);
  assert.equal(boxes.get('api.2.caller').item, pages.api[1].caller);
  assert.equal(boxes.get('frontend.2').item, pages.frontend.screens[1]);
  assert.equal(boxes.get('backend.2.no').item, pages.backend.nodes[1].no);
  assert.equal(boxes.get('database.1').item, pages.database.sheets[0]);
  assert.equal(boxes.get('keys.1').item, pages.keys[0].key);
});

test('one server-only path adds its real stop and omits all the other bands', async t => {
  const { read } = await fixture(t);
  const { pages: { endToEnd } } = await read({ paths: [{ name: 'Lookup', boxes: ['backend.1', 'backend.2', 'backend.3'] }] });
  assert.ok(endToEnd.nodes.every(n => n.band === 'server'));
  assert.deepEqual(endToEnd.nodes.find(n => n.kind === 'stop').paths, []);
  assert.deepEqual(endToEnd.edges.find(e => e.kind === 'no').paths, []);
});

test('refuses unknown boxes, guessed or reversed arrows, bad proofs and unreadable or misleading paths', async t => {
  const { read } = await fixture(t);
  const pathList = boxes => ({ paths: [{ name: 'Look', boxes }] });
  const samples = [
    [pathList(['api.1.caller', 'made-up-box']), /box 2 must name a box already on a part page/],
    [pathList(['api.1.caller', { title: 'New box', proof }]), /box 2 must name/],
    [pathList(['api.1.caller', 'api.1.noCheck']), /box 2 must name/],
    [pathList(['frontend.2', 'frontend.1']), /arrow 1 needs a link/],
    [pathList(['api.1.caller', 'api.2.door']), /arrow 1 needs a link/],
    [{ ...pathList(['frontend.1', 'backend.1']), links: [{ ...ref('frontend.1','backend.1'), proof: { ...proof, endLine: 20 } }] }, /asks for line 20/],
    [{ ...pathList(['frontend.1', 'backend.1']), links: [{ ...ref('frontend.1','backend.1'), proof: { ...proof, file: '../drawing.txt' } }] }, /path inside the project/],
    [{ ...pathList(['backend.1', 'backend.2.no']), links: [ref('backend.1', 'backend.2.no')] }, /after its own question/],
    [pathList(['backend.2', 'backend.2.no', 'backend.3']), /only as the final box/],
    [pathList(['frontend.1', 'frontend.2', 'frontend.1']), /box is listed more than once/],
    [{ paths: Array.from({length:13}, (_, i) => ({ name: 'Lookup ' + i, boxes: ['frontend.1','frontend.2'] })) }, /fewer boxes or fewer paths/],
    [{ ...pathList(['frontend.1', 'frontend.2']), links: [ref('api.1.door', 'backend.1')] }, /unused/],
    [{ paths: [{ name: 'EVERYTHING', boxes: ['frontend.1','frontend.2'] }] }, /built-in buttons/],
    [pathList(['backend.1']), /2 to 64/],
  ];
  for (const [input, reason] of samples) {
    await assert.rejects(read(input), error => {
      assert.match(error.message, reason);
      for (const [i, line] of error.message.split('\n').entries()) assert.ok(line.startsWith((i+1) + '. '));
      return true;
    });
  }
});

test('a sheet read can lead back to a server reply when the return connection has proof', async t => {
  const { read } = await fixture(t);
  const { pages: { endToEnd } } = await read({
    paths: [{ name: 'Read and reply', boxes: ['backend.1', 'database.1', 'backend.3'] }],
    links: [ref('backend.1','database.1'), ref('database.1','backend.3')],
  });
  assert.deepEqual(endToEnd.edges.map(e => [e.from, e.to]), [['backend.1','database.1'],['database.1','backend.3']]);
});

test('extra link evidence goes through the same source reader and redacts secrets before showing path names', async t => {
  const { read, root } = await fixture(t);
  const secret = ['paint', 'value', '4829'].join('-');
  await writeFile(path.join(root, 'connection.txt'), 'password = "' + secret + '"\n');
  const { pages: { endToEnd } } = await read({
    paths: [{ name: 'Read ' + secret, boxes: ['frontend.1', 'keys.1'] }],
    links: [{ from: 'frontend.1', to: 'keys.1', proof: { ...proof, file: 'connection.txt' } }],
  });
  assert.equal(endToEnd.paths[0].name, 'Read [hidden]');
  assert.equal(endToEnd.edges[0].proof.lines[0], 'password = "[hidden]"');
  assert.ok(!JSON.stringify(endToEnd).includes(secret));
  await assert.rejects(read({
    paths: [secret, '[hidden]'].map(word => ({ name: 'Read ' + word, boxes: ['frontend.1', 'keys.1'] })),
    links: [{ from: 'frontend.1', to: 'keys.1', proof: { ...proof, file: 'connection.txt' } }],
  }), /1\. Two End to end path buttons would have the same name/);
});

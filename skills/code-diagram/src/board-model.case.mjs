import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { readDiagram } from './read-diagram.mjs';
import { boardLayouts } from './board-layout.mjs';
import { boardDescription } from './board-model.mjs';
import { endCatalog } from './end-catalog.mjs';
import { makeCardChecks } from './card-checks.mjs';

const proof = { file: 'marks.txt', startLine: 1, endLine: 1 };
const id = key => 'board.' + key;
const card = key => ({ id: id(key), title: 'Mark ' + key, lines: ['Read the mark.'], proof });
function input() {
  const keys = ['one', 'two', 'three', 'join', 'save', 'stop', 'person', 'screen', 'amount'];
  const origins = ['one', 'two', 'three'];
  return {
    paths: origins.map(key => ({ name: 'Path ' + key, boxes: [id(key), id('join'), id('save')] })),
    links: [...origins.map(key => ({ from: id(key), to: id('join'), proof })), { from: id('join'), to: id('save'), proof }],
    board: {
      cards: keys.map(card), people: [id('person')], screen: { columns: [{ heading: 'Tools', items: [id('screen')] }] },
      stages: [
        { heading: 'Open', boxes: origins.map(id) }, { heading: 'Read', boxes: [id('join')] },
        { heading: 'Store', boxes: [id('save')] },
      ],
      questions: [{ ref: id('join'), stop: id('stop'), proof }], entries: [{ from: id('person'), to: id('screen'), proof }],
      saved: [id('save')], numbers: [id('amount')], membership: [{ ref: id('amount'), paths: [1, 3] }],
    },
  };
}
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'composed-board-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, proof.file), 'draw mark\n');
  const overview = { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title => ({ title, status: 'missing' })) };
  return { root, read: endToEnd => readDiagram(root, { project: 'Marks', overview, pages: { endToEnd } }) };
}

test('new proof-bearing board boxes resolve through the same reader and three joined paths share their question and result', async t => {
  const {read} = await fixture(t);
  const {pages} = await read(input());
  const {board, nodes, edges} = pages.endToEnd;
  assert.deepEqual(nodes.find(node => node.id === id('join')), { id: id('join'), band: 'server', kind: 'check', paths: [0, 1, 2] });
  assert.equal(nodes.filter(node => node.id === id('save')).length, 1);
  assert.deepEqual(edges.find(edge => edge.kind === 'yes').paths, [0, 1, 2]);
  assert.deepEqual(edges.find(edge => edge.kind === 'no').proof.lines, ['draw mark']);
  assert.deepEqual(board.entries[0].proof.lines, ['draw mark']);
  assert.deepEqual(board.membership[0].paths, [0, 2]);
  assert.deepEqual(board.data, []);
  for (const item of board.cards) {
    assert.deepEqual(item.proof.lines, ['draw mark']);
    assert.equal(endCatalog(pages).boxes.get(item.id).item, item);
  }
});

test('a single path needs only its stages, and can reuse a part-page question, branch and result', async t => {
  const {root} = await fixture(t);
  const overview = { cards: ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title =>
    title === 'Backend' ? { title, status: 'found', description: 'Saves marks.', ...proof } : {title, status: 'missing'}) };
  const pages = {
    backend: {nodes: [
      {id: 'read', kind: 'step', title: 'Read', proof},
      {id: 'check', kind: 'question', title: 'Enough marks?', no: {title: 'Stop', proof}, proof},
      {id: 'save', kind: 'end', title: 'Save marks', proof},
    ], paths: [{name: 'Save', steps: ['read','check'], ends: ['save']}]},
    endToEnd: {paths: [{name: 'Store', boxes: ['backend.1', 'backend.2', 'backend.3']}],
      board: {stages: ['Open', 'Check', 'Store'].map((heading, i) => ({heading, boxes: ['backend.' + (i + 1)]}))}},
  };
  const graph = (await readDiagram(root, { project: 'Marks', overview, pages })).pages.endToEnd;
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.edges.length, 3);
  assert.deepEqual(graph.board.cards, []);
  assert.deepEqual(graph.board.screen.columns, []);
});

test('a bad proof, guessed link, overflow, ambiguous placement or broken path membership gets a numbered reason', async t => {
  const {read} = await fixture(t);
  const cases = [
    [s => {s.board.cards[0].proof = {...proof,endLine:12};}, /asks for line 12/],
    [s => {s.board.questions[0].proof = {...proof, file:'..\/marks.txt'};}, /path inside the project/],
    [s => {delete s.board.entries[0].proof;}, /Person arrow 1 needs its own file/],
    [s => {s.links.shift();}, /arrow 1 needs a link/],
    [s => {s.board.people = Array(7).fill(id('person'));}, /Reduce that list/],
    [s => {s.board.data = Array(9).fill(id('amount'));}, /Board data has room for 8/],
    [s => {s.board.numbers = Array(11).fill(id('amount'));}, /Board numbers has room for 10/],
    [s => {s.board.side = Array(7).fill(id('amount'));}, /Board side has room for 6/],
    [s => {s.paths.push(...s.paths);}, /at most 4/],
    [s => {s.board.stages = s.board.stages.slice(0,2);}, /3 to 8/],
    [s => {s.board.stages.reverse();}, /left to right/],
    [s => {s.board.data = [id('one')];}, /one board location/],
    [s => {s.board.membership[0].paths = [0];}, /starting at 1/],
    [s => {s.board.saved = [id('join')];}, /final Brain path box/],
    [s => {s.board.cards.push(card('extra'));}, /unused board cards/],
  ];
  for (const [change, reason] of cases) {
    const value = input();
    change(value);
    await assert.rejects(read(value), error => {
      assert.match(error.message, reason);
      assert.ok(error.message.split('\n').every((line, i) => line.startsWith((i + 1) + '. ')));
      return true;
    });
  }
});

test('board agreement covers the tag, lines and hidden words while the resolved board conceals their original spelling', async t => {
  const {root,read} = await fixture(t);
  const privateOne = ['ochre','paint','921'].join('-'), privateTwo = ['blue','paint','824'].join('-');
  await writeFile(path.join(root, proof.file), 'draw mark\npassword = "' + privateOne + '"\npassword = "' + privateTwo + '"\n');
  const value = input();
  const tagged = card('frame');
  value.board.side = [tagged.id];
  value.board.cards.unshift(tagged);
  tagged.tag = 'Frame';
  value.board.cards[0].lines = [privateOne, 'Second line'];
  value.board.stages[0].heading = privateOne;
  const first = (await read(value)).pages.endToEnd.board;
  assert.equal(first.stages[0].heading, '[hidden]');
  assert.ok(!JSON.stringify(first).includes(privateOne));
  const fingerprint = item => makeCardChecks().card(1,item.title,boardDescription(item),item.proof).fingerprint;
  const original = fingerprint(first.cards[0]);
  value.board.cards[0].lines[0] = privateTwo;
  const second = (await read(value)).pages.endToEnd.board.cards[0];
  assert.equal(boardDescription(first.cards[0]), boardDescription(second));
  assert.notEqual(original, fingerprint(second));
  assert.notEqual(original, fingerprint({...first.cards[0], tag:'Sheet'}));
});

test('the Screen starts follow proven connections to the first Brain box of each matching journey', async t => {
  const {read} = await fixture(t);
  const value = input();
  value.board.starts = [{ from: id('screen'), to: id('two'), proof }];
  const {pages} = await read(value);
  const [start] = pages.endToEnd.board.starts;
  assert.deepEqual(start.paths, [1]);
  assert.deepEqual(start.proof.lines, ['draw mark']);
  const cases = [
    [s => {delete s[0].proof;}, /needs its own file and lines/],
    [s => {s[0].to = id('join');}, /first box of a named path/],
    [s => {s[0].from = id('person');}, /from the Screen band/],
    [s => {s[0].proof = {...proof, endLine:42};}, /asks for line 42/],
    [s => {s.push(s[0]);}, /listed more than once/],
    [s => {while (s.length < 5) s.push(s[0]);}, /Reduce that list/],
  ];
  for (const [change,reason] of cases) {
    const copy = structuredClone(value);
    change(copy.board.starts);
    await assert.rejects(read(copy), reason);
  }
});

test('unreadable board labels and crowded text receive numbered advice to shorten the corresponding item', async t => {
  const {read} = await fixture(t);
  const cases = [
    [v => {v.paths[0].name = 'W'.repeat(25);}, /path name 1.*24/],
    [v => {v.board.stages[0].heading = 'x'.repeat(17);}, /stage heading 1.*16/],
    [v => {v.board.screen.columns[0].heading = 'x'.repeat(25);}, /column heading 1.*24/],
    [v => {v.board.cards[0].title = 'x'.repeat(65);}, /Brain card 1 title.*64/],
    [v => {v.board.cards[0].lines = ['A', 'B'];}, /Brain card 1 to at most 1/],
    [v => {v.board.cards[6].lines = ['x'.repeat(65)];}, /People card 1 line 1.*64/],
    [v => {v.board.side = [id('rail')]; v.board.cards.push({...card('rail'),tag:'x'.repeat(13)});}, /tag on board card 10.*12/],
    [v => {v.board.cards[7].lines = ['x'.repeat(72)];}, /board statement 1.*80/],
    [v => {v.board.cards[8].title = 'x'.repeat(39);}, /number 1.*38/],
    [v => {
      for (let i = 0; i < 4; i++) {
        const c = {...card('n' + i), title: 'W'.repeat(30), lines: []};
        v.board.cards.push(c); v.board.numbers.push(c.id);
      }
    }, /show fewer of them/],
  ];
  for (const [change, reason] of cases) {
    const value = input();
    change(value);
    await assert.rejects(read(value), e => /^1\. /u.test(e.message) && reason.test(e.message));
  }
});

test('a fully populated board within the advertised ranges places all four paths on desktop and phone', async t => {
  const {read} = await fixture(t);
  const board = {cards: [], stages: []};
  function add(key, title, lines = []) {
    const c = {...card(key), title, lines};
    board.cards.push(c);
    return c.id;
  }
  for (const [group, count] of Object.entries({people:6, side:6, data:8, numbers:10})) {
    board[group] = Array.from({length:count}, (_, i) => add(group + i, group + ' ' + (i + 1)));
  }
  const screen = add('screen', 'Work area');
  board.screen = {columns:[{heading:'Tools', items:[screen]}]};
  board.entries = board.people.map(from => ({from, to:screen, proof}));
  const paths = Array.from({length:4}, (_, i) => ({name:'Path ' + (i + 1), boxes:[]}));
  const links = [];
  for (let i = 0; i < 8; i++) {
    const stage = {heading:'Stage ' + (i + 1), boxes:[]};
    paths.forEach((p, j) => {
      const ref = add('s' + i + '-' + j, 'Step ' + (i + 1), ['Read a mark.']);
      if (i) links.push({from:p.boxes.at(-1), to:ref, proof});
      p.boxes.push(ref);
      stage.boxes.push(ref);
    });
    board.stages.push(stage);
  }
  board.starts = paths.map(p => ({from:screen, to:p.boxes[0], proof}));
  const {pages} = await read({board, paths, links});
  const graph = pages.endToEnd;
  const plans = boardLayouts(graph);
  for (const plan of [plans.wide, plans.phone]) {
    assert.equal(graph.nodes.filter(node => plan.cards.has(node.id)).length, 32);
    assert.equal(plan.wires.length, 28 + board.starts.length);
  }
  assert.deepEqual(graph.board.starts.map(e => e.paths), [[0], [1], [2], [3]]);
});

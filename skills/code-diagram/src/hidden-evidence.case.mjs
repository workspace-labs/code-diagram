import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { diagramLooks } from './look-files.mjs';
import { directoryIdentity } from './project-source.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const proof = { file: 'shop.js', startLine: 3, endLine: 3 };
const privateLine = word => '  const password = "' + word + '";';
const publicLine = 'return total;';
const stamp = { date: '2026-12-10', reason: 'no-git' };
const hex = /^[0-9a-f]{64}$/u;
const unverified = /hidden letters[^\n]*could not be compared/iu;
const definitive = /still matches|\b(?:box|boxes|arrow|arrows) (?:has|have) changed/iu;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const part = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const list = {
  project: 'Shop',
  overview: { cards: part.map(title => ({ title, description: 'Reads a shop record.', status: 'found', ...proof })) },
  pages: {
    frontend: { screens: [{ id: 'screen', title: 'View', description: 'Reads amber.', proof }], arrows: [], shared: [], pages: [] },
    backend: { nodes: [{ id: 'read', kind: 'step', title: 'Read', proof }, { id: 'end', kind: 'end', title: 'Done', proof }],
      paths: [{ name: 'Shop', steps: ['read'], ends: ['end'] }] },
    api: [{ proof, caller: { title: 'View' }, door: { title: 'GET /shop', description: 'Reads a record.' },
      noCheck: { title: 'Open' }, returns: { title: 'Record' } }],
    database: { sheets: [{ id: 'shop', name: 'Stock', proof, columns: [{ name: 'total', meaning: 'Number in stock.' }] }], links: [] },
    keys: [{ proof, key: { title: 'DB_PASSWORD' }, location: { title: 'Settings' }, uses: { title: 'Reads the setting' } }],
    endToEnd: { paths: [{ name: 'Shop', boxes: ['frontend.1', 'backend.1'] }],
      links: [{ from: 'frontend.1', to: 'backend.1', proof }] },
    deeper: { frontend: [{ file: 'shop.js', functions: [{ name: 'shop', description: 'Reads a record.', startLine: 2, endLine: 17 }] }] },
  },
};
const simple = { project: 'Shop', part: { name: 'Records', cards: [
  { title: 'Record', description: 'Reads a setting.', ...proof },
  { title: 'Total', description: 'Returns the total.', file: 'total.js', startLine: 1, endLine: 1 },
] } };

async function setup(t, { zeroBirthtime = false } = {}) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'hidden-evidence-'));
  const project = path.join(root, 'project');
  const homes = ['first', 'second', 'empty'].map(name => path.join(root, name));
  await Promise.all([project, ...homes].map(dir => fs.mkdir(dir)));
  const saved = [process.env.HOME, process.env.USERPROFILE];
  const use = home => { process.env.HOME = home; process.env.USERPROFILE = home; };
  use(homes[0]);
  const realStat = fs.stat;
  const canonical = await fs.realpath(project);
  t.mock.method(fs, 'stat', async (file, options) => {
    const stat = await realStat(file, options);
    if (zeroBirthtime && options?.bigint && file === canonical) Object.defineProperty(stat, 'birthtimeNs', { value: 0n });
    return stat;
  });
  syncBuiltinESMExports();
  t.after(async () => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    for (const [i, key] of ['HOME', 'USERPROFILE'].entries()) {
      if (saved[i] === undefined) delete process.env[key]; else process.env[key] = saved[i];
    }
    await fs.rm(root, { recursive: true, force: true });
  });
  async function source(word) {
    const rows = ['const apiKey = "headsample";', 'function shop() {', privateLine(word),
      '  const apiKey = "nextsample";', ...Array.from({ length: 11 }, (_, i) => '  total += ' + i + ';'), '  const token = "tailsample";', '}',
      'const password = "endsample";'];
    await fs.writeFile(path.join(project, 'shop.js'), rows.join('\n') + '\n');
  }
  await source('amber');
  await fs.writeFile(path.join(project, 'total.js'), publicLine + '\n');
  const file = name => path.join(root, name + '.html');
  async function draw(name, cards = list) {
    const model = await readDiagram(project, cards);
    for (const look of diagramLooks(file(name))) {
      await fs.writeFile(path.join(root, look.filename), await renderPage(model, stamp, [], look));
    }
    return file(name);
  }
  return { project, root, homes, use, source, file, draw, canonical };
}

async function evidence(file) {
  const html = await fs.readFile(file, 'utf8');
  const json = html.match(/<template id="source-comparison">([^<]+)<\/template>/u)[1];
  const record = JSON.parse(json.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
  const [n, excerpt] = Object.entries(record.unseen)[0];
  return {
    ordinary: record.letters[1], functionOpening: record.letters[n], wholeFunction: excerpt.letters,
    beforeFunction: excerpt.end.headLetters, afterFunction: excerpt.end.tailLetters,
    legacyFunctionGuard: record.functions[n].tailLetters, arrow: record.connections[0].letters,
    arrowNeighbours: record.connections[0].around,
    hiddenCardWords: record.readerClaims[6],
    panel: html.match(/id="panel-1"[^>]*data-fingerprint="([a-f0-9]+)"/u)[1],
  };
}

test('N2: with zero creation time, hidden box, function, arrow and panel fingerprints depend on the local key', async t => {
  const f = await setup(t, { zeroBirthtime: true });
  const identity = await directoryIdentity(f.canonical);
  assert.equal(identity[3], '0');
  const first = await evidence(await f.draw('first'));
  assert.deepEqual(await evidence(await f.draw('same-home')), first);
  f.use(f.homes[1]);
  const second = await evidence(await f.draw('another-home'));
  const oldKnownVector = digest([identity, [privateLine('amber')]]);
  for (const [name, value] of Object.entries(first)) {
    await t.test(name, () => {
      assert.match(value, hex, name);
      assert.match(second[name], hex, name);
      assert.ok(value !== second[name], name + ' must change with the key');
    });
  }
  await t.test('the old public test vector does not match either drawing', () => {
    assert.ok(first.ordinary !== oldKnownVector && second.ordinary !== oldKnownVector);
  });
});

test('N2: only the original key can confirm a moved public arrow bordered by hidden text', async t => {
  const f = await setup(t);
  const cards = structuredClone(list);
  // All the boxes cite another file. Only the arrow moved in this example.
  const publicProof = { file: 'total.js', startLine: 1, endLine: 1 };
  for (const card of cards.overview.cards) Object.assign(card, publicProof);
  cards.pages.frontend.screens[0].proof = publicProof;
  for (const node of cards.pages.backend.nodes) node.proof = publicProof;
  cards.pages.api[0].proof = publicProof;
  cards.pages.database.sheets[0].proof = publicProof;
  cards.pages.keys[0].proof = publicProof;
  delete cards.pages.deeper;
  cards.pages.endToEnd.links[0].proof = { file: 'shop.js', startLine: 5, endLine: 5 };
  const first = await f.draw('arrow', cards);
  const source = path.join(f.project, 'shop.js');
  await fs.writeFile(source, '// extra row\n' + await fs.readFile(source, 'utf8'));
  assert.match(await checkDiagram(f.project, first), /still matches/u);
  f.use(f.homes[2]);
  const unknown = await checkDiagram(f.project, first);
  assert.match(unknown, /arrow[^\n]*hidden letters[^\n]*could not be compared/iu);
  assert.doesNotMatch(unknown, /arrow[^\n]*has changed|still matches/u);
});

async function keyFile(home) {
  const folder = path.join(home, '.code-diagram');
  const names = await fs.readdir(folder);
  assert.equal(names.length, 1, 'one persistent file');
  return path.join(folder, names[0]);
}

test('N2: lost, damaged and other-home keys leave hidden evidence unresolved and public evidence usable', async t => {
  const f = await setup(t);
  const input = await f.draw('first', simple);
  const firstKey = await keyFile(f.homes[0]);
  const original = await fs.readFile(firstKey);
  assert.match(await checkDiagram(f.project, input), /still matches/u);
  f.use(f.homes[1]);
  await f.draw('different', simple);
  const wrongKey = await keyFile(f.homes[1]);
  const wrong = await fs.readFile(wrongKey);
  assert.ok(!wrong.equals(original), 'independent homes have independent keys');
  const inspect = async () => {
    const result = await checkDiagram(f.project, input);
    assert.match(result, unverified);
    assert.doesNotMatch(result, definitive);
  };
  await inspect();
  await f.source('cider');
  await inspect();
  f.use(f.homes[2]);
  await inspect();
  await assert.rejects(fs.stat(path.join(f.homes[2], '.code-diagram')), { code: 'ENOENT' });
  f.use(f.homes[0]);
  await fs.unlink(firstKey);
  await inspect();
  await assert.rejects(fs.stat(firstKey), { code: 'ENOENT' });
  await fs.writeFile(firstKey, 'broken', { mode: 0o600 });
  await inspect();
  await fs.writeFile(path.join(f.project, 'total.js'), '1;\n');
  const marked = f.file('marked');
  const message = await markDiagram(f.project, input, marked);
  assert.match(message, unverified);
  assert.match(message, /1 box has changed/u);
  const packet = JSON.parse(await changedReaderInput(f.project, marked));
  assert.deepEqual(packet.map(row => [row.title, row.lines]), [['Total', ['1;']]]);
  const apply = f.file('applied');
  const answers = packet.map(({ card, fingerprint }) => ({ card, fingerprint }));
  await markDiagram(f.project, marked, apply, answers);
  assert.match(await checkDiagram(f.project, apply), unverified);
  assert.equal(await fs.readFile(firstKey, 'utf8'), 'broken');
  await fs.writeFile(firstKey, original);
  assert.match(await checkDiagram(f.project, input), /2 boxes have changed/u);
});

test('N2: a missing key leaves a moved hidden citation unresolved for both its box and its arrow', async t => {
  const f = await setup(t);
  const cards = structuredClone(list);
  delete cards.pages.deeper;
  const before = await f.draw('before-move', cards);
  const source = path.join(f.project, 'shop.js');
  await fs.writeFile(source, '// moved down\n' + await fs.readFile(source, 'utf8'));
  assert.match(await checkDiagram(f.project, before), /Only the line numbers moved/u);
  await fs.unlink(await keyFile(f.homes[0]));
  const unknown = await checkDiagram(f.project, before);
  assert.match(unknown, /boxes[^\n]*hidden letters[^\n]*could not be compared/iu);
  assert.match(unknown, /arrow[^\n]*hidden letters[^\n]*could not be compared/iu);
  assert.doesNotMatch(unknown, /still matches|(?:box|boxes|arrow|arrows)[^\n]* (?:has|have) changed/iu);
});

test('N2: with a deleted key only the independently readable changed box can receive a new agreement', async t => {
  const f = await setup(t);
  const before = await f.draw('before-changes', simple);
  const source = path.join(f.project, 'shop.js');
  const body = await fs.readFile(source, 'utf8');
  await fs.writeFile(source, body.replace(privateLine('amber'), privateLine('cider') + ' // revised'));
  await fs.writeFile(path.join(f.project, 'total.js'), '1;\n');
  const markedWithKey = f.file('with-key');
  await markDiagram(f.project, before, markedWithKey);
  const knownRows = JSON.parse(await changedReaderInput(f.project, markedWithKey));
  assert.deepEqual(knownRows.map(row => row.card), [1, 2]);
  const answer = row => ({ card: row.card, fingerprint: row.fingerprint });
  const oldAnswer = answer(knownRows[0]);
  await fs.unlink(await keyFile(f.homes[0]));
  const marked = f.file('without-key');
  const guidance = /restore[^\n]*key/iu;
  const result = await markDiagram(f.project, before, marked);
  assert.match(result, guidance);
  const packet = JSON.parse(await changedReaderInput(f.project, marked));
  assert.deepEqual(packet.map(row => [row.card, row.lines]), [[2, ['1;']]]);
  const refused = f.file('refused');
  await assert.rejects(markDiagram(f.project, marked, refused, [oldAnswer]), guidance);
  for (const { filename } of diagramLooks(refused)) {
    await assert.rejects(fs.stat(path.join(f.root, filename)), { code: 'ENOENT' });
  }
  const applied = f.file('applied-public');
  assert.match(await markDiagram(f.project, marked, applied, packet.map(answer)), /1 box returned to CHECKED/u);
});

test('N2: a second reading of identical hidden source has different evidence under each home key', async t => {
  const f = await setup(t);
  const readings = [];
  for (const [i, home] of f.homes.slice(0, 2).entries()) {
    f.use(home);
    await f.source('amber');
    const before = await f.draw('first' + i, simple);
    await f.source('cider');
    const marked = f.file('marked' + i);
    const messages = [await markDiagram(f.project, before, marked)];
    const packet = await changedReaderInput(f.project, marked);
    const [box] = JSON.parse(packet);
    assert.equal(box.card, 1);
    assert.match(box.fingerprint, hex);
    const after = f.file('applied' + i);
    messages.push(await markDiagram(f.project, marked, after, [{ card: box.card, fingerprint: box.fingerprint }]));
    messages.push(await checkDiagram(f.project, after));
    assert.match(messages.at(-1), /still matches/u);
    readings.push(box.fingerprint);
    const key = await fs.readFile(await keyFile(home));
    const outputs = [Buffer.from(packet), ...messages.map(value => Buffer.from(value))];
    for (const name of [before, marked, after]) {
      for (const { filename } of diagramLooks(name)) outputs.push(await fs.readFile(path.join(f.root, filename)));
    }
    for (const output of outputs) {
      assert.ok(!output.includes('amber') && !output.includes('cider'), 'a private sample appeared in an output');
      // Check every 16-byte window as well as the complete file so a file header,
      // checksum or a textual wrapper cannot hide a leaked raw/hex/base64 key.
      for (let offset = 0; offset + 16 <= key.length; offset++) {
        const piece = key.subarray(offset, offset + 16);
        for (const spelling of [piece, piece.toString('hex'), piece.toString('base64').slice(0, 20)]) {
          assert.ok(!output.includes(spelling), 'private key material appeared in a message, packet, panel or record');
        }
      }
    }
  }
  assert.ok(readings[0] !== readings[1], 'reader packets must be keyed');
});

test('N2: drawing with an unwritable home or a home inside the project preserves public evidence', async t => {
  const f = await setup(t);
  const inside = path.join(f.project, 'home');
  await fs.mkdir(inside);
  const homes = [inside];
  if (process.platform !== 'win32' && process.getuid() !== 0) {
    await fs.chmod(f.homes[2], 0o500);
    homes.push(f.homes[2]);
    t.after(() => fs.chmod(f.homes[2], 0o700).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    }));
  }
  for (const [i, home] of homes.entries()) {
    f.use(home);
    await fs.writeFile(path.join(f.project, 'total.js'), publicLine + '\n');
    const first = await f.draw('unavailable' + i, simple);
    const report = await checkDiagram(f.project, first);
    assert.match(report, unverified);
    assert.doesNotMatch(report, definitive);
    await fs.writeFile(path.join(f.project, 'total.js'), '1;\n');
    const changed = await checkDiagram(f.project, first);
    assert.match(changed, unverified);
    assert.match(changed, /1 box has changed/u);
    assert.deepEqual(await fs.readdir(home), []);
  }
});

const released = process.env.CODE_DIAGRAM_050_CLI;
test('N2: released 0.5.0 cannot falsely clear a keyed hidden box and can draw a fresh set', { skip: !released }, async t => {
  const f = await setup(t);
  const input = await f.draw('first', simple);
  const run = (...args) => spawnSync(process.execPath, [released, ...args], { encoding: 'utf8' });
  for (const word of ['amber', 'cider']) {
    await f.source(word);
    const result = run('--check', f.project, input);
    assert.ifError(result.error);
    assert.doesNotMatch(result.stdout + result.stderr, /still matches/u);
    const out = f.file('old-' + word);
    const mark = run('--mark', f.project, input, out);
    assert.ifError(mark.error);
    if (mark.status !== 0) {
      for (const { filename } of diagramLooks(out)) await assert.rejects(fs.stat(path.join(f.root, filename)), { code: 'ENOENT' });
    } else {
      assert.doesNotMatch(run('--check', f.project, out).stdout, /still matches/u);
    }
  }
  const cards = path.join(f.root, 'cards.json');
  await fs.writeFile(cards, JSON.stringify(simple));
  const redrawn = f.file('old-fresh');
  const draw = run(f.project, cards, redrawn);
  assert.equal(draw.status, 0, draw.stderr);
  assert.match(run('--check', f.project, redrawn).stdout, /still matches/u);
});

for (const hasPrivateRow of [false, true]) {
  test('N2: a repeated sheet declaration ' + (hasPrivateRow
    ? 'binds child agreements to the key when another line is private'
    : 'keeps public child agreements across home keys'), async t => {
    const f = await setup(t);
    const owner = { file: 'stock.js', startLine: 1, endLine: 1 };
    const column = { file: 'total.js', startLine: 1, endLine: 1 };
    await fs.writeFile(path.join(f.project, owner.file), [
      'registerStock();', hasPrivateRow ? privateLine('amber') : 'openStock();', 'registerStock();',
    ].join('\n'));
    const cards = {
      project: 'Shop',
      overview: { cards: part.map(title => title === 'Database'
        ? { title, description: 'Stores stock.', status: 'found', ...column }
        : { title, status: 'missing' }) },
      pages: { database: { sheets: [{ id: 'stock', name: 'Stock', proof: owner, columns: [
        { name: 'Units', meaning: 'Number of units.', proof: column },
      ] }], links: [] } },
    };
    const draw = async (agreements = []) => renderPage(await readDiagram(f.project, cards), stamp, agreements);
    const first = await draw();
    const panel = first.match(/<aside class="panel" id="panel-\d+"[^>]*>[\s\S]*?<\/aside>/gu)
      .find(html => html.includes('>Units</h2>'));
    const [, number, fingerprint] = panel.match(/id="panel-(\d+)"[^>]*data-fingerprint="([0-9a-f]{64})"/u);
    const agreed = [{ card: Number(number), fingerprint }];
    assert.match(await draw(agreed), /1 OF 3 CHECKED/u);
    f.use(f.homes[1]);
    if (hasPrivateRow) {
      await assert.rejects(draw(agreed), /agreement for card \d+ does not match/u);
    } else {
      assert.match(await draw(agreed), /1 OF 3 CHECKED/u);
    }
  });
}

test('N2: a 0.5.0 second reading that first hides a line on a public drawing keeps its legacy evidence', { skip: !released }, async t => {
  const f = await setup(t);
  const cards = { project: 'Shop', part: { name: 'Records', cards: [simple.part.cards[1]] } };
  const listFile = path.join(f.root, 'cards.json');
  await fs.writeFile(listFile, JSON.stringify(cards));
  const cli = new URL('./draw.mjs', import.meta.url);
  const invoke = (program, ...args) => {
    const run = spawnSync(process.execPath, [program, ...args], { encoding: 'utf8' });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    return run.stdout;
  };
  const current = (...args) => invoke(fileURLToPath(cli), ...args);
  const old = (...args) => invoke(released, ...args);
  const before = f.file('public');
  current(f.project, listFile, before);
  const source = path.join(f.project, 'total.js');
  await fs.writeFile(source, privateLine('amber') + '\n');
  const marked = f.file('old-marked');
  old('--mark', f.project, before, marked);
  const rows = JSON.parse(old('--changed', f.project, marked));
  assert.deepEqual(rows.map(row => [row.card, row.lines]), [[1, [privateLine('[hidden]')]]]);
  const answers = path.join(f.root, 'old-agreement.json');
  await fs.writeFile(answers, JSON.stringify({ agreed: rows.map(({ card, fingerprint }) => ({ card, fingerprint })) }));
  const applied = f.file('old-applied');
  old('--apply', f.project, marked, answers, applied);
  const html = await fs.readFile(applied, 'utf8');
  const raw = html.match(/<template id="source-comparison">([^<]+)<\/template>/u)[1];
  const record = JSON.parse(raw.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
  assert.equal(record.keyedLocation, true, '0.5.0 retained the public drawing’s format marker');
  assert.match(record.letters[1], hex);
  assert.equal(record.folder, digest(await directoryIdentity(f.canonical)));
  assert.match(old('--check', f.project, applied), /still matches/u);
  assert.match(current('--check', f.project, applied), /still matches/u);
  await fs.writeFile(source, privateLine('cider') + '\n');
  for (const { filename } of diagramLooks(applied)) {
    assert.match(current('--check', f.project, path.join(f.root, filename)), /1 box has changed/u);
  }
});

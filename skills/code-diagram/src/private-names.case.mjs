import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { diagramLooks } from './look-files.mjs';
import { sealDrawing } from './drawing-integrity.mjs';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const filenames = ['diagram.html', 'diagram-light-clean.html', 'diagram-dark-by-hand.html', 'diagram-light-by-hand.html'];
const values = {
  initial: 'InventedMaple7016',
  rotated: 'InventedBlueCopperLantern23809',
  shared: 'InventedSharedFlint602876',
  keysPage: 'InventedExistingAmber32468',
  valueAsName: 'RevA-plainthing-55190',
  envValueAsName: 'EnvValue9274',
  lookupDefault: 'R2DotLookupDefault31459',
  callDefault: 'R2CallLookupDefault86753',
  unicodeDefault: 'R2UnicodeLookupDefault59206',
  assignment: 'R2AssignmentValue90521',
  property: 'R2ObjectPropertyValue82914',
  qualified: 'R2QualifiedSettingValue95324',
  env: 'R2DotenvSettingValue35824',
  python: 'R2PythonSettingValue46204',
  json: 'R2JsonSettingValue67212',
  yaml: 'R2YamlSettingValue41796',
  yamlValueAsName: 'R2UnquotedYamlSample0521',
  uncited: 'R2UncitedSettingValue49853',
  uncitedRotated: 'R2UncitedRotatedBrightCopper190426',
};
const slot = 'ordinarySetting';
const ordinaryFile = 'ordinary.js';
const proof = { file: ordinaryFile, startLine: 1, endLine: 3 };
const description = 'Read the ordinary setting.';
const sourceLine = 'const ordinarySetting = "[hidden]";';
const parts = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
const title = text => ({ title: text });

function overview(allParts) {
  return { cards: parts.map(name => (allParts || name === 'Keys and secrets')
    ? { title: name, description, status: 'found', ...proof }
    : { title: name, status: 'missing' }) };
}

function fullList() {
  const otherProof = { file: 'other.js', startLine: 1, endLine: 1 };
  const keyRow = (name, line) => ({
    proof: { ...otherProof, startLine: line, endLine: line },
    key: title(name), location: title('Settings'), uses: title('Palette reader'),
  });
  return {
    project: 'Settings example', privateNames: [slot, 'heldOption'], overview: overview(true),
    pages: {
      frontend: { screens: [{ id: 'read', title: 'Read a shade', description, proof }], arrows: [], shared: [], pages: [] },
      backend: {
        paths: [{ name: 'Read a shade', steps: ['start'], ends: ['reply'] }],
        nodes: [{ id: 'start', kind: 'step', ...title('Read'), proof: otherProof },
          { id: 'reply', kind: 'end', ...title('Reply'), proof: otherProof }],
      },
      api: [{ proof: otherProof, caller: title('Reader'), door: { ...title('GET /paint'), description },
        noCheck: title('No check'), returns: title('Shade') }],
      database: { sheets: [{ id: 'paint', name: 'Colours', proof: otherProof,
        columns: [{ name: 'shade', meaning: 'Colour' }] }], links: [] },
      keys: [keyRow('heldOption', 1), keyRow('savedChoice', 2)],
    },
  };
}

const overviewList = { project: 'Settings example', privateNames: [slot], overview: overview(false) };
const partList = { project: 'Settings example', privateNames: [slot], part: {
  name: 'Settings', cards: [{ title: 'Ordinary setting', description, ...proof }],
} };

function assertPrivate(text, context, candidates = Object.values(values)) {
  for (const value of candidates) {
    assert.ok(!text.includes(value), context + ' contains a synthetic private value');
  }
}

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return result;
}

function runPrivate(...args) {
  const result = run(...args);
  assertPrivate(result.stdout, 'command stdout');
  assertPrivate(result.stderr, 'command stderr');
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'diagram-private-names-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  const input = path.join(root, 'cards.json');
  const report = path.join(root, 'reader.json');
  await mkdir(project);
  const write = (value, lines = []) => writeFile(path.join(project, ordinaryFile), [
    ...lines, 'const ' + slot + ' = "' + value + '";', 'useSetting(ordinarySetting);', 'finishReading();', '',
  ].join('\n'));
  await write(values.initial);
  await writeFile(path.join(project, 'other.js'),
    'const heldOption = "' + values.shared + '";\nconst savedChoice = "' + values.keysPage + '";\n');
  async function output(stage) {
    const folder = path.join(root, stage);
    await mkdir(folder);
    return path.join(folder, filenames[0]);
  }
  async function draw(list) {
    await writeFile(input, JSON.stringify(list));
    const target = await output('original');
    runPrivate(project, input, target);
    return target;
  }
  return { project, input, report, write, output, draw };
}

async function privateLooks(target, expectedNames) {
  const folder = path.dirname(target);
  assert.deepEqual((await readdir(folder)).sort(), [...filenames].sort());
  return Promise.all(filenames.map(async name => {
    const html = await readFile(path.join(folder, name), 'utf8');
    assertPrivate(html, path.basename(folder) + '/' + name);
    const record = html.match(/<template id="source-comparison">([^<]+)<\/template>/u);
    assert.ok(record);
    // The Keys page names and the listed names are saved apart (F05).
    const saved = JSON.parse(record[1]);
    assert.equal(saved.pageKeys, true);
    assert.deepEqual([...new Set([...saved.keys, ...(saved.privateNames ?? [])])].sort(), [...expectedNames].sort());
    return html;
  }));
}

function partWithFiles(privateNames, files) {
  return {
    ...partList, privateNames, part: { name: 'Settings', cards: files.map(([file, lines]) => ({
      title: file, description, file, startLine: 1, endLine: lines.length,
    })) },
  };
}

async function writeFiles(project, files) {
  for (const [file, lines] of files) {
    await writeFile(path.join(project, file), lines.join('\n') + '\n');
  }
}

test('a part list accepts 30 private names using the Keys page name syntax', async t => {
  const f = await fixture(t);
  const names = [slot, ...Array.from({ length: 29 }, (_, index) => '_måler-2.part' + index)];
  await writeFile(path.join(f.project, 'settings.json'),
    JSON.stringify(Object.fromEntries(names.slice(1).map(name => [name, false]))));
  for (const html of await privateLooks(await f.draw({ ...partList, privateNames: names }), names)) {
    assert.ok(html.includes(sourceLine));
  }
});

test('R1: environment lookup names need no dotenv file and keep literal defaults private', async t => {
  const f = await fixture(t);
  const names = ['ONLY_SHADE', 'OTHER_SHADE', 'FALLBACK_SHADE', 'SHADE_PREFIXmåler'];
  const files = [
    ['hues.js', [
      'const selected = process.env.ONLY_SHADE ?? "' + values.lookupDefault + '";',
      'const accented = process.env.SHADE_PREFIXmåler || "' + values.unicodeDefault + '";',
    ]],
    ['fallback.py', [
      'secondary = os.environ["OTHER_SHADE"]',
      'fallback = getenv("FALLBACK_SHADE", "' + values.callDefault + '")',
    ]],
  ];
  await writeFiles(f.project, files);
  for (const html of await privateLooks(await f.draw(partWithFiles(names, files)), names)) {
    assert.ok(html.includes('process.env.ONLY_SHADE ?? "[hidden]"'));
    assert.ok(html.includes('process.env.SHADE_PREFIXmåler || "[hidden]"'));
    assert.ok(html.includes('os.environ["OTHER_SHADE"]'));
    assert.ok(html.includes('getenv("FALLBACK_SHADE", "[hidden]")'));
  }
});

test('R1: setting forms and a leaf name match the source across the project', async t => {
  const f = await fixture(t);
  const names = ['firstThing', 'objectThing', 'thirdThing', 'ENV_SHADE',
    'pythonShade', 'jsonShade', 'yamlShade', 'distantShade'];
  const citedFiles = [
    ['layout.js', [
      'const firstThing = "' + values.assignment + '";',
      'const options = { objectThing: "' + values.property + '" };',
      'cfg.thirdThing = "' + values.qualified + '";',
      'announce("' + values.uncited + '");',
    ]],
    ['.env', ['ENV_SHADE=' + values.env]],
    ['colors.py', ['pythonShade: str = "' + values.python + '"']],
    ['palette.json', ['{"jsonShade":"' + values.json + '"}']],
    ['palette.yml', ['yamlShade: ' + values.yaml]],
  ];
  await writeFiles(f.project, [...citedFiles,
    ['uncited.mjs', ['const distantShade = "' + values.uncited + '";']]]);
  const original = await f.draw(partWithFiles(names, citedFiles));
  for (const html of await privateLooks(original, names)) {
    for (const line of ['const firstThing = "[hidden]"', 'objectThing: "[hidden]"',
      'cfg.thirdThing = "[hidden]"', 'ENV_SHADE=[hidden]', 'pythonShade: str = "[hidden]"',
      '"jsonShade":"[hidden]"', 'yamlShade: [hidden]', 'announce("[hidden]")']) {
      assert.ok(html.includes(line), line);
    }
  }
  await writeFiles(f.project, [
    ['layout.js', [...citedFiles[0][1].slice(0, -1), 'announce("' + values.uncitedRotated + '");']],
    ['uncited.mjs', ['const distantShade = "' + values.uncitedRotated + '";']],
  ]);
  assert.match(runPrivate('--check', f.project, original), /box has changed/u);
  const marked = await f.output('marked');
  assert.match(runPrivate('--mark', f.project, original, marked), /box has changed/u);
  for (const html of await privateLooks(marked, names)) {
    assert.ok(html.includes('>now</span><code>announce("[hidden]");</code>'));
  }
});

async function assertSourceRefusal(f, entry, reason, stage) {
  const output = await f.output(stage);
  await writeFile(f.input, JSON.stringify({ ...overviewList, privateNames: [slot, entry] }));
  const result = run(f.project, f.input, output);
  assertPrivate(result.stdout, 'refusal stdout', [entry, ...Object.values(values)]);
  assertPrivate(result.stderr, 'refusal stderr', [entry, ...Object.values(values)]);
  assert.deepEqual(await readdir(path.dirname(output)), []);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^1\. privateNames entry 2\b/u);
  assert.match(result.stderr, reason);
}

const nameNotFound = /not a setting name found in the project/u;
const valueAsName = /looks like a private value/u;
const sourceRefusals = [
  ['an ordinary quoted value', values.valueAsName, valueAsName],
  ['a short dotenv value', values.envValueAsName, valueAsName],
  ['a misspelled name', 'plainThng', nameNotFound],
];

for (const [label, entry, reason] of sourceRefusals) {
  test('R1: ' + label + ' is refused by position without drawing', async t => {
    const f = await fixture(t);
    await writeFiles(f.project, [
      [ordinaryFile, [
        'const ' + slot + ' = "' + values.initial + '";',
        'const plainThing = "' + values.valueAsName + '";',
        'finishReading();',
      ]],
      ['.env', ['PLAIN_THING=' + values.envValueAsName]],
    ]);
    await assertSourceRefusal(f, entry, reason, 'refused');
  });
}

test('R1: comments and assignment-shaped or lookup-shaped strings do not declare names', async t => {
  const f = await fixture(t);
  const decoys = [
    ['CommentOnly64085', nameNotFound],
    ['QuotedAssignment9376', nameNotFound],
    ['QuotedLookup4396', nameNotFound],
    ['SHADE_PREFIXm', nameNotFound],
    ['R2TernaryValue0931', valueAsName],
    ['R2CaseValue3085', valueAsName],
    ['YamlBlockOnly8961', nameNotFound],
    [values.yamlValueAsName, valueAsName],
  ];
  await writeFiles(f.project, [
    ['decoys.js', [
      '// CommentOnly64085 = true;',
      'const memo = "QuotedAssignment9376 = true";',
      'const hint = "process.env.QuotedLookup4396 ?? true";',
      'const accented = process.env.SHADE_PREFIXmåler;',
      'const choice = accented ? "R2TernaryValue0931" : "Neutral";',
      'switch (choice) { case "R2CaseValue3085": break; }',
    ]],
    ['decoys.yml', [
      'printedNote: |',
      '  YamlBlockOnly8961 = true',
      'plainThing: ' + values.yamlValueAsName,
    ]],
  ]);
  for (const [index, [entry, reason]] of decoys.entries()) {
    await assertSourceRefusal(f, entry, reason, 'decoy-' + index);
  }
});

for (const [label, list] of [['overview', overviewList], ['full scrolling list', fullList()]]) {
  test('ordinary private names stay hidden through draw, compare and agreement for the ' + label, async t => {
    const f = await fixture(t);
    const original = await f.draw(list);
    const expectedNames = list.pages ? [slot, 'heldOption', 'savedChoice'] : [slot];
    for (const html of await privateLooks(original, expectedNames)) {
      assert.ok(html.includes(sourceLine));
      if (list.pages) {
        for (const name of ['heldOption', 'savedChoice']) {
          assert.ok(html.includes('const ' + name + ' = "[hidden]";'));
        }
      }
    }

    const addedRows = ['// inserted first', '// inserted second', '// inserted third'];
    await f.write(values.initial, addedRows);
    assert.match(runPrivate('--check', f.project, original), /was at line 1, now at line 4/u);
    const moved = await f.output('moved');
    runPrivate('--mark', f.project, original, moved);
    for (const html of await privateLooks(moved, expectedNames)) {
      assert.match(html, /was at line 1, now at line 4/u);
      assert.ok(html.includes('>4</span><code>' + sourceLine + '</code>'));
      assert.doesNotMatch(html, /class="change-pen-panel-note"|class="diagram-page change-pen-notes-page"/u);
    }

    // A hidden value that changed and also moved cannot prove its lines moved:
    // once hidden they look like any other copy. It is compared where it was
    // saved, and the reader gets no lines to agree with there (round 4).
    await f.write(values.rotated, addedRows);
    const unproven = await f.output('rotated-and-moved');
    assert.match(runPrivate('--mark', f.project, original, unproven), /box(?: has|es have) changed[\s\S]*ordinary\.js, lines 1, 2, 3\./u);
    for (const html of await privateLooks(unproven, expectedNames)) {
      assert.ok(html.includes('>was</span><code>' + sourceLine + '</code>'));
      assert.doesNotMatch(html, /was at line 1, now at line 4/u);
    }

    for (const [stage, inserted] of [['rotated', []]]) {
      const line = inserted.length + 1;
      await f.write(values.rotated, inserted);
      assert.match(runPrivate('--check', f.project, original), /box(?: has|es have) changed/u);
      const marked = await f.output(stage);
      assert.match(runPrivate('--mark', f.project, original, marked), /box(?: has|es have) changed/u);
      for (const html of await privateLooks(marked, expectedNames)) {
        assert.ok(html.includes('>was</span><code>' + sourceLine + '</code>'));
        assert.ok(html.includes('>now</span><code>' + sourceLine + '</code>'));
        assert.match(html, /class="change-pen-panel-note">[\s\S]*?A hidden value changed\.<\/span><\/p>/u);
        assert.ok(html.includes('>Notes</h2>'));
        assert.ok(html.includes('Line ' + line + ' of <u>' + ordinaryFile + '</u> changed. A hidden value changed.'));
      }
      const packets = JSON.parse(runPrivate('--changed', f.project, marked));
      assert.ok(packets.length > 0);
      for (const { file, startLine, endLine, lines } of packets) {
        assert.equal(file, ordinaryFile);
        assert.equal(startLine, line);
        assert.equal(endLine, line + 2);
        assert.equal(lines[0], sourceLine);
      }
      await writeFile(f.report, JSON.stringify({ agreed: packets.map(({ card, fingerprint }) => ({ card, fingerprint })) }));
      const applied = await f.output(stage + '-agreed');
      assert.match(runPrivate('--apply', f.project, marked, f.report, applied), /returned to CHECKED\. 0 boxes remain CHANGED/u);
      for (const html of await privateLooks(applied, expectedNames)) {
        assert.ok(html.includes('>' + line + '</span><code>' + sourceLine + '</code>'));
        assert.match(html, />CHECKED<\/span>/u);
        assert.doesNotMatch(html, /class="diagram-page change-pen-notes-page"/u);
      }
      assert.equal(runPrivate('--check', f.project, applied), 'This diagram still matches the code.');
    }
  });
}

test('malformed private names give numbered refusals without disclosing input or drawing any look', async t => {
  const f = await fixture(t);
  const tooMany = Array.from({ length: 31 }, (_, index) => 'lengthDemoName' + (index + 1));
  const cases = [
    { input: { malformed: 'MalformedPrivateList04719' }, markers: ['MalformedPrivateList04719'] },
    { input: [slot, 'invented setting: 86504'], markers: ['invented setting: 86504'], position: 2 },
    { input: [slot, values.initial], markers: [values.initial], position: 2 },
    { input: [slot, 'sk_test_FabricatedOnly1479'], markers: ['sk_test_FabricatedOnly1479'], position: 2 },
    { input: [slot, 'sample/nested/PathMarker59467'], markers: ['PathMarker59467'], position: 2 },
    { input: [slot, '<b>MarkupSample72106</b>'], markers: ['MarkupSample72106'], position: 2 },
    { input: [slot, ''], markers: ['""', "''"], position: 2 },
    { input: [slot, 7931046825], markers: ['7931046825'], position: 2 },
    { input: ['repeatLabel93561', 'repeatLabel93561'], markers: ['repeatLabel93561'], position: 2 },
    { input: tooMany, markers: tooMany, position: 31 },
  ];
  for (const [index, { input, markers, position }] of cases.entries()) {
    const output = await f.output('refused-' + index);
    await writeFile(f.input, JSON.stringify({ ...overviewList, privateNames: input }));
    const result = run(f.project, f.input, output);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^1\. .*privateNames/u);
    if (position) assert.match(result.stderr, new RegExp('\\b' + position + '\\b', 'u'));
    assertPrivate(result.stderr, 'refusal stderr', [...markers, ...Object.values(values)]);
    assert.deepEqual(await readdir(path.dirname(output)), []);
  }
});

test('F05: an unrelated private name keeps every credential a drawing without the list hides', async t => {
  const f = await fixture(t);
  const commentedPassword = 'InventedPlumTree88zq';
  const commentedToken = 'InventedCommentedTok3n77abc';
  await writeFiles(f.project, [
    ['shop.js', [
      '// dbPassword = "' + commentedPassword + '"',
      'const ordinarySetting = process.env.ordinarySetting;',
      'function openShop() { return "' + commentedPassword + '"; }',
      'console.log("' + commentedToken + '");',
    ]],
    ['.env', ['# OLD_API_TOKEN=' + commentedToken, 'ordinarySetting=teal']],
  ]);
  const card = (name, file, endLine) => ({ title: name, description, status: 'found', file, startLine: 1, endLine });
  const cards = [card('Frontend', 'shop.js', 4), { title: 'Backend', status: 'missing' }, { title: 'API', status: 'missing' },
    { title: 'Database', status: 'missing' }, card('Keys and secrets', '.env', 2)];
  for (const [stage, privateNames] of [['without-list', undefined], ['with-list', [slot]]]) {
    await writeFile(f.input, JSON.stringify({ project: 'Settings example', ...(privateNames && { privateNames }), overview: { cards } }));
    const target = await f.output(stage);
    runPrivate(f.project, f.input, target);
    for (const name of filenames) {
      const html = await readFile(path.join(path.dirname(target), name), 'utf8');
      assertPrivate(html, stage + '/' + name, [commentedPassword, commentedToken]);
      assert.ok(html.includes('// dbPassword = &quot;[hidden]&quot;') || html.includes('// dbPassword = "[hidden]"'), stage + '/' + name);
    }
  }
});

test('F05: a listed setting whose value starts a longer key never uncovers the rest of that key', async t => {
  const f = await fixture(t);
  const prefix = 'sk_live_InventedPrefix12';
  const tail = 'TailOnly7781';
  await writeFiles(f.project, [['seed.js', ['const ordinarySetting = "' + prefix + '";', 'console.log("' + prefix + tail + '");', 'use(ordinarySetting);']]]);
  const card = { title: 'Frontend', description, status: 'found', file: 'seed.js', startLine: 1, endLine: 3 };
  const cards = [card, ...parts.slice(1).map(title => ({ title, status: 'missing' }))];
  for (const [stage, privateNames] of [['without-list', undefined], ['with-list', [slot]]]) {
    await writeFile(f.input, JSON.stringify({ project: 'Settings example', ...(privateNames && { privateNames }), overview: { cards } }));
    const target = await f.output(stage);
    runPrivate(f.project, f.input, target);
    for (const name of filenames) {
      const html = await readFile(path.join(path.dirname(target), name), 'utf8');
      assertPrivate(html, stage + '/' + name, [prefix, tail]);
    }
  }
});

test('R1-03: a listed name in an example comment does not make a public path private', async t => {
  const f = await fixture(t);
  const real = 'InventedBlueberry5521';
  await mkdir(path.join(f.project, 'src', 'catalog'), { recursive: true });
  await writeFiles(f.project, [['src/catalog/report.js', ['const ordinarySetting = "' + real + '";', '// Example: ordinarySetting = "catalog"', 'showReport();']]]);
  const card = { title: 'Frontend', description, status: 'found', file: 'src/catalog/report.js', startLine: 1, endLine: 3 };
  await writeFile(f.input, JSON.stringify({ project: 'Settings example', privateNames: [slot],
    overview: { cards: [card, ...parts.slice(1).map(title => ({ title, status: 'missing' }))] } }));
  const target = await f.output('public-path');
  runPrivate(f.project, f.input, target);
  for (const name of filenames) {
    const html = await readFile(path.join(path.dirname(target), name), 'utf8');
    assert.ok(html.includes('src/catalog/report.js'), name);
    assertPrivate(html, name, [real]);
  }
  // R1-03 round 3: the untouched drawing checks clear and marks, the value still hidden.
  assert.equal(runPrivate('--check', f.project, target), 'This diagram still matches the code.');
  const marked = path.join(path.dirname(target), 'marked.html');
  assert.match(runPrivate('--mark', f.project, target, marked), /^This diagram still matches the code\./u);
  for (const look of diagramLooks(marked)) assertPrivate(await readFile(path.join(path.dirname(target), look.filename), 'utf8'), look.filename, [real]);
});

test('F05 round 4: a 0.4.0 diagram that used privateNames is checked but never marked again; a fresh drawing is asked for', async t => {
  const f = await fixture(t);
  const target = await f.draw(partList);
  // Make it look as 0.4.0 saved it: the listed names among the Keys page names, no pageKeys mark.
  for (const look of diagramLooks(target)) {
    const file = path.join(path.dirname(target), look.filename);
    const html = await readFile(file, 'utf8');
    await writeFile(file, sealDrawing(html.replace(/(<template id="source-comparison">)([^<]+)(<\/template>)/u, (_, open, json, close) => {
      const record = JSON.parse(json.replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&'));
      delete record.pageKeys;
      record.keys = [...new Set([...record.keys, ...record.privateNames])];
      return open + JSON.stringify(record).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') + close;
    })));
  }
  assert.equal(runPrivate('--check', f.project, target), 'This diagram still matches the code.');
  const refused = run('--mark', f.project, target, path.join(path.dirname(target), 'marked.html'));
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /0\.4\.0 drew this diagram with privateNames[\s\S]*draw a fresh diagram/u);
});

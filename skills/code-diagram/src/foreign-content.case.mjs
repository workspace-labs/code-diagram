import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { changedReaderInput, checkDiagram, markDiagram } from './compare-files.mjs';
import { hasForeignContent } from './inert-drawing.mjs';
import { diagramLooks } from './look-files.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const changedMessage = { message: /^This diagram file was changed after it was drawn\.\n1\. /u };

// Each edit leaves every box, the visible drawing and the saved record alone.
const edits = {
  'a script in the head': html => html.replace('</head>', '<script>window.planted = 1</script></head>'),
  'an outside stylesheet': html => html.replace('</head>', '<link rel="stylesheet" href="https://example.invalid/a.css"></head>'),
  'an outside picture after the record': html => html.replace('</body>', '<img src="https://example.invalid/p.png"></body>'),
  'an outside font in the styles': html => html.replace('</style>', '@font-face{font-family:x;src:url(https://example.invalid/f.woff2)}</style>'),
  'an escaped loading function': html => html.replace('</style>', 'b{background:\\75rl(https://example.invalid/b.png)}</style>'),
  'an event handler on the page': html => html.replace('<body>', '<body onload="window.planted = 1">'),
  'a link to another place': html => html.replace('</body>', '<a href="https://example.invalid/">More</a></body>'),
};
const inertEdits = {
  'a hidden style rule': html => html.replace('</style>', '.check-strip{display:none}</style>'),
  'edited font licence text': html => html.replace(/(<template id="[a-z-]+-license"><pre>)/u, '$1Edited. '),
};

async function fixture(t) {
  const folder = await mkdtemp(path.join(tmpdir(), 'foreign-content-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const project = path.join(folder, 'project');
  await mkdir(project);
  await writeFile(path.join(project, 'labels.js'), 'readLabel();\nsetLabel();\n');
  const cards = ['Read the label', 'Set the label'].map((title, i) => ({
    title, description: 'Handle this label.', file: 'labels.js', startLine: i + 1, endLine: i + 1,
  }));
  const model = await readDiagram(project, { project: 'Labels', part: { name: 'Labels', cards } });
  async function drawSet(name) {
    const set = path.join(folder, name);
    await mkdir(set);
    const input = path.join(set, 'drawing.html');
    for (const look of diagramLooks(input)) {
      await writeFile(path.join(set, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
    }
    return input;
  }
  return { folder, project, drawSet };
}

async function editLook(input, index, edit) {
  const file = path.join(path.dirname(input), diagramLooks(input)[index].filename);
  await writeFile(file, edit(await readFile(file, 'utf8')));
}

// A 0.2.0 to 0.4.0 seal covers the boxes and visible drawing, not the whole file.
function olderSeal(html) {
  return html.replace(/<template id="(drawing|marked)-integrity">[0-9a-f]+\.([^<]+)<\/template>/gu, (_, kind, payload) => {
    const manifest = JSON.parse(Buffer.from(payload, 'base64url').toString());
    delete manifest.shell;
    const older = Buffer.from(JSON.stringify(manifest)).toString('base64url');
    const checksum = createHash('sha256').update(JSON.stringify(older)).digest('hex');
    return '<template id="' + kind + '-integrity">' + checksum + '.' + older + '</template>';
  });
}

test('F06: genuine drawings hold nothing foreign and still check and mark', async t => {
  const f = await fixture(t);
  const input = await f.drawSet('genuine');
  for (const look of diagramLooks(input)) {
    const html = await readFile(path.join(path.dirname(input), look.filename), 'utf8');
    assert.equal(hasForeignContent(html), false, look.filename);
    assertDrawingIntact(html);
  }
  assert.equal(await checkDiagram(f.project, input), 'This diagram still matches the code.');
  await writeFile(path.join(f.project, 'labels.js'), 'readLabel();\nsetLabelNow();\n');
  await markDiagram(f.project, input, path.join(f.folder, 'genuine', 'marked.html'));
  for (const look of diagramLooks(path.join(f.folder, 'genuine', 'marked.html'))) {
    const html = await readFile(path.join(f.folder, 'genuine', look.filename), 'utf8');
    assert.equal(hasForeignContent(html), false, look.filename);
    assertDrawingIntact(html);
  }
});

test('F06: an added script, outside link or loader in any look stops check and mark, and nothing is written', async t => {
  const f = await fixture(t);
  for (const [name, edit] of Object.entries({ ...edits, ...inertEdits })) {
    for (const index of [0, 1, 2, 3]) {
      const input = await f.drawSet(name.replaceAll(' ', '-') + '-' + index);
      await editLook(input, index, edit);
      const before = (await readdir(path.dirname(input))).sort();
      if (index === 0) await assert.rejects(checkDiagram(f.project, input), changedMessage, name);
      await assert.rejects(markDiagram(f.project, input, path.join(path.dirname(input), 'marked.html')), changedMessage, name + ' in look ' + index);
      assert.deepEqual((await readdir(path.dirname(input))).sort(), before, name);
    }
  }
});

test('F06: a marked set with an added script stops changed and apply', async t => {
  const f = await fixture(t);
  const input = await f.drawSet('marked');
  await writeFile(path.join(f.project, 'labels.js'), 'readLabel();\nsetLabelNow();\n');
  const marked = path.join(f.folder, 'marked', 'marked.html');
  await markDiagram(f.project, input, marked);
  const [box] = JSON.parse(await changedReaderInput(f.project, marked));
  for (const [name, edit] of Object.entries(edits)) {
    for (const index of [0, 3]) {
      const file = path.join(f.folder, 'marked', diagramLooks(marked)[index].filename);
      const original = await readFile(file, 'utf8');
      await writeFile(file, edit(original));
      await assert.rejects(changedReaderInput(f.project, marked), changedMessage, name);
      await assert.rejects(markDiagram(f.project, marked, path.join(f.folder, 'marked', 'out-' + index + '.html'),
        [{ card: box.card, fingerprint: box.fingerprint }]), changedMessage, name);
      await writeFile(file, original);
    }
  }
  assert.equal(JSON.parse(await changedReaderInput(f.project, marked)).length, 1);
});

test('F06: a drawing sealed before 0.5.0 refuses foreign content and keeps opening otherwise', async t => {
  const f = await fixture(t);
  const input = await f.drawSet('older');
  for (const look of diagramLooks(input)) {
    const file = path.join(path.dirname(input), look.filename);
    await writeFile(file, olderSeal(await readFile(file, 'utf8')));
  }
  assert.equal(await checkDiagram(f.project, input), 'This diagram still matches the code.');
  const html = await readFile(input, 'utf8');
  for (const [name, edit] of Object.entries(edits)) {
    assert.throws(() => assertDrawingIntact(edit(html)), changedMessage, name);
  }
  // The older seal never covered styles or the licence, as README says.
  for (const edit of Object.values(inertEdits)) assertDrawingIntact(edit(html));
});

test('R1-02: a set drawn under a filename with a colon is the tool\'s own and checks and marks', async t => {
  if (process.platform === 'win32') return t.skip('Windows does not allow a colon in a filename.');
  const f = await fixture(t);
  const input = await f.drawSet('colon');
  const named = path.join(path.dirname(input), 'Orders: March.html');
  const model = await readDiagram(f.project, { project: 'Labels', part: { name: 'Labels', cards: ['Read the label', 'Set the label'].map((title, i) => ({
    title, description: 'Handle this label.', file: 'labels.js', startLine: i + 1, endLine: i + 1 })) } });
  for (const look of diagramLooks(named)) {
    const html = await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look);
    assert.equal(hasForeignContent(html), false, look.filename);
    await writeFile(path.join(path.dirname(named), look.filename), html);
  }
  assert.equal(await checkDiagram(f.project, named), 'This diagram still matches the code.');
  await markDiagram(f.project, named, path.join(path.dirname(named), 'Orders: April.html'));
});

test('R1-05: checking one look also catches an edited look beside it and an edited look switcher', async t => {
  const f = await fixture(t);
  const input = await f.drawSet('sibling');
  await editLook(input, 1, inertEdits['edited font licence text']);
  await assert.rejects(checkDiagram(f.project, input),
    { message: 'This diagram file was changed after it was drawn.\nThe changed file is the look beside it: drawing-light-clean.html.\n1. Text outside its boxes was changed.' });
  const second = await f.drawSet('switcher');
  await editLook(second, 0, html => html.replace(/(<nav class="look-links"[\s\S]*?)>Light<\/a>/u, '$1>Bright</a>'));
  await assert.rejects(checkDiagram(f.project, second), changedMessage);
});

test('R1-02 round 3: a set drawn under a filename with a backslash is the tool\'s own and checks and marks', async t => {
  if (process.platform === 'win32') return t.skip('Windows treats a backslash as a folder separator.');
  const f = await fixture(t);
  const input = await f.drawSet('backslash');
  const named = path.join(path.dirname(input), 'New\\March.html');
  const model = await readDiagram(f.project, { project: 'Labels', part: { name: 'Labels', cards: ['Read the label', 'Set the label'].map((title, i) => ({
    title, description: 'Handle this label.', file: 'labels.js', startLine: i + 1, endLine: i + 1 })) } });
  for (const look of diagramLooks(named)) {
    const html = await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look);
    assert.equal(hasForeignContent(html), false, look.filename);
    await writeFile(path.join(path.dirname(named), look.filename), html);
  }
  for (const look of diagramLooks(named)) {
    assert.equal(await checkDiagram(f.project, path.join(path.dirname(named), look.filename)), 'This diagram still matches the code.', look.filename);
  }
  await markDiagram(f.project, named, path.join(path.dirname(named), 'New\\April.html'));
});

test('R1-05 round 3: whichever look is chosen, an edited, foreign or misdirected look in the set is caught', async t => {
  const f = await fixture(t);
  const looks = input => diagramLooks(input).map(look => path.join(path.dirname(input), look.filename));
  // An edited Dark Clean is caught from each of the other three looks.
  const edited = await f.drawSet('edited-dark');
  await editLook(edited, 0, inertEdits['edited font licence text']);
  for (const file of looks(edited).slice(1)) {
    await assert.rejects(checkDiagram(f.project, file),
      { message: /^This diagram file was changed after it was drawn\.\nThe changed file is the look beside it: drawing\.html\./u }, file);
  }
  // A receipt, or an intact drawing of something else, saved as Light Clean.
  const receipt = await f.drawSet('receipt');
  await writeFile(looks(receipt)[1], '<p>Receipt from the tea stand.</p>\n');
  await assert.rejects(checkDiagram(f.project, receipt), { message: /is not the same drawing/u });
  const other = await f.drawSet('other');
  const stranger = await f.drawSet('stranger');
  const strangerModel = await readDiagram(f.project, { project: 'Another', part: { name: 'Others', cards: [{ title: 'Read', description: 'Reads.', file: 'labels.js', startLine: 1, endLine: 1 }] } });
  await writeFile(looks(stranger)[1], await renderPage(strangerModel, { date: '2026-12-10', reason: 'no-git' }, [], diagramLooks(stranger)[1]));
  await writeFile(looks(other)[1], await readFile(looks(stranger)[1], 'utf8'));
  await assert.rejects(checkDiagram(f.project, other), { message: /is not the same drawing/u });
  // A Light switch pointed at the Dark By hand file: the seal holds, the link does not.
  const switched = await f.drawSet('switched');
  await editLook(switched, 0, html => html.replace('href="./drawing-light-clean.html"', 'href="./drawing-dark-by-hand.html"'));
  await assert.rejects(checkDiagram(f.project, switched), { message: /^The look switcher in this file was changed/u });
  // A look saved on its own, its three looks absent, still checks.
  const alone = await f.drawSet('alone');
  for (const file of looks(alone).slice(1)) await rm(file);
  // The answer says which looks were not there to check.
  assert.equal(await checkDiagram(f.project, alone), 'This diagram still matches the code.\n' +
    'Not found beside it, so not checked: drawing-light-clean.html, drawing-dark-by-hand.html, drawing-light-by-hand.html.');
});

test('F06 round 3: an attribute, a character reference or a file link the tool never writes is refused, also under an older seal', async t => {
  const f = await fixture(t);
  const input = await f.drawSet('legacy');
  for (const look of diagramLooks(input)) {
    const file = path.join(path.dirname(input), look.filename);
    await writeFile(file, olderSeal(await readFile(file, 'utf8')));
  }
  const html = await readFile(input, 'utf8');
  const additions = {
    'an inert annotation': html.replace('<main', '<main data-review-word="teapot"'),
    'a reference the tool never writes, in a style': html.replace('<main', '<main style="background:&bsol;75rl(x)"'),
    'a file link outside the look switcher': html.replace('</main>', '<a href="./drawing-light-clean.html">Light</a></main>'),
  };
  for (const [name, edited] of Object.entries(additions)) {
    assert.equal(hasForeignContent(edited), true, name);
    assert.throws(() => assertDrawingIntact(edited), changedMessage, name);
  }
  assert.equal(await checkDiagram(f.project, input), 'This diagram still matches the code.');
});

test('F06 round 4: a character reference the tool never writes is refused in text too, also under an older seal', async t => {
  const f = await fixture(t);
  const input = await f.drawSet('text-reference');
  for (const look of diagramLooks(input)) {
    const file = path.join(path.dirname(input), look.filename);
    await writeFile(file, olderSeal(await readFile(file, 'utf8')));
  }
  const html = await readFile(input, 'utf8');
  const edited = html.replace(/(<template id="[a-z-]+-license"><pre>)/u, '$1&copy; ');
  assert.equal(hasForeignContent(edited), true);
  assert.throws(() => assertDrawingIntact(edited), changedMessage);
  await writeFile(input, edited);
  await assert.rejects(checkDiagram(f.project, input), changedMessage);
});

async function namedSet(f, folderName, darkName) {
  const folder = path.join(f.folder, folderName);
  await mkdir(folder);
  const named = path.join(folder, darkName);
  const model = await readDiagram(f.project, { project: 'Labels', part: { name: 'Labels', cards: ['Read the label', 'Set the label'].map((title, i) => ({
    title, description: 'Handle this label.', file: 'labels.js', startLine: i + 1, endLine: i + 1 })) } });
  for (const look of diagramLooks(named)) {
    await writeFile(path.join(folder, look.filename), await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look));
  }
  return diagramLooks(named).map(look => path.join(folder, look.filename));
}

test('R1-02 round 4: a single Mac filename with backslashes and dots is the tool\'s own and checks and marks', async t => {
  const f = await fixture(t);
  const files = await namedSet(f, 'dots', 'Orders\\..\\April.html');
  for (const file of files) assert.equal(await checkDiagram(f.project, file), 'This diagram still matches the code.', file);
  await markDiagram(f.project, files[0], path.join(path.dirname(files[0]), 'Orders\\..\\May.html'));
});

test('R1-05 round 4: every look of a set without an .html name checks; an unreadable look and a mistyped switcher on a lone file are refused', async t => {
  const f = await fixture(t);
  for (const dark of ['Orders', 'Orders.sheet']) {
    for (const file of await namedSet(f, 'set-' + dark, dark)) {
      assert.equal(await checkDiagram(f.project, file), 'This diagram still matches the code.', file);
    }
  }
  const files = await namedSet(f, 'unreadable', 'first.html');
  await rm(files[1]);
  await mkdir(files[1]);
  await assert.rejects(checkDiagram(f.project, files[0]), { message: /could not be read/u });
  const lone = await namedSet(f, 'lone', 'first.html');
  for (const file of lone.slice(1)) await rm(file);
  await writeFile(lone[0], (await readFile(lone[0], 'utf8')).replace('href="./first-light-clean.html"', 'href="./first-ligth-clean.html"'));
  await assert.rejects(checkDiagram(f.project, lone[0]), { message: /^The look switcher in this file was changed/u });
});

test('R1-05: two surviving looks name a damaged Dark Clean or a folder at that name, including unusual extensions', async t => {
  const f = await fixture(t);
  for (const dark of ['Orders', 'Orders.sheet', 'Orders.html']) {
    const files = await namedSet(f, 'sparse-' + dark, dark);
    for (const file of files.slice(1, 3)) await rm(file);
    const partial = await checkDiagram(f.project, files[3]);
    assert.ok(partial.includes('Not found beside it, so not checked: Orders-light-clean.html, Orders-dark-by-hand.html.'));
    await editLook(files[0], 0, inertEdits['edited font licence text']);
    await assert.rejects(checkDiagram(f.project, files[0]), changedMessage);
    await assert.rejects(checkDiagram(f.project, files[3]), error =>
      error.message.includes('The changed file is the look beside it: ' + dark + '.'));
    await rm(files[0]);
    await mkdir(files[0]);
    await assert.rejects(checkDiagram(f.project, files[3]), error =>
      error.message.includes('The look beside it, ' + dark + ', could not be read.'));
  }
});

test('R1-05: marking and both apply paths carry the new sealed fourth-look name across extensions', async t => {
  const f = await fixture(t);
  const files = await namedSet(f, 'rebinding', 'Orders');
  const folder = path.dirname(files[0]);
  await writeFile(path.join(f.project, 'labels.js'), 'readLabel();\nsetNewLabel();\n');
  const marked = path.join(folder, 'Cups.sheet');
  await markDiagram(f.project, files[0], marked);
  const [box] = JSON.parse(await changedReaderInput(f.project, marked));
  const empty = path.join(folder, 'Empty');
  const agreed = path.join(folder, 'Agreed.html');
  await markDiagram(f.project, marked, empty, []);
  await markDiagram(f.project, marked, agreed, [{ card: box.card, fingerprint: box.fingerprint }]);
  for (const dark of [marked, empty, agreed]) {
    const members = diagramLooks(dark).map(({ filename }) => path.join(folder, filename));
    for (const file of members.slice(1, 3)) await rm(file);
    const fourth = await readFile(members[3], 'utf8');
    const record = '<template id="dark-clean-name">' + path.basename(dark) + '</template>';
    assert.ok(fourth.includes(record));
    await checkDiagram(f.project, members[3]);
    await writeFile(members[3], fourth.replace(record, ''));
    await assert.rejects(checkDiagram(f.project, members[3]), changedMessage);
    await writeFile(members[3], fourth);
    await editLook(dark, 0, inertEdits['edited font licence text']);
    await assert.rejects(checkDiagram(f.project, members[3]), error =>
      error.message.includes('The changed file is the look beside it: ' + path.basename(dark) + '.'));
  }
});

test('F06: a genuine Frontend board title with an ASCII apostrophe checks in all four looks', async t => {
  const f = await fixture(t);
  const proof = { file: 'labels.js', startLine: 1, endLine: 1 };
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title => title === 'Frontend'
    ? { title, status: 'found', description: 'Shows the counter.', ...proof } : { title, status: 'missing' });
  const frontend = { screens: [{ id: 'shop', title: "Jo's shop", description: 'Shows the counter.', proof }],
    arrows: [], pages: [], shared: [] };
  const model = await readDiagram(f.project, { project: 'Tea', overview: { cards }, pages: { frontend } });
  const looks = diagramLooks(path.join(f.folder, 'board.html'));
  for (const look of looks) {
    const html = await renderPage(model, { date: '2026-12-10', reason: 'no-git' }, [], look);
    assert.ok(html.includes('Jo&#39;s shop'), look.filename);
    await writeFile(path.join(f.folder, look.filename), html);
  }
  for (const look of looks) assert.equal(await checkDiagram(f.project, path.join(f.folder, look.filename)), 'This diagram still matches the code.');
});

test('R1-05: current switchers cannot substitute a different Dark Clean filename for the sealed one', async t => {
  const f = await fixture(t);
  const files = await namedSet(f, 'disagreement', 'Orders.sheet');
  // These are all the links a 0.4.0 writer would update on a rename. The
  // sealed current fourth file still identifies a different name for this stem.
  const replacement = path.join(path.dirname(files[0]), 'Orders.html');
  await writeFile(replacement, await readFile(files[0]));
  await rm(files[0]);
  for (const middle of files.slice(1, 3)) {
    await writeFile(middle, (await readFile(middle, 'utf8')).replace('href="./Orders.sheet"', 'href="./Orders.html"'));
  }
  for (const file of [replacement, ...files.slice(1)]) {
    await assert.rejects(checkDiagram(f.project, file), { message: /disagree/u });
  }
});

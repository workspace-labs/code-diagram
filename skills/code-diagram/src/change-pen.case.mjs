import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { diagramLooks } from './look-files.mjs';
import { originalDrawing } from './marked-drawing.mjs';
import { addChangePen } from './change-pen.mjs';
import { checkStrip } from './check-drawing.mjs';

const cli = fileURLToPath(new URL('./draw.mjs', import.meta.url));
const handFont = new URL('../assets/fonts/PatrickHand.ttf', import.meta.url);
const originalRows = ['begin the request', 'check for room', 'return declined', 'save the record'];
const looks = diagramLooks('diagram.html');
const workingName = new RegExp('teach' + 'er', 'iu');

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function elements(html, kind) {
  return [...html.matchAll(/<([a-z][\w-]*)\b[^>]*\bclass="([^"]*)"[^>]*>/giu)]
    .filter(([, , classes]) => classes.split(/\s+/u).includes('change-pen-' + kind));
}

function assertNoPen(html) {
  assert.doesNotMatch(html, /change-pen-/u);
  assert.doesNotMatch(html, workingName);
}

async function fixture(t, rows = originalRows, { shared = false, sharedRefusals = shared } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'change-pen-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  await mkdir(project);
  const source = path.join(project, 'request.js');
  const write = (rows) => writeFile(source, rows.join('\n') + '\n');
  await write(rows);
  await writeFile(path.join(project, 'counter.js'), 'const startsHere = true;\n');

  const proof = (line) => ({ file: 'request.js', startLine: line, endLine: line });
  const cards = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'].map(title => {
    if (title === 'Backend' || (shared && title === 'API')) {
      const line = title === 'Backend' && shared ? 2 : 1;
      return { title, status: 'found', description: 'Begins a request.', ...proof(line),
        file: shared ? 'request.js' : 'counter.js' };
    }
    return { title, status: 'missing' };
  });
  const apiBox = (title, line) => ({ title, description: 'Read a record.', proof: proof(line) });
  const refusalLine = sharedRefusals ? 2 : 3;
  const list = path.join(root, 'cards.json');
  await writeFile(list, JSON.stringify({
    project: 'Record desk', overview: { cards }, pages: {
      backend: {
        nodes: [
          { id: 'read', kind: 'step', title: 'Begin request', proof: proof(1) },
          { id: 'room', kind: 'question', title: 'Room available?', proof: proof(2),
            no: { title: 'Request declined', proof: proof(refusalLine) } },
          { id: 'save', kind: 'end', title: 'Save record', proof: proof(4) },
        ],
        paths: [{ name: 'Handle a request', steps: ['read', 'room'], ends: ['save'] }],
      },
      ...(shared ? { api: [{
        proof: proof(1), caller: apiBox('Reader', 1), door: apiBox('GET /record', 1),
        check: apiBox('Allowed?', 2), refusal: apiBox('Declined', refusalLine), returns: apiBox('Record', 4),
      }] } : {}),
      boards: {
        backend: { stages: ['Start', 'Inspect', 'Return'],
          lanes: [{ row: 1, name: 'Records', stages: [1, 2] }], side: [] },
        ...(shared ? { api: { side: [] } } : {}),
      },
    },
  }));

  async function output(name) {
    const folder = path.join(root, name);
    await mkdir(folder);
    return path.join(folder, 'diagram.html');
  }
  const before = await output('before');
  run(project, list, before);
  async function mark(name, input = before) {
    const file = await output(name);
    run('--mark', project, input, file);
    return file;
  }
  return { root, project, source, write, before, output, mark };
}

function readLook(output, look) {
  return readFile(path.join(path.dirname(output), look.filename), 'utf8');
}

test('one changed Backend stop gets a circle, numbered note and double pen line in all four looks', async t => {
  const f = await fixture(t);
  await f.write([originalRows[0], originalRows[1], 'return deferred', originalRows[3]]);
  const marked = await f.mark('marked');
  const cards = JSON.parse(run('--changed', f.project, marked));
  assert.equal(cards.length, 1);
  const [card] = cards;
  assert.equal(card.page, 'Backend');
  assert.equal(card.title, 'Request declined');
  const embeddedFont = await readFile(handFont, 'base64');
  for (const look of looks) {
    const html = await readLook(marked, look);
    const original = await readLook(f.before, look);
    assert.equal(elements(html, 'mark').length, 1);
    assert.equal(elements(html, 'circle').length, 1);
    assert.equal(elements(html, 'circle')[0][1], 'svg');
    const rings = elements(html.slice(0, html.indexOf('</main>')), 'number');
    assert.equal(rings.length, 2, 'one ring on the box and the same number on its note');
    for (const ring of rings) assert.match(html.slice(ring.index + ring[0].length), /^1</u);
    const notes = elements(html, 'note');
    assert.equal(notes.length, 1);
    const [note, tag] = notes[0];
    assert.equal(tag, 'a');
    const target = note.match(/\bhref="#([^"]+)"/u)?.[1];
    assert.ok(target, 'the note links to its changed box');
    const cardTag = [...html.matchAll(/<a\b[^>]*>/gu)].find(([anchor]) => anchor.includes(' id="' + target + '"'))?.[0];
    assert.match(cardTag ?? '', /\bdata-changed\b/u);
    assert.match(html, /class="board-dot changed"><\/i><small class="board-tag changed-tag">changed<\/small>/u);
    assert.ok(elements(html, 'placed').length > 0);
    assert.equal(elements(html, 'connector').length, 1);
    const lines = elements(html, 'line');
    assert.ok(lines.length >= 1);
    const [line] = lines;
    assert.equal(line[1], 'svg');
    const lineBody = html.slice(line.index, html.indexOf('</svg>', line.index));
    assert.ok([...lineBody.matchAll(/<path\b/gu)].length >= 2, 'the line includes two pen strokes');
    assert.match(html, /Start here\. Line 3 of <u[^>]*>request\.js<\/u> changed\.<span class="change-pen-extra"> Press the box to see it\./u);
    assert.match(html, /Follow pen note 1 on the page\./u);
    assert.match(html, /1 box reads this line:/u);
    assert.ok(html.includes(embeddedFont));
    if (look.style === 'clean') assert.ok(!original.includes(embeddedFont));
    assert.doesNotMatch(html, /<script\b/iu);
    assert.doesNotMatch(html, workingName);
    assertDrawingIntact(html);
    assert.equal(originalDrawing(html), original);
  }
});

test('only note 1 says Start here before and after an agreement in a two-page drawing', async t => {
  const f = await fixture(t);
  await writeFile(path.join(f.project, 'counter.js'), 'const startsHere = false;\n');
  await f.write([originalRows[0], 'check for seats', 'return deferred', originalRows[3]]);
  const marked = await f.mark('two-pages');
  const boxes = JSON.parse(run('--changed', f.project, marked));
  const stop = boxes.find(box => box.title === 'Request declined');
  assert.ok(stop, 'the changed stop can be agreed');
  const result = path.join(f.root, 'agreement.json');
  await writeFile(result, JSON.stringify({ agreed: [{ card: stop.card, fingerprint: stop.fingerprint }] }));
  const applied = await f.output('applied-two-pages');
  assert.match(run('--apply', f.project, marked, result, applied), /2 boxes remain CHANGED/u);

  for (const [drawing, remaining, lines] of [[marked, 2, [2, 3]], [applied, 1, [2]]]) {
    for (const look of looks) {
      const html = await readLook(drawing, look);
      const backend = html.indexOf('id="part-backend"');
      assert.notEqual(backend, -1);
      const overview = html.slice(0, backend);
      const board = html.slice(backend);
      assert.equal(elements(overview, 'mark').length, 1);
      assert.equal(elements(overview, 'note').length, 1);
      assert.equal(elements(overview, 'placed').length, 1);
      assert.equal(elements(overview, 'connector').length, 1);
      assert.match(overview, /<b class="change-pen-number">1<\/b> <span class="change-pen-copy">Start here\. Line 1 of <u>counter\.js<\/u>/u);
      assert.equal((html.match(/Start here\./gu) ?? []).length, 1, 'only the first note introduces the sequence');
      assert.equal(elements(board, 'mark').length, remaining);
      assert.equal(elements(board, 'note').length, remaining);
      for (const [index, line] of lines.entries()) {
        assert.ok(board.includes(`<b class="change-pen-number">${index + 2}</b> <span class="change-pen-copy">Line ${line} of <u>request.js</u> changed.`));
      }
    }
  }
});

test('one changed line has one note and all its rings on each of three pages', async t => {
  const f = await fixture(t, originalRows, { shared: true });
  await f.write([originalRows[0], 'check whether the record exists', ...originalRows.slice(2)]);
  const marked = await f.mark('shared');
  for (const look of looks) {
    const html = await readLook(marked, look);
    const pages = html.split('<section class="diagram-page').slice(1, -1);
    assert.equal(pages.length, 3);
    assert.equal((html.match(/Start here\./gu) ?? []).length, 1);
    for (const [page, rings] of pages.map((page, index) => [page, [[1], [2, 3], [4, 5]][index]])) {
      const notes = elements(page, 'note');
      assert.equal(notes.length, 1);
      const [opening] = notes[0];
      const rendered = page.slice(notes[0].index, page.indexOf('</a>', notes[0].index));
      assert.deepEqual([...rendered.matchAll(/class="change-pen-number">(\d+)</gu)].map(m => Number(m[1])), rings);
      const connectors = elements(page, 'connector');
      assert.equal(connectors.length, rings.length);
      const endpoints = connectors.map(([connector]) => connector.match(/data-pen-box="([^"]+)"/u)[1]);
      assert.equal(new Set(endpoints).size, rings.length);
      assert.ok(opening.includes('href="#' + endpoints[0] + '"'));
      if (rings[0] !== 1) assert.match(rendered, /Same line 2 as note 1\.<span[^>]*> Check these 2 boxes again\./u);
    }
  }
});

test('one changed word across three pages gets three numbered panels and one Notes entry', async t => {
  const f = await fixture(t, originalRows, { shared: true, sharedRefusals: false });
  await f.write([originalRows[0], 'check for space', ...originalRows.slice(2)]);
  const marked = await f.mark('shared-line');
  for (const look of looks) {
    const html = await readLook(marked, look);
    const notes = html.slice(html.indexOf('class="diagram-page change-pen-notes-page"'), html.indexOf('</main>'));
    assert.equal(elements(notes, 'notes-entry').length, 1);
    assert.match(notes, /Line 2 of <u>request\.js<\/u>[\s\S]*3 boxes read this line:/u);
    assert.deepEqual([...html.matchAll(/class="page-position">([^<]+)/gu)].map(m => m[1]), [
      '1 of 4 · scroll down for the next', '2 of 4 · scroll down for the next',
      '3 of 4 · scroll down for the next', '4 of 4',
    ]);
    const guidance = html.match(/<section class="comparison-guidance">[\s\S]*?<p>([^<]+)<\/p><\/section>/u)[1];
    assert.match(guidance, /Follow the pen notes 1 to 3 on the pages\./u);
    assert.ok(notes.includes(guidance));
    const links = [...notes.matchAll(/class="change-pen-notes-link" href="#(card-\d+)"><b[^>]*>(\d+)</gu)];
    assert.deepEqual(links.map(link => link[2]), ['1', '2', '3']);
    for (const [, target, number] of links) {
      const id = target.slice('card-'.length);
      assert.match(html, new RegExp('id="' + target + '" href="#panel-' + id + '" data-changed', 'u'));
      const panel = html.match(new RegExp('<aside class="panel" id="panel-' + id + '"[\\s\\S]*?</aside>', 'u'))[0];
      assert.match(panel, /now<\/span><code>check for space<\/code><svg class="change-pen-code-circle"/u);
      assert.match(panel, new RegExp('class="change-pen-number">' + number + '</b>', 'u'));
      assert.match(panel, /This is the line\. It read <u>room<\/u>\. Now it reads <u>space<\/u>\./u);
    }
  }
});

test('Notes links each numbered box, including the API door and its repeated source card', async t => {
  const f = await fixture(t, originalRows, { shared: true });
  await f.write(['begin reading the request', ...originalRows.slice(1)]);
  const marked = await f.mark('repeated-door');
  for (const look of looks) {
    const html = await readLook(marked, look);
    const notes = html.slice(html.indexOf('class="diagram-page change-pen-notes-page"'), html.indexOf('</main>'));
    const rings = [...html.matchAll(/<a [^>]*\bid="([^"]+)"[^>]* data-changed>([\s\S]*?)<\/a>/gu)]
      .map(([, id, card]) => [id, card.match(/class="change-pen-number">(\d+)</u)[1]]);
    const links = [...notes.matchAll(/class="change-pen-notes-link" href="#([^"]+)"><b[^>]*>(\d+)</gu)]
      .map(([, id, number]) => [id, number]);

    assert.ok(rings.some(([id]) => id.startsWith('copy-card-')), 'a source card repeats the door');
    assert.ok(rings.filter(([id]) => id.startsWith('card-')).length >= 2, 'distinct boxes also read the line');
    assert.equal(elements(notes, 'notes-entry').length, 1);
    assert.ok(notes.includes(rings.length + ' boxes read this line:'));
    assert.deepEqual(links, rings);
    assert.doesNotMatch(html, workingName);
  }
});

test('a multi-line box keeps one ring and appears in each of its changed line notes', () => {
  const html = '<head></head><main><a id="card-1" data-changed>Record</a>' +
    '<a id="card-2" data-changed>Other record</a></main>';
  const changes = new Map([
    [1, { file: 'north/record.js', lineNumbers: [2, 3] }],
    [2, { file: 'south/record.js', lineNumbers: [3] }],
  ]);
  const result = addChangePen(html, changes, attrs => Number(attrs.match(/id="card-(\d+)"/u)[1]));
  const notes = elements(result, 'note');
  assert.equal(elements(result, 'mark').length, 2);
  assert.equal(notes.length, 3, 'same basenames and line numbers in different folders are different changes');
  assert.deepEqual(notes.map(note => note[0].match(/href="#card-(\d+)"/u)[1]), ['1', '1', '2']);
  assert.equal((result.match(/Line 3 of <u>record\.js<\/u> changed\./gu) ?? []).length, 2);
  assert.equal((result.match(/Start here\./gu) ?? []).length, 1);
});

test('made-up key values stay hidden in all four looks, with a key-only and a mixed edit', async t => {
  const oldValue = 'MadeUpCoralCandle837693';
  const newValue = 'MadeUpJuniperLantern492571';
  const secretRow = (value) => 'const apiKey = "' + value + '";';
  const f = await fixture(t, [originalRows[0], originalRows[1], secretRow(oldValue), originalRows[3]]);
  for (const [name, extra] of [['only-key', ''], ['key-and-word', ' // revised']]) {
    await f.write([originalRows[0], originalRows[1], secretRow(newValue) + extra, originalRows[3]]);
    const marked = await f.mark(name);
    for (const look of looks) {
      const html = await readLook(marked, look);
      assert.equal(elements(html, 'note').length, 1);
      assert.equal(elements(html, 'notes-entry').length, 1);
      assert.match(html, /This is the line\. A hidden value changed\./u);
      assert.equal((html.match(/A hidden value changed\./gu) ?? []).length, 2);
      assert.match(html, /const apiKey = "\[hidden\]";/u);
      for (const value of [oldValue, newValue]) {
        const fragments = [...value.match(/.{8}/gu), value.slice(-8)];
        for (const fragment of fragments) assert.ok(!html.includes(fragment), 'a synthetic key fragment is absent');
      }
      assert.doesNotMatch(html, workingName);
    }
  }
});

test('an empty old line gets its own note and circle', async t => {
  const f = await fixture(t, [originalRows[0], originalRows[1], '', originalRows[3]]);
  await f.write([originalRows[0], originalRows[1], 'return deferred', originalRows[3]]);
  const marked = await f.mark('blank-line');
  const html = await readLook(marked, looks[0]);
  assert.equal(elements(html, 'code-circle').length, 1);
  assert.match(html, /It read <u>an empty line<\/u>\. Now it reads <u>return deferred<\/u>/u);
  assert.match(html, /Line 3 of <u>request\.js<\/u> changed\. It read <u>an empty line<\/u>\. Now it reads <u>return deferred<\/u>\./u);
});

test('the count strip agrees with one card and with two cards', () => {
  assert.match(checkStrip({ checked: 1, total: 2 }), /agreed with 1 card\. The other 1 shows FILE FOUND ONLY\./u);
  assert.match(checkStrip({ checked: 2, total: 4 }), /agreed with 2 cards\. The other 2 show FILE FOUND ONLY\./u);
});

test('a matching diagram is byte-identical, and moves and lost files have no pen', async t => {
  const f = await fixture(t);
  const unchanged = await f.mark('unchanged');
  for (const look of looks) {
    const html = await readLook(unchanged, look);
    assertNoPen(html);
    // Both directories use the same four filenames, so the navigation matches too.
    assert.equal(html, await readLook(f.before, look));
  }

  await f.write(['one', 'two', 'three', ...originalRows]);
  const moved = await f.mark('moved');
  assert.match(run('--check', f.project, moved), /same lines at new line numbers/u);
  await rename(f.source, path.join(f.project, 'request.retired'));
  const missing = await f.mark('missing');
  assert.match(run('--check', f.project, missing), /File moved or gone/u);
  for (const look of looks) {
    assertNoPen(await readLook(moved, look));
    assertNoPen(await readLook(missing, look));
  }
  await rename(path.join(f.project, 'request.retired'), f.source);
  await f.write(originalRows);
  await writeFile(path.join(f.project, 'added.js'), 'const fresh = true;\n');
  const added = await f.mark('only-new');
  for (const look of looks) assertNoPen(await readLook(added, look));
});

test('marking a marked file and applying one current agreement regenerate the pen', async t => {
  const f = await fixture(t);
  await f.write([originalRows[0], 'check for seats', 'return deferred', originalRows[3]]);
  const first = await f.mark('first');
  const again = await f.mark('again', first);
  const boxes = JSON.parse(run('--changed', f.project, again));
  assert.equal(boxes.length, 2);
  const accepted = boxes.find(box => box.title === 'Room available?');
  const result = path.join(f.root, 'agreement.json');
  await writeFile(result, JSON.stringify({ agreed: [{ card: accepted.card, fingerprint: accepted.fingerprint }] }));
  const applied = await f.output('applied');
  assert.match(run('--apply', f.project, again, result, applied), /1 box remains CHANGED/u);
  const last = boxes.find(box => box.card !== accepted.card);
  await writeFile(result, JSON.stringify({ agreed: [{ card: last.card, fingerprint: last.fingerprint }] }));
  const finished = await f.output('finished');
  assert.match(run('--apply', f.project, applied, result, finished), /0 boxes remain CHANGED/u);

  for (const look of looks) {
    const initial = await readLook(first, look);
    const markedAgain = await readLook(again, look);
    const html = await readLook(applied, look);
    assert.equal(elements(markedAgain, 'note').length, 2);
    assert.equal(markedAgain, initial);
    assert.equal(elements(html, 'note').length, 1);
    assert.equal(elements(html, 'circle').length, 1);
    assert.equal(elements(html, 'code-circle').length, 1);
    assert.equal(elements(html, 'notes-entry').length, 1);
    assert.match(html, /class="page-position">3 of 3<\/p>/u);
    assert.match(html, /Start here\. Line 3 of <u[^>]*>request\.js<\/u>/u);
    assert.doesNotMatch(html, /Line 2 of <u[^>]*>request\.js<\/u>/u);
    assertDrawingIntact(html);
    assert.doesNotMatch(html, workingName);
    const final = await readLook(finished, look);
    assertNoPen(final);
    assert.deepEqual([...final.matchAll(/class="page-position">([^<]+)/gu)].map(m => m[1]), [
      '1 of 2 · scroll down for the next', '2 of 2',
    ]);
    assertDrawingIntact(final);
  }
});

import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createRedactor } from './redact-part.mjs';

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'hide-values-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('secret-valued root settings are hidden in project and card text at every occurrence', async t => {
  const root = await fixture(t);
  const first = ['made', '&', 'up'].join('');
  const second = ['warm', ' # ', 'violet'].join('');
  await writeFile(path.join(root, '.env'), 'APP_SECRET=' + first + '  # optional\n');
  await writeFile(path.join(root, '.env.local'), 'export APP_PASSWORD="' + second + '"\n');
  const line = '  ' + first + ' & ' + first + ' :: ' + second;
  const card = { title: second, description: first, file: 'sample.txt', startLine: 9, endLine: 9, lines: [line] };
  const list = { project: first, part: { name: second, cards: [card] } };
  const redactor = await createRedactor(root, list);
  const part = redactor.redactPart(list);
  assert.deepEqual(part, { project: '[hidden]', part: { name: '[hidden]', cards: [{
    title: '[hidden]', description: '[hidden]', file: 'sample.txt', startLine: 9, endLine: 9,
    lines: ['  [hidden] & [hidden] :: [hidden]'], hiddenLines: true
  }] } });
  assert.equal(card.lines[0], line);
});

test('values learned from named assignments protect earlier prose, with spelling intact around them', async t => {
  const root = await fixture(t);
  const password = ['fictitious', ' phrase', '!'].join('');
  const token = ['pretend', 'blue', 'code'].join('-');
  const code = '  const password: string = "' + password + '"; // ' + password;
  const property = '  { "authToken": "' + token + '" }';
  const cards = [
    { title: 'First', file: 'a', description: password + ' and ' + token, lines: ['unchanged'] },
    { title: 'Second', file: 'b', description: 'Read it', lines: [code, property] }
  ];
  const list = { project: 'Example', part: { name: 'Files', cards } };
  const redactor = await createRedactor(root, list);
  const [first, second] = redactor.redactPart(list).part.cards;
  assert.equal(first.description, '[hidden] and [hidden]');
  assert.equal(first.hiddenLines, false);
  assert.deepEqual(second.lines, ['  const password: string = "[hidden]"; // [hidden]', '  { "authToken": "[hidden]" }']);
});

test('recognizes credential prefixes and signed tokens in prose without an assignment', async t => {
  const root = await fixture(t);
  const prefixed = ['gh', 'p_', 'pretend'.repeat(4)].join('');
  const signed = [['ey', 'J', 'sample'].join(''), 'madeuppayload', 'madeupsignature'].join('.');
  const title = 'Use (' + prefixed + ') and ' + signed + '.';
  const redactor = await createRedactor(root, { project: title });
  assert.equal(redactor.hide(title), 'Use ([hidden]) and [hidden].');
});

test('a password labeled in prose is also hidden when pasted alone in another field', async t => {
  const root = await fixture(t);
  const value = ['paper', 'bird', 'sample'].join('-');
  for (const description of ['Password: ' + value + '.', 'Password: ' + value + ' (demo value)']) {
    const redactor = await createRedactor(root, { part: { cards: [{ title: value, description }] } });
    assert.equal(redactor.hide(value), '[hidden]');
  }
});

test('a card can show only the middle of a multiline literal and keep its line number', async t => {
  const root = await fixture(t);
  const middle = ['demonstration', 'fragment'].join('-');
  const envPart = ['also', 'fictional'].join('-');
  await writeFile(path.join(root, '.env.test'), 'APP_SECRET="top\\n' + envPart + '\nlower"\n');
  const redactor = await createRedactor(root, {});
  redactor.observe("const signingKey = `first line\n" + middle + '\nlast line`;');
  const list = { project: 'Example', part: { name: 'Detail', cards: [{
    title: 'Read it', description: envPart, file: 'source.txt', startLine: 2, endLine: 2, lines: [middle]
  }] } };
  const [card] = redactor.redactPart(list).part.cards;
  assert.deepEqual(card.lines, ['[hidden]']);
  assert.equal(card.startLine, 2);
  assert.equal(card.description, '[hidden]');
});

test('overlapping and repeated literals leave no uncovered characters', async t => {
  const root = await fixture(t);
  const parts = ['fictional1', 'overlap2', 'example3'];
  const word = parts.join('');
  await writeFile(path.join(root, '.env'),
    'ONE_SECRET=' + parts.slice(0, 2).join('') + '\nTWO_SECRET=' + parts.slice(1).join(''));
  const redactor = await createRedactor(root, {});
  assert.equal(redactor.hide(word + ' ' + word), '[hidden] [hidden]');
});

test('a hash inside a bare environment value is protected even with a trailing comment', async t => {
  const root = await fixture(t);
  const value = ['sample', 'paint'].join('#');
  await writeFile(path.join(root, '.env'), 'SERVICE_SECRET=' + value + ' # a comment');
  const redactor = await createRedactor(root, {});
  assert.equal(redactor.hide(value), '[hidden]');
});

test('15-character named secrets use whole values and 16-character secrets also match inside text', async t => {
  const root = await fixture(t);
  // The first character of each value is a letter outside the Basic Multilingual Plane.
  const shorter = ['𐐀', 'maker', 'ABC', '123456'].join('');
  const longer = ['𐐁', 'brick', 'XYZ', '1234567'].join('');
  assert.equal([...shorter].length, 15);
  assert.equal([...longer].length, 16);
  await writeFile(path.join(root, '.env'), 'SERVICE_PASSWORD=' + shorter + '\nSERVICE_TOKEN=' + longer);
  const redactor = await createRedactor(root, {});
  assert.equal(redactor.hide('(' + shorter + ')'), '([hidden])');
  for (const neighbor of ['é', '𐐂', '٣', '_']) {
    assert.equal(redactor.hide(neighbor + shorter), neighbor + shorter);
    assert.equal(redactor.hide(shorter + neighbor), shorter + neighbor);
  }
  assert.equal(redactor.hide('pré' + longer + longer + '٣'), 'pré[hidden][hidden]٣');
});

test('an ordinary environment name needs a long mixed value before it affects other text', async t => {
  const root = await fixture(t);
  const kept = [
    ['fake', 'Mixed', '246810'].join(''),       // 15 characters
    ['12345678', '90123456', '78'].join(''),   // long, digits only
    ['international', 'ization'].join(''),      // long, letters only
    ['A long ', 'display name ', '12'].join('') // ordinary phrase
  ];
  const hidden = ['fake', 'Mixed', '1357924'].join(''); // 16 characters
  const settings = kept.map((value, i) => 'LABEL_' + i + '=' + value);
  await writeFile(path.join(root, '.env.local'), [...settings, 'EXTERNAL_ID=' + hidden].join('\n'));
  const redactor = await createRedactor(root, {});
  for (const value of kept) assert.equal(redactor.hide(value), value);
  assert.equal(redactor.hide('x' + hidden + 'x'), 'x[hidden]x');
});

test('preserves environment lookups, names and equality comparisons as written', async t => {
  const root = await fixture(t);
  const redactor = await createRedactor(root, {});
  const lines = [
    'const apiKey = process.env.ORDER_API_KEY;',
    'const token = import.meta.env.VITE_TOKEN;',
    'const password = process.env["ORDER_PASSWORD"];',
    'const token = readToken();',
    'if (apiKey === token || password != null) return;',
    'const label = "visible";'
  ];
  redactor.observe(lines.join('\n'));
  assert.deepEqual(lines.map(redactor.hide), lines);
});

test('a provider prefix inside an ordinary filename does not make it a credential', async t => {
  const root = await fixture(t);
  const path = 'src/task-rendering-helper.ts';
  const redactor = await createRedactor(root, { part: { cards: [{ file: path }] } });
  assert.equal(redactor.unsafeDisplayPath(path), false);
  assert.equal(redactor.hide(path), path);
});

test('an explicitly assigned provider key keeps its exact length when pasted into longer text', async t => {
  const root = await fixture(t);
  const key = ['gh', 'p_', 'wxyz'.repeat(9)].join('');
  const pasted = 'before' + key + key + 'after';
  const redactor = await createRedactor(root, { project: pasted });
  redactor.observe('const serviceToken = "' + key + '";', 'access.ts');
  assert.equal(redactor.hide(pasted), 'before[hidden][hidden]after');
});

test('a short numeric password leaves larger decimal numbers intact', async t => {
  const root = await fixture(t);
  const pin = ['3', '0'].join('');
  await writeFile(path.join(root, '.env'), 'PASSWORD=' + pin);
  const redactor = await createRedactor(root, {});
  assert.equal(redactor.hide('30.25 + 2.30 + 30'), '30.25 + 2.30 + [hidden]');
});

test('YAML folded and literal secrets stay hidden when a card starts inside the block', async t => {
  const root = await fixture(t);
  const redactor = await createRedactor(root, {});
  const first = ['toy', 'first'].join('-');
  const second = ['toy', 'second'].join('-');
  for (const style of ['|', '>-']) {
    redactor.observe(['  service_password: ' + style, '    ' + first, '    ' + second, '  visible: true'].join('\n'));
    assert.equal(redactor.hide('    ' + second), '    [hidden]');
    assert.equal(redactor.hide('  service_password: ' + style), '  service_password: ' + style);
  }
  assert.equal(redactor.hide(first + ' ' + second), '[hidden]');
  assert.equal(redactor.hide('  visible: true'), '  visible: true');
});

test('triple-quoted passwords protect interior lines, pasted prose and the closing source line', async t => {
  const root = await fixture(t);
  const redactor = await createRedactor(root, {});
  const value = ['pretend', 'violet'].join('-');
  for (const quote of ['"""', "'''"]) {
    const lines = ['password = ' + quote + value, value + quote + ' # private field'];
    redactor.observe(lines.join('\n'), 'example.py');
    assert.deepEqual(lines.map(redactor.hide), ['password = ' + quote + '[hidden]', '[hidden]' + quote + ' # private field']);
  }
  assert.equal(redactor.hide('Copied ' + value), 'Copied [hidden]');
});

test('plain settings keep spaces and punctuation inside a value and preserve the comment', async t => {
  const root = await fixture(t);
  const redactor = await createRedactor(root, {});
  const phrase = ['$', 'pretend', ' & ', 'violet!', '#8'].join('');
  for (const [file, prefix, comment] of [
    ['settings.yml', '  password: ', ' # saved locally'],
    ['settings.ini', 'service_token = ', ' ; local only'],
  ]) {
    const line = prefix + phrase + comment;
    redactor.observe(line, file);
    assert.equal(redactor.hide(line), prefix + '[hidden]' + comment);
  }
  const dollar = ['$', '$', 'fiction', '-42'].join('');
  redactor.observe('password=' + dollar, 'settings.sh');
  assert.equal(redactor.hide(dollar), '[hidden]');
  const reference = 'apiKey=$ORDER_KEY';
  redactor.observe(reference, 'settings.sh');
  assert.equal(redactor.hide(reference), reference);
});

test('refuses an outside environment link or unreadable format with a path-free refusal', async t => {
  const root = await fixture(t);
  const other = await fixture(t);
  const target = path.join(other, 'example.env');
  await writeFile(target, 'LABEL=' + ['out', 'side'].join(''));
  await symlink(target, path.join(root, '.env'));
  await assert.rejects(createRedactor(root, {}), /^Error: 1\. The tool could not read the project’s environment files safely to hide their values\.$/u);
  await writeFile(path.join(other, '.env'), 'LABEL="' + ['un', 'finished'].join('') + '\n');
  await assert.rejects(createRedactor(other, {}), /1\. The tool could not read/u);
});

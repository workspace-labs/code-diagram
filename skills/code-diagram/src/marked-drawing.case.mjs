import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { originalDrawing, markDrawing } from './marked-drawing.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

test('board copies, columns in an overlay and their original agreements survive marking', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'changed-sheets-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const proof = { file: 'shades.txt', startLine: 1, endLine: 2 };
  const was = ['shade <before>', 'cost $&'];
  const now = ['shade <after>', 'cost $1'];
  await writeFile(path.join(dir, proof.file), was.join('\n'));
  const parts = ['Frontend', 'Backend', 'API', 'Database', 'Keys and secrets'];
  const overview = { cards: parts.map(title => title === 'Database'
    ? { title, description: 'Stored shades', status: 'found', ...proof }
    : { title, status: 'missing' }) };
  const sheet = { id: 'shades', name: 'Shades', proof, columns: [{ name: 'tint', meaning: 'Named tint' }] };
  const model = await readDiagram(dir, { project: 'Paint', overview, pages: { database: { sheets: [sheet], links: [] } } });
  const version = { date: '2026-12-01', reason: 'no-git' };
  const draft = await renderPage(model, version);
  const agreed = [];
  const changes = [];
  for (const m of draft.matchAll(/<aside class="panel" id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"[^>]*>[\s\S]*?<h2[^>]*>([^<]*)<\/h2>/gu)) {
    const [, n, fingerprint, title] = m;
    if (title === 'Database') continue;
    const checked = title === 'Shades';
    if (checked) agreed.push({ card: Number(n), fingerprint });
    changes.push({ number: Number(n), title, file: proof.file, checked, startLine: 1, was, now, lineNumbers: [1, 2] });
  }
  assert.equal(changes.length, 2);
  for (const style of ['clean', 'by-hand']) {
    const before = await renderPage(model, version, agreed, { style });
    const marked = markDrawing(before, changes, '2026-12-08');
    assert.equal(originalDrawing(marked), before);
    assert.equal(markDrawing(before, [], '2026-12-08'), before);
    assert.match(marked, />2 CHANGED · 0 OF 3 STILL CHECKED</u);
    assert.match(marked, /<code>shade &lt;after&gt;<\/code>/u);
    assert.match(marked, /<code>cost \$1<\/code>/u);
    assert.match(marked, /Nobody checked the words above before the change/u);
    assert.match(marked, /A fresh agent agreed with this box before the change/u);
    assert.match(marked, /Compared again on 8 December 2026/u);
    assert.match(marked, /<li class="changed-key">/u);
    const column = changes.find(change => !change.checked).number;
    assert.ok(marked.includes('href="#panel-' + column + '">tint</a>'), 'strip opens a hidden column directly');
    assert.equal((marked.match(/class="board-dot changed"/gu) ?? []).length, 3, 'sheet, sheet proof, column');
    const dialog = marked.match(/<aside class="gb-columns"[\s\S]*?<\/aside>/u)[0];
    assert.match(dialog, /data-changed>[\s\S]*?class="change-pen-mark"/u, 'changed columns receive their pen');
    const panel = marked.match(new RegExp('<aside class="panel" id="panel-' + column + '"[\\s\\S]*?</aside>', 'u'))[0];
    assert.equal((panel.match(/<svg class="change-pen-code-circle"/gu) ?? []).length, 2);
    assert.equal((panel.match(/class="change-pen-panel-note"/gu) ?? []).length, 2);
    assert.equal((marked.match(/class="change-pen-notes-entry"/gu) ?? []).length, 2);
    assert.match(marked, new RegExp('class="change-pen-notes-link" href="#card-' + column + '"', 'u'));
  }
});

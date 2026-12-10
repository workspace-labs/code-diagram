import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assertDrawingIntact } from './drawing-integrity.mjs';
import { projectWords } from './project-words.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';

const proof={file:'rows.txt',startLine:1,endLine:1};
const names=['Frontend','Backend','API','Database','Keys and secrets'];
function list(kind,part,options) {
  const title=kind==='database'?'Database':'Frontend';
  return {project:'Palette',overview:{cards:names.map(name=>name===title
    ? {title:name,status:'found',description:'Holds the selected colours.',...proof}
    : {title:name,status:'missing'})},pages:{[kind]:part,boards:{[kind]:options}}};
}
function db() {
  const sheets=['palette','pigment','paper'].map(id=>({id,name:id,proof,columns:[{name:'tone',meaning:'The chosen shade.'}]}));
  return list('database',{sheets,links:[{from:'pigment',to:'palette',label:'The pigment belongs to a palette',proof}]},{
    columns:[{name:'Colours',sheets:['pigment']},{name:'Collections',sheets:['palette']}],
    centres:['palette'], extra:[{title:'Collection size',description:'A palette may contain several pigments.',proof}],
    marks:[{link:1,fromMark:'many',toMark:'1',extra:1}], band:['paper'],
  });
}
async function workspace(t) {
  const dir=await mkdtemp(path.join(tmpdir(),'graph-board-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(path.join(dir,proof.file),'A palette may contain several pigments.\n');
  return x=>readDiagram(dir,x);
}

test('a sheet opens its column list, original link and sheet source; end marks have their reviewable proof',async t=>{
  const read=await workspace(t),model=await read(db()),html=await renderPage(model);
  assert.match(html,/class="part-card part-sheet gb-sheet"[^>]*href="#columns-\d+"/u);
  assert.equal((html.match(/class="gb-columns"/gu)||[]).length,3);
  assert.equal((html.match(/class="part-card part-column gb-column"/gu)||[]).length,3);
  assert.match(html,/Related links<\/h4>[\s\S]*?>The pigment belongs to a palette</u);
  assert.match(html,/The sheet’s own lines</u);
  assert.match(html,/Link ends: pigment \(many\) and palette \(1\)\./u);
  assert.match(html,/>3 columns<\/span>/u);
  assert.match(html,/class="part-band board-frame"><h3>Sheets that stand alone/u);
});

test('an edit to the printed heading of the columns dialog is refused in both styles', async t => {
  const read = await workspace(t);
  const model = await read(db());
  for (const style of ['clean', 'by-hand']) {
    const html = await renderPage(model, undefined, [], { style });
    assertDrawingIntact(html);
    const edited = html.replace(/(<h3 id="columns-heading-\d+">)[^<]+/u, '$1Another sheet');
    assert.notEqual(edited, html);
    assert.throws(() => assertDrawingIntact(edited), { message: 'This diagram file was changed after it was drawn.' });
  }
});

test('parallel database relationships reach separate ports on both facing sheets', async t => {
  const read = await workspace(t);
  const input = db();
  delete input.pages.boards;
  input.pages.database.links.push({ from: 'palette', to: 'pigment', label: 'Contains', proof });
  const html = await renderPage(await read(input));

  const width = Number(html.match(/<svg aria-hidden="true" viewBox="0 0 (\d+) [\d.]+"/u)[1]);
  const slots = [...html.matchAll(/class="gb-slot" style="left:([\d.]+)%;top:([\d.]+)px;width:([\d.]+)%;height:([\d.]+)px"/gu)];
  assert.equal(slots.length, 2);
  const [left, right] = slots.map(([, x, y, w, h]) => ({
    left: Number(x) * width / 100, right: (Number(x) + Number(w)) * width / 100,
    top: Number(y), bottom: Number(y) + Number(h),
  })).sort((a, b) => a.left - b.left);
  assert.ok(left.right < right.left);

  const routes = [...html.matchAll(/<path class="gb-wire" d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)"/gu)];
  assert.equal(routes.length, 2);
  const ports = routes.map(([, x1, y1, x2, y2], index) => {
    const facingEdges = index === 0 ? [left.right, right.left] : [right.left, left.right];
    assert.deepEqual([Number(x1), Number(x2)], facingEdges);
    assert.equal(y1, y2);
    const y = Number(y1);
    assert.ok(y > Math.max(left.top, right.top) && y < Math.min(left.bottom, right.bottom));
    return y;
  });
  assert.notEqual(ports[0], ports[1]);
});

test('changing a projected cardinality invalidates its agreement and preserves the older link proof',async t=>{
  const read=await workspace(t),input=db(),html=await renderPage(await read(input));
  const renderedFingerprints=h=>new Map([...h.matchAll(/class="panel" id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"/gu)].map(m=>[Number(m[1]),m[2]]));
  const entries=renderedFingerprints(html);
  const extra=Math.max(...entries.keys());
  input.pages.boards.database.marks[0].fromMark='up to 1';
  const changed=await read(input);
  await assert.rejects(renderPage(changed,undefined,[{card:extra,fingerprint:entries.get(extra)}]),/does not match its current words/u);
  const updated=renderedFingerprints(await renderPage(changed));
  assert.deepEqual([...updated].filter(([n])=>n!==extra),[...entries].filter(([n])=>n!==extra));
});

test('graph placement refuses omitted connected sheets, unknown mark evidence, and mispaired page addresses',async t=>{
  const read=await workspace(t),input=db();
  input.pages.boards.database.columns.pop();
  await assert.rejects(read(input),/list every connected box exactly once/u);
  const bad=db();
  delete bad.pages.boards.database.marks[0].extra;
  await assert.rejects(read(bad),/end mark proof needs a valid list number/u);
  const screen={id:'panel',title:'Palette',description:'Mix colours',proof};
  const page={title:'Colour',address:'/colour',description:'Read the colour',proof};
  const fe=list('frontend',{screens:[screen],arrows:[],pages:[page],shared:[]},{addresses:[{screen:'panel',page:1}]});
  await assert.rejects(read(fe),/address must name the same screen/u);
});

test('frontend placement reports column size and connected screen coverage independently', async t => {
  const read = await workspace(t);
  const ids = Array.from({ length: 8 }, (_, i) => 'view-' + i);
  const frontend = {
    screens: ids.map(id => ({ id, title: id, description: 'A colour view.', proof })),
    arrows: ids.slice(1).map((to, i) => ({ from: ids[i], to, proof })),
    shared: [], pages: [],
  };
  const check = columns => read(list('frontend', frontend, { lanes: [{ name: 'Views', columns }] }));
  const size = 'frontend board boxes per column needs a list with 1 to 6 entries so the page stays readable.';
  const coverage = 'frontend board placement must list every connected box exactly once. Put unlinked boxes in the band.';
  await check([ids.slice(0, 6), ids.slice(6)]);
  await assert.rejects(check([ids]), { message: '1. ' + size });
  await assert.rejects(check([ids.slice(1)]), { message: '1. ' + size + '\n2. ' + coverage });
  await assert.rejects(check([ids.slice(0, 6), [ids[6], ids[6]]]), { message: '1. ' + coverage });
});

test('query checks separate the generated relationship sentence from its project words', async t => {
  const read = await workspace(t);
  const spec = db();
  for (const ownerWroteIt of [false, true]) {
    if (ownerWroteIt) spec.pages.boards.database.extra[0].description = 'Link ends: check their colour.';
    const html = await renderPage(await read(spec));
    const record = JSON.parse(html.match(/<template id="source-comparison">([^<]+)<\/template>/u)[1]);
    const words = [...projectWords(html, record)];
    assert.ok(html.includes('Link ends: pigment (many) and palette (1).'));
    assert.equal(words.some(word => word.includes('Link ends:')), ownerWroteIt);
    for (const field of ['pigment', 'palette', 'many', '1']) assert.ok(words.includes(field));
  }
});

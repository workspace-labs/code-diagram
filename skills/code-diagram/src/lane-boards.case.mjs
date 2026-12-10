import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';
import { chromiumPage } from './chromium-test-helper.mjs';

const proof = {file:'record.txt',startLine:1,endLine:1};
const box = (title) => ({title,description:'Read the record.',proof});
async function fixture(t, withBrowser = false) {
  const root = await mkdtemp(path.join(tmpdir(),'part-lanes-'));
  let browser;
  t.after(async () => {
    try { await browser?.close(); }
    finally { await rm(root, { recursive: true, force: true }); }
  });
  if (withBrowser) browser = await chromiumPage(process.env.BROWSER_BIN, path.join(root, 'profile'));
  await writeFile(path.join(root,proof.file),'proof of the record\n');
  const api = [
    {proof, caller:box('Reader'),door:box('GET /record'),returns:box('Record'),check:box('Allowed?'),refusal:box('Declined')},
    {proof, caller:box('Visitor'),door:box('GET /help'),returns:box('Help'),noCheck:box('Open access')},
  ];
  const backend = {nodes:[
    {id:'read',kind:'step',...box('Read a record')},
    {id:'allow',kind:'question',...box('Allowed?'),no:box('Declined')},
    {id:'show',kind:'end',...box('Record')},
  ],paths:[{name:'Read a record',steps:['read','allow'],ends:['show']}]};
  const keys = [{proof,key:box('CATALOG_NAME'),location:box('Configuration file'),uses:box('Catalog reader')}];
  const cards = ['Frontend','Backend','API','Database','Keys and secrets'].map(title=>
    ['Frontend','Database'].includes(title) ? {title,status:'missing'} : {title,status:'found',description:'Reads a record.',...proof});
  return {root, browser, list:{project:'Catalog',overview:{cards},pages:{backend,api,keys,boards:{
    backend:{stages:['Read','Inspect','Return'],lanes:[{row:1,name:'Records',stages:[1,2]}],side:[]},
    api:{lanes:[{row:2,name:'Help page'},{row:1,name:'Record page'}],
      side:[{row:1,extra:1}],extra:[box('Permission in the handler')],band:[2,1]},
    keys:{side:[]}
  }}}};
}

test('agent names and orders lanes, places a proved side card and omits empty parts', async t => {
  const {root,list} = await fixture(t);
  const html = await renderPage(await readDiagram(root,list));
  function section(kind) { return html.split('<div class="part-board" id="part-'+kind+'"')[1].split('</div></div>\n    </section>')[0]; }
  const api = section('api').split('id="part-keys"')[0];
  for (const marker of ['part-tools','part-main','part-side','part-band','part-counts']) assert.ok(api.includes(marker));
  assert.match(api,/<h4 class="lane-heading"[^>]*>Help page<\/h4>[\s\S]*?<h4 class="lane-heading"[^>]*>Record page/);
  assert.match(api,/class="part-card part-source"[^>]*href="#panel-\d+"[^>]*><strong[^>]*>Permission in the handler/);
  assert.match(api,/data-kind="open"[^>]*data-groups="g2"/);
  assert.match(api,/data-kind="stop"[^>]*data-groups="g1 stops"/);
  assert.match(html,/<code>proof of the record<\/code>/);
  for(const kind of ['backend','keys']) {
    const s = section(kind).split('<div class="part-board"')[0];
    assert.ok(!s.includes('<aside class="part-side">'));
    assert.ok(!s.includes('<section class="part-band'));
  }
});

test('API counts report a check without inferring its kind from the card text', async t => {
  const {root,list} = await fixture(t);
  delete list.pages.boards.api;
  const [account, open] = list.pages.api;
  account.check = box('Signed in?');
  const quote = {...account, caller:box('Public page'), door:box('POST /quote'),
    check:box('Positive quantity?'), refusal:box('Fix quantity'), returns:box('Price')};
  list.pages.api = [quote, account, open];
  const html = await renderPage(await readDiagram(root,list));
  const api = html.split('id="part-api"')[1].split('id="part-keys"')[0];
  const strip = api.split('<b class="board-label">Counts</b>')[1].split('</div>')[0];
  const labels = [...strip.matchAll(/<span>([^<]+)<\/span>/gu)].map(match => match[1]);
  assert.deepEqual(labels, ['3 doors', '2 with a check', '1 with no check', '2 red stops']);
});

test('moving a verified citation to another door needs a new reading',async t=>{
  const {root,list}=await fixture(t);
  const first=await renderPage(await readDiagram(root,list));
  const match=first.match(/id="panel-(\d+)"[^>]*data-fingerprint="([a-f0-9]{64})"[^>]*>[\s\S]*?(?=<\/aside>)/gu)
    .find(panel=>panel.includes('Check for: GET /record.'));
  const [,card,fingerprint]=match.match(/id="panel-(\d+)"[^>]*data-fingerprint="([^"]+)"/u);
  list.pages.boards.api.side[0].row=2;
  await assert.rejects(renderPage(await readDiagram(root,list),undefined,[{card:Number(card),fingerprint}]),
    /does not match its current words/u);
});

test('invalid placement refuses with numbered instructions before drawing', async t => {
  const {root,list} = await fixture(t);
  const cases = [
    [b=>{b.backend.lanes[0].stages=[2,1];},/increasing stage number/],
    [b=>{b.backend.stages=['Read','Return'];},/Give every backend step a stage/],
    [b=>{b.api.lanes.pop();},/Include each api row once/],
    [b=>{b.api.lanes[0].row=1;},/lane row is listed more than once/],
    [b=>{b.api.side[0].extra=2;},/number of an extra proof card/],
    [b=>{b.api.side=[];},/Place every extra api proof/],
    [b=>{b.api.band=[2,2];},/band row is listed more than once/],
    [b=>{b.keys.side=[9];},/existing row by its number/],
    [b=>{b.api.lanes[0].name='x'.repeat(33);},/at most 32/],
  ];
  for (const [change,reason] of cases) {
    const copy = structuredClone(list);
    change(copy.pages.boards);
    await assert.rejects(readDiagram(root,copy),err=>{
      assert.match(err.message,reason);
      assert.match(err.message,/^1\. /);
      return true;
    });
  }
});

test('lane arrows stay in their own corridors at desktop and phone widths', {skip:!process.env.BROWSER_BIN}, async t=>{
  const {root,list,browser} = await fixture(t, true);
  const file = path.join(root,'boards.html');
  const html = await renderPage(await readDiagram(root,list),undefined,[],{style:'by-hand'});
  await writeFile(file,html);
  for(const width of [1512,390]) {
    await browser.send('Emulation.setDeviceMetricsOverride',{width,height:982,deviceScaleFactor:1,mobile:false});
    await browser.navigate(pathToFileURL(file).href);
    const errors = await browser.read(`(() => {
      const errors=[];
      for (const path of document.querySelectorAll('.lane-track')) {
        const cards = [...path.querySelectorAll('.part-card')].map(el=>el.getBoundingClientRect());
        const wires = [...path.querySelectorAll('.lane-wire .lane-stroke')].map(el=>el.getBoundingClientRect());
        const overlap = (a,b) => Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5 &&
          Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5;
        for (let i=0;i<wires.length;i++) {
          if (wires[i].width<=0 || wires[i].height<=0) errors.push('empty wire');
          if (cards.some(c=>overlap(wires[i],c))) errors.push('wire inside card');
          if (wires.slice(i+1).some(w=>overlap(wires[i],w))) errors.push('wires overlap');
        }
        for(const b of cards) if (b.left<0 || b.right>innerWidth || b.width<85) errors.push('card not readable');
      }
      return errors;
    })()`);
    assert.deepEqual(errors,[],width+'px');
  }
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkBoardTags } from './board-tag-test-helper.mjs';
import { pathToFileURL } from 'node:url';
import { chromiumPage } from './chromium-test-helper.mjs';
import { readDiagram } from './read-diagram.mjs';
import { renderPage } from './render-page.mjs';
import { diagramLooks } from './look-files.mjs';

const kinds = ['frontend','backend','api','database','keys'];
async function drawFixture(folder) {
  const proof = {file:'source.txt',startLine:1,endLine:1};
  await writeFile(path.join(folder,proof.file),'The recorded operation.\n');
  const box = title => ({title,description:'The recorded operation.',proof});
  const screens = ['Design','Preview','Finish','Print'].map(id => ({id,...box(id)}));
  const sheet = id => ({id,name:id,proof,columns:Array.from({length:id==='Roll'?25:1},(_,i)=>
    ({name:'amount_'+i,meaning:'Amount used for this step.'}))});
  const model = await readDiagram(folder,{ project:'Drawing', overview:{cards:
    ['Frontend','Backend','API','Database','Keys and secrets'].map(title => ({title,description:'The recorded operation.',...proof,status:'found'}))}, pages:{
    frontend:{screens,arrows:[{from:'Design',to:'Preview',label:'Preview',proof},{from:'Finish',to:'Print',label:'Print',proof}],
      shared:[box('Paper size')],pages:screens.map(s=>({title:s.title,address:'/'+s.id,description:s.description,proof}))},
    backend:{nodes:['Check','Pack'].flatMap(id=>[{id,kind:'question',...box(id),no:box(id+' stopped')},
      {id:id+'ed',kind:'end',...box(id+'ed')}]),paths:['Check','Pack'].map(id=>({name:id,steps:[id],ends:[id+'ed']}))},
    api:['Open','Closed'].map((title,i)=>({proof,caller:box('Reader'),door:box('GET /'+title),returns:box('Paper'),
      ...(i?{check:box('Available?'),refusal:box('Unavailable')}:{noCheck:box('Open')})})),
    database:{sheets:['Roll','Design','Cut','Batch'].map(sheet),
      links:[{from:'Design',to:'Roll',label:'Roll used',proof},{from:'Cut',to:'Design',label:'Design used',proof}]},
    keys:['PAPER','INK'].map(title=>({proof,key:box(title),location:box('Settings'),uses:box('Press')})),
    boards:{database:{centres:['Roll','Cut']}}
  }});
  const out = path.join(folder,'output');
  await mkdir(out);
  for (const look of diagramLooks('diagram.html')) {
    await writeFile(path.join(out,look.filename),await renderPage(model,undefined,[],look));
  }
  return out;
}

// Runs in the outside browser inspector; the produced file has no script.
// Follow the same two steps as a reader for every sheet and column.
function inspectBoard(kind, fixture) {
  const board=document.getElementById('part-'+kind);
  const page=board.closest('.diagram-page'), main=document.querySelector('main');
  const problems=[], seen=new Set();
  let scrolledSheet=false;
  const verify=(pass,detail)=>{ if(!pass) problems.push(detail); };
  const visible=el=>Boolean(el?.getClientRects().length);

  const key=board.querySelector('.part-tools .part-key');
  verify(key.textContent.includes('FILE FOUND ONLY') && key.textContent.includes('CHECKED'),'key');
  const regions=['.part-tools','.part-middle','.part-band','.part-counts'].map(sel=>board.querySelector(sel)).filter(Boolean);
  verify(regions.every((el,i)=>!i || regions[i-1].compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING),'frame order');
  const filters=[...board.querySelectorAll('input')];
  for(const radio of filters.slice(1)){
    radio.labels[0].click();
    const group=radio.id.slice(('part-'+kind+'-').length);
    const relevant=board.querySelector('[data-groups~="'+group+'"]');
    verify(radio.checked && relevant && Number(getComputedStyle(relevant).opacity)===1,'selected '+group);
    const other=board.querySelector('[data-groups]:not([data-groups~="'+group+'"])');
    if(other) verify(Number(getComputedStyle(other).opacity)<1,'faded '+group);
  }
  filters[0]?.click();
  function visit(link){
    link.click();
    const target=document.querySelector(':target'),panel=target?.closest('.panel');
    verify(visible(panel)&&panel?.querySelector('code')?.textContent.trim(),'source '+link.hash);
    if(!panel)return;
    seen.add(panel.id);
    const dot=link.querySelector('.board-dot');
    if(dot) verify(dot.classList.contains('checked')===panel.querySelector('.check-mark').classList.contains('checked'),'dot '+link.hash);
    const close=[...panel.querySelectorAll('.close')].find(visible);
    verify(close,'close '+link.hash);
    close?.click();
    if(link.closest('.gb-columns')) verify(visible(link.closest('.gb-columns')),'return to columns '+link.hash);
  }
  for(const link of board.querySelectorAll('a[href]')){
    verify(visible(link),'unreachable link '+link.hash);
    if(link.hash.startsWith('#columns-')){
      link.click();
      const columns=document.querySelector(':target');
      verify(visible(columns) && columns.querySelector('h4')?.textContent==='Its columns','open '+link.hash);
      if(columns){
        if(document.documentElement.classList.contains('by-hand')){
          const edge=getComputedStyle(columns,'::before');
          const panelEdge=getComputedStyle(document.querySelector('.panel'),'::before');
          verify(edge.maskImage==='none' && edge.webkitMaskBoxImageSource!=='none' &&
            edge.webkitMaskBoxImage===panelEdge.webkitMaskBoxImage &&
            edge.webkitMaskBoxImageWidth==='18px','columns pen edge '+link.hash);
          const heading=columns.querySelector('h3'), scroller=heading.parentElement;
          if(scroller.scrollHeight>scroller.clientHeight){
            scroller.scrollTop=0;
            const top=heading.getBoundingClientRect().top;
            scroller.scrollTop=scroller.scrollHeight;
            verify(scroller.scrollTop>0 && heading.getBoundingClientRect().top<top &&
              columns.scrollTop===0 && Number(edge.zIndex)>0 && edge.pointerEvents==='none',
              'stationary columns edge while scrolling '+link.hash);
            scroller.scrollTop=0;
            scrolledSheet=true;
          }
        }
        const links=[...columns.querySelectorAll('a:not(.close)')];
        for(const entry of links) {if(!visible(columns)) link.click();visit(entry);}
        if(!visible(columns)) link.click();
        columns.querySelector('.close').click();
      }
    } else visit(link);
  }
  if(fixture && kind==='database' && document.documentElement.classList.contains('by-hand')) {
    verify(scrolledSheet,'expected a tall sheet to exercise the scrolling frame');
  }
  const head=page.querySelector('.page-heading').getBoundingClientRect();
  const foot=board.querySelector('.part-counts').getBoundingClientRect();
  return { problems,panels:[...seen].sort(),height:Math.ceil(foot.bottom-head.top),
    available:main.clientHeight,width:main.scrollWidth,viewport:innerWidth };
}

test('five offline boards preserve every source and selection across four looks and phone width',
  {skip:!process.env.BROWSER_BIN && 'Set BROWSER_BIN for browser checks.',timeout:120000},async t=>{
    const folder=await mkdtemp(path.join(tmpdir(),'part-board-check-'));
    t.after(()=>rm(folder,{recursive:true,force:true}));
    const out=process.env.PART_BOARD_DRAWINGS || await drawFixture(folder);
    const page=await chromiumPage(process.env.BROWSER_BIN,path.join(folder,'profile'),{manyFragments:true});
    try {
      await page.send('Emulation.setScriptExecutionDisabled',{value:true});
      const previous = new Map();
      let baseline;
      if (process.env.PART_BOARD_PREVIOUS) {
        await page.navigate(pathToFileURL(process.env.PART_BOARD_PREVIOUS).href);
        baseline=await page.read(`({
          parts:[...document.querySelectorAll('.diagram-page')].slice(1,6).map(s=>
            [...s.querySelectorAll('a[href^="#panel-"]')].map(a=>a.hash.slice(1))),
          checks:Object.fromEntries([...document.querySelectorAll('.panel')].map(p=>[p.id,p.dataset.fingerprint]))
        })`);
      }
      for(const look of diagramLooks('diagram.html')){
        for(const width of [1512,390]){
          await page.send('Emulation.setDeviceMetricsOverride',{width,height:width===1512?982:844,deviceScaleFactor:1,mobile:false});
          await page.navigate(pathToFileURL(path.join(out,look.filename)).href);
          for(const kind of kinds){
            const info=await page.read('('+inspectBoard.toString()+')('+JSON.stringify(kind)+','+!process.env.PART_BOARD_DRAWINGS+')');
            assert.deepEqual(info.problems,[],kind+' '+look.filename);
            assert.ok(info.panels.length>0);
            if(previous.has(kind)) assert.deepEqual(info.panels,previous.get(kind),kind+' accessible evidence');
            previous.set(kind,info.panels);
            if(baseline) {
              const original=baseline.parts[kinds.indexOf(kind)];
              const reachable=new Set(info.panels);
              assert.deepEqual(original.filter(id=>!reachable.has(id)),[],kind+' missing earlier panels');
            }
            assert.ok(info.width<=info.viewport,kind+' overflows phone or desktop');
            if(width===1512) assert.ok(info.height<=info.available,kind+' uses '+info.height+' of '+info.available+' px');
          }
          // The top count also includes the overview and evidence introduced
          // by End to end. Follow those entries to account for the whole file.
          const other = await page.read(`(() => {
            const seen = new Set();
            for (const section of document.querySelectorAll('.diagram-page:not(:has(.part-board))')) {
              for (const link of section.querySelectorAll('a[href*="panel-"]')) {
                link.click();
                const panel = document.querySelector(':target')?.closest('.panel');
                if (!panel?.getClientRects().length || !panel.querySelector('code')) throw Error('Missing proof ' + link.hash);
                seen.add(panel.id);
                [...panel.querySelectorAll('.close')].find(a => a.getClientRects().length).click();
              }
            }
            return [...seen];
          })()`);
          const allOpened = new Set([...other,...[...previous.values()].flat()]);
          const allPanels = await page.read("Array.from(document.querySelectorAll('.panel'),p=>p.id)");
          assert.deepEqual([...allOpened].sort(),allPanels.sort(),'all proofs reachable');
          if(baseline) {
            const checks=await page.read("Object.fromEntries([...document.querySelectorAll('.panel')].map(p=>[p.id,p.dataset.fingerprint]))");
            for(const [id,hash] of Object.entries(baseline.checks)) assert.equal(checks[id],hash,'original agreement '+id);
          }
          assert.equal(await page.read('document.scripts.length'),0);
        }
      }
      t.diagnostic('Reachable panels by part: '+kinds.map((kind,i)=>
        kind+' '+(baseline?baseline.parts[i].length+' to ':'')+previous.get(kind).length).join(', '));
    } finally {await page.close();}
  });

test('comparison tags clear words on every part board and inside a sheet', {
  skip: !process.env.BROWSER_BIN && 'Set BROWSER_BIN for browser checks.',
}, async t => {
  const folder = await mkdtemp(path.join(tmpdir(), 'part-board-tags-'));
  t.after(() => rm(folder, {recursive:true,force:true}));
  const output = await drawFixture(folder);
  const browser = await chromiumPage(process.env.BROWSER_BIN, path.join(folder,'profile'));
  try {
    await browser.send('Emulation.setScriptExecutionDisabled', {value:true});
    for (const look of diagramLooks('diagram.html')) {
      const html = await readFile(path.join(output,look.filename),'utf8');
      await checkBoardTags(browser,folder,html,look,[...kinds.map(kind => '#part-' + kind),'.gb-columns:target']);
    }
  } finally { await browser.close(); }
});

import '../suite-home.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { graphLayout } from './graph-board-layout.mjs';
import { graphLabels } from './graph-board-labels.mjs';
import { chromiumPage } from './chromium-test-helper.mjs';
import { renderPage } from './render-page.mjs';

const columns=[[0,1,2],[3,4,5],[6,7,8]];
const edges=[[0,3],[3,1],[3,8],[4,2],[7,5],[8,4],[6,3]].map(([from,to])=>({
  from,to,label:'Follow the next colour from '+from+' to '+to,
}));
const plan=graphLayout(columns,edges);
const proof={file:'colours.txt',startLine:1,endLine:1,lines:['The board opens the selected colour.']};
const screens=Array.from({length:9},(_,i)=>({id:'screen-'+(i+1),title:'Colour '+i,description:'The shade selected.',proof}));
const map={screens,shared:[],pages:[],arrows:edges.map(e=>({...e,from:screens[e.from].id,to:screens[e.to].id,proof}))};
const options={lanes:[{name:'Colours',columns}],addresses:screens.map(()=>-1),band:[],side:[],extra:[]};

function hits(pt,b) {
  return pt.x>b.x && pt.x<b.x+b.w && pt.y>b.y && pt.y<b.y+b.h;
}
test('machine layout keeps distinct origins off each other, the cards and their labels; every crossing is bridged',()=>{
  const labels=[...graphLabels(plan).values()].flat();
  assert.equal(labels.length,edges.length);
  const painted=new Map();
  for(const r of plan.routes) {
    const from=plan.boxes.get(r.edge.from),to=plan.boxes.get(r.edge.to);
    const first=r.segments[0],last=r.segments.at(-1);
    const border=(x,y,b)=>x>=b.x && x<=b.x+b.w && y>=b.y && y<=b.y+b.h && !hits({x,y},b);
    assert.ok(border(first.x,first.y,from) && border(last.x2,last.y2,to));
    for(const seg of r.segments) {
      const dx=Math.sign(seg.x2-seg.x), dy=Math.sign(seg.y2-seg.y),ln=Math.abs(seg.x2-seg.x)+Math.abs(seg.y2-seg.y);
      for(let n=1;n<ln;n++) {
        const pt={x:seg.x+n*dx,y:seg.y+n*dy};
        assert.ok([...plan.boxes.values(),...labels].every(b=>!hits(pt,b)));
        const key=dx+','+dy+','+pt.x+','+pt.y,reverse=(-dx)+','+(-dy)+','+pt.x+','+pt.y;
        assert.ok(!painted.has(key) && !painted.has(reverse),'separate origins have a coincident segment');
        painted.set(key,true);
      }
    }
  }
  const bridges=plan.routes.map(r=>r.path).join('').match(/Q/g).length;
  const gaps=plan.routes.reduce((n,r)=>n+(r.path.match(/M/g).length-1),0);
  assert.ok(bridges>=1);
  assert.equal(bridges,gaps);
});

test('crowded connections receive a numbered refusal',()=>{
  const crowded=Array.from({length:14},()=>({from:0,to:1,label:'Read'}));
  assert.throws(()=>graphLayout([[0],[1]],crowded),/^Error: 1\. .*clear space/u);
});

// Sample both impressions of the actual painted SVG in CSS pixels. Inject a
// label onto the line as a positive control, then check the unmodified page.
function measure(move) {
  const board=document.querySelector('.gb-figure'),paths=[...board.querySelectorAll('path')];
  const labels=[...board.querySelectorAll('.gb-mark')], cards=[...board.querySelectorAll('.gb-slot')];
  const pts=el=>{
    const len=el.getTotalLength(),matrix=el.getScreenCTM();
    const points=[];
    for(let at=.25;at<len;at+=1.2) points.push(el.getPointAtLength(at).matrixTransform(matrix));
    return points;
  };
  if(move) {
    const p=pts(paths[0])[12],b=labels[0].getBoundingClientRect();
    labels[0].style.transform='translate('+(p.x-b.left-3)+'px,'+(p.y-b.top-3)+'px)';
  }
  const inside=(p,b)=>p.x>b.left && p.x<b.right && p.y>b.top && p.y<b.bottom;
  const wordRects=labels.map(el=>el.getBoundingClientRect());
  const boxRects=cards.map(el=>el.getBoundingClientRect());
  const points=paths.flatMap(pts);
  return {hits:points.filter(p=>wordRects.some(b=>inside(p,b))).length,cardsHit:points.filter(p=>boxRects.some(b=>inside(p,b))).length,
    count:labels.length,overflow:document.querySelector('main').scrollWidth>innerWidth,
    minFont:Math.min(...labels.map(el=>parseFloat(getComputedStyle(el.querySelector('strong')).fontSize)))};
}
test('actual painted screen wires clear words on the desktop and phone in clean and hand looks',{
  skip:process.env.BROWSER_BIN?false:'Set BROWSER_BIN for real browser geometry.',
},async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'part-graphs-'));
  let page;
  t.after(async () => {
    try { await page?.close(); }
    finally { await rm(dir, { recursive: true, force: true }); }
  });
  page=await chromiumPage(process.env.BROWSER_BIN,path.join(dir,'profile'));
  const model={project:'Colours',part:{overview:true,name:'Parts',cards:[]},pages:{frontend:map,boards:{frontend:options}}};
  for(const style of ['clean','by-hand']) {
    const file=path.join(dir,style+'.html');await writeFile(file,await renderPage(model,undefined,[],{style}));
    for(const width of [1512,390]) {
      await page.send('Emulation.setDeviceMetricsOverride',{width,height:982,deviceScaleFactor:1,mobile:false});
      await page.navigate(pathToFileURL(file).href);
      const read=()=>'('+measure.toString()+')';
      const correct=await page.read(read()+'(false)');
      assert.equal(correct.count,edges.length);assert.equal(correct.hits,0,style+' '+width+' label collision');
      assert.equal(correct.cardsHit,0,style+' '+width+' card collision');assert.equal(correct.overflow,false);
      assert.ok(correct.minFont>=11);
      assert.ok((await page.read(read()+'(true)')).hits>0,'displaced label is detected');
    }
  }
});

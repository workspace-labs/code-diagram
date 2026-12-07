import { graphLayout, defaultLanes } from './graph-board-layout.mjs';
import { prepareGraphOptions } from './graph-board-options.mjs';
import { graphLabels } from './graph-board-labels.mjs';
import { penPaths } from './hand-ink.mjs';
import { Refusal } from './refusal.mjs';
export { prepareGraphOptions };

const count=(n,one,many=one+'s')=>n+' '+(n===1 ? one : many);
const groupId=i=>'g'+(i+1);
const groupsAttr=g=>'data-groups="'+g.join(' ')+'"';
const boxStyle=b=>'left:'+b.x/10+'%;top:'+b.y+'px;width:'+b.w/10+'%;height:'+b.h+'px';
function path(d,key,ctx) {
  return ctx.hand ? penPaths(d,key,'gb-wire') : '<path class="gb-wire" d="'+d+'" vector-effect="non-scaling-stroke"/>';
}
function tip(s) {
  const a=Math.sign(s.x2-s.x), b=Math.sign(s.y2-s.y);
  const point=t=>(s.x2-8*a+4*b*t)+' '+(s.y2-8*b-4*a*t);
  return 'M'+point(1)+'L'+s.x2+' '+s.y2+'L'+point(-1);
}
function sheetColumns(sheet,ctx,originals) {
  const n=ctx.info(sheet).number,id='columns-'+n;
  ctx.returnTo(sheet,id);
  const links=sheet.columns.map(col=>{
    ctx.returnTo(col,id);
    return ctx.card(col,{kind:'column',className:'gb-column',quiet:col.meaning});
  }).join('');
  const related=originals.length ? '<h4>Related links</h4>'+originals.map(e=>{
    ctx.returnTo(e.item,id);
    return ctx.card(e.item,{className:'gb-source'});
  }).join('') : '';
  const contents='<a class="close" href="#card-'+n+'" aria-label="Close columns and return to sheet">×</a>'+
    '<h3 id="columns-heading-'+n+'">'+ctx.escape(sheet.name)+'</h3><p>'+count(sheet.columns.length,'column')+' · '+ctx.escape(sheet.proof.file)+'</p><h4>Its columns</h4>'+
    '<div class="gb-column-list">'+links+'</div>'+related+ctx.card(sheet,{id:'',className:'gb-source',title:'The sheet’s own lines'});
  return '<aside class="gb-columns" id="'+id+'" role="dialog" aria-labelledby="columns-heading-'+n+'">'+
    (ctx.hand ? '<div class="gb-columns-scroll">'+contents+'</div>' : contents)+'</aside>';
}
function screenBox(screen,page,groups,ctx) {
  const main=ctx.card(screen,{groups,kind:'screen',className:page?'gb-screen-with-address':''});
  const address=page ? ctx.card(page,{groups,kind:'address',className:'gb-address',title:page.address}) : '';
  return '<div class="gb-screen">'+main+address+'</div>';
}
function figure(columns,edges,nodes,ctx,{database,centres,headings,groupsFor,nodeHTML}) {
  if(!columns.length) return '';
  const plan=graphLayout(columns,edges,{database,centres,headings:!!headings});
  const lines=[],marks=[],labels=graphLabels(plan);
  for(const [i,r] of plan.routes.entries()) {
    const g=groupsFor(r.edge);
    lines.push('<g '+groupsAttr(g)+'>'+path(r.path,'graph-route-'+i,ctx)+
      (database?'':path(tip(r.segments.at(-1)),'graph-tip-'+i,ctx))+'</g>');
    for(const b of labels.get(r)) marks.push('<div class="gb-mark '+(b.h>15?'gb-two':'gb-short')+'" style="'+boxStyle(b)+'">'+
      ctx.card(r.edge.item,{title:b.text,kind:'connection',className:'gb-link',groups:g})+'</div>');
  }
  const caption=headings ? headings.map((s,i)=>{
    const b=plan.boxes.get(columns[i][0]);
    return '<h4 class="gb-col-name board-label" style="'+boxStyle({x:b.x,y:3,w:b.w,h:26})+'">'+ctx.escape(s)+'</h4>';
  }).join(''):'';
  const cards=[...plan.boxes].map(([id,b])=>'<div class="gb-slot" style="'+boxStyle(b)+'">'+nodeHTML(id,nodes[id])+'</div>').join('');
  return '<div class="gb-figure" style="height:'+plan.height+'px">'+caption+'<svg aria-hidden="true" viewBox="0 0 1000 '+plan.height+
    '" preserveAspectRatio="none">'+lines.join('')+'</svg>'+cards+marks.join('')+'</div>';
}

function graphBoard(front,data,o,ctx) {
  const nodes=front?data.screens:data.sheets, ids=new Map(nodes.map((s,i)=>[s.id,i]));
  const edges=(front?data.arrows:data.links).map((e,i)=>({from:ids.get(e.from),to:ids.get(e.to),item:e,
    label:front ? e.label||'Opens' : e.label,...(!front ? o.marks.find(x=>x.index===i) : {})}));
  const markedOriginals=[];
  if(!front) for(const edge of edges) if(edge.fromMark) {
    markedOriginals.push({from:edge.from,item:edge.item});
    edge.item=o.extra[edge.extraIndex];
  }
  if(!front) for(const link of o.newLinks) edges.push({from:link.fromIndex,to:link.toIndex,item:o.extra[link.extraIndex],...link});
  const linked=new Set(edges.flatMap(e=>[e.from,e.to]));
  const lanes=front ? o.lanes ?? defaultLanes([...linked],edges) :
    o.columns ? (o.columns.length ? [{columns:o.columns.map(c=>c.sheets)}] : []) : defaultLanes([...linked],edges);
  const laneOf=new Map(lanes.flatMap((l,i)=>l.columns.flat().map(id=>[id,i])));
  if (!front && edges.some(edge => edge.fromMark && laneOf.get(edge.from) !== laneOf.get(edge.to))) {
    throw new Refusal('1. Name columns for the linked sheets so each marked relationship can reach both ends inside one map.');
  }
  const centres=o.centres??[];
  const groups=front ? lanes.map((l,i)=>({id:groupId(i),label:l.name})) :
    centres.map((id,i)=>({id:groupId(i),label:'Linked to '+nodes[id].name}));
  const edgeGroups=e=>front ? [...new Set([laneOf.get(e.from),laneOf.get(e.to)])].map(groupId) :
    centres.flatMap((id,i)=>e.from===id||e.to===id?[groupId(i)]:[]);
  const nodeGroups=id=>[...new Set(edges.filter(e=>e.from===id||e.to===id).flatMap(edgeGroups))];
  const sheetBox=(sheet,groups)=>ctx.card(sheet,{kind:'sheet',className:'gb-sheet',groups,href:'#columns-'+ctx.info(sheet).number,
    inner:'<strong class="part-title">'+ctx.escape(sheet.name).replaceAll('_','_<wbr>')+'</strong>'+
      '<span class="part-quiet">'+count(sheet.columns.length,'column')+'</span>'});
  const nodeHTML=(id,node)=>front ? screenBox(node,data.pages[o.addresses[id]],nodeGroups(id),ctx) : sheetBox(node,nodeGroups(id));
  const maps=lanes.map((l,i)=>{
    const inside=edges.filter(e=>laneOf.get(e.from)===i && laneOf.get(e.to)===i);
    const incoming=edges.filter(e=>laneOf.get(e.from)!==i && laneOf.get(e.to)===i);
    const header=l.name ? '<h4 class="board-label">'+ctx.escape(l.name)+'</h4>' : '';
    const entrances=incoming.map(e=>ctx.card(e.item,{kind:'connection',className:'gb-entry',groups:edgeGroups(e),
      title:(nodes[e.from].title??nodes[e.from].name)+' → '+(nodes[e.to].title??nodes[e.to].name)+' · '+(e.label??ctx.info(e.item).title)})).join('');
    return '<div class="gb-lane">'+(header||entrances ? '<div class="gb-lane-head">'+header+entrances+'</div>':'')+
      figure(l.columns,inside,nodes,ctx,{database:!front,centres,headings:o.columns?.map(c=>c.name),groupsFor:edgeGroups,nodeHTML})+'</div>';
  }).join('');
  const map=maps ? '<div class="gb-scroll" role="region" aria-label="'+(front?'Screen':'Sheet')+' map" tabindex="0"><div class="gb-canvas">'+maps+'</div></div>' : '';
  const band=o.band.map(i=>nodeHTML(i,nodes[i]));
  let side,counts;
  if(front) {
    const matched=new Set(o.addresses.filter(i=>i>=0));
    for(const [i,page] of data.pages.entries()) if(!matched.has(i)) band.push(ctx.card(page,{quiet:page.address}));
    side=o.side.map(i=>ctx.card(data.shared[i],{quiet:data.shared[i].description,tag:'Shared'})).join('');
    // A route row can be an alias for a screen or have no matched screen.
    // Count the evidence we have without adding the two lists together.
    const matchedAll = matched.size === data.pages.length && matched.size === nodes.length;
    const total = matchedAll ? count(nodes.length,'page') : count(nodes.length,'screen');
    counts=[total,...(matchedAll ? [] : [count(data.pages.length,'page address','page addresses')]),
      linked.size+' on the map',count(edges.length,'arrow'),count(band.length,matchedAll?'more page':'band card'),
      count(o.side.length,'shared piece')];
  } else {
    side=o.side.map(i=>ctx.card(o.extra[i],{quiet:o.extra[i].description})).join('');
    counts=[count(nodes.length,'sheet'),count(nodes.reduce((n,s)=>n+s.columns.length,0),'column'),linked.size+' linked',band.length+' standing alone'];
  }
  const symbols=[{kind:front?'screen':'sheet',label:front?'Screen':'Sheet'}];
  if(edges.length) symbols.push({kind:front?'arrow':'link',label:front?'Opens':'Relationship'});
  const frame=ctx.frame({kind:front?'frontend':'database',title:front?'The screens':'The sheets',
    subtitle:front?'Select a screen, its address or an arrow to see the source.':'Select a sheet for its columns or a link for its source.',
    key:symbols,groups,map,sideTitle:front?'Shared pieces':'Where the sheets are kept',side,
    bandTitle:front?'More pages':'Sheets that stand alone',bandNote:front?'Pages outside the traced connections.':'No link to another sheet was found.',
    band:band.join(''),counts});
  if (!front) {
    for (const [i,sheet] of nodes.entries()) {
      ctx.overlay(sheetColumns(sheet,ctx,markedOriginals.filter(edge => edge.from === i)));
    }
  }
  return frame;
}
export function renderGraphBoard(kind,data,options,ctx) {
  if(!options || !Object.hasOwn(options,'band')) {
    const problems=[];
    options=prepareGraphOptions(kind,{},data,{fields:v=>v,rows:v=>v,text:v=>v,unique:()=>{},extraCount:0,problems});
    if(problems.length) throw new Refusal(problems.map((p,i)=>(i+1)+'. '+p).join('\n'));
    options.extra=[];
  }
  return graphBoard(kind==='frontend',data,options,ctx);
}
